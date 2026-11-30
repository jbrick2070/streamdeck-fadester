// SPDX-License-Identifier: GPL-2.0-or-later
// The Language section of the direct settings pages (PLAN.md 11.3, step L.2; R-LANG-3, R-LANG-4).
// Each test runs a whole shipped page, i18n.js and direct-pi.js included, in a vm with a small DOM. This executes the shipped
// ui/direct-pi.js itself, the switch "Press a key to open OBS when it isn't running" included (see its describe at the end).
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { createContext, runInContext } from "node:vm";
import { describe, expect, it } from "vitest";
import { PLUGIN_LANGUAGES } from "../src/i18n/strings.js";
import { MiniDocument, MiniElement, documentFromPage } from "./helpers/mini-dom.js";
import { PLUGIN_DIR, readLanguageFile } from "./helpers/languages.js";

const UI = join(PLUGIN_DIR, "ui");
const DIRECT_PAGES = readdirSync(UI).filter((name) => name.endsWith(".html")
  && /<script src="direct-pi\.js"><\/script>/.test(readFileSync(join(UI, name), "utf8")));
const MEMORY_KEY = "fadester:resolvedLanguage";
const ENDONYMS = ["English", "Deutsch", "Español", "Français", "日本語", "한국어", "简体中文", "繁體中文", "Nederlands", "Italiano", "Português (Brasil)", "Русский", "Türkçe"];
const en = readLanguageFile("en").Localization.pi as Record<string, string>;
const de = readLanguageFile("de").Localization.pi as Record<string, string>;
const nl = readLanguageFile("nl").Localization.pi as Record<string, string>;

class FakeSocket {
  public static readonly OPEN = 1;
  public readyState = 1;
  public readonly sent: Array<Record<string, unknown>> = [];
  public onopen?: () => void;
  public onmessage?: (event: { data: string }) => void;
  public constructor(public readonly url: string) { sockets.push(this); }
  public send(data: string): void { this.sent.push(JSON.parse(data) as Record<string, unknown>); }
}
let sockets: FakeSocket[] = [];

interface PageOptions {
  appLanguage?: string;
  memory?: Record<string, string>;
  storageThrows?: boolean;
  settings?: Record<string, unknown>;
}

/** Opens a shipped direct page as Stream Deck does: scripts in page order, then the socket handshake. */
function openPage(page: string, options: PageOptions = {}) {
  const html = readFileSync(join(UI, page), "utf8");
  const document: MiniDocument = documentFromPage(html);
  const memory = new Map(Object.entries(options.memory ?? {}));
  const localStorage = options.storageThrows
    ? { getItem: () => { throw new Error("blocked"); }, setItem: () => { throw new Error("blocked"); } }
    : { getItem: (key: string) => memory.get(key) ?? null, setItem: (key: string, value: string) => { memory.set(key, String(value)); } };
  // The page's timers, run by the test when it says so.
  const timers = new Map<number, () => void>();
  let nextTimer = 1;
  const setTimeout = (fn: () => void): number => { timers.set(nextTimer, fn); return nextTimer++; };
  const clearTimeout = (id: number): void => { timers.delete(id); };
  const context: Record<string, unknown> = { document, WebSocket: FakeSocket, console, localStorage, setTimeout, clearTimeout };
  context.window = context;
  createContext(context);
  sockets = [];
  for (const [, src, inline] of html.matchAll(/<script(?: src="([^"]+)")?>([\s\S]*?)<\/script>/g)) {
    runInContext(src ? readFileSync(join(UI, src), "utf8") : inline, context, { filename: src ?? `${page} (inline)` });
  }
  const connect = context.connectElgatoStreamDeckSocket as (...args: string[]) => void;
  const action = `io.github.jbrick2070.fadester-for-obs.${page.replace(/\.html$/, "")}`;
  connect("28196", "pi-uuid", "registerPropertyInspector",
    JSON.stringify({ application: { language: options.appLanguage ?? "en" } }),
    JSON.stringify({ action, payload: { settings: options.settings ?? {}, controller: "Keypad" } }));
  const socket = sockets[0];
  socket.onopen?.();
  const byId = (id: string): MiniElement => {
    const element = document.getElementById(id);
    if (!element) throw new Error(`${page}: no #${id}`);
    return element;
  };
  return {
    document, socket, memory, byId,
    /** Runs every timer the page has waiting. */
    runTimers(): void {
      const due = [...timers.values()];
      timers.clear();
      for (const fn of due) fn();
    },
    i18n: context.FadesterI18n as { language(): string; t(key: string): string },
    /** A message from the plugin, as Stream Deck relays it. */
    receive(payload: Record<string, unknown>): void {
      socket.onmessage?.({ data: JSON.stringify({ event: "sendToPropertyInspector", payload }) });
    },
    toPlugin: () => socket.sent.filter((message) => message.event === "sendToPlugin").map((message) => message.payload as Record<string, unknown>)
  };
}

/** A `directObsState` as `DirectObsPropertyInspectorBridge.broadcast` sends it. */
function state(language: { choice: unknown; resolved: unknown } | undefined, extra: Record<string, unknown> = {}) {
  return {
    event: "directObsState",
    status: { kind: "connected", sentence: "Connected", cellReason: "", obsVersion: "33.0.0" },
    connection: { host: "127.0.0.1", port: 4455, passwordSet: true },
    catalog: { inputVolumes: { Mic: 1 }, studioMode: false },
    automaticInputs: { __audio_main__: "Desktop Audio", __audio_mic__: "Mic", __audio_aux__: "", __audio_input_2__: "" },
    filterCatalog: {}, filterEpoch: 0, layerScenes: {}, layouts: [],
    ...(language ? { language } : {}),
    ...extra
  };
}

