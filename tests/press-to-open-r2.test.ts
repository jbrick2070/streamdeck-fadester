// SPDX-License-Identifier: GPL-2.0-or-later
/**
 * Press a key to open OBS, review round 2 (press-to-open-obs design v2): the Scene key and the Source & Layer key never
 * hide the prompt behind an error from before (and keep 1.5.x's error while the feature is off), a process listing
 * from before a change never overwrites what is known since, a remote OBS answering says nothing about this computer,
 * the slow refresh is capped and a control coming into view lists at once, and macOS never opens OBS twice. Every OBS
 * client, process listing and launcher is a fake: no test starts or stops a real OBS.
 */
import { EventEmitter } from "node:events";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PressToOpenObs, pressToOpenObs, MAX_SLOW_POLL_MS, type ObsLink, type PressToOpenOptions } from "../src/obs/press-to-open.js";
import { createObsLauncher, type LauncherDeps, type ObsStartResult, type ObsTarget } from "../src/obs/obs-launcher.js";
import type { ObsProcessState } from "../src/obs/obs-process.js";
import type { ConnectionStatusInfo } from "../packages/streamdeck-fadester-shared/src/types.js";
import { DirectObsClient } from "../src/obs/direct-obs-client.js";
import { ObsSceneTransitionKeyInstanceController } from "../src/actions/obs-scene-transition-key.js";
import { ObsLayerInstanceController } from "../src/actions/obs-layer-control.js";
import type { LayerController } from "../src/control/layer-controller.js";
import { redrawAllControls, setLanguage } from "../src/i18n/strings.js";

class FakeLink extends EventEmitter implements ObsLink {
  public status: ConnectionStatusInfo = { kind: "obs_unreachable", unreachableReason: "obs_not_running" };
  public host = "127.0.0.1";
  public getStatus(): ConnectionStatusInfo { return this.status; }
  public getSettings(): { host: string } { return { host: this.host }; }
  public isConnected(): boolean { return this.status.kind === "connected"; }
  public isIdentified(): boolean { return false; }
  public isRunning(): boolean { return true; }
  public nudgeReconnect(): boolean { return true; }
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
  const start = vi.fn(async (): Promise<ObsStartResult> => ({ kind: "started" }));
  const settings = { on: true };
  const pto = new PressToOpenObs();
  pto.configure({
    links: [link], platform: "win32", launcher: { locate: async () => TARGET, start }, probe,
    settingsKnown: () => true, switchOn: () => settings.on, ...options
  });
  return { pto, link, probe, start, settings };
}

/** A probe whose answers the test hands out one at a time. */
function heldProbe() {
  const waiting: Array<(state: ObsProcessState) => void> = [];
  const probe = vi.fn(() => new Promise<ObsProcessState>((resolve) => { waiting.push(resolve); }));
  return { probe, answer: (state: ObsProcessState) => waiting.shift()?.(state), pending: () => waiting.length };
}

afterEach(() => {
  vi.useRealTimers();
  pressToOpenObs.reset();
  setLanguage("en", null);
});

describe("a listing from before a change never overwrites what is known since (agy r2 #2)", () => {
  it("a display listing that answers 'absent' after OBS connected keeps 'present'", async () => {
    const held = heldProbe();
    const r = rig({ probe: held.probe });
    expect(held.pending()).toBe(1);
    r.link.setStatus({ kind: "connected" });
    expect(r.pto.getProcessState()).toBe("present");
    held.answer("absent");
    await settle();
    expect(r.pto.getProcessState()).toBe("present");
  });

  it("a listing that answers after the switch went off and on again is dropped: today's words until a fresh one", async () => {
    const held = heldProbe();
    const r = rig({ probe: held.probe });
    r.settings.on = false;
    r.pto.settingsChanged();
    r.settings.on = true;
    r.pto.settingsChanged();
    // The first listing (from before) answers late; the new one is still out.
    held.answer("absent");
    await settle();
    expect(r.pto.getProcessState()).toBe("unknown");
    expect(r.pto.cellText(r.link.status)).toBeNull();
    held.answer("absent");
    await settle();
    expect(key(r.pto.cellText(r.link.status))).toBe("ptoPressToOpen");
  });

  it("the launch's fresh listing is not kept when the host went remote meanwhile (fail closed on the way back)", async () => {
    const r = rig();
    await settle();
    const held = heldProbe();
    r.probe.mockImplementation(held.probe);
    r.pto.keyDown("k", r.link, yes);
    await settle();
    r.link.host = "192.168.1.9";
    r.pto.settingsChanged();
    held.answer("absent");
    await settle();
    expect(r.start).not.toHaveBeenCalled();
    expect(r.pto.getProcessState()).toBe("unknown");
    r.link.host = "127.0.0.1";
    r.pto.settingsChanged();
    expect(r.pto.cellText(r.link.status)).toBeNull();
  });

  it("an OBS on another computer that answers says nothing about this computer", async () => {
    const r = rig();
    await settle();
    r.link.host = "10.0.0.7";
    r.link.setStatus({ kind: "connected" });
    expect(r.pto.getProcessState()).toBe("unknown");
    r.link.host = "127.0.0.1";
    r.link.setStatus({ kind: "obs_unreachable", unreachableReason: "obs_not_running" });
    expect(r.pto.cellText(r.link.status)).toBeNull();
  });
});

