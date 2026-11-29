// SPDX-License-Identifier: GPL-2.0-or-later
/**
 * The bundled profiles' shape, checks and contents (PLAN.md 10.6), apart from
 * scripts/build-profiles.ts so tests can import them without writing files.
 * A preset holds one page (`actions`) or several (`pages`); the VJ rig's pages
 * use Elgato's own Next page key, written in the exact shape of Elgato's page
 * plugin (no Fadester manifest entry, no caption), and its checks hold Panic on
 * one key on every page with nothing that changes Program next to it.
 */
import { createHash } from "node:crypto";
import { deflateRawSync } from "node:zlib";
import { profilePathForSlug, profileRevisionForSlug } from "../src/types/layouts.js";

import { actionUuidFor, presetPages, unboundChoice, NEXT_PAGE_ACTION, type Preset, type PresetAction } from "../src/opendeck/starter-profile.js";
export { actionUuidFor, presetPages, unboundChoice, NEXT_PAGE_ACTION, type Preset, type PresetAction, type PresetKind, type PresetPage } from "../src/opendeck/starter-profile.js";

/** The decks that get a Fadester Starter: Stream Deck + (7), 15 keys (0), Mini (1). */
export const STARTER_DEVICE_TYPES = [7, 0, 1] as const;

/** What the person chooses after loading this layout, in a fixed order ("playlister", "filter"). */
export function presetChoices(preset: Preset): Array<"playlister" | "filter"> {
  const found = new Set(presetPages(preset).flatMap((page) => page.actions.map(unboundChoice)));
  return (["playlister", "filter"] as const).filter((choice) => found.has(choice));
}

/**
 * Exactly one Fadester Starter per supported deck, and each one plays at once: one page, no Studio Mode, nothing to
 * choose after loading. Only starters install with the plugin (AutoInstall), so this is also the AutoInstall rule.
 */
export function checkStarters(presets: Preset[]): void {
  for (const deviceType of STARTER_DEVICE_TYPES) {
    const starters = presets.filter((preset) => preset.starter === true && preset.deviceType === deviceType);
    if (starters.length !== 1) throw new Error(`Device type ${deviceType} needs exactly one starter layout, found ${starters.length}.`);
  }
  for (const preset of presets.filter((entry) => entry.starter === true)) {
    if (!(STARTER_DEVICE_TYPES as readonly number[]).includes(preset.deviceType)) throw new Error(`${preset.slug}: no starter for this deck.`);
    if (preset.obsMode === "studio") throw new Error(`${preset.slug}: a starter must not need Studio Mode.`);
    if (presetPages(preset).length !== 1) throw new Error(`${preset.slug}: a starter has one page.`);
    if (presetChoices(preset).length > 0) throw new Error(`${preset.slug}: a starter must work without choosing anything.`);
    if (!/^Fadester Starter /.test(preset.name)) throw new Error(`${preset.slug}: a starter is named "Fadester Starter …".`);
  }
}

export type PluginManifest = {
  Name: string;
  UUID: string;
  Version: string;
  Actions: Array<{ UUID: string; Name: string; Controllers: string[] }>;
};

/** Elgato's page plugin (com.elgato.streamdeck.page.sdPlugin, PrivateAPI, profile format 3.0). */
export const PAGE_PLUGIN = { Name: "Pages", UUID: "com.elgato.streamdeck.page", Version: "1.0" } as const;
function stableUuid(pluginUuid: string, slug: string, seed: string): string {
  const bytes = createHash("sha256").update(`${pluginUuid}:profile:v${profileRevisionForSlug(slug)}:${slug}:${seed}`).digest().subarray(0, 16);
  bytes[6] = (bytes[6]! & 0x0f) | 0x50;
  bytes[8] = (bytes[8]! & 0x3f) | 0x80;
  const hex = bytes.toString("hex");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

function crc32(bytes: Buffer): number {
  let crc = 0xffffffff;
  for (const byte of bytes) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit += 1) {
      crc = (crc >>> 1) ^ ((crc & 1) ? 0xedb88320 : 0);
    }
  }
  return (crc ^ 0xffffffff) >>> 0;
}

