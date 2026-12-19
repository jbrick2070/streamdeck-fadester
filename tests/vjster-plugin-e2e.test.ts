// SPDX-License-Identifier: GPL-2.0-or-later
// VJster end to end: the real plugin (from source) under a pretend Stream Deck,
// the real extension logic and adapter around a fake YouTube player
// (docs/vjster/PLAN.md Phase 1 step 5; scripts/vjster/deck-sim.ts).
import { createServer as createHttpServer, type ServerResponse } from "node:http";
import { createServer } from "node:net";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { DeckSim, livePlusLayout } from "../scripts/vjster/deck-sim.js";

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const until = async (check: () => boolean, ms = 8000) => {
  const end = Date.now() + ms;
  while (!check()) {
    if (Date.now() > end) throw new Error("condition not reached");
    await sleep(20);
  }
};

async function freePort(): Promise<number> {
  const s = createServer();
  await new Promise<void>((r) => s.listen(0, "127.0.0.1", () => r()));
  const port = (s.address() as { port: number }).port;
  await new Promise<void>((r) => s.close(() => r()));
  return port;
}

const words = (svg: string): string[] => [...svg.matchAll(/>([^<>]{1,60})<\/text>/g)].map((m) => m[1]);

describe("VJster plugin end to end", () => {
  const sim = new DeckSim();
  let port = 0;

  beforeAll(async () => {
    port = await freePort();
    await sim.start(true, port);
    for (const p of livePlusLayout()) sim.appear(p);
  }, 30_000);

  afterAll(async () => {
    await sim.stop();
  });

  it("starts the plugin with the suite's parent watchdog, so a killed run leaves no plugin behind", () => {
    expect(sim.childArgs.some((a) => a.startsWith("--import=data:text/javascript,") && a.includes("SUITE_PARENT_PID"))).toBe(true);
  });

  it("draws every action, and says EXTENSION OFF before the extension connects (R-BEH-4)", async () => {
    await until(() => sim.images.size === 12);
    expect(words(sim.svg("dial-0"))).toContain("EXTENSION OFF");
    expect(words(sim.svg("dial-2"))).toContain("EXTENSION OFF");
  });

  it("refuses a turn with an alert while there is no extension", async () => {
    const before = sim.alerts.length;
    sim.rotate("dial-0", 1);
    await until(() => sim.alerts.length > before);
    expect(sim.player.s.rate).toBe(1);
  });

  it("tells an open settings page when the extension connects, without being asked (B3)", async () => {
    const statuses = () => sim.toPage.filter((m) => m.event === "status");
    sim.pageAppeared("dial-0");
    await until(() => statuses().length > 0);
    expect(statuses().at(-1)?.browser).not.toBe("connected");
    sim.connectExtension(port);
    await until(() => statuses().at(-1)?.browser === "connected");
  });

  it("shows the playing video once the extension connects", async () => {
    await until(() => words(sim.svg("dial-0")).includes("1x"));
    expect(words(sim.svg("dial-0"))).toContain("Big Buck Bunny 60fps 4K - Offici...");
    await until(() => words(sim.svg("dial-2")).includes("1080p")); // each control draws on its own clock
    await until(() => words(sim.svg("key-2-0")).includes("1x"));
  });

  it("speeds up one step per notch, finer while held, and shows what the page reports (R-SPD-1, R-SPD-6)", async () => {
    sim.rotate("dial-0", 1);
    await until(() => sim.player.s.rate === 1.25);
    await until(() => words(sim.svg("dial-0")).includes("1.25x"));
    sim.rotate("dial-0", 2, true);
    await until(() => sim.player.s.rate === 1.35);
  });

  it("nudges by 0.05 on the nudge dial (the bundled layout)", async () => {
    sim.rotate("dial-1", -3);
    await until(() => sim.player.s.rate === 1.2);
  });

  it("returns to 1x on a press without a turn (R-SPD-3)", async () => {
    sim.press("dial-0");
    await until(() => sim.player.s.rate === 1);
  });

  it("steps quality down from the level playing under Auto, then back to Auto on a press (R-QLT-1)", async () => {
    sim.rotate("dial-2", -1);
    await until(() => sim.player.s.preferred === "hd720");
    await until(() => words(sim.svg("dial-2")).includes("720p"));
    sim.press("dial-2");
    await until(() => sim.player.s.preferred === "auto");
  });

  it("writes FX speeds straight to the element and marks them EXT (R-SPD-2)", async () => {
    sim.key("key-3-1");
    await until(() => sim.player.s.rate === 8);
    await until(() => words(sim.svg("dial-0")).includes("EXT"));
    sim.key("key-0-0");
    await until(() => sim.player.s.rate === 0.1);
    sim.key("key-2-0");
    await until(() => sim.player.s.rate === 1);
  });

  it("lights a preset key while its speed plays", async () => {
    sim.key("key-3-0");
    await until(() => sim.player.s.rate === 2);
    await until(() => sim.svg("key-3-0").includes('stroke-width="6"'));
    // Each key redraws on its own; wait for the previous preset to let go instead of reading it at once.
    await until(() => !sim.svg("key-2-0").includes('stroke-width="6"'));
    sim.key("key-2-0");
    await until(() => sim.player.s.rate === 1);
  });

  it("pauses and plays from the key and from a tap on the speed strip", async () => {
    sim.key("key-0-1");
    await until(() => sim.player.s.playing === false);
    await until(() => words(sim.svg("key-0-1")).includes("PAUSED"));
    sim.tap("dial-0");
    await until(() => sim.player.s.playing === true);
  });

  it("pins and unpins the tab, and the key shows it (R-TGT-2)", async () => {
    sim.key("key-1-1");
    await until(() => words(sim.svg("key-1-1")).includes("Big Buck Bunny 6..."));
    sim.key("key-1-1");
    await until(() => words(sim.svg("key-1-1")).includes("PIN TAB"));
  });

  it("toggles Loop Clip on and off from the bundled Live + Loop key", async () => {
    await until(() => words(sim.svg("key-2-1")).includes("LOOP"));
    sim.key("key-2-1");
    await until(() => sim.player.s.nativeLoop === true);
    await until(() => words(sim.svg("key-2-1")).includes("LOOPING"));
    sim.key("key-2-1");
    await until(() => sim.player.s.nativeLoop === false);
    await until(() => words(sim.svg("key-2-1")).includes("LOOP"));
  });

  it("holds every change during an ad and applies it after (R-BEH-1)", async () => {
    sim.player.s.ad = true;
    sim.pageChanged();
    await until(() => words(sim.svg("dial-0")).includes("AD"));
    sim.key("key-3-0");
    await sleep(300);
    expect(sim.player.s.rate).toBe(1);
    sim.player.s.ad = false;
    sim.pageChanged();
    await until(() => sim.player.s.rate === 2);
  });

  it("applies settings the settings page changes (didReceiveSettings)", async () => {
    sim.settings("dial-1", { label: "WARP", step: 0.05, fineStep: 0.05, extended: false, hold: true });
    await until(() => words(sim.svg("dial-1")).includes("WARP"));
  });

  it("raised no alert after the extension connected", () => {
    // The only alert is the refused turn before the extension connected.
    expect(sim.alerts).toHaveLength(1);
  });

  it("stored a fresh OBS page token in the plugin-wide settings (R-LNK-2)", () => {
    expect(sim.globalSettings.obsToken).toMatch(/^[0-9a-f]{32}$/);
    expect(sim.globalSettings.port).toBe(port);
  });
});

