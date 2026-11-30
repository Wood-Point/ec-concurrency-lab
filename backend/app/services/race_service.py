"""Concurrent purchasing experiments.

Five deliberately different stock strategies are implemented:

* ``none``       - unsafe read-then-write demo that intentionally loses updates.
* ``atomic``     - conditional UPDATE ... WHERE stock >= qty.
* ``optimistic`` - version column CAS with retries.
* ``pessimistic``- per-SKU mutual exclusion plus a single database transaction.
* ``queue``      - a FIFO worker owns the SKU, serializing requests.

SQLite has no ``SELECT ... FOR UPDATE``. The pessimistic strategy therefore
uses an in-process per-SKU lock as the row-lock stand-in; the README explains
the tradeoff and how a PostgreSQL deployment would use ``FOR UPDATE`` instead.
"""

from __future__ import annotations

import asyncio
import logging
import random
import secrets
import time
from dataclasses import dataclass, field
from datetime import datetime
from typing import Any, Awaitable, Callable

from sqlalchemy import select, update
from sqlalchemy.orm import selectinload

from ..config import MAX_BOTS_PER_RACE, MAX_RACE_STOCK
from ..database import AsyncSessionLocal
from ..models import (
    InventoryHistory,
    RaceAttempt,
    RaceRun,
    Sku,
    User,
)
from ..serializers import race_run_out
from ..utils import make_run_no, utcnow
from .events import broadcast_race_attempt, log_event
from .order_service import build_order

logger = logging.getLogger("eclab.race")

VALID_STRATEGIES = {"none", "atomic", "optimistic", "pessimistic", "queue"}
VALID_MODES = {"sequential", "concurrent", "multi_user"}

_sku_run_locks: dict[int, asyncio.Lock] = {}
_pessimistic_locks: dict[int, asyncio.Lock] = {}
_active_race_bots = 0


def race_runtime_state() -> dict[str, int]:
    return {"active_race_bots": _active_race_bots}


@dataclass
class BotOutcome:
    bot_id: str
    user_id: int
    user_name: str
    status: str
    quantity: int
    order_no: str | None = None
    failure_reason: str | None = None
    latency_ms: int = 0
    queue_wait_ms: int = 0
    resulting_stock: int | None = None
    created_at: datetime = field(default_factory=utcnow)


@dataclass
class SkuSnapshot:
    sku_id: int
    product_id: int
    sku_code: str
    sku_label: str
    product_name: str
    image_key: str
    unit_price: int


def _get_lock(store: dict[int, asyncio.Lock], sku_id: int) -> asyncio.Lock:
    lock = store.get(sku_id)
    if lock is None:
        lock = asyncio.Lock()
        store[sku_id] = lock
    return lock