/** Small deterministic ZIP writer: standard UTF-8 paths, deflate, no ZIP64. Text is written as UTF-8, bytes as they are. */
export function zip(files: Array<{ path: string; content: string | Buffer }>): Buffer {
  const localRecords: Buffer[] = [];
  const centralRecords: Buffer[] = [];
  let offset = 0;
  for (const file of files) {
    const name = Buffer.from(file.path, "utf8");
    const data = typeof file.content === "string" ? Buffer.from(file.content, "utf8") : file.content;
    const compressed = deflateRawSync(data);
    const checksum = crc32(data);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(0x0800, 6);
    local.writeUInt16LE(8, 8);
    local.writeUInt16LE(0x0021, 12); // 1980-01-01, stable archive date.
    local.writeUInt32LE(checksum, 14);
    local.writeUInt32LE(compressed.length, 18);
    local.writeUInt32LE(data.length, 22);
    local.writeUInt16LE(name.length, 26);
    localRecords.push(local, name, compressed);

    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(0x0800, 8);
    central.writeUInt16LE(8, 10);
    central.writeUInt16LE(0x0021, 14);
    central.writeUInt32LE(checksum, 16);
    central.writeUInt32LE(compressed.length, 20);
    central.writeUInt32LE(data.length, 24);
    central.writeUInt16LE(name.length, 28);
    central.writeUInt32LE(offset, 42);
    centralRecords.push(central, name);
    offset += local.length + name.length + compressed.length;
  }
  const centralData = Buffer.concat(centralRecords);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(files.length, 8);
  end.writeUInt16LE(files.length, 10);
  end.writeUInt32LE(centralData.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...localRecords, centralData, end]);
}

/** A Scene & Transition key that changes Program: a Cut or a Transition (Preview keys do not; no operation is a Transition). */
export function changesProgram(entry: PresetAction): boolean {
  const operation = entry.settings.operation ?? "transition";
  return entry.kind === "scene" && (operation === "cut" || operation === "transition");
}

/**
 * The rig's rules (R-RIG-7): on every page Panic sits on its key and Next page
 * on its own, and no key among the eight around Panic changes Program.
 */
export function checkRigRules(preset: Preset): void {
  if (!preset.rig) return;
  const [panicColumn, panicRow] = preset.rig.panic;
  const [nextColumn, nextRow] = preset.rig.nextPage;
  for (const page of presetPages(preset)) {
    const keys = page.actions.filter((entry) => entry.controller === "Keypad");
    const at = (column: number, row: number): PresetAction | undefined =>
      keys.find((entry) => entry.column === column && entry.row === row);
    const panic = at(panicColumn, panicRow);
    if (!panic || panic.kind !== "panic" || (panic.settings.operation ?? "panic") !== "panic") {
      throw new Error(`${preset.slug} / ${page.name}: Panic must sit on key ${panicColumn},${panicRow} on every page.`);
    }
    const next = at(nextColumn, nextRow);
    if (!next || next.kind !== "page") {
      throw new Error(`${preset.slug} / ${page.name}: Next page must sit on key ${nextColumn},${nextRow} on every page.`);
    }
    for (const entry of keys) {
      if (Math.abs(entry.column - panicColumn) <= 1 && Math.abs(entry.row - panicRow) <= 1 && changesProgram(entry)) {
        throw new Error(`${preset.slug} / ${page.name}: '${entry.label}' changes Program next to Panic (${entry.column},${entry.row}).`);
      }
    }
  }
}

