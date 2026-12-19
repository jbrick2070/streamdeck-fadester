# Fadester Companion: Windows and Mac parity

This page lists what the Fadester Companion window offers on each operating system. Each difference is marked as either **intentional** (the hardware or the OS requires it) or a **gap** (it could match, but does not yet).

On Mac, install Fadester Companion from the [signed and notarized Fadester Suite](https://github.com/jbrick2070/streamdeck-fadester/releases/latest) for Apple silicon and Intel. The Mac App Store edition packages Companion alone. Release CI builds and self-tests both Mac architectures. See [Mac setup and keyboard controls](../tourbox/MACOS.md).

Sources: `tourbox/panel/FadesterTourBox.cs` and `ShowMe.cs` (Windows), `tourbox/macos/panel/Panel.swift`, `Model.swift` and `ShowMe.swift` (Mac).

## Release files

| | Windows | Mac | Status |
| --- | --- | --- | --- |
| Release file | Fadester Companion ZIP, Microsoft Store package, and Fadester Suite Setup | Fadester Suite DMG. The separate Mac App Store edition contains Companion. | Both suites let you select Companion. |
| Help and presets | Offline help and TourBox presets in 13 languages, game-controller map, rehearsal notes and license | Offline help and TourBox presets in 13 languages. The downloaded app includes the Mac shortcuts and T-bar helpers. | The Mac app supports global keyboard shortcuts and TourBox. |
| Signing | The Microsoft Store signs its package. The standalone ZIP is unsigned. | The Suite DMG is signed and notarized. The Mac App Store edition is signed for that channel. | Signing varies by distribution channel. |

## Window layout

| Part | Windows | Mac | Status |
| --- | --- | --- | --- |
| Version | In the main window's title and header, in the title of every Show-me, import-guide and feedback window, and at the foot of every offline help page | Same, and in **Fadester Companion → About Fadester Companion** | Same |
| Header | Title, version, **Help** (top right) and live status line (two lines, the whole text as a tooltip) | Title, app icon, version, **Help** (top right) and live status line (two lines, the whole text as a tooltip) | Same |
| Status line and OBS | One rule (Readiness.ObsProblemShown, ObsHeadline, HeadlineDue) for the line, the OBS light and the port and password fields, on every update: OBS closed says **OBS isn't running. Click Open OBS below.** (also at launch, after a failed look for OBS and over the controls' own `Offline:` lines); for the first 20 s after OBS opens it is waiting for OBS; the WebSocket steps only with OBS open past those 20 s and not answering; a refused password keeps its steps. Retry lines and the controls' start-up lines (also the VJster port left to Stream Deck) go to **Activity** while that sentence is up, and while quitting; once OBS is connected the controls' start reads **Connected to OBS. The controls are on.** Another message holds the line 8 s, a click that did not work 30 s; quitting and an unreadable `config.json` keep theirs. At launch the OBS port is read from OBS before the controls start | The same rule and words (Readiness.obsProblemShown, obsHeadline, headlineDue and the HeaderRule value Panel keeps; the same 20 s, 8 s and 30 s), driven from refreshIndicators, with the same sequence in its `--self-test`. The host's `OFFLINE:` lines keep "no answer", so WebSocket steps show with OBS open and the host running too; a scan with OBS closed never shows a WebSocket or password message; the automatic looks for OBS keep the current problem until one succeeds or finds another, and only a scan someone clicked says Reading…; Try again starts the controls for VJster also without a saved password. The setup diagram's OBS box says connecting (no Show me) while OBS starts | Same |
| Readiness lights | OBS, Controller, VJster, Controls | OBS, Controller, VJster, Controls | Same. The **Controller** light names the controller that works: TourBox, game controller (Windows only), MIDI controller by name, Stream Deck or OpenDeck (*active*), or *Controllers: N active*. Grey *Controller: none*; amber only when something needs fixing. Clicking its words opens Setup at **2 Choose your controller**. MIDI, Stream Deck and OpenDeck need Midi Fadester 1.9.1 or later in OBS. On Windows a closed or missing TourBox Console shows grey instead of amber while the game controller is in use. |
| OBS light | Red **Open OBS**; amber Studio Mode with **Turn on**; amber server or password with **Show me** | Same | Same |
| TourBox on the Controller light | The TourBox states show on the **Controller** light: grey **TourBox: not in use** with no button until TourBox is used here (Console installed or running, the Fadester preset in Console, or **Import into TourBox Console** clicked; Console's factory presets left after an uninstall do not count); then green only when Console holds the preset; amber **preset not imported** with **Import**; amber **old preset**. TourBox Console installed without a TourBox still counts | The same, with the preset saved for import as the Mac's sign of choice; the setup diagram's TourBox box is neutral too (no Save .tb or Download, one **Guide** button) | Same |
| VJster light | Grey until a video was connected once on this computer, then amber when none is connected. Grey **on your Stream Deck** when the suite's own Stream Deck or OpenDeck plugin holds the VJster port; red **port in use** only for another program | Same | Same. The Mac setup diagram still draws the VJster link red while the port is held |
| Controls light | **Start**, **Try again**, or **Stop** when on | The same, plus **Controls: starting…** and **Accessibility: needed** with **Grant…** | **Intentional**: the Mac host has a starting state and needs Accessibility |
| Amber reminder strip | OBS hidden, or OBS not in front while TourBox Console runs, with a **Bring OBS to Front** button | Same, plus the Accessibility reminder before Start | Same. **Intentional**: Accessibility is a macOS permission. |
| Tabs | Setup, Assignments, Game controller, Control map, Activity (native tabs) | Setup, Assignments, Control map, Activity (segmented control) | **Intentional**: the game controller is Windows only (XInput), and each system uses its own page control |
| Footer buttons | **Start** / **Stop** (red while on), Save assignments, Show / hide feedback (Open settings only when `config.json` cannot be read) | Same three buttons | Same |
| First run | The controls start by themselves | The controls start by themselves once Accessibility is granted | **Intentional**: no system prompt at launch on the Mac |
| Open when I sign in | A tick box under the buttons, off until ticked. ZIP and installer: one value under the user's `Run` key; Store: the package's start-up task (`uap5:StartupTask`, `Enabled="false"`). The box shows what Windows reports; when Windows has it switched off it opens Settings → Apps → Startup, and when Windows or the organisation set it by policy the box is greyed and a line under it says so. The installer's uninstall removes the value | The same tick box, worded **Open at Login** as macOS words it, on macOS 13 and later: the app registers itself as a login item (`SMAppService.mainApp`, no helper, entitlement or signing secret). When macOS wants approval it opens Login Items. Not shown on macOS 12 | Same. The Store task and the Mac login item were built without a run: check them by hand. An ad-hoc signed Mac app may have to be ticked again after an update |
| Closing the window | With the controls on it hides to the notification area (icon beside the clock: Open, Start / Stop, Help, Quit) | With the controls on it hides; the menu-bar icon (top right) has Open, Start / Stop, Help, Quit, and the Dock icon reopens the window | Same behaviour, each system's own place |
| Note under the footer | Says where the icon is and how to quit | The same, in the Mac's words | Same |
| App menus | None (a Windows window has none) | Fadester Companion (About, Hide, Quit), Edit (Undo, Redo, Cut, Copy, Paste, Select All), Window, Help (Help, Command-?) | **Intentional** |
| Panel languages | 13 (the Windows display language, or `--language`) | The same 13, from the same catalog (the Mac's first preferred language, or `--language`) | Same. See [Panel languages](#panel-languages). |
| Feedback window | Last action and the Visual Sidechain meter line | Last action and the Visual Sidechain meter line | Same |
| Help | The header's **Help**, the tray menu's **Help** and **F1** open the help home's start page in the panel's language (`help/<locale>/index.html`, else English, else the web; `PanelText.HelpTarget` names it) | The header's **Help**, the menu-bar icon's **Help** and **Help → Help** (Command-?) open the same page from the app (`RuntimePaths.help` names it) | Same. One source, `docs/help-src` (`scripts/help/build-help.ts`); the Mac copy leaves out the Windows-only parts (the Xbox controller page). |
| Light and dark | Dark when Windows is in dark app mode, read when the panel opens (`--theme dark` or `--theme light` chooses by hand). The header, the blue and red buttons and the feedback window are the same in both; the Show-me guide windows stay light. Spin-box arrows and check-box squares keep Windows' light drawing. | Follows the Mac's Appearance setting, also while open. The setup diagram and the Show-me guide windows stay light | Same rule. Written for the Mac without a build: check it on a real Mac |
| Scaled screens | Sharp text (GDI scaling); the layout is the 100 % one | Retina native | **Intentional** |
| Window size | 780 × 700, never larger than the screen | 920 × 856, never larger than the screen | Same rule. The Mac window is larger because of its setup diagram |

## Setup tab

| Step | Windows | Mac | Status |
| --- | --- | --- | --- |
| 1 Connect to OBS | Port and password filled in from OBS (a typed port is kept), Read scenes and inputs, Program/Preview summary, Visual Sidechain meter line | Same | Same |
| Setup diagram | None | **How everything connects** section at the top of Setup; it folds once OBS has connected (**Show** brings it back) | **Gap** on Windows |
| Thin lines between steps | Present | Present | Same |
| 2 Controller | "Choose your controller": game controller (Easy mode), TourBox, then **Stream Deck, OpenDeck or MIDI** (a Help picture for each, opening its plugin's page). TourBox: **Import into TourBox Console** copies the preset path, opens Console and opens the **Show me where to click** guide (also its own button) | "Choose your controller": TourBox, then the same **Stream Deck, OpenDeck or MIDI** pictures. TourBox: **Import into TourBox Console** saves the `.tb` to Downloads without a save window, copies its path, opens Console and opens the **Show me where to click** guide (also its own button); under **Details**, **Download TourBox Console…** and **TourBox Preset Square…** | Same button and guide. **Intentional**: the game controller is Windows only; the Mac's `.tb` is inside the app, so it is first saved to Downloads (a copy already there is used; a different file of that name is never replaced, the preset then gets the next number, and the Setup page, the guide window and its animation name the file that was written; the save window is the fallback when Downloads cannot be written). **Gap**: the two download links are Mac only |
| macOS Accessibility | Not applicable | Grant Accessibility, native helper window, status | **Intentional** (macOS permission) |
| 3 Try Preview | Present | Present | Same |
| Assigning inputs | No heading of its own: one sentence under step 3 with an **Assignments** button | Same | Same |
| Optional sections | Whole mix, then VJster, each one line with its state and **Show** / **Hide** | Same | Same |
| Optional: VJster | Enable, port, extension ID, Target, OBS video URL / ID, Copy OBS Browser Source URL | Same fields | Same |
| Optional: Whole mix | Enable, **Use only Stream Deck, OpenDeck or MIDI**, step (dB), fade (ms) | Same | Same. The Mac runs `FadesterMacHost --run --mix-only`: no shortcut helper, native T-bar, Accessibility or VJster. |
| Number fields | Spin boxes | Plain fields, with "Enter a valid number" | **Gap** |
| An empty choice | **Unassigned**, and **Unavailable: name** for a saved source OBS no longer has | Same | Same |

## While the controls run

| | Windows | Mac | Status |
| --- | --- | --- | --- |
| Status when on | "The controls are on. TourBox shortcuts: N." then "Connected to OBS at 127.0.0.1:4455." | "Connected to OBS. The controls are on." | Near enough. **Gap**: the Windows lines come from the controls in English |
| Words | The controls are **on** or **off**; the app is **Fadester Companion** | Same: no "armed", "disarmed", "host" or "panel" in a message | Same |
| Activity lines | The bridge's sentences | The host's own lines (`READY 1`, `RESULT fader.back: …`, `T-BAR: …`) | **Gap**: the Mac shows protocol lines; the status line above them is in words |
| Cut | Returns as soon as Program shows the scene; the transition goes back about 1.5 s later | Puts the transition back inside the cut, and looks again 1.5 s later | **Gap** (speed only): the Mac holds other input for about a second after a cut |
| T-bar cannot be read (Studio Mode off, OBS minimised or run as administrator, no Accessibility) | Only the T-bar waits; a held controller button sends OBS's own transition | Only the T-bar waits; the status line says why | Same rule |
| After a reconnect | A part-thrown T-bar is finished or returned by itself; the duck and an owed transition are carried | A part-thrown T-bar stays where it is and the next Dial turn, Fade, Cut or Cancel acts on it; the duck and an owed transition are carried | **Intentional**: the Mac host writes to OBS only on a fresh command |
| Stopping | Returns a T-bar it had part-thrown and puts a borrowed transition back | "Stopping the controls… No fade or volume reset is sent." | **Intentional**: the same rule |
| A refused OBS sign-in | Retried after 5 s, then twice as long each time up to a minute; Save tries at once | The same intervals | Same |

## Assignments, Control map, Activity

These match on both systems:
- **Assignments:** six sources, four Preview anchors, **Assign the first four OBS scenes**, Layer 1 and Layer 2 scene and source, and the five **Adjust the feel** values.
- **Control map:** the same table with category icons, in the panel's language.
- **Activity:** the same log. Neither panel logs the Visual Sidechain meter lines there.

## "Show me" windows

| Window | Windows | Mac |
| --- | --- | --- |
| OBS WebSocket server, password | Animation with OBS's labels in the panel's language | Same |
| Studio Mode | No window: the OBS light's **Turn on** button asks OBS | Same |
| VJster waiting for video, VJster port in use | Two-way card (Chrome or OBS page; quit Stream Deck or pick another port) | Same words |
| TourBox import | Animation: Import, paste the copied path, open, then select the preset (Auto Switch off) | Animation: Import, pick the file in the Finder dialog, open, then select the preset (Auto Switch off), with step buttons; once the preset is saved, a line under it gives the quicker way (⌘⇧G, ⌘V, Return: the path is copied) and says to pick the file by hand if the window does not accept it. ⌘⇧G is the standard shortcut of the macOS file window; whether TourBox Console's own window is that one was not checked on a Mac with Console, which is why every text names the other way too |

TourBox Console's own labels (Preset List, Import, Auto Switch) stay in English in both animations and texts, as Console shows them.

## Panel languages

The suite's 13 languages: English, German, Spanish, French, Italian, Japanese, Korean, Dutch, Brazilian Portuguese, Russian, Turkish, Simplified Chinese and Traditional Chinese. Portuguese (any region) opens Brazilian Portuguese.

Both panels use one catalog:
- `tourbox/panel/PanelText.cs` (English, Spanish, French, Simplified Chinese) and `PanelExtraText.cs` (German, Italian, Japanese, Korean, Russian, Traditional Chinese, Dutch, Brazilian Portuguese, Turkish) hold every string the Windows panel uses, including the ones both panels share.
- `tourbox/macos/panel/mac-strings.json` holds the Mac-only strings (Accessibility, the `.tb` save, the setup diagram, the menus, the Mac host's messages) in the same 13 languages.
- `node tourbox/macos/panel/make-strings.cjs` writes `tourbox/macos/panel/PanelStrings.swift`. `build.sh` and `tests/companion-mac-strings.test.ts` fail when that file is stale, when the Swift panel asks for a key the catalog lacks, or when a Mac-only string is unused. The Windows panel's self-test builds the real window in every language.
- `tourbox/presets/locales.json` holds the TourBox preset's labels in the twelve languages other than English; the help home's texts are `docs/help-src/locales/<language>.json`.

Written without a check against the programs themselves: the names of OBS's own menu items and buttons in Dutch, Brazilian Portuguese and Turkish (`obsUi…` and the sentences that quote them). Compare them with OBS in each language.

Fadester Suite Setup and the Fadester Companion installer open in the same 13 languages (`installer/lang/`, see `installer/README.md`).

Still English on both: the bridge's and the host's own Activity lines, and on the Mac the rare messages about a damaged settings file (`Settings` validation in `Model.swift`) and the T-bar helper's permission window.

No action is called "take" anywhere: the TourBox label is **Preview to Program**, and the texts say fade and cut. The action ids (`take`, `take.cut`) are protocol names and are unchanged. A preset imported before this change keeps its old label until it is imported again; its shortcuts are the same, so the old-preset warning does not appear on Windows. The Mac app compares the preset file itself and offers the updated one.

## Suggested follow-ups, in priority order

1. **Check the Mac app on a real Mac.** CI builds and self-tests it on both architectures; what is left needs a screen and hardware: open the installed Companion from the released Suite DMG, check the lights, the menu-bar icon, Command-V in the password field, the meter line, Stream Deck-only mode and a non-English language (`--language de`, `--language ja`, `--language tr`) on screen, grant Accessibility, and rehearse with a TourBox.
2. **Look at the dark appearance on screen.** Windows: the pictures from `--render FILE.png --theme dark` were checked for every tab; the window itself (title bar, scroll bars, an open drop-down list, the game controller table with its rows) was not. Mac: not built or seen. Still light in dark mode: the Show-me guide windows on both, the Mac setup diagram, and on Windows the spin-box arrows and check-box squares.
3. **Setup diagram on Windows** (or none on either: the lights say the same in less space; the owner's choice).
4. **The Mac's Activity lines in words**, as on Windows.
5. **Game controller on the Mac.** This would be a new feature (Apple's GameController framework), not a parity fix.

## The shorter Setup page

Built on both systems (UI review U3-05). Each numbered step is a short line and its button:
1. **Connect to OBS**: "Open OBS. Fadester Companion finds it and signs in by itself.", **Read scenes and inputs from OBS**, and under **Details** the long explanation, the OBS port and the OBS password.
2. **Controller**: the game controller's tick box (Windows; Easy mode and its explanation appear once it is ticked), the TourBox import buttons, and under **Details** the import's explanation. The Mac keeps its Accessibility part in view.
3. **Try Preview**: one sentence, **Details** for the long one, then the sentence about assignments with an **Assignments** button that opens that tab.
4. **All OBS mixer inputs** and **VJster** are one line each: the title, the state in a few words ("Off", "On", "On, Stream Deck only", "On, Chrome & OBS page, port 48150") and **Show** / **Hide**.

A closed part opens by itself, once per problem, when a light needs what is in it: the OBS part when OBS runs and refuses the sign-in or does not answer, the VJster part when its light is amber or red. A part the user closes again stays closed. Only the parts the user opened are remembered (per user: `folds.txt` beside `config.json` on Windows, the app's preferences on the Mac; not in the controls' settings), never one a light opened.

Not built: a compact view while the controls run. The lights with their **Stop** button stay above the tabs, and **Show / hide feedback** already gives the last action in a small window that stays on top.

Checked on Windows from pictures (`--render FILE.png --open` draws every part open) in English, German, Russian and Japanese, light and dark, at 100 %. To check on screen: 125 % and 150 % scaling, the keyboard's Tab order through the links, and the Mac page (compiled and self-tested, not seen).
