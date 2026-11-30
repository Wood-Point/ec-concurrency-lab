import {
  ApiOutlined,
  ExperimentOutlined,
  GithubOutlined,
  SafetyCertificateOutlined,
} from '@ant-design/icons';
import { Link } from 'react-router-dom';

export default function SiteFooter() {
  return (
    <footer className="footer-surface mt-16">
      <div className="container-page grid gap-10 py-12 md:grid-cols-[1.6fr_1fr_1fr_1fr]">
        <div>
          <div className="flex items-center gap-3">
            <span className="grid h-10 w-10 place-items-center rounded-xl bg-[#c62828] font-serif text-xl font-bold text-white">
              桜
            </span>
            <div>
              <div className="text-lg font-extrabold tracking-tight text-white">Sakura Mart</div>
              <div className="text-[9px] font-bold tracking-[0.22em] text-white/35">
                LOCAL E-COMMERCE RESEARCH
              </div>
            </div>
          </div>
          <p className="mt-5 max-w-md text-xs leading-6 text-white/50">
            日式电商风格的本地并发实验平台。用于研究库存监控、自动采购、并发争抢、
            数据库事务与请求幂等性。所有商品与交易均为虚构数据。
          </p>
          <div className="mt-5 inline-flex items-center gap-2 rounded-full border border-white/10 px-3 py-1.5 text-[10px] text-white/55">
            <SafetyCertificateOutlined />
            0 真实订单 · 0 真实支付 · 0 外部账号
          </div>
        </div>

        <div>
          <div className="mb-4 text-xs font-bold tracking-widest text-white/40">AUTOMATION</div>
          <div className="flex flex-col gap-3 text-xs text-white/65">
            <Link to="/lab">库存监控与自动购买</Link>
            <Link to="/race">并发抢购实验</Link>
            <Link to="/experiments">实验 A / B / C / D</Link>
            <Link to="/dashboard">实时可视化管理</Link>
          </div>
        </div>

        <div>
          <div className="mb-4 text-xs font-bold tracking-widest text-white/40">STORE</div>
          <div className="flex flex-col gap-3 text-xs text-white/65">
            <Link to="/">商品首页</Link>
            <Link to="/cart">购物车</Link>
            <Link to="/orders">模拟订单</Link>
            <Link to="/admin">后台管理</Link>
          </div>
        </div>

        <div>
          <div className="mb-4 text-xs font-bold tracking-widest text-white/40">DEVELOPMENT</div>
          <div className="flex flex-col gap-3 text-xs text-white/65">
            <a href="/docs" target="_blank" rel="noreferrer">
              <ApiOutlined className="mr-1.5" />
              FastAPI Swagger
            </a>
            <Link to="/experiments">
              <ExperimentOutlined className="mr-1.5" />
              可重复实验
            </Link>
            <span>
              <GithubOutlined className="mr-1.5" />
              本地离线运行
            </span>
          </div>
        </div>
      </div>
      <div className="border-t border-white/[0.07]">
        <div className="container-page flex flex-col gap-2 py-5 text-[10px] text-white/35 sm:flex-row sm:items-center sm:justify-between">
          <span>© 2026 Sakura Mart Simulation. 虚构项目，与任何真实电商平台无关。</span>
          <span className="mono">FASTAPI · SQLALCHEMY · SQLITE · REACT · WEBSOCKET</span>
        </div>
      </div>
    </footer>
  );
}
