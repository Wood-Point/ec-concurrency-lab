import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Alert,
  App,
  Badge,
  Button,
  Empty,
  Segmented,
  Skeleton,
  Tag,
  Tooltip,
} from 'antd';
import {
  ApiOutlined,
  ArrowRightOutlined,
  BarChartOutlined,
  CheckCircleFilled,
  ClockCircleOutlined,
  EyeOutlined,
  InboxOutlined,
  ReloadOutlined,
  ShoppingOutlined,
  SyncOutlined,
  TeamOutlined,
  ThunderboltOutlined,
  WarningOutlined,
  WifiOutlined,
} from '@ant-design/icons';
import {
  Area,
  CartesianGrid,
  ComposedChart,
  Line,
  ResponsiveContainer,
  Tooltip as ChartTooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Link } from 'react-router-dom';
import { api, errorText } from '../lib/api';
import { useLive } from '../context/LiveContext';
import { categoryLabels, dateTime, shortTime, yen } from '../lib/format';
import type {
  DashboardSnapshot,
  LowStockItem,
  Metrics,
  Order,
  SystemEvent,
} from '../lib/types';
import StatCard from '../components/StatCard';
import LiveEventFeed from '../components/LiveEventFeed';

interface MetricPoint {
  time: string;
  stock: number;
  success: number;
  failed: number;
}

const eventFilters = [
  { value: 'all', label: '全部' },
  { value: 'order', label: '订单' },
  { value: 'inventory', label: '库存' },
  { value: 'monitor', label: '监控' },
  { value: 'bot', label: '机器人' },
  { value: 'race', label: '并发' },
  { value: 'experiment', label: '实验' },
  { value: 'system', label: '系统' },
];

function mergeEvents(snapshot: DashboardSnapshot | null, liveEvents: SystemEvent[]): SystemEvent[] {
  const map = new Map<string, SystemEvent>();
  const sources = [
    ...(snapshot?.recent_events ?? []),
    ...(snapshot?.events ?? []),
    ...liveEvents,
  ];
  for (const event of sources) {
    map.set(String(event.id), event);
  }
  return Array.from(map.values())
    .sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at))
    .slice(0, 160);
}

