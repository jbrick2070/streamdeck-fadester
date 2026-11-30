// SPDX-License-Identifier: GPL-2.0-or-later
/**
 * Press a key to open OBS, as each action wires it (press-to-open-obs design v2, sections 4 and 5): every Fadester for
 * OBS action asks the plugin's one coordinator first, so while OBS isn't running a press opens OBS and the control's
 * own handler never runs; an unbound control, the switch off and OBS on another computer keep today's behaviour. The
 * coordinator is configured with fakes (no real OBS is ever started) and reset after each test.
 */
import { EventEmitter } from "node:events";
import { afterEach, describe, expect, it, vi } from "vitest";
import { pressToOpenObs, type ObsLink } from "../src/obs/press-to-open.js";
import type { ObsStartResult, ObsTarget } from "../src/obs/obs-launcher.js";
import type { ObsProcessState } from "../src/obs/obs-process.js";
import type { ConnectionStatusInfo } from "../packages/streamdeck-fadester-shared/src/types.js";
import { ObsFadeKeyAction } from "../src/actions/obs-fade-key.js";
import { ObsSceneTransitionKeyAction } from "../src/actions/obs-scene-transition-key.js";
import { PlaylisterTransportKeyAction } from "../src/actions/playlister-transport-key.js";
import { VisualPanicKeyAction } from "../src/actions/visual-panic-key.js";
import { AutoFadeKeyAction } from "../src/actions/auto-fade-key.js";
import { ObsLayerControlAction } from "../src/actions/obs-layer-control.js";
import { ObsFilterControlAction } from "../src/actions/obs-filter-control.js";
import { VisualMeterAction } from "../src/actions/visual-meter.js";
import { TapeDeckAction } from "../src/actions/tape-deck-control.js";
import { ObsFaderDialAction } from "../src/actions/obs-fader-dial.js";
import { FaderDialAction } from "../src/actions/fader-dial.js";
import { buildNeoInfobarFeedback } from "../src/actions/obs-neo-infobar.js";
import { obsCellReason, obsStatusSentence, pressToOpenReason } from "../src/obs/press-to-open.js";
import { setLanguage, translate } from "../src/i18n/strings.js";
import { deckTable } from "./helpers/languages.js";

class FakeLink extends EventEmitter implements ObsLink {
  public status: ConnectionStatusInfo = { kind: "obs_unreachable", unreachableReason: "obs_not_running" };
  public host = "127.0.0.1";
  public getStatus(): ConnectionStatusInfo { return this.status; }
  public getSettings(): { host: string } { return { host: this.host }; }
  public isConnected(): boolean { return this.status.kind === "connected"; }
  public isIdentified(): boolean { return false; }
  public isRunning(): boolean { return true; }
  public nudgeReconnect(): boolean { return true; }
}

const TARGET: ObsTarget = { kind: "windows", exe: "C:\\obs\\bin\\64bit\\obs64.exe", cwd: "C:\\obs\\bin\\64bit" };

async function setup(options: { process?: ObsProcessState; on?: boolean } = {}) {
  const link = new FakeLink();
  const start = vi.fn(async (): Promise<ObsStartResult> => ({ kind: "started" }));
  const settings = { on: options.on ?? true };
  pressToOpenObs.configure({
    links: [link], platform: "win32",
    launcher: { locate: async () => TARGET, start },
    probe: async () => options.process ?? "absent",
    settingsKnown: () => true, switchOn: () => settings.on
  });
  await settle();
  return { link, start, settings };
}

async function settle(): Promise<void> {
  for (let i = 0; i < 10; i++) await Promise.resolve();
}

/** An action with one fake controller, built without Stream Deck (the coordinator is all that is under test). */
function actionWith<T extends object>(proto: T, fields: Record<string, unknown>, controller: Record<string, unknown>): T {
  return Object.assign(Object.create(proto), { ...fields, instances: new Map([["ctx", controller]]) }) as T;
}

const ev = (extra: Record<string, unknown> = {}) => ({ action: { id: "ctx" }, payload: { settings: {}, ticks: 1, pressed: false, tapPos: [100, 50], hold: false, ...extra } });

function keyController(bound = true) {
  return {
    handleKeyDown: vi.fn(async () => {}), handleKeyUp: vi.fn(async () => {}),
    press: vi.fn(async () => {}), keyDown: vi.fn(async () => {}),
    takesPartInOpenObs: vi.fn(() => bound)
  };
}

function dialController(bound = true) {
  return {
    handleRotate: vi.fn(async () => {}), handleDialDown: vi.fn(), handleDialUp: vi.fn(async () => {}), handleTouchTap: vi.fn(async () => {}),
    rotate: vi.fn(async () => {}), dialDown: vi.fn(async () => {}), dialUp: vi.fn(async () => {}), press: vi.fn(async () => {}),
    takesPartInOpenObs: vi.fn(() => bound)
  };
}

afterEach(() => {
  pressToOpenObs.reset();
  setLanguage("en", null);
});

type Handler = (event: unknown) => unknown;
const call = (target: object, name: string, event: unknown): unknown => (target as Record<string, Handler>)[name](event);

