// SPDX-License-Identifier: GPL-2.0-or-later
/**
 * Press a key to open OBS when it isn't running (press-to-open-obs design v2). One coordinator for the whole plugin
 * process: both OBS clients register with it, every Fadester for OBS action asks it first on each press, dial or tap
 * event, and the settings pages read their status line and switch from it.
 *
 * Active only when the switch is on, the stored settings are known, every OBS client's host is this computer, and the
 * system is Windows or macOS. Otherwise every control behaves as before (1.5.x): today's words, today's reconnect nudge
 * and alert on a press.
 *
 * A press that opens OBS only opens OBS: the gesture (down, up, a turn while held) is used up and the control's action
 * never runs. A dial turn never opens OBS. Before starting OBS the coordinator always lists the processes afresh, and
 * starts only on a fresh `absent`; launches are single-flight. It never closes, kills, restarts or focuses OBS, and it
 * writes nothing to OBS (the T-bar safety contract's reconnect rules run unchanged once OBS connects).
 */
import type { ConnectionStatusInfo } from "../../packages/streamdeck-fadester-shared/src/types.js";
import { isLoopbackObsHost } from "../../packages/streamdeck-fadester-shared/src/obs/obs-websocket-config.js";
import { LocalText, Translate, ownText, wordText } from "../../packages/streamdeck-fadester-shared/src/i18n.js";
import { statusCellReason, statusSentence } from "../../packages/streamdeck-fadester-shared/src/status-text.js";
import type { ObsProcessState } from "./obs-process.js";
import type { ObsLauncher } from "./obs-launcher.js";

/** What the coordinator needs from an OBS client (DirectObsClient, FadesterClient, or a fake). */
export interface ObsLink {
  getStatus(): ConnectionStatusInfo;
  getSettings(): { host: string };
  isConnected(): boolean;
  isIdentified(): boolean;
  /** False for a client that was never started (the Midi Fadester client with no Midi Fadester control in use). */
  isRunning?(): boolean;
  nudgeReconnect(minIntervalMs?: number, now?: number): boolean;
  on(event: "statusChanged", listener: () => void): unknown;
  off(event: "statusChanged", listener: () => void): unknown;
}

/** A client, or how to get it (resolved only while the feature is active). */
export type ObsLinkSource = ObsLink | (() => ObsLink);

function resolveLink(source: ObsLinkSource): ObsLink {
  return typeof source === "function" ? source() : source;
}

export type PressToOpenPhase = "idle" | "checking" | "starting" | "not_found" | "launch_failed";

/** Why the switch is not in use here, for the settings page; "" when it is. */
export type PressToOpenUnavailable = "" | "remote" | "unsupported";

export interface PressToOpenPageState {
  /** The switch as stored (on unless turned off). */
  enabled: boolean;
  /** It can work here: Windows or macOS, and OBS on this computer. */
  available: boolean;
  why: PressToOpenUnavailable;
  /** Where a launch stands ("idle" while the feature is not active). */
  phase: PressToOpenPhase;
}

export interface PressToOpenOptions {
  links: readonly ObsLink[];
  launcher: ObsLauncher;
  /** One fresh, uncached process listing. */
  probe(): Promise<ObsProcessState>;
  /** The stored settings are known (GlobalSettingsStore.isKnown). */
  settingsKnown(): boolean;
  /** The switch's value (pressToOpenObsSetting of the stored settings). */
  switchOn(): boolean;
  platform: NodeJS.Platform;
  log?(message: string): void;
  /** How often the display's process state is refreshed while OBS is unreachable. */
  pollMs?: number;
  /** The slower refresh once the answer stayed the same a few times (snaps back on any press, status or setting). */
  slowPollMs?: number;
  /** How long "Starting OBS…" lasts at most before the state is checked again. */
  startingMs?: number;
  /** How often every running client is asked to reconnect while OBS starts. */
  nudgeMs?: number;
}

export const DEFAULT_POLL_MS = 4000;
export const DEFAULT_SLOW_POLL_MS = 10000;
/** Equal answers in a row after which the refresh slows down. */
export const POLLS_BEFORE_SLOW = 3;
/**
 * The slow refresh is never slower than this: "Press to open OBS" is the absent state itself, so an OBS started by
 * hand shows its true words within about 10 s at worst (a control coming into view lists at once).
 */
export const MAX_SLOW_POLL_MS = 10000;
export const DEFAULT_STARTING_MS = 60000;
export const DEFAULT_NUDGE_MS = 1500;

