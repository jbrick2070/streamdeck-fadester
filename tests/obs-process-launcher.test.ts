// SPDX-License-Identifier: GPL-2.0-or-later
/**
 * Is OBS running, and where is it (press-to-open-obs design v2, sections 2 and 7). Process names are matched exactly;
 * a failed listing is unknown. OBS is found through the registry (both views) and Program Files on Windows, its
 * bundle id or OBS.app on macOS, and never on Linux. Every program run, file check and start is a fake.
 */
import { EventEmitter } from "node:events";
import { describe, expect, it, vi } from "vitest";
import { parsePsComm, parseTasklistCsv, probeObsProcess, type RunProgram } from "../src/obs/obs-process.js";
import {
  createObsLauncher, expandWindowsEnv, parseRegDefaultValue, windowsInstallCandidates, type LauncherDeps
} from "../src/obs/obs-launcher.js";

const TASKLIST_HEAD = '"System Idle Process","0","Services","0","8 K"\r\n"System","4","Services","0","144 K"\r\n';

describe("is OBS running (exact names, fail closed)", () => {
  it("Windows: obs64.exe exactly, in any case", () => {
    expect(parseTasklistCsv(`${TASKLIST_HEAD}"obs64.exe","9120","Console","1","412,004 K"\r\n`)).toBe("present");
    expect(parseTasklistCsv(`${TASKLIST_HEAD}"OBS64.EXE","9120","Console","1","412,004 K"\r\n`)).toBe("present");
    for (const lookalike of ["obs64.exe.bak", "myobs64.exe", "obs-browser-page.exe", "obs-ffmpeg-mux.exe", "fadester-for-obs.exe", "obs.exe"]) {
      expect(parseTasklistCsv(`${TASKLIST_HEAD}"${lookalike}","1","Console","1","1 K"\r\n`), lookalike).toBe("absent");
    }
  });

  it("Windows: a listing with no rows did not work: unknown", () => {
    expect(parseTasklistCsv("")).toBe("unknown");
    expect(parseTasklistCsv("ERROR: something went wrong\r\n")).toBe("unknown");
  });

  it("macOS: an executable named exactly OBS", () => {
    const base = "/sbin/launchd\n/usr/libexec/logd\n";
    expect(parsePsComm(`${base}/Applications/OBS.app/Contents/MacOS/OBS\n`)).toBe("present");
    for (const lookalike of [
      "/Applications/OBS.app/Contents/Frameworks/OBS Helper.app/Contents/MacOS/OBS Helper",
      "/Applications/OBS.app/Contents/MacOS/obs-browser-page",
      "/Users/me/Library/Application Support/com.elgato.StreamDeck/Plugins/io.github.jbrick2070.fadester-for-obs.sdPlugin/bin/node",
      "/usr/local/bin/obs"
    ]) expect(parsePsComm(`${base}${lookalike}\n`), lookalike).toBe("absent");
    expect(parsePsComm("")).toBe("unknown");
  });

  it("runs tasklist from System32 with CSV output, and ps on macOS; a failure or time-out is unknown; Linux is never asked", async () => {
    const calls: Array<[string, readonly string[], number]> = [];
    const run: RunProgram = async (file, args, timeoutMs) => {
      calls.push([file, args, timeoutMs]);
      return file.endsWith("tasklist.exe") ? `${TASKLIST_HEAD}"obs64.exe","1","Console","1","1 K"` : "/Applications/OBS.app/Contents/MacOS/OBS\n";
    };
    expect(await probeObsProcess({ platform: "win32", env: { SystemRoot: "D:\\Win" }, run })).toBe("present");
    expect(calls[0]).toEqual(["D:\\Win\\System32\\tasklist.exe", ["/FO", "CSV", "/NH"], 5000]);
    expect(await probeObsProcess({ platform: "darwin", env: {}, run })).toBe("present");
    expect(calls[1][0]).toBe("/bin/ps");
    expect(await probeObsProcess({ platform: "win32", env: {}, run: () => Promise.reject(new Error("timed out")) })).toBe("unknown");
    expect(await probeObsProcess({ platform: "linux", env: {}, run })).toBe("unknown");
    expect(calls).toHaveLength(2);
  });
});

class FakeChild extends EventEmitter {
  public unrefs = 0;
  public unref(): void { this.unrefs++; }
}