def _history(
    sku_id: int,
    change: int,
    before: int,
    after: int,
    strategy: str,
    reference: str,
    reason: str = "race_purchase",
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


def _snapshot_dict(snapshot: SkuSnapshot, quantity: int) -> dict[str, Any]:
    return {
        "sku_id": snapshot.sku_id,
        "quantity": quantity,
        "unit_price": snapshot.unit_price,
        "product_name": snapshot.product_name,
        "sku_label": snapshot.sku_label,
        "image_key": snapshot.image_key,
    }


async def _read_current_stock(sku_id: int) -> int | None:
    async with AsyncSessionLocal() as session:
        return await session.scalar(select(Sku.stock).where(Sku.id == sku_id))


async def _atomic_attempt(
    *,
    snapshot: SkuSnapshot,
    user_id: int,
    user_name: str,
    quantity: int,
    bot_index: int,
    run_no: str,
    strategy: str = "atomic",
    queue_wait_ms: int = 0,
) -> BotOutcome:
    started = time.perf_counter()
    bot_id = f"BOT-{bot_index + 1:03d}"
    idempotency_key = f"race-{run_no}-{bot_id}-{secrets.token_hex(3)}"
    try:
        async with AsyncSessionLocal() as session:
            result = await session.execute(
                update(Sku)
                .where(
                    Sku.id == snapshot.sku_id,
                    Sku.is_active.is_(True),
                    Sku.stock >= quantity,
                )
                .values(stock=Sku.stock - quantity, version=Sku.version + 1)
            )
            if result.rowcount != 1:
                await session.rollback()
                current = await _read_current_stock(snapshot.sku_id)
                return BotOutcome(
                    bot_id=bot_id,
                    user_id=user_id,
                    user_name=user_name,
                    status="failed",
                    quantity=quantity,
                    failure_reason="库存不足（条件更新未命中）",
                    latency_ms=int((time.perf_counter() - started) * 1000),
                    queue_wait_ms=queue_wait_ms,
                    resulting_stock=current,
                )

            after = await session.scalar(
                select(Sku.stock).where(Sku.id == snapshot.sku_id)
            )
            after = int(after or 0)
            session.add(
                _history(
                    snapshot.sku_id,
                    -quantity,
                    after + quantity,
                    after,
                    strategy,
                    run_no,
                )
            )
            order = await build_order(
                session,
                user_id=user_id,
                snapshots=[_snapshot_dict(snapshot, quantity)],
                idempotency_key=idempotency_key,
                source="race",
                strategy=strategy,
                shipping_fee=0,
            )
            await session.commit()
            return BotOutcome(
                bot_id=bot_id,
                user_id=user_id,
                user_name=user_name,
                status="success",
                quantity=quantity,
                order_no=order.order_no,
                latency_ms=int((time.perf_counter() - started) * 1000),
                queue_wait_ms=queue_wait_ms,
                resulting_stock=after,
            )
    except Exception as exc:  # one bot must never crash the entire arena
        logger.exception("Atomic race attempt failed")
        return BotOutcome(
            bot_id=bot_id,
            user_id=user_id,
            user_name=user_name,
            status="failed",
            quantity=quantity,
            failure_reason=f"事务异常：{type(exc).__name__}",
            latency_ms=int((time.perf_counter() - started) * 1000),
            queue_wait_ms=queue_wait_ms,
        )


async def _unsafe_attempt(
    *,
    snapshot: SkuSnapshot,
    user_id: int,
    user_name: str,
    quantity: int,
    bot_index: int,
    run_no: str,
) -> BotOutcome:
    """The intentionally broken strategy: read, pause, write a stale value.

    This is what can happen without atomicity. It exists only to make the
    failure mode observable; it is never used by the storefront or cart.
    """
    started = time.perf_counter()
    bot_id = f"BOT-{bot_index + 1:03d}"
    idempotency_key = f"race-{run_no}-{bot_id}-{secrets.token_hex(3)}"
    try:
        observed = await _read_current_stock(snapshot.sku_id)
        observed = int(observed or 0)
        if observed < quantity:
            return BotOutcome(
                bot_id=bot_id,
                user_id=user_id,
                user_name=user_name,
                status="failed",
                quantity=quantity,
                failure_reason="库存不足（无锁读取）",
                latency_ms=int((time.perf_counter() - started) * 1000),
                resulting_stock=observed,
            )

        # A realistic small window between check and use. All bots can observe
        # the same stock and then overwrite one another.
        await asyncio.sleep(0.025 + random.random() * 0.02)
        new_stock = max(0, observed - quantity)
        async with AsyncSessionLocal() as session:
            await session.execute(
                update(Sku)
                .where(Sku.id == snapshot.sku_id)
                .values(stock=new_stock, version=Sku.version + 1)
            )
            current = await session.scalar(
                select(Sku.stock).where(Sku.id == snapshot.sku_id)
            )
            current = int(current or 0)
            session.add(
                _history(
                    snapshot.sku_id,
                    new_stock - observed,
                    observed,
                    new_stock,
                    "none",
                    run_no,
                    reason="race_unsafe_lost_update",
                )
            )
            order = await build_order(
                session,
                user_id=user_id,
                snapshots=[_snapshot_dict(snapshot, quantity)],
                idempotency_key=idempotency_key,
                source="race",
                strategy="none",
                shipping_fee=0,
            )
            await session.commit()
            return BotOutcome(
                bot_id=bot_id,
                user_id=user_id,
                user_name=user_name,
                status="success",
                quantity=quantity,
                order_no=order.order_no,
                latency_ms=int((time.perf_counter() - started) * 1000),
                resulting_stock=current,
            )
    except Exception as exc:
        logger.exception("Unsafe race attempt failed")
        return BotOutcome(
            bot_id=bot_id,
            user_id=user_id,
            user_name=user_name,
            status="failed",
            quantity=quantity,
            failure_reason=f"事务异常：{type(exc).__name__}",
            latency_ms=int((time.perf_counter() - started) * 1000),
        )


async def _optimistic_attempt(
    *,
    snapshot: SkuSnapshot,
    user_id: int,
    user_name: str,
    quantity: int,
    bot_index: int,
    run_no: str,
) -> BotOutcome:
    started = time.perf_counter()
    bot_id = f"BOT-{bot_index + 1:03d}"
    last_conflict = False
    for retry in range(7):
        async with AsyncSessionLocal() as read_session:
            row = await read_session.execute(
                select(Sku.stock, Sku.version).where(Sku.id == snapshot.sku_id)
            )
            current = row.one_or_none()
        if current is None:
            return BotOutcome(
                bot_id=bot_id,
                user_id=user_id,
                user_name=user_name,
                status="failed",
                quantity=quantity,
                failure_reason="SKU 不存在",
                latency_ms=int((time.perf_counter() - started) * 1000),
            )
        observed_stock, observed_version = int(current.stock), int(current.version)
        if observed_stock < quantity:
            return BotOutcome(
                bot_id=bot_id,
                user_id=user_id,
                user_name=user_name,
                status="failed",
                quantity=quantity,
                failure_reason=f"库存不足（乐观锁读，剩 {observed_stock}）",
                latency_ms=int((time.perf_counter() - started) * 1000),
                resulting_stock=observed_stock,
            )

        # Let several bots share the same version so CAS conflict is real.
        await asyncio.sleep(0.008 + random.random() * 0.008)
        idempotency_key = (
            f"race-{run_no}-{bot_id}-{retry}-{secrets.token_hex(3)}"
        )
        try:
            async with AsyncSessionLocal() as session:
                result = await session.execute(
                    update(Sku)
                    .where(
                        Sku.id == snapshot.sku_id,
                        Sku.version == observed_version,
                        Sku.stock >= quantity,
                    )
                    .values(stock=Sku.stock - quantity, version=Sku.version + 1)
                )
                if result.rowcount != 1:
                    await session.rollback()
                    last_conflict = True
                    await asyncio.sleep(0.002 + random.random() * 0.004)
                    continue
                after = await session.scalar(
                    select(Sku.stock).where(Sku.id == snapshot.sku_id)
                )
                after = int(after or 0)
                session.add(
                    _history(
                        snapshot.sku_id,
                        -quantity,
                        after + quantity,
                        after,
                        "optimistic",
                        run_no,
                    )
                )
                order = await build_order(
                    session,
                    user_id=user_id,
                    snapshots=[_snapshot_dict(snapshot, quantity)],
                    idempotency_key=idempotency_key,
                    source="race",
                    strategy="optimistic",
                    shipping_fee=0,
                )
                await session.commit()
                return BotOutcome(
                    bot_id=bot_id,
                    user_id=user_id,
                    user_name=user_name,
                    status="success",
                    quantity=quantity,
                    order_no=order.order_no,
                    latency_ms=int((time.perf_counter() - started) * 1000),
                    resulting_stock=after,
                )
        except Exception:
            logger.exception("Optimistic race attempt exception")
            last_conflict = True
            await asyncio.sleep(0.005)

    return BotOutcome(
        bot_id=bot_id,
        user_id=user_id,
        user_name=user_name,
        status="failed",
        quantity=quantity,
        failure_reason=(
            "乐观锁冲突重试耗尽"
            if last_conflict
            else "库存不足"
        ),
        latency_ms=int((time.perf_counter() - started) * 1000),
    )


async def _pessimistic_attempt(
    *,
    snapshot: SkuSnapshot,
    user_id: int,
    user_name: str,
    quantity: int,
    bot_index: int,
    run_no: str,
) -> BotOutcome:
    started = time.perf_counter()
    bot_id = f"BOT-{bot_index + 1:03d}"
    lock = _get_lock(_pessimistic_locks, snapshot.sku_id)
    locked_at: float | None = None
    try:
        async with lock:
            locked_at = time.perf_counter()
            idempotency_key = f"race-{run_no}-{bot_id}-{secrets.token_hex(3)}"
            async with AsyncSessionLocal() as session:
                bind = session.bind
                dialect = bind.dialect.name if bind is not None else "sqlite"
                statement = select(Sku).where(Sku.id == snapshot.sku_id)
                if dialect != "sqlite":
                    statement = statement.with_for_update()
                sku = (await session.execute(statement)).scalar_one_or_none()
                if sku is None or sku.stock < quantity:
                    stock_value = sku.stock if sku else 0
                    await session.rollback()
                    return BotOutcome(
                        bot_id=bot_id,
                        user_id=user_id,
                        user_name=user_name,
                        status="failed",
                        quantity=quantity,
                        failure_reason=f"库存不足（行锁内剩余 {stock_value}）",
                        latency_ms=int((time.perf_counter() - started) * 1000),
                        queue_wait_ms=int((locked_at - started) * 1000),
                        resulting_stock=stock_value,
                    )
                before = sku.stock
                sku.stock -= quantity
                sku.version += 1
                session.add(
                    _history(
                        snapshot.sku_id,
                        -quantity,
                        before,
                        sku.stock,
                        "pessimistic",
                        run_no,
                    )
                )
                order = await build_order(
                    session,
                    user_id=user_id,
                    snapshots=[_snapshot_dict(snapshot, quantity)],
                    idempotency_key=idempotency_key,
                    source="race",
                    strategy="pessimistic",
                    shipping_fee=0,
                )
                await session.commit()
                return BotOutcome(
                    bot_id=bot_id,
                    user_id=user_id,
                    user_name=user_name,
                    status="success",
                    quantity=quantity,
                    order_no=order.order_no,
                    latency_ms=int((time.perf_counter() - started) * 1000),
                    queue_wait_ms=int((locked_at - started) * 1000),
                    resulting_stock=sku.stock,
                )
    except Exception as exc:
        logger.exception("Pessimistic race attempt failed")
        return BotOutcome(
            bot_id=bot_id,
            user_id=user_id,
            user_name=user_name,
            status="failed",
            quantity=quantity,
            failure_reason=f"锁/事务异常：{type(exc).__name__}",
            latency_ms=int((time.perf_counter() - started) * 1000),
            queue_wait_ms=int(((locked_at or started) - started) * 1000),
        )


async def _run_strategy(
    strategy: str,
    snapshot: SkuSnapshot,
    user_id: int,
    user_name: str,
    quantity: int,
    bot_index: int,
    run_no: str,
    queue_wait_ms: int = 0,
) -> BotOutcome:
    if strategy == "none":
        return await _unsafe_attempt(
            snapshot=snapshot,
            user_id=user_id,
            user_name=user_name,
            quantity=quantity,
            bot_index=bot_index,
            run_no=run_no,
        )
    if strategy == "optimistic":
        return await _optimistic_attempt(
            snapshot=snapshot,
            user_id=user_id,
            user_name=user_name,
            quantity=quantity,
            bot_index=bot_index,
            run_no=run_no,
        )
    if strategy == "pessimistic":
        return await _pessimistic_attempt(
            snapshot=snapshot,
            user_id=user_id,
            user_name=user_name,
            quantity=quantity,
            bot_index=bot_index,
            run_no=run_no,
        )
    return await _atomic_attempt(
        snapshot=snapshot,
        user_id=user_id,
        user_name=user_name,
        quantity=quantity,
        bot_index=bot_index,
        run_no=run_no,
        strategy="atomic" if strategy == "queue" else strategy,
        queue_wait_ms=queue_wait_ms,
    )


async def _publish_attempt(run_no: str, strategy: str, outcome: BotOutcome) -> None:
    await broadcast_race_attempt(
        {
            "run_no": run_no,
            "strategy": strategy,
            "bot_id": outcome.bot_id,
            "user_id": outcome.user_id,
            "user_name": outcome.user_name,
            "status": outcome.status,
            "quantity": outcome.quantity,
            "order_no": outcome.order_no,
            "failure_reason": outcome.failure_reason,
            "latency_ms": outcome.latency_ms,
            "queue_wait_ms": outcome.queue_wait_ms,
            "resulting_stock": outcome.resulting_stock,
        }
    )


async def _execute_bot(
    *,
    strategy: str,
    snapshot: SkuSnapshot,
    user_id: int,
    user_name: str,
    quantity: int,
    bot_index: int,
    run_no: str,
) -> BotOutcome:
    started = time.perf_counter()
    outcome = await _run_strategy(
        strategy,
        snapshot,
        user_id,
        user_name,
        quantity,
        bot_index,
        run_no,
    )
    outcome.latency_ms = max(outcome.latency_ms, int((time.perf_counter() - started) * 1000))
    await _publish_attempt(run_no, strategy, outcome)
    return outcome


async def _run_queue(
    *,
    snapshot: SkuSnapshot,
    bots: list[tuple[int, int, str]],
    quantity: int,
    run_no: str,
    start_barrier: asyncio.Event | None,
) -> list[BotOutcome]:
    queue: asyncio.Queue = asyncio.Queue()
    outcomes: list[BotOutcome] = []
    loop = asyncio.get_running_loop()

    async def worker() -> None:
        while True:
            job = await queue.get()
            try:
                if job is None:
                    return
                bot_index, user_id, user_name, future, enqueued_at = job
                queue_wait_ms = int((time.perf_counter() - enqueued_at) * 1000)
                outcome = await _run_strategy(
                    "atomic",
                    snapshot,
                    user_id,
                    user_name,
                    quantity,
                    bot_index,
                    run_no,
                    queue_wait_ms=queue_wait_ms,
                )
                await _publish_attempt(run_no, "queue", outcome)
                outcomes.append(outcome)
                if not future.done():
                    future.set_result(outcome)
            finally:
                queue.task_done()

    worker_task = asyncio.create_task(worker(), name=f"race-queue-{run_no}")

    async def enqueue_bot(
        bot_index: int, user_id: int, user_name: str
    ) -> BotOutcome:
        if start_barrier is not None:
            await start_barrier.wait()
        future = loop.create_future()
        enqueued_at = time.perf_counter()
        await queue.put((bot_index, user_id, user_name, future, enqueued_at))
        return await future

    bot_tasks = [
        asyncio.create_task(enqueue_bot(bot_index, user_id, user_name))
        for bot_index, user_id, user_name in bots
    ]
    if start_barrier is not None:
        await asyncio.sleep(0)
        start_barrier.set()
    results = await asyncio.gather(*bot_tasks)
    await queue.put(None)
    await queue.join()
    await worker_task
    return list(results)


async def run_race(
    *,
    sku_id: int,
    initial_stock: int,
    bot_count: int,
    quantity_per_bot: int,
    strategy: str,
    mode: str,
) -> RaceRun:
    if strategy not in VALID_STRATEGIES:
        raise ValueError(f"未知锁策略：{strategy}")
    if mode not in VALID_MODES:
        raise ValueError(f"未知实验模式：{mode}")
    if bot_count < 1 or bot_count > MAX_BOTS_PER_RACE:
        raise ValueError(f"机器人数量必须在 1 到 {MAX_BOTS_PER_RACE} 之间")
    if quantity_per_bot < 1:
        raise ValueError("每个机器人至少购买 1 件")
    if initial_stock < 0 or initial_stock > MAX_RACE_STOCK:
        raise ValueError(f"初始库存必须在 0 到 {MAX_RACE_STOCK} 之间")

    run_lock = _get_lock(_sku_run_locks, sku_id)
    try:
        await asyncio.wait_for(run_lock.acquire(), timeout=90)
    except asyncio.TimeoutError as exc:
        raise RuntimeError("该 SKU 有另一个并发实验正在运行，请稍后重试") from exc
    try:
        return await _run_race_locked(
            sku_id=sku_id,
            initial_stock=initial_stock,
            bot_count=bot_count,
            quantity_per_bot=quantity_per_bot,
            strategy=strategy,
            mode=mode,
        )
    finally:
        run_lock.release()


async def _run_race_locked(
    *,
    sku_id: int,
    initial_stock: int,
    bot_count: int,
    quantity_per_bot: int,
    strategy: str,
    mode: str,
) -> RaceRun:
    global _active_race_bots
    run_no = make_run_no()

    async with AsyncSessionLocal() as session:
        sku = (
            await session.execute(
                select(Sku).where(Sku.id == sku_id).options(selectinload(Sku.product))
            )
        ).scalar_one_or_none()
        if sku is None:
            raise LookupError("目标 SKU 不存在")
        if not sku.is_active:
            raise ValueError("目标 SKU 已停止销售")
        users = (
            await session.execute(select(User).order_by(User.id))
        ).scalars().all()
        if not users:
            raise RuntimeError("没有可用的模拟用户")

        product = sku.product
        snapshot = SkuSnapshot(
            sku_id=sku.id,
            product_id=product.id,
            sku_code=sku.sku_code,
            sku_label=sku.spec_ja,
            product_name=product.name_ja,
            image_key=product.image_key,
            unit_price=sku.price,
        )
        before_stock = sku.stock
        run = RaceRun(
            run_no=run_no,
            product_id=product.id,
            sku_id=sku.id,
            product_name=product.name_ja,
            sku_label=sku.spec_ja,
            initial_stock=initial_stock,
            bot_count=bot_count,
            quantity_per_bot=quantity_per_bot,
            strategy=strategy,
            mode=mode,
            status="running",
            requested_total=bot_count * quantity_per_bot,
        )
        session.add(run)
        await session.flush()
        sku.stock = initial_stock
        sku.version += 1
        session.add(
            _history(
                sku.id,
                initial_stock - before_stock,
                before_stock,
                initial_stock,
                "race_setup",
                run_no,
                reason="race_setup",
            )
        )
        await session.commit()
        run_id = run.id

    await log_event(
        "race.started",
        (
            f"并发实验 {run_no} 开始：{bot_count} 个机器人 / 库存 {initial_stock} / "
            f"{strategy} / {mode}"
        ),
        category="race",
        level="info",
        source="race-lab",
        payload={
            "run_no": run_no,
            "sku_id": sku_id,
            "bot_count": bot_count,
            "initial_stock": initial_stock,
            "strategy": strategy,
            "mode": mode,
        },
    )

    users_list = [(user.id, user.display_name) for user in users]
    bots: list[tuple[int, int, str]] = []
    for bot_index in range(bot_count):
        if mode == "multi_user":
            user_id, user_name = users_list[bot_index % len(users_list)]
        else:
            user_id, user_name = users_list[0]
        bots.append((bot_index, user_id, user_name))

    started_perf = time.perf_counter()
    _active_race_bots += bot_count
    barrier = None if mode == "sequential" else asyncio.Event()
    outcomes: list[BotOutcome] = []
    try:
        if mode == "sequential":
            if strategy == "queue":
                outcomes = await _run_queue(
                    snapshot=snapshot,
                    bots=bots,
                    quantity=quantity_per_bot,
                    run_no=run_no,
                    start_barrier=None,
                )
            else:
                for bot_index, user_id, user_name in bots:
                    outcomes.append(
                        await _execute_bot(
                            strategy=strategy,
                            snapshot=snapshot,
                            user_id=user_id,
                            user_name=user_name,
                            quantity=quantity_per_bot,
                            bot_index=bot_index,
                            run_no=run_no,
                        )
                    )
        else:
            if strategy == "queue":
                outcomes = await _run_queue(
                    snapshot=snapshot,
                    bots=bots,
                    quantity=quantity_per_bot,
                    run_no=run_no,
                    start_barrier=barrier,
                )
            else:
                tasks = [
                    asyncio.create_task(
                        _execute_bot(
                            strategy=strategy,
                            snapshot=snapshot,
                            user_id=user_id,
                            user_name=user_name,
                            quantity=quantity_per_bot,
                            bot_index=bot_index,
                            run_no=run_no,
                        )
                    )
                    for bot_index, user_id, user_name in bots
                ]
                await asyncio.sleep(0)
                if barrier is not None:
                    barrier.set()
                outcomes = list(await asyncio.gather(*tasks))
    finally:
        _active_race_bots = max(0, _active_race_bots - bot_count)

    duration_ms = int((time.perf_counter() - started_perf) * 1000)
    async with AsyncSessionLocal() as session:
        final_stock = await session.scalar(select(Sku.stock).where(Sku.id == sku_id))
        final_stock = int(final_stock or 0)
        run = await session.get(RaceRun, run_id)
        if run is None:
            raise RuntimeError("并发实验记录丢失")
        success_count = sum(1 for outcome in outcomes if outcome.status == "success")
        sold_quantity = sum(
            outcome.quantity for outcome in outcomes if outcome.status == "success"
        )
        oversold = sold_quantity > initial_stock
        consistency_ok = (
            final_stock >= 0
            and not oversold
            and final_stock + sold_quantity == initial_stock
        )
        run.success_count = success_count
        run.failure_count = bot_count - success_count
        run.sold_quantity = sold_quantity
        run.oversold = oversold
        run.final_stock = final_stock
        run.consistency_ok = consistency_ok
        run.duration_ms = duration_ms
        run.status = "completed"
        run.finished_at = utcnow()
        for outcome in outcomes:
            session.add(
                RaceAttempt(
                    race_id=run.id,
                    bot_id=outcome.bot_id,
                    user_id=outcome.user_id,
                    status=outcome.status,
                    quantity=outcome.quantity,
                    order_no=outcome.order_no,
                    failure_reason=outcome.failure_reason,
                    latency_ms=outcome.latency_ms,
                    queue_wait_ms=outcome.queue_wait_ms,
                    resulting_stock=outcome.resulting_stock,
                    created_at=outcome.created_at,
                )
            )
        await session.commit()

    await log_event(
        "race.finished",
        (
            f"并发实验 {run_no} 完成：成功 {success_count}/{bot_count}，"
            f"库存 {final_stock}，{'出现超卖' if oversold else '库存一致'}"
        ),
        category="race",
        level="warning" if oversold else "success",
        source="race-lab",
        payload={
            "run_no": run_no,
            "success_count": success_count,
            "failure_count": bot_count - success_count,
            "final_stock": final_stock,
            "oversold": oversold,
            "consistency_ok": consistency_ok,
            "sold_quantity": sold_quantity,
            "duration_ms": duration_ms,
            "strategy": strategy,
            "mode": mode,
        },
    )

    async with AsyncSessionLocal() as session:
        result = await session.execute(
            select(RaceRun)
            .where(RaceRun.id == run_id)
            .options(selectinload(RaceRun.attempts))
        )
        run = result.scalar_one()
        # Touch the attempt users so serialization never lazy-loads in a coroutine.
        for attempt in run.attempts:
            _ = attempt.user
    return run


async def get_race_run(run_id: int) -> RaceRun | None:
    async with AsyncSessionLocal() as session:
        result = await session.execute(
            select(RaceRun)
            .where(RaceRun.id == run_id)
            .options(selectinload(RaceRun.attempts))
        )
        run = result.scalar_one_or_none()
        if run is not None:
            for attempt in run.attempts:
                _ = attempt.user
        return run
