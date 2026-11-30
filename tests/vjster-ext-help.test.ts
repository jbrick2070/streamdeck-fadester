// SPDX-License-Identifier: GPL-2.0-or-later
// The VJster Chrome extension's Help links (help-everywhere design v2, A2 and A8): one Help link on the options page
// and one in the popup, both to Fadester Help's VJster page in Chrome's language; the options page's troubleshooting
// list ends with a link to that page's "not connected" topic, which translating the page cannot erase; no link to the
// old install steps is left; the permissions are still the 1.5.2 ones; and the popup's bottom row fits its width.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { textWidth } from "../packages/streamdeck-fadester-shared/src/text-fit.js";
import { storeManifest } from "../scripts/vjster/pack-extension.js";
import { HELP_LANGS, HELP_SITE, helpHref, helpLang, translatePage, type GetMessage } from "../vjster-extension/src/i18n.js";
import { documentFromPage, type MiniDocument, type MiniElement } from "./helpers/mini-dom.js";
import { ROOT } from "./vjster-languages.js";

const EXT = join(ROOT, "vjster-extension");
const LOCALES = join(EXT, "_locales");
type Messages = Record<string, { message: string }>;
const langs = readdirSync(LOCALES).sort();
const messages: Record<string, Messages> = Object.fromEntries(langs.map((lang) => [lang, JSON.parse(readFileSync(join(LOCALES, lang, "messages.json"), "utf8")) as Messages]));
const pages = { options: readFileSync(join(EXT, "options.html"), "utf8"), popup: readFileSync(join(EXT, "popup.html"), "utf8") };
const manifest = JSON.parse(readFileSync(join(EXT, "manifest.json"), "utf8")) as Record<string, unknown>;

/** The VJster page of Fadester Help in English: the href the HTML carries before the script runs. */
const ENGLISH = "https://jbrick2070.github.io/streamdeck-fadester/help/en/vjster.html";

/** Chrome's getMessage for one `_locales` folder, with English where it has none (no placeholders are needed here). */
const chromeLike = (lang: string): GetMessage => (name) => messages[lang][name]?.message ?? messages.en[name]?.message ?? "";

const byId = (doc: MiniDocument, id: string): MiniElement => {
  const node = doc.getElementById(id);
  if (!node) throw new Error(`no #${id}`);
  return node;
};

