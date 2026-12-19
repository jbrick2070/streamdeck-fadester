// SPDX-License-Identifier: GPL-2.0-or-later
// VJster extension: the messages between the page adapter (main world), the
// bridge (isolated world) and the service worker (docs/vjster/PLAN.md 3.7).
//
// The adapter shares its JavaScript world with the page, so a page can always
// forge what the adapter would say. Nothing here is a secret; instead every
// hop validates what it receives, the bridge fills in the host name itself,
// and the worker accepts an answer only from the tab it sent that intent to.
// The worst a page can do is misreport its own video, or claim to play so
// that it becomes the target.

import { ERROR_CODES, parse, serialize, type ErrorCode, type Intent } from "../../src/vjster/shared/protocol.js";
import { NO_VIDEO, cleanMessage, cleanPageState, type PageState } from "./page-state.js";

// Raised once with the adapter handover (page-wiring.ts claimPage): adapters from before it cannot be retired, and
// these tags keep them out of the conversation. Never use `vjster-page` or `vjster-bridge` again.
export const FROM_PAGE = "vjster-page-2";
export const FROM_BRIDGE = "vjster-bridge-2";

/** Adapter to bridge, by window.postMessage. `played`: the page's video has played since the page loaded. */
export type PageToBridge =
  | {
      readonly source: typeof FROM_PAGE;
      readonly kind: "state";
      readonly state: PageState;
      readonly inReplyTo: string | null;
      readonly played: boolean;
    }
  | {
      readonly source: typeof FROM_PAGE;
      readonly kind: "error";
      readonly code: "no-video" | "unsupported";
      readonly message: string;
      readonly inReplyTo: string | null;
    };

/** Bridge to adapter, by window.postMessage: an intent, or a request to report now. */
export type BridgeToPage =
  | { readonly source: typeof FROM_BRIDGE; readonly kind: "intent"; readonly intent: Intent }
  | { readonly source: typeof FROM_BRIDGE; readonly kind: "refresh" };

/** Bridge to service worker, by chrome.runtime.sendMessage. */
export type BridgeToWorker =
  | { readonly kind: "page-state"; readonly state: PageState; readonly host: string | null; readonly inReplyTo: string | null; readonly played: boolean }
  | { readonly kind: "page-error"; readonly code: "no-video" | "unsupported"; readonly message: string; readonly inReplyTo: string | null };

/** Service worker to bridge, by chrome.tabs.sendMessage: an intent, or a request to report now. */
export type WorkerToBridge = { readonly kind: "intent"; readonly intent: Intent } | { readonly kind: "refresh" };

const ID = /^[A-Za-z0-9_-]{1,64}$/;
const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const replyId = (v: unknown): string | null => (typeof v === "string" && ID.test(v) ? v : null);
const errorCode = (v: unknown): "no-video" | "unsupported" | null => (v === "no-video" || v === "unsupported" ? v : null);
function cleanHost(data: Record<string, unknown>): string | null {
  const host = typeof data.host === "string" && /^[A-Za-z0-9.-]{1,253}$/.test(data.host) ? data.host : null;
  return host;
}

/**
 * The target origin for posting to this same window. A file page's origin is
 * "null" (or "file://"), which postMessage refuses; "*" is safe there, since
 * the message goes to this window only.
 */
export function selfOrigin(origin: string): string {
  return /^https?:\/\/[^/]+$/.test(origin) ? origin : "*";
}

/** An intent re-validated by the same parser the link uses; null when it does not pass. */
export function readIntent(raw: unknown): Intent | null {
  if (!isRecord(raw)) return null;
  let text: string;
  try {
    text = JSON.stringify(raw);
  } catch {
    return null;
  }
  const result = parse(text, "intents");
  if (!result.ok) return null;
  return result.message.type === "ping" || result.message.type === "pong" ? null : (result.message as Intent);
}

/** A page message the bridge accepts, rebuilt from known fields; null for anything else. */
export function readPageMessage(data: unknown): PageToBridge | null {
  if (!isRecord(data) || data.source !== FROM_PAGE) return null;
  if (data.kind === "state" && isRecord(data.state)) {
    return { source: FROM_PAGE, kind: "state", state: cleanPageState(data.state), inReplyTo: replyId(data.inReplyTo), played: data.played === true };
  }
  const code = errorCode(data.code);
  if (data.kind === "error" && code) {
    return { source: FROM_PAGE, kind: "error", code, message: cleanMessage(data.message), inReplyTo: replyId(data.inReplyTo) };
  }
  return null;
}

