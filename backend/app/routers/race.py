"""Concurrent purchasing experiment API."""

from __future__ import annotations

from typing import Annotated, Any

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from ..database import get_session
from ..models import RaceRun
from ..schemas import RaceRunRequest
from ..serializers import race_run_out
from ..services.race_service import get_race_run, race_runtime_state, run_race

router = APIRouter(prefix="/race", tags=["race"])

STRATEGIES = [
    {
        "id": "none",
        "name": "无锁（危险演示）",
        "safe": False,
        "description": "读取库存后等待、再写回旧值。用于观察丢失更新与超卖，不能被商城结算使用。",
    },
    {
        "id": "atomic",
        "name": "原子条件扣减",
        "safe": True,
        "description": "UPDATE ... WHERE stock >= qty；库存判断与扣减在同一条语句中完成。",
    },
    {
        "id": "optimistic",
        "name": "乐观锁 CAS",
        "safe": True,
        "description": "读取 version 后使用 WHERE version=? 更新，冲突则重试，适合读多写少。",
    },
    {
        "id": "pessimistic",
        "name": "悲观锁 + 事务",
        "safe": True,
        "description": "先取得 SKU 互斥权，再在单一事务中读取、扣减、建单；SQLite 用进程内 SKU 锁模拟行锁。",
    },
    {
        "id": "queue",
        "name": "并发请求队列",
        "safe": True,
        "description": "所有机器人请求进入 FIFO 队列，由单一工作协程顺序处理，以等待时间换取稳定。",
    },
]

MODES = [
    {
        "id": "sequential",
        "name": "单线程顺序购买",
        "description": "一个机器人完成后才执行下一个，作为成功率与吞吐量基线。",
    },
    {
        "id": "concurrent",
        "name": "并发机器人竞争",
        "description": "多个机器人同时被放行，争抢同一 SKU 的库存。",
    },
    {
        "id": "multi_user",
        "name": "多用户并发",
        "description": "每个机器人轮换一个不同的模拟用户，模拟不同买家同时下单。",
    },
]


@router.get("/strategies")
async def list_strategies() -> dict[str, Any]:
    return {"strategies": STRATEGIES, "modes": MODES}


@router.post("/runs")
async def create_race_run(body: RaceRunRequest) -> dict[str, Any]:
    try:
        run = await run_race(
            sku_id=body.sku_id,
            initial_stock=body.initial_stock,
            bot_count=body.bot_count,
            quantity_per_bot=body.quantity_per_bot,
            strategy=body.strategy,
            mode=body.mode,
        )
    except LookupError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except RuntimeError as exc:
        raise HTTPException(status_code=409, detail=str(exc)) from exc
    return race_run_out(run)


@router.get("/runs")
async def list_race_runs(
    session: Annotated[AsyncSession, Depends(get_session)],
    limit: int = Query(default=12, ge=1, le=50),
    strategy: str | None = None,
) -> dict[str, Any]:
    statement = select(RaceRun).order_by(RaceRun.id.desc()).limit(limit)
    if strategy:
        statement = statement.where(RaceRun.strategy == strategy)
    runs = (await session.execute(statement)).scalars().unique().all()
    return {
        "items": [race_run_out(run, include_attempts=False) for run in runs],
        "runtime": race_runtime_state(),
    }


@router.get("/runs/{run_id}")
async def read_race_run(run_id: int) -> dict[str, Any]:
    run = await get_race_run(run_id)
    if run is None:
        raise HTTPException(status_code=404, detail="并发实验记录不存在")
    return race_run_out(run)
