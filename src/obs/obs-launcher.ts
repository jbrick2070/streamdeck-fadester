// SPDX-License-Identifier: GPL-2.0-or-later
/**
 * Finds OBS Studio on this computer and starts it (press-to-open-obs design v2, section 7). Every step is an
 * asynchronous child process or file check: nothing here waits on the plugin's event loop.
 *
 * Windows: the install folder from `HKLM\SOFTWARE\OBS Studio` (64-bit view, then the 32-bit view where the NSIS and
 * winget installers write it), then `%ProgramFiles%\obs-studio`; the first folder whose `bin\64bit\obs64.exe` exists
 * wins, so a stale registry entry is skipped. OBS is started from `bin\64bit` (it needs that working folder).
 * A portable OBS, the Steam copy or a copy in another folder is not looked for: no disk scan, no guessing.
 *
 * macOS: `open -b com.obsproject.obs-studio`, then OBS.app by path: `/Applications`, `~/Applications`, and every copy
 * Spotlight (`mdfind`) knows by the bundle id (not on a mounted disk image, not in the Trash), looked for only after
 * `open -b` said it does not know the bundle, so a normal start runs nothing but `open -b`. Never `open -a "OBS"`, which can match another app of that name. An
 * `open` that timed out may still be opening OBS: it counts as started (the coordinator's fresh check after its wait
 * decides), and nothing is opened a second time.
 *
 * Other systems (Linux): not supported in 1.6.0; the coordinator never asks.
 */
import { spawn as nodeSpawn, type SpawnOptions } from "node:child_process";
import type { EventEmitter } from "node:events";
import { stat } from "node:fs/promises";
import { homedir } from "node:os";
import { posix, win32 } from "node:path";
import { runProgram, type RunProgram } from "./obs-process.js";

/** Where OBS is: a Windows executable, or the macOS ways to open it. */
export type ObsTarget =
  | { kind: "windows"; exe: string; cwd: string }
  | {
      kind: "mac";
      /** Opened through Launch Services first; OBS.app is looked for by path only when that says it does not know it. */
      bundleId: string;
    };

export type ObsStartResult =
  /** `possibly`: `open` ran out of time and may still be opening OBS (the coordinator's fresh check decides). */
  | { kind: "started"; possibly?: boolean }
  | { kind: "not_found" }
  | { kind: "failed"; detail: string };

export interface ObsLauncher {
  /** Where OBS is installed, or null when it is not found the supported ways. */
  locate(): Promise<ObsTarget | null>;
  /** Starts it, detached; resolves once the start is known to have worked or failed (not once OBS is ready). */
  start(target: ObsTarget): Promise<ObsStartResult>;
}

export const MAC_OBS_BUNDLE_ID = "com.obsproject.obs-studio";
const REGISTRY_KEY = "HKLM\\SOFTWARE\\OBS Studio";
const RUN_TIMEOUT_MS = 10000;

/** What the launcher needs from the system: real in the plugin, fakes in the tests (no test ever starts OBS). */
export interface LauncherDeps {
  platform: NodeJS.Platform;
  env: Readonly<Record<string, string | undefined>>;
  homedir: string;
  run: RunProgram;
  isFile(path: string): Promise<boolean>;
  isDirectory(path: string): Promise<boolean>;
  spawn(file: string, args: readonly string[], options: SpawnOptions): EventEmitter & { unref(): void };
}

async function statIs(path: string, kind: "file" | "directory"): Promise<boolean> {
  try {
    const info = await stat(path);
    return kind === "file" ? info.isFile() : info.isDirectory();
  } catch {
    return false;
  }
}

export function defaultLauncherDeps(): LauncherDeps {
  return {
    platform: process.platform,
    env: process.env,
    homedir: homedir(),
    run: runProgram,
    isFile: (path) => statIs(path, "file"),
    isDirectory: (path) => statIs(path, "directory"),
    spawn: (file, args, options) => nodeSpawn(file, [...args], options)
  };
}

/** `%NAME%` replaced from the environment (a `REG_EXPAND_SZ` value); an unknown name stays as written. */
export function expandWindowsEnv(value: string, env: Readonly<Record<string, string | undefined>>): string {
  return value.replace(/%([^%]+)%/g, (whole, name: string) => {
    const key = Object.keys(env).find((candidate) => candidate.toLowerCase() === name.toLowerCase());
    const found = key === undefined ? undefined : env[key];
    return found === undefined ? whole : found;
  });
}

/**
 * The default value of a key as `reg.exe query <key> /ve` prints it. The value's own label is translated by Windows
 * ("(Default)", "(Standard)"…), so the line is found by its type, `REG_SZ` or `REG_EXPAND_SZ`. Anything but an absolute
 * Windows path (an unset value, a relative path, an unexpanded %NAME%) gives null.
 */
