// SPDX-License-Identifier: GPL-2.0-or-later
// Fadester Companion for Mac: the offline help and presets it bundles, and the helper names macOS shows
// in System Settings → Privacy & Security → Accessibility.
import { describe, expect, it, vi } from "vitest";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { buildHelp } from "../scripts/help/build-help.js";

// These tests build or check the whole help (13 languages, every picture and its checks): seconds on a CI runner,
// over vitest's 5 s default. One generous limit for the file, sized for the slowest runner.
vi.setConfig({ testTimeout: 120_000 });

const repo = join(__dirname, "..");
const read = (path: string) => readFileSync(join(repo, path), "utf8");
const locales = Object.keys(JSON.parse(read("tourbox/presets/locales.json")) as Record<string, unknown>).sort();

describe("the Mac's offline help (the help home, scripts/help/build-help.ts)", () => {
  const help = buildHelp("mac", "1.5.2");
  const languages = ["en", ...locales];

  it("has the start page in all 13 languages, and START-HERE.html beside the app", () => {
    for (const language of languages) expect(help.has(`help/${language}/index.html`), language).toBe(true);
    expect(help.has("START-HERE.html")).toBe(true);
    expect(help.has("help/assets/help.css")).toBe(true);
  });

  it("leaves out what is Windows only: the Xbox controller page and its tile", () => {
    for (const language of languages) {
      expect(help.has(`help/${language}/xbox.html`), language).toBe(false);
      expect(help.get(`help/${language}/index.html`), language).not.toContain('href="xbox.html"');
    }
    // Every language: the names that are the same in all 13, and the English phrases in English.
    for (const [path, page] of help) {
      if (!/^help\/[^/]+\/[^/]+\.html$/.test(path)) continue;
      const windowsOnly = ["Xbox", "XInput", ".exe", "PowerShell", "Microsoft Store", "Ctrl+V", "Fadester Suite Setup"];
      if (path.startsWith("help/en/")) windowsOnly.push("Start menu", "beside the clock", "notification area", "right-click");
      for (const word of windowsOnly) expect(page, `${path}: ${word}`).not.toContain(word);
    }
  });

  it("build.sh writes it into the app and package.sh checks it in the app and beside it", () => {
    const build = read("tourbox/macos/panel/build.sh");
    expect(build).toContain("build_macos.py\" --check --localized-out");
    expect(build).toContain('scripts/help/build-help.ts --offline "$resources" --platform mac');
    const pack = read("tourbox/macos/package.sh");
    expect(pack).toContain('test -f "$shipped/Contents/Resources/presets/$locale/OBS Fadester for TourBox.tb"');
    expect(pack).toContain('test -f "$shipped/Contents/Resources/help/$locale/index.html"');
    expect(pack).toContain('test -f "$check/Fadester Companion/help/$locale/index.html"');
    // Help opens the page for what is in use in the panel's language, else the same page on the web in that language
    // (RuntimePaths.help(page:), design v2 A3): no English step, since the app holds all 13 languages.
    const paths = read("tourbox/macos/panel/HostController.swift");
    expect(paths).toContain('resources.appendingPathComponent("help/\\(language)/\\(page).html")');
    expect(paths).toContain('return URL(string: RuntimePaths.helpSite + language + "/" + page + ".html")!');
    expect(paths).not.toMatch(/for language in \[PanelText\.locale, "en"\]/);
    expect(paths).toContain('static let helpSite = "https://jbrick2070.github.io/streamdeck-fadester/help/"');
    // The page: the Control map tab, or TourBox in use without mix-only, opens the TourBox page; else the help home.
    expect(paths).toContain('controlMapTab || (tourBoxUsed && !mixOnly) ? "tourbox" : "index"');
    const panel = read("tourbox/macos/panel/Panel.swift");
    expect(panel).toContain("paths.help(page: RuntimePaths.helpPage(controlMapTab: onMap, tourBoxUsed: tourBoxUsedHere, mixOnly: mixOnlyChosen))");
    // The panel's self-test runs the page map and the two steps, and finds each page in the app in every language.
    expect(read("tourbox/macos/panel/Main.swift")).toContain("try RuntimePaths.helpSelfTest()");
    expect(paths).toContain('["index", "tourbox"].allSatisfy');
    for (const language of languages) {
      expect(help.has(`help/${language}/tourbox.html`), language).toBe(true);
      // No xbox page on the Mac, so Help never asks for one.
      expect(paths).not.toContain('"xbox"');
    }
  });
});

