// SPDX-License-Identifier: GPL-2.0-or-later
// Fadester Suite Setup's OpenDeck upgrade (installer/opendeck-upgrade.ps1): the older Fadester for OBS (before 0.10)
// and the separate VJster plugin are replaced by the current Fadester for OBS, keeping every key. Setup runs the script
// with OpenDeck closed; these tests run it on fixture folders only (never a real %APPDATA%), with Windows PowerShell
// 5.1, which is what every Windows PC has.
import { spawnSync } from "node:child_process";
import { chmodSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { SUITE_PLUGIN_ID, VJSTER_KINDS, VJSTER_PLUGIN_ID } from "../src/suite/actions.js";

const root = join(__dirname, "..");
const helper = join(root, "installer", "opendeck-upgrade.ps1");
const script = readFileSync(helper, "utf8");
const OLD = "com.jbrick2070.fadester-for-obs";
const NEW_FOLDER = `${SUITE_PLUGIN_ID}.sdPlugin`;

describe("OpenDeck upgrade helper: the script itself", () => {
  it("is plain ASCII, so Windows PowerShell 5.1 reads it as written", () => {
    expect([...readFileSync(helper)].every((byte) => byte < 0x80)).toBe(true);
  });

  it("knows VJster's seven actions, the same list as src/suite/actions.ts", () => {
    const match = /\$VjsterKinds = @\(([^)]*)\)/.exec(script);
    expect(match).not.toBeNull();
    const kinds = [...match![1]!.matchAll(/'([^']+)'/g)].map((m) => m[1]);
    expect(kinds).toEqual([...VJSTER_KINDS]);
    expect(script).toContain(`$NewId = '${SUITE_PLUGIN_ID}'`);
    expect(script).toContain(`$OldVjster = '${VJSTER_PLUGIN_ID}'`);
    expect(script).toContain(`$OldFadester = '${OLD}'`);
  });

  it("judges VJster's OBS port and token by VJster's own rules (src/vjster/plugin/settings.ts)", () => {
    const protocol = readFileSync(join(root, "src", "vjster", "shared", "protocol.ts"), "utf8");
    const port = /export const DEFAULT_LINK_PORT = (\d+);/.exec(protocol)![1];
    expect(script).toContain(`$DefaultVjsterPort = ${port}`);
    const settings = readFileSync(join(root, "src", "vjster", "plugin", "settings.ts"), "utf8");
    expect(settings).toContain("r.port >= 1024 && r.port <= 65535");
    expect(script).toContain("$v -ge 1024 -and $v -le 65535");
    expect(settings).toContain("/^[0-9a-f]{32}$/.test(r.obsToken)");
    expect(script).toContain("$v -cmatch '^[0-9a-f]{32}$'");
  });

  it("parses JSON, never replaces text, and writes UTF-8 without a byte order mark", () => {
    expect(script).toContain("$json.DeserializeObject($text)");
    expect(script).toContain("New-Object System.Text.UTF8Encoding($false)");
    expect(script).not.toMatch(/-replace\s+'com\.jbrick|\.Replace\('com\.jbrick/);
    expect(script).not.toMatch(/Set-Content|Out-File/);
  });
});

type Json = Record<string, unknown>;
const dirs: string[] = [];
afterEach(() => {
  for (const dir of dirs.splice(0)) {
    // a read-only file from the write-error case, and a junction, are removed without following the junction
    spawnSync("cmd.exe", ["/c", "attrib", "-r", join(dir, "*"), "/s", "/d"]);
    spawnSync("cmd.exe", ["/c", "rmdir", "/s", "/q", dir]);
  }
});

const pi = (dir: string, plugin: string, page: string) => join(dir, "opendeck", "plugins", plugin, ...page.split("/"));
function instance(uuid: string, plugin: string, page: string, extra: Json = {}, upper = false): Json {
  return {
    action: { name: "A", [upper ? "UUID" : "uuid"]: uuid, plugin, property_inspector: page, Icon: "data:image/png;base64,AAAA", Tooltip: "React −" },
    context: `sd-ABC.Default.Keypad.${uuid.length}.0`,
    states: [{ image: "data:image/png;base64,QUJD", text: "Mix −", show: true }],
    current_state: 0,
    settings: { inputName: "Mikrofon – Bühne", levelDb: -3.5, steps: [1, 2, 3] },
    children: null,
    ...extra
  };
}