export function validatePreset(preset: Preset, manifest: PluginManifest): void {
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(preset.slug)) {
    throw new Error(`Invalid preset slug '${preset.slug}'.`);
  }
  if (!["either", "studio", "regular"].includes(preset.obsMode)) {
    throw new Error(`${preset.slug}: choose a valid OBS mode label.`);
  }
  if (Boolean(preset.pages) === Boolean(preset.actions)) {
    throw new Error(`${preset.slug}: give either actions (one page) or pages.`);
  }
  // Several pages are a rig: its Panic and Next page keys must be named, or the rig's rules would not run.
  if (presetPages(preset).length > 1 && !preset.rig) {
    throw new Error(`${preset.slug}: a preset with several pages needs rig: { panic, nextPage }.`);
  }
  for (const page of presetPages(preset)) {
    const seen = new Set<string>();
    for (const entry of page.actions) {
      const key = `${entry.controller}:${entry.column},${entry.row}`;
      if (entry.kind === "page") {
        // Elgato's own key, keys only: no Fadester manifest entry to look up.
        if (entry.controller !== "Keypad") throw new Error(`${preset.slug}: a page key must be a key (${key}).`);
      } else {
        const id = actionUuidFor(entry.kind, manifest.UUID);
        const action = manifest.Actions.find((candidate) => candidate.UUID === id);
        if (!action || !action.Controllers.includes(entry.controller)) {
          throw new Error(`${preset.slug}: '${id}' does not support ${entry.controller}.`);
        }
      }
      if (seen.has(key)) {
        throw new Error(`${preset.slug}: repeated position ${key}.`);
      }
      seen.add(key);
      const columns = entry.controller === "Encoder" ? preset.dials : preset.columns;
      const rows = entry.controller === "Encoder" ? 1 : preset.rows;
      if (!Number.isInteger(entry.column) || !Number.isInteger(entry.row) ||
          entry.column < 0 || entry.column >= columns || entry.row < 0 || entry.row >= rows) {
        throw new Error(`${preset.slug}: out-of-range position ${key}.`);
      }
      if (Object.keys(entry.settings).some((name) => /password|token|secret/i.test(name))) {
        throw new Error(`${preset.slug}: profiles must not contain credentials.`);
      }
      if (preset.obsMode !== "studio" &&
          (entry.settings.operation === "preview" ||
           entry.settings.sceneTarget === "__current_preview__" ||
           entry.settings.target === "tbar")) {
        throw new Error(`${preset.slug}: a ${preset.obsMode}-mode preset contains a Studio Mode control.`);
      }
    }
  }
  checkRigRules(preset);
}

/**
 * src/types/layout-guide.generated.ts: what the settings pages' layout list draws for each layout (its first page's
 * keys and dials, how many pages, and what is chosen after loading), from profiles/layouts.json.
 */
export function layoutGuideModule(presets: Preset[]): string {
  const entries = presets.map((preset) => {
    const pages = presetPages(preset);
    // The T-bar dial switches scenes: it is drawn in the scenes' colour, not the audio dials'.
    const cells = pages[0]!.actions.map((entry) => [
      entry.controller === "Encoder" ? "E" : "K", entry.column, entry.row,
      entry.kind === "fader" && entry.settings.target === "tbar" ? "scene" : entry.kind, unboundChoice(entry) ? 1 : 0
    ]);
    const guide = {
      columns: preset.columns, rows: preset.rows, dials: preset.dials, pages: pages.length,
      chooseAfter: presetChoices(preset), cells
    };
    return `  ${JSON.stringify(preset.slug)}: ${JSON.stringify(guide)}`;
  });
  return [
    "// SPDX-License-Identifier: GPL-2.0-or-later",
    "// Generated by scripts/build-profiles.ts from profiles/layouts.json; edit the source, not this file.",
    'import type { LayoutGuide } from "../gfx/layout-picture.js";',
    "",
    "export const LAYOUT_GUIDE: Readonly<Record<string, LayoutGuide>> = {",
    entries.join(",\n"),
    "};",
    ""
  ].join("\n");
}

export interface BuiltProfile {
  path: string;
  files: Array<{ path: string; content: string }>;
  manifestEntry: Record<string, unknown>;
  catalogEntry: Record<string, unknown>;
}

