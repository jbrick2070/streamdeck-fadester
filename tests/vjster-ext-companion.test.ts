// SPDX-License-Identifier: GPL-2.0-or-later
// The extension says it needs the VJster plugin and links to it: the options page's notice and links, the
// manifest's home page, and the page a first install opens.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const dir = join(__dirname, "..", "vjster-extension");
const pages = {
  options: readFileSync(join(dir, "options.html"), "utf8"),
  sidepanel: readFileSync(join(dir, "sidepanel.html"), "utf8")
};
const manifest = JSON.parse(readFileSync(join(dir, "manifest.json"), "utf8")) as Record<string, unknown>;
const background = readFileSync(join(dir, "src", "background.ts"), "utf8");
const REPO = "https://github.com/jbrick2070/streamdeck-fadester";
/** Fadester Help, the manifest's home page and the target of every Help link (help-everywhere design v2, A2). */
const HELP = "https://jbrick2070.github.io/streamdeck-fadester/help/";
const PRIVACY = `${REPO}/blob/main/docs/vjster/PRIVACY.md`;

describe("the extension says it needs the VJster plugin", () => {
  it("has the notice and three links in its box, Help first, each opening in a new tab", () => {
    for (const [pageName, html] of Object.entries(pages)) {
      expect(html, pageName).toContain('data-i18n="companionNote"');
      const box = /<p class="callout">([\s\S]*?)<\/p>/.exec(html)?.[1] ?? "";
      const links = [...box.matchAll(/<a ([^>]*)data-i18n="(link[A-Za-z]+)"/g)];
      expect(links.map((m) => m[2]), pageName).toEqual(["linkHelpSite", "linkGet", "linkPrivacy"]);
      for (const [, attributes, name] of links) {
        const href = /href="([^"]+)"/.exec(attributes)?.[1] ?? "";
        if (name === "linkPrivacy") expect(href, `${pageName} ${name}`).toBe(PRIVACY);
        else expect(href.startsWith(`${HELP}en/`), `${pageName} ${name}: ${href}`).toBe(true);
        expect(attributes, `${pageName} ${name}`).toContain('target="_blank"');
        expect(attributes, `${pageName} ${name}`).toContain("noopener");
      }
    }
  });

  it("names every companion in every language, in a description the store accepts", () => {
    const localeDir = join(dir, "_locales");
    const languages = readdirSync(localeDir);
    expect(languages.length).toBe(13);
    for (const language of languages) {
      const messages = JSON.parse(readFileSync(join(localeDir, language, "messages.json"), "utf8")) as Record<string, { message: string }>;
      const description = messages.extDescription.message;
      expect(description.length, language).toBeLessThanOrEqual(132);
      for (const name of ["Stream Deck", "OpenDeck", "TourBox", "Xbox"]) expect(description, `${language} description`).toContain(name);
      // The three programs that host VJster's link, by the names they have now; the notice also says where the plugins run.
      for (const key of ["companionNote", "portNote", "idNote"]) {
        const text = messages[key].message;
        for (const name of ["Fadester for OBS", "VJster", "Fadester Companion"]) expect(text, `${language} ${key}`).toContain(name);
        // Fadester for OBS and Fadester Companion come first; the standalone plugin is named after them, as the older one.
        const plugin = text.search(/VJster[- ](plugin|Plugin|plug-in|プラグイン|플러그인|插件|外掛程式|eklentisi)|plugin (de |do )?VJster|плагин(е)? VJster/);
        expect(plugin, `${language} ${key}`).toBeGreaterThan(text.indexOf("Fadester Companion"));
        expect(text.indexOf("Fadester Companion"), `${language} ${key}`).toBeGreaterThan(text.indexOf("Fadester for OBS"));
        expect(text, `${language} ${key}`).not.toContain("Fadester for TourBox");
      }
      for (const name of ["Stream Deck", "OpenDeck"]) expect(messages.companionNote.message, `${language} companionNote`).toContain(name);
      // Not connected: one item per program that hosts the link, and none says OBS must be open (FIX-8).
      expect(messages.linkDownCompanion.message, `${language} linkDownCompanion`).toContain("Fadester Companion");
      for (const name of ["Stream Deck", "OpenDeck", "VJster"]) expect(messages.linkDownDeck.message, `${language} linkDownDeck`).toContain(name);
      expect(messages.linkDownPort.message, `${language} linkDownPort`).toContain("VJster");
      for (const key of ["statusLinkDown", "linkDownCompanion", "linkDownDeck", "linkDownPort"]) expect(messages[key].message, `${language} ${key}`).not.toContain("OBS");
    }
  });

  it("names Fadester Help as the home page in the manifest", () => {
    expect(manifest.homepage_url).toBe(HELP);
  });

  it("opens the options page on a first install only, not on an update", () => {
    expect(background).toMatch(/onInstalled\.addListener\(\(details\) => \{\s*if \(details\.reason === "install"\) void chrome\.runtime\.openOptionsPage\(\);\s*\}\);/);
  });
});
