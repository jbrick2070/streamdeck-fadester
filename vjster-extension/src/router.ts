// SPDX-License-Identifier: GPL-2.0-or-later
// VJster extension: the service worker's logic, without chrome.* so it is
// tested in Node (docs/vjster/REQUIREMENTS.md R-TGT-1..4, R-INT-3..4, R-LNK-4;
// PLAN.md 3.2 and 3.7). worker-core.ts wires it to Chrome.
//
// It keeps a registry of tabs whose video has played, picks the current one
// with chooseTarget, forwards intents to it, and turns page states into state
// reports for the plugin.

import { PROTOCOL_VERSION, errorReply, type ErrorCode, type Intent, type Message, type StateReport } from "../../src/vjster/shared/protocol.js";
import { chooseTarget, type TabVideo } from "../../src/vjster/shared/target.js";
import { NO_VIDEO, cleanMessage, type PageState } from "./page-state.js";

interface TabRecord extends TabVideo {
  readonly state: PageState;
  readonly host: string | null;
}

export type TabTimes = Record<string, readonly [boolean, number | null, number | null]>;

export interface RouterDeps {
  /** Deliver an intent to a tab's bridge; resolves false when the tab cannot be reached. */
  sendToTab(tabId: number, intent: Intent): Promise<boolean>;
  /** Ask every tab's bridge to report now; tabs without VJster ignore it. */
  refreshTabs(): void;
  /** Send a message to the plugin over the link (dropped while the link is down). */
  sendToLink(message: Message): void;
  /** Remember the pinned tab across service worker restarts. */
  savePin(tabId: number | null): void;
  /** Remember every tracked tab's play and pause times across service worker restarts. */
  saveTimes?(times: TabTimes): void;
  /** Notify open extension pages (the Side Panel) that target or video state may have changed. */
  onStateChange?(): void;
  now(): number;
  newId(): string;
  /** Run fn once after ms (the Side Panel's answer time) and return a function that cancels it; without it a request waits for its tab. */
  afterMs?(fn: () => void, ms: number): () => void;
}

export type PanelOutcome = { readonly ok: true } | { readonly ok: false; readonly code: ErrorCode; readonly message: string };

/** How many sent intent ids are remembered while their answers are awaited. */
export const MAX_AWAITED = 256;
/** How long a Side Panel request waits for its tab before it is answered with an error. */
export const PANEL_ANSWER_MS = 2000;

export class Router {
  private readonly tabs = new Map<number, TabRecord>();
  /** Times read back after a restart, for tabs that have not reported yet. */
  private readonly restoredTimes = new Map<number, { readonly playing: boolean; readonly lastPlayAt: number | null; readonly lastPauseAt: number | null }>();
  /** Tabs removed before restoreTimes ran, so stale stored entries for them are skipped. */
  private readonly removedBeforeRestore = new Set<number>();
  private timesRestored = false;
  private readonly activeByWindow = new Map<number, number>();
  /** Intent id to the tab it was delivered to; an answer counts only from that tab. */
  private readonly awaited = new Map<string, number>();
  /** Panel-originated intent ids awaiting a tab reply, independent of the WebSocket link. */
  private readonly panelAwaited = new Map<string, { readonly tabId: number; readonly resolve: (outcome: PanelOutcome) => void; cancelTimer?: () => void }>();
  private focusedWindowId: number | null = null;
  private pinnedTabId: number | null = null;
  private lastTarget: number | null = null;
  /** The last state sent to the link, as text (without its id), to skip an equal one. */
  private lastPushed: string | null = null;

  constructor(private readonly deps: RouterDeps) {}

  /** The tab that is "the current video" now, or null (R-TGT-1, R-TGT-2). */
  target(): number | null {
    return chooseTarget([...this.tabs.values()], {
      focusedWindowId: this.focusedWindowId,
      activeTabIds: [...this.activeByWindow.values()],
      pinnedTabId: this.pinnedTabId
    });
  }

  get pinned(): number | null {
    return this.pinnedTabId;
  }

