// SPDX-License-Identifier: GPL-2.0-or-later
/**
 * Every word Fadester for OBS draws on a key, dial or the Neo Info Bar, and its
 * status and error sentences, by key (R-I18N-1, R-I18N-2). English is built in;
 * the language files at the plugin root (`<lang>.json`, `Localization`) hold the
 * other languages. Keys have no dots; values are templates with `{name}`
 * placeholders, filled by `t()` and never by concatenation.
 */
import {
  SHARED_EN,
  TextParams,
  addEnglishStrings,
  fillTemplate,
  templatePlaceholders
} from "../../packages/streamdeck-fadester-shared/src/i18n.js";

const PLUGIN_EN = {
  mixAll: "All OBS mixer inputs",
  mixDisabled: "Whole mix is off",
  mixOffline: "Companion offline",
  mixConflict: "Two mix providers are answering",
  mixFadeOut: "Fade out mix",
  mixRestore: "Restore mix",
  mixDb: "{db} dB",
  // Direct OBS client errors
  errorNoVolume: "OBS did not return a volume for '{input}'.",
  errorRoleUnavailable: "{role} is unavailable. Choose an OBS mixer input in the settings.",
  errorChooseInput: "Choose an existing OBS mixer input first.",
  errorConnectBeforeStudio: "Connect to OBS before preparing a Studio layout.",
  errorStudioNotEnabled: "OBS Studio Mode could not be enabled.",
  errorTakeUnconfirmed: "OBS did not put Preview on Program. Check Program in OBS.",
  errorTbarNeedsStudio: "Scene T-bar needs OBS Studio Mode.",
  errorSceneIndexUnavailableOne: "Scene {n} is unavailable; OBS has {count} scene.",
  errorSceneIndexUnavailableMany: "Scene {n} is unavailable; OBS has {count} scenes.",
  errorChooseScene: "Choose an existing OBS scene first.",
  errorPreviewNeedsStudio: "Preview selection needs OBS Studio Mode.",
  errorNoCutTransition: "OBS did not provide its Cut transition. Refresh the OBS lists.",
  errorCurrentPreviewNeedsStudio: "Current Preview needs OBS Studio Mode. Choose a fixed scene, Next scene, or Previous scene in regular mode.",
  errorControlChanged: "OBS connection or scene collection changed. Try the control again.",
  // Playlister transport errors (the first is also the unbound key's word)
  errorMediaChoose: "Choose a Playlister",
  errorMediaMissing: "The chosen Playlister is not in OBS now.",
  errorMediaWrongKind: "'{input}' is not a Playlister source.",
  errorMediaUnsupported: "OBS WebSocket has no media control here. Update OBS.",
  errorMediaBusy: "Playlister is busy; wait for the queued presses.",
  errorMediaPending: "Play or pause is still pending.",
  errorMediaChanging: "Playlister is opening media; try again.",
  errorMediaAmbiguous: "Playlister state is unclear; press Stop first.",
  // OBS Filter controls (PLAN.md 10)
  errorFilterChoose: "Choose a source and a filter first.",
  // Why an OBS Filter control cannot write now (problem lines and press errors)
  filterMissing: "Filter not found",
  filterWrongKind: "Filter kind changed",
  filterDenied: "Not writable here",
  filterNeedsRange: "Set a range first",
  filterOwnedModulator: "Driven by {filter}",
  filterOwnedFader: "Driven by its fader",
  filterNoValue: "No value in OBS yet",
  filterLatched: "Restore visuals first",
  filterOutOfRange: "Out of range",
  // Visual Panic keys (Visual Sidechain's Panic and Restore visuals)
  vpPanic: "PANIC",
  vpPanicSent: "PANIC SENT",
  vpPanicHint: "Strobe and flash off",
  vpLatchedHint: "Hold Restore visuals",
  vpRestore: "Restore visuals",
  vpHoldSeconds: "Hold {s} s",
  vpHolding: "Keep holding",
  vpNotLoaded: "Needs Midi Fadester",
  // Visual Sidechain Meter (P1-3)
  vmTitle: "VS meter",
  vmOpTap: "Tap tempo",
  vmOpLock: "Lock BPM",
  vmOpResync: "Beat 1",
  vmNoAudio: "NO AUDIO",
  vmPanic: "PANIC",
  vmNotLoaded: "NOT LOADED",
  vmBeatCount: "Beat {beat}/4",
  vmLocked: "Locked",
  vmUnlocked: "Auto BPM",
  vmHintTap: "Tap · hold locks",
  vmHintResync: "Press: beat 1",
  vmDialHint: "Push: {op} · Turn: BPM",
  vmDialHintNoTurn: "Push: {op}",
  infobarVsActive: "{bpm} BPM · Beat {beat}/4",
  infobarVsLocked: "{bpm} BPM [LOCK] · Beat {beat}/4",
  // Tape Deck (P1-6)
  tdTitle: "Tape Deck",
  tdOpPlayPause: "Play / pause",
  tdOpCue: "Cue to start",
  tdOpNormal: "Normal speed",
  tdOpSpeedUp: "Speed up",
  tdOpSpeedDown: "Speed down",
  tdNoDeck: "NO DECK",
  tdChooseDeck: "Choose a deck",
  tdNeedsUpdate: "Update Midi Fadester",
  tdErrorNoDeck: "No Tape Deck in OBS.",
  tdDialHint: "Push: {op} · Turn: speed",
  // OBS Filter keys and dials
  filterChoose: "Choose a filter",
  // An unbound VJ-rig control: its translated name, then the slot its shipped caption names ("Effect mix B", "Opacity A").
  filterSlotTitle: "{name} {slot}",
  filterReading: "Reading OBS…",
  filterOn: "ON",
  filterOff: "OFF",
  filterOpLook: "Filter on/off",
  filterOpSet: "Set value",
  filterOpStepUp: "{setting} up",
  filterOpStepDown: "{setting} down",
  filterSetTo: "To {value} in {s} s",
  filterSettingEffectMix: "Effect mix",
  filterSettingReactivity: "Reactivity",
  filterSettingOpacity: "Opacity",
  filterSettingModAmount: "Mod {n} amount",
  filterSettingNone: "No setting",
  filterPressDrop: "Press: drop and return",
  filterPressToggle: "Press: filter on/off",
  filterGlideCancelled: "Glide cancelled",
  filterChooseSetting: "Choose a setting",
  // Playlister transport key (operation words are the titles; the state words the subtitle)
  plOpPrevious: "Previous",
  plOpNext: "Next",
  plOpPlayPause: "Play / pause",
  plOpStop: "Stop",
  plOpRestart: "Restart",
  plOpStatus: "Status",
  plMissing: "Playlister missing",
  plNotInstalled: "Install Playlister",
  plWrongKind: "Not a Playlister",
  plUnsupported: "Update OBS",
  mediaStateNone: "Empty",
  mediaStatePlaying: "Playing",
  mediaStateOpening: "Opening",
  mediaStateBuffering: "Buffering",
  mediaStatePaused: "Paused",
  mediaStateStopped: "Stopped",
  mediaStateEnded: "Ended",
  mediaStateError: "Error",
  mediaStateUnknown: "Unknown",
  mediaTime: "{state} {cursor}/{duration}",
  mediaPendingPlay: "Play sent",
  mediaPendingPause: "Pause sent",
  mediaUnconfirmed: "Sent, unconfirmed",
  mediaBusy: "Busy",
  // Source & Layer controller errors
  layerErrorConnectAndChoose: "Connect OBS and choose a source.",
  layerErrorCollectionChanging: "OBS scene collection is changing. Try again.",
  layerErrorConnectionChanged: "OBS connection changed. Choose the source again.",
  layerErrorChanged: "OBS connection or scene collection changed. Try again.",
  layerErrorSourceGone: "The selected source is no longer in this scene.",
  layerErrorSourceGoneChoose: "The selected source is no longer in this scene. Choose it again.",
  layerErrorNotConnected: "OBS is not connected.",
  layerErrorChooseScene: "Choose an OBS scene first.",
  layerErrorFixedNeedsScene: "A fixed source must be bound to a specific scene. Choose the scene again.",
  layerErrorEnableReorder: "Enable layer reordering for this creative control first.",
  layerErrorNoSources: "This scene has no sources to control.",
  layerErrorLoad: "Could not load OBS sources.",
  // OBS blend modes (OBS's own terms)
  blendNormal: "Normal",
  blendAdditive: "Additive",
  blendSubtract: "Subtract",
  blendScreen: "Screen",
  blendMultiply: "Multiply",
  blendLighten: "Lighten",
  blendDarken: "Darken",
  sourceFallback: "Source",
  // Automatic targets
  sceneAutomatic: "Scene {n} (automatic)",
  audioMain: "Main audio",
  audioMainAutomatic: "Main audio (automatic)",
  audioMic: "Microphone",
  audioMicAutomatic: "Microphone (automatic)",
  audioAux: "Aux audio",
  audioAuxAutomatic: "Aux audio (automatic)",
  audioInput: "Audio input {n}",
  audioInputAutomatic: "Audio input {n} (automatic)",
  // Scene & Transition key
  sceneTargetTakePreview: "Preview to Program",
  sceneTargetNext: "Next scene",
  sceneTargetPrevious: "Previous scene",
  sceneTargetRandom: "Random scene",
  sceneControlFailed: "OBS scene control failed.",
  sceneEnableStudio: "Enable Studio Mode",
  sceneUnavailable: "Scene unavailable",
  sceneTitleFallback: "Scene",
  sceneOpPreview: "Preview",
  sceneOpCut: "Cut",
  sceneOpTransition: "Transition",
  sceneRoleIndex: "Scene {n}",
  sceneRoleNext: "Next",
  sceneRolePrevious: "Previous",
  sceneRoleRandom: "Random",
  sceneRoleTake: "To Program",
  sceneSubtitle: "{role} · {operation}",
  // OBS Fade key
  fadeTitle: "Audio Fade",
  fadeUpNow: "Up now",
  fadeDownNow: "Down now",
  fadeUpSeconds: "Up {s}s",
  fadeDownSeconds: "Down {s}s",
  fadeUpBeats: "Up {n} beats",
  fadeDownBeats: "Down {n} beats",
  quantizeArmed: "ARMED",
  quantizeNoTempo: "NO TEMPO",
  quantizeCancelled: "CANCELLED",
  roleUnavailable: "{role} unavailable",
  audioInputUnavailable: "Audio input unavailable",
  // OBS Fader dial
  faderDefault: "OBS fader",
  pressNextBlend: "Press: next blend",
  pressPreviousBlend: "Press: previous blend",
  pressNormalBlend: "Press: Normal blend",
  pressShowHide: "Press: show / hide",
  pressBlendTake: "Press: blend, then to Program",
  pressDisabled: "Press disabled",
  // Direct renderer
  dialChooseControl: "Choose OBS control",
  dialOpenInspector: "Open its settings",
  obsNotConnected: "OBS not connected",
  studioModeOff: "Studio Mode is off",
  mixerLiveScene: "Program",
  mixerChoosePreview: "Choose Preview",
  mixerTurnOnStudio: "Turn on OBS Studio Mode",
  mixerChooseDifferent: "Choose a different Preview",
  mixerAutoQueue: "Turn to fade · auto-queues Preview",
  mixerPressTake: "Press: Preview to Program",
  mixerLive: "PROGRAM",
  mixerNext: "PREVIEW",
  keyDefaultTitle: "OBS",
  keyChooseAction: "Not set up",
  keyOpenInspector: "Open its settings",
  keyReady: "Ready",
  // Source & Layer key and dial
  layerOpNextSource: "Next source",
  layerOpPreviousSource: "Previous source",
  layerOpUp: "Layer up",
  layerOpDown: "Layer down",
  layerOpShowHide: "Show / hide",
  layerOpNextBlend: "Next blend",
  layerOpPreviousBlend: "Previous blend",
  layerOpNormalBlend: "Normal blend",
  layerControlFailed: "OBS control failed.",
  layerConnectObs: "Connect OBS",
  layerChooseScene: "Choose a scene",
  layerLoading: "Loading sources…",
  layerFixedUnavailable: "Fixed source unavailable",
  layerChooseSource: "Choose a source",
  layerNoSources: "No sources in scene",
  layerShown: "Shown",
  layerHidden: "Hidden",
  layerKeySubtitle: "{state} · {source}",
  layerBlendMode: "Blend: {mode}",
  layerTurnReorder: "Turn: reorder layers",
  layerReorderDisabled: "Reorder is disabled",
  layerPosition: "{i} / {n} · {state}",
  layerRoleLive: "PROGRAM",
  layerRolePreview: "PREVIEW",
  layerRoleScene: "SCENE",
  layerHeader: "{role}: {scene}",
  layerHeaderNone: "OBS SOURCES",
  layerFooterConnect: "Connect OBS to control",
  layerFooterChooseScene: "Choose scene in settings",
  layerFooterWaiting: "Waiting for OBS sources",
  layerFooterAddSources: "Add sources in OBS",
  layerFooterBrowse: "Turn to browse sources",
  layerFooterChooseSource: "Choose source in settings",
  layerFooterSelectOnDeck: "Select a source on the deck",
  // OBS Scene Info Bar (Stream Deck Neo)
  infobarDisconnected: "OBS disconnected",
  infobarConnected: "OBS connected",
  infobarLive: "PROGRAM  {scene}",
  infobarPreview: "PREVIEW  {scene}",
  infobarNoScene: "—",
  infobarUnavailable: "Unavailable",
  infobarStudioOff: "Studio Mode off",
  // Press a key to open OBS when it isn't running (src/obs/press-to-open.ts): the deck's words, then the settings
  // pages' status sentences. The two sentences that name the switch quote its label (pi.openObsLabel) and the
  // OBS connection heading (pi.connHeading) exactly, in every language.
  ptoPressToOpen: "Press to open OBS",
  ptoNotRunning: "OBS isn't running",
  ptoStarting: "Starting OBS…",
  ptoNotFound: "OBS not found",
  ptoOpenFailed: "Couldn't open OBS",
  // The same, for the 18 px state line of the meter and Tape Deck dials: shorter only where a language needs it.
  ptoOpenFailedShort: "Couldn't open OBS",
  ptoSentencePress: "OBS isn't running. Press a Fadester for OBS key or dial to open it.",
  ptoSentenceStarting: "Starting OBS… The keys work again as soon as OBS answers.",
  ptoSentenceNotFound: "OBS was not found on this computer. Install OBS Studio from obsproject.com, then press a key again. A portable OBS, or one in another folder, can't be opened from a key: start it yourself, or untick “Press a key to open OBS when it isn't running” under “OBS connection” on this page. If the page has a Fadester for OBS line at its foot, open it first.",
  ptoSentenceOpenFailed: "OBS could not be opened. Start OBS yourself; the keys connect by themselves. To stop trying, untick “Press a key to open OBS when it isn't running” under “OBS connection” on this page. If the page has a Fadester for OBS line at its foot, open it first.",
  ptoSentenceNotAnswering: "OBS is running but does not answer yet. If OBS shows a window with a question, answer it: the keys connect by themselves. Otherwise, in OBS: Tools > WebSocket Server Settings > Enable WebSocket server.",
  // Midi Fadester dial hold labels and feature-detection gates (P1-5)
  holdCleanFx: "HOLD CLEAN FX",
  holdFinish: "HOLD FINISH",
  mfNeedsUpdate: "Update Midi Fadester",
  mfNeedsUpdateSentence: "Update Midi Fadester in OBS to use '{request}'.",
  vsNeedsUpdateSentence: "Update Midi Fadester in OBS (it includes Visual Sidechain) to use '{request}'.",
  // Texts the plugin sends to the property inspectors
  setupErrorStudio: "Press Turn on Studio Mode and open.",
  setupErrorFallback: "Could not prepare this OBS layout.",
  piChooseSlot: "Choose a slot first.",
  piEnabledNotApplied: "Midi Fadester did not apply the enabled state. Update Midi Fadester to a build that supports slot enable controls.",
  tierVerified: "Verified on hardware",
  tierBeta: "Beta, untested on hardware",
  tierCustom: "Custom",
  profileGeneric: "Generic MIDI (Custom)",
  modeUnassigned: "Not used",
  modeTbar: "Switch scenes (T-bar)",
  modeCrossfade: "Mix two layers",
  modeLayerOpacity: "Show or hide a layer",
  modeAudioVolume: "Volume",
  modeFilterParam: "Filter setting (FX)",
  curveDipFree: "Dip-free (picture never darkens)",
  curveFullCenter: "Full center",
  curveEqualPower: "Equal power",
  curveLinear: "Linear",
  curveCut: "Cut",
  layoutModeEither: "[Either Mode] {name}",
  layoutModeStudio: "[Studio Mode] {name}",
  layoutModeRegular: "[Regular Mode] {name}"
} as const;

