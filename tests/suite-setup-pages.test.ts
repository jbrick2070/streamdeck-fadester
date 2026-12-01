// SPDX-License-Identifier: GPL-2.0-or-later
// Fadester Suite Setup 2: one choose page, a moving bar while the parts install, the result on the last page, the
// suite's own artwork, the VJster extension as a Chrome Web Store hand-off, and the Store-edition guard checked
// right before the Companion installer. The wizard cannot run here (it installs into Program Files), so these checks
// read the scripts and the artwork; installer/tests/Test-Suite.ps1 runs the setup on CI.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const root = join(__dirname, "..");
// CI's Windows runner checks files out with CRLF.
const read = (rel: string): string => readFileSync(join(root, rel), "utf8").replace(/\r\n/g, "\n");
const script = read("installer/FadesterSuite.iss");
function body(name: string): string {
  // the body, not a forward declaration
  const start = script.search(new RegExp(`^(function|procedure) ${name}\\((?![^\\n]*forward;)`, "m"));
  expect(start, name).toBeGreaterThan(0);
  const end = script.indexOf("\nend;\n", start);
  return script.slice(start, end);
}
function section(name: string): string {
  const start = script.indexOf(`\n[${name}]\n`);
  expect(start, name).toBeGreaterThan(0);
  return script.slice(start, script.indexOf("\n[", start + 2));
}
/** Width and height of a PNG file, from its IHDR chunk. */
function pngSize(rel: string): [number, number] {
  const bytes = readFileSync(join(root, rel));
  expect(bytes.subarray(1, 4).toString("ascii"), rel).toBe("PNG");
  return [bytes.readUInt32BE(16), bytes.readUInt32BE(20)];
}