function windowsDeps(registry: { "64"?: string; "32"?: string }, files: string[], env: Record<string, string> = { ProgramFiles: "C:\\Program Files", SystemRoot: "C:\\Windows" }): LauncherDeps & { spawned: Array<{ file: string; options: unknown; child: FakeChild }>; runs: string[][] } {
  const spawned: Array<{ file: string; options: unknown; child: FakeChild }> = [];
  const runs: string[][] = [];
  return {
    platform: "win32", env, homedir: "C:\\Users\\me", spawned, runs,
    run: async (file, args) => {
      runs.push([file, ...args]);
      const view = args.find((arg) => arg.startsWith("/reg:"))?.slice(5) as "64" | "32";
      const value = registry[view];
      if (!value) throw Object.assign(new Error("not found"), { code: 1 });
      return `\r\nHKEY_LOCAL_MACHINE\\SOFTWARE\\OBS Studio\r\n    (Standard)    ${value.startsWith("%") ? "REG_EXPAND_SZ" : "REG_SZ"}    ${value}\r\n\r\n`;
    },
    isFile: async (path) => files.includes(path),
    isDirectory: async () => false,
    spawn: (file, _args, options) => {
      const child = new FakeChild();
      spawned.push({ file, options, child });
      queueMicrotask(() => child.emit("spawn"));
      return child;
    }
  };
}

describe("finding OBS on Windows", () => {
  it("reads the default value whatever Windows calls it, and expands REG_EXPAND_SZ", () => {
    expect(parseRegDefaultValue("\r\nHKEY_LOCAL_MACHINE\\SOFTWARE\\OBS Studio\r\n    (Default)    REG_SZ    C:\\Program Files\\obs-studio\r\n")).toBe("C:\\Program Files\\obs-studio");
    expect(parseRegDefaultValue("    (Standard)    REG_SZ    D:\\Apps\\OBS  \r\n")).toBe("D:\\Apps\\OBS");
    expect(parseRegDefaultValue("    (по умолчанию)    REG_EXPAND_SZ    %ProgramFiles%\\obs-studio\r\n", { PROGRAMFILES: "C:\\PF" })).toBe("C:\\PF\\obs-studio");
    expect(parseRegDefaultValue("ERROR: The system was unable to find the specified registry key or value.")).toBeNull();
    expect(expandWindowsEnv("%Unknown%\\x", {})).toBe("%Unknown%\\x");
  });

  it("takes only an absolute Windows path: an unset default, a relative path or an unknown %NAME% gives none", () => {
    expect(parseRegDefaultValue("    (Default)    REG_SZ    (value not set)\r\n")).toBeNull();
    expect(parseRegDefaultValue("    (Standard)    REG_SZ    (Wert nicht festgelegt)\r\n")).toBeNull();
    expect(parseRegDefaultValue("    (Default)    REG_SZ    obs-studio\r\n")).toBeNull();
    expect(parseRegDefaultValue("    (Default)    REG_SZ    \\obs-studio\r\n")).toBeNull();
    expect(parseRegDefaultValue("    (Default)    REG_EXPAND_SZ    %Unknown%\\obs-studio\r\n", {})).toBeNull();
    expect(parseRegDefaultValue("    (Default)    REG_EXPAND_SZ    C:\\%Unknown%\\obs-studio\r\n", {})).toBeNull();
    expect(parseRegDefaultValue("    (Default)    REG_SZ    C:\\obs%20studio%x\r\n")).toBeNull();
    expect(parseRegDefaultValue("    (Default)    REG_SZ    \\\\server\\share\\obs-studio\r\n")).toBe("\\\\server\\share\\obs-studio");
  });

  it("tries the 64-bit view, the 32-bit view, then Program Files, without repeats", async () => {
    const deps = windowsDeps({ "64": "D:\\OBS64", "32": "C:\\Program Files\\obs-studio\\" }, []);
    expect(await windowsInstallCandidates(deps)).toEqual(["D:\\OBS64", "C:\\Program Files\\obs-studio"]);
    expect(deps.runs.map((run) => run.at(-1))).toEqual(["/reg:64", "/reg:32"]);
    expect(deps.runs[0].slice(0, 4)).toEqual(["C:\\Windows\\System32\\reg.exe", "query", "HKLM\\SOFTWARE\\OBS Studio", "/ve"]);
  });

  it("keeps a drive root's backslash, so OBS installed at D:\\ is looked for at D:\\bin, never the drive-relative D:bin", async () => {
    const exe = "D:\\bin\\64bit\\obs64.exe";
    const deps = windowsDeps({ "64": "D:\\" }, [exe]);
    expect((await windowsInstallCandidates(deps))[0]).toBe("D:\\");
    expect(await createObsLauncher(deps).locate()).toMatchObject({ kind: "windows", exe });
  });

  it("skips a stale registry entry and uses the first folder that has bin\\64bit\\obs64.exe", async () => {
    const exe = "C:\\Program Files\\obs-studio\\bin\\64bit\\obs64.exe";
    const deps = windowsDeps({ "64": "E:\\Gone" }, [exe]);
    expect(await createObsLauncher(deps).locate()).toEqual({ kind: "windows", exe, cwd: "C:\\Program Files\\obs-studio\\bin\\64bit" });
  });

  it("the 32-bit view (WOW6432Node), where the installer writes it", async () => {
    const exe = "F:\\Streaming\\OBS\\bin\\64bit\\obs64.exe";
    const deps = windowsDeps({ "32": "F:\\Streaming\\OBS" }, [exe]);
    expect(await createObsLauncher(deps).locate()).toMatchObject({ exe });
  });

  it("a portable OBS, the Steam copy or any other folder is not looked for: not found (no disk scan)", async () => {
    const deps = windowsDeps({}, ["C:\\Tools\\obs-portable\\bin\\64bit\\obs64.exe"]);
    expect(await createObsLauncher(deps).locate()).toBeNull();
  });

  it("starts obs64.exe detached from its own folder, its window shown as usual (windowsHide false)", async () => {
    const exe = "C:\\Program Files\\obs-studio\\bin\\64bit\\obs64.exe";
    const deps = windowsDeps({ "64": "C:\\Program Files\\obs-studio" }, [exe]);
    const launcher = createObsLauncher(deps);
    const target = await launcher.locate();
    expect(await launcher.start(target!)).toEqual({ kind: "started" });
    expect(deps.spawned).toHaveLength(1);
    expect(deps.spawned[0].file).toBe(exe);
    expect(deps.spawned[0].options).toEqual({ cwd: "C:\\Program Files\\obs-studio\\bin\\64bit", detached: true, stdio: "ignore", windowsHide: false });
    expect(deps.spawned[0].child.unrefs).toBe(1);
  });

  it("a start that fails reports its code; an exe gone since it was found is not found", async () => {
    const exe = "C:\\Program Files\\obs-studio\\bin\\64bit\\obs64.exe";
    const deps = windowsDeps({}, [exe]);
    deps.spawn = () => {
      const child = new FakeChild();
      queueMicrotask(() => child.emit("error", Object.assign(new Error("denied"), { code: "EACCES" })));
      return child;
    };
    const launcher = createObsLauncher(deps);
    const target = await launcher.locate();
    expect(await launcher.start(target!)).toEqual({ kind: "failed", detail: "EACCES" });
    deps.isFile = async () => false;
    expect(await launcher.start(target!)).toEqual({ kind: "not_found" });
  });
});

