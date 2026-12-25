# Builds the website and starts it on http://localhost:8000
# With -Phone, phones and tablets on the same network can open it too.
param([switch]$Phone)
$ErrorActionPreference = 'Stop'
$version = (Get-Content (Join-Path $PSScriptRoot '.node-version')).Trim()
$ready = (Test-Path (Join-Path $PSScriptRoot ".tools\node-$version-win-x64\node.exe")) -and
         (Test-Path (Join-Path $PSScriptRoot 'node_modules')) -and
         (Test-Path (Join-Path $PSScriptRoot 'server\.venv'))
if (-not $ready) { & (Join-Path $PSScriptRoot 'scripts\setup.ps1') }
. (Join-Path $PSScriptRoot 'scripts\env.ps1')
Push-Location $PSScriptRoot
try {
    npm run build
    if ($LASTEXITCODE -ne 0) { throw 'The website could not be built.' }
    Write-Host "`nOpen http://localhost:8000 in your browser. Press Ctrl+C here to stop.`n" -ForegroundColor Yellow
    if ($Phone) {
        $address = (Get-NetIPConfiguration | Where-Object { $_.IPv4DefaultGateway -and $_.NetAdapter.Status -eq 'Up' } | Select-Object -First 1).IPv4Address.IPAddress | Select-Object -First 1
        if (-not $address) { throw 'This computer is not connected to a network.' }
        Write-Host "On your phone, open http://${address}:8000`nIf Windows asks about Python and the network, allow it.`n" -ForegroundColor Yellow
        $env:UVICORN_HOST = '0.0.0.0'
    }
    npm start
} finally {
    Remove-Item Env:UVICORN_HOST -ErrorAction SilentlyContinue
    Pop-Location
}
