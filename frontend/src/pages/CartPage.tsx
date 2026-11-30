import { useEffect, useRef, useState } from 'react';
import {
  Alert,
  App,
  Button,
  Empty,
  InputNumber,
  Modal,
  Progress,
  Skeleton,
  Tag,
  Tooltip,
} from 'antd';
import {
  ArrowRightOutlined,
  CheckCircleOutlined,
  DeleteOutlined,
  LockOutlined,
  MinusOutlined,
  PlusOutlined,
  SafetyCertificateOutlined,
  ShoppingCartOutlined,
  ThunderboltOutlined,
} from '@ant-design/icons';
import { Link, useNavigate } from 'react-router-dom';
import { api, errorText, generateKey } from '../lib/api';
import { dateTime, yen } from '../lib/format';
import type { Cart, PurchaseResponse } from '../lib/types';
import { useShop } from '../context/ShopContext';

export default function CartPage() {
  const { currentUser, refreshCart } = useShop();
  const { message } = App.useApp();
  const navigate = useNavigate();
  const [cart, setCart] = useState<Cart | null>(null);
  const [loading, setLoading] = useState(true);
  const [busyItem, setBusyItem] = useState<number | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [checkingOut, setCheckingOut] = useState(false);
  const [checkoutResult, setCheckoutResult] = useState<PurchaseResponse | null>(null);
  const idempotencyRef = useRef<string | null>(null);

  const loadCart = async () => {
    setLoading(true);
    try {
      const data = await api.get<Cart>('/cart');
      setCart(data);
    } catch (error) {
      message.error(errorText(error));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadCart();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentUser?.id]);

  const updateQuantity = async (itemId: number, quantity: number) => {
    if (!cart) return;
    if (quantity < 1) return;
    setBusyItem(itemId);
    try {
      const data = await api.patch<Cart>(`/cart/items/${itemId}`, { quantity });
      setCart(data);
      await refreshCart();
    } catch (error) {
      message.error(errorText(error));
      await loadCart();
    } finally {
      setBusyItem(null);
    }
  };

  const removeItem = async (itemId: number) => {
    setBusyItem(itemId);
    try {
      const data = await api.delete<Cart>(`/cart/items/${itemId}`);
      setCart(data);
      await refreshCart();
      message.success('カートから削除しました');
    } catch (error) {
      message.error(errorText(error));
    } finally {
      setBusyItem(null);
    }
  };

  const openCheckout = () => {
    if (!cart?.items.length) return;
    if (!cart.stock_ok) {
      message.warning('存在库存不足的商品，请调整数量后重试');
      return;
    }
    idempotencyRef.current = generateKey('cart-checkout');
    setCheckoutResult(null);
    setConfirmOpen(true);
  };

  const executeCheckout = async () => {
    const key = idempotencyRef.current ?? generateKey('cart-checkout');
    idempotencyRef.current = key;
    setCheckingOut(true);
    setCheckoutResult(null);
    try {
      const result = await api.post<PurchaseResponse>('/cart/checkout', {
        idempotency_key: key,
      });
      setCheckoutResult(result);
      if (result.success) {
        await refreshCart();
        setCart((current) => (current ? { ...current, items: [], subtotal: 0, total: 0, item_count: 0, shipping_fee: 0, points: 0 } : current));
        await loadCart();
      } else {
        idempotencyRef.current = null;
        await loadCart();
      }
    } catch (error) {
      idempotencyRef.current = null;
      message.error(errorText(error));
      await loadCart();
    } finally {
      setCheckingOut(false);
    }
  };

  if (loading && !cart) {
    return (
      <div className="container-page py-8">
        <Skeleton active paragraph={{ rows: 10 }} />
      </div>
    );
  }

  const items = cart?.items ?? [];
  const total = cart?.total ?? 0;
  const freeShippingRemaining = Math.max(0, 3980 - (cart?.subtotal ?? 0));

  return (
    <div className="container-page py-7">
      <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
        <div>
          <div className="section-eyebrow">SHOPPING BAG</div>
          <h1 className="section-title mt-1">ショッピングカート</h1>
          <p className="mt-1 text-xs text-brand-muted">
            {currentUser?.display_name} 的购物车 · 共 {cart?.item_count ?? 0} 件商品
          </p>
        </div>
        <Link to="/" className="text-xs font-semibold text-brand-red">
          買い物を続ける <ArrowRightOutlined />
        </Link>
      </div>

      {items.length === 0 ? (
        <div className="card-surface flex flex-col items-center justify-center py-20">
          <div className="grid h-20 w-20 place-items-center rounded-full bg-[#fbf1e8] text-3xl text-[#c7a08f]">
            <ShoppingCartOutlined />
          </div>
          <h2 className="mt-5 text-lg font-bold text-[#3e2c23]">你的模拟购物车是空的</h2>
          <p className="mt-2 max-w-md text-center text-xs leading-6 text-[#978476]">
            从商城添加虚构商品后，这里会显示实时库存校验、数量调整与模拟结算。
          </p>
          <Button type="primary" size="large" className="mt-6" onClick={() => navigate('/')}>
            商品を探す
          </Button>
        </div>
      ) : (
        <div className="grid items-start gap-6 lg:grid-cols-[1fr_370px]">
          <div className="space-y-3">
            {!cart?.stock_ok && (
              <Alert
                type="warning"
                showIcon
                message="库存发生变化"
                description="部分商品当前库存少于购物车数量。结算时会由后端事务重新验证；请先调整数量。"
              />
            )}
            {items.map((item) => (
              <div
                key={item.id}
                className="card-surface flex flex-col gap-4 p-4 sm:flex-row sm:items-center"
              >
                <Link to={`/product/${item.product.id}`} className="shrink-0">
                  <img
                    src={item.product.image_url}
                    alt={item.product.name_ja}
                    className="h-24 w-24 rounded-xl object-cover"
                  />
                </Link>
                <div className="min-w-0 flex-1">
                  <div className="text-[10px] text-[#9b8878]">{item.product.shop_name}</div>
                  <Link
                    to={`/product/${item.product.id}`}
                    className="mt-1 line-clamp-2 text-sm font-bold leading-6 text-[#3b2a21] hover:text-brand-red"
                  >
                    {item.product.name_ja}
                  </Link>
                  <div className="mt-1 text-[10px] text-[#a08d7e]">{item.product.name_zh}</div>
                  <div className="mt-2 flex flex-wrap items-center gap-2 text-[10px]">
                    <Tag className="!m-0">{item.sku.spec_ja}</Tag>
                    <span className={item.in_stock ? 'text-[#4c8a63]' : 'font-bold text-[#c2410c]'}>
                      {item.in_stock ? `在庫 ${item.stock} 件` : `在庫不足（剩 ${item.stock}）`}
                    </span>
                  </div>
                </div>
                <div className="flex items-center justify-between gap-5 sm:flex-col sm:items-end">
                  <div className="text-right">
                    <div className="font-mono text-lg font-black text-brand-red">
                      {yen(item.line_total)}
                    </div>
                    <div className="text-[9px] text-[#9e8b7c]">{yen(item.sku.price)} / 点</div>
                  </div>
                  <div className="flex items-center gap-2">
                    <Button
                      size="small"
                      icon={<MinusOutlined />}
                      disabled={item.quantity <= 1 || busyItem === item.id}
                      onClick={() => void updateQuantity(item.id, item.quantity - 1)}
                    />
                    <InputNumber
                      min={1}
                      max={Math.max(1, item.stock)}
                      value={item.quantity}
                      controls={false}
                      className="w-[62px]"
                      disabled={busyItem === item.id}
                      onChange={(value) => {
                        const next = Number(value);
                        if (Number.isFinite(next) && next >= 1) {
                          void updateQuantity(item.id, next);
                        }
                      }}
                    />
                    <Button
                      size="small"
                      icon={<PlusOutlined />}
                      disabled={item.quantity >= item.stock || busyItem === item.id}
                      onClick={() => void updateQuantity(item.id, item.quantity + 1)}
                    />
                    <Tooltip title="删除">
                      <Button
                        size="small"
                        type="text"
                        danger
                        icon={<DeleteOutlined />}
                        loading={busyItem === item.id}
                        onClick={() => void removeItem(item.id)}
                      />
                    </Tooltip>
                  </div>
                </div>
              </div>
            ))}

            <div className="simulation-note p-4">
              <LockOutlined className="mr-2 text-brand-red" />
              购物车只是暂存，不锁定库存。点击“模拟结算”后，后端会重新读取库存，
              使用带 <span className="mono">WHERE stock &gt;= qty</span> 的原子 UPDATE 在单个事务中创建订单。
            </div>
          </div>

          <aside className="card-surface sticky top-[178px] p-5">
            <h2 className="text-sm font-bold text-[#412f26]">注文サマリー</h2>
            <div className="mt-4 space-y-3 text-xs text-[#725d4f]">
              <div className="flex justify-between">
                <span>商品小計（{cart?.item_count ?? 0}点）</span>
                <span className="font-mono font-semibold">{yen(cart?.subtotal ?? 0)}</span>
              </div>
              <div className="flex justify-between">
                <span>送料（模拟）</span>
                <span className="font-mono font-semibold">
                  {cart?.shipping_fee === 0 ? '無料' : yen(cart?.shipping_fee ?? 0)}
                </span>
              </div>
              <div className="flex justify-between text-[#b56b55]">
                <span>獲得ポイント</span>
                <span>{cart?.points ?? 0} pt</span>
              </div>
            </div>

            {freeShippingRemaining > 0 && (
              <div className="mt-4 rounded-xl bg-[#fff6ea] p-3">
                <div className="text-[10px] text-[#8b6a4e]">
                  あと {yen(freeShippingRemaining)} で送料無料
                </div>
                <Progress
                  percent={Math.min(100, ((cart?.subtotal ?? 0) / 3980) * 100)}
                  showInfo={false}
                  size="small"
                  strokeColor="#e08a24"
                  trailColor="#f5e5d2"
                />
              </div>
            )}

            <div className="my-4 h-px bg-[#ece0d6]" />
            <div className="flex items-end justify-between">
              <span className="text-xs font-bold text-[#584236]">合計</span>
              <div className="text-right">
                <div className="font-mono text-3xl font-black tracking-tight text-brand-red">
                  {yen(total)}
                </div>
                <div className="text-[9px] text-[#a08d7e]">税込・模拟支付</div>
              </div>
            </div>

            <Button
              type="primary"
              size="large"
              block
              className="mt-5 !h-11"
              icon={<ThunderboltOutlined />}
              onClick={openCheckout}
              disabled={!cart?.stock_ok || !items.length}
            >
              模拟结算
            </Button>
            <div className="mt-3 flex items-start gap-2 text-[9px] leading-4 text-[#a08e80]">
              <SafetyCertificateOutlined className="mt-0.5" />
              <span>真实付款关闭。结算会写入本地订单表，并返回成功或库存不足原因。</span>
            </div>
            {cart?.stock_ok && (
              <div className="mt-4 flex items-center gap-1.5 rounded-lg bg-[#eef7f1] px-3 py-2 text-[10px] text-[#38785a]">
                <CheckCircleOutlined />
                当前库存校验通过
              </div>
            )}
          </aside>
        </div>
      )}

      <Modal
        open={confirmOpen}
        title={
          <span className="flex items-center gap-2">
            <ThunderboltOutlined className="text-brand-red" />
            模拟结算确认
          </span>
        }
        onCancel={() => {
          if (!checkingOut) setConfirmOpen(false);
        }}
        footer={
          checkoutResult?.success
            ? [
                <Button key="orders" type="primary" onClick={() => navigate('/orders')}>
                  订单を確認
                </Button>,
                <Button
                  key="close"
                  onClick={() => {
                    setConfirmOpen(false);
                    setCheckoutResult(null);
                  }}
                >
                  閉じる
                </Button>,
              ]
            : [
                <Button
                  key="cancel"
                  disabled={checkingOut}
                  onClick={() => {
                    setConfirmOpen(false);
                    setCheckoutResult(null);
                  }}
                >
                  戻る
                </Button>,
                <Button
                  key="confirm"
                  type="primary"
                  loading={checkingOut}
                  onClick={() => void executeCheckout()}
                >
                  {checkoutResult ? '在庫を再確認して再試行' : '注文を確定する'}
                </Button>,
              ]
        }
      >
        <div className="space-y-4 pt-2">
          {!checkoutResult && cart && (
            <>
              <div className="rounded-xl bg-[#faf5ee] p-4">
                {cart.items.map((item) => (
                  <div key={item.id} className="flex items-center justify-between gap-3 py-1.5 text-xs">
                    <span className="line-clamp-1 text-[#5b4638]">
                      {item.product.name_ja} / {item.sku.spec_ja} × {item.quantity}
                    </span>
                    <span className="mono shrink-0">{yen(item.line_total)}</span>
                  </div>
                ))}
                <div className="mt-2 flex justify-between border-t border-dashed border-[#ddcec2] pt-3 text-sm font-bold">
                  <span>合計（送料込）</span>
                  <span className="text-brand-red">{yen(cart.total)}</span>
                </div>
              </div>
              <Alert
                type="warning"
                showIcon
                message="本地事务模拟"
                description="确认后立即创建本地订单、扣减 SQLite 库存并广播事件。请勿刷新或重复点击；重复请求会由幂等键保护。"
                className="!text-[11px]"
              />
              <div className="text-[9px] text-[#a18e7f]">
                幂等键：{idempotencyRef.current?.slice(0, 26)}…
              </div>
            </>
          )}
          {checkoutResult && (
            <>
              <Alert
                type={checkoutResult.success ? 'success' : 'error'}
                showIcon
                message={checkoutResult.success ? '结算成功' : '结算失败'}
                description={checkoutResult.success ? checkoutResult.message : checkoutResult.failure_reason}
              />
              {checkoutResult.order && (
                <div className="rounded-xl border border-[#ece0d6] p-4 text-xs">
                  <div className="flex justify-between gap-3 py-1">
                    <span className="text-[#8f7b6d]">订单编号</span>
                    <span className="mono font-bold">{checkoutResult.order.order_no}</span>
                  </div>
                  <div className="flex justify-between gap-3 py-1">
                    <span className="text-[#8f7b6d]">创建时间</span>
                    <span>{dateTime(checkoutResult.order.created_at)}</span>
                  </div>
                  <div className="flex justify-between gap-3 py-1">
                    <span className="text-[#8f7b6d]">支付总额</span>
                    <span className="font-bold text-brand-red">{yen(checkoutResult.order.total)}</span>
                  </div>
                  <div className="flex justify-between gap-3 py-1">
                    <span className="text-[#8f7b6d]">状态</span>
                    <Tag color={checkoutResult.success ? 'success' : 'error'} className="!m-0">
                      {checkoutResult.order.status === 'success' ? '成功' : '失败'}
                    </Tag>
                  </div>
                </div>
              )}
              {checkoutResult.replay && (
                <div className="text-[10px] text-[#4e7c57]">
                  幂等命中：返回原有订单，没有重复扣减库存。
                </div>
              )}
            </>
          )}
        </div>
      </Modal>
    </div>
  );
}
