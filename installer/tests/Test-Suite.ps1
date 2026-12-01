# End-to-end tests for the Fadester Suite Setup. They really install and uninstall into C:\ProgramData and
# Program Files, so they run only on a disposable CI machine (the suite-installer workflow), never on a show PC.
#
#   .\installer\tests\Test-Suite.ps1 -Setup <Fadester-Suite-Setup-*.exe> -CompanionBuild <folder>     # all tests
#   .\installer\tests\Test-Suite.ps1 -Setup <broken setup> -Only <name> -ExpectFail -ExpectFailing <check> # mutation check
#
# Every guard test is also run against a setup compiled with that guard switched off (BREAK_*), and must fail
# there: that proves the test can catch the regression it is meant to catch. -ExpectFailing names the one check that
# must fail, so a mutation run never counts as caught because something unrelated went wrong (a download, a prerequisite).
# The suite-uninstall tests run the suite's own uninstaller while the parts it installed are still there, and check
# its exit code, what it removed and what it left (the ownership record, the OpenDeck copy, settings, other plugins).
param(
  [Parameter(Mandatory)] [string]$Setup,
  [string]$CompanionBuild,
  [string]$Manifest = (Join-Path $PSScriptRoot '..\components.json'),
  [string]$Only,
  [switch]$ExpectFail,
  # With -ExpectFail: the check that must be among the failures (a part of its text), so a mutation run proves that
  # its own guard broke, not that something else did.
  [string]$ExpectFailing,
  # The test-only build (Fadester-Suite-Setup-TEST-ONLY-*.exe, -Define LEFT_SILENT_TEST): the leftover moves, which run
  # only with a person at the screen in a release, and the old-Chrome-entry tests that need /REMOVEVJSTERCHROME. A setup
  # named TEST-ONLY passed as -Setup is used for them too (the mutation runs).
  [string]$TestSetup
)
$ErrorActionPreference = 'Stop'
if ($env:CI -ne 'true' -and -not $env:FADESTER_ALLOW_DESTRUCTIVE_TESTS) {
  throw 'These tests install into C:\ProgramData and Program Files. Run them on a disposable CI machine (set CI=true).'
}
$m = Get-Content -Raw -Encoding UTF8 -LiteralPath $Manifest | ConvertFrom-Json
$c = $m.components
# GitHub Actions' temporary folder, or the user's when run on a disposable PC with FADESTER_ALLOW_DESTRUCTIVE_TESTS.
$tempRoot = if ($env:RUNNER_TEMP) { $env:RUNNER_TEMP } else { [IO.Path]::GetTempPath() }
$work = Join-Path $tempRoot ("suite-tests-" + [Guid]::NewGuid().ToString('N'))
$null = New-Item -ItemType Directory -Force -Path $work
$script:failures = @()
$script:passes = 0

function Check([bool]$ok, [string]$what) {
  if ($ok) { Write-Host "  ok   $what"; $script:passes++ } else { Write-Host "  FAIL $what"; $script:failures += $what }
}
# Processes Start-Bounded follows. A process is its ID AND its start time (UTC ticks, from Win32_Process): Windows
# hands the ID of a process that exited to the next one, so an ID alone could name an unrelated program, and a browser
# whose parent was given an ID the run once used would be blamed. $script:sameStart (1 ms) only absorbs rounding.
$script:sameStart = [long]10000
# Windows stamps a process's creation time from its coarse clock (one tick is about 15.6 ms), while
# [DateTime]::UtcNow is precise: a process the run started can carry a creation time a few ms BEFORE the precise moment
# the run was launched. So "started since the run" is measured from the earlier of the two, less $script:launchSlack
# (50 ms, a little over three ticks). A browser that was already running is older than that, and is also on the list
# read before the run.
$script:launchSlack = [long]500000
function Get-RunFloor([long]$launched, [long]$rootStart) {
  return [Math]::Min($launched, $rootStart) - $script:launchSlack
}
function New-ProcRecord([int]$id, [int]$parent, [string]$procName, [long]$start) {
  return [pscustomobject]@{ Id = $id; Parent = $parent; Name = $procName; Start = $start }
}
function ConvertTo-UtcTicks($when) {
  if ($null -eq $when) { return [long]0 }
  return ([datetime]$when).ToUniversalTime().Ticks
}
# The record with this ID and start time, or $null.
function Find-ProcRecord($records, [int]$id, [long]$start) {
  foreach ($r in $records) { if ($r.Id -eq $id -and [Math]::Abs($r.Start - $start) -le $script:sameStart) { return $r } }
  return $null
}
# Every process on the machine now, as records (CommandLine too with -CommandLine), or $null when the list cannot be read.
function Get-ProcSnapshot([switch]$CommandLine) {
  $props = @('ProcessId', 'ParentProcessId', 'Name', 'CreationDate')
  if ($CommandLine) { $props += 'CommandLine' }
  try {
    return , @(Get-CimInstance Win32_Process -Property $props -ErrorAction Stop | ForEach-Object {
        $r = New-ProcRecord ([int]$_.ProcessId) ([int]$_.ParentProcessId) ([string]$_.Name) (ConvertTo-UtcTicks $_.CreationDate)
        if ($CommandLine) { $r | Add-Member -NotePropertyName CommandLine -NotePropertyValue ([string]$_.CommandLine) }
        $r
      })
  } catch {
    $script:snapshotError = $_.Exception.Message
    return $null
  }
}
# One look at a snapshot: adds every process a live process of the run started (to $active, and to $browsers when it
# is chrome.exe or msedge.exe), then drops from $active what has exited, so $active holds only the run's live tree.
# A process's parent is the process with its parent ID that started last before it: when that ID now belongs to a
# newer process than the one the run had, the newer one is the parent, and the run's old record is not followed.
function Update-RunTree([System.Collections.ArrayList]$active, [System.Collections.ArrayList]$browsers, $snapshot) {
  if ($null -eq $snapshot) { return }
  $holder = @{}
  foreach ($q in $snapshot) { $holder[$q.Id] = $q }
  do {
    $added = $false
    foreach ($q in $snapshot) {
      if ($q.Id -eq $q.Parent -or (Find-ProcRecord $active $q.Id $q.Start)) { continue }
      $parent = $null
      foreach ($r in $active) { if ($r.Id -eq $q.Parent -and $r.Start -le $q.Start) { $parent = $r } }
      if (-not $parent) { continue }
      $current = $holder[$q.Parent]
      if ($current -and $current.Start -gt $parent.Start + $script:sameStart -and $current.Start -le $q.Start) { continue }
      $null = $active.Add($q)
      if ($q.Name -match '^(chrome|msedge)\.exe$') { $null = $browsers.Add($q) }
      $added = $true
    }
  } while ($added)
  foreach ($r in @($active)) { if (-not (Find-ProcRecord $snapshot $r.Id $r.Start)) { $active.Remove($r) } }
}
# Runs a setup or uninstaller and waits for THAT process only (Start-Process -Wait also waits for every process it
# starts, so a browser a scripted run opened kept a CI job waiting for 30 minutes: 2026-11-29). Never longer than
# $minutes: then its process tree, as followed, is ended, the run fails loudly with the last lines of its log, and the
# test goes on. The setup's own log is the first check (Run-Setup); this is the second, and a bounded one: it follows
# the processes the run starts (setup.exe starts its .tmp, which starts the rest) by ID and start time from
# Win32_Process snapshots, 250 ms after the previous snapshot ENDED. A snapshot takes 0.1 to 0.7 s, so the run is
# looked at about every 0.4 s, up to 1 s on a slow box; a child that starts and exits between two looks is not seen,
# nor are its children. Afterwards a chrome.exe or msedge.exe that was in that tree (still running, or gone already)
# or whose command line names VJster's store page or ID is a failure and is ended; a browser that was running before
# the run is never blamed (it is on the list read before the run, and it started before the run did). When the list
# cannot be read before the run, a warning says so; when it cannot be read at the end, the browser check fails as unknown.
function Start-Bounded([string]$exe, [object[]]$argv, [string]$name, [string]$log = '', [int]$minutes = 5) {
  $pollMs = 250
  $script:snapshotError = ''
  $before = Get-ProcSnapshot
  $beforeError = ''
  if ($null -eq $before) {
    $beforeError = $script:snapshotError
    Write-Warning "${name}: the process list could not be read before the run ($beforeError); a browser that started before the run is still not blamed (by its start time)"
  }
  $browsersBefore = @($before | Where-Object { $_.Name -match '^(chrome|msedge)\.exe$' })
  $active = New-Object System.Collections.ArrayList
  $browsers = New-Object System.Collections.ArrayList
  $launched = [DateTime]::UtcNow.Ticks
  $p = Start-Process -FilePath $exe -ArgumentList $argv -PassThru
  $null = $p.Handle
  $rootStart = $launched
  try { $rootStart = $p.StartTime.ToUniversalTime().Ticks } catch { }
  try {
    $cim = Get-CimInstance Win32_Process -Filter "ProcessId=$($p.Id)" -Property CreationDate -ErrorAction Stop
    if ($cim -and $cim.CreationDate) { $rootStart = ConvertTo-UtcTicks $cim.CreationDate }
  } catch { }
  $since = Get-RunFloor $launched $rootStart
  $null = $active.Add((New-ProcRecord ([int]$p.Id) 0 ([IO.Path]::GetFileName($exe)) $rootStart))
  $deadline = (Get-Date).AddMinutes($minutes)
  $code = -1
  $finished = $false
  while (-not $finished -and (Get-Date) -lt $deadline) {
    # Note what the run started, while those processes are still there to be seen; then wait $pollMs.
    Update-RunTree $active $browsers (Get-ProcSnapshot)
    $finished = $p.WaitForExit($pollMs)
  }
  if ($finished) {
    $p.WaitForExit()
    $code = $p.ExitCode
  } else {
    Update-RunTree $active $browsers (Get-ProcSnapshot)
    try { & taskkill.exe /T /F /PID $p.Id 2>&1 | Out-Null } catch { }
    # taskkill /T follows live parent links only: a descendant whose parent exited (an orphan) is ended here too,
    # when its ID still has the start time it had in the tree.
    $now = Get-ProcSnapshot
    foreach ($r in @($active)) {
      if ($r.Id -ne $p.Id -and $now -and (Find-ProcRecord $now $r.Id $r.Start)) { Stop-Process -Id $r.Id -Force -ErrorAction SilentlyContinue }
    }
    Check $false "${name}: finished within $minutes minutes (it hung; its process tree was ended)"
    if ($log -and (Test-Path -LiteralPath $log)) {
      Write-Host "  last lines of $log :"
      Get-Content -LiteralPath $log -Tail 25 | ForEach-Object { Write-Host "    $_" }
    }
  }
  $script:snapshotError = ''
  $final = Get-ProcSnapshot -CommandLine
  if ($null -eq $final) {
    $also = if ($beforeError) { "; before the run either: $beforeError" } else { '' }
    Check $false "${name}: a scripted run started no browser (unknown: the process list could not be read: $script:snapshotError$also)"
    return [pscustomobject]@{ ExitCode = $code }
  }
  Update-RunTree $active $browsers $final
  $ours = @($final | Where-Object {
      $_.Name -match '^(chrome|msedge)\.exe$' -and $_.Start -ge $since -and -not (Find-ProcRecord $browsersBefore $_.Id $_.Start) -and
      ((Find-ProcRecord $browsers $_.Id $_.Start) -or ($_.CommandLine -match 'chromewebstore\.google\.com|daohboebokfmamkblejcpbblfnaijgnb'))
    })
  $gone = @($browsers | Where-Object { -not (Find-ProcRecord $final $_.Id $_.Start) -and -not (Find-ProcRecord $browsersBefore $_.Id $_.Start) })
  if ($ours.Count -or $gone.Count) {
    $seen = @($ours | ForEach-Object { "$($_.Name) $($_.Id)" }) + @($gone | ForEach-Object { "$($_.Name) $($_.Id) (exited)" })
    Check $false "${name}: a scripted run started no browser ($($seen -join ', '))"
    foreach ($b in $ours) { Stop-Process -Id $b.Id -Force -ErrorAction SilentlyContinue }
  }
  return [pscustomobject]@{ ExitCode = $code }
}
# A silent run of Suite Setup, with its log. The full install (all three parts' installers) may take longer than
# the others: 10 minutes for it, 5 for the rest. A run that got to the end must say in its log that it opened no
# browser (the first check; the process check above is the second).
# -Leading: switches that must come before the runner's own (cmdline-quoting puts "/TYPE=full" first).
function Run-Setup([string]$exe, [string[]]$extra, [string]$name, [int]$minutes = 0, [string[]]$Leading = @()) {
  $log = Join-Path $work "$name.log"
  $argv = @($Leading) + @('/VERYSILENT', '/SUPPRESSMSGBOXES', '/NORESTART', '/SP-', "/LOG=`"$log`"") + $extra
  if ($minutes -le 0) {
    $joined = (@($Leading) + @($extra)) -join ' '
    $full = ($joined -notmatch '/COMPONENTS') -or (($joined -match 'obs\\mf') -and ($joined -match 'companion'))
    $minutes = if ($full) { 10 } else { 5 }
  }
  $p = Start-Bounded $exe $argv $name $log $minutes
  $text = if (Test-Path -LiteralPath $log) { Get-Content -Raw -LiteralPath $log } else { '' }
  if ($p.ExitCode -eq 0) {
    if ($text -cnotmatch 'VJSTER-STORE: a silent run opens no browser\.') { Check $false "${name}: the log says a silent run opens no browser" }
    if ($text -cmatch 'VJSTER-STORE: opened') { Check $false "${name}: a silent run never opens the store page (the log says it did)" }
  }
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
# Runs a product's own uninstaller silently, with a log; returns its exit code and log ($null when not installed).
# The uninstaller hands its work to a copy of itself in TEMP and returns when that copy is done; the few seconds after
# let the copy delete itself.
function Uninstall([string]$appId, [string]$name = $appId, [string[]]$extra = @()) {
  $key = Uninstall-Key $appId
  if (-not $key) { return $null }
  # The program only: the suite's own entry carries arguments ("...unins000.exe" /SILENT /FADESTERUI).
  $cmd = Uninstaller-Path $appId
  $log = Join-Path $work "uninstall-$name.log"
  $p = Start-Bounded $cmd (@('/VERYSILENT', '/SUPPRESSMSGBOXES', '/NORESTART', "/LOG=`"$log`"") + $extra) "uninstall $name" $log
  Start-Sleep -Seconds 3
  $text = if (Test-Path -LiteralPath $log) { Get-Content -Raw -LiteralPath $log } else { '' }
  return [pscustomobject]@{ Code = $p.ExitCode; Log = $text }
}
# Setup never writes Chrome's entry for VJster (OD-A); the tests put in the entry an older Suite Setup wrote, and a quiet
# uninstall never removes it (owner rule; /REMOVEVJSTERCHROME is ignored, design v2 D1). So that no entry or ownership
# line is left for the next test, the helper removes them itself afterwards, on this disposable runner
# (-KeepChromeEntry leaves them, for the checks of what a plain quiet uninstall does). Only the test-only build, on CI,
# still honours /REMOVEVJSTERCHROME (the Chrome entry tests); then nothing is cleaned here.
function Remove-ChromeEntryLeft {
  Remove-Item -LiteralPath $chromeExtKey -Recurse -Force -ErrorAction SilentlyContinue
  if (Test-Path -LiteralPath $ownerKey) {
    Remove-ItemProperty -LiteralPath $ownerKey -Name ChromeEntry, ChromeMadeKeys -ErrorAction SilentlyContinue
    $item = Get-Item -LiteralPath $ownerKey -ErrorAction SilentlyContinue
    if ($item -and $item.ValueCount -eq 0 -and $item.SubKeyCount -eq 0) { Remove-Item -LiteralPath $ownerKey -Force -ErrorAction SilentlyContinue }
  }
}
function Uninstall-Suite([string]$name, [string[]]$extra = @(), [switch]$KeepChromeEntry) {
  $u = Uninstall $m.suiteAppId $name $extra
  if (-not $KeepChromeEntry -and ($extra -notcontains '/REMOVEVJSTERCHROME')) { Remove-ChromeEntryLeft }
  return $u
}
# The uninstaller a product's entry names, without its arguments.
function Uninstaller-Path([string]$appId) {
  $line = (Get-ItemProperty -LiteralPath (Uninstall-Key $appId)).UninstallString
  if ($line -match '^\s*"([^"]+)"') { return $Matches[1] }
  return ($line -split ' /')[0].Trim()
}
# A stand-in process under a given file name (a copy of ping.exe that waits ten minutes).
function Start-Pretend([string]$fileName) {
  $dir = Join-Path $work ('pretend-' + [Guid]::NewGuid().ToString('N'))
  $null = New-Item -ItemType Directory -Force -Path $dir
  $fake = Join-Path $dir $fileName
  Copy-Item -LiteralPath (Join-Path $env:WINDIR 'System32\ping.exe') -Destination $fake
  return Start-Process -FilePath $fake -ArgumentList '-n', '600', '127.0.0.1' -WindowStyle Hidden -PassThru
}
function Count([string]$text, [string]$pattern) { return ([regex]::Matches($text, $pattern)).Count }
# Removes what a test may have left installed (the suite and its three parts), whatever happened in the test.
# It runs in finally blocks, so it never throws: each removal that fails (an entry whose unins000.exe is gone, for
# example) is written to the console and skipped, and the test's own error, if any, still reaches the caller.
function Remove-Everything([string]$name) {
  foreach ($id in $m.suiteAppId, $c.companion.appId, $c.midiFadester.appId, $c.playlister.appId) {
    try { if (Installed $id) { Uninstall $id "$name-$id" | Out-Null } }
    catch { Write-Host "  cleanup: could not remove {$id}: $($_.Exception.Message)" }
  }
  try { Remove-Item -LiteralPath $ownerKey -Recurse -Force -ErrorAction Stop }
  catch [System.Management.Automation.ItemNotFoundException] { }
  catch { Write-Host "  cleanup: could not remove the ownership record: $($_.Exception.Message)" }
  # An old Chrome entry a test put in (setup never writes one) is kept by a quiet uninstall.
  Remove-Item -LiteralPath $chromeExtKey -Recurse -Force -ErrorAction SilentlyContinue
}
# The pinned Midi Fadester and Playlister installers, downloaded and checked once, for the tests that install a part
# on its own before Suite Setup runs (a product that was there before the suite).
function Pinned-Installer([string]$key) {
  $pins = Join-Path $work 'pins'
  $file = Join-Path $pins "stage\$($c.$key.file)"
  if (-not (Test-Path -LiteralPath $file)) { & (Join-Path $PSScriptRoot '..\build-suite.ps1') -Manifest $Manifest -OutDir $pins -DownloadOnly | Out-Null }
  return $file
}
$pluginDir = Join-Path $env:ProgramData 'obs-studio\plugins'
$suiteDir = Join-Path $env:ProgramData 'Fadester Suite'
$companionDir = Join-Path $env:ProgramFiles 'Fadester Companion'
$storeKey = 'HKCU:\Software\Classes\Local Settings\Software\Microsoft\Windows\CurrentVersion\AppModel\Repository\Packages\' + $c.companion.storePackageFamilyPrefix + '0.1.2.0_x64__suitetest'
# The setups check the Store edition of the owner of this session's desktop, nobody else (Codex review 4). The Companion's
# test-only setup (CI only) can be told the person (/COTESTPERSON), for a runner without a desktop of its own; a release
# build has no such switch (companion-identity proves it), so the release runs here rely on the runner's own desktop.
$testPerson = '/COTESTPERSON=' + [Security.Principal.WindowsIdentity]::GetCurrent().User.Value
$vjsterDir = Join-Path $env:APPDATA 'Elgato\StreamDeck\Plugins\com.jbrick2070.vjster.sdPlugin'
# Where the suite records what it installed. Only an administrator can write there.
$ownerKey = 'HKLM:\SOFTWARE\Fadester Suite\Ownership'
$openDeckRoot = Join-Path $env:APPDATA 'opendeck'
$openDeckCopy = Join-Path $openDeckRoot 'plugins\io.github.jbrick2070.fadester-for-obs.sdPlugin'
# A pretend OpenDeck program: an uninstall entry named OpenDeck, the way a per-user OpenDeck install registers itself.
$openDeckKey = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\OpenDeck-suitetest'
# Chrome's external-extension entry for VJster, where Chrome's documentation puts it on 64-bit Windows (written by Suite
# Setup up to 1.6.0's OD-A change; setup now never writes it, and never deletes one that is there).
$vjsterId = 'daohboebokfmamkblejcpbblfnaijgnb'
$chromeExtKey = "HKLM:\SOFTWARE\WOW6432Node\Google\Chrome\Extensions\$vjsterId"
$chromeUpdateUrl = 'https://clients2.google.com/service/update2/crx'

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
    Check ($r.Log -cmatch 'STORE-EDITION: Fadester Companion left alone') 'the Store guard is checked again right before the Companion installer'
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
    Check (-not (Test-Path -LiteralPath (Join-Path $suiteDir 'vjster-extension'))) 'the VJster extension is no longer unpacked by setup'
    Check (Installed $m.suiteAppId) 'the suite has its own uninstall entry'
    Check ((Get-ItemProperty -LiteralPath (Uninstall-Key $m.suiteAppId)).DisplayName -eq 'Fadester Suite') 'the suite''s entry is named Fadester Suite'
    $entry = Get-ItemProperty -LiteralPath (Uninstall-Key $m.suiteAppId)
    Check ($entry.UninstallString -match '/SILENT /FADESTERUI$') 'Installed apps opens the suite''s own list (one question, one closing note)'
    Check ($entry.QuietUninstallString -match '"\s+/SILENT$') 'a quiet uninstall stays as Inno Setup writes it ("...unins000.exe" /SILENT)'
    Check ($r.Log -cmatch 'OWNER: Midi Fadester new') 'the ownership record says this setup installed Midi Fadester'
    Check ((Get-ItemProperty -LiteralPath $ownerKey).'Midi Fadester' -eq 'new') 'the record is under HKLM'
    # The result is rendered once: each line of the last page is in the log once, nothing twice.
    Check ((Count $r.Log 'Summary \[MF\]: Midi Fadester installed') -eq 1) 'the summary line for Midi Fadester is in the log once'
    Check ((Count $r.Log 'Summary \[CO\]: Fadester Companion: left alone, because the Microsoft Store edition is installed') -eq 1) 'the summary says once that the Store edition was left alone'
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
  # Its entry opens the Companion's own uninstall window from Installed apps (as Fadester Suite's does); tools keep
  # Inno Setup's quiet command, and Suite Setup's uninstaller runs the program only, with its own arguments.
  $entry = Get-ItemProperty -LiteralPath (Uninstall-Key $c.companion.appId)
  Check ($entry.UninstallString -match '/SILENT /FADESTERUI$') 'Installed apps opens the Companion''s own uninstall window (/SILENT /FADESTERUI)'
  Check ($entry.QuietUninstallString -match '"\s+/SILENT$') 'the Companion''s quiet uninstall stays as Inno Setup writes it ("...unins000.exe" /SILENT)'
  Check ((Uninstaller-Path $c.companion.appId) -match 'unins\d+\.exe$') 'the program in the Companion''s entry is found without its arguments'
}