describe("the slow refresh is capped, and a control coming into view lists at once (coordinator correction)", () => {
  beforeEach(() => vi.useFakeTimers());

  it("never slower than about 10 s, even when asked for more", async () => {
    expect(MAX_SLOW_POLL_MS).toBe(10000);
    const r = rig({ pollMs: 4000, slowPollMs: 60000 });
    await settle();
    await vi.advanceTimersByTimeAsync(16100);
    const before = r.probe.mock.calls.length;
    await vi.advanceTimersByTimeAsync(10100);
    expect(r.probe.mock.calls.length).toBe(before + 1);
  });

  it("a control appearing (willAppear) lists the processes at once", async () => {
    const r = rig({ pollMs: 4000 });
    await settle();
    await vi.advanceTimersByTimeAsync(16100);
    const before = r.probe.mock.calls.length;
    r.probe.mockResolvedValue("present");
    r.pto.controlAppeared();
    await settle();
    expect(r.probe.mock.calls.length).toBe(before + 1);
    expect(r.pto.getProcessState()).toBe("present");
    // Inactive: nothing is listed.
    r.settings.on = false;
    r.pto.settingsChanged();
    const after = r.probe.mock.calls.length;
    r.pto.controlAppeared();
    await settle();
    expect(r.probe.mock.calls.length).toBe(after);
  });
});

describe("the Scene key never hides the prompt behind an error from before (agy r2 #1)", () => {
  function activate(link: ObsLink, on = true): void {
    pressToOpenObs.configure({
      links: [link], platform: "win32", launcher: { locate: async () => TARGET, start: async () => ({ kind: "started" }) },
      probe: async () => "absent", settingsKnown: () => true, switchOn: () => on
    });
  }

  async function sceneKeyClosingMidRequest(on: boolean) {
    const client = new DirectObsClient({ host: "127.0.0.1", port: 1, password: "" });
    activate(client as unknown as ObsLink, on);
    let connected = true;
    vi.spyOn(client, "isConnected").mockImplementation(() => connected);
    vi.spyOn(client, "nudgeReconnect").mockImplementation(() => false);
    vi.spyOn(client, "getStatus").mockImplementation(() => connected ? { kind: "connected" } : { kind: "obs_unreachable", unreachableReason: "obs_not_running" });
    vi.spyOn(client, "resolveSceneTarget").mockImplementation(() => "Scene 2");
    // OBS closes while the scene request is out: the status changes first, then the request is rejected.
    vi.spyOn(client, "runSceneAction").mockImplementation(async () => {
      connected = false;
      client.emit("statusChanged", client.getStatus());
      await Promise.resolve();
      throw new Error("Disconnected from OBS.");
    });
    const images: string[] = [];
    const controller = new ObsSceneTransitionKeyInstanceController(client, {
      setImage: async (image) => { images.push(decodeURIComponent(image)); }, showAlert: async () => {}
    }, { sceneTarget: "Scene 2", operation: "cut" }, 0);
    controller.appear();
    await controller.handleKeyDown();
    // The coordinator lists the processes after the status change: OBS is gone.
    await new Promise((resolve) => setTimeout(resolve, 50));
    controller.disappear();
    return images.at(-1) ?? "";
  }

  it("feature active: the key says Press to open OBS, not the request's error", async () => {
    const image = await sceneKeyClosingMidRequest(true);
    expect(image).toContain("Press to open OBS");
    expect(image).not.toContain("Disconnected from OBS.");
  });

  it("feature off: the key keeps today's error text (1.5.x)", async () => {
    const client = new DirectObsClient({ host: "127.0.0.1", port: 1, password: "" });
    activate(client as unknown as ObsLink, false);
    const images: string[] = [];
    const controller = new ObsSceneTransitionKeyInstanceController(client, {
      setImage: async (image) => { images.push(decodeURIComponent(image)); }, showAlert: async () => {}
    }, { sceneTarget: "Scene 2", operation: "cut" }, 0);
    let connected = true;
    vi.spyOn(client, "isConnected").mockImplementation(() => connected);
    vi.spyOn(client, "resolveSceneTarget").mockImplementation(() => "Scene 2");
    vi.spyOn(client, "runSceneAction").mockImplementation(async () => { connected = false; throw new Error("Disconnected from OBS."); });
    controller.appear();
    await controller.handleKeyDown();
    await new Promise((resolve) => setTimeout(resolve, 30));
    // The request's own error is what the key draws now, as in 1.5.x.
    expect(images.at(-1)).toContain("Disconnected from OBS.");
    expect(images.at(-1)).not.toContain("Press to open OBS");
    controller.disappear();
  });
});

