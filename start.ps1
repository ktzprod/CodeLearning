# Builds the website and starts it on http://localhost:8000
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
    npm start
} finally {
    Pop-Location
}
