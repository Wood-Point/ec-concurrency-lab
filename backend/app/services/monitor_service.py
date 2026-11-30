"""Background stock monitoring and automatic simulated purchasing."""

from __future__ import annotations

import asyncio
import logging
import secrets
from datetime import datetime

from sqlalchemy import select

from ..config import MAX_MONITOR_INTERVAL, MIN_MONITOR_INTERVAL
from ..database import AsyncSessionLocal
from ..models import MonitorSample, MonitorTask, Sku
from ..utils import utcnow
from .events import log_event
from .order_service import place_order

logger = logging.getLogger("eclab.monitor")


class MonitorManager:
    def __init__(self) -> None:
        self._tasks: dict[int, asyncio.Task] = {}
        self._guard = asyncio.Lock()

    def running_ids(self) -> list[int]:
        return [monitor_id for monitor_id, task in self._tasks.items() if not task.done()]

    async def start(self, monitor_id: int) -> MonitorTask:
        async with self._guard:
            existing = self._tasks.get(monitor_id)
            if existing is not None and not existing.done():
                async with AsyncSessionLocal() as session:
                    task = await session.get(MonitorTask, monitor_id)
                    if task is None:
                        raise LookupError("监控任务不存在")
                    return task

            async with AsyncSessionLocal() as session:
                task = await session.get(MonitorTask, monitor_id)
                if task is None:
                    raise LookupError("监控任务不存在")
                if not (MIN_MONITOR_INTERVAL <= task.interval_seconds <= MAX_MONITOR_INTERVAL):
                    raise ValueError("监控周期超出允许范围")
                sku = await session.get(Sku, task.sku_id)
                if sku is None or not sku.is_active:
                    raise ValueError("目标 SKU 不存在或已停止销售")
                task.status = "running"
                task.checks_count = 0
                task.purchased_quantity = 0
                task.restock_events = 0
                task.last_stock = None
                task.last_price = None
                task.last_checked_at = None
                task.started_at = utcnow()
                task.stopped_at = None
                task.stop_reason = None
                await session.commit()
                await session.refresh(task)

            runner = asyncio.create_task(self._loop(monitor_id), name=f"monitor-{monitor_id}")
            self._tasks[monitor_id] = runner
            runner.add_done_callback(lambda _task: self._tasks.pop(monitor_id, None))

        await log_event(
            "monitor.started",
            f"监控任务 #{monitor_id} 已启动",
            category="monitor",
            level="info",
            source=f"monitor-{monitor_id}",
            payload={"monitor_id": monitor_id},
        )
        async with AsyncSessionLocal() as session:
            task = await session.get(MonitorTask, monitor_id)
            if task is None:
                raise LookupError("监控任务不存在")
            return task

    async def stop(
        self, monitor_id: int, reason: str = "手动停止", *, log: bool = True
    ) -> MonitorTask | None:
        runner = self._tasks.pop(monitor_id, None)
        if runner is not None and not runner.done():
            runner.cancel()
            try:
                await runner
            except (asyncio.CancelledError, Exception):
                pass

        async with AsyncSessionLocal() as session:
            task = await session.get(MonitorTask, monitor_id)
            if task is None:
                return None
            if task.status == "running":
                task.status = "stopped"
                task.stop_reason = reason
                task.stopped_at = utcnow()
                await session.commit()
            await session.refresh(task)

        if log:
            await log_event(
                "monitor.stopped",
                f"监控任务 #{monitor_id} 已停止：{reason}",
                category="monitor",
                level="info",
                source=f"monitor-{monitor_id}",
                payload={"monitor_id": monitor_id, "reason": reason},
            )
        return task

    async def delete(self, monitor_id: int) -> bool:
        await self.stop(monitor_id, "删除任务", log=False)
        async with AsyncSessionLocal() as session:
            task = await session.get(MonitorTask, monitor_id)
            if task is None:
                return False
            from sqlalchemy import delete

            await session.execute(delete(MonitorSample).where(MonitorSample.monitor_id == monitor_id))
            await session.delete(task)
            await session.commit()
        await log_event(
            "monitor.deleted",
            f"监控任务 #{monitor_id} 已删除",
            category="monitor",
            level="info",
            source="monitor",
            payload={"monitor_id": monitor_id},
        )
        return True

    async def _finish(self, monitor_id: int, status: str, reason: str) -> None:
        async with AsyncSessionLocal() as session:
            task = await session.get(MonitorTask, monitor_id)
            if task is None or task.status != "running":
                return
            task.status = status
            task.stop_reason = reason
            task.stopped_at = utcnow()
            await session.commit()
        await log_event(
            "monitor.completed" if status == "completed" else "monitor.failed",
            f"监控任务 #{monitor_id} 结束：{reason}",
            category="monitor",
            level="success" if status == "completed" else "warning",
            source=f"monitor-{monitor_id}",
            payload={"monitor_id": monitor_id, "status": status, "reason": reason},
        )

    async def _loop(self, monitor_id: int) -> None:
        try:
            async with AsyncSessionLocal() as session:
                monitor = await session.get(MonitorTask, monitor_id)
                if monitor is None or monitor.status != "running":
                    return
                started_at = monitor.started_at or utcnow()
                interval = monitor.interval_seconds

            while True:
                async with AsyncSessionLocal() as session:
                    monitor = await session.get(MonitorTask, monitor_id)
                    if monitor is None or monitor.status != "running":
                        return
                    sku = await session.get(Sku, monitor.sku_id)
                    if sku is None or not sku.is_active:
                        await self._finish(monitor_id, "failed", "目标 SKU 已下架")
                        return

                    previous_stock = monitor.last_stock
                    restock = previous_stock is not None and sku.stock > previous_stock
                    monitor.checks_count += 1
                    monitor.last_stock = sku.stock
                    monitor.last_price = sku.price
                    monitor.last_checked_at = utcnow()
                    if restock:
                        monitor.restock_events += 1
                    check_number = monitor.checks_count
                    stock = sku.stock
                    price = sku.price
                    threshold = monitor.stock_threshold
                    target = monitor.target_quantity
                    purchased = monitor.purchased_quantity
                    max_purchase = monitor.max_purchase_quantity
                    max_checks = monitor.max_checks
                    max_runtime = monitor.max_runtime_seconds
                    strategy = monitor.strategy
                    sku_label = sku.spec_ja
                    sample = MonitorSample(
                        monitor_id=monitor_id,
                        stock=stock,
                        price=price,
                        restock_detected=restock,
                        action="restock_detected" if restock else "observe",
                        note=(
                            f"库存由 {previous_stock} 增至 {stock}"
                            if restock
                            else None
                        ),
                    )
                    session.add(sample)
                    await session.commit()
                    await session.refresh(sample)
                    sample_id = sample.id

                await log_event(
                    "monitor.check",
                    f"监控 #{monitor_id} 轮询第 {check_number} 次：库存 {stock} 件 / ¥{price:,}",
                    category="monitor",
                    level="info",
                    source=f"monitor-{monitor_id}",
                    payload={
                        "monitor_id": monitor_id,
                        "check": check_number,
                        "sku_id": sku.id,
                        "sku_label": sku_label,
                        "stock": stock,
                        "price": price,
                        "restock": restock,
                    },
                )
                if restock:
                    await log_event(
                        "monitor.restock_detected",
                        f"补货事件：监控 #{monitor_id} 发现库存 +{stock - (previous_stock or 0)}",
                        category="monitor",
                        level="success",
                        source=f"monitor-{monitor_id}",
                        payload={
                            "monitor_id": monitor_id,
                            "previous_stock": previous_stock,
                            "stock": stock,
                            "sku_id": sku.id,
                        },
                    )

                remaining = max(target - purchased, 0)
                trigger = remaining > 0 and stock >= threshold
                if trigger:
                    quantity = min(max_purchase, remaining, stock)
                    if quantity > 0:
                        await log_event(
                            "monitor.trigger",
                            f"触发自动购买：监控 #{monitor_id} 尝试购买 {quantity} 件",
                            category="monitor",
                            level="info",
                            source=f"monitor-{monitor_id}",
                            payload={
                                "monitor_id": monitor_id,
                                "sku_id": sku.id,
                                "quantity": quantity,
                                "stock": stock,
                                "threshold": threshold,
                            },
                        )
                        result = await place_order(
                            user_id=monitor.user_id,
                            items=[(monitor.sku_id, quantity)],
                            idempotency_key=(
                                f"monitor-{monitor_id}-{check_number}-{secrets.token_hex(4)}"
                            ),
                            source="bot",
                            strategy=strategy,
                            record_failure=False,
                            emit_events=True,
                        )
                        purchased_after = purchased
                        status = "running"
                        async with AsyncSessionLocal() as session:
                            current = await session.get(MonitorTask, monitor_id)
                            if current is not None:
                                if result.success and result.order is not None:
                                    current.purchased_quantity += result.order.quantity
                                sample_row = await session.get(MonitorSample, sample_id)
                                if sample_row is not None:
                                    if result.success and result.order is not None:
                                        sample_row.action = "purchased"
                                        sample_row.note = f"模拟订单 {result.order.order_no}"
                                    else:
                                        sample_row.action = "purchase_failed"
                                        sample_row.note = result.reason
                                await session.commit()
                                purchased_after = current.purchased_quantity
                                status = current.status
                        if result.success and result.order is not None:
                            await log_event(
                                "monitor.purchase_success",
                                f"机器人自动购买成功：{result.order.order_no}",
                                category="bot",
                                level="success",
                                source=f"monitor-{monitor_id}",
                                payload={
                                    "monitor_id": monitor_id,
                                    "order_no": result.order.order_no,
                                    "quantity": result.order.quantity,
                                    "stock": stock,
                                },
                            )
                        else:
                            await log_event(
                                "monitor.purchase_failed",
                                f"机器人自动购买失败：{result.reason}",
                                category="bot",
                                level="warning",
                                source=f"monitor-{monitor_id}",
                                payload={
                                    "monitor_id": monitor_id,
                                    "reason": result.reason,
                                    "quantity": quantity,
                                },
                            )
                        purchased = purchased_after
                        if status != "running":
                            return

                elapsed = (utcnow() - started_at).total_seconds()
                if purchased >= target:
                    await self._finish(monitor_id, "completed", "已达到目标购买数量")
                    return
                if max_checks is not None and check_number >= max_checks:
                    await self._finish(monitor_id, "completed", f"已达到最大检查次数 {max_checks}")
                    return
                if max_runtime is not None and elapsed >= max_runtime:
                    await self._finish(
                        monitor_id, "completed", f"已达到最长运行时间 {max_runtime} 秒"
                    )
                    return

                await asyncio.sleep(interval)
        except asyncio.CancelledError:
            raise
        except Exception:
            logger.exception("Monitor %s crashed", monitor_id)
            try:
                await self._finish(monitor_id, "failed", "监控循环异常，请查看服务日志")
            except Exception:
                logger.exception("Could not persist monitor failure")
        finally:
            self._tasks.pop(monitor_id, None)

    async def shutdown(self) -> None:
        tasks = list(self._tasks.items())
        for monitor_id, runner in tasks:
            runner.cancel()
        for monitor_id, runner in tasks:
            try:
                await runner
            except (asyncio.CancelledError, Exception):
                pass
        self._tasks.clear()


monitor_manager = MonitorManager()


async def recover_interrupted_monitors() -> None:
    """Tasks cannot survive a process restart; clearly mark them as stopped."""
    async with AsyncSessionLocal() as session:
        result = await session.execute(
            select(MonitorTask).where(MonitorTask.status == "running")
        )
        tasks = result.scalars().all()
        if not tasks:
            return
        for task in tasks:
            task.status = "stopped"
            task.stop_reason = "服务重启，任务已安全停止"
            task.stopped_at = utcnow()
        await session.commit()
    await log_event(
        "monitor.recovered",
        f"服务重启：{len(tasks)} 个监控任务已安全停止",
        category="system",
        level="warning",
        source="system",
        payload={"count": len(tasks)},
    )
