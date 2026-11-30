"""Prebuilt automated experiments A-D."""

from __future__ import annotations

from typing import Annotated, Any

from fastapi import APIRouter, Depends, HTTPException, Path
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from ..database import get_session
from ..models import ExperimentRun
from ..schemas import ExperimentRequest
from ..serializers import experiment_run_out
from ..services.experiment_service import (
    EXPERIMENT_TITLES,
    recent_experiments,
    run_experiment,
)

router = APIRouter(prefix="/experiments", tags=["experiments"])

DEFINITIONS = [
    {
        "code": "A",
        "title": "库存监控",
        "subtitle": "从 0 库存到发现补货",
        "description": "将目标 SKU 重置为 0，启动 1 秒周期监控，随后人工式补货 +5，测量监控发现补货的延迟。",
        "duration_hint": "约 4–6 秒",
        "checks": ["初始库存 0", "补货 +5", "监控记录补货事件"],
    },
    {
        "code": "B",
        "title": "20 机器人抢 5 件库存",
        "subtitle": "验证只有 5 个成功订单",
        "description": "使用原子条件扣减，20 个模拟机器人同时请求各买 1 件，验证成功数 5、失败数 15、最终库存 0。",
        "duration_hint": "约 2–4 秒",
        "checks": ["库存 5", "20 个机器人", "原子扣减", "无负数库存"],
    },
    {
        "code": "C",
        "title": "五种库存策略对比",
        "subtitle": "原子 / 乐观 / 悲观 / 队列 / 无锁",
        "description": "每种策略都重置为库存 10，并让 30 个机器人并发抢购；统计成功率、最终库存、超卖和一致性。",
        "duration_hint": "约 8–20 秒",
        "checks": ["安全策略不超卖", "无锁演示暴露丢失更新", "库存不为负"],
    },
    {
        "code": "D",
        "title": "重复请求与幂等",
        "subtitle": "同一请求发 3 次，只扣 1 件",
        "description": "并发发送两次并再顺序发送一次相同 idempotency key 的购买请求，验证只创建一个订单且库存只减少 1。",
        "duration_hint": "约 1–3 秒",
        "checks": ["唯一订单", "库存只扣一次", "重复请求返回原订单"],
    },
]


@router.get("")
async def list_experiments() -> dict[str, Any]:
    return {
        "items": DEFINITIONS,
        "recent": await recent_experiments(12),
        "titles": EXPERIMENT_TITLES,
    }


@router.get("/recent")
async def read_recent_experiments(
    session: Annotated[AsyncSession, Depends(get_session)],
) -> dict[str, Any]:
    runs = (
        await session.execute(
            select(ExperimentRun).order_by(ExperimentRun.id.desc()).limit(30)
        )
    ).scalars().all()
    return {"items": [experiment_run_out(run) for run in runs]}


@router.post("/{code}")
async def execute_experiment(
    code: Annotated[str, Path(pattern="^[A-Da-d]$")],
    body: ExperimentRequest,
) -> dict[str, Any]:
    try:
        return await run_experiment(code, body.sku_id)
    except LookupError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
