// SPDX-License-Identifier: GPL-2.0-or-later
/**
 * Press a key to open OBS, review round 3 (press-to-open-obs design v2): only the newest process listing is kept
 * (a display listing never overwrites a launch's or a timeout's fresher one, a timeout belongs to its own start), no
 * display listing while OBS starts, and macOS runs only `open -b` on a normal start, looks for OBS.app afterwards only
 * when Launch Services does not know it, never trusts an empty Spotlight answer alone, and skips disk images and the
 * Trash. Every OBS client, process listing and launcher is a fake: no test starts or stops a real OBS.
 */
import { EventEmitter } from "node:events";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PressToOpenObs, type ObsLink, type PressToOpenOptions } from "../src/obs/press-to-open.js";
import { createObsLauncher, type LauncherDeps, type ObsStartResult, type ObsTarget } from "../src/obs/obs-launcher.js";
import type { ObsProcessState } from "../src/obs/obs-process.js";
import type { ConnectionStatusInfo } from "../packages/streamdeck-fadester-shared/src/types.js";

class FakeLink extends EventEmitter implements ObsLink {
  public status: ConnectionStatusInfo = { kind: "obs_unreachable", unreachableReason: "obs_not_running" };
  public getStatus(): ConnectionStatusInfo { return this.status; }
  public getSettings(): { host: string } { return { host: "127.0.0.1" }; }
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

async function settle(): Promise<void> {
  for (let i = 0; i < 10; i++) await Promise.resolve();
}

/** A probe whose answers the test hands out, oldest call first unless told which. */
function heldProbe() {
  const waiting: Array<(state: ObsProcessState) => void> = [];
  const probe = vi.fn(() => new Promise<ObsProcessState>((resolve) => { waiting.push(resolve); }));
  return { probe, answer: (index: number, state: ObsProcessState) => waiting[index]?.(state), count: () => waiting.length };
}

function rig(options: Partial<PressToOpenOptions>) {
  const link = new FakeLink();
  const start = vi.fn(async (): Promise<ObsStartResult> => ({ kind: "started" }));
  const logs: string[] = [];
  const pto = new PressToOpenObs();
  pto.configure({
    links: [link], platform: "win32", launcher: { locate: async () => TARGET, start },
    probe: async () => "absent", settingsKnown: () => true, switchOn: () => true, log: (line) => logs.push(line), ...options
  });
  return { pto, link, start, logs };
}

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe("only the newest listing is kept (agy r3 #1)", () => {
  it("a slow display listing that answers 'absent' after the launch found OBS running does not bring the prompt back", async () => {
    const held = heldProbe();
    const r = rig({ probe: held.probe });
    // The display listing from configure answers: absent.
    held.answer(0, "absent");
    await settle();
    // A slow display listing is out (a control came into view) when the key is pressed.
    r.pto.controlAppeared();
    expect(held.count()).toBe(2);
    r.pto.keyDown("k", r.link, yes);
    await settle();
    // The launch's own fresh listing (the third call) answers first: OBS is running.
    expect(held.count()).toBe(3);
    held.answer(2, "present");
    await settle();
    expect(r.start).not.toHaveBeenCalled();
    expect(r.pto.getProcessState()).toBe("present");
    // Then the old display listing answers: dropped.
    held.answer(1, "absent");
    await settle();
    expect(r.pto.getProcessState()).toBe("present");
    expect(r.pto.keyDown("k", r.link, yes)).toBe(false);
  });

  it("no display listing while OBS starts: the timeout's own listing decides", async () => {
    const held = heldProbe();
    const r = rig({ probe: held.probe, startingMs: 60000 });
    held.answer(0, "absent");
    await settle();
    r.pto.keyDown("k", r.link, yes);
    await settle();
    held.answer(1, "absent");
    await settle();
    expect(r.pto.getPhase()).toBe("starting");
    const before = held.count();
    r.pto.controlAppeared();
    r.pto.dialRotate("d", r.link, yes);
    r.pto.settingsChanged();
    await settle();
    expect(held.count()).toBe(before);
  });

  it("a timeout from an earlier start never ends a later one", async () => {
    const held = heldProbe();
    const r = rig({ probe: held.probe, startingMs: 60000, nudgeMs: 1500 });
    held.answer(0, "absent");
    await settle();
    r.pto.keyDown("k", r.link, yes);
    await settle();
    held.answer(1, "absent");
    await settle();
    // The first start times out; its listing is out.
    await vi.advanceTimersByTimeAsync(60100);
    const timeoutProbe = held.count() - 1;
    // Meanwhile OBS connects, closes, and is opened again.
    r.link.setStatus({ kind: "connected" });
    r.link.setStatus({ kind: "obs_unreachable", unreachableReason: "obs_not_running" });
    await settle();
    held.answer(held.count() - 1, "absent");
    await settle();
    r.pto.keyDown("k2", r.link, yes);
    await settle();
    held.answer(held.count() - 1, "absent");
    await settle();
    expect(r.pto.getPhase()).toBe("starting");
    expect(r.start).toHaveBeenCalledTimes(2);
    // The first timeout's listing answers late: the second start goes on, with its own timers.
    held.answer(timeoutProbe, "present");
    await settle();
    expect(r.pto.getPhase()).toBe("starting");
    await vi.advanceTimersByTimeAsync(59000);
    expect(r.pto.getPhase()).toBe("starting");
  });
});

describe("macOS (agy r3 #3, Sonnet r3)", () => {
  function macDeps(options: { bundle?: unknown; spotlight?: string | null; apps?: string[] }): LauncherDeps & { runs: string[][] } {
    const runs: string[][] = [];
    return {
      platform: "darwin", env: {}, homedir: "/Users/me", runs,
      run: async (file, args) => {
        runs.push([file, ...args]);
        if (file === "/usr/bin/mdfind") {
          if (options.spotlight === null) throw Object.assign(new Error("mdfind"), { code: "ENOENT" });
          return options.spotlight ?? "";
        }
        if (args[0] === "-b" && options.bundle) throw options.bundle;
        return "";
      },
      isFile: async () => false,
      isDirectory: async (path) => (options.apps ?? []).includes(path) || (options.spotlight ?? "").split("\n").includes(path),
      spawn: vi.fn() as never
    };
  }
  // What `open -b` prints for an unknown bundle on current macOS (checked on the Mac mini, macOS 27, exit 1).
  const unknownApp = Object.assign(new Error("Command failed: /usr/bin/open -b com.obsproject.obs-studio\nLSCopyApplicationURLsForBundleIdentifier() failed while trying to determine the application with bundle identifier com.obsproject.obs-studio."), { code: 1 });
  // Older macOS's wording, still recognised.
  const legacyUnknownApp = Object.assign(new Error("Command failed: /usr/bin/open -b com.obsproject.obs-studio\nUnable to find application with identifier com.obsproject.obs-studio"), { code: 1 });
  const otherExit = Object.assign(new Error("Command failed: /usr/bin/open -b com.obsproject.obs-studio\nLSOpenURLsWithRole() failed with error -600"), { code: 1 });

  async function start(deps: LauncherDeps): Promise<ObsStartResult> {
    const launcher = createObsLauncher(deps);
    return launcher.start((await launcher.locate())!);
  }

  it("a normal start runs only open -b: no Spotlight, no folder checks", async () => {
    const deps = macDeps({});
    const isDirectory = vi.spyOn(deps, "isDirectory");
    expect(await start(deps)).toEqual({ kind: "started" });
    expect(deps.runs).toEqual([["/usr/bin/open", "-b", "com.obsproject.obs-studio"]]);
    expect(isDirectory).not.toHaveBeenCalled();
  });

  it("not found only when open said it does not know OBS and Spotlight answered with nothing", async () => {
    expect(await start(macDeps({ bundle: unknownApp, spotlight: "" }))).toEqual({ kind: "not_found" });
    expect(await start(macDeps({ bundle: legacyUnknownApp, spotlight: "" }))).toEqual({ kind: "not_found" });
    // An unrecognised message from open, with Spotlight answering nothing: couldn't open.
    const strange = Object.assign(new Error("Command failed: /usr/bin/open -b com.obsproject.obs-studio\nSomething else went wrong"), { code: 1 });
    expect(await start(macDeps({ bundle: strange, spotlight: "" }))).toMatchObject({ kind: "failed" });
    // An empty answer is not trusted alone: another exit of open (Spotlight off or indexing tells nothing).
    expect(await start(macDeps({ bundle: otherExit, spotlight: "" }))).toMatchObject({ kind: "failed" });
    expect(await start(macDeps({ bundle: unknownApp, spotlight: null }))).toMatchObject({ kind: "failed" });
  });

  it("Spotlight's copies on a mounted disk image or in the Trash are not opened", async () => {
    const deps = macDeps({ bundle: unknownApp, spotlight: "/Volumes/OBS Studio/OBS.app\n/Users/me/.Trash/OBS.app\n/Users/me/Tools/OBS.app\n" });
    expect(await start(deps)).toEqual({ kind: "started" });
    expect(deps.runs.at(-1)).toEqual(["/usr/bin/open", "/Users/me/Tools/OBS.app"]);
    const only = macDeps({ bundle: unknownApp, spotlight: "/Volumes/OBS Studio/OBS.app\n" });
    expect(await start(only)).toEqual({ kind: "not_found" });
    expect(only.runs.filter((run) => run[0] === "/usr/bin/open")).toHaveLength(1);
  });

  it("open timed out: possibly started, and the log says so", async () => {
    const timeout = Object.assign(new Error("timed out"), { code: null, killed: true, signal: "SIGTERM" });
    expect(await start(macDeps({ bundle: timeout }))).toEqual({ kind: "started", possibly: true });
    const r = rig({ platform: "darwin" });
    await settle();
    r.start.mockResolvedValue({ kind: "started", possibly: true });
    r.pto.keyDown("k", r.link, yes);
    await settle();
    expect(r.logs.join("\n")).toContain("possibly started");
    expect(r.pto.getPhase()).toBe("starting");
  });
});
