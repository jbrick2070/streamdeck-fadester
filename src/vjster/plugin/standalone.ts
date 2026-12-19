// SPDX-License-Identifier: GPL-2.0-or-later
// The standalone VJster Stream Deck plugin (docs/vjster D-12, R-HOME-2):
// the eight VJster actions around one shared hub, the plugin-wide settings,
// and the link status the settings page shows.

import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import streamDeck from "@elgato/streamdeck";
import type { JsonObject } from "@elgato/utils";
import { DEFAULT_LINK_PORT } from "../shared/protocol.js";
import { LoopAction, PinAction, QualityDialAction, QualityPresetAction, SpeedDialAction, SpeedPresetAction, SpeedStepAction, TransportAction } from "./actions.js";
import { GlobalSaver, repairPageWrite } from "./global-sync.js";
import { Hub } from "./hub.js";
import { DeckLanguage, normalizeChoice } from "./language.js";
import { newObsToken, probeVjsterPortHolder, type VjsterLinkIdentity } from "./link-server.js";
import { ObsKeepAlive } from "./obs-keepalive.js";
import { runsInOpenDeck } from "./opendeck-host.js";
import { loadObsPage, obsPageAddress, videoIdFrom } from "./obs-page.js";
import { globalSettings, type GlobalSettings } from "./settings.js";

// R-BEH-5: only reasons are logged, never a URL, a title or a message body.
const log = { info: (m: string) => streamDeck.logger.info(m), warn: (m: string) => streamDeck.logger.warn(m) };

// The OBS page is built into bin/obs next to this bundle (vjster-page/rollup.config.mjs) and served at /obs (Phase 2).
// VJSTER_PAGE_DIR points the end-to-end tests at fixture files; Stream Deck never sets it.
const pages = loadObsPage(process.env.VJSTER_PAGE_DIR || join(dirname(fileURLToPath(import.meta.url)), "obs"), log);
/**
 * How long the start-up read may take before the plugin goes on with what it knows (Stream Deck normally answers at
 * once). VJSTER_START_READ_MS shortens it for the end-to-end tests; Stream Deck never sets it.
 */
const START_READ_MS = Number(process.env.VJSTER_START_READ_MS) || 5000;
/** True once the start-up path has made sure an OBS token exists. */
let startupDone = false;
/** Stream Deck sent settings by itself; a late start-up answer must not undo them. */
let settingsSent = false;
function resolveLinkIdentity(): VjsterLinkIdentity {
  const inSuite = Boolean(process.env.SUITE_PARENT_PID);
  const manifestPath = inSuite ? join(process.cwd(), "..", "manifest.json") : join(process.cwd(), "manifest.json");
  try {
    const raw = JSON.parse(readFileSync(manifestPath, "utf8")) as Record<string, unknown>;
    const product = typeof raw.Name === "string" && raw.Name.trim() ? raw.Name.trim() : (inSuite ? "Fadester for OBS" : "VJster");
    const rawVersion = typeof raw.Version === "string" ? raw.Version.trim() : "";
    // Four-part Stream Deck manifest versions such as 0.11.0.0 display cleanly as 0.11.0.
    const version = rawVersion.replace(/^(\d+\.\d+\.\d+)\.0$/, "$1") || "0.0.0";
    return { product, version };
  } catch {
    return { product: inSuite ? "Fadester for OBS" : "VJster", version: "0.0.0" };
  }
}

const linkIdentity = resolveLinkIdentity();

let current: GlobalSettings = globalSettings({});
const hub = new Hub({ port: DEFAULT_LINK_PORT, log, pages, identity: linkIdentity });

// The deck words (R-I18N-1, R-LANG-1..5): VJster reads its own <lang>.json files from the plugin folder (Stream Deck
// starts the plugin there), in Stream Deck's language until the stored Language choice is applied at connect. The
// SDK's translator is not used: it stays on Stream Deck's language. actions.ts never reads the registration info, so
// the unit tests can import it.
const deck = new DeckLanguage({ appLanguage: streamDeck.info.application.language, dir: process.cwd(), log: log.warn });

