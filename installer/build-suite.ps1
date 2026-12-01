# Builds the Fadester Suite Setup for Windows x64.
#
#   .\installer\build-suite.ps1 -CompanionBuild "<...>\build-<id>\Fadester Companion" [-OutDir dist] [-Manifest components.json]
#                               [-LocalArtifacts <folder>] [-Candidate <folder>] [-DownloadOnly] [-Define NAME=VALUE ...]
#                               [-Iscc <path to ISCC.exe>]
#
# 1. Every pinned input in components.json is taken from -LocalArtifacts (when a file of that name is there) or
#    downloaded, then checked against its SHA-256. Any mismatch stops the build before anything is compiled.
# 2. The Fadester Companion must come from a finished tourbox\build.ps1 run (build-complete.txt beside its folder).
#    It is wrapped in its own installer (FadesterCompanion.iss) with its own uninstall entry.
#    With -Candidate (the folder scripts\suite\package-candidate.ts writes, release\candidates\windows-macos),
#    Fadester for OBS is this commit's own build as well, checked against the hash in its CANDIDATE.json; without it
#    it is the pinned published file. A release build uses -Candidate, so the setup attached to a release carries
#    that release's plugin, not the one before it.
#    The VJster Chrome extension is not in the setup any more (it is on the Chrome Web Store; the all-sites build
#    stays on the GitHub release page), so nothing of it is downloaded, checked or unpacked here.
# 3. FadesterSuite.iss chains the three plugins' own standalone installers, so each keeps its own AppId, version,
#    upgrade and uninstall entry in Windows Installed apps.
# 4. Inno Setup: 6.7.0 or later ($MinInno). The compiler's exact version is logged ("Inno Setup compiler: ...") and
#    an older one stops the build before anything is compiled. CI installs a pinned version
#    with installer/install-inno.ps1 (.github/workflows/suite-installer.yml).
# Optional signing: set FADESTER_SIGN_CMD to a command that signs the file named by $f (for example
#   signtool sign /fd SHA256 /tr http://timestamp.example /td SHA256 /n "Publisher" $f). Without it the build is unsigned.
param(
  [string]$CompanionBuild,
  [string]$OutDir = (Join-Path $PSScriptRoot 'dist'),
  [string]$Manifest = (Join-Path $PSScriptRoot 'components.json'),
  [string]$LocalArtifacts,
  [string]$Candidate,
  [switch]$DownloadOnly,
  [string[]]$Define = @(),
  [string]$Iscc
)
$ErrorActionPreference = 'Stop'
$MinInno = [version]'6.7.0'
$m = Get-Content -Raw -Encoding UTF8 -LiteralPath $Manifest | ConvertFrom-Json
# The setup's own version is the release's: package.json's "version", which a release tag must equal (release.yml
# stops a tag that differs). Up to 0.12.16 the setup was named by its build date instead.
$suiteVersion = "$((Get-Content -Raw -Encoding UTF8 -LiteralPath (Join-Path $PSScriptRoot '..\package.json') | ConvertFrom-Json).version)"
if ($suiteVersion -notmatch '^\d+\.\d+\.\d+$') { throw "package.json has no usable version for the suite setup: '$suiteVersion'." }
$out = [IO.Path]::GetFullPath($OutDir)
$stage = Join-Path $out 'stage'
if (Test-Path -LiteralPath $stage) { Remove-Item -LiteralPath $stage -Recurse -Force }
$null = New-Item -ItemType Directory -Force -Path $stage

function Get-Pinned([string]$key) {
  $c = $m.components.$key
  if (-not $c.file -or $c.file -match '[\\/]' -or $c.sha256 -notmatch '^[0-9a-f]{64}$') { throw "Manifest entry '$key' needs a plain file name and a 64-digit lowercase sha256." }
  $dest = Join-Path $stage $c.file
  $local = if ($LocalArtifacts) { Join-Path $LocalArtifacts $c.file } else { $null }
  if ($local -and (Test-Path -LiteralPath $local -PathType Leaf)) { Copy-Item -LiteralPath $local -Destination $dest }
  else {
    if ($c.url -notmatch '^https://github\.com/jbrick2070/') { throw "Manifest entry '$key' must download from github.com/jbrick2070." }
    Invoke-WebRequest -Uri $c.url -OutFile $dest -UseBasicParsing
  }
  $hash = (Get-FileHash -LiteralPath $dest -Algorithm SHA256).Hash.ToLowerInvariant()
  if ($hash -ne $c.sha256) {
    Remove-Item -LiteralPath $dest -Force
    throw "SHA-256 mismatch for $($c.file): expected $($c.sha256), got $hash. Nothing was built."
  }
  Write-Host "verified $($c.file) $hash"
  return $dest
}

