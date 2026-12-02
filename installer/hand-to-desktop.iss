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
  standard account gets these as themselves whenever the elevated setup may open that standard account's process and
  read its token (the same account elevated by UAC consent always may). With another administrator's password Windows
  may refuse that access; then nothing is started either, the manual lines show, and the log says Windows' reason.
  Never as the administrator. No privilege is enabled to get past such a refusal.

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
function QueryFullProcessImageNameW(Process: Longint; Flags: DWORD; Buffer: String; var Size: DWORD): BOOL;
  external 'QueryFullProcessImageNameW@kernel32.dll stdcall';
function HandOffWaitForSingleObject(Handle: Longint; Milliseconds: DWORD): DWORD;
  external 'WaitForSingleObject@kernel32.dll stdcall';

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

{ The token of the process behind handle Process is elevated (Elevated), read from the token itself; False when it
  cannot be read, with Windows' own reason in Error (for the log: agy review 12). }
function HandleTokenElevation(Process: Longint; var Elevated: Boolean; var Error: String): Boolean;
var
  Token: Longint;
  Value, Returned: DWORD;
begin
  Result := False;
  Elevated := True;
  Error := '';
  Token := 0;
  if not OpenProcessToken(Process, $0008, Token) then { TOKEN_QUERY }
  begin
    Error := 'OpenProcessToken: ' + SysErrorMessage(DLLGetLastError());
    Exit;
  end;
  try
    Value := 1;
    Returned := 0;
    if not GetTokenInformation(Token, 20, Value, 4, Returned) then { TokenElevation }
    begin
      Error := 'GetTokenInformation: ' + SysErrorMessage(DLLGetLastError());
      Exit;
    end;
    Elevated := Value <> 0;
    Result := True;
  finally
    HandOffCloseHandle(Token);
  end;
end;

{ The full path of the program behind handle Process ('' when it cannot be read). }
function HandleImagePath(Process: Longint): String;
var
  Buffer: String;
  Size: DWORD;
  Count: Integer;
begin
  Result := '';
  Size := 1024;
  Buffer := StringOfChar(' ', 1024);
  if QueryFullProcessImageNameW(Process, 0, Buffer, Size) then
  begin
    Count := Size;
    if (Count > 0) and (Count < 1024) then Result := Copy(Buffer, 1, Count);
  end;
end;

{ Process Pid's own token is elevated (Elevated); False when it cannot be read, with Windows' reason in Error. }
function ProcessTokenElevation(Pid: DWORD; var Elevated: Boolean; var Error: String): Boolean;
var
  Process: Longint;
begin
  Result := False;
  Elevated := True;
  Error := '';
  Process := OpenProcess($1000, False, Pid); { PROCESS_QUERY_LIMITED_INFORMATION }
  if Process = 0 then
  begin
    Error := 'OpenProcess: ' + SysErrorMessage(DLLGetLastError());
    Exit;
  end;
  try
    Result := HandleTokenElevation(Process, Elevated, Error);
  finally
    HandOffCloseHandle(Process);
  end;
end;

{ The hex digits right after "/SPAWNWND=$" at Text[At] onward ('' when none, or more than 8: a window handle is 32 bits). }
function SpawnHex(const Text: String; At: Integer): String;
begin
  Result := '';
  while (At <= Length(Text)) and (Pos(Text[At], '0123456789ABCDEF') > 0) and (Length(Result) <= 8) do
  begin
    Result := Result + Text[At];
    At := At + 1;
  end;
  if Length(Result) > 8 then Result := '';
end;

{ /SPAWNWND=$<window> read from a command line Tail (upper case) as Inno Setup itself reads its arguments (its
  GetParamStr, issrc Shared.CommonFunc.pas): any character up to a space (tabs too) ends an argument outside quotes, a
  quote only switches quoting on or off and is dropped, a backslash is an ordinary character. ParamSeen: the arguments
  holding /SPAWNWND= left among the parameters (Inno Setup takes its own switch out of them, seen on Inno Setup 6.7.3).
  Inno Setup reads every /SPAWNWND= argument (in any number form) and uses the last; here exactly one argument may hold
  /SPAWNWND= at all, and it must be /SPAWNWND=$<hex> and nothing else (Codex review 7, agy review 9 of PR #92): so
  there is never a choice, and any other form refuses. Result: 1 found (Hex), 0 none at all, -1 refused; Why says why. }
function SpawnSwitchIn(const Tail: String; ParamSeen: Integer; var Hex, Why: String): Integer;
var
  Arg, Switch, Valid: String;
  I, Seen: Integer;
  Quoted, Bad: Boolean;
begin
  Switch := '/SPAWNWND=';
  Valid := '/SPAWNWND=$';
  Seen := 0;
  Bad := False;
  Hex := '';
  Arg := '';
  Quoted := False;
  for I := 1 to Length(Tail) + 1 do
    if (I <= Length(Tail)) and (Tail[I] = '"') then Quoted := not Quoted
    else if (I > Length(Tail)) or ((Tail[I] <= ' ') and not Quoted) then
    begin
      if Pos(Switch, Arg) > 0 then
      begin
        Seen := Seen + 1;
        Hex := '';
        if Pos(Valid, Arg) = 1 then Hex := SpawnHex(Arg, Length(Valid) + 1);
        { Hidden inside another (quoted) argument, another number form, or anything after the window number: refused. }
        if (Pos(Valid, Arg) <> 1) or (Hex = '') or (Length(Arg) <> Length(Valid) + Length(Hex)) then Bad := True;
      end;
      Arg := '';
    end
    else Arg := Arg + Tail[I];
  if (Seen = 0) and (ParamSeen = 0) then
  begin
    Result := 0;
    Why := 'no /SPAWNWND seen: setup was started elevated (it has no unelevated original process)';
  end
  else if (Seen <> 1) or Bad or (ParamSeen <> 0) or (StrToIntDef('$' + Hex, 0) = 0) then
  begin
    Result := -1;
    Hex := '';
    Why := '/SPAWNWND is not there exactly once, as Inno Setup writes it';
  end
  else
  begin
    Result := 1;
    Why := '';
  end;
end;

{ How many parameters (ParamStr) hold /SPAWNWND= in any form: Inno Setup's own switch is never among them. }
function SpawnSwitchParams(): Integer;
var
  P: Integer;
begin
  Result := 0;
  for P := 1 to ParamCount do
    if Pos('/SPAWNWND=', Uppercase(ParamStr(P))) > 0 then Result := Result + 1;
end;

{ The SHA-256 of a program file, '' when it cannot be read; Error then says which file and why (for the log). }
function HandOffFileHashWhy(const Path: String; var Error: String): String;
begin
  Result := '';
  Error := '';
  if Path = '' then
  begin
    Error := 'its program file cannot be told';
    Exit;
  end;
  try
    Result := GetSHA256OfFile(Path);
  except
    Result := '';
    Error := Path + ': ' + GetExceptionMessage;
  end;
end;

function HandOffFileHash(const Path: String): String;
var
  Error: String;
begin
  Result := HandOffFileHashWhy(Path, Error);
end;

{ Inno Setup's spawn server, which ExecAsOriginalUser runs things through, checked (agy review 7 of PR #92): the window
  /SPAWNWND names (SpawnSwitchIn) and the process behind it, opened once and held while it is checked, so its process
  id cannot be used again meanwhile; once it checks out it is handed back still open (Held, HeldPid, HeldWnd: the
  caller keeps it open through the hand-off and closes it). The window must still be that process's once it is held; the process must run
  Inno Setup's own engine, byte for byte this setup's (the same SHA-256 of its program file: the unelevated engine and
  the elevated one are two copies of the same file, extracted into two different temporary folders, Codex and agy
  reviews 9), belong to the desktop's owner Owner, and have an unelevated token. False, with Why, when anything is not
  so or cannot be told. }
function SpawnServerVerified(const Owner: String; var Why: String; var Held: Longint; var HeldPid: DWORD; var HeldWnd: HWND): Boolean;
var
  Hex, Mine, Theirs, MineError, TheirError: String;
  Found: Integer;
  Handle: Longint;
  Wnd: HWND;
  Pid, Again: DWORD;
  Process, OwnProcess: Longint;
  Elevated: Boolean;
  TheirSid, TokenError: String;
begin
  Result := False;
  Held := 0;
  HeldPid := 0;
  Found := SpawnSwitchIn(Uppercase(GetCmdTail()), SpawnSwitchParams(), Hex, Why);
  if Found <> 1 then Exit;
  Handle := StrToIntDef('$' + Hex, 0);
  Wnd := Handle;
  Pid := 0;
  if (GetWindowThreadProcessId(Wnd, Pid) = 0) or (Pid = 0) or (Pid = GetCurrentProcessId()) then
  begin
    Why := 'the /SPAWNWND window is gone or unusable';
    Exit;
  end;
  { PROCESS_QUERY_LIMITED_INFORMATION and SYNCHRONIZE (to see later that it still runs). }
  Process := OpenProcess($1000 or $00100000, False, Pid);
  if Process = 0 then
  begin
    { Windows' own words: with another administrator's password typed over a standard account, Windows may refuse that
      account's process to the elevated one (agy review 12); then nothing is started, safely. }
    Why := 'setup''s original process cannot be opened (OpenProcess: ' + SysErrorMessage(DLLGetLastError()) + ')';
    Exit;
  end;
  try
    Again := 0;
    if (GetWindowThreadProcessId(Wnd, Again) = 0) or (Again <> Pid) then
    begin
      Why := 'the /SPAWNWND window changed hands';
      Exit;
    end;
    Mine := '';
    OwnProcess := OpenProcess($1000, False, GetCurrentProcessId());
    if OwnProcess <> 0 then
    try
      Mine := HandleImagePath(OwnProcess);
    finally
      HandOffCloseHandle(OwnProcess);
    end;
    Mine := HandOffFileHashWhy(Mine, MineError);
    Theirs := HandOffFileHashWhy(HandleImagePath(Process), TheirError);
    if (Mine = '') or (Theirs = '') then
    begin
      { Which file, and Windows' own words (a sharing violation, access denied), for the hand test (Sonnet review 10). }
      Why := 'the program behind the /SPAWNWND window cannot be compared with this setup''s (';
      if Theirs = '' then Why := Why + 'theirs: ' + TheirError;
      if (Theirs = '') and (Mine = '') then Why := Why + '; ';
      if Mine = '' then Why := Why + 'ours: ' + MineError;
      Why := Why + ')';
      Exit;
    end;
    if CompareText(Theirs, Mine) <> 0 then
    begin
      Why := 'the /SPAWNWND window is not this setup''s own (another program is behind it)';
      Exit;
    end;
    { The process is held open here, so this id is still that process while its account is read. }
    TheirSid := ProcessOwnerSid(Pid);
    if TheirSid = '' then
    begin
      Why := 'the account of setup''s original process cannot be told';
      Exit;
    end;
    if CompareText(TheirSid, Owner) <> 0 then
    begin
      Why := 'setup''s original process is not the desktop''s owner''s';
      Exit;
    end;
    if not HandleTokenElevation(Process, Elevated, TokenError) then
    begin
      Why := 'the rights of setup''s original process cannot be read (' + TokenError + ')';
      Exit;
    end;
    if Elevated then
    begin
      Why := 'setup''s original process is elevated';
      Exit;
    end;
    { Checked: handed back still open (the caller closes it after the hand-off), so its id stays that process's. }
    Held := Process;
    HeldPid := Pid;
    HeldWnd := Wnd;
    Why := '';
    Result := True;
  finally
    if not Result then HandOffCloseHandle(Process);
  end;
end;

{ The process ExecAsOriginalUser runs things as may be used now: the desktop's owner, unelevated. Setup elevated (as it
  always is): Inno Setup's spawn server must check out (SpawnServerVerified); without one, ExecAsOriginalUser would run
  things as this elevated process, so nothing is. Setup not elevated: it runs things as itself, so it must be the
  desktop's owner. The desktop's owner is the account that owns this session's Explorer (DesktopOwnerSid): the person
  at the screen, whom these are for; a session with none, or with two accounts' Explorers, has no such person. Checked
  again before every hand-off (agy review 7). False, logged with What, when not. Nothing is run to decide it. }
function OriginalUserIsDesktopOwner(const What: String; var Held: Longint; var HeldPid: DWORD; var HeldWnd: HWND): Boolean;
var
  Session: DWORD;
  Owner, Why, TokenError: String;
  MeElevated: Boolean;
begin
  Result := False;
  Held := 0;
  HeldPid := 0;
  Session := 0;
  Owner := '';
  Why := '';
  if ProcessIdToSessionId(GetCurrentProcessId(), Session) then Owner := DesktopOwnerSid(Session);
  if Owner = '' then
    Why := 'the desktop''s owner cannot be told'
  else if not ProcessTokenElevation(GetCurrentProcessId(), MeElevated, TokenError) then
    Why := 'setup''s own rights cannot be read (' + TokenError + ')'
  else if not MeElevated then
  begin
    if CompareText(ProcessOwnerSid(GetCurrentProcessId()), Owner) = 0 then Result := True
    else Why := 'setup runs unelevated as someone other than the desktop''s owner';
  end
  else Result := SpawnServerVerified(Owner, Why, Held, HeldPid, HeldWnd);
  if Result then Log('DESKTOP: setup''s original process is the desktop''s owner, unelevated.')
  else Log('DESKTOP: ' + Why + '; nothing started for ' + What + '.');
end;

{ Anything may be handed to the person at this desktop now (setup only; never in the uninstaller). A question only:
  the spawn server it held while checking is let go again (HandToDesktop checks and holds it for its own start). }
function DesktopHandOffAllowed(const What: String): Boolean;
var
  Held: Longint;
  HeldPid: DWORD;
  HeldWnd: HWND;
begin
  Result := False;
  if IsUninstaller() then
  begin
    Log('DESKTOP: the uninstaller hands nothing over; nothing started for ' + What + '.');
    Exit;
  end;
  Result := OriginalUserIsDesktopOwner(What, Held, HeldPid, HeldWnd);
  if Held <> 0 then HandOffCloseHandle(Held);
end;

{ Opens a page or a file, or starts a program, as the person at this desktop, through setup's verified original
  process (see the top of this file). False when nothing was started (also always in the uninstaller): the caller says
  how to do it by hand. A program is started directly (no command line interpreter). Action names it in the log. }
function HandToDesktop(const Target, Params, Action: String): Boolean;
var
  Code: Integer;
  Held: Longint;
  HeldPid, WndPid: DWORD;
  HeldWnd: HWND;
begin
  Result := False;
  if IsUninstaller() then
  begin
    Log('DESKTOP: the uninstaller hands nothing over; nothing started for ' + Action + ': ' + Target + '.');
    Exit;
  end;
  if not OriginalUserIsDesktopOwner(Action + ': ' + Target, Held, HeldPid, HeldWnd) then Exit;
  { The checked spawn server stays held from its check through the start (Codex review 11), so its process id cannot
    go to another process meanwhile; right before the start its window must still be that very process's, and the
    process still running. What remains: Inno Setup sends the start to the window itself, so a window destroyed and
    made again under the same number within this one call would get it; whatever answers must still speak Inno
    Setup's own spawn protocol. }
  try
    if Held <> 0 then
    begin
      WndPid := 0;
      if (GetWindowThreadProcessId(HeldWnd, WndPid) = 0) or (WndPid <> HeldPid) or (HandOffWaitForSingleObject(Held, 0) <> 258) then
      begin
        Log('DESKTOP: setup''s original process or its window changed since it was checked; nothing started for ' + Action + ': ' + Target + '.');
        Exit;
      end;
    end;
    Code := 0;
    try
      if Params <> '' then Result := ExecAsOriginalUser(Target, Params, ExtractFileDir(Target), SW_SHOWNORMAL, ewNoWait, Code)
      else Result := ShellExecAsOriginalUser('open', Target, '', '', SW_SHOWNORMAL, ewNoWait, Code);
    except
      { Inno Setup could not reach its original process: nothing was started, and the caller says how to do it by hand. }
      Log('DESKTOP: could not start ' + Target + ' as the desktop''s owner: ' + GetExceptionMessage);
      Result := False;
      Exit;
    end;
  finally
    if Held <> 0 then HandOffCloseHandle(Held);
  end;
  if Result then Log('DESKTOP: started as the desktop''s owner (' + Action + '): ' + Target + ' ' + Params)
  else Log('DESKTOP: could not start ' + Target + ': ' + SysErrorMessage(Code));
end;
