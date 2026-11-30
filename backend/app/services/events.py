"""WebSocket fan-out and persisted simulation event logging."""

from __future__ import annotations

import asyncio
import logging
from datetime import datetime, timezone
from typing import Any

from fastapi import WebSocket

from ..database import AsyncSessionLocal
from ..models import SystemEvent
from ..serializers import event_out
from ..utils import iso_now, utcnow

logger = logging.getLogger("eclab.events")


def _now_iso() -> str:
    return datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")


class ConnectionManager:
    def __init__(self) -> None:
        self._clients: dict[int, WebSocket] = {}
        self._next_id = 1
        self._lock = asyncio.Lock()

    @property
    def count(self) -> int:
        return len(self._clients)

    async def connect(self, websocket: WebSocket) -> int:
        await websocket.accept()
        async with self._lock:
            client_id = self._next_id
            self._next_id += 1
            self._clients[client_id] = websocket
        return client_id

    async def disconnect(self, client_id: int) -> None:
        async with self._lock:
            self._clients.pop(client_id, None)

    async def send_json(self, payload: dict[str, Any]) -> None:
        async with self._lock:
            clients = list(self._clients.items())
        dead: list[int] = []
        for client_id, websocket in clients:
            try:
                await websocket.send_json(payload)
            except Exception:
                dead.append(client_id)
        for client_id in dead:
            await self.disconnect(client_id)

    async def broadcast(self, payload: dict[str, Any]) -> None:
        await self.send_json(payload)

    async def heartbeat(self, client_id: int) -> None:
        async with self._lock:
            websocket = self._clients.get(client_id)
        if websocket is not None:
            try:
                await websocket.send_json(
                    {
                        "type": "pong",
                        "server_time": _now_iso(),
                        "ws_connections": self.count,
                    }
                )
            except Exception:
                await self.disconnect(client_id)


manager = ConnectionManager()


async def log_event(
    event_type: str,
    message: str,
    *,
    category: str = "system",
    level: str = "info",
    source: str = "system",
    payload: dict[str, Any] | None = None,
    persist: bool = True,
) -> dict[str, Any]:
    """Persist (optionally) and broadcast one simulation event.

    Logging is intentionally fail-soft: a busy local database must never make a
    simulated purchase or monitoring cycle fail just because its log line was
    delayed.
    """
    payload = payload or {}
    data: dict[str, Any] = {
        "id": None,
        "event_type": event_type,
        "category": category,
        "level": level,
        "message": message,
        "source": source,
        "payload": payload,
        "created_at": iso_now(),
    }
    if persist:
        try:
            async with AsyncSessionLocal() as session:
                event = SystemEvent(
                    event_type=event_type,
                    category=category,
                    level=level,
                    message=message,
                    source=source,
                    payload=payload,
                    created_at=utcnow(),
                )
                session.add(event)
                await session.commit()
                await session.refresh(event)
                data = event_out(event)
        except Exception:
            logger.exception("Failed to persist event %s", event_type)
    try:
        await manager.broadcast({"type": "event", "data": data})
    except Exception:
        logger.exception("Failed to broadcast event %s", event_type)
    return data


async def broadcast_race_attempt(attempt: dict[str, Any]) -> None:
    """Live, high-volume race feedback is broadcast without a DB row per bot."""
    await manager.broadcast(
        {
            "type": "race.attempt",
            "data": {
                **attempt,
                "id": f"live-{attempt.get('run_no', 'race')}-{attempt.get('bot_id')}",
                "created_at": _now_iso(),
            },
        }
    )


async def metrics_broadcast_loop() -> None:
    """Push a fresh metric snapshot every two seconds while clients are online."""
    from .dashboard_service import compute_metrics

    while True:
        try:
            await asyncio.sleep(2.0)
            if manager.count == 0:
                continue
            metrics = await compute_metrics()
            metrics["ws_connections"] = manager.count
            await manager.broadcast(
                {
                    "type": "metrics",
                    "data": metrics,
                    "server_time": _now_iso(),
                }
            )
        except asyncio.CancelledError:
            raise
        except Exception:
            logger.exception("Metrics broadcast loop error")