/** An OpenDeck folder with the current plugin, both old plugins, a profile using them and their settings files. */
function fixture(options: { vjsterName?: string; malformed?: boolean; noRefs?: boolean; newSettings?: Json; vjsterSettings?: Json; oldSettings?: Json } = {}) {
  // the long, canonical form (a runner's temp folder can be an 8.3 short path): what the helper reports
  const dir = realpathSync.native(mkdtempSync(join(tmpdir(), "od-upgrade-")));
  dirs.push(dir);
  const od = join(dir, "opendeck");
  const newPlugin = join(od, "plugins", NEW_FOLDER);
  mkdirSync(newPlugin, { recursive: true });
  cpSync(join(root, NEW_FOLDER, "manifest.json"), join(newPlugin, "manifest.json"));
  for (const old of [`${OLD}.sdPlugin`, `${VJSTER_PLUGIN_ID}.sdPlugin`]) {
    mkdirSync(join(od, "plugins", old), { recursive: true });
    writeFileSync(join(od, "plugins", old, "manifest.json"), "{}");
  }
  const oldPage = (name: string) => pi(dir, `${OLD}.sdPlugin`, `ui/${name}.html`);
  const vjPage = pi(dir, `${VJSTER_PLUGIN_ID}.sdPlugin`, "ui/vjster.html");
  const vjName = options.vjsterName ?? "speed";
  const other = instance("com.example.other.key", "com.example.other.sdPlugin", "C:\\x\\ui.html");
  const multi = instance("opendeck.multiaction", "opendeck", "", {
    children: [
      instance(`${OLD}.obs-fade`, `${OLD}.sdPlugin`, oldPage("obs-fade-key")),
      instance(`${VJSTER_PLUGIN_ID}.pin`, `${VJSTER_PLUGIN_ID}.sdPlugin`, vjPage, { children: [instance(`${OLD}.visual-panic`, `${OLD}.sdPlugin`, oldPage("visual-panic"))] })
    ]
  });
  const profile = options.noRefs
    ? { keys: [other, null], sliders: [null] }
    : {
        keys: [instance(`${OLD}.scene-transition`, `${OLD}.sdPlugin`, oldPage("obs-scene-transition-key"), {}, true), other, multi, null],
        sliders: [instance(`${VJSTER_PLUGIN_ID}.${vjName}`, `${VJSTER_PLUGIN_ID}.sdPlugin`, vjPage), instance(`${OLD}.obs-fader`, `${OLD}.sdPlugin`, oldPage("obs-fader-dial"))],
        infobars: [instance(`${OLD}.obs-neo-infobar`, `${OLD}.sdPlugin`, oldPage("obs-neo-infobar"))]
      };
  mkdirSync(join(od, "profiles", "sd-ABC"), { recursive: true });
  writeFileSync(join(od, "profiles", "sd-ABC.json"), JSON.stringify({ selected_profile: "Default" }));
  writeFileSync(join(od, "profiles", "sd-ABC", "Default.json"), JSON.stringify(profile, null, 2));
  const second = options.noRefs ? other : instance(`${OLD}.fader`, `${OLD}.sdPlugin`, oldPage("fader-dial"));
  writeFileSync(join(od, "profiles", "sd-ABC", "Zweite Seite.json"), JSON.stringify({ keys: [second], sliders: [] }));
  // a file that is not a profile (and not one of OpenDeck's recovery files): never read, never written
  writeFileSync(join(od, "profiles", "sd-ABC", "notes.txt"), "not json");
  if (options.malformed) writeFileSync(join(od, "profiles", "sd-ABC", "Broken.json"), "{ \"keys\": [");
  mkdirSync(join(od, "settings"), { recursive: true });
  writeFileSync(join(od, "settings", `${OLD}.sdPlugin.json`), JSON.stringify(options.oldSettings ?? { host: "192.168.1.20", port: 4460, password: "pässword", vjster: { obsToken: "tok", port: 48150 } }));
  writeFileSync(join(od, "settings", `${VJSTER_PLUGIN_ID}.sdPlugin.json`), JSON.stringify(options.vjsterSettings ?? { port: 48151, language: "de", target: "tab" }));
  if (options.newSettings) writeFileSync(join(od, "settings", `${NEW_FOLDER}.json`), JSON.stringify(options.newSettings));
  return { dir, od, newPlugin, backup: join(dir, "Moved aside", "stamp", "OpenDeck"), result: join(dir, "result.txt") };
}

function run(f: ReturnType<typeof fixture>, old = `${OLD},${VJSTER_PLUGIN_ID}`, extra: string[] = [], env: Record<string, string> = {}) {
  const r = spawnSync("powershell.exe", ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-File", helper,
    "-OpenDeck", f.od, "-NewPlugin", f.newPlugin, "-Backup", f.backup, "-Result", f.result, "-Old", old, ...extra],
    { encoding: "utf8", timeout: 120_000, env: { ...process.env, ...env } });
  const lines = existsSync(f.result) ? readFileSync(f.result, "utf8").split(/\r?\n/).filter(Boolean) : [];
  return { code: r.status, lines, stderr: r.stderr };
}

/** Every file under a folder with its bytes, to prove nothing changed. */
function snapshot(dir: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const entry of readdirSync(dir, { recursive: true, withFileTypes: true })) {
    if (entry.isFile()) out[join(entry.parentPath, entry.name)] = readFileSync(join(entry.parentPath, entry.name)).toString("base64");
  }
  return out;
}
const readJson = (file: string): any => JSON.parse(readFileSync(file, "utf8"));
const actions = (node: unknown, out: Json[] = []): Json[] => {
  if (Array.isArray(node)) node.forEach((n) => actions(n, out));
  else if (node && typeof node === "object") {
    const o = node as Json;
    if (o.action && typeof o.action === "object") out.push(o.action as Json);
    Object.values(o).forEach((v) => actions(v, out));
  }
  return out;
};

