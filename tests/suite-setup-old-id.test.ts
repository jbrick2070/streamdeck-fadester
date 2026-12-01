// SPDX-License-Identifier: GPL-2.0-or-later
// Fadester Suite Setup and Fadester for OBS under its pre-0.10 ID. Up to 0.9.x the plugin's ID was OLD_ID, and
// Stream Deck holds the two IDs as two plugins. Setup must not add a second copy beside the older one, and must say
// so when both are there already. The guard is Stream Deck's alone: OpenDeck keeps its own tick box. The wizard
// cannot run here (it installs into Program Files), so these checks read the script; the real run is
// installer/tests/Test-Suite.ps1 ("old-id-plugin"), with a broken-guard variant in the workflow.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { SUITE_PLUGIN_ID } from "../src/suite/actions.js";

/** Fadester for OBS's ID up to 0.9.x. */
const OLD_ID = "com.jbrick2070.fadester-for-obs";

// CI's Windows runner checks files out with CRLF.
const read = (...path: string[]): string => readFileSync(join(__dirname, "..", ...path), "utf8").replace(/\r\n/g, "\n");
const script = read("installer", "FadesterSuite.iss");
/** The body of one Pascal function or procedure of the script. */
function body(name: string): string {
  // the body, not a forward declaration
  const start = script.search(new RegExp(`^(function|procedure) ${name}\\((?![^\\n]*forward;)`, "m"));
  expect(start, name).toBeGreaterThan(0);
  const end = script.indexOf("\nend;\n", start);
  return script.slice(start, end);
}

/**
 * Stream Deck's own words for Preferences and its Plugins tab, as Stream Deck 7.6.1 has them in its translation
 * files. Stream Deck has no Italian, Dutch, Brazilian Portuguese, Russian or Turkish: it shows English there.
 */
const STREAM_DECK_LABELS: Record<string, readonly string[]> = {
  de: ["Einstellungen", "Plugins"],
  es: ["Preferencias", "Plugins"],
  fr: ["Préférences", "Plug-ins"],
  ja: ["環境設定", "プラグイン"],
  ko: ["환경설정", "플러그인"],
  "zh-CN": ["偏好设置", "插件"],
  "zh-TW": ["偏好設定", "外掛程式"],
  it: ["Preferences", "Plugins"],
  nl: ["Preferences", "Plugins"],
  "pt-BR": ["Preferences", "Plugins"],
  ru: ["Preferences", "Plugins"],
  tr: ["Preferences", "Plugins"]
};

