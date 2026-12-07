// SPDX-License-Identifier: GPL-2.0-or-later
// Every app text that names an OBS Studio, obs-websocket or obs-browser on-screen label names it in OBS's own words,
// in each of the suite's 13 languages: Fadester Companion (tourbox/panel/PanelText.cs, PanelExtraText.cs,
// tourbox/macos/panel/mac-strings.json and the TourBox preset's labels, tourbox/presets/map.json + locales.json),
// Fadester for OBS and VJster (<lang>.json of each plugin), the quick starts (docs/quickstart/**) and the store listing
// (tourbox/store/LISTING-translations.md). OBS's words are the snapshot in tests/fixtures/obs-labels.json (OBS 33.0.1;
// see its _source and _quirks). A text names a label when its English says the label in OBS's case ("Studio Mode",
// "Preview", "PROGRAM", "Tools → WebSocket Server Settings", "the Fade transition", "a Browser source"); then every
// translation must hold that language's label, in OBS's case. NOT_LABELS lists English texts that share a word with a
// label but mean something else; ABBREVIATED lists the short key, dial and Info Bar texts that shorten a label to fit.
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { HELP_OBS_LABELS, loadConfig, loadLocale, obsLabelDrift } from "../scripts/help/build-help.js";
import { fitsBox, textWidth } from "../packages/streamdeck-fadester-shared/src/text-fit.js";

const require = createRequire(import.meta.url);
const generator = require("../tourbox/macos/panel/make-strings.cjs") as { catalog(): Map<string, string[]>; LOCALES: string[] };
const ROOT = join(__dirname, "..");
const fixture = JSON.parse(readFileSync(join(__dirname, "fixtures", "obs-labels.json"), "utf8")) as { labels: Record<string, Record<string, string>> };
const LABELS = fixture.labels;
const LANGUAGES = ["en", "de", "es", "fr", "it", "ja", "ko", "nl", "pt-BR", "ru", "tr", "zh-CN", "zh-TW"] as const;
type Language = (typeof LANGUAGES)[number];
type Table = Map<string, Partial<Record<Language, string>>>;
const read = (file: string): string => readFileSync(join(ROOT, file), "utf8").replace(/\r\n/g, "\n");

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
    for (const [key, text] of flatten(JSON.parse(read(`${folder}/${lang.replace("-", "_")}.json`)), "", new Map())) {
      if (key.endsWith("_comment")) continue;
      table.set(key, { ...table.get(key), [lang]: text });
    }
  }
  return table;
}

/** The TourBox preset's labels (TourBox Console, the Companion's Control Map, the help's "Every TourBox control"): English in map.json, the rest in locales.json. */
function tourboxPreset(): Table {
  const table: Table = new Map();
  for (const match of read("tourbox/presets/map.json").matchAll(/"action":"([^"]+)","label":"([^"]+)"/g)) table.set(match[1]!, { en: match[2]! });
  const locales = JSON.parse(read("tourbox/presets/locales.json")) as Record<string, Record<string, unknown>>;
  for (const [lang, labels] of Object.entries(locales)) {
    for (const [key, text] of Object.entries(labels)) if (typeof text === "string" && table.has(key)) table.set(key, { ...table.get(key), [lang]: text });
  }
  return table;
}

/** The installers' own texts: English in FadesterSuite.iss and FadesterCompanion.iss (en.Key=), the rest in installer/lang/<lang>.isl. */
function installer(): Table {
  const table: Table = new Map();
  const custom = (file: string): Array<[string, string]> => {
    const out: Array<[string, string]> = [];
    let inside = false;
    for (const line of read(file).split(/\n/)) {
      if (/^\s*\[/.test(line)) { inside = /^\s*\[CustomMessages\]/i.test(line); continue; }
      const match = inside && !/^\s*;/.test(line) ? /^\s*([A-Za-z0-9_.]+)=(.*)$/.exec(line) : null;
      if (match) out.push([match[1]!, match[2]!]);
    }
    return out;
  };
  for (const file of ["installer/FadesterSuite.iss", "installer/FadesterCompanion.iss"]) {
    for (const [key, text] of custom(file)) if (key.startsWith("en.")) table.set(key.slice(3), { en: text });
  }
  for (const lang of LANGUAGES.filter((code) => code !== "en")) {
    for (const [key, text] of custom(`installer/lang/${lang}.isl`)) if (table.has(key)) table.set(key, { ...table.get(key), [lang]: text });
  }
  return table;
}

/** The VJster OBS page's own words (vjster-page/src/page-text.ts), by language block. */
function vjsterPage(): Table {
  const table: Table = new Map();
  const source = read("vjster-page/src/page-text.ts");
  for (const block of source.matchAll(/^ {2}([a-z]{2}(?:_[A-Z]{2})?): \{([\s\S]*?)^ {2}\}/gm)) {
    const lang = block[1]!.replace("_", "-") as Language;
    if (!LANGUAGES.includes(lang)) continue;
    for (const entry of block[2]!.matchAll(/^\s*(\w+): "((?:[^"\\]|\\.)*)"/gm)) table.set(entry[1]!, { ...table.get(entry[1]!), [lang]: JSON.parse(`"${entry[2]}"`) as string });
  }
  return table;
}

