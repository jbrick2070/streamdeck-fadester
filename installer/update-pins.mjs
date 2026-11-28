// SPDX-License-Identifier: GPL-2.0-or-later
// Re-pins the Fadester Suite Setup inputs to newly PUBLISHED releases.
//
//   node installer/update-pins.mjs --midi 1.5.0 --playlister 1.5.0 --sd 1.5.0
// (name only what changed)
// (The VJster Chrome extension has no pin since Suite Setup 2: the setup does not carry it, the Chrome Web Store does.)
// (Visual Sidechain is part of Midi Fadester since 0.9.0 and has no pin of its own.)
//
// For each component named, it downloads the public release asset, computes its SHA-256 and rewrites that entry's
// version, file, url and sha256 in installer/components.json. Components not named keep their pins. Draft releases
// are not public, so publish each release first. Nothing is built or installed.
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const manifestPath = join(here, "components.json");
const gh = "https://github.com/jbrick2070";

const rules = {
  midi: { key: "midiFadester", file: (v) => `midi-fadester-${v}-windows-x64-Installer.exe`, url: (v, f) => `${gh}/midi-fadester/releases/download/${v}/${f}` },
  playlister: { key: "playlister", file: (v) => `obs-playlister-${v}-windows-x64-Installer.exe`, url: (v, f) => `${gh}/obs-playlister/releases/download/${v}/${f}` },
  sd: { key: "fadesterForObs", file: () => "io.github.jbrick2070.fadester-for-obs.streamDeckPlugin", url: (v, f) => `${gh}/streamdeck-fadester/releases/download/v${v}/${f}` }
};

const args = {};
const argv = process.argv.slice(2);
for (let i = 0; i < argv.length; i += 2) {
  const name = argv[i]?.replace(/^--/, "");
  const value = argv[i + 1];
  if (!name || !value || !(name in rules)) throw new Error(`Unknown or incomplete option: ${argv[i]} ${value ?? ""}`);
  if (!/^\d+\.\d+\.\d+$/.test(value)) throw new Error(`--${name} needs a version like 1.2.3, not ${value}`);
  args[name] = value;
}
const names = Object.keys(args).filter((n) => n in rules);
if (names.length === 0) throw new Error("Name at least one component, for example --midi 0.7.0");

const manifest = JSON.parse(readFileSync(manifestPath, "utf8"));
for (const name of names) {
  const rule = rules[name];
  const version = args[name];
  const file = rule.file(version);
  const url = rule.url(version, file);
  const response = await fetch(url, { redirect: "follow" });
  if (!response.ok) throw new Error(`${url}: HTTP ${response.status}. Is the release published (not a draft)?`);
  const bytes = Buffer.from(await response.arrayBuffer());
  const sha256 = createHash("sha256").update(bytes).digest("hex");
  Object.assign(manifest.components[rule.key], { version, file, url, sha256 });
  console.log(`${rule.key}: ${version} ${file} ${sha256} (${bytes.length} bytes)`);
}
writeFileSync(manifestPath, JSON.stringify(manifest, null, 2) + "\n");
console.log(`Updated ${manifestPath}. Commit it, then run the "Fadester Suite Setup (Windows)" workflow.`);
