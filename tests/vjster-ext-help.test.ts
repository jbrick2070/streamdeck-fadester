// SPDX-License-Identifier: GPL-2.0-or-later
// The VJster Chrome extension's Help links (help-everywhere design v2, A2 and A8): one Help link on the options page
// and one in the popup, both to Fadester Help's VJster page in Chrome's language; the options page's troubleshooting
// list ends with a link to that page's "not connected" topic, which translating the page cannot erase; no link to the
// old install steps is left; the permissions are still the 1.5.2 ones; and the popup's bottom row fits its width.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { storeManifest } from "../scripts/vjster/pack-extension.js";
import { buildHelp } from "../scripts/help/build-help.js";
import { HELP_LANGS, HELP_SITE, helpHref, helpLang, translatePage, type GetMessage } from "../vjster-extension/src/i18n.js";
import { documentFromPage, type MiniDocument, type MiniElement } from "./helpers/mini-dom.js";
import { ROOT } from "./vjster-languages.js";

const EXT = join(ROOT, "vjster-extension");
const LOCALES = join(EXT, "_locales");
type Messages = Record<string, { message: string }>;
const langs = readdirSync(LOCALES).sort();
const messages: Record<string, Messages> = Object.fromEntries(langs.map((lang) => [lang, JSON.parse(readFileSync(join(LOCALES, lang, "messages.json"), "utf8")) as Messages]));
const pages = { options: readFileSync(join(EXT, "options.html"), "utf8"), sidepanel: readFileSync(join(EXT, "sidepanel.html"), "utf8") };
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

  it("options & sidepanel: Help comes first in the callout, then Setup guide (Fadester Help home), then Privacy policy", () => {
    for (const [name, html] of Object.entries(pages)) {
      const doc = documentFromPage(html);
      const box = doc.querySelectorAll("p").find((p) => p.className === "callout");
      expect(box?.querySelectorAll("a").map((a) => a.getAttribute("data-i18n")), name).toEqual(["linkHelpSite", "linkGet", "linkPrivacy"]);
      const setupLink = byId(doc, "setup-link");
      expect(setupLink.getAttribute("data-help"), name).toBe("index.html");
      expect(setupLink.getAttribute("href"), name).toBe("https://jbrick2070.github.io/streamdeck-fadester/help/en/index.html");
    }
  });

  for (const [pageName, pageHtml] of Object.entries(pages)) {
    for (const state of ["down", "up"] as const) {
      it(`${pageName}, link ${state}: the troubleshooting list ends with More help and #help-link-more, which translating keeps in every language`, () => {
        for (const lang of langs) {
          const doc = documentFromPage(pageHtml);
          const list = byId(doc, "link-help");
          translatePage(doc, chromeLike(lang));
          // What showLink (options.ts / sidepanel.ts) then writes: the status line's text and class. It never writes into the list.
          const line = byId(doc, "link-status");
          line.textContent = chromeLike(lang)(state === "up" ? "statusLinkUp" : "statusLinkDown").replace("$PORT$", "48150");
          line.className = state;
          const more = byId(doc, "help-link-more");
          expect(more.tag, `${pageName} ${lang}`).toBe("a");
          // Last item of #link-help; no ancestor with data-i18n, so no translated text can replace it.
          const item = more.parent!;
          expect(item.tag).toBe("li");
          expect(item.parent).toBe(list);
          expect(list.children.at(-1)).toBe(item);
          for (let node = more.parent; node; node = node.parent) expect(node.hasAttribute("data-i18n"), `${pageName} ${lang} ${node.tag}`).toBe(false);
          // The item is "More help:" (its own span) and the link, in Chrome's language.
          expect(item.querySelector("span")?.getAttribute("data-i18n")).toBe("linkMoreHelp");
          expect(item.textContent, `${pageName} ${lang}`).toBe(`${messages[lang].linkMoreHelp.message} ${messages[lang].linkHelpSite.message}`);
          const code = lang.replace("_", "-");
          expect(more.getAttribute("href"), `${pageName} ${lang}`).toBe(`${HELP_SITE}${code}/vjster.html#not-connected`);
          // Same page as #help-link, with the topic.
          expect(more.getAttribute("href")).toBe(`${byId(doc, "help-link").getAttribute("href")}#not-connected`);
          expect(more.getAttribute("target")).toBe("_blank");
        }
      });
    }
  }

  it("options & sidepanel: every [data-help] link (including More help) resolves to a real generated Help page and #fragment in all 13 languages", () => {
    const builtWeb = buildHelp("web", "1.8.0");
    const verifyPage = (name: string, html: string): string[] => {
      const problems: string[] = [];
      const doc = documentFromPage(html);
      const more = doc.getElementById("help-link-more");
      if (!more) {
        problems.push(`${name}: missing #help-link-more`);
      } else {
        if (more.getAttribute("href") !== `${ENGLISH}#not-connected`) problems.push(`${name}: bad initial href ${more.getAttribute("href")}`);
        if (more.getAttribute("data-help") !== "vjster.html#not-connected") problems.push(`${name}: bad data-help ${more.getAttribute("data-help")}`);
      }
      for (const link of doc.querySelectorAll("a")) {
        const spec = link.getAttribute("data-help");
        if (!spec) continue;
        const [pageFile, fragment] = spec.split("#");
        for (const lang of HELP_LANGS) {
          const targetHtml = builtWeb.get(`help/${lang}/${pageFile}`);
          if (!targetHtml) {
            problems.push(`${name}: missing help/${lang}/${pageFile}`);
            continue;
          }
          if (fragment !== undefined && (!fragment || !new RegExp(`\\bid="${fragment.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}"`).test(targetHtml))) {
            problems.push(`${name}: missing #${fragment} in help/${lang}/${pageFile}`);
          }
        }
      }
      return problems;
    };

    for (const [name, html] of Object.entries(pages)) {
      expect(verifyPage(name, html), name).toEqual([]);
    }
    // Broken More help fragment on sidepanel.html must fail verification.
    const brokenSidepanel = pages.sidepanel.replace('vjster.html#not-connected"', 'vjster.html#missing-topic"');
    expect(verifyPage("sidepanel-broken", brokenSidepanel).length).toBeGreaterThan(0);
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
    const doc = documentFromPage(pages.sidepanel);
    translatePage(doc, () => "");
    expect(byId(doc, "help-link").getAttribute("href")).toBe(ENGLISH);
  });

  it("no link to INSTALL.md, no bare /releases download link, and no linkHelp message are left", () => {
    for (const [name, html] of Object.entries(pages)) {
      expect(html, name).not.toContain("INSTALL.md");
      expect(html, name).not.toContain("github.com/jbrick2070/streamdeck-fadester/releases");
      expect(html, name).not.toMatch(/data-i18n="linkHelp"/);
    }
    for (const lang of langs) expect(Object.keys(messages[lang]), lang).not.toContain("linkHelp");
    for (const file of readdirSync(join(EXT, "src"))) expect(readFileSync(join(EXT, "src", file), "utf8"), file).not.toMatch(/["']linkHelp["']/);
  });

  it("asks for the silent sidePanel permission alongside storage and alarms, in both source and store manifests", () => {
    expect(manifest.permissions).toEqual(["storage", "alarms", "scripting", "sidePanel"]);
    expect(manifest.host_permissions).toEqual(["*://*.youtube.com/*", "ws://127.0.0.1/*", "<all_urls>"]);
    expect(manifest.optional_host_permissions).toBeUndefined();
    expect(manifest.side_panel).toEqual({ default_path: "sidepanel.html" });
    expect((manifest.action as { default_popup?: unknown } | undefined)?.default_popup).toBeUndefined();
    const store = storeManifest(manifest);
    expect(store.permissions).toEqual(["storage", "alarms", "sidePanel"]);
    expect(store.host_permissions).toEqual(["*://*.youtube.com/*", "ws://127.0.0.1/*"]);
    expect(store.optional_host_permissions).toBeUndefined();
    expect(store.side_panel).toEqual({ default_path: "sidepanel.html" });
    expect(manifest.homepage_url).toBe(HELP_SITE);
  });
});