it.each([
  ["obs-fade-key.html", "direct-fade-status", "obs-fade-duration-row"],
  ["obs-fader-dial.html", "direct-target-status", "obs-fader-step-row"]
])("shows owner availability and hides source-only settings for the whole mix on %s", (file, banner, row) => {
  const page = openPage(file, { settings: { target: "all_inputs" } });
  for (const [availability, key] of [["offline", "mixOffline"], ["disabled", "mixDisabled"], ["ready", "mixHint"]]) {
    page.receive(state({ choice: "de", resolved: "de" }, { wholeMix: { availability, db: -6 } }));
    expect(page.byId(banner).textContent).toBe(de[key]);
    expect(page.byId(row).style.display).toBe("none");
  }
  if (file === "obs-fade-key.html") {
    expect(page.byId("obs-fade-up").textContent).toBe(de.mixRestore);
    expect(page.byId("obs-fade-down").textContent).toBe(de.mixFadeOut);
  }
});

/**
 * Every English page text still shown that the target language (German unless
 * named) has its own word for: the elements' own text, placeholders and labels.
 * Values with placeholders never match, so this covers whole texts only.
 */
function englishLeft(document: MiniDocument, target: Record<string, string> = de): string[] {
  const english = new Set(Object.keys(en).filter((key) => target[key] && target[key] !== en[key]).map((key) => en[key]));
  const shown: string[] = [];
  for (const element of document.documentElement.descendants()) {
    if (element.tag === "script" || element.tag === "style") continue;
    const own = element.childNodes.filter((node) => !(node instanceof MiniElement)).map((node) => node.textContent).join("").trim();
    for (const text of [own, element.getAttribute("placeholder"), element.getAttribute("aria-label"), element.getAttribute("label")]) {
      if (text && english.has(text.trim())) shown.push(`${element.tag}#${element.id}: ${text.trim()}`);
    }
  }
  return shown;
}

/** The layout list: the operator clicks a card, and what the list shows. */
function choose(h: ReturnType<typeof openPage>, slug: string): void {
  h.byId(`direct-layout-${slug}`).onchange?.();
}
function chosen(h: ReturnType<typeof openPage>): string {
  return h.byId("direct-layout").dataset.value ?? "";
}
function listed(h: ReturnType<typeof openPage>): string[] {
  return h.byId("direct-layout").querySelectorAll("input").map((radio) => radio.value);
}
function card(h: ReturnType<typeof openPage>, slug: string): MiniElement {
  return h.byId(`direct-layout-${slug}`).parent!;
}
/** A card's texts as read: its name (with the badge), then each line under it. */
function cardTexts(h: ReturnType<typeof openPage>, slug: string): string[] {
  const text = card(h, slug).querySelectorAll("span").find((node) => node.className === "layout-text")!;
  return text.children.map((node) => node.textContent);
}

function headings(document: MiniDocument): string[] {
  return document.querySelectorAll("h3").map((heading) => heading.textContent);
}

describe("the direct pages' Language section (R-LANG-1, R-LANG-6)", () => {
  it("finds every direct page", () => {
    expect(DIRECT_PAGES.length).toBe(10);
  });

  it.each(DIRECT_PAGES)("%s has the section: Automatic, the thirteen by their own names, the note", (page) => {
    const h = openPage(page);
    const select = h.byId("direct-language");
    expect(select.tag).toBe("select");
    expect(select.options.map((option) => option.value)).toEqual(["auto", ...PLUGIN_LANGUAGES]);
    expect(select.options.map((option) => option.textContent)).toEqual([en.languageAuto, ...ENDONYMS]);
    expect(select.value).toBe("auto");
    expect(h.byId("direct-language-note").textContent).toBe(en.languageNote);
    // Its own heading, plugin-wide, before the OBS connection.
    const all = headings(h.document);
    const language = all.indexOf(`${en.languageHeading} ${en.scopeAllControls}`);
    expect(language).toBeGreaterThanOrEqual(0);
    expect(language).toBeLessThan(all.indexOf(`${en.connHeading} ${en.scopeAllControls}`));
  });

  it("the endonyms are never translated", () => {
    const h = openPage("obs-fade-key.html");
    h.receive(state({ choice: "de", resolved: "de" }));
    // Since step L.4 German has its own Automatic text.
    expect(de.languageAuto).toBe("Automatisch (Sprache von Stream Deck)");
    expect(h.byId("direct-language").options.map((option) => option.textContent)).toEqual([de.languageAuto, ...ENDONYMS]);
  });
});

