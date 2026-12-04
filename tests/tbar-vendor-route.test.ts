// SPDX-License-Identifier: GPL-2.0-or-later
// The T-bar route through Midi Fadester (design v7, tbar-via-midi-fadester-design-v7.md, section 17.2 S1–S24):
// the route chosen at sign-in, the backend's answer table, the fence, the dial's steps, the closer and the pickup,
// against the fake OBS's model of Midi Fadester's vendor requests (tests/helpers/fake-obs-server.ts).
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DirectObsClient, NATIVE_NEAR_END, TBAR_ADMISSION_WINDOW_MS, TBAR_VENDOR_FENCE_BUSY_WAITS_MS } from "../src/obs/direct-obs-client.js";
import { NativeTbarRefusal, NativeTbarUncertain, nativeTick } from "../src/obs/native-tbar.js";
import {
  NativeTbarVendor,
  TBAR_NOTHING_WRITTEN_CODES,
  TbarVendorCall,
  parseTbarRead,
  tbarAnsweredFromObsThread,
  tbarReadOpen,
  tbarRouteForHello
} from "../src/obs/native-tbar-vendor.js";
import { ObsVendorError } from "../packages/streamdeck-fadester-shared/src/obs/obs-vendor-client.js";
import { FakeObsServer } from "./helpers/fake-obs-server.js";

type Hello = FakeObsServer["tbarHello"];
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Internals = any;

const FAST = { read: 150, move: 150 };
const FAST_BUSY_WAITS = [10, 10, 10, 10, 10, 10];

interface Harness {
  server: FakeObsServer;
  client: DirectObsClient;
  factory: ReturnType<typeof vi.fn>;
  routes: string[];
}

const servers: FakeObsServer[] = [];
const clients: DirectObsClient[] = [];

async function startServer(hello: Hello = "tbar", obsVersion = "33.0.1"): Promise<{ server: FakeObsServer; port: number }> {
  const server = new FakeObsServer({ obsVersion });
  server.tbarHello = hello;
  servers.push(server);
  return { server, port: await server.start() };
}

async function connectTo(_server: FakeObsServer, port: number, options: {
  platform?: string;
  timeouts?: { read: number; move: number };
  fenceBusyWaitsMs?: readonly number[];
  app?: () => "streamdeck" | "opendeck";
  nativeOff?: boolean;
  override?: string;
  waitPreview?: boolean;
} = {}): Promise<Omit<Harness, "server">> {
  const factory = vi.fn(() => undefined);
  const client = new DirectObsClient({ host: "127.0.0.1", port, password: "" }, {
    nativeTbar: options.nativeOff ? false : factory,
    nativePlatform: options.platform ?? "win32",
    tbarVendorTimeoutsMs: options.timeouts ?? FAST,
    tbarFenceBusyWaitsMs: options.fenceBusyWaitsMs ?? FAST_BUSY_WAITS,
    tbarRouteOverride: options.override ?? "",
    ...(options.app ? { tbarHelloApp: options.app } : {})
  });
  const routes: string[] = [];
  client.on("tbarRoute", (route: string) => routes.push(route));
  clients.push(client);
  client.start();
  await vi.waitFor(() => expect(client.getStatus().kind).toBe("connected"), { timeout: 5000 });
  if (options.waitPreview !== false) {
    await vi.waitFor(() => expect(client.getCatalog().studioMode).toBe(true), { timeout: 3000 });
    await vi.waitFor(() => expect(client.getCatalog().currentPreviewScene).not.toBe(client.getCatalog().currentProgramScene), { timeout: 3000 });
  }
  return { client, factory, routes };
}

async function vendorHarness(hello: Hello = "tbar", options: Parameters<typeof connectTo>[2] & { obsVersion?: string } = {}): Promise<Harness> {
  const { server, port } = await startServer(hello, options.obsVersion);
  return { server, ...(await connectTo(server, port, options)) };
}

const internals = (client: DirectObsClient): Internals => client as Internals;
const route = (client: DirectObsClient): string => internals(client).currentTbarRoute();
/** The five fields a dropped step must leave alone (design 5). */
function throwState(client: DirectObsClient): Record<string, unknown> {
  const c = internals(client);
  return {
    tbarThrow: c.tbarThrow ? { ...c.tbarThrow } : null,
    nativeThrow: c.nativeThrow,
    nativeAt: c.nativeThrow?.at,
    nativeName: c.nativeThrow?.name,
    nativeReleased: c.nativeThrow?.released,
    pickedUpNativeSlider: c.pickedUpNativeSlider,
    throwBackend: c.throwBackend,
    tbarPosition: client.getCatalog().tbarPosition
  };
}
const forbiddenWrites = (server: FakeObsServer): Array<Record<string, unknown>> =>
  server.directCallLog
    .filter((call) => call.requestType === "SetTBarPosition" ||
      (call.requestType === "SetStudioModeEnabled" && call.requestData?.studioModeEnabled === false))
    .map((call) => ({ requestType: call.requestType, ...call.requestData }));
const tbarReplies = (server: FakeObsServer, type: string): Array<Record<string, unknown> | null> =>
  server.tbarLog.filter((entry) => entry.requestType === type).map((entry) => entry.reply);

afterEach(async () => {
  // S8, S14: over every test of this suite, neither SetTBarPosition nor Studio Mode off was ever sent, and no throw
  // ever went over the obs-websocket toggle.
  for (const server of servers) expect(forbiddenWrites(server)).toEqual([]);
  for (const client of clients) expect(internals(client).throwBackend).not.toBe("toggle");
  for (const client of clients.splice(0)) client.stop();
  for (const server of servers.splice(0)) await server.stop();
});

// ---------------------------------------------------------------------------------------------------------------------
describe("S1 the raw vendor call", () => {
  it("has its own time limit, keeps the reply whole, and does not close the connection", async () => {
    const h = await vendorHarness();
    h.server.studioMode = false;
    const refusal = await h.client.callVendorRaw("midi-fadester", "tbar_read", {}, 500);
    expect(refusal).toMatchObject({ ok: false, error_code: "tbar_no_studio_mode", epoch: h.server.tbarEpoch });
    h.server.studioMode = true;

    h.server.holdNextTbar("tbar_read");
    const started = Date.now();
    await expect(h.client.callVendorRaw("midi-fadester", "tbar_read", {}, 120)).rejects.toMatchObject({ code: 504 });
    expect(Date.now() - started).toBeLessThan(1500); // not the general 4 s limit
    await new Promise((r) => setTimeout(r, 200));
    expect(h.client.isConnected()).toBe(true);
    h.server.deliverHeldTbar(); // a late answer is dropped quietly
    await expect(h.client.callVendorRaw("midi-fadester", "tbar_read", {}, 500)).resolves.toMatchObject({ ok: true });
  });

  it("rejects obs-websocket's own 'no such request' with its code", async () => {
    const h = await vendorHarness("absent");
    await expect(h.client.callVendorRaw("midi-fadester", "tbar_read", {}, 500)).rejects.toMatchObject({ code: 600 });
  });
});

