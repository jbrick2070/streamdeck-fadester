// SPDX-License-Identifier: GPL-2.0-or-later
import { isObsVendorMissingError } from "../../packages/streamdeck-fadester-shared/src/obs/obs-vendor-client.js";
import { monotonicNow } from "../../packages/streamdeck-fadester-shared/src/cell-rate-limiter.js";
import { isRunningInOpenDeck } from "../opendeck/starter.js";
import { pluginVersion } from "../pi/plugin-version.js";

/**
 * Presence (Midi Fadester docs/SCRIPTING.md, "Presence"): while a connection to OBS is up, Fadester for OBS tells
 * Midi Fadester every 5 s that it is there, so the Fadester Desk dock can say "Stream Deck connected" and does not
 * warn about a missing MIDI controller. It is about the app, not hardware: no device plugged in still says hello.
 *
 * Quiet by design: the reply is not read, a failure is ignored without a log or a status, and nothing is retried
 * sooner. When Midi Fadester is missing or too old to know the request, the hellos pause for a minute. Nothing is sent
 * on disconnect.
 */

export const PRESENCE_VENDOR_NAME = "midi-fadester";
export const PRESENCE_REQUEST_TYPE = "presence";
/**
 * The hello counts for 20 s but is sent every 5 s: the contract's cadence is ttlMs / 2, and a declared TTL of four
 * intervals means one or two late hellos (a busy OBS, a slow answer) never make the dock drop the line. The same
 * numbers as Fadester Companion (tourbox/bridge/Presence.cs).
 */
export const PRESENCE_TTL_MS = 20_000;
export const PRESENCE_INTERVAL_MS = 5_000;
/** After "no such vendor / request" (Midi Fadester missing or 1.5.1 and older): one quiet try a minute. */
export const PRESENCE_MISSING_BACKOFF_MS = 60_000;

export type PresenceApp = "streamdeck" | "opendeck" | "companion";

export interface PresenceRequestData {
  app: PresenceApp;
  version?: string;
  ttlMs: number;
}

/** The part of an OBS connection a sender needs (ObsVendorClient has all of it). */
export interface PresenceConnection {
  on(event: "statusChanged", listener: (status: { kind: string }) => void): unknown;
  off?(event: "statusChanged", listener: (status: { kind: string }) => void): unknown;
  getStatus(): { kind: string };
  isIdentified(): boolean;
  callNamedVendor<T>(vendorName: string, requestType: string, requestData?: Record<string, unknown>): Promise<T>;
}

/** A connection whose OBS address can be compared with another's. */
export interface PresenceEndpoint extends PresenceConnection {
  getSettings(): { host: string };
  getActivePort(): number;
}

export interface PresenceTimers {
  setInterval(fn: () => void, ms: number): unknown;
  clearInterval(handle: unknown): void;
  now(): number;
}

const realTimers: PresenceTimers = {
  setInterval(fn, ms) {
    const handle = setInterval(fn, ms);
    // Presence never keeps the plugin's process alive.
    handle.unref?.();
    return handle;
  },
  clearInterval(handle) {
    clearInterval(handle as ReturnType<typeof setInterval>);
  },
  // Monotonic: a clock set back during the minute's pause never stretches it.
  now: monotonicNow
};

export interface PresenceSenderOptions {
  ttlMs?: number;
  intervalMs?: number;
  timers?: PresenceTimers;
  /** A tick is skipped while this says so (another connection to the same OBS already says hello). */
  skip?: () => boolean;
}

/** The hello this app sends: `app` exactly as the contract names it, `version` only when known. */
export function presenceRequestData(app: PresenceApp, version: string, ttlMs = PRESENCE_TTL_MS): PresenceRequestData {
  return { app, ...(version ? { version } : {}), ttlMs };
}

/** Fadester for OBS in OpenDeck says "opendeck"; in the Stream Deck app, "streamdeck". */
export function presenceAppForPlugin(isOpenDeck: boolean): PresenceApp {
  return isOpenDeck ? "opendeck" : "streamdeck";
}

/**
 * One sender per OBS connection. It starts when the connection turns connected (one hello at once, then one every
 * 5 s) and stops when it is anything else; a reconnect never leaves two timers running. Which app it is, is worked
 * out again on each connect.
 */
export class PresenceSender {
  private timer: unknown = null;
  private inFlight = false;
  /** Counts connections: an answer from an earlier one never changes this one's state. */
  private generation = 0;
  private stopped = false;
  private app: PresenceApp | null = null;
  private quietUntil = 0;
  private readonly ttlMs: number;
  private readonly intervalMs: number;
  private readonly timers: PresenceTimers;
  private readonly skip: () => boolean;

