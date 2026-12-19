// SPDX-License-Identifier: GPL-2.0-or-later
// Shared settings & hardware-link controller mounted by both options.html and
// sidepanel.html. Disposes its timer and listeners when the page closes, so no
// closed panel leaves polling behind.

import { DEFAULT_LINK_PORT } from "../../src/vjster/shared/protocol.js";
import { APPEARANCE_KEY, applyAppearance, mirrorAppearance, readAppearance } from "./appearance.js";
import { message, translatePage } from "./i18n.js";
import { LINK_STATUS_REQUEST, linkLine, readLinkStatus, type LinkStatus } from "./messages.js";
import {
  ALL_SITES_KEY,
  HOTKEYS_KEY,
  PORT_KEY,
  allSitesChecked,
  allSitesOffered,
  hotkeysWanted,
  readPort
} from "./settings.js";

/** How often the link line asks the service worker while the page is open. */
export const LINK_CHECK_MS = 2000;

export interface SettingsHandle {
  dispose(): void;
  applyLinkStatus(answer: LinkStatus | null): void;
}

export function mountSettings(doc: Document, options: { pollLink?: boolean } = {}): SettingsHandle {
  const $ = <T extends HTMLElement>(id: string): T => doc.getElementById(id) as T;
  const text = (name: string, substitutions: string[] = []): string =>
    message((n, s) => chrome.i18n.getMessage(n, s), name, substitutions);

  function status(name: string, substitutions: string[] = []): void {
    $<HTMLElement>("status").textContent = text(name, substitutions);
  }

  /** The page's own copy of the Appearance choice, for theme-early.js on the next open. */
  function pageStorage(): Storage | null {
    try {
      return doc.defaultView?.localStorage ?? null;
    } catch {
      return null;
    }
  }

  function showAppearance(value: unknown): void {
    const choice = applyAppearance(doc.documentElement, value);
    mirrorAppearance(pageStorage(), choice);
    $<HTMLSelectElement>("appearance").value = choice;
  }

  async function show(): Promise<void> {
    const stored = await chrome.storage.local.get([PORT_KEY, ALL_SITES_KEY, HOTKEYS_KEY, APPEARANCE_KEY]);
    showAppearance(stored[APPEARANCE_KEY]);
    $<HTMLInputElement>("port").value = String(readPort(stored[PORT_KEY]));
    // Off unless the operator ticked it (hotkeysWanted): the box starts unticked on a fresh install.
    $<HTMLInputElement>("hotkeys").checked = hotkeysWanted(stored[HOTKEYS_KEY]);
    $<HTMLElement>("ext-id").textContent = chrome.runtime.id;
    const manifest = chrome.runtime.getManifest();
    $<HTMLElement>("version").textContent = `v${manifest.version}`;
    // With no all-sites permission in the manifest, the option is not offered.
    const offered = allSitesOffered(manifest);
    $<HTMLElement>("all-sites-row").hidden = !offered;
    const granted = offered && (await chrome.permissions.contains({ origins: ["<all_urls>"] }));
    $<HTMLInputElement>("all-sites").checked = allSitesChecked(offered, stored[ALL_SITES_KEY], granted);
  }

  function applyLinkStatus(answer: LinkStatus | null): void {
    const line = $<HTMLElement>("link-status");
    const next = linkLine(answer, !line.textContent);
    if (!answer || !next) return;
    line.textContent = text(next.name, [String(answer.port)]);
    line.className = next.state;
    $<HTMLElement>("link-help").hidden = next.state !== "down" && next.state !== "waiting";
    $<HTMLElement>("reload-note").hidden = answer.reloadTabs !== true;
  }

  async function showLink(): Promise<void> {
    let answer: LinkStatus | null = null;
    try {
      answer = readLinkStatus(await chrome.runtime.sendMessage(LINK_STATUS_REQUEST));
    } catch {
      answer = null;
    }
    applyLinkStatus(answer);
  }

  const onSave = async (): Promise<void> => {
    const value = Number($<HTMLInputElement>("port").value);
    const port = readPort(value);
    if (port !== value) {
      status("statusBadPort", [String(DEFAULT_LINK_PORT)]);
      return;
    }
    await chrome.storage.local.set({ [PORT_KEY]: port });
    status("statusSaved", [String(port)]);
  };

  const onHotkeys = async (event: Event): Promise<void> => {
    const box = event.target as HTMLInputElement;
    try {
      await chrome.storage.local.set({ [HOTKEYS_KEY]: box.checked });
    } catch {
      box.checked = !box.checked;
    }
  };

  const onAppearance = async (event: Event): Promise<void> => {
    const select = event.target as HTMLSelectElement;
    const choice = readAppearance(select.value);
    showAppearance(choice);
    await chrome.storage.local.set({ [APPEARANCE_KEY]: choice }).catch(() => undefined);
  };

  // The other page (Side Panel or options) changed it: follow at once.
  const onStorage = (changes: Record<string, { newValue?: unknown }>, area: string): void => {
    if (area === "local" && APPEARANCE_KEY in changes) showAppearance(changes[APPEARANCE_KEY].newValue);
  };

  // The worker registers and unregisters the all-sites scripts when this setting changes (worker-core.ts applyAllSites).
  const onAllSites = async (event: Event): Promise<void> => {
    const box = event.target as HTMLInputElement;
    if (box.checked) {
      // The permission prompt must come from this click.
      const granted = await chrome.permissions.request({ origins: ["<all_urls>"] });
      if (!granted) {
        box.checked = false;
        status("statusNotAllowed");
        return;
      }
      await chrome.storage.local.set({ [ALL_SITES_KEY]: true });
      status("statusAllSites");
    } else {
      await chrome.storage.local.set({ [ALL_SITES_KEY]: false });
      const removed = await chrome.permissions.remove({ origins: ["<all_urls>"] }).catch(() => false);
      status(removed ? "statusYouTubeOnly" : "statusYouTubeOnlyKept");
    }
  };

  const saveBtn = $<HTMLButtonElement>("save");
  const hotkeysBox = $<HTMLInputElement>("hotkeys");
  const allSitesBox = $<HTMLInputElement>("all-sites");
  saveBtn.addEventListener("click", onSave);
  hotkeysBox.addEventListener("change", onHotkeys);
  allSitesBox.addEventListener("change", onAllSites);
  const appearanceSelect = $<HTMLSelectElement>("appearance");
  appearanceSelect.addEventListener("change", onAppearance);
  chrome.storage.onChanged.addListener(onStorage);

  translatePage(doc, (n, s) => chrome.i18n.getMessage(n, s));
  void show();
  let timer: ReturnType<typeof setInterval> | null = null;
  if (options.pollLink !== false) {
    void showLink();
    timer = setInterval(() => void showLink(), LINK_CHECK_MS);
  }

  return {
    applyLinkStatus,
    dispose(): void {
      if (timer !== null) clearInterval(timer);
      timer = null;
      saveBtn.removeEventListener("click", onSave);
      hotkeysBox.removeEventListener("change", onHotkeys);
      allSitesBox.removeEventListener("change", onAllSites);
      appearanceSelect.removeEventListener("change", onAppearance);
      chrome.storage.onChanged.removeListener(onStorage);
    }
  };
}
