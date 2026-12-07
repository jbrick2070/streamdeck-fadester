// SPDX-License-Identifier: GPL-2.0-or-later
// Fadester Companion's Mac App Store edition (docs/MAC-APP-STORE.md) and the one Mac installer, Fadester Suite Setup:
// the source checks that go with the panel's and Setup's own self-tests. The store edition's bundle identifier is
// written in three places that must agree, and the suite never installs a second Companion beside it.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = join(__dirname, "..");
const read = (file: string): string => readFileSync(join(ROOT, file), "utf8").replace(/\r\n/g, "\n");

describe("Fadester Companion, Mac App Store edition", () => {
  const build = read("tourbox/macos/panel/build.sh");
  const storeId = /FADESTER_STORE_BUNDLE_ID:-([\w.-]+)\}/.exec(build)?.[1];

  it("has one bundle identifier in the build, Suite Setup and the suite package", () => {
    expect(storeId).toBe("io.github.jbrick2070.fadester-companion");
    expect(read("installer/macos/setup-app/Setup.swift")).toContain(`let storeCompanionID = "${storeId}"`);
    const xml = read("installer/macos/distribution.xml");
    expect(xml).toContain("system.files.bundleAtPath('/Applications/Fadester Companion.app')");
    expect(xml).toContain(`app.CFBundleIdentifier == '${storeId}'`);
  });

  it("is never joined by the suite's Companion: both Companion choices are off and locked beside it", () => {
    const xml = read("installer/macos/distribution.xml");
    for (const id of ["companion-arm64", "companion-x64"]) {
      const choice = new RegExp(`<choice id="${id}"[^>]*>`).exec(xml)?.[0] ?? "";
      expect(choice).toContain('enabled="!storeCompanion()"');
      expect(choice).toMatch(/start_selected="!?isArm\(\) &amp;&amp; !storeCompanion\(\)"/);
    }
  });

  it("leaves out the T-bar helper and Accessibility, and links to the suite once", () => {
    expect(build).toContain('if [[ "$store" == 0 ]]; then\n    bash "$repo/tourbox/macos/native/build.sh"');
    const panel = read("tourbox/macos/panel/Panel.swift");
    expect(panel.match(/#selector\(getPlugins\)/g)).toHaveLength(1);
    expect(panel).toContain('if !paths.edition.usesAccessibility {\n            paragraph(L("macGetPluginsInfo")');
    const entitlements = read("tourbox/macos/panel/store/panel.entitlements");
    expect(entitlements).toContain("com.apple.security.app-sandbox");
    expect(entitlements).not.toContain("automation");
  });
});
