# Fetches what is not in this repo. Needs: Windows, git, Node, and Path of Building (PoE2) installed.
# The desktop app ships its own copy of Path of Building (pob-bundle), so it needs none of these.
#   powershell -ExecutionPolicy Bypass -File setup.ps1
param(
  [string]$PoB = "$env:APPDATA\Path of Building Community (PoE2)",
  [string]$CheckerRepo = 'https://github.com/ets-public/poe2-upgrade-checker.git'
)
$ErrorActionPreference = 'Stop'
Set-Location -LiteralPath $PSScriptRoot
# the person's own Path of Building, unless the bundled copy is newer or there is none
function Get-PobVersion($dir) { try { [version]([xml](Get-Content -LiteralPath "$dir\manifest.xml" -Raw)).PoBVersion.Version.number } catch { [version]'0.0' } }
$bundle = "$PSScriptRoot\pob-bundle"
if ((Test-Path -LiteralPath "$bundle\lua51.dll") -and (-not (Test-Path -LiteralPath "$PoB\lua51.dll") -or (Get-PobVersion $PoB) -lt (Get-PobVersion $bundle))) { $PoB = $bundle }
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
# the C runtimes these two were built against, which a clean Windows does not have
foreach ($d in 'vcruntime140.dll', 'msvcr100.dll') { if (Test-Path -LiteralPath "$PoB\$d") { Copy-Item -LiteralPath "$PoB\$d" engine\host -Force } }

# working copies of PoB's files; the installed app is never changed
$parts = 'Classes','Data','Modules','TreeData','lua','GameVersions.lua','Launch.lua','LaunchServer.lua','UpdateApply.lua','UpdateCheck.lua','manifest.xml','changelog.txt','help.txt','LICENSE.md'
# a release may carry a newer copy than the installed Path of Building; never copy an older one over it
$from = if ((Get-PobVersion 'engine\pob') -gt (Get-PobVersion $PoB)) { (Resolve-Path 'engine\pob').Path } else { $PoB }
foreach ($dest in 'engine\pob', 'upgrade-checker\vendor\pob\src') {
  New-Item -ItemType Directory -Force $dest | Out-Null
  if ((Resolve-Path $dest).Path -eq $from) { continue }
  foreach ($p in $parts) { if (Test-Path -LiteralPath "$from\$p") { Copy-Item -LiteralPath "$from\$p" $dest -Recurse -Force } }
}
# tree and gem art are never shown (the engine runs headless); only these copies are touched, never the installed app
Remove-Item 'engine\pob\Data\Skills\*.dds.zst', 'upgrade-checker\vendor\pob\src\Data\Skills\*.dds.zst'
foreach ($t in 'engine\pob\TreeData', 'upgrade-checker\vendor\pob\src\TreeData') {
  if (Test-Path -LiteralPath $t) { Get-ChildItem -LiteralPath $t -Recurse -File | Where-Object { $_.Extension -notin '.lua', '.json' } | Remove-Item }
}
Copy-Item engine\HeadlessWrapper.lua, engine\_SimpleGraphic.def.lua upgrade-checker\vendor\pob\src -Force
$rt = 'upgrade-checker\vendor\pob\runtime'
New-Item -ItemType Directory -Force "$rt\lua" | Out-Null
Copy-Item engine\host\pobhost.exe, engine\host\*.dll $rt -Force
Copy-Item -Path "engine\pob\lua\*" "$rt\lua" -Recurse -Force
# the bundled copy has been taken into engine\pob above; keeping it would be a third copy on disk
if (Test-Path -LiteralPath $bundle) { Remove-Item -LiteralPath $bundle -Recurse -Force }
Write-Host 'Ready. Start with: node src/serve.js'
