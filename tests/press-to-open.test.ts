// SPDX-License-Identifier: GPL-2.0-or-later
/**
 * Press a key to open OBS when it isn't running (press-to-open-obs design v2): the coordinator's decision matrix, the
 * gesture (down, up, a turn while held, a tap), the single-flight launch with its fresh process check, the time after
 * a launch, and when the feature is not active. Every OBS client, the process listing and the launcher are fakes: no
 * test ever starts or stops a real OBS.
 */
import { EventEmitter } from "node:events";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PressToOpenObs, type ObsLink, type PressToOpenOptions } from "../src/obs/press-to-open.js";
import type { ObsLauncher, ObsStartResult, ObsTarget } from "../src/obs/obs-launcher.js";
import type { ObsProcessState } from "../src/obs/obs-process.js";
import type { ConnectionStatusInfo } from "../packages/streamdeck-fadester-shared/src/types.js";

class FakeLink extends EventEmitter implements ObsLink {
  public status: ConnectionStatusInfo = { kind: "obs_unreachable", unreachableReason: "obs_not_running" };
  public host = "127.0.0.1";
  public identified = false;
  public running = true;
  public nudges = 0;
  public getStatus(): ConnectionStatusInfo { return this.status; }
  public getSettings(): { host: string } { return { host: this.host }; }
  public isConnected(): boolean { return this.status.kind === "connected"; }
  public isIdentified(): boolean { return this.identified; }
  public isRunning(): boolean { return this.running; }
  public nudgeReconnect(): boolean { this.nudges++; return true; }
  public setStatus(status: ConnectionStatusInfo): void {
    this.status = status;
    this.emit("statusChanged", status);
  }
}

const WINDOWS_TARGET: ObsTarget = { kind: "windows", exe: "C:\\Program Files\\obs-studio\\bin\\64bit\\obs64.exe", cwd: "C:\\Program Files\\obs-studio\\bin\\64bit" };

interface Rig {
  pto: PressToOpenObs;
  link: FakeLink;
  other: FakeLink;
  probe: ReturnType<typeof vi.fn<() => Promise<ObsProcessState>>>;
  locate: ReturnType<typeof vi.fn<() => Promise<ObsTarget | null>>>;
  start: ReturnType<typeof vi.fn<(target: ObsTarget) => Promise<ObsStartResult>>>;
  settings: { known: boolean; on: boolean };
  logs: string[];
  changes: () => number;
}

function rig(options: Partial<PressToOpenOptions> & { process?: ObsProcessState } = {}): Rig {
  const link = new FakeLink();
  const other = new FakeLink();
  // The Midi Fadester client: never started unless a Midi Fadester control is in use.
  other.running = false;
  const probe = vi.fn(async (): Promise<ObsProcessState> => options.process ?? "absent");
  const locate = vi.fn(async (): Promise<ObsTarget | null> => WINDOWS_TARGET);
  const start = vi.fn(async (): Promise<ObsStartResult> => ({ kind: "started" }));
  const launcher: ObsLauncher = { locate, start };
  const settings = { known: true, on: true };
  const logs: string[] = [];
  const pto = new PressToOpenObs();
  let changes = 0;
  pto.onChange(() => { changes++; });
  pto.configure({
    links: [link, other], launcher, probe, platform: "win32",
    settingsKnown: () => settings.known, switchOn: () => settings.on,
    log: (message) => logs.push(message), ...options
  });
  return { pto, link, other, probe, locate, start, settings, logs, changes: () => changes };
}

/** Lets the coordinator's promises (probe, locate, start) settle. */
async function settle(): Promise<void> {
  for (let i = 0; i < 10; i++) await Promise.resolve();
}

const yes = (): boolean => true;
const no = (): boolean => false;
const key = (text: { key: string } | { verbatim: string } | null): string | null => text && "key" in text ? text.key : null;

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

