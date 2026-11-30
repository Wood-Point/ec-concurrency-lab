import { useEffect, useMemo, useState } from 'react';
import {
  Alert,
  App,
  Button,
  Empty,
  Segmented,
  Skeleton,
  Tag,
  Typography,
} from 'antd';
import {
  CheckCircleOutlined,
  CloseCircleOutlined,
  ReloadOutlined,
  ShoppingOutlined,
  ThunderboltOutlined,
  WarningOutlined,
} from '@ant-design/icons';
import { Link } from 'react-router-dom';
import { api, errorText } from '../lib/api';
import {
  dateTime,
  maskKey,
  sourceLabels,
  strategyLabels,
  yen,
} from '../lib/format';
import type { Order, OrdersResponse } from '../lib/types';
import { useShop } from '../context/ShopContext';

type Filter = 'all' | 'success' | 'failed';

export default function OrdersPage() {
  const { currentUser } = useShop();
  const { message } = App.useApp();
  const [data, setData] = useState<OrdersResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<Filter>('all');

  const load = async () => {
    setLoading(true);
    try {
      const response = await api.get<OrdersResponse>('/orders?limit=100');
      setData(response);
    } catch (error) {
      message.error(errorText(error));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentUser?.id]);

  const orders = useMemo(() => {
    const all = data?.items ?? [];
    if (filter === 'all') return all;
    return all.filter((order) => order.status === filter);
  }, [data, filter]);

  if (loading && !data) {
    return (
      <div className="container-page py-8">
        <Skeleton active paragraph={{ rows: 10 }} />
      </div>
    );
  }

  const summary = data?.summary ?? { success: 0, failed: 0, total: 0 };

  return (
    <div className="container-page py-7">
      <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div>
          <div className="section-eyebrow">ORDER HISTORY</div>
          <h1 className="section-title mt-1">模拟订单履歴</h1>
          <p className="mt-1 text-xs text-brand-muted">
            {currentUser?.display_name} 的订单。包含商品页直购、购物车结算、监控机器人与并发实验创建的模拟订单。
          </p>
        </div>
        <Button icon={<ReloadOutlined />} loading={loading} onClick={() => void load()}>
          最新状態を取得
        </Button>
      </div>

      <div className="mb-6 grid gap-3 sm:grid-cols-3">
        {[
          {
            label: '成功模拟订单',
            value: summary.success,
            icon: <CheckCircleOutlined />,
            classes: 'bg-[#eef8f1] text-[#2f7b55]',
          },
          {
            label: '失败订单记录',
            value: summary.failed,
            icon: <CloseCircleOutlined />,
            classes: 'bg-[#fff1ef] text-[#b42318]',
          },
          {
            label: '全部记录',
            value: summary.total,
            icon: <ShoppingOutlined />,
            classes: 'bg-[#f7f0e8] text-[#725542]',
          },
        ].map((item) => (
          <div key={item.label} className="card-surface flex items-center gap-4 p-4">
            <span className={`grid h-10 w-10 place-items-center rounded-xl ${item.classes}`}>
              {item.icon}
            </span>
            <div>
              <div className="text-[10px] text-[#998779]">{item.label}</div>
              <div className="font-mono text-2xl font-black text-[#34231b]">{item.value}</div>
            </div>
          </div>
        ))}
      </div>

      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <Segmented
          value={filter}
          onChange={(value) => setFilter(value as Filter)}
          options={[
            { label: `全部 (${summary.total})`, value: 'all' },
            { label: `成功 (${summary.success})`, value: 'success' },
            { label: `失败 (${summary.failed})`, value: 'failed' },
          ]}
        />
        <div className="text-[10px] text-[#a08c7d]">
          最新 100 条 · 所有金额均为虚构日元
        </div>
      </div>

      {orders.length === 0 ? (
        <div className="card-surface py-20">
          <Empty description="该筛选条件下还没有订单">
            <Button type="primary" onClick={() => (window.location.href = '/')}>
              商品を探す
            </Button>
          </Empty>
        </div>
      ) : (
        <div className="space-y-4">
          {orders.map((order) => (
            <OrderCard key={order.id} order={order} />
          ))}
        </div>
      )}

      <div className="simulation-note mt-6 p-4">
        <ThunderboltOutlined className="mr-2 text-brand-red" />
        失败记录会保存失败原因，便于复盘库存不足、重复请求或并发冲突。
        可在「実証実験」中重复执行实验 D，观察同一幂等键只产生一个订单。
      </div>
    </div>
  );
}

