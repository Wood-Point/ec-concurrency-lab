import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Alert,
  App,
  Button,
  Card,
  Divider,
  Drawer,
  Empty,
  Form,
  Input,
  InputNumber,
  Progress,
  Select,
  Skeleton,
  Space,
  Switch,
  Table,
  Tag,
  Tooltip,
} from 'antd';
import {
  ClockCircleOutlined,
  DeleteOutlined,
  ExperimentOutlined,
  EyeOutlined,
  FireOutlined,
  HistoryOutlined,
  InboxOutlined,
  PlayCircleOutlined,
  PauseCircleOutlined,
  ReloadOutlined,
  RocketOutlined,
  ShopOutlined,
  SyncOutlined,
  ThunderboltOutlined,
} from '@ant-design/icons';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { api, errorText } from '../lib/api';
import {
  dateTime,
  monitorStatusLabels,
  number,
  shortTime,
  yen,
} from '../lib/format';
import type { Monitor, MonitorSample, Product } from '../lib/types';
import { useShop } from '../context/ShopContext';
import { useLive } from '../context/LiveContext';
import Sparkline from '../components/Sparkline';
import LiveEventFeed from '../components/LiveEventFeed';

interface MonitorFormValues {
  product_id: number;
  sku_id: number;
  target_quantity: number;
  stock_threshold: number;
  max_purchase_quantity: number;
  interval_seconds: number;
  max_checks: number | null;
  max_runtime_seconds: number | null;
  auto_start: boolean;
  name?: string;
}

const statusColors: Record<string, string> = {
  idle: 'default',
  running: 'processing',
  completed: 'success',
  stopped: 'warning',
  failed: 'error',
};

