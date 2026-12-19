// SPDX-License-Identifier: GPL-2.0-or-later
// Fadester Companion's "Download Fadester Suite Setup" (owner decision 2026-12-07: the Companion does most with the rest
// of the suite, so getting the suite from it should take as little as possible). On Windows, first on the Setup page while
// Suite Setup has something for this PC (Midi Fadester or Playlister not in OBS, or Stream Deck or OpenDeck without
// Fadester for OBS), hidden once every part is there. The browser downloads Suite Setup from one address that never goes
// stale (the release attaches the setup a second time with no version in its name); the Companion never downloads or runs
// it itself, so the Microsoft Store edition only links out. After the click, the line under the link says what to do next.
// The behaviour is checked by the panel's own self-test ("Fadester Companion.exe --self-test" in tourbox/build.ps1); this
// keeps the words and the wiring it relies on, on any machine.
import { createRequire } from "node:module";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const repo = join(__dirname, "..");
const read = (path: string): string => readFileSync(join(repo, path), "utf8").replace(/^﻿/, "").replace(/\r\n/g, "\n");
const require = createRequire(import.meta.url);
const generator = require("../tourbox/macos/panel/make-strings.cjs") as { catalog(): Map<string, string[]>; LOCALES: string[] };

const STABLE_NAME = "Fadester-Suite-Setup-Windows-x64.exe";
const SUITE_URL = `https://github.com/jbrick2070/streamdeck-fadester/releases/latest/download/${STABLE_NAME}`;
const table = generator.catalog();

describe("Download Fadester Suite Setup: the words", () => {
  it("is in the catalog in all 13 languages, each text different per language", () => {
    expect(generator.LOCALES).toHaveLength(13);
    for (const key of ["suiteLead", "suiteLink", "suiteDownloading"]) {
      const row = table.get(key);
      expect(row, key).toBeDefined();
      expect(row, key).toHaveLength(13);
      expect(new Set(row).size, `${key}: one text per language`).toBe(13);
    }
    for (const text of table.get("suiteLink")!) expect(text).toContain("Fadester Suite Setup");
    for (const text of table.get("suiteDownloading")!) expect(text).toContain("Fadester Suite Setup");
    // the lead names what the setup brings, by the products' own names (never translated)
    for (const text of table.get("suiteLead")!) {
      for (const name of ["Midi Fadester", "Playlister", "Fadester for OBS"]) expect(text, text).toContain(name);
    }
  });

  it("reads as one line in English, and never says a part is missing (the PC may keep it somewhere else)", () => {
    const lead = table.get("suiteLead")![0]!, link = table.get("suiteLink")![0]!;
    expect(`${lead} ${link}`).toBe("Midi Fadester, Playlister and Fadester for OBS come free in one setup. Download Fadester Suite Setup");
    for (const row of [table.get("suiteLead")!, table.get("suiteLink")!]) {
      expect(row[0]).not.toMatch(/not installed|missing|not found/i);
    }
  });

  it("says what to do next with SmartScreen's own buttons, as the release text does", () => {
    const next = table.get("suiteDownloading")![0]!;
    expect(next).toBe("Your browser is downloading Fadester Suite Setup. Open it when it finishes: it ticks what this PC needs. If Windows says it protected your PC, click More info, then Run anyway.");
    expect(read(".github/workflows/suite-installer.yml")).toContain("click **More info**, then **Run anyway**");
  });
});

