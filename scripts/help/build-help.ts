// SPDX-License-Identifier: GPL-2.0-or-later
/**
 * The Fadester help home (onboarding design v2, decision 3): one source, docs/help-src/, built into
 *   - the web site for GitHub Pages:        --site <dir>      (<dir>/help/<language>/<page>.html, <dir>/index.html)
 *   - the offline copy for Fadester Companion: --offline <dir> --platform windows|mac
 *                                           (<dir>/help/<language>/<page>.html and <dir>/START-HERE.html)
 *   - --check: builds all three in memory, checks every language, link and picture, and writes nothing (the CI gate).
 * Run from the repository root:  npm run build:help -- --site dist/help-site
 *
 * The texts are docs/help-src/locales/<language>.json. A text can name what a person sees on screen in that language
 * from where it is defined, so the help never says it differently from the app:
 *   {{ui:key}}         the help's own table (ui), e.g. OBS's menu names
 *   {{companion:key}}  Fadester Companion's window (tourbox/panel/PanelText.cs, PanelExtraText.cs, mac-strings.json)
 *   {{pi:key}}         the Stream Deck settings pages (Localization.pi of the plugin's <language>.json)
 *   {{plugin:key}}     the plugin's other texts (Localization of the plugin's <language>.json)
 *   {{action:id}}      an action's name in Stream Deck's list (io.github.jbrick2070.fadester-for-obs.<id>)
 *   {{chrome:key}}     Chrome's or the Chrome Web Store's own words (docs/help-src/chrome-strings.json), only in a language
 *                      whose words are verified: elsewhere a topic uses its textNoChrome, or is left out
 * **bold**, [text](ext:name) for an address in pages.json "external", [text](page:id) for another help page, and
 * [text](page:id#anchor) for a step, topic or note on one (the check holds the anchor to the page).
 * The Stream Deck pages' layout lists come from profiles/layouts.json (src/types/layouts.ts, the generated layout guide).
 */
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join, posix, resolve } from "node:path";
import { LAYOUT_KIND_COLORS, renderLayoutPictureSvg } from "../../src/gfx/layout-picture.js";
import { LAYOUT_GUIDE } from "../../src/types/layout-guide.generated.js";
import { READY_LAYOUTS, isStarterLayout, type ReadyLayout } from "../../src/types/layouts.js";
import { TAKE_VERBS } from "../../tests/helpers/take-verbs.js";

export const ROOT = resolve(import.meta.dirname, "..", "..");
export const SOURCE = join(ROOT, "docs", "help-src");
const PLUGIN_DIR = join(ROOT, "io.github.jbrick2070.fadester-for-obs.sdPlugin");
const PLUGIN_ID = "io.github.jbrick2070.fadester-for-obs";

export type Platform = "web" | "windows" | "mac";
type Json = Record<string, unknown>;
type Text = string | { windows: string; mac: string };

/** A picture id, or one per platform (the web shows the Windows one beside both texts). */
type PictureRef = string | { windows: string; mac: string };
/** parts: numbered, matching numbered pins in the picture; choices: unnumbered alternatives, each a heading and a text. */
interface StepDef { id: string; picture: PictureRef; shared?: string; try?: boolean; parts?: string[]; choices?: string[] }
const pictureFor = (ref: PictureRef, platform: Platform): string => (typeof ref === "string" ? ref : platform === "mac" ? ref.mac : ref.windows);
const pictureIds = (ref: PictureRef): string[] => (typeof ref === "string" ? [ref] : [ref.windows, ref.mac]);
/**
 * A topic: a section with a stable id (the address's #anchor), a title, a text and, optionally, a picture with a callout
 * (pages.<page>.topics.<id> or, after a steps page's steps, pages.<page>.notes.<id>). No try step.
 */
interface TopicDef { id: string; picture?: PictureRef }
interface PageDef {
  kind: "start" | "steps" | "devices" | "tourbox-reference" | "topics";
  steps?: StepDef[];
  /** A topics page's sections. */
  topics?: TopicDef[];
  /** A steps page's notes, after its steps (each one a topic: vjster.html#not-connected). */
  notes?: TopicDef[];
  devices?: string[];
  parent?: string;
  deviceType?: number;
  starter?: string;
  layouts?: boolean;
  optional?: boolean;
  platforms?: Platform[];
  reference?: string;
}
interface TileDef { page: string; icon: string; platforms?: Platform[] }
export interface HelpConfig {
  site: string;
  languages: string[];
  languageNames: Record<string, string>;
  external: Record<string, string>;
  tiles: TileDef[];
  also: TileDef[];
  desk: TileDef;
  pages: Record<string, PageDef>;
}

// The sources do not change during a run: each file is read (and looked for) once, not once per picture and language.
const readCache = new Map<string, string>();
const read = (path: string): string => {
  let text = readCache.get(path);
  if (text === undefined) { text = readFileSync(path, "utf8").replace(/\r\n/g, "\n"); readCache.set(path, text); }
  return text;
};
const existsCache = new Map<string, boolean>();
const exists = (path: string): boolean => {
  let found = existsCache.get(path);
  if (found === undefined) { found = existsSync(path); existsCache.set(path, found); }
  return found;
};
/** One compiled pattern per attribute pattern, not one per lookup (the picture checks look up attributes a lot). */
const patternCache = new Map<string, RegExp>();
const pattern = (source: string): RegExp => {
  let compiled = patternCache.get(source);
  if (!compiled) { compiled = new RegExp(source); patternCache.set(source, compiled); }
  return compiled;
};
/** Chrome's own words per language; only verified ones are ever quoted (Codex 11, agy 5: no guessed Chrome labels). */
export interface ChromeWords { inactive: string; enableNow: string; exit: string; verified: boolean; note: string }
export const CHROME_KEYS = ["inactive", "enableNow", "exit"] as const;
export const loadChromeStrings = (): Record<string, ChromeWords> =>
  (JSON.parse(read(join(SOURCE, "chrome-strings.json"))) as { languages: Record<string, ChromeWords> }).languages;
/** What the owner still has to collect from Chrome and the store (hand step T5), one line per language. */
export function chromeToSupply(table = loadChromeStrings()): string[] {
  return Object.entries(table).filter(([, words]) => !words.verified).map(([language]) => `${language}: ${CHROME_KEYS.join(", ")}`);
}
export const loadConfig = (): HelpConfig => JSON.parse(read(join(SOURCE, "pages.json"))) as HelpConfig;
export const loadLocale = (language: string): Json => JSON.parse(read(join(SOURCE, "locales", `${language}.json`))) as Json;

/** Help folder names (BCP 47, e.g. pt-BR) as the plugin's language files name them (pt_BR). */
export const pluginLanguage = (language: string): string => language.replace("-", "_");

const esc = (value: string): string =>
  value.replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;", "'": "&#39;" })[char]!);

// ---------------------------------------------------------------------------------------------------------------
// The words of the apps, in each language

interface Labels { companion: Map<string, string[]>; companionLocales: string[]; plugin: Map<string, Json> }

let labelCache: Labels | null = null;
function labels(): Labels {
  if (labelCache) return labelCache;
  const strings = createRequire(import.meta.url)(join(ROOT, "tourbox", "macos", "panel", "make-strings.cjs")) as {
    catalog(): Map<string, string[]>; LOCALES: string[];
  };
  const plugin = new Map<string, Json>();
  for (const name of readdirSync(PLUGIN_DIR).filter((file) => /^[a-z]{2}(_[A-Z]{2})?\.json$/.test(file))) {
    plugin.set(name.slice(0, -5), JSON.parse(read(join(PLUGIN_DIR, name))) as Json);
  }
  labelCache = { companion: strings.catalog(), companionLocales: strings.LOCALES, plugin };
  return labelCache;
}

function deep(table: unknown, path: string): unknown {
  return path.split(".").reduce<unknown>((at, key) => (at && typeof at === "object" ? (at as Json)[key] : undefined), table);
}

/** One language's whole text set. */
class Words {
  constructor(public readonly language: string, public readonly table: Json, private readonly english: Json) {}

  /** The text at `path` (pages.obs.steps.get.title), or English's when this language lacks it (the check refuses that). */
  raw(path: string): Text {
    const value = deep(this.table, path) ?? deep(this.english, path);
    if (typeof value === "string") return value;
    if (value && typeof value === "object" && typeof (value as Json).windows === "string") return value as Text;
    throw new Error(`${this.language}: no text at ${path}`);
  }