/** A bridge message the adapter accepts; null for anything else. */
export function readBridgeMessage(data: unknown): BridgeToPage | null {
  if (!isRecord(data) || data.source !== FROM_BRIDGE) return null;
  if (data.kind === "refresh") return { source: FROM_BRIDGE, kind: "refresh" };
  if (data.kind !== "intent") return null;
  const intent = readIntent(data.intent);
  return intent ? { source: FROM_BRIDGE, kind: "intent", intent } : null;
}

/** A bridge message the service worker accepts; null for anything else. */
export function readBridgeToWorker(data: unknown): BridgeToWorker | null {
  if (!isRecord(data)) return null;
  if (data.kind === "page-state" && isRecord(data.state)) {
    return { kind: "page-state", state: cleanPageState(data.state), host: cleanHost(data), inReplyTo: replyId(data.inReplyTo), played: data.played === true };
  }
  const code = errorCode(data.code);
  if (data.kind === "page-error" && code) {
    return { kind: "page-error", code, message: cleanMessage(data.message), inReplyTo: replyId(data.inReplyTo) };
  }
  return null;
}

/** A worker message the bridge accepts; null for anything else. */
export function readWorkerToBridge(data: unknown): WorkerToBridge | null {
  if (!isRecord(data)) return null;
  if (data.kind === "refresh") return { kind: "refresh" };
  if (data.kind !== "intent") return null;
  const intent = readIntent(data.intent);
  return intent ? { kind: "intent", intent } : null;
}

/** The options page asks the service worker how the link to VJster is, by chrome.runtime.sendMessage. */
export const LINK_STATUS_REQUEST = { kind: "link-status" } as const;

/**
 * The worker's answer: the link's state and the port it uses. `standby`: another copy of the extension holds the
 * link and this one waits. `everLinked`: this extension has been linked at least once since it was installed.
 * `reloadTabs`: tabs open before the install or update have no VJster scripts until they are reloaded.
 */
export type LinkStatus = {
  readonly state: "up" | "connecting" | "down";
  readonly port: number;
  readonly standby?: boolean;
  readonly everLinked?: boolean;
  readonly reloadTabs?: boolean;
  /** The tab VJster controls now (null: no tab with a video yet). Absent from an older worker's answer. */
  readonly target?: number | null;
  /** The controlled tab was pinned from the deck (the Pin key), so it stays whichever tab is in front. */
  readonly pinned?: boolean;
};

export function isLinkStatusRequest(data: unknown): boolean {
  return isRecord(data) && data.kind === LINK_STATUS_REQUEST.kind;
}

/** A worker answer the options page accepts; null for anything else (no answer, an older worker). */
export function readLinkStatus(data: unknown): LinkStatus | null {
  if (!isRecord(data) || (data.state !== "up" && data.state !== "connecting" && data.state !== "down")) return null;
  const port = data.port;
  if (typeof port !== "number" || !Number.isInteger(port) || port < 1 || port > 65535) return null;
  return {
    state: data.state,
    port,
    ...(data.standby === true ? { standby: true } : {}),
    // An older worker says nothing about it: then the line is the plain "not connected" as before.
    ...(typeof data.everLinked === "boolean" ? { everLinked: data.everLinked } : {}),
    ...(data.reloadTabs === true ? { reloadTabs: true } : {}),
    ...(data.target === null || (typeof data.target === "number" && Number.isInteger(data.target) && data.target >= 0) ? { target: data.target } : {}),
    ...(data.pinned === true ? { pinned: true } : {})
  };
}

/** The popup's line about the tab: a message name, or null when the worker did not say (no answer, an older worker). */
export type TabLine = "tabThis" | "tabThisPinned" | "tabOther" | "tabOtherPinned" | "tabNone";

/** Which tab VJster controls, as seen from the tab the popup was opened over. */
export function tabLine(answer: LinkStatus | null, activeTabId: number | null): TabLine | null {
  if (!answer || answer.target === undefined) return null;
  if (answer.target === null) return "tabNone";
  const here = activeTabId !== null && answer.target === activeTabId;
  if (answer.pinned) return here ? "tabThisPinned" : "tabOtherPinned";
  return here ? "tabThis" : "tabOther";
}

/** The Side Panel's error line for an error code, as a message name (the reply's own message is English, for logs). */
export function panelErrorLine(code: ErrorCode): { readonly name: "panelErrorNoVideo" | "panelErrorUnsupported" | "panelErrorOther" } {
  if (code === "no-video") return { name: "panelErrorNoVideo" };
  if (code === "unsupported") return { name: "panelErrorUnsupported" };
  return { name: "panelErrorOther" };
}

