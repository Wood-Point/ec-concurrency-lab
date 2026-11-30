# EC Concurrency Lab

[![CI](https://github.com/Wood-Point/ec-concurrency-lab/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/Wood-Point/ec-concurrency-lab/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-green.svg)](LICENSE)
![Python](https://img.shields.io/badge/python-3.10%2B-blue)
![React](https://img.shields.io/badge/react-18-61dafb)
![FastAPI](https://img.shields.io/badge/FastAPI-async-009688)

[中文](README.md) · **English**

A fully local, fictional Japanese e-commerce sandbox for studying inventory concurrency: five locking strategies racing for the same SKU, idempotent checkout, an inventory monitoring loop, and real polling-vs-WebSocket latency measurement.

Nothing here talks to a real marketplace. No accounts, no scraping, no payments, no external network calls.

## Why this exists

Most "flash sale" demos show one happy path. This one puts five strategies side by side on the same SKU and lets you watch one of them fail:

| Strategy | Mechanism | What it demonstrates |
|---|---|---|
| Atomic UPDATE | `UPDATE ... WHERE stock >= qty` | The baseline that never oversells |
| Optimistic CAS | `version` compare-and-swap + retry | Contention costs retries, not correctness |
| Pessimistic lock | Per-SKU asyncio lock + single transaction | SQLite has no `SELECT ... FOR UPDATE`; this is the application-level equivalent |
| FIFO queue | Single worker, sequential conditional updates | Throughput vs correctness trade-off |
| Unlocked (demo) | read → sleep → write stale value | Lost update and overselling, on purpose |

## Screenshots

**Storefront** — a fictional Japanese marketplace, entirely local.

![Storefront home](docs/screenshots/home.png)

**Five strategies compete for the same 5 units (20 bots each)** — four stay consistent; the unlocked demo sells 20 units it never had:

![Five-strategy comparison](docs/race.gif)

| Realtime dashboard | Single race result |
|---|---|
| ![Realtime dashboard](docs/screenshots/dashboard.png) | ![Race result](docs/screenshots/race-result.png) |

## Results

20 simulated bots, 5 units of stock, one run per strategy:

| Strategy | Success | Failed | Final stock | Oversold | Consistent |
|---|---:|---:|---:|---|---|
| Atomic UPDATE | 5 | 15 | 0 | no | yes |
| Optimistic CAS | 5 | 15 | 0 | no | yes |
| Pessimistic lock | 5 | 15 | 0 | no | yes |
| FIFO queue | 5 | 15 | 0 | no | yes |
| Unlocked (demo) | **20** | 0 | 4 | **yes** | **no** |

The unlocked row is the point: 20 successful orders for 5 units of stock. The database's `stock >= 0` constraint keeps the number non-negative, but it cannot prevent "orders sold > initial stock". The UI reports `oversold` and `consistency_ok` separately for exactly this reason.

## What is included

- Japanese storefront: search, categories, flash sale, rankings, product pages, multi-SKU, cart, simulated checkout, order history
- Inventory monitoring: per-SKU polling tasks, samples, restock detection, event log
- Auto-purchase: target quantity, stock threshold, max per purchase, poll interval, max checks, max runtime
- Concurrency lab: 10 / 50 / 100 bot presets, single-threaded / concurrent / multi-user modes
- Idempotency: unique key on orders, replay of the original order, concurrent duplicate-request test
- Realtime: WebSocket metrics and events, plus HTTP polling endpoints for comparison
- Admin: products, SKUs, prices, stock, users, orders, inventory history, system events
- Four scripted experiments (A–D) and a real HTTP-polling vs WebSocket latency measurement

## Stack

- **Frontend**: React 18, TypeScript, Vite, Tailwind CSS, Ant Design, Recharts
- **Backend**: Python 3.10+, FastAPI, SQLAlchemy 2 (async), Pydantic 2
- **Database**: SQLite + aiosqlite, WAL mode
- **Realtime**: WebSocket + HTTP polling
- **Tests**: pytest (+ optional Playwright smoke test against your local Chrome/Edge)

## Architecture

```mermaid
flowchart LR
  UI["React + Ant Design + Recharts"] -->|"REST /api"| API["FastAPI"]
  UI <-->|"WebSocket /ws"| API
  API --> SVC["order · monitor · race · experiment services"]
  SVC --> DB[("SQLite WAL")]
```

## Quick start

### Windows

```powershell
.\start.ps1        # or double-click start.bat
```

### macOS / Linux

```bash
./start.sh
```

The first run creates `.venv`, installs backend and frontend dependencies, builds the frontend, seeds SQLite, and opens <http://127.0.0.1:8000>. API docs: <http://127.0.0.1:8000/docs>.

Useful flags: `-NoBrowser`, `-Reset`, `-Port 8010`, `-SkipBuild` (PowerShell), or `--no-browser`, `--reset`, `--port 8010`, `--skip-build` (bash).

### Manual

```bash
python -m venv .venv
# Windows: .venv\Scripts\activate
# macOS/Linux: source .venv/bin/activate
pip install -r backend/requirements.txt
python backend/init_db.py

cd frontend && npm install && npm run build && cd ..
python -m uvicorn app.main:app --app-dir backend --host 127.0.0.1 --port 8000
```

## Experiments

| ID | Setup | Expected result |
|---|---|---|
| A | Monitor one SKU, restock +5 | Change detected on the next poll, stock = 5 |
| B | 20 bots, 5 units, atomic UPDATE | 5 success / 15 fail / final stock 0 / no oversell |
| C | 30 bots, 10 units, five strategies | 10 success each; unlocked oversells |
| D | Same idempotency key sent three times | Exactly 1 order, stock decremented once |

## Tests

```bash
pytest backend/tests -q        # 18 tests
cd frontend && npm run typecheck && npm run build
```

CI runs both on every push to `main` and on every pull request.

## Configuration

| Variable | Default | Purpose |
|---|---|---|
| `ECLAB_DB` | `data/eclab.db` | SQLite file path |
| `ECLAB_DATA_DIR` | `data` | Data directory |
| `ECLAB_DATABASE_URL` | async SQLite URL | Override the SQLAlchemy URL |
| `ECLAB_FRONTEND_DIST` | `frontend/dist` | Built frontend directory |
| `ECLAB_MAX_BOTS` | `100` | Max bots per race |
| `ECLAB_MAX_RACE_STOCK` | `500` | Max initial stock per race |

## Boundaries

- Independent teaching / research simulation. It does **not** connect to any real marketplace.
- No real products, inventory, users, orders, or payments. All data is fictional.
- No captcha bypass, bot-detection evasion, or real-world purchasing capability.
- Playwright is used only for an optional local UI smoke test.
- **Do not deploy the admin API to the public internet** — it has no authentication by design.

## License

MIT. See [LICENSE](LICENSE).

---

完整的实现说明、实验步骤与设计取舍见中文版 [README.md](README.md)。
