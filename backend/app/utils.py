"""Small shared helpers."""

from __future__ import annotations

import secrets
from datetime import datetime, timezone
from typing import Any


def utcnow() -> datetime:
    """Naive UTC timestamp used consistently for SQLite storage."""
    return datetime.now(timezone.utc).replace(tzinfo=None)


def to_iso(value: datetime | None) -> str | None:
    """Serialize stored naive-UTC datetimes with an explicit Z suffix."""
    if value is None:
        return None
    if value.tzinfo is None:
        value = value.replace(tzinfo=timezone.utc)
    else:
        value = value.astimezone(timezone.utc)
    return value.isoformat().replace("+00:00", "Z")


def iso_now() -> str:
    return to_iso(utcnow()) or ""


def make_order_no(prefix: str = "RK") -> str:
    stamp = datetime.now(timezone.utc).strftime("%Y%m%d%H%M%S")
    token = secrets.token_hex(3).upper()
    return f"{prefix}{stamp}{token}"


def make_run_no() -> str:
    stamp = datetime.now(timezone.utc).strftime("%m%d%H%M%S")
    return f"RACE-{stamp}-{secrets.token_hex(2).upper()}"


def pct(part: int | float, total: int | float) -> float:
    if not total:
        return 0.0
    return round(part / total * 100, 2)


def safe_int(value: Any, default: int = 0) -> int:
    try:
        return int(value)
    except (TypeError, ValueError):
        return default


def random_idempotency_key(prefix: str = "sim") -> str:
    return f"{prefix}-{secrets.token_urlsafe(18)}"