export default function DashboardPage() {
  const { message } = App.useApp();
  const live = useLive();
  const [snapshot, setSnapshot] = useState<DashboardSnapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [eventFilter, setEventFilter] = useState('all');
  const [history, setHistory] = useState<MetricPoint[]>([]);
  const lastPointRef = useRef<string | null>(null);

  const loadSnapshot = async (silent = false) => {
    if (silent) setRefreshing(true);
    else setLoading(true);
    try {
      const response = await api.get<DashboardSnapshot>('/dashboard/summary');
      setSnapshot(response);
    } catch (error) {
      message.error(errorText(error));
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    void loadSnapshot();
    const timer = setInterval(() => void loadSnapshot(true), 10000);
    return () => clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const metrics: Metrics | null = live.metrics ?? snapshot?.metrics ?? null;

  useEffect(() => {
    if (!metrics) return;
    const key = metrics.last_updated;
    if (lastPointRef.current === key) return;
    lastPointRef.current = key;
    setHistory((current) => {
      const next = [
        ...current,
        {
          time: shortTime(metrics.last_updated),
          stock: metrics.total_stock,
          success: metrics.success_orders,
          failed: metrics.failed_orders,
        },
      ];
      return next.slice(-28);
    });
  }, [metrics]);

  const allEvents = useMemo(
    () => mergeEvents(snapshot, live.events),
    [snapshot, live.events],
  );
  const filteredEvents = useMemo(
    () =>
      eventFilter === 'all'
        ? allEvents
        : allEvents.filter((event) => event.category === eventFilter),
    [allEvents, eventFilter],
  );

  const activeMetrics = metrics ?? {
    product_count: 0,
    user_count: 0,
    sku_count: 0,
    total_stock: 0,
    low_stock_count: 0,
    running_monitors: 0,
    success_orders: 0,
    failed_orders: 0,
    failed_order_rows: 0,
    failed_race_attempts: 0,
    race_success_orders: 0,
    total_orders: 0,
    active_race_bots: 0,
    ws_connections: 0,
    current_concurrency: 0,
    negative_stock_skus: 0,
    last_updated: '',
  };

  const chartData = history.length
    ? history
    : metrics
      ? [
          {
            time: shortTime(metrics.last_updated),
            stock: metrics.total_stock,
            success: metrics.success_orders,
            failed: metrics.failed_orders,
          },
        ]
      : [];

  if (loading && !snapshot && !metrics) {
    return (
      <div className="container-page py-8">
        <Skeleton active paragraph={{ rows: 14 }} />
      </div>
    );
  }

  const lowStock = snapshot?.low_stock ?? [];
  const recentOrders = snapshot?.recent_orders ?? [];

  return (
    <div className="container-page py-7">
      <section className="relative overflow-hidden rounded-[26px] border border-[#26333a] bg-[#142126] p-6 text-white sm:p-8">
        <div
          className="absolute inset-0 opacity-40"
          style={{
            backgroundImage:
              'linear-gradient(rgba(255,255,255,0.035) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,0.035) 1px, transparent 1px)',
            backgroundSize: '32px 32px',
          }}
        />
        <div className="relative z-10 flex flex-wrap items-start justify-between gap-6">
          <div>
            <div className="flex items-center gap-2 text-[9px] font-bold tracking-[0.19em] text-[#8de5c4]">
              <span className={`live-dot ${live.status === 'open' ? '' : live.status}`} />
              OPERATIONS CONTROL ROOM
            </div>
            <h1 className="mt-3 font-serif text-3xl font-bold tracking-tight sm:text-[43px]">
              ライブ管制センター
            </h1>
            <p className="mt-3 max-w-2xl text-xs leading-6 text-white/50">
              聚合商品、库存、监控任务、订单与并发事件的实时仪表盘。
              WebSocket 每 2 秒推送指标；运行中的机器人尝试会逐个出现在事件流中。
            </p>
            <div className="mt-5 flex flex-wrap items-center gap-2">
              <Tag
                color={live.status === 'open' ? 'success' : 'warning'}
                className="!m-0 !border-white/10"
              >
                <WifiOutlined className="mr-1" />
                WebSocket {live.status === 'open' ? 'CONNECTED' : live.status === 'connecting' ? 'CONNECTING' : 'OFFLINE'}
              </Tag>
              <Tag className="!m-0 !border-white/15 !bg-white/[0.05] !text-white/65">
                推送延迟 {live.latencyMs ?? '—'} ms
              </Tag>
              <Tag className="!m-0 !border-white/15 !bg-white/[0.05] !text-white/65">
                在线观察者 {live.wsClients}
              </Tag>
              <Button
                size="small"
                ghost
                className="!border-white/20 !text-white/80"
                icon={<SyncOutlined />}
                onClick={live.reconnect}
              >
                重连
              </Button>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-2 text-[9px]">
            <div className="rounded-xl border border-white/10 bg-white/[0.04] p-3">
              <div className="text-white/35">库存一致性</div>
              <div className={`mt-1 flex items-center gap-1 text-sm font-bold ${activeMetrics.negative_stock_skus === 0 ? 'text-[#8ce3b4]' : 'text-[#ff9f92]'}`}>
                {activeMetrics.negative_stock_skus === 0 ? <CheckCircleFilled /> : <WarningOutlined />}
                {activeMetrics.negative_stock_skus === 0 ? 'PASS' : 'FAIL'}
              </div>
              <div className="mt-1 text-[8px] text-white/30">negative stock check</div>
            </div>
            <div className="rounded-xl border border-white/10 bg-white/[0.04] p-3">
              <div className="text-white/35">最近更新</div>
              <div className="mono mt-1 text-xs font-bold text-white/80">
                {metrics?.last_updated ? shortTime(metrics.last_updated) : '—'}
              </div>
              <div className="mt-1 text-[8px] text-white/30">metrics stream</div>
            </div>
            <div className="col-span-2 rounded-xl border border-white/10 bg-white/[0.04] p-3">
              <div className="flex items-center justify-between text-white/40">
                <span>当前并发机器人</span>
                <span className="mono text-base font-bold text-[#ffd1b4]">
                  {activeMetrics.active_race_bots}
                </span>
              </div>
              <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-white/10">
                <div
                  className="h-full rounded-full bg-[linear-gradient(90deg,#ff7a51,#ffd2b2)] transition-all"
                  style={{ width: `${Math.min(100, activeMetrics.active_race_bots)}%` }}
                />
              </div>
            </div>
          </div>
        </div>
      </section>

      <section className="mt-5 grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        <StatCard
          label="商品总数"
          value={activeMetrics.product_count}
          hint={`${activeMetrics.sku_count} 个活跃 SKU`}
          icon={<ShoppingOutlined />}
          accent="red"
        />
        <StatCard
          label="当前库存"
          value={activeMetrics.total_stock.toLocaleString('ja-JP')}
          suffix="units"
          hint={`${activeMetrics.low_stock_count} 个低库存 SKU`}
          icon={<InboxOutlined />}
          accent="green"
        />
        <StatCard
          label="监控任务"
          value={activeMetrics.running_monitors}
          suffix="running"
          hint="循环读取库存并自动决策"
          icon={<EyeOutlined />}
          accent="violet"
        />
        <StatCard
          label="模拟订单"
          value={activeMetrics.success_orders.toLocaleString('ja-JP')}
          hint={`含 ${activeMetrics.race_success_orders} 个并发实验订单`}
          icon={<ShoppingOutlined />}
          accent="blue"
        />
        <StatCard
          label="失败订单"
          value={activeMetrics.failed_orders}
          hint={`失败订单 ${activeMetrics.failed_order_rows} / 失败请求 ${activeMetrics.failed_race_attempts}`}
          icon={<WarningOutlined />}
          accent="amber"
        />
        <StatCard
          label="并发数量"
          value={activeMetrics.current_concurrency}
          suffix="bots"
          hint={`${activeMetrics.ws_connections} 个 WebSocket 观察者`}
          icon={<TeamOutlined />}
          accent="ink"
        />
      </section>

      <div className="mt-5 grid gap-5 xl:grid-cols-[1.35fr_1fr]">
        <section className="card-surface p-5">
          <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
            <div>
              <div className="section-eyebrow">TELEMETRY</div>
              <h2 className="mt-1 font-serif text-lg font-bold text-[#35241c]">库存与订单实时采样</h2>
              <p className="mt-1 text-[9px] text-[#a08c7d]">
                数据来自 WebSocket 指标推送，每次更新追加一个采样点
              </p>
            </div>
            <div className="flex gap-3 text-[9px] text-[#8f7a6a]">
              <span className="inline-flex items-center gap-1"><span className="h-2 w-2 rounded-full bg-[#2f855a]" />库存总量</span>
              <span className="inline-flex items-center gap-1"><span className="h-2 w-2 rounded-full bg-[#c62828]" />成功订单</span>
            </div>
          </div>
          <div className="h-[276px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart data={chartData} margin={{ top: 10, right: 6, left: -24, bottom: 0 }}>
                <defs>
                  <linearGradient id="stockFill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#2f855a" stopOpacity={0.24} />
                    <stop offset="100%" stopColor="#2f855a" stopOpacity={0.01} />
                  </linearGradient>
                </defs>
                <CartesianGrid stroke="#efe5da" strokeDasharray="3 3" vertical={false} />
                <XAxis dataKey="time" tick={{ fontSize: 9, fill: '#a08d7e' }} axisLine={false} tickLine={false} />
                <YAxis yAxisId="stock" tick={{ fontSize: 9, fill: '#a08d7e' }} axisLine={false} tickLine={false} />
                <YAxis
                  yAxisId="orders"
                  orientation="right"
                  tick={{ fontSize: 9, fill: '#b79088' }}
                  axisLine={false}
                  tickLine={false}
                />
                <ChartTooltip
                  contentStyle={{ fontSize: 11, borderRadius: 10, border: '1px solid #eadcd0' }}
                  labelStyle={{ color: '#6f5b4d' }}
                />
                <Area
                  yAxisId="stock"
                  type="monotone"
                  dataKey="stock"
                  name="库存总量"
                  stroke="#2f855a"
                  strokeWidth={2}
                  fill="url(#stockFill)"
                />
                <Line
                  yAxisId="orders"
                  type="monotone"
                  dataKey="success"
                  name="成功订单"
                  stroke="#c62828"
                  strokeWidth={2}
                  dot={false}
                />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
          <div className="mt-3 grid gap-2 sm:grid-cols-3">
            {[
              { label: '失败订单', value: activeMetrics.failed_orders, color: 'text-[#b42318]' },
              { label: '低库存 SKU', value: activeMetrics.low_stock_count, color: 'text-[#b26a00]' },
              { label: '负库存 SKU', value: activeMetrics.negative_stock_skus, color: 'text-[#2f855a]' },
            ].map((item) => (
              <div key={item.label} className="rounded-xl bg-[#faf6f0] px-3 py-2">
                <div className="text-[9px] text-[#a18e7e]">{item.label}</div>
                <div className={`mt-0.5 font-mono text-lg font-black ${item.color}`}>{item.value}</div>
              </div>
            ))}
          </div>
        </section>

        <section className="card-surface flex flex-col p-5">
          <div className="flex items-start justify-between gap-3">
            <div>
              <div className="section-eyebrow">EVENT STREAM</div>
              <h2 className="mt-1 font-serif text-lg font-bold text-[#35241c]">实时事件日志</h2>
            </div>
            <Tooltip title="通过 WebSocket 自动接收；连接断开时会显示 OFFLINE">
              <Badge status={live.status === 'open' ? 'processing' : 'warning'} text={<span className="text-[9px] text-[#917c6c]">{live.status === 'open' ? 'LIVE' : 'RECONNECTING'}</span>} />
            </Tooltip>
          </div>
          <div className="mb-3 mt-3">
            <Segmented
              size="small"
              value={eventFilter}
              onChange={(value) => setEventFilter(String(value))}
              options={eventFilters}
              className="w-full overflow-x-auto"
            />
          </div>
          <LiveEventFeed
            events={filteredEvents}
            limit={30}
            maxHeightClass="max-h-[430px]"
            compact
            emptyText="没有符合筛选条件的实时事件。"
          />
          <div className="mt-3 flex items-center justify-between border-t border-[#f0e7dd] pt-3 text-[9px] text-[#a08d7e]">
            <span>{filteredEvents.length} 条事件 · 最多保留 260 条</span>
            <Link to="/experiments" className="font-semibold text-brand-red">
              轮询 vs 推送实验 <ArrowRightOutlined />
            </Link>
          </div>
        </section>
      </div>

      <div className="mt-5 grid gap-5 xl:grid-cols-[1fr_1.1fr]">
        <section className="card-surface p-5">
          <div className="mb-3 flex items-center justify-between">
            <div>
              <div className="section-eyebrow">LOW STOCK WATCH</div>
              <h2 className="mt-1 font-serif text-lg font-bold text-[#35241c]">低库存商品</h2>
            </div>
            <Button
              size="small"
              icon={<ReloadOutlined spin={refreshing} />}
              onClick={() => void loadSnapshot(true)}
            >
              更新
            </Button>
          </div>
          {lowStock.length === 0 ? (
            <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="所有 SKU 库存充足" />
          ) : (
            <div className="space-y-2">
              {lowStock.map((item) => (
                <LowStockRow key={item.sku_id} item={item} />
              ))}
            </div>
          )}
          <div className="mt-3 text-[9px] text-[#a59282]">
            阈值来自各 SKU 的 low_stock_threshold 字段；低于或等于阈值即显示。
          </div>
        </section>

        <section className="card-surface p-5">
          <div className="mb-3 flex items-center justify-between">
            <div>
              <div className="section-eyebrow">RECENT ORDERS</div>
              <h2 className="mt-1 font-serif text-lg font-bold text-[#35241c]">最近模拟订单</h2>
            </div>
            <Link to="/admin" className="text-[10px] font-semibold text-brand-red">
              后台订单 →
            </Link>
          </div>
          {recentOrders.length === 0 ? (
            <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="还没有订单" />
          ) : (
            <div className="divide-y divide-[#f1e7de]">
              {recentOrders.slice(0, 6).map((order) => (
                <RecentOrderRow key={order.id} order={order} />
              ))}
            </div>
          )}
          <div className="mt-3 flex items-center gap-2 rounded-lg bg-[#faf6f0] px-3 py-2 text-[9px] text-[#9c8879]">
            <ClockCircleOutlined />
            订单与低库存表格每 10 秒轮询刷新；指标与事件由 WebSocket 实时推送。
          </div>
        </section>
      </div>

      <div className="mt-5 grid gap-3 sm:grid-cols-3">
        <Link to="/lab" className="card-surface flex items-center justify-between p-4 transition hover:-translate-y-0.5">
          <div>
            <div className="text-[10px] font-bold text-[#4c382c]">监控任务</div>
            <div className="mt-0.5 text-[9px] text-[#a28e7e]">创建补货监控机器人</div>
          </div>
          <EyeOutlined className="text-lg text-brand-red" />
        </Link>
        <Link to="/race" className="card-surface flex items-center justify-between p-4 transition hover:-translate-y-0.5">
          <div>
            <div className="text-[10px] font-bold text-[#4c382c]">并发竞争</div>
            <div className="mt-0.5 text-[9px] text-[#a28e7e]">10 / 50 / 100 机器人</div>
          </div>
          <ThunderboltOutlined className="text-lg text-brand-orange" />
        </Link>
        <Link to="/experiments" className="card-surface flex items-center justify-between p-4 transition hover:-translate-y-0.5">
          <div>
            <div className="text-[10px] font-bold text-[#4c382c]">可重复实验</div>
            <div className="mt-0.5 text-[9px] text-[#a28e7e]">A-D 自动验证</div>
          </div>
          <BarChartOutlined className="text-lg text-[#2b6cb0]" />
        </Link>
      </div>
    </div>
  );
}

function LowStockRow({ item }: { item: LowStockItem }) {
  return (
    <Link
      to={`/product/${item.product_id}`}
      className="flex items-center gap-3 rounded-xl border border-[#f0e5da] px-3 py-2.5 transition hover:border-[#dfc4b5]"
    >
      <img src={item.image_url} alt={item.product_name} className="h-10 w-10 rounded-lg object-cover" />
      <div className="min-w-0 flex-1">
        <div className="line-clamp-1 text-[11px] font-bold text-[#473329]">{item.product_name}</div>
        <div className="mt-0.5 text-[9px] text-[#a08c7d]">
          {item.sku_label} · {item.sku_code}
        </div>
      </div>
      <div className="text-right">
        <div className="mono text-lg font-black text-[#c62828]">{item.stock}</div>
        <div className="text-[8px] text-[#b7a496]">阈值 {item.threshold}</div>
      </div>
    </Link>
  );
}

function RecentOrderRow({ order }: { order: Order }) {
  return (
    <div className="flex items-center gap-3 py-2.5">
      <span
        className={`grid h-8 w-8 shrink-0 place-items-center rounded-lg ${
          order.status === 'success' ? 'bg-[#edf8f1] text-[#2f855a]' : 'bg-[#fff0ee] text-[#b42318]'
        }`}
      >
        {order.status === 'success' ? <ApiOutlined /> : <WarningOutlined />}
      </span>
      <div className="min-w-0 flex-1">
        <div className="truncate mono text-[9px] font-bold text-[#5c483a]">{order.order_no}</div>
        <div className="mt-0.5 text-[9px] text-[#a08c7d]">
          {order.user_name} · {dateTime(order.created_at)}
        </div>
      </div>
      <div className="text-right">
        <div className="text-[10px] font-bold text-[#4b382d]">{yen(order.total)}</div>
        <Tag
          color={order.status === 'success' ? 'success' : 'error'}
          bordered={false}
          className="!m-0 !mt-0.5 !text-[8px]"
        >
          {order.status === 'success' ? '成功' : '失败'}
        </Tag>
      </div>
    </div>
  );
}
