// SPDX-License-Identifier: GPL-2.0-or-later
// Fadester Companion's stop has one time budget across the bridge, the panel and the installer (hand test 2026-11-27,
// finding 18, and its QA): the panel must wait longer than the bridge's worst case for a stop, the bridge's own bound
// must come after the panel has ended it, and --quit must wait longer than the panel. Read from the sources, so the
// numbers cannot drift apart again.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const read = (path: string): string => readFileSync(path, "utf8");
const bridge = read("tourbox/bridge/Program.cs");
const panel = read("tourbox/panel/FadesterTourBox.cs");
const obs = read("tourbox/bridge/ObsConnection.cs");

/** An integer constant `Name = 1_000` (or `Name=1000`) from a C# source. */
function constant(source: string, name: string): number {
  const match = new RegExp(`\\b${name}\\s*=\\s*([0-9_]+)\\b`).exec(source);
  expect(match, name).not.toBeNull();
  return Number(match![1].replace(/_/g, ""));
}

describe("Fadester Companion's stop budget", () => {
  const cancel = constant(bridge, "CancelCapMs");
  const settle = constant(bridge, "SettleCapMs");
  const link = constant(bridge, "LinkCapMs");
  const inFlight = constant(bridge, "InFlightMs");
  const bound = constant(bridge, "StopBoundMs");
  const quitWait = constant(panel, "QuitWaitMs");
  const endWait = constant(panel, "EndWaitMs");
  const helperWait = constant(panel, "QuitHelperWaitMs");
  const giveUp = constant(bridge, "GiveUpMs");
  const worst = inFlight + giveUp + cancel + settle + 2 * link;

  it("defines the leave and the worst case from the caps", () => {
    expect(bridge).toMatch(/LeaveCapMs = CancelCapMs \+ SettleCapMs \+ 2 \* LinkCapMs/);
    expect(bridge).toMatch(/StopWorstMs = InFlightMs \+ GiveUpMs \+ LeaveCapMs/);
    // One deadline from the stop (ConnectionStop), and the action given up past it lets go within GiveUpMs.
    expect(bridge).toMatch(/int remaining = conn\.RemainingMs\(inFlightMs\);/);
    expect(bridge).toMatch(/await Task\.WhenAny\(running, Task\.Delay\(GiveUpMs\)\);/);
  });

  it("lets the action under way finish: at least the longest transition a take waits out, plus OBS's request timeout", () => {
    // A take that changes the transition waits for OBS to show the selection, which OBS holds back while a transition
    // runs: up to the longest duration the Companion sets (DeskActions clamps every duration to 20000 ms).
    const desk = read("tourbox/bridge/DeskActions.cs");
    const longest = Math.max(...[...desk.matchAll(/Math\.Clamp\([^;]*?, 50, (\d+)\)/g)].map((m) => Number(m[1])));
    expect(longest).toBe(20000);
    expect(inFlight).toBeGreaterThanOrEqual(longest + 5000);
    // The timeout inside Call (each request), not the one Connect uses for the sign-in.
    const call = obs.slice(obs.indexOf("public async Task<JsonObject> Call("));
    const timeout = /timeout\.CancelAfter\(TimeSpan\.FromSeconds\((\d+)\)\)/.exec(call);
    expect(timeout).not.toBeNull();
    expect(inFlight).toBeGreaterThanOrEqual(Number(timeout![1]) * 1000);
  });

  it("covers the longest action's own bounds: the selection wait and the layer pick", () => {
    // At 0.6 s an OBS call (OBS slow, the budget's model): a take's selection wait plus its other ~30 calls, and a
    // Layer action's own pick (three reads and at most MaxLayerLooks size reads).
    const fader = read("tourbox/bridge/StudioFader.cs");
    const desk = read("tourbox/bridge/DeskActions.cs");
    const selectWait = constant(fader, "SelectWaitMs");
    const layerLooks = constant(desk, "MaxLayerLooks");
    // Per action: one allowance for its own selections and one for the put-backs of the operator's transition (a cut
    // waits up to three times), each reset when an action takes the fader's lock, and the default allowance is SelectWaitMs.
    // At least one look, then only while the allowance lasts.
    expect(fader).toMatch(/attempt < SelectPolls && \(attempt == 0 \|\| spent \+ \(long\)ElapsedMs\(waitedFrom\) < SelectBudgetMs\)/);
    expect(fader).toMatch(/long spent = putBack \? returnSpentMs : selectSpentMs;/);
    expect(fader).toMatch(/finally \{ if \(putBack\) returnSpentMs \+= \(long\)ElapsedMs\(waitedFrom\); else selectSpentMs \+= \(long\)ElapsedMs\(waitedFrom\); \}/);
    expect(fader).toMatch(/internal int SelectBudgetMs \{ get; init; \} = SelectWaitMs;/);
    const locks = (fader.match(/await serial\.WaitAsync\(\);/g) ?? []).length;
    expect(locks).toBeGreaterThan(0);
    expect((fader.match(/await serial\.WaitAsync\(\); selectSpentMs = 0; returnSpentMs = 0;/g) ?? []).length).toBe(locks);
    // Two allowances of SelectWaitMs (forward and put-back) plus the take's other ~30 calls.
    expect(desk).toMatch(/looks >= MaxLayerLooks/);
    expect(inFlight).toBeGreaterThanOrEqual(2 * selectWait + 30 * 600);
    expect(inFlight).toBeGreaterThanOrEqual((layerLooks + 3) * 600);
  });

  it("has the panel wait longer than the bridge's worst case, with a margin", () => {
    expect(quitWait).toBeGreaterThanOrEqual(worst + 2000);
  });

  it("lets the panel end the bridge before the bridge's own bound", () => {
    expect(bound).toBeGreaterThan(quitWait + endWait);
  });

  it("has the Mac panel wait as long as the Windows panel before it ends its host", () => {
    const mac = read("tourbox/macos/panel/HostController.swift");
    const seconds = (name: string): number => {
      const match = new RegExp(`static let ${name}: Double = (\\d+(?:\\.\\d+)?)`).exec(mac);
      expect(match, name).not.toBeNull();
      return Number(match![1]) * 1000;
    };
    expect(seconds("quitWaitSeconds")).toBe(quitWait);
    expect(seconds("endWaitSeconds")).toBe(endWait);
    expect(mac).toMatch(/asyncAfter\(deadline: \.now\(\) \+ HostController\.quitWaitSeconds\)/);
  });

  it("has --quit wait longer than the panel's whole quit", () => {
    expect(helperWait).toBeGreaterThan(quitWait + endWait);
  });
});