/** The English table: the shared package's words and the plugin's. */
export const EN = { ...SHARED_EN, ...PLUGIN_EN } as const;

addEnglishStrings(PLUGIN_EN);

export type StringKey = keyof typeof EN;

/** Stream Deck's languages (`supportedLanguages`, @elgato/streamdeck 3.0.3). */
export const STREAM_DECK_LANGUAGES = ["en", "de", "es", "fr", "ja", "ko", "zh_CN", "zh_TW"] as const;

/**
 * The languages the plugin's own Language setting offers: Stream Deck's and
 * Dutch, Italian, Brazilian Portuguese, Russian and Turkish, which the app
 * cannot select (PLAN.md 11, R-LANG-1): thirteen, the suite's list. A fixed
 * choice must be one of these exactly.
 */
export const PLUGIN_LANGUAGES = [...STREAM_DECK_LANGUAGES, "nl", "it", "pt_BR", "ru", "tr"] as const;

export type PluginLanguage = (typeof PLUGIN_LANGUAGES)[number];

/**
 * Each language in its own word, as the Language choice lists it (never translated, D-L3). This and the two lists
 * above are the one place a language is added: the settings pages get them through the generated ui/i18n.js.
 */
export const LANGUAGE_NAMES: Readonly<Record<PluginLanguage, string>> = {
  en: "English",
  de: "Deutsch",
  es: "Español",
  fr: "Français",
  ja: "日本語",
  ko: "한국어",
  zh_CN: "简体中文",
  zh_TW: "繁體中文",
  nl: "Nederlands",
  it: "Italiano",
  pt_BR: "Português (Brasil)",
  ru: "Русский",
  tr: "Türkçe"
};

