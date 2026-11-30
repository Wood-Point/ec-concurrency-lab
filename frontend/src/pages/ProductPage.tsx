import { useEffect, useRef, useState } from 'react';
import {
  Alert,
  App,
  Breadcrumb,
  Button,
  Divider,
  InputNumber,
  Modal,
  Progress,
  Rate,
  Skeleton,
  Tabs,
  Tag,
  Tooltip,
} from 'antd';
import {
  CheckCircleFilled,
  ClockCircleOutlined,
  ExperimentOutlined,
  MinusOutlined,
  PlusOutlined,
  SafetyCertificateOutlined,
  ShoppingCartOutlined,
  ShopOutlined,
  ThunderboltOutlined,
  TruckOutlined,
  WarningOutlined,
} from '@ant-design/icons';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api, errorText, generateKey } from '../lib/api';
import { dateTime, yen } from '../lib/format';
import type { Product, PurchaseResponse } from '../lib/types';
import ProductCard from '../components/ProductCard';
import { useShop } from '../context/ShopContext';

const views = [
  { key: 'front', label: '正面' },
  { key: 'side', label: '背面' },
  { key: 'detail', label: '细节' },
];

export default function ProductPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { refreshCart } = useShop();
  const { message } = App.useApp();
  const [product, setProduct] = useState<Product | null>(null);
  const [related, setRelated] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedSkuId, setSelectedSkuId] = useState<number | null>(null);
  const [quantity, setQuantity] = useState(1);
  const [activeView, setActiveView] = useState('front');
  const [adding, setAdding] = useState(false);
  const [buyOpen, setBuyOpen] = useState(false);
  const [buying, setBuying] = useState(false);
  const [buyResult, setBuyResult] = useState<PurchaseResponse | null>(null);
  const idempotencyRef = useRef<string | null>(null);

  const loadProduct = async (productId: number): Promise<Product | null> => {
    try {
      const data = await api.get<Product>(`/products/${productId}`);
      setProduct(data);
      setSelectedSkuId((current) => {
        const active = data.skus.filter((sku) => sku.is_active);
        if (current && active.some((sku) => sku.id === current)) return current;
        return (active.find((sku) => sku.stock > 0) ?? active[0])?.id ?? null;
      });
      setQuantity(1);
      return data;
    } catch (error) {
      message.error(errorText(error));
      return null;
    }
  };

  useEffect(() => {
    const productId = Number(id);
    if (!Number.isFinite(productId)) {
      setLoading(false);
      return;
    }
    let active = true;
    setLoading(true);
    setProduct(null);
    setBuyResult(null);
    loadProduct(productId)
      .then((data) => {
        if (!active || !data) return;
        const categoryParam = data.category?.slug
          ? `category=${encodeURIComponent(data.category.slug)}&limit=5`
          : 'limit=5';
        api
          .get<{ items: Product[] }>(`/products?${categoryParam}`)
          .then((response) => {
            if (active) {
              setRelated(response.items.filter((item) => item.id !== data.id).slice(0, 4));
            }
          })
          .catch(() => {
            if (active) setRelated([]);
          });
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [id]);

  const selectedSku = product?.skus.find((sku) => sku.id === selectedSkuId) ?? null;
  const activeSkus = product?.skus.filter((sku) => sku.is_active) ?? [];
  const effectivePrice = selectedSku?.price ?? product?.price ?? 0;
  const effectiveStock = selectedSku?.stock ?? product?.stock ?? 0;
  const points = product ? Math.round((effectivePrice * product.points_rate) / 100) : 0;
  const lowStock = effectiveStock > 0 && effectiveStock <= (selectedSku?.low_stock_threshold ?? 5);
  const canBuy = effectiveStock > 0 && quantity <= effectiveStock;

  const handleAddToCart = async () => {
    if (!selectedSku || !canBuy) {
      message.warning('请选择有库存的规格与数量');
      return;
    }
    setAdding(true);
    try {
      await api.post('/cart/items', { sku_id: selectedSku.id, quantity });
      await refreshCart();
      message.success('カートに追加しました');
    } catch (error) {
      message.error(errorText(error));
    } finally {
      setAdding(false);
    }
  };

  const openBuy = () => {
    if (!selectedSku || !canBuy) {
      message.warning('当前规格库存不足，无法模拟购买');
      return;
    }
    idempotencyRef.current = generateKey('buy');
    setBuyResult(null);
    setBuyOpen(true);
  };

  const executeBuy = async () => {
    if (!selectedSku) return;
    const key = idempotencyRef.current ?? generateKey('buy');
    idempotencyRef.current = key;
    setBuying(true);
    setBuyResult(null);
    try {
      const result = await api.post<PurchaseResponse>('/orders/purchase', {
        sku_id: selectedSku.id,
        quantity,
        idempotency_key: key,
        source: 'storefront',
      });
      setBuyResult(result);
      if (result.success) {
        await refreshCart();
        if (product) await loadProduct(product.id);
      } else {
        idempotencyRef.current = null;
      }
    } catch (error) {
      idempotencyRef.current = null;
      message.error(errorText(error));
    } finally {
      setBuying(false);
    }
  };

  if (loading) {
    return (
      <div className="container-page py-8">
        <Skeleton active paragraph={{ rows: 14 }} />
      </div>
    );
  }

  if (!product) {
    return (
      <div className="container-page py-24">
        <Alert
          type="warning"
          showIcon
          message="商品が見つかりません"
          description="该商品可能已停止销售，或商品 ID 不存在。"
          action={<Button onClick={() => navigate('/')}>返回首页</Button>}
        />
      </div>
    );
  }

  const imageSrc = `/api/art/${product.image_key}.svg?view=${activeView}`;
  const shipping = effectivePrice * quantity >= 3980 ? 0 : quantity > 0 ? 490 : 0;

  return (
    <div className="container-page py-6">
      <Breadcrumb
        className="mb-5 text-[11px]"
        items={[
          { title: <Link to="/">ホーム</Link> },
          {
            title: (
              <Link to={`/?category=${product.category?.slug ?? ''}`}>
                {product.category?.name_ja ?? '商品'}
              </Link>
            ),
          },
          { title: <span className="text-[#9a8778]">{product.name_ja.slice(0, 28)}…</span> },
        ]}
      />

      <div className="grid gap-7 lg:grid-cols-[1.04fr_1fr]">
        <section>
          <div className="overflow-hidden rounded-[24px] border border-[#e9ddd2] bg-white p-3 shadow-card">
            <div className="relative overflow-hidden rounded-[18px] bg-[#f4ede4]">
              <img
                src={imageSrc}
                alt={`${product.name_ja} ${activeView}`}
                className="aspect-square w-full object-cover"
              />
              <div className="absolute left-4 top-4 flex flex-col gap-1.5">
                {product.is_flash_sale && (
                  <Tag color="gold" className="!m-0 !font-bold">
                    <ClockCircleOutlined /> TIME SALE
                  </Tag>
                )}
                <Tag color="red" className="!m-0">
                  架空商品
                </Tag>
              </div>
            </div>
            <div className="mt-3 flex gap-2">
              {views.map((view) => (
                <button
                  key={view.key}
                  type="button"
                  onClick={() => setActiveView(view.key)}
                  className={`overflow-hidden rounded-xl border-2 bg-[#f5efe7] p-0.5 transition ${
                    activeView === view.key ? 'border-brand-red' : 'border-transparent opacity-70 hover:opacity-100'
                  }`}
                >
                  <img
                    src={`/api/art/${product.image_key}.svg?view=${view.key}&thumb`}
                    alt={view.label}
                    className="h-16 w-16 rounded-lg object-cover"
                  />
                </button>
              ))}
              <div className="ml-auto flex items-center gap-2 self-end text-[10px] text-[#a08e7e]">
                <SafetyCertificateOutlined />
                本地 SVG 生成图 / 非真实商品照片
              </div>
            </div>
          </div>

          <div className="mt-4 grid gap-2 sm:grid-cols-3">
            {[
              { icon: <TruckOutlined />, title: '模拟配送', text: '¥3,980以上送料無料' },
              { icon: <SafetyCertificateOutlined />, title: '模拟保障', text: '虚构商品数据' },
              { icon: <ThunderboltOutlined />, title: '库存实时', text: '下单时原子校验' },
            ].map((item) => (
              <div key={item.title} className="flex items-center gap-3 rounded-xl border border-[#eee3d9] bg-white/65 px-3 py-2.5">
                <span className="text-lg text-brand-red">{item.icon}</span>
                <div>
                  <div className="text-[11px] font-bold text-[#4b382d]">{item.title}</div>
                  <div className="text-[9px] text-[#a08c7d]">{item.text}</div>
                </div>
              </div>
            ))}
          </div>
        </section>

        <section className="flex flex-col">
          <div className="flex flex-wrap items-center gap-2 text-[11px] text-[#8b7768]">
            <span className="inline-flex items-center gap-1">
              <ShopOutlined />
              {product.shop_name}
            </span>
            <span className="text-[#d9cabd]">|</span>
            <span>商品コード {product.code}</span>
            <Tag color="green" className="!m-0 !text-[10px]">
              在庫同期中
            </Tag>
          </div>

          <h1 className="mt-3 text-[25px] font-bold leading-[1.35] tracking-tight text-[#2c1d16] sm:text-[30px]">
            {product.name_ja}
          </h1>
          <p className="mt-1.5 text-xs text-[#9d897a]">{product.name_zh}</p>

          <div className="mt-3 flex flex-wrap items-center gap-3">
            <Rate disabled allowHalf value={product.rating} className="!text-sm" />
            <span className="text-xs text-[#887567]">
              {product.rating.toFixed(1)} / 5 · {product.review_count.toLocaleString()}件のレビュー
            </span>
            {product.is_featured && <Tag color="red">注目商品</Tag>}
          </div>

          <Divider className="!my-4" />

          <div className="rounded-2xl border border-[#f0dfd6] bg-[#fffaf6] p-4">
            <div className="flex items-end gap-2">
              <span className="text-[11px] font-semibold text-[#907b6b]">販売価格</span>
              <span className="font-mono text-[34px] font-black leading-none tracking-tight text-brand-red">
                {yen(effectivePrice)}
              </span>
              <span className="text-[10px] text-[#998576]">税込</span>
            </div>
            <div className="mt-2 flex flex-wrap items-center gap-3 text-[11px]">
              <span className="rounded-md bg-[#c62828] px-2 py-1 text-white">
                <ThunderboltOutlined className="mr-1" />
                {points}ポイント
              </span>
              <span className="text-[#917f70]">配送料：{shipping === 0 ? '無料' : yen(shipping)}（模拟）</span>
            </div>
            {product.flash_sale_ends_at && (
              <div className="mt-3 text-[10px] text-[#a16a4a]">
                <ClockCircleOutlined className="mr-1" />
                セール終了：{dateTime(product.flash_sale_ends_at)}
              </div>
            )}
          </div>

          <div className="mt-5">
            <div className="mb-2 flex items-center justify-between text-[11px]">
              <span className="font-bold text-[#5b4639]">仕様を選択</span>
              <span className="text-[#998777]">SKU {activeSkus.length}件</span>
            </div>
            <div className="grid gap-2 sm:grid-cols-2">
              {activeSkus.map((sku) => {
                const selected = sku.id === selectedSkuId;
                return (
                  <button
                    type="button"
                    key={sku.id}
                    onClick={() => {
                      setSelectedSkuId(sku.id);
                      setQuantity(1);
                    }}
                    className={`rounded-xl border p-3 text-left transition ${
                      selected
                        ? 'border-brand-red bg-[#fff5f2] shadow-[0_0_0_3px_rgba(198, 40, 40,0.07)]'
                        : 'border-[#e8dcd1] bg-white hover:border-[#d4b7a9]'
                    } ${sku.stock === 0 ? 'opacity-55' : ''}`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="text-xs font-bold text-[#3b2a21]">{sku.spec_ja}</div>
                        <div className="mt-0.5 text-[10px] text-[#a18d7d]">{sku.spec_zh}</div>
                      </div>
                      {selected && <CheckCircleFilled className="text-brand-red" />}
                    </div>
                    <div className="mt-2 flex items-center justify-between">
                      <span className="font-mono text-xs font-bold text-[#5b4437]">{yen(sku.price)}</span>
                      <span
                        className={`text-[10px] ${
                          sku.stock === 0
                            ? 'text-[#b5a79d]'
                            : sku.stock <= sku.low_stock_threshold
                              ? 'font-bold text-[#d17500]'
                              : 'text-[#518d6a]'
                        }`}
                      >
                        {sku.stock === 0 ? '在庫切れ' : `在庫 ${sku.stock}`}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="mt-5 flex flex-col gap-3 rounded-2xl border border-[#eee2d7] bg-white p-4">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold text-[#5e483a]">数量</span>
              <div className="flex items-center gap-2">
                <Button
                  icon={<MinusOutlined />}
                  size="small"
                  disabled={quantity <= 1}
                  onClick={() => setQuantity((value) => Math.max(1, value - 1))}
                />
                <InputNumber
                  min={1}
                  max={Math.max(1, effectiveStock)}
                  value={quantity}
                  onChange={(value) => setQuantity(Number(value) || 1)}
                  className="w-[70px]"
                  controls={false}
                />
                <Button
                  icon={<PlusOutlined />}
                  size="small"
                  disabled={quantity >= effectiveStock}
                  onClick={() => setQuantity((value) => Math.min(effectiveStock, value + 1))}
                />
                <span className="ml-2 text-[10px] text-[#9e8b7c]">库存 {effectiveStock} 件</span>
              </div>
            </div>
            <Progress
              percent={Math.min(100, (effectiveStock / Math.max(effectiveStock, 20)) * 100)}
              showInfo={false}
              strokeColor={lowStock ? '#d97706' : '#3fa36c'}
              trailColor="#f1e7de"
              size="small"
            />
            {lowStock && (
              <div className="flex items-center gap-1.5 text-[10px] text-[#b36c00]">
                <WarningOutlined />
                残りわずか。在庫は注文完了時に再検証されます。
              </div>
            )}
            {effectiveStock === 0 && (
              <Alert type="warning" showIcon message="この仕様は在庫切れです" className="!text-[11px]" />
            )}
            <div className="grid grid-cols-2 gap-2">
              <Button
                size="large"
                icon={<ShoppingCartOutlined />}
                onClick={handleAddToCart}
                loading={adding}
                disabled={!canBuy}
              >
                カートに入れる
              </Button>
              <Button
                type="primary"
                size="large"
                icon={<ThunderboltOutlined />}
                onClick={openBuy}
                disabled={!canBuy}
              >
                模拟购买
              </Button>
            </div>
            <div className="text-center text-[9px] leading-4 text-[#a28f80]">
              模拟购买会立即创建本地模拟订单并扣减 SQLite 库存。不会产生真实付款或配送。
            </div>
          </div>

          <div className="mt-4 flex flex-wrap gap-2">
            <Tooltip title="在自动化实验室创建监控任务">
              <Button
                size="small"
                type="dashed"
                icon={<ExperimentOutlined />}
                onClick={() => navigate(`/lab?product=${product.id}`)}
              >
                この商品を監視する
              </Button>
            </Tooltip>
            <Button
              size="small"
              type="text"
              onClick={() => navigate(`/race?product=${product.id}`)}
            >
              并发实验中を使用
            </Button>
          </div>
        </section>
      </div>

      <section className="mt-10 card-surface overflow-hidden">
        <Tabs
          defaultActiveKey="description"
          className="px-4 pt-2 sm:px-6"
          items={[
            {
              key: 'description',
              label: '商品説明',
              children: (
                <div className="grid gap-8 pb-6 pt-3 lg:grid-cols-[1.7fr_1fr]">
                  <div>
                    <h3 className="text-sm font-bold text-[#3a2a20]">商品について</h3>
                    <p className="mt-3 text-xs leading-7 text-[#6f5d50]">{product.description_ja}</p>
                    <p className="mt-2 text-xs leading-7 text-[#8f7c6e]">{product.description_zh}</p>
                    <div className="mt-5 grid gap-2 sm:grid-cols-3">
                      {[
                        ['北海道・国産素材', '产地与素材均为虚构设定'],
                        ['模拟库存管理', '全部库存变化均可追溯'],
                        ['ローカル配送', '不调用真实物流或支付'],
                      ].map(([title, text]) => (
                        <div key={title} className="rounded-xl bg-[#faf5ee] p-3">
                          <div className="text-[11px] font-bold text-[#554137]">{title}</div>
                          <div className="mt-1 text-[9px] leading-4 text-[#9c8879]">{text}</div>
                        </div>
                      ))}
                    </div>
                  </div>
                  <div className="rounded-2xl border border-[#ece0d6] p-4">
                    <div className="section-eyebrow">PRODUCT DATA</div>
                    <dl className="mt-3 space-y-3 text-[11px]">
                      {[
                        ['商品コード', product.code],
                        ['SKU', selectedSku?.sku_code ?? '—'],
                        ['カテゴリ', product.category?.name_ja ?? '—'],
                        ['レビュー', `${product.review_count.toLocaleString()} 件（虚构）`],
                        ['ポイント', `${product.points_rate}% 還元`],
                        ['在庫', `${effectiveStock} 件`],
                      ].map(([label, value]) => (
                        <div key={label} className="flex justify-between gap-3 border-b border-dashed border-[#eee2d8] pb-2">
                          <dt className="text-[#9b8778]">{label}</dt>
                          <dd className="text-right font-medium text-[#4e3b30]">{value}</dd>
                        </div>
                      ))}
                    </dl>
                  </div>
                </div>
              ),
            },
            {
              key: 'spec',
              label: '商品仕様',
              children: (
                <div className="pb-6 pt-3">
                  <div className="overflow-hidden rounded-xl border border-[#eee2d7]">
                    {product.skus.map((sku) => (
                      <div
                        key={sku.id}
                        className="grid grid-cols-2 gap-3 border-b border-[#f1e7de] px-4 py-3 text-xs last:border-b-0 sm:grid-cols-4"
                      >
                        <div className="font-medium text-[#4f3b2f]">{sku.spec_ja}</div>
                        <div className="text-[#948071]">{sku.spec_zh}</div>
                        <div className="font-mono text-[#6b5342]">{sku.sku_code}</div>
                        <div className="text-right">
                          <span className="font-bold text-brand-red">{yen(sku.price)}</span>
                          <span className="ml-2 text-[10px] text-[#a18e80]">在庫 {sku.stock}</span>
                        </div>
                      </div>
                    ))}
                  </div>
                  <Alert
                    type="info"
                    showIcon
                    className="mt-4 !text-[11px]"
                    message="规格与价格来自本地 SQLite 的 SKU 记录；管理员可在后台新增或修改。"
                  />
                </div>
              ),
            },
            {
              key: 'shipping',
              label: '配送・返品',
              children: (
                <div className="grid gap-4 pb-6 pt-3 text-xs leading-7 text-[#6f5d50] sm:grid-cols-2">
                  <div className="rounded-xl bg-[#faf6f0] p-4">
                    <h4 className="font-bold text-[#46332a]">
                      <TruckOutlined className="mr-2 text-brand-red" />
                      模拟配送
                    </h4>
                    <p className="mt-2">
                      本平台不调用真实物流。结算金额达到 ¥3,980 时模拟免运费，否则收取 ¥490
                      虚构运费。下单后状态、时间与金额会保存在本地订单记录中。
                    </p>
                  </div>
                  <div className="rounded-xl bg-[#faf6f0] p-4">
                    <h4 className="font-bold text-[#46332a]">
                      <SafetyCertificateOutlined className="mr-2 text-brand-red" />
                      库存与退款
                    </h4>
                    <p className="mt-2">
                      下单时使用原子条件扣减验证库存。订单失败不会扣减库存，并会显示失败原因。
                      若需要重新开始，可运行初始化脚本重置整个本地数据库。
                    </p>
                  </div>
                </div>
              ),
            },
            {
              key: 'reviews',
              label: `レビュー ${product.review_count.toLocaleString()}`,
              children: (
                <div className="pb-6 pt-3">
                  <div className="mb-4 flex items-center gap-5 rounded-2xl bg-[#faf6f0] p-4">
                    <div className="text-center">
                      <div className="font-mono text-4xl font-black text-[#452f24]">
                        {product.rating.toFixed(1)}
                      </div>
                      <Rate disabled allowHalf value={product.rating} className="!text-xs" />
                      <div className="mt-1 text-[9px] text-[#9c8878]">
                        {product.review_count.toLocaleString()} reviews
                      </div>
                    </div>
                    <p className="text-xs leading-6 text-[#7b6657]">
                      レビュー数・評価はローカル架空データです。実際の利用者による評価ではありません。
                    </p>
                  </div>
                  <div className="grid gap-3 md:grid-cols-3">
                    {[
                      ['満足しています', '包装も丁寧で、思っていた通りの商品でした。また購入したいです。'],
                      ['リピート購入', '前回とても良かったので追加購入。発送連絡も早かったです。'],
                      ['シミュレーション用', '自動購入実験の対象として選びました。在庫表示が分かりやすい。'],
                    ].map(([title, body], index) => (
                      <div key={title} className="rounded-xl border border-[#eee2d7] p-4">
                        <Rate disabled value={5 - (index % 2) * 0.5} className="!text-[10px]" />
                        <div className="mt-2 text-xs font-bold text-[#4a352a]">{title}</div>
                        <p className="mt-1.5 text-[10px] leading-5 text-[#927e6f]">{body}</p>
                        <div className="mt-2 text-[9px] text-[#b5a499]">虚构レビュー · デモユーザー</div>
                      </div>
                    ))}
                  </div>
                </div>
              ),
            },
          ]}
        />
      </section>

      {related.length > 0 && (
        <section className="mt-10">
          <div className="mb-4 flex items-end justify-between">
            <div>
              <div className="section-eyebrow">RELATED ITEMS</div>
              <h2 className="section-title mt-1">関連商品</h2>
            </div>
            <Button type="text" onClick={() => navigate('/')}>
              もっと見る
            </Button>
          </div>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
            {related.map((item) => (
              <ProductCard key={item.id} product={item} />
            ))}
          </div>
        </section>
      )}

      <Modal
        open={buyOpen}
        title={
          <div className="flex items-center gap-2">
            <ThunderboltOutlined className="text-brand-red" />
            模拟购买确认
          </div>
        }
        onCancel={() => {
          if (!buying) setBuyOpen(false);
        }}
        footer={
          buyResult?.success
            ? [
                <Button key="orders" onClick={() => navigate('/orders')}>
                  订单を見る
                </Button>,
                <Button
                  key="close"
                  type="primary"
                  onClick={() => {
                    setBuyOpen(false);
                    setBuyResult(null);
                  }}
                >
                  閉じる
                </Button>,
              ]
            : [
                <Button
                  key="cancel"
                  onClick={() => {
                    setBuyOpen(false);
                    setBuyResult(null);
                  }}
                  disabled={buying}
                >
                  キャンセル
                </Button>,
                <Button
                  key="buy"
                  type="primary"
                  loading={buying}
                  onClick={() => void executeBuy()}
                >
                  {buyResult ? '再試行（新規キー）' : '購入を確定する'}
                </Button>,
              ]
        }
      >
        <div className="space-y-4 pt-2">
          {!buyResult && (
            <>
              <div className="flex gap-3 rounded-xl bg-[#faf5ef] p-3">
                <img
                  src={product.image_url}
                  alt={product.name_ja}
                  className="h-20 w-20 rounded-lg object-cover"
                />
                <div className="min-w-0">
                  <div className="line-clamp-2 text-xs font-bold text-[#3e2d23]">{product.name_ja}</div>
                  <div className="mt-1 text-[10px] text-[#927e6f]">
                    {selectedSku?.spec_ja} · {quantity} 点
                  </div>
                  <div className="mt-2 font-mono text-lg font-black text-brand-red">
                    {yen(effectivePrice * quantity + shipping)}
                  </div>
                </div>
              </div>
              <div className="space-y-2 text-[11px] text-[#786558]">
                <div className="flex justify-between">
                  <span>商品小計</span>
                  <span>{yen(effectivePrice * quantity)}</span>
                </div>
                <div className="flex justify-between">
                  <span>模拟送料</span>
                  <span>{shipping === 0 ? '無料' : yen(shipping)}</span>
                </div>
                <div className="flex justify-between border-t border-dashed border-[#e4d5c9] pt-2 font-bold text-[#3b2a20]">
                  <span>模拟支付总额</span>
                  <span>{yen(effectivePrice * quantity + shipping)}</span>
                </div>
              </div>
              <Alert
                type="warning"
                showIcon
                message="这是本地模拟订单"
                description="点击确认后，系统会在同一个 SQLite 事务中扣减库存并写入订单。不会真实扣款、发货或连接日式电商。"
                className="!text-[11px]"
              />
              <div className="text-[9px] text-[#a59182]">
                幂等键：{idempotencyRef.current?.slice(0, 24)}…
              </div>
            </>
          )}

          {buyResult && (
            <>
              <Alert
                type={buyResult.success ? 'success' : 'error'}
                showIcon
                message={buyResult.success ? '模拟购买成功' : '模拟购买失败'}
                description={
                  buyResult.success
                    ? buyResult.message
                    : buyResult.failure_reason || buyResult.message
                }
              />
              {buyResult.order && (
                <div className="rounded-xl border border-[#eee2d7] p-4 text-xs">
                  <div className="flex justify-between">
                    <span className="text-[#907b6c]">订单编号</span>
                    <span className="mono font-bold text-[#443228]">{buyResult.order.order_no}</span>
                  </div>
                  <div className="mt-2 flex justify-between">
                    <span className="text-[#907b6c]">状态</span>
                    <Tag color={buyResult.order.status === 'success' ? 'success' : 'error'}>
                      {buyResult.order.status === 'success' ? '成功' : '失败'}
                    </Tag>
                  </div>
                  <div className="mt-2 flex justify-between">
                    <span className="text-[#907b6c]">创建时间</span>
                    <span>{dateTime(buyResult.order.created_at)}</span>
                  </div>
                  {buyResult.order.failure_reason && (
                    <div className="mt-2 rounded-lg bg-[#fff1f0] p-2 text-[10px] leading-5 text-[#b42318]">
                      {buyResult.order.failure_reason}
                    </div>
                  )}
                </div>
              )}
              {buyResult.replay && (
                <div className="text-[10px] text-[#5d7c3a]">
                  幂等机制命中：没有重复创建订单或重复扣减库存。
                </div>
              )}
            </>
          )}
        </div>
      </Modal>
    </div>
  );
}
