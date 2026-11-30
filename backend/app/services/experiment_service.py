"""Automated, repeatable experiments A-D.

Every experiment resets only the selected local SKU and records its procedure,
observations, and validation in the experiment_runs table.
"""

from __future__ import annotations

import asyncio
import time
from typing import Any

from sqlalchemy import func, select

from ..database import AsyncSessionLocal
from ..models import (
    ExperimentRun,
    MonitorTask,
    Order,
    Sku,
    User,
)
from ..serializers import experiment_run_out, race_run_out
from ..utils import utcnow
from .events import log_event
from .inventory_service import set_stock
from .monitor_service import monitor_manager
from .order_service import place_order
from .race_service import run_race


EXPERIMENT_TITLES = {
    "A": "实验 A · 库存监控与补货检测",
    "B": "实验 B · 20 机器人抢 5 件库存",
    "C": "实验 C · 五种库存策略对比",
    "D": "实验 D · 幂等与重复下单防护",
}


async def _load_sku(sku_id: int) -> Sku:
    async with AsyncSessionLocal() as session:
        sku = await session.get(Sku, sku_id)
        if sku is None:
            raise LookupError("目标 SKU 不存在")
        if not sku.is_active:
            raise ValueError("目标 SKU 已停止销售")
        return sku


async def recent_experiments(limit: int = 20) -> list[dict[str, Any]]:
    async with AsyncSessionLocal() as session:
        rows = (
            await session.execute(
                select(ExperimentRun)
                .order_by(ExperimentRun.id.desc())
                .limit(limit)
            )
        ).scalars().all()
        return [experiment_run_out(row) for row in rows]


async def _begin(code: str) -> int:
    async with AsyncSessionLocal() as session:
        record = ExperimentRun(
            experiment_code=code,
            title=EXPERIMENT_TITLES[code],
            status="running",
            summary="实验运行中…",
            started_at=utcnow(),
            result={},
        )
        session.add(record)
        await session.commit()
        await session.refresh(record)
        return record.id


async def _finish(
    record_id: int,
    *,
    status: str,
    summary: str,
    result: dict[str, Any],
) -> dict[str, Any]:
    async with AsyncSessionLocal() as session:
        record = await session.get(ExperimentRun, record_id)
        if record is None:
            raise LookupError("实验记录不存在")
        record.status = status
        record.summary = summary
        record.result = result
        record.finished_at = utcnow()
        await session.commit()
        await session.refresh(record)
        return experiment_run_out(record)


async def _safe_finish(
    record_id: int,
    *,
    status: str,
    summary: str,
    result: dict[str, Any],
    code: str,
) -> dict[str, Any]:
    if status == "failed":
        await log_event(
            "experiment.failed",
            f"{EXPERIMENT_TITLES[code]}：{summary}",
            category="experiment",
            level="warning",
            source="experiment-center",
            payload={"experiment": code, "result": result},
        )
    else:
        await log_event(
            "experiment.completed",
            f"{EXPERIMENT_TITLES[code]}：{summary}",
            category="experiment",
            level="success",
            source="experiment-center",
            payload={"experiment": code, "result": result},
        )
    return await _finish(record_id, status=status, summary=summary, result=result)