const CATALOGS: Record<string, Table> = {
  companion: companion(),
  plugin: plugin("io.github.jbrick2070.fadester-for-obs.sdPlugin"),
  vjster: plugin("com.jbrick2070.vjster.sdPlugin"),
  "tourbox-preset": tourboxPreset(),
  installer: installer(),
  "vjster-page": vjsterPage()
};

/** Labels whose English word is also an everyday word or one of Fadester's own (Fade, Cut, Browser): found only by PHRASES. */
const BY_PHRASE_ONLY = ["FadeTransition", "CutTransition", "BrowserSource", "LocalFile", "Basic.MainMenu.File.Exit"];

/** The labels found from their English words; longer labels first, so "Settings" is not found inside "WebSocket Server Settings". */
const FOUND_BY_ENGLISH = Object.keys(LABELS)
  .filter((key) => !BY_PHRASE_ONLY.includes(key))
  .sort((a, b) => LABELS[b]!.en!.length - LABELS[a]!.en!.length);

/**
 * OBS's Fade and Cut transitions where the English names them as transitions ("the Fade transition", "its Cut
 * transition", "with Cut or Transition", "a Fade among OBS's scene transitions"), and OBS's Browser source and its Local
 * file box. Fadester's own Fade and Cut keys ("Cut", "Audio Fade") and the verb "fade" are Fadester's words, not these.
 */
