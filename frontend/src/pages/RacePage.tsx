import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Alert,
  App,
  Badge,
  Button,
  Empty,
  InputNumber,
  Progress,
  Segmented,
  Select,
  Skeleton,
  Space,
  Table,
  Tag,
  Tooltip,
} from 'antd';
import {
  ApiOutlined,
  CheckCircleFilled,
  CloseCircleFilled,
  DatabaseOutlined,
  ExperimentOutlined,
  FireOutlined,
  HistoryOutlined,
  LockOutlined,
  PlayCircleOutlined,
  ReloadOutlined,
  SafetyCertificateOutlined,
  TeamOutlined,
  ThunderboltOutlined,
  WarningOutlined,
} from '@ant-design/icons';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip as ChartTooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useSearchParams } from 'react-router-dom';
import { api, errorText } from '../lib/api';
import { BOT_PRESETS } from '../lib/constants';
import {
  modeLabels,
  number,
  shortTime,
  strategyLabels,
  yen,
} from '../lib/format';
import type {
  Product,
  RaceAttempt,
  RaceHistory,
  RaceMeta,
  RaceMode,
  RaceRun,
  RaceStrategy,
} from '../lib/types';
import { useLive } from '../context/LiveContext';

interface RaceConfig {
  productId: number | null;
  skuId: number | null;
  initialStock: number;
  botCount: number;
  quantity: number;
  strategy: RaceStrategy;
  mode: RaceMode;
}

const defaultMeta: RaceMeta = {
  strategies: [
    { id: 'none', name: '无锁（危险演示）', safe: false, description: '读取后直接覆盖库存，用于暴露丢失更新与超卖。' },
    { id: 'atomic', name: '原子条件扣减', safe: true, description: '条件 UPDATE 同时检查并扣减库存。' },
    { id: 'optimistic', name: '乐观锁 CAS', safe: true, description: '版本号比较后更新，冲突重试。' },
    { id: 'pessimistic', name: '悲观锁 + 事务', safe: true, description: '先获取 SKU 锁再完成读取、扣减、建单。' },
    { id: 'queue', name: '并发请求队列', safe: true, description: 'FIFO 工作协程依次处理请求。' },
  ],
  modes: [
    { id: 'sequential', name: '单线程顺序购买', description: '顺序执行作为基线。' },
    { id: 'concurrent', name: '并发机器人竞争', description: '同时启动所有机器人。' },
    { id: 'multi_user', name: '多用户并发', description: '轮换不同模拟用户。' },
  ],
};

