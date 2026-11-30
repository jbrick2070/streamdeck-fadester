// SPDX-License-Identifier: GPL-2.0-or-later
// A Help button or link is called what OBS calls its Help menu (Basic.MainMenu.Help), in every language, as Midi
// Fadester's and Playlister's Help buttons are (2026-11-30: Italian "Aiuto", Dutch "Hulp"). The help site's own name in
// Italian and Dutch uses the same word, as Midi Fadester and Playlister name it ("Aiuto Fadester", "Fadester Hulp").
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { loadLocale } from "../scripts/help/build-help.js";

const ROOT = join(__dirname, "..");
const read = (file: string): string => readFileSync(join(ROOT, file), "utf8").replace(/\r\n/g, "\n");
const OBS_HELP = (JSON.parse(read("tests/fixtures/obs-labels.json")) as { labels: Record<string, Record<string, string>> }).labels["Basic.MainMenu.Help"]!;
const LANGUAGES = ["en", "de", "es", "fr", "it", "ja", "ko", "nl", "pt-BR", "ru", "tr", "zh-CN", "zh-TW"];
const generator = createRequire(import.meta.url)("../tourbox/macos/panel/make-strings.cjs") as { catalog(): Map<string, string[]>; LOCALES: string[] };

describe("Help is OBS's own word for Help", () => {
  it("has OBS's word in all 13 languages in the snapshot", () => {
    expect(Object.keys(OBS_HELP).sort()).toEqual([...LANGUAGES].sort());
  });

  it("names the Stream Deck settings pages' Help link, Suite Setup's Help link and Fadester Companion's Help button that way", () => {
    const companion = generator.catalog().get("help")!;
    for (const lang of LANGUAGES) {
      const plugin = JSON.parse(read(`io.github.jbrick2070.fadester-for-obs.sdPlugin/${lang.replace("-", "_")}.json`)) as { Localization: { pi: Record<string, string> } };
      expect(JSON.stringify(plugin).match(/"helpLink":\s*"([^"]*)"/)?.[1], `plugin ${lang}`).toBe(OBS_HELP[lang]);
      const setup = lang === "en"
        ? /^en\.HelpLink=(.*)$/m.exec(read("installer/FadesterSuite.iss"))![1]
        : /^HelpLink=(.*)$/m.exec(read(`installer/lang/${lang}.isl`))![1];
      expect(setup?.trim(), `setup ${lang}`).toBe(OBS_HELP[lang]);
      expect(companion[generator.LOCALES.indexOf(lang)], `companion ${lang}`).toBe(OBS_HELP[lang]);
    }
  });

  it("names the help site with that word in Italian and Dutch, as Midi Fadester and Playlister do", () => {
    expect((loadLocale("it").ui as Record<string, string>).siteName).toBe("Aiuto Fadester");
    expect((loadLocale("nl").ui as Record<string, string>).siteName).toBe("Fadester Hulp");
    expect(JSON.parse(read("vjster-extension/_locales/it/messages.json")).linkHelpSite.message).toBe("Aiuto Fadester");
    expect(JSON.parse(read("vjster-extension/_locales/nl/messages.json")).linkHelpSite.message).toBe("Fadester Hulp");
  });
});
