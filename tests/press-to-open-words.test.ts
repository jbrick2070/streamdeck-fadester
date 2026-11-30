// SPDX-License-Identifier: GPL-2.0-or-later
/**
 * The words of "Press a key to open OBS" (press-to-open-obs design v2, sections 8 and 9), in all 13 languages: each one
 * drawn whole (never cut with "…") by every real renderer that draws OBS's status, the settings pages' sentences that
 * name the switch quoting its label and the OBS connection heading exactly, and the switch saved through the global
 * settings store. tests/deck-fit.test.ts holds the same words to their boxes' squeeze limit.
 */
import { afterEach, describe, expect, it } from "vitest";
import {
  boxText, renderDirectDialSvg, renderDirectKeySvg, renderFilterDialSvg, renderTapeDeckDialSvg, renderTapeDeckKeySvg,
  renderVisualMeterDialSvg, renderVisualMeterKeySvg, renderVisualMeterNeoSvg, renderVisualPanicKeySvg
} from "../src/gfx/direct-obs-renderer.js";
import { renderAutoFadeKeySvg, renderDialCellSvg } from "../packages/streamdeck-fadester-shared/src/svg-renderer.js";
import { textWidth } from "../packages/streamdeck-fadester-shared/src/text-fit.js";
import { buildNeoInfobarFeedback } from "../src/actions/obs-neo-infobar.js";
import { setLanguage, t, translate, type StringKey } from "../src/i18n/strings.js";
import { GlobalSettingsStore, connectionSaver, type GlobalSettingsPort } from "../src/settings/global-store.js";
import { PressToOpenSettingController } from "../src/settings/press-to-open-setting.js";
import { pressToOpenObsSetting, type FadesterGlobalSettings } from "../src/types/settings.js";
import { deckTable, presentLanguages, readLanguageFile, REQUIRED_LANGUAGES } from "./helpers/languages.js";

const PRESS_WORDS = ["ptoPressToOpen", "ptoStarting", "ptoNotFound", "ptoOpenFailed"] as const satisfies readonly StringKey[];
const INFO_WORDS = ["ptoNotRunning", "ptoStarting", "ptoNotFound", "ptoOpenFailed"] as const satisfies readonly StringKey[];

/** The text a renderer drew: every <text> content joined, entities read, all white space dropped (lines may wrap). */
function drawn(svg: string): string {
  const texts = [...svg.replace(/<title>[\s\S]*?<\/title>/g, "").matchAll(/<text\b[^>]*>([\s\S]*?)<\/text>/g)].map((match) => match[1].replace(/<[^>]+>/g, ""));
  return texts.join("").replace(/&apos;/g, "'").replace(/&quot;/g, "\"").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&").replace(/\s+/g, "");
}

const whole = (word: string): string => word.replace(/\s+/g, "");

/** Every renderer that draws OBS's short status on a pressable control, with `reason` as that status. */
function pressRenderers(reason: string, large: string): Array<[string, string, string]> {
  return ([
    ["direct key (title area)", renderDirectKeySvg({ connected: false, reason, title: "Scene 1", configured: true })],
    ["direct dial", renderDirectDialSvg({ connected: false, reason, label: "Mic", value: 0.5, configured: true, target: "input_volume" })],
    ["scene mixer", renderDirectDialSvg({ connected: false, reason, label: "", value: 0, configured: true, target: "tbar", studioMode: true })],
    ["filter dial", renderFilterDialSvg({ connected: false, reason, configured: true, title: "Effect mix", filterName: "Aura", value: "—", position: 0, enabled: true, hint: "" })],
    ["Panic key", renderVisualPanicKeySvg({ operation: "panic", connected: false, reason, latched: false })],
    ["Restore key", renderVisualPanicKeySvg({ operation: "restore", connected: false, reason, latched: false })],
    ["meter key", renderVisualMeterKeySvg({ state: "disconnected", reason, bpm: 0, bpmLocked: false, beatIndex: 0, subBass: 0, bass: 0, mid: 0, high: 0 })],
    ["meter dial", renderVisualMeterDialSvg({ state: "disconnected", reason: large, bpm: 0, bpmLocked: false, beatIndex: 0, subBass: 0, bass: 0, mid: 0, high: 0 })],
    ["Tape Deck key", renderTapeDeckKeySvg({ state: "disconnected", reason, speedPercent: 100, speedLabel: "100%", transport: "paused" })],
    ["Tape Deck dial", renderTapeDeckDialSvg({ state: "disconnected", reason: large, speedPercent: 100, speedLabel: "100%", transport: "paused" })],
    // The Source & Layer dial draws its status row with boxText(reason, 13, 176) (obs-layer-control.ts).
    ["Source & layer dial status row", `<svg><text>${boxText(reason, 13, 176).text}</text></svg>`],
    ["Midi Fadester fader", renderDialCellSvg({ status: { kind: "obs_unreachable" }, slotId: "crossfader", statusReason: reason, t: translate })],
    ["Midi Fadester auto-fade", renderAutoFadeKeySvg({ status: { kind: "obs_unreachable" }, slotId: "fader_1", to: 1, durationMs: 1000, statusReason: reason, t: translate })]
  ] as Array<[string, string]>).map(([where, svg]): [string, string, string] =>
    [where, svg, where === "meter dial" || where === "Tape Deck dial" ? large : reason]);
}