/** The profile's files, its manifest `Profiles` entry and its catalog entry; deterministic (stable UUIDs). */
export function buildProfile(preset: Preset, manifest: PluginManifest): BuiltProfile {
  const pages = presetPages(preset);
  const multi = pages.length > 1;
  // A renamed plugin can coexist with the old one; each needs its own profile, pages and action instances.
  const idFor = (seed: string): string => stableUuid(manifest.UUID, preset.slug, seed);
  const profileUuid = idFor("root");
  const pageUuids = pages.map((_, index) => idFor(index === 0 ? "page" : `page:${index + 1}`));
  const defaultPageUuid = idFor("default");
  const prefix = `${profileUuid.toUpperCase()}.sdProfile`;
  const controllerNames = preset.dials > 0 ? ["Keypad", "Encoder"] : ["Keypad"];
  const pageFiles = pages.map((page, index) => {
    const seed = (controller: string, entry: PresetAction): string =>
      `${index === 0 ? "" : `page:${index + 1}:`}${controller}:${entry.column},${entry.row}`;
    const controllers = controllerNames.map((controller) => {
      const actions: Record<string, unknown> = {};
      for (const entry of page.actions.filter((candidate) => candidate.controller === controller)) {
        const actionId = idFor(seed(controller, entry));
        if (entry.kind === "page") {
          // Elgato's page key exactly: its own plugin block, no settings, no caption (its icon says it).
          actions[`${entry.column},${entry.row}`] = {
            ActionID: actionId,
            LinkedTitle: true,
            Name: "Next Page",
            Plugin: { ...PAGE_PLUGIN },
            Resources: null,
            Settings: {},
            State: 0,
            States: [{}],
            UUID: NEXT_PAGE_ACTION
          };
          continue;
        }
        const actionUuid = actionUuidFor(entry.kind, manifest.UUID);
        const action = manifest.Actions.find((candidate) => candidate.UUID === actionUuid)!;
        const accent = page.accent && page.accent !== "default" && entry.settings.accent === undefined ? { accent: page.accent } : {};
        actions[`${entry.column},${entry.row}`] = {
          ActionID: actionId,
          LinkedTitle: true,
          Name: action.Name,
          Plugin: { Name: manifest.Name, UUID: manifest.UUID, Version: manifest.Version },
          Resources: null,
          Settings: { ...entry.settings, ...accent, labelOverride: entry.label ?? "" },
          State: 0,
          States: [{}],
          UUID: actionUuid
        };
      }
      return { Actions: Object.keys(actions).length > 0 ? actions : null, Type: controller };
    });
    return {
      path: `${prefix}/Profiles/${pageUuids[index]!.toUpperCase()}/manifest.json`,
      content: JSON.stringify({ Controllers: controllers, Icon: "", Name: multi ? page.name : preset.name })
    };
  });
  const rootManifest = {
    Device: { Model: preset.deviceModel, UUID: "" },
    Name: preset.name,
    Pages: { Current: pageUuids[0], Default: defaultPageUuid, Pages: pageUuids },
    Version: "3.0"
  };
  const files = [
    { path: `${prefix}/manifest.json`, content: JSON.stringify(rootManifest) },
    ...pageFiles,
    {
      path: `${prefix}/Profiles/${defaultPageUuid.toUpperCase()}/manifest.json`,
      content: JSON.stringify({
        Controllers: controllerNames.map((Type) => ({ Actions: null, Type })),
        Icon: "", Name: ""
      })
    }
  ];
  const path = profilePathForSlug(preset.slug);
  // Keys and dials in use count the busiest page.
  const most = (controller: string): number => Math.max(...pages.map((page) =>
    page.actions.filter((entry) => entry.controller === controller).length));
  return {
    path,
    files,
    manifestEntry: {
      Name: path,
      DeviceType: preset.deviceType,
      Readonly: false,
      // Stream Deck offers only the deck's Fadester Starter when the plugin installs, and never switches to it by
      // itself; every other layout installs the first time it is opened from a settings page.
      AutoInstall: preset.starter === true,
      DontAutoSwitchWhenInstalled: true
    },
    catalogEntry: {
      slug: preset.slug,
      name: preset.name,
      ...(preset.starter ? { starter: true } : {}),
      description: preset.description,
      obsMode: preset.obsMode,
      deviceType: preset.deviceType,
      file: `${path}.streamDeckProfile`,
      ...(multi ? { pages: pages.map((page) => page.name) } : {}),
      chooseAfterLoading: presetChoices(preset),
      keysUsed: most("Keypad"),
      keysAvailable: preset.columns * preset.rows,
      dialsUsed: most("Encoder"),
      dialsAvailable: preset.dials
    }
  };
}
