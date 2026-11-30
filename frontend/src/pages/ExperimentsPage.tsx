import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Alert,
  App,
  Badge,
  Button,
  Collapse,
  Empty,
  Progress,
  Select,
  Skeleton,
  Space,
  Statistic,
  Table,
  Tag,
  Tooltip,
} from 'antd';
import {
  CheckCircleFilled,
  ClockCircleOutlined,
  CloseCircleFilled,
  ExperimentOutlined,
  FieldTimeOutlined,
  FireOutlined,
  LineChartOutlined,
  PlayCircleOutlined,
  ReloadOutlined,
  RocketOutlined,
  SyncOutlined,
  ThunderboltOutlined,
  WifiOutlined,
} from '@ant-design/icons';
import { Link } from 'react-router-dom';
import { api, errorText } from '../lib/api';
import { dateTime } from '../lib/format';
import { useLive } from '../context/LiveContext';
import type {
  ExperimentDefinition,
  ExperimentRun,
  ExperimentsResponse,
  Product,
  Sku,
} from '../lib/types';

interface ProductResponse {
  items: Product[];
}

interface ExperimentA {
  detected: boolean;
  detection_latency_ms: number | null;
  restock: { before_stock: number; after_stock: number };
  monitor: { id: number; checks_count: number; restock_events: number; last_stock: number; status: string } | null;
  samples_count: number;
  final_stock: number;
}

interface ExperimentB {
  passed: boolean;
  race: {
    success_count: number;
    failure_count: number;
    final_stock: number;
    oversold: boolean;
    consistency_ok: boolean;
    duration_ms: number;
    run_no: string;
  };
  validation: Record<string, boolean>;
}

interface StrategyRow {
  strategy: string;
  success_count: number;
  failure_count: number;
  initial_stock: number;
  final_stock: number;
  oversold: boolean;
  consistency_ok: boolean;
  duration_ms: number;
}

interface ExperimentC {
  passed: boolean;
  comparisons: StrategyRow[];
  validation: Record<string, boolean>;
}

interface ExperimentD {
  passed: boolean;
  idempotency_key: string;
  stock_before: number;
  stock_after: number;
  stock_decrement: number;
  orders_created: number;
  distinct_order_numbers: string[];
  replay_count: number;
  validation: Record<string, boolean>;
}

interface RealtimeResult {
  baseline: number;
  afterStock: number | null;
  wsLatency: number | null;
  pollLatency: number | null;
  intervalMs: number;
  measuredAt: number;
}

interface Measurement {
  baseline: number;
  t0: number;
  t0Epoch: number;
  skuId: number;
  intervalMs: number;
  wsLatency: number | null;
  pollLatency: number | null;
  afterStock: number | null;
  finished: boolean;
}

const strategyNames: Record<string, string> = {
  atomic: '原子条件扣减',
  optimistic: '乐观锁',
  pessimistic: '悲观锁',
  queue: '请求队列',
  none: '无锁（危险）',
};

