// SPDX-License-Identifier: GPL-2.0-or-later
/**
 * The small picture of a ready-made layout in the settings pages' layout list: the deck's keys (and dials) as they
 * sit, each used one coloured by what it does, a key to choose after loading drawn as a dashed outline, free keys dim.
 * Drawn from src/types/layout-guide.generated.ts (profiles/layouts.json), so the picture is always the real layout.
 */
import { PLAYLISTER_PALETTE as P } from "../../packages/streamdeck-fadester-shared/src/palette.js";
import type { PresetKind } from "../opendeck/starter-profile.js";

/** One control of the layout's first page: key or dial ("K" / "E"), column, row, kind, 1 when chosen after loading. */
export type LayoutGuideCell = [controller: "K" | "E", column: number, row: number, kind: PresetKind, unbound: 0 | 1];

export interface LayoutGuide {
  columns: number;
  rows: number;
  dials: number;
  pages: number;
  /** What the person chooses after loading, in a fixed order. */
  chooseAfter: Array<"playlister" | "filter">;
  cells: LayoutGuideCell[];
}

/** One colour per job, in the suite's purple and orange on dark: scenes purple, audio orange, sources violet. */
export const LAYOUT_KIND_COLORS: Readonly<Record<PresetKind, string>> = {
  scene: P.accentPurple,
  fade: P.orangeAccent,
  fader: P.orangeAccent,
  layer: P.violetEnd,
  filter: "#E879F9",
  playlister: P.accentYellow,
  meter: P.accentYellow,
  panic: P.programRed,
  page: P.mutedText
};

const KEY = 22;
const GAP = 5;
const PAD = 6;
const DIAL_ROW = 26;

export function renderLayoutPictureSvg(guide: LayoutGuide): string {
  const pitch = KEY + GAP;
  const width = PAD * 2 + guide.columns * pitch - GAP;
  const keysHeight = guide.rows * pitch - GAP;
  const height = PAD * 2 + keysHeight + (guide.dials > 0 ? DIAL_ROW : 0);
  const at = (controller: "K" | "E", column: number, row: number): LayoutGuideCell | undefined =>
    guide.cells.find((cell) => cell[0] === controller && cell[1] === column && cell[2] === row);
  const style = (cell: LayoutGuideCell | undefined): string => {
    if (!cell) return `fill="${P.trackBg}"`;
    const color = LAYOUT_KIND_COLORS[cell[3]];
    return cell[4] ? `fill="none" stroke="${color}" stroke-width="2" stroke-dasharray="3 2"` : `fill="${color}"`;
  };
  const parts: string[] = [];
  for (let row = 0; row < guide.rows; row += 1) {
    for (let column = 0; column < guide.columns; column += 1) {
      const cell = at("K", column, row);
      const inset = cell?.[4] ? 1 : 0;
      parts.push(`<rect x="${PAD + column * pitch + inset}" y="${PAD + row * pitch + inset}" width="${KEY - inset * 2}" height="${KEY - inset * 2}" rx="5" ${style(cell)}${cell ? ` data-kind="${cell[3]}"` : ""}/>`);
    }
  }
  if (guide.dials > 0) {
    // The dials share the deck's width evenly, as on the Stream Deck +.
    const span = (width - PAD * 2) / guide.dials;
    const cy = PAD + keysHeight + DIAL_ROW / 2 + 1;
    for (let column = 0; column < guide.dials; column += 1) {
      const cell = at("E", column, 0);
      const cx = Math.round((PAD + span * column + span / 2) * 10) / 10;
      parts.push(`<circle cx="${cx}" cy="${cy}" r="${cell?.[4] ? 8 : 9}" ${style(cell)}${cell ? ` data-kind="${cell[3]}"` : ""}/>`);
    }
  }
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" data-layout-picture="true">`,
    `<rect x="0.5" y="0.5" width="${width - 1}" height="${height - 1}" rx="8" fill="${P.bgTop}" stroke="${P.trackBorder}"/>`,
    ...parts,
    "</svg>"
  ].join("");
}
