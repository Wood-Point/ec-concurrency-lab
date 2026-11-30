"""Simulation back office.

This local demo intentionally has no real authentication: it is a teaching tool.
Admin routes manage only fictional products, stock, and orders in the local DB.
"""

from __future__ import annotations

import secrets
from datetime import datetime, timedelta, timezone
from typing import Annotated, Any

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from ..database import get_session
from ..models import (
    Category,
    InventoryHistory,
    Order,
    Product,
    Sku,
    SystemEvent,
    User,
)
from ..schemas import (
    ProductCreateRequest,
    ProductUpdateRequest,
    SkuCreateRequest,
    SkuUpdateRequest,
    StockAdjustRequest,
)
from ..serializers import (
    event_out,
    inventory_history_out,
    order_out,
    product_out,
    sku_out,
    user_out,
)
from ..services.events import log_event
from ..services.inventory_service import set_stock
from ..utils import utcnow

router = APIRouter(prefix="/admin", tags=["admin"])


def _to_naive_utc(value: datetime | None) -> datetime | None:
    if value is None:
        return None
    if value.tzinfo is None:
        return value
    return value.astimezone(timezone.utc).replace(tzinfo=None)


async def _load_product(
    session: AsyncSession, product_id: int, *, include_inactive: bool = True
) -> Product:
    result = await session.execute(
        select(Product)
        .where(Product.id == product_id)
        .options(selectinload(Product.skus), selectinload(Product.category))
    )
    product = result.scalar_one_or_none()
    if product is None or (not include_inactive and not product.is_active):
        raise HTTPException(status_code=404, detail="商品不存在")
    return product


@router.get("/products")
async def admin_products(
    session: Annotated[AsyncSession, Depends(get_session)],
    q: str | None = Query(default=None, max_length=100),
) -> dict[str, Any]:
    statement = (
        select(Product)
        .options(selectinload(Product.skus), selectinload(Product.category))
        .order_by(Product.id.desc())
    )
    if q:
        statement = statement.where(Product.name_ja.ilike(f"%{q}%"))
    products = (await session.execute(statement)).scalars().unique().all()
    return {"items": [product_out(product) for product in products]}


@router.get("/categories")
async def admin_categories(
    session: Annotated[AsyncSession, Depends(get_session)],
) -> dict[str, Any]:
    categories = (
        await session.execute(select(Category).order_by(Category.sort_order))
    ).scalars().all()
    return {
        "items": [
            {
                "id": c.id,
                "slug": c.slug,
                "name_ja": c.name_ja,
                "name_zh": c.name_zh,
                "icon": c.icon,
            }
            for c in categories
        ]
    }


@router.post("/products")
async def create_product(
    body: ProductCreateRequest,
    session: Annotated[AsyncSession, Depends(get_session)],
) -> dict[str, Any]:
    category = await session.get(Category, body.category_id)
    if category is None:
        raise HTTPException(status_code=404, detail="分类不存在")
    code = (body.code or "").strip() or (
        f"LAB-{utcnow().strftime('%m%d%H%M')}-{secrets.token_hex(2).upper()}"
    )
    exists = await session.scalar(select(Product.id).where(Product.code == code))
    if exists:
        raise HTTPException(status_code=409, detail="商品编码已存在")
    sku_codes = [row.sku_code.strip() for row in body.skus if row.sku_code]
    if len(sku_codes) != len(set(sku_codes)):
        raise HTTPException(status_code=409, detail="SKU 编码重复")
    if sku_codes:
        duplicate = await session.scalar(
            select(Sku.id).where(Sku.sku_code.in_(sku_codes)).limit(1)
        )
        if duplicate:
            raise HTTPException(status_code=409, detail="SKU 编码已被使用")

    flash_end = _to_naive_utc(body.flash_sale_ends_at)
    if body.is_flash_sale and flash_end is None:
        flash_end = utcnow() + timedelta(hours=8)
    product = Product(
        code=code,
        name_ja=body.name_ja,
        name_zh=body.name_zh,
        description_ja=body.description_ja,
        description_zh=body.description_zh,
        category_id=category.id,
        shop_name=body.shop_name,
        image_key=body.image_key,
        list_price=body.list_price,
        rating=body.rating,
        review_count=body.review_count,
        points_rate=body.points_rate,
        is_featured=body.is_featured,
        is_flash_sale=body.is_flash_sale,
        flash_sale_ends_at=flash_end if body.is_flash_sale else None,
        created_at=utcnow(),
    )
    for index, row in enumerate(body.skus, start=1):
        product.skus.append(
            Sku(
                sku_code=row.sku_code.strip()
                or f"{code}-{index:02d}",
                spec_ja=row.spec_ja,
                spec_zh=row.spec_zh,
                price=row.price,
                stock=row.stock,
                low_stock_threshold=row.low_stock_threshold,
                version=1,
            )
        )
    session.add(product)
    try:
        await session.flush()
        for sku in product.skus:
            session.add(
                InventoryHistory(
                    sku_id=sku.id,
                    change=sku.stock,
                    before_stock=0,
                    after_stock=sku.stock,
                    reason="admin_product_created",
                    strategy="admin",
                    reference=code,
                )
            )
        await session.commit()
    except IntegrityError as exc:
        await session.rollback()
        raise HTTPException(status_code=409, detail="商品或 SKU 编码冲突") from exc
    fresh = await _load_product(session, product.id)
    await log_event(
        "product.created",
        f"后台新增模拟商品：{fresh.name_ja}",
        category="admin",
        level="success",
        source="admin",
        payload={"product_id": fresh.id, "code": fresh.code, "sku_count": len(fresh.skus)},
    )
    return product_out(fresh)


