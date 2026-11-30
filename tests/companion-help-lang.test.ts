// SPDX-License-Identifier: GPL-2.0-or-later
// Fadester Companion (Windows) and the suite's one language rule (help everywhere, design v2, A0): every row of
// tests/vectors/help-lang.tsv (the same file in streamdeck-fadester, midi-fadester and obs-playlister).
//
// How: the panel's self-test (Fadester Companion.exe --self-test, run by tourbox/build.ps1 on every Windows build)
// runs PanelText.Normalize on every row of PanelText.HelpLangVectors and fails on a wrong folder. This test, which runs
// anywhere, holds that table to the tsv row for row, so a row added to or changed in the tsv fails here until the C#
// table (and so the self-test) has it too. Running the built exe here would tie the test to a Windows build.
import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const repo = join(__dirname, "..");
const vectors = join(repo, "tests/vectors/help-lang.tsv");
const HELP_LANG_SHA256 = "2cc378cdd0a7c7bd5ee7033a2d3b1cb48e689ab71c6f990640d0f007f2cf1736";
const panelText = readFileSync(join(repo, "tourbox/panel/PanelText.cs"), "utf8");
const panel = readFileSync(join(repo, "tourbox/panel/FadesterTourBox.cs"), "utf8");

/** The tsv's rows: [input (null for <null>), folder]. */
function tsvRows(): Array<[string | null, string]> {
  return readFileSync(vectors, "utf8")
    .replace(/\r\n/g, "\n")
    .split("\n")
    .filter((line) => line !== "" && !line.startsWith("#"))
    .map((line) => {
      const [input, folder] = line.split("\t");
      return [input === "<null>" ? null : input === "<empty>" ? "" : input, folder];
    });
}

/** PanelText.HelpLangVectors, parsed from the C# source: [input (null for null), folder]. */
function csharpRows(): Array<[string | null, string]> {
  const start = panelText.indexOf("internal static readonly string[][] HelpLangVectors = {");
  const end = panelText.indexOf("};", start);
  expect(start, "PanelText.HelpLangVectors").toBeGreaterThan(0);
  const table = panelText.slice(start, end);
  return [...table.matchAll(/new\[\] \{ (null|"[^"]*"), "([^"]*)" \}/g)].map((m) => [m[1] === "null" ? null : m[1].slice(1, -1), m[2]]);
}

describe("Fadester Companion's language rule (PanelText.Normalize) and tests/vectors/help-lang.tsv", () => {
  it("the tsv is in this repo", () => {
    expect(existsSync(vectors), "tests/vectors/help-lang.tsv is missing").toBe(true);
  });

  // The same file in midi-fadester and obs-playlister: its SHA-256 (read with LF line endings) is this constant in all
  // three repos, so an edit in one repo shows up here once the constant is updated in the others.
  it("the tsv is byte for byte the suite's shared copy", () => {
    const text = readFileSync(vectors, "utf8").replace(/\r\n/g, "\n");
    expect(createHash("sha256").update(text, "utf8").digest("hex")).toBe(HELP_LANG_SHA256);
  });

  it("the self-test's table is the tsv, row for row", () => {
    expect(csharpRows()).toEqual(tsvRows());
  });

  it("the self-test checks every row against PanelText.Normalize, and the build runs the self-test", () => {
    expect(panelText).toContain("foreach (var row in HelpLangVectors)");
    expect(panelText).toContain("if (Normalize(row[0]) != row[1]) throw");
    expect(panelText).toContain("internal static void Test() {");
    expect(panel).toContain("PanelText.Test();");
    const build = readFileSync(join(repo, "tourbox/build.ps1"), "utf8");
    expect(build).toContain("-ArgumentList '--self-test'");
    expect(build).toContain("if($paneltest.ExitCode){throw 'Panel self-test failed.'}");
  });

  it("follows the rule the way help-url.c does: subtags, the script first for Chinese, any Portuguese, the 13, else English", () => {
    const normalize = panelText.slice(panelText.indexOf("internal static string Normalize(string locale) {"), panelText.indexOf("internal static string LanguageArgument("));
    expect(normalize).toContain(".Trim().Replace('_', '-').ToLowerInvariant().Split('-')");
    // Hans before Hant/TW/HK/MO: zh-Hans-TW is Simplified.
    expect(normalize.indexOf('tags.Contains("hans")')).toBeGreaterThan(0);
    expect(normalize.indexOf('tags.Contains("hans")')).toBeLessThan(normalize.indexOf('tags.Contains("tw")'));
    expect(normalize).toContain('if (primary == "pt") return "pt-BR";');
  });

  it("--language reads Inno Setup's codes (ptbr, zhcn, zhtw) before the rule, and only --language does", () => {
    expect(panelText).toMatch(/case "ptbr": return "pt-BR";\s+case "zhcn": return "zh-CN";\s+case "zhtw": return "zh-TW";/);
    expect(panelText).toContain("return new PanelText(LanguageArgument(args[i + 1]));");
    expect(panelText).toContain('return new PanelText(LanguageArgument(args[i].Substring("--language=".Length)));');
    expect(panelText).toContain('Normalize("ptbr") != "en"');
  });
});
