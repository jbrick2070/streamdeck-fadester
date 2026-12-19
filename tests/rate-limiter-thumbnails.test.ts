// SPDX-License-Identifier: GPL-2.0-or-later
import { describe, it, expect, afterEach, vi } from "vitest";
import { CellRateLimiter } from "../src/gfx/cell-rate-limiter.js";
import { ThumbnailFetcher } from "../src/gfx/thumbnail-fetcher.js";
import { FadesterClient } from "../src/obs/fadester-client.js";
import { FakeObsServer } from "./helpers/fake-obs-server.js";

describe("Step 1.3 — Per-Cell 10 FPS Rate Limiter & 1–2 FPS Thumbnail Fetcher", () => {
  let server: FakeObsServer | null = null;
  let client: FadesterClient | null = null;

  afterEach(async () => {
    if (client) {
      client.stop();
      client = null;
    }
    if (server) {
      await server.stop();
      server = null;
    }
  });

  it("caps cell updates to ~10 FPS and guarantees trailing-edge final value flush", async () => {
    const flushed: number[] = [];
    const limiter = new CellRateLimiter<number>((val) => {
      flushed.push(val);
    }, 100);

    // Burst 10 updates within 20 ms
    const start = Date.now();
    for (let i = 1; i <= 10; i++) {
      limiter.push(i / 10, start + i);
    }

    // Only the first should have flushed synchronously
    expect(flushed).toEqual([0.1]);

    // Wait for trailing edge (120 ms)
    await new Promise((r) => setTimeout(r, 140));
    expect(flushed).toEqual([0.1, 1.0]);
    limiter.dispose();
  });

  // B-06: the controls redraw on every OBS state event; most of those change nothing a key shows.
  it("does not send again the picture it sent last, and sends it again after a change, a failed draw or dispose", async () => {
    const sent: string[] = [];
    let fail = false;
    let t = 1000;
    const limiter = new CellRateLimiter<string>(async (svg) => {
      if (fail) throw new Error("draw failed");
      sent.push(svg);
    }, 20, () => t);
    limiter.push("A");
    for (let i = 0; i < 50; i++) { t += 5; limiter.push("A"); }
    expect(sent).toEqual(["A"]);
    // Identical pushes use up no interval: the next real change goes out at once.
    limiter.push("B");
    expect(sent).toEqual(["A", "B"]);
    // Changed and changed back within one interval: the key already shows B, nothing is sent.
    t += 1; limiter.push("C"); limiter.push("B");
    await new Promise((r) => setTimeout(r, 60));
    expect(sent).toEqual(["A", "B"]);
    // The newest of a burst still lands, once.
    t += 100; limiter.push("D"); limiter.push("E"); limiter.push("E"); limiter.push("F");
    await new Promise((r) => setTimeout(r, 60));
    expect(sent).toEqual(["A", "B", "D", "F"]);
    // A draw that failed is not on the key: the same picture is sent again.
    t += 100; fail = true; limiter.push("G");
    await new Promise((r) => setTimeout(r, 5));
    fail = false; t += 100; limiter.push("G");
    expect(sent).toEqual(["A", "B", "D", "F", "G"]);
    // After dispose (the control left the page) nothing is remembered.
    limiter.dispose();
    t += 100; limiter.push("G");
    expect(sent).toEqual(["A", "B", "D", "F", "G", "G"]);
    limiter.dispose();
    // Feedback objects are compared by content.
    const feedback: Array<Record<string, unknown>> = [];
    const objects = new CellRateLimiter<Record<string, unknown>>((value) => { feedback.push(value); }, 20, () => t);
    objects.push({ status: "live", preview: "Cam" });
    t += 100; objects.push({ status: "live", preview: "Cam" });
    t += 100; objects.push({ status: "live", preview: "Wide" });
    expect(feedback).toEqual([{ status: "live", preview: "Cam" }, { status: "live", preview: "Wide" }]);
    objects.dispose();
  });

  // B-02: an interval measured on the wall clock is negative after the clock is set back, and the next draw waited
  // for the size of the step.
  it("paces on a forward-only clock: setting the wall clock back does not hold draws back", () => {
    vi.useFakeTimers({ toFake: ["performance", "setTimeout", "clearTimeout"] });
    const wall = vi.spyOn(Date, "now").mockReturnValue(10_000_000);
    try {
      const flushed: number[] = [];
      // As the controls build theirs: with their default clock, Date.now.
      const limiter = new CellRateLimiter<number>((value) => { flushed.push(value); }, 20, Date.now);
      const plain = new CellRateLimiter<number>((value) => { flushed.push(value * 10); }, 20);
      limiter.push(1); plain.push(1);
      wall.mockReturnValue(6_400_000); // one hour back
      limiter.push(2); plain.push(2);
      vi.advanceTimersByTime(19);
      expect(flushed).toEqual([1, 10]);
      vi.advanceTimersByTime(1);
      expect(flushed).toEqual([1, 10, 2, 20]);
      // Measure from the actual trailing draw. A busy runner can deliver two real timers back to back.
      vi.advanceTimersByTime(20);
      wall.mockReturnValue(2_800_000);
      limiter.push(3); plain.push(3);
      expect(flushed).toEqual([1, 10, 2, 20, 3, 30]);
      limiter.dispose(); plain.dispose();
      // A caller that hands in its own readings is never held longer than one interval either.
      const own = new CellRateLimiter<number>((value) => { flushed.push(value * 100); }, 20);
      own.push(1, 5_000_000); own.push(2, 1_000);
      vi.advanceTimersByTime(20);
      expect(flushed.slice(-2)).toEqual([100, 200]);
      own.dispose();
    } finally {
      wall.mockRestore();
      vi.useRealTimers();
    }
  });

  it("survives a draw that throws or rejects, at once and from the trailing timer", async () => {
    const unhandled: unknown[] = [];
    const onUnhandled = (reason: unknown): void => { unhandled.push(reason); };
    process.on("unhandledRejection", onUnhandled);
    try {
      let calls = 0;
      const rejecting = new CellRateLimiter<number>(async () => { calls++; throw new Error("draw failed"); }, 20);
      const throwing = new CellRateLimiter<number>(() => { calls++; throw new Error("draw failed"); }, 20);
      const start = Date.now();
      expect(() => { rejecting.push(1, start); rejecting.push(2, start + 1); }).not.toThrow();
      expect(() => { throwing.push(1, start); throwing.push(2, start + 1); }).not.toThrow();
      await new Promise((r) => setTimeout(r, 80));
      expect(calls).toBe(4);
      expect(unhandled).toEqual([]);
      rejecting.dispose();
      throwing.dispose();
    } finally {
      process.off("unhandledRejection", onUnhandled);
    }
  });

  it("fetches 96x54 thumbnails at 1-2 FPS with single-flight deduplication and stops on disappear", async () => {
    server = new FakeObsServer({ screenshotDelayMs: 60 });
    const port = await server.start();

    client = new FadesterClient({ host: "127.0.0.1", port, password: "" });
    await new Promise<void>((resolve) => {
      client!.once("statusChanged", () => resolve());
      client!.start();
    });

    const updates: Array<{ thumbnailA?: string; thumbnailB?: string }> = [];
    const fetcher = new ThumbnailFetcher(
      client,
      (pair) => updates.push(pair),
      500
    );

    const crossfadeSlot = server.slots.find((s) => s.id === "fader_1")!;
    fetcher.syncSlotState(true, true, true, crossfadeSlot);

    // Attempt overlapping manual fetchOnce calls while the first is in flight
    void fetcher.fetchOnce();
    void fetcher.fetchOnce();

    await new Promise((r) => setTimeout(r, 150));
    expect(updates.length).toBe(1);
    expect(updates[0].thumbnailA).toContain("data:image/jpeg;base64,FAKE_THUMB_");
    expect(updates[0].thumbnailB).toContain("data:image/jpeg;base64,FAKE_THUMB_");
    // Single-flight guard means at most 2 concurrent GetSourceScreenshot calls (Source A + Source B)
    expect(server.maxConcurrentScreenshots).toBeLessThanOrEqual(2);

    // Stop when action disappears
    fetcher.stop();
    const countAfterStop = server.screenshotCallCount;
    await new Promise((r) => setTimeout(r, 600));
    expect(server.screenshotCallCount).toBe(countAfterStop);
  });
});