@router.patch("/products/{product_id}")
async def update_product(
    product_id: int,
    body: ProductUpdateRequest,
    session: Annotated[AsyncSession, Depends(get_session)],
) -> dict[str, Any]:
    product = await _load_product(session, product_id)
    fields = body.model_fields_set
    if "category_id" in fields and body.category_id is not None:
        category = await session.get(Category, body.category_id)
        if category is None:
            raise HTTPException(status_code=404, detail="分类不存在")
        product.category_id = category.id
        product.category = category
    simple_fields = [
        "name_ja",
        "name_zh",
        "description_ja",
        "description_zh",
        "shop_name",
        "image_key",
        "list_price",
        "rating",
        "review_count",
        "points_rate",
        "is_featured",
        "is_flash_sale",
        "is_active",
    ]
    for field in simple_fields:
        if field in fields:
            value = getattr(body, field)
            if value is not None:
                setattr(product, field, value)
    if "flash_sale_ends_at" in fields:
        product.flash_sale_ends_at = _to_naive_utc(body.flash_sale_ends_at)
    if body.is_flash_sale is True and product.flash_sale_ends_at is None:
        product.flash_sale_ends_at = utcnow() + timedelta(hours=8)
    if body.is_flash_sale is False:
        product.flash_sale_ends_at = None
    await session.commit()
    fresh = await _load_product(session, product_id)
    await log_event(
        "product.updated",
        f"后台更新模拟商品：{fresh.name_ja}",
        category="admin",
        level="info",
        source="admin",
        payload={"product_id": fresh.id, "fields": sorted(fields)},
    )
    return product_out(fresh)


@router.post("/products/{product_id}/skus")
async def create_sku(
    product_id: int,
    body: SkuCreateRequest,
    session: Annotated[AsyncSession, Depends(get_session)],
) -> dict[str, Any]:
    product = await _load_product(session, product_id)
    code = (body.sku_code or "").strip() or (
        f"{product.code}-{len(product.skus) + 1:02d}"
    )
    exists = await session.scalar(select(Sku.id).where(Sku.sku_code == code))
    if exists:
        raise HTTPException(status_code=409, detail="SKU 编码已存在")
    sku = Sku(
        product_id=product.id,
        sku_code=code,
        spec_ja=body.spec_ja,
        spec_zh=body.spec_zh,
        price=body.price,
        stock=body.stock,
        low_stock_threshold=body.low_stock_threshold,
        version=1,
    )
    session.add(sku)
    try:
        await session.flush()
        session.add(
            InventoryHistory(
                sku_id=sku.id,
                change=sku.stock,
                before_stock=0,
                after_stock=sku.stock,
                reason="admin_sku_created",
                strategy="admin",
                reference=product.code,
            )
        )
        await session.commit()
    except IntegrityError as exc:
        await session.rollback()
        raise HTTPException(status_code=409, detail="SKU 编码冲突") from exc
    fresh = await session.get(Sku, sku.id)
    await log_event(
        "sku.created",
        f"后台新增 SKU：{sku.sku_code} / 库存 {sku.stock}",
        category="admin",
        level="success",
        source="admin",
        payload={
            "product_id": product.id,
            "sku_id": sku.id,
            "sku_code": sku.sku_code,
            "stock": sku.stock,
        },
    )
    return sku_out(fresh)


