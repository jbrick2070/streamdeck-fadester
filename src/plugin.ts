// SPDX-License-Identifier: GPL-2.0-or-later
import streamDeck, { type Device } from "@elgato/streamdeck";
import type { JsonObject } from "@elgato/utils";
import { fileURLToPath } from "node:url";
import { isRunningInOpenDeck, provisionOpenDeckStarter } from "./opendeck/starter.js";
import { FadesterClient } from "./obs/fadester-client.js";
import { DirectObsClient } from "./obs/direct-obs-client.js";
import { savedObsPasswordFor, savedObsServerFor } from "../packages/streamdeck-fadester-shared/src/obs/obs-websocket-config.js";
import { FadesterStore } from "./state/fadester-store.js";
import { FaderDialAction } from "./actions/fader-dial.js";
import { AutoFadeKeyAction } from "./actions/auto-fade-key.js";
import { ObsFaderDialAction } from "./actions/obs-fader-dial.js";
import { ObsFadeKeyAction } from "./actions/obs-fade-key.js";
import { ObsSceneTransitionKeyAction } from "./actions/obs-scene-transition-key.js";
import { LayerController } from "./control/layer-controller.js";
import { ObsLayerControlAction } from "./actions/obs-layer-control.js";
import { ObsNeoInfobarAction } from "./actions/obs-neo-infobar.js";
import { PlaylisterTransportKeyAction } from "./actions/playlister-transport-key.js";
import { FilterController } from "./control/filter-controller.js";
import { VisualSafety } from "./control/visual-safety.js";
import { VisualSignals } from "./control/visual-signals.js";
import { TapeDecks } from "./control/tape-decks.js";
import { PlaylisterNowNext } from "./control/playlister-now-next.js";
import { ObsFilterControlAction } from "./actions/obs-filter-control.js";
import { VisualPanicKeyAction } from "./actions/visual-panic-key.js";
import { VisualMeterAction } from "./actions/visual-meter.js";
import { TapeDeckAction } from "./actions/tape-deck-control.js";
import {
  PiIncomingMessage,
  PropertyInspectorBridge
} from "./pi/pi-bridge.js";
import { DirectObsPropertyInspectorBridge } from "./pi/direct-obs-bridge.js";
import { presenceAppForPlugin, startPluginPresence } from "./obs/presence.js";
import { pluginVersion } from "./pi/plugin-version.js";
import { vjsterPortFrom } from "./obs/setup-checklist.js";
import { profilePathForSlug } from "./types/layouts.js";
import {
  DEFAULT_GLOBAL_SETTINGS,
  FadesterGlobalSettings,
  pressToOpenObsSetting
} from "./types/settings.js";
import { useStreamDeckLanguage } from "./i18n/load.js";
import { LanguageChoiceController } from "./i18n/language-choice.js";
import { GlobalSettingsStore, START_READ_TIMEOUT_MS, connectionSaver } from "./settings/global-store.js";
import { PressToOpenSettingController } from "./settings/press-to-open-setting.js";
import { UpdateChecker, fetchLatestRelease } from "./update/update-check.js";
import { pressToOpenObs } from "./obs/press-to-open.js";
import { probeObsProcess } from "./obs/obs-process.js";
import { createObsLauncher } from "./obs/obs-launcher.js";
import { redrawAllControls } from "./i18n/strings.js";

// Stream Deck's language, read once before any control draws (PLAN.md 8.4; 8.7 checks a language change).
// Automatic draws never wait; a fixed choice applies when the stored settings are read (PLAN.md 11.1).
let appLanguage: unknown = "en";
try {
  appLanguage = streamDeck.info.application.language;
  useStreamDeckLanguage(appLanguage);
} catch {
  useStreamDeckLanguage("en");
}
// The two Midi Fadester settings pages follow the Language choice like every other page (R-LANG-3, PLAN.md step L.6):
// what the plugin sends them is worded by the plugin's own translator, and they take the resolved language from the
// state broadcast (ui/pi-common.js).

