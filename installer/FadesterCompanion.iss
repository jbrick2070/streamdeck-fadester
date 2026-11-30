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

; The Windows 11 look (WizardStyle=modern dynamic windows11, as Fadester Suite Setup) needs Inno Setup 6.7.0 or later.
#if Ver < EncodeVer(6, 7, 0)
  #error Fadester Companion setup needs Inno Setup 6.7.0 or later.
#endif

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
; No Ready page: it only repeated the folder in a large empty box (hand test finding 5). The folder page is the last
; page before installing: its button says Install (CurPageChanged) and its sentence names that button
; (lang\companion-messages.isl). On an update Inno Setup skips the folder page; the Ready page is then the only page
; (Inno Setup ignores DisableReadyPage when no page comes before it) and its button says Install already.
DisableReadyPage=yes
PrivilegesRequired=admin
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
UninstallDisplayIcon={app}\Fadester Companion.exe
UninstallDisplayName=Fadester Companion
Compression=lzma2
SolidCompression=yes
; The Windows 11 look, light or dark as Windows is set, the same as Fadester Suite Setup, with the suite's own
; pictures (installer\art, made by make-wizard-art.py) instead of Inno Setup's box and disc (hand test finding 11):
; the suite's faders as the tall picture, the Companion's own app icon as the small one at the top right (a dark
; rounded tile, so one set serves light and dark mode). Paths are relative to this script (installer\).
WizardStyle=modern dynamic windows11
SetupIconFile=..\tourbox\panel\fadester.ico
WizardImageFile=art\wizard-100.png,art\wizard-125.png,art\wizard-150.png,art\wizard-175.png,art\wizard-200.png,art\wizard-225.png,art\wizard-250.png
WizardSmallImageFile=art\companion-small-100.png,art\companion-small-125.png,art\companion-small-150.png,art\companion-small-175.png,art\companion-small-200.png,art\companion-small-225.png,art\companion-small-250.png
WizardImageFileDynamicDark=art\wizard-dark-100.png,art\wizard-dark-125.png,art\wizard-dark-150.png,art\wizard-dark-175.png,art\wizard-dark-200.png,art\wizard-dark-225.png,art\wizard-dark-250.png
WizardSmallImageFileDynamicDark=art\companion-small-100.png,art\companion-small-125.png,art\companion-small-150.png,art\companion-small-175.png,art\companion-small-200.png,art\companion-small-225.png,art\companion-small-250.png
; The pictures are transparent: "none" keeps that, so the page's own colour shows around them (no box).
WizardImageBackColor=none
WizardImageBackColorDynamicDark=none
WizardSmallImageBackColor=none
WizardSmallImageBackColorDynamicDark=none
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
; Every English entry is en.-prefixed: an entry without a prefix applies to every language and hides the translations.
en.OpenCompanion=Open Fadester Companion
; The shortcut before the help home (up to 1.5.2): its old name, so an update removes it.
en.IconGuide=Fadester Companion quick guide
en.IconHelp=Fadester Companion Help
en.HelpLink=Help
en.VjsterOpenFailed=The browser could not be opened. Open this page yourself: %1
en.StopCompanionRunning=Fadester Companion is running. Right-click the Fadester Companion icon in the notification area beside the clock, choose Quit Fadester Companion, then run setup again.
en.ClosingCompanion=Fadester Companion is open. Click OK to close it and go on: its controls stop and the app quits. Click Cancel to leave it open; nothing is changed.
en.CompanionCheckFailed=Windows could not say whether Fadester Companion is still running, so nothing was changed. Right-click the Fadester Companion icon in the notification area beside the clock, choose Quit Fadester Companion, then try again.
en.CompanionLeftOpen=Setup stopped because you chose to leave Fadester Companion open. Nothing was changed. Run setup again when you are ready to close it.
en.CompanionStillRunning=Fadester Companion could not be closed, so nothing was removed. Right-click the Fadester Companion icon in the notification area beside the clock, choose Quit Fadester Companion, then uninstall again.

[Messages]
#include "lang\companion-messages.isl"

[Files]
Source: "{#CompanionSource}\*"; DestDir: "{app}"; Flags: ignoreversion recursesubdirs createallsubdirs
; This build's panel, to ask a running Companion to quit before files are replaced (CloseCompanion). Not installed.
Source: "{#CompanionSource}\Fadester Companion.exe"; DestDir: "{tmp}"; DestName: "quit-helper.exe"; Flags: dontcopy

