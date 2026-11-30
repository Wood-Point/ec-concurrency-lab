"""Public catalog, users, and storefront summary endpoints."""

from __future__ import annotations

from typing import Annotated, Any

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from ..database import get_session
from ..deps import get_current_user
from ..models import Category, Order, Product, Sku, User
from ..serializers import (
    category_out,
    product_out,
    sku_out,
    user_out,
)
from ..utils import to_iso

router = APIRouter(tags=["storefront"])


async def _all_active_products(session: AsyncSession) -> list[Product]:
    result = await session.execute(
        select(Product).where(Product.is_active.is_(True)).order_by(Product.id)
    )
    return list(result.scalars().unique().all())


@router.get("/categories")
async def list_categories(
    session: Annotated[AsyncSession, Depends(get_session)],
) -> dict[str, Any]:
    categories = (
        await session.execute(select(Category).order_by(Category.sort_order))
    ).scalars().all()
    counts = dict(
        (
            await session.execute(
                select(Product.category_id, func.count(Product.id))
                .where(Product.is_active.is_(True))
                .group_by(Product.category_id)
            )
        ).all()
    )
    return {
        "items": [
            category_out(category, int(counts.get(category.id, 0)))
            for category in categories
        ]
    }


@router.get("/home")
async def home(
    session: Annotated[AsyncSession, Depends(get_session)],
) -> dict[str, Any]:
    categories = (
        await session.execute(select(Category).order_by(Category.sort_order))
    ).scalars().all()
    products = await _all_active_products(session)
    products_by_cat: dict[int, int] = {}
    for product in products:
        products_by_cat[product.category_id] = products_by_cat.get(product.category_id, 0) + 1

    featured = [product for product in products if product.is_featured]
    featured.sort(key=lambda p: (p.rating, p.review_count), reverse=True)
    flash = [product for product in products if product.is_flash_sale]
    flash.sort(key=lambda p: p.rating, reverse=True)
    ranking = sorted(products, key=lambda p: (p.review_count, p.rating), reverse=True)[:6]
    newest = sorted(products, key=lambda p: p.created_at, reverse=True)[:8]
    hero = next((p for p in featured if p.code == "GAME-NEBULA-X"), featured[0] if featured else None)
    flash_ends = max(
        (p.flash_sale_ends_at for p in flash if p.flash_sale_ends_at), default=None
    )
    sku_count = int(
        await session.scalar(
            select(func.count(Sku.id)).where(Sku.is_active.is_(True))
        )
        or 0
    )
    order_count = int(
        await session.scalar(
            select(func.count(Order.id)).where(Order.status == "success")
        )
        or 0
    )
    total_stock = sum(
        sku.stock for product in products for sku in product.skus if sku.is_active
    )
    return {
        "categories": [
            category_out(category, int(products_by_cat.get(category.id, 0)))
            for category in categories
        ],
        "featured": [product_out(p) for p in featured[:8]],
        "flash_sale": [product_out(p) for p in flash[:8]],
        "ranking": [product_out(p) for p in ranking],
        "new_arrivals": [product_out(p) for p in newest],
        "hero": product_out(hero) if hero else None,
        "flash_sale_ends_at": to_iso(flash_ends),
        "store_stats": {
            "products": len(products),
            "skus": sku_count,
            "orders": order_count,
            "total_stock": total_stock,
        },
        "notice": "全部商品・店舗・価格・在庫はローカル実験用の架空データです。",
    }


def _apply_sort(products: list[Product], sort: str) -> list[Product]:
    if sort == "price_asc":
        return sorted(products, key=lambda p: min((s.price for s in p.skus if s.is_active), default=10**12))
    if sort == "price_desc":
        return sorted(products, key=lambda p: min((s.price for s in p.skus if s.is_active), default=0), reverse=True)
    if sort == "newest":
        return sorted(products, key=lambda p: p.created_at, reverse=True)
    if sort == "popular":
        return sorted(products, key=lambda p: p.review_count, reverse=True)
    if sort == "stock_desc":
        return sorted(
            products,
            key=lambda p: sum(s.stock for s in p.skus if s.is_active),
            reverse=True,
        )
    return sorted(
        products,
        key=lambda p: (p.is_featured, p.rating, p.review_count),
        reverse=True,
    )