export type LanguageTable = Readonly<Record<string, unknown>>;

let activeLanguage = "en";
let activeTable: LanguageTable = {};
/** The active table's texts as `lookupText` chose them, by key: each is checked once per language, not on every draw. */
let activeTexts = new Map<string, string>();
/** Number formatters by language and digits (building one costs far more than a format call). */
const numberFormats = new Map<string, Intl.NumberFormat>();
const languageListeners = new Set<(language: string) => void>();

/**
 * Calls `listener` after each change of the active language's code (not when
 * the same code is set again). Returns the unsubscribe.
 */
export function onLanguageChanged(listener: (language: string) => void): () => void {
  languageListeners.add(listener);
  return () => {
    languageListeners.delete(listener);
  };
}

/**
 * Redraws every visible control, as a language change does, when words drawn on every control changed without one:
 * the press-to-open-obs state ("Press to open OBS", "Starting OBS…"). The listeners of `onLanguageChanged` are the
 * controls' redraws, so they are called with the language in use.
 */
export function redrawAllControls(): void {
  for (const listener of [...languageListeners]) {
    try {
      listener(activeLanguage);
    } catch {
      // One control's failed redraw does not stop the others.
    }
  }
}

/**
 * The text for a key in a table, or English: when the table has nothing, an
 * empty text, the key itself, or a text whose placeholders differ from
 * English's (a broken translation never reaches the deck).
 */