  /** Restore a pin after a service worker restart. */
  restorePin(tabId: number | null): void {
    this.pinnedTabId = tabId;
  }

  /** Restore tracked play/pause times after a service worker restart. */
  restoreTimes(stored: unknown): void {
    this.timesRestored = true;
    const hadPreBootEvents = this.tabs.size > 0 || this.removedBeforeRestore.size > 0;
    if (stored && typeof stored === "object" && !Array.isArray(stored)) {
      const validTime = (v: unknown): v is number | null => v === null || (typeof v === "number" && Number.isFinite(v) && v >= 0);
      for (const [key, value] of Object.entries(stored as Record<string, unknown>)) {
        if (!/^(0|[1-9]\d*)$/.test(key)) continue;
        const id = Number(key);
        if (id > Number.MAX_SAFE_INTEGER) continue;
        if (this.removedBeforeRestore.has(id)) continue;
        if (!Array.isArray(value) || value.length !== 3) continue;
        const [playing, lastPlayAt, lastPauseAt] = value;
        if (typeof playing !== "boolean" || !validTime(lastPlayAt) || !validTime(lastPauseAt)) continue;
        const record = this.tabs.get(id);
        if (record) {
          this.tabs.set(id, {
            ...record,
            lastPlayAt: playing && record.playing ? (lastPlayAt ?? record.lastPlayAt) : (record.lastPlayAt ?? lastPlayAt),
            lastPauseAt: record.lastPauseAt ?? lastPauseAt
          });
        } else {
          this.restoredTimes.set(id, { playing, lastPlayAt, lastPauseAt });
        }
      }
    }
    this.removedBeforeRestore.clear();
    if (hadPreBootEvents) this.deps.saveTimes?.(this.timesNow());
    this.pushIfTargetChanged();
    this.deps.onStateChange?.();
  }

  /** Whether `tabId` currently holds a video that has played (eligible to pin). */
  hasPlayedTab(tabId: number | null): boolean {
    return tabId !== null && this.tabs.has(tabId);
  }

  /** Current target snapshot for the extension's own Side Panel (works with the WebSocket link down). */
  snapshot(): { readonly target: number | null; readonly pinned: boolean; readonly host: string | null; readonly state: PageState } {
    const target = this.target();
    const record = target === null ? undefined : this.tabs.get(target);
    return {
      target,
      pinned: target !== null && this.pinnedTabId === target,
      host: record?.host ?? null,
      state: record?.state ?? NO_VIDEO
    };
  }

  /**
   * A page reported its video. Tabs join the registry once their video plays
   * (R-TGT-1); `played` says the page's video has played since it loaded, so a
   * paused tab rejoins after the worker restarted with an empty registry.
   */
  pageState(tabId: number, windowId: number, state: PageState, host: string | null, inReplyTo: string | null, played = false): void {
    const now = this.deps.now();
    const before = this.tabs.get(tabId);
    if (state.rate === null) {
      const removedTab = this.tabs.delete(tabId);
      const removedRestored = this.restoredTimes.delete(tabId);
      if (!this.timesRestored) this.removedBeforeRestore.add(tabId);
      if (removedTab || removedRestored) this.deps.saveTimes?.(this.timesNow());
    } else if (before || state.playing || played) {
      this.removedBeforeRestore.delete(tabId);
      const prior = before ?? this.restoredTimes.get(tabId);
      this.restoredTimes.delete(tabId);
      const playStarted = state.playing && !(prior?.playing ?? false);
      const paused = !state.playing && (prior?.playing ?? false);
      this.tabs.set(tabId, {
        tabId,
        windowId,
        playing: state.playing,
        lastPlayAt: playStarted ? now : (prior?.lastPlayAt ?? null),
        lastPauseAt: paused ? now : (prior?.lastPauseAt ?? null),
        state,
        host
      });
      if (playStarted || paused) this.deps.saveTimes?.(this.timesNow());
    }

    const target = this.target();
    if (inReplyTo !== null && this.panelAwaited.get(inReplyTo)?.tabId === tabId) {
      const entry = this.panelAwaited.get(inReplyTo)!;
      this.panelAwaited.delete(inReplyTo);
      if (target === tabId || target !== this.lastTarget) this.pushTarget(null);
      this.deps.onStateChange?.();
      entry.cancelTimer?.();
      entry.resolve({ ok: true });
      return;
    }
    if (inReplyTo !== null && this.claim(inReplyTo, tabId)) {
      // An answer goes back whatever the target is now; it is what the intent did.
      const answer = this.report(state, host, inReplyTo);
      this.deps.sendToLink(answer);
      // From the target, the answer is the state the plugin now shows: a later return to the earlier state is news.
      if (target === tabId) this.lastPushed = this.pushedText(target, answer);
      // The plugin keeps the answer as the current state. When another tab is now the target (the answering tab paused
      // while that one plays, or its video is gone), the target's own state follows at once (R-TGT-4). With no tab
      // left, the answer itself says there is no video.
      if (target !== null && target !== tabId) this.pushTarget(null);
      else this.lastTarget = target;
      this.deps.onStateChange?.();
      return;
    }
    if (target === tabId || target !== this.lastTarget) this.pushTarget(null);
    this.deps.onStateChange?.();
  }