// Every global settings write goes through this one queue, so no save loses another's key (RL-1).
const settingsStore = new GlobalSettingsStore({
  getGlobalSettings: () => streamDeck.settings.getGlobalSettings<FadesterGlobalSettings>(),
  setGlobalSettings: (settings) => streamDeck.settings.setGlobalSettings(settings)
}, START_READ_TIMEOUT_MS, (message) => streamDeck.logger.warn(message));

// With no password typed, both clients sign in with the one OBS saved on this computer, as Fadester Companion does.
// OBS's own saved port and "Enable WebSocket server" tick are read the same way: the status then names the step that is
// missing, and a port changed in OBS is followed without typing it here.
const readSavedPassword = (host: string, port: number): string => savedObsPasswordFor(host, port);
const readSavedServer = (host: string): ReturnType<typeof savedObsServerFor> => savedObsServerFor(host);
const enhancedClient = new FadesterClient(DEFAULT_GLOBAL_SETTINGS, { readSavedPassword, readSavedServer });
const store = new FadesterStore(enhancedClient);
// The T-bar route's sign-in hello (Midi Fadester's `presence`) names this app as presence does: "opendeck" inside
// OpenDeck, "streamdeck" in the Stream Deck app. `pluginDir` is read on connect, after this file has run.
const directClient = new DirectObsClient(DEFAULT_GLOBAL_SETTINGS, {
  readSavedPassword,
  readSavedServer,
  tbarHelloApp: () => presenceAppForPlugin(isRunningInOpenDeck(pluginDir)),
  tbarHelloVersion: pluginVersion
});
directClient.on("tbarTurnIgnored", (reason: string) => streamDeck.logger.info(`T-bar dial: ${reason}`));
// One line per connection: which way the T-bar dial reaches OBS's T-bar.
directClient.on("tbarRoute", (route: string) => streamDeck.logger.info(`T-bar route: ${
  route === "vendor" ? "Midi Fadester" : route === "off" ? "off (Midi Fadester did not answer)" : "accessibility / obs-websocket"}`));
const layers = new LayerController(directClient);
// The VJ rig (PLAN.md 10): one filter controller and one panic latch for every control.
const filters = new FilterController(directClient);
const visualSafety = new VisualSafety(directClient, filters);
const visualSignals = new VisualSignals(directClient, visualSafety);
const tapeDecks = new TapeDecks(directClient);
// What each Playlister plays now and next, for the Playlister transport keys.
const playlisterNowNext = new PlaylisterNowNext(directClient);

// The Language setting (PLAN.md 11.1): a change redraws every visible control and refills the pages.
const languageChoice = new LanguageChoiceController({
  store: settingsStore,
  appLanguage,
  broadcast() {
    bridge.broadcast();
    directBridge.broadcast();
  },
  log: (message) => streamDeck.logger.warn(message)
});

// Press a key to open OBS when it isn't running (src/obs/press-to-open.ts): one coordinator for both clients and every
// action. It stays inactive until the stored settings are known (a stored opt-out is never ignored), for OBS on another
// computer, and on systems other than Windows and macOS. A change of its state redraws every control and refills the
// pages.
pressToOpenObs.configure({
  links: [directClient, enhancedClient],
  launcher: createObsLauncher(),
  probe: () => probeObsProcess(),
  settingsKnown: () => settingsStore.isKnown(),
  switchOn: () => pressToOpenObsSetting(settingsStore.snapshot()),
  platform: process.platform,
  log: (message) => streamDeck.logger.info(message)
});
pressToOpenObs.onChange(() => {
  redrawAllControls();
  bridge.broadcast();
  directBridge.broadcast();
});
const pressToOpenSetting = new PressToOpenSettingController({
  store: settingsStore,
  changed: () => pressToOpenObs.settingsChanged(),
  broadcast() {
    bridge.broadcast();
    directBridge.broadcast();
  },
  log: (message) => streamDeck.logger.warn(message)
});

