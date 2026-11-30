"""Explicit JSON serializers.

Keeping serialization in one place avoids async lazy-loading surprises and makes
the API contract easy to inspect from the frontend.
"""

from __future__ import annotations

from urllib.parse import quote

from .models import (
    Category,
    ExperimentRun,
    InventoryHistory,
    MonitorSample,
    MonitorTask,
    Order,
    Product,
    RaceRun,
    Sku,
    SystemEvent,
    User,
)
from .utils import to_iso


def art_url(image_key: str, view: str | None = None) -> str:
    base = f"/api/art/{quote(image_key or 'default')}.svg"
    return f"{base}?view={view}" if view else base


def user_out(user: User | None) -> dict | None:
    if user is None:
        return None
    return {
        "id": user.id,
        "email": user.email,
        "display_name": user.display_name,
        "avatar_color": user.avatar_color,
        "is_admin": user.is_admin,
        "created_at": to_iso(user.created_at),
    }


def category_out(category: Category, product_count: int | None = None) -> dict:
    data = {
        "id": category.id,
        "slug": category.slug,
        "name_ja": category.name_ja,
        "name_zh": category.name_zh,
        "icon": category.icon,
        "sort_order": category.sort_order,
    }
    if product_count is not None:
        data["product_count"] = product_count
    return data


def sku_out(sku: Sku) -> dict:
    return {
        "id": sku.id,
        "product_id": sku.product_id,
        "sku_code": sku.sku_code,
        "spec_ja": sku.spec_ja,
        "spec_zh": sku.spec_zh,
        "price": sku.price,
        "stock": sku.stock,
        "version": sku.version,
        "low_stock_threshold": sku.low_stock_threshold,
        "is_active": sku.is_active,
    }


def product_out(product: Product, include_description: bool = True) -> dict:
    active_skus = [sku for sku in product.skus if sku.is_active]
    priced_skus = active_skus or product.skus
    price = min((sku.price for sku in priced_skus), default=product.list_price)
    stock = sum(sku.stock for sku in active_skus)
    data = {
        "id": product.id,
        "code": product.code,
        "name_ja": product.name_ja,
        "name_zh": product.name_zh,
        "shop_name": product.shop_name,
        "category": category_out(product.category) if product.category else None,
        "category_id": product.category_id,
        "image_key": product.image_key,
        "image_url": art_url(product.image_key),
        "list_price": product.list_price,
        "price": price,
        "point_reward": round(price * max(product.points_rate, 0) / 100),
        "points_rate": product.points_rate,
        "rating": product.rating,
        "review_count": product.review_count,
        "is_featured": product.is_featured,
        "is_flash_sale": product.is_flash_sale,
        "flash_sale_ends_at": to_iso(product.flash_sale_ends_at),
        "is_active": product.is_active,
        "stock": stock,
        "sku_count": len(active_skus),
        "skus": [sku_out(sku) for sku in product.skus],
        "created_at": to_iso(product.created_at),
    }
    if include_description:
        data["description_ja"] = product.description_ja
        data["description_zh"] = product.description_zh
    return data


def cart_item_out(item) -> dict:
    sku = item.sku
    product = sku.product
    in_stock = sku.is_active and sku.stock >= item.quantity
    return {
        "id": item.id,
        "quantity": item.quantity,
        "line_total": item.quantity * sku.price,
        "in_stock": in_stock,
        "stock": sku.stock,
        "sku": sku_out(sku),
        "product": {
            "id": product.id,
            "code": product.code,
            "name_ja": product.name_ja,
            "name_zh": product.name_zh,
            "shop_name": product.shop_name,
            "image_url": art_url(product.image_key),
            "image_key": product.image_key,
            "rating": product.rating,
        },
    }


def order_item_out(item) -> dict:
    return {
        "id": item.id,
        "sku_id": item.sku_id,
        "product_name": item.product_name,
        "sku_label": item.sku_label,
        "image_key": item.image_key,
        "image_url": art_url(item.image_key),
        "quantity": item.quantity,
        "unit_price": item.unit_price,
        "subtotal": item.subtotal,
    }


def order_out(order: Order) -> dict:
    return {
        "id": order.id,
        "order_no": order.order_no,
        "user_id": order.user_id,
        "user_name": order.user.display_name if order.user else None,
        "status": order.status,
        "subtotal": order.subtotal,
        "shipping_fee": order.shipping_fee,
        "total": order.total,
        "quantity": order.quantity,
        "idempotency_key": order.idempotency_key,
        "failure_reason": order.failure_reason,
        "source": order.source,
        "strategy": order.strategy,
        "created_at": to_iso(order.created_at),
        "items": [order_item_out(item) for item in order.items],
    }