  /** A page answered an intent with an error; only an answer from the tab the intent went to counts. */
  pageError(tabId: number, code: "no-video" | "unsupported", message: string, inReplyTo: string | null): void {
    if (inReplyTo !== null && this.panelAwaited.get(inReplyTo)?.tabId === tabId) {
      const entry = this.panelAwaited.get(inReplyTo)!;
      this.panelAwaited.delete(inReplyTo);
      entry.cancelTimer?.();
      entry.resolve({ ok: false, code, message: cleanMessage(message) });
      return;
    }
    if (inReplyTo === null || !this.claim(inReplyTo, tabId)) return;
    this.deps.sendToLink(this.error(code, cleanMessage(message), inReplyTo));
  }

  tabRemoved(tabId: number): void {
    const removedTab = this.tabs.delete(tabId);
    const removedRestored = this.restoredTimes.delete(tabId);
    if (!this.timesRestored) this.removedBeforeRestore.add(tabId);
    for (const [w, t] of this.activeByWindow) if (t === tabId) this.activeByWindow.delete(w);
    for (const [id, t] of this.awaited) if (t === tabId) this.awaited.delete(id);
    for (const [id, entry] of this.panelAwaited) {
      if (entry.tabId === tabId) {
        this.panelAwaited.delete(id);
        entry.cancelTimer?.();
        entry.resolve({ ok: false, code: "no-video", message: "the video's tab closed" });
      }
    }
    if (this.pinnedTabId === tabId) this.setPin(null);
    if (removedTab || removedRestored) this.deps.saveTimes?.(this.timesNow());
    this.pushIfTargetChanged();
    this.deps.onStateChange?.();
  }

  /** Chrome swapped a prerendered tab in: it takes the old tab's place as its window's active tab, and the old tab is gone. */
  tabReplaced(addedTabId: number, removedTabId: number): void {
    for (const [w, t] of this.activeByWindow) if (t === removedTabId) this.activeByWindow.set(w, addedTabId);
    this.tabRemoved(removedTabId);
  }

  /** Forget every tab whose host `drop` names (the all-sites option was turned off, D-4); push the target if it changed. */
  forgetHosts(drop: (host: string | null) => boolean): void {
    let dropped = false;
    for (const [tabId, record] of this.tabs) {
      if (!drop(record.host)) continue;
      this.tabs.delete(tabId);
      this.restoredTimes.delete(tabId);
      dropped = true;
      if (this.pinnedTabId === tabId) this.setPin(null);
    }
    if (dropped) this.deps.saveTimes?.(this.timesNow());
    this.pushIfTargetChanged();
    this.deps.onStateChange?.();
  }

  /** A tab moved to another window. */
  tabMoved(tabId: number, windowId: number): void {
    const record = this.tabs.get(tabId);
    if (record) this.tabs.set(tabId, { ...record, windowId });
    this.pushIfTargetChanged();
    this.deps.onStateChange?.();
  }

