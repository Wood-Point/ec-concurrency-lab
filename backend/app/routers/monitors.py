"""Automation monitor CRUD and lifecycle controls."""

from __future__ import annotations

from typing import Annotated, Any

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from ..database import AsyncSessionLocal, get_session
from ..deps import get_current_user
from ..models import MonitorSample, MonitorTask, Product, Sku, User
from ..schemas import MonitorCreateRequest, MonitorRestockRequest
from ..serializers import monitor_out
from ..services.events import log_event
from ..services.inventory_service import set_stock
from ..services.monitor_service import monitor_manager
from ..utils import to_iso

router = APIRouter(tags=["monitors"])


async def _samples_for(
    session: AsyncSession, monitor_id: int, limit: int = 30
) -> list[MonitorSample]:
    result = await session.execute(
        select(MonitorSample)
        .where(MonitorSample.monitor_id == monitor_id)
        .order_by(MonitorSample.id.desc())
        .limit(limit)
    )
    return list(reversed(result.scalars().all()))


async def _monitor_payload(session: AsyncSession, monitor_id: int) -> dict[str, Any]:
    task = await session.get(MonitorTask, monitor_id)
    if task is None:
        raise HTTPException(status_code=404, detail="监控任务不存在")
    samples = await _samples_for(session, monitor_id)
    return monitor_out(task, samples)


@router.get("/monitors")
async def list_monitors(
    session: Annotated[AsyncSession, Depends(get_session)],
) -> dict[str, Any]:
    tasks = (
        await session.execute(
            select(MonitorTask).order_by(MonitorTask.id.desc()).limit(100)
        )
    ).scalars().unique().all()
    items = []
    for task in tasks:
        samples = await _samples_for(session, task.id, limit=20)
        items.append(monitor_out(task, samples))
    return {"items": items, "running_count": len(monitor_manager.running_ids())}


@router.post("/monitors")
async def create_monitor(
    body: MonitorCreateRequest,
    user: Annotated[User, Depends(get_current_user)],
    session: Annotated[AsyncSession, Depends(get_session)],
) -> dict[str, Any]:
    product = await session.get(Product, body.product_id)
    sku = await session.get(Sku, body.sku_id)
    if product is None or sku is None or sku.product_id != product.id:
        raise HTTPException(status_code=404, detail="商品或 SKU 不存在")
    if not sku.is_active:
        raise HTTPException(status_code=409, detail="目标 SKU 已停止销售")
    if body.max_purchase_quantity > body.target_quantity:
        body.max_purchase_quantity = body.target_quantity
    name = body.name or f"{product.name_ja} / {sku.spec_ja} 监控"
    monitor = MonitorTask(
        name=name[:100],
        user_id=user.id,
        product_id=product.id,
        sku_id=sku.id,
        target_quantity=body.target_quantity,
        stock_threshold=body.stock_threshold,
        max_purchase_quantity=body.max_purchase_quantity,
        interval_seconds=body.interval_seconds,
        max_checks=body.max_checks,
        max_runtime_seconds=body.max_runtime_seconds,
        strategy="atomic",
        status="idle",
    )
    session.add(monitor)
    await session.commit()
    await session.refresh(monitor)
    await log_event(
        "monitor.created",
        f"创建监控任务 #{monitor.id}：{name}",
        category="monitor",
        level="info",
        source="automation-console",
        payload={
            "monitor_id": monitor.id,
            "product_id": product.id,
            "sku_id": sku.id,
            "target_quantity": body.target_quantity,
            "stock_threshold": body.stock_threshold,
            "interval_seconds": body.interval_seconds,
        },
    )
    start_error: str | None = None
    if body.auto_start:
        try:
            await monitor_manager.start(monitor.id)
        except Exception as exc:
            start_error = str(exc)
    async with AsyncSessionLocal() as fresh:
        payload = await _monitor_payload(fresh, monitor.id)
    return {"monitor": payload, "start_error": start_error}


@router.post("/monitors/{monitor_id}/start")
async def start_monitor(monitor_id: int) -> dict[str, Any]:
    try:
        await monitor_manager.start(monitor_id)
    except LookupError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=409, detail=str(exc)) from exc
    async with AsyncSessionLocal() as fresh:
        return {"monitor": await _monitor_payload(fresh, monitor_id)}


@router.post("/monitors/{monitor_id}/stop")
async def stop_monitor(monitor_id: int) -> dict[str, Any]:
    task = await monitor_manager.stop(monitor_id, "手动停止")
    if task is None:
        raise HTTPException(status_code=404, detail="监控任务不存在")
    async with AsyncSessionLocal() as fresh:
        return {"monitor": await _monitor_payload(fresh, monitor_id)}


@router.delete("/monitors/{monitor_id}")
async def delete_monitor(
    monitor_id: int,
    session: Annotated[AsyncSession, Depends(get_session)],
) -> dict[str, Any]:
    existing = await session.get(MonitorTask, monitor_id)
    if existing is None:
        raise HTTPException(status_code=404, detail="监控任务不存在")
    await monitor_manager.delete(monitor_id)
    return {"ok": True, "deleted_id": monitor_id}


@router.get("/monitors/{monitor_id}/samples")
async def monitor_samples(
    monitor_id: int,
    session: Annotated[AsyncSession, Depends(get_session)],
    limit: int = Query(default=100, ge=1, le=500),
) -> dict[str, Any]:
    task = await session.get(MonitorTask, monitor_id)
    if task is None:
        raise HTTPException(status_code=404, detail="监控任务不存在")
    samples = await _samples_for(session, monitor_id, limit=limit)
    return {
        "items": [
            {
                "id": sample.id,
                "stock": sample.stock,
                "price": sample.price,
                "restock_detected": sample.restock_detected,
                "action": sample.action,
                "note": sample.note,
                "created_at": to_iso(sample.created_at),
            }
            for sample in samples
        ]
    }


@router.post("/monitors/{monitor_id}/restock")
async def restock_monitor_target(
    monitor_id: int,
    body: MonitorRestockRequest,
    session: Annotated[AsyncSession, Depends(get_session)],
) -> dict[str, Any]:
    task = await session.get(MonitorTask, monitor_id)
    if task is None:
        raise HTTPException(status_code=404, detail="监控任务不存在")
    try:
        result = await set_stock(
            task.sku_id,
            delta=body.delta,
            reason=f"monitor_manual_restock:{monitor_id}",
            strategy="manual",
            reference=f"monitor-{monitor_id}",
            source="automation-console",
        )
    except LookupError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    async with AsyncSessionLocal() as fresh:
        return {"stock": result, "monitor": await _monitor_payload(fresh, monitor_id)}
