// SPDX-License-Identifier: GPL-2.0-or-later
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { GlobalSettingsStore, connectionSaver, type GlobalSettingsPort } from "../src/settings/global-store.js";
import { updateCheckSetting, type FadesterGlobalSettings } from "../src/types/settings.js";
import {
  UPDATE_API_URL,
  UPDATE_INTERVAL_SECONDS,
  UPDATE_REPLY_LIMIT_BYTES,
  UPDATE_RETRY_SECONDS,
  UpdateChecker,
  UpdateNoStatusError,
  fetchLatestRelease,
  isNewerRelease,
  parseReleaseVersion,
  releaseTagVersion,
  updateCheckDue,
  type UpdateFetch
} from "../src/update/update-check.js";

function streamOf(text: string): ReadableStream<Uint8Array> {
  const bytes = new TextEncoder().encode(text);
  return new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(bytes);
      controller.close();
    }
  });
}

function fakeResponse(opts: { status: number; body: ReadableStream<Uint8Array> | null; headers?: Record<string, string> }): Response {
  const headerMap = new Map<string, string>();
  for (const [k, v] of Object.entries(opts.headers ?? {})) {
    headerMap.set(k.toLowerCase(), v);
  }
  return {
    status: opts.status,
    body: opts.body,
    headers: {
      get: (name: string) => headerMap.get(name.toLowerCase()) ?? null
    }
  } as unknown as Response;
}

function makeFakePort(initial?: FadesterGlobalSettings, opts?: { delayRead?: Promise<FadesterGlobalSettings | undefined>; holdWrite?: () => Promise<void> }) {
  const writes: FadesterGlobalSettings[] = [];
  const port: GlobalSettingsPort = {
    getGlobalSettings: () => (opts?.delayRead ? opts.delayRead : Promise.resolve(initial ? { ...initial } : {})),
    setGlobalSettings: async (settings: FadesterGlobalSettings) => {
      if (opts?.holdWrite) await opts.holdWrite();
      writes.push({ ...settings });
    }
  };
  return { port, writes };
}

describe("parseReleaseVersion and isNewerRelease", () => {
  it("parses valid x.y.z and vx.y.z versions and compares part by part", () => {
    expect(parseReleaseVersion("1.9.0")).toEqual([1, 9, 0]);
    expect(parseReleaseVersion("v1.10.0")).toEqual([1, 10, 0]);
    expect(parseReleaseVersion("0.0.0")).toEqual([0, 0, 0]);
    expect(parseReleaseVersion("65535.0.65535")).toEqual([65535, 0, 65535]);

    expect(isNewerRelease("1.10.0", "1.9.0")).toBe(true);
    expect(isNewerRelease("1.9.0", "1.10.0")).toBe(false);
    expect(isNewerRelease("1.9.0", "v1.9.0")).toBe(false);
    expect(isNewerRelease("v1.9.0", "1.9.0")).toBe(false);
    expect(isNewerRelease("2.0.0", "1.99.99")).toBe(true);
    expect(isNewerRelease("1.99.99", "2.0.0")).toBe(false);
  });

  it("returns null for invalid versions", () => {
    for (const bad of ["1.9", "1.9.0.1", "1.9.0-rc1", "v", "", "01.2.3", "1.65536.0", " 1.9.0", "1.9.0 ", 42, undefined]) {
      expect(parseReleaseVersion(bad)).toBeNull();
    }
    expect(isNewerRelease("1.9.0-rc1", "1.8.5")).toBe(false);
    expect(isNewerRelease("1.9.0", "")).toBe(false);
  });
});

describe("releaseTagVersion", () => {
  it("extracts x.y.z from tag_name and returns null otherwise", () => {
    expect(releaseTagVersion({ tag_name: "v1.9.0" })).toBe("1.9.0");
    expect(releaseTagVersion({ tag_name: "1.9.0-rc1" })).toBeNull();
    expect(releaseTagVersion({})).toBeNull();
    expect(releaseTagVersion(null)).toBeNull();
    expect(releaseTagVersion([])).toBeNull();
  });
});

