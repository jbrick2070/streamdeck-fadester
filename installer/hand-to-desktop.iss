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

function GetShellWindow(): HWND;
  external 'GetShellWindow@user32.dll stdcall';
function GetWindowThreadProcessId(Wnd: HWND; var ProcessId: DWORD): DWORD;
  external 'GetWindowThreadProcessId@user32.dll stdcall';
function OpenProcess(Access: DWORD; Inherit: BOOL; ProcessId: DWORD): Longint;
  external 'OpenProcess@kernel32.dll stdcall';
function OpenProcessToken(Process: Longint; Access: DWORD; var Token: Longint): BOOL;
  external 'OpenProcessToken@advapi32.dll stdcall';
function GetTokenInformation(Token: Longint; InfoClass: Integer; var Info: DWORD; Size: DWORD; var Returned: DWORD): BOOL;
  external 'GetTokenInformation@advapi32.dll stdcall';
function HandOffCloseHandle(Handle: Longint): BOOL;
  external 'CloseHandle@kernel32.dll stdcall';
function GetNamedSecurityInfoW(Name: String; ObjectType: Integer; Info: DWORD; var Owner, Group, Dacl, Sacl, Descriptor: Longint): DWORD;
  external 'GetNamedSecurityInfoW@advapi32.dll stdcall';
function ConvertSecurityDescriptorToStringSecurityDescriptorW(Descriptor: Longint; Revision: DWORD; Info: DWORD; var Text: Longint; var Size: DWORD): BOOL;
  external 'ConvertSecurityDescriptorToStringSecurityDescriptorW@advapi32.dll stdcall';
function HandOffCopyText(Dest: String; Source: Longint; Size: Integer): Longint;
  external 'lstrcpynW@kernel32.dll stdcall';
function HandOffLocalFree(Mem: Longint): Longint;
  external 'LocalFree@kernel32.dll stdcall';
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