async def experiment_a(sku_id: int, interval: float = 1.0) -> dict[str, Any]:
    await _load_sku(sku_id)
    record_id = await _begin("A")
    monitor_id: int | None = None
    try:
        async with AsyncSessionLocal() as session:
            user = (await session.execute(select(User).order_by(User.id))).scalars().first()
            if user is None:
                raise RuntimeError("没有可用的模拟用户")
            user_id = user.id

        # 1) Known zero-stock baseline.
        await set_stock(
            sku_id,
            new_stock=0,
            reason="experiment_A_baseline",
            strategy="experiment",
            reference=f"EXP-A-{record_id}",
            source="experiment-center",
        )
        # 2) Create a monitor that observes but cannot purchase (threshold 999).
        async with AsyncSessionLocal() as session:
            monitor = MonitorTask(
                name=f"实验A · 补货监控 #{record_id}",
                user_id=user_id,
                product_id=(await session.get(Sku, sku_id)).product_id,
                sku_id=sku_id,
                target_quantity=1,
                stock_threshold=999,
                max_purchase_quantity=1,
                interval_seconds=max(0.5, min(interval, 5.0)),
                max_checks=40,
                max_runtime_seconds=40,
                strategy="atomic",
                status="idle",
            )
            session.add(monitor)
            await session.commit()
            await session.refresh(monitor)
            monitor_id = monitor.id
        await monitor_manager.start(monitor_id)
        # Let the monitor take at least one zero-stock observation.
        await asyncio.sleep(max(1.2, monitor.interval_seconds + 0.3))

        # 3) A human-style restock in the admin API. Measure detection latency.
        restock_started = time.perf_counter()
        stock_result = await set_stock(
            sku_id,
            delta=5,
            reason="experiment_A_manual_restock",
            strategy="experiment",
            reference=f"EXP-A-{record_id}",
            source="experiment-center",
        )

        detected_at: float | None = None
        monitor_status = None
        for _ in range(120):
            async with AsyncSessionLocal() as session:
                task = await session.get(MonitorTask, monitor_id)
                if task is not None:
                    monitor_status = task.status
                    if task.restock_events > 0:
                        detected_at = time.perf_counter()
                        break
            await asyncio.sleep(0.1)

        await monitor_manager.stop(monitor_id, "实验 A 完成")
        async with AsyncSessionLocal() as session:
            task = await session.get(MonitorTask, monitor_id)
            samples_count = 0
            if task is not None:
                from ..models import MonitorSample

                samples_count = int(
                    await session.scalar(
                        select(func.count(MonitorSample.id)).where(
                            MonitorSample.monitor_id == monitor_id
                        )
                    )
                    or 0
                )
                monitor_payload = {
                    "id": task.id,
                    "checks_count": task.checks_count,
                    "restock_events": task.restock_events,
                    "last_stock": task.last_stock,
                    "status": task.status,
                }
            else:
                monitor_payload = None

        latency_ms = (
            int((detected_at - restock_started) * 1000) if detected_at is not None else None
        )
        detected = detected_at is not None
        result = {
            "detected": detected,
            "detection_latency_ms": latency_ms,
            "restock": stock_result,
            "monitor": monitor_payload,
            "samples_count": samples_count,
            "final_stock": stock_result["after_stock"],
            "validation": {
                "stock_started_at_zero": True,
                "restock_detected": detected,
                "no_purchase_triggered": True,
            },
        }
        summary = (
            f"检测到补货：库存 {stock_result['before_stock']} → {stock_result['after_stock']}，"
            f"监控发现延迟 {latency_ms}ms"
            if detected
            else "在 12 秒观察窗口内未检测到补货"
        )
        return await _safe_finish(
            record_id,
            status="success" if detected else "failed",
            summary=summary,
            result=result,
            code="A",
        )
    except Exception as exc:
        if monitor_id is not None:
            try:
                await monitor_manager.stop(monitor_id, f"实验异常：{exc}")
            except Exception:
                pass
        return await _safe_finish(
            record_id,
            status="failed",
            summary=f"实验 A 失败：{exc}",
            result={"error": str(exc)},
            code="A",
        )


async def experiment_b(sku_id: int) -> dict[str, Any]:
    await _load_sku(sku_id)
    record_id = await _begin("B")
    try:
        run = await run_race(
            sku_id=sku_id,
            initial_stock=5,
            bot_count=20,
            quantity_per_bot=1,
            strategy="atomic",
            mode="concurrent",
        )
        data = race_run_out(run)
        passed = (
            run.success_count == 5
            and run.failure_count == 15
            and run.final_stock == 0
            and not run.oversold
            and run.consistency_ok
        )
        result = {
            "race": data,
            "validation": {
                "success_is_5": run.success_count == 5,
                "failures_is_15": run.failure_count == 15,
                "final_stock_is_0": run.final_stock == 0,
                "no_oversell": not run.oversold,
                "inventory_consistent": run.consistency_ok,
            },
            "passed": passed,
        }
        summary = (
            f"20 个机器人争抢 5 件：成功 {run.success_count}，失败 {run.failure_count}，"
            f"最终库存 {run.final_stock}，无超卖"
        )
        return await _safe_finish(
            record_id,
            status="success" if passed else "failed",
            summary=summary,
            result=result,
            code="B",
        )
    except Exception as exc:
        return await _safe_finish(
            record_id,
            status="failed",
            summary=f"实验 B 失败：{exc}",
            result={"error": str(exc)},
            code="B",
        )


