# End-to-end tests for the Fadester Suite Setup. They really install and uninstall into C:\ProgramData and
# Program Files, so they run only on a disposable CI machine (the suite-installer workflow), never on a show PC.
#
#   .\installer\tests\Test-Suite.ps1 -Setup <Fadester-Suite-Setup-*.exe> -CompanionBuild <folder>     # all tests
#   .\installer\tests\Test-Suite.ps1 -Setup <broken setup> -Only <name> -ExpectFail                     # mutation check
#
# Every guard test is also run against a setup compiled with that guard switched off (BREAK_*), and must fail
# there: that proves the test can catch the regression it is meant to catch.
param(
  [Parameter(Mandatory)] [string]$Setup,
  [string]$CompanionBuild,
  [string]$Manifest = (Join-Path $PSScriptRoot '..\components.json'),
  [string]$Only,
  [switch]$ExpectFail,
  # With -ExpectFail: the check that must be among the failures (a part of its text), so a mutation run proves that
  # its own guard broke, not that something else did.
  [string]$ExpectFailing
)
$ErrorActionPreference = 'Stop'
if ($env:CI -ne 'true' -and -not $env:FADESTER_ALLOW_DESTRUCTIVE_TESTS) {
  throw 'These tests install into C:\ProgramData and Program Files. Run them on a disposable CI machine (set CI=true).'
}
$m = Get-Content -Raw -Encoding UTF8 -LiteralPath $Manifest | ConvertFrom-Json
$c = $m.components
$work = Join-Path $env:RUNNER_TEMP ("suite-tests-" + [Guid]::NewGuid().ToString('N'))
$null = New-Item -ItemType Directory -Force -Path $work
$script:failures = @()
$script:passes = 0

