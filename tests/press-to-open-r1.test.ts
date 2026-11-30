// SPDX-License-Identifier: GPL-2.0-or-later
/**
 * Press a key to open OBS, review round 1 (press-to-open-obs design v2): host changes saved from a settings page, the
 * settings or OBS changing while OBS is being started, an OBS that appears by hand ending "not found", unrelated
 * settings leaving it alone, the slower refresh, the Source & Layer controls never hiding the prompt behind an old
 * error, real controllers' part in it, and macOS's not-found versus couldn't-open. Every OBS client, process listing
 * and launcher is a fake: no test starts or stops a real OBS.
 */
import { EventEmitter } from "node:events";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PressToOpenObs, pressToOpenObs, type ObsLink, type PressToOpenOptions } from "../src/obs/press-to-open.js";
import { createObsLauncher, isPlainExitFailure, type LauncherDeps, type ObsStartResult, type ObsTarget } from "../src/obs/obs-launcher.js";
import type { ObsProcessState } from "../src/obs/obs-process.js";
import type { ConnectionStatusInfo } from "../packages/streamdeck-fadester-shared/src/types.js";
import { ObsLayerInstanceController } from "../src/actions/obs-layer-control.js";
import { ObsFaderDialInstanceController } from "../src/actions/obs-fader-dial.js";
import { VisualPanicInstanceController, VisualPanicKeyAction } from "../src/actions/visual-panic-key.js";
import type { LayerController } from "../src/control/layer-controller.js";
import type { DirectObsClient } from "../src/obs/direct-obs-client.js";
import type { VisualSafety } from "../src/control/visual-safety.js";
import { ownText } from "../packages/streamdeck-fadester-shared/src/i18n.js";
import { redrawAllControls, setLanguage } from "../src/i18n/strings.js";

class FakeLink extends EventEmitter implements ObsLink {
  public status: ConnectionStatusInfo = { kind: "obs_unreachable", unreachableReason: "obs_not_running" };
  public host = "127.0.0.1";
  public nudges = 0;
  public getStatus(): ConnectionStatusInfo { return this.status; }
  public getSettings(): { host: string } { return { host: this.host }; }
  public isConnected(): boolean { return this.status.kind === "connected"; }
  public isIdentified(): boolean { return false; }
  public isRunning(): boolean { return true; }
  public nudgeReconnect(): boolean { this.nudges++; return true; }
  public setStatus(status: ConnectionStatusInfo): void {
    this.status = status;
    this.emit("statusChanged", status);
  }
}

const TARGET: ObsTarget = { kind: "windows", exe: "C:\\obs\\bin\\64bit\\obs64.exe", cwd: "C:\\obs\\bin\\64bit" };
const yes = (): boolean => true;
const key = (text: { key: string } | { verbatim: string } | null): string | null => text && "key" in text ? text.key : null;

async function settle(): Promise<void> {
  for (let i = 0; i < 10; i++) await Promise.resolve();
}

function rig(options: Partial<PressToOpenOptions> = {}) {
  const link = new FakeLink();
  const probe = vi.fn(async (): Promise<ObsProcessState> => "absent");
  const locate = vi.fn(async (): Promise<ObsTarget | null> => TARGET);
  const start = vi.fn(async (): Promise<ObsStartResult> => ({ kind: "started" }));
  const settings = { on: true, known: true, language: "en" };
  const pto = new PressToOpenObs();
  pto.configure({
    links: [link], platform: "win32", launcher: { locate, start }, probe,
    settingsKnown: () => settings.known, switchOn: () => settings.on, ...options
  });
  return { pto, link, probe, locate, start, settings };
}

beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  vi.useRealTimers();
  pressToOpenObs.reset();
  setLanguage("en", null);
});

