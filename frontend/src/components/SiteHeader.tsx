import { useEffect, useState } from 'react';
import {
  Avatar,
  Badge,
  Button,
  Dropdown,
  Select,
  Space,
  Tooltip,
} from 'antd';
import {
  AppstoreOutlined,
  BarChartOutlined,
  ExperimentOutlined,
  FireOutlined,
  HomeOutlined,
  MenuOutlined,
  ReloadOutlined,
  SearchOutlined,
  ShoppingCartOutlined,
  ShoppingOutlined,
  ThunderboltOutlined,
  UserOutlined,
} from '@ant-design/icons';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useShop } from '../context/ShopContext';
import { useLive } from '../context/LiveContext';
import { NAV_ITEMS } from '../lib/constants';

export default function SiteHeader() {
  const {
    users,
    currentUser,
    setCurrentUser,
    categories,
    cartCount,
    usersLoading,
  } = useShop();
  const { status, latencyMs, reconnect } = useLive();
  const navigate = useNavigate();
  const location = useLocation();
  const [search, setSearch] = useState('');
  const [searchFocused, setSearchFocused] = useState(false);

  useEffect(() => {
    if (location.pathname === '/') {
      setSearch(new URLSearchParams(location.search).get('q') || '');
    }
  }, [location.pathname, location.search]);

  const submitSearch = () => {
    const value = search.trim();
    navigate(value ? `/?q=${encodeURIComponent(value)}` : '/');
  };

  const activeCategory = new URLSearchParams(location.search).get('category');
  const statusLabel =
    status === 'open' ? 'LIVE' : status === 'connecting' ? '接続中' : 'OFFLINE';

  return (
    <header className="sticky top-0 z-40">
      <div className="utility-bar">
        <div className="container-page flex min-h-[32px] items-center justify-between gap-4">
          <div className="flex min-w-0 items-center gap-2">
            <span className="inline-flex items-center gap-1.5 font-bold tracking-wide">
              <span className={`live-dot ${status === 'open' ? '' : status}`} />
              LOCAL SIMULATION
            </span>
            <span className="hidden text-white/45 sm:inline">|</span>
            <span className="hidden truncate text-white/65 sm:inline">
              全データ虚构 · 真实网络关闭 · 不产生支付
            </span>
          </div>
          <div className="hidden items-center gap-4 lg:flex">
            {NAV_ITEMS.map((item) => (
              <Link
                key={item.to}
                to={item.to}
                className={`utility-link ${location.pathname === item.to ? 'font-bold opacity-100' : ''}`}
              >
                {item.label}
              </Link>
            ))}
          </div>
          <div className="flex shrink-0 items-center gap-3">
            <button
              type="button"
              className="utility-link"
              onClick={reconnect}
              title="重新连接 WebSocket"
            >
              <span className={`live-dot ${status === 'open' ? '' : status}`} />
              {statusLabel}
              {latencyMs !== null && status === 'open' && (
                <span className="text-white/55">{latencyMs}ms</span>
              )}
            </button>
          </div>
        </div>
      </div>

      <div className="site-header">
        <div className="container-page flex items-center gap-4 py-4 lg:gap-7">
          <Link to="/" className="brand-lockup" aria-label="Sakura Mart 首页">
            <span className="brand-mark">桜</span>
            <span>
              <span className="brand-wordmark block">Sakura Mart</span>
              <span className="brand-tagline">SIMULATION MARKET</span>
            </span>
          </Link>

          <div className="hidden min-w-0 flex-1 lg:block">
            <div className="search-shell">
              <input
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') submitSearch();
                }}
                onFocus={() => setSearchFocused(true)}
                onBlur={() => setSearchFocused(false)}
                placeholder="商品名・ショップ名・商品コードで検索（模拟商城）"
                aria-label="搜索商品"
              />
              <button type="button" onClick={submitSearch}>
                <SearchOutlined className="mr-1" />
                検索
              </button>
            </div>
            {searchFocused && (
              <div className="search-hint">
                <span>试着搜索：</span>
                {['ほたて', 'NEBULA', 'リリィ', '玄米'].map((term) => (
                  <button
                    key={term}
                    type="button"
                    className="hover:text-brand-red"
                    onMouseDown={(event) => event.preventDefault()}
                    onClick={() => navigate(`/?q=${encodeURIComponent(term)}`)}
                  >
                    {term}
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="ml-auto flex items-center gap-1 sm:gap-3">
            <Dropdown
              trigger={['click']}
              menu={{
                items: [
                  { key: 'home', label: <Link to="/">ホーム / 首页</Link> },
                  { key: 'cart', label: <Link to="/cart">カート / 购物车</Link> },
                  { key: 'orders', label: <Link to="/orders">注文履歴 / 订单</Link> },
                  { key: 'lab', label: <Link to="/lab">自動化ラボ</Link> },
                  { key: 'race', label: <Link to="/race">競争アリーナ</Link> },
                  { key: 'experiment', label: <Link to="/experiments">実証実験 A-D</Link> },
                  { key: 'dashboard', label: <Link to="/dashboard">ライブ管制</Link> },
                  { key: 'admin', label: <Link to="/admin">管理画面</Link> },
                  { type: 'divider' },
                  {
                    key: 'user-label',
                    label: <span className="text-[9px] text-[#a18d7d]">模拟用户切换</span>,
                    disabled: true,
                  },
                  ...users.map((user) => ({
                    key: `user-${user.id}`,
                    label: (
                      <span className="flex items-center gap-2">
                        <span
                          className="inline-block h-2 w-2 rounded-full"
                          style={{ background: user.avatar_color }}
                        />
                        {user.display_name}
                        {user.is_admin ? (
                          <span className="ml-1 text-[8px] text-[#b7a294]">admin</span>
                        ) : null}
                      </span>
                    ),
                    onClick: () => setCurrentUser(user),
                  })),
                  { type: 'divider' },
                  {
                    key: 'docs',
                    label: (
                      <a href="/docs" target="_blank" rel="noreferrer">
                        API Docs
                      </a>
                    ),
                  },
                ],
              }}
            >
              <button className="header-action lg:hidden" type="button" aria-label="实验菜单">
                <MenuOutlined />
                メニュー
              </button>
            </Dropdown>

            <Link to="/orders" className="header-action hidden sm:inline-flex">
              <ShoppingOutlined />
              注文履歴
            </Link>

            <Link to="/cart" className="header-action">
              <Badge
                count={cartCount}
                size="small"
                color="#e5004f"
                offset={[6, -2]}
                className="header-cart-badge"
              >
                <ShoppingCartOutlined />
              </Badge>
              カート
            </Link>

            <div className="ml-1 hidden items-center gap-2 border-l border-[#eee2d7] pl-3 sm:flex">
              <Avatar
                size={32}
                style={{ background: currentUser?.avatar_color || '#c62828', fontSize: 13 }}
              >
                {currentUser?.display_name?.slice(0, 1) || <UserOutlined />}
              </Avatar>
              <div className="hidden xl:block">
                <div className="text-[10px] font-semibold tracking-wide text-[#9d8979]">
                  デモユーザー
                </div>
                <Select
                  size="small"
                  variant="borderless"
                  loading={usersLoading}
                  value={currentUser?.id}
                  options={users.map((user) => ({
                    value: user.id,
                    label: user.display_name,
                  }))}
                  onChange={(value) => {
                    const selected = users.find((user) => user.id === value);
                    if (selected) setCurrentUser(selected);
                  }}
                  popupMatchSelectWidth={160}
                  className="min-w-[102px] text-xs font-bold"
                />
              </div>
              <Tooltip title="切换模拟用户后，购物车与订单会切换到该用户">
                <AppstoreOutlined className="text-[#a39184] xl:hidden" />
              </Tooltip>
            </div>
          </div>
        </div>

        <div className="block px-4 pb-3 lg:hidden">
          <div className="search-shell">
            <input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter') submitSearch();
              }}
              placeholder="商品名・ショップ名で検索"
              aria-label="搜索商品"
            />
            <button type="button" onClick={submitSearch} aria-label="搜索">
              <SearchOutlined />
            </button>
          </div>
        </div>

        <div className="border-t border-[#f1e8df]">
          <div className="container-page flex items-center gap-3 py-2">
            <Link
              to="/"
              className={`category-chip shrink-0 ${location.pathname === '/' && !activeCategory ? 'active' : ''}`}
            >
              <HomeOutlined />
              ホーム
            </Link>
            <div className="category-scroller flex-1">
              {categories.map((category) => (
                <button
                  key={category.id}
                  type="button"
                  className={`category-chip ${activeCategory === category.slug ? 'active' : ''}`}
                  onClick={() => navigate(`/?category=${category.slug}`)}
                >
                  <span aria-hidden>{category.icon}</span>
                  {category.name_ja}
                </button>
              ))}
              <Link to="/?flash=1" className="category-chip shrink-0">
                <FireOutlined className="text-brand-orange" />
                タイムセール
              </Link>
            </div>
            <Space size={4} className="hidden xl:flex">
              <Tooltip title="库存监控与自动购买实验">
                <Button
                  size="small"
                  type={location.pathname === '/lab' ? 'primary' : 'text'}
                  icon={<ExperimentOutlined />}
                  onClick={() => navigate('/lab')}
                >
                  自動化
                </Button>
              </Tooltip>
              <Tooltip title="多机器人并发抢购">
                <Button
                  size="small"
                  type={location.pathname === '/race' ? 'primary' : 'text'}
                  icon={<ThunderboltOutlined />}
                  onClick={() => navigate('/race')}
                >
                  競争
                </Button>
              </Tooltip>
              <Tooltip title="实时监控面板">
                <Button
                  size="small"
                  type={location.pathname === '/dashboard' ? 'primary' : 'text'}
                  icon={<BarChartOutlined />}
                  onClick={() => navigate('/dashboard')}
                >
                  管制
                </Button>
              </Tooltip>
            </Space>
          </div>
        </div>
      </div>
    </header>
  );
}
