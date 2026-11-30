"""Concurrency, monitor, and idempotency experiment tests."""

from __future__ import annotations

import time
import uuid

import pytest

from .test_api import _sku


@pytest.mark.parametrize("strategy", ["atomic", "optimistic", "pessimistic", "queue"])
def test_safe_strategies_never_oversell(client, strategy):
    target = _sku(client, "HOBBY-LILY-17", "LILY-NORMAL")
    response = client.post(
        "/api/race/runs",
        json={
            "sku_id": target["sku"]["id"],
            "initial_stock": 5,
            "bot_count": 20,
            "quantity_per_bot": 1,
            "strategy": strategy,
            "mode": "concurrent",
        },
    )
    assert response.status_code == 200, response.text
    result = response.json()
    assert result["success_count"] == 5
    assert result["failure_count"] == 15
    assert result["final_stock"] == 0
    assert result["oversold"] is False
    assert result["consistency_ok"] is True
    assert len(result["attempts"]) == 20
    assert sum(1 for a in result["attempts"] if a["status"] == "success") == 5


def test_unsafe_strategy_demonstrates_oversell(client):
    target = _sku(client, "HOBBY-LILY-17", "LILY-NORMAL")
    response = client.post(
        "/api/race/runs",
        json={
            "sku_id": target["sku"]["id"],
            "initial_stock": 5,
            "bot_count": 20,
            "quantity_per_bot": 1,
            "strategy": "none",
            "mode": "concurrent",
        },
    )
    assert response.status_code == 200
    result = response.json()
    assert result["oversold"] is True
    assert result["consistency_ok"] is False
    assert result["final_stock"] >= 0
    # The unsafe demo intentionally completes more orders than it had stock.
    assert result["success_count"] > 5


def test_single_thread_mode_is_sequential(client):
    target = _sku(client, "HOBBY-LILY-17", "LILY-NORMAL")
    response = client.post(
        "/api/race/runs",
        json={
            "sku_id": target["sku"]["id"],
            "initial_stock": 3,
            "bot_count": 6,
            "quantity_per_bot": 1,
            "strategy": "atomic",
            "mode": "sequential",
        },
    )
    assert response.status_code == 200
    result = response.json()
    assert result["success_count"] == 3
    assert result["failure_count"] == 3
    assert result["final_stock"] == 0


def test_monitor_auto_purchase_completes_target(client):
    target = _sku(client, "FOOD-SATO-NISHIKI-1K", "CHERRY-1K")
    client.post(
        f"/api/admin/skus/{target['sku']['id']}/stock",
        json={"new_stock": 3, "reason": "pytest_monitor_autobuy"},
    )
    response = client.post(
        "/api/monitors",
        json={
            "name": "pytest 自动购买",
            "product_id": target["product"]["id"],
            "sku_id": target["sku"]["id"],
            "target_quantity": 1,
            "stock_threshold": 1,
            "max_purchase_quantity": 1,
            "interval_seconds": 0.5,
            "max_checks": 10,
            "max_runtime_seconds": 15,
            "auto_start": True,
        },
    )
    assert response.status_code == 200, response.text
    monitor_id = response.json()["monitor"]["id"]
    try:
        deadline = time.time() + 8
        current = None
        while time.time() < deadline:
            monitors = client.get("/api/monitors").json()["items"]
            current = next(item for item in monitors if item["id"] == monitor_id)
            if current["status"] == "completed":
                break
            time.sleep(0.2)
        assert current is not None
        assert current["status"] == "completed"
        assert current["purchased_quantity"] == 1
        assert current["current_stock"] == 2
        assert any(
            sample["action"] == "purchased" for sample in current["recent_samples"]
        )
    finally:
        client.post(f"/api/monitors/{monitor_id}/stop")
        client.delete(f"/api/monitors/{monitor_id}")


