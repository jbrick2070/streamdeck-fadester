{ Opening a page or starting a program as the person at this desktop, verified. Included in the [Code] of
  FadesterSuite.iss and FadesterCompanion.iss (one copy, so the two decide alike). The including script defines, before
  this file: DesktopOwnerSid (the account that owns this session's desktop), ProcessOwnerSid, GetCurrentProcessId,
  ProcessIdToSessionId, the constant ReparsePoint, and the ISPP define HandOffTitle (the shortcut's description).

  Where shortcuts go (review of PR #92, rounds 1 and 2): never the person's %TEMP%, which they can write, and never a
  folder under an install folder (Fadester Companion may be installed in a folder a standard user can write, even
  inside Program Files). One fixed folder for both setups, "Fadester Hand-off", a direct child of the system's Program
  Files folder: standard users cannot create anything there, so the folder exists only if an administrator made it,
  and what inherits Program Files' rights lets every user read (Explorer, as the person, reads the shortcut) and only
  administrators write. Paths are made canonical (ExpandFileName) before every check, its parent must be exactly
  Program Files, and no folder on the way may be a junction or link, each time it is used or cleaned. Otherwise nothing
  is made, and the caller says how to do it by hand. Nothing is ever created or deleted under %TEMP%. }

type
  { A GUID's 16 bytes as CoCreateGuid writes them (the last eight as two LongWords: the same layout). }
  THandOffGuid = record
    D1: LongWord;
    D2, D3: Word;
    D4, D5: LongWord;
  end;

  { A FILETIME: 100-nanosecond steps since 1601, in two halves. }
  THandOffTime = record
    Lo32, Hi32: DWORD;
  end;

procedure GetSystemTimeAsFileTime(var Time: THandOffTime);
  external 'GetSystemTimeAsFileTime@kernel32.dll stdcall';
function CoCreateGuid(var Guid: THandOffGuid): Integer;
  external 'CoCreateGuid@ole32.dll stdcall';
function StringFromGUID2(var Guid: THandOffGuid; Buffer: String; Size: Integer): Integer;
  external 'StringFromGUID2@ole32.dll stdcall';

const
  { A shortcut is kept this long after it was made, so Explorer (which starts on its own time) has read it even when
    another setup cleans meanwhile (Codex review 3 of PR #92). 10 minutes, in 100-nanosecond steps. }
  HandOffKeepSteps = 6000000000.0;

var
  { The shortcuts this run made (their names, each between bars): never deleted by this run's own cleanup. }
  HandOffMade: String;

{ A FILETIME's two halves as one number of 100-nanosecond steps. }
function HandOffSteps(Lo32, Hi32: DWORD): Extended;
begin
  Result := Hi32 * 4294967296.0 + Lo32;
end;

{ This setup (or uninstaller) runs as the very account that owns this session's desktop: then the Local AppData folder
  and HKCU are the person's own (UAC's usual split token), not another administrator's. }
function RunsAsDesktopOwner(): Boolean;
var
  Session: DWORD;
  Owner, Me: String;
begin
  Result := False;
  Session := 0;
  if not ProcessIdToSessionId(GetCurrentProcessId(), Session) then Exit;
  Owner := DesktopOwnerSid(Session);
  Me := ProcessOwnerSid(GetCurrentProcessId());
  Result := (Owner <> '') and (Me <> '') and (CompareText(Owner, Me) = 0);
end;

{ The desktop of account Sid runs with full administrator rights: UAC is off (EnableLUA 0), or Sid is the built-in
  Administrator (RID 500) without Admin Approval Mode (FilterAdministratorToken not 1). A missing value is Windows'
  default. }
function DesktopRunsElevated(const Sid: String): Boolean;
var
  Lua, Filter: Cardinal;
  Policies: String;
begin
  Policies := 'SOFTWARE\Microsoft\Windows\CurrentVersion\Policies\System';
  if not RegQueryDWordValue(HKLM64, Policies, 'EnableLUA', Lua) then Lua := 1;
  Result := Lua = 0;
  if not Result and (Copy(Sid, Length(Sid) - 3, 4) = '-500') then
  begin
    if not RegQueryDWordValue(HKLM64, Policies, 'FilterAdministratorToken', Filter) then Filter := 0;
    Result := Filter <> 1;
  end;
end;

{ Anything may be handed to the desktop's own shell now: this runs as the desktop's owner, and that desktop is not
  itself elevated. Logged with What when not. }
function DesktopHandOffAllowed(const What: String): Boolean;
begin
  Result := False;
  if not RunsAsDesktopOwner() then
  begin
    Log('DESKTOP: setup does not run as the desktop''s owner (or it cannot be told); nothing started for ' + What + '.');
    Exit;
  end;
  if DesktopRunsElevated(ProcessOwnerSid(GetCurrentProcessId())) then
  begin
    Log('DESKTOP: the desktop itself runs elevated (UAC off, or the built-in Administrator); nothing started for ' + What + '.');
    Exit;
  end;
  Result := True;
end;

{ A shortcut name nobody can guess beforehand: a GUID from Windows (CoCreateGuid), or '' when Windows gives none (then
  no shortcut is made). }
function HandOffToken(): String;
var
  Guid: THandOffGuid;
  Buffer: String;
begin
  Result := '';
  if CoCreateGuid(Guid) <> 0 then Exit;
  Buffer := StringOfChar(' ', 40);
  if StringFromGUID2(Guid, Buffer, 40) <> 39 then Exit;
  // The GUID in braces and its closing null: the 36 characters inside the braces.
  if (Copy(Buffer, 1, 1) <> '{') or (Copy(Buffer, 38, 1) <> '}') then Exit;
  Result := Copy(Buffer, 2, 36);
end;

{ Path and every folder above it, up to the drive's root, are there, are folders, and none is a junction or link. }
function HandOffChainSafe(Path: String): Boolean;
var
  A: DWORD;
  Up: String;
  Guard: Integer;
begin
  Result := False;
  Path := RemoveBackslashUnlessRoot(ExpandFileName(Path));
  for Guard := 0 to 64 do
  begin
    A := GetFileAttributesW(Path);
    if (A = InvalidAttributes) or ((A and ReparsePoint) <> 0) or ((A and FILE_ATTRIBUTE_DIRECTORY) = 0) then Exit;
    Up := ExtractFileDir(Path);
    if (Up = '') or (CompareText(Up, Path) = 0) then
    begin
      Result := True;
      Exit;
    end;
    Path := Up;
  end;
end;

{ The one folder the shortcuts go in: Program Files\Fadester Hand-off (64-bit Program Files), canonical. }
function HandOffPath(): String;
begin
  Result := RemoveBackslashUnlessRoot(ExpandFileName(AddBackslash(ExpandConstant('{commonpf64}')) + 'Fadester Hand-off'));
end;

{ Folder's parent is exactly the system's Program Files folder (canonical, compared whole). }
function HandOffUnderProgramFiles(const Folder: String): Boolean;
begin
  Result := CompareText(ExtractFileDir(Folder), RemoveBackslashUnlessRoot(ExpandFileName(ExpandConstant('{commonpf64}')))) = 0;
end;

{ The folder the shortcuts go in, made by this (elevated) setup when it is not there, every folder on the way checked
  each time (nothing reused unchecked). '' when there is no such place. }
function HandOffFolder(): String;
var
  Dir: String;
begin
  Result := '';
  Dir := HandOffPath();
  if not HandOffUnderProgramFiles(Dir) then
  begin
    Log('DESKTOP: no shortcut: ' + Dir + ' is not directly in Program Files.');
    Exit;
  end;
  if not HandOffChainSafe(ExtractFileDir(Dir)) then
  begin
    Log('DESKTOP: no shortcut: Program Files is a junction or link, or cannot be read.');
    Exit;
  end;
  if not DirExists(Dir) and not CreateDir(Dir) then
  begin
    Log('DESKTOP: no shortcut: could not make ' + Dir + '.');
    Exit;
  end;
  if not HandOffChainSafe(Dir) then
  begin
    Log('DESKTOP: no shortcut: ' + Dir + ' is a junction or link, or cannot be read; nothing is made in it.');
    Exit;
  end;
  Result := Dir;
end;

{ Earlier runs' shortcuts (kept so Explorer, which starts on its own time, can still read them: Codex review 6) are
  deleted once a run really goes ahead (setup at the install step, the uninstaller while it removes): only plain .lnk
  files in Program Files\Fadester Hand-off at least 10 minutes old and not made by this run, and only while no folder on
  the way is a junction or link; then the folder, when empty. Older builds' shortcuts in %TEMP% are left where they are (setup never deletes anything there). }
procedure CleanHandOffLinks();
var
  Rec: TFindRec;
  Dir: String;
  Clock: THandOffTime;
begin
  Dir := HandOffPath();
  if not DirExists(Dir) then Exit;
  if not HandOffUnderProgramFiles(Dir) or not HandOffChainSafe(Dir) then
  begin
    Log('DESKTOP: earlier shortcuts left in ' + Dir + ': it is not a plain folder directly in Program Files.');
    Exit;
  end;
  GetSystemTimeAsFileTime(Clock);
  if FindFirst(Dir + '\*.lnk', Rec) then
  try
    repeat
      { Plain .lnk files only (the pattern also matches short 8.3 names), at least 10 minutes old (one another setup has
        just handed to Explorer stays), and none this run made. }
      if ((Rec.Attributes and (FILE_ATTRIBUTE_DIRECTORY or ReparsePoint)) = 0) and SameText(ExtractFileExt(Rec.Name), '.lnk') and
         (Pos('|' + Lowercase(Rec.Name) + '|', HandOffMade) = 0) and
         (HandOffSteps(Clock.Lo32, Clock.Hi32) - HandOffSteps(Rec.LastWriteTime.dwLowDateTime, Rec.LastWriteTime.dwHighDateTime) >= HandOffKeepSteps) then
      begin
        if DeleteFile(Dir + '\' + Rec.Name) then Log('DESKTOP: deleted the earlier shortcut ' + Rec.Name);
      end
      else Log('DESKTOP: kept the shortcut ' + Rec.Name + ' (made in the last 10 minutes, or by this run).');
    until not FindNext(Rec);
  finally
    FindClose(Rec);
  end;
  { Only when empty (RemoveDir never removes a folder with anything left in it). }
  if RemoveDir(Dir) then Log('DESKTOP: removed the empty ' + Dir + '.');
end;

{ Opens a page or a file, or starts a program, in the desktop user's own, unelevated shell, verified (Codex review 5):
  only when setup (or the uninstaller) runs as the very account that owns this session's desktop and that desktop is
  not itself elevated (DesktopHandOffAllowed). Then Explorer, started with the target, hands it to the running desktop
  shell, which opens it as that person, unelevated. A program with arguments goes through a shortcut, since Explorer
  passes none: in the protected hand-off folder only (HandOffFolder), with a name of its own; without that folder
  nothing is started. Run with another account's password, from an elevated desktop, or when the desktop's owner
  cannot be told, nothing is started either (it would run as an administrator, or as the wrong person): False, and the
  caller says how to do it by hand. ShellExecAsOriginalUser is not used: the account that started setup can itself be
  an elevated or another administrator's (Inno Setup's own help on runasoriginaluser). Action names it in the log. }
function HandToDesktop(const Target, Params, Action: String): Boolean;
var
  Code: Integer;
  Dir, Token, What: String;
begin
  Result := False;
  if not DesktopHandOffAllowed(Action + ': ' + Target) then Exit;
  What := Target;
  if Params <> '' then
  begin
    Dir := HandOffFolder();
    Token := HandOffToken();
    if (Dir = '') or (Token = '') then
    begin
      Log('DESKTOP: no shortcut could be made safely; nothing started for ' + Action + ': ' + Target + '.');
      Exit;
    end;
    try
      What := CreateShellLink(Dir + '\' + Token + '.lnk', '{#HandOffTitle}', Target, Params, ExtractFileDir(Target), '', 0, SW_SHOWNORMAL);
      HandOffMade := HandOffMade + '|' + Lowercase(Token + '.lnk') + '|';
    except
      Log('DESKTOP: could not make a shortcut for ' + Target + ': ' + GetExceptionMessage);
      Exit;
    end;
  end;
  Result := Exec(ExpandConstant('{win}\explorer.exe'), '"' + What + '"', '', SW_SHOWNORMAL, ewNoWait, Code);
  if Result then Log('DESKTOP: handed to the desktop''s Explorer (' + Action + '): ' + Target + ' ' + Params)
  else Log('DESKTOP: Explorer could not be started: ' + SysErrorMessage(Code));
end;