describe("Suite Setup and Fadester for OBS under its pre-0.10 ID", () => {
  it("looks for the older plugin's folder where Stream Deck keeps plugins, under the pre-0.10 ID", () => {
    expect(script).toContain(`OldPluginFolder = '${OLD_ID}.sdPlugin';`);
    expect(script).toContain(`OwnPluginFolder = '${SUITE_PLUGIN_ID}.sdPlugin';`);
    expect(body("StreamDeckPluginsFolder")).toContain("Result := UserAppData() + '\\Elgato\\StreamDeck\\Plugins';");
    const present = body("OldIdPluginPresent");
    // the folder is what counts, when something is in it: the manifest is not relied on, and an empty folder is
    // not a plugin
    expect(present).toContain("FolderHasEntries(StreamDeckPluginsFolder() + '\\' + OldPluginFolder)");
    expect(body("FolderHasEntries")).toContain("if (Found.Name <> '.') and (Found.Name <> '..') then Result := True;");
    // the broken-guard variant switches exactly this off
    expect(present).toMatch(/#ifdef BREAK_OLDID_GUARD\n\s*Result := False;\n#endif/);
    // the version is shown in brackets when it can be read, and left out when it cannot
    const brackets = body("OldIdPluginInBrackets");
    expect(brackets).toContain("OldPluginFolder + '\\manifest.json', 'Version')");
    expect(brackets).toContain("if Result <> '' then Result := ' (' + Result + ')';");
  });

  it("says where to remove the older copy: the gear icon, Preferences, the Plugins tab, the minus button", () => {
    for (const key of ["NoteOldIdSd", "NoteBothSd", "UninstDoneNote"]) {
      const english = new RegExp(`^en\\.${key}=(.*)$`, "m").exec(script)![1];
      expect(english, key).toContain("click the gear icon (top right of the window) to open Preferences, choose the Plugins tab");
      expect(english, key).toContain("click the minus button (−) at the bottom left of the list");
      // the dead end the hand test walked into: no right-click, no Uninstall item
      expect(english, key).not.toMatch(/right-click|Uninstall|Preferences > Plugins/);
    }
    for (const key of ["NoteOldIdSd", "NoteBothSd"]) {
      const english = new RegExp(`^en\\.${key}=(.*)$`, "m").exec(script)![1];
      // the bracket is part of %1: no space before it and no brackets around it in the sentence
      expect(english, key).toMatch(/\S%1/);
      expect(english, key).not.toContain("(%1)");
      // the version is the plugin's: never right after "Stream Deck", where it reads as Stream Deck's own
      expect(english, key).not.toContain("Stream Deck%1");
      expect(english, key).toContain("Keys and dials placed from it then show a question mark");
    }
  });

  it("puts the version after the plugin or its copy in every language, and uses Stream Deck's own labels", () => {
    for (const [code, labels] of Object.entries(STREAM_DECK_LABELS)) {
      const name = `${code}.isl`;
      const text = read("installer", "lang", name);
      for (const key of ["NoteOldIdSd", "NoteBothSd", "UninstDoneNote"]) {
        const line = new RegExp(`^${key}=(.*)$`, "m").exec(text)?.[1] ?? "";
        for (const label of labels) expect(line, `${name} ${key}: ${label}`).toContain(label);
        // the minus button, drawn as Stream Deck draws it
        expect(line, `${name} ${key}`).toMatch(/[(（]−[)）]/);
        // the old way out is gone: no "Uninstall" item, no "Preferences > Plugins" path
        expect(line, `${name} ${key}`).not.toMatch(/Uninstall|> Plugins|> Plug-ins/);
      }
      for (const key of ["NoteOldIdSd", "NoteBothSd"]) {
        const line = new RegExp(`^${key}=(.*)$`, "m").exec(text)?.[1] ?? "";
        expect(line, `${name} ${key}`).toMatch(/\S%1/);
        expect(line, `${name} ${key}`).not.toContain("(%1)");
        expect(line, `${name} ${key}`).not.toContain("Stream Deck%1");
        expect(line, `${name} ${key}`).toContain("0.10");
      }
      // which version this setup carries
      expect(text, name).toMatch(/^NoteOldIdSd=.*%2/m);
      // the old key is gone everywhere
      expect(text, name).not.toMatch(/^NoteMarketplaceSd=/m);
    }
  });

  it("offers no second copy beside the older plugin, and says so on the choose page and in the log", () => {
    const offer = body("StreamDeckOfferWanted");
    expect(offer).toContain("OwnManifest := OwnStreamDeckManifest();");
    expect(body("OwnStreamDeckManifest")).toContain("StreamDeckPluginsFolder() + '\\' + OwnPluginFolder + '\\manifest.json'");
    const alone = offer.indexOf("if OldIdPluginPresent() and not FileExists(OwnManifest) then");
    expect(alone).toBeGreaterThan(0);
    const skip = offer.slice(alone, offer.indexOf("else", alone));
    expect(skip).toContain("StreamDeckOffer := 3;");
    expect(skip).toContain("Note('OLD-ID-PLUGIN',");
    expect(skip).toContain("CustomMessage('NoteOldIdSd'), [OldIdPluginInBrackets(), '{#SdVersion}']");
    // only 1 means "ask Stream Deck to import"
    expect(offer).toContain("Result := StreamDeckOffer = 1;");
  });

  it("with both IDs there already, handles its own copy as always and tells the person to remove the older one", () => {
    const offer = body("StreamDeckOfferWanted");
    const both = offer.slice(offer.indexOf("else", offer.indexOf("StreamDeckOffer := 3;")));
    expect(both).toContain("BothIds := True;");
    expect(both).toContain("Note('BOTH-IDS',");
    expect(both).toContain("CustomMessage('NoteBothSd'), [OldIdPluginInBrackets()]");
    expect(both.indexOf("Note('BOTH-IDS',")).toBeLessThan(both.indexOf("NewerOnDisk('Fadester for OBS in Stream Deck', 'NoteNewerSd', OwnManifest"));
    expect(both).toContain("StreamDeckOffer := 2;");
  });

  it("greys the Stream Deck line beside the older copy, whatever the command line asked for", () => {
    const rows = body("DecideRows");
    const oldId = rows.slice(rows.indexOf("if StreamDeckOffer = 3 then"), rows.indexOf("else", rows.indexOf("if StreamDeckOffer = 3 then")));
    expect(oldId).toContain("RowTicks[RowSd] := False;");
    expect(oldId).toContain("RowEnabled[RowSd] := False;");
    expect(oldId).toContain("CustomMessage('RowOldId')");
    const page = body("BuildChoosePage");
    expect(page).toContain("if not RowEnabled[RowSd] then WizardSelectComponents('!streamdeck');");
    expect(page).toContain("List.ItemEnabled[I] := RowEnabled[I];");
    // decided before the page is built, so the line and the note are on it
    const wizard = body("InitializeWizard");
    expect(wizard.indexOf("StreamDeckOfferWanted();")).toBeGreaterThan(0);
    expect(wizard.indexOf("StreamDeckOfferWanted();")).toBeLessThan(wizard.indexOf("BuildChoosePage();"));
  });

  it("says it again on the last page, ticked or not: the older-plugin sentence in place of the offer, and that there are two", () => {
    const last = body("StreamDeckOutcome");
    const oldId = last.search(/if StreamDeckOffer = 3 then\s+begin\s+SetOutcome\('SD', FmtMessage\(CustomMessage\('NoteOldIdSd'\)/);
    const selected = last.indexOf("if not WizardIsComponentSelected('streamdeck') then Exit;");
    const newer = last.indexOf("CustomMessage('NoteNewerSd')");
    const importing = last.indexOf("CustomMessage('DoneSdImporting')");
    // the older-plugin line comes before the check that the part was ticked (a greyed line is never ticked), and
    // neither the newer-copy sentence nor the import follows it
    expect(oldId).toBeGreaterThan(0);
    expect(oldId).toBeLessThan(selected);
    expect(selected).toBeLessThan(newer);
    expect(newer).toBeLessThan(importing);
    // two copies fight over port 48150: a problem that stays on the last page, never behind "Things to tidy up"
    expect(last).toMatch(/if BothIds then\s+begin\s+(\{[^}]*\}\s+)?SetOutcome\('BOTH-IDS', FmtMessage\(CustomMessage\('NoteBothSd'\)/);
    // and its own sentence with Help on the last page (help everywhere, design v2, B6); there is no tidy window
    expect(last).toContain("SetFinish('FIN-BOTH-IDS', CustomMessage('FinBothIds'), 'both-ids');");
    expect(last).toContain("SetFinish('FIN-OLD-ID-SD', CustomMessage('FinOldIdSd'), 'old-stream-deck-copy');");
    expect(script).not.toContain("SetTidy(");
  });

  it("keeps OpenDeck out of the Stream Deck guard, and warns about an older copy in OpenDeck", () => {
    // the OpenDeck copy is not tied to the Stream Deck component, and its check names only its own things
    const files = script.slice(script.indexOf("\n[Files]\n"), script.indexOf("\n[Code]\n"));
    const openDeckLine = files.split("\n").find((line) => line.includes("{code:OpenDeckPlugins}"))!;
    expect(openDeckLine).not.toContain("Components:");
    expect(openDeckLine).not.toContain("Tasks:");
    expect(openDeckLine).toContain("Check: OpenDeckCopyWanted");
    expect(body("OpenDeckCopyWanted")).not.toContain("StreamDeckOffer");
    expect(body("OldIdInOpenDeck")).toContain("FolderHasEntries(OpenDeckPlugins('') + '\\' + OldPluginFolder)");
    // said in the log; the choose page offers it as a leftover line, the last page says it stays (design v2, B1, B6)
    expect(body("InitializeWizard")).toContain("Log('OLD-ID-OPENDECK: ");
    expect(body("BuildSummary")).toContain("if LeftStays(LOldIdOd) then SetFinish('FIN-OLDID-OD', CustomMessage('FinOldIdOdLeft'), 'old-opendeck-copy');");
  });

  it("has a real run and a broken-guard run in the workflow", () => {
    const tests = read("installer", "tests", "Test-Suite.ps1");
    expect(tests).toContain("function Test-OldIdPlugin {");
    expect(tests).toContain("'old-id-plugin' = { Test-OldIdPlugin }");
    expect(tests).toContain(`'${OLD_ID}.sdPlugin'`);
    const workflow = read(".github", "workflows", "suite-installer.yml");
    expect(workflow).toContain("'OBS', 'OBSUNKNOWN', 'STORE', 'DOWNGRADE', 'VJSTER', 'OLDID', 'CLOSE', 'OWNER', 'OWNERSTAMP', 'OPENDECK', 'SETUPTYPE', 'PENDING', 'CHROME', 'CHROMEDELETE', 'CHROMEOWNER', 'CHROMEKEEP'");
    expect(workflow).toContain("- { test: old-id-plugin, guard: OLDID,");
    // the old names are gone from the script, its tests and the workflow
    for (const text of [script, tests, workflow]) {
      expect(text).not.toMatch(/MARKETPLACE|Marketplace/);
      expect(text).not.toContain("BOTH-EDITIONS");
    }
  });
});