{ The running desktop shell (the process that owns the shell's desktop window: Explorer), checked by its own token
  (Codex review 4 of PR #92): it is the account setup runs as, and its token is not elevated. Pid is that process.
  False, with Why, when any of it cannot be told: fail closed. }
function DesktopShellVerified(var Pid: DWORD; var Why: String): Boolean;
var
  Process, Token: Longint;
  Elevated, Returned: DWORD;
  Owner: String;
begin
  Result := False;
  Pid := 0;
  Why := 'the desktop''s shell cannot be found';
  if (GetShellWindow() = 0) or (GetWindowThreadProcessId(GetShellWindow(), Pid) = 0) or (Pid = 0) then Exit;
  Owner := ProcessOwnerSid(Pid);
  if (Owner = '') or (CompareText(Owner, ProcessOwnerSid(GetCurrentProcessId())) <> 0) then
  begin
    Why := 'the desktop''s shell is not this account''s, or its account cannot be told';
    Exit;
  end;
  Why := 'the desktop shell''s rights cannot be checked';
  Process := OpenProcess($1000, False, Pid); { PROCESS_QUERY_LIMITED_INFORMATION }
  if Process = 0 then Exit;
  try
    Token := 0;
    if not OpenProcessToken(Process, $0008, Token) then Exit; { TOKEN_QUERY }
    try
      Elevated := 1;
      Returned := 0;
      if not GetTokenInformation(Token, 20, Elevated, 4, Returned) then Exit; { TokenElevation }
      if Elevated <> 0 then
      begin
        Why := 'the desktop''s shell itself runs elevated';
        Exit;
      end;
    finally
      HandOffCloseHandle(Token);
    end;
  finally
    HandOffCloseHandle(Process);
  end;
  Why := '';
  Result := True;
end;

{ Anything may be handed to the desktop's own shell now: this runs as the desktop's owner, that desktop is not elevated
  by policy, and the running shell itself, checked by its token, is this account's and not elevated. Logged with What
  when not; Pid is the verified shell. }
function DesktopHandOffCheck(const What: String; var Pid: DWORD): Boolean;
var
  Why: String;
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
  if not DesktopShellVerified(Pid, Why) then
  begin
    Log('DESKTOP: ' + Why + '; nothing started for ' + What + '.');
    Exit;
  end;
  Result := True;
end;

function DesktopHandOffAllowed(const What: String): Boolean;
var
  Pid: DWORD;
begin
  Result := DesktopHandOffCheck(What, Pid);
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

{ The rights on Folder let only administrators, SYSTEM and TrustedInstaller change it (Codex review 4 of PR #92): its
  owner is one of them, and no allow entry gives Users, Everyone, Authenticated Users, Interactive, app packages or the
  desktop's own account any right to write, delete or change rights (on the folder or what it holds). Read from the
  folder's own security descriptor (SDDL, accounts as SIDs, whatever the Windows language); False, logged, when it
  cannot be read. Program Files' inherited rights pass (users may read and run only). }
function HandOffAclSafe(const Folder: String): Boolean;
var
  Owner, Group, Dacl, Sacl, Descriptor, TextPtr: Longint;
  Size: DWORD;
  Sddl, Ace, Rights, Trustee, Who, Code: String;
  P, I, Field: Integer;
  Mask: Cardinal;
begin
  Result := False;
  Descriptor := 0;
  if GetNamedSecurityInfoW(Folder, 1, 1 or 4, Owner, Group, Dacl, Sacl, Descriptor) <> 0 then
  begin
    Log('DESKTOP: the rights on ' + Folder + ' cannot be read.');
    Exit;
  end;
  try
    TextPtr := 0;
    Size := 0;
    if not ConvertSecurityDescriptorToStringSecurityDescriptorW(Descriptor, 1, 1 or 4, TextPtr, Size) then
    begin
      Log('DESKTOP: the rights on ' + Folder + ' cannot be read.');
      Exit;
    end;
    try
      Sddl := StringOfChar(' ', Size + 1);
      HandOffCopyText(Sddl, TextPtr, Size + 1);
      P := Pos(#0, Sddl);
      if P > 0 then Sddl := Copy(Sddl, 1, P - 1);
      Sddl := Trim(Sddl);
    finally
      HandOffLocalFree(TextPtr);
    end;
  finally
    HandOffLocalFree(Descriptor);
  end;
  { The owner may change the rights at will: only administrators, SYSTEM or TrustedInstaller. }
  if Copy(Sddl, 1, 2) <> 'O:' then
  begin
    Log('DESKTOP: the rights on ' + Folder + ' cannot be read (' + Sddl + ').');
    Exit;
  end;
  P := Pos('D:', Sddl);
  if P = 0 then P := Length(Sddl) + 1;
  Who := Uppercase(Copy(Sddl, 3, P - 3));
  if (Who <> 'BA') and (Who <> 'SY') and (Who <> 'S-1-5-32-544') and (Who <> 'S-1-5-18') and
     (Who <> 'S-1-5-80-956008885-3418522649-1831038044-1853292631-2271478464') then
  begin
    Log('DESKTOP: ' + Folder + ' belongs to ' + Who + ', not to administrators; nothing is made or deleted in it.');
    Exit;
  end;
  { Each allow entry "(A;flags;rights;;;trustee)": no write, delete or change-rights right for those who must not. }
  Sddl := Copy(Sddl, P, Length(Sddl));
  while Pos('(', Sddl) > 0 do
  begin
    Delete(Sddl, 1, Pos('(', Sddl));
    P := Pos(')', Sddl);
    if P = 0 then Break;
    Ace := Copy(Sddl, 1, P - 1);
    Delete(Sddl, 1, P);
    if (Copy(Ace, 1, 2) <> 'A;') and (Copy(Ace, 1, 3) <> 'OA;') then Continue;
    { Fields: type;flags;rights;object;inherited object;trustee }
    Rights := '';
    Trustee := '';
    Field := 0;
    Code := '';
    for I := 1 to Length(Ace) + 1 do
      if (I > Length(Ace)) or (Ace[I] = ';') then
      begin
        if Field = 2 then Rights := Code;
        if Field = 5 then Trustee := Uppercase(Code);
        Field := Field + 1;
        Code := '';
      end
      else Code := Code + Ace[I];
    if not ((Trustee = 'BU') or (Trustee = 'WD') or (Trustee = 'AU') or (Trustee = 'IU') or (Trustee = 'AC') or
            (Trustee = 'S-1-5-32-545') or (Trustee = 'S-1-1-0') or (Trustee = 'S-1-5-11') or (Trustee = 'S-1-5-4') or
            (Trustee = 'S-1-15-2-1') or (Trustee = 'S-1-15-2-2') or
            ((ProcessOwnerSid(GetCurrentProcessId()) <> '') and (Trustee = Uppercase(ProcessOwnerSid(GetCurrentProcessId()))))) then Continue;
    Mask := 0;
    if Copy(Rights, 1, 2) = '0x' then Mask := StrToIntDef('$' + Copy(Rights, 3, 8), -1)
    else
      for I := 0 to Length(Rights) div 2 - 1 do
      begin
        Code := Uppercase(Copy(Rights, I * 2 + 1, 2));
        if (Code = 'GA') or (Code = 'FA') then Mask := Mask or $10000000
        else if (Code = 'GW') or (Code = 'FW') then Mask := Mask or $40000000
        else if Code = 'WD' then Mask := Mask or $40000
        else if Code = 'WO' then Mask := Mask or $80000
        else if Code = 'SD' then Mask := Mask or $10000
        else if Code = 'DC' then Mask := Mask or $2
        else if Code = 'LC' then Mask := Mask or $4
        else if Code = 'RP' then Mask := Mask or $10
        else if Code = 'DT' then Mask := Mask or $40
        else if Code = 'CR' then Mask := Mask or $100;
      end;
    { FILE_WRITE_DATA/ADD_FILE, APPEND/ADD_SUBDIRECTORY, WRITE_EA, DELETE_CHILD, WRITE_ATTRIBUTES, DELETE, WRITE_DAC,
      WRITE_OWNER, GENERIC_ALL, GENERIC_WRITE (an unreadable mask counts as all of them). }
    if (Mask and ($2 or $4 or $10 or $40 or $100 or $10000 or $40000 or $80000 or $10000000 or $40000000)) <> 0 then
    begin
      Log('DESKTOP: ' + Folder + ' lets ' + Trustee + ' write or change it (' + Ace + '); nothing is made or deleted in it.');
      Exit;
    end;
  end;
  Result := True;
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
  { Made here it inherits Program Files' rights; one that was there must have rights as safe (HandOffAclSafe logs). }
  if not HandOffAclSafe(Dir) then Exit;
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
  if not HandOffAclSafe(Dir) then
  begin
    Log('DESKTOP: earlier shortcuts left in ' + Dir + ': its rights let others change it.');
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
      else if ((Rec.Attributes and (FILE_ATTRIBUTE_DIRECTORY or ReparsePoint)) = 0) and SameText(ExtractFileExt(Rec.Name), '.lnk') then
        Log('DESKTOP: kept the shortcut ' + Rec.Name + ' (made in the last 10 minutes, or by this run).');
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
  Dir, Token, What, Why: String;
  ShellPid, Again: DWORD;
begin
  Result := False;
  if not DesktopHandOffCheck(Action + ': ' + Target, ShellPid) then Exit;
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
  { The same verified shell, checked again right before: Explorer, started with the target, hands it to the running
    shell, which opens it unelevated. A shell that changed or cannot be checked now: nothing is started. }
  if not DesktopShellVerified(Again, Why) or (Again <> ShellPid) then
  begin
    Log('DESKTOP: the desktop''s shell changed or cannot be checked now; nothing started for ' + Action + ': ' + Target + '.');
    Exit;
  end;
  Result := Exec(ExpandConstant('{win}\explorer.exe'), '"' + What + '"', '', SW_SHOWNORMAL, ewNoWait, Code);
  if Result then Log('DESKTOP: handed to the desktop''s Explorer (' + Action + '): ' + Target + ' ' + Params)
  else Log('DESKTOP: Explorer could not be started: ' + SysErrorMessage(Code));
  if Result and (not DesktopShellVerified(Again, Why) or (Again <> ShellPid)) then
    Log('DESKTOP: warning: the desktop''s shell changed while ' + Action + ' was handed over.');
end;
