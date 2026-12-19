// SPDX-License-Identifier: GPL-2.0-or-later
// VJster extension wiring with fake browser objects: the bridge, the page
// boundary, the service worker, settings, and the two media controls
// (docs/vjster/PLAN.md 3.7; REQUIREMENTS.md R-LNK-3, R-TGT-1..4, R-QLT-2).
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { Adapter } from "../vjster-extension/src/adapter-core.js";
import type { Intent } from "../src/vjster/shared/protocol.js";
import { installBridge, type BridgeRuntime, type BridgeWindow } from "../vjster-extension/src/bridge-core.js";
import type { SocketLike } from "../vjster-extension/src/link-client.js";
import { FROM_BRIDGE, FROM_PAGE } from "../vjster-extension/src/messages.js";
import { NO_VIDEO } from "../vjster-extension/src/page-state.js";
import { claimPage, listenToBridge, postReport, type PageWindow } from "../vjster-extension/src/page-wiring.js";
import { ALL_SITES_IDS, ALL_SITES_SCRIPTS, allSitesChecked, linkUrl, readPort } from "../vjster-extension/src/settings.js";
import { ALARM, LINKED_ICONS, NO_QUALITY_NOTE, STANDBY_NOTE, UNLINKED_ICONS, installWorker, type WorkerChrome } from "../vjster-extension/src/worker-core.js";
import { PANEL_ANSWER_MS } from "../vjster-extension/src/router.js";
import { videoControl } from "../vjster-extension/src/generic-video.js";
import { CORE_METHODS, QUALITY_METHODS, findYouTubePlayer, hasQualityApi, isYouTubeHost, youTubeControl, type YouTubePlayerElement } from "../vjster-extension/src/youtube.js";

const flush = () => new Promise((r) => setTimeout(r, 0));
const intent = (body: Record<string, unknown>): Intent => ({ v: 1, id: `i-${Math.random().toString(36).slice(2, 8)}`, target: "browser", ...body }) as Intent;
const playingState = { ...NO_VIDEO, rate: 1.5, availableRates: [0.25, 4], title: "Clip", playing: true, capabilities: ["speed", "transport"] };

/** A window that records what is posted to it and lets the test fire its events. */
function fakeWindow(hostname = "www.youtube.com", origin = "https://www.youtube.com") {
  const listeners = new Map<string, ((e: unknown) => void)[]>();
  const posted: { message: unknown; origin: string }[] = [];
  const win = {
    location: { hostname, origin },
    addEventListener(type: string, fn: (e: unknown) => void) {
      listeners.set(type, [...(listeners.get(type) ?? []), fn]);
    },
    postMessage(message: unknown, targetOrigin: string) {
      posted.push({ message, origin: targetOrigin });
    }
  };
  const fire = (type: string, event: unknown) => {
    for (const fn of listeners.get(type) ?? []) fn(event);
  };
  return { win, posted, fire };
}

function fakeRuntime(throws = false) {
  const sent: unknown[] = [];
  let listener: ((d: unknown) => void) | null = null;
  const runtime = {
    sendMessage(m: unknown) {
      if (throws) throw new Error("Extension context invalidated.");
      sent.push(m);
      return Promise.resolve();
    },
    onMessage: {
      addListener(fn: (d: unknown) => void) {
        listener = fn;
      }
    }
  };
  return { runtime, sent, deliver: (d: unknown) => listener?.(d) };
}

