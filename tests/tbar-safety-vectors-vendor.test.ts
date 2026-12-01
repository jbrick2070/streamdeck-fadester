// SPDX-License-Identifier: GPL-2.0-or-later
// The shared T-bar safety vectors (tests/vectors/tbar-safety.json, docs/TBAR-SAFETY-CONTRACT.md) on Midi Fadester's
// route (design v7, 17.2 S23): every group tests/tbar-safety-vectors.test.ts runs on today's path, here against the fake
// OBS's model of Midi Fadester's T-bar requests. Where the route answers differently by design (it never writes without
// a proven read, so a silent Midi Fadester leaves a throw open instead of the Studio Mode rescue), the test says so.
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DirectObsClient, NATIVE_CANCEL_MAX_TICK, NATIVE_FINISH_MIN_TICK, TBAR_RAIL } from "../src/obs/direct-obs-client.js";
import { NATIVE_TBAR_MAX, nativeTick } from "../src/obs/native-tbar.js";
import { FakeObsServer } from "./helpers/fake-obs-server.js";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Internals = any;
const FAST = { read: 150, move: 150 };

interface Harness { server: FakeObsServer; client: DirectObsClient; port: number }
const servers: FakeObsServer[] = [];
const clients: DirectObsClient[] = [];

async function connectTo(_server: FakeObsServer, port: number, options: { platform?: string; waitPreview?: boolean } = {}): Promise<DirectObsClient> {
  const client = new DirectObsClient({ host: "127.0.0.1", port, password: "" }, {
    nativeTbar: () => undefined, nativePlatform: options.platform ?? "win32", tbarVendorTimeoutsMs: FAST, tbarRouteOverride: "",
    baseReconnectMs: 20, maxReconnectMs: 40
  });
  clients.push(client);
  client.start();
  await vi.waitFor(() => expect(client.getStatus().kind).toBe("connected"), { timeout: 5000 });
  if (options.waitPreview !== false) {
    await vi.waitFor(() => expect(client.getCatalog().currentPreviewScene).not.toBe(client.getCatalog().currentProgramScene), { timeout: 3000 });
  }
  return client;
}

async function vendorHarness(options: { obsVersion?: string; platform?: string } = {}): Promise<Harness> {
  const server = new FakeObsServer({ obsVersion: options.obsVersion ?? "33.0.1" });
  server.tbarHello = "tbar";
  servers.push(server);
  const port = await server.start();
  const client = await connectTo(server, port, options);
  expect((client as Internals).currentTbarRoute()).toBe("vendor");
  return { server, client, port };
}

afterEach(async () => {
  for (const server of servers) {
    expect(server.directCallLog.filter((call) => call.requestType === "SetTBarPosition" ||
      (call.requestType === "SetStudioModeEnabled" && call.requestData?.studioModeEnabled === false))).toEqual([]);
  }
  for (const client of clients.splice(0)) client.stop();
  for (const server of servers.splice(0)) await server.stop();
});

