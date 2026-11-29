// SPDX-License-Identifier: GPL-2.0-or-later
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { dirname, extname, join, relative, resolve, sep } from "node:path";
import { describe, expect, it } from "vitest";

const root = join(import.meta.dirname, "..");
const tourbox = join(root, "tourbox");
const read = (path: string) => readFileSync(join(root, path), "utf8");

/** The folders and file kinds tourbox/build.ps1 copies into the ZIP's source\tourbox (one level each, not recursive). */
function packagedSource(): { folders: string[]; extensions: string[] } {
  const build = read("tourbox/build.ps1");
  const loop = /foreach\(\$sub in ((?:'[^']+',?)+)\)\{[\s\S]*?\$file\.Extension -in ((?:'[^']+',?)+)\)/.exec(build);
  expect(loop, "build.ps1's source copy loop").not.toBeNull();
  const list = (text: string) => [...text.matchAll(/'([^']+)'/g)].map((m) => m[1]!.replace(/\\/g, "/"));
  return { folders: list(loop![1]!), extensions: list(loop![2]!) };
}

describe("The Windows Companion ZIP's source builds as it is", () => {
  it("ships every file the bridge project builds, including the ones it links from other folders", () => {
    const { folders, extensions } = packagedSource();
    const project = join(tourbox, "bridge", "FadesterCompanionBridge.csproj");
    const linked = [...readFileSync(project, "utf8").matchAll(/Compile Include="([^"]+)"/g)].map((m) => resolve(dirname(project), m[1]!));
    expect(linked.map((file) => relative(tourbox, file).split(sep).join("/"))).toContain("tests/portable/ObsTransportChecks.cs");
    // The project's own folder (default compile items) and every linked file.
    const own = readdirSync(join(tourbox, "bridge")).filter((name) => name.endsWith(".cs")).map((name) => join(tourbox, "bridge", name));
    for (const file of [...own, ...linked]) {
      const rel = relative(tourbox, file).split(sep).join("/");
      expect(existsSync(file), rel).toBe(true);
      expect(folders, `${rel}: its folder is copied`).toContain(dirname(rel));
      expect(extensions, `${rel}: its kind is copied`).toContain(extname(rel));
    }
  });

  it("and build.ps1 refuses a package whose source lacks one of them", () => {
    const build = read("tourbox/build.ps1");
    expect(build).toContain("[regex]::Matches((Get-Content -Raw -LiteralPath $csproj),'Compile Include=\"([^\"]+)\"')");
    expect(build).toContain("throw \"The packaged source lacks $rel, which the bridge project builds.\"");
  });
});