describe("bridge (isolated world)", () => {
  it("relays the page's state with its own host name, only from this window", () => {
    const w = fakeWindow();
    const r = fakeRuntime();
    installBridge(w.win as unknown as BridgeWindow, r.runtime as unknown as BridgeRuntime);
    const data = { source: FROM_PAGE, kind: "state", state: playingState, inReplyTo: "i1", played: true, host: "evil.example" };
    w.fire("message", { source: {}, data }); // a frame, not this window
    expect(r.sent).toEqual([]);
    w.fire("message", { source: w.win, data });
    expect(r.sent).toEqual([{ kind: "page-state", state: expect.objectContaining({ rate: 1.5 }), host: "www.youtube.com", inReplyTo: "i1", played: true }]);
  });

  it("vouches for a report from the page's own media elements: no video, not playing, never played (D-01)", () => {
    const video = (over: Partial<{ paused: boolean; ended: boolean; readyState: number; played: { length: number } }>) =>
      ({ paused: true, ended: false, readyState: 4, played: { length: 0 }, ...over });
    const page = (videos: unknown[], shadowVideos: unknown[] = []) => ({
      querySelectorAll: (selector: string) => selector === "video" ? videos
        : shadowVideos.length ? [{ shadowRoot: { querySelectorAll: (s: string) => (s === "video" ? shadowVideos : []) } }] : []
    });
    const report = (document: unknown, played = true) => {
      const w = fakeWindow("evil.example", "https://evil.example");
      (w.win as unknown as { document: unknown }).document = document;
      const r = fakeRuntime();
      installBridge(w.win as unknown as BridgeWindow, r.runtime as unknown as BridgeRuntime);
      // The page posts this itself; the adapter is not involved.
      w.fire("message", { source: w.win, data: { source: FROM_PAGE, kind: "state", state: playingState, inReplyTo: null, played } });
      return r.sent[0] as { state: { rate: number | null; playing: boolean }; played: boolean };
    };
    // A page with no video at all cannot be a target, whatever it posts.
    expect(report(page([]))).toMatchObject({ state: NO_VIDEO, played: false });
    // A paused video that never played: not playing, and not "has played".
    expect(report(page([video({})]))).toMatchObject({ state: { rate: 1.5, playing: false }, played: false });
    // Paused now, played before: it may rejoin as a paused tab, but is not playing.
    expect(report(page([video({ played: { length: 1 } })]))).toMatchObject({ state: { playing: false }, played: true });
    // Really playing: passed on as reported.
    expect(report(page([video({ paused: false })]))).toMatchObject({ state: { rate: 1.5, playing: true }, played: true });
    // An ended or not-yet-loaded element is not playing.
    expect(report(page([video({ paused: false, ended: true })]))).toMatchObject({ state: { playing: false } });
    expect(report(page([video({ paused: false, readyState: 1 })]))).toMatchObject({ state: { playing: false } });
    // A web-component player: its video is in an open shadow root.
    expect(report(page([], [video({ paused: false })]))).toMatchObject({ state: { playing: true }, played: true });
    // An answer to an intent is checked the same way.
    const w = fakeWindow();
    (w.win as unknown as { document: unknown }).document = page([]);
    const r = fakeRuntime();
    installBridge(w.win as unknown as BridgeWindow, r.runtime as unknown as BridgeRuntime);
    w.fire("message", { source: w.win, data: { source: FROM_PAGE, kind: "state", state: playingState, inReplyTo: "i9", played: true } });
    expect(r.sent).toEqual([{ kind: "page-state", state: NO_VIDEO, host: "www.youtube.com", inReplyTo: "i9", played: false }]);
  });

  it("spaces the reports it passes on, however fast the page posts, and always sends the newest (D-03)", () => {
    let time = 1000;
    const timers: Array<{ at: number; fn: () => void }> = [];
    const clock = {
      now: () => time,
      setTimeout: (fn: () => void, ms: number) => { const timer = { at: time + ms, fn }; timers.push(timer); return timer; },
      clearTimeout: (handle: unknown) => { const i = timers.indexOf(handle as { at: number; fn: () => void }); if (i >= 0) timers.splice(i, 1); }
    };
    const advance = (ms: number): void => {
      time += ms;
      for (const timer of timers.splice(0)) if (timer.at <= time) timer.fn(); else timers.push(timer);
    };
    const w = fakeWindow();
    const r = fakeRuntime();
    installBridge(w.win as unknown as BridgeWindow, r.runtime as unknown as BridgeRuntime, { clock, reportMs: 50, repliesPerSecond: 5 });
    const post = (rate: number, inReplyTo: string | null = null) =>
      w.fire("message", { source: w.win, data: { source: FROM_PAGE, kind: "state", state: { ...playingState, rate }, inReplyTo, played: true } });
    for (let i = 0; i < 1000; i++) post(1 + (i % 4) * 0.25);
    post(2);
    expect(r.sent).toHaveLength(1); // the first at once
    advance(50);
    expect(r.sent).toHaveLength(2); // then the newest, once
    expect((r.sent[1] as { state: { rate: number } }).state.rate).toBe(2);
    advance(500);
    expect(r.sent).toHaveLength(2);
    // Answers go at once, up to a number per second no real page reaches.
    for (let i = 0; i < 50; i++) post(1, `i${i}`);
    expect(r.sent).toHaveLength(2 + 5);
    advance(1000);
    post(1, "later");
    expect(r.sent).toHaveLength(2 + 5 + 1);
    // Leaving the page drops a report still waiting and says the video is gone.
    post(3);
    post(3.5);
    w.fire("pagehide", {});
    advance(100);
    expect(r.sent.at(-1)).toEqual({ kind: "page-state", state: NO_VIDEO, host: null, inReplyTo: null, played: false });
  });

  it("drops a held-back older report when an answer goes out, so the answer stays the last word", () => {
    let time = 1000;
    const timers: Array<{ at: number; fn: () => void }> = [];
    const clock = {
      now: () => time,
      setTimeout: (fn: () => void, ms: number) => { const timer = { at: time + ms, fn }; timers.push(timer); return timer; },
      clearTimeout: (handle: unknown) => { const i = timers.indexOf(handle as { at: number; fn: () => void }); if (i >= 0) timers.splice(i, 1); }
    };
    const advance = (ms: number): void => {
      time += ms;
      for (const timer of timers.splice(0)) if (timer.at <= time) timer.fn(); else timers.push(timer);
    };
    const w = fakeWindow();
    const r = fakeRuntime();
    installBridge(w.win as unknown as BridgeWindow, r.runtime as unknown as BridgeRuntime, { clock, reportMs: 50 });
    const post = (rate: number, title: string, inReplyTo: string | null = null) =>
      w.fire("message", { source: w.win, data: { source: FROM_PAGE, kind: "state", state: { ...playingState, rate, title }, inReplyTo, played: true } });
    const sent = () => (r.sent as { kind: string; state: { rate: number; title: string }; inReplyTo: string | null }[])
      .map((m) => (m.kind === "page-state" ? `${m.inReplyTo ?? "-"} ${m.state.rate} ${m.state.title}` : `${m.inReplyTo} ${m.kind}`));
    // The adapter's refresh() reports at once, past its own coalescer; a change 10 ms later is held by the bridge.
    post(1, "A");
    advance(10);
    post(1, "A2");
    advance(10);
    // The deck's intent is answered with the newer rate before the held report is due.
    post(1.25, "A2", "hk1-1");
    advance(100);
    expect(sent()).toEqual(["- 1 A", "hk1-1 1.25 A2"]);
    // An error answer carries no state: a held report still goes out after it.
    post(1.5, "B");
    advance(10);
    post(1.75, "B");
    w.fire("message", { source: w.win, data: { source: FROM_PAGE, kind: "error", code: "unsupported", message: "nope", inReplyTo: "i3" } });
    advance(100);
    expect(sent().at(-1)).toBe("- 1.75 B");
  });

  it("relays page errors and drops anything else", () => {
    const w = fakeWindow();
    const r = fakeRuntime();
    installBridge(w.win as unknown as BridgeWindow, r.runtime as unknown as BridgeRuntime);
    w.fire("message", { source: w.win, data: { source: FROM_PAGE, kind: "error", code: "unsupported", message: "nope", inReplyTo: "i2" } });
    w.fire("message", { source: w.win, data: { source: FROM_BRIDGE, kind: "intent" } });
    w.fire("message", { source: w.win, data: "hello" });
    expect(r.sent).toEqual([{ kind: "page-error", code: "unsupported", message: "nope", inReplyTo: "i2" }]);
  });

  it("passes the worker's intents and refresh requests to the page, posted to its own origin", () => {
    const w = fakeWindow();
    const r = fakeRuntime();
    installBridge(w.win as unknown as BridgeWindow, r.runtime as unknown as BridgeRuntime);
    const i = intent({ type: "speed.reset" });
    r.deliver({ kind: "intent", intent: i });
    r.deliver({ kind: "refresh" });
    r.deliver({ kind: "intent", intent: { type: "speed.reset" } }); // not a valid intent
    expect(w.posted).toEqual([
      { message: { source: FROM_BRIDGE, kind: "intent", intent: i }, origin: "https://www.youtube.com" },
      { message: { source: FROM_BRIDGE, kind: "refresh" }, origin: "https://www.youtube.com" }
    ]);
  });

  it("says the video is gone when the page is left, and asks for a report when it comes back from the cache", () => {
    const w = fakeWindow();
    const r = fakeRuntime();
    installBridge(w.win as unknown as BridgeWindow, r.runtime as unknown as BridgeRuntime);
    w.fire("pagehide", { persisted: false });
    expect(r.sent).toEqual([{ kind: "page-state", state: NO_VIDEO, host: null, inReplyTo: null, played: false }]);
    w.fire("pageshow", { persisted: false });
    expect(w.posted).toEqual([]);
    w.fire("pageshow", { persisted: true });
    expect(w.posted).toEqual([{ message: { source: FROM_BRIDGE, kind: "refresh" }, origin: "https://www.youtube.com" }]);
  });

  it("survives a runtime that throws after an extension reload, and posts with * on a file page", () => {
    const w = fakeWindow("", "null");
    const r = fakeRuntime(true);
    installBridge(w.win as unknown as BridgeWindow, r.runtime as unknown as BridgeRuntime);
    expect(() => w.fire("message", { source: w.win, data: { source: FROM_PAGE, kind: "state", state: playingState, inReplyTo: null } })).not.toThrow();
    expect(() => w.fire("pagehide", {})).not.toThrow();
    r.deliver({ kind: "refresh" });
    expect(w.posted[0].origin).toBe("*");
  });
});

