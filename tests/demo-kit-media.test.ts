// SPDX-License-Identifier: GPL-2.0-or-later
// The Suite Demo Kit's media builder (demo-kit/build-kit.py) is Python; its unit tests
// are demo-kit/test_build_kit.py. This runs them inside vitest so the gate and the
// mutation runner see them. They need Python with numpy and Pillow (opencv went with the
// generated loops in kit 1.1). On CI (CI=true) the workflows install both, pinned, so a
// missing or broken one FAILS the test there; on a PC without them it is skipped, with the reason.
import { describe, it, expect } from "vitest";
import { spawnSync } from "node:child_process";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

const ROOT = process.cwd();
const PYTHON = process.env.PYTHON ?? "python";
const ON_CI = process.env.CI === "true";

// Exit 3: a module is not installed (find_spec finds nothing). Any other failure: it is installed but its import
// fails (a broken wheel, a numpy built for another Python), and Python's own last line says why. PIL.Image is
// imported, not just PIL, so Pillow's compiled part is loaded too.
const PROBE = [
  "import importlib.util, sys",
  "missing = [m for m in ('numpy', 'PIL') if importlib.util.find_spec(m) is None]",
  "if missing: print(' and '.join('Pillow' if m == 'PIL' else m for m in missing)); sys.exit(3)",
  "import numpy, PIL.Image"
].join("\n");
const probe = spawnSync(PYTHON, ["-B", "-c", PROBE], { encoding: "utf8" });
const pythonReady = probe.status === 0;
let why = "";
if (!pythonReady) {
  // One line that says what is wrong (not Python's whole traceback).
  if (probe.error) why = `not installed: ${PYTHON} not found (${probe.error.message})`;
  else if (probe.status === 3) why = `not installed: ${PYTHON} has no ${probe.stdout.trim() || "numpy / Pillow"}`;
  else {
    const last = (probe.stderr ?? "").split(/\r?\n/).map((line) => line.trim()).filter(Boolean).pop();
    why = `installed but fails to import: ${last ?? `${PYTHON} exited with ${probe.status}`}`;
  }
  if (!ON_CI) console.warn(`demo-kit media tests skipped: numpy / Pillow ${why}; they need Python with numpy and Pillow (pip install numpy pillow).`);
}

describe("demo-kit build-kit.py media", () => {
  it.skipIf(!pythonReady && !ON_CI)("passes its Python unit tests", () => {
    // CI installs numpy and Pillow (the "Python for the demo-kit media tests" steps): there a skip would hide a broken step.
    if (!pythonReady) throw new Error(`demo-kit media tests cannot run on CI: numpy / Pillow ${why}`);
    const run = spawnSync(PYTHON, ["-B", join(ROOT, "demo-kit", "test_build_kit.py")], {
      cwd: ROOT,
      encoding: "utf8",
      env: { ...process.env, PYTHONDONTWRITEBYTECODE: "1", PYTHONIOENCODING: "utf-8" }
    });
    const output = `${run.stdout ?? ""}\n${run.stderr ?? ""}`;
    // No CI: a test that skips here (no ffmpeg, fonts or stock folder) is said out loud.
    for (const reason of output.match(/^skipped: .*$/gm) ?? []) {
      console.warn(`demo-kit media tests ${reason}`);
    }
    expect(run.status, output).toBe(0);
    expect(output).toMatch(/Ran \d+ tests/);
  }, 120_000);

  it("has numpy and Pillow installed, pinned, before every CI job that runs the full suite", () => {
    let jobs = 0;
    const pins = new Set<string>();
    for (const file of readdirSync(join(ROOT, ".github", "workflows")).filter((f) => f.endsWith(".yml"))) {
      const text = readFileSync(join(ROOT, ".github", "workflows", file), "utf8").replace(/\r\n/g, "\n");
      const body = text.slice(text.indexOf("\njobs:\n"));
      // each job starts at two spaces of indent under jobs:
      for (const job of body.split(/\n(?=  [A-Za-z0-9_-]+:\n)/).slice(1)) {
        const test = job.indexOf("run: npm test");
        if (test < 0) continue;
        jobs++;
        const name = `${file} ${job.slice(0, job.indexOf(":")).trim()}`;
        const pip = /run: python -m pip install [^\n]*--only-binary=:all: (numpy==\d+\.\d+\.\d+ pillow==\d+\.\d+\.\d+)\n/.exec(job);
        expect(pip, name).not.toBeNull();
        expect(job, name).toMatch(/uses: actions\/setup-python@[0-9a-f]{40} # v\d/);
        expect(pip!.index, `${name}: installed before npm test`).toBeLessThan(test);
        pins.add(pip![1]);
      }
    }
    expect(jobs).toBeGreaterThanOrEqual(3);
    expect([...pins], "one pinned numpy / Pillow pair everywhere").toHaveLength(1);
  });
});
