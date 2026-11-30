# EC Concurrency Lab

**中文** · [English](README.en.md)

[![License: MIT](https://img.shields.io/badge/license-MIT-green.svg)](LICENSE)
[![CI](https://github.com/Wood-Point/ec-concurrency-lab/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/Wood-Point/ec-concurrency-lab/actions/workflows/ci.yml)
![Python](https://img.shields.io/badge/python-3.10%2B-blue)
![React](https://img.shields.io/badge/react-18-61dafb)
![FastAPI](https://img.shields.io/badge/FastAPI-async-009688)

> 一个**完全本地运行**的日式电商沙盒，用于研究库存并发、锁策略、幂等性与实时监控。

**English** — A fully local, fictional Japanese e-commerce sandbox for studying inventory concurrency, database transactions, five locking strategies, idempotency, and real HTTP-polling vs WebSocket latency. No real marketplace, account, product, order, or payment is involved.

**边界声明（务必阅读）**

- 本项目是独立的教学 / 研究用模拟站，**不连接任何真实电商平台**。
- 不采集真实商品、库存、用户或订单数据；**不执行真实订单与支付**。
- 所有店铺、商品、SKU、价格、用户、订单和事件均为**虚构数据**。
- 不包含验证码绕过、反机器人规避、真实平台风控规避或任何真实抢购能力。
- Playwright 在本项目中只用于可选的 UI 冒烟测试；核心并发机器人运行在本地后端，不会操作外部网站。

---

## Screenshots

**Storefront** — a fictional Japanese marketplace, entirely local.

![Storefront home](docs/screenshots/home.png)

**Five locking strategies compete for the same 5 units (20 bots each)** — atomic, optimistic, pessimistic and queue stay consistent; the unlocked demo sells 20 units it never had:

![Five-strategy comparison](docs/race.gif)

| Realtime dashboard | Single race result |
|---|---|
| ![Realtime dashboard](docs/screenshots/dashboard.png) | ![Race result](docs/screenshots/race-result.png) |

## 结果速览

20 个机器人、5 件库存、每种策略运行一次：

| 策略 | 成功 | 失败 | 最终库存 | 超卖 | 一致性 |
|---|---:|---:|---:|---|---|
| 原子扣减 | 5 | 15 | 0 | 否 | ✅ |
| 乐观锁 | 5 | 15 | 0 | 否 | ✅ |
| 悲观锁 | 5 | 15 | 0 | 否 | ✅ |
| 请求队列 | 5 | 15 | 0 | 否 | ✅ |
| 无锁（演示） | **20** | 0 | 4 | **是** | ❌ |

无锁那行就是重点：5 件库存产生了 20 笔成功订单。数据库的 `stock >= 0` 约束只能保证库存不为负，无法阻止"卖出量 > 初始库存"，所以页面把 `oversold` 与 `consistency_ok` 分开呈现。

---

## 1. 功能一览

| 模块 | 实现 |
|---|---|
| 日式商城 | 首页、搜索、分类、限时特卖、热门排行、库存状态、商品详情、多 SKU、购物车、模拟结算、订单历史 |
| 库存监控 | 按商品 ID / SKU 创建任务，周期读取库存与价格，记录采样与库存变化，补货事件通知 |
| 自动决策 | 目标购买数量、库存触发阈值、单次最大购买量、轮询周期、最大检查次数、最长运行时间、目标达成自动停止 |
| 模拟自动采购 | 后台自动触发本地下单，原子扣库存，写订单、库存历史与操作日志；全部成功 / 失败可见 |
| 并发竞争 | 单线程、机器人并发、多用户并发；无锁、原子扣减、乐观锁、悲观锁、请求队列；10 / 50 / 100 机器人预设 |
| 一致性研究 | 成功 / 失败订单、最终库存、超卖检测、库存一致性校验、每机器人重试与延迟记录、策略横向对比图 |
| 幂等与防重 | 订单表唯一幂等键、重复请求回放原订单、并发重复请求测试；购物车结算也支持幂等重试 |
| 实时监控 | WebSocket 指标与事件、六个核心指标、库存 / 订单采样图、实时事件日志、低库存和最近订单 |
| 后台管理 | 新增商品、创建 SKU、修改价格 / 库存 / 上下架、查看用户、订单、库存历史、系统事件、监控与实验状态 |
| 自动化实验 | 实验 A 库存监控、实验 B 20 机器人抢 5 件、实验 C 五策略对比、实验 D 重复请求幂等，以及“库存轮询 vs WebSocket 推送”实时对比 |
| 自动化测试 | pytest 后端测试、前端 TypeScript / 生产构建、Playwright 可选 UI 冒烟测试 |

---

## 2. 技术栈

- **前端**：React 18、TypeScript、Vite、Tailwind CSS、Ant Design、Recharts
- **后端**：Python 3.10+、FastAPI、SQLAlchemy 2（async）、Pydantic 2
- **数据库**：SQLite + aiosqlite，WAL 模式
- **实时通信**：WebSocket + HTTP 轮询接口
- **并发实验**：Python asyncio、SQLAlchemy 条件 UPDATE / 版本 CAS / 事务、FIFO 队列
- **测试**：pytest、httpx / Starlette TestClient、Playwright Core（使用本机 Chrome / Edge）

### 架构示意

```text
┌────────────────────────────────────────────────────────────────┐
│  React + Ant Design + Tailwind + Recharts (frontend/src)       │
│  商城 / 自动化实验室 / 竞争实验台 / 实验中心 / 实时面板 / 后台   │
└───────────────┬───────────────────────────┬────────────────────┘
                │ REST /api                 │ WebSocket /ws
┌───────────────▼───────────────────────────▼────────────────────┐
│ FastAPI (backend/app)                                          │
│  storefront / cart / orders / monitors / race / experiments    │
│  admin / realtime / generated SVG art                          │
│  services: order, monitor, race, experiment, inventory, events │
└───────────────┬───────────────────────────┬────────────────────┘
                │ SQLAlchemy async          │ WebSocket fan-out
┌───────────────▼───────────────────────────▼────────────────────┐
│ SQLite WAL · products / skus / inventory_history / orders      │
│ cart_items / monitor_tasks / monitor_samples / race_runs       │
│ race_attempts / experiment_runs / system_events                │
└────────────────────────────────────────────────────────────────┘
```

---

## 3. 快速启动

### 环境要求

- Windows 10/11 或 macOS / Linux
- **Python 3.10+**（本项目在 Python 3.13 上验证；3.9 不支持当前类型注解）
- **Node.js 18+** 与 npm

### Windows 一键启动

双击：

```text
start.bat
```

或在项目根目录执行：

```powershell
.\start.ps1
```

首次启动会自动完成：

1. 检查 Python / Node 版本
2. 创建 `.venv` 并安装 `backend/requirements.txt`
3. 安装前端 npm 依赖
4. 构建前端到 `frontend/dist`
5. 初始化 SQLite 并写入模拟商品
6. 启动 FastAPI，浏览器打开 `http://127.0.0.1:8000`

常用参数：

```powershell
.\start.ps1 -NoBrowser      # 不自动打开浏览器
.\start.ps1 -Reset          # 重置数据库后启动
.\start.ps1 -Port 8010      # 换端口
.\start.ps1 -SkipBuild      # dist 已最新时跳过构建检查
```

### macOS / Linux 一键启动

```bash
chmod +x start.sh
./start.sh
```

### 手动启动

```powershell
# 1. 后端环境
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r backend\requirements.txt
python backend\init_db.py

# 2. 前端构建
cd frontend
npm install
npm run build
cd ..

# 3. 启动（FastAPI 同时托管 dist 和 API）
python -m uvicorn app.main:app --app-dir backend --host 127.0.0.1 --port 8000
```

浏览器访问：

- 商城与实验台：<http://127.0.0.1:8000>
- Swagger API 文档：<http://127.0.0.1:8000/docs>
- 健康检查：<http://127.0.0.1:8000/api/health>

### 前端开发模式（可选）

```powershell
# 终端 A
python -m uvicorn app.main:app --app-dir backend --reload --port 8000

# 终端 B
cd frontend
npm run dev
```

开发地址为 <http://127.0.0.1:5173>，Vite 会把 `/api` 与 `/ws` 代理到 `127.0.0.1:8000`。

---

## 4. 演示用户

左上角 / 页面菜单可切换模拟用户，切换后购物车与订单会随用户变化。

| ID | 姓名 | 说明 |
|---:|---|---|
| 1 | 山田 太郎 | 默认体验用户，管理员体验 |
| 2 | 佐藤 花子 | 普通买家 |
| 3 | 鈴木 一郎 | 普通买家 |
| 4 | 高橋 美咲 | 普通买家 |
| 5 | 田中 健 | 普通买家 |

这些用户只是本地种子数据，没有密码、没有真实身份，也不代表任何真实个人。

---

## 5. 页面与模块

| 路径 | 功能 |
|---|---|
| `/` | 日式商城首页，搜索、分类、限时特卖、排行、库存状态 |
| `/product/:id` | 商品图、价格、SKU、规格、库存、数量、加购、模拟购买 |
| `/cart` | 购物车条目、数量修改、库存提示、送料 / 积分、原子结算 |
| `/orders` | 当前用户的成功 / 失败订单、幂等键、来源、策略、失败原因 |
| `/lab` | 库存监控任务创建、启停、补货事件、自动购买、采样曲线、实时日志 |
| `/race` | 竞争实验配置、10/50/100 机器人预设、5 种锁策略、逐机器人结果、对比图 |
| `/experiments` | 实验 A–D、库存轮询 vs WebSocket 推送真实延迟测量、历史实验记录 |
| `/dashboard` | 商品 / 库存 / 监控 / 成功订单 / 失败订单 / 并发数、实时事件流、低库存、最近订单 |
| `/admin` | 商品与 SKU 编辑、添加商品、用户、订单、库存历史、自动化状态、系统事件 |

---

## 6. 核心实验指南

### 6.1 库存轮询 vs WebSocket 推送

位置：`/experiments` 顶部。

1. 选择一个 SKU，选择 HTTP 轮询周期（500ms / 1s / 2s）。
2. 点击「补货并测量」。
3. 系统会对该 SKU **真实补货 +1**。
4. 页面同时测量：
   - 浏览器下一次 HTTP 轮询请求发现库存变化的延迟；
   - 服务器通过 WebSocket 广播库存事件到浏览器的延迟。

轮询的发现延迟主要受轮询周期影响，轮询间隔内的变化可能被漏掉；WebSocket 推送在库存提交后立刻发出。平台中的监控机器人本身仍按配置周期读取数据库，这是“服务端轮询”；WebSocket 只是把状态变化实时推给观察者。

### 6.2 实验 A：库存监控

- 将目标 SKU 重置为 0。
- 创建 1 秒周期、高触发阈值的监控任务（观察但不购买）。
- 2 秒后模拟补货 +5。
- 监控在下一周期读取到库存变化，写入 `monitor_samples` 与 `system_events`，页面显示检测延迟与补货事件。
- 预期：`detected = true`，最终库存为 5。

### 6.3 实验 B：20 机器人抢 5 件

- 初始库存 5。
- 启动 20 个机器人，每个请求购买 1 件，使用原子条件扣减。
- 预期：**成功 5，失败 15，最终库存 0，未超卖，库存一致**。
- 失败机器人会得到“库存不足（条件更新未命中）”等真实原因。

### 6.4 实验 C：五种库存策略对比

每种策略都将库存重置为 10，并让 30 个机器人并发争抢：

| 策略 | 机制 | 预期 |
|---|---|---|
| 原子扣减 | `UPDATE ... WHERE stock >= qty` | 10 成功，最终库存 0，无超卖 |
| 乐观锁 | `WHERE version = read_version` + 冲突重试 | 10 成功，最终库存 0，无超卖 |
| 悲观锁 | SKU 互斥 + 单事务（SQLite 适配） | 10 成功，最终库存 0，无超卖 |
| 请求队列 | FIFO worker 顺序处理 | 10 成功，最终库存 0，无超卖 |
| 无锁 | 读取 → 等待 → 写回过期值（仅演示） | 出现超卖 / 一致性失败 |

无锁演示会故意制造“丢失更新”。因为数据库有 `stock >= 0` 约束，最终库存通常不会变成负数，但成功订单的总量可能超过初始库存；页面会以“超卖 / 一致性失败”明确提示。这是用于研究的失败案例，不会被商城结算使用。

### 6.5 实验 D：幂等与重复请求

- 初始库存 10。
- 使用同一个 `idempotency_key` 并发发送两次购买请求，再顺序发送第三次。
- 预期：只创建 **1 个订单**，库存只扣减 **1** 件，后两次返回原订单。
- 订单表为 `idempotency_key` 建了唯一约束；并发插入失败的请求会回滚并读取原订单。

### 6.6 推荐体验顺序

1. 首页加入购物车 → 结算，观察订单与库存变化。
2. `/lab` 创建监控任务，点击「+5 模拟补货」，观察自动购买。
3. `/race` 选 20 个机器人、库存 5、原子扣减，观察 5 成功 / 15 失败。
4. 在 `/race` 依次选择乐观锁、悲观锁、队列、无锁，或点击「全部对比」。
5. `/experiments` 运行实验 A–D，并做一次轮询 vs WebSocket 测量。
6. `/dashboard` 观察指标与事件流；`/admin` 查看库存历史与系统事件。

---

## 7. 并发与库存一致性实现

### 7.1 订单原子性

商城结算与直接购买都经过 `backend/app/services/order_service.py`。

```sql
-- 库存判断和扣减在同一条语句中完成
UPDATE skus
SET stock = stock - :quantity,
    version = version + 1
WHERE id = :sku_id
  AND stock >= :quantity;
```

- 只有 `rowcount = 1` 的请求才会继续创建订单。
- 多商品购物车按 SKU ID 排序后逐个条件扣减；任一失败会抛出异常并回滚整个事务。
- 扣库存、写 `inventory_history`、写 `orders` / `order_items` 在同一个数据库事务中完成。
- 失败请求不会扣库存；如果已有可识别的 SKU 快照，会写入一条状态为 `failed` 的订单记录，便于在订单页复盘失败原因。

### 7.2 锁策略

| 策略 | 实现位置 | 原子性来源 |
|---|---|---|
| `none` | `race_service._unsafe_attempt` | 无，故意丢失更新；只用于失败演示 |
| `atomic` | `race_service._atomic_attempt` / `order_service` | 条件 UPDATE + 事务 |
| `optimistic` | `race_service._optimistic_attempt` | `version` 比较交换 + 重试 |
| `pessimistic` | `race_service._pessimistic_attempt` | 每 SKU asyncio.Lock + 单事务 |
| `queue` | `race_service._run_queue` | 每实验一个 FIFO 队列，单 worker 顺序调用原子扣减 |

**SQLite 说明**：SQLite 不支持 `SELECT ... FOR UPDATE`。本项目把 `pessimistic` 实现为“应用层 SKU 互斥锁 + 单事务”，并在 README/UI 中明确说明。若迁移到 PostgreSQL，可将对应查询替换为 `SELECT ... FOR UPDATE`，保留同样的业务结构。

### 7.3 幂等与重复订单防护

- 每次购买必须携带 `idempotency_key`。
- `orders.idempotency_key` 有唯一索引；重复键查询到已有订单时直接回放。
- 并发下由数据库唯一约束兜底：后提交的事务触发 `IntegrityError`，回滚库存扣减，读取原订单并返回 `replay: true`。
- 购物车结算同样先按幂等键回放原订单，即使第一次成功结算已经清空购物车，也能安全重试。
- 监控自动购买每次触发使用新的唯一幂等键，防止后台重试生成重复订单。

### 7.4 并发模式的语义

- `sequential`：单线程顺序执行，作为吞吐量 / 成功率基线。
- `concurrent`：asyncio 协程同时被放行，同一个用户的多个机器人争抢库存。
- `multi_user`：轮换不同模拟用户，模拟不同买家并发下单。

为了在本地单进程里观察数据库竞争，机器人使用 **asyncio 协程**，而不是真正的 OS 线程。数据库层面的条件更新、事务和唯一约束与真实并发请求使用的是同一套逻辑；差别只在请求调度方式。该点已在竞争实验页面与本文中说明。

### 7.5 为什么可能出现“无锁超卖”但库存不为负？

`none` 演示策略：

1. 机器人读取库存 5。
2. 等待一小段时间。
3. 用读取到的旧值计算新库存并写回。

多个机器人可能都读取到 5，都写入 4，都创建成功订单，但库存只被覆盖成 4。这会让成功订单总量超过初始库存，形成超卖。数据库的 `stock >= 0` 约束阻止库存为负，但无法阻止“订单数量 > 初始库存”的逻辑错误。竞争结果页会同时显示 `oversold`、`consistency_ok` 和最终库存，帮助识别这种不一致。

---

## 8. 实时通信

### WebSocket

- 地址：`ws://127.0.0.1:8000/ws`
- 初始消息：`hello`，包含 dashboard 快照、最近事件和指标。
- 指标推送：每 2 秒一次 `metrics`。
- 事件推送：业务事件到达时发送 `event`。
- 竞争机器人执行时发送高频 `race.attempt` 实时反馈（不逐个落库，最终写入 `race_attempts`）。
- 心跳：客户端发送 `{"type":"ping"}`，服务端回复 `pong`，前端计算往返延迟。

### HTTP 轮询接口（用于对比与降级）

```text
GET /api/events?after_id=0&limit=50
GET /api/dashboard/summary
GET /api/dashboard/metrics
```

前端的“库存轮询 vs WebSocket 推送”实验会分别使用真实 HTTP 轮询和 WebSocket 事件，测量发现补货的延迟。

---

## 9. 目录结构

```text
.
├─ backend/
│  ├─ app/
│  │  ├─ main.py                 # FastAPI 应用、生命周期、静态前端托管
│  │  ├─ config.py               # 环境配置
│  │  ├─ database.py             # AsyncEngine / AsyncSession / SQLite PRAGMA
│  │  ├─ models.py               # 用户、商品、SKU、库存、购物车、订单、监控、竞争、实验
│  │  ├─ schemas.py              # Pydantic 请求模型
│  │  ├─ serializers.py          # API JSON 序列化
│  │  ├─ seed.py                 # 14 个虚构商品 / 26 个 SKU / 用户与示例订单
│  │  ├─ deps.py                 # 体验用户请求头解析
│  │  ├─ utils.py
│  │  ├─ routers/
│  │  │  ├─ storefront.py        # 首页、分类、商品、SKU、用户
│  │  │  ├─ cart.py              # 购物车与结算
│  │  │  ├─ orders.py            # 直购、订单历史
│  │  │  ├─ monitors.py          # 监控任务 CRUD / 启停 / 补货
│  │  │  ├─ race.py              # 竞争实验
│  │  │  ├─ experiments.py       # 实验 A-D
│  │  │  ├─ admin.py             # 后台管理
│  │  │  ├─ realtime.py          # /ws、事件轮询、dashboard
│  │  │  └─ art.py               # 本地生成 SVG 商品图
│  │  └─ services/
│  │     ├─ order_service.py     # 原子购买事务 + 幂等
│  │     ├─ monitor_service.py   # 后台轮询、补货检测、自动购买、自动停止
│  │     ├─ race_service.py      # 五种锁策略、队列、并发结果
│  │     ├─ experiment_service.py# 实验 A-D 编排
│  │     ├─ inventory_service.py # 管理员库存调整与历史
│  │     ├─ dashboard_service.py # 指标聚合
│  │     └─ events.py            # WebSocket 管理与事件日志
│  ├─ tests/
│  │  ├─ test_api.py             # API、购物车、幂等、后台、WebSocket
│  │  └─ test_concurrency.py     # 并发、超卖、监控、实验 B/D
│  ├─ init_db.py                 # 数据库初始化 / --reset
│  └─ requirements.txt
├─ frontend/
│  ├─ src/
│  │  ├─ pages/                  # 商城、详情、购物车、订单、实验室、竞争、实验、面板、后台
│  │  ├─ components/             # Header、Footer、商品卡、事件流、Sparkline 等
│  │  ├─ context/                # ShopContext、LiveContext
│  │  ├─ lib/                    # API、类型、格式化、常量
│  │  ├─ App.tsx / main.tsx
│  │  └─ index.css
│  ├─ scripts/e2e-smoke.mjs      # Playwright Core UI 冒烟测试
│  ├─ package.json
│  └─ vite.config.ts
├─ data/                         # SQLite 数据库（运行后生成）
├─ start.ps1 / start.bat / start.sh
├─ requirements.txt
└─ README.md
```

---

## 10. 主要 API

完整交互文档见 `/docs`。

| 方法 | 路径 | 说明 |
|---|---|---|
| GET | `/api/home` | 首页聚合数据 |
| GET | `/api/products` | 商品搜索、分类、排序、分页 |
| GET | `/api/products/{id}` | 商品详情与 SKU |
| GET | `/api/skus/{id}/inventory` | 单 SKU 库存（轮询实验使用） |
| GET/POST/PATCH/DELETE | `/api/cart...` | 购物车操作 |
| POST | `/api/cart/checkout` | 购物车原子结算（幂等） |
| POST | `/api/orders/purchase` | 直接模拟购买（幂等） |
| GET | `/api/orders` | 当前模拟用户订单 |
| GET/POST | `/api/monitors` | 监控任务列表 / 创建 |
| POST | `/api/monitors/{id}/start\|stop` | 启停监控 |
| POST | `/api/monitors/{id}/restock` | 对监控目标模拟补货 |
| POST | `/api/race/runs` | 执行并发竞争实验 |
| GET | `/api/race/runs` | 最近竞争记录 |
| POST | `/api/experiments/A\|B\|C\|D` | 运行自动化实验 |
| GET | `/api/events?after_id=` | 事件轮询 |
| GET | `/api/dashboard/summary` | 监控面板快照 |
| WS | `/ws` | 实时事件与指标 |
| POST/PATCH | `/api/admin/...` | 商品、SKU、库存、后台数据 |

请求头 `X-User-Id` 用于切换模拟用户；它没有真实鉴权含义。

---

## 11. 数据库与种子数据

- 默认数据库：`data/eclab.db`
- 初始化：

```powershell
python backend/init_db.py            # 仅在为空时种子
python backend/init_db.py --reset    # 危险：删除本地模拟表后重建
```

种子数据包含 8 个分类、14 个虚构商品、26 个 SKU、5 个模拟用户、示例订单、库存历史、系统事件和一个待启动监控任务。商品插画由 `/api/art/{key}.svg` 本地生成，离线可用。

重置数据库请先停止服务，或在 `start.ps1 -Reset` 时进行。重置会永久删除本地模拟订单、库存历史和实验记录。

---

## 12. 自动化测试

### 后端测试（18 个用例）

```powershell
# 在项目根目录
.\.venv\Scripts\python.exe -m pytest backend\tests -q
```

覆盖：商城 API、购物车结算、幂等重试、失败订单、后台商品/SKU、WebSocket、四种安全锁策略、无锁超卖、单线程模式、补货检测、监控自动购买、实验 A、实验 B、实验 C、实验 D、直接购买幂等。

### 前端静态检查与构建

```powershell
cd frontend
npm run typecheck
npm run build
```

### Playwright UI 冒烟测试（可选）

使用本机已安装的 Chrome/Edge，不下载浏览器：

```powershell
# 先启动后端（http 默认 8000）
cd frontend
npm run e2e:smoke

# 如浏览器不在默认路径：
$env:CHROME_PATH = 'C:\Program Files\Google\Chrome\Application\chrome.exe'
npm run e2e:smoke
```

覆盖：9 个页面加载、商品加购、购物车模拟结算、竞争实验运行、库存轮询 vs WebSocket 真实延迟测量、浏览器控制台错误检查。

> 冒烟测试会真实创建一笔本地订单并重置所选 SKU 的实验库存。需要恢复干净演示数据时，停止服务后执行 `python backend/init_db.py --reset`。

### 后端实验 API 可直接运行

```powershell
curl -X POST http://127.0.0.1:8000/api/experiments/B `
  -H "Content-Type: application/json" `
  -d "{\"sku_id\": 9}"
```

实际 SKU ID 可从 `/api/products` 或页面读取。

---

## 13. 配置项

| 环境变量 | 默认值 | 说明 |
|---|---|---|
| `ECLAB_DB` | `data/eclab.db` | SQLite 文件路径 |
| `ECLAB_DATA_DIR` | `data` | 数据目录 |
| `ECLAB_DATABASE_URL` | SQLite async URL | 自定义 SQLAlchemy async URL |
| `ECLAB_FRONTEND_DIST` | `frontend/dist` | 前端构建产物目录 |
| `ECLAB_MAX_BOTS` | 100 | 单次竞争最大机器人数 |
| `ECLAB_MAX_RACE_STOCK` | 500 | 实验初始库存上限 |

如需 PostgreSQL，可安装 `asyncpg` 并设置 `ECLAB_DATABASE_URL=postgresql+asyncpg://...`；本项目默认只验证 SQLite 路径。

---

## 14. 常见问题

**1. 首次运行很慢 / 依赖安装失败**

首次需要下载 Python / npm 依赖。国内网络可配置镜像：

```powershell
$env:PIP_INDEX_URL = 'https://mirrors.aliyun.com/pypi/simple/'
npm config set registry https://registry.npmmirror.com
```

**2. Python 版本不够**

本项目类型注解要求 Python 3.10+。检查：

```powershell
py -0p
```

如果已有旧的 `.venv` 且低于 3.10，删除 `.venv` 后重新运行 `start.ps1`。

**3. 端口被占用**

```powershell
.\start.ps1 -Port 8010
```

**4. 页面无法打开或只有 API**

确认 `frontend/dist/index.html` 存在；手动构建：

```powershell
cd frontend
npm run build
```

**5. WebSocket 一直重连**

确认后端已启动，且浏览器访问的是后端提供的页面（生产模式下 8000 端口）。开发模式下使用 Vite 5173，代理会把 `/ws` 转发到 8000。

**6. SQLite `database is locked`**

本项目已启用 WAL、30 秒 busy timeout，并对订单路径做有限重试。如果仍遇到，通常是有另一个 Python 进程占用同一数据库文件。停止所有旧的 uvicorn / pytest 进程后重启。

**7. 运行实验后库存变了**

这是预期行为。实验会真实重置目标 SKU 库存、创建本地订单。需要干净演示环境时执行：

```powershell
# 先停止服务
.\.venv\Scripts\python.exe backend\init_db.py --reset
```

**8. Windows 构建报 `Access is denied`（esbuild 临时文件）**

`npm run build` 在处理较大的 chunk 时会写临时文件；Windows Defender 等杀毒软件在构建结束瞬间可能仍持有该文件，导致 esbuild 删除失败：

```text
[vite:esbuild-transpile] remove C:\Users\...\Temp\esbuild-...: Access is denied.
```

`start.ps1` / `start.sh` 已把构建期间的临时目录指向项目内的 `.tmp/build`，通常可以避免。若仍失败：

```powershell
# 方式一：手动指定临时目录后构建
$env:TMP = "$PWD\.tmp\build"; $env:TEMP = $env:TMP
cd frontend; npm run build
```

或把项目目录加入杀毒软件的排除列表。失败构建会清空 `frontend/dist`，重新构建即可恢复。

---

## 15. 项目边界与限制

- 本平台只使用**本地虚构数据**，没有真实平台 API、账号、Cookie、代理、验证码或支付。
- Playwright 仅作为界面测试工具，不参与外部平台访问。
- 监控自动化在后端周期执行，不依赖浏览器保持打开；WebSocket 面板只用于观察。
- SQLite 的悲观锁由应用层互斥锁模拟，见第 7 节；生产环境使用 PostgreSQL `SELECT ... FOR UPDATE` 会更贴近真实行锁。
- 并发机器人使用 asyncio 协程模拟多个并发客户端，而不是多进程 / 多线程压测；核心事务、条件更新与唯一约束仍由真实 SQLite 执行。
- 页面中的评分、评价、店铺和商品均为虚构展示数据，不来自真实平台。
- 本项目用于学习电商后台、库存一致性和自动化决策原理，不提供任何真实平台的自动化购买能力。

---

## 16. 交付清单

- [x] 完整项目目录与前后端源码
- [x] 数据库初始化脚本 `backend/init_db.py`
- [x] 虚构商品 / SKU / 用户种子数据 `backend/app/seed.py`
- [x] 库存监控、自动决策与自动采购模块
- [x] 多机器人并发竞争与五种库存锁策略
- [x] 请求幂等、重复订单防护、并发队列
- [x] 实验 A/B/C/D 与真实轮询 vs WebSocket 推送对比
- [x] 实时 WebSocket 监控面板
- [x] 后台管理面板
- [x] 本地生成的商品插画
- [x] pytest 18 项测试、TypeScript 检查、生产构建、Playwright 冒烟测试
- [x] `requirements.txt`
- [x] Windows / macOS / Linux 一键启动脚本
- [x] 中文 README

---

**EC Concurrency Lab 是独立模拟项目，与任何真实电商平台无关联。**
