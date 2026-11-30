"""Create and seed the local SQLite database.

Usage:
    python backend/init_db.py            # create tables and seed if empty
    python backend/init_db.py --reset    # drop all local tables, recreate, seed
"""

from __future__ import annotations

import argparse
import asyncio
import sys
from pathlib import Path

# Allow `python backend/init_db.py` from the repository root.
sys.path.insert(0, str(Path(__file__).resolve().parent))

from app.config import DB_PATH  # noqa: E402
from app.database import engine, init_models  # noqa: E402
from app.models import Base  # noqa: E402
from app.seed import seed_all  # noqa: E402


async def run(reset: bool, no_seed: bool) -> None:
    if reset:
        print("[init] Dropping local tables ...")
        async with engine.begin() as conn:
            await conn.run_sync(Base.metadata.drop_all)
    await init_models()
    print(f"[init] Database ready: {DB_PATH}")
    if not no_seed:
        seeded = await seed_all()
        print("[init] Seed data inserted." if seeded else "[init] Seed skipped (data exists).")
    await engine.dispose()


def main() -> None:
    parser = argparse.ArgumentParser(description="Initialize the EC Concurrency Lab database")
    parser.add_argument(
        "--reset",
        action="store_true",
        help="danger: drop all local simulation tables before seeding",
    )
    parser.add_argument("--no-seed", action="store_true", help="only create tables")
    args = parser.parse_args()
    asyncio.run(run(args.reset, args.no_seed))


if __name__ == "__main__":
    main()
