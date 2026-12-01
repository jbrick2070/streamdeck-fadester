// SPDX-License-Identifier: GPL-2.0-or-later
// Fadester Suite Setup: the leftovers setup may move aside (help everywhere and tidy, design v2, B1-B7, with the
// reviews of v2; since hand test 2026-11-30, F5-F7, replaced during Install with no tick box). The wizard cannot run here: these checks read the script; installer/tests/Test-Suite.ps1 runs the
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
    expect(body("LeftFolderName")).toMatch(/if Id = LOldIdOd then Result := OldPluginFolder\s+else if Id = LSdPending then Result := OwnPluginFolder \+ '\.uninstall'\s+else if Id = LSdPendingOld then Result := OldPluginFolder \+ '\.uninstall'\s+else Result := VjsterPluginFolder;/);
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
    // the Stream Deck VJster plugin is replaced only after a complete scan found nothing (its layouts are never
    // written); no tick box decides it any more (hand test 2026-11-30, F5)
    const collect = body("CollectLeftovers");
    expect(collect).toContain("LeftOffered[Id] := Known and (Refs = 0);");
    expect(script).not.toMatch(/LeftTicked|LeftUserSet|LeftNoCheck/);
    // the layouts again right before the move, after the OpenDeck upgrade: nothing may use it any more, and a count
    // setup could not make keeps it (agy and Codex, upgrade design r1: never "more than the count shown")
    const move = body("MoveAsideOwnPlugin");
    expect(move).toContain("Known := ProfileRefs(LeftApp(Id), LeftNeedle(Id), Refs);");
    expect(move).toContain("if not Known or (Refs > 0) then");
    expect(move).not.toContain("LeftRefs[Id]");
    // setup writes no layout itself: only the OpenDeck upgrade's helper does, after its backup
    expect(script).not.toMatch(/SaveString\w*ToFile\([^)]*[Pp]rofiles/);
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

  // Hand test 2026-11-30, F5: no tick box and no question. With Stream Deck open (or setup unable to tell) the separate
  // VJster plugin stays, and the last page says to close Stream Deck and run setup again, as for OpenDeck and OD-B.
  it("never asks to close Stream Deck or OpenDeck: an app that is open is said on the last page, with Help", () => {
    expect(script).not.toMatch(/LeftAppsClosed|LeftAppsAsk|LeftAppsOpen(Sd|Od)|LeftTryAgain|LeftInstallWithout/);
    expect(body("NextButtonClick")).not.toMatch(/Result := False/);
    const move = body("MoveAsideOwnPlugin");
    expect(move.match(/if ProcessState\(LeftAppExe\(Id\)\) <> 0 then\s+begin\s+LeftAppOpen\[Id\] := True;/g)?.length).toBe(2);
    const summary = body("BuildSummary");
    expect(summary).toMatch(/if LeftStays\(LVjsterSd\) and LeftAppOpen\[LVjsterSd\] then\s+SetFinish\('FIN-VJSTER-SD-OPEN', CustomMessage\('FinVjsterSdRunning'\), 'old-vjster-plugin'\)\s+else if LeftStays\(LVjsterSd\) then\s+SetFinish\('FIN-VJSTER-SD', /);
    expect(message("en", "FinVjsterSdRunning")).toContain("Close Stream Deck and run setup again.");
    // true whether Stream Deck was open or setup could not tell (Sonnet review of 0401003, S4)
    expect(message("en", "FinVjsterSdRunning")).toContain("Stream Deck was open, or setup could not tell.");
    for (const code of codes) expect(message(code, "FinVjsterSdRunning"), code).toContain("Stream Deck");
    // the replacement runs for every offered Stream Deck leftover; nothing is "not ticked" any more
    expect(body("RunLeftoverMoves")).toContain("if (LeftApp(Id) = LeftAppSd) and LeftOffered[Id] then");
    expect(script).not.toContain(": not ticked.");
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
    // OpenDeck's layouts are not scanned for its line: it shows whenever an old copy is there
    expect(collect.indexOf("if LeftApp(Id) = LeftAppOd then")).toBeLessThan(collect.indexOf("ProfileRefs("));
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
    expect(body("LoadUninstallPlan")).toMatch(/USettingsOffered := \(not UninstallUnattended\(\) or TestStandsInForDesktop\(\)\) and OfferFolder and OfferStore and\s+\(RecordedPersonAtDesktop\(\) or TestStandsInForDesktop\(\)\);/);
    expect(body("SettingsDeleteAllowed")).toContain("else if not (RecordedPersonAtDesktop() or TestStandsInForDesktop()) then");
    // the stand-in is the test-only build's alone (CI suite-settings-store): a release build's is always False
    expect(body("TestStandsInForDesktop")).toMatch(/Result := False;\n#ifdef LEFT_SILENT_TEST\n\s+Result := SwitchGiven\('\/COTESTDELETECHECK'\);\n#endif/);
    // Help in the uninstall windows: an elevated desktop (UAC off, the built-in Administrator) gets the address
    // (HandToDesktop, shared with the Companion's setup: hand-to-desktop.iss) asks DesktopRunsElevated first
    const sharedCode = read("installer/hand-to-desktop.iss");
    const allowedAt = sharedCode.indexOf("function DesktopHandOffAllowed(");
    expect(sharedCode.indexOf("if DesktopRunsElevated(ProcessOwnerSid(GetCurrentProcessId())) then", allowedAt)).toBeGreaterThan(allowedAt);
    // shared with the Companion's setup (installer/hand-to-desktop.iss)
    const shared = read("installer/hand-to-desktop.iss");
    const elevated = shared.slice(shared.indexOf("function DesktopRunsElevated("), shared.indexOf("\nend;\n", shared.indexOf("function DesktopRunsElevated(")));
    expect(elevated).toContain("'EnableLUA'");
    expect(elevated).toContain("'FilterAdministratorToken'");
    expect(elevated).toContain("(Copy(Sid, Length(Sid) - 3, 4) = '-500')");
  });

  // Hand test 2026-11-30, F1: "assume they want to upgrade"; F5: "not have some weird checkbox". The leftover lines
  // and their reason rows are gone in all 13 languages: the explanation box says beforehand what Install replaces.
  it("has no leftover lines, no reason rows and no Remove wording: the explanation box says what Install replaces", () => {
    for (const key of ["LeftWhyKeysOne", "LeftWhyKeys", "LeftWhyUnknown", "LeftVjsterOd", "LeftOldIdOd", "LeftDetailOldIdOd", "LeftMovedLine", "LeftStepVjsterOd", "LeftStepOldIdOd", "LeftSdPendingInfo",
      "LeftVjsterSd", "LeftUpgradeOd", "LeftUpgradeOdVjster", "LeftWhyNoCheck", "LeftAppsOpenSd", "LeftTryAgain", "LeftInstallWithout"]) {
      expect(script, key).not.toMatch(new RegExp(`^en\\.${key}=|'${key}'`, "m"));
      for (const code of codes) expect(read(`installer/lang/${code}.isl`), `${code} ${key}`).not.toMatch(new RegExp(`^${key}=`, "m"));
    }
    expect(script).not.toMatch(/LeftList|LeftRowId|FillLeftList|LayoutLeftovers|LeftCaption|LeftReason|OdUpgradeTicked/);
    for (const key of ["LeftStepVjsterSd", "LeftStepUpgradeOd", "LeftDetailVjster", "LeftDetailUpgradeOd", "LeftDetailUpgradeOdVjster", "FinVjsterSdRunning"]) {
      expect(message("en", key), key).not.toMatch(/\bremov/i);
    }
    // the details describe what happens during Install, never a tick
    for (const key of ["LeftDetailVjster", "LeftDetailUpgradeOd", "LeftDetailUpgradeOdVjster"]) {
      expect(message("en", key), key).toContain("During Install, setup");
      expect(message("en", key), key).not.toContain("Ticked");
    }
    const detail = body("ShowDetail");
    expect(detail).toContain("if OpenDeckLineThere and (Row = RowOd) then");
    expect(detail).toMatch(/if \(Row = RowSd\) and \(GetArrayLength\(LeftOffered\) = LeftCount\) and LeftOffered\[LVjsterSd\] then\s+Text := Text \+ #13#10#13#10 \+ LeftDetail\(LVjsterSd\);/);
    expect(body("OpenDeckDetail")).toContain("if OdUpgradeOffered() then Result := Result + #13#10#13#10 + LeftDetail(LOldIdOd);");
    expect(message("en", "DoneUpgradeOdVjster")).toBe("Replaced the separate VJster plugin in OpenDeck — Fadester for OBS includes it.");
    for (const code of ["en", ...codes]) {
      for (const key of ["LeftDetailUpgradeOd", "LeftDetailUpgradeOdVjster", "DoneUpgradeOd"]) expect(message(code, key), `${code} ${key}`).toContain("%1");
      expect(message(code, "LeftDetailVjster"), code).toContain("%1");
      expect(message(code, "LeftDetailVjster"), code).toContain("%2");
    }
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

  // Codex review of 1.6.0, r1, 2: the elevated recursive copy writes into the folders already inside the plugin folder.
  it("checks every folder already inside the OpenDeck plugin folder for links before the copy, fails closed", () => {
    const write = body("OpenDeckWriteSafe");
    expect(write).toMatch(/else if not PathChainSafe\(OwnOpenDeckFolder\(\), Profile, True\) then[\s\S]*?else\s+begin[\s\S]*?Entries := 0;\s+if not TreeLinkFree\(OwnOpenDeckFolder\(\), 0, Entries\) then\s+begin\s+OpenDeckSafe := 2;/);
    // the copy itself is gated by it
    expect(body("OpenDeckCopyWanted")).toContain("OpenDeckWriteSafe()");
    expect(script).toContain('Source: "{#Stage}\\sdplugin\\*"; DestDir: "{code:OpenDeckPlugins}"; Check: OpenDeckCopyWanted;');
    const tree = release.slice(release.indexOf("function TreeLinkFree("), release.indexOf("\nend;\n", release.indexOf("function TreeLinkFree(")));
    // every entry: a link stops it; every folder is looked into; a folder that cannot be listed, too deep or too many: unknown
    expect(tree).toMatch(/else if \(Found\.Attributes and ReparsePoint\) <> 0 then\s+begin\s+Log\([^;]*\);\s+Stop := True;/);
    expect(tree).toContain("if not TreeLinkFree(Subs[I], Depth + 1, Entries) then Exit;");
    expect(tree).toMatch(/if not FindFirst\(Folder \+ '\\\*', Found\) then\s+begin\s+Log\([^;]*\);\s+Exit;/);
    expect(tree).toContain("if Depth > 16 then");
    expect(tree).toContain("if Entries > 20000 then");
    // only a plugin folder not there yet ("not found", never an access error) passes without a look
    expect(tree).toMatch(/if \(A = InvalidAttributes\) and \(\(Err = 2\) or \(Err = 3\)\) then\s+begin\s+Result := True;/);
    // CI's mutation build and the Windows case that must catch it
    expect(script.match(/#ifdef BREAK_OD_TREE_GUARD/g)).toHaveLength(1);
    expect(read(".github/workflows/suite-installer.yml")).toContain("{ guard: OD_TREE, defines: 'BREAK_OD_TREE_GUARD', test: opendeck-nested-junction, expect: 'nothing was written through the nested junction' }");
    const suite = read("installer/tests/Test-Suite.ps1");
    expect(suite).toContain("'opendeck-nested-junction' = { Test-OpenDeckNestedJunction }");
    expect(suite).toContain("mklink /J \"$(Join-Path $openDeckCopy 'imgs\\actions')\" \"$target\"");
    // decided again right before the copy, not kept from the choose page (agy QA of the r1 fixes, finding 5)
    expect(body("CurStepChanged")).toMatch(/if CurStep = ssInstall then\s+begin\s+\{[^}]*\}\s+CleanHandOffLinks\(\);\s+\{[^}]*\}\s+OpenDeckSafe := 0;\s+end/);
  });

  it("works out again what Install replaces when a tick changes, with the mouse or the space bar", () => {
    expect(body("BuildChoosePage")).toContain("List.OnClickCheck := @ComponentsListClickCheck;");
    expect(body("ComponentsListClickCheck")).toMatch(/RefreshLeftovers\(\);\s+ShowDetail\(WizardForm\.ComponentsList\.ItemIndex\);/);
    expect(body("RefreshLeftovers")).toContain("CollectLeftovers();");
    // and once more when Install is clicked, after the OpenDeck line became the opendeck task
    const next = body("NextButtonClick");
    expect(next.indexOf("WizardSelectTasks('opendeck')")).toBeLessThan(next.indexOf("CollectLeftovers();"));
  });

  // F6: the OpenDeck line is a line of the components list, right under Fadester for OBS (not a tick box below it).
  // Inno Setup's list is one row per component (a row without its component would break Inno Setup's own reading of
  // the list), so it is a component of its own, shown by its Check, in no type, and read only with the wizard on screen.
  it("puts Add Fadester for OBS to OpenDeck in the components list, right under Fadester for OBS", () => {
    expect(script).toMatch(/^Name: "streamdeck"; Description: "Fadester for OBS \{#SdVersion\}"; Types: full custom\n(;[^\n]*\n)*Name: "opendeck"; Description: "\{cm:TaskOpenDeck\}"; Check: OpenDeckLineShown$/m);
    expect(script).toContain("RowOd = 5;");
    expect(body("OpenDeckLineShown")).toContain("Result := OpenDeckProgramPresent() or OpenDeckNamedOnCommandLine() or LoadInfNamesOpenDeck();");
    const page = body("BuildChoosePage");
    // the list itself says whether the line is there (Sonnet review of 0401003, S1), not a second call of the Check
    expect(page).toContain("OpenDeckLineThere := List.Items.Count = RowCount + 1;");
    expect(page).toContain("if (List.Items.Count <> RowCount) and (List.Items.Count <> RowCount + 1) then");
    expect(page).not.toContain("OpenDeckLineShown()");
    expect(page).toContain("if OpenDeckLineThere then List.ItemCaption[RowOd] := OpenDeckCaption;");
    expect(page).not.toMatch(/AddCheckBox|TNewCheckBox|TNewCheckListBox\.Create/);
    // the same caption ends as the other lines, its version in three parts (F7)
    const line = body("DecideOpenDeckLine");
    expect(line).toContain("Caption := FmtMessage(CustomMessage('RowUpdate'), [CustomMessage('TaskOpenDeck'), ShownVersion(Have)]);");
    expect(line).toContain("Caption := FmtMessage(CustomMessage('RowSame'), [CustomMessage('TaskOpenDeck')])");
    expect(line).toContain("Caption := FmtMessage(CustomMessage('RowNewer'), [CustomMessage('TaskOpenDeck'), ShownVersion(Have)]);");
    // a silent run decides by the task, as before; the wizard by the line, which Install turns into the task
    const chosen = body("OpenDeckChosen");
    expect(chosen).toContain("if WizardSilent() or not ChooseReady then");
    expect(chosen).toContain("Result := OpenDeckLineThere and WizardIsComponentSelected('opendeck');");
    const next = body("NextButtonClick");
    expect(next).toContain("if OpenDeckChosen() then WizardSelectTasks('opendeck') else WizardSelectTasks('!opendeck');");
    // the log says whether the line and the task agree (S6)
    expect(next).toContain("YesNo(OpenDeckLineThere and WizardIsComponentSelected('opendeck')) + ', task ' + YesNo(WizardIsTaskSelected('opendeck'))");
    expect(script).not.toMatch(/OpenDeckBox/);
  });

  // Sonnet review of 0401003, S2: with the OpenDeck line hidden or unticked, the upgrade still runs (OpenDeck has this
  // setup's copy already), so the explanation box says it among the notes, whatever line is selected.
  it("says the OpenDeck upgrade beforehand among the notes while the OpenDeck line is hidden or unticked", () => {
    const detail = body("ShowDetail");
    expect(detail).toMatch(/if OdUpgradeOffered\(\) and not \(OpenDeckLineThere and WizardIsComponentSelected\('opendeck'\)\) and not \(OpenDeckLineThere and \(Row = RowOd\)\) then\s+begin[^]*?AllNotes := AllNotes \+ LeftDetail\(LOldIdOd\);/);
    expect(detail).toContain("DetailMemo.Text := CustomMessage('ChooseHint') + #13#10#13#10 + AllNotes");
  });

  // F7: "1.6.0.0" on the OpenDeck lines and their last-page sentence; every line shows three parts.
  it("shows a manifest's version in three parts, like every other line", () => {
    const shown = body("ShownVersion");
    expect(shown).toContain("if (Dots = 3) and (Copy(Version, Last, Length(Version)) = '.0') then Result := Copy(Version, 1, Last - 1);");
    expect(body("OdUpgradeVersion")).toMatch(/Result := ShownVersion\(Result\);\s*$/);
    expect(body("OldIdPluginInBrackets")).toContain("ShownVersion(ManifestVersion(");
    expect(body("NewerOnDisk")).toContain("[ShownVersion(Have), Bundled]");
    expect(body("DecideRows")).toContain("ShownVersion(SdHave)");
    expect(body("StreamDeckOutcome")).toContain("ShownVersion(ManifestVersion(OwnStreamDeckManifest(), 'Version'))");
    // what reaches the last page goes through OdUpgradeVersion
    expect(body("RunOpenDeckUpgrade")).toContain("Version := OdUpgradeVersion();");
  });

  // S5: what ShownVersion does, on the versions that matter. The function is a few lines of Pascal Script that cannot
  // run here: this is its line-for-line mirror, held to the script's own text above (the Dots/Last test) and end to end
  // on CI by Test-Suite.ps1 (old-id-plugin's "(0.8.0)" from a "0.8.0.0" manifest, left-all's three-part "with 1.6.0.").
  it("keeps three parts, drops only a fourth part of 0, and keeps any other fourth part", () => {
    const shownVersion = (version: string): string => {
      let dots = 0;
      let last = 0;
      for (let i = 1; i <= version.length; i++) if (version[i - 1] === ".") { dots++; last = i; }
      return dots === 3 && version.slice(last - 1) === ".0" ? version.slice(0, last - 1) : version;
    };
    expect(body("ShownVersion")).toMatch(/for I := 1 to Length\(Version\) do\s+if Version\[I\] = '\.' then\s+begin\s+Dots := Dots \+ 1;\s+Last := I;\s+end;/);
    expect(shownVersion("1.6.0.0")).toBe("1.6.0");
    expect(shownVersion("1.6.0.10")).toBe("1.6.0.10");
    expect(shownVersion("1.6.0")).toBe("1.6.0");
    expect(shownVersion("0.8.0.0")).toBe("0.8.0");
    expect(shownVersion("1.6.10.0")).toBe("1.6.10");
    expect(shownVersion("1.6.0.3")).toBe("1.6.0.3");
    expect(shownVersion("")).toBe("");
  });

  it("has every step, detail and finish sentence in all 13 languages", () => {
    for (const code of ["en", ...codes]) {
      for (const key of ["LeftStepVjsterSd", "LeftStepUpgradeOd", "FinVjsterLeft", "FinOldIdOdLeft", "FinSdPending", "FinOldExt", "FinBothIds", "FinOldIdSd", "FinVjsterSdRunning", "LeftDetailVjster", "LeftDetailUpgradeOd", "LeftDetailUpgradeOdVjster", "DoneVjsterSdReplaced", "DoneUpgradeOd", "DoneUpgradeOdVjster", "FinUpgradeOdRunning", "FinUpgradeOdFailed", "FinUpgradeOdVjsterObs", "FinUpgradeOdOldIdObs", "DoneSdStarter"]) {
        expect(message(code, key).trim(), `${code} ${key}`).not.toBe("");
      }
    }
  });

  // The caption-width check, for the OpenDeck line now that it is a row of the list: Inno Setup's components page at
  // WizardSizePercent=130 has a list about 540 px wide at 100 % (the same share of the page at 150 and 200 %), its text
  // 9 pt Segoe UI (12 px), a tick box and its gap about 20 px. The longest end is "(updates your <version>)".
  it("fits the OpenDeck line on one row in all 13 languages, with its longest end", () => {
    const iss = (code: string) => (code === "en" ? script : read(`installer/lang/${code}.isl`));
    for (const code of ["en", ...codes]) {
      const task = message(code, "TaskOpenDeck");
      for (const end of ["RowUpdate", "RowSame", "RowNewer"]) {
        const text = message(code, end).replace("%1", task).replace("%2", "1.6.10");
        expect(textWidth(text, 12) + 20, `${code} ${end}: ${text}`).toBeLessThanOrEqual(530);
      }
      expect(iss(code)).toMatch(/TaskOpenDeck=/);
    }
  });
});

// Hand test 2026-11-30 (F1-F4) and upgrade-old-copies-design.md with both design reviews: the OpenDeck line replaces the
// old copies and keeps every key; the update to Stream Deck just happens; the last page says it in plain words.
describe("Suite Setup: the simple OpenDeck upgrade", () => {
  it("always runs when an old copy is there, for both old copies at once, with no tick box (F5)", () => {
    const collect = body("CollectLeftovers");
    expect(collect).toMatch(/if LeftApp\(Id\) = LeftAppOd then\s+begin\s+\{[^}]*\}\s+LeftOffered\[Id\] := True;\s+Continue;/);
    expect(body("OdUpgradeOffered")).toContain("(LeftOffered[LVjsterOd] or LeftOffered[LOldIdOd])");
    const run = body("RunOpenDeckUpgrade");
    expect(run).toMatch(/begin\s+if not OdUpgradeOffered\(\) then Exit;/);
    expect(run).not.toMatch(/not ticked|Ticked\(/);
  });

  it("runs only with a person at the screen, with OpenDeck closed (checked twice, unknown = open), and asks nothing", () => {
    const run = body("RunOpenDeckUpgrade");
    const released = release.slice(release.indexOf("procedure RunOpenDeckUpgrade("), release.indexOf("\nend;\n", release.indexOf("procedure RunOpenDeckUpgrade(")));
    expect(released).toContain("Interactive := not WizardSilent();");
    expect(released).not.toMatch(/Interactive := True/);
    expect(released).toContain("if not Interactive then Exit;");
    expect(run.match(/if ProcessState\('opendeck\.exe'\) <> 0 then/g)?.length).toBe(2);
    expect(run.lastIndexOf("ProcessState('opendeck.exe')")).toBeLessThan(run.indexOf("Exec(ExpandConstant('{sys}\\WindowsPowerShell\\v1.0\\powershell.exe')"));
    expect(run).toMatch(/OdUpgradeState := 2;\s+Log\('OD-UPGRADE: skipped: OpenDeck is running, or setup cannot tell; nothing was changed\.'\);/);
    expect(run).not.toMatch(/MsgBox|LeftAppsAsk|CreateCustomForm/);
  });

  it("uses the person's own folders with no link on the way, and a dated backup outside profiles", () => {
    const run = body("RunOpenDeckUpgrade");
    expect(run).toContain("if not LeftUserKnown() or (Profile = '') or");
    expect(run).toContain("Profile + '\\AppData\\Roaming\\'");
    expect(run).toContain("Profile + '\\AppData\\Local\\'");
    for (const path of ["OpenDeckDir + '\\profiles'", "OpenDeckDir + '\\settings'", "OwnOpenDeckFolder() + '\\manifest.json'", "Root"]) {
      expect(run, path).toContain(`PathChainSafe(${path}, Profile,`);
    }
    expect(run).toContain("Backup := Root + '\\' + LeftStamp + '\\OpenDeck';");
    expect(run).toContain("OpenDeckDir := UserAppData() + '\\opendeck';");
    expect(script).toContain('Source: "opendeck-upgrade.ps1"; Flags: dontcopy');
  });

  it("moves an old copy aside only when the helper finished and said it is ready, and then only when nothing uses it", () => {
    const run = body("RunOpenDeckUpgrade");
    expect(run).toContain("if Code <> 0 then Exit;");
    expect(run.indexOf("if Code <> 0 then Exit;")).toBeLessThan(run.indexOf("MoveAsideOwnPlugin(LOldIdOd)"));
    expect(run).toContain("(Pos('READY com.jbrick2070.fadester-for-obs ', Lines[I]) = 1)");
    expect(run).toContain("(Pos('READY com.jbrick2070.vjster ', Lines[I]) = 1)");
    // one place moves; the layouts are counted again there (Known and Refs = 0)
    expect(body("MoveAsideOwnPlugin")).toContain("if not Known or (Refs > 0) then");
  });

  it("says it plainly on the last page: what was replaced, or one sentence with Help; the backup's path only in the log", () => {
    const run = body("RunOpenDeckUpgrade");
    expect(run).toContain("SetOutcome('UPGRADED-OPENDECK', FmtMessage(CustomMessage('DoneUpgradeOd'), [Version]))");
    expect(run).toContain("SetOutcome('UPGRADED-VJSTER-OD', CustomMessage('DoneUpgradeOdVjster'))");
    expect(run).toContain("Log('OD-UPGRADE: the backup of OpenDeck''s layouts and settings is in ' + Backup + '.');");
    const summary = body("BuildSummary");
    expect(summary).toMatch(/if OdUpgradeState = 2 then\s+SetFinish\('FIN-OD-UPGRADE-OPEN', CustomMessage\('FinUpgradeOdRunning'\), 'opendeck-upgrade'\)/);
    expect(summary).toMatch(/else if \(OdUpgradeState = 3\) and \(LeftStays\(LVjsterOd\) or LeftStays\(LOldIdOd\)\) then\s+begin[\s\S]*?if \(LeftStays\(LOldIdOd\) and not OdOldIdObsDiffers\) or \(LeftStays\(LVjsterOd\) and not OdVjsterObsDiffers\) then\s+SetFinish\('FIN-OD-UPGRADE-FAILED', CustomMessage\('FinUpgradeOdFailed'\), 'opendeck-upgrade'\);/);
    expect(body("RunLeftoverMoves")).toContain("SetOutcome('MOVED-' + LeftMarker(Id), CustomMessage('DoneVjsterSdReplaced'));");
    // no outcome names a folder (F3): the moved-aside path is in the log and moved.txt
    expect(script).not.toMatch(/SetOutcome\([^;]*LeftMovedTo/);
    expect(message("en", "FinUpgradeOdRunning")).toContain("Close OpenDeck and run setup again.");
    // exit 4 (a write and putting back both failed): its own sentence, naming the backup folder, with put-back's Help
    expect(run).toContain("if Code = 4 then OdUpgradeState := 4;");
    expect(summary).toMatch(/else if OdUpgradeState = 4 then\s+SetFinish\('FIN-OD-UPGRADE-RESTORE', FmtMessage\(CustomMessage\('FinUpgradeOdRestoreFailed'\), \[OdUpgradeBackup\]\), 'put-back'\)/);
    for (const code of ["en", ...codes]) expect(message(code, "FinUpgradeOdRestoreFailed"), code).toContain("%1");
    expect(message("en", "FinUpgradeOdRestoreFailed")).not.toContain("work as before");
    // Codex review of 1.6.0, r1, 3: VJster kept on purpose (its OBS connection differs), also when the older Fadester for
    // OBS stays too (Sonnet QA of the r1 fixes, S3)
    expect(run).toContain("if LeftOffered[LVjsterOd] and (Pos('CONFLICT com.jbrick2070.vjster obs-connection ', Lines[I]) = 1) then OdVjsterObsDiffers := True;");
    expect(summary).toMatch(/\}\s+if OdVjsterObsDiffers and LeftStays\(LVjsterOd\) then\s+SetFinish\('FIN-OD-VJSTER-OBS', CustomMessage\('FinUpgradeOdVjsterObs'\), 'opendeck-upgrade'\);/);
    expect(message("en", "FinUpgradeOdVjsterObs")).toContain("Your keys work as before.");
    // the older Fadester for OBS kept for the same reason: its own plain line, with the same Help
    expect(run).toContain("if LeftOffered[LOldIdOd] and (Pos('CONFLICT com.jbrick2070.fadester-for-obs obs-connection ', Lines[I]) = 1) then OdOldIdObsDiffers := True;");
    expect(summary).toMatch(/if OdOldIdObsDiffers and LeftStays\(LOldIdOd\) then\s+SetFinish\('FIN-OD-OLDID-OBS', CustomMessage\('FinUpgradeOdOldIdObs'\), 'opendeck-upgrade'\);/);
    expect(message("en", "FinUpgradeOdOldIdObs")).toContain("Your keys work as before.");
    // only from a run that finished: a run that was put back (exit 3 or 4) never says it (agy QA round 2 of the r1 fixes)
    for (const flag of ["OdVjsterObsDiffers := True;", "OdOldIdObsDiffers := True;"]) expect(run.indexOf(flag), flag).toBeGreaterThan(run.indexOf("if Code <> 0 then Exit;"));
    // the help topic names both plugins, in every language
    expect(read("docs/help-src/locales/en.json")).toContain("of the separate VJster plugin, or of the VJster in the older Fadester for OBS, differs");
  });

  it("makes no backup folder and no moved.txt line unless the helper made a backup, and reads its result as UTF-8", () => {
    const run = body("RunOpenDeckUpgrade");
    expect(run).not.toContain("ForceDirectories(");
    expect(run).toContain("if not PathChainSafe(Backup, Profile, True) then");
    expect(run).toMatch(/if Pos\('BACKUP ', Lines\[I\]\) = 1 then BackedUp := True;/);
    expect(run.indexOf("if BackedUp then")).toBeLessThan(run.indexOf("SaveStringsToUTF8File(Root + '\\moved.txt', Moved, True)"));
    expect(run).toContain("LoadUtf8Lines(ResultFile, Lines);");
    expect(run).not.toContain("LoadStringsFromFile(");
    expect(body("LoadUtf8Lines")).toContain("Text := UTF8Decode(Raw);");
  });

  it("calls OpenDeck's count unknown while a recovery file of an unfinished save is there, so the old copy stays", () => {
    const count = body("CountRefsIn");
    expect(count).toContain("function CountRefsIn(const Folder, Needle: String; Depth: Integer; Recovery: Boolean; var Count, Files: Integer): Boolean;");
    expect(count).toMatch(/else if Recovery and \(\(CompareText\(Copy\(Name, Length\(Name\) - 8, 9\), '\.json\.bak'\) = 0\) or \(CompareText\(Copy\(Name, Length\(Name\) - 9, 10\), '\.json\.temp'\) = 0\)\) then\s+begin[\s\S]*?Stop := True;/);
    const refs = body("ProfileRefs");
    expect(refs).toContain("CountRefsIn(Root, Needle, 1, True, Count, Files)");
    expect(refs).toContain("CountRefsIn(Root + '\\ProfilesV3', Needle, 1, False, Count, Files)");
  });

  it("moves Stream Deck's stale folder of the pre-0.10 ID aside too, through the same guards", () => {
    expect(script).toContain("LSdPendingOld = 4;");
    expect(body("LeftFolderName")).toContain("else if Id = LSdPendingOld then Result := OldPluginFolder + '.uninstall'");
    expect(body("CollectLeftovers")).toContain("if (Id = LSdPending) or (Id = LSdPendingOld) then");
    expect(body("MoveAsideOwnPlugin")).toContain("if (Id <> LSdPending) and (Id <> LSdPendingOld) then");
  });

  it("counts no key when OpenDeck has no profiles folder at all, so an old copy nothing can use moves aside", () => {
    const refs = body("ProfileRefs");
    expect(refs).toMatch(/else if \(GetFileAttributesW\(Root\) = InvalidAttributes\) and \(\(DLLGetLastError\(\) = 2\) or \(DLLGetLastError\(\) = 3\)\) then\s+begin[\s\S]*?Result := True;/);
    expect(refs).toContain("Log('LEFT-SCAN: OpenDeck''s profiles folder cannot be read; unknown.');");
  });

  it("has its own silent rule, broken only in BREAK_OD_SILENT_GUARD's mutation build, and a VJster-only detail", () => {
    const run = body("RunOpenDeckUpgrade");
    expect(run).toMatch(/#ifdef BREAK_OD_SILENT_GUARD\n[^#]*Interactive := True;\n#endif\n\s+if not Interactive then Exit;/);
    expect(body("CollectLeftovers")).toContain("#ifdef BREAK_OD_SILENT_GUARD");
    expect(body("LeftDetail")).toContain("CustomMessage('LeftDetailUpgradeOdVjster')");
    expect(message("en", "LeftDetailUpgradeOdVjster")).not.toContain("VJster included");
    for (const code of codes) expect(message(code, "LeftDetailUpgradeOdVjster"), code).toContain("%1");
  });

  it("says to pick Fadester Starter only on a first install to Stream Deck (F4)", () => {
    expect(message("en", "DoneSdImporting")).not.toContain("Fadester Starter");
    expect(message("en", "DoneSdStarter")).toContain("Fadester Starter");
    for (const code of codes) expect(message(code, "DoneSdImporting"), code).not.toContain("Fadester Starter");
    const outcome = body("StreamDeckOutcome");
    expect(outcome).toMatch(/if SdHadFadester then SetOutcome\('SD', CustomMessage\('DoneSdImporting'\) \+ ' ' \+ FmtMessage\(CustomMessage\('DoneSdIfNothing'\), \[Package\]\)\)\s+else SetOutcome\('SD', CustomMessage\('DoneSdImporting'\) \+ ' ' \+ CustomMessage\('DoneSdStarter'\) \+ ' ' \+ FmtMessage\(CustomMessage\('DoneSdIfNothing'\), \[Package\]\)\);/);
    // Windows was asked to open it; if nothing opens (a broken file association), the line says to open the file
    expect(message("en", "DoneSdIfNothing")).toBe("If no Stream Deck window opens, open %1.");
    const wizard = body("InitializeWizard");
    expect(wizard).toContain("SdHadFadester := FileExists(OwnStreamDeckManifest()) or OldIdPluginPresent() or SdPendingRemoval();");
    expect(wizard.indexOf("SdHadFadester :=")).toBeLessThan(wizard.indexOf("DecideRows();"));
  });
});