describe("Source & Layer: key and dial, the prompt while active, 1.5.x's error while off (agy r2 #4, Sonnet NIT)", () => {
  function layerRig(link: FakeLink, dial: boolean) {
    const layers = Object.assign(new EventEmitter(), {
      client: Object.assign(link, { getCatalog: () => ({ currentProgramScene: "", currentPreviewScene: "", studioMode: false }), followBinding: () => undefined }),
      getScene: () => ({ sceneName: "Live", layers: [], selectedId: -1, error: null }),
      hasScene: () => true,
      watch: () => () => {},
      perform: vi.fn(async () => { throw new Error("boom"); })
    });
    const images: string[] = [];
    const controller = new ObsLayerInstanceController(layers as unknown as LayerController,
      { render: async (svg: string) => { images.push(svg); }, showAlert: async () => {} }, dial, { operation: "show_hide" });
    return { controller, images };
  }

  for (const dial of [true, false]) {
    const form = dial ? "dial" : "key";
    it(`${form}: an error from before OBS went away gives way to Press to open OBS`, async () => {
      const link = new FakeLink();
      link.status = { kind: "connected" };
      pressToOpenObs.configure({
        links: [link], platform: "win32", launcher: { locate: async () => TARGET, start: async () => ({ kind: "started" }) },
        probe: async () => "absent", settingsKnown: () => true, switchOn: () => true
      });
      // As plugin.ts does: a change of the coordinator's state redraws every control.
      pressToOpenObs.onChange(redrawAllControls);
      const { controller, images } = layerRig(link, dial);
      controller.appear();
      await controller.press();
      await vi.waitFor(() => expect(images.at(-1)).toContain("boom"));
      link.setStatus({ kind: "obs_unreachable", unreachableReason: "obs_not_running" });
      await vi.waitFor(() => expect(images.at(-1)).toContain("Press to open OBS"), { timeout: 2000 });
      expect(images.at(-1)).not.toContain("boom");
      controller.disappear();
    });

    it(`${form}: with the switch off, an offline press keeps its own error text (1.5.x)`, async () => {
      const link = new FakeLink();
      pressToOpenObs.configure({
        links: [link], platform: "win32", launcher: { locate: async () => TARGET, start: async () => ({ kind: "started" }) },
        probe: async () => "absent", settingsKnown: () => true, switchOn: () => false
      });
      const { controller, images } = layerRig(link, dial);
      controller.appear();
      await controller.press();
      await vi.waitFor(() => expect(images.at(-1)).toContain("boom"), { timeout: 2000 });
      controller.disappear();
    });
  }

  it("a refinement of the status while OBS stays away keeps the error; a connection change clears it", async () => {
    // The switch off: the 1.5.x error shows offline, and a new reason for OBS being away does not erase it.
    const link = new FakeLink();
    const { controller, images } = layerRig(link, true);
    controller.appear();
    await controller.press();
    await vi.waitFor(() => expect(images.at(-1)).toContain("boom"));
    link.setStatus({ kind: "obs_unreachable", unreachableReason: "websocket_off" });
    await new Promise((resolve) => setTimeout(resolve, 150));
    expect(images.at(-1)).toContain("boom");
    link.setStatus({ kind: "connected" });
    await vi.waitFor(() => expect(images.at(-1)).not.toContain("boom"), { timeout: 2000 });
    controller.disappear();
  });
});

