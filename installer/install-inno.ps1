# Installs one pinned Inno Setup with Chocolatey, for CI (every job in .github/workflows that compiles a setup).
#
#   .\installer\install-inno.ps1 -Version 6.7.1 [-WaitSeconds 20,60] [-IsccPath <where ISCC.exe must end up>]
#
# Package servers have short outages (community.chocolatey.org answered 504 Gateway Timeout on 2026-11-30 and failed
# a guard job before it tested anything): up to three attempts, 20 s then 60 s apart (one more attempt than there are
# waits). The last failure still fails the step, and so does an ISCC.exe that is not where it should be afterwards.
# Chocolatey's exit codes 3010 and 1641 (installed, a restart is needed or was started) count as installed.
# The pinned version is installed over the runner image's own copy (--allow-downgrade --force), so every build uses
# the same compiler; build-suite.ps1 logs its exact version. ISCC.exe's full path goes to GITHUB_ENV as INNO_ISCC.
# tests/workflow-files.test.ts fails when a workflow installs Inno Setup any other way, and runs this script.
param(
  [Parameter(Mandatory)][string]$Version,
  [int[]]$WaitSeconds = @(20, 60),
  [string]$IsccPath = (Join-Path ${env:ProgramFiles(x86)} 'Inno Setup 6\ISCC.exe')
)
$ErrorActionPreference = 'Stop'
# A non-zero exit from choco must reach the retry below, not stop the script (pwsh 7.3+ with this preference on).
$PSNativeCommandUseErrorActionPreference = $false
if ($Version -notmatch '^\d+\.\d+\.\d+$') { throw "Inno Setup version '$Version' is not a pinned x.y.z version." }

$installed = @(0, 3010, 1641)
$tries = $WaitSeconds.Count + 1
for ($try = 1; ; $try++) {
  choco install innosetup --version $Version -y --no-progress --allow-downgrade --force
  $code = $LASTEXITCODE
  if ($code -in $installed) {
    if ($code -ne 0) { Write-Host "Chocolatey answered ${code}: Inno Setup $Version is installed (a restart is pending)." }
    break
  }
  if ($try -ge $tries) { throw "Installing Inno Setup $Version failed $tries times (last exit code $code)." }
  $wait = $WaitSeconds[$try - 1]
  Write-Host "Installing Inno Setup $Version failed (exit code $code, try $try of $tries); trying again in $wait s."
  Start-Sleep -Seconds $wait
}
# GitHub's pwsh step ends with "exit $LASTEXITCODE": a 3010 left here would fail the step after a good install.
$global:LASTEXITCODE = 0

if (-not (Test-Path -LiteralPath $IsccPath -PathType Leaf)) { throw "Inno Setup $Version is not at $IsccPath." }
$IsccPath = (Get-Item -LiteralPath $IsccPath).FullName
Write-Host "Inno Setup $Version installed: $IsccPath"
if ($env:GITHUB_ENV) {
  [IO.File]::AppendAllText($env:GITHUB_ENV, "INNO_ISCC=$IsccPath`n", [Text.UTF8Encoding]::new($false))
}
