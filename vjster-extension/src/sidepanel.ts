// SPDX-License-Identifier: GPL-2.0-or-later
// VJster Chrome Side Panel: live standalone controls (Play/Pause, Loop Clip,
// A–B loop, Speed, YouTube Quality, Pin Tab) outside the video page DOM so OBS
// captures stay clean, plus the shared settings & controller link drawer.

import { formatLoopRange, formatLoopTime } from "../../src/vjster/shared/loop-format.js";
import { PROTOCOL_VERSION, type Intent } from "../../src/vjster/shared/protocol.js";
import { AUTO, normalizeLevels, qualityLabel } from "../../src/vjster/shared/quality.js";
import { DEFAULT_STEP, snapRate } from "../../src/vjster/shared/speed.js";
import { message } from "./i18n.js";
import {
  PANEL_INTENT_KIND,
  PANEL_STATUS_KIND,
  isPanelPush,
  readPanelIntentReply,
  readPanelStatus,
  tabLine,
  type PanelStatus
} from "./messages.js";
import { mountSettings } from "./settings-view.js";

const $ = <T extends HTMLElement>(id: string): T => document.getElementById(id) as T;
const text = (name: string, substitutions: string[] = []): string =>
  message((n, s) => chrome.i18n.getMessage(n, s), name, substitutions);

const REFRESH_MS = 1500;
let seq = 0;
let currentTarget: number | null = null;
let lastActiveTabId: number | null = null;
let currentStatus: PanelStatus | null = null;

const settings = mountSettings(document, { pollLink: false });

async function activeTabId(): Promise<number | null> {
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    return typeof tab?.id === "number" ? tab.id : null;
  } catch {
    return null;
  }
}

function render(status: PanelStatus | null, tabHere: number | null): void {
  currentStatus = status;
  currentTarget = status?.target ?? null;
  settings.applyLinkStatus(status?.link ?? null);

  const line = tabLine(status?.link ?? null, tabHere);
  const tabEl = $<HTMLElement>("tab-status");
  tabEl.hidden = line === null;
  if (line !== null) tabEl.textContent = text(line);

  const state = status?.state;
  const hasVideo = state !== undefined && state.rate !== null;
  const canLoop = hasVideo && state.capabilities.includes("loop");
  const canQuality = hasVideo && state.capabilities.includes("quality");
  const extended = hasVideo && status?.host !== null && !/(\.|^)youtube\.com$/i.test(status?.host ?? "");

  // Title rendered strictly as plain text.
  $<HTMLElement>("video-title").textContent = hasVideo && state.title ? state.title : "";

  const playBtn = $<HTMLButtonElement>("play-pause");
  playBtn.disabled = !hasVideo;
  playBtn.textContent = hasVideo && state.playing ? text("panelPause") : text("panelPlay");
  playBtn.classList.toggle("active", hasVideo && state.playing);

  const loopClipBtn = $<HTMLButtonElement>("loop-video");
  loopClipBtn.disabled = !canLoop;
  loopClipBtn.textContent = hasVideo && state.loopVideo ? text("panelLoopClipOn") : text("panelLoopClip");
  loopClipBtn.classList.toggle("active", hasVideo && state.loopVideo);

  const pinBtn = $<HTMLButtonElement>("pin-tab");
  const isPinned = status?.pinned === true;
  pinBtn.disabled = !isPinned && status?.activeEligible !== true;
  pinBtn.textContent = isPinned ? text("panelPinned") : text("panelPin");
  pinBtn.classList.toggle("active", isPinned);

  const loopAbBtn = $<HTMLButtonElement>("loop-ab");
  const clearAbBtn = $<HTMLButtonElement>("loop-clear");
  loopAbBtn.disabled = !canLoop || (hasVideo && state.adPlaying);
  loopAbBtn.classList.remove("active", "armed");
  if (hasVideo && state.loopA !== null && state.loopB !== null) {
    loopAbBtn.textContent = text("panelLoopAbOn", [formatLoopRange(state.loopA, state.loopB)]);
    loopAbBtn.classList.add("active");
    clearAbBtn.hidden = false;
  } else if (hasVideo && state.loopA !== null) {
    loopAbBtn.textContent = text("panelSetB", [formatLoopTime(state.loopA)]);
    loopAbBtn.classList.add("armed");
    clearAbBtn.hidden = false;
  } else {
    loopAbBtn.textContent = text("panelSetA");
    clearAbBtn.hidden = true;
  }

  $<HTMLElement>("rate-readout").textContent = hasVideo && state.rate !== null ? `${Number(snapRate(state.rate).toFixed(2))}×` : "1×";
  $<HTMLButtonElement>("speed-down").disabled = !hasVideo;
  $<HTMLButtonElement>("speed-up").disabled = !hasVideo;
  $<HTMLButtonElement>("speed-reset").disabled = !hasVideo;

  for (const btn of document.querySelectorAll<HTMLButtonElement>("#speed-presets button")) {
    const rate = Number(btn.dataset.rate);
    btn.disabled = !hasVideo;
    btn.classList.toggle("active", hasVideo && state.rate !== null && Math.abs(state.rate - rate) < 1e-6);
    btn.dataset.extended = extended ? "1" : "0";
  }

  const qualityRow = $<HTMLElement>("quality-row");
  const select = $<HTMLSelectElement>("quality-select");
  qualityRow.hidden = !canQuality;
  if (canQuality) {
    const levels = normalizeLevels(state.availableQualities);
    const wantedValues = [AUTO, ...levels];
    const currentValues = [...select.options].map((o) => o.value);
    if (wantedValues.join(",") !== currentValues.join(",")) {
      select.replaceChildren();
      const autoOpt = document.createElement("option");
      autoOpt.value = AUTO;
      autoOpt.textContent = text("panelQualityAuto");
      select.appendChild(autoOpt);
      for (const level of levels) {
        const opt = document.createElement("option");
        opt.value = level;
        opt.textContent = qualityLabel(level);
        select.appendChild(opt);
      }
    }
    select.value = state.qualityAuto ? AUTO : (state.quality ?? AUTO);
  }
}

