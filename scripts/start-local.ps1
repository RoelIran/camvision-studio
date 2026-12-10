param(
  [int]$Port = 8080,
  [switch]$Https
)

$ErrorActionPreference = "Stop"
$scriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$serverPy = Join-Path $scriptDir "dev_server.py"

$argsList = @($serverPy, "--port", $Port)
if ($Https) {
  $argsList += "--https"
}

Write-Host "Iniciando CamVision Studio en el puerto $Port..." -ForegroundColor Cyan
python @argsList
