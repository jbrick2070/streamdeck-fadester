// SPDX-License-Identifier: GPL-2.0-or-later
// Whether VJster runs from OpenDeck's plugins folder: on its own (com.jbrick2070.vjster.sdPlugin) or inside Fadester for
// OBS (bin/vjster under io.github.jbrick2070.fadester-for-obs.sdPlugin). The settings page's Help then opens the VJster
// help page's OpenDeck part (ui/vjster.js, help everywhere design v2, A1 row 5). OpenDeck may report itself to the page
// as Stream Deck, so the page also listens to this (as Fadester for OBS's pages do, ui/help-link.js). Read-only: an
// error reads as "not OpenDeck".
import { statSync } from "node:fs";
import { basename, dirname, isAbsolute, resolve } from "node:path";

/** What OpenDeck itself keeps in its config folder (as src/opendeck/starter.ts's OPENDECK_MARKERS). */
const MARKERS: ReadonlyArray<{ name: string; dir: boolean }> = [
  { name: "profiles", dir: true }, { name: "settings.json", dir: false }, { name: "settings", dir: true },
  { name: "images", dir: true }, { name: "applications.json", dir: false }
];

/** How far up from the running code the plugin's own folder may be (bin/vjster/plugin.js is three levels down). */
const LEVELS = 4;

/** True when `dir`, or one of its first few parents, is a *.sdPlugin folder in <...>/opendeck/plugins with OpenDeck's own files beside it. */
export function runsInOpenDeck(dir: string): boolean {
  try {
    if (!isAbsolute(dir)) return false;
    let here = resolve(dir);
    for (let level = 0; level <= LEVELS; level += 1) {
      const plugins = dirname(here);
      const config = dirname(plugins);
      if (here.toLowerCase().endsWith(".sdplugin") && basename(plugins).toLowerCase() === "plugins" && basename(config).toLowerCase() === "opendeck") {
        return MARKERS.some(({ name, dir: isDir }) => {
          const found = statSync(resolve(config, name), { throwIfNoEntry: false });
          return found !== undefined && (isDir ? found.isDirectory() : found.isFile());
        });
      }
      if (plugins === here) return false;
      here = plugins;
    }
  } catch {
    return false;
  }
  return false;
}