  tabActivated(tabId: number, windowId: number): void {
    this.activeByWindow.set(windowId, tabId);
    this.pushIfTargetChanged();
    this.deps.onStateChange?.();
  }

  focusChanged(windowId: number | null): void {
    this.focusedWindowId = windowId;
    this.pushIfTargetChanged();
    this.deps.onStateChange?.();
  }

  /** The link (re)opened: ask the tabs for fresh state and tell the plugin what is current (R-LNK-4). */
  linkOpened(): void {
    this.deps.refreshTabs();
    // A new link knows nothing: the current state goes out even when it equals the last one sent on the old link.
    this.lastPushed = null;
    this.pushTarget(null);
  }

  /** An intent arrived from the plugin (already parsed, R-INT-3). */
  async intent(intent: Intent): Promise<void> {
    if (intent.target !== "browser") return this.deps.sendToLink(this.error("bad-message", "this extension is the browser target", intent.id));
    if (intent.type === "state.get") return this.pushTarget(intent.id);
    if (intent.type === "pin.set") {
      if (!intent.pinned) this.setPin(null);
      else {
        const active = this.focusedWindowId === null ? undefined : this.activeByWindow.get(this.focusedWindowId);
        if (active === undefined) return this.deps.sendToLink(this.error("no-video", "no active tab to pin", intent.id));
        if (!this.tabs.has(active)) return this.deps.sendToLink(this.error("no-video", "the active tab has no video that has played", intent.id));
        this.setPin(active);
      }
      return this.pushTarget(intent.id);
    }
    const tabId = this.target();
    if (tabId === null) return this.deps.sendToLink(this.error("no-video", "no tab with a video that has played", intent.id));
    this.await(intent.id, tabId);
    const delivered = await this.deps.sendToTab(tabId, intent);
    if (!delivered) {
      this.awaited.delete(intent.id);
      this.tabs.delete(tabId);
      this.deps.sendToLink(this.error("no-video", "the video's tab did not answer", intent.id));
      this.pushIfTargetChanged();
      // It may only have been busy: a page that still plays answers the refresh and rejoins.
      this.deps.refreshTabs();
    }
  }

  /**
   * An intent arrived from the extension's own Side Panel. Works with the WebSocket link down, keeps hardware
   * replies separate, and updates any connected hardware link when target state changes.
   */
  async panelIntent(intent: Intent, opts?: { activeTabId?: number | null; expectedTarget?: number | null }): Promise<PanelOutcome> {
    if (intent.target !== "browser") return { ok: false, code: "bad-message", message: "this extension is the browser target" };
    if (intent.type === "state.get") return { ok: true };
    if (intent.type === "pin.set") {
      if (!intent.pinned) {
        this.setPin(null);
      } else {
        const active =
          opts?.activeTabId !== undefined && opts.activeTabId !== null
            ? opts.activeTabId
            : this.focusedWindowId === null
              ? undefined
              : this.activeByWindow.get(this.focusedWindowId);
        if (active === undefined) return { ok: false, code: "no-video", message: "no active tab to pin" };
        if (!this.tabs.has(active)) return { ok: false, code: "no-video", message: "the active tab has no video that has played" };
        this.setPin(active);
      }
      this.pushTarget(null);
      this.deps.onStateChange?.();
      return { ok: true };
    }
    const tabId = this.target();
    if (tabId === null) return { ok: false, code: "no-video", message: "no tab with a video that has played" };
    if (opts?.expectedTarget !== undefined && opts.expectedTarget !== null && tabId !== opts.expectedTarget) {
      return { ok: false, code: "no-video", message: "the controlled tab changed" };
    }
    const id = `p-${this.deps.newId()}`;
    const stamped: Intent = { ...intent, id };
    return new Promise<PanelOutcome>((resolve) => {
      const entry: { readonly tabId: number; readonly resolve: (outcome: PanelOutcome) => void; cancelTimer?: () => void } = { tabId, resolve };
      this.panelAwaited.set(id, entry);
      entry.cancelTimer = this.deps.afterMs?.(() => this.expirePanel(id), PANEL_ANSWER_MS);
      while (this.panelAwaited.size > MAX_AWAITED) {
        const oldest = this.panelAwaited.keys().next().value as string;
        const dropped = this.panelAwaited.get(oldest);
        this.panelAwaited.delete(oldest);
        dropped?.cancelTimer?.();
        dropped?.resolve({ ok: false, code: "internal", message: "request overtaken" });
      }
      void this.deps.sendToTab(tabId, stamped).then((delivered) => {
        if (delivered) return;
        const pending = this.panelAwaited.get(id);
        this.panelAwaited.delete(id);
        this.tabs.delete(tabId);
        this.pushIfTargetChanged();
        this.deps.onStateChange?.();
        this.deps.refreshTabs();
        pending?.cancelTimer?.();
        pending?.resolve({ ok: false, code: "no-video", message: "the video's tab did not answer" });
      });
    });
  }

