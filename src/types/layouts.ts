// SPDX-License-Identifier: GPL-2.0-or-later
import { t } from "../i18n/strings.js";

/** Stream Deck keeps editable installed copies. Revise only the starter whose
 * structure changed so unchanged layouts retain their bundled identities. */
export const READY_LAYOUT_REVISION = 2;

const READY_LAYOUT_REVISIONS: Readonly<Record<string, number>> = {
  "plus-source-desk": 3,
  "buttons-source-desk": 4,
  "plus-scene-desk": 3,
  "plus-scene-regular": 3,
  "plus-playlister-transport": 1,
  "plus-vj-rig": 1,
  "buttons-vj-rig": 1
};

export function profileRevisionForSlug(slug: string): number {
  return READY_LAYOUT_REVISIONS[slug] ?? READY_LAYOUT_REVISION;
}

export function profilePathForSlug(slug: string): string {
  return `profiles/${slug}-v${profileRevisionForSlug(slug)}`;
}

/** What a layout is for, in one plain line: the settings page words it (its `layoutLine…` texts). */
export type LayoutPurpose = "scenesDials" | "scenes" | "sceneStudioTbar" | "sceneStudio" | "sources" | "sourcesHalf"
  | "creative" | "playlister" | "vjRig";

/** Titles match the bundled Profiles entries (kept as named, R-I18N-1); the
 * inspector shows them after the translated OBS mode, except the Fadester
 * Starter of each deck (`starter`), which is a product name, shown first and
 * as it is. Only profiles for the active device are offered by the inspector. */
export const READY_LAYOUTS = [
  { slug: "plus-source-desk", title: "Source Desk +", deviceType: 7, obsMode: "either", purpose: "sources" },
  { slug: "plus-source-half", title: "Half Source Desk +", deviceType: 7, obsMode: "either", purpose: "sourcesHalf" },
  { slug: "plus-creative-layer-lab", title: "Creative Layer Lab +", deviceType: 7, obsMode: "either", purpose: "creative" },
  { slug: "buttons-source-desk", title: "Source Desk · 15 keys", deviceType: 0, obsMode: "either", purpose: "sources" },
  { slug: "buttons-source-half", title: "Half Source Desk · 15 keys", deviceType: 0, obsMode: "either", purpose: "sourcesHalf" },
  { slug: "mini-source-desk", title: "Fadester Starter Mini", deviceType: 1, obsMode: "either", purpose: "sources", starter: true },
  { slug: "plus-scene-desk", title: "Scene Desk +", deviceType: 7, obsMode: "studio", purpose: "sceneStudioTbar" },
  { slug: "buttons-creative-layer-lab", title: "Creative Layer Lab · 15 keys", deviceType: 0, obsMode: "either", purpose: "creative" },
  { slug: "buttons-scene-desk", title: "Scene Desk · 15 keys", deviceType: 0, obsMode: "studio", purpose: "sceneStudio" },
  { slug: "plus-scene-regular", title: "Fadester Starter +", deviceType: 7, obsMode: "regular", purpose: "scenesDials", starter: true },
  { slug: "buttons-scene-regular", title: "Fadester Starter 15 Keys", deviceType: 0, obsMode: "regular", purpose: "scenes", starter: true },
  { slug: "plus-playlister-transport", title: "Playlister Transport +", deviceType: 7, obsMode: "either", purpose: "playlister" },
  { slug: "plus-vj-rig", title: "VJ Rig +", deviceType: 7, obsMode: "studio", purpose: "vjRig" },
  { slug: "buttons-vj-rig", title: "VJ Rig · 15 keys", deviceType: 0, obsMode: "studio", purpose: "vjRig" }
] as const satisfies ReadonlyArray<{
  slug: string; title: string; deviceType: 0 | 1 | 7; obsMode: "either" | "studio" | "regular"; purpose: LayoutPurpose; starter?: true;
}>;

export type ReadyLayout = (typeof READY_LAYOUTS)[number];

const LAYOUT_MODE_KEYS = { either: "layoutModeEither", studio: "layoutModeStudio", regular: "layoutModeRegular" } as const;

/** Whether this is its deck's Fadester Starter (the one Stream Deck offers when the plugin installs). */
export function isStarterLayout(layout: ReadyLayout): boolean {
  return "starter" in layout && layout.starter === true;
}

/** The picker name, e.g. "[Studio Mode] Scene Desk +", in the plugin language; a Fadester Starter keeps its own name. */
export function readyLayoutName(layout: ReadyLayout): string {
  return isStarterLayout(layout) ? layout.title : t(LAYOUT_MODE_KEYS[layout.obsMode], { name: layout.title });
}
