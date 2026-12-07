; Fadester Suite Setup (Windows x64): one guided pass for any mix of the suite's plugins and apps.
; Built by installer\build-suite.ps1; see installer\README.md and docs\COMBINED-INSTALLER-DESIGN.md (Option B).
;
; Every OBS plugin and Fadester Companion is installed by running its own standalone installer silently, so each keeps
; its own AppId, real version, upgrade path and entry in Windows Installed apps. This setup's own entry is named
; "Fadester Suite" (up to 1.5.2 "Fadester Suite shared files"; same AppId). Its uninstaller removes what this setup
; installed and nothing else: see "Uninstall" below and installer\README.md.
;
; Pages: ONE choose page (the components list, no Types box, no Welcome, Tasks or Ready page), a progress page while
; the parts' own installers run, and the last page with the result. One plain line over the list says what is ticked
; and that no controller is needed; each line reads "<Product> <Version> (<short status>)" and claims only what setup
; can know ("Stream Deck app found", never a device). The box under the list explains the line that is selected, and
; lists every note setup has about this PC. "Add Fadester for OBS to OpenDeck" is a line of the list itself, right under
; Fadester for OBS (hand test 2026-11-30, F6), shown only when the OpenDeck program is found. The page shows only what
; installs or updates (hand test 2026-11-30, F1: "assume they want to upgrade"; upgrade-old-copies-design.md, "keep it
; simple"), and it has no tick box for replacing an older copy (F5: "always replace the old Fadester and keep keys"):
; during Install, with a person at the screen, setup replaces the separate VJster plugin in Stream Deck when a complete
; scan of Stream Deck's layouts found nothing that uses it, and, when the pre-0.10 Fadester for OBS and/or the separate
; VJster plugin is in OpenDeck beside this setup's copy, backs up OpenDeck's layouts and settings, moves every key over
; to the current plugin (installer\opendeck-upgrade.ps1: JSON, never text), carries the plugin-wide settings over, then
; moves the old copies aside. Stream Deck or OpenDeck open, or anything that fails: nothing changes for that app and the
; last page says so in one sentence with Help (no dialog). The explanation box says it beforehand. While Stream Deck
; is still removing an older copy of Fadester for OBS (its plugin folder with ".uninstall" at the end, either ID),
; setup moves those stale folders aside too, with Stream Deck closed, so the update just happens (OD-B, passed the
; owner's hand probe 2026-11-30); with Stream Deck open, or the person not known for sure, Stream Deck is not handed
; this copy and the last page says what to do, with Help.
; The last page: one short line per part that was installed or handed off (unticked parts are not listed), every
; problem that needs doing something with its next step, what was moved aside and where; then, in a fixed area, "Open
; Fadester Companion" (when this run installed it), one sentence per leftover that stays, each with its own Help link
; (the help's setup page, in setup's language), and "Add VJster to Chrome". The wizard's Help link is in the bottom
; bar of every page.
;
; Safety rules: setup never closes OBS, Stream Deck, OpenDeck or Fadester Companion (asks you to); the uninstaller never
; closes OBS, Stream Deck or OpenDeck, and a Fadester Companion it removes is closed first by the Companion's own
; uninstaller (the uninstall list says so when the Companion is open; see "Uninstall" below). Setup never replaces a newer
; installed component (unless /ALLOWDOWNGRADE), never installs the standalone Companion beside the Microsoft Store
; edition (checked again right before its installer runs, whatever the command line says), never adds Fadester for OBS
; to Stream Deck beside its pre-0.10 copy, and never deletes settings, scene collections or profiles.
; Setup never deletes Stream Deck's or OpenDeck's folders. With a person at the screen, it may move these exact folders
; of its own to a dated backup, with that app closed (MoveAsideOwnPlugin: the
; allow-list, the person known for sure, no junction or link on the way, the app's state known and closed, nothing in
; the layouts using it any more, then a checked rename into <LocalAppData>\Fadester Suite\Moved aside\<date time>\<app>\,
; recorded in moved.txt there). The only layouts it ever writes are OpenDeck's, for the OpenDeck upgrade, after a copy
; of them is in that same dated folder. A silent run never moves or writes anything of the apps'.
; Visual Sidechain is part of Midi Fadester since 0.9.0: there is no separate component; Midi Fadester's own installer
; removes the old standalone plugin, and setup says so when Midi Fadester is not run (unticked or already newer).
; VJster in Chrome, the store page only (owner decision 2026-11-30, OD-A, after Codex, agy and Fable agreed): the last
; page's "Add VJster to Chrome", ticked when Chrome or Edge is found and hidden when VJster is already in the signed-in
; person's Chrome (or Edge, when Edge is the only one), opens VJster's Chrome Web Store page as the signed-in person
; when Finish is clicked (Edge installs it from that page too); the person clicks Add to Chrome there. Setup NEVER
; writes Chrome's (or Edge's) external-extension entry, in any run: not with the wizard, not silent, not before a
; restart, not when the browser could not be started (Chrome installs such an entry disabled, behind "Another program
; on your computer added an extension", and the store page then says "inactive / Enable now"). A silent run does
; nothing with Chrome; admins who deploy VJster by Chrome policy use its ID, daohboebokfmamkblejcpbblfnaijgnb
; (installer\README.md). The "vjsterchrome" task stays only so that scripts naming it keep working: in the wizard it
; decides whether the last page's tick starts ticked; a silent run ignores it.
; An entry an older Suite Setup wrote (HKLM, 32-bit view: Wow6432Node on 64-bit Windows; the ownership record says
; ChromeEntry=yes) is never deleted by setup: removing an entry makes Chrome remove VJster, even a copy added from the
; store (an entry outranks a store install, Chromium's ExternalProviderManager::CheckExternalUninstall). The
; uninstaller still offers "Also remove VJster from Chrome" for that old entry only, ticked only when setup is sure
; nothing on this PC can still use VJster (this is the only account; the Companion goes; no Fadester for OBS or older
; VJster plugin stays in Stream Deck or OpenDeck), and says plainly what it does; it never removes the entry because no
; VJster was found (a --user-data-dir profile is unseen), and a quiet uninstall never removes it: /REMOVEVJSTERCHROME
; is ignored (said in the log). Without such an entry there is no Chrome box: the closing note says in one line that
; VJster stays in Chrome and how to remove it there, with Help. The old unpacked extension is not installed any more:
; "vjsterext" (or "vjster") on a command line is ignored with a log line.
; Setup runs as administrator. On a PC where the signed-in person is a standard user, that is another account: the
; per-user checks (the Store edition, the standalone VJster plugin, OpenDeck, Stream Deck's plugins) and the OpenDeck
; copy use the signed-in person's own settings and folders, not the administrator's (FindSignedInUser).
;
; What starts ticked (the pre-tick policy; installer\README.md says the same):
; - Only with the wizard on screen and no choice already made: /COMPONENTS=, /TYPE= or /LOADINF= on the command line
;   always win, and a silent run installs every part (the "full" type; an earlier run's choice is not reused).
;   Every other run works it out again from what this PC has now, also when Suite Setup ran here before.
; - A part that is not installed: ticked when what it is for is found (OBS Studio for the OBS plugins; the Stream Deck
;   app for Fadester for OBS; TourBox Console or a game controller for Fadester Companion), unticked otherwise.
; - A part that is installed: an older copy is ticked ("updates your <version>"); the same version is unticked
;   ("already installed, up to date"; tick it to repair); a newer copy is unticked and kept even when ticked.
;   An installed OBS plugin counts on its own, also when OBS Studio itself is not found.
; - A clean PC (none of OBS Studio, a Stream Deck app, OpenDeck, TourBox Console, a game controller or a part of the
;   suite found): everything starts ticked, so that Install installs the suite; the box under the list says so.
; - OpenDeck: its line in the list (the "opendeck" component) shows when the OpenDeck program is found (or /TASKS,
;   /MERGETASKS or a /LOADINF file names the opendeck task), ticked when OpenDeck has no Fadester for OBS yet or an
;   older one, with the same "(updates your ...)" / "(already installed, up to date)" ends as the other lines; with a
;   choice already made
;   it is ticked only when that choice names it. A leftover settings folder alone does not count. For a portable
;   OpenDeck, /TASKS="opendeck" adds the copy without the program being found. A silent run that names neither
;   components, a type other than full nor tasks (nor a /LOADINF file) adds the copy when the OpenDeck program is
;   found, as before (a silent run decides by the task, never by the "opendeck" component);
;   /COMPONENTS="streamdeck" alone never does.
; - Nothing is hidden: a part that starts unticked can be ticked, except Fadester Companion beside the Microsoft Store
;   edition and Fadester for OBS beside its pre-0.10 copy in Stream Deck (both greyed, with the reason).
;
; Ownership record (for the uninstaller): HKLM\SOFTWARE\Fadester Suite\Ownership, which only an administrator can
; change. Per part: "new" (this setup installed it where there was none), "present" (it was there before; updated or
; not), "unknown" (it was there and an earlier Suite Setup ran without keeping a record), "skipped" (not installed).
; Plus the exact OpenDeck folder this setup created (with a marker file whose token is in the record), and the
; installing person's SID and folders. Written only once something was installed; kept across updates.
; Uninstall: Installed apps runs it with /SILENT /FADESTERUI, so the person sees one question (the list of what to
; remove, with Cancel) and one closing note, not Inno Setup's own two boxes as well. It refuses while OBS runs and an
; OBS plugin is to go, or while OpenDeck runs and its copy is to go (never closes either); asks with the parts this
; setup installed ticked and the others unticked, or (silent: /VERYSILENT or /SUPPRESSMSGBOXES) removes only the parts
; recorded as "new"; runs each part's own uninstaller found by its AppId under HKLM and inside its own folder (the
; Companion first), checks its exit code, keeps this entry and the record if one fails, and leaves an entry whose
; uninstaller is missing alone (said in the closing note), so it never blocks; removes only the recorded OpenDeck copy
; while its marker matches and no link is on its way; removes only empty folders the parts leave behind. Fadester
; Companion's settings: ticked with a person at the screen, deleted only after one more approval (Delete settings and
; remove / Go back / Cancel) and a check right before; never in a quiet uninstall. Each step is named with "k of N".
; A running Fadester Companion that goes is closed first by its own uninstaller (asked to quit, then ended 5 s later,
; CloseRunningOrStop in FadesterCompanion.iss): with a person at the screen the list says so under it while the
; Companion row is ticked (CoUninstOpen, the Companion's own words); a quiet uninstall asks nothing and the same happens
; when the Companion is recorded as "new" (COMPANION-OPEN in the log). If it cannot be closed, nothing else is removed.
;
; Languages: the suite's 13. English is in [CustomMessages] below; the others are in installer\lang\<code>.isl, one
; file per language for this setup and FadesterCompanion.iss together (tests/companion-installer-languages.test.ts
; checks that none lacks a message). Setup opens in the Windows display language, without asking. The log stays in
; English whatever the language, except the summary lines, which are what the last page shows.
; Log markers (for tests and support): OBS-RUNNING, COMPANION-RUNNING, OPENDECK-RUNNING, OPENDECK, PROGRESS, SKIP-NEWER,
; STORE-EDITION, VJSTER-CLASH, OLD-ID-PLUGIN, OLD-ID-OPENDECK, BOTH-IDS, OLD-VS, ORIGINAL-USER, DETECTED, PRETICK,
; VJSTER-EXT-IGNORED, SD-PENDING, CHROME-ENTRY, VJSTER-STORE, HELP, COMPANION, LEFTOVERS, LEFT-SCAN, LEFT-PATH,
; LEFT-MOVED, LEFT-MOVE-FAILED, LEFT-SKIPPED, OD-UPGRADE, INSTALLED, FAILED, OWNER, Summary [ID], UNINSTALL-PLAN,
; UNINSTALLED, UNINSTALL-FAILED, UNINSTALL-OBS-RUNNING, UNINSTALL-OPENDECK-RUNNING, UNINSTALL-CANCELLED,
; UNINSTALL-SETTINGS-ASK, UNINSTALL-SETTINGS, UNINSTALL-SUMMARY, COMPANION-OPEN, COMPANION-SKIPPED-STORE-UNKNOWN,
; ZIP-COMPANION.

#ifndef SuiteVersion
  #error Build with installer\build-suite.ps1, which passes the component defines.
#endif
; The wizard pictures are PNG files at the sizes Inno Setup 6.6 and later names, and the custom forms use its
; CreateCustomForm. build-suite.ps1 checks and logs the compiler's version before it compiles.
#if Ver < EncodeVer(6, 7, 0)
  #error Fadester Suite Setup needs Inno Setup 6.7.0 or later.
#endif

[Setup]
AppId={{{#SuiteAppId}}
AppName=Fadester Suite
AppVersion={#SuiteVersion}
; The setup file's own version (Explorer's Details and Properties), else 0.0.0.0
VersionInfoVersion={#SuiteVersion}
VersionInfoProductVersion={#SuiteVersion}
VersionInfoTextVersion={#SuiteVersion}
VersionInfoProductTextVersion={#SuiteVersion}
; The window title is "Fadester Suite Setup <version>" in each language's words (SetupWindowTitle in [Messages]
; below), not Inno Setup's "Setup - <AppVerName>", which said Setup twice.
AppVerName=Fadester Suite {#SuiteVersion}
UninstallDisplayName=Fadester Suite
UninstallDisplayIcon={uninstallexe}
AppPublisher=Jeffrey Brick
AppPublisherURL=https://github.com/jbrick2070/streamdeck-fadester
DefaultDirName={commonappdata}\Fadester Suite
DisableDirPage=yes
DisableProgramGroupPage=yes
DisableWelcomePage=yes
DisableReadyPage=yes
DisableFinishedPage=no
ShowComponentSizes=no
; The opendeck task has no page of its own any more (its line on the choose page sets it); a choice saved by an
; earlier run must not switch it on behind a /COMPONENTS= run.
UsePreviousTasks=no
; A silent run with no /COMPONENTS= or /TYPE= installs every part (the "full" type), whatever an earlier run chose; a
; run with the wizard on screen works the ticks out again from the PC anyway (the pre-tick policy above).
#ifndef BREAK_SETUPTYPE_GUARD
UsePreviousSetupType=no
#endif
PrivilegesRequired=admin
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
Compression=lzma2
SolidCompression=yes
; "dynamic": the wizard follows Windows' own light or dark setting (Inno Setup 6.6 and later), with the suite's
; light pictures in light mode and its dark ones in dark mode. "windows11": the Windows 11 look in light mode (Inno
; Setup's light counterpart of its dark style, off-white pages; dark mode keeps the built-in dark style). Title bar and
; borders stay Windows' own (no includetitlebar: Windows 11 draws them in its own style already); bevels as in Inno
; Setup's own "modern windows11" example (no hidebevels). The style also applies to the uninstaller and its list.
WizardStyle=modern dynamic windows11
; Wider than Inno Setup's default 120 so the status after each product name fits in German and Russian too.
WizardSizePercent=130,120
SetupIconFile=art\fadester-suite.ico
WizardImageFile=art\wizard-100.png,art\wizard-125.png,art\wizard-150.png,art\wizard-175.png,art\wizard-200.png,art\wizard-225.png,art\wizard-250.png
WizardSmallImageFile=art\wizard-small-100.png,art\wizard-small-125.png,art\wizard-small-150.png,art\wizard-small-175.png,art\wizard-small-200.png,art\wizard-small-225.png,art\wizard-small-250.png
WizardImageFileDynamicDark=art\wizard-dark-100.png,art\wizard-dark-125.png,art\wizard-dark-150.png,art\wizard-dark-175.png,art\wizard-dark-200.png,art\wizard-dark-225.png,art\wizard-dark-250.png
WizardSmallImageFileDynamicDark=art\wizard-small-dark-100.png,art\wizard-small-dark-125.png,art\wizard-small-dark-150.png,art\wizard-small-dark-175.png,art\wizard-small-dark-200.png,art\wizard-small-dark-225.png,art\wizard-small-dark-250.png
; The pictures are transparent: "none" keeps that, so the page's own colour shows around them. Without these the
; tall picture would sit in a box ("window" in light mode, #314853 bluish grey in dark mode). Colour names here need
; Inno Setup 6.7.0 or later (the build requires it).
WizardImageBackColor=none
WizardImageBackColorDynamicDark=none
WizardSmallImageBackColor=none
WizardSmallImageBackColorDynamicDark=none
CloseApplications=no
SetupLogging=yes
; The Windows display language when it is one of the 13, else English (the first language listed). "no": never a
; language question; "auto" would ask on a Windows whose language is none of the 13.
ShowLanguageDialog=no
; And the current one on an update too, never the language the last install used (Inno Setup's default, yes;
; Codex's Midi Fadester review).
UsePreviousLanguage=no
; The OpenDeck copy goes to the signed-in user's own OpenDeck folder on purpose ({code:OpenDeckPlugins}).
UsedUserAreasWarning=no
#ifdef SIGN
SignTool=fadester
#endif

[Languages]
#include "lang\languages.iss"

[Messages]
; The window title, and the title of the uninstaller's windows and message boxes ("Remove Fadester Suite", as the
; uninstaller's own list says), in the 13 languages.
#include "lang\suite-messages.isl"

[CustomMessages]
; English, as "en." entries: an entry without a language prefix would apply to every language and hide the
; translation in installer\lang\<code>.isl (it did up to 1.5.2: the twelve other languages showed English).
; Every key here is also in each installer\lang\<code>.isl.
en.TypeCustom=Choose components
en.CompObs=OBS Studio 33 plugins (each keeps its own uninstall entry)
en.CompMf=Midi Fadester %1: for any MIDI controller (includes Visual Sidechain)
en.CompPl=Playlister %1: playlists of video and audio files as an OBS source
en.CompCo=Fadester Companion %1: for a TourBox or a game controller (also whole-mix audio)
en.CompSd=Fadester for OBS %1: for a Stream Deck or OpenDeck (includes VJster)
en.TaskOpenDeck=Add Fadester for OBS to OpenDeck
en.OpenCompanion=Open Fadester Companion
en.RowNew=%1 (new)
en.RowUpdate=%1 (updates your %2)
en.RowSame=%1 (already installed, up to date)
en.RowNewer=%1 (your newer %2 is kept)
en.RowNoObs=%1 (OBS Studio not found)
en.RowDeck=%1 (Stream Deck app found)
en.RowNoDeck=%1 (Stream Deck app not found)
en.RowNoController=%1 (no TourBox Console or game controller found)
en.RowStore=%1 (Microsoft Store edition installed: it updates itself)
en.RowOldId=%1 (an older copy from before 0.10 is in Stream Deck)
en.ChooseHint=Select a line to read more about it here.
en.NoteNothingFound=Setup found none of OBS Studio, a Stream Deck app, OpenDeck, TourBox Console or a game controller on this PC, so everything starts ticked. Untick what you do not want.
en.NoteNewer=%1 %2 is already installed; setup carries %3, so it is left as it is.
en.NoteNewerOpenDeck=Fadester for OBS %1 is already in OpenDeck; setup carries %2, so it is left as it is.
en.NoteNewerSd=Fadester for OBS %1 is already in Stream Deck; setup carries %2, so Stream Deck is not asked to replace it.
en.NoteOldVs=The old separate Visual Sidechain plugin is installed. Visual Sidechain is part of Midi Fadester now: keep Midi Fadester ticked and its installer removes the old plugin. If Midi Fadester is not installed by this setup, remove Visual Sidechain in Windows Installed apps.
en.NoteZipCompanion=A copy of Fadester Companion unpacked from a ZIP is in %1 and opens when you sign in. Setup installs Fadester Companion for this PC; afterwards, delete that folder so only one copy is left, then open the installed one once: from then on, it is the one that opens when you sign in.
en.NoteStore=The Microsoft Store edition of Fadester Companion is installed, so setup does not install the standalone copy: two copies would fight over the OBS connection and VJster port 48150. The Store edition updates itself. To switch to the standalone copy, uninstall the Store edition in Windows Installed apps, then run setup again.
en.NoteOldIdSd=An older Fadester for OBS%1, from before version 0.10, is in Stream Deck, so setup adds no second copy (it carries %2). In Stream Deck, click the gear icon (top right of the window) to open Preferences, choose the Plugins tab, select the older Fadester for OBS in the list and click the minus button (−) at the bottom left of the list. Then run this setup again. Keys and dials placed from it then show a question mark and need placing again.
en.NoteBothSd=Fadester for OBS is in Stream Deck twice: an older copy%1, from before version 0.10, and the current one. In Stream Deck, click the gear icon (top right of the window) to open Preferences, choose the Plugins tab, select the older Fadester for OBS (the lower version number) in the list and click the minus button (−) at the bottom left of the list. Keys and dials placed from it then show a question mark and need placing again.
en.NoteNoObs=OBS Studio was not found on this PC, so the OBS plugins start unticked. Tick them if your OBS is in another folder.
en.NoteNoDeck=No Stream Deck app was found, so Fadester for OBS for Stream Deck starts unticked. Tick it if you want it anyway.
en.NoteNoController=No TourBox Console and no game controller were found, so Fadester Companion starts unticked. Tick it if you want it anyway.
en.StopObsOpen=OBS Studio is open. Close OBS Studio (File > Exit), then run setup again. Setup never closes OBS for you, so a live show is never cut.
en.StopCompanionRunning=Fadester Companion is running. Right-click the Fadester Companion icon in the notification area beside the clock, choose Quit Fadester Companion, then run setup again.
en.StopOpenDeckOpen=OpenDeck is open. Close OpenDeck's window, and if OpenDeck still has an icon beside the clock, right-click it and choose Quit. Then run setup again.
en.StopCancelled=Setup stopped before the next part, as you asked. Parts installed before stay installed (they are not rolled back); run setup again to install the rest.
en.ProgressTitle=Installing
en.ProgressSub=Setup runs each part's own installer, one after the other. It may need a minute or so.
en.StatusInstallingPart=Installing %1 %2 (%3 of %4)...
en.CancelAsk=Stop setup once the part being installed now has finished? Parts already installed stay installed; they are not rolled back.
en.CancelWait=Setup stops once the part being installed now has finished.
en.PartialDone=Done before setup stopped:
en.DoneInstalled=%1 installed.
en.DoneNextMf=Start OBS, then open Tools > Midi Fadester.
en.DoneNextPl=Start OBS, then add a Playlister source with the + under Sources.
en.DoneNextCo=Open Fadester Companion from the Start menu: it finds OBS and starts its controls by itself.
en.DoneFailed=%1 did not install (exit code %2). Nothing after it was changed. Run setup again, or install %1 on its own.
en.DoneKept=%1 %2 kept (newer than %3).
en.DoneStore=Fadester Companion: left alone, because the Microsoft Store edition is installed (it updates itself).
en.DoneOldVs=The old separate Visual Sidechain plugin is still installed. Visual Sidechain is part of Midi Fadester now: remove the old one in Windows Installed apps, or run the Midi Fadester installer again with OBS closed.
en.DoneSdImporting=Stream Deck was asked to import Fadester for OBS: confirm in Stream Deck's own window. It is installed once Stream Deck says so.
en.DoneSdStarter=Then pick Fadester Starter in the profile list at the top of the Stream Deck app: Stream Deck does not switch to it by itself.
en.DoneSdOpen=Open %1 to add Fadester for OBS to Stream Deck.
en.DoneSdIfNothing=If no Stream Deck window opens, open %1.
en.DoneSdReady=Fadester for OBS is ready at %1. Open it once Stream Deck is installed.
en.DoneOpenDeckKept=OpenDeck already has a newer Fadester for OBS; it was kept.
en.DoneOpenDeckAdded=Fadester for OBS was added to OpenDeck. Start OpenDeck to use it.
en.DoneOpenDeckUnsafe=Fadester for OBS was not added to OpenDeck: its folder is a link, or setup could not tell for sure whose it is. Help on this page says more.
en.DoneTourBox=TourBox: to add the Fadester preset to TourBox Console, open Fadester Companion, choose its Setup tab and click Import into TourBox Console.
en.VjsterTick=Add VJster to Chrome
en.VjsterTickNote=VJster sets YouTube's speed and quality from your controls. Clicking %1 opens its Chrome Web Store page: click Add to Chrome there.
en.VjsterTickEdge=Add VJster to Edge
en.VjsterTickNoteEdge=VJster sets YouTube's speed and quality from your controls. Clicking %1 opens its Chrome Web Store page in Edge: add VJster from there.
en.DoneNothing=Everything was already up to date.
en.VjsterRestartNote=VJster sets YouTube's speed and quality from your controls. To open its Chrome Web Store page now, choose "%1" above and click "%2".
en.VjsterRestartEdge=VJster sets YouTube's speed and quality from your controls. To open its Chrome Web Store page in Edge now, choose "%1" above and click "%2".
en.DoneNoneInstalled=Nothing was installed.
en.VjsterShortNote=Clicking %1 opens its Chrome Web Store page.
en.VjsterShortNoteEdge=Clicking %1 opens its Chrome Web Store page in Edge.
en.VjsterShortRestart=To open its store page now, choose "%1" above.
en.HelpLink=Help
en.VjsterOpenFailed=The browser could not be opened. Open this page yourself: %1
en.UninstTitle=Remove Fadester Suite
en.UninstIntro=Choose what to remove along with Fadester Suite. Ticked: the parts this setup installed. Unticked parts stay installed, each with its own entry in Windows Installed apps.
en.UninstRowSuite=%1 %2 (installed by Fadester Suite)
en.UninstRowPresent=%1 %2 (was on this PC before Fadester Suite)
en.UninstRowUnknown=%1 %2 (not known who installed it)
en.UninstRowOpenDeck=Fadester for OBS in OpenDeck (added by Fadester Suite)
en.UninstSettings=Also delete Fadester Companion's settings
en.UninstRemove=Remove
en.CoUninstOpen=Fadester Companion is open: %1 closes it first, and its controls stop.
en.UninstObsOpen=OBS Studio is open. Close OBS Studio (File > Exit), then uninstall again. Fadester Suite never closes OBS for you. Nothing was removed.
en.UninstOpenDeckOpen=OpenDeck is open. Close OpenDeck's window, and if OpenDeck still has an icon beside the clock, right-click it and choose Quit. Then uninstall again. Nothing was removed.
en.UninstFailed=%1 could not be removed (exit code %2). Fadester Suite stays installed so you can try again; what was already removed stays removed.
en.UninstDoneNote=Fadester for OBS stays in Stream Deck, which owns it. To remove it: in Stream Deck, click the gear icon (top right of the window) to open Preferences, choose the Plugins tab, select Fadester for OBS in the list and click the minus button (−) at the bottom left of the list.
en.UninstKept=Still installed, each with its own entry in Windows Installed apps: %1
en.UninstSettingsKept=Fadester Companion's settings were kept in %1.
en.UninstLeftFolder=Left in place because it is not empty: %1
en.UninstSettingsWhere=Ticked: deleted after one more question. They are in %1
en.UninstRowOrphan=%1 %2 (its uninstaller is missing: left alone)
en.UninstOrphanNote=%1 was left alone because its uninstaller is missing. Install %1 again and uninstall it, or remove its leftover entry in Windows Installed apps.
en.UninstFailedCompanion=Fadester Companion could not be removed (exit code %1). If it is still running, right-click its icon in the notification area (beside the clock), choose Quit Fadester Companion, then uninstall Fadester Suite again. Fadester Suite stays installed, and nothing else was removed yet.
en.UninstRestartNote=Restart Windows to finish removing what was removed.
en.UninstVjster=Also remove VJster from Chrome
en.UninstVjsterWhat=Fadester Suite asked Chrome to offer VJster, for every Windows account and Chrome profile on this PC. Ticked, that request goes, and Chrome removes VJster the next time it starts after you close it completely (⋮ at the top right of Chrome), even if you added it from the Chrome Web Store. Unticked, VJster stays in Chrome.
en.UninstVjsterKept=VJster stays in Chrome. To remove it later, open chrome://extensions in Chrome and click Remove under VJster.
en.UninstVjsterStays=If VJster is in Chrome, it stays there. To remove it, right-click its icon in Chrome and choose Remove from Chrome.
en.UninstVjsterGone=Chrome removes VJster from every profile that has it the next time it starts after you close it completely (⋮ at the top right of Chrome).
en.ChooseLabel=Setup ticked what this PC needs. No controller is required — tick anything else you want, then click %1.
en.LeftDetailVjster=Fadester for OBS already includes VJster's keys and dials. Only one VJster link works at a time, so the older plugin is not needed. During Install, setup moves it to %1 with %2 closed, so it can be put back; Help on the last page says how.
en.LeftDetailUpgradeOdVjster=Fadester for OBS %1 includes VJster's keys and dials, so the separate VJster plugin is not needed (only one VJster link works at a time). During Install, setup first copies your OpenDeck layouts and settings to a backup folder, then moves every VJster key and dial over to %1 with its settings, and puts the separate plugin in the backup too. OpenDeck must be closed: if it is open when setup gets there, nothing changes and the last page says what to do.
en.LeftDetailUpgradeOd=Fadester for OBS %1 does everything your older copy did, VJster included. During Install, setup first copies your OpenDeck layouts and settings to a backup folder, then moves every key and dial over to %1 with its settings, and puts the older copy in the backup too. OpenDeck must be closed: if it is open when setup gets there, nothing changes and the last page says what to do.
en.LeftStepVjsterSd=Replacing the separate VJster plugin in Stream Deck...
en.LeftStepUpgradeOd=Replacing your older plugins in OpenDeck...
en.DoneVjsterSdReplaced=Replaced the separate VJster plugin in Stream Deck — Fadester for OBS includes it.
en.DoneUpgradeOd=Replaced your older Fadester for OBS in OpenDeck with %1. Your keys and settings came along.
en.DoneUpgradeOdVjster=Replaced the separate VJster plugin in OpenDeck — Fadester for OBS includes it.
en.FinVjsterLeft=The old VJster plugin is still in %1.
en.FinOldIdOdLeft=The older Fadester for OBS is still in OpenDeck, so its actions show twice.
en.FinSdPending=Fadester for OBS wasn't added: Stream Deck hasn't finished removing an older copy.
en.FinVjsterSdRunning=The separate VJster plugin in Stream Deck wasn't replaced: Stream Deck was open, or setup could not tell. Close Stream Deck and run setup again.
en.FinUpgradeOdRunning=Your older plugins in OpenDeck weren't replaced: OpenDeck was open. Close OpenDeck and run setup again.
en.FinUpgradeOdFailed=An older plugin is still in OpenDeck: setup could not replace it. Your keys work as before.
en.FinUpgradeOdVjsterObs=The separate VJster plugin is still in OpenDeck: its OBS connection differs from the VJster in Fadester for OBS, so setup kept it to keep your VJster pages in OBS working. Your keys work as before.
en.FinUpgradeOdOldIdObs=The older Fadester for OBS is still in OpenDeck: the OBS connection of its VJster differs from the VJster in the current Fadester for OBS, so setup kept it to keep your VJster pages in OBS working. Your keys work as before.
en.FinUpgradeOdRestoreFailed=Setup could not finish replacing your older plugins in OpenDeck, and some OpenDeck keys may not work. Your layouts as they were are in %1: copy them back with OpenDeck closed.
en.FinOldExt=An older VJster from an earlier Suite Setup is still in Chrome.
en.FinBothIds=Fadester for OBS is in Stream Deck twice: an older copy from before 0.10 and the current one.
en.FinOldIdSd=An older Fadester for OBS from before 0.10 is in Stream Deck, so setup did not add this one.
en.UninstStepPart=Removing %1... (%2 of %3)
en.UninstStepOpenDeck=Removing Fadester for OBS from OpenDeck... (%1 of %2)
en.UninstStepVjster=Removing VJster from Chrome... (%1 of %2)
en.UninstStepSettings=Deleting Fadester Companion's settings... (%1 of %2)
en.UninstVjsterKeepWhy=%1 still uses VJster, so this starts unticked.
en.UninstVjsterOthers=Setup cannot check every Windows account and Chrome profile on this PC, so this starts unticked.
en.UninstSettingsAskTitle=Delete Fadester Companion's settings?
en.UninstSettingsAskText=Fadester Companion's settings will be deleted from this folder. They cannot be brought back.
en.UninstSettingsAskDelete=Delete settings and remove
en.UninstSettingsAskBack=Go back
en.UninstSettingsKeptWhy=Fadester Companion's settings were kept in %1, because setup could not make sure it was safe to delete them now.
en.CoSuiteStoreUnknown=Fadester Companion was not installed: setup could not tell whether its Microsoft Store edition is installed for the person signed in to Windows, and two copies would fight over the OBS connection and VJster port 48150. The other parts are not affected. Run setup again while signed in to Windows as yourself.
en.RowStoreUnknown=%1 (setup cannot check for the Microsoft Store edition)
en.CoUninstSettingsPartial=Not all of Fadester Companion's settings could be deleted from %1: some may have been removed, the rest are still there.

[Types]
; Hidden (the Types box is not shown). "full" stays first, so a silent run without /COMPONENTS installs every part as
; before, and /TYPE=full and /TYPE=custom keep working.
Name: "full"; Description: "{cm:TypeCustom}"
Name: "custom"; Description: "{cm:TypeCustom}"; Flags: iscustom

[Components]
; The order is the row order on the choose page (RowObs .. RowSd in [Code]).
Name: "obs"; Description: "{cm:CompObs}"; Types: full custom
Name: "obs\mf"; Description: "Midi Fadester {#MfVersion}"; Types: full custom
Name: "obs\pl"; Description: "Playlister {#PlVersion}"; Types: full custom
Name: "companion"; Description: "Fadester Companion {#CoVersion}"; Types: full custom
Name: "streamdeck"; Description: "Fadester for OBS {#SdVersion}"; Types: full custom
; Fadester for OBS in OpenDeck: a line of its own right under Fadester for OBS (hand test 2026-11-30, F6), there only
; when the OpenDeck program is found or the command line names the opendeck task (OpenDeckLineShown). Not in a type,
; so no type ever ticks it: the choose page ticks it (BuildChoosePage), and NextButtonClick turns it into the opendeck
; task, which is what the rest of setup reads. A silent run decides by the task alone (OpenDeckChosen).
Name: "opendeck"; Description: "{cm:TaskOpenDeck}"; Check: OpenDeckLineShown

[Tasks]
; No page of its own: the "opendeck" line in the components list sets it. Kept so /TASKS="opendeck" works.
Name: "opendeck"; Description: "{cm:TaskOpenDeck}"; Flags: unchecked
; VJster in Chrome: kept so that command lines naming it still work. With the wizard on screen it decides whether the
; last page's "Add VJster to Chrome" (the store page only) starts ticked (/MERGETASKS="!vjsterchrome" starts it
; unticked). A silent run ignores it: it never opens a browser and never writes anything for Chrome.
Name: "vjsterchrome"; Description: "{cm:VjsterTick}"

[Files]
; Standalone installers, extracted and run one by one while the progress page shows.
Source: "{#Stage}\{#MfFile}"; Flags: dontcopy
Source: "{#Stage}\{#PlFile}"; Flags: dontcopy
Source: "{#Stage}\{#CoFile}"; Flags: dontcopy
; Fadester for OBS package: Stream Deck imports it with its own installer when it is opened.
Source: "{#Stage}\{#SdFile}"; DestDir: "{app}\packages"; Components: streamdeck; Flags: ignoreversion
; The OpenDeck copy: independent of the Stream Deck component, so each destination has its own guard. Inno Setup never
; removes it itself (uninsneveruninstall); the uninstaller removes it only when the ownership record says this setup
; created that exact folder.
Source: "{#Stage}\sdplugin\*"; DestDir: "{code:OpenDeckPlugins}"; Check: OpenDeckCopyWanted; Flags: ignoreversion recursesubdirs createallsubdirs uninsneveruninstall
; The OpenDeck upgrade's helper (RunOpenDeckUpgrade): extracted to {tmp} only when the upgrade runs. Plain ASCII, so Windows
; PowerShell 5.1 reads it as written; tests\opendeck-upgrade.test.ts runs it on fixture folders.
Source: "opendeck-upgrade.ps1"; Flags: dontcopy

[Code]
const
  UninstallKey = 'Software\Microsoft\Windows\CurrentVersion\Uninstall';
  UninstallRoot = 'Software\Microsoft\Windows\CurrentVersion\Uninstall\';
  { Where Fadester Companion's "Open when I sign in" lives for its ZIP and installed builds (tourbox/panel/SignIn.cs). }
  CompanionRunKey = 'Software\Microsoft\Windows\CurrentVersion\Run';
  PackagesKey = 'Software\Classes\Local Settings\Software\Microsoft\Windows\CurrentVersion\AppModel\Repository\Packages';
  ProfileListKey = 'SOFTWARE\Microsoft\Windows NT\CurrentVersion\ProfileList\';
  { The ownership record. Under HKLM: only an administrator can change it. }
  OwnerKey = 'SOFTWARE\Fadester Suite\Ownership';
  OwnerParentKey = 'SOFTWARE\Fadester Suite';
  OwnPluginFolder = 'io.github.jbrick2070.fadester-for-obs.sdPlugin';
  OldPluginFolder = 'com.jbrick2070.fadester-for-obs.sdPlugin';
  VjsterStoreUrl = 'https://chromewebstore.google.com/detail/daohboebokfmamkblejcpbblfnaijgnb';
  { VJster's Chrome Web Store ID, and Chrome's external-extension entry for it. The key is read from the 32-bit view
    (HKLM32): Software\Wow6432Node\Google\Chrome\Extensions on 64-bit Windows, which is where Chrome's documentation
    puts it (Software\Google\Chrome\Extensions on 32-bit Windows, where this setup does not run). }
  VjsterId = 'daohboebokfmamkblejcpbblfnaijgnb';
  ChromeExtParent = 'Software\Google\Chrome\Extensions';
  ChromeExtGrandParent = 'Software\Google\Chrome';
  ChromeExtTop = 'Software\Google';
  ChromeExtKey = 'Software\Google\Chrome\Extensions\daohboebokfmamkblejcpbblfnaijgnb';
  ChromeUpdateUrl = 'https://clients2.google.com/service/update2/crx';
  ChromePolicyKey = 'SOFTWARE\Policies\Google\Chrome';
  ChromeAppPath = 'SOFTWARE\Microsoft\Windows\CurrentVersion\App Paths\chrome.exe';
  { The help home; <language>/index.html, as the help generator writes it (docs/help-src). }
  HelpSite = 'https://jbrick2070.github.io/streamdeck-fadester/help/';
  { Rows of the choose page, in [Components] order. The OpenDeck line, when it shows, is the row after these (RowOd). }
  RowObs = 0;
  RowMf = 1;
  RowPl = 2;
  RowCo = 3;
  RowSd = 4;
  RowCount = 5;
  RowOd = 5;
  { The three parts with installers of their own: the chain, the ownership record and the uninstaller use these. }
  PMf = 0;
  PPl = 1;
  PCo = 2;
  ProductCount = 3;
  { The standalone Visual Sidechain (0.8.0 and older), retired when Midi Fadester 0.9.0 took it in. }
  OldVsAppId = '7C4A92E8-4B19-4F03-9A56-3D8E21B05C7F';
  { FILE_ATTRIBUTE_REPARSE_POINT: a junction or a symbolic link, never followed when empty folders are removed. }
  ReparsePoint = $400;
  { GetFileAttributesW's answer when a path is not there or cannot be read. }
  InvalidAttributes = $FFFFFFFF;
  { The standalone VJster plugin's folder (Fadester for OBS includes VJster). }
  VjsterPluginFolder = 'com.jbrick2070.vjster.sdPlugin';
  { The leftovers setup can move aside (B1), and the app each is in. LSdPending: Stream Deck's unfinished removal of
    this setup's own ID (OD-B), LSdPendingOld the same for the pre-0.10 ID; they have no line of their own: they move
    whenever Fadester for OBS goes to Stream Deck. The two OpenDeck ones are replaced together (the upgrade). }
  LVjsterSd = 0;
  LVjsterOd = 1;
  LOldIdOd = 2;
  LSdPending = 3;
  LSdPendingOld = 4;
  LeftCount = 5;
  LeftAppSd = 0;
  LeftAppOd = 1;
  { A SysLink control's height for a width (LM_GETIDEALHEIGHT): the last page's wrapped leftover sentences. }
  LinkIdealHeight = $0701;

type
  TBoolList = array of Boolean;
  { XINPUT_STATE: a packet number and the controller's 12 bytes of buttons, triggers and sticks. }
  TPadState = record
    Packet, A, B, C: DWORD;
  end;

var
  { Notes about this PC for the choose page (each once). }
  Notes: String;
  { The result, by stable id (MF, PL, CO, SD, OPENDECK, VJSTER-CLASH, OLD-ID-PLUGIN, BOTH-IDS, OLD-VS, ...): set
    while setup runs, rendered once for the last page and the log. }
  OutcomeIds, OutcomeTexts: TArrayOfString;
  SummaryText: String;
  { The person signed in at this PC, when setup was elevated with another account's credentials (FindSignedInUser). }
  SignedInChecked: Boolean;
  SignedInSid, SignedInAppData, SignedInLocalAppData: String;
  { The person was found as the owner of this session's desktop (not guessed from the settings hives). }
  SignedInByDesktop: Boolean;
  { That desktop owner is the account setup runs as (their HKCU is HKCU), and their own Local AppData folder, found for
    sure ('' when not: never the administrator's Local AppData in its place). As FadesterCompanion.iss decides. }
  SignedInIsMe: Boolean;
  SignedInOwnerLocalAppData: String;
  { Decided once per setup run: 0 not yet, 1 copy, 2 keep the newer copy that is installed. For StreamDeckOffer also
    3: Fadester for OBS under its pre-0.10 ID is in Stream Deck and this setup's is not, so no second copy is offered. }
  OpenDeckCopy, StreamDeckOffer: Integer;
  { 0 not looked yet, 1 the OpenDeck program is there, 2 it is not. }
  OpenDeckProgram: Integer;
  { Stream Deck holds Fadester for OBS under both IDs, the pre-0.10 one and this setup's. }
  BothIds: Boolean;
  { Set when this run installed Fadester Companion: the last page then offers to open it. }
  CompanionInstalledNow: Boolean;
  { The choose page: each row's caption, what the box under the list says about it, and the policy's tick. }
  RowCaptions, RowDetails: TArrayOfString;
  RowTicks, RowEnabled: TBoolList;
  DetailMemo: TNewMemo;
  { The OpenDeck line is in the components list (RowOd), and the choose page's ticks are set: from then on, with the
    wizard on screen, that line is what OpenDeckChosen reads. }
  OpenDeckLineThere, ChooseReady: Boolean;
  ProgressPage: TOutputProgressWizardPage;
  SummaryMemo: TNewMemo;
  { The last page's fixed area under the list. }
  VjsterBox: TNewCheckBox;
  VjsterNoteLabel: TNewStaticText;
  { What the person had chosen before the restart answer greyed the tick (with Windows restarting now, Finish opens
    no browser, so the tick follows the restart answer). }
  VjsterWanted: Boolean;
  { The last page: "Open Fadester Companion" (in place of Inno Setup's run list), and one sentence with its own Help
    link per leftover that stays (B6). }
  CompanionBox: TNewCheckBox;
  FinIds, FinTexts, FinTopics: TArrayOfString;
  FinLinks: array of TNewLinkLabel;
  { The wizard's Help link, bottom left on every page, and the help page it opens for the page on screen (A4). }
  HelpLink: TNewLinkLabel;
  HelpPage, HelpAnchor: String;
  { Each leftover: on disk, offered (replaced during Install: no tick box, hand test 2026-11-30, F5), its layouts
    counted (and how many places use it), its app was open (or setup could not tell) when it was to move, and where it
    went. }
  LeftDetected, LeftOffered, LeftKnown, LeftAppOpen, LeftScanned: TBoolList;
  LeftRefs: array of Integer;
  LeftMovedTo: TArrayOfString;
  LeftStamp: String;
  { The OpenDeck upgrade: 0 not run, 1 done, 2 skipped because OpenDeck was open (or setup could not tell), 3 it could
    not be done (nothing changed, or the old copy stays), 4 a write failed and putting the files back failed too (the
    backup folder, OdUpgradeBackup, is the way back). Stream Deck had Fadester for OBS before this run (either ID,
    or its unfinished removal): then the last page does not say to pick Fadester Starter. }
  OdUpgradeState: Integer;
  OdUpgradeBackup: String;
  { The OpenDeck upgrade left the separate VJster plugin whole because its OBS connection (port or token) differs from
    the current plugin's VJster (the helper's CONFLICT line; Codex review of 1.6.0, r1, 3). }
  OdVjsterObsDiffers: Boolean;
  { The same for the older Fadester for OBS: its VJster's OBS connection differs (CONFLICT com.jbrick2070.fadester-for-obs). }
  OdOldIdObsDiffers: Boolean;
  SdHadFadester: Boolean;
  { Parts whose installer runs in this run, and how many ran so far ("Installing ... (k of N)"). }
  PartsTotal, PartsDone: Integer;
  { The OpenDeck copy's folder is safe to write to: 0 not looked yet, 1 yes, 2 no. }
  OpenDeckSafe: Integer;
  { Per part, kept across a retry of the install step: 0 not run yet, 1 installed, 2 newer kept, 3 Store edition. }
  ChildState: array of Integer;
  ChildNeedsRestart, CancelRequested, InChain: Boolean;
  { What was there before this run touched anything (for the ownership record). }
  BeforeCaptured, RecordExisted, LegacySuite, OpenDeckExistedBefore: Boolean;
  PresentBefore: TBoolList;
  { A part the record says this setup installed ("new") that is still that installation (its stamp matches). }
  OwnStillBefore: TBoolList;
  { Uninstall: the plan, per part, and the other things the record names. }
  UInstalled, USelected: TBoolList;
  UOwner, UVersion, UExe, UAppPath: TArrayOfString;
  UOpenDeck, UOpenDeckToken, URecordSid, URecordAppData, URecordLocalAppData, USettingsFolder: String;
  UOpenDeckSelected, USettingsOffered, USettingsSelected, UNeedRestart: Boolean;
  { The extra approval for deleting the Companion's settings (D2): given, for this folder, in this pass of the list. }
  USettingsConfirmed, USettingsDeleted, USettingsPartial: Boolean;
  USettingsAskedFor, USettingsKeptWhy: String;
  { "Also remove VJster from Chrome": ticked only when nothing on this PC can still use VJster (D1), and why not. }
  UChromeSafe, UChromeUserSet: Boolean;
  UChromeWhy: String;
  UChromeWhyLabel: TNewStaticText;
  UChromeSetting, USettingsUserOff: Boolean;
  { The uninstall's steps ("Removing ... (k of N)"). }
  UStepTotal, UStepNo: Integer;
  { Chrome's entry for VJster: an older Suite Setup wrote it (the record says so and it is still the one it wrote), and whether
    it goes (the unticked "Also remove VJster from Chrome", or /REMOVEVJSTERCHROME in a quiet uninstall). }
  UChromeOwned, UChromeSelected, UChromeRemoved, UChromeInChrome: Boolean;
  { The parent keys of Chrome's entry that setup created ("extensions,chrome,google," or part of it). }
  UChromeMade: String;
  UChromeBox: TNewCheckBox;
  UList: TNewCheckListBox;
  USettingsBox: TNewCheckBox;
  { Fadester Companion runs from its install folder (known for sure): the list says that Remove closes it first. }
  UCompanionOpen: Boolean;
  UCompanionOpenLabel: TNewStaticText;
  URowKind: array of Integer;
  ULeftFolders, URemoved: String;
  { Parts whose "downgrade allowed" line is in the log already. }
  DowngradeLogged: String;
  { The Store edition's state for the person at this desktop, decided once per run (StoreEditionState). }
  StoreStateKnown: Boolean;
  StoreStateCached: Integer;

function ProcessIdToSessionId(ProcessId: DWORD; var SessionId: DWORD): BOOL;
  external 'ProcessIdToSessionId@kernel32.dll stdcall';
function GetCurrentProcessId(): DWORD;
  external 'GetCurrentProcessId@kernel32.dll stdcall';
{ SM_CXFULLSCREEN (16) and SM_CYFULLSCREEN (17): the width and height a window's client area can have on the primary
  screen's work area. The primary screen only, on purpose: the uninstaller's window opens there, and a cap that fits it
  is enough. }
function GetSystemMetrics(Index: Integer): Integer;
  external 'GetSystemMetrics@user32.dll stdcall';
function XInputGetState(Index: DWORD; var State: TPadState): DWORD;
  external 'XInputGetState@xinput1_4.dll stdcall delayload';
{ A path's attributes as Windows has them, the path itself (not its contents): a junction or a symbolic link shows
  FILE_ATTRIBUTE_REPARSE_POINT; InvalidAttributes when it is not there or cannot be read. }
function GetFileAttributesW(Path: String): DWORD;
  external 'GetFileAttributesW@kernel32.dll stdcall';

{ ---------- the parts ---------- }

function ProductName(P: Integer): String;
begin
  case P of
    PMf: Result := 'Midi Fadester';
    PPl: Result := 'Playlister';
  else
    Result := 'Fadester Companion';
  end;
end;

function ProductAppId(P: Integer): String;
begin
  case P of
    PMf: Result := '{#MfAppId}';
    PPl: Result := '{#PlAppId}';
  else
    Result := '{#CoAppId}';
  end;
end;

function ProductVersion(P: Integer): String;
begin
  case P of
    PMf: Result := '{#MfVersion}';
    PPl: Result := '{#PlVersion}';
  else
    Result := '{#CoVersion}';
  end;
end;

function ProductFile(P: Integer): String;
begin
  case P of
    PMf: Result := '{#MfFile}';
    PPl: Result := '{#PlFile}';
  else
    Result := '{#CoFile}';
  end;
end;

function ProductComponent(P: Integer): String;
begin
  case P of
    PMf: Result := 'obs\mf';
    PPl: Result := 'obs\pl';
  else
    Result := 'companion';
  end;
end;

{ The id of its line in the result. }
function ProductOutcome(P: Integer): String;
begin
  case P of
    PMf: Result := 'MF';
    PPl: Result := 'PL';
  else
    Result := 'CO';
  end;
end;

{ ---------- notes and the result ---------- }

{ LogText is English whatever the language (tests and support read the log); Shown is what the person reads. }
procedure Note(const Marker, LogText, Shown: String);
begin
  Log(Marker + ': ' + LogText);
  if Pos(Shown, Notes) = 0 then Notes := Notes + Shown + #13#10#13#10;
end;

{ One line of the result per id: a later line for the same id replaces the earlier one (a retry, a decision made
  again), so nothing is ever said twice. }
procedure SetOutcome(const Id, Shown: String);
var
  I: Integer;
begin
  for I := 0 to GetArrayLength(OutcomeIds) - 1 do
    if OutcomeIds[I] = Id then
    begin
      OutcomeTexts[I] := Shown;
      Exit;
    end;
  I := GetArrayLength(OutcomeIds);
  SetArrayLength(OutcomeIds, I + 1);
  SetArrayLength(OutcomeTexts, I + 1);
  OutcomeIds[I] := Id;
  OutcomeTexts[I] := Shown;
end;

{ A leftover that stays (B6): one sentence on the last page, each ending in its own Help link to Topic (a section of
  the help's setup page). Same rule: one sentence per id. Nothing on the last page acts on files. }
procedure SetFinish(const Id, Shown, Topic: String);
var
  I: Integer;
begin
  for I := 0 to GetArrayLength(FinIds) - 1 do
    if FinIds[I] = Id then
    begin
      FinTexts[I] := Shown;
      FinTopics[I] := Topic;
      Exit;
    end;
  I := GetArrayLength(FinIds);
  SetArrayLength(FinIds, I + 1);
  SetArrayLength(FinTexts, I + 1);
  SetArrayLength(FinTopics, I + 1);
  FinIds[I] := Id;
  FinTexts[I] := Shown;
  FinTopics[I] := Topic;
end;

{ One line per entry, each with a bullet, no blank line between: the last page stays short (hand test finding 20). }
function RenderLines(const Texts: TArrayOfString): String;
var
  I: Integer;
begin
  Result := '';
  for I := 0 to GetArrayLength(Texts) - 1 do
  begin
    if Result <> '' then Result := Result + #13#10;
    Result := Result + '• ' + Texts[I];
  end;
end;

function RenderOutcomes(): String;
begin
  Result := RenderLines(OutcomeTexts);
end;

procedure LogOutcomes(const Header: String);
var
  I: Integer;
begin
  for I := 0 to GetArrayLength(OutcomeTexts) - 1 do
    Log(Header + ' [' + OutcomeIds[I] + ']: ' + OutcomeTexts[I]);
  for I := 0 to GetArrayLength(FinTexts) - 1 do
    Log(Header + ' [' + FinIds[I] + '] (with Help: setup.html#' + FinTopics[I] + '): ' + FinTexts[I]);
end;

function YesNo(const Value: Boolean): String;
begin
  if Value then Result := 'yes' else Result := 'no';
end;

{ Spaces and line breaks off both ends. Not Pascal Script's own Trim, which goes through the ANSI code page: a preview
  in Japanese showed the notes on the choose page as question marks, and a user name or folder with letters outside
  that code page would break the same way. }
function TrimText(const S: String): String;
var
  First, Last: Integer;
begin
  First := 1;
  Last := Length(S);
  while (First <= Last) and (S[First] <= ' ') do First := First + 1;
  while (Last >= First) and (S[Last] <= ' ') do Last := Last - 1;
  Result := Copy(S, First, Last - First + 1);
end;

{ A button's caption as a sentence names it: without its access key, also the "(&F)" form some languages use. }
function ButtonName(S: String): String;
var
  P: Integer;
begin
  P := Pos('(&', S);
  if (P > 0) and (P + 3 <= Length(S)) and (S[P + 3] = ')') then Delete(S, P, 4);
  StringChangeEx(S, '&', '', True);
  Result := TrimText(S);
end;

{ ---------- the command line ---------- }

{ The value of /NAME=value on the command line, without quotes; '' when it is not there. Read argument by argument
  with ParamStr, which splits and unquotes the command line the way Inno Setup reads its own switches, so the value is
  the same whether the value alone is quoted (/LOADINF="C:\My Folder\setup.inf") or the whole switch is
  ("/LOADINF=C:\My Folder\setup.inf", "/TYPE=full"); up to 1.5.2 a whole quoted switch was cut at its first space or
  swallowed the switches after it. The last one given counts. }
function CmdValue(const Name: String): String;
var
  I: Integer;
  Arg: String;
begin
  Result := '';
  for I := 1 to ParamCount do
  begin
    Arg := ParamStr(I);
    if CompareText(Copy(Arg, 1, Length(Name) + 1), Name + '=') = 0 then
      Result := Copy(Arg, Length(Name) + 2, Length(Arg));
  end;
end;

{ True when the command line has the switch Name, alone (/ALLOWDOWNGRADE) or with a value (/COMPONENTS=...), quoted or
  not. Read argument by argument like CmdValue, so a switch counts only at the start of an argument: a folder or file
  name that happens to contain "/TYPE=" inside another switch's value does not. A bare /COMPONENTS, /TYPE or /LOADINF
  (no "=", which Inno Setup ignores) counts too: ChoiceAlreadyMade and SilentDefaultRun then treat the run as a
  choice already made, the cautious side. }
function SwitchGiven(const Name: String): Boolean;
var
  I: Integer;
  Arg: String;
begin
  Result := False;
  for I := 1 to ParamCount do
  begin
    Arg := ParamStr(I);
    if (CompareText(Arg, Name) = 0) or (CompareText(Copy(Arg, 1, Length(Name) + 1), Name + '=') = 0) then
      Result := True;
  end;
end;

{ True when a comma-separated list of names (as /COMPONENTS= and /TASKS= take them) names Item, selected. }
function ListNames(List: String; const Item: String): Boolean;
var
  P: Integer;
  Part: String;
begin
  Result := False;
  List := List + ',';
  while (List <> '') and not Result do
  begin
    P := Pos(',', List);
    Part := Lowercase(TrimText(Copy(List, 1, P - 1)));
    Delete(List, 1, P);
    if (Part <> '') and (Part[1] = '*') then Delete(Part, 1, 1);
    if Part = Lowercase(Item) then Result := True;
  end;
end;

{ The VJster extension stopped being a component: an old command line that names it still works, and says so. }
procedure LogIgnoredExtension();
var
  Wanted: String;
begin
  Wanted := CmdValue('/COMPONENTS');
  if ListNames(Wanted, 'vjsterext') or ListNames(Wanted, 'vjster') then
    Log('VJSTER-EXT-IGNORED: the VJster Chrome extension is no longer installed by setup (it is on the Chrome Web Store); "vjsterext" on the command line is ignored.');
end;

{ True when a /LOADINF file (saved by /SAVEINF) names the opendeck task. }
function LoadInfNamesOpenDeck(): Boolean;
var
  Lines: TArrayOfString;
  I, P: Integer;
  Line: String;
begin
  Result := False;
  if CmdValue('/LOADINF') = '' then Exit;
  if not LoadStringsFromFile(CmdValue('/LOADINF'), Lines) then Exit;
  for I := 0 to GetArrayLength(Lines) - 1 do
  begin
    Line := TrimText(Lines[I]);
    P := Pos('=', Line);
    if (P > 0) and (CompareText(TrimText(Copy(Line, 1, P - 1)), 'Tasks') = 0) and ListNames(Copy(Line, P + 1, Length(Line)), 'opendeck') then
      Result := True;
  end;
end;

{ A silent run that names neither components, a type other than "full", tasks nor a /LOADINF file: every part, as
  Inno Setup's default. Then the OpenDeck copy is added when the OpenDeck program is found, as every silent run
  without /TASKS did up to 1.5.2. /TYPE=full is that same default said out loud; any other /TYPE= is a choice like
  /COMPONENTS=, and then the copy is added only when /TASKS names it. }
function SilentDefaultRun(): Boolean;
begin
  Result := WizardSilent() and not SwitchGiven('/COMPONENTS') and not SwitchGiven('/TASKS') and
            not SwitchGiven('/MERGETASKS') and not SwitchGiven('/LOADINF') and
            ((CmdValue('/TYPE') = '') or (CompareText(CmdValue('/TYPE'), 'full') = 0));
end;

{ A choice that is already made and must stand: a silent run (every part, the "full" type),
  or components or a type named on the command line or in a saved /LOADINF file. }
function ChoiceAlreadyMade(): Boolean;
begin
  Result := WizardSilent() or SwitchGiven('/COMPONENTS') or SwitchGiven('/TYPE') or SwitchGiven('/LOADINF');
end;

{ ---------- version helpers ---------- }

function NextNumber(var S: String): Integer;
var
  P: Integer;
  Part: String;
begin
  P := Pos('.', S);
  if P = 0 then begin Part := S; S := ''; end
  else begin Part := Copy(S, 1, P - 1); Delete(S, 1, P); end;
  Result := StrToIntDef(TrimText(Part), 0);
end;

{ Compares dotted versions numerically; anything after '-' or '+' (pre-release, build) is ignored. }
function CompareVersions(A, B: String): Integer;
var
  P, I, X, Y: Integer;
begin
  P := Pos('-', A); if P > 0 then A := Copy(A, 1, P - 1);
  P := Pos('+', A); if P > 0 then A := Copy(A, 1, P - 1);
  P := Pos('-', B); if P > 0 then B := Copy(B, 1, P - 1);
  P := Pos('+', B); if P > 0 then B := Copy(B, 1, P - 1);
  Result := 0;
  for I := 1 to 4 do
  begin
    X := NextNumber(A); Y := NextNumber(B);
    if X > Y then begin Result := 1; Exit; end;
    if X < Y then begin Result := -1; Exit; end;
  end;
end;

{ ---------- the signed-in person ---------- }

{ Setup always runs as administrator. A standard user gets there by typing an administrator's name and password, and
  setup then runs as that administrator: HKCU and the user folders are the administrator's, not the person's who will
  use the suite. The person signed in is the one whose settings hive has this Windows session in it; their profile
  folder comes from the system's own list (HKLM ProfileList), which only an administrator can change. When that
  person and the elevated account are the same (the usual case), nothing differs. }
{ The account that owns Explorer (the desktop) in this Windows session, as a SID; '' when it cannot be told. }
function DesktopOwnerSid(Session: DWORD): String;
var
  Locator, Service, Found, Shell, Answer: Variant;
  I: Integer;
  Sid: String;
begin
  Result := '';
  try
    Locator := CreateOleObject('WbemScripting.SWbemLocator');
    Service := Locator.ConnectServer('.', 'root\CIMV2');
    Found := Service.ExecQuery('SELECT * FROM Win32_Process WHERE Name = ''explorer.exe'' AND SessionId = ' + IntToStr(Session));
    { Every Explorer in this session must be the same account's (an Explorer started "as administrator" beside the
      desktop's would make the first one found a guess): if they differ, or one cannot be asked, the owner is unknown. }
    for I := 0 to Found.Count - 1 do
    begin
      Shell := Found.ItemIndex(I);
      Answer := Shell.ExecMethod_('GetOwnerSid');
      if VarIsNull(Answer.Sid) then
      begin
        Result := '';
        Log('The desktop''s owner cannot be told: an Explorer of this session does not say whose it is.');
        Exit;
      end;
      Sid := Answer.Sid;
      if Result = '' then Result := Sid
      else if CompareText(Result, Sid) <> 0 then
      begin
        Result := '';
        Log('The desktop''s owner cannot be told: Explorer runs under more than one account in this session.');
        Exit;
      end;
    end;
  except
    Log('Could not ask who owns the desktop: ' + GetExceptionMessage);
    Result := '';
  end;
end;

{ A profile folder from the system's own list, for a SID; '' when there is none. }
function ProfileFolder(const Sid: String): String;
var
  Changed: Integer;
begin
  Result := '';
  if Sid = '' then Exit;
  if RegQueryStringValue(HKLM, ProfileListKey + Sid, 'ProfileImagePath', Result) then
  begin
    Changed := StringChangeEx(Result, '%SystemDrive%', ExpandConstant('{sd}'), True);
    if (Changed < 0) or not DirExists(Result) then Result := '';
  end
  else
    Result := '';
end;

function ProcessOwnerSid(Pid: DWORD): String; forward;

procedure FindSignedInUser();
var
  Names: TArrayOfString;
  I: Integer;
  Session: DWORD;
  Profile, Owner: String;
begin
  if SignedInChecked then Exit;
  SignedInChecked := True;
  SignedInSid := '';
  SignedInAppData := ExpandConstant('{userappdata}');
  SignedInLocalAppData := ExpandConstant('{localappdata}');
  Session := 0;
  if not ProcessIdToSessionId(GetCurrentProcessId(), Session) then Exit;
  if not RegGetSubkeyNames(HKEY_USERS, '', Names) then Exit;
  { First choice: whoever owns the desktop of this session. An elevating administrator's settings can carry this
    session's key as well, so the first match in the list below could be the administrator. }
  Owner := DesktopOwnerSid(Session);
  if (Owner <> '') and RegKeyExists(HKEY_USERS, Owner) then
  begin
    SignedInSid := Owner;
    SignedInByDesktop := True;
  end;
#ifdef LEFT_SILENT_TEST
  { CI only (a runner has no desktop of its own): the test names the person, so the moves' person check runs. }
  if CmdValue('/LEFTTESTSID') <> '' then
  begin
    SignedInSid := CmdValue('/LEFTTESTSID');
    SignedInByDesktop := True;
    Log('LEFT-TEST: the person is ' + SignedInSid + ' (CI test build).');
  end;
#endif
  for I := 0 to GetArrayLength(Names) - 1 do
    if ((Pos('S-1-5-21-', Names[I]) = 1) or (Pos('S-1-12-1-', Names[I]) = 1)) and (Pos('_Classes', Names[I]) = 0) then
      if (SignedInSid = '') and RegKeyExists(HKEY_USERS, Names[I] + '\Volatile Environment\' + IntToStr(Session)) then
        SignedInSid := Names[I];
  if SignedInSid = '' then
  begin
    SignedInByDesktop := False;
    Exit;
  end;
  Profile := ProfileFolder(SignedInSid);
  if (Profile <> '') and DirExists(Profile + '\AppData\Roaming') then
    SignedInAppData := Profile + '\AppData\Roaming';
  if (Profile <> '') and DirExists(Profile + '\AppData\Local') then
    SignedInLocalAppData := Profile + '\AppData\Local';
  if CompareText(SignedInAppData, ExpandConstant('{userappdata}')) <> 0 then
    Log('ORIGINAL-USER: setup was elevated with another account; per-user checks and the OpenDeck copy use ' + SignedInAppData + '.');
  { The desktop owner's own Local AppData, for the browser checks: their profile's, or setup's own when setup runs as
    them; never the administrator's in its place when their profile cannot be found. }
  if SignedInByDesktop then
  begin
    SignedInIsMe := CompareText(SignedInSid, ProcessOwnerSid(GetCurrentProcessId())) = 0;
    if (Profile <> '') and DirExists(Profile + '\AppData\Local') then SignedInOwnerLocalAppData := Profile + '\AppData\Local'
    else if SignedInIsMe then SignedInOwnerLocalAppData := ExpandConstant('{localappdata}');
  end;
end;

{ The signed-in person's Roaming AppData folder. }
function UserAppData(): String;
begin
  FindSignedInUser();
  Result := SignedInAppData;
end;

function OpenDeckPlugins(Param: String): String;
begin
  Result := UserAppData() + '\opendeck\plugins';
end;

function InstalledVersion(const AppId: String): String;
var
  Key: String;
begin
  Result := '';
  Key := UninstallRoot + '{' + AppId + '}_is1';
  FindSignedInUser();
  if not RegQueryStringValue(HKLM32, Key, 'DisplayVersion', Result) then
    if not RegQueryStringValue(HKLM64, Key, 'DisplayVersion', Result) then
      if not RegQueryStringValue(HKCU, Key, 'DisplayVersion', Result) then
        if (SignedInSid = '') or not RegQueryStringValue(HKEY_USERS, SignedInSid + '\' + Key, 'DisplayVersion', Result) then
          Result := '';
end;

{ The version a manifest names: "Version": "1.5.0.0" in a Stream Deck plugin. The first value under that name that
  looks like a version (it has a dot) counts, so the Node.js "Version": "24" further down a plugin's manifest is
  passed over. '' when the file or the field is missing. }
function ManifestVersion(const FileName, Field: String): String;
var
  Raw: AnsiString;
  Text, Value: String;
  P, Q, Guard: Integer;
begin
  Result := '';
  if not LoadStringFromFile(FileName, Raw) then Exit;
  Text := String(Raw);
  Guard := 0;
  while (Result = '') and (Guard < 50) do
  begin
    Guard := Guard + 1;
    P := Pos('"' + Field + '"', Text);
    if P = 0 then Exit;
    Delete(Text, 1, P + Length(Field) + 1);
    P := Pos('"', Text);
    if P = 0 then Exit;
    Value := Copy(Text, P + 1, Length(Text));
    Q := Pos('"', Value);
    if Q = 0 then Exit;
    Value := Copy(Value, 1, Q - 1);
    if (Pos('.', Value) > 0) and (Length(Value) < 40) then Result := Value;
  end;
end;

{ A version as every line on setup's pages shows it: three parts. A Stream Deck manifest names four ("1.6.0.0"); a
  fourth part of 0 is left off (hand test 2026-11-30, F7), any other is kept, so two versions never look the same. }
function ShownVersion(const Version: String): String;
var
  I, Dots, Last: Integer;
begin
  Result := Version;
  Dots := 0;
  Last := 0;
  for I := 1 to Length(Version) do
    if Version[I] = '.' then
    begin
      Dots := Dots + 1;
      Last := I;
    end;
  if (Dots = 3) and (Copy(Version, Last, Length(Version)) = '.0') then Result := Copy(Version, 1, Last - 1);
end;

{ True when the copy on disk is newer than the one this setup carries: it is kept, as for the plugins. }
function NewerOnDisk(const Name, ShownKey, ManifestFile, Field, Bundled: String): Boolean;
var
  Have: String;
begin
  Have := ManifestVersion(ManifestFile, Field);
  Result := (Have <> '') and (CompareVersions(Have, Bundled) > 0);
  if Result and SwitchGiven('/ALLOWDOWNGRADE') then
  begin
    Log('Downgrade of ' + Name + ' allowed by /ALLOWDOWNGRADE.');
    Result := False;
  end;
  if Result then
    Note('SKIP-NEWER', Name + ' ' + Have + ' is already there; setup carries ' + Bundled + ', so it is left as it is.',
      FmtMessage(CustomMessage(ShownKey), [ShownVersion(Have), Bundled]));
end;

{ A folder with something in it (an empty folder is not a plugin). }
function FolderHasEntries(const Folder: String): Boolean;
var
  Found: TFindRec;
begin
  Result := False;
  if FindFirst(Folder + '\*', Found) then
  begin
    try
      repeat
        if (Found.Name <> '.') and (Found.Name <> '..') then Result := True;
      until Result or not FindNext(Found);
    finally
      FindClose(Found);
    end;
  end;
end;

{ True when the folder's contents can be listed (it is there and this account may read it). }
function FolderListable(const Folder: String): Boolean;
var
  Found: TFindRec;
begin
  Result := FindFirst(Folder + '\*', Found);
  if Result then FindClose(Found);
end;

function StreamDeckPluginsFolder(): String;
begin
  Result := UserAppData() + '\Elgato\StreamDeck\Plugins';
end;

function OwnStreamDeckManifest(): String;
begin
  Result := StreamDeckPluginsFolder() + '\' + OwnPluginFolder + '\manifest.json';
end;

function OwnOpenDeckFolder(): String;
begin
  Result := OpenDeckPlugins('') + '\' + OwnPluginFolder;
end;

{ ---------- environment checks ---------- }

function ProcessRunning(const Name: String): Boolean;
var
  Locator, Service, Found: Variant;
begin
  Result := False;
  try
    Locator := CreateOleObject('WbemScripting.SWbemLocator');
    Service := Locator.ConnectServer('.', 'root\CIMV2');
    Found := Service.ExecQuery('SELECT ProcessId FROM Win32_Process WHERE Name = ''' + Name + '''');
    Result := Found.Count > 0;
  except
    Log('Could not check running processes: ' + GetExceptionMessage);
  end;
end;

{ Whether OBS runs: 0 no, 1 yes, -1 setup cannot tell (the process query failed). The install and uninstall preflights
  count -1 as running, as the OpenDeck guard does (Codex final review, finding 5): "could not ask" is never "not running". }
function ObsState(): Integer;
var
  Locator, Service, Found: Variant;
begin
  Result := -1;
  try
    Locator := CreateOleObject('WbemScripting.SWbemLocator');
    Service := Locator.ConnectServer('.', 'root\CIMV2');
    Found := Service.ExecQuery('SELECT ProcessId FROM Win32_Process WHERE Name = ''obs64.exe'' OR Name = ''obs32.exe''');
    if Found.Count > 0 then Result := 1 else Result := 0;
  except
    Log('Could not check whether OBS is running: ' + GetExceptionMessage);
    Result := -1;
  end;
#ifdef LEFT_SILENT_TEST
  { CI only: the query made to fail, so the preflights' "cannot tell" is tested on its own. }
  if SwitchGiven('/OBSTESTPROCUNKNOWN') then Result := -1;
#endif
#ifdef BREAK_OBSUNKNOWN_GUARD
  if Result = -1 then Result := 0;
#endif
end;

{ OBS runs, or setup cannot tell: either way nothing OBS holds is changed. }
function ObsRunning(): Boolean;
begin
  Result := ObsState() <> 0;
end;

{ The Store edition's state in one user's settings: present, absent or unknown (store-state.iss, the same file
  FadesterCompanion.iss includes; Codex review 3). }
#include "store-state.iss"

{ The Store edition for the person at this desktop, decided once per run: their own package list (store-state.iss),
  HKCU only when setup runs as them, else their settings hive (an elevating administrator's own Store copy never
  counts; Codex review 4). The person must be the desktop's owner, found for sure (SignedInByDesktop); otherwise, or
  when the list cannot be read, the answer is unknown: the Companion is not installed and the last page says why
  (CoStoreUnknown, the Companion's own setup's sentence). }
function StoreEditionState(): Integer;
var
  Me: String;
begin
  if StoreStateKnown then
  begin
    Result := StoreStateCached;
    Exit;
  end;
  FindSignedInUser();
  Me := ProcessOwnerSid(GetCurrentProcessId());
  if not SignedInByDesktop or (SignedInSid = '') then
  begin
    Result := StoreUnknown;
    Log('STORE-EDITION: the person at this desktop cannot be told; whether the Microsoft Store edition is installed is unknown.');
  end
  else if (Me <> '') and (CompareText(SignedInSid, Me) = 0) then
  begin
    Result := StoreState(HKCU, '');
    Log('STORE-EDITION: looked in the settings of the person at this desktop, which setup runs as (HKCU): ' + IntToStr(Result) + '.');
  end
  else if RegKeyExists(HKEY_USERS, SignedInSid) then
  begin
    Result := StoreState(HKEY_USERS, SignedInSid + '\');
    Log('STORE-EDITION: looked in the settings of the person at this desktop (HKEY_USERS\' + SignedInSid + '): ' + IntToStr(Result) + '.');
  end
  else
  begin
    Result := StoreUnknown;
    Log('STORE-EDITION: the settings of the person at this desktop are not loaded; whether the Microsoft Store edition is installed is unknown.');
  end;
#ifdef BREAK_STORE_GUARD
  Result := StoreAbsent;
#endif
  StoreStateCached := Result;
  StoreStateKnown := True;
end;

{ Installed for the person at this desktop: the line is greyed and the Companion's installer is not run. }
function StoreEditionInstalled(): Boolean;
begin
  Result := StoreEditionState() = StorePresent;
end;

{ Setup cannot tell: the Companion's installer is not run either (it would refuse), and the last page says why. }
function StoreEditionUnknown(): Boolean;
begin
  Result := StoreEditionState() = StoreUnknown;
end;
function StandaloneVjsterPresent(): Boolean;
begin
  Result := DirExists(StreamDeckPluginsFolder() + '\com.jbrick2070.vjster.sdPlugin') or
            DirExists(OpenDeckPlugins('') + '\com.jbrick2070.vjster.sdPlugin');
#ifdef BREAK_VJSTER_GUARD
  Result := False;
#endif
end;

function OldVisualSidechainPresent(): Boolean;
begin
  Result := (InstalledVersion(OldVsAppId) <> '') or
            DirExists(ExpandConstant('{commonappdata}\obs-studio\plugins\visual-sidechain'));
end;

{ After setup, only the plugin folder counts: an old uninstall entry whose uninstaller is gone can outlive the plugin. }
function OldVisualSidechainFolderPresent(): Boolean;
begin
  Result := DirExists(ExpandConstant('{commonappdata}\obs-studio\plugins\visual-sidechain'));
end;

function StreamDeckExe(): String;
begin
  Result := ExpandConstant('{commonpf64}\Elgato\StreamDeck\StreamDeck.exe');
  if not FileExists(Result) then Result := '';
end;

{ The Stream Deck app: its program or the signed-in person's settings folder. }
function StreamDeckAppPresent(): Boolean;
begin
  Result := (StreamDeckExe() <> '') or DirExists(UserAppData() + '\Elgato\StreamDeck');
end;

{ An uninstall entry called OpenDeck under one root ('<SID>\' prefix for HKEY_USERS). }
function OpenDeckEntryUnder(Root: Integer; const Prefix: String): Boolean;
var
  Names: TArrayOfString;
  I: Integer;
  Shown: String;
begin
  Result := False;
  if RegGetSubkeyNames(Root, Prefix + UninstallKey, Names) then
    for I := 0 to GetArrayLength(Names) - 1 do
      if RegQueryStringValue(Root, Prefix + UninstallRoot + Names[I], 'DisplayName', Shown) then
        if (CompareText(TrimText(Shown), 'OpenDeck') = 0) or (Pos('OPENDECK ', Uppercase(TrimText(Shown))) = 1) then
          Result := True;
end;

{ The OpenDeck PROGRAM, not its settings folder (a leftover %APPDATA%\opendeck says nothing): its uninstall entry,
  per machine or for the signed-in person, its program in the usual per-user and per-machine places, or OpenDeck
  running now. }
function ProcessState(const Name: String): Integer; forward;

function OpenDeckProgramPresent(): Boolean;
var
  Found: Boolean;
begin
  if OpenDeckProgram = 0 then
  begin
    FindSignedInUser();
    Found := OpenDeckEntryUnder(HKLM64, '') or OpenDeckEntryUnder(HKLM32, '') or OpenDeckEntryUnder(HKCU, '');
    if not Found and (SignedInSid <> '') then Found := OpenDeckEntryUnder(HKEY_USERS, SignedInSid + '\');
    if not Found then
      Found := FileExists(SignedInLocalAppData + '\OpenDeck\opendeck.exe') or
               FileExists(SignedInLocalAppData + '\Programs\OpenDeck\opendeck.exe') or
               FileExists(ExpandConstant('{commonpf64}\OpenDeck\opendeck.exe')) or
               FileExists(ExpandConstant('{commonpf32}\OpenDeck\opendeck.exe')) or
               (ProcessState('opendeck.exe') = 1);
    if Found then
    begin
      OpenDeckProgram := 1;
      Log('OPENDECK: the OpenDeck program was found.');
    end
    else
    begin
      OpenDeckProgram := 2;
      if DirExists(UserAppData() + '\opendeck') then
        Log('OPENDECK: no OpenDeck program found; the leftover settings folder ' + UserAppData() + '\opendeck does not count.')
      else
        Log('OPENDECK: no OpenDeck program found.');
    end;
  end;
  Result := OpenDeckProgram = 1;
end;

function OpenDeckNamedOnCommandLine(): Boolean;
begin
  Result := ListNames(CmdValue('/TASKS'), 'opendeck') or ListNames(CmdValue('/MERGETASKS'), 'opendeck');
end;

{ The "opendeck" line of the components list (its Check): there when the OpenDeck program is found, or the command
  line or a /LOADINF file names the opendeck task (a portable OpenDeck). }
function OpenDeckLineShown(): Boolean;
begin
  Result := OpenDeckProgramPresent() or OpenDeckNamedOnCommandLine() or LoadInfNamesOpenDeck();
end;

{ Whether Fadester for OBS goes into OpenDeck in this run: the OpenDeck line on the choose page; in a silent run
  /TASKS="opendeck" (or a /LOADINF file that names it), or, when the command line names neither components nor tasks,
  the OpenDeck program being found (the default as before). /COMPONENTS=streamdeck alone never selects it, and a silent
  run never reads the "opendeck" component. }
function OpenDeckChosen(): Boolean;
begin
  if WizardSilent() or not ChooseReady then
  begin
    Result := WizardIsTaskSelected('opendeck');
    if not Result and SilentDefaultRun() and OpenDeckProgramPresent() then Result := True;
  end
  else
    Result := OpenDeckLineThere and WizardIsComponentSelected('opendeck');
end;

{ OpenDeck's copy: decided once, so the note and the log line appear once. }
function OpenDeckDecide(): Integer;
begin
  if OpenDeckCopy = 0 then
  begin
    OpenDeckCopy := 1;
    if NewerOnDisk('Fadester for OBS in OpenDeck', 'NoteNewerOpenDeck', OwnOpenDeckFolder() + '\manifest.json', 'Version', '{#SdVersion}') then
      OpenDeckCopy := 2;
  end;
  Result := OpenDeckCopy;
end;

function OpenDeckWriteSafe(): Boolean; forward;

{ [Files] asks once per file. Never into a folder that is a link, or for a person setup cannot tell for sure when it
  runs as another account (OpenDeckWriteSafe). }
function OpenDeckCopyWanted(): Boolean;
begin
  Result := OpenDeckChosen() and (OpenDeckDecide() = 1) and OpenDeckWriteSafe();
end;

{ Up to 0.9.x Fadester for OBS had another ID, com.jbrick2070.fadester-for-obs. Stream Deck holds the two IDs as two
  plugins: both in the action list, their VJster parts contending for port 48150. Its folder in Stream Deck is what
  counts, when there is something in it: the manifest is not relied on, so a copy whose manifest cannot be read is
  still seen (to be safe; no such copy is known), and an empty folder is not a plugin. }
function OldIdPluginPresent(): Boolean;
begin
  Result := FolderHasEntries(StreamDeckPluginsFolder() + '\' + OldPluginFolder);
#ifdef BREAK_OLDID_GUARD
  Result := False;
#endif
end;

{ Its version in brackets with a space before, for a sentence, in three parts: ' (0.9.0)'. Nothing when it cannot be
  read. }
function OldIdPluginInBrackets(): String;
begin
  Result := ShownVersion(ManifestVersion(StreamDeckPluginsFolder() + '\' + OldPluginFolder + '\manifest.json', 'Version'));
  if Result <> '' then Result := ' (' + Result + ')';
end;

{ The pre-0.10 copy in OpenDeck: only a warning (OpenDeck holds plugins by folder; this setup's copy has another). }
function OldIdInOpenDeck(): Boolean;
begin
  Result := FolderHasEntries(OpenDeckPlugins('') + '\' + OldPluginFolder);
end;

{ Stream Deck removes a plugin by renaming its folder to "<folder>.uninstall" and deleting that later; until it has
  (it may wait for its own restart), it does not install the plugin again (hand test 2026-11-28, finding 24). Either
  ID counts, in the signed-in person's Stream Deck. Setup never deletes these folders: they are Stream Deck's. }
function SdPendingFolder(): String;
begin
  Result := '';
  { Each name on its own: both can be there. }
  if DirExists(StreamDeckPluginsFolder() + '\' + OwnPluginFolder + '.uninstall') then
    Result := StreamDeckPluginsFolder() + '\' + OwnPluginFolder + '.uninstall';
  if DirExists(StreamDeckPluginsFolder() + '\' + OldPluginFolder + '.uninstall') then
  begin
    if Result <> '' then Result := Result + '; ';
    Result := Result + StreamDeckPluginsFolder() + '\' + OldPluginFolder + '.uninstall';
  end;
#ifdef BREAK_PENDING_GUARD
  Result := '';
#endif
end;

function SdPendingRemoval(): Boolean;
begin
  Result := SdPendingFolder() <> '';
end;

{ ---------- leftovers setup can move aside (help everywhere and tidy, design v2, B1-B3) ---------- }

{ Whether a program is running: 0 no, 1 yes, -1 setup cannot tell (the query failed). Only 0 allows a move: unlike
  ProcessRunning (kept for its old callers), this never takes "could not ask" for "not running". }
function ProcessState(const Name: String): Integer;
var
  Locator, Service, Found: Variant;
begin
  Result := -1;
  try
    Locator := CreateOleObject('WbemScripting.SWbemLocator');
    Service := Locator.ConnectServer('.', 'root\CIMV2');
    Found := Service.ExecQuery('SELECT ProcessId FROM Win32_Process WHERE Name = ''' + Name + '''');
    if Found.Count > 0 then Result := 1 else Result := 0;
  except
    Log('Could not check whether ' + Name + ' is running: ' + GetExceptionMessage);
    Result := -1;
  end;
#ifdef LEFT_SILENT_TEST
  { CI only: the query made to fail, so the guard below is tested on its own. }
  if SwitchGiven('/LEFTTESTPROCUNKNOWN') then Result := -1;
#endif
#ifdef BREAK_LEFT_UNKNOWN_GUARD
  if Result = -1 then Result := 0;
#endif
end;

{ A file or folder that is there, can be read, and is no junction or symbolic link. }
function AttributesSafe(const Path: String): Boolean;
var
  A: DWORD;
begin
  A := GetFileAttributesW(Path);
  Result := (A <> InvalidAttributes) and ((A and ReparsePoint) = 0);
end;

{ Opening as the person at this desktop, verified: RunsAsDesktopOwner, HandToDesktop (shared with FadesterCompanion.iss,
  so the finish-page actions, Help and the Stream Deck hand-off run as the desktop's owner, as the Companion's own setup
  does). }
#include "hand-to-desktop.iss"

procedure ShowAddress(const Url: String); forward;

{ Path and every folder above it, up to and including Stop (a profile folder), checked one by one: each is there, can
  be read and is no link. With AllowMissing, parts at the end that are not there yet (a backup folder still to be
  made) are passed over; what is there is still checked. Path must be inside Stop. }
function PathChainSafe(Path: String; const Stop: String; AllowMissing: Boolean): Boolean;
var
  A: DWORD;
  Guard, Err: Integer;
  SeenExisting: Boolean;
begin
  Result := False;
  Path := RemoveBackslash(Path);
  if (Stop = '') or ((CompareText(Path, Stop) <> 0) and (CompareText(Copy(Path, 1, Length(Stop) + 1), AddBackslash(Stop)) <> 0)) then
  begin
    Log('LEFT-PATH: ' + Path + ' is not inside ' + Stop + '.');
    Exit;
  end;
  Guard := 0;
  SeenExisting := False;
  while Guard < 40 do
  begin
    Guard := Guard + 1;
    A := GetFileAttributesW(Path);
    Err := DLLGetLastError();
    if A <> InvalidAttributes then
    begin
      SeenExisting := True;
      if (A and ReparsePoint) <> 0 then
      begin
        Log('LEFT-PATH: ' + Path + ' is a junction or a symbolic link.');
        Exit;
      end;
#ifdef BREAK_LEFT_REPARSE_GUARD
      { CI's mutation run: only the path itself is checked, not the folders above it. }
      Result := True;
      Exit;
#endif
    end
    { Fails closed: only the tail of a path still to be made may be missing, and only "not found" counts as missing
      (an access error is not); once an existing folder was met, every folder above it, the profile folder included,
      must be there and readable. }
    else if not AllowMissing or SeenExisting or (CompareText(Path, Stop) = 0) or ((Err <> 2) and (Err <> 3)) then
    begin
      Log('LEFT-PATH: ' + Path + ' is not there or cannot be read (error ' + IntToStr(Err) + ').');
      Exit;
    end;
    if CompareText(Path, Stop) = 0 then
    begin
      Result := True;
      Exit;
    end;
    Path := ExtractFileDir(Path);
    if Length(Path) < Length(Stop) then Exit;
  end;
end;

{ Everything already inside Folder, at any depth, checked before the elevated recursive copy writes into it (Codex
  review of 1.6.0, r1, 2): no junction or symbolic link anywhere (a link at <plugin>\bin would send the copy's writes
  into another folder), every folder listed. A Folder not there yet passes (nothing to follow). Fails closed past 16
  levels or 20000 entries. Reads only. }
function TreeLinkFree(const Folder: String; Depth: Integer; var Entries: Integer): Boolean;
var
  Found: TFindRec;
  Name: String;
  Subs: TArrayOfString;
  I, Err: Integer;
  A: DWORD;
  Stop: Boolean;
begin
  Result := False;
#ifdef BREAK_OD_TREE_GUARD
  { CI's mutation run: what is inside the folder is not looked at. }
  Result := True;
  Exit;
#endif
  if Depth = 0 then
  begin
    { Not there yet ("not found" only, never an access error): nothing inside to follow. }
    A := GetFileAttributesW(Folder);
    Err := DLLGetLastError();
    if (A = InvalidAttributes) and ((Err = 2) or (Err = 3)) then
    begin
      Result := True;
      Exit;
    end;
  end;
  if Depth > 16 then
  begin
    Log('OD-TREE: too deep at ' + Folder + '.');
    Exit;
  end;
  if not AttributesSafe(Folder) then
  begin
    Log('OD-TREE: ' + Folder + ' is a junction or a symbolic link, or cannot be read.');
    Exit;
  end;
  if not FindFirst(Folder + '\*', Found) then
  begin
    Log('OD-TREE: ' + Folder + ' cannot be listed.');
    Exit;
  end;
  SetArrayLength(Subs, 0);
  Stop := False;
  try
    repeat
      Name := Found.Name;
      if (Name <> '.') and (Name <> '..') then
      begin
        Entries := Entries + 1;
        if Entries > 20000 then
        begin
          Log('OD-TREE: more than 20000 entries in ' + Folder + '.');
          Stop := True;
        end
        else if (Found.Attributes and ReparsePoint) <> 0 then
        begin
          Log('OD-TREE: ' + Folder + '\' + Name + ' is a junction or a symbolic link.');
          Stop := True;
        end
        else if (Found.Attributes and FILE_ATTRIBUTE_DIRECTORY) <> 0 then
        begin
          I := GetArrayLength(Subs);
          SetArrayLength(Subs, I + 1);
          Subs[I] := Folder + '\' + Name;
        end;
      end;
    until Stop or not FindNext(Found);
  finally
    FindClose(Found);
  end;
  if Stop then Exit;
  for I := 0 to GetArrayLength(Subs) - 1 do
    if not TreeLinkFree(Subs[I], Depth + 1, Entries) then Exit;
  Result := True;
end;

{ Counts Needle in the .json files under Folder (and its folders, at most Depth 8 deep and 5000 files in all). False
  (unknown) when anything could not be looked at: a link, a folder that cannot be listed, a file that cannot be read,
  or a limit reached. Reads only. }
function CountRefsIn(const Folder, Needle: String; Depth: Integer; Recovery: Boolean; var Count, Files: Integer): Boolean;
var
  Found: TFindRec;
  Raw: AnsiString;
  Text, Name: String;
  Subs: TArrayOfString;
  I: Integer;
  Stop: Boolean;
begin
  Result := False;
  if Depth > 8 then
  begin
    Log('LEFT-SCAN: too deep at ' + Folder + '; unknown.');
    Exit;
  end;
  if not AttributesSafe(Folder) then
  begin
    Log('LEFT-SCAN: ' + Folder + ' is a link or cannot be read; unknown.');
    Exit;
  end;
  if not FindFirst(Folder + '\*', Found) then
  begin
    Log('LEFT-SCAN: ' + Folder + ' cannot be listed; unknown.');
    Exit;
  end;
  SetArrayLength(Subs, 0);
  Stop := False;
  try
    repeat
      Name := Found.Name;
      if (Name <> '.') and (Name <> '..') then
      begin
        if (Found.Attributes and ReparsePoint) <> 0 then
        begin
          Log('LEFT-SCAN: ' + Folder + '\' + Name + ' is a junction or a symbolic link: not looked into; unknown.');
          Stop := True;
        end
        else if (Found.Attributes and FILE_ATTRIBUTE_DIRECTORY) <> 0 then
        begin
          I := GetArrayLength(Subs);
          SetArrayLength(Subs, I + 1);
          Subs[I] := Folder + '\' + Name;
        end
        else if Recovery and ((CompareText(Copy(Name, Length(Name) - 8, 9), '.json.bak') = 0) or (CompareText(Copy(Name, Length(Name) - 9, 10), '.json.temp') = 0)) then
        begin
          { OpenDeck's recovery file of a save that did not finish: it may bring old keys back when OpenDeck starts. }
          Log('LEFT-SCAN: ' + Folder + '\' + Name + ' is OpenDeck''s recovery file of an unfinished save; unknown.');
          Stop := True;
        end
        else if CompareText(ExtractFileExt(Name), '.json') = 0 then
        begin
          Files := Files + 1;
          if Files > 5000 then
          begin
            Log('LEFT-SCAN: more than 5000 files; unknown.');
            Stop := True;
          end
          else if not LoadStringFromFile(Folder + '\' + Name, Raw) then
          begin
            Log('LEFT-SCAN: ' + Folder + '\' + Name + ' cannot be read; unknown.');
            Stop := True;
          end
          else
          begin
            Text := String(Raw);
            Count := Count + StringChangeEx(Text, Needle, '', True);
          end;
        end;
      end;
    until Stop or not FindNext(Found);
  finally
    FindClose(Found);
  end;
  if Stop then Exit;
  for I := 0 to GetArrayLength(Subs) - 1 do
    if not CountRefsIn(Subs[I], Needle, Depth + 1, Recovery, Count, Files) then Exit;
  Result := True;
end;

{ How many places in one app's layouts use a plugin (Needle: its ID with the quote before it). Stream Deck: its
  ProfilesV3 and ProfilesV2 folders; OpenDeck: its profiles folder. False (unknown) when the folder is missing while the
  app is there, or anything could not be looked at. Reads only (the OpenDeck upgrade's helper is the only writer). }
function ProfileRefs(App: Integer; const Needle: String; var Count: Integer): Boolean;
var
  Files: Integer;
  Root: String;
  Any: Boolean;
begin
  Count := 0;
  Files := 0;
  Result := False;
  if App = LeftAppSd then
  begin
    Root := UserAppData() + '\Elgato\StreamDeck';
    Any := False;
    Result := True;
    if DirExists(Root + '\ProfilesV3') then begin Any := True; Result := CountRefsIn(Root + '\ProfilesV3', Needle, 1, False, Count, Files); end;
    if Result and DirExists(Root + '\ProfilesV2') then begin Any := True; Result := CountRefsIn(Root + '\ProfilesV2', Needle, 1, False, Count, Files); end;
    if not Any then
    begin
      Log('LEFT-SCAN: Stream Deck has no ProfilesV3 or ProfilesV2 folder; unknown.');
      Result := False;
    end;
  end
  else
  begin
    Root := UserAppData() + '\opendeck\profiles';
    if DirExists(Root) then Result := CountRefsIn(Root, Needle, 1, True, Count, Files)
    else if (GetFileAttributesW(Root) = InvalidAttributes) and ((DLLGetLastError() = 2) or (DLLGetLastError() = 3)) then
    begin
      { No profiles folder at all (OpenDeck never saved a layout): no key can use anything. Only "not there" counts;
        a folder setup cannot read stays unknown. }
      Result := True;
      Log('LEFT-SCAN: OpenDeck has no profiles folder; no key uses it.');
    end
    else Log('LEFT-SCAN: OpenDeck''s profiles folder cannot be read; unknown.');
  end;
#ifdef BREAK_LEFT_COUNT_GUARD
  { CI's mutation run: "could not check" taken for "no keys use it". }
  if not Result then
  begin
    Result := True;
    Count := 0;
  end;
#endif
end;

function LeftApp(Id: Integer): Integer;
begin
  if (Id = LVjsterSd) or (Id = LSdPending) or (Id = LSdPendingOld) then Result := LeftAppSd else Result := LeftAppOd;
end;

function LeftAppName(Id: Integer): String;
begin
  if LeftApp(Id) = LeftAppSd then Result := 'Stream Deck' else Result := 'OpenDeck';
end;

function LeftAppExe(Id: Integer): String;
begin
  if LeftApp(Id) = LeftAppSd then Result := 'StreamDeck.exe' else Result := 'opendeck.exe';
end;

function LeftMarker(Id: Integer): String;
begin
  case Id of
    LVjsterSd: Result := 'LEFT-VJSTER-SD';
    LVjsterOd: Result := 'LEFT-VJSTER-OD';
    LSdPending: Result := 'LEFT-SD-PENDING';
    LSdPendingOld: Result := 'LEFT-SD-PENDING-OLD';
  else
    Result := 'LEFT-OLDID-OD';
  end;
end;

function LeftFolderName(Id: Integer): String;
begin
  if Id = LOldIdOd then Result := OldPluginFolder
  else if Id = LSdPending then Result := OwnPluginFolder + '.uninstall'
  else if Id = LSdPendingOld then Result := OldPluginFolder + '.uninstall'
  else Result := VjsterPluginFolder;
end;

{ The allow-list: each line has exactly one folder, built from constants and the signed-in person's own AppData. The
  live Fadester for OBS (io.github...sdPlugin) is never on it; Stream Deck's own ".uninstall" folder of it is (OD-B). }
function LeftSource(Id: Integer): String;
begin
  if LeftApp(Id) = LeftAppSd then Result := StreamDeckPluginsFolder() + '\' + LeftFolderName(Id)
  else Result := OpenDeckPlugins('') + '\' + LeftFolderName(Id);
#ifdef LEFT_SILENT_TEST
  { CI only: a wrong folder handed to the move, so the allow-list check is tested on its own. }
  if (CmdValue('/LEFTTESTSOURCE') <> '') and (Id = LVjsterSd) then Result := CmdValue('/LEFTTESTSOURCE');
#endif
end;

function LeftAllowListed(Id: Integer; const Source: String): Boolean;
var
  Wanted: String;
begin
  if LeftApp(Id) = LeftAppSd then Wanted := StreamDeckPluginsFolder() + '\' + LeftFolderName(Id)
  else Wanted := OpenDeckPlugins('') + '\' + LeftFolderName(Id);
  Result := (CompareText(Source, Wanted) = 0) and (CompareText(ExtractFileName(Source), OwnPluginFolder) <> 0);
#ifdef BREAK_LEFT_ALLOWLIST_GUARD
  { CI's mutation run: any plugin folder would do. }
  Result := Pos('.sdplugin', Lowercase(Source)) > 0;
#endif
end;

{ The ID a line's layouts are searched for. }
function LeftNeedle(Id: Integer): String;
begin
  if Id = LOldIdOd then Result := '"com.jbrick2070.fadester-for-obs.' else Result := '"com.jbrick2070.vjster.';
end;

{ The person at this PC is known for sure: the owner of this session's desktop, with a profile folder in the system's
  list. Moves need this; a guess (the first matching settings hive) is not enough. }
function LeftUserKnown(): Boolean;
begin
  FindSignedInUser();
  Result := SignedInByDesktop and (SignedInSid <> '') and (ProfileFolder(SignedInSid) <> '');
#ifdef BREAK_LEFT_SILENT_GUARD
  Result := True;
#endif
#ifdef BREAK_OD_SILENT_GUARD
  Result := True;
#endif
#ifdef BREAK_LEFT_USER_GUARD
  { CI's mutation run: the account setup runs as, whoever it is. }
  Result := True;
#endif
end;

{ The person's profile folder (C:\Users\<name>): the system's list for a known person; for the mutation run, the
  folder above the AppData setup uses. }
function LeftProfile(): String;
begin
  FindSignedInUser();
  Result := ProfileFolder(SignedInSid);
#ifdef BREAK_LEFT_SILENT_GUARD
  if Result = '' then Result := ExtractFileDir(ExtractFileDir(UserAppData()));
#endif
#ifdef BREAK_OD_SILENT_GUARD
  if Result = '' then Result := ExtractFileDir(ExtractFileDir(UserAppData()));
#endif
#ifdef BREAK_LEFT_USER_GUARD
  if (Result = '') or (CompareText(UserAppData(), Result + '\AppData\Roaming') <> 0) then Result := ExtractFileDir(ExtractFileDir(UserAppData()));
#endif
end;

{ The folder this run moves things to: <LocalAppData>\Fadester Suite\Moved aside. }
function MovedAsideRoot(): String;
begin
  FindSignedInUser();
  Result := SignedInLocalAppData + '\Fadester Suite\Moved aside';
#ifdef BREAK_LEFT_USER_GUARD
  Result := LeftProfile() + '\AppData\Local\Fadester Suite\Moved aside';
#endif
#ifdef LEFT_SILENT_TEST
  { CI only: the tests' own folder, so a test never touches real backups. }
  if CmdValue('/LEFTTESTROOT') <> '' then Result := RemoveBackslash(CmdValue('/LEFTTESTROOT'));
#endif
end;

{ This setup's Fadester for OBS is in that app (or, for OpenDeck, written in this run): the replacement is there. }
function LeftReplacementThere(Id: Integer; AfterFiles: Boolean): Boolean;
var
  Have: String;
begin
  if LeftApp(Id) = LeftAppSd then
  begin
    Have := ManifestVersion(OwnStreamDeckManifest(), 'Version');
    Result := (Have <> '') and (CompareVersions(Have, '0.9.0') >= 0) and
              not DirExists(StreamDeckPluginsFolder() + '\' + OwnPluginFolder + '.uninstall');
  end
  else
  begin
    Result := FileExists(OwnOpenDeckFolder() + '\manifest.json');
    if not Result and not AfterFiles then Result := OpenDeckCopyWanted();
  end;
end;

function LeftDetectedNow(Id: Integer): Boolean;
begin
  if Id = LOldIdOd then Result := FolderHasEntries(LeftSource(Id))
  else Result := DirExists(LeftSource(Id));
  if (Id = LSdPending) or (Id = LSdPendingOld) then
  begin
    Result := Result and (Pos(LeftSource(Id), SdPendingFolder()) > 0);
    Exit;
  end;
#ifdef BREAK_VJSTER_GUARD
  if Id <> LOldIdOd then Result := False;
#endif
end;

function StreamDeckOfferWanted(): Boolean; forward;

{ The one source of truth for the leftovers: from disk, every time it is asked. Detected: on disk (logged, and said
  on the last page when it stays). Offered (replaced during Install; no tick box, hand test 2026-11-30, F5): only with
  a person at the screen, the person known for sure, and this setup's Fadester for OBS in that same app (or going to
  Stream Deck now, for Stream Deck's unfinished removal). The separate VJster plugin in Stream Deck only when a complete
  scan of Stream Deck's layouts found nothing that uses it (Stream Deck's layouts are never written); the OpenDeck ones
  whenever an old copy is there, as the person is assumed to want the upgrade (F1, F5). }
procedure CollectLeftovers();
var
  Id, Refs: Integer;
  Known, Interactive: Boolean;
  Ids: String;
begin
  if GetArrayLength(LeftDetected) <> LeftCount then
  begin
    SetArrayLength(LeftDetected, LeftCount);
    SetArrayLength(LeftOffered, LeftCount);
    SetArrayLength(LeftKnown, LeftCount);
    SetArrayLength(LeftRefs, LeftCount);
    SetArrayLength(LeftAppOpen, LeftCount);
    SetArrayLength(LeftMovedTo, LeftCount);
    SetArrayLength(LeftScanned, LeftCount);
  end;
  Interactive := not WizardSilent();
#ifdef LEFT_SILENT_TEST
  { CI only: a silent run moves what a run with a person at the screen would. }
  Interactive := True;
#endif
#ifdef BREAK_LEFT_SILENT_GUARD
  { CI's mutation run: a release build that moves in a silent run. }
  Interactive := True;
#endif
  Ids := '';
  for Id := 0 to LeftCount - 1 do
  begin
    LeftDetected[Id] := LeftDetectedNow(Id);
    if LeftDetected[Id] then Ids := Ids + LeftMarker(Id) + ' ';
    LeftOffered[Id] := False;
    if not LeftDetected[Id] then
    begin
      LeftScanned[Id] := False;
      Continue;
    end;
#ifdef BREAK_OD_SILENT_GUARD
    { CI's mutation run: the OpenDeck leftovers offered in a silent run, so only RunOpenDeckUpgrade's own rule is left. }
    if not Interactive and (LeftApp(Id) <> LeftAppOd) then
#else
    if not Interactive then
#endif
    begin
      LeftScanned[Id] := False;
      Log('LEFT-SKIPPED: ' + LeftMarker(Id) + ': silent (a silent run never moves folders).');
      Continue;
    end;
    if not LeftUserKnown() then
    begin
      Log('LEFT-SKIPPED: ' + LeftMarker(Id) + ': the person at this PC could not be told for sure.');
      Continue;
    end;
    if (Id = LSdPending) or (Id = LSdPendingOld) then
    begin
      { No line of its own: it goes when Fadester for OBS goes to Stream Deck, so the update just happens (OD-B). }
      LeftOffered[Id] := WizardIsComponentSelected('streamdeck') and StreamDeckOfferWanted();
      if not LeftOffered[Id] then Log('LEFT-SKIPPED: ' + LeftMarker(Id) + ': Fadester for OBS does not go to Stream Deck in this run.');
      Continue;
    end;
    if not LeftReplacementThere(Id, False) then
    begin
      LeftScanned[Id] := False;
      Log('LEFT-SKIPPED: ' + LeftMarker(Id) + ': this setup''s Fadester for OBS is not in ' + LeftAppName(Id) + '.');
      Continue;
    end;
    if LeftApp(Id) = LeftAppOd then
    begin
      { The OpenDeck upgrade: its keys move over during Install (RunOpenDeckUpgrade). }
      LeftOffered[Id] := True;
      Continue;
    end;
    { Stream Deck's layouts are scanned once while it can be offered (a tick on the choose page does not scan again);
      the move scans them again right before it moves (MoveAsideOwnPlugin). }
    if LeftScanned[Id] then
    begin
      Known := LeftKnown[Id];
      Refs := LeftRefs[Id];
    end
    else
    begin
      Known := ProfileRefs(LeftApp(Id), LeftNeedle(Id), Refs);
      LeftKnown[Id] := Known;
      LeftRefs[Id] := Refs;
      LeftScanned[Id] := True;
    end;
    if Known then Log('LEFT-SCAN: ' + LeftMarker(Id) + ': ' + IntToStr(Refs) + ' place(s) in ' + LeftAppName(Id) + '''s layouts use it.')
    else Log('LEFT-SCAN: ' + LeftMarker(Id) + ': unknown.');
    LeftOffered[Id] := Known and (Refs = 0);
    if not LeftOffered[Id] then Log('LEFT-SKIPPED: ' + LeftMarker(Id) + ': keys may use it, so it stays.');
  end;
  Log('LEFTOVERS: ' + TrimText(Ids));
end;

{ The OpenDeck upgrade runs for both OpenDeck leftovers: when either is offered. }
function OdUpgradeOffered(): Boolean;
begin
  Result := (GetArrayLength(LeftOffered) = LeftCount) and (LeftOffered[LVjsterOd] or LeftOffered[LOldIdOd]);
end;

{ The version the OpenDeck upgrade names: the one OpenDeck has after this run (this setup's, or the copy it keeps),
  in three parts like every other line (F7). }
function OdUpgradeVersion(): String;
begin
  Result := '{#SdVersion}';
  if (OpenDeckDecide() = 2) or (not OpenDeckCopyWanted() and FileExists(OwnOpenDeckFolder() + '\manifest.json')) then
    Result := ManifestVersion(OwnOpenDeckFolder() + '\manifest.json', 'Version');
  if Result = '' then Result := '{#SdVersion}';
  Result := ShownVersion(Result);
end;

{ What the explanation box says beforehand about a replacement that happens during Install. }
function LeftDetail(Id: Integer): String;
begin
  if (LeftApp(Id) = LeftAppOd) and LeftOffered[LOldIdOd] then Result := FmtMessage(CustomMessage('LeftDetailUpgradeOd'), [OdUpgradeVersion()])
  else if LeftApp(Id) = LeftAppOd then Result := FmtMessage(CustomMessage('LeftDetailUpgradeOdVjster'), [OdUpgradeVersion()])
  else Result := FmtMessage(CustomMessage('LeftDetailVjster'), [MovedAsideRoot(), LeftAppName(Id)]);
end;

{ The only code that may move a folder of Stream Deck's or OpenDeck's. One at a time; every check is made right
  before the move, and when one fails nothing is moved: it is said on the last page instead (LeftAppOpen: the app was
  open, or setup could not tell). Moves, never
  deletes, to a dated backup with no name taken twice; a failed move removes only the empty folders it made. }
function MoveAsideOwnPlugin(Id: Integer): Boolean;
var
  Source, Profile, Root, Dest, Base, Folder: String;
  Made, Lines: TArrayOfString;
  I, Refs: Integer;
  Known, HadManifest: Boolean;
begin
  Result := False;
  Source := LeftSource(Id);
  { 1. The allow-list. }
  if not LeftAllowListed(Id, Source) then
  begin
    Log('LEFT-SKIPPED: ' + LeftMarker(Id) + ': ' + Source + ' is not on the allow-list.');
    Exit;
  end;
  if not DirExists(Source) then
  begin
    Log('LEFT-SKIPPED: ' + LeftMarker(Id) + ': already gone.');
    Exit;
  end;
  { 2. The right person: known for sure, the folders theirs. }
  Profile := LeftProfile();
  Root := MovedAsideRoot();
  if not LeftUserKnown() or (Profile = '') or
     (CompareText(Copy(Source, 1, Length(Profile) + 17), Profile + '\AppData\Roaming\') <> 0) or
     (CompareText(Copy(Root, 1, Length(Profile) + 15), Profile + '\AppData\Local\') <> 0) then
  begin
    Log('LEFT-SKIPPED: ' + LeftMarker(Id) + ': the folders are not the signed-in person''s for sure.');
    Exit;
  end;
  { 3. No links, from the folder up to the profile folder, and on the way to the backup. }
  if not PathChainSafe(Source, Profile, False) or not PathChainSafe(Root, Profile, True) then
  begin
    Log('LEFT-SKIPPED: ' + LeftMarker(Id) + ': a junction, a link or an unreadable folder is on the way.');
    Exit;
  end;
  { 4. The app closed, failing safe. }
  if ProcessState(LeftAppExe(Id)) <> 0 then
  begin
    LeftAppOpen[Id] := True;
    Log('LEFT-SKIPPED: ' + LeftMarker(Id) + ': ' + LeftAppName(Id) + ' is running, or setup cannot tell.');
    Exit;
  end;
  { Stream Deck's unfinished removal, of either ID: no key depends on a ".uninstall" folder (OD-B). Every
    other folder: the layouts again, with the app closed, after the OpenDeck upgrade moved its keys over; nothing may
    use it any more, and a count setup could not make keeps it. }
  if (Id <> LSdPending) and (Id <> LSdPendingOld) then
  begin
    Known := ProfileRefs(LeftApp(Id), LeftNeedle(Id), Refs);
    if not Known or (Refs > 0) then
    begin
      if Known then Log('LEFT-SKIPPED: ' + LeftMarker(Id) + ': ' + IntToStr(Refs) + ' place(s) in ' + LeftAppName(Id) + '''s layouts still use it.')
      else Log('LEFT-SKIPPED: ' + LeftMarker(Id) + ': setup could not check ' + LeftAppName(Id) + '''s layouts.');
      Exit;
    end;
    { This setup's Fadester for OBS is really there (the OpenDeck copy was written by now). }
    if not LeftReplacementThere(Id, True) then
    begin
      Log('LEFT-SKIPPED: ' + LeftMarker(Id) + ': this setup''s Fadester for OBS is not in ' + LeftAppName(Id) + '.');
      Exit;
    end;
  end;
  { 5. A dated backup, never overwritten. }
  if LeftStamp = '' then LeftStamp := GetDateTimeString('yyyy/mm/dd hh:nn:ss', '-', '.');
#ifdef LEFT_SILENT_TEST
  { CI only: a fixed name, so a backup that is there already can be tested ("(2)"). }
  if CmdValue('/LEFTTESTSTAMP') <> '' then LeftStamp := CmdValue('/LEFTTESTSTAMP');
#endif
  if LeftApp(Id) = LeftAppSd then Base := Root + '\' + LeftStamp + '\StreamDeck\' + LeftFolderName(Id)
  else Base := Root + '\' + LeftStamp + '\OpenDeck\' + LeftFolderName(Id);
  Dest := Base;
  I := 1;
  while (DirExists(Dest) or FileExists(Dest)) and (I < 100) do
  begin
    I := I + 1;
    Dest := Base + ' (' + IntToStr(I) + ')';
  end;
  if DirExists(Dest) or FileExists(Dest) then
  begin
    Log('LEFT-MOVE-FAILED: ' + LeftMarker(Id) + ': no free backup name under ' + Base);
    Exit;
  end;
  { The folders this move makes, deepest first, so a failure removes only those (RemoveDir: only when empty). }
  SetArrayLength(Made, 0);
  Folder := ExtractFileDir(Dest);
  while (Length(Folder) > Length(Profile)) and not DirExists(Folder) do
  begin
    I := GetArrayLength(Made);
    SetArrayLength(Made, I + 1);
    Made[I] := Folder;
    Folder := ExtractFileDir(Folder);
  end;
  HadManifest := FileExists(Source + '\manifest.json');
  { Once more right before the move: an app started in the meantime is caught. }
  if ProcessState(LeftAppExe(Id)) <> 0 then
  begin
    LeftAppOpen[Id] := True;
    Log('LEFT-SKIPPED: ' + LeftMarker(Id) + ': ' + LeftAppName(Id) + ' started.');
    Exit;
  end;
  if not ForceDirectories(ExtractFileDir(Dest)) or not PathChainSafe(ExtractFileDir(Dest), Profile, False) or not RenameFile(Source, Dest) then
  begin
    Log('LEFT-MOVE-FAILED: ' + LeftMarker(Id) + ': ' + SysErrorMessage(DLLGetLastError()));
    for I := 0 to GetArrayLength(Made) - 1 do RemoveDir(Made[I]);
    Exit;
  end;
  { The move is checked, not assumed. }
  if DirExists(Source) or not DirExists(Dest) or (HadManifest and not FileExists(Dest + '\manifest.json')) then
  begin
    Log('LEFT-MOVE-FAILED: ' + LeftMarker(Id) + ': the folder is not where the move put it (' + Source + ' -> ' + Dest + ').');
    Exit;
  end;
  { UTF-8, so a profile folder with letters outside the ANSI code page is written as it is. }
  SetArrayLength(Lines, 1);
  Lines[0] := GetDateTimeString('yyyy/mm/dd hh:nn:ss', '-', ':') + ' ' + LeftMarker(Id) + ' ' + Source + ' -> ' + Dest;
  if not SaveStringsToUTF8File(Root + '\moved.txt', Lines, True) then Log('LEFT-MOVED: could not add the line to ' + Root + '\moved.txt');
  LeftMovedTo[Id] := Dest;
  Log('LEFT-MOVED: ' + LeftMarker(Id) + ' ' + Source + ' -> ' + Dest);
  Result := True;
end;

function NoPersonToCheck(): Boolean; forward;

{ How many accounts have this Windows session in their settings (Volatile Environment\<session>); -1 when Windows
  could not be asked. }
function SessionAccounts(): Integer;
var
  Names: TArrayOfString;
  I: Integer;
  Session: DWORD;
begin
  Result := -1;
  Session := 0;
  if not ProcessIdToSessionId(GetCurrentProcessId(), Session) then Exit;
  if not RegGetSubkeyNames(HKEY_USERS, '', Names) then Exit;
  Result := 0;
  for I := 0 to GetArrayLength(Names) - 1 do
    if ((Pos('S-1-5-21-', Names[I]) = 1) or (Pos('S-1-12-1-', Names[I]) = 1)) and (Pos('_Classes', Names[I]) = 0) and
       RegKeyExists(HKEY_USERS, Names[I] + '\Volatile Environment\' + IntToStr(Session)) then Result := Result + 1;
end;

{ The OpenDeck copy is written only where it is safe (Codex review of design v2, 5): when setup runs as another
  account, only for a person known for sure (the desktop's owner); and the folder and every folder above it, up to the
  person's profile folder, is no junction or symbolic link, nor is anything already inside it (TreeLinkFree). Decided
  once; said in the log and on the last page. }
function OpenDeckWriteSafe(): Boolean;
var
  Profile: String;
  Accounts, Entries: Integer;
begin
  if OpenDeckSafe = 0 then
  begin
    OpenDeckSafe := 1;
    FindSignedInUser();
    Profile := ExtractFileDir(ExtractFileDir(UserAppData()));
    { The person must be the desktop's owner for sure. Without that, only a silent run (a deployment tool, CI: no
      desktop of its own) may write, into the folders of the account it runs as, and only when that account is a
      person (not the system account), Windows says who has this session, and no other account does. }
    Accounts := SessionAccounts();
    if not SignedInByDesktop and (not WizardSilent() or NoPersonToCheck() or (Accounts < 0) or (Accounts > 1) or
       (CompareText(UserAppData(), ExpandConstant('{userappdata}')) <> 0)) then
    begin
      OpenDeckSafe := 2;
      Log('OPENDECK: not written: the person at this PC could not be told for sure (setup may run as another account).');
    end
    else if not PathChainSafe(OwnOpenDeckFolder(), Profile, True) then
    begin
      OpenDeckSafe := 2;
      Log('OPENDECK: not written: a junction, a link or an unreadable folder is on the way to ' + OwnOpenDeckFolder());
    end
    else
    begin
      { The copy recurses into the folders already there: none of them, at any depth, may be a link either. }
      Entries := 0;
      if not TreeLinkFree(OwnOpenDeckFolder(), 0, Entries) then
      begin
        OpenDeckSafe := 2;
        Log('OPENDECK: not written: a junction, a link or an unreadable folder is inside ' + OwnOpenDeckFolder());
      end;
    end;
  end;
  Result := OpenDeckSafe = 1;
end;

{ The OpenDeck upgrade (upgrade-old-copies-design.md, owner steer "keep it simple"; agy's shape; no tick box since
  hand test 2026-11-30, F5: it always runs when an old copy is there and every check passes): with OpenDeck closed,
  installer\opendeck-upgrade.ps1 copies OpenDeck's layouts and the settings files it reads into this run's dated backup
  folder (outside profiles), moves every key of the old plugins over to this setup's Fadester for OBS (JSON, the
  action's uuid, plugin and settings page; its settings, states and icons stay), merges the old plugin-wide settings
  into the current plugin's file (never replacing a value), and puts every file back on a write error. Then each old
  copy that nothing uses any more moves aside (MoveAsideOwnPlugin). OpenDeck open, or setup cannot tell: nothing
  changes, and the last page says to close OpenDeck and run setup again. Anything else that fails: the old copy stays,
  said plainly with Help. No dialog. Never in a silent release run. }
{ A UTF-8 text file (the helper's result file, no byte order mark) as lines, decoded as UTF-8 whatever the code page. }
procedure LoadUtf8Lines(const FileName: String; var Lines: TArrayOfString);
var
  Raw: AnsiString;
  Text: String;
  P, I: Integer;
begin
  SetArrayLength(Lines, 0);
  if not LoadStringFromFile(FileName, Raw) then Exit;
  Text := UTF8Decode(Raw);
  if (Length(Text) > 0) and (Ord(Text[1]) = $FEFF) then Delete(Text, 1, 1);
  StringChangeEx(Text, #13#10, #10, True);
  while Text <> '' do
  begin
    P := Pos(#10, Text);
    if P = 0 then P := Length(Text) + 1;
    I := GetArrayLength(Lines);
    SetArrayLength(Lines, I + 1);
    Lines[I] := Copy(Text, 1, P - 1);
    Delete(Text, 1, P);
  end;
end;

procedure RunOpenDeckUpgrade();
var
  Profile, Root, OpenDeckDir, Backup, Script, ResultFile, Olds, Version: String;
  Lines, Moved: TArrayOfString;
  Code, I: Integer;
  Interactive, BackedUp: Boolean;
begin
  if not OdUpgradeOffered() then Exit;
  Interactive := not WizardSilent();
#ifdef LEFT_SILENT_TEST
  { CI only: the test-only build runs it silently, as a run with a person at the screen would. }
  Interactive := True;
#endif
#ifdef BREAK_OD_SILENT_GUARD
  { CI's mutation run: a release build that rewrites OpenDeck's layouts in a silent run. }
  Interactive := True;
#endif
  if not Interactive then Exit;
  Version := OdUpgradeVersion();
  if not WizardSilent() then
  begin
    WizardForm.StatusLabel.Caption := CustomMessage('LeftStepUpgradeOd');
    WizardForm.FilenameLabel.Caption := OpenDeckPlugins('');
    WizardForm.StatusLabel.Refresh;
  end;
  Log('PROGRESS: ' + CustomMessage('LeftStepUpgradeOd'));
  { OpenDeck keeps its layouts in memory and writes them back when it quits: it must be closed (fails safe). }
  if ProcessState('opendeck.exe') <> 0 then
  begin
    OdUpgradeState := 2;
    Log('OD-UPGRADE: skipped: OpenDeck is running, or setup cannot tell; nothing was changed.');
    Exit;
  end;
  OdUpgradeState := 3;
  { The right person and their own folders, with no link on the way (the same guards as a move). }
  Profile := LeftProfile();
  Root := MovedAsideRoot();
  OpenDeckDir := UserAppData() + '\opendeck';
  if not LeftUserKnown() or (Profile = '') or
     (CompareText(Copy(OpenDeckDir, 1, Length(Profile) + 17), Profile + '\AppData\Roaming\') <> 0) or
     (CompareText(Copy(Root, 1, Length(Profile) + 15), Profile + '\AppData\Local\') <> 0) then
  begin
    Log('OD-UPGRADE: skipped: the folders are not the signed-in person''s for sure; nothing was changed.');
    Exit;
  end;
  if not PathChainSafe(OpenDeckDir + '\profiles', Profile, True) or not PathChainSafe(OpenDeckDir + '\settings', Profile, True) or
     not PathChainSafe(OwnOpenDeckFolder() + '\manifest.json', Profile, False) or not PathChainSafe(Root, Profile, True) then
  begin
    Log('OD-UPGRADE: skipped: a junction, a link or an unreadable folder is on the way; nothing was changed.');
    Exit;
  end;
  if LeftStamp = '' then LeftStamp := GetDateTimeString('yyyy/mm/dd hh:nn:ss', '-', '.');
#ifdef LEFT_SILENT_TEST
  if CmdValue('/LEFTTESTSTAMP') <> '' then LeftStamp := CmdValue('/LEFTTESTSTAMP');
#endif
  { The helper makes the backup folder itself, and only when it has something to change. }
  Backup := Root + '\' + LeftStamp + '\OpenDeck';
  OdUpgradeBackup := Backup;
  if not PathChainSafe(Backup, Profile, True) then
  begin
    Log('OD-UPGRADE: skipped: a junction, a link or an unreadable folder is on the way to ' + Backup + '; nothing was changed.');
    Exit;
  end;
  Olds := '';
  if LeftOffered[LOldIdOd] then Olds := 'com.jbrick2070.fadester-for-obs';
  if LeftOffered[LVjsterOd] then
  begin
    if Olds <> '' then Olds := Olds + ',';
    Olds := Olds + 'com.jbrick2070.vjster';
  end;
  ExtractTemporaryFile('opendeck-upgrade.ps1');
  Script := ExpandConstant('{tmp}\opendeck-upgrade.ps1');
  ResultFile := ExpandConstant('{tmp}\opendeck-upgrade.txt');
  { Once more right before anything is written: an OpenDeck started in the meantime is caught. }
  if ProcessState('opendeck.exe') <> 0 then
  begin
    OdUpgradeState := 2;
    Log('OD-UPGRADE: skipped: OpenDeck started; nothing was changed.');
    Exit;
  end;
  if not Exec(ExpandConstant('{sys}\WindowsPowerShell\v1.0\powershell.exe'),
      '-NoProfile -NonInteractive -ExecutionPolicy Bypass -File "' + Script + '" -OpenDeck "' + OpenDeckDir +
      '" -NewPlugin "' + OwnOpenDeckFolder() + '" -Backup "' + Backup + '" -Result "' + ResultFile + '" -Old "' + Olds + '"',
      '', SW_HIDE, ewWaitUntilTerminated, Code) then
  begin
    Log('OD-UPGRADE: could not start Windows PowerShell: ' + SysErrorMessage(Code) + '; nothing was changed.');
    Exit;
  end;
  LoadUtf8Lines(ResultFile, Lines);
  BackedUp := False;
  for I := 0 to GetArrayLength(Lines) - 1 do
  begin
    Log('OD-UPGRADE: ' + Lines[I]);
    if Pos('BACKUP ', Lines[I]) = 1 then BackedUp := True;
  end;
  Log('OD-UPGRADE: the helper ended with exit code ' + IntToStr(Code) + '.');
  { moved.txt names the backup only when there is one (nothing to change: no backup, no line). }
  if BackedUp then
  begin
    Log('OD-UPGRADE: the backup of OpenDeck''s layouts and settings is in ' + Backup + '.');
    SetArrayLength(Moved, 1);
    Moved[0] := GetDateTimeString('yyyy/mm/dd hh:nn:ss', '-', ':') + ' OD-UPGRADE OpenDeck layouts and settings (exit ' + IntToStr(Code) + ') -> ' + Backup;
    if not SaveStringsToUTF8File(Root + '\moved.txt', Moved, True) then Log('OD-UPGRADE: could not add the line to ' + Root + '\moved.txt');
  end;
  { Exit 4: a write failed and putting the files back failed too; the backup is the way back (said with its folder). }
  if Code = 4 then OdUpgradeState := 4;
  if Code <> 0 then Exit;
  { Each old copy whose keys all moved over goes aside; one the helper skipped stays, its keys as they were. }
  for I := 0 to GetArrayLength(Lines) - 1 do
  begin
    if LeftOffered[LOldIdOd] and (Pos('READY com.jbrick2070.fadester-for-obs ', Lines[I]) = 1) then
      if MoveAsideOwnPlugin(LOldIdOd) then SetOutcome('UPGRADED-OPENDECK', FmtMessage(CustomMessage('DoneUpgradeOd'), [Version]));
    if LeftOffered[LVjsterOd] and (Pos('READY com.jbrick2070.vjster ', Lines[I]) = 1) then
      if MoveAsideOwnPlugin(LVjsterOd) then SetOutcome('UPGRADED-VJSTER-OD', CustomMessage('DoneUpgradeOdVjster'));
    { An old copy kept on purpose for its VJster's OBS connection: only from a run that finished (exit 0), so a run that
      was put back never shows that line (agy QA round 2 of the r1 fixes). }
    if LeftOffered[LVjsterOd] and (Pos('CONFLICT com.jbrick2070.vjster obs-connection ', Lines[I]) = 1) then OdVjsterObsDiffers := True;
    if LeftOffered[LOldIdOd] and (Pos('CONFLICT com.jbrick2070.fadester-for-obs obs-connection ', Lines[I]) = 1) then OdOldIdObsDiffers := True;
  end;
  if not LeftDetectedNow(LOldIdOd) and not LeftDetectedNow(LVjsterOd) then OdUpgradeState := 1;
end;

{ The replacements (no tick box: F5), after the parts were installed and the OpenDeck copy written, before Stream
  Deck is handed this setup's plugin. Each move is named on the installing page first. A second run finds the folder
  gone and does nothing. The last page says what was replaced in plain words; where the backup is goes to the log only
  (hand test F3). Stream Deck open: nothing moves and the last page says so (no dialog, as for OD-B and OpenDeck). }
procedure RunLeftoverMoves();
var
  Id: Integer;
begin
  if GetArrayLength(LeftOffered) <> LeftCount then CollectLeftovers();
  for Id := 0 to LeftCount - 1 do
    if (LeftApp(Id) = LeftAppSd) and LeftOffered[Id] then
    begin
      if Id = LVjsterSd then
      begin
        if not WizardSilent() then
        begin
          WizardForm.StatusLabel.Caption := CustomMessage('LeftStepVjsterSd');
          WizardForm.FilenameLabel.Caption := LeftSource(Id);
          WizardForm.StatusLabel.Refresh;
        end;
        Log('PROGRESS: ' + CustomMessage('LeftStepVjsterSd'));
      end;
      if MoveAsideOwnPlugin(Id) and (Id = LVjsterSd) then
        SetOutcome('MOVED-' + LeftMarker(Id), CustomMessage('DoneVjsterSdReplaced'));
    end;
  RunOpenDeckUpgrade();
end;

{ ---------- VJster in Chrome ---------- }

{ Google Chrome's program, installed for every user or for the signed-in person (its own folder, or Windows' App Paths
  entry); '' when there is none. }
function ChromeExePath(): String;
var
  Path: String;
begin
  FindSignedInUser();
  Result := ExpandConstant('{commonpf64}\Google\Chrome\Application\chrome.exe');
  if not FileExists(Result) then Result := ExpandConstant('{commonpf32}\Google\Chrome\Application\chrome.exe');
  { A per-user Chrome only of the person who owns this desktop, found for sure (as the Companion's setup): otherwise
    SignedInLocalAppData and HKCU may be an administrator's, or a guess. }
  if not FileExists(Result) and (SignedInOwnerLocalAppData <> '') then Result := SignedInOwnerLocalAppData + '\Google\Chrome\Application\chrome.exe';
  if not FileExists(Result) then
  begin
    Result := '';
    { Windows' App Paths entry: per machine (both registry views), then the signed-in person's own (their settings,
      before HKCU: when setup was elevated with another account, HKCU is that administrator's, and their Chrome is
      not the person's). HKCU only when it is the person's (not elevated with another account). }
    if RegQueryStringValue(HKLM64, ChromeAppPath, '', Path) and FileExists(RemoveQuotes(Path)) then Result := RemoveQuotes(Path)
    else if RegQueryStringValue(HKLM32, ChromeAppPath, '', Path) and FileExists(RemoveQuotes(Path)) then Result := RemoveQuotes(Path)
    else if SignedInByDesktop and (SignedInSid <> '') and RegQueryStringValue(HKEY_USERS, SignedInSid + '\' + ChromeAppPath, '', Path) and FileExists(RemoveQuotes(Path)) then
      Result := RemoveQuotes(Path)
    else if SignedInIsMe and RegQueryStringValue(HKCU, ChromeAppPath, '', Path) and FileExists(RemoveQuotes(Path)) then
      Result := RemoveQuotes(Path);
  end;
end;

function ChromePresent(): Boolean;
begin
  Result := ChromeExePath() <> '';
end;

{ Microsoft Edge's program ('' when there is none): it installs VJster from its Chrome Web Store page too (no Edge entry
  is ever written). }
function EdgeExePath(): String;
begin
  Result := ExpandConstant('{commonpf32}\Microsoft\Edge\Application\msedge.exe');
  if not FileExists(Result) then Result := ExpandConstant('{commonpf64}\Microsoft\Edge\Application\msedge.exe');
  if not FileExists(Result) then Result := '';
end;

function EdgePresent(): Boolean;
begin
  Result := EdgeExePath() <> '';
end;

{ VJster in one browser's "User Data" folder (Chrome's layout, which Edge shares): a folder named by its ID under
  "<profile>\Extensions", with something in it. Fails safe: a User Data folder, or VJster's own Extensions\<id>
  folder, that is there but cannot be listed counts as VJster being there. FindFirst once, always closed. }
function VjsterInUserData(const Root, Browser: String): Boolean;
var
  Found: TFindRec;
  Ext: String;
begin
  Result := False;
  if not DirExists(Root) then Exit;
  if FindFirst(Root + '\*', Found) then
  begin
    try
      repeat
        if ((Found.Attributes and FILE_ATTRIBUTE_DIRECTORY) <> 0) and (Found.Name <> '.') and (Found.Name <> '..') then
        begin
          Ext := Root + '\' + Found.Name + '\Extensions\' + VjsterId;
          if FolderHasEntries(Ext) then
          begin
            Result := True;
            Log('CHROME-ENTRY: VJster is already in ' + Browser + ': ' + Ext);
          end
          else if DirExists(Ext) and not FolderListable(Ext) then
          begin
            Result := True;
            Log('CHROME-ENTRY: could not read ' + Ext + '; counted as VJster being there.');
          end;
        end;
      until Result or not FindNext(Found);
    finally
      FindClose(Found);
    end;
  end
  else
  begin
    Result := True;
    Log('CHROME-ENTRY: could not read ' + Root + '; counted as VJster being there.');
  end;
end;

{ VJster in one of a person's Chrome profiles, in Chrome or its Beta, Dev or Canary. LocalAppData is that person's
  AppData\Local; its Google folder there but not listable counts as VJster being there. }
function VjsterInChromeAt(const LocalAppData: String): Boolean;
var
  Channels: TArrayOfString;
  C: Integer;
begin
  Result := False;
  if LocalAppData = '' then Exit;
  SetArrayLength(Channels, 4);
  Channels[0] := 'Chrome';
  Channels[1] := 'Chrome Beta';
  Channels[2] := 'Chrome Dev';
  Channels[3] := 'Chrome SxS';
  for C := 0 to GetArrayLength(Channels) - 1 do
    if not Result then Result := VjsterInUserData(LocalAppData + '\Google\' + Channels[C] + '\User Data', 'Chrome');
  if not Result and DirExists(LocalAppData + '\Google') and not FolderListable(LocalAppData + '\Google') then
  begin
    Result := True;
    Log('CHROME-ENTRY: could not read ' + LocalAppData + '\Google; counted as VJster being in Chrome there.');
  end;
end;

{ VJster already in the signed-in person's Edge (the last page's tick is hidden then, when Edge is the only browser). }
function VjsterInEdge(): Boolean;
begin
  FindSignedInUser();
  { Only the desktop owner's own Edge, found for sure (never the administrator's in its place). }
  Result := (SignedInOwnerLocalAppData <> '') and VjsterInUserData(SignedInOwnerLocalAppData + '\Microsoft\Edge\User Data', 'Edge');
end;

{ VJster already in the signed-in person's Chrome: the last page's "Add VJster to Chrome" is hidden then (there is
  nothing to add). }
function VjsterInChrome(): Boolean;
begin
  FindSignedInUser();
  { Only the desktop owner's own Chrome, found for sure ('' when not: then nothing is found). }
  Result := VjsterInChromeAt(SignedInOwnerLocalAppData);
end;

{ VJster in ANY local person's Chrome (at uninstall: what the closing note says about VJster in Chrome; an old entry
  from an earlier Suite Setup is machine-wide, HKLM, so every person's Chrome reads it). The people are the ones in
  the system's own profile list (HKLM ProfileList, only an administrator can change it): local
  and Microsoft accounts (S-1-5-21-..., S-1-12-1-...), not the system's own accounts; a profile folder that is gone is
  passed over. A profile's AppData\Local, its Google folder or a Chrome User Data folder that is there but cannot be
  listed counts as VJster being there. The signed-in person and the person the record names are looked at too.
  Limits: Chrome is looked for where it keeps its data by default (<profile>\AppData\Local\Google\Chrome*\User Data);
  a User Data folder moved elsewhere (--user-data-dir, the UserDataDir policy) is not looked at, and neither are
  Chrome's Preferences files. So the UserDataDir policy counts as VJster possibly being there (PolicyMovesChromeData),
  and the uninstaller never takes "not found here" as "nobody has it". }
function VjsterInAnyChrome(const AlsoLocalAppData: String): Boolean;
var
  Names: TArrayOfString;
  I: Integer;
  Folder: String;
begin
  Result := VjsterInChrome();
  if not Result and (AlsoLocalAppData <> '') then Result := VjsterInChromeAt(AlsoLocalAppData);
  if not Result and RegGetSubkeyNames(HKLM64, 'SOFTWARE\Microsoft\Windows NT\CurrentVersion\ProfileList', Names) then
    for I := 0 to GetArrayLength(Names) - 1 do
      if not Result and ((Pos('S-1-5-21-', Names[I]) = 1) or (Pos('S-1-12-1-', Names[I]) = 1)) then
      begin
        Folder := ProfileFolder(Names[I]);
        if (Folder <> '') and DirExists(Folder + '\AppData\Local') then
        begin
          if FolderListable(Folder + '\AppData\Local') then
            Result := VjsterInChromeAt(Folder + '\AppData\Local')
          else
          begin
            Result := True;
            Log('CHROME-ENTRY: could not read ' + Folder + '\AppData\Local; counted as VJster being in Chrome there.');
          end;
        end
        else if (Folder <> '') and DirExists(Folder + '\AppData') and not FolderListable(Folder + '\AppData') then
        begin
          Result := True;
          Log('CHROME-ENTRY: could not read ' + Folder + '\AppData; counted as VJster being in Chrome there.');
        end
        else if (Folder <> '') and not FolderListable(Folder) then
        begin
          Result := True;
          Log('CHROME-ENTRY: could not read the profile folder ' + Folder + '; counted as VJster being in Chrome there.');
        end;
      end;
end;

{ No signed-in person could be found and setup runs as the system account (a deployment tool). }
function NoPersonToCheck(): Boolean;
begin
  FindSignedInUser();
  Result := (SignedInSid = '') and ((Pos('\systemprofile', Lowercase(SignedInLocalAppData)) > 0) or (CompareText(GetUserNameString(), 'SYSTEM') = 0));
end;

{ Chrome's UserDataDir policy, for the machine, for whoever runs setup, for the signed-in person, for AlsoSid (the
  person the ownership record names, at uninstall), or for anyone else whose registry is loaded now: Chrome then keeps its profiles in a folder setup does not look in,
  so VJster may be there unseen: at uninstall VJster counts as possibly in Chrome. Setup only reads policy. A folder moved with Chrome's --user-data-dir switch leaves no
  trace setup can read; that is why the uninstaller never removes an old entry without being asked. }
function PolicyMovesChromeData(const AlsoSid: String): Boolean;
var
  Where: String;
  Hives: TArrayOfString;
  I: Integer;
begin
  FindSignedInUser();
  Result := RegQueryStringValue(HKLM64, ChromePolicyKey, 'UserDataDir', Where) or
            RegQueryStringValue(HKCU, ChromePolicyKey, 'UserDataDir', Where);
  if not Result and (SignedInSid <> '') then
    Result := RegQueryStringValue(HKEY_USERS, SignedInSid + '\' + ChromePolicyKey, 'UserDataDir', Where);
  if not Result and (AlsoSid <> '') then
    Result := RegQueryStringValue(HKEY_USERS, AlsoSid + '\' + ChromePolicyKey, 'UserDataDir', Where);
  { Best effort: every other person whose registry is loaded now (signed in, or a service running as them). The
    policy of someone whose registry is not loaded cannot be read without loading it, which setup never does. }
  if not Result and RegGetSubkeyNames(HKEY_USERS, '', Hives) then
    for I := 0 to GetArrayLength(Hives) - 1 do
      if not Result and ((Pos('S-1-5-21-', Hives[I]) = 1) or (Pos('S-1-12-1-', Hives[I]) = 1)) and (Pos('_Classes', Hives[I]) = 0) then
        Result := RegQueryStringValue(HKEY_USERS, Hives[I] + '\' + ChromePolicyKey, 'UserDataDir', Where);
  if Result then Log('CHROME-ENTRY: Chrome''s UserDataDir policy moves its profiles to ' + Where + '; VJster may be there, so it counts as possibly in Chrome.');
end;

{ The entry is there and says what Suite Setup up to 1.6.0 wrote (an older setup's entry). }
function ChromeEntryIsOurs(): Boolean;
var
  Value: String;
begin
  Result := RegQueryStringValue(HKLM32, ChromeExtKey, 'update_url', Value) and (CompareText(TrimText(Value), ChromeUpdateUrl) = 0);
end;

{ Stream Deck is asked to import the bundled Fadester for OBS only when it does not already hold a newer one, and
  not when it holds the pre-0.10 copy alone: that would add a second copy of the same plugin. Where both IDs are
  there already, this setup's copy is handled as always and the person is told to uninstall the older one. The guard
  is Stream Deck's alone: OpenDeck has its own line and its own checks. }
function StreamDeckOfferWanted(): Boolean;
var
  OwnManifest: String;
begin
  if StreamDeckOffer = 0 then
  begin
    StreamDeckOffer := 1;
    OwnManifest := OwnStreamDeckManifest();
    if OldIdPluginPresent() and not FileExists(OwnManifest) then
    begin
      StreamDeckOffer := 3;
      Note('OLD-ID-PLUGIN', 'An older Fadester for OBS' + OldIdPluginInBrackets() + ', from before version 0.10, is in Stream Deck; no second copy is offered (setup carries {#SdVersion}).',
        FmtMessage(CustomMessage('NoteOldIdSd'), [OldIdPluginInBrackets(), '{#SdVersion}']));
    end
    else
    begin
      if OldIdPluginPresent() then
      begin
        BothIds := True;
        Note('BOTH-IDS', 'Fadester for OBS is in Stream Deck twice: an older copy' + OldIdPluginInBrackets() + ', from before version 0.10, and this setup''s.',
          FmtMessage(CustomMessage('NoteBothSd'), [OldIdPluginInBrackets()]));
      end;
      if NewerOnDisk('Fadester for OBS in Stream Deck', 'NoteNewerSd', OwnManifest, 'Version', '{#SdVersion}') then
        StreamDeckOffer := 2;
    end;
  end;
  Result := StreamDeckOffer = 1;
end;

{ True when a newer copy than the bundled one is already installed (so it must not be replaced). }
function NewerInstalled(const Name, AppId, Bundled: String): Boolean;
var
  Have: String;
begin
  Have := InstalledVersion(AppId);
  Result := (Have <> '') and (CompareVersions(Have, Bundled) > 0);
#ifdef BREAK_DOWNGRADE_GUARD
  Result := False;
#endif
  if Result and SwitchGiven('/ALLOWDOWNGRADE') then
  begin
    { Asked several times per part (the page, the pre-checks, the chain): said once. }
    if Pos('|' + Name + '|', DowngradeLogged) = 0 then
    begin
      Log('Downgrade of ' + Name + ' allowed by /ALLOWDOWNGRADE.');
      DowngradeLogged := DowngradeLogged + '|' + Name + '|';
    end;
    Result := False;
  end;
end;

{ An Xbox or other XInput game controller that is plugged in or switched on now. }
function GamepadConnected(): Boolean;
var
  I: Integer;
  State: TPadState;
begin
  Result := False;
  try
    for I := 0 to 3 do
      if XInputGetState(I, State) = 0 then Result := True;
  except
    Log('Could not look for a game controller: ' + GetExceptionMessage);
    Result := False;
  end;
end;

function TourBoxConsolePresent(): Boolean;
begin
  Result := FileExists(ExpandConstant('{commonpf64}\TourBox Console\TourBox Console.exe')) or
            FileExists(ExpandConstant('{commonpf32}\TourBox Console\TourBox Console.exe'));
end;

{ OBS Studio: its installer's own registry entry, its usual folder, the settings folder it makes on first start, or OBS running now. }
function ObsPresent(): Boolean;
var
  Folder: String;
begin
  Result := RegQueryStringValue(HKLM32, 'SOFTWARE\OBS Studio', '', Folder) or RegQueryStringValue(HKLM64, 'SOFTWARE\OBS Studio', '', Folder) or
            FileExists(ExpandConstant('{commonpf64}\obs-studio\bin\64bit\obs64.exe')) or DirExists(UserAppData() + '\obs-studio') or
            ProcessRunning('obs64.exe');
end;


{ Where Fadester Companion is installed (its own uninstall entry says so). }
function CompanionFolder(): String;
begin
  Result := '';
  if not RegQueryStringValue(HKLM64, UninstallRoot + '{' + '{#CoAppId}' + '}_is1', 'Inno Setup: App Path', Result) then
    Result := ExpandConstant('{commonpf64}\Fadester Companion');
end;

function CompanionExe(Param: String): String;
begin
  Result := AddBackslash(CompanionFolder()) + 'Fadester Companion.exe';
end;

{ A Fadester Companion unpacked from a ZIP (no longer a release file: Suite Setup is the one installer, owner's
  decision 2026-12-06), found the one way such a copy leaves a trace: the signed-in person's "Open when I sign in"
  value naming a Fadester Companion.exe that exists outside the installed Companion's folder. Its folder, or '' when
  there is none or setup cannot tell. A hint for the choose page only: nothing is changed, and a copy that is running
  stops setup anyway (COMPANION-RUNNING). The Microsoft Store edition cannot write this value. }
function ZipCompanionCopy(): String;
var
  Value, Exe: String;
begin
  Result := '';
  Value := '';
  FindSignedInUser();
  if SignedInSid <> '' then
  begin
    if not RegQueryStringValue(HKEY_USERS, SignedInSid + '\' + CompanionRunKey, 'Fadester Companion', Value) then Exit;
  end
  else if not RegQueryStringValue(HKCU, CompanionRunKey, 'Fadester Companion', Value) then Exit;
  Exe := Trim(Value);
  if (Length(Exe) > 1) and (Exe[1] = '"') then
  begin
    Exe := Copy(Exe, 2, Length(Exe) - 1);
    if Pos('"', Exe) > 0 then Exe := Copy(Exe, 1, Pos('"', Exe) - 1);
  end;
  if (CompareText(ExtractFileName(Exe), 'Fadester Companion.exe') <> 0) or not FileExists(Exe) then Exit;
  if CompareText(RemoveBackslashUnlessRoot(ExtractFileDir(Exe)), RemoveBackslashUnlessRoot(CompanionFolder())) = 0 then Exit;
  Result := ExtractFileDir(Exe);
end;

function CompanionJustInstalled(): Boolean;
begin
  Result := CompanionInstalledNow and FileExists(CompanionExe(''));
end;

{ ---------- the choose page: what starts ticked (the policy in the header of this file) ---------- }

{ One row's caption and tick for a part with an installer of its own, from its installed version. }
procedure DecideInstalledRow(Row: Integer; const Title, Have, Bundled, Detail: String; FoundFor: Boolean; const MissingRowText, MissingNote: String);
var
  Cmp: Integer;
begin
  RowDetails[Row] := Detail;
  if Have = '' then
  begin
    if FoundFor then
    begin
      RowCaptions[Row] := FmtMessage(CustomMessage('RowNew'), [Title]);
      RowTicks[Row] := True;
    end
    else
    begin
      RowCaptions[Row] := FmtMessage(MissingRowText, [Title]);
      RowTicks[Row] := False;
      RowDetails[Row] := Detail + #13#10#13#10 + MissingNote;
    end;
    Exit;
  end;
  Cmp := CompareVersions(Have, Bundled);
  if Cmp < 0 then
  begin
    RowCaptions[Row] := FmtMessage(CustomMessage('RowUpdate'), [Title, Have]);
    RowTicks[Row] := True;
  end
  else if Cmp = 0 then
  begin
    RowCaptions[Row] := FmtMessage(CustomMessage('RowSame'), [Title]);
    RowTicks[Row] := False;
  end
  else
  begin
    RowCaptions[Row] := FmtMessage(CustomMessage('RowNewer'), [Title, Have]);
    RowTicks[Row] := False;
  end;
end;

procedure DecideRows();
var
  HasObs, HasDeck, HasController, AnythingFound, Store, DeckFound: Boolean;
  SdHave: String;
  Cmp, I: Integer;
begin
  SetArrayLength(RowCaptions, RowCount);
  SetArrayLength(RowDetails, RowCount);
  SetArrayLength(RowTicks, RowCount);
  SetArrayLength(RowEnabled, RowCount);
  for I := 0 to RowCount - 1 do
  begin
    RowEnabled[I] := True;
    RowTicks[I] := True;
  end;
  HasObs := ObsPresent();
  HasDeck := StreamDeckAppPresent();
  { What was really found, for the captions: on a clean PC everything is ticked, but no line says "found". }
  DeckFound := HasDeck;
  HasController := TourBoxConsolePresent() or GamepadConnected();
  Store := StoreEditionInstalled();
  AnythingFound := HasObs or HasDeck or HasController or OpenDeckProgramPresent() or Store or
                   (InstalledVersion('{#MfAppId}') <> '') or (InstalledVersion('{#PlAppId}') <> '') or (InstalledVersion('{#CoAppId}') <> '') or
                   FileExists(OwnStreamDeckManifest());
  Log('DETECTED: obs=' + YesNo(HasObs) + ' streamdeck=' + YesNo(HasDeck) + ' opendeck=' + YesNo(OpenDeckProgramPresent()) +
      ' controller=' + YesNo(HasController) + ' anything=' + YesNo(AnythingFound));
  { A clean PC: nothing found says nothing about what this person has, so Install installs the suite. }
  if not AnythingFound then
  begin
    HasObs := True;
    HasDeck := True;
    HasController := True;
    Note('PRETICK', 'Nothing of the suite or what it is for was found, so everything starts ticked.', CustomMessage('NoteNothingFound'));
  end;
  RowCaptions[RowObs] := CustomMessage('CompObs');
  RowDetails[RowObs] := CustomMessage('CompObs');
  DecideInstalledRow(RowMf, 'Midi Fadester {#MfVersion}', InstalledVersion('{#MfAppId}'), '{#MfVersion}',
    FmtMessage(CustomMessage('CompMf'), ['{#MfVersion}']), HasObs, CustomMessage('RowNoObs'), CustomMessage('NoteNoObs'));
  DecideInstalledRow(RowPl, 'Playlister {#PlVersion}', InstalledVersion('{#PlAppId}'), '{#PlVersion}',
    FmtMessage(CustomMessage('CompPl'), ['{#PlVersion}']), HasObs, CustomMessage('RowNoObs'), CustomMessage('NoteNoObs'));
  if Store then
  begin
    RowCaptions[RowCo] := FmtMessage(CustomMessage('RowStore'), ['Fadester Companion {#CoVersion}']);
    RowDetails[RowCo] := FmtMessage(CustomMessage('CompCo'), ['{#CoVersion}']) + #13#10#13#10 + CustomMessage('NoteStore');
    RowTicks[RowCo] := False;
    RowEnabled[RowCo] := False;
  end
  else if StoreEditionUnknown() then
  begin
    { Setup cannot tell whether the Store edition is installed for the person at this desktop: greyed like the
      present case, with the reason (Sonnet review 7); Install leaves the Companion out and the last page says why. }
    RowCaptions[RowCo] := FmtMessage(CustomMessage('RowStoreUnknown'), ['Fadester Companion {#CoVersion}']);
    RowDetails[RowCo] := FmtMessage(CustomMessage('CompCo'), ['{#CoVersion}']) + #13#10#13#10 + CustomMessage('CoSuiteStoreUnknown');
    RowTicks[RowCo] := False;
    RowEnabled[RowCo] := False;
  end
  else
    DecideInstalledRow(RowCo, 'Fadester Companion {#CoVersion}', InstalledVersion('{#CoAppId}'), '{#CoVersion}',
      FmtMessage(CustomMessage('CompCo'), ['{#CoVersion}']), HasController, CustomMessage('RowNoController'), CustomMessage('NoteNoController'));
  { Fadester for OBS in Stream Deck: its version is the one in Stream Deck's own plugins folder. }
  RowDetails[RowSd] := FmtMessage(CustomMessage('CompSd'), ['{#SdVersion}']);
  StreamDeckOfferWanted();
  if StreamDeckOffer = 3 then
  begin
    RowCaptions[RowSd] := FmtMessage(CustomMessage('RowOldId'), ['Fadester for OBS {#SdVersion}']);
    RowDetails[RowSd] := RowDetails[RowSd] + #13#10#13#10 + FmtMessage(CustomMessage('NoteOldIdSd'), [OldIdPluginInBrackets(), '{#SdVersion}']);
    RowTicks[RowSd] := False;
    RowEnabled[RowSd] := False;
  end
  else
  begin
    SdHave := ManifestVersion(OwnStreamDeckManifest(), 'Version');
    if SdHave = '' then
    begin
      if HasDeck then
      begin
        if DeckFound then RowCaptions[RowSd] := FmtMessage(CustomMessage('RowDeck'), ['Fadester for OBS {#SdVersion}'])
        else RowCaptions[RowSd] := FmtMessage(CustomMessage('RowNew'), ['Fadester for OBS {#SdVersion}']);
      end
      else
      begin
        RowCaptions[RowSd] := FmtMessage(CustomMessage('RowNoDeck'), ['Fadester for OBS {#SdVersion}']);
        RowDetails[RowSd] := RowDetails[RowSd] + #13#10#13#10 + CustomMessage('NoteNoDeck');
      end;
      RowTicks[RowSd] := HasDeck;
    end
    else
    begin
      Cmp := CompareVersions(SdHave, '{#SdVersion}');
      if Cmp < 0 then RowCaptions[RowSd] := FmtMessage(CustomMessage('RowUpdate'), ['Fadester for OBS {#SdVersion}', ShownVersion(SdHave)])
      else if Cmp = 0 then RowCaptions[RowSd] := FmtMessage(CustomMessage('RowSame'), ['Fadester for OBS {#SdVersion}'])
      else RowCaptions[RowSd] := FmtMessage(CustomMessage('RowNewer'), ['Fadester for OBS {#SdVersion}', ShownVersion(SdHave)]);
      RowTicks[RowSd] := Cmp < 0;
    end;
    if BothIds then
      RowDetails[RowSd] := RowDetails[RowSd] + #13#10#13#10 + FmtMessage(CustomMessage('NoteBothSd'), [OldIdPluginInBrackets()]);
  end;
end;

{ The OpenDeck line's explanation: what Fadester for OBS is, and, when setup replaces an older copy in OpenDeck during
  Install, what that does (there is no tick box for it: hand test 2026-11-30, F5). }
function OpenDeckDetail(): String;
begin
  Result := FmtMessage(CustomMessage('CompSd'), ['{#SdVersion}']);
  if OdUpgradeOffered() then Result := Result + #13#10#13#10 + LeftDetail(LOldIdOd);
end;

{ What the box under the list says: the selected line's explanation, or the hint and every note about this PC. The
  replacements that happen during Install are said under the line they belong to: the separate VJster plugin in Stream
  Deck under Fadester for OBS, the older copies in OpenDeck under the OpenDeck line. }
procedure ShowDetail(Row: Integer);
var
  Text, AllNotes: String;
begin
  if DetailMemo = nil then Exit;
  Text := '';
  if OpenDeckLineThere and (Row = RowOd) then
    Text := OpenDeckDetail()
  else if (Row >= 0) and (Row < GetArrayLength(RowDetails)) then
  begin
    Text := RowDetails[Row];
    if (Row = RowSd) and (GetArrayLength(LeftOffered) = LeftCount) and LeftOffered[LVjsterSd] then
      Text := Text + #13#10#13#10 + LeftDetail(LVjsterSd);
  end;
  { The selected line's explanation first, then every note about this PC, so the notes never go out of sight. The
    OpenDeck upgrade is one of those notes while the OpenDeck line is hidden or unticked (it still runs when OpenDeck
    has this setup's copy already), so it is said beforehand whatever line is selected. }
  AllNotes := TrimText(Notes);
  if OdUpgradeOffered() and not (OpenDeckLineThere and WizardIsComponentSelected('opendeck')) and not (OpenDeckLineThere and (Row = RowOd)) then
  begin
    if AllNotes <> '' then AllNotes := AllNotes + #13#10#13#10;
    AllNotes := AllNotes + LeftDetail(LOldIdOd);
  end;
  if (Text <> '') and (AllNotes <> '') then
    DetailMemo.Text := Text + #13#10#13#10 + AllNotes
  else if Text <> '' then
    DetailMemo.Text := Text
  else if AllNotes <> '' then
    DetailMemo.Text := CustomMessage('ChooseHint') + #13#10#13#10 + AllNotes
  else
    DetailMemo.Text := CustomMessage('ChooseHint');
end;

{ Again from disk: what is replaced during Install changes when Fadester for OBS or the OpenDeck line is ticked or
  unticked. }
procedure RefreshLeftovers();
begin
  if DetailMemo = nil then Exit;
  CollectLeftovers();
end;

procedure ComponentsListClick(Sender: TObject);
begin
  ShowDetail(WizardForm.ComponentsList.ItemIndex);
end;

{ A tick changed (with the mouse or the space bar). }
procedure ComponentsListClickCheck(Sender: TObject);
begin
  RefreshLeftovers();
  ShowDetail(WizardForm.ComponentsList.ItemIndex);
end;

{ The OpenDeck line's caption, with the same ends as the other lines, and the tick it starts with. }
procedure DecideOpenDeckLine(var Caption: String; var Ticked: Boolean);
var
  Have: String;
begin
  Caption := CustomMessage('TaskOpenDeck');
  Ticked := False;
  Have := ManifestVersion(OwnOpenDeckFolder() + '\manifest.json', 'Version');
  if Have = '' then
    Ticked := True
  else if CompareVersions(Have, '{#SdVersion}') < 0 then
  begin
    Caption := FmtMessage(CustomMessage('RowUpdate'), [CustomMessage('TaskOpenDeck'), ShownVersion(Have)]);
    Ticked := True;
  end
  else if CompareVersions(Have, '{#SdVersion}') = 0 then
    Caption := FmtMessage(CustomMessage('RowSame'), [CustomMessage('TaskOpenDeck')])
  else
    Caption := FmtMessage(CustomMessage('RowNewer'), [CustomMessage('TaskOpenDeck'), ShownVersion(Have)]);
end;

{ The components list (with the OpenDeck line right under Fadester for OBS, F6) and the explanation box, laid out on
  Inno Setup's components page. }
procedure BuildChoosePage();
var
  List: TNewCheckListBox;
  PageBottom, Y, I: Integer;
  Wanted, OpenDeckCaption: String;
  Named, OpenDeckTicked: Boolean;
begin
  List := WizardForm.ComponentsList;
  { The OpenDeck line is in the list when its Check (OpenDeckLineShown) let it in: the list itself says so (one row
    more), rather than asking the Check again. }
  if (List.Items.Count <> RowCount) and (List.Items.Count <> RowCount + 1) then
  begin
    Log('The components list has ' + IntToStr(List.Items.Count) + ' rows, not ' + IntToStr(RowCount) + ' or ' + IntToStr(RowCount + 1) + '; captions left as they are.');
    Exit;
  end;
  OpenDeckLineThere := List.Items.Count = RowCount + 1;
  OpenDeckTicked := False;
  if OpenDeckLineThere then
  begin
    DecideOpenDeckLine(OpenDeckCaption, OpenDeckTicked);
    { A choice already made stands: /TASKS, /MERGETASKS or a /LOADINF file that names the opendeck task ticks it;
      /COMPONENTS, /TYPE or a /LOADINF file without it leaves it unticked, as a silent run of the same command line
      does. }
    Named := OpenDeckNamedOnCommandLine() or LoadInfNamesOpenDeck();
    if Named then OpenDeckTicked := True
    else if ChoiceAlreadyMade() then OpenDeckTicked := False;
    Log('OPENDECK: the OpenDeck line starts ' + YesNo(OpenDeckTicked) + '.');
  end;
  { The policy's ticks, unless the command line or a silent run already decided. }
  if ChoiceAlreadyMade() then
    Log('PRETICK: not applied (a silent run, the command line or a /LOADINF file decides).')
  else
  begin
    Wanted := '';
    if RowTicks[RowMf] then Wanted := Wanted + 'obs\mf,' else Wanted := Wanted + '!obs\mf,';
    if RowTicks[RowPl] then Wanted := Wanted + 'obs\pl,' else Wanted := Wanted + '!obs\pl,';
    if not RowTicks[RowMf] and not RowTicks[RowPl] then Wanted := Wanted + '!obs,';
    if RowTicks[RowCo] then Wanted := Wanted + 'companion,' else Wanted := Wanted + '!companion,';
    if RowTicks[RowSd] then Wanted := Wanted + 'streamdeck' else Wanted := Wanted + '!streamdeck';
    WizardSelectComponents(Wanted);
    Log('PRETICK: ' + Wanted);
  end;
  if OpenDeckLineThere then
  begin
    if OpenDeckTicked then WizardSelectComponents('opendeck') else WizardSelectComponents('!opendeck');
  end;
  { The two guards: unticked and greyed whatever was asked for. }
  if not RowEnabled[RowCo] then WizardSelectComponents('!companion');
  if not RowEnabled[RowSd] then WizardSelectComponents('!streamdeck');
  for I := 0 to RowCount - 1 do
  begin
    List.ItemCaption[I] := RowCaptions[I];
    List.ItemEnabled[I] := RowEnabled[I];
  end;
  if OpenDeckLineThere then List.ItemCaption[RowOd] := OpenDeckCaption;
  ChooseReady := True;
  List.OnClick := @ComponentsListClick;
  List.OnClickCheck := @ComponentsListClickCheck;
  { Inno Setup's sentence over the list says "Click Next"; with no Ready page the button says Install. }
  Wanted := ButtonName(SetupMessage(msgButtonInstall));
  WizardForm.SelectComponentsLabel.Caption := FmtMessage(CustomMessage('ChooseLabel'), [Wanted]);
  { Its full height, so a line that wraps (French, German, Chinese) is never cut under the list. }
  WizardForm.SelectComponentsLabel.AdjustHeight;

  { Layout: the list where the Types box was, and the explanation box under it. One row more for the OpenDeck line. }
  PageBottom := WizardForm.ComponentsDiskSpaceLabel.Top + WizardForm.ComponentsDiskSpaceLabel.Height;
  WizardForm.TypesCombo.Visible := False;
  WizardForm.ComponentsDiskSpaceLabel.Visible := False;
  List.Top := WizardForm.SelectComponentsLabel.Top + WizardForm.SelectComponentsLabel.Height + ScaleY(8);
  List.Height := ScaleY(112);
  if OpenDeckLineThere then List.Height := List.Height + ScaleY(20);
  Y := List.Top + List.Height + ScaleY(6);

  DetailMemo := TNewMemo.Create(WizardForm);
  DetailMemo.Parent := WizardForm.SelectComponentsPage;
  DetailMemo.Left := List.Left;
  DetailMemo.Top := Y;
  DetailMemo.Width := List.Width;
  if PageBottom - Y > ScaleY(48) then DetailMemo.Height := PageBottom - Y else DetailMemo.Height := ScaleY(48);
  DetailMemo.Anchors := [akLeft, akTop, akRight, akBottom];
  DetailMemo.ReadOnly := True;
  DetailMemo.WordWrap := True;
  DetailMemo.ScrollBars := ssVertical;
  DetailMemo.TabStop := True;
  DetailMemo.WantReturns := False;
  RefreshLeftovers();
  ShowDetail(-1);
end;

{ ---------- the ownership record ---------- }

{ The marker file this setup puts into the OpenDeck copy it creates. Its content, a token, is in the record too: the
  uninstaller removes the copy only when both still match, so a copy that OpenDeck (or the person) replaced, or one
  that was there before, is never removed. }
const
  OpenDeckMarker = '.fadester-suite';

function OpenDeckMarkerToken(const Folder: String): String;
var
  Raw: AnsiString;
begin
  Result := '';
  if LoadStringFromFile(Folder + '\' + OpenDeckMarker, Raw) then Result := TrimText(String(Raw));
end;

function RecordSays(const Name, Value: String): Boolean;
var
  Have: String;
begin
  Result := RegQueryStringValue(HKLM64, OwnerKey, Name, Have) and (CompareText(Have, Value) = 0);
end;

{ True when the record holds a value for one of the three parts: then a record exists. The key itself is not enough
  (setup creates it only once something was recorded, but an older build created it before the first part ran). }
function RecordHasParts(): Boolean;
var
  P: Integer;
begin
  Result := False;
  for P := 0 to ProductCount - 1 do
    if RegValueExists(HKLM64, OwnerKey, ProductName(P)) then Result := True;
end;

function UninstallEntry(const AppId: String; var Version, Exe, AppPath: String): Boolean; forward;

{ The installation a part's uninstall entry names now, told apart from an earlier or later one (Codex final review,
  finding 4): its Inno Setup uninstall log (unins*.dat beside the uninstaller), which every install of the part rewrites,
  by its time and size. '' when it cannot be read. }
function PartStamp(P: Integer): String;
var
  Version, Exe, AppPath, Dat: String;
  Found: TFindRec;
begin
  Result := '';
  if not UninstallEntry(ProductAppId(P), Version, Exe, AppPath) or (Exe = '') then Exit;
  Dat := ChangeFileExt(Exe, '.dat');
  if not FindFirst(Dat, Found) then Exit;
  try
    { Its last write (100 ns units) and its size. }
    Result := IntToStr(Found.LastWriteTime.dwHighDateTime) + ':' + IntToStr(Found.LastWriteTime.dwLowDateTime) + ' ' +
              IntToStr(Found.SizeHigh) + ':' + IntToStr(Found.SizeLow);
  finally
    FindClose(Found);
  end;
end;

{ The name of a part's stamp in the ownership record. }
function StampName(P: Integer): String;
begin
  Result := ProductName(P) + ' installation';
end;

{ The part's installation is the one this setup recorded: both stamps known and the same. }
function StampMatches(P: Integer): Boolean;
var
  Recorded, Now: String;
begin
  Recorded := '';
  RegQueryStringValue(HKLM64, OwnerKey, StampName(P), Recorded);
  Now := PartStamp(P);
  Result := (Recorded <> '') and (Now <> '') and (Recorded = Now);
#ifdef BREAK_OWNERSTAMP_GUARD
  Result := True;
#endif
end;

procedure CaptureBefore();
var
  P: Integer;
  Recorded, Token: String;
begin
  if BeforeCaptured then Exit;
  BeforeCaptured := True;
  { Nothing is written here: a first run that stops before anything was installed leaves no record, so an earlier
    Suite Setup without a record still counts as "unknown" the next time. }
  RecordExisted := RecordHasParts();
  LegacySuite := ((not RecordExisted) and (InstalledVersion('{#SuiteAppId}') <> '')) or RecordSays('Legacy', 'yes');
  SetArrayLength(PresentBefore, ProductCount);
  SetArrayLength(OwnStillBefore, ProductCount);
  for P := 0 to ProductCount - 1 do
  begin
    PresentBefore[P] := InstalledVersion(ProductAppId(P)) <> '';
    OwnStillBefore[P] := PresentBefore[P] and RecordSays(ProductName(P), 'new') and StampMatches(P);
  end;
  OpenDeckExistedBefore := DirExists(OwnOpenDeckFolder());
  { A recorded OpenDeck copy that is gone, or that is no longer the one this setup made (its marker is missing or
    different: OpenDeck or the person replaced it), is no longer this setup's. }
  if RegQueryStringValue(HKLM64, OwnerKey, 'OpenDeckCopy', Recorded) then
  begin
    Token := '';
    RegQueryStringValue(HKLM64, OwnerKey, 'OpenDeckToken', Token);
    if not DirExists(Recorded) or (Token = '') or (OpenDeckMarkerToken(Recorded) <> Token) then
    begin
      RegDeleteValue(HKLM64, OwnerKey, 'OpenDeckCopy');
      RegDeleteValue(HKLM64, OwnerKey, 'OpenDeckToken');
      Log('OWNER: the recorded OpenDeck copy is gone or was replaced; record cleared: ' + Recorded);
    end;
  end;
  Log('OWNER: record ' + YesNo(RecordExisted) + ', earlier Suite Setup without a record ' + YesNo(LegacySuite) + '.');
end;

{ The installing person, kept from the first run that recorded something. Written with the first value, never
  before a part was installed. }
procedure RecordPerson();
var
  Recorded: String;
begin
  { An earlier Suite Setup that kept no record: said in the record, so a part this run cannot install now is still
    "unknown" (not "present") when a later run installs it. }
  if LegacySuite and not RecordSays('Legacy', 'yes') then RegWriteStringValue(HKLM64, OwnerKey, 'Legacy', 'yes');
  if RegValueExists(HKLM64, OwnerKey, 'InstallerAppData') then
  begin
    { A record from Suite Setup 1.5.x has no InstallerByDesktop: it is added when the recorded person is, for sure,
      the one at this desktop now. }
    if not RegValueExists(HKLM64, OwnerKey, 'InstallerByDesktop') then
    begin
      FindSignedInUser();
      Recorded := '';
      RegQueryStringValue(HKLM64, OwnerKey, 'InstallerSid', Recorded);
      if SignedInByDesktop and (SignedInSid <> '') and (CompareText(Recorded, SignedInSid) = 0) then
        RegWriteStringValue(HKLM64, OwnerKey, 'InstallerByDesktop', 'yes');
    end;
    Exit;
  end;
  FindSignedInUser();
  RegWriteStringValue(HKLM64, OwnerKey, 'InstallerSid', SignedInSid);
  { Whether that person was found for sure, as the owner of the desktop (not guessed from the settings hives): the
    uninstaller offers to delete their settings only then. }
  RegWriteStringValue(HKLM64, OwnerKey, 'InstallerByDesktop', YesNo(SignedInByDesktop and (SignedInSid <> '')));
  RegWriteStringValue(HKLM64, OwnerKey, 'InstallerAppData', SignedInAppData);
  RegWriteStringValue(HKLM64, OwnerKey, 'InstallerLocalAppData', SignedInLocalAppData);
end;

{ Chrome's external-extension entry for VJster: setup never writes it, in any run (OD-A, owner decision 2026-11-30),
  and never deletes one that is there: removing it would make Chrome remove VJster, even a copy added from the store.
  Only this setup's own ownership record is tidied: a ChromeEntry line whose entry is gone or was changed since is
  dropped (the uninstaller then offers nothing for it). Said in the log either way. }
procedure NoteChromeEntry();
begin
#ifdef BREAK_CHROME_GUARD
  { CI's mutation run: the old write, back. }
  if ChromePresent() and not RegKeyExists(HKLM32, ChromeExtKey) then RegWriteStringValue(HKLM32, ChromeExtKey, 'update_url', ChromeUpdateUrl);
#endif
#ifdef BREAK_CHROMEDELETE_GUARD
  { CI's mutation run: an old entry deleted at install. }
  RegDeleteKeyIncludingSubkeys(HKLM32, ChromeExtKey);
#endif
  if RecordSays('ChromeEntry', 'yes') and not ChromeEntryIsOurs() then
  begin
    RegDeleteValue(HKLM64, OwnerKey, 'ChromeEntry');
    RegDeleteValue(HKLM64, OwnerKey, 'ChromeMadeKeys');
    Log('CHROME-ENTRY: the entry an earlier Suite Setup recorded is gone or was changed; record line cleared.');
  end;
  if RecordSays('ChromeEntry', 'yes') then
    Log('CHROME-ENTRY: the entry an earlier Suite Setup wrote is still there; kept as it is (setup never deletes it).')
  else if RegKeyExists(HKLM32, ChromeExtKey) then
    Log('CHROME-ENTRY: an entry for VJster is there already and is not this setup''s; left as it is.');
  Log('CHROME-ENTRY: nothing written (setup never writes Chrome''s external-extension entry).');
end;

{ Right after a part's own installer succeeded. A part that was not there before is "new"; one that was keeps what
  the record already said (so an update by this setup never turns another installer's product into this setup's),
  else "present", or "unknown" after an earlier Suite Setup that kept no record. }
procedure RecordInstalled(P: Integer);
var
  Old, Value: String;
begin
  RecordPerson();
  Old := '';
  RegQueryStringValue(HKLM64, OwnerKey, ProductName(P), Old);
  if not PresentBefore[P] then Value := 'new'
  { Recorded as this setup's, but not the installation it recorded (installed again on its own since, or recorded before
    setup kept a stamp; Codex final review, finding 4): not known who installed it, as the uninstaller reads it too. }
  else if (Old = 'new') and not OwnStillBefore[P] then Value := 'unknown'
  else if (Old <> '') and (Old <> 'skipped') then Value := Old
  else if LegacySuite then Value := 'unknown'
  else Value := 'present';
  RegWriteStringValue(HKLM64, OwnerKey, ProductName(P), Value);
  { This setup's installation, told by its stamp: a later install on its own makes it another one. }
  if Value = 'new' then RegWriteStringValue(HKLM64, OwnerKey, StampName(P), PartStamp(P))
  else RegDeleteValue(HKLM64, OwnerKey, StampName(P));
  Log('OWNER: ' + ProductName(P) + ' ' + Value);
end;

{ After a successful run: a part this run did not install gets a value only when it has none yet. }
procedure RecordUntouched();
var
  P: Integer;
  Value, Person, Token: String;
  Anything: Boolean;
begin
  { No record from a run that installed nothing (no part, no new OpenDeck copy), unless one exists already. }
  Anything := RecordHasParts() or RecordSays('ChromeEntry', 'yes') or (OpenDeckCopyWanted() and DirExists(OwnOpenDeckFolder()) and not OpenDeckExistedBefore);
  for P := 0 to ProductCount - 1 do
    if ChildState[P] = 1 then Anything := True;
  if not Anything then
  begin
    Log('OWNER: nothing was installed in this run; no record is written.');
    Exit;
  end;
  RecordPerson();
  for P := 0 to ProductCount - 1 do
    if (ChildState[P] <> 1) and not RegValueExists(HKLM64, OwnerKey, ProductName(P)) then
    begin
      if InstalledVersion(ProductAppId(P)) = '' then Value := 'skipped'
      else if LegacySuite then Value := 'unknown'
      else Value := 'present';
      RegWriteStringValue(HKLM64, OwnerKey, ProductName(P), Value);
      Log('OWNER: ' + ProductName(P) + ' ' + Value);
    end;
  { The OpenDeck copy is this setup's only when this run created its folder (or an earlier run recorded it), and
    only for the person the record names: another person's run never replaces the recorded copy. }
  if OpenDeckCopyWanted() and DirExists(OwnOpenDeckFolder()) then
  begin
    Person := '';
    RegQueryStringValue(HKLM64, OwnerKey, 'InstallerAppData', Person);
    if OpenDeckExistedBefore then
      Log('OWNER: the OpenDeck copy was there before this run; it is recorded only if an earlier run created it.')
    else if RegValueExists(HKLM64, OwnerKey, 'OpenDeckCopy') then
      Log('OWNER: another OpenDeck copy is recorded already; this one is not recorded: ' + OwnOpenDeckFolder())
    else if CompareText(Person, UserAppData()) <> 0 then
      Log('OWNER: the record names another person; this OpenDeck copy is not recorded: ' + OwnOpenDeckFolder())
    else
    begin
      Token := GetDateTimeString('yyyymmddhhnnss', #0, #0) + '-' + IntToStr(GetCurrentProcessId()) + '-' + IntToStr(Random(1000000000));
      if SaveStringToFile(OwnOpenDeckFolder() + '\' + OpenDeckMarker, Token, False) then
      begin
        RegWriteStringValue(HKLM64, OwnerKey, 'OpenDeckCopy', OwnOpenDeckFolder());
        RegWriteStringValue(HKLM64, OwnerKey, 'OpenDeckToken', Token);
        Log('OWNER: OpenDeck copy new ' + OwnOpenDeckFolder());
      end
      else
        Log('OWNER: could not mark the OpenDeck copy; it is not recorded (and so never removed by the uninstaller).');
    end;
  end;
end;

{ ---------- wizard ---------- }

procedure BuildHelpLink(); forward;

#ifdef LEFT_SILENT_TEST
{ CI only: one /SPAWNWND verdict in the log, "SPAWN-PARSE: <name> found <hex> | none | refused". }
procedure LogSpawnParse(const Name, Tail: String; ParamSeen: Integer);
var
  Hex, Why: String;
  Found: Integer;
begin
  Found := SpawnSwitchIn(Uppercase(Tail), ParamSeen, Hex, Why);
  if Found = 1 then Log('SPAWN-PARSE: ' + Name + ' found ' + Hex)
  else if Found = 0 then Log('SPAWN-PARSE: ' + Name + ' none')
  else Log('SPAWN-PARSE: ' + Name + ' refused');
end;
#endif

{ The test-only build (LEFT_SILENT_TEST: silent moves, CI's own switches) runs only on CI. A release never has it. }
function InitializeSetup(): Boolean;
begin
  Result := True;
#ifdef LEFT_SILENT_TEST
  if GetEnv('CI') <> 'true' then
  begin
    Log('LEFT-TEST: this test-only build runs only on CI (CI=true); stopped.');
    SuppressibleMsgBox('This Fadester Suite Setup is a test-only build for CI. Use the release setup.', mbCriticalError, MB_OK, IDOK);
    Result := False;
    Exit;
  end;
  { CI only: the desktop hand-off's own checks, run once on the runner's desktop and said in the log, then setup stops
    before changing anything (Test-Suite.ps1 hand-off-check). }
  if SwitchGiven('/LEFTTESTHANDOFF') then
  begin
    { The engine can hash its own program file (what the spawn server's is compared with). }
    Log('DESKTOP-CHECK: own engine hashed ' + YesNo(HandOffFileHash(ParamStr(0)) <> ''));
    Log('DESKTOP-CHECK: hand-off allowed ' + YesNo(DesktopHandOffAllowed('CI check')));
    Result := False;
    Exit;
  end;
  { CI only: the /SPAWNWND reader on made-up command lines (a runner has no unelevated original process to give it a
    real one), each verdict in the log (Test-Suite.ps1 hand-off-check). }
  if SwitchGiven('/LEFTTESTSPAWNPARSE') then
  begin
    LogSpawnParse('single', '/SL5="$1,2,3,C:\SETUP.EXE" /SPAWNWND=$1A2B /FIRSTWND=$3C4D /VERYSILENT', 0);
    LogSpawnParse('lower-case', '/spawnwnd=$ff', 0);
    LogSpawnParse('duplicate', '/SPAWNWND=$1A2B /SPAWNWND=$1A2B', 0);
    LogSpawnParse('quoted-inside', '"/X /SPAWNWND=$1A2B"', 0);
    LogSpawnParse('quoted-whole', '"/SPAWNWND=$1A2B"', 0);
    LogSpawnParse('extra-after', '/SPAWNWND=$1A2BQ', 0);
    LogSpawnParse('no-digits', '/SPAWNWND=$', 0);
    LogSpawnParse('too-long', '/SPAWNWND=$123456789', 0);
    LogSpawnParse('sign', '/SPAWNWND=$-1', 0);
    LogSpawnParse('zero', '/SPAWNWND=$0', 0);
    LogSpawnParse('left-in-params', '/SPAWNWND=$1A2B', 1);
    LogSpawnParse('none', '/VERYSILENT /LOG="C:\A B\setup.log"', 0);
    LogSpawnParse('trailing-backslash', '/DIR="C:\X\" /SPAWNWND=$1A2B', 0);
    LogSpawnParse('tab', '/VERYSILENT' + #9 + '/SPAWNWND=$1A2B', 0);
    LogSpawnParse('dup-decimal', '/SPAWNWND=$1A2B /SPAWNWND=6699', 0);
    LogSpawnParse('dup-0x', '/SPAWNWND=$1A2B /SPAWNWND=0x1A2C', 0);
    LogSpawnParse('decimal-only', '/SPAWNWND=6699', 0);
    LogSpawnParse('left-in-params-only', '/VERYSILENT', 1);
    Result := False;
  end;
#endif
end;

procedure InitializeWizard();
var
  P: Integer;
begin
  Notes := '';
  CompanionInstalledNow := False;
  SetArrayLength(ChildState, ProductCount);
  for P := 0 to ProductCount - 1 do ChildState[P] := 0;
  LogIgnoredExtension();
  { The choose page ticks the OpenDeck line when a /LOADINF file names it; the log says what was read. }
  if CmdValue('/LOADINF') <> '' then
    Log('LOADINF: ' + CmdValue('/LOADINF') + '; names the opendeck task: ' + YesNo(LoadInfNamesOpenDeck()) + '.');
  if NewerInstalled('Midi Fadester', '{#MfAppId}', '{#MfVersion}') then
    Note('SKIP-NEWER', 'Midi Fadester ' + InstalledVersion('{#MfAppId}') + ' is already installed; setup carries {#MfVersion}, so it is left as it is.',
      FmtMessage(CustomMessage('NoteNewer'), ['Midi Fadester', InstalledVersion('{#MfAppId}'), '{#MfVersion}']));
  if OldVisualSidechainPresent() then
    Note('OLD-VS', 'The old separate Visual Sidechain plugin is installed.', CustomMessage('NoteOldVs'));
  if NewerInstalled('Playlister', '{#PlAppId}', '{#PlVersion}') then
    Note('SKIP-NEWER', 'Playlister ' + InstalledVersion('{#PlAppId}') + ' is already installed; setup carries {#PlVersion}, so it is left as it is.',
      FmtMessage(CustomMessage('NoteNewer'), ['Playlister', InstalledVersion('{#PlAppId}'), '{#PlVersion}']));
  if StoreEditionInstalled() then
    Note('STORE-EDITION', 'The Microsoft Store edition of Fadester Companion is installed; the standalone copy is not installed beside it.', CustomMessage('NoteStore'))
  else if NewerInstalled('Fadester Companion', '{#CoAppId}', '{#CoVersion}') then
    Note('SKIP-NEWER', 'Fadester Companion ' + InstalledVersion('{#CoAppId}') + ' is already installed; setup carries {#CoVersion}, so it is left as it is.',
      FmtMessage(CustomMessage('NoteNewer'), ['Fadester Companion', InstalledVersion('{#CoAppId}'), '{#CoVersion}']));
  if not StoreEditionInstalled() and (ZipCompanionCopy() <> '') then
    Note('ZIP-COMPANION', 'A Fadester Companion unpacked from a ZIP is in ' + ZipCompanionCopy() + ' and opens when the person signs in.',
      FmtMessage(CustomMessage('NoteZipCompanion'), [ZipCompanionCopy()]));
  { Said in the log only: Install replaces each where it can (no tick box, F5), or the last page says it stays (B1). }
  if StandaloneVjsterPresent() then
    Log('VJSTER-CLASH: the standalone VJster plugin is installed; Fadester for OBS includes VJster, and only one VJster link works at a time.');
  if OldIdInOpenDeck() then
    Log('OLD-ID-OPENDECK: an older Fadester for OBS, from before version 0.10, is in OpenDeck: ' + OpenDeckPlugins('') + '\' + OldPluginFolder);
  if SdPendingRemoval() then
    Log('SD-PENDING: Stream Deck is still removing an older copy of Fadester for OBS: ' + SdPendingFolder());
  { Before anything moves or is handed off: whether this person already had Fadester for OBS in Stream Deck. }
  SdHadFadester := FileExists(OwnStreamDeckManifest()) or OldIdPluginPresent() or SdPendingRemoval();
  { Decided here, before the page is built, so a newer copy that will be kept is on it too. }
  StreamDeckOfferWanted();
  if OpenDeckProgramPresent() or OpenDeckNamedOnCommandLine() or LoadInfNamesOpenDeck() then OpenDeckDecide();
  if SilentDefaultRun() and OpenDeckProgramPresent() then
    Log('OPENDECK: a silent run that names no components, other type or tasks adds Fadester for OBS to OpenDeck, as before (the OpenDeck program was found).');
  DecideRows();
  if not WizardSilent() then
  begin
    BuildChoosePage();
    ProgressPage := CreateOutputProgressPage(CustomMessage('ProgressTitle'), CustomMessage('ProgressSub'));
    BuildHelpLink();
  end
  else
  begin
    Log('PRETICK: not applied (a silent run, the command line or a /LOADINF file decides).');
    CollectLeftovers();
  end;
end;

function ShouldSkipPage(PageID: Integer): Boolean;
begin
  { The opendeck task's only page: the OpenDeck line on the choose page stands in for it. }
  Result := PageID = wpSelectTasks;
end;

procedure FinishVjster(); forward;
procedure FinishCompanion(); forward;

{ No question about closing Stream Deck or OpenDeck (hand test 2026-11-30, F5; owner steer: no new dialogs): what
  must wait for an app to be closed is said on the last page, with Help, and Install is never stopped for it. }
function NextButtonClick(CurPageID: Integer): Boolean;
begin
  Result := True;
  { The Companion first, in the notification area when the store page opens too, so it never covers that page. }
  if (CurPageID = wpFinished) then
  begin
    FinishCompanion();
    FinishVjster();
  end;
  { The OpenDeck line becomes the opendeck task, which the rest of setup (and a /SAVEINF file) reads. }
  if (CurPageID = wpSelectComponents) and ChooseReady then
  begin
    if OpenDeckChosen() then WizardSelectTasks('opendeck') else WizardSelectTasks('!opendeck');
    CollectLeftovers();
    Log('CHOSEN: ' + WizardSelectedComponents(False) + '; OpenDeck ' + YesNo(OpenDeckChosen()) + ' (line ' +
        YesNo(OpenDeckLineThere and WizardIsComponentSelected('opendeck')) + ', task ' + YesNo(WizardIsTaskSelected('opendeck')) + ')');
  end;
end;

{ ---------- chaining ---------- }

{ What to do next with a part that was just installed. }
function NextStep(P: Integer): String;
begin
  case P of
    PMf: Result := ' ' + CustomMessage('DoneNextMf');
    PPl: Result := ' ' + CustomMessage('DoneNextPl');
  else
    Result := ' ' + CustomMessage('DoneNextCo');
  end;
end;

{ Runs one part's own installer. '' when it worked, else the message for the Preparing page. }
function RunInstaller(P: Integer): String;
var
  Code: Integer;
  Args: String;
begin
  Result := '';
  PartsDone := PartsDone + 1;
  if PartsDone > PartsTotal then PartsTotal := PartsDone;
  Log('PROGRESS: part ' + IntToStr(PartsDone) + '/' + IntToStr(PartsTotal) + ' ' + ProductName(P));
  if ProgressPage <> nil then
    ProgressPage.SetText(FmtMessage(CustomMessage('StatusInstallingPart'), [ProductName(P), ProductVersion(P), IntToStr(PartsDone), IntToStr(PartsTotal)]), '');
  ExtractTemporaryFile(ProductFile(P));
  Log('Running ' + ProductFile(P));
  Args := '/VERYSILENT /SUPPRESSMSGBOXES /NORESTART /SP-';
  { The Companion's own setup always checks the Store edition itself, with the same rules and the same person (the
    desktop's owner); nothing about the person is passed on (Codex reviews 3 and 4). }
  if P = PCo then
  begin
#ifdef LEFT_SILENT_TEST
    { CI only (the test-only build): the Companion's test switches passed on, so its checks are tested through
      this setup too. }
    if CmdValue('/COTESTSTOREKEY') <> '' then Args := Args + ' "/COTESTSTOREKEY=' + CmdValue('/COTESTSTOREKEY') + '"';
    if CmdValue('/COTESTPERSON') <> '' then Args := Args + ' /COTESTPERSON=' + CmdValue('/COTESTPERSON');
    if SwitchGiven('/COTESTNODESKTOP') then Args := Args + ' /COTESTNODESKTOP';
    if SwitchGiven('/COTESTSECONDEXPLORER') then Args := Args + ' /COTESTSECONDEXPLORER';
#endif
    { A newer Companion is replaced only when /ALLOWDOWNGRADE allowed it here: its own silent setup refuses otherwise. }
    if SwitchGiven('/ALLOWDOWNGRADE') then Args := Args + ' /ALLOWDOWNGRADE';
    Log('COMPANION: its own setup runs with ' + Args);
  end;
  if not Exec(ExpandConstant('{tmp}\' + ProductFile(P)), Args, '', SW_HIDE, ewWaitUntilTerminated, Code) then
    Code := -1;
  { 3010 and 1641: done, Windows needs a restart. Setup asks for it at the end (NeedRestart). }
  if (Code = 3010) or (Code = 1641) then
  begin
    Log(ProductName(P) + ' asks for a restart (exit code ' + IntToStr(Code) + ').');
    ChildNeedsRestart := True;
    Code := 0;
  end;
  if Code = 0 then
  begin
    Log('INSTALLED: ' + ProductName(P));
    ChildState[P] := 1;
    if P = PCo then CompanionInstalledNow := True;
    RecordInstalled(P);
    SetOutcome(ProductOutcome(P), FmtMessage(CustomMessage('DoneInstalled'), [ProductName(P)]) + NextStep(P));
  end
  else
  begin
    Log('FAILED: ' + ProductName(P) + ' exit code ' + IntToStr(Code));
    Result := FmtMessage(CustomMessage('DoneFailed'), [ProductName(P), IntToStr(Code)]);
  end;
end;

{ True when this part's installer will really run in this run: ticked or named, not done already, not left to the
  Microsoft Store edition, not newer already. The pre-checks (OBS running, Fadester Companion running) use this, not
  the bare selection: the Store edition's program is also called Fadester Companion.exe, and a part that will be
  skipped needs nothing closed. }
function PartWillRun(P: Integer): Boolean;
begin
  Result := WizardIsComponentSelected(ProductComponent(P)) and (ChildState[P] = 0);
  if Result and (P = PCo) and (StoreEditionInstalled() or StoreEditionUnknown()) then Result := False;
  if Result and NewerInstalled(ProductName(P), ProductAppId(P), ProductVersion(P)) then Result := False;
end;

function ChainOne(P: Integer): String;
begin
  Result := '';
  if not WizardIsComponentSelected(ProductComponent(P)) then Exit;
  { Done earlier in this run (before a retry): its result stands, it is not run again. }
  if ChildState[P] <> 0 then Exit;
  { The Store-edition guard, checked again right before the installer, whatever the page or the command line chose. }
  if (P = PCo) and StoreEditionInstalled() then
  begin
    Log('STORE-EDITION: Fadester Companion left alone: the Microsoft Store edition is installed (checked again before its installer).');
    ChildState[P] := 3;
    SetOutcome('CO', CustomMessage('DoneStore'));
    Exit;
  end;
  if (P = PCo) and StoreEditionUnknown() then
  begin
    Log('STORE-EDITION: Fadester Companion not installed: setup could not tell whether the Microsoft Store edition is installed for the person at this desktop.');
    { One line of its own for deployment tools to look for: a silent run without a desktop user (no Explorer of this
      session) ends with exit code 0, the Companion left out (installer\README.md, "Never beside the Microsoft Store
      edition"). }
    Log('COMPANION-SKIPPED-STORE-UNKNOWN: Fadester Companion was not installed (the Microsoft Store edition could not be checked for the person at this desktop); the other parts went on, and the exit code stays 0.');
    ChildState[P] := 3;
    SetOutcome('CO', CustomMessage('CoSuiteStoreUnknown'));
    Exit;
  end;
  if NewerInstalled(ProductName(P), ProductAppId(P), ProductVersion(P)) then
  begin
    Log('SKIP-NEWER: ' + ProductName(P) + ' ' + InstalledVersion(ProductAppId(P)) + ' kept; bundled ' + ProductVersion(P) + '.');
    ChildState[P] := 2;
    SetOutcome(ProductOutcome(P), FmtMessage(CustomMessage('DoneKept'), [ProductName(P), InstalledVersion(ProductAppId(P)), ProductVersion(P)]));
    Exit;
  end;
  if CancelRequested then
  begin
    Log('CANCELLED: setup stopped before ' + ProductName(P) + ', as asked.');
    Result := CustomMessage('StopCancelled');
    Exit;
  end;
  Result := RunInstaller(P);
end;

function PrepareToInstall(var NeedsRestart: Boolean): String;
var
  Running, Shown: Boolean;
  Done: String;
  P: Integer;
begin
  Result := '';
  CancelRequested := False;
#ifndef BREAK_OBS_GUARD
  Running := (PartWillRun(PMf) or PartWillRun(PPl)) and ObsRunning();
#else
  Running := False;
#endif
  if Running then
  begin
    Log('OBS-RUNNING: OBS is running, or setup cannot tell; setup stopped before changing anything.');
    Result := CustomMessage('StopObsOpen');
    Exit;
  end;
  // Today's names, and the ones the app had up to 0.1.3.
  if PartWillRun(PCo) and (ProcessRunning('FadesterCompanionBridge.exe') or ProcessRunning('Fadester Companion.exe')
    or ProcessRunning('FadesterTourBoxBridge.exe') or ProcessRunning('Fadester for TourBox.exe')) then
  begin
    Log('COMPANION-RUNNING: setup stopped before changing anything.');
    Result := CustomMessage('StopCompanionRunning');
    Exit;
  end;
#ifndef BREAK_OPENDECK_GUARD
  { Fails safe: "cannot tell" counts as running (ProcessState -1), as for the leftover moves. }
  Running := OpenDeckChosen() and (OpenDeckDecide() = 1) and (ProcessState('opendeck.exe') <> 0);
#else
  Running := False;
#endif
  if Running then
  begin
    Log('OPENDECK-RUNNING: setup stopped before changing anything.');
    Result := CustomMessage('StopOpenDeckOpen');
    Exit;
  end;
  CaptureBefore();
  { "(k of N)": N is the parts whose installer really runs now (not a Store edition, a newer copy or one done before
    a retry). }
  PartsTotal := 0;
  PartsDone := 0;
  for P := 0 to ProductCount - 1 do
    if PartWillRun(P) then PartsTotal := PartsTotal + 1;
  HelpPage := 'setup';
  HelpAnchor := 'install';
  Shown := (ProgressPage <> nil) and not WizardSilent();
  InChain := True;
  if Shown then
  begin
    ProgressPage.SetText('', '');
    ProgressPage.Show;
    { A moving bar: the parts' installers say nothing about their progress. Exec keeps the window's messages
      flowing while it waits, so Windows animates it. }
    ProgressPage.SetProgress(0, 100);
    ProgressPage.ProgressBar.Style := npbstMarquee;
    { Only what the script can know: the bar was given the marquee style. Whether Windows animates it while a
      part's installer runs is seen on screen only (installer\README.md, hand checks). }
    Log('PROGRESS: progress page shown, bar set to the marquee style.');
  end;
  try
    Result := ChainOne(PMf);
    if Result = '' then Result := ChainOne(PPl);
    if Result = '' then Result := ChainOne(PCo);
  finally
    InChain := False;
    if Shown then
    begin
      ProgressPage.ProgressBar.Style := npbstNormal;
      ProgressPage.Hide;
    end;
  end;
  if Result <> '' then
  begin
    { A readable partial report: what was done before setup stopped (nothing of it is rolled back). }
    Done := RenderOutcomes();
    if Done <> '' then Result := Result + #13#10#13#10 + CustomMessage('PartialDone') + #13#10#13#10 + Done;
    LogOutcomes('Summary (setup stopped)');
  end;
end;

function NeedRestart(): Boolean;
begin
  Result := ChildNeedsRestart;
end;

procedure CancelButtonClick(CurPageID: Integer; var Cancel, Confirm: Boolean);
begin
  { While a part's installer runs, setup cannot stop it halfway: it stops before the next part instead. }
  if InChain then
  begin
    Confirm := False;
    Cancel := False;
    if SuppressibleMsgBox(CustomMessage('CancelAsk'), mbConfirmation, MB_YESNO, IDNO) = IDYES then
    begin
      CancelRequested := True;
      Log('Cancel asked while a part was installing: setup stops before the next part.');
      if ProgressPage <> nil then ProgressPage.SetText(CustomMessage('CancelWait'), '');
    end;
  end;
end;

{ The Stream Deck hand-off and its lines. The old-ID and both-IDs lines are said whether or not the part was ticked. }
procedure StreamDeckOutcome();
var
  Package, Deck: String;
begin
  StreamDeckOfferWanted();
  if BothIds then
  begin
    { A real problem: it stays in the result, and its sentence with Help (setup never moves Stream Deck's own copy). }
    SetOutcome('BOTH-IDS', FmtMessage(CustomMessage('NoteBothSd'), [OldIdPluginInBrackets()]));
    SetFinish('FIN-BOTH-IDS', CustomMessage('FinBothIds'), 'both-ids');
  end;
  if StreamDeckOffer = 3 then
  begin
    SetOutcome('SD', FmtMessage(CustomMessage('NoteOldIdSd'), [OldIdPluginInBrackets(), '{#SdVersion}']));
    SetFinish('FIN-OLD-ID-SD', CustomMessage('FinOldIdSd'), 'old-stream-deck-copy');
    Exit;
  end;
  if not WizardIsComponentSelected('streamdeck') then Exit;
  Package := ExpandConstant('{app}\packages\{#SdFile}');
  Deck := StreamDeckExe();
  if not StreamDeckOfferWanted() then
    SetOutcome('SD', FmtMessage(CustomMessage('NoteNewerSd'), [ShownVersion(ManifestVersion(OwnStreamDeckManifest(), 'Version')), '{#SdVersion}']))
  else if SdPendingRemoval() then
  begin
    { Stream Deck would not take it now (hand test 2026-11-28, finding 24): it is not handed off, and the last page
      says why, with Help. Install was not blocked (B4). The package stays in setup's folder. }
    Log('SD-PENDING: not handed off: Stream Deck is still removing an older copy: ' + SdPendingFolder());
    SetFinish('FIN-SD-PENDING', CustomMessage('FinSdPending'), 'finish-removal');
  end
  else if (Deck <> '') and not WizardSilent() then
  begin
    { Stream Deck installs the plugin itself, as the signed-in user, so its own files are never written behind its
      back. This is a hand-off: Stream Deck says when it is installed. }
    { "Pick Fadester Starter" only on a first install: someone updating has their own profile (hand test F4). }
    if HandToDesktop(Package, '', 'Stream Deck package') then
    begin
      { Windows was asked to open the package; whether Stream Deck took it, setup cannot see (a broken file association
        opens nothing): the line says what to do then (Codex review 3 of PR #92). }
      if SdHadFadester then SetOutcome('SD', CustomMessage('DoneSdImporting') + ' ' + FmtMessage(CustomMessage('DoneSdIfNothing'), [Package]))
      else SetOutcome('SD', CustomMessage('DoneSdImporting') + ' ' + CustomMessage('DoneSdStarter') + ' ' + FmtMessage(CustomMessage('DoneSdIfNothing'), [Package]));
    end
    else
    begin
      { Not opened as the person at this desktop for sure (or Explorer could not start): the last page says to open
        the package by hand. }
      Log('Fadester for OBS was not handed to Stream Deck; the last page says to open the package by hand.');
      SetOutcome('SD', FmtMessage(CustomMessage('DoneSdOpen'), [Package]));
    end;
  end
  else
    SetOutcome('SD', FmtMessage(CustomMessage('DoneSdReady'), [Package]));
end;

{ A leftover's folder is still there, beside this setup's Fadester for OBS in that app (there, or handed to Stream
  Deck in this run): then the last page says so. A standalone VJster with no Fadester for OBS beside it is that
  person's only VJster, and is not mentioned. }
function LeftStays(Id: Integer): Boolean;
begin
  Result := LeftDetectedNow(Id);
  if not Result then Exit;
  if LeftApp(Id) = LeftAppSd then
    Result := FileExists(OwnStreamDeckManifest()) or (WizardIsComponentSelected('streamdeck') and (StreamDeckOffer = 1))
  else
    Result := FileExists(OwnOpenDeckFolder() + '\manifest.json');
end;

function VjsterHandOffWanted(): Boolean;
begin
  { Something on this PC that VJster works with: Fadester for OBS in Stream Deck or OpenDeck (ticked now, or there
    already), or Fadester Companion (standalone or its Microsoft Store edition). }
  Result := WizardIsComponentSelected('streamdeck') or OpenDeckChosen() or (InstalledVersion('{#CoAppId}') <> '') or
            StoreEditionInstalled() or FileExists(OwnStreamDeckManifest()) or FileExists(OwnOpenDeckFolder() + '\manifest.json');
end;

{ True when nothing of the suite is due on this PC: each part installed at the version this setup carries or newer
  (the Companion's Store edition counts), Fadester for OBS current in Stream Deck when the Stream Deck app is there,
  and in OpenDeck when the OpenDeck program is there. }
function EverythingUpToDate(): Boolean;
var
  P: Integer;
  Have: String;
begin
  Result := True;
  for P := 0 to ProductCount - 1 do
    if not ((P = PCo) and StoreEditionInstalled()) then
    begin
      Have := InstalledVersion(ProductAppId(P));
      if (Have = '') or (CompareVersions(Have, ProductVersion(P)) < 0) then Result := False;
    end;
  if StreamDeckAppPresent() then
  begin
    Have := ManifestVersion(OwnStreamDeckManifest(), 'Version');
    if (Have = '') or (CompareVersions(Have, '{#SdVersion}') < 0) then Result := False;
  end;
  if OpenDeckProgramPresent() then
  begin
    Have := ManifestVersion(OwnOpenDeckFolder() + '\manifest.json', 'Version');
    if (Have = '') or (CompareVersions(Have, '{#SdVersion}') < 0) then Result := False;
  end;
end;

{ The last page lists what this run did and what needs doing; a part that was not ticked is not listed (hand test
  finding 20: the list was long enough to scroll). }
procedure BuildSummary();
begin
  StreamDeckOutcome();
  if OpenDeckChosen() then
  begin
    if OpenDeckDecide() = 2 then
      SetOutcome('OPENDECK', CustomMessage('DoneOpenDeckKept'))
    else if OpenDeckWriteSafe() then
      SetOutcome('OPENDECK', CustomMessage('DoneOpenDeckAdded'));
  end;
  if OldVisualSidechainFolderPresent() then
  begin
    Log('OLD-VS: the old separate Visual Sidechain plugin is still installed after setup.');
    SetOutcome('OLD-VS', CustomMessage('DoneOldVs'));
  end;
  if OpenDeckChosen() and (OpenDeckDecide() = 1) and not OpenDeckWriteSafe() then
    SetOutcome('OPENDECK', CustomMessage('DoneOpenDeckUnsafe'));
  { The leftovers that stay (B6): one sentence each, with its own Help link. What was moved is in the result above. }
  CollectLeftovers();
  { The separate VJster plugin in Stream Deck: Stream Deck was open (or setup could not tell) when it was to be
    replaced, so the sentence says to close Stream Deck and run setup again, as for OpenDeck (no dialog: F5). }
  if LeftStays(LVjsterSd) and LeftAppOpen[LVjsterSd] then
    SetFinish('FIN-VJSTER-SD-OPEN', CustomMessage('FinVjsterSdRunning'), 'old-vjster-plugin')
  else if LeftStays(LVjsterSd) then
    SetFinish('FIN-VJSTER-SD', FmtMessage(CustomMessage('FinVjsterLeft'), ['Stream Deck']), 'old-vjster-plugin');
  { The OpenDeck upgrade: one sentence when it ran and could not finish; the plain "still there" ones otherwise. }
  if OdUpgradeState = 2 then
    SetFinish('FIN-OD-UPGRADE-OPEN', CustomMessage('FinUpgradeOdRunning'), 'opendeck-upgrade')
  else if OdUpgradeState = 4 then
    SetFinish('FIN-OD-UPGRADE-RESTORE', FmtMessage(CustomMessage('FinUpgradeOdRestoreFailed'), [OdUpgradeBackup]), 'put-back')
  else if (OdUpgradeState = 3) and (LeftStays(LVjsterOd) or LeftStays(LOldIdOd)) then
  begin
    { VJster kept on purpose, its OBS pages would stop connecting: said plainly, with Help, also when the older
      Fadester for OBS stays too (Sonnet QA of the r1 fixes, S3). The general line for anything else that stays. }
    if OdVjsterObsDiffers and LeftStays(LVjsterOd) then
      SetFinish('FIN-OD-VJSTER-OBS', CustomMessage('FinUpgradeOdVjsterObs'), 'opendeck-upgrade');
    if OdOldIdObsDiffers and LeftStays(LOldIdOd) then
      SetFinish('FIN-OD-OLDID-OBS', CustomMessage('FinUpgradeOdOldIdObs'), 'opendeck-upgrade');
    if (LeftStays(LOldIdOd) and not OdOldIdObsDiffers) or (LeftStays(LVjsterOd) and not OdVjsterObsDiffers) then
      SetFinish('FIN-OD-UPGRADE-FAILED', CustomMessage('FinUpgradeOdFailed'), 'opendeck-upgrade');
  end
  else
  begin
    if LeftStays(LVjsterOd) then SetFinish('FIN-VJSTER-OD', FmtMessage(CustomMessage('FinVjsterLeft'), ['OpenDeck']), 'old-vjster-plugin');
    if LeftStays(LOldIdOd) then SetFinish('FIN-OLDID-OD', CustomMessage('FinOldIdOdLeft'), 'old-opendeck-copy');
  end;
  { The unpacked extension an earlier Suite Setup put here stays until Fadester Suite is uninstalled. }
  if DirExists(ExpandConstant('{app}\vjster-extension')) then
    SetFinish('FIN-OLD-EXT', CustomMessage('FinOldExt'), 'old-extension');
  { TourBox only for someone with TourBox Console (hand test: it showed with no TourBox at all), and without the
    folder: Fadester Companion's Import button finds the preset itself. }
  if TourBoxConsolePresent() and (InstalledVersion('{#CoAppId}') <> '') and DirExists(AddBackslash(CompanionFolder()) + 'presets') then
    SetOutcome('TOURBOX', CustomMessage('DoneTourBox'));
  { Nothing to say: one short line rather than an empty box. "Everything was already up to date." only when that is
    true; when something was left out (unticked, or held back while Stream Deck was still removing a copy), "Nothing
    was installed." }
  if GetArrayLength(OutcomeTexts) = 0 then
  begin
    if EverythingUpToDate() then SetOutcome('NOTHING', CustomMessage('DoneNothing'))
    else SetOutcome('NOTHING', CustomMessage('DoneNoneInstalled'));
  end;
  SummaryText := RenderOutcomes();
  LogOutcomes('Summary');
end;

procedure UninstallOpensChecklist(); forward;

procedure CurStepChanged(CurStep: TSetupStep);
begin
  { The entry's own command is set as soon as the entry is there (ssPostInstall: before the last page shows), and
    checked again at the very end; it is changed only once. }
  if CurStep = ssInstall then
  begin
    { The OpenDeck copy's guard is decided again right before [Files] copies (agy QA of the Codex r1 fixes, finding 5):
      the choose page may have asked minutes earlier, before the parts' installers ran. Once for the whole copy, then
      kept for the last page. }
    OpenDeckSafe := 0;
  end
  else if CurStep = ssPostInstall then
  begin
    { Every run, silent or not: nothing is written for Chrome, and an entry an older setup wrote stays. }
    NoteChromeEntry();
    RecordUntouched();
    { The leftover moves: after the parts' checks and installers and the OpenDeck copy, before Stream Deck is handed
      this setup's plugin (BuildSummary), so the hand-off still runs in this same run. }
    RunLeftoverMoves();
    BuildSummary();
    UninstallOpensChecklist();
  end
  else if CurStep = ssDone then
    UninstallOpensChecklist();
end;

{ The help's language folder for setup's language (one helper for every link and for the Companion's --language). }
function HelpLangCode(): String;
begin
  Result := ActiveLanguage();
  if Result = 'ptbr' then Result := 'pt-BR'
  else if Result = 'zhcn' then Result := 'zh-CN'
  else if Result = 'zhtw' then Result := 'zh-TW';
end;

{ VJster's Chrome Web Store page in setup's language (?hl=), so the store's words match what the last page quotes. }
function VjsterStorePage(): String;
begin
  Result := VjsterStoreUrl + '?hl=' + HelpLangCode();
end;

{ VJster's Chrome Web Store page, as the person signed in (not as the administrator setup runs as): in Chrome when it
  is installed, else in Edge (which installs it from that page too), else in the default browser. A failure is said,
  never fatal. True when a browser was started. }
function OpenVjsterStore(): Boolean;
var
  Browser: String;
begin
  Result := False;
  { Never in a silent run, whoever calls it; never waited on (ewNoWait). }
  if WizardSilent() then Exit;
  { Not the desktop's owner for sure: the address at once, without asking twice. }
  if not DesktopHandOffAllowed('VJster store page') then
  begin
    ShowAddress(VjsterStorePage());
    Exit;
  end;
  Browser := ChromeExePath();
  if Browser = '' then Browser := EdgeExePath();
  if Browser <> '' then
  begin
    Result := HandToDesktop(Browser, VjsterStorePage(), 'VJster store page');
    if Result then Log('VJSTER-STORE: opened the Chrome Web Store page in ' + Browser + ': ' + VjsterStorePage())
    else Log('VJSTER-STORE: ' + Browser + ' was not started as the person at this desktop; trying the default browser.');
  end;
  if Result then Exit;
  Result := HandToDesktop(VjsterStorePage(), '', 'page');
  if Result then
    Log('VJSTER-STORE: opened the Chrome Web Store page in the default browser.')
  else
  begin
    { Not as the person at this desktop for sure: the address, to be opened by hand. }
    Log('VJSTER-STORE: no browser was started; the address is shown.');
    ShowAddress(VjsterStorePage());
  end;
end;

{ Finish was clicked: "Add VJster to Chrome" ticked opens VJster's store page (the person clicks Add to Chrome there);
  unticked, nothing. Nothing is ever written for Chrome: not here, not when Windows restarts now, not when no browser
  could be started (OD-A, owner decision 2026-11-30). }
procedure FinishVjster();
begin
  { Only a person's Finish: a silent run never opens a browser (Inno Setup steps through the pages in a silent run
    too, and a browser started by setup became a child that kept scripted runs waiting: CI, 2026-11-29). }
  if WizardSilent() then
  begin
    Log('VJSTER-STORE: a silent run opens no browser.');
    Exit;
  end;
  if (VjsterBox = nil) or not VjsterBox.Visible then Exit;
  if VjsterBox.Checked then
  begin
    { Windows restarts right after Finish: no browser now (it would be cut off). The tick is greyed and off then
      (RestartAnswerClick), so this is only a safety net. }
    if WizardForm.YesRadio.Visible and WizardForm.YesRadio.Checked then
      Log('VJSTER-STORE: Windows restarts now, so the store page is not opened; nothing is written for Chrome.')
    else
      OpenVjsterStore();
  end
  else
    Log('VJSTER-STORE: Add VJster to Chrome was not ticked: no store page.');
end;

{ A help page in setup's language: Page.html, and #Anchor when given. }
function HelpUrl(const Page, Anchor: String): String;
begin
  Result := HelpSite + HelpLangCode() + '/' + Page + '.html';
  if Anchor <> '' then Result := Result + '#' + Anchor;
end;

{ Opens a help page as the person at this desktop (HandToDesktop); otherwise the address is shown, to be opened by hand. }
procedure OpenHelp(const Url: String);
begin
  if HandToDesktop(Url, '', 'page') then Log('HELP: opened ' + Url)
  else ShowAddress(Url);
end;

{ The wizard's Help link: the help page for the page on screen. It changes nothing, so it is safe to click while a
  part's installer runs. }
procedure HelpLinkClick(Sender: TObject; const Link: string; LinkType: TSysLinkType);
begin
  if HelpPage = '' then OpenHelp(HelpUrl('index', '')) else OpenHelp(HelpUrl(HelpPage, HelpAnchor));
end;

{ A leftover sentence's Help: its own section of the help's setup page. }
procedure FinLinkClick(Sender: TObject; const Link: string; LinkType: TSysLinkType);
begin
  OpenHelp(HelpUrl('setup', Link));
end;

{ One Help link in the wizard's bottom bar, on every page, left-aligned opposite the buttons (A4): as far from the
  left edge as the Cancel button is from the right one. }
procedure BuildHelpLink();
begin
  HelpLink := TNewLinkLabel.Create(WizardForm);
  HelpLink.Parent := WizardForm;
  HelpLink.AutoSize := True;
  HelpLink.Caption := '<a id="help">' + CustomMessage('HelpLink') + '</a>';
  HelpLink.UseVisualStyle := HighContrastActive;
  HelpLink.OnLinkClick := @HelpLinkClick;
  HelpLink.Left := WizardForm.ClientWidth - (WizardForm.CancelButton.Left + WizardForm.CancelButton.Width);
  HelpLink.Top := WizardForm.CancelButton.Top + (WizardForm.CancelButton.Height - HelpLink.Height) div 2;
  HelpLink.Anchors := [akLeft, akBottom];
  if HelpLink.Left + HelpLink.Width > WizardForm.BackButton.Left - ScaleX(12) then
    Log('HELP: the Help link comes closer than ScaleX(12) to the Back button.');
  HelpPage := 'setup';
  HelpAnchor := 'choose';
end;

{ Finish was clicked with "Open Fadester Companion" ticked: it starts as the person signed in, in setup's language.
  When the store page opens too, it starts in the notification area (--after-setup), so it never covers that page;
  there is nothing to wait for. Nothing in a silent run or with "Yes, restart now". }
procedure FinishCompanion();
var
  Args: String;
begin
  if WizardSilent() then Exit;
  if (CompanionBox = nil) or not CompanionBox.Visible or not CompanionBox.Checked then Exit;
  if WizardForm.YesRadio.Visible and WizardForm.YesRadio.Checked then Exit;
  Args := '--language ' + HelpLangCode();
  if (VjsterBox <> nil) and VjsterBox.Visible and VjsterBox.Checked then Args := Args + ' --after-setup';
  if HandToDesktop(CompanionExe(''), Args, 'open Companion') then
    Log('COMPANION: started with ' + Args)
  else
  begin
    { Not started as the person at this desktop for sure: said, with how to start it (as the Companion's own setup). }
    Log('COMPANION: not started; the person is told to open it from the Start menu.');
    SuppressibleMsgBox(CustomMessage('DoneNextCo'), mbInformation, MB_OK, IDOK);
  end;
end;

{ A SysLink label's height for its width (it wraps), or a two-line guess when Windows does not say. }
function LinkHeight(Link: TNewLinkLabel): Integer;
begin
  Result := SendMessage(Link.Handle, LinkIdealHeight, Link.Width, 0);
  if Result <= 0 then Result := ScaleY(34);
end;

procedure VjsterBoxClick(Sender: TObject);
begin
  VjsterNoteLabel.Enabled := VjsterBox.Checked;
  if VjsterBox.Enabled then VjsterWanted := VjsterBox.Checked;
end;

{ The restart question's answer: with Windows restarting now, Finish opens no browser, so "Yes, restart now" leaves
  the VJster tick off and greyed; "No, I will restart later" gives it back as it was (then Finish opens the store
  page). }
procedure RestartAnswerClick(Sender: TObject);
begin
  if (VjsterBox = nil) or not VjsterBox.Visible then Exit;
  if Sender = nil then VjsterWanted := VjsterBox.Checked;
  if WizardForm.YesRadio.Checked then
  begin
    VjsterBox.Enabled := False;
    VjsterBox.Checked := False;
  end
  else
  begin
    VjsterBox.Enabled := True;
    VjsterBox.Checked := VjsterWanted;
  end;
  VjsterNoteLabel.Enabled := VjsterBox.Checked or not VjsterBox.Enabled;
end;

{ The last page: the result in a box that can be focused and scrolled, then, in a fixed area at the bottom with at
  least ScaleY(18) of space above it (hand test finding 21: the tick box right under the list got clicked by
  mistake): "Open Fadester Companion" (when this run installed it; or the restart question), one sentence per leftover
  that stays, each with its own Help link (B6), and "Add VJster to Chrome" (or "to Edge" when Edge is the only one)
  with what it does. The wizard's Help link is in the bottom bar. Laid out from the bottom up (ScaleY(10) above the
  footer rule) whatever the language and display scaling; the box gets what is left. When that is too little, step by
  step: a short note, then the whole VJster note goes (the tick box stays), then the gaps get smaller; the leftover sentences and their Help links always stay (they wrap). A box that still cannot
  have ScaleY(24) is hidden rather than drawn over anything. }
procedure ShowFinishedPage();
var
  Page: TNewNotebookPage;
  Gap, Top, Left, Width, MemoHeight, Y, Shift, Indent, Pass, I, H: Integer;
  Finish, NoteText, Caption: String;
  EdgeOnly, NoteShown, Restart: Boolean;
begin
  { Only with a person at the screen: a silent run shows no last page. }
  if WizardSilent() then Exit;
  Page := WizardForm.FinishedPage;
  Indent := ScaleX(18);
  Left := WizardForm.FinishedLabel.Left;
  Width := WizardForm.FinishedLabel.Width;
  EdgeOnly := not ChromePresent() and EdgePresent();
  Restart := WizardForm.YesRadio.Visible;
  if SummaryMemo = nil then
  begin
    SummaryMemo := TNewMemo.Create(WizardForm);
    SummaryMemo.Parent := Page;
    SummaryMemo.ReadOnly := True;
    SummaryMemo.WordWrap := True;
    SummaryMemo.ScrollBars := ssVertical;
    SummaryMemo.TabStop := True;
    SummaryMemo.WantReturns := False;
    CompanionBox := TNewCheckBox.Create(WizardForm);
    CompanionBox.Parent := Page;
    CompanionBox.Caption := CustomMessage('OpenCompanion');
    CompanionBox.Checked := True;
    SetArrayLength(FinLinks, GetArrayLength(FinTexts));
    for I := 0 to GetArrayLength(FinTexts) - 1 do
    begin
      FinLinks[I] := TNewLinkLabel.Create(WizardForm);
      FinLinks[I].Parent := Page;
      FinLinks[I].AutoSize := False;
      FinLinks[I].UseVisualStyle := HighContrastActive;
      FinLinks[I].Caption := FinTexts[I] + ' <a id="' + FinTopics[I] + '">' + CustomMessage('HelpLink') + '</a>';
      FinLinks[I].OnLinkClick := @FinLinkClick;
    end;
    VjsterBox := TNewCheckBox.Create(WizardForm);
    VjsterBox.Parent := Page;
    if EdgeOnly then VjsterBox.Caption := CustomMessage('VjsterTickEdge') else VjsterBox.Caption := CustomMessage('VjsterTick');
    VjsterBox.OnClick := @VjsterBoxClick;
    VjsterNoteLabel := TNewStaticText.Create(WizardForm);
    VjsterNoteLabel.Parent := Page;
    VjsterNoteLabel.AutoSize := False;
    VjsterNoteLabel.WordWrap := True;
    { Ticked when Chrome or Edge is found and a silent-run switch did not turn it off; untick to skip opening the store page. }
    VjsterBox.Checked := (ChromePresent() or EdgePresent()) and WizardIsTaskSelected('vjsterchrome');
    Log('VJSTER-STORE: Add VJster to Chrome starts ' + YesNo(VjsterBox.Checked) + ' (Chrome ' + YesNo(ChromePresent()) + ', Edge ' + YesNo(EdgePresent()) + ').');
  end;
  SummaryMemo.Text := SummaryText;
  SummaryMemo.Visible := True;
  { "Open Fadester Companion" when this run installed it; never beside the restart question (Inno Setup hid its run
    list there too): Windows restarts, and nothing is started then. }
  CompanionBox.Visible := CompanionJustInstalled() and not Restart;
  { Inno Setup's own sentence over the box, without its "Click Finish to exit Setup.", which the button says already:
    the box gets the room. Not when Windows must restart (then the sentence is Inno Setup's restart text). }
  if not Restart then
  begin
    Caption := SetupMessage(msgFinishedLabelNoIcons);
    StringChangeEx(Caption, '[name]', 'Fadester Suite', True);
    WizardForm.FinishedLabel.Caption := Caption;
    WizardForm.FinishedLabel.AdjustHeight;
  end;
  { Not offered when VJster is already in this person's browser: there is nothing to add. }
  if EdgeOnly then VjsterBox.Visible := VjsterHandOffWanted() and not VjsterInEdge()
  else VjsterBox.Visible := VjsterHandOffWanted() and not VjsterInChrome();
  Finish := ButtonName(SetupMessage(msgButtonFinish));
  NoteShown := VjsterBox.Visible;
  VjsterNoteLabel.Enabled := VjsterBox.Checked;
  Top := WizardForm.FinishedLabel.Top + WizardForm.FinishedLabel.Height + ScaleY(8);

  for Pass := 1 to 4 do
  begin
    { Pass 1 all of it, 2 a one-line short note, 3 without the note, 4 with smaller gaps. }
    if Pass = 3 then NoteShown := False;
    if Pass = 4 then Gap := ScaleY(4) else Gap := ScaleY(8);
    { What Finish does: with Windows restarting now, it opens no browser (FinishVjster); the note says how to get the
      page now (choose "No, I will restart later"). }
    if Restart then
    begin
      if EdgeOnly then NoteText := FmtMessage(CustomMessage('VjsterRestartEdge'), [ButtonName(SetupMessage(msgNoRadio)), Finish])
      else NoteText := FmtMessage(CustomMessage('VjsterRestartNote'), [ButtonName(SetupMessage(msgNoRadio)), Finish]);
    end
    else
    begin
      if EdgeOnly then NoteText := FmtMessage(CustomMessage('VjsterTickNoteEdge'), [Finish])
      else NoteText := FmtMessage(CustomMessage('VjsterTickNote'), [Finish]);
    end;
    if Pass >= 2 then
    begin
      if Restart then NoteText := FmtMessage(CustomMessage('VjsterShortRestart'), [ButtonName(SetupMessage(msgNoRadio))])
      else if EdgeOnly then NoteText := FmtMessage(CustomMessage('VjsterShortNoteEdge'), [Finish])
      else NoteText := FmtMessage(CustomMessage('VjsterShortNote'), [Finish]);
    end;
    VjsterNoteLabel.Caption := NoteText;
    VjsterNoteLabel.Width := Width - Indent;
    VjsterNoteLabel.AdjustHeight;
    VjsterNoteLabel.Visible := NoteShown;

    { From the bottom up, ScaleY(10) above the footer rule: the VJster tick box and its note. }
    Y := Page.Height - ScaleY(10);
    if VjsterBox.Visible then
    begin
      if NoteShown then
      begin
        VjsterNoteLabel.Left := Left + Indent;
        VjsterNoteLabel.Top := Y - VjsterNoteLabel.Height;
        Y := VjsterNoteLabel.Top - ScaleY(2);
      end;
      VjsterBox.SetBounds(Left, Y - ScaleY(17), Width, ScaleY(17));
      Y := VjsterBox.Top - Gap;
    end;
    { The leftover sentences, each with its Help link: wrapped to the page's width, never dropped. }
    for I := GetArrayLength(FinLinks) - 1 downto 0 do
    begin
      FinLinks[I].Width := Width;
      H := LinkHeight(FinLinks[I]);
      FinLinks[I].SetBounds(Left, Y - H, Width, H);
      Y := FinLinks[I].Top - ScaleY(2);
    end;
    if GetArrayLength(FinLinks) > 0 then Y := Y - Gap + ScaleY(2);
    if CompanionBox.Visible then
    begin
      CompanionBox.SetBounds(Left, Y - ScaleY(17), Width, ScaleY(17));
      Y := CompanionBox.Top - Gap;
    end;
    if Restart then
    begin
      { The two answers right under each other in the last pass. }
      if Pass = 4 then WizardForm.NoRadio.Top := WizardForm.YesRadio.Top + WizardForm.YesRadio.Height + ScaleY(2);
      Shift := Y - (WizardForm.NoRadio.Top + WizardForm.NoRadio.Height);
      WizardForm.YesRadio.Top := WizardForm.YesRadio.Top + Shift;
      WizardForm.NoRadio.Top := WizardForm.NoRadio.Top + Shift;
      Y := WizardForm.YesRadio.Top - Gap;
    end;
    { At least ScaleY(18) between the box and the first line under it (ScaleY(8) in the last pass). }
    if Pass = 4 then MemoHeight := Y - ScaleY(8) - Top else MemoHeight := Y - ScaleY(18) - Top;
    if MemoHeight >= ScaleY(40) then Break;
    Log('FINISHED-PAGE: little room (pass ' + IntToStr(Pass) + ').');
  end;
  { Windows restarting now: Finish opens no browser then, so the tick follows the answer: off with "Yes, restart now",
    back as it was with "No, I will restart later". }
  if Restart then
  begin
    WizardForm.YesRadio.OnClick := @RestartAnswerClick;
    WizardForm.NoRadio.OnClick := @RestartAnswerClick;
    RestartAnswerClick(nil);
  end;
  if MemoHeight >= ScaleY(24) then
    SummaryMemo.SetBounds(Left, Top, Width, MemoHeight)
  else
  begin
    { Never drawn over anything: the box goes (the log has every line of it). }
    SummaryMemo.Visible := False;
    Log('FINISHED-PAGE: no room for the result box; it is hidden.');
  end;
end;

procedure CurPageChanged(CurPageID: Integer);
begin
  { The wizard's Help link follows the page on screen (A4): the choose page (and the Ready and Preparing pages, which
    belong to it), the installing pages, and the last page. }
  if (CurPageID = wpSelectComponents) or (CurPageID = wpReady) or (CurPageID = wpPreparing) then
  begin
    HelpPage := 'setup';
    HelpAnchor := 'choose';
  end
  else if (CurPageID = wpInstalling) or ((ProgressPage <> nil) and (CurPageID = ProgressPage.ID)) then
  begin
    HelpPage := 'setup';
    HelpAnchor := 'install';
  end
  else if CurPageID = wpFinished then
  begin
    HelpPage := 'setup';
    HelpAnchor := 'finish';
  end
  else
  begin
    HelpPage := 'index';
    HelpAnchor := '';
  end;
  { With no Ready page, the choose page is the last one before installing: its button says Install (Inno Setup does
    not change it by itself). Every other page gets its own caption back, also after Back from an error. }
  { The Ready page shows only when no page comes before it (Inno Setup then ignores DisableReadyPage): its text says
    Install too. }
  if (CurPageID = wpSelectComponents) or (CurPageID = wpReady) then
    WizardForm.NextButton.Caption := SetupMessage(msgButtonInstall)
  else if CurPageID = wpFinished then
  begin
    WizardForm.NextButton.Caption := SetupMessage(msgButtonFinish);
    ShowFinishedPage();
  end
  else if (CurPageID <> wpPreparing) and (CurPageID <> wpInstalling) and
          ((ProgressPage = nil) or (CurPageID <> ProgressPage.ID)) then
    WizardForm.NextButton.Caption := SetupMessage(msgButtonNext);
end;

{ ---------- uninstall ---------- }

{ The uninstall entry's own command: Windows Installed apps runs it. It carries /SILENT /FADESTERUI, so Inno Setup's
  own "are you sure" and "removed" boxes stay away and the person sees one question (the list of what to remove,
  which has Cancel) and one closing note. QuietUninstallString is left as Inno Setup writes it: tools that uninstall
  quietly get the conservative defaults with no question. Set after every install (Inno Setup rewrites the entry). }
procedure UninstallOpensChecklist();
var
  Key, Command: String;
begin
  Key := UninstallRoot + '{' + '{#SuiteAppId}' + '}_is1';
  if RegQueryStringValue(HKLM64, Key, 'UninstallString', Command) and (Pos('/FADESTERUI', Uppercase(Command)) = 0) then
  begin
    RegWriteStringValue(HKLM64, Key, 'UninstallString', TrimText(Command) + ' /SILENT /FADESTERUI');
    Log('The Fadester Suite entry now opens its own list when uninstalled: ' + TrimText(Command) + ' /SILENT /FADESTERUI');
  end;
end;

{ Nobody is at the screen: /VERYSILENT, /SUPPRESSMSGBOXES (with or without /SILENT), or /SILENT without
  /FADESTERUI. Installed apps runs the entry's own command, /SILENT /FADESTERUI: that is a person at the screen (the
  reviews of design v2: the settings approval must work there). An unattended uninstall never deletes settings and
  never removes browser data. }
function UninstallUnattended(): Boolean;
begin
  Result := SwitchGiven('/VERYSILENT') or SwitchGiven('/SUPPRESSMSGBOXES') or (UninstallSilent() and not SwitchGiven('/FADESTERUI'));
end;

{ The uninstaller talks to a person: started from Installed apps (/SILENT /FADESTERUI), or by hand with no switches
  (then Inno Setup's own two boxes show as well). }
function UninstallInteractive(): Boolean;
begin
  Result := not UninstallUnattended();
end;

{ The uninstaller named in a command line, without its arguments ('' when it is not an existing unins*.exe inside
  the part's own folder, when that folder is known). }
function UsableUninstaller(Command: String; const AppPath: String): String;
var
  Candidate, Name, Folder: String;
  P: Integer;
begin
  Result := '';
  Command := TrimText(Command);
  if Command = '' then Exit;
  if Command[1] = '"' then
  begin
    Delete(Command, 1, 1);
    P := Pos('"', Command);
    if P > 0 then Candidate := Copy(Command, 1, P - 1) else Candidate := Command;
  end
  else
  begin
    P := Pos(' /', Command);
    if P > 0 then Candidate := Copy(Command, 1, P - 1) else Candidate := Command;
  end;
  { The part's own folder must be known (Inno Setup writes it for every install), and both paths are made absolute
    first, so "..\" in the command cannot lead out of it. }
  if TrimText(AppPath) = '' then Exit;
  Candidate := ExpandFileName(Candidate);
  Name := Lowercase(ExtractFileName(Candidate));
  Folder := AddBackslash(RemoveBackslash(ExpandFileName(AppPath)));
  if not FileExists(Candidate) or (Pos('unins', Name) <> 1) or (ExtractFileExt(Name) <> '.exe') then Exit;
  if Pos(Uppercase(Folder), Uppercase(AddBackslash(ExtractFileDir(Candidate)))) <> 1 then Exit;
  Result := Candidate;
end;

{ True while a part's uninstall entry is there (HKLM only). }
function UninstallKeyPresent(const AppId: String): Boolean;
var
  Key: String;
begin
  Key := UninstallRoot + '{' + AppId + '}_is1';
  Result := RegKeyExists(HKLM64, Key) or RegKeyExists(HKLM32, Key);
end;

{ A part's uninstall entry, only under HKLM (only an administrator can write there), by its own AppId (the allowlist:
  Midi Fadester, Playlister, Fadester Companion). Exe is its uninstaller: from QuietUninstallString when that names a
  usable one, else from UninstallString; only an existing unins*.exe inside the part's own folder is accepted, and
  the arguments in the registry are never used. Exe stays '' when neither is usable (an orphaned entry). }
function UninstallEntry(const AppId: String; var Version, Exe, AppPath: String): Boolean;
var
  Key, Quiet, Plain: String;
  Roots: array of Integer;
  I: Integer;
begin
  Result := False;
  Version := '';
  Exe := '';
  AppPath := '';
  Key := UninstallRoot + '{' + AppId + '}_is1';
  SetArrayLength(Roots, 2);
  Roots[0] := HKLM64;
  Roots[1] := HKLM32;
  for I := 0 to 1 do
    if not Result and RegKeyExists(Roots[I], Key) then
    begin
      Result := True;
      RegQueryStringValue(Roots[I], Key, 'DisplayVersion', Version);
      RegQueryStringValue(Roots[I], Key, 'Inno Setup: App Path', AppPath);
      Quiet := '';
      Plain := '';
      RegQueryStringValue(Roots[I], Key, 'QuietUninstallString', Quiet);
      RegQueryStringValue(Roots[I], Key, 'UninstallString', Plain);
      Exe := UsableUninstaller(Quiet, AppPath);
      if Exe = '' then Exe := UsableUninstaller(Plain, AppPath);
      if Exe = '' then
        Log('UNINSTALL-PLAN: no usable uninstaller for ' + AppId + ' (QuietUninstallString ' + Quiet + ', UninstallString ' + Plain + ').');
    end;
end;

{ The recorded person's folder is accepted only when it is that person's profile folder in the system's list. }
function RecordedFolder(const Folder, Tail: String): String;
var
  Profile: String;
begin
  Result := '';
  if Folder = '' then Exit;
  if URecordSid <> '' then
  begin
    Profile := ProfileFolder(URecordSid);
    if (Profile <> '') and (CompareText(Folder, Profile + Tail) = 0) then Result := Folder;
  end
  else if CompareText(Folder, ExpandConstant('{sd}')) <> 0 then
  begin
    { No SID was known at install time: only a folder that ends as a profile folder does and exists. }
    if (CompareText(Copy(Folder, Length(Folder) - Length(Tail) + 1, Length(Tail)), Tail) = 0) and DirExists(Folder) then Result := Folder;
  end;
end;

function RecordedPersonAtDesktop(): Boolean; forward;

function TestStandsInForDesktop(): Boolean; forward;

{ Whether a Fadester Companion program (the app, its engine, the T-bar helper, or the names used up to 0.1.3) runs
  from Dir, compared by its full folder, so a ZIP copy elsewhere or the Store copy never counts. Only a sure yes is
  True: this only decides what the list says (the Companion's own uninstaller does the closing and its own checks). }
function CompanionStateFrom(const Dir: String): Integer;
var
  Locator, Service, Found, Item: Variant;
  I: Integer;
  Path: String;
begin
  Result := 0;
  if Dir = '' then Exit;
  try
    Locator := CreateOleObject('WbemScripting.SWbemLocator');
    Service := Locator.ConnectServer('.', 'root\CIMV2');
    Found := Service.ExecQuery('SELECT ProcessId, ExecutablePath FROM Win32_Process WHERE Name = ''Fadester Companion.exe'''
      + ' OR Name = ''FadesterCompanionBridge.exe'' OR Name = ''FadesterNativeSlider.exe'''
      + ' OR Name = ''Fadester for TourBox.exe'' OR Name = ''FadesterTourBoxBridge.exe''');
    for I := 0 to Found.Count - 1 do
    begin
      Item := Found.ItemIndex(I);
      if VarIsNull(Item.ExecutablePath) then Path := '' else Path := Item.ExecutablePath;
      { A Companion program whose folder Windows does not say may be this one: not known. }
      if Path = '' then Result := -1
      else if CompareText(RemoveBackslashUnlessRoot(ExtractFileDir(Path)), RemoveBackslashUnlessRoot(Dir)) = 0 then
      begin
        Result := 1;
        Exit;
      end;
    end;
  except
    Log('Could not check whether Fadester Companion is running: ' + GetExceptionMessage);
    Result := -1;
  end;
end;

function CompanionOpenFrom(const Dir: String): Boolean;
begin
  Result := CompanionStateFrom(Dir) = 1;
end;

{ Remove was chosen with the Companion's row ticked: it is looked at again now (Codex review 7 of PR #92). Running, or
  not known, and the list did not already say so: the same words in a box (OK goes on, Cancel removes nothing). A quiet
  uninstall asks nothing. True to go on. }
function CompanionCloseConfirmed(): Boolean;
var
  State: Integer;
begin
  Result := True;
  if not (UInstalled[PCo] and USelected[PCo]) then Exit;
  State := CompanionStateFrom(UAppPath[PCo]);
  Log('COMPANION-OPEN: at Remove, Fadester Companion running: ' + IntToStr(State) + ' (1 yes, 0 no, -1 not known).');
  if (State = 0) or UCompanionOpen then Exit;
  if UninstallInteractive() and (MsgBox(FmtMessage(CustomMessage('CoUninstOpen'), [CustomMessage('UninstRemove')]), mbConfirmation, MB_OKCANCEL) <> IDOK) then
  begin
    if State = 1 then Log('UNINSTALL-CANCELLED: nothing was removed (the Companion is open).')
    else Log('UNINSTALL-CANCELLED: nothing was removed (the Companion may be open).');
    Result := False;
  end;
end;

procedure LoadUninstallPlan();
var
  P: Integer;
  Version, Exe, AppPath, Owner, Recorded, Folder, Token: String;
  CompanionGoes, OfferStore, OfferFolder: Boolean;
begin
  SetArrayLength(UInstalled, ProductCount);
  SetArrayLength(USelected, ProductCount);
  SetArrayLength(UOwner, ProductCount);
  SetArrayLength(UVersion, ProductCount);
  SetArrayLength(UExe, ProductCount);
  SetArrayLength(UAppPath, ProductCount);
  for P := 0 to ProductCount - 1 do
  begin
    Owner := '';
    if not RegQueryStringValue(HKLM64, OwnerKey, ProductName(P), Owner) then Owner := '';
    if Owner = '' then Owner := 'unknown';
    UInstalled[P] := UninstallEntry(ProductAppId(P), Version, Exe, AppPath);
    { Recorded as this setup's, but not the installation it recorded (removed and installed again on its own, or no stamp
      to tell): not known who installed it, so never ticked (Codex final review, finding 4). }
    if UInstalled[P] and (Exe <> '') and (Owner = 'new') and not StampMatches(P) then
    begin
      Log('UNINSTALL-PLAN: ' + ProductName(P) + ' is recorded as this setup''s, but it is not the installation setup recorded (installed again on its own); not chosen.');
      Owner := 'unknown';
    end;
    UOwner[P] := Owner;
    UVersion[P] := Version;
    UExe[P] := Exe;
    UAppPath[P] := AppPath;
    { Conservative: only what this setup installed where there was none. An entry whose uninstaller is missing is
      never run: it is left alone and said so, so it can never keep the suite from being removed. }
    USelected[P] := UInstalled[P] and (Owner = 'new') and (Exe <> '');
#ifdef BREAK_OWNER_GUARD
    USelected[P] := UInstalled[P] and (Exe <> '');
#endif
    if UInstalled[P] and (Exe = '') then
      Log('UNINSTALL-PLAN: ' + ProductName(P) + ' has an entry but its uninstaller is missing; left alone.');
    Log('UNINSTALL-PLAN: ' + ProductName(P) + ' installed ' + YesNo(UInstalled[P]) + ', owner ' + Owner + ', remove ' + YesNo(USelected[P]));
  end;
  { A running Companion that goes is closed first by its own uninstaller (CloseRunningOrStop); said in the list. }
  UCompanionOpen := UInstalled[PCo] and (UExe[PCo] <> '') and CompanionOpenFrom(UAppPath[PCo]);
  if UCompanionOpen then
    Log('COMPANION-OPEN: Fadester Companion is running from ' + UAppPath[PCo] + '; if it goes, its own uninstaller closes it first.');
  URecordSid := '';
  URecordAppData := '';
  URecordLocalAppData := '';
  RegQueryStringValue(HKLM64, OwnerKey, 'InstallerSid', URecordSid);
  if RegQueryStringValue(HKLM64, OwnerKey, 'InstallerAppData', Folder) then URecordAppData := RecordedFolder(Folder, '\AppData\Roaming');
  if RegQueryStringValue(HKLM64, OwnerKey, 'InstallerLocalAppData', Folder) then URecordLocalAppData := RecordedFolder(Folder, '\AppData\Local');
  { The OpenDeck copy: only the exact folder this setup recorded, in the recorded person's OpenDeck plugins folder,
    and only while it still holds this setup's marker with the recorded token (a copy OpenDeck or the person put
    there in its place has none). }
  UOpenDeck := '';
  Recorded := '';
  Token := '';
  RegQueryStringValue(HKLM64, OwnerKey, 'OpenDeckToken', Token);
  if RegQueryStringValue(HKLM64, OwnerKey, 'OpenDeckCopy', Recorded) then
  begin
    if (URecordAppData <> '') and (CompareText(Recorded, URecordAppData + '\opendeck\plugins\' + OwnPluginFolder) = 0) and
       FileExists(Recorded + '\manifest.json') and (Token <> '') and (OpenDeckMarkerToken(Recorded) = Token) then
    begin
      UOpenDeck := Recorded;
      UOpenDeckToken := Token;
    end
    else
      Log('UNINSTALL-PLAN: the recorded OpenDeck copy is not removed (moved, gone, replaced or not where the record says): ' + Recorded);
  end;
  UOpenDeckSelected := UOpenDeck <> '';
  Log('UNINSTALL-PLAN: OpenDeck copy ' + YesNo(UOpenDeckSelected) + ' ' + UOpenDeck);
  { Chrome's entry for VJster: setup does not write one any more (OD-A, owner decision 2026-11-30), so this is only an
    entry an earlier Suite Setup wrote (the record says so, and it still says what that setup wrote). Without one,
    there is no Chrome box and nothing is removed: the closing note says VJster stays in Chrome and how to remove it
    there (with Help). Removing an old entry makes Chrome remove VJster at its next start, also a copy added from the
    store after the entry was written (Chrome ties that copy to the entry), in every account and Chrome profile on
    this PC. Only the window's
    "Also remove VJster from Chrome" removes it (D1): a quiet uninstall never removes browser data, and
    /REMOVEVJSTERCHROME is ignored (owner rule; Codex review C8). Never removed because no VJster was found: Chrome's
    profiles can be elsewhere (--user-data-dir, the UserDataDir policy), where setup does not look. }
  UChromeOwned := RecordSays('ChromeEntry', 'yes') and ChromeEntryIsOurs();
#ifdef BREAK_CHROMEOWNER_GUARD
  UChromeOwned := RegKeyExists(HKLM32, ChromeExtKey);
#endif
  UChromeSelected := False;
  UChromeUserSet := False;
#ifdef BREAK_CHROME_SILENT_GUARD
  { CI's mutation run: the switch honoured again. }
  UChromeSelected := UChromeOwned and UninstallUnattended() and SwitchGiven('/REMOVEVJSTERCHROME');
#else
#ifdef LEFT_SILENT_TEST
  { CI only (the test-only build, on CI): the tests' clean-up and the entry tests still remove the entry quietly. }
  if GetEnv('CI') = 'true' then UChromeSelected := UChromeOwned and UninstallUnattended() and SwitchGiven('/REMOVEVJSTERCHROME');
#endif
#endif
  if SwitchGiven('/REMOVEVJSTERCHROME') and not UChromeSelected then
    Log('UNINSTALL-PLAN: /REMOVEVJSTERCHROME ignored: a quiet uninstall never removes browser data');
  UChromeRemoved := False;
  { Whether VJster is (or may be) in someone's Chrome only decides what the last message says; it never removes the
    entry on its own. }
  UChromeInChrome := VjsterInAnyChrome(URecordLocalAppData) or PolicyMovesChromeData(URecordSid);
  UChromeMade := '';
  RegQueryStringValue(HKLM64, OwnerKey, 'ChromeMadeKeys', UChromeMade);
#ifdef BREAK_CHROMEKEEP_GUARD
  { CI's mutation run: the old silent removal when no VJster was found. }
  if UChromeOwned and not UChromeInChrome then UChromeSelected := True;
#endif
  if UChromeOwned and not UChromeSelected and UninstallUnattended() then
    Log('UNINSTALL-PLAN: a quiet uninstall keeps Chrome''s entry for VJster (it never removes browser data; VJster can be in a Chrome profile setup does not look in).');
  Log('UNINSTALL-PLAN: Chrome entry for VJster this setup''s ' + YesNo(UChromeOwned) + ', remove ' + YesNo(UChromeSelected) + ', VJster in Chrome ' + YesNo(UChromeInChrome));
  { Fadester Companion's settings: offered only with the window on screen, only for the recorded person, only when
    the Companion goes (or is gone) and no Store edition of it uses them. }
  USettingsFolder := '';
  if URecordLocalAppData <> '' then USettingsFolder := URecordLocalAppData + '\FadesterTourBox';
  CompanionGoes := USelected[PCo] or not UInstalled[PCo];
  { Whether the box can be offered for this folder at all (a person at the screen aside): the recorded person's
    settings, loaded, no Store edition established absent... (Codex reviews 3 and 5). }
  OfferStore := (URecordSid <> '') and RegKeyExists(HKEY_USERS, URecordSid) and (StoreState(HKEY_USERS, URecordSid + '\') = StoreAbsent);
  OfferFolder := (USettingsFolder <> '') and DirExists(USettingsFolder) and (not UInstalled[PCo] or (UExe[PCo] <> ''));
  { The very decision the window uses: a person at the screen, the folder, the Store edition established absent, the
    recorded person at this desktop. CI's test-only build stands in for the person and the desktop
    (TestStandsInForDesktop), so this same line is what it checks (Codex review 5). }
  USettingsOffered := (not UninstallUnattended() or TestStandsInForDesktop()) and OfferFolder and OfferStore and
                      (RecordedPersonAtDesktop() or TestStandsInForDesktop());
#ifdef BREAK_SETTINGS_OFFER_GUARD
  { CI's mutation run (suite-settings-store): the offer no longer follows the Store guard. }
  USettingsOffered := (not UninstallUnattended() or TestStandsInForDesktop()) and OfferFolder and
                      (RecordedPersonAtDesktop() or TestStandsInForDesktop());
#endif
  Log('UNINSTALL-PLAN: settings box offered ' + YesNo(USettingsOffered) + ' for ' + USettingsFolder + ' (the Store edition established absent: ' + YesNo(OfferStore) + ').');
  { Ticked while offered and the Companion goes (owner decision 3; the list's Companion row turns it on and off);
    Remove then asks once more (ShowUninstallChoices). }
  USettingsSelected := USettingsOffered and CompanionGoes;
  USettingsConfirmed := False;
  USettingsAskedFor := '';
#ifdef LEFT_SILENT_TEST
  { CI only (the test-only build, suite-settings-store): a quiet uninstall acts as if deleting the recorded person's
    settings had been chosen and approved; SettingsDeleteAllowed still checks everything but the person at the screen
    (the Store edition's state above all). }
  if SwitchGiven('/COTESTDELETECHECK') and UninstallUnattended() and USettingsOffered then
  begin
    USettingsSelected := True;
    USettingsConfirmed := True;
    USettingsAskedFor := USettingsFolder;
    Log('TEST: deleting the settings counts as chosen and approved (/COTESTDELETECHECK).');
  end;
#endif
  USettingsDeleted := False;
  USettingsKeptWhy := '';
#ifdef BREAK_SETTINGS_SILENT_GUARD
  { CI's mutation run: offered, chosen and approved in a quiet uninstall too (the check at deletion still stands). }
  USettingsOffered := (USettingsFolder <> '') and DirExists(USettingsFolder);
  USettingsSelected := USettingsOffered;
  USettingsConfirmed := USettingsOffered;
  if USettingsOffered then USettingsAskedFor := USettingsFolder;
#endif
#ifdef BREAK_SETTINGS_RECHECK_GUARD
  { CI's mutation run: chosen and approved whatever the run (the check at deletion is switched off too). }
  USettingsSelected := (USettingsFolder <> '') and DirExists(USettingsFolder);
  USettingsConfirmed := USettingsSelected;
  if USettingsSelected then USettingsAskedFor := USettingsFolder;
#endif
  Log('UNINSTALL-PLAN: Companion settings offered ' + YesNo(USettingsOffered) + ', chosen ' + YesNo(USettingsSelected) + '.');
end;

{ ---------- uninstall: Help, Chrome's default, the list and the extra approval ---------- }

{ The account a process runs as, as a SID ('' when it cannot be told). }
function ProcessOwnerSid(Pid: DWORD): String;
var
  Locator, Service, Found, Proc, Answer: Variant;
begin
  Result := '';
  try
    Locator := CreateOleObject('WbemScripting.SWbemLocator');
    Service := Locator.ConnectServer('.', 'root\CIMV2');
    Found := Service.ExecQuery('SELECT * FROM Win32_Process WHERE ProcessId = ' + IntToStr(Pid));
    if Found.Count > 0 then
    begin
      Proc := Found.ItemIndex(0);
      Answer := Proc.ExecMethod_('GetOwnerSid');
      if not VarIsNull(Answer.Sid) then Result := Answer.Sid;
    end;
  except
    Log('Could not ask which account the uninstaller runs as: ' + GetExceptionMessage);
    Result := '';
  end;
end;

{ The address in a box you can select it from (the browser was not opened, or could not be opened unelevated). }
procedure ShowAddress(const Url: String);
var
  Form: TSetupForm;
  Words: TNewStaticText;
  Address: TNewEdit;
  OkButton: TNewButton;
  Margin, FormWidth, Needed: Integer;
begin
  Margin := ScaleX(12);
  FormWidth := ScaleX(480);
  if (GetSystemMetrics(16) > ScaleX(300)) and (FormWidth > GetSystemMetrics(16) - ScaleX(24)) then
    FormWidth := GetSystemMetrics(16) - ScaleX(24);
  Form := CreateCustomForm(FormWidth, ScaleY(140), True, True);
  try
    Form.Width := Form.Width - (Form.ClientWidth - FormWidth);
    if IsUninstaller() then Form.Caption := CustomMessage('UninstTitle') else Form.Caption := SetupMessage(msgSetupAppTitle);
    Words := TNewStaticText.Create(Form);
    Words.Parent := Form;
    Words.Left := Margin;
    Words.Top := ScaleY(12);
    Words.AutoSize := False;
    Words.WordWrap := True;
    Words.Width := Form.ClientWidth - 2 * Margin;
    Words.Caption := FmtMessage(CustomMessage('VjsterOpenFailed'), ['']);
    Words.AdjustHeight;
    Address := TNewEdit.Create(Form);
    Address.Parent := Form;
    Address.Left := Margin;
    Address.Top := Words.Top + Words.Height + ScaleY(8);
    Address.Width := Form.ClientWidth - 2 * Margin;
    Address.ReadOnly := True;
    Address.Text := Url;
    OkButton := TNewButton.Create(Form);
    OkButton.Parent := Form;
    OkButton.Caption := SetupMessage(msgButtonOK);
    OkButton.ModalResult := mrOk;
    OkButton.Default := True;
    OkButton.Cancel := True;
    OkButton.Width := Form.CalculateButtonWidth([OkButton.Caption]);
    OkButton.Height := ScaleY(23);
    Needed := Address.Top + Address.Height + ScaleY(16) + OkButton.Height + ScaleY(12);
    Form.Height := Form.Height - (Form.ClientHeight - Needed);
    OkButton.Left := Form.ClientWidth - Margin - OkButton.Width;
    OkButton.Top := Form.ClientHeight - ScaleY(12) - OkButton.Height;
    Form.FlipAndCenterIfNeeded(False, nil, False);
    Form.ActiveControl := Address;
    Address.SelectAll;
    Form.ShowModal();
  finally
    Form.Free;
  end;
end;

{ Help in the uninstall windows (the list: setup.html#uninstall; the approval: #uninstall-settings). }
procedure UninstHelpClick(Sender: TObject; const Link: string; LinkType: TSysLinkType);
var
  Url: String;
begin
  Url := HelpUrl('setup', Link);
  { The uninstaller runs as administrator and has no unelevated process of the person to open a page as (Inno Setup:
    none while uninstalling), so it starts nothing (reviews 5 and 6 of PR #92): the address, to open by hand. }
  Log('HELP: the address is shown: ' + Url);
  ShowAddress(Url);
end;

{ A Help link at the bottom left of an uninstall window, opposite its buttons. }
function UninstHelpLink(Form: TSetupForm; const Anchor: String): TNewLinkLabel;
begin
  Result := TNewLinkLabel.Create(Form);
  Result.Parent := Form;
  Result.AutoSize := True;
  Result.Caption := '<a id="' + Anchor + '">' + CustomMessage('HelpLink') + '</a>';
  Result.UseVisualStyle := HighContrastActive;
  Result.OnLinkClick := @UninstHelpClick;
  Result.Left := ScaleX(12);
end;

{ The recorded person is the one at this desktop now, for sure: setup found them as the desktop's owner when it
  recorded them, and the desktop's owner now is the same account. Deleting their settings needs this. }
function RecordedPersonAtDesktop(): Boolean;
var
  Session: DWORD;
begin
  Result := False;
  { "no": the person was guessed when recorded. Missing (a record from Suite Setup 1.5.x): the match below is the
    proof. }
  if (URecordSid = '') or RecordSays('InstallerByDesktop', 'no') then Exit;
  Session := 0;
  if not ProcessIdToSessionId(GetCurrentProcessId(), Session) then Exit;
  Result := CompareText(DesktopOwnerSid(Session), URecordSid) = 0;
end;

{ Local and Microsoft accounts with a profile on this PC (the system's own list). }
function AccountCount(): Integer;
var
  Names: TArrayOfString;
  I: Integer;
begin
  Result := 0;
  if RegGetSubkeyNames(HKLM64, 'SOFTWARE\Microsoft\Windows NT\CurrentVersion\ProfileList', Names) then
    for I := 0 to GetArrayLength(Names) - 1 do
      if ((Pos('S-1-5-21-', Names[I]) = 1) or (Pos('S-1-12-1-', Names[I]) = 1)) and (ProfileFolder(Names[I]) <> '') then
        Result := Result + 1;
end;

{ "Also remove VJster from Chrome" starts ticked only when setup is sure nothing on this PC can still use VJster
  (D1, with the reviews of design v2): Chrome's entry is for the whole PC (every account, every Chrome profile), so
  this is the only account with a profile here and it is the recorded person, whose settings are loaded; the
  Companion goes (or is not there) and no Store edition is installed; no Fadester for OBS (either ID) and no older
  VJster plugin stays in their Stream Deck or OpenDeck. Otherwise unticked, with the reason; it can still be ticked. }
function ChromeRemovalSafe(CompanionGoes, OpenDeckGoes: Boolean; var Why: String): Boolean;
var
  Names, Plugins, Od: String;
begin
  Result := False;
  Why := '';
  if (URecordSid = '') or not RegKeyExists(HKEY_USERS, URecordSid) or (URecordAppData = '') or (AccountCount() <> 1) or
     (CompareText(ProfileFolder(URecordSid) + '\AppData\Roaming', URecordAppData) <> 0) then
  begin
    Why := CustomMessage('UninstVjsterOthers');
    Exit;
  end;
  Names := '';
  if not CompanionGoes then Names := Names + ', Fadester Companion';
  { Unknown counts as there: the box then starts unticked (it can still be ticked). }
  if StoreState(HKEY_USERS, URecordSid + '\') <> StoreAbsent then Names := Names + ', Fadester Companion (Microsoft Store)';
  Plugins := URecordAppData + '\Elgato\StreamDeck\Plugins\';
  if DirExists(Plugins + OwnPluginFolder) or DirExists(Plugins + OldPluginFolder) then Names := Names + ', Fadester for OBS (Stream Deck)';
  if DirExists(Plugins + VjsterPluginFolder) then Names := Names + ', VJster (Stream Deck)';
  Od := URecordAppData + '\opendeck\plugins\';
  if (DirExists(Od + OwnPluginFolder) and not (OpenDeckGoes and (CompareText(UOpenDeck, Od + OwnPluginFolder) = 0))) or
     DirExists(Od + OldPluginFolder) then Names := Names + ', Fadester for OBS (OpenDeck)';
  if DirExists(Od + VjsterPluginFolder) then Names := Names + ', VJster (OpenDeck)';
  if Names <> '' then
  begin
    Why := FmtMessage(CustomMessage('UninstVjsterKeepWhy'), [Copy(Names, 3, Length(Names))]);
    Exit;
  end;
  Result := True;
end;

{ What the list says now: whether the Companion goes, whether the OpenDeck copy goes. }
procedure ListChoices(var CompanionGoes, OpenDeckGoes: Boolean);
var
  I: Integer;
begin
  CompanionGoes := not UInstalled[PCo];
  OpenDeckGoes := False;
  if UList = nil then Exit;
  for I := 0 to UList.Items.Count - 1 do
    if (URowKind[I] = PCo) and UList.Checked[I] then CompanionGoes := True
    else if (URowKind[I] = -1) and UList.Checked[I] then OpenDeckGoes := True;
end;

procedure UninstallListClick(Sender: TObject);
var
  CompanionGoes, OpenDeckGoes: Boolean;
begin
  if UList = nil then Exit;
  ListChoices(CompanionGoes, OpenDeckGoes);
  if UCompanionOpenLabel <> nil then UCompanionOpenLabel.Visible := CompanionGoes and UInstalled[PCo];
  if USettingsBox <> nil then
  begin
    { Ticked whenever the Companion goes, unless the person unticked it (kept across Companion-row clicks); never
      while the Companion stays. }
    if CompanionGoes and not USettingsBox.Enabled then USettingsBox.Checked := not USettingsUserOff;
    USettingsBox.Enabled := CompanionGoes;
    if not CompanionGoes then USettingsBox.Checked := False;
  end;
  if UChromeBox <> nil then
  begin
    UChromeSafe := ChromeRemovalSafe(CompanionGoes, OpenDeckGoes, UChromeWhy);
    if UChromeWhyLabel <> nil then UChromeWhyLabel.Caption := UChromeWhy;
    { The person's own tick stands; else it follows the rule. Setting Checked runs OnClick: the flag says it was not
      the person. }
    if not UChromeUserSet then
    begin
      UChromeSetting := True;
      UChromeBox.Checked := UChromeSafe;
      UChromeSetting := False;
    end;
  end;
end;

procedure USettingsBoxClick(Sender: TObject);
begin
  if (USettingsBox <> nil) and USettingsBox.Enabled then USettingsUserOff := not USettingsBox.Checked;
end;

procedure UChromeBoxClick(Sender: TObject);
begin
  if not UChromeSetting then UChromeUserSet := True;
end;

{ The list: the one question, with every choice as it was left when the person comes back from the approval (Go back).
  mrOk, or mrCancel when the person cancels (nothing is removed then). Its height follows its content (long texts in
  some languages), and the settings line wraps under its tick box. }
function ShowUninstallList(): Boolean;
var
  Form: TSetupForm;
  Intro, PathLabel, ChromeLabel: TNewStaticText;
  OkButton, CancelButton: TNewButton;
  Help: TNewLinkLabel;
  P, Rows, I, W, Y, Margin, Needed, Fits, Shrink, FormWidth, ButtonTop, WhyHeight: Integer;
  Caption, Longest: String;
  CompanionGoes, OpenDeckGoes: Boolean;
begin
  Result := True;
  Rows := 0;
  for P := 0 to ProductCount - 1 do if UInstalled[P] then Rows := Rows + 1;
  if UOpenDeck <> '' then Rows := Rows + 1;
  Margin := ScaleX(12);
  { Wide enough for the longest row in every language (the orphan row in German, French, Italian and Brazilian
    Portuguese), but never wider than the screen's work area. CreateCustomForm scales what it is given once more for
    the dialog font and WizardSizePercent (a preview at 175 % display scaling came out about twice as wide as asked,
    2264 pixels, and wider still with KeepSizeX False), so the width is set again right after: the form gets exactly
    this client width. Its height is set from the content below the same way. }
  FormWidth := ScaleX(560);
  if (GetSystemMetrics(16) > ScaleX(300)) and (FormWidth > GetSystemMetrics(16) - ScaleX(24)) then
    FormWidth := GetSystemMetrics(16) - ScaleX(24);
  Form := CreateCustomForm(FormWidth, ScaleY(300), True, True);
  PathLabel := nil;
  ChromeLabel := nil;
  try
    Form.Width := Form.Width - (Form.ClientWidth - FormWidth);
    Form.Caption := CustomMessage('UninstTitle');
    Intro := TNewStaticText.Create(Form);
    Intro.Parent := Form;
    Intro.Left := Margin;
    Intro.Top := ScaleY(12);
    Intro.AutoSize := False;
    Intro.WordWrap := True;
    Intro.Width := Form.ClientWidth - 2 * Margin;
    Intro.Caption := CustomMessage('UninstIntro');
    Intro.AdjustHeight;
    Y := Intro.Top + Intro.Height + ScaleY(8);
    UList := TNewCheckListBox.Create(Form);
    UList.Parent := Form;
    UList.Left := Margin;
    UList.Top := Y;
    UList.Width := Form.ClientWidth - 2 * Margin;
    UList.Height := ScaleY(22) * (Rows + 1) + ScaleY(4);
    SetArrayLength(URowKind, 0);
    for P := 0 to ProductCount - 1 do
      if UInstalled[P] then
      begin
        if UExe[P] = '' then Caption := FmtMessage(CustomMessage('UninstRowOrphan'), [ProductName(P), UVersion[P]])
        else if UOwner[P] = 'new' then Caption := FmtMessage(CustomMessage('UninstRowSuite'), [ProductName(P), UVersion[P]])
        else if UOwner[P] = 'present' then Caption := FmtMessage(CustomMessage('UninstRowPresent'), [ProductName(P), UVersion[P]])
        else Caption := FmtMessage(CustomMessage('UninstRowUnknown'), [ProductName(P), UVersion[P]]);
        I := UList.AddCheckBox(Caption, '', 0, USelected[P], UExe[P] <> '', False, False, nil);
        SetArrayLength(URowKind, I + 1);
        URowKind[I] := P;
      end;
    if UOpenDeck <> '' then
    begin
      I := UList.AddCheckBox(CustomMessage('UninstRowOpenDeck'), '', 0, UOpenDeckSelected, True, False, False, nil);
      SetArrayLength(URowKind, I + 1);
      URowKind[I] := -1;
    end;
    if Rows = 0 then UList.Visible := False else Y := UList.Top + UList.Height + ScaleY(8);
    { Fadester Companion is open: the Companion's own words, shown while its row is ticked (UninstallListClick). Its
      room is kept either way, so a click in the list never moves anything. }
    UCompanionOpenLabel := nil;
    if UCompanionOpen then
    begin
      UCompanionOpenLabel := TNewStaticText.Create(Form);
      UCompanionOpenLabel.Parent := Form;
      UCompanionOpenLabel.Left := Margin;
      UCompanionOpenLabel.Top := Y;
      UCompanionOpenLabel.AutoSize := False;
      UCompanionOpenLabel.WordWrap := True;
      UCompanionOpenLabel.Width := Form.ClientWidth - 2 * Margin;
      UCompanionOpenLabel.Caption := FmtMessage(CustomMessage('CoUninstOpen'), [CustomMessage('UninstRemove')]);
      UCompanionOpenLabel.AdjustHeight;
      Y := UCompanionOpenLabel.Top + UCompanionOpenLabel.Height + ScaleY(8);
    end;
    UList.OnClickCheck := @UninstallListClick;
    UList.OnClick := @UninstallListClick;
    { "Also remove VJster from Chrome", only when an older Suite Setup wrote Chrome's entry (also when no VJster was found: it may
      be in a Chrome profile setup does not look in). What it does wraps under it, then why it starts unticked, in a
      line whose room is kept for the longest reason, so a click in the list never moves anything. }
    UChromeBox := nil;
    UChromeWhyLabel := nil;
    if UChromeOwned then
    begin
      UChromeBox := TNewCheckBox.Create(Form);
      UChromeBox.Parent := Form;
      UChromeBox.Left := Margin;
      UChromeBox.Top := Y;
      UChromeBox.Width := Form.ClientWidth - 2 * Margin;
      UChromeBox.Height := ScaleY(17);
      UChromeBox.Caption := CustomMessage('UninstVjster');
      UChromeBox.OnClick := @UChromeBoxClick;
      ChromeLabel := TNewStaticText.Create(Form);
      ChromeLabel.Parent := Form;
      ChromeLabel.Left := Margin + ScaleX(18);
      ChromeLabel.Top := Y + ScaleY(20);
      ChromeLabel.AutoSize := False;
      ChromeLabel.WordWrap := True;
      ChromeLabel.Width := Form.ClientWidth - 2 * Margin - ScaleX(18);
      ChromeLabel.Caption := CustomMessage('UninstVjsterWhat');
      ChromeLabel.AdjustHeight;
      UChromeWhyLabel := TNewStaticText.Create(Form);
      UChromeWhyLabel.Parent := Form;
      UChromeWhyLabel.Left := ChromeLabel.Left;
      UChromeWhyLabel.Top := ChromeLabel.Top + ChromeLabel.Height + ScaleY(4);
      UChromeWhyLabel.AutoSize := False;
      UChromeWhyLabel.WordWrap := True;
      UChromeWhyLabel.Width := ChromeLabel.Width;
      Longest := FmtMessage(CustomMessage('UninstVjsterKeepWhy'), ['Fadester Companion, Fadester Companion (Microsoft Store), Fadester for OBS (Stream Deck), VJster (Stream Deck), Fadester for OBS (OpenDeck), VJster (OpenDeck)']);
      UChromeWhyLabel.Caption := Longest;
      UChromeWhyLabel.AdjustHeight;
      WhyHeight := UChromeWhyLabel.Height;
      UChromeWhyLabel.Caption := CustomMessage('UninstVjsterOthers');
      UChromeWhyLabel.AdjustHeight;
      if UChromeWhyLabel.Height > WhyHeight then WhyHeight := UChromeWhyLabel.Height;
      UChromeWhyLabel.Height := WhyHeight;
      ListChoices(CompanionGoes, OpenDeckGoes);
      UChromeSafe := ChromeRemovalSafe(CompanionGoes, OpenDeckGoes, UChromeWhy);
      UChromeWhyLabel.Caption := UChromeWhy;
      UChromeSetting := True;
      if UChromeUserSet then UChromeBox.Checked := UChromeSelected else UChromeBox.Checked := UChromeSafe;
      UChromeSetting := False;
      Log('UNINSTALL-PLAN: Also remove VJster from Chrome starts ' + YesNo(UChromeBox.Checked) + ' (' + UChromeWhy + ').');
      Y := UChromeWhyLabel.Top + UChromeWhyLabel.Height + ScaleY(8);
    end;
    USettingsBox := nil;
    if USettingsOffered then
    begin
      USettingsBox := TNewCheckBox.Create(Form);
      USettingsBox.Parent := Form;
      USettingsBox.Left := Margin;
      USettingsBox.Top := Y;
      USettingsBox.Width := Form.ClientWidth - 2 * Margin;
      USettingsBox.Height := ScaleY(17);
      USettingsBox.Caption := CustomMessage('UninstSettings');
      { Ticked (the owner's decision); Remove then asks once more before anything is deleted. }
      USettingsBox.Checked := USettingsSelected;
      USettingsBox.OnClick := @USettingsBoxClick;
      { The rest of the sentence, with the folder, wraps under the tick box. }
      PathLabel := TNewStaticText.Create(Form);
      PathLabel.Parent := Form;
      PathLabel.Left := Margin + ScaleX(18);
      PathLabel.Top := Y + ScaleY(20);
      PathLabel.AutoSize := False;
      PathLabel.WordWrap := True;
      PathLabel.Width := Form.ClientWidth - 2 * Margin - ScaleX(18);
      PathLabel.Caption := FmtMessage(CustomMessage('UninstSettingsWhere'), [USettingsFolder]);
      PathLabel.AdjustHeight;
      Y := PathLabel.Top + PathLabel.Height + ScaleY(8);
    end;
    UninstallListClick(nil);
    OkButton := TNewButton.Create(Form);
    OkButton.Parent := Form;
    OkButton.Caption := CustomMessage('UninstRemove');
    OkButton.ModalResult := mrOk;
    OkButton.Default := True;
    CancelButton := TNewButton.Create(Form);
    CancelButton.Parent := Form;
    CancelButton.Caption := SetupMessage(msgButtonCancel);
    CancelButton.ModalResult := mrCancel;
    CancelButton.Cancel := True;
    W := Form.CalculateButtonWidth([OkButton.Caption, CancelButton.Caption]);
    OkButton.Width := W;
    CancelButton.Width := W;
    OkButton.Height := ScaleY(23);
    CancelButton.Height := ScaleY(23);
    { The form as tall as its content: the buttons go under the last line. Never taller than the screen's work area
      (250 % display scaling, long texts): then the list gets shorter and scrolls inside, and what is under it moves up. }
    Needed := Y + ScaleY(8) + CancelButton.Height + ScaleY(12);
    Fits := GetSystemMetrics(17) - ScaleY(24);
    if (Fits > ScaleY(200)) and (Needed > Fits) and UList.Visible then
    begin
      Shrink := Needed - Fits;
      if UList.Height - Shrink < ScaleY(48) then Shrink := UList.Height - ScaleY(48);
      if Shrink > 0 then
      begin
        UList.Height := UList.Height - Shrink;
        if UCompanionOpenLabel <> nil then UCompanionOpenLabel.Top := UCompanionOpenLabel.Top - Shrink;
        if UChromeBox <> nil then
        begin
          UChromeBox.Top := UChromeBox.Top - Shrink;
          ChromeLabel.Top := ChromeLabel.Top - Shrink;
          UChromeWhyLabel.Top := UChromeWhyLabel.Top - Shrink;
        end;
        if USettingsBox <> nil then
        begin
          USettingsBox.Top := USettingsBox.Top - Shrink;
          PathLabel.Top := PathLabel.Top - Shrink;
        end;
        Needed := Needed - Shrink;
        Log('UNINSTALL: the list was made shorter by ' + IntToStr(Shrink) + ' pixels to fit the screen.');
      end;
    end;
    Form.Height := Form.Height - (Form.ClientHeight - Needed);
    CancelButton.Left := Form.ClientWidth - Margin - W;
    OkButton.Left := CancelButton.Left - ScaleX(6) - W;
    { Under the content; but if Windows made the window smaller than asked (a small screen, long text with the list
      already at its smallest), inside what it really shows, so the buttons can always be clicked. }
    ButtonTop := Needed - ScaleY(12) - CancelButton.Height;
    if Form.ClientHeight - ScaleY(12) - CancelButton.Height < ButtonTop then
      ButtonTop := Form.ClientHeight - ScaleY(12) - CancelButton.Height;
    CancelButton.Top := ButtonTop;
    OkButton.Top := ButtonTop;
    { Help at the bottom left, opposite the buttons. }
    Help := UninstHelpLink(Form, 'uninstall');
    Help.Top := ButtonTop + (CancelButton.Height - Help.Height) div 2;
    { Centred on the screen at its final size. }
    Form.FlipAndCenterIfNeeded(False, nil, False);
    if Rows > 0 then Form.ActiveControl := UList else Form.ActiveControl := OkButton;
    if Form.ShowModal() <> mrOk then
    begin
      Result := False;
      Log('UNINSTALL-CANCELLED: nothing was removed.');
      Exit;
    end;
    for I := 0 to UList.Items.Count - 1 do
      if URowKind[I] >= 0 then USelected[URowKind[I]] := UList.Checked[I] and (UExe[URowKind[I]] <> '')
      else UOpenDeckSelected := UList.Checked[I];
    if USettingsBox <> nil then USettingsSelected := USettingsBox.Enabled and USettingsBox.Checked;
    if UChromeBox <> nil then UChromeSelected := UChromeBox.Checked;
    Log('UNINSTALL-PLAN: chosen: Chrome entry for VJster remove ' + YesNo(UChromeSelected));
    for P := 0 to ProductCount - 1 do
      if UInstalled[P] then Log('UNINSTALL-PLAN: chosen: ' + ProductName(P) + ' remove ' + YesNo(USelected[P]));
    Log('UNINSTALL-PLAN: chosen: OpenDeck copy ' + YesNo(UOpenDeckSelected) + ', Companion settings ' + YesNo(USettingsSelected));
  finally
    UList := nil;
    USettingsBox := nil;
    UChromeBox := nil;
    UChromeWhyLabel := nil;
    UCompanionOpenLabel := nil;
    Form.Free;
  end;
end;

{ The extra approval for deleting Fadester Companion's settings (D2), shown when Remove is clicked with the box
  ticked, before anything is removed: the folder in a box you can select from, "They cannot be brought back", Help at
  the bottom left, and the owner's three buttons, each as wide as its own caption: Delete settings and remove (never
  the default), Go back (Enter), Cancel (Esc; the title bar's close button also cancels, so it never confirms). }
function AskSettingsDelete(): Integer;
var
  Form: TSetupForm;
  Words: TNewStaticText;
  Folder: TNewEdit;
  DeleteButton, BackButton, CancelButton: TNewButton;
  Help: TNewLinkLabel;
  Margin, FormWidth, W1, W2, W3, Needed, ButtonTop, Least: Integer;
begin
  Margin := ScaleX(12);
  DeleteButton := nil;
  FormWidth := ScaleX(480);
  Form := CreateCustomForm(FormWidth, ScaleY(180), True, True);
  try
    Form.Caption := CustomMessage('UninstSettingsAskTitle');
    DeleteButton := TNewButton.Create(Form);
    DeleteButton.Parent := Form;
    DeleteButton.Caption := CustomMessage('UninstSettingsAskDelete');
    DeleteButton.ModalResult := mrYes;
    BackButton := TNewButton.Create(Form);
    BackButton.Parent := Form;
    BackButton.Caption := CustomMessage('UninstSettingsAskBack');
    BackButton.ModalResult := mrRetry;
    BackButton.Default := True;
    CancelButton := TNewButton.Create(Form);
    CancelButton.Parent := Form;
    CancelButton.Caption := SetupMessage(msgButtonCancel);
    CancelButton.ModalResult := mrCancel;
    CancelButton.Cancel := True;
    W1 := Form.CalculateButtonWidth([DeleteButton.Caption]);
    W2 := Form.CalculateButtonWidth([BackButton.Caption]);
    W3 := Form.CalculateButtonWidth([CancelButton.Caption]);
    Help := UninstHelpLink(Form, 'uninstall-settings');
    { Wide enough for Help and the three buttons, up to the screen's work area. }
    Least := Margin + Help.Width + ScaleX(24) + W1 + W2 + W3 + 2 * ScaleX(6) + Margin;
    if Least > FormWidth then FormWidth := Least;
    if (GetSystemMetrics(16) > ScaleX(300)) and (FormWidth > GetSystemMetrics(16) - ScaleX(24)) then
      FormWidth := GetSystemMetrics(16) - ScaleX(24);
    Form.Width := Form.Width - (Form.ClientWidth - FormWidth);
    Words := TNewStaticText.Create(Form);
    Words.Parent := Form;
    Words.Left := Margin;
    Words.Top := ScaleY(12);
    Words.AutoSize := False;
    Words.WordWrap := True;
    Words.Width := Form.ClientWidth - 2 * Margin;
    Words.Caption := CustomMessage('UninstSettingsAskText');
    Words.AdjustHeight;
    Folder := TNewEdit.Create(Form);
    Folder.Parent := Form;
    Folder.Left := Margin;
    Folder.Top := Words.Top + Words.Height + ScaleY(8);
    Folder.Width := Form.ClientWidth - 2 * Margin;
    Folder.ReadOnly := True;
    Folder.Text := USettingsFolder;
    DeleteButton.Width := W1;
    BackButton.Width := W2;
    CancelButton.Width := W3;
    DeleteButton.Height := ScaleY(23);
    BackButton.Height := ScaleY(23);
    CancelButton.Height := ScaleY(23);
    Needed := Folder.Top + Folder.Height + ScaleY(16) + ScaleY(23) + ScaleY(12);
    Form.Height := Form.Height - (Form.ClientHeight - Needed);
    ButtonTop := Form.ClientHeight - ScaleY(12) - ScaleY(23);
    CancelButton.Left := Form.ClientWidth - Margin - W3;
    BackButton.Left := CancelButton.Left - ScaleX(6) - W2;
    DeleteButton.Left := BackButton.Left - ScaleX(6) - W1;
    CancelButton.Top := ButtonTop;
    BackButton.Top := ButtonTop;
    DeleteButton.Top := ButtonTop;
    Help.Top := ButtonTop + (ScaleY(23) - Help.Height) div 2;
    Form.FlipAndCenterIfNeeded(False, nil, False);
    Form.ActiveControl := BackButton;
    Result := Form.ShowModal();
  finally
    Form.Free;
  end;
end;

{ The list, then the approval when settings are to be deleted, in a loop: Go back shows the list again with every
  choice kept; the approval is given again in each pass, for the folder it showed. False when the person cancels:
  nothing is removed then. }
function ShowUninstallChoices(): Boolean;
var
  Answer: Integer;
begin
  Result := False;
  while True do
  begin
    USettingsConfirmed := False;
    USettingsAskedFor := '';
    if not ShowUninstallList() then Exit;
    if not USettingsSelected then
    begin
      Result := True;
      Exit;
    end;
    Log('UNINSTALL-SETTINGS-ASK: shown');
    Answer := AskSettingsDelete();
    if Answer = mrYes then
    begin
      Log('UNINSTALL-SETTINGS-ASK: delete');
      USettingsConfirmed := True;
      USettingsAskedFor := USettingsFolder;
      Result := True;
      Exit;
    end
    else if Answer = mrRetry then
      Log('UNINSTALL-SETTINGS-ASK: back')
    else
    begin
      Log('UNINSTALL-SETTINGS-ASK: cancel');
      Log('UNINSTALL-CANCELLED: nothing was removed.');
      Exit;
    end;
  end;
end;

{ A message for the person at the screen. A quiet uninstall (a tool) gets none: nobody would see the box and the tool
  would wait; the log and the exit code say it. }
procedure TellPerson(const Text: String);
begin
  if UninstallInteractive() then MsgBox(Text, mbError, MB_OK)
  else Log('UNINSTALL: (no box in a quiet uninstall) ' + Text);
end;

{ Never closes OBS or OpenDeck: refuses instead, before anything is removed. }
function UninstallPreflight(): Boolean;
var
  ObsHolds, OpenDeckHolds: Boolean;
begin
  Result := True;
#ifndef BREAK_OBS_GUARD
  ObsHolds := (USelected[PMf] or USelected[PPl]) and ObsRunning();
#else
  ObsHolds := False;
#endif
#ifndef BREAK_OPENDECK_GUARD
  { Fails safe: "cannot tell" counts as running (ProcessState -1). }
  OpenDeckHolds := UOpenDeckSelected and (ProcessState('opendeck.exe') <> 0);
#else
  OpenDeckHolds := False;
#endif
  if ObsHolds then
  begin
    Log('UNINSTALL-OBS-RUNNING: OBS is running, or setup cannot tell; nothing was removed.');
    TellPerson(CustomMessage('UninstObsOpen'));
    Result := False;
  end
  else if OpenDeckHolds then
  begin
    Log('UNINSTALL-OPENDECK-RUNNING: nothing was removed.');
    TellPerson(CustomMessage('UninstOpenDeckOpen'));
    Result := False;
  end;
end;

function InitializeUninstall(): Boolean;
begin
  Result := True;
  ULeftFolders := '';
  { Proves that /SILENT /FADESTERUI from the entry reached this copy of the uninstaller (the one that does the work). }
  Log('UNINSTALL: interactive ' + YesNo(UninstallInteractive()) + ', fadesterui ' + YesNo(SwitchGiven('/FADESTERUI')) +
    ', command line ' + GetCmdTail);
  LoadUninstallPlan();
  if UninstallInteractive() then
  begin
    if not ShowUninstallChoices() then
    begin
      Result := False;
      Exit;
    end;
    if not CompanionCloseConfirmed() then
    begin
      Result := False;
      Exit;
    end;
  end;
  Result := UninstallPreflight();
end;

{ Adds a line to the closing note's list of folders left in place. }
procedure NoteLeftFolder(const Folder: String);
begin
  if ULeftFolders <> '' then ULeftFolders := ULeftFolders + #13#10;
  ULeftFolders := ULeftFolders + FmtMessage(CustomMessage('UninstLeftFolder'), [Folder]);
end;

{ Removes the empty folders under Folder, deepest first, and never a file: RemoveDir only removes a folder that is
  already empty. Links (junctions, symbolic links) are not followed. Depth is limited; a folder with anything in it
  stays as it is. }
procedure RemoveEmptyFolders(const Folder: String; Depth: Integer);
var
  Found: TFindRec;
  Subs: TArrayOfString;
  I: Integer;
begin
  if Depth > 6 then Exit;
  SetArrayLength(Subs, 0);
  if FindFirst(Folder + '\*', Found) then
  begin
    try
      repeat
        if ((Found.Attributes and FILE_ATTRIBUTE_DIRECTORY) <> 0) and ((Found.Attributes and ReparsePoint) = 0) and
           (Found.Name <> '.') and (Found.Name <> '..') then
        begin
          I := GetArrayLength(Subs);
          SetArrayLength(Subs, I + 1);
          Subs[I] := Folder + '\' + Found.Name;
        end;
      until not FindNext(Found);
    finally
      FindClose(Found);
    end;
  end;
  for I := 0 to GetArrayLength(Subs) - 1 do
  begin
    RemoveEmptyFolders(Subs[I], Depth + 1);
    RemoveDir(Subs[I]);
  end;
end;

{ Removes only empty folders a part leaves behind, in that part's own folder (never with what is in them), waiting a
  little while the part's uninstaller deletes itself. Never the shared OBS plugins folder: Root is always a product's
  own folder. }
procedure PruneEmpty(const Root: String);
var
  Attempt: Integer;
begin
  if (Root = '') or not DirExists(Root) then Exit;
  for Attempt := 1 to 12 do
  begin
    RemoveEmptyFolders(Root, 1);
    RemoveDir(Root);
    if not DirExists(Root) then Break;
    Sleep(500);
  end;
  if DirExists(Root) then
  begin
    Log('UNINSTALL: left in place because it is not empty: ' + Root);
    NoteLeftFolder(Root);
  end
  else
    Log('UNINSTALL: removed the empty folder ' + Root);
end;

{ The lines of a part's own uninstall log that say why it stopped (the Companion's says CLOSE-COMPANION when it could
  not close the running app). }
function ChildLogReason(const LogFile: String): String;
var
  Lines: TArrayOfString;
  I: Integer;
begin
  Result := '';
  if not LoadStringsFromFile(LogFile, Lines) then Exit;
  for I := 0 to GetArrayLength(Lines) - 1 do
    if (Pos('CLOSE-COMPANION', Lines[I]) > 0) or (Pos('could not close', Lowercase(Lines[I])) > 0) then
      Result := Result + TrimText(Lines[I]) + ' | ';
end;

{ Runs a part's own uninstaller silently and checks it: exit code 0 (3010 and 1641: done, restart needed) and its
  uninstall entry gone. Code is the exit code, -1 when it could not run, -2 when its entry stayed. Its own log goes
  to the temporary folder; Reason gets the lines that say why it stopped. }
function RunChildUninstall(P: Integer; var Code: Integer; var Reason: String): Boolean;
var
  LogFile: String;
  Wait: Integer;
begin
  Reason := '';
  LogFile := AddBackslash(GetTempDir()) + 'fadester-suite-uninstall-' + ProductOutcome(P) + '.log';
  DeleteFile(LogFile);
  Log('Removing ' + ProductName(P) + ' with ' + UExe[P] + ' (its log: ' + LogFile + ')');
  if UExe[P] = '' then Code := -1
  else if not Exec(UExe[P], '/VERYSILENT /SUPPRESSMSGBOXES /NORESTART /LOG="' + LogFile + '"', '', SW_HIDE, ewWaitUntilTerminated, Code) then
    Code := -1;
  if (Code = 3010) or (Code = 1641) then
  begin
    Log(ProductName(P) + ' asks for a restart (exit code ' + IntToStr(Code) + ').');
    UNeedRestart := True;
    Code := 0;
  end;
  if Code = 0 then
  begin
    Wait := 0;
    while UninstallKeyPresent(ProductAppId(P)) and (Wait < 30) do
    begin
      Sleep(500);
      Wait := Wait + 1;
    end;
    if UninstallKeyPresent(ProductAppId(P)) then Code := -2;
  end;
  if Code <> 0 then Reason := ChildLogReason(LogFile);
  Result := Code = 0;
end;

{ Removes one chosen part, or stops the whole uninstall (the suite's entry and the record stay) when it fails. }
procedure RemovePart(P: Integer);
var
  Code: Integer;
  Reason, Shown: String;
begin
  if not (USelected[P] and UInstalled[P]) then Exit;
  if RunChildUninstall(P, Code, Reason) then
  begin
    Log('UNINSTALLED: ' + ProductName(P));
    RegDeleteValue(HKLM64, OwnerKey, ProductName(P));
    RegDeleteValue(HKLM64, OwnerKey, StampName(P));
    URemoved := URemoved + ProductName(P) + ' ';
    case P of
      PMf: PruneEmpty(ExpandConstant('{commonappdata}\obs-studio\plugins\midi-fadester'));
      PPl: PruneEmpty(ExpandConstant('{commonappdata}\obs-studio\plugins\obs-playlister'));
    else
      if CompareText(ExtractFileName(RemoveBackslash(UAppPath[P])), 'Fadester Companion') = 0 then PruneEmpty(RemoveBackslash(UAppPath[P]));
    end;
    Exit;
  end;
  { The suite's entry and the record stay, so a second try picks up where this one stopped. }
  Log('UNINSTALL-FAILED: ' + ProductName(P) + ' exit code ' + IntToStr(Code) + '; Fadester Suite stays installed.');
  if Reason <> '' then Log('UNINSTALL-FAILED: its own log says: ' + Reason);
  if P = PCo then
    Shown := FmtMessage(CustomMessage('UninstFailedCompanion'), [IntToStr(Code)])
  else
    Shown := FmtMessage(CustomMessage('UninstFailed'), [ProductName(P), IntToStr(Code)]);
  if UNeedRestart then Shown := Shown + #13#10#13#10 + CustomMessage('UninstRestartNote');
  TellPerson(Shown);
  Abort;
end;

{ True when Fadester for OBS is in the recorded person's Stream Deck (then the closing note says how to remove it). }
function StreamDeckHoldsPlugin(): Boolean;
begin
  if URecordAppData = '' then Result := True
  else Result := DirExists(URecordAppData + '\Elgato\StreamDeck\Plugins\' + OwnPluginFolder);
end;

{ A step of the uninstall, named in its window before it runs ("Removing Midi Fadester... (2 of 4)") and in the log. }
procedure UStep(const Text: String);
begin
  UStepNo := UStepNo + 1;
  Log('PROGRESS: step ' + IntToStr(UStepNo) + '/' + IntToStr(UStepTotal) + ' ' + Text);
  if UninstallProgressForm <> nil then
  begin
    UninstallProgressForm.StatusLabel.Caption := Text;
    UninstallProgressForm.StatusLabel.Refresh;
  end;
end;

procedure UStepPart(P: Integer);
begin
  if USelected[P] and UInstalled[P] then
    UStep(FmtMessage(CustomMessage('UninstStepPart'), [ProductName(P), IntToStr(UStepNo + 1), IntToStr(UStepTotal)]));
end;

{ Fadester Companion's settings are deleted only when all of this still holds right before (D2): chosen and approved
  for this very folder, with a person at the screen; the folder is the recorded person's, their settings loaded and no
  Store edition of the Companion there; no link on the way from their profile folder; no Companion program running;
  the Companion removed in this run or not installed. Why says what failed. }
{ The Store edition is not established absent for the recorded person right now, at the deletion: looked up again,
  never taken from the offer (it can have changed since the approval; Codex review 6). The test-only build can point
  this one look at another package list (store-state.iss, StoreLateLook). }
function StoreNotAbsentNow(): Boolean;
begin
#ifdef LEFT_SILENT_TEST
  StoreLateLook := True;
#endif
  Result := StoreState(HKEY_USERS, URecordSid + '\') <> StoreAbsent;
#ifdef LEFT_SILENT_TEST
  StoreLateLook := False;
#endif
#ifdef BREAK_SETTINGS_STORE_RECHECK_GUARD
  { CI's mutation run (suite-settings-store): the last look at the Store edition left out. }
  Result := False;
#endif
end;

{ CI only (the test-only build, suite-settings-store): the quiet run stands in for the recorded person at the desktop.
  Always False in a release build. }
function TestStandsInForDesktop(): Boolean;
begin
  Result := False;
#ifdef LEFT_SILENT_TEST
  Result := SwitchGiven('/COTESTDELETECHECK');
#endif
end;

function SettingsDeleteAllowed(var Why: String): Boolean;
var
  Profile: String;
  Person: Boolean;
begin
  Result := False;
  Why := '';
  Profile := ExtractFileDir(ExtractFileDir(URecordLocalAppData));
  Person := not UninstallUnattended();
#ifdef LEFT_SILENT_TEST
  { CI only (suite-settings-store): the quiet run stands in for the person at the screen. }
  if SwitchGiven('/COTESTDELETECHECK') then Person := True;
#endif
  if not (USettingsSelected and USettingsConfirmed) then Why := 'not chosen and approved'
  else if not Person then Why := 'a quiet uninstall'
  else if (USettingsFolder = '') or (CompareText(USettingsFolder, USettingsAskedFor) <> 0) or
          (CompareText(USettingsFolder, URecordLocalAppData + '\FadesterTourBox') <> 0) then Why := 'not the folder that was approved'
  else if (URecordSid = '') or not RegKeyExists(HKEY_USERS, URecordSid) or StoreNotAbsentNow() then
    Why := 'the person''s settings are not loaded, or a Store edition uses the settings, or setup cannot tell'
  else if not (RecordedPersonAtDesktop() or TestStandsInForDesktop()) then Why := 'the recorded person is not the one at this desktop for sure'
  else if (URecordLocalAppData = '') or not PathChainSafe(USettingsFolder, Profile, False) then Why := 'a link or an unreadable folder is on the way'
  else if (ProcessState('Fadester Companion.exe') <> 0) or (ProcessState('FadesterCompanionBridge.exe') <> 0) or
          (ProcessState('FadesterNativeSlider.exe') <> 0) or (ProcessState('FadesterTourBoxBridge.exe') <> 0) or
          (ProcessState('Fadester for TourBox.exe') <> 0) then Why := 'a Companion program is running, or setup cannot tell'
  else if UInstalled[PCo] and (Pos('Fadester Companion ', URemoved) = 0) then Why := 'Fadester Companion was not removed'
  else Result := True;
#ifdef BREAK_SETTINGS_RECHECK_GUARD
  { CI's mutation run: the check at deletion switched off. }
  Result := True;
#endif
end;

{ The recorded OpenDeck copy is removed only when its folder and every folder above it, up to the recorded person's
  profile folder, is no link (Codex review of design v2, 5): a replaced or redirected path is left alone. }
function OpenDeckRemoveSafe(): Boolean;
var
  Profile: String;
begin
  { From the copy up to the folder above the recorded AppData (the profile folder, or where AppData is redirected). }
  Profile := ExtractFileDir(ExtractFileDir(URecordAppData));
  Result := (URecordAppData <> '') and (CompareText(UOpenDeck, URecordAppData + '\opendeck\plugins\' + OwnPluginFolder) = 0) and
            PathChainSafe(UOpenDeck, Profile, False) and FileExists(UOpenDeck + '\manifest.json') and
            (UOpenDeckToken <> '') and (OpenDeckMarkerToken(UOpenDeck) = UOpenDeckToken);
end;

{ The closing note with a Help link (the note says what happens to VJster in Chrome): the text, Help at the bottom
  left (setup.html#<Anchor> in setup's language), and OK at the right, as in the other uninstall windows. A text too
  tall for the screen goes in a box that scrolls. Without a Help link, Windows' own message box shows the note. }
procedure ShowUninstallDone(const Text, Anchor: String);
var
  Form: TSetupForm;
  Words: TNewStaticText;
  Box: TNewMemo;
  OkButton: TNewButton;
  Help: TNewLinkLabel;
  Margin, FormWidth, W, Needed, ButtonTop, TextBottom, Most: Integer;
begin
  Margin := ScaleX(12);
  FormWidth := ScaleX(480);
  if (GetSystemMetrics(16) > ScaleX(300)) and (FormWidth > GetSystemMetrics(16) - ScaleX(24)) then
    FormWidth := GetSystemMetrics(16) - ScaleX(24);
  Form := CreateCustomForm(FormWidth, ScaleY(180), True, True);
  try
    Form.Width := Form.Width - (Form.ClientWidth - FormWidth);
    Form.Caption := CustomMessage('UninstTitle');
    Words := TNewStaticText.Create(Form);
    Words.Parent := Form;
    Words.Left := Margin;
    Words.Top := ScaleY(12);
    Words.AutoSize := False;
    Words.WordWrap := True;
    Words.Width := Form.ClientWidth - 2 * Margin;
    Words.Caption := Text;
    Words.AdjustHeight;
    TextBottom := Words.Top + Words.Height;
    { Never taller than the screen's work area (SM_CYFULLSCREEN): then the text scrolls in a box. }
    Most := GetSystemMetrics(17) - ScaleY(120);
    if (Most > ScaleY(120)) and (TextBottom + ScaleY(51) > Most) then
    begin
      Words.Visible := False;
      Box := TNewMemo.Create(Form);
      Box.Parent := Form;
      Box.ReadOnly := True;
      Box.WordWrap := True;
      Box.WantReturns := False;
      Box.ScrollBars := ssVertical;
      Box.SetBounds(Margin, ScaleY(12), Form.ClientWidth - 2 * Margin, Most - ScaleY(12) - ScaleY(51));
      Box.Text := Text;
      TextBottom := Box.Top + Box.Height;
    end;
    OkButton := TNewButton.Create(Form);
    OkButton.Parent := Form;
    OkButton.Caption := SetupMessage(msgButtonOK);
    OkButton.ModalResult := mrOk;
    OkButton.Default := True;
    OkButton.Cancel := True;
    W := Form.CalculateButtonWidth([OkButton.Caption]);
    OkButton.Width := W;
    OkButton.Height := ScaleY(23);
    Help := UninstHelpLink(Form, Anchor);
    Needed := TextBottom + ScaleY(16) + ScaleY(23) + ScaleY(12);
    Form.Height := Form.Height - (Form.ClientHeight - Needed);
    ButtonTop := Form.ClientHeight - ScaleY(12) - ScaleY(23);
    OkButton.Left := Form.ClientWidth - Margin - W;
    OkButton.Top := ButtonTop;
    Help.Top := ButtonTop + (ScaleY(23) - Help.Height) div 2;
    Form.FlipAndCenterIfNeeded(False, nil, False);
    Form.ActiveControl := OkButton;
    Form.ShowModal();
  finally
    Form.Free;
  end;
end;

procedure CurUninstallStepChanged(CurUninstallStep: TUninstallStep);
var
  P: Integer;
  Kept, Orphans, Final, ChromeNote: String;
begin
  if CurUninstallStep = usUninstall then
  begin
    URemoved := '';
    { Real progress (owner decision 5): each step named with "k of N" before it runs, the bar moving (marquee) for the
      whole script phase and handed back to Inno Setup's own file phase afterwards, whatever happens (Abort too). }
    UStepTotal := 0;
    UStepNo := 0;
    for P := 0 to ProductCount - 1 do
      if USelected[P] and UInstalled[P] then UStepTotal := UStepTotal + 1;
    if UOpenDeckSelected and (UOpenDeck <> '') then UStepTotal := UStepTotal + 1;
    if UChromeSelected and UChromeOwned then UStepTotal := UStepTotal + 1;
    if USettingsSelected and USettingsConfirmed then UStepTotal := UStepTotal + 1;
    if UninstallProgressForm <> nil then
    begin
      UninstallProgressForm.ProgressBar.Style := npbstMarquee;
      Log('PROGRESS: the uninstall bar is set to the marquee style for ' + IntToStr(UStepTotal) + ' step(s).');
    end;
    try
    { The Companion first: if it cannot be closed, nothing else is removed yet. }
    UStepPart(PCo);
    RemovePart(PCo);
    UStepPart(PMf);
    RemovePart(PMf);
    UStepPart(PPl);
    RemovePart(PPl);
    if UOpenDeckSelected and (UOpenDeck <> '') then
      UStep(FmtMessage(CustomMessage('UninstStepOpenDeck'), [IntToStr(UStepNo + 1), IntToStr(UStepTotal)]));
    if UOpenDeckSelected and (UOpenDeck <> '') and not OpenDeckRemoveSafe() then
    begin
      Log('UNINSTALL: the OpenDeck copy is kept: a link or an unreadable folder is on the way, or it is no longer this setup''s: ' + UOpenDeck);
      NoteLeftFolder(UOpenDeck);
    end
    else if UOpenDeckSelected and (UOpenDeck <> '') then
    begin
      if DelTree(UOpenDeck, True, True, True) then
      begin
        Log('UNINSTALLED: Fadester for OBS in OpenDeck, ' + UOpenDeck);
        RegDeleteValue(HKLM64, OwnerKey, 'OpenDeckCopy');
        RegDeleteValue(HKLM64, OwnerKey, 'OpenDeckToken');
      end
      else
      begin
        Log('UNINSTALL: could not remove ' + UOpenDeck);
        NoteLeftFolder(UOpenDeck);
      end;
    end;
    if UChromeSelected and UChromeOwned then
    begin
      UStep(FmtMessage(CustomMessage('UninstStepVjster'), [IntToStr(UStepNo + 1), IntToStr(UStepTotal)]));
      if RegDeleteKeyIncludingSubkeys(HKLM32, ChromeExtKey) then
      begin
        UChromeRemoved := True;
        Log('UNINSTALLED: Chrome''s entry for VJster (Chrome removes VJster the next time it starts).');
        { Its parent only when nothing else is in it (Chrome itself does not create it). }
        { Its parents only when setup created them (the record says so) and nothing else is in them. }
        if Pos('extensions,', UChromeMade) > 0 then RegDeleteKeyIfEmpty(HKLM32, ChromeExtParent);
        if Pos('chrome,', UChromeMade) > 0 then RegDeleteKeyIfEmpty(HKLM32, ChromeExtGrandParent);
        if Pos('google,', UChromeMade) > 0 then RegDeleteKeyIfEmpty(HKLM32, ChromeExtTop);
      end
      else
        Log('UNINSTALL: could not remove Chrome''s entry for VJster.');
    end
    else if UChromeOwned then
      Log('UNINSTALL: Chrome''s entry for VJster stays (not asked to remove it), so VJster stays in Chrome.');
    if USettingsSelected and USettingsConfirmed then
      UStep(FmtMessage(CustomMessage('UninstStepSettings'), [IntToStr(UStepNo + 1), IntToStr(UStepTotal)]));
    if USettingsSelected and (USettingsFolder <> '') and DirExists(USettingsFolder) then
    begin
      if not SettingsDeleteAllowed(USettingsKeptWhy) then
        Log('UNINSTALL-SETTINGS: kept (' + USettingsKeptWhy + ')')
      else if DelTree(USettingsFolder, True, True, True) then
      begin
        USettingsDeleted := True;
        Log('UNINSTALL-SETTINGS: deleted');
        Log('UNINSTALLED: Fadester Companion settings, ' + USettingsFolder);
      end
      else
      begin
        { DelTree can remove some files before it stops (Codex review 4): never said to be kept then. }
        USettingsPartial := True;
        Log('UNINSTALL-SETTINGS: could not all be deleted; some may have been removed (' + USettingsFolder + ')');
      end;
    end
    else
      Log('UNINSTALL-SETTINGS: kept (not chosen)');
    finally
      if UninstallProgressForm <> nil then
      begin
        UninstallProgressForm.ProgressBar.Style := npbstNormal;
        UninstallProgressForm.ProgressBar.Position := 0;
      end;
    end;
  end
  else if CurUninstallStep = usPostUninstall then
  begin
    RegDeleteKeyIncludingSubkeys(HKLM64, OwnerKey);
    { Chrome's entry kept (VJster is in Chrome and removing it was not asked for): its line in the record stays, so a
      later Suite Setup and its uninstaller still know the entry is this setup's. }
    if UChromeOwned and not UChromeRemoved and ChromeEntryIsOurs() then
    begin
      RegWriteStringValue(HKLM64, OwnerKey, 'ChromeEntry', 'yes');
      RegWriteStringValue(HKLM64, OwnerKey, 'ChromeMadeKeys', UChromeMade);
      Log('UNINSTALL: Chrome''s entry for VJster stays, and so does its line in the ownership record.');
    end;
    RegDeleteKeyIfEmpty(HKLM64, OwnerParentKey);
    Kept := '';
    Orphans := '';
    for P := 0 to ProductCount - 1 do
      if UInstalled[P] and (UExe[P] = '') and (UOwner[P] = 'new') then
        Orphans := Orphans + #13#10#13#10 + FmtMessage(CustomMessage('UninstOrphanNote'), [ProductName(P)])
      else if UInstalled[P] and not USelected[P] then
      begin
        if Kept <> '' then Kept := Kept + ', ';
        Kept := Kept + ProductName(P);
      end;
    Final := '';
    if StreamDeckHoldsPlugin() then Final := CustomMessage('UninstDoneNote');
    if Kept <> '' then Final := Final + #13#10#13#10 + FmtMessage(CustomMessage('UninstKept'), [Kept]);
    { Said plainly: what happens to VJster in Chrome, with Help (ShowUninstallDone). An old entry removed when
      asked: said always, since VJster can be in a Chrome profile setup does not look in (--user-data-dir). An old
      entry kept: said only when VJster was found (or may be, the UserDataDir policy). No old entry (OD-A: setup never
      wrote one): nothing of Chrome's was touched, and one plain line says VJster stays in Chrome and how to remove it
      there, when Chrome is installed or VJster was found. }
    ChromeNote := '';
    if UChromeRemoved then ChromeNote := CustomMessage('UninstVjsterGone')
    else if UChromeOwned and not UChromeRemoved and UChromeInChrome then ChromeNote := CustomMessage('UninstVjsterKept')
    else if not UChromeOwned and (UChromeInChrome or ChromePresent()) then
    begin
      ChromeNote := CustomMessage('UninstVjsterStays');
      Log('UNINSTALL: no Chrome entry from an earlier Suite Setup; nothing of Chrome''s is touched, and the closing note says VJster stays in Chrome and how to remove it there, with Help.');
    end;
    if ChromeNote <> '' then Final := Final + #13#10#13#10 + ChromeNote;
    Final := Final + Orphans;
    { Said once: why, when deleting was chosen and approved but the check right before it refused. }
    if USettingsPartial then
      Final := Final + #13#10#13#10 + FmtMessage(CustomMessage('CoUninstSettingsPartial'), [USettingsFolder])
    else if (USettingsFolder <> '') and DirExists(USettingsFolder) then
    begin
      if USettingsSelected and USettingsConfirmed and (USettingsKeptWhy <> '') then
        Final := Final + #13#10#13#10 + FmtMessage(CustomMessage('UninstSettingsKeptWhy'), [USettingsFolder])
      else
        Final := Final + #13#10#13#10 + FmtMessage(CustomMessage('UninstSettingsKept'), [USettingsFolder]);
    end;
    if ULeftFolders <> '' then Final := Final + #13#10#13#10 + ULeftFolders;
    if UNeedRestart then Final := Final + #13#10#13#10 + CustomMessage('UninstRestartNote');
    { Started from Installed apps (/SILENT /FADESTERUI) Inno Setup says nothing at the end: this note says it was
      removed. Started by hand, Inno Setup's own box says that. }
    if UninstallSilent() then Final := FmtMessage(SetupMessage(msgUninstalledAll), ['Fadester Suite']) + #13#10#13#10 + Final;
    Final := TrimText(Final);
    Log('UNINSTALL-SUMMARY: removed ' + TrimText(URemoved) + '; kept ' + Kept + '.');
    { With a line about Chrome, the note comes with Help: setup.html#uninstall when an old entry was removed (that topic
      explains its box and closing Chrome), else #uninstall-vjster (removing VJster in Chrome). Else Windows' own box. }
    if UninstallInteractive() and (Final <> '') and (ChromeNote <> '') and UChromeRemoved then ShowUninstallDone(Final, 'uninstall')
    else if UninstallInteractive() and (Final <> '') and (ChromeNote <> '') then ShowUninstallDone(Final, 'uninstall-vjster')
    else if UninstallInteractive() and (Final <> '') then MsgBox(Final, mbInformation, MB_OK);
  end;
end;

function UninstallNeedRestart(): Boolean;
begin
  Result := UNeedRestart;
end;
