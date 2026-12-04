// SPDX-License-Identifier: GPL-2.0-or-later
// Fadester Companion drives the real VJster extension logic: the built
// bridge (tourbox/bridge, .NET 8) hosts the VJster link, a stand-in extension
// (the real Router, LinkClient and Adapter around a fake YouTube player, as
// scripts/vjster/deck-sim.ts uses them) connects to it, and a "dispatch"
// typed on the bridge's stdin runs an action exactly as the TourBox hotkey
// would. No Chrome, no TourBox, no OBS (the bridge stays "Offline" for OBS).
//
// Skipped when the bridge is not built or no .NET runtime is found:
//   dotnet build tourbox/bridge/FadesterCompanionBridge.csproj -c Release
import { spawn, type ChildProcess } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { WebSocket } from "ws";
import { afterAll, describe, expect, it } from "vitest";
import { Adapter } from "../vjster-extension/src/adapter-core.js";
import { LinkClient, type SocketLike } from "../vjster-extension/src/link-client.js";
import { Router } from "../vjster-extension/src/router.js";
import { fakePlayer } from "../scripts/vjster/deck-sim.js";

const root = join(__dirname, "..");
const exe = join(root, "tourbox", "bridge", "bin", "Release", "net8.0-windows", "FadesterCompanionBridge.exe");
const dotnetRoot = process.env.DOTNET_ROOT ?? join(process.env.LOCALAPPDATA ?? "", "FadesterBuildTools", "dotnet");
const EXT_ORIGIN = "chrome-extension://abcdefghijklmnopabcdefghijklmnop";
const available = process.platform === "win32" && existsSync(exe) && existsSync(join(dotnetRoot, "dotnet.exe"));

const temps: string[] = [];
const children: ChildProcess[] = [];
afterAll(() => {
  for (const c of children) if (c.exitCode === null) c.kill();
  for (const t of temps) rmSync(t, { recursive: true, force: true });
});

/** A free loopback port, found by binding 0. */
async function freePort(): Promise<number> {
  const { createServer } = await import("node:net");
  return new Promise((resolve) => {
    const s = createServer();
    s.listen(0, "127.0.0.1", () => {
      const port = (s.address() as { port: number }).port;
      s.close(() => resolve(port));
    });
  });
}

/**
 * Run the built bridge once with --help before the timed start: the first launch of a freshly built exe on a CI runner
 * can stall for many seconds outside the bridge (loading the runtime, an antivirus scan of the new files), which is not
 * the bridge's own startup. Up to 60 s; returns how long it took, for the failure message.
 */
async function warmUp(): Promise<number> {
  const started = Date.now();
  await new Promise<void>((resolve, reject) => {
    const child = spawn(exe, ["--help"], { env: { ...process.env, DOTNET_ROOT: dotnetRoot }, stdio: ["ignore", "pipe", "pipe"] });
    children.push(child);
    let out = "";
    child.stdout?.on("data", (d: Buffer) => (out += d.toString()));
    child.stderr?.on("data", (d: Buffer) => (out += d.toString()));
    const timer = setTimeout(() => {
      child.kill();
      reject(new Error(`the bridge's --help did not end within 60 s; got:\n${out}`));
    }, 60000);
    child.on("error", (e) => {
      clearTimeout(timer);
      reject(e);
    });
    child.on("exit", (code) => {
      clearTimeout(timer);
      if (code === 0) resolve();
      else reject(new Error(`the bridge's --help ended with ${code}; got:\n${out}`));
    });
  });
  return Date.now() - started;
}