const PHRASES: Array<[RegExp, string]> = [
  [/(?<![\p{L}-])Fade (?:transition|among\b)/u, "FadeTransition"],
  [/(?<![\p{L}-])Cut (?:transition|or Transition\b)/u, "CutTransition"],
  // "a Browser Source", "Copy OBS Browser Source URL": the source type in OBS's Add list, wherever a text names it (agy owner QA, 6)
  [/(?<![\p{L}-])Browser [Ss]ource/u, "BrowserSource"],
  [/(?<![\p{L}-])Local file\b/u, "LocalFile"],
  [/(?<![\p{L}-])File > Exit\b/u, "Basic.MainMenu.File.Exit"]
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
  "companion:cueHint": { obs: ["Basic.Main.Controls"], why: "the Companion's own Controls light" },
  "companion:macCueHint": { obs: ["Basic.Main.Controls"], why: "the Companion's own Controls light" },
  "companion:macCueHintStore": { obs: ["Basic.Main.Controls"], why: "the Companion's own Controls light (Mac App Store edition)" },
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

type Where = "key cell" | "key title" | "touch strip" | "Neo Info Bar" | "key and dial strip";

/**
 * Short texts on a 72-px key, a dial's touch strip, the Neo Info Bar or a TourBox label that shorten OBS's label to
 * fit. `shorts` holds each shortened label as the text says it: the start of OBS's words cut with a full stop
 * (Voorvert. for Voorvertoning), or one of OBS's words on its own (previa for Vista previa; in Russian with its case
 * ending).
 */
const ABBREVIATED: Record<string, { shorts: Record<string, string>; where: Where }> = {
  "plugin:Localization.cellPreview:nl": { shorts: { "StudioMode.Preview": "Voorvert." }, where: "key cell" },
  "plugin:Localization.cellPreview:pt-BR": { shorts: { "StudioMode.Preview": "Pré-vis." }, where: "key cell" },
  "plugin:Localization.cellPreview:ru": { shorts: { "StudioMode.Preview": "Предпр." }, where: "key cell" },
  "plugin:Localization.sceneOpPreview:nl": { shorts: { "StudioMode.Preview": "Voorvert." }, where: "key title" },
  "plugin:Localization.sceneOpPreview:pt-BR": { shorts: { "StudioMode.Preview": "Pré-vis." }, where: "key title" },
  "plugin:Localization.sceneOpPreview:ru": { shorts: { "StudioMode.Preview": "Предпр." }, where: "key title" },
  "plugin:Localization.mixerChoosePreview:es": { shorts: { "StudioMode.Preview": "previa" }, where: "touch strip" },
  "plugin:Localization.mixerChoosePreview:nl": { shorts: { "StudioMode.Preview": "voorvert." }, where: "touch strip" },
  "plugin:Localization.mixerChoosePreview:pt-BR": { shorts: { "StudioMode.Preview": "pré-vis." }, where: "touch strip" },
  "plugin:Localization.mixerChoosePreview:ru": { shorts: { "StudioMode.Preview": "предпр." }, where: "touch strip" },
  "plugin:Localization.mixerAutoQueue:ru": { shorts: { "StudioMode.Preview": "предпр." }, where: "touch strip" },
  "plugin:Localization.mixerNext:pt-BR": { shorts: { "StudioMode.Preview": "PRÉ-VIS." }, where: "key and dial strip" },
  "plugin:Localization.infobarPreview:es": { shorts: { "StudioMode.Preview": "PREVIA" }, where: "Neo Info Bar" },
  "plugin:Localization.infobarPreview:nl": { shorts: { "StudioMode.Preview": "VOORVERT." }, where: "Neo Info Bar" },
  "plugin:Localization.infobarPreview:pt-BR": { shorts: { "StudioMode.Preview": "PRÉ-VIS." }, where: "Neo Info Bar" },
  // OBS's full words do not fit beside the scene on the Neo Info Bar in these three (tests/deck-fit.test.ts).
  "plugin:Localization.infobarStudioOff:it": { shorts: { "Basic.TogglePreviewProgramMode": "Studio" }, where: "Neo Info Bar" },
  "plugin:Localization.infobarStudioOff:ru": { shorts: { "Basic.TogglePreviewProgramMode": "Студия" }, where: "Neo Info Bar" },
  // tr overflows by only 0.2 px ("ÖNİZLEME  Stüdyo Modu kapalı" measures 220.2 px against 220): a change to text-fit.ts's
  // width table may flip it, and then this test asks for OBS's full "Stüdyo Modu kapalı".
  "plugin:Localization.infobarStudioOff:tr": { shorts: { "Basic.TogglePreviewProgramMode": "Stüdyo" }, where: "Neo Info Bar" }
};

/**
 * Whether a text fits where the deck draws it, by tests/deck-fit.test.ts's own boxes and rules: a squeezable line
 * (fitsBox) for keys and dial strips, the device's own unsqueezed font (textWidth) on the Neo Info Bar, and each text
 * together with the words drawn beside it (the scene subtitle's role, the Info Bar's scene).
 */
const DRAWN: Record<string, (text: string, lang: Language) => boolean> = {
  cellPreview: (text) => fitsBox(text, 12, 62),
  mixerChoosePreview: (text) => fitsBox(text, 11, 80),
  mixerAutoQueue: (text) => fitsBox(text, 10, 176),
  mixerNext: (text) => fitsBox(text, 10, 80),
  sceneOpPreview: (text, lang) => ["sceneRoleIndex", "sceneRoleNext", "sceneRolePrevious", "sceneRoleRandom", "sceneRoleTake"]
    .every((role) => fitsBox(pluginText("sceneSubtitle", lang).replace("{role}", pluginText(role, lang).replace("{n}", "12")).replace("{operation}", text), 9, 96)),
  infobarPreview: (text, lang) => ["infobarNoScene", "infobarUnavailable", "infobarStudioOff"].every((scene) => textWidth(text.replace("{scene}", pluginText(scene, lang)), 13) <= 220),
  infobarStudioOff: (text, lang) => ["infobarLive", "infobarPreview"].every((tag) => textWidth(pluginText(tag, lang).replace("{scene}", text), 13) <= 220)
};

/** A Fadester for OBS deck text in a language (English where the language file has none). */
function pluginText(key: string, lang: Language): string {
  const row = CATALOGS.plugin!.get(`Localization.${key}`)!;
  return row[lang] ?? row.en!;
}

/** Words that are not OBS's words in that language, though they mean the same: they must not stand in for OBS's label. */
const NOT_OBS_WORDS: Partial<Record<Language, Array<[RegExp, string]>>> = {
  "zh-CN": [[/节目/, "StudioMode.Program"], [/来源/, "Basic.Main.Sources"], [/转场特效/, "Transition"], [/停靠栏/, "Basic.MainMenu.Docks"], [/场景转场/, "Basic.SceneTransitions"]],
  "zh-TW": [[/節目/, "StudioMode.Program"], [/场景轉場|場景轉場/, "Basic.SceneTransitions"]],
  ja: [[/番組/, "StudioMode.Program"], [/キュー/, "StudioMode.Preview"]],
  ko: [[/(?<![가-힣])큐(?![가-힣])/, "StudioMode.Preview"]]
};

/** Russian "программа" is also "a program (an app)"; it is not OBS's Program, Передача, where these texts mean the pane. */
const RUSSIAN_PROGRAM_TEXTS = (where: string): boolean => /^(tourbox-preset:|docs\/quickstart\/companion\/ru\.md)/.test(where);

/** Curly quotes and apostrophes as straight ones: OBS's words keep their case. */
const quotes = (text: string): string => text.replace(/[’‘]/g, "'").replace(/[“”«»„]/g, '"');
const normal = (text: string): string => quotes(text).toLowerCase();
const escape = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const NOT_IN_WORD = "\\p{Script=Latin}\\p{Script=Cyrillic}";

/** Labels that may start a compound word in the languages that write compounds as one (de Browserquelle, nl browserbron). */
const COMPOUND_START = LANGUAGES.map((lang) => LABELS.BrowserSource![lang]!);

/** Russian case endings a label's word may take in a sentence (Передача → Передачу, Передачей; Режим → Режиме). */
function russian(label: string, lang: Language = "ru", anyCase = false): RegExp {
  const parts = quotes(label).split(/\s+/);
  const words = parts.map((word, i) => {
    // Only Cyrillic words of three letters or more decline; WebSocket stays WebSocket, and so do в, о, с, к.
    if (!/[\p{Script=Cyrillic}]$/u.test(word) || [...word].length < 3) return escape(word);
    const stem = word.replace(/[аяоеыийь]$/u, "");
    const endings = /[ая]$/u.test(word) ? "(?:а|я|ы|и|е|у|ю|ой|ей|ою|ею)" : /и$/u.test(word) ? "(?:и|я|ю|ей|ям|ями|ях|ам|ами|ах)" : "(?:|а|я|у|ю|е|ом|ем|ы|и|ов|ей)";
    // A sentence may lower the label's first letter, as in holds(), when no later letter is a capital.
    const lowerFirst = i === 0 && !anyCase && lowerable(label, lang);
    const head = lowerFirst ? `[${stem[0]!.toLowerCase()}${stem[0]!.toUpperCase()}]${escape(stem.slice(1))}` : escape(stem);
    return head + endings;
  });
  return new RegExp(`(?<![${NOT_IN_WORD}])${words.join("\\s+")}(?![${NOT_IN_WORD}])`, anyCase ? "iu" : "u");
}

/** A label whose first letter a sentence may lower: no later capital (Mode studio, Режим студии; not Modo Estudio, Studio-Modus). */
function lowerable(label: string, lang: Language): boolean {
  // German capitalises every noun, and OBS's German labels start with one (Vorschau, Quellen, Authentifizierung aktivieren).
  if (lang === "de") return false;
  const rest = label.slice(1);
  return rest === rest.toLowerCase();
}

function holds(text: string, label: string, lang: Language, anyCase = false): boolean {
  if (anyCase) {
    // Shouted in capitals, with each language's own capitals (Turkish Önizleme → ÖNİZLEME); Turkish adds its endings to a
    // capitalised word without an apostrophe (OBS KAYNAKLARI).
    const locale = lang === "tr" ? "tr" : lang;
    const upper = new RegExp(`(?<![${NOT_IN_WORD}])${escape(quotes(label).toLocaleUpperCase(locale))}${lang === "tr" ? "" : `(?![${NOT_IN_WORD}])`}`, "u");
    if (upper.test(quotes(text).toLocaleUpperCase(locale))) return true;
  }
  const first = label[0]!, rest = label.slice(1);
  const firstLetter = first.toLowerCase() !== first.toUpperCase() && lowerable(label, lang) ? `[${escape(first.toLowerCase())}${escape(first.toUpperCase())}]` : escape(first);
  // A source type may start a compound word: Browserquelle, browserbron (OBS's Browser).
  const end = COMPOUND_START.includes(label) ? "" : `(?![${NOT_IN_WORD}])`;
  const words = new RegExp(`(?<![${NOT_IN_WORD}])${firstLetter}${escape(quotes(rest))}${end}`, anyCase ? "iu" : "u");
  if (words.test(quotes(text))) return true;
  return lang === "ru" && russian(label, lang, anyCase).test(quotes(text));
}

/** `short` shortens `label`: its start cut with a full stop (at least 3 letters), or one of its words (in Russian, with any ending). */
function shortens(short: string, label: string, lang: Language): boolean {
  const cut = /\.$/.test(short) ? normal(short.slice(0, -1)) : "";
  if (cut.length >= 3 && normal(label).startsWith(cut) && cut !== normal(label)) return true;
  if (cut) return false;
  return quotes(label).split(/\s+/).some((word) => normal(word) === normal(short) || (lang === "ru" && russian(word, lang, true).test(short)));
}

/**
 * Program is a short, everyday word in some languages (输出 is also "output", プログラム "program", Program in
 * Turkish), so there a text holds the label only where it stands as a label: inside a matching pair of quotes,
 * brackets or bold, as the whole text or before a colon, after "to" (到输出, プログラムへ, 프로그램으로, Program'a),
 * before "scene", or in the same sentence as Preview.
 */
const IN_CONTEXT: Partial<Record<Language, string[]>> = Object.fromEntries(
  (["ja", "ko", "tr", "zh-CN", "zh-TW"] as const).map((lang) => [lang, ["StudioMode.Program"]])
);
const PAIR: Record<string, string> = { "StudioMode.Preview": "StudioMode.Program", "StudioMode.Program": "StudioMode.Preview" };
const PANE_BEFORE = /(?:到|至|入)$/;
const PANE_AFTER = /^(?:\s?(?:场景|場景|のシーン|シーン|장면|sahne)|へ|に|으로|로|'[a-zğüşıöç]+)/u;
const CLOSING: Record<string, string> = { "「": "」", "『": "』", "“": "”", '"': '"', "'": "'", "‘": "’", "«": "»", "*": "*", "(": ")", "（": "）", "[": "]" };

/** Where Korean and Japanese use their Program word for "a program" (an app, an extension), not OBS's pane. */
const ORDINARY: Partial<Record<Language, RegExp>> = {
  ko: /확장 프로그램|오픈 소스 프로그램|한 프로그램|설치 프로그램/g,
  ja: /オープンソースプログラム|1 つのプログラム/g
};

/** Whether the label stands as a label: at one place at least, or (`every`, for the long pages) at every place it is. */
function inContext(text: string, obs: string, lang: Language, every = false): boolean {
  const label = LABELS[obs]![lang]!;
  if (text.trim() === label) return true;
  const places: boolean[] = [];
  const plain = every && ORDINARY[lang] ? text.replace(ORDINARY[lang]!, (words) => "·".repeat(words.length)) : text;
  for (let at = plain.indexOf(label); at >= 0; at = plain.indexOf(label, at + 1)) places.push(standsAsLabel(text, at, obs, lang));
  return every ? places.every(Boolean) : places.some(Boolean);
}

function standsAsLabel(text: string, at: number, obs: string, lang: Language): boolean {
  const label = LABELS[obs]![lang]!, other = LABELS[PAIR[obs]!]![lang]!;
  const before = text.slice(Math.max(0, at - 8), at), after = text.slice(at + label.length, at + label.length + 8);
  const open = before.slice(-1);
  if (CLOSING[open] && after.startsWith(CLOSING[open]!)) return true;
  if (/^\s?[:：]/.test(after) || PANE_BEFORE.test(before) || PANE_AFTER.test(after)) return true;
  // The other label in the same sentence: "Preview changes and Program stays".
  const start = Math.max(...[...".。!！?？;；\n"].map((stop) => text.lastIndexOf(stop, at))) + 1;
  const ends = [...".。!！?？;；\n"].map((stop) => text.indexOf(stop, at)).filter((end) => end >= 0);
  return text.slice(start, ends.length ? Math.min(...ends) : text.length).includes(other);
}

/** "Fade", "Cut" or "Docks" in brackets after OBS's own word for it: OBS shows only its own word. */
const GLOSS = /[(（]\s*(?:Fade|Cut|Docks)\s*[)）]/;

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
      pattern += escape(char);
    });
    const loose = new RegExp(`(?<![${NOT_IN_WORD}])${pattern}(?![${NOT_IN_WORD}])`, "giu");
    for (const match of text.matchAll(loose)) if (normal(match[0]) !== normal(label)) found.push(`"${match[0]}" for ${obs} "${label}"`);
  }
  return found;
}