afterEach(() => setLanguage("en", null));

describe("drawn whole on every renderer, in every language", () => {
  it("all thirteen languages are present", () => {
    expect([...presentLanguages()].sort()).toEqual([...REQUIRED_LANGUAGES].sort());
  });

  it.each(REQUIRED_LANGUAGES)("%s", (language) => {
    setLanguage(language, language === "en" ? null : deckTable(language));
    const cut: string[] = [];
    for (const key of PRESS_WORDS) {
      const word = t(key);
      // The meter and Tape Deck dials' 18 px line draws "Couldn't open OBS" in its short form (press-to-open.ts).
      const large = key === "ptoOpenFailed" ? t("ptoOpenFailedShort") : word;
      for (const [where, svg, shown] of pressRenderers(word, large)) {
        if (!drawn(svg).includes(whole(shown))) cut.push(`${where}: ${key} "${shown}"`);
      }
    }
    for (const key of INFO_WORDS) {
      const word = t(key);
      const neo = renderVisualMeterNeoSvg({ state: "disconnected", reason: word, bpm: 0, bpmLocked: false, beatIndex: 0, subBass: 0, bass: 0, mid: 0, high: 0 });
      if (!drawn(neo).includes(whole(word))) cut.push(`meter Neo Info Bar: ${key} "${word}"`);
      // The Scene Info Bar's status line is drawn by Stream Deck itself from its layout (layouts/obs-neo-infobar.json).
      const status = buildNeoInfobarFeedback(false, { currentProgramScene: "", currentPreviewScene: "", studioMode: false } as never, undefined, word).status;
      if (status !== word || textWidth(word, 10) > 220) cut.push(`Scene Info Bar: ${key} "${word}"`);
    }
    expect(cut).toEqual([]);
  });

  it("the words differ from today's 'Start OBS' and from each other, in every language", () => {
    for (const language of REQUIRED_LANGUAGES) {
      const table = deckTable(language) as Record<string, string>;
      const words = [...new Set([...PRESS_WORDS, ...INFO_WORDS])].map((key) => table[key]);
      expect(new Set(words).size, language).toBe(words.length);
      for (const word of words) {
        expect(word, language).not.toBe(table.statusObsNotRunningShort);
        expect(word.trim(), language).not.toBe("");
      }
    }
  });
});

describe("the settings pages' sentences and the switch", () => {
  it.each(REQUIRED_LANGUAGES)("%s: the not-found and couldn't-open sentences quote the switch's label and the OBS connection heading exactly", (language) => {
    const file = readLanguageFile(language);
    const table = file.Localization as Record<string, unknown>;
    const pi = table.pi as Record<string, string>;
    for (const key of ["ptoSentenceNotFound", "ptoSentenceOpenFailed"]) {
      expect(table[key], `${language}.${key}`).toContain(pi.openObsLabel);
      expect(table[key], `${language}.${key}`).toContain(pi.connHeading);
      // And the footer line it sits in on a Fadester for OBS key's page (round 1), by the product's own name.
      expect(table[key], `${language}.${key}`).toContain("Fadester for OBS");
    }
    expect(table.ptoSentenceNotFound, language).toContain("obsproject.com");
    // The not-answering sentence names OBS's own menu path, as the WebSocket-off sentence does.
    const websocketOff = String(table.statusWebsocketOff);
    expect(String(table.ptoSentenceNotAnswering).endsWith(websocketOff.slice(-25)), language).toBe(true);
    for (const key of ["openObsLabel", "openObsNote", "openObsRemote", "openObsUnsupported"]) expect(pi[key]?.trim(), `${language}.pi.${key}`).toBeTruthy();
  });
});