// ---------------------------------------------------------------------------------------------------------------------
describe("S23 the step, release-once and failure vectors and recovery cases on Midi Fadester's route", () => {
  interface Vectors {
    step_vectors: Array<{ id: string; start_position: number; delta: number;
      contract_expected: { endpoint: string; landing_position?: number; final_scene?: string; transition_left_open: boolean } }>;
    release_once_vectors: Array<{ id: string; steps: Array<{ position: number }>;
      contract_expected: { releases: number; post_release_writes: number; final_scene: string; transition_left_open: boolean } }>;
    failure_vectors: Array<{ id: string; kind: string; throw_position: number; attempt_position: number;
      contract_expected: { transition_left_open: boolean; final_scene?: string; companion_final_scene?: string } }>;
  }
  const vectors = JSON.parse(readFileSync(resolve(process.cwd(), "tests/vectors/tbar-safety.json"), "utf8")) as Vectors;

  it.each(vectors.step_vectors)("step vector $id", async (vec) => {
    const h = await vendorHarness();
    const initialPreview = h.client.getCatalog().currentPreviewScene;
    const writes = (): number => h.server.tbarRequests("tbar_move").length + h.server.tbarRequests("tbar_release").length;
    if (vec.start_position > 0) await h.client.nudgeTbar(vec.start_position);
    const before = writes();
    await h.client.nudgeTbar(vec.delta);
    const open = h.server.manualTransitionActive;
    const finalScene = h.server.programSceneName === initialPreview ? "preview" : "program";
    const endpoint = open ? "open" : finalScene === "preview" ? "finish" : writes() === before ? "ignored" : "cancel";
    expect(endpoint).toBe(vec.contract_expected.endpoint);
    expect(open).toBe(vec.contract_expected.transition_left_open);
    if (vec.contract_expected.final_scene !== undefined) expect(finalScene).toBe(vec.contract_expected.final_scene);
    if (vec.contract_expected.landing_position !== undefined) {
      expect(h.client.getCatalog().tbarPosition).toBeCloseTo(vec.contract_expected.landing_position, 9);
    }
  });

  it.each(vectors.release_once_vectors)("release-once vector $id", async (vec) => {
    const h = await vendorHarness();
    const initialProgram = h.client.getCatalog().currentProgramScene;
    const initialPreview = h.client.getCatalog().currentPreviewScene;
    let current = 0;
    let releasedAt = -1;
    for (let i = 1; i < vec.steps.length; i++) {
      const target = vec.steps[i].position;
      const delta = target >= 1 ? 1 : target <= 0 ? -(current > 0 ? current + 0.1 : 0.1) : Number((target - current).toFixed(6));
      await h.client.nudgeTbar(delta);
      current = h.client.getCatalog().tbarPosition;
      if (releasedAt < 0 && h.server.tbarRequests("tbar_release").length > 0) releasedAt = h.server.tbarLog.length;
    }
    const releases = h.server.tbarRequests("tbar_release");
    const after = releasedAt >= 0 ? h.server.tbarLog.slice(releasedAt).filter((e) => e.requestType !== "tbar_read").length : 0;
    expect(releases).toHaveLength(vec.contract_expected.releases);
    expect(after).toBe(vec.contract_expected.post_release_writes);
    expect(h.server.manualTransitionActive).toBe(vec.contract_expected.transition_left_open);
    expect(h.server.programSceneName).toBe(vec.contract_expected.final_scene === "preview" ? initialPreview : initialProgram);
  });

  it.each(vectors.failure_vectors)("failure vector $id ($kind)", async (vec) => {
    const h = await vendorHarness();
    const initialProgram = h.client.getCatalog().currentProgramScene;
    const initialPreview = h.client.getCatalog().currentPreviewScene;
    if (vec.kind === "pre_write_refusal") {
      h.server.tbarAnswerNext.set("tbar_move", { code: "tbar_no_slider" });
      await h.client.nudgeTbar(vec.attempt_position);
      await h.client.setTbarPosition(0);
      expect(h.server.manualTransitionActive).toBe(vec.contract_expected.transition_left_open);
      await expect(h.client.takeTbar()).resolves.toBe(0);
      return;
    }
    await h.client.nudgeTbar(vec.throw_position);
    expect(h.server.manualTransitionActive).toBe(true);
    // Midi Fadester's answer to the next step is unclear: the closer settles the throw by where it was.
    h.server.tbarAnswerNext.set(vec.attempt_position >= 1 ? "tbar_release" : "tbar_move", "unconfirmed");
    const delta = vec.attempt_position >= 1 ? 1 : Number((vec.attempt_position - vec.throw_position).toFixed(6));
    await h.client.nudgeTbar(delta);
    expect(h.server.manualTransitionActive).toBe(vec.contract_expected.transition_left_open);
    expect(h.client.getCatalog().tbarPosition).toBe(0);
    const expected = vec.contract_expected.final_scene ?? vec.contract_expected.companion_final_scene;
    if (vec.attempt_position >= 1) {
      // The take was sent and may have landed: its own end.
      expect(h.server.programSceneName).toBe(initialPreview);
    } else {
      expect(h.server.programSceneName).toBe(expected === "preview" ? initialPreview : initialProgram);
    }
  });

  it("recovery: Preview changed mid-fade, the take finishes the fade on screen and keeps the new pick", async () => {
    const h = await vendorHarness();
    await h.client.nudgeTbar(0.2);
    h.server.previewSceneName = "Scene 3";
    h.server.emitObsEvent("CurrentPreviewSceneChanged", { sceneName: "Scene 3" });
    await vi.waitFor(() => expect(h.client.getCatalog().currentPreviewScene).toBe("Scene 3"), { timeout: 3000 });
    await h.client.nudgeTbar(0.3);
    await h.client.nudgeTbar(0.5);
    expect(h.server.programSceneName).toBe("Scene Preview");
    expect(h.server.previewSceneName).toBe("Scene 3");
    expect(h.server.manualTransitionActive).toBe(false);
  });

  it("recovery: a fade a hand left part-way is closed by the dial, also when turned back to cancel", async () => {
    const h = await vendorHarness();
    h.server.handMovesSlider(400);
    await h.client.nudgeTbar(-0.5);
    expect(h.server.manualTransitionActive).toBe(false);
    expect(h.server.programSceneName).toBe("Scene Live");
  });

  it("recovery: a timed transition is waited out, not taken over", async () => {
    const h = await vendorHarness();
    h.server.timedTransitionActive = true;
    await expect(h.client.nudgeTbar(0.2)).resolves.toBe(0);
    expect(h.server.tbarRequests("tbar_move")).toEqual([]);
    h.server.timedTransitionActive = false;
    await h.client.nudgeTbar(0.2);
    expect(h.server.nativeSlider).toBe(nativeTick(0.2));
  });
});


