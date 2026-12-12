// SPDX-License-Identifier: GPL-2.0-or-later
// Fadester Companion's T-bar through Midi Fadester (the T-bar design v7, sections 4.2 and 6; build checklist K7, X1, X3, X7):
// the source checks that go with the bridge's and the Mac host's self-tests (tourbox/tests/VendorTbarSelfTests.cs,
// Program.CheckTbarRoute, HostSelfTests.CheckTbarRoute). One way in: on the Midi Fadester route and with the T-bar off,
// SetTBarPosition and Studio Mode off are refused in one place, StudioFader's own rpc, wrapped in its constructor.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = join(__dirname, "..");
const read = (file: string): string => readFileSync(join(ROOT, file), "utf8").replace(/\r\n/g, "\n");

/** The body of a C# method (from its signature to the brace that closes it). */
function body(source: string, signature: string): string {
  const start = source.indexOf(signature);
  expect(start, signature).toBeGreaterThan(-1);
  const open = source.indexOf("{", start + signature.length - 1);
  let depth = 0;
  for (let i = open; i < source.length; i++) {
    if (source[i] === "{") depth++;
    else if (source[i] === "}" && --depth === 0) return source.slice(start, i + 1);
  }
  throw new Error("unterminated " + signature);
}

describe("Companion T-bar route", () => {
  const fader = read("tourbox/bridge/StudioFader.cs");
  const vendor = read("tourbox/bridge/VendorTBar.cs");

  it("refuses SetTBarPosition and Studio Mode off in one place, StudioFader's own rpc (K7)", () => {
    const guard = fader.slice(fader.indexOf("static Func<string, JsonObject?, Task<JsonObject>> OneWayIn("));
    const guardBody = guard.slice(0, guard.indexOf(";\n") + 1);
    expect(guardBody).toContain('name == "SetTBarPosition"');
    // Studio Mode passes only when explicitly turned on (Sonnet review r1).
    expect(guardBody).toMatch(/name == "SetStudioModeEnabled" && !\(data\?\["studioModeEnabled"\] is JsonValue on && on\.TryGetValue\(out bool enabled\) && enabled\)/);
    expect(guardBody).toContain("ObsCall.NotSent(");
    // Wrapped in the constructor whenever the route is not today's path, and the field is all the fader sends through.
    expect(fader).toContain("this.rpc = route == TbarRoute.Today ? rpc : OneWayIn(rpc);");
    expect(fader.match(/\binner\(/g)?.length).toBe(1);
  });

  it("writes on this route only through Midi Fadester's requests (K11 to K19)", () => {
    for (const method of ["private async Task WriteVendorAsync(", "private async Task<bool> CloseByNameAsync("]) {
      const code = body(fader, method);
      expect(code, method).not.toMatch(/SetTBarPosition|SetStudioModeEnabled|SetCurrentProgramScene|\brpc\(/);
    }
    expect(body(fader, "private async Task WritePositionAsync(")).toMatch(/if \(vendor != null\) \{ await WriteVendorAsync\(value, release\); return; \}/);
    // The closer replaces the old decision code on this route (K17).
    expect(body(fader, "private async Task<bool> CloseRememberedInnerAsync(")).toContain("if (vendor != null) return await CloseByNameAsync(");
    expect(body(fader, "private async Task<bool> CloseRememberedCoreAsync(")).toContain("if (closed && closing != null) EndedOwn(closing);");
    expect(body(fader, "private async Task<bool> CloseRestoredAsync(")).toContain("return await CloseByNameAsync(");
    expect(body(fader, "private async Task RecoverLostNativeThrowAsync(")).toContain("await CloseByNameAsync(keep, finish)");
  });

  it("calls Midi Fadester without holding the connection open, and never OBS's T-bar requests (K1)", () => {
    expect(vendor).toContain('CallKeepingConnection("CallVendorRequest", envelope, ms, holdOpen: null)');
    expect(vendor).not.toMatch(/SetTBarPosition|SetStudioModeEnabled/);
    expect(vendor).toMatch(/MoveWaitMs = 700, ReadWaitMs = 1000, HelloWaitMs = 1000/);
  });

  it("builds VendorTBar into every project that builds StudioFader (X1)", () => {
    for (const project of ["tourbox/macos/host/FadesterMacHost.csproj", "tourbox/macos/bridge/FadesterMixHost.csproj", "tourbox/tests/portable/FadesterCoreChecks.csproj"]) {
      const text = read(project);
      expect(text, project).toMatch(/VendorTBar\.cs/);
      expect(text, project).toMatch(/VendorTbarSelfTests\.cs/);
    }
    expect(read("tourbox/bridge/FadesterCompanionBridge.csproj")).toMatch(/VendorTbarSelfTests\.cs/);
  });

  it("sets the route up before the desk, and starts the slider helper on today's path only (K2, K4, X2, X3)", () => {
    const program = read("tourbox/bridge/Program.cs");
    const listen = body(program, "private static async Task Listen(");
    const setUp = listen.indexOf("await SetUpTbarAsync(");
    expect(setUp).toBeGreaterThan(-1);
    expect(listen.indexOf("ConnectionDesk(")).toBeGreaterThan(setUp);
    expect(listen).toContain("using var native = tbar.Route == TbarRoute.Today ? helper ?? new NativeTBar(cfg.Port) : null;");
    const mac = read("tourbox/macos/host/Program.cs");
    const session = body(mac, "static async Task<bool> RunSession(");
    expect(session.indexOf("await PrepareTbarAsync(")).toBeGreaterThan(-1);
    expect(session).not.toContain("await tbar.LookAsync()");
    expect(session.indexOf("new HostSession(")).toBeGreaterThan(session.indexOf("await PrepareTbarAsync("));
    // Today's path looks at the helper; without one (the Mac App Store edition) today's path is never decided, so
    // look is only called when it was given.
    const prepare = body(mac, "internal static async Task<(HostTbar Tbar, string? Blocked)> PrepareTbarAsync(");
    const look = prepare.indexOf("decision.Route == TbarRoute.Today ? await look!() : null");
    expect(look).toBeGreaterThan(-1);
    expect(prepare.indexOf("if (!helper) decision = TbarSignIn.WithoutHelper(decision);")).toBeGreaterThan(-1);
    expect(prepare.indexOf("if (!helper) decision = TbarSignIn.WithoutHelper(decision);")).toBeLessThan(look);
  });

  it("sends SetTBarPosition and Studio Mode off nowhere else in the Companion (K7, agy review r1, 13)", () => {
    const files: string[] = [];
    const walk = (dir: string): void => {
      for (const entry of readdirSync(join(ROOT, dir), { withFileTypes: true })) {
        const rel = dir + "/" + entry.name;
        if (entry.isDirectory()) { if (!["bin", "obj", "tests"].includes(entry.name)) walk(rel); }
        else if (entry.name.endsWith(".cs") && !entry.name.endsWith("SelfTests.cs")) files.push(rel);
      }
    };
    walk("tourbox/bridge"); walk("tourbox/macos");
    expect(files.length).toBeGreaterThan(10);
    for (const file of files) {
      if (file.endsWith("/StudioFader.cs")) continue;
      const lines = read(file).split("\n");
      let method = "", type = "";
      lines.forEach((line, i) => {
        const declared = /^(?:(?:internal|public|static|sealed)\s+)*class (\w+)/.exec(line);
        if (declared) type = declared[1]!;
        // A self-test class in a production file (PresenceSelfTests in Presence.cs) drives today's path on purpose.
        if (type.endsWith("SelfTests")) return;
        const signature = /^ {4}(?:(?:private|internal|public|static|async)\s+)+[\w<>?,\s()[\]]+?\b(\w+)\(/.exec(line);
        if (signature) method = signature[1]!;
        // Program.cs holds the bridge's self-tests (its Check... methods): they drive today's path on purpose.
        if (method.startsWith("Check")) return;
        // Sent: the literal as a request's name (a call's first argument); TransitionTrace only lists it, to read OBS's events.
        expect(line, `${file}:${i + 1}`).not.toMatch(/\(\s*"SetTBarPosition"/);
        if (/SetStudioModeEnabled/.test(line)) expect(line, `${file}:${i + 1}`).not.toMatch(/false|!enabled/);
      });
    }
  });

  it("wires the route, the identity, the endpoint and OBS's running transitions into each connection's desk (Sonnet review r1)", () => {
    const program = read("tourbox/bridge/Program.cs");
    expect(program).toContain("obs.TransitionEvent += running.OnEvent;");
    expect(program).toMatch(/tbar\.Backend is \{ \} backend \? traffic\.Wrap\(backend\) : null, tbar\.Identity, running\);/);
    expect(program).toContain('obsEndpoint: $"{cfg.Host}:{cfg.Port}"');
    expect(program).toContain('memory = TbarSignIn.ForObs(memory, identity, say, $"{cfg.Host}:{cfg.Port}");');
    expect(program).toContain("ObsConnection.Connect(cfg, stop.Token, transitionEvents: true, vendorEvents: true)");
    const mac = read("tourbox/macos/host/Program.cs");
    expect(mac).toContain("obs.TransitionEvent += running.OnEvent;");
    expect(mac).toMatch(/obsIdentity: route\.Identity, runningTransitions: running,/);
    expect(mac).toContain('carried = TbarSignIn.ForObs(carried, identity, log, $"{host}:{port}");');
    expect(mac.match(/ObsConnection\.Connect\(config, stop, transitionEvents: true, vendorEvents: true\)/g)?.length).toBe(2);
    const desk = read("tourbox/bridge/DeskActions.cs");
    expect(desk).toContain("ObsIdentity = obsIdentity, ObsEndpoint = obsEndpoint, Transitions = runningTransitions");
  });

  it("keeps the Mac host's automatic close-out off (X7)", () => {
    const session = read("tourbox/macos/host/HostSession.cs");
    expect(session).toMatch(/new DeskActions\(config, Call, nativeMove: Move, resume: resume, allowAutoCloseout: false/);
    expect(read("tourbox/macos/host/Program.cs")).not.toMatch(/allowAutoCloseout: true/);
  });
});
