// SPDX-License-Identifier: GPL-2.0-or-later
// Every app text that names an OBS Studio or obs-websocket on-screen label names it in OBS's own words, in each of
// the suite's 13 languages: Fadester Companion (tourbox/panel/PanelText.cs, PanelExtraText.cs and
// tourbox/macos/panel/mac-strings.json), Fadester for OBS and VJster (<lang>.json of each plugin). OBS's words are the
// snapshot in tests/fixtures/obs-labels.json (OBS 33.0.1; see its _source). A text names a label when its English
// says the label in OBS's case ("Studio Mode", "Preview", "Tools → WebSocket Server Settings"); then every
// translation must hold that language's label. NOT_LABELS lists English texts that share a word with a label but mean
// something else; ABBREVIATED lists the short key, dial and Info Bar texts that shorten a label to fit.
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { HELP_OBS_LABELS, loadConfig, loadLocale, obsLabelDrift } from "../scripts/help/build-help.js";

const require = createRequire(import.meta.url);
const generator = require("../tourbox/macos/panel/make-strings.cjs") as { catalog(): Map<string, string[]>; LOCALES: string[] };
const ROOT = join(__dirname, "..");
const fixture = JSON.parse(readFileSync(join(__dirname, "fixtures", "obs-labels.json"), "utf8")) as { labels: Record<string, Record<string, string>> };
const LABELS = fixture.labels;
const LANGUAGES = ["en", "de", "es", "fr", "it", "ja", "ko", "nl", "pt-BR", "ru", "tr", "zh-CN", "zh-TW"] as const;
type Language = (typeof LANGUAGES)[number];
type Table = Map<string, Partial<Record<Language, string>>>;

function companion(): Table {
  const table: Table = new Map();
  for (const [key, row] of generator.catalog()) table.set(key, Object.fromEntries(generator.LOCALES.map((lang, i) => [lang, row[i]!])));
  return table;
}

function flatten(value: unknown, path: string, out: Map<string, string>): Map<string, string> {
  if (typeof value === "string") out.set(path, value);
  else if (value && typeof value === "object") for (const [key, inner] of Object.entries(value)) flatten(inner, path ? `${path}.${key}` : key, out);
  return out;
}

function plugin(folder: string): Table {
  const table: Table = new Map();
  for (const lang of LANGUAGES) {
    const file = join(ROOT, folder, `${lang.replace("-", "_")}.json`);
    for (const [key, text] of flatten(JSON.parse(readFileSync(file, "utf8")), "", new Map())) {
      if (key.endsWith("_comment")) continue;
      table.set(key, { ...table.get(key), [lang]: text });
    }
  }
  return table;
}

const CATALOGS: Record<string, Table> = {
  companion: companion(),
  plugin: plugin("io.github.jbrick2070.fadester-for-obs.sdPlugin"),
  vjster: plugin("com.jbrick2070.vjster.sdPlugin")
};

/** The labels found from their English words; longer labels first, so "Settings" is not found inside "WebSocket Server Settings". */
const FOUND_BY_ENGLISH = Object.keys(LABELS)
  .filter((key) => !["FadeTransition", "CutTransition"].includes(key)) // "Fade" and "Cut" are Fadester's own words too: see TRANSITION_NAMES.
  .sort((a, b) => LABELS[b]!.en!.length - LABELS[a]!.en!.length);

/**
 * OBS's Fade and Cut transitions, found where the English names them as transitions: "the Fade transition", "its Cut
 * transition", "with Cut or Transition", "a Fade among OBS's scene transitions". Fadester's own Fade and Cut keys
 * ("Cut", "Audio Fade") and the verb "fade" are Fadester's words, not these.
 */
const TRANSITION_NAMES: Array<[RegExp, string]> = [
  [/(?<![\p{L}-])Fade (?:transition|among\b)/u, "FadeTransition"],
  [/(?<![\p{L}-])Cut (?:transition|or Transition\b)/u, "CutTransition"]
];