describe("a Language change (R-LANG-4)", () => {
  it("is sent to the plugin, not written by the page", () => {
    const h = openPage("obs-fade-key.html");
    h.receive(state({ choice: "auto", resolved: "en" }));
    const before = h.socket.sent.length;
    const select = h.byId("direct-language");
    select.value = "nl";
    select.onchange?.();
    const sent = h.socket.sent.slice(before);
    expect(sent).toEqual([{ action: "io.github.jbrick2070.fadester-for-obs.obs-fade-key", event: "sendToPlugin", context: "pi-uuid",
      payload: { event: "setLanguageChoice", choice: "nl" } }]);
    // The page neither saves the choice in the control's settings nor in the global settings.
    expect(h.socket.sent.some((message) => message.event === "setSettings" || message.event === "setGlobalSettings")).toBe(false);
  });

  it("refills the open page in place when the plugin's broadcast brings another language", () => {
    const h = openPage("obs-fade-key.html", { settings: { inputName: "Gone" } });
    h.receive(state({ choice: "auto", resolved: "en" }));
    expect(h.byId("direct-conn-summary").textContent).toBe(en.connOtherComputer);
    expect(h.byId("direct-fade-status").textContent).toBe(en.fadeInputUnavailable);
    // The operator's page: a host typed but not yet saved (still focused), the layouts section opened,
    // the connection editor closed, and a result banner from an earlier action.
    const host = h.byId("direct-conn-host");
    host.value = "192.168.1.20";
    h.document.activeElement = host;
    const layouts = h.byId("direct-elgato-layouts");
    layouts.open = true;
    const editor = h.byId("direct-conn-editor");
    editor.open = false;
    h.byId("direct-studio-prepare").onclick?.();
    h.receive({ event: "directSetupResult", ok: true, requestId: h.toPlugin().at(-1)!.requestId });
    expect(h.byId("direct-setup-status").textContent).toBe(en.studioPrepared);
    h.byId("direct-studio-prepare").onclick?.();
    h.receive({ event: "directSetupResult", ok: false, error: en.setupDone, requestId: h.toPlugin().at(-1)!.requestId });
    expect(h.byId("direct-setup-status").textContent).toBe(en.setupDone);

    h.receive(state({ choice: "de", resolved: "de" }, { connection: { host: "127.0.0.1", port: 4455, passwordSet: true } }));

    expect(h.i18n.language()).toBe("de");
    expect(h.document.documentElement.lang).toBe("de");
    // Static texts.
    expect(headings(h.document)).toContain(`${de.connHeading} ${de.scopeAllControls}`);
    expect(headings(h.document)).toContain(`${de.fadeHeading} ${de.scopeThisKey}`);
    // Dynamic texts: the shared summary and hint, and the page's own banner.
    expect(h.byId("direct-conn-summary").textContent).toBe(de.connOtherComputer);
    expect(h.byId("direct-conn-hint").textContent).toBe(de.connHintSaved);
    expect(h.byId("direct-fade-status").textContent).toBe(de.fadeInputUnavailable);
    expect(h.byId("direct-conn-password").placeholder).toBe(de.passwordPlaceholderSaved);
    // What the operator was doing stays; the one-off banner goes.
    expect(host.value).toBe("192.168.1.20");
    expect(layouts.open).toBe(true);
    expect(editor.open).toBe(false);
    expect(h.byId("direct-setup-status").textContent).toBe("");
    expect(h.byId("direct-setup-status").style.display).toBe("none");
    expect(h.byId("direct-language").value).toBe("de");
  });

  it.each(DIRECT_PAGES)("%s refills every text, static and drawn, into German", (page) => {
    const h = openPage(page);
    h.receive(state({ choice: "auto", resolved: "en" }));
    // Not vacuous: the English page shows texts German translates.
    expect(englishLeft(h.document).length).toBeGreaterThan(0);
    h.receive(state({ choice: "de", resolved: "de" }));
    expect(englishLeft(h.document)).toEqual([]);
    expect(h.byId("direct-conn-summary").textContent).toBe(de.connOtherComputer);
    expect(h.byId("direct-conn-hint").textContent).toBe(de.connHintSaved);
  });

  it.each(DIRECT_PAGES)("%s refills every text, static and drawn, into Dutch (step L.4)", (page) => {
    const h = openPage(page);
    h.receive(state({ choice: "auto", resolved: "en" }));
    expect(englishLeft(h.document, nl).length).toBeGreaterThan(0);
    h.receive(state({ choice: "nl", resolved: "nl" }));
    expect(englishLeft(h.document, nl)).toEqual([]);
    expect(h.byId("direct-conn-summary").textContent).toBe(nl.connOtherComputer);
    expect(h.byId("direct-conn-hint").textContent).toBe(nl.connHintSaved);
  });

  it("refills into Dutch from nl.json's page table, with its own <html lang>", () => {
    const h = openPage("obs-fade-key.html", { appLanguage: "de" });
    h.receive(state({ choice: "nl", resolved: "nl" }));
    expect(h.i18n.language()).toBe("nl");
    expect(h.document.documentElement.lang).toBe("nl");
    expect(headings(h.document)).toContain(`${nl.connHeading} ${nl.scopeAllControls}`);
    expect(headings(h.document)).toContain(`${nl.languageHeading} ${nl.scopeAllControls}`);
    expect(h.byId("direct-language-note").textContent).toBe(nl.languageNote);
    expect(h.byId("direct-language").value).toBe("nl");
    // The select's Automatic is worded, the thirteen endonyms are not.
    expect(h.byId("direct-language").options.map((option) => option.textContent)).toEqual([nl.languageAuto, ...ENDONYMS]);
  });

  it("keeps a result banner when the language stays the same", () => {
    const h = openPage("obs-fade-key.html");
    h.receive(state({ choice: "auto", resolved: "en" }));
    h.byId("direct-studio-prepare").onclick?.();
    h.receive({ event: "directSetupResult", ok: true, requestId: h.toPlugin().at(-1)!.requestId });
    h.receive(state({ choice: "en", resolved: "en" }));
    expect(h.byId("direct-setup-status").textContent).toBe(en.studioPrepared);
  });
});