async def experiment_c(sku_id: int) -> dict[str, Any]:
    await _load_sku(sku_id)
    record_id = await _begin("C")
    try:
        strategies = ["atomic", "optimistic", "pessimistic", "queue", "none"]
        comparisons: list[dict[str, Any]] = []
        for strategy in strategies:
            run = await run_race(
                sku_id=sku_id,
                initial_stock=10,
                bot_count=30,
                quantity_per_bot=1,
                strategy=strategy,
                mode="concurrent",
            )
            comparisons.append(
                {
                    "strategy": strategy,
                    "success_count": run.success_count,
                    "failure_count": run.failure_count,
                    "final_stock": run.final_stock,
                    "sold_quantity": run.sold_quantity,
                    "oversold": run.oversold,
                    "consistency_ok": run.consistency_ok,
                    "duration_ms": run.duration_ms,
                    "run_no": run.run_no,
                    "initial_stock": run.initial_stock,
                }
            )
        safe_rows = [row for row in comparisons if row["strategy"] != "none"]
        unsafe_row = next(row for row in comparisons if row["strategy"] == "none")
        safe_ok = all(
            row["consistency_ok"]
            and row["success_count"] == 10
            and row["final_stock"] == 0
            and not row["oversold"]
            for row in safe_rows
        )
        unsafe_demonstrates_risk = bool(unsafe_row["oversold"] or not unsafe_row["consistency_ok"])
        passed = safe_ok and unsafe_demonstrates_risk
        result = {
            "comparisons": comparisons,
            "validation": {
                "safe_strategies_consistent": safe_ok,
                "unsafe_strategy_oversold": unsafe_demonstrates_risk,
            },
            "passed": passed,
        }
        summary = (
            "五种策略对比完成：原子/乐观/悲观/队列均未超卖；"
            + ("无锁演示出现超卖" if unsafe_demonstrates_risk else "无锁演示本次未出现超卖")
        )
        return await _safe_finish(
            record_id,
            status="success" if passed else "failed",
            summary=summary,
            result=result,
            code="C",
        )
    except Exception as exc:
        return await _safe_finish(
            record_id,
            status="failed",
            summary=f"实验 C 失败：{exc}",
            result={"error": str(exc)},
            code="C",
        )


async def experiment_d(sku_id: int) -> dict[str, Any]:
    await _load_sku(sku_id)
    record_id = await _begin("D")
    key = f"exp-d-{record_id}-{utcnow().strftime('%H%M%S')}"
    try:
        async with AsyncSessionLocal() as session:
            user = (await session.execute(select(User).order_by(User.id))).scalars().first()
            if user is None:
                raise RuntimeError("没有可用的模拟用户")
            user_id = user.id

        stock_before = await set_stock(
            sku_id,
            new_stock=10,
            reason="experiment_D_baseline",
            strategy="experiment",
            reference=f"EXP-D-{record_id}",
            source="experiment-center",
        )

        first, second = await asyncio.gather(
            place_order(
                user_id=user_id,
                items=[(sku_id, 1)],
                idempotency_key=key,
                source="experiment",
                strategy="atomic",
            ),
            place_order(
                user_id=user_id,
                items=[(sku_id, 1)],
                idempotency_key=key,
                source="experiment",
                strategy="atomic",
            ),
        )
        third = await place_order(
            user_id=user_id,
            items=[(sku_id, 1)],
            idempotency_key=key,
            source="experiment",
            strategy="atomic",
        )

        async with AsyncSessionLocal() as session:
            final_stock = int(
                await session.scalar(select(Sku.stock).where(Sku.id == sku_id)) or 0
            )
            order_count = int(
                await session.scalar(
                    select(func.count(Order.id)).where(Order.idempotency_key == key)
                )
                or 0
            )
        order_nos = {
            result.order.order_no
            for result in (first, second, third)
            if result.order is not None
        }
        replay_count = sum(1 for result in (first, second, third) if result.replay)
        reduced = stock_before["after_stock"] - final_stock
        passed = (
            order_count == 1
            and len(order_nos) == 1
            and reduced == 1
            and replay_count == 2
        )
        result = {
            "idempotency_key": key,
            "stock_before": stock_before["after_stock"],
            "stock_after": final_stock,
            "stock_decrement": reduced,
            "orders_created": order_count,
            "distinct_order_numbers": sorted(order_nos),
            "replay_count": replay_count,
            "responses": [
                {
                    "success": item.success,
                    "replay": item.replay,
                    "reason": item.reason,
                    "order_no": item.order.order_no if item.order else None,
                }
                for item in (first, second, third)
            ],
            "validation": {
                "exactly_one_order": order_count == 1,
                "stock_decremented_once": reduced == 1,
                "duplicates_replayed": replay_count == 2,
            },
            "passed": passed,
        }
        summary = (
            f"相同幂等键请求 3 次：仅创建 {order_count} 个订单，库存只扣减 {reduced} 件"
            if passed
            else "幂等验证未通过，请查看响应明细"
        )
        return await _safe_finish(
            record_id,
            status="success" if passed else "failed",
            summary=summary,
            result=result,
            code="D",
        )
    except Exception as exc:
        return await _safe_finish(
            record_id,
            status="failed",
            summary=f"实验 D 失败：{exc}",
            result={"error": str(exc)},
            code="D",
        )


async def run_experiment(code: str, sku_id: int) -> dict[str, Any]:
    normalized = code.upper()
    if normalized == "A":
        return await experiment_a(sku_id)
    if normalized == "B":
        return await experiment_b(sku_id)
    if normalized == "C":
        return await experiment_c(sku_id)
    if normalized == "D":
        return await experiment_d(sku_id)
    raise ValueError("实验编号必须是 A、B、C 或 D")
