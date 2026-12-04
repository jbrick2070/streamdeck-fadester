# Fadester Suite Setup: replace the older Fadester for OBS (com.jbrick2070.fadester-for-obs, before 0.10) and the
# separate VJster plugin (com.jbrick2070.vjster) in OpenDeck with the current Fadester for OBS, keeping every key.
# Setup runs this with OpenDeck closed (FadesterSuite.iss, RunOpenDeckUpgrade), then moves the old plugin folders
# aside itself (MoveAsideOwnPlugin). It never runs in a silent setup. tests/opendeck-upgrade.test.ts runs it on
# fixture folders.
#
# What it does, in order:
#   1. Reads the current plugin's manifest (every target action must be there) and every .json file under
#      <OpenDeck>\profiles as JSON. A link anywhere under profiles, or a file that is not valid JSON: nothing changes.
#   2. Finds every action instance (keys, sliders, infobars, the children of a Multi Action or Toggle, at any depth):
#      an object whose "action" object has a "uuid" or "UUID" of an old plugin. An action name the current plugin does
#      not have skips that old plugin's upgrade (its keys stay as they are; setup then keeps its folder).
#   3. Merges the old plugins' plugin-wide settings into the current plugin's settings file (VJster's under "vjster"),
#      never replacing a value that is there already. VJster's OBS connection (its link port and OBS token) is the
#      exception (also the VJster inside the older Fadester for OBS): the old plugin's are kept unless the current
#      plugin's VJster has its own; when both have their own and they differ, nothing of that old plugin changes
#      (CONFLICT, and it is BLOCKED: setup keeps its folder).
#   4. Copies the whole profiles folder and the settings files it reads to <Backup> (outside profiles), then writes
#      only the files that change: UTF-8 without a BOM, in place (the file keeps its owner and permissions).
#      On a write error, every file written so far is copied back from the backup.
#
# Each instance's "uuid"/"UUID", "plugin" and "property_inspector" change (the settings page in the form the instance
# had: OpenDeck 2.14 saves "plugins/<folder>/ui/..." with forward slashes; an absolute path stays absolute), the action's
# own fields come from the current manifest (see Refresh-Fields); its settings, states and context stay.
# OpenDeck's recovery files (<name>.json.bak, <name>.json.temp: a save that did not finish) stop everything: OpenDeck
# settles them itself the next time it starts and quits, and setup can run again then.
#   com.jbrick2070.fadester-for-obs.<name> -> io.github.jbrick2070.fadester-for-obs.<name>
#   com.jbrick2070.vjster.<name>           -> io.github.jbrick2070.fadester-for-obs.vjster-<name> (the 7 names below,
#                                             src/suite/actions.ts VJSTER_KINDS; a test holds the two lists together)
#
# The result file (UTF-8) has one line per fact: READY <old id> <instances>, BLOCKED <old id> <reason>,
# CHANGED <file>, SETTINGS <file>, BACKUP <folder>, ERROR <text>, RESTORED <file>,
# CONFLICT <old id> obs-connection <port|token|port,token|setting>.
# Exit code: 0 done (READY lines say which old plugins may go), 2 nothing changed (a link, a file that is not JSON, a
# missing manifest, a backup that could not be made), 3 a write failed and every file was put back, 4 a write failed
# and putting back failed too (the backup is in <Backup>).
# This file is plain ASCII: Windows PowerShell 5.1 reads a script without a byte order mark in the ANSI code page.
param(
  [Parameter(Mandatory = $true)] [string]$OpenDeck,
  [Parameter(Mandatory = $true)] [string]$NewPlugin,
  [Parameter(Mandatory = $true)] [string]$Backup,
  [Parameter(Mandatory = $true)] [string]$Result,
  [string]$Old = 'com.jbrick2070.fadester-for-obs,com.jbrick2070.vjster',
  # Tests only (tests/opendeck-upgrade.test.ts): putting a file back fails too, so exit 4 can be checked. It counts only
  # with the environment variable FADESTER_OD_UPGRADE_TEST=1, which setup never sets.
  [switch]$TestRestoreFails
)
$ErrorActionPreference = 'Stop'

