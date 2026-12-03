param([Parameter(Mandatory)][string]$AiWorkerDir)

$ErrorActionPreference = 'Stop'
$requirements = Join-Path $AiWorkerDir 'requirements.txt'
if (-not (Test-Path -LiteralPath $requirements -PathType Leaf)) {
    throw "AI Worker requirements file not found: $requirements"
}

function Test-AiImports([string]$Python) {
    try {
        $null = & $Python -c 'import uvicorn, fastapi, pydantic, httpx, pypdf, docx, pdfplumber, pypdfium2, pytesseract, PIL, multipart' 2>&1
        return $LASTEXITCODE -eq 0
    } catch {
        return $false
    }
}

# Reuse an existing project environment when it is healthy.
$localPython = Join-Path $AiWorkerDir '.venv\Scripts\python.exe'
if (Test-Path -LiteralPath $localPython -PathType Leaf) {
    if (Test-AiImports $localPython) { return $localPython }
    Write-Host '  -> Local AI Worker .venv is incomplete; using the shared environment.' -ForegroundColor Yellow
}

$launcher = Get-Command py -ErrorAction SilentlyContinue
$launcherArgs = @('-3.11')
if (-not $launcher) {
    $launcher = Get-Command python -ErrorAction SilentlyContinue
    $launcherArgs = @()
}
if (-not $launcher) { throw 'Python 3.11 is required. Install it and restart the launcher.' }

try {
    $version = & $launcher.Source @launcherArgs -c 'import sys; print(sys.version_info.major * 100 + sys.version_info.minor)' 2>$null
} catch {
    throw 'Python 3.11 is required. Install it and restart the launcher.'
}
if ($LASTEXITCODE -ne 0 -or $version -ne '311') {
    throw 'Python 3.11 is required. Install it and restart the launcher.'
}

$hash = (Get-FileHash -LiteralPath $requirements -Algorithm SHA256).Hash.ToLowerInvariant().Substring(0, 16)
$cacheRoot = Join-Path $env:LOCALAPPDATA 'MidCV\ai-worker-venvs'
$venvDir = Join-Path $cacheRoot "py311-$hash"
$python = Join-Path $venvDir 'Scripts\python.exe'
$readyMarker = Join-Path $venvDir 'midcv-requirements-ready'

if (-not (Test-Path -LiteralPath $python -PathType Leaf)) {
    New-Item -ItemType Directory -Path $cacheRoot -Force | Out-Null
    Write-Host "  -> Creating shared AI Worker environment: $venvDir" -ForegroundColor Yellow
    & $launcher.Source @launcherArgs -m venv $venvDir | Out-Host
    if ($LASTEXITCODE -ne 0) { throw 'Could not create the AI Worker environment.' }
}

$ready = Test-Path -LiteralPath $readyMarker -PathType Leaf
if ($ready) {
    $ready = Test-AiImports $python
}
if (-not $ready) {
    Write-Host '  -> Installing AI Worker dependencies once for this requirements version...' -ForegroundColor Yellow
    & $python -m pip install --disable-pip-version-check --quiet -r $requirements | Out-Host
    if ($LASTEXITCODE -ne 0) { throw 'AI Worker dependency installation failed. The next launch will retry.' }
    if (-not (Test-AiImports $python)) { throw 'AI Worker dependencies installed but import verification failed.' }
    New-Item -ItemType File -Path $readyMarker -Force | Out-Null
}

return $python