describe("page boundary (main world)", () => {
  it("a newer adapter silences the one before it (B4)", () => {
    const w = fakeWindow();
    const win = w.win as unknown as PageWindow;
    const first = claimPage(w.win);
    const a: string[] = [];
    listenToBridge(win, { handle: (i) => a.push(i.type), refresh: () => a.push("refresh") }, first);
    const second = claimPage(w.win);
    const b: string[] = [];
    listenToBridge(win, { handle: (i) => b.push(i.type), refresh: () => b.push("refresh") }, second);
    w.fire("message", { source: w.win, data: { source: FROM_BRIDGE, kind: "intent", intent: intent({ type: "transport.toggle" }) } });
    expect(a).toEqual([]);
    expect(b).toEqual(["transport.toggle"]);
    expect(first.current).toBe(false);
    expect(second.current).toBe(true);
    postReport(win, { kind: "state", state: NO_VIDEO, inReplyTo: null, played: false }, first);
    expect(w.posted).toEqual([]);
    postReport(win, { kind: "state", state: NO_VIDEO, inReplyTo: null, played: false }, second);
    expect(w.posted).toHaveLength(1);
    const legacy = { __vjsterAdapter: true };
    expect(claimPage(legacy).current).toBe(true);
  });

  it("releases native looping and stops seeking when a second adapter takes over", () => {
    vi.useFakeTimers();
    const w = fakeWindow();
    const video = {
      playbackRate: 1, currentTime: 3, duration: 20, loop: false, paused: false, ended: false,
      play: async () => {}, pause: () => {}
    };
    const control = videoControl(() => video);
    const adapter = new Adapter(() => control, () => {});
    try {
      listenToBridge(w.win as unknown as PageWindow, adapter, claimPage(w.win));
      adapter.handle(intent({ type: "loop.video" }));
      expect(video.loop).toBe(true);
      expect(vi.getTimerCount()).toBeGreaterThan(0);
      claimPage(w.win);
      expect(video.loop).toBe(false);
      video.currentTime = video.duration;
      vi.advanceTimersByTime(1500);
      expect(video.currentTime).toBe(video.duration);
      expect(vi.getTimerCount()).toBe(0);
    } finally {
      adapter.dispose();
      vi.useRealTimers();
    }
  });

  it("an orphaned bridge stops reading the page (O2)", () => {
    const w1 = fakeWindow();
    const r1 = fakeRuntime();
    installBridge(w1.win as unknown as BridgeWindow, r1.runtime as unknown as BridgeRuntime, { alive: () => false });
    w1.fire("message", { source: w1.win, data: { source: FROM_PAGE, kind: "state", state: playingState, inReplyTo: "i1", played: true } });
    expect(r1.sent).toEqual([]);

    const w2 = fakeWindow();
    const r2 = fakeRuntime();
    installBridge(w2.win as unknown as BridgeWindow, r2.runtime as unknown as BridgeRuntime, { alive: () => true });
    w2.fire("message", { source: w2.win, data: { source: FROM_PAGE, kind: "state", state: playingState, inReplyTo: "i1", played: true } });
    expect(r2.sent).toHaveLength(1);
    expect((r2.sent[0] as { kind: string }).kind).toBe("page-state");
  });

  it("hands the bridge's intents and refresh requests to the adapter, only from this window", () => {
    const w = fakeWindow();
    const got: string[] = [];
    listenToBridge(w.win as unknown as PageWindow, { handle: (i) => got.push(i.type), refresh: () => got.push("refresh") });
    const i = intent({ type: "transport.toggle" });
    w.fire("message", { source: {}, data: { source: FROM_BRIDGE, kind: "intent", intent: i } });
    w.fire("message", { source: w.win, data: { source: FROM_PAGE, kind: "intent", intent: i } });
    w.fire("message", { source: w.win, data: { source: FROM_BRIDGE, kind: "intent", intent: i } });
    w.fire("message", { source: w.win, data: { source: FROM_BRIDGE, kind: "refresh" } });
    expect(got).toEqual(["transport.toggle", "refresh"]);
  });

  it("posts adapter reports in the bridge's format", () => {
    const w = fakeWindow();
    postReport(w.win as unknown as PageWindow, { kind: "state", state: NO_VIDEO, inReplyTo: "i3", played: true });
    postReport(w.win as unknown as PageWindow, { kind: "error", code: "no-video", message: "none", inReplyTo: "i4" });
    expect(w.posted).toEqual([
      { message: { source: FROM_PAGE, kind: "state", state: NO_VIDEO, inReplyTo: "i3", played: true }, origin: "https://www.youtube.com" },
      { message: { source: FROM_PAGE, kind: "error", code: "no-video", message: "none", inReplyTo: "i4" }, origin: "https://www.youtube.com" }
    ]);
  });
});

/** The worker's options: the all-sites choice as stored, Chrome's permission, the scripting API, and what Chrome has registered. */
type WorkerOpts = { port?: unknown; pinned?: unknown; standby?: unknown; times?: unknown; allSites?: unknown; granted?: boolean; scripting?: boolean; registered?: string[]; scriptingMs?: number };

/** A chrome object with just what the worker uses, driven by the test. */
function fakeChrome(opts: WorkerOpts = {}) {
  const event = <A extends unknown[]>() => {
    const fns: ((...a: A) => void)[] = [];
    return { addListener: (fn: (...a: A) => void) => void fns.push(fn), fire: (...a: A) => fns.forEach((fn) => fn(...a)) };
  };
  const toTabs: { tabId: number; message: unknown; options: unknown }[] = [];
  const alarms: { name: string; info: unknown }[] = [];
  const sessionSets: Record<string, unknown>[] = [];
  const unreachable = new Set<number>([6]);
  // Chrome's dynamically registered scripts: the ids it holds, and every register and unregister call.
  const registered = [...(opts.registered ?? ALL_SITES_IDS)];
  const scriptingCalls: [string, string[]][] = [];
  const registeredScripts: unknown[] = [];
  /** Chrome's every-site permission now; a test may take it back. */
  const granted = { value: opts.granted ?? true };
  // Chrome answers its scripting calls later; a test may make that take a while.
  const later = () => new Promise((r) => setTimeout(r, opts.scriptingMs ?? 0));
  const scripting = {
    getRegisteredContentScripts: async (filter: { ids: string[] }) => {
      const ids = registered.filter((id) => filter.ids.includes(id)).map((id) => ({ id }));
      if (opts.scriptingMs) await later();
      return ids;
    },
    registerContentScripts: async (scripts: { id: string }[]) => {
      scriptingCalls.push(["register", scripts.map((s) => s.id)]);
      registeredScripts.push(scripts);
      for (const s of scripts) if (!registered.includes(s.id)) registered.push(s.id);
    },
    unregisterContentScripts: async (filter: { ids: string[] }) => {
      scriptingCalls.push(["unregister", [...filter.ids]]);
      for (const id of filter.ids) if (registered.includes(id)) registered.splice(registered.indexOf(id), 1);
    }
  };
  const c = {
    runtime: {
      id: "abcdefghijklmnopabcdefghijklmnop",
      onMessage: event<[unknown, { tab?: { id?: number; windowId: number }; frameId?: number; id?: string; url?: string }, ((response: unknown) => void)?]>()
    },
    tabs: {
      query: async (info: { active?: boolean }) => (info.active ? [{ id: 5, windowId: 1 }] : [{ id: 5, windowId: 1 }, { id: 6, windowId: 2 }, { windowId: 3 }]),
      sendMessage: async (tabId: number, message: unknown, options: unknown) => {
        toTabs.push({ tabId, message, options });
        if (unreachable.has(tabId)) throw new Error("Could not establish connection. Receiving end does not exist.");
      },
      onRemoved: event<[number]>(),
      onActivated: event<[{ tabId: number; windowId: number }]>(),
      onAttached: event<[number, { newWindowId: number; newPosition: number }]>(),
      onReplaced: event<[number, number]>()
    },
    windows: { WINDOW_ID_NONE: -1, getLastFocused: async () => ({ id: 1, focused: true }), onFocusChanged: event<[number]>() },
    storage: {
      local: { get: async () => ({ "vjster.port": opts.port ?? 48151, "vjster.allSites": opts.allSites ?? true }) },
      session: {
        get: async () => ({
          "vjster.pinnedTab": opts.pinned ?? null,
          ...(opts.standby === undefined ? {} : { "vjster.linkStandby": opts.standby }),
          ...(opts.times === undefined ? {} : { "vjster.tabTimes": opts.times })
        }),
        set: async (items: Record<string, unknown>) => void sessionSets.push(items)
      },
      onChanged: event<[Record<string, { newValue?: unknown }>, string]>()
    },
    alarms: { create: async (name: string, info: unknown) => void alarms.push({ name, info }), onAlarm: event<[{ name: string }]>() },
    permissions: { contains: async () => granted.value, onRemoved: event<[{ origins?: string[] }]>() },
    ...(opts.scripting === false ? {} : { scripting })
  };
  return { c, toTabs, alarms, sessionSets, unreachable, registered, scriptingCalls, registeredScripts, granted };
}

function fakeSocketFactory() {
  const opened: { url: string; socket: SocketLike & { sent: string[]; open(): void; drop(): void } }[] = [];
  const openSocket = (url: string) => {
    const socket = {
      readyState: 0,
      sent: [] as string[],
      send(d: string) {
        this.sent.push(d);
      },
      close() {
        this.readyState = 3;
      },
      onopen: null as SocketLike["onopen"],
      onclose: null as SocketLike["onclose"],
      onerror: null as SocketLike["onerror"],
      onmessage: null as SocketLike["onmessage"],
      open() {
        this.readyState = 1;
        this.onopen?.({});
      },
      drop() {
        this.readyState = 3;
        this.onclose?.({});
      }
    };
    opened.push({ url, socket });
    return socket;
  };
  return { opened, openSocket };
}

async function bootWorker(opts: WorkerOpts = {}) {
  const chrome = fakeChrome(opts);
  const sockets = fakeSocketFactory();
  let clock = 1000;
  const logged: string[] = [];
  const worker = installWorker({ chrome: chrome.c as unknown as WorkerChrome, openSocket: sockets.openSocket, now: () => (clock += 10), random: () => 0.5, log: (l) => logged.push(l) });
  await worker.booted;
  await flush();
  return { ...chrome, ...sockets, worker, logged };
}

