{ Opening a page or starting a program as the person at this desktop, verified. Included in the [Code] of
  FadesterSuite.iss and FadesterCompanion.iss (one copy, so the two decide alike). The including script defines, before
  this file: DesktopOwnerSid (the account that owns this session's desktop), ProcessOwnerSid, GetCurrentProcessId,
  ProcessIdToSessionId, the constant ReparsePoint, and the ISPP defines HandOffBase (an Inno Setup constant expression:
  the folder that holds the "hand-off" folder: Fadester Companion's install folder, Fadester Suite's own folder in
  Program Files) and HandOffTitle (the shortcut's description). HandOffBaseOwned, when defined, lets CleanHandOffLinks remove
  HandOffBase too once it is empty (the Suite's, which nothing else uses).

  Where shortcuts go (review of PR #92, Codex 1 and 2, agy 1): never the person's %TEMP%, which they can write, so an
  elevated setup could be made to write or delete through a link put there. Only <HandOffBase>\hand-off, inside Program
  Files, where Windows lets every user read and only administrators write (Explorer, as the person, reads the
  shortcut; nobody but an administrator can put anything in its way), and only when no folder on the way to it is a
  junction or link. Otherwise nothing is made, and the caller says how to do it by hand. Nothing is ever created or
  deleted under %TEMP% by setup or the uninstaller. }

type
  { A GUID's 16 bytes as CoCreateGuid writes them (the last eight as two LongWords: the same layout). }
  THandOffGuid = record
    D1: LongWord;
    D2, D3: Word;
    D4, D5: LongWord;
  end;

function CoCreateGuid(var Guid: THandOffGuid): Integer;
  external 'CoCreateGuid@ole32.dll stdcall';
function StringFromGUID2(var Guid: THandOffGuid; Buffer: String; Size: Integer): Integer;
  external 'StringFromGUID2@ole32.dll stdcall';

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

{ Path and every folder above it, up to the drive's root, are there and none is a junction or link. }
function HandOffChainSafe(Path: String): Boolean;
var
  A: DWORD;
  Up: String;
  Guard: Integer;
begin
  Result := False;
  Path := RemoveBackslashUnlessRoot(Path);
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

{ Folder is inside Program Files (64-bit or 32-bit), where only administrators can write. }
function HandOffInProgramFiles(const Folder: String): Boolean;
var
  F, P64, P32: String;
begin
  F := AddBackslash(Folder);
  P64 := AddBackslash(ExpandConstant('{commonpf64}'));
  P32 := AddBackslash(ExpandConstant('{commonpf32}'));
  Result := ((Length(F) > Length(P64)) and (CompareText(Copy(F, 1, Length(P64)), P64) = 0)) or
            ((Length(F) > Length(P32)) and (CompareText(Copy(F, 1, Length(P32)), P32) = 0));
end;

{ The protected folder the shortcuts go in, made when needed: <HandOffBase>\hand-off inside Program Files, every folder
  on the way checked for junctions and links (each time: nothing is reused unchecked). '' when there is no such place. }
function HandOffFolder(): String;
var
  Base, Dir: String;
begin
  Result := '';
  Base := RemoveBackslashUnlessRoot(ExpandConstant('{#HandOffBase}'));
  Dir := Base + '\hand-off';
  if not HandOffInProgramFiles(Dir) then
  begin
    Log('DESKTOP: no shortcut: ' + Dir + ' is not inside Program Files, where only administrators can write.');
    Exit;
  end;
  if not DirExists(Base) and not (HandOffChainSafe(ExtractFileDir(Base)) and CreateDir(Base)) then
  begin
    Log('DESKTOP: no shortcut: could not make ' + Base + '.');
    Exit;
  end;
  if not DirExists(Dir) and not (HandOffChainSafe(Base) and CreateDir(Dir)) then
  begin
    Log('DESKTOP: no shortcut: could not make ' + Dir + '.');
    Exit;
  end;
  if not HandOffChainSafe(Dir) then
  begin
    Log('DESKTOP: no shortcut: a folder on the way to ' + Dir + ' is a junction or link, or cannot be read.');
    Exit;
  end;
  Result := Dir;
end;

{ Earlier runs' shortcuts (kept so Explorer, which starts on its own time, can still read them: Codex review 6) are
  deleted at the next start of setup and in the uninstaller: only plain .lnk files in <HandOffBase>\hand-off, and only
  while no folder on the way is a junction or link; then the folder, when empty. Older builds' shortcuts in %TEMP% are
  left where they are (setup never deletes anything there). }
procedure CleanHandOffLinks();
var
  Rec: TFindRec;
  Base, Dir: String;
begin
  Base := RemoveBackslashUnlessRoot(ExpandConstant('{#HandOffBase}'));
  Dir := Base + '\hand-off';
  if not DirExists(Dir) then Exit;
  if not HandOffInProgramFiles(Dir) or not HandOffChainSafe(Dir) then
  begin
    Log('DESKTOP: earlier shortcuts left in ' + Dir + ': it is not a plain folder inside Program Files.');
    Exit;
  end;
  if FindFirst(Dir + '\*.lnk', Rec) then
  try
    repeat
      if ((Rec.Attributes and (FILE_ATTRIBUTE_DIRECTORY or ReparsePoint)) = 0) and DeleteFile(Dir + '\' + Rec.Name) then
        Log('DESKTOP: deleted the earlier shortcut ' + Rec.Name);
    until not FindNext(Rec);
  finally
    FindClose(Rec);
  end;
  RemoveDir(Dir);
#ifdef HandOffBaseOwned
  RemoveDir(Base);
#endif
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
    except
      Log('DESKTOP: could not make a shortcut for ' + Target + ': ' + GetExceptionMessage);
      Exit;
    end;
  end;
  Result := Exec(ExpandConstant('{win}\explorer.exe'), '"' + What + '"', '', SW_SHOWNORMAL, ewNoWait, Code);
  if Result then Log('DESKTOP: handed to the desktop''s Explorer (' + Action + '): ' + Target + ' ' + Params)
  else Log('DESKTOP: Explorer could not be started: ' + SysErrorMessage(Code));
end;
