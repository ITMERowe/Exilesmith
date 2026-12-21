# Builds dist\Exilesmith-Setup.exe and dist\Exilesmith-Portable.zip. Run setup.ps1 once first.
$ErrorActionPreference = 'Stop'
$root = Split-Path $PSScriptRoot
Set-Location -LiteralPath $root
# the version package.json names, not whichever download happens to sort last
$version = (Get-Content package.json -Raw | ConvertFrom-Json).devDependencies.electron
$electron = (Get-ChildItem "$env:LOCALAPPDATA\electron\Cache" -Recurse -Filter "electron-v$version-win32-x64.zip" -ErrorAction SilentlyContinue | Select-Object -First 1).FullName
if (-not $electron) { throw 'Electron is not downloaded. Run: npm install' }
if (-not (Test-Path engine\host\pobhost.exe)) { throw 'Run setup.ps1 first.' }
$csc = "$env:WINDIR\Microsoft.NET\Framework64\v4.0.30319\csc.exe"
$refs = '/r:System.Windows.Forms.dll', '/r:System.Drawing.dll', '/r:System.IO.Compression.dll', '/r:System.IO.Compression.FileSystem.dll', '/r:Microsoft.CSharp.dll'
Add-Type -AssemblyName System.IO.Compression.FileSystem

if (Test-Path dist) { Remove-Item dist -Recurse -Force }
$app = 'dist\Exilesmith'
[IO.Compression.ZipFile]::ExtractToDirectory($electron, "$root\$app")
Rename-Item "$app\electron.exe" 'Exilesmith.exe'
Remove-Item "$app\resources\default_app.asar"
Add-Type -Path installer\SetIcon.cs
[SetIcon]::Apply("$root\$app\Exilesmith.exe", "$root\web\icon.ico")

# our files only: nothing of Path of Building, no builds, no local drafts
$res = "$app\resources\app"
New-Item -ItemType Directory -Force "$res\engine\host", "$res\upgrade-checker" | Out-Null
Copy-Item src, web $res -Recurse
Copy-Item package.json, setup.ps1, LICENSE, README.md $res
Copy-Item engine\*.lua $res\engine
Copy-Item engine\host\pobhost.exe, engine\host\pobhost.cs $res\engine\host
# only what the app loads from it, not its docs, tests or tooling
foreach ($p in 'src', 'pob', 'LICENSE', 'package.json') { Copy-Item "upgrade-checker\$p" "$res\upgrade-checker" -Recurse }

& $csc /nologo /target:winexe /win32icon:web\icon.ico /platform:x64 /out:$app\Uninstall.exe $refs installer\Setup.cs
if ($LASTEXITCODE) { throw 'Could not build the uninstaller.' }
[IO.Compression.ZipFile]::CreateFromDirectory("$root\$app", "$root\dist\app.zip")
& $csc /nologo /target:winexe /win32icon:web\icon.ico /platform:x64 /out:dist\Exilesmith-Setup.exe /resource:dist\app.zip,app.zip $refs installer\Setup.cs
if ($LASTEXITCODE) { throw 'Could not build the installer.' }

# portable: no uninstaller, and the marker keeps its data beside it
Remove-Item dist\app.zip, "$app\Uninstall.exe"
Set-Content "$res\portable" 'data is kept in the data folder beside Exilesmith.exe'
[IO.Compression.ZipFile]::CreateFromDirectory("$root\$app", "$root\dist\Exilesmith-Portable.zip", 'Optimal', $true)
Remove-Item $app -Recurse -Force
Get-ChildItem dist -File | ForEach-Object { '{0}  {1:N0} MB' -f $_.Name, ($_.Length / 1MB) }