# Every folder given, in one long canonical form: an 8.3 short name (C:\Users\RUNNER~1\...), "..\" or "/" become the
# names Windows lists, so the paths this script builds, compares and reports all match the ones .NET lists back.
function Long-Path([string]$path) {
  $full = [IO.Path]::GetFullPath($path)
  $root = [IO.Path]::GetPathRoot($full)
  $parts = $full.Substring($root.Length).Split([char]92) | Where-Object { $_ }
  $at = $root
  foreach ($part in $parts) {
    $next = Join-Path $at $part
    # A folder that cannot be listed keeps the name as given (the checks further on still see it as it is).
    try {
      if ($part -notmatch '[\*\?]' -and (Test-Path -LiteralPath $next)) {
        $found = @([IO.Directory]::GetFileSystemEntries($at, $part))
        if ($found.Count -eq 1) { $next = Join-Path $at ([IO.Path]::GetFileName($found[0])) }
      }
    } catch { }
    $at = $next
  }
  # A drive root keeps its backslash ("C:\", never "C:", which means that drive's current folder).
  if ($at.Length -gt $root.Length) { $at = $at.TrimEnd([char]92) }
  return $at
}
try {
  $OpenDeck = Long-Path $OpenDeck
  $NewPlugin = Long-Path $NewPlugin
  $Backup = Long-Path $Backup
  $Result = Long-Path $Result
} catch {
  # A path Windows cannot take at all: nothing was changed; said in the result file when it can be written.
  try { [IO.File]::WriteAllLines($Result, [string[]]@('ERROR a folder given cannot be used: ' + $_.Exception.Message + '; nothing was changed'), (New-Object System.Text.UTF8Encoding($false))) } catch { }
  exit 2
}

$NewId = 'io.github.jbrick2070.fadester-for-obs'
$NewFolder = $NewId + '.sdPlugin'
$OldFadester = 'com.jbrick2070.fadester-for-obs'
$OldVjster = 'com.jbrick2070.vjster'
$VjsterKinds = @('speed', 'quality', 'speed-preset', 'speed-step', 'quality-preset', 'pin', 'transport', 'loop')
$Utf8 = New-Object System.Text.UTF8Encoding($false)
$ReparsePoint = [IO.FileAttributes]::ReparsePoint
$lines = New-Object System.Collections.Generic.List[string]

function Say([string]$line) { $lines.Add($line) }
function Finish([int]$code) {
  try { [IO.File]::WriteAllLines($Result, $lines.ToArray(), $Utf8) } catch { }
  exit $code
}
function IsDict($v) { return $v -is [System.Collections.Generic.IDictionary[string, object]] }
function IsLink([string]$path) {
  $item = Get-Item -LiteralPath $path -Force
  return (($item.Attributes -band $ReparsePoint) -ne 0)
}

try {
  Add-Type -AssemblyName System.Web.Extensions
  $json = New-Object System.Web.Script.Serialization.JavaScriptSerializer
  $json.MaxJsonLength = [int]::MaxValue
  $json.RecursionLimit = 256
} catch {
  Say ('ERROR the JSON reader is not available: ' + $_.Exception.Message)
  Finish 2
}

function Read-Json([string]$file) {
  $text = [IO.File]::ReadAllText($file, [Text.Encoding]::UTF8)
  $value = $json.DeserializeObject($text)
  if (-not (IsDict $value)) { throw "$file does not hold a JSON object" }
  return $value
}

$asked = @($Old -split ',' | ForEach-Object { $_.Trim() } | Where-Object { $_ })
$olds = @($asked | Where-Object { $_ -eq $OldFadester -or $_ -eq $OldVjster })
foreach ($id in $asked) { if ($olds -notcontains $id) { Say "IGNORED $id is not an old plugin this script upgrades" } }

