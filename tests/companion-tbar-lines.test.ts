// SPDX-License-Identifier: GPL-2.0-or-later
// Fadester Companion's T-bar lines in the panel's language (Sonnet QA round 10): the bridge (and the Mac host) speak English,
// and both panels show each known T-bar sentence, and the prefix the bridge puts before it, in their language
// (tourbox/panel/PanelText.cs Tbar, tourbox/macos/panel/PanelText.swift tbar), matching the bridge's exact English words.
// These checks keep the three in step: every key has all 13 languages, every key's English is the bridge's own text, and
// both panels translate the same keys.
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const require = createRequire(import.meta.url);
const generator = require("../tourbox/macos/panel/make-strings.cjs") as { catalog(): Map<string, string[]>; LOCALES: string[] };
const ROOT = join(__dirname, "..");
const read = (file: string): string => readFileSync(join(ROOT, file), "utf8").replace(/\r\n/g, "\n");

function keys(source: string, name: RegExp): string[] {
  const match = name.exec(source);
  expect(match, String(name)).not.toBeNull();
  return [...match![1]!.matchAll(/"([A-Za-z]+)"/g)].map((m) => m[1]!);
}

const panel = read("tourbox/panel/PanelText.cs");
const mac = read("tourbox/macos/panel/PanelText.swift");
const sentences = keys(panel, /TbarSentenceKeys = \{([^}]*)\}/);
const prefixes = keys(panel, /TbarPrefixKeys = \{([^}]*)\}/);
const bridge = read("tourbox/bridge/StudioFader.cs") + read("tourbox/bridge/Program.cs");

describe("Companion T-bar lines", () => {
  it("has all 13 languages for every T-bar line", () => {
    const catalog = generator.catalog();
    expect(generator.LOCALES).toHaveLength(13);
    for (const key of [...sentences, ...prefixes]) {
      const row = catalog.get(key);
      expect(row, key).toBeDefined();
      expect(row!.length, key).toBe(13);
      for (const [i, text] of row!.entries()) expect(text.trim().length, `${key} ${generator.LOCALES[i]}`).toBeGreaterThan(0);
    }
  });

  it("matches the bridge's own English words", () => {
    const catalog = generator.catalog();
    for (const key of sentences) expect(bridge.includes(catalog.get(key)![0]!), key).toBe(true);
    for (const key of prefixes) expect(bridge.includes(`"${catalog.get(key)![0]!} `), key).toBe(true);
  });

  it("translates the same lines on Windows and on the Mac", () => {
    expect(keys(mac, /tbarSentenceKeys = \[([^\]]*)\]/)).toEqual(sentences);
    expect(keys(mac, /tbarPrefixKeys = \[([^\]]*)\]/)).toEqual(prefixes);
  });
});