describe("keys: the press opens OBS and the key's own handler never runs", () => {
  const link = { current: new FakeLink() };
  const keyActions: Array<[string, () => object, string, string | null]> = [
    ["Audio fade", () => ObsFadeKeyAction.prototype, "handleKeyDown", "handleKeyUp"],
    ["Scene", () => ObsSceneTransitionKeyAction.prototype, "handleKeyDown", "handleKeyUp"],
    ["Playlister transport", () => PlaylisterTransportKeyAction.prototype, "handleKeyDown", null],
    ["Visual Panic", () => VisualPanicKeyAction.prototype, "handleKeyDown", "handleKeyUp"],
    ["Source & layer key", () => ObsLayerControlAction.prototype, "press", null],
    ["OBS filter key", () => ObsFilterControlAction.prototype, "keyDown", null],
    ["Visual Sidechain Meter key", () => VisualMeterAction.prototype, "press", null],
    ["Tape Deck key", () => TapeDeckAction.prototype, "press", null],
    ["Midi Fadester auto-fade", () => AutoFadeKeyAction.prototype, "handleKeyDown", "handleKeyUp"]
  ];
  const fieldsFor = (l: FakeLink) => ({ client: l, layers: { client: l }, filters: { client: l }, store: { getClient: () => l } });

  it.each(keyActions)("%s", async (_name, proto, down, up) => {
    const { link: l, start } = await setup();
    link.current = l;
    const controller = keyController();
    const action = actionWith(proto(), fieldsFor(l), controller);
    await call(action, "onKeyDown", ev());
    await call(action, "onKeyUp", ev());
    await settle();
    expect(start).toHaveBeenCalledOnce();
    expect((controller as Record<string, ReturnType<typeof vi.fn>>)[down]).not.toHaveBeenCalled();
    if (up) expect((controller as Record<string, ReturnType<typeof vi.fn>>)[up]).not.toHaveBeenCalled();
    // OBS answers: the next press is the key's own again.
    l.status = { kind: "connected" };
    l.emit("statusChanged");
    await call(action, "onKeyDown", ev());
    expect((controller as Record<string, ReturnType<typeof vi.fn>>)[down]).toHaveBeenCalledOnce();
  });

  it.each([["Audio fade", ObsFadeKeyAction.prototype], ["Scene", ObsSceneTransitionKeyAction.prototype], ["Playlister transport", PlaylisterTransportKeyAction.prototype]] as const)(
    "%s: an unbound key keeps today's press (it does not draw the press prompt)", async (_name, proto) => {
      const { link: l, start } = await setup();
      const controller = keyController(false);
      const action = actionWith(proto, { client: l }, controller);
      await call(action, "onKeyDown", ev());
      await settle();
      expect(start).not.toHaveBeenCalled();
      expect(controller.handleKeyDown).toHaveBeenCalledOnce();
    });

  it("the switch off keeps today's press, the reconnect nudge and alert of the key's own handler included", async () => {
    const { link: l, start } = await setup({ on: false });
    const controller = keyController();
    const action = actionWith(ObsFadeKeyAction.prototype, { client: l }, controller);
    await call(action, "onKeyDown", ev());
    await call(action, "onKeyUp", ev());
    await settle();
    expect(start).not.toHaveBeenCalled();
    expect(controller.handleKeyDown).toHaveBeenCalledOnce();
    expect(controller.handleKeyUp).toHaveBeenCalledOnce();
  });

  it("OBS on another computer keeps today's press", async () => {
    const { link: l, start } = await setup();
    l.host = "192.168.1.30";
    const controller = keyController();
    const action = actionWith(VisualPanicKeyAction.prototype, { client: l }, controller);
    await call(action, "onKeyDown", ev());
    await settle();
    expect(start).not.toHaveBeenCalled();
    expect(controller.handleKeyDown).toHaveBeenCalledOnce();
  });

  it("OBS running but not answering keeps today's press (no second OBS)", async () => {
    const { link: l, start } = await setup({ process: "present" });
    const controller = keyController();
    const action = actionWith(ObsSceneTransitionKeyAction.prototype, { client: l }, controller);
    await call(action, "onKeyDown", ev());
    await settle();
    expect(start).not.toHaveBeenCalled();
    expect(controller.handleKeyDown).toHaveBeenCalledOnce();
  });
});

