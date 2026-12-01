{ Opening a page or a file, or starting a program, as the person at this desktop, verified. Included in the [Code] of
  FadesterSuite.iss and FadesterCompanion.iss (one copy, so the two decide alike). The including script defines, before
  this file: DesktopOwnerSid (the account that owns this session's desktop), ProcessOwnerSid, GetCurrentProcessId and
  ProcessIdToSessionId.

  Setup only (reviews 5 and 6 of PR #92). Things are started through Inno Setup's own unelevated original process
  (ExecAsOriginalUser, ShellExecAsOriginalUser): the setup process that asked Windows for the elevated one and serves
  it as its "spawn server"; Inno Setup names that server's window to the elevated process on its command line
  (/SPAWNWND=$<window>, as Setup.e32 writes it). Before anything is started, and before anything at all is run as that
  process, the process owning that window is checked from here by its own token: it must belong to the desktop's
  owner and not be elevated. Nothing is run to find this out (no command line, no cmd.exe, nothing %ComSpec% or the
  person's settings could change), and nothing is written anywhere. When setup itself was started elevated (an
  elevated prompt, "Run as administrator", another account) its parent is elevated or someone else's, so nothing is
  started, and the caller says how to do it by hand. A person who typed an administrator's password over their own
  standard account still gets these as themselves.

  The uninstallers never hand anything over (Inno Setup has no original process while uninstalling): their Help shows
  its address, to be opened by hand. }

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
  { Setup's original process checked once per run: 0 not yet, 1 it may be used, 2 it may not (or that cannot be told). }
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

{ Process Pid's own token is elevated (Elevated), read from the token itself; False when it cannot be read. }
function ProcessTokenElevation(Pid: DWORD; var Elevated: Boolean): Boolean;
var
  Process, Token: Longint;
  Value, Returned: DWORD;
begin
  Result := False;
  Elevated := True;
  Process := OpenProcess($1000, False, Pid); { PROCESS_QUERY_LIMITED_INFORMATION }
  if Process = 0 then Exit;
  try
    Token := 0;
    if not OpenProcessToken(Process, $0008, Token) then Exit; { TOKEN_QUERY }
    try
      Value := 1;
      Returned := 0;
      if not GetTokenInformation(Token, 20, Value, 4, Returned) then Exit; { TokenElevation }
      Elevated := Value <> 0;
      Result := True;
    finally
      HandOffCloseHandle(Token);
    end;
  finally
    HandOffCloseHandle(Process);
  end;
end;

{ The process of Inno Setup's spawn server, which ExecAsOriginalUser runs things through: the owner of the window that
  /SPAWNWND=$<window> on this process's command line names. 0 when there is none (setup was not elevated by its own
  original process) or it cannot be told. }
function SpawnServerProcess(): DWORD;
var
  Tail, Hex: String;
  P, I: Integer;
  Wnd: Integer;
  Pid: DWORD;
begin
  Result := 0;
  Tail := Uppercase(GetCmdTail());
  P := Pos('/SPAWNWND=$', Tail);
  if P = 0 then Exit;
  Hex := '';
  I := P + Length('/SPAWNWND=$');
  while (I <= Length(Tail)) and (Pos(Tail[I], '0123456789ABCDEF') > 0) and (Length(Hex) < 16) do
  begin
    Hex := Hex + Tail[I];
    I := I + 1;
  end;
  if Hex = '' then Exit;
  Wnd := StrToIntDef('$' + Hex, 0);
  if Wnd = 0 then Exit;
  Pid := 0;
  if (GetWindowThreadProcessId(Wnd, Pid) <> 0) and (Pid <> GetCurrentProcessId()) then Result := Pid;
end;

{ The process ExecAsOriginalUser runs things as may be used: the desktop's owner, unelevated. Setup elevated (as it
  always is): Inno Setup's spawn server (SpawnServerProcess) must be there, be the desktop's owner and not be elevated;
  without one, ExecAsOriginalUser would run things as this elevated process, so nothing is. Setup not elevated: it runs
  things as itself, so it must be the desktop's owner. The desktop's owner is the account that owns this session's Explorer (DesktopOwnerSid): the person
  at the screen, whom these are for; a session with none, or with two accounts' Explorers, has no such person. Decided
  once per run; False, logged with What, when not. Nothing is run to decide it. }
function OriginalUserIsDesktopOwner(const What: String): Boolean;
var
  Session, Server: DWORD;
  Owner: String;
  MeElevated, ServerElevated: Boolean;
begin
  if OriginalUserState = 0 then
  begin
    OriginalUserState := 2;
    Session := 0;
    Owner := '';
    if ProcessIdToSessionId(GetCurrentProcessId(), Session) then Owner := DesktopOwnerSid(Session);
    if Owner = '' then
      Log('DESKTOP: the desktop''s owner cannot be told.')
    else if not ProcessTokenElevation(GetCurrentProcessId(), MeElevated) then
      Log('DESKTOP: setup''s own rights cannot be read.')
    else if not MeElevated then
    begin
      if CompareText(ProcessOwnerSid(GetCurrentProcessId()), Owner) = 0 then OriginalUserState := 1
      else Log('DESKTOP: setup runs unelevated as someone other than the desktop''s owner.');
    end
    else
    begin
      Server := SpawnServerProcess();
      if Server = 0 then
        Log('DESKTOP: setup was started elevated (it has no unelevated original process).')
      else if CompareText(ProcessOwnerSid(Server), Owner) <> 0 then
        Log('DESKTOP: setup''s original process is not the desktop''s owner''s.')
      else if not ProcessTokenElevation(Server, ServerElevated) then
        Log('DESKTOP: the rights of setup''s original process cannot be read.')
      else if ServerElevated then
        Log('DESKTOP: setup''s original process is elevated.')
      else
        OriginalUserState := 1;
    end;
    if OriginalUserState = 1 then Log('DESKTOP: setup''s original process is the desktop''s owner, unelevated.');
  end;
  Result := OriginalUserState = 1;
  if not Result then Log('DESKTOP: nothing started for ' + What + '.');
end;

{ Anything may be handed to the person at this desktop now (setup only; never in the uninstaller). }
function DesktopHandOffAllowed(const What: String): Boolean;
begin
  Result := False;
  if IsUninstaller() then
  begin
    Log('DESKTOP: the uninstaller hands nothing over; nothing started for ' + What + '.');
    Exit;
  end;
  Result := OriginalUserIsDesktopOwner(What);
end;

{ Opens a page or a file, or starts a program, as the person at this desktop, through setup's verified original
  process (see the top of this file). False when nothing was started (also always in the uninstaller): the caller says
  how to do it by hand. A program is started directly (no command line interpreter). Action names it in the log. }
function HandToDesktop(const Target, Params, Action: String): Boolean;
var
  Code: Integer;
begin
  Result := False;
  if not DesktopHandOffAllowed(Action + ': ' + Target) then Exit;
  if Params <> '' then Result := ExecAsOriginalUser(Target, Params, ExtractFileDir(Target), SW_SHOWNORMAL, ewNoWait, Code)
  else Result := ShellExecAsOriginalUser('open', Target, '', '', SW_SHOWNORMAL, ewNoWait, Code);
  if Result then Log('DESKTOP: started as the desktop''s owner (' + Action + '): ' + Target + ' ' + Params)
  else Log('DESKTOP: could not start ' + Target + ': ' + SysErrorMessage(Code));
end;