export function parseRegDefaultValue(output: string, env: Readonly<Record<string, string | undefined>> = {}): string | null {
  for (const line of output.split(/\r?\n/)) {
    const match = /\s(REG_SZ|REG_EXPAND_SZ)\s+(.+?)\s*$/.exec(line);
    if (!match) continue;
    const value = (match[1] === "REG_EXPAND_SZ" ? expandWindowsEnv(match[2], env) : match[2]).trim();
    // Only a full path (C:\… or \\server\share\…): an unset value prints as "(value not set)", in Windows' language.
    // A %NAME% left anywhere (not set in this environment) is no path either.
    return /^(?:[A-Za-z]:\\|\\\\[^\\]+\\[^\\]+)/.test(value) && !/%[^%]+%/.test(value) ? value : null;
  }
  return null;
}

async function readRegistryDefault(deps: LauncherDeps, view: "64" | "32"): Promise<string | null> {
  const systemRoot = deps.env.SystemRoot || deps.env.SYSTEMROOT || "C:\\Windows";
  try {
    const output = await deps.run(win32.join(systemRoot, "System32", "reg.exe"), ["query", REGISTRY_KEY, "/ve", `/reg:${view}`], RUN_TIMEOUT_MS);
    return parseRegDefaultValue(output, deps.env);
  } catch {
    // No such key in this view (reg.exe exits 1), or reg.exe could not run.
    return null;
  }
}

/** The install folders to try on Windows, in order, without repeats. */
export async function windowsInstallCandidates(deps: LauncherDeps): Promise<string[]> {
  const folders: string[] = [];
  const add = (folder: string | null | undefined): void => {
    if (!folder) return;
    // Trailing separators go, but a drive root keeps its own ("C:\", never the drive-relative "C:").
    let clean = folder.trim().replace(/[\\/]+$/, "");
    if (/^[A-Za-z]:$/.test(clean)) clean += "\\";
    if (clean && !folders.some((known) => known.toLowerCase() === clean.toLowerCase())) folders.push(clean);
  };
  add(await readRegistryDefault(deps, "64"));
  add(await readRegistryDefault(deps, "32"));
  for (const programFiles of [deps.env.ProgramFiles, deps.env.ProgramW6432]) {
    if (programFiles) add(win32.join(programFiles, "obs-studio"));
  }
  return folders;
}

async function locateWindows(deps: LauncherDeps): Promise<ObsTarget | null> {
  for (const folder of await windowsInstallCandidates(deps)) {
    const exe = win32.join(folder, "bin", "64bit", "obs64.exe");
    if (await deps.isFile(exe)) return { kind: "windows", exe, cwd: win32.dirname(exe) };
  }
  return null;
}

/** A copy that is not a real install: on a mounted disk image or another volume's installer, or in a Trash. */
function isTransientCopy(path: string): boolean {
  return path.startsWith("/Volumes/") || /\/\.Trash(es)?\//.test(path);
}

/** The bundle's copies Spotlight knows (real installs only), or null when `mdfind` could not answer. */
async function spotlightCopies(deps: LauncherDeps): Promise<string[] | null> {
  try {
    const output = await deps.run("/usr/bin/mdfind", [`kMDItemCFBundleIdentifier == '${MAC_OBS_BUNDLE_ID}'`], RUN_TIMEOUT_MS);
    return output.split(/\r?\n/).map((line) => line.trim()).filter((line) => line.endsWith(".app") && !isTransientCopy(line));
  } catch {
    return null;
  }
}

/** OBS.app by path: /Applications, ~/Applications, then Spotlight's copies; and whether Spotlight answered. */
async function macAppPaths(deps: LauncherDeps): Promise<{ appPaths: string[]; searched: boolean }> {
  const appPaths: string[] = [];
  for (const path of ["/Applications/OBS.app", posix.join(deps.homedir, "Applications", "OBS.app")]) {
    if (await deps.isDirectory(path)) appPaths.push(path);
  }
  const found = await spotlightCopies(deps);
  for (const path of found ?? []) {
    if (!appPaths.includes(path) && await deps.isDirectory(path)) appPaths.push(path);
  }
  return { appPaths, searched: found !== null };
}

async function locateMac(): Promise<ObsTarget> {
  // Whether Launch Services knows the bundle is only learnt by asking it to open OBS (start()).
  return { kind: "mac", bundleId: MAC_OBS_BUNDLE_ID };
}