export default function LabPage() {
  const { currentUser } = useShop();
  const { events, status: liveStatus } = useLive();
  const { message, modal } = App.useApp();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const [form] = Form.useForm<MonitorFormValues>();
  const initialized = useRef(false);
  const [products, setProducts] = useState<Product[]>([]);
  const [monitors, setMonitors] = useState<Monitor[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [creating, setCreating] = useState(false);
  const [actingId, setActingId] = useState<number | null>(null);
  const [samplesMonitor, setSamplesMonitor] = useState<Monitor | null>(null);
  const [samples, setSamples] = useState<MonitorSample[]>([]);
  const [samplesLoading, setSamplesLoading] = useState(false);

  const watchedProductId = Form.useWatch('product_id', form) as number | undefined;
  const selectedProduct = products.find((product) => product.id === watchedProductId);

  const loadData = async (silent = false) => {
    if (silent) setRefreshing(true);
    else setLoading(true);
    try {
      const [productResponse, monitorResponse] = await Promise.all([
        api.get<{ items: Product[] }>('/products?limit=100&sort=stock_desc'),
        api.get<{ items: Monitor[] }>('/monitors'),
      ]);
      setProducts(productResponse.items);
      setMonitors(monitorResponse.items);
      if (!initialized.current && productResponse.items.length) {
        const queryProductId = Number(searchParams.get('product'));
        const defaultProduct =
          productResponse.items.find((product) => product.id === queryProductId) ??
          productResponse.items.find((product) => product.code === 'HOBBY-LILY-17') ??
          productResponse.items[0];
        const defaultSku =
          defaultProduct.skus.find((sku) => sku.is_active && sku.stock > 0) ??
          defaultProduct.skus.find((sku) => sku.is_active);
        form.setFieldsValue({
          product_id: defaultProduct.id,
          sku_id: defaultSku?.id,
          target_quantity: 1,
          stock_threshold: 1,
          max_purchase_quantity: 1,
          interval_seconds: 2,
          max_checks: 30,
          max_runtime_seconds: 120,
          auto_start: true,
        });
        initialized.current = true;
      }
    } catch (error) {
      message.error(errorText(error));
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    void loadData();
    const timer = setInterval(() => void loadData(true), 3000);
    return () => clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const refreshOne = async (id: number) => {
    try {
      const response = await api.get<{ items: Monitor[] }>('/monitors');
      setMonitors(response.items);
      return response.items.find((item) => item.id === id) ?? null;
    } catch {
      return null;
    }
  };

  const createMonitor = async (values: MonitorFormValues) => {
    setCreating(true);
    try {
      const response = await api.post<{ monitor: Monitor; start_error: string | null }>(
        '/monitors',
        {
          name: values.name?.trim() || undefined,
          product_id: values.product_id,
          sku_id: values.sku_id,
          target_quantity: values.target_quantity,
          stock_threshold: values.stock_threshold,
          max_purchase_quantity: values.max_purchase_quantity,
          interval_seconds: values.interval_seconds,
          max_checks: values.max_checks,
          max_runtime_seconds: values.max_runtime_seconds,
          auto_start: values.auto_start,
        },
      );
      if (response.start_error) {
        message.warning(`任务已创建，但启动失败：${response.start_error}`);
      } else {
        message.success(values.auto_start ? '监控已启动，正在读取库存…' : '监控任务已创建');
      }
      form.setFieldValue('name', undefined);
      await loadData(true);
    } catch (error) {
      message.error(errorText(error));
    } finally {
      setCreating(false);
    }
  };

  const startMonitor = async (monitor: Monitor) => {
    setActingId(monitor.id);
    try {
      await api.post(`/monitors/${monitor.id}/start`);
      message.success('监控任务已启动');
      await refreshOne(monitor.id);
    } catch (error) {
      message.error(errorText(error));
    } finally {
      setActingId(null);
    }
  };

  const stopMonitor = async (monitor: Monitor) => {
    setActingId(monitor.id);
    try {
      await api.post(`/monitors/${monitor.id}/stop`);
      message.success('监控任务已停止');
      await refreshOne(monitor.id);
    } catch (error) {
      message.error(errorText(error));
    } finally {
      setActingId(null);
    }
  };

  const deleteMonitor = (monitor: Monitor) => {
    modal.confirm({
      title: '删除监控任务？',
      content: `「${monitor.name}」及其采样记录会从本地数据库删除。已经创建的订单不会受影响。`,
      okText: '删除',
      okButtonProps: { danger: true },
      cancelText: '取消',
      onOk: async () => {
        try {
          await api.delete(`/monitors/${monitor.id}`);
          message.success('监控任务已删除');
          await loadData(true);
        } catch (error) {
          message.error(errorText(error));
          throw error;
        }
      },
    });
  };

  const restock = async (monitor: Monitor) => {
    setActingId(monitor.id);
    try {
      const response = await api.post<{ stock: { before_stock: number; after_stock: number } }>(
        `/monitors/${monitor.id}/restock`,
        { delta: 5 },
      );
      message.success(
        `模拟补货完成：库存 ${response.stock.before_stock} → ${response.stock.after_stock}`,
      );
      await loadData(true);
    } catch (error) {
      message.error(errorText(error));
    } finally {
      setActingId(null);
    }
  };

  const openSamples = async (monitor: Monitor) => {
    setSamplesMonitor(monitor);
    setSamples(monitor.recent_samples ?? []);
    setSamplesLoading(true);
    try {
      const response = await api.get<{ items: MonitorSample[] }>(
        `/monitors/${monitor.id}/samples?limit=100`,
      );
      setSamples(response.items);
    } catch (error) {
      message.error(errorText(error));
    } finally {
      setSamplesLoading(false);
    }
  };

  const stats = useMemo(() => {
    const running = monitors.filter((monitor) => monitor.status === 'running').length;
    const checks = monitors.reduce((sum, monitor) => sum + monitor.checks_count, 0);
    const purchases = monitors.reduce((sum, monitor) => sum + monitor.purchased_quantity, 0);
    const restocks = monitors.reduce((sum, monitor) => sum + monitor.restock_events, 0);
    return { running, checks, purchases, restocks };
  }, [monitors]);

  const relevantEvents = useMemo(
    () =>
      events.filter((event) =>
        ['monitor', 'bot', 'order', 'inventory', 'system'].includes(event.category),
      ),
    [events],
  );

  if (loading && !products.length) {
    return (
      <div className="container-page py-8">
        <Skeleton active paragraph={{ rows: 12 }} />
      </div>
    );
  }

  return (
    <div className="container-page py-7">
      <section className="relative overflow-hidden rounded-[26px] border border-[#43261c]/30 bg-[#21130f] p-6 text-white sm:p-8">
        <div className="absolute -right-12 -top-20 h-64 w-64 rounded-full border border-white/[0.08]" />
        <div className="absolute right-32 top-20 h-28 w-28 rounded-full border border-white/[0.06]" />
        <div className="relative z-10 grid gap-6 lg:grid-cols-[1.4fr_1fr] lg:items-center">
          <div>
            <div className="flex items-center gap-2 text-[10px] font-semibold tracking-[0.16em] text-[#ffc8b2]">
              <span className={`live-dot ${liveStatus === 'open' ? '' : liveStatus}`} />
              AUTOMATION CONSOLE / LOCAL ONLY
            </div>
            <h1 className="mt-3 font-serif text-3xl font-bold tracking-tight sm:text-[40px]">
              在庫監視・自動購入ラボ
            </h1>
            <p className="mt-3 max-w-2xl text-xs leading-6 text-white/55">
              给商品设置库存触发条件、目标数量和停止条件。后台按周期读取本地 SKU 库存，
              发现补货后使用安全原子结算创建模拟订单，并把每一次读取与决策写入实时事件日志。
            </p>
            <div className="mt-5 flex flex-wrap gap-2">
              <Tag color="rgba(255,255,255,0.12)" className="!border-white/15 !text-white/75">
                商品 ID · SKU 监控
              </Tag>
              <Tag color="rgba(255,255,255,0.12)" className="!border-white/15 !text-white/75">
                自动停止条件
              </Tag>
              <Tag color="rgba(255,255,255,0.12)" className="!border-white/15 !text-white/75">
                WebSocket 事件
              </Tag>
              <Tag color="rgba(255,255,255,0.12)" className="!border-white/15 !text-white/75">
                SQLite 事务
              </Tag>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-2">
            {[
              { label: '运行中监控', value: stats.running, icon: <EyeOutlined /> },
              { label: '累计轮询次数', value: stats.checks, icon: <SyncOutlined /> },
              { label: '补货事件', value: stats.restocks, icon: <InboxOutlined /> },
              { label: '自动购买件数', value: stats.purchases, icon: <RocketOutlined /> },
            ].map((item) => (
              <div key={item.label} className="rounded-2xl border border-white/10 bg-white/[0.045] p-3.5">
                <div className="flex items-center justify-between text-white/35">
                  <span className="text-[10px]">{item.label}</span>
                  {item.icon}
                </div>
                <div className="mt-3 font-mono text-2xl font-black">{number(item.value)}</div>
              </div>
            ))}
          </div>
        </div>
      </section>

      <div className="mt-5 grid gap-5 xl:grid-cols-[0.95fr_1.4fr]">
        <section className="card-surface h-fit p-5">
          <div className="flex items-start justify-between gap-3">
            <div>
              <div className="section-eyebrow">NEW MONITOR</div>
              <h2 className="mt-1 font-serif text-xl font-bold text-[#3a281f]">监控任务设置</h2>
              <p className="mt-1 text-[10px] leading-5 text-[#9a8778]">
                创建后立即运行。库存达到阈值且未达目标时，机器人会尝试自动购买。
              </p>
            </div>
            <ExperimentOutlined className="text-xl text-brand-red" />
          </div>

          <Divider className="!my-4" />
          <Form
            form={form}
            layout="vertical"
            requiredMark={false}
            onFinish={(values) => void createMonitor(values)}
            className="lab-form"
          >
            <Form.Item
              name="product_id"
              label="目标商品（按商品 ID 监控）"
              rules={[{ required: true, message: '请选择商品' }]}
            >
              <Select
                showSearch
                optionFilterProp="label"
                placeholder="选择要监控的商品"
                options={products.map((product) => ({
                  value: product.id,
                  label: `#${product.id} ${product.name_ja}（库存 ${product.stock}）`,
                }))}
                onChange={(value) => {
                  const product = products.find((item) => item.id === value);
                  const sku =
                    product?.skus.find((item) => item.is_active && item.stock > 0) ??
                    product?.skus.find((item) => item.is_active);
                  form.setFieldValue('sku_id', sku?.id);
                }}
              />
            </Form.Item>

            <Form.Item
              name="sku_id"
              label="监控 SKU / 规格"
              rules={[{ required: true, message: '请选择 SKU' }]}
            >
              <Select
                placeholder="选择具体规格"
                notFoundContent="该商品没有可用 SKU"
                options={(selectedProduct?.skus ?? [])
                  .filter((sku) => sku.is_active)
                  .map((sku) => ({
                    value: sku.id,
                    label: `${sku.spec_ja} / ${sku.sku_code} · ${yen(sku.price)} · 库存 ${sku.stock}`,
                  }))}
              />
            </Form.Item>

            <div className="grid grid-cols-2 gap-3">
              <Form.Item
                name="target_quantity"
                label="目标购买数量"
                rules={[{ required: true }]}
                tooltip="累计购买达到该数量后自动停止"
              >
                <InputNumber min={1} max={100} className="!w-full" />
              </Form.Item>
              <Form.Item
                name="stock_threshold"
                label="库存触发阈值"
                rules={[{ required: true }]}
                tooltip="当前库存 ≥ 阈值时触发自动购买"
              >
                <InputNumber min={0} max={100000} className="!w-full" />
              </Form.Item>
              <Form.Item
                name="max_purchase_quantity"
                label="单次最大购买量"
                rules={[{ required: true }]}
                tooltip="每次触发最多购买的件数，也会受剩余目标数量限制"
              >
                <InputNumber min={1} max={100} className="!w-full" />
              </Form.Item>
              <Form.Item
                name="interval_seconds"
                label="监控周期（秒）"
                rules={[{ required: true }]}
                tooltip="最小 0.5 秒，最大 60 秒。轮询越密，库存读取事件越多。"
              >
                <InputNumber min={0.5} max={60} step={0.5} className="!w-full" />
              </Form.Item>
              <Form.Item name="max_checks" label="最多检查次数" tooltip="留空表示不按次数停止">
                <InputNumber min={1} max={1000} className="!w-full" placeholder="不限" />
              </Form.Item>
              <Form.Item name="max_runtime_seconds" label="最长运行时间（秒）" tooltip="留空表示不按时间停止">
                <InputNumber min={1} max={3600} className="!w-full" placeholder="不限" />
              </Form.Item>
            </div>

            <Form.Item name="name" label="任务名称（可选）">
              <Input placeholder="例如：リリィ通常版 补货监控" maxLength={100} />
            </Form.Item>

            <Form.Item name="auto_start" valuePropName="checked" className="!mb-3">
              <Switch checkedChildren="创建后立即启动" unCheckedChildren="仅保存任务" />
            </Form.Item>

            <div className="mb-3 text-[9px] text-[#9f8b7b]">
              下单身份：{currentUser?.display_name ?? '—'}（模拟用户 #{currentUser?.id ?? '—'}）
            </div>

            <Button
              type="primary"
              htmlType="submit"
              block
              size="large"
              icon={<PlayCircleOutlined />}
              loading={creating}
            >
              监控タスクを作成
            </Button>
          </Form>

          <div className="mt-4 rounded-xl bg-[#faf5ee] p-3 text-[10px] leading-5 text-[#8a7566]">
            <ThunderboltOutlined className="mr-1.5 text-brand-orange" />
            自动购买使用原子条件扣减与唯一幂等键。库存不足时任务继续监控，不会生成成功订单。
          </div>
        </section>

        <section>
          <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="section-eyebrow">MONITOR TASKS</div>
              <h2 className="mt-1 font-serif text-xl font-bold text-[#3a281f]">
                监控タスク一覧
                <span className="ml-2 font-sans text-xs font-normal text-[#a18e7f]">
                  {monitors.length} 件
                </span>
              </h2>
            </div>
            <div className="flex items-center gap-2">
              <Tag color={liveStatus === 'open' ? 'green' : 'orange'} className="!m-0">
                <span className={`live-dot mr-1.5 ${liveStatus === 'open' ? '' : 'connecting'}`} />
                {liveStatus === 'open' ? '实时事件已连接' : '事件重连中'}
              </Tag>
              <Button
                size="small"
                icon={<ReloadOutlined spin={refreshing} />}
                onClick={() => void loadData(true)}
              >
                刷新
              </Button>
            </div>
          </div>

          {monitors.length === 0 ? (
            <div className="card-surface py-16">
              <Empty description="还没有监控任务，请在左侧创建第一个任务" />
            </div>
          ) : (
            <div className="space-y-3">
              {monitors.map((monitor) => {
                const series = (monitor.recent_samples ?? []).map((sample) => sample.stock);
                const busy = actingId === monitor.id;
                return (
                  <Card
                    key={monitor.id}
                    className="!rounded-2xl !border-[#e9ddd2] !shadow-[0_6px_22px_rgba(60,39,25,0.04)]"
                    styles={{ body: { padding: 16 } }}
                  >
                    <div className="flex flex-col gap-4 sm:flex-row">
                      <img
                        src={monitor.image_url}
                        alt={monitor.product_name}
                        className="h-20 w-20 shrink-0 rounded-xl object-cover"
                      />
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <Tag color={statusColors[monitor.status]} className="!m-0">
                            {monitor.status === 'running' && <SyncOutlined spin className="mr-1" />}
                            {monitorStatusLabels[monitor.status] || monitor.status}
                          </Tag>
                          <span className="text-[10px] font-semibold text-[#b18c77]">
                            TASK #{monitor.id}
                          </span>
                          <span className="ml-auto text-[9px] text-[#ac9a8b]">
                            商品ID #{monitor.product_id} · SKU #{monitor.sku_id}
                          </span>
                        </div>
                        <div className="mt-1.5 line-clamp-1 text-sm font-bold text-[#3b2a20]">
                          {monitor.name}
                        </div>
                        <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[10px] text-[#998576]">
                          <span className="inline-flex items-center gap-1">
                            <ShopOutlined /> {monitor.product_code}
                          </span>
                          <span>{monitor.sku_code} · {monitor.sku_label}</span>
                          <span className="text-[#b57b60]">
                            库存 {monitor.current_stock} / 价格 {yen(monitor.current_price)}
                          </span>
                        </div>

                        <div className="mt-3 grid gap-4 md:grid-cols-[1fr_1.1fr]">
                          <div className="grid grid-cols-3 gap-2">
                            {[
                              ['轮询次数', monitor.checks_count],
                              ['已购数量', monitor.purchased_quantity],
                              ['补货事件', monitor.restock_events],
                            ].map(([label, value]) => (
                              <div key={String(label)} className="rounded-lg bg-[#faf6f0] px-2 py-2">
                                <div className="text-[9px] text-[#a49181]">{label}</div>
                                <div className="mt-0.5 font-mono text-lg font-black text-[#48332a]">
                                  {value}
                                </div>
                              </div>
                            ))}
                            <div className="col-span-3 text-[9px] leading-4 text-[#a18d7d]">
                              触发线 {monitor.stock_threshold} 件 · 单次最多 {monitor.max_purchase_quantity} 件 · 周期{' '}
                              {monitor.interval_seconds}s · 目标 {monitor.target_quantity} 件
                              {monitor.stop_reason ? ` · ${monitor.stop_reason}` : ''}
                            </div>
                          </div>
                          <div className="rounded-lg border border-[#f0e5da] p-2">
                            <div className="mb-1 flex items-center justify-between text-[9px] text-[#a18e7e]">
                              <span>库存采样</span>
                              <span>最近 {series.length} 次</span>
                            </div>
                            <Sparkline values={series} height={70} />
                          </div>
                        </div>

                        <div className="mt-3 flex flex-wrap items-center gap-2">
                          {monitor.status === 'running' ? (
                            <Button
                              size="small"
                              icon={<PauseCircleOutlined />}
                              loading={busy}
                              onClick={() => void stopMonitor(monitor)}
                            >
                              停止
                            </Button>
                          ) : (
                            <Button
                              size="small"
                              type="primary"
                              ghost
                              icon={<PlayCircleOutlined />}
                              loading={busy}
                              onClick={() => void startMonitor(monitor)}
                            >
                              启动 / 重新运行
                            </Button>
                          )}
                          <Button
                            size="small"
                            icon={<InboxOutlined />}
                            loading={busy}
                            onClick={() => void restock(monitor)}
                          >
                            +5 模拟补货
                          </Button>
                          <Button
                            size="small"
                            type="text"
                            icon={<HistoryOutlined />}
                            onClick={() => void openSamples(monitor)}
                          >
                            采样历史
                          </Button>
                          <Tooltip title="删除任务与采样">
                            <Button
                              size="small"
                              type="text"
                              danger
                              icon={<DeleteOutlined />}
                              onClick={() => deleteMonitor(monitor)}
                            />
                          </Tooltip>
                          <span className="ml-auto text-[9px] text-[#b3a193]">
                            最终检查：{monitor.last_checked_at ? shortTime(monitor.last_checked_at) : '未开始'}
                          </span>
                        </div>

                        <div className="mt-3">
                          <div className="mb-1 flex justify-between text-[9px] text-[#a18c7c]">
                            <span>目标进度 {monitor.purchased_quantity}/{monitor.target_quantity}</span>
                            <span>
                              {monitor.max_checks ? `最大检查 ${monitor.max_checks} 次` : '不限制检查次数'}
                            </span>
                          </div>
                          <Progress
                            percent={Math.min(
                              100,
                              (monitor.purchased_quantity / Math.max(monitor.target_quantity, 1)) * 100,
                            )}
                            showInfo={false}
                            size="small"
                            strokeColor="#c62828"
                            trailColor="#f1e6dc"
                          />
                        </div>
                      </div>
                    </div>
                  </Card>
                );
              })}
            </div>
          )}
        </section>
      </div>

      <div className="mt-5 grid gap-5 xl:grid-cols-[1.1fr_0.9fr]">
        <section className="card-surface p-5">
          <div className="mb-4 flex items-center justify-between">
            <div>
              <div className="section-eyebrow">DECISION PIPELINE</div>
              <h2 className="mt-1 font-serif text-lg font-bold text-[#3b291f]">自动决策逻辑</h2>
            </div>
            <ExperimentOutlined className="text-brand-red" />
          </div>
          <div className="grid gap-2 sm:grid-cols-5">
            {[
              ['01', '读取库存', '按周期查询本地 SKU', <EyeOutlined key="eye" />],
              ['02', '比较阈值', 'stock ≥ threshold', <FireOutlined key="fire" />],
              ['03', '裁剪数量', '目标 / 单次上限 / 库存', <ExperimentOutlined key="exp" />],
              ['04', '原子下单', '事务扣减 + 幂等键', <ThunderboltOutlined key="thunder" />],
              ['05', '记录与停止', '写事件、检查停止条件', <ClockCircleOutlined key="clock" />],
            ].map(([code, title, desc, icon]) => (
              <div key={String(code)} className="rounded-xl border border-[#eee2d7] bg-[#fdfaf5] p-3">
                <div className="flex items-center justify-between text-[#b7a497]">
                  <span className="mono text-[9px] font-bold">{code}</span>
                  {icon}
                </div>
                <div className="mt-3 text-[11px] font-bold text-[#49352a]">{title}</div>
                <div className="mt-1 text-[9px] leading-4 text-[#a69181]">{desc}</div>
              </div>
            ))}
          </div>
          <Alert
            type="info"
            showIcon
            className="mt-4 !text-[10px]"
            message="停止条件"
            description="达到目标购买数量、达到最大检查次数、超过最长运行时间，或手动停止。库存不足不会立刻停止，任务会继续等待补货。"
          />
        </section>

        <section className="card-surface p-5">
          <div className="mb-3 flex items-center justify-between">
            <div>
              <div className="section-eyebrow">LIVE EVENT STREAM</div>
              <h2 className="mt-1 font-serif text-lg font-bold text-[#3b291f]">机器人实时日志</h2>
            </div>
            <Link to="/dashboard" className="text-[10px] font-semibold text-brand-red">
              全量面板 →
            </Link>
          </div>
          <LiveEventFeed
            events={relevantEvents}
            limit={14}
            maxHeightClass="max-h-[290px]"
            compact
            emptyText="启动监控或点击模拟补货后，事件会出现在这里。"
          />
        </section>
      </div>

      <div className="mt-5 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#eadfd4] bg-white/70 px-5 py-4">
        <div className="text-[11px] text-[#8e7a6b]">
          <RocketOutlined className="mr-2 text-brand-red" />
          需要比较多机器人竞争吗？使用竞争实验台可指定 10 / 50 / 100 个机器人同时购买同一 SKU。
        </div>
        <Space>
          <Button size="small" onClick={() => navigate('/experiments')}>
            实验 A-D
          </Button>
          <Button type="primary" size="small" icon={<ThunderboltOutlined />} onClick={() => navigate('/race')}>
            競争アリーナへ
          </Button>
        </Space>
      </div>

      <Drawer
        open={Boolean(samplesMonitor)}
        onClose={() => setSamplesMonitor(null)}
        title={
          <div>
            <div className="text-sm font-bold">库存采样历史</div>
            <div className="mt-0.5 text-[10px] text-[#9b8878]">
              {samplesMonitor?.name}
            </div>
          </div>
        }
        width={640}
      >
        {samplesMonitor && (
          <>
            <div className="mb-4 flex flex-wrap gap-2 text-[10px] text-[#806c5e]">
              <Tag>SKU {samplesMonitor.sku_code}</Tag>
              <Tag>周期 {samplesMonitor.interval_seconds}s</Tag>
              <Tag>检查 {samplesMonitor.checks_count} 次</Tag>
              <Tag color="orange">补货 {samplesMonitor.restock_events} 次</Tag>
              <Tag color="red">已购 {samplesMonitor.purchased_quantity} 件</Tag>
            </div>
            <div className="mb-4 rounded-xl border border-[#eee2d7] p-3">
              <Sparkline values={samples.map((sample) => sample.stock)} height={110} />
            </div>
            <Table<MonitorSample>
              rowKey="id"
              size="small"
              loading={samplesLoading}
              dataSource={[...samples].reverse()}
              pagination={{ pageSize: 12, size: 'small' }}
              className="data-table"
              columns={[
                {
                  title: '时间',
                  dataIndex: 'created_at',
                  render: (value: string) => dateTime(value),
                  width: 150,
                },
                { title: '库存', dataIndex: 'stock', width: 70 },
                {
                  title: '价格',
                  dataIndex: 'price',
                  width: 90,
                  render: (value: number) => yen(value),
                },
                {
                  title: '事件',
                  dataIndex: 'action',
                  width: 110,
                  render: (value: string, row: MonitorSample) => (
                    <Tag color={row.restock_detected ? 'success' : value === 'purchased' ? 'red' : 'default'}>
                      {row.restock_detected ? '发现补货' : value}
                    </Tag>
                  ),
                },
                {
                  title: '备注',
                  dataIndex: 'note',
                  render: (value: string | null) => (
                    <span className="text-[10px] text-[#8e7a6b]">{value || '—'}</span>
                  ),
                },
              ]}
            />
          </>
        )}
      </Drawer>
    </div>
  );
}