function OrderCard({ order }: { order: Order }) {
  const success = order.status === 'success';
  return (
    <article className="card-surface overflow-hidden">
      <div
        className={`flex flex-wrap items-center justify-between gap-3 border-b px-5 py-3.5 ${
          success ? 'border-[#e8f0e8] bg-[#fbfdfb]' : 'border-[#f4dfda] bg-[#fffafa]'
        }`}
      >
        <div className="flex flex-wrap items-center gap-3">
          <Tag color={success ? 'success' : 'error'} className="!m-0">
            {success ? <CheckCircleOutlined className="mr-1" /> : <WarningOutlined className="mr-1" />}
            {success ? '注文成功' : '注文失敗'}
          </Tag>
          <span className="text-[10px] text-[#958173]">注文番号</span>
          <Typography.Text copyable={{ text: order.order_no }} className="mono !text-[11px] !font-bold !text-[#4b382e]">
            {order.order_no}
          </Typography.Text>
        </div>
        <div className="text-[10px] text-[#9d8a7b]">{dateTime(order.created_at)}</div>
      </div>

      <div className="px-5 py-4">
        {order.failure_reason && (
          <Alert
            type="error"
            showIcon
            message="失败原因"
            description={order.failure_reason}
            className="mb-4 !text-[11px]"
          />
        )}

        <div className="space-y-3">
          {order.items.map((item) => (
            <div key={item.id} className="flex items-center gap-3">
              <img
                src={item.image_url}
                alt={item.product_name}
                className="h-16 w-16 shrink-0 rounded-lg object-cover"
              />
              <div className="min-w-0 flex-1">
                <div className="line-clamp-2 text-xs font-bold leading-5 text-[#48342a]">
                  {item.product_name}
                </div>
                <div className="mt-0.5 flex flex-wrap items-center gap-2 text-[10px] text-[#988576]">
                  <Tag className="!m-0 !text-[9px]">{item.sku_label}</Tag>
                  <span>{yen(item.unit_price)} × {item.quantity}</span>
                </div>
              </div>
              <div className="mono shrink-0 text-xs font-bold text-[#544035]">
                {yen(item.subtotal)}
              </div>
            </div>
          ))}
        </div>

        <div className="mt-4 grid gap-3 rounded-xl bg-[#faf7f2] px-4 py-3 text-[10px] text-[#8e7a6b] sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <span className="block text-[#b3a294]">来源</span>
            <span className="font-semibold text-[#5e493c]">
              {sourceLabels[order.source] || order.source}
            </span>
          </div>
          <div>
            <span className="block text-[#b3a294]">策略</span>
            <span className="font-semibold text-[#5e493c]">
              {strategyLabels[order.strategy] || order.strategy}
            </span>
          </div>
          <div>
            <span className="block text-[#b3a294]">幂等键</span>
            <span className="mono block truncate text-[#6d584a]" title={order.idempotency_key || ''}>
              {maskKey(order.idempotency_key)}
            </span>
          </div>
          <div className="sm:text-right">
            <span className="block text-[#b3a294]">模拟支付总额</span>
            <span className="font-mono text-lg font-black text-brand-red">{yen(order.total)}</span>
          </div>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#f0e5db] px-5 py-3 text-[10px] text-[#9d8a7b]">
        <span>
          商品小計 {yen(order.subtotal)} + 送料 {order.shipping_fee === 0 ? '無料' : yen(order.shipping_fee)} ·{' '}
          {order.quantity} 点
        </span>
        {success ? (
          <Link to="/" className="font-semibold text-brand-red">
            もう一度買う →
          </Link>
        ) : (
          <Link to="/race" className="font-semibold text-brand-red">
            并发条件を確認 →
          </Link>
        )}
      </div>
    </article>
  );
}