/** Start the bridge in listen mode with a config that keeps OBS offline and the VJster link on `port`. */
async function startBridge(port: number, warmMs?: number): Promise<{ child: ChildProcess; lines: string[]; waitFor: (needle: string, from?: number, ms?: number) => Promise<string> }> {
  const dir = mkdtempSync(join(tmpdir(), "fadester-tb-"));
  temps.push(dir);
  const config = join(dir, "config.json");
  // Port 1 for OBS: nothing listens there, so the bridge stays Offline for OBS and only VJster actions run.
  writeFileSync(config, JSON.stringify({ host: "127.0.0.1", port: 1, vjsterEnabled: true, vjsterPort: port, vjsterExtensionId: "" }));
  const child = spawn(exe, ["--listen", "--config", config, "--map", join(root, "tourbox", "presets", "map.json")], {
    env: { ...process.env, DOTNET_ROOT: dotnetRoot, FADESTER_OBS_PASSWORD: "none" },
    stdio: ["pipe", "pipe", "pipe"]
  });
  children.push(child);
  const spawnedAt = Date.now();
  const lines: string[] = [];
  const waiters: { needle: string; resolve: (line: string) => void; reject: (e: Error) => void }[] = [];
  // "close" comes after its output has been read. A bridge that ends, or that leaves the VJster port to a deck app (the one wait it has by design; there is no deck
  // app here), fails at once with what it said instead of after the timeout.
  let ended: string | null = null;
  const failAll = (why: string) => {
    for (const w of waiters.splice(0)) w.reject(new Error(`${why}; got:\n${lines.join("\n")}`));
  };
  child.on("close", (code, signal) => {
    ended = `the bridge ended (code ${code}, signal ${signal}) after ${Date.now() - spawnedAt} ms`;
    failAll(ended);
  });
  const onData = (d: Buffer) => {
    for (const line of d.toString().split(/\r?\n/)) {
      if (!line) continue;
      lines.push(line);
      // Fails the waiters registered now (the start waits on one); a later wait finds the line in `lines` if it asks for it.
      if (line.includes("is left to Stream Deck or OpenDeck")) failAll("the bridge left the VJster port to a deck app, and none runs here");
      for (const w of waiters.splice(0)) {
        if (line.includes(w.needle)) w.resolve(line);
        else waiters.push(w);
      }
    }
  };
  child.stdout?.on("data", onData);
  child.stderr?.on("data", onData);
  /** The first line containing `needle` at index `from` or later, so an earlier, similar line is not taken for the answer. */
  const waitFor = (needle: string, from = 0, ms = 15000): Promise<string> => {
    const found = lines.slice(from).find((l) => l.includes(needle));
    if (found) return Promise.resolve(found);
    // The bridge registers real global hotkeys: with the operator's own companion running they are taken, and it says so.
    const fatal = lines.find((l) => l.startsWith("ERROR:"));
    if (fatal) return Promise.reject(new Error(`the bridge failed: ${fatal} (is another Fadester Companion running?)`));
    if (ended) return Promise.reject(new Error(`${ended}; got:\n${lines.join("\n")}`));
    return new Promise((resolve, reject) => {
      waiters.push({ needle, resolve, reject });
      setTimeout(() => reject(new Error(`no "${needle}" from the bridge in ${ms} ms (${Date.now() - spawnedAt} ms after it started${warmMs === undefined ? "" : `; its --help took ${warmMs} ms`}); got:\n${lines.join("\n")}`)), ms);
    });
  };
  // The bridge's own start, timed after the warm-up: the VJster link must come up promptly when no deck holds the port.
  await waitFor("VJster link listening");
  return { child, lines, waitFor };
}