  /** Whether every {{chrome:…}} word of a text can be quoted in this language (its Chrome words are verified). */
  chromeReady(path: string): boolean {
    const raw = this.raw(path);
    const texts = typeof raw === "string" ? [raw] : [raw.windows, raw.mac];
    return !texts.some((text) => /\{\{chrome:/.test(text)) || loadChromeStrings()[this.language]?.verified === true;
  }

  has(path: string): boolean { return deep(this.table, path) !== undefined || deep(this.english, path) !== undefined; }

  /** A placeholder's value in this language. */
  label(kind: string, key: string): string {
    const all = labels();
    let value: unknown;
    if (kind === "ui") value = deep(this.table, `ui.${key}`) ?? deep(this.english, `ui.${key}`);
    else if (kind === "chrome") {
      const words = loadChromeStrings()[this.language];
      if (!words?.verified) throw new Error(`${this.language}: Chrome's words (${key}) are not verified; this text must not be built`);
      value = (words as unknown as Record<string, unknown>)[key];
    }
    else if (kind === "companion") {
      const row = all.companion.get(key);
      value = row?.[all.companionLocales.indexOf(this.language)];
    } else {
      const file = all.plugin.get(pluginLanguage(this.language)) ?? all.plugin.get("en");
      if (kind === "pi") value = deep(file, `Localization.pi.${key}`);
      else if (kind === "plugin") value = deep(file, `Localization.${key}`);
      // Stream Deck names actions in its own languages only; in the others its list shows the English name.
      else if (kind === "action") value = ((file?.[`${PLUGIN_ID}.${key}`] ?? all.plugin.get("en")?.[`${PLUGIN_ID}.${key}`]) as Json | undefined)?.Name;
    }
    if (typeof value !== "string" || !value) throw new Error(`${this.language}: no ${kind} text ${key}`);
    return value;
  }

  /** Placeholders and {params} filled in; still plain text. */
  resolve(text: string, params: Record<string, string | number> = {}): string {
    return text
      .replace(/\{\{(ui|companion|pi|plugin|action|chrome):([A-Za-z0-9_.-]+)\}\}/g, (_whole, kind: string, key: string) => this.label(kind, key))
      .replace(/\{([a-z]+)\}/g, (whole, name: string) => (name in params ? String(params[name]) : whole));
  }

  /** The text for one platform: the web shows both, each after its name. */
  pick(text: Text, platform: Platform): string | Array<[string, string]> {
    if (typeof text === "string") return text;
    if (platform === "windows") return text.windows;
    if (platform === "mac") return text.mac;
    return [[this.resolve("{{ui:windows}}"), text.windows], [this.resolve("{{ui:mac}}"), text.mac]];
  }

  /** One text for one platform, even on the web (a picture's callout: the web shows the Windows picture). */
  one(path: string, platform: Platform, params: Record<string, string | number> = {}): string {
    const raw = this.raw(path);
    return this.resolve(typeof raw === "string" ? raw : platform === "mac" ? raw.mac : raw.windows, params);
  }

  plain(path: string, params: Record<string, string | number> = {}, platform: Platform = "web"): string {
    const picked = this.pick(this.raw(path), platform);
    return typeof picked === "string" ? this.resolve(picked, params) : picked.map(([name, text]) => `${name}: ${this.resolve(text, params)}`).join(" ");
  }
}

/** Escaped HTML with **bold** and [links](ext:name | page:id). */
function inline(words: Words, text: string, config: HelpConfig, params: Record<string, string | number> = {}): string {
  return esc(words.resolve(text, params))
    .replace(/\*\*(.+?)\*\*/g, "<b>$1</b>")
    .replace(/\[([^\]]+)\]\((ext|page):([A-Za-z0-9-]+(?:#[a-z0-9-]+)?)\)/g, (_whole, label: string, kind: string, target: string) => {
      if (kind === "page") { const [page, anchor] = target.split("#"); return `<a href="${page}.html${anchor ? `#${anchor}` : ""}">${label}</a>`; }
      const url = config.external[target];
      if (!url) throw new Error(`${words.language}: unknown external link ${target}`);
      return `<a href="${esc(url)}" rel="noopener">${label}</a>`;
    });
}

function richText(words: Words, path: string, config: HelpConfig, platform: Platform, params: Record<string, string | number> = {}): string {
  const picked = words.pick(words.raw(path), platform);
  if (typeof picked === "string") return inline(words, picked, config, params);
  return picked.map(([name, text]) => `<span class="os"><span class="os-name">${esc(name)}</span> ${inline(words, text, config, params)}</span>`).join("");
}

// ---------------------------------------------------------------------------------------------------------------
// Pictures

/** What the pictures found while drawing, in this run: a label wider than its box, a callout over its control. */
export const pictureProblems = new Set<string>();

/** Rough width of a text in the pictures' font: wide for CJK and Hangul, narrower for Latin, Cyrillic and digits. */
export function textWidth(text: string, size: number): number {
  let width = 0;
  for (const char of text) {
    const code = char.codePointAt(0)!;
    if ((code >= 0x2e80 && code <= 0x9fff) || (code >= 0xac00 && code <= 0xd7af) || (code >= 0xff00 && code <= 0xffef)) width += 1.02;
    else if (/[\p{Lu}0-9@]/u.test(char)) width += 0.66; // capitals (any script: \u00C0, \u00C7, \u0130, \u0416) and digits
    else if (char === " ") width += 0.3;
    else width += 0.56;
  }
  return width * size;
}

/**
 * <callout x="…" y="…" tx="…" ty="…" anchor="start|end|middle"/>: the step's short label in an orange pill at x,y,
 * with a line to the control at tx,ty. The pill fits the label in every language.
 */
function callout(attributes: string, text: string, where: string): string {
  const attr = (name: string, fallback = ""): string => pattern(`${name}="([^"]*)"`).exec(attributes)?.[1] ?? fallback;
  if (!text) return "";
  const x = Number(attr("x")), y = Number(attr("y"));
  const size = 17;
  const width = Math.round(textWidth(text, size) * 1.04 + 30);
  const anchor = attr("anchor", "start");
  // Kept inside the picture whatever the language: a long label slides left (or right), its line still reaches the control.
  const wanted = anchor === "end" ? x - width : anchor === "middle" ? x - width / 2 : x;
  const left = Math.max(8, Math.min(wanted, 632 - width));
  let line = "";
  if (attr("tx")) {
    // From the pill's edge that faces the control: its top or bottom when the control is above or below, else its side.
    const tx = Number(attr("tx")), ty = Number(attr("ty"));
    const fromX = ty < y || ty > y + 34 ? Math.max(left + 17, Math.min(tx, left + width - 17)) : tx < left ? left : left + width;
    const fromY = ty < y ? y : ty > y + 34 ? y + 34 : y + 17;
    line = `<path class="co-line" d="M${fromX} ${fromY} L${tx} ${ty}"/><circle class="co-dot" cx="${tx}" cy="${ty}" r="5"/>`;
    if (tx >= left - 4 && tx <= left + width + 4 && ty >= y - 4 && ty <= y + 38) pictureProblems.add(`${where}: the callout "${text}" covers the control it points at`);
  }
  return `<g class="co">${line}<rect class="co-pill" x="${left}" y="${y}" width="${width}" height="34" rx="17"/>` +
    `<text class="co-text" x="${left + width / 2}" y="${y + 23}" text-anchor="middle">${esc(text)}</text></g>`;
}

function picturePart(name: string, seen: string[] = []): string {
  if (seen.includes(name)) throw new Error(`picture part ${name} includes itself`);
  const path = join(SOURCE, "pictures", "parts", `${name}.svg`);
  if (!exists(path)) throw new Error(`missing picture part ${name}`);
  return read(path).replace(/<\?include ([a-z0-9-]+)\?>/g, (_whole, part: string) => picturePart(part, [...seen, name]));
}

/** A picture from docs/help-src/pictures (or drawn here: gen:…), in this language, with this step's callout. */
const FONT_SIZES: Record<string, number> = { tx: 15, "tx-b": 15, "tx-m": 13, "tx-h": 20, "tx-on": 15, "tx-w": 15 };
const unescape = (text: string): string => text.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, "\"").replace(/&#39;/g, "'").replace(/&amp;/g, "&");

/** How wide a label's words are drawn (its class or font-size, bold or not). */
/** A label's font size: its own font-size, else the first of its classes that has one (tx-h fade-up: tx-h), else 15. */
const labelSize = (attributes: string): number => {
  const own = /font-size:\s*(\d+)px/.exec(attributes)?.[1];
  if (own) return Number(own);
  const names = /class="([^"]*)"/.exec(attributes)?.[1]?.split(/\s+/) ?? ["tx"];
  return FONT_SIZES[names.find((name) => name in FONT_SIZES) ?? "tx"] ?? 15;
};

function labelWidth(attributes: string, content: string): number {
  const size = labelSize(attributes);
  const bold = /tx-(b|on|w|h)\b|font-weight/.test(attributes) ? 1.06 : 1;
  return textWidth(unescape(content), size) * bold;
}

/**
 * A highlight (hl-soft) behind a label must hold the label's words, in this language: a data-fit label whose start
 * is inside the highlight must also end inside it.
 */
export function checkHighlights(svg: string, where: string): void {
  const flat = untransformed(svg);
  const number = (attributes: string, name: string): number => Number(pattern(`\\s${name}="([-\\d.]+)"`).exec(attributes)?.[1] ?? NaN);
  const labels = [...flat.matchAll(/<text([^>]*\sdata-fit="\d+"[^>]*)>([^<]*)<\/text>/g)].map((match) => {
    const a = match[1]!, width = labelWidth(a, match[2]!), x = number(a, "x");
    const anchor = /text-anchor="(middle|end)"/.exec(a)?.[1];
    const left = anchor === "middle" ? x - width / 2 : anchor === "end" ? x - width : x;
    return { left, right: left + width, y: number(a, "y"), words: unescape(match[2]!) };
  });
  for (const soft of flat.matchAll(/<rect\b([^>]*class="hl-soft"[^>]*)\/>/g)) {
    const a = soft[1]!, x = number(a, "x"), y = number(a, "y"), w = number(a, "width"), h = number(a, "height");
    for (const label of labels) {
      const starts = label.left >= x && label.left <= x + w && label.y >= y && label.y <= y + h;
      if (starts && label.right > x + w) {
        pictureProblems.add(`${where}: "${label.words}" ends at ${Math.round(label.right)}, past its highlight (${x + w})`);
      }
    }
  }
}

/** Classes help.css draws without a fill: their shapes cover nothing. */
const UNFILLED = /\b(hl-ring|win-line|ac-line|dev-line|co-line)\b/;

type Offsets = Array<[number, number]>;
/** A text, rect or circle of a picture, in drawing order, with the positions its animations carry it through. */
interface Drawn {
  /** A path's box is its outline's corners (only checkContrast uses paths: as a backdrop). */
  kind: "text" | "rect" | "circle" | "path"; attributes: string; classes: string[];
  /** The shape's box, or a text's measured words; `fit` is a data-fit label's box. */
  box: Box; fit: Box | null; words: string;
  at: Offsets; dimmed: boolean;
  /** The groups it is drawn in, outermost first (numbered in drawing order). */
  groups: number[];
}

const attributeNumber = (attributes: string, name: string): number =>
  Number(pattern(`\\s${name}="([-\\d.]+)"`).exec(attributes)?.[1] ?? NaN);
/**
 * A position as SVG draws it: 0 when the attribute is missing, its number when it is a plain one, and NaN (not
 * measured: the checks skip it) when it is a percentage or anything else.
 */
const position = (attributes: string, name: string): number => {
  const raw = pattern(`\\s${name}="([^"]*)"`).exec(attributes)?.[1];
  if (raw === undefined) return 0;
  return /^\s*-?[\d.]+\s*$/.test(raw) ? Number(raw) : NaN;
};
const classesOf = (attributes: string): string[] => /class="([^"]*)"/.exec(attributes)?.[1]?.split(/\s+/).filter(Boolean) ?? [];
const moved = (box: Box, [dx, dy]: [number, number]): Box => [box[0] + dx, box[1] + dy, box[2], box[3]];
/** Whether two drawn things meet at any moment: moved together, step by step; else at any pair of their positions. */
function meet(a: Box, at: Offsets, b: Box, bt: Offsets): boolean {
  // Still, both of them (the common case): one comparison.
  if (at.length === 1 && bt.length === 1) return overlaps(moved(a, at[0]!), moved(b, bt[0]!));
  if (sameOffsets(at, bt)) return at.some((offset) => overlaps(moved(a, offset), moved(b, offset)));
  return at.some((ao) => bt.some((bo) => overlaps(moved(a, ao), moved(b, bo))));
}
/** Whether two things move together: the same positions, compared by a key made once per list. */
const offsetKeys = new WeakMap<Offsets, string>();
function sameOffsets(a: Offsets, b: Offsets): boolean {
  if (a === b) return true;
  const key = (list: Offsets): string => { let k = offsetKeys.get(list); if (k === undefined) { k = list.join(";"); offsetKeys.set(list, k); } return k; };
  return key(a) === key(b);
}

/**
 * The box a path's points span (M, L, H, V, A, C, S, Q, T, Z, absolute or relative; a curve by its end and control
 * points, an arc by its ends): enough to know what a filled title bar sits under. NaN when it cannot be read.
 */
function pathBox(d: string): Box {
  const tokens = d.match(/[a-zA-Z]|-?\d*\.?\d+(?:e-?\d+)?/g) ?? [];
  let x = 0, y = 0, startX = 0, startY = 0, command = "", i = 0;
  const xs: number[] = [], ys: number[] = [];
  const take = (): number => Number(tokens[i++]);
  const visit = (px: number, py: number): void => { xs.push(px); ys.push(py); };
  while (i < tokens.length) {
    if (/[a-zA-Z]/.test(tokens[i]!)) command = tokens[i++]!;
    const relative = command === command.toLowerCase(), base = (v: number, origin: number): number => relative ? origin + v : v;
    switch (command.toUpperCase()) {
      case "M": case "L": case "T": { x = base(take(), x); y = base(take(), y); if (command.toUpperCase() === "M") { startX = x; startY = y; command = relative ? "l" : "L"; } visit(x, y); break; }
      case "H": x = base(take(), x); visit(x, y); break;
      case "V": y = base(take(), y); visit(x, y); break;
      case "C": { for (let k = 0; k < 2; k += 1) visit(base(take(), x), base(take(), y)); x = base(take(), x); y = base(take(), y); visit(x, y); break; }
      case "S": case "Q": { visit(base(take(), x), base(take(), y)); x = base(take(), x); y = base(take(), y); visit(x, y); break; }
      case "A": { i += 5; x = base(take(), x); y = base(take(), y); visit(x, y); break; }
      case "Z": x = startX; y = startY; if (i < tokens.length && !/[a-zA-Z]/.test(tokens[i]!)) return [NaN, NaN, NaN, NaN]; break;
      default: return [NaN, NaN, NaN, NaN];
    }
  }
  if (!xs.length) return [NaN, NaN, NaN, NaN];
  const left = Math.min(...xs), top = Math.min(...ys);
  return [left, top, Math.max(...xs) - left, Math.max(...ys) - top];
}

/**
 * Every text, rect and circle in picture coordinates (untransformed), in drawing order. Nothing inside <defs>,
 * <clipPath> or <mask> is drawn; a <g opacity="…"> dims what it holds; help.css's drag, slide and slide-y move a group
 * or the shape itself.
 */
// Each picture (as one language fills it) is read once and shared by every check that looks at it.
const drawnCache = new Map<string, Drawn[]>();
function drawn(svg: string): Drawn[] {
  let found = drawnCache.get(svg);
  if (!found) {
    if (drawnCache.size > 256) drawnCache.clear();
    found = readDrawn(svg);
    drawnCache.set(svg, found);
  }
  return found;
}

function readDrawn(svg: string): Drawn[] {
  const flat = untransformed(svg);
  const found: Drawn[] = [];
  const groups: Array<{ at: Offsets; dimmed: boolean; classes: string[]; ids: number[] }> = [];
  let hidden = 0, nextGroup = 0;
  const combine = (outer: Offsets, inner: Offsets): Offsets =>
    outer.flatMap(([ax, ay]) => inner.map(([bx, by]): [number, number] => [ax + bx, ay + by]));
  const tags = /<(defs|clipPath|mask)\b[^>]*?(\/?)>|<\/(defs|clipPath|mask)>|<g\b([^>]*)>|<\/g>|<text\b([^>]*)>([\s\S]*?)<\/text>|<(rect|circle|path)\b([^>]*?)\/?>/g;
  for (const match of flat.matchAll(tags)) {
    if (match[1] !== undefined) { if (!match[2]) hidden += 1; continue; }
    if (match[3] !== undefined) { hidden = Math.max(0, hidden - 1); continue; }
    if (match[0] === "</g>") { groups.pop(); continue; }
    const parent = groups[groups.length - 1] ?? { at: [[0, 0]] as Offsets, dimmed: false, classes: [] as string[], ids: [] as number[] };
    if (match[4] !== undefined) {
      if (!match[0].endsWith("/>")) {
        groups.push({
          at: combine(parent.at, groupOffsets(match[4])),
          dimmed: parent.dimmed || /\sopacity="/.test(match[4]),
          classes: [...parent.classes, ...classesOf(match[4])],
          ids: [...parent.ids, nextGroup++]
        });
      }
      continue;
    }
    if (hidden) continue;
    const a = match[5] ?? match[8]!;
    const at = combine(parent.at, groupOffsets(a));
    const classes = [...parent.classes, ...classesOf(a)];
    if (match[5] !== undefined) {
      const content = match[6]!.replace(/<[^>]+>/g, "");
      const x = position(a, "x"), y = position(a, "y"), size = labelSize(a), width = labelWidth(a, content);
      if (![x, y, width].every(Number.isFinite)) continue;
      const anchor = /text-anchor="(middle|end)"/.exec(a)?.[1];
      const leftOf = (w: number): number => anchor === "middle" ? x - w / 2 : anchor === "end" ? x - w : x;
      const fitWidth = Number(/\sdata-fit="(\d+)"/.exec(a)?.[1] ?? NaN);
      found.push({
        kind: "text", attributes: a, classes, words: unescape(content), at, dimmed: parent.dimmed, groups: parent.ids,
        box: [leftOf(width), y - size * 0.75, width, size * 0.95],
        fit: Number.isFinite(fitWidth) ? [leftOf(fitWidth), y - size * 0.75, fitWidth, size * 0.95] : null
      });
      continue;
    }
    const r = attributeNumber(a, "r");
    const box: Box = match[7] === "rect"
      ? [position(a, "x"), position(a, "y"), attributeNumber(a, "width"), attributeNumber(a, "height")]
      : match[7] === "circle" ? [position(a, "cx") - r, position(a, "cy") - r, r * 2, r * 2]
      : pathBox(/\sd="([^"]*)"/.exec(a)?.[1] ?? "");
    if (!box.every(Number.isFinite)) continue;
    found.push({ kind: match[7] as "rect" | "circle" | "path", attributes: a, classes, box, fit: null, words: "", at, dimmed: parent.dimmed, groups: parent.ids });
  }
  return found;
}