// ---------------------------------------------------------------------------------------------------------------------
describe("S2–S7 sign-in and the route table", () => {
  it("S2 says hello and fences after the catalog read and before 'connected'; a fade already open is picked up only after", async () => {
    const { server, port } = await startServer("tbar");
    server.presenceDelayMs = 80;
    server.moveNativeSlider(400); // a hand left a fade open before the dial connected
    const order: string[] = [];
    const factory = vi.fn(() => undefined);
    const client = new DirectObsClient({ host: "127.0.0.1", port, password: "" }, {
      nativeTbar: factory, nativePlatform: "win32", tbarVendorTimeoutsMs: FAST, tbarRouteOverride: ""
    });
    clients.push(client);
    client.on("tbarRoute", (r: string) => order.push(`route:${r}:${server.tbarLog.length}`));
    client.on("statusChanged", (s: { kind: string }) => { if (s.kind === "connected") order.push(`connected:${server.tbarLog.length}`); });
    client.start();
    await vi.waitFor(() => expect(client.getCatalog().tbarPosition).toBeCloseTo(400 / 1023, 3), { timeout: 3000 });
    // The fence (one fenced read) came before the decision; "connected" after it; the pickup's read after that.
    expect(order).toEqual(["route:vendor:1", "connected:1"]);
    expect(server.tbarLog[0]).toMatchObject({ requestType: "tbar_read", requestData: { fence: true } });
    expect(server.tbarLog[1]).toMatchObject({ requestType: "tbar_read", requestData: {} });
    expect(server.vendorCallLog.findIndex((c) => c.requestType === "presence")).toBe(0);
    expect(internals(client).pickedUpNativeSlider).toBe(true);
    expect(factory).not.toHaveBeenCalled();
  });

  it("S3 passes a NotReady hello up, keeps no decision, and decides once OBS has loaded", async () => {
    const { server, port } = await startServer("tbar");
    server.presenceNotReadyCount = 1;
    const h = await connectTo(server, port);
    expect(server.presenceNotReadyCount).toBe(0);
    expect(h.routes).toEqual(["vendor"]); // one decision, after the 207
    expect(route(h.client)).toBe("vendor");
    const decided = internals(h.client).tbarRoute;
    expect(decided.connection).toBe(internals(h.client).connectionGeneration);
    expect(decided.socket).toBe(internals(h.client).currentSocket());
  });

  it("S3 ties the decision to the connection and the socket: another connection has none until its own sign-in", async () => {
    const h = await vendorHarness();
    internals(h.client).connectionGeneration++;
    expect(route(h.client)).toBe("undecided");
    internals(h.client).connectionGeneration--;
    expect(route(h.client)).toBe("vendor");
  });

  it("S4 the hello names the app, 'opendeck' inside OpenDeck, and plugin.ts passes it from where the plugin runs", async () => {
    const h = await vendorHarness("tbar", { app: () => "opendeck" });
    expect(h.server.vendorCallLog.find((c) => c.requestType === "presence")?.requestData).toMatchObject({ app: "opendeck", ttlMs: 20000 });
    const plugin = readFileSync(resolve(process.cwd(), "src/plugin.ts"), "utf8");
    expect(plugin).toContain("tbarHelloApp: () => presenceAppForPlugin(isRunningInOpenDeck(pluginDir))");
    expect(plugin).toContain("tbarHelloVersion: pluginVersion");
  });

  it("S5 the route table, as a table", () => {
    const missing = new ObsVendorError("No vendor was found by that name.", 600);
    const reply = (data: Record<string, unknown>) => tbarRouteForHello({ kind: "reply", data });
    expect(reply({ ok: true, tbar: 1, instance: "a" })).toBe("vendor");
    expect(reply({ ok: true, tbar: 2, instance: "x".repeat(64) })).toBe("vendor");
    expect(reply({ ok: true, app: "streamdeck" })).toBe("today"); // no tbar field at all
    expect(tbarRouteForHello({ kind: "error", error: missing })).toBe("today");
    expect(tbarRouteForHello({ kind: "error", error: new ObsVendorError("No request was found by that name.", 600) })).toBe("today");
    // Only obs-websocket's real answer (600, for no vendor and no request alike) means "no such vendor"; 604 does not.
    expect(tbarRouteForHello({ kind: "error", error: new ObsVendorError("No request was found by that name.", 604) })).toBe("off");
    expect(reply({ ok: true, tbar: "1", instance: "a" })).toBe("off");
    expect(reply({ ok: true, tbar: 0, instance: "a" })).toBe("off");
    expect(reply({ ok: true, tbar: 1.5, instance: "a" })).toBe("off");
    expect(reply({ ok: true, tbar: null, instance: "a" })).toBe("off");
    expect(reply({ ok: true, tbar: 1 })).toBe("off");
    expect(reply({ ok: true, tbar: 1, instance: "" })).toBe("off");
    expect(reply({ ok: true, tbar: 1, instance: "x".repeat(65) })).toBe("off");
    expect(reply({ ok: true, tbar: 1, instance: 7 })).toBe("off");
    expect(reply({ ok: false, error_code: "invalid_app" })).toBe("off");
    expect(tbarRouteForHello({ kind: "error", error: new ObsVendorError("timeout", 504) })).toBe("off");
    expect(tbarRouteForHello({ kind: "error", error: new ObsVendorError("boom", 500) })).toBe("off");
  });

  const rows: Array<{ hello: Hello | "missingVendor" | "noRequest"; route: string }> = [
    { hello: "tbar", route: "vendor" },
    { hello: "absent", route: "today" },
    { hello: "missingVendor", route: "today" },
    { hello: "noRequest", route: "today" },
    { hello: "badTbar", route: "off" },
    { hello: "noInstance", route: "off" },
    { hello: "longInstance", route: "off" },
    { hello: "notOk", route: "off" },
    { hello: "silent", route: "off" }
  ];
  for (const row of rows) {
    it(`S5 ${row.hello}: route ${row.route}; an earlier connection's write still on its way is run or given up before this sign-in, never after`, async () => {
      // An earlier connection on Midi Fadester's route left a move on its way (OBS still carries it after the close).
      const { server, port } = await startServer("tbar");
      const first = await connectTo(server, port);
      await first.client.nudgeTbar(0.2);
      server.holdNextTbar("tbar_move");
      void first.client.nudgeTbar(0.2).catch(() => undefined);
      await vi.waitFor(() => expect(server.heldTbarCount()).toBe(1), { timeout: 2000 });
      const before = server.tbarLog.length;
      first.client.stop();
      const closedAt = Date.now();

      // The next connection meets this row's hello.
      if (row.hello === "missingVendor") server.missingPlugin = true;
      else if (row.hello === "noRequest") { server.disabledMidiFadesterRequests.add("presence"); server.tbarHello = "absent"; }
      else server.tbarHello = row.hello;
      const presenceBefore = server.vendorCallLog.filter((c) => c.requestType === "presence").length;
      const second = await connectTo(server, port, { waitPreview: false });
      expect(route(second.client)).toBe(row.route);
      expect(second.routes).toEqual([row.route]);
      if (row.hello === "silent") {
        // Asked three times, then the T-bar is off.
        expect(server.vendorCallLog.filter((c) => c.requestType === "presence").length - presenceBefore).toBe(3);
      }

      // The old move reached Midi Fadester's door (and was run, or swallowed by a silent one) before this connection
      // sent anything of the T-bar: the sign-in waited out the admission window after the old socket closed.
      expect(server.heldTbarCount()).toBe(0);
      const after = server.tbarLog.slice(before);
      expect(after[0]).toMatchObject({ requestType: "tbar_move" });
      const secondsOwn = after.slice(1);
      if (row.route === "today") expect(secondsOwn).toEqual([]);
      else {
        expect(secondsOwn[0].requestData).toEqual({ fence: true }); // the sign-in fence, after the old move
        expect((secondsOwn[0].at ?? 0) - closedAt).toBeGreaterThanOrEqual(TBAR_ADMISSION_WINDOW_MS);
      }
      // After the sign-in nothing from the old connection can act: nothing is left on its way.
      const slider = server.nativeSlider;
      server.deliverHeldTbar();
      await new Promise((r) => setTimeout(r, 100));
      expect(server.nativeSlider).toBe(slider);
      if (row.route === "off") {
        // The T-bar-off connection never takes anything for a throw of its own and never writes: no state, no request,
        // through every T-bar gesture, a background read and OBS's own transition events.
        const atRest = { tbarThrow: null, nativeThrow: null, nativeAt: undefined, nativeName: undefined, nativeReleased: undefined,
          pickedUpNativeSlider: false, throwBackend: "none", tbarPosition: 0 };
        const countAfter = server.tbarLog.length;
        expect(throwState(second.client)).toEqual(atRest);
        server.emitObsEvent("SceneTransitionStarted", { transitionName: "Fade" });
        server.emitObsEvent("SceneTransitionEnded", { transitionName: "Fade" });
        expect(await second.client.nudgeTbar(0.1).catch(() => 0)).toBe(0);
        await second.client.nudgeTbar(-0.1).catch(() => undefined);
        await second.client.setTbarPosition(0).catch(() => undefined);
        await second.client.takeTbar().catch(() => undefined);
        await second.client.refreshNativeTbar();
        await new Promise((r) => setTimeout(r, 50));
        expect(throwState(second.client)).toEqual(atRest);
        expect(internals(second.client).disconnectedThrow).toBeNull();
        // Nothing of the T-bar but the sign-in fence, asked again in the background while it goes unanswered.
        expect(server.tbarLog.slice(countAfter).every((e) => e.requestType === "tbar_read" && e.requestData.fence === true)).toBe(true);
        expect(second.client.getNativeTbarStatus()).toBe("noAnswer");
        expect(second.factory).not.toHaveBeenCalled();
      }
      expect(forbiddenWrites(server)).toEqual([]);
    });
  }

  it("S6 with the T-bar off no accessibility worker is made, and nothing of the T-bar is sent but the sign-in fence", async () => {
    for (const hello of ["badTbar", "silent"] as const) {
      const h = await vendorHarness(hello);
      expect(route(h.client)).toBe("off");
      await expect(h.client.nudgeTbar(0.2)).resolves.toBe(0);
      await h.client.takeTbar().catch(() => undefined);
      await h.client.setTbarPosition(0).catch(() => undefined);
      await h.client.refreshNativeTbar();
      // Only the sign-in fence (asked again in the background while a silent Midi Fadester leaves it unanswered).
      expect(h.server.tbarLog.length).toBeGreaterThanOrEqual(1);
      expect(h.server.tbarLog.every((e) => e.requestType === "tbar_read" && e.requestData.fence === true)).toBe(true);
      expect(h.factory).not.toHaveBeenCalled();
      expect(h.server.nativeSlider).toBe(0);
      expect(h.server.manualTransitionActive).toBe(false);
      expect(h.client.getNativeTbarStatus()).toBe("noAnswer");
    }
  });

  it("S7 skips the accessibility gates on Midi Fadester's route: another OS, OBS 34, OBS elsewhere all follow", async () => {
    for (const [platform, obsVersion] of [["linux", "33.0.1"], ["win32", "34.0.0"], ["darwin", "35.1.0"]] as const) {
      const h = await vendorHarness("tbar", { platform, obsVersion });
      await h.client.refreshNativeTbar();
      expect(h.client.getNativeTbarStatus()).toBe("following");
      await h.client.nudgeTbar(0.3);
      expect(h.server.nativeSlider).toBe(nativeTick(0.3));
      expect(h.factory).not.toHaveBeenCalled();
    }
    const remote = await vendorHarness("tbar");
    internals(remote.client).settings.host = "192.168.1.20"; // OBS on another computer
    await remote.client.refreshNativeTbar();
    expect(remote.client.getNativeTbarStatus()).toBe("following");
    await remote.client.nudgeTbar(0.25);
    expect(remote.server.nativeSlider).toBe(nativeTick(0.25));
  });

  it("S7 `nativeTbar: false` still wins: today's path, no hello", async () => {
    const h = await vendorHarness("tbar", { nativeOff: true });
    expect(route(h.client)).toBe("today");
    expect(h.server.vendorCallLog.filter((c) => c.requestType === "presence")).toEqual([]);
    expect(h.client.getNativeTbarStatus()).toBe("off");
  });

  it("FADESTER_TBAR_ROUTE=accessibility signs in and fences first, then takes today's path", async () => {
    const h = await vendorHarness("tbar", { override: "accessibility" });
    expect(route(h.client)).toBe("today");
    expect(h.server.tbarLog.map((e) => e.requestData)).toEqual([{ fence: true }]);
  });
});

// ---------------------------------------------------------------------------------------------------------------------
describe("S8 one way in", () => {
  it("keeps SetTBarPosition and Studio Mode off inside the one helper, and refuses them off today's path", async () => {
    // Line endings as checked out (CRLF on Windows CI) do not change what is compared.
    const source = readFileSync(resolve(process.cwd(), "src/obs/direct-obs-client.ts"), "utf8").replace(/\r\n/g, "\n");
    const start = source.indexOf("  private tbarFallback(");
    const end = source.indexOf("\n  }\n", start);
    expect(start).toBeGreaterThan(0);
    const helper = source.slice(start, end);
    const outside = source.slice(0, start) + source.slice(end);
    expect(helper).toContain('"SetTBarPosition"');
    expect(helper).toContain("studioModeEnabled: false");
    expect(outside).not.toContain('"SetTBarPosition"');
    expect(outside).not.toContain("studioModeEnabled: false");
    // Outside the helper Studio Mode is only ever turned on: the layout step and the re-entry after today's take.
    const enables = [...outside.matchAll(/"SetStudioModeEnabled"\s*,\s*\{([^}]*)\}/g)].map((m) => m[1].trim());
    expect(enables).toEqual(["studioModeEnabled: true", "studioModeEnabled: true"]);
    expect(outside.match(/SetStudioModeEnabled/g)).toHaveLength(2);

    const h = await vendorHarness();
    await expect(internals(h.client).tbarFallback({ position: 1, release: true })).rejects.toThrow();
    await expect(internals(h.client).tbarFallback("leaveStudioMode")).rejects.toThrow();
    const off = await vendorHarness("badTbar");
    await expect(internals(off.client).tbarFallback({ position: 0, release: true })).rejects.toThrow();
  });
});