export default function ExperimentsPage() {
  const { message } = App.useApp();
  const live = useLive();
  const [products, setProducts] = useState<Product[]>([]);
  const [definitions, setDefinitions] = useState<ExperimentDefinition[]>([]);
  const [recent, setRecent] = useState<ExperimentRun[]>([]);
  const [selectedProductId, setSelectedProductId] = useState<number | null>(null);
  const [selectedSkuId, setSelectedSkuId] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [runningCode, setRunningCode] = useState<string | null>(null);
  const [results, setResults] = useState<Record<string, ExperimentRun>>({});
  const [pollIntervalMs, setPollIntervalMs] = useState(1000);
  const [measuring, setMeasuring] = useState(false);
  const [wsLatency, setWsLatency] = useState<number | null>(null);
  const [pollLatency, setPollLatency] = useState<number | null>(null);
  const [baselineStock, setBaselineStock] = useState<number | null>(null);
  const [afterStock, setAfterStock] = useState<number | null>(null);
  const [realtimeResult, setRealtimeResult] = useState<RealtimeResult | null>(null);
  const measurementRef = useRef<Measurement | null>(null);
  const pollTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const finishTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const activeRef = useRef(false);

  const selectedProduct = products.find((product) => product.id === selectedProductId) ?? null;
  const activeSkus = selectedProduct?.skus.filter((sku) => sku.is_active) ?? [];
  const selectedSku = activeSkus.find((sku) => sku.id === selectedSkuId) ?? null;

  const loadCatalog = async () => {
    const response = await api.get<ProductResponse>('/products?limit=100');
    setProducts(response.items);
    return response.items;
  };

  const loadDefinitions = async () => {
    const response = await api.get<ExperimentsResponse>('/experiments');
    setDefinitions(response.items);
    setRecent(response.recent);
  };

  useEffect(() => {
    let active = true;
    Promise.all([loadCatalog(), loadDefinitions()])
      .then(([items]) => {
        if (!active || !items.length) return;
        const preferred =
          items.find((product) => product.code === 'HOBBY-LILY-17') ??
          items.find((product) => product.code === 'FOOD-SATO-NISHIKI-1K') ??
          items[0];
        const sku = preferred.skus.find((item) => item.is_active);
        setSelectedProductId(preferred.id);
        setSelectedSkuId(sku?.id ?? null);
      })
      .catch((error) => {
        if (active) message.error(errorText(error));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    return () => {
      activeRef.current = false;
      if (pollTimerRef.current) clearInterval(pollTimerRef.current);
      if (finishTimerRef.current) clearTimeout(finishTimerRef.current);
    };
  }, []);

  useEffect(() => {
    const measurement = measurementRef.current;
    if (!measurement || measurement.finished || !activeRef.current) return;
    if (measurement.wsLatency !== null) return;
    if (live.events.length === 0) return;
    const matching = live.events.find((event) => {
      if (event.event_type !== 'inventory.adjusted') return false;
      if (!event.received_at || event.received_at < measurement.t0) return false;
      const payloadSku = Number((event.payload as Record<string, unknown>)?.sku_id);
      return payloadSku === measurement.skuId;
    });
    if (matching && matching.received_at) {
      // received_at is a Date.now() epoch and t0 is performance.now(); use the
      // matching epoch start so both sides of the subtraction share a clock.
      measurement.wsLatency = Math.max(
        0,
        Math.round(matching.received_at - measurement.t0Epoch),
      );
      setWsLatency(measurement.wsLatency);
    }
  }, [live.events]);

  const chooseProduct = (productId: number) => {
    const product = products.find((item) => item.id === productId);
    const sku = product?.skus.find((item) => item.is_active);
    setSelectedProductId(productId);
    setSelectedSkuId(sku?.id ?? null);
  };

  const runExperiment = async (code: string) => {
    if (!selectedSkuId) {
      message.warning('请先选择实验目标 SKU');
      return;
    }
    setRunningCode(code);
    try {
      const response = await api.post<ExperimentRun>(`/experiments/${code}`, {
        sku_id: selectedSkuId,
      });
      setResults((current) => ({ ...current, [code]: response }));
      if (response.status === 'success') message.success(`实验 ${code} 完成`);
      else message.warning(`实验 ${code} 未通过，请查看结果`);
      await Promise.all([loadCatalog(), loadDefinitions()]);
    } catch (error) {
      message.error(errorText(error));
    } finally {
      setRunningCode(null);
    }
  };

  const finalizeRealtime = () => {
    const measurement = measurementRef.current;
    if (!measurement || measurement.finished) return;
    measurement.finished = true;
    activeRef.current = false;
    if (pollTimerRef.current) clearInterval(pollTimerRef.current);
    setMeasuring(false);
    setRealtimeResult({
      baseline: measurement.baseline,
      afterStock: measurement.afterStock,
      wsLatency: measurement.wsLatency,
      pollLatency: measurement.pollLatency,
      intervalMs: measurement.intervalMs,
      measuredAt: Date.now(),
    });
    if (measurement.wsLatency === null && measurement.pollLatency === null) {
      message.warning('本次测量未捕获到库存事件，请确认 WebSocket 已连接后重试');
    }
  };

  const runRealtimeTest = async () => {
    if (!selectedSku || !selectedSkuId) {
      message.warning('请先选择 SKU');
      return;
    }
    if (live.status !== 'open') {
      message.warning('WebSocket 尚未连接，无法进行实时性对比');
      return;
    }
    if (measuring) return;
    setMeasuring(true);
    activeRef.current = true;
    setRealtimeResult(null);
    setWsLatency(null);
    setPollLatency(null);
    setBaselineStock(null);
    setAfterStock(null);
    try {
      const inventory = await api.get<{ stock: number }>(`/skus/${selectedSkuId}/inventory`);
      const baseline = inventory.stock;
      setBaselineStock(baseline);
      const t0 = performance.now();
      const t0Epoch = Date.now();
      const measurement: Measurement = {
        baseline,
        t0,
        t0Epoch,
        skuId: selectedSkuId,
        intervalMs: pollIntervalMs,
        wsLatency: null,
        pollLatency: null,
        afterStock: null,
        finished: false,
      };
      measurementRef.current = measurement;
      let polling = false;
      pollTimerRef.current = setInterval(async () => {
        const current = measurementRef.current;
        if (!current || current.finished || polling || current.pollLatency !== null) return;
        polling = true;
        try {
          const latest = await api.get<{ stock: number }>(`/skus/${selectedSkuId}/inventory`);
          if (latest.stock > baseline && current.pollLatency === null) {
            current.pollLatency = Math.min(
              current.intervalMs * 6,
              Math.max(0, Math.round(performance.now() - current.t0)),
            );
            setPollLatency(current.pollLatency);
            setAfterStock(latest.stock);
            current.afterStock = latest.stock;
          }
        } catch {
          // A transient polling failure is part of the comparison; try again.
        } finally {
          polling = false;
        }
      }, pollIntervalMs);
      finishTimerRef.current = setTimeout(finalizeRealtime, 4600);

      const addition = await api.post<{
        result: { before_stock: number; after_stock: number };
      }>(`/admin/skus/${selectedSkuId}/stock`, {
        delta: 1,
        reason: 'realtime_push_vs_poll_experiment',
      });
      measurement.afterStock = addition.result.after_stock;
      setAfterStock(addition.result.after_stock);
      await loadCatalog();
    } catch (error) {
      setMeasuring(false);
      activeRef.current = false;
      if (pollTimerRef.current) clearInterval(pollTimerRef.current);
      if (finishTimerRef.current) clearTimeout(finishTimerRef.current);
      message.error(errorText(error));
    }
  };

  const busy = runningCode !== null || measuring;
  const experimentResult = (code: string) => results[code];

  if (loading) {
    return (
      <div className="container-page py-8">
        <Skeleton active paragraph={{ rows: 14 }} />
      </div>
    );
  }

  return (
    <div className="container-page py-7">
      <section className="card-surface overflow-hidden p-6 sm:p-8">
        <div className="grid gap-6 lg:grid-cols-[1.5fr_1fr] lg:items-center">
          <div>
            <div className="section-eyebrow">REPRODUCIBLE LAB / A-B-C-D</div>
            <h1 className="section-title mt-2 text-[31px] sm:text-[42px]">
              検証から、理解へ。
            </h1>
            <p className="mt-3 max-w-2xl text-xs leading-6 text-brand-muted">
              四个预设实验，逐步验证库存监控、并发抢购、锁策略差异与请求幂等。
              每次运行都会重置目标 SKU，记录验证条件、真实本地订单与库存变化。
            </p>
            <div className="mt-4 flex flex-wrap gap-2">
              <Tag icon={<ExperimentOutlined />} color="red">实验 A-D</Tag>
              <Tag icon={<LineChartOutlined />}>可重复运行</Tag>
              <Tag icon={<SyncOutlined />}>本地 SQLite</Tag>
            </div>
          </div>
          <div className="rounded-2xl border border-[#ead9c9] bg-[#fbf5ed] p-4">
            <div className="flex items-center justify-between text-[10px] font-bold text-[#8f7868]">
              <span className="inline-flex items-center gap-1.5">
                <ThunderboltOutlined /> 实验目标 SKU
              </span>
              <Link to="/lab" className="text-brand-red">实验室 →</Link>
            </div>
            <div className="mt-3 grid gap-2">
              <Select
                value={selectedProductId ?? undefined}
                onChange={chooseProduct}
                showSearch
                optionFilterProp="label"
                options={products.map((product) => ({
                  value: product.id,
                  label: product.name_ja,
                }))}
              />
              <Select
                value={selectedSkuId ?? undefined}
                onChange={setSelectedSkuId}
                options={activeSkus.map((sku) => ({
                  value: sku.id,
                  label: `${sku.spec_ja} · 库存 ${sku.stock} · ${sku.sku_code}`,
                }))}
              />
            </div>
            <div className="mt-2 text-[9px] leading-4 text-[#a28e7d]">
              所有实验会修改此 SKU 的库存。建议使用「星海之莉莉」或「佐藤锦樱桃」等实验商品。
            </div>
            {selectedSku && (
              <div className="mt-3 flex items-center justify-between rounded-lg bg-white/75 px-3 py-2 text-[10px]">
                <span className="text-[#8f7a6a]">当前库存</span>
                <span className="mono text-base font-black text-[#443128]">{selectedSku.stock}</span>
                <span className="text-[#a28e7d]">{selectedSku.sku_code}</span>
              </div>
            )}
          </div>
        </div>
      </section>

      <section className="mt-5">
        <div className="card-surface overflow-hidden">
          <div className="border-b border-[#eee2d7] bg-[linear-gradient(120deg,#20130f,#3a2017)] p-5 text-white sm:p-6">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div>
                <div className="flex items-center gap-2 text-[9px] font-bold tracking-[0.16em] text-[#ffc0a7]">
                  <WifiOutlined />
                  REALTIME EXPERIMENT · STOCK POLLING VS PUSH
                </div>
                <h2 className="mt-2 font-serif text-2xl font-bold">库存轮询 vs WebSocket 推送</h2>
                <p className="mt-2 max-w-2xl text-[11px] leading-6 text-white/50">
                  对同一个 SKU 补货 +1，分别测量浏览器下一次 HTTP 轮询发现变化的时间，
                  以及 WebSocket 事件到达浏览器的延迟。两种方式都真实运行，不使用预设延迟。
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Select
                  size="small"
                  value={pollIntervalMs}
                  onChange={setPollIntervalMs}
                  disabled={measuring}
                  options={[
                    { value: 500, label: '每 500ms 轮询' },
                    { value: 1000, label: '每 1s 轮询' },
                    { value: 2000, label: '每 2s 轮询' },
                  ]}
                  className="min-w-[130px]"
                />
                <Button
                  type="primary"
                  icon={<PlayCircleOutlined />}
                  loading={measuring}
                  disabled={live.status !== 'open' || busy}
                  onClick={() => void runRealtimeTest()}
                >
                  补货并测量
                </Button>
              </div>
            </div>
            <div className="mt-3 flex flex-wrap gap-3 text-[9px] text-white/40">
              <span className="inline-flex items-center gap-1.5">
                <span className={`live-dot ${live.status === 'open' ? '' : live.status}`} />
                WebSocket {live.status === 'open' ? '已连接' : '未连接'}
              </span>
              <span>本次补货：+1 件</span>
              <span>轮询接口：GET /api/skus/{selectedSkuId ?? '—'}/inventory</span>
              <span>测量窗口：4.6 秒</span>
            </div>
          </div>

          <div className="grid gap-5 p-5 lg:grid-cols-[1.25fr_1fr]">
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="rounded-2xl border border-[#cfe8da] bg-[#f5fbf7] p-4">
                <div className="flex items-center justify-between">
                  <span className="inline-flex items-center gap-2 text-[11px] font-bold text-[#2f7b55]">
                    <WifiOutlined /> WebSocket 推送
                  </span>
                  <Tag color="green" bordered={false} className="!m-0 !text-[8px]">PUSH</Tag>
                </div>
                <div className="mt-3 flex items-baseline gap-1">
                  <span
                    className="font-mono text-3xl font-black text-[#246a48]"
                    data-testid="ws-latency"
                  >
                    {wsLatency !== null ? wsLatency : realtimeResult?.wsLatency ?? '—'}
                  </span>
                  <span className="text-[10px] text-[#7ea18e]">ms</span>
                </div>
                <div className="mt-1 text-[9px] leading-4 text-[#7c9d8b]">
                  事件由服务器库存提交后立即广播，浏览器收到即记录时间戳。
                </div>
              </div>
              <div className="rounded-2xl border border-[#f0dabc] bg-[#fffaf0] p-4">
                <div className="flex items-center justify-between">
                  <span className="inline-flex items-center gap-2 text-[11px] font-bold text-[#9a620f]">
                    <ClockCircleOutlined /> HTTP 轮询
                  </span>
                  <Tag color="orange" bordered={false} className="!m-0 !text-[8px]">POLL</Tag>
                </div>
                <div className="mt-3 flex items-baseline gap-1">
                  <span
                    className="font-mono text-3xl font-black text-[#9a620f]"
                    data-testid="poll-latency"
                  >
                    {pollLatency !== null ? pollLatency : realtimeResult?.pollLatency ?? '—'}
                  </span>
                  <span className="text-[10px] text-[#b39b7f]">ms</span>
                </div>
                <div className="mt-1 text-[9px] leading-4 text-[#a28c70]">
                  每 {measuring ? pollIntervalMs : realtimeResult?.intervalMs ?? pollIntervalMs}ms
                  发出一次真实 HTTP 请求，发现库存变化的最长间隔接近轮询周期。
                </div>
              </div>
              <div className="sm:col-span-2">
                <Progress
                  percent={measuring || realtimeResult ? 100 : 0}
                  status={measuring ? 'active' : realtimeResult ? 'success' : 'normal'}
                  showInfo={false}
                  strokeColor="#c62828"
                />
              </div>
            </div>
            <div className="rounded-xl border border-[#eee2d7] bg-[#fdfaf5] p-4">
              <div className="text-[10px] font-bold text-[#5b4538]">测量读数</div>
              <div className="mt-3 grid grid-cols-2 gap-3 text-[10px]">
                <div>
                  <div className="text-[#9b8778]">补货前基线</div>
                  <div className="mono mt-1 text-xl font-black text-[#3d2a21]">
                    {baselineStock ?? realtimeResult?.baseline ?? '—'}
                  </div>
                </div>
                <div>
                  <div className="text-[#9b8778]">补货后库存</div>
                  <div className="mono mt-1 text-xl font-black text-[#3d2a21]">
                    {afterStock ?? realtimeResult?.afterStock ?? '—'}
                  </div>
                </div>
                <div className="col-span-2 border-t border-dashed border-[#e4d4c7] pt-3 text-[9px] leading-5 text-[#958071]">
                  {measuring
                    ? '正在执行一次真实库存调整，等待轮询与 WebSocket 分别发现它…'
                    : realtimeResult
                      ? `测量完成于 ${dateTime(new Date(realtimeResult.measuredAt).toISOString())}。轮询发现得越慢，说明库存变化可能在一个轮询周期内被漏掉。`
                      : '运行一次测量，观察延迟差异。此实验会在目标 SKU 上真实增加 1 件库存。'}
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      <section className="mt-8">
        <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
          <div>
            <div className="section-eyebrow">PRESET EXPERIMENTS</div>
            <h2 className="section-title mt-1">四个可重复实验</h2>
          </div>
          <div className="text-[10px] text-[#a08c7d]">
            目标 SKU #{selectedSkuId ?? '—'} · 运行期间会真实改写本地库存
          </div>
        </div>

        <div className="grid gap-4 xl:grid-cols-2">
          {definitions.map((definition) => {
            const run = experimentResult(definition.code);
            return (
              <article key={definition.code} className="experiment-card p-5 sm:p-6">
                <div className="relative z-10 flex items-start justify-between gap-4">
                  <div>
                    <Tag color="red" bordered={false} className="!m-0 !text-[9px]">
                      EXPERIMENT {definition.code}
                    </Tag>
                    <h3 className="mt-2 font-serif text-xl font-bold text-[#37251d]">
                      {definition.title}
                    </h3>
                    <div className="mt-0.5 text-[10px] text-[#a18d7d]">{definition.subtitle}</div>
                  </div>
                  <span className="experiment-code pointer-events-none">{definition.code}</span>
                </div>
                <p className="relative z-10 mt-3 text-[11px] leading-6 text-[#806c5e]">
                  {definition.description}
                </p>
                <div className="mt-3 flex flex-wrap gap-1.5">
                  {definition.checks.map((check) => (
                    <Tag key={check} bordered={false} className="!m-0 !bg-[#f7f1ea] !text-[9px] !text-[#8f7a6a]">
                      {check}
                    </Tag>
                  ))}
                </div>
                <div className="mt-4 flex items-center justify-between gap-3">
                  <span className="inline-flex items-center gap-1.5 text-[9px] text-[#a69281]">
                    <FieldTimeOutlined />
                    {definition.duration_hint}
                  </span>
                  <Button
                    type="primary"
                    size="small"
                    icon={<PlayCircleOutlined />}
                    loading={runningCode === definition.code}
                    disabled={busy && runningCode !== definition.code}
                    onClick={() => void runExperiment(definition.code)}
                  >
                    运行实验 {definition.code}
                  </Button>
                </div>

                {run && <ExperimentResultView code={definition.code} run={run} />}
              </article>
            );
          })}
        </div>
      </section>

      <section className="mt-8">
        <div className="mb-4 flex items-end justify-between">
          <div>
            <div className="section-eyebrow">EXPERIMENT LOG</div>
            <h2 className="section-title mt-1">最近实验记录</h2>
          </div>
          <Button size="small" icon={<ReloadOutlined />} onClick={() => void loadDefinitions()}>
            刷新记录
          </Button>
        </div>
        {recent.length === 0 ? (
          <div className="card-surface py-14">
            <Empty description="还没有运行过实验" />
          </div>
        ) : (
          <div className="card-surface overflow-hidden">
            <Table<ExperimentRun>
              rowKey="id"
              size="small"
              dataSource={recent}
              pagination={{ pageSize: 8, size: 'small' }}
              scroll={{ x: 760 }}
              className="data-table"
              columns={[
                {
                  title: '实验',
                  width: 80,
                  render: (_: unknown, run: ExperimentRun) => (
                    <Badge color="#c62828" text={<span className="font-bold">实验 {run.experiment_code}</span>} />
                  ),
                },
                {
                  title: '结果',
                  dataIndex: 'status',
                  width: 80,
                  render: (value: string) =>
                    value === 'success' ? (
                      <Tag color="success" className="!m-0">
                        <CheckCircleFilled className="mr-1" />通过
                      </Tag>
                    ) : (
                      <Tag color="error" className="!m-0">
                        <CloseCircleFilled className="mr-1" />失败
                      </Tag>
                    ),
                },
                { title: '摘要', dataIndex: 'summary' },
                {
                  title: '完成时间',
                  dataIndex: 'finished_at',
                  width: 170,
                  render: (value: string | null) => (
                    <span className="mono text-[9px] text-[#9d897b]">{dateTime(value)}</span>
                  ),
                },
              ]}
            />
          </div>
        )}
      </section>

      <div className="mt-6 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#eadfd4] bg-white/70 px-5 py-4">
        <div className="text-[11px] text-[#8e7a6b]">
          <RocketOutlined className="mr-2 text-brand-red" />
          需要更细粒度地设置机器人、初始库存和策略组合？前往竞争实验台自由配置。
        </div>
        <Link to="/race">
          <Button type="primary" size="small" icon={<FireOutlined />}>
            競争アリーナへ
          </Button>
        </Link>
      </div>
    </div>
  );
}

function ValidationList({ validation }: { validation: Record<string, boolean> }) {
  return (
    <div className="mt-3 grid gap-1.5 sm:grid-cols-2">
      {Object.entries(validation).map(([key, value]) => (
        <div
          key={key}
          className={`flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-[9px] ${
            value ? 'bg-[#f1faf4] text-[#367150]' : 'bg-[#fff3f0] text-[#a54635]'
          }`}
        >
          {value ? <CheckCircleFilled /> : <CloseCircleFilled />}
          <span className="mono">{key}</span>
        </div>
      ))}
    </div>
  );
}

function ExperimentResultView({ code, run }: { code: string; run: ExperimentRun }) {
  const passed = run.status === 'success';
  const raw = run.result;
  if (code === 'A') {
    const result = raw as unknown as ExperimentA;
    return (
      <div className="mt-4 rounded-xl border border-[#eadfd4] bg-[#fdfaf5] p-4">
        <div className="flex items-center justify-between">
          <span className="text-[10px] font-bold text-[#4c382d]">运行结果</span>
          <Tag color={passed ? 'success' : 'error'} className="!m-0">
            {passed ? '检测成功' : '未检测到'}
          </Tag>
        </div>
        <div className="mt-3 grid grid-cols-3 gap-2">
          <Statistic title="检测延迟" value={result.detection_latency_ms ?? '—'} suffix="ms" valueStyle={{ fontSize: 18, color: '#c62828', fontWeight: 800 }} />
          <Statistic title="补货后库存" value={result.final_stock ?? '—'} valueStyle={{ fontSize: 18, fontWeight: 800 }} />
          <Statistic title="轮询次数" value={result.monitor?.checks_count ?? '—'} valueStyle={{ fontSize: 18, fontWeight: 800 }} />
        </div>
        <div className="mt-2 text-[9px] leading-5 text-[#927e6f]">
          监控在后台以 1 秒周期读取库存。人工式补货 +5 后，事件日志中会出现补货检测记录。
        </div>
      </div>
    );
  }
  if (code === 'B') {
    const result = raw as unknown as ExperimentB;
    return (
      <div className="mt-4 rounded-xl border border-[#eadfd4] bg-[#fdfaf5] p-4">
        <div className="flex items-center justify-between">
          <span className="text-[10px] font-bold text-[#4c382d]">验证结果</span>
          <Tag color={result.passed ? 'success' : 'error'} className="!m-0">
            {result.passed ? '5 成功 / 15 失败' : '未通过'}
          </Tag>
        </div>
        <div className="mt-3 grid grid-cols-3 gap-2">
          <Statistic title="成功订单" value={result.race?.success_count ?? '—'} valueStyle={{ fontSize: 18, color: '#2f855a', fontWeight: 800 }} />
          <Statistic title="失败请求" value={result.race?.failure_count ?? '—'} valueStyle={{ fontSize: 18, color: '#b42318', fontWeight: 800 }} />
          <Statistic title="最终库存" value={result.race?.final_stock ?? '—'} valueStyle={{ fontSize: 18, fontWeight: 800 }} />
        </div>
        {result.validation && <ValidationList validation={result.validation} />}
      </div>
    );
  }
  if (code === 'C') {
    const result = raw as unknown as ExperimentC;
    return (
      <div className="mt-4 rounded-xl border border-[#eadfd4] bg-[#fdfaf5] p-4">
        <div className="flex items-center justify-between">
          <span className="text-[10px] font-bold text-[#4c382d]">五策略对比</span>
          <Tag color={result.passed ? 'success' : 'error'} className="!m-0">
            {result.passed ? '安全策略一致' : '未通过'}
          </Tag>
        </div>
        <div className="mt-3 overflow-x-auto">
          <table className="w-full min-w-[420px] text-left text-[9px]">
            <thead>
              <tr className="border-b border-[#e9ddd1] text-[#9d897a]">
                <th className="py-1.5 font-medium">策略</th>
                <th className="py-1.5 font-medium">成功</th>
                <th className="py-1.5 font-medium">失败</th>
                <th className="py-1.5 font-medium">最终库存</th>
                <th className="py-1.5 font-medium">一致性</th>
              </tr>
            </thead>
            <tbody>
              {(result.comparisons ?? []).map((row) => (
                <tr key={row.strategy} className="border-b border-[#f2e9df] last:border-0">
                  <td className="py-1.5 font-semibold text-[#4a372c]">{strategyNames[row.strategy] || row.strategy}</td>
                  <td className="py-1.5 text-[#2f855a]">{row.success_count}</td>
                  <td className="py-1.5 text-[#b42318]">{row.failure_count}</td>
                  <td className="py-1.5 font-mono">{row.final_stock}</td>
                  <td className="py-1.5">
                    {row.consistency_ok ? <Tag color="success" className="!m-0 !text-[8px]">OK</Tag> : <Tag color="error" className="!m-0 !text-[8px]">超卖</Tag>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    );
  }
  const result = raw as unknown as ExperimentD;
  return (
    <div className="mt-4 rounded-xl border border-[#eadfd4] bg-[#fdfaf5] p-4">
      <div className="flex items-center justify-between">
        <span className="text-[10px] font-bold text-[#4c382d]">幂等验证</span>
        <Tag color={result.passed ? 'success' : 'error'} className="!m-0">
          {result.passed ? '通过' : '未通过'}
        </Tag>
      </div>
      <div className="mt-3 grid grid-cols-3 gap-2">
        <Statistic title="创建订单" value={result.orders_created ?? '—'} valueStyle={{ fontSize: 18, fontWeight: 800 }} />
        <Statistic title="库存扣减" value={result.stock_decrement ?? '—'} valueStyle={{ fontSize: 18, color: '#c62828', fontWeight: 800 }} />
        <Statistic title="幂等回放" value={result.replay_count ?? '—'} valueStyle={{ fontSize: 18, color: '#2f855a', fontWeight: 800 }} />
      </div>
      <div className="mono mt-2 truncate rounded-md bg-white px-2 py-1 text-[8px] text-[#9d897a]">
        key: {result.idempotency_key}
      </div>
      {result.validation && <ValidationList validation={result.validation} />}
    </div>
  );
}
