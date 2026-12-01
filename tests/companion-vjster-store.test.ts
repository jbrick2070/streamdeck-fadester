// SPDX-License-Identifier: GPL-2.0-or-later
// Fadester Companion's "Don't have VJster yet? Add VJster to Chrome" (owner decision 2026-11-30), on Windows and the Mac:
// under the VJster section's title, shown while the Chrome extension is not connected (the OBS page does not count) and hidden while it is, opening VJster's Chrome
// Web Store page. The link words are the Suite Setup's own tick box (VjsterTick) in each of the 13 languages.
// The behaviour is checked by the panels' own self-tests (Windows: "Fadester Companion.exe --self-test" in
// tourbox/build.ps1; Mac: Model.swift's self-test); this keeps the words and the wiring those rely on, on any machine.
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const repo = join(__dirname, "..");
const read = (path: string): string => readFileSync(join(repo, path), "utf8").replace(/^﻿/, "").replace(/\r\n/g, "\n");
const require = createRequire(import.meta.url);
const generator = require("../tourbox/macos/panel/make-strings.cjs") as { catalog(): Map<string, string[]>; LOCALES: string[] };

const STORE = "https://chromewebstore.google.com/detail/daohboebokfmamkblejcpbblfnaijgnb";
const table = generator.catalog();
const LOCALES = generator.LOCALES;

/** The Suite Setup's "Add VJster to Chrome" tick box in one language. */
function setupTick(locale: string): string {
  const text = locale === "en" ? read("installer/FadesterSuite.iss") : read(`installer/lang/${locale}.isl`);
  const match = new RegExp(`^${locale === "en" ? "en\\." : ""}VjsterTick=(.*)$`, "m").exec(text);
  expect(match, `${locale}: VjsterTick`).not.toBeNull();
  return match![1].trim();
}

describe("Add VJster to Chrome: the words", () => {
  it("is in both panels' catalog in all 13 languages, the lead-in and the link each different per language", () => {
    expect(LOCALES).toHaveLength(13);
    for (const key of ["vjsterStoreLead", "vjsterStoreLink"]) {
      const row = table.get(key);
      expect(row, key).toBeDefined();
      expect(row, key).toHaveLength(13);
      expect(new Set(row).size, `${key}: one text per language`).toBe(13);
      for (const text of row!) expect(text, key).toContain("VJster");
    }
    expect(table.get("vjsterStoreLead")![0]).toBe("Don't have VJster yet?");
    expect(table.get("vjsterStoreLink")![0]).toBe("Add VJster to Chrome");
  });

  it("the link says what the Suite Setup's tick box says, word for word, in each language", () => {
    const row = table.get("vjsterStoreLink")!;
    LOCALES.forEach((locale, i) => expect(row[i], locale).toBe(setupTick(locale)));
  });

  it("never says VJster is missing (Chrome may just be closed)", () => {
    const english = `${table.get("vjsterStoreLead")![0]} ${table.get("vjsterStoreLink")![0]}`;
    expect(english).toBe("Don't have VJster yet? Add VJster to Chrome");
    expect(english).not.toMatch(/not installed|missing|not found/i);
  });
});

describe("Add VJster to Chrome: the store page and when it shows", () => {
  it("both panels open exactly VJster's store page, with no ?hl=", () => {
    const showMe = read("tourbox/panel/ShowMe.cs");
    const model = read("tourbox/macos/panel/Model.swift");
    expect(showMe).toContain(`internal const string VjsterStoreUrl = "${STORE}";`);
    expect(model).toContain(`static let vjsterStoreUrl = "${STORE}"`);
    for (const source of [showMe, model, read("tourbox/panel/FadesterTourBox.cs"), read("tourbox/macos/panel/Panel.swift")]) {
      expect(source).not.toContain(`${STORE}?`);
    }
    expect(read("tourbox/panel/FadesterTourBox.cs")).toContain("vjStore.LinkClicked+=delegate { OpenPath(Readiness.VjsterStoreUrl); };");
    const panel = read("tourbox/macos/panel/Panel.swift");
    expect(panel).toContain("let storeLink = NSButton(title: \"\", target: self, action: #selector(openVjsterStore))");
    expect(panel).toContain("guard !previewMode, let url = URL(string: Readiness.vjsterStoreUrl) else { return }");
  });

  it("shows while the Chrome extension is not connected, hidden while it is; the OBS page does not count (same rule on both)", () => {
    expect(read("tourbox/panel/ShowMe.cs")).toContain("internal static bool ShowsVjsterStore(ICollection<string> peers) { return peers == null || !peers.Contains(\"browser\"); }");
    expect(read("tourbox/macos/panel/Model.swift")).toContain("static func showsVjsterStore(peers: Set<String>) -> Bool { !peers.contains(\"browser\") }");
    // the peers' names are the ones the bridge lines set: "browser" for the Chrome extension, "obs" for the OBS page
    expect(read("tourbox/panel/ShowMe.cs")).toContain("if (line == \"VJster: the Chrome extension connected\") next.Add(\"browser\");");
    expect(read("tourbox/macos/panel/Model.swift")).toContain("next.insert(\"browser\")");
    const windows = read("tourbox/panel/FadesterTourBox.cs");
    expect(windows).toContain("vjStoreWanted=Readiness.ShowsVjsterStore(vjPeers); vjStore.Visible=vjStoreWanted;");
    expect(windows).toContain('throw new Exception("Add VJster to Chrome: still shown while only the OBS page is connected, "+locale);');
    // On every status update, right after the VJster light, so the two never disagree.
    expect(windows).toContain("vjLight.Display(vjState,text);\n      ShowVjsterStore();");
    expect(read("tourbox/macos/panel/Panel.swift")).toContain(
      "vjsterLight.display(vjState, enabled: true)\n        vjsterStoreRow?.isHidden = !Readiness.showsVjsterStore(peers: vjsterPeers)");
  });

  it("sits under the VJster title, outside the fold, so it shows with the section closed too", () => {
    const windows = read("tourbox/panel/FadesterTourBox.cs");
    expect(windows).toContain("body.Controls.Add(vjStore); vjFold.From=body.Controls.Count;");
    expect(windows.indexOf("body.Controls.Add(vjStore);")).toBeGreaterThan(windows.indexOf('vjFold=BeginFold(body,"vjster",text.Get("vjsterTitle"));'));
    expect(windows).toContain('throw new Exception("Add VJster to Chrome: hidden while the Chrome extension is connected, "+locale);');
    expect(read("tourbox/macos/panel/Panel.swift")).toContain(
      "if let at = stack.arrangedSubviews.firstIndex(of: vjPart.content) { stack.insertArrangedSubview(storeRow, at: at) }");
  });
});
