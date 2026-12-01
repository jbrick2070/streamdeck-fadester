// SPDX-License-Identifier: GPL-2.0-or-later
// Fadester Suite Setup, onboarding step 4 (release-drafts/plans/onboarding-design-v2.md, decisions 2, 4, 5, 7, 8 and
// the owner's decisions after v2): the choose page's plain line and controller-neutral wording; VJster in Chrome by
// the store page only (OD-A, 2026-11-30: the last page's tick opens the store page; Chrome's external-extension entry
// is never written, an old one never deleted at install and removed only when the person asks); the last page short, with the tidy-ups behind one
// button and Help; Stream Deck still removing an older copy (hand test finding 24); the titles. The wizard cannot run
// here, so these checks read the scripts; installer/tests/Test-Suite.ps1 runs the setup on CI.
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const root = join(__dirname, "..");
const read = (rel: string): string => readFileSync(join(root, rel), "utf8").replace(/^﻿/, "").replace(/\r\n/g, "\n");
const script = read("installer/FadesterSuite.iss");
function body(name: string): string {
  // the body, not a forward declaration
  const start = script.search(new RegExp(`^(function|procedure) ${name}\\((?![^\\n]*forward;)`, "m"));
  expect(start, name).toBeGreaterThan(0);
  const end = script.indexOf("\nend;\n", start);
  return script.slice(start, end);
}
const codes = ["de", "es", "fr", "it", "ja", "ko", "nl", "pt-BR", "ru", "tr", "zh-CN", "zh-TW"];
/** One message of one language: English from the script's en. entries, the others from installer/lang/<code>.isl. */
function message(code: string, key: string): string {
  const text = code === "en" ? script : read(`installer/lang/${code}.isl`);
  const match = new RegExp(`^${code === "en" ? "en\\." : ""}${key}=(.*)$`, "m").exec(text);
  expect(match, `${code} ${key}`).not.toBeNull();
  return match![1];
}

describe("Suite Setup: the choose page says only what it can know", () => {
  it("has one plain line over the list: ticked is what this PC needs, no controller is required", () => {
    expect(message("en", "ChooseLabel")).toBe("Setup ticked what this PC needs. No controller is required — tick anything else you want, then click %1.");
    expect(message("de", "ChooseLabel")).toContain("kreuzen Sie an, was Sie sonst noch möchten");
    expect(body("BuildChoosePage")).toContain("WizardForm.SelectComponentsLabel.Caption := FmtMessage(CustomMessage('ChooseLabel'), [Wanted]);");
    // the button is named as a sentence names it, also where a language writes it "完了(&F)"
    expect(body("ButtonName")).toContain("Pos('(&', S)");
    expect(message("en", "ChooseHint")).toBe("Select a line to read more about it here.");
  });

  it("never names a controller model: Midi Fadester is for any MIDI controller, Stream Deck is an app found", () => {
    expect(message("en", "CompMf")).toBe("Midi Fadester %1: for any MIDI controller (includes Visual Sidechain)");
    expect(message("en", "RowDeck")).toBe("%1 (Stream Deck app found)");
    for (const code of ["en", ...codes]) {
      expect(message(code, "CompMf"), code).not.toContain("APC40");
      expect(message(code, "CompMf"), code).toContain("MIDI");
    }
  });
});

