# Puts the site online from this computer, through a Cloudflare tunnel. See docs/online.md.
#   online.ps1                       starts the site, the tunnel and the daily backups
#   online.ps1 local                 the same without the tunnel, to try it on this computer
#   online.ps1 invite "Family of Zoe" --players 3    any other word goes to app.manage
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'   # downloads are very slow with the progress bar
$root = $PSScriptRoot
$folder = Join-Path $root 'data\online'    # accounts, backups and the key of the tunnel. Git ignores it
$port = 8100
$python = Join-Path $root 'server\.venv\Scripts\python.exe'
$version = '2026.12.2'
$checksum = '6957105acaf646bd45a85f651057bde93738a7124dc41d6324f8abfe530a7264'
$cloudflared = Join-Path $root ".tools\cloudflared-$version.exe"

function Assert-Success([string]$step) {
    if ($LASTEXITCODE -ne 0) { throw "$step failed (exit code $LASTEXITCODE)" }
}

# --- settings, the same file as for a server ---
$settings = @{}
$file = Join-Path $root 'deploy\.env'
if (-not (Test-Path $file)) { throw 'Copy deploy\.env.example to deploy\.env and fill it in first.' }
foreach ($line in [IO.File]::ReadAllLines($file)) {
    if ($line -match '^\s*(\w+)\s*=\s*(.*?)\s*$') { $settings[$Matches[1]] = $Matches[2].Trim('"', "'") }
}
foreach ($name in 'DOMAIN', 'OWNER', 'CONTACT') {
    if (-not $settings[$name]) { throw "Fill in $name in deploy\.env first." }
}
$domain = $settings['DOMAIN']
$env:CODELEARNING_DB = Join-Path $folder 'site.db'
$env:CODELEARNING_BACKUPS = Join-Path $folder 'backups'
$env:CODELEARNING_SITE = Join-Path $root 'web\dist-online'   # apart from start.ps1, which rebuilds web\dist
$env:CODELEARNING_HTTPS = '1'
$env:CODELEARNING_INVITES = if ($settings['INVITES'] -eq '0') { '0' } else { '1' }
$env:CODELEARNING_OWNER = $settings['OWNER']
$env:CODELEARNING_CONTACT = $settings['CONTACT']
$env:CODELEARNING_TUNNEL = 'Cloudflare'
$env:PYTHONUTF8 = '1'

# --- programs ---
$node = (Get-Content (Join-Path $root '.node-version')).Trim()
$ready = (Test-Path (Join-Path $root ".tools\node-$node-win-x64\node.exe")) -and
         (Test-Path (Join-Path $root 'node_modules')) -and (Test-Path $python)
if (-not $ready) { & (Join-Path $root 'scripts\setup.ps1') }
New-Item -ItemType Directory -Force $folder | Out-Null

if ($args.Count -and $args[0] -ne 'local') {
    Push-Location (Join-Path $root 'server')
    try { & $python -m app.manage @args } finally { Pop-Location }
    exit $LASTEXITCODE
}

$tunnel = $null
if (-not $args.Count) {
    if (-not (Test-Path $cloudflared)) {
        Write-Host "Downloading cloudflared $version (56 MB) for this project only..."
        $part = "$cloudflared.part"
        Invoke-WebRequest -UseBasicParsing "https://github.com/cloudflare/cloudflared/releases/download/$version/cloudflared-windows-amd64.exe" -OutFile $part
        if ((Get-FileHash $part -Algorithm SHA256).Hash -ne $checksum) {
            Remove-Item $part
            throw 'The cloudflared download does not match its published checksum.'
        }
        Move-Item $part $cloudflared
    }
    # The first time, Cloudflare asks in the browser which domain this computer may use.
    if (-not (Test-Path (Join-Path $HOME '.cloudflared\cert.pem'))) {
        & $cloudflared tunnel login
        Assert-Success 'Signing in to Cloudflare'
    }
    $key = Join-Path $folder 'tunnel.json'
    if (-not (Test-Path $key)) {
        & $cloudflared tunnel create --credentials-file $key ($domain -replace '\.', '-')
        Assert-Success 'Creating the tunnel'
    }
    $tunnel = (Get-Content $key -Raw | ConvertFrom-Json).TunnelID
    $routed = Join-Path $folder 'routed.txt'
    if (-not (Test-Path $routed) -or (Get-Content $routed) -ne "$tunnel $domain") {
        foreach ($name in $domain, "www.$domain") {
            & $cloudflared tunnel route dns $tunnel $name
            Assert-Success "Leading $name to this computer. If it already has an A or AAAA record at Cloudflare, delete that record there, then start again. This step"
        }
        Set-Content $routed "$tunnel $domain"
    }
    $config = Join-Path $folder 'tunnel.yml'
    [IO.File]::WriteAllText($config, @"
tunnel: $tunnel
credentials-file: '$key'
no-autoupdate: true
ingress:
  - hostname: $domain
    service: http://127.0.0.1:$port
  - hostname: www.$domain
    service: http://127.0.0.1:$port
  - service: http_status:404
"@)
}

# --- the website ---
. (Join-Path $root 'scripts\env.ps1')
Push-Location $root
try {
    npm run build -- --outDir dist-online --emptyOutDir --logLevel warn
    Assert-Success 'Building the website'
} finally { Pop-Location }

# Windows must not fall asleep while the site is online. The screen may.
Add-Type -Namespace Pyxelia -Name Power -MemberDefinition '[DllImport("kernel32.dll")] public static extern uint SetThreadExecutionState(uint state);'
[void][Pyxelia.Power]::SetThreadExecutionState([uint32]2147483649)

$programs = @(
    @{ name = 'site'; file = $python; words = "-m uvicorn app.main:app --port $port --no-access-log" }
    @{ name = 'daily backups'; file = $python; words = '-m app.manage daily --forever' }
)
if ($tunnel) { $programs += @{ name = 'tunnel'; file = $cloudflared; words = "tunnel --config `"$config`" --loglevel warn run" } }

function Start-Part($part) {
    $part.process = Start-Process $part.file $part.words -WorkingDirectory (Join-Path $root 'server') -NoNewWindow -PassThru
}
try {
    foreach ($part in $programs) { Start-Part $part; Start-Sleep 3 }
    $address = if ($tunnel) { "https://$domain" } else { "http://localhost:$port" }
    Write-Host "`nThe site is on $address while this window stays open. Press Ctrl+C here to stop.`n" -ForegroundColor Yellow
    while ($true) {
        Start-Sleep 5
        foreach ($part in $programs) {
            if ($part.process.HasExited) {
                Write-Host "$(Get-Date -Format 'HH:mm') The $($part.name) stopped. Starting it again." -ForegroundColor Yellow
                Start-Sleep 5
                Start-Part $part
            }
        }
    }
} finally {
    foreach ($part in $programs) {
        # Python starts a second process of its own, so end the whole family.
        if ($part.process -and -not $part.process.HasExited) { taskkill /PID $part.process.Id /T /F | Out-Null }
    }
    [void][Pyxelia.Power]::SetThreadExecutionState([uint32]2147483648)
}
