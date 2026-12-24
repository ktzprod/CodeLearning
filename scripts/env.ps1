# Puts the project's own Node.js first on PATH, for this terminal only.
# Usage:  . .\scripts\env.ps1
$root = Split-Path -Parent $PSScriptRoot
$version = (Get-Content (Join-Path $root '.node-version')).Trim()
$nodeDir = Join-Path $root ".tools\node-$version-win-x64"
if (-not (Test-Path (Join-Path $nodeDir 'node.exe'))) {
    throw "Project Node.js is missing. Run scripts\setup.ps1 first."
}
if (-not $env:Path.StartsWith("$nodeDir;")) { $env:Path = "$nodeDir;$env:Path" }
