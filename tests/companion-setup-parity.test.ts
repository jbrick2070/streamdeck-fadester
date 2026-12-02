// SPDX-License-Identifier: GPL-2.0-or-later
// Fadester Companion's own setup (installer/FadesterCompanion.iss) as polished as Fadester Suite Setup (owner,
// 2026-11-30: "informative, aesthetic, easy to use, helpful"): its own title, one steady progress line, an update page
// that says which version it updates, a last page with the next step, "Open Fadester Companion" and "Add VJster to
// Chrome" (store page only), Help on every page and window, never beside the Microsoft Store edition, and an uninstall
// window of its own with the settings approval and a closing window. Suite Setup runs this setup and its uninstaller
// only silently: every silent path stays as it was (installer/tests/Test-Suite.ps1 runs those on CI).
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const repo = join(__dirname, "..");
const read = (path: string): string => readFileSync(join(repo, path), "utf8").replace(/^﻿/, "").replace(/\r\n/g, "\n");
const iss = read("installer/FadesterCompanion.iss");
const suite = read("installer/FadesterSuite.iss");
const handOff = read("installer/hand-to-desktop.iss");

/** A [Code] routine's text, from its header to the next routine at the left margin. */
function bodyIn(source: string, name: string): string {
  // the routine itself, not a forward declaration of it
  const start = source.search(new RegExp(`^(procedure|function) ${name}\\b(?![^\\n]*forward;)`, "m"));
  expect(start, name).toBeGreaterThanOrEqual(0);
  const rest = source.slice(start + 1);
  const next = rest.search(/\n(procedure|function|const|var) /);
  return source.slice(start, next < 0 ? undefined : start + 1 + next);
}
function ciTests(): string {
  return read("installer/tests/Test-Suite.ps1");
}
function body(name: string): string {
  return bodyIn(iss, name);
}

