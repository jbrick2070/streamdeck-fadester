// SPDX-License-Identifier: GPL-2.0-or-later
// The Suite Demo Kit's media builder (demo-kit/build-kit.py) is Python; its unit tests
// are demo-kit/test_build_kit.py. This runs them inside vitest so the gate and the
// mutation runner see them. They need Python 3.10+ with numpy and Pillow (opencv went with the
// generated loops in kit 1.1). On CI (CI=true or CI=1) the workflows install both, pinned, so a
// missing or broken one FAILS the test there; on a PC without them it is skipped, with the reason.
import { describe, it, expect } from "vitest";
import { spawnSync } from "node:child_process";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

const ROOT = process.cwd();
const PYTHON = process.env.PYTHON ?? "python";
const ON_CI = /^(true|1)$/i.test(process.env.CI ?? "");

// The probe names what is not installed on a sentinel line (DEMO-KIT-PROBE OLD: or MISSING:) and exits 12; the
// classification needs both, so an exit 3 from a C runtime abort() inside a broken wheel is never taken for a
// missing module. Any other failure: it is installed but its import fails (a broken wheel, a numpy built for another
// Python), and Python's own last line says why. PIL.Image is imported, not just PIL, so Pillow's compiled part loads.
const PROBE = [
  "import sys",
  "if sys.version_info < (3, 10): print('DEMO-KIT-PROBE OLD: ' + '.'.join(map(str, sys.version_info[:3]))); sys.exit(12)",
  "import importlib.util",
  "missing = [m for m in ('numpy', 'PIL') if importlib.util.find_spec(m) is None]",
  "if missing: print('DEMO-KIT-PROBE MISSING: ' + ' and '.join('Pillow' if m == 'PIL' else m for m in missing)); sys.exit(12)",
  "import numpy, PIL.Image"
].join("\n");
const probe = spawnSync(PYTHON, ["-B", "-c", PROBE], { encoding: "utf8", timeout: 30_000 });
const pythonReady = probe.status === 0;
const sentinel = /^DEMO-KIT-PROBE (OLD|MISSING): (.+)$/m.exec(probe.stdout ?? "");
const lastLine = (text: string | null | undefined): string | undefined =>
  (text ?? "").split(/\r?\n/).map((line) => line.trim()).filter(Boolean).pop();
let why = "";
if (!pythonReady) {
  // One line that says what is wrong (not Python's whole traceback).
  const stderr = probe.stderr ?? "";
  if ((probe.error as NodeJS.ErrnoException | undefined)?.code === "ETIMEDOUT") why = `${PYTHON} did not answer within 30 s`;
  else if (probe.error) why = `not installed: ${PYTHON} not found (${probe.error.message})`;
  // Windows' App Execution Alias (WindowsApps\python.exe) runs, says Python was not found and exits 9009.
  else if (probe.status === 9009 || /Python was not found|Microsoft Store/i.test(stderr)) why = `not installed: ${PYTHON} is the Windows Store stub, not a Python`;
  else if (probe.status === 12 && sentinel?.[1] === "OLD") why = `not installed: ${PYTHON} is ${sentinel[2].trim()}, older than 3.10`;
  else if (probe.status === 12 && sentinel?.[1] === "MISSING") why = `not installed: ${PYTHON} has no ${sentinel[2].trim()}`;
  else if (probe.status === null) why = `installed but fails to import: ${PYTHON} was killed by ${probe.signal ?? "a signal"}${lastLine(stderr) ? ` (${lastLine(stderr)})` : ""}`;
  else why = `installed but fails to import: ${lastLine(stderr) ?? `${PYTHON} exited with ${probe.status}`}`;
  if (!ON_CI) console.warn(`demo-kit media tests skipped: numpy / Pillow ${why}; they need Python 3.10+ with numpy and Pillow (pip install numpy pillow).`);
}