// ---------------------------------------------------------------------------------------------------------------------
describe("S9–S11 the backend's answer table, Uncertain and the fence", () => {
  function scripted(answers: Array<Record<string, unknown> | Error>): { call: TbarVendorCall; sent: Array<[string, Record<string, unknown>]> } {
    const sent: Array<[string, Record<string, unknown>]> = [];
    const call: TbarVendorCall = async (type, data) => {
      sent.push([type, data]);
      const next = answers.shift();
      if (next === undefined) throw new Error("no scripted answer");
      if (next instanceof Error) throw next;
      return next;
    };
    return { call, sent };
  }
  /** A whole ok answer to a write of throw "t" (fields as the contract gives them), with `extra` laid over it. */
  const whole = (extra: Record<string, unknown> = {}): Record<string, unknown> =>
    ({ ok: true, epoch: 4, throw: "t", active: true, cursor: 0.4, ...extra });
  const read = (tick: number, extra: Record<string, unknown> = {}) =>
    ({ ok: true, tick, max: 1023, epoch: 4, throw: "t", active: tick > 0, cursor: tick / 1023, ...extra });

  it("reads a move's answer row by row", async () => {
    const at = 300 / 1023;
    const to = 400 / 1023;
    const cases: Array<{ answer: Record<string, unknown> | Error; expect: "done" | "uncertain" | "refusal" | "moved" | "noStart"; actual?: number }> = [
      { answer: whole({ tick: 400 }), expect: "done" },
      // An ok answer is a confirmation only when whole and naming the throw: anything less is unclear.
      { answer: { ok: true, tick: 400 }, expect: "uncertain" },
      { answer: whole({ tick: 400, throw: "other" }), expect: "uncertain" },
      { answer: whole({ tick: 400, epoch: -1 }), expect: "uncertain" },
      { answer: whole({ tick: 400, active: "yes" }), expect: "uncertain" },
      { answer: whole({ tick: 400, cursor: 2 }), expect: "uncertain" },
      { answer: whole({ tick: 400, throw: undefined }), expect: "uncertain" },
      { answer: { ok: true, tick: 401 }, expect: "uncertain" },
      { answer: { ok: true, tick: 400.5 }, expect: "uncertain" },
      { answer: { ok: true }, expect: "uncertain" },
      { answer: { ok: false, error_code: "tbar_moved", actual: 512 }, expect: "moved", actual: 512 },
      { answer: { ok: false, error_code: "tbar_moved", actual: 5000 }, expect: "moved" },
      { answer: { ok: false, error_code: "tbar_moved", actual: 3.5 }, expect: "moved" },
      { answer: { ok: false, error_code: "tbar_no_throw" }, expect: "moved" },
      { answer: { ok: false, error_code: "tbar_no_start" }, expect: "noStart" },
      ...["tbar_no_studio_mode", "tbar_no_slider", "tbar_busy", "tbar_stale", "tbar_timeout", "shutting_down",
        "missing_parameter", "invalid_parameter"].map((code) => ({ answer: { ok: false, error_code: code }, expect: "refusal" as const })),
      { answer: { ok: false, error_code: "tbar_unconfirmed" }, expect: "uncertain" },
      { answer: { ok: false, error_code: "something_new" }, expect: "uncertain" },
      { answer: { ok: false }, expect: "uncertain" },
      { answer: {}, expect: "uncertain" },
      { answer: new ObsVendorError("No request was found by that name.", 600), expect: "refusal" },
      // 604 is not obs-websocket's "no such request": the step may have been written.
      { answer: new ObsVendorError("InvalidResourceState", 604), expect: "uncertain" },
      { answer: new ObsVendorError("timeout", 504), expect: "uncertain" },
      { answer: new ObsVendorError("reset", 500), expect: "uncertain" },
      { answer: new ObsVendorError("not ready", 207), expect: "uncertain" }
    ];
    expect(TBAR_NOTHING_WRITTEN_CODES.size).toBe(11); // ten rows; the parameter row has two codes
    for (const c of cases) {
      const { call } = scripted([c.answer]);
      const backend = new NativeTbarVendor(call, { epoch: 4 });
      const result = backend.move(at, to, "t").then(() => "done", (e: unknown) => e);
      const outcome = await result;
      if (c.expect === "done") {
        expect(outcome).toBe("done");
      } else if (c.expect === "uncertain") {
        expect(outcome).toBeInstanceOf(NativeTbarUncertain);
        expect(backend.isUncertain()).toBe(true);
      } else {
        expect(outcome).toBeInstanceOf(NativeTbarRefusal);
        const reason = (outcome as NativeTbarRefusal).reason;
        expect(reason).toBe(c.expect === "refusal" ? "step" : c.expect);
        if (c.expect === "moved") expect((outcome as NativeTbarRefusal).actual).toBe(c.actual);
        expect(backend.isUncertain()).toBe(false);
      }
    }
  });

  it("reads a release's answer the same way: done only with the slider parked at 0 and the throw no longer open", async () => {
    const parked = (extra: Record<string, unknown> = {}) => whole({ tick: 0, throw: "", active: false, cursor: 0, ...extra });
    for (const [answer, done] of [[parked(), true], [{ ok: true, tick: 0 }, false], [{ ok: true, tick: 0, throw: "" }, false],
      [parked({ tick: 1023 }), false], [parked({ tick: 1 }), false], [parked({ throw: "t" }), false], [parked({ epoch: undefined }), false],
      [parked({ cursor: Number.NaN }), false], [parked({ tick: -1 }), false], [{ ok: false, error_code: "tbar_unconfirmed" }, false]] as const) {
      const backend = new NativeTbarVendor(scripted([answer]).call, { epoch: 1 });
      const outcome = await backend.release(0.9, "take", "t").then(() => "done", (e: unknown) => e);
      if (done) expect(outcome).toBe("done");
      else expect(outcome).toBeInstanceOf(NativeTbarUncertain);
    }
  });

  it("a failed read is a refusal and never sets Uncertain; a read must be whole", async () => {
    for (const answer of [new ObsVendorError("timeout", 504), { ok: false, error_code: "tbar_no_slider", epoch: 1 },
      { ok: true, tick: 2000, epoch: 1, throw: "", active: false, cursor: 0 }, { ok: true, tick: 1, epoch: 1, throw: "", active: "yes", cursor: 0 },
      { ok: true, tick: 1, epoch: 1, throw: "x".repeat(65), active: false, cursor: 0 }, {}]) {
      const backend = new NativeTbarVendor(scripted([answer]).call, { epoch: 1 });
      await expect(backend.readState()).rejects.toBeInstanceOf(NativeTbarRefusal);
      expect(backend.isUncertain()).toBe(false);
    }
    expect(parseTbarRead(read(5))).toMatchObject({ tick: 5, epoch: 4, throwName: "t" });
    expect(tbarReadOpen({ active: true, cursor: 0 })).toBe(true); // started, cursor still 0: open
    expect(tbarReadOpen({ active: true, cursor: 1 })).toBe(false);
    expect(tbarReadOpen({ active: false, cursor: 0.5 })).toBe(false);
    expect(tbarAnsweredFromObsThread({ ok: false, error_code: "tbar_no_studio_mode", epoch: 3 })).toBe(true);
    expect(tbarAnsweredFromObsThread({ ok: false, error_code: "tbar_timeout", epoch: 3 })).toBe(false);
  });

  it("S10 after an unclear write the next thing sent is a fenced read, and nothing else goes until one is answered from OBS's thread", async () => {
    const { call, sent } = scripted([
      { ok: false, error_code: "tbar_unconfirmed" }, // the move: unclear
      new ObsVendorError("timeout", 504), // the fenced read: no answer
      { ok: false, error_code: "tbar_timeout", epoch: 5 }, // fenced read answered at the door: proves nothing
      read(300, { epoch: 6 }), // fenced read answered from OBS's thread, slider still where the step starts
      whole({ tick: 350 })
    ]);
    const backend = new NativeTbarVendor(call, { epoch: 4 });
    await expect(backend.move(300 / 1023, 320 / 1023, "t")).rejects.toBeInstanceOf(NativeTbarUncertain);
    await expect(backend.move(300 / 1023, 350 / 1023, "t")).rejects.toBeInstanceOf(NativeTbarRefusal);
    expect(backend.isUncertain()).toBe(true);
    await expect(backend.read()).rejects.toBeInstanceOf(NativeTbarRefusal);
    expect(backend.isUncertain()).toBe(true);
    await expect(backend.move(300 / 1023, 350 / 1023, "t")).resolves.toBeCloseTo(350 / 1023, 9);
    expect(backend.isUncertain()).toBe(false);
    expect(sent.map(([type, data]) => [type, data.fence === true])).toEqual([
      ["tbar_move", false], ["tbar_read", true], ["tbar_read", true], ["tbar_read", true], ["tbar_move", false]
    ]);
    expect(sent[4][1]).toMatchObject({ epoch: 6, from: 300, to: 350, throw: "t" });
  });

  it("S10 an unanswered move, a reconnect, its fence and a new throw: the old move delivered late is refused", async () => {
    const h = await vendorHarness();
    await h.client.nudgeTbar(0.2);
    h.server.holdNextTbar("tbar_move");
    await h.client.nudgeTbar(0.1); // unanswered: the closer reads (fenced) and cancels the throw from where it is
    expect(h.server.manualTransitionActive).toBe(false);
    h.client.reconnectNow();
    await vi.waitFor(() => expect(h.client.getStatus().kind).toBe("connected"), { timeout: 3000 });
    await vi.waitFor(() => expect(h.client.getCatalog().currentPreviewScene).not.toBe(h.client.getCatalog().currentProgramScene), { timeout: 3000 });
    await h.client.nudgeTbar(0.4);
    expect(h.server.nativeSlider).toBe(nativeTick(0.4));
    // The old move reached the door before the new sign-in (refused: the closer's fence had already passed it).
    expect(h.server.heldTbarCount()).toBe(0);
    const old = h.server.tbarLog.find((e) => e.requestType === "tbar_move" && e.requestData.to === nativeTick(0.3));
    expect(old?.reply).toMatchObject({ error_code: "tbar_stale" });
    expect(h.server.nativeSlider).toBe(nativeTick(0.4));
  });

  it("S11 tbar_stale: A's held move, B fences, A's move delivered: dropped, sent once, and A's next action reads first", async () => {
    const { server, port } = await startServer("tbar");
    const a = await connectTo(server, port, { timeouts: { read: 1000, move: 3000 } });
    await a.client.nudgeTbar(0.2);
    const before = throwState(a.client);
    server.holdNextTbar("tbar_move");
    const pending = a.client.nudgeTbar(0.1);
    await vi.waitFor(() => expect(server.heldTbarCount()).toBe(1), { timeout: 2000 });
    const b = await connectTo(server, port, { waitPreview: false }); // B's sign-in fence
    expect(route(b.client)).toBe("vendor");
    server.deliverHeldTbar();
    await expect(pending).resolves.toBeCloseTo(0.2, 9);
    expect(server.tbarLog[server.tbarLog.length - 1].reply).toMatchObject({ error_code: "tbar_stale" });
    expect(throwState(a.client)).toEqual(before);
    const aName = internals(a.client).nativeThrow.name;
    expect(server.tbarRequests("tbar_move").filter((m) => m.throw === aName)).toHaveLength(2); // never sent again
    const count = server.tbarLog.length;
    await a.client.nudgeTbar(0.1);
    expect(server.tbarLog.slice(count).map((e) => e.requestType)).toEqual(["tbar_read", "tbar_move"]);
    expect(server.nativeSlider).toBe(nativeTick(0.3));
  });
});

// ---------------------------------------------------------------------------------------------------------------------
describe("S12 the transition's state comes from Midi Fadester", () => {
  for (const transition of ["Cut", "Stinger", "Swipe", "Fade (scene's own, cursor 0 after the start)"]) {
    it(`throws, takes, cancels and picks up with ${transition}, while obs-websocket's cursor is wrong on purpose`, async () => {
      const h = await vendorHarness();
      h.server.currentTransitionName = transition.startsWith("Fade") ? "Fade" : transition;
      h.server.tbarStartedCursorZero = transition.startsWith("Fade");
      h.server.wsCursorWrong = 0;
      const live = h.client.getCatalog().currentProgramScene;
      const next = h.client.getCatalog().currentPreviewScene;
      await h.client.nudgeTbar(0.2);
      await h.client.nudgeTbar(0.2);
      expect(h.server.nativeSlider).toBe(nativeTick(0.4));
      expect(h.client.getCatalog().tbarPosition).toBeCloseTo(0.4, 9);
      expect(await internals(h.client).readTransitionCursor(internals(h.client).controlGeneration)).toBeGreaterThan(0);
      await h.client.takeTbar();
      expect(h.server.programSceneName).toBe(next);
      expect(h.server.previewSceneName).toBe(live);
      expect(h.server.tbarCompletionCount).toBe(1);
      expect(h.client.getCatalog().tbarPosition).toBe(0);

      // Cancel of a new throw.
      await new Promise((r) => setTimeout(r, 350));
      await h.client.nudgeTbar(0.3);
      await h.client.setTbarPosition(0);
      expect(h.server.manualTransitionActive).toBe(false);
      expect(h.server.programSceneName).toBe(next);
      expect(h.server.tbarAbortCount).toBe(1);

      // A fade a hand opened: picked up and finished by the dial.
      h.server.wsCursorWrong = 1;
      h.server.handMovesSlider(300);
      await h.client.nudgeTbar(0.1);
      expect(h.server.nativeSlider).toBe(nativeTick(300 / 1023 + 0.1));
      await h.client.takeTbar();
      expect(h.server.manualTransitionActive).toBe(false);
      expect(h.server.tbarCompletionCount).toBe(2);
    });
  }
});