describe("the rest of the shared safety vectors on Midi Fadester's route", () => {
  interface MoreVectors {
    constants: { slider_max: number; obs_finish_min_tick: number; obs_cancel_max_tick: number; controller_rail_zone: number };
    tick_vectors: Array<{ id: string; normalized: number; tick: number; obs_release_zone: "cancel" | "open" | "finish" }>;
    version_gate_vectors: Array<{ id: string; platform: string; host: string; obs_version: string; contract_expected: { eligible: boolean } }>;
    reconnect_vectors: Array<{ id: string; samples: Array<{ cursor: number }>; reconnect_transition?: string;
      contract_expected: { action: "adopt_open_throw" | "leave_alone" } }>;
  }
  const more = JSON.parse(readFileSync(resolve(process.cwd(), "tests/vectors/tbar-safety.json"), "utf8")) as MoreVectors;
  const zone = (tick: number): string => tick <= NATIVE_CANCEL_MAX_TICK ? "cancel" : tick >= NATIVE_FINISH_MIN_TICK ? "finish" : "open";

  it("keeps the contract's constants, and Midi Fadester's release ticks fall in OBS's own zones", async () => {
    const { TBAR_RELEASE_TICK } = await import("../src/obs/native-tbar-vendor.js");
    expect(NATIVE_TBAR_MAX).toBe(more.constants.slider_max);
    expect(NATIVE_FINISH_MIN_TICK).toBe(more.constants.obs_finish_min_tick);
    expect(NATIVE_CANCEL_MAX_TICK).toBe(more.constants.obs_cancel_max_tick);
    expect(TBAR_RAIL).toBe(more.constants.controller_rail_zone);
    expect(zone(TBAR_RELEASE_TICK.take)).toBe("finish");
    expect(zone(TBAR_RELEASE_TICK.cancel)).toBe("cancel");
    expect(TBAR_RELEASE_TICK.cancel).toBeGreaterThan(0); // a cancel never parks the slider at 0 unreleased
  });

  it.each(more.tick_vectors)("tick vector $id lands on the same tick on this route", async (vec) => {
    expect(nativeTick(vec.normalized)).toBe(vec.tick);
    expect(zone(vec.tick)).toBe(vec.obs_release_zone);
  });

  it.each(more.version_gate_vectors)("version gate vector $id does not gate Midi Fadester's route", async (vec) => {
    const h = await vendorHarness({ platform: vec.platform, obsVersion: vec.obs_version });
    (h.client as Internals).settings.host = vec.host; // the accessibility gate reads it; this route does not
    await h.client.refreshNativeTbar();
    expect(h.client.getNativeTbarStatus()).toBe("following");
    await h.client.nudgeTbar(0.3);
    expect(h.server.nativeSlider).toBe(nativeTick(0.3));
  });

  it("never commits a Program change while Midi Fadester is silent; once it answers, the dial closes the throw", async () => {
    // `aim`: the step that went unanswered. Once Midi Fadester answers again a Cancel cancels (a take's release that
    // never ran is not finished for it), and from 0.5 the next turn finishes (today's split).
    for (const [throwPos, below, aim] of [[0.1, true, "take"], [0.49, true, "take"], [0.1, true, "move"], [0.49, true, "move"],
      [0.5, false, "move"], [0.9, false, "move"]] as const) {
      const h = await vendorHarness();
      const live = h.client.getCatalog().currentProgramScene;
      const next = h.client.getCatalog().currentPreviewScene;
      await h.client.nudgeTbar(throwPos);
      h.server.tbarHello = "silent"; // Midi Fadester stops answering mid-throw
      if (aim === "take") await h.client.nudgeTbar(1); // a full spin aims for take
      else await h.client.nudgeTbar(0.05);
      // Nothing could be proven: nothing is written, Program does not change, the throw stays open and remembered.
      expect(h.server.programSceneName).toBe(live);
      expect(h.server.tbarCompletionCount).toBe(0);
      expect(h.server.tbarLog.filter((e) => e.requestType !== "tbar_read").slice(1).every((e) => e.reply === null)).toBe(true); // none ran
      expect(h.server.manualTransitionActive).toBe(true);
      expect((h.client as Internals).nativeThrow?.unsettled).toBe(true);
      h.server.tbarHello = "tbar"; // it answers again
      if (below) await h.client.setTbarPosition(0);
      else await h.client.nudgeTbar(0.01);
      expect(h.server.manualTransitionActive).toBe(false);
      // The take's release never ran (Midi Fadester was silent): the Cancel is honoured, never turned into a take.
      expect(h.server.programSceneName).toBe(below ? live : next);
      expect(h.client.getCatalog().tbarPosition).toBe(0);
    }
  });

  it("closes near the rails with one release when only the move goes unanswered (0.10 cancels, 0.90 finishes)", async () => {
    for (const [throwPos, finish] of [[0.1, false], [0.9, true]] as const) {
      const h = await vendorHarness();
      const live = h.client.getCatalog().currentProgramScene;
      const next = h.client.getCatalog().currentPreviewScene;
      await h.client.nudgeTbar(throwPos);
      h.server.tbarAnswerNext.set("tbar_move", "silent");
      await h.client.nudgeTbar(0.05);
      expect(h.server.tbarRequests("tbar_release")).toEqual([
        expect.objectContaining({ from: nativeTick(throwPos), end: finish ? "take" : "cancel" })
      ]);
      expect(h.server.manualTransitionActive).toBe(false);
      expect(h.server.programSceneName).toBe(finish ? next : live);
    }
  });

  it("across a reconnect: with Midi Fadester silent the T-bar is off and nothing is written; once it answers, the throw is picked up and closed by the dial", async () => {
    for (const [throwPos, finish] of [[0.1, false], [0.49, false], [0.5, true], [0.9, true]] as const) {
      // Case A: Midi Fadester is silent when the client reconnects.
      const h = await vendorHarness();
      const live = h.client.getCatalog().currentProgramScene;
      const next = h.client.getCatalog().currentPreviewScene;
      await h.client.nudgeTbar(throwPos);
      h.server.tbarHello = "silent";
      h.client.reconnectNow();
      await vi.waitFor(() => expect((h.client as Internals).currentTbarRoute()).toBe("off"), { timeout: 3000 });
      expect(h.server.manualTransitionActive).toBe(true);
      expect(h.server.programSceneName).toBe(live);
      expect(h.client.getCatalog().tbarPosition).toBe(0);
      h.server.tbarHello = "tbar";
      h.client.reconnectNow();
      await vi.waitFor(() => expect((h.client as Internals).pickedUpNativeSlider || (h.client as Internals).nativeThrow !== null).toBe(true), { timeout: 3000 });
      expect(h.client.getCatalog().tbarPosition).toBeCloseTo(throwPos, 2);
      if (finish) await h.client.takeTbar();
      else await h.client.setTbarPosition(0);
      expect(h.server.manualTransitionActive).toBe(false);
      expect(h.server.programSceneName).toBe(finish ? next : live);

      // Case B: adopted while healthy, then OBS switches to Cut and the next move goes unanswered: the closer.
      const h2 = await vendorHarness();
      const live2 = h2.client.getCatalog().currentProgramScene;
      const next2 = h2.client.getCatalog().currentPreviewScene;
      await h2.client.nudgeTbar(throwPos);
      h2.client.reconnectNow();
      await vi.waitFor(() => expect((h2.client as Internals).nativeThrow !== null && h2.client.getCatalog().tbarPosition > 0).toBe(true), { timeout: 3000 });
      expect(h2.client.getCatalog().tbarPosition).toBeCloseTo(throwPos, 2);
      h2.server.currentTransitionName = "Cut";
      h2.server.tbarAnswerNext.set("tbar_move", "silent");
      await h2.client.nudgeTbar(0.05);
      expect(h2.server.manualTransitionActive).toBe(false);
      expect(h2.server.programSceneName).toBe(finish ? next2 : live2);
      expect(h2.client.getCatalog().tbarPosition).toBe(0);
    }
    for (const [throwPos, finish] of [[0.49, false], [0.5, true]] as const) {
      // Case C: the link drops by itself; the reconnect picks the throw up and the dial closes it.
      const h3 = await vendorHarness();
      const live3 = h3.client.getCatalog().currentProgramScene;
      const next3 = h3.client.getCatalog().currentPreviewScene;
      await h3.client.nudgeTbar(throwPos);
      const connections = h3.server.connectionCount;
      h3.server.dropClients();
      await vi.waitFor(() => {
        expect(h3.server.connectionCount).toBeGreaterThan(connections);
        expect(h3.client.getStatus().kind).toBe("connected");
        expect((h3.client as Internals).nativeThrow !== null && h3.client.getCatalog().tbarPosition > 0).toBe(true);
      }, { timeout: 4000 });
      expect(h3.client.getCatalog().tbarPosition).toBeCloseTo(throwPos, 2);
      expect(h3.server.manualTransitionActive).toBe(true);
      if (finish) await h3.client.takeTbar();
      else await h3.client.setTbarPosition(0);
      expect(h3.server.manualTransitionActive).toBe(false);
      expect(h3.server.programSceneName).toBe(finish ? next3 : live3);
    }
  }, 30_000); // each reconnect after writes waits out the admission window

  it.each(more.reconnect_vectors)("reconnect vector $id", async (vec) => {
    const h = await vendorHarness();
    if (vec.contract_expected.action === "adopt_open_throw") {
      const openPos = vec.samples[0].cursor;
      await h.client.nudgeTbar(openPos);
      h.client.stop();
      if (vec.reconnect_transition) h.server.currentTransitionName = vec.reconnect_transition;
      const again = await connectTo(h.server, h.port, { waitPreview: false });
      await vi.waitFor(() => expect(again.getCatalog().tbarPosition).toBeCloseTo(openPos, 2), { timeout: 3000 });
      expect(h.server.manualTransitionActive).toBe(true);
      return;
    }
    // A timed transition running: the slider at 0, Midi Fadester reads it active. The turn waits; nothing is written.
    h.server.timedTransitionActive = true;
    h.server.emitObsEvent("SceneTransitionStarted", { transitionName: "Fade" });
    await h.client.nudgeTbar(0.2);
    expect(h.server.tbarRequests("tbar_move")).toEqual([]);
    expect(h.client.getCatalog().tbarPosition).toBe(0);
  });
});
