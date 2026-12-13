// SPDX-License-Identifier: GPL-2.0-or-later
// The Fadester help home (onboarding design v2, decision 3): one source (docs/help-src), built by
// scripts/help/build-help.ts into the GitHub Pages site and Fadester Companion's offline copy, and the Help links of the
// Stream Deck settings pages that open it.
import { existsSync, mkdtempSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { runInNewContext } from "node:vm";
import { describe, expect, it, vi } from "vitest";
import { buildHelp, checkBounds, flagValue, checkCallout, checkContrast, checkCovered, checkFramed, checkHelp, checkHighlights, checkStacked, contrast, contrastUntested, koreanParticles, literalObsLabels, mfLabelDrift, mfShownWords, SUITE_INSTALLER_FILENAME, textWidth, deckPicture, loadConfig, loadLocale, pageIds, pickLanguage, pictureProblems, untransformed } from "../scripts/help/build-help.js";
import { checkHelpTree } from "../scripts/help/check-archive.mjs";
import { checkReleasePins } from "../scripts/suite/check-release-pins.mjs";

// These tests build or check the whole help (13 languages, every picture and its checks): seconds on a CI runner,
// over vitest's 5 s default. One generous limit for the file, sized for the slowest runner.
vi.setConfig({ testTimeout: 120_000 });

const repo = join(__dirname, "..");
const read = (path: string): string => readFileSync(join(repo, path), "utf8");
const config = loadConfig();
const LANGUAGES = ["en", "de", "es", "fr", "it", "ja", "ko", "nl", "pt-BR", "ru", "tr", "zh-CN", "zh-TW"];

describe("the help home's source and builds", () => {
  it("passes its own check: 13 languages, every page, link and picture (the CI gate)", () => {
    expect(checkHelp("1.5.2")).toEqual([]);
  });

  // Midi Fadester's window and the Fadester Desk in Midi Fadester's own words (agy owner QA, finding 2: the Russian help
  // called the dock's Fade button "Затухание", the dock says "Переход"). The snapshot is tests/fixtures/mf-labels.json.
  it("names Midi Fadester's buttons and the Fadester Desk's as Midi Fadester shows them, in every language", () => {
    for (const lang of LANGUAGES) expect(mfLabelDrift(lang, (loadLocale(lang).ui ?? {}) as Record<string, unknown>), lang).toEqual([]);
    expect(mfLabelDrift("ru", { deskFade: "Затухание" })).toEqual([`ru: ui.deskFade is "Затухание", but Midi Fadester says "Переход" (Desk.SessionShort)`]);
    expect(mfLabelDrift("en", { deskNew: "New" })).toEqual(["en: ui.deskNew has no Midi Fadester key in HELP_MF_LABELS"]);
    // the snapshot has every label in all 13 languages, with no Qt mnemonic (&) left in
    const snapshot = JSON.parse(read("tests/fixtures/mf-labels.json")).labels as Record<string, Record<string, string>>;
    for (const [key, words] of Object.entries(snapshot)) {
      expect(Object.keys(words).sort(), key).toEqual([...LANGUAGES].sort());
      for (const text of Object.values(words)) expect(text, key).not.toMatch(/&/);
    }
    expect([mfShownWords("ON AIR  %1"), mfShownWords("Show video speed controls on the dock (needs VJster)", "Dialog.DeskVideo"), mfShownWords("在停靠窗口中显示（需要 VJster）", "Dialog.DeskVideo")])
      .toEqual(["ON AIR", "Show video speed controls on the dock", "在停靠窗口中显示"]);
    // Only the dock's video box drops its bracket: every other label is named whole, as its list shows it.
    expect(mfShownWords("Generic MIDI (Custom)", "Profile.Generic.Name")).toBe("Generic MIDI (Custom)");
    expect(mfLabelDrift("en", { mfGeneric: "Generic MIDI" })).toEqual([`en: ui.mfGeneric is "Generic MIDI", but Midi Fadester says "Generic MIDI (Custom)" (Profile.Generic.Name)`]);
  });

  // Codex QA 2026-11-29, findings 3, 4, 5 and 7: each first step works from a fresh start, in all 13 languages.
  it("sets up an unrecognised MIDI controller, gives a new scene a source, places a first key, and names OBS 33", () => {
    for (const lang of LANGUAGES) {
      const words = loadLocale(lang) as any;
      // 3. The controller list is Change controller's Layout: list. A controller without a crossfader: Set up under a
      //    fader strip, Switch scenes, Next, Done. Any other: Generic MIDI (Custom) keeps the APC40's binding, so Set up
      //    on the Crossfader strip, Switch scenes, Next, then Which hardware control? and Learn, move it, Done
      //    (Midi Fadester's mfd-setup-sheet.cpp: Learn starts by itself only on a strip with no control).
      const midi = words.pages.midi.steps;
      // Every key must be there, each after the one before (indexOf > the last, starting from -1: a missing key fails).
      const inOrder = (text: string, keys: string[]): void => {
        let at = -1;
        for (const key of keys) { const next = text.indexOf(key, at + 1); expect(next, `${lang}: ${key}`).toBeGreaterThan(at); at = next; }
      };
      // Step 3 opens Midi Fadester and picks the Layout (yours, or Generic MIDI (Custom)) for every controller but the
      // APC40 mkII, so step 4 starts in that window with the Layout chosen (codexfix review round 2, finding 1).
      inOrder(midi.plug.text, ["Akai APC40 mkII", "{{ui:obsTools}}", "{{ui:mfChangeController}}", "**{{ui:mfLayout}}**", "**{{ui:mfGeneric}}**"]);
      expect(JSON.stringify(midi.assign), lang).not.toContain("{{ui:mfLayout}}");
      // Step 4: two unnumbered choices, each named first (finding 2).
      const { nocross, other } = midi.assign.choices;
      inOrder(nocross.heading, ["Akai APC mini mk2", "Akai MIDImix", "Korg nanoKONTROL2", "Novation Launch Control XL"]);
      inOrder(nocross.text, ["{{ui:mfSetUp}}", "{{ui:mfSwitchScenes}}", "{{ui:mfNext}}", "{{ui:mfDone}}"]);
      inOrder(other.heading, ["{{ui:mfGeneric}}"]);
      inOrder(other.text, ["{{ui:mfSetUp}}", "{{ui:mfSwitchScenes}}", "{{ui:mfNext}}", "{{ui:mfWhichHardware}}", "{{ui:mfLearn}}", "{{ui:mfDone}}"]);
      expect(other.text, lang).toContain("**{{ui:mfCrossfader}}**");
      // 4. The Mini's first step needs a visible source: OBS's Sources box and its + come first.
      for (const text of [words.pages["stream-deck-mini"].steps.try.text, words.pages.opendeck.steps.try.text] as string[]) {
        inOrder(text, ["**{{ui:obsSources}}**"]);
        inOrder(text, ["**+**", "{{plugin:layerOpNextSource}}", "{{plugin:layerOpShowHide}}"]);
      }
      // 5. No Starter and no Fadester key yet: drag an action from under Fadester for OBS in Stream Deck's action list
      //    onto a key first (Elgato's own OBS plugin has a Scene action too).
      const starter = words.shared.deckStarter.text as string;
      inOrder(words.pages["stream-deck"].otherDecks as string, ["**Fadester for OBS**", "{{action:scene-transition}}"]);
      // The Starter line's first "Fadester for OBS" is the action list's group; the second, the settings' line.
      inOrder(starter, ["**Fadester for OBS**", "{{action:scene-transition}}", "**Fadester for OBS**", "{{pi:layoutsSummary}}", "{{pi:layoutOpen}}"]);
      // 7. The T-bar safety gate accepts OBS 33 only (docs/TBAR-SAFETY-CONTRACT.md section 8): no "33 or newer".
      expect(words.pages.obs.steps.get.callout, lang).toBe("OBS Studio 33");
      expect(words.pages.obs.steps.get.text, lang).toMatch(/OBS 33/);
    }
    const english = loadLocale("en") as any;
    expect(english.pages.obs.steps.get.text).not.toMatch(/or newer/);
    expect(english.shared.deckStarter.text).toContain("Under **Fadester for OBS** in the action list on the right of the Stream Deck window");
    expect(english.ui.mfGeneric).toBe("Generic MIDI (Custom)");
    // The two controller paths are an unnumbered either / or, not numbered parts.
    const midiPage = buildHelp("web", "1.5.2").get("help/en/midi.html")!;
    expect(midiPage.match(/<ul class="choices">/g)).toHaveLength(1);
    expect(midiPage.match(/<span class="choice-name">/g)).toHaveLength(2);
    expect(midiPage).not.toContain('<ol class="parts">');
    // Studio Mode on before a strip is set up (a Switch scenes strip shows Turn on Studio Mode instead of Set up, and
    // Next waits for it), within the 5-step limit.
    expect(config.pages.midi.steps!.map((step) => step.id)).toEqual(["install", "studio", "plug", "assign", "try"]);
  });

  it("is in the suite's 13 languages, with the folder names Midi Fadester's ? already uses", () => {
    expect(config.languages).toEqual(LANGUAGES);
    const site = buildHelp("web", "1.5.2");
    // Midi Fadester's Fadester Desk ? opens help/<language>/fadester-desk.html: that address is fixed.
    for (const language of LANGUAGES) expect(site.has(`help/${language}/fadester-desk.html`), language).toBe(true);
    expect(config.site).toBe("https://jbrick2070.github.io/streamdeck-fadester/help/");
  });

  it("starts with \"What do you have?\": every controller, no controller, OBS first steps and VJster", () => {
    const start = buildHelp("web", "1.5.2").get("help/en/index.html")!;
    expect(start).toContain("What do you have?");
    for (const page of ["midi", "stream-deck", "opendeck", "tourbox", "xbox", "mouse", "obs", "vjster", "fadester-desk"]) {
      expect(start, page).toContain(`href="${page}.html"`);
    }
    expect(start).toContain("Mouse or keyboard");
  });

  it("links the Fadester Desk topic, tagged Optional — for power users, from every guide", () => {
    const site = buildHelp("web", "1.5.2");
    for (const language of LANGUAGES) {
      const tag = loadLocale(language).ui as Record<string, string>;
      for (const id of pageIds(config, "web").filter((id) => !["fadester-desk", "tourbox-controls"].includes(id))) {
        const page = site.get(`help/${language}/${id}.html`)!;
        expect(page, `${language}/${id}`).toContain('href="fadester-desk.html"');
        expect(page, `${language}/${id}`).toContain(tag.optionalTag.replace(/'/g, "&#39;"));
      }
      expect(site.get(`help/${language}/fadester-desk.html`), language).toContain(tag.optionalTag.replace(/'/g, "&#39;"));
    }
  });

  it("gives every guide 3 to 5 steps, one picture each, ending with one action and what you should see", () => {
    for (const [id, page] of Object.entries(config.pages)) {
      if (page.kind !== "steps") continue;
      const steps = page.steps ?? [];
      expect(steps.length, id).toBeGreaterThanOrEqual(3);
      expect(steps.length, id).toBeLessThanOrEqual(5);
      expect(steps.at(-1)!.try, id).toBe(true);
      expect(steps.filter((step) => step.try).length, id).toBe(1);
    }
    const page = buildHelp("web", "1.5.2").get("help/en/stream-deck-plus.html")!;
    const tutorial = page.slice(page.indexOf('class="tutorial"'), page.indexOf('class="layouts"'));
    expect(tutorial.match(/<svg[^>]* class="pic" role="img"/g)?.length).toBe(4);
    expect(page).toContain("Step 4 of 4 — ");
    expect(page).toContain("You should see:");
  });

  it("explains each Stream Deck layout from profiles/layouts.json, Fadester Starter first with Start here", () => {
    const page = buildHelp("web", "1.5.2").get("help/en/stream-deck-plus.html")!;
    const layouts = page.slice(page.indexOf('class="layouts"'));
    expect(layouts.indexOf("Fadester Starter +")).toBeLessThan(layouts.indexOf("Source Desk +"));
    expect(layouts).toContain("Start here");
    expect(layouts).toContain("Needs Studio Mode");
    expect(layouts).toContain("You choose after loading");
    const plus = (JSON.parse(read("profiles/layouts.json")) as Array<{ deviceType: number }>).filter((layout) => layout.deviceType === 7);
    expect(layouts.match(/<li class="layout/g)?.length).toBe(plus.length);
  });

  it("has a language switch on every page", () => {
    for (const [path, page] of buildHelp("web", "1.5.2")) {
      if (!/^help\/[^/]+\/[^/]+\.html$/.test(path)) continue;
      for (const language of LANGUAGES) expect(page, path).toContain(`hreflang="${language}"`);
    }
  });

  it("moves only where movement matters, and not for people who ask for less motion", () => {
    const css = read("docs/help-src/templates/help.css");
    const animated = css.indexOf("@media (prefers-reduced-motion: no-preference)");
    expect(animated).toBeGreaterThan(0);
    expect(css.slice(0, animated)).not.toMatch(/\banimation:\s*(pulse|press|turn|slide|fade|tap|drag)/);
    // Dark first, a light variant when the system is light.
    expect(css).toContain("@media (prefers-color-scheme: light)");
    // Nothing from another server: no web fonts, no scripts, no frameworks.
    for (const file of readdirSync(join(repo, "docs/help-src/templates"))) {
      expect(read(`docs/help-src/templates/${file}`), file).not.toMatch(/https?:\/\/(?!jbrick2070\.github\.io)/);
    }
  });

  it("replaces the hand-kept guides and their generators", () => {
    for (const gone of ["tourbox/make-guide.cjs", "tourbox/macos/panel/make-guide.py", "tourbox/guide", "tourbox/macos/panel/guide"]) {
      expect(existsSync(join(repo, gone)), gone).toBe(false);
    }
    expect(read("tourbox/build.ps1")).toContain("scripts/help/build-help.ts --offline $bundle --platform windows");
    expect(read(".github/workflows/help-pages.yml")).toContain("actions/deploy-pages@");
    expect(read(".github/workflows/streamdeck-cross-platform.yml")).toContain("scripts/help/build-help.ts --check");
  });
});

describe("the OpenDeck page's install step on Windows", () => {
  it("puts OpenDeck's own Plugins first, then Suite Setup's real checkbox label, with OpenDeck quit first", () => {
    for (const language of LANGUAGES) {
      const text = (loadLocale(language) as any).pages.opendeck.steps.install.text.windows as string;
      const label = language === "en"
        ? /^en\.TaskOpenDeck=(.*)$/m.exec(read("installer/FadesterSuite.iss"))![1]!.trim()
        : /^TaskOpenDeck=(.*)$/m.exec(read(`installer/lang/${language}.isl`))![1]!.trim();
      expect(text, language).toContain(`**${label}**`);
      expect(text.indexOf("**Plugins**"), language).toBeLessThan(text.indexOf(`**${label}**`));
      expect(text, language).not.toContain("**OpenDeck**");
    }
  });
});

describe("the redirect pages pick the person's language", () => {
  it("takes the first language the help has, English included, and English when none", () => {
    expect(pickLanguage(["en-US", "de-DE"], LANGUAGES)).toBe("en");
    expect(pickLanguage(["zh-Hant-TW", "en"], LANGUAGES)).toBe("zh-TW");
    expect(pickLanguage(["zh-Hans-CN"], LANGUAGES)).toBe("zh-CN");
    // The script decides; the region only when there is no script.
    expect(pickLanguage(["zh-Hans-HK"], LANGUAGES)).toBe("zh-CN");
    expect(pickLanguage(["zh-Hant"], LANGUAGES)).toBe("zh-TW");
    expect(pickLanguage(["zh-HK"], LANGUAGES)).toBe("zh-TW");
    expect(pickLanguage(["zh_TW"], LANGUAGES)).toBe("zh-TW");
    expect(pickLanguage(["zh"], LANGUAGES)).toBe("zh-CN");
    expect(pickLanguage(["pt-PT", "fr"], LANGUAGES)).toBe("pt-BR");
    expect(pickLanguage(["sv-SE", "fr-CA"], LANGUAGES)).toBe("fr");
    expect(pickLanguage(["sv-SE", "fi"], LANGUAGES)).toBe("en");
    expect(pickLanguage([], LANGUAGES)).toBe("en");
    // The pages run the same function.
    for (const page of ["index.html", "help/index.html"]) expect(buildHelp("web", "1.5.2").get(page)).toContain("function(wanted,have)");
    expect(buildHelp("mac", "1.5.2").get("START-HERE.html")).toContain("function(wanted,have)");
  });
});

describe("the TourBox control list", () => {
  it("names the Tour button's own menu in every language (native.tourMenu)", () => {
    const labels = JSON.parse(read("tourbox/presets/locales.json")) as Record<string, Record<string, string>>;
    const site = buildHelp("web", "1.5.2");
    for (const language of LANGUAGES.filter((code) => code !== "en")) {
      const page = site.get(`help/${language}/tourbox-controls.html`)!;
      expect(page, language).toContain(labels[language]!["native.tourMenu"]!.replace(/'/g, "&#39;"));
      expect(page, language).not.toContain("Open OBS Fadester for TourBox");
    }
  });
});

describe("Help on the Stream Deck settings pages", () => {
  const ui = join(repo, "io.github.jbrick2070.fadester-for-obs.sdPlugin", "ui");
  const helpLink = read("io.github.jbrick2070.fadester-for-obs.sdPlugin/ui/help-link.js");

  it("is on every page of Fadester for OBS's two inspector families", () => {
    for (const page of readdirSync(ui).filter((name) => name.endsWith(".html"))) {
      const html = readFileSync(join(ui, page), "utf8");
      const family = html.includes('src="direct-pi.js"') ? "direct-pi.js" : "pi-common.js";
      expect(html.indexOf('src="help-link.js"'), page).toBeGreaterThan(0);
      expect(html.indexOf('src="help-link.js"'), page).toBeLessThan(html.indexOf(`src="${family}"`));
    }
    for (const runtime of ["direct-pi.js", "pi-common.js"]) expect(read(`io.github.jbrick2070.fadester-for-obs.sdPlugin/ui/${runtime}`)).toContain("window.FadesterHelp.mount(");
  });

  it("opens the help home's pages that exist: the deck's own, OpenDeck's, the Stream Deck page; VJster's for VJster", () => {
    const site = buildHelp("web", "1.5.2");
    expect(helpLink).toContain(`var SITE = "${config.site}";`);
    expect(helpLink).toContain('{ 0: "stream-deck-15", 1: "stream-deck-mini", 7: "stream-deck-plus" }');
    expect(helpLink).toContain('var OPENDECK = "opendeck";');
    const vjster = read("com.jbrick2070.vjster.sdPlugin/ui/vjster.js");
    expect(vjster).toContain(`var HELP_SITE = "${config.site}";`);
    expect(vjster).toContain('return HELP_SITE + code + "/vjster.html";');
    for (const source of [helpLink, vjster]) expect(source).toContain(JSON.stringify(LANGUAGES).replace(/,/g, ", "));
    for (const page of ["stream-deck-15", "stream-deck-mini", "stream-deck-plus", "stream-deck", "opendeck", "vjster"]) {
      for (const language of LANGUAGES) expect(site.has(`help/${language}/${page}.html`), `${language}/${page}`).toBe(true);
    }
    // The suite's copy of the VJster page is the same script.
    expect(read("io.github.jbrick2070.fadester-for-obs.sdPlugin/ui/vjster/vjster.js")).toBe(vjster);
    expect(read("io.github.jbrick2070.fadester-for-obs.sdPlugin/ui/vjster/vjster.html")).toContain('id="help"');
  });

  it("opens the deck's page in the page's language through Stream Deck's openUrl", () => {
    const window: Record<string, any> = {};
    runInNewContext(helpLink, { window, document: undefined });
    const help = window.FadesterHelp;
    const info = JSON.stringify({ devices: [{ id: "A", type: 7 }, { id: "B", type: 1 }, { id: "C", type: 2 }] });
    expect(help.url("zh_CN", help.deviceType(info, JSON.stringify({ device: "A" })))).toBe(`${config.site}zh-CN/stream-deck-plus.html`);
    expect(help.url("pt_BR", help.deviceType(info, JSON.stringify({ device: "B" })))).toBe(`${config.site}pt-BR/stream-deck-mini.html`);
    expect(help.url("de", help.deviceType(info, JSON.stringify({ device: "C" })))).toBe(`${config.site}de/stream-deck.html`);
    expect(help.url("xx", undefined)).toBe(`${config.site}en/stream-deck.html`);
    expect(help.url("ko", 7, true)).toBe(`${config.site}ko/opendeck.html`);

    // mount: a bar at the top of the page; a click sends openUrl with the address in the language of that moment.
    const listeners: Record<string, (event: unknown) => void> = {};
    const made: any[] = [];
    const element = (tag: string) => {
      const node: any = { tag, attributes: {} as Record<string, string>, children: [] as any[], textContent: "",
        setAttribute(name: string, value: string) { this.attributes[name] = value; },
        appendChild(child: any) { this.children.push(child); return child; },
        addEventListener(type: string, fn: (event: unknown) => void) { listeners[type] = fn; } };
      made.push(node);
      return node;
    };
    const body = element("body");
    body.insertBefore = (child: any) => { body.children.unshift(child); return child; };
    body.firstChild = element("p");
    const sent: unknown[] = [];
    let language = "fr";
    const page: Record<string, any> = {};
    runInNewContext(helpLink, { window: page, document: { body, createElement: element, getElementById: () => null } });
    const link = page.FadesterHelp.mount({ info, actionInfo: JSON.stringify({ device: "A" }), send: (m: unknown) => sent.push(m), language: () => language, label: () => "Aide" });
    expect(body.children[0].attributes.class).toBe("pi-topbar");
    expect(link.textContent).toBe("Aide");
    expect(link.attributes["data-i18n"]).toBe("helpLink");
    language = "ja";
    let prevented = false;
    listeners.click({ preventDefault: () => { prevented = true; } });
    expect(prevented).toBe(true);
    expect(sent).toEqual([{ event: "openUrl", payload: { url: `${config.site}ja/stream-deck-plus.html` } }]);
    // A Language change: the address follows at once (hover and copy show it); the plugin says OpenDeck: its page.
    language = "de";
    page.FadesterHelp.refresh();
    expect(link.attributes.href).toBe(`${config.site}de/stream-deck-plus.html`);
    page.FadesterHelp.setOpenDeck(true);
    expect(link.attributes.href).toBe(`${config.site}de/opendeck.html`);

    // Stream Deck's info names OpenDeck: the plugin's "no" does not undo it.
    const second: Record<string, any> = {};
    const body2 = element("body");
    runInNewContext(helpLink, { window: second, document: { body: body2, createElement: element, getElementById: () => null } });
    const link2 = second.FadesterHelp.mount({ info: JSON.stringify({ application: { platform: "OpenDeck" }, devices: [] }), actionInfo: "{}", send: () => undefined, language: () => "en" });
    second.FadesterHelp.setOpenDeck(false);
    expect(link2.attributes.href).toBe(`${config.site}en/opendeck.html`);
    // The Midi Fadester pages hear it from the plugin too (PropertyInspectorBridge: isOpenDeck).
    expect(read("io.github.jbrick2070.fadester-for-obs.sdPlugin/ui/pi-common.js")).toContain("window.FadesterHelp.setOpenDeck(p.isOpenDeck === true);");
    expect(read("src/pi/pi-bridge.ts")).toContain("isOpenDeck: this.transport.isOpenDeck?.() === true");
    expect(read("src/plugin.ts")).toContain("isOpenDeck: () => isRunningInOpenDeck(pluginDir)");
    // And the other pages (direct-pi.js) from the same flag, through DirectObsPropertyInspectorBridge.
    expect(read("io.github.jbrick2070.fadester-for-obs.sdPlugin/ui/direct-pi.js")).toContain("window.FadesterHelp.setOpenDeck(currentState.isOpenDeck === true ||");
    expect(read("src/pi/direct-obs-bridge.ts")).toContain("isOpenDeck: this.transport.isOpenDeck?.() === true");
    // The same read-only check as the T-bar hello: a fresh OpenDeck with no profiles/ yet still opens the OpenDeck page.
    expect(read("src/plugin.ts").match(/isOpenDeck: \(\) => isRunningInOpenDeck\(pluginDir\)/g)).toHaveLength(2);
    expect(read("src/plugin.ts")).not.toMatch(/isOpenDeck: \(\) => isOpenDeckInstall/);
    // and the starter's state the page shows (it refuses the Stream Deck layouts in OpenDeck) by the same check
    expect(read("src/plugin.ts")).toContain("if (!isRunningInOpenDeck(pluginDir)) return undefined;");
  });

  it("says Help in the runtime texts the pages load (ui/i18n.js, both VJster copies)", () => {
    const expected = ["Help", "Hilfe", "Ayuda", "Aide", "Aiuto", "ヘルプ", "도움말", "Hulp", "Ajuda", "Справка", "Yardım", "帮助", "說明"];
    const fadester: Record<string, any> = {};
    runInNewContext(read("io.github.jbrick2070.fadester-for-obs.sdPlugin/ui/i18n.js"), { window: fadester, document: undefined, navigator: { language: "en" } });
    expect(LANGUAGES.map((language) => { fadester.FadesterI18n.setResolved(language.replace("-", "_")); return fadester.FadesterI18n.t("helpLink"); })).toEqual(expected);
    for (const file of ["com.jbrick2070.vjster.sdPlugin/ui/i18n.js", "io.github.jbrick2070.fadester-for-obs.sdPlugin/ui/vjster/i18n.js"]) {
      const vj: Record<string, any> = {};
      runInNewContext(read(file), { window: vj });
      expect(LANGUAGES.map((language) => vj.VJSTER_PI_STRINGS[language.replace("-", "_")].pi.help), file).toEqual(expected);
    }
    // The VJster page keeps Help in the page's language when the Language changes.
    expect(read("com.jbrick2070.vjster.sdPlugin/ui/vjster.js")).toMatch(/lang = m\.resolved;\s+translatePage\(\);\s+document\.getElementById\("help"\)\.setAttribute\("href", helpUrl\(\)\);/);
    expect(read("io.github.jbrick2070.fadester-for-obs.sdPlugin/ui/direct-pi.js")).toContain("window.FadesterHelp.refresh();");
    expect(read("io.github.jbrick2070.fadester-for-obs.sdPlugin/ui/pi-common.js")).toContain("window.FadesterHelp.refresh();");
  });

  it("says Help in all 13 languages, as Fadester Companion does (OBS's own word for Help)", () => {
    for (const [plugin, key] of [["io.github.jbrick2070.fadester-for-obs.sdPlugin", "helpLink"], ["com.jbrick2070.vjster.sdPlugin", "help"]] as const) {
      const words = LANGUAGES.map((language) => {
        const file = JSON.parse(read(`${plugin}/${language.replace("-", "_")}.json`)) as { Localization: { pi: Record<string, string> } };
        return file.Localization.pi[key];
      });
      expect(words, plugin).toEqual(["Help", "Hilfe", "Ayuda", "Aide", "Aiuto", "ヘルプ", "도움말", "Hulp", "Ajuda", "Справка", "Yardım", "帮助", "說明"]);
    }
  });
});

describe("the picture check's own coordinates", () => {
  it("leaves out transformed groups, and a self-closing <g/> opens none", () => {
    expect(untransformed('<g transform="scale(2)"><rect id="a"/></g><rect id="b"/>')).toBe('<rect id="b"/>');
    expect(untransformed('<g class="x"/><rect id="a"/><g transform="scale(2)"><rect id="b"/></g><rect id="c"/>'))
      .toBe('<g class="x"/><rect id="a"/><rect id="c"/>');
    expect(untransformed('<g transform="scale(2)"/><rect id="a"/>')).toBe('<rect id="a"/>');
    expect(untransformed('<g transform="scale(2)"><g/><rect id="a"/></g><rect id="b"/>')).toBe('<rect id="b"/>');
  });

  it("finds a callout that covers a highlighted control or its own dot, also after a self-closing <g/>", () => {
    const pill = '<rect class="co-pill" x="100" y="100" width="200" height="34" rx="17"/>';
    const check = (svg: string): boolean => { pictureProblems.clear(); checkCallout(svg, "t"); const found = pictureProblems.size > 0; pictureProblems.clear(); return found; };
    expect(check(`<svg>${pill}<circle class="co-dot" cx="400" cy="300" r="5"/></svg>`)).toBe(false);
    expect(check(`<svg><g transform="scale(2)"/>${pill}<circle class="co-dot" cx="150" cy="110" r="5"/></svg>`)).toBe(true);
    expect(check(`<svg><g class="x"/>${pill}<rect class="hl-ring pulse" x="120" y="90" width="40" height="40" rx="8"/></svg>`)).toBe(true);
    expect(check(`<svg>${pill}<g transform="translate(5 5)"><circle class="co-dot" cx="150" cy="110" r="5"/></g></svg>`)).toBe(false);
  });

  it("finds a label that runs past the highlight behind it", () => {
    const problems = (svg: string): number => { pictureProblems.clear(); checkHighlights(svg, "t"); const n = pictureProblems.size; pictureProblems.clear(); return n; };
    const soft = (width: number) => `<svg viewBox="0 0 640 400"><rect class="hl-soft" x="284" y="56" width="${width}" height="22" rx="6"/>`;
    expect(problems(`${soft(104)}<text class="tx" x="292" y="71" data-fit="104">Herramientas</text></svg>`)).toBe(1);
    expect(problems(`${soft(114)}<text class="tx" x="292" y="71" data-fit="104">Herramientas</text></svg>`)).toBe(0);
    // A label outside the highlight is not its business.
    expect(problems(`${soft(40)}<text class="tx" x="400" y="71" data-fit="104">Herramientas</text></svg>`)).toBe(0);
  });

  it("finds a label under a filled shape drawn after it, but not a dimmed backdrop or a label drawn again on top", () => {
    const problems = (svg: string): number => { pictureProblems.clear(); checkCovered(svg, "t"); const n = pictureProblems.size; pictureProblems.clear(); return n; };
    const label = (fit: number) => `<text class="tx-on" x="176" y="84" style="font-size:12px" data-fit="${fit}">AUF SENDUNG</text>`;
    // desk-try before: the scene bar at 252 lay over the on-air label's box (176..310).
    expect(problems(`<svg>${label(134)}<rect class="fade-up" x="252" y="72" width="56" height="14" rx="4" fill="#fff"/></svg>`)).toBe(1);
    expect(problems(`<svg>${label(92)}<rect class="fade-up" x="274" y="72" width="34" height="14" rx="4" fill="#fff"/></svg>`)).toBe(0);
    // Unfilled shapes cover nothing.
    expect(problems(`<svg>${label(134)}<rect class="hl-ring" x="170" y="66" width="150" height="26"/><rect x="200" y="70" width="20" height="10" fill="none"/></svg>`)).toBe(0);
    // A dimmed backdrop under a dialog, and a label shown highlighted on top of the part's copy.
    expect(problems(`<svg><g opacity=".35">${label(134)}</g><rect class="win" x="150" y="60" width="200" height="40"/></svg>`)).toBe(0);
    expect(problems(`<svg>${label(134)}<rect class="hl" x="170" y="70" width="150" height="20"/>${label(134)}</svg>`)).toBe(0);
  });

  it("finds a callout over any words, also over words an animation carries under it", () => {
    const problems = (svg: string): number => { pictureProblems.clear(); checkCallout(svg, "t"); const n = pictureProblems.size; pictureProblems.clear(); return n; };
    const pill = '<g class="co"><rect class="co-pill" x="60" y="110" width="300" height="34" rx="17"/><text class="co-text" x="210" y="133">Drag</text></g>';
    // Plain words (no data-fit) under the pill.
    expect(problems(`<svg>${pill}<text class="tx-h" x="168" y="134" style="font-size:18px">128 BPM</text></svg>`)).toBe(1);
    expect(problems(`<svg>${pill}<text class="tx-h" x="168" y="200" style="font-size:18px">128 BPM</text></svg>`)).toBe(0);
    // A title that starts clear of the pill but is dragged across it (desk-place before), and one that never meets it.
    const drag = (y: number) => `<g class="drag" style="--dx:178px;--dy:-24px"><text class="tx-on" x="288" y="${y}" style="font-size:12px">Fadester Desk</text></g>`;
    expect(problems(`<svg>${pill}${drag(158)}</svg>`)).toBe(1);
    expect(problems(`<svg>${pill.replace('y="110"', 'y="40"')}${drag(158)}</svg>`)).toBe(0);
  });

  it("finds words drawn over each other, unless they are a fade-down / fade-up pair (only the fade-up shows still)", () => {
    const problems = (svg: string): number => { pictureProblems.clear(); checkStacked(svg, "t"); const n = pictureProblems.size; pictureProblems.clear(); return n; };
    const at = (words: string, classes = "tx-h") => `<text class="${classes}" x="123" y="154" text-anchor="middle">${words}</text>`;
    expect(problems(`<svg>${at("1x")}${at("1.5x")}</svg>`)).toBe(1);
    expect(problems(`<svg>${at("1x", "tx-h fade-down")}${at("1.5x", "tx-h fade-up")}</svg>`)).toBe(0);
    // The same words twice ghost each other (obs-get's title before); drawn again over a solid highlight, they do not.
    expect(problems(`<svg>${at("1x")}${at("1x")}</svg>`)).toBe(1);
    expect(problems(`<svg>${at("1x")}<rect class="hl-soft" x="90" y="120" width="70" height="50"/>${at("1x")}</svg>`)).toBe(1);
    expect(problems(`<svg>${at("1x")}<rect class="hl" x="90" y="120" width="70" height="50"/>${at("1x")}</svg>`)).toBe(0);
    // Still (reduced motion), help.css hides the fade-down: it sets that outside the media query that runs the loops.
    const css = read("docs/help-src/templates/help.css");
    expect(css.indexOf(".fade-down { opacity: 0; }")).toBeGreaterThan(-1);
    expect(css.indexOf(".fade-down { opacity: 0; }")).toBeLessThan(css.indexOf("@media (prefers-reduced-motion: no-preference)"));
  });

  it("finds a shape poking out of its window, also where a slide carries it", () => {
    const problems = (svg: string): number => { pictureProblems.clear(); checkFramed(svg, "t"); const n = pictureProblems.size; pictureProblems.clear(); return n; };
    const win = '<rect class="win" x="420" y="60" width="196" height="280" rx="14"/>';
    expect(problems(`<svg>${win}<rect class="ink slide-y" x="598" y="270" width="20" height="10" style="--slide:-150px"/></svg>`)).toBe(1);
    expect(problems(`<svg>${win}<rect class="ink slide-y" x="594" y="270" width="16" height="10" style="--slide:-150px"/></svg>`)).toBe(0);
    // Inside at rest, slid out of the top.
    expect(problems(`<svg>${win}<rect class="ink slide-y" x="594" y="100" width="16" height="10" style="--slide:-150px"/></svg>`)).toBe(1);
    // Callouts, rings and another window are not the window's own.
    expect(problems(`<svg>${win}<rect class="co-pill" x="500" y="40" width="200" height="34"/><rect class="hl-ring" x="410" y="50" width="40" height="40"/></svg>`)).toBe(0);
  });

  it("judges a label under a shape where animations carry them, and skips what is never drawn or unfilled", () => {
    const problems = (svg: string): number => { pictureProblems.clear(); checkCovered(svg, "t"); const n = pictureProblems.size; pictureProblems.clear(); return n; };
    const label = '<text class="tx-m" x="436" y="212" data-fit="152">Program</text>';
    expect(problems(`<svg>${label}<rect class="ink slide-y" x="594" y="270" width="16" height="10" style="--slide:-150px"/></svg>`)).toBe(0);
    expect(problems(`<svg>${label}<rect class="ink slide-y" x="560" y="270" width="16" height="10" style="--slide:-150px"/></svg>`)).toBe(1);
    expect(problems(`<svg>${label}<g class="drag" style="--dx:-200px;--dy:0px"><rect x="700" y="195" width="20" height="20"/></g></svg>`)).toBe(1);
    expect(problems(`<svg>${label}<defs><clipPath id="c"><rect x="436" y="195" width="50" height="20"/></clipPath></defs></svg>`)).toBe(0);
    expect(problems(`<svg>${label}<rect x="436" y="195" width="50" height="20" style="fill:none;stroke:red"/></svg>`)).toBe(0);
  });

  it("measures words in both themes against what they are drawn on (WCAG contrast)", () => {
    const problems = (svg: string): string[] => { pictureProblems.clear(); checkContrast(svg, "t"); const found = [...pictureProblems]; pictureProblems.clear(); return found; };
    expect(contrast([255, 255, 255], [0, 0, 0])).toBeCloseTo(21, 0);
    const strip = '<rect class="dev-strip" x="48" y="118" width="150" height="56" rx="10"/>';
    // vjster-try before: --orange-soft turns dark brown in the light theme, on the strip that stays dark.
    const before = problems(`<svg>${strip}<text class="tx-h fade-up" x="123" y="154" text-anchor="middle" style="fill:var(--orange-soft)">1.5x</text></svg>`);
    expect(before).toHaveLength(1);
    expect(before[0]).toContain("light theme");
    expect(problems(`<svg>${strip}<text class="tx-h fade-up" x="123" y="154" text-anchor="middle" style="fill:var(--dev-strip-accent)">1.5x</text></svg>`)).toEqual([]);
    // A title bar drawn as a path is the backdrop of its title.
    expect(problems('<svg><rect class="win" x="276" y="140" width="138" height="200"/><path class="hl" d="M276 152a12 12 0 0 1 12-12h114a12 12 0 0 1 12 12v12H276z"/><text class="tx-on" x="288" y="158" style="font-size:12px">Fadester Desk</text></svg>')).toEqual([]);
  });

  it("puts the Korean particle that fits how an app's words end", () => {
    const labels: Record<string, string> = { a: "손쉬운 사용: 필요", b: "허용…", c: "Fade", d: "설정", e: "파일" };
    const check = (text: string) => koreanParticles(text, (_kind, key) => labels[key]!);
    expect(check("**{{companion:a}}**이라고 나오면 **{{companion:b}}**를 클릭")).toHaveLength(2);
    expect(check("**{{companion:a}}**라고 나오면 **{{companion:b}}**을 클릭")).toEqual([]);
    // Words that end in no Hangul are left alone.
    expect(check("**{{ui:c}}**를 클릭")).toEqual([]);
    // 으로 after a final consonant, 로 after a vowel or ㄹ.
    expect(check("**{{ui:d}}**으로 이동")).toEqual([]);
    expect(check("**{{ui:d}}**로 이동")).toHaveLength(1);
    expect(check("**{{ui:e}}**로 이동")).toEqual([]);
  });

  it("leaves a dragged window's own shapes and words hidden under a shape alone", () => {
    const framed = (svg: string): number => { pictureProblems.clear(); checkFramed(svg, "t"); const n = pictureProblems.size; pictureProblems.clear(); return n; };
    const obs = '<rect class="win" x="24" y="24" width="592" height="352"/>';
    expect(framed(`<svg>${obs}<g class="drag" style="--dx:178px;--dy:-24px"><rect class="win" x="276" y="140" width="138" height="200"/><rect class="hl" x="288" y="176" width="54" height="16"/></g></svg>`)).toBe(0);
    expect(framed(`<svg>${obs}<g class="drag" style="--dx:300px;--dy:0px"><rect class="hl" x="288" y="176" width="54" height="16"/></g></svg>`)).toBe(1);
    const stacked = (svg: string): number => { pictureProblems.clear(); checkStacked(svg, "t"); const n = pictureProblems.size; pictureProblems.clear(); return n; };
    const text = (words: string) => `<text class="tx" x="100" y="100">${words}</text>`;
    expect(stacked(`<svg>${text("Old")}<rect class="win" x="90" y="80" width="120" height="40"/>${text("New")}</svg>`)).toBe(0);
    expect(stacked(`<svg>${text("Old")}${text("New")}</svg>`)).toBe(1);
  });

  it("sizes a label by the first of its classes that has a size, and counts accented capitals as capitals", () => {
    expect(textWidth("À", 10)).toBeCloseTo(textWidth("A", 10));
    expect(textWidth("É", 10)).toBeGreaterThan(textWidth("é", 10));
    const problems = (svg: string): number => { pictureProblems.clear(); checkStacked(svg, "t"); const n = pictureProblems.size; pictureProblems.clear(); return n; };
    // At tx-h's 20 px the two meet; measured at 15 px they would not.
    expect(problems('<svg><text class="tx-h fade-up" x="100" y="100">WIDE WORDS</text><text class="tx-h" x="100" y="117">Under</text></svg>')).toBe(1);
  });

  it("counts a see-through highlight as hiding nothing, and says which words it could not test for contrast", () => {
    const covered = (svg: string): number => { pictureProblems.clear(); checkCovered(svg, "t"); const n = pictureProblems.size; pictureProblems.clear(); return n; };
    const label = '<text class="tx-m" x="100" y="100" data-fit="80">Tools</text>';
    expect(covered(`<svg>${label}<rect class="hl-soft" x="90" y="80" width="100" height="30"/></svg>`)).toBe(0);
    expect(covered(`<svg>${label}<rect class="win-btn" x="90" y="80" width="100" height="30"/></svg>`)).toBe(1);
    contrastUntested.clear();
    pictureProblems.clear();
    checkContrast('<svg><rect class="pic-bg" width="640" height="400"/><rect class="hl-soft" x="90" y="80" width="100" height="30"/><text class="tx" x="100" y="100">Tools</text></svg>', "t");
    expect([...contrastUntested]).toEqual(['t: "Tools" (see-through backdrop)']);
    expect(pictureProblems.size).toBe(0);
    contrastUntested.clear();
  });

  it("does not measure a shape or words placed by percentage", () => {
    const covered = (svg: string): number => { pictureProblems.clear(); checkCovered(svg, "t"); const n = pictureProblems.size; pictureProblems.clear(); return n; };
    const label = '<text class="tx-m" x="100" y="100" data-fit="80">Tools</text>';
    expect(covered(`<svg>${label}<rect x="10%" y="80" width="100" height="30"/></svg>`)).toBe(0);
    // A missing position is 0, as SVG draws it.
    expect(covered(`<svg>${label}<rect width="200" height="200"/></svg>`)).toBe(1);
  });

  it("names OBS's own words for what the help points at in OBS", () => {
    // From OBS Studio's own locale files (frontend/data/locale, obs-websocket data/locale), checked on 29 November 2026.
    const ui = (language: string) => (loadLocale(language) as any).ui;
    expect(ui("zh-TW").obsProgram).toBe("展示");
    expect(ui("ko").obsEnableWs).toBe("WebSocket 서버 사용");
    expect(ui("zh-CN").obsEnableWs).toBe("开启 WebSocket 服务器");
    expect(ui("it").obsWebsocket).toBe("Impostazioni server WebSocket");
  });

  it("keeps shapes inside the picture as the other checks read them", () => {
    const problems = (body: string): number => { pictureProblems.clear(); checkBounds(`<svg viewBox="0 0 640 400">${body}</svg>`, "t"); const n = pictureProblems.size; pictureProblems.clear(); return n; };
    // A percentage position is not measured; a missing one is 0 (a circle without cx pokes out of the left).
    expect(problems('<rect x="80%" y="10" width="300" height="100"/>')).toBe(0);
    expect(problems('<circle cy="50" r="20"/>')).toBe(1);
    expect(problems('<circle cx="30" cy="50" r="20"/>')).toBe(0);
    // Nothing in <defs>, <clipPath> or <mask> is drawn.
    expect(problems('<defs><clipPath id="c"><rect x="-50" y="0" width="100" height="100"/></clipPath></defs>')).toBe(0);
    // Wherever an animation carries it.
    expect(problems('<g class="drag" style="--dx:200px;--dy:0px"><rect x="500" y="10" width="100" height="50"/></g>')).toBe(1);
  });

  it("counts a fading shape as solid for part of its loop, whatever its opacity attribute says", () => {
    const problems = (svg: string): number => { pictureProblems.clear(); checkCovered(svg, "t"); const n = pictureProblems.size; pictureProblems.clear(); return n; };
    const label = '<text class="tx-on" x="176" y="84" style="font-size:12px" data-fit="134">AUF SENDUNG</text>';
    expect(problems(`<svg>${label}<rect class="fade-down" x="252" y="72" width="56" height="14" fill="#fff" opacity=".55"/></svg>`)).toBe(1);
    expect(problems(`<svg>${label}<rect x="252" y="72" width="56" height="14" fill="#fff" opacity=".55"/></svg>`)).toBe(0);
  });

  it("puts a Korean particle after a bracketed gloss by the words before it", () => {
    expect(koreanParticles("**{{ui:obsDocks}}**(Docks)를 클릭", () => "독")).toHaveLength(1);
    expect(koreanParticles("**{{ui:obsDocks}}**(Docks)을 클릭", () => "독")).toEqual([]);
  });

  it("checks the particle after words written out in bold too, and never allows both of a pair", () => {
    const none = () => { throw new Error("no placeholder here"); };
    // 설치 ends in a vowel: 를 (agy review 2 of the Companion setup found **설치**을)
    expect(koreanParticles("**설치**을 클릭하세요", none)).toHaveLength(1);
    expect(koreanParticles("**설치**를 클릭하세요", none)).toEqual([]);
    expect(koreanParticles("**마침**이 시작해요", none)).toEqual([]);
    expect(koreanParticles("**마침**가 시작해요", none)).toHaveLength(1);
    expect(koreanParticles("**취소**을(를) 클릭하세요", none)).toHaveLength(1);
    // words that do not end in Hangul are left alone
    expect(koreanParticles("**Plugins**를 클릭", none)).toEqual([]);
    // a bold span with no particle never lends its closing ** to the next span (agy review 3)
    expect(koreanParticles("**A** 그리고 **이 버튼**를 클릭", none)).toEqual(["\"이 버튼\" takes 을, not 를 (**이 버튼**를)"]);
    expect(koreanParticles("**A** 그리고 **이 버튼**을 클릭", none)).toEqual([]);
    expect(koreanParticles("**설정** 다음 **설치**을 클릭", none)).toHaveLength(1);
  });

  it("names OBS's on-screen words in English through their placeholders", () => {
    expect(literalObsLabels({ ui: { obsPreview: "Preview" }, pages: { a: "Put it in Preview." } })).toHaveLength(1);
    expect(literalObsLabels({ ui: { obsPreview: "Preview" }, pages: { a: "Put it in **{{ui:obsPreview}}**." } })).toEqual([]);
    // macOS's System Settings is not OBS's Settings.
    expect(literalObsLabels({ ui: { obsSettings: "Settings" }, pages: { a: "Open **System Settings → Privacy & Security**." } })).toEqual([]);
    expect(literalObsLabels(loadLocale("en"))).toEqual([]);
  });

  it("finds an OBS label in any case where it is used as the label, and leaves ordinary words alone", () => {
    const named = (text: string, ui: Record<string, string> = { obsStudioMode: "Studio Mode", obsPreview: "Preview", obsScenes: "Scenes", obsFile: "File" }) =>
      literalObsLabels({ ui, pages: { a: text } }).length;
    // Lowercase, but plainly the label: after turn on / click, before pane / menu, in bold, in quotes.
    expect(named("Turn on studio mode in OBS.")).toBe(1);
    expect(named("Then click preview.")).toBe(1);
    expect(named("Look at the preview pane.")).toBe(1);
    expect(named("Open the file menu.")).toBe(1);
    expect(named("Put it in **preview**.")).toBe(1);
    expect(named("Put it in “Preview”.")).toBe(1);
    // Title Case in the middle of a sentence.
    expect(named("Put the next scene in Preview.")).toBe(1);
    // Ordinary words: a capital that only starts a sentence, lowercase prose, and the allow-list.
    expect(named("Preview changes to the next scene.")).toBe(0);
    expect(named("It works. Scenes are what OBS switches between.")).toBe(0);
    expect(named("Make two scenes, then press the key.")).toBe(0);
    expect(named("Press ⌘V and Return, and open the file.")).toBe(0);
    expect(named("It fades with your transition.", { obsTransition: "Transition" })).toBe(0);
  });

  it("links every external address from some text, including Microsoft Store, and keeps release & manifest URLs on /latest and Help", () => {
    const english = JSON.stringify(loadLocale("en"));
    for (const name of Object.keys(config.external)) expect(english, name).toContain(`](ext:${name})`);
    expect(config.external.msStore).toBe("https://apps.microsoft.com/detail/9PN7D3P2X7F4");
    expect(config.external.mfReleases).toBe("https://github.com/jbrick2070/midi-fadester/releases/latest");
    expect(config.external.suiteReleases).toBe("https://github.com/jbrick2070/streamdeck-fadester/releases/latest");
    for (const language of LANGUAGES) {
      const loc = loadLocale(language) as any;
      expect(loc.shared.companionInstall.text.windows, language).toContain("](ext:msStore)");
      expect(loc.shared.companionInstall.text.windows, language).toContain("](page:setup)");
      expect(loc.shared.companionInstall.text.mac, language).toContain("Fadester-Suite-<version>-macOS.dmg");
      expect(loc.shared.companionInstall.text.mac, language).toContain("](page:companion-mac)");
      expect(loc.shared.deckInstall.text.windows, language).toContain("](page:setup)");
      expect(loc.pages.midi.steps.install.text.windows, language).toContain("](page:setup)");
      expect(loc.pages.opendeck.steps.install.text.windows, language).toContain("](page:setup)");
      expect(loc.pages.setup.topics.get.text, language).toContain("](ext:suiteReleases)");
    }
    for (const manifestPath of ["io.github.jbrick2070.fadester-for-obs.sdPlugin/manifest.json", "com.jbrick2070.vjster.sdPlugin/manifest.json"]) {
      expect(JSON.parse(read(manifestPath)).URL, manifestPath).toBe("https://jbrick2070.github.io/streamdeck-fadester/help/");
    }
    for (const file of ["src/types/contract.ts", "io.github.jbrick2070.fadester-for-obs.sdPlugin/ui/pi-common.js", "packages/streamdeck-fadester-shared/src/obs/obs-vendor-client.ts"]) {
      expect(read(file), file).toContain("https://github.com/jbrick2070/midi-fadester/releases/latest");
      expect(read(file), file).not.toMatch(/midi-fadester\/releases(?![/])/);
    }
  });

  it("counts a highlight ring's stroke and pulse, and keeps every shape inside the picture", () => {
    const pill = '<rect class="co-pill" x="100" y="100" width="200" height="34" rx="17"/>';
    const problems = (run: () => void): number => { pictureProblems.clear(); run(); const n = pictureProblems.size; pictureProblems.clear(); return n; };
    // 3 px below the pill: clear as a shape, but its stroke and pulse reach the pill.
    expect(problems(() => checkCallout(`<svg>${pill}<rect class="hl-ring" x="120" y="137" width="40" height="40"/></svg>`, "t"))).toBe(1);
    expect(problems(() => checkCallout(`<svg>${pill}<rect class="hl-ring" x="120" y="150" width="40" height="40"/></svg>`, "t"))).toBe(0);
    expect(problems(() => checkCallout(`<svg>${pill}<rect class="hl-ring pulse" x="120" y="142" width="240" height="40"/></svg>`, "t"))).toBe(1);
    const view = (body: string) => `<svg viewBox="0 0 640 400">${body}</svg>`;
    expect(problems(() => checkBounds(view('<rect x="10" y="17" width="100" height="398"/>'), "t"))).toBe(1);
    expect(problems(() => checkBounds(view('<circle cx="320" cy="200" r="40"/><rect width="640" height="400"/>'), "t"))).toBe(0);
    // Every deck drawing, with and without its callout, fits.
    for (const [slug, spot] of [["plus-scene-regular", "K:1:0"], ["plus-scene-regular", "E:2:0"], ["buttons-scene-regular", "K:1:0"], ["mini-source-desk", "K:2:0"]] as const) {
      const [controller, column, row] = spot.split(":");
      const drawn = deckPicture(slug, { controller: controller as "K" | "E", column: Number(column), row: Number(row) }, true)
        .replace(/<callout ([^>]*)\/>/, (_w, a: string) => `<rect class="co-pill" x="${/x="([\d.]+)"/.exec(a)![1]}" y="${/y="([\d.]+)"/.exec(a)![1]}" width="150" height="34"/>`);
      expect(problems(() => { checkBounds(drawn, slug); checkCallout(drawn, slug); }), `${slug} ${spot}`).toBe(0);
      expect(problems(() => checkBounds(deckPicture(slug, null, false), slug)), slug).toBe(0);
    }
  });
});

// Help everywhere (design v2, A1, A7 and A8): every surface's Help opens a page and an anchor that exist in all 13
// languages, the page covers that surface, and step anchors are stable (#<stepId>, not only #step-N).
describe("help everywhere: each surface's page and anchor", () => {
  // Table A1: surface → page#anchor ("" = the page itself). Windows-only targets are marked.
  const SURFACES: Array<{ surface: string; page: string; anchor: string; windowsOnly?: boolean }> = [
    { surface: "VJster extension, options page", page: "vjster", anchor: "" },
    { surface: "VJster extension, options troubleshooting line", page: "vjster", anchor: "not-connected" },
    { surface: "VJster extension, sidepanel", page: "vjster", anchor: "" },
    { surface: "Fadester for OBS settings pages", page: "stream-deck", anchor: "" },
    { surface: "Fadester for OBS settings pages, Stream Deck +", page: "stream-deck-plus", anchor: "" },
    { surface: "VJster settings page", page: "vjster", anchor: "" },
    { surface: "VJster settings page in OpenDeck", page: "vjster", anchor: "opendeck" },
    { surface: "OpenDeck", page: "opendeck", anchor: "" },
    { surface: "Companion, game controller tab", page: "xbox", anchor: "", windowsOnly: true },
    { surface: "Companion, Control map tab", page: "tourbox", anchor: "" },
    { surface: "Companion, otherwise", page: "index", anchor: "" },
    { surface: "Suite Setup, download topic", page: "setup", anchor: "get", windowsOnly: true },
    { surface: "Suite Setup, choose page", page: "setup", anchor: "choose", windowsOnly: true },
    { surface: "Suite Setup, progress page", page: "setup", anchor: "install", windowsOnly: true },
    { surface: "Suite Setup, last page", page: "setup", anchor: "finish", windowsOnly: true },
    ...["finish-removal", "old-vjster-plugin", "old-opendeck-copy", "old-extension", "both-ids", "old-stream-deck-copy", "put-back"]
      .map((anchor) => ({ surface: `Suite Setup, finish sentence ${anchor}`, page: "setup", anchor, windowsOnly: true })),
    { surface: "Remove Fadester Suite window", page: "setup", anchor: "uninstall", windowsOnly: true },
    { surface: "Delete-settings approval window", page: "setup", anchor: "uninstall-settings", windowsOnly: true },
    { surface: "Fadester Companion's own installer, every page", page: "setup", anchor: "companion-setup", windowsOnly: true },
    { surface: "Remove Fadester Companion window, its settings approval and closing window", page: "setup", anchor: "companion-uninstall", windowsOnly: true },
    { surface: "Midi Fadester dock", page: "fadester-desk", anchor: "" },
    { surface: "Midi Fadester settings", page: "midi", anchor: "" },
    ...["fade", "shader", "modulator", "tubester"].map((anchor) => ({ surface: `Midi Fadester filter ${anchor}`, page: "obs-filters", anchor })),
    { surface: "Playlister source properties", page: "playlister", anchor: "" }
  ];
  const web = buildHelp("web", "1.7.0"), windows = buildHelp("windows", "1.7.0"), mac = buildHelp("mac", "1.7.0");
  /** The section a topic or note anchor opens, as built. */
  const section = (html: string, anchor: string): string => {
    const at = html.indexOf(`id="${anchor}"`);
    return at < 0 ? "" : html.slice(at, html.indexOf("</section>", at));
  };

  it("opens a page and an anchor that exist in all 13 languages (setup also offline on Windows, not on the Mac)", () => {
    for (const { surface, page, anchor, windowsOnly } of SURFACES) {
      for (const language of LANGUAGES) {
        for (const [name, files] of [["web", web], ["windows", windows], ...(windowsOnly ? [] : [["mac", mac]])] as Array<[string, Map<string, string>]>) {
          const html = files.get(`help/${language}/${page}.html`);
          expect(html, `${name} ${language}: ${surface}`).toBeDefined();
          if (anchor) expect(html, `${name} ${language}: ${surface} #${anchor}`).toContain(`id="${anchor}"`);
        }
        expect(mac.has(`help/${language}/${page}.html`), `mac ${language}: ${surface}`).toBe(!windowsOnly);
      }
    }
    // The Mac's start page offers no setup tile; the web's and Windows's do, with the new Playlister and filters tiles.
    for (const [files, setup] of [[web, true], [windows, true], [mac, false]] as const) {
      const start = files.get("help/en/index.html")!;
      expect(start).toContain('href="playlister.html"');
      expect(start).toContain('href="obs-filters.html"');
      expect(start.includes('href="setup.html"')).toBe(setup);
    }
  });

  it("covers the surface: the uninstall window's own title, the Tape Deck's own name", () => {
    const uninstTitle = /^en\.UninstTitle=(.*)$/m.exec(read("installer/FadesterSuite.iss"))![1]!.trim();
    expect(uninstTitle).toBe("Remove Fadester Suite");
    expect(section(web.get("help/en/setup.html")!, "uninstall")).toContain(uninstTitle);
    const tapeDeck = (JSON.parse(read("tests/fixtures/mf-labels.json")) as { labels: Record<string, Record<string, string>> }).labels["Tubester.Deck"]!;
    expect(tapeDeck.en).toBe("Visual Sidechain: Tape Deck");
    for (const language of LANGUAGES) {
      expect(section(web.get(`help/${language}/obs-filters.html`)!, "tubester"), language).toContain(tapeDeck[language]!.replace(/'/g, "&#39;"));
    }
    // The VJster OpenDeck note names Fadester for OBS in OpenDeck's action list; the troubleshooting note the port.
    expect(section(web.get("help/en/vjster.html")!, "opendeck")).toContain("Fadester for OBS");
    expect(section(web.get("help/en/vjster.html")!, "not-connected")).toContain("48150");
    // finish-removal: the fallback's two sentences, [OD-B]'s third (setup finishes the removal with Stream Deck closed)
    // and, should it come back (setup could not move it), the way out: start Stream Deck once, quit, run setup again.
    const removal = (loadLocale("en") as any).pages.setup.topics["finish-removal"].text as string;
    expect(removal.split(". ")).toHaveLength(4);
    expect(removal).toContain("With Stream Deck closed, setup finishes that removal itself");
    expect(removal).toContain("If this sentence comes back, start Stream Deck once");
    for (const language of LANGUAGES) {
      expect((loadLocale(language) as any).pages.setup.topics["old-vjster-plugin"].text, language).toContain("](page:setup#opendeck-upgrade)");
    }
    // VJster: Chrome's Enhanced Safe Browsing shield is normal for a new publisher and does not stop VJster.
    expect(section(web.get("help/en/vjster.html")!, "safe-browsing")).toContain("Enhanced Safe Browsing");
    expect(section(web.get("help/en/vjster.html")!, "safe-browsing")).toContain("does not stop VJster working");
  });

  it("names setup's own boxes and titles in setup's words, in every language", () => {
    const iss = read("installer/FadesterSuite.iss");
    for (const language of LANGUAGES) {
      const isl = language === "en" ? "" : read(`installer/lang/${language}.isl`);
      const word = (key: string): string => (language === "en" ? new RegExp(`^en\\.${key}=(.*)$`, "m").exec(iss) : new RegExp(`^${key}=(.*)$`, "m").exec(isl))![1]!.trim();
      const topics = (loadLocale(language) as any).pages.setup.topics;
      expect(topics.uninstall.text, language).toContain(`**${word("UninstTitle")}**`);
      expect(topics.uninstall.text, language).toContain(`**${word("UninstVjster")}**`);
      expect(topics["uninstall-settings"].text, language).toContain(`**${word("UninstSettings")}**`);
      expect(topics.choose.text, language).toContain(`**${word("TaskOpenDeck")}**`);
      expect(topics.finish.text, language).toContain(`**${word("OpenCompanion")}**`);
      expect(topics.finish.text, language).toContain(`**${word("VjsterTick")}**`);
      expect(topics.finish.text, language).toContain(`**${word("HelpLink")}**`);
      // Hand test 2026-11-30, F5: no tick box for replacing an older copy, and no question about closing Stream Deck:
      // the topics name no such line or button, and point to the OpenDeck upgrade's own topic, which names the
      // OpenDeck line as setup shows it (F6: in the list, right under Fadester for OBS).
      for (const gone of ["LeftVjsterSd", "LeftUpgradeOd", "LeftWhyNoCheck", "LeftTryAgain", "LeftInstallWithout"]) {
        expect(language === "en" ? iss : isl, `${language} ${gone}`).not.toMatch(new RegExp(`^(en\\.)?${gone}=`, "m"));
      }
      expect(topics.choose.text, language).not.toMatch(/\d+\.\d+\.\d+/);
      expect(topics["opendeck-upgrade"].text, language).toContain(`**${word("TaskOpenDeck")}**`);
      expect(topics.choose.text, language).toContain("](page:setup#opendeck-upgrade)");
      expect(topics.choose.text, language).toContain("](page:setup#put-back)");
      expect(topics.choose.text.split("\n"), language).toHaveLength(3);
      // The uninstall window's Remove, and the approval's Delete settings and remove and Go back.
      for (const text of [topics.uninstall.text, topics["uninstall-settings"].text]) expect(text, language).toContain(`**${word("UninstRemove")}**`);
      expect(topics["uninstall-settings"].text, language).toContain(`**${word("UninstSettingsAskDelete")}**`);
      expect(topics["uninstall-settings"].text, language).toContain(`**${word("UninstSettingsAskBack")}**`);
      // The uninstall window's two reasons for leaving "Also remove VJster from Chrome" (an old entry's box) unticked.
      expect(topics.uninstall.text, language).toContain(`**${word("UninstVjsterKeepWhy").replace("%1", "Fadester Companion")}**`);
      expect(topics.uninstall.text, language).toContain(`**${word("UninstVjsterOthers")}**`);
      // DoneOpenDeckUnsafe's Help opens setup.html#finish: the topic says what to do (OpenDeck's own Plugins, or run
      // setup again as yourself), with a link to the OpenDeck guide's install step.
      expect(word("DoneOpenDeckUnsafe"), language).toBeTruthy();
      expect(topics.finish.text, language).toContain("](page:opendeck#install)");
      expect(topics.finish.text, language).toContain("**Plugins**");
      // OD-A (2026-11-30): no Chrome-words table any more; the uninstall topic links to removing VJster in Chrome, and
      // that topic names Chrome's own menu item from the ui table, as the uninstaller's closing line does.
      expect(topics.uninstall.textNoChrome, language).toBeUndefined();
      expect(topics.uninstall.text, language).toContain("](page:setup#uninstall-vjster)");
      expect(topics["uninstall-vjster"].text, language).toContain("**{{ui:removeFromChrome}}**");
      expect(word("UninstVjsterStays"), language).toContain((loadLocale(language).ui as Record<string, string>).removeFromChrome!);
      expect(Object.keys(loadLocale(language).ui as object).filter((key) => key.startsWith("chrome")), language).toEqual([]);
      // Fadester Companion's own setup (companion-setup parity): its two topics name its boxes, its uninstall window's
      // title and buttons, and the approval's buttons as that setup shows them (its words are the shared ones, and its
      // window title is in companion-messages.isl).
      const co = read("installer/FadesterCompanion.iss");
      const coWord = (key: string): string => (language === "en" ? new RegExp(`^en\\.${key}=(.*)$`, "m").exec(co) : new RegExp(`^${key}=(.*)$`, "m").exec(isl))![1]!.trim();
      const islCode = ({ "pt-BR": "ptbr", "zh-CN": "zhcn", "zh-TW": "zhtw" } as Record<string, string>)[language] ?? language;
      const coTitle = new RegExp(`^${islCode}\\.UninstallAppFullTitle=(.*)$`, "m").exec(read("installer/lang/companion-messages.isl"))![1]!.trim();
      const setupTopic = topics["companion-setup"].text as string, uninstallTopic = topics["companion-uninstall"].text as string;
      for (const key of ["OpenCompanion", "VjsterTick", "VjsterTickEdge"]) expect(setupTopic, `${language} ${key}`).toContain(`**${coWord(key)}**`);
      expect(setupTopic, language).toContain("**{{ui:addToChrome}}**");
      // The Companion's own setup is not attached to the release (suite-installer.yml attaches Suite Setup only): the
      // topic names the file Suite Setup runs, and never sends you to the download page for it.
      expect(setupTopic, language).toContain("FadesterCompanion-<");
      expect(setupTopic, language).not.toContain("ext:suiteReleases");
      expect(read(".github/workflows/suite-installer.yml")).not.toMatch(/gh release upload[^\n]*FadesterCompanion-/);
      expect(uninstallTopic, language).toContain(`**${coTitle}**`);
      for (const key of ["UninstSettings", "UninstRemove", "UninstSettingsAskDelete", "UninstSettingsAskBack"]) {
        expect(uninstallTopic, `${language} ${key}`).toContain(`**${coWord(key)}**`);
      }
      // The topic is titled as the window is, in every language.
      expect(topics["companion-uninstall"].title, language).toBe(coTitle);
    }
  });

  it("pairs the setup topics with version-free SVG diagrams in a side-by-side layout, keeping real Stream Deck and Inno Setup labels", () => {
    const setupPictures = readdirSync(join(repo, "docs/help-src/pictures")).filter((name) => /^setup-.*\.svg$/.test(name));
    expect(setupPictures.length).toBeGreaterThanOrEqual(11);
    for (const file of setupPictures) {
      const svg = read(`docs/help-src/pictures/${file}`);
      expect(svg, file).not.toMatch(/\d+\.\d+\.\d+/);
      for (const m of svg.matchAll(/<text\b[^>]*>([^<]+)<\/text>/g)) {
        expect(m[1], `${file}: ${m[1]}`).not.toMatch(/\b\d+\.\d+\b/);
      }
    }
    const html = web.get("help/en/setup.html")!;
    expect(html).toContain('class="topic topic-has-pic"');
    expect(html).toContain('class="topic-body"');
    expect(html.match(/<svg[^>]* class="pic" role="img"/g)?.length).toBe(config.pages.setup!.topics!.filter((t) => t.picture).length);
    // Stream Deck's own Preferences and Plugins labels (Stream Deck 7.6.1; English where untranslated), plus Inno Setup's Finish button.
    const sdLabels: Record<string, [string, string]> = {
      en: ["Preferences", "Plugins"], de: ["Einstellungen", "Plugins"], es: ["Preferencias", "Plugins"], fr: ["Préférences", "Plug-ins"],
      it: ["Preferences", "Plugins"], ja: ["環境設定", "プラグイン"], ko: ["환경설정", "플러그인"], nl: ["Preferences", "Plugins"],
      "pt-BR": ["Preferences", "Plugins"], ru: ["Preferences", "Plugins"], tr: ["Preferences", "Plugins"],
      "zh-CN": ["偏好设置", "插件"], "zh-TW": ["偏好設定", "外掛程式"]
    };
    const finishBtn: Record<string, string> = {
      en: "Finish", de: "Fertigstellen", es: "Finalizar", fr: "Terminer", it: "Fine", ja: "完了", ko: "마침",
      nl: "Voltooien", "pt-BR": "Concluir", ru: "Завершить", tr: "Bitti", "zh-CN": "完成", "zh-TW": "完成"
    };
    for (const language of LANGUAGES) {
      const topics = (loadLocale(language) as any).pages.setup.topics;
      const [prefs, plugins] = sdLabels[language]!;
      for (const id of ["old-vjster-plugin", "both-ids", "old-stream-deck-copy", "uninstall"]) {
        expect(topics[id].text, `${language} ${id} prefs`).toContain(`**${prefs}**`);
        expect(topics[id].text, `${language} ${id} plugins`).toContain(`**${plugins}**`);
      }
      for (const id of ["finish", "companion-setup"]) {
        expect(topics[id].text, `${language} ${id} finish`).toContain(`**${finishBtn[language]}**`);
      }
    }
  });

  it("gives every step a stable #<stepId> anchor beside #step-N, once per page", () => {
    for (const [id, page] of Object.entries(config.pages)) {
      if (page.kind !== "steps") continue;
      const html = web.get(`help/en/${id}.html`)!;
      page.steps!.forEach((step, index) => {
        const at = html.indexOf(`id="step-${index + 1}"`);
        expect(html.indexOf(`<a class="anchor" id="${step.id}"></a>`, at), `${id}#${step.id}`).toBeGreaterThan(at);
        expect(html.split(`id="${step.id}"`).length, `${id}#${step.id}`).toBe(2);
      });
    }
    expect(web.get("help/en/playlister.html")).toContain('<a class="anchor" id="hotkeys"></a>');
    // A link to a step on another page (setup#old-extension → vjster#add); the check holds its anchor to that page.
    expect(section(web.get("help/en/setup.html")!, "old-extension")).toContain('href="vjster.html#add"');
  });

  it("says setup opens the store page and you click Add to Chrome, with no inactive / Enable now step (OD-A)", () => {
    expect(existsSync(join(repo, "docs/help-src/chrome-strings.json"))).toBe(false);
    for (const language of LANGUAGES) {
      const raw = read(`docs/help-src/locales/${language}.json`);
      expect(raw, language).not.toContain("{{chrome:");
      expect(raw, language).not.toContain("textNoChrome");
      const locale = loadLocale(language) as any;
      expect(locale.pages.vjster.notes.enable, language).toBeUndefined();
      // the add step: Setup's Finish (Windows) and the Companion's link (both), then Add to Chrome on the store page
      const add = locale.pages.vjster.steps.add.text as { windows: string; mac: string };
      expect(add.windows, language).toContain("{{companion:vjsterStoreLink}}");
      expect(add.mac, language).toContain("{{companion:vjsterStoreLink}}");
      expect(add.windows, language).toContain("Fadester Suite Setup");
      expect(add.mac, language).not.toContain("Fadester Suite Setup");
      for (const text of [add.windows, add.mac]) expect(text, language).toContain("{{ui:addToChrome}}");
      expect(locale.pages.setup.topics.finish.text, language).toContain("{{ui:addToChrome}}");
      expect(locale.pages.setup.topics.finish.text, language).not.toContain("](page:vjster)");
      for (const [name, files] of [["web", web], ["windows", windows], ["mac", mac]] as const) {
        expect(files.get(`help/${language}/vjster.html`)!.includes('id="enable"'), `${name} ${language}`).toBe(false);
        // the Enhanced Safe Browsing shield note stays
        expect(files.get(`help/${language}/vjster.html`)!.includes('id="safe-browsing"'), `${name} ${language}`).toBe(true);
      }
      const removal = section(windows.get(`help/${language}/setup.html`)!, "uninstall-vjster");
      expect(removal, language).toContain(`<b>${(locale.ui as Record<string, string>).removeFromChrome!.replace(/'/g, "&#39;")}</b>`);
      expect(section(windows.get(`help/${language}/setup.html`)!, "uninstall"), language).toContain('href="setup.html#uninstall-vjster"');
    }
    // the store's inactive bar is quoted nowhere in the built help
    for (const files of [web, windows, mac]) for (const [path, html] of files) {
      if (!path.endsWith(".html")) continue;
      expect(html, path).not.toContain("This item is inactive");
      expect(html, path).not.toContain("Enable now");
    }
  });

  it("shows the step a #<stepId> address names, and leaves a note's address for the browser to scroll to", () => {
    const run = (hash: string) => {
      const element = (id = ""): any => {
        const classes = new Set<string>();
        return {
          id, attributes: {} as Record<string, string>, style: {}, disabled: false, scrolled: false,
          classList: { toggle: (name: string, on: boolean) => (on ? classes.add(name) : classes.delete(name)), contains: (name: string) => classes.has(name) },
          setAttribute(name: string, value: string) { this.attributes[name] = value; },
          removeAttribute(name: string) { delete this.attributes[name]; },
          addEventListener() { /* not clicked here */ }, querySelector: (): unknown => null, focus() { /* no focus here */ },
          scrollIntoView() { this.scrolled = true; }
        };
      };
      const ids = ["add", "playlist", "transport"];
      const steps = ids.map((id) => { const step = element(); const anchor = element(id); step.querySelector = (sel: string) => (sel === "a.anchor" ? anchor : null); return step; });
      const links = ids.map(() => element());
      const nav = element(), back = element(), next = element(), fill = element();
      nav.querySelector = (sel: string) => (sel === ".btn-back" ? back : sel === ".btn-next" ? next : fill);
      const tutorial = element();
      tutorial.querySelectorAll = (sel: string) => (sel === ".step" ? steps : links);
      tutorial.querySelector = () => nav;
      const notes = new Map(["not-connected", "opendeck", "enable"].map((id) => [id, element(id)]));
      const root = { className: "" };
      let classAtScroll = "";
      for (const note of notes.values()) note.scrollIntoView = function () { this.scrolled = true; classAtScroll = root.className; };
      const written: string[] = [];
      const document = { documentElement: root, querySelector: () => tutorial, addEventListener() { /* keys */ }, getElementById: (id: string) => notes.get(id) ?? null };
      runInNewContext(read("docs/help-src/templates/help.js"), {
        document, location: { hash }, history: { replaceState: (_s: unknown, _t: string, url: string) => written.push(url) },
        window: { addEventListener() { /* hashchange */ } }, getComputedStyle: () => ({})
      });
      const scrolled = [...notes.values()].some((note) => note.scrolled);
      // The note is scrolled to after the js class has collapsed the steps.
      if (scrolled) expect(classAtScroll).toContain("js");
      return { current: steps.findIndex((step) => step.classList.contains("current")), written, scrolled };
    };
    expect(run("#playlist")).toEqual({ current: 1, written: [], scrolled: false });
    expect(run("#step-3")).toEqual({ current: 2, written: ["#step-3"], scrolled: false });
    expect(run("")).toEqual({ current: 0, written: ["#step-1"], scrolled: false });
    // agy 4: a valid note address on vjster.html is never rewritten to #step-1: step 1 shows, the note is scrolled to.
    for (const note of ["#not-connected", "#opendeck", "#enable"]) expect(run(note), note).toEqual({ current: 0, written: [], scrolled: true });
    // An address that is neither a step nor anything on the page keeps its hash too, and nothing is scrolled.
    expect(run("#nothing-here")).toEqual({ current: 0, written: [], scrolled: false });
  });
});

describe("build-help's command line", () => {
  it("reads a flag's value, and refuses a flag with no value or another flag after it", () => {
    expect(flagValue(["--site", "out"], "--site")).toBe("out");
    expect(flagValue(["--check"], "--site")).toBeUndefined();
    expect(() => flagValue(["--site"], "--site")).toThrow("--site needs a value");
    expect(() => flagValue(["--site", ""], "--site")).toThrow("--site needs a value");
    expect(() => flagValue(["--offline", "--platform", "mac"], "--offline")).toThrow("--offline needs a value");
    // a value flag given twice is refused (which one counts would be a guess)
    expect(() => flagValue(["--site", "a", "--site", "b"], "--site")).toThrow("--site is given more than once");
    expect(() => flagValue(["--site", "a", "--site"], "--site")).toThrow("--site is given more than once");
  });
});

describe("pre-publish doc, installer-filename, standalone Side Panel and link-walker guards", () => {
  const pkgVersion = (JSON.parse(read("package.json")) as { version: string }).version;
  const web = buildHelp("web", pkgVersion), windows = buildHelp("windows", pkgVersion), mac = buildHelp("mac", pkgVersion);

  it("derives the Windows Suite Setup filename from installer/build-suite.ps1 across all 13 Help locales", () => {
    const buildPs1 = read("installer/build-suite.ps1");
    const match = /else\s*\{\s*"([^"]+\$suiteVersion[^"]+)"\s*\}/.exec(buildPs1);
    expect(match, "production installer filename in installer/build-suite.ps1").not.toBeNull();
    const expectedFilename = `${match![1]!.replace("$suiteVersion", "<version>")}.exe`;
    expect(SUITE_INSTALLER_FILENAME).toBe(expectedFilename);
    const escapedFilename = expectedFilename.replace(/</g, "&lt;").replace(/>/g, "&gt;");
    for (const language of LANGUAGES) {
      for (const [variant, files] of [["web", web], ["windows", windows]] as const) {
        const html = files.get(`help/${language}/setup.html`)!;
        expect(html, `${variant} ${language} setup.html`).toContain(escapedFilename);
        expect(html, `${variant} ${language} setup.html`).not.toContain("FadesterSuite-");
      }
    }
  });

  it("walks every relative link and #fragment across web, Windows offline, and Mac offline builds", () => {
    const normalize = (dir: string, href: string): string => {
      const parts = (dir === "." ? href : `${dir}/${href}`).split("/");
      const out: string[] = [];
      for (const part of parts) {
        if (!part || part === ".") continue;
        if (part === "..") out.pop();
        else out.push(part);
      }
      return out.join("/");
    };
    for (const [variant, files] of [["web", web], ["windows", windows], ["mac", mac]] as const) {
      const idsByPath = new Map<string, Set<string>>();
      for (const [path, content] of files) {
        if (!path.endsWith(".html")) continue;
        const ids = new Set<string>();
        for (const m of content.matchAll(/\bid="([^"]+)"/g)) ids.add(m[1]!);
        idsByPath.set(path, ids);
      }
      if (variant !== "web") {
        expect(files.get("START-HERE.html"), `${variant} START-HERE.html`).toContain("help/en/index.html");
      }
      for (const [path, content] of files) {
        if (!path.endsWith(".html")) continue;
        const dir = path.includes("/") ? path.slice(0, path.lastIndexOf("/")) : ".";
        for (const m of content.matchAll(/<a\b[^>]*\bhref="([^"]+)"/g)) {
          const href = m[1]!;
          if (/^(https?:|mailto:|javascript:)/i.test(href)) continue;
          const [rawTarget, fragment] = href.split("#");
          const target = rawTarget ? normalize(dir, rawTarget) : path;
          expect(idsByPath.has(target), `${variant} ${path} -> ${href} (${target})`).toBe(true);
          if (variant === "mac") {
            expect(target.endsWith("/setup.html") || target.endsWith("/xbox.html"), `mac ${path} -> ${href}`).toBe(false);
          }
          if (fragment) {
            expect(idsByPath.get(target)!.has(fragment), `${variant} ${path} -> ${href} missing #${fragment}`).toBe(true);
          }
        }
      }
      if (variant === "mac") {
        for (const language of LANGUAGES) {
          expect(idsByPath.has(`help/${language}/tourbox.html`), `mac ${language} tourbox.html`).toBe(true);
          expect(idsByPath.has(`help/${language}/setup.html`), `mac ${language} no setup.html`).toBe(false);
          expect(idsByPath.has(`help/${language}/xbox.html`), `mac ${language} no xbox.html`).toBe(false);
        }
      }
    }
  });

  it("gives standalone VJster users a Side Panel first action on both platforms, describes OpenDeck drag-and-drop without nonexistent profiles, and guides Mac TourBox ZIPs", () => {
    for (const language of LANGUAGES) {
      const locale = loadLocale(language) as any;
      const controlsWin = locale.pages.vjster.steps.controls.text.windows as string;
      const tryStep = locale.pages.vjster.steps.try.text as { windows: string; mac: string };
      // Standalone Side Panel action comes before Stream Deck hardware action on both platforms.
      for (const plat of ["windows", "mac"] as const) {
        const idxSpeedAction = tryStep[plat].indexOf("{{action:vjster-speed}}");
        expect(idxSpeedAction, `${language} try.${plat}`).toBeGreaterThan(15);
        // Side panel or loop clip bold label precedes hardware action
        expect(tryStep[plat].slice(0, idxSpeedAction), `${language} try.${plat}`).toMatch(/\*\*[^*]+\*\*/);
      }
      // Evergreen operating instructions: no hardcoded action count in controls step.
      expect(controlsWin, `${language} controls`).not.toMatch(/\b(eight|acht|ocho|huit|otto|oito|sekiz|8)\b/i);
      // OpenDeck has no selectable "VJster Starter" profile; the note directs users to drag VJster actions onto keys/dials.
      const opendeckNote = locale.pages.vjster.notes.opendeck.text as string;
      expect(opendeckNote, `${language} opendeck note`).not.toContain("VJster Starter");
      expect(opendeckNote, `${language} opendeck note`).toContain("{{action:vjster-speed}}");
      expect(opendeckNote, `${language} opendeck note`).toContain("{{action:vjster-loop}}");
      expect(opendeckNote, `${language} opendeck note`).toContain("](page:opendeck)");
    }
    for (const docPath of ["docs/vjster/README.md", "docs/vjster/INSTALL.md"]) {
      const doc = read(docPath);
      expect(doc, docPath).not.toContain("VJster Starter");
      expect(doc.indexOf("Add the Chrome extension"), docPath).toBeGreaterThan(0);
      expect(doc.indexOf("Open the Side Panel"), docPath).toBeGreaterThan(doc.indexOf("Add the Chrome extension"));
      expect(doc.indexOf("Optional: pair a"), docPath).toBeGreaterThan(doc.indexOf("Open the Side Panel"));
      expect(doc, docPath).toContain("Fadester-Suite-<version>-macOS.dmg");
    }
    expect(read("CHANGELOG.md")).not.toContain("VJster Starter");
  });

  it("keeps Partner Center system requirement items within the 200-character per-item limit and full-trust justification <= 500", () => {
    const listing = read("tourbox/store/LISTING.md");
    const reqMatch = /## Additional system requirements[^\r\n]*\r?\n\r?\n([\s\S]*?)\r?\n\r?\n## /.exec(listing);
    expect(reqMatch, "Additional system requirements section in tourbox/store/LISTING.md").not.toBeNull();
    const lines = reqMatch![1]!.trim().split(/\r?\n/).filter((l) => l.trim().length > 0);
    expect(lines.length).toBeGreaterThanOrEqual(2);
    for (const line of lines) {
      expect(line.startsWith("- "), `requirement item must be a bullet: ${line}`).toBe(true);
      const itemText = line.slice(2).trim();
      expect(itemText.length, `requirement item exceeds 200 chars (${itemText.length}): ${itemText}`).toBeLessThanOrEqual(200);
    }
    const trustMatch = /## Restricted capability: runFullTrust[^\r\n]*\r?\n\r?\n([\s\S]*?)$/.exec(listing);
    expect(trustMatch).not.toBeNull();
    expect(trustMatch![1]!.trim().length).toBeLessThanOrEqual(500);
  });

  it("rejects missing stylesheets, scripts, single-quoted broken links/fragments, and Mac Windows-only pages in check-archive.mjs", () => {
    const tmp = mkdtempSync(join(tmpdir(), "help-archive-guard-"));
    try {
      for (const [rel, content] of mac) {
        const dest = join(tmp, rel);
        mkdirSync(join(dest, ".."), { recursive: true });
        writeFileSync(dest, content, "utf8");
      }
      // Valid Mac offline tree passes with local CSS + JS assets counted.
      const cleanRes = checkHelpTree(tmp, "mac");
      expect(cleanRes.problems).toEqual([]);
      expect(cleanRes.assets).toBeGreaterThan(200);

      // Inject broken single-quoted link, broken unquoted link, and missing stylesheet into en/index.html.
      const enIndex = join(tmp, "help", "en", "index.html");
      const origIndex = readFileSync(enIndex, "utf8");
      writeFileSync(
        enIndex,
        origIndex.replace(
          "</main>",
          `<link rel="stylesheet" href="../assets/missing.css"><script src='../assets/missing.js'></script><a href='tourbox.html#no-such-anchor'>Bad1</a><a href=missing.html>Bad2</a></main>`
        ),
        "utf8"
      );
      const brokenRes = checkHelpTree(tmp, "mac");
      expect(brokenRes.problems.some((p: string) => p.includes("missing.css"))).toBe(true);
      expect(brokenRes.problems.some((p: string) => p.includes("missing.js"))).toBe(true);
      expect(brokenRes.problems.some((p: string) => p.includes("#no-such-anchor"))).toBe(true);
      expect(brokenRes.problems.some((p: string) => p.includes("missing.html"))).toBe(true);
    } finally {
      rmSync(tmp, { recursive: true, force: true });
    }
  });

  it("blocks tagging a suite release when CHANGELOG.md advertises a newer Midi Fadester or Playlister than installer/components.json pins", () => {
    const realChangelog = read("CHANGELOG.md");
    const staleComponents = { components: { midiFadester: { version: "1.7.0" }, playlister: { version: "1.7.0" } } };
    const staleCheck = checkReleasePins({ tag: "v1.8.0", changelog: realChangelog, components: staleComponents });
    expect(staleCheck.problems).toHaveLength(1);
    expect(staleCheck.problems[0]).toContain("Hold tag v1.8.0");
    expect(staleCheck.problems[0]).toContain("Midi Fadester 1.8.0");

    const updatedComponents = { components: { midiFadester: { version: "1.8.0" }, playlister: { version: "1.7.0" } } };
    const cleanCheck = checkReleasePins({ tag: "v1.8.0", changelog: realChangelog, components: updatedComponents });
    expect(cleanCheck.problems).toEqual([]);

    // Heading with no trailing date/blank line must not swallow the first body line.
    const tightHeading = "## 1.8.0\nMidi Fadester 1.8.0\n## 1.7.0\nEarlier\n";
    expect(checkReleasePins({ tag: "v1.8.0", changelog: tightHeading, components: staleComponents }).problems).toHaveLength(1);

    // Multi-digit floor ("1.7.10 or later" / "1.7.10, or newer") must never backtrack to "1.7.1".
    const multiDigitFloor = "## 1.8.0 - 2026-12-03\nNeeds Midi Fadester 1.7.10 or later and Playlister 1.7.12, or newer.\n";
    const oldPins = { components: { midiFadester: { version: "1.7.0" }, playlister: { version: "1.7.0" } } };
    expect(checkReleasePins({ tag: "v1.8.0", changelog: multiDigitFloor, components: oldPins }).problems).toEqual([]);
  });

  it("keeps START-HERE.md and SUITE.md free of stale VJster action counts and includes Loop", () => {
    const standaloneActions = (JSON.parse(read("com.jbrick2070.vjster.sdPlugin/manifest.json")) as { Actions: unknown[] }).Actions.length;
    const suiteActions = (JSON.parse(read("io.github.jbrick2070.fadester-for-obs.sdPlugin/manifest.json")) as { Actions: unknown[] }).Actions.length;
    expect(standaloneActions).toBeGreaterThanOrEqual(8);
    expect(suiteActions).toBeGreaterThanOrEqual(20);
    for (const docPath of ["docs/START-HERE.md", "docs/SUITE.md", "docs/OPENDECK.md"]) {
      const doc = read(docPath);
      expect(doc, docPath).not.toMatch(/\b(7|seven)\s+VJster\b/i);
      expect(doc, docPath).not.toMatch(/\bseven manifest entries\b/i);
      expect(doc, docPath).not.toMatch(/\bnineteen actions\b/i);
    }
    expect(read("docs/SUITE.md")).toContain("Loop");
  });
});