// ---------------------------------------------------------------------------------------------------------------------
describe("S13–S18 the outcomes of a step", () => {
  it("S13 a refusal mid-throw is dropped and changes none of the five fields", async () => {
    const h = await vendorHarness();
    await h.client.nudgeTbar(0.2);
    const before = throwState(h.client);
    for (const code of ["tbar_busy", "tbar_no_slider", "tbar_no_studio_mode", "tbar_timeout"]) {
      h.server.tbarAnswerNext.set("tbar_move", { code });
      await expect(h.client.nudgeTbar(0.1)).resolves.toBeCloseTo(0.2, 9);
      expect(throwState(h.client)).toEqual(before);
    }
    await h.client.nudgeTbar(0.1); // and the next turn goes on
    expect(h.server.nativeSlider).toBe(nativeTick(0.3));
  });

  it("S13 a refusal on a picked-up slider's first read is dropped", async () => {
    // A fade a hand left open before the dial connected: picked up on connecting (no throw of the dial's yet).
    const { server, port } = await startServer("tbar");
    server.handMovesSlider(300);
    const h = await connectTo(server, port, { waitPreview: false });
    await vi.waitFor(() => expect(internals(h.client).pickedUpNativeSlider).toBe(true), { timeout: 3000 });
    expect(internals(h.client).nativeThrow).toBeNull();
    const before = throwState(h.client);
    const begin = vi.spyOn(internals(h.client), "beginNativeThrowVendor");
    const count = server.tbarLog.length;
    server.tbarAnswerNext.set("tbar_read", { code: "tbar_no_slider" });
    await expect(h.client.nudgeTbar(0.1)).resolves.toBeCloseTo(300 / 1023, 9);
    // The path taken: the picked-up throw's first read, refused, and nothing after it.
    expect(begin).toHaveBeenCalledTimes(1);
    await expect(begin.mock.results[0].value).resolves.toBe("dropped");
    expect(server.tbarLog.slice(count).map((e) => [e.requestType, e.reply?.error_code])).toEqual([["tbar_read", "tbar_no_slider"]]);
    expect(throwState(h.client)).toEqual(before);
    // The next turn reads again and goes on, taking the throw over.
    await h.client.nudgeTbar(0.1);
    expect(server.nativeSlider).toBe(nativeTick(300 / 1023 + 0.1));
  });

  it("S13 a closer that stops (no proven read) drops the step and leaves the throw remembered", async () => {
    const h = await vendorHarness();
    await h.client.nudgeTbar(0.2);
    const before = throwState(h.client);
    h.server.tbarAnswerNext.set("tbar_move", "unconfirmed");
    h.server.tbarAnswerNext.set("tbar_read", "silent");
    await expect(h.client.nudgeTbar(0.1)).resolves.toBeCloseTo(0.2, 9);
    const after = throwState(h.client);
    expect(after).toEqual(before);
    expect(h.server.tbarRequests("tbar_release")).toEqual([]);
  });

  it("S14 the toggle branch is never entered: transitions other than Fade, OBS 34 and the T-bar off", async () => {
    const h = await vendorHarness("tbar", { obsVersion: "34.0.0" });
    h.server.currentTransitionName = "Cut";
    await h.client.nudgeTbar(0.5);
    await h.client.takeTbar();
    expect(h.server.tbarCompletionCount).toBe(1);
    const off = await vendorHarness("silent");
    await off.client.nudgeTbar(0.5);
    expect(internals(off.client).throwBackend).toBe("none");
  });

  it("S15 a refused first move from rest clears the throw and returns 0; tbar_no_start says 'choose a different scene'", async () => {
    const h = await vendorHarness();
    h.server.tbarAnswerNext.set("tbar_move", { code: "tbar_busy" });
    await expect(h.client.nudgeTbar(0.2)).resolves.toBe(0);
    expect(throwState(h.client)).toMatchObject({ nativeThrow: null, tbarThrow: null, throwBackend: "none", tbarPosition: 0 });
    h.server.tbarNoStart = true;
    await expect(h.client.nudgeTbar(0.2)).rejects.toMatchObject({ code: 409 });
    await h.client.nudgeTbar(0.2).catch((e: { text?: { key?: string } }) => expect(JSON.stringify(e)).toContain("mixerChooseDifferent"));
    expect(throwState(h.client)).toMatchObject({ nativeThrow: null, tbarThrow: null, throwBackend: "none", tbarPosition: 0 });
    expect(internals(h.client).nativeReach).not.toBe("unreachable");
    h.server.tbarNoStart = false;
    await h.client.nudgeTbar(0.2);
    expect(h.server.nativeSlider).toBe(nativeTick(0.2));
  });

  it("S16 a take that could not be done is dropped or throws: never 0 as if finished, never the toggle", async () => {
    const h = await vendorHarness();
    h.server.tbarAnswerNext.set("tbar_move", { code: "tbar_busy" });
    await expect(h.client.takeTbar()).rejects.toBeTruthy(); // from rest: the opening move was refused
    expect(h.server.tbarCompletionCount).toBe(0);
    await h.client.nudgeTbar(0.4);
    h.server.tbarAnswerNext.set("tbar_release", { code: "tbar_busy" });
    await expect(h.client.takeTbar()).resolves.toBeCloseTo(0.4, 9);
    expect(h.server.manualTransitionActive).toBe(true);
    await expect(h.client.takeTbar()).resolves.toBe(0);
    expect(h.server.tbarCompletionCount).toBe(1);
  });

  it("S16 a take from rest opens the throw one step short of the end, then releases it once", async () => {
    const h = await vendorHarness();
    const next = h.client.getCatalog().currentPreviewScene;
    await expect(h.client.takeTbar()).resolves.toBe(0);
    expect(h.server.tbarRequests("tbar_move")).toEqual([expect.objectContaining({ from: 0, to: nativeTick(NATIVE_NEAR_END) })]);
    expect(h.server.tbarRequests("tbar_release")).toEqual([expect.objectContaining({ from: 1022, end: "take" })]);
    expect(h.server.programSceneName).toBe(next);
  });

  it("S17 Cancel and take are one release each; a refused release is not marked released and the next press releases", async () => {
    const h = await vendorHarness();
    await h.client.nudgeTbar(0.3);
    await h.client.setTbarPosition(0);
    expect(h.server.tbarRequests("tbar_release")).toEqual([expect.objectContaining({ from: nativeTick(0.3), end: "cancel" })]);
    await h.client.nudgeTbar(0.6);
    h.server.tbarAnswerNext.set("tbar_release", { code: "tbar_busy" });
    await h.client.takeTbar();
    expect(internals(h.client).nativeThrow.released).toBe(false);
    await h.client.takeTbar();
    expect(h.server.tbarRequests("tbar_release").map((r) => r.end)).toEqual(["cancel", "take", "take"]);
    expect(tbarReplies(h.server, "tbar_release").map((r) => r?.ok)).toEqual([true, false, true]);
    expect(h.server.tbarCompletionCount).toBe(1);
  });

  it("S18 recoverFailedNativeThrow is the closer; entered for a refusal it returns at once and sends nothing", async () => {
    const h = await vendorHarness();
    await h.client.nudgeTbar(0.3);
    const c = internals(h.client);
    const own = c.nativeThrow;
    const count = h.server.tbarLog.length;
    await expect(c.recoverFailedNativeThrow(null, own, false, "", false, c.controlGeneration, new NativeTbarRefusal("busy", "step")))
      .resolves.toBeCloseTo(0.3, 9);
    expect(h.server.tbarLog.length).toBe(count);
    await expect(c.recoverFailedNativeThrow(null, own, false, "", false, c.controlGeneration, new NativeTbarUncertain("?")))
      .resolves.toBe(0);
    expect(h.server.tbarLog.slice(count).map((e) => [e.requestType, e.requestData.fence ?? e.requestData.end])).toEqual([
      ["tbar_read", true], ["tbar_release", "cancel"]
    ]);
  });
});

// ---------------------------------------------------------------------------------------------------------------------
describe("S19 the closer", () => {
  async function unsettledThrowNearTheOtherEnd(): Promise<Harness> {
    const h = await vendorHarness();
    await h.client.nudgeTbar(0.2);
    // A move toward the far end lands, its answer is unclear, and the closer cannot read: the throw stays remembered.
    h.server.tbarAnswerNext.set("tbar_move", "unconfirmed");
    h.server.tbarAnswerNext.set("tbar_read", "silent");
    await h.client.nudgeTbar(0.7);
    expect(h.server.nativeSlider).toBe(nativeTick(0.9));
    expect(internals(h.client).nativeThrow?.unsettled).toBe(true);
    return h;
  }

  it("an unclear move that landed near the other end, then Cancel → cancelled, not finished", async () => {
    const h = await unsettledThrowNearTheOtherEnd();
    const live = h.server.programSceneName;
    await h.client.setTbarPosition(0);
    expect(h.server.tbarRequests("tbar_release")).toEqual([expect.objectContaining({ from: nativeTick(0.9), end: "cancel" })]);
    expect(h.server.manualTransitionActive).toBe(false);
    expect(h.server.programSceneName).toBe(live);
    expect(h.server.tbarCompletionCount).toBe(0);
  });

  it("the same, then a take → finished", async () => {
    const h = await unsettledThrowNearTheOtherEnd();
    const next = h.client.getCatalog().currentPreviewScene;
    await h.client.takeTbar();
    expect(h.server.tbarRequests("tbar_release")).toEqual([expect.objectContaining({ from: nativeTick(0.9), end: "take" })]);
    expect(h.server.programSceneName).toBe(next);
    expect(h.server.tbarCompletionCount).toBe(1);
  });

  it("a tick the app never used → nothing written, the dial lets go", async () => {
    const h = await unsettledThrowNearTheOtherEnd();
    h.server.handMovesSlider(500);
    await expect(h.client.setTbarPosition(0)).rejects.toMatchObject({ code: 409 });
    expect(h.server.tbarRequests("tbar_release")).toEqual([]);
    expect(h.server.nativeSlider).toBe(500);
    expect(internals(h.client).nativeThrow).toBeNull();
  });

  it("the operator finished the throw and another started a new one at the same tick → nothing written", async () => {
    const { server, port } = await startServer("tbar");
    const a = await connectTo(server, port);
    await a.client.nudgeTbar(0.2);
    server.tbarAnswerNext.set("tbar_move", "unconfirmed");
    server.tbarAnswerNext.set("tbar_read", "silent");
    await a.client.nudgeTbar(0.7);
    const tick = server.nativeSlider;
    // The operator finishes it in OBS's window; B starts a new throw and puts it on the same tick.
    server.handMovesSlider(1023);
    server.manualTransitionActive = false;
    server.nativeSlider = 0;
    [server.programSceneName, server.previewSceneName] = [server.manualTransitionTarget, server.programSceneName];
    const b = await connectTo(server, port);
    await b.client.nudgeTbar(tick / 1023);
    expect(server.nativeSlider).toBe(tick);
    const releases = server.tbarRequests("tbar_release").length;
    await expect(a.client.setTbarPosition(0)).rejects.toMatchObject({ code: 409 });
    expect(server.tbarRequests("tbar_release").length).toBe(releases);
    expect(server.manualTransitionActive).toBe(true); // B's throw is untouched
    expect(server.nativeSlider).toBe(tick);
  });

  it("a release whose answer was lost: the closer finds tick 0 and the throw closed, and writes nothing", async () => {
    const h = await vendorHarness();
    const next = h.client.getCatalog().currentPreviewScene;
    await h.client.nudgeTbar(0.6);
    h.server.tbarAnswerNext.set("tbar_release", "drop");
    await expect(h.client.takeTbar()).resolves.toBe(0);
    expect(h.server.tbarRequests("tbar_release")).toHaveLength(1);
    expect(h.server.programSceneName).toBe(next);
    expect(internals(h.client).nativeThrow).toBeNull();
  });

  it("a refusal of the closer's release stops it: the throw stays remembered", async () => {
    const h = await unsettledThrowNearTheOtherEnd();
    h.server.tbarAnswerNext.set("tbar_release", { code: "tbar_busy" });
    await h.client.setTbarPosition(0);
    expect(h.server.manualTransitionActive).toBe(true);
    expect(internals(h.client).nativeThrow).not.toBeNull();
    await h.client.setTbarPosition(0);
    expect(h.server.manualTransitionActive).toBe(false);
  });
});