def sample_out(sample: MonitorSample) -> dict:
    return {
        "id": sample.id,
        "monitor_id": sample.monitor_id,
        "stock": sample.stock,
        "price": sample.price,
        "restock_detected": sample.restock_detected,
        "action": sample.action,
        "note": sample.note,
        "created_at": to_iso(sample.created_at),
    }


def monitor_out(task: MonitorTask, samples: list[MonitorSample] | None = None) -> dict:
    product = task.product
    sku = task.sku
    data = {
        "id": task.id,
        "name": task.name,
        "user_id": task.user_id,
        "user_name": task.user.display_name if task.user else None,
        "product_id": task.product_id,
        "sku_id": task.sku_id,
        "product_name": product.name_ja if product else "",
        "product_name_zh": product.name_zh if product else "",
        "product_code": product.code if product else "",
        "image_url": art_url(product.image_key) if product else art_url("default"),
        "sku_code": sku.sku_code if sku else "",
        "sku_label": sku.spec_ja if sku else "",
        "sku_label_zh": sku.spec_zh if sku else "",
        "current_stock": sku.stock if sku else 0,
        "current_price": sku.price if sku else 0,
        "target_quantity": task.target_quantity,
        "stock_threshold": task.stock_threshold,
        "max_purchase_quantity": task.max_purchase_quantity,
        "interval_seconds": task.interval_seconds,
        "max_checks": task.max_checks,
        "max_runtime_seconds": task.max_runtime_seconds,
        "strategy": task.strategy,
        "status": task.status,
        "checks_count": task.checks_count,
        "purchased_quantity": task.purchased_quantity,
        "restock_events": task.restock_events,
        "last_stock": task.last_stock,
        "last_price": task.last_price,
        "last_checked_at": to_iso(task.last_checked_at),
        "started_at": to_iso(task.started_at),
        "stopped_at": to_iso(task.stopped_at),
        "stop_reason": task.stop_reason,
        "created_at": to_iso(task.created_at),
    }
    if samples is not None:
        data["recent_samples"] = [sample_out(sample) for sample in samples]
    return data


def race_attempt_out(attempt) -> dict:
    return {
        "id": attempt.id,
        "bot_id": attempt.bot_id,
        "user_id": attempt.user_id,
        "user_name": attempt.user.display_name if attempt.user else None,
        "status": attempt.status,
        "quantity": attempt.quantity,
        "order_no": attempt.order_no,
        "failure_reason": attempt.failure_reason,
        "latency_ms": attempt.latency_ms,
        "queue_wait_ms": attempt.queue_wait_ms,
        "resulting_stock": attempt.resulting_stock,
        "created_at": to_iso(attempt.created_at),
    }


def race_run_out(run: RaceRun, include_attempts: bool = True) -> dict:
    data = {
        "id": run.id,
        "run_no": run.run_no,
        "product_id": run.product_id,
        "sku_id": run.sku_id,
        "product_name": run.product_name,
        "sku_label": run.sku_label,
        "initial_stock": run.initial_stock,
        "bot_count": run.bot_count,
        "quantity_per_bot": run.quantity_per_bot,
        "requested_total": run.requested_total,
        "strategy": run.strategy,
        "mode": run.mode,
        "status": run.status,
        "success_count": run.success_count,
        "failure_count": run.failure_count,
        "sold_quantity": run.sold_quantity,
        "oversold": run.oversold,
        "final_stock": run.final_stock,
        "consistency_ok": run.consistency_ok,
        "duration_ms": run.duration_ms,
        "created_at": to_iso(run.created_at),
        "finished_at": to_iso(run.finished_at),
    }
    if include_attempts:
        data["attempts"] = [race_attempt_out(a) for a in run.attempts]
    return data


def event_out(event: SystemEvent) -> dict:
    return {
        "id": event.id,
        "event_type": event.event_type,
        "category": event.category,
        "level": event.level,
        "message": event.message,
        "source": event.source,
        "payload": event.payload or {},
        "created_at": to_iso(event.created_at),
    }


def inventory_history_out(row: InventoryHistory) -> dict:
    sku = row.sku
    product = sku.product if sku else None
    return {
        "id": row.id,
        "sku_id": row.sku_id,
        "sku_code": sku.sku_code if sku else "",
        "sku_label": sku.spec_ja if sku else "",
        "product_name": product.name_ja if product else "",
        "product_id": product.id if product else None,
        "change": row.change,
        "before_stock": row.before_stock,
        "after_stock": row.after_stock,
        "reason": row.reason,
        "strategy": row.strategy,
        "reference": row.reference,
        "created_at": to_iso(row.created_at),
    }


def experiment_run_out(run: ExperimentRun) -> dict:
    return {
        "id": run.id,
        "experiment_code": run.experiment_code,
        "title": run.title,
        "status": run.status,
        "summary": run.summary,
        "result": run.result or {},
        "started_at": to_iso(run.started_at),
        "finished_at": to_iso(run.finished_at),
    }
