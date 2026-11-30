// SPDX-License-Identifier: GPL-2.0-or-later
// Fadester Suite Setup: the leftovers setup may move aside (help everywhere and tidy, design v2, B1-B7, with the
// reviews of v2). The wizard cannot run here: these checks read the script; installer/tests/Test-Suite.ps1 runs the
// moves on CI with the test-only build (left-all, left-guards) and the release in a silent run (left-silent), and the
// workflow builds one mutation per guard.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { textWidth } from "../packages/streamdeck-fadester-shared/src/text-fit.js";

const root = join(__dirname, "..");
const read = (rel: string): string => readFileSync(join(root, rel), "utf8").replace(/^﻿/, "").replace(/\r\n/g, "\n");
const script = read("installer/FadesterSuite.iss");
function body(name: string): string {
  const start = script.search(new RegExp(`^(function|procedure) ${name}\\((?![^\\n]*forward;)`, "m"));
  expect(start, name).toBeGreaterThan(0);
  return script.slice(start, script.indexOf("\nend;\n", start));
}
const codes = ["de", "es", "fr", "it", "ja", "ko", "nl", "pt-BR", "ru", "tr", "zh-CN", "zh-TW"];
function message(code: string, key: string): string {
  const text = code === "en" ? script : read(`installer/lang/${code}.isl`);
  const match = new RegExp(`^${code === "en" ? "en\\." : ""}${key}=(.*)$`, "m").exec(text);
  expect(match, `${code} ${key}`).not.toBeNull();
  return match![1]!;
}
/** The script without the blocks only CI's builds compile (test-only and mutations). */
const release = script.replace(/#ifdef (LEFT_SILENT_TEST|BREAK_\w+)\n[\s\S]*?#endif\n/g, "");

describe("Suite Setup leftovers: one model, one place that moves", () => {
  it("has no tidy window, no tidy tasks and no pending blocker any more", () => {
    expect(script).not.toMatch(/TidyButton|TidyTexts|SetTidy|TidyIntro|tidyup|removevjster|finishsdremoval|SdPendingAsk|PendingButton|LayoutPending/);
  });

  it("moves with RenameFile only in MoveAsideOwnPlugin, never deletes a Stream Deck or OpenDeck folder but the recorded copy", () => {
    const renames = [...script.matchAll(/RenameFile\(/g)].map((m) => m.index!);
    const move = script.indexOf("function MoveAsideOwnPlugin(");
    const moveEnd = script.indexOf("\nend;\n", move);
    expect(renames.length).toBe(1);
    for (const at of renames) expect(at > move && at < moveEnd).toBe(true);
    // the uninstaller's DelTree: the recorded OpenDeck copy and the settings folder, nothing else
    expect([...script.matchAll(/DelTree\((\w+),/g)].map((m) => m[1]).sort()).toEqual(["UOpenDeck", "USettingsFolder"]);
    expect(script).not.toMatch(/DelTree\([^)]*(StreamDeckPluginsFolder|OpenDeckPlugins|\.uninstall|Moved aside)/);
    // MoveAsideOwnPlugin never trusts the old fail-open check
    expect(body("MoveAsideOwnPlugin")).not.toContain("ProcessRunning(");
  });

  it("builds the allow-list from constants and the person's own AppData only, never the live plugin", () => {
    const source = body("LeftSource");
    expect(release.slice(release.indexOf("function LeftSource("), release.indexOf("\nend;\n", release.indexOf("function LeftSource(")))).toMatch(
      /if LeftApp\(Id\) = LeftAppSd then Result := StreamDeckPluginsFolder\(\) \+ '\\' \+ LeftFolderName\(Id\)\s+else Result := OpenDeckPlugins\(''\) \+ '\\' \+ LeftFolderName\(Id\);\s*$/);
    expect(source).toContain("#ifdef LEFT_SILENT_TEST");
    expect(body("LeftFolderName")).toContain("if Id = LOldIdOd then Result := OldPluginFolder else Result := VjsterPluginFolder;");
    expect(script).toContain("VjsterPluginFolder = 'com.jbrick2070.vjster.sdPlugin';");
    expect(body("LeftAllowListed")).toContain("(CompareText(ExtractFileName(Source), OwnPluginFolder) <> 0)");
    expect(body("MoveAsideOwnPlugin").indexOf("LeftAllowListed(Id, Source)")).toBeGreaterThan(0);
  });

  it("never moves in a silent release run, and the test-only build runs only on CI", () => {
    const collect = release.slice(release.indexOf("procedure CollectLeftovers("), release.indexOf("\nend;\n", release.indexOf("procedure CollectLeftovers(")));
    expect(collect).toContain("Interactive := not WizardSilent();");
    expect(collect).not.toMatch(/Interactive := True/);
    expect(collect).toContain("Log('LEFT-SKIPPED: ' + LeftMarker(Id) + ': silent (a silent run never moves folders).');");
    expect(body("InitializeSetup")).toMatch(/#ifdef LEFT_SILENT_TEST\n\s+if GetEnv\('CI'\) <> 'true' then\s+begin[\s\S]*?Result := False;/);
    // every CI switch is read only inside a test-only block
    for (const m of script.matchAll(/'\/LEFTTEST[A-Z]+'/g)) {
      const before = script.slice(0, m.index!);
      expect(before.lastIndexOf("#ifdef LEFT_SILENT_TEST"), m[0]).toBeGreaterThan(before.lastIndexOf("#endif"));
    }
    expect(release).not.toMatch(/LEFTTEST/);
  });

  it("fails safe on the app's state, on links and on whose folders they are", () => {
    const state = body("ProcessState");
    expect(state).toMatch(/begin\s+Result := -1;\s+try/);
    expect(state).toMatch(/except[\s\S]*?Result := -1;/);
    expect(state).toContain("if Found.Count > 0 then Result := 1 else Result := 0;");
    const move = body("MoveAsideOwnPlugin");
    // the app closed (only 0), checked again right before the rename
    expect(move.match(/if ProcessState\(LeftAppExe\(Id\)\) <> 0 then/g)?.length).toBe(2);
    expect(move.lastIndexOf("ProcessState(LeftAppExe(Id))")).toBeLessThan(move.indexOf("RenameFile(Source, Dest)"));
    // links: every folder from the source and the backup up to the profile folder, by its own attributes
    expect(move).toContain("if not PathChainSafe(Source, Profile, False) or not PathChainSafe(Root, Profile, True) then");
    const chain = body("PathChainSafe");
    expect(chain).toContain("A := GetFileAttributesW(Path);");
    expect(chain).toContain("if (A and ReparsePoint) <> 0 then");
    expect(chain).toContain("if CompareText(Path, Stop) = 0 then");
    expect(chain).toContain("Path := ExtractFileDir(Path);");
    expect(script).toContain("external 'GetFileAttributesW@kernel32.dll stdcall';");
    // the person: the desktop's owner, with a profile folder in the system's list; the folders inside that profile
    expect(release.slice(release.indexOf("function LeftUserKnown("), release.indexOf("\nend;\n", release.indexOf("function LeftUserKnown(")))).toContain(
      "Result := SignedInByDesktop and (SignedInSid <> '') and (ProfileFolder(SignedInSid) <> '');");
    expect(move).toContain("Profile + '\\AppData\\Roaming\\'");
    expect(move).toContain("Profile + '\\AppData\\Local\\'");
    expect(body("FindSignedInUser")).toMatch(/SignedInSid := Owner;\s+SignedInByDesktop := True;/);
  });

  it("counts every use in the layouts, and calls anything it could not look at unknown", () => {
    const count = body("CountRefsIn");
    expect(count).toContain("if Depth > 8 then");
    expect(count).toContain("if Files > 5000 then");
    expect(count).toMatch(/if \(Found\.Attributes and ReparsePoint\) <> 0 then\s+begin[\s\S]*?Stop := True;/);
    expect(count).toContain("Count := Count + StringChangeEx(Text, Needle, '', True);");
    expect(count).toMatch(/if not LoadStringFromFile\(Folder \+ '\\' \+ Name, Raw\) then\s+begin[\s\S]*?Stop := True;/);
    const refs = body("ProfileRefs");
    expect(refs).toContain("Root + '\\ProfilesV3'");
    expect(refs).toContain("Root + '\\ProfilesV2'");
    expect(refs).toContain("UserAppData() + '\\opendeck\\profiles'");
    expect(body("LeftNeedle")).toContain("'\"com.jbrick2070.fadester-for-obs.'");
    expect(body("LeftNeedle")).toContain("'\"com.jbrick2070.vjster.'");
    // ticked only after a complete scan found nothing; the person's own tick stands
    expect(body("CollectLeftovers")).toContain("if not LeftUserSet[Id] then LeftTicked[Id] := Known and (Refs = 0) and not LeftNoCheck[Id];");
    // the layouts again right before the move: nothing new may use it since the line was shown
    const move = body("MoveAsideOwnPlugin");
    expect(move).toContain("Known := ProfileRefs(LeftApp(Id), LeftNeedle(Id), Refs);");
    expect(move).toContain("if (LeftKnown[Id] and not Known) or (LeftKnown[Id] and Known and (Refs > LeftRefs[Id])) then");
    // setup never writes a profile
    expect(script).not.toMatch(/SaveStringToFile\([^)]*[Pp]rofiles/);
  });

  it("moves to a dated backup that is never overwritten, checks the move, records it, and cleans up only what it made", () => {
    const move = body("MoveAsideOwnPlugin");
    expect(move).toContain("Base := Root + '\\' + LeftStamp + '\\StreamDeck\\' + LeftFolderName(Id)");
    expect(move).toContain("Base := Root + '\\' + LeftStamp + '\\OpenDeck\\' + LeftFolderName(Id)");
    expect(move).toContain("Dest := Base + ' (' + IntToStr(I) + ')';");
    expect(move).toContain("ForceDirectories(ExtractFileDir(Dest))");
    expect(move).toContain("for I := 0 to GetArrayLength(Made) - 1 do RemoveDir(Made[I]);");
    expect(move).toContain("if DirExists(Source) or not DirExists(Dest) or (HadManifest and not FileExists(Dest + '\\manifest.json')) then");
    // UTF-8, so a profile folder with letters outside the ANSI code page is recorded as it is (Sonnet review 1)
    expect(move).toContain("SaveStringsToUTF8File(Root + '\\moved.txt', Lines, True)");
    expect(script).not.toMatch(/SaveStringToFile\([^)]*moved\.txt/);
    for (const marker of ["LEFT-MOVED: ", "LEFT-MOVE-FAILED: ", "LEFT-SKIPPED: "]) expect(move).toContain(marker);
    expect(body("MovedAsideRoot")).toContain("Result := SignedInLocalAppData + '\\Fadester Suite\\Moved aside';");
  });

  it("asks to close an app only for the lines that are ticked, with Try again and Install without removing", () => {
    const ask = body("LeftAppsClosed");
    expect(ask).toContain("if LeftOffered[Id] and LeftTicked[Id] and not ((LeftApp(Id) = LeftAppOd) and OdGuarded) then");
    expect(ask).toMatch(/if State = -1 then\s+begin\s+LeftTicked\[Id\] := False;\s+LeftUserSet\[Id\] := True;\s+LeftNoCheck\[Id\] := True;/);
    expect(body("LeftAppsAsk")).toContain("Again.ModalResult := mrRetry;");
    expect(body("LeftAppsAsk")).toContain("Without.ModalResult := mrIgnore;");
    expect(body("NextButtonClick")).toMatch(/if \(CurPageID = wpSelectComponents\) and not WizardSilent\(\) then\s+if not LeftAppsClosed\(\) then/);
    // setup never closes them: no process is ended anywhere in Suite Setup
    expect(script).not.toMatch(/taskkill|Terminate\(|TerminateProcess/i);
  });

  // Sonnet review round 1 on the build.
  it("checks OpenDeck at install and uninstall the fail-safe way, and scans the layouts once per offered line", () => {
    expect(body("PrepareToInstall")).toContain("Running := OpenDeckChosen() and (OpenDeckDecide() = 1) and (ProcessState('opendeck.exe') <> 0);");
    expect(body("UninstallPreflight")).toContain("OpenDeckHolds := UOpenDeckSelected and (ProcessState('opendeck.exe') <> 0);");
    const collect = body("CollectLeftovers");
    expect(collect).toMatch(/if LeftScanned\[Id\] then\s+begin\s+Known := LeftKnown\[Id\];\s+Refs := LeftRefs\[Id\];/);
    expect(collect.match(/ProfileRefs\(/g)?.length).toBe(1);
    // a line that stops being offered is scanned afresh when it comes back
    expect(collect.match(/LeftScanned\[Id\] := False;/g)?.length).toBe(3);
    // the move still scans right before it moves
    expect(body("MoveAsideOwnPlugin")).toContain("Known := ProfileRefs(LeftApp(Id), LeftNeedle(Id), Refs);");
  });

  it("knows the desktop's owner only when every Explorer of the session agrees, and deletes settings only for that person", () => {
    const owner = body("DesktopOwnerSid");
    expect(owner).toContain("for I := 0 to Found.Count - 1 do");
    expect(owner).toMatch(/else if CompareText\(Result, Sid\) <> 0 then\s+begin\s+Result := '';/);
    expect(owner).not.toContain("ItemIndex(0)");
    expect(body("RecordPerson")).toContain("RegWriteStringValue(HKLM64, OwnerKey, 'InstallerByDesktop', YesNo(SignedInByDesktop and (SignedInSid <> '')));");
    const atDesk = body("RecordedPersonAtDesktop");
    // a record that says the person was guessed is refused; a 1.5.x record without the flag needs the match below
    expect(atDesk).toContain("if (URecordSid = '') or RecordSays('InstallerByDesktop', 'no') then Exit;");
    expect(atDesk).toContain("Result := CompareText(DesktopOwnerSid(Session), URecordSid) = 0;");
    expect(body("LoadUninstallPlan")).toMatch(/\(not UInstalled\[PCo\] or \(UExe\[PCo\] <> ''\)\) and\s+RecordedPersonAtDesktop\(\);/);
    expect(body("SettingsDeleteAllowed")).toContain("else if not RecordedPersonAtDesktop() then");
    // Help in the uninstall windows: an elevated desktop (UAC off, the built-in Administrator) gets the address
    expect(body("OpenUrlUnelevated").indexOf("if DesktopRunsElevated(Me) then")).toBeLessThan(body("OpenUrlUnelevated").indexOf("Exec(ExpandConstant('{win}\\explorer.exe')"));
    const elevated = body("DesktopRunsElevated");
    expect(elevated).toContain("'EnableLUA'");
    expect(elevated).toContain("'FilterAdministratorToken'");
    expect(elevated).toContain("(Copy(Sid, Length(Sid) - 3, 4) = '-500')");
  });

  it("says 1 place in the singular and more places in the plural", () => {
    const reason = body("LeftReason");
    expect(reason).toContain("else if LeftRefs[Id] = 1 then Result := CustomMessage('LeftWhyKeysOne')");
    expect(reason).toContain("else if LeftRefs[Id] > 1 then Result := FmtMessage(CustomMessage('LeftWhyKeys'), [IntToStr(LeftRefs[Id])]);");
    expect(message("en", "LeftWhyKeysOne")).toBe("1 place in your layouts uses it: its key would show a question mark.");
    expect(message("en", "LeftWhyKeys")).toBe("%1 places in your layouts use it: their keys would show a question mark.");
    for (const code of codes) expect(message(code, "LeftWhyKeysOne"), code).not.toContain("%1");
  });

  // agy review round 1 on the build.
  it("fails closed on a path: only a missing tail counts as missing, never an access error or the profile folder", () => {
    const chain = body("PathChainSafe");
    expect(chain).toContain("Err := DLLGetLastError();");
    expect(chain).toContain("else if not AllowMissing or SeenExisting or (CompareText(Path, Stop) = 0) or ((Err <> 2) and (Err <> 3)) then");
    expect(chain).toMatch(/if A <> InvalidAttributes then\s+begin\s+SeenExisting := True;/);
  });

  it("writes the OpenDeck copy only for a person known for sure, and removes only the recorded copy with its own token", () => {
    const write = body("OpenDeckWriteSafe");
    // without the desktop's owner: only a silent run as a person (not SYSTEM), Windows answering, no other account
    expect(write).toMatch(/Accounts := SessionAccounts\(\);\s+if not SignedInByDesktop and \(not WizardSilent\(\) or NoPersonToCheck\(\) or \(Accounts < 0\) or \(Accounts > 1\) or/);
    expect(body("SessionAccounts")).toMatch(/begin\s+Result := -1;[\s\S]*?if not RegGetSubkeyNames\(HKEY_USERS, '', Names\) then Exit;\s+Result := 0;/);
    // the comment that says so sits right above the function it describes
    const at = script.indexOf("function OpenDeckWriteSafe(): Boolean;\nvar");
    expect(script.slice(at - 400, at)).toContain("The OpenDeck copy is written only where it is safe");
    const remove = body("OpenDeckRemoveSafe");
    expect(remove).toContain("(CompareText(UOpenDeck, URecordAppData + '\\opendeck\\plugins\\' + OwnPluginFolder) = 0)");
    expect(remove).toContain("(UOpenDeckToken <> '') and (OpenDeckMarkerToken(UOpenDeck) = UOpenDeckToken)");
    expect(body("LoadUninstallPlan")).toMatch(/UOpenDeck := Recorded;\s+UOpenDeckToken := Token;/);
  });

  it("stays on the choose page once when a line was unticked because its app could not be checked, and keeps only the person's own ticks", () => {
    const ask = body("LeftAppsClosed");
    expect(ask).toMatch(/if NoCheck then\s+begin[\s\S]*?Result := False;/);
    expect(body("LeftListClickCheck")).toContain("(LeftList.Checked[I] <> LeftTicked[LeftRowId[I]])");
    expect(body("CollectLeftovers").match(/LeftScanned\[Id\] := False;\s+LeftUserSet\[Id\] := False;\s+LeftNoCheck\[Id\] := False;/g)?.length).toBe(3);
    // the "could not check" reason goes when the app can be checked again, and every way out of the ask shows it
    expect(ask).toMatch(/else\s+begin\s+\{[^}]*\}\s+LeftNoCheck\[Id\] := False;/);
    expect(ask.match(/if NoCheck then\s+begin[\s\S]*?Result := False;/g)?.length).toBe(2);
    expect(ask).toMatch(/Log\('LEFT-ASK: closed; the choose page stays\.'\);\s+FillLeftList\(\);\s+LayoutLeftovers\(\);/);
  });

  it("updates the lines when a tick changes, with the mouse or the space bar", () => {
    expect(body("BuildChoosePage")).toContain("List.OnClickCheck := @ComponentsListClickCheck;");
    expect(body("BuildChoosePage")).toContain("OpenDeckBox.OnClick := @OpenDeckBoxClick;");
    expect(body("BuildChoosePage")).toContain("LeftList.OnClickCheck := @LeftListClickCheck;");
    expect(body("RefreshLeftovers")).toMatch(/CollectLeftovers\(\);\s+FillLeftList\(\);\s+LayoutLeftovers\(\);/);
    expect(body("FillLeftList")).toContain("I := LeftList.AddGroup(Reason, '', 1, nil);");
  });

  it("has every line's caption, step, reason and finish sentence in all 13 languages, one row long", () => {
    // Inno Setup's components page at WizardSizePercent=130: the list is about 540 px wide at 100 % (the same share of
    // the page at 150 and 200 %), its text 9 pt Segoe UI (12 px), a tick box and its gap about 20 px; a reason row is
    // indented one level more. A long translation is shortened rather than wrapped.
    for (const code of ["en", ...codes]) {
      for (const key of ["LeftVjsterSd", "LeftVjsterOd", "LeftOldIdOd"]) {
        const text = message(code, key);
        expect(textWidth(text, 12) + 20, `${code} ${key}: ${text}`).toBeLessThanOrEqual(530);
      }
      for (const key of ["LeftWhyKeys", "LeftWhyKeysOne", "LeftWhyUnknown", "LeftWhyNoCheck", "LeftSdPendingInfo"]) {
        // each with what really fills %1: a count for LeftWhyKeys, an app's name for LeftWhyNoCheck (agy review 1, 10)
        const text = message(code, key).replace("%1", key === "LeftWhyKeys" ? "214" : "Stream Deck");
        expect(textWidth(text, 12) + 40, `${code} ${key}: ${text}`).toBeLessThanOrEqual(540);
      }
      for (const key of ["LeftStepVjsterSd", "LeftStepVjsterOd", "LeftStepOldIdOd", "FinVjsterLeft", "FinOldIdOdLeft", "FinSdPending", "FinOldExt", "FinBothIds", "FinOldIdSd", "LeftAppsOpenSd", "LeftAppsOpenOd", "LeftDetailVjster", "LeftDetailOldIdOd"]) {
        expect(message(code, key).trim(), `${code} ${key}`).not.toBe("");
      }
    }
  });
});
