// SPDX-License-Identifier: GPL-2.0-or-later
// VJster extension settings, kept in chrome.storage.local (docs/vjster/REQUIREMENTS.md R-LNK-1, D-4).

import { DEFAULT_LINK_PORT, LINK_HOST } from "../../src/vjster/shared/protocol.js";

export const PORT_KEY = "vjster.port";
export const ALL_SITES_KEY = "vjster.allSites";
export const PIN_KEY = "vjster.pinnedTab";
/** Session storage: each tracked tab's [playing, lastPlayAt, lastPauseAt], so a restarted worker keeps "paused last" (R-TGT-1). */
export const TAB_TIMES_KEY = "vjster.tabTimes";
/** Local storage: the operator ticked "Keyboard hotkeys" on the options page. Absent means off. */
export const HOTKEYS_KEY = "vjster.hotkeys";
/** Session storage: another copy of the extension took the link and this one stands by (it outlives a worker restart). */
export const STANDBY_KEY = "vjster.linkStandby";
/** Local storage: the link has been up at least once since the install (the options page's first line depends on it). */
export const EVER_LINKED_KEY = "vjster.everLinked";
/** Session storage: tabs open before the install or update could not be given VJster's scripts; they need a reload. */
export const RELOAD_TABS_KEY = "vjster.reloadTabs";

/** A port the user may choose: 1024 to 65535. */
export function readPort(value: unknown): number {
  return typeof value === "number" && Number.isInteger(value) && value >= 1024 && value <= 65535 ? value : DEFAULT_LINK_PORT;
}

export function linkUrl(port: number): string {
  return `ws://${LINK_HOST}:${port}/`;
}

/**
 * Keyboard hotkeys are on only when the operator ticked them: anything else, a missing value included, is off. Most
 * people have their hands on the keyboard while a video plays (a comment, a search box, a chat), so the extension
 * never takes a key without being asked to.
 */
export function hotkeysWanted(stored: unknown): boolean {
  return stored === true;
}

/** The content scripts registered when the operator allows every site (D-4). */
export const ALL_SITES_SCRIPTS = [
  {
    id: "vjster-main-all",
    matches: ["<all_urls>"],
    excludeMatches: ["*://*.youtube.com/*"],
    js: ["content-main.js"],
    runAt: "document_idle" as const,
    world: "MAIN" as const,
    persistAcrossSessions: true
  },
  {
    id: "vjster-bridge-all",
    matches: ["<all_urls>"],
    excludeMatches: ["*://*.youtube.com/*"],
    js: ["content-bridge.js"],
    runAt: "document_idle" as const,
    world: "ISOLATED" as const,
    persistAcrossSessions: true
  }
];

/** The ids of the all-sites scripts. */
export const ALL_SITES_IDS = ALL_SITES_SCRIPTS.map((s) => s.id);

/**
 * Whether this build offers "every site": every build asks for it at install since 1.8.1 (the Chrome Web Store
 * copies up to 1.8.0 were YouTube only).
 */
export function allSitesOffered(manifest: { host_permissions?: string[]; optional_host_permissions?: string[] }): boolean {
  return [...(manifest.host_permissions ?? []), ...(manifest.optional_host_permissions ?? [])].includes("<all_urls>");
}

/** "Every site" is on unless the operator unticked it: on at install (owner's choice, hand test 2026-11-17). */
export function allSitesWanted(stored: unknown): boolean {
  return stored !== false;
}

/** Whether the options page shows "every site" as on: the operator's choice (on unless unticked) and Chrome's permission, both (D-4). */
export function allSitesChecked(offered: boolean, stored: unknown, granted: boolean): boolean {
  return offered && allSitesWanted(stored) && granted;
}

/** Local storage: the Appearance choice; its rules live in appearance.ts, which theme-early.js bundles alone. */
export { APPEARANCE_KEY } from "./appearance.js";
