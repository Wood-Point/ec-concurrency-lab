"""Persistent demo shopping cart and atomic simulated checkout."""

from __future__ import annotations

from typing import Annotated, Any

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import delete, select
from sqlalchemy.ext.asyncio import AsyncSession

from ..database import AsyncSessionLocal, get_session
from ..deps import get_current_user
from ..models import CartItem, Sku, User
from ..schemas import CartAddRequest, CartUpdateRequest, IdempotentCheckoutRequest
from ..serializers import cart_item_out, order_out
from ..services.order_service import (
    FREE_SHIPPING_THRESHOLD,
    SHIPPING_FEE,
    get_order_by_key,
    place_order,
)

router = APIRouter(tags=["cart"])


async def _load_cart(session: AsyncSession, user_id: int) -> list[CartItem]:
    result = await session.execute(
        select(CartItem)
        .where(CartItem.user_id == user_id)
        .order_by(CartItem.id)
    )
    return list(result.scalars().unique().all())


def _cart_payload(items: list[CartItem]) -> dict[str, Any]:
    serialized = [cart_item_out(item) for item in items]
    subtotal = sum(item["line_total"] for item in serialized)
    shipping = 0 if subtotal == 0 or subtotal >= FREE_SHIPPING_THRESHOLD else SHIPPING_FEE
    return {
        "items": serialized,
        "subtotal": subtotal,
        "shipping_fee": shipping,
        "total": subtotal + shipping,
        "points": subtotal // 100,
        "item_count": sum(item["quantity"] for item in serialized),
        "stock_ok": all(item["in_stock"] for item in serialized),
    }


@router.get("/cart")
async def get_cart(
    user: Annotated[User, Depends(get_current_user)],
    session: Annotated[AsyncSession, Depends(get_session)],
) -> dict[str, Any]:
    return _cart_payload(await _load_cart(session, user.id))


@router.post("/cart/items")
async def add_to_cart(
    body: CartAddRequest,
    user: Annotated[User, Depends(get_current_user)],
    session: Annotated[AsyncSession, Depends(get_session)],
) -> dict[str, Any]:
    sku = await session.get(Sku, body.sku_id)
    if sku is None or not sku.is_active:
        raise HTTPException(status_code=404, detail="SKU 不存在或已停止销售")
    existing = (
        await session.execute(
            select(CartItem).where(
                CartItem.user_id == user.id, CartItem.sku_id == body.sku_id
            )
        )
    ).scalars().first()
    new_quantity = (existing.quantity if existing else 0) + body.quantity
    if new_quantity > sku.stock:
        raise HTTPException(
            status_code=409,
            detail=f"库存不足：当前仅剩 {sku.stock} 件，购物车已有 {existing.quantity if existing else 0} 件",
        )
    if existing:
        existing.quantity = new_quantity
    else:
        session.add(
            CartItem(user_id=user.id, sku_id=body.sku_id, quantity=body.quantity)
        )
    await session.commit()
    return _cart_payload(await _load_cart(session, user.id))


@router.patch("/cart/items/{item_id}")
async def update_cart_item(
    item_id: int,
    body: CartUpdateRequest,
    user: Annotated[User, Depends(get_current_user)],
    session: Annotated[AsyncSession, Depends(get_session)],
) -> dict[str, Any]:
    item = await session.get(CartItem, item_id)
    if item is None or item.user_id != user.id:
        raise HTTPException(status_code=404, detail="购物车条目不存在")
    sku = item.sku
    if body.quantity > sku.stock:
        raise HTTPException(
            status_code=409, detail=f"库存不足：当前仅剩 {sku.stock} 件"
        )
    item.quantity = body.quantity
    await session.commit()
    return _cart_payload(await _load_cart(session, user.id))


@router.delete("/cart/items/{item_id}")
async def remove_cart_item(
    item_id: int,
    user: Annotated[User, Depends(get_current_user)],
    session: Annotated[AsyncSession, Depends(get_session)],
) -> dict[str, Any]:
    item = await session.get(CartItem, item_id)
    if item is None or item.user_id != user.id:
        raise HTTPException(status_code=404, detail="购物车条目不存在")
    await session.delete(item)
    await session.commit()
    return _cart_payload(await _load_cart(session, user.id))


@router.post("/cart/checkout")
async def checkout(
    body: IdempotentCheckoutRequest,
    user: Annotated[User, Depends(get_current_user)],
) -> dict[str, Any]:
    # Replay the original result even if the cart was already cleared after the
    # first request. This is what makes idempotent checkout safe to retry.
    existing = await get_order_by_key(body.idempotency_key)
    if existing is not None:
        if existing.user_id != user.id:
            raise HTTPException(status_code=409, detail="该幂等键属于其他模拟用户")
        return {
            "success": existing.status == "success",
            "replay": True,
            "failure_reason": existing.failure_reason,
            "order": order_out(existing),
            "message": "幂等命中：返回已存在的订单，未重复扣减库存",
        }

    async with AsyncSessionLocal() as session:
        items = await _load_cart(session, user.id)
        if not items:
            raise HTTPException(status_code=409, detail="购物车为空，无法结算")
        requested = [(item.sku_id, item.quantity) for item in items]

    result = await place_order(
        user_id=user.id,
        items=requested,
        idempotency_key=body.idempotency_key,
        source="cart",
        strategy="atomic",
    )
    if result.success and not result.replay:
        async with AsyncSessionLocal() as session:
            await session.execute(
                delete(CartItem).where(CartItem.user_id == user.id)
            )
            await session.commit()

    return {
        "success": result.success,
        "replay": result.replay,
        "failure_reason": result.reason,
        "order": order_out(result.order) if result.order else None,
        "message": (
            f"结算成功，订单 {result.order.order_no}"
            if result.success and result.order
            else (
                "幂等命中原订单，未重复扣库存"
                if result.replay
                else (result.reason or "结算失败")
            )
        ),
    }
