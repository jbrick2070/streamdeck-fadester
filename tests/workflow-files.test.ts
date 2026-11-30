// SPDX-License-Identifier: GPL-2.0-or-later
// The GitHub workflow files load, and a change to one always runs it. A workflow file GitHub cannot load does not run
// at all on a pull request: it only shows as a failed run with no jobs ("workflow file issue") on push. PR #73 lost
// its combined suite that way (an unquoted `--only-binary=:all: numpy` in a run: line is not valid YAML).
import { describe, it, expect } from "vitest";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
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

// A workflow's jobs and steps, as far as the Inno Setup check needs them: each step's run: script (comments cut),
// shell: and env:, each job's runs-on:, env: and defaults.run.shell, and the workflow's own env: and defaults. A step's
// name: (or any other key) is never read as part of its script.
interface WfStep { name?: string; shell?: string; env: Record<string, string>; run: string[] }
interface WfJob { id: string; runsOn: string; shell?: string; env: Record<string, string>; steps: WfStep[] }
interface Wf { shell?: string; env: Record<string, string>; jobs: WfJob[] }
interface Entry { key: string; value: string; block: string[] }
const isContent = (line: string): boolean => line.trim() !== "" && !line.trimStart().startsWith("#");
const unquoteValue = (value: string): string => cutComment(value.trim()).replace(/^(['"])(.*)\1$/, "$2");
// The keys of one mapping (every content line at the mapping's indent), each with the lines nested under it.
function entries(lines: string[]): Entry[] {
  const first = lines.find(isContent);
  if (!first) return [];
  const indent = indentOf(first);
  const out: Entry[] = [];
  for (const line of lines) {
    if (isContent(line) && indentOf(line) === indent) {
      const m = /^([A-Za-z0-9_.-]+):(?:\s+(.*))?$/.exec(line.trim());
      if (m) { out.push({ key: m[1], value: m[2] ?? "", block: [] }); continue; }
    }
    if (out.length && (line.trim() === "" || indentOf(line) > indent || !isContent(line))) out[out.length - 1].block.push(line);
  }
  return out;
}
const mapOf = (lines: string[]): Record<string, string> =>
  Object.fromEntries(entries(lines).map((e) => [e.key, unquoteValue(e.value)]));
const shellOf = (defaults: Entry | undefined): string | undefined => {
  const run = entries(defaults?.block ?? []).find((e) => e.key === "run");
  const shell = entries(run?.block ?? []).find((e) => e.key === "shell");
  return shell ? unquoteValue(shell.value) : undefined;
};
// A run: value's commands, one per line, with comment lines dropped and " #" comments cut.
function scriptOf(entry: Entry): string[] {
  const value = cutComment(entry.value.trim());
  const lines = /^[|>][+-]?\d*$/.test(value) ? entry.block : [unquoteValue(entry.value)];
  return lines.filter(isContent).map((line) => cutComment(line.trim()));
}
function readJobs(text: string): Wf {
  const top = entries(text.replace(/\r\n/g, "\n").split("\n"));
  const wf: Wf = { shell: shellOf(top.find((e) => e.key === "defaults")), env: mapOf(top.find((e) => e.key === "env")?.block ?? []), jobs: [] };
  for (const j of entries(top.find((e) => e.key === "jobs")?.block ?? [])) {
    const body = entries(j.block);
    const get = (key: string): Entry | undefined => body.find((e) => e.key === key);
    const job: WfJob = { id: j.key, runsOn: unquoteValue(get("runs-on")?.value ?? ""), shell: shellOf(get("defaults")), env: mapOf(get("env")?.block ?? []), steps: [] };
    // Each "- " item of steps:, its first key moved onto the item's key column.
    let item: string[] | undefined;
    const items: string[][] = [];
    const stepLines = get("steps")?.block ?? [];
    const dash = stepLines.find((l) => isContent(l) && l.trimStart().startsWith("- "));
    const dashIndent = dash ? indentOf(dash) : -1;
    for (const line of stepLines) {
      if (isContent(line) && indentOf(line) === dashIndent && line.trimStart().startsWith("- ")) {
        item = [" ".repeat(dashIndent + 2) + line.trimStart().slice(2)];
        items.push(item);
      } else item?.push(line);
    }
    for (const lines of items) {
      const keys = entries(lines);
      const key = (k: string): Entry | undefined => keys.find((e) => e.key === k);
      const run = key("run");
      job.steps.push({
        name: key("name") && unquoteValue(key("name")!.value),
        shell: key("shell") && unquoteValue(key("shell")!.value),
        env: mapOf(key("env")?.block ?? []),
        run: run ? scriptOf(run) : []
      });
    }
    wf.jobs.push(job);
  }
  return wf;
}

// Inno Setup is installed only by installer/install-inno.ps1 (three tries: a Chocolatey 504 once failed a job before it
// tested anything), and every job that compiles a setup runs it first: in PowerShell, with nothing but a pinned
// -Version (no -WaitSeconds that could turn the retry off), INNO_VERSION set where the step can see it.
const INNO_SCRIPT = /installer[\\/]install-inno\.ps1\b/i;
const INNO_CALL = /^&\s+\.[\\/]installer[\\/]install-inno\.ps1\s+-Version\s+(?:\$env:INNO_VERSION|'\d+\.\d+\.\d+'|\d+\.\d+\.\d+)$/;
const INNO_DIRECT = /\b(?:choco|cinst|winget|scoop)\b.*\binno\.?setup\b|innosetup-[\d.]+\.exe|jrsoftware\.org\/download/i;
// The compiler at work: build-suite.ps1 run (not -DownloadOnly), ISCC run as a command, or the installed ISCC's path.
// A command named by its path: relative, absolute or built from a variable (& "$dir\build-suite.ps1"), and quoted
// when it holds spaces (& "C:\Program Files (x86)\Inno Setup 6\ISCC.exe").
const COMMAND_START = String.raw`(?:^|[;|{(]\s*|&\s*)`;
const runsCommand = (file: string): RegExp => new RegExp(COMMAND_START +
  String.raw`(?:(["'])(?:[^"'\n]*[\\/])?${file}\1|(?:[^\s"'\\/]*[\\/])*${file}(?![\w.-]))(?:\s|$)`, "i");
const RUNS_BUILD = runsCommand(String.raw`build-suite\.ps1`);
const RUNS_ISCC = runsCommand(String.raw`iscc(?:\.exe)?`);
const compiles = (line: string): boolean =>
  (RUNS_BUILD.test(line) && !/-DownloadOnly\b/i.test(line)) || RUNS_ISCC.test(line) || /\$env:INNO_ISCC\b/i.test(line);
function innoProblems(text: string, file: string): { problems: string[]; jobs: string[] } {
  const problems: string[] = [];
  const jobs: string[] = [];
  const wf = readJobs(text);
  for (const job of wf.jobs) {
    const name = `${file} ${job.id}`;
    let install = -1;
    let use = -1;
    job.steps.forEach((step, s) => {
      step.run.forEach((line, l) => {
        const at = s * 10_000 + l;
        if (INNO_DIRECT.test(line)) problems.push(`${name} installs Inno Setup without installer/install-inno.ps1: ${line}`);
        if (INNO_SCRIPT.test(line)) {
          if (install < 0) install = at;
          if (!INNO_CALL.test(line)) problems.push(`${name} runs installer/install-inno.ps1 with anything but a pinned -Version: ${line}`);
          // With no shell: the runner's default decides (pwsh on Windows, bash elsewhere). A runs-on that is an expression
          // (a matrix value) cannot be told here, so then the step must name its shell.
          const shell = step.shell ?? job.shell ?? wf.shell ??
            (job.runsOn.includes("${{") ? undefined : /windows/i.test(job.runsOn) ? "pwsh" : "bash");
          if (shell === undefined) problems.push(`${name} runs installer/install-inno.ps1 with no shell: and runs-on ${job.runsOn}`);
          else if (!/^(pwsh|powershell)$/.test(shell)) problems.push(`${name} runs installer/install-inno.ps1 in ${shell}, not PowerShell`);
          if (/\$env:INNO_VERSION\b/.test(line) && !/^\d+\.\d+\.\d+$/.test(step.env.INNO_VERSION ?? job.env.INNO_VERSION ?? wf.env.INNO_VERSION ?? ""))
            problems.push(`${name} has no pinned INNO_VERSION: 'x.y.z' for its installer/install-inno.ps1 step`);
        } else if (compiles(line) && use < 0) use = at;
      });
    });
    if (install < 0) {
      if (use >= 0) problems.push(`${name} compiles with Inno Setup but never runs installer/install-inno.ps1`);
      continue;
    }
    jobs.push(name);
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
    // the check sees each way it can go wrong, and leaves comments and step names alone
    const wf = (...steps: string[]): string => ["on: push", "jobs:", "  a:", "    runs-on: windows-2025", "    steps:", ...steps, ""].join("\n");
    const call = "& .\\installer\\install-inno.ps1 -Version $env:INNO_VERSION";
    const install = ["      - name: Install the pinned Inno Setup", "        shell: pwsh", "        env:", "          INNO_VERSION: '6.7.1'", `        run: '${call}'`];
    const build = ["      - run: '& .\\installer\\build-suite.ps1 -Iscc $env:INNO_ISCC'"];
    const problems = (...steps: string[]): string[] => innoProblems(wf(...steps), "t.yml").problems;
    expect(innoProblems(wf(...install, ...build), "t.yml")).toEqual({ problems: [], jobs: ["t.yml a"] });
    expect(problems(...install.map((l) => l.replace(`run: '${call}'`, `run: |\n          ${call}`)), ...build)).toEqual([]);
    expect(problems(...install.filter((l) => !l.includes("shell:")), ...build)).toEqual([]); // Windows' default shell is pwsh
    expect(problems(...build)).toEqual(["t.yml a compiles with Inno Setup but never runs installer/install-inno.ps1"]);
    expect(problems("      - run: '& \"$dir\\build-suite.ps1\" -CompanionBuild x'"))
      .toEqual(["t.yml a compiles with Inno Setup but never runs installer/install-inno.ps1"]);
    expect(problems("      - run: '& C:\\a\\b\\build-suite.ps1'")).toEqual(["t.yml a compiles with Inno Setup but never runs installer/install-inno.ps1"]);
    // quoted paths with spaces, the compiler's own default folder among them
    const never = ["t.yml a compiles with Inno Setup but never runs installer/install-inno.ps1"];
    expect(problems("      - run: '& \"C:\\Program Files (x86)\\Inno Setup 6\\ISCC.exe\" /Q setup.iss'")).toEqual(never);
    expect(problems("      - run: '& \"${env:ProgramFiles(x86)}\\Inno Setup 6\\ISCC.exe\" /Q setup.iss'")).toEqual(never);
    expect(problems("      - run: |", "          & 'D:\\my builds\\installer\\build-suite.ps1' -CompanionBuild x")).toEqual(never);
    expect(problems("      - run: '& \"C:\\Program Files (x86)\\Inno Setup 6\\ISCC\" /Q setup.iss'")).toEqual(never);
    expect(problems("      - run: '& $ENV:inno_iscc /Q setup.iss'")).toEqual(never);
    expect(problems("      - run: echo \"C:\\Program Files (x86)\\Inno Setup 6\\ISCC.exe\" is the compiler")).toEqual([]);
    expect(problems("      - run: '& \"C:\\tools\\iscc-wrapper.exe\" /Q'")).toEqual([]);
    const matrixRunner = (...steps: string[]): string => wf(...steps).replace("runs-on: windows-2025", "runs-on: ${{ matrix.os }}");
    expect(innoProblems(matrixRunner(...install.filter((l) => !l.includes("shell:")), ...build), "t.yml").problems)
      .toEqual(["t.yml a runs installer/install-inno.ps1 with no shell: and runs-on ${{ matrix.os }}"]);
    expect(innoProblems(matrixRunner(...install, ...build), "t.yml").problems).toEqual([]);
    expect(problems("      - run: '& .\\installer\\build-suite.ps1 -DownloadOnly'", "      - run: echo build-suite.ps1 ISCC")).toEqual([]);
    expect(problems("      - run: iscc /Q setup.iss")).toEqual(["t.yml a compiles with Inno Setup but never runs installer/install-inno.ps1"]);
    expect(problems("      - run: |", "          choco install innosetup --version 6.7.1 -y", ...build)).toEqual([
      "t.yml a installs Inno Setup without installer/install-inno.ps1: choco install innosetup --version 6.7.1 -y",
      "t.yml a compiles with Inno Setup but never runs installer/install-inno.ps1"
    ]);
    expect(problems(...install, "      - run: winget install JRSoftware.InnoSetup"))
      .toEqual(["t.yml a installs Inno Setup without installer/install-inno.ps1: winget install JRSoftware.InnoSetup"]);
    expect(problems(...build, ...install)).toEqual(["t.yml a uses Inno Setup before installer/install-inno.ps1 installs it"]);
    expect(problems(...install.map((l) => l.replace(" -Version $env:INNO_VERSION", "")), ...build))
      .toEqual(["t.yml a runs installer/install-inno.ps1 with anything but a pinned -Version: & .\\installer\\install-inno.ps1"]);
    expect(problems(...install.map((l) => l.replace("INNO_VERSION'", "INNO_VERSION -WaitSeconds @()'")), ...build))
      .toEqual(["t.yml a runs installer/install-inno.ps1 with anything but a pinned -Version: & .\\installer\\install-inno.ps1 -Version $env:INNO_VERSION -WaitSeconds @()"]);
    expect(problems(...install.map((l) => l.replace("shell: pwsh", "shell: bash")), ...build))
      .toEqual(["t.yml a runs installer/install-inno.ps1 in bash, not PowerShell"]);
    expect(innoProblems(wf(...install.filter((l) => !l.includes("shell:")), ...build).replace("    steps:", "    defaults:\n      run:\n        shell: bash\n    steps:"), "t.yml").problems)
      .toEqual(["t.yml a runs installer/install-inno.ps1 in bash, not PowerShell"]);
    // INNO_VERSION only counts where the install step sees it (its own, the job's or the workflow's env:)
    const noVersion = install.filter((l) => !/^\s+env:$|INNO_VERSION:/.test(l));
    expect(problems(...noVersion, ...build)).toEqual(["t.yml a has no pinned INNO_VERSION: 'x.y.z' for its installer/install-inno.ps1 step"]);
    expect(problems("      - env:", "          INNO_VERSION: '6.7.1'", "        run: echo other step", ...noVersion, ...build))
      .toEqual(["t.yml a has no pinned INNO_VERSION: 'x.y.z' for its installer/install-inno.ps1 step"]);
    expect(problems(...install.map((l) => l.replace("'6.7.1'", "latest")), ...build))
      .toEqual(["t.yml a has no pinned INNO_VERSION: 'x.y.z' for its installer/install-inno.ps1 step"]);
    expect(innoProblems(wf(...noVersion, ...build).replace("    steps:", "    env:\n      INNO_VERSION: '6.7.1'\n    steps:"), "t.yml").problems).toEqual([]);
    expect(innoProblems(wf(...noVersion, ...build).replace("jobs:", "env:\n  INNO_VERSION: '6.7.1'\njobs:"), "t.yml").problems).toEqual([]);
    // a step's name: is not its script, and comments are not commands
    expect(problems("      - name: run installer/install-inno.ps1 and $env:INNO_ISCC", "        run: echo ok")).toEqual([]);
    expect(problems("      - name: Install the pinned Inno Setup", "        run: choco install innosetup", ...build)).toEqual([
      "t.yml a installs Inno Setup without installer/install-inno.ps1: choco install innosetup",
      "t.yml a compiles with Inno Setup but never runs installer/install-inno.ps1"
    ]);
    expect(problems("      # - run: choco install innosetup", "      - run: echo ok # choco install innosetup")).toEqual([]);
  });

  it("has installer/install-inno.ps1 try three times, 20 s then 60 s apart, and fail after the last try", () => {
    const script = readFileSync(join(process.cwd(), "installer", "install-inno.ps1"), "utf8").replace(/\r\n/g, "\n");
    const code = script.split("\n").filter((l) => !l.trimStart().startsWith("#")).join("\n");
    expect(code).toContain("[int[]]$WaitSeconds = @(20, 60)");
    expect(code).toMatch(/for \(\$try = 1; ; \$try\+\+\) \{\n\s+choco install innosetup --version \$Version -y --no-progress --allow-downgrade --force\n/);
    expect(code).toMatch(/if \(\$try -ge \$tries\) \{ throw /);
    expect(code).toContain("$ErrorActionPreference = 'Stop'");
    expect(code).toContain("$PSNativeCommandUseErrorActionPreference = $false");
    expect(code).toContain("$global:LASTEXITCODE = 0");
    expect(code.match(/choco install/g)).toHaveLength(1);
  });

  // The script itself, run as GitHub's pwsh step runs it ($ErrorActionPreference 'stop' first, "exit $LASTEXITCODE"
  // last), with a stand-in choco (fails a given number of times, then answers a given code) and Start-Sleep (records
  // the waits instead of waiting). On Windows PowerShell is always there, so the test never skips there.
  const shell = ["pwsh", "powershell"].find((exe) => spawnSync(exe, ["-NoProfile", "-Command", "exit 0"], { encoding: "utf8", timeout: 60_000 }).status === 0);
  it.skipIf(!shell && process.platform !== "win32")("has installer/install-inno.ps1 retry, export INNO_ISCC, and fail clearly", () => {
    expect(shell, "PowerShell (pwsh or powershell) on Windows").toBeTruthy();
    const dir = mkdtempSync(join(tmpdir(), "install-inno-"));
    const lit = (s: string): string => `'${s.replace(/'/g, "''")}'`;
    let n = 0;
    const run = ({ failures = 0, success = 0, iscc = process.execPath, version = "6.7.1" } = {}) => {
      const githubEnv = join(dir, `github-env-${n++}`);
      writeFileSync(githubEnv, "");
      const out = spawnSync(shell!, ["-NoProfile", "-NonInteractive", "-Command", [
        "$ErrorActionPreference = 'stop'",
        `$env:GITHUB_ENV = ${lit(githubEnv)}; $global:calls = 0; $global:sleeps = @()`,
        `function choco { $global:calls++; Write-Host "choco $args"; $global:LASTEXITCODE = if ($global:calls -le ${failures}) { 1 } else { ${success} } }`,
        "function Start-Sleep { param([int]$Seconds) $global:sleeps += $Seconds }",
        `try { & ${lit(join(process.cwd(), "installer", "install-inno.ps1"))} -Version ${lit(version)} -IsccPath ${lit(iscc)} }`,
        "finally { Write-Host \"calls=$global:calls sleeps=$($global:sleeps -join ',')\" }",
        "if ((Test-Path -LiteralPath variable:\\LASTEXITCODE)) { exit $LASTEXITCODE }"
      ].join("\n")], { encoding: "utf8", timeout: 60_000 });
      return { status: out.status, out: (out.stdout ?? "") + (out.stderr ?? ""), env: readFileSync(githubEnv) };
    };
    const exported = (path: string): string => `INNO_ISCC=${path}\n`;
    try {
      const retried = run({ failures: 2 });
      expect(retried.status, retried.out).toBe(0);
      expect(retried.out).toContain("choco install innosetup --version 6.7.1 -y --no-progress --allow-downgrade --force");
      expect(retried.out).toContain("try 2 of 3");
      expect(retried.out).toContain("calls=3 sleeps=20,60");
      expect(retried.env.toString("utf8")).toBe(exported(process.execPath));
      expect([...retried.env.subarray(0, 3)], "no byte-order mark").not.toEqual([0xef, 0xbb, 0xbf]);
      const first = run();
      expect(first.status, first.out).toBe(0);
      expect(first.out).toMatch(/calls=1 sleeps=\r?$/m);
      // 3010 and 1641: installed, a restart pending; the step must still end with exit code 0
      for (const success of [3010, 1641]) {
        const restart = run({ success });
        expect(restart.status, restart.out).toBe(0);
        expect(restart.out).toContain(`Chocolatey answered ${success}`);
        expect(restart.out).toMatch(/calls=1 sleeps=\r?$/m);
        expect(restart.env.toString("utf8")).toBe(exported(process.execPath));
      }
      const failed = run({ failures: 3 });
      expect(failed.status).not.toBe(0);
      expect(failed.out).toContain("calls=3 sleeps=20,60");
      expect(failed.out).toContain("Installing Inno Setup 6.7.1 failed 3 times (last exit code 1)");
      expect(failed.env.length).toBe(0);
      const missing = run({ iscc: join(dir, "no-such-folder", "ISCC.exe") });
      expect(missing.status).not.toBe(0);
      expect(missing.out).toContain("calls=1 ");
      expect(missing.out).toContain("is not at");
      expect(missing.env.length).toBe(0);
      const folder = run({ iscc: dir });
      expect(folder.status).not.toBe(0);
      expect(folder.out).toContain("is not at");
      // a relative -IsccPath is exported as its full path
      const relative = run({ iscc: "package.json" });
      expect(relative.status, relative.out).toBe(0);
      expect(relative.env.toString("utf8")).toBe(exported(join(process.cwd(), "package.json")));
      for (const version of ["latest", "6.7", ""]) {
        const bad = run({ version });
        expect(bad.status, `-Version '${version}'`).not.toBe(0);
        expect(bad.out, `-Version '${version}'`).toContain("calls=0 ");
        expect(bad.env.length).toBe(0);
      }
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }, 120_000); // about 13 PowerShell starts one after another: over 6 s under Windows PowerShell 5.1
});
