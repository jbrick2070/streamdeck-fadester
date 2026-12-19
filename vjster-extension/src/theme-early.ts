// SPDX-License-Identifier: GPL-2.0-or-later
// Loaded first in the <head> of the Side Panel and the options page (MV3 allows no inline script): sets the saved
// Appearance before the page paints. settings-view.ts then follows chrome.storage.

import { applyMirroredAppearance } from "./appearance.js";

let mirror: Storage | null = null;
try {
  mirror = window.localStorage;
} catch {
  mirror = null;
}
applyMirroredAppearance(document.documentElement, mirror);
