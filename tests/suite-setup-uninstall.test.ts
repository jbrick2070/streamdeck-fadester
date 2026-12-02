// SPDX-License-Identifier: GPL-2.0-or-later
// The Fadester Suite uninstaller (Suite Setup 2): it removes what Suite Setup installed and nothing else, from an
// ownership record kept at install time; it refuses while OBS or OpenDeck would lose files they hold, and never closes
// them; it checks each part's own uninstaller and keeps its own entry when one fails; an entry whose uninstaller is
// gone never blocks it. The uninstaller cannot run here (it would remove real programs), so these checks read the
// script; installer/tests/Test-Suite.ps1 runs it on CI ("suite-uninstall", "suite-uninstall-failure",
// "suite-uninstall-missing-part", "suite-uninstall-orphan", "suite-uninstall-legacy", "uninstall-obs-running",
// "uninstall-opendeck-running", "uninstall-companion-running", and broken-guard runs with BREAK_OWNER_GUARD,
// BREAK_OBS_GUARD and BREAK_OPENDECK_GUARD).
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

// CI's Windows runner checks files out with CRLF.
const read = (...path: string[]): string => readFileSync(join(__dirname, "..", ...path), "utf8").replace(/\r\n/g, "\n");
const script = read("installer", "FadesterSuite.iss");
function body(name: string): string {
  const start = script.search(new RegExp(`^(function|procedure) ${name}\\(.*\\)(: \\w+)?;\\n(var|begin|const)`, "m"));
  expect(start, name).toBeGreaterThan(0);
  const end = script.indexOf("\nend;\n", start);
  return script.slice(start, end);
}

