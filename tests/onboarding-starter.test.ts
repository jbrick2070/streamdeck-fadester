// SPDX-License-Identifier: GPL-2.0-or-later
// Onboarding step 1: each deck's Fadester Starter installs with the plugin, every layout explains itself in the
// settings page's list, and an unbound filter dial keeps its own name (onboarding design v2, decision 1).
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  PluginManifest, Preset, STARTER_DEVICE_TYPES, buildProfile, checkStarters, layoutGuideModule, presetChoices, zip
} from "../scripts/profile-checks.js";
import { READY_LAYOUTS, isStarterLayout, profilePathForSlug, readyLayoutName } from "../src/types/layouts.js";
import { LAYOUT_GUIDE } from "../src/types/layout-guide.generated.js";
import { LAYOUT_KIND_COLORS, renderLayoutPictureSvg } from "../src/gfx/layout-picture.js";
import { inspectorLayouts } from "../src/pi/direct-obs-bridge.js";
import { renderFilterDialSvg } from "../src/gfx/direct-obs-renderer.js";
import { starterForDevice } from "../src/opendeck/starter.js";
import { TAKE_VERBS } from "./helpers/take-verbs.js";
import { setLanguage } from "../src/i18n/strings.js";
import { PLUGIN_DIR, REQUIRED_LANGUAGES, deckTable, readLanguageFile } from "./helpers/languages.js";

const ROOT = process.cwd();
const presets = JSON.parse(readFileSync(join(ROOT, "profiles", "layouts.json"), "utf8")) as Preset[];
const manifest = JSON.parse(readFileSync(join(PLUGIN_DIR, "manifest.json"), "utf8")) as PluginManifest;
/** The settings page's own table of lines, read from its source: purpose → text key. */
const PAGE_LINES: Record<string, string> = Object.fromEntries([...readFileSync(join(PLUGIN_DIR, "ui", "direct-pi.js"), "utf8")
  .matchAll(/^\s+(\w+): "(layoutLine\w+)",?$/gm)].map((match) => [match[1]!, match[2]!]));
const ENGLISH_PI = readLanguageFile("en").Localization.pi as Record<string, string>;
const STARTERS = [
  { slug: "plus-scene-regular", deviceType: 7, name: "Fadester Starter +" },
  { slug: "buttons-scene-regular", deviceType: 0, name: "Fadester Starter 15 Keys" },
  { slug: "mini-source-desk", deviceType: 1, name: "Fadester Starter Mini" }
] as const;

describe("the Fadester Starters", () => {
  it("are exactly one per deck, named Fadester Starter, in the source, the picker, the catalog and OpenDeck", () => {
    expect(presets.filter((preset) => preset.starter).map((preset) => [preset.slug, preset.deviceType, preset.name]))
      .toEqual(expect.arrayContaining(STARTERS.map((starter) => [starter.slug, starter.deviceType, starter.name])));
    expect(presets.filter((preset) => preset.starter)).toHaveLength(3);
    expect(READY_LAYOUTS.filter(isStarterLayout).map((layout) => [layout.slug, layout.title, readyLayoutName(layout)]).sort())
      .toEqual(STARTERS.map((starter) => [starter.slug, starter.name, starter.name]).sort());
    const catalog = JSON.parse(readFileSync(join(ROOT, "profiles", "catalog.json"), "utf8")) as Array<{ slug: string; name: string; starter?: boolean }>;
    expect(catalog.filter((entry) => entry.starter).map((entry) => [entry.slug, entry.name]).sort())
      .toEqual(STARTERS.map((starter) => [starter.slug, starter.name]).sort());
    const openDeck = JSON.parse(readFileSync(join(PLUGIN_DIR, "opendeck", "starters.json"), "utf8")) as Preset[];
    // OpenDeck finds each deck's starter by its flag, not by a list of names kept elsewhere.
    for (const starter of STARTERS) expect(starterForDevice(openDeck, starter.deviceType)?.slug).toBe(starter.slug);
    expect(starterForDevice(openDeck, 13)).toBeUndefined();
    expect(openDeck.map((preset) => preset.name)).toEqual(STARTERS.map((starter) => starter.name));
    // The product name stays as it is in every language: no table words it.
    for (const language of REQUIRED_LANGUAGES) {
      expect(JSON.stringify(readLanguageFile(language).Localization), language).not.toContain("Fadester Starter");
    }
  });

  it("carry the new name inside each shipped profile, while the profile's identity and manifest path stay as shipped", () => {
    for (const starter of STARTERS) {
      const preset = presets.find((entry) => entry.slug === starter.slug)!;
      const built = buildProfile(preset, manifest);
      expect(built.path).toBe(profilePathForSlug(starter.slug));
      expect(JSON.parse(built.files[0]!.content)).toMatchObject({ Name: starter.name });
      // The shipped file is this build, byte for byte (npm run build:profiles is current).
      expect(readFileSync(join(PLUGIN_DIR, `${built.path}.streamDeckProfile`)).equals(zip(built.files))).toBe(true);
      expect(built.manifestEntry).toEqual({
        Name: built.path, DeviceType: starter.deviceType, Readonly: false, AutoInstall: true, DontAutoSwitchWhenInstalled: true
      });
    }
    // Every other layout installs only when opened.
    for (const preset of presets.filter((entry) => !entry.starter)) expect(buildProfile(preset, manifest).manifestEntry.AutoInstall).toBe(false);
  });

  it("must each play at once: the build refuses a second starter, a missing one, Studio Mode or a control left to choose", () => {
    expect(() => checkStarters(presets)).not.toThrow();
    const with_ = (slug: string, change: Partial<Preset>): Preset[] =>
      presets.map((preset) => preset.slug === slug ? { ...preset, ...change } : preset);
    expect(() => checkStarters(with_("plus-source-desk", { starter: true, name: "Fadester Starter Two" }))).toThrow(/exactly one/);
    expect(() => checkStarters(with_("mini-source-desk", { starter: false }))).toThrow(/Device type 1/);
    expect(() => checkStarters(with_("plus-scene-regular", { obsMode: "studio" }))).toThrow(/Studio Mode/);
    expect(() => checkStarters(with_("plus-scene-regular", { name: "Scene Desk +" }))).toThrow(/Fadester Starter/);
    const transport = presets.find((preset) => preset.slug === "plus-playlister-transport")!;
    expect(presetChoices(transport)).toEqual(["playlister"]);
    expect(() => checkStarters([...with_("plus-scene-regular", { starter: false }), { ...transport, starter: true, name: "Fadester Starter X" }]))
      .toThrow(/without choosing/);
    expect(STARTER_DEVICE_TYPES).toEqual([7, 0, 1]);
  });
});

