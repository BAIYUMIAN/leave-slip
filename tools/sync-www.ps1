# Copy repository static files into www/ for Capacitor packaging.
# www/ is a build artifact and is ignored by .gitignore. Never edit it by hand.

$ErrorActionPreference = 'Stop'

$root = Split-Path -Parent $PSScriptRoot
$www = Join-Path $root 'www'

if (Test-Path $www) { Remove-Item $www -Recurse -Force }
New-Item -ItemType Directory -Path $www | Out-Null

Copy-Item (Join-Path $root 'index.html') $www
Copy-Item (Join-Path $root 'version.json') $www

# js must be copied as a whole directory:
# js/vendor/modern-screenshot.js is the only dependency of the export feature
foreach ($d in @('css', 'js', 'assets')) {
    Copy-Item (Join-Path $root $d) (Join-Path $www $d) -Recurse
}

$n = (Get-ChildItem $www -Recurse -File | Measure-Object).Count
Write-Host "www synced: $n files"
