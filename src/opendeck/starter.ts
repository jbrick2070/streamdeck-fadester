// SPDX-License-Identifier: GPL-2.0-or-later
import { randomUUID } from "node:crypto";
import { closeSync, existsSync, linkSync, lstatSync, mkdirSync, openSync, readFileSync, realpathSync, statSync, unlinkSync, writeFileSync } from "node:fs";
import { basename, dirname, isAbsolute, join, relative, sep } from "node:path";
import { buildPageProfile, fits, presetPages, profileNameFor, type PluginManifest, type Preset, type Profile } from "./starter-profile.js";

const BUNDLE_ID = "io.github.jbrick2070.fadester-for-obs";
const OLD_BUNDLE_ID = "com.jbrick2070.fadester-for-obs";

export interface OpenDeckStarterDevice {
  pluginDir: string;
  deviceId: string;
  deviceType: number;
  rows?: number;
  columns?: number;
}

export type OpenDeckStarterResult =
  | { status: "created" | "exists"; name: string }
  | { status: "skipped"; reason: "not-opendeck" | "unsupported-device" | "store-not-ready" | "already-offered" };

/** Scope writes to the actual OpenDeck installation containing this running suite. */
export function isOpenDeckInstall(pluginDir: string): boolean {
  if (!isAbsolute(pluginDir) || basename(pluginDir) !== BUNDLE_ID + ".sdPlugin" || !existsSync(pluginDir)) return false;
  const canonical = realpathSync(pluginDir);
  const plugins = dirname(canonical);
  const config = dirname(plugins);
  return basename(canonical) === BUNDLE_ID + ".sdPlugin" && basename(plugins).toLowerCase() === "plugins"
    && basename(config).toLowerCase() === "opendeck" && lstatSync(join(config, "profiles"), { throwIfNoEntry: false })?.isDirectory() === true;
}

/**
 * What OpenDeck itself keeps in its config folder (seen in a real OpenDeck install on Windows: `settings.json`,
 * `settings/`, `profiles/`, `images/`, `applications.json`). A fresh install may make `profiles/` only when its first
 * device connects, so any one of them will do; a bare "opendeck/plugins" that Fadester Suite Setup made has none.
 */
const OPENDECK_MARKERS: ReadonlyArray<{ name: string; dir: boolean }> = [
  { name: "profiles", dir: true }, { name: "settings.json", dir: false }, { name: "settings", dir: true },
  { name: "images", dir: true }, { name: "applications.json", dir: false }
];

/**
 * Read-only, for every "is this OpenDeck" the plugin answers (presence, the T-bar hello, the settings pages' Help and
 * their starter state): it runs from OpenDeck's plugins folder. Looser than
 * isOpenDeckInstall, which guards writes (provisionOpenDeckStarter) and stays exactly as strict: links are followed
 * (stat), any one of OpenDeck's own markers will do, and an error reads as "not OpenDeck".
 */
export function isRunningInOpenDeck(pluginDir: string): boolean {
  try {
    if (!isAbsolute(pluginDir) || basename(pluginDir) !== BUNDLE_ID + ".sdPlugin" || !existsSync(pluginDir)) return false;
    const canonical = realpathSync(pluginDir);
    const plugins = dirname(canonical);
    const config = dirname(plugins);
    if (basename(canonical) !== BUNDLE_ID + ".sdPlugin" || basename(plugins).toLowerCase() !== "plugins"
      || basename(config).toLowerCase() !== "opendeck") return false;
    return OPENDECK_MARKERS.some(({ name, dir }) => {
      const found = statSync(join(config, name), { throwIfNoEntry: false });
      return found !== undefined && (dir ? found.isDirectory() : found.isFile());
    });
  } catch {
    return false;
  }
}

/** The deck's Fadester Starter in the packaged starters (profiles/layouts.json, `"starter": true`), if it has one. */
export function starterForDevice(starters: readonly Preset[], deviceType: number): Preset | undefined {
  return starters.find(preset => preset.starter === true && preset.deviceType === deviceType);
}

function json(file: string): unknown {
  return JSON.parse(readFileSync(file, "utf8").replace(/^\uFEFF/, ""));
}

interface SavedSlot {
  action?: { uuid?: string; UUID?: string };
  children?: Array<SavedSlot | null>;
}

function usesOldPlugin(slot: SavedSlot | null): boolean {
  const uuid = slot?.action?.uuid ?? slot?.action?.UUID;
  return (typeof uuid === "string" && uuid.startsWith(OLD_BUNDLE_ID + ".")) || slot?.children?.some(usesOldPlugin) === true;
}

/** Keep every existing layout, including old or edited layouts. Only the renamed plugin needs a sibling. */
export function starterProfileName(folder: string, canonicalName: string): string {
  const original = join(folder, canonicalName + ".json");
  if (!lstatSync(original, { throwIfNoEntry: false })?.isFile()) return canonicalName;
  try {
    const old = json(original) as Partial<Record<"keys" | "sliders" | "infobars", Array<SavedSlot | null>>>;
    const slots = [...(old.keys ?? []), ...(old.sliders ?? []), ...(old.infobars ?? [])];
    if (slots.some(usesOldPlugin)) {
      return canonicalName + " (New ID)";
    }
  } catch {
    // An unrecognised user profile still owns its name.
  }
  return canonicalName;
}

/**
 * A starter this plugin made under one of the layout's earlier names (or the OpenDeck installer wrote, which leaves no
 * marker), if there is one. A profile of that name that holds the old-ID plugin's actions is the old plugin's, not ours.
 */