// ---------------------------------------------------------------------------------------------------------------------
describe("S20–S22 picking up, the background read and a throw carried across a reconnect", () => {
  it("S20 a failed read, or the slider at 0 with a transition open: wait, nothing adopted", async () => {
    const h = await vendorHarness();
    h.server.handMovesSlider(300);
    h.server.tbarAnswerNext.set("tbar_read", "silent");
    // The retry's read fails too (scripted again once the first is used).
    const orig = h.server.tbarAnswerNext;
    const count = h.server.tbarLog.length;
    const turning = h.client.nudgeTbar(0.1);
    await vi.waitFor(() => expect(h.server.tbarLog.length).toBeGreaterThan(count), { timeout: 2000 });
    orig.set("tbar_read", "silent");
    await expect(turning).resolves.toBe(0);
    expect(h.server.tbarRequests("tbar_move")).toEqual([]);
    expect(internals(h.client).pickedUpNativeSlider).toBe(false);

    h.server.handMovesSlider(0);
    h.server.manualTransitionActive = false;
    h.server.timedTransitionActive = true; // a Fade key's transition: slider at 0, transition open
    await expect(h.client.nudgeTbar(0.1)).resolves.toBe(0);
    expect(h.server.tbarRequests("tbar_move")).toEqual([]);
  });

  it("S20 the slider above 0 with a transition open: adopted, going on with the read's name", async () => {
    const { server, port } = await startServer("tbar");
    const other = await connectTo(server, port);
    await other.client.nudgeTbar(0.3); // another app's throw, with its own name
    const otherName = server.tbarRecord?.name;
    const h = await connectTo(server, port, { waitPreview: false });
    await vi.waitFor(() => expect(internals(h.client).pickedUpNativeSlider).toBe(true), { timeout: 3000 });
    await h.client.nudgeTbar(0.1);
    expect(server.tbarRequests("tbar_move").at(-1)).toMatchObject({ throw: otherName, to: nativeTick(0.4) });
    // A fade a hand opened has no name: the dial makes one and Midi Fadester takes the throw over with it.
    other.client.stop();
    const fresh = await vendorHarness();
    fresh.server.handMovesSlider(250);
    await fresh.client.nudgeTbar(0.1);
    const move = fresh.server.tbarRequests("tbar_move").at(-1)!;
    expect(typeof move.throw).toBe("string");
    expect((move.throw as string).length).toBeGreaterThan(0);
    expect(fresh.server.tbarRecord?.name).toBe(move.throw);
  });

  it("S21 refreshNativeTbar only sets the status: a failing background read during a throw changes nothing", async () => {
    const h = await vendorHarness();
    await h.client.refreshNativeTbar();
    expect(h.client.getNativeTbarStatus()).toBe("following");
    await h.client.nudgeTbar(0.3);
    const before = throwState(h.client);
    h.server.tbarAnswerNext.set("tbar_read", { code: "tbar_no_slider" });
    await h.client.refreshNativeTbar();
    expect(throwState(h.client)).toEqual(before);
    expect(h.client.getNativeTbarStatus()).toBe("vendorRefused"); // "Midi Fadester could not move the T-bar."
    await h.client.nudgeTbar(0.1);
    expect(h.server.nativeSlider).toBe(nativeTick(0.4));
    expect(h.client.getNativeTbarStatus()).toBe("following");
  });

  it("says Midi Fadester could not move the T-bar after its own refusal, and nothing of it for the answers that are not about the T-bar", async () => {
    const h = await vendorHarness();
    await h.client.refreshNativeTbar();
    const states: string[] = [];
    h.client.on("directStateChanged", () => states.push(h.client.getNativeTbarStatus()));
    await h.client.nudgeTbar(0.3);
    h.server.tbarAnswerNext.set("tbar_move", { code: "tbar_no_slider" });
    await h.client.nudgeTbar(0.1);
    expect(h.client.getNativeTbarStatus()).toBe("vendorRefused");
    expect(states).toContain("vendorRefused"); // the settings page is told at once
    await h.client.nudgeTbar(0.1);
    expect(h.client.getNativeTbarStatus()).toBe("following");
    for (const code of ["tbar_stale", "tbar_moved"]) {
      const fresh = await vendorHarness();
      await fresh.client.refreshNativeTbar();
      await fresh.client.nudgeTbar(0.3);
      fresh.server.tbarAnswerNext.set("tbar_move", { code });
      await fresh.client.nudgeTbar(0.1).catch(() => undefined);
      expect(fresh.client.getNativeTbarStatus()).toBe("following");
    }
    const noStart = await vendorHarness();
    await noStart.client.refreshNativeTbar();
    noStart.server.tbarNoStart = true;
    await noStart.client.nudgeTbar(0.2).catch(() => undefined);
    expect(noStart.client.getNativeTbarStatus()).toBe("following");
  });

  it("S22 a throw carried across a reconnect keeps its OBS run and name, and counts only on the same run", async () => {
    const h = await vendorHarness();
    const live = h.client.getCatalog().currentProgramScene;
    await h.client.nudgeTbar(0.3);
    const name = internals(h.client).nativeThrow.name;
    let saved: Internals = null;
    h.client.once("statusChanged", () => { saved = { ...internals(h.client).disconnectedThrow }; });
    h.client.reconnectNow();
    await vi.waitFor(() => expect(saved).not.toBeNull(), { timeout: 2000 });
    expect(saved).toMatchObject({ instance: h.server.tbarInstance, name, wasNative: true });
    // Same OBS run, a fenced read naming the throw on the dial's own tick: it goes on as the dial's own.
    await vi.waitFor(() => expect(internals(h.client).nativeThrow?.name).toBe(name), { timeout: 3000 });
    expect(internals(h.client).pickedUpNativeSlider).toBe(false);
    expect(h.client.getTbarScenes().live).toBe(live); // the remembered start, same OBS run
    await h.client.nudgeTbar(0.1);
    expect(h.server.tbarRequests("tbar_move").at(-1)).toMatchObject({ throw: name, to: nativeTick(0.4) });

    // Another OBS run (a new instance): the remembered throw is not used; the open fade is a plain pickup.
    const other = await vendorHarness();
    await other.client.nudgeTbar(0.3);
    other.server.tbarInstance = "mf-instance-2";
    other.client.reconnectNow();
    await vi.waitFor(() => expect(internals(other.client).pickedUpNativeSlider).toBe(true), { timeout: 3000 });
    expect(other.client.getTbarScenes().live).toBe("");
  });

  it("S22 the same when the link drops by itself", async () => {
    const { server, port } = await startServer("tbar");
    const factory = vi.fn(() => undefined);
    const client = new DirectObsClient({ host: "127.0.0.1", port, password: "" }, {
      nativeTbar: factory, nativePlatform: "win32", tbarVendorTimeoutsMs: FAST, tbarRouteOverride: "", baseReconnectMs: 20, maxReconnectMs: 40
    });
    clients.push(client);
    client.start();
    await vi.waitFor(() => expect(client.getCatalog().currentPreviewScene).not.toBe(client.getCatalog().currentProgramScene), { timeout: 3000 });
    const live = client.getCatalog().currentProgramScene;
    await client.nudgeTbar(0.3);
    const name = internals(client).nativeThrow.name;
    let saved: Internals = null;
    client.once("statusChanged", () => { saved = { ...internals(client).disconnectedThrow }; });
    server.dropClients();
    await vi.waitFor(() => expect(saved).not.toBeNull(), { timeout: 2000 });
    expect(saved).toMatchObject({ instance: server.tbarInstance, name });
    await vi.waitFor(() => expect(internals(client).nativeThrow?.name).toBe(name), { timeout: 3000 });
    expect(client.getTbarScenes().live).toBe(live);
    await client.takeTbar();
    expect(server.tbarCompletionCount).toBe(1);
  });

  it("S22 a remembered throw whose release was sent goes to the closer on the same OBS run, with that release's end", async () => {
    const h = await vendorHarness();
    await h.client.nudgeTbar(0.4);
    const c = internals(h.client);
    const own = c.nativeThrow;
    // As if the take's release went out and the connection dropped before its answer.
    c.abandonNativeThrow();
    c.disconnectedThrow = {
      live: own.live, next: h.server.manualTransitionTarget, at: own.at, wasNative: true,
      instance: h.server.tbarInstance, name: own.name, released: true, releasedEnd: "take", lastSent: own.lastSent
    };
    await expect(c.queueTbar((g: number) => c.pickUpOpenFade(g))).resolves.toBe(true);
    expect(h.server.tbarRequests("tbar_release")).toEqual([expect.objectContaining({ end: "take", throw: own.name })]);
    expect(h.server.tbarCompletionCount).toBe(1);
  });
});

// S23: tests/tbar-safety-vectors-vendor.test.ts (the shared safety vectors) and tests/tbar-recovery.test.ts (both routes).

// ---------------------------------------------------------------------------------------------------------------------
describe("S24 the T-bar lines in 13 languages", () => {
  const plugin = resolve(process.cwd(), "io.github.jbrick2070.fadester-for-obs.sdPlugin");
  const languages = ["en", "de", "es", "fr", "it", "ja", "ko", "nl", "pt_BR", "ru", "tr", "zh_CN", "zh_TW"];
  it("has sliderNoAnswer, and sliderVersion / sliderRemote name Midi Fadester, in every Localization.pi", () => {
    for (const lang of languages) {
      const pi = (JSON.parse(readFileSync(resolve(plugin, `${lang}.json`), "utf8")) as { Localization: { pi: Record<string, string> } }).Localization.pi;
      for (const key of ["sliderNoAnswer", "sliderVersion", "sliderRemote", "sliderVendorRefused"]) {
        expect(pi[key], `${lang} ${key}`).toContain("Midi Fadester");
        expect(pi[key], `${lang} ${key}`).not.toMatch(/\bTake\b|\bAI\b/);
      }
    }
    expect((JSON.parse(readFileSync(resolve(plugin, "en.json"), "utf8")) as { Localization: { pi: Record<string, string> } }).Localization.pi).toMatchObject({
      sliderVersion: "OBS's on-screen T-bar moves with this dial in OBS 33, or with Midi Fadester installed. Fading still works.",
      sliderRemote: "OBS's on-screen T-bar moves with this dial when OBS is on this computer, or has Midi Fadester installed. Fading still works.",
      sliderNoAnswer: "Midi Fadester in OBS did not answer, so the T-bar is off for now. The other keys still work.",
      sliderVendorRefused: "Midi Fadester could not move the T-bar."
    });
    const generated = readFileSync(resolve(plugin, "ui/i18n.js"), "utf8");
    expect(generated.match(/"sliderNoAnswer"/g)).toHaveLength(languages.length);
    expect(generated.match(/"sliderVendorRefused"/g)).toHaveLength(languages.length);
    expect(readFileSync(resolve(plugin, "ui/obs-fader-dial.html"), "utf8")).toContain('noAnswer: "sliderNoAnswer", vendorRefused: "sliderVendorRefused"');
  });
});

