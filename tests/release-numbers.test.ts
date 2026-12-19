// SPDX-License-Identifier: GPL-2.0-or-later
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = join(__dirname, "..");
const read = (path: string): string =>
  readFileSync(join(ROOT, path), "utf8").replace(/^\uFEFF/, "").replace(/\r\n/g, "\n");

describe("Release numbers are written everywhere they are shown", () => {
  it("README and ACTIONS name package.json's version", () => {
    const version = (JSON.parse(read("package.json")) as { version: string }).version;
    expect(read("README.md")).toContain(`**Fadester for OBS ${version}**`);
    expect(read("docs/ACTIONS.md")).toContain(`Fadester for OBS ${version} · Connected to OBS`);
  });

  it("VJster's docs name the standalone plugin's version", () => {
    const manifestVersion = (JSON.parse(read("com.jbrick2070.vjster.sdPlugin/manifest.json")) as { Version: string }).Version;
    const v = manifestVersion.replace(/\.0$/, "");
    expect(read("docs/vjster/README.md")).toContain(`**VJster ${v}**`);
    expect(read("docs/vjster/TESTING.md")).toContain(`(${v}.0 today)`);
  });

  it("The Store listings name the Companion's version", () => {
    const c = (JSON.parse(read("installer/components.json")) as { components: { companion: { version: string } } }).components.companion.version;
    expect(read("tourbox/store/LISTING.md")).toContain(`\nVersion ${c}\n`);
    const translations = read("tourbox/store/LISTING-translations.md");
    expect(translations).toContain(`for version ${c}.`);
    const whatsNewLines = translations
      .split("\n")
      .filter((line) => line.startsWith("**What's new:** ") && line.endsWith(` ${c}`));
    expect(whatsNewLines).toHaveLength(12);
    expect(read("tourbox/macos/panel/store/LISTING.md")).toContain(`the record's version is set to ${c},`);
  });
});