const updates = new UpdateChecker({
  store: settingsStore,
  ownVersion: pluginVersion,
  fetchLatest: (signal) => fetchLatestRelease(fetch, pluginVersion(), signal),
  nowSeconds: () => Math.floor(Date.now() / 1000),
  changed() {
    bridge.broadcast();
    directBridge.broadcast();
  },
  log: (message) => streamDeck.logger.info(message)
});

// The pages' connection saves go through the store's queue; the enhanced client is kept in sync
// too, should the operator later add an enhanced action.
const persistSharedConnection = connectionSaver(settingsStore, [enhancedClient, directClient]);
// A connection save may move OBS to another computer (the press-to-open prompt goes) or back to this one (the process
// check starts): the coordinator is told after every one, also one Stream Deck refused. Stream Deck sends the plugin
// no echo of its own save, and a new host does not always change the status.
const persistConnection = async (settings: FadesterGlobalSettings): Promise<void> => {
  try {
    await persistSharedConnection(settings);
  } finally {
    pressToOpenObs.settingsChanged();
  }
};

// bin/fadester.js runs inside the installed suite, including after the launcher restarts this child.
const pluginDir = fileURLToPath(new URL("../", import.meta.url));
const openDeckStarters = new Map<string, string>();

// Presence (onboarding step 6): the OBS connection in use tells Midi Fadester every 5 s that Fadester for OBS is there,
// as "opendeck" inside OpenDeck and "streamdeck" in the Stream Deck app (looked at again on each connect). Quiet:
// replies and failures are ignored.
startPluginPresence(directClient, enhancedClient, pluginDir);

const bridge = new PropertyInspectorBridge(store, enhancedClient, {
  sendToPropertyInspector(payload) {
    if (!streamDeck.ui.action) {
      return;
    }
    void streamDeck.ui.sendToPropertyInspector(payload as JsonObject);
  },
  persistGlobalSettings: persistConnection,
  getLanguage: () => languageChoice.state(),
  isOpenDeck: () => isRunningInOpenDeck(pluginDir),
  getUpdate: () => updates.pageState()
});

const directBridge = new DirectObsPropertyInspectorBridge(directClient, {
  sendToPropertyInspector(payload) {
    if (!streamDeck.ui.action) {
      return;
    }
    void streamDeck.ui.sendToPropertyInspector(payload as JsonObject);
  },
  isInspectorOpen: () => Boolean(streamDeck.ui.action),
  persistGlobalSettings: persistConnection,
  getLanguage: () => languageChoice.state(),
  getUpdate: () => updates.pageState(),
  // The setup checklist probes the port VJster is set to (the suite shows it to Fadester, src/suite/mux.ts).
  getVjsterPort: () => vjsterPortFrom(settingsStore.snapshot()),
  getDeviceType: () => streamDeck.ui.action?.device.type,
  isOpenDeck: () => isRunningInOpenDeck(pluginDir),
  getOpenDeckStarter() {
    if (!isRunningInOpenDeck(pluginDir)) return undefined;
    const device = streamDeck.ui.action?.device;
    return { profileName: device ? openDeckStarters.get(device.id) ?? null : null };
  },
  async activateLayout(slug) {
    const device = streamDeck.ui.action?.device;
    if (device) await streamDeck.profiles.switchToProfile(device.id, profilePathForSlug(slug));
  }
}, layers, tapeDecks, visualSignals);

// The start-up read answered after its time limit: both clients started on the default address with no password.
// They take the stored connection now, and the pages are told.
settingsStore.onLateRead = (settings) => {
  enhancedClient.updateSettings(settings);
  directClient.updateSettings(settings);
  languageChoice.settingsReceived();
  pressToOpenObs.settingsChanged();
  updates.maybeCheck();
  bridge.broadcast();
  directBridge.broadcast();
};