describe("the select follows the stored choice", () => {
  it("reopening with a fixed English shows English, not Automatic", () => {
    const h = openPage("obs-fader-dial.html");
    h.receive(state({ choice: "en", resolved: "en" }));
    expect(h.byId("direct-language").value).toBe("en");
    expect(h.byId("direct-language").shownText).toBe("English");
  });

  it("fixed English to Automatic updates the select, with the same language drawn", () => {
    const h = openPage("obs-fader-dial.html");
    // The operator picks German, then English, then Automatic (Stream Deck in English).
    h.receive(state({ choice: "de", resolved: "de" }));
    h.receive(state({ choice: "en", resolved: "en" }));
    expect(h.byId("direct-language").value).toBe("en");
    h.receive(state({ choice: "auto", resolved: "en" }));
    expect(h.byId("direct-language").value).toBe("auto");
    expect(h.i18n.language()).toBe("en");
  });

  it("an unknown stored value shows Automatic", () => {
    const h = openPage("obs-fader-dial.html");
    h.receive(state({ choice: "en", resolved: "en" }));
    h.receive(state({ choice: "sv_SE", resolved: "en" }));
    expect(h.byId("direct-language").value).toBe("auto");
  });

  it("a state without `language` leaves the page as it is", () => {
    const h = openPage("obs-fader-dial.html");
    h.receive(state(undefined));
    expect(h.byId("direct-language").value).toBe("auto");
    expect(h.i18n.language()).toBe("en");
    expect(h.memory.has(MEMORY_KEY)).toBe(false);
  });
});

describe("Automatic on the pages (R-LANG-2)", () => {
  it.each(["nl", "nl-NL", "pt_BR"])("Stream Deck in %s gives English", (appLanguage) => {
    const h = openPage("obs-fade-key.html", { appLanguage });
    expect(h.i18n.language()).toBe("en");
    expect(headings(h.document)).toContain(`${en.connHeading} ${en.scopeAllControls}`);
    h.receive(state({ choice: "auto", resolved: "en" }));
    expect(h.i18n.language()).toBe("en");
  });

  it("Stream Deck in German still gives German, as before", () => {
    const h = openPage("obs-fade-key.html", { appLanguage: "de_AT" });
    expect(h.i18n.language()).toBe("de");
    expect(headings(h.document)).toContain(`${de.connHeading} ${de.scopeAllControls}`);
  });
});

describe("first paint from the remembered language (D-L5, no hold)", () => {
  it("remembers each resolved language under the plugin's own key", () => {
    const h = openPage("obs-fade-key.html");
    h.receive(state({ choice: "de", resolved: "de" }));
    expect(h.memory.get(MEMORY_KEY)).toBe("de");
    h.receive(state({ choice: "auto", resolved: "en" }));
    expect(h.memory.get(MEMORY_KEY)).toBe("en");
    expect([...h.memory.keys()]).toEqual([MEMORY_KEY]);
  });

  it("does not remember a resolved language the page refused", () => {
    const h = openPage("obs-fade-key.html");
    h.receive(state({ choice: "de", resolved: "de" }));
    h.receive(state({ choice: "auto", resolved: "sv_SE" }));
    expect(h.i18n.language()).toBe("de");
    expect(h.memory.get(MEMORY_KEY)).toBe("de");
  });

  it("paints in the remembered language before the plugin answers", () => {
    const h = openPage("obs-fade-key.html", { appLanguage: "en", memory: { [MEMORY_KEY]: "de" } });
    expect(h.i18n.language()).toBe("de");
    expect(h.document.documentElement.lang).toBe("de");
    expect(headings(h.document)).toContain(`${de.connHeading} ${de.scopeAllControls}`);
    // The plugin's first answer settles it.
    h.receive(state({ choice: "auto", resolved: "en" }));
    expect(h.i18n.language()).toBe("en");
    expect(headings(h.document)).toContain(`${en.connHeading} ${en.scopeAllControls}`);
  });

  it.each(["sv_SE", "NL", "nl-NL", "", "{\"lang\":\"de\"}"])("a remembered %j that is not one of the thirteen gives Stream Deck's language", (stale) => {
    const h = openPage("obs-fade-key.html", { appLanguage: "de", memory: { [MEMORY_KEY]: stale } });
    expect(h.i18n.language()).toBe("de");
  });

  it("another plugin's remembered language is not used", () => {
    const h = openPage("obs-fade-key.html", { appLanguage: "en", memory: { "vjster:resolvedLanguage": "de" } });
    expect(h.i18n.language()).toBe("en");
  });

  it("works without storage", () => {
    const h = openPage("obs-fade-key.html", { appLanguage: "de", storageThrows: true });
    expect(h.i18n.language()).toBe("de");
    h.receive(state({ choice: "fr", resolved: "fr" }));
    expect(h.i18n.language()).toBe("fr");
  });
});

