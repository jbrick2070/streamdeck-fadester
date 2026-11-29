// SPDX-License-Identifier: GPL-2.0-or-later
// The Mac Fadester Companion speaks the Windows panel's 13 languages from one catalog:
// tourbox/panel/PanelText.cs + PanelExtraText.cs (shared strings) and tourbox/macos/panel/mac-strings.json
// (Mac-only strings), generated into PanelStrings.swift by make-strings.cjs.
import { createRequire } from "node:module";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const require = createRequire(import.meta.url);
const generator = require("../tourbox/macos/panel/make-strings.cjs") as {
  catalog(): Map<string, string[]>;
  swift(table: Map<string, string[]>): string;
  LOCALES: string[];
  files: { out: string; mac: string };
};
const panel = join(__dirname, "..", "tourbox", "macos", "panel");
const sources = readdirSync(panel)
  .filter((name) => name.endsWith(".swift") && name !== "PanelStrings.swift")
  .map((name) => ({ name, text: readFileSync(join(panel, name), "utf8") }));

describe("Mac panel string catalog", () => {
  const table = generator.catalog();

  it("has the Windows panel's 13 languages for every string", () => {
    expect(generator.LOCALES).toEqual(["en", "es", "fr", "zh-CN", "de", "it", "ja", "ko", "ru", "zh-TW", "nl", "pt-BR", "tr"]);
    // The suite's one list: en, de, es, fr, it, ja, ko, nl, pt-BR, ru, tr, zh-CN, zh-TW.
    expect([...generator.LOCALES].sort()).toEqual(["de", "en", "es", "fr", "it", "ja", "ko", "nl", "pt-BR", "ru", "tr", "zh-CN", "zh-TW"]);
    for (const [key, row] of table) {
      expect(row, key).toHaveLength(13);
      for (const text of row) expect(text.trim(), key).not.toBe("");
    }
  });

  it("keeps PanelStrings.swift in sync with the Windows catalog and mac-strings.json", () => {
    const committed = readFileSync(generator.files.out, "utf8").replace(/\r\n/g, "\n");
    expect(committed, "run: node tourbox/macos/panel/make-strings.cjs").toBe(generator.swift(table));
  });

  it("has every key the Swift panel asks for", () => {
    const used = new Set<string>();
    for (const { text } of sources) for (const match of text.matchAll(/\bL\("([A-Za-z0-9]+)"/g)) used.add(match[1]);
    // Keys the panel builds at run time (assignment fields, D-pad directions, control map words, the meter).
    for (const key of ["musicInput", "contentInput", "micInput", "mediaInput", "overlayScene", "overlaySource",
      "layer1Scene", "layer1Source", "layer2Scene", "layer2Source", "musicStep", "duckCeiling", "fadeTicks", "timingStep", "opacityStep",
      "up", "right", "down", "left", "press", "select", "cw", "ccw", "on", "off", "obsUrlCopied", "obsUrlCopiedBlank",
      "vsMeterLocked", "vsMeterActive"]) used.add(key);
    expect(used.size).toBeGreaterThan(150);
    expect([...used].filter((key) => !table.has(key))).toEqual([]);
  });

  it("has no Mac-only string the panel no longer uses", () => {
    const mac = JSON.parse(readFileSync(generator.files.mac, "utf8")) as { strings: Record<string, string[]> };
    const all = sources.map((s) => s.text).join("\n");
    expect(Object.keys(mac.strings).filter((key) => !all.includes(`"${key}"`))).toEqual([]);
  });

  it("puts no fixed English on the panel's labels, buttons and headings", () => {
    const fixed = /\b(label|button|heading|subheading|paragraph|checkboxWithTitle:|withTitle:|NSButton\(title:)\s*\(?"[A-Za-z]/;
    for (const { name, text } of sources) {
      const lines = text.split(/\r?\n/).filter((line) => fixed.test(line));
      expect(lines, name).toEqual([]);
    }
  });

  // What PanelFailure.message says reaches the header and Activity (Panel.failure), so it speaks the panel's language
  // (agy full QA, finding 10). Fixed English is left only where no one sees it: the self-tests, the preview pictures,
  // a settings file damaged by hand (it loads as macSettingsUnreadable, without its reason) and the host's own guards.
  it("puts no fixed English in the errors the panel shows", () => {
    const unseen = new Set([
      "Settings must contain a JSON object.", "Fadester Companion connects only to OBS on this Mac.", "Invalid setting: \\(key).",
      "Invalid number: \\(key).", "Invalid integer: \\(key).", "Invalid boolean setting: \\(key).", "Settings need four D-pad assignments.",
      "A VJster OBS page token must be 32 hex digits.",
      "VJster target must be browser, obs, or both.", "Stop the current controls first.", "A child host is already owned.",
      "accepted invalid settings", "accepted nonfinite step"
    ]);
    const found: string[] = [];
    for (const { name, text } of sources) {
      if (name === "Main.swift") continue; // the --self-test modes only
      for (const match of text.matchAll(/PanelFailure\.message\("((?:[^"\\]|\\.)*)"/g)) {
        const words = match[1]!;
        if (unseen.has(words) || /^(Self-test|Preview |Import preview )/.test(words)) continue;
        found.push(`${name}: ${words}`);
      }
    }
    expect(found).toEqual([]);
    // Every message left in English is still unseen: none of them names a box the page has (the VJster extension ID box
    // has its own message, review round 1), and "Enter a valid number for {0}" names the box as the page shows it, never
    // the panel's internal key.
    const panelText = sources.find((s) => s.name === "Panel.swift")!.text;
    for (const words of unseen) expect(panelText, words).not.toContain(words);
    expect(sources.map((s) => s.text).join("\n")).not.toMatch(/"A pinned VJster extension ID/);
    expect(panelText).toMatch(/L\("macErrNumber", fieldTitles\[key\]/);
    expect(panelText).not.toMatch(/L\("macErrNumber", key\)/);
    // the check sees a fixed English error
    expect([...'throw PanelFailure.message("Too many copies.")'.matchAll(/PanelFailure\.message\("((?:[^"\\]|\\.)*)"/g)]).toHaveLength(1);
  });
});