describe("service worker wiring (R-LNK-3, R-TGT-1..4)", () => {
  it("boots: reads the port, restores the pin, creates the one-minute alarm, connects, and asks every tab for state", async () => {
    const { opened, alarms, toTabs, worker } = await bootWorker({ pinned: 5 });
    expect(opened.map((o) => o.url)).toEqual(["ws://127.0.0.1:48151/"]);
    expect(alarms).toEqual([{ name: ALARM, info: { periodInMinutes: 1 } }]);
    expect(ALARM).toBe("vjster-link");
    expect(worker.router.pinned).toBe(5);
    expect(toTabs).toEqual([
      { tabId: 5, message: { kind: "refresh" }, options: { frameId: 0 } },
      { tabId: 6, message: { kind: "refresh" }, options: { frameId: 0 } }
    ]);
  });

  it("asks every tab again when the link opens", async () => {
    const { opened, toTabs } = await bootWorker();
    toTabs.length = 0;
    opened[0].socket.open();
    await flush();
    expect(toTabs.filter((t) => (t.message as { kind: string }).kind === "refresh").map((t) => t.tabId)).toEqual([5, 6]);
  });

  it("takes page reports only from this extension's bridge in a tab's top frame", async () => {
    const { c, worker } = await bootWorker();
    const report = { kind: "page-state", state: playingState, host: "a.example", inReplyTo: null, played: true };
    c.runtime.onMessage.fire(report, { tab: { id: 7, windowId: 1 }, frameId: 0, id: "ponmlkjihgfedcbaponmlkjihgfedcba" });
    c.runtime.onMessage.fire(report, { frameId: 0, id: c.runtime.id });
    c.runtime.onMessage.fire(report, { tab: { id: 7, windowId: 1 }, frameId: 2, id: c.runtime.id });
    c.runtime.onMessage.fire(report, { tab: { id: 7, windowId: 1 }, id: c.runtime.id });
    expect(worker.router.target()).toBeNull();
    c.runtime.onMessage.fire(report, { tab: { id: 7, windowId: 1 }, frameId: 0, id: c.runtime.id });
    expect(worker.router.target()).toBe(7);
  });

  it("delivers intents to the target tab's top frame only", async () => {
    const { c, worker, toTabs } = await bootWorker();
    c.runtime.onMessage.fire({ kind: "page-state", state: playingState, host: "a.example", inReplyTo: null, played: true }, { tab: { id: 5, windowId: 1 }, frameId: 0, id: c.runtime.id });
    toTabs.length = 0;
    const i = intent({ type: "speed.reset" });
    await worker.router.intent(i);
    expect(toTabs).toEqual([{ tabId: 5, message: { kind: "intent", intent: i }, options: { frameId: 0 } }]);
  });

  it("reconnects to a new port when the options page saves one", async () => {
    const { c, opened } = await bootWorker();
    c.storage.onChanged.fire({ "vjster.port": { newValue: 48160 } }, "local");
    c.storage.onChanged.fire({ "vjster.port": { newValue: 48170 } }, "sync");
    expect(opened.map((o) => o.url)).toEqual(["ws://127.0.0.1:48151/", "ws://127.0.0.1:48160/"]);
  });

  it("gives its scripts to tabs that were open before the install, where it may run, and says to reload where it cannot (D-05)", async () => {
    const injected: Array<{ tabId: number; file: string; world?: string }> = [];
    const withInject = fakeChrome({ allSites: false });
    const tabs = [
      { id: 5, windowId: 1, url: "https://www.youtube.com/watch?v=abc" },
      { id: 6, windowId: 1, url: "https://example.org/clip" }, // not YouTube, and every-site is off
      { id: 7, windowId: 1 }, // no address: no access to that site
      { id: 8, windowId: 2, url: "chrome://extensions/" },
      { id: 9, windowId: 2, url: "https://m.youtube.com/watch?v=def" }
    ];
    withInject.c.tabs.query = (async (info: { active?: boolean }) => (info.active ? [tabs[0]] : tabs)) as typeof withInject.c.tabs.query;
    (withInject.c.scripting as unknown as { executeScript: unknown }).executeScript = async (injection: { target: { tabId: number }; files: string[]; world?: string }) => {
      if (injection.target.tabId === 9) throw new Error("Cannot access contents of the page.");
      injected.push({ tabId: injection.target.tabId, file: injection.files[0], world: injection.world });
    };
    const sockets = fakeSocketFactory();
    const worker = installWorker({ chrome: withInject.c as unknown as WorkerChrome, openSocket: sockets.openSocket, now: () => 0, random: () => 0.5 });
    await worker.booted;
    expect(await worker.adoptOpenTabs()).toBe(1);
    // The bridge first, then the adapter in the page's own world; only the YouTube tab Chrome let it into.
    expect(injected).toEqual([{ tabId: 5, file: "content-bridge.js", world: undefined }, { tabId: 5, file: "content-main.js", world: "MAIN" }]);

    // The Chrome Web Store build has no scripting permission: nothing is injected, and the options page is told.
    const store = fakeChrome({ scripting: false });
    const storeSockets = fakeSocketFactory();
    const storeWorker = installWorker({ chrome: store.c as unknown as WorkerChrome, openSocket: storeSockets.openSocket, now: () => 0, random: () => 0.5 });
    await storeWorker.booted;
    expect(await storeWorker.adoptOpenTabs()).toBe(0);
    expect(store.sessionSets).toContainEqual({ "vjster.reloadTabs": true });
    const answers: unknown[] = [];
    store.c.runtime.onMessage.fire({ kind: "link-status" },
      { id: store.c.runtime.id, url: `chrome-extension://${store.c.runtime.id}/options.html` }, (answer) => answers.push(answer));
    await flush();
    expect(answers.at(-1)).toMatchObject({ reloadTabs: true });
  });

  it("dims the toolbar button while the link is down, lights it when the link is up, and never puts an alert badge on it", async () => {
    const fake = fakeChrome();
    const icons: Record<number, string>[] = [];
    const badges: string[] = [];
    (fake.c as unknown as { action: unknown }).action = {
      setIcon: (details: { path: Record<number, string> }) => void icons.push(details.path),
      setBadgeText: (details: { text: string }) => void badges.push(details.text)
    };
    const sockets = fakeSocketFactory();
    const worker = installWorker({ chrome: fake.c as unknown as WorkerChrome, openSocket: sockets.openSocket, now: () => 0, random: () => 0.5 });
    await worker.booted;
    expect(badges).toEqual([""]);
    expect(icons.at(-1)).toEqual(UNLINKED_ICONS);
    sockets.opened[0].socket.open();
    expect(icons.at(-1)).toEqual(LINKED_ICONS);
    sockets.opened[0].socket.drop();
    expect(icons.at(-1)).toEqual(UNLINKED_ICONS);
    expect(badges).toEqual([""]);
    worker.link.restart();
    sockets.opened[1].socket.open();
    expect(icons.at(-1)).toEqual(LINKED_ICONS);
    fake.c.storage.onChanged.fire({ "vjster.port": { newValue: 48155 } }, "local");
    expect(icons.at(-1)).toEqual(UNLINKED_ICONS);
    sockets.opened.at(-1)!.socket.drop();
    const count = icons.length;
    worker.link.restart();
    sockets.opened.at(-1)!.socket.drop();
    worker.link.restart();
    sockets.opened.at(-1)!.socket.drop();
    expect(icons.length).toBe(count);
    worker.link.stop();
  });

  it("tells this extension's own options page how the link is, and nobody else", async () => {
    const { c, opened } = await bootWorker();
    const answers: unknown[] = [];
    const ask = (sender: { tab?: { id?: number; windowId: number }; frameId?: number; id?: string; url?: string }) =>
      c.runtime.onMessage.fire({ kind: "link-status" }, sender, (answer) => answers.push(answer));
    const options = { id: c.runtime.id, url: `chrome-extension://${c.runtime.id}/options.html`, tab: { id: 9, windowId: 1 }, frameId: 0 };
    ask(options);
    await flush();
    // Never linked since the install: the page's first line is a neutral "waiting", not a red "not connected".
    expect(answers).toEqual([{ state: "connecting", port: 48151, everLinked: false, target: null }]);
    opened[0].socket.open();
    ask(options);
    await flush();
    expect(answers.at(-1)).toEqual({ state: "up", port: 48151, everLinked: true, target: null });
    opened[0].socket.drop();
    ask(options);
    await flush();
    expect(answers.at(-1)).toEqual({ state: "down", port: 48151, everLinked: true, target: null });
    // The Side Panel is one of the extension's own pages too, and is told which tab is controlled.
    c.runtime.onMessage.fire({ kind: "page-state", state: { rate: 1, quality: null, qualities: [], capabilities: ["rate"], playing: true, title: "t" }, host: "www.youtube.com" },
      { id: c.runtime.id, url: "https://www.youtube.com/watch?v=x", tab: { id: 5, windowId: 1 }, frameId: 0 }, () => undefined);
    ask({ id: c.runtime.id, url: `chrome-extension://${c.runtime.id}/sidepanel.html` });
    await flush();
    expect(answers.at(-1)).toMatchObject({ state: "down", port: 48151, target: 5 });
    expect(answers.at(-1)).not.toHaveProperty("pinned");
    answers.pop();
    // A YouTube tab's bridge, another extension, or another extension's page: no answer.
    ask({ id: c.runtime.id, url: "https://www.youtube.com/watch?v=x", tab: { id: 5, windowId: 1 }, frameId: 0 });
    ask({ id: "ponmlkjihgfedcbaponmlkjihgfedcba", url: "chrome-extension://ponmlkjihgfedcbaponmlkjihgfedcba/options.html" });
    ask({ id: c.runtime.id, url: "chrome-extension://ponmlkjihgfedcbaponmlkjihgfedcba/options.html" });
    await flush();
    expect(answers).toHaveLength(3);
  });

  it("reconnects on its own alarm only", async () => {
    const { c, opened, worker } = await bootWorker();
    worker.link.stop();
    c.alarms.onAlarm.fire({ name: "someone-else" });
    await flush();
    expect(opened).toHaveLength(1);
    c.alarms.onAlarm.fire({ name: ALARM });
    await flush();
    expect(opened).toHaveLength(2);
  });

  it("waits for the stored port and standby before an alarm reconnects (B1)", async () => {
    const fake = fakeChrome({ standby: true });
    const sockets = fakeSocketFactory();
    const worker = installWorker({
      chrome: fake.c as unknown as WorkerChrome,
      openSocket: sockets.openSocket,
      now: () => 0,
      random: () => 0.5
    });
    fake.c.alarms.onAlarm.fire({ name: ALARM });
    await worker.booted;
    await flush();
    expect(sockets.opened.map((o) => o.url)).toEqual(["ws://127.0.0.1:48151/?standby=1"]);
    worker.link.stop();
  });

  it("forgets a tab that Chrome replaced (B8)", async () => {
    const { c, worker } = await bootWorker();
    c.runtime.onMessage.fire(
      { kind: "page-state", state: playingState, host: "a.example", inReplyTo: null, played: true },
      { tab: { id: 8, windowId: 2 }, frameId: 0, id: c.runtime.id }
    );
    expect(worker.router.target()).toBe(8);
    c.tabs.onReplaced.fire(9, 8);
    expect(worker.router.target()).toBeNull();
    worker.link.stop();
  });

  it("follows tab moves, closes and window focus", async () => {
    const { c, worker } = await bootWorker();
    const send = (tab: number, windowId: number) =>
      c.runtime.onMessage.fire({ kind: "page-state", state: playingState, host: "a.example", inReplyTo: null, played: true }, { tab: { id: tab, windowId }, frameId: 0, id: c.runtime.id });
    send(5, 1);
    send(8, 2);
    c.tabs.onActivated.fire({ tabId: 8, windowId: 2 });
    c.tabs.onActivated.fire({ tabId: 5, windowId: 3 });
    c.windows.onFocusChanged.fire(3);
    expect(worker.router.target()).toBe(8); // tab 5 is still recorded in window 1
    c.tabs.onAttached.fire(5, { newWindowId: 3, newPosition: 0 });
    expect(worker.router.target()).toBe(5);
    c.windows.onFocusChanged.fire(-1);
    c.tabs.onRemoved.fire(5);
    expect(worker.router.target()).toBe(8);
  });

  it("lets a paused tab rejoin when its page says its video has played (a restarted worker)", async () => {
    const { c, worker } = await bootWorker();
    const paused = { ...playingState, playing: false };
    c.runtime.onMessage.fire({ kind: "page-state", state: paused, host: "a.example", inReplyTo: null, played: false }, { tab: { id: 5, windowId: 1 }, frameId: 0, id: c.runtime.id });
    expect(worker.router.target()).toBeNull();
    c.runtime.onMessage.fire({ kind: "page-state", state: paused, host: "a.example", inReplyTo: null, played: true }, { tab: { id: 5, windowId: 1 }, frameId: 0, id: c.runtime.id });
    expect(worker.router.target()).toBe(5);
  });

  it("takes a tab's window from the sender", async () => {
    const { c, worker } = await bootWorker();
    const send = (tab: number, windowId: number) =>
      c.runtime.onMessage.fire({ kind: "page-state", state: playingState, host: "a.example", inReplyTo: null, played: true }, { tab: { id: tab, windowId }, frameId: 0, id: c.runtime.id });
    send(5, 1);
    send(8, 2);
    c.tabs.onActivated.fire({ tabId: 8, windowId: 2 });
    c.windows.onFocusChanged.fire(2);
    expect(worker.router.target()).toBe(8);
    c.tabs.onActivated.fire({ tabId: 5, windowId: 1 });
    c.windows.onFocusChanged.fire(1);
    expect(worker.router.target()).toBe(5);
  });

  it("notes once per tab, in its own console, a YouTube player without quality control (R-QLT-2)", async () => {
    const { c, logged } = await bootWorker();
    const fire = (tab: number, host: string, capabilities: string[]) =>
      c.runtime.onMessage.fire({ kind: "page-state", state: { ...playingState, capabilities }, host, inReplyTo: null, played: true }, { tab: { id: tab, windowId: 1 }, frameId: 0, id: c.runtime.id });
    fire(6, "www.youtube.com", ["speed", "quality", "transport"]);
    fire(7, "news.example", ["speed", "transport"]);
    c.runtime.onMessage.fire({ kind: "page-state", state: NO_VIDEO, host: "www.youtube.com", inReplyTo: null, played: false }, { tab: { id: 8, windowId: 1 }, frameId: 0, id: c.runtime.id });
    expect(logged).toEqual([]);
    fire(5, "www.youtube.com", ["speed", "transport"]);
    fire(5, "www.youtube.com", ["speed", "transport"]);
    expect(logged).toEqual([NO_QUALITY_NOTE]);
    c.tabs.onRemoved.fire(5);
    fire(5, "www.youtube.com", ["speed", "transport"]); // a new page in a reused tab id is noted again
    expect(logged).toEqual([NO_QUALITY_NOTE, NO_QUALITY_NOTE]);
    expect(NO_QUALITY_NOTE).not.toMatch(/http|youtube\.com/);
  });

  // D-02: Chrome stops an idle worker; the next one must not take the link back from the newer copy as a new client.
  it("remembers for the session that another copy took the link, and starts again as a standby client", async () => {
    const first = await bootWorker();
    expect(first.opened.map((o) => o.url)).toEqual(["ws://127.0.0.1:48151/"]);
    first.opened[0].socket.open();
    // The server's close when a newer connection for the same target arrives (R-LNK-4).
    (first.opened[0].socket as { readyState: number }).readyState = 3;
    first.opened[0].socket.onclose?.({ code: 4000 });
    await flush();
    expect(first.sessionSets).toContainEqual({ "vjster.linkStandby": true });
    expect(first.logged).toContain(STANDBY_NOTE);
    expect(first.worker.link.standby).toBe(true);
    first.worker.link.stop();
    const next = await bootWorker({ standby: true });
    expect(next.opened.map((o) => o.url)).toEqual(["ws://127.0.0.1:48151/?standby=1"]);
    // On the link again (the other copy has gone): an ordinary client, and the session says so.
    next.opened[0].socket.open();
    await flush();
    expect(next.sessionSets).toContainEqual({ "vjster.linkStandby": false });
    expect(next.worker.link.standby).toBe(false);
    next.worker.link.stop();
  });

  it("saves the pin in session storage", async () => {
    const { c, worker, sessionSets } = await bootWorker();
    c.runtime.onMessage.fire({ kind: "page-state", state: playingState, host: "a.example", inReplyTo: null, played: true }, { tab: { id: 5, windowId: 1 }, frameId: 0, id: c.runtime.id });
    await worker.router.intent(intent({ type: "pin.set", pinned: true }));
    expect(sessionSets.filter((s) => "vjster.pinnedTab" in s)).toEqual([{ "vjster.pinnedTab": 5 }]);
  });

  it("keeps the tab paused last over a worker restart (B5)", async () => {
    const { c, worker } = await bootWorker({ times: { "7": [false, 1500, 2000], "9": [false, 1600, 3000] } });
    const pausedState = { ...playingState, playing: false };
    c.runtime.onMessage.fire(
      { kind: "page-state", state: pausedState, host: "a.example", inReplyTo: null, played: true },
      { tab: { id: 7, windowId: 2 }, frameId: 0, id: c.runtime.id }
    );
    c.runtime.onMessage.fire(
      { kind: "page-state", state: pausedState, host: "a.example", inReplyTo: null, played: true },
      { tab: { id: 9, windowId: 2 }, frameId: 0, id: c.runtime.id }
    );
    expect(worker.router.target()).toBe(9);
  });

  it("saves play and pause times in session storage", async () => {
    const { c, sessionSets } = await bootWorker();
    c.runtime.onMessage.fire(
      { kind: "page-state", state: playingState, host: "a.example", inReplyTo: null, played: true },
      { tab: { id: 7, windowId: 2 }, frameId: 0, id: c.runtime.id }
    );
    c.runtime.onMessage.fire(
      { kind: "page-state", state: { ...playingState, playing: false }, host: "a.example", inReplyTo: null, played: true },
      { tab: { id: 7, windowId: 2 }, frameId: 0, id: c.runtime.id }
    );
    const saved = sessionSets.filter((s) => "vjster.tabTimes" in s);
    expect(saved.length).toBeGreaterThan(0);
    const last = saved[saved.length - 1]["vjster.tabTimes"] as Record<string, unknown>;
    expect(last).toEqual({ "7": [false, expect.any(Number), expect.any(Number)] });
  });

  it("forgets the times of a closed tab", async () => {
    const { c, sessionSets } = await bootWorker();
    c.runtime.onMessage.fire(
      { kind: "page-state", state: playingState, host: "a.example", inReplyTo: null, played: true },
      { tab: { id: 7, windowId: 2 }, frameId: 0, id: c.runtime.id }
    );
    c.tabs.onRemoved.fire(7);
    const saved = sessionSets.filter((s) => "vjster.tabTimes" in s);
    expect(saved[saved.length - 1]).toEqual({ "vjster.tabTimes": {} });
  });

  it("does not overwrite stored times when a playing tab reports before boot finishes (B5)", async () => {
    const fake = fakeChrome();
    const sessionData: { "vjster.pinnedTab": null; "vjster.tabTimes"?: unknown; "vjster.linkStandby"?: unknown } = {
      "vjster.pinnedTab": null,
      "vjster.tabTimes": { "7": [false, 1500, 2000], "9": [false, 1600, 3000] }
    };
    fake.c.storage.session.get = async () => ({ ...sessionData });
    fake.c.storage.session.set = async (items: Record<string, unknown>) => {
      fake.sessionSets.push(items);
      Object.assign(sessionData, items);
    };
    const sockets = fakeSocketFactory();
    let clock = 5000;
    const worker = installWorker({
      chrome: fake.c as unknown as WorkerChrome,
      openSocket: sockets.openSocket,
      now: () => (clock += 10),
      random: () => 0.5
    });
    // A playing tab wakes the worker and reports before boot() reads session storage.
    fake.c.runtime.onMessage.fire(
      { kind: "page-state", state: playingState, host: "a.example", inReplyTo: null, played: true },
      { tab: { id: 5, windowId: 1 }, frameId: 0, id: fake.c.runtime.id }
    );
    await worker.booted;
    await flush();
    // Tab 5 disappears; tabs 7 and 9 rejoin paused and must still keep their stored pause times (9 won over 7).
    fake.c.tabs.onRemoved.fire(5);
    const pausedState = { ...playingState, playing: false };
    fake.c.runtime.onMessage.fire(
      { kind: "page-state", state: pausedState, host: "a.example", inReplyTo: null, played: true },
      { tab: { id: 7, windowId: 2 }, frameId: 0, id: fake.c.runtime.id }
    );
    fake.c.runtime.onMessage.fire(
      { kind: "page-state", state: pausedState, host: "a.example", inReplyTo: null, played: true },
      { tab: { id: 9, windowId: 2 }, frameId: 0, id: fake.c.runtime.id }
    );
    expect(worker.router.target()).toBe(9);
    worker.link.stop();
  });

  /** A playing report from a tab's top frame, on `host`. */
  const report = (c: ReturnType<typeof fakeChrome>["c"], tab: number, host: string) =>
    c.runtime.onMessage.fire({ kind: "page-state", state: playingState, host, inReplyTo: null, played: true }, { tab: { id: tab, windowId: 1 }, frameId: 0, id: c.runtime.id });

  it("drops other sites' tabs at once when the all-sites option is turned off, and ignores their reports (D-4)", async () => {
    const { c, worker, scriptingCalls } = await bootWorker();
    report(c, 7, "news.example");
    expect(worker.router.target()).toBe(7);
    c.storage.onChanged.fire({ "vjster.allSites": { newValue: false } }, "local");
    await flush();
    expect(worker.router.target()).toBeNull();
    expect(scriptingCalls).toEqual([["unregister", ALL_SITES_IDS]]);
    report(c, 7, "news.example");
    expect(worker.router.target()).toBeNull();
    report(c, 5, "www.youtube.com");
    expect(worker.router.target()).toBe(5);
  });

  it("registers the all-sites scripts again at start when the option is on but Chrome dropped them (an update or reload)", async () => {
    const { scriptingCalls, registeredScripts } = await bootWorker({ registered: [] });
    expect(scriptingCalls).toEqual([["register", ALL_SITES_IDS]]);
    expect(registeredScripts).toEqual([ALL_SITES_SCRIPTS]);
  });

  it("stays YouTube only and unregisters leftovers when Chrome no longer grants every site", async () => {
    const { c, worker, scriptingCalls } = await bootWorker({ granted: false });
    expect(scriptingCalls).toEqual([["unregister", ALL_SITES_IDS]]);
    report(c, 7, "a.example");
    expect(worker.router.target()).toBeNull();
    report(c, 5, "www.youtube.com");
    expect(worker.router.target()).toBe(5);
  });

  it("drops other sites' tabs when Chrome takes the every-site permission back outside the options page (D-4)", async () => {
    const { c, worker, scriptingCalls, granted } = await bootWorker();
    report(c, 7, "news.example");
    expect(worker.router.target()).toBe(7);
    granted.value = false;
    c.permissions.onRemoved.fire({ origins: ["<all_urls>"] });
    await flush();
    expect(worker.router.target()).toBeNull();
    expect(scriptingCalls).toEqual([["unregister", ALL_SITES_IDS]]);
    report(c, 7, "news.example");
    expect(worker.router.target()).toBeNull();
  });

  it("applies overlapping changes of the option one after another, the last one winning", async () => {
    const { c, registered } = await bootWorker({ scriptingMs: 20 });
    c.storage.onChanged.fire({ "vjster.allSites": { newValue: false } }, "local");
    c.storage.onChanged.fire({ "vjster.allSites": { newValue: true } }, "local");
    await new Promise((r) => setTimeout(r, 200));
    expect([...registered].sort()).toEqual([...ALL_SITES_IDS].sort());
  });

  it("runs without the scripting API (the Chrome Web Store build)", async () => {
    const { c, worker } = await bootWorker({ scripting: false, allSites: false });
    report(c, 7, "a.example");
    expect(worker.router.target()).toBeNull();
  });
});

