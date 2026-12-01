// SPDX-License-Identifier: GPL-2.0-or-later
// Fadester Suite Setup's one choose page ticks its components from what the PC has (the pre-tick policy written at
// the top of installer/FadesterSuite.iss and in installer/README.md). The rules that matter most: a choice already
// made (a silent run, /COMPONENTS, /TYPE, /LOADINF) is never changed; every other run works it out again from what
// is there now; nothing is hidden, and only the two guards grey a line. The wizard itself cannot run here (it
// installs into Program Files), so these checks read the script; installer/README.md lists the hand test.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

// CI's Windows runner checks files out with CRLF.
const script = readFileSync(join(__dirname, "..", "installer", "FadesterSuite.iss"), "utf8").replace(/\r\n/g, "\n");
/** The body of one Pascal function or procedure of the script. */
function body(name: string): string {
  const start = script.search(new RegExp(`^(function|procedure) ${name}\\(`, "m"));
  expect(start, name).toBeGreaterThan(0);
  const end = script.indexOf("\nend;\n", start);
  return script.slice(start, end);
}

describe("Suite Setup: components start ticked from what this PC has", () => {
  it("leaves a choice that is already made alone, and works it out again on every other run", () => {
    const made = body("ChoiceAlreadyMade");
    for (const sign of ["WizardSilent()", "SwitchGiven('/COMPONENTS')", "SwitchGiven('/TYPE')", "SwitchGiven('/LOADINF')"]) expect(made).toContain(sign);
    // a PC where Suite Setup ran before no longer keeps the old choice: the ticks are worked out again
    expect(made).not.toContain("SuiteAppId");
    const page = body("BuildChoosePage");
    expect(page.indexOf("if ChoiceAlreadyMade() then")).toBeGreaterThan(0);
    expect(page.indexOf("if ChoiceAlreadyMade() then")).toBeLessThan(page.indexOf("WizardSelectComponents(Wanted)"));
    // the opendeck task is never taken from an earlier run behind the person's back
    expect(script).toContain("UsePreviousTasks=no");
    // a silent run with no switches installs every part: an earlier run's type and components are not reused
    expect(script).toMatch(/^#ifndef BREAK_SETUPTYPE_GUARD\nUsePreviousSetupType=no\n#endif$/m);
    // and a broken-guard run in the workflow proves silent-default-all-parts catches its loss
    const workflow = readFileSync(join(__dirname, "..", ".github", "workflows", "suite-installer.yml"), "utf8").replace(/\r\n/g, "\n");
    expect(workflow).toContain("- { test: silent-default-all-parts, guard: SETUPTYPE, expect: 'it installs Midi Fadester although the first run left it out' }");
    // a /LOADINF file that names OpenDeck brings its newer-copy note to the page too
    expect(body("InitializeWizard")).toContain("if OpenDeckProgramPresent() or OpenDeckNamedOnCommandLine() or LoadInfNamesOpenDeck() then OpenDeckDecide();");
  });

  it("ticks a part from its installed version: older ticked, same and newer unticked, missing by what it is for", () => {
    const row = body("DecideInstalledRow");
    expect(row).toMatch(/if Have = '' then[\s\S]*if FoundFor then[\s\S]*CustomMessage\('RowNew'\)[\s\S]*RowTicks\[Row\] := True;/);
    expect(row).toMatch(/if Cmp < 0 then\s+begin\s+RowCaptions\[Row\] := FmtMessage\(CustomMessage\('RowUpdate'\), \[Title, Have\]\);\s+RowTicks\[Row\] := True;/);
    expect(row).toMatch(/else if Cmp = 0 then\s+begin\s+RowCaptions\[Row\] := FmtMessage\(CustomMessage\('RowSame'\), \[Title\]\);\s+RowTicks\[Row\] := False;/);
    expect(row).toMatch(/CustomMessage\('RowNewer'\), \[Title, Have\]\);\s+RowTicks\[Row\] := False;/);
    const rows = body("DecideRows");
    // what each part is for
    expect(rows).toContain("HasObs := ObsPresent();");
    expect(rows).toContain("HasDeck := StreamDeckAppPresent();");
    expect(rows).toContain("HasController := TourBoxConsolePresent() or GamepadConnected();");
    expect(rows).toContain("HasObs, CustomMessage('RowNoObs'), CustomMessage('NoteNoObs'));");
    expect(rows).toContain("HasController, CustomMessage('RowNoController'), CustomMessage('NoteNoController'));");
    // a clean PC: everything ticked, and the page says why
    expect(rows).toMatch(/if not AnythingFound then\s+begin\s+HasObs := True;\s+HasDeck := True;\s+HasController := True;/);
    expect(rows).toContain("CustomMessage('NoteNothingFound')");
  });

  it("greys only the two guarded lines, and every other line stays tickable", () => {
    const rows = body("DecideRows");
    const disabled = [...rows.matchAll(/RowEnabled\[(Row\w+)\] := False;/g)].map((m) => m[1]);
    expect([...new Set(disabled)].sort()).toEqual(["RowCo", "RowSd"]);
    expect(rows).toMatch(/if Store then\s+begin[\s\S]*CustomMessage\('RowStore'\)[\s\S]*RowEnabled\[RowCo\] := False;/);
    // and when setup cannot tell whether the Store edition is there (Sonnet review 7), with its own reason
    expect(rows).toMatch(/else if StoreEditionUnknown\(\) then\s+begin[\s\S]*CustomMessage\('RowStoreUnknown'\)[\s\S]*RowEnabled\[RowCo\] := False;/);
    expect(rows).toMatch(/if StreamDeckOffer = 3 then\s+begin[\s\S]*CustomMessage\('RowOldId'\)[\s\S]*RowEnabled\[RowSd\] := False;/);
  });

  it("says the status in the line itself and explains it in a box under the list", () => {
    const page = body("BuildChoosePage");
    expect(page).toContain("List.ItemCaption[I] := RowCaptions[I];");
    expect(page).toContain("WizardForm.TypesCombo.Visible := False;");
    expect(page).toContain("DetailMemo.ReadOnly := True;");
    expect(page).toContain("DetailMemo.TabStop := True;");
    expect(page).toContain("List.OnClick := @ComponentsListClick;");
    // no status as a sub-item at the right (it overflowed and screen readers skip it)
    expect(script).not.toContain("ItemSubItem");
  });

  it("shows the OpenDeck line only for the OpenDeck program, and keeps /TASKS=\"opendeck\" working", () => {
    const page = body("BuildChoosePage");
    expect(page).toContain("Named := OpenDeckNamedOnCommandLine() or LoadInfNamesOpenDeck();");
    expect(body("OpenDeckLineShown")).toContain("Result := OpenDeckProgramPresent() or OpenDeckNamedOnCommandLine() or LoadInfNamesOpenDeck();");
    expect(script).toMatch(/^Name: "opendeck"; Description: "\{cm:TaskOpenDeck\}"; Check: OpenDeckLineShown$/m);
    // a choice already made stands: named ticks it, /COMPONENTS, /TYPE or a /LOADINF without it leaves it unticked
    expect(page).toMatch(/if Named then OpenDeckTicked := True\s+else if ChoiceAlreadyMade\(\) then OpenDeckTicked := False;/);
    expect(page).toContain("if OpenDeckTicked then WizardSelectComponents('opendeck') else WizardSelectComponents('!opendeck');");
    // ticked when OpenDeck has no Fadester for OBS yet or an older one
    expect(body("DecideOpenDeckLine")).toMatch(/if Have = '' then\s+Ticked := True\s+else if CompareVersions\(Have, '\{#SdVersion\}'\) < 0 then\s+begin[^]*?Ticked := True;/);
    expect(body("LoadInfNamesOpenDeck")).toContain("(CompareText(TrimText(Copy(Line, 1, P - 1)), 'Tasks') = 0) and ListNames(Copy(Line, P + 1, Length(Line)), 'opendeck')");
    const program = body("OpenDeckProgramPresent");
    for (const sign of ["OpenDeckEntryUnder(HKLM64, '')", "OpenDeckEntryUnder(HKCU, '')", "OpenDeckEntryUnder(HKEY_USERS, SignedInSid + '\\')",
      "'\\Programs\\OpenDeck\\opendeck.exe'", "{commonpf64}\\OpenDeck\\opendeck.exe", "(ProcessState('opendeck.exe') = 1)"]) {
      expect(program).toContain(sign);
    }
    // a settings folder alone does not count
    expect(program).not.toMatch(/Found := [^;]*DirExists\(UserAppData\(\) \+ '\\opendeck'\)/);
    expect(script).toMatch(/^Name: "opendeck"; Description: "\{cm:TaskOpenDeck\}"; Flags: unchecked$/m);
    const chosen = body("OpenDeckChosen");
    expect(chosen).toContain("Result := WizardIsTaskSelected('opendeck')");
    expect(chosen).toContain("Result := OpenDeckLineThere and WizardIsComponentSelected('opendeck');");
    // a silent run that names neither components nor tasks adds the copy when the program is found, as before
    expect(chosen).toContain("if not Result and SilentDefaultRun() and OpenDeckProgramPresent() then Result := True;");
    const silentDefault = body("SilentDefaultRun");
    for (const sign of ["not SwitchGiven('/COMPONENTS')", "not SwitchGiven('/TASKS')", "not SwitchGiven('/MERGETASKS')", "not SwitchGiven('/LOADINF')"]) expect(silentDefault).toContain(sign);
    // /TYPE=full is the default said out loud (the copy is added, as in 1.5.2); any other type is a choice
    expect(silentDefault).toContain("((CmdValue('/TYPE') = '') or (CompareText(CmdValue('/TYPE'), 'full') = 0))");
    expect(silentDefault).not.toContain("Pos('/TYPE=', Tail) = 0");
    // A switch's value is read argument by argument (ParamStr unquotes as Inno Setup does for its own switches), so
    // "/TYPE=full" and "/LOADINF=C:\My Folder\setup.inf" quoted as a whole read as when only the value is quoted.
    const cmdValue = body("CmdValue");
    expect(cmdValue).toContain("for I := 1 to ParamCount do");
    expect(cmdValue).toContain("Arg := ParamStr(I);");
    expect(cmdValue).not.toContain("GetCmdTail");
    expect(cmdValue).not.toContain("InQuote");
    // Whether a switch is there is read the same way, at the start of an argument, alone or with a value; no check
    // looks for a switch anywhere in the raw command line any more (GetCmdTail is only logged).
    const given = body("SwitchGiven");
    expect(given).toContain("Arg := ParamStr(I);");
    expect(given).toContain("(CompareText(Arg, Name) = 0) or (CompareText(Copy(Arg, 1, Length(Name) + 1), Name + '=') = 0)");
    // (the one Pos('/FADESTERUI', ...) left reads the uninstall entry's own command in the registry, not this run's)
    expect(script).not.toMatch(/Pos\('\/[A-Z]+=?', (Tail|Uppercase\(GetCmdTail\))\)/);
    expect(script.match(/Pos\('\/[A-Z]+=?', [^)]+\)/g)).toEqual(["Pos('/FADESTERUI', Uppercase(Command)"]);
    expect(script.match(/GetCmdTail/g)).toEqual(["GetCmdTail"]);
    expect((script.match(/if Result and SwitchGiven\('\/ALLOWDOWNGRADE'\) then/g) ?? []).length).toBe(2);
    expect(body("InitializeWizard")).toContain("YesNo(LoadInfNamesOpenDeck())");
    const ci = readFileSync(join(__dirname, "..", "installer", "tests", "Test-Suite.ps1"), "utf8");
    expect(ci).toContain("'cmdline-quoting' = { Test-CmdLineQuoting }");
    for (const form of ["'\"/TYPE=full\"'", "'\"/COMPONENTS=vjsterext,streamdeck\"'", "\"/LOADINF=`\"$inf`\"\"", "\"`\"/LOADINF=$inf`\"\""]) {
      expect(ci, form).toContain(form);
    }
    expect(ci).toContain("'inf folder'");
    expect(body("ShouldSkipPage")).toContain("Result := PageID = wpSelectTasks;");
  });

  it("looks before the page is built, and a missing XInput cannot stop setup", () => {
    const wizard = body("InitializeWizard");
    expect(wizard.indexOf("DecideRows();")).toBeGreaterThan(0);
    expect(wizard.indexOf("DecideRows();")).toBeLessThan(wizard.indexOf("BuildChoosePage();"));
    expect(script).toContain("external 'XInputGetState@xinput1_4.dll stdcall delayload';");
    expect(body("GamepadConnected")).toMatch(/try[\s\S]*except[\s\S]*Result := False;/);
  });

  it("writes the policy down where people read it", () => {
    const readme = readFileSync(join(__dirname, "..", "installer", "README.md"), "utf8");
    expect(readme).toContain("## What starts ticked");
    for (const phrase of ["A clean PC", "The same version installed", "A newer copy installed", "OpenDeck program found", "/TASKS=\"opendeck\""]) {
      expect(readme).toContain(phrase);
    }
    expect(script).toContain("; What starts ticked (the pre-tick policy; installer\\README.md says the same):");
  });
});