function earlierStarter(folder: string, names: readonly string[]): string | undefined {
  for (const name of names) {
    if (!hasProfile(folder, name)) continue;
    if (name.endsWith(" (New ID)")) return name;
    try {
      const old = json(join(folder, name + ".json")) as Partial<Record<"keys" | "sliders" | "infobars", Array<SavedSlot | null>>>;
      if ([...(old.keys ?? []), ...(old.sliders ?? []), ...(old.infobars ?? [])].some(usesOldPlugin)) continue;
    } catch {
      // Unreadable, or only a recovery file: it still owns its name.
    }
    return name;
  }
  return undefined;
}

/** OpenDeck also sees its backup/recovery files as real profiles. */
function hasProfile(folder: string, name: string): boolean {
  return [".json", ".json.temp", ".json.bak"].some(ext => lstatSync(join(folder, name + ext), { throwIfNoEntry: false }) !== undefined);
}

/** Publish a complete file without replacing anything, even when two plugin starts race. OpenDeck ignores .pending files. */
function createOnce(file: string, data: string): boolean {
  const temp = join(dirname(file), randomUUID() + ".pending");
  const fd = openSync(temp, "wx", 0o600);
  try {
    try {
      writeFileSync(fd, data);
    } finally {
      closeSync(fd);
    }
    linkSync(temp, file);
    return true;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "EEXIST") return false;
    throw error;
  } finally {
    unlinkSync(temp);
  }
}

/** The host writes Default before announcing the device, and the selected-profile metadata may follow shortly after. */
function readCurrentProfile(config: string, folder: string, deviceId: string): Profile | undefined {
  const metadata = join(config, "profiles", deviceId + ".json");
  let selected: unknown = "Default";
  if (existsSync(metadata)) {
    if (!lstatSync(metadata).isFile()) return;
    selected = (json(metadata) as { selected_profile?: unknown })?.selected_profile;
  }
  if (typeof selected !== "string" || !selected || selected.split("/").some(part => !part || part === "." || part === ".." || /[\\:\u0000]/.test(part))) return;
  const current = join(folder, selected + ".json");
  if (!existsSync(current) || !lstatSync(current).isFile()) return;
  const child = relative(folder, realpathSync(current));
  if (isAbsolute(child) || child.startsWith(".." + sep)) return;
  const profile = json(current) as Profile;
  return Array.isArray(profile?.keys) && Array.isArray(profile?.sliders) ? profile : undefined;
}

export function provisionOpenDeckStarter(device: OpenDeckStarterDevice): OpenDeckStarterResult {
  if (!isOpenDeckInstall(device.pluginDir)) return { status: "skipped", reason: "not-opendeck" };
  const plugin = realpathSync(device.pluginDir);
  const archive = json(join(plugin, "opendeck", "starters.json")) as Preset[];
  const preset = starterForDevice(archive, device.deviceType);
  if (!preset) return { status: "skipped", reason: "unsupported-device" };
  if (!/^[A-Za-z0-9]{2}-[A-Za-z0-9_-]{1,100}$/.test(device.deviceId)) return { status: "skipped", reason: "store-not-ready" };
  const config = dirname(dirname(plugin));
  const folder = join(config, "profiles", device.deviceId);
  if (!lstatSync(folder, { throwIfNoEntry: false })?.isDirectory()) return { status: "skipped", reason: "store-not-ready" };
  const installed = json(join(plugin, "manifest.json")) as PluginManifest;
  if (installed?.UUID !== BUNDLE_ID) return { status: "skipped", reason: "not-opendeck" };
  const markers = join(config, "fadester-starters");
  const marker = join(markers, device.deviceId + ".json");
  if ((device.rows !== undefined && device.rows !== preset.rows) || (device.columns !== undefined && device.columns !== preset.columns)) {
    return { status: "skipped", reason: "unsupported-device" };
  }
  const [page] = presetPages(preset);
  const canonicalName = profileNameFor(preset, page, 1);
  // A starter made under the layout's earlier name (before it was called Fadester Starter) is still this one.
  const formerNames = (preset.formerNames ?? [])
    .map((name) => profileNameFor({ ...preset, name }, page, 1))
    .flatMap((name) => [name, name + " (New ID)"]);
  const known = [canonicalName, canonicalName + " (New ID)", ...formerNames];
  if (existsSync(markers) && !lstatSync(markers).isDirectory()) return { status: "skipped", reason: "store-not-ready" };
  if (existsSync(marker)) {
    const offered = lstatSync(marker).isFile() ? (json(marker) as { name?: string })?.name : undefined;
    if (offered !== undefined && known.includes(offered) && hasProfile(folder, offered)) return { status: "exists", name: offered };
    // Respect an owner who renamed or removed the starter.
    return { status: "skipped", reason: "already-offered" };
  }
  // No marker yet, but the starter is there under an earlier name (an update, or the OpenDeck installer wrote it):
  // it is remembered as this deck's starter and no second one is made.
  const earlier = earlierStarter(folder, formerNames);
  if (earlier) {
    mkdirSync(markers, { recursive: true });
    createOnce(marker, JSON.stringify({ name: earlier }));
    return { status: "exists", name: earlier };
  }
  const current = readCurrentProfile(config, folder, device.deviceId);
  if (!current) return { status: "skipped", reason: "store-not-ready" };
  const deck = { keys: current.keys.length, dials: current.sliders.length };
  if (!fits(preset, deck)) return { status: "skipped", reason: "unsupported-device" };
  const name = starterProfileName(folder, canonicalName);
  let created = false;
  if (!hasProfile(folder, name)) {
    const { profile } = buildPageProfile(preset, page, installed, plugin, device.deviceId, name, deck);
    created = createOnce(join(folder, name + ".json"), JSON.stringify(profile, null, 2));
  }
  mkdirSync(markers, { recursive: true });
  createOnce(marker, JSON.stringify({ name }));
  return { status: created ? "created" : "exists", name };
}
