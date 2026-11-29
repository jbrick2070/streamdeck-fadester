// SPDX-License-Identifier: GPL-2.0-or-later
import { EventEmitter } from "node:events";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { ObsVendorError } from "../packages/streamdeck-fadester-shared/src/obs/obs-vendor-client.js";
import { isOpenDeckInstall } from "../src/opendeck/starter.js";
import {
  PRESENCE_INTERVAL_MS,
  PRESENCE_MISSING_BACKOFF_MS,
  pluginPresenceSenders,
  PRESENCE_TTL_MS,
  PresenceSender,
  presenceAppForPlugin,
  presenceRequestData,
  type PresenceTimers
} from "../src/obs/presence.js";
import { DirectObsClient } from "../src/obs/direct-obs-client.js";
import { FakeObsServer } from "./helpers/fake-obs-server.js";

/** Timers a test moves by hand: every interval that is running, and how many were ever started. */
class HandTimers implements PresenceTimers {
  public readonly running = new Map<number, { fn: () => void; ms: number }>();
  public started = 0;
  public clock = 1_000_000;
  private next = 1;
  public now(): number {
    return this.clock;
  }
  public setInterval(fn: () => void, ms: number): unknown {
    const id = this.next++;
    this.started++;
    this.running.set(id, { fn, ms });
    return id;
  }
  public clearInterval(handle: unknown): void {
    this.running.delete(handle as number);
  }
  public tick(): void {
    for (const { fn } of [...this.running.values()]) fn();
  }
}

/** An OBS connection as the sender sees it: a status, a socket that is or is not identified, and vendor calls. */
class FakeConnection extends EventEmitter {
  public host = "127.0.0.1";
  public port = 4455;
  public getSettings(): { host: string } { return { host: this.host }; }
  public getActivePort(): number { return this.port; }
  public status = { kind: "obs_unreachable" };
  public identified = false;
  public calls: Array<{ vendorName: string; requestType: string; requestData?: Record<string, unknown> }> = [];
  public answer: () => Promise<unknown> = () => Promise.resolve({ ok: true });
  public getStatus(): { kind: string } { return this.status; }
  public isIdentified(): boolean { return this.identified; }
  public callNamedVendor<T>(vendorName: string, requestType: string, requestData?: Record<string, unknown>): Promise<T> {
    this.calls.push({ vendorName, requestType, ...(requestData ? { requestData } : {}) });
    return this.answer() as Promise<T>;
  }
  public connect(): void {
    this.identified = true;
    this.status = { kind: "connected" };
    this.emit("statusChanged", this.status);
  }
  public drop(): void {
    this.identified = false;
    this.status = { kind: "obs_unreachable" };
    this.emit("statusChanged", this.status);
  }
}

const flush = () => new Promise<void>((resolve) => setImmediate(resolve));

