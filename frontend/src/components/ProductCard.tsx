import { useState } from 'react';
import { App, Button, Rate, Tag, Tooltip } from 'antd';
import {
  ClockCircleOutlined,
  ShoppingCartOutlined,
  ShopOutlined,
  ThunderboltOutlined,
} from '@ant-design/icons';
import { Link, useNavigate } from 'react-router-dom';
import { api, errorText } from '../lib/api';
import { yen } from '../lib/format';
import type { Product } from '../lib/types';
import { useShop } from '../context/ShopContext';

interface Props {
  product: Product;
  compact?: boolean;
}

export default function ProductCard({ product, compact = false }: Props) {
  const navigate = useNavigate();
  const { refreshCart } = useShop();
  const { message } = App.useApp();
  const [adding, setAdding] = useState(false);
  const activeSkus = product.skus.filter((sku) => sku.is_active);
  const firstAvailable = activeSkus.find((sku) => sku.stock > 0);
  const soldOut = !firstAvailable;
  const lowStock = !soldOut && product.stock <= 5;
  const canQuickAdd = activeSkus.length === 1 && !!firstAvailable;

  const handleCart = async () => {
    if (soldOut) return;
    if (!canQuickAdd) {
      navigate(`/product/${product.id}`);
      return;
    }
    setAdding(true);
    try {
      await api.post('/cart/items', { sku_id: firstAvailable.id, quantity: 1 });
      await refreshCart();
      message.success('カートに追加しました');
    } catch (error) {
      message.error(errorText(error));
    } finally {
      setAdding(false);
    }
  };

  return (
    <article className={`product-card ${compact ? 'min-w-0' : ''}`}>
      <Link to={`/product/${product.id}`} className="block">
        <div className="product-art-wrap">
          <img src={product.image_url} alt={product.name_ja} loading="lazy" />
          <div className="tag-stack">
            {product.is_flash_sale && (
              <span className="mini-tag bg-[#ffd76a] text-[#55380d]">
                <ClockCircleOutlined className="mr-1" />
                TIME SALE
              </span>
            )}
            {product.is_featured && (
              <span className="mini-tag bg-[#c62828] text-white">注目</span>
            )}
            {soldOut && <span className="mini-tag bg-[#2d221d] text-white">SOLD OUT</span>}
          </div>
          <div className="absolute bottom-2 right-2 rounded-md bg-white/88 px-2 py-1 text-[10px] font-bold text-[#5b4a3e] shadow-sm backdrop-blur">
            <span
              className="stock-dot"
              style={{ background: soldOut ? '#c0b4aa' : lowStock ? '#e08b27' : '#3fa36c' }}
            />
            {soldOut ? '在庫切れ' : lowStock ? `残り ${product.stock} 点` : '在庫あり'}
          </div>
        </div>
      </Link>

      <div className="flex flex-1 flex-col p-3.5">
        <div className="mb-1.5 flex items-center gap-1.5 text-[10px] text-[#9d8a7c]">
          <ShopOutlined />
          <span className="truncate">{product.shop_name}</span>
          <span className="ml-auto shrink-0 rounded bg-[#f6f1eb] px-1.5 py-0.5 font-medium text-[#8c7768]">
            {product.category?.name_ja ?? 'イチバ'}
          </span>
        </div>
        <Link to={`/product/${product.id}`}>
          <h3 className="line-clamp-2 min-h-[38px] text-[13px] font-bold leading-[1.5] text-[#32251e] hover:text-brand-red">
            {product.name_ja}
          </h3>
        </Link>
        <div className="mt-1 line-clamp-1 text-[10px] text-[#a18f81]">{product.name_zh}</div>

        <div className="mt-2 flex items-center gap-1.5">
          <Rate disabled allowHalf value={product.rating} className="!text-[10px]" />
          <span className="text-[10px] text-[#9b8778]">
            {product.rating.toFixed(1)}（{product.review_count.toLocaleString()}）
          </span>
        </div>

        <div className="mt-auto flex items-end justify-between gap-2 pt-3">
          <div>
            <div className="flex items-baseline gap-1">
              <span className="card-price">{yen(product.price)}</span>
              <span className="text-[9px] text-[#9a897c]">税込</span>
            </div>
            <div className="mt-0.5 text-[10px] text-[#b06a5f]">
              <ThunderboltOutlined className="mr-0.5" />
              {product.point_reward}ポイント還元
            </div>
          </div>
          <Tooltip title={canQuickAdd ? 'カートに追加' : '规格を選択して購入'}>
            <Button
              type="primary"
              size="small"
              shape="circle"
              icon={<ShoppingCartOutlined />}
              loading={adding}
              disabled={soldOut}
              onClick={handleCart}
              aria-label={canQuickAdd ? '加入购物车' : '选择规格'}
            />
          </Tooltip>
        </div>
      </div>
    </article>
  );
}