describe("the layout list teaches", () => {
  it("draws from a layout guide generated from layouts.json and kept current", () => {
    expect(readFileSync(join(ROOT, "src", "types", "layout-guide.generated.ts"), "utf8").replace(/\r\n/g, "\n")).toBe(layoutGuideModule(presets));
    expect(Object.keys(LAYOUT_GUIDE).sort()).toEqual(READY_LAYOUTS.map((layout) => layout.slug).sort());
    expect(LAYOUT_GUIDE["plus-vj-rig"]).toMatchObject({ pages: 4, chooseAfter: ["playlister", "filter"] });
    expect(LAYOUT_GUIDE["plus-playlister-transport"]).toMatchObject({ pages: 1, chooseAfter: ["playlister"] });
    for (const starter of STARTERS) expect(LAYOUT_GUIDE[starter.slug]).toMatchObject({ pages: 1, chooseAfter: [] });
  });

  it("pictures each layout's real keys and dials: used ones coloured by job, ones to choose dashed, free ones dim", () => {
    const plus = renderLayoutPictureSvg(LAYOUT_GUIDE["plus-scene-regular"]!);
    expect(plus.match(/<rect /g)).toHaveLength(1 + 8);
    expect(plus.match(/<circle /g)).toHaveLength(4);
    expect(plus.match(/data-kind="scene"/g)).toHaveLength(6);
    expect(plus).toContain(`fill="${LAYOUT_KIND_COLORS.scene}"`);
    expect(plus).toContain(`fill="${LAYOUT_KIND_COLORS.fader}"`);
    expect(plus).not.toContain("stroke-dasharray");
    const keys = renderLayoutPictureSvg(LAYOUT_GUIDE["buttons-scene-regular"]!);
    expect(keys.match(/<rect /g)).toHaveLength(1 + 15);
    expect(keys).not.toContain("<circle");
    const rig = renderLayoutPictureSvg(LAYOUT_GUIDE["plus-vj-rig"]!);
    expect(rig).toContain("stroke-dasharray");
    // The Studio Scene Desk's T-bar dial is drawn as a scene control.
    expect(LAYOUT_GUIDE["plus-scene-desk"]!.cells.filter((cell) => cell[0] === "E" && cell[3] === "scene")).toHaveLength(1);
  });

  it("sends each deck's layouts with the Fadester Starter first, a line to say what each is for, and its picture", () => {
    setLanguage("en", null);
    for (const starter of STARTERS) {
      const layouts = inspectorLayouts(starter.deviceType);
      expect(layouts[0]).toMatchObject({ slug: starter.slug, name: starter.name, starter: true, chooseAfter: [], pages: 1 });
      expect(layouts.slice(1).every((layout) => !layout.starter)).toBe(true);
      for (const layout of layouts) {
        expect(layout.picture).toMatch(/^data:image\/svg\+xml;utf8,%3Csvg/);
        // Every purpose has its line in the settings page's table, and that line is in the language files.
        expect(PAGE_LINES[layout.purpose], `${layout.slug}: ${layout.purpose}`).toMatch(/^layoutLine/);
        expect(ENGLISH_PI[PAGE_LINES[layout.purpose]!], layout.slug).toBeTruthy();
        expect(layout.dials).toBe(LAYOUT_GUIDE[layout.slug]!.dials);
      }
    }
    const plus = inspectorLayouts(7);
    expect(plus.find((layout) => layout.slug === "plus-vj-rig")).toMatchObject({ obsMode: "studio", pages: 4, chooseAfter: ["playlister", "filter"] });
    expect(plus.find((layout) => layout.slug === "plus-scene-desk")).toMatchObject({ name: "[Studio Mode] Scene Desk +" });
    // A starter's name is the same in every language; the other names keep the translated mode in front.
    setLanguage("de", deckTable("de"));
    expect(inspectorLayouts(7)[0]!.name).toBe("Fadester Starter +");
    expect(inspectorLayouts(7).find((layout) => layout.slug === "plus-scene-desk")!.name).toBe("[Studio-Modus] Scene Desk +");
    setLanguage("en", null);
    expect(inspectorLayouts(13)).toEqual([]);
    expect(inspectorLayouts(undefined)).toEqual([]);
  });

  it("has every new line, badge and note in all thirteen languages, and none says take", () => {
    const keys = ["layoutsHowTo", "layoutStartHere", "layoutMoreHeading", "layoutNeedsStudio", "layoutChooseAfterPlaylister",
      "layoutChooseAfterFilters", "layoutChooseAfterBoth", "layoutLineScenesDials", "layoutLineScenes", "layoutLineSceneStudioTbar",
      "layoutLineSceneStudio", "layoutLineSources", "layoutLineSourcesHalf", "layoutLineCreative", "layoutLinePlaylister", "layoutLineVjRig",
      "layoutChooseAfterFiltersKeys", "layoutChooseAfterBothKeys"];
    const english = readLanguageFile("en").Localization.pi as Record<string, string>;
    for (const language of REQUIRED_LANGUAGES) {
      const pi = readLanguageFile(language).Localization.pi as Record<string, string>;
      for (const key of keys) {
        expect(pi[key], `${language}.${key}`).toBeTruthy();
        if (language !== "en") expect(pi[key], `${language}.${key} is still English`).not.toBe(english[key]);
      }
      expect(pi.layoutsHowTo, language).toContain("{button}");
      // The old picker's texts went with the picker.
      expect(pi.layoutChoose, language).toBeUndefined();
      expect(pi.layoutLabel, language).toBeUndefined();
    }
    // No language's verb for "take" in any of them.
    for (const language of REQUIRED_LANGUAGES) {
      const pi = readLanguageFile(language).Localization.pi as Record<string, string>;
      for (const key of keys) expect(pi[key], `${language}.${key}`).not.toMatch(TAKE_VERBS[language]!);
    }
  });
});