def test_monitor_detects_restock_and_stops(client):
    target = _sku(client, "FOOD-SATO-NISHIKI-1K", "CHERRY-1K")
    client.post(
        f"/api/admin/skus/{target['sku']['id']}/stock",
        json={"new_stock": 0, "reason": "pytest_monitor_baseline"},
    )
    response = client.post(
        "/api/monitors",
        json={
            "name": "pytest 补货监控",
            "product_id": target["product"]["id"],
            "sku_id": target["sku"]["id"],
            "target_quantity": 1,
            "stock_threshold": 999,
            "max_purchase_quantity": 1,
            "interval_seconds": 0.5,
            "max_checks": 30,
            "max_runtime_seconds": 20,
            "auto_start": True,
        },
    )
    assert response.status_code == 200, response.text
    monitor_id = response.json()["monitor"]["id"]
    try:
        time.sleep(0.8)
        restock = client.post(
            f"/api/monitors/{monitor_id}/restock", json={"delta": 5}
        )
        assert restock.status_code == 200
        deadline = time.time() + 6
        current = None
        while time.time() < deadline:
            monitors = client.get("/api/monitors").json()["items"]
            current = next(item for item in monitors if item["id"] == monitor_id)
            if current["restock_events"] > 0:
                break
            time.sleep(0.2)
        assert current is not None
        assert current["restock_events"] > 0
        assert current["last_stock"] == 5
        assert any(
            sample["restock_detected"] for sample in current["recent_samples"]
        )
    finally:
        client.post(f"/api/monitors/{monitor_id}/stop")
        client.delete(f"/api/monitors/{monitor_id}")


def test_experiment_a_detects_restock(client):
    target = _sku(client, "FOOD-SATO-NISHIKI-1K", "CHERRY-1K")
    response = client.post(
        "/api/experiments/A", json={"sku_id": target["sku"]["id"]}
    )
    assert response.status_code == 200, response.text
    payload = response.json()
    assert payload["status"] == "success"
    result = payload["result"]
    assert result["detected"] is True
    assert result["final_stock"] == 5
    assert result["validation"]["no_purchase_triggered"] is True


def test_experiment_c_compares_all_strategies(client):
    target = _sku(client, "FOOD-SATO-NISHIKI-1K", "CHERRY-1K")
    response = client.post(
        "/api/experiments/C", json={"sku_id": target["sku"]["id"]}
    )
    assert response.status_code == 200, response.text
    payload = response.json()
    assert payload["status"] == "success", payload["summary"]
    result = payload["result"]
    assert result["passed"] is True
    rows = {row["strategy"]: row for row in result["comparisons"]}
    assert set(rows) == {"atomic", "optimistic", "pessimistic", "queue", "none"}
    for name in ("atomic", "optimistic", "pessimistic", "queue"):
        assert rows[name]["success_count"] == 10
        assert rows[name]["final_stock"] == 0
        assert rows[name]["consistency_ok"] is True
        assert rows[name]["oversold"] is False
    assert rows["none"]["consistency_ok"] is False


def test_experiment_d_duplicate_requests_are_idempotent(client):
    target = _sku(client, "FOOD-SATO-NISHIKI-1K", "CHERRY-1K")
    response = client.post(
        "/api/experiments/D", json={"sku_id": target["sku"]["id"]}
    )
    assert response.status_code == 200, response.text
    payload = response.json()
    assert payload["status"] == "success"
    assert payload["result"]["passed"] is True
    assert payload["result"]["orders_created"] == 1
    assert payload["result"]["stock_decrement"] == 1
    assert payload["result"]["replay_count"] == 2


def test_experiment_b_twenty_bots_five_units(client):
    target = _sku(client, "FOOD-SATO-NISHIKI-1K", "CHERRY-1K")
    response = client.post(
        "/api/experiments/B", json={"sku_id": target["sku"]["id"]}
    )
    assert response.status_code == 200, response.text
    payload = response.json()
    assert payload["status"] == "success"
    result = payload["result"]
    assert result["passed"] is True
    assert result["race"]["success_count"] == 5
    assert result["race"]["final_stock"] == 0


def test_direct_purchase_duplicate_key(client):
    target = _sku(client, "FOOD-HOTATE-1K", "HOTATE-1K")
    key = f"pytest-dupe-{uuid.uuid4().hex}"
    headers = {"X-User-Id": "4"}
    common = {
        "sku_id": target["sku"]["id"],
        "quantity": 1,
        "idempotency_key": key,
        "source": "storefront",
    }
    first = client.post("/api/orders/purchase", json=common, headers=headers)
    second = client.post("/api/orders/purchase", json=common, headers=headers)
    assert first.status_code == 200 and first.json()["success"] is True
    assert second.status_code == 200 and second.json()["replay"] is True
    assert second.json()["order"]["order_no"] == first.json()["order"]["order_no"]