describe("Presence (Fadester for OBS tells Midi Fadester it is there)", () => {
  it("sends the request exactly as Midi Fadester's contract names it", async () => {
    const obs = new FakeConnection();
    const timers = new HandTimers();
    new PresenceSender(obs, () => "streamdeck", () => "1.5.2", { timers });
    obs.connect();
    expect(obs.calls).toEqual([
      { vendorName: "midi-fadester", requestType: "presence", requestData: { app: "streamdeck", version: "1.5.2", ttlMs: 20000 } }
    ]);
    expect(presenceRequestData("companion", "", 10000)).toEqual({ app: "companion", ttlMs: 10000 });
  });

  it("says opendeck inside OpenDeck and streamdeck in the Stream Deck app", () => {
    expect(presenceAppForPlugin(true)).toBe("opendeck");
    expect(presenceAppForPlugin(false)).toBe("streamdeck");
    const obs = new FakeConnection();
    new PresenceSender(obs, () => presenceAppForPlugin(true), () => "1.5.2", { timers: new HandTimers() });
    obs.connect();
    expect(obs.calls[0]?.requestData?.app).toBe("opendeck");
  });

  it("repeats every 5 s (a TTL of 20 s, four intervals), starting right after it connects, and not before", async () => {
    const obs = new FakeConnection();
    const timers = new HandTimers();
    const sender = new PresenceSender(obs, () => "streamdeck", () => "1.5.2", { timers });
    expect(sender.isRunning()).toBe(false);
    expect(timers.running.size).toBe(0);
    expect(obs.calls).toHaveLength(0);
    obs.connect();
    expect(PRESENCE_INTERVAL_MS).toBe(5000);
    expect(PRESENCE_TTL_MS).toBe(20000);
    expect([...timers.running.values()].map((t) => t.ms)).toEqual([5000]);
    expect(obs.calls).toHaveLength(1);
    await flush();
    timers.tick();
    await flush();
    timers.tick();
    expect(obs.calls).toHaveLength(3);
  });

  it("stops on disconnect, sends nothing then, and never runs two timers after a reconnect", async () => {
    const obs = new FakeConnection();
    const timers = new HandTimers();
    const sender = new PresenceSender(obs, () => "streamdeck", () => "1.5.2", { timers });
    obs.connect();
    await flush();
    obs.drop();
    expect(sender.isRunning()).toBe(false);
    expect(timers.running.size).toBe(0);
    expect(obs.calls).toHaveLength(1);
    obs.connect();
    await flush();
    // The same "connected" said twice (a status that repeats) adds no second timer.
    obs.emit("statusChanged", { kind: "connected" });
    expect(timers.running.size).toBe(1);
    expect(timers.started).toBe(2);
    expect(obs.calls).toHaveLength(2);
    sender.dispose();
    expect(timers.running.size).toBe(0);
    obs.connect();
    expect(timers.running.size).toBe(0);
  });

  it("starts at once when the connection is already up", () => {
    const obs = new FakeConnection();
    obs.identified = true;
    obs.status = { kind: "connected" };
    const timers = new HandTimers();
    new PresenceSender(obs, () => "streamdeck", () => "1.5.2", { timers });
    expect(timers.running.size).toBe(1);
    expect(obs.calls).toHaveLength(1);
  });

  it("ignores a failed answer without retrying sooner, and keeps one hello in flight at most", async () => {
    const obs = new FakeConnection();
    const timers = new HandTimers();
    obs.answer = () => Promise.reject(new Error("No request type 'presence' was found"));
    new PresenceSender(obs, () => "streamdeck", () => "1.5.2", { timers });
    obs.connect();
    await flush();
    expect(obs.calls).toHaveLength(1);
    timers.tick();
    await flush();
    expect(obs.calls).toHaveLength(2);
    // An answer that never comes: the next ticks wait for it instead of stacking hellos.
    obs.answer = () => new Promise(() => {});
    timers.tick();
    timers.tick();
    timers.tick();
    expect(obs.calls).toHaveLength(3);
    // A call that throws at once is ignored too.
    const thrower = new FakeConnection();
    thrower.callNamedVendor = () => { throw new Error("gone"); };
    expect(() => {
      new PresenceSender(thrower, () => "streamdeck", () => "1.5.2", { timers: new HandTimers() });
      thrower.connect();
    }).not.toThrow();
  });

  it("skips a tick while the socket is not identified", () => {
    const obs = new FakeConnection();
    const timers = new HandTimers();
    new PresenceSender(obs, () => "streamdeck", () => "1.5.2", { timers });
    obs.connect();
    obs.identified = false;
    timers.tick();
    expect(obs.calls).toHaveLength(1);
  });
});