// ---------------------------------------------------------------------------------------------------------------------
describe("code review r1 (agy, Codex) on 4a67b0e", () => {
  it("a release answered ok without the park (tick 0, throw closed) is unclear: fenced read and the closer, not a closed throw", async () => {
    const h = await vendorHarness();
    const next = h.client.getCatalog().currentPreviewScene;
    await h.client.nudgeTbar(0.6);
    h.server.tbarAnswerNext.set("tbar_release", { written: { ok: true, tick: 1023 } });
    const count = h.server.tbarLog.length;
    await expect(h.client.takeTbar()).resolves.toBe(0);
    expect(h.server.tbarLog.slice(count).map((e) => [e.requestType, e.requestData.fence ?? e.requestData.end])).toEqual([
      ["tbar_release", "take"], ["tbar_read", true]
    ]);
    expect(h.server.programSceneName).toBe(next);
    expect(internals(h.client).nativeThrow).toBeNull();
  });

  it("a first move whose answer was lost before a reconnect is kept, and on the same OBS run proven and taken on as the dial's", async () => {
    const { server, port } = await startServer("tbar");
    const h = await connectTo(server, port, { timeouts: { read: 1000, move: 3000 } });
    server.tbarAnswerNext.set("tbar_move", "drop"); // the move lands, its answer never comes
    const turning = h.client.nudgeTbar(0.2).catch(() => undefined);
    await vi.waitFor(() => expect(server.nativeSlider).toBe(nativeTick(0.2)), { timeout: 2000 });
    const name = server.tbarRecord?.name;
    let saved: Internals = null;
    h.client.once("statusChanged", () => { saved = { ...internals(h.client).disconnectedThrow }; });
    h.client.reconnectNow();
    await turning;
    expect(saved).toMatchObject({ name, lastSent: nativeTick(0.2), instance: server.tbarInstance });
    await vi.waitFor(() => expect(internals(h.client).nativeThrow?.name).toBe(name), { timeout: 3000 });
    await h.client.setTbarPosition(0);
    expect(server.tbarRequests("tbar_release")).toEqual([expect.objectContaining({ throw: name, end: "cancel" })]);
    expect(server.manualTransitionActive).toBe(false);
  });

  it("a remembered throw that a hand moved meanwhile is the operator's after the reconnect: nothing adopted, nothing written", async () => {
    const h = await vendorHarness();
    await h.client.nudgeTbar(0.3);
    let saved = false;
    h.client.once("statusChanged", () => { saved = true; h.server.handMovesSlider(500); });
    h.client.reconnectNow();
    await vi.waitFor(() => expect(saved).toBe(true), { timeout: 2000 });
    await vi.waitFor(() => expect(h.client.getStatus().kind).toBe("connected"), { timeout: 3000 });
    await new Promise((r) => setTimeout(r, 150));
    expect(internals(h.client).nativeThrow).toBeNull();
    expect(internals(h.client).pickedUpNativeSlider).toBe(false);
    expect(h.client.getCatalog().tbarPosition).toBe(0);
    expect(h.server.tbarRequests("tbar_release")).toEqual([]);
    expect(h.server.nativeSlider).toBe(500);
  });

  it("a take from rest whose release is refused keeps the throw shown open, and the next take finishes it", async () => {
    const h = await vendorHarness();
    const next = h.client.getCatalog().currentPreviewScene;
    const emitted: number[] = [];
    h.client.on("directStateChanged", () => emitted.push(h.client.getCatalog().tbarPosition));
    h.server.tbarAnswerNext.set("tbar_release", { code: "tbar_busy" });
    await expect(h.client.takeTbar()).resolves.toBeCloseTo(NATIVE_NEAR_END, 9);
    expect(internals(h.client).tbarThrow).toMatchObject({ next });
    expect(emitted.at(-1)).toBeCloseTo(NATIVE_NEAR_END, 9);
    await h.client.refreshCatalog(); // OBS 33 names the open fade's target as Program and Preview
    expect(h.client.getCatalog().currentProgramScene).toBe(h.client.getCatalog().currentPreviewScene);
    await expect(h.client.takeTbar()).resolves.toBe(0);
    expect(h.server.programSceneName).toBe(next);
    expect(h.server.tbarCompletionCount).toBe(1);
  });

  it("a take of a fade a hand left at 1022 takes it over with one move to the end, then releases it", async () => {
    const h = await vendorHarness();
    h.server.handMovesSlider(1022);
    await expect(h.client.takeTbar()).resolves.toBe(0);
    expect(h.server.tbarRequests("tbar_move")).toEqual([expect.objectContaining({ from: 1022, to: 1023 })]);
    expect(h.server.tbarRequests("tbar_release")).toEqual([expect.objectContaining({ from: 1023, end: "take" })]);
    expect(h.server.tbarCompletionCount).toBe(1);
  });

  it("a take of a picked-up throw Midi Fadester holds a record of is one release, with no move", async () => {
    const { server, port } = await startServer("tbar");
    const other = await connectTo(server, port);
    await other.client.nudgeTbar(0.3);
    const h = await connectTo(server, port, { waitPreview: false });
    await vi.waitFor(() => expect(internals(h.client).pickedUpNativeSlider).toBe(true), { timeout: 3000 });
    const moves = server.tbarRequests("tbar_move").length;
    await expect(h.client.takeTbar()).resolves.toBe(0);
    expect(server.tbarRequests("tbar_move").length).toBe(moves);
    expect(server.tbarRequests("tbar_release").at(-1)).toMatchObject({ from: nativeTick(0.3), end: "take" });
  });

  it("a take from rest whose opening move is unclear is closed as a take, not a cancel", async () => {
    const h = await vendorHarness();
    const next = h.client.getCatalog().currentPreviewScene;
    h.server.tbarAnswerNext.set("tbar_move", "unconfirmed");
    await expect(h.client.takeTbar()).resolves.toBe(0);
    expect(h.server.tbarRequests("tbar_release")).toEqual([expect.objectContaining({ from: 1022, end: "take" })]);
    expect(h.server.programSceneName).toBe(next);
  });

  it("a step that rounds to the tick the slider is on sends nothing and starts or takes over nothing", async () => {
    const h = await vendorHarness();
    await expect(h.client.setTbarPosition(0.0001)).resolves.toBe(0);
    expect(h.server.tbarRequests("tbar_move")).toEqual([]);
    expect(internals(h.client).nativeThrow).toBeNull();
  });

  it("the take-over move: an unclear answer goes to the closer, which proves it by the new name and closes the fade", async () => {
    const h = await vendorHarness();
    h.server.handMovesSlider(400);
    await h.client.nudgeTbar(-0.01); // picked up; the turn goes to 0.38 and takes the throw over with a move
    expect(h.server.tbarRecord?.name).toBe(internals(h.client).nativeThrow.name);
    const fresh = await vendorHarness();
    fresh.server.handMovesSlider(400);
    fresh.server.tbarAnswerNext.set("tbar_move", "unconfirmed");
    await fresh.client.takeTbar();
    expect(fresh.server.tbarRequests("tbar_release")).toEqual([expect.objectContaining({ from: 1023, end: "take" })]);
    expect(fresh.server.manualTransitionActive).toBe(false);
  });

  it("Scene loop: a late 'transition ended' while the dial's throw is open (obs-websocket's cursor wrong) changes nothing", async () => {
    const h = await vendorHarness();
    h.server.wsCursorWrong = 0;
    h.server.tbarStartedCursorZero = true;
    await h.client.nudgeTbar(0.3, true);
    h.server.emitObsEvent("SceneTransitionEnded", { transitionName: h.server.currentTransitionName });
    await new Promise((r) => setTimeout(r, 150));
    expect(h.server.previewSceneName).toBe("Scene Preview");
    expect(h.client.getCatalog().tbarPosition).toBeCloseTo(0.3, 9);
    expect(internals(h.client).nativeThrow).not.toBeNull();
  });

  it("today's path never uses a throw remembered on Midi Fadester's route", async () => {
    const h = await vendorHarness("absent");
    expect(route(h.client)).toBe("today");
    h.server.moveNativeSlider(400);
    const c = internals(h.client);
    c.disconnectedThrow = { live: "Scene Live", next: h.server.manualTransitionTarget, at: 0.4, wasNative: true, instance: "mf-other-run", name: "x" };
    const recover = vi.spyOn(c, "recoverFailedNativeThrow");
    await c.queueTbar((g: number) => c.pickUpOpenFade(g));
    expect(recover).not.toHaveBeenCalled();
    expect(c.disconnectedThrow).toBeNull();
  });

  it("a take at rest that waits on Midi Fadester (read failed, a timed transition) is said, never reported as 0", async () => {
    const h = await vendorHarness();
    h.server.tbarAnswerQueue.set("tbar_read", ["silent", "silent"]);
    await expect(h.client.takeTbar()).rejects.toMatchObject({ code: 500 });
    h.server.timedTransitionActive = true;
    await expect(h.client.takeTbar()).rejects.toMatchObject({ code: 500 });
    expect(h.server.tbarRequests("tbar_move")).toEqual([]);
  });

  it("S3 a NotReady scene list keeps no route decision: one decision, after it", async () => {
    const { server, port } = await startServer("tbar");
    server.sceneListNotReadyCount = 1;
    const h = await connectTo(server, port);
    expect(server.sceneListNotReadyCount).toBe(0);
    expect(h.routes).toEqual(["vendor"]);
    expect(server.vendorCallLog.filter((c) => c.requestType === "presence")).toHaveLength(1);
  });

  it("S5 the hello: unanswered twice then answered → Midi Fadester's route, after three hellos", async () => {
    const { server, port } = await startServer("tbar");
    server.presenceSilentCount = 2;
    const h = await connectTo(server, port);
    expect(h.routes).toEqual(["vendor"]);
    expect(server.vendorCallLog.filter((c) => c.requestType === "presence")).toHaveLength(3);
  });

  it("S5 the sign-in fence: refused at the door three times → T-bar off; answered from OBS's thread with Studio Mode off → Midi Fadester's route", async () => {
    const { server, port } = await startServer("tbar");
    server.tbarAnswerQueue.set("tbar_read", [{ code: "tbar_timeout" }, "silent", { code: "tbar_timeout" }]);
    const off = await connectTo(server, port, { waitPreview: false });
    expect(off.routes).toEqual(["off"]);
    expect(server.tbarRequests("tbar_read")).toEqual([{ fence: true }, { fence: true }, { fence: true }]);
    expect(off.factory).not.toHaveBeenCalled();
    off.client.stop();

    const studioOff = await startServer("tbar");
    studioOff.server.studioMode = false;
    const on = await connectTo(studioOff.server, studioOff.port, { waitPreview: false });
    expect(on.routes).toEqual(["vendor"]);
  });

  it("S5 startup busy (tbar_timeout while OBS UI finishes loading): backs off across all busy waits and connects on Midi Fadester's route, or falls back to off if exhausted", async () => {
    expect(TBAR_VENDOR_FENCE_BUSY_WAITS_MS).toEqual([250, 500, 750, 1000, 1250, 1500]);
    const busyWaits = [20, 20, 20, 20, 20, 20];
    const okSrv = await startServer("tbar");
    okSrv.server.tbarAnswerQueue.set("tbar_read", busyWaits.map(() => ({ code: "tbar_timeout" })));
    const okStart = Date.now();
    const ok = await connectTo(okSrv.server, okSrv.port, { waitPreview: false, fenceBusyWaitsMs: busyWaits });
    const okElapsed = Date.now() - okStart;
    expect(ok.routes).toEqual(["vendor"]);
    expect(okSrv.server.tbarRequests("tbar_read").filter((r) => r.fence === true)).toHaveLength(busyWaits.length + 1);
    expect(okElapsed).toBeGreaterThanOrEqual(80); // actually waited between retries
    ok.client.stop();

    const deadSrv = await startServer("tbar");
    deadSrv.server.tbarAnswerQueue.set("tbar_read", Array.from({ length: busyWaits.length + 1 }, () => ({ code: "tbar_timeout" })));
    const dead = await connectTo(deadSrv.server, deadSrv.port, { waitPreview: false, fenceBusyWaitsMs: busyWaits });
    expect(dead.routes).toEqual(["off"]);
    expect(deadSrv.server.tbarRequests("tbar_read").filter((r) => r.fence === true).length).toBeGreaterThanOrEqual(busyWaits.length + 1);
    dead.client.stop();

    // Unanswered -> Busy -> Unanswered: stops at 3 attempts without paying a busy backoff sleep after non-busy failure.
    const mixedSrv = await startServer("tbar");
    mixedSrv.server.tbarAnswerQueue.set("tbar_read", ["silent", { code: "tbar_timeout" }, "silent"]);
    const mixedStart = Date.now();
    const mixed = await connectTo(mixedSrv.server, mixedSrv.port, { waitPreview: false, fenceBusyWaitsMs: [500, 500] });
    expect(mixed.routes).toEqual(["off"]);
    expect(Date.now() - mixedStart).toBeLessThan(400);
    expect(mixedSrv.server.tbarRequests("tbar_read").filter((r) => r.fence === true)).toHaveLength(3);
    mixed.client.stop();

    // Late mixed (Busy x3 -> silent): stops immediately on attempt 4 instead of continuing through all 7 attempts.
    const lateSrv = await startServer("tbar");
    lateSrv.server.tbarAnswerQueue.set("tbar_read", [{ code: "tbar_timeout" }, { code: "tbar_timeout" }, { code: "tbar_timeout" }, "silent"]);
    const late = await connectTo(lateSrv.server, lateSrv.port, { waitPreview: false, fenceBusyWaitsMs: busyWaits });
    expect(late.routes).toEqual(["off"]);
    expect(lateSrv.server.tbarRequests("tbar_read").filter((r) => r.fence === true)).toHaveLength(4);
    late.client.stop();

    // Initially off route (unclear hello) receiving tbar_timeout: keeps 3-attempt cap with zero busy backoff.
    const offBusySrv = await startServer("tbar");
    offBusySrv.server.tbarHello = "badTbar";
    offBusySrv.server.tbarAnswerQueue.set("tbar_read", [{ code: "tbar_timeout" }, { code: "tbar_timeout" }, { code: "tbar_timeout" }]);
    const offStart = Date.now();
    const offBusy = await connectTo(offBusySrv.server, offBusySrv.port, { waitPreview: false, fenceBusyWaitsMs: [500, 500] });
    expect(offBusy.routes).toEqual(["off"]);
    expect(Date.now() - offStart).toBeLessThan(400);
    expect(offBusySrv.server.tbarRequests("tbar_read").filter((r) => r.fence === true)).toHaveLength(3);
    offBusy.client.stop();

    // Stopping during a long backoff wait wakes up immediately without sending a retry or holding the timer.
    const stopSrv = await startServer("tbar");
    stopSrv.server.tbarAnswerQueue.set("tbar_read", [{ code: "tbar_timeout" }]);
    const client = new DirectObsClient(
      { host: "127.0.0.1", port: stopSrv.port, password: "" },
      {
        nativeTbar: vi.fn(() => undefined),
        nativePlatform: "win32",
        tbarVendorTimeoutsMs: { read: 120, move: 120 },
        tbarFenceBusyWaitsMs: [5000]
      }
    );
    clients.push(client);
    client.start();
    await vi.waitFor(() => expect(stopSrv.server.tbarRequests("tbar_read")).toHaveLength(1), { timeout: 2000 });
    const stopAt = Date.now();
    client.stop();
    await new Promise((r) => setTimeout(r, 80));
    expect(Date.now() - stopAt).toBeLessThan(500);
    expect(stopSrv.server.tbarRequests("tbar_read")).toHaveLength(1);
    expect(client.isConnected()).toBe(false);
  });

  it("a fenced read with a negative epoch proves nothing", () => {
    expect(tbarAnsweredFromObsThread({ ok: false, error_code: "tbar_no_studio_mode", epoch: -1 })).toBe(false);
    expect(parseTbarRead({ ok: true, tick: 0, epoch: -1, throw: "", active: false, cursor: 0 })).toBeNull();
  });

  it("the closer: slider at 0 with a transition open is the operator's, nothing written", async () => {
    const h = await vendorHarness();
    await h.client.nudgeTbar(0.2);
    h.server.tbarAnswerNext.set("tbar_move", "unconfirmed");
    h.server.tbarAnswerNext.set("tbar_read", "silent");
    await h.client.nudgeTbar(0.2);
    // Meanwhile the operator ends the throw by hand and a Fade key starts a timed transition.
    h.server.handMovesSlider(0);
    h.server.manualTransitionActive = false;
    h.server.timedTransitionActive = true;
    await expect(h.client.setTbarPosition(0)).rejects.toMatchObject({ code: 409 });
    expect(h.server.tbarRequests("tbar_release")).toEqual([]);
    expect(internals(h.client).nativeThrow).toBeNull();
  });
});

