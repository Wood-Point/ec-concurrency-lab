"""Isolated test database and FastAPI test client."""

from __future__ import annotations

import os
import shutil
import sys
from pathlib import Path

import pytest

TEST_ROOT = Path(__file__).resolve().parents[2] / ".pytest-data"
shutil.rmtree(TEST_ROOT, ignore_errors=True)
TEST_ROOT.mkdir(parents=True, exist_ok=True)
os.environ["ECLAB_DATA_DIR"] = str(TEST_ROOT)
os.environ["ECLAB_DB"] = str(TEST_ROOT / "test.db")
os.environ["ECLAB_FRONTEND_DIST"] = str(TEST_ROOT / "no-frontend")
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from fastapi.testclient import TestClient  # noqa: E402

from app.main import app  # noqa: E402


@pytest.fixture(scope="session")
def client():
    with TestClient(app) as test_client:
        yield test_client
    shutil.rmtree(TEST_ROOT, ignore_errors=True)


def pytest_sessionfinish(session, exitstatus):  # noqa: ANN001
    shutil.rmtree(TEST_ROOT, ignore_errors=True)
