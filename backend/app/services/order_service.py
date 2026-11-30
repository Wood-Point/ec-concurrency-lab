"""Order creation, atomic inventory consumption, and idempotency.

The critical purchase path uses a conditional SQL UPDATE:

    UPDATE skus SET stock = stock - :qty
    WHERE id = :sku_id AND stock >= :qty

The conditional update and the order insert happen in the same transaction.
If two checkouts race for the last unit, only one UPDATE observes a row and the
other transaction is rolled back. A unique index on ``orders.idempotency_key``
protects against duplicate order creation from retries.
"""

from __future__ import annotations

import asyncio
import logging
from dataclasses import dataclass, field
from typing import Any

from sqlalchemy import select, update
from sqlalchemy.exc import IntegrityError, OperationalError
from sqlalchemy.orm import selectinload

from ..database import AsyncSessionLocal
from ..models import InventoryHistory, Order, OrderItem, Sku, User
from ..utils import make_order_no, utcnow
from .events import log_event

logger = logging.getLogger("eclab.orders")

FREE_SHIPPING_THRESHOLD = 3980
SHIPPING_FEE = 490


def shipping_fee_for(subtotal: int) -> int:
    if subtotal <= 0:
        return 0
    return 0 if subtotal >= FREE_SHIPPING_THRESHOLD else SHIPPING_FEE


class PurchaseError(Exception):
    def __init__(self, reason: str, snapshots: list[dict[str, Any]] | None = None):
        super().__init__(reason)
        self.reason = reason
        self.snapshots = snapshots or []


@dataclass
class OrderResult:
    success: bool
    order: Order | None = None
    reason: str | None = None
    replay: bool = False
    meta: dict[str, Any] = field(default_factory=dict)


def aggregate_items(items: list[tuple[int, int]]) -> list[tuple[int, int]]:
    merged: dict[int, int] = {}
    for sku_id, quantity in items:
        if quantity <= 0:
            raise PurchaseError("购买数量必须大于 0")
        merged[sku_id] = merged.get(sku_id, 0) + quantity
    if not merged:
        raise PurchaseError("没有可结算的商品")
    return sorted(merged.items(), key=lambda pair: pair[0])


async def _find_order_by_key(session, key: str | None) -> Order | None:
    if not key:
        return None
    result = await session.execute(
        select(Order)
        .where(Order.idempotency_key == key)
        .options(selectinload(Order.items), selectinload(Order.user))
        .limit(1)
    )
    return result.scalar_one_or_none()


def _history(
    sku_id: int,
    change: int,
    before: int,
    after: int,
    reason: str,
    strategy: str,
    reference: str | None,
) -> InventoryHistory:
    return InventoryHistory(
        sku_id=sku_id,
        change=change,
        before_stock=before,
        after_stock=after,
        reason=reason,
        strategy=strategy,
        reference=reference,
    )


def snapshots_from_skus(
    sku_quantity_pairs: list[tuple[Sku, int]],
) -> list[dict[str, Any]]:
    snapshots: list[dict[str, Any]] = []
    for sku, quantity in sku_quantity_pairs:
        product = sku.product
        snapshots.append(
            {
                "sku_id": sku.id,
                "quantity": quantity,
                "unit_price": sku.price,
                "product_name": product.name_ja if product else sku.sku_code,
                "sku_label": sku.spec_ja,
                "image_key": product.image_key if product else "default",
                "stock_before": sku.stock,
            }
        )
    return snapshots


async def build_order(
    session,
    *,
    user_id: int,
    snapshots: list[dict[str, Any]],
    idempotency_key: str,
    source: str,
    strategy: str,
    status: str = "success",
    failure_reason: str | None = None,
    shipping_fee: int | None = None,
) -> Order:
    subtotal = sum(int(s["unit_price"]) * int(s["quantity"]) for s in snapshots)
    quantity = sum(int(s["quantity"]) for s in snapshots)
    fee = shipping_fee_for(subtotal) if shipping_fee is None else shipping_fee
    if status != "success":
        fee = 0
    total = subtotal + fee if status == "success" else 0
    order = Order(
        order_no=make_order_no("RK" if status == "success" else "RF"),
        user_id=user_id,
        status=status,
        subtotal=subtotal,
        shipping_fee=fee,
        total=total,
        quantity=quantity,
        idempotency_key=idempotency_key,
        failure_reason=failure_reason,
        source=source,
        strategy=strategy,
    )
    for snapshot in snapshots:
        order.items.append(
            OrderItem(
                sku_id=snapshot.get("sku_id"),
                product_name=snapshot["product_name"],
                sku_label=snapshot["sku_label"],
                image_key=snapshot.get("image_key", "default"),
                quantity=int(snapshot["quantity"]),
                unit_price=int(snapshot["unit_price"]),
                subtotal=int(snapshot["unit_price"]) * int(snapshot["quantity"]),
            )
        )
    session.add(order)
    await session.flush()
    return order


