// SPDX-License-Identifier: GPL-2.0-or-later
import { EventEmitter } from "node:events";
import { afterEach, describe, expect, it } from "vitest";
import {
  PRESENCE_INTERVAL_MS,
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
  private next = 1;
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
    new PresenceSender(obs, () => "streamdeck", () => "1.5.2", PRESENCE_TTL_MS, timers);
    obs.connect();
    expect(obs.calls).toEqual([
      { vendorName: "midi-fadester", requestType: "presence", requestData: { app: "streamdeck", version: "1.5.2", ttlMs: 10000 } }
    ]);
    expect(presenceRequestData("companion", "", 10000)).toEqual({ app: "companion", ttlMs: 10000 });
  });

  it("says opendeck inside OpenDeck and streamdeck in the Stream Deck app", () => {
    expect(presenceAppForPlugin(true)).toBe("opendeck");
    expect(presenceAppForPlugin(false)).toBe("streamdeck");
    const obs = new FakeConnection();
    new PresenceSender(obs, () => presenceAppForPlugin(true), () => "1.5.2", PRESENCE_TTL_MS, new HandTimers());
    obs.connect();
    expect(obs.calls[0]?.requestData?.app).toBe("opendeck");
  });

  it("repeats every ttlMs / 2, starting right after it connects, and not before", async () => {
    const obs = new FakeConnection();
    const timers = new HandTimers();
    const sender = new PresenceSender(obs, () => "streamdeck", () => "1.5.2", PRESENCE_TTL_MS, timers);
    expect(sender.isRunning()).toBe(false);
    expect(timers.running.size).toBe(0);
    expect(obs.calls).toHaveLength(0);
    obs.connect();
    expect(PRESENCE_INTERVAL_MS).toBe(5000);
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
    const sender = new PresenceSender(obs, () => "streamdeck", () => "1.5.2", PRESENCE_TTL_MS, timers);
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
    new PresenceSender(obs, () => "streamdeck", () => "1.5.2", PRESENCE_TTL_MS, timers);
    expect(timers.running.size).toBe(1);
    expect(obs.calls).toHaveLength(1);
  });

  it("ignores a failed answer without retrying sooner, and keeps one hello in flight at most", async () => {
    const obs = new FakeConnection();
    const timers = new HandTimers();
    obs.answer = () => Promise.reject(new Error("No request type 'presence' was found"));
    new PresenceSender(obs, () => "streamdeck", () => "1.5.2", PRESENCE_TTL_MS, timers);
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
      new PresenceSender(thrower, () => "streamdeck", () => "1.5.2", PRESENCE_TTL_MS, new HandTimers());
      thrower.connect();
    }).not.toThrow();
  });

  it("skips a tick while the socket is not identified", () => {
    const obs = new FakeConnection();
    const timers = new HandTimers();
    new PresenceSender(obs, () => "streamdeck", () => "1.5.2", PRESENCE_TTL_MS, timers);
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
    sender = new PresenceSender(client, () => "streamdeck", () => "1.5.2", 3000);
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
    sender = new PresenceSender(client, () => "streamdeck", () => "1.5.1", 3000);
    client.start();
    await waitUntil(() => client!.isConnected());
    client.on("statusChanged", (s: { kind: string }) => statuses.push(s.kind));
    await new Promise((r) => setTimeout(r, 100));
    expect(vendorErrors).toEqual([]);
    expect(statuses).toEqual([]);
    expect(client.getStatus().kind).toBe("connected");
  });
});
