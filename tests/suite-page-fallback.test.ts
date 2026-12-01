// SPDX-License-Identifier: GPL-2.0-or-later
// The suite's VJster settings page before its script runs: the badge and the note come from the suite's English table
// (scripts/suite/assemble.ts suitePageFallback), and a page whose texts moved stops the assembly.
import { describe, expect, it } from "vitest";
import { suitePageFallback } from "../scripts/suite/assemble.js";

const strings = (pi: Record<string, string>): string =>
  `window.VJSTER_PI_STRINGS = ${JSON.stringify({ en: { pi }, de: { pi: { languageBadge: "alle", languageNote: "Für alle." } } })};\n`;
const page = '<span data-i18n="languageBadge">all VJster controls</span>\n<p data-i18n="languageNote">Applies to all VJster controls.</p>';

describe("suitePageFallback", () => {
  it("takes the badge and the note from the English table, escaped", () => {
    const out = suitePageFallback(page, strings({ languageBadge: "all Fadester for OBS controls", languageNote: "For every key & dial <here>." }));
    expect(out).toContain('data-i18n="languageBadge">all Fadester for OBS controls</span>');
    expect(out).toContain('data-i18n="languageNote">For every key &amp; dial &lt;here&gt;.</p>');
    expect(out).not.toContain("VJster controls");
    expect(out).not.toContain("Für alle");
  });

  it("throws when a text is no longer on the page", () => {
    expect(() => suitePageFallback('<span data-i18n="languageBadge">x</span>', strings({ languageBadge: "b", languageNote: "n" }))).toThrow(/languageNote/);
  });

  it("throws when the English table lacks a text", () => {
    expect(() => suitePageFallback(page, strings({ languageBadge: "b" }))).toThrow(/languageNote/);
  });
});