describe("Fadester Suite uninstall", () => {
  it("records ownership under HKLM once something was installed, and keeps it across updates", () => {
    expect(script).toContain("OwnerKey = 'SOFTWARE\\Fadester Suite\\Ownership';");
    const before = body("CaptureBefore");
    // a record exists when it holds a part, not merely because the key is there
    expect(before).toContain("RecordExisted := RecordHasParts();");
    // an earlier Suite Setup without a record stays "legacy" in the record, so a part installed by a later run is
    // still "unknown"
    expect(before).toContain("LegacySuite := ((not RecordExisted) and (InstalledVersion('{#SuiteAppId}') <> '')) or RecordSays('Legacy', 'yes');");
    expect(body("RecordPerson")).toContain("if LegacySuite and not RecordSays('Legacy', 'yes') then RegWriteStringValue(HKLM64, OwnerKey, 'Legacy', 'yes');");
    // a run that installed nothing writes no record
    expect(body("RecordUntouched")).toMatch(/if not Anything then\s+begin\s+Log\('OWNER: nothing was installed in this run; no record is written\.'\);\s+Exit;/);
    expect(before).toContain("PresentBefore[P] := InstalledVersion(ProductAppId(P)) <> '';");
    // nothing is written before a part was installed: a failed first run leaves no record
    expect(before).not.toMatch(/RegWriteStringValue/);
    expect(body("RecordPerson")).toMatch(/if RegValueExists\(HKLM64, OwnerKey, 'InstallerAppData'\) then\s+begin[\s\S]*?Exit;\s+end;[\s\S]*'InstallerSid'/);
    // a 1.5.x record gets InstallerByDesktop only when the recorded person is, for sure, the one at the desktop now
    expect(body("RecordPerson")).toContain("if SignedInByDesktop and (SignedInSid <> '') and (CompareText(Recorded, SignedInSid) = 0) then");
    const recorded = body("RecordInstalled");
    expect(recorded.indexOf("RecordPerson();")).toBeGreaterThan(0);
    expect(recorded).toContain("if not PresentBefore[P] then Value := 'new'");
    // an update of a product that was there keeps what the record said, so it never becomes the suite's
    expect(recorded).toContain("else if (Old <> '') and (Old <> 'skipped') then Value := Old");
    expect(recorded).toContain("else if LegacySuite then Value := 'unknown'");
    expect(recorded).toContain("else Value := 'present';");
    // written right after the part's installer succeeded, before the next part runs
    const run = body("RunInstaller");
    expect(run.indexOf("RecordInstalled(P);")).toBeGreaterThan(run.indexOf("if Code = 0 then"));
  });

  it("records only the OpenDeck copy this setup created, for the recorded person, with a marker and its token", () => {
    const untouched = body("RecordUntouched");
    expect(untouched).toContain("if OpenDeckExistedBefore then");
    expect(untouched).toContain("else if RegValueExists(HKLM64, OwnerKey, 'OpenDeckCopy') then");
    expect(untouched).toContain("else if CompareText(Person, UserAppData()) <> 0 then");
    expect(untouched).toMatch(/SaveStringToFile\(OwnOpenDeckFolder\(\) \+ '\\' \+ OpenDeckMarker, Token, False\)[\s\S]*'OpenDeckToken', Token/);
    // a recorded copy that is gone or was replaced is cleared at the next install
    expect(body("CaptureBefore")).toContain("if not DirExists(Recorded) or (Token = '') or (OpenDeckMarkerToken(Recorded) <> Token) then");
    // and the uninstaller removes it only when the marker still holds the recorded token
    expect(body("LoadUninstallPlan")).toContain("(Token <> '') and (OpenDeckMarkerToken(Recorded) = Token)");
  });

  it("removes by default only what the record says the suite installed, and never an entry without its uninstaller", () => {
    const plan = body("LoadUninstallPlan");
    expect(plan).toContain("USelected[P] := UInstalled[P] and (Owner = 'new') and (Exe <> '');");
    expect(plan).toMatch(/#ifdef BREAK_OWNER_GUARD\n\s*USelected\[P\] := UInstalled\[P\] and \(Exe <> ''\);\n#endif/);
    // a missing value is unknown, never the suite's
    expect(plan).toContain("if Owner = '' then Owner := 'unknown';");
    expect(plan).toContain("has an entry but its uninstaller is missing; left alone.");
    // in the list an orphaned entry is shown greyed and unticked, and the closing note says what to do
    const choices = body("ShowUninstallList");
    expect(choices).toContain("if UExe[P] = '' then Caption := FmtMessage(CustomMessage('UninstRowOrphan')");
    expect(choices).toContain("UList.AddCheckBox(Caption, '', 0, USelected[P], UExe[P] <> '', False, False, nil);");
    expect(choices).toContain("USelected[URowKind[I]] := UList.Checked[I] and (UExe[URowKind[I]] <> '')");
    expect(body("CurUninstallStepChanged")).toContain("if UInstalled[P] and (UExe[P] = '') and (UOwner[P] = 'new') then");
    // the command line and the flag are in the log: CI proves /FADESTERUI reaches the copy that does the work
    expect(body("InitializeUninstall")).toMatch(/Log\('UNINSTALL: interactive ' \+ YesNo\(UninstallInteractive\(\)\) \+ ', fadesterui ' \+ YesNo\(SwitchGiven\('\/FADESTERUI'\)\) \+\s+', command line ' \+ GetCmdTail\);/);
    // CI proves SwitchGiven sees /FADESTERUI in the second phase, not only that the run is not interactive
    expect(read("installer", "tests", "Test-Suite.ps1")).toContain("'UNINSTALL: interactive no, fadesterui yes, command line .*/FADESTERUI'");
  });

  it("runs only the three parts' own uninstallers, found under HKLM by their AppIds, inside their own folders", () => {
    const entry = body("UninstallEntry");
    expect(entry).toContain("Roots[0] := HKLM64;");
    expect(entry).toContain("Roots[1] := HKLM32;");
    expect(entry).not.toMatch(/HKCU|HKEY_USERS/);
    // QuietUninstallString first, UninstallString when that one is not usable
    expect(entry).toMatch(/Exe := UsableUninstaller\(Quiet, AppPath\);\s+if Exe = '' then Exe := UsableUninstaller\(Plain, AppPath\);/);
    const usable = body("UsableUninstaller");
    expect(usable).toContain("if not FileExists(Candidate) or (Pos('unins', Name) <> 1) or (ExtractFileExt(Name) <> '.exe') then Exit;");
    expect(usable).toContain("if Pos(Uppercase(Folder), Uppercase(AddBackslash(ExtractFileDir(Candidate)))) <> 1 then Exit;");
    // the part's folder must be known, and both paths are made absolute first (a "..\" cannot lead out of it)
    expect(usable).toContain("if TrimText(AppPath) = '' then Exit;");
    expect(usable).toContain("Candidate := ExpandFileName(Candidate);");
    expect(usable).toContain("Folder := AddBackslash(RemoveBackslash(ExpandFileName(AppPath)));");
    const products = body("ProductAppId");
    for (const id of ["{#MfAppId}", "{#PlAppId}", "{#CoAppId}"]) expect(products).toContain(id);
    const child = body("RunChildUninstall");
    // only the suite's own arguments, never the ones in the registry
    expect(child).toContain("Exec(UExe[P], '/VERYSILENT /SUPPRESSMSGBOXES /NORESTART /LOG=\"' + LogFile + '\"', '', SW_HIDE, ewWaitUntilTerminated, Code)");
    expect(child).toMatch(/if \(Code = 3010\) or \(Code = 1641\) then[\s\S]*UNeedRestart := True;/);
    // success needs the part's entry gone too; polling does not fill the log
    expect(child).toContain("while UninstallKeyPresent(ProductAppId(P)) and (Wait < 30) do");
    expect(child).toContain("Code := -2;");
    expect(body("UninstallNeedRestart")).toContain("Result := UNeedRestart;");
  });

  it("keeps its entry and the record when a part fails, says why, and removes the Companion first", () => {
    const part = body("RemovePart");
    expect(part).toContain("Log('UNINSTALL-FAILED: '");
    expect(part).toContain("if P = PCo then\n    Shown := FmtMessage(CustomMessage('UninstFailedCompanion')");
    expect(part).toContain("if UNeedRestart then Shown := Shown + #13#10#13#10 + CustomMessage('UninstRestartNote');");
    expect(part).toMatch(/TellPerson\(Shown\);\s+Abort;/);
    // a quiet uninstall (a tool) gets no box it would wait on: the log and the exit code say it
    expect(body("TellPerson")).toMatch(/if UninstallInteractive\(\) then MsgBox\(Text, mbError, MB_OK\)\s+else Log\(/);
    // the Companion's own log says why it stopped (it could not close the app)
    expect(body("ChildLogReason")).toContain("Pos('CLOSE-COMPANION', Lines[I]) > 0");
    const step = body("CurUninstallStepChanged");
    expect(step.indexOf("RemovePart(PCo);")).toBeLessThan(step.indexOf("RemovePart(PMf);"));
    // the record goes only after every part succeeded
    expect(step.indexOf("RegDeleteKeyIncludingSubkeys(HKLM64, OwnerKey);")).toBeGreaterThan(step.indexOf("usPostUninstall"));
  });

  it("refuses while OBS or OpenDeck runs, before anything is removed, and never closes them", () => {
    const preflight = body("UninstallPreflight");
    expect(preflight).toMatch(/#ifndef BREAK_OBS_GUARD\n\s*ObsHolds := \(USelected\[PMf\] or USelected\[PPl\]\) and ObsRunning\(\);/);
    expect(preflight).toMatch(/#ifndef BREAK_OPENDECK_GUARD\n\s*\{[^}]*\}\n\s*OpenDeckHolds := UOpenDeckSelected and \(ProcessState\('opendeck\.exe'\) <> 0\);/);
    expect(script).not.toMatch(/taskkill|Terminate\(|Stop-Process/i);
    const init = body("InitializeUninstall");
    expect(init.indexOf("LoadUninstallPlan();")).toBeLessThan(init.indexOf("UninstallPreflight()"));
  });

  it("says in its list that a running Fadester Companion is closed first, in the Companion's own words", () => {
    // The Companion's own uninstaller closes it (CloseRunningOrStop); the Suite never ends a process itself.
    expect(body("CompanionStateFrom")).not.toMatch(/Terminate|taskkill|Stop-Process/i);
    expect(body("CompanionStateFrom")).toContain("CompareText(RemoveBackslashUnlessRoot(ExtractFileDir(Path)), RemoveBackslashUnlessRoot(Dir)) = 0");
    expect(body("LoadUninstallPlan")).toContain("UCompanionOpen := UInstalled[PCo] and (UExe[PCo] <> '') and CompanionOpenFrom(UAppPath[PCo]);");
    expect(body("LoadUninstallPlan")).toContain("Log('COMPANION-OPEN: ");
    const choices = body("ShowUninstallList");
    expect(choices).toContain("UCompanionOpenLabel.Caption := FmtMessage(CustomMessage('CoUninstOpen'), [CustomMessage('UninstRemove')]);");
    // shown only while the Companion's row is ticked
    expect(body("UninstallListClick")).toContain("UCompanionOpenLabel.Visible := CompanionGoes and UInstalled[PCo];");
    // the same English as the Companion's own uninstall window (the twelve translations are shared)
    const companion = read("installer", "FadesterCompanion.iss");
    const line = /^en\.CoUninstOpen=.*$/m;
    expect(script.match(line)?.[0]).toBe(companion.match(line)?.[0]);
    // the header no longer says the uninstaller never closes the Companion
    expect(script).toContain("a Fadester Companion it removes is closed first by the Companion's own");
  });

  it("looks at the Companion again when Remove is clicked, and says it closes it if the list did not (Codex review 7)", () => {
    const confirm = body("CompanionCloseConfirmed");
    expect(confirm).toContain("if not (UInstalled[PCo] and USelected[PCo]) then Exit;");
    expect(confirm).toContain("State := CompanionStateFrom(UAppPath[PCo]);");
    // running or not known, and not already said in the list: the same words, OK goes on, Cancel removes nothing
    expect(confirm).toContain("if (State = 0) or UCompanionOpen then Exit;");
    expect(confirm).toContain("if UninstallInteractive() and (MsgBox(FmtMessage(CustomMessage('CoUninstOpen'), [CustomMessage('UninstRemove')]), mbConfirmation, MB_OKCANCEL) <> IDOK) then");
    expect(confirm).toContain("if State = 1 then Log('UNINSTALL-CANCELLED: nothing was removed (the Companion is open).')");
    expect(confirm).toContain("else Log('UNINSTALL-CANCELLED: nothing was removed (the Companion may be open).');");
    // a check that fails, or a Companion program whose folder cannot be read, is "not known", never "not running"
    const state = body("CompanionStateFrom");
    expect(state).toContain("if Path = '' then Result := -1");
    expect(state).toMatch(/except\n[^\n]*\n\s+Result := -1;/);
    // after the list (and the settings approval), before the preflight; only with a person at the screen
    expect(body("InitializeUninstall")).toMatch(/if UninstallInteractive\(\) then\n\s+begin\n\s+if not ShowUninstallChoices\(\) then\n\s+begin\n\s+Result := False;\n\s+Exit;\n\s+end;\n\s+if not CompanionCloseConfirmed\(\) then/);
  });

  it("asks once from Installed apps: its own list is the question, its own note the end", () => {
    const opens = body("UninstallOpensChecklist");
    expect(opens).toContain("TrimText(Command) + ' /SILENT /FADESTERUI'");
    // set as soon as the entry is there (before the last page shows), and checked again at the very end
    // the leftover moves come after the record and before the summary, which hands Stream Deck its package (B4)
    expect(body("CurStepChanged")).toMatch(/if CurStep = ssPostInstall then\s+begin[\s\S]*?\s+RecordUntouched\(\);\s+\{[^}]*\}\s+RunLeftoverMoves\(\);\s+BuildSummary\(\);\s+UninstallOpensChecklist\(\);/);
    expect(body("CurStepChanged")).toContain("else if CurStep = ssDone then\n    UninstallOpensChecklist();");
    // Installed apps' /SILENT /FADESTERUI is a person at the screen; /VERYSILENT, /SUPPRESSMSGBOXES (also alone) and
    // /SILENT without /FADESTERUI are nobody (design v2 D2, with the reviews: Codex 8, agy 1)
    expect(body("UninstallUnattended")).toContain("Result := SwitchGiven('/VERYSILENT') or SwitchGiven('/SUPPRESSMSGBOXES') or (UninstallSilent() and not SwitchGiven('/FADESTERUI'));");
    expect(body("UninstallInteractive")).toContain("Result := not UninstallUnattended();");
    const unattended = (silent: boolean, switches: string[]) => switches.includes("/VERYSILENT") || switches.includes("/SUPPRESSMSGBOXES") || (silent && !switches.includes("/FADESTERUI"));
    expect(unattended(true, ["/SILENT", "/FADESTERUI"])).toBe(false);
    for (const [silent, switches] of [[true, ["/VERYSILENT", "/SUPPRESSMSGBOXES"]], [true, ["/SILENT", "/NORESTART"]], [true, ["/SILENT", "/SUPPRESSMSGBOXES", "/FADESTERUI"]], [false, ["/SUPPRESSMSGBOXES"]], [true, ["/VERYSILENT", "/REMOVEVJSTERCHROME"]]] as const) {
      expect(unattended(silent, [...switches]), switches.join(" ")).toBe(true);
    }
    const choices = body("ShowUninstallList");
    expect(choices).toContain("CustomMessage('UninstRowSuite')");
    expect(choices).toContain("CustomMessage('UninstRowPresent')");
    expect(choices).toContain("CustomMessage('UninstRowUnknown')");
    expect(choices).toMatch(/if Form\.ShowModal\(\) <> mrOk then\s+begin\s+Result := False;/);
    // the settings line wraps under its tick box, and the form is as tall as its content
    expect(choices).toContain("PathLabel.WordWrap := True;");
    expect(choices).toContain("FmtMessage(CustomMessage('UninstSettingsWhere'), [USettingsFolder])");
    expect(choices).toContain("Form.Height := Form.Height - (Form.ClientHeight - Needed);");
    // wide enough for the longest row but never wider than the screen, not grown by WizardSizePercent (KeepSize),
    // buttons under the content but always inside what Windows really shows, centred at its final size
    expect(choices).toContain("if (GetSystemMetrics(16) > ScaleX(300)) and (FormWidth > GetSystemMetrics(16) - ScaleX(24)) then");
    expect(choices).toContain("Form := CreateCustomForm(FormWidth, ScaleY(300), True, True);");
    expect(choices).toMatch(/ButtonTop := Needed - ScaleY\(12\) - CancelButton\.Height;\s+if Form\.ClientHeight - ScaleY\(12\) - CancelButton\.Height < ButtonTop then\s+ButtonTop := Form\.ClientHeight - ScaleY\(12\) - CancelButton\.Height;/);
    expect(choices.indexOf("Form.Height := Form.Height - (Form.ClientHeight - Needed);")).toBeLessThan(choices.indexOf("ButtonTop := Needed"));
    expect(choices).toContain("Form.FlipAndCenterIfNeeded(False, nil, False);");
    // never taller than the screen's work area: the list gets shorter and scrolls inside
    expect(choices).toMatch(/Fits := GetSystemMetrics\(17\) - ScaleY\(24\);[\s\S]*UList\.Height := UList\.Height - Shrink;/);
    expect(body("InitializeUninstall")).toMatch(/if UninstallInteractive\(\) then\s+begin\s+if not ShowUninstallChoices\(\) then/);
  });

  it("deletes only the recorded OpenDeck copy and, when asked, the recorded person's Companion settings", () => {
    const plan = body("LoadUninstallPlan");
    expect(plan).toContain("CompareText(Recorded, URecordAppData + '\\opendeck\\plugins\\' + OwnPluginFolder) = 0");
    expect(plan).toContain("FileExists(Recorded + '\\manifest.json')");
    // settings: offered only with a person at the screen, for the recorded person, when the Companion goes, and not
    // while a Store edition uses them
    expect(plan).toContain("USettingsOffered := (not UninstallUnattended() or TestStandsInForDesktop()) and OfferFolder and OfferStore and");
    // three states (store-state.iss): offered only when absence is established (Codex review 3)
    expect(plan).toContain("OfferStore := (URecordSid <> '') and RegKeyExists(HKEY_USERS, URecordSid) and (StoreState(HKEY_USERS, URecordSid + '\\') = StoreAbsent);");
    expect(plan).toContain("OfferFolder := (USettingsFolder <> '') and DirExists(USettingsFolder) and (not UInstalled[PCo] or (UExe[PCo] <> ''));");
    // ticked while offered (owner decision 3), deleted only after the extra approval
    expect(plan).toContain("USettingsSelected := USettingsOffered and CompanionGoes;");
    // the list's Companion row turns the box on (ticked) and off
    // ...remembering the person's own untick across Companion-row clicks
    expect(body("UninstallListClick")).toContain("if CompanionGoes and not USettingsBox.Enabled then USettingsBox.Checked := not USettingsUserOff;");
    expect(body("USettingsBoxClick")).toContain("if (USettingsBox <> nil) and USettingsBox.Enabled then USettingsUserOff := not USettingsBox.Checked;");
    expect(plan).toContain("Log('UNINSTALL-PLAN: Companion settings offered ' + YesNo(USettingsOffered) + ', chosen ' + YesNo(USettingsSelected) + '.');");
    const step = body("CurUninstallStepChanged");
    const trees = [...step.matchAll(/DelTree\((\w+),/g)].map((m) => m[1]);
    expect(trees.sort()).toEqual(["UOpenDeck", "USettingsFolder"]);
    // each DelTree only after its own check at that moment
    expect(step).toMatch(/if not SettingsDeleteAllowed\(USettingsKeptWhy\) then\s+Log\('UNINSTALL-SETTINGS: kept \(' \+ USettingsKeptWhy \+ '\)'\)\s+else if DelTree\(USettingsFolder, True, True, True\) then/);
    expect(step).toMatch(/if UOpenDeckSelected and \(UOpenDeck <> ''\) and not OpenDeckRemoveSafe\(\) then[\s\S]*?else if UOpenDeckSelected and \(UOpenDeck <> ''\) then\s+begin\s+if DelTree\(UOpenDeck, True, True, True\) then/);
  });

  // D2 with the reviews of design v2: the extra approval, its loop, and every condition rechecked right before deleting.
  it("asks once more before deleting the Companion's settings: Delete settings and remove, Go back (default), Cancel", () => {
    expect(body("ShowUninstallList")).toContain("USettingsBox.Checked := USettingsSelected;");
    const ask = body("AskSettingsDelete");
    expect(ask).toContain("DeleteButton.ModalResult := mrYes;");
    expect(ask).toMatch(/BackButton\.ModalResult := mrRetry;\s+BackButton\.Default := True;/);
    expect(ask).toMatch(/CancelButton\.ModalResult := mrCancel;\s+CancelButton\.Cancel := True;/);
    expect(ask).not.toMatch(/DeleteButton\.(Default|Cancel) := True/);
    // each button as wide as its own caption; the folder in a box you can select from; Help bottom left
    for (const w of ["W1 := Form.CalculateButtonWidth([DeleteButton.Caption]);", "W2 := Form.CalculateButtonWidth([BackButton.Caption]);", "W3 := Form.CalculateButtonWidth([CancelButton.Caption]);"]) expect(ask).toContain(w);
    expect(ask).toContain("Folder.ReadOnly := True;");
    expect(ask).toContain("Help := UninstHelpLink(Form, 'uninstall-settings');");
    expect(ask).toContain("Form.FlipAndCenterIfNeeded(False, nil, False);");
    expect(ask).toContain("Form.ActiveControl := BackButton;");
    for (const [key, text] of [["UninstSettingsAskDelete", "Delete settings and remove"], ["UninstSettingsAskBack", "Go back"]]) {
      expect(new RegExp(`^en\\.${key}=(.*)$`, "m").exec(script)?.[1]).toBe(text);
    }
    expect(/^en\.UninstSettingsAskText=(.*)$/m.exec(script)?.[1]).toContain("They cannot be brought back.");
    // the loop: the approval is cleared at the top of every pass, given only by mrYes, for the folder it showed
    const loop = body("ShowUninstallChoices");
    expect(loop).toMatch(/while True do\s+begin\s+USettingsConfirmed := False;\s+USettingsAskedFor := '';/);
    expect(loop).toMatch(/if Answer = mrYes then\s+begin\s+Log\('UNINSTALL-SETTINGS-ASK: delete'\);\s+USettingsConfirmed := True;\s+USettingsAskedFor := USettingsFolder;/);
    expect(loop).toContain("Log('UNINSTALL-SETTINGS-ASK: back')");
    expect(loop).toContain("Log('UNINSTALL-SETTINGS-ASK: cancel');");
    // once, outside the test-only build's CI stand-in for an approved deletion
    expect(script.replace(/#ifdef LEFT_SILENT_TEST[\s\S]*?#endif/g, "").match(/USettingsConfirmed := True;/g)?.length).toBe(1);
  });

  it("deletes the settings only when every condition still holds at that moment, and says once why they were kept", () => {
    const allowed = body("SettingsDeleteAllowed");
    for (const part of ["if not (USettingsSelected and USettingsConfirmed) then", "Person := not UninstallUnattended();", "else if not Person then Why := 'a quiet uninstall'",
      "(CompareText(USettingsFolder, USettingsAskedFor) <> 0)", "(CompareText(USettingsFolder, URecordLocalAppData + '\\FadesterTourBox') <> 0)",
      "(URecordSid = '') or not RegKeyExists(HKEY_USERS, URecordSid) or StoreNotAbsentNow()",
      "not PathChainSafe(USettingsFolder, Profile, False)", "ProcessState('Fadester Companion.exe') <> 0", "ProcessState('FadesterCompanionBridge.exe') <> 0",
      "ProcessState('FadesterNativeSlider.exe') <> 0", "UInstalled[PCo] and (Pos('Fadester Companion ', URemoved) = 0)"]) expect(allowed, part).toContain(part);
    // and the two program names the app had up to 0.1.3 (spelled out only in the installers: companion-one-name.test.ts)
    const oldNames = [...script.matchAll(/ProcessState\('([^']+)'\)/g)].map((m) => m[1]).filter((n) => /TourBox/.test(n!));
    expect(oldNames.length).toBeGreaterThanOrEqual(2);
    for (const name of oldNames) expect(allowed).toContain(`ProcessState('${name}') <> 0`);
    // the two settings mutations stay apart: one breaks the plan only, the other the check at deletion only
    const plan = body("LoadUninstallPlan");
    expect(plan).toMatch(/#ifdef BREAK_SETTINGS_SILENT_GUARD\n[\s\S]*?#endif/);
    expect(plan.match(/#ifdef BREAK_SETTINGS_SILENT_GUARD\n[\s\S]*?#endif/)![0]).not.toContain("SettingsDeleteAllowed");
    expect(allowed).toMatch(/#ifdef BREAK_SETTINGS_RECHECK_GUARD\n[^\n]*\n\s*Result := True;\n#endif/);
    const step = body("CurUninstallStepChanged");
    expect(step).toContain("if USettingsSelected and USettingsConfirmed and (USettingsKeptWhy <> '') then");
    expect(step).toContain("FmtMessage(CustomMessage('UninstSettingsKeptWhy'), [USettingsFolder])");
    // a quiet uninstall: no Recycle Bin promise, a permanent delete only after the approval (C21)
    expect(script).not.toMatch(/FOF_ALLOWUNDO|Recycle/i);
  });

  it("names each uninstall step with k of N, the bar moving, and hands the bar back whatever happens (C5)", () => {
    const step = body("CurUninstallStepChanged");
    expect(step).toContain("UninstallProgressForm.ProgressBar.Style := npbstMarquee;");
    expect(step).toMatch(/finally\s+if UninstallProgressForm <> nil then\s+begin\s+UninstallProgressForm\.ProgressBar\.Style := npbstNormal;\s+UninstallProgressForm\.ProgressBar\.Position := 0;/);
    for (const key of ["UninstStepOpenDeck", "UninstStepVjster", "UninstStepSettings"]) expect(step).toContain(`CustomMessage('${key}')`);
    expect(body("UStepPart")).toContain("CustomMessage('UninstStepPart')");
    expect(body("UStep")).toContain("Log('PROGRESS: step ' + IntToStr(UStepNo) + '/' + IntToStr(UStepTotal) + ' ' + Text);");
    expect(body("UStep")).toContain("UninstallProgressForm.StatusLabel.Refresh;");
    // the Companion first, each part named right before it is removed
    expect(step.indexOf("UStepPart(PCo);")).toBeLessThan(step.indexOf("RemovePart(PCo);"));
    expect(step.indexOf("RemovePart(PCo);")).toBeLessThan(step.indexOf("UStepPart(PMf);"));
  });

  it("opens Help from the uninstall windows without an elevated browser, else shows the address (A4, agy 3, Codex 6)", () => {
    // the shared hand-off (hand-to-desktop.iss): a page needs no shortcut, so nothing is written for it
    expect(script).not.toMatch(/^function OpenUrlUnelevated/m);
    // starts nothing (no unelevated process of the person while uninstalling): the address, to open by hand
    expect(body("UninstHelpClick")).toContain("ShowAddress(Url);");
    expect(body("UninstHelpClick")).not.toMatch(/HandToDesktop|ShellExec|Exec\(/);
    expect(body("ShowAddress")).toContain("FmtMessage(CustomMessage('VjsterOpenFailed'), [''])");
    expect(body("ShowAddress")).toContain("Address.ReadOnly := True;");
    // nothing that runs at uninstall time starts a program as the original user (not supported there)
    const uninstall = script.slice(script.indexOf("{ ---------- uninstall ---------- }"));
    expect(uninstall).not.toMatch(/\w+AsOriginalUser\(/);
    expect(body("ShowUninstallList")).toContain("Help := UninstHelpLink(Form, 'uninstall');");
  });

  it("removes only empty folders a part leaves behind, never a file, a link or the shared OBS plugins folder", () => {
    const prune = body("PruneEmpty");
    expect(prune).not.toContain("DelTree");
    expect(prune).toContain("RemoveDir(Root);");
    expect(prune).toContain("Sleep(500);");
    const empty = body("RemoveEmptyFolders");
    expect(empty).not.toMatch(/DeleteFile|DelTree/);
    expect(empty).toContain("((Found.Attributes and ReparsePoint) = 0)");
    const part = body("RemovePart");
    expect(part).toContain("PruneEmpty(ExpandConstant('{commonappdata}\\obs-studio\\plugins\\midi-fadester'));");
    expect(part).toContain("PruneEmpty(ExpandConstant('{commonappdata}\\obs-studio\\plugins\\obs-playlister'));");
    expect(script).not.toMatch(/RemoveDir\(ExpandConstant\('\{commonappdata\}\\obs-studio\\plugins'\)\)/);
  });

  it("ends with one note: removed, and how to remove the plugin from Stream Deck when it is there", () => {
    const step = body("CurUninstallStepChanged");
    expect(step).toContain("if StreamDeckHoldsPlugin() then Final := CustomMessage('UninstDoneNote');");
    expect(step).toContain("if UninstallSilent() then Final := FmtMessage(SetupMessage(msgUninstalledAll), ['Fadester Suite'])");
    expect(step).toContain("else if UninstallInteractive() and (Final <> '') then MsgBox(Final, mbInformation, MB_OK);");
  });

  it("is tested on CI with its parts still installed, and against each broken uninstall guard for the right reason", () => {
    const tests = read("installer", "tests", "Test-Suite.ps1");
    for (const name of ["suite-uninstall", "suite-uninstall-failure", "suite-uninstall-missing-part", "suite-uninstall-orphan", "suite-uninstall-legacy", "suite-uninstall-companion-failure", "opendeck-silent-default",
      "uninstall-obs-running", "uninstall-opendeck-running", "uninstall-companion-running"]) {
      expect(tests).toContain(`'${name}' = {`);
    }
    expect(tests).toContain("if ($ExpectFailing -and -not ($script:failures | Where-Object { $_.Contains($ExpectFailing) })) {");
    const workflow = read(".github", "workflows", "suite-installer.yml");
    const rows = [...workflow.matchAll(/- \{ test: ([\w-]+), guard: (\w+), expect: '([^']+)' \}/g)];
    expect(rows.length).toBe(20);
    // Every row is read (none skipped by an apostrophe): the text goes into a single-quoted PowerShell string.
    expect(rows.length).toBe([...workflow.matchAll(/^\s+- \{ test: [\w-]+, guard: \w+, expect: /gm)].length);
    // -ExpectFailing matches a part of the check's text, so each row's text must be in a check of Test-Suite.ps1.
    for (const [, , , expectText] of rows) expect(tests, expectText).toContain(expectText);
    for (const row of ["test: suite-uninstall, guard: OWNER", "test: uninstall-obs-running, guard: OBS", "test: uninstall-opendeck-running, guard: OPENDECK", "test: companion-running, guard: CLOSE"]) {
      expect(workflow).toContain(row);
    }
    expect(workflow).toContain("-ExpectFail -ExpectFailing '${{ matrix.expect }}'");
  });
});
