"""Storefront, cart, order, admin, and WebSocket smoke tests."""

from __future__ import annotations

import uuid


def _products(client):
    return client.get("/api/products?limit=100").json()["items"]


def _sku(client, product_code: str, sku_code: str) -> dict:
    product = next(item for item in _products(client) if item["code"] == product_code)
    sku = next(item for item in product["skus"] if item["sku_code"] == sku_code)
    return {"product": product, "sku": sku}


def _key(prefix: str) -> str:
    return f"{prefix}-{uuid.uuid4().hex}"


def test_health_and_storefront(client):
    health = client.get("/api/health")
    assert health.status_code == 200
    assert health.json()["status"] == "ok"
    assert health.json()["mode"] == "local-simulation"
    home = client.get("/api/home")
    assert home.status_code == 200
    data = home.json()
    assert len(data["categories"]) == 8
    assert len(data["featured"]) >= 4
    assert data["hero"] is not None
    assert len(_products(client)) == 14
    art = client.get("/api/art/console.svg")
    assert art.status_code == 200
    assert "image/svg+xml" in art.headers["content-type"]


def test_cart_checkout_and_idempotent_retry(client):
    target = _sku(client, "FOOD-HOTATE-1K", "HOTATE-500")
    before = target["sku"]["stock"]
    headers = {"X-User-Id": "3"}
    added = client.post(
        "/api/cart/items",
        json={"sku_id": target["sku"]["id"], "quantity": 1},
        headers=headers,
    )
    assert added.status_code == 200
    assert added.json()["item_count"] == 1

    key = _key("cart-idem")
    first = client.post(
        "/api/cart/checkout", json={"idempotency_key": key}, headers=headers
    )
    assert first.status_code == 200
    assert first.json()["success"] is True
    assert first.json()["replay"] is False
    assert first.json()["order"]["status"] == "success"

    after = client.get(
        f"/api/products/{target['product']['id']}", headers=headers
    ).json()
    sku_after = next(
        item for item in after["skus"] if item["sku_code"] == "HOTATE-500"
    )
    assert sku_after["stock"] == before - 1

    # Retrying after the cart was emptied must still replay the first result.
    retry = client.post(
        "/api/cart/checkout", json={"idempotency_key": key}, headers=headers
    )
    assert retry.status_code == 200
    assert retry.json()["replay"] is True
    assert retry.json()["success"] is True
    assert retry.json()["order"]["order_no"] == first.json()["order"]["order_no"]
    final = client.get(
        f"/api/products/{target['product']['id']}", headers=headers
    ).json()
    sku_final = next(
        item for item in final["skus"] if item["sku_code"] == "HOTATE-500"
    )
    assert sku_final["stock"] == before - 1


def test_stock_out_creates_failed_order_with_reason(client):
    target = _sku(client, "FOOD-SATO-NISHIKI-1K", "CHERRY-1K")
    adjusted = client.post(
        f"/api/admin/skus/{target['sku']['id']}/stock",
        json={"new_stock": 0, "reason": "pytest_stockout"},
    )
    assert adjusted.status_code == 200
    response = client.post(
        "/api/orders/purchase",
        json={
            "sku_id": target["sku"]["id"],
            "quantity": 1,
            "idempotency_key": _key("stockout"),
        },
        headers={"X-User-Id": "2"},
    )
    assert response.status_code == 200
    payload = response.json()
    assert payload["success"] is False
    assert "库存不足" in payload["failure_reason"]
    assert payload["order"]["status"] == "failed"


def test_admin_product_create_and_stock_adjustment(client):
    categories = client.get("/api/admin/categories").json()["items"]
    assert categories
    code = f"PYTEST-{uuid.uuid4().hex[:8].upper()}"
    created = client.post(
        "/api/admin/products",
        json={
            "code": code,
            "name_ja": "テスト商品 架空ブレンド",
            "name_zh": "测试商品 虚构拼配",
            "description_ja": "テスト用の架空商品です。",
            "description_zh": "仅供自动化测试的虚构商品。",
            "category_id": categories[0]["id"],
            "shop_name": "Pytest 模拟商店",
            "image_key": "books",
            "list_price": 1500,
            "skus": [
                {
                    "sku_code": f"{code}-A",
                    "spec_ja": "テスト仕様",
                    "spec_zh": "测试规格",
                    "price": 1500,
                    "stock": 3,
                    "low_stock_threshold": 1,
                }
            ],
        },
    )
    assert created.status_code == 200, created.text
    product = created.json()
    assert product["code"] == code
    sku_id = product["skus"][0]["id"]
    updated = client.patch(
        f"/api/admin/skus/{sku_id}",
        json={"price": 1800, "stock": 8},
    )
    assert updated.status_code == 200
    assert updated.json()["sku"]["price"] == 1800
    assert updated.json()["sku"]["stock"] == 8
    history = client.get("/api/admin/inventory-history?limit=20").json()["items"]
    assert any(
        row["sku_id"] == sku_id and row["after_stock"] == 8 for row in history
    )


def test_dashboard_events_and_websocket(client):
    summary = client.get("/api/dashboard/summary")
    assert summary.status_code == 200
    assert "metrics" in summary.json()
    assert summary.json()["metrics"]["product_count"] >= 14
    polled = client.get("/api/events?limit=5")
    assert polled.status_code == 200
    assert len(polled.json()["items"]) > 0

    with client.websocket_connect("/ws") as websocket:
        hello = websocket.receive_json()
        assert hello["type"] == "hello"
        assert "metrics" in hello["data"]
        websocket.send_text("ping")
        for _ in range(6):
            message = websocket.receive_json()
            if message["type"] == "pong":
                break
        else:
            raise AssertionError("WebSocket pong not received")