describe("Fadester Companion setup: the pages", () => {
  it("keeps the Windows 11 look and Suite Setup's pictures, sets no colours, and keeps a log", () => {
    expect(iss).toMatch(/^WizardStyle=modern dynamic windows11$/m);
    expect(iss).not.toMatch(/^WizardStyle=.*(includetitlebar|hidebevels|excludelight)/m);
    expect(iss).not.toMatch(/\.Color\s*:=|\bcl[A-Z]\w*/);
    expect(iss).toMatch(/^SetupLogging=yes$/m);
    // every window of its own is a CreateCustomForm, which the style draws, like Suite Setup's
    expect(iss.match(/CreateCustomForm\(/g)?.length).toBe(4);
  });

  it("says one steady line with the version while it installs, no file names", () => {
    expect(body("ShowInstallingLine")).toContain("FmtMessage(CustomMessage('CoStatusInstalling'), ['{#CompanionVersion}'])");
    expect(body("ShowInstallingLine")).toContain("WizardForm.FilenameLabel.Visible := False;");
    expect(body("CurInstallProgressChanged")).toContain("ShowInstallingLine();");
    expect(iss).toMatch(/^en\.CoStatusInstalling=Installing Fadester Companion %1\.\.\.$/m);
  });

  it("an update's only page says which version it updates, or that the same or a newer one is there; no folder box", () => {
    const ready = body("ReadyText");
    expect(ready).toContain("CompareVersions(PrevVersion, '{#CompanionVersion}') < 0");
    for (const key of ["CoReadyUpdate", "CoReadySame", "CoReadyNewer"]) expect(ready).toContain(`CustomMessage('${key}')`);
    const page = body("CurPageChanged");
    expect(page).toContain("if (CurPageID = wpReady) and (PrevVersion <> '') then");
    expect(page).toContain("WizardForm.ReadyMemo.Visible := False;");
    // only the new sentence: Inno Setup's "Setup is now ready to begin installing ..." under the heading goes too
    expect(page).toContain("WizardForm.PageDescriptionLabel.Caption := '';");
    // read before anything is replaced
    expect(body("InitializeSetup")).toContain("PrevVersion := InstalledVersion();");
  });

  it("a silent run never puts an older Companion over a newer one, unless /ALLOWDOWNGRADE (the Suite's switch)", () => {
    const init = body("InitializeSetup");
    expect(init).toContain("if WizardSilent() and (PrevVersion <> '') and (CompareVersions(PrevVersion, '{#CompanionVersion}') > 0) then");
    expect(init).toMatch(/if SwitchGiven\('\/ALLOWDOWNGRADE'\) then\n\s+Log\('SKIP-NEWER: [^\n]*\n\s+else\n\s+begin\n\s+Log\('SKIP-NEWER: [^\n]*\n\s+Result := False;\n\s+Exit;/);
    // after the Store check, so both stop before anything changes
    expect(init.indexOf("Store := StoreForPerson();")).toBeLessThan(init.indexOf("if WizardSilent() and (PrevVersion <> '')"));
    // Suite Setup passes the switch on to it when it allowed the downgrade itself
    expect(bodyIn(suite, "RunInstaller")).toContain("if SwitchGiven('/ALLOWDOWNGRADE') then Args := Args + ' /ALLOWDOWNGRADE';");
  });

  it("the last page: the result and the next step, Open Fadester Companion, and Add VJster to Chrome on a first install", () => {
    expect(iss).not.toMatch(/^\[Run\]/m);
    const page = body("ShowFinishedPage");
    expect(page).toContain("SetupMessage(msgFinishedLabelNoIcons)");
    // Inno Setup's sentence carries the version, and the result says only the next step (no "installed" twice)
    expect(page).toContain("StringChangeEx(Caption, '[name]', 'Fadester Companion {#CompanionVersion}', True);");
    expect(page).toContain("Text := CustomMessage('DoneNextCo');");
    expect(iss).not.toContain("DoneInstalled");
    expect(page).toContain("if TourBoxConsolePresent() then Text := Text + #13#10#13#10 + CustomMessage('DoneTourBox');");
    expect(page).toContain("CompanionBox.Checked := True;");
    expect(page).toContain("VjsterBox.Checked := True;");
    expect(page).toContain("VjsterBox.Visible := VjsterOffered();");
    expect(body("VjsterOffered")).toContain("Result := (PrevVersion = '') and ((ChromeExePath() <> '') or (EdgeExePath() <> ''));");
    // Suite Setup's own words for the same boxes
    for (const key of ["OpenCompanion", "VjsterTick", "VjsterTickEdge", "VjsterTickNote", "VjsterTickNoteEdge", "DoneNextCo", "DoneTourBox"]) {
      const mine = new RegExp(`^en\\.${key}=(.*)$`, "m").exec(iss)?.[1];
      expect(mine, key).toBeDefined();
      expect(new RegExp(`^en\\.${key}=(.*)$`, "m").exec(suite)?.[1], key).toBe(mine);
    }
  });

  it("Finish starts the Companion as the person, in setup's language, beside the clock when the store page opens too", () => {
    const start = body("FinishCompanion");
    expect(start).toContain("if WizardSilent() then Exit;");
    expect(start).toContain("Args := '--language ' + HelpLangCode();");
    expect(start).toContain("if (VjsterBox <> nil) and VjsterBox.Visible and VjsterBox.Checked then Args := Args + ' --after-setup';");
    // the desktop user's own unelevated shell, verified; else said, with how to start it (Codex review 5)
    expect(start).toContain("if HandToDesktop(ExpandConstant('{app}\\Fadester Companion.exe'), Args, 'open Companion') then");
    expect(start).toContain("MsgBox(CustomMessage('DoneNextCo'), mbInformation, MB_OK);");
    expect(iss).not.toMatch(/ExecAsOriginalUser\(|ShellExecAsOriginalUser\(/);
    const hand = bodyIn(handOff, "HandToDesktop");
    // setup (reviews 5 and 6 of PR #92): through Inno Setup's own unelevated original process, once it is checked by
    // its own token; a program is started directly, a page or file through the shell, as that process
    expect(hand).toContain("if not OriginalUserIsDesktopOwner(Action + ': ' + Target, Held, HeldPid, HeldWnd) then Exit;");
    // the checked spawn server held from its check through the start; right before it, its window still that very
    // process's and the process still running; closed afterwards (Codex review 11)
    expect(hand).toMatch(/if \(GetWindowThreadProcessId\(HeldWnd, WndPid\) = 0\) or \(WndPid <> HeldPid\) or \(HandOffWaitForSingleObject\(Held, 0\) <> 258\) then\n\s+begin\n[^\n]*\n\s+Exit;/);
    expect(hand).toMatch(/finally\n\s+if Held <> 0 then HandOffCloseHandle\(Held\);\n\s+end;/);
    expect(hand.indexOf("HandOffWaitForSingleObject(Held, 0)")).toBeLessThan(hand.indexOf("ExecAsOriginalUser("));
    const verifiedHeld = bodyIn(handOff, "SpawnServerVerified");
    expect(verifiedHeld).toContain("Process := OpenProcess($1000 or $00100000, False, Pid);");
    expect(verifiedHeld).toMatch(/Held := Process;\n\s+HeldPid := Pid;\n\s+HeldWnd := Wnd;/);
    expect(verifiedHeld).toContain("if not Result then HandOffCloseHandle(Process);");
    expect(bodyIn(handOff, "DesktopHandOffAllowed")).toContain("if Held <> 0 then HandOffCloseHandle(Held);");
    expect(hand).toContain("if Params <> '' then Result := ExecAsOriginalUser(Target, Params, ExtractFileDir(Target), SW_SHOWNORMAL, ewNoWait, Code)");
    expect(hand).toContain("else Result := ShellExecAsOriginalUser('open', Target, '', '', SW_SHOWNORMAL, ewNoWait, Code);");
    // nothing is run to decide it: no command line interpreter, no probe, nothing written; no shortcut, no folder
    const code = handOff.replace(/\{[^}]*\}/g, "");
    expect(code).not.toMatch(/cmd\.exe|whoami|findstr|ComSpec|CreateShellLink|CreateDir|DeleteFile|SaveStringToFile|explorer\.exe/i);
    expect(code.match(/\bExecAsOriginalUser\(/g)?.length).toBe(1);
    const original = bodyIn(handOff, "OriginalUserIsDesktopOwner");
    expect(original).toContain("if ProcessIdToSessionId(GetCurrentProcessId(), Session) then Owner := DesktopOwnerSid(Session);");
    expect(original).toContain("else if not ProcessTokenElevation(GetCurrentProcessId(), MeElevated, TokenError) then");
    // elevated: Inno Setup's spawn server must check out; checked again before every hand-off (agy review 7)
    expect(original).toContain("else Result := SpawnServerVerified(Owner, Why, Held, HeldPid, HeldWnd);");
    expect(handOff).not.toMatch(/OriginalUserState/);
    const spawn = bodyIn(handOff, "SpawnSwitchIn");
    // read as Inno Setup's own GetParamStr reads it (agy review 9): any character up to a space ends an argument outside
    // quotes (tabs too), a backslash is ordinary; any /SPAWNWND= form counts, only /SPAWNWND=$<hex> alone is taken
    expect(spawn).not.toContain("Pos('\\\"', Tail)");
    expect(spawn).toContain("else if (I > Length(Tail)) or ((Tail[I] <= ' ') and not Quoted) then");
    expect(spawn).toContain("Switch := '/SPAWNWND=';");
    expect(spawn).toContain("if (Pos(Valid, Arg) <> 1) or (Hex = '') or (Length(Arg) <> Length(Valid) + Length(Hex)) then Bad := True;");
    expect(bodyIn(handOff, "SpawnSwitchParams")).toContain("if Pos('/SPAWNWND=', Uppercase(ParamStr(P))) > 0 then");
    // the command line split into arguments as Inno Setup reads it (quotes respected): exactly one argument that is the
    // switch and nothing else; one hidden inside a quoted argument, or with more after the number, refuses (Sonnet 7,
    // Codex 7); none may be left among the parameters (Inno Setup takes its own switch out)
    expect(spawn).toContain("if (I <= Length(Tail)) and (Tail[I] = '\"') then Quoted := not Quoted");
    expect(spawn).toContain("else if (Seen <> 1) or Bad or (ParamSeen <> 0) or (StrToIntDef('$' + Hex, 0) = 0) then");
    expect(spawn).toContain("Why := 'no /SPAWNWND seen: setup was started elevated (it has no unelevated original process)';");
    expect(bodyIn(handOff, "SpawnSwitchParams")).toContain("for P := 1 to ParamCount do");
    // the spawn server: held open while checked (no process id reuse), the window still its own, the very program this
    // setup runs from, the desktop owner's, unelevated by its own token (agy review 7)
    const verified = bodyIn(handOff, "SpawnServerVerified");
    expect(verified).toContain("Found := SpawnSwitchIn(Uppercase(GetCmdTail()), SpawnSwitchParams(), Hex, Why);");
    expect(verified).toContain("  Wnd: HWND;");
    expect(verified).toContain("Process := OpenProcess($1000 or $00100000, False, Pid);");
    expect(verified).toMatch(/if \(GetWindowThreadProcessId\(Wnd, Again\) = 0\) or \(Again <> Pid\) then/);
    // the engine's own file compared by contents: the unelevated and elevated engines are two copies in two temp folders
    expect(verified).toContain("Mine := HandOffFileHashWhy(Mine, MineError);");
    expect(verified).toContain("Theirs := HandOffFileHashWhy(HandleImagePath(Process), TheirError);");
    expect(verified).toMatch(/if \(Mine = ''\) or \(Theirs = ''\) then\n\s+begin\n[\s\S]*?\n\s+Exit;/);
    expect(verified).toContain("if CompareText(Theirs, Mine) <> 0 then");
    expect(bodyIn(handOff, "HandOffFileHashWhy")).toContain("Result := GetSHA256OfFile(Path);");
    expect(verified).toContain("TheirSid := ProcessOwnerSid(Pid);");
    expect(verified).toContain("if CompareText(TheirSid, Owner) <> 0 then");
    expect(verified).toContain("if not HandleTokenElevation(Process, Elevated, TokenError) then");
    expect(verified.indexOf("Process := OpenProcess(")).toBeLessThan(verified.indexOf("ProcessOwnerSid(Pid)"));
    expect(verified.indexOf("ProcessOwnerSid(Pid)")).toBeLessThan(verified.indexOf("if not Result then HandOffCloseHandle(Process);"));
    expect(bodyIn(handOff, "HandleTokenElevation")).toContain("if not GetTokenInformation(Token, 20, Value, 4, Returned) then { TokenElevation }");
    // agy review 12: a refused open or token read logs Windows' own reason (another administrator's password typed over
    // a standard account may be refused access to that account's process); no privilege is enabled to get past it
    expect(bodyIn(handOff, "HandleTokenElevation")).toContain("Error := 'OpenProcessToken: ' + SysErrorMessage(DLLGetLastError());");
    expect(bodyIn(handOff, "HandleTokenElevation")).toContain("Error := 'GetTokenInformation: ' + SysErrorMessage(DLLGetLastError());");
    expect(bodyIn(handOff, "ProcessTokenElevation")).toContain("Error := 'OpenProcess: ' + SysErrorMessage(DLLGetLastError());");
    expect(verified).toContain("Why := 'setup''s original process cannot be opened (OpenProcess: ' + SysErrorMessage(DLLGetLastError()) + ')';");
    expect(verified).toContain("Why := 'the rights of setup''s original process cannot be read (' + TokenError + ')';");
    expect(verified).toContain("Why := 'the account of setup''s original process cannot be told';");
    expect(handOff).not.toMatch(/SeDebugPrivilege|AdjustTokenPrivileges/);
    // the docs say the truth about it, and the hand test is a required release check (Codex review 12)
    const readme = read("installer/README.md");
    expect(readme).toContain("**A required release check:** run all five steps on the release build before the release is tagged.");
    expect(readme).toContain("Either result passes: everything opens as the standard account");
    expect(readme).toContain("It fails if anything opens as the administrator.");
    expect(readme).not.toContain("still gets these as themselves");
    // the starts themselves: an exception is a refusal (the caller's manual line shows)
    expect(hand).toMatch(/try\n\s+if Params <> '' then Result := ExecAsOriginalUser[\s\S]*?except\n[\s\S]*?Result := False;\n\s+Exit;\n\s+end;/);
    // CI: the reader on made-up command lines
    expect(ciTests()).toContain("'trailing-backslash found 1A2B', 'tab found 1A2B', 'dup-decimal refused', 'dup-0x refused'");
    expect(ciTests()).toContain("'a window of another program: refused by the engine''s own file, and said'");
    // it installs and removes Fadester Suite itself, so it runs before 'full', whose parts the later tests need (agy 10)
    const order = ciTests();
    expect(order.indexOf("'hand-off-check' = { Test-HandOffCheck }")).toBeGreaterThan(0);
    expect(order.indexOf("'hand-off-check' = { Test-HandOffCheck }")).toBeLessThan(order.indexOf("  full = { Test-FullInstallWithStoreEdition }"));
    expect(order.match(/'hand-off-check' = /g)?.length).toBe(1);
    // the parameters-only case reaches its own branch (no switch on the command line, one left among the parameters)
    expect(suite).toContain("LogSpawnParse('left-in-params-only', '/VERYSILENT', 1);");
    // a hash that fails says which file and why
    expect(bodyIn(handOff, "SpawnServerVerified")).toContain("if Theirs = '' then Why := Why + 'theirs: ' + TheirError;");
    expect(suite).toContain("LogSpawnParse('quoted-inside', '\"/X /SPAWNWND=$1A2B\"', 0);");
    // the uninstallers hand nothing over
    expect(bodyIn(handOff, "DesktopHandOffAllowed")).toMatch(/if IsUninstaller\(\) then\n\s+begin\n[^\n]*\n\s+Exit;/);
    for (const script of [iss, suite]) {
      const help = bodyIn(script, "UninstHelpClick");
      expect(help).toContain("ShowAddress(Url);");
      expect(help).not.toMatch(/HandToDesktop|ShellExec|Exec\(/);
    }
    // the Companion first, then the store page (as Suite Setup)
    expect(body("NextButtonClick")).toMatch(/FinishCompanion\(\);\n\s+FinishVjster\(\);/);
  });

  it("both finish-page actions ticked: each goes through setup's original process, one after the other", () => {
    const calls = [...iss.matchAll(/HandToDesktop\(([^;]*?), '([^']*)'\)/g)].map((m) => ({ args: m[1], action: m[2] }));
    const withArgs = calls.filter((c) => !/^\w+, ''$/.test(c.args));
    expect(withArgs.map((c) => c.action).sort()).toEqual(["VJster store page", "open Companion"]);
    // never waited on, and the original process is asked about only once per run
    expect(bodyIn(handOff, "HandToDesktop")).not.toContain("ewWaitUntilTerminated");
    expect(ciTests()).toContain("'started elevated: nothing is handed over'");
    expect(ciTests()).toContain("'nothing ran the ComSpec the test set'");
    // one copy, in both setups
    for (const script of [iss, suite]) {
      expect(script).toContain('#include "hand-to-desktop.iss"');
      expect(script).not.toMatch(/^(procedure|function) (HandToDesktop|RunsAsDesktopOwner|DesktopRunsElevated|OpenUrlUnelevated)\b/m);
    }
    // CI: the check's verdict on the runner's desktop, and the release build ignores the test switch
    expect(ciTests()).toContain("'the release build has no hand-off check switch (no line of its own about it)'");
    expect(suite).toMatch(/#ifdef LEFT_SILENT_TEST[\s\S]*if SwitchGiven\('\/LEFTTESTHANDOFF'\) then[\s\S]*#endif\nend;/);
  });

  it("VJster: the Chrome Web Store page only, as the person; never a registry entry for Chrome, never in a silent run", () => {
    expect(iss).toContain("VjsterStoreUrl = 'https://chromewebstore.google.com/detail/daohboebokfmamkblejcpbblfnaijgnb';");
    expect(body("VjsterStorePage")).toContain("VjsterStoreUrl + '?hl=' + HelpLangCode()");
    const open = body("OpenVjsterStore");
    expect(open).toContain("if WizardSilent() then Exit;");
    // the desktop is asked once: refused, the address at once (no second refusal for the default browser)
    expect(open).toMatch(/if not DesktopHandOffAllowed\('VJster store page'\) then\n\s+begin\n\s+ShowAddress\(VjsterStorePage\(\)\);\n\s+Exit;/);
    expect(bodyIn(suite, "OpenVjsterStore")).toMatch(/if not DesktopHandOffAllowed\('VJster store page'\) then\n\s+begin\n\s+ShowAddress\(VjsterStorePage\(\)\);\n\s+Exit;/);
    expect(open).toContain("Done := HandToDesktop(Browser, VjsterStorePage(), 'VJster store page');");
    expect(open).toContain("if not Done then OpenAsPerson(VjsterStorePage());");
    expect(iss).not.toMatch(/Google\\Chrome\\Extensions|update_url|HKLM32,\s*'Software\\Google/);
    // the only registry value it writes is its own uninstall entry's command
    expect(iss.match(/RegWrite\w+\(/g)).toEqual(["RegWriteStringValue("]);
  });

  it("Help on every page opens this setup's own topic as the person; the uninstall windows open theirs", () => {
    expect(body("HelpLinkClick")).toContain("OpenAsPerson(HelpUrl('companion-setup'));");
    expect(body("HelpUrl")).toContain("HelpSite + HelpLangCode() + '/setup.html#' + Anchor");
    expect(body("OpenAsPerson")).toContain("if HandToDesktop(Url, '', 'page') then");
    expect(body("OpenAsPerson")).toContain("else ShowAddress(Url);");
    // the uninstaller's Help starts nothing (no unelevated process of the person there): the address, to open by hand
    const uhelp = body("UninstHelpClick");
    expect(uhelp).toContain("ShowAddress(Url);");
    expect(uhelp).not.toMatch(/HandToDesktop|ShellExec|Exec\(/);
    expect(iss.match(/UninstHelpLink\(Form, 'companion-uninstall'\)/g)?.length).toBe(3);
    const topics = (JSON.parse(read("docs/help-src/pages.json")) as { pages: { setup: { topics: Array<{ id: string }> } } }).pages.setup.topics.map((t) => t.id);
    expect(topics).toEqual(expect.arrayContaining(["companion-setup", "companion-uninstall"]));
    // the uninstaller opens a browser only unelevated, else shows the address (as Suite Setup)
  });
});

describe("Fadester Companion setup: never beside the Microsoft Store edition", () => {
  it("stops before any page when it is there or setup cannot tell; a box only with a person at the screen", () => {
    const init = body("InitializeSetup");
    expect(init).toContain("Store := StoreForPerson();");
    expect(init).toContain("if Store <> StoreAbsent then");
    // Codex review 1: never a box in a silent run, /SUPPRESSMSGBOXES or not; unknown is said in its own words
    expect(init).toMatch(/if not WizardSilent\(\) then\n\s+begin\n\s+if Store = StorePresent then MsgBox\(CustomMessage\('NoteStore'\), mbInformation, MB_OK\)\n\s+else MsgBox\(CustomMessage\('CoStoreUnknown'\), mbError, MB_OK\);/);
    expect(init).not.toContain("SuppressibleMsgBox");
    expect(init).toContain("Log('STORE-EDITION: could not tell whether the Microsoft Store edition of Fadester Companion is installed");
    expect(init).toMatch(/Result := False;\n\s+Exit;/);
  });

  it("present, absent or unknown, in one file both setups include: only \"not found\" is absent", () => {
    // Codex review 3: one copy of the lookup, so Suite Setup and the Companion's setup decide alike
    const shared = read("installer/store-state.iss");
    for (const script of [iss, suite]) {
      expect(script).toContain('#include "store-state.iss"');
      expect(script).not.toMatch(/^function StoreState\b/m);
      expect(script).not.toContain("StorePackageUnder");
    }
    const state = bodyIn(shared, "StoreState");
    // Codex review 2: opened with RegOpenKeyExW, whose answer says why; only "not found" (2) is absent
    expect(shared).toContain("external 'RegOpenKeyExW@advapi32.dll stdcall';");
    expect(state).toContain("Code := RegOpenKeyExW(Root, Path, 0, KeyReadWow64, Handle);");
    expect(state).toMatch(/if Code = RegNotFound then\n\s+begin\n\s+Result := StoreAbsent;/);
    expect(state).toMatch(/if Code <> RegOk then\n\s+begin\n[^\n]*\n\s+Result := StoreUnknown;/);
    expect(state).toMatch(/if RegGetSubkeyNames\(Root, Path, Names\) then\n\s+begin\n\s+Result := StoreAbsent;[\s\S]*else\n\s+begin\n[^\n]*\n\s+Result := StoreUnknown;/);
    expect(state).not.toContain("RegKeyExists");
    expect(shared).toMatch(/RegNotFound = 2;/);
    expect(shared).toMatch(/KeyReadWow64 = \$20119;/);
    // the test-only builds point the lookup at a key CI denies read access to (the real failure branch); no switch
    // skips the lookup, and a release build has none
    expect(bodyIn(shared, "PackagesPath")).toMatch(/#ifdef LEFT_SILENT_TEST\n[\s\S]*CmdValue\('\/COTESTSTOREKEY'\)[\s\S]*#endif/);
    expect(iss).not.toContain("COTESTSTOREUNKNOWN");
    expect(body("InitializeSetup")).toMatch(/#ifdef LEFT_SILENT_TEST\n\s+if GetEnv\('CI'\) <> 'true' then/);
    // Suite Setup: three states for its install check (unknown: the Companion's own setup decides), its uninstall
    // offer (only absent) and its last check before deleting (anything but absent keeps the settings)
    expect(suite).toContain("Result := StoreEditionState() = StorePresent;");
    expect(suite).toContain("Result := StoreEditionState() = StoreUnknown;");
    expect(suite).toContain("OfferStore := (URecordSid <> '') and RegKeyExists(HKEY_USERS, URecordSid) and (StoreState(HKEY_USERS, URecordSid + '\\') = StoreAbsent);");
    expect(suite).toContain("Result := StoreState(HKEY_USERS, URecordSid + '\\') <> StoreAbsent;");
    expect(suite).toContain("or StoreNotAbsentNow() then");
    const tests = read("installer/tests/Test-Suite.ps1");
    expect(tests).toContain("$rights = [System.Security.AccessControl.RegistryRights]::QueryValues -bor [System.Security.AccessControl.RegistryRights]::EnumerateSubKeys");
    expect(tests).toContain("'an unreadable Store list: nothing installed (unknown is not absent)'");
    expect(tests).toContain("'an unreadable Store list: the settings are kept byte for byte'");
    // and through Suite Setup: its install chain and its uninstaller's settings
    expect(tests).toContain("'suite-store-chain' = { Test-SuiteStoreChain }");
    expect(tests).toContain("'suite-settings-store' = { Test-SuiteSettingsStore }");
    expect(tests).toContain("'unreadable list: no Companion installed through Suite Setup'");
    expect(tests).toContain("'unreadable: the settings are kept byte for byte'");
  });

  it("decides by the person at this desktop and nobody else: no switch names them in a release build", () => {
    const person = body("StoreForPerson");
    expect(person).toContain("if (PersonSid <> '') and (Me <> '') and (CompareText(PersonSid, Me) = 0) then\n  begin\n    Result := StoreState(HKCU, '');");
    expect(person).toContain("else if (PersonSid <> '') and RegKeyExists(HKEY_USERS, PersonSid) then\n  begin\n    Result := StoreState(HKEY_USERS, PersonSid + '\\');");
    // Codex review 2: no silent fallback; nobody known is unknown, silent or not
    expect(person).not.toContain("WizardSilent");
    expect(person).toMatch(/else\n\s+begin\n\s+Result := StoreUnknown;/);
    // Codex review 3: no bypass; the Companion's setup always checks itself, also when Suite Setup runs it
    expect(iss).not.toContain("FADESTERSUITE");
    expect(suite).not.toContain("FADESTERSUITE");
    expect(body("InitializeSetup")).toContain("Store := StoreForPerson();");
    // Codex review 4: no /PERSONSID at all; Suite Setup passes nothing about the person
    expect(iss).not.toContain("PERSONSID");
    expect(suite).not.toContain("PERSONSID");
    // the person is the owner of this session's desktop: no settings-hive guess, and two Explorers stay two
    const signed = body("SignedInSid");
    expect(signed).toContain("Result := DesktopOwnerSid(Session);");
    expect(signed).not.toContain("Volatile Environment");
    // every owner goes through one comparison; CI's made-up owners join the same list before it (Codex review 5),
    // and a mutation can switch that comparison off
    const owner = body("DesktopOwnerSid");
    expect(owner).toMatch(/Owners\[GetArrayLength\(Owners\) - 1\] := Answer\.Sid;/);
    expect(owner).toMatch(/#ifdef LEFT_SILENT_TEST\n[\s\S]*Extra := CmdValue\('\/COTESTEXPLORERS'\);[\s\S]*#endif\n\s+for I := 0 to GetArrayLength\(Owners\) - 1 do/);
    expect(owner).toMatch(/#ifndef BREAK_DESKTOP_CONFLICT_GUARD\n\s+else if CompareText\(Result, Owners\[I\]\) <> 0 then\n\s+begin\n[^\n]*\n\s+DesktopAmbiguous := True;\n\s+Result := '';/);
    expect(read(".github/workflows/suite-installer.yml")).toContain("{ guard: DESKTOP_CONFLICT, defines: 'BREAK_DESKTOP_CONFLICT_GUARD,LEFT_SILENT_TEST', test: companion-identity, expect: 'nothing installed when the person cannot be told' }");
    const find = body("FindPerson");
    expect(find).toContain("PersonSid := SignedInSid();");
    // the CI-only stand-in for the person, in the test-only build alone, never over two Explorers
    expect(find).toMatch(/#ifdef LEFT_SILENT_TEST\n[\s\S]*Named := TrimText\(CmdValue\('\/COTESTPERSON'\)\);[\s\S]*and not DesktopAmbiguous then PersonSid := Named[\s\S]*#endif/);
    expect(person).toMatch(/#ifdef BREAK_STORE_GUARD\n[^\n]*\n\s+Result := StoreAbsent;\n#endif/);
    // Suite Setup decides by the same person: the desktop's owner found for sure; HKCU only when it runs as them
    const suiteState = bodyIn(suite.replace(/\r\n/g, "\n"), "StoreEditionState");
    expect(suiteState).toContain("if not SignedInByDesktop or (SignedInSid = '') then\n  begin\n    Result := StoreUnknown;");
    expect(suiteState).toContain("else if (Me <> '') and (CompareText(SignedInSid, Me) = 0) then\n  begin\n    Result := StoreState(HKCU, '');");
    expect(suiteState).toContain("else if RegKeyExists(HKEY_USERS, SignedInSid) then\n  begin\n    Result := StoreState(HKEY_USERS, SignedInSid + '\\');");
    // unknown: not run, and the last page says why in the Companion setup's own words
    // unknown: not run, the line greyed with its reason, and the last page says Fadester Companion (not everything)
    // was not installed (Codex review 5, Sonnet review 7)
    expect(suite).toContain("SetOutcome('CO', CustomMessage('CoSuiteStoreUnknown'));");
    // a line of its own for deployment tools (a silent run with no Explorer ends this way, exit code 0)
    const chain = bodyIn(suite, "ChainOne");
    expect(chain).toContain("Log('COMPANION-SKIPPED-STORE-UNKNOWN: ");
    expect(chain.indexOf("COMPANION-SKIPPED-STORE-UNKNOWN")).toBeLessThan(chain.indexOf("SetOutcome('CO', CustomMessage('CoSuiteStoreUnknown'));"));
    expect(read("installer/README.md")).toContain("`COMPANION-SKIPPED-STORE-UNKNOWN:`");
    expect(suite).toContain("RowCaptions[RowCo] := FmtMessage(CustomMessage('RowStoreUnknown'), ['Fadester Companion {#CoVersion}']);");
    expect(new RegExp("^en\\.CoSuiteStoreUnknown=(.*)$", "m").exec(suite)?.[1]).toMatch(/^Fadester Companion was not installed: /);
    expect(new RegExp("^en\\.CoSuiteStoreUnknown=(.*)$", "m").exec(suite)?.[1]).not.toContain("installed nothing");
    const tests = read("installer/tests/Test-Suite.ps1");
    expect(tests).toContain("$testPerson = '/COTESTPERSON=' + [Security.Principal.WindowsIdentity]::GetCurrent().User.Value");
    for (const name of ["Name = 'nobody'", "Name = 'two-explorers'", "'the release build has no /COTESTPERSON (no line of its own about it)'", "'the release build decides by this runner''s own desktop (its own account, Store absent)'",
      "'unreadable list: the last page says Fadester Companion was not installed, and why, in plain words'", "'unreadable list: the other part installs (a mixed outcome)'", "'store changed: the settings are kept byte for byte'", "'two accounts: the administrator''s own Store copy does not make Suite Setup skip the Companion'",
      "'child: the Companion''s own setup refuses on its own (exit 1)'", "& reg.exe load \"HKU\\$sid\" $file", "the made-up settings hive $sid is unloaded again"]) {
      expect(tests, name).toContain(name);
    }
    // the suite tests that install and remove the suite run before 'full', whose parts later tests need
    expect(tests.indexOf("'suite-settings-store' = { Test-SuiteSettingsStore }")).toBeLessThan(tests.indexOf("full = { Test-FullInstallWithStoreEdition }"));
    expect(body("SignedInSid")).toContain("DesktopOwnerSid(Session)");
    expect(tests).toContain("'companion-store-unknown' = { Test-CompanionStoreUnknown }");
    for (const args of ["@('/SILENT', '/NORESTART')", "@('/VERYSILENT', '/NORESTART')"]) expect(tests, args).toContain(`Name = '${args.includes("/SILENT'") ? "silent" : "verysilent"}'; Args = ${args}`);
    expect(read(".github/workflows/suite-installer.yml")).toContain("dist/test-only/FadesterCompanion-*-Setup.exe");
  });

  it("Suite Setup: a partial deletion is never \"kept\", and the uninstall offer follows the Store state (mutation-tested)", () => {
    const s = suite.replace(/\r\n/g, "\n");
    expect(s).toContain("USettingsPartial := True;");
    expect(s).toMatch(/if USettingsPartial then\n\s+Final := Final \+ #13#10#13#10 \+ FmtMessage\(CustomMessage\('CoUninstSettingsPartial'\), \[USettingsFolder\]\)/);
    expect(new RegExp("^en\\.CoUninstSettingsPartial=(.*)$", "m").exec(s)?.[1]).toBe(new RegExp("^en\\.CoUninstSettingsPartial=(.*)$", "m").exec(iss)?.[1]);
    // the window's own decision, its link to the Store guard mutation-tested, and the last look before deleting
    expect(s).toMatch(/#ifdef BREAK_SETTINGS_OFFER_GUARD\n[^\n]*\n\s+USettingsOffered := \(not UninstallUnattended\(\) or TestStandsInForDesktop\(\)\) and OfferFolder and\n\s+\(RecordedPersonAtDesktop\(\) or TestStandsInForDesktop\(\)\);\n#endif/);
    expect(s).toContain("Log('UNINSTALL-PLAN: settings box offered ' + YesNo(USettingsOffered)");
    expect(s).toContain("if SwitchGiven('/COTESTDELETECHECK') and UninstallUnattended() and USettingsOffered then");
    expect(s).toMatch(/#ifdef BREAK_SETTINGS_STORE_RECHECK_GUARD\n[^\n]*\n\s+Result := False;\n#endif/);
    expect(read("installer/store-state.iss")).toContain("if StoreLateLook and (CmdValue('/COTESTSTOREKEYLATE') <> '') then Result := CmdValue('/COTESTSTOREKEYLATE');");
    expect(read(".github/workflows/suite-installer.yml")).toContain("{ guard: SETTINGS_STORE_RECHECK, defines: 'BREAK_SETTINGS_STORE_RECHECK_GUARD,LEFT_SILENT_TEST', test: suite-settings-store, expect: 'store changed: the settings are kept byte for byte' }");
    expect(read(".github/workflows/suite-installer.yml")).toContain("{ guard: SETTINGS_OFFER, defines: 'BREAK_SETTINGS_OFFER_GUARD,LEFT_SILENT_TEST', test: suite-settings-store, expect: 'unreadable: the uninstall window would not offer the settings' }");
  });

  it("keeps building with the package family and the guard switches from build-suite.ps1", () => {
    // build-suite.ps1 passes the package family and the guard switches to this compile too
    const build = read("installer/build-suite.ps1");
    const coCompile = build.slice(build.indexOf("$companionSetup = "), build.indexOf("Fadester Companion installer build failed"));
    expect(coCompile).toContain('"/DStorePrefix=$($c.companion.storePackageFamilyPrefix)"');
    expect(coCompile).toContain('@(foreach ($d in $Define) { "/D$d" })');
  });
});

describe("Fadester Companion setup: uninstall", () => {
  it("Installed apps opens its own window (/SILENT /FADESTERUI), the quiet uninstall string stays Inno Setup's", () => {
    const entry = body("UninstallOpensWindow");
    expect(entry).toContain("RegWriteStringValue(HKLM64, Key, 'UninstallString', TrimText(Command) + ' /SILENT /FADESTERUI');");
    expect(entry).not.toContain("QuietUninstallString");
    expect(body("CurStepChanged")).toContain("if (CurStep = ssPostInstall) or (CurStep = ssDone) then UninstallOpensWindow();");
    // the same rule as Suite Setup for who is at the screen
    const rule = "Result := SwitchGiven('/VERYSILENT') or SwitchGiven('/SUPPRESSMSGBOXES') or (UninstallSilent() and not SwitchGiven('/FADESTERUI'));";
    expect(body("UninstallUnattended")).toContain(rule);
    expect(suite).toContain(rule);
    // Suite Setup's uninstaller runs the program only, with its own arguments, never the ones in the entry
    expect(suite).toContain("Exec(UExe[P], '/VERYSILENT /SUPPRESSMSGBOXES /NORESTART /LOG=\"' + LogFile + '\"'");
  });

  it("the window comes first; the Companion is closed only after every question, at usAppMutexCheck", () => {
    const init = body("InitializeUninstall");
    expect(init).toMatch(/if UninstallInteractive\(\) then\n\s+begin\n(\s+\{[^}]*\}\n)?\s+UCompanionOpen := [^\n]+\n\s+LoadSettingsPlan\(\);\n\s+if not ShowUninstallChoices\(\) then/);
    // nothing is closed in InitializeUninstall: Inno Setup's own box (a run by hand) comes after it
    expect(init).not.toContain("CloseCompanion(");
    const close = body("CloseRunningOrStop");
    expect(close).toContain("Closed := CloseCompanion(ExpandConstant('{app}'), ExpandConstant('{app}\\Fadester Companion.exe'), True);");
    // a Companion that cannot be closed still stops the uninstall with nothing removed, exit 1 (companion-stuck on CI)
    expect(close).toMatch(/Log\('CLOSE-COMPANION: uninstall stopped, nothing removed'\);[\s\S]*Abort;/);
    expect(body("CurUninstallStepChanged")).toMatch(/if CurUninstallStep = usAppMutexCheck then\n\s+CloseRunningOrStop\(\)\n\s+else if CurUninstallStep = usUninstall then/);
    expect(body("CloseCompanion")).toMatch(/#ifdef BREAK_CLOSE_GUARD\n\s+Result := CloseDone;\n\s+Exit;\n#endif/);
    expect(iss).not.toMatch(/^AppMutex=/m);
    // the window says that Remove closes a running Companion
    expect(body("ShowUninstallWindow")).toContain("FmtMessage(CustomMessage('CoUninstOpen'), [Remove])");
  });

  it("offers the settings only for the person's own folder, ticked, and never with the Store edition", () => {
    const plan = body("LoadSettingsPlan");
    expect(plan).toContain("if not RunsAsDesktopOwner() then");
    expect(plan).toContain("USettingsFolder := ExpandConstant('{localappdata}\\FadesterTourBox');");
    expect(plan).toContain("UStore := StoreState(HKCU, '');");
    expect(plan).toContain("UStoreUses := UStore = StorePresent;");
    // only when absence is established: unknown keeps the settings (Codex review 1)
    expect(plan).toContain("USettingsOffered := UStore = StoreAbsent;");
    expect(plan).toContain("USettingsSelected := USettingsOffered;");
    expect(body("ShowUninstallWindow")).toContain("FmtMessage(CustomMessage('CoUninstSettingsStore'), [USettingsFolder])");
  });

  it("asks once more before deleting: Delete settings and remove / Go back (the default) / Cancel, as Suite Setup", () => {
    const ask = body("AskSettingsDelete");
    expect(ask).toContain("DeleteButton.ModalResult := mrYes;");
    expect(ask).toContain("BackButton.ModalResult := mrRetry;");
    expect(ask).toContain("BackButton.Default := True;");
    expect(ask).not.toContain("DeleteButton.Default");
    expect(ask).toContain("CancelButton.Cancel := True;");
    expect(ask).toContain("Form.ActiveControl := BackButton;");
    const loop = body("ShowUninstallChoices");
    expect(loop).toContain("USettingsConfirmed := True;");
    expect(loop).toContain("USettingsAskedFor := USettingsFolder;");
    expect(loop).toContain("else if Answer = mrRetry then");
  });

  it("deletes only what was approved, with a person at the screen, after the Companion is gone, checked right before", () => {
    const allowed = body("SettingsDeleteAllowed");
    for (const check of [
      "if not (USettingsSelected and USettingsConfirmed) then",
      "Person := not UninstallUnattended();",
      "else if not Person then Why := 'a quiet uninstall'",
      "Person2 := RunsAsDesktopOwner();",
      "else if not Person2 then Why := 'the uninstaller does not run as the person at this desktop for sure'",
      "CompareText(USettingsFolder, USettingsAskedFor) <> 0",
      "else if StoreState(HKCU, '') <> StoreAbsent then",
      "not AttributesSafe(USettingsFolder) or not AttributesSafe(Local)",
      // up to and including the profile folder, as Suite Setup's PathChainSafe
      "not AttributesSafe(ExtractFileDir(ExtractFileDir(Local)))",
      "else if CompanionProcessesIn('', False) <> 0 then",
      "else if FileExists(ExpandConstant('{app}\\Fadester Companion.exe')) then",
    ]) expect(allowed, check).toContain(check);
    const steps = body("CurUninstallStepChanged");
    // after Inno Setup removed the files (usPostUninstall), never the Recycle Bin of another account
    expect(steps).toMatch(/else if CurUninstallStep = usPostUninstall then[\s\S]*if USettingsSelected and USettingsConfirmed then[\s\S]*else if not SettingsDeleteAllowed\(USettingsKeptWhy\) then[\s\S]*else if DelTree\(USettingsFolder, True, True, True\) then/);
    expect(steps.match(/DelTree\(/g)?.length).toBe(1);
    // a quiet uninstall shows nothing and keeps the settings
    expect(steps).toContain("if not UninstallInteractive() then Exit;");
    // a deletion that stopped part-way is never said to have kept them (Codex review 1), and it is said first
    expect(steps).toContain("USettingsPartial := True;");
    expect(steps).toMatch(/if USettingsPartial then\n\s+Final := FmtMessage\(CustomMessage\('CoUninstSettingsPartial'\), \[USettingsFolder\]\)\n\s+else if/);
    expect(iss).toMatch(/^en\.CoUninstSettingsPartial=.*some may have been removed/m);
  });

  it("names each step with k of N, and closes with a window of its own with Help", () => {
    const steps = body("CurUninstallStepChanged");
    expect(steps).toContain("FmtMessage(CustomMessage('UninstStepPart'), ['Fadester Companion {#CompanionVersion}', IntToStr(UStepNo + 1), IntToStr(UStepTotal)])");
    expect(steps).toContain("FmtMessage(CustomMessage('UninstStepSettings'), [IntToStr(UStepNo + 1), IntToStr(UStepTotal)])");
    expect(steps).toContain("if USettingsSelected and USettingsConfirmed then UStepTotal := 2;");
    expect(steps).toContain("FmtMessage(SetupMessage(msgUninstalledAll), ['Fadester Companion'])");
    expect(steps).toContain("if Final <> '' then ShowUninstallDone(Final);");
    expect(steps).toContain("FmtMessage(CustomMessage('UninstSettingsKept'), [USettingsFolder])");
  });

  it("started by hand: no hand-over to a second copy (its exit code lied), Inno Setup's box last, nothing closed before it", () => {
    const init = body("InitializeUninstall");
    // Codex review 1: the hand-over returned 1 while the real uninstall went on; it is gone
    expect(iss).not.toMatch(/Exec\(ExpandConstant\('\{uninstallexe\}'\)/);
    expect(iss).not.toContain("{cmd}");
    expect(init).not.toContain("Exec(");
    // the close waits for usAppMutexCheck, which Inno Setup runs after its own "Are you sure" (Setup.Uninstall.pas)
    expect(init).not.toContain("CloseCompanion(");
    // "open" only when known to run; Windows not answering is not shown as open (the close still stops then)
    expect(init).toContain("UCompanionOpen := CompanionProcessesIn(ExpandConstant('{app}'), False) > 0;");
  });

  it("the quiet-uninstall mutation switch breaks exactly the settings guard, and CI runs it", () => {
    expect(iss.match(/#ifdef BREAK_COMPANION_QUIET_GUARD/g)?.length).toBe(2);
    expect(body("SettingsDeleteAllowed")).toMatch(/#ifdef BREAK_COMPANION_QUIET_GUARD\n[^\n]*\n\s+Result := True;\n#endif/);
    const workflow = read(".github/workflows/suite-installer.yml");
    expect(workflow).toContain("{ guard: COMPANION_QUIET, defines: 'BREAK_COMPANION_QUIET_GUARD', test: companion-quiet, expect: 'settings kept in a quiet Companion uninstall' }");
    const tests = read("installer/tests/Test-Suite.ps1");
    expect(tests).toContain("'companion-quiet' = { Test-CompanionQuietUninstall }");
    expect(tests).toContain("settings kept in a quiet Companion uninstall");
    // installer/README.md counts the mutation runners as the workflow has them (both jobs' rows, counted here)
    const words = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve", "thirteen", "fourteen", "fifteen", "sixteen", "seventeen", "eighteen", "nineteen", "twenty"];
    const first = [...workflow.matchAll(/^\s+- \{ test: [\w-]+, guard: \w+, expect: /gm)].length;
    const second = [...workflow.matchAll(/^\s+- \{ guard: \w+, defines: /gm)].length;
    const readme = read("installer/README.md");
    expect(readme).toContain(`3. **Mutation runs.** ${words[first]![0]!.toUpperCase()}${words[first]!.slice(1)} more fresh runners`);
    expect(readme).toContain(`${words[second]![0]!.toUpperCase()}${words[second]!.slice(1)} more runners (job \`mutation-v2\`)`);
    for (const name of ["companion-store", "companion-quiet", "BREAK_COMPANION_QUIET_GUARD", "CoUninstSettingsStore"]) expect(readme, name).toContain(name);
    for (const args of ["@('/SILENT', '/NORESTART')", "@('/SILENT', '/SUPPRESSMSGBOXES', '/FADESTERUI', '/NORESTART')", "@('/VERYSILENT', '/SUPPRESSMSGBOXES', '/NORESTART')"]) {
      expect(tests, args).toContain(`Args = ${args}`);
    }
  });
});

describe("Fadester Companion setup: the person signed in when elevated with another account", () => {
  it("looks for Chrome in the person's own profile and settings hive, and says which hive has the Store edition", () => {
    const chrome = body("ChromeExePath");
    expect(chrome).toContain("FindPerson();");
    expect(chrome).toContain("PersonLocalAppData + '\\Google\\Chrome\\Application\\chrome.exe'");
    expect(chrome).toContain("RegQueryStringValue(HKEY_USERS, PersonSid + '\\' + ChromeAppPath");
    expect(chrome).not.toContain("ExpandConstant('{localappdata}\\Google");
    expect(body("FindPerson")).toContain("Profile := ProfileFolder(PersonSid);");
    const store = body("StoreForPerson");
    expect(store).toContain("Log('STORE-EDITION: looked in the settings of the person signed in, which setup runs as (HKCU): '");
    expect(store).toContain("Log('STORE-EDITION: looked in the signed-in person''s settings (HKEY_USERS\\' + PersonSid + '): '");
  });

  it("never takes setup's own Local AppData or HKCU for the person's unless setup runs as them (Codex review 2)", () => {
    const find = body("FindPerson");
    expect(find).toContain("PersonLocalAppData := '';");
    expect(find).toContain("PersonIsMe := (PersonSid <> '') and (Me <> '') and (CompareText(PersonSid, Me) = 0);");
    expect(find).toMatch(/if \(Profile <> ''\) and DirExists\(Profile \+ '\\AppData\\Local'\) then PersonLocalAppData := Profile \+ '\\AppData\\Local'\n\s+else if PersonIsMe then PersonLocalAppData := ExpandConstant\('\{localappdata\}'\);/);
    const chrome = body("ChromeExePath");
    expect(chrome).toContain("if not FileExists(Result) and (PersonLocalAppData <> '') then");
    expect(chrome).toContain("else if PersonIsMe and RegQueryStringValue(HKCU, ChromeAppPath, '', Path)");
  });

  it("a Companion program whose folder cannot be read counts as unchecked: setup and uninstall stop (Codex review 2)", () => {
    const procs = body("CompanionProcessesIn");
    expect(procs).toMatch(/if \(Path = ''\) and \(Dir <> ''\) then\n\s+begin\n[^\n]*\n\s+Result := -1;\n\s+Exit;/);
    // the callers already stop on -1 before anything changes
    expect(body("CloseCompanion")).toMatch(/if Found < 0 then\n\s+begin\n[^\n]*\n\s+Result := CloseUnchecked;/);
    const tests = read("installer/tests/Test-Suite.ps1");
    expect(tests).toContain("'companion-unreadable-path' = { Test-CompanionUnreadablePath }");
    expect(tests).toContain("'uninstall: the Fadester Companion entry is still there'");
  });

  it("every CI-only switch is in the test-only build alone, which runs only on CI", () => {
    for (const sw of ["/COTESTPERSON", "/COTESTNODESKTOP", "/COTESTEXPLORERS", "/COTESTNULLPATH", "/COTESTDELETECHECK"]) {
      expect(iss.includes(sw), sw).toBe(true);
    }
    // every /COTEST switch, in the Companion's script, Suite Setup's and the shared Store file, sits inside a
    // LEFT_SILENT_TEST block (the test-only builds, which refuse to run outside CI)
    const shared = read("installer/store-state.iss");
    for (const [name, source] of [["FadesterCompanion.iss", iss], ["FadesterSuite.iss", suite], ["store-state.iss", shared]] as const) {
      const at = [...source.matchAll(/\/COTEST[A-Z]+/g)].map((m) => m.index!);
      expect(at.length, name).toBeGreaterThan(0);
      for (const i of at) {
        const before = source.slice(0, i);
        expect(before.lastIndexOf("#ifdef LEFT_SILENT_TEST"), `${name} at ${i}`).toBeGreaterThan(before.lastIndexOf("#endif"));
      }
    }
    expect(suite).toMatch(/#ifdef LEFT_SILENT_TEST\n\s+if GetEnv\('CI'\) <> 'true' then/);
  });
});

describe("Fadester Companion setup tests: the read-denied Store list never blocks a later test", () => {
  it("denies reading only, takes that one rule out explicitly, deletes the key, and uses a new name each time", () => {
    const suite = read("installer/tests/Test-Suite.ps1");
    const fn = (name: string) => suite.slice(suite.indexOf(`function ${name} {`), suite.indexOf("\n}\n", suite.indexOf(`function ${name} {`)));
    // a new key name per call, under the test's own root
    expect(fn("New-DeniedStoreKey")).toContain(`$script:deniedRel = "$deniedRoot\\DeniedPackages-" + [Guid]::NewGuid().ToString('N')`);
    // only reading is denied (the owner keeps changing permissions and deleting)
    expect(fn("Get-DenyReadRule")).toContain("RegistryRights]::QueryValues -bor [System.Security.AccessControl.RegistryRights]::EnumerateSubKeys");
    expect(fn("Get-DenyReadRule")).toContain("'Deny'");
    // the deny comes off by an explicit removal (an unchanged ACL written back is not written at all), then the key goes
    const remove = fn("Remove-DeniedStoreKey");
    expect(remove).toContain("$null = $acl.RemoveAccessRule((Get-DenyReadRule))");
    expect(remove.indexOf("RemoveAccessRule")).toBeLessThan(remove.indexOf("DeleteSubKeyTree($rel, $false)"));
    expect(suite).not.toContain("deniedBefore");
    // never the whole test root, which a key left behind would make undeletable
    expect(suite).not.toContain("DeleteSubKeyTree('Software\\FadesterSuiteTest'");
  });
});