# 1. The current plugin's actions, and each one's settings page (its own, or the plugin's).
$targets = @{}
$pages = @{}
$manifestActions = @{}
$icons = @{}
$pluginRoot = [IO.Path]::GetFullPath($NewPlugin).TrimEnd([char]92) + [char]92
# An action's picture as OpenDeck saves it: the file's bytes as a data URI (OpenDeck's own rule: .svg, then .png). Only
# a file inside the current plugin's folder that is no link; anything else gives '' (the saved picture stays).
function Icon-Of([string]$relative) {
  if (-not $relative) { return '' }
  foreach ($kind in @(@('.svg', 'image/svg+xml'), @('.png', 'image/png'))) {
    $file = [IO.Path]::GetFullPath((Join-Path $NewPlugin ($relative -replace '/', [char]92)) + $kind[0])
    if (-not $file.StartsWith($pluginRoot, [StringComparison]::OrdinalIgnoreCase)) { return '' }
    if (Test-Path -LiteralPath $file -PathType Leaf) {
      # no link on the way: the file and every folder above it, up to the plugin's own folder
      $at = $file
      while ($at.Length -ge $pluginRoot.Length - 1) {
        if (IsLink $at) { return '' }
        $at = [IO.Path]::GetDirectoryName($at)
        if (-not $at) { break }
      }
      return 'data:' + $kind[1] + ';base64,' + [Convert]::ToBase64String([IO.File]::ReadAllBytes($file))
    }
  }
  return ''
}
# Built only for an action a key really moves to (an old key was found), once each.
function Icon-For([string]$to) {
  if (-not $icons.ContainsKey($to)) {
    $icon = ''
    try { if ($manifestActions[$to]['Icon'] -is [string]) { $icon = Icon-Of $manifestActions[$to]['Icon'] } } catch { $icon = '' }
    $icons[$to] = $icon
  }
  return $icons[$to]
}
try {
  if (IsLink $NewPlugin) { throw "$NewPlugin is a link" }
  if (IsLink (Join-Path $NewPlugin 'manifest.json')) { throw "$NewPlugin\manifest.json is a link" }
  $manifest = Read-Json (Join-Path $NewPlugin 'manifest.json')
  $pluginPage = ''
  if ($manifest.ContainsKey('PropertyInspectorPath') -and $manifest['PropertyInspectorPath'] -is [string]) { $pluginPage = $manifest['PropertyInspectorPath'] }
  foreach ($action in @($manifest['Actions'])) {
    if (-not (IsDict $action) -or -not ($action['UUID'] -is [string])) { continue }
    $page = $pluginPage
    if ($action.ContainsKey('PropertyInspectorPath') -and $action['PropertyInspectorPath'] -is [string]) { $page = $action['PropertyInspectorPath'] }
    $pages[$action['UUID']] = ($page -replace '\\', '/')
    if ($page) { $page = (Join-Path $NewPlugin ($page -replace '/', '\')) }
    $targets[$action['UUID']] = $page
    $manifestActions[$action['UUID']] = $action
  }
} catch {
  Say ('ERROR the current plugin''s manifest cannot be read: ' + $_.Exception.Message)
  Finish 2
}

$blocked = @{}
# VJster's seven actions must all be in the current plugin before its keys move over.
foreach ($kind in $VjsterKinds) {
  if (-not $targets.ContainsKey("$NewId.vjster-$kind")) { $blocked[$OldVjster] = "the current plugin has no $NewId.vjster-$kind" }
}

# The old plugin an action id belongs to, and the current plugin's id for it ('' when it has none).
function Old-Of([string]$id) {
  if ($id.StartsWith("$OldFadester.", [StringComparison]::Ordinal)) { return $OldFadester }
  if ($id.StartsWith("$OldVjster.", [StringComparison]::Ordinal)) { return $OldVjster }
  return ''
}
function Target-Of([string]$id) {
  $owner = Old-Of $id
  if ($owner -eq $OldFadester) {
    $name = $id.Substring($OldFadester.Length + 1)
    $to = "$NewId.$name"
  } elseif ($owner -eq $OldVjster) {
    $name = $id.Substring($OldVjster.Length + 1)
    if ($VjsterKinds -notcontains $name) { return '' }
    $to = "$NewId.vjster-$name"
  } else { return '' }
  if ($targets.ContainsKey($to)) { return $to }
  return ''
}

# Every action instance under a JSON value: an object whose "action" is an object (keys, sliders, infobars, children).
function Find-Instances($node, $found) {
  if (IsDict $node) {
    if ($node.ContainsKey('action') -and (IsDict $node['action'])) { $found.Add($node['action']) }
    foreach ($key in @($node.Keys)) { Find-Instances $node[$key] $found }
  } elseif ($node -is [object[]] -or $node -is [System.Collections.ArrayList]) {
    foreach ($item in $node) { Find-Instances $item $found }
  }
}
# The current manifest's own fields for an action (name, tooltip, controllers, the dial's layout...), as buildInstance
# in src/opendeck/starter-profile.ts takes them: a field the instance has is refreshed, matched without regard to case
# or underscores, so OpenDeck's own saved names ("supported_in_multi_actions") and the manifest's ("SupportedInMultiActions")
# both work; inside an object only the fields the instance already has change, so its shape stays what OpenDeck reads.
# An instance written with the manifest's own names ("UUID") also gets the fields it lacks. Never its uuid, plugin,
# settings page, states or settings; its picture only as a data URI from the current plugin's own file.
$Kept = @('uuid', 'plugin', 'propertyinspector', 'propertyinspectorpath', 'states', 'state', 'icon', 'settings')
# A copy of a manifest value, so no two keys (and not the manifest) share one object.
function Copy-Value($v) {
  if ((IsDict $v) -or (IsList $v)) { return ,($json.DeserializeObject($json.Serialize($v.PSObject.BaseObject))) }
  return $v
}
function Norm([string]$key) { return ($key -replace '_', '').ToLowerInvariant() }
function IsList($v) { return ($v -is [object[]] -or $v -is [System.Collections.ArrayList]) }
function IsScalar($v) { return ($null -eq $v -or $v -is [string] -or $v -is [bool] -or $v -is [int] -or $v -is [long] -or $v -is [decimal] -or $v -is [double]) }
function Refresh-Fields($into, $from, [bool]$top, [bool]$addMissing) {
  $into = $into.PSObject.BaseObject
  $from = $from.PSObject.BaseObject
  $names = @{}
  foreach ($key in @($from.Keys)) { $names[(Norm $key)] = $key }
  $seen = @{}
  foreach ($key in @($into.Keys)) {
    $n = Norm $key
    $seen[$n] = $true
    if (($top -and $Kept -contains $n) -or $n -eq 'icon') { continue }
    if (-not $names.ContainsKey($n)) { continue }
    $old = $into[$key]
    $new = $from[$names[$n]]
    if ((IsDict $old) -and (IsDict $new)) { Refresh-Fields $old $new $false $false }
    elseif ((IsList $old) -and (IsList $new) -and -not (@($old) + @($new) | Where-Object { -not (IsScalar $_) })) { $into[$key] = (Copy-Value $new).PSObject.BaseObject }
    elseif ((IsScalar $old) -and (IsScalar $new)) { $into[$key] = $new }
  }
  if ($addMissing) {
    foreach ($key in @($from.Keys)) {
      $n = Norm $key
      if ($seen.ContainsKey($n) -or $Kept -contains $n) { continue }
      $into[$key] = (Copy-Value $from[$key]).PSObject.BaseObject
    }
  }
}
# The action's own state templates (action.states, not the instance's): each one's picture path from the manifest's
# state of the same place; every other field of them stays.
function Refresh-StateImages($action, $from) {
  $action = $action.PSObject.BaseObject
  $from = $from.PSObject.BaseObject
  $wanted = $null
  foreach ($key in @($from.Keys)) { if ((Norm $key) -eq 'states') { $wanted = $from[$key] } }
  if (-not (IsList $wanted)) { return }
  foreach ($key in @($action.Keys)) {
    if ((Norm $key) -ne 'states' -or -not (IsList $action[$key])) { continue }
    $states = @($action[$key])
    for ($i = 0; $i -lt $states.Count -and $i -lt @($wanted).Count; $i++) {
      $state = $states[$i]
      $model = @($wanted)[$i]
      if (-not (IsDict $state) -or -not (IsDict $model)) { continue }
      $image = $null
      foreach ($m in @($model.Keys)) { if ((Norm $m) -eq 'image' -and $model[$m] -is [string]) { $image = [string]$model[$m] } }
      if ($null -eq $image) { continue }
      foreach ($k in @($state.Keys)) { if ((Norm $k) -eq 'image' -and $state[$k] -is [string]) { $state[$k] = $image } }
    }
  }
}
function Ids-Of($action) {
  $ids = @()
  foreach ($key in 'uuid', 'UUID') {
    if ($action.ContainsKey($key) -and $action[$key] -is [string]) { $ids += $key }
  }
  return $ids
}

# 2. Every file under profiles: no link anywhere, every .json file valid JSON.
$profiles = Join-Path $OpenDeck 'profiles'
$files = New-Object System.Collections.Generic.List[string]
$docs = @{}
try {
  if (Test-Path -LiteralPath $profiles) {
    if (IsLink $profiles) { throw "$profiles is a link" }
    $pending = New-Object System.Collections.Generic.Stack[string]
    $pending.Push($profiles)
    while ($pending.Count -gt 0) {
      $dir = $pending.Pop()
      foreach ($entry in (New-Object IO.DirectoryInfo($dir)).GetFileSystemInfos()) {
        if (($entry.Attributes -band $ReparsePoint) -ne 0) { throw "$($entry.FullName) is a link" }
        if (($entry.Attributes -band [IO.FileAttributes]::Directory) -ne 0) { $pending.Push($entry.FullName) }
        else { $files.Add($entry.FullName) }
      }
    }
  }
} catch {
  Say ('ERROR ' + $_.Exception.Message + '; nothing was changed')
  Finish 2
}
foreach ($file in $files) {
  if ($file -match '\.json\.(bak|temp)$') {
    Say ("ERROR $file is OpenDeck's recovery file of an unfinished save: start OpenDeck once and quit it, then run setup again; nothing was changed")
    Finish 2
  }
}
foreach ($file in $files) {
  if ([IO.Path]::GetExtension($file) -ne '.json') { continue }
  try { $docs[$file] = Read-Json $file } catch {
    Say ("ERROR $file is not valid JSON; nothing was changed")
    Finish 2
  }
}

# An action name the current plugin does not have: that old plugin stays as it is.
$counts = @{}
foreach ($old in $olds) { $counts[$old] = 0 }
foreach ($file in $docs.Keys) {
  $found = New-Object System.Collections.ArrayList
  Find-Instances $docs[$file] $found
  foreach ($action in $found) {
    foreach ($key in (Ids-Of $action)) {
      $owner = Old-Of $action[$key]
      if (-not $owner -or $olds -notcontains $owner) { continue }
      if (-not (Target-Of $action[$key])) { $blocked[$owner] = "no current action for $($action[$key])" }
    }
  }
}

# 3. The plugin-wide settings: the old plugins' values the current plugin's settings file does not have yet.
function Merge-Missing($into, $from) {
  # The objects themselves, never PowerShell's wrappers (the JSON writer cannot write those).
  $into = $into.PSObject.BaseObject
  $from = $from.PSObject.BaseObject
  $added = 0
  foreach ($key in @($from.Keys)) {
    if (-not $into.ContainsKey($key)) { $into[$key] = $from[$key]; $added++ }
    elseif ((IsDict $into[$key]) -and (IsDict $from[$key])) { $added += (Merge-Missing $into[$key] $from[$key]) }
  }
  return $added
}
# VJster's OBS connection (Codex review of 1.6.0, r1, 3): the OBS pages an old plugin's VJster gave out (the separate
# VJster, or the one inside the older Fadester for OBS) carry its link port and OBS token, so they stop connecting if
# the current plugin's VJster listens with others. The old plugin's are kept where the current plugin's VJster has none.
# Its port is its own once it is not the default or it has a real token (OBS pages it gave out carry both: agy QA of
# the r1 fixes, finding 3); its token is its own once it is a real one. When both have their own and they differ,
# nothing of that old plugin changes: it stays, and the result says CONFLICT. The rules are VJster's own
# (src/vjster/plugin/settings.ts globalSettings; a test holds them together).
$DefaultVjsterPort = 48150
function Valid-Port($v) {
  if (($v -is [int] -or $v -is [long] -or $v -is [decimal] -or $v -is [double]) -and [math]::Floor($v) -eq $v -and $v -ge 1024 -and $v -le 65535) { return [int]$v }
  return 0
}
function Valid-Token($v) {
  if ($v -is [string] -and $v -cmatch '^[0-9a-f]{32}$') { return $v }
  return ''
}
# Differs: what differs ('' when nothing; then nothing was changed); Changed: how many values were set in $into.
function Keep-VjsterConnection($into, $from) {
  $into = $into.PSObject.BaseObject
  $from = $from.PSObject.BaseObject
  $oldPort = 0; $newPort = 0; $oldToken = ''; $newToken = ''
  if ($from.ContainsKey('port')) { $oldPort = Valid-Port $from['port'] }
  if ($into.ContainsKey('port')) { $newPort = Valid-Port $into['port'] }
  if ($from.ContainsKey('obsToken')) { $oldToken = Valid-Token $from['obsToken'] }
  if ($into.ContainsKey('obsToken')) { $newToken = Valid-Token $into['obsToken'] }
  $oldListens = if ($oldPort) { $oldPort } else { $DefaultVjsterPort }
  $newListens = if ($newPort) { $newPort } else { $DefaultVjsterPort }
  $differs = @()
  # A side's port is its own (OBS pages it gave out use it) when it is not the default or the side has a real token.
  $newOwn = ($newPort -and $newPort -ne $DefaultVjsterPort) -or $newToken
  $oldOwn = ($oldPort -and $oldPort -ne $DefaultVjsterPort) -or $oldToken
  if ($oldListens -ne $newListens -and $newOwn -and $oldOwn) { $differs += 'port' }
  if ($oldToken -and $newToken -and $oldToken -cne $newToken) { $differs += 'token' }
  if ($differs.Count -gt 0) { return @{ Differs = ($differs -join ','); Changed = 0 } }
  $changed = 0
  if ($oldListens -ne $newListens -and -not $newOwn) { $into['port'] = $oldPort; $changed++ }
  if ($oldToken -and -not $newToken) { $into['obsToken'] = $oldToken; $changed++ }
  return @{ Differs = ''; Changed = $changed }
}
# An old VJster setting that OBS pages may use: a real token, or a port of its own.
function Has-Connection($from) {
  $from = $from.PSObject.BaseObject
  $port = 0
  if ($from.ContainsKey('port')) { $port = Valid-Port $from['port'] }
  return (($from.ContainsKey('obsToken') -and (Valid-Token $from['obsToken'])) -or ($port -and $port -ne $DefaultVjsterPort))
}
$settingsDir = Join-Path $OpenDeck 'settings'
$newSettingsFile = Join-Path $settingsDir ($NewFolder + '.json')
$settingsSources = New-Object System.Collections.Generic.List[string]
$newSettings = $null
$newSettingsExisted = $false
$settingsAdded = 0
try {
  if (Test-Path -LiteralPath $settingsDir) {
    if (IsLink $settingsDir) { throw "$settingsDir is a link" }
    foreach ($name in @($NewFolder) + @($olds | ForEach-Object { $_ + '.sdPlugin' })) {
      foreach ($tail in '.json.bak', '.json.temp') {
        $companion = Join-Path $settingsDir ($name + $tail)
        if (Test-Path -LiteralPath $companion) { throw "$companion is OpenDeck's recovery file of an unfinished save: start OpenDeck once and quit it, then run setup again" }
      }
    }
    $newSettingsExisted = Test-Path -LiteralPath $newSettingsFile
    if ($newSettingsExisted) {
      if (IsLink $newSettingsFile) { throw "$newSettingsFile is a link" }
      $newSettings = Read-Json $newSettingsFile
    } else { $newSettings = [System.Collections.Generic.Dictionary[string, object]]::new() }
    foreach ($old in $olds) {
      if ($blocked.ContainsKey($old)) { continue }
      $oldFile = Join-Path $settingsDir ($old + '.sdPlugin.json')
      if (-not (Test-Path -LiteralPath $oldFile)) { continue }
      if (IsLink $oldFile) { throw "$oldFile is a link" }
      $oldSettings = Read-Json $oldFile
      if ($old -eq $OldFadester) {
        # The VJster inside the older Fadester for OBS (up to 0.9) gave out OBS pages too: the same check as below.
        $differs = ''
        if ($oldSettings.ContainsKey('vjster') -and (IsDict $oldSettings['vjster']) -and $newSettings.ContainsKey('vjster')) {
          if (IsDict $newSettings['vjster']) {
            $keep = Keep-VjsterConnection $newSettings['vjster'] $oldSettings['vjster']
            $differs = $keep.Differs
            if (-not $differs) { $settingsAdded += $keep.Changed }
          } elseif (Has-Connection $oldSettings['vjster']) { $differs = 'setting' }
        }
        if ($differs) {
          $blocked[$OldFadester] = "its VJster's OBS connection ($differs) differs from the current plugin's VJster"
          Say "CONFLICT $OldFadester obs-connection $differs"
        } else { $settingsSources.Add($oldFile); $settingsAdded += (Merge-Missing $newSettings $oldSettings) }
      }
      elseif ($oldSettings.Count -eq 0) { Say "SETTINGS skipped $OldVjster`: its settings file is empty" }
      elseif ($newSettings.ContainsKey('vjster') -and -not (IsDict $newSettings['vjster'])) {
        # A current setting that cannot be read: OBS pages the separate plugin gave out would lose their port or token,
        # so the separate plugin stays whole when it has either (agy QA of the r1 fixes, note 6).
        if (Has-Connection $oldSettings) {
          $blocked[$OldVjster] = "its OBS connection cannot be carried over: the current plugin's vjster setting is not an object"
          Say "CONFLICT $OldVjster obs-connection setting"
        } else { Say "SETTINGS skipped $OldVjster`: the current plugin's vjster setting is not an object" }
      }
      else {
        # Assigned in each branch, never as an if expression (that would unroll the dictionary into its entries).
        if ($newSettings.ContainsKey('vjster')) { $have = $newSettings['vjster'] } else { $have = [System.Collections.Generic.Dictionary[string, object]]::new() }
        $keep = Keep-VjsterConnection $have $oldSettings
        if ($keep.Differs) {
          # Both have their own OBS connection: the separate plugin stays whole, its keys as they are (nothing of it moves).
          $blocked[$OldVjster] = "its OBS connection ($($keep.Differs)) differs from the current plugin's VJster"
          Say "CONFLICT $OldVjster obs-connection $($keep.Differs)"
        } else {
          if (-not $newSettings.ContainsKey('vjster')) { $newSettings['vjster'] = $have; $settingsAdded++ }
          $settingsSources.Add($oldFile)
          $settingsAdded += $keep.Changed
          $settingsAdded += (Merge-Missing $have $oldSettings)
        }
      }
    }
  }
} catch {
  Say ('ERROR the plugin settings cannot be read: ' + $_.Exception.Message + '; nothing was changed')
  Finish 2
}

# The changes, in memory.
$changed = New-Object System.Collections.Generic.List[string]
foreach ($file in ($docs.Keys | Sort-Object)) {
  $found = New-Object System.Collections.ArrayList
  Find-Instances $docs[$file] $found
  $touched = $false
  foreach ($action in $found) {
    $keys = @(Ids-Of $action)
    if ($keys.Count -eq 0) { continue }
    $owner = Old-Of $action[$keys[0]]
    if (-not $owner -or $olds -notcontains $owner -or $blocked.ContainsKey($owner)) { continue }
    $to = Target-Of $action[$keys[0]]
    foreach ($key in $keys) { if (Old-Of $action[$key]) { $action[$key] = [string]$to } }
    if ($action.ContainsKey('plugin')) { $action['plugin'] = $NewFolder }
    if ($action.ContainsKey('property_inspector')) {
      $was = [string]$action['property_inspector']
      $rooted = $true
      try { $rooted = [IO.Path]::IsPathRooted($was) } catch { $rooted = $false }
      if ($pages[$to] -and $was -and -not $rooted) { $action['property_inspector'] = 'plugins/' + $NewFolder + '/' + $pages[$to] }
      else { $action['property_inspector'] = [string]$targets[$to] }
    }
    Refresh-Fields $action $manifestActions[$to] $true ($action.ContainsKey('UUID'))
    Refresh-StateImages $action $manifestActions[$to]
    foreach ($key in 'Icon', 'icon') {
      if ($action.ContainsKey($key)) {
        $icon = Icon-For $to
        if ($icon) { $action[$key] = [string]$icon }
      }
    }
    $counts[$owner] = $counts[$owner] + 1
    $touched = $true
  }
  if ($touched) { $changed.Add($file) }
}

foreach ($old in $olds) {
  if ($blocked.ContainsKey($old)) { Say "BLOCKED $old $($blocked[$old])" }
}
if ($changed.Count -eq 0 -and $settingsAdded -eq 0) {
  foreach ($old in $olds) { if (-not $blocked.ContainsKey($old)) { Say "READY $old 0" } }
  Finish 0
}

# 4. The backup first (the whole profiles folder and the settings files), then the writes.
$backupProfiles = Join-Path $Backup 'profiles'
$backupSettings = Join-Path $Backup 'settings'
try {
  if ((Test-Path -LiteralPath $backupProfiles) -or (Test-Path -LiteralPath $backupSettings)) { throw "$Backup holds a backup already" }
  foreach ($file in $files) {
    $copy = $backupProfiles + $file.Substring($profiles.Length)
    $null = [IO.Directory]::CreateDirectory([IO.Path]::GetDirectoryName($copy))
    [IO.File]::Copy($file, $copy, $false)
  }
  if ($settingsAdded -gt 0) {
    $null = [IO.Directory]::CreateDirectory($backupSettings)
    $sources = @($settingsSources)
    if ($newSettingsExisted) { $sources += $newSettingsFile }
    foreach ($file in $sources) { [IO.File]::Copy($file, (Join-Path $backupSettings ([IO.Path]::GetFileName($file))), $false) }
  }
  Say "BACKUP $Backup"
} catch {
  Say ('ERROR the backup could not be made: ' + $_.Exception.Message + '; nothing was changed')
  Finish 2
}

$written = New-Object System.Collections.Generic.List[string]
$createdSettings = $false
try {
  foreach ($file in $changed) {
    $bytes = $Utf8.GetBytes($json.Serialize($docs[$file].PSObject.BaseObject))
    $written.Add($file)
    [IO.File]::WriteAllBytes($file, $bytes)
    Say "CHANGED $file"
  }
  if ($settingsAdded -gt 0) {
    $bytes = $Utf8.GetBytes($json.Serialize($newSettings.PSObject.BaseObject))
    if ($newSettingsExisted) { $written.Add($newSettingsFile) } else { $createdSettings = $true }
    [IO.File]::WriteAllBytes($newSettingsFile, $bytes)
    Say "SETTINGS $newSettingsFile"
  }
} catch {
  Say ('ERROR a write failed: ' + $_.Exception.Message)
  $restoreFailed = $false
  foreach ($file in $written) {
    if ($file -eq $newSettingsFile) { $copy = Join-Path $backupSettings ([IO.Path]::GetFileName($file)) }
    else { $copy = $backupProfiles + $file.Substring($profiles.Length) }
    try {
      if ($TestRestoreFails -and $env:FADESTER_OD_UPGRADE_TEST -eq '1') { throw 'test: putting back fails' }
      # The file the write failed on may be as it was (a read-only file is never opened): nothing to put back then.
      $same = [Convert]::ToBase64String([IO.File]::ReadAllBytes($copy)) -eq [Convert]::ToBase64String([IO.File]::ReadAllBytes($file))
      if (-not $same) { [IO.File]::Copy($copy, $file, $true) }
      Say "RESTORED $file"
    } catch {
      $restoreFailed = $true
      Say ("ERROR $file could not be put back from $copy")
    }
  }
  if ($createdSettings -and (Test-Path -LiteralPath $newSettingsFile)) {
    try { Remove-Item -LiteralPath $newSettingsFile -Force; Say "RESTORED $newSettingsFile" } catch {
      $restoreFailed = $true
      Say ("ERROR $newSettingsFile could not be removed")
    }
  }
  if ($restoreFailed) { Finish 4 }
  Finish 3
}
foreach ($old in $olds) { if (-not $blocked.ContainsKey($old)) { Say "READY $old $($counts[$old])" } }
Finish 0