// A small reader for GitHub workflow files: the jobs, and each job's steps with their uses:, with: and run: (a
// one-line run: or a | / > block). It reads the layout these files use (two-space nesting, steps as "- " items);
// comment lines are skipped, and anything it cannot place fails the test rather than being passed over.
interface Step { uses?: string; usesComment?: string; with: Record<string, string>; env: Record<string, string>; run?: string }
interface Job { name: string; steps: Step[] }
const indentOf = (line: string): number => line.length - line.trimStart().length;
const unquote = (value: string): string => value.trim().replace(/^(['"])(.*)\1$/, "$2");
function splitComment(value: string): [string, string] {
  // a " #" outside quotes starts a comment
  let quote = "";
  for (let i = 0; i < value.length; i++) {
    const c = value[i];
    if (quote) { if (c === quote) quote = ""; continue; }
    if (c === "'" || c === '"') quote = c;
    else if (c === "#" && (i === 0 || /\s/.test(value[i - 1]))) return [value.slice(0, i).trimEnd(), value.slice(i + 1).trim()];
  }
  return [value.trimEnd(), ""];
}
function readWorkflow(text: string, file: string): Job[] {
  const lines = text.replace(/\r\n/g, "\n").split("\n");
  const isContent = (line: string): boolean => line.trim() !== "" && !line.trimStart().startsWith("#");
  const top = lines.findIndex((line) => /^jobs:\s*(#.*)?$/.test(line));
  if (top < 0) throw new Error(`${file}: no top-level jobs:`);
  let end = lines.findIndex((line, i) => i > top && isContent(line) && indentOf(line) === 0);
  if (end < 0) end = lines.length;
  const jobIndent = indentOf(lines.slice(top + 1, end).find(isContent) ?? "");
  const jobs: Job[] = [];
  let i = top + 1;
  while (i < end) {
    const line = lines[i];
    if (!isContent(line)) { i++; continue; }
    if (indentOf(line) !== jobIndent) throw new Error(`${file}:${i + 1}: cannot place "${line.trim()}"`);
    const job: Job = { name: line.trim().replace(/:.*$/, ""), steps: [] };
    jobs.push(job);
    let j = i + 1;
    while (j < end && (!isContent(lines[j]) || indentOf(lines[j]) > jobIndent)) j++;
    const body = lines.slice(i + 1, j);
    const stepsAt = body.findIndex((l) => isContent(l) && /^steps:\s*(#.*)?$/.test(l.trim()));
    if (stepsAt >= 0) {
      const stepsIndent = indentOf(body[stepsAt]);
      let k = stepsAt + 1;
      let step: Step | undefined;
      let itemIndent = -1;
      while (k < body.length) {
        const l = body[k];
        if (!isContent(l)) { k++; continue; }
        if (indentOf(l) <= stepsIndent) break;
        let keyIndent: number;
        let rest: string;
        if (l.trimStart().startsWith("- ")) {
          if (itemIndent < 0) itemIndent = indentOf(l);
          if (indentOf(l) !== itemIndent) throw new Error(`${file}:${i + 2 + k}: cannot place "${l.trim()}"`);
          step = { with: {}, env: {} };
          job.steps.push(step);
          keyIndent = itemIndent + 2;
          rest = l.trimStart().slice(2);
        } else {
          keyIndent = indentOf(l);
          rest = l.trim();
        }
        if (!step || keyIndent !== itemIndent + 2) throw new Error(`${file}:${i + 2 + k}: cannot place "${l.trim()}"`);
        const m = /^([A-Za-z0-9_-]+):(.*)$/.exec(rest);
        if (!m) throw new Error(`${file}:${i + 2 + k}: cannot read "${l.trim()}"`);
        const [, key, raw] = m;
        const [value, comment] = splitComment(raw.trim());
        k++;
        // a block (| or >, or nested keys such as with:): every following line indented deeper than the key
        const block: string[] = [];
        while (k < body.length && (body[k].trim() === "" || indentOf(body[k]) > keyIndent)) block.push(body[k++]);
        if (key === "run") {
          step.run = /^[|>][+-]?$/.test(value) ? block.join("\n") : unquote(value);
        } else if (key === "uses") {
          step.uses = unquote(value);
          step.usesComment = comment;
        } else if (key === "with" || key === "env") {
          for (const w of block.filter(isContent)) {
            const wm = /^([A-Za-z0-9_-]+):(.*)$/.exec(w.trim());
            if (wm) step[key][wm[1]] = unquote(splitComment(wm[2].trim())[0]);
          }
        }
      }
    }
    i = j;
  }
  return jobs;
}
// `npm test` or `npm run test` as a command in a run: script: each line's comment (a " #" outside quotes, or a
// whole comment line) is cut first, as the shell would; the command may sit in a subshell, braces, backticks or a
// quoted bash -c "...".
// A run: script's commands, each line's comment cut as the shell would.
const commands = (run: string | undefined): string => (run ?? "").split("\n").map((line) => splitComment(line.trim())[0]).join("\n");
// What is wrong with a job's ffmpeg set-up for the encode tests (review rounds 1 and 2): a step installs ffmpeg on both
// systems, the full suite runs after it with FADESTER_REQUIRE_FFMPEG=1 on that very step, and no ffmpeg or ffprobe
// output is piped into head (a SIGPIPE under pipefail fails the step). Comments do not count.
function ffmpegProblems(job: Job): string[] {
  const problems: string[] = [];
  const install = job.steps.findIndex((s) => /choco install ffmpeg --version\b/.test(commands(s.run)) && /brew install ffmpeg\b/.test(commands(s.run)));
  const test = job.steps.findIndex((s) => runsFullSuite(s.run));
  if (install < 0) problems.push("no step installs ffmpeg (choco, pinned, and brew)");
  // A package server's short outage (a 504 from community.chocolatey.org) must not fail the run: both installs go
  // through a wrapper that retries (a loop with a sleep, running "$@") and still fails after its last try (return 1).
  else {
    const script = commands(job.steps[install]!.run);
    const wrapper = /^([A-Za-z_][\w-]*)\s*\(\)\s*\{\n([\s\S]*?)^\}$/m.exec(script);
    const body = wrapper?.[2] ?? "";
    const retries = /\b(?:for|until|while)\b[\s\S]*\bsleep\b/.test(body) && body.includes('"$@"') && /\breturn 1\b/.test(body);
    if (!wrapper || !retries) problems.push("the ffmpeg install is not retried");
    else {
      for (const command of ["choco install ffmpeg --version", "brew install ffmpeg"]) {
        const call = new RegExp(`(^|[\\s;&|])${wrapper[1]} ${command}\\b`, "m").exec(script);
        if (!call) problems.push(`${command} does not go through ${wrapper[1]}`);
        // bash defines a function when it reaches it: a call above the definition is "command not found", no retry.
        else if (call.index < wrapper.index) problems.push(`${command} calls ${wrapper[1]} before it is defined`);
      }
    }
  }
  if (test < 0) problems.push("no step runs npm test");
  else {
    if (install >= 0 && test < install) problems.push("npm test runs before ffmpeg is installed");
    if (job.steps[test]!.env.FADESTER_REQUIRE_FFMPEG !== "1") problems.push("the npm test step does not set FADESTER_REQUIRE_FFMPEG: '1'");
  }
  if (job.steps.some((s) => /ff(?:mpeg|probe)\b[^\n]*\|\s*head\b/.test(commands(s.run)))) problems.push("ffmpeg or ffprobe output is piped into head");
  return problems;
}
const runsFullSuite = (run: string | undefined): boolean =>
  (run ?? "").split("\n").some((line) =>
    /(^|[\s;&|({`'"])npm (run )?test(\s|$|[;&|)}`'"])/.test(splitComment(line.trim())[0]));

describe("demo-kit build-kit.py media", () => {
  it.skipIf(!pythonReady && !ON_CI)("passes its Python unit tests", () => {
    // CI installs numpy and Pillow (the "Python for the demo-kit media tests" steps): there a skip would hide a broken step.
    if (!pythonReady) throw new Error(`demo-kit media tests cannot run on CI: numpy / Pillow ${why}`);
    const run = spawnSync(PYTHON, ["-B", join(ROOT, "demo-kit", "test_build_kit.py")], {
      cwd: ROOT,
      encoding: "utf8",
      timeout: 110_000,
      env: { ...process.env, PYTHONDONTWRITEBYTECODE: "1", PYTHONIOENCODING: "utf-8" }
    });
    const output = `${run.stdout ?? ""}\n${run.stderr ?? ""}`;
    expect(run.error, `test_build_kit.py did not finish: ${run.error?.message}\n${output}`).toBeUndefined();
    // A test that skips (no ffmpeg or its encoders, no fonts, no stock folder) is said out loud, here and on CI. The
    // combined suite's jobs (streamdeck-cross-platform.yml) install ffmpeg with libx264 and libopus, so the encode tests
    // run there; the release jobs may still skip them, and say so.
    for (const reason of output.match(/^skipped: .*$/gm) ?? []) {
      console.warn(`demo-kit media tests ${reason}`);
    }
    // A job that installed ffmpeg sets FADESTER_REQUIRE_FFMPEG=1 (streamdeck-cross-platform.yml): there an encode test that
    // skips is a broken install step, not a missing tool, and fails (review round 1, finding 7).
    if (process.env.FADESTER_REQUIRE_FFMPEG === "1") {
      expect(output.match(/^skipped: .*ffmpeg.*$/gm) ?? [], "ffmpeg was installed for this job, so the encode tests must run").toEqual([]);
    }
    expect(run.status, `${run.signal ? `killed by ${run.signal}\n` : ""}${output}`).toBe(0);
    expect(output).toMatch(/Ran \d+ tests/);
  }, 120_000);

  it("has numpy and Pillow installed, pinned, before every CI job that runs the full suite", () => {
    const dir = join(ROOT, ".github", "workflows");
    const found: { name: string; sha: string; version: string; pins: string }[] = [];
    for (const file of readdirSync(dir).filter((f) => /\.ya?ml$/.test(f))) {
      const text = readFileSync(join(dir, file), "utf8");
      const jobs = readWorkflow(text, file);
      expect(jobs.length, `${file}: jobs read`).toBeGreaterThan(0);
      // every npm test line in the file is inside a step the reader found, so none is passed over
      const lines = text.replace(/\r\n/g, "\n").split("\n").filter((l) => !l.trimStart().startsWith("#"));
      // a run: line is read as the reader reads it (comment cut, quotes taken off); block lines as they are
      const asRun = (l: string): string => /^\s*-?\s*run:/.test(l) ? unquote(splitComment(l.replace(/^\s*-?\s*run:\s*/, ""))[0]) : l;
      const inFile = lines.filter((l) => runsFullSuite(asRun(l))).length;
      const inSteps = jobs.flatMap((j) => j.steps).reduce((n, s) => n + (s.run ?? "").split("\n").filter((l) => runsFullSuite(l)).length, 0);
      expect(inSteps, `${file}: every npm test is in a run: step`).toBe(inFile);
      for (const job of jobs) {
        const test = job.steps.findIndex((s) => runsFullSuite(s.run));
        if (test < 0) continue;
        const name = `${file} ${job.name}`;
        const setup = job.steps.findIndex((s) => /^actions\/setup-python@/.test(s.uses ?? ""));
        const pip = job.steps.findIndex((s) => /python -m pip install/.test(s.run ?? ""));
        expect(setup, `${name}: actions/setup-python`).toBeGreaterThanOrEqual(0);
        expect(pip, `${name}: pip install`).toBeGreaterThan(setup);
        expect(test, `${name}: npm test after pip install`).toBeGreaterThan(pip);
        const uses = job.steps[setup];
        const sha = /^actions\/setup-python@([0-9a-f]{40})$/.exec(uses.uses ?? "")?.[1];
        expect(sha, `${name}: setup-python pinned to a commit`).toBeDefined();
        expect(uses.usesComment, `${name}: setup-python's version named`).toMatch(/^v\d+\.\d+\.\d+$/);
        const pins = /^python -m pip install (?:--[a-z-]+(?:=\S+)? )*(numpy==\d+\.\d+\.\d+ pillow==\d+\.\d+\.\d+)$/.exec((job.steps[pip].run ?? "").trim())?.[1];
        expect(pins, `${name}: numpy and Pillow pinned`).toBeDefined();
        expect(job.steps[pip].run, `${name}: wheels only`).toContain("--only-binary=:all:");
        found.push({ name, sha: `${sha} ${uses.usesComment}`, version: uses.with["python-version"], pins: pins! });
      }
    }
    expect(found.map((f) => f.name).sort()).toEqual([
      "release.yml streamdeck", "release.yml streamdeck-native", "streamdeck-cross-platform.yml suite"
    ]);
    for (const f of found) expect(f.version, `${f.name}: python-version`).toBe("3.12");
    expect(new Set(found.map((f) => f.sha)).size, "one setup-python commit everywhere").toBe(1);
    expect(new Set(found.map((f) => f.pins)).size, "one pinned numpy / Pillow pair everywhere").toBe(1);
  });

  it("has ffmpeg installed in the combined suite's jobs, and their npm test requiring the encode tests", () => {
    const file = "streamdeck-cross-platform.yml";
    const jobs = readWorkflow(readFileSync(join(ROOT, ".github", "workflows", file), "utf8"), file);
    const suite = jobs.filter((job) => job.steps.some((s) => runsFullSuite(s.run)));
    expect(suite.length).toBeGreaterThan(0);
    for (const job of suite) expect(ffmpegProblems(job), `${file} ${job.name}`).toEqual([]);
    // the check sees each way it can go wrong, and leaves comments alone
    const job = (steps: string[]): Job => readWorkflow(["jobs:", "  a:", "    steps:", ...steps, ""].join("\n"), "t.yml")[0]!;
    const wrapper = (last = "            return 1") => ["          try_install() {", "            for wait in 0 20 60; do sleep \"$wait\"; if \"$@\"; then return 0; fi; done", last, "          }"];
    const direct = ["          choco install ffmpeg --version 7.1.1 -y", "          brew install ffmpeg"];
    const wrapped = ["          if [ \"$RUNNER_OS\" = Windows ]; then try_install choco install ffmpeg --version 7.1.1 -y; else try_install brew install ffmpeg; fi"];
    const install = ["      - run: |", ...wrapper(), ...wrapped];
    const test = ["      - env:", "          FADESTER_REQUIRE_FFMPEG: '1'", "        run: npm test"];
    expect(ffmpegProblems(job([...install, ...test]))).toEqual([]);
    expect(ffmpegProblems(job([...test, ...install]))).toEqual(["npm test runs before ffmpeg is installed"]);
    expect(ffmpegProblems(job([...install, "      - run: npm test"]))).toEqual(["the npm test step does not set FADESTER_REQUIRE_FFMPEG: '1'"]);
    expect(ffmpegProblems(job([...install, "      - env:", "          FADESTER_REQUIRE_FFMPEG: '1'", "        run: echo ready", "      - run: npm test"])))
      .toEqual(["the npm test step does not set FADESTER_REQUIRE_FFMPEG: '1'"]);
    expect(ffmpegProblems(job([...install, "          ffprobe -version | head -n 1", ...test]))).toEqual(["ffmpeg or ffprobe output is piped into head"]);
    expect(ffmpegProblems(job(["      - run: |", "          # choco install ffmpeg --version 7.1.1 brew install ffmpeg", ...test]))).toContain("no step installs ffmpeg (choco, pinned, and brew)");
    expect(ffmpegProblems(job([...install, "          echo ok # ffmpeg -version | head", ...test]))).toEqual([]);
    // no wrapper, a wrapper only in a comment, a wrapper that never fails, and one defined but not used
    expect(ffmpegProblems(job(["      - run: |", ...direct, ...test]))).toEqual(["the ffmpeg install is not retried"]);
    expect(ffmpegProblems(job(["      - run: |", ...wrapper().map((line) => line.replace(/^(\s*)/, "$1# ")), ...direct, ...test]))).toEqual(["the ffmpeg install is not retried"]);
    expect(ffmpegProblems(job(["      - run: |", ...wrapper("            return 0"), ...wrapped, ...test]))).toEqual(["the ffmpeg install is not retried"]);
    expect(ffmpegProblems(job(["      - run: |", ...wrapper(), ...direct, ...test])))
      .toEqual(["choco install ffmpeg --version does not go through try_install", "brew install ffmpeg does not go through try_install"]);
    expect(ffmpegProblems(job(["      - run: |", ...wrapper(), "          try_install choco install ffmpeg --version 7.1.1 -y", "          brew install ffmpeg", ...test])))
      .toEqual(["brew install ffmpeg does not go through try_install"]);
    expect(ffmpegProblems(job(["      - run: |", ...wrapped, ...wrapper(), ...test])))
      .toEqual(["choco install ffmpeg --version calls try_install before it is defined", "brew install ffmpeg calls try_install before it is defined"]);
  });

  it("reads multi-line run: blocks and comments in a workflow as GitHub does", () => {
    const yml = [
      "on: push", "jobs:", "  a:", "    runs-on: x", "    steps:",
      "      # - uses: actions/setup-python@0000000000000000000000000000000000000000 # v1.0.0",
      "      - uses: actions/setup-python@1111111111111111111111111111111111111111 # v7.1.0",
      "        with:", "          python-version: '3.12' # pinned",
      "      - name: build", "        run: |", "          set -e", "          # npm test", "          npm ci && npm test", ""
    ].join("\n");
    const [job] = readWorkflow(yml, "t.yml");
    expect(job.steps).toHaveLength(2);
    expect(job.steps[0].uses).toBe("actions/setup-python@1111111111111111111111111111111111111111");
    expect(job.steps[0].with["python-version"]).toBe("3.12");
    expect(runsFullSuite(job.steps[1].run)).toBe(true);
    expect(runsFullSuite("# npm test\nnpm ci")).toBe(false);
    expect(runsFullSuite("npm run test")).toBe(true);
    expect(runsFullSuite("(cd sub && npm test)")).toBe(true);
    expect(runsFullSuite("npm test && echo ok")).toBe(true);
    expect(runsFullSuite("npm testing")).toBe(false);
    expect(runsFullSuite("bash -c \"npm test\"")).toBe(true);
    expect(runsFullSuite("bash -c 'npm run test'")).toBe(true);
    expect(runsFullSuite("out=`npm test`")).toBe(true);
    expect(runsFullSuite("{ npm test; }")).toBe(true);
    // a comment tail inside a run: | block is not a command, but a "#" inside quotes does not start one
    expect(runsFullSuite("set -e\nnpm ci # npm test")).toBe(false);
    expect(runsFullSuite("echo \"# not a comment\" && npm test")).toBe(true);
    const block = readWorkflow("jobs:\n  a:\n    steps:\n      - run: |\n          npm ci # npm test\n          echo done\n", "t.yml");
    expect(runsFullSuite(block[0].steps[0].run)).toBe(false);
    const quoted = readWorkflow("jobs:\n  a:\n    steps:\n      - run: \"npm test\" # quoted\n      - run: echo ok # npm test\n", "t.yml");
    expect(quoted[0].steps.map((st) => runsFullSuite(st.run))).toEqual([true, false]);
    expect(() => readWorkflow("jobs:\n  a:\n    steps:\n      - run: x\n     bad: y\n", "t.yml")).toThrow(/cannot place/);
  });
});