  /** Answer one timed-out panel request so the Side Panel never waits forever. */
  private expirePanel(id: string): void {
    const entry = this.panelAwaited.get(id);
    if (!entry) return;
    this.panelAwaited.delete(id);
    entry.resolve({ ok: false, code: "no-video", message: "the video's tab did not answer in time" });
  }

  /** Remember that `id` went to `tabId`, forgetting the oldest beyond MAX_AWAITED. */
  private await(id: string, tabId: number): void {
    this.awaited.delete(id);
    this.awaited.set(id, tabId);
    while (this.awaited.size > MAX_AWAITED) {
      const oldest = this.awaited.keys().next().value as string;
      this.awaited.delete(oldest);
    }
  }

  /** True once, when `id` was sent to `tabId`; then the id is spent. */
  private claim(id: string, tabId: number): boolean {
    if (this.awaited.get(id) !== tabId) return false;
    this.awaited.delete(id);
    return true;
  }

  private setPin(tabId: number | null): void {
    this.pinnedTabId = tabId;
    this.deps.savePin(tabId);
  }

  private timesNow(): TabTimes {
    const out: TabTimes = {};
    for (const [tabId, entry] of this.restoredTimes) out[String(tabId)] = [entry.playing, entry.lastPlayAt, entry.lastPauseAt];
    for (const [tabId, record] of this.tabs) out[String(tabId)] = [record.playing, record.lastPlayAt, record.lastPauseAt];
    return out;
  }

  private pushIfTargetChanged(): void {
    if (this.target() !== this.lastTarget) this.pushTarget(null);
  }

  /** Send the current target's state (or the no-video state) and remember which tab that was (R-TGT-4). */
  private pushTarget(inReplyTo: string | null): void {
    const target = this.target();
    this.lastTarget = target;
    const record = target === null ? undefined : this.tabs.get(target);
    const report = this.report(record?.state ?? NO_VIDEO, record?.host ?? null, inReplyTo);
    // The same state again says nothing new: a page that reports many times a second without changing costs the
    // plugin nothing (it would parse each one and redraw every VJster key). An answer always goes out.
    const text = this.pushedText(target, report);
    if (inReplyTo === null && text === this.lastPushed) return;
    this.lastPushed = text;
    this.deps.sendToLink(report);
  }

  /** A sent state as lastPushed keeps it: the target tab and the report without its id. */
  private pushedText(target: number | null, report: StateReport): string {
    const { id: _id, inReplyTo: _reply, ...content } = report;
    return JSON.stringify([target, content]);
  }

  private report(state: PageState, host: string | null, inReplyTo: string | null): StateReport {
    return {
      v: PROTOCOL_VERSION,
      id: this.deps.newId(),
      target: "browser",
      type: "state",
      inReplyTo,
      ...state,
      // With no video there is no page to name (PLAN.md 3.3).
      host: state.rate === null ? null : host,
      pinned: this.pinnedTabId !== null && this.pinnedTabId === this.target()
    };
  }

  private error(code: ErrorCode, message: string, inReplyTo: string | null) {
    return errorReply(code, message, inReplyTo, { id: this.deps.newId(), target: "browser" });
  }
}
