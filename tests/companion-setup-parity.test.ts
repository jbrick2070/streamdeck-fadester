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

/** A [Code] routine's text, from its header to the next routine at the left margin. */
function body(name: string): string {
  const start = iss.search(new RegExp(`^(procedure|function) ${name}\\b`, "m"));
  expect(start, name).toBeGreaterThan(0);
  const rest = iss.slice(start + 1);
  const next = rest.search(/\n(procedure|function|const|var) /);
  return iss.slice(start, next < 0 ? undefined : start + 1 + next);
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
    expect(start).toContain("ExecAsOriginalUser(ExpandConstant('{app}\\Fadester Companion.exe'), Args, '', SW_SHOWNORMAL, ewNoWait, Code)");
    // the Companion first, then the store page (as Suite Setup)
    expect(body("NextButtonClick")).toMatch(/FinishCompanion\(\);\n\s+FinishVjster\(\);/);
  });

  it("VJster: the Chrome Web Store page only, as the person; never a registry entry for Chrome, never in a silent run", () => {
    expect(iss).toContain("VjsterStoreUrl = 'https://chromewebstore.google.com/detail/daohboebokfmamkblejcpbblfnaijgnb';");
    expect(body("VjsterStorePage")).toContain("VjsterStoreUrl + '?hl=' + HelpLangCode()");
    const open = body("OpenVjsterStore");
    expect(open).toContain("if WizardSilent() then Exit;");
    expect(open).toContain("ShellExecAsOriginalUser('open', Browser, VjsterStorePage()");
    expect(iss).not.toMatch(/Google\\Chrome\\Extensions|update_url|HKLM32,\s*'Software\\Google/);
    // the only registry value it writes is its own uninstall entry's command
    expect(iss.match(/RegWrite\w+\(/g)).toEqual(["RegWriteStringValue("]);
  });

  it("Help on every page opens this setup's own topic as the person; the uninstall windows open theirs", () => {
    expect(body("HelpLinkClick")).toContain("OpenAsPerson(HelpUrl('companion-setup'));");
    expect(body("HelpUrl")).toContain("HelpSite + HelpLangCode() + '/setup.html#' + Anchor");
    expect(body("OpenAsPerson")).toContain("ShellExecAsOriginalUser('open', Url");
    expect(iss.match(/UninstHelpLink\(Form, 'companion-uninstall'\)/g)?.length).toBe(3);
    const topics = (JSON.parse(read("docs/help-src/pages.json")) as { pages: { setup: { topics: Array<{ id: string }> } } }).pages.setup.topics.map((t) => t.id);
    expect(topics).toEqual(expect.arrayContaining(["companion-setup", "companion-uninstall"]));
    // the uninstaller opens a browser only unelevated, else shows the address (as Suite Setup)
    expect(body("UninstHelpClick")).toContain("if not OpenUrlUnelevated(Url) then ShowAddress(Url);");
  });
});

describe("Fadester Companion setup: never beside the Microsoft Store edition", () => {
  it("stops before any page, silent or not, with Suite Setup's own sentence; the mutation switch is Suite Setup's", () => {
    const init = body("InitializeSetup");
    expect(init).toContain("if StoreEditionInstalled() then");
    expect(init).toContain("SuppressibleMsgBox(CustomMessage('NoteStore'), mbInformation, MB_OK, IDOK);");
    expect(init).toContain("Log('STORE-EDITION: ");
    expect(init).toMatch(/Result := False;\n\s+Exit;/);
    const store = body("StoreEditionInstalled");
    expect(store).toContain("StorePackageUnder(HKCU, '')");
    expect(store).toContain("StorePackageUnder(HKEY_USERS, Sid + '\\')");
    expect(store).toMatch(/#ifdef BREAK_STORE_GUARD\n[^\n]*\n\s+Result := False;\n#endif/);
    // the person's own packages when setup was elevated with another account
    expect(body("SignedInSid")).toContain("DesktopOwnerSid(Session)");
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

  it("the window comes first with a person at the screen; then the Companion is closed without a second box", () => {
    const init = body("InitializeUninstall");
    expect(init).toMatch(/if UninstallInteractive\(\) then\n\s+begin\n(\s+\{[^}]*\}\n)?\s+UCompanionOpen := [^\n]+\n\s+LoadSettingsPlan\(\);\n\s+if not ShowUninstallChoices\(\) then/);
    expect(init).toContain("Closed := CloseCompanion(ExpandConstant('{app}'), ExpandConstant('{app}\\Fadester Companion.exe'), True);");
    expect(init.indexOf("ShowUninstallChoices")).toBeLessThan(init.indexOf("CloseCompanion("));
    // a Companion that cannot be closed still stops the uninstall with nothing removed (companion-stuck on CI)
    expect(init).toContain("Result := False;");
    expect(body("CloseCompanion")).toMatch(/#ifdef BREAK_CLOSE_GUARD\n\s+Result := CloseDone;\n\s+Exit;\n#endif/);
    expect(iss).not.toMatch(/^AppMutex=/m);
    // the window says that Remove closes a running Companion
    expect(body("ShowUninstallWindow")).toContain("FmtMessage(CustomMessage('CoUninstOpen'), [Remove])");
  });

  it("offers the settings only for the person's own folder, ticked, and never with the Store edition", () => {
    const plan = body("LoadSettingsPlan");
    expect(plan).toContain("if not RunsAsDesktopOwner() then");
    expect(plan).toContain("USettingsFolder := ExpandConstant('{localappdata}\\FadesterTourBox');");
    expect(plan).toContain("UStoreUses := StorePackageUnder(HKCU, '');");
    expect(plan).toContain("USettingsOffered := not UStoreUses;");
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
      "else if UninstallUnattended() then Why := 'a quiet uninstall'",
      "CompareText(USettingsFolder, USettingsAskedFor) <> 0",
      "else if not RunsAsDesktopOwner() then",
      "else if StorePackageUnder(HKCU, '') then",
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

  it("started by hand, hands over to /SILENT /FADESTERUI: one window, no Inno Setup box, nothing closed before Remove", () => {
    const init = body("InitializeUninstall");
    expect(init).toContain("if UninstallInteractive() and not UninstallSilent() then");
    // started directly (no cmd.exe: no AutoRun, no %VAR% expansion of the folder), /NORESTART passed on, and no
    // hand-over with /LOG (the new copy could not write the same log)
    expect(init).toContain("Args := '/SILENT /FADESTERUI';");
    expect(init).toContain("if SwitchGiven('/NORESTART') then Args := Args + ' /NORESTART';");
    expect(init).toMatch(/if SwitchGiven\('\/LOG'\) then\n\s+Log\([^\n]+\)\n\s+else if Exec\(ExpandConstant\('\{uninstallexe\}'\), Args, '', SW_SHOWNORMAL, ewNoWait, Code\) then/);
    expect(iss).not.toContain("{cmd}");
    expect(init.indexOf("/SILENT /FADESTERUI")).toBeLessThan(init.indexOf("ShowUninstallChoices"));
    expect(init.indexOf("/SILENT /FADESTERUI")).toBeLessThan(init.indexOf("CloseCompanion("));
    // "open" only when known to run; Windows not answering is not shown as open (CloseCompanion still stops then)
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
    // installer/README.md counts the mutation runners as the workflow has them (17 and 11 with the Companion's two)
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
    const store = body("StoreEditionInstalled");
    expect(store).toContain("Log('STORE-EDITION: found in the settings of the account setup runs as (HKCU).')");
    expect(store).toContain("Log('STORE-EDITION: found in the signed-in person''s settings (HKEY_USERS\\' + Sid + ').')");
  });
});