/** App texts that are one of OBS's own labels, as in a picture of OBS's window or OBS's transition list: the whole text is the label. */
const NAMED: Array<{ at: string; obs: string; exact?: boolean }> = [
  { at: "companion:obsUiFade", obs: "FadeTransition", exact: true },
  { at: "companion:obsUiStudio", obs: "Basic.TogglePreviewProgramMode", exact: true },
  { at: "companion:obsUiTools", obs: "Basic.MainMenu.Tools", exact: true },
  { at: "companion:obsUiWsSettings", obs: "OBSWebSocket.Settings.DialogTitle", exact: true },
  { at: "companion:obsUiEnable", obs: "OBSWebSocket.Settings.ServerEnable", exact: true },
  { at: "companion:obsUiAuth", obs: "OBSWebSocket.Settings.AuthRequired", exact: true },
  { at: "companion:obsUiConnectInfo", obs: "OBSWebSocket.Settings.ShowConnectInfo", exact: true },
  { at: "plugin:Localization.pi.transitionCut", obs: "CutTransition", exact: true } // the Transition list's entry for OBS's Cut
];

/** English texts with a label's words that are not OBS's label. */
const NOT_LABELS: Record<string, { obs: string[]; why: string }> = {
  "companion:obsReady": { obs: ["Basic.Main.Scenes"], why: "“Scenes found: 3” counts scenes" },
  "companion:obsConnected": { obs: ["Basic.Main.Scenes"], why: "“Scenes found: 3” counts scenes" },
  "companion:cueTitle": { obs: ["StudioMode.Preview"], why: "the step's title, “Try Preview”, says what to do, in the step's own words" },
  "companion:cueHint": { obs: ["Basic.Main.Controls"], why: "the Companion's own Controls light" },
  "companion:macCueHint": { obs: ["Basic.Main.Controls"], why: "the Companion's own Controls light" },
  "companion:stopped": { obs: ["Basic.Main.Controls"], why: "the Companion's own controls" },
  "companion:autoStarted": { obs: ["Basic.Main.Controls"], why: "the Companion's own controls" },
  "companion:liCtlOn": { obs: ["Basic.Main.Controls"], why: "the Companion's own Controls light" },
  "companion:liCtlOff": { obs: ["Basic.Main.Controls"], why: "the Companion's own Controls light" },
  "companion:liCtlWaiting": { obs: ["Basic.Main.Controls"], why: "the Companion's own Controls light" },
  "companion:dgArmed": { obs: ["Basic.Main.Controls"], why: "the Companion's own Controls light" },
  "companion:macLiCtlStarting": { obs: ["Basic.Main.Controls"], why: "the Companion's own Controls light" },
  "companion:macHostStopped": { obs: ["Basic.Main.Controls"], why: "the Companion's own controls" },
  "companion:macHostStoppedReason": { obs: ["Basic.Main.Controls"], why: "the Companion's own controls" },
  "companion:signInSettings": { obs: ["Settings"], why: "Windows Settings" },
  "companion:macAxBanner": { obs: ["Settings"], why: "macOS System Settings" },
  "companion:macAxEnableMsg": { obs: ["Settings"], why: "macOS System Settings" },
  "companion:macAxHint": { obs: ["Settings"], why: "macOS System Settings" },
  "companion:macLoginApprove": { obs: ["Settings"], why: "macOS System Settings" },
  "plugin:Localization.pi.sliderPermission": { obs: ["Settings"], why: "macOS System Settings" },
  "plugin:Localization.pi.chkFixMacAx": { obs: ["Settings"], why: "macOS System Settings" },
  "plugin:Localization.pi.footerConnected": { obs: ["Settings"], why: "the inspector's own settings link" },
  "plugin:Localization.pi.footerNotConnected": { obs: ["Settings"], why: "the inspector's own settings link" }
};

/**
 * Short texts on a 72-px key, a dial's touch strip or the Neo Info Bar that shorten OBS's label to fit. `short` is the
 * shortened label as the text says it: the start of OBS's words cut with a full stop (Voorvert. for Voorvertoning), or
 * one of OBS's words on its own (previa for Vista previa; in Russian with its ending, Студия for Режим студии).
 */
