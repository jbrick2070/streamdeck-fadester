// SPDX-License-Identifier: GPL-2.0-or-later
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { TAKE_VERBS } from "./helpers/take-verbs.js";

const repo = join(__dirname, "..");
const read = (path: string): string => readFileSync(join(repo, path), "utf8").replace(/^\uFEFF/, "").replace(/\r\n/g, "\n");
const require = createRequire(import.meta.url);
const generator = require("../tourbox/macos/panel/make-strings.cjs") as { catalog(): Map<string, string[]>; LOCALES: string[] };

const PAGE_URL = "https://github.com/jbrick2070/streamdeck-fadester/releases/latest";

describe("Fadester Companion update check (Windows)", () => {
  it("keeps UpdateCheck.cs safe, HTTPS-only, no redirects, no cookies, TLS 1.2, and atomic saves", () => {
    const src = read("tourbox/panel/UpdateCheck.cs");
    expect(src).toContain("AllowAutoRedirect=false");
    expect(src).toContain("CookieContainer=null");
    expect(src).toContain("(SecurityProtocolType)3072");
    expect(src).toContain(PAGE_URL);
    expect(src).toContain("File.Replace(");
    expect(src).not.toContain('"http://');
  });

  it("wires CheckForUpdate in StartUp gated on SettingsFolder.Packaged, runs self-test, and cancels without blocking on close", () => {
    const src = read("tourbox/panel/FadesterTourBox.cs");
    const startUpIdx = src.indexOf("async void StartUp()");
    expect(startUpIdx).toBeGreaterThan(-1);
    const startUpBody = src.slice(startUpIdx, src.indexOf("SetVisibleCore", startUpIdx));
    expect(startUpBody).toContain("CheckForUpdate();");

    const checkIdx = src.indexOf("async void CheckForUpdate()");
    expect(checkIdx).toBeGreaterThan(-1);
    const checkHeader = src.slice(checkIdx, checkIdx + 200);
    expect(checkHeader).toContain("SettingsFolder.Packaged");

    expect(src).toContain("UpdateCheck.Test();");

    const closedIdx = src.indexOf("FormClosed+=delegate");
    expect(closedIdx).toBeGreaterThan(-1);
    const closedLine = src.slice(closedIdx, src.indexOf("\n", closedIdx));
    expect(closedLine).toContain("updateCancel.Cancel()");
    expect(src).not.toContain("updateTask.Wait(");
  });

  it("provides the three update keys in all 13 languages, with {0}/{1} placeholders and no banned take verbs", () => {
    const table = generator.catalog();
    expect(generator.LOCALES).toHaveLength(13);
    for (const key of ["updateCheckDaily", "updateIsOut", "updateDownload"]) {
      const row = table.get(key);
      expect(row, key).toBeDefined();
      expect(row, key).toHaveLength(13);
      for (let i = 0; i < row!.length; i += 1) {
        const locale = generator.LOCALES[i]!;
        const text = row![i]!;
        expect(text.trim().length, `${key} (${locale})`).toBeGreaterThan(0);
        if (key === "updateIsOut") {
          expect(text, `${key} (${locale})`).toContain("{0}");
          expect(text, `${key} (${locale})`).toContain("{1}");
        }
        const banned = TAKE_VERBS[locale as keyof typeof TAKE_VERBS];
        if (banned) {
          expect(text, `${key} (${locale})`).not.toMatch(banned);
        }
      }
    }
  });
});