describe("Presence over a real socket (fake OBS)", () => {
  let server: FakeObsServer | null = null;
  let client: DirectObsClient | null = null;
  let sender: PresenceSender | null = null;

  afterEach(async () => {
    sender?.dispose();
    sender = null;
    client?.stop();
    client = null;
    await server?.stop();
    server = null;
  });

  async function waitUntil(check: () => boolean, timeoutMs = 3000): Promise<void> {
    const deadline = Date.now() + timeoutMs;
    while (!check()) {
      if (Date.now() > deadline) throw new Error("Timed out waiting for a condition");
      await new Promise((r) => setTimeout(r, 10));
    }
  }

  it("reaches Midi Fadester as a CallVendorRequest once the client is connected", async () => {
    server = new FakeObsServer({ obsVersion: "33.0.0", fadesterVersion: "1.5.2" });
    const port = await server.start();
    client = new DirectObsClient({ host: "127.0.0.1", port, password: "" });
    sender = new PresenceSender(client, () => "streamdeck", () => "1.5.2", { ttlMs: 3000 });
    client.start();
    await waitUntil(() => server!.vendorCallLog.some((c) => c.requestType === "presence"));
    expect(server.vendorCallLog.find((c) => c.requestType === "presence")).toEqual({
      requestType: "presence",
      requestData: { app: "streamdeck", version: "1.5.2", ttlMs: 3000 }
    });
    expect(sender.isRunning()).toBe(true);
  });

  it("says nothing to the user when Midi Fadester does not know the request", async () => {
    server = new FakeObsServer({ obsVersion: "33.0.0", fadesterVersion: "1.5.1" });
    server.disabledMidiFadesterRequests.add("presence");
    const port = await server.start();
    client = new DirectObsClient({ host: "127.0.0.1", port, password: "" });
    const vendorErrors: unknown[] = [];
    const statuses: string[] = [];
    client.on("vendorError", (e: unknown) => vendorErrors.push(e));
    sender = new PresenceSender(client, () => "streamdeck", () => "1.5.1", { ttlMs: 3000 });
    client.start();
    await waitUntil(() => client!.isConnected());
    client.on("statusChanged", (s: { kind: string }) => statuses.push(s.kind));
    await new Promise((r) => setTimeout(r, 100));
    expect(vendorErrors).toEqual([]);
    expect(statuses).toEqual([]);
    expect(client.getStatus().kind).toBe("connected");
  });
});

describe("Presence: pauses, one hello per OBS, and the plugin's wiring", () => {
  it("pauses a minute after 'no such vendor or request', and is back to 5 s on success or on a reconnect", async () => {
    const obs = new FakeConnection();
    const timers = new HandTimers();
    obs.answer = () => Promise.reject(new ObsVendorError("No request was found by that name.", 600));
    new PresenceSender(obs, () => "streamdeck", () => "1.5.2", { timers });
    obs.connect();
    await flush();
    expect(obs.calls).toHaveLength(1);
    for (let i = 0; i < 11; i++) { timers.clock += 5000; timers.tick(); await flush(); }
    expect(obs.calls).toHaveLength(1);
    timers.clock += PRESENCE_MISSING_BACKOFF_MS;
    obs.answer = () => Promise.resolve({ ok: true });
    timers.tick();
    await flush();
    expect(obs.calls).toHaveLength(2);
    timers.clock += 5000; timers.tick(); await flush();
    expect(obs.calls).toHaveLength(3);
    // Paused again, then a reconnect (OBS restarted, maybe with a newer Midi Fadester) says hello at once.
    obs.answer = () => Promise.reject(new ObsVendorError("No vendor was found by that name.", 600));
    timers.clock += 5000; timers.tick(); await flush();
    timers.clock += 5000; timers.tick(); await flush();
    expect(obs.calls).toHaveLength(4);
    obs.drop();
    obs.connect();
    expect(obs.calls).toHaveLength(5);
  });

  it("other failures keep the 5 s cadence", async () => {
    const obs = new FakeConnection();
    const timers = new HandTimers();
    obs.answer = () => Promise.reject(new ObsVendorError("timed out", 504));
    new PresenceSender(obs, () => "streamdeck", () => "1.5.2", { timers });
    obs.connect();
    await flush();
    timers.clock += 5000; timers.tick(); await flush();
    expect(obs.calls).toHaveLength(2);
  });

  it("sends one hello per OBS when both plugin connections point at the same one, and two for two", async () => {
    const direct = new FakeConnection();
    const enhanced = new FakeConnection();
    const timers = new HandTimers();
    pluginPresenceSenders({ direct, enhanced, isOpenDeck: () => false, version: () => "1.5.2", timers });
    direct.connect();
    enhanced.connect();
    expect(direct.calls).toHaveLength(1);
    expect(enhanced.calls).toHaveLength(0);
    await flush();
    // The direct connection drops: the enhanced one says hello on its own.
    direct.drop();
    timers.tick();
    expect(enhanced.calls).toHaveLength(1);
    await flush();
    direct.connect();
    enhanced.host = "localhost";
    await flush();
    timers.tick();
    expect(enhanced.calls).toHaveLength(1);
    enhanced.port = 4456;
    await flush();
    timers.tick();
    expect(enhanced.calls).toHaveLength(2);
  });

  it("gives the sender the OpenDeck flag the plugin reads, looked at again on each connect", () => {
    const direct = new FakeConnection();
    const enhanced = new FakeConnection();
    let inOpenDeck = false;
    let asked = 0;
    pluginPresenceSenders({ direct, enhanced, isOpenDeck: () => { asked++; return inOpenDeck; }, version: () => "1.5.2", timers: new HandTimers() });
    direct.connect();
    expect(direct.calls[0]?.requestData).toEqual({ app: "streamdeck", version: "1.5.2", ttlMs: 20000 });
    inOpenDeck = true;
    direct.drop();
    direct.connect();
    expect(direct.calls[1]?.requestData?.app).toBe("opendeck");
    expect(asked).toBe(2);
    // plugin.ts hands the senders the same OpenDeck check as the Help link, live, and both of its OBS clients.
    const plugin = readFileSync(join(import.meta.dirname, "..", "src", "plugin.ts"), "utf8");
    const wiring = plugin.slice(plugin.indexOf("pluginPresenceSenders({"));
    expect(wiring).toMatch(/^pluginPresenceSenders\(\{\s*direct: directClient,\s*enhanced: enhancedClient,\s*isOpenDeck\(\) \{ return isOpenDeckInstall\(pluginDir\); \},\s*version: pluginVersion\s*\}\);/);
  });
});

