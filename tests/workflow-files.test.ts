// SPDX-License-Identifier: GPL-2.0-or-later
// The GitHub workflow files load, and a change to one always runs it. A workflow file GitHub cannot load does not run
// at all on a pull request: it only shows as a failed run with no jobs ("workflow file issue") on push. PR #73 lost
// its combined suite that way (an unquoted `--only-binary=:all: numpy` in a run: line is not valid YAML).
import { describe, it, expect } from "vitest";
import { spawnSync } from "node:child_process";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

const DIR = join(process.cwd(), ".github", "workflows");
const FILES = readdirSync(DIR).filter((f) => /\.ya?ml$/.test(f)).sort();
const read = (file: string): string => readFileSync(join(DIR, file), "utf8").replace(/\r\n/g, "\n");
const indentOf = (line: string): number => line.length - line.trimStart().length;

// A " #" outside quotes starts a comment.
function cutComment(value: string): string {
  let quote = "";
  for (let i = 0; i < value.length; i++) {
    const c = value[i];
    if (quote) { if (c === quote) quote = ""; continue; }
    if (c === "'" || c === '"') quote = c;
    else if (c === "#" && (i === 0 || /\s/.test(value[i - 1]))) return value.slice(0, i).trimEnd();
  }
  return value.trimEnd();
}

// YAML's most common trap in workflow files: a plain (unquoted) value holding ": " or ending in ":" (it reads as a
// second mapping and the file does not load). Block scalars (| and >) and quoted values are fine.
function plainScalarProblems(text: string, file: string): string[] {
  const problems: string[] = [];
  const lines = text.replace(/\r\n/g, "\n").split("\n");
  let blockIndent = -1;
  lines.forEach((line, i) => {
    if (line.trim() === "") return;
    const indent = indentOf(line);
    if (blockIndent >= 0) {
      if (indent > blockIndent) return;
      blockIndent = -1;
    }
    let rest = line.trim();
    if (rest.startsWith("#")) return;
    let keyIndent = indent;
    while (rest.startsWith("- ")) { rest = rest.slice(2).trimStart(); keyIndent += 2; }
    const m = /^([A-Za-z0-9_.\/-]+):(?:\s+(.*))?$/.exec(rest);
    if (!m) return;
    const value = cutComment((m[2] ?? "").trim());
    if (/^[|>][+-]?\d*$/.test(value)) { blockIndent = keyIndent; return; }
    if (value === "" || /^['"[{&*!]/.test(value)) return;
    if (/:\s/.test(value) || value.endsWith(":")) problems.push(`${file}:${i + 1}: "${m[1]}: ${value}" needs quotes (": " in a plain value)`);
  });
  return problems;
}

// The paths: lists under on: (push, pull_request, ...), by event.
function pathFilters(text: string): Record<string, string[]> {
  const lines = text.replace(/\r\n/g, "\n").split("\n");
  const on = lines.findIndex((l) => /^(on|"on"|'on'):\s*(#.*)?$/.test(l));
  const filters: Record<string, string[]> = {};
  if (on < 0) return filters;
  let event = "";
  let inPaths = false;
  for (let i = on + 1; i < lines.length; i++) {
    const line = lines[i];
    if (line.trim() === "" || line.trimStart().startsWith("#")) continue;
    const indent = indentOf(line);
    if (indent === 0) break;
    const t = line.trim();
    if (indent === 2) { event = t.replace(/:.*$/, ""); inPaths = false; continue; }
    if (indent === 4) {
      inPaths = /^paths:\s*(#.*)?$/.test(t);
      if (inPaths) filters[event] = [];
      continue;
    }
    if (inPaths && t.startsWith("- ")) filters[event].push(cutComment(t.slice(2)).replace(/^(['"])(.*)\1$/, "$2"));
  }
  return filters;
}

describe("GitHub workflow files", () => {
  it("hold no unquoted value with \": \" in it (the file would not load)", () => {
    expect(FILES.length).toBeGreaterThan(0);
    expect(FILES.flatMap((file) => plainScalarProblems(read(file), file))).toEqual([]);
    // the check sees the line that broke PR #73, and leaves the quoted form, block scalars and comments alone
    const broken = "jobs:\n  a:\n    steps:\n      - run: python -m pip install --only-binary=:all: numpy==2.2.6\n";
    expect(plainScalarProblems(broken, "t.yml")).toHaveLength(1);
    const fine = [
      "jobs:", "  a:", "    steps:",
      "      - run: 'python -m pip install --only-binary=:all: numpy==2.2.6'",
      "      - uses: actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1 # v7.0.1",
      "      - run: |", "          echo a: b", "        name: after the block # note: fine", ""
    ].join("\n");
    expect(plainScalarProblems(fine, "t.yml")).toEqual([]);
  });

  // PyYAML, where this machine has it (CI's Python does not, and the check above stands in there)
  const pyyaml = spawnSync(process.env.PYTHON ?? "python", ["-c", "import yaml"], { encoding: "utf8", timeout: 30_000 }).status === 0;
  it.skipIf(!pyyaml)("load as YAML (PyYAML safe_load)", () => {
    for (const file of FILES) {
      const run = spawnSync(process.env.PYTHON ?? "python", ["-c", "import sys, yaml; yaml.safe_load(open(sys.argv[1], encoding='utf-8'))", join(DIR, file)],
        { encoding: "utf8", timeout: 30_000 });
      expect(run.status, `${file}: ${run.stderr}`).toBe(0);
    }
  });

  it("list their own file in every paths: filter, so a change to a workflow always runs it", () => {
    let filtered = 0;
    for (const file of FILES) {
      for (const [event, paths] of Object.entries(pathFilters(read(file)))) {
        filtered++;
        expect(paths, `${file} on.${event}.paths`).toContain(`.github/workflows/${file}`);
      }
    }
    expect(filtered).toBeGreaterThan(0);
    expect(pathFilters("on:\n  push:\n    branches: [main]\n    paths:\n      - a/**\n      - '.github/workflows/x.yml' # self\n  workflow_dispatch:\njobs:\n"))
      .toEqual({ push: ["a/**", ".github/workflows/x.yml"] });
  });

  it("run the combined suite on every pull request to main (no paths filter that could leave a change untested)", () => {
    const filters = pathFilters(read("streamdeck-cross-platform.yml"));
    expect(filters).toEqual({});
    expect(read("streamdeck-cross-platform.yml")).toMatch(/^on:\n  push:\n    branches: \[main\]\n  pull_request:\n    branches: \[main\]\n/m);
  });
});