describe("a host saved from a settings page (agy 1, Sonnet SHOULD)", () => {
  it("this computer → another computer, with the status unchanged: the prompt goes, the polling stops", async () => {
    const r = rig({ pollMs: 4000 });
    await settle();
    expect(key(r.pto.cellText(r.link.status))).toBe("ptoPressToOpen");
    r.link.host = "192.168.1.50";
    // plugin.ts tells the coordinator after every connection save (persistConnection).
    r.pto.settingsChanged();
    expect(r.pto.cellText(r.link.status)).toBeNull();
    expect(r.pto.getProcessState()).toBe("unknown");
    const probes = r.probe.mock.calls.length;
    await vi.advanceTimersByTimeAsync(30000);
    expect(r.probe.mock.calls.length).toBe(probes);
  });

  it("another computer → localhost: the process check and the polling start, the prompt comes", async () => {
    const r = rig({ pollMs: 4000 });
    r.link.host = "10.0.0.2";
    r.pto.settingsChanged();
    await settle();
    r.probe.mockClear();
    r.link.host = "localhost";
    r.pto.settingsChanged();
    await settle();
    expect(r.probe).toHaveBeenCalledOnce();
    expect(key(r.pto.cellText(r.link.status))).toBe("ptoPressToOpen");
    await vi.advanceTimersByTimeAsync(4100);
    expect(r.probe.mock.calls.length).toBeGreaterThanOrEqual(2);
  });

  it("a status change after the host went remote ends Starting OBS… and its reconnect nudges", async () => {
    const r = rig({ nudgeMs: 1500 });
    await settle();
    r.pto.keyDown("k", r.link, yes);
    await settle();
    expect(r.pto.getPhase()).toBe("starting");
    r.link.host = "192.168.1.50";
    r.link.setStatus({ kind: "obs_unreachable" });
    expect(r.pto.getPhase()).toBe("idle");
    const nudges = r.link.nudges;
    await vi.advanceTimersByTimeAsync(10000);
    expect(r.link.nudges).toBe(nudges);
  });

  it("a host change ends not found; an unrelated save (the language) does not", async () => {
    const r = rig();
    await settle();
    r.locate.mockResolvedValue(null);
    r.pto.keyDown("k", r.link, yes);
    await settle();
    expect(r.pto.getPhase()).toBe("not_found");
    r.settings.language = "de";
    r.pto.settingsChanged();
    expect(r.pto.getPhase()).toBe("not_found");
    r.link.host = "localhost";
    r.pto.settingsChanged();
    expect(r.pto.getPhase()).toBe("idle");
  });

  it("couldn't open ends on a switch change, not on an unrelated save", async () => {
    const r = rig();
    await settle();
    r.start.mockResolvedValueOnce({ kind: "failed", detail: "EACCES" });
    r.pto.keyDown("k", r.link, yes);
    await settle();
    expect(r.pto.getPhase()).toBe("launch_failed");
    r.pto.settingsChanged();
    expect(r.pto.getPhase()).toBe("launch_failed");
    r.settings.on = false;
    r.pto.settingsChanged();
    r.settings.on = true;
    r.pto.settingsChanged();
    expect(r.pto.getPhase()).toBe("idle");
  });
});

describe("while OBS is being started (agy 2)", () => {
  it.each(["switch", "host", "connected"] as const)("%s changing during the start: no Starting OBS…, no nudges", async (change) => {
    let finish: (result: ObsStartResult) => void = () => {};
    const r = rig({ nudgeMs: 1500 });
    await settle();
    r.start.mockImplementation(() => new Promise((resolve) => { finish = resolve; }));
    r.pto.keyDown("k", r.link, yes);
    await settle();
    expect(r.start).toHaveBeenCalledOnce();
    if (change === "switch") r.settings.on = false;
    if (change === "host") r.link.host = "192.168.0.9";
    if (change === "connected") r.link.setStatus({ kind: "connected" });
    finish({ kind: "started" });
    await settle();
    expect(r.pto.getPhase()).toBe("idle");
    const nudges = r.link.nudges;
    await vi.advanceTimersByTimeAsync(10000);
    expect(r.link.nudges).toBe(nudges);
    // Back as it was, nothing jumps into Starting OBS….
    r.settings.on = true;
    r.link.host = "127.0.0.1";
    r.pto.settingsChanged();
    expect(r.pto.getPhase()).toBe("idle");
  });

  it("a stale not found from a start that ended as OBS connected never comes back", async () => {
    let finish: (result: ObsStartResult) => void = () => {};
    const r = rig();
    await settle();
    r.start.mockImplementation(() => new Promise((resolve) => { finish = resolve; }));
    r.pto.keyDown("k", r.link, yes);
    await settle();
    r.link.setStatus({ kind: "connected" });
    finish({ kind: "not_found" });
    await settle();
    r.link.setStatus({ kind: "obs_unreachable", unreachableReason: "obs_not_running" });
    await settle();
    expect(r.pto.getPhase()).toBe("idle");
  });
});

describe("an OBS that appears without connecting (agy 3, Sonnet MUST)", () => {
  it.each([
    ["not found", "not_found", () => ({ locate: null as ObsTarget | null, start: { kind: "started" } as ObsStartResult })],
    ["couldn't open", "launch_failed", () => ({ locate: TARGET as ObsTarget | null, start: { kind: "failed", detail: "EPERM" } as ObsStartResult })]
  ] as const)("%s ends; the keys show the usual guidance for a running OBS", async (_name, phase, setup) => {
    const r = rig({ pollMs: 4000 });
    await settle();
    const { locate, start } = setup();
    r.locate.mockResolvedValue(locate);
    r.start.mockResolvedValue(start);
    r.pto.keyDown("k", r.link, yes);
    await settle();
    expect(r.pto.getPhase()).toBe(phase);
    // Started by hand (a portable OBS), stuck on its WebSocket setting or a question.
    r.probe.mockResolvedValue("present");
    await vi.advanceTimersByTimeAsync(4100);
    expect(r.pto.getPhase()).toBe("idle");
    expect(key(r.pto.cellText(r.link.status))).toBe("statusUnreachableShort");
    expect(r.pto.cellText({ kind: "obs_unreachable", unreachableReason: "websocket_off" })).toBeNull();
    expect(r.pto.keyDown("k", r.link, yes)).toBe(false);
  });
});

