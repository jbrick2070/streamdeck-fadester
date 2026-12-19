// SPDX-License-Identifier: GPL-2.0-or-later
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { checkReleasePins } from "../scripts/suite/check-release-pins.mjs";

const repo = join(__dirname, "..");

type WinPin = {
  version: string;
  file: string;
  url: string;
  sha256: string;
};

type MacPin = WinPin & {
  identifier: string;
  innerPackage: string;
};

const readJson = <T>(rel: string): T =>
  JSON.parse(readFileSync(join(repo, rel), "utf8").replace(/^\uFEFF/, "")) as T;

const readText = (rel: string): string =>
  readFileSync(join(repo, rel), "utf8").replace(/^\uFEFF/, "").replace(/\r\n/g, "\n");

const PAIRS = [
  {
    key: "midiFadester" as const,
    repo: "midi-fadester",
    identifier: "com.jbrick2070.midi-fadester",
    innerPackage: "midi-fadester.pkg",
  },
  {
    key: "playlister" as const,
    repo: "obs-playlister",
    identifier: "com.jbrick2070.obs-playlister",
    innerPackage: "obs-playlister.pkg",
  },
];

describe("Suite Setup pins: Windows and Mac name the same releases", () => {
  const win = readJson<{ components: Record<string, WinPin> }>("installer/components.json");
  const mac = readJson<{ components: Record<string, MacPin> }>("installer/macos/components.json");

  it("Midi Fadester and Playlister have the same version on Windows and Mac", () => {
    for (const { key } of PAIRS) {
      expect(win.components[key].version, key).toBe(mac.components[key].version);
    }
  });

  it("each pin names its own release's file", () => {
    for (const { key, repo: repoName } of PAIRS) {
      const w = win.components[key];
      const m = mac.components[key];
      const v = w.version;
      const winFile = `${repoName}-${v}-windows-x64-Installer.exe`;
      const macFile = `${repoName}-${v}-macos-universal.pkg`;
      expect(w.file, `${key} win file`).toBe(winFile);
      expect(m.file, `${key} mac file`).toBe(macFile);
      expect(w.url, `${key} win url`).toBe(`https://github.com/jbrick2070/${repoName}/releases/download/${v}/${winFile}`);
      expect(m.url, `${key} mac url`).toBe(`https://github.com/jbrick2070/${repoName}/releases/download/${v}/${macFile}`);
      expect(w.sha256, `${key} win sha256`).toMatch(/^[0-9a-f]{64}$/);
      expect(m.sha256, `${key} mac sha256`).toMatch(/^[0-9a-f]{64}$/);
      expect(w.sha256, `${key} win vs mac sha256`).not.toBe(m.sha256);
    }
  });

  it("the Mac pins keep their package names", () => {
    for (const { key, identifier, innerPackage } of PAIRS) {
      expect(mac.components[key].identifier, `${key} identifier`).toBe(identifier);
      expect(mac.components[key].innerPackage, `${key} innerPackage`).toBe(innerPackage);
    }
  });

  it("the tag guard passes for package.json's version", () => {
    const { version } = readJson<{ version: string }>("package.json");
    const changelog = readText("CHANGELOG.md");
    const { problems } = checkReleasePins({ tag: "v" + version, changelog, components: win });
    expect(problems).toHaveLength(0);
  });
});
