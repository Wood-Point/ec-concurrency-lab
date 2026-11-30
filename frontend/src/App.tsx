import { useEffect } from 'react';
import { Button, Result } from 'antd';
import { Link, Route, Routes, useLocation } from 'react-router-dom';
import { ShopProvider } from './context/ShopContext';
import { LiveProvider } from './context/LiveContext';
import SiteHeader from './components/SiteHeader';
import SiteFooter from './components/SiteFooter';
import HomePage from './pages/HomePage';
import ProductPage from './pages/ProductPage';
import CartPage from './pages/CartPage';
import OrdersPage from './pages/OrdersPage';
import LabPage from './pages/LabPage';
import RacePage from './pages/RacePage';
import ExperimentsPage from './pages/ExperimentsPage';
import DashboardPage from './pages/DashboardPage';
import AdminPage from './pages/AdminPage';

const pageTitles: Record<string, string> = {
  '/': 'Sakura Mart — 日式电商并发实验平台',
  '/cart': '购物车 — Sakura Mart',
  '/orders': '模拟订单 — Sakura Mart',
  '/lab': '库存监控实验 — Sakura Mart',
  '/race': '并发抢购实验 — Sakura Mart',
  '/experiments': '可重复实验 A-D — Sakura Mart',
  '/dashboard': '实时监控面板 — Sakura Mart',
  '/admin': '模拟后台 — Sakura Mart',
};

function ScrollAndTitle() {
  const location = useLocation();
  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'smooth' });
    const base = location.pathname.startsWith('/product/') ? '商品详情 — Sakura Mart' : undefined;
    document.title = base ?? pageTitles[location.pathname] ?? 'Sakura Mart';
  }, [location.pathname]);
  return null;
}

function NotFound() {
  return (
    <div className="container-page py-20">
      <Result
        status="404"
        title="ページが見つかりません"
        subTitle="这个模拟页面不存在，或路径已被移动。"
        extra={
          <Link to="/">
            <Button type="primary">返回商城首页</Button>
          </Link>
        }
      />
    </div>
  );
}

export default function App() {
  return (
    <ShopProvider>
      <LiveProvider>
        <ScrollAndTitle />
        <div className="flex min-h-screen flex-col">
          <SiteHeader />
          <main className="flex-1">
            <Routes>
              <Route path="/" element={<HomePage />} />
              <Route path="/product/:id" element={<ProductPage />} />
              <Route path="/cart" element={<CartPage />} />
              <Route path="/orders" element={<OrdersPage />} />
              <Route path="/lab" element={<LabPage />} />
              <Route path="/race" element={<RacePage />} />
              <Route path="/experiments" element={<ExperimentsPage />} />
              <Route path="/dashboard" element={<DashboardPage />} />
              <Route path="/admin" element={<AdminPage />} />
              <Route path="*" element={<NotFound />} />
            </Routes>
          </main>
          <SiteFooter />
        </div>
      </LiveProvider>
    </ShopProvider>
  );
}
