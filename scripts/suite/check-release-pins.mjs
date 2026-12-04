// SPDX-License-Identifier: GPL-2.0-or-later
// Tag-time guard for Fadester Suite Setup's external pins (installer/components.json):
// when CHANGELOG.md's section for the release being tagged advertises a Midi Fadester or Playlister release
// (excluding "X.Y.Z or later/newer" feature floors), installer/components.json must already pin at least that version.
// Usage: node scripts/suite/check-release-pins.mjs [vX.Y.Z|X.Y.Z]
import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";

function parseSemver(ver) {
  const m = /^(\d+)\.(\d+)\.(\d+)$/.exec(ver.trim());
  if (!m) throw new Error(`invalid version "${ver}"`);
  return [Number(m[1]), Number(m[2]), Number(m[3])];
}

export function compareSemver(a, b) {
  const pa = parseSemver(a);
  const pb = parseSemver(b);
  for (let i = 0; i < 3; i++) {
    if (pa[i] !== pb[i]) return pa[i] - pb[i];
  }
  return 0;
}

function escapeRegExp(s) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** Extract the markdown body under `## <version>` or `## [<version>]` in CHANGELOG.md without consuming body lines. */
export function extractChangelogSection(changelog, version) {
  const headerRe = new RegExp(`^##[ \\t]+\\[?${escapeRegExp(version)}\\]?(?:[ \\t]|-|$)[^\\r\\n]*(?:\\r?\\n|$)`, "m");
  const m = headerRe.exec(changelog);
  if (!m) return null;
  const start = m.index + m[0].length;
  const rest = changelog.slice(start);
  const nextHeader = /^##[ \t]+/m.exec(rest);
  return nextHeader ? rest.slice(0, nextHeader.index) : rest;
}

/** Highest advertised version of `label` in a changelog section, ignoring floor phrases ("X.Y.Z or later/newer"). */
function highestAdvertisedVersion(section, label) {
  const normalized = section.replace(/[*_~`]+/g, "").replace(/\s+/g, " ");
  const re = new RegExp(
    `\\b${escapeRegExp(label)} (\\d+\\.\\d+\\.\\d+)(?![0-9]|\\.[0-9])(?!,? or (?:later|newer)\\b)`,
    "g"
  );
  let best = null;
  for (const m of normalized.matchAll(re)) {
    const v = m[1];
    if (!best || compareSemver(v, best) > 0) best = v;
  }
  return best;
}

export function checkReleasePins({ tag, changelog, components }) {
  const version = String(tag).replace(/^refs\/tags\//, "").replace(/^v/, "").trim();
  parseSemver(version);
  const problems = [];
  const section = extractChangelogSection(changelog, version);
  if (section === null) {
    problems.push(`CHANGELOG.md has no ## [${version}] section`);
    return { version, problems };
  }

  const checks = [
    { key: "midiFadester", label: "Midi Fadester", flag: "--midi" },
    { key: "playlister", label: "Playlister", flag: "--playlister" }
  ];

  for (const { key, label, flag } of checks) {
    const advertised = highestAdvertisedVersion(section, label);
    if (!advertised) continue;
    const pinned = components?.components?.[key]?.version;
    if (!pinned) {
      problems.push(`installer/components.json is missing components.${key}.version`);
      continue;
    }
    if (compareSemver(pinned, advertised) < 0) {
      problems.push(
        `Hold tag v${version}: CHANGELOG.md [${version}] advertises ${label} ${advertised}, while installer/components.json pins ${key} ${pinned}. ` +
          `Publish ${label} ${advertised} first, run "node installer/update-pins.mjs ${flag} ${advertised}", update installer/README.md, commit, and then tag.`
      );
    }
  }

  return { version, problems };
}

const invoked =
  process.argv[1] && resolve(process.argv[1]).replace(/\\/g, "/").endsWith("scripts/suite/check-release-pins.mjs");
if (invoked) {
  const repoRoot = resolve(import.meta.dirname, "..", "..");
  const pkg = JSON.parse(readFileSync(join(repoRoot, "package.json"), "utf8"));
  const tag = process.argv[2] || process.env.GITHUB_REF_NAME || pkg.version;
  const changelog = readFileSync(join(repoRoot, "CHANGELOG.md"), "utf8");
  const components = JSON.parse(readFileSync(join(repoRoot, "installer", "components.json"), "utf8"));
  const res = checkReleasePins({ tag, changelog, components });
  if (res.problems.length > 0) {
    for (const p of res.problems) console.error(p);
    process.exit(1);
  }
  console.log(
    `ok    Suite Setup pins for v${res.version}: midiFadester ${components.components.midiFadester.version}, playlister ${components.components.playlister.version}.`
  );
}