export function lookupText(table: LanguageTable, key: StringKey): string {
  const english: string = EN[key];
  const candidate = table[key];
  if (typeof candidate !== "string" || candidate.trim() === "" || candidate === key) return english;
  const expected = templatePlaceholders(english).join(",");
  return templatePlaceholders(candidate).join(",") === expected ? candidate : english;
}

/** The active language's text for `key`, placeholders filled. */
export function t(key: StringKey, params?: TextParams): string {
  let text = activeTexts.get(key);
  if (text === undefined) {
    text = lookupText(activeTable, key);
    activeTexts.set(key, text);
  }
  return fillTemplate(text, params);
}

/** The same translator, typed for the shared package (any key string). */
export function translate(key: string, params?: TextParams): string {
  return Object.hasOwn(EN, key) ? t(key as StringKey, params) : fillTemplate(key, params);
}

/** A translator over one language's table (the active table is not changed); English for what the table lacks, as t(). */
export function translatorFor(table: LanguageTable): (key: string, params?: TextParams) => string {
  return (key, params) => (Object.hasOwn(EN, key) ? fillTemplate(lookupText(table, key as StringKey), params) : fillTemplate(key, params));
}

/** One/many pair: `<base>One` for 1, `<base>Many` otherwise (R-I18N-3). */
export function tCount(base: "errorSceneIndexUnavailable", count: number, params?: TextParams): string {
  return t(count === 1 ? `${base}One` : `${base}Many`, { ...params, count });
}