# This commit's own Fadester for OBS package, as package-candidate.ts built and hashed it (the candidate also holds
# the extension's ZIP, for the release page; the setup does not use it).
function Get-FromCandidate([string]$folder) {
  $dir = [IO.Path]::GetFullPath($folder)
  $record = Join-Path $dir 'CANDIDATE.json'
  if (-not (Test-Path -LiteralPath $record -PathType Leaf)) { throw "$dir has no CANDIDATE.json. Run: node --import tsx scripts/suite/package-candidate.ts" }
  $cand = Get-Content -Raw -Encoding UTF8 -LiteralPath $record | ConvertFrom-Json
  $found = @{}
  foreach ($a in $cand.artifacts) {
    if ($a.name -match '[\\/]' -or $a.sha256 -notmatch '^[0-9a-f]{64}$') { throw "CANDIDATE.json names an unusable artifact: $($a.name)" }
    $file = Join-Path $dir $a.name
    $hash = (Get-FileHash -LiteralPath $file -Algorithm SHA256).Hash.ToLowerInvariant()
    if ($hash -ne $a.sha256) { throw "SHA-256 mismatch for $($a.name): CANDIDATE.json says $($a.sha256), the file is $hash. Nothing was built." }
    Write-Host "verified $($a.name) $hash (this commit's candidate)"
    if ($a.name -like '*.streamDeckPlugin') { $found.plugin = $file }
  }
  if (-not $found.plugin) { throw 'The candidate needs one .streamDeckPlugin.' }
  if ("$($cand.version)" -notmatch '^(\d+\.\d+\.\d+)(\.\d+)?$') { throw "CANDIDATE.json has no usable version: $($cand.version)" }
  $found.pluginVersion = $Matches[1]
  return $found
}

$pinned = @{}
$pinnedKeys = if ($Candidate) { 'midiFadester', 'playlister' } else { 'midiFadester', 'playlister', 'fadesterForObs' }
foreach ($key in $pinnedKeys) { $pinned[$key] = Get-Pinned $key }
$sdVersion = $m.components.fadesterForObs.version
if ($Candidate) {
  $own = Get-FromCandidate $Candidate
  # Under the pinned file's name, which is the package's own (<plugin UUID>.streamDeckPlugin): the setup and its tests name it so.
  $pinned.fadesterForObs = Join-Path $stage $m.components.fadesterForObs.file
  Copy-Item -LiteralPath $own.plugin -Destination $pinned.fadesterForObs
  $sdVersion = $own.pluginVersion
  Write-Host "Fadester for OBS $sdVersion comes from this commit's candidate."
}
if ($DownloadOnly) { Write-Host 'All pinned inputs verified.'; return }

# The Fadester for OBS package unpacked, for OpenDeck (its plugins folder takes the .sdPlugin folder itself).
$sd = Join-Path $stage 'sdplugin'
$sdZip = Join-Path $stage 'fadester-for-obs.zip'
Copy-Item -LiteralPath $pinned.fadesterForObs -Destination $sdZip
Expand-Archive -LiteralPath $sdZip -DestinationPath $sd -Force
Remove-Item -LiteralPath $sdZip -Force
if (-not (Test-Path -LiteralPath (Join-Path $sd 'io.github.jbrick2070.fadester-for-obs.sdPlugin\manifest.json'))) { throw 'The Fadester for OBS package has no io.github.jbrick2070.fadester-for-obs.sdPlugin\manifest.json.' }

# Fadester Companion: only a finished build.
if (-not $CompanionBuild) { throw 'Pass -CompanionBuild with the "Fadester Companion" folder of a finished tourbox\build.ps1 run.' }
$companion = [IO.Path]::GetFullPath($CompanionBuild)
if (-not (Test-Path -LiteralPath (Join-Path (Split-Path -Parent $companion) 'build-complete.txt') -PathType Leaf)) {
  throw "$companion is not from a finished tourbox\build.ps1 run (no build-complete.txt beside it)."
}
foreach ($exe in 'Fadester Companion.exe', 'FadesterCompanionBridge.exe', 'FadesterNativeSlider.exe') {
  if (-not (Test-Path -LiteralPath (Join-Path $companion $exe) -PathType Leaf)) { throw "Fadester Companion build is missing $exe." }
}

