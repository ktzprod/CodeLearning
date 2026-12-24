# Installs everything the project needs without touching the system Node.js.
#   -Tests   also downloads the browsers that Playwright uses
param([switch]$Tests)

$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'   # Invoke-WebRequest is very slow with its progress bar
$root = Split-Path -Parent $PSScriptRoot
$version = (Get-Content (Join-Path $root '.node-version')).Trim()
$name = "node-$version-win-x64"
$tools = Join-Path $root '.tools'

function Assert-Success([string]$step) {
    if ($LASTEXITCODE -ne 0) { throw "$step failed (exit code $LASTEXITCODE)" }
}

if (-not (Get-Command uv -ErrorAction SilentlyContinue)) {
    throw 'uv is required to run the Python server. Install it from https://docs.astral.sh/uv/'
}

if (-not (Test-Path (Join-Path $tools "$name\node.exe"))) {
    Write-Host "Downloading Node.js $version for this project only..."
    New-Item -ItemType Directory -Force $tools | Out-Null
    $zip = Join-Path $tools "$name.zip"
    Invoke-WebRequest -UseBasicParsing "https://nodejs.org/dist/$version/$name.zip" -OutFile $zip
    $sums = (Invoke-WebRequest -UseBasicParsing "https://nodejs.org/dist/$version/SHASUMS256.txt").Content
    $line = ($sums -split "`n") | Where-Object { $_ -match "\s$([regex]::Escape($name)).zip\s*$" }
    $expected = ($line -split '\s+')[0]
    $actual = (Get-FileHash $zip -Algorithm SHA256).Hash
    if (-not $expected -or $actual -ne $expected) {
        Remove-Item $zip
        throw 'The Node.js download does not match its published checksum.'
    }
    Expand-Archive $zip -DestinationPath $tools -Force
    Remove-Item $zip
}

. (Join-Path $PSScriptRoot 'env.ps1')
Push-Location $root
try {
    if (Test-Path 'package-lock.json') {
        npm ci
        Assert-Success 'npm ci'
    }
    if (Test-Path 'server\pyproject.toml') {
        uv sync --project server
        Assert-Success 'uv sync'
    }
    if ($Tests) {
        npx playwright install chromium firefox webkit
        Assert-Success 'Playwright browser install'
    }
} finally {
    Pop-Location
}
Write-Host 'Setup finished.'