// No server until the stored settings are applied, so it never runs on the default port or without the
// extension pin; if Stream Deck never answers, the defaults apply after 5 s.
let settled: () => void = () => undefined;
hub.holdUntil(
  new Promise<void>((resolve) => {
    settled = resolve;
    setTimeout(resolve, START_READ_MS);
  })
);

async function apply(settings: GlobalSettings): Promise<void> {
  current = settings;
  // A changed language redraws every key and dial (the actions listen to deck) and re-words an open settings page.
  if (deck.apply(settings.languageRaw)) sendLanguage();
  await hub.reconfigure({ port: settings.port, allowedExtensionIds: settings.extensionIds, identity: linkIdentity, obsToken: settings.obsToken, log, pages });
  keepAlive.set(settings.obsAlwaysOn);
  // A saved port or allow list shows its result once the server has restarted.
  void sendStatus();
}

/** The plugin's own saves: one at a time, each merged into a fresh read, never losing a key (R-LANG-8). */
const saver = new GlobalSaver({
  read: () => streamDeck.settings.getGlobalSettings<JsonObject>(),
  write: (settings) => streamDeck.settings.setGlobalSettings(settings),
  current: () => current,
  apply,
  applied: () => startupDone
});

/** Merge into the stored plugin-wide settings, save, and apply. */
function saveGlobal(change: JsonObject): Promise<void> {
  return saver.save(change);
}

// The first OBS page to connect turns "keep the link on for OBS" on, so OBS finds its page after a restart.
const keepAlive = new ObsKeepAlive(hub, () => {
  if (current.obsAlwaysOn === null) saveGlobal({ obsAlwaysOn: true }).catch(() => log.warn("could not save keep-the-link-on"));
});

/** The OBS browser source address for what the operator pasted, or with a placeholder. */
function obsAddress(input: unknown): { address: string; found: boolean } {
  if (!current.obsToken) return { address: "", found: false };
  const id = typeof input === "string" ? videoIdFrom(input) : null;
  return { address: obsPageAddress(current.port, current.obsToken, id, streamDeck.info.application.language), found: id !== null };
}

streamDeck.settings.onDidReceiveGlobalSettings<JsonObject>((ev) => {
  settingsSent = true;
  const incoming = globalSettings(ev.settings);
  if (startupDone) {
    // A write from a settings page whose copy is older than the plugin's own changes, or that was made
    // before the page had the settings at all, must not lose them: keep the OBS token (the page's address
    // carries it; make one if it was never there), the keep-the-link-on choice, the port, the extension
    // allow list and the language, and write them back (global-sync.ts, R-LANG-8).
    const { settings: repaired, changed } = repairPageWrite(ev.settings, current, newObsToken);
    if (changed) {
      void streamDeck.settings.setGlobalSettings(repaired).catch(() => undefined);
      void apply(globalSettings(repaired));
      return;
    }
  }
  void apply(incoming);
});

/**
 * Whether VJster runs from OpenDeck's plugins folder, read once: the settings page's Help then opens the VJster help page's
 * OpenDeck part (OpenDeck may tell the page it is Stream Deck).
 */
const inOpenDeck = runsInOpenDeck(dirname(fileURLToPath(import.meta.url))) || runsInOpenDeck(process.cwd());

/** The Language choice and the language the deck draws in, for the settings page (PLAN.md 9, design 4); openDeck only in OpenDeck. */
function sendLanguage(): void {
  void streamDeck.ui.sendToPropertyInspector({ event: "language", choice: deck.choice, resolved: deck.resolved, ...(inOpenDeck ? { openDeck: true } : {}) });
}

/**
 * The settings page picked a language: save it with the plugin's own merge (never through the page's copy), apply,
 * and answer. A value the page does not offer changes nothing; the answer tells the page what holds.
 */
async function setLanguageChoice(raw: unknown): Promise<void> {
  const { choice, unknown } = normalizeChoice(raw);
  if (!unknown && raw !== undefined) {
    try {
      await saveGlobal({ language: choice });
    } catch {
      log.warn("language choice not saved");
      await apply({ ...current, language: choice, languageRaw: choice });
    }
  }
  sendLanguage();
}

