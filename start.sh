#!/usr/bin/env bash
# EC Concurrency Lab 一键启动脚本（macOS / Linux）
set -euo pipefail
cd "$(dirname "$0")"

PORT=8000
OPEN_BROWSER=1
RESET=0
SKIP_BUILD=0

while [[ $# -gt 0 ]]; do
  case "$1" in
    --port) PORT="$2"; shift 2 ;;
    --no-browser) OPEN_BROWSER=0; shift ;;
    --reset) RESET=1; shift ;;
    --skip-build) SKIP_BUILD=1; shift ;;
    *) echo "未知参数: $1"; exit 1 ;;
  esac
done

export PYTHONUTF8=1
step() { printf "\n==> %s\n" "$1"; }

# esbuild 会把较大的转换结果写到系统临时目录；部分杀毒软件在构建结束时仍持有
# 该文件，导致删除失败并报 "Access is denied"。构建期间改用项目内的临时目录。
BUILD_TMP="$(pwd)/.tmp/build"
mkdir -p "$BUILD_TMP"

build_frontend() {
  (cd frontend && TMPDIR="$BUILD_TMP" TMP="$BUILD_TMP" TEMP="$BUILD_TMP" npm run build)
}

find_python() {
  if [[ -x ".venv/bin/python" ]]; then
    if .venv/bin/python -c 'import sys; exit(0 if sys.version_info >= (3,10) else 1)'; then
      echo ".venv/bin/python"; return 0
    fi
    echo "错误：现有 .venv 的 Python 低于 3.10，请删除 .venv 后重试。" >&2
    return 1
  fi
  for candidate in python3.13 python3.12 python3.11 python3.10 python3 python; do
    if command -v "$candidate" >/dev/null 2>&1 && "$candidate" -c 'import sys; exit(0 if sys.version_info >= (3,10) else 1)' 2>/dev/null; then
      echo "$candidate"; return 0
    fi
  done
  echo "错误：未找到 Python 3.10+，请先安装。" >&2
  return 1
}

if ! command -v node >/dev/null 2>&1 || ! command -v npm >/dev/null 2>&1; then
  echo "错误：未找到 Node.js/npm，请安装 Node.js 18+。" >&2
  exit 1
fi
node -e "process.exit(Number(process.versions.node.split('.')[0]) >= 18 ? 0 : 1)" || {
  echo "错误：Node.js 版本过低，需要 18+。当前：$(node --version)" >&2
  exit 1
}

PYTHON="$(find_python)"
if [[ ! -x ".venv/bin/python" ]]; then
  step "创建 Python 虚拟环境 .venv"
  "$PYTHON" -m venv .venv
  PYTHON=".venv/bin/python"
fi

step "检查后端依赖"
if ! "$PYTHON" -c 'import fastapi, sqlalchemy, aiosqlite, uvicorn, pydantic' >/dev/null 2>&1; then
  "$PYTHON" -m pip install --upgrade pip
  "$PYTHON" -m pip install -r backend/requirements.txt
fi

if [[ ! -d frontend/node_modules ]]; then
  step "安装前端依赖（首次运行）"
  (cd frontend && npm install --no-audit --no-fund)
fi

if [[ ! -f frontend/dist/index.html ]]; then
  step "构建前端"
  build_frontend
elif [[ "$SKIP_BUILD" -eq 0 ]]; then
  # 简单增量判断：src 比产物新则重新构建
  if find frontend/src frontend/index.html frontend/package.json -newer frontend/dist/index.html -type f -print -quit 2>/dev/null | grep -q .; then
    step "检测到前端源码变化，重新构建"
    build_frontend
  fi
fi

if [[ "$RESET" -eq 1 ]]; then
  step "重置本地数据库"
  "$PYTHON" backend/init_db.py --reset
elif [[ ! -f data/eclab.db ]]; then
  step "初始化本地数据库"
  "$PYTHON" backend/init_db.py
fi

URL="http://127.0.0.1:${PORT}"
printf "\n启动 EC Concurrency Lab：%s\nAPI 文档：%s/docs\n按 Ctrl+C 停止。\n\n" "$URL" "$URL"

if [[ "$OPEN_BROWSER" -eq 1 ]]; then
  (sleep 3; if command -v xdg-open >/dev/null 2>&1; then xdg-open "$URL" >/dev/null 2>&1 || true; elif command -v open >/dev/null 2>&1; then open "$URL" >/dev/null 2>&1 || true; fi) &
fi

exec "$PYTHON" -m uvicorn app.main:app --app-dir backend --host 127.0.0.1 --port "$PORT"
