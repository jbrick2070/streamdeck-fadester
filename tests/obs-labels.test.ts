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
  .filter((key) => !["FadeTransition", "CutTransition"].includes(key)) // "Fade" and "Cut" are Fadester's own words too: see NAMED.
  .sort((a, b) => LABELS[b]!.en!.length - LABELS[a]!.en!.length);

/**
 * App texts that name OBS's Fade or Cut transition, or are a picture of OBS's own window (exact: the whole text is the
 * label). Fadester's own Fade and Cut keys are Fadester's words, not these.
 */
const NAMED: Array<{ at: string; obs: string; exact?: boolean }> = [
  { at: "companion:obsUiFade", obs: "FadeTransition", exact: true },
  { at: "companion:obsUiStudio", obs: "Basic.TogglePreviewProgramMode", exact: true },
  { at: "companion:obsUiTools", obs: "Basic.MainMenu.Tools", exact: true },
  { at: "companion:obsUiWsSettings", obs: "OBSWebSocket.Settings.DialogTitle", exact: true },
  { at: "companion:obsUiEnable", obs: "OBSWebSocket.Settings.ServerEnable", exact: true },
  { at: "companion:obsUiAuth", obs: "OBSWebSocket.Settings.AuthRequired", exact: true },
  { at: "companion:obsUiConnectInfo", obs: "OBSWebSocket.Settings.ShowConnectInfo", exact: true },
  { at: "companion:showStudioHint", obs: "FadeTransition" },
  { at: "companion:connectHint", obs: "FadeTransition" },
  { at: "plugin:Localization.pi.chkFixFade", obs: "FadeTransition" }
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

/** Short texts on a 72-px key, a dial's touch strip or the Neo Info Bar: they shorten OBS's label to fit. */
const ABBREVIATED: Record<string, string> = {
  "plugin:Localization.cellPreview:nl": "key cell: Voorvert. (Voorvertoning)",
  "plugin:Localization.cellPreview:pt-BR": "key cell: Pré-vis. (Pré-visualização)",
  "plugin:Localization.cellPreview:ru": "key cell: Предпр. (Предпросмотр)",
  "plugin:Localization.sceneOpPreview:nl": "key title: Voorvert. (Voorvertoning)",
  "plugin:Localization.sceneOpPreview:pt-BR": "key title: Pré-vis. (Pré-visualização)",
  "plugin:Localization.sceneOpPreview:ru": "key title: Предпр. (Предпросмотр)",
  "plugin:Localization.sceneRoleTake:ja": "key title: PGM (プログラム)",
  "plugin:Localization.mixerChoosePreview:es": "touch strip: Elegir previa (Vista previa)",
  "plugin:Localization.mixerChoosePreview:nl": "touch strip: Kies voorvert. (Voorvertoning)",
  "plugin:Localization.mixerChoosePreview:pt-BR": "touch strip: Escolha pré-vis. (Pré-visualização)",
  "plugin:Localization.mixerChoosePreview:ru": "touch strip: Выбрать предпр. (Предпросмотр)",
  "plugin:Localization.mixerAutoQueue:es": "touch strip: prepara la previa (Vista previa)",
  "plugin:Localization.mixerAutoQueue:ru": "touch strip: предпр. (Предпросмотр)",
  "plugin:Localization.infobarStudioOff:it": "Neo Info Bar: Studio spento (Modalità studio)",
  "plugin:Localization.infobarStudioOff:ru": "Neo Info Bar: Студия выкл. (Режим студии)",
  "plugin:Localization.infobarStudioOff:tr": "Neo Info Bar: Stüdyo kapalı (Stüdyo Modu)"
};

const normal = (text: string): string => text.replace(/[’‘]/g, "'").replace(/[“”«»„]/g, '"').toLowerCase();

/** Russian declines a label in a sentence (Передача → в Передачу, Режим студии → в режиме студии): each word may change its ending. */
function russian(label: string): RegExp {
  const words = normal(label).split(/\s+/).map((word) => word.replace(/[аяоеыийь]$/u, "").replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "[а-яё]{0,3}");
  return new RegExp(`(?<![а-яё])${words.join("\\s+")}(?![а-яё])`, "u");
}

function holds(text: string, label: string, lang: Language): boolean {
  if (normal(text).includes(normal(label))) return true;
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
      const keys = new Set([...englishLabels(english).filter((obs) => !NOT_LABELS[at]?.obs.includes(obs)), ...named.map((entry) => entry.obs)]);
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
    for (const [key, why] of Object.entries(ABBREVIATED)) expect(why, key).toMatch(/^(key cell|key title|touch strip|Neo Info Bar): .+ \(.+\)$/);
  });
});