describe("the live OBS fixture (tourbox/tests/live-obs.py)", () => {
  it("copies VjsterLink.cs whenever it copies BridgeConfig.cs, which uses it", () => {
    const text = readFileSync(join(root, "tourbox", "tests", "live-obs.py"), "utf8");
    // Every list of C# files to copy that names BridgeConfig.cs (another `sources` list in the file holds scenes).
    const lists = text.split(/\r?\n/).filter((l) => /^\s*sources\s*(=|\+=)\s*\[/.test(l) && l.includes("BridgeConfig.cs"));
    expect(lists.length).toBeGreaterThan(0);
    for (const line of lists) expect(line).toContain("VjsterLink.cs");
  });
});

describe("where the end-to-end test of the Companion's VJster link runs", () => {
  // The workflow that builds the bridge sets this: there the test below must run, not skip without a word (G-04).
  it("is not skipped when a workflow asked for it", () => {
    if (process.env.FADESTER_REQUIRE_BRIDGE_TEST === "1") {
      expect(available, `needs Windows, ${exe} and dotnet.exe under DOTNET_ROOT (${dotnetRoot})`).toBe(true);
    }
  });
});

describe.skipIf(!available)("Fadester Companion hosts the VJster link for the real extension logic", () => {
  it("a dispatched TourBox action reaches the page and the page's answer reaches the panel line", async () => {
    const port = await freePort();
    const bridge = await startBridge(port, await warmUp());
    // The stand-in extension, exactly as the deck simulator builds it: real Router, LinkClient and Adapter over a fake player.
    const player = fakePlayer("Big Buck Bunny");
    const TAB = 7;
    let id = 0;
    const newId = () => `sim-${++id}`;
    // eslint-disable-next-line prefer-const
    let router: Router;
    const adapter = new Adapter(
      () => player.control,
      (report) => {
        if (report.kind === "state") router.pageState(TAB, 1, report.state, "www.youtube.com", report.inReplyTo, report.played);
        else router.pageError(TAB, report.code, report.message, report.inReplyTo);
      }
    );
    const client = new LinkClient({
      url: () => `ws://127.0.0.1:${port}/`,
      open: (url) => new WebSocket(url, { origin: EXT_ORIGIN }) as unknown as SocketLike,
      onIntent: (intent) => void router.intent(intent),
      onOpen: () => router.linkOpened(),
      newId,
      timers: { setTimeout: (fn, ms) => setTimeout(fn, Math.min(ms, 200)), clearTimeout: (h) => clearTimeout(h as ReturnType<typeof setTimeout>) }
    });
    router = new Router({
      sendToTab: async (_tab, intent) => {
        adapter.handle(intent);
        return true;
      },
      refreshTabs: () => adapter.refresh(),
      sendToLink: (m) => {
        client.send(m);
      },
      savePin: () => undefined,
      now: () => Date.now(),
      newId
    });
    router.tabActivated(TAB, 1);
    router.focusChanged(1);
    client.start();
    await bridge.waitFor("the Chrome extension connected");

    /** Type the action on the bridge's stdin, as the panel could; returns where the bridge's answer will start. */
    const dispatch = (action: string): number => {
      const from = bridge.lines.length;
      bridge.child.stdin!.write(`dispatch ${action}\n`);
      return from;
    };
    let from = dispatch("vjster.speed.up");
    const line = await bridge.waitFor("Video 1.25x", from);
    expect(player.s.rate).toBe(1.25);
    expect(line).toContain("playing");
    from = dispatch("vjster.speed.fineUp");
    await bridge.waitFor("Video 1.3x", from);
    expect(player.s.rate).toBeCloseTo(1.3, 5);
    from = dispatch("vjster.playPause");
    await bridge.waitFor("paused", from);
    expect(player.s.playing).toBe(false);
    from = dispatch("vjster.speed.reset");
    await bridge.waitFor("Video 1x", from);
    expect(player.s.rate).toBe(1);
    from = dispatch("vjster.status");
    const status = await bridge.waitFor("Big Buck Bunny", from);
    expect(status).toContain("Video 1x");
    from = dispatch("vjster.loop.video");
    await bridge.waitFor("Loop clip on", from);
    expect(player.s.nativeLoop).toBe(true);
    from = dispatch("vjster.loop.video");
    await bridge.waitFor("Loop clip off", from);
    expect(player.s.nativeLoop).toBe(false);
    player.s.time = 72;
    from = dispatch("vjster.loop.ab");
    await bridge.waitFor("Loop A 1:12", from);
    player.s.time = 80;
    from = dispatch("vjster.loop.ab");
    await bridge.waitFor("Loop 1:12\u20131:20", from);
    from = dispatch("vjster.loop.ab");
    await bridge.waitFor("Loop off", from);
    // An OBS action while OBS is offline is still refused, as before.
    from = dispatch("music.up");
    await bridge.waitFor("OBS is not connected. Music up was not sent.", from);

    client.stop();
    adapter.dispose();
    await bridge.waitFor("the Chrome extension disconnected");
    bridge.child.stdin!.write("quit\n");
    await bridge.waitFor("Bridge stopped.");
  }, 150000); // above the warm-up's 60 s and the start's 15 s, so their own messages come first
});