export default function RacePage() {
  const { message } = App.useApp();
  const { raceAttempts } = useLive();
  const [searchParams] = useSearchParams();
  const resultRef = useRef<HTMLDivElement>(null);
  const [products, setProducts] = useState<Product[]>([]);
  const [meta, setMeta] = useState<RaceMeta>(defaultMeta);
  const [history, setHistory] = useState<RaceRun[]>([]);
  const [loading, setLoading] = useState(true);
  const [running, setRunning] = useState(false);
  const [comparing, setComparing] = useState(false);
  const [compareProgress, setCompareProgress] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<RaceRun | null>(null);
  const [comparisons, setComparisons] = useState<RaceRun[]>([]);
  const [attemptFilter, setAttemptFilter] = useState<'all' | 'success' | 'failed'>('all');
  const [config, setConfig] = useState<RaceConfig>({
    productId: null,
    skuId: null,
    initialStock: 5,
    botCount: 20,
    quantity: 1,
    strategy: 'atomic',
    mode: 'concurrent',
  });

  const loadHistory = async () => {
    try {
      const response = await api.get<RaceHistory>('/race/runs?limit=12');
      setHistory(response.items);
    } catch {
      // History is non-critical; the main error area handles the experiment.
    }
  };

  useEffect(() => {
    let active = true;
    Promise.all([
      api.get<{ items: Product[] }>('/products?limit=100'),
      api.get<RaceMeta>('/race/strategies'),
    ])
      .then(([productResponse, metaResponse]) => {
        if (!active) return;
        setProducts(productResponse.items);
        setMeta(metaResponse);
        const queryProduct = Number(searchParams.get('product'));
        const preferred =
          productResponse.items.find((product) => product.id === queryProduct) ??
          productResponse.items.find((product) => product.code === 'HOBBY-LILY-17') ??
          productResponse.items[0];
        const sku =
          preferred?.skus.find((item) => item.is_active) ?? preferred?.skus[0] ?? null;
        setConfig((current) => ({
          ...current,
          productId: preferred?.id ?? null,
          skuId: sku?.id ?? null,
        }));
      })
      .catch((err) => setError(errorText(err)))
      .finally(() => active && setLoading(false));
    void loadHistory();
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const selectedProduct = products.find((product) => product.id === config.productId) ?? null;
  const activeSkus = selectedProduct?.skus.filter((sku) => sku.is_active) ?? [];
  const selectedSku = activeSkus.find((sku) => sku.id === config.skuId) ?? null;
  const currentStrategy = meta.strategies.find((strategy) => strategy.id === config.strategy);

  const recentLiveAttempts = useMemo(
    () =>
      raceAttempts
        .filter((attempt) => attempt.category === 'race' || attempt.event_type === 'race.attempt')
        .slice(0, 8),
    [raceAttempts],
  );

  const filteredAttempts = useMemo(() => {
    const attempts = result?.attempts ?? [];
    if (attemptFilter === 'all') return attempts;
    return attempts.filter((attempt) => attempt.status === attemptFilter);
  }, [result, attemptFilter]);

  const comparisonChart = useMemo(
    () =>
      comparisons.map((run) => ({
        name: strategyLabels[run.strategy] ?? run.strategy,
        success: run.success_count,
        failed: run.failure_count,
        finalStock: run.final_stock,
        strategy: run.strategy,
      })),
    [comparisons],
  );

  const changeProduct = (productId: number) => {
    const product = products.find((item) => item.id === productId);
    const sku = product?.skus.find((item) => item.is_active);
    setConfig((current) => ({
      ...current,
      productId,
      skuId: sku?.id ?? null,
      initialStock: Math.min(5, Math.max(1, sku?.stock ?? 5)),
    }));
  };

  const runRace = async () => {
    if (!config.skuId) {
      message.warning('请先选择目标 SKU');
      return;
    }
    setRunning(true);
    setError(null);
    setResult(null);
    setAttemptFilter('all');
    try {
      const response = await api.post<RaceRun>('/race/runs', {
        sku_id: config.skuId,
        initial_stock: config.initialStock,
        bot_count: config.botCount,
        quantity_per_bot: config.quantity,
        strategy: config.strategy,
        mode: config.mode,
      });
      setResult(response);
      message.success(`并发实验完成：成功 ${response.success_count} / ${response.bot_count}`);
      await loadHistory();
      setTimeout(() => resultRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 100);
    } catch (err) {
      setError(errorText(err));
      message.error(errorText(err));
    } finally {
      setRunning(false);
    }
  };

  const compareAll = async () => {
    if (!config.skuId) {
      message.warning('请先选择目标 SKU');
      return;
    }
    setComparing(true);
    setError(null);
    setComparisons([]);
    setCompareProgress(0);
    const collected: RaceRun[] = [];
    try {
      const strategies: RaceStrategy[] = ['atomic', 'optimistic', 'pessimistic', 'queue', 'none'];
      for (let index = 0; index < strategies.length; index += 1) {
        const strategy = strategies[index];
        const response = await api.post<RaceRun>('/race/runs', {
          sku_id: config.skuId,
          initial_stock: config.initialStock,
          bot_count: config.botCount,
          quantity_per_bot: config.quantity,
          strategy,
          mode: 'concurrent',
        });
        collected.push(response);
        setComparisons([...collected]);
        setCompareProgress(Math.round(((index + 1) / strategies.length) * 100));
      }
      setResult(collected.find((run) => run.strategy === 'atomic') ?? collected[0] ?? null);
      await loadHistory();
      message.success('五种库存策略对比完成');
    } catch (err) {
      setError(errorText(err));
      message.error(errorText(err));
    } finally {
      setComparing(false);
    }
  };

  const viewHistoryRun = async (runId: number) => {
    try {
      const response = await api.get<RaceRun>(`/race/runs/${runId}`);
      setResult(response);
      setAttemptFilter('all');
      setTimeout(() => resultRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 50);
    } catch (error) {
      message.error(errorText(error));
    }
  };

  if (loading) {
    return (
      <div className="container-page py-8">
        <Skeleton active paragraph={{ rows: 14 }} />
      </div>
    );
  }

  return (
    <div className="container-page py-7">
      <section className="race-panel rounded-[28px] p-6 sm:p-8">
        <div className="relative z-10 grid gap-8 lg:grid-cols-[1.5fr_1fr] lg:items-center">
          <div>
            <div className="mb-4 inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/[0.04] px-3 py-1.5 font-mono text-[9px] tracking-[0.18em] text-[#ffc4ad]">
              <span className="live-dot" />
              RACE ARENA / INVENTORY CONSISTENCY LAB
            </div>
            <h1 className="font-serif text-[34px] font-bold leading-[1.12] tracking-tight text-[#fff9f4] sm:text-[48px]">
              在庫を、奪い合う。
              <br />
              <span className="text-[#ff9c78]">整合性を、観測する。</span>
            </h1>
            <p className="mt-4 max-w-xl text-xs leading-6 text-white/52">
              让多个模拟机器人同时争夺同一个 SKU。比较无锁、原子扣减、乐观锁、
              悲观锁和请求队列下的成功率、失败原因和最终库存。所有订单均在本地 SQLite 中真实创建。
            </p>
            <div className="mt-6 flex flex-wrap gap-2">
              {['原子 UPDATE', '数据库事务', 'CAS 重试', 'SKU 锁', '幂等键', 'FIFO 队列'].map((label) => (
                <span
                  key={label}
                  className="rounded-full border border-white/12 bg-white/[0.04] px-3 py-1 text-[10px] text-white/60"
                >
                  {label}
                </span>
              ))}
            </div>
          </div>
          <div className="relative">
            <div className="rounded-2xl border border-white/10 bg-white/[0.035] p-4 font-mono text-[10px] leading-6 text-white/55">
              <div className="mb-3 flex items-center justify-between border-b border-white/10 pb-2 text-[9px] tracking-widest text-white/30">
                <span>LIVE CONSISTENCY WATCH</span>
                <span className="text-[#70e3a4]">● READY</span>
              </div>
              <div><span className="text-[#ff9c78]">BEGIN</span> transaction;</div>
              <div className="pl-4">UPDATE skus</div>
              <div className="pl-8 text-[#c8e6ff]">SET stock = stock - :qty</div>
              <div className="pl-8">WHERE id = :sku AND stock &gt;= :qty;</div>
              <div className="pl-4">INSERT INTO orders ...;</div>
              <div><span className="text-[#ff9c78]">COMMIT</span>;</div>
              <div className="mt-3 border-t border-white/10 pt-2 text-[9px] text-white/28">
                invariant: stock ≥ 0 / sold + remaining = initial
              </div>
            </div>
            <div className="absolute -bottom-4 -right-3 hidden rounded-xl border border-[#ffb39a]/30 bg-[#2d1812] px-3 py-2 text-[9px] text-[#ffc8b5] shadow-lg sm:block">
              <WarningOutlined className="mr-1" /> 无锁模式用于失败演示
            </div>
          </div>
        </div>
      </section>

      {error && (
        <Alert
          type="error"
          showIcon
          className="mt-4"
          message="并发实验失败"
          description={error}
          closable
          onClose={() => setError(null)}
        />
      )}

      <div className="mt-5 grid gap-5 xl:grid-cols-[390px_1fr]">
        <section className="card-surface h-fit p-5">
          <div className="flex items-center justify-between">
            <div>
              <div className="section-eyebrow">EXPERIMENT SETUP</div>
              <h2 className="mt-1 font-serif text-xl font-bold text-[#35251d]">实验参数</h2>
            </div>
            <ExperimentOutlined className="text-xl text-brand-red" />
          </div>
          <p className="mt-2 text-[10px] leading-5 text-[#9b8878]">
            开始实验时会将所选 SKU 库存重置为指定初始值，并创建真实的本地订单记录。
          </p>

          <div className="mt-4 space-y-4">
            <div>
              <label className="mb-1.5 block text-[10px] font-bold text-[#725e50]">目标商品</label>
              <Select
                value={config.productId ?? undefined}
                onChange={changeProduct}
                className="w-full"
                showSearch
                optionFilterProp="label"
                disabled={running || comparing}
                options={products.map((product) => ({
                  value: product.id,
                  label: `#${product.id} ${product.name_ja}`,
                }))}
              />
            </div>
            <div>
              <label className="mb-1.5 block text-[10px] font-bold text-[#725e50]">目标 SKU</label>
              <Select
                value={config.skuId ?? undefined}
                onChange={(value) => setConfig((current) => ({ ...current, skuId: value }))}
                className="w-full"
                disabled={running || comparing}
                options={activeSkus.map((sku) => ({
                  value: sku.id,
                  label: `${sku.spec_ja} / ${sku.sku_code} · 库存 ${sku.stock}`,
                }))}
              />
              {selectedSku && (
                <div className="mt-1.5 flex justify-between text-[9px] text-[#9a8676]">
                  <span>当前库存 {selectedSku.stock} 件</span>
                  <span>{yen(selectedSku.price)}</span>
                </div>
              )}
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1.5 block text-[10px] font-bold text-[#725e50]">初始库存</label>
                <InputNumber
                  min={0}
                  max={500}
                  value={config.initialStock}
                  onChange={(value) =>
                    setConfig((current) => ({ ...current, initialStock: Number(value) || 0 }))
                  }
                  className="!w-full"
                  disabled={running || comparing}
                />
              </div>
              <div>
                <label className="mb-1.5 block text-[10px] font-bold text-[#725e50]">每人购买</label>
                <InputNumber
                  min={1}
                  max={10}
                  value={config.quantity}
                  onChange={(value) =>
                    setConfig((current) => ({ ...current, quantity: Number(value) || 1 }))
                  }
                  className="!w-full"
                  disabled={running || comparing}
                />
              </div>
            </div>

            <div>
              <div className="mb-1.5 flex items-center justify-between">
                <label className="text-[10px] font-bold text-[#725e50]">机器人数量</label>
                <span className="text-[9px] text-[#a18c7c]">最多 100</span>
              </div>
              <InputNumber
                min={1}
                max={100}
                value={config.botCount}
                onChange={(value) =>
                  setConfig((current) => ({ ...current, botCount: Number(value) || 1 }))
                }
                className="!w-full"
                disabled={running || comparing}
              />
              <div className="mt-2 flex gap-2">
                {BOT_PRESETS.map((preset) => (
                  <Button
                    key={preset}
                    size="small"
                    type={config.botCount === preset ? 'primary' : 'default'}
                    onClick={() => setConfig((current) => ({ ...current, botCount: preset }))}
                    disabled={running || comparing}
                    className="flex-1"
                  >
                    {preset} bots
                  </Button>
                ))}
              </div>
            </div>

            <div>
              <label className="mb-1.5 block text-[10px] font-bold text-[#725e50]">执行模式</label>
              <Segmented
                block
                value={config.mode}
                onChange={(value) =>
                  setConfig((current) => ({ ...current, mode: value as RaceMode }))
                }
                disabled={running || comparing}
                options={meta.modes.map((mode) => ({ label: mode.name.split(' ')[0], value: mode.id }))}
              />
              <div className="mt-1.5 text-[9px] leading-4 text-[#a08c7d]">
                {meta.modes.find((mode) => mode.id === config.mode)?.description}
              </div>
            </div>

            <div>
              <label className="mb-2 block text-[10px] font-bold text-[#725e50]">库存锁策略</label>
              <div className="space-y-2">
                {meta.strategies.map((strategy) => (
                  <button
                    key={strategy.id}
                    type="button"
                    disabled={running || comparing}
                    onClick={() => setConfig((current) => ({ ...current, strategy: strategy.id }))}
                    className={`w-full rounded-xl border p-3 text-left transition ${
                      config.strategy === strategy.id
                        ? 'border-brand-red bg-[#fff6f3] shadow-[0_0_0_3px_rgba(198, 40, 40,0.06)]'
                        : 'border-[#eaddd2] bg-white hover:border-[#d8bcae]'
                    } disabled:cursor-not-allowed`}
                  >
                    <div className="flex items-center gap-2">
                      <span className="text-[11px] font-bold text-[#453229]">{strategy.name}</span>
                      <Tag
                        bordered={false}
                        color={strategy.safe ? 'green' : 'red'}
                        className="!m-0 !ml-auto !text-[8px]"
                      >
                        {strategy.safe ? 'SAFE' : 'UNSAFE'}
                      </Tag>
                    </div>
                    <div className="mt-1 text-[9px] leading-4 text-[#9c8878]">
                      {strategy.description}
                    </div>
                  </button>
                ))}
              </div>
            </div>

            {config.strategy === 'none' && (
              <Alert
                type="warning"
                showIcon
                message="无锁模式会故意制造丢失更新"
                description="它不用于商城结算，只用于观察超卖与库存不一致。"
                className="!text-[10px]"
              />
            )}

            <div className="flex gap-2">
              <Button
                type="primary"
                size="large"
                block
                icon={<PlayCircleOutlined />}
                loading={running}
                disabled={comparing}
                onClick={() => void runRace()}
              >
                竞争を開始する
              </Button>
              <Tooltip title="依次运行原子/乐观/悲观/队列/无锁，并重置库存">
                <Button
                  size="large"
                  icon={<ReloadOutlined />}
                  loading={comparing}
                  disabled={running}
                  onClick={() => void compareAll()}
                >
                  全部对比
                </Button>
              </Tooltip>
            </div>
            {comparing && (
              <div className="rounded-xl border border-[#ead9ca] bg-[#fbf7f0] p-3">
                <div className="mb-1.5 flex justify-between text-[10px] text-[#846f60]">
                  <span>五种策略对比中…</span>
                  <span>{compareProgress}%</span>
                </div>
                <Progress percent={compareProgress} showInfo={false} size="small" strokeColor="#c62828" />
              </div>
            )}
          </div>
        </section>

        <div className="space-y-5">
          {running && (
            <section className="card-surface overflow-hidden p-5">
              <div className="flex items-center gap-3">
                <span className="flex h-10 w-10 items-center justify-center rounded-full bg-[#fff0ed] text-brand-red">
                  <span className="h-3 w-3 animate-ping rounded-full bg-brand-red" />
                </span>
                <div className="flex-1">
                  <div className="text-sm font-bold text-[#3d2b22]">并发请求处理中…</div>
                  <div className="mt-0.5 text-[10px] text-[#9a8677]">
                    {config.botCount} 个机器人正在争夺 {config.initialStock} 件库存
                  </div>
                </div>
                <Tag color="processing">
                  <ApiOutlined className="mr-1" />
                  LIVE
                </Tag>
              </div>
              <Progress
                percent={100}
                status="active"
                showInfo={false}
                strokeColor={{ from: '#c62828', to: '#ff916a' }}
                className="mt-4"
              />
              <div className="mt-3 space-y-1.5">
                {recentLiveAttempts.length === 0 && (
                  <div className="rounded-lg bg-[#faf5ee] px-3 py-2 text-[10px] text-[#9a8677]">
                    机器人正在读取库存并尝试条件扣减。实时事件会出现在这里。
                  </div>
                )}
                {recentLiveAttempts.map((attempt) => (
                  <div
                    key={String(attempt.id)}
                    className="flex items-center gap-2 rounded-lg border border-[#eee2d7] bg-white px-2.5 py-1.5 text-[10px]"
                  >
                    <span className="mono font-bold text-[#7f6b5c]">{attempt.bot_id}</span>
                    <Tag
                      color={attempt.status === 'success' ? 'success' : 'error'}
                      className="!m-0 !text-[8px]"
                    >
                      {attempt.status === 'success' ? '成功' : '失败'}
                    </Tag>
                    <span className="text-[#a18d7d]">
                      {attempt.order_no || attempt.failure_reason}
                    </span>
                    <span className="mono ml-auto text-[#b09e8f]">{attempt.latency_ms}ms</span>
                  </div>
                ))}
              </div>
            </section>
          )}

          <section ref={resultRef} className="scroll-mt-40">
            {result ? (
              <ResultPanel
                result={result}
                attemptFilter={attemptFilter}
                setAttemptFilter={setAttemptFilter}
                filteredAttempts={filteredAttempts}
              />
            ) : (
              <div className="card-surface flex flex-col items-center justify-center py-16">
                <div className="grid h-16 w-16 place-items-center rounded-2xl bg-[#fff0ed] text-2xl text-brand-red">
                  <ThunderboltOutlined />
                </div>
                <h2 className="mt-4 font-serif text-xl font-bold text-[#3a291f]">实验结果将在这里展开</h2>
                <p className="mt-2 max-w-md text-center text-[10px] leading-5 text-[#9d8979]">
                  配置机器人数量、初始库存和锁策略后开始实验。你会看到每个机器人的订单结果、
                  耗时、失败原因，以及库存一致性校验。
                </p>
                <div className="mt-5 flex flex-wrap justify-center gap-2">
                  {BOT_PRESETS.map((preset) => (
                    <Button
                      key={preset}
                      size="small"
                      type={config.botCount === preset ? 'primary' : 'default'}
                      onClick={() => setConfig((current) => ({ ...current, botCount: preset }))}
                    >
                      {preset} 机器人
                    </Button>
                  ))}
                  <Tag color="red" className="!m-0 !flex !items-center">
                    当前：{config.initialStock} 件库存
                  </Tag>
                </div>
              </div>
            )}
          </section>

          {comparisons.length > 0 && (
            <section className="card-surface p-5">
              <div className="flex flex-wrap items-end justify-between gap-3">
                <div>
                  <div className="section-eyebrow">STRATEGY COMPARISON</div>
                  <h2 className="mt-1 font-serif text-lg font-bold text-[#3a291f]">五策略横向对比</h2>
                </div>
                <div className="flex gap-2 text-[9px]">
                  <span className="inline-flex items-center gap-1"><span className="h-2 w-2 rounded-sm bg-[#3f8d68]" />成功</span>
                  <span className="inline-flex items-center gap-1"><span className="h-2 w-2 rounded-sm bg-[#c85544]" />失败</span>
                </div>
              </div>
              <div className="mt-4 h-[260px] w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={comparisonChart} margin={{ top: 10, right: 10, left: -18, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#eee3d9" vertical={false} />
                    <XAxis dataKey="name" tick={{ fontSize: 10, fill: '#8f7a6b' }} tickLine={false} axisLine={false} />
                    <YAxis tick={{ fontSize: 10, fill: '#a39182' }} tickLine={false} axisLine={false} />
                    <ChartTooltip
                      contentStyle={{ fontSize: 11, borderRadius: 10, border: '1px solid #eadcd0' }}
                    />
                    <Legend wrapperStyle={{ fontSize: 10 }} />
                    <Bar dataKey="success" name="成功订单" fill="#3f8d68" radius={[4, 4, 0, 0]} maxBarSize={32} />
                    <Bar dataKey="failed" name="失败订单" fill="#c85544" radius={[4, 4, 0, 0]} maxBarSize={32} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
              <div className="mt-3 overflow-x-auto">
                <table className="w-full min-w-[620px] text-left text-[10px]">
                  <thead>
                    <tr className="border-b border-[#eee1d6] text-[#9b8677]">
                      <th className="py-2 font-medium">策略</th>
                      <th className="py-2 font-medium">成功</th>
                      <th className="py-2 font-medium">失败</th>
                      <th className="py-2 font-medium">初始库存</th>
                      <th className="py-2 font-medium">最终库存</th>
                      <th className="py-2 font-medium">超卖</th>
                      <th className="py-2 font-medium">一致性</th>
                      <th className="py-2 font-medium">耗时</th>
                    </tr>
                  </thead>
                  <tbody>
                    {comparisons.map((run) => (
                      <tr key={run.id} className="border-b border-[#f5ede5] last:border-0">
                        <td className="py-2 font-semibold text-[#4a372b]">
                          {strategyLabels[run.strategy] || run.strategy}
                        </td>
                        <td className="py-2 text-[#317a56]">{run.success_count}</td>
                        <td className="py-2 text-[#b14c3b]">{run.failure_count}</td>
                        <td className="py-2">{run.initial_stock}</td>
                        <td className="py-2 font-mono font-bold">{run.final_stock}</td>
                        <td className="py-2">
                          {run.oversold ? <Tag color="red" className="!m-0 !text-[8px]">YES</Tag> : <Tag color="green" className="!m-0 !text-[8px]">NO</Tag>}
                        </td>
                        <td className="py-2">
                          {run.consistency_ok ? <Tag color="green" className="!m-0 !text-[8px]">OK</Tag> : <Tag color="red" className="!m-0 !text-[8px]">FAILED</Tag>}
                        </td>
                        <td className="py-2 font-mono text-[#947f70]">{run.duration_ms}ms</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          )}
        </div>
      </div>

      <section className="mt-8">
        <div className="mb-4">
          <div className="section-eyebrow">CORE MECHANISMS</div>
          <h2 className="section-title mt-1">并发抢购的七个关键点</h2>
        </div>
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
          {[
            {
              icon: <DatabaseOutlined />,
              title: '1. 原子库存扣减',
              en: 'ATOMIC DECREMENT',
              text: '检查库存与扣减在同一条条件 UPDATE 中完成，避免 check-then-act 的窗口。',
            },
            {
              icon: <SafetyCertificateOutlined />,
              title: '2. 数据库事务',
              en: 'TRANSACTION',
              text: '扣减库存、写库存历史与创建订单处于同一事务，任何一步失败全部回滚。',
            },
            {
              icon: <ReloadOutlined />,
              title: '3. 乐观锁',
              en: 'OPTIMISTIC CAS',
              text: '使用 version 列比较并交换；冲突时重试，适合读多写少的场景。',
            },
            {
              icon: <LockOutlined />,
              title: '4. 悲观锁',
              en: 'PESSIMISTIC LOCK',
              text: '先获取 SKU 互斥权再处理请求。SQLite 用进程内锁模拟行锁，PostgreSQL 可用 FOR UPDATE。',
            },
            {
              icon: <ApiOutlined />,
              title: '5. 请求幂等性',
              en: 'IDEMPOTENCY KEY',
              text: '同一个幂等键落库唯一索引，重复请求返回原订单，而不是再扣一次库存。',
            },
            {
              icon: <TeamOutlined />,
              title: '6. 重复订单防护',
              en: 'DUPLICATE GUARD',
              text: '订单表对幂等键施加唯一约束；并发 INSERT 只有一个能成功，其他回滚并读取原订单。',
            },
            {
              icon: <ThunderboltOutlined />,
              title: '7. 并发请求队列',
              en: 'FIFO QUEUE',
              text: '单一工作协程按顺序处理 SKU 请求，让吞吐量让位于可预测的冲突控制。',
            },
          ].map((item) => (
            <div key={item.title} className="card-surface p-4">
              <div className="flex items-center gap-2 text-brand-red">
                {item.icon}
                <span className="mono text-[8px] font-bold tracking-[0.12em] text-[#b19d8d]">{item.en}</span>
              </div>
              <h3 className="mt-3 text-xs font-bold text-[#3c2a21]">{item.title}</h3>
              <p className="mt-1.5 text-[10px] leading-5 text-[#948071]">{item.text}</p>
            </div>
          ))}
        </div>
        <div className="simulation-note mt-4 p-4">
          <WarningOutlined className="mr-2 text-brand-red" />
          本实验的并发由 Python asyncio 协程模拟“多个机器人”。SQLite 使用 WAL 与写锁，
          悲观锁策略以 SKU 级进程内互斥模拟数据库行锁；对外提供的 HTTP 购买事务则使用条件 UPDATE。
          该差异已在 README 与技术说明中注明，不影响学习事务、幂等与库存一致性的核心原理。
        </div>
      </section>

      <section className="mt-8">
        <div className="mb-4 flex items-end justify-between">
          <div>
            <div className="section-eyebrow">RECENT RUNS</div>
            <h2 className="section-title mt-1">最近实验记录</h2>
          </div>
          <Button size="small" icon={<ReloadOutlined />} onClick={() => void loadHistory()}>
            更新
          </Button>
        </div>
        {history.length === 0 ? (
          <div className="card-surface py-14">
            <Empty description="还没有并发实验记录" />
          </div>
        ) : (
          <div className="card-surface overflow-hidden">
            <Table<RaceRun>
              rowKey="id"
              size="small"
              dataSource={history}
              pagination={false}
              scroll={{ x: 850 }}
              className="data-table"
              columns={[
                {
                  title: 'Run / 策略',
                  dataIndex: 'run_no',
                  width: 260,
                  render: (_: string, run: RaceRun) => (
                    <div>
                      <div className="mono text-[10px] font-semibold text-[#4b382d]">{run.run_no}</div>
                      <div className="mt-0.5 flex gap-1">
                        <Tag bordered={false} className="!m-0 !text-[8px]">
                          {strategyLabels[run.strategy] || run.strategy}
                        </Tag>
                        <Tag bordered={false} className="!m-0 !text-[8px]">
                          {modeLabels[run.mode] || run.mode}
                        </Tag>
                      </div>
                    </div>
                  ),
                },
                {
                  title: '成功 / 失败',
                  width: 120,
                  render: (_: unknown, run: RaceRun) => (
                    <span className="font-mono text-[10px]">
                      <span className="text-[#2f855a]">{run.success_count}</span>
                      <span className="text-[#b3a193]"> / </span>
                      <span className="text-[#b42318]">{run.failure_count}</span>
                    </span>
                  ),
                },
                {
                  title: '库存',
                  width: 100,
                  render: (_: unknown, run: RaceRun) => (
                    <span className="mono text-[10px]">{run.initial_stock} → {run.final_stock}</span>
                  ),
                },
                {
                  title: '一致性',
                  width: 100,
                  render: (_: unknown, run: RaceRun) =>
                    run.consistency_ok ? (
                      <Tag color="success" className="!m-0 !text-[8px]">OK</Tag>
                    ) : (
                      <Tag color="error" className="!m-0 !text-[8px]">超卖</Tag>
                    ),
                },
                {
                  title: '耗时',
                  dataIndex: 'duration_ms',
                  width: 85,
                  render: (value: number) => <span className="mono text-[10px]">{value}ms</span>,
                },
                {
                  title: '',
                  width: 70,
                  render: (_: unknown, run: RaceRun) => (
                    <Button size="small" type="link" onClick={() => void viewHistoryRun(run.id)}>
                      查看
                    </Button>
                  ),
                },
              ]}
            />
          </div>
        )}
      </section>
    </div>
  );
}

interface ResultPanelProps {
  result: RaceRun;
  attemptFilter: 'all' | 'success' | 'failed';
  setAttemptFilter: (value: 'all' | 'success' | 'failed') => void;
  filteredAttempts: RaceAttempt[];
}

function ResultPanel({
  result,
  attemptFilter,
  setAttemptFilter,
  filteredAttempts,
}: ResultPanelProps) {
  const [showAll, setShowAll] = useState(false);
  const attempts = showAll ? filteredAttempts : filteredAttempts.slice(0, 10);
  return (
    <section className="card-surface overflow-hidden">
      <div className="border-b border-[#f0e5da] bg-[linear-gradient(135deg,#fffaf5,#fff3ec)] p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="section-eyebrow">RACE RESULT</div>
            <h2 className="mt-1 font-serif text-xl font-bold text-[#38251d]">
              {strategyLabels[result.strategy] || result.strategy}
              <span className="ml-2 font-sans text-[10px] font-normal text-[#9c8878]">
                {modeLabels[result.mode] || result.mode}
              </span>
            </h2>
            <div className="mono mt-1 text-[9px] text-[#a28e7f]">
              {result.run_no} · {result.attempts?.length ?? 0} bots
            </div>
          </div>
          <div className="flex items-center gap-2">
            {result.oversold ? (
              <Tag color="error" icon={<WarningOutlined />}>
                超卖 / 库存不一致
              </Tag>
            ) : (
              <Tag color="success" icon={<CheckCircleFilled />}>
                库存一致
              </Tag>
            )}
            <span className="font-mono text-[10px] text-[#987f6f]">{result.duration_ms}ms</span>
          </div>
        </div>

        <div className="mt-5 grid grid-cols-2 gap-2 sm:grid-cols-4">
          {[
            { label: '初始库存', value: result.initial_stock, color: 'text-[#4c382d]' },
            { label: '成功订单', value: result.success_count, color: 'text-[#2f855a]' },
            { label: '失败请求', value: result.failure_count, color: 'text-[#b42318]' },
            { label: '最终库存', value: result.final_stock, color: 'text-brand-red' },
          ].map((item) => (
            <div key={item.label} className="rounded-xl border border-[#eee0d4] bg-white/70 p-3">
              <div className="text-[9px] text-[#a18d7d]">{item.label}</div>
              <div className={`mt-1 font-mono text-3xl font-black ${item.color}`}>{item.value}</div>
            </div>
          ))}
        </div>

        <div className="mt-4">
          <div className="mb-1.5 flex items-center justify-between text-[9px] text-[#9a8677]">
            <span>库存去向</span>
            <span>
              初始 {result.initial_stock} · 售出 {result.sold_quantity} · 剩余 {result.final_stock}
            </span>
          </div>
          <div className="flex h-3 overflow-hidden rounded-full bg-[#f4e9df]">
            <div
              className="bg-[#c62828] transition-all"
              style={{
                width: `${Math.min(100, (result.sold_quantity / Math.max(result.initial_stock, 1)) * 100)}%`,
              }}
            />
            <div
              className="bg-[#d7bcae] transition-all"
              style={{
                width: `${Math.min(100, (result.final_stock / Math.max(result.initial_stock, 1)) * 100)}%`,
              }}
            />
          </div>
          <div className="mt-2 flex flex-wrap gap-3 text-[9px] text-[#9f8b7c]">
            <span className="inline-flex items-center gap-1"><span className="h-2 w-2 rounded-full bg-[#c62828]" />售出 {result.sold_quantity}</span>
            <span className="inline-flex items-center gap-1"><span className="h-2 w-2 rounded-full bg-[#d7bcae]" />实际剩余 {result.final_stock}</span>
            <span className="ml-auto">
              {result.consistency_ok
                ? '一致性通过：售出 + 剩余 = 初始库存'
                : '一致性失败：成功请求售出的数量超过或偏离了初始库存'}
            </span>
          </div>
        </div>

        {result.oversold && (
          <Alert
            type="error"
            showIcon
            className="mt-4 !text-[10px]"
            message="检测到超卖"
            description={`成功售出 ${result.sold_quantity} 件，但初始只有 ${result.initial_stock} 件。无锁演示中的读取-等待-写回丢失了并发更新。`}
          />
        )}
      </div>

      <div className="p-5">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="text-xs font-bold text-[#3d2a21]">机器人请求明细</div>
            <div className="mt-0.5 text-[9px] text-[#a08c7d]">
              每个机器人的结果、订单编号、延迟和失败原因
            </div>
          </div>
          <Segmented
            size="small"
            value={attemptFilter}
            onChange={(value) => setAttemptFilter(value as 'all' | 'success' | 'failed')}
            options={[
              { label: `全部 ${result.attempts?.length ?? 0}`, value: 'all' },
              { label: `成功 ${result.success_count}`, value: 'success' },
              { label: `失败 ${result.failure_count}`, value: 'failed' },
            ]}
          />
        </div>
        <Table<RaceAttempt>
          rowKey="bot_id"
          size="small"
          dataSource={attempts}
          pagination={false}
          scroll={{ x: 760 }}
          className="data-table"
          rowClassName={(attempt) => (attempt.status === 'failed' ? '!bg-[#fffafa]' : '')}
          columns={[
            {
              title: '机器人',
              dataIndex: 'bot_id',
              width: 90,
              render: (value: string, row) => (
                <div>
                  <div className="mono text-[10px] font-bold text-[#4a352a]">{value}</div>
                  <div className="mt-0.5 text-[8px] text-[#ad9b8c]">{row.user_name}</div>
                </div>
              ),
            },
            {
              title: '结果',
              dataIndex: 'status',
              width: 80,
              render: (value: string) =>
                value === 'success' ? (
                  <span className="text-[10px] font-bold text-[#2f855a]">
                    <CheckCircleFilled className="mr-1" />成功
                  </span>
                ) : (
                  <span className="text-[10px] font-bold text-[#b42318]">
                    <CloseCircleFilled className="mr-1" />失败
                  </span>
                ),
            },
            {
              title: '订单编号',
              dataIndex: 'order_no',
              width: 190,
              render: (value: string | null) => (
                <span className="mono text-[9px] text-[#765f4f]">{value || '—'}</span>
              ),
            },
            {
              title: '失败原因',
              dataIndex: 'failure_reason',
              render: (value: string | null) => (
                <span className="text-[9px] text-[#a35a4a]">{value || '—'}</span>
              ),
            },
            {
              title: '延迟',
              dataIndex: 'latency_ms',
              width: 85,
              render: (value: number, row) => (
                <Tooltip title={row.queue_wait_ms > 0 ? `其中队列等待 ${row.queue_wait_ms}ms` : undefined}>
                  <span className="mono text-[9px] text-[#8b7768]">{value}ms</span>
                </Tooltip>
              ),
            },
            {
              title: '订单时库存',
              dataIndex: 'resulting_stock',
              width: 100,
              render: (value: number | null) => (
                <span className="mono text-[9px] text-[#8b7768]">{value ?? '—'}</span>
              ),
            },
          ]}
        />
        {filteredAttempts.length > 10 && (
          <Button type="link" size="small" className="mt-2 !px-0" onClick={() => setShowAll((value) => !value)}>
            {showAll ? '收起' : `显示全部 ${filteredAttempts.length} 条`}
          </Button>
        )}
      </div>
    </section>
  );
}
