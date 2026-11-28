; Fadester Companion standalone installer (Windows x64). Built by installer\build-suite.ps1 from a finished
; tourbox\build.ps1 run. Its own AppId gives it its own entry in Windows Installed apps, separate from the
; Microsoft Store edition (Fluxxuuss.FadesterCompanion) and from the Fadester Suite Setup.
; The app is "Fadester Companion.exe" with its engine "FadesterCompanionBridge.exe". Up to 0.1.3 they were named
; "Fadester for TourBox.exe" and "FadesterTourBoxBridge.exe": setup still looks for those when it checks that the app is
; closed, and removes them on an update, so one install never holds both names.
; Settings live in %LOCALAPPDATA%\FadesterTourBox and are never removed by uninstall (the Microsoft Store copy may use them).
; A Companion running from this install's folder is closed before files are replaced or removed (CloseCompanion): asked
; to quit with "Fadester Companion.exe --quit <folder>", the same Quit as its icon's menu, then, as a last resort, any of
; its processes still running from that folder are ended. A ZIP copy elsewhere and the Store copy are left alone.
; "Open when I sign in" (the app's own tick box) is one value under a user's Run key; uninstall removes it for every
; signed-in user whose value starts this install's program (RemoveSignInStart), so no dead start-up entry is left.

#ifndef CompanionVersion
  #error Pass /DCompanionVersion, /DCompanionAppId and /DCompanionSource (build-suite.ps1 does).
#endif

[Setup]
AppId={{{#CompanionAppId}}
AppName=Fadester Companion
AppVersion={#CompanionVersion}
AppVerName=Fadester Companion {#CompanionVersion}
AppPublisher=Jeffrey Brick
AppPublisherURL=https://github.com/jbrick2070/streamdeck-fadester
DefaultDirName={autopf}\Fadester Companion
DefaultGroupName=Fadester Companion
DisableProgramGroupPage=yes
PrivilegesRequired=admin
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
UninstallDisplayIcon={app}\Fadester Companion.exe
UninstallDisplayName=Fadester Companion
Compression=lzma2
SolidCompression=yes
WizardStyle=modern
; No AppMutex: Inno Setup checks it before [Code] can close the app, so a silent uninstall stopped there with exit 1
; (hand test 2026-11-27, finding 15), and the panel's mutex is shared with the ZIP and Store copies. CloseCompanion
; closes this folder's copy instead. Restart Manager stays off: its close would only hide the window to the tray.
CloseApplications=no
; The Windows display language when it is one of the suite's 13, else English (the first language listed). "no":
; never a language question; "auto" would ask on a Windows whose language is none of the 13.
ShowLanguageDialog=no
#ifdef SIGN
SignTool=fadester
#endif

[Languages]
#include "lang\languages.iss"

[CustomMessages]
; English. The other 12 languages are in installer\lang\<code>.isl, shared with FadesterSuite.iss.
OpenCompanion=Open Fadester Companion
IconGuide=Fadester Companion quick guide
StopCompanionRunning=Fadester Companion is running. Click Stop in Fadester Companion and close its window (or choose Quit from its icon beside the clock), then run setup again.
ClosingCompanion=Fadester Companion is open. It is closed now: its controls stop and the app quits.
CompanionStillRunning=Fadester Companion could not be closed, so nothing was removed. Right-click the Fadester Companion icon in the notification area beside the clock, choose Quit Fadester Companion, then uninstall again.

[Files]
Source: "{#CompanionSource}\*"; DestDir: "{app}"; Flags: ignoreversion recursesubdirs createallsubdirs
; This build's panel, to ask a running Companion to quit before files are replaced (CloseCompanion). Not installed.
Source: "{#CompanionSource}\Fadester Companion.exe"; DestDir: "{tmp}"; DestName: "quit-helper.exe"; Flags: dontcopy

[Icons]
Name: "{group}\Fadester Companion"; Filename: "{app}\Fadester Companion.exe"
Name: "{group}\{cm:IconGuide}"; Filename: "{app}\START-HERE.html"

[Run]
Filename: "{app}\Fadester Companion.exe"; Description: "{cm:OpenCompanion}"; Flags: nowait postinstall skipifsilent runasoriginaluser

[InstallDelete]
; Files of an install made before the rename (0.1.3 and earlier).
Type: files; Name: "{app}\Fadester for TourBox.exe"
Type: files; Name: "{app}\FadesterTourBoxBridge.exe"
; The guide's shortcut had its English name in every language up to 0.1.17.
Type: files; Name: "{group}\Fadester Companion quick guide.lnk"; Check: GuideNameTranslated

[UninstallDelete]
; Only files the app itself may leave in its own folder. %LOCALAPPDATA%\FadesterTourBox (settings, logs) is kept.
Type: filesandordirs; Name: "{app}\vjster"

[Code]
function GuideNameTranslated(): Boolean;
begin
  Result := CustomMessage('IconGuide') <> 'Fadester Companion quick guide';
end;

{ The Companion's processes whose program is in Dir (the app, its engine, the T-bar helper, and the names used up to
  0.1.3), compared by their full folder, so a ZIP copy elsewhere or the Store copy never counts. With EndThem, each is
  ended. Returns how many there were. }
function CompanionProcessesIn(const Dir: String; EndThem: Boolean): Integer;
var
  Locator, Service, Found, Item: Variant;
  I: Integer;
  Path: String;
begin
  Result := 0;
  try
    Locator := CreateOleObject('WbemScripting.SWbemLocator');
    Service := Locator.ConnectServer('.', 'root\CIMV2');
    Found := Service.ExecQuery('SELECT ProcessId, ExecutablePath FROM Win32_Process WHERE Name = ''Fadester Companion.exe'''
      + ' OR Name = ''FadesterCompanionBridge.exe'' OR Name = ''FadesterNativeSlider.exe'''
      + ' OR Name = ''Fadester for TourBox.exe'' OR Name = ''FadesterTourBoxBridge.exe''');
    for I := 0 to Found.Count - 1 do
    begin
      Item := Found.ItemIndex(I);
      if VarIsNull(Item.ExecutablePath) then Path := '' else Path := Item.ExecutablePath;
      if (Path <> '') and (CompareText(RemoveBackslashUnlessRoot(ExtractFileDir(Path)), RemoveBackslashUnlessRoot(Dir)) = 0) then
      begin
        Result := Result + 1;
        if EndThem then
        begin
          Log('CLOSE-COMPANION: ending ' + Path);
          try
            Item.Terminate();
          except
            Log('CLOSE-COMPANION: could not end it: ' + GetExceptionMessage);
          end;
        end;
      end;
    end;
  except
    Log('CLOSE-COMPANION: could not list running processes: ' + GetExceptionMessage);
  end;
end;

{ Waits up to Ms for no Companion process to be left in Dir, and to stay so for a second (four looks 250 ms apart):
  a process that is started again as soon as it ends counts as still running. }
function CompanionGoneFrom(const Dir: String; Ms: Integer): Boolean;
var
  Waited, Quiet: Integer;
begin
  Waited := 0;
  Quiet := 0;
  Result := False;
  while Waited <= Ms + 1000 do
  begin
    if CompanionProcessesIn(Dir, False) = 0 then Quiet := Quiet + 1 else Quiet := 0;
    if Quiet >= 4 then
    begin
      Result := True;
      Exit;
    end;
    if (Quiet = 0) and (Waited >= Ms) then Exit;
    Sleep(250);
    Waited := Waited + 250;
  end;
end;

{ Closes the Companion running from Dir (hand test 2026-11-27, findings 15 and 18). Helper is a panel that knows
  "--quit Dir": it asks the panel there to quit as Quit in its icon's menu does (it stops the controls, ends the engine
  if it does not stop, and ends) and waits for it. A panel from before this change (1.5.2 and earlier) does not hear
  that; whatever still runs from Dir is then ended, without the engine's own stop, so a T-bar sweep that engine owned at
  that moment is not cancelled (installer/README.md). An interactive run says so first; a silent run asks nothing.
  True when nothing is left running there. BREAK_CLOSE_GUARD (CI's mutation run) closes nothing and says all is well. }
function CloseCompanion(const Dir, Helper: String; Silent, AsOriginalUser: Boolean): Boolean;
var
  Code: Integer;
  Started: Boolean;
begin
#ifdef BREAK_CLOSE_GUARD
  Result := True;
  Exit;
#endif
  Result := CompanionProcessesIn(Dir, False) = 0;
  if Result then Exit;
  Log('CLOSE-COMPANION: Fadester Companion is running from ' + Dir);
  if not Silent then MsgBox(CustomMessage('ClosingCompanion'), mbInformation, MB_OK);
  if FileExists(Helper) then
  begin
    if AsOriginalUser then
      Started := ExecAsOriginalUser(Helper, '--quit "' + RemoveBackslashUnlessRoot(Dir) + '"', '', SW_HIDE, ewWaitUntilTerminated, Code)
    else
      Started := Exec(Helper, '--quit "' + RemoveBackslashUnlessRoot(Dir) + '"', '', SW_HIDE, ewWaitUntilTerminated, Code);
    if Started then Log('CLOSE-COMPANION: asked it to quit (exit ' + IntToStr(Code) + ')')
    else Log('CLOSE-COMPANION: could not ask it to quit: ' + SysErrorMessage(Code));
  end;
  Result := CompanionGoneFrom(Dir, 5000);
  if not Result then
  begin
    Log('CLOSE-COMPANION: still running, ending what is left');
    CompanionProcessesIn(Dir, True);
    Result := CompanionGoneFrom(Dir, 5000);
  end;
  if Result then Log('CLOSE-COMPANION: closed') else Log('CLOSE-COMPANION: still running');
end;

function PrepareToInstall(var NeedsRestart: Boolean): String;
var
  Dir: String;
begin
  Result := '';
  Dir := ExpandConstant('{app}');
  if CompanionProcessesIn(Dir, False) = 0 then Exit;
  ExtractTemporaryFile('quit-helper.exe');
  if not CloseCompanion(Dir, ExpandConstant('{tmp}\quit-helper.exe'), WizardSilent, True) then
    Result := CustomMessage('StopCompanionRunning');
end;

{ The app's "Open when I sign in" value, and Windows' own switch for it, for every user whose settings are loaded now
  (the signed-in person, and the administrator when uninstall was elevated with another account). Only a value that
  starts this install's program is removed: a copy unpacked from the ZIP elsewhere keeps its own. A user who is not
  signed in keeps a value that starts nothing; the app corrects or removes nothing for them, and Windows ignores it. }
procedure RemoveSignInStart();
var
  Names: TArrayOfString;
  I: Integer;
  Value, Mine: String;
begin
  Mine := Uppercase(ExpandConstant('{app}\Fadester Companion.exe'));
  if not RegGetSubkeyNames(HKEY_USERS, '', Names) then Exit;
  for I := 0 to GetArrayLength(Names) - 1 do
    if (Pos('_Classes', Names[I]) = 0) and
       RegQueryStringValue(HKEY_USERS, Names[I] + '\Software\Microsoft\Windows\CurrentVersion\Run', 'Fadester Companion', Value) and
       (Pos(Mine, Uppercase(Value)) > 0) then
    begin
      RegDeleteValue(HKEY_USERS, Names[I] + '\Software\Microsoft\Windows\CurrentVersion\Run', 'Fadester Companion');
      RegDeleteValue(HKEY_USERS, Names[I] + '\Software\Microsoft\Windows\CurrentVersion\Explorer\StartupApproved\Run', 'Fadester Companion');
    end;
end;

{ A silent uninstall closes the app here, before anything is done: InitializeUninstall returning False is the
  documented way to stop with a non-zero exit code and nothing removed (up to 1.5.2 it was how a running app stopped
  the uninstall, exit 1, hand test 2026-11-27 finding 15), and a silent run has no confirmation to wait for. CI proves
  it (installer/tests/Test-Suite.ps1, companion-stuck). An interactive one closes it after Inno's own confirmation
  (CurUninstallStepChanged), so a person who then says No has not lost the app. }
function InitializeUninstall(): Boolean;
begin
  Result := True;
  if UninstallSilent and not CloseCompanion(ExpandConstant('{app}'), ExpandConstant('{app}\Fadester Companion.exe'), True, False) then
  begin
    Log('CLOSE-COMPANION: uninstall stopped, nothing removed');
    Result := False;
  end;
end;

procedure CurUninstallStepChanged(CurUninstallStep: TUninstallStep);
begin
  { After the confirmation, before any file goes: the app in this folder is closed, so nothing is left behind in use
    (a silent run already did this in InitializeUninstall, and finds nothing here). If it cannot be closed, the person
    is told how to quit it and Abort ends the uninstall from this step, which Inno documents as stopping it. }
  if CurUninstallStep = usUninstall then
    if not CloseCompanion(ExpandConstant('{app}'), ExpandConstant('{app}\Fadester Companion.exe'), UninstallSilent, False) then
    begin
      Log('CLOSE-COMPANION: uninstall stopped, nothing removed');
      if not UninstallSilent then MsgBox(CustomMessage('CompanionStillRunning'), mbError, MB_OK);
      Abort;
    end;
  if CurUninstallStep = usPostUninstall then RemoveSignInStart();
end;