describe("the extension's Help links (design v2, A2)", () => {
  it("the help site's 13 folders are the extension's 13 languages", () => {
    expect(HELP_SITE).toBe("https://jbrick2070.github.io/streamdeck-fadester/help/");
    expect([...HELP_LANGS].sort()).toEqual(langs.map((lang) => lang.replace("_", "-")).sort());
    expect(HELP_LANGS).toHaveLength(13);
  });

  for (const [name, html] of Object.entries(pages)) {
    it(`${name}: exactly one #help-link, to the VJster page, English before the script runs, in a new tab`, () => {
      expect(html.match(/\bid="help-link"/g) ?? []).toHaveLength(1);
      const link = byId(documentFromPage(html), "help-link");
      expect(link.tag).toBe("a");
      expect(link.getAttribute("data-help")).toBe("vjster.html");
      expect(link.getAttribute("href")).toBe(ENGLISH);
      expect(link.getAttribute("target")).toBe("_blank");
      expect(link.getAttribute("rel")).toContain("noopener");
      expect(link.getAttribute("data-i18n")).toBe("linkHelpSite");
    });
  }

  it("options: Help comes first in the box, then Downloads, then Privacy policy", () => {
    const box = documentFromPage(pages.options).querySelectorAll("p").find((p) => p.className === "callout");
    expect(box?.querySelectorAll("a").map((a) => a.getAttribute("data-i18n"))).toEqual(["linkHelpSite", "linkGet", "linkPrivacy"]);
  });

  it("popup: the bottom row is Options · Help and nothing else", () => {
    const row = byId(documentFromPage(pages.popup), "bottom-row");
    expect(row.querySelectorAll("a").map((a) => a.id)).toEqual(["open-options", "help-link"]);
    expect(row.textContent).toBe("Options · Fadester Help");
  });

  for (const state of ["down", "up"] as const) {
    it(`options, link ${state}: the troubleshooting list ends with More help and #help-link-more, which translating keeps in every language`, () => {
      for (const lang of langs) {
        const doc = documentFromPage(pages.options);
        const list = byId(doc, "link-help");
        translatePage(doc, chromeLike(lang));
        // What showLink (options.ts) then writes: the status line's text and class. It never writes into the list.
        const line = byId(doc, "link-status");
        line.textContent = chromeLike(lang)(state === "up" ? "statusLinkUp" : "statusLinkDown").replace("$PORT$", "48150");
        line.className = state;
        const more = byId(doc, "help-link-more");
        expect(more.tag, lang).toBe("a");
        // Last item of #link-help; no ancestor with data-i18n, so no translated text can replace it.
        const item = more.parent!;
        expect(item.tag).toBe("li");
        expect(item.parent).toBe(list);
        expect(list.children.at(-1)).toBe(item);
        for (let node = more.parent; node; node = node.parent) expect(node.hasAttribute("data-i18n"), `${lang} ${node.tag}`).toBe(false);
        // The item is "More help:" (its own span) and the link, in Chrome's language.
        expect(item.querySelector("span")?.getAttribute("data-i18n")).toBe("linkMoreHelp");
        expect(item.textContent, lang).toBe(`${messages[lang].linkMoreHelp.message} ${messages[lang].linkHelpSite.message}`);
        const code = lang.replace("_", "-");
        expect(more.getAttribute("href"), lang).toBe(`${HELP_SITE}${code}/vjster.html#not-connected`);
        // Same page as #help-link, with the topic.
        expect(more.getAttribute("href")).toBe(`${byId(doc, "help-link").getAttribute("href")}#not-connected`);
        expect(more.getAttribute("target")).toBe("_blank");
      }
    });
  }

  it("the HTML's own More help link is the English page's not-connected topic", () => {
    const more = byId(documentFromPage(pages.options), "help-link-more");
    expect(more.getAttribute("href")).toBe(`${ENGLISH}#not-connected`);
    expect(more.getAttribute("data-help")).toBe("vjster.html#not-connected");
  });

  it("htmlLang gives a valid help page in all 13 languages, and English for anything else", () => {
    for (const lang of langs) {
      const code = messages[lang].htmlLang.message;
      expect(helpLang(code), lang).toBe(lang.replace("_", "-"));
      expect(helpHref(code, "vjster.html")).toBe(`${HELP_SITE}${code}/vjster.html`);
    }
    // The extension's own htmlLang is always one of the 13 normalised codes; anything else (agy review 14) is English.
    for (const other of ["", "xx", "EN", "de-DE", "pt", "pt-PT", "pt_BR", "zh", "zh-HK", "zh-Hant-TW", "zh-tw", "ZH-TW", "../de", "de/", " de"]) {
      expect(helpLang(other), JSON.stringify(other)).toBe("en");
      expect(helpHref(other, "vjster.html#not-connected")).toBe(`${ENGLISH}#not-connected`);
    }
    // translatePage with no htmlLang at all (an empty getMessage) keeps the English page.
    const doc = documentFromPage(pages.popup);
    translatePage(doc, () => "");
    expect(byId(doc, "help-link").getAttribute("href")).toBe(ENGLISH);
  });

  it("no link to INSTALL.md and no linkHelp message are left", () => {
    for (const [name, html] of Object.entries(pages)) {
      expect(html, name).not.toContain("INSTALL.md");
      expect(html, name).not.toMatch(/data-i18n="linkHelp"/);
    }
    for (const lang of langs) expect(Object.keys(messages[lang]), lang).not.toContain("linkHelp");
    for (const file of readdirSync(join(EXT, "src"))) expect(readFileSync(join(EXT, "src", file), "utf8"), file).not.toMatch(/["']linkHelp["']/);
  });

  it("asks for exactly the 1.5.2 permissions, in the source manifest and in the store build", () => {
    // Read from the published 1.5.2 zips (vjster-chrome-extension-1.5.2.zip and its -store.zip).
    expect(manifest.permissions).toEqual(["storage", "alarms", "scripting"]);
    expect(manifest.host_permissions).toEqual(["*://*.youtube.com/*", "ws://127.0.0.1/*", "<all_urls>"]);
    expect(manifest.optional_host_permissions).toBeUndefined();
    const store = storeManifest(manifest);
    expect(store.permissions).toEqual(["storage", "alarms"]);
    expect(store.host_permissions).toEqual(["*://*.youtube.com/*", "ws://127.0.0.1/*"]);
    expect(store.optional_host_permissions).toBeUndefined();
    expect(manifest.homepage_url).toBe(HELP_SITE);
  });

  it("the popup's bottom row fits its width in every language", () => {
    // popup.html: the root font is 13px, the body 19rem wide with 0.9rem padding each side; links are 0.95em.
    const root = Number(/:root \{[^}]*font: (\d+)px/.exec(pages.popup)?.[1]);
    expect(root).toBe(13);
    const body = /body \{([^}]*)\}/.exec(pages.popup)?.[1] ?? "";
    expect(body).toContain("width: 19rem");
    expect(body).toContain("padding: 0.7rem 0.9rem 0.8rem");
    expect(pages.popup).toContain("a { font-size: 0.95em; }");
    const width = (19 - 2 * 0.9) * root;
    const linkSize = 0.95 * root;
    let widest = { lang: "", px: 0 };
    for (const lang of langs) {
      const px = textWidth(messages[lang].popupOptions.message, linkSize) + textWidth(" · ", root) + textWidth(messages[lang].linkHelpSite.message, linkSize);
      if (px > widest.px) widest = { lang, px };
      expect(px, lang).toBeLessThanOrEqual(width);
    }
    expect(widest.px).toBeGreaterThan(0);
  });
});