describe("the shared sections say what happened", () => {
  const offline = { status: { kind: "obs_unreachable", sentence: "OBS is off", cellReason: "" } };
  const studioLayout = { slug: "plus-scene-desk", name: "[Studio Mode] Scene Desk +", obsMode: "studio", deviceType: 7 };
  const regularLayout = { slug: "plus-scene-regular", name: "[Regular Mode] Scene Desk +", obsMode: "regular", deviceType: 7 };

  it("Save & test says a test runs until the plugin reports it done, even when the result is the same sentence", () => {
    const h = openPage("obs-fade-key.html");
    h.receive(state({ choice: "auto", resolved: "en" }, offline));
    expect(h.byId("direct-conn-status").textContent).toBe("OBS is off");
    h.byId("direct-conn-test").onclick?.();
    expect(h.toPlugin().map((payload) => payload.event)).toEqual(["directPiReady", "directUpdateGlobalSettings", "directTestConnection"]);
    expect(h.byId("direct-conn-status").textContent).toBe(en.connTesting);
    // The button stays usable: a test never blocks the page.
    expect(h.byId("direct-conn-test").disabled).toBe(false);
    // The state the save sends back, before the test has ended, keeps the line.
    h.receive(state({ choice: "auto", resolved: "en" }, offline));
    expect(h.byId("direct-conn-status").textContent).toBe(en.connTesting);
    // A language change meanwhile words the line anew.
    h.receive(state({ choice: "de", resolved: "de" }, offline));
    expect(h.byId("direct-conn-status").textContent).toBe(de.connTesting);
    h.receive({ event: "directTestDone" });
    expect(h.byId("direct-conn-status").textContent).toBe("OBS is off");
  });

  it("a test the plugin never reports done ends after the page's limit", () => {
    const h = openPage("obs-fade-key.html");
    h.receive(state({ choice: "auto", resolved: "en" }, offline));
    h.byId("direct-conn-test").onclick?.();
    expect(h.byId("direct-conn-status").textContent).toBe(en.connTesting);
    h.runTimers();
    expect(h.byId("direct-conn-status").textContent).toBe("OBS is off");
    // A late report changes nothing.
    h.receive({ event: "directTestDone" });
    expect(h.byId("direct-conn-status").textContent).toBe("OBS is off");
  });

  it("a Studio Mode layout's button says why it is off while OBS is not connected", () => {
    const h = openPage("obs-fade-key.html");
    h.receive(state({ choice: "auto", resolved: "en" }, { ...offline, layouts: [studioLayout, regularLayout] }));
    const hint = h.byId("direct-layout-hint");
    choose(h, studioLayout.slug);
    expect(h.byId("direct-layout-open").disabled).toBe(true);
    expect(hint.textContent).toBe(en.layoutNeedsObs);
    expect(hint.style.display).toBe("");
    // A regular layout needs no OBS to open: no reason line.
    choose(h, regularLayout.slug);
    expect(h.byId("direct-layout-open").disabled).toBe(false);
    expect(hint.style.display).toBe("none");
    // Connected, the Studio layout's button is on and the line goes.
    choose(h, studioLayout.slug);
    h.receive(state({ choice: "auto", resolved: "en" }, { layouts: [studioLayout, regularLayout] }));
    expect(h.byId("direct-layout-open").disabled).toBe(false);
    expect(hint.textContent).toBe("");
    expect(hint.style.display).toBe("none");
  });

  it("puts the deck's Fadester Starter first, chosen and marked Start here, and teaches what every layout does", () => {
    const picture = "data:image/svg+xml;utf8,%3Csvg%3E%3C%2Fsvg%3E";
    const starter = { slug: "plus-scene-regular", title: "Fadester Starter +", name: "Fadester Starter +", obsMode: "regular", deviceType: 7,
      starter: true, purpose: "scenesDials", chooseAfter: [], dials: 4, picture };
    const sourceDesk = { slug: "plus-source-desk", title: "Source Desk +", name: "[Either Mode] Source Desk +", obsMode: "either", purpose: "sources",
      chooseAfter: [], dials: 4, picture };
    const studio = { ...studioLayout, title: "Scene Desk +", purpose: "sceneStudioTbar", chooseAfter: [], dials: 4, picture };
    const playlister = { slug: "plus-playlister-transport", title: "Playlister Transport +", name: "[Either Mode] Playlister Transport +",
      obsMode: "either", purpose: "playlister", chooseAfter: ["playlister"], dials: 4, picture };
    const rig = { slug: "plus-vj-rig", title: "VJ Rig +", name: "[Studio Mode] VJ Rig +", obsMode: "studio", purpose: "vjRig",
      chooseAfter: ["playlister", "filter"], dials: 4, picture };
    // The plugin sends the starter first; the page keeps it first whatever order arrives.
    const all = [sourceDesk, studio, starter, playlister, rig];
    const h = openPage("obs-fade-key.html");
    h.receive(state({ choice: "auto", resolved: "en" }, { layouts: all }));
    expect(listed(h)).toEqual([starter.slug, sourceDesk.slug, studio.slug, playlister.slug, rig.slug]);
    expect(chosen(h)).toBe(starter.slug);
    expect(h.byId("direct-layout-open").disabled).toBe(false);
    expect(h.byId("direct-layout-open").textContent).toBe(en.layoutOpen);
    expect(h.byId("direct-layouts-howto").textContent).toBe(en.layoutsHowTo.replace("{button}", en.layoutOpen));
    // The starter's card: its picture, its name with "Start here", its one line; nothing to choose, no Studio Mode.
    expect(cardTexts(h, starter.slug)).toEqual([`${starter.title} ${en.layoutStartHere}`, en.layoutLineScenesDials]);
    expect(card(h, starter.slug).querySelector("img")?.getAttribute("src")).toBe(picture);
    expect(card(h, starter.slug).className).toContain("layout-chosen");
    // "More layouts" once, right after the starter; no other card says "Start here".
    const list = h.byId("direct-layout");
    expect(list.children.map((node) => node.tag === "label" ? node.querySelector("input")!.value : node.textContent))
      .toEqual([starter.slug, en.layoutMoreHeading, sourceDesk.slug, studio.slug, playlister.slug, rig.slug]);
    expect(list.querySelectorAll("span").filter((node) => node.className === "layout-badge")).toHaveLength(1);
    // Every other card shows its own name (the full name with the mode is its tooltip), what it is for, "Needs Studio
    // Mode" where true, and what is chosen after loading.
    expect(cardTexts(h, sourceDesk.slug)).toEqual([sourceDesk.title, en.layoutLineSources]);
    expect(card(h, sourceDesk.slug).getAttribute("title")).toBe(sourceDesk.name);
    expect(cardTexts(h, studio.slug)).toEqual([studio.title, en.layoutLineSceneStudioTbar, en.layoutNeedsStudio]);
    expect(cardTexts(h, playlister.slug)).toEqual([playlister.title, en.layoutLinePlaylister, en.layoutChooseAfterPlaylister]);
    expect(cardTexts(h, rig.slug)).toEqual([rig.title, en.layoutLineVjRig, en.layoutNeedsStudio, en.layoutChooseAfterBoth]);
    // The group is named by its heading for screen readers; "More layouts" is for the eye only.
    expect(list.getAttribute("role")).toBe("radiogroup");
    expect(list.getAttribute("aria-labelledby")).toBe("direct-layouts-summary");
    expect(h.byId("direct-layouts-summary").textContent).toBe(en.layoutsSummary);
    expect(list.children.find((node) => node.textContent === en.layoutMoreHeading)!.getAttribute("aria-hidden")).toBe("true");
    // Studio Mode is turned on in OBS: the starter stays the choice (it works in either mode).
    h.receive(state({ choice: "auto", resolved: "en" }, { layouts: all, catalog: { inputVolumes: {}, studioMode: true } }));
    expect(chosen(h)).toBe(starter.slug);
    // Once the operator picked one, it stays whatever OBS does, and the button follows it; so does the line above the
    // list, which names the button as it reads now.
    choose(h, studio.slug);
    expect(h.byId("direct-layout-open").textContent).toBe(en.layoutOpenPrepare);
    expect(h.byId("direct-layouts-howto").textContent).toBe(en.layoutsHowTo.replace("{button}", en.layoutOpenPrepare));
    h.receive(state({ choice: "auto", resolved: "en" }, { layouts: all }));
    expect(chosen(h)).toBe(studio.slug);
    expect(h.byId("direct-layouts-howto").textContent).toBe(en.layoutsHowTo.replace("{button}", en.layoutOpenEnable));
    expect(card(h, studio.slug).className).toContain("layout-chosen");
    expect(card(h, starter.slug).className).not.toContain("layout-chosen");
    // Opening it sends the chosen layout; while it is being prepared the line still names the button's own label.
    h.byId("direct-layout-open").onclick?.();
    expect(h.toPlugin().at(-1)).toMatchObject({ event: "directActivateLayout", slug: studio.slug, prepareStudio: true });
    expect(h.byId("direct-layout-open").textContent).toBe(en.preparing);
    expect(h.byId("direct-layouts-howto").textContent).toBe(en.layoutsHowTo.replace("{button}", en.layoutOpenEnable));
    // The button row has the page's whole width (no empty label beside it).
    expect(h.byId("direct-layout-open").parent!.className).toBe("editor-actions");
    // A 15-key deck has no dials: its rig names keys only.
    const keys = openPage("obs-fade-key.html");
    const keysRig = { ...rig, slug: "buttons-vj-rig", title: "VJ Rig · 15 keys", dials: 0 };
    keys.receive(state({ choice: "auto", resolved: "en" }, { layouts: [{ ...starter, slug: "buttons-scene-regular", dials: 0 }, keysRig] }));
    expect(cardTexts(keys, keysRig.slug)).toEqual([keysRig.title, en.layoutLineVjRig, en.layoutNeedsStudio, en.layoutChooseAfterBothKeys]);
    // Another language words the cards anew.
    const german = openPage("obs-fade-key.html");
    german.receive(state({ choice: "de", resolved: "de" }, { layouts: all }));
    expect(cardTexts(german, starter.slug)).toEqual([`${starter.title} ${de.layoutStartHere}`, de.layoutLineScenesDials]);
    expect(cardTexts(german, rig.slug)).toEqual([rig.title, de.layoutLineVjRig, de.layoutNeedsStudio, de.layoutChooseAfterBoth]);
    // With the list filled, no English text the German table words is left on the page.
    expect(englishLeft(german.document)).toEqual([]);
    // The Mini's starter.
    const mini = openPage("obs-fade-key.html");
    mini.receive(state({ choice: "auto", resolved: "en" }, { layouts: [{ slug: "mini-source-desk", title: "Fadester Starter Mini", name: "Fadester Starter Mini",
      obsMode: "either", starter: true, purpose: "sources", chooseAfter: [], dials: 0, picture }] }));
    expect(chosen(mini)).toBe("mini-source-desk");
    expect(mini.byId("direct-layout").children.some((node) => node.textContent === en.layoutMoreHeading)).toBe(false);
    // No layout for this deck model: nothing is chosen and the page says so.
    const none = openPage("obs-fade-key.html");
    none.receive(state({ choice: "auto", resolved: "en" }, { layouts: [] }));
    expect(chosen(none)).toBe("");
    expect(none.byId("direct-layout-open").disabled).toBe(true);
    expect(none.byId("direct-layouts-none").style.display).toBe("");
  });

  it("the T-bar's Scene loop sits under Advanced, which opens by itself when the loop is on (U2-07)", () => {
    const inFold = (h: ReturnType<typeof openPage>) => {
      let node: MiniElement | undefined = h.byId("obs-fader-cycle-row").parent;
      while (node && node.id !== "obs-fader-advanced") node = node.parent;
      return node !== undefined;
    };
    const plain = openPage("obs-fader-dial.html", { settings: { target: "tbar" } });
    plain.receive(state({ choice: "auto", resolved: "en" }));
    expect(inFold(plain)).toBe(true);
    expect(plain.byId("obs-fader-cycle-row").style.display).toBe("");
    expect(plain.byId("obs-fader-advanced").open).toBe(false);
    const looping = openPage("obs-fader-dial.html", { settings: { target: "tbar", autoQueueNextScene: true } });
    looping.receive(state({ choice: "auto", resolved: "en" }));
    expect(looping.byId("obs-fader-advanced").open).toBe(true);
    expect(looping.byId("obs-fader-cycle").checked).toBe(true);
    // An audio dial has no scene loop: a leftover setting does not open the fold, and the row stays away.
    const audio = openPage("obs-fader-dial.html", { settings: { target: "input_volume", autoQueueNextScene: true } });
    audio.receive(state({ choice: "auto", resolved: "en" }));
    expect(audio.byId("obs-fader-advanced").open).toBe(false);
    expect(audio.byId("obs-fader-cycle-row").style.display).toBe("none");
  });

  it("opening a layout and preparing Studio Mode each say what was done", () => {
    const h = openPage("obs-fader-dial.html", { settings: { target: "tbar" } });
    h.receive(state({ choice: "auto", resolved: "en" }, { layouts: [regularLayout] }));
    choose(h, regularLayout.slug);
    h.byId("direct-layout-open").onclick?.();
    const first = h.toPlugin().at(-1)!;
    expect(first).toEqual({ event: "directActivateLayout", slug: regularLayout.slug, prepareStudio: false, requestId: first.requestId });
    expect(String(first.requestId)).toMatch(/^setup_[a-z0-9]+_1$/);
    // An answer meant for the page that was open before (another id) says nothing here (C-07).
    h.receive({ event: "directSetupResult", ok: true, requestId: "setup_other_1" });
    expect(h.byId("direct-setup-status").textContent).toBe(en.layoutPreparing);
    h.receive({ event: "directSetupResult", ok: true, requestId: first.requestId });
    expect(h.byId("direct-setup-status").textContent).toBe(en.setupDone);
    h.byId("direct-studio-prepare").onclick?.();
    const second = h.toPlugin().at(-1)!;
    expect(second).toEqual({ event: "directPrepareStudio", requestId: second.requestId });
    expect(second.requestId).not.toBe(first.requestId);
    h.receive({ event: "directSetupResult", ok: true, requestId: second.requestId });
    expect(h.byId("direct-setup-status").textContent).toBe(en.studioPrepared);
    // A failure shows the plugin's own sentence.
    h.byId("direct-layout-open").onclick?.();
    h.receive({ event: "directSetupResult", ok: false, error: "Could not prepare this OBS layout.", requestId: h.toPlugin().at(-1)!.requestId });
    expect(h.byId("direct-setup-status").textContent).toBe("Could not prepare this OBS layout.");
  });

  it("'Preparing…' ends by itself when the plugin never answers (C-06)", () => {
    const h = openPage("obs-fader-dial.html", { settings: { target: "tbar" } });
    h.receive(state({ choice: "auto", resolved: "en" }, { layouts: [regularLayout] }));
    h.byId("direct-studio-prepare").onclick?.();
    expect(h.byId("direct-studio-prepare").disabled).toBe(true);
    expect(h.byId("direct-studio-prepare").textContent).toBe(en.preparing);
    // The plugin restarted meanwhile: no answer ever comes. The page's own timer ends the wait.
    h.runTimers();
    expect(h.byId("direct-studio-prepare").disabled).toBe(false);
    expect(h.byId("direct-setup-status").textContent).toBe(en.setupNoAnswer);
    // The late answer to that request is not taken for a new one's.
    h.byId("direct-studio-prepare").onclick?.();
    h.receive({ event: "directSetupResult", ok: true, requestId: "setup_gone_1" });
    expect(h.byId("direct-studio-prepare").disabled).toBe(true);
  });
});