/**
 * Sets the language. `table` is that language's `Localization` object (or
 * null); a missing or invalid table leaves English in place.
 */
export function setLanguage(language: string, table?: LanguageTable | null): void {
  const previous = activeLanguage;
  activeLanguage = language || "en";
  activeTable = table && typeof table === "object" ? table : {};
  activeTexts = new Map();
  // Only a changed code redraws the deck (an equal one re-sends nothing, PLAN.md 11.1).
  if (activeLanguage === previous) return;
  for (const listener of [...languageListeners]) {
    try {
      listener(activeLanguage);
    } catch {
      // One control's failed redraw does not stop the others.
    }
  }
}

export function currentLanguage(): string {
  return activeLanguage;
}

/** BCP 47 tag for Intl (Stream Deck writes zh_CN). */
export function localeTag(language = activeLanguage): string {
  return language.replace("_", "-");
}

/** A display number in the active language ("1.5" in English, "1,5" in German). */
export function formatNumber(value: number, maximumFractionDigits = 2): string {
  try {
    const id = `${activeLanguage}|${maximumFractionDigits}`;
    let format = numberFormats.get(id);
    if (!format) {
      format = new Intl.NumberFormat(localeTag(), { maximumFractionDigits, useGrouping: false });
      numberFormats.set(id, format);
    }
    return format.format(value);
  } catch {
    return String(value);
  }
}
