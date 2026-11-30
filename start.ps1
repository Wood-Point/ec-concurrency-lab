#Requires -Version 5.1
<#
    EC Concurrency Lab 一键启动脚本（Windows）
    - 检查 Python 3.10+ 与 Node.js 18+
    - 创建 .venv、安装后端依赖
    - 安装前端依赖并构建生产包
    - 初始化 SQLite（如不存在）
    - 启动 FastAPI（同时托管前端）并在浏览器打开

    示例：
      .\start.ps1                    # 默认 http://127.0.0.1:8000
      .\start.ps1 -NoBrowser         # 不自动打开浏览器
      .\start.ps1 -Reset             # 重置本地数据库并重新填充种子数据
      .\start.ps1 -Port 8010         # 修改端口
      .\start.ps1 -SkipBuild         # 跳过前端构建（dist 已存在时）
#>
[CmdletBinding()]
param(
    [switch]$NoBrowser,
    [switch]$Reset,
    [switch]$SkipBuild,
    [int]$Port = 8000
)

$ErrorActionPreference = 'Stop'
Set-Location $PSScriptRoot
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
$env:PYTHONUTF8 = '1'

$root = (Get-Location).Path
$venvPython = Join-Path $root '.venv\Scripts\python.exe'
$frontend = Join-Path $root 'frontend'
$distIndex = Join-Path $frontend 'dist\index.html'
$databaseFile = Join-Path $root 'data\eclab.db'

function Write-Step([string]$message) {
    Write-Host ""
    Write-Host "==> $message" -ForegroundColor Cyan
}

function Test-Python310([string]$pythonExe) {
    if (-not $pythonExe) { return $false }
    try {
        & $pythonExe -c "import sys; sys.exit(0 if sys.version_info >= (3, 10) else 1)" 2>$null
        return ($LASTEXITCODE -eq 0)
    } catch {
        return $false
    }
}

function Find-Python {
    if (Test-Path $venvPython) {
        if (-not (Test-Python310 $venvPython)) {
            throw "现有 .venv 的 Python 版本低于 3.10。请删除 .venv 后重新运行 start.ps1，或安装 Python 3.10+。"
        }
        return $venvPython
    }

    $candidate = $null
    $pyLauncher = Get-Command py -ErrorAction SilentlyContinue
    if ($pyLauncher) {
        foreach ($version in @('3.13', '3.12', '3.11', '3.10')) {
            try {
                $path = & py "-$version" -c "import sys; print(sys.executable)" 2>$null
                if ($LASTEXITCODE -eq 0 -and $path -and (Test-Path $path.Trim())) {
                    $candidate = $path.Trim()
                    break
                }
            } catch {
                continue
            }
        }
    }
    if (-not $candidate) {
        foreach ($commandName in @('python', 'python3')) {
            $command = Get-Command $commandName -ErrorAction SilentlyContinue
            if ($command -and (Test-Python310 $command.Source)) {
                $candidate = $command.Source
                break
            }
        }
    }
    if (-not $candidate) {
        throw "未找到 Python 3.10+。请安装 Python 3.10/3.11/3.12/3.13（安装时勾选 Add to PATH），再运行本脚本。"
    }

    Write-Step "创建 Python 虚拟环境 .venv（首次运行）"
    & $candidate -m venv (Join-Path $root '.venv')
    if ($LASTEXITCODE -ne 0 -or -not (Test-Path $venvPython)) {
        throw "创建虚拟环境失败。请确认 Python 安装完整，并检查 .venv 目录权限。"
    }
    return $venvPython
}

function Test-NodeVersion {
    $nodeCommand = Get-Command node -ErrorAction SilentlyContinue
    $npmCommand = Get-Command npm -ErrorAction SilentlyContinue
    if (-not $nodeCommand -or -not $npmCommand) {
        throw "未找到 Node.js/npm。请安装 Node.js 18+（https://nodejs.org/）后重试。"
    }
    & node -e "process.exit(Number(process.versions.node.split('.')[0]) >= 18 ? 0 : 1)"
    if ($LASTEXITCODE -ne 0) {
        throw "Node.js 版本过低。需要 Node.js 18+。当前版本：$(& node --version)"
    }
}

Write-Host "==============================================" -ForegroundColor DarkRed
Write-Host "  EC Concurrency Lab — 日式电商并发实验平台" -ForegroundColor White
Write-Host "  完全本地 / 虚构数据 / 无真实支付" -ForegroundColor DarkGray
Write-Host "==============================================" -ForegroundColor DarkRed

if (Get-Command Get-NetTCPConnection -ErrorAction SilentlyContinue) {
    $occupied = Get-NetTCPConnection -LocalPort $Port -State Listen -ErrorAction SilentlyContinue
    if ($occupied) {
        throw "端口 $Port 已被占用。请关闭占用进程，或使用 .\start.ps1 -Port 8010 指定其他端口。"
    }
}