async def _place_order_once(
    *,
    user_id: int,
    items: list[tuple[int, int]],
    idempotency_key: str,
    source: str,
    strategy: str,
) -> OrderResult:
    async with AsyncSessionLocal() as session:
        existing = await _find_order_by_key(session, idempotency_key)
        if existing is not None:
            return OrderResult(
                success=existing.status == "success",
                order=existing,
                reason=existing.failure_reason,
                replay=True,
            )

        user = await session.get(User, user_id)
        if user is None:
            raise PurchaseError("模拟用户不存在")

        normalized = aggregate_items(items)
        sku_ids = [sku_id for sku_id, _ in normalized]
        result = await session.execute(
            select(Sku).where(Sku.id.in_(sku_ids)).options(selectinload(Sku.product))
        )
        found = {sku.id: sku for sku in result.scalars().all()}
        missing = [sku_id for sku_id in sku_ids if sku_id not in found]
        if missing:
            raise PurchaseError(f"SKU {missing[0]} 不存在")

        pairs: list[tuple[Sku, int]] = []
        for sku_id, quantity in normalized:
            sku = found[sku_id]
            if not sku.is_active:
                raise PurchaseError(f"SKU「{sku.sku_code}」已停止销售")
            pairs.append((sku, quantity))
        snapshots = snapshots_from_skus(pairs)

        # Friendly early check; the conditional UPDATE below is the authority.
        for sku, quantity in pairs:
            if sku.stock < quantity:
                raise PurchaseError(
                    f"库存不足：{sku.spec_ja} 仅剩 {sku.stock} 件（请求 {quantity} 件）",
                    snapshots,
                )

        async with session.begin_nested():
            for sku, quantity in pairs:
                update_result = await session.execute(
                    update(Sku)
                    .where(
                        Sku.id == sku.id,
                        Sku.is_active.is_(True),
                        Sku.stock >= quantity,
                    )
                    .values(stock=Sku.stock - quantity, version=Sku.version + 1)
                )
                if update_result.rowcount != 1:
                    raise PurchaseError(
                        f"库存不足：{sku.spec_ja} 在结算瞬间被其他请求买走",
                        snapshots,
                    )
                after = await session.scalar(
                    select(Sku.stock).where(Sku.id == sku.id)
                )
                after = int(after or 0)
                session.add(
                    _history(
                        sku.id,
                        -quantity,
                        after + quantity,
                        after,
                        "order_purchase",
                        strategy,
                        idempotency_key,
                    )
                )

            order = await build_order(
                session,
                user_id=user_id,
                snapshots=snapshots,
                idempotency_key=idempotency_key,
                source=source,
                strategy=strategy,
            )
            order.user = user

        await session.commit()

        # expire_on_commit=False keeps the order graph available to the caller.
        return OrderResult(success=True, order=order)

    return OrderResult(success=False, reason="未知下单错误")


async def record_failed_order(
    *,
    user_id: int,
    snapshots: list[dict[str, Any]],
    idempotency_key: str,
    source: str,
    strategy: str,
    reason: str,
) -> Order | None:
    if not snapshots:
        return None
    async with AsyncSessionLocal() as session:
        existing = await _find_order_by_key(session, idempotency_key)
        if existing is not None:
            return existing
        try:
            order = await build_order(
                session,
                user_id=user_id,
                snapshots=snapshots,
                idempotency_key=idempotency_key,
                source=source,
                strategy=strategy,
                status="failed",
                failure_reason=reason,
                shipping_fee=0,
            )
            await session.commit()
            # Reload with user + items so the response never lazy-loads after
            # the request session closes.
            return await _find_order_by_key(session, idempotency_key)
        except IntegrityError:
            await session.rollback()
            return await _find_order_by_key(session, idempotency_key)