@router.patch("/skus/{sku_id}")
async def update_sku(
    sku_id: int,
    body: SkuUpdateRequest,
    session: Annotated[AsyncSession, Depends(get_session)],
) -> dict[str, Any]:
    sku = await session.get(Sku, sku_id)
    if sku is None:
        raise HTTPException(status_code=404, detail="SKU 不存在")
    fields = body.model_fields_set
    for field in ("spec_ja", "spec_zh", "price", "low_stock_threshold", "is_active"):
        if field in fields and getattr(body, field) is not None:
            setattr(sku, field, getattr(body, field))
    new_stock = body.stock if "stock" in fields else None
    await session.commit()
    stock_result = None
    if new_stock is not None:
        stock_result = await set_stock(
            sku_id,
            new_stock=new_stock,
            reason="admin_sku_edit",
            strategy="admin",
            reference=f"sku-{sku_id}",
            source="admin",
        )
    fresh = await session.get(Sku, sku_id)
    await session.refresh(fresh)
    await log_event(
        "sku.updated",
        f"后台更新 SKU：{fresh.sku_code}",
        category="admin",
        level="info",
        source="admin",
        payload={"sku_id": fresh.id, "fields": sorted(fields), "stock": stock_result},
    )
    return {"sku": sku_out(fresh), "stock_change": stock_result}


@router.post("/skus/{sku_id}/stock")
async def adjust_sku_stock(
    sku_id: int,
    body: StockAdjustRequest,
    session: Annotated[AsyncSession, Depends(get_session)],
) -> dict[str, Any]:
    if body.new_stock is None and body.delta is None:
        raise HTTPException(status_code=422, detail="必须提供 new_stock 或 delta")
    try:
        result = await set_stock(
            sku_id,
            new_stock=body.new_stock,
            delta=body.delta,
            reason=body.reason,
            strategy="admin",
            source="admin",
        )
    except LookupError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    fresh = await session.get(Sku, sku_id)
    await session.refresh(fresh)
    return {"result": result, "sku": sku_out(fresh)}


@router.get("/users")
async def admin_users(
    session: Annotated[AsyncSession, Depends(get_session)],
) -> dict[str, Any]:
    users = (await session.execute(select(User).order_by(User.id))).scalars().all()
    return {"items": [user_out(user) for user in users]}


@router.get("/orders")
async def admin_orders(
    session: Annotated[AsyncSession, Depends(get_session)],
    status: str | None = Query(default=None, pattern="^(success|failed)$"),
    limit: int = Query(default=100, ge=1, le=500),
) -> dict[str, Any]:
    statement = (
        select(Order)
        .options(selectinload(Order.items), selectinload(Order.user))
        .order_by(Order.id.desc())
        .limit(limit)
    )
    if status:
        statement = statement.where(Order.status == status)
    orders = (await session.execute(statement)).scalars().unique().all()
    return {"items": [order_out(order) for order in orders]}


@router.get("/inventory-history")
async def admin_inventory_history(
    session: Annotated[AsyncSession, Depends(get_session)],
    limit: int = Query(default=100, ge=1, le=500),
    offset: int = Query(default=0, ge=0),
) -> dict[str, Any]:
    total = int(
        await session.scalar(select(func.count(InventoryHistory.id))) or 0
    )
    result = await session.execute(
        select(InventoryHistory)
        .order_by(InventoryHistory.id.desc())
        .limit(limit)
        .offset(offset)
    )
    rows = result.scalars().unique().all()
    return {
        "items": [inventory_history_out(row) for row in rows],
        "total": total,
    }


@router.get("/events")
async def admin_events(
    session: Annotated[AsyncSession, Depends(get_session)],
    category: str | None = Query(default=None, max_length=40),
    level: str | None = Query(default=None, max_length=20),
    limit: int = Query(default=100, ge=1, le=500),
) -> dict[str, Any]:
    statement = select(SystemEvent).order_by(SystemEvent.id.desc()).limit(limit)
    if category:
        statement = statement.where(SystemEvent.category == category)
    if level:
        statement = statement.where(SystemEvent.level == level)
    events = (await session.execute(statement)).scalars().all()
    return {"items": [event_out(event) for event in events]}


@router.get("/inventory-consistency")
async def inventory_consistency(
    session: Annotated[AsyncSession, Depends(get_session)],
) -> dict[str, Any]:
    negative = int(
        await session.scalar(select(func.count(Sku.id)).where(Sku.stock < 0)) or 0
    )
    total_stock = int(
        await session.scalar(select(func.coalesce(func.sum(Sku.stock), 0))) or 0
    )
    skus = int(await session.scalar(select(func.count(Sku.id))) or 0)
    return {
        "negative_stock_skus": negative,
        "total_stock": total_stock,
        "sku_count": skus,
        "consistent": negative == 0,
        "checked_at": utcnow().isoformat() + "Z",
    }
