// SPDX-License-Identifier: GPL-2.0-or-later
// Fadester Companion's T-bar lines in the panel's language (Sonnet QA rounds 10 and 11): the bridge (and the Mac host)
// speak English, and both panels show each known T-bar sentence, and the prefixes before it, in their language
// (tourbox/panel/PanelText.cs Tbar, tourbox/macos/panel/PanelText.swift tbar), matched by the sources' exact English words
// (a sentence with a value in it, {0}, is matched around the value). These checks keep them in step both ways: every key
// has all 13 languages and its English is in the sources, both panels translate the same keys, and every sentence the
// sources can show the operator about the T-bar has a key or is on ENGLISH_ON_PURPOSE below, with the reason.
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
  return [...match![1]!.matchAll(/"([A-Za-z0-9]+)"/g)].map((m) => m[1]!);
}

/** C# string literals with their offsets (comments and char literals skipped; an interpolation's value becomes {}). */
function literals(src: string): Array<{ text: string; at: number }> {
  const out: Array<{ text: string; at: number }> = [];
  let i = 0;
  const n = src.length;
  while (i < n) {
    const c = src[i]!;
    if (src.startsWith("//", i)) { const e = src.indexOf("\n", i); i = e < 0 ? n : e; continue; }
    if (src.startsWith("/*", i)) { const e = src.indexOf("*/", i + 2); i = e < 0 ? n : e + 2; continue; }
    if (c === "'") { let j = i + 1; while (j < n && src[j] !== "'") j += src[j] === "\\" ? 2 : 1; i = j + 1; continue; }
    if (c === '"' || ((c === "$" || c === "@") && /["$@]/.test(src[i + 1] ?? ""))) {
      const start = i;
      let j = i, interp = false, verbatim = false;
      while (src[j] === "$" || src[j] === "@") { interp ||= src[j] === "$"; verbatim ||= src[j] === "@"; j++; }
      if (src.startsWith('"""', j)) { const e = src.indexOf('"""', j + 3); out.push({ text: src.slice(j + 3, e), at: start }); i = e + 3; continue; }
      j++;
      let text = "";
      while (j < n) {
        const ch = src[j]!;
        if (interp && ch === "{") {
          if (src.startsWith("{{", j)) { text += "{"; j += 2; continue; }
          let depth = 1; j++;
          while (j < n && depth) {
            if (src[j] === "{") depth++;
            else if (src[j] === "}") depth--;
            else if (src[j] === '"') { j++; while (j < n && src[j] !== '"') j += src[j] === "\\" ? 2 : 1; }
            j++;
          }
          text += "{}"; continue;
        }
        if (interp && src.startsWith("}}", j)) { text += "}"; j += 2; continue; }
        if (verbatim) { if (src.startsWith('""', j)) { text += '"'; j += 2; continue; } if (ch === '"') break; }
        else { if (ch === "\\") { text += src.slice(j, j + 2); j += 2; continue; } if (ch === '"') break; }
        text += ch; j++;
      }
      out.push({ text, at: start }); i = j + 1; continue;
    }
    i++;
  }
  return out;
}

// A value in a C# literal ({0}), a Swift one (\(...)) or a key, all read as {}.
const norm = (text: string): string => text.replace(/\\\([^)]*\)/g, "{}").replace(/\{\d?\}/g, "{}").replace(/\\"/g, '"').trim();
const sentence = (text: string): boolean => text.length > 12 && text.includes(" ") && /[a-z]{3}/.test(text);

/** Files whose every sentence can reach the operator (exceptions and lines about the T-bar and its slider helper). */
const WHOLE_FILES = ["tourbox/bridge/StudioFader.cs", "tourbox/bridge/VendorTBar.cs", "tourbox/bridge/NativeTBar.cs", "tourbox/macos/native/MacNativeTBar.cs", "tourbox/macos/host/HostSession.cs"];
/** Files with many other lines (self-tests, other controls): their sentences that name the T-bar, on a line that says them. */
const TBAR_FILES = ["tourbox/bridge/Program.cs", "tourbox/bridge/DeskActions.cs", "tourbox/bridge/Gamepad.cs", "tourbox/macos/host/Program.cs"];
/** The slider helpers (C++ and Swift): their sentences, which start with a capital (agy QA round 12). Their lower-case reasons
 *  ("native T-bar disabled or range changed") are guard details: the bridge and host say a translated sentence of their own
 *  for each case an operator can act on, and pass the reason on after it as it is. */
const HELPER_FILES = ["tourbox/native/NativeSlider.cpp", "tourbox/macos/native/AXSlider.swift", "tourbox/macos/native/Protocol.swift"];
const SAYS = /Console\.WriteLine\(|\bLog\(|\blog\(|Notes\.Add\(|const string|Exception\(|return /;
/** What makes a line in those files a T-bar line: the T-bar, the trigger that drives it, or the easy-mode holds that stand in
 *  for it (agy QA round 13: the easy-mode hold line named neither). */
/** The Mac host's --help text: the developer command line, started by Fadester Companion.app, never shown in the panel. */
const DEVELOPER_HELP = /^FadesterMacHost --/;
/** The Mac host's own tags, which the panel keeps as they are and translates what follows (PanelText.HostTag). */
const HOST_TAG = /^(?:(?:RESULT|REFUSED) [A-Za-z0-9.]+|DROPPED): /;
const ABOUT_TBAR = /t-bar|\btrigger\b|easy mode/i;

/** Sentences that stay English on purpose, each with why. Not T-bar lines an operator reads in normal use. */
const ENGLISH_ON_PURPOSE: Record<string, string> = {
  "actual (\\d+(?:\\.\\d+)?)": "a regular expression reading the helper's refusal, never shown",
  "Unknown Studio fader action:": "a programming error (an action id the dispatcher does not know)",
  "No manual sweep.": "an internal invariant (an ownership check with no throw open), never reached from a control",
  "Synthetic write failure.": "the self-tests' disk seam",
  "Synthetic removal failure.": "the self-tests' disk seam",
  "Synthetic look failure.": "the self-tests' disk seam",
  "write unconfirmed": "the slider helper's protocol word the bridge matches (the helper's own sentence, not this literal, is what an operator could see)",
  "prior write unconfirmed": "the slider helper's protocol word the bridge matches (as above)",
  "Native T-bar adapter is disposed.": "a programming error (a call after the adapter was disposed)",
  "Mac native slider requires macOS.": "a platform guard, never reached on a Mac",
  "Read-only session refuses every OBS mutation, including event broadcasts.": "the developer --read-only mode",
  "Read-only session refuses native slider moves.": "the developer --read-only mode",
  "Read-only session accepts status actions only.": "the developer --read-only mode",
  "Reconnect must be handled by the host.": "an internal invariant of the Mac host",
  "VJster: disabled in read-only mode.": "not a T-bar line (VJster, in the developer --read-only mode)",
  "VJster is disabled in Setup.": "not a T-bar line (VJster)",
  "PASS: dispatcher, Studio T-bar, game controller and {} mapped shortcuts. No live OBS commands sent.": "the bridge's --self-test summary",
  "Windows UI Automation 2 unavailable": "the helper's guard detail for a Windows component missing (an OS fault)",
  "OBS window no longer owned": "the helper's guard detail (OBS's window changed owner mid-call)",
  "WebSocket port does not belong uniquely to the requested OBS PID": "the Mac helper's guard detail (the host says tbListenerMatch's sentence for it)",
  "AXValue not settable": "the Mac helper's guard detail (an Accessibility attribute)",
  "{} was not sent: the T-bar goes only through Midi Fadester's requests on this connection.":
    "the one way in's guard on the Midi Fadester route and with the T-bar off (T-bar design v7, 4.2): no path there sends either request, so an operator never sees it; tests/companion-tbar-route.test.ts and the self-tests hold it",
  "Not a T-bar move.": "a programming error (a move outside Midi Fadester's ranges, which the fader never builds)",
  "Not a T-bar release.": "a programming error (a release outside Midi Fadester's ranges, which the fader never builds)",
  "OBS is still loading; the T-bar route is asked again on the next connection.":
    "an Offline: reason while OBS is still loading (obs-websocket's 207); the bridge connects again at once, as for its other Offline: reasons, which stay English",
  "OBS disconnected.": "the connection's own words for a dropped OBS (ObsConnection says the same), not a T-bar line"
};

const panel = read("tourbox/panel/PanelText.cs");
const mac = read("tourbox/macos/panel/PanelText.swift");
const sentences = keys(panel, /TbarSentenceKeys = \{([^}]*)\}/);
const prefixes = keys(panel, /TbarPrefixKeys = \{([^}]*)\}/);
const wholes = keys(panel, /TbarWholeKeys = \{([^}]*)\}/);
const readouts = keys(panel, /TbarReadoutKeys = \{([^}]*)\}/);
const outers = keys(panel, /TbarOuterKeys = \{([^}]*)\}/);
const all = [...sentences, ...prefixes, ...wholes, ...readouts, ...outers];

function shown(): Array<{ file: string; text: string }> {
  const out: Array<{ file: string; text: string }> = [];
  for (const file of [...WHOLE_FILES, ...TBAR_FILES, ...HELPER_FILES]) {
    const src = read(file);
    for (const { text, at } of literals(src)) {
      if (!sentence(text) || DEVELOPER_HELP.test(text.trim())) continue;
      // A helper's protocol reply ("ERR T-bar moved; actual ...") is read without its "ERR " (agy QA round 13).
      const words = HELPER_FILES.includes(file) ? text.replace(/^ERR /, "") : text;
      if (HELPER_FILES.includes(file) && !/^[A-Z]/.test(words)) continue;
      if (TBAR_FILES.includes(file)) {
        if (!ABOUT_TBAR.test(text)) continue;
        // The line it is on, and the one before (a call that starts a line above its text).
        const lineStart = src.lastIndexOf("\n", at) + 1, prevStart = src.lastIndexOf("\n", Math.max(0, lineStart - 2)) + 1;
        const lines = src.slice(prevStart, src.indexOf("\n", at));
        if (lines.includes("Check(") || !SAYS.test(lines)) continue;
      }
      out.push({ file, text: norm(words) });
    }
  }
  return out;
}

describe("Companion T-bar lines", () => {
  const catalog = generator.catalog();
  const english = all.map((key) => norm(catalog.get(key)?.[0] ?? ""));

  it("has all 13 languages for every T-bar line", () => {
    expect(generator.LOCALES).toHaveLength(13);
    for (const key of all) {
      const row = catalog.get(key);
      expect(row, key).toBeDefined();
      expect(row!.length, key).toBe(13);
      for (const [i, text] of row!.entries()) expect(text.trim().length, `${key} ${generator.LOCALES[i]}`).toBeGreaterThan(0);
    }
  });

  it("keeps every key's English in the sources (no key for a line nobody says)", () => {
    const said = [...WHOLE_FILES, ...TBAR_FILES, ...HELPER_FILES].flatMap((file) => literals(read(file)).map(({ text }) => norm(text))).filter((t) => t.length > 0);
    for (const [i, key] of all.entries()) {
      const words = english[i]!;
      expect(said.some((t) => t === words || t.includes(words) || (t.length > 5 && words.includes(t))), key).toBe(true);
    }
  });

  it("has a key for every T-bar sentence the sources can show, or says why it stays English", () => {
    // A line is covered when it is a key's English (or a piece of one), or when the keys it holds leave no words over: a short
    // key inside a longer line ("Preview to Program") does not cover the rest of it (agy QA round 13).
    const byLength = english.filter((words) => words.length > 0).sort((a, b) => b.length - a.length);
    const leftOver = (text: string): string => byLength.reduce((rest, words) => rest.split(words).join(" "), text.replace(HOST_TAG, ""));
    const missing = shown().filter(({ text }) => !(text in ENGLISH_ON_PURPOSE) &&
      !english.some((words) => text === words || words.includes(text)) && /[A-Za-z]{3}/.test(leftOver(text)));
    expect(missing).toEqual([]);
    // Every reason on the list still names a sentence the sources say.
    const texts = new Set(shown().map(({ text }) => text));
    for (const text of Object.keys(ENGLISH_ON_PURPOSE)) expect(texts.has(text), text).toBe(true);
  });

  it("translates the same lines on Windows and on the Mac", () => {
    expect(keys(mac, /tbarSentenceKeys = \[([^\]]*)\]/)).toEqual(sentences);
    expect(keys(mac, /tbarPrefixKeys = \[([^\]]*)\]/)).toEqual(prefixes);
    expect(keys(mac, /tbarWholeKeys = \[([^\]]*)\]/)).toEqual(wholes);
    expect(keys(mac, /tbarOuterKeys = \[([^\]]*)\]/)).toEqual(outers);
    expect(keys(mac, /tbarReadoutKeys = \[([^\]]*)\]/)).toEqual(readouts);
  });
});
