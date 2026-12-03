// SPDX-License-Identifier: GPL-2.0-or-later
// Walk a packaged Fadester Companion offline help folder (Windows or macOS):
// verify START-HERE.html, every localized entry/tourbox/vjster page, every relative HTML href and #fragment,
// and on macOS verify Windows-only pages (setup.html, xbox.html) are absent and unreferenced.
// Usage: node scripts/help/check-archive.mjs <folder-containing-START-HERE-and-help> <windows|mac>
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, posix, relative, resolve } from "node:path";

const LANGUAGES = ["en", "de", "es", "fr", "it", "ja", "ko", "nl", "pt-BR", "ru", "tr", "zh-CN", "zh-TW"];
const MAC_FORBIDDEN_PAGES = new Set(["setup.html", "xbox.html"]);

function walkHtml(dir, base, out = []) {
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    const st = statSync(full);
    if (st.isDirectory()) walkHtml(full, base, out);
    else if (name.endsWith(".html")) out.push(relative(base, full).replace(/\\/g, "/"));
  }
  return out;
}

export function checkHelpTree(rootDir, platform) {
  if (platform !== "windows" && platform !== "mac") {
    throw new Error(`platform must be windows or mac, got ${platform}`);
  }
  const problems = [];
  const startHere = join(rootDir, "START-HERE.html");
  const helpDir = join(rootDir, "help");
  if (!existsSync(startHere)) problems.push(`missing START-HERE.html in ${rootDir}`);
  if (!existsSync(helpDir)) {
    problems.push(`missing help/ directory in ${rootDir}`);
    return { files: 0, links: 0, problems };
  }

  const htmlRelPaths = [...(existsSync(startHere) ? ["START-HERE.html"] : []), ...walkHtml(helpDir, rootDir)].sort();
  const htmlByPath = new Map();
  const idsByPath = new Map();
  for (const rel of htmlRelPaths) {
    const html = readFileSync(join(rootDir, rel), "utf8");
    htmlByPath.set(rel, html);
    const ids = new Set();
    for (const m of html.matchAll(/\bid="([^"]+)"/g)) ids.add(m[1]);
    idsByPath.set(rel, ids);
  }

  // Required entry pages per locale
  for (const lang of LANGUAGES) {
    const required = platform === "windows" ? ["index.html", "tourbox.html", "xbox.html", "setup.html", "vjster.html"] : ["index.html", "tourbox.html", "vjster.html"];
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

  // Walk every relative link and #fragment across every packaged HTML file
  let links = 0;
  for (const [rel, html] of htmlByPath) {
    const dir = posix.dirname(rel);
    for (const m of html.matchAll(/<a\b[^>]*\bhref="([^"]+)"/g)) {
      const href = m[1];
      if (/^(https?:|mailto:|javascript:)/i.test(href)) continue;
      links++;
      const [rawTarget, fragment] = href.split("#");
      const targetPath = rawTarget ? posix.normalize(dir === "." ? rawTarget : posix.join(dir, rawTarget)) : rel;
      if (!htmlByPath.has(targetPath)) {
        problems.push(`${rel}: broken link "${href}" (missing ${targetPath})`);
        continue;
      }
      if (platform === "mac" && MAC_FORBIDDEN_PAGES.has(posix.basename(targetPath))) {
        problems.push(`mac: ${rel} links to Windows-only page "${href}"`);
      }
      if (fragment && !idsByPath.get(targetPath).has(fragment)) {
        problems.push(`${rel}: missing fragment #${fragment} in ${targetPath}`);
      }
    }
  }

  return { files: htmlByPath.size, links, problems };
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
  console.log(`PASS: offline help (${platform}): ${res.files} HTML files, ${res.links} relative links/fragments verified.`);
}
