"""Direct simulated purchase and user order history."""

from __future__ import annotations

from typing import Annotated, Any

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from ..database import get_session
from ..deps import get_current_user
from ..models import Order, Sku, User
from ..schemas import PurchaseRequest
from ..serializers import order_out
from ..services.order_service import get_order_by_key, place_order

router = APIRouter(tags=["orders"])


@router.post("/orders/purchase")
async def purchase(
    body: PurchaseRequest,
    user: Annotated[User, Depends(get_current_user)],
    session: Annotated[AsyncSession, Depends(get_session)],
) -> dict[str, Any]:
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

    sku = await session.get(Sku, body.sku_id)
    if sku is None:
        raise HTTPException(status_code=404, detail="SKU 不存在")
    if not sku.is_active:
        raise HTTPException(status_code=409, detail="该 SKU 已停止销售")

    result = await place_order(
        user_id=user.id,
        items=[(body.sku_id, body.quantity)],
        idempotency_key=body.idempotency_key,
        source=body.source,
        strategy="atomic",
    )
    return {
        "success": result.success,
        "replay": result.replay,
        "failure_reason": result.reason,
        "order": order_out(result.order) if result.order else None,
        "message": (
            f"模拟购买成功，订单号 {result.order.order_no}"
            if result.success and result.order
            else (
                "幂等命中：返回已存在的订单，未重复扣减库存"
                if result.replay
                else (result.reason or "模拟购买失败")
            )
        ),
    }


@router.get("/orders")
async def list_orders(
    user: Annotated[User, Depends(get_current_user)],
    session: Annotated[AsyncSession, Depends(get_session)],
    status: str | None = Query(default=None, pattern="^(success|failed)$"),
    limit: int = Query(default=50, ge=1, le=200),
) -> dict[str, Any]:
    statement = (
        select(Order)
        .where(Order.user_id == user.id)
        .options(selectinload(Order.items), selectinload(Order.user))
        .order_by(Order.id.desc())
        .limit(limit)
    )
    if status:
        statement = statement.where(Order.status == status)
    orders = (await session.execute(statement)).scalars().unique().all()

    counts = dict(
        (
            await session.execute(
                select(Order.status, func.count(Order.id))
                .where(Order.user_id == user.id)
                .group_by(Order.status)
            )
        ).all()
    )
    return {
        "items": [order_out(order) for order in orders],
        "summary": {
            "success": int(counts.get("success", 0)),
            "failed": int(counts.get("failed", 0)),
            "total": sum(int(value) for value in counts.values()),
        },
    }


@router.get("/orders/{order_no}")
async def get_order(
    order_no: str,
    user: Annotated[User, Depends(get_current_user)],
    session: Annotated[AsyncSession, Depends(get_session)],
) -> dict[str, Any]:
    order = (
        await session.execute(
            select(Order)
            .where(Order.order_no == order_no)
            .options(selectinload(Order.items), selectinload(Order.user))
        )
    ).scalars().first()
    if order is None or (order.user_id != user.id and not user.is_admin):
        raise HTTPException(status_code=404, detail="订单不存在")
    return order_out(order)
