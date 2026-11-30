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

// Each job's commands (comments cut), by job id. A job is a two-space key under jobs:.
function jobCommands(text: string): Record<string, string[]> {
  const lines = text.replace(/\r\n/g, "\n").split("\n");
  const jobs: Record<string, string[]> = {};
  let job = "";
  let inJobs = false;
  for (const line of lines) {
    if (line.trim() === "" || line.trimStart().startsWith("#")) continue;
    const indent = indentOf(line);
    if (indent === 0) { inJobs = /^jobs:\s*(#.*)?$/.test(line); job = ""; continue; }
    if (!inJobs) continue;
    if (indent === 2) { job = line.trim().replace(/:.*$/, ""); jobs[job] = []; continue; }
    if (job) jobs[job].push(cutComment(line.trim()));
  }
  return jobs;
}

// Inno Setup is installed only by installer/install-inno.ps1 (three tries: a Chocolatey 504 once failed a job before it
// tested anything), and every job that compiles a setup runs it, with a pinned version, before compiling.
const INNO_SCRIPT = /(^|[\s'"&])\.?[\\/]?installer[\\/]install-inno\.ps1\b/;
const INNO_DIRECT = /\b(?:choco|cinst|winget|scoop)\b.*\binno\.?setup\b|innosetup-[\d.]+\.exe|jrsoftware\.org\/download/i;
const INNO_USE = /\bISCC(?:\.exe)?\b|\bINNO_ISCC\b|build-suite\.ps1/i;
function innoProblems(text: string, file: string): { problems: string[]; jobs: string[] } {
  const problems: string[] = [];
  const jobs: string[] = [];
  for (const [job, lines] of Object.entries(jobCommands(text))) {
    const name = `${file} ${job}`;
    const install = lines.findIndex((l) => INNO_SCRIPT.test(l));
    const use = lines.findIndex((l) => INNO_USE.test(l) && !INNO_SCRIPT.test(l));
    for (const l of lines) if (INNO_DIRECT.test(l)) problems.push(`${name} installs Inno Setup without installer/install-inno.ps1: ${l}`);
    if (install < 0) {
      if (use >= 0) problems.push(`${name} compiles with Inno Setup but never runs installer/install-inno.ps1`);
      continue;
    }
    jobs.push(name);
    if (!/-Version\s+(?:\$env:INNO_VERSION|'?\d+\.\d+\.\d+'?)(\s|'|$)/.test(lines[install])) problems.push(`${name} runs installer/install-inno.ps1 without a pinned -Version`);
    else if (/-Version\s+\$env:INNO_VERSION/.test(lines[install]) && !lines.some((l) => /^INNO_VERSION:\s*'\d+\.\d+\.\d+'$/.test(l)))
      problems.push(`${name} has no pinned INNO_VERSION: 'x.y.z'`);
    if (use >= 0 && use < install) problems.push(`${name} uses Inno Setup before installer/install-inno.ps1 installs it`);
  }
  return { problems, jobs };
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

  it("install Inno Setup only through installer/install-inno.ps1, in every job that compiles a setup", () => {
    const found: string[] = [];
    for (const file of FILES) {
      const { problems, jobs } = innoProblems(read(file), file);
      expect(problems, file).toEqual([]);
      found.push(...jobs);
    }
    expect(found.sort()).toEqual(["suite-installer.yml build", "suite-installer.yml mutation-v2"]);
    // the check sees each way it can go wrong, and leaves comments alone
    const wf = (...steps: string[]): string => ["on: push", "jobs:", "  a:", "    runs-on: windows-latest", "    steps:", ...steps, ""].join("\n");
    const install = ["      - shell: pwsh", "        env:", "          INNO_VERSION: '6.7.1'", "        run: '& .\\installer\\install-inno.ps1 -Version $env:INNO_VERSION'"];
    const build = ["      - run: '& .\\installer\\build-suite.ps1 -Iscc $env:INNO_ISCC'"];
    expect(innoProblems(wf(...install, ...build), "t.yml")).toEqual({ problems: [], jobs: ["t.yml a"] });
    expect(innoProblems(wf(...build), "t.yml").problems).toEqual(["t.yml a compiles with Inno Setup but never runs installer/install-inno.ps1"]);
    expect(innoProblems(wf("      - run: |", "          choco install innosetup --version 6.7.1 -y", ...build), "t.yml").problems).toEqual([
      "t.yml a installs Inno Setup without installer/install-inno.ps1: choco install innosetup --version 6.7.1 -y",
      "t.yml a compiles with Inno Setup but never runs installer/install-inno.ps1"
    ]);
    expect(innoProblems(wf(...install, "      - run: winget install JRSoftware.InnoSetup"), "t.yml").problems)
      .toEqual(["t.yml a installs Inno Setup without installer/install-inno.ps1: - run: winget install JRSoftware.InnoSetup"]);
    expect(innoProblems(wf(...build, ...install), "t.yml").problems).toEqual(["t.yml a uses Inno Setup before installer/install-inno.ps1 installs it"]);
    expect(innoProblems(wf("      - run: '& .\\installer\\install-inno.ps1'", ...build), "t.yml").problems)
      .toEqual(["t.yml a runs installer/install-inno.ps1 without a pinned -Version"]);
    expect(innoProblems(wf(...install.filter((l) => !l.includes("INNO_VERSION:")), ...build), "t.yml").problems)
      .toEqual(["t.yml a has no pinned INNO_VERSION: 'x.y.z'"]);
    expect(innoProblems(wf("      # - run: choco install innosetup", "      - run: echo ok # choco install innosetup"), "t.yml")).toEqual({ problems: [], jobs: [] });
  });

  it("has installer/install-inno.ps1 try three times, 20 s then 60 s apart, and fail after the last try", () => {
    const script = readFileSync(join(process.cwd(), "installer", "install-inno.ps1"), "utf8").replace(/\r\n/g, "\n");
    const code = script.split("\n").filter((l) => !l.trimStart().startsWith("#")).join("\n");
    expect(code).toContain("[int[]]$WaitSeconds = @(20, 60)");
    expect(code).toMatch(/for \(\$try = 1; ; \$try\+\+\) \{\n\s+choco install innosetup --version \$Version -y --no-progress --allow-downgrade --force\n/);
    expect(code).toMatch(/if \(\$try -ge \$tries\) \{ throw /);
    expect(code).toContain("Start-Sleep -Seconds $wait");
    expect(code).toContain('throw "Inno Setup $Version is not at $IsccPath."');
    expect(code).toContain("$ErrorActionPreference = 'Stop'");
    expect(code.match(/choco install/g)).toHaveLength(1);
  });

  // The script itself, with a stand-in choco that fails a given number of times (no waits, nothing installed).
  const shell = ["pwsh", "powershell"].find((exe) => spawnSync(exe, ["-NoProfile", "-Command", "exit 0"], { encoding: "utf8", timeout: 60_000 }).status === 0);
  it.skipIf(!shell)("has installer/install-inno.ps1 install after two failures, and stop after the third", () => {
    const run = (failures: number, iscc = process.execPath) => spawnSync(shell!, ["-NoProfile", "-NonInteractive", "-Command", [
      "$ErrorActionPreference = 'Stop'; $env:GITHUB_ENV = $null; $global:calls = 0",
      `function choco { $global:calls++; Write-Host "choco $args"; $global:LASTEXITCODE = [int]($global:calls -le ${failures}) }`,
      `try { & '${join(process.cwd(), "installer", "install-inno.ps1")}' -Version 6.7.1 -WaitSeconds 0,0 -IsccPath '${iscc}' } finally { Write-Host "calls=$global:calls" }`
    ].join("\n")], { encoding: "utf8", timeout: 60_000 });
    const ok = run(2);
    expect(ok.status, ok.stdout + ok.stderr).toBe(0);
    expect(ok.stdout).toContain("choco install innosetup --version 6.7.1 -y --no-progress --allow-downgrade --force");
    expect(ok.stdout).toContain("try 2 of 3");
    expect(ok.stdout).toContain("calls=3");
    const failed = run(3);
    expect(failed.status).not.toBe(0);
    expect(failed.stdout).toContain("calls=3");
    expect(failed.stdout + failed.stderr).toContain("Installing Inno Setup 6.7.1 failed 3 times");
    const missing = run(0, join(process.cwd(), "no-such-folder", "ISCC.exe"));
    expect(missing.status).not.toBe(0);
    expect(missing.stdout).toContain("calls=1");
    expect(missing.stdout + missing.stderr).toContain("is not at");
  });
});