/**
 * `open -b`'s own words for an unknown bundle. Current macOS (checked on macOS 27, exit 1): "LSCopyApplicationURLsFor
 * BundleIdentifier() failed while trying to determine the application with bundle identifier …". Older macOS:
 * "Unable to find application named…" / "…with identifier…". Any other text says nothing about OBS being installed.
 */
export function saysUnknownApplication(error: unknown): boolean {
  const e = error as { message?: unknown; stderr?: unknown } | null;
  const text = `${String(e?.message ?? "")} ${String(e?.stderr ?? "")}`;
  return /LSCopyApplicationURLsForBundleIdentifier\(\) failed/.test(text) || /unable to find application/i.test(text);
}

/** Starts a Windows program detached, in its own folder, with its window shown as usual. */
function spawnDetached(deps: LauncherDeps, exe: string, cwd: string): Promise<ObsStartResult> {
  return new Promise((resolve) => {
    let child: EventEmitter & { unref(): void };
    try {
      // windowsHide stays false: for a program with a window it would start that window hidden (SW_HIDE).
      child = deps.spawn(exe, [], { cwd, detached: true, stdio: "ignore", windowsHide: false });
    } catch (error) {
      resolve({ kind: "failed", detail: describeError(error) });
      return;
    }
    let settled = false;
    child.once("spawn", () => {
      if (settled) return;
      settled = true;
      child.unref();
      resolve({ kind: "started" });
    });
    child.once("error", (error: unknown) => {
      if (settled) return;
      settled = true;
      resolve({ kind: "failed", detail: describeError(error) });
    });
  });
}

function describeError(error: unknown): string {
  const code = (error as { code?: unknown } | null)?.code;
  if (typeof code === "string" || typeof code === "number") return String(code);
  return error instanceof Error ? error.message : String(error);
}

/**
 * `open` ran and answered with a non-zero exit (Launch Services does not know the bundle), as opposed to `open`
 * itself failing: not started, timed out (killed), or a system error code such as ENOENT or EACCES.
 */
export function isPlainExitFailure(error: unknown): boolean {
  const e = error as { code?: unknown; killed?: unknown; signal?: unknown } | null;
  return typeof e?.code === "number" && e.killed !== true && !e.signal;
}

/** `open` was stopped by its time limit (killed, or ended by a signal). */
function timedOut(error: unknown): boolean {
  const e = error as { killed?: unknown; signal?: unknown } | null;
  return e?.killed === true || Boolean(e?.signal);
}

async function startMac(deps: LauncherDeps, target: Extract<ObsTarget, { kind: "mac" }>): Promise<ObsStartResult> {
  let bundleError: unknown;
  try {
    await deps.run("/usr/bin/open", ["-b", target.bundleId], RUN_TIMEOUT_MS);
    return { kind: "started" };
  } catch (error) {
    bundleError = error;
  }
  if (!isPlainExitFailure(bundleError)) {
    // `open` timed out: it may still be opening OBS, so nothing is opened a second time; the coordinator's fresh
    // check after "Starting OBS…" decides. `open` that could not run at all: couldn't open.
    if (timedOut(bundleError)) return { kind: "started", possibly: true };
    return { kind: "failed", detail: describeError(bundleError) };
  }
  // Launch Services answered that it does not know the bundle: try OBS.app by its path, when there is one.
  const { appPaths, searched } = await macAppPaths(deps);
  if (appPaths.length === 0) {
    // Not found only when `open` said it does not know the application and Spotlight answered with nothing. An empty
    // answer from a Spotlight that is off or still indexing, or another exit of `open`, says nothing: couldn't open.
    if (searched && saysUnknownApplication(bundleError)) return { kind: "not_found" };
    return { kind: "failed", detail: searched ? describeError(bundleError) : "OBS.app could not be looked for" };
  }
  let detail = "";
  for (const path of appPaths) {
    try {
      await deps.run("/usr/bin/open", [path], RUN_TIMEOUT_MS);
      return { kind: "started" };
    } catch (error) {
      // Timed out: it may still be opening OBS; never a second copy.
      if (timedOut(error)) return { kind: "started", possibly: true };
      detail = describeError(error);
    }
  }
  return { kind: "failed", detail };
}

export function createObsLauncher(deps: LauncherDeps = defaultLauncherDeps()): ObsLauncher {
  return {
    async locate() {
      if (deps.platform === "win32") return locateWindows(deps);
      if (deps.platform === "darwin") return locateMac();
      return null;
    },
    async start(target) {
      if (target.kind === "windows") {
        if (!(await deps.isFile(target.exe))) return { kind: "not_found" };
        return spawnDetached(deps, target.exe, target.cwd);
      }
      return startMac(deps, target);
    }
  };
}