describe("extension settings (R-LNK-1, D-4)", () => {
  it("accepts ports 1024 to 65535 only", () => {
    expect(readPort(1024)).toBe(1024);
    expect(readPort(65535)).toBe(65535);
    for (const p of [1023, 65536, 1, 0, 48150.5, "48151", null, undefined]) expect(readPort(p)).toBe(48150);
    expect(linkUrl(48151)).toBe("ws://127.0.0.1:48151/");
  });

  it("the options page leaves the all-sites scripts to the worker (A7)", () => {
    const src = readFileSync(join(process.cwd(), "vjster-extension", "src", "settings-view.ts"), "utf8");
    expect(src).not.toContain("chrome.scripting");
    expect(src).toContain('chrome.permissions.request({ origins: ["<all_urls>"] })');
    expect(src).toContain("[ALL_SITES_KEY]: true");
  });

  it("registers the all-sites scripts everywhere but YouTube, in the right worlds", () => {
    expect(ALL_SITES_SCRIPTS.map((s) => [s.js[0], s.world, s.excludeMatches])).toEqual([
      ["content-main.js", "MAIN", ["*://*.youtube.com/*"]],
      ["content-bridge.js", "ISOLATED", ["*://*.youtube.com/*"]]
    ]);
  });

  it("shows every site as on only with the saved choice and Chrome's permission, both (D-4)", () => {
    expect(allSitesChecked(true, true, true)).toBe(true);
    expect(allSitesChecked(true, undefined, true)).toBe(true); // on at install: nothing saved yet
    expect(allSitesChecked(true, false, true)).toBe(false); // Chrome kept the permission after an untick
    expect(allSitesChecked(true, true, false)).toBe(false);
    expect(allSitesChecked(false, true, true)).toBe(false);
  });
});