describe("when the feature is active", () => {
  it("needs the switch on, the stored settings known, OBS on this computer, and Windows or macOS", async () => {
    const r = rig();
    expect(r.pto.isActive()).toBe(true);
    r.settings.on = false;
    expect(r.pto.isActive()).toBe(false);
    r.settings.on = true;
    r.settings.known = false;
    expect(r.pto.isActive()).toBe(false);
    r.settings.known = true;
    r.link.host = "192.168.1.20";
    expect(r.pto.isActive()).toBe(false);
    expect(r.pto.pageState()).toMatchObject({ enabled: true, available: false, why: "remote" });
    r.link.host = "localhost";
    expect(r.pto.isActive()).toBe(true);
    for (const platform of ["linux", "freebsd"] as const) {
      const linux = rig({ platform });
      expect(linux.pto.isActive()).toBe(false);
      expect(linux.pto.pageState()).toMatchObject({ available: false, why: "unsupported" });
      await settle();
      expect(linux.probe).not.toHaveBeenCalled();
    }
    expect(rig({ platform: "darwin" }).pto.isActive()).toBe(true);
  });

  it("an unconfigured coordinator is never active and takes over nothing (tests and 1.5.x behaviour)", () => {
    const pto = new PressToOpenObs();
    const link = new FakeLink();
    expect(pto.isActive()).toBe(false);
    expect(pto.keyDown("k", link, yes)).toBe(false);
    expect(pto.cellText(link.status)).toBeNull();
  });

  it("a remote host is never probed and keeps today's words; the press is not taken over", async () => {
    const r = rig();
    r.link.host = "10.0.0.5";
    r.probe.mockClear();
    r.pto.settingsChanged();
    await settle();
    expect(r.probe).not.toHaveBeenCalled();
    expect(r.pto.cellText(r.link.status)).toBeNull();
    expect(r.pto.keyDown("k", r.link, yes)).toBe(false);
    expect(r.start).not.toHaveBeenCalled();
  });

  it("while the stored settings are not known, a press is not taken over (a stored opt-out is never ignored)", async () => {
    const r = rig();
    r.settings.known = false;
    r.pto.settingsChanged();
    await settle();
    expect(r.pto.keyDown("k", r.link, yes)).toBe(false);
    expect(r.pto.cellText(r.link.status)).toBeNull();
    r.settings.known = true;
    r.pto.settingsChanged();
    await settle();
    expect(key(r.pto.cellText(r.link.status))).toBe("ptoPressToOpen");
  });

  it("the switch off: today's words and today's press, also with OBS closed", async () => {
    const r = rig();
    await settle();
    r.settings.on = false;
    r.pto.settingsChanged();
    expect(r.pto.cellText(r.link.status)).toBeNull();
    expect(r.pto.sentenceText(r.link.status)).toBeNull();
    expect(r.pto.keyDown("k", r.link, yes)).toBe(false);
    expect(r.pto.pageState()).toMatchObject({ enabled: false, available: true, why: "" });
  });
});