describe("the refresh slows down while nothing changes (Sonnet NIT)", () => {
  it("quick at first, then slower (capped at 10 s); a turn brings the quick pace back", async () => {
    const r = rig({ pollMs: 4000, slowPollMs: 20000 });
    await settle();
    const times: number[] = [];
    const t0 = Date.now();
    r.probe.mockImplementation(async () => { times.push(Date.now() - t0); return "absent"; });
    await vi.advanceTimersByTimeAsync(40000);
    // 4 s apart while new, then 10 s apart (the cap) once the answer stayed the same.
    expect(times.slice(0, 4)).toEqual([4000, 8000, 12000, 16000]);
    expect(times.slice(4)).toEqual([26000, 36000]);
    // A turn (taken over while the prompt shows) brings the quick pace back.
    r.pto.dialRotate("d", r.link, yes);
    await settle();
    const afterTouch = times.length;
    await vi.advanceTimersByTimeAsync(4100);
    expect(times.length).toBeGreaterThan(afterTouch);
  });
});

describe("Source & Layer never hides the prompt behind an old error (agy 4)", () => {
  function layerRig(link: FakeLink) {
    const changed = new EventEmitter();
    let fail = true;
    const layers = Object.assign(changed, {
      client: Object.assign(link, { getCatalog: () => ({ currentProgramScene: "", currentPreviewScene: "", studioMode: false }), followBinding: () => undefined }),
      getScene: () => ({ sceneName: "Live", layers: [], selectedId: -1, error: null }),
      hasScene: () => true,
      watch: () => () => {},
      perform: vi.fn(async () => {
        if (fail) throw new Error("boom");
      })
    });
    const images: string[] = [];
    const controller = new ObsLayerInstanceController(layers as unknown as LayerController,
      { render: async (svg: string) => { images.push(svg); }, showAlert: async () => {} }, true, {});
    return { controller, images, stopFailing: () => { fail = false; } };
  }

  it("an error from before OBS went away gives way to Press to open OBS, on the dial and the key", async () => {
    vi.useRealTimers();
    const link = new FakeLink();
    link.status = { kind: "connected" };
    const start = vi.fn(async (): Promise<ObsStartResult> => ({ kind: "started" }));
    pressToOpenObs.configure({
      links: [link], platform: "win32", launcher: { locate: async () => TARGET, start },
      probe: async () => "absent", settingsKnown: () => true, switchOn: () => true
    });
    // As plugin.ts does: a change of the coordinator's state redraws every control.
    pressToOpenObs.onChange(redrawAllControls);
    const { controller, images } = layerRig(link);
    controller.appear();
    await controller.press();
    await vi.waitFor(() => expect(images.at(-1)).toContain("boom"));
    link.setStatus({ kind: "obs_unreachable", unreachableReason: "obs_not_running" });
    await new Promise((resolve) => setTimeout(resolve, 20));
    await vi.waitFor(() => expect(images.at(-1)).toContain("Press to open OBS"), { timeout: 2000 });
    expect(images.at(-1)).not.toContain("boom");
    controller.disappear();
  });
});

describe("real controllers take part as their drawing says", () => {
  it("an unbound Volume & T-bar dial does not take part; a bound one does", () => {
    const client = { on: () => {}, off: () => {} } as unknown as DirectObsClient;
    const sink = { setFeedback: async () => {}, showAlert: async () => {} };
    expect(new ObsFaderDialInstanceController(client, sink, { target: "unconfigured" }).takesPartInOpenObs()).toBe(false);
    expect(new ObsFaderDialInstanceController(client, sink, { target: "input_volume", inputName: "" }).takesPartInOpenObs()).toBe(false);
    expect(new ObsFaderDialInstanceController(client, sink, { target: "input_volume", inputName: "Mic" }).takesPartInOpenObs()).toBe(true);
    expect(new ObsFaderDialInstanceController(client, sink, { target: "tbar" }).takesPartInOpenObs()).toBe(true);
  });

  it("Visual Panic Restore: a press while OBS isn't running opens OBS and its 0.8 s hold never starts", async () => {
    const link = new FakeLink();
    const start = vi.fn(async (): Promise<ObsStartResult> => ({ kind: "started" }));
    pressToOpenObs.configure({
      links: [link], platform: "win32", launcher: { locate: async () => TARGET, start },
      probe: async () => "absent", settingsKnown: () => true, switchOn: () => true
    });
    await settle();
    const safety = { isLatched: () => false, restore: vi.fn(async () => {}), panic: vi.fn(async () => {}), on: () => {}, off: () => {} } as unknown as VisualSafety;
    const client = Object.assign(link, { hasLiveSocket: () => false }) as unknown as DirectObsClient;
    const alerts = vi.fn(async () => {});
    const controller = new VisualPanicInstanceController(safety, client, { setImage: async () => {}, showAlert: alerts, showOk: async () => {} }, { operation: "restore" }, 0, 800);
    const action = Object.assign(Object.create(VisualPanicKeyAction.prototype), { client, safety, instances: new Map([["ctx", controller]]) });
    await action.onKeyDown({ action: { id: "ctx" }, payload: { settings: {} } });
    await vi.advanceTimersByTimeAsync(2000);
    await action.onKeyUp({ action: { id: "ctx" }, payload: { settings: {} } });
    expect(start).toHaveBeenCalledOnce();
    expect((safety as unknown as { restore: ReturnType<typeof vi.fn> }).restore).not.toHaveBeenCalled();
    expect(alerts).not.toHaveBeenCalled();
  });
});