@router.get("/products")
async def list_products(
    session: Annotated[AsyncSession, Depends(get_session)],
    q: str | None = Query(default=None, max_length=100),
    category: str | None = Query(default=None, max_length=60),
    featured: bool | None = None,
    flash: bool | None = None,
    in_stock_only: bool = False,
    sort: str = Query(default="recommended"),
    limit: int = Query(default=24, ge=1, le=100),
    offset: int = Query(default=0, ge=0),
) -> dict[str, Any]:
    statement = select(Product).where(Product.is_active.is_(True))
    if q:
        needle = f"%{q.strip()}%"
        statement = statement.where(
            or_(
                Product.name_ja.ilike(needle),
                Product.name_zh.ilike(needle),
                Product.shop_name.ilike(needle),
                Product.code.ilike(needle),
            )
        )
    if category:
        if category.isdigit():
            statement = statement.where(Product.category_id == int(category))
        else:
            statement = statement.join(Category).where(Category.slug == category)
    if featured is not None:
        statement = statement.where(Product.is_featured.is_(featured))
    if flash is not None:
        statement = statement.where(Product.is_flash_sale.is_(flash))
    statement = statement.order_by(Product.id)
    products = list((await session.execute(statement)).scalars().unique().all())
    if in_stock_only:
        products = [
            p for p in products if any(s.is_active and s.stock > 0 for s in p.skus)
        ]
    products = _apply_sort(products, sort)
    total = len(products)
    page = products[offset : offset + limit]
    return {
        "items": [product_out(p, include_description=False) for p in page],
        "total": total,
        "limit": limit,
        "offset": offset,
        "has_more": offset + limit < total,
        "query": q or "",
    }


@router.get("/products/by-code/{code}")
async def get_product_by_code(
    code: str,
    session: Annotated[AsyncSession, Depends(get_session)],
) -> dict[str, Any]:
    product = (
        await session.execute(
            select(Product).where(Product.code == code, Product.is_active.is_(True))
        )
    ).scalars().first()
    if product is None:
        raise HTTPException(status_code=404, detail="商品不存在")
    return product_out(product)


@router.get("/products/{product_id}")
async def get_product(
    product_id: int,
    session: Annotated[AsyncSession, Depends(get_session)],
) -> dict[str, Any]:
    product = await session.get(Product, product_id)
    if product is None or not product.is_active:
        raise HTTPException(status_code=404, detail="商品不存在")
    return product_out(product)


@router.get("/skus/{sku_id}/inventory")
async def get_sku_inventory(
    sku_id: int,
    session: Annotated[AsyncSession, Depends(get_session)],
) -> dict[str, Any]:
    sku = await session.get(Sku, sku_id)
    if sku is None:
        raise HTTPException(status_code=404, detail="SKU 不存在")
    product = sku.product
    return {
        "sku": sku_out(sku),
        "product_id": product.id,
        "product_name": product.name_ja,
        "image_url": f"/api/art/{product.image_key}.svg",
        "stock": sku.stock,
        "price": sku.price,
        "is_active": sku.is_active,
        "version": sku.version,
    }


@router.get("/users")
async def list_users(
    session: Annotated[AsyncSession, Depends(get_session)],
) -> dict[str, Any]:
    users = (await session.execute(select(User).order_by(User.id))).scalars().all()
    return {"items": [user_out(user) for user in users]}


@router.get("/session")
async def current_session(
    user: Annotated[User, Depends(get_current_user)],
) -> dict[str, Any]:
    return {"user": user_out(user)}