/** Words of `lang` that stand in for one of OBS's labels. */
function notObsWords(text: string, lang: Language, where: string): string[] {
  const found = (NOT_OBS_WORDS[lang] ?? []).filter(([words]) => words.test(text)).map(([words, obs]) => `"${words.exec(text)![0]}" for ${obs} "${LABELS[obs]![lang]}"`);
  if (lang === "ru" && RUSSIAN_PROGRAM_TEXTS(where) && /программ/i.test(text)) found.push(`"программа" for StudioMode.Program "${LABELS["StudioMode.Program"]!.ru}"`);
  return found;
}

/** The labels an English text names: in OBS's case, or shouted in capitals ("PROGRAM", "OBS SOURCES"). */
function englishLabels(english: string): Array<{ obs: string; caps: boolean }> {
  let bare = english;
  const found: Array<{ obs: string; caps: boolean }> = [];
  for (const key of FOUND_BY_ENGLISH) {
    const label = LABELS[key]!.en!;
    for (const [words, caps] of [[label, false], [label.toUpperCase(), true]] as const) {
      const pattern = new RegExp(`(?<![\\p{L}-])${escape(words)}(?![\\p{L}-])`, "gu");
      if (!pattern.test(bare)) continue;
      if (!found.some((use) => use.obs === key)) found.push({ obs: key, caps });
      bare = bare.replace(pattern, (match) => " ".repeat(match.length));
    }
  }
  return found;
}

