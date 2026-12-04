// SPDX-License-Identifier: GPL-2.0-or-later
// Walk a packaged Fadester Companion offline help folder (Windows or macOS):
// verify START-HERE.html, every localized entry/tourbox/vjster page, every local asset (<link>, <script>, <img>, <source>),
// every relative HTML href and #fragment across double-quoted, single-quoted and unquoted attributes,
// and on macOS verify Windows-only pages (setup.html, xbox.html) are absent and unreferenced.
// Usage: node scripts/help/check-archive.mjs <folder-containing-START-HERE-and-help> <windows|mac>
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, posix, relative, resolve } from "node:path";

const LANGUAGES = ["en", "de", "es", "fr", "it", "ja", "ko", "nl", "pt-BR", "ru", "tr", "zh-CN", "zh-TW"];
const MAC_FORBIDDEN_PAGES = new Set(["setup.html", "xbox.html"]);
const EXTERNAL_SCHEME = /^(?:https?:|mailto:|tel:|data:|javascript:|blob:)/i;

function walkHtml(dir, base, out = []) {
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    const st = statSync(full);
    if (st.isDirectory()) walkHtml(full, base, out);
    else if (name.endsWith(".html")) out.push(relative(base, full).replace(/\\/g, "/"));
  }
  return out;
}

/** Strip HTML comments and inline <script>/<style> bodies while preserving opening tags and attributes. */
function stripNonMarkupBodies(html) {
  return html
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/(<script\b[^>]*>)[\s\S]*?(<\/script>)/gi, "$1$2")
    .replace(/(<style\b[^>]*>)[\s\S]*?(<\/style>)/gi, "$1$2");
}

/** Extract an HTML attribute value (double-quoted, single-quoted, or unquoted) from an opening tag's attribute text. */
function extractAttr(attrs, attrName) {
  const re = new RegExp(`(?:^|\\s)${attrName}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s"'=<>` + "`" + `]+))`, "gi");
  const values = [];
  for (const m of attrs.matchAll(re)) {
    values.push(m[1] ?? m[2] ?? m[3] ?? "");
  }
  return values;
}

