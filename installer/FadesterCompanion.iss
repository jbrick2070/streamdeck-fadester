; Fadester Companion standalone installer (Windows x64). Built by installer\build-suite.ps1 from a finished
; tourbox\build.ps1 run. Its own AppId gives it its own entry in Windows Installed apps, separate from the
; Microsoft Store edition (Fluxxuuss.FadesterCompanion) and from the Fadester Suite Setup.
; The app is "Fadester Companion.exe" with its engine "FadesterCompanionBridge.exe". Up to 0.1.3 they were named
; "Fadester for TourBox.exe" and "FadesterTourBoxBridge.exe": setup still looks for those when it checks that the app is
; closed, and removes them on an update, so one install never holds both names.
; Settings live in %LOCALAPPDATA%\FadesterTourBox. They are kept unless the person at the screen ticks "Also delete
; Fadester Companion's settings" in the uninstall window and approves it once more (as in Fadester Suite Setup); a quiet
; uninstall never deletes them, and they are never offered when the Microsoft Store edition (which uses the same
; folder) is installed for that person, or when the uninstaller runs with another account's password.
; A Companion running from this install's folder is closed before files are replaced or removed (CloseCompanion): asked
; to quit with "Fadester Companion.exe --quit <folder>", the same Quit as its icon's menu, then, as a last resort, any of
; its processes still running from that folder are ended. A ZIP copy elsewhere and the Store copy are left alone.
; "Open when I sign in" (the app's own tick box) is one value under a user's Run key; uninstall removes it for every
; signed-in user whose value starts this install's program (RemoveSignInStart), so no dead start-up entry is left.
;
; What a person sees (parity with Fadester Suite Setup, release-drafts plan companion-setup-parity.md):
; - The title "Fadester Companion Setup <version>" (lang\companion-messages.isl), the Windows 11 look, Help bottom left
;   on every page (setup.html#companion-setup in setup's language, as the signed-in person).
; - First install: the folder page (its button says Install). Update: one page that says which version it updates
;   ("updates your 1.5.2 to 1.6.0"), or that the same or a newer one is installed (ReadyText).
; - While it installs: one steady line, "Installing Fadester Companion <version>...", and Inno Setup's bar.
; - The last page: what was installed and the next step; "Open Fadester Companion" (ticked: Finish starts it as the
;   signed-in person, in setup's language); on a first install with Chrome or Edge found, "Add VJster to Chrome" (or
;   Edge), ticked: Finish opens VJster's Chrome Web Store page and the Companion starts in the notification area
;   (--after-setup), so it does not cover that page. Never a registry entry for Chrome.
; - Never beside the Microsoft Store edition (STORE-EDITION): setup stops before any page, with Suite Setup's sentence.
; - Uninstall from Installed apps (/SILENT /FADESTERUI on the entry, as Fadester Suite): one window of setup's own,
;   "Remove Fadester Companion" (what goes, that a running Companion is closed first, the settings box), Help bottom
;   left, Remove / Cancel; the settings approval (Delete settings and remove / Go back / Cancel); each step named with
;   "k of N"; one closing window with Help. A quiet uninstall (Suite Setup's, a tool's) is as before: no window, the
;   Companion closed, settings kept.
; Log markers: STORE-EDITION, CLOSE-COMPANION, COMPANION, VJSTER-STORE, HELP, UNINSTALL, UNINSTALL-SETTINGS-ASK,
; UNINSTALL-SETTINGS, PROGRESS.

; The Windows 11 look (WizardStyle=modern dynamic windows11, as Fadester Suite Setup) needs Inno Setup 6.7.0 or later.
#if Ver < EncodeVer(6, 7, 0)
  #error Fadester Companion setup needs Inno Setup 6.7.0 or later.
#endif

#ifndef CompanionVersion
  #error Pass /DCompanionVersion, /DCompanionAppId and /DCompanionSource (build-suite.ps1 does).
#endif
; The Microsoft Store edition's package family (components.json storePackageFamilyPrefix; build-suite.ps1 passes it).
#ifndef StorePrefix
  #define StorePrefix "Fluxxuuss.FadesterCompanion_"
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
; (Inno Setup ignores DisableReadyPage when no page comes before it): its button says Install, its text says which
; version it updates (ReadyText), and its memo box, which only repeated the folder, is hidden.
DisableReadyPage=yes
PrivilegesRequired=admin
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
UninstallDisplayIcon={app}\Fadester Companion.exe
UninstallDisplayName=Fadester Companion
Compression=lzma2
SolidCompression=yes
; A log of every run, as Fadester Suite Setup keeps one (for support: %TEMP%\Setup Log <date>.txt).
SetupLogging=yes
; The Windows 11 look, light or dark as Windows is set, the same as Fadester Suite Setup, with the suite's own
; pictures (installer\art, made by make-wizard-art.py) instead of Inno Setup's box and disc (hand test finding 11):
; the suite's faders as the tall picture, the Companion's own app icon as the small one at the top right (a dark
; rounded tile, so one set serves light and dark mode). Paths are relative to this script (installer\). The style also
; draws the uninstaller's windows and the custom ones below (CreateCustomForm); the script sets no colours.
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
; And the current one on an update too, never the language the last install used (Inno Setup's default, yes;
; Codex's Midi Fadester review).
UsePreviousLanguage=no
#ifdef SIGN
SignTool=fadester
#endif

[Languages]
#include "lang\languages.iss"

[CustomMessages]
; English. The other 12 languages are in installer\lang\<code>.isl, shared with FadesterSuite.iss.
; Every English entry is en.-prefixed: an entry without a prefix applies to every language and hides the translations.
; A key FadesterSuite.iss has too says the same there (tests/companion-installer-languages.test.ts).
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
; Fadester Suite Setup's own words, for the same things here.
en.NoteStore=The Microsoft Store edition of Fadester Companion is installed, so setup does not install the standalone copy: two copies would fight over the OBS connection and VJster port 48150. The Store edition updates itself. To switch to the standalone copy, uninstall the Store edition in Windows Installed apps, then run setup again.
en.DoneNextCo=Open Fadester Companion from the Start menu: it finds OBS and starts its controls by itself.
en.DoneTourBox=TourBox: to add the Fadester preset to TourBox Console, open Fadester Companion, choose its Setup tab and click Import into TourBox Console.
en.VjsterTick=Add VJster to Chrome
en.VjsterTickNote=VJster sets YouTube's speed and quality from your controls. Clicking %1 opens its Chrome Web Store page: click Add to Chrome there.
en.VjsterTickEdge=Add VJster to Edge
en.VjsterTickNoteEdge=VJster sets YouTube's speed and quality from your controls. Clicking %1 opens its Chrome Web Store page in Edge: add VJster from there.
en.UninstRemove=Remove
en.UninstSettings=Also delete Fadester Companion's settings
en.UninstSettingsWhere=Ticked: deleted after one more question. They are in %1
en.UninstSettingsAskTitle=Delete Fadester Companion's settings?
en.UninstSettingsAskText=Fadester Companion's settings will be deleted from this folder. They cannot be brought back.
en.UninstSettingsAskDelete=Delete settings and remove
en.UninstSettingsAskBack=Go back
en.UninstSettingsKept=Fadester Companion's settings were kept in %1.
en.UninstSettingsKeptWhy=Fadester Companion's settings were kept in %1, because setup could not make sure it was safe to delete them now.
en.UninstStepPart=Removing %1... (%2 of %3)
en.UninstStepSettings=Deleting Fadester Companion's settings... (%1 of %2)
; This setup's own: the update page, the progress line, and the uninstall window.
en.CoStatusInstalling=Installing Fadester Companion %1...
en.CoReadyUpdate=Setup updates your Fadester Companion %1 to %2. Your settings stay as they are. Click %3 to go on.
en.CoReadySame=Fadester Companion %1 is already installed. Click %2 to install it again; your settings stay as they are.
en.CoReadyNewer=Your Fadester Companion %1 is newer than this setup's %2. Click %3 to replace it with %2 anyway, or %4 to keep yours.
en.CoUninstIntro=Clicking %2 removes Fadester Companion %1 from this PC, with its shortcuts in the Start menu.
en.CoUninstOpen=Fadester Companion is open: %1 closes it first, and its controls stop.
en.CoUninstSettingsStore=Fadester Companion's settings stay in %1: the Microsoft Store edition uses them too.
en.CoStoreUnknown=Setup could not tell whether the Microsoft Store edition of Fadester Companion is installed for the person signed in to Windows, so it installed nothing: two copies would fight over the OBS connection and VJster port 48150. Run setup again while signed in to Windows as yourself.
en.CoUninstSettingsPartial=Not all of Fadester Companion's settings could be deleted from %1: some may have been removed, the rest are still there.

[Messages]
#include "lang\companion-messages.isl"

[Files]
Source: "{#CompanionSource}\*"; DestDir: "{app}"; Flags: ignoreversion recursesubdirs createallsubdirs
; This build's panel, to ask a running Companion to quit before files are replaced (CloseCompanion). Not installed.
Source: "{#CompanionSource}\Fadester Companion.exe"; DestDir: "{tmp}"; DestName: "quit-helper.exe"; Flags: dontcopy

[Icons]
Name: "{group}\Fadester Companion"; Filename: "{app}\Fadester Companion.exe"
Name: "{group}\{cm:IconHelp}"; Filename: "{app}\START-HERE.html"

; No [Run] line: "Open Fadester Companion" is a tick box of setup's own on the last page (FinishCompanion), so the
; Companion starts in setup's language, and in the notification area when VJster's store page opens too.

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
; Only files the app itself may leave in its own folder. %LOCALAPPDATA%\FadesterTourBox (settings, logs) is kept
; unless the person chose and approved deleting it (CurUninstallStepChanged).
Type: filesandordirs; Name: "{app}\vjster"

[Code]
const
  UninstallRoot = 'Software\Microsoft\Windows\CurrentVersion\Uninstall\';
  PackagesKey = 'Software\Classes\Local Settings\Software\Microsoft\Windows\CurrentVersion\AppModel\Repository\Packages';
  ChromeAppPath = 'SOFTWARE\Microsoft\Windows\CurrentVersion\App Paths\chrome.exe';
  ProfileListKey = 'SOFTWARE\Microsoft\Windows NT\CurrentVersion\ProfileList\';
  VjsterStoreUrl = 'https://chromewebstore.google.com/detail/daohboebokfmamkblejcpbblfnaijgnb';
  { The help home; <language>/<page>.html, as the help generator writes it (docs/help-src). }
  HelpSite = 'https://jbrick2070.github.io/streamdeck-fadester/help/';
  { FILE_ATTRIBUTE_REPARSE_POINT (a junction or a symbolic link), and GetFileAttributesW's "not there or unreadable". }
  ReparsePoint = $400;
  InvalidAttributes = $FFFFFFFF;

var
  { The version installed before this run ('' on a first install), read before anything is replaced. }
  PrevVersion: String;
  { The last page: setup's own boxes (in place of Inno Setup's run list) and the result under the heading. }
  CompanionBox, VjsterBox: TNewCheckBox;
  VjsterNoteLabel, ResultLabel: TNewStaticText;
  { The person signed in (FindPerson), found once. }
  PersonChecked, PersonIsMe, DesktopAmbiguous: Boolean;
  PersonSid, PersonLocalAppData: String;
  { Uninstall: what the person chose, and what was done. }
  USettingsFolder, USettingsAskedFor, USettingsKeptWhy: String;
  USettingsOffered, USettingsSelected, USettingsConfirmed, USettingsDeleted, USettingsPartial, UStoreUses, UCompanionOpen: Boolean;
  UStore: Integer;
  UStepNo, UStepTotal: Integer;

function ProcessIdToSessionId(ProcessId: DWORD; var SessionId: DWORD): BOOL;
  external 'ProcessIdToSessionId@kernel32.dll stdcall';
function GetCurrentProcessId(): DWORD;
  external 'GetCurrentProcessId@kernel32.dll stdcall';
{ SM_CXFULLSCREEN (16) and SM_CYFULLSCREEN (17): the primary screen's work area, so a window of setup's own fits it. }
function GetSystemMetrics(Index: Integer): Integer;
  external 'GetSystemMetrics@user32.dll stdcall';
function GetFileAttributesW(Path: String): DWORD;
  external 'GetFileAttributesW@kernel32.dll stdcall';

{ ---------- small helpers (as in FadesterSuite.iss) ---------- }

function TrimText(const S: String): String;
var
  First, Last: Integer;
begin
  First := 1;
  Last := Length(S);
  while (First <= Last) and (S[First] <= ' ') do First := First + 1;
  while (Last >= First) and (S[Last] <= ' ') do Last := Last - 1;
  Result := Copy(S, First, Last - First + 1);
end;

{ A button's caption as a sentence names it: without its access key, also the "(&F)" form some languages use. }
function ButtonName(S: String): String;
var
  P: Integer;
begin
  P := Pos('(&', S);
  if (P > 0) and (P + 3 <= Length(S)) and (S[P + 3] = ')') then Delete(S, P, 4);
  StringChangeEx(S, '&', '', True);
  Result := TrimText(S);
end;

{ True when the command line has the switch Name (alone or with a value), argument by argument. }
function SwitchGiven(const Name: String): Boolean;
var
  I: Integer;
  Arg: String;
begin
  Result := False;
  for I := 1 to ParamCount do
  begin
    Arg := ParamStr(I);
    if (CompareText(Arg, Name) = 0) or (CompareText(Copy(Arg, 1, Length(Name) + 1), Name + '=') = 0) then
      Result := True;
  end;
end;

{ The value of /NAME=value on the command line ('' when it is not there), argument by argument (as FadesterSuite.iss). }
function CmdValue(const Name: String): String;
var
  I: Integer;
  Arg: String;
begin
  Result := '';
  for I := 1 to ParamCount do
  begin
    Arg := ParamStr(I);
    if CompareText(Copy(Arg, 1, Length(Name) + 1), Name + '=') = 0 then Result := Copy(Arg, Length(Name) + 2, Length(Arg));
  end;
end;

function NextNumber(var S: String): Integer;
var
  P: Integer;
  Part: String;
begin
  P := Pos('.', S);
  if P = 0 then begin Part := S; S := ''; end
  else begin Part := Copy(S, 1, P - 1); Delete(S, 1, P); end;
  Result := StrToIntDef(TrimText(Part), 0);
end;

{ Compares dotted versions numerically; anything after '-' or '+' (pre-release, build) is ignored. }
function CompareVersions(A, B: String): Integer;
var
  P, I, X, Y: Integer;
begin
  P := Pos('-', A); if P > 0 then A := Copy(A, 1, P - 1);
  P := Pos('+', A); if P > 0 then A := Copy(A, 1, P - 1);
  P := Pos('-', B); if P > 0 then B := Copy(B, 1, P - 1);
  P := Pos('+', B); if P > 0 then B := Copy(B, 1, P - 1);
  Result := 0;
  for I := 1 to 4 do
  begin
    X := NextNumber(A); Y := NextNumber(B);
    if X > Y then begin Result := 1; Exit; end;
    if X < Y then begin Result := -1; Exit; end;
  end;
end;

{ The help's language folder for setup's language (also the Companion's --language and the store page's ?hl=). }
function HelpLangCode(): String;
begin
  Result := ActiveLanguage();
  if Result = 'ptbr' then Result := 'pt-BR'
  else if Result = 'zhcn' then Result := 'zh-CN'
  else if Result = 'zhtw' then Result := 'zh-TW';
end;

{ This setup's help topic in setup's language: setup.html#<Anchor>. }
function HelpUrl(const Anchor: String): String;
begin
  Result := HelpSite + HelpLangCode() + '/setup.html#' + Anchor;
end;

{ ---------- the signed-in person ---------- }

{ The account that owns Explorer (the desktop) in this Windows session, as a SID; '' when it cannot be told. Every
  Explorer of the session is asked, and their owners go through one comparison: two accounts are two candidates
  (DesktopAmbiguous), never "nobody" and never the first one found (Codex reviews 4 and 5). }
function DesktopOwnerSid(Session: DWORD): String;
var
  Locator, Service, Found, Shell, Answer: Variant;
  I: Integer;
  Owners: TArrayOfString;
#ifdef LEFT_SILENT_TEST
  Extra: String;
  P: Integer;
#endif
begin
  Result := '';
  SetArrayLength(Owners, 0);
  try
    Locator := CreateOleObject('WbemScripting.SWbemLocator');
    Service := Locator.ConnectServer('.', 'root\CIMV2');
    Found := Service.ExecQuery('SELECT * FROM Win32_Process WHERE Name = ''explorer.exe'' AND SessionId = ' + IntToStr(Session));
    for I := 0 to Found.Count - 1 do
    begin
      Shell := Found.ItemIndex(I);
      Answer := Shell.ExecMethod_('GetOwnerSid');
      if VarIsNull(Answer.Sid) then
      begin
        Log('ORIGINAL-USER: an Explorer of this session does not say whose it is; the person signed in cannot be told.');
        Exit;
      end;
      SetArrayLength(Owners, GetArrayLength(Owners) + 1);
      Owners[GetArrayLength(Owners) - 1] := Answer.Sid;
    end;
  except
    Log('Could not ask who owns the desktop: ' + GetExceptionMessage);
    Exit;
  end;
#ifdef LEFT_SILENT_TEST
  { CI only (the test-only build): Explorer owners added to the ones Windows gave, before the one comparison below,
    so two accounts' Explorers are tested through it (/COTESTEXPLORERS=<SID>[,<SID>]). }
  Extra := CmdValue('/COTESTEXPLORERS');
  while Extra <> '' do
  begin
    P := Pos(',', Extra);
    SetArrayLength(Owners, GetArrayLength(Owners) + 1);
    if P = 0 then
    begin
      Owners[GetArrayLength(Owners) - 1] := Extra;
      Extra := '';
    end
    else
    begin
      Owners[GetArrayLength(Owners) - 1] := Copy(Extra, 1, P - 1);
      Delete(Extra, 1, P);
    end;
  end;
#endif
  for I := 0 to GetArrayLength(Owners) - 1 do
  begin
    if Result = '' then Result := Owners[I]
#ifndef BREAK_DESKTOP_CONFLICT_GUARD
    else if CompareText(Result, Owners[I]) <> 0 then
    begin
      Log('ORIGINAL-USER: Explorer runs under more than one account in this session; the person signed in cannot be told.');
      DesktopAmbiguous := True;
      Result := '';
      Exit;
    end
#endif
    ;
  end;
end;

{ The account a process runs as, as a SID; '' when it cannot be told. }
function ProcessOwnerSid(Pid: DWORD): String;
var
  Locator, Service, Found, Proc, Answer: Variant;
begin
  Result := '';
  try
    Locator := CreateOleObject('WbemScripting.SWbemLocator');
    Service := Locator.ConnectServer('.', 'root\CIMV2');
    Found := Service.ExecQuery('SELECT * FROM Win32_Process WHERE ProcessId = ' + IntToStr(Pid));
    if Found.Count > 0 then
    begin
      Proc := Found.ItemIndex(0);
      Answer := Proc.ExecMethod_('GetOwnerSid');
      if not VarIsNull(Answer.Sid) then Result := Answer.Sid;
    end;
  except
    Log('Could not ask which account setup runs as: ' + GetExceptionMessage);
    Result := '';
  end;
end;

{ The person signed in at this PC (whose Store packages count): the owner of this session's desktop, and only that.
  Nobody (no Explorer here: session 0, a service, a deployment tool), a lookup that fails, or two accounts' Explorers
  give '' and the Store check is unknown, so setup refuses (Codex review 4: no headless exception; deployments without
  a desktop user can use the Microsoft Store edition). Setup runs as administrator, possibly another account. }
function SignedInSid(): String;
var
  Session: DWORD;
begin
  Result := '';
#ifdef LEFT_SILENT_TEST
  { CI only (the test-only build): the desktop's owner made unknown, so that path is tested. }
  if SwitchGiven('/COTESTNODESKTOP') then
  begin
    Log('TEST: the desktop''s owner is made unknown (/COTESTNODESKTOP).');
    Exit;
  end;
#endif
  Session := 0;
  if not ProcessIdToSessionId(GetCurrentProcessId(), Session) then
  begin
    Log('ORIGINAL-USER: this session cannot be told; the person signed in cannot be told.');
    Exit;
  end;
  Result := DesktopOwnerSid(Session);
  if (Result <> '') and not RegKeyExists(HKEY_USERS, Result) then
  begin
    Log('ORIGINAL-USER: the desktop''s owner (' + Result + ') has no settings loaded; the person signed in cannot be told.');
    Result := '';
  end;
  if (Result = '') and not DesktopAmbiguous then
    Log('ORIGINAL-USER: no Explorer of this session says whose desktop it is; the person signed in cannot be told.');
end;
{ This setup (or uninstaller) runs as the very account that owns this session's desktop: then the Local AppData folder and HKCU
  are the person's own (UAC's usual split token), not another administrator's. }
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


{ The Store edition's state in one user's settings: present, absent or unknown (shared with FadesterSuite.iss). }
#include "store-state.iss"

{ The Microsoft Store edition for the person signed in at this PC, the one who will use the Companion (the Store
  keeps its packages per user). Their own settings decide: HKCU when setup runs as them, their settings hive under
  HKEY_USERS when setup was elevated with another account's password (an administrator's own Store copy never blocks
  them). When the person cannot be told, or their settings are not loaded, the answer is StoreUnknown, silent run or
  not (Codex reviews 2 and 4): setup refuses. Who the person is: FindPerson (the desktop's owner, nobody else). }
procedure FindPerson(); forward;

function StoreForPerson(): Integer;
var
  Me: String;
begin
  FindPerson();
  Me := ProcessOwnerSid(GetCurrentProcessId());
  if (PersonSid <> '') and (Me <> '') and (CompareText(PersonSid, Me) = 0) then
  begin
    Result := StoreState(HKCU, '');
    Log('STORE-EDITION: looked in the settings of the person signed in, which setup runs as (HKCU): ' + IntToStr(Result) + '.');
  end
  else if (PersonSid <> '') and RegKeyExists(HKEY_USERS, PersonSid) then
  begin
    Result := StoreState(HKEY_USERS, PersonSid + '\');
    Log('STORE-EDITION: looked in the signed-in person''s settings (HKEY_USERS\' + PersonSid + '): ' + IntToStr(Result) + '.');
  end
  else
  begin
    Result := StoreUnknown;
    Log('STORE-EDITION: the person signed in cannot be told, or their settings are not loaded.');
  end;
#ifdef BREAK_STORE_GUARD
  { CI's mutation run (the same switch as Fadester Suite Setup's guard): never found, never unknown. }
  Result := StoreAbsent;
#endif
end;

{ A file or folder that is there, can be read, and is no junction or symbolic link. }
function AttributesSafe(const Path: String): Boolean;
var
  A: DWORD;
begin
  A := GetFileAttributesW(Path);
  Result := (A <> InvalidAttributes) and ((A and ReparsePoint) = 0);
end;

{ ---------- install ---------- }

{ The installed version of this AppId ('' when none). }
function InstalledVersion(): String;
var
  Key: String;
begin
  Result := '';
  Key := UninstallRoot + '{' + '{#CompanionAppId}' + '}_is1';
  if not RegQueryStringValue(HKLM64, Key, 'DisplayVersion', Result) then
    if not RegQueryStringValue(HKLM32, Key, 'DisplayVersion', Result) then Result := '';
  Result := TrimText(Result);
end;

{ The shortcuts HandToDesktop leaves in this account's temp folder (one per action, kept so Explorer, which starts on
  its own time, can still read it: Codex review 6) are deleted at the next start of setup or the uninstaller; the
  older single name too. }
procedure CleanHandOffLinks();
var
  Rec: TFindRec;
  Dir: String;
begin
  Dir := AddBackslash(GetTempDir());
  DeleteFile(Dir + 'Fadester Companion setup start.lnk');
  if FindFirst(Dir + 'Fadester Companion hand-off *.lnk', Rec) then
  try
    repeat
      if DeleteFile(Dir + Rec.Name) then Log('DESKTOP: deleted the earlier shortcut ' + Rec.Name);
    until not FindNext(Rec);
  finally
    FindClose(Rec);
  end;
end;

{ Never beside the Microsoft Store edition (as Fadester Suite Setup, which checks it before it runs this setup): two
  copies would fight over the OBS connection and VJster port 48150. Stops before any page, also when setup cannot tell
  (Codex review 1: unknown is not absent). With a person at the screen a box says why (Suite Setup's own sentence, or
  CoStoreUnknown); a silent run shows nothing, /SUPPRESSMSGBOXES or not (exit code 1 and the log say it). }
function InitializeSetup(): Boolean;
var
  Store: Integer;
begin
  Result := True;
  CleanHandOffLinks();
#ifdef LEFT_SILENT_TEST
  if GetEnv('CI') <> 'true' then
  begin
    Log('TEST: this test-only build runs only on CI (CI=true); stopped.');
    if not WizardSilent() then MsgBox('This Fadester Companion setup is a test-only build for CI. Use the release setup.', mbCriticalError, MB_OK);
    Result := False;
    Exit;
  end;
#endif
  PrevVersion := InstalledVersion();
  { Always its own check, with the same rules, also when Fadester Suite Setup runs it (Codex review 3). }
  Store := StoreForPerson();
  if Store <> StoreAbsent then
  begin
    if Store = StorePresent then
      Log('STORE-EDITION: the Microsoft Store edition of Fadester Companion is installed; the standalone copy is not installed beside it. Nothing was changed.')
    else
      Log('STORE-EDITION: could not tell whether the Microsoft Store edition of Fadester Companion is installed; nothing was installed. Nothing was changed.');
    if not WizardSilent() then
    begin
      if Store = StorePresent then MsgBox(CustomMessage('NoteStore'), mbInformation, MB_OK)
      else MsgBox(CustomMessage('CoStoreUnknown'), mbError, MB_OK);
    end;
    Result := False;
    Exit;
  end;
  if PrevVersion <> '' then Log('UPDATE: Fadester Companion ' + PrevVersion + ' is installed; this setup carries {#CompanionVersion}.');
end;

function DesktopRunsElevated(const Sid: String): Boolean; forward;
procedure ShowAddress(const Url: String); forward;

{ Opens a page or starts a program in the desktop user's own, unelevated shell, verified (Codex review 5): only when
  setup (or the uninstaller) runs as the very account that owns this session's desktop and that desktop is not itself
  elevated. Then Explorer, started with the target, hands it to the running desktop shell, which opens it as that
  person, unelevated (a program with arguments goes through a shortcut in that person's own temp folder, since
  Explorer passes no arguments). Run with another account's password, or from an elevated desktop, nothing is started
  (it would run as an administrator, or as the wrong person): False, and the caller shows the address or says how to
  start it by hand. ShellExecAsOriginalUser is not used: the account that started setup can itself be an elevated or
  another administrator's (Inno Setup's own help on runasoriginaluser). Each action names its own shortcut (Action), and
  it is kept until the next run (CleanHandOffLinks): both finish-page actions ticked start two Explorers at once, and
  one must never replace the other's shortcut before Explorer has read it (Codex review 6). }
function HandToDesktop(const Target, Params, Action: String): Boolean;
var
  Code: Integer;
  Link, What: String;
begin
  Result := False;
  if not RunsAsDesktopOwner() then
  begin
    Log('DESKTOP: setup does not run as the desktop''s owner (or it cannot be told); nothing started for ' + Target + '.');
    Exit;
  end;
  if DesktopRunsElevated(ProcessOwnerSid(GetCurrentProcessId())) then
  begin
    Log('DESKTOP: the desktop itself runs elevated (UAC off, or the built-in Administrator); nothing started for ' + Target + '.');
    Exit;
  end;
  What := Target;
  if Params <> '' then
  begin
    Link := AddBackslash(GetTempDir()) + 'Fadester Companion hand-off ' + Action + '.lnk';
    DeleteFile(Link);
    try
      What := CreateShellLink(Link, 'Fadester Companion setup', Target, Params, ExtractFileDir(Target), '', 0, SW_SHOWNORMAL);
    except
      Log('DESKTOP: could not make a shortcut for ' + Target + ': ' + GetExceptionMessage);
      Exit;
    end;
  end;
  Result := Exec(ExpandConstant('{win}\explorer.exe'), '"' + What + '"', '', SW_SHOWNORMAL, ewNoWait, Code);
  if Result then Log('DESKTOP: handed to the desktop''s Explorer: ' + Target + ' ' + Params)
  else Log('DESKTOP: Explorer could not be started: ' + SysErrorMessage(Code));
end;

{ Opens a page in the desktop user's own shell (HandToDesktop); otherwise the address is shown, to be opened by hand. }
procedure OpenAsPerson(const Url: String);
begin
  if HandToDesktop(Url, '', 'page') then Log('HELP: opened ' + Url)
  else ShowAddress(Url);
end;

{ One Help link in the wizard's bottom bar, on every page, left-aligned opposite the buttons (help everywhere, design
  v2, A4): this setup's own topic on the help's setup page, in setup's language, opened as the person signed in. It
  changes nothing, so it is safe to click while files are copied. }
procedure HelpLinkClick(Sender: TObject; const Link: string; LinkType: TSysLinkType);
begin
  OpenAsPerson(HelpUrl('companion-setup'));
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

{ The update page's sentence (the Ready page, the only page of an update): which version it updates, or that the
  same or a newer one is installed, and the button that goes on. }
function ReadyText(): String;
var
  Install: String;
begin
  Install := ButtonName(SetupMessage(msgButtonInstall));
  if CompareVersions(PrevVersion, '{#CompanionVersion}') < 0 then
    Result := FmtMessage(CustomMessage('CoReadyUpdate'), [PrevVersion, '{#CompanionVersion}', Install])
  else if CompareVersions(PrevVersion, '{#CompanionVersion}') = 0 then
    Result := FmtMessage(CustomMessage('CoReadySame'), ['{#CompanionVersion}', Install])
  else
    Result := FmtMessage(CustomMessage('CoReadyNewer'), [PrevVersion, '{#CompanionVersion}', Install, ButtonName(SetupMessage(msgButtonCancel))]);
end;

{ The progress line: one steady sentence with the version, in place of Inno Setup's "Extracting files..." and the
  file names flickering under it. Set again on every step of the bar (Inno Setup sets its own words between). }
procedure ShowInstallingLine();
begin
  WizardForm.StatusLabel.Caption := FmtMessage(CustomMessage('CoStatusInstalling'), ['{#CompanionVersion}']);
  WizardForm.FilenameLabel.Caption := '';
  WizardForm.FilenameLabel.Visible := False;
end;

procedure CurInstallProgressChanged(CurProgress, MaxProgress: Integer);
begin
  ShowInstallingLine();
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
#ifdef LEFT_SILENT_TEST
      { CI only (the test-only build): every matching program's folder made unreadable. }
      if SwitchGiven('/COTESTNULLPATH') then Path := '';
#endif
      { A Companion program whose folder Windows does not say may be this install's: never read as "not here"
        (Codex review 2). The caller stops before changing anything (CloseUnchecked). }
      if (Path = '') and (Dir <> '') then
      begin
        Log('CLOSE-COMPANION: a Companion program is running whose folder cannot be read');
        Result := -1;
        Exit;
      end;
      { Dir = '': every Companion program, wherever it runs from (the settings check before deleting them). }
      if (Dir = '') or ((Path <> '') and (CompareText(RemoveBackslashUnlessRoot(ExtractFileDir(Path)), RemoveBackslashUnlessRoot(Dir)) = 0)) then
      begin
        Result := Result + 1;
        if EndThem and (Dir <> '') then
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
  still runs from Dir is then ended, without the engine's own stop (installer/README.md). Setup's wizard asks first
  (OK closes it, Cancel leaves it and changes nothing); a silent run asks nothing, and neither does the uninstaller,
  whose own window already said that Remove closes it. BREAK_CLOSE_GUARD (CI's mutation run) closes nothing and says
  all is well. }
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

{ ---------- the last page ---------- }

{ A profile folder from the system's own list, for a SID; '' when there is none (as in FadesterSuite.iss). }
function ProfileFolder(const Sid: String): String;
var
  Changed: Integer;
begin
  Result := '';
  if Sid = '' then Exit;
  if RegQueryStringValue(HKLM64, ProfileListKey + Sid, 'ProfileImagePath', Result) then
  begin
    Changed := StringChangeEx(Result, '%SystemDrive%', ExpandConstant('{sd}'), True);
    if (Changed < 0) or not DirExists(Result) then Result := '';
  end
  else
    Result := '';
end;

{ The person signed in, found once: their SID and their own Local AppData folder. Setup runs as administrator; when
  that is another account (a standard user typed an administrator's password), Local AppData and HKCU are the
  administrator's, so the person's per-user Chrome is looked for in their own profile and settings hive. }
#ifdef LEFT_SILENT_TEST
{ CI only (the test-only build's /COTESTPERSON): an account SID as Windows writes it, S-1-5-21- or S-1-12-1- and then
  digits and dashes only. }
function PersonSidShape(const Sid: String): Boolean;
var
  I, Start: Integer;
begin
  Result := False;
  if Pos('S-1-5-21-', Sid) = 1 then Start := 10
  else if Pos('S-1-12-1-', Sid) = 1 then Start := 10
  else Exit;
  if Length(Sid) < Start then Exit;
  for I := Start to Length(Sid) do
    if not (((Sid[I] >= '0') and (Sid[I] <= '9')) or (Sid[I] = '-')) then Exit;
  Result := True;
end;
#endif

procedure FindPerson();
var
  Profile, Me: String;
#ifdef LEFT_SILENT_TEST
  Named: String;
#endif
begin
  if PersonChecked then Exit;
  PersonChecked := True;
  { The person: the owner of this session's desktop (SignedInSid), nobody else; there is no switch for it in a release
    build (Codex review 4). }
  PersonSid := SignedInSid();
#ifdef LEFT_SILENT_TEST
  { CI only (the test-only build, which runs only on CI): a runner may have no desktop of its own, so the test names
    the person. A release build ignores the switch (CI companion-identity proves it). }
  Named := TrimText(CmdValue('/COTESTPERSON'));
  if Named <> '' then
  begin
    if PersonSidShape(Named) and RegKeyExists(HKEY_USERS, Named) and not DesktopAmbiguous then PersonSid := Named else PersonSid := '';
    Log('TEST: the person is named by the test (/COTESTPERSON=' + Named + '): ' + PersonSid);
  end;
#endif
  { The person's own Local AppData (their per-user Chrome): from their profile in the system's list, or setup's own
    when setup is known to run as them. Otherwise none: an elevating administrator's own folder is never taken for
    the person's (Codex review 2). }
  PersonLocalAppData := '';
  Me := ProcessOwnerSid(GetCurrentProcessId());
  PersonIsMe := (PersonSid <> '') and (Me <> '') and (CompareText(PersonSid, Me) = 0);
  Profile := ProfileFolder(PersonSid);
  if (Profile <> '') and DirExists(Profile + '\AppData\Local') then PersonLocalAppData := Profile + '\AppData\Local'
  else if PersonIsMe then PersonLocalAppData := ExpandConstant('{localappdata}');
  if PersonLocalAppData = '' then
    Log('ORIGINAL-USER: the person''s own folders are not known; per-user programs (Chrome) are not looked for.')
  else if CompareText(PersonLocalAppData, ExpandConstant('{localappdata}')) <> 0 then
    Log('ORIGINAL-USER: setup was elevated with another account; Chrome is looked for in ' + PersonLocalAppData + '.');
end;

{ Chrome's program ('' when there is none): per machine; the signed-in person's own per-user copy and App Paths
  entry, only when they are known (their profile folder; HKCU only when setup runs as them), as in FadesterSuite.iss. }
function ChromeExePath(): String;
var
  Path: String;
begin
  FindPerson();
  Result := ExpandConstant('{commonpf64}\Google\Chrome\Application\chrome.exe');
  if not FileExists(Result) then Result := ExpandConstant('{commonpf32}\Google\Chrome\Application\chrome.exe');
  if not FileExists(Result) and (PersonLocalAppData <> '') then Result := PersonLocalAppData + '\Google\Chrome\Application\chrome.exe';
  if not FileExists(Result) then
  begin
    Result := '';
    if RegQueryStringValue(HKLM64, ChromeAppPath, '', Path) and FileExists(RemoveQuotes(Path)) then Result := RemoveQuotes(Path)
    else if RegQueryStringValue(HKLM32, ChromeAppPath, '', Path) and FileExists(RemoveQuotes(Path)) then Result := RemoveQuotes(Path)
    else if (PersonSid <> '') and RegQueryStringValue(HKEY_USERS, PersonSid + '\' + ChromeAppPath, '', Path) and FileExists(RemoveQuotes(Path)) then
      Result := RemoveQuotes(Path)
    else if PersonIsMe and RegQueryStringValue(HKCU, ChromeAppPath, '', Path) and FileExists(RemoveQuotes(Path)) then
      Result := RemoveQuotes(Path);
  end;
end;

{ Microsoft Edge's program ('' when there is none): it installs VJster from its Chrome Web Store page too. }
function EdgeExePath(): String;
begin
  Result := ExpandConstant('{commonpf32}\Microsoft\Edge\Application\msedge.exe');
  if not FileExists(Result) then Result := ExpandConstant('{commonpf64}\Microsoft\Edge\Application\msedge.exe');
  if not FileExists(Result) then Result := '';
end;

function TourBoxConsolePresent(): Boolean;
begin
  Result := FileExists(ExpandConstant('{commonpf64}\TourBox Console\TourBox Console.exe')) or
            FileExists(ExpandConstant('{commonpf32}\TourBox Console\TourBox Console.exe'));
end;

{ "Add VJster to Chrome" is offered on a first install of this copy, with Chrome or Edge found. On an update the
  Companion was there already, with its own "Add VJster to Chrome" link while VJster is not connected. }
function VjsterOffered(): Boolean;
begin
  Result := (PrevVersion = '') and ((ChromeExePath() <> '') or (EdgeExePath() <> ''));
end;

{ VJster's Chrome Web Store page in setup's language (?hl=), as Fadester Suite Setup opens it. }
function VjsterStorePage(): String;
begin
  Result := VjsterStoreUrl + '?hl=' + HelpLangCode();
end;

{ Opens VJster's store page as the person signed in: in Chrome when it is installed, else in Edge, else in the
  default browser. Never in a silent run; never a registry entry for Chrome. }
procedure OpenVjsterStore();
var
  Browser: String;
  Done: Boolean;
begin
  if WizardSilent() then Exit;
  Done := False;
  Browser := ChromeExePath();
  if Browser = '' then Browser := EdgeExePath();
  if Browser <> '' then
  begin
    Done := HandToDesktop(Browser, VjsterStorePage(), 'VJster store page');
    if Done then Log('VJSTER-STORE: opened the Chrome Web Store page in ' + Browser + ': ' + VjsterStorePage());
  end;
  { Else the default browser in the same shell, or, failing that, the address to open by hand. }
  if not Done then OpenAsPerson(VjsterStorePage());
end;

{ Finish with "Open Fadester Companion" ticked: it starts as the person signed in, in setup's language; in the
  notification area (--after-setup, one balloon) when the store page opens too, so it never covers that page. }
procedure FinishCompanion();
var
  Args: String;
begin
  if WizardSilent() then Exit;
  if (CompanionBox = nil) or not CompanionBox.Checked then Exit;
  Args := '--language ' + HelpLangCode();
  if (VjsterBox <> nil) and VjsterBox.Visible and VjsterBox.Checked then Args := Args + ' --after-setup';
  if HandToDesktop(ExpandConstant('{app}\Fadester Companion.exe'), Args, 'open Companion') then
    Log('COMPANION: started with ' + Args)
  else
  begin
    { Not started as the person at this desktop for sure: said, with how to start it (Codex review 5). }
    Log('COMPANION: not started; the person is told to open it from the Start menu.');
    MsgBox(CustomMessage('DoneNextCo'), mbInformation, MB_OK);
  end;
end;

procedure FinishVjster();
begin
  if WizardSilent() or (VjsterBox = nil) or not VjsterBox.Visible then Exit;
  if VjsterBox.Checked then OpenVjsterStore()
  else Log('VJSTER-STORE: Add VJster to Chrome was not ticked: no store page.');
end;

procedure VjsterBoxClick(Sender: TObject);
begin
  VjsterNoteLabel.Enabled := VjsterBox.Checked;
end;

{ The last page: Inno Setup's sentence with the version and without its "Click Finish to exit Setup." (the button
  says it), the next step, then, at the bottom with room above them, "Open Fadester Companion" and, when offered,
  "Add VJster to Chrome" (or Edge) with what Finish does. Laid out from the bottom up whatever the language. }
procedure ShowFinishedPage();
var
  Page: TNewNotebookPage;
  Left, Width, Indent, Y: Integer;
  Caption, Finish, Text: String;
  EdgeOnly: Boolean;
begin
  if WizardSilent() then Exit;
  Page := WizardForm.FinishedPage;
  Left := WizardForm.FinishedLabel.Left;
  Width := WizardForm.FinishedLabel.Width;
  Indent := ScaleX(18);
  Finish := ButtonName(SetupMessage(msgButtonFinish));
  EdgeOnly := (ChromeExePath() = '') and (EdgeExePath() <> '');
  Caption := SetupMessage(msgFinishedLabelNoIcons);
  StringChangeEx(Caption, '[name]', 'Fadester Companion {#CompanionVersion}', True);
  WizardForm.FinishedLabel.Caption := Caption;
  WizardForm.FinishedLabel.AdjustHeight;
  if CompanionBox = nil then
  begin
    ResultLabel := TNewStaticText.Create(WizardForm);
    ResultLabel.Parent := Page;
    ResultLabel.AutoSize := False;
    ResultLabel.WordWrap := True;
    CompanionBox := TNewCheckBox.Create(WizardForm);
    CompanionBox.Parent := Page;
    CompanionBox.Caption := CustomMessage('OpenCompanion');
    CompanionBox.Checked := True;
    VjsterBox := TNewCheckBox.Create(WizardForm);
    VjsterBox.Parent := Page;
    if EdgeOnly then VjsterBox.Caption := CustomMessage('VjsterTickEdge') else VjsterBox.Caption := CustomMessage('VjsterTick');
    VjsterBox.Checked := True;
    VjsterBox.OnClick := @VjsterBoxClick;
    VjsterNoteLabel := TNewStaticText.Create(WizardForm);
    VjsterNoteLabel.Parent := Page;
    VjsterNoteLabel.AutoSize := False;
    VjsterNoteLabel.WordWrap := True;
    VjsterBox.Visible := VjsterOffered();
    Log('VJSTER-STORE: Add VJster to Chrome ' + Copy('shown and ticked', 1, 16 * Ord(VjsterBox.Visible)) +
      Copy('not shown (an update, or no Chrome or Edge)', 1, 43 * Ord(not VjsterBox.Visible)) + '.');
  end;
  { Inno Setup's sentence above says it was installed, with the version: only the next step here. }
  Text := CustomMessage('DoneNextCo');
  if TourBoxConsolePresent() then Text := Text + #13#10#13#10 + CustomMessage('DoneTourBox');
  ResultLabel.Caption := Text;
  ResultLabel.SetBounds(Left, WizardForm.FinishedLabel.Top + WizardForm.FinishedLabel.Height + ScaleY(12), Width, ScaleY(20));
  ResultLabel.AdjustHeight;
  { From the bottom up, ScaleY(10) above the footer rule. }
  Y := Page.Height - ScaleY(10);
  VjsterNoteLabel.Visible := VjsterBox.Visible;
  if VjsterBox.Visible then
  begin
    if EdgeOnly then VjsterNoteLabel.Caption := FmtMessage(CustomMessage('VjsterTickNoteEdge'), [Finish])
    else VjsterNoteLabel.Caption := FmtMessage(CustomMessage('VjsterTickNote'), [Finish]);
    VjsterNoteLabel.SetBounds(Left + Indent, 0, Width - Indent, ScaleY(20));
    VjsterNoteLabel.AdjustHeight;
    VjsterNoteLabel.Top := Y - VjsterNoteLabel.Height;
    VjsterBox.SetBounds(Left, VjsterNoteLabel.Top - ScaleY(2) - ScaleY(17), Width, ScaleY(17));
    Y := VjsterBox.Top - ScaleY(8);
  end;
  CompanionBox.SetBounds(Left, Y - ScaleY(17), Width, ScaleY(17));
  { Never over the result: the boxes stay where they are; a very long result (a small screen) is cut, not covered. }
  if ResultLabel.Top + ResultLabel.Height > CompanionBox.Top - ScaleY(12) then
    ResultLabel.Height := CompanionBox.Top - ScaleY(12) - ResultLabel.Top;
  VjsterBoxClick(nil);
end;

function NextButtonClick(CurPageID: Integer): Boolean;
begin
  Result := True;
  { The Companion first, in the notification area when the store page opens too, so it never covers that page. }
  if CurPageID = wpFinished then
  begin
    FinishCompanion();
    FinishVjster();
  end;
end;

procedure CurPageChanged(CurPageID: Integer);
begin
  { With no Ready page, the folder page is the last one before installing: its button says Install (Inno Setup does
    not change it by itself). The close prompt (PrepareToInstall) still comes only after Install is clicked. }
  if (CurPageID = wpSelectDir) or (CurPageID = wpReady) then
    WizardForm.NextButton.Caption := SetupMessage(msgButtonInstall)
  else if CurPageID = wpFinished then
    WizardForm.NextButton.Caption := SetupMessage(msgButtonFinish)
  else
    WizardForm.NextButton.Caption := SetupMessage(msgButtonNext);
  { An update: the Ready page is its only page. It says which version it updates, and only that: Inno Setup's line
    under the heading ("Setup is now ready to begin installing ...") and the memo, which only repeated the folder, go. }
  if (CurPageID = wpReady) and (PrevVersion <> '') then
  begin
    WizardForm.PageDescriptionLabel.Caption := '';
    WizardForm.ReadyLabel.Caption := ReadyText();
    WizardForm.ReadyLabel.AdjustHeight;
    WizardForm.ReadyMemo.Visible := False;
  end;
  if CurPageID = wpInstalling then ShowInstallingLine();
  if CurPageID = wpFinished then ShowFinishedPage();
end;

{ The uninstall entry's own command: Windows Installed apps runs it. With /SILENT /FADESTERUI the person sees this
  setup's own window and closing note instead of Inno Setup's two plain boxes (as Fadester Suite's entry).
  QuietUninstallString stays as Inno Setup writes it, and Fadester Suite's uninstaller runs the program with its own
  arguments (it never uses the ones here). Set after every install: Inno Setup rewrites the entry. }
procedure UninstallOpensWindow();
var
  Key, Command: String;
begin
  Key := UninstallRoot + '{' + '{#CompanionAppId}' + '}_is1';
  if RegQueryStringValue(HKLM64, Key, 'UninstallString', Command) and (Pos('/FADESTERUI', Uppercase(Command)) = 0) then
  begin
    RegWriteStringValue(HKLM64, Key, 'UninstallString', TrimText(Command) + ' /SILENT /FADESTERUI');
    Log('The Fadester Companion entry now opens its own window when uninstalled: ' + TrimText(Command) + ' /SILENT /FADESTERUI');
  end;
end;

procedure CurStepChanged(CurStep: TSetupStep);
begin
  if (CurStep = ssPostInstall) or (CurStep = ssDone) then UninstallOpensWindow();
end;

{ ---------- uninstall ---------- }

{ Nobody is at the screen: /VERYSILENT, /SUPPRESSMSGBOXES, or /SILENT without /FADESTERUI (the quiet uninstall
  string, Fadester Suite's uninstaller, tools). Installed apps runs the entry's own /SILENT /FADESTERUI: a person. }
function UninstallUnattended(): Boolean;
begin
  Result := SwitchGiven('/VERYSILENT') or SwitchGiven('/SUPPRESSMSGBOXES') or (UninstallSilent() and not SwitchGiven('/FADESTERUI'));
end;

function UninstallInteractive(): Boolean;
begin
  Result := not UninstallUnattended();
end;

{ The address in a box you can select it from (the browser could not be opened unelevated). }
procedure ShowAddress(const Url: String);
var
  Form: TSetupForm;
  Words: TNewStaticText;
  Address: TNewEdit;
  OkButton: TNewButton;
  Margin, FormWidth, Needed: Integer;
begin
  Margin := ScaleX(12);
  FormWidth := ScaleX(480);
  if (GetSystemMetrics(16) > ScaleX(300)) and (FormWidth > GetSystemMetrics(16) - ScaleX(24)) then
    FormWidth := GetSystemMetrics(16) - ScaleX(24);
  Form := CreateCustomForm(FormWidth, ScaleY(140), True, True);
  try
    Form.Width := Form.Width - (Form.ClientWidth - FormWidth);
    if IsUninstaller() then Form.Caption := SetupMessage(msgUninstallAppFullTitle) else Form.Caption := SetupMessage(msgSetupAppTitle);
    Words := TNewStaticText.Create(Form);
    Words.Parent := Form;
    Words.Left := Margin;
    Words.Top := ScaleY(12);
    Words.AutoSize := False;
    Words.WordWrap := True;
    Words.Width := Form.ClientWidth - 2 * Margin;
    Words.Caption := FmtMessage(CustomMessage('VjsterOpenFailed'), ['']);
    Words.AdjustHeight;
    Address := TNewEdit.Create(Form);
    Address.Parent := Form;
    Address.Left := Margin;
    Address.Top := Words.Top + Words.Height + ScaleY(8);
    Address.Width := Form.ClientWidth - 2 * Margin;
    Address.ReadOnly := True;
    Address.Text := Url;
    OkButton := TNewButton.Create(Form);
    OkButton.Parent := Form;
    OkButton.Caption := SetupMessage(msgButtonOK);
    OkButton.ModalResult := mrOk;
    OkButton.Default := True;
    OkButton.Cancel := True;
    OkButton.Width := Form.CalculateButtonWidth([OkButton.Caption]);
    OkButton.Height := ScaleY(23);
    Needed := Address.Top + Address.Height + ScaleY(16) + OkButton.Height + ScaleY(12);
    Form.Height := Form.Height - (Form.ClientHeight - Needed);
    OkButton.Left := Form.ClientWidth - Margin - OkButton.Width;
    OkButton.Top := Form.ClientHeight - ScaleY(12) - OkButton.Height;
    Form.FlipAndCenterIfNeeded(False, nil, False);
    Form.ActiveControl := Address;
    Address.SelectAll;
    Form.ShowModal();
  finally
    Form.Free;
  end;
end;

{ The desktop of account Sid runs with full administrator rights: UAC is off (EnableLUA 0), or Sid is the built-in
  Administrator (RID 500) without Admin Approval Mode. A missing value is Windows' default. }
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

procedure UninstHelpClick(Sender: TObject; const Link: string; LinkType: TSysLinkType);
var
  Url: String;
  Code: Integer;
begin
  Url := HelpUrl(Link);
  { The same verified hand-off to the desktop user's own shell as setup (HandToDesktop). Run with another
    administrator's password, the uninstaller has no token of the desktop user to open it as them: the Help page is
    public and changes nothing, so it opens normally as the account the uninstaller runs as, still one click (Codex
    review 6). Only if that fails too, the address is shown. }
  if HandToDesktop(Url, '', 'page') then
    Log('HELP: opened ' + Url)
  else if ShellExec('', Url, '', '', SW_SHOWNORMAL, ewNoWait, Code) then
    Log('HELP: opened as the account the uninstaller runs as: ' + Url)
  else
  begin
    Log('HELP: could not open ' + Url + ': ' + SysErrorMessage(Code));
    ShowAddress(Url);
  end;
end;

{ A Help link at the bottom left of an uninstall window, opposite its buttons. }
function UninstHelpLink(Form: TSetupForm; const Anchor: String): TNewLinkLabel;
begin
  Result := TNewLinkLabel.Create(Form);
  Result.Parent := Form;
  Result.AutoSize := True;
  Result.Caption := '<a id="' + Anchor + '">' + CustomMessage('HelpLink') + '</a>';
  Result.UseVisualStyle := HighContrastActive;
  Result.OnLinkClick := @UninstHelpClick;
  Result.Left := ScaleX(12);
end;

{ What the window offers about the settings (a person at the screen only): the person's own folder, when the
  uninstaller runs as them; not when the Microsoft Store edition, which uses the same folder, is installed for them
  (then the window says they stay). }
procedure LoadSettingsPlan();
begin
  USettingsFolder := '';
  USettingsOffered := False;
  UStoreUses := False;
  USettingsSelected := False;
  if not RunsAsDesktopOwner() then
  begin
    Log('UNINSTALL: the uninstaller runs with another account than the desktop''s (or it cannot be told): the settings are not offered.');
    Exit;
  end;
  USettingsFolder := ExpandConstant('{localappdata}\FadesterTourBox');
  if not DirExists(USettingsFolder) then
  begin
    USettingsFolder := '';
    Exit;
  end;
  UStore := StoreState(HKCU, '');
  UStoreUses := UStore = StorePresent;
  { Offered only when it is established that no Store edition uses them (unknown is not absent; Codex review 1). }
  USettingsOffered := UStore = StoreAbsent;
  { Ticked (the owner's decision, as in Fadester Suite Setup); Remove then asks once more before anything is deleted. }
  USettingsSelected := USettingsOffered;
  Log('UNINSTALL: settings in ' + USettingsFolder + '; offered ' + Copy('yes', 1, 3 * Ord(USettingsOffered)) + Copy('no (the Store edition uses them, or setup cannot tell: ' + IntToStr(UStore) + ')', 1, 200 * Ord(not USettingsOffered)) + '.');
end;

{ The "Remove Fadester Companion" window: what goes, that a running Companion is closed first, and the settings box
  with its folder under it (or the sentence that they stay for the Store edition). Help bottom left, Remove / Cancel.
  As tall as its content. False when the person cancels: nothing is removed then. }
function ShowUninstallWindow(): Boolean;
var
  Form: TSetupForm;
  Intro, OpenLabel, PathLabel: TNewStaticText;
  SettingsBox: TNewCheckBox;
  OkButton, CancelButton: TNewButton;
  Help: TNewLinkLabel;
  W, Y, Margin, Needed, FormWidth, ButtonTop: Integer;
  Remove: String;
begin
  Result := True;
  Margin := ScaleX(12);
  FormWidth := ScaleX(480);
  if (GetSystemMetrics(16) > ScaleX(300)) and (FormWidth > GetSystemMetrics(16) - ScaleX(24)) then
    FormWidth := GetSystemMetrics(16) - ScaleX(24);
  Form := CreateCustomForm(FormWidth, ScaleY(200), True, True);
  SettingsBox := nil;
  try
    Form.Width := Form.Width - (Form.ClientWidth - FormWidth);
    Form.Caption := SetupMessage(msgUninstallAppFullTitle);
    Remove := CustomMessage('UninstRemove');
    Intro := TNewStaticText.Create(Form);
    Intro.Parent := Form;
    Intro.Left := Margin;
    Intro.Top := ScaleY(12);
    Intro.AutoSize := False;
    Intro.WordWrap := True;
    Intro.Width := Form.ClientWidth - 2 * Margin;
    Intro.Caption := FmtMessage(CustomMessage('CoUninstIntro'), ['{#CompanionVersion}', Remove]);
    Intro.AdjustHeight;
    Y := Intro.Top + Intro.Height + ScaleY(10);
    if UCompanionOpen then
    begin
      OpenLabel := TNewStaticText.Create(Form);
      OpenLabel.Parent := Form;
      OpenLabel.Left := Margin;
      OpenLabel.Top := Y;
      OpenLabel.AutoSize := False;
      OpenLabel.WordWrap := True;
      OpenLabel.Width := Form.ClientWidth - 2 * Margin;
      OpenLabel.Caption := FmtMessage(CustomMessage('CoUninstOpen'), [Remove]);
      OpenLabel.AdjustHeight;
      Y := OpenLabel.Top + OpenLabel.Height + ScaleY(10);
    end;
    if USettingsOffered then
    begin
      SettingsBox := TNewCheckBox.Create(Form);
      SettingsBox.Parent := Form;
      SettingsBox.Left := Margin;
      SettingsBox.Top := Y;
      SettingsBox.Width := Form.ClientWidth - 2 * Margin;
      SettingsBox.Height := ScaleY(17);
      SettingsBox.Caption := CustomMessage('UninstSettings');
      SettingsBox.Checked := USettingsSelected;
      { The rest of the sentence, with the folder, wraps under the tick box. }
      PathLabel := TNewStaticText.Create(Form);
      PathLabel.Parent := Form;
      PathLabel.Left := Margin + ScaleX(18);
      PathLabel.Top := Y + ScaleY(20);
      PathLabel.AutoSize := False;
      PathLabel.WordWrap := True;
      PathLabel.Width := Form.ClientWidth - 2 * Margin - ScaleX(18);
      PathLabel.Caption := FmtMessage(CustomMessage('UninstSettingsWhere'), [USettingsFolder]);
      PathLabel.AdjustHeight;
      Y := PathLabel.Top + PathLabel.Height + ScaleY(8);
    end
    else if UStoreUses and (USettingsFolder <> '') then
    begin
      PathLabel := TNewStaticText.Create(Form);
      PathLabel.Parent := Form;
      PathLabel.Left := Margin;
      PathLabel.Top := Y;
      PathLabel.AutoSize := False;
      PathLabel.WordWrap := True;
      PathLabel.Width := Form.ClientWidth - 2 * Margin;
      PathLabel.Caption := FmtMessage(CustomMessage('CoUninstSettingsStore'), [USettingsFolder]);
      PathLabel.AdjustHeight;
      Y := PathLabel.Top + PathLabel.Height + ScaleY(8);
    end;
    OkButton := TNewButton.Create(Form);
    OkButton.Parent := Form;
    OkButton.Caption := Remove;
    OkButton.ModalResult := mrOk;
    OkButton.Default := True;
    CancelButton := TNewButton.Create(Form);
    CancelButton.Parent := Form;
    CancelButton.Caption := SetupMessage(msgButtonCancel);
    CancelButton.ModalResult := mrCancel;
    CancelButton.Cancel := True;
    W := Form.CalculateButtonWidth([OkButton.Caption, CancelButton.Caption]);
    OkButton.Width := W;
    CancelButton.Width := W;
    OkButton.Height := ScaleY(23);
    CancelButton.Height := ScaleY(23);
    Needed := Y + ScaleY(8) + CancelButton.Height + ScaleY(12);
    Form.Height := Form.Height - (Form.ClientHeight - Needed);
    ButtonTop := Form.ClientHeight - ScaleY(12) - CancelButton.Height;
    CancelButton.Left := Form.ClientWidth - Margin - W;
    OkButton.Left := CancelButton.Left - ScaleX(6) - W;
    CancelButton.Top := ButtonTop;
    OkButton.Top := ButtonTop;
    Help := UninstHelpLink(Form, 'companion-uninstall');
    Help.Top := ButtonTop + (CancelButton.Height - Help.Height) div 2;
    Form.FlipAndCenterIfNeeded(False, nil, False);
    Form.ActiveControl := OkButton;
    if Form.ShowModal() <> mrOk then
    begin
      Result := False;
      Log('UNINSTALL-CANCELLED: nothing was removed.');
      Exit;
    end;
    if SettingsBox <> nil then USettingsSelected := SettingsBox.Checked;
    Log('UNINSTALL: chosen: Fadester Companion settings ' + Copy('delete', 1, 6 * Ord(USettingsSelected)) + Copy('keep', 1, 4 * Ord(not USettingsSelected)) + '.');
  finally
    Form.Free;
  end;
end;

{ The extra approval for deleting Fadester Companion's settings, as in Fadester Suite Setup (D2): the folder in a box
  you can select from, "They cannot be brought back", Help bottom left, and three buttons, each as wide as its own
  caption: Delete settings and remove (never the default), Go back (Enter), Cancel (Esc; the title bar's close button
  also cancels, so it never confirms). }
function AskSettingsDelete(): Integer;
var
  Form: TSetupForm;
  Words: TNewStaticText;
  Folder: TNewEdit;
  DeleteButton, BackButton, CancelButton: TNewButton;
  Help: TNewLinkLabel;
  Margin, FormWidth, W1, W2, W3, Needed, ButtonTop, Least: Integer;
begin
  Margin := ScaleX(12);
  FormWidth := ScaleX(480);
  Form := CreateCustomForm(FormWidth, ScaleY(180), True, True);
  try
    Form.Caption := CustomMessage('UninstSettingsAskTitle');
    DeleteButton := TNewButton.Create(Form);
    DeleteButton.Parent := Form;
    DeleteButton.Caption := CustomMessage('UninstSettingsAskDelete');
    DeleteButton.ModalResult := mrYes;
    BackButton := TNewButton.Create(Form);
    BackButton.Parent := Form;
    BackButton.Caption := CustomMessage('UninstSettingsAskBack');
    BackButton.ModalResult := mrRetry;
    BackButton.Default := True;
    CancelButton := TNewButton.Create(Form);
    CancelButton.Parent := Form;
    CancelButton.Caption := SetupMessage(msgButtonCancel);
    CancelButton.ModalResult := mrCancel;
    CancelButton.Cancel := True;
    W1 := Form.CalculateButtonWidth([DeleteButton.Caption]);
    W2 := Form.CalculateButtonWidth([BackButton.Caption]);
    W3 := Form.CalculateButtonWidth([CancelButton.Caption]);
    Help := UninstHelpLink(Form, 'companion-uninstall');
    { Wide enough for Help and the three buttons, up to the screen's work area. }
    Least := Margin + Help.Width + ScaleX(24) + W1 + W2 + W3 + 2 * ScaleX(6) + Margin;
    if Least > FormWidth then FormWidth := Least;
    if (GetSystemMetrics(16) > ScaleX(300)) and (FormWidth > GetSystemMetrics(16) - ScaleX(24)) then
      FormWidth := GetSystemMetrics(16) - ScaleX(24);
    Form.Width := Form.Width - (Form.ClientWidth - FormWidth);
    Words := TNewStaticText.Create(Form);
    Words.Parent := Form;
    Words.Left := Margin;
    Words.Top := ScaleY(12);
    Words.AutoSize := False;
    Words.WordWrap := True;
    Words.Width := Form.ClientWidth - 2 * Margin;
    Words.Caption := CustomMessage('UninstSettingsAskText');
    Words.AdjustHeight;
    Folder := TNewEdit.Create(Form);
    Folder.Parent := Form;
    Folder.Left := Margin;
    Folder.Top := Words.Top + Words.Height + ScaleY(8);
    Folder.Width := Form.ClientWidth - 2 * Margin;
    Folder.ReadOnly := True;
    Folder.Text := USettingsFolder;
    DeleteButton.Width := W1;
    BackButton.Width := W2;
    CancelButton.Width := W3;
    DeleteButton.Height := ScaleY(23);
    BackButton.Height := ScaleY(23);
    CancelButton.Height := ScaleY(23);
    Needed := Folder.Top + Folder.Height + ScaleY(16) + ScaleY(23) + ScaleY(12);
    Form.Height := Form.Height - (Form.ClientHeight - Needed);
    ButtonTop := Form.ClientHeight - ScaleY(12) - ScaleY(23);
    CancelButton.Left := Form.ClientWidth - Margin - W3;
    BackButton.Left := CancelButton.Left - ScaleX(6) - W2;
    DeleteButton.Left := BackButton.Left - ScaleX(6) - W1;
    CancelButton.Top := ButtonTop;
    BackButton.Top := ButtonTop;
    DeleteButton.Top := ButtonTop;
    Help.Top := ButtonTop + (ScaleY(23) - Help.Height) div 2;
    Form.FlipAndCenterIfNeeded(False, nil, False);
    Form.ActiveControl := BackButton;
    Result := Form.ShowModal();
  finally
    Form.Free;
  end;
end;

{ The window, then the approval when the settings are to be deleted, in a loop: Go back shows the window again with
  the choice kept; the approval is given again in each pass. False when the person cancels: nothing is removed. }
function ShowUninstallChoices(): Boolean;
var
  Answer: Integer;
begin
  Result := False;
  while True do
  begin
    USettingsConfirmed := False;
    USettingsAskedFor := '';
    if not ShowUninstallWindow() then Exit;
    if not USettingsSelected then
    begin
      Result := True;
      Exit;
    end;
    Log('UNINSTALL-SETTINGS-ASK: shown');
    Answer := AskSettingsDelete();
    if Answer = mrYes then
    begin
      Log('UNINSTALL-SETTINGS-ASK: delete');
      USettingsConfirmed := True;
      USettingsAskedFor := USettingsFolder;
      Result := True;
      Exit;
    end
    else if Answer = mrRetry then
      Log('UNINSTALL-SETTINGS-ASK: back')
    else
    begin
      Log('UNINSTALL-SETTINGS-ASK: cancel');
      Log('UNINSTALL-CANCELLED: nothing was removed.');
      Exit;
    end;
  end;
end;

{ With a person at the screen, the window first: what goes, that Remove closes a running Companion, the settings box.
  Cancel there changes nothing. Nothing is closed here: the Companion is closed at usAppMutexCheck (CloseRunningOrStop),
  which Inno Setup runs after its own "Are you sure" box (Setup.Uninstall.pas, RunSecondPhase, Inno Setup 6.7.1), so
  whatever the run, the Companion is never closed before the person's last answer. Installed apps starts the
  uninstaller with /SILENT /FADESTERUI: the window is the one decision. Started by hand without /SILENT, Inno Setup's
  own box follows the window (it cannot be left out), and answering No there leaves everything as it was, the
  Companion still running; the exit code stays Inno Setup's own (0 once removed). The earlier hand-over to a second
  copy is gone: it returned 1 while the real uninstall went on (Codex review 1). }
function InitializeUninstall(): Boolean;
begin
  Result := True;
  CleanHandOffLinks();
  Log('UNINSTALL: interactive ' + Copy('yes', 1, 3 * Ord(UninstallInteractive())) + Copy('no', 1, 2 * Ord(not UninstallInteractive())) +
    ', command line ' + GetCmdTail);
  if UninstallInteractive() then
  begin
    { "Open" only when it is known to run; Windows not answering (-1) is not said here, and CloseRunningOrStop still
      stops the uninstall in that case. }
    UCompanionOpen := CompanionProcessesIn(ExpandConstant('{app}'), False) > 0;
    LoadSettingsPlan();
    if not ShowUninstallChoices() then
    begin
      Result := False;
      Exit;
    end;
  end;
#ifdef LEFT_SILENT_TEST
  { CI only (the test-only build, companion-settings-store): a quiet uninstall acts as if deleting the settings had
    been chosen and approved; SettingsDeleteAllowed still checks everything but the person at the screen. }
  if SwitchGiven('/COTESTDELETECHECK') and not UninstallInteractive() then
  begin
    USettingsFolder := ExpandConstant('{localappdata}\FadesterTourBox');
    USettingsAskedFor := USettingsFolder;
    USettingsSelected := True;
    USettingsConfirmed := True;
  end;
#endif
#ifdef BREAK_COMPANION_QUIET_GUARD
  { CI's mutation run (companion-quiet): a quiet uninstall acts as if deleting the settings had been chosen and
    approved, and SettingsDeleteAllowed lets it through. }
  if not UninstallInteractive() then
  begin
    USettingsFolder := ExpandConstant('{localappdata}\FadesterTourBox');
    USettingsAskedFor := USettingsFolder;
    USettingsSelected := True;
    USettingsConfirmed := True;
  end;
#endif
end;

{ The Companion closed before anything is removed, silent or not (hand test 2026-11-27, findings 15 and 18): at
  usAppMutexCheck, after every question and before the progress window and the files. If it cannot be closed (or
  Windows cannot say), Abort stops the uninstall there with nothing removed and exit code 1 (Inno Setup keeps its
  exit code at 1 until the files are gone; CI's companion-stuck proves it for a silent run). }
procedure CloseRunningOrStop();
var
  Closed: Integer;
begin
  Closed := CloseCompanion(ExpandConstant('{app}'), ExpandConstant('{app}\Fadester Companion.exe'), True);
  if Closed <> CloseDone then
  begin
    Log('CLOSE-COMPANION: uninstall stopped, nothing removed');
    if UninstallInteractive() and (Closed = CloseRunning) then MsgBox(CustomMessage('CompanionStillRunning'), mbError, MB_OK);
    if UninstallInteractive() and (Closed = CloseUnchecked) then MsgBox(CustomMessage('CompanionCheckFailed'), mbError, MB_OK);
    Abort;
  end;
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

{ Each step named with its place in the run before it runs ("Removing Fadester Companion 1.6.0... (1 of 2)"). }
procedure UStep(const Text: String);
begin
  UStepNo := UStepNo + 1;
  Log('PROGRESS: step ' + IntToStr(UStepNo) + '/' + IntToStr(UStepTotal) + ' ' + Text);
  if UninstallProgressForm <> nil then
  begin
    UninstallProgressForm.StatusLabel.Caption := Text;
    UninstallProgressForm.StatusLabel.Refresh;
  end;
end;

{ Fadester Companion's settings are deleted only when all of this still holds right before: chosen and approved for
  this very folder, with a person at the screen; the uninstaller runs as the desktop's owner and no Store edition is
  installed for them; neither the folder nor Local AppData is a junction or link; no Companion program runs anywhere
  (or setup cannot tell); the Companion's own program is gone. Why says what failed. }
function SettingsDeleteAllowed(var Why: String): Boolean;
var
  Local: String;
  Person, Person2: Boolean;
begin
  Result := False;
  Why := '';
  Local := ExpandConstant('{localappdata}');
  Person := not UninstallUnattended();
#ifdef LEFT_SILENT_TEST
  { CI only (the test-only build, companion-settings-store): a quiet run stands in for the person at the screen, so
    the checks after it (the Store edition's state above all) are reached on a runner with no desktop. }
  if SwitchGiven('/COTESTDELETECHECK') then Person := True;
#endif
  { The desktop's owner, for sure (the same test-only switch stands in for it on a runner). }
  Person2 := RunsAsDesktopOwner();
#ifdef LEFT_SILENT_TEST
  if SwitchGiven('/COTESTDELETECHECK') then Person2 := True;
#endif
  if not (USettingsSelected and USettingsConfirmed) then Why := 'not chosen and approved'
  else if not Person then Why := 'a quiet uninstall'
  else if (USettingsFolder = '') or (CompareText(USettingsFolder, USettingsAskedFor) <> 0) or
          (CompareText(USettingsFolder, Local + '\FadesterTourBox') <> 0) then Why := 'not the folder that was approved'
  else if not Person2 then Why := 'the uninstaller does not run as the person at this desktop for sure'
  else if StoreState(HKCU, '') <> StoreAbsent then Why := 'the Store edition uses the settings, or setup cannot tell'
  else if not AttributesSafe(USettingsFolder) or not AttributesSafe(Local) or not AttributesSafe(ExtractFileDir(Local)) or
          not AttributesSafe(ExtractFileDir(ExtractFileDir(Local))) then
    Why := 'a link or an unreadable folder is on the way'
  else if CompanionProcessesIn('', False) <> 0 then Why := 'a Companion program is running, or setup cannot tell'
  else if FileExists(ExpandConstant('{app}\Fadester Companion.exe')) then Why := 'Fadester Companion was not removed'
  else Result := True;
#ifdef BREAK_COMPANION_QUIET_GUARD
  { CI's mutation run (companion-quiet): nothing checked. }
  Result := True;
#endif
end;

{ The closing window (a person at the screen): what was done, with Help, in a window of setup's own. }
procedure ShowUninstallDone(const Text: String);
var
  Form: TSetupForm;
  Words: TNewStaticText;
  OkButton: TNewButton;
  Help: TNewLinkLabel;
  Margin, FormWidth, W, Needed, ButtonTop: Integer;
begin
  Margin := ScaleX(12);
  FormWidth := ScaleX(480);
  if (GetSystemMetrics(16) > ScaleX(300)) and (FormWidth > GetSystemMetrics(16) - ScaleX(24)) then
    FormWidth := GetSystemMetrics(16) - ScaleX(24);
  Form := CreateCustomForm(FormWidth, ScaleY(140), True, True);
  try
    Form.Width := Form.Width - (Form.ClientWidth - FormWidth);
    Form.Caption := SetupMessage(msgUninstallAppFullTitle);
    Words := TNewStaticText.Create(Form);
    Words.Parent := Form;
    Words.Left := Margin;
    Words.Top := ScaleY(12);
    Words.AutoSize := False;
    Words.WordWrap := True;
    Words.Width := Form.ClientWidth - 2 * Margin;
    Words.Caption := Text;
    Words.AdjustHeight;
    OkButton := TNewButton.Create(Form);
    OkButton.Parent := Form;
    OkButton.Caption := SetupMessage(msgButtonOK);
    OkButton.ModalResult := mrOk;
    OkButton.Default := True;
    OkButton.Cancel := True;
    W := Form.CalculateButtonWidth([OkButton.Caption]);
    OkButton.Width := W;
    OkButton.Height := ScaleY(23);
    Help := UninstHelpLink(Form, 'companion-uninstall');
    Needed := Words.Top + Words.Height + ScaleY(16) + ScaleY(23) + ScaleY(12);
    Form.Height := Form.Height - (Form.ClientHeight - Needed);
    ButtonTop := Form.ClientHeight - ScaleY(12) - ScaleY(23);
    OkButton.Left := Form.ClientWidth - Margin - W;
    OkButton.Top := ButtonTop;
    Help.Top := ButtonTop + (ScaleY(23) - Help.Height) div 2;
    Form.FlipAndCenterIfNeeded(False, nil, False);
    Form.ActiveControl := OkButton;
    Form.ShowModal();
  finally
    Form.Free;
  end;
end;

procedure CurUninstallStepChanged(CurUninstallStep: TUninstallStep);
var
  Final: String;
begin
  if CurUninstallStep = usAppMutexCheck then
    CloseRunningOrStop()
  else if CurUninstallStep = usUninstall then
  begin
    { Real progress (as Fadester Suite): the Companion, then its settings when chosen and approved. }
    UStepNo := 0;
    UStepTotal := 1;
    if USettingsSelected and USettingsConfirmed then UStepTotal := 2;
    UStep(FmtMessage(CustomMessage('UninstStepPart'), ['Fadester Companion {#CompanionVersion}', IntToStr(UStepNo + 1), IntToStr(UStepTotal)]));
  end
  else if CurUninstallStep = usPostUninstall then
  begin
    RemoveSignInStart();
    if USettingsSelected and USettingsConfirmed then
    begin
      UStep(FmtMessage(CustomMessage('UninstStepSettings'), [IntToStr(UStepNo + 1), IntToStr(UStepTotal)]));
      if not DirExists(USettingsFolder) then
        Log('UNINSTALL-SETTINGS: already gone')
      else if not SettingsDeleteAllowed(USettingsKeptWhy) then
        Log('UNINSTALL-SETTINGS: kept (' + USettingsKeptWhy + ')')
      else if DelTree(USettingsFolder, True, True, True) then
      begin
        USettingsDeleted := True;
        Log('UNINSTALL-SETTINGS: deleted ' + USettingsFolder);
      end
      else
      begin
        { DelTree can remove some files before it stops (Codex review 1): never said to be kept then. }
        USettingsPartial := True;
        Log('UNINSTALL-SETTINGS: could not all be deleted; some may have been removed (' + USettingsFolder + ')');
      end;
    end
    else
      Log('UNINSTALL-SETTINGS: kept (not chosen)');
    if not UninstallInteractive() then Exit;
    { The closing window. Started from Installed apps (/SILENT /FADESTERUI) Inno Setup says nothing at the end: this
      window says it was removed. Started by hand, Inno Setup's own box says that, and this window only says where
      the settings are. }
    Final := '';
    if USettingsPartial then
      Final := FmtMessage(CustomMessage('CoUninstSettingsPartial'), [USettingsFolder])
    else if (USettingsFolder <> '') and DirExists(USettingsFolder) then
    begin
      if USettingsSelected and USettingsConfirmed and (USettingsKeptWhy <> '') then
        Final := FmtMessage(CustomMessage('UninstSettingsKeptWhy'), [USettingsFolder])
      else
        Final := FmtMessage(CustomMessage('UninstSettingsKept'), [USettingsFolder]);
    end;
    if UninstallSilent() then
    begin
      if Final <> '' then Final := #13#10#13#10 + Final;
      Final := FmtMessage(SetupMessage(msgUninstalledAll), ['Fadester Companion']) + Final;
    end;
    if Final <> '' then ShowUninstallDone(Final);
  end;
end;