if (-not $Iscc) {
  $found = Get-Command iscc -ErrorAction SilentlyContinue
  $Iscc = if ($found) { $found.Source } else { Join-Path ${env:ProgramFiles(x86)} 'Inno Setup 6\ISCC.exe' }
}
if (-not (Test-Path -LiteralPath $Iscc)) { throw 'Inno Setup 6 (ISCC.exe) is required.' }
# The compiler names its engine's version only when it compiles: a script with no output says it.
$probe = Join-Path $stage 'inno-version.iss'
Set-Content -LiteralPath $probe -Encoding ascii -Value "[Setup]`r`nAppName=probe`r`nAppVersion=1`r`nDefaultDirName=probe`r`nOutput=no"
# Windows PowerShell 5.1 turns a native program's stderr into an error record, which 'Stop' would throw on: the
# probe reads both streams with errors allowed, and its exit code is not used (only the banner line).
$previous = $ErrorActionPreference
$ErrorActionPreference = 'Continue'
try { $said = (& $Iscc $probe 2>&1 | Out-String) } finally { $ErrorActionPreference = $previous }
Remove-Item -LiteralPath $probe -Force
if ($said -notmatch 'Compiler engine version: Inno Setup (\d+\.\d+\.\d+)') { throw "Could not read the Inno Setup version from $Iscc." }
$innoVersion = [version]$Matches[1]
Write-Host "Inno Setup compiler: $innoVersion ($Iscc)"
if ($innoVersion -lt $MinInno) { throw "Inno Setup $innoVersion is too old: Fadester Suite Setup needs $MinInno or later." }

$signArgs = @()
if ($env:FADESTER_SIGN_CMD) {
  # Inno signs its own uninstaller and the setup with this command; $f is the file.
  $signArgs = @("/Sfadester=$($env:FADESTER_SIGN_CMD)", '/DSIGN')
  foreach ($exe in Get-ChildItem -LiteralPath $companion -Filter '*.exe' -File) {
    $f = $exe.FullName; Invoke-Expression $env:FADESTER_SIGN_CMD
    if ($LASTEXITCODE) { throw "Signing failed for $f." }
  }
}

$c = $m.components
# A test-only build (LEFT_SILENT_TEST: silent leftover moves and CI's own switches; it refuses to run unless CI=true)
# is named so it can never pass for a release: the Suite setup and the Companion setup built with it alike.
$testOnly = @($Define | Where-Object { $_ -match '^LEFT_SILENT_TEST(=|$)' }).Count -gt 0
$companionSetup = if ($testOnly) { "FadesterCompanion-TEST-ONLY-$($c.companion.version)-Setup.exe" } else { "FadesterCompanion-$($c.companion.version)-Setup.exe" }
& $Iscc /Q "/O$stage" "/F$([IO.Path]::GetFileNameWithoutExtension($companionSetup))" `
  "/DCompanionVersion=$($c.companion.version)" "/DCompanionAppId=$($c.companion.appId)" "/DCompanionSource=$companion" `
  "/DStorePrefix=$($c.companion.storePackageFamilyPrefix)" `
  @signArgs @(foreach ($d in $Define) { "/D$d" }) (Join-Path $PSScriptRoot 'FadesterCompanion.iss')
if ($LASTEXITCODE) { throw 'Fadester Companion installer build failed.' }

$name = if ($testOnly) { "Fadester-Suite-Setup-TEST-ONLY-$suiteVersion-Windows-x64" } else { "Fadester-Suite-Setup-$suiteVersion-Windows-x64" }
$defs = @(
  "/DSuiteVersion=$suiteVersion", "/DSuiteAppId=$($m.suiteAppId)", "/DStage=$stage",
  "/DMfFile=$($c.midiFadester.file)", "/DMfVersion=$($c.midiFadester.version)", "/DMfAppId=$($c.midiFadester.appId)",
  "/DPlFile=$($c.playlister.file)", "/DPlVersion=$($c.playlister.version)", "/DPlAppId=$($c.playlister.appId)",
  "/DSdFile=$($c.fadesterForObs.file)", "/DSdVersion=$sdVersion",
  "/DCoFile=$companionSetup", "/DCoVersion=$($c.companion.version)", "/DCoAppId=$($c.companion.appId)",
  "/DStorePrefix=$($c.companion.storePackageFamilyPrefix)"
)
& $Iscc /Q "/O$out" "/F$name" @defs @signArgs @(foreach ($d in $Define) { "/D$d" }) (Join-Path $PSScriptRoot 'FadesterSuite.iss')
if ($LASTEXITCODE) { throw 'Fadester Suite Setup build failed.' }
$setup = Join-Path $out "$name.exe"
$hash = (Get-FileHash -LiteralPath $setup -Algorithm SHA256).Hash.ToLowerInvariant()
Set-Content -LiteralPath "$setup.sha256" -Value "$hash  $name.exe" -Encoding ascii
Copy-Item -LiteralPath (Join-Path $stage $companionSetup) -Destination $out -Force
Write-Host "built $setup $hash"