/** A fake #movie_player with the methods named, a class list and an optional video element. */
function fakePlayer(methods: readonly string[], classes: string[] = [], video: { playbackRate: number } | null = { playbackRate: 1.5 }) {
  const el: Record<string, unknown> = {
    classList: { contains: (c: string) => classes.includes(c) },
    querySelector: (sel: string) => (sel === "video" ? video : null)
  };
  for (const m of methods) el[m] = () => (m === "getVideoData" ? { title: "T" } : m === "getAvailableQualityLevels" ? ["hd720", "auto"] : m === "getPlayerState" ? 1 : 1);
  return el as unknown as YouTubePlayerElement;
}
const doc = (player: unknown, overlay = false) => ({
  getElementById: (id: string) => (id === "movie_player" ? player : null),
  querySelector: () => (overlay ? {} : null)
});

describe("YouTube control (F-4, R-QLT-2, V-3)", () => {
  it("knows YouTube's hosts and nothing that only ends like them", () => {
    for (const h of ["youtube.com", "www.youtube.com", "music.youtube.com", "m.youtube.com"]) expect(isYouTubeHost(h)).toBe(true);
    for (const h of ["evilyoutube.com", "youtube.com.evil.example", "notyoutube.com", ""]) expect(isYouTubeHost(h)).toBe(false);
  });

  it("finds the player with the core methods, quality or not", () => {
    const all = fakePlayer([...CORE_METHODS, ...QUALITY_METHODS]);
    expect(findYouTubePlayer(doc(all))).toBe(all);
    expect(hasQualityApi(all)).toBe(true);
    const noQuality = fakePlayer(CORE_METHODS);
    expect(findYouTubePlayer(doc(noQuality))).toBe(noQuality);
    expect(hasQualityApi(noQuality)).toBe(false);
    for (const missing of CORE_METHODS) {
      const p = fakePlayer([...CORE_METHODS, ...QUALITY_METHODS].filter((m) => m !== missing));
      expect(findYouTubePlayer(doc(p))).toBeNull();
    }
    for (const missing of QUALITY_METHODS) expect(hasQualityApi(fakePlayer([...CORE_METHODS, ...QUALITY_METHODS].filter((m) => m !== missing)))).toBe(false);
    expect(findYouTubePlayer(doc(null))).toBeNull();
  });

  it("reads the element's rate, and turns quality off without the quality methods", () => {
    const c = youTubeControl(fakePlayer(CORE_METHODS), doc(null));
    expect(c.canQuality).toBe(false);
    expect([c.quality(), c.preferredQuality(), c.availableQualities()]).toEqual([null, null, []]);
    expect(c.elementRate()).toBe(1.5);
    expect(c.title()).toBe("T");
    expect(c.playing()).toBe(true);
    const full = youTubeControl(fakePlayer([...CORE_METHODS, ...QUALITY_METHODS]), doc(null));
    expect(full.canQuality).toBe(true);
    expect(full.availableQualities()).toEqual(["hd720", "auto"]);
  });

  it("sees an ad by either class on the player or by the ad overlay", () => {
    const methods = [...CORE_METHODS, ...QUALITY_METHODS];
    expect(youTubeControl(fakePlayer(methods), doc(null)).adShowing()).toBe(false);
    expect(youTubeControl(fakePlayer(methods, ["ad-showing"]), doc(null)).adShowing()).toBe(true);
    expect(youTubeControl(fakePlayer(methods, ["ad-interrupting"]), doc(null)).adShowing()).toBe(true);
    expect(youTubeControl(fakePlayer(methods), doc(null, true)).adShowing()).toBe(true);
  });

  it("calls the quality methods in the forms the probe confirmed (R-QLT-2, F-4)", () => {
    const calls: unknown[][] = [];
    const p = fakePlayer([...CORE_METHODS, ...QUALITY_METHODS]) as unknown as Record<string, unknown>;
    p.setPlaybackQualityRange = (...a: unknown[]) => void calls.push(a);
    const c = youTubeControl(p as unknown as YouTubePlayerElement, doc(null));
    c.setQuality("hd720");
    c.setQualityAuto();
    expect(calls).toEqual([["hd720", "hd720"], ["auto"]]);
  });

  it("needs setPlaybackQualityRange for quality control, and notices quality methods that arrive late", () => {
    const methods = [...CORE_METHODS, "getAvailableQualityLevels", "getPlaybackQuality", "getPreferredQuality"];
    expect(QUALITY_METHODS).toContain("setPlaybackQualityRange");
    const p = fakePlayer(methods);
    expect(hasQualityApi(p)).toBe(false);
    const c = youTubeControl(p, doc(null));
    expect(c.canQuality).toBe(false);
    (p as unknown as Record<string, unknown>).setPlaybackQualityRange = () => undefined;
    expect(c.canQuality).toBe(true);
  });

  it("counts buffering as playing and an unstarted or paused player as not", () => {
    for (const [state, playing] of [[1, true], [3, true], [2, false], [-1, false], [0, false], [5, false]] as const) {
      const p = fakePlayer(CORE_METHODS) as unknown as Record<string, unknown>;
      p.getPlayerState = () => state;
      expect(youTubeControl(p as unknown as YouTubePlayerElement, doc(null)).playing()).toBe(playing);
    }
  });

  it("looks for both ad overlay selectors", () => {
    const seen: string[] = [];
    const d = { querySelector: (sel: string) => (seen.push(sel), null), getElementById: () => null };
    youTubeControl(fakePlayer(CORE_METHODS), d).adShowing();
    expect(seen[0].split(",").map((s) => s.trim())).toEqual([".ytp-ad-player-overlay", ".ytp-ad-player-overlay-layout"]);
  });

  it("refuses an element rate when the player has no video element", () => {
    const c = youTubeControl(fakePlayer(CORE_METHODS, [], null), doc(null));
    expect(() => c.setElementRate(2)).toThrow();
  });
});

