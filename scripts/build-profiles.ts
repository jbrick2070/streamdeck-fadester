// SPDX-License-Identifier: GPL-2.0-or-later
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { PluginManifest, Preset, STARTER_DEVICE_TYPES, buildProfile, checkStarters, layoutGuideModule, validatePreset, zip } from "./profile-checks.js";

/**
 * Builds self-contained, importable profiles from our reviewable preset list.
 * It never reads or writes the user's Stream Deck ProfilesV3 directory.
 * Profile structure is based on the locally shipped Stream Deck templates and
 * the V3 manifests produced by Stream Deck 7.1+ (our plugin's minimum is 7.6 since 0.7.7).
 * The shapes, checks and contents live in scripts/profile-checks.ts (tests import them).
 */
const root = resolve(import.meta.dirname, "..");
const pluginDirectory = join(root, "io.github.jbrick2070.fadester-for-obs.sdPlugin");
const manifest = JSON.parse(readFileSync(join(pluginDirectory, "manifest.json"), "utf8")) as PluginManifest;
const presets = JSON.parse(readFileSync(join(root, "profiles", "layouts.json"), "utf8")) as Preset[];

checkStarters(presets);
const outputDirectory = join(pluginDirectory, "profiles");
mkdirSync(outputDirectory, { recursive: true });
const profileManifestEntries: Array<Record<string, unknown>> = [];
const catalog: Array<Record<string, unknown>> = [];

for (const preset of presets) {
  validatePreset(preset, manifest);
  const built = buildProfile(preset, manifest);
  const destination = join(pluginDirectory, `${built.path}.streamDeckProfile`);
  writeFileSync(destination, zip(built.files));
  profileManifestEntries.push(built.manifestEntry);
  catalog.push(built.catalogEntry);
  console.log(`${preset.name}: ${destination}`);
}

// OpenDeck creates one editable native starter from this data on first use: the same Fadester Starter per deck that
// Stream Deck offers when the plugin installs. Keep the actions in the same source as the Elgato downloads.
const starters = STARTER_DEVICE_TYPES.map((deviceType) =>
  presets.find((preset) => preset.starter === true && preset.deviceType === deviceType)!);
const openDeckOutput = join(pluginDirectory, "opendeck");
mkdirSync(openDeckOutput, { recursive: true });
writeFileSync(join(openDeckOutput, "starters.json"), JSON.stringify(starters, null, 2) + "\n");

// The plugin manifest's Profiles list is this output, entry for entry (AutoInstall only on the starters). Only that
// list is rewritten, and only when it differs; its copy for OpenAction (assets/manifest.json) follows, as
// `npm run suite:assemble` writes it. tests/manifest-hygiene.test.ts checks the list; tests/suite-assemble.test.ts checks the copy.
const manifestPath = join(pluginDirectory, "manifest.json");
const manifestText = readFileSync(manifestPath, "utf8");
const liveManifest = JSON.parse(manifestText) as Record<string, unknown>;
if (JSON.stringify(liveManifest.Profiles) !== JSON.stringify(profileManifestEntries)) {
  liveManifest.Profiles = profileManifestEntries;
  // The manifest keeps its own shape: two-space JSON, no newline at the end, and the line ends it had (CRLF or LF).
  const eol = manifestText.includes("\r\n") ? "\r\n" : "\n";
  writeFileSync(manifestPath, JSON.stringify(liveManifest, null, 2).replace(/\n/g, eol), "utf8");
  console.log(`Profiles updated in ${manifestPath}`);
}
const mirrorPath = join(root, "assets", "manifest.json");
const manifestBytes = readFileSync(manifestPath);
if (!existsSync(mirrorPath) || !readFileSync(mirrorPath).equals(manifestBytes)) {
  mkdirSync(dirname(mirrorPath), { recursive: true });
  writeFileSync(mirrorPath, manifestBytes);
  console.log(`Copied to ${mirrorPath}`);
}

// The settings pages' layout list draws each layout's picture from this (tests/onboarding-starter.test.ts keeps it current).
writeFileSync(join(root, "src", "types", "layout-guide.generated.ts"), layoutGuideModule(presets), "utf8");

// Reviewable generated metadata for an eventual in-app preset picker.
for (const [filename, data] of [
  ["catalog.json", catalog],
  ["manifest-entries.json", profileManifestEntries]
] as const) {
  const destination = join(root, "profiles", filename);
  mkdirSync(dirname(destination), { recursive: true });
  writeFileSync(destination, `${JSON.stringify(data, null, 2)}\n`, "utf8");
}
