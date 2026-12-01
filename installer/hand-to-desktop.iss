{ Opening a page or a file, or starting a program, as the person at this desktop, verified. Included in the [Code] of
  FadesterSuite.iss and FadesterCompanion.iss (one copy, so the two decide alike). The including script defines, before
  this file: DesktopOwnerSid (the account that owns this session's desktop), ProcessOwnerSid, GetCurrentProcessId and
  ProcessIdToSessionId.

  Setup (review 5 of PR #92): through Inno Setup's own unelevated original process (ExecAsOriginalUser,
  ShellExecAsOriginalUser), which started the elevated one, and only once that process is shown, by itself, to be the
  desktop's owner with an unelevated (medium) token. That process asks a tiny probe of Windows' own (whoami, findstr),
  run as it, and only its exit code counts; nothing is written anywhere. No shortcut, no new Explorer, no folder: so
  nothing of the hand-off can be written, swapped or raced, and a person who typed an administrator's password over a
  standard account still gets their programs as themselves. Setup started already elevated (an elevated prompt, another
  account), or anything that cannot be told: nothing is started, and the caller says how to do it by hand.

  The uninstaller has no such original process (Inno Setup: not supported while uninstalling). It hands only pages to
  the desktop's shell, never a program: Explorer, started with the address, passes it to the running shell, and only
  when setup runs as the desktop's owner, the desktop is not elevated by policy, and the running shell itself, checked
  by its own token, is this account's and not elevated, checked again right before. What remains there: if that shell
  exits in the instant between the last check and the start, the started Explorer could become an elevated shell for
  that page; the uninstaller's Help is a public web page that changes nothing. }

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

var
  { The original process checked once per run: 0 not yet, 1 it is the desktop's owner, unelevated; 2 it is not, or
    that cannot be told. }
  OriginalUserState: Integer;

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
  Owner, Me: String;
begin
  Result := False;
  Pid := 0;
  Why := 'the desktop''s shell cannot be found';
  if (GetShellWindow() = 0) or (GetWindowThreadProcessId(GetShellWindow(), Pid) = 0) or (Pid = 0) then Exit;
  { Each account read once per call (WMI). }
  Owner := ProcessOwnerSid(Pid);
  Me := ProcessOwnerSid(GetCurrentProcessId());
  if (Owner = '') or (Me = '') or (CompareText(Owner, Me) <> 0) then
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

{ Setup's original (unelevated) process is the desktop's owner, with a medium token: Windows' own whoami, run as that
  process (ExecAsOriginalUser), must name the desktop owner's SID exactly and the Medium Mandatory Level; only the
  probe's exit code counts (0 for both). Asked once per run. False, logged with What, when not or when it cannot be
  told. }
function OriginalUserIsDesktopOwner(const What: String): Boolean;
var
  Session: DWORD;
  Owner, Sys, Probe: String;
  Code: Integer;
begin
  if OriginalUserState = 0 then
  begin
    OriginalUserState := 2;
    Session := 0;
    Owner := '';
    if ProcessIdToSessionId(GetCurrentProcessId(), Session) then Owner := DesktopOwnerSid(Session);
    if (Owner <> '') and (Pos('"', Owner) = 0) then
    begin
      Sys := ExpandConstant('{sys}');
      Probe := '/d /c ' + Sys + '\whoami.exe /user /fo csv /nh | ' + Sys + '\findstr.exe /l /c:",\"' + Owner + '\"" >nul && ' +
        Sys + '\whoami.exe /groups /fo csv /nh | ' + Sys + '\findstr.exe /l /c:"S-1-16-8192" >nul';
      if ExecAsOriginalUser(Sys + '\cmd.exe', Probe, '', SW_HIDE, ewWaitUntilTerminated, Code) and (Code = 0) then
        OriginalUserState := 1;
    end;
    if OriginalUserState = 1 then Log('DESKTOP: setup''s original process is the desktop''s owner, unelevated.')
    else Log('DESKTOP: setup''s original process is not the desktop''s owner with an unelevated token (or it cannot be told).');
  end;
  Result := OriginalUserState = 1;
  if not Result then Log('DESKTOP: nothing started for ' + What + '.');
end;

{ Anything may be handed to the person at this desktop now: in setup, through its original process
  (OriginalUserIsDesktopOwner); in the uninstaller, a page through the desktop's own shell (DesktopHandOffCheck). }
function DesktopHandOffAllowed(const What: String): Boolean;
var
  Pid: DWORD;
begin
  if IsUninstaller() then Result := DesktopHandOffCheck(What, Pid)
  else Result := OriginalUserIsDesktopOwner(What);
end;

{ Opens a page or a file, or starts a program, as the person at this desktop, verified (see the top of this file):
  setup through its original process; the uninstaller only pages, through the verified desktop shell. False when
  nothing was started: the caller says how to do it by hand. Action names it in the log. }
function HandToDesktop(const Target, Params, Action: String): Boolean;
var
  Code: Integer;
  Why: String;
  ShellPid, Again: DWORD;
begin
  Result := False;
  if not IsUninstaller() then
  begin
    if not OriginalUserIsDesktopOwner(Action + ': ' + Target) then Exit;
    if Params <> '' then Result := ExecAsOriginalUser(Target, Params, ExtractFileDir(Target), SW_SHOWNORMAL, ewNoWait, Code)
    else Result := ShellExecAsOriginalUser('open', Target, '', '', SW_SHOWNORMAL, ewNoWait, Code);
    if Result then Log('DESKTOP: started as the desktop''s owner (' + Action + '): ' + Target + ' ' + Params)
    else Log('DESKTOP: could not start ' + Target + ': ' + SysErrorMessage(Code));
    Exit;
  end;
  if Params <> '' then
  begin
    Log('DESKTOP: the uninstaller starts no program as the person; nothing started for ' + Action + ': ' + Target + '.');
    Exit;
  end;
  if not DesktopHandOffCheck(Action + ': ' + Target, ShellPid) then Exit;
  { The same verified shell, checked again right before: Explorer, started with the address, hands it to the running
    shell, which opens it unelevated. A shell that changed or cannot be checked now: nothing is started. }
  if not DesktopShellVerified(Again, Why) or (Again <> ShellPid) then
  begin
    Log('DESKTOP: the desktop''s shell changed or cannot be checked now; nothing started for ' + Action + ': ' + Target + '.');
    Exit;
  end;
  Result := Exec(ExpandConstant('{win}\explorer.exe'), '"' + Target + '"', '', SW_SHOWNORMAL, ewNoWait, Code);
  if Result then Log('DESKTOP: handed to the desktop''s Explorer (' + Action + '): ' + Target)
  else Log('DESKTOP: Explorer could not be started: ' + SysErrorMessage(Code));
  if Result and (not DesktopShellVerified(Again, Why) or (Again <> ShellPid)) then
    Log('DESKTOP: warning: the desktop''s shell changed while ' + Action + ' was handed over.');
end;
