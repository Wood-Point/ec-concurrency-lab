"""Application configuration.

All values can be overridden with environment variables. Everything is local:
no real marketplace endpoint, account, API key, or payment provider is used.
"""

from __future__ import annotations

import os
from pathlib import Path

BACKEND_DIR = Path(__file__).resolve().parent.parent
ROOT_DIR = BACKEND_DIR.parent
DATA_DIR = Path(os.getenv("ECLAB_DATA_DIR", ROOT_DIR / "data"))
DATA_DIR.mkdir(parents=True, exist_ok=True)

DB_PATH = Path(os.getenv("ECLAB_DB", DATA_DIR / "eclab.db"))
DATABASE_URL = os.getenv(
    "ECLAB_DATABASE_URL",
    f"sqlite+aiosqlite:///{DB_PATH.as_posix()}",
)
FRONTEND_DIST = Path(
    os.getenv("ECLAB_FRONTEND_DIST", ROOT_DIR / "frontend" / "dist")
)
APP_NAME = "EC Concurrency Lab — 电商并发实验平台"
APP_VERSION = "1.0.0"
HOST = os.getenv("ECLAB_HOST", "127.0.0.1")
PORT = int(os.getenv("ECLAB_PORT", "8000"))

# Simulation guard rails. These are local experiment limits, not anti-bot logic.
MAX_BOTS_PER_RACE = int(os.getenv("ECLAB_MAX_BOTS", "100"))
MAX_RACE_STOCK = int(os.getenv("ECLAB_MAX_RACE_STOCK", "500"))
MAX_MONITOR_INTERVAL = 60.0
MIN_MONITOR_INTERVAL = 0.5
