// SPDX-License-Identifier: GPL-2.0-or-later
// VJster's Appearance choice (owner decision 2026-12-19): Match system, Light or Dark, kept in chrome.storage.local and
// shown as data-theme on <html>. A copy in the page's localStorage lets theme-early.js set it before the page paints,
// so a dark choice never flashes white. Windows High Contrast wins over any choice (the pages' forced-colors CSS).
// No `chrome.*` here, so it is tested in Node.

/** Local storage: "system", "light" or "dark". Absent means "system". */
export const APPEARANCE_KEY = "vjster.appearance";

export type Appearance = "system" | "light" | "dark";
export const APPEARANCES: readonly Appearance[] = ["system", "light", "dark"];

/** A stored value as a choice: anything unknown is "system". */
export function readAppearance(value: unknown): Appearance {
  return value === "light" || value === "dark" ? value : "system";
}

/** The parts of <html> this module touches. */
export interface RootLike {
  setAttribute(name: string, value: string): void;
  removeAttribute(name: string): void;
}

/** The parts of the page's localStorage this module touches. */
export interface MirrorLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

/** Put the choice on <html>: data-theme="light" or "dark", none for "system". */
export function applyAppearance(root: RootLike, value: unknown): Appearance {
  const choice = readAppearance(value);
  if (choice === "system") root.removeAttribute("data-theme");
  else root.setAttribute("data-theme", choice);
  return choice;
}

/** Keep the page's own copy for the next open; a page without localStorage just paints later. */
export function mirrorAppearance(mirror: MirrorLike | null | undefined, value: unknown): void {
  try {
    mirror?.setItem(APPEARANCE_KEY, readAppearance(value));
  } catch {
    // Storage blocked: the choice still comes from chrome.storage a moment later.
  }
}

/** Before the page paints: the copy from the last open, if any. */
export function applyMirroredAppearance(root: RootLike, mirror: MirrorLike | null | undefined): Appearance {
  let stored: string | null = null;
  try {
    stored = mirror?.getItem(APPEARANCE_KEY) ?? null;
  } catch {
    stored = null;
  }
  return applyAppearance(root, stored);
}