describe("Suite Setup: Stream Deck still removing an older copy (hand test finding 24)", () => {
  it("looks for Stream Deck's .uninstall folder under both IDs in the signed-in person's Stream Deck, and never deletes it", () => {
    const folder = body("SdPendingFolder");
    expect(folder).toContain("StreamDeckPluginsFolder() + '\\' + OwnPluginFolder + '.uninstall'");
    expect(folder).toContain("StreamDeckPluginsFolder() + '\\' + OldPluginFolder + '.uninstall'");
    expect(folder).toMatch(/#ifdef BREAK_PENDING_GUARD\n\s*Result := '';\n#endif/);
    expect(body("StreamDeckPluginsFolder")).toContain("UserAppData() + '\\Elgato\\StreamDeck\\Plugins'");
    // nothing of Stream Deck's is ever deleted
    expect(script).not.toMatch(/DelTree\([^)]*(StreamDeckPluginsFolder|\.uninstall)/);
    expect(script).not.toMatch(/RemoveDir\([^)]*\.uninstall/);
  });

  // Hand test 2026-11-29, finding 1: the blocker's "Try again" could do nothing (a stale .uninstall folder). Design v2,
  // B4: install is never blocked. Hand test 2026-11-30 (F1, F2, OD-B passed the owner's probe): no row on the choose
  // page any more; with Stream Deck closed setup moves its own ID's stale folder aside, so the update just happens.
  it("never blocks Install, has no row on the choose page, and moves its own ID's stale folder aside with Stream Deck closed", () => {
    expect(script).not.toMatch(/LeftSdPendingInfo|PendingButton|PendingLabel|PendingAgainClick|LayoutPending|CustomMessage\('SdPending/);
    expect(script).not.toContain("FillLeftList");
    const next = body("NextButtonClick");
    expect(next).not.toContain("SdPendingRemoval()");
    expect(next).not.toContain("SuppressibleMsgBox");
    // the folder: this setup's own ID only, through the one place that moves, never in a silent release run
    expect(body("LeftFolderName")).toContain("else if Id = LSdPending then Result := OwnPluginFolder + '.uninstall'");
    expect(body("LeftApp")).toContain("if (Id = LVjsterSd) or (Id = LSdPending) or (Id = LSdPendingOld) then Result := LeftAppSd");
    expect(body("LeftDetectedNow")).toMatch(/if \(Id = LSdPending\) or \(Id = LSdPendingOld\) then\s+begin\s+Result := Result and \(Pos\(LeftSource\(Id\), SdPendingFolder\(\)\) > 0\);/);
    const collect = body("CollectLeftovers");
    expect(collect).toMatch(/if \(Id = LSdPending\) or \(Id = LSdPendingOld\) then\s+begin[\s\S]*?LeftOffered\[Id\] := WizardIsComponentSelected\('streamdeck'\) and StreamDeckOfferWanted\(\);/);
    expect(collect.indexOf("if not Interactive then")).toBeLessThan(collect.indexOf("if (Id = LSdPending) or (Id = LSdPendingOld) then"));
    // Stream Deck closed, checked right before the rename (MoveAsideOwnPlugin), and no ask: open, the last page says so
    expect(body("MoveAsideOwnPlugin")).toContain("if (Id <> LSdPending) and (Id <> LSdPendingOld) then");
    expect(script).not.toContain("LeftAppsClosed");
    // moved before Stream Deck is handed this copy (RunLeftoverMoves, then BuildSummary's StreamDeckOutcome)
    const step = body("CurStepChanged");
    expect(step.indexOf("RunLeftoverMoves();")).toBeLessThan(step.indexOf("BuildSummary();"));
  });

  it("does not hand Stream Deck this copy while it is still removing one, and says so with Help, also in a silent run", () => {
    const outcome = body("StreamDeckOutcome");
    const pending = outcome.indexOf("else if SdPendingRemoval() then");
    const handOff = outcome.indexOf("HandToDesktop(Package, '', 'Stream Deck package')");
    expect(pending).toBeGreaterThan(0);
    expect(pending).toBeLessThan(handOff);
    expect(outcome).toContain("Log('SD-PENDING: not handed off: Stream Deck is still removing an older copy: ' + SdPendingFolder());");
    expect(outcome).toContain("SetFinish('FIN-SD-PENDING', CustomMessage('FinSdPending'), 'finish-removal');");
    expect(message("en", "FinSdPending")).toBe("Fadester for OBS wasn't added: Stream Deck hasn't finished removing an older copy.");
    // both names, each on its own (A5.2)
    const folder = body("SdPendingFolder");
    expect(folder).not.toContain("else if DirExists");
    // the broken-guard build switches off the detection, which the choose page, the silent run and the last page share
    expect(script.match(/#ifdef BREAK_PENDING_GUARD/g)?.length).toBe(1);
    expect(script).not.toContain("#ifndef BREAK_PENDING_GUARD");
  });

  // Setup no longer asks (hand test 2026-11-30, F5): the last page says Stream Deck was open, and its Help (the old
  // VJster plugin topic) names Stream Deck's own tray item.
  it("names Stream Deck's own tray item in each language where the help says to close Stream Deck (Stream Deck 7.6, English where it is not translated)", () => {
    const tray: Record<string, string> = {
      en: "Quit Stream Deck", de: "Stream Deck beenden", es: "Salir de Stream Deck", fr: "Quitter Stream Deck",
      ja: "Stream Deckを終了", ko: "Stream Deck 종료", "zh-CN": "退出 Stream Deck", "zh-TW": "退出 Stream Deck",
      it: "Quit Stream Deck", nl: "Quit Stream Deck", "pt-BR": "Quit Stream Deck", ru: "Quit Stream Deck", tr: "Quit Stream Deck",
    };
    for (const code of ["en", ...codes]) {
      const topic = JSON.parse(read(`docs/help-src/locales/${code}.json`)).pages.setup.topics["old-vjster-plugin"].text as string;
      expect(topic, code).toContain(`**${tray[code]}**`);
      expect(message(code, "FinVjsterSdRunning"), code).toContain("Stream Deck");
    }
    expect(script).not.toMatch(/LeftAppsOpenSd|LeftAppsClosed/);
  });
});

describe("Suite Setup: VJster in Chrome, the store page only (OD-A, owner decision 2026-11-30)", () => {
  it("never writes Chrome's (or Edge's) external-extension entry, in any run", () => {
    expect(script).toContain("VjsterId = 'daohboebokfmamkblejcpbblfnaijgnb';");
    expect(script).toContain("ChromeExtKey = 'Software\\Google\\Chrome\\Extensions\\daohboebokfmamkblejcpbblfnaijgnb';");
    // outside CI's mutation blocks, nothing ever writes under Chrome's Extensions key (wizard, silent, restart, failure)
    const unbroken = script.replace(/#ifdef BREAK_\w+\n[\s\S]*?#endif\n/g, "");
    expect(unbroken).not.toMatch(/RegWrite\w*\(\s*HKLM\w*,\s*ChromeExt/);
    expect(unbroken).not.toMatch(/RegWrite\w*\([^)]*Extensions/);
    expect(unbroken).not.toMatch(/RegWriteStringValue\(HKLM64, OwnerKey, 'ChromeMadeKeys', Made\)/);
    // the only writes of the record's Chrome line put back what an older setup wrote, at uninstall
    const lines = [...unbroken.matchAll(/RegWriteStringValue\(HKLM64, OwnerKey, 'Chrome(Entry|MadeKeys)'/g)];
    expect(lines).toHaveLength(2);
    // no Edge entry, no policy key: ever
    expect(script).not.toMatch(/Microsoft\\Edge\\Extensions/);
    expect(script).not.toMatch(/RegWrite\w*\([^)]*Polic/);
    expect(script).not.toMatch(/RegDelete\w*\([^)]*Polic/);
    // the old switch and the write paths are gone
    expect(script).not.toMatch(/CHROME_ENTRY_WITH_STORE|ChromeEntryWithStore|ApplyChromeEntry|ChromeEntryPlan|StoreWords|ChromePolicyBlocks|ExtensionSettingsMode|VjsterChromeWillOffer/);
    // every run notes the entry at ssPostInstall, silent or not: nothing is written
    const step = body("CurStepChanged");
    expect(step).toMatch(/if CurStep = ssPostInstall then\s+begin\s+\{[^}]*\}\s+NoteChromeEntry\(\);/);
    const note = body("NoteChromeEntry");
    expect(note).toContain("Log('CHROME-ENTRY: nothing written (setup never writes Chrome''s external-extension entry).');");
    // CI's mutation builds: the old write (BREAK_CHROME_GUARD) and an old entry deleted at install (BREAK_CHROMEDELETE_GUARD)
    expect(note).toMatch(/#ifdef BREAK_CHROME_GUARD\n[^\n]*\n\s+if ChromePresent\(\) and not RegKeyExists\(HKLM32, ChromeExtKey\) then RegWriteStringValue\(HKLM32, ChromeExtKey, 'update_url', ChromeUpdateUrl\);\n#endif/);
    expect(note).toMatch(/#ifdef BREAK_CHROMEDELETE_GUARD\n[^\n]*\n\s+RegDeleteKeyIncludingSubkeys\(HKLM32, ChromeExtKey\);\n#endif/);
    expect(script.match(/#ifdef BREAK_CHROME_GUARD/g)).toHaveLength(1);
    expect(script.match(/#ifdef BREAK_CHROMEDELETE_GUARD/g)).toHaveLength(1);
    expect(script).not.toContain("BREAK_USERDATADIR_GUARD");
  });

  it("never deletes an entry that is there at install (an older setup's, or another program's); only its own stale record line goes", () => {
    const unbroken = body("NoteChromeEntry").replace(/#ifdef BREAK_\w+\n[\s\S]*?#endif\n/g, "");
    expect(unbroken).not.toMatch(/RegDelete\w*\(HKLM32/);
    expect(unbroken).toMatch(/if RecordSays\('ChromeEntry', 'yes'\) and not ChromeEntryIsOurs\(\) then\s+begin\s+RegDeleteValue\(HKLM64, OwnerKey, 'ChromeEntry'\);\s+RegDeleteValue\(HKLM64, OwnerKey, 'ChromeMadeKeys'\);/);
    expect(unbroken).toContain("Log('CHROME-ENTRY: the entry an earlier Suite Setup wrote is still there; kept as it is (setup never deletes it).')");
    expect(unbroken).toContain("Log('CHROME-ENTRY: an entry for VJster is there already and is not this setup''s; left as it is.');");
    // the only place Chrome's entry is ever removed is the uninstaller, for the old entry, when asked
    const deletes = [...script.replace(/#ifdef BREAK_\w+\n[\s\S]*?#endif\n/g, "").matchAll(/RegDeleteKeyIncludingSubkeys\(HKLM32, ChromeExtKey\)/g)];
    expect(deletes).toHaveLength(1);
    expect(body("CurUninstallStepChanged")).toMatch(/if UChromeSelected and UChromeOwned then\s+begin\s+UStep\(FmtMessage\(CustomMessage\('UninstStepVjster'\)[^\n]*\n\s+if RegDeleteKeyIncludingSubkeys\(HKLM32, ChromeExtKey\) then/);
  });

  it("opens only the store page from the last page's tick, hidden when VJster is already there; nothing for Chrome when Windows restarts or no browser starts", () => {
    // the task stays for old command lines; in the wizard it decides whether the tick starts ticked
    expect(script).toMatch(/^Name: "vjsterchrome"; Description: "\{cm:VjsterTick\}"$/m);
    const finish = body("FinishVjster");
    expect(finish).toMatch(/if VjsterBox\.Checked then\s+begin\s+\{[^}]*\}\s+if WizardForm\.YesRadio\.Visible and WizardForm\.YesRadio\.Checked then\s+Log\('VJSTER-STORE: Windows restarts now, so the store page is not opened; nothing is written for Chrome\.'\)\s+else\s+OpenVjsterStore\(\);/);
    // a browser that could not be started is said (a message box with the address), never a fallback write
    const store = body("OpenVjsterStore");
    // no browser started as the person at this desktop: the address, in a box it can be copied from (VjsterOpenFailed)
    expect(store).toContain("ShowAddress(VjsterStorePage());");
    expect(store).not.toMatch(/RegWrite/);
    // the Companion first (in the notification area when the store page opens too), then VJster (design v2, C2)
    expect(body("NextButtonClick")).toMatch(/if \(CurPageID = wpFinished\) then\s+begin\s+FinishCompanion\(\);\s+FinishVjster\(\);/);
    const page = body("ShowFinishedPage");
    // ticked when Chrome or Edge is found (Edge installs it from the store page), untick to skip
    expect(page).toContain("VjsterBox.Checked := (ChromePresent() or EdgePresent()) and WizardIsTaskSelected('vjsterchrome');");
    // nothing to add when VJster is already in this person's Chrome
    expect(page).toContain("VjsterBox.Visible := VjsterHandOffWanted() and not VjsterInChrome();");
    expect(page).not.toMatch(/ChromeLine|EnableLine|VjsterChromeNote|VjsterEnableNote|VjsterRestartChrome/);
    expect(script).not.toMatch(/GetVjster|VjsterButton|VjsterNote=/);
    expect(message("en", "VjsterTick")).toBe("Add VJster to Chrome");
    expect(message("en", "VjsterTickNote")).toContain("click Add to Chrome there");
    // the store page as the signed-in person: in Chrome, else Edge, else the default browser
    expect(store).toContain("Browser := ChromeExePath();");
    expect(store).toContain("if Browser = '' then Browser := EdgeExePath();");
    // as the person at this desktop, verified (HandToDesktop, shared with the Companion's setup); else the address
    expect(store).toContain("Result := HandToDesktop(Browser, VjsterStorePage(), 'VJster store page');");
    expect(store.indexOf("HandToDesktop(Browser")).toBeLessThan(store.indexOf("HandToDesktop(VjsterStorePage(), '', 'page')"));
    expect(store).toContain("ShowAddress(VjsterStorePage());");
    // in setup's language, so the store's words match what the last page quotes (design v2, C3.2)
    expect(body("VjsterStorePage")).toContain("Result := VjsterStoreUrl + '?hl=' + HelpLangCode();");
    // the messages of the entry are gone in all 13 languages
    for (const code of ["en", ...codes]) {
      const text = code === "en" ? script : read(`installer/lang/${code}.isl`);
      expect(text, code).not.toMatch(/^(en\.)?(VjsterRestartChrome|VjsterChromeNote|VjsterEnableNote)=/m);
    }
  });

  it("offers to remove only an entry an older setup wrote, unticked, and says plainly what removing does", () => {
    const plan = body("LoadUninstallPlan");
    // any local person's Chrome, and the recorded person's; Chrome's UserDataDir policy counts as possibly there
    expect(plan).toContain("UChromeInChrome := VjsterInAnyChrome(URecordLocalAppData) or PolicyMovesChromeData(URecordSid);");
    expect(plan).toContain("UChromeOwned := RecordSays('ChromeEntry', 'yes') and ChromeEntryIsOurs();");
    expect(plan).toMatch(/#ifdef BREAK_CHROMEOWNER_GUARD\n\s*UChromeOwned := RegKeyExists\(HKLM32, ChromeExtKey\);\n#endif/);
    // a quiet uninstall never removes browser data: the switch is ignored and said (design v2, D1; Codex review C8)
    expect(plan).toContain("UChromeSelected := False;");
    expect(plan).toContain("Log('UNINSTALL-PLAN: /REMOVEVJSTERCHROME ignored: a quiet uninstall never removes browser data');");
    expect(plan).toMatch(/#ifdef BREAK_CHROME_SILENT_GUARD\n[^\n]*\n\s*UChromeSelected := UChromeOwned and UninstallUnattended\(\) and SwitchGiven\('\/REMOVEVJSTERCHROME'\);\n#else\n#ifdef LEFT_SILENT_TEST\n[^\n]*\n\s*if GetEnv\('CI'\) = 'true' then UChromeSelected/);
    const choices = body("ShowUninstallList");
    // shown only for an old entry: "no VJster found" is no proof (a --user-data-dir profile is unseen; Codex QA
    // 2026-11-29), so the entry is never removed without being asked, in the window or with /REMOVEVJSTERCHROME.
    expect(choices).toMatch(/if UChromeOwned then\s+begin\s+UChromeBox := TNewCheckBox\.Create\(Form\);/);
    expect(choices.match(/UChromeBox := TNewCheckBox\.Create/g)).toHaveLength(1);
    // outside CI's mutation block (BREAK_CHROMEKEEP_GUARD puts the old silent removal back)
    expect(plan).toMatch(/#ifdef BREAK_CHROMEKEEP_GUARD\n[^\n]*\n\s*if UChromeOwned and not UChromeInChrome then UChromeSelected := True;\n#endif/);
    const unbroken = plan.replace(/#ifdef (BREAK_\w+|LEFT_SILENT_TEST)\n[\s\S]*?#endif\n(#endif\n)?/g, "");
    expect(unbroken).not.toMatch(/UChromeSelected := True/);
    expect(unbroken.match(/UChromeSelected :=/g)).toHaveLength(1);
    // ticked only when setup is sure nothing on this PC can still use VJster; otherwise unticked with the reason
    expect(choices).toContain("UChromeSafe := ChromeRemovalSafe(CompanionGoes, OpenDeckGoes, UChromeWhy);");
    expect(choices).toContain("if UChromeUserSet then UChromeBox.Checked := UChromeSelected else UChromeBox.Checked := UChromeSafe;");
    expect(choices).toContain("ChromeLabel.Caption := CustomMessage('UninstVjsterWhat');");
    expect(choices).toContain("UChromeWhyLabel.Caption := UChromeWhy;");
    const safe = body("ChromeRemovalSafe");
    for (const part of ["AccountCount() <> 1", "RegKeyExists(HKEY_USERS, URecordSid)", "URecordAppData = ''", "StoreState(HKEY_USERS, URecordSid + '\\') <> StoreAbsent",
      "DirExists(Plugins + OwnPluginFolder) or DirExists(Plugins + OldPluginFolder)", "DirExists(Plugins + VjsterPluginFolder)", "DirExists(Od + OldPluginFolder)", "DirExists(Od + VjsterPluginFolder)",
      "if not CompanionGoes then"]) expect(safe, part).toContain(part);
    expect(safe).toContain("Why := CustomMessage('UninstVjsterOthers');");
    expect(safe).toContain("Why := FmtMessage(CustomMessage('UninstVjsterKeepWhy'), [Copy(Names, 3, Length(Names))]);");
    // list clicks follow the rule, unless the person ticked or unticked it themselves
    expect(body("UninstallListClick")).toMatch(/if not UChromeUserSet then\s+begin\s+UChromeSetting := True;\s+UChromeBox\.Checked := UChromeSafe;/);
    const steps = body("CurUninstallStepChanged");
    // removed when asked: said always (VJster can be in a profile setup does not see); kept: said when VJster was found
    expect(steps).toContain("if UChromeRemoved then ChromeNote := CustomMessage('UninstVjsterGone')");
    // "fully closed" (F18): Chrome kept running in the background in the hand test until ⋮ → Exit
    expect(message("en", "UninstVjsterGone")).toBe("Chrome removes VJster from every profile that has it the next time it starts after you close it completely (⋮ at the top right of Chrome).");
    expect(steps).toContain("else if UChromeOwned and not UChromeRemoved and UChromeInChrome then ChromeNote := CustomMessage('UninstVjsterKept')");
    // a kept entry keeps its line in the record, so a reinstall and its uninstaller still know it
    expect(steps).toMatch(/RegDeleteKeyIncludingSubkeys\(HKLM64, OwnerKey\);[\s\S]*?if UChromeOwned and not UChromeRemoved and ChromeEntryIsOurs\(\) then\s+begin\s+RegWriteStringValue\(HKLM64, OwnerKey, 'ChromeEntry', 'yes'\);/);
    // parents only when the old setup created them (recorded) and they are empty
    expect(steps).toContain("if Pos('extensions,', UChromeMade) > 0 then RegDeleteKeyIfEmpty(HKLM32, ChromeExtParent);");
    expect(steps).toContain("if Pos('chrome,', UChromeMade) > 0 then RegDeleteKeyIfEmpty(HKLM32, ChromeExtGrandParent);");
    expect(steps).toContain("if Pos('google,', UChromeMade) > 0 then RegDeleteKeyIfEmpty(HKLM32, ChromeExtTop);");
    expect(steps).not.toMatch(/^\s+RegDeleteKeyIfEmpty\(HKLM32, ChromeExt(GrandParent|Top)\);/m);
    expect(message("en", "UninstVjster")).toBe("Also remove VJster from Chrome");
    // what Chromium does: removing the entry removes the extension, also a store copy the entry took over
    expect(message("en", "UninstVjsterWhat")).toContain("even if you added it from the Chrome Web Store");
  });

  it("without an old entry shows no Chrome box and ends with one plain line on removing VJster in Chrome, with Help", () => {
    const steps = body("CurUninstallStepChanged");
    expect(steps).toMatch(/else if not UChromeOwned and \(UChromeInChrome or ChromePresent\(\)\) then\s+begin\s+ChromeNote := CustomMessage\('UninstVjsterStays'\);/);
    expect(steps).toContain("if ChromeNote <> '' then Final := Final + #13#10#13#10 + ChromeNote;");
    // the closing note gets Help (setup.html#uninstall-vjster) whenever it says something about Chrome
    expect(steps).toContain("if UninstallInteractive() and (Final <> '') and (ChromeNote <> '') and UChromeRemoved then ShowUninstallDone(Final, 'uninstall')");
    expect(steps).toContain("else if UninstallInteractive() and (Final <> '') and (ChromeNote <> '') then ShowUninstallDone(Final, 'uninstall-vjster')");
    // Enter in the scrolling box presses OK
    expect(body("ShowUninstallDone")).toContain("Box.WantReturns := False;");
    const done = body("ShowUninstallDone");
    expect(done).toContain("Help := UninstHelpLink(Form, Anchor);");
    expect(done).toContain("OkButton.ModalResult := mrOk;");
    expect(body("UninstHelpClick")).toContain("Url := HelpUrl('setup', Link);");
    expect(message("en", "UninstVjsterStays")).toBe("If VJster is in Chrome, it stays there. To remove it, right-click its icon in Chrome and choose Remove from Chrome.");
    // Chrome's own menu item in each language, as the help names it ({{ui:removeFromChrome}})
    for (const code of ["en", ...codes]) {
      const help = JSON.parse(read(`docs/help-src/locales/${code}.json`)) as { ui: Record<string, string>; pages: { setup: { topics: Record<string, { title: string; text: string }> } } };
      expect(message(code, "UninstVjsterStays"), code).toContain(help.ui.removeFromChrome!);
      expect(help.pages.setup.topics["uninstall-vjster"]!.text, code).toContain("{{ui:removeFromChrome}}");
    }
  });
});

describe("Suite Setup: the last page is short, nothing important hidden (hand test findings 20, 21)", () => {
  it("keeps at least ScaleY(18) under the list, and the tick boxes and buttons in a fixed area", () => {
    const page = body("ShowFinishedPage");
    expect(page).toContain("Y := Page.Height - ScaleY(10);");
    expect(page).toContain("MemoHeight := Y - ScaleY(18) - Top;");
    // no "Things to tidy up" button or window any more (owner decision 1, design v2 B1); Help is in the bottom bar
    expect(script).not.toMatch(/TidyButton|TidyTexts|TidyIds|SetTidy|TidyIntro|HelpLabel/);
    // one short line per entry, no blank lines between
    expect(body("RenderLines")).toContain("Result := Result + #13#10;");
  });

  it("opens the help page for the page on screen, in setup's language, with the help's language codes (A4)", () => {
    expect(script).toContain("HelpSite = 'https://jbrick2070.github.io/streamdeck-fadester/help/';");
    const lang = body("HelpLangCode");
    for (const [inno, help] of [["ptbr", "pt-BR"], ["zhcn", "zh-CN"], ["zhtw", "zh-TW"]]) expect(lang).toContain(`if Result = '${inno}' then Result := '${help}'`);
    const url = body("HelpUrl");
    expect(url).toContain("Result := HelpSite + HelpLangCode() + '/' + Page + '.html';");
    expect(url).toContain("if Anchor <> '' then Result := Result + '#' + Anchor;");
    expect(body("OpenHelp")).toContain("if HandToDesktop(Url, '', 'page') then Log('HELP: opened ' + Url)");
    expect(body("OpenHelp")).toContain("else ShowAddress(Url);");
    // one link in the wizard's bottom bar on every page, opposite the buttons, kept clear of Back
    const link = body("BuildHelpLink");
    expect(link).toContain("HelpLink.Parent := WizardForm;");
    expect(link).toContain("HelpLink.Left := WizardForm.ClientWidth - (WizardForm.CancelButton.Left + WizardForm.CancelButton.Width);");
    expect(link).toContain("if HelpLink.Left + HelpLink.Width > WizardForm.BackButton.Left - ScaleX(12) then");
    expect(body("InitializeWizard")).toContain("BuildHelpLink();");
    // the page it opens follows the page on screen: choose (with Ready and Preparing), installing, last
    const pages = body("CurPageChanged");
    expect(pages).toMatch(/if \(CurPageID = wpSelectComponents\) or \(CurPageID = wpReady\) or \(CurPageID = wpPreparing\) then\s+begin\s+HelpPage := 'setup';\s+HelpAnchor := 'choose';/);
    expect(pages).toMatch(/else if \(CurPageID = wpInstalling\) or \(\(ProgressPage <> nil\) and \(CurPageID = ProgressPage\.ID\)\) then\s+begin\s+HelpPage := 'setup';\s+HelpAnchor := 'install';/);
    expect(pages).toMatch(/else if CurPageID = wpFinished then\s+begin\s+HelpPage := 'setup';\s+HelpAnchor := 'finish';/);
    // and each leftover sentence's own Help opens its own topic
    expect(body("FinLinkClick")).toContain("OpenHelp(HelpUrl('setup', Link));");
  });
});

describe("Suite Setup: the CI runs and the broken-guard runs", () => {
  it("runs the Chrome entry and the pending-removal scenarios, and catches each new guard switched off", () => {
    const tests = read("installer/tests/Test-Suite.ps1");
    expect(tests).toContain("'chrome-entry' = { Test-ChromeEntry }; 'sd-pending' = { Test-SdPending }");
    expect(tests).toContain("'chrome-quiet' = { Test-ChromeQuietIgnored }; 'settings-quiet' = { Test-SettingsQuiet }");
    expect(tests).toContain("'left-silent' = { Test-LeftSilentRelease }; 'left-all' = { Test-LeftAll }; 'left-guards' = { Test-LeftGuards }");
    expect(tests).toContain("'left-opendeck' = { Test-LeftOpenDeck }; 'left-sd-pending' = { Test-LeftSdPending }");
    for (const check of ["no entry is ever written in a silent run", "an existing entry is not deleted on install",
      "the old entry stays when the vjsterchrome task is off too", "the uninstaller removes the old entry, when asked",
      "an entry setup did not write is kept by the uninstaller", "the entry stays at a quiet uninstall even when no VJster was found",
      "without an old entry the uninstaller offers and removes nothing for Chrome", "without an old entry the closing note says VJster stays in Chrome",
      "a stale record line is cleared", "an entry that is not setup''s is not deleted on install", "the release writes no entry",
      "the Extensions key the old setup created goes with it, being empty", "the last page says Fadester for OBS was not added, with Help",
      "Stream Deck''s folder is never deleted", "nothing is said once Stream Deck has removed it", "with both names there, both are reported",
      "entry kept with /REMOVEVJSTERCHROME", "settings kept in a quiet uninstall", "a quiet uninstall does not offer or choose the settings",
      "a silent run moves nothing", "setup that cannot tell whether Stream Deck runs keeps the folder", "the live Fadester for OBS is never moved",
      "a junction at Plugins keeps the folder", "a person setup cannot tell for sure keeps the folder", "a missing profiles folder keeps the folder (unknown)",
      "a junction at the folder keeps it, its target untouched", "a running StreamDeck.exe keeps the folder", "a file held open: LEFT-MOVE-FAILED, the folder whole, exit 0",
      "a backup that is there already gets \" (2)\", never overwritten", "a second run moves and writes nothing more", "moved.txt has one line per move and one for the layouts backup",
      "Stream Deck''s layouts are never written", "the live io.github plugin is never moved", "both OpenDeck folders are whole under <time>\\OpenDeck",
      "the OpenDeck keys use the current plugin, none the old IDs", "the backup holds the layouts as they were, outside profiles",
      "the plugin-wide settings (OBS host) are carried over", "a running OpenDeck: nothing in OpenDeck changes",
      "a layout that is not JSON: no layout changes and the old copy stays", "an unknown action: that old copy stays, the other is replaced",
      "Stream Deck closed: the stale folder is moved aside", "Stream Deck running: its folder stays", "a silent run never rewrites the OpenDeck layouts", "the pre-0.10 ID stale folder is moved aside the same way",
      "a recovery file of an unfinished save: nothing changes and the old copy stays", "each settings page stays in the relative plugins/... form OpenDeck saves",
      "with Fadester for OBS only in Stream Deck, the OpenDeck folder is untouched", "a profile behind a junction makes the count unknown: kept"]) expect(tests, check).toContain(check);
    // every mutation's expected check is a real check of its test
    const workflow = read(".github/workflows/suite-installer.yml");
    for (const m of workflow.matchAll(/expect: '([^']+)'/g)) expect(tests, m[1]).toContain(m[1].replace(/'/g, "''"));
    expect(workflow).toContain("{ test: sd-pending, guard: PENDING, expect: 'the last page says Fadester for OBS was not added, with Help' }");
    // the leftover and uninstall guards' own mutation builds; the leftover ones are test-only builds
    for (const g of ["LEFT_UNKNOWN", "LEFT_ALLOWLIST", "LEFT_REPARSE", "LEFT_USER", "LEFT_COUNT"]) expect(workflow).toContain(`{ guard: ${g}, defines: 'BREAK_${g}_GUARD,LEFT_SILENT_TEST'`);
    for (const g of ["LEFT_SILENT", "OD_SILENT", "SETTINGS_SILENT", "SETTINGS_RECHECK", "CHROME_SILENT"]) expect(workflow).toContain(`{ guard: ${g}, defines: 'BREAK_${g}_GUARD', test: `);
    for (const g of ["LEFT_UNKNOWN", "LEFT_ALLOWLIST", "LEFT_REPARSE", "LEFT_USER", "LEFT_COUNT", "LEFT_SILENT", "OD_SILENT", "SETTINGS_SILENT", "SETTINGS_RECHECK", "CHROME_SILENT"]) {
      expect(script, g).toContain(`#ifdef BREAK_${g}_GUARD`);
    }
    expect(workflow).toContain("-Define 'LEFT_SILENT_TEST'");
    expect(workflow).toContain("& .\\installer\\tests\\Test-Suite.ps1 -Setup $setup -TestSetup $testSetup");
    expect(workflow).toContain("{ test: chrome-entry, guard: CHROME, expect: 'no entry is ever written in a silent run' }");
    expect(workflow).toContain("{ test: chrome-entry, guard: CHROMEDELETE, expect: 'an existing entry is not deleted on install' }");
    expect(workflow).not.toContain("USERDATADIR");
    for (const g of ["CHROME", "CHROMEDELETE", "CHROMEOWNER", "CHROMEKEEP"]) expect(script, g).toContain(`#ifdef BREAK_${g}_GUARD`);
    expect(workflow).toContain("{ test: chrome-entry, guard: CHROMEOWNER, expect: 'an entry setup did not write is kept by the uninstaller' }");
    // and the README gives admins VJster's ID for Chrome policy (a silent run does nothing with Chrome)
    const readme = read("installer/README.md");
    expect(readme).toContain("daohboebokfmamkblejcpbblfnaijgnb");
    expect(readme).toContain("ExtensionInstallForcelist");
  });
});

describe("Suite Setup: agy round 1 on step 4", () => {
  it("lays the last page out from the bottom up, so the bottom row always fits, and shortens Inno Setup's sentence", () => {
    const page = body("ShowFinishedPage");
    expect(page).toContain("Caption := SetupMessage(msgFinishedLabelNoIcons);");
    // never overlap: a one-line short note, then none, then the gaps shrink; a box with no room is hidden
    expect(page).toContain("for Pass := 1 to 4 do");
    expect(page).toMatch(/if Pass >= 2 then\s+begin\s+if Restart then NoteText := FmtMessage\(CustomMessage\('VjsterShortRestart'\)/);
    expect(page).toContain("if Pass = 3 then NoteShown := False;");
    expect(page).toContain("if Pass = 4 then Gap := ScaleY(4) else Gap := ScaleY(8);");
    expect(message("en", "VjsterShortNote")).toBe("Clicking %1 opens its Chrome Web Store page.");
    expect(page).toMatch(/if MemoHeight >= ScaleY\(24\) then\s+SummaryMemo\.SetBounds\(Left, Top, Width, MemoHeight\)\s+else\s+begin\s+\{[^}]*\}\s+SummaryMemo\.Visible := False;/);
    // with Windows restarting, the note says what Finish really does
    expect(page).toContain("NoteText := FmtMessage(CustomMessage('VjsterRestartNote'), [ButtonName(SetupMessage(msgNoRadio)), Finish]);");
    // bottom up: the VJster box, then the leftover sentences (each wrapped, never dropped), then the Companion box
    expect(page.indexOf("VjsterBox.SetBounds(")).toBeLessThan(page.indexOf("FinLinks[I].SetBounds("));
    expect(page.indexOf("FinLinks[I].SetBounds(")).toBeLessThan(page.indexOf("CompanionBox.SetBounds("));
    expect(page).not.toContain("RunList");
    // no pass ever hides a sentence or its Help link (Codex review of design v2, 10)
    expect(page).not.toMatch(/FinLinks\[[^\]]+\]\.Visible := False/);
    expect(page).toContain("H := LinkHeight(FinLinks[I]);");
    expect(body("LinkHeight")).toContain("SendMessage(Link.Handle, LinkIdealHeight, Link.Width, 0)");
    expect(page).toContain("FinLinks[I].Caption := FinTexts[I] + ' <a id=\"' + FinTopics[I] + '\">' + CustomMessage('HelpLink') + '</a>';");
  });

  // Hand test 2026-11-30, F5 and F6: no leftover lines and no OpenDeck box under the list any more; the list grows by
  // one row for the OpenDeck line and the explanation box takes the rest of the page.
  it("lays out only the list and the explanation box under it, one row more for the OpenDeck line", () => {
    expect(script).not.toMatch(/LayoutLeftovers|LeftList|OpenDeckBox|ChooseMemoTop|ChooseOpenDeckTop/);
    const page = body("BuildChoosePage");
    expect(page).toContain("List.Height := ScaleY(112);");
    expect(page).toContain("if OpenDeckLineThere then List.Height := List.Height + ScaleY(20);");
    expect(page).toContain("Y := List.Top + List.Height + ScaleY(6);");
    expect(page).toContain("if PageBottom - Y > ScaleY(48) then DetailMemo.Height := PageBottom - Y else DetailMemo.Height := ScaleY(48);");
  });

  it("offers VJster for the Store edition and an OpenDeck copy that is there, and in Edge says Edge", () => {
    const wanted = body("VjsterHandOffWanted");
    expect(wanted).toContain("StoreEditionInstalled()");
    expect(wanted).toContain("FileExists(OwnOpenDeckFolder() + '\\manifest.json')");
    const page = body("ShowFinishedPage");
    expect(page).toContain("EdgeOnly := not ChromePresent() and EdgePresent();");
    expect(page).toContain("if EdgeOnly then VjsterBox.Caption := CustomMessage('VjsterTickEdge')");
    expect(page).toContain("VjsterBox.Visible := VjsterHandOffWanted() and not VjsterInEdge()");
    expect(body("VjsterInEdge")).toContain("'\\Microsoft\\Edge\\User Data', 'Edge'");
    expect(message("en", "VjsterTickEdge")).toBe("Add VJster to Edge");
  });

  it("says something when nothing needed doing, and names the old extension's steps without 'this page'", () => {
    expect(body("BuildSummary")).toMatch(/if EverythingUpToDate\(\) then SetOutcome\('NOTHING', CustomMessage\('DoneNothing'\)\)\s+else SetOutcome\('NOTHING', CustomMessage\('DoneNoneInstalled'\)\);/);
    expect(message("en", "DoneNothing")).toBe("Everything was already up to date.");
    expect(message("en", "DoneNoneInstalled")).toBe("Nothing was installed.");
    const upToDate = body("EverythingUpToDate");
    for (const s of ["StoreEditionInstalled()", "StreamDeckAppPresent()", "OpenDeckProgramPresent()", "CompareVersions(Have, ProductVersion(P)) < 0"]) expect(upToDate).toContain(s);
    // the old unpacked extension: one sentence with its own Help (the steps are on the help page now)
    expect(body("BuildSummary")).toContain("SetFinish('FIN-OLD-EXT', CustomMessage('FinOldExt'), 'old-extension');");
    for (const code of ["en", ...codes]) expect(message(code, "FinOldExt"), code).toContain("VJster");
  });

  it("looks at the signed-in person's App Paths before HKCU", () => {
    const exe = body("ChromeExePath");
    expect(exe.indexOf("HKEY_USERS, SignedInSid")).toBeLessThan(exe.indexOf("HKCU, ChromeAppPath"));
    // a per-user Chrome only of the desktop's owner found for sure (as the Companion's setup), never a guess
    expect(exe).toContain("if not FileExists(Result) and (SignedInOwnerLocalAppData <> '') then Result := SignedInOwnerLocalAppData + '\\Google\\Chrome\\Application\\chrome.exe';");
    expect(exe).toContain("else if SignedInByDesktop and (SignedInSid <> '') and RegQueryStringValue(HKEY_USERS, SignedInSid");
    expect(exe).toContain("else if SignedInIsMe and RegQueryStringValue(HKCU, ChromeAppPath");
    // the owner's own Local AppData, never the administrator's in its place (as FadesterCompanion.iss)
    const person = body("FindSignedInUser");
    expect(person).toContain("SignedInIsMe := CompareText(SignedInSid, ProcessOwnerSid(GetCurrentProcessId())) = 0;");
    expect(person).toContain("else if SignedInIsMe then SignedInOwnerLocalAppData := ExpandConstant('{localappdata}');");
    expect(body("VjsterInChrome")).toContain("Result := VjsterInChromeAt(SignedInOwnerLocalAppData);");
    expect(body("VjsterInEdge")).toContain("Result := (SignedInOwnerLocalAppData <> '') and VjsterInUserData(SignedInOwnerLocalAppData");
  });

  it("titles setup's own message boxes too", () => {
    const messages = read("installer/lang/suite-messages.isl");
    expect(messages).toContain("en.SetupAppTitle=Fadester Suite Setup\n");
    expect(messages).toContain("de.SetupAppTitle=Fadester Suite Setup\n");
    expect(messages).toContain("zhtw.SetupAppTitle=Fadester Suite 安裝\n");
  });
});

describe("Suite Setup: agy round 2 on step 4", () => {
  it("never says Stream Deck app found on a clean PC, where everything starts ticked", () => {
    const rows = body("DecideRows");
    expect(rows.indexOf("DeckFound := HasDeck;")).toBeGreaterThan(0);
    expect(rows.indexOf("DeckFound := HasDeck;")).toBeLessThan(rows.indexOf("HasDeck := True;"));
    expect(rows).toMatch(/if DeckFound then RowCaptions\[RowSd\] := FmtMessage\(CustomMessage\('RowDeck'\)[^\n]*\n\s+else RowCaptions\[RowSd\] := FmtMessage\(CustomMessage\('RowNew'\)/);
  });

  it("gives the line over the list its full height and puts the list under it", () => {
    const page = body("BuildChoosePage");
    const caption = page.indexOf("WizardForm.SelectComponentsLabel.Caption := FmtMessage(CustomMessage('ChooseLabel'), [Wanted]);");
    const adjust = page.indexOf("WizardForm.SelectComponentsLabel.AdjustHeight;");
    const top = page.indexOf("List.Top := WizardForm.SelectComponentsLabel.Top + WizardForm.SelectComponentsLabel.Height + ScaleY(8);");
    expect(caption).toBeGreaterThan(0);
    expect(adjust).toBeGreaterThan(caption);
    expect(top).toBeGreaterThan(adjust);
    expect(page).not.toContain("List.Top := WizardForm.TypesCombo.Top;");
    // the explanation box is placed after the list has moved
    expect(page.indexOf("DetailMemo.Top := Y;")).toBeGreaterThan(top);
  });
});

describe("Suite Setup: Sonnet round 6 on step 4", () => {
  it("quotes the labels it names in the English restart notes", () => {
    expect(message("en", "VjsterRestartNote")).toContain('choose "%1" above and click "%2"');
    expect(message("en", "VjsterRestartEdge")).toContain('choose "%1" above and click "%2"');
  });

  it("with only Edge and Windows restarting now, leaves the tick off until the answer is No", () => {
    const answer = body("RestartAnswerClick");
    // Finish opens no browser while Windows restarts now, and nothing is written for Chrome then either (OD-A)
    expect(answer).toContain("if (VjsterBox = nil) or not VjsterBox.Visible then Exit;");
    expect(script).not.toContain("VjsterEdgeOnly");
    expect(answer).toMatch(/if WizardForm\.YesRadio\.Checked then\s+begin\s+VjsterBox\.Enabled := False;\s+VjsterBox\.Checked := False;/);
    expect(answer).toMatch(/else\s+begin\s+VjsterBox\.Enabled := True;\s+VjsterBox\.Checked := VjsterWanted;/);
    const page = body("ShowFinishedPage");
    expect(page).toContain("WizardForm.YesRadio.OnClick := @RestartAnswerClick;");
    expect(page).toContain("WizardForm.NoRadio.OnClick := @RestartAnswerClick;");
    expect(body("VjsterBoxClick")).toContain("if VjsterBox.Enabled then VjsterWanted := VjsterBox.Checked;");
  });

  it("has every Inno Setup message the script uses, and the restart page's, in both Chinese page files", () => {
    // Inno Setup ships no Chinese file: zh-CN-pages.isl and zh-TW-pages.isl stand in for it (the other eleven languages
    // use Inno Setup's own files, which have every message).
    const used = [...new Set([...script.matchAll(/\bmsg([A-Z][A-Za-z]+)/g)].map((m) => m[1]))];
    expect(used).toEqual(expect.arrayContaining(["ButtonFinish", "ButtonInstall", "NoRadio", "FinishedLabelNoIcons"]));
    for (const code of ["zh-CN", "zh-TW"]) {
      const pages = read(`installer/lang/${code}-pages.isl`);
      for (const key of [...used, "YesRadio", "FinishedRestartLabel", "FinishedRestartMessage", "FinishedHeadingLabel"]) {
        expect(pages, `${code}: ${key}`).toMatch(new RegExp(`^${key}=.*[\\u4e00-\\u9fff]`, "m"));
      }
    }
  });

  it("names Japanese's and Chinese's restart answer without its access key", () => {
    // the same steps as ButtonName: drop "(&X)", then any "&"
    const buttonName = (s: string) => {
      const p = s.indexOf("(&");
      if (p >= 0 && s[p + 3] === ")") s = s.slice(0, p) + s.slice(p + 4);
      return s.replace(/&/g, "").trim();
    };
    expect(buttonName("後で手動で再起動(&N)")).toBe("後で手動で再起動");
    expect(buttonName("&No, I will restart the computer later")).toBe("No, I will restart the computer later");
    expect(buttonName("否，我稍后手动重新启动电脑(&N)")).toBe("否，我稍后手动重新启动电脑");
    const pascal = body("ButtonName");
    expect(pascal).toContain("if (P > 0) and (P + 3 <= Length(S)) and (S[P + 3] = ')') then Delete(S, P, 4);");
    // Inno Setup ships no Chinese file: the two Chinese page files carry the restart answers
    for (const code of ["zh-CN", "zh-TW"]) {
      const pages = read(`installer/lang/${code}-pages.isl`);
      expect(pages, code).toMatch(/^YesRadio=.*\(&Y\)$/m);
      expect(pages, code).toMatch(/^NoRadio=.*\(&N\)$/m);
    }
  });
});

describe("Suite Setup: a scripted run never opens a browser or waits on one (CI hang, 2026-11-29)", () => {
  it("opens the store page only from a person's Finish, never in a silent run, and never waits on the browser", () => {
    // Inno Setup steps through the pages in a silent run too: the last page was built and Finish's code ran, Chrome
    // opened as a child of setup, and Start-Process -Wait in the tests waited on it until the job timed out.
    expect(body("FinishVjster")).toMatch(/begin\s+\{[^}]*\}\s+if WizardSilent\(\) then\s+begin\s+Log\('VJSTER-STORE: a silent run opens no browser\.'\);\s+Exit;/);
    expect(body("OpenVjsterStore")).toMatch(/begin\s+Result := False;\s+\{[^}]*\}\s+if WizardSilent\(\) then Exit;/);
    expect(body("ShowFinishedPage")).toMatch(/begin\s+\{[^}]*\}\s+if WizardSilent\(\) then Exit;\s+Page := WizardForm\.FinishedPage;/);
    // every hand-off goes through HandToDesktop, which never waits on what it starts
    expect(script).not.toMatch(/\w+AsOriginalUser\(/);
    expect(read("installer/hand-to-desktop.iss")).toContain("Exec(ExpandConstant('{win}\\explorer.exe'), '\"' + What + '\"', '', SW_SHOWNORMAL, ewNoWait, Code)");
  });

  it("shows no message box a scripted run could wait on", () => {
    // setup's boxes are suppressible; the uninstaller's two plain boxes are only for a person at the screen
    const plain = [...script.matchAll(/^.*\bMsgBox\(.*$/gm)].map((m) => m[0]).filter((line) => !/SuppressibleMsgBox|function MsgBox/.test(line));
    expect(plain.length).toBe(2);
    for (const line of plain) expect(line).toMatch(/UninstallInteractive\(\)/);
  });

  it("runs every setup and uninstaller in the tests with a time limit, waiting on that process only, and fails on a browser", () => {
    const tests = read("installer/tests/Test-Suite.ps1");
    expect(tests).not.toContain("-Wait -PassThru");
    const bounded = tests.slice(tests.indexOf("function Start-Bounded("), tests.indexOf("function Run-Setup("));
    expect(bounded).toContain("$finished = $p.WaitForExit($pollMs)");
    expect(bounded).toContain("$deadline = (Get-Date).AddMinutes($minutes)");
    expect(bounded).toContain("try { & taskkill.exe /T /F /PID $p.Id 2>&1 | Out-Null } catch { }");
    expect(bounded).toContain("Get-Content -LiteralPath $log -Tail 25");
    // only a browser this run started, or one opened on VJster's store page, is blamed and ended; never the runner's own
    expect(bounded).toContain("((Find-ProcRecord $browsers $_.Id $_.Start) -or ($_.CommandLine -match 'chromewebstore\\.google\\.com|daohboebokfmamkblejcpbblfnaijgnb'))");
    expect(bounded).toContain("-not (Find-ProcRecord $browsersBefore $_.Id $_.Start) -and");
    expect(bounded).not.toMatch(/Get-Process -Name chrome, msedge[^\n]*\|\s*Stop-Process/);
    expect(bounded).toContain("a scripted run started no browser");
    // no process is known by its ID alone: ID and start time, so a reused ID is never blamed
    expect(bounded).not.toMatch(/\$mine\.ContainsKey|-notcontains \[int\]\$_\.ProcessId|\$oursIds/);
    // the first check is the log: a run that got to the end says it opened no browser, and never that it opened one
    const run = tests.slice(tests.indexOf("function Run-Setup("), tests.indexOf("function Uninstall-Key("));
    expect(run).toContain("$p = Start-Bounded $exe $argv $name $log $minutes");
    expect(run).toContain("if ($text -cnotmatch 'VJSTER-STORE: a silent run opens no browser\\.')");
    expect(run).toContain("if ($text -cmatch 'VJSTER-STORE: opened')");
    expect(run).toContain("$minutes = if ($full) { 10 } else { 5 }");
  });

  it("follows the run's own process tree by ID and start time, with a bounded poll and no event subscriptions", () => {
    const tests = read("installer/tests/Test-Suite.ps1");
    const helpers = tests.slice(tests.indexOf("$script:sameStart = "), tests.indexOf("function Start-Bounded("));
    const bounded = tests.slice(tests.indexOf("function Start-Bounded("), tests.indexOf("function Run-Setup("));
    // no WMI/CIM event machinery: polling only, the setup's log is the first check
    expect(tests).not.toMatch(/Register-CimIndicationEvent|Win32_ProcessStartTrace|Get-Event/);
    // a record is an ID plus a start time, and a match needs both
    expect(helpers).toContain("[pscustomobject]@{ Id = $id; Parent = $parent; Name = $procName; Start = $start }");
    expect(helpers).toContain("if ($r.Id -eq $id -and [Math]::Abs($r.Start - $start) -le $script:sameStart) { return $r }");
    // a child's parent is the process with that ID that started last before it; when the ID belongs to a newer
    // process now, the run's old record is not followed
    const tree = helpers.slice(helpers.indexOf("function Update-RunTree("));
    expect(tree).toContain("foreach ($r in $active) { if ($r.Id -eq $q.Parent -and $r.Start -le $q.Start) { $parent = $r } }");
    expect(tree).toContain("if ($current -and $current.Start -gt $parent.Start + $script:sameStart -and $current.Start -le $q.Start) { continue }");
    // only the live tree is kept (exited ones dropped after being recorded); browsers in it are remembered
    expect(tree).toContain("if ($q.Name -match '^(chrome|msedge)\\.exe$') { $null = $browsers.Add($q) }");
    expect(tree).toContain("foreach ($r in @($active)) { if (-not (Find-ProcRecord $snapshot $r.Id $r.Start)) { $active.Remove($r) } }");
    // a snapshot that cannot be read says so instead of looking like no processes
    expect(helpers).toContain("Get-CimInstance Win32_Process -Property $props -ErrorAction Stop");
    expect(helpers).toContain("$script:snapshotError = $_.Exception.Message");
    // 250 ms after a snapshot ends, documented as what it is
    expect(bounded).toContain("$pollMs = 250");
    expect(bounded).toMatch(/Update-RunTree \$active \$browsers \(Get-ProcSnapshot\)\n\s*\$finished = \$p\.WaitForExit\(\$pollMs\)/);
    expect(tests).toContain("Win32_Process snapshots, 250 ms after the previous snapshot ENDED");
    expect(tests).toContain("up to 1 s on a slow box");
    // the root is known by its start time; on a hang, orphaned descendants still holding their start time are ended too
    expect(bounded).toContain("$null = $active.Add((New-ProcRecord ([int]$p.Id) 0 ([IO.Path]::GetFileName($exe)) $rootStart))");
    expect(bounded).toContain("if ($r.Id -ne $p.Id -and $now -and (Find-ProcRecord $now $r.Id $r.Start)) { Stop-Process -Id $r.Id -Force -ErrorAction SilentlyContinue }");
    // the final list must be readable, or the browser check fails as unknown
    expect(bounded).toContain("$final = Get-ProcSnapshot -CommandLine");
    expect(bounded).toContain("a scripted run started no browser (unknown: the process list could not be read: $script:snapshotError$also)");
    // a list that cannot be read before the run is said, and a browser that started before the run is still not blamed
    expect(bounded).toContain("if ($null -eq $before) {");
    expect(bounded).toContain("Write-Warning \"${name}: the process list could not be read before the run ($beforeError)");
    expect(bounded).toContain("$_.Start -ge $since -and -not (Find-ProcRecord $browsersBefore $_.Id $_.Start)");
    // "since the run" is measured on the creation-time clock too: the earlier of the launch moment and the root's own
    // creation time, less 50 ms (Get-RunFloor; run on made-up times in the tree test)
    expect(bounded).toContain("$since = Get-RunFloor $launched $rootStart");
    expect(bounded).toContain("if ($cim -and $cim.CreationDate) { $rootStart = ConvertTo-UtcTicks $cim.CreationDate }");
    expect(tests).toContain("$script:launchSlack = [long]500000");
    // a browser of the run that is gone already is a failure, by ID and start time, never one that ran before
    expect(bounded).toContain("$gone = @($browsers | Where-Object { -not (Find-ProcRecord $final $_.Id $_.Start) -and -not (Find-ProcRecord $browsersBefore $_.Id $_.Start) })");
  });

  it("checks the log of the quoted /TYPE=full run as it does every silent run", () => {
    const tests = read("installer/tests/Test-Suite.ps1");
    expect(tests).toContain("function Run-Setup([string]$exe, [string[]]$extra, [string]$name, [int]$minutes = 0, [string[]]$Leading = @()) {");
    expect(tests).toContain("$argv = @($Leading) + @('/VERYSILENT', '/SUPPRESSMSGBOXES', '/NORESTART', '/SP-', \"/LOG=`\"$log`\"\") + $extra");
    expect(tests).toContain("$r = Run-Setup $Setup @() 'quoted-type-full' -Leading @('\"/TYPE=full\"')");
    // every Suite Setup run goes through Run-Setup; Start-Bounded alone is for uninstallers and the other setups
    expect(tests).not.toMatch(/Start-Bounded \$Setup\b/);
  });

  it.skipIf(process.platform !== "win32")("Test-Suite.ps1 parses", () => {
    const file = join(root, "installer", "tests", "Test-Suite.ps1").replace(/'/g, "''");
    const parse = spawnSync("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command",
      `$e = $null; $null = [System.Management.Automation.Language.Parser]::ParseFile('${file}', [ref]$null, [ref]$e); $e | ForEach-Object { $_.ToString() }; exit $e.Count`], { encoding: "utf8" });
    expect(parse.status, `${parse.stdout}\n${parse.stderr}`).toBe(0);
  });

  // The tree logic itself, run: Update-RunTree, Find-ProcRecord and New-ProcRecord are taken out of Test-Suite.ps1
  // (nothing else of it runs, nothing is installed or started) and fed made-up process lists. Times are UTC ticks;
  // one "second" here is 10,000,000.
  it.skipIf(process.platform !== "win32")("Update-RunTree follows the run's tree on made-up process lists", () => {
    const file = join(root, "installer", "tests", "Test-Suite.ps1").replace(/'/g, "''");
    const script = `
$ErrorActionPreference = 'Stop'
$e = $null
$ast = [System.Management.Automation.Language.Parser]::ParseFile('${file}', [ref]$null, [ref]$e)
foreach ($f in $ast.FindAll({ param($n) $n -is [System.Management.Automation.Language.FunctionDefinitionAst] }, $false)) {
  if ($f.Name -in 'New-ProcRecord', 'Find-ProcRecord', 'Update-RunTree', 'Get-RunFloor') { . ([scriptblock]::Create($f.Extent.Text)) }
}
# the script's own $script:sameStart and $script:launchSlack, as it sets them
foreach ($a in $ast.EndBlock.Statements) {
  if ($a -is [System.Management.Automation.Language.AssignmentStatementAst] -and $a.Left.Extent.Text -in '$script:sameStart', '$script:launchSlack') {
    . ([scriptblock]::Create($a.Extent.Text))
  }
}
$s = [long]10000000
function P([int]$id, [int]$parent, [string]$n, [long]$at) { New-ProcRecord $id $parent $n ($at * $s) }
function Ids($list) { @($list | ForEach-Object { $_.Id } | Sort-Object) -join ',' }
$out = [ordered]@{}

# a normal tree: setup (100) starts its .tmp (200), which starts a browser (300); others are not the run's
$active = New-Object System.Collections.ArrayList; $browsers = New-Object System.Collections.ArrayList
$null = $active.Add((P 100 0 'setup.exe' 10))
Update-RunTree $active $browsers @((P 100 1 'setup.exe' 10), (P 200 100 'setup.tmp' 11), (P 300 200 'chrome.exe' 12), (P 400 1 'chrome.exe' 13), (P 500 1 'other.exe' 14))
$out.normal = "$(Ids $active)|$(Ids $browsers)"

# the list names a grandchild before its parent, and that before its own parent: 400, then 300, then 200; it takes
# more than one pass over the list to find them all
$active = New-Object System.Collections.ArrayList; $browsers = New-Object System.Collections.ArrayList
$null = $active.Add((P 100 0 'setup.exe' 10))
Update-RunTree $active $browsers @((P 400 300 'msedge.exe' 13), (P 300 200 'cmd.exe' 12), (P 200 100 'setup.tmp' 11), (P 100 1 'setup.exe' 10))
$out.childFirst = "$(Ids $active)|$(Ids $browsers)"

# a reused ID: a browser whose parent ID is the setup's but that started BEFORE the setup did is not the run's
$active = New-Object System.Collections.ArrayList; $browsers = New-Object System.Collections.ArrayList
$null = $active.Add((P 100 0 'setup.exe' 10))
Update-RunTree $active $browsers @((P 100 1 'setup.exe' 10), (P 600 100 'chrome.exe' 5))
$out.olderChild = "$(Ids $active)|$(Ids $browsers)"

# a reused ID: the run's 200 exited and its ID went to another program (started at 20), which starts a browser
$active = New-Object System.Collections.ArrayList; $browsers = New-Object System.Collections.ArrayList
$null = $active.Add((P 100 0 'setup.exe' 10)); $null = $active.Add((P 200 100 'setup.tmp' 11))
Update-RunTree $active $browsers @((P 100 1 'setup.exe' 10), (P 200 1 'explorer.exe' 20), (P 700 200 'msedge.exe' 21))
$out.reusedParent = "$(Ids $active)|$(Ids $browsers)"

# an orphan: 200 starts 300 and exits before the next look; 300 is still the run's, 200 is dropped
$active = New-Object System.Collections.ArrayList; $browsers = New-Object System.Collections.ArrayList
$null = $active.Add((P 100 0 'setup.exe' 10))
Update-RunTree $active $browsers @((P 100 1 'setup.exe' 10), (P 200 100 'setup.tmp' 11))
Update-RunTree $active $browsers @((P 100 1 'setup.exe' 10), (P 300 200 'chrome.exe' 12))
$out.orphan = "$(Ids $active)|$(Ids $browsers)"

# an exited child: the browser 300 is gone from the next list; it leaves the live tree but is remembered
Update-RunTree $active $browsers @((P 100 1 'setup.exe' 10))
$out.exited = "$(Ids $active)|$(Ids $browsers)"

# a list that could not be read changes nothing
Update-RunTree $active $browsers $null
$out.unreadable = "$(Ids $active)|$(Ids $browsers)"

# Find-ProcRecord needs the ID and the start time
$out.find = "$([bool](Find-ProcRecord @((P 300 1 'x' 12)) 300 (12 * $s)))/$([bool](Find-ProcRecord @((P 300 1 'x' 12)) 300 (13 * $s)))"

# the clocks: the run is launched at a precise 10 s (UtcNow); Windows stamps the setup's creation from its coarse
# clock, 3 ms earlier, and a browser the setup starts at once carries the same coarse stamp. It is the run's (in the
# tree, and since the run); a browser created 1 s before the launch is not since the run.
$ms = [long]10000
$launched = 10 * $s
$root = $launched - 3 * $ms
$active = New-Object System.Collections.ArrayList; $browsers = New-Object System.Collections.ArrayList
$null = $active.Add((New-ProcRecord 100 0 'setup.exe' $root))
Update-RunTree $active $browsers @((New-ProcRecord 100 1 'setup.exe' $root), (New-ProcRecord 300 100 'chrome.exe' $root))
$since = Get-RunFloor $launched $root
$out.sameTick = "$(Ids $browsers)|$($root -ge $since)|$(($launched - 1000 * $ms) -ge $since)"
# when the setup's own creation time could not be read (the precise launch time stands in), a child stamped 10 ms
# before the launch is still since the run
$since = Get-RunFloor $launched $launched
$out.fallback = "$(($launched - 10 * $ms) -ge $since)|$(($launched - 1000 * $ms) -ge $since)"
$out | ConvertTo-Json -Compress
`;
    const run = spawnSync("powershell.exe", ["-NoProfile", "-NonInteractive", "-EncodedCommand", Buffer.from(script, "utf16le").toString("base64")], { encoding: "utf8", timeout: 60_000 });
    expect(run.status, `${run.stdout}\n${run.stderr}`).toBe(0);
    expect(JSON.parse(run.stdout.trim().split(/\r?\n/).pop()!)).toEqual({
      normal: "100,200,300|300",
      childFirst: "100,200,300,400|400",
      olderChild: "100|",
      reusedParent: "100|",
      orphan: "100,300|300",
      exited: "100|300",
      unreadable: "100|300",
      find: "True/False",
      sameTick: "300|True|False",
      fallback: "True|False"
    });
  });
});

describe("Suite Setup: titles", () => {
  it("says Fadester Suite Setup once in the window title, and Remove Fadester Suite on the uninstaller's boxes, in all 13", () => {
    expect(script).toMatch(/^\[Messages\]\n(;.*\n)*#include "lang\\suite-messages\.isl"$/m);
    const raw = readFileSync(join(root, "installer/lang/suite-messages.isl"));
    expect([raw[0], raw[1], raw[2]]).toEqual([0xef, 0xbb, 0xbf]);
    const messages = read("installer/lang/suite-messages.isl");
    const inno: Record<string, string> = { en: "en", de: "de", es: "es", fr: "fr", it: "it", ja: "ja", ko: "ko", nl: "nl", "pt-BR": "ptbr", ru: "ru", tr: "tr", "zh-CN": "zhcn", "zh-TW": "zhtw" };
    for (const [code, prefix] of Object.entries(inno)) {
      const title = new RegExp(`^${prefix}\\.SetupWindowTitle=(.*)$`, "m").exec(messages)?.[1];
      expect(title, code).toContain("Fadester Suite");
      expect(title, code).toContain("{#SuiteVersion}");
      expect(title, code).not.toMatch(/%1|Setup.*Setup/);
      for (const key of ["UninstallAppTitle", "UninstallAppFullTitle"]) {
        expect(new RegExp(`^${prefix}\\.${key}=(.*)$`, "m").exec(messages)?.[1], `${code} ${key}`).toBe(message(code, "UninstTitle"));
      }
    }
    expect(messages).toContain("en.SetupWindowTitle=Fadester Suite Setup {#SuiteVersion}");
  });
});