async function refresh(): Promise<void> {
  const tabHere = await activeTabId();
  lastActiveTabId = tabHere;
  try {
    const raw = await chrome.runtime.sendMessage({ kind: PANEL_STATUS_KIND, activeTabId: tabHere });
    render(readPanelStatus(raw), tabHere);
  } catch {
    render(null, tabHere);
  }
}

async function dispatch(body: Omit<Intent, "v" | "id" | "target">, opts: { guardTarget?: boolean } = {}): Promise<void> {
  $<HTMLElement>("panel-error").textContent = "";
  const tabHere = await activeTabId();
  lastActiveTabId = tabHere;
  const intent = { v: PROTOCOL_VERSION, id: `ui-${++seq}`, target: "browser", ...body } as Intent;
  try {
    const raw = await chrome.runtime.sendMessage({
      kind: PANEL_INTENT_KIND,
      intent,
      activeTabId: tabHere,
      expectedTarget: opts.guardTarget ? currentTarget : null
    });
    const reply = readPanelIntentReply(raw);
    if (reply) {
      render(reply.status, tabHere);
      if (!reply.ok) $<HTMLElement>("panel-error").textContent = reply.message;
    } else {
      await refresh();
    }
  } catch {
    await refresh();
  }
}

$<HTMLButtonElement>("play-pause").addEventListener("click", () => void dispatch({ type: "transport.toggle" } as Omit<Intent, "v" | "id" | "target">));
$<HTMLButtonElement>("loop-video").addEventListener("click", () => void dispatch({ type: "loop.video" } as Omit<Intent, "v" | "id" | "target">));
$<HTMLButtonElement>("loop-ab").addEventListener("click", () => void dispatch({ type: "loop.ab" } as Omit<Intent, "v" | "id" | "target">, { guardTarget: true }));
$<HTMLButtonElement>("loop-clear").addEventListener("click", () => void dispatch({ type: "loop.clear" } as Omit<Intent, "v" | "id" | "target">));
$<HTMLButtonElement>("pin-tab").addEventListener("click", () =>
  void dispatch({ type: "pin.set", pinned: currentStatus?.pinned !== true } as Omit<Intent, "v" | "id" | "target">)
);

const isExtendedHost = (): boolean => {
  const host = currentStatus?.host ?? null;
  return host !== null && !/(\.|^)youtube\.com$/i.test(host);
};

$<HTMLButtonElement>("speed-down").addEventListener("click", () =>
  void dispatch({ type: "speed.step", delta: -DEFAULT_STEP, direct: isExtendedHost(), hold: true } as Omit<Intent, "v" | "id" | "target">)
);
$<HTMLButtonElement>("speed-up").addEventListener("click", () =>
  void dispatch({ type: "speed.step", delta: DEFAULT_STEP, direct: isExtendedHost(), hold: true } as Omit<Intent, "v" | "id" | "target">)
);
$<HTMLButtonElement>("speed-reset").addEventListener("click", () => void dispatch({ type: "speed.reset" } as Omit<Intent, "v" | "id" | "target">));

for (const btn of document.querySelectorAll<HTMLButtonElement>("#speed-presets button")) {
  btn.addEventListener("click", () => {
    const rate = Number(btn.dataset.rate);
    if (rate === 1) void dispatch({ type: "speed.reset" } as Omit<Intent, "v" | "id" | "target">);
    else void dispatch({ type: "speed.set", rate, direct: isExtendedHost(), hold: true } as Omit<Intent, "v" | "id" | "target">);
  });
}

$<HTMLSelectElement>("quality-select").addEventListener("change", (ev) => {
  const level = (ev.target as HTMLSelectElement).value;
  if (level === AUTO) void dispatch({ type: "quality.reset" } as Omit<Intent, "v" | "id" | "target">);
  else void dispatch({ type: "quality.set", level, hold: true } as Omit<Intent, "v" | "id" | "target">);
});

const onPush = (msg: unknown): void => {
  if (isPanelPush(msg)) void refresh();
};
chrome.runtime.onMessage.addListener(onPush);

void refresh();
const timer = setInterval(() => void refresh(), REFRESH_MS);

window.addEventListener(
  "pagehide",
  () => {
    clearInterval(timer);
    chrome.runtime.onMessage.removeListener?.(onPush);
    settings.dispose();
    void lastActiveTabId;
  },
  { once: true }
);