describe("updateCheckDue", () => {
  it("checks the 24h interval, clock set back, and non-numeric lastCheck", () => {
    expect(updateCheckDue(100000, 100000 - 86399)).toBe(false);
    expect(updateCheckDue(100000, 100000 - 86400)).toBe(true);
    expect(updateCheckDue(100000, 200000)).toBe(true);
    expect(updateCheckDue(100000, undefined)).toBe(true);
    expect(updateCheckDue(100000, "x")).toBe(true);
  });
});

describe("updateCheckSetting", () => {
  it("defaults to on unless explicitly false", () => {
    expect(updateCheckSetting(undefined)).toBe(true);
    expect(updateCheckSetting({})).toBe(true);
    expect(updateCheckSetting({ updateCheck: true })).toBe(true);
    expect(updateCheckSetting({ updateCheck: false })).toBe(false);
  });
});

describe("fetchLatestRelease", () => {
  it("sends GET with manual redirects, User-Agent, Accept, and no Cookie, and parses 200", async () => {
    const calls: Array<{ url: string; init: RequestInit }> = [];
    const fetcher: UpdateFetch = async (url, init) => {
      calls.push({ url, init });
      return fakeResponse({ status: 200, body: streamOf('{"tag_name":"v1.9.0"}') });
    };
    const version = await fetchLatestRelease(fetcher, "1.8.5", new AbortController().signal);
    expect(version).toBe("1.9.0");
    expect(calls).toHaveLength(1);
    expect(calls[0].url).toBe(UPDATE_API_URL);
    expect(calls[0].init.method).toBe("GET");
    expect(calls[0].init.redirect).toBe("manual");
    const headers = calls[0].init.headers as Record<string, string>;
    expect(headers["User-Agent"]).toBe("streamdeck-fadester/1.8.5");
    expect(headers["Accept"]).toBe("application/vnd.github+json");
    expect(Object.keys(headers).map((k) => k.toLowerCase())).not.toContain("cookie");
  });

  it("refuses 302, 403, and 429 even with a valid body, as plain Error (not UpdateNoStatusError)", async () => {
    for (const status of [302, 403, 429]) {
      const fetcher: UpdateFetch = async () =>
        fakeResponse({ status, body: streamOf('{"tag_name":"v9.9.9"}') });
      let caught: unknown;
      try {
        await fetchLatestRelease(fetcher, "1.8.5", new AbortController().signal);
      } catch (err) {
        caught = err;
      }
      expect(caught).toBeInstanceOf(Error);
      expect(caught).not.toBeInstanceOf(UpdateNoStatusError);
    }
  });

  it("cancels unread error responses", async () => {
    let cancelled = false;
    const body = new ReadableStream<Uint8Array>({ cancel() { cancelled = true; } });
    const fetcher: UpdateFetch = async () => fakeResponse({ status: 429, body });
    await expect(fetchLatestRelease(fetcher, "1.9.0", new AbortController().signal)).rejects.toThrow("HTTP 429");
    expect(cancelled).toBe(true);
  });

  it("rejects malformed JSON, oversized bodies, oversized Content-Length without reading body, null body, and pre-aborted signals", async () => {
    const badJson: UpdateFetch = async () => fakeResponse({ status: 200, body: streamOf('{"tag_name":') });
    await expect(fetchLatestRelease(badJson, "1.8.5", new AbortController().signal)).rejects.toThrow();

    const tooBig: UpdateFetch = async () =>
      fakeResponse({ status: 200, body: streamOf("x".repeat(UPDATE_REPLY_LIMIT_BYTES + 1)) });
    await expect(fetchLatestRelease(tooBig, "1.8.5", new AbortController().signal)).rejects.toThrow(/reply too large/);

    let cancelled = false;
    let readAttempted = false;
    const hugeHeader: UpdateFetch = async () =>
      fakeResponse({
        status: 200,
        headers: { "content-length": "300000" },
        body: {
          async cancel() { cancelled = true; },
          getReader() {
            readAttempted = true;
            throw new Error("body should not be read");
          }
        } as unknown as ReadableStream<Uint8Array>
      });
    await expect(fetchLatestRelease(hugeHeader, "1.8.5", new AbortController().signal)).rejects.toThrow(/reply too large/);
    expect(readAttempted).toBe(false);
    expect(cancelled).toBe(true);

    for (const cl of ["abc", "-5"]) {
      const oddHeader: UpdateFetch = async () =>
        fakeResponse({ status: 200, headers: { "content-length": cl }, body: streamOf('{"tag_name":"v1.9.0"}') });
      await expect(fetchLatestRelease(oddHeader, "1.8.5", new AbortController().signal)).resolves.toBe("1.9.0");
    }

    const nullBody: UpdateFetch = async () => fakeResponse({ status: 200, body: null });
    await expect(fetchLatestRelease(nullBody, "1.8.5", new AbortController().signal)).rejects.toThrow(/no body/);

    const ac = new AbortController();
    ac.abort();
    let fetchCalled = false;
    const shouldNotRun: UpdateFetch = async () => {
      fetchCalled = true;
      return fakeResponse({ status: 200, body: streamOf('{"tag_name":"v1.9.0"}') });
    };
    await expect(fetchLatestRelease(shouldNotRun, "1.8.5", ac.signal)).rejects.toThrow();
    expect(fetchCalled).toBe(false);
  });

  it("wraps fetch rejections without an HTTP status as UpdateNoStatusError", async () => {
    const netErr: UpdateFetch = async () => {
      throw new TypeError("fetch failed");
    };
    await expect(fetchLatestRelease(netErr, "1.8.5", new AbortController().signal)).rejects.toBeInstanceOf(UpdateNoStatusError);
  });
});