function Test-CompanionStoreEdition {
  Write-Host 'companion-store: the Companion''s own setup, run silently beside the Microsoft Store edition, installs nothing'
  Write-Host '  and shows no box, also without /SUPPRESSMSGBOXES (Codex review 1)'
  $companionSetup = Get-ChildItem -LiteralPath (Split-Path -Parent $Setup) -Filter 'FadesterCompanion-*-Setup.exe' | Select-Object -First 1
  if (-not $companionSetup) { Check $false "the Companion's own setup is next to the suite setup ($(Split-Path -Parent $Setup))"; return }
  if (Installed $c.companion.appId) { Check $false 'Fadester Companion must not be installed before this test'; return }
  $null = New-Item -Path $storeKey -Force
  try {
    foreach ($case in @(
        @{ Name = 'verysilent-suppress'; Args = @('/VERYSILENT', '/SUPPRESSMSGBOXES', '/NORESTART') },
        # A box here would wait for a click nobody gives: Start-Bounded ends it after 2 minutes and the checks fail.
        @{ Name = 'silent'; Args = @('/SILENT', '/NORESTART') },
        @{ Name = 'verysilent'; Args = @('/VERYSILENT', '/NORESTART') })) {
      $log = Join-Path $work "companion-store-$($case.Name).log"
      $p = Start-Bounded $companionSetup.FullName (@($case.Args) + @("/LOG=`"$log`"")) "Companion setup beside the Store edition ($($case.Name))" $log 2
      $text = if (Test-Path -LiteralPath $log) { Get-Content -Raw -LiteralPath $log } else { '' }
      Check ($p.ExitCode -eq 1) "$($case.Name): the Companion's own setup exits with 1 beside the Store edition, without waiting on a box (exit $($p.ExitCode))"
      Check ($text -cmatch 'STORE-EDITION: the Microsoft Store edition of Fadester Companion is installed') "$($case.Name): the log says the Store edition is why"
      Check (-not (Installed $c.companion.appId)) "$($case.Name): the Companion's own setup does not install beside the Store edition"
      Check (-not (Test-Path -LiteralPath (Join-Path $companionDir 'Fadester Companion.exe'))) "$($case.Name): no Companion files were written"
    }
  } finally {
    Remove-Item -Path $storeKey -Force -ErrorAction SilentlyContinue
  }
}

# A Store package list the runner's own account may not read (reading denied to Everyone): the real RegOpenKeyExW
# access-denied branch, for the test-only builds' /COTESTSTOREKEY. Only reading is denied (QueryValues,
# EnumerateSubKeys): the runner's account owns the key, so it can always change its permissions, and
# Remove-DeniedStoreKey takes that one deny rule out again (an explicit removal: .NET writes back only an ACL it
# saw changed, so "putting the old ACL back" wrote nothing; CI run of a4b7b6c) and then deletes the key. Each call
# makes a key with a new name, so a key that somehow stays behind can never block a later test.
# Through .NET's RegistryKey, not Set-Acl: PowerShell 7's Set-Acl on an HKCU path said the key "does not exist" on the
# runner (CI run of ae5ca23).
$deniedRoot = 'Software\FadesterSuiteTest'
$deniedRel = ''
function Get-DenyReadRule {
  $everyone = New-Object System.Security.Principal.SecurityIdentifier('S-1-1-0')
  $rights = [System.Security.AccessControl.RegistryRights]::QueryValues -bor [System.Security.AccessControl.RegistryRights]::EnumerateSubKeys
  New-Object System.Security.AccessControl.RegistryAccessRule($everyone, $rights, 'Deny')
}
function New-DeniedStoreKey {
  $script:deniedRel = "$deniedRoot\DeniedPackages-" + [Guid]::NewGuid().ToString('N')
  $key = [Microsoft.Win32.Registry]::CurrentUser.CreateSubKey($script:deniedRel, $true)
  try {
    $acl = $key.GetAccessControl()
    $acl.AddAccessRule((Get-DenyReadRule))
    $key.SetAccessControl($acl)
  } finally { $key.Close() }
  Check (-not (Test-RegistryReadable $script:deniedRel)) 'the test''s Store package list cannot be read (read denied to Everyone)'
}
function Test-RegistryReadable([string]$rel) {
  try { $k = [Microsoft.Win32.Registry]::CurrentUser.OpenSubKey($rel, $false); if ($k) { $null = $k.GetSubKeyNames(); $k.Close() }; return $true } catch { return $false }
}
function Remove-DeniedStoreKey {
  $rel = $script:deniedRel
  if (-not $rel) { return }
  try {
    $key = [Microsoft.Win32.Registry]::CurrentUser.OpenSubKey($rel, [Microsoft.Win32.RegistryKeyPermissionCheck]::ReadWriteSubTree,
      [System.Security.AccessControl.RegistryRights]::ChangePermissions -bor [System.Security.AccessControl.RegistryRights]::ReadPermissions)
    if ($key) {
      try {
        $acl = $key.GetAccessControl()
        $null = $acl.RemoveAccessRule((Get-DenyReadRule))
        $key.SetAccessControl($acl)
      } finally { $key.Close() }
    }
  } catch { Write-Host "  (could not take the read deny off the test key: $_)" }
  try { [Microsoft.Win32.Registry]::CurrentUser.DeleteSubKeyTree($rel, $false) } catch { Write-Host "  (could not remove the test key ${rel}: $_)" }
  $left = $true
  try { $k = [Microsoft.Win32.Registry]::CurrentUser.OpenSubKey($rel, $false); $left = $null -ne $k; if ($k) { $k.Close() } } catch { }
  if ($left) { Write-Host "  (the test key $rel is still there; the next test uses a new name)" } else { Write-Host "  (removed the test key $rel)" }
  $script:deniedRel = ''
}
# A made-up account's settings hive, loaded under HKEY_USERS from an empty hive file: Suite Setup's Store check is
# then pointed at that person (/LEFTTESTSID) while the runner's own account holds the Store edition (Codex review 4:
# an elevating administrator's own Store copy never counts). reg.exe only, so no handle keeps the hive from unloading.
$mySid = [Security.Principal.WindowsIdentity]::GetCurrent().User.Value
$fakeA = 'S-1-5-21-911-922-933-1001'
function New-FakeHive([string]$sid) {
  $dir = Join-Path $work 'hives'
  $null = New-Item -ItemType Directory -Force -Path $dir
  $file = Join-Path $dir "$sid.hiv"
  if (-not (Test-Path -LiteralPath $file)) {
    & reg.exe add 'HKCU\Software\FadesterSuiteTest\EmptyHive' /f | Out-Null
    & reg.exe save 'HKCU\Software\FadesterSuiteTest\EmptyHive' $file /y | Out-Null
    & reg.exe delete 'HKCU\Software\FadesterSuiteTest\EmptyHive' /f | Out-Null
  }
  & reg.exe load "HKU\$sid" $file | Out-Null
  Check (Test-Path -LiteralPath "Registry::HKEY_USERS\$sid") "the made-up settings hive $sid is loaded"
}
function Remove-FakeHive([string]$sid) {
  # A setup that just ended can hold the hive a moment longer: a few tries, then a check that it is gone.
  for ($try = 1; $try -le 5 -and (Test-Path -LiteralPath "Registry::HKEY_USERS\$sid"); $try++) {
    [GC]::Collect(); [GC]::WaitForPendingFinalizers()
    & reg.exe unload "HKU\$sid" 2>$null | Out-Null
    if (Test-Path -LiteralPath "Registry::HKEY_USERS\$sid") { Start-Sleep -Seconds 2 }
  }
  Check (-not (Test-Path -LiteralPath "Registry::HKEY_USERS\$sid")) "the made-up settings hive $sid is unloaded again"
  Remove-Item -LiteralPath 'HKCU:\Software\FadesterSuiteTest\EmptyHive' -Recurse -Force -ErrorAction SilentlyContinue
}
# Whether this session has an Explorer of the runner's own account (a desktop the setups can name).
function Runner-HasDesktop {
  $mine = @(Get-CimInstance Win32_Process -Filter "Name='explorer.exe' AND SessionId=$([System.Diagnostics.Process]::GetCurrentProcess().SessionId)" |
    ForEach-Object { (Invoke-CimMethod -InputObject $_ -MethodName GetOwnerSid).Sid })
  return ($mine.Count -ge 1) -and (@($mine | Where-Object { $_ -ne $mySid }).Count -eq 0)
}

function Test-CompanionSetupTestOnly {
  # The Companion's own test-only setup (LEFT_SILENT_TEST: CI's switches, refuses unless CI=true), next to the
  # test-only suite setup.
  $suiteTest = Left-TestSetup
  if (-not $suiteTest) { return $null }
  return Get-ChildItem -LiteralPath (Split-Path -Parent $suiteTest) -Filter 'FadesterCompanion-*-Setup.exe' | Select-Object -First 1
}

function Test-CompanionStoreUnknown {
  Write-Host 'companion-store-unknown: a Store package list that cannot be read (access denied) is unknown, not absent:'
  Write-Host '  the Companion''s own setup installs nothing, and its uninstaller keeps the settings (Codex reviews 1 and 2)'
  $companionSetup = Test-CompanionSetupTestOnly
  if (-not $companionSetup) { Check $false 'companion-store-unknown needs the test-only Companion setup next to -TestSetup'; return }
  if (Installed $c.companion.appId) { Check $false 'Fadester Companion must not be installed before this test'; return }
  New-DeniedStoreKey
  $settings = Join-Path $env:LOCALAPPDATA 'FadesterTourBox\config.json'
  try {
    $log = Join-Path $work 'companion-store-unknown.log'
    $p = Start-Bounded $companionSetup.FullName @('/VERYSILENT', '/NORESTART', $testPerson, "/COTESTSTOREKEY=$deniedRel", "/LOG=`"$log`"") 'Companion setup, Store list unreadable' $log 2
    $text = if (Test-Path -LiteralPath $log) { Get-Content -Raw -LiteralPath $log } else { '' }
    Check ($p.ExitCode -eq 1) "an unreadable Store list: the Companion's own setup exits with 1 (exit $($p.ExitCode))"
    Check ($text -cmatch 'STORE-EDITION: the package list could not be opened') 'an unreadable Store list: the log says it could not be opened'
    Check ($text -cmatch 'STORE-EDITION: could not tell whether the Microsoft Store edition of Fadester Companion is installed') 'an unreadable Store list: the log says setup could not tell'
    Check (-not (Installed $c.companion.appId)) 'an unreadable Store list: nothing installed (unknown is not absent)'
    # The same setup with the normal list installs: it was the unreadable list that stopped it.
    $p = Start-Bounded $companionSetup.FullName @('/VERYSILENT', '/SUPPRESSMSGBOXES', '/NORESTART', $testPerson) 'Companion setup, test-only, normal list'
    Check ($p.ExitCode -eq 0) "the same test-only setup installs with the normal list (exit $($p.ExitCode))"
    # Settings retention: a quiet uninstall that stands in for an approved deletion (/COTESTDELETECHECK) keeps the
    # settings when the Store list cannot be read ...
    $null = New-Item -ItemType Directory -Force -Path (Split-Path -Parent $settings)
    Set-Content -LiteralPath $settings -Value '{ "companiontest": "keep me" }' -Encoding ascii
    $hash = (Get-FileHash -LiteralPath $settings -Algorithm SHA256).Hash
    $log = Join-Path $work 'companion-store-unknown-uninstall.log'
    $p = Start-Bounded (Uninstaller-Path $c.companion.appId) @('/VERYSILENT', '/SUPPRESSMSGBOXES', '/NORESTART', '/COTESTDELETECHECK', "/COTESTSTOREKEY=$deniedRel", "/LOG=`"$log`"") 'Companion uninstall, Store list unreadable' $log
    Start-Sleep -Seconds 3
    $text = if (Test-Path -LiteralPath $log) { Get-Content -Raw -LiteralPath $log } else { '' }
    Check ($p.ExitCode -eq 0) "an unreadable Store list: the uninstall itself succeeds (exit $($p.ExitCode))"
    Check ($text -cmatch 'UNINSTALL-SETTINGS: kept \(the Store edition uses the settings, or setup cannot tell\)') 'an unreadable Store list: the log says the settings were kept because setup cannot tell'
    Check ((Test-Path -LiteralPath $settings) -and ((Get-FileHash -LiteralPath $settings -Algorithm SHA256).Hash -eq $hash)) 'an unreadable Store list: the settings are kept byte for byte'
    # ... and deletes them with the normal list, so it was the Store check that kept them.
    $p = Start-Bounded $companionSetup.FullName @('/VERYSILENT', '/SUPPRESSMSGBOXES', '/NORESTART', $testPerson) 'Companion setup, test-only, again'
    $log = Join-Path $work 'companion-store-unknown-uninstall2.log'
    $p = Start-Bounded (Uninstaller-Path $c.companion.appId) @('/VERYSILENT', '/SUPPRESSMSGBOXES', '/NORESTART', '/COTESTDELETECHECK', "/LOG=`"$log`"") 'Companion uninstall, normal list' $log
    Start-Sleep -Seconds 3
    $text = if (Test-Path -LiteralPath $log) { Get-Content -Raw -LiteralPath $log } else { '' }
    Check ($text -cmatch 'UNINSTALL-SETTINGS: deleted ') 'with the normal list, the same approved deletion goes through (the Store check decided)'
  } finally {
    Remove-DeniedStoreKey
    Remove-Item -LiteralPath $settings -Force -ErrorAction SilentlyContinue
    if (Installed $c.companion.appId) { $null = Uninstall $c.companion.appId 'companion-store-unknown-cleanup' }
  }
}

function Test-CompanionIdentity {
  Write-Host 'companion-identity: the person is the owner of this session''s desktop and nobody else: nobody, or two'
  Write-Host '  accounts'' Explorers through the one comparison, install nothing; a release build ignores /COTESTPERSON (Codex review 5)'
  $companionSetup = Test-CompanionSetupTestOnly
  if (-not $companionSetup) { Check $false 'companion-identity needs the test-only Companion setup next to the test-only suite setup'; return }
  if (Installed $c.companion.appId) { Check $false 'Fadester Companion must not be installed before this test'; return }
  # Two made-up Explorer owners go into DesktopOwnerSid's own list (/COTESTEXPLORERS), the first a loaded settings
  # hive: with the comparison broken (mutation BREAK_DESKTOP_CONFLICT_GUARD) that first one would be the person, its
  # Store list absent, and the Companion would install.
  New-FakeHive $fakeA
  try {
    foreach ($case in @(
        @{ Name = 'nobody'; Args = @('/COTESTNODESKTOP'); Says = 'TEST: the desktop''s owner is made unknown' },
        @{ Name = 'two-explorers'; Args = @("/COTESTEXPLORERS=$fakeA,S-1-5-21-911-922-933-1002"); Says = 'ORIGINAL-USER: Explorer runs under more than one account in this session' },
        # Two candidates win over a person named by the test.
        @{ Name = 'two-explorers-named'; Args = @("/COTESTEXPLORERS=$fakeA,S-1-5-21-911-922-933-1002", $testPerson); Says = 'ORIGINAL-USER: Explorer runs under more than one account in this session' })) {
      $log = Join-Path $work "companion-identity-$($case.Name).log"
      $p = Start-Bounded $companionSetup.FullName (@('/VERYSILENT', '/NORESTART') + $case.Args + @("/LOG=`"$log`"")) "Companion setup, identity $($case.Name)" $log 2
      $text = if (Test-Path -LiteralPath $log) { Get-Content -Raw -LiteralPath $log } else { '' }
      Check ($p.ExitCode -eq 1) "$($case.Name): the Companion's own setup exits with 1 (exit $($p.ExitCode))"
      Check ($text.Contains($case.Says)) "$($case.Name): the log says why the person is not known"
      Check ($text -cmatch 'STORE-EDITION: the person signed in cannot be told') "$($case.Name): the Store check counts it as unknown"
      Check (-not (Installed $c.companion.appId)) "$($case.Name): nothing installed when the person cannot be told"
      if (Installed $c.companion.appId) { $null = Uninstall $c.companion.appId "companion-identity-$($case.Name)-cleanup" }
    }
  } finally { Remove-FakeHive $fakeA }
  # The release build has no /COTESTPERSON (nor /PERSONSID): it decides by this runner's own desktop, as its own
  # decision lines say (not the command line Inno Setup logs).
  $release = Get-ChildItem -LiteralPath (Split-Path -Parent $Setup) -Filter 'FadesterCompanion-*-Setup.exe' | Select-Object -First 1
  if ($release -and ($release.FullName -ne $companionSetup.FullName) -and ((Split-Path -Leaf $Setup) -notmatch 'TEST-ONLY')) {
    $log = Join-Path $work 'companion-identity-release.log'
    $p = Start-Bounded $release.FullName @('/VERYSILENT', '/SUPPRESSMSGBOXES', '/NORESTART', '/COTESTPERSON=S-1-5-21-1-2-3-4999', '/PERSONSID=S-1-5-21-1-2-3-4999', "/LOG=`"$log`"") 'Companion setup, release, test switch' $log 2
    $text = if (Test-Path -LiteralPath $log) { Get-Content -Raw -LiteralPath $log } else { '' }
    Check (-not ($text -cmatch 'TEST: the person is named by the test')) 'the release build has no /COTESTPERSON (no line of its own about it)'
    Check ($text -cmatch 'STORE-EDITION: looked in the settings of the person signed in, which setup runs as \(HKCU\): 0') 'the release build decides by this runner''s own desktop (its own account, Store absent)'
    Check ($p.ExitCode -eq 0) "the release build installs, whatever the switches name (exit $($p.ExitCode))"
    if (Installed $c.companion.appId) { $null = Uninstall $c.companion.appId 'companion-identity-release-cleanup' }
  }
}

function Test-SuiteStoreChain {
  Write-Host 'suite-store-chain: Fadester Suite Setup (test-only) decides the Store edition by the person at this desktop:'
  Write-Host '  unknown says why on the last page and installs no Companion; an administrator''s own Store copy does not'
  Write-Host '  count; the Companion''s own setup still checks for itself (Codex reviews 3 and 4)'
  $suiteSetup = Left-TestSetup
  if (-not $suiteSetup) { Check $false 'suite-store-chain needs the test-only build'; return }
  if ((Installed $c.companion.appId) -or (Installed $m.suiteAppId)) { Check $false 'neither Fadester Companion nor the suite may be installed before this test'; return }
  try {
    # 1. An unreadable package list for the person at this desktop (the runner, /LEFTTESTSID): unknown.
    New-DeniedStoreKey
    try {
      # Playlister too: a mixed outcome, so the last page must say that only the Companion was not installed.
      $r = Run-Setup $suiteSetup @('/COMPONENTS="obs\pl,companion"', "/LEFTTESTSID=$mySid", "/COTESTSTOREKEY=$deniedRel", $testPerson) 'suite-store-chain-unreadable'
    } finally { Remove-DeniedStoreKey }
    Check ($r.Log -cmatch 'STORE-EDITION: Fadester Companion not installed: setup could not tell') 'unreadable list: Suite Setup does not run the Companion''s setup'
    Check ($r.Log -cmatch 'Summary \[CO\]: Fadester Companion was not installed: setup could not tell whether its Microsoft Store edition is installed') 'unreadable list: the last page says Fadester Companion was not installed, and why, in plain words'
    Check ($r.Log -cmatch 'Summary \[PL\]: Playlister installed') 'unreadable list: the other part installs (a mixed outcome)'
    Check (-not ($r.Log -cmatch 'installed nothing')) 'unreadable list: nothing says the whole setup installed nothing'
    # A skip, as for the Store edition itself: exit code 0, and the summary line says it (installer/README.md).
    Check ($r.Code -eq 0) "unreadable list: setup ends as for any part it leaves out, exit 0 (exit $($r.Code))"
    Check ($r.Log -cmatch 'STORE-EDITION: Fadester Companion not installed: setup could not tell') 'unreadable list: a deployer finds the reason in the log'
    Check ($r.Log -cmatch 'COMPANION-SKIPPED-STORE-UNKNOWN: ') 'unreadable list: the skip has a line of its own to look for'
    Check (-not ($r.Log -cmatch 'FAILED: Fadester Companion')) 'unreadable list: no "did not install (exit code ...)" line'
    Check (-not (Installed $c.companion.appId)) 'unreadable list: no Companion installed through Suite Setup'
    if (Installed $c.playlister.appId) { $null = Uninstall $c.playlister.appId 'suite-store-chain-playlister-cleanup' }
    # 2. The person at this desktop is another account (a made-up one, loaded) and the runner's own account holds the
    #    Store edition: Suite Setup looks in that person's settings, not in its own HKCU.
    New-FakeHive $fakeA
    $null = New-Item -Path $storeKey -Force
    try {
      $r = Run-Setup $suiteSetup @('/COMPONENTS="companion"', "/LEFTTESTSID=$fakeA") 'suite-store-chain-two-accounts'
    } finally {
      Remove-Item -Path $storeKey -Force -ErrorAction SilentlyContinue
      Remove-FakeHive $fakeA
    }
    Check ($r.Log -cmatch "STORE-EDITION: looked in the settings of the person at this desktop \(HKEY_USERS\\$fakeA\): 0") 'two accounts: Suite Setup looks in the person''s own settings (absent there)'
    Check (-not ($r.Log -cmatch 'STORE-EDITION: Fadester Companion left alone')) 'two accounts: the administrator''s own Store copy does not make Suite Setup skip the Companion'
    if (Installed $c.companion.appId) { $null = Uninstall $c.companion.appId 'suite-store-chain-two-accounts-cleanup' }
    # 3. Through Suite Setup the Companion's own setup still checks itself: nobody at its desktop, so it refuses.
    $r = Run-Setup $suiteSetup @('/COMPONENTS="companion"', "/LEFTTESTSID=$mySid", '/COTESTNODESKTOP') 'suite-store-chain-child'
    Check ($r.Log -cmatch 'COMPANION: its own setup runs with [^\r\n]*/COTESTNODESKTOP') 'child: the test switch reaches the Companion''s setup'
    Check ($r.Log -cmatch 'FAILED: Fadester Companion exit code 1') 'child: the Companion''s own setup refuses on its own (exit 1)'
    Check (-not (Installed $c.companion.appId)) 'child: no Companion installed through Suite Setup'
  } finally {
    if (Installed $c.companion.appId) { $null = Uninstall $c.companion.appId 'suite-store-chain-cleanup-co' }
    if (Installed $m.suiteAppId) { $null = Uninstall-Suite 'suite-store-chain-cleanup' }
  }
}

function Test-SuiteSettingsStore {
  Write-Host 'suite-settings-store: Fadester Suite Setup''s uninstaller (test-only) offers to delete Fadester Companion''s'
  Write-Host '  settings only when the Store edition is established absent, and keeps them otherwise (Codex reviews 3 to 5)'
  $suiteSetup = Left-TestSetup
  if (-not $suiteSetup) { Check $false 'suite-settings-store needs the test-only build'; return }
  if ((Installed $c.companion.appId) -or (Installed $m.suiteAppId)) { Check $false 'neither Fadester Companion nor the suite may be installed before this test'; return }
  $settings = Join-Path $env:LOCALAPPDATA 'FadesterTourBox\config.json'
  try {
    # unreadable: the list cannot be read from the start; changed: readable at the offer, unreadable at the last look
    # right before deleting (/COTESTSTOREKEYLATE; Codex review 6); normal: readable throughout.
    foreach ($case in @(@{ Name = 'unreadable'; Denied = $true }, @{ Name = 'changed'; Late = $true }, @{ Name = 'normal'; Denied = $false })) {
      # The runner's own account recorded as the person (/LEFTTESTSID); the Companion's test-only setup told the same.
      $r = Run-Setup $suiteSetup @('/COMPONENTS="companion"', "/LEFTTESTSID=$mySid", $testPerson) "suite-settings-store-$($case.Name)-install"
      Check ($r.Code -eq 0) "$($case.Name): the test-only suite setup installs the Companion (exit $($r.Code))"
      $null = New-Item -ItemType Directory -Force -Path (Split-Path -Parent $settings)
      Set-Content -LiteralPath $settings -Value '{ "suitetest": "keep me" }' -Encoding ascii
      $hash = (Get-FileHash -LiteralPath $settings -Algorithm SHA256).Hash
      # /COTESTDELETECHECK: the quiet run follows the offer as a person who ticks and approves would.
      $extra = @('/COTESTDELETECHECK')
      if ($case.Denied) { New-DeniedStoreKey; $extra += "/COTESTSTOREKEY=$deniedRel" }
      if ($case.Late) { New-DeniedStoreKey; $extra += "/COTESTSTOREKEYLATE=$deniedRel" }
      try { $u = Uninstall-Suite "suite-settings-store-$($case.Name)" $extra } finally { if ($case.Denied -or $case.Late) { Remove-DeniedStoreKey } }
      Check ($u -and $u.Code -eq 0) "$($case.Name): the suite's uninstaller succeeds (exit $($u.Code))"
      if ($case.Denied) {
        Check ($u.Log -cmatch 'UNINSTALL-PLAN: settings box offered no for [^\r\n]* \(the Store edition established absent: no\)') 'unreadable: the uninstall window would not offer the settings'
        Check ($u.Log -cmatch 'UNINSTALL-SETTINGS: kept \(not chosen\)') 'unreadable: nothing chosen, so nothing deleted'
        Check ((Test-Path -LiteralPath $settings) -and ((Get-FileHash -LiteralPath $settings -Algorithm SHA256).Hash -eq $hash)) 'unreadable: the settings are kept byte for byte'
      } elseif ($case.Late) {
        Check ($u.Log -cmatch 'UNINSTALL-PLAN: settings box offered yes for [^\r\n]* \(the Store edition established absent: yes\)') 'store changed: offered and approved while the list was readable'
        Check ($u.Log -cmatch 'UNINSTALL-SETTINGS: kept \(the person''s settings are not loaded, or a Store edition uses the settings, or setup cannot tell\)') 'store changed: the last look before deleting keeps them'
        Check ((Test-Path -LiteralPath $settings) -and ((Get-FileHash -LiteralPath $settings -Algorithm SHA256).Hash -eq $hash)) 'store changed: the settings are kept byte for byte'
      } else {
        Check ($u.Log -cmatch 'UNINSTALL-PLAN: settings box offered yes for [^\r\n]* \(the Store edition established absent: yes\)') 'normal: the uninstall window offers the settings'
        Check ($u.Log -cmatch 'UNINSTALL-SETTINGS: deleted') 'normal: the approved deletion goes through (the Store check decided)'
      }
    }
  } finally {
    Remove-Item -LiteralPath $settings -Force -ErrorAction SilentlyContinue
    if (Installed $c.companion.appId) { $null = Uninstall $c.companion.appId 'suite-settings-store-cleanup-co' }
    if (Installed $m.suiteAppId) { $null = Uninstall-Suite 'suite-settings-store-cleanup' }
  }
}

function Test-CompanionUnreadablePath {
  Write-Host 'companion-unreadable-path: a Companion program whose folder Windows does not say may be this install''s:'
  Write-Host '  setup and uninstall stop before changing files (Codex review 2)'
  $companionSetup = Test-CompanionSetupTestOnly
  if (-not $companionSetup) { Check $false 'companion-unreadable-path needs the test-only Companion setup next to -TestSetup'; return }
  if (Installed $c.companion.appId) { Check $false 'Fadester Companion must not be installed before this test'; return }
  $p = Start-Bounded $companionSetup.FullName @('/VERYSILENT', '/SUPPRESSMSGBOXES', '/NORESTART', $testPerson) 'Companion setup, test-only'
  Check ($p.ExitCode -eq 0) "the test-only Companion setup installs it first (exit $($p.ExitCode))"
  $pretend = Start-Pretend 'FadesterCompanionBridge.exe'
  try {
    $log = Join-Path $work 'companion-unreadable-path-setup.log'
    $p = Start-Bounded $companionSetup.FullName @('/VERYSILENT', '/SUPPRESSMSGBOXES', '/NORESTART', $testPerson, '/COTESTNULLPATH', "/LOG=`"$log`"") 'Companion setup, unreadable folder' $log 2
    $text = if (Test-Path -LiteralPath $log) { Get-Content -Raw -LiteralPath $log } else { '' }
    Check ($p.ExitCode -ne 0) "setup over a Companion program with an unreadable folder stops (exit $($p.ExitCode))"
    Check ($text -cmatch 'CLOSE-COMPANION: a Companion program is running whose folder cannot be read') 'setup: the log says a folder could not be read'
    Check ($text -cmatch 'CLOSE-COMPANION: could not be checked; nothing closed') 'setup: nothing was closed or changed'
    $log = Join-Path $work 'companion-unreadable-path-uninstall.log'
    $p = Start-Bounded (Uninstaller-Path $c.companion.appId) @('/VERYSILENT', '/SUPPRESSMSGBOXES', '/NORESTART', '/COTESTNULLPATH', "/LOG=`"$log`"") 'Companion uninstall, unreadable folder' $log
    Start-Sleep -Seconds 3
    $text = if (Test-Path -LiteralPath $log) { Get-Content -Raw -LiteralPath $log } else { '' }
    # Exactly 1: Abort at usAppMutexCheck leaves Inno Setup's exit code at 1 (Setup.Uninstall.pas at is-6_7_1, and a
    # probe uninstaller run in %TEMP%: aborted 1, normal 0).
    Check ($p.ExitCode -eq 1) "uninstall with a Companion program whose folder cannot be read stops with 1 (exit $($p.ExitCode))"
    Check ($text -cmatch 'CLOSE-COMPANION: uninstall stopped, nothing removed') 'uninstall: the log says nothing was removed'
    Check (Installed $c.companion.appId) 'uninstall: the Fadester Companion entry is still there'
    Check (Test-Path -LiteralPath (Join-Path $companionDir 'Fadester Companion.exe')) 'uninstall: the Companion''s files are still there'
  } finally {
    if (-not $pretend.HasExited) { Stop-Process -Id $pretend.Id -Force -ErrorAction SilentlyContinue }
    if (Installed $c.companion.appId) { $null = Uninstall $c.companion.appId 'companion-unreadable-path-cleanup' }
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
    $cmd = Uninstaller-Path $c.companion.appId
    $p = Start-Bounded $cmd @('/VERYSILENT', '/SUPPRESSMSGBOXES', '/NORESTART', "/LOG=`"$log`"") 'Companion uninstall' $log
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
    $cmd = Uninstaller-Path $c.companion.appId
    $p = Start-Bounded $cmd @('/VERYSILENT', '/SUPPRESSMSGBOXES', '/NORESTART', "/LOG=`"$log`"") 'Companion uninstall' $log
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
    $p = Start-Bounded $companionSetup.FullName @('/VERYSILENT', '/SUPPRESSMSGBOXES', '/NORESTART') 'Companion setup'
    Check ($p.ExitCode -eq 0) "the Companion's own setup installs it (exit $($p.ExitCode))"
  }
  try {
    $panel = Start-Process -FilePath (Join-Path $companionDir 'Fadester Companion.exe') -PassThru
    $deadline = (Get-Date).AddSeconds(20)
    while ((Get-Date) -lt $deadline -and -not (Companion-Processes | Where-Object Name -eq 'Fadester Companion.exe')) { Start-Sleep -Milliseconds 500 }
    Start-Sleep -Seconds 3
    Check (@(Companion-Processes | Where-Object Name -eq 'Fadester Companion.exe').Count -ge 1) 'the Companion runs before setup'
    $log = Join-Path $work 'companion-over-running.log'
    $p = Start-Bounded $companionSetup.FullName @('/VERYSILENT', '/SUPPRESSMSGBOXES', '/NORESTART', "/LOG=`"$log`"") 'Companion setup over a running Companion' $log
    $text = if (Test-Path -LiteralPath $log) { Get-Content -Raw -LiteralPath $log } else { '' }
    Check ($p.ExitCode -eq 0) "setup over a running Companion succeeds (exit $($p.ExitCode))"
    Check ($text -cmatch 'CLOSE-COMPANION: Fadester Companion is running from ') 'the log says the running Companion was found'
    Check ($text -cmatch 'CLOSE-COMPANION: closed') 'the log says it was closed before files were replaced'
    Check ($text -cmatch 'UPDATE: Fadester Companion \S+ is installed; this setup carries ') 'the log names the version it updates (its one page says it)'
    Check ($panel.HasExited) 'the Companion window process ended'
    Check (Installed $c.companion.appId) 'Fadester Companion is installed'
    foreach ($exe in 'Fadester Companion.exe', 'FadesterCompanionBridge.exe', 'FadesterNativeSlider.exe') {
      Check (Test-Path -LiteralPath (Join-Path $companionDir $exe)) "$exe is installed"
    }
  } finally {
    Companion-Processes | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
  }
}

function Test-CompanionDowngrade {
  Write-Host 'companion-downgrade: the Companion''s own setup, run silently over a newer installed Companion, changes'
  Write-Host '  nothing and exits non-zero; /ALLOWDOWNGRADE (the Suite''s switch) replaces it'
  $companionSetup = Get-ChildItem -LiteralPath (Split-Path -Parent $Setup) -Filter 'FadesterCompanion-*-Setup.exe' | Select-Object -First 1
  if (-not $companionSetup) { Check $false "the Companion's own setup is next to the suite setup ($(Split-Path -Parent $Setup))"; return }
  if (-not (Installed $c.companion.appId)) {
    $p = Start-Bounded $companionSetup.FullName @('/VERYSILENT', '/SUPPRESSMSGBOXES', '/NORESTART') 'Companion setup'
    Check ($p.ExitCode -eq 0) "the Companion's own setup installs it (exit $($p.ExitCode))"
  }
  $key = Uninstall-Key $c.companion.appId
  if (-not $key) { Check $false 'Fadester Companion must be installed for this test'; return }
  try {
    # A newer Companion, as far as setup can tell: its entry's version.
    Set-ItemProperty -LiteralPath $key -Name DisplayVersion -Value '99.0.0'
    $log = Join-Path $work 'companion-downgrade.log'
    $p = Start-Bounded $companionSetup.FullName @('/VERYSILENT', '/SUPPRESSMSGBOXES', '/NORESTART', "/LOG=`"$log`"") 'Companion setup over a newer one' $log
    $text = if (Test-Path -LiteralPath $log) { Get-Content -Raw -LiteralPath $log } else { '' }
    Check ($p.ExitCode -ne 0) "a silent run over a newer Companion stops (exit $($p.ExitCode))"
    Check ($text -cmatch 'SKIP-NEWER: Fadester Companion 99\.0\.0 is installed, newer than ') 'the log says why'
    Check ((Get-ItemProperty -LiteralPath $key).DisplayVersion -eq '99.0.0') 'nothing was changed: the entry still says 99.0.0'
    $log = Join-Path $work 'companion-downgrade-allowed.log'
    $p = Start-Bounded $companionSetup.FullName @('/VERYSILENT', '/SUPPRESSMSGBOXES', '/NORESTART', '/ALLOWDOWNGRADE', "/LOG=`"$log`"") 'Companion setup with /ALLOWDOWNGRADE' $log
    $text = if (Test-Path -LiteralPath $log) { Get-Content -Raw -LiteralPath $log } else { '' }
    Check ($p.ExitCode -eq 0) "with /ALLOWDOWNGRADE it installs (exit $($p.ExitCode))"
    Check ($text -cmatch 'SKIP-NEWER: Fadester Companion 99\.0\.0 is newer than \S+; replaced, as /ALLOWDOWNGRADE asks') 'the log says the downgrade was allowed'
    Check ((Get-ItemProperty -LiteralPath $key).DisplayVersion -eq $c.companion.version) "the entry says $($c.companion.version) again"
  } finally {
    if ((Test-Path -LiteralPath $key) -and (Get-ItemProperty -LiteralPath $key).DisplayVersion -eq '99.0.0') {
      Set-ItemProperty -LiteralPath $key -Name DisplayVersion -Value $c.companion.version
    }
  }
}

function Test-HandOffCheck {
  Write-Host 'hand-off-check: the desktop hand-off checks the running shell''s own token (never an elevated shell), and an'
  Write-Host '  existing shortcut folder whose rights let users write is never used or emptied'
  $exe = Left-TestSetup
  if (-not $exe) { Check $false 'the test-only build is needed for this test'; return }
  $log = Join-Path $work 'hand-off-check.log'
  $p = Start-Bounded $exe @('/VERYSILENT', '/SUPPRESSMSGBOXES', '/NORESTART', '/LEFTTESTHANDOFF', "/LOG=`"$log`"") 'hand-off check' $log
  $text = if (Test-Path -LiteralPath $log) { Get-Content -Raw -LiteralPath $log } else { '' }
  Check ($p.ExitCode -ne 0) "the check stops setup before anything changes (exit $($p.ExitCode))"
  Check ($text -cmatch 'DESKTOP-CHECK: hand-off allowed (yes|no)') 'the check gives a verdict'
  # With UAC off the desktop's shell runs elevated: the hand-off must refuse, whatever else holds.
  $lua = (Get-ItemProperty -LiteralPath 'HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\Policies\System' -Name EnableLUA -ErrorAction SilentlyContinue).EnableLUA
  if ($lua -eq 0) { Check ($text -cmatch 'DESKTOP-CHECK: hand-off allowed no') 'UAC off: no hand-off to an elevated shell' }
  if ($text -cmatch 'DESKTOP-CHECK: hand-off allowed no') {
    Check ($text -cmatch 'DESKTOP: [^\r\n]*nothing started for CI check') 'a refusal says why in the log'
  }

  # An existing shortcut folder that lets Users write: setup neither uses it nor deletes anything in it.
  $programFiles = if ($env:ProgramW6432) { $env:ProgramW6432 } else { $env:ProgramFiles }
  $handOff = Join-Path $programFiles 'Fadester Hand-off'
  try {
    if (Test-Path -LiteralPath $handOff) { cmd /c rmdir /s /q "$handOff" | Out-Null }
    $null = New-Item -ItemType Directory -Force -Path $handOff
    Set-Content -LiteralPath (Join-Path $handOff 'earlier.lnk') -Value 'x'
    (Get-Item -LiteralPath (Join-Path $handOff 'earlier.lnk')).LastWriteTime = (Get-Date).AddHours(-1)
    icacls "$handOff" /grant '*S-1-5-32-545:(OI)(CI)M' | Out-Null
    $r = Run-Setup $Setup @('/COMPONENTS="obs\pl"') 'hand-off-writable'
    Check ($r.Code -eq 0) "setup succeeds (exit $($r.Code))"
    Check ($r.Log -cmatch 'DESKTOP: [^\r\n]*Fadester Hand-off (lets [^\r\n]* write or change it|belongs to )') 'the folder''s rights are refused, and said'
    Check (Test-Path -LiteralPath (Join-Path $handOff 'earlier.lnk')) 'nothing was deleted in a folder users can write'
  } finally {
    if (Test-Path -LiteralPath $handOff) { cmd /c rmdir /s /q "$handOff" | Out-Null }
    Remove-Everything 'hand-off-writable-cleanup'
  }
}

function Test-CompanionQuietUninstall {
  Write-Host 'companion-quiet: the Companion''s own uninstaller, run quietly (its quiet command, as tools and Suite Setup'
  Write-Host '  run it), shows no window and keeps its settings byte for byte'
  $companionSetup = Get-ChildItem -LiteralPath (Split-Path -Parent $Setup) -Filter 'FadesterCompanion-*-Setup.exe' | Select-Object -First 1
  if (-not $companionSetup) { Check $false "the Companion's own setup is next to the suite setup ($(Split-Path -Parent $Setup))"; return }
  $settings = Join-Path $env:LOCALAPPDATA 'FadesterTourBox\config.json'
  try {
    foreach ($case in @(
        # The entry's QuietUninstallString ("...unins000.exe" /SILENT), as a tool runs it.
        @{ Name = 'silent'; Args = @('/SILENT', '/NORESTART') },
        # /SUPPRESSMSGBOXES makes it quiet even with Installed apps' /FADESTERUI.
        @{ Name = 'silent-fadesterui-suppress'; Args = @('/SILENT', '/SUPPRESSMSGBOXES', '/FADESTERUI', '/NORESTART') },
        # As Suite Setup's uninstaller runs it.
        @{ Name = 'verysilent'; Args = @('/VERYSILENT', '/SUPPRESSMSGBOXES', '/NORESTART') })) {
      if (-not (Installed $c.companion.appId)) {
        $p = Start-Bounded $companionSetup.FullName @('/VERYSILENT', '/SUPPRESSMSGBOXES', '/NORESTART') "Companion setup ($($case.Name))"
        Check ($p.ExitCode -eq 0) "$($case.Name): the Companion's own setup installs it (exit $($p.ExitCode))"
      }
      $null = New-Item -ItemType Directory -Force -Path (Split-Path -Parent $settings)
      Set-Content -LiteralPath $settings -Value '{ "companiontest": "keep me" }' -Encoding ascii
      $before = (Get-FileHash -LiteralPath $settings -Algorithm SHA256).Hash
      $log = Join-Path $work "companion-quiet-$($case.Name).log"
      $p = Start-Bounded (Uninstaller-Path $c.companion.appId) (@($case.Args) + @("/LOG=`"$log`"")) "Companion uninstall $($case.Name)" $log
      Start-Sleep -Seconds 3
      $text = if (Test-Path -LiteralPath $log) { Get-Content -Raw -LiteralPath $log } else { '' }
      Check ($p.ExitCode -eq 0) "$($case.Name): the quiet Companion uninstall succeeds (exit $($p.ExitCode))"
      Check ($text -cmatch 'UNINSTALL: interactive no') "$($case.Name): counted as nobody at the screen (no window)"
      Check ($text -cmatch 'UNINSTALL-SETTINGS: kept \(not chosen\)') "$($case.Name): the log says the settings were not chosen"
      Check ((Test-Path -LiteralPath $settings) -and ((Get-FileHash -LiteralPath $settings -Algorithm SHA256).Hash -eq $before)) "$($case.Name): settings kept in a quiet Companion uninstall"
      Check (-not (Installed $c.companion.appId)) "$($case.Name): the Fadester Companion entry is removed"
    }
  } finally {
    Remove-Item -LiteralPath $settings -Force -ErrorAction SilentlyContinue
    # The tests after this one find the Companion installed, as before.
    if (-not (Installed $c.companion.appId)) {
      $null = Start-Bounded $companionSetup.FullName @('/VERYSILENT', '/SUPPRESSMSGBOXES', '/NORESTART') 'Companion setup (restore)'
    }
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
  Write-Host 'vjster-clash: a standalone VJster plugin is reported, and a silent run leaves it where it is'
  $null = New-Item -ItemType Directory -Force -Path $vjsterDir
  try {
    $r = Run-Setup $Setup @('/COMPONENTS="streamdeck"') 'vjster-clash'
    Check ($r.Code -eq 0) "setup succeeds (exit $($r.Code))"
    Check ($r.Log -cmatch 'VJSTER-CLASH:') 'the log names the standalone VJster plugin'
    Check ($r.Log -cmatch 'LEFTOVERS: LEFT-VJSTER-SD') 'LEFTOVERS lists it'
    Check ((Count $r.Log 'Summary \[FIN-VJSTER-SD\] \(with Help: setup\.html#old-vjster-plugin\): The old VJster plugin is still in Stream Deck\.') -eq 1) 'the last page says it, once, with Help'
    Check (Test-Path -LiteralPath $vjsterDir) 'the standalone VJster plugin is left where it is (a silent run never moves folders)'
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
  $hadDeck = Test-Path -LiteralPath $openDeckRoot
  # What the last page says is in the log as well ("Summary [SD]: ..."): in a silent run nothing is ever imported, so
  # the last page's sentence is what shows which way setup decided.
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
    Check ($r.Log -cmatch 'OLD-ID-PLUGIN: An older Fadester for OBS \(0\.8\.0\), from before version 0\.10, is in Stream Deck') 'log says the older plugin is there and no second copy is offered'
    Check ($r.Log -cnotmatch 'BOTH-IDS:') 'one copy is not reported as two'
    Check ($r.Log -cmatch 'An older Fadester for OBS \(0\.8\.0\), from before version 0\.10, is in Stream Deck, so setup adds no second copy \(it carries ') 'the last page says no second copy is added, with both versions'
    Check ($r.Log -cmatch 'click the gear icon \(top right of the window\) to open Preferences, choose the Plugins tab') 'the last page names the gear icon, Preferences and the Plugins tab'
    Check ($r.Log -cnotmatch [regex]::Escape($offered)) 'the last page does not offer this setup''s copy'
    Check ((Get-Content -Raw -LiteralPath $oldManifest) -match '0\.8\.0\.0') 'the older plugin is untouched'
    # Each destination has its own guard: OpenDeck still gets its copy beside the older plugin in Stream Deck.
    $r = Run-Setup $Setup @('/COMPONENTS="streamdeck"', '/TASKS="opendeck"') 'old-id-opendeck'
    Check ($r.Code -eq 0) "setup succeeds with OpenDeck named (exit $($r.Code))"
    Check ($r.Log -cmatch 'OLD-ID-PLUGIN:') 'Stream Deck is still guarded'
    Check (Test-Path -LiteralPath (Join-Path $openDeckCopy 'manifest.json')) 'OpenDeck gets its copy all the same'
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
    Check ($r.Log -cmatch 'is in Stream Deck twice: an older copy \(0\.8\.0\), from before version 0\.10, and the current one') 'the last page says the plugin is there twice'
    Check ($r.Log -cmatch [regex]::Escape($offered)) 'this setup''s copy is offered as always'
    Check ((Get-Content -Raw -LiteralPath $oldManifest) -match '0\.8\.0\.0') 'the older plugin is still untouched'
  } finally {
    # Stream Deck's folder is the user's: the test removes only what it made.
    Remove-Item -LiteralPath $old, $own -Recurse -Force -ErrorAction SilentlyContinue
    if ($made) { Remove-Item -LiteralPath $made -Recurse -Force -ErrorAction SilentlyContinue }
    if ($hadDeck) { Remove-Item -LiteralPath $openDeckCopy -Recurse -Force -ErrorAction SilentlyContinue } else { Remove-Item -LiteralPath $openDeckRoot -Recurse -Force -ErrorAction SilentlyContinue }
  }
}

function Test-KeepNewer {
  Write-Host 'keep-newer: a newer Fadester for OBS in OpenDeck is not replaced; an older one is'
  $hadDeck = Test-Path -LiteralPath $openDeckRoot
  $deckManifest = Join-Path $openDeckCopy 'manifest.json'
  $null = New-Item -ItemType Directory -Force -Path $openDeckCopy
  Set-Content -LiteralPath $deckManifest -Value '{ "Name": "Fadester for OBS", "Version": "99.0.0.0", "Nodejs": { "Version": "24" } }' -Encoding ascii
  try {
    $r = Run-Setup $Setup @('/COMPONENTS="streamdeck"', '/TASKS="opendeck"') 'keep-newer'
    Check ($r.Code -eq 0) "setup succeeds (exit $($r.Code))"
    Check ($r.Log -cmatch 'SKIP-NEWER: Fadester for OBS in OpenDeck 99\.0\.0\.0') 'log says the newer OpenDeck copy is kept'
    Check ((Get-Content -Raw -LiteralPath $deckManifest) -match '99\.0\.0\.0') 'the newer OpenDeck plugin is untouched'
    Check (-not (Test-Path -LiteralPath (Join-Path $openDeckCopy 'bin'))) 'no file of the older plugin was put beside the newer one'
    Check ($r.Log -cnotmatch 'OWNER: OpenDeck copy new') 'a copy that was there before is not recorded as the suite''s'
    Set-Content -LiteralPath $deckManifest -Value '{ "Version": "0.0.1.0" }' -Encoding ascii
    $r = Run-Setup $Setup @('/COMPONENTS="streamdeck"', '/TASKS="opendeck"') 'replace-older'
    Check ($r.Code -eq 0) "setup succeeds over an older copy (exit $($r.Code))"
    Check ((Get-Content -Raw -LiteralPath $deckManifest) -notmatch '"0\.0\.1\.0"') 'an older OpenDeck plugin is replaced'
    Check (Test-Path -LiteralPath (Join-Path $openDeckCopy 'bin')) 'the plugin files are in OpenDeck''s folder'
    Check ($r.Log -cnotmatch 'OWNER: OpenDeck copy new') 'replacing the person''s older copy does not make it the suite''s'
  } finally {
    # The OpenDeck copy here is the test's: it removes its own.
    if ($hadDeck) { Remove-Item -LiteralPath $openDeckCopy -Recurse -Force -ErrorAction SilentlyContinue }
    else { Remove-Item -LiteralPath $openDeckRoot -Recurse -Force -ErrorAction SilentlyContinue }
  }
}

function Test-OpenDeckNestedJunction {
  # Codex review of 1.6.0, r1, 2: the elevated recursive copy writes into the folders already inside the plugin folder,
  # so a junction deep inside it (here <plugin>\imgs\actions) must stop the copy, not only one at the folder or above.
  Write-Host 'opendeck-nested-junction: a junction inside the OpenDeck plugin folder stops the copy; its target is untouched'
  $hadDeck = Test-Path -LiteralPath $openDeckRoot
  $deckManifest = Join-Path $openDeckCopy 'manifest.json'
  $root = New-LeftTestRoot 'od-junction'
  $target = Join-Path $root 'junction-target'
  try {
    $null = New-Item -ItemType Directory -Force -Path (Join-Path $openDeckCopy 'imgs'), $target
    Set-Content -LiteralPath $deckManifest -Value '{ "Version": "0.0.1.0" }' -Encoding ascii
    Set-Content -LiteralPath (Join-Path $target 'keep.txt') -Value 'keep' -Encoding ascii
    & cmd.exe /c mklink /J "$(Join-Path $openDeckCopy 'imgs\actions')" "$target" | Out-Null
    Check ((Get-Item -LiteralPath (Join-Path $openDeckCopy 'imgs\actions') -Force).Attributes -band [IO.FileAttributes]::ReparsePoint) 'the test made the nested junction'
    $r = Run-Setup $Setup @('/COMPONENTS="streamdeck"', '/TASKS="opendeck"') 'opendeck-nested-junction'
    Check ($r.Code -eq 0) "setup succeeds (exit $($r.Code))"
    Check ($r.Log -cmatch 'OD-TREE: .*imgs\\actions is a junction or a symbolic link\.' -and $r.Log -cmatch 'OPENDECK: not written: a junction, a link or an unreadable folder is inside') 'the log names the nested junction and the copy is not written'
    Check (@(Get-ChildItem -LiteralPath $target -Force).Count -eq 1 -and (Get-Content -Raw -LiteralPath (Join-Path $target 'keep.txt')).Trim() -eq 'keep') 'nothing was written through the nested junction'
    Check ((Get-Content -Raw -LiteralPath $deckManifest) -match '"0\.0\.1\.0"') 'the plugin folder is left as it was'
    Check ((Count $r.Log 'Summary \[OPENDECK\]: Fadester for OBS was not added to OpenDeck') -eq 1) 'the last page says it was not added, once'
  } finally {
    # The junction is removed as a link, never followed into its target (rmdir), then the test's own folders.
    $link = Join-Path $openDeckCopy 'imgs\actions'
    if (Test-Path -LiteralPath $link) { & cmd.exe /c rmdir "$link" 2>&1 | Out-Null }
    if ($hadDeck) { & cmd.exe /c rmdir /s /q "$openDeckCopy" 2>&1 | Out-Null } else { & cmd.exe /c rmdir /s /q "$openDeckRoot" 2>&1 | Out-Null }
    & cmd.exe /c rmdir /s /q "$root" 2>&1 | Out-Null
    # The suite this case installed goes too, so the next case starts from a clean PC (agy QA of the r1 fixes, note 7).
    Uninstall-Suite 'opendeck-nested-junction-cleanup' | Out-Null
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
  $u = Uninstall $c.midiFadester.appId 'mf'
  Check ($u -and $u.Code -eq 0) "Midi Fadester's own uninstaller succeeds (exit $($u.Code))"
  Check (-not (Installed $c.midiFadester.appId)) 'Midi Fadester uninstall entry removed'
  Check (-not (Test-Path -LiteralPath (Join-Path $pluginDir 'midi-fadester\bin'))) 'Midi Fadester files removed'
  Check (Test-Path -LiteralPath (Join-Path $pluginDir 'obs-playlister')) 'Playlister untouched by Midi Fadester uninstall'
  $u = Uninstall $c.playlister.appId 'pl'
  Check ($u -and $u.Code -eq 0) "Playlister's own uninstaller succeeds (exit $($u.Code))"
  $u = Uninstall $c.companion.appId 'co'
  Check ($u -and $u.Code -eq 0) "Fadester Companion's own uninstaller succeeds (exit $($u.Code))"
  Check (-not (Installed $c.companion.appId)) 'Fadester Companion uninstall entry removed'
  Check (-not (Test-Path -LiteralPath (Join-Path $companionDir 'Fadester Companion.exe'))) 'Fadester Companion files removed'
  # The parts are gone already: the suite's uninstaller finds nothing of theirs to run and still succeeds.
  $u = Uninstall-Suite 'suite-after-parts'
  Check ($u -and $u.Code -eq 0) "the suite's uninstaller succeeds when its parts were removed first (exit $($u.Code))"
  Check (-not (Installed $m.suiteAppId)) 'the suite''s entry is gone'
  Check (-not (Test-Path -LiteralPath (Join-Path $suiteDir 'packages'))) 'suite shared files removed'
  Check (-not (Test-Path -LiteralPath $ownerKey)) 'the ownership record is gone'
  foreach ($f in $keep) { Check (Test-Path -LiteralPath $f) "kept $f" }
}

function Test-StoreGuardOnCommandLine {
  Write-Host 'store-components: /COMPONENTS="companion" cannot install the standalone Companion beside the Store edition,'
  Write-Host '  and a running Store edition (its program has the same name) does not stop setup'
  $null = New-Item -Path $storeKey -Force
  $store = Start-Pretend 'Fadester Companion.exe'
  try {
    $r = Run-Setup $Setup @('/COMPONENTS="companion"') 'store-components'
    Check (-not $store.HasExited) 'the pretend Store edition was running during setup'
    Check ($r.Code -eq 0) "setup succeeds while the Store edition runs (exit $($r.Code))"
    Check ($r.Log -cnotmatch 'COMPANION-RUNNING:') 'setup does not ask to quit a Companion it will not touch'
    Check ($r.Log -cmatch 'STORE-EDITION: Fadester Companion left alone') 'the guard is checked right before the Companion installer'
    Check ($r.Log -cnotmatch 'INSTALLED: Fadester Companion') 'the Companion installer did not run'
    Check (-not (Installed $c.companion.appId)) 'no standalone Fadester Companion beside the Store edition'
    Check ((Count $r.Log 'Summary \[CO\]: Fadester Companion: left alone') -eq 1) 'the last page says why, once'
  } finally {
    if (-not $store.HasExited) { Stop-Process -Id $store.Id -Force }
    Remove-Item -Path $storeKey -Force -ErrorAction SilentlyContinue
    if (Installed $c.companion.appId) { Uninstall $c.companion.appId 'co-store-cleanup' | Out-Null }
    Uninstall-Suite 'store-components-cleanup' | Out-Null
  }
}

function Test-ExtensionIgnored {
  Write-Host 'vjsterext-ignored: an old command line naming the extension still works and says it is ignored'
  # The vjsterchrome task named off, the way older scripts name it: it still works (setup writes nothing for Chrome).
  $r = Run-Setup $Setup @('/COMPONENTS="vjsterext,streamdeck"', '/MERGETASKS="!vjsterchrome"') 'vjsterext-ignored'
  Check ($r.Code -eq 0) "setup succeeds (exit $($r.Code))"
  Check ($r.Log -cmatch 'VJSTER-EXT-IGNORED:') 'the log says the extension is ignored'
  # Only the Stream Deck package was handled: nothing of the suite was installed, so no ownership record.
  Check ($r.Log -cmatch 'OWNER: nothing was installed in this run; no record is written') 'a run that installed nothing writes no record'
  Check (-not (Test-Path -LiteralPath $ownerKey)) 'no ownership record exists'
  Check (-not (Test-Path -LiteralPath (Join-Path $suiteDir 'vjster-extension'))) 'nothing of the extension is unpacked'
  Check (Test-Path -LiteralPath (Join-Path $suiteDir "packages\$($c.fadesterForObs.file)")) 'the rest of the command line is done'
  Uninstall-Suite 'vjsterext-cleanup' | Out-Null
}

function Test-OpenDeck {
  Write-Host 'opendeck: found by its program, not a leftover folder; /COMPONENTS=streamdeck never selects it; /TASKS="opendeck" still works'
  $hadDeck = Test-Path -LiteralPath $openDeckRoot
  $null = New-Item -ItemType Directory -Force -Path (Join-Path $openDeckRoot 'plugins')
  try {
    $r = Run-Setup $Setup @('/COMPONENTS="streamdeck"') 'opendeck-folder-only'
    Check ($r.Code -eq 0) "setup succeeds beside a leftover OpenDeck folder (exit $($r.Code))"
    Check ($r.Log -cmatch 'OPENDECK: no OpenDeck program found; the leftover settings folder') 'a leftover folder is not OpenDeck'
    Check (-not (Test-Path -LiteralPath $openDeckCopy)) 'no copy in the leftover folder'
    $null = New-Item -Path $openDeckKey -Force
    Set-ItemProperty -LiteralPath $openDeckKey -Name DisplayName -Value 'OpenDeck'
    $r = Run-Setup $Setup @('/COMPONENTS="streamdeck"') 'opendeck-program'
    Check ($r.Code -eq 0) "setup succeeds with OpenDeck found (exit $($r.Code))"
    Check ($r.Log -cmatch 'OPENDECK: the OpenDeck program was found') 'OpenDeck is found by its uninstall entry'
    Check (-not (Test-Path -LiteralPath $openDeckCopy)) '/COMPONENTS="streamdeck" alone does not add the OpenDeck copy'
    # The OpenDeck line is the "opendeck" component (hand test 2026-11-30, F6), but a silent run decides by the task
    # alone: naming the component without /TASKS="opendeck" adds nothing.
    $r = Run-Setup $Setup @('/COMPONENTS="streamdeck,opendeck"') 'opendeck-component-silent'
    Check ($r.Code -eq 0) "setup succeeds with the opendeck component named (exit $($r.Code))"
    Check (-not (Test-Path -LiteralPath $openDeckCopy)) 'a silent run with /COMPONENTS="streamdeck,opendeck" and no /TASKS="opendeck" does not add the OpenDeck copy'
    $r = Run-Setup $Setup @('/COMPONENTS="streamdeck"', '/TASKS="opendeck"') 'opendeck-task'
    Check ($r.Code -eq 0) "setup succeeds with /TASKS=opendeck (exit $($r.Code))"
    Check (Test-Path -LiteralPath (Join-Path $openDeckCopy 'manifest.json')) '/TASKS="opendeck" adds the copy'
    Check ($r.Log -cmatch 'OWNER: OpenDeck copy new') 'the copy this run made is recorded as the suite''s'
    Check (Test-Path -LiteralPath (Join-Path $openDeckCopy '.fadester-suite')) 'the copy carries the suite''s marker'
    Check ((Get-ItemProperty -LiteralPath $ownerKey).OpenDeckToken -eq (Get-Content -Raw -LiteralPath (Join-Path $openDeckCopy '.fadester-suite')).Trim()) 'the record holds the marker''s token'
    Check ((Count $r.Log 'Summary \[OPENDECK\]: Fadester for OBS was added to OpenDeck') -eq 1) 'the last page says so, once'
    # The suite's uninstaller removes the copy it recorded, and nothing else in OpenDeck.
    $u = Uninstall-Suite 'opendeck-uninstall'
    Check ($u -and $u.Code -eq 0) "the suite's uninstaller succeeds (exit $($u.Code))"
    Check (-not (Test-Path -LiteralPath $openDeckCopy)) 'the recorded OpenDeck copy is removed'
    Check (Test-Path -LiteralPath (Join-Path $openDeckRoot 'plugins')) 'OpenDeck''s plugins folder is kept'
    # A copy that OpenDeck (or the person) put in place of the suite's has no matching marker: it is never removed.
    $r = Run-Setup $Setup @('/COMPONENTS="streamdeck"', '/TASKS="opendeck"') 'opendeck-task-again'
    Check ($r.Log -cmatch 'OWNER: OpenDeck copy new') 'a new copy is recorded again'
    Set-Content -LiteralPath (Join-Path $openDeckCopy '.fadester-suite') -Value 'replaced by OpenDeck' -Encoding ascii
    $u = Uninstall-Suite 'opendeck-replaced'
    Check ($u -and $u.Code -eq 0) "the suite's uninstaller succeeds (exit $($u.Code))"
    Check (Test-Path -LiteralPath (Join-Path $openDeckCopy 'manifest.json')) 'a replaced OpenDeck copy is kept'
  } finally {
    Remove-Item -LiteralPath $openDeckKey -Force -ErrorAction SilentlyContinue
    Uninstall-Suite 'opendeck-cleanup' | Out-Null
    if ($hadDeck) { Remove-Item -LiteralPath $openDeckCopy -Recurse -Force -ErrorAction SilentlyContinue } else { Remove-Item -LiteralPath $openDeckRoot -Recurse -Force -ErrorAction SilentlyContinue }
  }
}

function Test-SuiteUninstall {
  Write-Host 'suite-uninstall: with its parts still installed, the suite removes what it installed and nothing else'
  # Playlister was there before Suite Setup: it must stay. Settings, an unrelated OBS plugin and another OpenDeck
  # plugin must stay too.
  $pl = Pinned-Installer 'playlister'
  $p = Start-Bounded $pl @('/VERYSILENT', '/SUPPRESSMSGBOXES', '/NORESTART', '/SP-') 'Playlister on its own'
  Check ($p.ExitCode -eq 0 -and (Installed $c.playlister.appId)) 'Playlister installed on its own first'
  $unrelated = Join-Path $pluginDir 'suitetest-unrelated-plugin\keep.txt'
  $settings = Join-Path $env:LOCALAPPDATA 'FadesterTourBox\config.json'
  $hadDeck = Test-Path -LiteralPath $openDeckRoot
  $otherDeckPlugin = Join-Path $openDeckRoot 'plugins\com.example.suitetest.sdPlugin\keep.txt'
  foreach ($f in $unrelated, $settings, $otherDeckPlugin) { $null = New-Item -ItemType Directory -Force -Path (Split-Path -Parent $f); Set-Content -LiteralPath $f -Value 'keep' }
  try {
    $r = Run-Setup $Setup @('/COMPONENTS="obs\mf,obs\pl,companion,streamdeck"', '/TASKS="opendeck"') 'suite-uninstall-install'
    Check ($r.Code -eq 0) "setup succeeds (exit $($r.Code))"
    Check ($r.Log -cmatch 'OWNER: Midi Fadester new') 'Midi Fadester is recorded as the suite''s'
    Check ($r.Log -cmatch 'OWNER: Playlister present') 'Playlister is recorded as there before (updated or not)'
    Check ($r.Log -cmatch 'OWNER: Fadester Companion new') 'Fadester Companion is recorded as the suite''s'
    Check ($r.Log -cmatch 'OWNER: OpenDeck copy new') 'the OpenDeck copy is recorded as the suite''s'
    $companionExe = Join-Path $companionDir 'Fadester Companion.exe'
    Check ($r.Log -cmatch 'PROGRESS: part 1/3 Midi Fadester' -and $r.Log -cmatch 'PROGRESS: part 3/3 Fadester Companion') 'each part''s installer is named with k of N (PROGRESS: part 1/3 ... 3/3)'
    $u = Uninstall-Suite 'suite-uninstall'
    $ustep = @([regex]::Matches($u.Log, 'PROGRESS: step (\d+)/(\d+) ') | ForEach-Object { "$($_.Groups[1].Value)/$($_.Groups[2].Value)" })
    Check ($ustep.Count -ge 3 -and $ustep[0] -eq "1/$($ustep.Count)" -and $ustep[-1] -eq "$($ustep.Count)/$($ustep.Count)") 'the uninstall names each step with k of N, in order (PROGRESS: step k/N)'
    Check ($u -and $u.Code -eq 0) "the suite's uninstaller succeeds (exit $($u.Code))"
    Check ($u.Log -cmatch 'UNINSTALLED: Midi Fadester') 'its log says it removed Midi Fadester'
    Check (-not (Installed $c.midiFadester.appId)) 'Midi Fadester removed (its entry)'
    Check (-not (Test-Path -LiteralPath (Join-Path $pluginDir 'midi-fadester'))) 'Midi Fadester''s folder removed, empty folders too'
    Check (-not (Installed $c.companion.appId)) 'Fadester Companion removed (its entry)'
    Check (-not (Test-Path -LiteralPath $companionExe)) 'Fadester Companion''s files removed'
    Check (Installed $c.playlister.appId) 'Playlister, there before the suite, is kept'
    Check (Test-Path -LiteralPath (Join-Path $pluginDir 'obs-playlister')) 'Playlister''s files are kept'
    Check (-not (Test-Path -LiteralPath $openDeckCopy)) 'the OpenDeck copy the suite made is removed'
    Check (Test-Path -LiteralPath $otherDeckPlugin) 'another OpenDeck plugin is kept'
    Check (Test-Path -LiteralPath $unrelated) 'an unrelated OBS plugin is kept'
    Check (Test-Path -LiteralPath $pluginDir) 'the shared OBS plugins folder is kept'
    Check (Test-Path -LiteralPath $settings) 'Fadester Companion''s settings are kept (silent)'
    Check (-not (Installed $m.suiteAppId)) 'the suite''s entry is gone'
    Check (-not (Test-Path -LiteralPath $ownerKey)) 'the ownership record is gone'
  } finally {
    Uninstall $c.playlister.appId 'pl-cleanup' | Out-Null
    Uninstall-Suite 'suite-uninstall-cleanup' | Out-Null
    Remove-Item -LiteralPath (Split-Path -Parent $unrelated) -Recurse -Force -ErrorAction SilentlyContinue
    if ($hadDeck) { Remove-Item -LiteralPath (Split-Path -Parent $otherDeckPlugin) -Recurse -Force -ErrorAction SilentlyContinue } else { Remove-Item -LiteralPath $openDeckRoot -Recurse -Force -ErrorAction SilentlyContinue }
  }
}

function Test-SuiteUninstallFailure {
  Write-Host 'suite-uninstall-failure: when a part''s uninstaller fails, the suite stays installed with its record, and a second try works'
  try {
    $r = Run-Setup $Setup @('/COMPONENTS="obs\mf"') 'suite-failure-install'
    Check ($r.Code -eq 0) "setup succeeds (exit $($r.Code))"
    if (-not (Uninstall-Key $c.midiFadester.appId)) { Check $false 'Midi Fadester must be installed for this test'; return }
    # Its real uninstaller, in its own folder, swapped for one that fails (where.exe exits with an error on arguments
    # it does not know); the suite only runs an uninstaller inside the part's own folder.
    $real = Uninstaller-Path $c.midiFadester.appId
    $saved = "$real.suitetest"
    Copy-Item -LiteralPath $real -Destination $saved -Force
    Copy-Item -LiteralPath (Join-Path $env:WINDIR 'System32\where.exe') -Destination $real -Force
    try {
      $u = Uninstall-Suite 'suite-failure'
      Check ($u -and $u.Code -ne 0) "the suite's uninstaller reports the failure (exit $($u.Code))"
      Check ($u.Log -cmatch 'UNINSTALL-FAILED: Midi Fadester') 'its log names the part that failed'
      Check (Installed $m.suiteAppId) 'the suite''s entry stays'
      Check (Test-Path -LiteralPath (Join-Path $suiteDir 'unins000.exe')) 'the suite''s own uninstaller stays'
      Check (Test-Path -LiteralPath $ownerKey) 'the ownership record stays'
      Check (Installed $c.midiFadester.appId) 'Midi Fadester is still installed'
    } finally {
      Copy-Item -LiteralPath $saved -Destination $real -Force
      Remove-Item -LiteralPath $saved -Force -ErrorAction SilentlyContinue
    }
    $u = Uninstall-Suite 'suite-failure-retry'
    Check ($u -and $u.Code -eq 0) "a second try succeeds (exit $($u.Code))"
    Check (-not (Installed $c.midiFadester.appId)) 'Midi Fadester removed on the second try'
    Check (-not (Installed $m.suiteAppId)) 'the suite''s entry is gone after the second try'
  } finally { Remove-Everything 'suite-failure-cleanup' }
}

function Test-SuiteUninstallMissingPart {
  Write-Host 'suite-uninstall-missing-part: a part removed on its own first is skipped, and removing again is harmless'
  $r = Run-Setup $Setup @('/COMPONENTS="obs\pl,streamdeck"') 'suite-missing-install'
  Check ($r.Code -eq 0) "setup succeeds (exit $($r.Code))"
  $u = Uninstall $c.playlister.appId 'pl-first'
  Check ($u -and $u.Code -eq 0) "Playlister's own uninstaller succeeds first (exit $($u.Code))"
  # /FADESTERUI as Installed apps passes it, together with /VERYSILENT /SUPPRESSMSGBOXES: the switch must reach the
  # copy of the uninstaller that does the work (its log shows the command line), and must not show the list.
  $u = Uninstall-Suite 'suite-missing' @('/FADESTERUI')
  Check ($u -and $u.Code -eq 0) "the suite's uninstaller succeeds without the part (exit $($u.Code))"
  Check ($u.Log -cmatch 'UNINSTALL: interactive no, fadesterui yes, command line .*/FADESTERUI') '/FADESTERUI reaches the uninstaller that does the work, and SwitchGiven sees it there'
  Check ($u.Log -cnotmatch 'UNINSTALL-PLAN: chosen:') 'a /VERYSILENT run shows no list, /FADESTERUI or not'
  Check ($u.Log -cmatch 'UNINSTALL-PLAN: Playlister installed no') 'it saw the part was gone'
  Check (-not (Installed $m.suiteAppId)) 'the suite''s entry is gone'
  Check (-not (Test-Path -LiteralPath (Join-Path $suiteDir 'packages'))) 'the suite''s own files are gone'
}

function Test-SuiteUninstallObsRunning {
  Write-Host 'uninstall-obs-running: the suite never removes an OBS plugin while OBS runs, and never closes OBS'
  $r = Run-Setup $Setup @('/COMPONENTS="obs\mf"') 'uninstall-obs-install'
  Check ($r.Code -eq 0) "setup succeeds (exit $($r.Code))"
  # The precondition: the suite installed Midi Fadester itself, so its uninstaller would remove it.
  Check ($r.Log -cmatch 'OWNER: Midi Fadester new') 'Midi Fadester is recorded as the suite''s (precondition)'
  $obs = Start-Pretend 'obs64.exe'
  try {
    $u = Uninstall-Suite 'uninstall-obs-running'
    Check ($u -and $u.Code -ne 0) "the suite's uninstaller refuses (exit $($u.Code))"
    Check ($u.Log -cmatch 'UNINSTALL-OBS-RUNNING:') 'its log says why'
    Check (Installed $c.midiFadester.appId) 'Midi Fadester is still installed while OBS runs'
    Check (Installed $m.suiteAppId) 'the suite''s entry stays'
    Check (-not $obs.HasExited) 'obs64.exe is still running'
  } finally { if (-not $obs.HasExited) { Stop-Process -Id $obs.Id -Force } }
  $u = Uninstall-Suite 'uninstall-obs-closed'
  Check ($u -and $u.Code -eq 0) "with OBS closed it succeeds (exit $($u.Code))"
  Check (-not (Installed $c.midiFadester.appId)) 'Midi Fadester removed'
}

# Codex final review, finding 5: a process query that fails is "cannot tell", which counts as OBS running, at install and
# at uninstall (the test-only build's /OBSTESTPROCUNKNOWN makes the query fail).
function Test-ObsUnknown {
  Write-Host 'obs-unknown: setup that cannot tell whether OBS runs changes nothing OBS holds, at install and at uninstall'
  $exe = Left-TestSetup
  if (-not $exe) { Check $false 'obs-unknown needs the test-only setup (-TestSetup)'; return }
  try {
    $r = Run-Setup $exe @('/COMPONENTS="obs\mf"', '/OBSTESTPROCUNKNOWN') 'obs-unknown-install'
    Check ($r.Code -ne 0) "setup exits with an error when it cannot tell whether OBS runs (exit $($r.Code))"
    Check ($r.Log -cmatch 'OBS-RUNNING: OBS is running, or setup cannot tell') 'its log says why'
    Check (-not (Installed $c.midiFadester.appId)) 'setup that cannot tell whether OBS runs installs nothing'
    $r = Run-Setup $exe @('/COMPONENTS="obs\mf"') 'obs-unknown-install-ok'
    Check ($r.Code -eq 0 -and (Installed $c.midiFadester.appId)) "with the query working it installs (exit $($r.Code))"
    $u = Uninstall-Suite 'obs-unknown-uninstall' @('/OBSTESTPROCUNKNOWN')
    Check ($u -and $u.Code -ne 0) "the suite's uninstaller refuses when it cannot tell whether OBS runs (exit $($u.Code))"
    Check ($u.Log -cmatch 'UNINSTALL-OBS-RUNNING: OBS is running, or setup cannot tell') 'its log says why (uninstall)'
    Check (Installed $c.midiFadester.appId) 'an uninstall that cannot tell whether OBS runs removes nothing'
    $u = Uninstall-Suite 'obs-unknown-uninstall-ok'
    Check ($u -and $u.Code -eq 0 -and -not (Installed $c.midiFadester.appId)) "with the query working the uninstall removes it (exit $($u.Code))"
  } finally { Remove-Everything 'obs-unknown' }
}

# The same without a second Suite Setup run: the record still says 'new', and the uninstaller sees by the stamp that the
# part is not the installation it recorded, so it keeps it.
function Test-SuiteUninstallReinstalledDirect {
  Write-Host 'suite-uninstall-reinstalled-direct: with no second suite run, the stamp shows the part is not the recorded one'
  try {
    $r = Run-Setup $Setup @('/COMPONENTS="obs\mf"') 'reinstalled-direct-install'
    Check ($r.Code -eq 0 -and $r.Log -cmatch 'OWNER: Midi Fadester new') 'Midi Fadester is recorded as the suite''s (precondition, direct)'
    $u = Uninstall $c.midiFadester.appId 'reinstalled-direct-mf-own'
    Check ($u -and $u.Code -eq 0 -and -not (Installed $c.midiFadester.appId)) 'Midi Fadester removed on its own (direct)'
    Start-Sleep -Seconds 2 # a later stamp, whatever the file system's time resolution
    $mf = Pinned-Installer 'midiFadester'
    $p = Start-Bounded $mf @('/VERYSILENT', '/SUPPRESSMSGBOXES', '/NORESTART', '/SP-') 'Midi Fadester on its own again (direct)'
    Check ($p.ExitCode -eq 0 -and (Installed $c.midiFadester.appId)) 'Midi Fadester installed again on its own (direct)'
    $u = Uninstall-Suite 'reinstalled-direct-uninstall'
    Check ($u -and $u.Code -eq 0) "the suite's uninstaller succeeds (direct, exit $($u.Code))"
    Check ($u.Log -cmatch 'UNINSTALL-PLAN: Midi Fadester is recorded as this setup''s, but it is not the installation setup recorded') 'its log says the record does not name this installation'
    Check (Installed $c.midiFadester.appId) 'Midi Fadester installed again on its own is kept with no second suite run'
  } finally { Remove-Everything 'reinstalled-direct' }
}

# Codex final review, finding 4: a part Suite Setup installed, removed on its own and later installed again on its own is
# not the installation the record names, so a quiet uninstall of the suite leaves it (and the window shows it unticked).
function Test-SuiteUninstallReinstalled {
  Write-Host 'suite-uninstall-reinstalled: a part installed again on its own after the suite installed it is kept'
  try {
    $r = Run-Setup $Setup @('/COMPONENTS="obs\mf"') 'reinstalled-install'
    Check ($r.Code -eq 0 -and $r.Log -cmatch 'OWNER: Midi Fadester new') 'Midi Fadester is recorded as the suite''s (precondition)'
    Check ([string]((Get-ItemProperty -LiteralPath $ownerKey).'Midi Fadester installation') -ne '') 'the record holds the installation''s stamp'
    $u = Uninstall $c.midiFadester.appId 'reinstalled-mf-own'
    Check ($u -and $u.Code -eq 0 -and -not (Installed $c.midiFadester.appId)) 'Midi Fadester removed on its own'
    Start-Sleep -Seconds 2 # a later stamp, whatever the file system's time resolution
    $mf = Pinned-Installer 'midiFadester'
    $p = Start-Bounded $mf @('/VERYSILENT', '/SUPPRESSMSGBOXES', '/NORESTART', '/SP-') 'Midi Fadester on its own again'
    Check ($p.ExitCode -eq 0 -and (Installed $c.midiFadester.appId)) 'Midi Fadester installed again on its own'
    # Suite Setup run again over it: it is not recorded as the suite's again.
    $r = Run-Setup $Setup @('/COMPONENTS="obs\mf"') 'reinstalled-suite-again'
    Check ($r.Code -eq 0) "Suite Setup runs again over it (exit $($r.Code))"
    Check ($r.Log -cnotmatch 'OWNER: Midi Fadester new') 'a Suite Setup run over the part installed on its own does not record it as the suite''s'
    Check ([string]((Get-ItemProperty -LiteralPath $ownerKey).'Midi Fadester') -ceq 'unknown') 'that run records it as unknown'
    $u = Uninstall-Suite 'reinstalled-uninstall'
    Check ($u -and $u.Code -eq 0) "the suite's uninstaller succeeds (exit $($u.Code))"
    # The second run recorded 'unknown' (not the installation it recorded), so the uninstaller keeps the part as unknown.
    Check ($u.Log -cmatch 'UNINSTALL-PLAN: Midi Fadester installed yes, owner unknown, remove no') 'its log says the part is unknown and kept'
    Check (Installed $c.midiFadester.appId) 'Midi Fadester installed again on its own is kept by a quiet suite uninstall'
  } finally { Remove-Everything 'reinstalled' }
}

function Test-SuiteUninstallOpenDeckRunning {
  Write-Host 'uninstall-opendeck-running: the suite never removes its OpenDeck copy while OpenDeck runs, and never closes OpenDeck'
  $hadDeck = Test-Path -LiteralPath $openDeckRoot
  try {
    $r = Run-Setup $Setup @('/COMPONENTS="streamdeck"', '/TASKS="opendeck"') 'uninstall-opendeck-install'
    Check ($r.Code -eq 0) "setup succeeds (exit $($r.Code))"
    Check ($r.Log -cmatch 'OWNER: OpenDeck copy new') 'the OpenDeck copy is recorded as the suite''s (precondition)'
    $deck = Start-Pretend 'opendeck.exe'
    try {
      $u = Uninstall-Suite 'uninstall-opendeck-running'
      Check ($u -and $u.Code -ne 0) "the suite's uninstaller refuses (exit $($u.Code))"
      Check ($u.Log -cmatch 'UNINSTALL-OPENDECK-RUNNING:') 'its log says why'
      Check (Test-Path -LiteralPath (Join-Path $openDeckCopy 'manifest.json')) 'the OpenDeck copy is still there while OpenDeck runs'
      Check (Installed $m.suiteAppId) 'the suite''s entry stays'
      Check (-not $deck.HasExited) 'opendeck.exe is still running'
    } finally { if (-not $deck.HasExited) { Stop-Process -Id $deck.Id -Force } }
    $u = Uninstall-Suite 'uninstall-opendeck-closed'
    Check ($u -and $u.Code -eq 0) "with OpenDeck closed it succeeds (exit $($u.Code))"
    Check (-not (Test-Path -LiteralPath $openDeckCopy)) 'the OpenDeck copy is removed'
  } finally {
    Uninstall-Suite 'uninstall-opendeck-cleanup' | Out-Null
    if ($hadDeck) { Remove-Item -LiteralPath $openDeckCopy -Recurse -Force -ErrorAction SilentlyContinue } else { Remove-Item -LiteralPath $openDeckRoot -Recurse -Force -ErrorAction SilentlyContinue }
  }
}

function Test-SuiteUninstallOrphan {
  Write-Host 'suite-uninstall-orphan: a part whose uninstaller is missing is left alone and never blocks the suite'
  $r = Run-Setup $Setup @('/COMPONENTS="obs\mf"') 'suite-orphan-install'
  Check ($r.Code -eq 0) "setup succeeds (exit $($r.Code))"
  if (-not (Installed $c.midiFadester.appId)) { Check $false 'Midi Fadester must be installed for this test'; return }
  $real = Uninstaller-Path $c.midiFadester.appId
  $saved = "$real.suitetest"
  Move-Item -LiteralPath $real -Destination $saved -Force
  try {
    $u = Uninstall-Suite 'suite-orphan'
    Check ($u -and $u.Code -eq 0) "the suite's uninstaller succeeds (exit $($u.Code))"
    Check ($u.Log -cmatch 'UNINSTALL-PLAN: Midi Fadester has an entry but its uninstaller is missing; left alone') 'its log says the part was left alone'
    Check (-not (Installed $m.suiteAppId)) 'the suite''s entry is gone'
    Check (Installed $c.midiFadester.appId) 'the orphaned entry is left as it was'
  } finally {
    if (Test-Path -LiteralPath $saved) { Move-Item -LiteralPath $saved -Destination $real -Force }
    Uninstall $c.midiFadester.appId 'mf-orphan-cleanup' | Out-Null
    Uninstall-Suite 'suite-orphan-cleanup' | Out-Null
  }
}

function Test-SuiteUninstallLegacy {
  Write-Host 'suite-uninstall-legacy: without an ownership record (an older Suite Setup), nothing but the suite is removed'
  $r = Run-Setup $Setup @('/COMPONENTS="obs\mf"') 'suite-legacy-install'
  Check ($r.Code -eq 0) "setup succeeds (exit $($r.Code))"
  Remove-Item -LiteralPath $ownerKey -Recurse -Force -ErrorAction SilentlyContinue
  try {
    $u = Uninstall-Suite 'suite-legacy'
    Check ($u -and $u.Code -eq 0) "the suite's uninstaller succeeds (exit $($u.Code))"
    Check ($u.Log -cmatch 'UNINSTALL-PLAN: Midi Fadester installed yes, owner unknown, remove no') 'a part with no record is unknown and kept'
    Check (Installed $c.midiFadester.appId) 'Midi Fadester is kept'
    Check (-not (Installed $m.suiteAppId)) 'the suite''s entry is gone'
  } finally {
    Uninstall $c.midiFadester.appId 'mf-legacy-cleanup' | Out-Null
    Uninstall-Suite 'suite-legacy-cleanup' | Out-Null
  }
}

function Test-OpenDeckSilentDefault {
  Write-Host 'opendeck-silent-default: a silent run that names no components, other type or tasks adds the OpenDeck copy when the program is found;'
  Write-Host '  /TYPE=full is the same default, /TYPE=custom is a choice'
  $hadDeck = Test-Path -LiteralPath $openDeckRoot
  # The Store edition keeps these runs from installing a second Companion; the OBS plugins install as in "full".
  $null = New-Item -Path $storeKey -Force
  $null = New-Item -Path $openDeckKey -Force
  Set-ItemProperty -LiteralPath $openDeckKey -Name DisplayName -Value 'OpenDeck'
  $added = 'OPENDECK: a silent run that names no components, other type or tasks adds'
  try {
    foreach ($case in @(@{ Name = 'opendeck-silent-default'; Args = @() }, @{ Name = 'opendeck-type-full'; Args = @('/TYPE=full') })) {
      try {
        $r = Run-Setup $Setup $case.Args $case.Name
        Check ($r.Code -eq 0) "$($case.Name): setup succeeds (exit $($r.Code))"
        Check ($r.Log -cmatch $added) "$($case.Name): the log says why the copy is added"
        Check (Test-Path -LiteralPath (Join-Path $openDeckCopy 'manifest.json')) "$($case.Name): the copy is in OpenDeck"
        Check ($r.Log -cmatch 'OWNER: OpenDeck copy new') "$($case.Name): the copy is recorded as the suite's"
        $u = Uninstall-Suite "$($case.Name)-uninstall"
        Check ($u -and $u.Code -eq 0) "$($case.Name): the suite's uninstaller succeeds (exit $($u.Code))"
        Check (-not (Test-Path -LiteralPath $openDeckCopy)) "$($case.Name): the suite's uninstaller removed the copy"
      } finally { Remove-Everything "$($case.Name)-cleanup" }
    }
    # Any other type is a choice like /COMPONENTS=: no OpenDeck copy unless /TASKS names it. (What /TYPE=custom
    # installs is Inno Setup's business: here the custom type lists every part, so the OBS plugins install.)
    try {
      $r = Run-Setup $Setup @('/TYPE=custom') 'opendeck-type-custom'
      Check ($r.Code -eq 0) "setup with /TYPE=custom succeeds (exit $($r.Code))"
      Check ($r.Log -cnotmatch 'OPENDECK: a silent run that names') '/TYPE=custom counts as a choice'
      Check (-not (Test-Path -LiteralPath $openDeckCopy)) '/TYPE=custom adds no OpenDeck copy'
    } finally { Remove-Everything 'opendeck-type-custom-cleanup' }
  } finally {
    Remove-Item -LiteralPath $openDeckKey -Force -ErrorAction SilentlyContinue
    Remove-Item -Path $storeKey -Force -ErrorAction SilentlyContinue
    if ($hadDeck) { Remove-Item -LiteralPath $openDeckCopy -Recurse -Force -ErrorAction SilentlyContinue } else { Remove-Item -LiteralPath $openDeckRoot -Recurse -Force -ErrorAction SilentlyContinue }
  }
}

function Test-SuiteUninstallCompanionFailure {
  Write-Host 'suite-uninstall-companion-failure: the Companion goes first; when it cannot be removed, nothing else is'
  $hadDeck = Test-Path -LiteralPath $openDeckRoot
  try {
    $r = Run-Setup $Setup @('/COMPONENTS="obs\mf,companion,streamdeck"', '/TASKS="opendeck"') 'companion-failure-install'
    Check ($r.Code -eq 0) "setup succeeds (exit $($r.Code))"
    Check ($r.Log -cmatch 'OWNER: Fadester Companion new') 'Fadester Companion is recorded as the suite''s (precondition)'
    if (-not (Installed $c.companion.appId)) { Check $false 'Fadester Companion must be installed for this test'; return }
    $real = Uninstaller-Path $c.companion.appId
    $saved = "$real.suitetest"
    Copy-Item -LiteralPath $real -Destination $saved -Force
    Copy-Item -LiteralPath (Join-Path $env:WINDIR 'System32\where.exe') -Destination $real -Force
    try {
      $u = Uninstall-Suite 'companion-failure'
      Check ($u -and $u.Code -ne 0) "the suite's uninstaller reports the failure (exit $($u.Code))"
      Check ($u.Log -cmatch 'UNINSTALL-FAILED: Fadester Companion') 'its log names the Companion'
      Check (Installed $c.midiFadester.appId) 'Midi Fadester is not removed when the Companion fails first'
      Check (Installed $m.suiteAppId) 'the suite''s entry stays'
      Check (Test-Path -LiteralPath $ownerKey) 'the ownership record stays'
      Check (Test-Path -LiteralPath (Join-Path $openDeckCopy 'manifest.json')) 'the OpenDeck copy stays'
    } finally {
      Copy-Item -LiteralPath $saved -Destination $real -Force
      Remove-Item -LiteralPath $saved -Force -ErrorAction SilentlyContinue
    }
    $u = Uninstall-Suite 'companion-failure-retry'
    Check ($u -and $u.Code -eq 0) "a second try succeeds (exit $($u.Code))"
    Check (-not (Installed $c.companion.appId)) 'Fadester Companion removed on the second try'
    Check (-not (Installed $c.midiFadester.appId)) 'Midi Fadester removed on the second try'
  } finally {
    Remove-Everything 'companion-failure-cleanup'
    if ($hadDeck) { Remove-Item -LiteralPath $openDeckCopy -Recurse -Force -ErrorAction SilentlyContinue } else { Remove-Item -LiteralPath $openDeckRoot -Recurse -Force -ErrorAction SilentlyContinue }
  }
}

function Test-SilentDefaultAllParts {
  Write-Host 'silent-default-all-parts: a silent run with no switches installs every part, whatever an earlier run chose'
  # The Store edition keeps the Companion out of both runs; the OBS plugins show whether "every part" held.
  $null = New-Item -Path $storeKey -Force
  try {
    $r = Run-Setup $Setup @('/COMPONENTS="streamdeck"') 'silent-default-first'
    Check ($r.Code -eq 0) "a first run with only Fadester for OBS succeeds (exit $($r.Code))"
    Check (-not (Installed $c.midiFadester.appId)) 'the first run installed no OBS plugin (precondition)'
    $r = Run-Setup $Setup @() 'silent-default-second'
    Check ($r.Code -eq 0) "a second, silent run with no switches succeeds (exit $($r.Code))"
    Check ($r.Log -cmatch 'INSTALLED: Midi Fadester') 'it installs Midi Fadester although the first run left it out'
    Check ($r.Log -cmatch 'INSTALLED: Playlister') 'it installs Playlister although the first run left it out'
  } finally {
    Remove-Item -Path $storeKey -Force -ErrorAction SilentlyContinue
    Remove-Everything 'silent-default-all-parts-cleanup'
  }
}

# Needs the Companion's own uninstaller to close a running app by itself.
function Test-SuiteUninstallCompanionRunning {
  Write-Host 'uninstall-companion-running: the suite removes Fadester Companion while its app and engine run'
  Write-Host '  (and setup''s shortcut folder, Program Files\Fadester Hand-off: never written or emptied through a junction,'
  Write-Host '  only shortcuts at least 10 minutes old deleted)'
  # The 64-bit Program Files folder, as setup's {commonpf64}, whatever this PowerShell's own bitness.
  $programFiles = if ($env:ProgramW6432) { $env:ProgramW6432 } else { $env:ProgramFiles }
  $handOff = Join-Path $programFiles 'Fadester Hand-off'
  $victim = Join-Path $work ('hand-off-victim-' + [Guid]::NewGuid().ToString('N'))
  $tempHandOff = Join-Path $env:TEMP ('Fadester Suite hand-off ' + [Guid]::NewGuid().ToString('N'))
  try {
    # A junction planted where setup keeps its shortcuts, to a folder of the test's own: setup must neither delete nor
    # make anything through it, and says so in its log.
    $null = New-Item -ItemType Directory -Force -Path $victim
    Set-Content -LiteralPath (Join-Path $victim 'victim.lnk') -Value 'x'
    (Get-Item -LiteralPath (Join-Path $victim 'victim.lnk')).LastWriteTime = (Get-Date).AddHours(-1)
    if (Test-Path -LiteralPath $handOff) { cmd /c rmdir /s /q "$handOff" | Out-Null }
    $null = New-Item -ItemType Junction -Path $handOff -Target $victim
    try {
      $r = Run-Setup $Setup @('/COMPONENTS="companion"') 'companion-running-install'
    } finally { cmd /c rmdir "$handOff" | Out-Null }
    Check ($r.Code -eq 0) "setup succeeds (exit $($r.Code))"
    Check ($r.Log -cmatch 'DESKTOP: earlier shortcuts left in [^\r\n]*Fadester Hand-off: it is not a plain folder directly in Program Files') 'a junction at the shortcut folder: setup leaves it and says so'
    Check ((Test-Path -LiteralPath (Join-Path $victim 'victim.lnk')) -and @(Get-ChildItem -LiteralPath $victim).Count -eq 1) 'nothing was deleted or made through the junction'
    $exe = Join-Path $companionDir 'Fadester Companion.exe'
    if (-not (Test-Path -LiteralPath $exe)) { Check $false 'Fadester Companion must be installed for this test'; return }
    $app = Start-Process -FilePath $exe -PassThru
    Start-Sleep -Seconds 8
    # The precondition: the app is really running when the suite's uninstaller starts.
    Check (-not $app.HasExited) 'Fadester Companion is running before the uninstall (precondition)'
    # Setup's shortcut folder: an hour-old shortcut goes with the uninstall; one made a moment ago (another setup's,
    # Explorer may not have read it yet) stays, and so does the folder then. %TEMP% (older builds) is never touched.
    $null = New-Item -ItemType Directory -Force -Path $handOff
    Set-Content -LiteralPath (Join-Path $handOff 'earlier.lnk') -Value 'x'
    (Get-Item -LiteralPath (Join-Path $handOff 'earlier.lnk')).LastWriteTime = (Get-Date).AddHours(-1)
    Set-Content -LiteralPath (Join-Path $handOff 'fresh.lnk') -Value 'x'
    $null = New-Item -ItemType Directory -Force -Path $tempHandOff
    Set-Content -LiteralPath (Join-Path $tempHandOff 'earlier.lnk') -Value 'x'
    $u = Uninstall-Suite 'companion-running'
    # The Companion's own uninstaller (run first) or the suite's own cleans: either way, the same result.
    Check (-not (Test-Path -LiteralPath (Join-Path $handOff 'earlier.lnk'))) 'the uninstallers deleted the hour-old shortcut'
    Check (Test-Path -LiteralPath (Join-Path $handOff 'fresh.lnk')) 'a shortcut made in the last 10 minutes stays (Explorer may not have read it yet)'
    Check (Test-Path -LiteralPath (Join-Path $tempHandOff 'earlier.lnk')) 'nothing in %TEMP% was touched'
    Check ($u -and $u.Code -eq 0) "the suite's uninstaller succeeds while the Companion runs (exit $($u.Code))"
    Check ($u -and $u.Log -cmatch 'COMPANION-OPEN: Fadester Companion is running from') 'the suite saw the Companion running (the list says Remove closes it first)'
    Check (-not (Installed $c.companion.appId)) 'Fadester Companion''s entry is gone'
    Check (-not (Test-Path -LiteralPath $exe)) 'Fadester Companion''s files are gone'
    $left = Get-Process -ErrorAction SilentlyContinue | Where-Object { $_.Path -and $_.Path.StartsWith($companionDir, [StringComparison]::OrdinalIgnoreCase) }
    Check (-not $left) 'no process from its folder is left running'
  } finally {
    Get-Process -ErrorAction SilentlyContinue | Where-Object { $_.Path -and $_.Path.StartsWith($companionDir, [StringComparison]::OrdinalIgnoreCase) } | Stop-Process -Force -ErrorAction SilentlyContinue
    if (Installed $c.companion.appId) { Uninstall $c.companion.appId 'co-cleanup' | Out-Null }
    Uninstall-Suite 'companion-running-cleanup' | Out-Null
    # The test's own files, whatever happened: never through a junction (rmdir of a junction removes only the link).
    if (Test-Path -LiteralPath $handOff) {
      if ((Get-Item -LiteralPath $handOff -Force).Attributes -band [IO.FileAttributes]::ReparsePoint) { cmd /c rmdir "$handOff" | Out-Null }
      else { Remove-Item -LiteralPath $handOff -Recurse -Force -ErrorAction SilentlyContinue }
    }
    Remove-Item -LiteralPath $victim, $tempHandOff -Recurse -Force -ErrorAction SilentlyContinue
  }
}

function Test-CmdLineQuoting {
  Write-Host 'cmdline-quoting: a switch quoted as a whole ("/TYPE=full", "/COMPONENTS=...", "/LOADINF=C:\My Folder\...")'
  Write-Host '  is read as when only its value is quoted; the switches after it still count'
  $hadDeck = Test-Path -LiteralPath $openDeckRoot
  $null = New-Item -Path $storeKey -Force
  $null = New-Item -Path $openDeckKey -Force
  Set-ItemProperty -LiteralPath $openDeckKey -Name DisplayName -Value 'OpenDeck'
  try {
    # "/TYPE=full" first, the runner's own switches after it: the same default as no switch, so the OpenDeck copy.
    try {
      # through Run-Setup, so this silent run gets the same log check (it opened no browser) as every other
      $r = Run-Setup $Setup @() 'quoted-type-full' -Leading @('"/TYPE=full"')
      $text = $r.Log
      Check ($r.Code -eq 0) "setup with ""/TYPE=full"" first succeeds (exit $($r.Code))"
      Check ($text -cmatch 'OPENDECK: a silent run that names no components, other type or tasks adds') '"/TYPE=full" is the default, as /TYPE=full is'
      Check (Test-Path -LiteralPath (Join-Path $openDeckCopy 'manifest.json')) '"/TYPE=full": the copy is in OpenDeck'
    } finally { Remove-Everything 'quoted-type-full-cleanup' }
    # "/COMPONENTS=..." quoted as a whole: the old extension name is still recognised in it.
    try {
      $r = Run-Setup $Setup @('"/COMPONENTS=vjsterext,streamdeck"') 'quoted-components'
      Check ($r.Code -eq 0) "setup with ""/COMPONENTS=vjsterext,streamdeck"" succeeds (exit $($r.Code))"
      Check ($r.Log -cmatch 'VJSTER-EXT-IGNORED:') 'the whole quoted /COMPONENTS is read'
    } finally { Remove-Everything 'quoted-components-cleanup' }
    # A /LOADINF file in a folder with a space, the value quoted and the whole switch quoted: both read the whole path.
    $infDir = Join-Path $work 'inf folder'
    $null = New-Item -ItemType Directory -Force -Path $infDir
    $inf = Join-Path $infDir 'setup.inf'
    Set-Content -LiteralPath $inf -Encoding ascii -Value "[Setup]`r`nComponents=streamdeck`r`nTasks=opendeck"
    foreach ($case in @(@{ Name = 'loadinf-value-quoted'; Arg = "/LOADINF=`"$inf`"" }, @{ Name = 'loadinf-switch-quoted'; Arg = "`"/LOADINF=$inf`"" })) {
      try {
        $r = Run-Setup $Setup @($case.Arg) $case.Name
        Check ($r.Code -eq 0) "$($case.Name): setup succeeds (exit $($r.Code))"
        Check ($r.Log.Contains("LOADINF: $inf; names the opendeck task: yes.")) "$($case.Name): the whole path is read and the file names the opendeck task"
      } finally { Remove-Everything "$($case.Name)-cleanup" }
    }
  } finally {
    Remove-Item -LiteralPath $openDeckKey -Force -ErrorAction SilentlyContinue
    Remove-Item -Path $storeKey -Force -ErrorAction SilentlyContinue
    if ($hadDeck) { Remove-Item -LiteralPath $openDeckCopy -Recurse -Force -ErrorAction SilentlyContinue } else { Remove-Item -LiteralPath $openDeckRoot -Recurse -Force -ErrorAction SilentlyContinue }
  }
}

# An entry an older Suite Setup wrote, as it wrote it: Chrome's entry under Wow6432Node with the store's update_url, and
# the ownership record's ChromeEntry line (with the parent keys it created). Setup itself never writes one any more.
function New-OldChromeEntry([string]$made = '') {
  $null = New-Item -Path $chromeExtKey -Force
  Set-ItemProperty -LiteralPath $chromeExtKey -Name update_url -Value $chromeUpdateUrl
  # Never New-Item -Force on the record: that would empty a record setup wrote.
  if (-not (Test-Path -LiteralPath $ownerKey)) { $null = New-Item -Path $ownerKey -Force }
  Set-ItemProperty -LiteralPath $ownerKey -Name ChromeEntry -Value 'yes'
  Set-ItemProperty -LiteralPath $ownerKey -Name ChromeMadeKeys -Value $made
}

function Test-ChromeEntry {
  Write-Host 'chrome-entry: setup never writes Chrome''s entry for VJster (OD-A), whatever the switches, and never deletes one an'
  Write-Host '  older setup wrote; the uninstaller removes only that old entry, only when asked, and keeps every other one'
  $chrome = Join-Path $env:ProgramFiles 'Google\Chrome\Application\chrome.exe'
  $chrome86 = Join-Path ${env:ProgramFiles(x86)} 'Google\Chrome\Application\chrome.exe'
  $fakeChrome = $false
  # /REMOVEVJSTERCHROME is honoured only by the test-only build on CI (a release ignores it: Test-ChromeQuietIgnored).
  $Setup = if (Left-TestSetup) { Left-TestSetup } else { $Setup }
  try {
    # Chrome is on the runner image; if it is not, a stand-in program where Chrome installs itself, so that "Chrome is
    # not installed" is never why nothing was written.
    if (-not (Test-Path -LiteralPath $chrome) -and -not (Test-Path -LiteralPath $chrome86)) {
      $null = New-Item -ItemType Directory -Force -Path (Split-Path -Parent $chrome)
      Copy-Item -LiteralPath (Join-Path $env:WINDIR 'System32\ping.exe') -Destination $chrome
      $fakeChrome = $true
    }
    Remove-Item -LiteralPath $chromeExtKey -Recurse -Force -ErrorAction SilentlyContinue

    # 1. No entry before: a silent run writes none, with the default tasks, with the vjsterchrome task named, or without it.
    foreach ($case in @(
        @{ Name = 'default'; Args = @('/COMPONENTS="streamdeck"') },
        @{ Name = 'task-named'; Args = @('/COMPONENTS="streamdeck"', '/MERGETASKS="vjsterchrome"') },
        @{ Name = 'task-off'; Args = @('/COMPONENTS="streamdeck"', '/MERGETASKS="!vjsterchrome"') })) {
      $r = Run-Setup $Setup $case.Args "chrome-entry-$($case.Name)"
      Check ($r.Code -eq 0) "$($case.Name): setup succeeds (exit $($r.Code))"
      Check ($r.Log -cmatch 'CHROME-ENTRY: nothing written \(setup never writes Chrome''s external-extension entry\)\.') "$($case.Name): the log says nothing is written for Chrome"
      Check (-not (Test-Path -LiteralPath $chromeExtKey)) 'no entry is ever written in a silent run'
      Check ((Get-ItemProperty -LiteralPath $ownerKey -ErrorAction SilentlyContinue).ChromeEntry -ne 'yes') "$($case.Name): the ownership record has no Chrome line"
    }
    # The quiet uninstall without an old entry: nothing of Chrome's is touched, and the closing note's line is chosen.
    $u = Uninstall-Suite 'chrome-entry-none-uninstall' -KeepChromeEntry
    Check ($u -and $u.Code -eq 0) "the uninstall without an old entry succeeds (exit $($u.Code))"
    Check ($u.Log -cmatch 'UNINSTALL-PLAN: Chrome entry for VJster this setup''s no, remove no') 'without an old entry the uninstaller offers and removes nothing for Chrome'
    Check ($u.Log -cmatch 'UNINSTALL: no Chrome entry from an earlier Suite Setup; nothing of Chrome''s is touched') 'without an old entry the closing note says VJster stays in Chrome'
    Check (-not (Test-Path -LiteralPath $chromeExtKey)) 'the uninstaller writes no entry either'

    # 2. An entry an older Suite Setup wrote (the owner's PC): install keeps it and its record line, whatever runs.
    $r = Run-Setup $Setup @('/COMPONENTS="streamdeck"') 'chrome-entry-old-base'
    Check ($r.Code -eq 0) "setup succeeds before the old entry is put in (exit $($r.Code))"
    New-OldChromeEntry
    $r = Run-Setup $Setup @('/COMPONENTS="streamdeck"') 'chrome-entry-old-kept'
    Check ($r.Code -eq 0) "setup succeeds over an old entry (exit $($r.Code))"
    Check ($r.Log -cmatch 'CHROME-ENTRY: the entry an earlier Suite Setup wrote is still there; kept as it is') 'the log says the old entry is kept'
    Check ((Test-Path -LiteralPath $chromeExtKey) -and ((Get-ItemProperty -LiteralPath $chromeExtKey).update_url -eq $chromeUpdateUrl)) 'an existing entry is not deleted on install'
    Check ((Get-ItemProperty -LiteralPath $ownerKey -ErrorAction SilentlyContinue).ChromeEntry -eq 'yes') 'the record keeps its line for the old entry'
    $r = Run-Setup $Setup @('/COMPONENTS="streamdeck"', '/MERGETASKS="!vjsterchrome"') 'chrome-entry-old-task-off'
    Check (Test-Path -LiteralPath $chromeExtKey) 'the old entry stays when the vjsterchrome task is off too'
    # A quiet uninstall keeps it, even with no VJster found in Chrome (a --user-data-dir profile is unseen).
    $u = Uninstall-Suite 'chrome-entry-old-quiet' -KeepChromeEntry
    Check ($u -and $u.Code -eq 0) "a quiet uninstall succeeds (exit $($u.Code))"
    Check ($u.Log -cmatch 'UNINSTALL-PLAN: a quiet uninstall keeps Chrome''s entry for VJster \(it never removes browser data') 'the log says a quiet uninstall keeps the entry'
    Check ($u.Log -cmatch 'UNINSTALL-PLAN: Chrome entry for VJster this setup''s yes, remove no, VJster in Chrome no') 'not removed although no VJster was found'
    Check (Test-Path -LiteralPath $chromeExtKey) 'the entry stays at a quiet uninstall even when no VJster was found'
    Check ((Get-ItemProperty -LiteralPath $ownerKey -ErrorAction SilentlyContinue).ChromeEntry -eq 'yes') 'the record keeps its line for the kept entry'
    # A later setup still knows it; the uninstaller removes it when asked (the window's tick; on CI /REMOVEVJSTERCHROME,
    # which only the test-only build honours), with the parent key the old setup created when it is empty.
    $extParent = Split-Path -Parent $chromeExtKey
    $r = Run-Setup $Setup @('/COMPONENTS="streamdeck"') 'chrome-entry-old-again'
    Check ($r.Log -cmatch 'CHROME-ENTRY: the entry an earlier Suite Setup wrote is still there; kept as it is') 'a later setup still knows the old entry a quiet uninstall kept'
    $parentItem = Get-Item -LiteralPath $extParent
    $parentWasEmpty = ($parentItem.SubKeyCount -eq 1) -and ($parentItem.ValueCount -eq 0)
    if ($parentWasEmpty) { Set-ItemProperty -LiteralPath $ownerKey -Name ChromeMadeKeys -Value 'extensions,' }
    $u = Uninstall-Suite 'chrome-entry-old-removed' @('/REMOVEVJSTERCHROME')
    Check ($u -and $u.Code -eq 0) "the uninstall with /REMOVEVJSTERCHROME succeeds (exit $($u.Code))"
    Check ($u.Log -cmatch 'UNINSTALLED: Chrome''s entry for VJster') 'its log says the old entry was removed'
    Check (-not (Test-Path -LiteralPath $chromeExtKey)) 'the uninstaller removes the old entry, when asked'
    if ($parentWasEmpty) { Check (-not (Test-Path -LiteralPath $extParent)) 'the Extensions key the old setup created goes with it, being empty' }
    Check (-not (Test-Path -LiteralPath $ownerKey)) 'the record is gone with it'

    # 3. The record says yes, but the entry is gone: setup drops the stale line and writes nothing.
    $r = Run-Setup $Setup @('/COMPONENTS="streamdeck"') 'chrome-entry-stale-base'
    # A run that installs nothing writes no record (the uninstall above removed it): the record is made here if needed.
    if (-not (Test-Path -LiteralPath $ownerKey)) { $null = New-Item -Path $ownerKey -Force }
    Set-ItemProperty -LiteralPath $ownerKey -Name ChromeEntry -Value 'yes'
    $r = Run-Setup $Setup @('/COMPONENTS="streamdeck"') 'chrome-entry-stale'
    Check ($r.Log -cmatch 'CHROME-ENTRY: the entry an earlier Suite Setup recorded is gone or was changed; record line cleared\.') 'a stale record line is cleared'
    Check ((Get-ItemProperty -LiteralPath $ownerKey -ErrorAction SilentlyContinue).ChromeEntry -ne 'yes') 'the stale line is gone from the record'
    Check (-not (Test-Path -LiteralPath $chromeExtKey)) 'no entry is written for a stale record line'
    Uninstall-Suite 'chrome-entry-stale-cleanup' | Out-Null

    # 4. An entry that is not setup's (another program wrote it): setup leaves it, and the uninstaller never removes it.
    $null = New-Item -Path $chromeExtKey -Force
    Set-ItemProperty -LiteralPath $chromeExtKey -Name update_url -Value $chromeUpdateUrl
    $r = Run-Setup $Setup @('/COMPONENTS="streamdeck"') 'chrome-entry-not-ours'
    Check ($r.Log -cmatch 'CHROME-ENTRY: an entry for VJster is there already and is not this setup''s; left as it is\.') 'an entry that is there already is not taken over'
    Check ((Get-ItemProperty -LiteralPath $ownerKey -ErrorAction SilentlyContinue).ChromeEntry -ne 'yes') 'it is not recorded as setup''s'
    Check (Test-Path -LiteralPath $chromeExtKey) 'an entry that is not setup''s is not deleted on install'
    $u = Uninstall-Suite 'chrome-entry-not-ours-uninstall' @('/REMOVEVJSTERCHROME')
    Check ($u -and $u.Code -eq 0) "the uninstall succeeds (exit $($u.Code))"
    Check (Test-Path -LiteralPath $chromeExtKey) 'an entry setup did not write is kept by the uninstaller'
  } finally {
    if ($fakeChrome) { Remove-Item -LiteralPath $chrome -Force -ErrorAction SilentlyContinue }
    Remove-Item -LiteralPath $chromeExtKey -Recurse -Force -ErrorAction SilentlyContinue
    $extParent = Split-Path -Parent $chromeExtKey
    if ((Test-Path -LiteralPath $extParent) -and ((Get-Item -LiteralPath $extParent).SubKeyCount -eq 0) -and ((Get-Item -LiteralPath $extParent).ValueCount -eq 0)) {
      Remove-Item -LiteralPath $extParent -Force -ErrorAction SilentlyContinue
    }
    Remove-Everything 'chrome-entry-cleanup'
  }
}

function Test-SdPending {
  Write-Host 'sd-pending: while Stream Deck is still removing an older copy (its .uninstall folder), setup installs, does not hand'
  Write-Host '  Stream Deck this copy, says why with Help, never deletes the folder, and goes on as always once it is gone'
  $elgato = Join-Path $env:APPDATA 'Elgato'
  $plugins = Join-Path $elgato 'StreamDeck\Plugins'
  # The topmost folder that is not there yet: everything from it down is made by this test, and removed by it.
  $made = @($elgato, (Join-Path $elgato 'StreamDeck'), $plugins) | Where-Object { -not (Test-Path -LiteralPath $_) } | Select-Object -First 1
  $pending = Join-Path $plugins 'io.github.jbrick2070.fadester-for-obs.sdPlugin.uninstall'
  $pendingOld = Join-Path $plugins 'com.jbrick2070.fadester-for-obs.sdPlugin.uninstall'
  $said = 'Summary \[FIN-SD-PENDING\] \(with Help: setup\.html#finish-removal\): Fadester for OBS wasn''t added: Stream Deck hasn''t finished removing an older copy\.'
  try {
    $null = New-Item -ItemType Directory -Force -Path $pending
    Set-Content -LiteralPath (Join-Path $pending 'manifest.json') -Value '{ "Version": "1.5.0.0" }' -Encoding ascii
    $r = Run-Setup $Setup @('/COMPONENTS="streamdeck"', '/MERGETASKS="!vjsterchrome"') 'sd-pending'
    Check ($r.Code -eq 0) "setup succeeds; a scripted run is not stopped (exit $($r.Code))"
    Check ($r.Log -cmatch 'SD-PENDING: not handed off: Stream Deck is still removing an older copy') 'the log says Stream Deck is not handed this copy'
    Check ((Count $r.Log $said) -eq 1) 'the last page says Fadester for OBS was not added, with Help'
    Check ($r.Log -cnotmatch [regex]::Escape('Fadester for OBS is ready at ')) 'it is not handed off'
    Check (Test-Path -LiteralPath (Join-Path $pending 'manifest.json')) 'Stream Deck''s folder is never deleted'
    # Both names at once: both are reported.
    $null = New-Item -ItemType Directory -Force -Path $pendingOld
    $r = Run-Setup $Setup @('/COMPONENTS="streamdeck"', '/MERGETASKS="!vjsterchrome"') 'sd-pending-both'
    Check ($r.Log -match ([regex]::Escape($pending) + '; ' + [regex]::Escape($pendingOld))) 'with both names there, both are reported'
    Check ((Test-Path -LiteralPath $pending) -and (Test-Path -LiteralPath $pendingOld)) 'neither folder is deleted'
    # The older ID's folder alone counts the same.
    Remove-Item -LiteralPath $pending -Recurse -Force
    $r = Run-Setup $Setup @('/COMPONENTS="streamdeck"', '/MERGETASKS="!vjsterchrome"') 'sd-pending-old-id'
    Check ((Count $r.Log $said) -eq 1) 'the pre-0.10 ID''s .uninstall folder counts the same'
    Check (Test-Path -LiteralPath $pendingOld) 'that folder is never deleted either'
    # Once Stream Deck has removed it: as always.
    Remove-Item -LiteralPath $pendingOld -Recurse -Force
    $r = Run-Setup $Setup @('/COMPONENTS="streamdeck"', '/MERGETASKS="!vjsterchrome"') 'sd-pending-gone'
    Check ($r.Code -eq 0) "setup succeeds once it is gone (exit $($r.Code))"
    Check ($r.Log -cnotmatch 'SD-PENDING:') 'nothing is said once Stream Deck has removed it'
    Check ($r.Log -cmatch [regex]::Escape('Fadester for OBS is ready at ')) 'Fadester for OBS is handled as always'
  } finally {
    Remove-Item -LiteralPath $pending, $pendingOld -Recurse -Force -ErrorAction SilentlyContinue
    if ($made) { Remove-Item -LiteralPath $made -Recurse -Force -ErrorAction SilentlyContinue }
    Uninstall-Suite 'sd-pending-cleanup' | Out-Null
  }
}

# ---------- leftovers setup may move aside (help everywhere and tidy, design v2, B1-B7) ----------
# The moves run only with a person at the screen. CI cannot click, so they are tested with the test-only build
# (LEFT_SILENT_TEST, named TEST-ONLY, refuses to run unless CI=true): its silent run replaces what a run with a person
# at the screen replaces (there is no tick box for it: hand test 2026-11-30, F5), it takes the person's SID from
# /LEFTTESTSID (a runner has no desktop of its own), and it moves into the
# test's own folder (/LEFTTESTROOT), so a test never touches real backups under %LOCALAPPDATA%\Fadester Suite.
function Left-TestSetup {
  if ($TestSetup) { return $TestSetup }
  if ((Split-Path -Leaf $Setup) -match 'TEST-ONLY') { return $Setup }
  return $null
}
function Left-Sid { return [System.Security.Principal.WindowsIdentity]::GetCurrent().User.Value }
function Folder-Hash([string]$dir) {
  if (-not (Test-Path -LiteralPath $dir)) { return '' }
  $parts = Get-ChildItem -LiteralPath $dir -Recurse -File | Sort-Object FullName | ForEach-Object { $_.FullName.Substring($dir.Length) + ':' + (Get-FileHash -LiteralPath $_.FullName -Algorithm SHA256).Hash }
  return ($parts -join '|')
}
# One app's fixture: this setup's Fadester for OBS (a manifest), the leftover folders asked for, and a profiles folder
# whose files name the given IDs (Stream Deck: ProfilesV3; OpenDeck: profiles).
function New-LeftFixture([string]$app, [string[]]$leftovers, [string[]]$refs = @(), [switch]$NoProfiles, [switch]$NoOwn) {
  $base = if ($app -eq 'sd') { Join-Path $env:APPDATA 'Elgato\StreamDeck' } else { Join-Path $env:APPDATA 'opendeck' }
  $plugins = Join-Path $base $(if ($app -eq 'sd') { 'Plugins' } else { 'plugins' })
  if (-not $NoOwn) {
    $own = Join-Path $plugins 'io.github.jbrick2070.fadester-for-obs.sdPlugin'
    $null = New-Item -ItemType Directory -Force -Path $own
    Set-Content -LiteralPath (Join-Path $own 'manifest.json') -Value '{ "Version": "1.6.0.0" }' -Encoding ascii
  }
  foreach ($l in $leftovers) {
    $dir = Join-Path $plugins $l
    $null = New-Item -ItemType Directory -Force -Path $dir
    Set-Content -LiteralPath (Join-Path $dir 'manifest.json') -Value '{ "Version": "0.9.0.0" }' -Encoding ascii
    Set-Content -LiteralPath (Join-Path $dir 'plugin.js') -Value '// fixture' -Encoding ascii
  }
  if (-not $NoProfiles) {
    $profiles = if ($app -eq 'sd') { Join-Path $base 'ProfilesV3\FIXTURE.sdProfile' } else { Join-Path $base 'profiles' }
    $null = New-Item -ItemType Directory -Force -Path $profiles
    $actions = @($refs | ForEach-Object { "{ ""UUID"": ""$_"" }" }) -join ', '
    Set-Content -LiteralPath (Join-Path $profiles 'manifest.json') -Value "{ ""Actions"": [ $actions ] }" -Encoding ascii
  }
  return $plugins
}
function Remove-LeftFixtures {
  foreach ($dir in (Join-Path $env:APPDATA 'Elgato'), (Join-Path $env:APPDATA 'opendeck'), (Join-Path $suiteDir 'vjster-extension')) {
    # A junction is removed as a link, never followed into its target.
    if (Test-Path -LiteralPath $dir) { & cmd.exe /c rmdir /s /q "$dir" 2>&1 | Out-Null }
  }
}
# The tests' own folder for moved leftovers and for link targets: inside the runner's own LocalAppData, as the moves
# require (the backup must be the signed-in person's, on the same drive: RUNNER_TEMP is on another), and never the real
# %LOCALAPPDATA%\Fadester Suite\Moved aside (Codex review of design v2, 7). Removed whole by the test that made it.
function New-LeftTestRoot([string]$name) {
  $dir = Join-Path $env:LOCALAPPDATA ("FadesterSuiteTests-$name-" + [Guid]::NewGuid().ToString('N'))
  $null = New-Item -ItemType Directory -Force -Path $dir
  return $dir
}
function Run-Left([string]$name, [string[]]$more = @(), [string]$root) {
  $exe = Left-TestSetup
  $argv = @('/COMPONENTS="streamdeck"', '/MERGETASKS="!vjsterchrome"', "/LEFTTESTSID=$(Left-Sid)", "/LEFTTESTROOT=$root") + $more
  return Run-Setup $exe $argv $name
}

# The OpenDeck upgrade's fixture (upgrade-old-copies-design.md): this setup's Fadester for OBS with its real manifest
# (every action the upgrade moves keys to), the older copies asked for, one profile in OpenDeck's own format whose keys
# use the given action IDs, and the older Fadester for OBS's plugin-wide settings.
function New-OpenDeckUpgradeFixture([string[]]$leftovers, [string[]]$uses, [switch]$Broken) {
  $base = Join-Path $env:APPDATA 'opendeck'
  $plugins = Join-Path $base 'plugins'
  $own = Join-Path $plugins 'io.github.jbrick2070.fadester-for-obs.sdPlugin'
  $null = New-Item -ItemType Directory -Force -Path $own
  Copy-Item -LiteralPath (Join-Path $PSScriptRoot '..\..\io.github.jbrick2070.fadester-for-obs.sdPlugin\manifest.json') -Destination (Join-Path $own 'manifest.json')
  foreach ($l in $leftovers) {
    $dir = Join-Path $plugins $l
    $null = New-Item -ItemType Directory -Force -Path $dir
    Set-Content -LiteralPath (Join-Path $dir 'manifest.json') -Value '{ "Version": "0.9.1.0" }' -Encoding ascii
    Set-Content -LiteralPath (Join-Path $dir 'plugin.js') -Value '// fixture' -Encoding ascii
  }
  $keys = @($uses | ForEach-Object {
    $plugin = if ($_ -like 'com.jbrick2070.vjster.*') { 'com.jbrick2070.vjster.sdPlugin' } else { 'com.jbrick2070.fadester-for-obs.sdPlugin' }
    [ordered]@{ action = [ordered]@{ name = 'Key'; uuid = $_; plugin = $plugin; property_inspector = "plugins/$plugin/ui/page.html" }
      context = 'sd-FIXTURE.Default.Keypad.0.0'; states = @([ordered]@{ text = 'Mix'; show = $true }); current_state = 0
      settings = [ordered]@{ levelDb = -3.5 }; children = $null }
  })
  $profiles = Join-Path $base 'profiles\sd-FIXTURE'
  $null = New-Item -ItemType Directory -Force -Path $profiles
  $json = [ordered]@{ keys = @($keys) + @($null); sliders = @() } | ConvertTo-Json -Depth 12
  [IO.File]::WriteAllText((Join-Path $profiles 'Default.json'), $json, (New-Object System.Text.UTF8Encoding($false)))
  if ($Broken) { Set-Content -LiteralPath (Join-Path $profiles 'Broken.json') -Value '{ "keys": [' -Encoding ascii }
  $settings = Join-Path $base 'settings'
  $null = New-Item -ItemType Directory -Force -Path $settings
  Set-Content -LiteralPath (Join-Path $settings 'com.jbrick2070.fadester-for-obs.sdPlugin.json') -Value '{ "host": "10.0.0.5", "port": 4460 }' -Encoding ascii
  return $plugins
}

function Test-LeftAll {
  Write-Host 'left-all: every leftover at once (test-only build): the Stream Deck VJster plugin nothing uses moves aside; the'
  Write-Host '  OpenDeck upgrade backs up the layouts, moves every key over to the current plugin, carries the settings over and moves'
  Write-Host '  both older copies aside; Stream Deck''s layouts are never written, the live plugins never move, a second run does nothing'
  if (-not (Left-TestSetup)) { Check $false 'left-all needs the test-only build (-TestSetup)'; return }
  $root = New-LeftTestRoot 'all'
  try {
    Remove-LeftFixtures
    $sd = New-LeftFixture 'sd' @('com.jbrick2070.vjster.sdPlugin')
    $od = New-OpenDeckUpgradeFixture @('com.jbrick2070.vjster.sdPlugin', 'com.jbrick2070.fadester-for-obs.sdPlugin') @('com.jbrick2070.fadester-for-obs.scene-transition', 'com.jbrick2070.fadester-for-obs.fader', 'com.jbrick2070.fadester-for-obs.fader', 'com.jbrick2070.vjster.speed')
    $null = New-Item -ItemType Directory -Force -Path (Join-Path $suiteDir 'vjster-extension')
    $sdProfiles = Folder-Hash (Join-Path $env:APPDATA 'Elgato\StreamDeck\ProfilesV3')
    $odProfiles = Folder-Hash (Join-Path $env:APPDATA 'opendeck\profiles')
    $r = Run-Left 'left-all' @('/LEFTTESTSTAMP=fixed') -root $root
    Check ($r.Code -eq 0) "setup succeeds (exit $($r.Code))"
    # Listed before the moves, and again after them from disk: then nothing is left (agy review 1, 4).
    Check ((Count $r.Log 'LEFTOVERS: LEFT-VJSTER-SD LEFT-VJSTER-OD LEFT-OLDID-OD') -ge 1) 'LEFTOVERS lists every line before the moves'
    Check ($r.Log -cmatch 'LEFTOVERS: \r?\n') 'LEFTOVERS lists nothing after the moves'
    Check ($r.Log -cmatch 'PROGRESS: Replacing the separate VJster plugin in Stream Deck') 'the Stream Deck move is named on the installing page first'
    Check ($r.Log -cmatch 'PROGRESS: Replacing your older plugins in OpenDeck') 'the OpenDeck upgrade is named on the installing page first'
    Check ($r.Log -cmatch 'OD-UPGRADE: READY com\.jbrick2070\.fadester-for-obs 3') 'every key of the older Fadester for OBS moved over (3)'
    Check ($r.Log -cmatch 'OD-UPGRADE: READY com\.jbrick2070\.vjster 1') 'the VJster key moved over (1)'
    Check ($r.Log -cmatch 'LEFT-MOVED: LEFT-VJSTER-SD ') 'the old VJster plugin in Stream Deck is moved (nothing uses it)'
    Check ($r.Log -cmatch 'LEFT-MOVED: LEFT-VJSTER-OD ') 'the old VJster plugin in OpenDeck is moved once its keys moved over'
    Check ($r.Log -cmatch 'LEFT-MOVED: LEFT-OLDID-OD ') 'the older Fadester for OBS in OpenDeck is moved once its keys moved over'
    $profile = Get-Content -Raw -Encoding UTF8 -LiteralPath (Join-Path $env:APPDATA 'opendeck\profiles\sd-FIXTURE\Default.json')
    Check ($profile -notmatch 'com\.jbrick2070\.' -and $profile -match 'io\.github\.jbrick2070\.fadester-for-obs\.vjster-speed' -and $profile -match 'io\.github\.jbrick2070\.fadester-for-obs\.scene-transition') 'the OpenDeck keys use the current plugin, none the old IDs'
    Check ($profile -match '"levelDb":\s*-3\.5') 'each key keeps its settings'
    Check ($profile -match '"property_inspector":\s*"plugins/io\.github\.jbrick2070\.fadester-for-obs\.sdPlugin/ui/' -and $profile -notmatch '"property_inspector":\s*"[A-Za-z]:') 'each settings page stays in the relative plugins/... form OpenDeck saves'
    Check ((Folder-Hash (Join-Path $root 'fixed\OpenDeck\profiles')) -eq $odProfiles) 'the backup holds the layouts as they were, outside profiles'
    $settings = Get-Content -Raw -LiteralPath (Join-Path $env:APPDATA 'opendeck\settings\io.github.jbrick2070.fadester-for-obs.sdPlugin.json') -ErrorAction SilentlyContinue
    Check ($settings -match '10\.0\.0\.5') 'the plugin-wide settings (OBS host) are carried over'
    Check (-not (Test-Path -LiteralPath (Join-Path $sd 'com.jbrick2070.vjster.sdPlugin'))) 'the Stream Deck folder is gone from Plugins'
    Check (-not (Test-Path -LiteralPath (Join-Path $od 'com.jbrick2070.fadester-for-obs.sdPlugin')) -and -not (Test-Path -LiteralPath (Join-Path $od 'com.jbrick2070.vjster.sdPlugin'))) 'both older OpenDeck copies are gone from plugins'
    Check (Test-Path -LiteralPath (Join-Path $root 'fixed\StreamDeck\com.jbrick2070.vjster.sdPlugin\plugin.js')) 'the Stream Deck folder is whole under <time>\StreamDeck'
    Check ((Test-Path -LiteralPath (Join-Path $root 'fixed\OpenDeck\com.jbrick2070.vjster.sdPlugin\plugin.js')) -and (Test-Path -LiteralPath (Join-Path $root 'fixed\OpenDeck\com.jbrick2070.fadester-for-obs.sdPlugin\plugin.js'))) 'both OpenDeck folders are whole under <time>\OpenDeck'
    $lines = @(Get-Content -LiteralPath (Join-Path $root 'moved.txt') -ErrorAction SilentlyContinue)
    Check ($lines.Count -eq 4 -and ($lines -match 'LEFT-VJSTER-SD .*com\.jbrick2070\.vjster\.sdPlugin -> ').Count -eq 1 -and ($lines -match 'OD-UPGRADE ').Count -eq 1) 'moved.txt has one line per move and one for the layouts backup'
    Check ((Folder-Hash (Join-Path $env:APPDATA 'Elgato\StreamDeck\ProfilesV3')) -eq $sdProfiles) 'Stream Deck''s layouts are never written'
    Check ((Test-Path -LiteralPath (Join-Path $sd 'io.github.jbrick2070.fadester-for-obs.sdPlugin\manifest.json')) -and (Test-Path -LiteralPath (Join-Path $od 'io.github.jbrick2070.fadester-for-obs.sdPlugin\manifest.json'))) 'the live io.github plugin is never moved'
    Check ($r.Log -cmatch 'Summary \[MOVED-LEFT-VJSTER-SD\]: Replaced the separate VJster plugin in Stream Deck') 'the result says what was replaced in Stream Deck, in plain words'
    Check ($r.Log -cmatch 'Summary \[UPGRADED-OPENDECK\]: Replaced your older Fadester for OBS in OpenDeck with \d+\.\d+\.\d+\. Your keys') 'the result says the older Fadester for OBS was replaced, its version in three parts (the manifest says 1.6.0.0)'
    Check ($r.Log -cmatch 'Summary \[UPGRADED-VJSTER-OD\]: Replaced the separate VJster plugin in OpenDeck') 'the result says the VJster plugin was replaced in OpenDeck'
    Check ($r.Log -cnotmatch 'Summary \[[A-Z-]+\][^\r\n]*Moved aside') 'no result line names the backup folder (it is in the log and Help)'
    Check ($r.Log -cnotmatch 'Summary \[FIN-(OLDID-OD|VJSTER-OD|OD-UPGRADE)') 'no OpenDeck leftover sentence on the last page'
    Check ($r.Log -cmatch 'Summary \[FIN-OLD-EXT\] \(with Help: setup\.html#old-extension\)') 'the last page says the old extension stays, with Help'
    $again = Run-Left 'left-all-again' @('/LEFTTESTSTAMP=again') -root $root
    Check ($again.Code -eq 0 -and $again.Log -cnotmatch 'LEFT-MOVED:' -and $again.Log -cnotmatch 'OD-UPGRADE:') 'a second run moves and writes nothing more'
  } finally {
    Remove-LeftFixtures
    Remove-Item -LiteralPath $root -Recurse -Force -ErrorAction SilentlyContinue
    Uninstall-Suite 'left-all-cleanup' | Out-Null
  }
}

function Test-LeftGuards {
  Write-Host 'left-guards: each check of the move on its own (test-only build): nothing moves unless every one passes'
  if (-not (Left-TestSetup)) { Check $false 'left-guards needs the test-only build (-TestSetup)'; return }
  $vj = 'com.jbrick2070.vjster.sdPlugin'
  $root = New-LeftTestRoot 'guards'
  $local = New-LeftTestRoot 'targets'
  try {
    # references > 0: kept
    Remove-LeftFixtures
    $sd = New-LeftFixture 'sd' @($vj) @('com.jbrick2070.vjster.speed')
    $r = Run-Left 'left-refs' -root $root
    Check ($r.Log -cmatch 'LEFT-SCAN: LEFT-VJSTER-SD: 1 place\(s\)' -and (Test-Path -LiteralPath (Join-Path $sd $vj))) 'a folder that keys use is kept'
    # no profiles folder: unknown, kept
    Remove-LeftFixtures
    $sd = New-LeftFixture 'sd' @($vj) -NoProfiles
    $r = Run-Left 'left-unknown' -root $root
    Check ($r.Log -cmatch 'LEFT-SCAN: LEFT-VJSTER-SD: unknown\.' -and (Test-Path -LiteralPath (Join-Path $sd $vj))) 'a missing profiles folder keeps the folder (unknown)'
    # a linked profile folder inside the profiles: unknown, kept (Codex review of design v2, 2)
    Remove-LeftFixtures
    $sd = New-LeftFixture 'sd' @($vj)
    $hidden = Join-Path $local 'hidden-profile'
    $null = New-Item -ItemType Directory -Force -Path $hidden
    Set-Content -LiteralPath (Join-Path $hidden 'manifest.json') -Value '{ "UUID": "com.jbrick2070.vjster.speed" }' -Encoding ascii
    & cmd.exe /c mklink /J "$(Join-Path $env:APPDATA 'Elgato\StreamDeck\ProfilesV3\LINKED.sdProfile')" "$hidden" | Out-Null
    $r = Run-Left 'left-linked-profile' -root $root
    Check ((Test-Path -LiteralPath (Join-Path $sd $vj))) 'a profile behind a junction makes the count unknown: kept'
    # a junction at the folder: kept, its target untouched
    Remove-LeftFixtures
    $sd = New-LeftFixture 'sd' @()
    $target = Join-Path $local 'junction-target'
    $null = New-Item -ItemType Directory -Force -Path $target
    Set-Content -LiteralPath (Join-Path $target 'keep.txt') -Value 'keep' -Encoding ascii
    & cmd.exe /c mklink /J "$(Join-Path $sd $vj)" "$target" | Out-Null
    $r = Run-Left 'left-junction-folder' -root $root
    Check ((Test-Path -LiteralPath (Join-Path $sd $vj)) -and (Test-Path -LiteralPath (Join-Path $target 'keep.txt'))) 'a junction at the folder keeps it, its target untouched'
    # a junction at Plugins: kept
    Remove-LeftFixtures
    $realPlugins = Join-Path $local 'plugins-elsewhere'
    $null = New-Item -ItemType Directory -Force -Path (Join-Path $realPlugins $vj), (Join-Path $realPlugins 'io.github.jbrick2070.fadester-for-obs.sdPlugin')
    Set-Content -LiteralPath (Join-Path $realPlugins 'io.github.jbrick2070.fadester-for-obs.sdPlugin\manifest.json') -Value '{ "Version": "1.6.0.0" }' -Encoding ascii
    Set-Content -LiteralPath (Join-Path $realPlugins "$vj\manifest.json") -Value '{ "Version": "0.9.0.0" }' -Encoding ascii
    $null = New-Item -ItemType Directory -Force -Path (Join-Path $env:APPDATA 'Elgato\StreamDeck\ProfilesV3')
    & cmd.exe /c mklink /J "$(Join-Path $env:APPDATA 'Elgato\StreamDeck\Plugins')" "$realPlugins" | Out-Null
    $r = Run-Left 'left-junction-plugins' -root $root
    Check (Test-Path -LiteralPath (Join-Path $realPlugins "$vj\manifest.json")) 'a junction at Plugins keeps the folder'
    # the app's state cannot be told: kept
    Remove-LeftFixtures
    $sd = New-LeftFixture 'sd' @($vj)
    $r = Run-Left 'left-proc-unknown' @('/LEFTTESTPROCUNKNOWN') -root $root
    Check ($r.Log -cmatch 'LEFT-SKIPPED: LEFT-VJSTER-SD: Stream Deck is running, or setup cannot tell\.' -and (Test-Path -LiteralPath (Join-Path $sd $vj))) 'setup that cannot tell whether Stream Deck runs keeps the folder'
    Check ($r.Log -cmatch 'Summary \[FIN-VJSTER-SD-OPEN\] \(with Help: setup\.html#old-vjster-plugin\): The separate VJster plugin in Stream Deck wasn''t replaced: Stream Deck was open, or setup could not tell\. Close Stream Deck and run setup again\.') 'setup that cannot tell whether Stream Deck runs: the last page says so, to close it and run setup again, with Help (no dialog)'
    # Each case below starts from a fresh fixture: a mutation run may have moved the folder in the case before, and
    # each case must still say its own result (CI, PR #80: one moved folder made the next cases fail or throw).
    # Stream Deck running: kept
    Remove-LeftFixtures
    $sd = New-LeftFixture 'sd' @($vj)
    $fake = Start-Pretend 'StreamDeck.exe'
    try {
      $r = Run-Left 'left-running' -root $root
      Check (Test-Path -LiteralPath (Join-Path $sd $vj)) 'a running StreamDeck.exe keeps the folder'
      Check ($r.Code -eq 0 -and (Count $r.Log 'Summary \[FIN-VJSTER-SD-OPEN\] \(with Help: setup\.html#old-vjster-plugin\)') -eq 1 -and $r.Log -cnotmatch 'Summary \[FIN-VJSTER-SD\]') 'a running StreamDeck.exe: one sentence on the last page, close Stream Deck and run setup again (no dialog)'
    } finally { Stop-Process -Id $fake.Id -Force -ErrorAction SilentlyContinue }
    # a file held open in the folder: the move fails, the folder is whole, setup still succeeds
    Remove-LeftFixtures
    $sd = New-LeftFixture 'sd' @($vj)
    $held = [System.IO.File]::Open((Join-Path $sd "$vj\plugin.js"), 'Open', 'Read', 'None')
    try {
      $r = Run-Left 'left-held' -root $root
      Check ($r.Code -eq 0 -and $r.Log -cmatch 'LEFT-MOVE-FAILED: LEFT-VJSTER-SD' -and (Test-Path -LiteralPath (Join-Path $sd "$vj\manifest.json"))) 'a file held open: LEFT-MOVE-FAILED, the folder whole, exit 0'
    } finally { $held.Dispose() }
    # a backup of that name is there already: " (2)"
    Remove-LeftFixtures
    $sd = New-LeftFixture 'sd' @($vj)
    $null = New-Item -ItemType Directory -Force -Path (Join-Path $root "fixed\StreamDeck\$vj")
    $r = Run-Left 'left-collision' @('/LEFTTESTSTAMP=fixed') -root $root
    Check (Test-Path -LiteralPath (Join-Path $root "fixed\StreamDeck\$vj (2)\manifest.json")) 'a backup that is there already gets " (2)", never overwritten'
    # a person setup cannot tell for sure: kept. A SID with no profile in the system's list is used: whether a runner's
    # session has an Explorer of its own (SignedInByDesktop) is not known, so leaving /LEFTTESTSID out would not give
    # one result every time; the "not the desktop's owner" branch is held statically (suite-setup-leftovers.test.ts)
    # and by the BREAK_LEFT_USER_GUARD mutation.
    Remove-LeftFixtures
    $sd = New-LeftFixture 'sd' @($vj)
    $r = Run-Setup (Left-TestSetup) @('/COMPONENTS="streamdeck"', '/MERGETASKS="!vjsterchrome"', '/LEFTTESTSID=S-1-5-21-1-2-3-4', "/LEFTTESTROOT=$root") 'left-user'
    Check (Test-Path -LiteralPath (Join-Path $sd $vj)) 'a person setup cannot tell for sure keeps the folder'
    # a wrong folder handed to the move: never the live plugin
    $live = Join-Path $sd 'io.github.jbrick2070.fadester-for-obs.sdPlugin'
    $r = Run-Left 'left-allowlist' @("/LEFTTESTSOURCE=$live") -root $root
    Check ((Test-Path -LiteralPath (Join-Path $live 'manifest.json')) -and $r.Log -cmatch 'is not on the allow-list') 'the live Fadester for OBS is never moved'
    # Fadester for OBS only in Stream Deck, the older VJster in OpenDeck: the OpenDeck folder is untouched (F3)
    Remove-LeftFixtures
    $null = New-LeftFixture 'sd' @()
    $od = New-LeftFixture 'od' @($vj) -NoOwn
    $r = Run-Left 'left-other-app' -root $root
    Check ((Test-Path -LiteralPath (Join-Path $od $vj)) -and $r.Log -cmatch 'LEFT-SKIPPED: LEFT-VJSTER-OD: this setup''s Fadester for OBS is not in OpenDeck') 'with Fadester for OBS only in Stream Deck, the OpenDeck folder is untouched'
  } finally {
    Remove-LeftFixtures
    Remove-Item -LiteralPath $root -Recurse -Force -ErrorAction SilentlyContinue
    if ($local) { & cmd.exe /c rmdir /s /q "$local" 2>&1 | Out-Null }
    Uninstall-Suite 'left-guards-cleanup' | Out-Null
  }
}

function Test-LeftOpenDeck {
  Write-Host 'left-opendeck: the OpenDeck upgrade changes nothing while OpenDeck runs, or when a layout is not JSON, or for an old copy'
  Write-Host '  a key uses an action of that the current plugin lacks; each time the last page says so in one sentence with Help'
  if (-not (Left-TestSetup)) { Check $false 'left-opendeck needs the test-only build (-TestSetup)'; return }
  $old = 'com.jbrick2070.fadester-for-obs.sdPlugin'
  $vj = 'com.jbrick2070.vjster.sdPlugin'
  $root = New-LeftTestRoot 'opendeck'
  try {
    # OpenDeck running: skipped before anything is copied or written
    Remove-LeftFixtures
    $od = New-OpenDeckUpgradeFixture @($old) @('com.jbrick2070.fadester-for-obs.fader')
    $before = Folder-Hash (Join-Path $env:APPDATA 'opendeck')
    $fake = Start-Pretend 'opendeck.exe'
    try {
      $r = Run-Left 'left-od-running' -root $root
    } finally { Stop-Process -Id $fake.Id -Force -ErrorAction SilentlyContinue }
    Check ($r.Code -eq 0 -and $r.Log -cmatch 'OD-UPGRADE: skipped: OpenDeck is running, or setup cannot tell; nothing was changed\.') 'a running OpenDeck: the upgrade is skipped (no dialog)'
    Check ((Folder-Hash (Join-Path $env:APPDATA 'opendeck')) -eq $before) 'a running OpenDeck: nothing in OpenDeck changes'
    Check ($r.Log -cmatch 'Summary \[FIN-OD-UPGRADE-OPEN\] \(with Help: setup\.html#opendeck-upgrade\): Your older plugins in OpenDeck weren''t replaced: OpenDeck was open\. Close OpenDeck and run setup again\.') 'a running OpenDeck: the last page says to close it and run setup again, with Help'
    Check ($r.Log -cnotmatch 'Summary \[FIN-OLDID-OD\]') 'a running OpenDeck: one sentence only'
    # a layout that is not JSON: nothing changes, the old copy stays
    Remove-LeftFixtures
    $od = New-OpenDeckUpgradeFixture @($old) @('com.jbrick2070.fadester-for-obs.fader') -Broken
    $before = Folder-Hash (Join-Path $env:APPDATA 'opendeck\profiles')
    $r = Run-Left 'left-od-broken' -root $root
    Check ($r.Code -eq 0 -and $r.Log -cmatch 'OD-UPGRADE: ERROR .*Broken\.json is not valid JSON') 'a layout that is not JSON: the helper says so'
    Check ((Folder-Hash (Join-Path $env:APPDATA 'opendeck\profiles')) -eq $before -and (Test-Path -LiteralPath (Join-Path $od "$old\plugin.js"))) 'a layout that is not JSON: no layout changes and the old copy stays'
    Check ($r.Log -cmatch 'Summary \[FIN-OD-UPGRADE-FAILED\] \(with Help: setup\.html#opendeck-upgrade\)') 'a layout that is not JSON: the last page says it plainly, with Help'
    # OpenDeck's recovery file of an unfinished save: nothing changes, the old copy stays
    Remove-LeftFixtures
    $od = New-OpenDeckUpgradeFixture @($old) @('com.jbrick2070.fadester-for-obs.fader')
    Set-Content -LiteralPath (Join-Path $env:APPDATA 'opendeck\profiles\sd-FIXTURE\Default.json.bak') -Value '{}' -Encoding ascii
    $before = Folder-Hash (Join-Path $env:APPDATA 'opendeck\profiles')
    $r = Run-Left 'left-od-recovery' -root $root
    Check ((Folder-Hash (Join-Path $env:APPDATA 'opendeck\profiles')) -eq $before -and (Test-Path -LiteralPath (Join-Path $od "$old\plugin.js")) -and $r.Log -cmatch 'recovery file of an unfinished save') 'a recovery file of an unfinished save: nothing changes and the old copy stays'
    # an action name the current plugin lacks: that old copy stays with its keys; the VJster one is replaced
    Remove-LeftFixtures
    $od = New-OpenDeckUpgradeFixture @($old, $vj) @('com.jbrick2070.fadester-for-obs.no-such-action', 'com.jbrick2070.vjster.pin')
    $r = Run-Left 'left-od-unknown' -root $root
    Check ($r.Log -cmatch 'OD-UPGRADE: BLOCKED com\.jbrick2070\.fadester-for-obs no current action for com\.jbrick2070\.fadester-for-obs\.no-such-action') 'an unknown action: that upgrade is skipped'
    Check ((Test-Path -LiteralPath (Join-Path $od "$old\plugin.js")) -and -not (Test-Path -LiteralPath (Join-Path $od $vj))) 'an unknown action: that old copy stays, the other is replaced'
    $profile = Get-Content -Raw -Encoding UTF8 -LiteralPath (Join-Path $env:APPDATA 'opendeck\profiles\sd-FIXTURE\Default.json')
    Check ($profile -match 'com\.jbrick2070\.fadester-for-obs\.no-such-action' -and $profile -match 'io\.github\.jbrick2070\.fadester-for-obs\.vjster-pin') 'an unknown action: its key is untouched, the VJster key moved over'
    Check ($r.Log -cmatch 'Summary \[FIN-OD-UPGRADE-FAILED\]' -and $r.Log -cmatch 'Summary \[UPGRADED-VJSTER-OD\]') 'an unknown action: the last page says what was replaced and what stays'
    # Codex review of 1.6.0, r1, 3: the separate VJster's OBS token differs from the current plugin's VJster: it stays
    # with its keys, and the last page says why, with Help
    Remove-LeftFixtures
    $od = New-OpenDeckUpgradeFixture @($vj) @('com.jbrick2070.vjster.pin')
    $settings = Join-Path $env:APPDATA 'opendeck\settings'
    Set-Content -LiteralPath (Join-Path $settings 'com.jbrick2070.vjster.sdPlugin.json') -Value '{ "port": 48151, "obsToken": "0123456789abcdef0123456789abcdef" }' -Encoding ascii
    Set-Content -LiteralPath (Join-Path $settings 'io.github.jbrick2070.fadester-for-obs.sdPlugin.json') -Value '{ "vjster": { "obsToken": "fedcba9876543210fedcba9876543210" } }' -Encoding ascii
    $r = Run-Left 'left-od-vjster-obs' -root $root
    Check ($r.Log -cmatch 'OD-UPGRADE: CONFLICT com\.jbrick2070\.vjster obs-connection port,token') 'a VJster OBS connection of each: the helper says CONFLICT'
    Check ((Test-Path -LiteralPath (Join-Path $od "$vj\plugin.js")) -and (Get-Content -Raw -Encoding UTF8 -LiteralPath (Join-Path $env:APPDATA 'opendeck\profiles\sd-FIXTURE\Default.json')) -match 'com\.jbrick2070\.vjster\.pin') 'a VJster OBS connection of each: the separate VJster stays with its keys'
    Check ($r.Log -cmatch 'Summary \[FIN-OD-VJSTER-OBS\] \(with Help: setup\.html#opendeck-upgrade\): The separate VJster plugin is still in OpenDeck' -and $r.Log -cnotmatch 'Summary \[FIN-OD-UPGRADE-FAILED\]') 'a VJster OBS connection of each: the last page says why, with Help (one sentence)'
    # the same for the older Fadester for OBS, whose VJster had an OBS token of its own
    Remove-LeftFixtures
    $od = New-OpenDeckUpgradeFixture @($old) @('com.jbrick2070.fadester-for-obs.fader')
    Set-Content -LiteralPath (Join-Path $settings 'com.jbrick2070.fadester-for-obs.sdPlugin.json') -Value '{ "host": "10.0.0.5", "vjster": { "obsToken": "0123456789abcdef0123456789abcdef" } }' -Encoding ascii
    Set-Content -LiteralPath (Join-Path $settings 'io.github.jbrick2070.fadester-for-obs.sdPlugin.json') -Value '{ "vjster": { "obsToken": "fedcba9876543210fedcba9876543210" } }' -Encoding ascii
    $r = Run-Left 'left-od-oldid-obs' -root $root
    Check ($r.Log -cmatch 'OD-UPGRADE: CONFLICT com\.jbrick2070\.fadester-for-obs obs-connection token' -and (Test-Path -LiteralPath (Join-Path $od "$old\plugin.js"))) 'the older Fadester for OBS with a VJster OBS token of its own: it stays'
    Check ($r.Log -cmatch 'Summary \[FIN-OD-OLDID-OBS\] \(with Help: setup\.html#opendeck-upgrade\): The older Fadester for OBS is still in OpenDeck' -and $r.Log -cnotmatch 'Summary \[FIN-OD-UPGRADE-FAILED\]') 'the older Fadester for OBS kept for its OBS connection: the last page says why, with Help (one sentence)'
  } finally {
    Remove-LeftFixtures
    Remove-Item -LiteralPath $root -Recurse -Force -ErrorAction SilentlyContinue
    Uninstall-Suite 'left-opendeck-cleanup' | Out-Null
  }
}

function Test-LeftSdPending {
  Write-Host 'left-sd-pending: with Stream Deck closed, setup moves Stream Deck''s stale .uninstall folders (either ID) aside and'
  Write-Host '  goes on as always (OD-B, test-only build); with Stream Deck running they stay and the last page says so'
  if (-not (Left-TestSetup)) { Check $false 'left-sd-pending needs the test-only build (-TestSetup)'; return }
  $name = 'io.github.jbrick2070.fadester-for-obs.sdPlugin.uninstall'
  $root = New-LeftTestRoot 'pending'
  try {
    Remove-LeftFixtures
    $sd = New-LeftFixture 'sd' @()
    $pending = Join-Path $sd $name
    $pendingOld = Join-Path $sd 'com.jbrick2070.fadester-for-obs.sdPlugin.uninstall'
    foreach ($dir in $pending, $pendingOld) {
      $null = New-Item -ItemType Directory -Force -Path $dir
      Set-Content -LiteralPath (Join-Path $dir 'manifest.json') -Value '{ "Version": "1.5.2.0" }' -Encoding ascii
    }
    $fake = Start-Pretend 'StreamDeck.exe'
    try {
      $r = Run-Left 'left-pending-running' -root $root
    } finally { Stop-Process -Id $fake.Id -Force -ErrorAction SilentlyContinue }
    Check ((Test-Path -LiteralPath (Join-Path $pending 'manifest.json')) -and $r.Log -cmatch 'LEFT-SKIPPED: LEFT-SD-PENDING: Stream Deck is running') 'Stream Deck running: its folder stays'
    Check ($r.Log -cmatch 'Summary \[FIN-SD-PENDING\] \(with Help: setup\.html#finish-removal\)') 'Stream Deck running: the last page says what to do, with Help'
    $r = Run-Left 'left-pending' @('/LEFTTESTSTAMP=fixed') -root $root
    Check ($r.Code -eq 0 -and $r.Log -cmatch 'LEFT-MOVED: LEFT-SD-PENDING ') 'Stream Deck closed: the stale folder is moved aside'
    Check (-not (Test-Path -LiteralPath $pending) -and (Test-Path -LiteralPath (Join-Path $root "fixed\StreamDeck\$name\manifest.json"))) 'it is whole under <time>\StreamDeck, never deleted'
    Check ($r.Log -cmatch 'LEFT-MOVED: LEFT-SD-PENDING-OLD ' -and -not (Test-Path -LiteralPath $pendingOld) -and (Test-Path -LiteralPath (Join-Path $root 'fixed\StreamDeck\com.jbrick2070.fadester-for-obs.sdPlugin.uninstall\manifest.json'))) 'the pre-0.10 ID stale folder is moved aside the same way'
    Check ($r.Log -cnotmatch 'SD-PENDING: not handed off' -and $r.Log -cnotmatch 'Summary \[FIN-SD-PENDING\]') 'Fadester for OBS goes to Stream Deck as always (no pending sentence)'
    Check ($r.Log -cmatch [regex]::Escape('Fadester for OBS is ready at ')) 'the update is handled as always'
    Check ((Test-Path -LiteralPath (Join-Path $sd 'io.github.jbrick2070.fadester-for-obs.sdPlugin\manifest.json'))) 'the live plugin is never moved'
  } finally {
    Remove-LeftFixtures
    Remove-Item -LiteralPath $root -Recurse -Force -ErrorAction SilentlyContinue
    Uninstall-Suite 'left-sd-pending-cleanup' | Out-Null
  }
}

function Test-LeftSilentRelease {
  Write-Host 'left-silent: the release setup in a silent run moves nothing, and says why in the log'
  try {
    Remove-LeftFixtures
    $sd = New-LeftFixture 'sd' @('com.jbrick2070.vjster.sdPlugin')
    # OpenDeck as the upgrade finds it: the separate VJster plugin, a key that uses it, its own settings
    $od = New-OpenDeckUpgradeFixture @('com.jbrick2070.vjster.sdPlugin') @('com.jbrick2070.vjster.speed')
    $odBefore = Folder-Hash (Join-Path $env:APPDATA 'opendeck')
    $r = Run-Setup $Setup @('/COMPONENTS="streamdeck"', '/MERGETASKS="!vjsterchrome"') 'left-silent'
    Check ($r.Code -eq 0) "setup succeeds (exit $($r.Code))"
    Check ($r.Log -cmatch 'LEFT-SKIPPED: LEFT-VJSTER-SD: silent') 'the log says a silent run never moves folders'
    Check ($r.Log -cnotmatch 'LEFT-MOVED:') 'a silent run moves nothing'
    # RunOpenDeckUpgrade's own rule (BREAK_OD_SILENT_GUARD): never in a silent release run, whatever offered the upgrade
    Check ((Folder-Hash (Join-Path $env:APPDATA 'opendeck')) -eq $odBefore -and $r.Log -cnotmatch 'OD-UPGRADE:') 'a silent run never rewrites the OpenDeck layouts'
    Check ((Test-Path -LiteralPath (Join-Path $sd 'com.jbrick2070.vjster.sdPlugin\plugin.js')) -and (Test-Path -LiteralPath (Join-Path $od 'com.jbrick2070.vjster.sdPlugin\plugin.js'))) 'both folders stay where they are'
    Check ($r.Log -cmatch 'Summary \[FIN-VJSTER-SD\] \(with Help: setup\.html#old-vjster-plugin\): The old VJster plugin is still in Stream Deck\.') 'the last page says it stays, with Help'
  } finally {
    Remove-LeftFixtures
    Uninstall-Suite 'left-silent-cleanup' | Out-Null
  }
}

function Test-SettingsQuiet {
  Write-Host 'settings-quiet: a quiet uninstall keeps Fadester Companion''s settings, byte for byte, whatever'
  Write-Host '  the switches; /REMOVEVJSTERCHROME is ignored and said; Installed apps'' /SILENT /FADESTERUI counts as a person'
  $settings = Join-Path $env:LOCALAPPDATA 'FadesterTourBox\config.json'
  try {
    foreach ($case in @(
        @{ Name = 'verysilent'; Args = @() },
        @{ Name = 'silent'; Args = @('/SILENT', '/NORESTART'); Plain = $true },
        @{ Name = 'silent-fadesterui-suppress'; Args = @('/SILENT', '/SUPPRESSMSGBOXES', '/FADESTERUI'); Plain = $true },
        # /SUPPRESSMSGBOXES alone is unattended too (UninstallUnattended), but Inno Setup ignores the switch without
        # /SILENT and shows its own "are you sure" box, which a runner cannot answer: that case is checked statically
        # (suite-setup-uninstall.test.ts), not here.
        @{ Name = 'removevjsterchrome'; Args = @('/REMOVEVJSTERCHROME') })) {
      $null = New-Item -ItemType Directory -Force -Path (Split-Path -Parent $settings)
      Set-Content -LiteralPath $settings -Value '{ "suitetest": "keep me" }' -Encoding ascii
      $before = (Get-FileHash -LiteralPath $settings -Algorithm SHA256).Hash
      $r = Run-Setup $Setup @('/COMPONENTS="companion,streamdeck"') "settings-quiet-$($case.Name)-install"
      Check ($r.Code -eq 0) "$($case.Name): setup succeeds (exit $($r.Code))"
      if ($case.Plain) {
        # Not the helper's /VERYSILENT /SUPPRESSMSGBOXES: exactly these switches, with a log.
        $log = Join-Path $work "uninstall-settings-$($case.Name).log"
        $p = Start-Bounded (Uninstaller-Path $m.suiteAppId) (@($case.Args) + @("/LOG=`"$log`"")) "uninstall settings-$($case.Name)" $log
        Start-Sleep -Seconds 3
        $u = [pscustomobject]@{ Code = $p.ExitCode; Log = $(if (Test-Path -LiteralPath $log) { Get-Content -Raw -LiteralPath $log } else { '' }) }
      } else {
        $u = Uninstall $m.suiteAppId "settings-quiet-$($case.Name)" $case.Args
      }
      Check ($u -and $u.Code -eq 0) "$($case.Name): the quiet uninstall succeeds (exit $($u.Code))"
      Check ($u.Log -cmatch 'UNINSTALL: interactive no') "$($case.Name): counted as nobody at the screen"
      Check ($u.Log -cmatch 'UNINSTALL-PLAN: Companion settings offered no, chosen no\.') "$($case.Name): a quiet uninstall does not offer or choose the settings"
      Check ((Test-Path -LiteralPath $settings) -and ((Get-FileHash -LiteralPath $settings -Algorithm SHA256).Hash -eq $before)) "$($case.Name): settings kept in a quiet uninstall"
      if ($case.Name -eq 'removevjsterchrome') {
        Check ($u.Log -cmatch 'UNINSTALL-PLAN: /REMOVEVJSTERCHROME ignored: a quiet uninstall never removes browser data') 'the ignored switch is said in the log'
      }
      Remove-ChromeEntryLeft
    }
  } finally {
    Remove-Item -LiteralPath (Split-Path -Parent $settings) -Recurse -Force -ErrorAction SilentlyContinue
    Remove-Everything 'settings-quiet-cleanup'
  }
}

function Test-ChromeQuietIgnored {
  Write-Host 'chrome-quiet: the release uninstaller ignores /REMOVEVJSTERCHROME in a quiet uninstall, and says so, also for an'
  Write-Host '  entry an older Suite Setup wrote'
  try {
    Remove-Item -LiteralPath $chromeExtKey -Recurse -Force -ErrorAction SilentlyContinue
    $r = Run-Setup $Setup @('/COMPONENTS="streamdeck"') 'chrome-quiet-install'
    Check ($r.Code -eq 0) "setup succeeds (exit $($r.Code))"
    Check (-not (Test-Path -LiteralPath $chromeExtKey)) 'the release writes no entry'
    # The entry an older Suite Setup wrote, with its record line (setup itself never writes one any more).
    New-OldChromeEntry
    $u = Uninstall $m.suiteAppId 'chrome-quiet' @('/REMOVEVJSTERCHROME')
    Check ($u -and $u.Code -eq 0) "the quiet uninstall succeeds (exit $($u.Code))"
    Check ($u.Log -cmatch 'UNINSTALL-PLAN: /REMOVEVJSTERCHROME ignored: a quiet uninstall never removes browser data') 'the log says the switch is ignored'
    Check (Test-Path -LiteralPath $chromeExtKey) 'entry kept with /REMOVEVJSTERCHROME'
  } finally {
    Remove-ChromeEntryLeft
    Remove-Everything 'chrome-quiet-cleanup'
  }
}

$tests = [ordered]@{
  checksum = { Test-Checksum }; 'obs-running' = { Test-ObsRunning }; 'obs-unknown' = { Test-ObsUnknown }
  'suite-uninstall-reinstalled' = { Test-SuiteUninstallReinstalled }
  'suite-uninstall-reinstalled-direct' = { Test-SuiteUninstallReinstalledDirect }
  # These two install and remove Fadester Suite themselves: before 'full', whose parts (Midi Fadester for the downgrade
  # test) the later tests need, so they never take those away (Codex review 4).
  'suite-store-chain' = { Test-SuiteStoreChain }; 'suite-settings-store' = { Test-SuiteSettingsStore }
  full = { Test-FullInstallWithStoreEdition }
  'companion-store' = { Test-CompanionStoreEdition }; 'companion-store-unknown' = { Test-CompanionStoreUnknown }; 'companion-identity' = { Test-CompanionIdentity }; 'companion-unreadable-path' = { Test-CompanionUnreadablePath }
  companion = { Test-Companion }; 'companion-stuck' = { Test-CompanionStuckUninstall }; 'companion-running' = { Test-CompanionRunningUninstall }; 'companion-over-running' = { Test-CompanionOverRunning }; 'companion-downgrade' = { Test-CompanionDowngrade }; 'hand-off-check' = { Test-HandOffCheck }; 'companion-quiet' = { Test-CompanionQuietUninstall }; downgrade = { Test-Downgrade }; 'vjster-clash' = { Test-VjsterClash }; 'old-id-plugin' = { Test-OldIdPlugin }; 'keep-newer' = { Test-KeepNewer }; uninstall = { Test-Uninstall }
  'store-components' = { Test-StoreGuardOnCommandLine }; 'vjsterext-ignored' = { Test-ExtensionIgnored }; opendeck = { Test-OpenDeck }
  'suite-uninstall' = { Test-SuiteUninstall }; 'suite-uninstall-failure' = { Test-SuiteUninstallFailure }
  'suite-uninstall-missing-part' = { Test-SuiteUninstallMissingPart }; 'uninstall-obs-running' = { Test-SuiteUninstallObsRunning }
  'uninstall-opendeck-running' = { Test-SuiteUninstallOpenDeckRunning }; 'suite-uninstall-orphan' = { Test-SuiteUninstallOrphan }
  'suite-uninstall-legacy' = { Test-SuiteUninstallLegacy }; 'opendeck-silent-default' = { Test-OpenDeckSilentDefault }
  'opendeck-nested-junction' = { Test-OpenDeckNestedJunction }
  'suite-uninstall-companion-failure' = { Test-SuiteUninstallCompanionFailure }; 'silent-default-all-parts' = { Test-SilentDefaultAllParts }
  'uninstall-companion-running' = { Test-SuiteUninstallCompanionRunning }; 'cmdline-quoting' = { Test-CmdLineQuoting }
  'chrome-entry' = { Test-ChromeEntry }; 'sd-pending' = { Test-SdPending }
  'chrome-quiet' = { Test-ChromeQuietIgnored }; 'settings-quiet' = { Test-SettingsQuiet }
  'left-silent' = { Test-LeftSilentRelease }; 'left-all' = { Test-LeftAll }; 'left-guards' = { Test-LeftGuards }
  'left-opendeck' = { Test-LeftOpenDeck }; 'left-sd-pending' = { Test-LeftSdPending }
}
# Mutation checks need their prerequisites in place first.
$prereq = @{ downgrade = @('full'); 'store-edition' = @(); 'companion-store' = @(); 'companion-quiet' = @(); 'companion-running' = @('companion'); 'companion-stuck' = @('companion'); 'companion-over-running' = @('companion'); 'companion-downgrade' = @('companion') }
# The setups decide the Store edition by the owner of this session's desktop (Codex review 4): said once, for reading a
# failed run.
$hasDesktop = Runner-HasDesktop
Write-Host "This runner's session has an Explorer of its own account: $hasDesktop"
if (-not $hasDesktop) {
  # One clear stop instead of a cascade of failures: without a desktop user, no setup installs the Companion (by design).
  Write-Host '::error::This runner''s session has no Explorer of its own account. Fadester Companion''s setups install only for the owner of the desktop (Codex review 4), so these tests need an interactive runner session.'
  exit 1
}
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
