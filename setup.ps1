# Fetches what is not in this repo. Needs: Windows, git, Node, and Path of Building (PoE2) installed.
#   powershell -ExecutionPolicy Bypass -File setup.ps1
param(
  [string]$PoB = "$env:APPDATA\Path of Building Community (PoE2)",
  [string]$CheckerRepo = 'https://github.com/ets-public/poe2-upgrade-checker.git'
)
$ErrorActionPreference = 'Stop'
Set-Location -LiteralPath $PSScriptRoot
if (-not (Test-Path -LiteralPath "$PoB\lua51.dll")) { throw "Path of Building (PoE2) not found in $PoB. Pass -PoB <folder>." }

if (-not (Test-Path upgrade-checker)) {
  git clone --quiet $CheckerRepo upgrade-checker
  git -C upgrade-checker checkout --quiet a27b4f5   # the version this app was built against
  if ($LASTEXITCODE) { throw 'Could not get poe2-upgrade-checker.' }
}

# one number more than the upgrade finder reports: item verdicts need it to see leech
$lua = 'upgrade-checker\pob\server.lua'
$code = [IO.File]::ReadAllText("$PSScriptRoot\$lua")
if (-not $code.Contains('LifeLeechGainRate')) {
  [IO.File]::WriteAllText("$PSScriptRoot\$lua", $code.Replace('EHPSurvivalTime = num(o.EHPSurvivalTime),', 'EHPSurvivalTime = num(o.EHPSurvivalTime), LifeLeechGainRate = num(o.LifeLeechGainRate),'))
}

# the calculation host runs PoB's Lua with PoB's own LuaJIT
$csc = "$env:WINDIR\Microsoft.NET\Framework64\v4.0.30319\csc.exe"
# the installed app ships it already built
if (-not (Test-Path engine\host\pobhost.exe)) {
  & $csc /nologo /platform:x64 /out:engine\host\pobhost.exe engine\host\pobhost.cs
  if ($LASTEXITCODE) { throw 'Could not build pobhost.exe.' }
}
Copy-Item -LiteralPath "$PoB\lua51.dll", "$PoB\lua-utf8.dll" engine\host -Force

# working copies of PoB's files; the installed app is never changed
$parts = 'Classes','Data','Modules','TreeData','lua','GameVersions.lua','Launch.lua','LaunchServer.lua','UpdateApply.lua','UpdateCheck.lua','manifest.xml','changelog.txt','help.txt','LICENSE.md'
foreach ($dest in 'engine\pob', 'upgrade-checker\vendor\pob\src') {
  New-Item -ItemType Directory -Force $dest | Out-Null
  foreach ($p in $parts) { if (Test-Path -LiteralPath "$PoB\$p") { Copy-Item -LiteralPath "$PoB\$p" $dest -Recurse -Force } }
}
Copy-Item engine\HeadlessWrapper.lua, engine\_SimpleGraphic.def.lua upgrade-checker\vendor\pob\src -Force
$rt = 'upgrade-checker\vendor\pob\runtime'
New-Item -ItemType Directory -Force "$rt\lua" | Out-Null
Copy-Item engine\host\pobhost.exe, engine\host\lua51.dll, engine\host\lua-utf8.dll $rt -Force
Copy-Item -Path "engine\pob\lua\*" "$rt\lua" -Recurse -Force
Write-Host 'Ready. Start with: node src/serve.js'