describe("what macOS shows when it asks for the Downloads folder (QA-R202)", () => {
  const apple = ["en", "de", "es", "fr", "it", "ja", "ko", "nl", "pt-BR", "ru", "tr", "zh-Hans", "zh-Hant"];
  it("is said in the suite's 13 languages, each in its own words, and the build carries and checks them", () => {
    const folders = readdirSync(join(repo, "tourbox/macos/panel/lproj")).sort();
    expect(folders).toEqual(apple.map((language) => `${language}.lproj`).sort());
    const sentences = apple.map((language) => {
      const table = read(`tourbox/macos/panel/lproj/${language}.lproj/InfoPlist.strings`);
      const sentence = /^"NSDownloadsFolderUsageDescription" = "([^"]+)";\r?$/m.exec(table)?.[1] ?? "";
      expect(sentence, language).toContain("Fadester Companion");
      expect(sentence, language).toContain("TourBox Console");
      return sentence;
    });
    expect(new Set(sentences).size).toBe(13);
    expect(read("tourbox/macos/panel/Info.plist")).toContain(`<string>${sentences[0]}</string>`);
    const build = read("tourbox/macos/panel/build.sh");
    expect(build).toContain('cp "$folder/InfoPlist.strings" "$resources/$(basename "$folder")/InfoPlist.strings"');
    expect(build).toContain("Expected 13 InfoPlist.strings languages");
    // The app's own self-test reads each one from the built bundle.
    expect(read("tourbox/macos/panel/HostController.swift")).toContain('language + ".lproj/InfoPlist.strings"');
  });

  it("the import steps do not state the preset's file name as the only one (QA-R201)", () => {
    // The help names no file at all: the window's steps name the one it wrote.
    for (const [path, page] of buildHelp("mac", "1.5.2")) expect(page, path).not.toContain("TourBox.tb");
    const strings = JSON.parse(read("tourbox/macos/panel/mac-strings.json")) as { strings: Record<string, string[]> };
    for (const key of ["macImportSteps", "macImportWhySaved"]) {
      for (const text of strings.strings[key]) {
        expect(text, key).toContain("{1}");
        expect(text, key).not.toContain(".tb");
      }
    }
    const swift = read("tourbox/macos/panel/ShowMe.swift");
    expect(swift).not.toContain('text("OBS Fadester for TourBox.tb"');
    expect(swift).toContain("text(fileName, at:");
  });
});

describe("Mac helper names", () => {
  const files = [
    "tourbox/macos/panel/HostController.swift", "tourbox/macos/panel/build.sh", "tourbox/macos/package.sh",
    "tourbox/macos/native/Info.plist", "tourbox/macos/native/build.sh", "tourbox/macos/native/Main.swift",
    "tourbox/macos/input/Info.plist", "tourbox/macos/input/build.sh", "tourbox/macos/panel/Info.plist",
    ".github/workflows/tourbox-macos.yml",
  ];
  it("ships plain names and bundle IDs, without \"Experimental\"", () => {
    for (const file of files) expect(read(file), file).not.toMatch(/experimental/i);
    expect(read("tourbox/macos/native/Info.plist")).toContain("<string>Fadester Companion T-bar</string>");
    expect(read("tourbox/macos/input/Info.plist")).toContain("<string>Fadester Companion Shortcuts</string>");
    expect(read("tourbox/macos/panel/HostController.swift")).toContain('runtime/Fadester Companion T-bar.app');
    expect(read("tourbox/macos/panel/HostController.swift")).toContain('runtime/Fadester Companion Shortcuts.app');
  });
});