function Check([bool]$ok, [string]$what) {
  if ($ok) { Write-Host "  ok   $what"; $script:passes++ } else { Write-Host "  FAIL $what"; $script:failures += $what }
}
function Run-Setup([string]$exe, [string[]]$extra, [string]$name) {
  $log = Join-Path $work "$name.log"
  $argv = @('/VERYSILENT', '/SUPPRESSMSGBOXES', '/NORESTART', '/SP-', "/LOG=`"$log`"") + $extra
  $p = Start-Process -FilePath $exe -ArgumentList $argv -Wait -PassThru
  $text = if (Test-Path -LiteralPath $log) { Get-Content -Raw -LiteralPath $log } else { '' }
  return [pscustomobject]@{ Code = $p.ExitCode; Log = $text }
}
function Uninstall-Key([string]$appId) {
  foreach ($root in 'HKLM:\SOFTWARE\WOW6432Node\Microsoft\Windows\CurrentVersion\Uninstall', 'HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\Uninstall') {
    $key = Join-Path $root "{$appId}_is1"
    if (Test-Path -LiteralPath $key) { return $key }
  }
  return $null
}
function Installed([string]$appId) { return [bool](Uninstall-Key $appId) }
function Uninstall([string]$appId) {
  $key = Uninstall-Key $appId
  if (-not $key) { return }
  $cmd = (Get-ItemProperty -LiteralPath $key).UninstallString.Trim('"')
  Start-Process -FilePath $cmd -ArgumentList '/VERYSILENT', '/SUPPRESSMSGBOXES', '/NORESTART' -Wait | Out-Null
  Start-Sleep -Seconds 2
}
$pluginDir = Join-Path $env:ProgramData 'obs-studio\plugins'
$suiteDir = Join-Path $env:ProgramData 'Fadester Suite'
$companionDir = Join-Path $env:ProgramFiles 'Fadester Companion'
$storeKey = 'HKCU:\Software\Classes\Local Settings\Software\Microsoft\Windows\CurrentVersion\AppModel\Repository\Packages\' + $c.companion.storePackageFamilyPrefix + '0.1.2.0_x64__suitetest'
$vjsterDir = Join-Path $env:APPDATA 'Elgato\StreamDeck\Plugins\com.jbrick2070.vjster.sdPlugin'

function Test-Checksum {
  Write-Host 'checksum: a tampered pin stops the build'
  $bad = Join-Path $work 'bad-components.json'
  $j = Get-Content -Raw -LiteralPath $Manifest | ConvertFrom-Json
  $j.components.midiFadester.sha256 = ('0' * 64)
  $j | ConvertTo-Json -Depth 8 | Set-Content -LiteralPath $bad -Encoding utf8
  $threw = $false
  try { & (Join-Path $PSScriptRoot '..\build-suite.ps1') -Manifest $bad -OutDir (Join-Path $work 'bad') -DownloadOnly } catch { $threw = $_.Exception.Message -match 'SHA-256 mismatch' }
  Check $threw 'build refuses a SHA-256 mismatch'
  $ok = $true
  try { & (Join-Path $PSScriptRoot '..\build-suite.ps1') -Manifest $Manifest -OutDir (Join-Path $work 'good') -DownloadOnly } catch { $ok = $false }
  Check $ok 'build accepts the pinned inputs'
}

function Test-ObsRunning {
  Write-Host 'obs-running: setup refuses to touch plugins while OBS is open, and never closes it'
  $fake = Join-Path $work 'obs64.exe'
  Copy-Item -LiteralPath (Join-Path $env:WINDIR 'System32\ping.exe') -Destination $fake
  $obs = Start-Process -FilePath $fake -ArgumentList '-n', '600', '127.0.0.1' -WindowStyle Hidden -PassThru
  try {
    $r = Run-Setup $Setup @('/COMPONENTS="obs\mf"') 'obs-running'
    Check ($r.Code -ne 0) "setup exits with an error while obs64.exe runs (exit $($r.Code))"
    Check ($r.Log -cmatch 'OBS-RUNNING:') 'log says why'
    Check (-not (Installed $c.midiFadester.appId)) 'Midi Fadester was not installed'
    Check (-not $obs.HasExited) 'obs64.exe is still running'
  } finally { if (-not $obs.HasExited) { Stop-Process -Id $obs.Id -Force } }
}

function Test-FullInstallWithStoreEdition {
  Write-Host 'store-edition + full install: plugins install, standalone Companion is skipped when the Store edition exists,'
  Write-Host '  and an old separate Visual Sidechain is reported and removed by Midi Fadester (0.9.0 and later)'
  $null = New-Item -Path $storeKey -Force
  # A leftover standalone Visual Sidechain: its plugin folder and its uninstall entry (whose uninstaller is gone).
  $oldVsDir = Join-Path $pluginDir 'visual-sidechain'
  $oldVsKey = 'HKLM:\SOFTWARE\WOW6432Node\Microsoft\Windows\CurrentVersion\Uninstall\{7C4A92E8-4B19-4F03-9A56-3D8E21B05C7F}_is1'
  $null = New-Item -ItemType Directory -Force -Path (Join-Path $oldVsDir 'bin\64bit')
  Set-Content -LiteralPath (Join-Path $oldVsDir 'bin\64bit\visual-sidechain.dll') -Value 'old'
  $null = New-Item -Path $oldVsKey -Force
  Set-ItemProperty -LiteralPath $oldVsKey -Name DisplayVersion -Value '0.8.0'
  Set-ItemProperty -LiteralPath $oldVsKey -Name UninstallString -Value '"C:\Program Files\visual-sidechain-gone\unins000.exe"'
  try {
    $r = Run-Setup $Setup @() 'full-store'
    Check ($r.Code -eq 0) "setup succeeds (exit $($r.Code))"
    Check ($r.Log -cmatch 'STORE-EDITION:') 'log notes the Store edition'
    Check ($r.Log -cmatch 'PRETICK: not applied') 'a silent run keeps every component ticked, whatever this PC has'
    Check ($r.Log -cmatch 'OLD-VS:') 'log notes the old separate Visual Sidechain'
    Check (-not (Test-Path -LiteralPath $oldVsDir)) 'Midi Fadester removed the old Visual Sidechain plugin folder'
    Check (-not (Installed $c.companion.appId)) 'standalone Fadester Companion not installed'
    foreach ($p in @(@($c.midiFadester, 'midi-fadester'), @($c.playlister, 'obs-playlister'))) {
      Check (Installed $p[0].appId) "$($p[0].name) has its own uninstall entry"
      Check ((Get-ItemProperty -LiteralPath (Uninstall-Key $p[0].appId)).DisplayVersion -eq $p[0].version) "$($p[0].name) shows its real version $($p[0].version)"
      Check (Test-Path -LiteralPath (Join-Path $pluginDir $p[1])) "$($p[0].name) files are in ProgramData\obs-studio\plugins\$($p[1])"
    }
    Check (Test-Path -LiteralPath (Join-Path $suiteDir "packages\$($c.fadesterForObs.file)")) 'Fadester for OBS package staged'
    Check (Test-Path -LiteralPath (Join-Path $suiteDir 'vjster-extension\manifest.json')) 'VJster extension unpacked'
    Check (Installed $m.suiteAppId) 'suite shared files have their own uninstall entry'
  } finally {
    Remove-Item -Path $storeKey -Force -ErrorAction SilentlyContinue
    Remove-Item -LiteralPath $oldVsKey -Force -ErrorAction SilentlyContinue
    Remove-Item -LiteralPath $oldVsDir -Recurse -Force -ErrorAction SilentlyContinue
  }
}

function Test-Companion {
  Write-Host 'companion: installs on its own entry with the exact executable names'
  $r = Run-Setup $Setup @('/COMPONENTS="companion"') 'companion'
  Check ($r.Code -eq 0) "setup succeeds (exit $($r.Code))"
  Check (Installed $c.companion.appId) 'Fadester Companion has its own uninstall entry'
  foreach ($exe in 'Fadester Companion.exe', 'FadesterCompanionBridge.exe', 'FadesterNativeSlider.exe') {
    Check (Test-Path -LiteralPath (Join-Path $companionDir $exe)) "$exe installed under its exact name"
  }
}

function Companion-Processes {
  # The Companion's own processes, by the folder their program is in (a copy elsewhere is not counted).
  @(Get-CimInstance Win32_Process -Filter "Name='Fadester Companion.exe' OR Name='FadesterCompanionBridge.exe' OR Name='FadesterNativeSlider.exe'" |
    Where-Object { $_.ExecutablePath -and ((Split-Path -Parent $_.ExecutablePath) -ieq $companionDir) })
}

function Test-CompanionStuckUninstall {
  Write-Host 'companion-stuck: a silent uninstall that cannot close the Companion fails and removes nothing'
  $key = Uninstall-Key $c.companion.appId
  if (-not $key) { Check $false 'Fadester Companion must be installed before this test'; return }
  # A stand-in that cannot be closed: a program in the Companion's folder, under one of its names, that the test starts
  # again the moment it ends (the job holds it and waits for its exit). Setup asks it to quit and ends it, but it is
  # back within milliseconds, so the folder is never quiet for the full second CloseCompanion asks for. The stand-in is
  # a tiny program built here with the .NET Framework compiler that every Windows runner has (a copy of a system
  # program would depend on its language resources next to it); it only waits.
  $slider = Join-Path $companionDir 'FadesterNativeSlider.exe'
  $kept = Join-Path $work 'FadesterNativeSlider.exe.kept'
  $standInSource = Join-Path $work 'stand-in.cs'
  $standIn = Join-Path $work 'stand-in.exe'
  Set-Content -LiteralPath $standInSource -Value 'static class P { static void Main() { System.Threading.Thread.Sleep(600000); } }' -Encoding ascii
  $csc = Join-Path $env:WINDIR 'Microsoft.NET\Framework64\v4.0.30319\csc.exe'
  if (-not (Test-Path -LiteralPath $csc)) { Check $false "the .NET Framework compiler is on this runner ($csc), to build the stand-in"; return }
  & $csc /nologo /target:exe "/out:$standIn" $standInSource | Out-Null
  if ($LASTEXITCODE -or -not (Test-Path -LiteralPath $standIn)) { Check $false 'the stand-in program is built'; return }
  # Kept before anything changes; if this copy fails, nothing has been changed yet.
  Copy-Item -LiteralPath $slider -Destination $kept -Force
  $flag = Join-Path $work 'companion-stuck.run'
  $again = $null
  try {
    # From here on the finally puts the installed file back and stops the restart job, whatever fails.
    Copy-Item -LiteralPath $standIn -Destination $slider -Force
    Set-Content -LiteralPath $flag -Value 'run'
    $again = Start-Job -ArgumentList $slider, $flag -ScriptBlock {
      param($exe, $flag)
      while (Test-Path -LiteralPath $flag) {
        $p = [Diagnostics.Process]::Start([Diagnostics.ProcessStartInfo]@{ FileName = $exe; UseShellExecute = $false; CreateNoWindow = $true })
        while (-not $p.WaitForExit(200)) { if (-not (Test-Path -LiteralPath $flag)) { $p.Kill(); break } }
      }
    }
    $deadline = (Get-Date).AddSeconds(15)
    while ((Get-Date) -lt $deadline -and (Companion-Processes).Count -eq 0) { Start-Sleep -Milliseconds 200 }
    Check ((Companion-Processes).Count -ge 1) 'the stand-in runs from the Companion''s folder'
    $log = Join-Path $work 'companion-stuck-uninstall.log'
    $cmd = (Get-ItemProperty -LiteralPath $key).UninstallString.Trim('"')
    $p = Start-Process -FilePath $cmd -ArgumentList '/VERYSILENT', '/SUPPRESSMSGBOXES', '/NORESTART', "/LOG=`"$log`"" -Wait -PassThru
    Start-Sleep -Seconds 2
    $text = if (Test-Path -LiteralPath $log) { Get-Content -Raw -LiteralPath $log } else { '' }
    Check ($p.ExitCode -ne 0) "the silent uninstall fails when the Companion cannot be closed (exit $($p.ExitCode))"
    Check ($text -cmatch '(?m)CLOSE-COMPANION: still running\r?$') 'the log''s last word on it is that it is still running'
    Check ($text -cmatch 'CLOSE-COMPANION: uninstall stopped, nothing removed') 'the log says the uninstall stopped'
    Check (Installed $c.companion.appId) 'the Fadester Companion uninstall entry is still there'
    foreach ($exe in 'Fadester Companion.exe', 'FadesterCompanionBridge.exe') {
      Check (Test-Path -LiteralPath (Join-Path $companionDir $exe)) "$exe is still installed"
    }
  } finally {
    Remove-Item -LiteralPath $flag -Force -ErrorAction SilentlyContinue
    if ($again) { $null = Wait-Job $again -Timeout 10; Remove-Job $again -Force -ErrorAction SilentlyContinue }
    Companion-Processes | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
    Start-Sleep -Milliseconds 500
    # The installed file comes back, or the test says loudly that it did not (the tests after this one use the install).
    try { Copy-Item -LiteralPath $kept -Destination $slider -Force -ErrorAction Stop; $restored = (Get-FileHash -LiteralPath $slider).Hash -eq (Get-FileHash -LiteralPath $kept).Hash }
    catch { $restored = $false; Write-Host "  could not put FadesterNativeSlider.exe back: $($_.Exception.Message)" }
    Check $restored 'FadesterNativeSlider.exe is put back as installed'
  }
}

