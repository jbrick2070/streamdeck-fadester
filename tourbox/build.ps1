param([string]$DotNet, [string]$OutDir=(Join-Path $PSScriptRoot 'dist'), [string]$Version)
$ErrorActionPreference='Stop'
# Without -Version, the release's own: Fadester Companion's version in installer/components.json, as the workflows pass it.
if (!$Version) { $Version=(Get-Content -Raw -Encoding UTF8 -LiteralPath (Join-Path $PSScriptRoot '..\installer\components.json') | ConvertFrom-Json).components.companion.version }
if ($Version -notmatch '^[a-zA-Z0-9.-]+$') { throw 'Invalid version.' }
if (!$DotNet) {
  $dot=Get-Command dotnet -ErrorAction SilentlyContinue
  if ($dot) {$DotNet=$dot.Source} else {$DotNet=Join-Path $env:LOCALAPPDATA 'FadesterBuildTools\dotnet\dotnet.exe'}
}
if (!(Test-Path -LiteralPath $DotNet)) {throw 'Build requires the .NET 8 SDK; pass -DotNet with its path.'}
$out=[IO.Path]::GetFullPath($OutDir)
$null=New-Item -ItemType Directory -Force -Path $out
$stage=Join-Path $out ("build-"+[Guid]::NewGuid().ToString('N'))
$bundle=Join-Path $stage 'Fadester Companion'
$sources=Join-Path $bundle 'source\tourbox'
$null=New-Item -ItemType Directory -Force -Path $sources
$presetDir=Join-Path $PSScriptRoot 'presets'
$presets=Join-Path $bundle 'presets'
$python=Get-Command python -ErrorAction SilentlyContinue
if (!$python) {throw 'Rebuilding from source requires Python 3 to validate the native presets. The distributed apps do not.'}
& $python.Source (Join-Path $presetDir 'build.py') --check --localized-out $presets
if($LASTEXITCODE){throw 'Native preset bytes do not match the control map.'}
$map=Get-Content -Raw -Encoding UTF8 -LiteralPath (Join-Path $presetDir 'map.json') | ConvertFrom-Json
foreach($bank in $map.presets.PSObject.Properties.Value){if (!(Test-Path -LiteralPath (Join-Path $presetDir $bank.file))) {throw "Missing preset: $($bank.file)"}}
$csproj=Join-Path $PSScriptRoot 'bridge\FadesterCompanionBridge.csproj'
# One version on every file: the panel's version attributes, and the bridge's (which it also reports over the
# whole-mix protocol and the VJster link's /whoami).
$numericVersion=if($Version -match '^(\d+)\.(\d+)\.(\d+)(?:\.(\d+))?'){"$($Matches[1]).$($Matches[2]).$($Matches[3]).$(if($Matches[4]){$Matches[4]}else{'0'})"}else{'0.0.0.0'}
& $DotNet publish $csproj -c Release -r win-x64 --self-contained true "-p:Version=$Version" "-p:AssemblyVersion=$numericVersion" "-p:FileVersion=$numericVersion" -p:IncludeSourceRevisionInInformationalVersion=false -p:PublishSingleFile=true -p:EnableCompressionInSingleFile=true -p:DebugType=None -p:IncludeNativeLibrariesForSelfExtract=true -o (Join-Path $stage 'publish') --nologo
if($LASTEXITCODE){throw 'Bridge publish failed.'}
Copy-Item -LiteralPath (Join-Path $stage 'publish\FadesterCompanionBridge.exe') -Destination $bundle
$panel=Join-Path $bundle 'Fadester Companion.exe'
$csc=Join-Path $env:WINDIR 'Microsoft.NET\Framework64\v4.0.30319\csc.exe'
& (Join-Path $PSScriptRoot 'native/build.ps1') -OutputPath (Join-Path $bundle 'FadesterNativeSlider.exe')
$panelSources=@(Get-ChildItem -LiteralPath (Join-Path $PSScriptRoot 'panel') -Filter '*.cs' -File | Select-Object -ExpandProperty FullName)
$panelVersion=Join-Path $stage 'PanelVersion.g.cs'
[IO.File]::WriteAllText($panelVersion,"[assembly: System.Reflection.AssemblyVersion(`"$numericVersion`")]`r`n[assembly: System.Reflection.AssemblyFileVersion(`"$numericVersion`")]`r`n[assembly: System.Reflection.AssemblyInformationalVersion(`"$Version`")]`r`n",[Text.UTF8Encoding]::new($false))
$panelSources+=$panelVersion
& $csc /nologo /target:winexe /optimize+ /codepage:65001 "/win32icon:$(Join-Path $PSScriptRoot 'panel\fadester.ico')" "/win32manifest:$(Join-Path $PSScriptRoot 'panel\app.manifest')" "/out:$panel" /r:System.dll /r:System.Core.dll /r:System.Drawing.dll /r:System.Windows.Forms.dll /r:System.Web.Extensions.dll @panelSources
if($LASTEXITCODE){throw 'Panel build failed.'}
$paneltest=Start-Process -WindowStyle Hidden -FilePath $panel -ArgumentList '--self-test' -PassThru -Wait
if($paneltest.ExitCode){throw 'Panel self-test failed.'}
$null=New-Item -ItemType Directory -Force $presets
Copy-Item -LiteralPath (Join-Path $presetDir 'map.json') -Destination $presets
Copy-Item -LiteralPath (Join-Path $presetDir 'gamepad.json') -Destination $presets
foreach($bank in $map.presets.PSObject.Properties.Value){Copy-Item -LiteralPath (Join-Path $presetDir $bank.file) -Destination $presets}
$repoRoot=Split-Path $PSScriptRoot
$vjObsCandidates=@(
  (Join-Path $repoRoot 'io.github.jbrick2070.fadester-for-obs.sdPlugin\bin\vjster\obs'),
  (Join-Path $repoRoot 'com.jbrick2070.vjster.sdPlugin\bin\obs')
)
$vjObsSrc=$vjObsCandidates | Where-Object { (Test-Path -LiteralPath (Join-Path $_ 'player.html')) -and (Test-Path -LiteralPath (Join-Path $_ 'player.js')) } | Select-Object -First 1
if(!$vjObsSrc){
  Push-Location $repoRoot
  try { & npm run build:vjster-page; if($LASTEXITCODE){throw 'VJster OBS page build failed.'} }
  finally { Pop-Location }
  $vjObsSrc=Join-Path $repoRoot 'com.jbrick2070.vjster.sdPlugin\bin\obs'
}
$vjObsDest=Join-Path $bundle 'vjster\obs'
$null=New-Item -ItemType Directory -Force $vjObsDest
Copy-Item -LiteralPath (Join-Path $vjObsSrc 'player.html') -Destination $vjObsDest
Copy-Item -LiteralPath (Join-Path $vjObsSrc 'player.js') -Destination $vjObsDest
& (Join-Path $bundle 'FadesterCompanionBridge.exe') --self-test --map (Join-Path $presets 'map.json')
if($LASTEXITCODE){throw 'Packaged bridge self-test failed.'}
# The help home's offline copy (help/<language>/…, START-HERE.html) from docs/help-src: what Help opens, in 13 languages.
Push-Location $repoRoot
try { & node --import tsx scripts/help/build-help.ts --offline $bundle --platform windows --version $Version }
finally { Pop-Location }
if($LASTEXITCODE){throw 'Offline help generation failed (run npm ci first).'}
foreach($locale in 'en','de','es','fr','it','ja','ko','nl','pt-BR','ru','tr','zh-CN','zh-TW'){
  if (!(Test-Path -LiteralPath (Join-Path $bundle "help\$locale\index.html") -PathType Leaf)) {throw "Missing offline help for $locale"}
  # Every page Help can open (PanelText.HelpPage): a missing one would open on the web, not in English.
  foreach($page in 'xbox','tourbox'){
    if (!(Test-Path -LiteralPath (Join-Path $bundle "help\$locale\$page.html") -PathType Leaf)) {throw "Missing offline help for $locale ($page.html)"}
  }
}
& node (Join-Path $repoRoot 'scripts\help\check-archive.mjs') $bundle windows
if($LASTEXITCODE){throw 'Packaged Windows offline help link/fragment check failed.'}
# The help's source (docs/help-src, scripts/help and what they read from the rest of the repository) is not copied
# into source\: it cannot be rebuilt from a part of it, and the Mac bundle does not carry it either. The repository
# and each release's source archive hold all of it.
$art=Join-Path $PSScriptRoot 'artwork'
foreach($bank in $map.presets.PSObject.Properties.Name){foreach($ext in 'svg','png'){if(!(Test-Path -LiteralPath (Join-Path $art "$bank-cover.$ext"))){throw "Missing $bank cover ($ext)."}}}
foreach($id in 'scenes','fade','audio','media','overlay','capture','transition','diagnostics'){if(!(Test-Path -LiteralPath (Join-Path $art "icons/$id.png"))){throw "Missing action icon $id."}}
foreach($id in 'stream-deck','opendeck','midi'){if(!(Test-Path -LiteralPath (Join-Path $art "devices/$id.png"))){throw "Missing controller picture $id."}}
Copy-Item -LiteralPath $art -Destination (Join-Path $bundle 'artwork') -Recurse
Copy-Item -LiteralPath $art -Destination (Join-Path $sources 'artwork') -Recurse
# GALLERY.txt (the notes for TourBox's preset gallery) is not for the person who downloads the ZIP: it goes with the source below.
Copy-Item -LiteralPath (Join-Path $PSScriptRoot 'README.md') -Destination $bundle
Copy-Item -LiteralPath (Join-Path $PSScriptRoot 'companion-steps.svg') -Destination $bundle
Copy-Item -LiteralPath (Join-Path $PSScriptRoot 'REFERENCE.md') -Destination $bundle
Copy-Item -LiteralPath (Join-Path $PSScriptRoot 'REHEARSAL.md') -Destination $bundle
$license=Join-Path (Split-Path $PSScriptRoot) 'LICENSE'
Copy-Item -LiteralPath $license -Destination $bundle
Copy-Item -LiteralPath $license -Destination (Join-Path $bundle 'source\LICENSE')
$sdkroot=Split-Path ([IO.Path]::GetFullPath($DotNet))
$notices=Join-Path $bundle 'runtime-notices'; $null=New-Item -ItemType Directory -Force $notices
foreach($doc in 'LICENSE.txt','ThirdPartyNotices.txt'){Copy-Item -LiteralPath (Join-Path $sdkroot $doc) -Destination $notices}
# Include human-editable corresponding source, excluding any SDK output or machine config.
foreach($file in Get-ChildItem -LiteralPath $PSScriptRoot -File) {if($file.Extension -in '.ps1','.md','.cjs','.txt') {Copy-Item -LiteralPath $file.FullName -Destination $sources}}
foreach($sub in 'presets','bridge','panel','tests','tests\portable','native'){
  $src=Join-Path $PSScriptRoot $sub; $dest=Join-Path $sources $sub
  $null=New-Item -ItemType Directory -Force $dest
  foreach($file in Get-ChildItem -LiteralPath $src -File){if($file.Extension -in '.tb','.json','.py','.cjs','.mjs','.cs','.csproj','.cpp','.vcxproj','.md','.ps1','.txt','.js','.xml','.ico','.manifest'){Copy-Item -LiteralPath $file.FullName -Destination $dest}}
}
# The packaged source must build as it is: every file the bridge project links from outside its folder ships too.
foreach($link in [regex]::Matches((Get-Content -Raw -LiteralPath $csproj),'Compile Include="([^"]+)"')){
  $rel=$link.Groups[1].Value.Replace('/',[IO.Path]::DirectorySeparatorChar)
  if(!(Test-Path -LiteralPath (Join-Path (Join-Path $sources 'bridge') $rel))){throw "The packaged source lacks $rel, which the bridge project builds."}
}
foreach($rel in 'vjster-page','vjster-page\src','src\vjster\shared','vjster-extension\src'){
  $src=Join-Path $repoRoot $rel; $dest=Join-Path (Join-Path $bundle 'source') $rel
  if(Test-Path -LiteralPath $src){
    $null=New-Item -ItemType Directory -Force $dest
    foreach($file in Get-ChildItem -LiteralPath $src -File){if($file.Extension -in '.ts','.html','.mjs','.json'){Copy-Item -LiteralPath $file.FullName -Destination $dest}}
  }
}
$zip=Join-Path $out ("Fadester-Companion-Windows-x64-"+$Version+'.zip')
Add-Type -AssemblyName System.IO.Compression.FileSystem
$tmpZip=Join-Path $stage 'candidate.zip'
[IO.Compression.ZipFile]::CreateFromDirectory($bundle,$tmpZip,[IO.Compression.CompressionLevel]::Optimal,$true)
[IO.File]::Copy($tmpZip,$zip,$true)
$hash=(Get-FileHash -LiteralPath $zip -Algorithm SHA256).Hash.ToLowerInvariant()
[IO.File]::WriteAllText($zip+'.sha256',"$hash  $([IO.Path]::GetFileName($zip))"+[Environment]::NewLine,[Text.UTF8Encoding]::new($false))
# Last step: the stage is complete. store\make-msix.ps1 packages only a stage that has this file, never one a failed run left.
[IO.File]::WriteAllText((Join-Path $stage 'build-complete.txt'),"$Version"+[Environment]::NewLine,[Text.UTF8Encoding]::new($false))
Write-Host "ZIP: $zip"
Write-Host "Runnable: $panel"
Write-Host "SHA256: $hash"
