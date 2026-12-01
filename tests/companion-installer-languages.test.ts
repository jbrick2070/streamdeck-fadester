// SPDX-License-Identifier: GPL-2.0-or-later
// Fadester Suite Setup and the Fadester Companion installer open in the suite's 13 languages. English is in each
// script's [CustomMessages]; the other twelve are in installer/lang/<code>.isl, shared by both scripts.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const installer = join(__dirname, "..", "installer");
const others = ["de", "es", "fr", "it", "ja", "ko", "nl", "pt-BR", "ru", "tr", "zh-CN", "zh-TW"];

/** The keys and texts of a file's [CustomMessages] section. */
function customMessages(text: string): Map<string, string> {
  const found = new Map<string, string>();
  let inside = false;
  for (const line of text.replace(/^﻿/, "").split(/\r?\n/)) {
    if (line.startsWith("[")) { inside = line.trim() === "[CustomMessages]"; continue; }
    if (!inside || line.startsWith(";") || line.trim() === "") continue;
    const at = line.indexOf("=");
    expect(at, line).toBeGreaterThan(0);
    // A script's English entry may carry the "en." prefix (both scripts do: without it an entry would apply to
    // every language and hide the translations); the key is the same either way.
    const key = line.slice(0, at).replace(/^en\./, "");
    expect(found.has(key), `${key} twice`).toBe(false);
    found.set(key, line.slice(at + 1));
  }
  return found;
}
// Words that are rightly the same as English in a language: Windows' and most software's own word, not a missing
// translation. Product and brand names are kept by the check below. Keep this list short and explicit.
const sameAsEnglish: Record<string, string[]> = {};
const placeholders = (text: string) => [...new Set(text.match(/%[1-9n]/g) ?? [])].sort().join(" ");

const suite = readFileSync(join(installer, "FadesterSuite.iss"), "utf8");
const companion = readFileSync(join(installer, "FadesterCompanion.iss"), "utf8");
const english = new Map([...customMessages(suite), ...customMessages(companion)]);