describe("the decision matrix", () => {
  it("OBS absent: Press to open OBS on keys, OBS isn't running on the Neo Info Bar, the press sentence on the pages", async () => {
    const r = rig();
    await settle();
    expect(r.pto.getProcessState()).toBe("absent");
    expect(key(r.pto.cellText(r.link.status))).toBe("ptoPressToOpen");
    expect(key(r.pto.cellText(r.link.status, "info"))).toBe("ptoNotRunning");
    expect(key(r.pto.sentenceText(r.link.status))).toBe("ptoSentencePress");
    // With OBS's WebSocket saved as off, too: opening OBS is the way to reach that setting.
    expect(key(r.pto.cellText({ kind: "obs_unreachable", unreachableReason: "websocket_off" }))).toBe("ptoPressToOpen");
    expect(key(r.pto.cellText({ kind: "obs_unreachable" }))).toBe("ptoPressToOpen");
  });

  it("OBS present but not answering: never Press to open OBS; 'Start OBS' becomes OBS not connected, other reasons stay", async () => {
    const r = rig({ process: "present" });
    await settle();
    expect(key(r.pto.cellText(r.link.status))).toBe("statusUnreachableShort");
    expect(key(r.pto.sentenceText(r.link.status))).toBe("ptoSentenceNotAnswering");
    expect(r.pto.cellText({ kind: "obs_unreachable", unreachableReason: "websocket_off" })).toBeNull();
    expect(r.pto.keyDown("k", r.link, yes)).toBe(false);
  });

  it("a process listing that failed is unknown: today's words, no launch (fail closed)", async () => {
    const r = rig({ process: "unknown" });
    await settle();
    expect(r.pto.cellText(r.link.status)).toBeNull();
    expect(r.pto.keyDown("k", r.link, yes)).toBe(false);
    const rejecting = rig({ probe: () => Promise.reject(new Error("tasklist")) });
    await settle();
    expect(rejecting.pto.getProcessState()).toBe("unknown");
    expect(rejecting.pto.keyDown("k", rejecting.link, yes)).toBe(false);
  });

  it("other statuses are never touched: connected, wrong password, missing plugin, version mismatch", async () => {
    const r = rig();
    await settle();
    for (const status of [{ kind: "connected" }, { kind: "wrong_password" }, { kind: "missing_plugin" }, { kind: "version_mismatch" }] as ConnectionStatusInfo[]) {
      expect(r.pto.cellText(status)).toBeNull();
      expect(r.pto.sentenceText(status)).toBeNull();
    }
    r.link.setStatus({ kind: "wrong_password" });
    expect(r.pto.keyDown("k", r.link, yes)).toBe(false);
  });

  it("a socket signed in while its first sync runs (status still unreachable) is never taken over: Panic sends then", async () => {
    const r = rig();
    await settle();
    r.link.identified = true;
    expect(r.pto.keyDown("panic", r.link, yes)).toBe(false);
    expect(r.pto.cellText(r.link.status)).toBeNull();
  });
});

describe("the gesture", () => {
  it("a key press opens OBS and is used up, with its release; the action never runs", async () => {
    const r = rig();
    await settle();
    expect(r.pto.keyDown("k", r.link, yes)).toBe(true);
    await settle();
    expect(r.start).toHaveBeenCalledOnce();
    expect(r.start).toHaveBeenCalledWith(WINDOWS_TARGET);
    expect(r.pto.getPhase()).toBe("starting");
    expect(r.pto.keyUp("k")).toBe(true);
    expect(r.pto.keyUp("k")).toBe(false);
  });

  it("an unbound control is not taken over (it draws its own words, not the press prompt)", async () => {
    const r = rig();
    await settle();
    expect(r.pto.keyDown("k", r.link, no)).toBe(false);
    expect(r.pto.dialDown("d", r.link, no)).toBe(false);
    expect(r.pto.touchTap("d", r.link, no)).toBe(false);
    expect(r.pto.dialRotate("d", r.link, no)).toBe(false);
    expect(r.start).not.toHaveBeenCalled();
  });

  it("a dial opens OBS on its release, not on its press, and only when it was not turned while held", async () => {
    const r = rig();
    await settle();
    expect(r.pto.dialDown("d", r.link, yes)).toBe(true);
    await settle();
    expect(r.start).not.toHaveBeenCalled();
    // A push-and-turn is a turn: the turn and the release are used up, nothing opens.
    expect(r.pto.dialRotate("d", r.link, yes)).toBe(true);
    expect(r.pto.dialUp("d")).toBe(true);
    await settle();
    expect(r.start).not.toHaveBeenCalled();
    expect(r.pto.dialDown("d", r.link, yes)).toBe(true);
    expect(r.pto.dialUp("d")).toBe(true);
    await settle();
    expect(r.start).toHaveBeenCalledOnce();
  });

  it("a turn alone never opens OBS: it is used up without an alert and only nudges the reconnect", async () => {
    const r = rig();
    await settle();
    const nudges = r.link.nudges;
    expect(r.pto.dialRotate("d", r.link, yes)).toBe(true);
    await settle();
    expect(r.start).not.toHaveBeenCalled();
    expect(r.link.nudges).toBe(nudges + 1);
  });

  it("a tap on the strip opens OBS", async () => {
    const r = rig();
    await settle();
    expect(r.pto.touchTap("d", r.link, yes)).toBe(true);
    await settle();
    expect(r.start).toHaveBeenCalledOnce();
  });

  it("the latch holds through a connection between press and release: the release never runs an action", async () => {
    const r = rig();
    await settle();
    expect(r.pto.dialDown("d", r.link, yes)).toBe(true);
    r.link.setStatus({ kind: "connected" });
    expect(r.pto.dialUp("d")).toBe(true);
    await settle();
    expect(r.start).not.toHaveBeenCalled();
    // The next press is the action's own.
    expect(r.pto.dialDown("d", r.link, yes)).toBe(false);
  });

  it("the latch holds when the switch is turned off while the key is held", async () => {
    const r = rig();
    await settle();
    expect(r.pto.keyDown("k", r.link, yes)).toBe(true);
    r.settings.on = false;
    r.pto.settingsChanged();
    expect(r.pto.keyUp("k")).toBe(true);
  });

  it("a control that leaves the deck forgets its latch", async () => {
    const r = rig();
    await settle();
    expect(r.pto.dialDown("d", r.link, yes)).toBe(true);
    r.pto.forget("d");
    expect(r.pto.dialUp("d")).toBe(false);
  });

  it("presses while OBS starts are used up and start nothing more, with no alert", async () => {
    const r = rig();
    await settle();
    expect(r.pto.keyDown("a", r.link, yes)).toBe(true);
    await settle();
    expect(r.pto.getPhase()).toBe("starting");
    expect(key(r.pto.cellText(r.link.status))).toBe("ptoStarting");
    expect(r.pto.keyDown("b", r.link, yes)).toBe(true);
    expect(r.pto.touchTap("c", r.link, yes)).toBe(true);
    expect(r.pto.dialDown("d", r.link, yes)).toBe(true);
    expect(r.pto.dialUp("d")).toBe(true);
    await settle();
    expect(r.start).toHaveBeenCalledOnce();
  });
});