const ABBREVIATED: Record<string, { short: string; where: "key cell" | "key title" | "touch strip" | "Neo Info Bar" }> = {
  "plugin:Localization.cellPreview:nl": { short: "Voorvert.", where: "key cell" },
  "plugin:Localization.cellPreview:pt-BR": { short: "Pré-vis.", where: "key cell" },
  "plugin:Localization.cellPreview:ru": { short: "Предпр.", where: "key cell" },
  "plugin:Localization.sceneOpPreview:nl": { short: "Voorvert.", where: "key title" },
  "plugin:Localization.sceneOpPreview:pt-BR": { short: "Pré-vis.", where: "key title" },
  "plugin:Localization.sceneOpPreview:ru": { short: "Предпр.", where: "key title" },
  "plugin:Localization.mixerChoosePreview:es": { short: "previa", where: "touch strip" },
  "plugin:Localization.mixerChoosePreview:nl": { short: "voorvert.", where: "touch strip" },
  "plugin:Localization.mixerChoosePreview:pt-BR": { short: "pré-vis.", where: "touch strip" },
  "plugin:Localization.mixerChoosePreview:ru": { short: "предпр.", where: "touch strip" },
  "plugin:Localization.mixerAutoQueue:es": { short: "previa", where: "touch strip" },
  "plugin:Localization.mixerAutoQueue:ru": { short: "предпр.", where: "touch strip" },
  "plugin:Localization.infobarStudioOff:it": { short: "Studio", where: "Neo Info Bar" },
  "plugin:Localization.infobarStudioOff:ru": { short: "Студия", where: "Neo Info Bar" },
  "plugin:Localization.infobarStudioOff:tr": { short: "Stüdyo", where: "Neo Info Bar" }
};

const normal = (text: string): string => text.replace(/[’‘]/g, "'").replace(/[“”«»„]/g, '"').toLowerCase();

/** `short` shortens `label`: its start cut with a full stop (at least 3 letters), or one of its words (in Russian, with any ending). */
function shortens(short: string, label: string, lang: Language): boolean {
  const cut = /\.$/.test(short) ? normal(short.slice(0, -1)) : "";
  if (cut.length >= 3 && normal(label).startsWith(cut) && cut !== normal(label)) return true;
  if (cut) return false;
  return normal(label).split(/\s+/).some((word) => word === normal(short) || (lang === "ru" && russian(word).test(normal(short))));
}

/**
 * Preview and Program are short, everyday words in some languages (输出 is also "output", プログラム "program", Program in
 * Turkish), so there a text holds the label only where it stands as a label: in quotes, brackets or bold, as the whole
 * text or before a colon, or next to the other of the two (预览到输出, プレビューをプログラムへ).
 */