describe("UpdateChecker", () => {
  async function createRig(opts: {
    initial?: FadesterGlobalSettings;
    ownVersion?: string;
    now?: () => number;
    fetchLatest?: (signal: AbortSignal) => Promise<string>;
    delayRead?: Promise<FadesterGlobalSettings | undefined>;
    holdWrite?: () => Promise<void>;
  } = {}) {
    const { port, writes } = makeFakePort(opts.initial, { delayRead: opts.delayRead, holdWrite: opts.holdWrite });
    const store = new GlobalSettingsStore(port, 10);
    await store.start();
    let fetchCalls = 0;
    let changedCalls = 0;
    const logs: string[] = [];
    const checker = new UpdateChecker({
      store,
      ownVersion: () => opts.ownVersion ?? "1.8.5",
      fetchLatest: async (signal) => {
        fetchCalls += 1;
        if (opts.fetchLatest) return opts.fetchLatest(signal);
        return "1.9.0";
      },
      nowSeconds: opts.now ?? (() => 1_000_000),
      changed: () => {
        changedCalls += 1;
      },
      log: (m) => logs.push(m)
    });
    return { store, writes, checker, logs, getFetchCalls: () => fetchCalls, getChangedCalls: () => changedCalls };
  }

  it("skips checks when disabled or checked recently, and runs when clock was set back", async () => {
    const off = await createRig({ initial: { updateCheck: false } });
    off.checker.maybeCheck();
    await off.checker.idle();
    expect(off.getFetchCalls()).toBe(0);

    const recent = await createRig({ initial: { updateLastCheck: 1_000_000 - 3600 } });
    recent.checker.maybeCheck();
    await recent.checker.idle();
    expect(recent.getFetchCalls()).toBe(0);

    const clockBack = await createRig({ initial: { updateLastCheck: 2_000_000 } });
    clockBack.checker.maybeCheck();
    await clockBack.checker.idle();
    expect(clockBack.getFetchCalls()).toBe(1);
  });

  it("stores a newer version, hides same/older versions, and survives restarts", async () => {
    const newer = await createRig({ fetchLatest: async () => "1.9.0" });
    newer.checker.maybeCheck();
    await newer.checker.idle();
    expect(newer.checker.pageState()).toEqual({ enabled: true, latest: "1.9.0" });
    expect(newer.getChangedCalls()).toBe(1);
    expect(newer.writes.at(-1)).toMatchObject({ updateLatestSeen: "1.9.0", updateLastCheck: 1_000_000 });

    const same = await createRig({ fetchLatest: async () => "1.8.5" });
    same.checker.maybeCheck();
    await same.checker.idle();
    expect(same.checker.pageState().latest).toBe("");

    const older = await createRig({ fetchLatest: async () => "1.8.0" });
    older.checker.maybeCheck();
    await older.checker.idle();
    expect(older.checker.pageState().latest).toBe("");

    const afterRestart = await createRig({
      initial: { updateLatestSeen: "1.9.0", updateLastCheck: 1_000_000 - 100 }
    });
    expect(afterRestart.checker.pageState()).toEqual({ enabled: true, latest: "1.9.0" });
    afterRestart.checker.maybeCheck();
    await afterRestart.checker.idle();
    expect(afterRestart.getFetchCalls()).toBe(0);

    const updatedOwn = await createRig({
      initial: { updateLatestSeen: "1.9.0", updateLastCheck: 1_000_000 - 100 },
      ownVersion: "1.9.0"
    });
    expect(updatedOwn.checker.pageState().latest).toBe("");
  });

  it("keeps 24h backoff on HTTP errors and retries after 1h on UpdateNoStatusError", async () => {
    const httpErr = await createRig({
      fetchLatest: async () => {
        throw new Error("HTTP 403");
      }
    });
    httpErr.checker.maybeCheck();
    await httpErr.checker.idle();
    expect(httpErr.checker.pageState().latest).toBe("");
    expect(httpErr.logs).toHaveLength(1);
    expect(httpErr.logs[0].startsWith("update check failed:")).toBe(true);
    expect(httpErr.writes.at(-1)).toMatchObject({ updateLastCheck: 1_000_000 });

    const noStatus = await createRig({
      fetchLatest: async () => {
        throw new UpdateNoStatusError("fetch failed");
      }
    });
    noStatus.checker.maybeCheck();
    await noStatus.checker.idle();
    const expectedStamp = 1_000_000 - UPDATE_INTERVAL_SECONDS + UPDATE_RETRY_SECONDS;
    expect(expectedStamp).toBe(917_200);
    expect(noStatus.writes.at(-1)).toMatchObject({ updateLastCheck: 917_200 });

    const beforeHour = await createRig({
      initial: noStatus.writes.at(-1),
      now: () => 1_003_599
    });
    beforeHour.checker.maybeCheck();
    await beforeHour.checker.idle();
    expect(beforeHour.getFetchCalls()).toBe(0);

    const atHour = await createRig({
      initial: noStatus.writes.at(-1),
      now: () => 1_003_600
    });
    atHour.checker.maybeCheck();
    await atHour.checker.idle();
    expect(atHour.getFetchCalls()).toBe(1);
  });

  it("never starts a check before stored settings are known, and respects late-read opt-out", async () => {
    let resolveRead!: (value: FadesterGlobalSettings) => void;
    const delayed = new Promise<FadesterGlobalSettings>((resolve) => {
      resolveRead = resolve;
    });
    const rig = await createRig({ delayRead: delayed });
    expect(rig.store.isKnown()).toBe(false);
    rig.checker.maybeCheck();
    await rig.checker.idle();
    expect(rig.getFetchCalls()).toBe(0);

    resolveRead({ updateCheck: false });
    await new Promise((r) => setTimeout(r, 15));
    expect(rig.store.isKnown()).toBe(true);
    rig.checker.maybeCheck();
    await rig.checker.idle();
    expect(rig.getFetchCalls()).toBe(0);
  });

  it("aborts in-flight checks on switch off, prevents fetch when switched off during queued write, and allows later checks after off-then-on", async () => {
    // 1. Switch off while fake request hangs
    let capturedSignal!: AbortSignal;
    let releaseHang!: () => void;
    const hang = await createRig({
      fetchLatest: (signal) => {
        capturedSignal = signal;
        return new Promise<string>((resolve) => {
          releaseHang = () => resolve("1.9.0");
        });
      }
    });
    hang.checker.maybeCheck();
    await new Promise((r) => setTimeout(r, 10));
    expect(capturedSignal.aborted).toBe(false);
    await expect(hang.checker.handleMessage({ event: "setUpdateCheck", enabled: false })).resolves.toBe(true);
    expect(capturedSignal.aborted).toBe(true);
    expect(hang.checker.pageState().enabled).toBe(false);
    expect(hang.getChangedCalls()).toBeGreaterThanOrEqual(1);
    releaseHang();
    await hang.checker.idle();

    // 2. Switch off while the first store.patch write is still waiting
    let releaseFirstWrite!: () => void;
    const firstWriteGate = new Promise<void>((resolve) => {
      releaseFirstWrite = resolve;
    });
    let firstWriteHeld = true;
    const heldWrite = await createRig({
      holdWrite: () => {
        if (!firstWriteHeld) return Promise.resolve();
        firstWriteHeld = false;
        return firstWriteGate;
      }
    });
    heldWrite.checker.maybeCheck();
    const offPromise = heldWrite.checker.handleMessage({ event: "setUpdateCheck", enabled: false });
    releaseFirstWrite();
    await offPromise;
    await heldWrite.checker.idle();
    expect(heldWrite.getFetchCalls()).toBe(0);

    // 3. Off then on at once while a fake request hangs
    let nowVal = 1_000_000;
    let firstSig!: AbortSignal;
    let settleFirst!: () => void;
    let callNum = 0;
    const offThenOn = await createRig({
      now: () => nowVal,
      fetchLatest: (signal) => {
        callNum += 1;
        if (callNum === 1) {
          firstSig = signal;
          return new Promise<string>((_resolve, reject) => {
            settleFirst = () => reject(new Error("aborted"));
          });
        }
        return Promise.resolve("1.9.1");
      }
    });
    offThenOn.checker.maybeCheck();
    await new Promise((r) => setTimeout(r, 10));
    const pOff = offThenOn.checker.handleMessage({ event: "setUpdateCheck", enabled: false });
    const pOn = offThenOn.checker.handleMessage({ event: "setUpdateCheck", enabled: true });
    await Promise.all([pOff, pOn]);
    expect(firstSig.aborted).toBe(true);
    settleFirst();
    await offThenOn.checker.idle();
    nowVal = 1_000_000 + UPDATE_INTERVAL_SECONDS;
    offThenOn.checker.maybeCheck();
    await offThenOn.checker.idle();
    expect(offThenOn.getFetchCalls()).toBe(2);
    expect(offThenOn.checker.pageState().latest).toBe("1.9.1");

    // 4. Two maybeCheck() calls in a row with the port's write held open -> single fetchLatest call
    let releaseDoubleWrite!: () => void;
    const doubleWriteGate = new Promise<void>((resolve) => {
      releaseDoubleWrite = resolve;
    });
    let doubleHold = true;
    const dedupe = await createRig({
      holdWrite: () => {
        if (!doubleHold) return Promise.resolve();
        doubleHold = false;
        return doubleWriteGate;
      }
    });
    dedupe.checker.maybeCheck();
    dedupe.checker.maybeCheck();
    releaseDoubleWrite();
    await dedupe.checker.idle();
    expect(dedupe.getFetchCalls()).toBe(1);
  });

  it("keeps update keys intact when connectionSaver writes host/port", async () => {
    const rig = await createRig({
      initial: { updateCheck: false, updateLatestSeen: "1.9.0" }
    });
    const save = connectionSaver(rig.store, []);
    await save({ host: "127.0.0.1", port: 4455 });
    expect(rig.writes.at(-1)).toMatchObject({
      host: "127.0.0.1",
      port: 4455,
      updateCheck: false,
      updateLatestSeen: "1.9.0"
    });
  });
});

describe("plugin.ts update check wiring", () => {
  it("calls updates.maybeCheck() 4 times, handles messages, and adds no process signal listeners", () => {
    const src = readFileSync(resolve(process.cwd(), "src/plugin.ts"), "utf8");
    const maybeMatches = src.match(/updates\.maybeCheck\(\)/g) ?? [];
    expect(maybeMatches).toHaveLength(4);
    expect(src).toContain("await updates.handleMessage(payload)");
    expect(src).not.toContain("process.on(");
    expect(src).not.toContain("process.once(");
  });
});