// ---------------------------------------------------------------------------------------------------------------------
describe("code review r2 (Codex, Sonnet) on 5f4d335", () => {
  it("T-bar off with the sign-in fence unanswered: fenced in the background until answered, and nothing older can reach the door after it", async () => {
    const { server, port } = await startServer("tbar");
    server.tbarHello = "silent"; // the sign-in: no hello answered, no fence answered
    const before = server.tbarLog.length;
    const second = await connectTo(server, port, { waitPreview: false });
    expect(route(second.client)).toBe("off");
    expect(server.tbarLog.slice(before).every((e) => e.reply === null)).toBe(true); // nothing answered yet
    server.tbarHello = "badTbar"; // Midi Fadester answers T-bar requests again
    await vi.waitFor(() => expect(server.tbarLog.slice(before).some((e) => e.requestData.fence === true && e.reply?.ok === true)).toBe(true),
      { timeout: 4000 });
    const fences = server.tbarLog.length;
    await new Promise((r) => setTimeout(r, 1300));
    expect(server.tbarLog.length).toBe(fences); // answered once: no more fences
    expect(route(second.client)).toBe("off");
  });

  for (const answer of [{ code: "tbar_busy" }, "silent"] as const) {
    it(`an unclear first move that landed, proven by the closer, whose release is ${typeof answer === "string" ? "unanswered" : "refused"}: shown open, and the next Cancel closes it`, async () => {
      const h = await vendorHarness();
      const live = h.client.getCatalog().currentProgramScene;
      h.server.tbarAnswerNext.set("tbar_move", "unconfirmed");
      h.server.tbarAnswerNext.set("tbar_release", answer);
      await h.client.nudgeTbar(0.2);
      expect(h.server.nativeSlider).toBe(nativeTick(0.2));
      expect(h.server.tbarRequests("tbar_release")).toHaveLength(1); // the closer proved it and tried
      expect(h.client.getCatalog().tbarPosition).toBeCloseTo(0.2, 2); // not 0: OBS's slider is open
      expect(internals(h.client).nativeThrow?.unsettled).toBe(true);
      await h.client.setTbarPosition(0);
      expect(h.server.manualTransitionActive).toBe(false);
      expect(h.server.programSceneName).toBe(live);
      expect(h.client.getCatalog().tbarPosition).toBe(0);
    });
  }

  it("a release whose answer is slow, with Studio Mode turned off and on and a new Preview meanwhile: no Preview repair from it", async () => {
    // Time limits longer than the slow answer, so the answer itself arrives (not the time limit's closer).
    const h = await vendorHarness("tbar", { timeouts: { read: 1000, move: 1000 } });
    await h.client.nudgeTbar(0.6, true); // Scene loop on: a settled take would put the scene after Next in Preview
    h.server.tbarReplyDelayMs.set("tbar_release", 300);
    const taking = h.client.takeTbar(true);
    await vi.waitFor(() => expect(h.server.tbarRequests("tbar_release")).toHaveLength(1), { timeout: 2000 });
    h.server.setStudioModeExternally(false);
    h.server.setStudioModeExternally(true);
    await vi.waitFor(() => expect(h.client.getCatalog().studioMode).toBe(true), { timeout: 2000 });
    h.server.previewSceneName = "Scene Live"; // the operator's new Preview
    h.server.emitObsEvent("CurrentPreviewSceneChanged", { sceneName: "Scene Live" });
    await expect(taking).resolves.toBe(0); // the release's own answer, after the change
    await new Promise((r) => setTimeout(r, 100));
    expect(h.server.previewSceneName).toBe("Scene Live");
    expect(h.server.directCallLog.filter((c) => c.requestType === "SetCurrentPreviewScene")).toEqual([]);
  });

  it("the settlement's own scene read is slow, and Studio Mode turns off and on meanwhile: no Preview repair", async () => {
    const h = await vendorHarness("tbar", { timeouts: { read: 1000, move: 1000 } });
    await h.client.nudgeTbar(0.6, true);
    h.server.programSceneDelayNextMs = 300; // settleAfterClosedThrow's first read
    const taking = h.client.takeTbar(true);
    await vi.waitFor(() => expect(h.server.tbarCompletionCount).toBe(1), { timeout: 2000 });
    h.server.setStudioModeExternally(false);
    h.server.setStudioModeExternally(true);
    h.server.previewSceneName = "Scene Live";
    h.server.emitObsEvent("CurrentPreviewSceneChanged", { sceneName: "Scene Live" });
    await taking.catch(() => undefined);
    await new Promise((r) => setTimeout(r, 100));
    expect(h.server.previewSceneName).toBe("Scene Live");
    expect(h.server.directCallLog.filter((c) => c.requestType === "SetCurrentPreviewScene")).toEqual([]);
  });

  for (const landed of [false, true]) {
    it(`Cancel after a take whose release went unanswered (${landed ? "it landed" : "it never ran"}): ${landed ? "nothing more is sent, Program stays changed, Cancel came too late" : "the Cancel is honoured"}`, async () => {
      const h = await vendorHarness();
      const live = h.client.getCatalog().currentProgramScene;
      const next = h.client.getCatalog().currentPreviewScene;
      const notes: string[] = [];
      h.client.on("tbarTurnIgnored", (reason: string) => notes.push(reason));
      await h.client.nudgeTbar(0.3);
      h.server.tbarAnswerNext.set("tbar_release", landed ? "drop" : "silent");
      h.server.tbarAnswerNext.set("tbar_read", "silent");
      await h.client.takeTbar().catch(() => undefined); // the take's release goes out; no answer; the closer cannot read
      expect(internals(h.client).nativeThrow?.releasedEnd).toBe("take");
      await h.client.setTbarPosition(0); // the operator turns back
      // Never a take in answer to a Cancel.
      expect(h.server.tbarRequests("tbar_release").map((r) => r.end)).toEqual(landed ? ["take"] : ["take", "cancel"]);
      expect(h.server.programSceneName).toBe(landed ? next : live);
      expect(h.server.manualTransitionActive).toBe(false);
      expect(notes.includes("a take already sent was finished; Cancel came too late")).toBe(landed);
      expect(h.client.getCatalog().tbarPosition).toBe(0);
    });

    it(`a take after a cancel whose release went unanswered (${landed ? "it landed" : "it never ran"}): ${landed ? "nothing more is sent, the take came too late" : "the take is honoured"}`, async () => {
      const h = await vendorHarness();
      const live = h.client.getCatalog().currentProgramScene;
      const next = h.client.getCatalog().currentPreviewScene;
      const notes: string[] = [];
      h.client.on("tbarTurnIgnored", (reason: string) => notes.push(reason));
      await h.client.nudgeTbar(0.3);
      h.server.tbarAnswerNext.set("tbar_release", landed ? "drop" : "silent");
      h.server.tbarAnswerNext.set("tbar_read", "silent");
      await h.client.setTbarPosition(0); // the cancel's release goes out; no answer; the closer cannot read
      expect(internals(h.client).nativeThrow?.releasedEnd).toBe("cancel");
      if (landed) await expect(h.client.takeTbar()).rejects.toMatchObject({ code: 500 }); // no take happened: said
      else await expect(h.client.takeTbar()).resolves.toBe(0);
      expect(h.server.tbarRequests("tbar_release").map((r) => r.end)).toEqual(landed ? ["cancel"] : ["cancel", "take"]);
      expect(h.server.programSceneName).toBe(landed ? live : next);
      expect(h.server.manualTransitionActive).toBe(false);
      expect(notes.includes("a cancel already sent was finished; the take came too late")).toBe(landed);
    });
  }

  it("a take from rest whose opening move is unclear and whose closer release is refused: shown open, not 0, and the next take finishes", async () => {
    const h = await vendorHarness();
    const next = h.client.getCatalog().currentPreviewScene;
    h.server.tbarAnswerNext.set("tbar_move", "unconfirmed");
    h.server.tbarAnswerNext.set("tbar_release", { code: "tbar_busy" });
    await expect(h.client.takeTbar()).resolves.toBeCloseTo(NATIVE_NEAR_END, 2);
    expect(h.client.getCatalog().tbarPosition).toBeGreaterThan(0);
    await h.client.takeTbar();
    expect(h.server.programSceneName).toBe(next);
    expect(h.server.manualTransitionActive).toBe(false);
  });

  it("a Scene loop step does not outlive a refused first move", async () => {
    const h = await vendorHarness();
    h.server.tbarAnswerNext.set("tbar_move", { code: "tbar_busy" });
    await expect(h.client.nudgeTbar(0.2, true)).resolves.toBe(0);
    expect(internals(h.client).sceneCycle).toBeNull();
  });
});

