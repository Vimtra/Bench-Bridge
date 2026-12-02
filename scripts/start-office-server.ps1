# Starts BenchBridge for the office network (http://<this-pc>:3000).
# Usage (PowerShell, from anywhere):
#   & "D:\Bench Sales Website\scripts\start-office-server.ps1"          # start the last build
#   & "D:\Bench Sales Website\scripts\start-office-server.ps1" -Build   # rebuild first (after code changes)
param([switch]$Build)

$ErrorActionPreference = "Stop"
Set-Location (Split-Path -Parent $PSScriptRoot)

# The office-network IP = the adapter that has a default gateway (skips VirtualBox/WSL/Docker adapters).
$ip = (Get-NetIPConfiguration |
  Where-Object { $_.IPv4DefaultGateway -and $_.NetAdapter.Status -eq "Up" } |
  Select-Object -First 1).IPv4Address.IPAddress

$envFile = ".env.production.local"
$siteUrl = "http://${ip}:3000"
$current = if (Test-Path $envFile) { (Get-Content $envFile | Select-String "^NEXT_PUBLIC_SITE_URL=").Line } else { "" }
if ($ip -and $current -ne "NEXT_PUBLIC_SITE_URL=$siteUrl") {
  Write-Host "This PC's IP is now $ip, updating $envFile and rebuilding." -ForegroundColor Yellow
  "# Production build for office-network hosting (git-ignored).`nNEXT_PUBLIC_SITE_URL=$siteUrl" | Out-File $envFile -Encoding utf8
  $Build = $true
}

if ($Build -or -not (Test-Path ".next\BUILD_ID")) {
  Write-Host "Building BenchBridge..." -ForegroundColor Cyan
  npm.cmd run build
  if ($LASTEXITCODE -ne 0) { throw "Build failed" }
}

Write-Host ""
Write-Host "BenchBridge is starting. Share either address with coworkers on this network:" -ForegroundColor Green
Write-Host "  http://${env:COMPUTERNAME}:3000"
if ($ip) { Write-Host "  $siteUrl" }
Write-Host "Keep this window open; closing it stops the portal." -ForegroundColor Yellow
Write-Host ""
npm.cmd run start:lan