// C-02: typing in the password box and deleting it again fires no change event (the value is as at focus), and the
// pending "password was typed" then cleared the saved password on the next host or port save.
describe("the OBS password box on the direct pages", () => {
  it("never sends an empty password with a host or port save, and still sends a typed one", () => {
    const h = openPage("obs-fade-key.html");
    h.receive(state({ choice: "auto", resolved: "en" }));
    const password = h.byId("direct-conn-password"), port = h.byId("direct-conn-port"), host = h.byId("direct-conn-host");
    const updates = () => h.toPlugin().filter((payload) => payload.event === "directUpdateGlobalSettings");
    h.document.activeElement = password;
    password.value = "x"; password.oninput?.();
    password.value = ""; password.oninput?.();
    h.document.activeElement = null;
    port.value = "4456"; port.onchange?.();
    expect(updates().at(-1)).toEqual({ event: "directUpdateGlobalSettings", host: "127.0.0.1", port: 4456 });
    host.value = "10.0.0.5"; host.onchange?.();
    h.byId("direct-conn-test").onclick?.();
    expect(updates().length).toBe(3);
    expect(updates().every((payload) => !("password" in payload))).toBe(true);
    password.value = "secret"; password.oninput?.(); password.onchange?.();
    expect(updates().at(-1)).toEqual({ event: "directUpdateGlobalSettings", host: "10.0.0.5", port: 4456, password: "secret" });
    port.value = "4455"; port.onchange?.();
    expect(updates().at(-1)).toEqual({ event: "directUpdateGlobalSettings", host: "10.0.0.5", port: 4455 });
  });
});

