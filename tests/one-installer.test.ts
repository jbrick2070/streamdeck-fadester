// SPDX-License-Identifier: GPL-2.0-or-later
// One installer per platform (owner's decision, 2026-12-06): Fadester Suite Setup for Windows and for the Mac. The
// Companion ZIPs are still built and tested, as the setups' inputs, but are not release files; the release text's
// table names the two setups. A Companion unpacked from an older ZIP is pointed out by Suite Setup for Windows.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = join(__dirname, "..");
const read = (file: string): string => readFileSync(join(ROOT, file), "utf8").replace(/\r\n/g, "\n");
const LANGUAGES = ["de", "es", "fr", "it", "ja", "ko", "nl", "pt-BR", "ru", "tr", "zh-CN", "zh-TW"];

/** The YAML block of one job: from its `  name:` line to the next job at the same indent. */
const job = (workflow: string, id: string): string => {
  const start = workflow.indexOf(`\n  ${id}:\n`);
  expect(start, `job ${id}`).toBeGreaterThan(-1);
  const next = workflow.slice(start + 1).search(/\n  [a-z][\w-]*:\n/);
  return next < 0 ? workflow.slice(start) : workflow.slice(start, start + 1 + next);
};

describe("one installer per platform", () => {
  const release = read(".github/workflows/release.yml");

  it("attaches no Companion ZIP to the release: release-* artifacts hold the setups, the plugin files and the .msix", () => {
    const uploads = [...release.matchAll(/upload-artifact@[^\n]*\n\s+with:\n\s+name: (release-[\w${}.-]+)\n\s+path: ([^\n]+(?:\n\s{12}[^\n]+)*)/g)];
    expect(uploads.map((m) => m[1]).sort()).toEqual(["release-companion", "release-streamdeck", "release-suite-macos"]);
    for (const [, , paths] of uploads) expect(paths).not.toMatch(/Fadester-Companion-[^\n]*\.zip|\bzip\/\*/);
    expect(job(release, "companion")).toMatch(/name: release-companion\n\s+path: artifacts\/\*/);
    expect(job(release, "companion")).toContain("FadesterCompanion_*.msix') -Destination artifacts");
  });

  it("builds the Mac's Suite Setup from this release's own Companion apps and Stream Deck plugin", () => {
    const mac = job(release, "suite-macos");
    expect(mac).toContain("needs: [streamdeck, companion-macos]");
    expect(mac).toContain("--companion-arm64");
    expect(mac).toContain("--companion-x64");
    expect(mac).toContain("--streamdeck");
    expect(mac).toContain("installer/macos/setup-app/build.sh");
    expect(job(release, "draft")).toContain("needs: [streamdeck, streamdeck-native, companion, suite-macos]");
  });

  it("labels Fadester for OBS in the Mac's Suite Setup with the plugin's own version, never the pin's", () => {
    const suite = read("installer/macos/build-suite.sh");
    const app = read("installer/macos/setup-app/build.sh");
    for (const script of [suite, app]) expect(script).not.toContain("components.fadesterForObs.version");
    expect(suite).toContain('"$sd" io.github.jbrick2070.fadester-for-obs.sdPlugin/manifest.json');
    expect(app).toContain("fadester-for-obs.pkg/PackageInfo");
    expect(app).toContain('"fadesterForObs": "$sd_version"');
  });

  it("names the two setups in the release text's table, and waits for the Mac's", () => {
    const attach = job(read(".github/workflows/suite-installer.yml"), "attach");
    expect(attach).toContain("'^Fadester-Suite-.*-macOS\\.dmg$'");
    expect(attach).not.toMatch(/Fadester-Companion-(Windows|macOS)/);
    expect(attach).toContain('echo "| Windows | **\\`${suite}\\`** |"');
    expect(attach).toContain('echo "| A Mac | **\\`${mac}\\`** |"');
  });

  it("points out a Companion unpacked from a ZIP, in every language", () => {
    const suite = read("installer/FadesterSuite.iss");
    expect(suite).toContain("function ZipCompanionCopy(): String;");
    expect(suite).toContain("Note('ZIP-COMPANION'");
    expect(suite).toMatch(/^en\.NoteZipCompanion=.*%1/m);
    for (const language of LANGUAGES) {
      expect(read(`installer/lang/${language}.isl`), language).toMatch(/^NoteZipCompanion=.*%1/m);
    }
  });
});