// The fields of the settings page's status line, to send it again only when one of them changes.
function statusKeyNow(): string {
  return [current.port, hub.portInUse, hub.view("browser").status, hub.view("obs").status, pages.size > 0].join("|");
}
let lastStatusKey = "";
let statusRequest = 0;

/** The link's status for the settings page, after the language its words are in. */
async function sendStatus(): Promise<void> {
  sendLanguage();
  const request = ++statusRequest;
  lastStatusKey = statusKeyNow();
  const port = current.port;
  const portInUse = hub.portInUse;
  const portHolder = portInUse ? await probeVjsterPortHolder(port) : null;
  // A changed port or a successful retry may already have sent the new status while the probe waited.
  if (request !== statusRequest) return;
  const browser = hub.view("browser");
  const obs = hub.view("obs");
  void streamDeck.ui.sendToPropertyInspector({
    event: "status",
    port,
    extensionIds: [...current.extensionIds],
    badIds: current.extensionIds.filter((id) => !/^[a-p]{32}$/.test(id)).length,
    browser: browser.status,
    obs: obs.status,
    portInUse,
    portHolder: portHolder ? { product: portHolder.product, version: portHolder.version, port: portHolder.port } : null,
    obsPage: pages.size > 0,
    obsAlwaysOn: current.obsAlwaysOn,
    // The plugin this page belongs to and its version, shown at the foot of the page.
    product: linkIdentity.product,
    version: linkIdentity.version,
    ...obsAddress(null)
  });
}

// Stream Deck drops messages to a settings page that has not appeared yet, so say it again when it does.
streamDeck.ui.onDidAppear(() => {
  void sendStatus();
});
// The status line follows the link without being asked (the extension connects while the page is open).
hub.subscribe(() => {
  if (statusKeyNow() !== lastStatusKey) void sendStatus();
});

/** The settings page asks for the link's status and for the OBS page address. */
streamDeck.ui.onSendToPlugin<JsonObject>((ev) => {
  const message = ev.payload;
  if (message.event === "status") void sendStatus();
  if (message.event === "setLanguage") void setLanguageChoice(message.choice);
  if (message.event === "obs-address") {
    void streamDeck.ui.sendToPropertyInspector({ event: "obs-address", ...obsAddress(message.input) });
  }
});

for (const a of [SpeedDialAction, QualityDialAction, SpeedPresetAction, SpeedStepAction, QualityPresetAction, PinAction, TransportAction, LoopAction]) {
  streamDeck.actions.registerAction(new a(hub, deck.strings, deck));
}

void streamDeck.connect().then(async () => {
  const read = streamDeck.settings.getGlobalSettings<JsonObject>();
  const stored = await Promise.race([read, new Promise<null>((resolve) => setTimeout(() => resolve(null), START_READ_MS))]);
  if (stored !== null) {
    let settings = globalSettings(stored);
    if (settings.obsToken === null) {
      // One token per install for the Phase 2 OBS page (R-LNK-2), kept in the plugin's settings.
      settings = { ...settings, obsToken: newObsToken() };
      await streamDeck.settings.setGlobalSettings({ ...stored, obsToken: settings.obsToken });
    }
    // apply() applies the stored Language choice too, so a fixed language is drawn from the start (R-LANG-1).
    await apply(settings);
  } else {
    // No answer in time. Never write a whole object holding only the token: Stream Deck would replace every stored key
    // with it (R-LANG-8). Keep a token in memory; when the stored settings arrive they are repaired with it and written back.
    log.warn("global settings not read at start-up; going on with what is known");
    await apply(current.obsToken === null ? { ...current, obsToken: newObsToken() } : current);
    void read.then((late) => {
      if (settingsSent) return; // the handler already took these or newer settings, repaired
      const lateObject: JsonObject = late && typeof late === "object" && !Array.isArray(late) ? late : {};
      const { settings: repaired, changed } = repairPageWrite(lateObject, current, newObsToken);
      if (changed) void streamDeck.settings.setGlobalSettings(repaired).catch(() => undefined);
      void apply(globalSettings(repaired));
    }).catch(() => undefined);
  }
  // Only now, with the settings and an OBS token applied, may the server start.
  startupDone = true;
  settled();
});