describe("an unbound filter dial (agy finding 7)", () => {
  const base = { connected: true, reason: "", configured: false, filterName: "", value: "—", position: 0, enabled: null, hint: "" };

  it("keeps its own title with Choose a filter underneath, as an unbound filter key does", () => {
    setLanguage("en", null);
    const mix = renderFilterDialSvg({ ...base, title: "Effect mix" });
    const reactivity = renderFilterDialSvg({ ...base, title: "Reactivity" });
    for (const [svg, title] of [[mix, "Effect mix"], [reactivity, "Reactivity"]] as const) {
      expect(svg).toContain(`>${title}<`);
      expect(svg).toContain(">Choose a filter<");
      expect(svg).not.toContain("Choose OBS control");
    }
    expect(mix).not.toBe(reactivity);
  });

  it("asks for an OBS control only when it has no name at all, and a bound dial is unchanged", () => {
    setLanguage("en", null);
    const nameless = renderFilterDialSvg({ ...base, title: "" });
    expect(nameless).toContain(">Choose OBS control<");
    expect(nameless).toContain(">Open its settings<");
    const bound = renderFilterDialSvg({ ...base, configured: true, title: "Effect mix", filterName: "Aura", value: "40%", position: 0.4, enabled: true, hint: "Press: drop" });
    expect(bound).toContain(">Effect mix · Aura<");
    expect(bound).not.toContain("Choose a filter");
  });

  it("words the line under it in the plugin's language", () => {
    setLanguage("de", deckTable("de"));
    const svg = renderFilterDialSvg({ ...base, title: "Effektmix" });
    expect(svg).toContain(">Effektmix<");
    expect(svg).toContain(`>${(readLanguageFile("de").Localization as Record<string, unknown>).filterChoose as string}<`);
    setLanguage("en", null);
  });
});
