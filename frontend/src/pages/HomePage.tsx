import { useEffect, useMemo, useState } from 'react';
import {
  Alert,
  Button,
  Checkbox,
  Empty,
  Select,
  Skeleton,
  Tag,
} from 'antd';
import {
  ArrowRightOutlined,
  CheckCircleFilled,
  ExperimentOutlined,
  FireOutlined,
  LineChartOutlined,
  ReloadOutlined,
  RocketOutlined,
  SafetyCertificateOutlined,
  SearchOutlined,
  ShoppingOutlined,
  ThunderboltOutlined,
} from '@ant-design/icons';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import ProductCard from '../components/ProductCard';
import SectionHeading from '../components/SectionHeading';
import Countdown from '../components/Countdown';
import { api, errorText } from '../lib/api';
import { SORT_OPTIONS } from '../lib/constants';
import { yen } from '../lib/format';
import type { HomeData, Product, ProductsResponse } from '../lib/types';

export default function HomePage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();
  const [home, setHome] = useState<HomeData | null>(null);
  const [listing, setListing] = useState<ProductsResponse | null>(null);
  const [loadingHome, setLoadingHome] = useState(true);
  const [loadingListing, setLoadingListing] = useState(false);
  const [sort, setSort] = useState('recommended');
  const [inStockOnly, setInStockOnly] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const q = searchParams.get('q') || '';
  const category = searchParams.get('category') || '';
  const flash = searchParams.get('flash') === '1';
  const isListing = Boolean(q || category || flash);
  const categories = home?.categories ?? [];

  const loadHome = async () => {
    setLoadingHome(true);
    setError(null);
    try {
      const data = await api.get<HomeData>('/home');
      setHome(data);
    } catch (err) {
      setError(errorText(err));
    } finally {
      setLoadingHome(false);
    }
  };

  useEffect(() => {
    void loadHome();
  }, []);

  useEffect(() => {
    if (!isListing) return;
    let active = true;
    setLoadingListing(true);
    setError(null);
    const params = new URLSearchParams();
    params.set('limit', '36');
    params.set('sort', sort);
    if (q) params.set('q', q);
    if (category) params.set('category', category);
    if (flash) params.set('flash', 'true');
    if (inStockOnly) params.set('in_stock_only', 'true');
    api
      .get<ProductsResponse>(`/products?${params.toString()}`)
      .then((data) => {
        if (active) setListing(data);
      })
      .catch((err) => {
        if (active) setError(errorText(err));
      })
      .finally(() => {
        if (active) setLoadingListing(false);
      });
    return () => {
      active = false;
    };
  }, [isListing, q, category, flash, sort, inStockOnly]);

  const setCategory = (slug: string) => {
    const next = new URLSearchParams(searchParams);
    if (next.get('category') === slug) next.delete('category');
    else next.set('category', slug);
    setSearchParams(next);
  };

  const currentCategory = useMemo(
    () => categories.find((item) => item.slug === category),
    [categories, category],
  );
  const title = q
    ? `「${q}」の検索結果`
    : flash
      ? 'タイムセール'
      : currentCategory
        ? currentCategory.name_ja
        : '商品一覧';

  if (loadingHome && !home) {
    return (
      <div className="container-page py-8">
        <Skeleton active paragraph={{ rows: 12 }} />
      </div>
    );
  }

  return (
    <div className="pb-4">
      <div className="container-page">
        {error && (
          <Alert
            type="error"
            showIcon
            className="mt-5"
            message="数据加载失败"
            description={error}
            action={
              <Button size="small" icon={<ReloadOutlined />} onClick={() => void loadHome()}>
                重试
              </Button>
            }
          />
        )}

        {!isListing && home && (
          <>
            <section className="mt-5 grid gap-4 lg:grid-cols-[1.63fr_1fr]">
              <div className="hero-surface p-6 sm:p-9 lg:p-11">
                <span className="hero-ghost">桜</span>
                <div className="relative z-10 max-w-[560px]">
                  <div className="hero-kicker">
                    <span className="live-dot" />
                    LOCAL AUTOMATION PLAYGROUND
                  </div>
                  <h1 className="hero-title mt-5 text-[36px] leading-[1.14] sm:text-[50px]">
                    欲しい瞬間を、
                    <br />
                    見逃さない。
                  </h1>
                  <p className="mt-4 max-w-[460px] text-[13px] leading-7 text-[#f1d8ca]/85">
                    商品を探す、在庫を監視する、その一瞬を検証する。
                    日本ECの流れを再現したローカル実験場で、
                    自動購入と同時購買の仕組みを観察できます。
                  </p>

                  <div className="mt-6 flex flex-wrap items-center gap-3">
                    <Button
                      type="primary"
                      size="large"
                      icon={<ShoppingOutlined />}
                      onClick={() => navigate(home.hero ? `/product/${home.hero.id}` : '/?category=hobby')}
                    >
                      注目商品を見る
                    </Button>
                    <Button
                      size="large"
                      ghost
                      className="!border-white/35 !text-white hover:!border-white"
                      icon={<ExperimentOutlined />}
                      onClick={() => navigate('/lab')}
                    >
                      自動化実験へ
                    </Button>
                  </div>

                  <div className="mt-8 grid max-w-[500px] grid-cols-3 divide-x divide-white/15 border-t border-white/15 pt-5">
                    {[
                      ['ATOMIC STOCK', '原子库存扣减'],
                      ['0.1s STREAM', 'WebSocket 推送'],
                      ['100 BOTS', '并发竞争验证'],
                    ].map(([en, zh]) => (
                      <div key={en} className="px-3 first:pl-0">
                        <div className="font-mono text-[10px] font-bold tracking-[0.1em] text-[#ffd2bd]">
                          {en}
                        </div>
                        <div className="mt-1 text-[10px] text-white/50">{zh}</div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>

              <div className="relative">
                {home.hero ? (
                  <div className="hero-image-wrap flex h-full flex-col overflow-hidden p-3.5">
                    <Link to={`/product/${home.hero.id}`} className="block overflow-hidden rounded-[18px]">
                      <img
                        src={home.hero.image_url}
                        alt={home.hero.name_ja}
                        className="h-[230px] w-full object-cover sm:h-[290px] lg:h-[285px] xl:h-[310px]"
                      />
                    </Link>
                    <div className="flex flex-1 flex-col px-2 pb-1 pt-3.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="section-eyebrow">EDITOR'S PICK</span>
                        <span className="text-[10px] font-semibold text-[#9b8779]">
                          {home.hero.category?.name_ja}
                        </span>
                      </div>
                      <h2 className="mt-1.5 line-clamp-2 text-[16px] font-bold leading-6 text-[#2d1e17]">
                        {home.hero.name_ja}
                      </h2>
                      <div className="mt-1 flex items-center gap-2 text-[10px] text-[#8f7a6a]">
                        <span>{home.hero.shop_name}</span>
                        <span>★ {home.hero.rating.toFixed(1)}</span>
                      </div>
                      <div className="mt-auto flex items-end justify-between gap-2 pt-3">
                        <div>
                          <div className="text-[9px] font-semibold text-[#a18d7d]">
                            販売価格 · LIVE STOCK {home.store_stats.total_stock}
                          </div>
                          <div className="card-price">{yen(home.hero.price)}</div>
                        </div>
                        <Tag
                          color={
                            home.hero.stock === 0
                              ? 'default'
                              : home.hero.stock <= 5
                                ? 'warning'
                                : 'success'
                          }
                          className="!m-0 !rounded-full !px-2.5"
                        >
                          {home.hero.stock === 0
                            ? '在庫切れ'
                            : `在庫 ${home.hero.stock} 点`}
                        </Tag>
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="soft-panel grid h-full min-h-[300px] place-items-center text-sm text-[#8e7a6a]">
                    暂无推荐商品
                  </div>
                )}
              </div>
            </section>

            <section className="mt-5 grid grid-cols-2 gap-2.5 sm:grid-cols-4 lg:grid-cols-8">
              {home.categories.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setCategory(item.slug)}
                  className="group flex items-center gap-2.5 rounded-2xl border border-[#eaded3] bg-white/70 px-3 py-3 text-left transition hover:-translate-y-0.5 hover:border-[#e4b9b1] hover:bg-white"
                >
                  <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-[#fbf1e8] text-lg">
                    {item.icon}
                  </span>
                  <span className="min-w-0">
                    <span className="block truncate text-[11px] font-bold text-[#4c3930] group-hover:text-brand-red">
                      {item.name_ja}
                    </span>
                    <span className="block text-[9px] text-[#aa9788]">
                      {item.product_count ?? 0} 商品
                    </span>
                  </span>
                </button>
              ))}
            </section>

            <section className="mt-12" id="time-sale">
              <SectionHeading
                eyebrow="TIME SALE / 限时特卖"
                title="今だけの、出会い。"
                description="虚构限时促销。倒计时结束后前端会显示终止状态；商品与价格完全来自本地数据库。"
                action={
                  <div className="flex items-center gap-3">
                    <Countdown endAt={home.flash_sale_ends_at} />
                    <Link to="/?flash=1" className="hidden text-xs font-semibold text-brand-red sm:block">
                      すべて見る <ArrowRightOutlined />
                    </Link>
                  </div>
                }
              />
              {home.flash_sale.length ? (
                <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
                  {home.flash_sale.slice(0, 4).map((product) => (
                    <ProductCard key={product.id} product={product} />
                  ))}
                </div>
              ) : (
                <Empty description="当前没有限时特卖商品" />
              )}
            </section>

            <section className="mt-12 grid gap-8 lg:grid-cols-[1fr_330px]">
              <div>
                <SectionHeading
                  eyebrow="FEATURED / 本日のおすすめ"
                  title="選ばれた、いいもの。"
                  action={
                    <Link to="/?category=food" className="text-xs font-semibold text-brand-red">
                      人気カテゴリへ
                    </Link>
                  }
                />
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                  {home.featured.slice(0, 6).map((product) => (
                    <ProductCard key={product.id} product={product} />
                  ))}
                </div>
              </div>

              <aside className="soft-panel flex h-fit flex-col p-5">
                <div className="flex items-center justify-between">
                  <div>
                    <div className="section-eyebrow">RANKING</div>
                    <h2 className="mt-1 font-serif text-xl font-bold text-[#2f211a]">人気ランキング</h2>
                  </div>
                  <FireOutlined className="text-xl text-brand-orange" />
                </div>
                <div className="mt-4 divide-y divide-[#eee3d9]">
                  {home.ranking.map((item, index) => (
                    <Link
                      key={item.id}
                      to={`/product/${item.id}`}
                      className="group flex items-center gap-3 py-3 first:pt-0"
                    >
                      <span className={`rank-number ${index < 3 ? 'top' : ''}`}>{index + 1}</span>
                      <img
                        src={item.image_url}
                        alt={item.name_ja}
                        className="h-12 w-12 shrink-0 rounded-lg object-cover"
                      />
                      <div className="min-w-0 flex-1">
                        <div className="line-clamp-2 text-[11px] font-bold leading-5 text-[#423027] group-hover:text-brand-red">
                          {item.name_ja}
                        </div>
                        <div className="mt-0.5 text-[11px] font-extrabold text-brand-red">
                          {yen(item.price)}
                        </div>
                      </div>
                    </Link>
                  ))}
                </div>
                <div className="mt-4 rounded-xl bg-[#fff4e9] p-3 text-[10px] leading-5 text-[#85634f]">
                  <SafetyCertificateOutlined className="mr-1.5 text-brand-orange" />
                  排行榜依据本地种子数据的评论数排序，不使用真实平台数据。
                </div>
              </aside>
            </section>

            <section className="mt-12">
              <SectionHeading
                eyebrow="NEW ARRIVALS"
                title="新着商品"
                description="新商品与库存变动会通过后端接口刷新，可加入购物车或进入商品页选择 SKU。"
                action={
                  <Link to="/?category=hobby" className="text-xs font-semibold text-brand-red">
                    新着をさらに見る <ArrowRightOutlined />
                  </Link>
                }
              />
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
                {home.new_arrivals.map((product) => (
                  <ProductCard key={product.id} product={product} />
                ))}
              </div>
            </section>

            <section className="relative mt-12 overflow-hidden rounded-[26px] bg-[#211611] p-7 text-white sm:p-10">
              <div className="absolute -right-8 -top-10 h-44 w-44 rounded-full border border-white/10" />
              <div className="absolute right-20 top-16 h-24 w-24 rounded-full border border-white/[0.06]" />
              <div className="relative z-10 grid gap-8 lg:grid-cols-[1.1fr_1fr] lg:items-center">
                <div>
                  <div className="section-eyebrow !text-[#f9b49e]">AUTOMATION RESEARCH</div>
                  <h2 className="mt-3 max-w-xl font-serif text-3xl font-bold leading-tight sm:text-[38px]">
                    「買えるはず」を、
                    <br />
                    実験で確かめる。
                  </h2>
                  <p className="mt-4 max-w-xl text-xs leading-6 text-white/55">
                    库存监控、自动决策、原子扣减、并发队列。所有数据在本地 SQLite 中真实变化，
                    每一次成功与失败都能在事件日志和订单里追溯。
                  </p>
                  <div className="mt-6 flex flex-wrap gap-3">
                    <Button type="primary" icon={<RocketOutlined />} onClick={() => navigate('/race')}>
                      并发抢购实验
                    </Button>
                    <Button
                      ghost
                      className="!border-white/25 !text-white"
                      icon={<LineChartOutlined />}
                      onClick={() => navigate('/dashboard')}
                    >
                      实时监控面板
                    </Button>
                  </div>
                </div>
                <div className="grid grid-cols-3 gap-2">
                  {[
                    { label: '模拟商品', value: home.store_stats.products, icon: <ShoppingOutlined /> },
                    { label: '活跃 SKU', value: home.store_stats.skus, icon: <CheckCircleFilled /> },
                    { label: '成功订单', value: home.store_stats.orders, icon: <ThunderboltOutlined /> },
                  ].map((item) => (
                    <div key={item.label} className="rounded-2xl border border-white/10 bg-white/[0.04] p-3.5">
                      <div className="text-white/35">{item.icon}</div>
                      <div className="mt-4 font-mono text-2xl font-black">{item.value}</div>
                      <div className="mt-1 text-[10px] text-white/45">{item.label}</div>
                    </div>
                  ))}
                  <div className="col-span-3 rounded-2xl border border-dashed border-white/15 p-3 text-[10px] leading-5 text-white/40">
                    <span className="live-dot mr-1.5" />
                    实时事件通过 WebSocket 推送。购物车的库存校验与下单事务在点击结算时执行。
                  </div>
                </div>
              </div>
            </section>
          </>
        )}

        {isListing && (
          <section className="py-7">
            <div className="mb-5 flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
              <div>
                <div className="section-eyebrow mb-1.5">SEARCH RESULTS</div>
                <h1 className="section-title">{title}</h1>
                <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-brand-muted">
                  {q && (
                    <Tag color="red" closable onClose={() => {
                      const next = new URLSearchParams(searchParams);
                      next.delete('q');
                      setSearchParams(next);
                    }}>
                      検索: {q}
                    </Tag>
                  )}
                  {flash && (
                    <Tag color="orange" closable onClose={() => {
                      const next = new URLSearchParams(searchParams);
                      next.delete('flash');
                      setSearchParams(next);
                    }}>
                      タイムセール
                    </Tag>
                  )}
                  <span>{listing ? `${listing.total} 件の商品` : '読み込み中…'}</span>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-3">
                <Checkbox checked={inStockOnly} onChange={(event) => setInStockOnly(event.target.checked)}>
                  在庫ありのみ
                </Checkbox>
                <Select
                  value={sort}
                  options={SORT_OPTIONS}
                  onChange={setSort}
                  style={{ width: 190 }}
                  className="text-xs"
                />
                <Button icon={<SearchOutlined />} onClick={() => navigate('/')}>
                  トップへ
                </Button>
              </div>
            </div>

            <div className="mb-5 flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => {
                  const next = new URLSearchParams(searchParams);
                  next.delete('category');
                  setSearchParams(next);
                }}
                className={`category-chip border !border-[#e8dad0] ${!category ? 'active' : ''}`}
              >
                すべて
              </button>
              {categories.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setCategory(item.slug)}
                  className={`category-chip border !border-[#e8dad0] ${category === item.slug ? 'active' : ''}`}
                >
                  {item.icon} {item.name_ja}
                </button>
              ))}
            </div>

            {loadingListing ? (
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
                {Array.from({ length: 8 }).map((_, index) => (
                  <div className="card-surface p-3" key={index}>
                    <Skeleton.Image active className="!h-40 !w-full" />
                    <Skeleton active paragraph={{ rows: 3 }} className="mt-3" />
                  </div>
                ))}
              </div>
            ) : listing?.items.length ? (
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
                {listing.items.map((product) => (
                  <ProductCard key={product.id} product={product} />
                ))}
              </div>
            ) : (
              <div className="soft-panel py-16">
                <Empty description={`「${q || title}」に一致する商品はありませんでした`}>
                  <Button type="primary" onClick={() => navigate('/')}>
                    全商品を見る
                  </Button>
                </Empty>
              </div>
            )}
          </section>
        )}
      </div>
    </div>
  );
}
