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

describe("Fadester Companion update check (Mac, download edition only)", () => {
  it("guards UpdateCheck.swift with #if !FADESTER_STORE and enforces ephemeral no-cookie no-redirect atomic saves", () => {
    const src = read("tourbox/macos/panel/UpdateCheck.swift");
    const nonHeaderLines = src
      .split("\n")
      .map((l) => l.trim())
      .filter((l) => l.length > 0 && !l.startsWith("//") && !l.startsWith("import "));
    expect(nonHeaderLines[0]).toBe("#if !FADESTER_STORE");
    expect(src).toContain(".ephemeral");
    expect(src).toContain("httpShouldSetCookies = false");
    expect(src).toContain("completionHandler(nil)");
    expect(src).toContain("options: .atomic");
    expect(src).toContain("load(from:");
    expect(src).toContain("save(to:");
    expect(src).not.toContain('"http://');

    const selfTestIdx = src.indexOf("static func selfTest()");
    expect(selfTestIdx).toBeGreaterThan(-1);
    const selfTestBody = src.slice(selfTestIdx);
    expect(selfTestBody).toContain("FileManager.default.temporaryDirectory");
    expect(selfTestBody).toContain(".load(from:");
    expect(selfTestBody).toContain(".save(to:");
  });

  it("compiles UpdateCheck.swift with -D FADESTER_STORE for the store build and calls selfTest in Main.swift", () => {
    const build = read("tourbox/macos/panel/build.sh");
    expect(build).toContain("UpdateCheck.swift");
    expect(build).toContain("-D FADESTER_STORE");
    const main = read("tourbox/macos/panel/Main.swift");
    expect(main).toContain("try UpdateCheck.selfTest()");
  });

  it("keeps all update check code in Panel.swift inside #if !FADESTER_STORE with per-check UpdateFetcher and cancel on terminate", () => {
    const panel = read("tourbox/macos/panel/Panel.swift");
    const lines = panel.split("\n");
    let inNotStore = 0;
    let sawFetcher = 0;
    let sawCheck = 0;
    for (let i = 0; i < lines.length; i += 1) {
      const trimmed = lines[i]!.trim();
      if (trimmed === "#if !FADESTER_STORE") inNotStore += 1;
      else if (trimmed === "#endif" && inNotStore > 0) inNotStore -= 1;
      if (trimmed.includes("UpdateFetcher")) {
        expect(inNotStore, `Panel.swift line ${i + 1}`).toBeGreaterThan(0);
        sawFetcher += 1;
      }
      if (trimmed.includes("checkForUpdate")) {
        expect(inNotStore, `Panel.swift line ${i + 1}`).toBeGreaterThan(0);
        sawCheck += 1;
      }
    }
    expect(sawFetcher).toBeGreaterThan(0);
    expect(sawCheck).toBeGreaterThan(0);

    const checkIdx = panel.indexOf("private func checkForUpdate()");
    expect(checkIdx).toBeGreaterThan(-1);
    const taskIdx = panel.indexOf("Task {", checkIdx);
    const fetcherIdx = panel.indexOf("UpdateFetcher()", taskIdx);
    const catchIdx = panel.indexOf("} catch {", fetcherIdx);
    const finishIdx = panel.indexOf("finishCheck()", catchIdx);
    expect(taskIdx).toBeGreaterThan(checkIdx);
    expect(fetcherIdx).toBeGreaterThan(taskIdx);
    expect(catchIdx).toBeGreaterThan(fetcherIdx);
    expect(finishIdx).toBeGreaterThan(catchIdx);

    expect(panel).not.toContain("updateFetcher");
    expect(panel).not.toContain("invalidateAndCancel");

    const termIdx = panel.indexOf("func applicationShouldTerminate(");
    expect(termIdx).toBeGreaterThan(-1);
    const termBody = panel.slice(termIdx, panel.indexOf("\n    }", termIdx));
    expect(termBody).toContain("updateTask?.cancel()");
  });
});

describe("Update check documentation and wording alignment", () => {
  it("documents the update check in PUBLISHING.md, PRIVACY.md, REQUIREMENTS.md, and matches the English switch wording", () => {
    expect(read("PUBLISHING.md")).toContain("update check reads its own version from the asset name");

    const privacy = read("docs/PRIVACY.md");
    expect(privacy).toContain("update-check.json");
    expect(privacy).toContain("never ask");

    const reqRow = read("REQUIREMENTS.md")
      .split("\n")
      .find((line) => line.startsWith("| `R-ID-6` |"));
    expect(reqRow).toBeDefined();
    expect(reqRow!).toContain("Check for updates once a day");

    const piEn = JSON.parse(read("io.github.jbrick2070.fadester-for-obs.sdPlugin/en.json")) as {
      Localization: { pi: Record<string, string> };
    };
    expect(piEn.Localization.pi.updateCheckDaily).toBe("Check for updates once a day");
    expect(generator.catalog().get("updateCheckDaily")![0]).toBe("Check for updates once a day");
  });
});