describe("finding OBS on macOS and Linux", () => {
  function macDeps(apps: string[], openWorks: (args: readonly string[]) => boolean): LauncherDeps & { runs: Array<readonly string[]> } {
    const runs: Array<readonly string[]> = [];
    return {
      platform: "darwin", env: {}, homedir: "/Users/me", runs,
      run: async (file, args) => {
        runs.push([file, ...args]);
        // Spotlight knows no other copy.
        if (file === "/usr/bin/mdfind") return "";
        if (!openWorks(args)) throw Object.assign(new Error("Command failed: /usr/bin/open -b com.obsproject.obs-studio -- LSCopyApplicationURLsForBundleIdentifier() failed while trying to determine the application with bundle identifier com.obsproject.obs-studio."), { code: 1 });
        return "";
      },
      isFile: async () => false,
      isDirectory: async (path) => apps.includes(path),
      spawn: vi.fn() as never
    };
  }

  it("opens by bundle id first (never 'open -a OBS')", async () => {
    const deps = macDeps([], () => true);
    const launcher = createObsLauncher(deps);
    const target = await launcher.locate();
    expect(await launcher.start(target!)).toEqual({ kind: "started" });
    expect(deps.runs.filter((run) => run[0] === "/usr/bin/open")).toEqual([["/usr/bin/open", "-b", "com.obsproject.obs-studio"]]);
  });

  it("falls back to OBS.app by path in /Applications or ~/Applications", async () => {
    const deps = macDeps(["/Users/me/Applications/OBS.app"], (args) => args[0] !== "-b");
    const launcher = createObsLauncher(deps);
    const target = await launcher.locate();
    expect(await launcher.start(target!)).toEqual({ kind: "started" });
    expect(deps.runs.at(-1)).toEqual(["/usr/bin/open", "/Users/me/Applications/OBS.app"]);
    expect(deps.runs.some((run) => run.includes("-a"))).toBe(false);
  });

  it("no bundle and no OBS.app: not found; OBS.app present but open fails: couldn't open", async () => {
    const none = createObsLauncher(macDeps([], () => false));
    expect(await none.start((await none.locate())!)).toEqual({ kind: "not_found" });
    const broken = createObsLauncher(macDeps(["/Applications/OBS.app"], () => false));
    expect(await broken.start((await broken.locate())!)).toMatchObject({ kind: "failed" });
  });

  it("Linux finds nothing (disabled for 1.6.0)", async () => {
    const deps = { ...macDeps([], () => true), platform: "linux" as const };
    expect(await createObsLauncher(deps).locate()).toBeNull();
    expect(deps.runs).toHaveLength(0);
  });
});