describe("installer languages", () => {
  it("lists the suite's 13 languages once, for both setups", () => {
    const list = readFileSync(join(installer, "lang", "languages.iss"), "utf8");
    const names = [...new Set([...list.matchAll(/^Name: "([a-z]+)"/gm)].map((m) => m[1]))].sort();
    expect(names).toEqual(["de", "en", "es", "fr", "it", "ja", "ko", "nl", "ptbr", "ru", "tr", "zhcn", "zhtw"]);
    for (const code of others) expect(list, code).toContain(`lang\\${code}.isl`);
    for (const script of [suite, companion]) {
      expect(script).toContain('#include "lang\\languages.iss"');
      // "no": never a language question; "auto" asks when Windows speaks none of the 13.
      expect(script).toContain("ShowLanguageDialog=no");
      // An update follows the current Windows language too, not the one the last install used (Inno's default).
      expect(script).toContain("UsePreviousLanguage=no");
    }
  });

  it.each([["FadesterSuite.iss", suite, 50], ["FadesterCompanion.iss", companion, 6]] as const)(
    "gives %s's English only to English: every entry is en.-prefixed, so the twelve translations show",
    (_name, script, least) => {
      // Up to 1.5.2 the English entries had no prefix, applied to every language, and the translations never showed
      // (seen in a German preview of the wizard on 28 November 2026). The Companion's own setup had the same fault.
      const block = script.replace(/\r\n/g, "\n").split("\n[CustomMessages]\n")[1].split("\n[")[0];
      const entries = block.split("\n").filter((line) => line !== "" && !line.startsWith(";"));
      expect(entries.length).toBeGreaterThan(least);
      expect(entries.filter((line) => !line.startsWith("en."))).toEqual([]);
    },
  );

  it("says the same thing in English in both scripts where they share a message", () => {
    const a = customMessages(suite), b = customMessages(companion);
    for (const [key, text] of b) if (a.has(key)) expect(a.get(key), key).toBe(text);
  });

  it("uses only messages that exist", () => {
    for (const script of [suite, companion]) {
      const mine = customMessages(script);
      const used = [...script.matchAll(/\{cm:([A-Za-z]+)[,}]/g), ...script.matchAll(/CustomMessage\('([A-Za-z]+)'\)/g),
        ...script.matchAll(/, '(Note[A-Za-z]+)', /g)].map((m) => m[1]);
      expect(used.length).toBeGreaterThan(3);
      expect(used.filter((key) => !mine.has(key))).toEqual([]);
      expect([...mine.keys()].filter((key) => !used.includes(key))).toEqual([]);
    }
  });

  it.each(others)("%s has every message, with the same values filled in", (code) => {
    const raw = readFileSync(join(installer, "lang", `${code}.isl`));
    // Inno Setup reads a language file as UTF-8 only when it starts with the byte-order mark.
    expect([raw[0], raw[1], raw[2]]).toEqual([0xef, 0xbb, 0xbf]);
    const mine = customMessages(raw.toString("utf8"));
    expect([...mine.keys()].sort()).toEqual([...english.keys()].sort());
    for (const [key, text] of mine) {
      expect(text.trim(), key).not.toBe("");
      if (!(sameAsEnglish[code] ?? []).includes(key)) expect(text, key).not.toBe(english.get(key));
      expect(placeholders(text), key).toBe(placeholders(english.get(key)!));
      // Product names stay as they are.
      for (const name of ["Fadester Companion", "Midi Fadester", "Fadester for OBS", "Playlister", "VJster", "OpenDeck", "Stream Deck", "Visual Sidechain", "48150"]) {
        if (english.get(key)!.includes(name)) expect(text, `${key}: ${name}`).toContain(name);
      }
    }
  });

  it.each(["zh-CN", "zh-TW"])("%s translates the setup pages Inno Setup has no file for", (code) => {
    const raw = readFileSync(join(installer, "lang", `${code}-pages.isl`));
    expect([raw[0], raw[1], raw[2]]).toEqual([0xef, 0xbb, 0xbf]);
    const text = raw.toString("utf8");
    expect(text).toContain("[LangOptions]");
    for (const key of ["ButtonNext", "ButtonInstall", "ButtonFinish", "ButtonCancel", "WelcomeLabel1", "WizardSelectComponents",
      "WizardReady", "WizardPreparing", "WizardInstalling", "FinishedHeadingLabel", "ClickFinish", "ConfirmUninstall"]) {
      expect(text, key).toMatch(new RegExp(`^${key}=.*[\\u4e00-\\u9fff]`, "m"));
    }
  });

  it("gives the Companion installer no Ready page; its folder page's button and sentence both say Install, in all 13", () => {
    // Hand test finding 5: the Ready page only repeated the folder in a large empty box.
    expect(companion).toMatch(/^DisableReadyPage=yes\r?$/m);
    expect(companion).toContain("if (CurPageID = wpSelectDir) or (CurPageID = wpReady) then");
    // Install before installing, Finish on the last page, Next on every other page, set each time (Inno Setup's own example)
    expect(companion).toMatch(/SetupMessage\(msgButtonInstall\)\r?\n\s+else if CurPageID = wpFinished then\r?\n\s+WizardForm\.NextButton\.Caption := SetupMessage\(msgButtonFinish\)\r?\n\s+else\r?\n\s+WizardForm\.NextButton\.Caption := SetupMessage\(msgButtonNext\);/);
    expect(companion).toMatch(/^\[Messages\]\r?\n#include "lang\\companion-messages\.isl"\r?$/m);
    // only the Companion installer has a folder page; the suite never includes the override
    expect(suite).toMatch(/^DisableDirPage=yes\r?$/m);
    expect(suite).not.toContain("companion-messages");
    const raw = readFileSync(join(installer, "lang", "companion-messages.isl"));
    expect([raw[0], raw[1], raw[2]]).toEqual([0xef, 0xbb, 0xbf]);
    const lines = raw.toString("utf8").replace(/^﻿/, "").split(/\r?\n/).filter((l) => l && !l.startsWith(";"));
    // Each language's Install and Next button names, as in its Inno Setup messages (ButtonInstall, ButtonNext).
    const buttons: Record<string, [string, string]> = {
      en: ["Install", "Next"], de: ["Installieren", "Weiter"], es: ["Instalar", "Siguiente"], fr: ["Installer", "Suivant"],
      it: ["Installa", "Avanti"], ja: ["インストール", "次へ"], ko: ["설치", "다음"], nl: ["Installeren", "Volgende"],
      ptbr: ["Instalar", "Avançar"], ru: ["Установить", "Далее"], tr: ["Kur", "Sonraki"], zhcn: ["安装", "下一步"], zhtw: ["安裝", "下一步"],
    };
    // The window and uninstall titles (companion-setup parity) are the other lines: four per language, checked below.
    const titleKeys = ["SetupWindowTitle", "SetupAppTitle", "UninstallAppTitle", "UninstallAppFullTitle"];
    const titles = lines.filter((l) => titleKeys.some((key) => l.includes(`.${key}=`)));
    expect(titles).toHaveLength(13 * 4);
    for (const code of Object.keys(buttons)) {
      for (const key of titleKeys) expect(titles.filter((l) => l.startsWith(`${code}.${key}=`)), `${code}.${key}`).toHaveLength(1);
      const title = titles.find((l) => l.startsWith(`${code}.SetupWindowTitle=`))!;
      // The version from the build, and the product's own name; never Inno Setup's "Setup - ..." form.
      expect(title, code).toContain("Fadester Companion");
      expect(title, code).toContain("{#CompanionVersion}");
      expect(title, code).not.toMatch(/ - /);
      expect(titles.find((l) => l.startsWith(`${code}.SetupAppTitle=`))!, code).not.toContain("{#CompanionVersion}");
      expect(titles.find((l) => l.startsWith(`${code}.UninstallAppFullTitle=`))!.split("=")[1], code)
        .toBe(titles.find((l) => l.startsWith(`${code}.UninstallAppTitle=`))!.split("=")[1]);
    }
    expect(titles).toContain("en.UninstallAppFullTitle=Remove Fadester Companion");
    const browse = lines.filter((l) => l.includes(".SelectDirBrowseLabel="));
    expect(browse.map((l) => l.split(".")[0]).sort()).toEqual(Object.keys(buttons).sort());
    for (const line of browse) expect(line, line).toContain(buttons[line.split(".")[0]][0]);
    // Japanese also names Next in the line above (Inno Setup's SelectDirLabel3); no line of any language names Next.
    expect(lines.filter((l) => !browse.includes(l) && !titles.includes(l))).toEqual(["ja.SelectDirLabel3=[name] をインストールするフォルダを指定してください。"]);
    for (const line of lines) expect(line, line).not.toContain(buttons[line.split(".")[0]][1]);
  });
});
