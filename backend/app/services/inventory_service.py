"""Administrative stock adjustments with history and live events."""

from __future__ import annotations

from ..database import AsyncSessionLocal
from ..models import InventoryHistory, Sku
from .events import log_event


async def set_stock(
    sku_id: int,
    *,
    new_stock: int | None = None,
    delta: int | None = None,
    reason: str = "manual_adjustment",
    strategy: str = "manual",
    reference: str | None = None,
    source: str = "admin",
) -> dict:
    """Set or add stock in one transaction and publish a live inventory event.

    Both ``new_stock`` and ``delta`` can be supplied; the set wins. The stock
    check constraint prevents accidental negative values.
    """
    if new_stock is None and delta is None:
        raise ValueError("必须提供 new_stock 或 delta")
    async with AsyncSessionLocal() as session:
        sku = await session.get(Sku, sku_id)
        if sku is None:
            raise LookupError(f"SKU {sku_id} 不存在")
        before = sku.stock
        if new_stock is not None:
            after = max(0, int(new_stock))
        else:
            after = max(0, before + int(delta or 0))
        change = after - before
        sku.stock = after
        sku.version += 1
        history = InventoryHistory(
            sku_id=sku.id,
            change=change,
            before_stock=before,
            after_stock=after,
            reason=reason,
            strategy=strategy,
            reference=reference,
        )
        session.add(history)
        sku_code = sku.sku_code
        product_id = sku.product_id
        await session.commit()

    payload = {
        "sku_id": sku_id,
        "sku_code": sku_code,
        "product_id": product_id,
        "before_stock": before,
        "after_stock": after,
        "change": change,
        "reason": reason,
    }
    await log_event(
        "inventory.adjusted",
        f"库存调整：{sku_code} {before} → {after}（{reason}）",
        category="inventory",
        level="info",
        source=source,
        payload=payload,
    )
    return payload
