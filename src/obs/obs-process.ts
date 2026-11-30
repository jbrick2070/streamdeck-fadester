// SPDX-License-Identifier: GPL-2.0-or-later
/**
 * Is OBS running on this computer? (press-to-open-obs design v2, section 2.) The answer is `present`, `absent` or
 * `unknown`, and any doubt is `unknown`: a failed or timed-out listing, or one with no rows at all. Process names are
 * compared exactly, never as substrings, so this plugin's own folder (`fadester-for-obs`) and OBS's helpers
 * (`obs-browser-page`, `OBS Helper`) never count as OBS. The listing is an asynchronous child process with a time
 * limit: the plugin's event loop never waits on it.
 */
import { execFile } from "node:child_process";
import { win32 } from "node:path";

export type ObsProcessState = "present" | "absent" | "unknown";

/** Runs a program and resolves with its standard output; rejects on a failure, a non-zero exit or the time limit. */
export type RunProgram = (file: string, args: readonly string[], timeoutMs: number) => Promise<string>;

/** OBS Studio's process on Windows (OBS 28 and later ship 64-bit only). */
export const WINDOWS_OBS_IMAGE = "obs64.exe";
/** OBS Studio's executable on macOS (`OBS.app/Contents/MacOS/OBS`). */
export const MAC_OBS_EXECUTABLE = "OBS";
/** How long one listing may take before the answer is `unknown`. */
export const PROBE_TIMEOUT_MS = 5000;

export const runProgram: RunProgram = (file, args, timeoutMs) => new Promise((resolve, reject) => {
  execFile(file, [...args], { timeout: timeoutMs, windowsHide: true, maxBuffer: 8 * 1024 * 1024, encoding: "utf8" }, (error, stdout) => {
    if (error) reject(error);
    else resolve(String(stdout));
  });
});

/** The first field of one CSV row as `tasklist /FO CSV` writes it (`"obs64.exe","1234",...`). */
function firstCsvField(row: string): string | null {
  const match = /^\s*"([^"]*)"/.exec(row);
  return match ? match[1] : null;
}

/** `tasklist /FO CSV /NH` output: `present` when a row's image name is exactly obs64.exe (any case). */
export function parseTasklistCsv(output: string): ObsProcessState {
  let rows = 0;
  for (const row of output.split(/\r?\n/)) {
    const name = firstCsvField(row);
    if (name === null) continue;
    rows++;
    if (name.toLowerCase() === WINDOWS_OBS_IMAGE) return "present";
  }
  // A listing always holds at least the System process: none at all means it did not work.
  return rows > 0 ? "absent" : "unknown";
}

/** `ps -axo comm=` output on macOS (each line an executable path): `present` when one's base name is exactly OBS. */
export function parsePsComm(output: string): ObsProcessState {
  let rows = 0;
  for (const raw of output.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;
    rows++;
    const base = line.slice(line.lastIndexOf("/") + 1);
    if (base === MAC_OBS_EXECUTABLE) return "present";
  }
  return rows > 0 ? "absent" : "unknown";
}

export interface ProbeOptions {
  platform?: NodeJS.Platform;
  env?: Readonly<Record<string, string | undefined>>;
  run?: RunProgram;
  timeoutMs?: number;
}

/** Lists the processes once, uncached. Other systems than Windows and macOS: `unknown` (the feature is off there). */
export async function probeObsProcess(options: ProbeOptions = {}): Promise<ObsProcessState> {
  const platform = options.platform ?? process.platform;
  const env = options.env ?? process.env;
  const run = options.run ?? runProgram;
  const timeoutMs = options.timeoutMs ?? PROBE_TIMEOUT_MS;
  try {
    if (platform === "win32") {
      const systemRoot = env.SystemRoot || env.SYSTEMROOT || "C:\\Windows";
      return parseTasklistCsv(await run(win32.join(systemRoot, "System32", "tasklist.exe"), ["/FO", "CSV", "/NH"], timeoutMs));
    }
    if (platform === "darwin") {
      return parsePsComm(await run("/bin/ps", ["-axo", "comm="], timeoutMs));
    }
  } catch {
    return "unknown";
  }
  return "unknown";
}
