"""WebSocket stream, polling endpoint, and dashboard snapshots."""

from __future__ import annotations

import asyncio
import json
from typing import Annotated, Any

from fastapi import APIRouter, Depends, Query, WebSocket, WebSocketDisconnect
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from ..database import get_session
from ..models import SystemEvent
from ..serializers import event_out
from ..services.dashboard_service import (
    compute_metrics,
    dashboard_snapshot,
    recent_events,
)
from ..services.events import manager
from ..utils import iso_now

router = APIRouter(tags=["realtime"])
ws_router = APIRouter()


@router.get("/events")
async def poll_events(
    session: Annotated[AsyncSession, Depends(get_session)],
    after_id: int = Query(default=0, ge=0),
    category: str | None = Query(default=None, max_length=40),
    event_type: str | None = Query(default=None, max_length=80),
    level: str | None = Query(default=None, max_length=20),
    limit: int = Query(default=50, ge=1, le=200),
) -> dict[str, Any]:
    statement = select(SystemEvent)
    if after_id:
        statement = statement.where(SystemEvent.id > after_id)
    if category:
        statement = statement.where(SystemEvent.category == category)
    if event_type:
        statement = statement.where(SystemEvent.event_type == event_type)
    if level:
        statement = statement.where(SystemEvent.level == level)
    if after_id:
        statement = statement.order_by(SystemEvent.id.asc()).limit(limit)
        rows = (await session.execute(statement)).scalars().all()
    else:
        statement = statement.order_by(SystemEvent.id.desc()).limit(limit)
        rows = list(reversed((await session.execute(statement)).scalars().all()))
    latest_id = int(
        await session.scalar(select(SystemEvent.id).order_by(SystemEvent.id.desc()).limit(1))
        or 0
    )
    return {
        "items": [event_out(row) for row in rows],
        "latest_id": latest_id,
        "ws_connections": manager.count,
        "server_time": iso_now(),
        "mode": "polling",
    }


@router.get("/dashboard/summary")
async def dashboard_summary() -> dict[str, Any]:
    snapshot = await dashboard_snapshot()
    snapshot["events"] = await recent_events(20)
    snapshot["server_time"] = iso_now()
    return snapshot


@router.get("/dashboard/metrics")
async def dashboard_metrics() -> dict[str, Any]:
    metrics = await compute_metrics()
    return {"metrics": metrics, "server_time": iso_now()}


@ws_router.websocket("/ws")
async def websocket_endpoint(websocket: WebSocket) -> None:
    client_id = await manager.connect(websocket)
    try:
        snapshot = await dashboard_snapshot()
        await websocket.send_json(
            {
                "type": "hello",
                "data": {
                    **snapshot,
                    "ws_connections": manager.count,
                },
                "server_time": iso_now(),
            }
        )
        await manager.broadcast(
            {
                "type": "presence",
                "data": {"ws_connections": manager.count},
                "server_time": iso_now(),
            }
        )
        while True:
            raw = await websocket.receive_text()
            try:
                message = json.loads(raw)
            except json.JSONDecodeError:
                message = {"type": raw}
            if message.get("type") in {"ping", "PING"}:
                await websocket.send_json(
                    {
                        "type": "pong",
                        "echo": message.get("echo"),
                        "server_time": iso_now(),
                        "ws_connections": manager.count,
                    }
                )
    except WebSocketDisconnect:
        pass
    except asyncio.CancelledError:
        raise
    except Exception:
        pass
    finally:
        await manager.disconnect(client_id)
        try:
            await manager.broadcast(
                {
                    "type": "presence",
                    "data": {"ws_connections": manager.count},
                    "server_time": iso_now(),
                }
            )
        except Exception:
            pass