describe("Download Fadester Suite Setup: where it goes and when it shows", () => {
  it("opens the setup's one stable address in the browser; the panel never downloads or runs it itself", () => {
    const showMe = read("tourbox/panel/ShowMe.cs");
    const windows = read("tourbox/panel/FadesterTourBox.cs");
    expect(showMe).toContain(`internal const string SuiteSetupUrl = "${SUITE_URL}";`);
    expect(windows).toContain("suiteLink.LinkClicked+=delegate { GetSuite(); };");
    expect(windows).toContain("try { using(Process.Start(new ProcessStartInfo(Readiness.SuiteSetupUrl){UseShellExecute=true})) { } }");
    // the next step shows only after the browser was asked (a failure says why instead)
    expect(windows).toContain("catch(Exception e) { Fail(e.Message); return; }\n      suiteClicked=true; ShowSuiteLink();");
    for (const file of readdirSync(join(repo, "tourbox/panel")).filter((f) => f.endsWith(".cs") && f !== "UpdateCheck.cs")) {
      expect(read(`tourbox/panel/${file}`), file).not.toMatch(/WebClient|HttpClient|HttpWebRequest|DownloadFile/);
    }
  });

  it("is the name the release attaches with no version, on the same repository", () => {
    const workflow = read(".github/workflows/suite-installer.yml");
    expect(workflow).toContain(`cp "$versioned" ${STABLE_NAME}`);
    expect(workflow).toContain(`gh release upload "$TAG" ${STABLE_NAME} --clobber`);
    expect(JSON.parse(read("package.json")).repository.url).toBe("https://github.com/jbrick2070/streamdeck-fadester.git");
  });

  it("is first on the Setup page, its next step right under it, both outside every fold", () => {
    const windows = read("tourbox/panel/FadesterTourBox.cs");
    const page = windows.indexOf('body=Page(tabs,text.Get("setup"));');
    expect(page).toBeGreaterThan(0);
    const add = windows.indexOf("body.Controls.Add(suiteLink);");
    const note = windows.indexOf('suiteNote=Hint(body,text.Get("suiteDownloading")); suiteNote.Visible=false;');
    const connect = windows.indexOf('Title(body,text.Get("connectTitle"));');
    expect(add).toBeGreaterThan(page);
    expect(note).toBeGreaterThan(add);
    expect(connect).toBeGreaterThan(note);
    expect(windows.slice(page, add)).not.toContain("BeginFold(");
    // wrapped to the page's width in every language, the link words being the end of the line
    expect(windows).toContain("body.ClientSizeChanged+=delegate { suiteLink.MaximumSize=new Size(Math.Max(235,body.ClientSize.Width-42),0); };");
    expect(windows).toContain("LinkArea=new LinkArea(suiteLine.Length-suiteWords.Length,suiteWords.Length)");
    expect(windows).toContain('throw new Exception("Download Fadester Suite Setup: the link, "+locale);');
  });

  it("shows while Suite Setup has something for this PC, hidden before the PC is read and once every part is there", () => {
    const showMe = read("tourbox/panel/ShowMe.cs");
    expect(showMe).toContain("if (!parts.Known) return false;");
    expect(showMe).toContain(
      "return !parts.MidiFadester || !parts.Playlister || (parts.StreamDeck && !parts.StreamDeckPlugin) || (parts.OpenDeck && !parts.OpenDeckPlugin);");
    expect(showMe).toContain('throw new InvalidOperationException("Download Fadester Suite Setup");');
    const windows = read("tourbox/panel/FadesterTourBox.cs");
    // on every status update, right after Add VJster to Chrome; the next step only once the link was clicked
    expect(windows).toContain("ShowVjsterStore();\n      ShowSuiteLink();");
    expect(windows).toContain("suiteWanted=Readiness.ShowsSuiteLink(suiteParts); suiteNoteWanted=suiteWanted && suiteClicked;");
    // read again every 5 s, so the link goes by itself once Suite Setup has finished
    expect(windows).toContain("if(DateTime.Now>=suiteCheckAt){ suiteCheckAt=DateTime.Now.AddSeconds(5); suiteParts=Desktop.ReadSuiteParts(); }");
    for (const line of ["hidden before the PC is read", "hidden with every part there", "shown for a Stream Deck without Fadester for OBS",
      "its next step once clicked", "gone once every part is there"]) {
      expect(windows, line).toContain(`throw new Exception("Download Fadester Suite Setup: ${line}, "+locale);`);
    }
  });

  it("reads the parts where Fadester Suite Setup reads them", () => {
    const showMe = read("tourbox/panel/ShowMe.cs");
    const components = JSON.parse(read("installer/components.json")).components;
    expect(showMe).toContain(`MidiFadesterAppId = "${components.midiFadester.appId}"`);
    expect(showMe).toContain(`PlaylisterAppId = "${components.playlister.appId}"`);
    const suite = read("installer/FadesterSuite.iss");
    const own = /OwnPluginFolder = '([^']+)';/.exec(suite)![1];
    expect(showMe).toContain(`internal const string DeckPluginFolder = "${own}";`);
    // Installed apps entries, OBS's shared plugins folder, Stream Deck's program and settings folder, OpenDeck's program
    expect(showMe).toContain('string key = @"SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\{" + appId + "}_is1";');
    expect(suite).toContain("Key := UninstallRoot + '{' + AppId + '}_is1';");
    expect(showMe).toContain('"obs-studio", "plugins", folder, "bin", "64bit"');
    expect(showMe).toContain('Found(programs, @"Elgato\\StreamDeck\\StreamDeck.exe", false) || Found(appData, @"Elgato\\StreamDeck", true)');
    expect(suite).toContain("Result := (StreamDeckExe() <> '') or DirExists(UserAppData() + '\\Elgato\\StreamDeck');");
    expect(showMe).toContain('Found(appData, @"opendeck\\plugins\\" + DeckPluginFolder, true)');
    expect(suite).toContain("Result := UserAppData() + '\\opendeck\\plugins';");
  });
});

