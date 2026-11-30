"""Pydantic request bodies for the simulation API."""

from __future__ import annotations

from datetime import datetime
from typing import Literal

from pydantic import BaseModel, Field


class CartAddRequest(BaseModel):
    sku_id: int
    quantity: int = Field(default=1, ge=1, le=99)


class CartUpdateRequest(BaseModel):
    quantity: int = Field(ge=1, le=99)


class IdempotentCheckoutRequest(BaseModel):
    idempotency_key: str = Field(min_length=8, max_length=120)


class PurchaseRequest(BaseModel):
    sku_id: int
    quantity: int = Field(default=1, ge=1, le=99)
    idempotency_key: str = Field(min_length=8, max_length=120)
    source: Literal["storefront", "cart", "bot", "experiment"] = "storefront"


class MonitorCreateRequest(BaseModel):
    name: str | None = Field(default=None, max_length=100)
    product_id: int
    sku_id: int
    target_quantity: int = Field(default=1, ge=1, le=100)
    stock_threshold: int = Field(default=1, ge=0, le=100000)
    max_purchase_quantity: int = Field(default=1, ge=1, le=100)
    interval_seconds: float = Field(default=2.0, ge=0.5, le=60)
    max_checks: int | None = Field(default=30, ge=1, le=1000)
    max_runtime_seconds: int | None = Field(default=120, ge=1, le=3600)
    auto_start: bool = True


class RaceRunRequest(BaseModel):
    sku_id: int
    initial_stock: int = Field(default=5, ge=0, le=500)
    bot_count: int = Field(default=20, ge=1, le=100)
    quantity_per_bot: int = Field(default=1, ge=1, le=10)
    strategy: Literal["none", "atomic", "optimistic", "pessimistic", "queue"] = "atomic"
    mode: Literal["sequential", "concurrent", "multi_user"] = "concurrent"


class ExperimentRequest(BaseModel):
    sku_id: int


class StockAdjustRequest(BaseModel):
    new_stock: int | None = Field(default=None, ge=0, le=100000)
    delta: int | None = Field(default=None, ge=-100000, le=100000)
    reason: str = Field(default="manual_adjustment", min_length=1, max_length=80)


class MonitorRestockRequest(BaseModel):
    delta: int = Field(default=5, ge=1, le=100)


class SkuCreateRequest(BaseModel):
    sku_code: str | None = Field(default=None, max_length=60)
    spec_ja: str = Field(min_length=1, max_length=100)
    spec_zh: str = Field(default="标准款", max_length=100)
    price: int = Field(ge=1, le=10_000_000)
    stock: int = Field(default=0, ge=0, le=100000)
    low_stock_threshold: int = Field(default=5, ge=0, le=1000)


class SkuUpdateRequest(BaseModel):
    spec_ja: str | None = Field(default=None, min_length=1, max_length=100)
    spec_zh: str | None = Field(default=None, max_length=100)
    price: int | None = Field(default=None, ge=1, le=10_000_000)
    stock: int | None = Field(default=None, ge=0, le=100000)
    low_stock_threshold: int | None = Field(default=None, ge=0, le=1000)
    is_active: bool | None = None


class ProductCreateRequest(BaseModel):
    code: str | None = Field(default=None, max_length=40)
    name_ja: str = Field(min_length=1, max_length=160)
    name_zh: str = Field(min_length=1, max_length=160)
    description_ja: str = Field(default="", max_length=4000)
    description_zh: str = Field(default="", max_length=4000)
    category_id: int
    shop_name: str = Field(default="サクラマート公式ショップ", max_length=100)
    image_key: str = Field(default="default", max_length=40)
    list_price: int = Field(ge=1, le=10_000_000)
    rating: float = Field(default=4.5, ge=0, le=5)
    review_count: int = Field(default=0, ge=0)
    points_rate: int = Field(default=1, ge=0, le=20)
    is_featured: bool = False
    is_flash_sale: bool = False
    flash_sale_ends_at: datetime | None = None
    skus: list[SkuCreateRequest] = Field(min_length=1)


class ProductUpdateRequest(BaseModel):
    name_ja: str | None = Field(default=None, min_length=1, max_length=160)
    name_zh: str | None = Field(default=None, min_length=1, max_length=160)
    description_ja: str | None = Field(default=None, max_length=4000)
    description_zh: str | None = Field(default=None, max_length=4000)
    category_id: int | None = None
    shop_name: str | None = Field(default=None, max_length=100)
    image_key: str | None = Field(default=None, max_length=40)
    list_price: int | None = Field(default=None, ge=1, le=10_000_000)
    rating: float | None = Field(default=None, ge=0, le=5)
    review_count: int | None = Field(default=None, ge=0)
    points_rate: int | None = Field(default=None, ge=0, le=20)
    is_featured: bool | None = None
    is_flash_sale: bool | None = None
    flash_sale_ends_at: datetime | None = None
    is_active: bool | None = None