// ---------------------------------------------------------------------------------------------------------------------
describe("code review r3 (Codex, agy) on bf0eedf", () => {
  async function heldMoveFromAnEarlierConnection(): Promise<{ server: FakeObsServer; port: number; before: number; closedAt: number }> {
    const { server, port } = await startServer("tbar");
    const first = await connectTo(server, port);
    await first.client.nudgeTbar(0.2);
    server.holdNextTbar("tbar_move");
    void first.client.nudgeTbar(0.2).catch(() => undefined);
    await vi.waitFor(() => expect(server.heldTbarCount()).toBe(1), { timeout: 2000 });
    const before = server.tbarLog.length;
    first.client.stop();
    return { server, port, before, closedAt: Date.now() };
  }

  it("a valid hello whose three sign-in fences go unanswered: T-bar off and fenced in the background; the old write came before all of it", async () => {
    const { server, port, before } = await heldMoveFromAnEarlierConnection();
    server.tbarAnswerQueue.set("tbar_read", ["silent", "silent", "silent"]);
    const second = await connectTo(server, port, { waitPreview: false });
    expect(second.routes).toEqual(["off"]);
    expect(server.tbarLog[before]).toMatchObject({ requestType: "tbar_move" }); // the old write, first
    await vi.waitFor(() => expect(server.tbarLog.slice(before + 1).some((e) => e.requestData.fence === true && e.reply?.ok === true)).toBe(true),
      { timeout: 4000 });
    expect(server.heldTbarCount()).toBe(0);
  });

  it(`the residual is closed: an earlier connection's write is at Midi Fadester's door before the sign-in (which waits ${TBAR_ADMISSION_WINDOW_MS} ms and more after the old socket closed), so it can never land after the fence`, async () => {
    for (const hello of ["tbar", "silent"] as const) {
      const { server, port, before, closedAt } = await heldMoveFromAnEarlierConnection();
      server.tbarHello = hello;
      const second = await connectTo(server, port, { waitPreview: false });
      const log = server.tbarLog.slice(before);
      expect(log[0]).toMatchObject({ requestType: "tbar_move" });
      const firstOwn = log[1];
      expect(firstOwn.requestData).toEqual({ fence: true });
      expect((firstOwn.at ?? 0) - closedAt).toBeGreaterThanOrEqual(TBAR_ADMISSION_WINDOW_MS);
      expect((log[0].at ?? 0)).toBeLessThanOrEqual(firstOwn.at ?? 0);
      // Nothing older is left to arrive: whatever comes later, the slider does not move from it.
      const slider = server.nativeSlider;
      if (hello === "silent") server.tbarHello = "badTbar"; // Midi Fadester answers again
      server.deliverHeldTbar();
      await new Promise((r) => setTimeout(r, 300));
      expect(server.heldTbarCount()).toBe(0);
      expect(server.nativeSlider).toBe(slider);
      second.client.stop();
    }
  });

  it("a reconnect after T-bar writes waits out the admission window; one without any does not", async () => {
    const h = await vendorHarness();
    await h.client.nudgeTbar(0.2); // a write on this connection
    const fencesBefore = h.server.tbarRequests("tbar_read").filter((r) => r.fence === true).length;
    const start = Date.now();
    h.client.reconnectNow();
    await vi.waitFor(() => expect(h.server.tbarRequests("tbar_read").filter((r) => r.fence === true).length).toBeGreaterThan(fencesBefore), { timeout: 3000 });
    expect(Date.now() - start).toBeGreaterThanOrEqual(TBAR_ADMISSION_WINDOW_MS);

    const quiet = await vendorHarness(); // only reads on this one
    const quietFences = quiet.server.tbarRequests("tbar_read").filter((r) => r.fence === true).length;
    const quietStart = Date.now();
    quiet.client.reconnectNow();
    await vi.waitFor(() => expect(quiet.server.tbarRequests("tbar_read").filter((r) => r.fence === true).length).toBeGreaterThan(quietFences), { timeout: 3000 });
    expect(Date.now() - quietStart).toBeLessThan(TBAR_ADMISSION_WINDOW_MS);
  });

  it("the closer's fenced read fails while Studio Mode turns off and on: nothing of the old throw is shown or kept", async () => {
    const h = await vendorHarness("tbar", { timeouts: { read: 300, move: 300 } });
    await h.client.nudgeTbar(0.2);
    h.server.tbarAnswerNext.set("tbar_move", "unconfirmed");
    h.server.tbarAnswerNext.set("tbar_read", "silent");
    const turning = h.client.nudgeTbar(0.2);
    await vi.waitFor(() => expect(h.server.tbarLog.at(-1)?.requestData).toEqual({ fence: true }), { timeout: 2000 });
    h.server.setStudioModeExternally(false);
    h.server.setStudioModeExternally(true);
    await expect(turning).rejects.toMatchObject({ code: 409 });
    expect(throwState(h.client)).toMatchObject({ nativeThrow: null, tbarThrow: null, throwBackend: "none", tbarPosition: 0 });
  });

  it("the background fence stops when Midi Fadester has no such request", async () => {
    const h = await vendorHarness("silent");
    expect(route(h.client)).toBe("off");
    const calls = vi.spyOn(internals(h.client), "callVendorRaw");
    h.server.tbarHello = "absent"; // a Midi Fadester without the T-bar requests now: obs-websocket answers 600
    await new Promise((r) => setTimeout(r, 2600));
    expect(calls.mock.calls.length).toBe(1); // asked once more, answered 600: not asked again
  });

  it("the background fence goes on when the answer is 604 (not obs-websocket's 'no such request')", async () => {
    const h = await vendorHarness("silent");
    expect(route(h.client)).toBe("off");
    const calls = vi.spyOn(internals(h.client), "callVendorRaw");
    h.server.missingRequestCode = 604;
    h.server.tbarHello = "absent";
    await new Promise((r) => setTimeout(r, 2600));
    expect(calls.mock.calls.length).toBeGreaterThanOrEqual(2); // asked again a second later
  });
});

// ---------------------------------------------------------------------------------------------------------------------
describe("code review r4 (Codex) on a2430a1", () => {
  it("the close of a socket that carried T-bar writes counts for the OBS it signed in to, not the settings changed meanwhile", async () => {
    const one = await startServer("tbar");
    const two = await startServer("tbar");
    const h = await connectTo(one.server, one.port);
    await h.client.nudgeTbar(0.2); // writes on the socket to OBS one
    internals(h.client).settings.port = two.port; // the settings now name OBS two; the open socket is still OBS one's
    h.client.stop();
    const closedAt = Date.now();

    const toTwo = await connectTo(two.server, two.port, { waitPreview: false });
    const twoFence = two.server.tbarLog.find((e) => e.requestData.fence === true);
    expect((twoFence?.at ?? 0) - closedAt).toBeLessThan(TBAR_ADMISSION_WINDOW_MS); // another OBS: no wait
    toTwo.client.stop();

    const before = one.server.tbarLog.length;
    await connectTo(one.server, one.port, { waitPreview: false });
    const oneFence = one.server.tbarLog.slice(before).find((e) => e.requestData.fence === true);
    expect((oneFence?.at ?? 0) - closedAt).toBeGreaterThanOrEqual(TBAR_ADMISSION_WINDOW_MS); // the OBS it wrote to: waits
  });
});

describe("code review r4 (agy) on a2430a1", () => {
  it("a 'transition ended' while the sign-in waits out its window neither reads the cursor nor forgets the carried throw", async () => {
    const h = await vendorHarness();
    await h.client.nudgeTbar(0.3); // a write: the reconnect's sign-in waits out the admission window
    const name = internals(h.client).nativeThrow.name;
    const requests = vi.spyOn(internals(h.client), "sendObsRequest");
    h.client.reconnectNow();
    await vi.waitFor(() => expect(h.client.isIdentified() && h.client.getStatus().kind !== "connected").toBe(true), { timeout: 2000 });
    expect(internals(h.client).disconnectedThrow).not.toBeNull();
    h.server.emitObsEvent("SceneTransitionEnded", { transitionName: "Fade" });
    await new Promise((r) => setTimeout(r, 100));
    expect(h.client.getStatus().kind).not.toBe("connected"); // still inside the window
    expect(requests.mock.calls.some((call) => call[0] === "GetCurrentSceneTransitionCursor")).toBe(false);
    expect(internals(h.client).disconnectedThrow).not.toBeNull();
    // After the window the carried throw is proven and taken on as the dial's own.
    await vi.waitFor(() => expect(internals(h.client).nativeThrow?.name).toBe(name), { timeout: 3000 });
  });

  it("a take whose release goes unanswered while the operator cancels by hand is said, never 0", async () => {
    const h = await vendorHarness();
    const live = h.client.getCatalog().currentProgramScene;
    await h.client.nudgeTbar(0.4);
    h.server.tbarAnswerNext.set("tbar_release", "silent"); // the take's release never runs, no answer
    const taking = h.client.takeTbar();
    await vi.waitFor(() => expect(h.server.tbarRequests("tbar_release")).toHaveLength(1), { timeout: 2000 });
    // Meanwhile the operator cancels the fade in OBS's own window.
    h.server.handMovesSlider(0);
    h.server.manualTransitionActive = false;
    await expect(taking).rejects.toMatchObject({ code: 500 });
    expect(h.server.programSceneName).toBe(live);
    expect(h.server.tbarRequests("tbar_release")).toHaveLength(1);
  });
});