describe("starting OBS", () => {
  it("simultaneous presses start OBS once (single flight)", async () => {
    let finishLocate: (target: ObsTarget) => void = () => {};
    const r = rig();
    await settle();
    r.locate.mockImplementation(() => new Promise((resolve) => { finishLocate = resolve; }));
    expect(r.pto.keyDown("a", r.link, yes)).toBe(true);
    expect(r.pto.keyDown("b", r.link, yes)).toBe(true);
    expect(r.pto.touchTap("c", r.link, yes)).toBe(true);
    expect(key(r.pto.cellText(r.link.status))).toBe("ptoStarting");
    finishLocate(WINDOWS_TARGET);
    await settle();
    expect(r.locate).toHaveBeenCalledOnce();
    expect(r.start).toHaveBeenCalledOnce();
  });

  it("lists the processes afresh right before starting: a stale 'absent' with OBS now running starts nothing", async () => {
    const r = rig();
    await settle();
    expect(r.pto.getProcessState()).toBe("absent");
    r.probe.mockResolvedValue("present");
    const probes = r.probe.mock.calls.length;
    expect(r.pto.keyDown("k", r.link, yes)).toBe(true);
    await settle();
    expect(r.probe.mock.calls.length).toBe(probes + 1);
    expect(r.start).not.toHaveBeenCalled();
    expect(r.pto.getPhase()).toBe("idle");
    expect(r.link.nudges).toBeGreaterThan(0);
    // The never-started Midi Fadester client is not started by a nudge.
    expect(r.other.nudges).toBe(0);
    expect(r.logs.join("\n")).toContain("already running");
  });

  it("a fresh listing that fails starts nothing and says so in the log", async () => {
    const r = rig();
    await settle();
    r.probe.mockResolvedValue("unknown");
    r.pto.keyDown("k", r.link, yes);
    await settle();
    expect(r.start).not.toHaveBeenCalled();
    expect(r.pto.getPhase()).toBe("idle");
    expect(r.logs.join("\n")).toContain("could not tell");
  });

  it("checks again after each wait: the switch turned off, or another host, during the check starts nothing", async () => {
    for (const change of ["switch", "host", "connected"] as const) {
      let finishProbe: (state: ObsProcessState) => void = () => {};
      const r = rig();
      await settle();
      r.probe.mockImplementation(() => new Promise((resolve) => { finishProbe = resolve; }));
      r.pto.keyDown("k", r.link, yes);
      await settle();
      if (change === "switch") r.settings.on = false;
      if (change === "host") r.link.host = "192.168.0.9";
      if (change === "connected") r.link.setStatus({ kind: "connected" });
      finishProbe("absent");
      await settle();
      expect(r.start, change).not.toHaveBeenCalled();
      expect(r.pto.getPhase(), change).toBe("idle");
    }
  });

  it("OBS not found: the keys say so, the page says what to do, and the next press tries again", async () => {
    const r = rig();
    await settle();
    r.locate.mockResolvedValue(null);
    r.pto.keyDown("k", r.link, yes);
    await settle();
    expect(r.pto.getPhase()).toBe("not_found");
    expect(key(r.pto.cellText(r.link.status))).toBe("ptoNotFound");
    expect(key(r.pto.cellText(r.link.status, "info"))).toBe("ptoNotFound");
    expect(key(r.pto.sentenceText(r.link.status))).toBe("ptoSentenceNotFound");
    expect(r.pto.pageState().phase).toBe("not_found");
    expect(r.start).not.toHaveBeenCalled();
    r.locate.mockResolvedValue(WINDOWS_TARGET);
    expect(r.pto.keyDown("k2", r.link, yes)).toBe(true);
    await settle();
    expect(r.start).toHaveBeenCalledOnce();
  });

  it("'not found' is never claimed for an inconclusive listing", async () => {
    const r = rig();
    await settle();
    r.locate.mockResolvedValue(null);
    r.probe.mockResolvedValue("unknown");
    r.pto.keyDown("k", r.link, yes);
    await settle();
    expect(r.pto.getPhase()).toBe("idle");
    expect(r.pto.cellText(r.link.status)).toBeNull();
  });

  it("a start that fails says Couldn't open OBS, logs once with the code, and the next press tries again", async () => {
    const r = rig();
    await settle();
    r.start.mockResolvedValueOnce({ kind: "failed", detail: "EACCES" });
    r.pto.keyDown("k", r.link, yes);
    await settle();
    expect(r.pto.getPhase()).toBe("launch_failed");
    expect(key(r.pto.cellText(r.link.status))).toBe("ptoOpenFailed");
    expect(key(r.pto.sentenceText(r.link.status))).toBe("ptoSentenceOpenFailed");
    expect(r.logs.filter((line) => line.includes("EACCES"))).toHaveLength(1);
    r.pto.keyDown("k", r.link, yes);
    await settle();
    expect(r.start).toHaveBeenCalledTimes(2);
    expect(r.pto.getPhase()).toBe("starting");
  });

  it("a launcher that throws is a failed start, not a crash", async () => {
    const r = rig();
    await settle();
    r.start.mockRejectedValueOnce(new Error("boom"));
    r.pto.keyDown("k", r.link, yes);
    await settle();
    expect(r.pto.getPhase()).toBe("launch_failed");
  });

  it("while starting, every running client is asked to reconnect often; OBS answering ends it", async () => {
    const r = rig({ nudgeMs: 1500 });
    await settle();
    r.pto.keyDown("k", r.link, yes);
    await settle();
    const before = r.link.nudges;
    await vi.advanceTimersByTimeAsync(4600);
    expect(r.link.nudges).toBeGreaterThanOrEqual(before + 3);
    expect(r.other.nudges).toBe(0);
    r.link.setStatus({ kind: "connected" });
    expect(r.pto.getPhase()).toBe("idle");
    const after = r.link.nudges;
    await vi.advanceTimersByTimeAsync(6000);
    expect(r.link.nudges).toBe(after);
  });

  it("a client that answers with another status (wrong password) also ends the start: its own guidance shows", async () => {
    const r = rig();
    await settle();
    r.pto.keyDown("k", r.link, yes);
    await settle();
    r.link.setStatus({ kind: "wrong_password" });
    expect(r.pto.getPhase()).toBe("idle");
    expect(r.pto.cellText(r.link.status)).toBeNull();
  });

  it("the same status again (a failed reconnect try) lists nothing and redraws nothing; a real change does both", async () => {
    const r = rig();
    await settle();
    r.probe.mockClear();
    const drawn = r.changes();
    for (let i = 0; i < 5; i++) r.link.setStatus({ kind: "obs_unreachable", unreachableReason: "obs_not_running" });
    await settle();
    expect(r.probe).not.toHaveBeenCalled();
    expect(r.changes()).toBe(drawn);
    r.link.setStatus({ kind: "obs_unreachable", unreachableReason: "websocket_off" });
    await settle();
    expect(r.probe).toHaveBeenCalledTimes(1);
    expect(r.changes()).toBeGreaterThan(drawn);
  });

  it("after 60 s without an answer, a fresh listing decides: OBS running (a dialog, WebSocket off) gives today's guidance", async () => {
    const r = rig();
    await settle();
    r.pto.keyDown("k", r.link, yes);
    await settle();
    r.probe.mockResolvedValue("present");
    await vi.advanceTimersByTimeAsync(59000);
    expect(r.pto.getPhase()).toBe("starting");
    await vi.advanceTimersByTimeAsync(1500);
    expect(r.pto.getPhase()).toBe("idle");
    expect(key(r.pto.cellText(r.link.status))).toBe("statusUnreachableShort");
    expect(r.pto.cellText({ kind: "obs_unreachable", unreachableReason: "websocket_off" })).toBeNull();
    expect(r.pto.keyDown("k", r.link, yes)).toBe(false);
  });

  it("after 60 s with OBS gone, the press comes back; a user who closed OBS can reopen it at once (no cooldown)", async () => {
    const r = rig();
    await settle();
    r.pto.keyDown("k", r.link, yes);
    await settle();
    await vi.advanceTimersByTimeAsync(60500);
    expect(key(r.pto.cellText(r.link.status))).toBe("ptoPressToOpen");
    // Opened, connected, then closed: the next press opens OBS again without waiting.
    r.pto.keyDown("k", r.link, yes);
    await settle();
    r.link.setStatus({ kind: "connected" });
    r.link.setStatus({ kind: "obs_unreachable", unreachableReason: "obs_not_running" });
    await settle();
    expect(r.pto.getProcessState()).toBe("absent");
    expect(r.pto.keyDown("k", r.link, yes)).toBe(true);
    await settle();
    expect(r.start).toHaveBeenCalledTimes(3);
  });

  it("OBS connecting clears not found and couldn't open", async () => {
    const r = rig();
    await settle();
    r.locate.mockResolvedValue(null);
    r.pto.keyDown("k", r.link, yes);
    await settle();
    expect(r.pto.getPhase()).toBe("not_found");
    r.link.setStatus({ kind: "connected" });
    expect(r.pto.getPhase()).toBe("idle");
    expect(r.pto.getProcessState()).toBe("present");
  });

  it("refreshes the process state while OBS is unreachable, and stops once OBS answers", async () => {
    const r = rig({ pollMs: 4000 });
    await settle();
    const probes = r.probe.mock.calls.length;
    await vi.advanceTimersByTimeAsync(8100);
    expect(r.probe.mock.calls.length).toBeGreaterThanOrEqual(probes + 2);
    r.link.setStatus({ kind: "connected" });
    const after = r.probe.mock.calls.length;
    await vi.advanceTimersByTimeAsync(12000);
    expect(r.probe.mock.calls.length).toBe(after);
  });

  it("tells its listeners when what the controls draw changes", async () => {
    const r = rig();
    await settle();
    const before = r.changes();
    r.pto.keyDown("k", r.link, yes);
    await settle();
    expect(r.changes()).toBeGreaterThan(before);
  });
});