/**
 * How a control's surface draws a press-to-open state: a pressable control, the Neo Info Bar (no press), or the large
 * 18 px state line of the meter and Tape Deck dials (pressable; "Couldn't open OBS" in its short form there, where a
 * language's full form does not fit: French).
 */
export type PressToOpenSurface = "press" | "info" | "large";

type SurfaceState = "press" | "busy" | "none";

interface Latch {
  link: ObsLink;
  dial: boolean;
  turned: boolean;
}

export class PressToOpenObs {
  private options: Required<Omit<PressToOpenOptions, "log">> & Pick<PressToOpenOptions, "log"> | null = null;
  private phase: PressToOpenPhase = "idle";
  private processState: ObsProcessState = "unknown";
  private probing: Promise<void> | null = null;
  /**
   * Counts the events that make a process listing out of date (OBS answered, the feature went inactive, the settings
   * changed): a listing that started before one of them never overwrites what is known since.
   */
  private generation = 0;
  /** The generation the listing now running started in. */
  private probingGeneration = -1;
  /** Counts the starts: a timeout belongs to the start that set it, never to a later one. */
  private startingId = 0;
  private inFlight = false;
  private pollTimer: ReturnType<typeof setTimeout> | null = null;
  /** Equal process answers in a row while polling (the refresh slows down after a few). */
  private steadyPolls = 0;
  /** The switch and the clients' hosts last seen by settingsChanged (a not-found state ends only when these change). */
  private settingsKey = "";
  private nudgeTimer: ReturnType<typeof setInterval> | null = null;
  private startingTimer: ReturnType<typeof setTimeout> | null = null;
  private readonly latches = new Map<string, Latch>();
  private readonly listeners = new Set<() => void>();
  /** The clients' state last acted on by linkStatusChanged (currentLinkKey). */
  private linkKey = "";
  private readonly onLinkStatus = (): void => this.linkStatusChanged();

  /** Wires the coordinator to the plugin's clients and system access. Until then it is never active. */
  public configure(options: PressToOpenOptions): void {
    this.reset();
    this.options = {
      pollMs: DEFAULT_POLL_MS,
      slowPollMs: DEFAULT_SLOW_POLL_MS,
      startingMs: DEFAULT_STARTING_MS,
      nudgeMs: DEFAULT_NUDGE_MS,
      ...options
    };
    for (const link of options.links) link.on("statusChanged", this.onLinkStatus);
    this.settingsChanged();
  }

  /** Back to unconfigured (tests). */
  public reset(): void {
    if (this.options) for (const link of this.options.links) link.off("statusChanged", this.onLinkStatus);
    this.stopStarting();
    this.stopPolling();
    this.options = null;
    this.phase = "idle";
    this.processState = "unknown";
    this.probing = null;
    this.inFlight = false;
    this.steadyPolls = 0;
    this.settingsKey = "";
    this.linkKey = "";
    this.startingId = 0;
    this.latches.clear();
  }