const IN_CONTEXT: Partial<Record<Language, string[]>> = Object.fromEntries(
  (["ja", "ko", "tr", "zh-CN", "zh-TW"] as const).map((lang) => [lang, ["StudioMode.Program"]])
);
const PAIR: Record<string, string> = { "StudioMode.Preview": "StudioMode.Program", "StudioMode.Program": "StudioMode.Preview" };
/** Words that make Program the pane: "Program scene" (输出场景, プログラムのシーン, 프로그램 장면, Program sahnesi) and "to Program" (到输出, プログラムへ, 프로그램으로, Program'a). */
const PANE_BEFORE = /(?:到|至|入)$/;
const PANE_AFTER = /^(?:\s?(?:场景|場景|のシーン|シーン|장면|sahne)|へ|に|으로|로|'[a-zğüşıöç]+)/u;

function inContext(text: string, obs: string, lang: Language): boolean {
  const label = LABELS[obs]![lang]!, other = LABELS[PAIR[obs]!]![lang]!;
  if (text.trim() === label) return true;
  for (let at = text.indexOf(label); at >= 0; at = text.indexOf(label, at + 1)) {
    const before = text.slice(Math.max(0, at - 8), at), after = text.slice(at + label.length, at + label.length + 8);
    if (/[「『“"'‘«*(（[]$/.test(before) || /^[」』”"'’»*)）\]]/.test(after) || /^\s?[:：]/.test(after)) return true;
    if (PANE_BEFORE.test(before) || PANE_AFTER.test(after)) return true;
    // The other label in the same sentence: "Preview changes and Program stays".
    const start = Math.max(...[...".。!！?？;；"].map((stop) => text.lastIndexOf(stop, at))) + 1;
    const ends = [...".。!！?？;；"].map((stop) => text.indexOf(stop, at)).filter((end) => end >= 0);
    if (text.slice(start, ends.length ? Math.min(...ends) : text.length).includes(other)) return true;
  }
  return false;
}

/** "Fade" or "Cut" in brackets after OBS's own word for it: OBS shows only its own word. */
const GLOSS = /[(（]\s*(?:Fade|Cut)\s*[)）]/;

const SEPARATOR = /[\s\-‐]/;
const LETTER = /[\p{Script=Latin}\p{Script=Cyrillic}]/u;

/** A label with its spaces and hyphens moved or dropped (Studiomodus for Studio-Modus, 미리 보기 for 미리보기): it must be OBS's spelling. */
function misspelt(text: string, lang: Language): string[] {
  const found: string[] = [];
  for (const [obs, words] of Object.entries(LABELS)) {
    const label = words[lang]!;
    const chars = [...label];
    if (chars.filter((char) => !SEPARATOR.test(char)).length < 2) continue;
    // A space or hyphen may be dropped where OBS has one, or added between two scripts or inside Chinese, Japanese or
    // Korean words (WebSocket サーバー, 미리 보기); never inside a word of Latin or Cyrillic letters (источник и is not Источники).
    let pattern = "";
    chars.forEach((char, i) => {
      if (SEPARATOR.test(char)) { pattern += "[\\s\\-‐]?"; return; }
      const previous = chars[i - 1];
      if (previous && !SEPARATOR.test(previous) && !(LETTER.test(previous) && LETTER.test(char))) pattern += "[\\s\\-‐]?";
      pattern += char.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    });
    const loose = new RegExp(`(?<![\\p{Script=Latin}\\p{Script=Cyrillic}])${pattern}(?![\\p{Script=Latin}\\p{Script=Cyrillic}])`, "giu");
    for (const match of text.matchAll(loose)) if (normal(match[0]) !== normal(label)) found.push(`"${match[0]}" for ${obs} "${label}"`);
  }
  return found;
}

/** Russian declines a label in a sentence (Передача → в Передачу, Режим студии → в режиме студии): each word may change its ending. */
function russian(label: string): RegExp {
  const words = normal(label).split(/\s+/).map((word) => word.replace(/[аяоеыийь]$/u, "").replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "[а-яё]{0,3}");
  return new RegExp(`(?<![а-яё])${words.join("\\s+")}(?![а-яё])`, "u");
}

/** The label as whole words: "Überblenden" does not hold "Überblende" (CJK words have no spaces, so there only the characters count). */
function holds(text: string, label: string, lang: Language): boolean {
  const words = normal(label).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  if (new RegExp(`(?<![\\p{Script=Latin}\\p{Script=Cyrillic}])${words}(?![\\p{Script=Latin}\\p{Script=Cyrillic}])`, "u").test(normal(text))) return true;
  return lang === "ru" && russian(label).test(normal(text));
}

function englishLabels(english: string): string[] {
  let bare = english;
  const found: string[] = [];
  for (const key of FOUND_BY_ENGLISH) {
    const label = LABELS[key]!.en!;
    const words = new RegExp(`(?<![\\p{L}-])${label.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?![\\p{L}-])`, "gu");
    if (!words.test(bare)) continue;
    found.push(key);
    bare = bare.replace(words, (match) => " ".repeat(match.length));
  }
  return found;
}

interface Use { at: string; lang: Language; obs: string; text: string; exact: boolean }

function uses(): Use[] {
  const all: Use[] = [];
  for (const [name, table] of Object.entries(CATALOGS)) {
    for (const [key, row] of table) {
      const at = `${name}:${key}`;
      const english = row.en;
      if (!english) continue;
      const named = NAMED.filter((entry) => entry.at === at);
      const transitions = TRANSITION_NAMES.filter(([words]) => words.test(english)).map(([, obs]) => obs);
      const keys = new Set([...englishLabels(english).filter((obs) => !NOT_LABELS[at]?.obs.includes(obs)), ...transitions, ...named.map((entry) => entry.obs)]);
      for (const obs of keys) {
        const exact = named.some((entry) => entry.obs === obs && entry.exact);
        for (const lang of LANGUAGES) {
          const text = row[lang];
          // A plugin language file without the key shows the English text, which holds the English label.
          if (text !== undefined) all.push({ at, lang, obs, text, exact });
        }
      }
    }
  }
  return all;
}

describe("OBS's on-screen labels in the apps' texts", () => {
  const found = uses();

  it("snapshots OBS's words for all 13 languages", () => {
    for (const [key, words] of Object.entries(LABELS)) {
      expect(Object.keys(words).sort(), key).toEqual([...LANGUAGES].sort());
      for (const text of Object.values(words)) expect(text, key).not.toMatch(/&|^\s|\s$/);
    }
  });

  it("finds the texts that name OBS's labels", () => {
    const at = new Set(found.map((use) => use.at));
    // A few that must be found: a picture of OBS's window, a sentence, an Info Bar text.
    for (const key of ["companion:obsUiWsSettings", "companion:sceneSummary", "companion:obsNoAnswer", "plugin:Localization.statusUnreachable", "plugin:Localization.pi.transitionLabel"]) expect(at, key).toContain(key);
    // OBS's Fade and Cut, where they are named as transitions; never Fadester's own Cut key or Audio Fade.
    const transition = (key: string, obs: string): boolean => found.some((use) => use.at === key && use.obs === obs);
    for (const key of ["companion:connectHint", "companion:showStudioHint", "plugin:Localization.pi.sliderTransition", "plugin:Localization.pi.chkItemFade", "plugin:Localization.pi.chkFixFade"]) expect(transition(key, "FadeTransition"), key).toBe(true);
    for (const key of ["plugin:Localization.errorNoCutTransition", "plugin:Localization.pi.layoutLineSceneStudio", "plugin:Localization.pi.transitionCut"]) expect(transition(key, "CutTransition"), key).toBe(true);
    for (const key of ["plugin:Localization.sceneOpCut", "plugin:Localization.fadeTitle", "plugin:Localization.pi.opCut", "companion:mixTitle"]) expect(found.some((use) => use.at === key && /Transition$/.test(use.obs)), key).toBe(false);
    for (const key of [...Object.keys(NOT_LABELS), ...NAMED.map((entry) => entry.at), ...Object.keys(ABBREVIATED).map((key) => key.replace(/:[^:]+$/, ""))]) {
      const [name, ...rest] = key.split(":");
      expect(CATALOGS[name!]!.has(rest.join(":")), `${key} is not an app text any more`).toBe(true);
    }
  });

  it("names every OBS label in OBS's own words, in every language", () => {
    const wrong: string[] = [];
    for (const use of found) {
      if (ABBREVIATED[`${use.at}:${use.lang}`]) continue;
      const label = LABELS[use.obs]![use.lang]!;
      const ok = use.exact ? normal(use.text) === normal(label) : holds(use.text, label, use.lang);
      if (!ok) wrong.push(`${use.lang} ${use.at} names OBS's ${use.obs} "${label}"${use.exact ? " exactly" : ""}: ${use.text}`);
      else if (!use.exact && IN_CONTEXT[use.lang]?.includes(use.obs) && !inContext(use.text, use.obs, use.lang)) {
        wrong.push(`${use.lang} ${use.at} has OBS's ${use.obs} "${label}" only as an ordinary word: quote it, or put it beside "${LABELS[PAIR[use.obs]!]![use.lang]}": ${use.text}`);
      }
    }
    expect(wrong.join("\n")).toBe("");
  });

  it("spells OBS's labels as OBS does and adds no English gloss, in every app text", () => {
    const wrong: string[] = [];
    for (const [name, table] of Object.entries(CATALOGS)) {
      for (const [key, row] of table) {
        for (const lang of LANGUAGES) {
          const text = row[lang];
          if (text === undefined || lang === "en") continue;
          if (GLOSS.test(text)) wrong.push(`${lang} ${name}:${key} glosses a transition in English: ${text}`);
          for (const problem of misspelt(text, lang)) wrong.push(`${lang} ${name}:${key} writes ${problem}: ${text}`);
        }
      }
    }
    expect(wrong.join("\n")).toBe("");
  });

  it("holds the help's ui.obs… words to the same snapshot", () => {
    for (const obs of Object.values(HELP_OBS_LABELS)) expect(LABELS, obs).toHaveProperty([obs]);
    expect(loadConfig().languages.slice().sort()).toEqual([...LANGUAGES].sort());
    for (const lang of LANGUAGES) expect(obsLabelDrift(lang, (loadLocale(lang).ui ?? {}) as Record<string, unknown>), lang).toEqual([]);
    expect(obsLabelDrift("ko", { obsTransition: "전환" })).toEqual([`ko: ui.obsTransition is "전환", but OBS says "화면 전환" (Transition)`]);
    expect(obsLabelDrift("en", { obsNew: "New" })).toEqual(["en: ui.obsNew has no OBS key in HELP_OBS_LABELS"]);
  });

  it("keeps every shortened label a real shortening of OBS's words", () => {
    for (const [key, { short }] of Object.entries(ABBREVIATED)) {
      const lang = key.slice(key.lastIndexOf(":") + 1) as Language, at = key.slice(0, key.lastIndexOf(":"));
      const uses = found.filter((use) => use.at === at && use.lang === lang);
      expect(uses.length, `${key} names no OBS label any more`).toBeGreaterThan(0);
      for (const use of uses) {
        const label = LABELS[use.obs]![lang]!;
        expect(normal(use.text), key).toContain(normal(short));
        expect(shortens(short, label, lang), `${key}: "${short}" is not a shortening of "${label}"`).toBe(true);
      }
    }
    expect(shortens("Voorvert.", "Voorvertoning", "nl")).toBe(true);
    expect(shortens("Студия", "Режим студии", "ru")).toBe(true);
    expect(shortens("PGM", "プログラム", "ja")).toBe(false);
    expect(shortens("Vorsch", "Vorschau", "de")).toBe(false);
  });

  it("tells a label from an ordinary word where the label is a short, everyday word", () => {
    expect(inContext("始终跟随输出", "StudioMode.Program", "zh-CN")).toBe(false);
    expect(inContext("预览应切换而输出保持不变", "StudioMode.Program", "zh-CN")).toBe(true);
    expect(misspelt("Выберите источник и фильтр", "ru")).toEqual([]);
    expect(misspelt("미리 보기가 바뀝니다", "ko")).toEqual([`"미리 보기" for StudioMode.Preview "미리보기"`]);
    expect(inContext("预览与输出相同", "StudioMode.Program", "zh-CN")).toBe(true);
    expect(inContext("「展示」保持不變", "StudioMode.Program", "zh-TW")).toBe(true);
    expect(misspelt("Den Studiomodus einschalten", "de")).toEqual([`"Studiomodus" for Basic.TogglePreviewProgramMode "Studio-Modus"`]);
    expect(misspelt("Den Studio-Modus einschalten", "de")).toEqual([]);
  });
});

/** The quick starts and the store listing in each language: docs/quickstart/<lang>.md, docs/quickstart/companion/<lang>.md, tourbox/store/LISTING-translations.md. */
function documents(): Array<{ where: string; lang: Language; kind: "plugin" | "companion" | "listing"; text: string }> {
  const docs: Array<{ where: string; lang: Language; kind: "plugin" | "companion" | "listing"; text: string }> = [];
  const listing = readFileSync(join(ROOT, "tourbox", "store", "LISTING-translations.md"), "utf8").replace(/\r\n/g, "\n");
  for (const lang of LANGUAGES.filter((code) => code !== "en")) {
    for (const [kind, file] of [["plugin", `docs/quickstart/${lang}.md`], ["companion", `docs/quickstart/companion/${lang}.md`]] as const) {
      docs.push({ where: file, lang, kind, text: readFileSync(join(ROOT, file), "utf8").replace(/\r\n/g, "\n") });
    }
    const heading = new RegExp(`^## .*\\(${lang}\\)$`, "m").exec(listing);
    expect(heading, `LISTING-translations.md has no ${lang} section`).not.toBeNull();
    const rest = listing.slice(heading!.index + heading![0].length);
    const end = rest.search(/^## /m);
    docs.push({ where: `tourbox/store/LISTING-translations.md (${lang})`, lang, kind: "listing", text: end < 0 ? rest : rest.slice(0, end) });
  }
  return docs;
}

describe("OBS's on-screen labels in the quick starts and the store listing", () => {
  const docs = documents();
  const label = (obs: string, lang: Language): string => LABELS[obs]![lang]!;
  const count = (text: string, words: string): number => normal(text).split(normal(words)).length - 1;

  it("names the path to OBS's WebSocket settings in OBS's words", () => {
    const wrong: string[] = [];
    for (const { where, lang, text } of docs) {
      const tools = label("Basic.MainMenu.Tools", lang), dialog = label("OBSWebSocket.Settings.DialogTitle", lang);
      const options = ["OBSWebSocket.Settings.ServerEnable", "OBSWebSocket.Settings.AuthRequired", "OBSWebSocket.Settings.ShowConnectInfo"].map((obs) => label(obs, lang));
      let paths = 0;
      for (let at = text.indexOf("→"); at >= 0; at = text.indexOf("→", at + 1)) {
        const after = text.slice(at + 1).replace(/^\s*[「“"]?/, "");
        if (!/^[^→\n*)）]{0,40}WebSocket/.test(after)) continue;
        paths++;
        const before = text.slice(Math.max(0, at - 40), at).replace(/[\s」”"*]*$/, "");
        if (!before.endsWith(tools)) wrong.push(`${where}: "${before.slice(-tools.length - 4)} →" is not OBS's "${tools} →"`);
        if (!after.startsWith(dialog)) wrong.push(`${where}: "→ ${after.slice(0, dialog.length + 4)}" is not OBS's "${dialog}"`);
        const next = /^\s*[」”"]?\s*→\s*[「“"]?/.exec(after.slice(dialog.length));
        if (next && !options.some((option) => after.slice(dialog.length + next[0].length).startsWith(option))) wrong.push(`${where}: after "${dialog} →" comes none of ${options.join(", ")}`);
      }
      if (!paths) wrong.push(`${where}: names no path to OBS's ${dialog}`);
    }
    expect(wrong.join("\n")).toBe("");
  });

  it("names each OBS option the Companion quick start asks for, in OBS's words", () => {
    for (const { where, lang, text } of docs.filter((doc) => doc.kind === "companion")) {
      const paths = count(text, `**${label("Basic.MainMenu.Tools", lang)} → ${label("OBSWebSocket.Settings.DialogTitle", lang)}**`);
      expect(paths, where).toBeGreaterThan(0);
      // Each time it opens the WebSocket settings, it turns on the server and keeps authentication on.
      expect(count(text, `**${label("OBSWebSocket.Settings.ServerEnable", lang)}**`), `${where}: ${label("OBSWebSocket.Settings.ServerEnable", lang)}`).toBe(paths);
      expect(count(text, `**${label("OBSWebSocket.Settings.AuthRequired", lang)}**`), `${where}: ${label("OBSWebSocket.Settings.AuthRequired", lang)}`).toBe(paths);
      expect(normal(text), `${where}: ${label("Basic.TogglePreviewProgramMode", lang)}`).toContain(normal(`**${label("Basic.TogglePreviewProgramMode", lang)}**`));
      expect(text, `${where}: ${label("FadeTransition", lang)}`).toContain(`**${label("FadeTransition", lang)}**`);
    }
  });

  it("spells OBS's labels as OBS does and adds no English gloss", () => {
    const wrong: string[] = [];
    for (const { where, lang, text } of docs) {
      if (GLOSS.test(text)) wrong.push(`${where} glosses a transition in English: ${GLOSS.exec(text)![0]}`);
      for (const problem of misspelt(text, lang)) wrong.push(`${where} writes ${problem}`);
    }
    expect(wrong.join("\n")).toBe("");
  });
});
