// SPDX-License-Identifier: GPL-2.0-or-later
// VJster extension Appearance (owner decision 2026-12-19): Match system, Light or Dark on both pages, kept in
// chrome.storage.local, set on <html> before paint from a localStorage copy, followed live, in every language.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  APPEARANCE_KEY, APPEARANCES, applyAppearance, applyMirroredAppearance, mirrorAppearance, readAppearance
} from "../vjster-extension/src/appearance.js";

const EXT = join(import.meta.dirname, "..", "vjster-extension");
const pages = {
  options: readFileSync(join(EXT, "options.html"), "utf8"),
  sidepanel: readFileSync(join(EXT, "sidepanel.html"), "utf8")
};
const settingsView = readFileSync(join(EXT, "src", "settings-view.ts"), "utf8");
const rollup = readFileSync(join(EXT, "rollup.config.mjs"), "utf8");

function fakeRoot() {
  const attrs = new Map<string, string>();
  return {
    attrs,
    setAttribute: (n: string, v: string) => void attrs.set(n, v),
    removeAttribute: (n: string) => void attrs.delete(n)
  };
}

function fakeMirror(initial: Record<string, string> = {}, fail = false) {
  const values = new Map(Object.entries(initial));
  return {
    values,
    getItem: (k: string) => {
      if (fail) throw new Error("blocked");
      return values.get(k) ?? null;
    },
    setItem: (k: string, v: string) => {
      if (fail) throw new Error("blocked");
      values.set(k, v);
    }
  };
}

describe("the Appearance choice", () => {
  it("keeps system, light or dark, anything else is system", () => {
    expect(APPEARANCE_KEY).toBe("vjster.appearance");
    expect(APPEARANCES).toEqual(["system", "light", "dark"]);
    expect(readAppearance("light")).toBe("light");
    expect(readAppearance("dark")).toBe("dark");
    for (const v of ["system", undefined, null, "Dark", 1, true]) expect(readAppearance(v)).toBe("system");
  });

  it("sets data-theme on <html> for light and dark, and removes it for system", () => {
    const root = fakeRoot();
    applyAppearance(root, "dark");
    expect(root.attrs.get("data-theme")).toBe("dark");
    applyAppearance(root, "light");
    expect(root.attrs.get("data-theme")).toBe("light");
    applyAppearance(root, "system");
    expect(root.attrs.has("data-theme")).toBe(false);
    applyAppearance(root, "dark");
    applyAppearance(root, "nonsense");
    expect(root.attrs.has("data-theme")).toBe(false);
  });

  it("applies the copy from the last open before paint, and survives blocked storage", () => {
    const mirror = fakeMirror();
    mirrorAppearance(mirror, "dark");
    expect(mirror.values.get(APPEARANCE_KEY)).toBe("dark");
    const root = fakeRoot();
    expect(applyMirroredAppearance(root, mirror)).toBe("dark");
    expect(root.attrs.get("data-theme")).toBe("dark");
    const blocked = fakeMirror({}, true);
    expect(() => mirrorAppearance(blocked, "light")).not.toThrow();
    const root2 = fakeRoot();
    expect(applyMirroredAppearance(root2, blocked)).toBe("system");
    expect(applyMirroredAppearance(root2, null)).toBe("system");
    expect(root2.attrs.has("data-theme")).toBe(false);
  });
});

describe("both pages", () => {
  for (const [name, html] of Object.entries(pages)) {
    it(`${name}: loads theme-early.js first in <head> and has the Appearance dropdown`, () => {
      const head = html.slice(html.indexOf("<head>"), html.indexOf("</head>"));
      const firstScript = head.indexOf("<script");
      expect(firstScript).toBeGreaterThan(-1);
      expect(head.indexOf('<script src="theme-early.js"></script>')).toBe(firstScript);
      expect(firstScript).toBeLessThan(head.indexOf("<style>"));
      // MV3: no inline script anywhere.
      for (const m of html.matchAll(/<script([^>]*)>([\s\S]*?)<\/script>/g)) {
        expect(m[1]).toMatch(/src="/);
        expect(m[2].trim()).toBe("");
      }
      expect(html).toContain('<label for="appearance" data-i18n="appearanceLabel">Appearance</label>');
      const select = /<select id="appearance">([\s\S]*?)<\/select>/.exec(html)?.[1] ?? "";
      expect([...select.matchAll(/<option value="([a-z]+)" data-i18n="(\w+)">/g)].map((m) => [m[1], m[2]])).toEqual([
        ["system", "appearanceSystem"],
        ["light", "appearanceLight"],
        ["dark", "appearanceDark"]
      ]);
    });

    it(`${name}: light tokens by default, dark from the system unless Light is chosen, or from Dark`, () => {
      expect(html).toMatch(/:root \{\s*color-scheme: light;/);
      expect(html).toContain('@media (prefers-color-scheme: dark) {\n        :root:not([data-theme="light"]) {\n          color-scheme: dark;');
      expect(html).toMatch(/:root\[data-theme="dark"\] \{\s*color-scheme: dark;/);
      expect(html).toContain("--bg: rgb(24, 27, 34)");
      expect(html).toContain("--bg: #f5f7fa");
      expect(html).toContain("@media (forced-colors: active)");
    });
  }

  it("the settings follow the choice live and unhook when the page closes", () => {
    expect(settingsView).toContain("chrome.storage.onChanged.addListener(onStorage)");
    expect(settingsView).toContain("chrome.storage.onChanged.removeListener(onStorage)");
    expect(settingsView).toContain('appearanceSelect.removeEventListener("change", onAppearance)');
    expect(settingsView).toContain("[APPEARANCE_KEY]: choice");
    expect(rollup).toContain('bundle("theme-early", "iife")');
  });

  it("every language has the four texts", () => {
    for (const lang of readdirSync(join(EXT, "_locales"))) {
      const m = JSON.parse(readFileSync(join(EXT, "_locales", lang, "messages.json"), "utf8")) as Record<string, { message: string }>;
      for (const k of ["appearanceLabel", "appearanceSystem", "appearanceLight", "appearanceDark"]) {
        expect(m[k]?.message.trim(), `${lang} ${k}`).toBeTruthy();
      }
    }
  });
});