describe("macOS: not found only when open said so (agy 9)", () => {
  function deps(error: unknown): LauncherDeps {
    return {
      platform: "darwin", env: {}, homedir: "/Users/me",
      // Spotlight answers with nothing: only `open` decides.
      run: async (file) => { if (file === "/usr/bin/mdfind") return ""; throw error; },
      isFile: async () => false, isDirectory: async () => false, spawn: vi.fn() as never
    };
  }

  it("a non-zero exit of open with no OBS.app: not found; open that could not run: couldn't open; a time-out: started", async () => {
    const exit = Object.assign(new Error("Command failed: /usr/bin/open -b com.obsproject.obs-studio -- LSCopyApplicationURLsForBundleIdentifier() failed while trying to determine the application with bundle identifier com.obsproject.obs-studio."), { code: 1 });
    const timeout = Object.assign(new Error("timed out"), { code: null, killed: true, signal: "SIGTERM" });
    const missing = Object.assign(new Error("spawn /usr/bin/open ENOENT"), { code: "ENOENT" });
    expect(isPlainExitFailure(exit)).toBe(true);
    for (const error of [timeout, missing]) expect(isPlainExitFailure(error)).toBe(false);
    const run = async (error: unknown) => {
      const launcher = createObsLauncher(deps(error));
      return launcher.start((await launcher.locate())!);
    };
    expect(await run(exit)).toEqual({ kind: "not_found" });
    // Round 2: a timed-out open may still be opening OBS, so it counts as started (never a second open).
    expect(await run(timeout)).toEqual({ kind: "started", possibly: true });
    expect(await run(missing)).toEqual({ kind: "failed", detail: "ENOENT" });
  });
});

it("ownText keys used by the coordinator exist (sanity)", () => {
  expect(ownText("ptoStarting")).toEqual({ key: "ptoStarting" });
});

describe("the OBS Filter control takes part only when bound", () => {
  it("unbound: no part (it draws Choose a filter); bound: part", async () => {
    const { DirectObsClient } = await import("../src/obs/direct-obs-client.js");
    const { FilterController } = await import("../src/control/filter-controller.js");
    const { ObsFilterInstanceController } = await import("../src/actions/obs-filter-control.js");
    const filters = new FilterController(new DirectObsClient({ host: "127.0.0.1", port: 1, password: "" }));
    const sink = { render: async () => {}, showAlert: async () => {} };
    for (const dial of [true, false]) {
      expect(new ObsFilterInstanceController(filters, sink, dial, {}).takesPartInOpenObs(), `dial ${dial}`).toBe(false);
      expect(new ObsFilterInstanceController(filters, sink, dial, { sourceUuid: "s1", filterName: "Aura", filterKind: "shader_filter", setting: "x" }).takesPartInOpenObs(), `dial ${dial}`).toBe(true);
    }
  });
});

it("the switch's sentence label takes the row's width in both page families, not the 105 px label column (agy 5)", async () => {
  const { readFileSync } = await import("node:fs");
  const css = readFileSync("io.github.jbrick2070.fadester-for-obs.sdPlugin/ui/pi.css", "utf8");
  const rule = /\.row label\.check\s*\{([^}]*)\}/.exec(css)?.[1] ?? "";
  expect(rule).toMatch(/width:\s*auto/);
  expect(rule).toMatch(/flex:\s*1/);
  for (const page of ["direct-pi.js", "pi-common.js"]) {
    expect(readFileSync(`io.github.jbrick2070.fadester-for-obs.sdPlugin/ui/${page}`, "utf8")).toContain('<label class="check"><input id=');
  }
});