[Icons]
Name: "{group}\Fadester Companion"; Filename: "{app}\Fadester Companion.exe"
Name: "{group}\{cm:IconHelp}"; Filename: "{app}\START-HERE.html"

[Run]
Filename: "{app}\Fadester Companion.exe"; Description: "{cm:OpenCompanion}"; Flags: nowait postinstall skipifsilent runasoriginaluser

[InstallDelete]
; Files of an install made before the rename (0.1.3 and earlier).
Type: files; Name: "{app}\Fadester for TourBox.exe"
Type: files; Name: "{app}\FadesterTourBoxBridge.exe"
; The quick guide's shortcut, now Help (1.6.0): its English name (every language up to 0.1.17) and its translated one.
Type: files; Name: "{group}\Fadester Companion quick guide.lnk"
Type: files; Name: "{group}\{cm:IconGuide}.lnk"
; Its translated names, also when this install runs in another language than the last one (UTF-8, so in an .isl).
#include "lang\old-guide-shortcuts.isl"
; The offline quick guides up to 1.5.2 and their generator, replaced by {app}\help and START-HERE.html (1.6.0):
; exactly the files those versions put there (tourbox\guide in every release tag), then the folders if empty.
Type: files; Name: "{app}\guide\de.html"
Type: files; Name: "{app}\guide\es.html"
Type: files; Name: "{app}\guide\fr.html"
Type: files; Name: "{app}\guide\it.html"
Type: files; Name: "{app}\guide\ja.html"
Type: files; Name: "{app}\guide\ko.html"
Type: files; Name: "{app}\guide\nl.html"
Type: files; Name: "{app}\guide\pt-BR.html"
Type: files; Name: "{app}\guide\ru.html"
Type: files; Name: "{app}\guide\tr.html"
Type: files; Name: "{app}\guide\zh-CN.html"
Type: files; Name: "{app}\guide\zh-TW.html"
Type: files; Name: "{app}\guide\quickstart.css"
Type: dirifempty; Name: "{app}\guide"
Type: files; Name: "{app}\source\tourbox\guide\de.html"
Type: files; Name: "{app}\source\tourbox\guide\es.html"
Type: files; Name: "{app}\source\tourbox\guide\fr.html"
Type: files; Name: "{app}\source\tourbox\guide\it.html"
Type: files; Name: "{app}\source\tourbox\guide\ja.html"
Type: files; Name: "{app}\source\tourbox\guide\ko.html"
Type: files; Name: "{app}\source\tourbox\guide\nl.html"
Type: files; Name: "{app}\source\tourbox\guide\pt-BR.html"
Type: files; Name: "{app}\source\tourbox\guide\ru.html"
Type: files; Name: "{app}\source\tourbox\guide\tr.html"
Type: files; Name: "{app}\source\tourbox\guide\zh-CN.html"
Type: files; Name: "{app}\source\tourbox\guide\zh-TW.html"
Type: files; Name: "{app}\source\tourbox\guide\quickstart.css"
Type: dirifempty; Name: "{app}\source\tourbox\guide"
Type: files; Name: "{app}\source\tourbox\make-guide.cjs"

[UninstallDelete]
; Only files the app itself may leave in its own folder. %LOCALAPPDATA%\FadesterTourBox (settings, logs) is kept.
Type: filesandordirs; Name: "{app}\vjster"

[Code]
{ With no Ready page, the folder page is the last one before installing: its button says Install (Inno Setup does not
  change it by itself). The close prompt (PrepareToInstall) still comes only after Install is clicked. }
{ One Help link in the wizard's bottom bar, on every page, left-aligned opposite the buttons (help everywhere, design
  v2, A4): Fadester Help's start page in setup's language, opened as the person signed in. }
procedure HelpLinkClick(Sender: TObject; const Link: string; LinkType: TSysLinkType);
var
  Code: Integer;
  Lang, Url: String;