describe("Suite Setup 2: the pages", () => {
  it("has no Welcome, Tasks or Ready page, no Types box and no notes page", () => {
    for (const line of ["DisableWelcomePage=yes", "DisableReadyPage=yes", "DisableFinishedPage=no", "ShowComponentSizes=no"]) expect(script).toContain(line);
    expect(body("ShouldSkipPage")).toContain("PageID = wpSelectTasks");
    expect(body("BuildChoosePage")).toContain("WizardForm.TypesCombo.Visible := False;");
    expect(script).not.toContain("CreateOutputMsgMemoPage");
    expect(script).not.toMatch(/^(TypeFull|BeforeTitle|BeforeSub|BeforeIntro)=/m);
  });

  it("keeps a silent run installing every part, and old command lines working", () => {
    const types = section("Types");
    // "full" first: a silent run without /COMPONENTS selects every component, as before
    expect(types.indexOf('Name: "full"')).toBeLessThan(types.indexOf('Name: "custom"'));
    expect(types).toContain('Name: "custom"; Description: "{cm:TypeCustom}"; Flags: iscustom');
    const components = section("Components");
    const names = [...components.matchAll(/^Name: "([^"]+)";.*Types: full custom$/gm)].map((m) => m[1]);
    expect(names).toEqual(["obs", "obs\\mf", "obs\\pl", "companion", "streamdeck"]);
    // the retired extension component is gone, and naming it is logged, not an error
    expect(components).not.toContain("vjsterext");
    const ignored = body("LogIgnoredExtension");
    expect(ignored).toContain("ListNames(Wanted, 'vjsterext') or ListNames(Wanted, 'vjster')");
    expect(ignored).toContain("Log('VJSTER-EXT-IGNORED:");
    expect(body("InitializeWizard")).toContain("LogIgnoredExtension();");
  });

  it("no longer carries or builds the VJster extension, and hands off to the Chrome Web Store", () => {
    expect(script).not.toMatch(/vjster-extension\\\*|ExtVersion|ExtensionCopy/);
    const build = read("installer/build-suite.ps1");
    expect(build).not.toMatch(/Expand-Archive -LiteralPath \$pinned\.vjsterExtension|ExtVersion|\$found\.extension/);
    const pins = JSON.parse(read("installer/components.json")) as { components: Record<string, unknown> };
    expect(Object.keys(pins.components).sort()).toEqual(["companion", "fadesterForObs", "midiFadester", "playlister"]);
    expect(read("installer/update-pins.mjs")).not.toContain("vjsterExtension");
    expect(script).toContain("VjsterStoreUrl = 'https://chromewebstore.google.com/detail/daohboebokfmamkblejcpbblfnaijgnb';");
    const click = body("OpenVjsterStore");
    // as the person at this desktop, never elevated; a failure shows the address (ShowAddress says VjsterOpenFailed)
    expect(click).toContain("Result := HandToDesktop(VjsterStorePage(), '', 'page');");
    expect(click).toContain("ShowAddress(VjsterStorePage());");
    expect(body("ShowAddress")).toContain("FmtMessage(CustomMessage('VjsterOpenFailed'), [''])");
    expect(click).not.toMatch(/Abort|RaiseException/);
  });

  it("checks the Store edition again right before the Companion installer, for every way in", () => {
    const chain = body("ChainOne");
    const store = chain.indexOf("if (P = PCo) and StoreEditionInstalled() then");
    expect(store).toBeGreaterThan(0);
    expect(store).toBeLessThan(chain.indexOf("Result := RunInstaller(P);"));
    expect(chain).toContain("Log('STORE-EDITION: Fadester Companion left alone");
    expect(chain).toContain("SetOutcome('CO', CustomMessage('DoneStore'));");
    // the broken-guard variant switches the check off where it is decided
    // decided once, by the person at this desktop (Codex review 4); the mutation run breaks that one place
    expect(body("StoreEditionInstalled")).toContain("Result := StoreEditionState() = StorePresent;");
    expect(body("StoreEditionState")).toMatch(/#ifdef BREAK_STORE_GUARD\n\s*Result := StoreAbsent;\n#endif/);
  });

  it("shows a moving bar and the part being installed while the parts' installers run", () => {
    const prepare = body("PrepareToInstall");
    expect(prepare).toContain("ProgressPage.Show;");
    expect(prepare).toContain("ProgressPage.ProgressBar.Style := npbstMarquee;");
    expect(prepare).toMatch(/try\s+Result := ChainOne\(PMf\);[\s\S]*finally[\s\S]*ProgressPage\.Hide;/);
    // "Installing <part> <version> (k of N)" (design v2, C5): N counts only the parts whose installer runs now
    expect(body("RunInstaller")).toContain("CustomMessage('StatusInstallingPart'), [ProductName(P), ProductVersion(P), IntToStr(PartsDone), IntToStr(PartsTotal)]");
    expect(prepare).toMatch(/PartsTotal := 0;\s+PartsDone := 0;\s+for P := 0 to ProductCount - 1 do\s+if PartWillRun\(P\) then PartsTotal := PartsTotal \+ 1;/);
    expect(prepare.indexOf("PartsTotal := 0;")).toBeLessThan(prepare.indexOf("Result := ChainOne(PMf);"));
    // a retry keeps what was done and does not run a finished part again; a failure reports what was done before
    expect(body("ChainOne")).toContain("if ChildState[P] <> 0 then Exit;");
    expect(prepare).toContain("CustomMessage('PartialDone')");
    expect(body("CancelButtonClick")).toContain("CancelRequested := True;");
    // a silent run with /SUPPRESSMSGBOXES answers No: it never stops by itself
    expect(body("CancelButtonClick")).toContain("SuppressibleMsgBox(CustomMessage('CancelAsk'), mbConfirmation, MB_YESNO, IDNO) = IDYES");
    // a line in the log for the hand test: the bar was shown and set to move
    expect(prepare).toContain("Log('PROGRESS: progress page shown, bar set to the marquee style.');");
  });

  it("labels the button that starts the install Install, and gives every other page its caption back", () => {
    const changed = body("CurPageChanged");
    // also on the Ready page, which Inno Setup shows when no page comes before it (its text says Install)
    expect(changed).toMatch(/if \(CurPageID = wpSelectComponents\) or \(CurPageID = wpReady\) then\s+WizardForm\.NextButton\.Caption := SetupMessage\(msgButtonInstall\)/);
    expect(changed).toContain("WizardForm.NextButton.Caption := SetupMessage(msgButtonNext);");
    // the two Chinese page files carry the button texts Inno Setup ships no file for
    for (const code of ["zh-CN", "zh-TW"]) {
      const pages = read(`installer/lang/${code}-pages.isl`);
      expect(pages, code).toMatch(/^ButtonInstall=/m);
      expect(pages, code).toMatch(/^ButtonFinish=/m);
      expect(pages, code).toMatch(/^ButtonNext=/m);
    }
  });

  it("asks to close OBS or Fadester Companion only for a part that will really run", () => {
    const willRun = body("PartWillRun");
    expect(willRun).toContain("Result := WizardIsComponentSelected(ProductComponent(P)) and (ChildState[P] = 0);");
    expect(willRun).toContain("if Result and (P = PCo) and (StoreEditionInstalled() or StoreEditionUnknown()) then Result := False;");
    expect(willRun).toContain("if Result and NewerInstalled(ProductName(P), ProductAppId(P), ProductVersion(P)) then Result := False;");
    const prepare = body("PrepareToInstall");
    expect(prepare).toContain("Running := (PartWillRun(PMf) or PartWillRun(PPl)) and ObsRunning();");
    expect(prepare).toContain("if PartWillRun(PCo) and (ProcessRunning('FadesterCompanionBridge.exe')");
    expect(prepare).not.toContain("WizardIsComponentSelected('companion') and (ProcessRunning");
    // fail-safe: "cannot tell" counts as running (Sonnet review 1)
    expect(prepare).toMatch(/#ifndef BREAK_OPENDECK_GUARD\n\s*\{[^}]*\}\n\s*Running := OpenDeckChosen\(\) and \(OpenDeckDecide\(\) = 1\) and \(ProcessState\('opendeck\.exe'\) <> 0\);/);
  });

  it("renders the result once: logged once after installing, shown in a box on the last page, no message box", () => {
    expect(script).not.toMatch(/MsgBox\(Summary/);
    expect(script).not.toContain("Summary := Summary +");
    const step = body("CurStepChanged");
    expect(step).toContain("BuildSummary();");
    expect(body("BuildSummary")).toContain("LogOutcomes('Summary');");
    // one line per id: a later line replaces an earlier one
    expect(body("SetOutcome")).toContain("OutcomeTexts[I] := Shown;");
    const finished = body("ShowFinishedPage");
    expect(finished).toContain("SummaryMemo.ReadOnly := True;");
    expect(finished).toContain("SummaryMemo.TabStop := True;");
    expect(finished).toContain("SummaryMemo.Text := SummaryText;");
    expect(body("CurPageChanged")).toMatch(/else if CurPageID = wpFinished then\s+begin\s+WizardForm\.NextButton\.Caption := SetupMessage\(msgButtonFinish\);\s+ShowFinishedPage\(\);/);
    // the problems that need doing something are said whatever was ticked, and stay on the page; a leftover that stays
    // is one sentence with its own Help link (design v2, B6; no "Things to tidy up" window any more)
    const summary = body("BuildSummary");
    for (const id of ["OLD-VS", "TOURBOX"]) expect(summary).toContain(`SetOutcome('${id}'`);
    for (const id of ["FIN-VJSTER-SD", "FIN-VJSTER-OD", "FIN-OLDID-OD", "FIN-OLD-EXT"]) expect(summary).toContain(`SetFinish('${id}'`);
    expect([...script.matchAll(/SetFinish\('([A-Z-]+)'/g)].map((m) => m[1]).sort()).toEqual(
      ["FIN-BOTH-IDS", "FIN-OD-OLDID-OBS", "FIN-OD-UPGRADE-FAILED", "FIN-OD-UPGRADE-OPEN", "FIN-OD-UPGRADE-RESTORE", "FIN-OD-VJSTER-OBS", "FIN-OLD-EXT", "FIN-OLD-ID-SD", "FIN-OLDID-OD", "FIN-SD-PENDING", "FIN-VJSTER-OD", "FIN-VJSTER-SD", "FIN-VJSTER-SD-OPEN"]);
    // each sentence's Help is a topic of the help's setup page that exists in all 13 languages
    const topics = [...script.matchAll(/SetFinish\('[A-Z-]+', [^;]*?, '([a-z-]+)'\)/g)].map((m) => m[1]);
    expect(topics).toContain("opendeck-upgrade");
    const pages = JSON.parse(read("docs/help-src/pages.json")) as { pages: Record<string, { topics?: Array<{ id: string }> }> };
    const setupTopics = (pages.pages.setup?.topics ?? []).map((t) => t.id);
    for (const topic of topics) expect(setupTopics, topic).toContain(topic);
    expect(script).not.toContain("SetTidy(");
    // a part that was not ticked is not listed: no "was not ticked" line any more
    expect(script).not.toMatch(/DoneSkipped|UntouchedOutcomes|DoneSame/);
  });

  it("names the TourBox preset only with TourBox Console and Fadester Companion, without a folder, and has no Start OBS", () => {
    const summary = body("BuildSummary");
    expect(summary).toMatch(/if TourBoxConsolePresent\(\) and \(InstalledVersion\('\{#CoAppId\}'\) <> ''\) and DirExists\(AddBackslash\(CompanionFolder\(\)\) \+ 'presets'\) then\s+SetOutcome\('TOURBOX', CustomMessage\('DoneTourBox'\)\);/);
    expect(script).toMatch(/^en\.DoneTourBox=[^%\n]*$/m);
    expect(script).not.toMatch(/obs64\.exe"; Description|StartObs/);
    // the hand-offs run as the signed-in person and never in a silent run: no [Run] entry any more, the last page's own
    // "Open Fadester Companion" box (design v2, C2), started from Finish before the store page
    expect(script).not.toMatch(/^\[Run\]$/m);
    const start = body("FinishCompanion");
    expect(start).toMatch(/if WizardSilent\(\) then Exit;/);
    expect(start).toContain("if WizardForm.YesRadio.Visible and WizardForm.YesRadio.Checked then Exit;");
    expect(start).toContain("Args := '--language ' + HelpLangCode();");
    expect(start).toContain("if (VjsterBox <> nil) and VjsterBox.Visible and VjsterBox.Checked then Args := Args + ' --after-setup';");
    expect(start).toContain("if HandToDesktop(CompanionExe(''), Args, 'open Companion') then");
    // not started as the person at this desktop for sure: said, with how to start it (as the Companion's own setup)
    expect(start).toContain("SuppressibleMsgBox(CustomMessage('DoneNextCo'), mbInformation, MB_OK, IDOK);");
    // never beside the restart question (Inno Setup hid its run list there too)
    expect(body("ShowFinishedPage")).toContain("CompanionBox.Visible := CompanionJustInstalled() and not Restart;");
  });

  it("gives the Companion's own setup the suite's artwork (hand test finding 11): the faders, the Companion's icon", () => {
    const companion = read("installer/FadesterCompanion.iss");
    const small: Record<number, number> = { 100: 58, 125: 77, 150: 97, 175: 116, 200: 124, 225: 143, 250: 159 };
    const list = (name: string) => Object.keys(small).map((p) => `art\\${name}-${p}.png`).join(",");
    expect(companion).toContain(`\nWizardImageFile=${list("wizard")}\n`);
    expect(companion).toContain(`\nWizardImageFileDynamicDark=${list("wizard-dark")}\n`);
    expect(companion).toContain(`\nWizardSmallImageFile=${list("companion-small")}\n`);
    expect(companion).toContain(`\nWizardSmallImageFileDynamicDark=${list("companion-small")}\n`);
    for (const percent of Object.keys(small).map(Number)) {
      expect(pngSize(`installer/art/companion-small-${percent}.png`), `companion ${percent}`).toEqual([small[percent], small[percent]]);
    }
    for (const d of ["WizardImageBackColor", "WizardImageBackColorDynamicDark", "WizardSmallImageBackColor", "WizardSmallImageBackColorDynamicDark"]) {
      expect(companion).toMatch(new RegExp(`^${d}=none$`, "m"));
    }
    // the Companion's own app icon, the one tourbox/build.ps1 gives the app, for the setup; Installed apps shows the app's
    expect(companion).toContain("\nSetupIconFile=..\\tourbox\\panel\\fadester.ico\n");
    expect(read("tourbox/build.ps1")).toContain("'panel\\fadester.ico'");
    expect(companion).toContain("\nUninstallDisplayIcon={app}\\Fadester Companion.exe\n");
  });

  it("uses the suite's own artwork at the sizes Inno Setup names, and its own icon", () => {
    const large: Record<number, [number, number]> = { 100: [202, 386], 125: [269, 515], 150: [336, 643], 175: [403, 772], 200: [430, 824], 225: [498, 953], 250: [534, 1022] };
    const small: Record<number, number> = { 100: 58, 125: 77, 150: 97, 175: 116, 200: 124, 225: 143, 250: 159 };
    for (const percent of Object.keys(large).map(Number)) {
      expect(pngSize(`installer/art/wizard-${percent}.png`), `${percent}`).toEqual(large[percent]);
      expect(pngSize(`installer/art/wizard-small-${percent}.png`), `small ${percent}`).toEqual([small[percent], small[percent]]);
      expect(pngSize(`installer/art/wizard-dark-${percent}.png`), `dark ${percent}`).toEqual(large[percent]);
      expect(pngSize(`installer/art/wizard-small-dark-${percent}.png`), `small dark ${percent}`).toEqual([small[percent], small[percent]]);
      expect(script).toContain(`art\\wizard-${percent}.png`);
      expect(script).toContain(`art\\wizard-small-${percent}.png`);
      expect(script).toContain(`art\\wizard-dark-${percent}.png`);
      expect(script).toContain(`art\\wizard-small-dark-${percent}.png`);
    }
    // the wizard follows Windows' light or dark setting, with a picture set for each
    expect(script).toMatch(/^WizardStyle=modern dynamic windows11$/m);
    // the Companion's own setup has the same look
    expect(read("installer/FadesterCompanion.iss")).toMatch(/^WizardStyle=modern dynamic windows11$/m);
    // the Windows 11 look in light mode, Windows' own title bar (no includetitlebar), Inno Setup's bevels (no hidebevels)
    expect(script).not.toMatch(/^WizardStyle=.*(includetitlebar|hidebevels|excludelight)/m);
    // no colour set in the script: the style colours every control, the custom ones too
    expect(script).not.toMatch(/\.Color\s*:=|\bcl[A-Z]\w*/);
    // the transparent pictures keep their transparency: no box around them in light or dark mode
    for (const d of ["WizardImageBackColor", "WizardImageBackColorDynamicDark", "WizardSmallImageBackColor", "WizardSmallImageBackColorDynamicDark"]) {
      expect(script).toMatch(new RegExp(`^${d}=none$`, "m"));
    }
    // the sentence over the list names the Install button, not Next
    expect(script).toContain("WizardForm.SelectComponentsLabel.Caption := FmtMessage(CustomMessage('ChooseLabel'), [Wanted]);");
    expect(script).toMatch(/^WizardImageFileDynamicDark=art\\wizard-dark-100\.png,/m);
    expect(script).toMatch(/^WizardSmallImageFileDynamicDark=art\\wizard-small-dark-100\.png,/m);
    expect(script).toContain("SetupIconFile=art\\fadester-suite.ico");
    expect(script).toContain("UninstallDisplayIcon={uninstallexe}");
    const ico = readFileSync(join(root, "installer/art/fadester-suite.ico"));
    expect([ico.readUInt16LE(0), ico.readUInt16LE(2)]).toEqual([0, 1]);
    expect(ico.readUInt16LE(4)).toBeGreaterThanOrEqual(7);
    expect(read("installer/art/make-wizard-art.py")).toContain("plugin-icon@2x.png");
  });

  it("pins and logs the Inno Setup compiler", () => {
    expect(script).toMatch(/#if Ver < EncodeVer\(6, 7, 0\)\n\s*#error/);
    const build = read("installer/build-suite.ps1");
    expect(build).toContain("$MinInno = [version]'6.7.0'");
    expect(build).toContain("Compiler engine version: Inno Setup (\\d+\\.\\d+\\.\\d+)");
    expect(build).toContain('Write-Host "Inno Setup compiler: $innoVersion ($Iscc)"');
    const workflow = read(".github/workflows/suite-installer.yml");
    expect(workflow).toContain("INNO_VERSION: '6.7.1'");
    expect(workflow).toContain("install-inno.ps1 -Version $env:INNO_VERSION");
    expect(read("installer/install-inno.ps1")).toContain("choco install innosetup --version $Version");
  });

  it("names the suite's entry Fadester Suite, under the same AppId", () => {
    expect(script).toContain("UninstallDisplayName=Fadester Suite\n");
    expect(script).toContain("AppId={{{#SuiteAppId}}");
    expect(script).not.toContain("Fadester Suite shared files\n");
  });
});