it("ignores a delayed port probe after the settings page switches to a free port", async () => {
  const sim = new DeckSim();
  const waiting: ServerResponse[] = [];
  const busy = createHttpServer((_req, res) => { waiting.push(res); });
  await new Promise<void>((resolve) => busy.listen(0, "127.0.0.1", resolve));
  const busyPort = (busy.address() as { port: number }).port;
  try {
    const port = await freePort();
    await sim.start(true, busyPort);
    const [dial] = livePlusLayout();
    sim.appear(dial);
    sim.pageAppeared(dial.context);
    await until(() => waiting.length > 0);
    sim.saveGlobal({ ...sim.globalSettings, port });
    const statuses = () => sim.toPage.filter((m) => m.event === "status").map(({ port, portInUse }) => ({ port, portInUse }));
    const savedIndex = () => statuses().findIndex((s) => s.port === port && s.portInUse === false);
    await until(() => savedIndex() >= 0);
    for (const res of waiting) res.end();
    // Drain the old probes and ask for a fresh status as a round trip through the plugin.
    await new Promise<void>((resolve) => busy.close(() => resolve()));
    const before = statuses().length;
    sim.fromPage(dial.context, { event: "status" });
    await until(() => statuses().length > before);
    for (const status of statuses().slice(savedIndex())) expect(status).toEqual({ port, portInUse: false });
  } finally {
    busy.closeAllConnections();
    if (busy.listening) busy.close();
    await sim.stop();
  }
}, 30_000);

describe("VJster start-up when Stream Deck does not answer the settings read (R-LANG-8)", () => {
  const sim = new DeckSim();
  const IDS = ["abcdefghijklmnopabcdefghijklmnop"];

  afterAll(async () => {
    await sim.stop();
  });

  it("goes on with a working OBS page link, writes no token-only object, and repairs the stored settings when they arrive", async () => {
    const port = await freePort();
    sim.answerGlobalReads = false;
    sim.globalSettings.extensionIds = IDS;
    await sim.start(true, port, { VJSTER_START_READ_MS: "300" });
    const [dial] = livePlusLayout();
    sim.appear(dial);
    await sleep(500);
    sim.pageAppeared(dial.context);
    const address = () => sim.toPage.filter((m) => m.event === "status").map((m) => m.address).at(-1);
    await until(() => {
      sim.fromPage(dial.context, { event: "status" });
      return typeof address() === "string" && address() !== "";
    });
    expect(sim.readsWaiting.length).toBeGreaterThan(0);
    expect(sim.globalWrites).toEqual([]);
    sim.answerWaitingReads();
    await until(() => sim.globalWrites.length > 0);
    const last = sim.globalWrites.at(-1)!;
    expect(last).toMatchObject({ port, extensionIds: IDS });
    expect(last.obsToken).toMatch(/^[0-9a-f]{32}$/);
  }, 30_000);
});
