// SPDX-License-Identifier: GPL-2.0-or-later
// VJster extension: the adapter's two checks at the page boundary
// (docs/vjster/PLAN.md 3.7), kept apart from content-main.ts so they are
// tested in Node: run once per page, and listen only to this window.

import type { Report } from "./adapter-core.js";
import { FROM_PAGE, readBridgeMessage, selfOrigin, type PageToBridge } from "./messages.js";
import type { Intent } from "../../src/vjster/shared/protocol.js";

export const MARK = "__vjsterAdapter";

/** An adapter's hold on its page: false once a newer adapter took the page over. */
export interface PageClaim {
  readonly current: boolean;
  readonly signal: AbortSignal;
}

function isAdapterMark(value: unknown): value is { retire(): void } {
  return typeof value === "object" && value !== null && typeof (value as { retire?: unknown }).retire === "function";
}

/** The part of the window the adapter's wiring uses. */
export interface PageWindow {
  readonly location: { readonly origin: string };
  addEventListener(type: "message", fn: (event: { source: unknown; data: unknown }) => void, options?: { signal?: AbortSignal }): void;
  postMessage(message: PageToBridge, targetOrigin: string): void;
}

/**
 * The newest adapter on a page speaks for it: it silences the one before it (an update, or the script injected twice).
 * A mark from before this rule (true) is simply replaced.
 */
export function claimPage(win: object): PageClaim {
  const w = win as Record<string, unknown>;
  const previous = w[MARK];
  if (isAdapterMark(previous)) previous.retire();
  const controller = new AbortController();
  w[MARK] = { retire: () => controller.abort() };
  return {
    signal: controller.signal,
    get current() {
      return !controller.signal.aborted;
    }
  };
}

/** Deliver the bridge's intents and refresh requests; anything not from this window itself is ignored. */
export function listenToBridge(
  win: PageWindow,
  target: { handle(intent: Intent): void; refresh(): void; dispose?(): void },
  claim?: PageClaim
): void {
  // Stop the outgoing adapter's loop and quality timers and restore the player's native loop flag.
  claim?.signal.addEventListener("abort", () => target.dispose?.(), { once: true });
  win.addEventListener("message", (event) => {
    if (event.source !== win) return;
    if (claim && !claim.current) return;
    const message = readBridgeMessage(event.data);
    if (!message) return;
    if (message.kind === "refresh") target.refresh();
    else target.handle(message.intent);
  }, { signal: claim?.signal });
}

/** Post an adapter report to the bridge. */
export function postReport(win: PageWindow, report: Report, claim?: PageClaim): void {
  if (claim && !claim.current) return;
  const message: PageToBridge =
    report.kind === "state"
      ? { source: FROM_PAGE, kind: "state", state: report.state, inReplyTo: report.inReplyTo, played: report.played }
      : { source: FROM_PAGE, kind: "error", code: report.code, message: report.message, inReplyTo: report.inReplyTo };
  win.postMessage(message, selfOrigin(win.location.origin));
}