/** See-through: an opacity, a fill-opacity, or a class help.css fills with a colour mix (hl-soft). */
const translucent = (shape: Drawn): boolean =>
  // A fade-up / fade-down shape's opacity attribute does not hold: its loop sets the opacity from 0 to 1, so for part
  // of it the shape is solid.
  (/\sopacity="/.test(shape.attributes) && !shape.classes.some((name) => name === "fade-up" || name === "fade-down")) ||
  /fill-opacity/.test(shape.attributes) || shape.classes.includes("hl-soft");

/** A shape that hides what is under it: filled (no fill="none" or fill:none, no outline-only class), not see-through, not the backdrop. */
const fills = (shape: Drawn): boolean =>
  !/\sfill="none"|fill:\s*none/.test(shape.attributes) && !UNFILLED.test(shape.classes.join(" ")) &&
  !shape.classes.includes("pic-bg") && !translucent(shape);

/**
 * A label's box (data-fit wide, its font's height) must not be under a filled shape drawn after it: one that is
 * there all the time, or for part of an animation, wherever the animation carries either of them (a page's overlay on
 * top of a part counts too). Two things are meant: a dimmed backdrop (labels in a <g opacity="…">, which a dialog then
 * covers), and a label drawn again on top of the shape (a part's label shown highlighted).
 */
export function checkCovered(svg: string, where: string): void {
  const labels: Array<{ label: Drawn; covered: Set<string> }> = [];
  for (const item of drawn(svg)) {
    if (item.kind === "text") {
      if (!item.fit) continue;
      // Drawn again on top: the earlier copy's covers no longer count.
      for (const earlier of labels) if (earlier.label.words === item.words && overlaps(earlier.label.fit!, item.fit)) earlier.covered.clear();
      if (!item.dimmed) labels.push({ label: item, covered: new Set() });
      continue;
    }
    if (item.kind === "path" || !fills(item)) continue;
    for (const { label, covered } of labels) if (meet(label.fit!, label.at, item.box, item.at)) covered.add(item.kind);
  }
  for (const { label, covered } of labels) {
    for (const kind of covered) {
      pictureProblems.add(`${where}: a ${kind} drawn later covers "${label.words}" (its box ${label.fit!.map(Math.round).join(", ")})`);
    }
  }
}

/**
 * Two different words at one place make one unreadable smudge, also for people who ask for less motion (no loop
 * runs then): fine only as a fade-down / fade-up pair, of which help.css shows just the fade-up when nothing moves.
 */
export function checkStacked(svg: string, where: string): void {
  const items = drawn(svg);
  const texts = items.filter((item) => item.kind === "text" && item.words.trim() && !item.classes.some((name) => name.startsWith("co-")));
  const inside = (outer: Box, inner: Box): boolean =>
    inner[0] >= outer[0] && inner[1] >= outer[1] && inner[0] + inner[2] <= outer[0] + outer[2] && inner[1] + inner[3] <= outer[1] + outer[3];
  // The earlier words hidden whole by a filled shape drawn after them (still, and wherever both move): not a smudge.
  const hidden = (text: Drawn, before: Drawn): boolean =>
    items.slice(items.indexOf(text) + 1, items.indexOf(before)).some((shape) => (shape.kind === "rect" || shape.kind === "circle") && fills(shape) &&
      sameOffsets(shape.at, text.at) && inside(shape.box, text.box));
  for (let i = 0; i < texts.length; i += 1) {
    for (let j = i + 1; j < texts.length; j += 1) {
      const a = texts[i]!, b = texts[j]!;
      if (!meet(a.box, a.at, b.box, b.at) || hidden(a, b)) continue;
      // The same words again on top of the first, with nothing filled between: two outlines, one ghosting the other.
      if (a.words === b.words) { pictureProblems.add(`${where}: "${a.words}" is drawn twice over itself (hide the first, or draw it once)`); continue; }
      const paired = (a.classes.includes("fade-down") && b.classes.includes("fade-up")) ||
        (a.classes.includes("fade-up") && b.classes.includes("fade-down"));
      if (!paired) pictureProblems.add(`${where}: "${a.words}" and "${b.words}" are drawn over each other`);
    }
  }
}

/**
 * What is drawn on a window (class win) after it stays inside it, wherever an animation carries it: a thumb or a box
 * poking past the window's edge. Callouts, highlight rings and another window (a dialog, a dragged dock) are not part of
 * the window under them, and nor is what such a window's group holds (it belongs to that window).
 */
export function checkFramed(svg: string, where: string): void {
  const items = drawn(svg);
  const windows = items.filter((item) => item.kind === "rect" && item.classes.includes("win"));
  items.forEach((frame, index) => {
    if (frame.kind !== "rect" || !frame.classes.includes("win") || frame.at.length > 1) return;
    const [fx, fy, fw, fh] = frame.box;
    // Groups that hold a window of their own (not this frame): their content is that window's.
    const ownWindow = (item: Drawn): boolean => item.groups.some((group) =>
      !frame.groups.includes(group) && windows.some((other) => other !== frame && other.groups.includes(group)));
    for (const item of items.slice(index + 1)) {
      if (item.kind === "text" || item.kind === "path" || item.classes.some((name) => /^(co-.*|hl-ring|win|win-bar|pic-bg)$/.test(name)) || ownWindow(item)) continue;
      const placed = item.at.map((offset) => moved(item.box, offset));
      if (!placed.some((box) => overlaps(box, frame.box))) continue;
      const out = placed.find(([x, y, w, h]) => x < fx || y < fy || x + w > fx + fw || y + h > fy + fh);
      if (out) pictureProblems.add(`${where}: a ${item.kind} (${out.map(Math.round).join(", ")}) pokes out of its window (${frame.box.map(Math.round).join(", ")})`);
    }
  });
}

type Theme = "dark" | "light";
/** help.css as the pictures see it, per theme: the colour tokens, and the fill each class gives (the last rule wins). */
type ClassFills = Record<string, { fill: string; order: number }>;
interface PictureColors { themes: Record<Theme, Record<string, string>>; classFill: Record<Theme, ClassFills> }
let pictureColors: PictureColors | null = null;
function colors(): PictureColors {
  if (pictureColors) return pictureColors;
  const css = read(join(SOURCE, "templates", "help.css")).replace(/\/\*[\s\S]*?\*\//g, "");
  // Each @media block's inside, found by its braces; what is outside every @media block applies in both themes.
  const media: Array<{ query: string; body: string; from: number; to: number }> = [];
  for (const start of css.matchAll(/@media\s*([^{]+)\{/g)) {
    let depth = 1, at = start.index! + start[0].length;
    while (depth && at < css.length) { if (css[at] === "{") depth += 1; else if (css[at] === "}") depth -= 1; at += 1; }
    media.push({ query: start[1]!.trim(), body: css.slice(start.index! + start[0].length, at - 1), from: start.index!, to: at });
  }
  // Only the outermost blocks are cut out (a block inside another goes with it), from the end so offsets hold.
  const outer = media.filter((block) => !media.some((other) => other !== block && other.from < block.from && block.to <= other.to));
  let base = css;
  for (const block of [...outer].sort((a, b) => b.from - a.from)) base = base.slice(0, block.from) + base.slice(block.to);
  const light = outer.filter((block) => block.query.includes("prefers-color-scheme: light")).map((block) => block.body).join("\n");
  const tokens = (text: string): Record<string, string> => {
    const root = [...text.matchAll(/:root\s*\{([^}]*)\}/g)].map((m) => m[1]!).join(";");
    return Object.fromEntries([...root.matchAll(/--([a-z0-9-]+):\s*([^;]+);/g)].map((m) => [m[1]!, m[2]!.trim()]));
  };
  // Each class's fill per theme, as the cascade gives it: rules in source order, a later one wins; a rule inside the
  // light-scheme @media counts in the light theme only, one inside any other @media (print, motion) in neither.
  const classFill: Record<Theme, ClassFills> = { dark: {}, light: {} };
  for (const rule of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    const fill = /(?:^|[\s;])fill:\s*([^;]+);/.exec(rule[2]!)?.[1]?.trim();
    if (!fill) continue;
    const inside = outer.find((block) => block.from < rule.index! && rule.index! < block.to);
    const themes: Theme[] = !inside ? ["dark", "light"] : inside.query.includes("prefers-color-scheme: light") ? ["light"] : [];
    // Every simple class selector the rule names (".tx, .tx-b" or ".pic .tx": the last class of each).
    for (const selector of rule[1]!.split(",")) {
      const name = /\.([a-z0-9-]+)\s*$/.exec(selector.trim())?.[1];
      if (name) for (const theme of themes) classFill[theme][name] = { fill, order: rule.index! };
    }
  }
  const darkTokens = tokens(base);
  pictureColors = {
    themes: { dark: darkTokens, light: { ...darkTokens, ...tokens(light) } },
    classFill
  };
  return pictureColors;
}

/** Words checkContrast could not measure in this run (a see-through backdrop, a colour it cannot know), for the log. */
export const contrastUntested = new Set<string>();

/** A fill as red, green, blue (0..255) in one theme; null for what cannot be known (a mix, transparent, none). */
function resolveColor(value: string, theme: Record<string, string>, depth = 0): [number, number, number] | null {
  const token = /^var\(--([a-z0-9-]+)\)$/.exec(value.trim());
  if (token) return depth > 5 || !(token[1]! in theme) ? null : resolveColor(theme[token[1]!]!, theme, depth + 1);
  const hex = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(value.trim())?.[1];
  if (!hex) return null;
  const full = hex.length === 3 ? [...hex].map((c) => c + c).join("") : hex;
  return [0, 2, 4].map((i) => parseInt(full.slice(i, i + 2), 16)) as [number, number, number];
}

/** WCAG 2 contrast ratio of two colours. */
export function contrast(a: [number, number, number], b: [number, number, number]): number {
  const luminance = (rgb: [number, number, number]): number => {
    const [r, g, bl] = rgb.map((v) => { const c = v / 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; }) as [number, number, number];
    return 0.2126 * r + 0.7152 * g + 0.0722 * bl;
  };
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
}

/** The fill a text or shape is drawn with in a theme: its style, its fill attribute, else what its classes give (the cascade). */
function fillOf(item: Drawn, theme: Theme): string | null {
  const own = /style="(?:[^"]*?[\s;])?fill:\s*([^;"]+)/.exec(item.attributes)?.[1] ?? /\sfill="([^"]+)"/.exec(item.attributes)?.[1];
  if (own) return own.trim();
  // Of the element's classes, the one whose rule comes last in help.css wins, as in the browser.
  const classFill = colors().classFill[theme];
  const winner = classesOf(item.attributes).filter((c) => c in classFill).sort((a, b) => classFill[b]!.order - classFill[a]!.order)[0];
  return winner ? classFill[winner]!.fill : null;
}

/**
 * Words must stand out from what they are drawn on, in the dark and the light theme (WCAG 2: 4.5:1, or 3:1 for large
 * words: 24 px, or 18.66 px bold). The backdrop is the last filled shape under the words' middle; a backdrop that is
 * see-through (opacity, a colour mix) or a colour this check cannot know is left alone, as are dimmed words.
 */
export function checkContrast(svg: string, where: string): void {
  const items = drawn(svg);
  const { themes } = colors();
  const untested = (text: Drawn, why: string): void => { contrastUntested.add(`${where}: "${text.words}" (${why})`); };
  items.forEach((text, index) => {
    if (text.kind !== "text" || !text.words.trim() || text.dimmed || /\sopacity="/.test(text.attributes)) return;
    const [x, y, w, h] = text.box, middle: Box = [x + w / 2, y + h / 2, 0.01, 0.01];
    // The last shape under the words' middle that paints there: filled, or see-through (which this check cannot mix).
    const under = items.slice(0, index).reverse().find((shape) =>
      shape.kind !== "text" && !shape.classes.includes("pic-bg") && (fills(shape) || (translucent(shape) &&
        !/\sfill="none"|fill:\s*none/.test(shape.attributes) && !UNFILLED.test(shape.classes.join(" ")))) &&
      meet(shape.box, shape.at, middle, text.at));
    const backdrop = under ?? items.find((shape) => shape.classes.includes("pic-bg"));
    if (!backdrop) { untested(text, "nothing under it"); return; }
    if (translucent(backdrop)) { untested(text, "see-through backdrop"); return; }
    const size = labelSize(text.attributes);
    const bold = /tx-(b|on|w|h)\b|co-text|pin-text|font-weight/.test(text.attributes);
    const needed = size >= 24 || (size >= 18.66 && bold) ? 3 : 4.5;
    for (const theme of ["dark", "light"] as const) {
      const textFill = fillOf(text, theme);
      const backFill = fillOf(backdrop, theme) ?? (backdrop.classes.includes("pic-bg") ? "var(--pic-bg)" : null);
      const fore = textFill ? resolveColor(textFill, themes[theme]) : null, back = backFill ? resolveColor(backFill, themes[theme]) : null;
      if (!fore || !back) { untested(text, `a colour this check cannot know in the ${theme} theme`); continue; }
      const ratio = contrast(fore, back);
      if (ratio < needed) {
        pictureProblems.add(`${where}: "${text.words}" is ${ratio.toFixed(2)}:1 on its backdrop in the ${theme} theme (needs ${needed}:1)`);
      }
    }
  });
}

/** <text … data-fit="W">: the words, in this language, must fit W wide (their box in the picture). */
function checkFit(svg: string, where: string): string {
  return svg.replace(/<text([^>]*?)\sdata-fit="(\d+)"([^>]*)>([^<]*)<\/text>/g, (_whole, before: string, fit: string, after: string, content: string) => {
    const attributes = before + after;
    const width = labelWidth(attributes, content);
    if (width > Number(fit)) pictureProblems.add(`${where}: "${unescape(content)}" is about ${Math.round(width)} wide, its box ${fit}`);
    return `<text${attributes}>${content}</text>`;
  });
}

/** The SVG without groups that move or scale their content (their shapes are not in picture coordinates). */
export function untransformed(svg: string): string {
  let out = "", depth = 0, skipFrom = -1;
  const tags = /<g\b[^>]*>|<\/g>/g;
  let last = 0, match: RegExpExecArray | null;
  while ((match = tags.exec(svg))) {
    // A self-closing <g …/> holds nothing: it opens no group (a transformed one is simply left out).
    if (match[0] !== "</g>" && /\/>$/.test(match[0])) {
      if (skipFrom < 0 && /\stransform="/.test(match[0])) { out += svg.slice(last, match.index); last = tags.lastIndex; }
      continue;
    }
    const opening = match[0] !== "</g>";
    if (skipFrom < 0) {
      if (opening && /\stransform="/.test(match[0])) { out += svg.slice(last, match.index); skipFrom = match.index; depth = 1; }
    } else {
      depth += opening ? 1 : -1;
      if (depth === 0) { skipFrom = -1; last = tags.lastIndex; }
    }
  }
  return skipFrom < 0 ? out + svg.slice(last) : out;
}

type Box = [number, number, number, number];
/** help.css: .hl-ring's stroke-width, and how far .pulse scales it (@keyframes pulse). */
const RING_STROKE = 4, PULSE_SCALE = 1.05;
const overlaps = (a: Box, b: Box): boolean => a[0] < b[0] + b[2] && b[0] < a[0] + a[2] && a[1] < b[1] + b[3] && b[1] < a[1] + a[3];

/** The callout's pill against every highlighted control (hl-ring) and its own dot (co-dot, where its line ends). */
export function checkCallout(svg: string, where: string): void {
  const flat = untransformed(svg);
  const pill = /<rect class="co-pill" x="([-\d.]+)" y="([-\d.]+)" width="([\d.]+)" height="([\d.]+)"/.exec(flat);
  if (!pill) return;
  const box: Box = [Number(pill[1]), Number(pill[2]), Number(pill[3]), Number(pill[4])];
  const number = (attributes: string, name: string): number => Number(pattern(`\\s${name}="([-\\d.]+)"`).exec(attributes)?.[1] ?? NaN);
  for (const ring of flat.matchAll(/<(rect|circle)\b([^>]*class="hl-ring[^"]*"[^>]*)\/>/g)) {
    const a = ring[2]!;
    const shape: Box = ring[1] === "rect"
      ? [number(a, "x"), number(a, "y"), number(a, "width"), number(a, "height")]
      : [number(a, "cx") - number(a, "r"), number(a, "cy") - number(a, "r"), number(a, "r") * 2, number(a, "r") * 2];
    // As drawn: its stroke (help.css .hl-ring) and, pulsing, scaled up about its centre (@keyframes pulse).
    const grow = RING_STROKE + (/\bpulse\b/.test(a) ? Math.max(shape[2], shape[3]) * (PULSE_SCALE - 1) / 2 : 0);
    const target: Box = [shape[0] - grow, shape[1] - grow, shape[2] + grow * 2, shape[3] + grow * 2];
    if (target.every(Number.isFinite) && overlaps(box, target)) pictureProblems.add(`${where}: the callout covers a highlighted control`);
  }
  for (const dot of flat.matchAll(/<circle\b([^>]*class="co-dot"[^>]*)\/>/g)) {
    const a = dot[1]!, r = number(a, "r");
    const spot: Box = [number(a, "cx") - r, number(a, "cy") - r, r * 2, r * 2];
    if (spot.every(Number.isFinite) && overlaps(box, spot)) pictureProblems.add(`${where}: the callout covers its own dot`);
  }
  // Every word in the picture, wherever an animation (help.css drag, slide, slide-y) carries it.
  for (const text of drawn(svg)) {
    if (text.kind !== "text" || !text.words.trim() || text.classes.some((name) => name.startsWith("co-"))) continue;
    if (text.at.some((offset) => overlaps(box, moved(text.box, offset)))) {
      pictureProblems.add(`${where}: the callout covers "${text.words}"${text.at.length > 1 ? " (as it moves)" : ""}`);
    }
  }
}

/** Where an animation moves a group or a shape (help.css @keyframes drag, slide, slide-y), sampled from start to end. */
function groupOffsets(attributes: string): Array<[number, number]> {
  const kind = /class="([^"]*)"/.exec(attributes)?.[1]?.split(/\s+/) ?? [];
  const value = (name: string, fallback: number): number => Number(pattern(`--${name}:\\s*(-?[\\d.]+)px`).exec(attributes)?.[1] ?? fallback);
  let end: [number, number] | null = null;
  if (kind.includes("drag")) end = [value("dx", 160), value("dy", 0)];
  else if (kind.includes("slide")) end = [value("slide", 120), 0];
  else if (kind.includes("slide-y")) end = [0, value("slide", -90)];
  if (!end) return [[0, 0]];
  return Array.from({ length: 11 }, (_unused, i): [number, number] => [end![0] * i / 10, end![1] * i / 10]);
}

/**
 * Every rect and circle stays inside the viewBox, wherever an animation carries it (a device drawn past its edge is cut
 * off). Read as the other picture checks read shapes (drawn): a missing position is 0, a percentage is not measured, and
 * nothing in <defs>, <clipPath> or <mask> is drawn.
 */
export function checkBounds(svg: string, where: string): void {
  const view = /<svg\b[^>]*\sviewBox="([-\d.]+) ([-\d.]+) ([\d.]+) ([\d.]+)"/.exec(svg);
  if (!view) return;
  const [left, top, width, height] = view.slice(1, 5).map(Number) as [number, number, number, number];
  for (const shape of drawn(svg)) {
    if (shape.kind !== "rect" && shape.kind !== "circle") continue;
    const out = shape.at.map((offset) => moved(shape.box, offset))
      .find(([x, y, w, h]) => x < left || y < top || x + w > left + width || y + h > top + height);
    if (out) {
      const [x, y, w, h] = out;
      pictureProblems.add(`${where}: a ${shape.kind} (${Math.round(x)}, ${Math.round(y)}, ${Math.round(w)} x ${Math.round(h)}) is outside the picture`);
    }
  }
}

export function picture(words: Words, id: string, calloutText: string, label: string): string {
  let svg: string;
  if (id.startsWith("gen:deck:")) {
    const [slug, controller, column, row] = id.slice("gen:deck:".length).split(":");
    svg = controller
      ? deckPicture(slug!, { controller: controller as "K" | "E", column: Number(column), row: Number(row) }, true)
      : deckPicture(slug!, null, false);
  } else {
    const path = join(SOURCE, "pictures", `${id}.svg`);
    if (!exists(path)) throw new Error(`missing picture ${id}`);
    svg = read(path).replace(/<\?include ([a-z0-9-]+)\?>/g, (_whole, part: string) => picturePart(part));
  }
  svg = svg
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/<callout ([^>]*)\/>/g, (_whole, attributes: string) => callout(attributes, calloutText, `${words.language}: picture ${id}`))
    .replace(/\{\{(ui|companion|pi|plugin|action|chrome):([A-Za-z0-9_.-]+)\}\}/g, (_whole, kind: string, key: string) => esc(words.label(kind, key)));
  checkHighlights(svg, `${words.language}: picture ${id}`);
  checkCovered(svg, `${words.language}: picture ${id}`);
  checkStacked(svg, `${words.language}: picture ${id}`);
  checkFramed(svg, `${words.language}: picture ${id}`);
  checkContrast(svg, `${words.language}: picture ${id}`);
  svg = checkFit(svg, `${words.language}: picture ${id}`);
  // A label made of <tspan>s cannot be measured: data-fit labels are plain text.
  if (/data-fit=/.test(svg)) pictureProblems.add(`${words.language}: picture ${id}: a data-fit label is not plain text (no <tspan>)`);
  checkCallout(svg, `${words.language}: picture ${id}`);
  checkBounds(svg, `${words.language}: picture ${id}`);
  if (/\{\{|<\?|<callout/.test(svg)) throw new Error(`picture ${id}: something was not filled in`);
  return svg
    .replace(/<svg\b([^>]*)>/, (_whole, attributes: string) =>
      `<svg${attributes.replace(/\s(role|aria-label|aria-hidden|class)="[^"]*"/g, "")} class="pic" role="img" aria-label="${esc(label)}">`)
    .replace(/>\s+</g, "><")
    .replace(/\s{2,}/g, " ")
    .trim();
}

interface Spot { controller: "K" | "E"; column: number; row: number }

/** A deck from its layout: the keys coloured by what they do, as the settings page's layout pictures, one ringed. */
export function deckPicture(slug: string, spot: Spot | null, withCallout: boolean): string {
  const guide = LAYOUT_GUIDE[slug];
  if (!guide) throw new Error(`no layout guide for ${slug}`);
  // A deck with dials (Stream Deck +) is drawn smaller, so the whole device, its dials and a callout above it fit
  // in the 640 x 400 picture with room to spare (checkBounds and checkCallout hold every picture to that).
  const dials = guide.dials > 0;
  const key = dials ? 68 : guide.columns >= 5 ? 72 : 84, gap = dials ? 14 : 16, pad = dials ? 26 : 32;
  const stripGap = dials ? 14 : 18, strip = dials ? 28 : 34, dial = dials ? 28 : 34, dialTop = dials ? 20 : 25, ring = dial + 8;
  const dialDrop = dial + 14; // from the strip's bottom to a dial's centre
  const keysWidth = guide.columns * key + (guide.columns - 1) * gap;
  const keysHeight = guide.rows * key + (guide.rows - 1) * gap;
  const dialArea = dials ? stripGap + strip + dialDrop + ring + 18 - pad : 0;
  const bodyWidth = keysWidth + pad * 2, bodyHeight = keysHeight + pad * 2 + dialArea;
  const x0 = (640 - bodyWidth) / 2, y0 = (400 - bodyHeight) / 2 + (withCallout ? 16 : 0);
  const at = (controller: "K" | "E", column: number, row: number) =>
    guide.cells.find((cell) => cell[0] === controller && cell[1] === column && cell[2] === row);
  const parts: string[] = [
    `<rect class="dev-body" x="${x0}" y="${y0}" width="${bodyWidth}" height="${bodyHeight}" rx="28"/>`,
    `<rect class="dev-face" x="${x0 + 14}" y="${y0 + 14}" width="${bodyWidth - 28}" height="${bodyHeight - 28}" rx="18"/>`
  ];
  let target: [number, number] | null = null;
  for (let row = 0; row < guide.rows; row += 1) {
    for (let column = 0; column < guide.columns; column += 1) {
      const cell = at("K", column, row);
      const x = x0 + pad + column * (key + gap), y = y0 + pad + row * (key + gap);
      const color = cell ? LAYOUT_KIND_COLORS[cell[3]] : null;
      const lit = spot?.controller === "K" && spot.column === column && spot.row === row;
      parts.push(`<rect class="dev-key${lit ? " press" : ""}" x="${x}" y="${y}" width="${key}" height="${key}" rx="14"/>`);
      if (color) parts.push(`<rect x="${x + 10}" y="${y + key - 20}" width="${key - 20}" height="8" rx="4" fill="${color}"${lit ? "" : " opacity=\".85\""}/>`);
      if (cell && cell[4]) parts.push(`<rect x="${x + 6}" y="${y + 6}" width="${key - 12}" height="${key - 12}" rx="10" fill="none" stroke="${color}" stroke-width="2" stroke-dasharray="5 4"/>`);
      if (lit) {
        parts.push(`<rect class="hl-ring pulse" x="${x - 6}" y="${y - 6}" width="${key + 12}" height="${key + 12}" rx="18"/>`);
        target = [x + key / 2, y];
      }
    }
  }
  if (guide.dials > 0) {
    const stripY = y0 + pad + keysHeight + stripGap;
    parts.push(`<rect class="dev-strip" x="${x0 + pad}" y="${stripY}" width="${keysWidth}" height="${strip}" rx="10"/>`);
    const span = keysWidth / guide.dials;
    for (let column = 0; column < guide.dials; column += 1) {
      const cell = at("E", column, 0);
      const cx = x0 + pad + span * column + span / 2, cy = stripY + strip + dialDrop;
      parts.push(`<circle class="dev-dial" cx="${cx}" cy="${cy}" r="${dial}"/><circle class="dev-dial-top" cx="${cx}" cy="${cy}" r="${dialTop}"/>`);
      if (cell) parts.push(`<path d="M${cx} ${cy - dialTop} v12" stroke="${LAYOUT_KIND_COLORS[cell[3]]}" stroke-width="5" stroke-linecap="round"/>`);
      if (spot?.controller === "E" && spot.column === column) {
        parts.push(`<circle class="hl-ring pulse" cx="${cx}" cy="${cy}" r="${ring}"/>`);
        target = [cx, cy - ring];
      }
    }
  }
  if (withCallout && target) {
    const [tx, ty] = target;
    parts.push(`<callout x="${Math.max(24, Math.min(tx - 20, 420))}" y="${Math.max(8, y0 - 56)}" tx="${tx}" ty="${ty}"/>`);
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 400"><rect class="pic-bg" width="640" height="400" rx="24"/>${parts.join("")}</svg>`;
}

// ---------------------------------------------------------------------------------------------------------------
// Pages

interface Build { config: HelpConfig; platform: Platform; version: string; english: Json; files: Map<string, string> }

const pageVisible = (config: HelpConfig, id: string, platform: Platform): boolean => {
  const page = config.pages[id];
  return Boolean(page) && (!page!.platforms || platform === "web" || page!.platforms.includes(platform));
};

/** The pages this build writes, in every language. */
export function pageIds(config: HelpConfig, platform: Platform): string[] {
  return Object.keys(config.pages).filter((id) => pageVisible(config, id, platform));
}

function frame(build: Build, words: Words, page: string, title: string, content: string, bodyClass: string): string {
  const { config } = build;
  const options = config.languages.map((language) =>
    `<li><a href="../${language}/${page}.html" hreflang="${language}" lang="${language}"${language === words.language ? " aria-current=\"true\"" : ""}>${esc(config.languageNames[language]!)}</a></li>`).join("");
  const alternates = config.languages.map((language) => `<link rel="alternate" hreflang="${language}" href="../${language}/${page}.html">`).join("");
  const footer = esc(words.resolve(words.raw("ui.footer") as string, { version: build.version })) +
    (build.platform === "web" ? "" : ` <span class="foot-off">${esc(words.plain("ui.offline"))}</span>`);
  return read(join(SOURCE, "templates", "page.html"))
    .replace(/\{\{lang\}\}/g, words.language)
    .replace("{{title}}", esc(title))
    .replace(/\{\{siteName\}\}/g, esc(words.plain("ui.siteName")))
    .replace("{{alternates}}", alternates)
    .replace("{{bodyClass}}", bodyClass)
    .replace("{{skip}}", esc(words.plain("ui.skip")))
    .replace("{{allHelp}}", esc(words.plain("ui.allHelp")))
    .replace(/\{\{language\}\}/g, esc(words.plain("ui.language")))
    .replace(/\{\{languageName\}\}/g, esc(config.languageNames[words.language]!))
    .replace("{{languages}}", options)
    .replace("{{content}}", content)
    .replace("{{footer}}", footer);
}

function tile(_build: Build, words: Words, def: TileDef, optional = false): string {
  const icon = picture(words, def.icon, "", "").replace(/ role="img" aria-label="[^"]*"/, " aria-hidden=\"true\" focusable=\"false\"");
  const tag = optional ? `<span class="tag">${esc(words.plain("ui.optionalTag"))}</span>` : "";
  return `<li><a class="tile${optional ? " tile-desk" : ""}" href="${def.page}.html"><span class="tile-icon">${icon}</span>` +
    `<span class="tile-text"><span class="tile-name">${esc(words.plain(`pages.${def.page}.tile`))}</span>${tag}` +
    `<span class="tile-note">${esc(words.plain(`pages.${def.page}.tileNote`))}</span></span></a></li>`;
}

function deskCard(build: Build, words: Words): string {
  return `<ul class="tiles tiles-desk">${tile(build, words, build.config.desk, true)}</ul>`;
}

function startPage(build: Build, words: Words): string {
  const { config, platform } = build;
  const shown = (def: TileDef) => !def.platforms || platform === "web" || def.platforms.includes(platform);
  return `<section class="hero"><h1>${esc(words.plain("pages.index.title"))}</h1><p class="lead">${inline(words, words.raw("pages.index.lead") as string, config)}</p></section>` +
    `<ul class="tiles">${config.tiles.filter(shown).map((def) => tile(build, words, def)).join("")}</ul>` +
    `<h2 class="section-title">${esc(words.plain("pages.index.alsoHeading"))}</h2>` +
    `<ul class="tiles tiles-also">${config.also.filter(shown).map((def) => tile(build, words, def)).join("")}</ul>` +
    deskCard(build, words);
}

function devicesPage(build: Build, words: Words, id: string, def: PageDef): string {
  const cards = (def.devices ?? []).map((device) => {
    const starter = build.config.pages[device]!.starter!;
    return `<li><a class="tile tile-device" href="${device}.html"><span class="tile-icon tile-deck">${picture(words, `gen:deck:${starter}`, "", "").replace(/ role="img" aria-label="[^"]*"/, " aria-hidden=\"true\" focusable=\"false\"")}</span>` +
      `<span class="tile-text"><span class="tile-name">${esc(words.plain(`pages.${device}.tile`))}</span><span class="tile-note">${esc(words.plain(`pages.${device}.tileNote`))}</span></span></a></li>`;
  }).join("");
  return `<p class="crumbs"><a href="index.html">${esc(words.plain("ui.allHelp"))}</a></p>` +
    `<section class="hero"><h1>${esc(words.plain(`pages.${id}.title`))}</h1><p class="lead">${inline(words, words.raw(`pages.${id}.lead`) as string, build.config)}</p></section>` +
    `<ul class="tiles tiles-devices">${cards}</ul><p class="note">${inline(words, words.raw(`pages.${id}.otherDecks`) as string, build.config)}</p>` +
    `<h2 class="section-title">${esc(words.plain("ui.moreHeading"))}</h2>${deskCard(build, words)}`;
}

function stepText(_words: Words, pageId: string, step: StepDef, field: string): string {
  return step.shared ? `shared.${step.shared}.${field}` : `pages.${pageId}.steps.${step.id}.${field}`;
}

function layoutList(build: Build, words: Words, def: PageDef): string {
  const pi = (key: string) => words.label("pi", key);
  const plugin = (key: string, name: string) => words.label("plugin", key).replace("{name}", name);
  const own = READY_LAYOUTS.filter((layout) => layout.deviceType === def.deviceType);
  const ordered: ReadyLayout[] = [...own.filter(isStarterLayout), ...own.filter((layout) => !isStarterLayout(layout))];
  const lines: Record<string, string> = {
    scenesDials: "layoutLineScenesDials", scenes: "layoutLineScenes", sceneStudioTbar: "layoutLineSceneStudioTbar",
    sceneStudio: "layoutLineSceneStudio", sources: "layoutLineSources", sourcesHalf: "layoutLineSourcesHalf",
    creative: "layoutLineCreative", playlister: "layoutLinePlaylister", vjRig: "layoutLineVjRig"
  };
  const modes = { either: "layoutModeEither", studio: "layoutModeStudio", regular: "layoutModeRegular" } as const;
  const items = ordered.map((layout) => {
    const guide = LAYOUT_GUIDE[layout.slug]!;
    const starter = isStarterLayout(layout);
    const choose = guide.chooseAfter;
    const keysOnly = guide.dials === 0;
    const chooseText = choose.includes("playlister") && choose.includes("filter")
      ? pi(keysOnly ? "layoutChooseAfterBothKeys" : "layoutChooseAfterBoth")
      : choose.includes("playlister") ? pi("layoutChooseAfterPlaylister")
      : choose.includes("filter") ? pi(keysOnly ? "layoutChooseAfterFiltersKeys" : "layoutChooseAfterFilters") : "";
    const name = starter ? layout.title : plugin(modes[layout.obsMode], layout.title);
    return `<li class="layout${starter ? " layout-starter" : ""}"><span class="layout-pic">${renderLayoutPictureSvg(guide).replace("<svg ", "<svg aria-hidden=\"true\" focusable=\"false\" ")}</span>` +
      `<span class="layout-text"><span class="layout-name">${esc(name)}</span>${starter ? ` <span class="badge">${esc(pi("layoutStartHere"))}</span>` : ""}` +
      `<span class="layout-line">${esc(pi(lines[layout.purpose]!))}</span>` +
      (layout.obsMode === "studio" ? `<span class="layout-note">${esc(pi("layoutNeedsStudio"))}</span>` : "") +
      (chooseText ? `<span class="layout-note">${esc(chooseText)}</span>` : "") + "</span></li>";
  }).join("");
  return `<section class="extra" aria-labelledby="layouts-title"><h2 class="section-title" id="layouts-title">${esc(words.plain("pages.deck.layoutsHeading"))}</h2>` +
    `<p class="note">${inline(words, words.raw("pages.deck.layoutsIntro") as string, build.config)}</p><ul class="layouts">${items}</ul></section>`;
}

function stepsPage(build: Build, words: Words, id: string, def: PageDef): string {
  const { config, platform } = build;
  const steps = def.steps ?? [];
  const params: Record<string, string | number> = {};
  if (def.starter) params.starter = READY_LAYOUTS.find((layout) => layout.slug === def.starter)!.title;
  const total = steps.length;
  const list = steps.map((step, index) =>
    `<li><a href="#step-${index + 1}" data-step="${index + 1}"><span class="num">${index + 1}</span><span class="list-title">${esc(words.plain(stepText(words, id, step, "title"), params))}</span></a></li>`).join("");
  const figures = steps.map((step, index) => {
    const title = words.plain(stepText(words, id, step, "title"), params);
    const caption = esc(words.resolve(words.raw("ui.stepOf") as string, { n: index + 1, total }));
    const calloutText = words.one(stepText(words, id, step, "callout"), platform, params);
    let body = `<p class="step-text">${richText(words, stepText(words, id, step, "text"), config, platform, params)}</p>`;
    if (step.parts) {
      body += `<ol class="parts">${step.parts.map((part) => `<li><span>${inline(words, words.raw(`pages.${id}.steps.${step.id}.parts.${part}`) as string, config)}</span></li>`).join("")}</ol>`;
    }
    if (step.choices) {
      // Either / or (one fits the person's controller): no numbers, the case named first as the item's heading.
      body += `<ul class="choices">${step.choices.map((choice) => {
        const at = `pages.${id}.steps.${step.id}.choices.${choice}`;
        return `<li><span class="choice-name">${inline(words, words.raw(`${at}.heading`) as string, config)}</span>` +
          `<span class="choice-text">${inline(words, words.raw(`${at}.text`) as string, config)}</span></li>`;
      }).join("")}</ul>`;
    }
    if (step.try) body += `<p class="see"><span class="see-label">${esc(words.plain("ui.youShouldSee"))}</span> ${richText(words, stepText(words, id, step, "see"), config, platform, params)}</p>`;
    // The step's own id is a stable address too (playlister.html#hotkeys), whatever its number (help.js shows it).
    return `<section class="step${step.try ? " step-try" : ""}" id="step-${index + 1}" data-step="${index + 1}" aria-labelledby="step-${index + 1}-title">` +
      `<a class="anchor" id="${step.id}"></a><div class="pic-frame">${picture(words, pictureFor(step.picture, platform), calloutText, calloutText ? `${title}: ${calloutText}` : title)}</div>` +
      `<div class="caption"><h2 class="step-title" id="step-${index + 1}-title"><span class="step-of">${caption} — </span>${esc(title)}</h2>${body}</div></section>`;
  }).join("");
  const tag = def.optional ? `<p class="tag-line"><span class="tag">${esc(words.plain("ui.optionalTag"))}</span></p>` : "";
  const parent = def.parent ?? "index";
  const crumbs = `<p class="crumbs"><a href="index.html">${esc(words.plain("ui.allHelp"))}</a>${parent !== "index" ? ` <span aria-hidden="true">›</span> <a href="${parent}.html">${esc(words.plain(`pages.${parent}.title`))}</a>` : ""}</p>`;
  const nav = `<div class="step-nav" hidden><button type="button" class="btn btn-back" data-go="-1">${esc(words.plain("ui.back"))}</button>` +
    `<span class="progress" aria-hidden="true"><span class="progress-fill"></span></span>` +
    `<button type="button" class="btn btn-next" data-go="1">${esc(words.plain("ui.next"))}</button></div>`;
  let extra = "";
  if (def.layouts) extra += layoutList(build, words, def);
  if (def.reference) extra += `<p class="note"><a class="more-link" href="${def.reference}.html">${esc(words.plain(`pages.${id}.reference`))}</a></p>`;
  const more = id === "fadester-desk"
    ? `<p class="note"><a class="more-link" href="index.html">${esc(words.plain("ui.allHelp"))}</a></p>`
    : `<h2 class="section-title">${esc(words.plain("ui.moreHeading"))}</h2>${deskCard(build, words)}`;
  return crumbs + `<section class="hero">${tag}<h1>${esc(words.plain(`pages.${id}.title`))}</h1><p class="lead">${inline(words, words.raw(`pages.${id}.lead`) as string, config)}</p></section>` +
    `<div class="tutorial" data-total="${total}"><nav class="step-list" aria-label="${esc(words.plain("ui.steps"))}"><ol>${list}</ol></nav>` +
    `<div class="stage">${figures}${nav}</div></div>${notesSection(build, words, id, def)}${extra}${more}`;
}

/** A text as paragraphs: each line of it one <p> (on the web, a two-platform text shows both, each after its name). */
function paragraphs(words: Words, path: string, config: HelpConfig, platform: Platform): string {
  const lines = (text: string): string => text.split("\n").filter((line) => line.trim()).map((line) => `<p>${inline(words, line, config)}</p>`).join("");
  const picked = words.pick(words.raw(path), platform);
  if (typeof picked === "string") return lines(picked);
  return picked.map(([name, text]) => `<div class="os"><span class="os-name">${esc(name)}</span>${lines(text)}</div>`).join("");
}

/**
 * The text a topic shows in this language: its text, or, where that quotes Chrome words not verified in this language,
 * its textNoChrome; null when it has none (the topic is then left out, anchor and all).
 */
function topicText(words: Words, base: string): string | null {
  if (words.chromeReady(`${base}.text`)) return `${base}.text`;
  return words.has(`${base}.textNoChrome`) ? `${base}.textNoChrome` : null;
}

/** One topic: its section has the topic's id, so page.html#<id> opens at it. Empty when it is left out here. */
function topicSection(build: Build, words: Words, base: string, topic: TopicDef): string {
  const { config, platform } = build;
  const textPath = topicText(words, base);
  if (!textPath) return "";
  const title = words.plain(`${base}.title`);
  let pic = "";
  if (topic.picture) {
    const calloutText = words.one(`${base}.callout`, platform);
    pic = `<div class="pic-frame">${picture(words, pictureFor(topic.picture, platform), calloutText, calloutText ? `${title}: ${calloutText}` : title)}</div>`;
  }
  return `<section class="topic" id="${topic.id}" aria-labelledby="${topic.id}-title"><h2 class="topic-title" id="${topic.id}-title">${esc(title)}</h2>` +
    `${pic}<div class="topic-text">${paragraphs(words, textPath, config, platform)}</div></section>`;
}

/** A steps page's notes, after the steps (outside the one-step view, so their address scrolls to them). */
function notesSection(build: Build, words: Words, id: string, def: PageDef): string {
  const notes = (def.notes ?? []).filter((note) => topicText(words, `pages.${id}.notes.${note.id}`));
  if (!notes.length) return "";
  return `<section class="notes" aria-labelledby="notes-title"><h2 class="section-title" id="notes-title">${esc(words.plain(`pages.${id}.notesHeading`))}</h2>` +
    notes.map((note) => topicSection(build, words, `pages.${id}.notes.${note.id}`, note)).join("") + "</section>";
}

/** A page of topics: a list of them at the top, then each one, each at its own address (setup.html#uninstall). */
function topicsPage(build: Build, words: Words, id: string, def: PageDef): string {
  const { config } = build;
  const topics = def.topics ?? [];
  const list = topics.filter((topic) => topicText(words, `pages.${id}.topics.${topic.id}`)).map((topic) => `<li><a href="#${topic.id}">${esc(words.plain(`pages.${id}.topics.${topic.id}.title`))}</a></li>`).join("");
  const parent = def.parent ?? "index";
  const crumbs = `<p class="crumbs"><a href="index.html">${esc(words.plain("ui.allHelp"))}</a>${parent !== "index" ? ` <span aria-hidden="true">›</span> <a href="${parent}.html">${esc(words.plain(`pages.${parent}.title`))}</a>` : ""}</p>`;
  return crumbs + `<section class="hero"><h1>${esc(words.plain(`pages.${id}.title`))}</h1><p class="lead">${inline(words, words.raw(`pages.${id}.lead`) as string, config)}</p></section>` +
    `<nav class="topic-list" aria-label="${esc(words.plain("ui.onThisPage"))}"><ul>${list}</ul></nav>` +
    `<div class="topics">${topics.map((topic) => topicSection(build, words, `pages.${id}.topics.${topic.id}`, topic)).join("")}</div>` +
    `<h2 class="section-title">${esc(words.plain("ui.moreHeading"))}</h2>${deskCard(build, words)}`;
}

/** Every control of the TourBox preset, with its labels in this language (tourbox/presets/locales.json). */
function tourboxReference(build: Build, words: Words, id: string): string {
  const map = JSON.parse(read(join(ROOT, "tourbox", "presets", "map.json"))) as { presets: { master: Json } };
  const translated = (JSON.parse(read(join(ROOT, "tourbox", "presets", "locales.json"))) as Record<string, Record<string, string>>)[words.language] ?? {};
  const preset = map.presets.master as { bindings: Json[]; nativeBindings: Json[]; menuBindings: Json[]; tourMenu: { actions: string[] } };
  const named: Record<string, string> = { knob: "tbKnob", dial: "tbDial", scroll: "tbScroll", up: "tbUp", right: "tbRight", down: "tbDown", left: "tbLeft" };
  const control = (name: string) => (named[name] ? words.plain(`ui.${named[name]}`) : name.charAt(0).toUpperCase() + name.slice(1));
  const describe = (id: string, turning: boolean): string => {
    const parts = id.split("+");
    if (parts[1] === "press") return words.resolve(words.raw("ui.tbPressTurn") as string, { control: control(parts[0]!) });
    if (parts.length > 1) {
      const held = parts.slice(0, -1).map(control).join(" + ");
      return words.resolve(words.raw(turning ? "ui.tbHoldTurn" : "ui.tbHoldPress") as string, { held, control: control(parts.at(-1)!) });
    }
    return control(id);
  };
  // An action's label, or a native function's (native.tourMenu: the Tour menu itself).
  const label = (binding: Json) => (typeof binding.action === "string" && translated[binding.action])
    || (typeof binding.function === "string" && translated[`native.${binding.function}`]) || String(binding.label);
  const turns = new Map<string, { ccw?: string; cw?: string }>();
  for (const binding of preset.bindings.filter((b) => b.gesture === "ccw" || b.gesture === "cw")) {
    const entry = turns.get(String(binding.control)) ?? {};
    entry[binding.gesture as "ccw" | "cw"] = label(binding);
    turns.set(String(binding.control), entry);
  }
  const presses = [...preset.bindings, ...preset.nativeBindings].filter((b) => b.gesture === "press");
  const pressRows = (rows: Json[]) => rows.map((b) => `<tr><th scope="row">${esc(describe(String(b.control), false))}</th><td>${esc(label(b))}${b.mode === "release" ? ` <small>${esc(words.plain("ui.tbOnRelease"))}</small>` : ""}</td></tr>`).join("");
  const turnRows = [...turns].map(([name, pair]) => `<tr><th scope="row">${esc(describe(name, true))}</th><td>${esc(pair.ccw ?? "—")}</td><td>${esc(pair.cw ?? "—")}</td></tr>`).join("");
  const head = (cells: string[]) => `<thead><tr>${cells.map((cell) => `<th scope="col">${esc(words.plain(`ui.${cell}`))}</th>`).join("")}</tr></thead>`;
  const menuLabels = new Map([...preset.bindings, ...preset.menuBindings].map((b) => [String(b.action), label(b)]));
  const menu = preset.tourMenu.actions.map((action) => {
    const text = menuLabels.get(action);
    if (!text) throw new Error(`Tour menu action ${action} has no binding`);
    return `<li>${esc(text)}</li>`;
  }).join("");
  return `<p class="crumbs"><a href="index.html">${esc(words.plain("ui.allHelp"))}</a> <span aria-hidden="true">›</span> <a href="tourbox.html">${esc(words.plain("pages.tourbox.title"))}</a></p>` +
    `<section class="hero"><h1>${esc(words.plain(`pages.${id}.title`))}</h1><p class="lead">${inline(words, words.raw(`pages.${id}.lead`) as string, build.config)}</p></section>` +
    `<section class="extra"><h2 class="section-title">${esc(words.plain("ui.tbTurnHeading"))}</h2><div class="table-wrap"><table>${head(["tbControl", "tbFirstWay", "tbOtherWay"])}<tbody>${turnRows}</tbody></table></div>` +
    `<h2 class="section-title">${esc(words.plain("ui.tbPressHeading"))}</h2><div class="table-wrap"><table>${head(["tbControl", "tbResult"])}<tbody>${pressRows(presses.filter((b) => !String(b.control).includes("+")))}</tbody></table></div>` +
    `<h2 class="section-title">${esc(words.plain("ui.tbHeldHeading"))}</h2><div class="table-wrap"><table>${head(["tbControl", "tbResult"])}<tbody>${pressRows(presses.filter((b) => String(b.control).includes("+")))}</tbody></table></div>` +
    `<h2 class="section-title">${esc(words.plain("ui.tbMenuHeading"))}</h2><p class="note">${esc(words.plain("ui.tbMenuNote"))}</p><ol class="menu-list">${menu}</ol></section>`;
}

function renderPage(build: Build, words: Words, id: string): string {
  const def = build.config.pages[id]!;
  const title = id === "index" ? words.plain("pages.index.title") : words.plain(`pages.${id}.title`);
  const content = def.kind === "start" ? startPage(build, words)
    : def.kind === "devices" ? devicesPage(build, words, id, def)
    : def.kind === "tourbox-reference" ? tourboxReference(build, words, id)
    : def.kind === "topics" ? topicsPage(build, words, id, def)
    : stepsPage(build, words, id, def);
  return frame(build, words, id, title, content, `page-${id}`);
}

/**
 * Which help language a browser's language list asks for: the first one the help has (English counts), Chinese by
 * script or region, any Portuguese as Brazilian Portuguese; English when none. The redirect pages run this same text.
 */
export const PICK_LANGUAGE = 'function(wanted,have){for(var i=0;i<wanted.length;i++){var lower=String(wanted[i]).replace(/_/g,"-").toLowerCase();' +
  'var tags=lower.split("-");if(tags[0]==="zh"){var script="";for(var k=1;k<tags.length;k++){if(tags[k].length===4)script=tags[k]}' +
  'if(script)return script==="hant"?"zh-TW":"zh-CN";return /^(tw|hk|mo)$/.test(tags[1]||"")?"zh-TW":"zh-CN"}if(tags[0]==="pt")return "pt-BR";' +
  'for(var j=0;j<have.length;j++){if(have[j].toLowerCase()===tags[0])return have[j]}}return "en"}';
export const pickLanguage = new Function(`return ${PICK_LANGUAGE}`)() as (wanted: string[], have: string[]) => string;

/** Picks the person's language (or English) and opens that start page; plain links when scripts are off. */
function languageRedirect(config: HelpConfig, prefix: string, title: string): string {
  const links = config.languages.map((language) => `<li><a href="${prefix}${language}/index.html" hreflang="${language}" lang="${language}">${esc(config.languageNames[language]!)}</a></li>`).join("");
  return `<!doctype html>\n<!-- SPDX-License-Identifier: GPL-2.0-or-later -->\n<!-- Generated by scripts/help/build-help.ts from docs/help-src; edit the source, not this file. -->\n` +
    `<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="dark light">` +
    `<title>${esc(title)}</title><link rel="stylesheet" href="${prefix}assets/help.css"></head><body class="page-redirect"><main id="main"><section class="hero"><h1>${esc(title)}</h1></section>` +
    `<ul class="lang-list">${links}</ul></main><script>(function(){var pick=(${PICK_LANGUAGE})(navigator.languages||[navigator.language||"en"],${JSON.stringify(config.languages)});` +
    `location.replace(${JSON.stringify(prefix)}+pick+"/index.html"+location.hash)})()</script></body></html>\n`;
}

/** Every file of one build: path (with forward slashes) → contents. */
export function buildHelp(platform: Platform, version: string): Map<string, string> {
  const config = loadConfig();
  const english = loadLocale("en");
  const build: Build = { config, platform, version, english, files: new Map() };
  for (const language of config.languages) {
    const words = new Words(language, loadLocale(language), english);
    for (const id of pageIds(config, platform)) build.files.set(`help/${language}/${id}.html`, renderPage(build, words, id));
  }
  for (const asset of readdirSync(join(SOURCE, "templates")).filter((name) => name !== "page.html")) {
    build.files.set(`help/assets/${asset}`, read(join(SOURCE, "templates", asset)));
  }
  build.files.set("help/index.html", languageRedirect(config, "", "Fadester Help"));
  if (platform === "web") {
    build.files.set("index.html", languageRedirect(config, "help/", "Fadester Help"));
    // Google's ownership check for this address (the Chrome Web Store listing names it); it must stay at the root.
    const verification = "googledacb894b1ef146e0.html";
    if (existsSync(join(ROOT, verification))) build.files.set(verification, read(join(ROOT, verification)));
  } else {
    // Beside the app: what the Start menu's guide shortcut and the read-me point at.
    build.files.set("START-HERE.html", languageRedirect(config, "help/", "Fadester Help"));
  }
  return build.files;
}

// ---------------------------------------------------------------------------------------------------------------
// The check

/** Ordinary English, not OBS's on-screen words, though they share a word with a label. */
const NOT_OBS_LABELS = [/System Settings/gi, /\bFile Explorer\b/gi, /\bits settings\b/gi, /\bwith your transition\b/gi, /\bthe transition you set\b/gi, /\bopen the file\b(?!\s+(?:menu|tab|button|item))/gi];
/** Words around a label that show it is named as something on screen. */
const ACTION_BEFORE = /\b(?:click|clicks|clicked|turn on|turn off|switch on|switch off|open|opens|select|choose|tick|untick|press)\s+(?:the\s+|on\s+)?$/i;
const THING_AFTER = /^\s+(?:button|pane|menu|dock|tab|window|panel|box|list|checkbox|item|section)\b/i;

/**
 * OBS's on-screen words, named in an English text as plain words instead of their {{ui:obs…}} placeholder: the
 * translations then name them in their own words too, and drift from what OBS shows (the placeholder check above holds
 * every language to the placeholders English uses, so English is the one to keep right). Any case counts ("studio
 * mode"), but only where the words are the label: bold or quoted, after click / turn on / open…, before button / pane /
 * menu…, or in Title Case mid-sentence. A capital at the start of a sentence, and NOT_OBS_LABELS, are ordinary words.
 */
export function literalObsLabels(english: Json): string[] {
  const found: string[] = [];
  const ui = (english.ui ?? {}) as Record<string, string>;
  const labels = Object.entries(ui).filter(([key, value]) => key.startsWith("obs") && typeof value === "string" && value.length >= 4);
  const escape = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  for (const [path, text] of strings(english)) {
    if (path.startsWith("ui.")) continue;
    let bare = text.replace(/\{\{[^}]+\}\}/g, " ").replace(/\]\((?:ext|page):[^)]*\)/g, "]");
    for (const ordinary of NOT_OBS_LABELS) bare = bare.replace(ordinary, (words) => " ".repeat(words.length));
    for (const [key, label] of labels) {
      for (const match of bare.matchAll(new RegExp(`(?<![\\p{L}])${escape(label)}(?![\\p{L}])`, "giu"))) {
        const at = match.index!, words = match[0], before = bare.slice(0, at), after = bare.slice(at + words.length);
        const marked = (/\*\*$/.test(before) && /^\*\*/.test(after)) || (/["“«'‘]$/.test(before) && /^["”»'’]/.test(after));
        const sentenceStart = /(?:^|[.!?:]\s+|\*\*:\s+|^\s*\*\*)$/.test(before.replace(/\*\*$/, "")) || before.trim() === "";
        const titleCase = words === label && !sentenceStart;
        if (marked || ACTION_BEFORE.test(before) || THING_AFTER.test(after) || titleCase) {
          found.push(`en: ${path} names OBS's "${label}" as plain words ("${words}"): use {{ui:${key}}}`);
          break;
        }
      }
    }
  }
  return found;
}

/** Each {{ui:obs…}} word of the help, and OBS's own key for it in tests/fixtures/obs-labels.json (the apps' check reads it too). */
export const HELP_OBS_LABELS: Record<string, string> = {
  obsTools: "Basic.MainMenu.Tools",
  obsWebsocket: "OBSWebSocket.Settings.DialogTitle",
  obsEnableWs: "OBSWebSocket.Settings.ServerEnable",
  obsDocks: "Basic.MainMenu.Docks",
  obsStudioMode: "Basic.TogglePreviewProgramMode",
  obsTransition: "Transition",
  obsScenes: "Basic.Main.Scenes",
  obsSources: "Basic.Main.Sources",
  obsSettings: "Settings",
  obsHotkeys: "Basic.Settings.Hotkeys",
  obsFile: "Basic.MainMenu.File",
  obsPreview: "StudioMode.Preview",
  obsProgram: "StudioMode.Program",
  obsAudioMixer: "Mixer",
  obsFilters: "Filters",
  obsEffectFilters: "Basic.Filters.EffectFilters",
  obsBrowserSource: "BrowserSource",
  obsAddFiles: "Basic.PropertiesWindow.AddFiles",
  obsAddDir: "Basic.PropertiesWindow.AddDir",
  obsAddUrl: "Basic.PropertiesWindow.AddURL"
};

/** OBS's own words for its labels, by OBS key and language: the snapshot in tests/fixtures/obs-labels.json. */
export function obsLabelSnapshot(): Record<string, Record<string, string>> {
  return (JSON.parse(read(join(ROOT, "tests", "fixtures", "obs-labels.json"))) as { labels: Record<string, Record<string, string>> }).labels;
}

/** A language's ui.obs… words that are not OBS's own words for that label in that language. */
export function obsLabelDrift(language: string, ui: Record<string, unknown>, snapshot = obsLabelSnapshot()): string[] {
  const found: string[] = [];
  for (const [key, value] of Object.entries(ui)) {
    if (!key.startsWith("obs") || typeof value !== "string") continue;
    const obsKey = HELP_OBS_LABELS[key];
    if (!obsKey) { found.push(`${language}: ui.${key} has no OBS key in HELP_OBS_LABELS`); continue; }
    const words = snapshot[obsKey]?.[language];
    if (words === undefined) found.push(`${language}: tests/fixtures/obs-labels.json has no ${obsKey}`);
    else if (value !== words) found.push(`${language}: ui.${key} is "${value}", but OBS says "${words}" (${obsKey})`);
  }
  return found;
}

/**
 * Each {{ui:mf…}} and {{ui:desk…}} word of the help, and Midi Fadester's own key for it in tests/fixtures/mf-labels.json
 * (its data/locale/<lang>.ini). The on-air and Preview chips are the words before the scene name (%1); the dock's video
 * speed box is the words before its bracket.
 */
export const HELP_MF_LABELS: Record<string, string> = {
  mfChangeController: "Dialog.ChangeController",
  mfStrips: "Dialog.Tab.Strips",
  mfAdvanced: "Dialog.Advanced",
  mfGeneric: "Profile.Generic.Name",
  mfSetUp: "Strip.SetUp",
  mfCrossfader: "StripTitle.Crossfader",
  mfSwitchScenes: "Setup.Card.Tbar",
  mfNext: "Setup.Next",
  mfDone: "Setup.Done",
  mfLayout: "Dialog.Layout",
  mfWhichHardware: "Setup.WhichHardware",
  mfLearn: "Learn.Button",
  deskOnAir: "Desk.OnAirChip",
  deskPreview: "Desk.PreviewChip",
  deskFade: "Desk.SessionShort",
  deskBlackout: "Desk.RowBlackoutShort",
  deskEndBlackout: "Desk.BlackoutEndShort",
  deskTap: "Desk.VsTapShort",
  deskHoldBpm: "Desk.VsLockShort",
  deskSpeed: "Desk.VjsterTitle",
  deskShowSpeed: "Dialog.DeskVideo",
  deskStudioOff: "Msg.StudioModeOff",
  deskTurnOnStudio: "Strip.TurnOnStudioMode",
  // The OBS filters Midi Fadester adds (the obs-filters page): their names in OBS's filter list, and their settings.
  mfFadeFilter: "LayerOpacityFilterName",
  mfShaderFilter: "VisualSidechain.ShaderFilter",
  mfModulator: "VisualSidechain.AudioModulator",
  mfTapeDeck: "Tubester.Deck",
  mfEffect: "Shader.Preset",
  mfEffectMix: "Shader.EffectMix",
  mfAudioReactivity: "Shader.AudioReactivity",
  mfFilterToMove: "Modulator.TargetFilter",
  mfSettingToMove: "Modulator.TargetSetting",
  mfFollows: "Modulator.Signal",
  mfTape: "Tubester.Tape",
  mfTapeSpeed: "Tubester.Speed",
  mfPanic: "Hotkey.Panic"
};

/** Midi Fadester's own words, by .ini key and language: the snapshot in tests/fixtures/mf-labels.json. */
export function mfLabelSnapshot(): Record<string, Record<string, string>> {
  return (JSON.parse(read(join(ROOT, "tests", "fixtures", "mf-labels.json"))) as { labels: Record<string, Record<string, string>> }).labels;
}

/** The .ini string whose bracket the help leaves out: the dock's video speed box, named by the words before it. */
const MF_BRACKET_DROPPED = new Set(["Dialog.DeskVideo"]);

/**
 * The words Midi Fadester shows for an .ini string: no %1 placeholder. Everything else exactly as shown, brackets too
 * ("Generic MIDI (Custom)" is the whole name in its Layout list), except for Dialog.DeskVideo, named by the words
 * before its bracket (codexfix review round 1, finding 2).
 */
export const mfShownWords = (text: string, mfKey = ""): string => {
  const words = text.replace(/%\d/g, "").trim();
  return MF_BRACKET_DROPPED.has(mfKey) ? words.replace(/\s*[(（].*$/, "").trim() : words;
};

/** A language's ui.mf… and ui.desk… words that are not Midi Fadester's own words for that label (agy owner QA, 2). */
export function mfLabelDrift(language: string, ui: Record<string, unknown>, snapshot = mfLabelSnapshot()): string[] {
  const found: string[] = [];
  for (const [key, value] of Object.entries(ui)) {
    if (!/^(mf|desk)[A-Z]/.test(key) || typeof value !== "string") continue;
    const mfKey = HELP_MF_LABELS[key];
    if (!mfKey) { found.push(`${language}: ui.${key} has no Midi Fadester key in HELP_MF_LABELS`); continue; }
    const raw = snapshot[mfKey]?.[language];
    if (raw === undefined) found.push(`${language}: tests/fixtures/mf-labels.json has no ${mfKey}`);
    else if (value !== mfShownWords(raw, mfKey)) found.push(`${language}: ui.${key} is "${value}", but Midi Fadester says "${mfShownWords(raw, mfKey)}" (${mfKey})`);
  }
  return found;
}

/** Korean particle pairs: [after a final consonant, after a vowel]. 으로/로: 로 also after ㄹ. */
const KOREAN_PARTICLES: Array<[string, string]> = [["이라고", "라고"], ["으로", "로"], ["을", "를"], ["은", "는"], ["과", "와"], ["이", "가"]];

/**
 * A particle right after an app's words ({{…}}, bold or not) follows how those words end in Korean: 을 after a final
 * consonant (허용… → 허용…을), 를 after a vowel. Words that end in no Hangul (Fade, 1.5x) are left alone.
 */
export function koreanParticles(text: string, label: (kind: string, key: string) => string): string[] {
  const found: string[] = [];
  const all = KOREAN_PARTICLES.flat().sort((a, b) => b.length - a.length).join("|");
  // A gloss in brackets between the words and the particle, **페이드**(Fade)를, would not change it: it follows the words.
  for (const match of text.matchAll(new RegExp(`\\{\\{([a-z]+):([A-Za-z0-9_.-]+)\\}\\}(\\*\\*)?(?:\\s?\\([^)]*\\))?(${all})(?![가-힣])`, "g"))) {
    let words: string;
    try { words = label(match[1]!, match[2]!); } catch { continue; }
    const last = [...words].reverse().find((char) => /[가-힣A-Za-z0-9]/.test(char));
    if (!last || !/[가-힣]/.test(last)) continue;
    const final = (last.codePointAt(0)! - 0xac00) % 28;
    const particle = match[4]!;
    const pair = KOREAN_PARTICLES.find((p) => p.includes(particle))!;
    const wanted = pair[0] === "으로" ? (final !== 0 && final !== 8 ? "으로" : "로") : final !== 0 ? pair[0] : pair[1];
    if (particle !== wanted) found.push(`"${words}" takes ${wanted}, not ${particle} (${match[0]})`);
  }
  return found;
}

function placeholders(text: string): string {
  return [...text.matchAll(/\{\{[^}]+\}\}|\{[a-z]+\}|\]\((?:ext|page):[A-Za-z0-9-]+(?:#[a-z0-9-]+)?\)/g)].map((match) => match[0]).sort().join(" ");
}

function strings(value: unknown, path = ""): Array<[string, string]> {
  if (typeof value === "string") return [[path, value]];
  if (value && typeof value === "object") return Object.entries(value as Json).flatMap(([key, inner]) => strings(inner, path ? `${path}.${key}` : key));
  return [];
}

/** Every problem in the source and the three builds; empty when all is well. */
export function checkHelp(version = "0.0.0"): string[] {
  const problems: string[] = [];
  const config = loadConfig();
  const english = loadLocale("en");
  const englishStrings = new Map(strings(english));
  problems.push(...literalObsLabels(english));
  const snapshot = obsLabelSnapshot(), mfSnapshot = mfLabelSnapshot();
  const folder = readdirSync(join(SOURCE, "locales")).filter((name) => name.endsWith(".json")).map((name) => name.slice(0, -5)).sort();
  if (JSON.stringify(folder) !== JSON.stringify([...config.languages].sort())) problems.push(`locales/ must hold exactly ${config.languages.join(", ")}; it holds ${folder.join(", ")}`);
  if (config.languages.length !== 13) problems.push("the help must be in the suite's 13 languages");
  // Chrome's own words: one table, every language, English seen on screen; texts name only its keys, never ui.chrome*.
  const chrome = loadChromeStrings();
  if (JSON.stringify(Object.keys(chrome).sort()) !== JSON.stringify([...config.languages].sort())) problems.push(`chrome-strings.json must hold exactly ${config.languages.join(", ")}`);
  for (const [language, entry] of Object.entries(chrome)) {
    for (const key of CHROME_KEYS) if (typeof entry[key] !== "string" || !entry[key].trim()) problems.push(`chrome-strings.json: ${language} has no ${key}`);
    if (typeof entry.verified !== "boolean") problems.push(`chrome-strings.json: ${language} has no verified true or false`);
  }
  if (chrome.en?.verified !== true) problems.push("chrome-strings.json: English must be verified (seen in the hand test)");
  for (const [path, text] of englishStrings) {
    for (const match of text.matchAll(/\{\{chrome:([A-Za-z]+)\}\}/g)) if (!(CHROME_KEYS as readonly string[]).includes(match[1]!)) problems.push(`en: ${path} names Chrome's ${match[1]}, which chrome-strings.json does not have`);
    if (/\{\{ui:chrome/.test(text) || path.startsWith("ui.chrome")) problems.push(`en: ${path}: Chrome's words belong in chrome-strings.json ({{chrome:…}}), not ui`);
    if (path.endsWith(".textNoChrome") && /\{\{chrome:/.test(text)) problems.push(`en: ${path} is the version without Chrome's words, but quotes them`);
  }
  for (const language of config.languages) {
    if (!existsSync(join(SOURCE, "locales", `${language}.json`))) continue;
    const own = new Map(strings(loadLocale(language)));
    for (const [path, text] of englishStrings) {
      const translated = own.get(path);
      if (translated === undefined) { problems.push(`${language}: missing ${path}`); continue; }
      if (!translated.trim() && text.trim()) problems.push(`${language}: empty ${path}`);
      if (placeholders(translated) !== placeholders(text)) problems.push(`${language}: ${path} must keep ${placeholders(text) || "no placeholders"}`);
    }
    for (const path of own.keys()) if (!englishStrings.has(path)) problems.push(`${language}: ${path} is not in en.json`);
    // OBS's labels in OBS's own words (the snapshot the apps' texts are held to as well).
    problems.push(...obsLabelDrift(language, (loadLocale(language).ui ?? {}) as Record<string, unknown>, snapshot));
    // Midi Fadester's window and the Fadester Desk in Midi Fadester's own words (its .ini strings, snapshot in tests/fixtures).
    problems.push(...mfLabelDrift(language, (loadLocale(language).ui ?? {}) as Record<string, unknown>, mfSnapshot));
    // Product and menu names stay as they are; a language whose texts are mostly English was not translated.
    const same = [...own].filter(([path, text]) => text.length > 12 && text === englishStrings.get(path)).length;
    if (language !== "en" && same > englishStrings.size * 0.15) problems.push(`${language}: ${same} texts are the same as in English; is it translated?`);
    const take = TAKE_VERBS[pluginLanguage(language)];
    for (const [path, text] of own) if (take?.test(text)) problems.push(`${language}: ${path} names an action with "take" (owner rule): ${text}`);
    // Chinese and Japanese put no space after a full-width full stop, exclamation or question mark.
    if (/^(ja|zh-CN|zh-TW)$/.test(language)) {
      // Midi Fadester's own words (ui.mf…, ui.desk…) are held to its .ini strings instead (zh-TW "哪個硬體控制項？ ▾").
      for (const [path, text] of own) if (/[。！？] /.test(text) && !/^ui\.(mf|desk)[A-Z]/.test(path)) problems.push(`${language}: ${path} has a space after 。, ！ or ？`);
    }
    if (language === "ko") {
      const words = new Words(language, loadLocale(language), english);
      for (const [path, text] of own) for (const problem of koreanParticles(text, (kind, key) => words.label(kind, key))) problems.push(`ko: ${path}: ${problem}`);
    }
  }
  // Every address in "external" is linked from some text (the languages keep the same links, checked above).
  const linked = [...englishStrings.values()].join("\n");
  for (const name of Object.keys(config.external)) {
    if (!linked.includes(`](ext:${name})`)) problems.push(`pages.json: external ${name} is not linked from any text`);
  }
  const pictures = new Set<string>();
  // Every step, topic and note has a stable id: the address's #anchor (A7). Plain words, never step-N, once per page.
  for (const [pageId, page] of Object.entries(config.pages)) {
    if (page.kind === "topics" && !page.topics?.length) problems.push(`pages.json: ${pageId} is a topics page with no topics`);
    if (page.kind !== "topics" && page.topics) problems.push(`pages.json: ${pageId} has topics but is not a topics page`);
    if (page.kind !== "steps" && page.notes) problems.push(`pages.json: ${pageId} has notes but is not a steps page`);
    const ids = [...(page.steps ?? []), ...(page.topics ?? []), ...(page.notes ?? [])].map((item) => item.id);
    for (const id of ids) {
      if (!/^[a-z][a-z0-9-]*$/.test(id) || /^step-\d+$/.test(id) || /-title$/.test(id) || ["main", "notes-title"].includes(id)) problems.push(`pages.json: ${pageId}: "${id}" cannot be an address (#${id})`);
    }
    for (const id of new Set(ids)) if (ids.filter((other) => other === id).length > 1) problems.push(`pages.json: ${pageId} has "${id}" twice`);
  }
  for (const page of Object.values(config.pages)) {
    for (const step of [...(page.steps ?? []), ...(page.topics ?? []), ...(page.notes ?? [])]) {
      if (!step.picture) continue;
      for (const id of pictureIds(step.picture)) {
        if (id.startsWith("gen:")) continue;
        pictures.add(id);
        // Every step picture points at the one thing to click (desk-parts' callout is empty: it has numbers instead).
        const path = join(SOURCE, "pictures", `${id}.svg`);
        if (existsSync(path) && !read(path).includes("<callout ")) problems.push(`pictures/${id}.svg has no <callout/>`);
      }
    }
  }
  for (const def of [...config.tiles, ...config.also, config.desk]) pictures.add(def.icon);
  for (const id of pictures) if (!existsSync(join(SOURCE, "pictures", `${id}.svg`))) problems.push(`missing picture pictures/${id}.svg`);
  // An app's words in a picture change with the language: each such label has its box (data-fit), so it is measured.
  for (const folder of ["pictures", join("pictures", "parts")]) {
    for (const name of readdirSync(join(SOURCE, folder)).filter((file) => file.endsWith(".svg"))) {
      // A label made of <tspan>s cannot be measured, so an app's words are a plain <text> with data-fit.
      for (const label of read(join(SOURCE, folder, name)).matchAll(/<text\b([^>]*)>([\s\S]*?)<\/text>/g)) {
        if (!/\{\{[a-z]+:[^}]+\}\}/.test(label[2]!)) continue;
        const where = `${folder.replace(/\\/g, "/")}/${name}: ${label[0]}`;
        if (/</.test(label[2]!)) problems.push(`${where} has an app's words in a <tspan>: make it a plain <text> with data-fit`);
        else if (!/\sdata-fit="\d+"/.test(label[1]!)) problems.push(`${where} has no data-fit`);
      }
    }
  }
  for (const file of readdirSync(join(SOURCE, "pictures")).filter((name) => name.endsWith(".svg"))) {
    const id = file.slice(0, -4);
    if (!pictures.has(id)) problems.push(`pictures/${file} is not used by any page`);
  }
  const allowed = new Set([...Object.values(config.external)]);
  pictureProblems.clear();
  // Ordinary speech that the take check would flag: Turkish "geri al" is "undo" (a TourBox preset label).
  const takeAllowed: Record<string, string[]> = { tr: ["geri al"] };
  for (const platform of ["web", "windows", "mac"] as const) {
    let files: Map<string, string>;
    try {
      files = buildHelp(platform, version);
    } catch (error) {
      problems.push(`${platform}: ${(error as Error).message}`);
      continue;
    }
    const again = buildHelp(platform, version);
    for (const [path, text] of files) if (again.get(path) !== text) problems.push(`${platform}: ${path} differs between two builds`);
    for (const language of config.languages) {
      for (const id of pageIds(config, platform)) if (!files.has(`help/${language}/${id}.html`)) problems.push(`${platform}: no ${language}/${id}.html`);
    }
    for (const [path, text] of files) {
      if (!path.endsWith(".html")) continue;
      const ids = new Set<string>();
      for (const match of text.matchAll(/\sid="([^"]+)"/g)) {
        if (ids.has(match[1]!)) problems.push(`${platform}: ${path} has id ${match[1]} twice`);
        ids.add(match[1]!);
      }
      for (const match of text.matchAll(/\s(?:href|src)="([^"]+)"/g)) {
        const target = match[1]!.replace(/&amp;/g, "&");
        if (/^https?:/.test(target)) {
          if (!allowed.has(target)) problems.push(`${platform}: ${path} links to ${target}, which is not in pages.json "external"`);
          continue;
        }
        const [file, hash] = target.split("#");
        const resolved = file ? posix.normalize(posix.join(posix.dirname(path), file)) : path;
        if (!files.has(resolved)) problems.push(`${platform}: ${path} links to ${target}, which is not in the build`);
        else if (hash && !files.get(resolved)!.includes(`id="${hash}"`)) problems.push(`${platform}: ${path} links to #${hash}, which ${resolved} lacks`);
      }
      if (/\{\{|\{[a-z]+\}(?!["'])/.test(text.replace(/<script[\s\S]*?<\/script>/g, ""))) problems.push(`${platform}: ${path} has a placeholder left in it`);
      // What a person reads, with the apps' words filled in (the TourBox list's labels too), never names "take".
      const language = /^help\/([^/]+)\//.exec(path)?.[1];
      const take = language ? TAKE_VERBS[pluginLanguage(language)] : undefined;
      if (take) {
        let readable = text.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/g, " ").replace(/<[^>]+>/g, " ");
        for (const phrase of takeAllowed[language!] ?? []) readable = readable.split(phrase).join(" ");
        if (take.test(unescape(readable))) problems.push(`${platform}: ${path} names an action with "take": ${take.exec(unescape(readable))?.[0]}`);
      }
    }
    if (platform === "mac") {
      // Nothing Windows-only on the Mac, in any language: these names are the same in all 13; the English ones in English.
      for (const [path, text] of files) {
        if (!/^help\/[^/]+\/[^/]+\.html$/.test(path)) continue;
        const words = ["Xbox", "XInput", "Microsoft Store", "Fadester Suite Setup", ".exe", "Ctrl+V", "PowerShell"];
        if (path.startsWith("help/en/")) words.push("Start menu", "beside the clock", "notification area", "right-click");
        for (const word of words) if (text.includes(word)) problems.push(`mac: ${path} says "${word}", which is Windows only`);
      }
    }
  }
  problems.push(...pictureProblems);
  return problems;
}

// ---------------------------------------------------------------------------------------------------------------
// Command line

export function writeHelp(out: string, platform: Platform, version: string): number {
  const files = buildHelp(platform, version);
  rmSync(join(out, "help"), { recursive: true, force: true });
  for (const [path, text] of files) {
    const target = join(out, ...path.split("/"));
    mkdirSync(dirname(target), { recursive: true });
    writeFileSync(target, text);
  }
  return files.size;
}

function main(argv: string[]): void {
  const value = (flag: string): string | undefined => {
    const at = argv.indexOf(flag);
    return at >= 0 ? argv[at + 1] : undefined;
  };
  const version = value("--version") ?? (JSON.parse(read(join(ROOT, "package.json"))) as { version: string }).version;
  if (!/^[0-9A-Za-z.-]+$/.test(version)) throw new Error("Invalid --version");
  if (argv.includes("--check")) {
    const problems = checkHelp(version);
    // Said, not hidden: words whose contrast could not be measured (each picture once, in English).
    const untested = [...contrastUntested].filter((line) => line.startsWith("en: "));
    if (untested.length) console.log(`Contrast not tested for ${untested.length} word(s) in English (the same in every language):\n` + untested.map((line) => `  - ${line}`).join("\n"));
    // Said, not failed: Chrome's words the owner still has to collect (hand step T5); those texts are left out until then.
    const supply = chromeToSupply();
    if (supply.length) console.log(`Chrome's own words to supply (hand step T5; texts that quote them are left out meanwhile):\n` + supply.map((line) => `  - ${line}`).join("\n"));
    if (problems.length) {
      console.error(`The help has ${problems.length} problem(s):\n` + problems.map((problem) => `  - ${problem}`).join("\n"));
      process.exit(1);
    }
    console.log("The help is complete: 13 languages, every page, link and picture.");
    return;
  }
  const site = value("--site");
  const offline = value("--offline");
  if (!site && !offline) throw new Error("Pass --site <dir>, --offline <dir> --platform windows|mac, or --check.");
  if (site) console.log(`Wrote ${writeHelp(resolve(site), "web", version)} files to ${site}`);
  if (offline) {
    const platform = value("--platform");
    if (platform !== "windows" && platform !== "mac") throw new Error("--offline needs --platform windows or mac");
    console.log(`Wrote ${writeHelp(resolve(offline), platform, version)} files to ${offline}`);
  }
}

if (process.argv[1] && resolve(process.argv[1]) === resolve(import.meta.filename)) main(process.argv.slice(2));