  /** Called after any change the controls should be drawn again for; returns the unsubscribe. */
  public onChange(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  public getPhase(): PressToOpenPhase {
    return this.phase;
  }

  public getProcessState(): ObsProcessState {
    return this.processState;
  }

  /** Windows or macOS (Linux is disabled for 1.6.0). */
  private supported(): boolean {
    const platform = this.options?.platform;
    return platform === "win32" || platform === "darwin";
  }

  private allLoopback(): boolean {
    const links = this.options?.links ?? [];
    return links.length > 0 && links.every((link) => isLoopbackObsHost(link.getSettings().host));
  }

  /** Switch on, settings known, OBS on this computer, a supported system. */
  public isActive(): boolean {
    const options = this.options;
    if (!options) return false;
    return options.settingsKnown() && options.switchOn() && this.supported() && this.allLoopback();
  }

  /** The switch for the settings pages. */
  public pageState(): PressToOpenPageState {
    const enabled = this.options ? this.options.switchOn() : true;
    const why: PressToOpenUnavailable = !this.supported() ? "unsupported" : !this.allLoopback() ? "remote" : "";
    return { enabled, available: why === "", why, phase: this.isActive() ? this.phase : "idle" };
  }

  /**
   * OBS answers some client: connected, identified while its first sync runs, or a running client with any status but
   * unreachable (a wrong password, a missing Midi Fadester: OBS itself is there).
   */
  private obsAnswers(): boolean {
    return (this.options?.links ?? []).some((link) =>
      link.isConnected() || link.isIdentified() || (this.isRunning(link) && link.getStatus().kind !== "obs_unreachable"));
  }

  private isRunning(link: ObsLink): boolean {
    return link.isRunning?.() ?? true;
  }

  private surfaceState(link: ObsLink): SurfaceState {
    if (!this.isActive() || link.getStatus().kind !== "obs_unreachable" || this.obsAnswers()) return "none";
    if (this.phase === "checking" || this.phase === "starting") return "busy";
    if (this.phase === "not_found" || this.phase === "launch_failed") return "press";
    return this.processState === "absent" ? "press" : "none";
  }

  /**
   * What a control draws in place of today's short status, or null for today's. The Neo Info Bar (no press) says
   * OBS isn't running where a key says to press.
   */
  public cellText(status: ConnectionStatusInfo, surface: PressToOpenSurface = "press"): LocalText | null {
    if (!this.isActive() || status.kind !== "obs_unreachable" || this.obsAnswers()) return null;
    switch (this.phase) {
      case "checking":
      case "starting":
        return ownText("ptoStarting");
      case "not_found":
        return ownText("ptoNotFound");
      case "launch_failed":
        return ownText(surface === "large" ? "ptoOpenFailedShort" : "ptoOpenFailed");
      default:
        break;
    }
    if (this.processState === "absent") return ownText(surface === "info" ? "ptoNotRunning" : "ptoPressToOpen");
    // OBS runs but does not answer: "Start OBS" would be untrue.
    if (this.processState === "present" && status.unreachableReason === "obs_not_running") return ownText("statusUnreachableShort");
    return null;
  }

  /** The settings pages' status sentence in place of today's, or null for today's. */
  public sentenceText(status: ConnectionStatusInfo): LocalText | null {
    if (!this.isActive() || status.kind !== "obs_unreachable" || this.obsAnswers()) return null;
    switch (this.phase) {
      case "checking":
      case "starting":
        return ownText("ptoSentenceStarting");
      case "not_found":
        return ownText("ptoSentenceNotFound");
      case "launch_failed":
        return ownText("ptoSentenceOpenFailed");
      default:
        break;
    }
    if (this.processState === "absent") return ownText("ptoSentencePress");
    if (this.processState === "present" && status.unreachableReason === "obs_not_running") return ownText("ptoSentenceNotAnswering");
    return null;
  }

  // ------------------------------------------------------------------ the gesture

  /** A key went down. True: the press is used up (it opens OBS, or OBS is starting); the action must not run. */
  public keyDown(context: string, source: ObsLinkSource, takesPart: () => boolean): boolean {
    if (!this.isActive() || !takesPart()) return false;
    this.touched();
    const link = resolveLink(source);
    const state = this.surfaceState(link);
    if (state === "none") return false;
    this.latches.set(context, { link, dial: false, turned: false });
    if (state === "press") void this.requestLaunch();
    return true;
  }

  /** A key came up. True when its down was used up here: the release is used up too. */
  public keyUp(context: string): boolean {
    return this.latches.delete(context);
  }

  /** A dial went down: latched, nothing starts until it comes up unturned. */
  public dialDown(context: string, source: ObsLinkSource, takesPart: () => boolean): boolean {
    if (!this.isActive() || !takesPart()) return false;
    this.touched();
    const link = resolveLink(source);
    if (this.surfaceState(link) === "none") return false;
    this.latches.set(context, { link, dial: true, turned: false });
    return true;
  }

  /**
   * A dial turned. A turn while a latched press is held is used up (and makes it a push-and-turn); a turn while the
   * control draws a press-to-open state is used up without an alert and only nudges the reconnect. Never opens OBS.
   */
  public dialRotate(context: string, source: ObsLinkSource, takesPart: () => boolean): boolean {
    const latch = this.latches.get(context);
    if (latch) {
      latch.turned = true;
      return true;
    }
    if (!this.isActive() || !takesPart()) return false;
    this.touched();
    const link = resolveLink(source);
    if (this.surfaceState(link) === "none") return false;
    if (this.isRunning(link)) link.nudgeReconnect(2000);
    this.refreshProcess();
    return true;
  }

  /** A dial came up. True when its down was used up here; it opens OBS when it was not turned meanwhile. */
  public dialUp(context: string): boolean {
    const latch = this.latches.get(context);
    if (!latch) return false;
    this.latches.delete(context);
    if (latch.dial && !latch.turned && this.surfaceState(latch.link) === "press") void this.requestLaunch();
    return true;
  }

  /** A tap on the Stream Deck + strip. True when used up (it opens OBS, or OBS is starting). */
  public touchTap(_context: string, source: ObsLinkSource, takesPart: () => boolean): boolean {
    if (!this.isActive() || !takesPart()) return false;
    this.touched();
    const state = this.surfaceState(resolveLink(source));
    if (state === "none") return false;
    if (state === "press") void this.requestLaunch();
    return true;
  }

  /** Someone used a control: the slowed refresh of the process state goes back to its quick pace. */
  private touched(): void {
    if (this.steadyPolls === 0) return;
    this.steadyPolls = 0;
    this.restartPolling();
  }

  /**
   * A control came into view (willAppear: a page or profile change, a new key): its words must be true now, so the
   * process state is listed again at once and the refresh goes back to its quick pace.
   */
  public controlAppeared(): void {
    if (!this.isActive()) return;
    this.steadyPolls = 0;
    this.restartPolling();
    this.refreshProcess();
  }

  /** The control left the deck: a latched press is forgotten. */
  public forget(context: string): void {
    this.latches.delete(context);
  }

  // ------------------------------------------------------------------ state changes

  /** What a not-found or couldn't-open state depends on: the switch, the stored settings being known, the hosts. */
  private currentSettingsKey(): string {
    const options = this.options;
    if (!options) return "";
    return JSON.stringify([options.switchOn(), options.settingsKnown(), options.links.map((link) => link.getSettings().host)]);
  }

  /**
   * The stored settings may have changed (read late, sent by Stream Deck, the switch, a connection save). Not found
   * and couldn't open end only when the switch or a host really changed, not on another key's save (the language).
   */
  public settingsChanged(): void {
    const key = this.currentSettingsKey();
    const changed = key !== this.settingsKey;
    this.settingsKey = key;
    // Everything below acts on the clients as they are now: the same status again afterwards changes nothing.
    this.linkKey = this.currentLinkKey();
    this.generation++;
    if (!this.isActive()) {
      this.goInactive();
      this.emit();
      return;
    }
    if (changed && (this.phase === "not_found" || this.phase === "launch_failed")) this.phase = "idle";
    this.steadyPolls = 0;
    this.restartPolling();
    this.refreshProcess();
    this.emit();
  }

  /**
   * Not active any more (switch off, OBS on another computer, settings not known): no timers, no polling, no state.
   * The process state goes back to unknown, so a return to this computer shows today's words until a fresh listing.
   */
  private goInactive(): void {
    this.generation++;
    this.stopPolling();
    this.processState = "unknown";
    this.steadyPolls = 0;
    if (this.phase !== "idle" && !this.inFlight) {
      this.stopStarting();
      this.phase = "idle";
    }
  }

  /** What a status event can change here: active or not, and each client's running, signed-in and status words. */
  private currentLinkKey(): string {
    const links = this.options?.links ?? [];
    return JSON.stringify([this.isActive(), links.map((link) => {
      const status = link.getStatus();
      return [this.isRunning(link), link.isConnected(), link.isIdentified(), status.kind, status.unreachableReason ?? ""];
    })]);
  }

  private linkStatusChanged(): void {
    // The same status again (a reconnect try that failed the same way): nothing to redraw, and the poll timer lists
    // the processes at its own pace, slowing down as before.
    const key = this.currentLinkKey();
    if (key === this.linkKey) return;
    this.linkKey = key;
    this.generation++;
    if (!this.isActive()) {
      // First: an OBS on another computer that answers says nothing about this computer's processes.
      this.goInactive();
    } else if (this.obsAnswers()) {
      // OBS answered: whatever was going on is over, and OBS is running.
      this.stopStarting();
      if (this.phase !== "checking") this.phase = "idle";
      this.processState = "present";
    } else if (this.phase === "idle" || this.phase === "not_found" || this.phase === "launch_failed") {
      this.refreshProcess();
    }
    this.steadyPolls = 0;
    this.restartPolling();
    this.emit();
  }

  private emit(): void {
    for (const listener of [...this.listeners]) {
      try {
        listener();
      } catch {
        // one listener's failure is not the coordinator's
      }
    }
  }

  private setPhase(next: PressToOpenPhase): void {
    if (this.phase === next) return;
    this.phase = next;
    this.syncPolling();
    this.emit();
  }

  private setProcessState(next: ObsProcessState): void {
    // An OBS that appears (started by hand, a portable copy) ends "not found" and "couldn't open": the keys then
    // show the usual guidance for a running OBS (OBS not connected, Turn on OBS WebSocket).
    const clears = next === "present" && (this.phase === "not_found" || this.phase === "launch_failed");
    if (this.processState === next && !clears) {
      this.steadyPolls++;
      return;
    }
    this.steadyPolls = 0;
    this.processState = next;
    if (clears) {
      this.phase = "idle";
      this.restartPolling();
    }
    this.emit();
  }

  private async freshProbe(): Promise<ObsProcessState> {
    try {
      return await this.options!.probe();
    } catch {
      return "unknown";
    }
  }

  /** Refreshes the display's process state (one listing at a time). */
  public refreshProcess(): void {
    // While a launch checks or OBS starts, the launch's and the timeout's own fresh listings decide.
    if (!this.stillAllowed() || this.inFlight || this.phase === "checking" || this.phase === "starting") return;
    // A listing from before the last change is left to finish, but a new one is started in its place.
    if (this.probing && this.probingGeneration === this.generation) return;
    const generation = this.generation;
    this.probingGeneration = generation;
    let probing: Promise<void> | null = null;
    probing = (async () => {
      const state = await this.freshProbe();
      if (this.probing === probing) this.probing = null;
      // Nothing changed meanwhile (OBS answering, the switch, the host), and no launch has its own fresh answer.
      if (generation === this.generation && !this.inFlight && this.stillAllowed()) this.setProcessState(state);
    })();
    this.probing = probing;
  }

  private wantsPolling(): boolean {
    if (!this.options || !this.isActive() || this.obsAnswers()) return false;
    if (this.phase === "checking" || this.phase === "starting") return false;
    return this.options.links.some((link) => this.isRunning(link) && link.getStatus().kind === "obs_unreachable");
  }

  /** Starts the refresh when wanted and none runs; stops it when not wanted. */
  private syncPolling(): void {
    if (!this.wantsPolling()) {
      this.stopPolling();
      return;
    }
    if (!this.pollTimer) this.schedulePoll();
  }

  /** The refresh starts again at its quick pace (after a press, a status change or a setting). */
  private restartPolling(): void {
    this.stopPolling();
    this.syncPolling();
  }

  /**
   * One refresh after a delay: quick at first, slower once the answer stayed the same a few times, so a closed OBS
   * does not mean a process listing every 4 s for hours.
   */
  private schedulePoll(): void {
    const options = this.options!;
    const delay = this.steadyPolls >= POLLS_BEFORE_SLOW ? Math.min(options.slowPollMs, MAX_SLOW_POLL_MS) : options.pollMs;
    this.pollTimer = setTimeout(() => {
      this.pollTimer = null;
      if (!this.wantsPolling()) return;
      this.refreshProcess();
      this.schedulePoll();
    }, delay);
    this.pollTimer.unref?.();
  }

  private stopPolling(): void {
    if (this.pollTimer) clearTimeout(this.pollTimer);
    this.pollTimer = null;
  }

  /** Still allowed to start OBS after waiting on something: active, and no client signed in. */
  private stillAllowed(): boolean {
    return this.isActive() && !this.obsAnswers();
  }

  private nudgeRunningLinks(minIntervalMs = 1000): void {
    for (const link of this.options?.links ?? []) {
      if (this.isRunning(link)) link.nudgeReconnect(minIntervalMs);
    }
  }

  /**
   * Opens OBS, single-flight: find it, list the processes afresh, check again that it may still start, start it.
   * Only a fresh `absent` starts OBS; `present` reconnects, `unknown` does nothing (both logged).
   */
  public async requestLaunch(): Promise<void> {
    const options = this.options;
    if (!options || this.inFlight || this.phase === "checking" || this.phase === "starting") return;
    this.inFlight = true;
    this.setPhase("checking");
    try {
      const target = await options.launcher.locate().catch(() => null);
      if (!this.stillAllowed()) {
        this.setPhase("idle");
        return;
      }
      const fresh = await this.freshProbe();
      // Checked before the answer is kept: a listing from before a change (switch off, another host, OBS answering)
      // must not overwrite what is known since.
      if (!this.stillAllowed()) {
        this.setPhase("idle");
        return;
      }
      // The launch's listing is the newest: any display listing still out started before it and is dropped.
      this.generation++;
      this.processState = fresh;
      if (fresh === "present") {
        options.log?.("Open OBS: OBS is already running; not started again");
        this.nudgeRunningLinks();
        this.setPhase("idle");
        return;
      }
      if (fresh === "unknown") {
        options.log?.("Open OBS: could not tell whether OBS is running; not started");
        this.setPhase("idle");
        return;
      }
      if (!target) {
        options.log?.("Open OBS: OBS was not found");
        this.setPhase("not_found");
        return;
      }
      const result = await options.launcher.start(target).catch((error: unknown): { kind: "failed"; detail: string } =>
        ({ kind: "failed", detail: error instanceof Error ? error.message : String(error) }));
      // The start took a while (macOS `open` up to 10 s): the switch, the host or OBS itself may have changed meanwhile.
      if (!this.stillAllowed()) {
        options.log?.(`Open OBS: ${result.kind === "started" ? "started, but" : "start ended;"} the settings or OBS changed meanwhile`);
        this.setPhase("idle");
        return;
      }
      if (result.kind === "not_found") {
        options.log?.("Open OBS: OBS was not found");
        this.setPhase("not_found");
        return;
      }
      if (result.kind === "failed") {
        options.log?.(`Open OBS: could not start ${target.kind === "windows" ? target.exe : target.bundleId} (${result.detail})`);
        this.setPhase("launch_failed");
        return;
      }
      options.log?.(result.possibly ? "Open OBS: possibly started (open ran out of time; it may still be opening OBS)" : "Open OBS: started");
      this.beginStarting();
    } finally {
      this.inFlight = false;
      this.syncPolling();
    }
  }

  private beginStarting(): void {
    const options = this.options!;
    this.stopStarting();
    this.setPhase("starting");
    // OBS opens its WebSocket some seconds after it starts: ask every running client to reconnect often meanwhile,
    // instead of waiting out a backoff of up to 10 s.
    this.nudgeRunningLinks();
    this.nudgeTimer = setInterval(() => this.nudgeRunningLinks(), options.nudgeMs);
    this.nudgeTimer.unref?.();
    const id = ++this.startingId;
    this.startingTimer = setTimeout(() => void this.startingTimedOut(id), options.startingMs);
    this.startingTimer.unref?.();
  }

  private stopStarting(): void {
    if (this.nudgeTimer) clearInterval(this.nudgeTimer);
    if (this.startingTimer) clearTimeout(this.startingTimer);
    this.nudgeTimer = null;
    this.startingTimer = null;
  }

  /**
   * OBS did not answer in time. A fresh listing decides what the keys say: OBS running (a dialog on screen, its
   * WebSocket off) gives today's guidance, never "Press to open OBS"; OBS gone gives the press again.
   */
  private async startingTimedOut(id: number): Promise<void> {
    if (id !== this.startingId || this.phase !== "starting") return;
    this.stopStarting();
    const fresh = await this.freshProbe();
    // Another start began meanwhile (OBS connected, closed, and was opened again): this timeout is not its.
    if (id !== this.startingId || this.phase !== "starting") return;
    if (this.stillAllowed()) {
      this.generation++;
      this.processState = fresh;
    }
    this.setPhase("idle");
  }
}

/** The plugin's one coordinator (configured in plugin.ts; inactive until then, so tests and other hosts see 1.5.x). */
export const pressToOpenObs = new PressToOpenObs();

/** A control's short status: the press-to-open word when one applies, else today's (statusCellReason). */
export function obsCellReason(status: ConnectionStatusInfo, t: Translate, surface: PressToOpenSurface = "press"): string {
  const text = pressToOpenObs.cellText(status, surface);
  return text ? wordText(text, t) : statusCellReason(status, t);
}

/** The press-to-open word alone, "" when none applies (for renderers that word the status themselves). */
export function pressToOpenReason(status: ConnectionStatusInfo, t: Translate, surface: PressToOpenSurface = "press"): string {
  const text = pressToOpenObs.cellText(status, surface);
  return text ? wordText(text, t) : "";
}

/** The settings pages' status sentence: the press-to-open sentence when one applies, else today's (statusSentence). */
export function obsStatusSentence(status: ConnectionStatusInfo, t: Translate): string {
  const text = pressToOpenObs.sentenceText(status);
  return text ? wordText(text, t) : statusSentence(status, t);
}
