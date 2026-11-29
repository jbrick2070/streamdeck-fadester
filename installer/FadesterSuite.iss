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
; lists every note setup has about this PC. The OpenDeck tick box under the list shows only when the OpenDeck program
; is found. While Stream Deck is still removing an older copy of Fadester for OBS (its plugin folder with ".uninstall"
; at the end, current or pre-0.10 ID, the signed-in person's), the choose page says how to restart Stream Deck, with a
; Try again button that looks again, and Install waits while Fadester for OBS is ticked; setup never deletes Stream
; Deck's folders. Seen only after installing (or in a silent run): the last page says to restart Stream Deck and run
; setup again.
; The last page: one short line per part that was installed or handed off (unticked parts are not listed), every
; problem that needs doing something with its next step (also Fadester for OBS twice in Stream Deck: the two fight
; over port 48150), and the pure housekeeping (an older copy in OpenDeck, the old unpacked extension) behind one "Things to tidy up (N)" button. Under the list, in a fixed area: Open Fadester
; Companion, "Add VJster to Chrome", and the tidy-up button with the Help link (the help home in setup's language).
;
; Safety rules: never closes OBS, OpenDeck or Fadester Companion (asks you to), never replaces a newer installed
; component (unless /ALLOWDOWNGRADE), never installs the standalone Companion beside the Microsoft Store edition (checked
; again right before its installer runs, whatever the command line says), never adds Fadester for OBS to Stream Deck
; beside its pre-0.10 copy, warns when the standalone VJster plugin would fight Fadester for OBS over port 48150, and
; never deletes settings, scene collections or profiles.
; Visual Sidechain is part of Midi Fadester since 0.9.0: there is no separate component; Midi Fadester's own installer
; removes the old standalone plugin, and setup says so when Midi Fadester is not run (unticked or already newer).
; VJster in Chrome, both ways (owner decision 2026-11-28): (a) the last page's "Add VJster to Chrome", ticked when
; Chrome or Edge is found, opens VJster's Chrome Web Store page as the signed-in person when Finish is clicked (Edge
; installs it from that page too); (b) with Chrome installed, setup also writes Chrome's external-extension entry
; (HKLM, 32-bit view: Wow6432Node on 64-bit Windows; REG_SZ update_url), so Chrome offers VJster the next time it
; starts if the store page was skipped. Not written when VJster is already in one of the signed-in person's Chrome
; profiles (Chrome would make that copy depend on the entry: an entry outranks a store install, and removing an entry
; uninstalls what it installed or took over, Chromium's ExternalProviderManager::CheckExternalUninstall), when a
; Chrome policy blocks external extensions (setup never writes policy keys), when Chrome's UserDataDir policy moves its
; profiles where setup does not look, or when an entry is there already (not this setup's). The ownership record says
; whether setup wrote it; the uninstaller then always offers "Also remove VJster from Chrome", unticked, and says
; plainly what it does; it never removes the entry because no VJster was found (a --user-data-dir profile is unseen).
; A quiet uninstall keeps it unless /REMOVEVJSTERCHROME. No Edge entry. The same tick decides both in the wizard;
; a silent run has the "vjsterchrome" task, on by default (/MERGETASKS="!vjsterchrome" skips it; /TASKS= replaces
; the list, so name it there to keep it). The old unpacked extension is not installed any more: "vjsterext" (or
; "vjster") on a command line is ignored with a log line.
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
; - OpenDeck: its tick box shows when the OpenDeck program is found (or /TASKS, /MERGETASKS or a /LOADINF file names
;   the opendeck task), ticked when OpenDeck has no Fadester for OBS yet or an older one; with a choice already made
;   it is ticked only when that choice names it. A leftover settings folder alone does not count. For a portable
;   OpenDeck, /TASKS="opendeck" adds the copy without the program being found. A silent run that names neither
;   components, a type other than full nor tasks (nor a /LOADINF file) adds the copy when the OpenDeck program is
;   found, as before;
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
; while its marker matches; removes only empty folders the parts leave behind; keeps Fadester Companion's settings
; unless asked (with a person at the screen only).
;
; Languages: the suite's 13. English is in [CustomMessages] below; the others are in installer\lang\<code>.isl, one
; file per language for this setup and FadesterCompanion.iss together (tests/companion-installer-languages.test.ts
; checks that none lacks a message). Setup opens in the Windows display language, without asking. The log stays in
; English whatever the language, except the summary lines, which are what the last page shows.
; Log markers (for tests and support): OBS-RUNNING, COMPANION-RUNNING, OPENDECK-RUNNING, OPENDECK, PROGRESS, SKIP-NEWER,
; STORE-EDITION, VJSTER-CLASH, OLD-ID-PLUGIN, OLD-ID-OPENDECK, BOTH-IDS, OLD-VS, ORIGINAL-USER, DETECTED, PRETICK,
; VJSTER-EXT-IGNORED, SD-PENDING, CHROME-ENTRY, VJSTER-STORE, HELP, TIDY, INSTALLED, FAILED, OWNER, Summary [ID],
; UNINSTALL-PLAN, UNINSTALLED, UNINSTALL-FAILED, UNINSTALL-OBS-RUNNING, UNINSTALL-OPENDECK-RUNNING, UNINSTALL-CANCELLED,
; UNINSTALL-SUMMARY.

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
; The opendeck task has no page of its own any more (the tick box on the choose page sets it); a choice saved by an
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
en.NoteStore=The Microsoft Store edition of Fadester Companion is installed, so setup does not install the standalone copy: two copies would fight over the OBS connection and VJster port 48150. The Store edition updates itself. To switch to the standalone copy, uninstall the Store edition in Windows Installed apps, then run setup again.
en.NoteOldIdSd=An older Fadester for OBS%1, from before version 0.10, is in Stream Deck, so setup adds no second copy (it carries %2). In Stream Deck, click the gear icon (top right of the window) to open Preferences, choose the Plugins tab, select the older Fadester for OBS in the list and click the minus button (−) at the bottom left of the list. Then run this setup again. Keys and dials placed from it then show a question mark and need placing again.
en.NoteBothSd=Fadester for OBS is in Stream Deck twice: an older copy%1, from before version 0.10, and the current one. In Stream Deck, click the gear icon (top right of the window) to open Preferences, choose the Plugins tab, select the older Fadester for OBS (the lower version number) in the list and click the minus button (−) at the bottom left of the list. Keys and dials placed from it then show a question mark and need placing again.
en.NoteOldIdOpenDeck=An older Fadester for OBS, from before version 0.10, is also in OpenDeck, so its actions show twice there. Close OpenDeck and delete this folder: %1
en.NoteVjsterClash=The standalone VJster plugin is installed. Fadester for OBS already includes VJster; keeping both makes them fight over port 48150, so remove the standalone VJster plugin in Stream Deck or OpenDeck.
en.NoteNoObs=OBS Studio was not found on this PC, so the OBS plugins start unticked. Tick them if your OBS is in another folder.
en.NoteNoDeck=No Stream Deck app was found, so Fadester for OBS for Stream Deck starts unticked. Tick it if you want it anyway.
en.NoteNoController=No TourBox Console and no game controller were found, so Fadester Companion starts unticked. Tick it if you want it anyway.
en.NoteOldExt=The unpacked VJster extension from an earlier Suite Setup is still in %1, and Chrome keeps using it until you remove it. To switch: in Chrome open chrome://extensions, click Remove under VJster, then get VJster from the Chrome Web Store (YouTube only): close this window, tick Add VJster to Chrome at the bottom of this setup's last page, if it is there, and click %2, or load the all-sites build from the GitHub release page. The folder goes when you uninstall Fadester Suite.
en.StopObsOpen=OBS Studio is open. Close OBS Studio (File > Exit), then run setup again. Setup never closes OBS for you, so a live show is never cut.
en.StopCompanionRunning=Fadester Companion is running. Right-click the Fadester Companion icon in the notification area beside the clock, choose Quit Fadester Companion, then run setup again.
en.StopOpenDeckOpen=OpenDeck is open. Close OpenDeck's window, and if OpenDeck still has an icon beside the clock, right-click it and choose Quit. Then run setup again.
en.StopCancelled=Setup stopped before the next part, as you asked. Parts installed before stay installed (they are not rolled back); run setup again to install the rest.
en.ProgressTitle=Installing
en.ProgressSub=Setup runs each part's own installer, one after the other. It may need a minute or so.
en.StatusInstallingPart=Installing %1 %2...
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
en.DoneSdImporting=Stream Deck was asked to import Fadester for OBS: confirm in Stream Deck's own window. It is installed once Stream Deck says so. Then pick Fadester Starter in the profile list at the top of the Stream Deck app: Stream Deck does not switch to it by itself.
en.DoneSdOpen=Open %1 to add Fadester for OBS to Stream Deck.
en.DoneSdReady=Fadester for OBS is ready at %1. Open it once Stream Deck is installed.
en.DoneOpenDeckKept=OpenDeck already has a newer Fadester for OBS; it was kept.
en.DoneOpenDeckAdded=Fadester for OBS was added to OpenDeck. Start OpenDeck to use it.
en.DoneTourBox=TourBox: to add the Fadester preset to TourBox Console, open Fadester Companion, choose its Setup tab and click Import into TourBox Console.
en.VjsterTick=Add VJster to Chrome
en.VjsterTickNote=VJster sets YouTube's speed and quality from your controls. Clicking %1 opens its Chrome Web Store page: click Add to Chrome there.
en.VjsterTickEdge=Add VJster to Edge
en.VjsterTickNoteEdge=VJster sets YouTube's speed and quality from your controls. Clicking %1 opens its Chrome Web Store page in Edge: add VJster from there.
en.DoneNothing=Everything was already up to date.
en.VjsterRestartNote=VJster sets YouTube's speed and quality from your controls. To open its Chrome Web Store page now, choose "%1" above and click "%2".
en.VjsterRestartEdge=VJster sets YouTube's speed and quality from your controls. To open its Chrome Web Store page in Edge now, choose "%1" above and click "%2".
en.VjsterRestartChrome=Chrome offers VJster after the restart.
en.DoneNoneInstalled=Nothing was installed.
en.VjsterShortNote=Clicking %1 opens its Chrome Web Store page.
en.VjsterShortNoteEdge=Clicking %1 opens its Chrome Web Store page in Edge.
en.VjsterShortRestart=To open its store page now, choose "%1" above.
en.VjsterChromeNote=If you skip that page, Chrome offers VJster the next time it starts.
en.SdPending=Stream Deck is still removing an older copy of Fadester for OBS. Quit Stream Deck (right-click its icon beside the clock → Quit Stream Deck), start it again, then click Try again. Or untick Fadester for OBS to install the rest.
en.SdPendingAgain=Try again
en.DoneSdPending=Stream Deck is still removing an older copy of Fadester for OBS, so it may not add this one. Quit Stream Deck (right-click its icon beside the clock → Quit Stream Deck), start it again, then run this setup again.
en.TidyButton=Things to tidy up (%1)
en.TidyIntro=Nothing here stops the suite from working. Tidy these up when you have a moment:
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
en.UninstObsOpen=OBS Studio is open. Close OBS Studio (File > Exit), then uninstall again. Fadester Suite never closes OBS for you. Nothing was removed.
en.UninstOpenDeckOpen=OpenDeck is open. Close OpenDeck's window, and if OpenDeck still has an icon beside the clock, right-click it and choose Quit. Then uninstall again. Nothing was removed.
en.UninstFailed=%1 could not be removed (exit code %2). Fadester Suite stays installed so you can try again; what was already removed stays removed.
en.UninstDoneNote=Fadester for OBS stays in Stream Deck, which owns it. To remove it: in Stream Deck, click the gear icon (top right of the window) to open Preferences, choose the Plugins tab, select Fadester for OBS in the list and click the minus button (−) at the bottom left of the list.
en.UninstKept=Still installed, each with its own entry in Windows Installed apps: %1
en.UninstSettingsKept=Fadester Companion's settings were kept in %1.
en.UninstLeftFolder=Left in place because it is not empty: %1
en.UninstSettingsWhere=Kept unless ticked. They are in %1
en.UninstRowOrphan=%1 %2 (its uninstaller is missing: left alone)
en.UninstOrphanNote=%1 was left alone because its uninstaller is missing. Install %1 again and uninstall it, or remove its leftover entry in Windows Installed apps.
en.UninstFailedCompanion=Fadester Companion could not be removed (exit code %1). If it is still running, right-click its icon in the notification area (beside the clock), choose Quit Fadester Companion, then uninstall Fadester Suite again. Fadester Suite stays installed, and nothing else was removed yet.
en.UninstRestartNote=Restart Windows to finish removing what was removed.
en.UninstVjster=Also remove VJster from Chrome
en.UninstVjsterWhat=Fadester Suite asked Chrome to offer VJster. Ticked, that request goes, and Chrome then removes VJster the next time it starts, even if you added it from the Chrome Web Store. Unticked, VJster stays in Chrome.
en.UninstVjsterKept=VJster stays in Chrome. To remove it later, open chrome://extensions in Chrome and click Remove under VJster.
en.UninstVjsterGone=Chrome removes VJster from every profile that has it the next time it starts.
en.ChooseLabel=Setup ticked what this PC needs. No controller is required — tick anything else you want, then click %1.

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

[Tasks]
; No page of its own: the tick box under the list on the choose page sets it. Kept so /TASKS="opendeck" works.
Name: "opendeck"; Description: "{cm:TaskOpenDeck}"; Flags: unchecked
; VJster in Chrome (the store page and Chrome's external-extension entry). On by default; the last page's "Add VJster
; to Chrome" stands in for it in the wizard. A silent run skips it with /MERGETASKS="!vjsterchrome".
Name: "vjsterchrome"; Description: "{cm:VjsterTick}"

[Run]
; The last page offers to open Fadester Companion when this run installed it (its own installer ran silently, so its
; own "Open" tick box never showed). It opens as the person signed in, not as the administrator.
Filename: "{code:CompanionExe}"; Description: "{cm:OpenCompanion}"; Flags: nowait postinstall skipifsilent runasoriginaluser; Check: CompanionJustInstalled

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

[Code]
const
  UninstallKey = 'Software\Microsoft\Windows\CurrentVersion\Uninstall';
  UninstallRoot = 'Software\Microsoft\Windows\CurrentVersion\Uninstall\';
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
  { Rows of the choose page, in [Components] order. }
  RowObs = 0;
  RowMf = 1;
  RowPl = 2;
  RowCo = 3;
  RowSd = 4;
  RowCount = 5;
  { The three parts with installers of their own: the chain, the ownership record and the uninstaller use these. }
  PMf = 0;
  PPl = 1;
  PCo = 2;
  ProductCount = 3;
  { The standalone Visual Sidechain (0.8.0 and older), retired when Midi Fadester 0.9.0 took it in. }
  OldVsAppId = '7C4A92E8-4B19-4F03-9A56-3D8E21B05C7F';
  { FILE_ATTRIBUTE_REPARSE_POINT: a junction or a symbolic link, never followed when empty folders are removed. }
  ReparsePoint = $400;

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
  OpenDeckBox: TNewCheckBox;
  ProgressPage: TOutputProgressWizardPage;
  SummaryMemo: TNewMemo;
  { The last page's fixed area under the list. }
  VjsterBox: TNewCheckBox;
  VjsterNoteLabel: TNewStaticText;
  { Chrome will offer VJster after a restart (Chrome installed and its entry written or there); when not, the tick
    follows the restart answer. What the person had chosen before. }
  VjsterChromeWillOffer, VjsterWanted: Boolean;
  TidyButton: TNewButton;
  HelpLabel: TNewLinkLabel;
  { Non-blocking tidy-ups (older copies, the old unpacked extension): behind the "Things to tidy up (N)" button. }
  TidyIds, TidyTexts: TArrayOfString;
  { Stream Deck still removing an older copy: the choose page's line and its Try again button. }
  PendingLabel: TNewStaticText;
  PendingButton: TNewButton;
  ChooseBottom, ChooseMemoTop, ChooseListHeight, ChooseOpenDeckTop: Integer;
  { Per part, kept across a retry of the install step: 0 not run yet, 1 installed, 2 newer kept, 3 Store edition. }
  ChildState: array of Integer;
  ChildNeedsRestart, CancelRequested, InChain: Boolean;
  { What was there before this run touched anything (for the ownership record). }
  BeforeCaptured, RecordExisted, LegacySuite, OpenDeckExistedBefore: Boolean;
  PresentBefore: TBoolList;
  { Uninstall: the plan, per part, and the other things the record names. }
  UInstalled, USelected: TBoolList;
  UOwner, UVersion, UExe, UAppPath: TArrayOfString;
  UOpenDeck, URecordSid, URecordAppData, URecordLocalAppData, USettingsFolder: String;
  UOpenDeckSelected, USettingsOffered, USettingsSelected, UNeedRestart: Boolean;
  { Chrome's entry for VJster: this setup wrote it (the record says so and it is still the one it wrote), and whether
    it goes (the unticked "Also remove VJster from Chrome", or /REMOVEVJSTERCHROME in a quiet uninstall). }
  UChromeOwned, UChromeSelected, UChromeRemoved, UChromeInChrome: Boolean;
  { The parent keys of Chrome's entry that setup created ("extensions,chrome,google," or part of it). }
  UChromeMade: String;
  UChromeBox: TNewCheckBox;
  UList: TNewCheckListBox;
  USettingsBox: TNewCheckBox;
  URowKind: array of Integer;
  ULeftFolders, URemoved: String;
  { Parts whose "downgrade allowed" line is in the log already. }
  DowngradeLogged: String;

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

{ A tidy-up that does not stop anything from working (an older copy left somewhere, the old unpacked extension): kept
  apart from the result, behind the last page's "Things to tidy up (N)" button. Same rule: one line per id. }
procedure SetTidy(const Id, Shown: String);
var
  I: Integer;
begin
  for I := 0 to GetArrayLength(TidyIds) - 1 do
    if TidyIds[I] = Id then
    begin
      TidyTexts[I] := Shown;
      Exit;
    end;
  I := GetArrayLength(TidyIds);
  SetArrayLength(TidyIds, I + 1);
  SetArrayLength(TidyTexts, I + 1);
  TidyIds[I] := Id;
  TidyTexts[I] := Shown;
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
  for I := 0 to GetArrayLength(TidyTexts) - 1 do
    Log(Header + ' [' + TidyIds[I] + '] (to tidy up): ' + TidyTexts[I]);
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
begin
  Result := '';
  try
    Locator := CreateOleObject('WbemScripting.SWbemLocator');
    Service := Locator.ConnectServer('.', 'root\CIMV2');
    Found := Service.ExecQuery('SELECT * FROM Win32_Process WHERE Name = ''explorer.exe'' AND SessionId = ' + IntToStr(Session));
    if Found.Count > 0 then
    begin
      Shell := Found.ItemIndex(0);
      Answer := Shell.ExecMethod_('GetOwnerSid');
      if not VarIsNull(Answer.Sid) then Result := Answer.Sid;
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
  if (Owner <> '') and RegKeyExists(HKEY_USERS, Owner) then SignedInSid := Owner;
  for I := 0 to GetArrayLength(Names) - 1 do
    if ((Pos('S-1-5-21-', Names[I]) = 1) or (Pos('S-1-12-1-', Names[I]) = 1)) and (Pos('_Classes', Names[I]) = 0) then
      if (SignedInSid = '') and RegKeyExists(HKEY_USERS, Names[I] + '\Volatile Environment\' + IntToStr(Session)) then
        SignedInSid := Names[I];
  if SignedInSid = '' then Exit;
  Profile := ProfileFolder(SignedInSid);
  if (Profile <> '') and DirExists(Profile + '\AppData\Roaming') then
    SignedInAppData := Profile + '\AppData\Roaming';
  if (Profile <> '') and DirExists(Profile + '\AppData\Local') then
    SignedInLocalAppData := Profile + '\AppData\Local';
  if CompareText(SignedInAppData, ExpandConstant('{userappdata}')) <> 0 then
    Log('ORIGINAL-USER: setup was elevated with another account; per-user checks and the OpenDeck copy use ' + SignedInAppData + '.');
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
      FmtMessage(CustomMessage(ShownKey), [Have, Bundled]));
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

function ObsRunning(): Boolean;
begin
  Result := ProcessRunning('obs64.exe') or ProcessRunning('obs32.exe');
end;

{ A Store package of Fadester Companion under one user's settings (Root and Prefix: HKCU and '', or HKEY_USERS and
  '<SID>\'). }
function StorePackageUnder(Root: Integer; const Prefix: String): Boolean;
var
  Names: TArrayOfString;
  I: Integer;
begin
  Result := False;
  if RegGetSubkeyNames(Root, Prefix + PackagesKey, Names) then
    for I := 0 to GetArrayLength(Names) - 1 do
      if Pos('{#StorePrefix}', Names[I]) = 1 then Result := True;
end;

function StoreEditionInstalled(): Boolean;
begin
  { The Store keeps its packages per user: the signed-in person's, not those of the administrator setup runs as. }
  FindSignedInUser();
  Result := StorePackageUnder(HKCU, '');
  if not Result and (SignedInSid <> '') then Result := StorePackageUnder(HKEY_USERS, SignedInSid + '\');
#ifdef BREAK_STORE_GUARD
  Result := False;
#endif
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
               ProcessRunning('opendeck.exe');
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

{ Whether Fadester for OBS goes into OpenDeck in this run: the tick box on the choose page; in a silent run
  /TASKS="opendeck" (or a /LOADINF file that names it), or, when the command line names neither components nor tasks,
  the OpenDeck program being found (the default as before). /COMPONENTS=streamdeck alone never selects it. }
function OpenDeckChosen(): Boolean;
begin
  if WizardSilent() or (OpenDeckBox = nil) then
  begin
    Result := WizardIsTaskSelected('opendeck');
    if not Result and SilentDefaultRun() and OpenDeckProgramPresent() then Result := True;
  end
  else
    Result := OpenDeckBox.Visible and OpenDeckBox.Checked;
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

{ [Files] asks once per file. }
function OpenDeckCopyWanted(): Boolean;
begin
  Result := OpenDeckChosen() and (OpenDeckDecide() = 1);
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

{ Its version in brackets with a space before, for a sentence: ' (0.9.0.0)'. Nothing when it cannot be read. }
function OldIdPluginInBrackets(): String;
begin
  Result := ManifestVersion(StreamDeckPluginsFolder() + '\' + OldPluginFolder + '\manifest.json', 'Version');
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
  if DirExists(StreamDeckPluginsFolder() + '\' + OwnPluginFolder + '.uninstall') then
    Result := StreamDeckPluginsFolder() + '\' + OwnPluginFolder + '.uninstall'
  else if DirExists(StreamDeckPluginsFolder() + '\' + OldPluginFolder + '.uninstall') then
    Result := StreamDeckPluginsFolder() + '\' + OldPluginFolder + '.uninstall';
#ifdef BREAK_PENDING_GUARD
  Result := '';
#endif
end;

function SdPendingRemoval(): Boolean;
begin
  Result := SdPendingFolder() <> '';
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
  if not FileExists(Result) then Result := SignedInLocalAppData + '\Google\Chrome\Application\chrome.exe';
  if not FileExists(Result) then
  begin
    Result := '';
    { Windows' App Paths entry: per machine (both registry views), then the signed-in person's own (their settings,
      before HKCU: when setup was elevated with another account, HKCU is that administrator's, and their Chrome is
      not the person's). HKCU only when it is the person's (not elevated with another account). }
    if RegQueryStringValue(HKLM64, ChromeAppPath, '', Path) and FileExists(RemoveQuotes(Path)) then Result := RemoveQuotes(Path)
    else if RegQueryStringValue(HKLM32, ChromeAppPath, '', Path) and FileExists(RemoveQuotes(Path)) then Result := RemoveQuotes(Path)
    else if (SignedInSid <> '') and RegQueryStringValue(HKEY_USERS, SignedInSid + '\' + ChromeAppPath, '', Path) and FileExists(RemoveQuotes(Path)) then
      Result := RemoveQuotes(Path)
    else if ((SignedInSid = '') or (CompareText(SignedInLocalAppData, ExpandConstant('{localappdata}')) = 0)) and
            RegQueryStringValue(HKCU, ChromeAppPath, '', Path) and FileExists(RemoveQuotes(Path)) then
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
#ifdef BREAK_CHROME_GUARD
  Result := False;
#endif
end;

{ VJster already in the signed-in person's Edge (for the last page's tick only: Chrome's entry is not Edge's). }
function VjsterInEdge(): Boolean;
begin
  FindSignedInUser();
  Result := VjsterInUserData(SignedInLocalAppData + '\Microsoft\Edge\User Data', 'Edge');
end;

{ VJster already in the signed-in person's Chrome. Then no entry is written: Chrome would tie that copy to the entry
  (an external entry outranks a store install), and removing the entry later would remove VJster from Chrome. }
function VjsterInChrome(): Boolean;
begin
  FindSignedInUser();
  Result := VjsterInChromeAt(SignedInLocalAppData);
end;

{ VJster in ANY local person's Chrome. Chrome's entry is machine-wide (HKLM): every person's Chrome reads it, so it is
  written only when nobody has VJster yet (the uninstaller never removes it without being asked). The
  people are the ones in the system's own profile list (HKLM ProfileList, only an administrator can change it): local
  and Microsoft accounts (S-1-5-21-..., S-1-12-1-...), not the system's own accounts; a profile folder that is gone is
  passed over. A profile's AppData\Local, its Google folder or a Chrome User Data folder that is there but cannot be
  listed counts as VJster being there. The signed-in person and the person the record names are looked at too.
  Limits: Chrome is looked for where it keeps its data by default (<profile>\AppData\Local\Google\Chrome*\User Data);
  a User Data folder moved elsewhere (--user-data-dir, the UserDataDir policy) is not looked at, and neither are
  Chrome's Preferences files. So the UserDataDir policy stops the entry being written (PolicyMovesChromeData), and the
  uninstaller never takes "not found here" as "nobody has it". }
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

{ No signed-in person could be found and setup runs as the system account (a deployment tool): then whose Chrome
  profiles to look in is not known, so the entry is not written (the safe side). }
function NoPersonToCheck(): Boolean;
begin
  FindSignedInUser();
  Result := (SignedInSid = '') and ((Pos('\systemprofile', Lowercase(SignedInLocalAppData)) > 0) or (CompareText(GetUserNameString(), 'SYSTEM') = 0));
end;

{ True when TopKey names Key: "*" only as itself; an extension ID also as one of the comma-separated IDs that
  Chrome's ExtensionSettings allows in one key ("id1,id2" with its object). }
function SettingsKeyNames(const TopKey, Key: String): Boolean;
var
  List, Part: String;
  P: Integer;
begin
  Result := CompareText(TrimText(TopKey), Key) = 0;
  if Result or (Key = '*') then Exit;
  List := TopKey + ',';
  while (List <> '') and not Result do
  begin
    P := Pos(',', List);
    Part := TrimText(Copy(List, 1, P - 1));
    Delete(List, 1, P);
    if CompareText(Part, Key) = 0 then Result := True;
  end;
end;

{ True when S is a JSON number: -?(0|[1-9][0-9]*)(.[0-9]+)?([eE][+-]?[0-9]+)? }
function JsonNumber(const S: String): Boolean;
var
  I, N, Start: Integer;
begin
  Result := False;
  N := Length(S);
  I := 1;
  if (I <= N) and (S[I] = '-') then I := I + 1;
  if I > N then Exit;
  if S[I] = '0' then I := I + 1
  else if (S[I] >= '1') and (S[I] <= '9') then
    while (I <= N) and (S[I] >= '0') and (S[I] <= '9') do I := I + 1
  else Exit;
  if (I <= N) and (S[I] = '.') then
  begin
    I := I + 1;
    Start := I;
    while (I <= N) and (S[I] >= '0') and (S[I] <= '9') do I := I + 1;
    if I = Start then Exit;
  end;
  if (I <= N) and ((S[I] = 'e') or (S[I] = 'E')) then
  begin
    I := I + 1;
    if (I <= N) and ((S[I] = '+') or (S[I] = '-')) then I := I + 1;
    Start := I;
    while (I <= N) and (S[I] >= '0') and (S[I] <= '9') do I := I + 1;
    if I = Start then Exit;
  end;
  Result := I > N;
end;

{ True when S is exactly four hexadecimal digits. }
function FourHex(const S: String): Boolean;
var
  I: Integer;
begin
  Result := Length(S) = 4;
  for I := 1 to Length(S) do
    if not (((S[I] >= '0') and (S[I] <= '9')) or ((S[I] >= 'a') and (S[I] <= 'f')) or ((S[I] >= 'A') and (S[I] <= 'F'))) then
      Result := False;
end;

{ The installation_mode Chrome's ExtensionSettings policy (a JSON text) gives Key ("*" or an extension ID) at its top
  level; '' when it names none; 'invalid' when the text is not JSON this reader can follow. A small JSON reader with
  the grammar's own order: an object (a byte-order mark before it is passed over), keys followed by ":", members and
  array items separated by ",", brackets closed by their own kind, nothing after the object; strings decoded (\" \\
  \/ \b \f \n \r \t and \uXXXX with exactly four hex digits; a character above 255 becomes "?", which no ID, "*" or
  mode contains) before they are compared; other values (numbers, true, false, null) passed over. Only a top-level
  key (depth 1), also one of several comma-separated IDs in it, and the "installation_mode" string directly inside
  its object (depth 2) count; a "*" deeper down (runtime_allowed_hosts: ["*"], or an object inside another) never
  does. The caller treats 'invalid' as blocked: it fails closed. }
function ExtensionSettingsMode(const Json, Key: String): String;
var
  I, J, N, Code, Expect: Integer;
  Ch: Char;
  Tok, TopKey, InnerKey, Hex, Stack: String;
  Closed: Boolean;
begin
  Result := '';
  { What may come next: 0 a value (only the top object at the start), 1 a key or a closing brace, 2 a key, 3 a colon,
    4 a value, 5 a value or a closing bracket, 6 a comma or the end of the object or array, 7 nothing more. }
  Expect := 0;
  Stack := '';
  TopKey := '';
  InnerKey := '';
  N := Length(Json);
  I := 1;
  if (N >= 1) and (Ord(Json[1]) = $FEFF) then I := 2;
  while I <= N do
  begin
    Ch := Json[I];
    if (Ch = ' ') or (Ch = #9) or (Ch = #10) or (Ch = #13) then
      { space between tokens }
    else if Ch < ' ' then
    begin
      Result := 'invalid';
      Exit;
    end
    else if Ch = '{' then
    begin
      if not ((Expect = 0) or (Expect = 4) or (Expect = 5)) then
      begin
        Result := 'invalid';
        Exit;
      end;
      Stack := Stack + '{';
      Expect := 1;
    end
    else if Ch = '[' then
    begin
      if not ((Expect = 4) or (Expect = 5)) then
      begin
        Result := 'invalid';
        Exit;
      end;
      Stack := Stack + '[';
      Expect := 5;
    end
    else if (Ch = '}') or (Ch = ']') then
    begin
      if (Stack = '') or ((Ch = '}') and ((Stack[Length(Stack)] <> '{') or not ((Expect = 1) or (Expect = 6)))) or
         ((Ch = ']') and ((Stack[Length(Stack)] <> '[') or not ((Expect = 5) or (Expect = 6)))) then
      begin
        Result := 'invalid';
        Exit;
      end;
      Delete(Stack, Length(Stack), 1);
      if Length(Stack) <= 1 then InnerKey := '';
      if Stack = '' then Expect := 7 else Expect := 6;
    end
    else if Ch = ',' then
    begin
      if (Expect <> 6) or (Stack = '') then
      begin
        Result := 'invalid';
        Exit;
      end;
      if Stack[Length(Stack)] = '{' then Expect := 2 else Expect := 4;
    end
    else if Ch = ':' then
    begin
      if Expect <> 3 then
      begin
        Result := 'invalid';
        Exit;
      end;
      Expect := 4;
    end
    else if Ch = '"' then
    begin
      if not ((Expect = 1) or (Expect = 2) or (Expect = 4) or (Expect = 5)) then
      begin
        Result := 'invalid';
        Exit;
      end;
      { A string, decoded, up to its closing quote. }
      Tok := '';
      Closed := False;
      I := I + 1;
      while (I <= N) and not Closed do
      begin
        if Json[I] = '"' then
          Closed := True
        else if Json[I] = '\' then
        begin
          if I = N then
          begin
            Result := 'invalid';
            Exit;
          end;
          I := I + 1;
          case Json[I] of
            '"', '\', '/': Tok := Tok + Json[I];
            'b': Tok := Tok + #8;
            'f': Tok := Tok + #12;
            'n': Tok := Tok + #10;
            'r': Tok := Tok + #13;
            't': Tok := Tok + #9;
            'u':
              begin
                Hex := Copy(Json, I + 1, 4);
                if not FourHex(Hex) then
                begin
                  Result := 'invalid';
                  Exit;
                end;
                Code := StrToIntDef('$' + Hex, -1);
                if (Code >= 0) and (Code <= 255) then Tok := Tok + Chr(Code) else Tok := Tok + '?';
                I := I + 4;
              end;
          else
            begin
              Result := 'invalid';
              Exit;
            end;
          end;
        end
        else if Json[I] < ' ' then
        begin
          { A raw control character inside a string is not JSON. }
          Result := 'invalid';
          Exit;
        end
        else
          Tok := Tok + Json[I];
        if not Closed then I := I + 1;
      end;
      if not Closed then
      begin
        Result := 'invalid';
        Exit;
      end;
      if (Expect = 1) or (Expect = 2) then
      begin
        { A key. }
        if Length(Stack) = 1 then
        begin
          TopKey := Tok;
          InnerKey := '';
        end
        else if Length(Stack) = 2 then InnerKey := Tok;
        Expect := 3;
      end
      else
      begin
        { A string value. }
        if (Length(Stack) = 2) and (CompareText(InnerKey, 'installation_mode') = 0) and SettingsKeyNames(TopKey, Key) then
          Result := Lowercase(TrimText(Tok));
        Expect := 6;
      end;
    end
    else if ((Ch >= '0') and (Ch <= '9')) or (Ch = '-') or ((Ch >= 'a') and (Ch <= 'z')) then
    begin
      { A number or true, false, null: passed over. }
      if not ((Expect = 4) or (Expect = 5)) then
      begin
        Result := 'invalid';
        Exit;
      end;
      J := I;
      while (J < N) and (((Json[J + 1] >= '0') and (Json[J + 1] <= '9')) or ((Json[J + 1] >= 'a') and (Json[J + 1] <= 'z')) or
            ((Json[J + 1] >= 'A') and (Json[J + 1] <= 'Z')) or (Json[J + 1] = '.') or (Json[J + 1] = '+') or (Json[J + 1] = '-')) do
        J := J + 1;
      Tok := Copy(Json, I, J - I + 1);
      if not ((Tok = 'true') or (Tok = 'false') or (Tok = 'null') or JsonNumber(Tok)) then
      begin
        Result := 'invalid';
        Exit;
      end;
      I := J;
      Expect := 6;
    end
    else
    begin
      Result := 'invalid';
      Exit;
    end;
    I := I + 1;
  end;
  if Expect <> 7 then Result := 'invalid';
end;

{ True when a list policy (a key whose values are extension IDs) names Id. }
function PolicyListNames(Root: Integer; const Key, Id: String): Boolean;
var
  Names: TArrayOfString;
  I: Integer;
  Value: String;
begin
  Result := False;
  if RegGetValueNames(Root, Key, Names) then
    for I := 0 to GetArrayLength(Names) - 1 do
      if RegQueryStringValue(Root, Key, Names[I], Value) and (CompareText(TrimText(Value), Id) = 0) then Result := True;
end;

{ A Chrome policy that turns external extensions off, or blocks VJster: BlockExternalExtensions; ExtensionSettings
  with VJster "blocked" or "removed", or every extension blocked and VJster not allowed there; ExtensionInstallBlocklist
  naming VJster, or "*" without VJster in ExtensionInstallAllowlist. Setup only reads policy, for the machine and for
  the signed-in person; it never writes a policy key. }
function PolicyBlocksUnder(Root: Integer; const Prefix: String): Boolean;
var
  Flag: Cardinal;
  Settings, Mine, Every: String;
  Allowed: Boolean;
begin
  Result := False;
  if RegQueryDWordValue(Root, Prefix + ChromePolicyKey, 'BlockExternalExtensions', Flag) and (Flag <> 0) then Result := True;
  Mine := '';
  Every := '';
  if RegQueryStringValue(Root, Prefix + ChromePolicyKey, 'ExtensionSettings', Settings) then
  begin
    Mine := ExtensionSettingsMode(Settings, VjsterId);
    Every := ExtensionSettingsMode(Settings, '*');
  end;
  { A policy text that cannot be read: treated as blocking (fails closed). }
  if (Mine = 'invalid') or (Every = 'invalid') then
  begin
    Log('CHROME-ENTRY: Chrome''s ExtensionSettings policy could not be read; treated as blocking VJster.');
    Result := True;
    Mine := '';
  end;
  if (Mine = 'blocked') or (Mine = 'removed') then Result := True;
  Allowed := (Mine = 'allowed') or (Mine = 'normal_installed') or (Mine = 'force_installed') or
             PolicyListNames(Root, Prefix + ChromePolicyKey + '\ExtensionInstallAllowlist', VjsterId);
  if not Allowed and ((Every = 'blocked') or (Every = 'removed')) then Result := True;
  if PolicyListNames(Root, Prefix + ChromePolicyKey + '\ExtensionInstallBlocklist', VjsterId) then Result := True;
  if not Allowed and PolicyListNames(Root, Prefix + ChromePolicyKey + '\ExtensionInstallBlocklist', '*') then Result := True;
end;

function ChromePolicyBlocks(): Boolean;
begin
  FindSignedInUser();
  Result := PolicyBlocksUnder(HKLM64, '') or PolicyBlocksUnder(HKCU, '');
  if not Result and (SignedInSid <> '') then Result := PolicyBlocksUnder(HKEY_USERS, SignedInSid + '\');
end;

{ Chrome's UserDataDir policy, for the machine, for whoever runs setup, for the signed-in person, for AlsoSid (the
  person the ownership record names, at uninstall), or for anyone else whose registry is loaded now: Chrome then keeps its profiles in a folder setup does not look in,
  so VJster may be there unseen. Then the entry is not written (it could tie that copy to it), and at uninstall VJster
  counts as possibly in Chrome. Setup only reads policy. A folder moved with Chrome's --user-data-dir switch leaves no
  trace setup can read; that is why the uninstaller never removes the entry without being asked. }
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
#ifdef BREAK_USERDATADIR_GUARD
  Result := False;
#endif
  if Result then Log('CHROME-ENTRY: Chrome''s UserDataDir policy moves its profiles to ' + Where + '; VJster may be there, so it counts as possibly in Chrome.');
end;

{ The entry is there and says what this setup writes. }
function ChromeEntryIsOurs(): Boolean;
var
  Value: String;
begin
  Result := RegQueryStringValue(HKLM32, ChromeExtKey, 'update_url', Value) and (CompareText(TrimText(Value), ChromeUpdateUrl) = 0);
end;

{ Stream Deck is asked to import the bundled Fadester for OBS only when it does not already hold a newer one, and
  not when it holds the pre-0.10 copy alone: that would add a second copy of the same plugin. Where both IDs are
  there already, this setup's copy is handled as always and the person is told to uninstall the older one. The guard
  is Stream Deck's alone: OpenDeck has its own tick box and its own checks. }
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
      if Cmp < 0 then RowCaptions[RowSd] := FmtMessage(CustomMessage('RowUpdate'), ['Fadester for OBS {#SdVersion}', SdHave])
      else if Cmp = 0 then RowCaptions[RowSd] := FmtMessage(CustomMessage('RowSame'), ['Fadester for OBS {#SdVersion}'])
      else RowCaptions[RowSd] := FmtMessage(CustomMessage('RowNewer'), ['Fadester for OBS {#SdVersion}', SdHave]);
      RowTicks[RowSd] := Cmp < 0;
    end;
    if BothIds then
      RowDetails[RowSd] := RowDetails[RowSd] + #13#10#13#10 + FmtMessage(CustomMessage('NoteBothSd'), [OldIdPluginInBrackets()]);
  end;
end;

{ What the box under the list says: the selected line's explanation, or the hint and every note about this PC. }
procedure ShowDetail(Row: Integer);
begin
  if DetailMemo = nil then Exit;
  { The selected line's explanation first, then every note about this PC, so the notes never go out of sight. }
  if (Row >= 0) and (Row < GetArrayLength(RowDetails)) and (Notes <> '') then
    DetailMemo.Text := RowDetails[Row] + #13#10#13#10 + TrimText(Notes)
  else if (Row >= 0) and (Row < GetArrayLength(RowDetails)) then
    DetailMemo.Text := RowDetails[Row]
  else if Notes <> '' then
    DetailMemo.Text := CustomMessage('ChooseHint') + #13#10#13#10 + TrimText(Notes)
  else
    DetailMemo.Text := CustomMessage('ChooseHint');
end;

procedure ComponentsListClick(Sender: TObject);
begin
  ShowDetail(WizardForm.ComponentsList.ItemIndex);
end;

{ Shows or hides the choose page's "Stream Deck is still removing an older copy" line and its Try again button, from
  what is on disk now, laid out from the bottom of the page up. The box over them gives up the room they need; when
  that leaves it less than ScaleY(48) (a long line, the OpenDeck tick box shown), the list gives up its empty last
  ScaleY(22) too (five lines fit in ScaleY(90)). The box never reaches into the line: at most up to ScaleY(6) above
  it; when even ScaleY(24) does not fit, it is hidden. Everything goes back when the line goes. }
procedure LayoutPending();
var
  Pending: Boolean;
  ButtonTop, LabelTop, Shift: Integer;
  List: TNewCheckListBox;
begin
  if (PendingLabel = nil) or (DetailMemo = nil) then Exit;
  List := WizardForm.ComponentsList;
  Pending := StreamDeckOfferWanted() and SdPendingRemoval();
  PendingLabel.Visible := Pending;
  PendingButton.Visible := Pending;
  Shift := 0;
  if Pending then
  begin
    PendingLabel.AdjustHeight;
    ButtonTop := ChooseBottom - PendingButton.Height;
    LabelTop := ButtonTop - ScaleY(4) - PendingLabel.Height;
    PendingButton.Top := ButtonTop;
    PendingLabel.Top := LabelTop;
    if LabelTop - ScaleY(6) - ChooseMemoTop < ScaleY(48) then Shift := ScaleY(22);
  end;
  List.Height := ChooseListHeight - Shift;
  if OpenDeckBox <> nil then OpenDeckBox.Top := ChooseOpenDeckTop - Shift;
  DetailMemo.Top := ChooseMemoTop - Shift;
  DetailMemo.Visible := True;
  if not Pending then
    DetailMemo.Height := ChooseBottom - DetailMemo.Top
  else if LabelTop - ScaleY(6) - DetailMemo.Top >= ScaleY(24) then
    DetailMemo.Height := LabelTop - ScaleY(6) - DetailMemo.Top
  else
  begin
    { No room for it without covering the line: the box goes until the line does (never drawn over it). }
    DetailMemo.Visible := False;
    Log('SD-PENDING: no room for the explanation box beside the line; it is hidden until the line goes.');
  end;
end;

procedure PendingAgainClick(Sender: TObject);
begin
  if SdPendingRemoval() then
    Log('SD-PENDING: looked again: Stream Deck is still removing the older copy: ' + SdPendingFolder())
  else
    Log('SD-PENDING: looked again: the older copy is gone; Install can go on.');
  LayoutPending();
end;

{ The components list, the OpenDeck tick box and the explanation box, laid out on Inno Setup's components page. }
procedure BuildChoosePage();
var
  List: TNewCheckListBox;
  PageBottom, Y, I: Integer;
  Wanted, OpenDeckHave: String;
  Named: Boolean;
begin
  List := WizardForm.ComponentsList;
  if List.Items.Count <> RowCount then
  begin
    Log('The components list has ' + IntToStr(List.Items.Count) + ' rows, not ' + IntToStr(RowCount) + '; captions left as they are.');
    Exit;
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
  { The two guards: unticked and greyed whatever was asked for. }
  if not RowEnabled[RowCo] then WizardSelectComponents('!companion');
  if not RowEnabled[RowSd] then WizardSelectComponents('!streamdeck');
  for I := 0 to RowCount - 1 do
  begin
    List.ItemCaption[I] := RowCaptions[I];
    List.ItemEnabled[I] := RowEnabled[I];
  end;
  List.OnClick := @ComponentsListClick;
  { Inno Setup's sentence over the list says "Click Next"; with no Ready page the button says Install. }
  Wanted := ButtonName(SetupMessage(msgButtonInstall));
  WizardForm.SelectComponentsLabel.Caption := FmtMessage(CustomMessage('ChooseLabel'), [Wanted]);
  { Its full height, so a line that wraps (French, German, Chinese) is never cut under the list. }
  WizardForm.SelectComponentsLabel.AdjustHeight;

  { Layout: the list where the Types box was, the OpenDeck tick box and the explanation box under it. }
  PageBottom := WizardForm.ComponentsDiskSpaceLabel.Top + WizardForm.ComponentsDiskSpaceLabel.Height;
  WizardForm.TypesCombo.Visible := False;
  WizardForm.ComponentsDiskSpaceLabel.Visible := False;
  List.Top := WizardForm.SelectComponentsLabel.Top + WizardForm.SelectComponentsLabel.Height + ScaleY(8);
  List.Height := ScaleY(112);
  Y := List.Top + List.Height + ScaleY(6);

  OpenDeckBox := TNewCheckBox.Create(WizardForm);
  OpenDeckBox.Parent := WizardForm.SelectComponentsPage;
  OpenDeckBox.Left := List.Left;
  OpenDeckBox.Top := Y;
  OpenDeckBox.Width := List.Width;
  OpenDeckBox.Height := ScaleY(17);
  OpenDeckBox.Anchors := [akLeft, akTop, akRight];
  OpenDeckBox.Caption := CustomMessage('TaskOpenDeck');
  Named := OpenDeckNamedOnCommandLine() or LoadInfNamesOpenDeck();
  OpenDeckBox.Visible := OpenDeckProgramPresent() or Named;
  OpenDeckBox.Checked := False;
  if OpenDeckBox.Visible then
  begin
    OpenDeckHave := ManifestVersion(OwnOpenDeckFolder() + '\manifest.json', 'Version');
    if OpenDeckHave = '' then
      OpenDeckBox.Checked := True
    else if CompareVersions(OpenDeckHave, '{#SdVersion}') < 0 then
    begin
      OpenDeckBox.Caption := FmtMessage(CustomMessage('RowUpdate'), [CustomMessage('TaskOpenDeck'), OpenDeckHave]);
      OpenDeckBox.Checked := True;
    end
    else if CompareVersions(OpenDeckHave, '{#SdVersion}') = 0 then
      OpenDeckBox.Caption := FmtMessage(CustomMessage('RowSame'), [CustomMessage('TaskOpenDeck')])
    else
      OpenDeckBox.Caption := FmtMessage(CustomMessage('RowNewer'), [CustomMessage('TaskOpenDeck'), OpenDeckHave]);
    { A choice already made stands: /TASKS, /MERGETASKS or a /LOADINF file that names it ticks it; /COMPONENTS,
      /TYPE or a /LOADINF file without it leaves it unticked, as a silent run of the same command line does. }
    if Named then OpenDeckBox.Checked := True
    else if ChoiceAlreadyMade() then OpenDeckBox.Checked := False;
    Log('OPENDECK: the tick box starts ' + YesNo(OpenDeckBox.Checked) + '.');
    Y := Y + OpenDeckBox.Height + ScaleY(6);
  end;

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
  ShowDetail(-1);
  ChooseBottom := DetailMemo.Top + DetailMemo.Height;
  ChooseMemoTop := DetailMemo.Top;
  ChooseListHeight := List.Height;
  ChooseOpenDeckTop := OpenDeckBox.Top;

  { Stream Deck still removing an older copy: its line and Try again, at the bottom of the page, the box above them
    made shorter. Hidden when there is nothing to say. }
  PendingLabel := TNewStaticText.Create(WizardForm);
  PendingLabel.Parent := WizardForm.SelectComponentsPage;
  PendingLabel.Left := List.Left;
  PendingLabel.AutoSize := False;
  PendingLabel.WordWrap := True;
  PendingLabel.Width := List.Width;
  PendingLabel.Caption := CustomMessage('SdPending');
  PendingButton := TNewButton.Create(WizardForm);
  PendingButton.Parent := WizardForm.SelectComponentsPage;
  PendingButton.Left := List.Left;
  PendingButton.Caption := CustomMessage('SdPendingAgain');
  PendingButton.Height := ScaleY(23);
  PendingButton.Width := WizardForm.CalculateButtonWidth([PendingButton.Caption]);
  PendingButton.OnClick := @PendingAgainClick;
  LayoutPending();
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
  for P := 0 to ProductCount - 1 do
    PresentBefore[P] := InstalledVersion(ProductAppId(P)) <> '';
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
begin
  { An earlier Suite Setup that kept no record: said in the record, so a part this run cannot install now is still
    "unknown" (not "present") when a later run installs it. }
  if LegacySuite and not RecordSays('Legacy', 'yes') then RegWriteStringValue(HKLM64, OwnerKey, 'Legacy', 'yes');
  if RegValueExists(HKLM64, OwnerKey, 'InstallerAppData') then Exit;
  FindSignedInUser();
  RegWriteStringValue(HKLM64, OwnerKey, 'InstallerSid', SignedInSid);
  RegWriteStringValue(HKLM64, OwnerKey, 'InstallerAppData', SignedInAppData);
  RegWriteStringValue(HKLM64, OwnerKey, 'InstallerLocalAppData', SignedInLocalAppData);
end;

{ What happens to Chrome's entry for VJster in this run: 0 write it, 1 keep the one an earlier run of this setup wrote,
  2 Chrome is not installed, 3 VJster is already in Chrome, 4 a Chrome policy blocks it, 5 an entry that is not this
  setup's is there (left as it is), 6 no signed-in person to check (the system account), 7 Chrome's UserDataDir policy
  moves its profiles where setup does not look. Why says it for the log. Writes nothing. }
function ChromeEntryPlan(var Why: String): Integer;
begin
  if RecordSays('ChromeEntry', 'yes') and ChromeEntryIsOurs() then
  begin
    Result := 1;
    Why := 'the entry an earlier run of this setup wrote is still there; kept.';
  end
  else if not ChromePresent() then
  begin
    Result := 2;
    Why := 'Google Chrome is not installed; nothing written (Edge gets the store page only).';
  end
  else if NoPersonToCheck() then
  begin
    Result := 6;
    Why := 'no signed-in person found (setup runs as the system account), so whose Chrome to check is not known; nothing written.';
  end
  else if VjsterInAnyChrome('') then
  begin
    Result := 3;
    Why := 'VJster is already in Chrome for someone on this PC (the entry is for every person''s Chrome); nothing written, so that copy never depends on this setup.';
  end
  else if PolicyMovesChromeData('') then
  begin
    Result := 7;
    Why := 'Chrome''s UserDataDir policy keeps its profiles where setup does not look, so VJster may be there already; nothing written, so that copy never depends on this setup.';
  end
  else if ChromePolicyBlocks() then
  begin
    Result := 4;
    Why := 'a Chrome policy blocks external extensions or VJster; nothing written (setup never changes policy).';
  end
  else if RegKeyExists(HKLM32, ChromeExtKey) then
  begin
    Result := 5;
    Why := 'an entry for VJster is there already and is not this setup''s; left as it is.';
  end
  else
  begin
    Result := 0;
    Why := 'written.';
  end;
end;

{ Writes Chrome's external-extension entry for VJster when the plan says so, and records that this setup wrote it
  (only then does the uninstaller offer to remove it). True when this setup's entry is there afterwards. }
function ApplyChromeEntry(): Boolean;
var
  Why, Made: String;
  Plan: Integer;
begin
  Plan := ChromeEntryPlan(Why);
  Result := Plan = 1;
  if (Plan <> 1) and RecordSays('ChromeEntry', 'yes') then
  begin
    { Recorded, but gone or changed since: no longer this setup's. }
    RegDeleteValue(HKLM64, OwnerKey, 'ChromeEntry');
    RegDeleteValue(HKLM64, OwnerKey, 'ChromeMadeKeys');
    Log('CHROME-ENTRY: the recorded entry is gone or was changed; record cleared.');
  end;
  if Plan = 0 then
  begin
    { Which of the parent keys this setup creates now: only those may go again with the entry, and only when empty. }
    Made := '';
    if not RegKeyExists(HKLM32, ChromeExtParent) then Made := Made + 'extensions,';
    if not RegKeyExists(HKLM32, ChromeExtGrandParent) then Made := Made + 'chrome,';
    if not RegKeyExists(HKLM32, ChromeExtTop) then Made := Made + 'google,';
    if RegWriteStringValue(HKLM32, ChromeExtKey, 'update_url', ChromeUpdateUrl) then
    begin
      RecordPerson();
      RegWriteStringValue(HKLM64, OwnerKey, 'ChromeEntry', 'yes');
      RegWriteStringValue(HKLM64, OwnerKey, 'ChromeMadeKeys', Made);
      Log('OWNER: Chrome entry new');
      Result := True;
    end
    else
      Why := 'could not be written (the registry refused); nothing recorded.';
  end;
  Log('CHROME-ENTRY: ' + Why);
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
  else if (Old <> '') and (Old <> 'skipped') then Value := Old
  else if LegacySuite then Value := 'unknown'
  else Value := 'present';
  RegWriteStringValue(HKLM64, OwnerKey, ProductName(P), Value);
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

procedure InitializeWizard();
var
  P: Integer;
begin
  Notes := '';
  CompanionInstalledNow := False;
  SetArrayLength(ChildState, ProductCount);
  for P := 0 to ProductCount - 1 do ChildState[P] := 0;
  LogIgnoredExtension();
  { The choose page ticks the OpenDeck box when a /LOADINF file names it; the log says what was read. }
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
  if StandaloneVjsterPresent() then
    Note('VJSTER-CLASH', 'The standalone VJster plugin is installed; with Fadester for OBS they fight over port 48150.', CustomMessage('NoteVjsterClash'));
  if OldIdInOpenDeck() then
    Note('OLD-ID-OPENDECK', 'An older Fadester for OBS, from before version 0.10, is in OpenDeck: ' + OpenDeckPlugins('') + '\' + OldPluginFolder,
      FmtMessage(CustomMessage('NoteOldIdOpenDeck'), [OpenDeckPlugins('') + '\' + OldPluginFolder]));
  if SdPendingRemoval() then
    Log('SD-PENDING: Stream Deck is still removing an older copy of Fadester for OBS: ' + SdPendingFolder());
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
  end
  else
    Log('PRETICK: not applied (a silent run, the command line or a /LOADINF file decides).');
end;

function ShouldSkipPage(PageID: Integer): Boolean;
begin
  { The opendeck task's only page: the tick box on the choose page stands in for it. }
  Result := PageID = wpSelectTasks;
end;

procedure FinishVjster(); forward;

function NextButtonClick(CurPageID: Integer): Boolean;
begin
  Result := True;
  { Stream Deck does not take Fadester for OBS while it is still removing an older copy: Install waits, and says how
    to get past it (or untick Fadester for OBS to install the rest). Only with the wizard on screen: a silent run
    (Inno Setup clicks Next for it) is never stopped; it installs and its last-page text says to restart Stream Deck
    (StreamDeckOutcome). The same rule as that line: only when Stream Deck would be asked to take this copy. The
    broken-guard build switches the detection off (SdPendingFolder). }
  if (CurPageID = wpSelectComponents) and not WizardSilent() and WizardIsComponentSelected('streamdeck') and
     StreamDeckOfferWanted() and SdPendingRemoval() then
  begin
    Log('SD-PENDING: Install waits: Stream Deck is still removing an older copy: ' + SdPendingFolder());
    LayoutPending();
    SuppressibleMsgBox(CustomMessage('SdPending'), mbInformation, MB_OK, IDOK);
    Result := False;
    Exit;
  end;
  if (CurPageID = wpFinished) then FinishVjster();
  if (CurPageID = wpSelectComponents) and (OpenDeckBox <> nil) then
  begin
    if OpenDeckBox.Visible and OpenDeckBox.Checked then WizardSelectTasks('opendeck') else WizardSelectTasks('!opendeck');
    Log('CHOSEN: ' + WizardSelectedComponents(False) + '; OpenDeck ' + YesNo(OpenDeckChosen()));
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
begin
  Result := '';
  if ProgressPage <> nil then
    ProgressPage.SetText(FmtMessage(CustomMessage('StatusInstallingPart'), [ProductName(P), ProductVersion(P)]), '');
  ExtractTemporaryFile(ProductFile(P));
  Log('Running ' + ProductFile(P));
  if not Exec(ExpandConstant('{tmp}\' + ProductFile(P)), '/VERYSILENT /SUPPRESSMSGBOXES /NORESTART /SP-', '', SW_HIDE, ewWaitUntilTerminated, Code) then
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
  if Result and (P = PCo) and StoreEditionInstalled() then Result := False;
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
    Log('OBS-RUNNING: setup stopped before changing anything.');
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
  Running := OpenDeckChosen() and (OpenDeckDecide() = 1) and ProcessRunning('opendeck.exe');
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
  Code: Integer;
  Package, Deck: String;
begin
  StreamDeckOfferWanted();
  if BothIds then
    { A real problem, not a tidy-up: the two copies fight over VJster's port 48150. It stays on the page. }
    SetOutcome('BOTH-IDS', FmtMessage(CustomMessage('NoteBothSd'), [OldIdPluginInBrackets()]));
  if StreamDeckOffer = 3 then
  begin
    SetOutcome('SD', FmtMessage(CustomMessage('NoteOldIdSd'), [OldIdPluginInBrackets(), '{#SdVersion}']));
    Exit;
  end;
  if not WizardIsComponentSelected('streamdeck') then Exit;
  Package := ExpandConstant('{app}\packages\{#SdFile}');
  Deck := StreamDeckExe();
  if not StreamDeckOfferWanted() then
    SetOutcome('SD', FmtMessage(CustomMessage('NoteNewerSd'), [ManifestVersion(OwnStreamDeckManifest(), 'Version'), '{#SdVersion}']))
  else if (Deck <> '') and not WizardSilent() then
  begin
    { Stream Deck installs the plugin itself, as the signed-in user, so its own files are never written behind its
      back. This is a hand-off: Stream Deck says when it is installed. }
    if ShellExecAsOriginalUser('open', Package, '', '', SW_SHOWNORMAL, ewNoWait, Code) then
      SetOutcome('SD', CustomMessage('DoneSdImporting'))
    else
    begin
      Log('Could not hand Fadester for OBS to Stream Deck: ' + SysErrorMessage(Code));
      SetOutcome('SD', FmtMessage(CustomMessage('DoneSdOpen'), [Package]));
    end;
  end
  else
    SetOutcome('SD', FmtMessage(CustomMessage('DoneSdReady'), [Package]));
  { Seen only now (Stream Deck started removing a copy while setup ran), or in a silent run: what to do next. }
  if StreamDeckOfferWanted() and SdPendingRemoval() then
  begin
    Log('SD-PENDING: Stream Deck is still removing an older copy after setup: ' + SdPendingFolder());
    SetOutcome('SD-PENDING', CustomMessage('DoneSdPending'));
  end;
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
    else
      SetOutcome('OPENDECK', CustomMessage('DoneOpenDeckAdded'));
  end;
  if OldVisualSidechainFolderPresent() then
  begin
    Log('OLD-VS: the old separate Visual Sidechain plugin is still installed after setup.');
    SetOutcome('OLD-VS', CustomMessage('DoneOldVs'));
  end;
  if StandaloneVjsterPresent() then
    SetOutcome('VJSTER-CLASH', CustomMessage('NoteVjsterClash'));
  { Tidy-ups: nothing stops working because of them, so they wait behind the "Things to tidy up (N)" button. }
  if OldIdInOpenDeck() then
    SetTidy('OLD-ID-OPENDECK', FmtMessage(CustomMessage('NoteOldIdOpenDeck'), [OpenDeckPlugins('') + '\' + OldPluginFolder]));
  { The unpacked extension an earlier Suite Setup put here stays until Fadester Suite is uninstalled. }
  if DirExists(ExpandConstant('{app}\vjster-extension')) then
    SetTidy('OLD-EXT', FmtMessage(CustomMessage('NoteOldExt'), [ExpandConstant('{app}\vjster-extension'), ButtonName(SetupMessage(msgButtonFinish))]));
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
  if CurStep = ssPostInstall then
  begin
    { A silent run has no last page: the vjsterchrome task (on by default) decides Chrome's entry here. In the wizard
      the last page's "Add VJster to Chrome" decides it when Finish is clicked (FinishVjster). }
    if WizardSilent() then
    begin
      if WizardIsTaskSelected('vjsterchrome') and VjsterHandOffWanted() then ApplyChromeEntry()
      else Log('CHROME-ENTRY: not asked for in this run (the vjsterchrome task is off, or nothing of the suite uses VJster); nothing written.');
    end;
    RecordUntouched();
    BuildSummary();
    UninstallOpensChecklist();
  end
  else if CurStep = ssDone then
    UninstallOpensChecklist();
end;

{ VJster's Chrome Web Store page, as the person signed in (not as the administrator setup runs as): in Chrome when it
  is installed, else in Edge (which installs it from that page too), else in the default browser. A failure is said,
  never fatal. }
procedure OpenVjsterStore();
var
  Code: Integer;
  Browser: String;
  Opened: Boolean;
begin
  { Never in a silent run, whoever calls it; never waited on (ewNoWait). }
  if WizardSilent() then Exit;
  Opened := False;
  Browser := ChromeExePath();
  if Browser = '' then Browser := EdgeExePath();
  if Browser <> '' then
  begin
    Opened := ShellExecAsOriginalUser('open', Browser, VjsterStoreUrl, '', SW_SHOWNORMAL, ewNoWait, Code);
    if Opened then Log('VJSTER-STORE: opened the Chrome Web Store page in ' + Browser)
    else Log('VJSTER-STORE: could not start ' + Browser + ': ' + SysErrorMessage(Code) + '; trying the default browser.');
  end;
  if Opened then Exit;
  if ShellExecAsOriginalUser('open', VjsterStoreUrl, '', '', SW_SHOWNORMAL, ewNoWait, Code) then
    Log('VJSTER-STORE: opened the Chrome Web Store page in the default browser.')
  else
  begin
    Log('VJSTER-STORE: could not open the browser: ' + SysErrorMessage(Code));
    SuppressibleMsgBox(FmtMessage(CustomMessage('VjsterOpenFailed'), [VjsterStoreUrl]), mbError, MB_OK, IDOK);
  end;
end;

{ Finish was clicked: "Add VJster to Chrome" ticked writes Chrome's entry (when the plan says so) and opens the store
  page; unticked does neither. Both ways at once is the owner's decision; it means a copy added from that store page
  is tied to the entry by Chrome from its next start (the entry outranks a store install), so the uninstaller's
  "Also remove VJster from Chrome" also removes that copy, and says so. To be checked in a real Chrome in the owner's
  hand test (installer\README.md, "Not verified yet"). }
procedure FinishVjster();
begin
  { Only a person's Finish: a silent run never opens a browser (Inno Setup steps through the pages in a silent run
    too, and a browser started by setup became a child that kept scripted runs waiting: CI, 2026-11-29). A silent
    run's Chrome entry is written at ssPostInstall by the vjsterchrome task. }
  if WizardSilent() then
  begin
    Log('VJSTER-STORE: a silent run opens no browser.');
    Exit;
  end;
  if (VjsterBox = nil) or not VjsterBox.Visible then Exit;
  if VjsterBox.Checked then
  begin
    { The same ownership record as a silent run: if this run installed nothing else, RecordUntouched wrote no part
      values; with Chrome's entry written it now does (else the next run would take the suite for one that kept no
      record, and the uninstaller would not know who installed what). }
    if ApplyChromeEntry() and not RecordHasParts() then RecordUntouched();
    { Windows restarts right after Finish: no browser now (it would be cut off); Chrome's entry, when written, still
      offers VJster when Chrome next starts. }
    if WizardForm.YesRadio.Visible and WizardForm.YesRadio.Checked then
      Log('VJSTER-STORE: Windows restarts now, so the store page is not opened.')
    else
      OpenVjsterStore();
  end
  else
    Log('VJSTER-STORE: Add VJster to Chrome was not ticked: no store page, and nothing written for Chrome.');
end;

{ The help home in setup's language (the help's language codes). }
function HelpUrl(): String;
var
  Code: String;
begin
  Code := ActiveLanguage();
  if Code = 'ptbr' then Code := 'pt-BR'
  else if Code = 'zhcn' then Code := 'zh-CN'
  else if Code = 'zhtw' then Code := 'zh-TW';
  Result := HelpSite + Code + '/index.html';
end;

procedure HelpLinkClick(Sender: TObject; const Link: string; LinkType: TSysLinkType);
var
  Code: Integer;
begin
  if ShellExecAsOriginalUser('open', HelpUrl(), '', '', SW_SHOWNORMAL, ewNoWait, Code) then
    Log('HELP: opened ' + HelpUrl())
  else
  begin
    Log('HELP: could not open the browser: ' + SysErrorMessage(Code));
    SuppressibleMsgBox(FmtMessage(CustomMessage('VjsterOpenFailed'), [HelpUrl()]), mbError, MB_OK, IDOK);
  end;
end;

procedure VjsterBoxClick(Sender: TObject);
begin
  VjsterNoteLabel.Enabled := VjsterBox.Checked;
  if VjsterBox.Enabled then VjsterWanted := VjsterBox.Checked;
end;

{ The restart question's answer, when Finish would add nothing while Windows restarts now (no Chrome entry to offer
  VJster after the restart: only Edge, no browser, a policy, VJster already there for someone, an entry that is not
  setup's): "Yes, restart now" leaves the VJster tick off and greyed; "No, I will restart later" gives it back as it
  was (then Finish opens the store page). }
procedure RestartAnswerClick(Sender: TObject);
begin
  if (VjsterBox = nil) or not VjsterBox.Visible or VjsterChromeWillOffer then Exit;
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

{ "Things to tidy up (N)": a small window with the tidy-ups, one per line, and OK. }
procedure TidyButtonClick(Sender: TObject);
var
  Form: TSetupForm;
  Intro: TNewStaticText;
  Memo: TNewMemo;
  OkButton: TNewButton;
  Margin, FormWidth, W: Integer;
  Text: String;
begin
  Margin := ScaleX(12);
  FormWidth := ScaleX(480);
  if (GetSystemMetrics(16) > ScaleX(300)) and (FormWidth > GetSystemMetrics(16) - ScaleX(24)) then
    FormWidth := GetSystemMetrics(16) - ScaleX(24);
  Form := CreateCustomForm(FormWidth, ScaleY(280), True, True);
  try
    Form.Width := Form.Width - (Form.ClientWidth - FormWidth);
    Form.Height := Form.Height - (Form.ClientHeight - ScaleY(280));
    Form.Caption := FmtMessage(CustomMessage('TidyButton'), [IntToStr(GetArrayLength(TidyTexts))]);
    Intro := TNewStaticText.Create(Form);
    Intro.Parent := Form;
    Intro.Left := Margin;
    Intro.Top := ScaleY(12);
    Intro.AutoSize := False;
    Intro.WordWrap := True;
    Intro.Width := Form.ClientWidth - 2 * Margin;
    Intro.Caption := CustomMessage('TidyIntro');
    Intro.AdjustHeight;
    OkButton := TNewButton.Create(Form);
    OkButton.Parent := Form;
    OkButton.Caption := SetupMessage(msgButtonOK);
    OkButton.ModalResult := mrOk;
    OkButton.Default := True;
    OkButton.Cancel := True;
    W := Form.CalculateButtonWidth([OkButton.Caption]);
    OkButton.Width := W;
    OkButton.Height := ScaleY(23);
    OkButton.Left := Form.ClientWidth - Margin - W;
    OkButton.Top := Form.ClientHeight - ScaleY(12) - OkButton.Height;
    Memo := TNewMemo.Create(Form);
    Memo.Parent := Form;
    Memo.Left := Margin;
    Memo.Top := Intro.Top + Intro.Height + ScaleY(8);
    Memo.Width := Form.ClientWidth - 2 * Margin;
    Memo.Height := OkButton.Top - ScaleY(8) - Memo.Top;
    Memo.ReadOnly := True;
    Memo.WordWrap := True;
    Memo.ScrollBars := ssVertical;
    Memo.WantReturns := False;
    { A blank line between tidy-ups here: each is a few sentences with its own steps. }
    Text := RenderLines(TidyTexts);
    StringChangeEx(Text, #13#10 + '• ', #13#10#13#10 + '• ', True);
    Memo.Text := Text;
    Form.FlipAndCenterIfNeeded(True, WizardForm, False);
    Form.ActiveControl := OkButton;
    Log('TIDY: the tidy-up window was opened (' + IntToStr(GetArrayLength(TidyTexts)) + ').');
    Form.ShowModal();
  finally
    Form.Free;
  end;
end;

{ The last page: the result in a box that can be focused and scrolled, then, in a fixed area at the bottom with at
  least ScaleY(18) of space above it (hand test finding 21: the tick box right under the list got clicked by
  mistake), the tick box that opens Fadester Companion (or the restart question), "Add VJster to Chrome" (or "to Edge"
  when Edge is the only one) with what it does, and the row with "Things to tidy up (N)" (only when there is
  something) and the Help link. Laid out from the bottom up, so the bottom row always fits inside the page (ScaleY(10)
  above its footer rule) whatever the language and display scaling; the box gets what is left. When that is too
  little, step by step: the line about Chrome's offer goes, then the whole VJster note (the tick box stays), then the
  gaps get smaller; a box that still cannot have ScaleY(24) is hidden rather than drawn over anything. }
procedure ShowFinishedPage();
var
  Page: TNewNotebookPage;
  Gap, Top, Left, Width, MemoHeight, Y, Shift, ButtonHeight, Indent, Pass: Integer;
  Finish, NoteText, Why, Caption: String;
  Plan: Integer;
  EdgeOnly, ChromeLine, NoteShown, Restart: Boolean;
begin
  { Only with a person at the screen: a silent run shows no last page. }
  if WizardSilent() then Exit;
  Page := WizardForm.FinishedPage;
  ButtonHeight := ScaleY(23);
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
    VjsterBox := TNewCheckBox.Create(WizardForm);
    VjsterBox.Parent := Page;
    if EdgeOnly then VjsterBox.Caption := CustomMessage('VjsterTickEdge') else VjsterBox.Caption := CustomMessage('VjsterTick');
    VjsterBox.OnClick := @VjsterBoxClick;
    VjsterNoteLabel := TNewStaticText.Create(WizardForm);
    VjsterNoteLabel.Parent := Page;
    VjsterNoteLabel.AutoSize := False;
    VjsterNoteLabel.WordWrap := True;
    TidyButton := TNewButton.Create(WizardForm);
    TidyButton.Parent := Page;
    TidyButton.OnClick := @TidyButtonClick;
    HelpLabel := TNewLinkLabel.Create(WizardForm);
    HelpLabel.Parent := Page;
    HelpLabel.AutoSize := True;
    HelpLabel.Caption := '<a id="help">' + CustomMessage('HelpLink') + '</a>';
    HelpLabel.UseVisualStyle := HighContrastActive;
    HelpLabel.OnLinkClick := @HelpLinkClick;
    { Ticked when Chrome or Edge is found and a silent-run switch did not turn it off; untick to skip both. }
    VjsterBox.Checked := (ChromePresent() or EdgePresent()) and WizardIsTaskSelected('vjsterchrome');
    Log('VJSTER-STORE: Add VJster to Chrome starts ' + YesNo(VjsterBox.Checked) + ' (Chrome ' + YesNo(ChromePresent()) + ', Edge ' + YesNo(EdgePresent()) + ').');
  end;
  SummaryMemo.Text := SummaryText;
  SummaryMemo.Visible := True;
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
  { Said only when Chrome's entry will really be written (or is there from an earlier run). }
  Plan := ChromeEntryPlan(Why);
  { Never promise Chrome when Chrome is not installed (an entry recorded before Chrome was removed still plans 1). }
  ChromeLine := ChromePresent() and (Plan <= 1);
  VjsterChromeWillOffer := ChromeLine;
  NoteShown := VjsterBox.Visible;
  VjsterNoteLabel.Enabled := VjsterBox.Checked;
  TidyButton.Visible := GetArrayLength(TidyTexts) > 0;
  TidyButton.Caption := FmtMessage(CustomMessage('TidyButton'), [IntToStr(GetArrayLength(TidyTexts))]);
  if WizardForm.RunList.Visible then
    WizardForm.RunList.Height := WizardForm.RunList.Items.Count * ScaleY(20) + ScaleY(4);
  Top := WizardForm.FinishedLabel.Top + WizardForm.FinishedLabel.Height + ScaleY(8);

  for Pass := 1 to 5 do
  begin
    { Pass 1 all of it, 2 without the Chrome-offer line, 3 a one-line short note, 4 without the note, 5 with smaller
      gaps. }
    if Pass = 2 then ChromeLine := False;
    if Pass = 4 then NoteShown := False;
    if Pass = 5 then Gap := ScaleY(4) else Gap := ScaleY(8);
    { What Finish does: with Windows restarting now, it opens no browser (FinishVjster); the note says how to get the
      page now (choose "No, I will restart later") and that Chrome offers VJster after the restart. }
    if Restart then
    begin
      if EdgeOnly then NoteText := FmtMessage(CustomMessage('VjsterRestartEdge'), [ButtonName(SetupMessage(msgNoRadio)), Finish])
      else NoteText := FmtMessage(CustomMessage('VjsterRestartNote'), [ButtonName(SetupMessage(msgNoRadio)), Finish]);
      if ChromeLine then NoteText := NoteText + ' ' + CustomMessage('VjsterRestartChrome');
    end
    else
    begin
      if EdgeOnly then NoteText := FmtMessage(CustomMessage('VjsterTickNoteEdge'), [Finish])
      else NoteText := FmtMessage(CustomMessage('VjsterTickNote'), [Finish]);
      if ChromeLine then NoteText := NoteText + ' ' + CustomMessage('VjsterChromeNote');
    end;
    if Pass >= 3 then
    begin
      if Restart then NoteText := FmtMessage(CustomMessage('VjsterShortRestart'), [ButtonName(SetupMessage(msgNoRadio))])
      else if EdgeOnly then NoteText := FmtMessage(CustomMessage('VjsterShortNoteEdge'), [Finish])
      else NoteText := FmtMessage(CustomMessage('VjsterShortNote'), [Finish]);
    end;
    VjsterNoteLabel.Caption := NoteText;
    VjsterNoteLabel.Width := Width - Indent;
    VjsterNoteLabel.AdjustHeight;
    VjsterNoteLabel.Visible := NoteShown;

    { From the bottom up: the row with the tidy-up button and Help, ScaleY(10) above the footer rule. }
    Y := Page.Height - ScaleY(10) - ButtonHeight;
    TidyButton.Height := ButtonHeight;
    TidyButton.Width := WizardForm.CalculateButtonWidth([TidyButton.Caption]) + ScaleX(16);
    if TidyButton.Width > Width div 2 then TidyButton.Width := Width div 2;
    TidyButton.Left := Left;
    TidyButton.Top := Y;
    if TidyButton.Visible then HelpLabel.Left := Left + TidyButton.Width + ScaleX(16) else HelpLabel.Left := Left;
    HelpLabel.Top := Y + (ButtonHeight - HelpLabel.Height) div 2;
    Y := Y - Gap;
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
    if Restart then
    begin
      { The two answers right under each other in the last pass. }
      if Pass = 5 then WizardForm.NoRadio.Top := WizardForm.YesRadio.Top + WizardForm.YesRadio.Height + ScaleY(2);
      Shift := Y - (WizardForm.NoRadio.Top + WizardForm.NoRadio.Height);
      WizardForm.YesRadio.Top := WizardForm.YesRadio.Top + Shift;
      WizardForm.NoRadio.Top := WizardForm.NoRadio.Top + Shift;
      Y := WizardForm.YesRadio.Top - Gap;
    end;
    if WizardForm.RunList.Visible then
    begin
      if Pass = 5 then WizardForm.RunList.Height := WizardForm.RunList.Items.Count * ScaleY(18) + ScaleY(2);
      WizardForm.RunList.Top := Y - WizardForm.RunList.Height;
      Y := WizardForm.RunList.Top;
    end;
    { At least ScaleY(18) between the box and the first tick box under it (ScaleY(8) in the last pass). }
    if Pass = 5 then MemoHeight := Y - ScaleY(8) - Top else MemoHeight := Y - ScaleY(18) - Top;
    if MemoHeight >= ScaleY(40) then Break;
    Log('FINISHED-PAGE: little room (pass ' + IntToStr(Pass) + ').');
  end;
  { Windows restarting now and no Chrome entry to offer VJster afterwards: Finish would add nothing, so the tick
    follows the answer: off with "Yes, restart now", back as it was with "No, I will restart later". }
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

{ The uninstaller talks to a person: started from Installed apps (/SILENT /FADESTERUI, no /VERYSILENT and no
  /SUPPRESSMSGBOXES), or started by hand with no switches (then Inno Setup's own two boxes show as well). }
function UninstallInteractive(): Boolean;
begin
  Result := (not UninstallSilent()) or
            (SwitchGiven('/FADESTERUI') and not SwitchGiven('/VERYSILENT') and not SwitchGiven('/SUPPRESSMSGBOXES'));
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

procedure LoadUninstallPlan();
var
  P: Integer;
  Version, Exe, AppPath, Owner, Recorded, Folder, Token: String;
  CompanionGoes: Boolean;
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
    UOwner[P] := Owner;
    UInstalled[P] := UninstallEntry(ProductAppId(P), Version, Exe, AppPath);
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
      UOpenDeck := Recorded
    else
      Log('UNINSTALL-PLAN: the recorded OpenDeck copy is not removed (moved, gone, replaced or not where the record says): ' + Recorded);
  end;
  UOpenDeckSelected := UOpenDeck <> '';
  Log('UNINSTALL-PLAN: OpenDeck copy ' + YesNo(UOpenDeckSelected) + ' ' + UOpenDeck);
  { Chrome's entry for VJster: only the one this setup wrote (the record says so, and it still says what setup wrote).
    It stays unless asked: removing it makes Chrome remove VJster at its next start, also a copy added from the store
    after the entry was written (Chrome ties that copy to the entry). The window's line starts unticked and is shown
    whenever this setup wrote the entry; a quiet uninstall removes it only with /REMOVEVJSTERCHROME. Never removed
    because no VJster was found: Chrome's profiles can be elsewhere (--user-data-dir, the UserDataDir policy), where
    setup does not look (Codex QA 2026-11-29). }
  UChromeOwned := RecordSays('ChromeEntry', 'yes') and ChromeEntryIsOurs();
#ifdef BREAK_CHROMEOWNER_GUARD
  UChromeOwned := RegKeyExists(HKLM32, ChromeExtKey);
#endif
  UChromeSelected := UChromeOwned and not UninstallInteractive() and SwitchGiven('/REMOVEVJSTERCHROME');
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
  if UChromeOwned and not UChromeSelected and not UninstallInteractive() then
    Log('UNINSTALL-PLAN: a quiet uninstall keeps Chrome''s entry for VJster unless /REMOVEVJSTERCHROME is given (VJster can be in a Chrome profile setup does not look in).');
  Log('UNINSTALL-PLAN: Chrome entry for VJster this setup''s ' + YesNo(UChromeOwned) + ', remove ' + YesNo(UChromeSelected) + ', VJster in Chrome ' + YesNo(UChromeInChrome));
  { Fadester Companion's settings: offered only with the window on screen, only for the recorded person, only when
    the Companion goes (or is gone) and no Store edition of it uses them. }
  USettingsFolder := '';
  if URecordLocalAppData <> '' then USettingsFolder := URecordLocalAppData + '\FadesterTourBox';
  CompanionGoes := USelected[PCo] or not UInstalled[PCo];
  USettingsOffered := UninstallInteractive() and (USettingsFolder <> '') and DirExists(USettingsFolder) and
                      (URecordSid <> '') and RegKeyExists(HKEY_USERS, URecordSid) and
                      not StorePackageUnder(HKEY_USERS, URecordSid + '\') and CompanionGoes;
  USettingsSelected := False;
end;

procedure UninstallListClick(Sender: TObject);
var
  I: Integer;
  CompanionGoes: Boolean;
begin
  if (USettingsBox = nil) or (UList = nil) then Exit;
  CompanionGoes := not UInstalled[PCo];
  for I := 0 to UList.Items.Count - 1 do
    if (URowKind[I] = PCo) and UList.Checked[I] then CompanionGoes := True;
  USettingsBox.Enabled := CompanionGoes;
  if not CompanionGoes then USettingsBox.Checked := False;
end;

{ The interactive list: the one question. False when the person cancels: nothing is removed then. Its height follows
  its content (long texts in some languages), and the settings line wraps under its tick box. }
function ShowUninstallChoices(): Boolean;
var
  Form: TSetupForm;
  Intro, PathLabel, ChromeLabel: TNewStaticText;
  OkButton, CancelButton: TNewButton;
  P, Rows, I, W, Y, Margin, Needed, Fits, Shrink, FormWidth, ButtonTop: Integer;
  Caption: String;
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
    UList.OnClickCheck := @UninstallListClick;
    { "Also remove VJster from Chrome", unticked, whenever this setup wrote Chrome's entry (also when no VJster was
      found: it may be in a Chrome profile setup does not look in); what it does wraps under it, so it never surprises
      anyone. }
    UChromeBox := nil;
    ChromeLabel := nil;
    if UChromeOwned then
    begin
      UChromeBox := TNewCheckBox.Create(Form);
      UChromeBox.Parent := Form;
      UChromeBox.Left := Margin;
      UChromeBox.Top := Y;
      UChromeBox.Width := Form.ClientWidth - 2 * Margin;
      UChromeBox.Height := ScaleY(17);
      UChromeBox.Caption := CustomMessage('UninstVjster');
      UChromeBox.Checked := False;
      ChromeLabel := TNewStaticText.Create(Form);
      ChromeLabel.Parent := Form;
      ChromeLabel.Left := Margin + ScaleX(18);
      ChromeLabel.Top := Y + ScaleY(20);
      ChromeLabel.AutoSize := False;
      ChromeLabel.WordWrap := True;
      ChromeLabel.Width := Form.ClientWidth - 2 * Margin - ScaleX(18);
      ChromeLabel.Caption := CustomMessage('UninstVjsterWhat');
      ChromeLabel.AdjustHeight;
      Y := ChromeLabel.Top + ChromeLabel.Height + ScaleY(8);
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
      USettingsBox.Checked := False;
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
      UninstallListClick(nil);
    end;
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
        if UChromeBox <> nil then
        begin
          UChromeBox.Top := UChromeBox.Top - Shrink;
          ChromeLabel.Top := ChromeLabel.Top - Shrink;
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
    Form.Free;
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
  OpenDeckHolds := UOpenDeckSelected and ProcessRunning('opendeck.exe');
#else
  OpenDeckHolds := False;
#endif
  if ObsHolds then
  begin
    Log('UNINSTALL-OBS-RUNNING: nothing was removed.');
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
    if not ShowUninstallChoices() then
    begin
      Result := False;
      Exit;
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

procedure CurUninstallStepChanged(CurUninstallStep: TUninstallStep);
var
  P: Integer;
  Kept, Orphans, Final: String;
begin
  if CurUninstallStep = usUninstall then
  begin
    URemoved := '';
    { The Companion first: if it cannot be closed, nothing else is removed yet. }
    RemovePart(PCo);
    RemovePart(PMf);
    RemovePart(PPl);
    if UOpenDeckSelected and (UOpenDeck <> '') then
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
    if USettingsSelected and (USettingsFolder <> '') and DirExists(USettingsFolder) then
    begin
      if DelTree(USettingsFolder, True, True, True) then Log('UNINSTALLED: Fadester Companion settings, ' + USettingsFolder)
      else Log('UNINSTALL: could not remove ' + USettingsFolder);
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
    { Said plainly either way: what happens to VJster in Chrome. Removed when asked: said always, since VJster can be
      in a Chrome profile setup does not look in (--user-data-dir). Kept: said only when VJster was found (or may be,
      the UserDataDir policy). }
    if UChromeRemoved then Final := Final + #13#10#13#10 + CustomMessage('UninstVjsterGone')
    else if UChromeOwned and not UChromeRemoved and UChromeInChrome then Final := Final + #13#10#13#10 + CustomMessage('UninstVjsterKept');
    Final := Final + Orphans;
    if (USettingsFolder <> '') and DirExists(USettingsFolder) then
      Final := Final + #13#10#13#10 + FmtMessage(CustomMessage('UninstSettingsKept'), [USettingsFolder]);
    if ULeftFolders <> '' then Final := Final + #13#10#13#10 + ULeftFolders;
    if UNeedRestart then Final := Final + #13#10#13#10 + CustomMessage('UninstRestartNote');
    { Started from Installed apps (/SILENT /FADESTERUI) Inno Setup says nothing at the end: this note says it was
      removed. Started by hand, Inno Setup's own box says that. }
    if UninstallSilent() then Final := FmtMessage(SetupMessage(msgUninstalledAll), ['Fadester Suite']) + #13#10#13#10 + Final;
    Final := TrimText(Final);
    Log('UNINSTALL-SUMMARY: removed ' + TrimText(URemoved) + '; kept ' + Kept + '.');
    if UninstallInteractive() and (Final <> '') then MsgBox(Final, mbInformation, MB_OK);
  end;
end;

function UninstallNeedRestart(): Boolean;
begin
  Result := UNeedRestart;
end;
