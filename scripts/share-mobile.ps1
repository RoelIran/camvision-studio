param(
  [int]$Port = 8080
)

$ErrorActionPreference = "Stop"
$scriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$serverPy = Join-Path $scriptDir "dev_server.py"

Write-Host "Iniciando CamVision Studio con enlace HTTPS público para celular..." -ForegroundColor Cyan
python $serverPy --port $Port --tunnel