describe.skipIf(process.platform !== "win32")("OpenDeck upgrade helper on fixture folders", () => {
  it("moves every key, slider, infobar and nested child to the current plugin, keeping its settings, states and icon", () => {
    const f = fixture();
    const before = readJson(join(f.od, "profiles", "sd-ABC", "Default.json"));
    const r = run(f);
    expect(r.code, r.stderr + r.lines.join("\n")).toBe(0);
    expect(r.lines).toContain(`READY ${OLD} 6`);
    expect(r.lines).toContain(`READY ${VJSTER_PLUGIN_ID} 2`);
    const file = join(f.od, "profiles", "sd-ABC", "Default.json");
    const bytes = readFileSync(file);
    expect(bytes[0]).toBe(0x7b); // no byte order mark
    const after = readJson(file);
    const all = actions(after);
    expect(all.filter((a) => JSON.stringify(a).includes("com.jbrick2070."))).toEqual([]);
    // the key OpenDeck's starter wrote with "UUID" keeps that field name
    expect(after.keys[0].action.UUID).toBe(`${SUITE_PLUGIN_ID}.scene-transition`);
    expect(after.keys[0].action.uuid).toBeUndefined();
    expect(after.keys[0].action.plugin).toBe(NEW_FOLDER);
    expect(after.keys[0].action.property_inspector).toBe(join(f.newPlugin, "ui", "obs-scene-transition-key.html"));
    expect(after.sliders[0].action.uuid).toBe(`${SUITE_PLUGIN_ID}.vjster-speed`);
    expect(after.sliders[0].action.property_inspector).toBe(join(f.newPlugin, "ui", "vjster", "vjster.html"));
    expect(after.sliders[1].action.uuid).toBe(`${SUITE_PLUGIN_ID}.obs-fader`);
    expect(after.infobars[0].action.uuid).toBe(`${SUITE_PLUGIN_ID}.obs-neo-infobar`);
    const kids = after.keys[2].children;
    expect(kids[0].action.uuid).toBe(`${SUITE_PLUGIN_ID}.obs-fade`);
    expect(kids[1].action.uuid).toBe(`${SUITE_PLUGIN_ID}.vjster-pin`);
    expect(kids[1].children[0].action.uuid).toBe(`${SUITE_PLUGIN_ID}.visual-panic`);
    // the Multi Action itself and another plugin's key are untouched
    expect(after.keys[2].action).toEqual(before.keys[2].action);
    expect(after.keys[1]).toEqual(before.keys[1]);
    // settings, states, icons, context and the rest of the action stay as they were (non-ASCII text too)
    for (const [i, slot] of [[0, "keys"], [0, "sliders"], [1, "sliders"], [0, "infobars"]] as const) {
      const a = after[slot][i], b = before[slot][i];
      expect(a.settings).toEqual(b.settings);
      expect(a.states).toEqual(b.states);
      expect(a.context).toBe(b.context);
      expect(a.current_state).toBe(b.current_state);
      // no picture file in this fixture's plugin folder: the saved picture stays
      expect(a.action.Icon).toBe(b.action.Icon);
    }
    expect(readJson(join(f.od, "profiles", "sd-ABC", "Zweite Seite.json")).keys[0].action.uuid).toBe(`${SUITE_PLUGIN_ID}.fader`);
    // OpenDeck's own files that are not profiles stay byte for byte
    expect(readFileSync(join(f.od, "profiles", "sd-ABC", "notes.txt"), "utf8")).toBe("not json");
    expect(readJson(join(f.od, "profiles", "sd-ABC.json"))).toEqual({ selected_profile: "Default" });
    expect(r.lines.filter((l) => l.startsWith("CHANGED "))).toHaveLength(2);
  });

  it("carries the plugin-wide settings over, VJster's under vjster, never replacing a value that is there", () => {
    // the current plugin's VJster listens on the separate plugin's port already: no clash (a clash is its own case below)
    const f = fixture({ newSettings: { port: 4455, vjster: { port: 48151, language: "en" }, language: "fr" } });
    const r = run(f);
    expect(r.code).toBe(0);
    const merged = readJson(join(f.od, "settings", `${NEW_FOLDER}.json`));
    expect(merged).toEqual({ port: 4455, vjster: { port: 48151, language: "en", obsToken: "tok", target: "tab" }, language: "fr", host: "192.168.1.20", password: "pässword" });
    // the old settings files stay as they are; copies of every settings file read are in the backup
    expect(existsSync(join(f.od, "settings", `${OLD}.sdPlugin.json`))).toBe(true);
    for (const name of [`${OLD}.sdPlugin.json`, `${VJSTER_PLUGIN_ID}.sdPlugin.json`, `${NEW_FOLDER}.json`]) {
      expect(existsSync(join(f.backup, "settings", name)), name).toBe(true);
    }
    expect(readJson(join(f.backup, "settings", `${NEW_FOLDER}.json`))).toEqual({ port: 4455, vjster: { port: 48151, language: "en" }, language: "fr" });
  });

  it("writes the current plugin's settings file when there is none yet", () => {
    const f = fixture();
    expect(run(f).code).toBe(0);
    // VJster's port is the separate plugin's (48151), not the default the older Fadester for OBS had: OBS's VJster
    // pages from the separate plugin keep connecting (Codex review of 1.6.0, r1, 3)
    expect(readJson(join(f.od, "settings", `${NEW_FOLDER}.json`))).toEqual({ host: "192.168.1.20", port: 4460, password: "pässword", vjster: { obsToken: "tok", port: 48151, language: "de", target: "tab" } });
  });

  // Codex review of 1.6.0, r1, 3: the OBS pages the separate VJster gave out carry its port and token.
  const TOKEN_A = "0123456789abcdef0123456789abcdef";
  const TOKEN_B = "fedcba9876543210fedcba9876543210";
  it("keeps the separate VJster's OBS port and token where the current plugin's VJster has none, the default port or no real token", { timeout: 60_000 }, () => {
    for (const vjster of [undefined, { port: 48150 }, { obsToken: "not-a-token", port: "48160" }]) {
      const f = fixture({ newSettings: vjster ? { vjster } : undefined, vjsterSettings: { port: 48151, obsToken: TOKEN_A, target: "tab" } });
      const r = run(f);
      expect(r.code, JSON.stringify(vjster)).toBe(0);
      expect(r.lines, JSON.stringify(vjster)).toContain(`READY ${VJSTER_PLUGIN_ID} 2`);
      expect(r.lines.some((l) => l.startsWith("CONFLICT")), JSON.stringify(vjster)).toBe(false);
      const merged = readJson(join(f.od, "settings", `${NEW_FOLDER}.json`)).vjster;
      expect(merged.port, JSON.stringify(vjster)).toBe(48151);
      expect(merged.obsToken, JSON.stringify(vjster)).toBe(TOKEN_A);
      expect(merged.target, JSON.stringify(vjster)).toBe("tab");
    }
  });

  it("upgrades VJster when both have the same OBS port and token", () => {
    const f = fixture({ newSettings: { vjster: { port: 48151, obsToken: TOKEN_A } }, vjsterSettings: { port: 48151, obsToken: TOKEN_A } });
    const r = run(f);
    expect(r.code).toBe(0);
    expect(r.lines).toContain(`READY ${VJSTER_PLUGIN_ID} 2`);
    expect(readJson(join(f.od, "settings", `${NEW_FOLDER}.json`)).vjster).toEqual({ port: 48151, obsToken: TOKEN_A });
  });

  it("leaves the separate VJster whole, and says CONFLICT, when both have their own OBS port or token and they differ", { timeout: 60_000 }, () => {
    for (const [mine, theirs, what] of [
      [{ port: 48160 }, { port: 48151 }, "port"],
      [{ port: 48160 }, { obsToken: TOKEN_A }, "port"], // the separate plugin listened on the default port
      [{ obsToken: TOKEN_B }, { obsToken: TOKEN_A }, "token"],
      [{ port: 48160, obsToken: TOKEN_B }, { port: 48151, obsToken: TOKEN_A }, "port,token"],
      // a real token fixes the port it listens on, the default one too (agy QA of the r1 fixes, finding 3; Sonnet S1)
      [{ obsToken: TOKEN_B }, { port: 48151 }, "port"],
      [{ port: 48150, obsToken: TOKEN_B }, { port: 48151 }, "port"]
    ] as const) {
      const f = fixture({ newSettings: { vjster: mine }, vjsterSettings: { ...theirs, target: "tab" } });
      const r = run(f);
      expect(r.code, what).toBe(0);
      expect(r.lines, what).toContain(`CONFLICT ${VJSTER_PLUGIN_ID} obs-connection ${what}`);
      expect(r.lines, what).toContain(`BLOCKED ${VJSTER_PLUGIN_ID} its OBS connection (${what}) differs from the current plugin's VJster`);
      expect(r.lines.some((l) => l.startsWith(`READY ${VJSTER_PLUGIN_ID}`)), what).toBe(false);
      // the older Fadester for OBS is upgraded all the same
      expect(r.lines, what).toContain(`READY ${OLD} 6`);
      // VJster's keys and settings stay as they were
      const after = readJson(join(f.od, "profiles", "sd-ABC", "Default.json"));
      expect(after.sliders[0].action.uuid, what).toBe(`${VJSTER_PLUGIN_ID}.speed`);
      expect(after.keys[2].children[1].action.uuid, what).toBe(`${VJSTER_PLUGIN_ID}.pin`);
      const merged = readJson(join(f.od, "settings", `${NEW_FOLDER}.json`)).vjster;
      expect(merged.target, what).toBeUndefined();
      for (const [key, value] of Object.entries(mine)) expect(merged[key], what).toBe(value);
    }
  });

  // agy QA of the r1 fixes, finding 3, and Sonnet S2: the VJster inside the older Fadester for OBS gave out OBS pages too.
  it("checks the older Fadester for OBS's VJster connection as well: against the current plugin, and the separate VJster against it", { timeout: 60_000 }, () => {
    const withVjster = (vjster: Json) => ({ host: "192.168.1.20", port: 4460, vjster });
    // both old plugins, real tokens on both: the older Fadester for OBS comes over (its token and port), the separate VJster stays
    for (const [theirs, what] of [[{ obsToken: TOKEN_B }, "token"], [{ port: 48151 }, "port"], [{ port: 48151, obsToken: TOKEN_B }, "port,token"]] as const) {
      const f = fixture({ oldSettings: withVjster({ port: 48150, obsToken: TOKEN_A }), vjsterSettings: theirs });
      const r = run(f);
      expect(r.code, what).toBe(0);
      expect(r.lines, what).toContain(`READY ${OLD} 6`);
      expect(r.lines, what).toContain(`CONFLICT ${VJSTER_PLUGIN_ID} obs-connection ${what}`);
      expect(r.lines.some((l) => l.startsWith(`READY ${VJSTER_PLUGIN_ID}`)), what).toBe(false);
      expect(readJson(join(f.od, "settings", `${NEW_FOLDER}.json`)).vjster, what).toEqual({ port: 48150, obsToken: TOKEN_A });
    }
    // the older Fadester for OBS against the current plugin: a token of each, so it stays whole (its keys as they are)
    const f = fixture({ newSettings: { vjster: { obsToken: TOKEN_B } }, oldSettings: withVjster({ obsToken: TOKEN_A }), vjsterSettings: { language: "de" } });
    const r = run(f);
    expect(r.code).toBe(0);
    expect(r.lines).toContain(`CONFLICT ${OLD} obs-connection token`);
    expect(r.lines).toContain(`BLOCKED ${OLD} its VJster's OBS connection (token) differs from the current plugin's VJster`);
    expect(r.lines.some((l) => l.startsWith(`READY ${OLD}`))).toBe(false);
    expect(r.lines).toContain(`READY ${VJSTER_PLUGIN_ID} 2`);
    const after = readJson(join(f.od, "profiles", "sd-ABC", "Default.json"));
    expect(after.keys[0].action.UUID).toBe(`${OLD}.scene-transition`);
    const merged = readJson(join(f.od, "settings", `${NEW_FOLDER}.json`));
    expect(merged.host).toBeUndefined();
    expect(merged.vjster).toEqual({ obsToken: TOKEN_B, language: "de" });
    // its port with no token of its own and the default: nothing to keep, the current one stays
    const g = fixture({ newSettings: { vjster: { port: 48160 } }, oldSettings: withVjster({ port: 48150 }), vjsterSettings: { language: "de" } });
    const rg = run(g);
    expect(rg.lines).toContain(`READY ${OLD} 6`);
    expect(readJson(join(g.od, "settings", `${NEW_FOLDER}.json`)).vjster.port).toBe(48160);
  });

  it("keeps the separate VJster whole when the current plugin's vjster setting is not an object and it has a port or token of its own", { timeout: 60_000 }, () => {
    for (const theirs of [{ port: 48151 }, { obsToken: TOKEN_A }]) {
      const f = fixture({ newSettings: { vjster: "odd" }, vjsterSettings: theirs });
      const r = run(f);
      expect(r.code).toBe(0);
      expect(r.lines).toContain(`CONFLICT ${VJSTER_PLUGIN_ID} obs-connection setting`);
      expect(r.lines.some((l) => l.startsWith(`READY ${VJSTER_PLUGIN_ID}`))).toBe(false);
      expect(readJson(join(f.od, "profiles", "sd-ABC", "Default.json")).sliders[0].action.uuid).toBe(`${VJSTER_PLUGIN_ID}.speed`);
    }
  });

  it("copies the whole profiles folder to the backup, outside profiles, before it writes", () => {
    const f = fixture();
    const before = snapshot(join(f.od, "profiles"));
    const r = run(f);
    expect(r.lines).toContain(`BACKUP ${f.backup}`);
    const copy = snapshot(join(f.backup, "profiles"));
    expect(Object.fromEntries(Object.entries(copy).map(([k, v]) => [k.replace(join(f.backup, "profiles"), join(f.od, "profiles")), v]))).toEqual(before);
    expect(readdirSync(join(f.od, "profiles", "sd-ABC")).sort()).toEqual(["Default.json", "Zweite Seite.json", "notes.txt"]);
  });

  it("skips the upgrade of an old plugin with an action name the current plugin does not have, and only that one", () => {
    const f = fixture({ vjsterName: "bogus" });
    const r = run(f);
    expect(r.code).toBe(0);
    expect(r.lines).toContain(`BLOCKED ${VJSTER_PLUGIN_ID} no current action for ${VJSTER_PLUGIN_ID}.bogus`);
    expect(r.lines.some((l) => l.startsWith(`READY ${VJSTER_PLUGIN_ID}`))).toBe(false);
    expect(r.lines).toContain(`READY ${OLD} 6`);
    const after = readJson(join(f.od, "profiles", "sd-ABC", "Default.json"));
    expect(after.sliders[0].action.uuid).toBe(`${VJSTER_PLUGIN_ID}.bogus`);
    expect(after.sliders[0].action.plugin).toBe(`${VJSTER_PLUGIN_ID}.sdPlugin`);
    expect(after.keys[2].children[1].action.uuid).toBe(`${VJSTER_PLUGIN_ID}.pin`);
    expect(after.keys[0].action.UUID).toBe(`${SUITE_PLUGIN_ID}.scene-transition`);
    // its settings are not carried over either
    expect(readJson(join(f.od, "settings", `${NEW_FOLDER}.json`)).vjster).toEqual({ obsToken: "tok", port: 48150 });
  });

  it("changes nothing when a profile file is not valid JSON", () => {
    const f = fixture({ malformed: true });
    const before = snapshot(f.od);
    const r = run(f);
    expect(r.code).toBe(2);
    expect(r.lines.some((l) => l.startsWith("ERROR ") && l.includes("Broken.json is not valid JSON"))).toBe(true);
    expect(snapshot(f.od)).toEqual(before);
    expect(existsSync(f.backup)).toBe(false);
  });

  it("changes nothing when a folder under profiles is a link", () => {
    const f = fixture();
    const elsewhere = join(f.dir, "elsewhere");
    mkdirSync(elsewhere);
    writeFileSync(join(elsewhere, "Hidden.json"), JSON.stringify({ keys: [instance(`${OLD}.fader`, `${OLD}.sdPlugin`, "x")] }));
    expect(spawnSync("cmd.exe", ["/c", "mklink", "/J", join(f.od, "profiles", "sd-LINK"), elsewhere]).status).toBe(0);
    const before = snapshot(join(f.od, "settings"));
    const profile = readFileSync(join(f.od, "profiles", "sd-ABC", "Default.json"), "utf8");
    const r = run(f);
    expect(r.code).toBe(2);
    expect(r.lines.some((l) => l.includes("sd-LINK is a link"))).toBe(true);
    expect(readFileSync(join(f.od, "profiles", "sd-ABC", "Default.json"), "utf8")).toBe(profile);
    expect(snapshot(join(f.od, "settings"))).toEqual(before);
  });

  it("puts every file back when a write fails, and leaves no new settings file", () => {
    const f = fixture();
    const before = snapshot(f.od);
    // the files are written in name order: Default.json first, then "Zweite Seite.json", which cannot be written
    chmodSync(join(f.od, "profiles", "sd-ABC", "Zweite Seite.json"), 0o444);
    const r = run(f);
    expect(r.code, r.lines.join("\n")).toBe(3);
    expect(r.lines).toContain(`CHANGED ${join(f.od, "profiles", "sd-ABC", "Default.json")}`);
    expect(r.lines).toContain(`RESTORED ${join(f.od, "profiles", "sd-ABC", "Default.json")}`);
    expect(r.lines.some((l) => l.startsWith("READY "))).toBe(false);
    expect(snapshot(f.od)).toEqual(before);
    expect(existsSync(join(f.od, "settings", `${NEW_FOLDER}.json`))).toBe(false);
  });

  it("does nothing at all when no key uses an old plugin and there are no settings to carry over", () => {
    const f = fixture({ noRefs: true });
    rmSync(join(f.od, "settings"), { recursive: true });
    const before = snapshot(f.od);
    const r = run(f);
    expect(r.code).toBe(0);
    expect(r.lines).toEqual([`READY ${OLD} 0`, `READY ${VJSTER_PLUGIN_ID} 0`]);
    expect(snapshot(f.od)).toEqual(before);
    expect(existsSync(f.backup)).toBe(false);
  });

  it("upgrades only the old plugins it is asked about", () => {
    const f = fixture();
    const r = run(f, OLD);
    expect(r.code).toBe(0);
    expect(r.lines).toContain(`READY ${OLD} 6`);
    expect(r.lines.some((l) => l.includes(VJSTER_PLUGIN_ID))).toBe(false);
    const after = readJson(join(f.od, "profiles", "sd-ABC", "Default.json"));
    expect(after.sliders[0].action.uuid).toBe(`${VJSTER_PLUGIN_ID}.speed`);
    expect(readJson(join(f.od, "settings", `${NEW_FOLDER}.json`)).vjster).toEqual({ obsToken: "tok", port: 48150 });
  });

  it("refreshes the action's own fields from the current manifest (name, tooltip, controllers, the dial's layout), never its states or settings", () => {
    const f = fixture();
    const manifest = readJson(join(f.newPlugin, "manifest.json"));
    const fader = manifest.Actions.find((a: Json) => a.UUID === `${SUITE_PLUGIN_ID}.obs-fader`);
    const scene = manifest.Actions.find((a: Json) => a.UUID === `${SUITE_PLUGIN_ID}.scene-transition`);
    // OpenDeck's own saved shape for a dial: lower-case fields, and an encoder object with its own field names
    const file = join(f.od, "profiles", "sd-ABC", "Default.json");
    const profile = readJson(file);
    Object.assign(profile.sliders[1].action, { tooltip: "old tooltip", controllers: ["Keypad"], supported_in_multi_actions: true,
      encoder: { layout: "layouts/old.json", icon: "keep", trigger_description: { rotate: "old", push: "old" }, extra_old: 1 } });
    writeFileSync(file, JSON.stringify(profile));
    expect(run(f).code).toBe(0);
    const after = readJson(file);
    const dial = after.sliders[1].action;
    expect(dial.name).toBe(fader.Name);
    expect(dial.tooltip).toBe(fader.Tooltip);
    expect(dial.controllers).toEqual(fader.Controllers);
    expect(dial.supported_in_multi_actions).toBe(fader.SupportedInMultiActions);
    // inside an object only the fields it has change: OpenDeck's shape stays readable
    expect(dial.encoder).toEqual({ layout: fader.Encoder.layout, icon: "keep", trigger_description: { rotate: fader.Encoder.TriggerDescription.Rotate, push: fader.Encoder.TriggerDescription.Push }, extra_old: 1 });
    expect(dial.Encoder).toBeUndefined();
    expect(after.sliders[1].states).toEqual(profile.sliders[1].states);
    expect(after.sliders[1].settings).toEqual(profile.sliders[1].settings);
    // a key written with the manifest's own names ("UUID") gets the fields it lacks too, like buildInstance
    const key = after.keys[0].action;
    expect(key.Tooltip).toBe(scene.Tooltip);
    expect(key.Controllers).toEqual(scene.Controllers);
    expect(key.UUID).toBe(scene.UUID);
    expect(key.PropertyInspectorPath).toBeUndefined();
  });

  it("takes the picture from the current plugin's own file as a data URI when the file is there", () => {
    const f = fixture();
    const manifest = readJson(join(f.newPlugin, "manifest.json"));
    const fader = manifest.Actions.find((a: Json) => a.UUID === `${SUITE_PLUGIN_ID}.obs-fader`);
    const png = join(f.newPlugin, ...String(fader.Icon).split("/")) + ".png";
    mkdirSync(join(png, ".."), { recursive: true });
    writeFileSync(png, Buffer.from([0x89, 0x50, 0x4e, 0x47]));
    expect(run(f).code).toBe(0);
    const after = readJson(join(f.od, "profiles", "sd-ABC", "Default.json"));
    expect(after.sliders[1].action.Icon).toBe("data:image/png;base64,iVBORw==");
    // an action whose picture file is not there keeps the saved one
    expect(after.keys[0].action.Icon).toBe("data:image/png;base64,AAAA");
  });

  it("rewrites both fields of an instance that has uuid and UUID", () => {
    const f = fixture();
    const file = join(f.od, "profiles", "sd-ABC", "Default.json");
    const profile = readJson(file);
    profile.sliders[1].action.UUID = `${OLD}.obs-fader`;
    writeFileSync(file, JSON.stringify(profile));
    expect(run(f).code).toBe(0);
    const dial = readJson(file).sliders[1].action;
    expect(dial.uuid).toBe(`${SUITE_PLUGIN_ID}.obs-fader`);
    expect(dial.UUID).toBe(`${SUITE_PLUGIN_ID}.obs-fader`);
  });

  it("says when a write and putting back both failed (exit 4), and keeps the backup", () => {
    const f = fixture();
    chmodSync(join(f.od, "profiles", "sd-ABC", "Zweite Seite.json"), 0o444);
    const r = run(f, undefined, ["-TestRestoreFails"], { FADESTER_OD_UPGRADE_TEST: "1" });
    expect(r.code, r.lines.join("\n")).toBe(4);
    expect(r.lines.some((l) => l.startsWith("ERROR ") && l.includes("could not be put back"))).toBe(true);
    expect(r.lines.some((l) => l.startsWith("READY "))).toBe(false);
    expect(existsSync(join(f.backup, "profiles", "sd-ABC", "Default.json"))).toBe(true);
  });

  it("changes nothing when the backup folder holds a backup already", () => {
    const f = fixture();
    mkdirSync(join(f.backup, "profiles"), { recursive: true });
    const before = snapshot(f.od);
    const r = run(f);
    expect(r.code).toBe(2);
    expect(r.lines.some((l) => l.includes("holds a backup already"))).toBe(true);
    expect(snapshot(f.od)).toEqual(before);
  });

  it("changes nothing when the settings folder is a link", () => {
    const f = fixture();
    const elsewhere = join(f.dir, "settings-elsewhere");
    cpSync(join(f.od, "settings"), elsewhere, { recursive: true });
    rmSync(join(f.od, "settings"), { recursive: true });
    expect(spawnSync("cmd.exe", ["/c", "mklink", "/J", join(f.od, "settings"), elsewhere]).status).toBe(0);
    const before = snapshot(join(f.od, "profiles"));
    const r = run(f);
    expect(r.code).toBe(2);
    expect(r.lines.some((l) => l.includes("is a link"))).toBe(true);
    expect(snapshot(join(f.od, "profiles"))).toEqual(before);
  });

  it("changes nothing when a settings file is a link (where Windows lets a test make one)", () => {
    const f = fixture();
    const target = join(f.dir, "real-settings.json");
    writeFileSync(target, JSON.stringify({ host: "x" }));
    const link = join(f.od, "settings", `${OLD}.sdPlugin.json`);
    rmSync(link);
    const made = spawnSync("cmd.exe", ["/c", "mklink", link, target]).status === 0;
    if (!made) return; // a symbolic link to a file needs Developer Mode or an administrator; the folder case above always runs
    const before = snapshot(join(f.od, "profiles"));
    const r = run(f);
    expect(r.code).toBe(2);
    expect(snapshot(join(f.od, "profiles"))).toEqual(before);
  });

  it("changes nothing when the current plugin's folder is a link, or its manifest is missing or not JSON", () => {
    for (const breakIt of ["link", "missing", "broken"] as const) {
      const f = fixture();
      if (breakIt === "link") {
        const real = join(f.dir, "plugin-elsewhere");
        cpSync(f.newPlugin, real, { recursive: true });
        rmSync(f.newPlugin, { recursive: true });
        expect(spawnSync("cmd.exe", ["/c", "mklink", "/J", f.newPlugin, real]).status).toBe(0);
      } else if (breakIt === "missing") rmSync(join(f.newPlugin, "manifest.json"));
      else writeFileSync(join(f.newPlugin, "manifest.json"), "{ \"Actions\": [");
      const before = snapshot(join(f.od, "profiles"));
      const r = run(f);
      expect(r.code, breakIt).toBe(2);
      expect(r.lines.some((l) => l.startsWith("ERROR the current plugin's manifest cannot be read")), breakIt).toBe(true);
      expect(snapshot(join(f.od, "profiles")), breakIt).toEqual(before);
    }
  });

  it("leaves VJster's settings alone, and says so, when the current plugin's vjster setting is not an object", () => {
    const f = fixture({ newSettings: { vjster: "odd" }, vjsterSettings: { language: "de", target: "tab" } });
    const r = run(f);
    expect(r.code).toBe(0);
    expect(r.lines).toContain(`SETTINGS skipped ${VJSTER_PLUGIN_ID}: the current plugin's vjster setting is not an object`);
    const merged = readJson(join(f.od, "settings", `${NEW_FOLDER}.json`));
    expect(merged.vjster).toBe("odd");
    expect(merged.host).toBe("192.168.1.20");
  });

  it("ignores, and names, an id it does not upgrade", () => {
    const f = fixture();
    const r = run(f, `${OLD},com.example.other`);
    expect(r.code).toBe(0);
    expect(r.lines).toContain("IGNORED com.example.other is not an old plugin this script upgrades");
    expect(r.lines).toContain(`READY ${OLD} 6`);
    expect(readJson(join(f.od, "profiles", "sd-ABC", "Default.json")).keys[1].action.uuid).toBe("com.example.other.key");
  });

  it("ignores -TestRestoreFails unless the test-only environment variable is set (setup never sets it)", () => {
    const f = fixture();
    chmodSync(join(f.od, "profiles", "sd-ABC", "Zweite Seite.json"), 0o444);
    const r = run(f, undefined, ["-TestRestoreFails"], { FADESTER_OD_UPGRADE_TEST: "" });
    expect(r.code, r.lines.join("\n")).toBe(3);
    expect(script).toContain("$TestRestoreFails -and $env:FADESTER_OD_UPGRADE_TEST -eq '1'");
  });

  it("changes nothing while OpenDeck has a recovery file of an unfinished save, under profiles or beside a settings file", () => {
    for (const where of ["profile-bak", "profile-temp", "settings-bak", "settings-temp"] as const) {
      const f = fixture();
      const tail = where.endsWith("bak") ? ".json.bak" : ".json.temp";
      const file = where.startsWith("profile") ? join(f.od, "profiles", "sd-ABC", "Default" + tail) : join(f.od, "settings", `${OLD}.sdPlugin${tail}`);
      writeFileSync(file, "{}");
      const before = snapshot(f.od);
      const r = run(f);
      expect(r.code, where).toBe(2);
      expect(r.lines.some((l) => l.includes("recovery file of an unfinished save")), where).toBe(true);
      expect(snapshot(f.od), where).toEqual(before);
      expect(existsSync(f.backup), where).toBe(false);
    }
  });

  it("writes the settings page in the form the key had: OpenDeck's relative plugins/... form stays relative, with forward slashes", () => {
    const f = fixture();
    const file = join(f.od, "profiles", "sd-ABC", "Default.json");
    const profile = readJson(file);
    profile.sliders[1].action.property_inspector = `plugins/${OLD}.sdPlugin/ui/obs-fader-dial.html`;
    profile.sliders[0].action.property_inspector = `plugins/${VJSTER_PLUGIN_ID}.sdPlugin/ui/vjster.html`;
    writeFileSync(file, JSON.stringify(profile));
    expect(run(f).code).toBe(0);
    const after = readJson(file);
    expect(after.sliders[1].action.property_inspector).toBe(`plugins/${NEW_FOLDER}/ui/obs-fader-dial.html`);
    expect(after.sliders[0].action.property_inspector).toBe(`plugins/${NEW_FOLDER}/ui/vjster/vjster.html`);
    // an absolute one stays absolute
    expect(after.keys[0].action.property_inspector).toBe(join(f.newPlugin, "ui", "obs-scene-transition-key.html"));
  });

  it("takes the action's own state pictures from the manifest, leaving every other state field and the instance's states", () => {
    const f = fixture();
    const file = join(f.od, "profiles", "sd-ABC", "Default.json");
    const profile = readJson(file);
    profile.sliders[0].action.states = [{ image: "imgs/actions/speed/key", text: "mine", show: false }];
    writeFileSync(file, JSON.stringify(profile));
    expect(run(f).code).toBe(0);
    const after = readJson(file);
    const manifest = readJson(join(f.newPlugin, "manifest.json"));
    const speed = manifest.Actions.find((a: Json) => a.UUID === `${SUITE_PLUGIN_ID}.vjster-speed`);
    expect(after.sliders[0].action.states).toEqual([{ image: speed.States[0].Image, text: "mine", show: false }]);
    expect(after.sliders[0].states).toEqual(profile.sliders[0].states);
  });

  it("never reads a picture from outside the current plugin's folder", () => {
    const f = fixture();
    const manifest = readJson(join(f.newPlugin, "manifest.json"));
    const fader = manifest.Actions.find((a: Json) => a.UUID === `${SUITE_PLUGIN_ID}.obs-fader`);
    fader.Icon = "../../outside/pic";
    writeFileSync(join(f.newPlugin, "manifest.json"), JSON.stringify(manifest));
    mkdirSync(join(f.od, "outside"), { recursive: true });
    writeFileSync(join(f.od, "outside", "pic.png"), Buffer.from([1, 2, 3]));
    expect(run(f).code).toBe(0);
    expect(readJson(join(f.od, "profiles", "sd-ABC", "Default.json")).sliders[1].action.Icon).toBe("data:image/png;base64,AAAA");
  });

  it("never reads a picture through a junction inside the current plugin's folder", () => {
    const f = fixture();
    const manifest = readJson(join(f.newPlugin, "manifest.json"));
    const fader = manifest.Actions.find((a: Json) => a.UUID === `${SUITE_PLUGIN_ID}.obs-fader`);
    fader.Icon = "linked/pic";
    writeFileSync(join(f.newPlugin, "manifest.json"), JSON.stringify(manifest));
    const elsewhere = join(f.dir, "pictures-elsewhere");
    mkdirSync(elsewhere);
    writeFileSync(join(elsewhere, "pic.png"), Buffer.from([1, 2, 3]));
    expect(spawnSync("cmd.exe", ["/c", "mklink", "/J", join(f.newPlugin, "linked"), elsewhere]).status).toBe(0);
    expect(run(f).code).toBe(0);
    expect(readJson(join(f.od, "profiles", "sd-ABC", "Default.json")).sliders[1].action.Icon).toBe("data:image/png;base64,AAAA");
  });

  it("works with folders given in another form (an 8.3 short name, ..\\ segments, forward slashes), and reports long paths", () => {
    const f = fixture();
    // the 8.3 short name of the fixture folder where the volume has them (GitHub's runners do), else ..\ and / forms
    const short = spawnSync("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command",
      `(New-Object -ComObject Scripting.FileSystemObject).GetFolder('${f.dir.replace(/'/g, "''")}').ShortPath`], { encoding: "utf8" }).stdout.trim();
    const alias = short && short.toLowerCase() !== f.dir.toLowerCase() ? short : join(f.dir, "opendeck", "..").replace(/\\/g, "/") + "/.";
    const other = (path: string) => alias + path.slice(f.dir.length);
    const before = snapshot(join(f.od, "profiles"));
    const r = spawnSync("powershell.exe", ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-File", helper,
      "-OpenDeck", other(f.od), "-NewPlugin", other(f.newPlugin), "-Backup", other(f.backup), "-Result", other(f.result),
      "-Old", `${OLD},${VJSTER_PLUGIN_ID}`], { encoding: "utf8", timeout: 120_000 });
    const lines = readFileSync(f.result, "utf8").split(/\r?\n/).filter(Boolean);
    expect(r.status, lines.join("\n")).toBe(0);
    expect(lines).toContain(`CHANGED ${join(f.od, "profiles", "sd-ABC", "Default.json")}`);
    expect(lines).toContain(`BACKUP ${f.backup}`);
    // the backup mirrors profiles file for file
    expect(Object.keys(snapshot(join(f.backup, "profiles"))).map((k) => k.slice(join(f.backup, "profiles").length)).sort())
      .toEqual(Object.keys(before).map((k) => k.slice(join(f.od, "profiles").length)).sort());
    expect(readJson(join(f.od, "profiles", "sd-ABC", "Default.json")).keys[0].action.UUID).toBe(`${SUITE_PLUGIN_ID}.scene-transition`);
  });

  it("says so in the result file and changes nothing when a folder given cannot be used at all", () => {
    const f = fixture();
    const before = snapshot(f.od);
    const r = spawnSync("powershell.exe", ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-File", helper,
      "-OpenDeck", f.od + "|bad", "-NewPlugin", f.newPlugin, "-Backup", f.backup, "-Result", f.result], { encoding: "utf8", timeout: 120_000 });
    expect(r.status).toBe(2);
    expect(readFileSync(f.result, "utf8")).toMatch(/^ERROR a folder given cannot be used: .*; nothing was changed/);
    expect(snapshot(f.od)).toEqual(before);
    // a drive root keeps its backslash ("C:\", never "C:")
    expect(script).toContain("if ($at.Length -gt $root.Length) { $at = $at.TrimEnd([char]92) }");
  });

  it("writes nothing for an empty VJster settings file", () => {
    const f = fixture();
    writeFileSync(join(f.od, "settings", `${VJSTER_PLUGIN_ID}.sdPlugin.json`), "{}");
    rmSync(join(f.od, "settings", `${OLD}.sdPlugin.json`));
    const r = run(f);
    expect(r.code).toBe(0);
    expect(r.lines).toContain(`SETTINGS skipped ${VJSTER_PLUGIN_ID}: its settings file is empty`);
    expect(existsSync(join(f.od, "settings", `${NEW_FOLDER}.json`))).toBe(false);
  });

  it("changes nothing when the current plugin lacks one of VJster's actions", () => {
    const f = fixture();
    const manifest = readJson(join(f.newPlugin, "manifest.json"));
    manifest.Actions = manifest.Actions.filter((a: Json) => a.UUID !== `${SUITE_PLUGIN_ID}.vjster-quality-preset`);
    writeFileSync(join(f.newPlugin, "manifest.json"), JSON.stringify(manifest));
    const r = run(f);
    expect(r.lines).toContain(`BLOCKED ${VJSTER_PLUGIN_ID} the current plugin has no ${SUITE_PLUGIN_ID}.vjster-quality-preset`);
    expect(readJson(join(f.od, "profiles", "sd-ABC", "Default.json")).sliders[0].action.uuid).toBe(`${VJSTER_PLUGIN_ID}.speed`);
  });
});