async def _emit_order_event(result: OrderResult, source: str, idempotency_key: str) -> None:
    order = result.order
    if result.replay:
        await log_event(
            "purchase.duplicate",
            f"幂等命中：请求 {idempotency_key[:24]} 未重复扣减库存",
            category="order",
            level="info",
            source=source,
            payload={
                "order_no": order.order_no if order else None,
                "idempotency_key": idempotency_key,
                "replayed": True,
            },
        )
        return
    if result.success and order:
        await log_event(
            "order.created",
            f"模拟订单成功 {order.order_no} · ¥{order.total:,}",
            category="order",
            level="success",
            source=source,
            payload={
                "order_no": order.order_no,
                "user_id": order.user_id,
                "total": order.total,
                "quantity": order.quantity,
                "status": order.status,
                "source": source,
            },
        )
        for item in order.items:
            await log_event(
                "inventory.adjusted",
                f"库存扣减 · {item.product_name} × {item.quantity}",
                category="inventory",
                level="info",
                source=source,
                payload={
                    "sku_id": item.sku_id,
                    "order_no": order.order_no,
                    "change": -item.quantity,
                },
            )
    else:
        await log_event(
            "order.failed",
            f"模拟订单失败：{result.reason or '库存不足'}",
            category="order",
            level="warning",
            source=source,
            payload={
                "order_no": order.order_no if order else None,
                "user_id": order.user_id if order else None,
                "reason": result.reason,
                "idempotency_key": idempotency_key,
            },
        )


async def place_order(
    *,
    user_id: int,
    items: list[tuple[int, int]],
    idempotency_key: str,
    source: str = "storefront",
    strategy: str = "atomic",
    record_failure: bool = True,
    emit_events: bool = True,
) -> OrderResult:
    """Place a simulated order with bounded retries for SQLite lock upgrades."""
    attempts = 3
    order_result: OrderResult | None = None

    for attempt in range(attempts):
        try:
            order_result = await _place_order_once(
                user_id=user_id,
                items=items,
                idempotency_key=idempotency_key,
                source=source,
                strategy=strategy,
            )
            break
        except PurchaseError as exc:
            existing = await _get_existing(idempotency_key)
            if existing is not None:
                order_result = OrderResult(
                    success=existing.status == "success",
                    order=existing,
                    reason=existing.failure_reason,
                    replay=True,
                )
                break
            failed_order = None
            if record_failure:
                failed_order = await record_failed_order(
                    user_id=user_id,
                    snapshots=exc.snapshots,
                    idempotency_key=idempotency_key,
                    source=source,
                    strategy=strategy,
                    reason=exc.reason,
                )
            order_result = OrderResult(
                success=False,
                order=failed_order,
                reason=exc.reason,
            )
            break
        except IntegrityError:
            existing = await _get_existing(idempotency_key)
            if existing is not None:
                order_result = OrderResult(
                    success=existing.status == "success",
                    order=existing,
                    reason=existing.failure_reason,
                    replay=True,
                )
                break
            raise
        except OperationalError as exc:
            is_lock = "locked" in str(exc).lower() or "busy" in str(exc).lower()
            if is_lock and attempt < attempts - 1:
                await asyncio.sleep(0.04 * (attempt + 1))
                continue
            raise

    if order_result is None:
        raise RuntimeError("Order result unexpectedly missing")

    if emit_events:
        try:
            await _emit_order_event(order_result, source, idempotency_key)
        except Exception:
            logger.exception("Order event logging failed")
    return order_result


async def _get_existing(idempotency_key: str) -> Order | None:
    async with AsyncSessionLocal() as session:
        return await _find_order_by_key(session, idempotency_key)


async def get_order_by_key(idempotency_key: str) -> Order | None:
    async with AsyncSessionLocal() as session:
        return await _find_order_by_key(session, idempotency_key)


async def get_order_by_no(order_no: str) -> Order | None:
    async with AsyncSessionLocal() as session:
        result = await session.execute(
            select(Order)
            .where(Order.order_no == order_no)
            .options(selectinload(Order.items), selectinload(Order.user))
        )
        return result.scalar_one_or_none()


async def get_order_by_id(order_id: int) -> Order | None:
    async with AsyncSessionLocal() as session:
        result = await session.execute(
            select(Order)
            .where(Order.id == order_id)
            .options(selectinload(Order.items), selectinload(Order.user))
        )
        return result.scalar_one_or_none()