describe("the setup checklist's VJster line on the direct pages", () => {
  it("names the standalone VJster plugin in the page's language, with the port VJster is set to", () => {
    const page = openPage("obs-fade-key.html");
    const item = { id: "vjster_port_holder", state: "warn", group: "optional", code: "port_standalone", detail: "Held by VJster 1.5.0", fix: "English fallback", meta: { port: 48151, holder: "VJster 1.5.0" } };
    page.receive(state({ choice: "de", resolved: "de" }, { setupChecklist: { items: [item] } }));
    const text = page.byId("direct-checklist-list").textContent;
    expect(de.chkFixPortStandalone).toBeTruthy();
    expect(text).toContain(de.chkFixPortStandalone.replace("{port}", "48151"));
    expect(text).toContain(de.chkDetailPortOther.replace("{holder}", "VJster 1.5.0"));
    expect(text).not.toContain("English fallback");
  });
});

describe("the switch 'Press a key to open OBS when it isn't running' on the direct pages", () => {
  it.each(DIRECT_PAGES)("%s has it under OBS connection, in the page's language, and sends a change to the plugin", (page) => {
    const h = openPage(page);
    h.receive(state({ choice: "de", resolved: "de" }, { pressToOpen: { enabled: false, available: true, why: "", phase: "idle" } }));
    const box = h.byId("direct-open-obs");
    expect(box.checked).toBe(false);
    expect(box.disabled).toBe(false);
    const footer = h.byId("direct-plugin-footer").textContent;
    expect(footer).toContain(de.openObsLabel);
    expect(footer).toContain(de.openObsNote);
    expect(footer.indexOf(de.connHeading)).toBeLessThan(footer.indexOf(de.openObsLabel));
    expect(h.byId("direct-open-obs-why").style.display).toBe("none");
    box.checked = true;
    box.onchange?.();
    expect(h.toPlugin().at(-1)).toEqual({ event: "setPressToOpenObs", enabled: true });
    // Saved by the plugin for every control: never in the key's own settings or written as global settings here.
    expect(h.socket.sent.some((message) => message.event === "setSettings" || message.event === "setGlobalSettings")).toBe(false);
  });

  it("is greyed with the reason for OBS on another computer or a system without it", () => {
    const h = openPage("obs-fade-key.html");
    h.receive(state({ choice: "de", resolved: "de" }, { pressToOpen: { enabled: true, available: false, why: "remote", phase: "idle" } }));
    expect(h.byId("direct-open-obs").checked).toBe(true);
    expect(h.byId("direct-open-obs").disabled).toBe(true);
    expect(h.byId("direct-open-obs-why").textContent).toBe(de.openObsRemote);
    h.receive(state({ choice: "de", resolved: "de" }, { pressToOpen: { enabled: true, available: false, why: "unsupported", phase: "idle" } }));
    expect(h.byId("direct-open-obs-why").textContent).toBe(de.openObsUnsupported);
  });

  it("opens the footer once when a press found no OBS, so the switch the first line names is in view", () => {
    const h = openPage("obs-scene-transition-key.html");
    const offline = { kind: "obs_unreachable", sentence: "OBS was not found…", cellReason: "OBS not found", obsVersion: "" };
    h.receive(state({ choice: "auto", resolved: "en" }, { status: offline, pressToOpen: { enabled: true, available: true, why: "", phase: "idle" } }));
    const footer = h.byId("direct-plugin-footer");
    footer.open = false;
    h.receive(state({ choice: "auto", resolved: "en" }, { status: offline, pressToOpen: { enabled: true, available: true, why: "", phase: "not_found" } }));
    expect(footer.open).toBe(true);
    expect(h.byId("direct-top-status").textContent).toBe("OBS was not found…");
    // Closed by the operator, it stays closed while nothing changes.
    footer.open = false;
    h.receive(state({ choice: "auto", resolved: "en" }, { status: offline, pressToOpen: { enabled: true, available: true, why: "", phase: "not_found" } }));
    expect(footer.open).toBe(false);
    // A start that failed opens it once more, as a new state.
    h.receive(state({ choice: "auto", resolved: "en" }, { status: offline, pressToOpen: { enabled: true, available: true, why: "", phase: "launch_failed" } }));
    expect(footer.open).toBe(true);
  });
});