describe("dials and the strip", () => {
  const dialActions: Array<[string, () => object, { down: string; up: string; rotate: string; tap: string | null }]> = [
    ["Volume & T-bar", () => ObsFaderDialAction.prototype, { down: "handleDialDown", up: "handleDialUp", rotate: "handleRotate", tap: null }],
    ["Source & layer dial", () => ObsLayerControlAction.prototype, { down: "dialDown", up: "dialUp", rotate: "rotate", tap: "press" }],
    ["OBS filter dial", () => ObsFilterControlAction.prototype, { down: "dialDown", up: "dialUp", rotate: "rotate", tap: null }],
    ["Visual Sidechain Meter dial", () => VisualMeterAction.prototype, { down: "press", up: "press", rotate: "rotate", tap: null }],
    ["Tape Deck dial", () => TapeDeckAction.prototype, { down: "press", up: "press", rotate: "rotate", tap: null }],
    ["Midi Fadester fader", () => FaderDialAction.prototype, { down: "handleDialDown", up: "handleDialUp", rotate: "handleRotate", tap: "handleTouchTap" }]
  ];
  const fieldsFor = (l: FakeLink) => ({ client: l, layers: { client: l }, filters: { client: l }, store: { getClient: () => l } });

  it.each(dialActions)("%s: a press opens OBS on release; a turn never does and raises no alert; a tap opens OBS", async (_name, proto, names) => {
    const { link: l, start } = await setup();
    const controller = dialController();
    const methods = controller as unknown as Record<string, ReturnType<typeof vi.fn>>;
    const action = actionWith(proto(), fieldsFor(l), controller);
    // A turn alone: used up, nothing opens, the control's turn (which would alert while offline) never runs.
    await call(action, "onDialRotate", ev());
    await settle();
    expect(start).not.toHaveBeenCalled();
    expect(methods[names.rotate]).not.toHaveBeenCalled();
    // A push-and-turn: used up whole, nothing opens.
    await call(action, "onDialDown", ev());
    await call(action, "onDialRotate", ev({ pressed: true }));
    await call(action, "onDialUp", ev());
    await settle();
    expect(start).not.toHaveBeenCalled();
    // A press: opens OBS on release; the control's own press and release never run.
    await call(action, "onDialDown", ev());
    await settle();
    expect(start).not.toHaveBeenCalled();
    await call(action, "onDialUp", ev());
    await settle();
    expect(start).toHaveBeenCalledOnce();
    expect(methods[names.down]).not.toHaveBeenCalled();
    expect(methods[names.up]).not.toHaveBeenCalled();
    // A tap while OBS starts: used up, nothing more starts.
    await call(action, "onTouchTap", ev());
    await settle();
    expect(start).toHaveBeenCalledOnce();
    if (names.tap) expect(methods[names.tap]).not.toHaveBeenCalled();
  });

  it.each(dialActions)("%s: with OBS there, the dial's own handlers run as before", async (_name, proto, names) => {
    const { link: l, start } = await setup();
    l.status = { kind: "connected" };
    l.emit("statusChanged");
    const controller = dialController();
    const methods = controller as unknown as Record<string, ReturnType<typeof vi.fn>>;
    const action = actionWith(proto(), fieldsFor(l), controller);
    await call(action, "onDialRotate", ev());
    await call(action, "onDialDown", ev());
    await call(action, "onDialUp", ev());
    await settle();
    expect(start).not.toHaveBeenCalled();
    expect(methods[names.rotate]).toHaveBeenCalledOnce();
    expect(methods[names.down]).toHaveBeenCalled();
  });

  it("a strip tap opens OBS on the dials that had no tap action", async () => {
    for (const proto of [ObsFaderDialAction.prototype, ObsFilterControlAction.prototype, VisualMeterAction.prototype, TapeDeckAction.prototype]) {
      pressToOpenObs.reset();
      const { link: l, start } = await setup();
      const action = actionWith(proto, fieldsFor(l), dialController());
      await call(action, "onTouchTap", ev());
      await settle();
      expect(start).toHaveBeenCalledOnce();
    }
  });

  it("the meter's Neo Info Bar has no press: it never opens OBS", async () => {
    const { link: l, start } = await setup();
    const controller = { ...dialController(), takesPartInOpenObs: vi.fn(() => false) };
    const action = actionWith(VisualMeterAction.prototype, { client: l }, controller);
    await call(action, "onKeyDown", ev());
    await call(action, "onTouchTap", ev());
    await settle();
    expect(start).not.toHaveBeenCalled();
  });
});

describe("what the controls and pages say", () => {
  it("keys say Press to open OBS, the Neo Info Bars say OBS isn't running, in the language in use", async () => {
    const { link: l } = await setup();
    setLanguage("de", deckTable("de"));
    const de = deckTable("de") as Record<string, string>;
    expect(obsCellReason(l.status, translate)).toBe(de.ptoPressToOpen);
    expect(pressToOpenReason(l.status, translate, "info")).toBe(de.ptoNotRunning);
    expect(obsStatusSentence(l.status, translate)).toBe(de.ptoSentencePress);
    const catalog = { currentProgramScene: "", currentPreviewScene: "", studioMode: false } as never;
    expect(buildNeoInfobarFeedback(false, catalog, undefined, pressToOpenReason(l.status, translate, "info")).status).toBe(de.ptoNotRunning);
    // Connected, the Info Bar reads as before.
    expect(buildNeoInfobarFeedback(true, catalog, undefined, "ignored").status).toBe(de.infobarConnected);
  });

  it("with the feature off, every word is today's ('Start OBS')", async () => {
    await setup({ on: false });
    const status: ConnectionStatusInfo = { kind: "obs_unreachable", unreachableReason: "obs_not_running" };
    expect(obsCellReason(status, translate)).toBe("Start OBS");
    expect(pressToOpenReason(status, translate)).toBe("");
    expect(obsStatusSentence(status, translate)).toBe("OBS does not answer. Start OBS.");
  });
});