$python = Find-Python
Write-Step "检查后端依赖"
# 探测依赖时临时关闭 Stop：Windows PowerShell 5.1 会把被重定向的 stderr 当成
# 终止错误，导致首次运行（依赖尚未安装）在进入安装分支之前就退出。
$previousEap = $ErrorActionPreference
$ErrorActionPreference = 'Continue'
& $python -c "import fastapi, sqlalchemy, aiosqlite, uvicorn, pydantic" 2>&1 | Out-Null
$depsReady = ($LASTEXITCODE -eq 0)
$ErrorActionPreference = $previousEap
if (-not $depsReady) {
    Write-Host "未检测到完整依赖，正在安装 backend/requirements.txt …" -ForegroundColor Yellow
    & $python -m pip install --upgrade pip
    & $python -m pip install -r (Join-Path $root 'backend\requirements.txt')
    if ($LASTEXITCODE -ne 0) {
        throw "后端依赖安装失败。请检查网络或配置 pip 镜像（例如 PIP_INDEX_URL）后重试。"
    }
} else {
    Write-Host "后端依赖已就绪。" -ForegroundColor Green
}

Test-NodeVersion

$nodeModules = Join-Path $frontend 'node_modules'
if (-not (Test-Path $nodeModules)) {
    Write-Step "安装前端依赖（首次运行，可能需要几分钟）"
    Push-Location $frontend
    try {
        & npm install --no-audit --no-fund
        if ($LASTEXITCODE -ne 0) {
            throw "前端依赖安装失败。请检查 npm 网络/镜像配置。"
        }
    } finally {
        Pop-Location
    }
}

$needsBuild = -not (Test-Path $distIndex)
if (-not $needsBuild -and -not $SkipBuild) {
    $distTime = (Get-Item $distIndex).LastWriteTimeUtc
    $sourceItems = @()
    $sourceItems += Get-ChildItem -Path (Join-Path $frontend 'src') -Recurse -File
    $sourceItems += Get-Item (Join-Path $frontend 'index.html'), (Join-Path $frontend 'package.json'), (Join-Path $frontend 'vite.config.ts')
    $newestSource = $sourceItems | Sort-Object LastWriteTimeUtc -Descending | Select-Object -First 1
    if ($newestSource -and $newestSource.LastWriteTimeUtc -gt $distTime) {
        $needsBuild = $true
    }
}
if ($needsBuild -and -not $SkipBuild) {
    Write-Step "构建前端生产包"
    # esbuild 会把较大的转换结果写到系统临时目录；Windows Defender 的实时扫描
    # 可能在构建结束时仍持有该文件，导致 esbuild 删除失败并报 "Access is denied"。
    # 构建期间改用项目内的临时目录，构建完成后恢复。
    $buildTmp = Join-Path $root '.tmp\build'
    New-Item -ItemType Directory -Force -Path $buildTmp | Out-Null
    $previousTmp = $env:TMP
    $previousTemp = $env:TEMP
    $env:TMP = $buildTmp
    $env:TEMP = $buildTmp
    Push-Location $frontend
    try {
        & npm run build
        if ($LASTEXITCODE -ne 0) {
            throw "前端构建失败。请运行 'cd frontend; npm run build' 查看详细信息。"
        }
    } finally {
        Pop-Location
        $env:TMP = $previousTmp
        $env:TEMP = $previousTemp
    }
} elseif (-not (Test-Path $distIndex)) {
    throw "未找到 frontend/dist。请先运行 'cd frontend; npm run build'，或去掉 -SkipBuild。"
}

Write-Step "初始化本地数据库"
$initArgs = @((Join-Path $root 'backend\init_db.py'))
if ($Reset) { $initArgs += '--reset' }
elseif (Test-Path $databaseFile) {
    Write-Host "数据库已存在：$databaseFile" -ForegroundColor Green
    $initArgs = $null
}
if ($initArgs) {
    & $python @initArgs
    if ($LASTEXITCODE -ne 0) {
        throw "数据库初始化失败。"
    }
}

$url = "http://127.0.0.1:$Port"
Write-Host ""
Write-Host "==============================================" -ForegroundColor DarkRed
Write-Host "  模拟商城已准备启动" -ForegroundColor Green
Write-Host "  URL       : $url" -ForegroundColor White
Write-Host "  API Docs  : $url/docs" -ForegroundColor White
Write-Host "  Health    : $url/api/health" -ForegroundColor White
Write-Host "  停止服务  : Ctrl+C" -ForegroundColor DarkGray
Write-Host "==============================================" -ForegroundColor DarkRed
Write-Host ""

if (-not $NoBrowser) {
    Start-Job -ScriptBlock {
        param($targetUrl)
        Start-Sleep -Seconds 3
        try { Start-Process $targetUrl | Out-Null } catch { }
    } -ArgumentList $url | Out-Null
}

Push-Location $root
try {
    & $python -m uvicorn app.main:app --app-dir backend --host 127.0.0.1 --port $Port
} finally {
    Pop-Location
}