interface Use { at: string; lang: Language; obs: string; text: string; exact: boolean; caps: boolean }

function uses(): Use[] {
  const all: Use[] = [];
  for (const [name, table] of Object.entries(CATALOGS)) {
    for (const [key, row] of table) {
      const at = `${name}:${key}`;
      const english = row.en;
      if (!english) continue;
      const named = NAMED.filter((entry) => entry.at === at);
      const found = new Map<string, boolean>();
      for (const { obs, caps } of englishLabels(english)) if (!NOT_LABELS[at]?.obs.includes(obs)) found.set(obs, caps);
      for (const [words, obs] of PHRASES) if (words.test(english)) found.set(obs, false);
      for (const entry of named) found.set(entry.obs, false);
      for (const [obs, caps] of found) {
        const exact = named.some((entry) => entry.obs === obs && entry.exact);
        for (const lang of LANGUAGES) {
          const text = row[lang];
          // A plugin language file without the key shows the English text, which holds the English label.
          if (text !== undefined) all.push({ at, lang, obs, text, exact, caps });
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

  it("finds the texts that name OBS's labels, in every catalog", () => {
    const at = new Set(found.map((use) => use.at));
    // The VJster page's few words name no OBS label; it is scanned for look-alike words only.
    for (const name of Object.keys(CATALOGS).filter((name) => name !== "vjster-page")) expect([...at].some((key) => key.startsWith(`${name}:`)), `${name} names no OBS label`).toBe(true);
    expect(CATALOGS["vjster-page"]!.get("standby")?.["zh-CN"], "vjster-page parsed").toBeDefined();
    for (const key of ["companion:obsUiWsSettings", "companion:sceneSummary", "companion:obsNoAnswer", "companion:cueTitle", "plugin:Localization.statusUnreachable", "plugin:Localization.pi.transitionLabel", "plugin:Localization.mixerLive", "plugin:Localization.infobarPreview", "vjster:Localization.pi.obsNote", "tourbox-preset:take", "tourbox-preset:preview.status"]) expect(at, key).toContain(key);
    // OBS's Fade and Cut, where they are named as transitions; never Fadester's own Cut key or Audio Fade.
    const named = (key: string, obs: string): boolean => found.some((use) => use.at === key && use.obs === obs);
    for (const key of ["companion:connectHint", "companion:showStudioHint", "plugin:Localization.pi.sliderTransition", "plugin:Localization.pi.chkItemFade", "plugin:Localization.pi.chkFixFade"]) expect(named(key, "FadeTransition"), key).toBe(true);
    for (const key of ["plugin:Localization.errorNoCutTransition", "plugin:Localization.pi.layoutLineSceneStudio", "plugin:Localization.pi.transitionCut"]) expect(named(key, "CutTransition"), key).toBe(true);
    for (const key of ["plugin:Localization.sceneOpCut", "plugin:Localization.fadeTitle", "plugin:Localization.pi.opCut", "companion:mixTitle"]) expect(found.some((use) => use.at === key && /Transition$/.test(use.obs)), key).toBe(false);
    expect(named("vjster:Localization.pi.obsNote", "LocalFile") && named("vjster:Localization.pi.obsNote", "BrowserSource")).toBe(true);
    expect(named("installer:StopObsOpen", "Basic.MainMenu.File.Exit") && named("installer:DoneNextPl", "Basic.Main.Sources")).toBe(true);
    for (const key of [...Object.keys(NOT_LABELS), ...NAMED.map((entry) => entry.at), ...Object.keys(ABBREVIATED).map((key) => key.replace(/:[^:]+$/, ""))]) {
      const [name, ...rest] = key.split(":");
      expect(CATALOGS[name!]!.has(rest.join(":")), `${key} is not an app text any more`).toBe(true);
    }
  });

  it("names every OBS label in OBS's own words and case, in every language", () => {
    const wrong: string[] = [];
    for (const use of found) {
      const short = ABBREVIATED[`${use.at}:${use.lang}`]?.shorts[use.obs];
      if (short) continue;
      const label = LABELS[use.obs]![use.lang]!;
      const ok = use.exact ? quotes(use.text) === quotes(label) : holds(use.text, label, use.lang, use.caps);
      if (!ok) wrong.push(`${use.lang} ${use.at} names OBS's ${use.obs} "${label}"${use.exact ? " exactly" : ""}: ${use.text}`);
      else if (!use.exact && !use.caps && IN_CONTEXT[use.lang]?.includes(use.obs) && !inContext(use.text, use.obs, use.lang)) {
        wrong.push(`${use.lang} ${use.at} has OBS's ${use.obs} "${label}" only as an ordinary word: quote it, or put it beside "${LABELS[PAIR[use.obs]!]![use.lang]}": ${use.text}`);
      }
    }
    expect(wrong.join("\n")).toBe("");
  });

  it("spells OBS's labels as OBS does, uses no other word for them and adds no English gloss, in every app text", () => {
    const wrong: string[] = [];
    for (const [name, table] of Object.entries(CATALOGS)) {
      for (const [key, row] of table) {
        for (const lang of LANGUAGES) {
          const text = row[lang];
          if (text === undefined || lang === "en") continue;
          const where = `${name}:${key}`;
          if (GLOSS.test(text)) wrong.push(`${lang} ${where} glosses a label in English: ${text}`);
          for (const problem of [...misspelt(text, lang), ...notObsWords(text, lang, where)]) wrong.push(`${lang} ${where} writes ${problem}: ${text}`);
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
    for (const [key, { shorts }] of Object.entries(ABBREVIATED)) {
      const lang = key.slice(key.lastIndexOf(":") + 1) as Language, at = key.slice(0, key.lastIndexOf(":"));
      for (const [obs, short] of Object.entries(shorts)) {
        const use = found.find((entry) => entry.at === at && entry.lang === lang && entry.obs === obs);
        expect(use, `${key} names no ${obs} any more`).toBeDefined();
        expect(quotes(use!.text), key).toContain(quotes(short));
        expect(shortens(short, LABELS[obs]![lang]!, lang), `${key}: "${short}" is not a shortening of "${LABELS[obs]![lang]}"`).toBe(true);
        expect(holds(use!.text, LABELS[obs]![lang]!, lang, true), `${key} already says OBS's full "${LABELS[obs]![lang]}": drop it from ABBREVIATED`).toBe(false);
        // Shortened only where OBS's full words do not fit the box the deck draws it in.
        const fullWords = short === short.toLocaleUpperCase(lang) && short !== short.toLocaleLowerCase(lang) ? LABELS[obs]![lang]!.toLocaleUpperCase(lang)
          : short[0] === short[0]!.toLocaleLowerCase(lang) ? LABELS[obs]![lang]![0]!.toLocaleLowerCase(lang) + LABELS[obs]![lang]!.slice(1) : LABELS[obs]![lang]!;
        const drawn = DRAWN[at.replace(/^plugin:Localization\./, "")];
        expect(drawn, `${key}: no box to measure it in`).toBeDefined();
        expect(drawn!(use!.text.replace(short, fullWords), lang), `${key}: OBS's full "${fullWords}" fits, so use it`).toBe(false);
        expect(drawn!(use!.text, lang), `${key}: the short form does not fit either`).toBe(true);
      }
    }
    expect(shortens("Voorvert.", "Voorvertoning", "nl")).toBe(true);
    expect(shortens("Студия", "Режим студии", "ru")).toBe(true);
    expect(shortens("PGM", "プログラム", "ja")).toBe(false);
    expect(shortens("Vorsch", "Vorschau", "de")).toBe(false);
  });

  it("checks case, Russian endings, quotes and look-alike words as it should", () => {
    expect(holds("activez le mode studio", "Mode studio", "fr")).toBe(true);
    expect(holds("activez le Mode Studio", "Mode studio", "fr")).toBe(false);
    expect(holds("ВКЛЮЧИТЕ ПРЕДПРОСМОТР", "Предпросмотр", "ru", true)).toBe(true);
    expect(holds("Überblenden", "Überblende", "de")).toBe(false);
    expect(holds("в Передачу", "Передача", "ru")).toBe(true);
    expect(holds("в Передачаааа", "Передача", "ru")).toBe(false);
    expect(holds("включите Режим Студии", "Режим студии", "ru")).toBe(false);
    expect(holds("включите режим студии", "Режим студии", "ru")).toBe(true);
    expect(holds("настройки сервера websocket", "Настройки сервера WebSocket", "ru")).toBe(false);
    expect(holds("в «Настройках сервера WebSocket»", "Настройки сервера WebSocket", "ru")).toBe(true);
    expect(holds("WebSocketов", "WebSocket", "ru")).toBe(false);
    expect(holds("activa el modo Estudio", "Modo Estudio", "es")).toBe(false);
    expect(holds("activa el Modo Estudio", "Modo Estudio", "es")).toBe(true);
    expect(holds("Показать сведения  подключении", "Показать сведения о подключении", "ru")).toBe(false);
    expect(holds("Показать сведения а подключении", "Показать сведения о подключении", "ru")).toBe(false);
    expect(holds("нажмите «Показать сведения о подключении»", "Показать сведения о подключении", "ru")).toBe(true);
    expect(holds("Включить вход вом аккаунт", "Включить вход в аккаунт", "ru")).toBe(false);
    expect(holds("in der vorschau", "Vorschau", "de")).toBe(false);
    expect(holds("in der Vorschau", "Vorschau", "de")).toBe(true);
    expect(inContext("始终跟随输出", "StudioMode.Program", "zh-CN")).toBe(false);
    expect(inContext("（始终跟随输出）", "StudioMode.Program", "zh-CN")).toBe(false);
    expect(inContext("始终跟随“输出”", "StudioMode.Program", "zh-CN")).toBe(true);
    expect(inContext("预览应切换而输出保持不变", "StudioMode.Program", "zh-CN")).toBe(true);
    expect(inContext("「展示」保持不變", "StudioMode.Program", "zh-TW")).toBe(true);
    expect(misspelt("Den Studiomodus einschalten", "de")).toEqual([`"Studiomodus" for Basic.TogglePreviewProgramMode "Studio-Modus"`]);
    expect(misspelt("Den Studio-Modus einschalten", "de")).toEqual([]);
    expect(misspelt("Выберите источник и фильтр", "ru")).toEqual([]);
    expect(misspelt("미리 보기가 바뀝니다", "ko")).toEqual([`"미리 보기" for StudioMode.Preview "미리보기"`]);
    expect(notObsWords("选择来源", "zh-CN", "plugin:x")).toEqual([`"来源" for Basic.Main.Sources "源"`]);
    expect(notObsWords("в программу", "ru", "tourbox-preset:take")).toHaveLength(1);
    expect(notObsWords("О программе", "ru", "companion:macMenuAbout")).toEqual([]);
    expect(englishLabels("PROGRAM")).toEqual([{ obs: "StudioMode.Program", caps: true }]);
  });
});

/** The quick starts and the store listing in each language: docs/quickstart/<lang>.md, docs/quickstart/companion/<lang>.md, tourbox/store/LISTING-translations.md. */
function documents(): Array<{ where: string; lang: Language; kind: "plugin" | "companion" | "listing"; text: string }> {
  const docs: Array<{ where: string; lang: Language; kind: "plugin" | "companion" | "listing"; text: string }> = [];
  const listing = read("tourbox/store/LISTING-translations.md");
  for (const lang of LANGUAGES.filter((code) => code !== "en")) {
    for (const [kind, file] of [["plugin", `docs/quickstart/${lang}.md`], ["companion", `docs/quickstart/companion/${lang}.md`]] as const) {
      docs.push({ where: file, lang, kind, text: read(file) });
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
  const count = (text: string, words: string): number => quotes(text).split(quotes(words)).length - 1;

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

  it("names OBS's checkboxes in the plugin quick starts, and Fadester's own Ready-made layouts as the plugin does", () => {
    const counts = new Set<number>();
    for (const { where, lang, text } of docs.filter((doc) => doc.kind === "plugin")) {
      const path = `**${label("Basic.MainMenu.Tools", lang)} → ${label("OBSWebSocket.Settings.DialogTitle", lang)}**`;
      // Each numbered step that opens the WebSocket settings ticks Enable WebSocket server; the first leaves Enable Authentication as it is.
      const steps = text.split(/\n/).filter((line) => /^\d+\. /.test(line) && count(line, path) > 0);
      expect(steps.length, where).toBeGreaterThan(0);
      for (const step of steps) expect(count(step, `**${label("OBSWebSocket.Settings.ServerEnable", lang)}**`), `${where}: ${label("OBSWebSocket.Settings.ServerEnable", lang)} in: ${step}`).toBe(1);
      expect(count(text, `**${label("OBSWebSocket.Settings.AuthRequired", lang)}**`), `${where}: ${label("OBSWebSocket.Settings.AuthRequired", lang)}`).toBeGreaterThan(0);
      const layouts = (CATALOGS.plugin!.get("Localization.pi.layoutsSummary")!)[lang]!;
      const named = count(text, `**${layouts}**`);
      expect(named, `${where}: Fadester's own "${layouts}"`).toBeGreaterThan(0);
      counts.add(named);
    }
    // Every language names the section as often as the others do: no other name stands in for it.
    expect(counts.size, "the quick starts name Ready-made layouts a different number of times").toBe(1);
  });

  it("names each OBS option and pane the Companion quick start asks for, in OBS's words and case", () => {
    for (const { where, lang, text } of docs.filter((doc) => doc.kind === "companion")) {
      const paths = count(text, `**${label("Basic.MainMenu.Tools", lang)} → ${label("OBSWebSocket.Settings.DialogTitle", lang)}**`);
      expect(paths, where).toBeGreaterThan(0);
      // Each time it opens the WebSocket settings, it turns on the server and keeps authentication on.
      expect(count(text, `**${label("OBSWebSocket.Settings.ServerEnable", lang)}**`), `${where}: ${label("OBSWebSocket.Settings.ServerEnable", lang)}`).toBe(paths);
      expect(count(text, `**${label("OBSWebSocket.Settings.AuthRequired", lang)}**`), `${where}: ${label("OBSWebSocket.Settings.AuthRequired", lang)}`).toBe(paths);
      expect(count(text, `**${label("Basic.TogglePreviewProgramMode", lang)}**`), `${where}: ${label("Basic.TogglePreviewProgramMode", lang)}`).toBeGreaterThan(0);
      expect(count(text, `**${label("FadeTransition", lang)}**`), `${where}: ${label("FadeTransition", lang)}`).toBeGreaterThan(0);
      // The game controller guide says where the scene goes (Preview) and where it ends (Program).
      for (const obs of ["StudioMode.Preview", "StudioMode.Program"]) expect(holds(text, label(obs, lang), lang), `${where}: ${label(obs, lang)}`).toBe(true);
    }
  });

  it("names Studio Mode and Preview in the store listing in OBS's words and case", () => {
    for (const { where, lang, text } of docs.filter((doc) => doc.kind === "listing")) {
      for (const obs of ["Basic.TogglePreviewProgramMode", "StudioMode.Preview"]) expect(holds(text, label(obs, lang), lang), `${where}: ${label(obs, lang)}`).toBe(true);
    }
  });

  it("spells OBS's labels as OBS does, uses no other word for them and adds no English gloss, in the help too", () => {
    const wrong: string[] = [];
    for (const lang of LANGUAGES.filter((code) => code !== "en")) {
      for (const [path, raw] of flatten(loadLocale(lang), "", new Map())) {
        const text = raw.replace(/\{\{[^}]+\}\}/g, " ");
        const where = `docs/help-src/locales/${lang}.json ${path}`;
        if (GLOSS.test(text)) wrong.push(`${where} glosses a label in English: ${GLOSS.exec(text)![0]}`);
        for (const problem of [...misspelt(text, lang), ...notObsWords(text, lang, where)]) wrong.push(`${where} writes ${problem}`);
      }
    }
    expect(wrong.join("\n")).toBe("");
  });

  it("spells OBS's labels as OBS does, uses no other word for them and adds no English gloss", () => {
    const wrong: string[] = [];
    for (const { where, lang, text } of docs) {
      if (GLOSS.test(text)) wrong.push(`${where} glosses a label in English: ${GLOSS.exec(text)![0]}`);
      for (const problem of [...misspelt(text, lang), ...notObsWords(text, lang, where)]) wrong.push(`${where} writes ${problem}`);
      for (const obs of IN_CONTEXT[lang] ?? []) {
        if (text.includes(label(obs, lang)) && !inContext(text, obs, lang, true)) wrong.push(`${where} has OBS's ${obs} "${label(obs, lang)}" as an ordinary word somewhere: quote it, or put it beside "${label(PAIR[obs]!, lang)}"`);
      }
    }
    expect(wrong.join("\n")).toBe("");
  });
});