begin
  Lang := ActiveLanguage();
  if Lang = 'ptbr' then Lang := 'pt-BR'
  else if Lang = 'zhcn' then Lang := 'zh-CN'
  else if Lang = 'zhtw' then Lang := 'zh-TW';
  Url := 'https://jbrick2070.github.io/streamdeck-fadester/help/' + Lang + '/index.html';
  if not ShellExecAsOriginalUser('open', Url, '', '', SW_SHOWNORMAL, ewNoWait, Code) then
  begin
    Log('HELP: could not open the browser: ' + SysErrorMessage(Code));
    SuppressibleMsgBox(FmtMessage(CustomMessage('VjsterOpenFailed'), [Url]), mbError, MB_OK, IDOK);
  end;
end;

procedure InitializeWizard();
var
  HelpLink: TNewLinkLabel;
begin
  HelpLink := TNewLinkLabel.Create(WizardForm);
  HelpLink.Parent := WizardForm;
  HelpLink.AutoSize := True;
  HelpLink.Caption := '<a id="help">' + CustomMessage('HelpLink') + '</a>';
  HelpLink.UseVisualStyle := HighContrastActive;
  HelpLink.OnLinkClick := @HelpLinkClick;
  { As far from the left edge as the Cancel button is from the right one, centred on the button row. }
  HelpLink.Left := WizardForm.ClientWidth - (WizardForm.CancelButton.Left + WizardForm.CancelButton.Width);
  HelpLink.Top := WizardForm.CancelButton.Top + (WizardForm.CancelButton.Height - HelpLink.Height) div 2;
  HelpLink.Anchors := [akLeft, akBottom];
end;

procedure CurPageChanged(CurPageID: Integer);
begin
  if (CurPageID = wpSelectDir) or (CurPageID = wpReady) then
    WizardForm.NextButton.Caption := SetupMessage(msgButtonInstall)
  else if CurPageID = wpFinished then
    WizardForm.NextButton.Caption := SetupMessage(msgButtonFinish)
  else
    WizardForm.NextButton.Caption := SetupMessage(msgButtonNext);
end;

{ The Companion's processes whose program is in Dir (the app, its engine, the T-bar helper, and the names used up to
  0.1.3), compared by their full folder, so a ZIP copy elsewhere or the Store copy never counts. With EndThem, each is
  ended. Returns how many there were, or -1 when Windows could not list them (never read as "none running"). }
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
    Result := -1;
  end;
end;

{ Waits up to Ms for no Companion process to be left in Dir, and to stay so for a full second (five looks 250 ms
  apart, the first and the last 1000 ms apart): a process that is started again as soon as it ends counts as still
  running. }
function CompanionGoneFrom(const Dir: String; Ms: Integer): Boolean;
var
  Waited, Quiet: Integer;
begin
  Waited := 0;
  Quiet := 0;
  Result := False;
  while Waited <= Ms + 1250 do
  begin
    if CompanionProcessesIn(Dir, False) = 0 then Quiet := Quiet + 1 else Quiet := 0;
    if Quiet >= 5 then
    begin
      Result := True;
      Exit;
    end;
    if (Quiet = 0) and (Waited >= Ms) then Exit;
    Sleep(250);
    Waited := Waited + 250;
  end;
end;

const
  CloseDone = 0;      { nothing of the Companion runs from Dir }
  CloseRunning = 1;   { something still runs from Dir }
  CloseCancelled = 2; { the person chose to leave it open }
  CloseUnchecked = 3; { Windows could not list the running programs }

{ Closes the Companion running from Dir (hand test 2026-11-27, findings 15 and 18). Helper is a panel that knows
  "--quit Dir": it asks the panel there to quit as Quit in its icon's menu does (it stops the controls, lets an action
  under way finish, cancels a T-bar sweep, and ends) and waits for it. It runs as this setup's own account: the panel
  lets administrators signal it, so an uninstall elevated with another administrator's account reaches it too (not yet
  tried on a PC with two accounts). A panel from before this change (1.5.2 and earlier) does not hear that; whatever
  still runs from Dir is then ended, without the engine's own stop (installer/README.md). An interactive run asks first
  (OK closes it, Cancel leaves it and changes nothing); a silent run asks nothing. BREAK_CLOSE_GUARD (CI's mutation run)
  closes nothing and says all is well. }
function CloseCompanion(const Dir, Helper: String; Silent: Boolean): Integer;
var
  Code, Found: Integer;
  Started: Boolean;
  Arg: String;
begin
#ifdef BREAK_CLOSE_GUARD
  Result := CloseDone;
  Exit;