describe("plain video control (R-SPD-4, R-QLT-4)", () => {
  function fakeVideo(over: Partial<{ paused: boolean; ended: boolean; playbackRate: number; playRejects: boolean }> = {}) {
    const v = {
      paused: over.paused ?? false,
      ended: over.ended ?? false,
      playbackRate: over.playbackRate ?? 1,
      played: 0,
      play() {
        this.played++;
        return over.playRejects ? Promise.reject(new Error("NotAllowedError")) : Promise.resolve();
      },
      pause() {
        this.paused = true;
      }
    };
    return v;
  }

  it("is speed and play/pause only, on the chosen element", () => {
    const v = fakeVideo({ playbackRate: 1.25 });
    const c = videoControl(() => v);
    expect([c.kind, c.canQuality, c.elementRate(), c.availableRates()]).toEqual(["video", false, 1.25, []]);
    c.setRate(2);
    expect(v.playbackRate).toBe(2);
    c.setElementRate(3);
    expect(v.playbackRate).toBe(3);
    expect(() => c.setQuality("hd720")).toThrow();
    expect(() => c.setQualityAuto()).toThrow();
    expect(c.title()).toBeNull(); // no document in Node
  });

  it("plays only a video that is neither paused nor ended, and survives a refused play()", async () => {
    expect(videoControl(() => fakeVideo()).playing()).toBe(true);
    expect(videoControl(() => fakeVideo({ paused: true })).playing()).toBe(false);
    expect(videoControl(() => fakeVideo({ ended: true })).playing()).toBe(false);
    const v = fakeVideo({ paused: true, playRejects: true });
    const c = videoControl(() => v);
    expect(() => c.play()).not.toThrow();
    await flush();
    expect(v.played).toBe(1);
  });

  it("has no rate and refuses changes when the page has no video", () => {
    const c = videoControl(() => null);
    expect(c.elementRate()).toBeNull();
    expect(c.playing()).toBe(false);
    expect(() => c.setRate(2)).toThrow();
  });
});

