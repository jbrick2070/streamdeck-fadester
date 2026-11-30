// SPDX-License-Identifier: GPL-2.0-or-later
// The VJster settings page's Help (help everywhere, design v2, A1 row 5): the VJster help page in the page's language,
// and in OpenDeck that page's OpenDeck part (vjster.html#opendeck). OpenDeck is known as Fadester for OBS's own pages
// know it (ui/help-link.js): the registration info names OpenDeck, or the plugin says so (OpenDeck may tell the page it
// is Stream Deck). Both copies of the page (standalone VJster, and VJster inside Fadester for OBS) are the same script.
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { runInNewContext } from "node:vm";
import { afterAll, describe, expect, it } from "vitest";
import { runsInOpenDeck } from "../src/vjster/plugin/opendeck-host.js";
import { element, html, i18n, type FakeElement } from "./helpers/vjster-pi-dom.js";

const repo = join(__dirname, "..");
const SITE = "https://jbrick2070.github.io/streamdeck-fadester/help/";
const COPIES = ["com.jbrick2070.vjster.sdPlugin/ui/vjster.js", "io.github.jbrick2070.fadester-for-obs.sdPlugin/ui/vjster/vjster.js"];

/** The page with registration info `application`, as Stream Deck or OpenDeck sends it; what it sends is recorded. */
function load(script: string, application: Record<string, unknown>) {
  const all: FakeElement[] = [];
  for (const m of html.matchAll(/<([a-z0-9]+)((?:\s+[a-z0-9-]+(?:="[^"]*")?)*)\s*\/?>(?:([^<]*)<\/\1>)?/g)) {
    const attrs: Record<string, string> = {};
    for (const a of m[2].matchAll(/([a-z0-9-]+)(?:="([^"]*)")?/g)) attrs[a[1]] = a[2] ?? "";
    if (!attrs.id && !("data-i18n" in attrs) && !("data-i18n-placeholder" in attrs)) continue;
    const e = element(m[1], attrs);
    e.textContent = m[3] ?? "";
    all.push(e);
  }
  const sent: Record<string, any>[] = [];
  let socket: { onmessage: ((e: { data: string }) => void) | null } | null = null;
  const window: Record<string, unknown> = { setTimeout: () => 0 };
  const document = {
    documentElement: element("html", { lang: "en" }),
    activeElement: null,
    getElementById: (id: string) => all.find((e) => e.id === id) ?? null,
    createElement: (tag: string) => element(tag),
    querySelectorAll: (sel: string) => {
      const attr = /^\[([a-z0-9-]+)\]$/.exec(sel)?.[1];
      return attr ? all.filter((e) => e.getAttribute(attr) !== null) : [];
    }
  };
  const WebSocket = function () {
    socket = { onmessage: null, readyState: 1, send: (data: string) => sent.push(JSON.parse(data)) } as never;
    return socket;
  } as unknown as { OPEN: number };
  WebSocket.OPEN = 1;
  const context = { window, document, navigator: {}, WebSocket, JSON, Object, String, Number };
  runInNewContext(i18n, context);
  runInNewContext(script, context);
  const actionInfo = JSON.stringify({ action: "com.jbrick2070.vjster.speed-dial", payload: { settings: {} } });
  (window.connectElgatoStreamDeckSocket as (...a: unknown[]) => void)(1, "ctx", "registerPropertyInspector", JSON.stringify({ application }), actionInfo);
  const help = all.find((e) => e.id === "help")!;
  return {
    help,
    sent,
    toPage: (payload: Record<string, unknown>) => socket!.onmessage!({ data: JSON.stringify({ event: "sendToPropertyInspector", payload }) }),
    click: () => {
      for (const listener of help.listeners.click ?? []) listener({ preventDefault() {} });
      return sent.filter((m) => m.event === "openUrl").at(-1)?.payload.url as string;
    }
  };
}

describe("the VJster settings page's Help (both copies)", () => {
  const scripts = COPIES.map((path) => readFileSync(join(repo, path), "utf8"));

  it("the two copies are the same script", () => {
    expect(scripts[1]).toBe(scripts[0]);
  });

  for (const [index, script] of scripts.entries()) {
    const copy = COPIES[index];

    it(`opens vjster.html in Stream Deck, in the page's language (${copy})`, () => {
      const page = load(script, { language: "de", platform: "windows", version: "6.8.0" });
      expect(page.help.getAttribute("href")).toBe(`${SITE}de/vjster.html`);
      expect(page.click()).toBe(`${SITE}de/vjster.html`);
      // The plugin saying "not OpenDeck" changes nothing.
      page.toPage({ event: "language", choice: "auto", resolved: "de", openDeck: false });
      expect(page.click()).toBe(`${SITE}de/vjster.html`);
    });

    it(`opens vjster.html#opendeck when the registration info names OpenDeck (${copy})`, () => {
      const page = load(script, { name: "OpenDeck", language: "fr", version: "2.4.0" });
      expect(page.help.getAttribute("href")).toBe(`${SITE}fr/vjster.html#opendeck`);
      expect(page.click()).toBe(`${SITE}fr/vjster.html#opendeck`);
      // A "no" from the plugin never undoes the registration info's "yes".
      page.toPage({ event: "language", choice: "auto", resolved: "fr", openDeck: false });
      expect(page.click()).toBe(`${SITE}fr/vjster.html#opendeck`);
    });

    it(`opens vjster.html#opendeck when the plugin says it runs in OpenDeck, which calls itself Stream Deck (${copy})`, () => {
      const page = load(script, { language: "en", platform: "windows", version: "6.8.0" });
      expect(page.click()).toBe(`${SITE}en/vjster.html`);
      page.toPage({ event: "language", choice: "auto", resolved: "en", openDeck: true });
      expect(page.help.getAttribute("href")).toBe(`${SITE}en/vjster.html#opendeck`);
      expect(page.click()).toBe(`${SITE}en/vjster.html#opendeck`);
      // A later language change keeps the OpenDeck part, in the new language.
      page.toPage({ event: "language", choice: "pt_BR", resolved: "pt_BR", openDeck: true });
      expect(page.click()).toBe(`${SITE}pt-BR/vjster.html#opendeck`);
      // An answer without the flag (an older plugin) leaves it as it was.
      page.toPage({ event: "language", choice: "pt_BR", resolved: "pt_BR" });
      expect(page.click()).toBe(`${SITE}pt-BR/vjster.html#opendeck`);
    });
  }
});

describe("the VJster plugin tells the page whether it runs in OpenDeck (src/vjster/plugin/opendeck-host.ts)", () => {
  const root = mkdtempSync(join(tmpdir(), "vjster-opendeck-"));
  afterAll(() => rmSync(root, { recursive: true, force: true }));

  const plugin = (host: string, id: string, markers: boolean) => {
    const base = join(root, host + (markers ? "-marked" : "-bare"));
    const dir = join(base, host, "plugins", id);
    mkdirSync(join(dir, "bin", "vjster"), { recursive: true });
    if (markers) writeFileSync(join(base, host, "settings.json"), "{}");
    return dir;
  };

  it("standalone VJster in OpenDeck's plugins folder, and VJster inside Fadester for OBS there", () => {
    const standalone = plugin("opendeck", "com.jbrick2070.vjster.sdPlugin", true);
    expect(runsInOpenDeck(standalone)).toBe(true);
    expect(runsInOpenDeck(join(standalone, "bin"))).toBe(true);
    const suite = plugin("OpenDeck", "io.github.jbrick2070.fadester-for-obs.sdPlugin", true);
    expect(runsInOpenDeck(join(suite, "bin", "vjster"))).toBe(true);
  });

  it("not in Stream Deck's Plugins folder, not in a bare opendeck/plugins folder without OpenDeck's own files, not for a relative path", () => {
    expect(runsInOpenDeck(plugin("StreamDeck", "com.jbrick2070.vjster.sdPlugin", true))).toBe(false);
    expect(runsInOpenDeck(plugin("opendeck", "com.jbrick2070.vjster.sdPlugin", false))).toBe(false);
    expect(runsInOpenDeck("opendeck/plugins/com.jbrick2070.vjster.sdPlugin")).toBe(false);
    expect(runsInOpenDeck(join(root, "missing"))).toBe(false);
  });

  it("sends it with every language answer, which comes before every status", () => {
    const source = readFileSync(join(repo, "src/vjster/plugin/standalone.ts"), "utf8");
    // Only in OpenDeck, so the answer elsewhere is as it always was (tests/vjster-plugin-e2e-language.test.ts).
    expect(source).toContain('event: "language", choice: deck.choice, resolved: deck.resolved, ...(inOpenDeck ? { openDeck: true } : {})');
    expect(source).toMatch(/async function sendStatus\(\): Promise<void> \{\s+sendLanguage\(\);/);
  });
});
