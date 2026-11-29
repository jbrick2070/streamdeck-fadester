// SPDX-License-Identifier: GPL-2.0-or-later
/**
 * Presence (Midi Fadester docs/SCRIPTING.md, "Presence"): while a connection to OBS is up, Fadester for OBS tells
 * Midi Fadester every ttlMs / 2 that it is there, so the Fadester Desk dock can say "Stream Deck connected" and does
 * not warn about a missing MIDI controller. It is about the app, not hardware: no device plugged in still says hello.
 *
 * Quiet by design: the reply is not read, a failure (an older Midi Fadester, none installed, a dropped link) is
 * ignored without a log or a status, and nothing is retried sooner. Nothing is sent on disconnect.
 */

export const PRESENCE_VENDOR_NAME = "midi-fadester";
export const PRESENCE_REQUEST_TYPE = "presence";
export const PRESENCE_TTL_MS = 10_000;
export const PRESENCE_INTERVAL_MS = PRESENCE_TTL_MS / 2;

export type PresenceApp = "streamdeck" | "opendeck" | "companion";

export interface PresenceRequestData {
  app: PresenceApp;
  version?: string;
  ttlMs: number;
}

/** The part of an OBS connection a sender needs (ObsVendorClient has all of it). */
export interface PresenceConnection {
  on(event: "statusChanged", listener: (status: { kind: string }) => void): unknown;
  getStatus(): { kind: string };
  isIdentified(): boolean;
  callNamedVendor<T>(vendorName: string, requestType: string, requestData?: Record<string, unknown>): Promise<T>;
}

export interface PresenceTimers {
  setInterval(fn: () => void, ms: number): unknown;
  clearInterval(handle: unknown): void;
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
  }
};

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
 * ttlMs / 2) and stops when it is anything else; a reconnect never leaves two timers running.
 */
export class PresenceSender {
  private timer: unknown = null;
  private inFlight = false;
  private stopped = false;

  public constructor(
    private readonly connection: PresenceConnection,
    private readonly app: () => PresenceApp,
    private readonly version: () => string,
    private readonly ttlMs = PRESENCE_TTL_MS,
    private readonly timers: PresenceTimers = realTimers
  ) {
    connection.on("statusChanged", (status) => this.follow(status.kind));
    this.follow(connection.getStatus().kind);
  }

  public isRunning(): boolean {
    return this.timer !== null;
  }

  /** Ends the sender for good (plugin shutdown); a later status change does not start it again. */
  public dispose(): void {
    this.stopped = true;
    this.stopTimer();
  }

  private follow(kind: string): void {
    if (kind === "connected" && !this.stopped) this.startTimer();
    else this.stopTimer();
  }

  private startTimer(): void {
    if (this.timer !== null) return;
    this.timer = this.timers.setInterval(() => this.hello(), this.ttlMs / 2);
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
    if (this.inFlight || !this.connection.isIdentified()) return;
    let data: PresenceRequestData;
    try {
      data = presenceRequestData(this.app(), this.version(), this.ttlMs);
    } catch {
      return;
    }
    this.inFlight = true;
    let sent: Promise<unknown>;
    try {
      sent = this.connection.callNamedVendor<unknown>(PRESENCE_VENDOR_NAME, PRESENCE_REQUEST_TYPE, { ...data });
    } catch {
      this.inFlight = false;
      return;
    }
    void sent.then(
      () => { this.inFlight = false; },
      () => { this.inFlight = false; }
    );
  }
}