describe("Side Panel standalone channel & toolbar fallback", () => {
  it("commands and observes a tab from the Side Panel with the WebSocket link completely down, and guards stale A–B target clicks", async () => {
    const { c, toTabs, worker } = await bootWorker();
    const panelSender = { id: c.runtime.id, url: `chrome-extension://${c.runtime.id}/sidepanel.html` };

    // Tab 7 reports a playing YouTube video with loop capability; WebSocket link is NOT open.
    c.runtime.onMessage.fire(
      {
        kind: "page-state",
        state: { ...playingState, capabilities: ["speed", "quality", "transport", "loop"] },
        host: "www.youtube.com",
        inReplyTo: null,
        played: true
      },
      { id: c.runtime.id, tab: { id: 7, windowId: 1 }, frameId: 0 }
    );

    const statusReplies: unknown[] = [];
    c.runtime.onMessage.fire({ kind: "panel-status", activeTabId: 7 }, panelSender, (r) => statusReplies.push(r));
    await flush();
    expect(statusReplies[0]).toMatchObject({
      target: 7,
      pinned: false,
      activeEligible: true,
      host: "www.youtube.com",
      link: { state: "connecting" }
    });

    // Dispatch Loop Clip from the Side Panel while socket is down; tab answers with loopVideo: true.
    const cmdReplies: unknown[] = [];
    c.runtime.onMessage.fire(
      {
        kind: "panel-intent",
        intent: { v: 1, id: "ui-1", target: "browser", type: "loop.video" },
        activeTabId: 7,
        expectedTarget: 7
      },
      panelSender,
      (r) => cmdReplies.push(r)
    );
    await flush();
    const forwarded = toTabs.at(-1)!;
    expect(forwarded.tabId).toBe(7);
    const forwardedId = ((forwarded.message as { intent: { id: string } }).intent).id;
    expect(forwardedId.startsWith("p-")).toBe(true);

    c.runtime.onMessage.fire(
      {
        kind: "page-state",
        state: { ...playingState, capabilities: ["speed", "quality", "transport", "loop"], loopVideo: true },
        host: "www.youtube.com",
        inReplyTo: forwardedId,
        played: true
      },
      { id: c.runtime.id, tab: { id: 7, windowId: 1 }, frameId: 0 }
    );
    await flush();
    expect(cmdReplies[0]).toMatchObject({ ok: true, status: { target: 7, state: { loopVideo: true } } });

    // Stale expectedTarget on A–B click is rejected without touching the tab.
    const staleReplies: unknown[] = [];
    c.runtime.onMessage.fire(
      {
        kind: "panel-intent",
        intent: { v: 1, id: "ui-2", target: "browser", type: "loop.ab" },
        activeTabId: 7,
        expectedTarget: 99
      },
      panelSender,
      (r) => staleReplies.push(r)
    );
    await flush();
    expect(staleReplies[0]).toMatchObject({ ok: false, code: "no-video" });
    worker.link.stop();
  });

  it("a Side Panel button whose tab never answers gets an error (B7)", async () => {
    const timers: { fn: () => void; ms: number }[] = [];
    const fake = fakeChrome();
    const sockets = fakeSocketFactory();
    let clock = 1000;
    const worker = installWorker({
      chrome: fake.c as unknown as WorkerChrome,
      openSocket: sockets.openSocket,
      now: () => (clock += 10),
      random: () => 0.5,
      afterMs: (fn, ms) => {
        timers.push({ fn, ms });
        return () => undefined;
      }
    });
    await worker.booted;
    await flush();
    const panelSender = { id: fake.c.runtime.id, url: `chrome-extension://${fake.c.runtime.id}/sidepanel.html` };
    fake.c.runtime.onMessage.fire(
      { kind: "page-state", state: playingState, host: "www.youtube.com", inReplyTo: null, played: true },
      { id: fake.c.runtime.id, tab: { id: 7, windowId: 1 }, frameId: 0 }
    );
    const replies: unknown[] = [];
    fake.c.runtime.onMessage.fire(
      {
        kind: "panel-intent",
        intent: { v: 1, id: "ui-9", target: "browser", type: "transport.toggle" },
        activeTabId: 7,
        expectedTarget: 7
      },
      panelSender,
      (r) => replies.push(r)
    );
    await flush();
    expect(timers.map((t) => t.ms)).toEqual([PANEL_ANSWER_MS]);
    timers[0].fn();
    await flush();
    expect(replies[0]).toMatchObject({ ok: false, code: "no-video" });
    worker.link.stop();
  });

  it("configures openPanelOnActionClick when sidePanel is present, and falls back to openOptionsPage when absent or rejected", async () => {
    const behaviors: unknown[] = [];
    const fake1 = fakeChrome();
    (fake1.c as Record<string, unknown>).sidePanel = {
      setPanelBehavior: (b: unknown) => {
        behaviors.push(b);
        return Promise.resolve();
      }
    };
    const w1 = installWorker({ chrome: fake1.c as unknown as WorkerChrome, openSocket: fakeSocketFactory().openSocket, now: () => 0, random: () => 0.5 });
    await w1.booted;
    expect(behaviors).toEqual([{ openPanelOnActionClick: true }]);
    w1.link.stop();

    // Rejecting sidePanel falls back to opening Options on toolbar click.
    let openedOptions = 0;
    const clickListeners: (() => void)[] = [];
    const fake2 = fakeChrome();
    (fake2.c.runtime as Record<string, unknown>).openOptionsPage = () => {
      openedOptions++;
    };
    (fake2.c as Record<string, unknown>).action = {
      onClicked: { addListener: (fn: () => void) => clickListeners.push(fn) }
    };
    (fake2.c as Record<string, unknown>).sidePanel = {
      setPanelBehavior: () => Promise.reject(new Error("unsupported"))
    };
    const w2 = installWorker({ chrome: fake2.c as unknown as WorkerChrome, openSocket: fakeSocketFactory().openSocket, now: () => 0, random: () => 0.5 });
    await w2.booted;
    await flush();
    expect(clickListeners).toHaveLength(1);
    clickListeners[0]();
    expect(openedOptions).toBe(1);
    w2.link.stop();
  });
});