class FakePort implements GlobalSettingsPort {
  public data: FadesterGlobalSettings;
  public readonly writes: FadesterGlobalSettings[] = [];
  public constructor(initial: FadesterGlobalSettings = {}, public answer = true) { this.data = { ...initial }; }
  public getGlobalSettings(): Promise<FadesterGlobalSettings> {
    return this.answer ? Promise.resolve({ ...this.data }) : new Promise(() => {});
  }
  public async setGlobalSettings(settings: FadesterGlobalSettings): Promise<void> {
    this.writes.push({ ...settings });
    this.data = { ...settings };
  }
}

describe("the switch is stored through the global settings store", () => {
  it("missing means on (an upgrade from 1.5.x); only false turns it off", () => {
    expect(pressToOpenObsSetting({})).toBe(true);
    expect(pressToOpenObsSetting(undefined)).toBe(true);
    expect(pressToOpenObsSetting({ pressToOpenObs: true })).toBe(true);
    expect(pressToOpenObsSetting({ pressToOpenObs: false })).toBe(false);
  });

  it("the store says when the stored object is known: not before the start-up read answered", async () => {
    const late = new GlobalSettingsStore(new FakePort({ pressToOpenObs: false }, false), 10);
    expect(late.isKnown()).toBe(false);
    await late.start();
    expect(late.isKnown()).toBe(false);
    late.replace({ pressToOpenObs: false });
    expect(late.isKnown()).toBe(true);
    const store = new GlobalSettingsStore(new FakePort({ pressToOpenObs: false }));
    await store.start();
    expect(store.isKnown()).toBe(true);
    expect(pressToOpenObsSetting(store.snapshot())).toBe(false);
  });

  it("a page's switch is saved with the language and the connection kept; the coordinator is told and the pages refilled", async () => {
    const port = new FakePort({ host: "127.0.0.1", port: 4455, password: "secret", language: "de" });
    const store = new GlobalSettingsStore(port);
    await store.start();
    let changed = 0;
    let broadcasts = 0;
    const controller = new PressToOpenSettingController({ store, changed: () => { changed++; }, broadcast: () => { broadcasts++; } });
    expect(await controller.handleMessage({ event: "setLanguageChoice", choice: "nl" })).toBe(false);
    expect(await controller.handleMessage({ event: "setPressToOpenObs", enabled: false })).toBe(true);
    expect(port.data).toEqual({ host: "127.0.0.1", port: 4455, password: "secret", language: "de", pressToOpenObs: false });
    expect(changed).toBe(1);
    expect(broadcasts).toBe(1);
    // A connection save afterwards keeps the switch.
    await connectionSaver(store, [])({ host: "localhost", port: 4456 });
    expect(port.data.pressToOpenObs).toBe(false);
    expect(port.data.host).toBe("localhost");
    // Anything but true or false changes nothing; the page is told what holds.
    expect(await controller.handleMessage({ event: "setPressToOpenObs", enabled: "no" })).toBe(true);
    expect(port.data.pressToOpenObs).toBe(false);
    expect(broadcasts).toBe(2);
    expect(changed).toBe(1);
  });

  it("a refused write is held for the next one, and the switch still applies now", async () => {
    const port = new FakePort({ language: "fr" });
    const store = new GlobalSettingsStore(port);
    await store.start();
    port.setGlobalSettings = async () => { throw new Error("refused"); };
    const logs: string[] = [];
    const controller = new PressToOpenSettingController({ store, changed: () => {}, broadcast: () => {}, log: (line) => logs.push(line) });
    await controller.handleMessage({ event: "setPressToOpenObs", enabled: false });
    expect(pressToOpenObsSetting(store.snapshot())).toBe(false);
    expect(logs).toContain("press-to-open setting not saved");
  });
});