streamDeck.settings.onDidReceiveGlobalSettings<FadesterGlobalSettings>((ev) => {
  settingsStore.replace(ev.settings);
  enhancedClient.updateSettings(ev.settings);
  directClient.updateSettings(ev.settings);
  languageChoice.settingsReceived();
  pressToOpenObs.settingsChanged();
  updates.maybeCheck();
  bridge.broadcast();
  directBridge.broadcast();
});

// A control coming into view (a page or profile change, a new key) lists OBS's process at once, so a key that just
// appeared says what is true about OBS now (press-to-open.ts), not what the last slow refresh found.
streamDeck.actions.onWillAppear(() => pressToOpenObs.controlAppeared());

streamDeck.ui.onDidAppear(() => {
  updates.maybeCheck();
  bridge.broadcast();
  directBridge.broadcast();
});

streamDeck.ui.onSendToPlugin<JsonObject>((ev) => {
  void (async () => {
    const payload = ev.payload as PiIncomingMessage;
    if (await languageChoice.handleMessage(payload)) {
      return;
    }
    if (await pressToOpenSetting.handleMessage(payload)) {
      return;
    }
    if (await updates.handleMessage(payload)) {
      return;
    }
    if (await directBridge.handleMessage(payload)) {
      return;
    }
    await bridge.handleMessage(payload);
  })().catch((error: unknown) => {
    // A page's message that fails (a save Stream Deck refuses, most often) must not end the plugin's process.
    streamDeck.logger.warn(`A settings page message failed: ${error instanceof Error ? error.message : String(error)}`);
  });
});

streamDeck.actions.registerAction(new FaderDialAction(store));
streamDeck.actions.registerAction(new AutoFadeKeyAction(store, visualSignals));
streamDeck.actions.registerAction(new ObsFaderDialAction(directClient, layers));
streamDeck.actions.registerAction(new ObsFadeKeyAction(directClient, visualSignals));
streamDeck.actions.registerAction(new ObsSceneTransitionKeyAction(directClient, visualSignals));
streamDeck.actions.registerAction(new ObsLayerControlAction(layers));
streamDeck.actions.registerAction(new ObsNeoInfobarAction(directClient, visualSignals));
streamDeck.actions.registerAction(new PlaylisterTransportKeyAction(directClient, playlisterNowNext));
streamDeck.actions.registerAction(new ObsFilterControlAction(filters));
streamDeck.actions.registerAction(new VisualPanicKeyAction(visualSafety, directClient));
streamDeck.actions.registerAction(new VisualMeterAction(visualSignals, directClient));
streamDeck.actions.registerAction(new TapeDeckAction(tapeDecks, directClient));

function offerOpenDeckStarter(device: Pick<Device, "id" | "type" | "size">): void {
  openDeckStarters.delete(device.id);
  try {
    const result = provisionOpenDeckStarter({
      pluginDir, deviceId: device.id, deviceType: device.type,
      rows: device.size.rows, columns: device.size.columns
    });
    if (result.status !== "skipped") openDeckStarters.set(device.id, result.name);
  } catch (error) {
    streamDeck.logger.warn("Could not prepare the OpenDeck starter profile", error);
  }
}
// A fresh OpenDeck install can create its profiles directory only when its first device connects.
streamDeck.devices.onDeviceDidConnect(({ device }) => offerOpenDeckStarter(device));
streamDeck.devices.onDeviceDidDisconnect(({ device }) => {
  if (device) openDeckStarters.delete(device.id);
});

void streamDeck.connect().then(async () => {
  // The SDK's registration list also includes devices that have not emitted deviceDidConnect.
  for (const device of streamDeck.devices) offerOpenDeckStarter(device);
  const globalSettings = await settingsStore.start();
  enhancedClient.updateSettings(globalSettings);
  directClient.updateSettings(globalSettings);
  await languageChoice.start();
  directClient.start();
  // The stored settings are known now (or the read gave up: then the switch waits for them, see onLateRead).
  pressToOpenObs.settingsChanged();
  updates.maybeCheck();
});