export function checkHelpTree(rootDir, platform) {
  if (platform !== "windows" && platform !== "mac") {
    throw new Error(`platform must be windows or mac, got ${platform}`);
  }
  const absRoot = resolve(rootDir);
  const problems = [];
  const startHere = join(absRoot, "START-HERE.html");
  const helpDir = join(absRoot, "help");
  if (!existsSync(startHere)) problems.push(`missing START-HERE.html in ${absRoot}`);
  if (!existsSync(helpDir)) {
    problems.push(`missing help/ directory in ${absRoot}`);
    return { files: 0, links: 0, assets: 0, problems };
  }

  const htmlRelPaths = [...(existsSync(startHere) ? ["START-HERE.html"] : []), ...walkHtml(helpDir, absRoot)].sort();
  const htmlByPath = new Map();
  const idsByPath = new Map();
  for (const rel of htmlRelPaths) {
    const rawHtml = readFileSync(join(absRoot, rel), "utf8");
    const cleanHtml = stripNonMarkupBodies(rawHtml);
    htmlByPath.set(rel, cleanHtml);
    const ids = new Set();
    for (const tagMatch of cleanHtml.matchAll(/<([a-zA-Z0-9:-]+)\b([^>]*)>/g)) {
      for (const idVal of extractAttr(tagMatch[2], "id")) {
        if (idVal) ids.add(idVal);
      }
    }
    idsByPath.set(rel, ids);
  }

  // Required entry pages per locale
  for (const lang of LANGUAGES) {
    const required =
      platform === "windows"
        ? ["index.html", "tourbox.html", "xbox.html", "setup.html", "vjster.html"]
        : ["index.html", "tourbox.html", "vjster.html"];
    for (const page of required) {
      const target = `help/${lang}/${page}`;
      if (!htmlByPath.has(target)) problems.push(`${platform}: missing required page ${target}`);
    }
    if (platform === "mac") {
      for (const forbidden of MAC_FORBIDDEN_PAGES) {
        const target = `help/${lang}/${forbidden}`;
        if (htmlByPath.has(target)) problems.push(`mac: Windows-only page must not be packaged: ${target}`);
      }
    }
  }

  // Verify START-HERE.html references the localized help index
  if (htmlByPath.has("START-HERE.html")) {
    const startHtml = htmlByPath.get("START-HERE.html");
    if (!startHtml.includes("help/en/index.html")) problems.push("START-HERE.html missing help/en/index.html fallback");
  }

  // Walk every local navigation link (<a href>, <area href>) and asset (<link href>, <script src>, <img src>, <source src>)
  let links = 0;
  let assets = 0;
  for (const [rel, cleanHtml] of htmlByPath) {
    const dir = posix.dirname(rel);
    for (const tagMatch of cleanHtml.matchAll(/<(a|area|link|script|img|source)\b([^>]*)>/gi)) {
      const tag = tagMatch[1].toLowerCase();
      const attrs = tagMatch[2];
      const attrName = tag === "a" || tag === "area" || tag === "link" ? "href" : "src";
      const values = extractAttr(attrs, attrName);
      for (const rawVal of values) {
        if (rawVal === "") {
          problems.push(`${rel}: empty ${attrName} on <${tag}>`);
          continue;
        }
        if (EXTERNAL_SCHEME.test(rawVal)) continue;
        if (rawVal.startsWith("//")) {
          problems.push(`${rel}: protocol-relative URL "${rawVal}" is forbidden in offline help`);
          continue;
        }

        const hashIdx = rawVal.indexOf("#");
        const rawBeforeHash = hashIdx >= 0 ? rawVal.slice(0, hashIdx) : rawVal;
        const fragment = hashIdx >= 0 ? rawVal.slice(hashIdx + 1) : null;
        const rawPath = rawBeforeHash.split("?")[0];

        let targetRel;
        if (!rawPath) {
          targetRel = rel;
        } else {
          const joined = dir === "." ? rawPath : posix.join(dir, rawPath);
          const absTarget = resolve(absRoot, joined);
          const relFromRoot = relative(absRoot, absTarget).replace(/\\/g, "/");
          if (relFromRoot.startsWith("..") || relFromRoot === "") {
            problems.push(`${rel}: reference "${rawVal}" escapes archive root`);
            continue;
          }
          targetRel = relFromRoot;
        }

        const isNavLink = tag === "a" || tag === "area";
        const isHtmlTarget = targetRel.endsWith(".html") || !rawPath;

        if (!isNavLink && !targetRel.endsWith(".html")) {
          assets++;
          const absAsset = join(absRoot, targetRel);
          if (!existsSync(absAsset) || !statSync(absAsset).isFile()) {
            problems.push(`${rel}: missing local asset "${rawVal}" (${targetRel})`);
          }
          continue;
        }

        links++;
        if (isHtmlTarget) {
          if (!htmlByPath.has(targetRel)) {
            problems.push(`${rel}: broken link "${rawVal}" (missing ${targetRel})`);
            continue;
          }
          if (platform === "mac" && MAC_FORBIDDEN_PAGES.has(posix.basename(targetRel))) {
            problems.push(`mac: ${rel} links to Windows-only page "${rawVal}"`);
          }
          if (fragment !== null) {
            if (fragment === "") {
              problems.push(`${rel}: empty fragment in "${rawVal}"`);
            } else if (!idsByPath.get(targetRel).has(fragment)) {
              problems.push(`${rel}: missing fragment #${fragment} in ${targetRel}`);
            }
          }
        } else {
          const absFile = join(absRoot, targetRel);
          if (!existsSync(absFile) || !statSync(absFile).isFile()) {
            problems.push(`${rel}: broken asset link "${rawVal}" (missing ${targetRel})`);
          }
        }
      }
    }
  }

  return { files: htmlByPath.size, links, assets, problems };
}

const invoked = process.argv[1] && resolve(process.argv[1]).replace(/\\/g, "/").endsWith("scripts/help/check-archive.mjs");
if (invoked) {
  const [, , dirArg, platform] = process.argv;
  if (!dirArg || !platform) {
    console.error("Usage: node scripts/help/check-archive.mjs <dir> <windows|mac>");
    process.exit(2);
  }
  const res = checkHelpTree(resolve(dirArg), platform);
  if (res.problems.length > 0) {
    console.error(`Offline help archive check failed (${platform}):\n  - ${res.problems.join("\n  - ")}`);
    process.exit(1);
  }
  console.log(
    `PASS: offline help (${platform}): ${res.files} HTML files, ${res.links} relative links/fragments, ${res.assets} local assets verified.`
  );
}