  public constructor(
    private readonly connection: PresenceConnection,
    private readonly appNow: () => PresenceApp,
    private readonly version: () => string,
    options: PresenceSenderOptions = {}
  ) {
    this.ttlMs = options.ttlMs ?? PRESENCE_TTL_MS;
    this.intervalMs = options.intervalMs ?? PRESENCE_INTERVAL_MS;
    this.timers = options.timers ?? realTimers;
    this.skip = options.skip ?? (() => false);
    connection.on("statusChanged", this.onStatus);
    this.follow(connection.getStatus().kind);
  }

  private readonly onStatus = (status: { kind: string }): void => this.follow(status.kind);

  public isRunning(): boolean {
    return this.timer !== null;
  }

  /** Ends the sender for good (plugin shutdown); a later status change does not start it again. */
  public dispose(): void {
    this.stopped = true;
    this.stopTimer();
    this.connection.off?.("statusChanged", this.onStatus);
  }

  private follow(kind: string): void {
    if (kind === "connected" && !this.stopped) this.startTimer();
    else this.stopTimer();
  }

  private startTimer(): void {
    if (this.timer !== null) return;
    // A new connection: the app is looked at again, and a pause after "no such request" ends (OBS may have restarted
    // with a newer Midi Fadester).
    try {
      this.app = this.appNow();
    } catch {
      this.app = null;
    }
    this.quietUntil = 0;
    this.inFlight = false;
    this.generation++;
    this.timer = this.timers.setInterval(() => this.hello(), this.intervalMs);
    this.hello();
  }

  private stopTimer(): void {
    if (this.timer === null) return;
    this.timers.clearInterval(this.timer);
    this.timer = null;
  }

  private hello(): void {
    // A link that dropped without a status change yet: the tick is skipped, the status change stops the timer.
    // One hello at a time: a slow OBS never gets a pile of them.
    if (this.inFlight || this.app === null || !this.connection.isIdentified()) return;
    if (this.timers.now() < this.quietUntil) return;
    try {
      if (this.skip()) return;
    } catch {
      return;
    }
    const data = presenceRequestData(this.app, this.versionText(), this.ttlMs);
    this.inFlight = true;
    const generation = this.generation;
    let sent: Promise<unknown>;
    try {
      sent = this.connection.callNamedVendor<unknown>(PRESENCE_VENDOR_NAME, PRESENCE_REQUEST_TYPE, { ...data });
    } catch {
      this.inFlight = false;
      return;
    }
    void sent.then(
      () => {
        if (generation !== this.generation) return;
        this.inFlight = false;
        this.quietUntil = 0;
      },
      (error: unknown) => {
        if (generation !== this.generation) return;
        this.inFlight = false;
        if (isObsVendorMissingError(error)) this.quietUntil = this.timers.now() + PRESENCE_MISSING_BACKOFF_MS;
      }
    );
  }

  private versionText(): string {
    try {
      return this.version();
    } catch {
      return "";
    }
  }
}

function sameObs(a: PresenceEndpoint, b: PresenceEndpoint): boolean {
  const host = (c: PresenceEndpoint) => {
    const h = c.getSettings().host.trim().toLowerCase();
    return h === "localhost" || h === "::1" || h === "[::1]" ? "127.0.0.1" : h;
  };
  return host(a) === host(b) && a.getActivePort() === b.getActivePort();
}

/**
 * The plugin's senders: one on the direct connection (always in use), one on the enhanced connection (in use only for
 * the optional Midi Fadester actions). Both connect to the same OBS from the same settings, so the enhanced one keeps
 * quiet while the direct sender is running on the same address: one hello per OBS, not two. While the direct
 * connection is identified but not yet "connected" (its first catalog read, a scene collection change), its sender is
 * stopped, and the enhanced one speaks for both.
 */
export function pluginPresenceSenders(options: {
  direct: PresenceEndpoint;
  enhanced: PresenceEndpoint;
  isOpenDeck(): boolean;
  version(): string;
  timers?: PresenceTimers;
}): { direct: PresenceSender; enhanced: PresenceSender } {
  const app = () => presenceAppForPlugin(options.isOpenDeck());
  const timers = options.timers;
  const direct = new PresenceSender(options.direct, app, options.version, { ...(timers ? { timers } : {}) });
  const enhanced = new PresenceSender(options.enhanced, app, options.version, {
    ...(timers ? { timers } : {}),
    skip: () => direct.isRunning() && options.direct.isIdentified() && sameObs(options.direct, options.enhanced)
  });
  return { direct, enhanced };
}

/**
 * What src/plugin.ts starts, with what it passes: its two OBS clients, the folder the plugin runs from (OpenDeck is
 * looked for there on each connect, read-only) and the version every settings page shows.
 */
export function startPluginPresence(
  direct: PresenceEndpoint,
  enhanced: PresenceEndpoint,
  pluginDir: string,
  timers?: PresenceTimers
): { direct: PresenceSender; enhanced: PresenceSender } {
  return pluginPresenceSenders({
    direct,
    enhanced,
    isOpenDeck: () => isRunningInOpenDeck(pluginDir),
    version: pluginVersion,
    ...(timers ? { timers } : {})
  });
}
