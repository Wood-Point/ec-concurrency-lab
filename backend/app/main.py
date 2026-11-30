"""EC Concurrency Lab FastAPI application."""

from __future__ import annotations

import asyncio
import contextlib
import logging
from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles

from .config import APP_NAME, APP_VERSION, DB_PATH, FRONTEND_DIST
from .database import engine, init_models
from .routers import admin, art, cart, experiments, monitors, orders, race, realtime, storefront
from .seed import seed_all
from .services.events import manager, metrics_broadcast_loop
from .services.monitor_service import monitor_manager, recover_interrupted_monitors
from .utils import iso_now

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s | %(levelname)s | %(name)s | %(message)s",
)
logger = logging.getLogger("eclab")


@asynccontextmanager
async def lifespan(app: FastAPI):
    await init_models()
    inserted = await seed_all()
    if inserted:
        logger.info("Seed data created.")
    await recover_interrupted_monitors()
    metrics_task = asyncio.create_task(metrics_broadcast_loop(), name="metrics-broadcast")
    logger.info("EC Concurrency Lab ready. Local simulation only. DB=%s", DB_PATH)
    try:
        yield
    finally:
        metrics_task.cancel()
        with contextlib.suppress(asyncio.CancelledError, Exception):
            await metrics_task
        await monitor_manager.shutdown()
        await engine.dispose()
        logger.info("EC Concurrency Lab stopped.")


app = FastAPI(
    title=APP_NAME,
    version=APP_VERSION,
    description=(
        "本地日式电商并发实验平台。所有商品、用户、库存、订单均为虚构数据，"
        "不连接真实平台，也不包含真实支付。"
    ),
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://127.0.0.1:5173",
        "http://localhost:5173",
        "http://127.0.0.1:4173",
        "http://localhost:4173",
        "http://127.0.0.1:8000",
        "http://localhost:8000",
    ],
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
)

for api_router in (
    storefront.router,
    cart.router,
    orders.router,
    monitors.router,
    race.router,
    experiments.router,
    admin.router,
    realtime.router,
    art.router,
):
    app.include_router(api_router, prefix="/api")
app.include_router(realtime.ws_router)


@app.get("/api/health", tags=["system"])
async def health() -> dict:
    return {
        "status": "ok",
        "app": APP_NAME,
        "version": APP_VERSION,
        "mode": "local-simulation",
        "real_network": False,
        "database": str(DB_PATH),
        "ws_connections": manager.count,
        "server_time": iso_now(),
        "frontend_built": (FRONTEND_DIST / "index.html").exists(),
    }


if FRONTEND_DIST.exists():
    assets_dir = FRONTEND_DIST / "assets"
    if assets_dir.exists():
        app.mount("/assets", StaticFiles(directory=assets_dir), name="frontend-assets")

    @app.get("/{full_path:path}", include_in_schema=False)
    async def serve_frontend(full_path: str):
        if full_path.startswith("api/") or full_path in {
            "docs",
            "redoc",
            "openapi.json",
        }:
            raise HTTPException(status_code=404, detail="Not found")
        candidate = (FRONTEND_DIST / full_path).resolve()
        dist_resolved = FRONTEND_DIST.resolve()
        if (
            candidate.is_file()
            and str(candidate).startswith(str(dist_resolved))
        ):
            return FileResponse(candidate)
        return FileResponse(FRONTEND_DIST / "index.html")

else:

    @app.get("/", include_in_schema=False)
    async def frontend_not_built():
        return JSONResponse(
            {
                "message": "前端尚未构建。请运行 start.ps1，或进入 frontend 执行 npm install && npm run build。",
                "api_docs": "/docs",
                "health": "/api/health",
            }
        )