describe("Download Fadester Suite Setup: the help and the Store listing say the same", () => {
  const LANGUAGES = generator.LOCALES;
  const helpLocale = (language: string) => JSON.parse(read(`docs/help-src/locales/${language}.json`));

  it("the help's Get Fadester Suite Setup links straight to the same download, names Playlister, and keeps the releases page", () => {
    const pages = JSON.parse(read("docs/help-src/pages.json"));
    expect(pages.external.suiteSetup).toBe(SUITE_URL);
    for (const language of LANGUAGES) {
      const text = helpLocale(language).pages.setup.topics.get.text as string;
      expect(text, language).toContain("[**Fadester Suite Setup**](ext:suiteSetup)");
      expect(text, language).toContain("](ext:suiteReleases)");
      expect(text, language).toContain("**{{build:suiteInstaller}}**");
      expect(text, language).toContain("Playlister");
    }
    // SmartScreen's buttons, as the release text and the Companion's next step say them
    const english = helpLocale("en").pages.setup.topics.get.text as string;
    expect(english).toContain("click **More info**, then **Run anyway**");
  });

  it("the Store description in each language names the link with the window's own words, and the Setup tab by its name", () => {
    const link = table.get("suiteLink")!, setup = table.get("setup")!;
    const english = read("tourbox/store/LISTING.md");
    const description = english.slice(english.indexOf("## Description"), english.indexOf("## Short description"));
    expect(description).toContain(`the ${setup[0]} tab starts with ${link[0]}`);
    expect(description).toContain("Fadester Suite");
    const sections = read("tourbox/store/LISTING-translations.md").split(/^## /m);
    LANGUAGES.forEach((language, i) => {
      if (language === "en") return;
      const section = sections.find((part) => part.split("\n", 1)[0]!.endsWith(`(${language})`));
      expect(section, language).toBeDefined();
      const body = section!.slice(section!.indexOf("**Description**"), section!.indexOf("**Short description"));
      expect(body, language).toContain(link[i]);
      expect(body, language).toContain(setup[i]);
      for (const name of ["Fadester Suite", "Midi Fadester", "Playlister", "Fadester for OBS"]) expect(body, `${language}: ${name}`).toContain(name);
    });
    // certification: the link only opens an address in the browser
    expect(english).toContain("Fadester Companion itself downloads, installs and starts nothing");
  });
});