describe("Inside OpenDeck (isOpenDeckInstall)", () => {
  let work = "";
  afterEach(() => { if (work) rmSync(work, { recursive: true, force: true }); work = ""; });
  const suite = "io.github.jbrick2070.fadester-for-obs.sdPlugin";
  function install(): { config: string; pluginDir: string } {
    work = mkdtempSync(join(tmpdir(), "presence-opendeck-"));
    const config = join(work, "opendeck");
    const pluginDir = join(config, "plugins", suite);
    mkdirSync(pluginDir, { recursive: true });
    return { config, pluginDir };
  }

  it("needs one thing OpenDeck itself makes, any one: a bare plugins folder is not OpenDeck", () => {
    const { config, pluginDir } = install();
    expect(isOpenDeckInstall(pluginDir)).toBe(false);
    writeFileSync(join(config, "settings.json"), "{}");
    expect(isOpenDeckInstall(pluginDir)).toBe(true);
    rmSync(join(config, "settings.json"));
    mkdirSync(join(config, "images"));
    expect(isOpenDeckInstall(pluginDir)).toBe(true);
    rmSync(join(config, "images"), { recursive: true });
    mkdirSync(join(config, "profiles"));
    expect(isOpenDeckInstall(pluginDir)).toBe(true);
    // A file where OpenDeck keeps a folder is not the marker.
    rmSync(join(config, "profiles"), { recursive: true });
    writeFileSync(join(config, "profiles"), "");
    expect(isOpenDeckInstall(pluginDir)).toBe(false);
  });

  it("follows a marker that is a link", () => {
    const { config, pluginDir } = install();
    const real = join(work, "elsewhere-profiles");
    mkdirSync(real);
    try {
      symlinkSync(real, join(config, "profiles"), "junction");
    } catch {
      return; // no links allowed here
    }
    expect(isOpenDeckInstall(pluginDir)).toBe(true);
  });

  it("is never the Stream Deck app's plugin folder", () => {
    work = mkdtempSync(join(tmpdir(), "presence-opendeck-"));
    const elgato = join(work, "Elgato", "StreamDeck", "Plugins", suite);
    mkdirSync(elgato, { recursive: true });
    writeFileSync(join(work, "Elgato", "StreamDeck", "settings.json"), "{}");
    expect(isOpenDeckInstall(elgato)).toBe(false);
    expect(isOpenDeckInstall("relative/" + suite)).toBe(false);
  });
});