function Test-CompanionRunningUninstall {
  Write-Host 'companion-running: a silent uninstall closes the running Companion, succeeds, and leaves nothing in its folder'
  Write-Host '  (hand test 2026-11-27, findings 15 and 18: it exited 1 and left 208 files while the app ran)'
  $key = Uninstall-Key $c.companion.appId
  if (-not $key) { Check $false 'Fadester Companion must be installed before this test'; return }
  $settings = Join-Path $env:LOCALAPPDATA 'FadesterTourBox\companion-running-test.json'
  $null = New-Item -ItemType Directory -Force -Path (Split-Path -Parent $settings)
  Set-Content -LiteralPath $settings -Value '{}'
  $bridgeConfig = Join-Path $work 'companion-running-config.json'
  try {
    $panel = Start-Process -FilePath (Join-Path $companionDir 'Fadester Companion.exe') -PassThru
    # A bridge of its own, as one started from a script: the panel does not own it, so only the last resort ends it.
    # Its own OBS port and Stream Deck-only mode (no shortcuts, no VJster), so it never collides with a bridge the
    # panel starts (the one-bridge-per-OBS-port lock, the TourBox shortcuts, VJster's port).
    $bridgeExe = Join-Path $companionDir 'FadesterCompanionBridge.exe'
    Set-Content -LiteralPath $bridgeConfig -Value '{ "port": 4456, "vjsterEnabled": false, "mixEnabled": true }' -Encoding ascii
    $standalone = Start-Process -FilePath $bridgeExe -ArgumentList '--config', "`"$bridgeConfig`"", '--mix-only' -WindowStyle Hidden -PassThru
    $deadline = (Get-Date).AddSeconds(20)
    while ((Get-Date) -lt $deadline -and -not (Companion-Processes | Where-Object Name -eq 'Fadester Companion.exe')) { Start-Sleep -Milliseconds 500 }
    Start-Sleep -Seconds 3
    $running = Companion-Processes
    Check (@($running | Where-Object Name -eq 'Fadester Companion.exe').Count -ge 1) "the Companion runs before the uninstall ($(@($running.Name) -join ', '))"
    Check (-not $standalone.HasExited) "the bridge of its own still runs before the uninstall (exit $(if ($standalone.HasExited) { $standalone.ExitCode }))"
    $log = Join-Path $work 'companion-running-uninstall.log'
    $cmd = (Get-ItemProperty -LiteralPath $key).UninstallString.Trim('"')
    $p = Start-Process -FilePath $cmd -ArgumentList '/VERYSILENT', '/SUPPRESSMSGBOXES', '/NORESTART', "/LOG=`"$log`"" -Wait -PassThru
    Start-Sleep -Seconds 2
    $text = if (Test-Path -LiteralPath $log) { Get-Content -Raw -LiteralPath $log } else { '' }
    Check ($p.ExitCode -eq 0) "the silent uninstall succeeds while the Companion runs (exit $($p.ExitCode))"
    Check ($text -cmatch 'CLOSE-COMPANION: Fadester Companion is running from ') 'the log says the running Companion was found'
    Check ($text -cmatch 'CLOSE-COMPANION: closed') 'the log says it was closed'
    Check ($panel.HasExited) 'the Companion window process ended'
    $left = Companion-Processes
    Check ($left.Count -eq 0) "no Companion process is left from its folder ($(@($left.Name) -join ', '))"
    Check (-not (Installed $c.companion.appId)) 'the Fadester Companion uninstall entry is removed'
    $files = if (Test-Path -LiteralPath $companionDir) { @(Get-ChildItem -LiteralPath $companionDir -Recurse -Force) } else { @() }
    Check ($files.Count -eq 0) "no file is left in its folder ($($files.Count) left)"
    Check (-not (Test-Path -LiteralPath $companionDir)) 'its folder is gone, not left empty'
    Check (Test-Path -LiteralPath $settings) 'the settings in %LOCALAPPDATA%\FadesterTourBox are kept'
  } finally {
    Companion-Processes | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
    Remove-Item -LiteralPath $settings -Force -ErrorAction SilentlyContinue
  }
}

