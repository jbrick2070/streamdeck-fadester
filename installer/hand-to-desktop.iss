{ Opening a page or starting a program as the person at this desktop, verified. Included in the [Code] of
  FadesterSuite.iss and FadesterCompanion.iss (one copy, so the two decide alike). The including script defines, before
  this file: DesktopOwnerSid (the account that owns this session's desktop), ProcessOwnerSid, GetCurrentProcessId,
  ProcessIdToSessionId, AttributesSafe (no junction or link), and the ISPP defines HandOffName (the start of the
  name of this setup's shortcut folders in the temp folder) and HandOffTitle (the shortcut's description). }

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

var
  { This run's own shortcut folder in the temp folder, made when the first shortcut is needed ('' until then). }
  HandOffDir: String;

{ A name nobody can guess beforehand: a GUID from Windows, or, if that cannot be had, this process, the time to the
  millisecond and two random numbers. }
function HandOffToken(): String;
var
  TypeLib: Variant;
  Guid: String;
begin
  Result := '';
  try
    TypeLib := CreateOleObject('Scriptlet.TypeLib');
    Guid := TypeLib.GUID;
    Result := Copy(Guid, 2, 36);
  except
    Result := '';
  end;
  if Length(Result) <> 36 then
    Result := IntToStr(GetCurrentProcessId()) + '-' + GetDateTimeString('yyyymmddhhnnsszzz', #0, #0) + '-' + IntToStr(Random(1000000000)) +
      '-' + IntToStr(Random(1000000000));
end;

{ This run's shortcut folder: a fresh one with an unpredictable name in this account's temp folder (Explorer, as the
  desktop's owner, must read the shortcut there), made once per run. CreateDir fails when anything of that name is
  there already, and the folder must be no junction or link, so nothing planted beforehand is ever written through.
  '' when it cannot be made. }
function HandOffFolder(): String;
var
  Dir: String;
begin
  Result := HandOffDir;
  if Result <> '' then Exit;
  Dir := AddBackslash(GetTempDir()) + '{#HandOffName} ' + HandOffToken();
  if not CreateDir(Dir) or not AttributesSafe(Dir) then
  begin
    Log('DESKTOP: could not make a fresh folder for the shortcut: ' + Dir);
    Exit;
  end;
  HandOffDir := Dir;
  Result := Dir;
end;

{ Earlier runs' shortcut folders (kept so Explorer, which starts on its own time, can still read the shortcut: Codex
  review 6) are deleted at the next start of setup or the uninstaller: their shortcuts, then the folder; a folder that
  is a junction or link is left alone. The shortcuts Fadester Companion's setup left right in the temp folder up to
  its first 1.6.0 builds too. }
procedure CleanHandOffLinks();
var
  Rec, Inner: TFindRec;
  Dir, Sub: String;
begin
  Dir := AddBackslash(GetTempDir());
  DeleteFile(Dir + 'Fadester Companion setup start.lnk');
  if FindFirst(Dir + 'Fadester Companion hand-off *.lnk', Rec) then
  try
    repeat
      if ((Rec.Attributes and FILE_ATTRIBUTE_DIRECTORY) = 0) and DeleteFile(Dir + Rec.Name) then
        Log('DESKTOP: deleted the earlier shortcut ' + Rec.Name);
    until not FindNext(Rec);
  finally
    FindClose(Rec);
  end;
  if FindFirst(Dir + '{#HandOffName} *', Rec) then
  try
    repeat
      Sub := Dir + Rec.Name;
      if ((Rec.Attributes and FILE_ATTRIBUTE_DIRECTORY) <> 0) and AttributesSafe(Sub) then
      begin
        if FindFirst(Sub + '\*.lnk', Inner) then
        try
          repeat
            DeleteFile(Sub + '\' + Inner.Name);
          until not FindNext(Inner);
        finally
          FindClose(Inner);
        end;
        if RemoveDir(Sub) then Log('DESKTOP: deleted an earlier run''s shortcut folder ' + Rec.Name);
      end;
    until not FindNext(Rec);
  finally
    FindClose(Rec);
  end;
end;

{ Opens a page or a file, or starts a program, in the desktop user's own, unelevated shell, verified (Codex review 5):
  only when setup (or the uninstaller) runs as the very account that owns this session's desktop and that desktop is
  not itself elevated. Then Explorer, started with the target, hands it to the running desktop shell, which opens it
  as that person, unelevated (a program with arguments goes through a shortcut in this run's own folder, since
  Explorer passes no arguments). Run with another account's password, from an elevated desktop, or when the desktop's
  owner cannot be told, nothing is started (it would run as an administrator, or as the wrong person): False, and the
  caller says how to do it by hand. ShellExecAsOriginalUser is not used: the account that started setup can itself be
  an elevated or another administrator's (Inno Setup's own help on runasoriginaluser). Each shortcut has a name of its
  own, so two actions never share one, and it is kept until the next run (CleanHandOffLinks): both finish-page
  actions ticked start two Explorers at once (Codex review 6). Action names the action in the log. }
function HandToDesktop(const Target, Params, Action: String): Boolean;
var
  Code: Integer;
  Dir, Link, What: String;
begin
  Result := False;
  if not RunsAsDesktopOwner() then
  begin
    Log('DESKTOP: setup does not run as the desktop''s owner (or it cannot be told); nothing started for ' + Action + ': ' + Target + '.');
    Exit;
  end;
  if DesktopRunsElevated(ProcessOwnerSid(GetCurrentProcessId())) then
  begin
    Log('DESKTOP: the desktop itself runs elevated (UAC off, or the built-in Administrator); nothing started for ' + Action + ': ' + Target + '.');
    Exit;
  end;
  What := Target;
  if Params <> '' then
  begin
    Dir := HandOffFolder();
    if Dir = '' then Exit;
    Link := Dir + '\' + HandOffToken() + '.lnk';
    try
      What := CreateShellLink(Link, '{#HandOffTitle}', Target, Params, ExtractFileDir(Target), '', 0, SW_SHOWNORMAL);
    except
      Log('DESKTOP: could not make a shortcut for ' + Target + ': ' + GetExceptionMessage);
      Exit;
    end;
  end;
  Result := Exec(ExpandConstant('{win}\explorer.exe'), '"' + What + '"', '', SW_SHOWNORMAL, ewNoWait, Code);
  if Result then Log('DESKTOP: handed to the desktop''s Explorer (' + Action + '): ' + Target + ' ' + Params)
  else Log('DESKTOP: Explorer could not be started: ' + SysErrorMessage(Code));
end;