#endif
  Found := CompanionProcessesIn(Dir, False);
  if Found = 0 then begin Result := CloseDone; Exit; end;
  { Unchecked: stop straight away, without asking or closing anything, so "nothing was changed" stays true. }
  if Found < 0 then
  begin
    Log('CLOSE-COMPANION: could not be checked; nothing closed');
    Result := CloseUnchecked;
    Exit;
  end;
  Log('CLOSE-COMPANION: Fadester Companion is running from ' + Dir);
  if (not Silent) and (MsgBox(CustomMessage('ClosingCompanion'), mbConfirmation, MB_OKCANCEL) <> IDOK) then
  begin
    Log('CLOSE-COMPANION: left open at the person''s choice');
    Result := CloseCancelled;
    Exit;
  end;
  if FileExists(Helper) then
  begin
    { A drive root keeps its backslash: doubled, so it does not escape the closing quote. }
    Arg := RemoveBackslashUnlessRoot(Dir);
    if Copy(Arg, Length(Arg), 1) = '\' then Arg := Arg + '\';
    Started := Exec(Helper, '--quit "' + Arg + '"', '', SW_HIDE, ewWaitUntilTerminated, Code);
    if Started then Log('CLOSE-COMPANION: asked it to quit (exit ' + IntToStr(Code) + ')')
    else Log('CLOSE-COMPANION: could not ask it to quit: ' + SysErrorMessage(Code));
  end;
  if CompanionGoneFrom(Dir, 5000) then Result := CloseDone
  else
  begin
    Log('CLOSE-COMPANION: still running, ending what is left');
    CompanionProcessesIn(Dir, True);
    if CompanionGoneFrom(Dir, 5000) then Result := CloseDone else Result := CloseRunning;
  end;
  if (Result = CloseRunning) and (CompanionProcessesIn(Dir, False) < 0) then Result := CloseUnchecked;
  if Result = CloseDone then Log('CLOSE-COMPANION: closed')
  else if Result = CloseUnchecked then Log('CLOSE-COMPANION: could not be checked')
  else Log('CLOSE-COMPANION: still running');
end;

function PrepareToInstall(var NeedsRestart: Boolean): String;
var
  Dir: String;
  Closed: Integer;
begin
  Result := '';
  Dir := ExpandConstant('{app}');
  if CompanionProcessesIn(Dir, False) = 0 then Exit;
  ExtractTemporaryFile('quit-helper.exe');
  Closed := CloseCompanion(Dir, ExpandConstant('{tmp}\quit-helper.exe'), WizardSilent);
  if Closed = CloseUnchecked then Result := CustomMessage('CompanionCheckFailed')
  else if Closed = CloseCancelled then Result := CustomMessage('CompanionLeftOpen')
  else if Closed <> CloseDone then Result := CustomMessage('StopCompanionRunning');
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

{ The uninstall closes the app here, before anything is done, silent or not: InitializeUninstall returning False is
  the documented way to stop it ("Return False to abort Uninstall"), with a non-zero exit code and nothing removed (up
  to 1.5.2 it was how a running app stopped the uninstall, exit 1, hand test 2026-11-27 finding 15). CI proves the
  silent case (installer/tests/Test-Suite.ps1, companion-stuck). It runs before Inno's own "Are you sure" question, so
  an interactive run that is then answered No has still closed the app (it says so first, ClosingCompanion); a later
  step was not used because Inno documents no way for it to stop the uninstall before files go. }
function InitializeUninstall(): Boolean;
var
  Closed: Integer;
begin
  Result := True;
  Closed := CloseCompanion(ExpandConstant('{app}'), ExpandConstant('{app}\Fadester Companion.exe'), UninstallSilent);
  if Closed <> CloseDone then
  begin
    Log('CLOSE-COMPANION: uninstall stopped, nothing removed');
    if (not UninstallSilent) and (Closed = CloseRunning) then MsgBox(CustomMessage('CompanionStillRunning'), mbError, MB_OK);
    if (not UninstallSilent) and (Closed = CloseUnchecked) then MsgBox(CustomMessage('CompanionCheckFailed'), mbError, MB_OK);
    Result := False;
  end;
end;

procedure CurUninstallStepChanged(CurUninstallStep: TUninstallStep);
begin
  if CurUninstallStep = usPostUninstall then RemoveSignInStart();
end;