function Test-CompanionOverRunning {
  Write-Host 'companion-over-running: the Companion''s own setup, run silently over a running Companion, closes it and installs'
  $companionSetup = Get-ChildItem -LiteralPath (Split-Path -Parent $Setup) -Filter 'FadesterCompanion-*-Setup.exe' | Select-Object -First 1
  if (-not $companionSetup) { Check $false "the Companion's own setup is next to the suite setup ($(Split-Path -Parent $Setup))"; return }
  # Installed first if an earlier test removed it, so this setup runs over an install, and so the tests after this one
  # (uninstall) find the Companion installed again.
  if (-not (Installed $c.companion.appId)) {
    $p = Start-Process -FilePath $companionSetup.FullName -ArgumentList '/VERYSILENT', '/SUPPRESSMSGBOXES', '/NORESTART' -Wait -PassThru
    Check ($p.ExitCode -eq 0) "the Companion's own setup installs it (exit $($p.ExitCode))"
  }
  try {
    $panel = Start-Process -FilePath (Join-Path $companionDir 'Fadester Companion.exe') -PassThru
    $deadline = (Get-Date).AddSeconds(20)
    while ((Get-Date) -lt $deadline -and -not (Companion-Processes | Where-Object Name -eq 'Fadester Companion.exe')) { Start-Sleep -Milliseconds 500 }
    Start-Sleep -Seconds 3
    Check (@(Companion-Processes | Where-Object Name -eq 'Fadester Companion.exe').Count -ge 1) 'the Companion runs before setup'
    $log = Join-Path $work 'companion-over-running.log'
    $p = Start-Process -FilePath $companionSetup.FullName -ArgumentList '/VERYSILENT', '/SUPPRESSMSGBOXES', '/NORESTART', "/LOG=`"$log`"" -Wait -PassThru
    $text = if (Test-Path -LiteralPath $log) { Get-Content -Raw -LiteralPath $log } else { '' }
    Check ($p.ExitCode -eq 0) "setup over a running Companion succeeds (exit $($p.ExitCode))"
    Check ($text -cmatch 'CLOSE-COMPANION: Fadester Companion is running from ') 'the log says the running Companion was found'
    Check ($text -cmatch 'CLOSE-COMPANION: closed') 'the log says it was closed before files were replaced'
    Check ($panel.HasExited) 'the Companion window process ended'
    Check (Installed $c.companion.appId) 'Fadester Companion is installed'
    foreach ($exe in 'Fadester Companion.exe', 'FadesterCompanionBridge.exe', 'FadesterNativeSlider.exe') {
      Check (Test-Path -LiteralPath (Join-Path $companionDir $exe)) "$exe is installed"
    }
  } finally {
    Companion-Processes | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
  }
}

function Test-Downgrade {
  Write-Host 'downgrade: a newer installed plugin is never replaced'
  $key = Uninstall-Key $c.midiFadester.appId
  if (-not $key) { Check $false 'Midi Fadester must be installed before the downgrade test'; return }
  $old = (Get-ItemProperty -LiteralPath $key).DisplayVersion
  Set-ItemProperty -LiteralPath $key -Name DisplayVersion -Value '9.9.9'
  try {
    $r = Run-Setup $Setup @('/COMPONENTS="obs\mf"') 'downgrade'
    Check ($r.Code -eq 0) "setup succeeds (exit $($r.Code))"
    Check ($r.Log -cmatch 'SKIP-NEWER: Midi Fadester') 'log says the newer copy is kept'
    Check ($r.Log -cnotmatch 'INSTALLED: Midi Fadester') 'the bundled Midi Fadester was not run'
    Check ((Get-ItemProperty -LiteralPath $key).DisplayVersion -eq '9.9.9') 'installed version untouched'
  } finally { Set-ItemProperty -LiteralPath $key -Name DisplayVersion -Value $old }
}

function Test-VjsterClash {
  Write-Host 'vjster-clash: a standalone VJster plugin is reported'
  $null = New-Item -ItemType Directory -Force -Path $vjsterDir
  try {
    $r = Run-Setup $Setup @('/COMPONENTS="streamdeck"') 'vjster-clash'
    Check ($r.Code -eq 0) "setup succeeds (exit $($r.Code))"
    Check ($r.Log -cmatch 'VJSTER-CLASH:') 'log warns about port 48150'
    Check (Test-Path -LiteralPath $vjsterDir) 'the standalone VJster plugin is left for the user to remove'
  } finally { Remove-Item -LiteralPath $vjsterDir -Recurse -Force -ErrorAction SilentlyContinue }
}

function Test-OldIdPlugin {
  Write-Host 'old-id-plugin: beside Fadester for OBS under its pre-0.10 ID no second copy is offered; with both IDs there, setup says so'
  $elgato = Join-Path $env:APPDATA 'Elgato'
  $plugins = Join-Path $elgato 'StreamDeck\Plugins'
  # The topmost folder that is not there yet: everything from it down is made by this test, and removed by it.
  $made = @($elgato, (Join-Path $elgato 'StreamDeck'), $plugins) | Where-Object { -not (Test-Path -LiteralPath $_) } | Select-Object -First 1
  $old = Join-Path $plugins 'com.jbrick2070.fadester-for-obs.sdPlugin'
  $own = Join-Path $plugins 'io.github.jbrick2070.fadester-for-obs.sdPlugin'
  $oldManifest = Join-Path $old 'manifest.json'
  # What the last page says is in the log as well ("Summary: ..."): in a silent run nothing is ever imported, so the
  # last page's sentence is what shows which way setup decided.
  $offered = 'Fadester for OBS is ready at '
  try {
    # An empty folder under the pre-0.10 ID is not a plugin: setup offers its copy as always.
    $null = New-Item -ItemType Directory -Force -Path $old
    $r = Run-Setup $Setup @('/COMPONENTS="streamdeck"') 'old-id-empty-folder'
    Check ($r.Code -eq 0) "setup succeeds beside an empty folder (exit $($r.Code))"
    Check ($r.Log -cnotmatch 'OLD-ID-PLUGIN:') 'an empty folder does not count as the older plugin'
    Check ($r.Log -cmatch [regex]::Escape($offered)) 'this setup''s copy is offered beside an empty folder'
    Set-Content -LiteralPath $oldManifest -Value '{ "Name": "Fadester for OBS", "Version": "0.8.0.0", "UUID": "com.jbrick2070.fadester-for-obs" }' -Encoding ascii
    $r = Run-Setup $Setup @('/COMPONENTS="streamdeck"') 'old-id-plugin'
    Check ($r.Code -eq 0) "setup succeeds (exit $($r.Code))"
    Check ($r.Log -cmatch 'OLD-ID-PLUGIN: An older Fadester for OBS \(0\.8\.0\.0\), from before version 0\.10, is in Stream Deck') 'log says the older plugin is there and no second copy is offered'
    Check ($r.Log -cnotmatch 'BOTH-IDS:') 'one copy is not reported as two'
    Check ($r.Log -cmatch 'An older Fadester for OBS \(0\.8\.0\.0\), from before version 0\.10, is in Stream Deck, so setup adds no second copy \(it carries ') 'the last page says no second copy is added, with both versions'
    Check ($r.Log -cnotmatch [regex]::Escape($offered)) 'the last page does not offer this setup''s copy'
    Check ((Get-Content -Raw -LiteralPath $oldManifest) -match '0\.8\.0\.0') 'the older plugin is untouched'
    # A manifest that cannot be read: the folder is still seen, and said without a version.
    Set-Content -LiteralPath $oldManifest -Value 'not a manifest anyone can read' -Encoding ascii
    $r = Run-Setup $Setup @('/COMPONENTS="streamdeck"') 'old-id-unreadable'
    Check ($r.Code -eq 0) "setup succeeds beside an unreadable manifest (exit $($r.Code))"
    Check ($r.Log -cmatch 'OLD-ID-PLUGIN: An older Fadester for OBS, from before version 0\.10, is in Stream Deck') 'the older plugin is seen by its folder'
    Check ($r.Log -cmatch 'An older Fadester for OBS, from before version 0\.10, is in Stream Deck, so setup adds no second copy') 'the last page says it without a version'
    Set-Content -LiteralPath $oldManifest -Value '{ "Name": "Fadester for OBS", "Version": "0.8.0.0", "UUID": "com.jbrick2070.fadester-for-obs" }' -Encoding ascii
    # Both IDs there already: this setup's copy is handled as always, and the log says there are two.
    $null = New-Item -ItemType Directory -Force -Path $own
    Set-Content -LiteralPath (Join-Path $own 'manifest.json') -Value '{ "Name": "Fadester for OBS", "Version": "0.0.1.0" }' -Encoding ascii
    $r = Run-Setup $Setup @('/COMPONENTS="streamdeck"') 'both-ids'
    Check ($r.Code -eq 0) "setup succeeds with both IDs (exit $($r.Code))"
    Check ($r.Log -cmatch 'BOTH-IDS: Fadester for OBS is in Stream Deck twice') 'log says the plugin is there twice'
    Check ($r.Log -cnotmatch 'OLD-ID-PLUGIN:') 'the offer is not held back when this setup''s copy is there too'
    Check ($r.Log -cmatch 'is in Stream Deck twice: an older copy \(0\.8\.0\.0\), from before version 0\.10, and the current one') 'the last page says the plugin is there twice'
    Check ($r.Log -cmatch [regex]::Escape($offered)) 'this setup''s copy is offered as always'
    Check ((Get-Content -Raw -LiteralPath $oldManifest) -match '0\.8\.0\.0') 'the older plugin is still untouched'
  } finally {
    # Stream Deck's folder is the user's: the test removes only what it made.
    Remove-Item -LiteralPath $old, $own -Recurse -Force -ErrorAction SilentlyContinue
    if ($made) { Remove-Item -LiteralPath $made -Recurse -Force -ErrorAction SilentlyContinue }
  }
}

function Test-KeepNewer {
  Write-Host 'keep-newer: a newer Fadester for OBS in OpenDeck and a newer unpacked VJster extension are not replaced; older ones are'
  $deckRoot = Join-Path $env:APPDATA 'opendeck'
  $hadDeck = Test-Path -LiteralPath $deckRoot
  $deckPlugin = Join-Path $deckRoot 'plugins\io.github.jbrick2070.fadester-for-obs.sdPlugin'
  $extDir = Join-Path $suiteDir 'vjster-extension'
  $deckManifest = Join-Path $deckPlugin 'manifest.json'
  $extManifest = Join-Path $extDir 'manifest.json'
  $null = New-Item -ItemType Directory -Force -Path $deckPlugin, $extDir
  Set-Content -LiteralPath $deckManifest -Value '{ "Name": "Fadester for OBS", "Version": "99.0.0.0", "Nodejs": { "Version": "24" } }' -Encoding ascii
  Set-Content -LiteralPath $extManifest -Value '{ "manifest_version": 3, "version": "99.0.0" }' -Encoding ascii
  try {
    $r = Run-Setup $Setup @('/COMPONENTS="streamdeck,vjsterext"', '/TASKS="opendeck"') 'keep-newer'
    Check ($r.Code -eq 0) "setup succeeds (exit $($r.Code))"
    Check ($r.Log -cmatch 'SKIP-NEWER: Fadester for OBS in OpenDeck 99\.0\.0\.0') 'log says the newer OpenDeck copy is kept'
    Check ($r.Log -cmatch 'SKIP-NEWER: The VJster Chrome extension 99\.0\.0') 'log says the newer extension is kept'
    Check ((Get-Content -Raw -LiteralPath $deckManifest) -match '99\.0\.0\.0') 'the newer OpenDeck plugin is untouched'
    Check (-not (Test-Path -LiteralPath (Join-Path $deckPlugin 'bin'))) 'no file of the older plugin was put beside the newer one'
    Check ((Get-Content -Raw -LiteralPath $extManifest) -match '"99\.0\.0"') 'the newer extension is untouched'
    Set-Content -LiteralPath $deckManifest -Value '{ "Version": "0.0.1.0" }' -Encoding ascii
    Set-Content -LiteralPath $extManifest -Value '{ "version": "0.0.1" }' -Encoding ascii
    $r = Run-Setup $Setup @('/COMPONENTS="streamdeck,vjsterext"', '/TASKS="opendeck"') 'replace-older'
    Check ($r.Code -eq 0) "setup succeeds over older copies (exit $($r.Code))"
    Check ((Get-Content -Raw -LiteralPath $deckManifest) -notmatch '"0\.0\.1\.0"') 'an older OpenDeck plugin is replaced'
    Check (Test-Path -LiteralPath (Join-Path $deckPlugin 'bin')) 'the plugin files are in OpenDeck''s folder'
    Check ((Get-Content -Raw -LiteralPath $extManifest) -notmatch '"0\.0\.1"') 'an older extension is replaced'
  } finally {
    # The OpenDeck copy is never uninstalled by setup (it is the user's): the test removes its own.
    if ($hadDeck) { Remove-Item -LiteralPath $deckPlugin -Recurse -Force -ErrorAction SilentlyContinue }
    else { Remove-Item -LiteralPath $deckRoot -Recurse -Force -ErrorAction SilentlyContinue }
  }
}

function Test-Uninstall {
  Write-Host 'uninstall: each component removes only itself, and never user settings'
  $keep = @(
    (Join-Path $env:APPDATA 'obs-studio\plugin_config\midi-fadester\keep.json'),
    (Join-Path $env:APPDATA 'obs-studio\basic\scenes\keep.json'),
    (Join-Path $env:LOCALAPPDATA 'FadesterTourBox\config.json')
  )
  foreach ($f in $keep) { $null = New-Item -ItemType Directory -Force -Path (Split-Path -Parent $f); Set-Content -LiteralPath $f -Value '{}' }
  Uninstall $c.midiFadester.appId
  Check (-not (Installed $c.midiFadester.appId)) 'Midi Fadester uninstall entry removed'
  Check (-not (Test-Path -LiteralPath (Join-Path $pluginDir 'midi-fadester\bin'))) 'Midi Fadester files removed'
  Check (Test-Path -LiteralPath (Join-Path $pluginDir 'obs-playlister')) 'Playlister untouched by Midi Fadester uninstall'
  Uninstall $c.playlister.appId; Uninstall $c.companion.appId; Uninstall $m.suiteAppId
  Check (-not (Installed $c.companion.appId)) 'Fadester Companion uninstall entry removed'
  Check (-not (Test-Path -LiteralPath (Join-Path $companionDir 'Fadester Companion.exe'))) 'Fadester Companion files removed'
  Check (-not (Test-Path -LiteralPath (Join-Path $suiteDir 'packages'))) 'suite shared files removed'
  foreach ($f in $keep) { Check (Test-Path -LiteralPath $f) "kept $f" }
}

$tests = [ordered]@{
  checksum = { Test-Checksum }; 'obs-running' = { Test-ObsRunning }; full = { Test-FullInstallWithStoreEdition }
  companion = { Test-Companion }; 'companion-stuck' = { Test-CompanionStuckUninstall }; 'companion-running' = { Test-CompanionRunningUninstall }; 'companion-over-running' = { Test-CompanionOverRunning }; downgrade = { Test-Downgrade }; 'vjster-clash' = { Test-VjsterClash }; 'old-id-plugin' = { Test-OldIdPlugin }; 'keep-newer' = { Test-KeepNewer }; uninstall = { Test-Uninstall }
}
# Mutation checks need their prerequisites in place first.
$prereq = @{ downgrade = @('full'); 'store-edition' = @(); 'companion-running' = @('companion'); 'companion-stuck' = @('companion'); 'companion-over-running' = @('companion') }
if ($Only) {
  $name = if ($Only -eq 'store-edition') { 'full' } else { $Only }
  foreach ($p in @($prereq[$Only])) { if ($p) { & $tests[$p]; $script:failures = @() } }
  & $tests[$name]
} else {
  foreach ($t in $tests.Values) { & $t }
}

Write-Host "`n$($script:passes) passed, $($script:failures.Count) failed"
if ($ExpectFail) {
  if ($script:failures.Count -eq 0) { Write-Host "MUTATION NOT CAUGHT: '$Only' passed against a setup with its guard switched off."; exit 1 }
  if ($ExpectFailing -and -not ($script:failures | Where-Object { $_.Contains($ExpectFailing) })) {
    Write-Host "MUTATION NOT CAUGHT BY ITS OWN CHECK: '$Only' failed, but not at '$ExpectFailing'."; $script:failures | ForEach-Object { Write-Host "  failed: $_" }; exit 1
  }
  Write-Host "Mutation caught: '$Only' failed as it must when its guard is off."; exit 0
}
if ($script:failures.Count) { $script:failures | ForEach-Object { Write-Host "FAILED: $_" }; exit 1 }
