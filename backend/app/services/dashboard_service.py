"""Dashboard metrics and recent activity snapshots."""

from __future__ import annotations

from typing import Any

from sqlalchemy import func, select

from ..database import AsyncSessionLocal
from ..models import (
    MonitorTask,
    Order,
    Product,
    RaceAttempt,
    Sku,
    SystemEvent,
    User,
)
from ..serializers import event_out, order_out
from ..utils import iso_now
from .events import manager
from .race_service import race_runtime_state


async def compute_metrics() -> dict[str, Any]:
    async with AsyncSessionLocal() as session:
        product_count = int(
            await session.scalar(
                select(func.count(Product.id)).where(Product.is_active.is_(True))
            )
            or 0
        )
        user_count = int(await session.scalar(select(func.count(User.id))) or 0)
        sku_count = int(
            await session.scalar(
                select(func.count(Sku.id)).where(Sku.is_active.is_(True))
            )
            or 0
        )
        total_stock = int(
            await session.scalar(
                select(func.coalesce(func.sum(Sku.stock), 0)).where(Sku.is_active.is_(True))
            )
            or 0
        )
        low_stock_count = int(
            await session.scalar(
                select(func.count(Sku.id)).where(
                    Sku.is_active.is_(True), Sku.stock <= Sku.low_stock_threshold
                )
            )
            or 0
        )
        running_monitors = int(
            await session.scalar(
                select(func.count(MonitorTask.id)).where(
                    MonitorTask.status == "running"
                )
            )
            or 0
        )
        success_orders = int(
            await session.scalar(
                select(func.count(Order.id)).where(Order.status == "success")
            )
            or 0
        )
        failed_order_rows = int(
            await session.scalar(
                select(func.count(Order.id)).where(Order.status == "failed")
            )
            or 0
        )
        failed_race_attempts = int(
            await session.scalar(
                select(func.count(RaceAttempt.id)).where(RaceAttempt.status == "failed")
            )
            or 0
        )
        race_success_orders = int(
            await session.scalar(
                select(func.count(Order.id)).where(
                    Order.source == "race", Order.status == "success"
                )
            )
            or 0
        )
        total_orders = int(await session.scalar(select(func.count(Order.id))) or 0)
        negative_stock = int(
            await session.scalar(
                select(func.count(Sku.id)).where(Sku.stock < 0)
            )
            or 0
        )
        race_state = race_runtime_state()
    ws_connections = manager.count
    active_race_bots = race_state["active_race_bots"]
    return {
        "product_count": product_count,
        "user_count": user_count,
        "sku_count": sku_count,
        "total_stock": total_stock,
        "low_stock_count": low_stock_count,
        "running_monitors": running_monitors,
        "success_orders": success_orders,
        "failed_orders": failed_order_rows + failed_race_attempts,
        "failed_order_rows": failed_order_rows,
        "failed_race_attempts": failed_race_attempts,
        "race_success_orders": race_success_orders,
        "total_orders": total_orders,
        "active_race_bots": active_race_bots,
        "ws_connections": ws_connections,
        "current_concurrency": active_race_bots,
        "negative_stock_skus": negative_stock,
        "last_updated": iso_now(),
    }


async def recent_events(limit: int = 40) -> list[dict[str, Any]]:
    async with AsyncSessionLocal() as session:
        rows = (
            await session.execute(
                select(SystemEvent).order_by(SystemEvent.id.desc()).limit(limit)
            )
        ).scalars().all()
        return [event_out(row) for row in rows]


async def recent_orders(limit: int = 10) -> list[dict[str, Any]]:
    async with AsyncSessionLocal() as session:
        rows = (
            await session.execute(
                select(Order).order_by(Order.id.desc()).limit(limit)
            )
        ).scalars().all()
        return [order_out(row) for row in rows]


async def low_stock_items(limit: int = 8) -> list[dict[str, Any]]:
    async with AsyncSessionLocal() as session:
        result = await session.execute(
            select(Sku)
            .where(Sku.is_active.is_(True), Sku.stock <= Sku.low_stock_threshold)
            .order_by(Sku.stock.asc(), Sku.id.asc())
            .limit(limit)
        )
        skus = result.scalars().all()
        items = []
        for sku in skus:
            product = sku.product
            items.append(
                {
                    "sku_id": sku.id,
                    "sku_code": sku.sku_code,
                    "sku_label": sku.spec_ja,
                    "product_id": product.id,
                    "product_name": product.name_ja,
                    "image_key": product.image_key,
                    "image_url": f"/api/art/{product.image_key}.svg",
                    "stock": sku.stock,
                    "threshold": sku.low_stock_threshold,
                }
            )
        return items


async def dashboard_snapshot() -> dict[str, Any]:
    return {
        "metrics": await compute_metrics(),
        "recent_events": await recent_events(30),
        "recent_orders": await recent_orders(8),
        "low_stock": await low_stock_items(8),
    }