/**
 * What the options page's link line shows: a message name and the line's class (its colour). "waiting" (never linked
 * yet: nothing is wrong, the deck has simply not asked) and "standby" are drawn in the page's own colour, not in red.
 */
export type LinkLine = {
  readonly name: "statusLinkUp" | "statusLinkDown" | "statusLinkChecking" | "statusFirstWait" | "statusStandby";
  readonly state: LinkStatus["state"] | "waiting" | "standby";
};

/**
 * The link line for one answer, or null to keep the line as it is. Up and down always show. While the link is
 * opening, an empty line (the page just opened) says it is connecting; a line that already says up or down keeps
 * that until the next check tells. No answer (an older worker) changes nothing.
 */
export function linkLine(answer: LinkStatus | null, lineEmpty: boolean): LinkLine | null {
  if (!answer) return null;
  if (answer.state === "up") return { name: "statusLinkUp", state: "up" };
  if (answer.standby) return { name: "statusStandby", state: "standby" };
  if (answer.state === "connecting") return lineEmpty ? { name: "statusLinkChecking", state: "connecting" } : null;
  return answer.everLinked === false ? { name: "statusFirstWait", state: "waiting" } : { name: "statusLinkDown", state: "down" };
}

/** Plain-object copy of an intent for postMessage (structured clone drops nothing, but keeps it explicit). */
export function plainIntent(intent: Intent): Intent {
  return JSON.parse(serialize(intent)) as Intent;
}

/** Side Panel messages to and from the service worker (standalone, works with the WebSocket link down). */
export const PANEL_STATUS_KIND = "panel-status" as const;
export const PANEL_INTENT_KIND = "panel-intent" as const;
export const PANEL_PUSH = { kind: "panel-push" } as const;

export type PanelStatusRequest = { readonly kind: typeof PANEL_STATUS_KIND; readonly activeTabId: number | null };
export type PanelIntentRequest = {
  readonly kind: typeof PANEL_INTENT_KIND;
  readonly intent: Intent;
  readonly activeTabId: number | null;
  readonly expectedTarget: number | null;
};

export type PanelStatus = {
  readonly link: LinkStatus;
  readonly target: number | null;
  readonly pinned: boolean;
  readonly activeEligible: boolean;
  readonly host: string | null;
  readonly state: PageState;
};

export type PanelIntentReply =
  | { readonly ok: true; readonly status: PanelStatus }
  | { readonly ok: false; readonly code: ErrorCode; readonly message: string; readonly status: PanelStatus };

const nullableTabId = (v: unknown): number | null => (typeof v === "number" && Number.isInteger(v) && v >= 0 ? v : null);

export function isPanelPush(data: unknown): boolean {
  return isRecord(data) && data.kind === PANEL_PUSH.kind;
}

export function readPanelStatusRequest(data: unknown): PanelStatusRequest | null {
  if (!isRecord(data) || data.kind !== PANEL_STATUS_KIND) return null;
  return { kind: PANEL_STATUS_KIND, activeTabId: nullableTabId(data.activeTabId) };
}

export function readPanelIntentRequest(data: unknown): PanelIntentRequest | null {
  if (!isRecord(data) || data.kind !== PANEL_INTENT_KIND) return null;
  const intent = readIntent(data.intent);
  if (!intent || intent.target !== "browser") return null;
  return {
    kind: PANEL_INTENT_KIND,
    intent,
    activeTabId: nullableTabId(data.activeTabId),
    expectedTarget: nullableTabId(data.expectedTarget)
  };
}

export function readPanelStatus(data: unknown): PanelStatus | null {
  if (!isRecord(data)) return null;
  const link = readLinkStatus(data.link);
  if (!link || !isRecord(data.state)) return null;
  const target = data.target === null ? null : nullableTabId(data.target);
  if (data.target !== null && target === null) return null;
  return {
    link,
    target,
    pinned: data.pinned === true,
    activeEligible: data.activeEligible === true,
    host: cleanHost(data),
    state: data.state.rate === null ? NO_VIDEO : cleanPageState(data.state)
  };
}

export function readPanelIntentReply(data: unknown): PanelIntentReply | null {
  if (!isRecord(data) || typeof data.ok !== "boolean") return null;
  const status = readPanelStatus(data.status);
  if (!status) return null;
  if (data.ok) return { ok: true, status };
  const code = (ERROR_CODES as readonly unknown[]).includes(data.code) ? (data.code as ErrorCode) : "internal";
  return { ok: false, code, message: cleanMessage(data.message), status };
}