describe("macOS: never two opens, not found only when nothing anywhere (agy r2 #3, Sonnet NIT)", () => {
  function macDeps(options: { bundle: unknown; spotlight?: string | null; apps?: string[]; pathOpen?: unknown }): LauncherDeps & { runs: string[][] } {
    const runs: string[][] = [];
    return {
      platform: "darwin", env: {}, homedir: "/Users/me", runs,
      run: async (file, args) => {
        runs.push([file, ...args]);
        if (file === "/usr/bin/mdfind") {
          if (options.spotlight === null) throw Object.assign(new Error("mdfind"), { code: "ENOENT" });
          return options.spotlight ?? "";
        }
        if (args[0] === "-b") {
          if (options.bundle) throw options.bundle;
          return "";
        }
        if (options.pathOpen) throw options.pathOpen;
        return "";
      },
      isFile: async () => false,
      isDirectory: async (path) => (options.apps ?? []).includes(path) || (options.spotlight ?? "").split("\n").includes(path),
      spawn: vi.fn() as never
    };
  }
  const exit1 = Object.assign(new Error("Command failed: /usr/bin/open -b com.obsproject.obs-studio -- LSCopyApplicationURLsForBundleIdentifier() failed while trying to determine the application with bundle identifier com.obsproject.obs-studio."), { code: 1 });
  const timeout = Object.assign(new Error("timed out"), { code: null, killed: true, signal: "SIGTERM" });
  const enoent = Object.assign(new Error("spawn ENOENT"), { code: "ENOENT" });

  async function start(deps: LauncherDeps): Promise<ObsStartResult> {
    const launcher = createObsLauncher(deps);
    return launcher.start((await launcher.locate())!);
  }

  it("open -b timed out: it may still be opening OBS, so it counts as started and nothing is opened again", async () => {
    const deps = macDeps({ bundle: timeout, apps: ["/Applications/OBS.app"] });
    expect(await start(deps)).toEqual({ kind: "started", possibly: true });
    expect(deps.runs.filter((run) => run[0] === "/usr/bin/open")).toHaveLength(1);
  });

  it("open -b could not run: couldn't open, never a fall-through to open OBS.app", async () => {
    const deps = macDeps({ bundle: enoent, apps: ["/Applications/OBS.app"] });
    expect(await start(deps)).toEqual({ kind: "failed", detail: "ENOENT" });
    expect(deps.runs.filter((run) => run[0] === "/usr/bin/open")).toHaveLength(1);
  });

  it("open -b exit 1 with OBS.app elsewhere (Spotlight knows it): that copy is opened", async () => {
    const deps = macDeps({ bundle: exit1, spotlight: "/Users/me/Tools/OBS.app\n" });
    expect(await start(deps)).toEqual({ kind: "started" });
    expect(deps.runs.at(-1)).toEqual(["/usr/bin/open", "/Users/me/Tools/OBS.app"]);
  });

  it("exit 1 and Spotlight found nothing: not found; Spotlight could not answer: couldn't open", async () => {
    expect(await start(macDeps({ bundle: exit1, spotlight: "" }))).toEqual({ kind: "not_found" });
    expect(await start(macDeps({ bundle: exit1, spotlight: null }))).toMatchObject({ kind: "failed" });
  });

  it("opening OBS.app by its path timed out: started, never a second copy", async () => {
    const deps = macDeps({ bundle: exit1, apps: ["/Applications/OBS.app", "/Users/me/Applications/OBS.app"], pathOpen: timeout });
    expect(await start(deps)).toEqual({ kind: "started", possibly: true });
    expect(deps.runs.filter((run) => run[0] === "/usr/bin/open")).toHaveLength(2);
  });
});
