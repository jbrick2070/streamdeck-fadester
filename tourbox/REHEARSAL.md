# Fadester Companion with the TourBox · rehearsal and submission

## Historical evidence from November 4, 2026

The following results describe earlier Show and Tools release candidates. They establish the observed behavior of those builds. Verification of the single **OBS Fadester for TourBox** master preset is recorded separately below.

| Check | Evidence |
|---|---|
| Native files | Show: 32 shortcut assignments and one native preset switch. Tools: 22 and one. The generator decoded both files and compared them with the map, a known-good Console export, and the vendor switch encoding. There are 42 distinct Windows shortcuts shared across the two files. |
| Real TourBox Console | Console 5.12.1 imported each .tb as a new preset. Both linked to the installed OBS Studio alongside a pre-existing profile. The native editor displayed Show and Tools labels and the native Switch Preset action. |
| Actual OBS connection | The companion authenticated to OBS Studio 33.0.1 on localhost, discovered actual scenes/inputs, and read Preview and Program. The public package contains no password, scene collection or personal mappings. |
| Real mixer interruption | In an isolated OBS 33.0.1 instance, a second authenticated client moved a source to −30.125 dB during the companion’s duck. OBS emitted the actual input-volume event, the fade stopped, and later restore and undo left the new level alone. An already-dispatched write can still cross an exactly simultaneous external write. |
| Manual Studio Mode fader | A separate disposable OBS 33.0.1 instance with color sources exercised the shipping fader. A partial move held a blend, cancel restored the original, the outward rail took Preview, and a reverse throw returned to the first scene. The regular OBS collection was not used for those writes. |
| Windows input and error handling | The packaged listener registers global shortcuts, receives test messages on its own Windows thread, authenticates to a test OBS server, applies audio and scene actions, refuses to cue when Studio Mode is off, and releases shortcuts on quit. A competing listener and an occupied shortcut were tested separately. |
| Physical Show preset | On 2026-11-04 the operator recorded the hardware and OBS together. Console reactivated Show for OBS about 0:55 into the recording. The raised Knob changed the music level; the flat Dial completed three manual fades (about 1:08, 1:10 and 1:12); the notched Scroll changed only Preview (1:16–1:22). Duck and restore reached −12 dB and the previous −4.44 dB. The clip does not establish the model, every chord, or any Tools binding. |
| Cut followed by a manual fade | The physical rehearsal exposed a fault around 1:32: OBS selected Cut, but the companion reported selection had failed and the next manual fade was blocked. The corrected bridge passed this sequence in an isolated OBS 33.0.1 instance: Cut took the amber scene, Fade was restored, and the next dial sweep reached a half mix. For the next physical check, start on Fade with distinct scenes, press Top once, then turn the flat Dial into a partial mix. Confirm one cut, the selector back on Fade, and a visible blend. |
| Second physical Show run (RC2) | The flat Dial completed four manual fades at about 0:12, 0:22, 0:30 and 0:33. Three partial sweeps reversed back to their starting scene. The OBS slider handle stayed parked while the picture blended and the companion percentage changed. Scroll cued Preview without moving Program. Fine-Dial input registered, but both panes showed the same scene; the guard correctly declined a new fade. At 1:02 the readout showed the ordinary transition (Preview to Program) rather than Cut, so the physical Top → Dial sequence remains unverified. |

### Later checks of the earlier release candidates

On November 4, 2026 Jeffrey reported the repaired native white handle running smoothly on his hardware. With the shipping native helper, a separate OBS Studio 33.0.1 instance reached 512/1023 on the visible handle at half throw, parked at 0 on completion, and returned from Amber to Blue. Both complete throws used the default 20 steps. Cancel and a direct Cut followed by another half throw also passed; the Program scene screenshots matched the two expected solid colors. These checks did not use the regular show.

Console 5.12.1 imported the release candidate Show and Tools files through its preset-list importer, each with one success and zero failures. Its local import copies matched both original files byte for byte. Both native TourMenus retained nine entries, with the whole-mix shortcuts and human-readable descriptions. On the rehearsal machine these additional presets have the suffix “02”; the existing linked rehearsal presets were left intact.

In the private OBS 33.0.1 whole-mix fixture, a provider and independent authenticated client drove two unequal synthetic tones (440 and 880 Hz). Four actual MKV captures were decoded independently. On track 1 each tone measured −6.02 dB at half gain, zero at silence, and −0.03 dB relative to its own baseline after restore (AAC). A late-added source joined at silence. A renamed source restored by UUID; an externally moved muted input kept its new level and track-2-only routing. Run `python tourbox/tests/live-obs.py --mix --slot jg2ike1e` to repeat on the private test installation.

The same disposable OBS also loaded the candidate MIDI Fadester DLL. Driving its master slot through its own vendor API at 50% travel applied its cubic curve (0.125 gain, −18.1 dB), and the plugin reported the confirmed value via its native receipt endpoint. A duplicate acknowledgement was ignored, full travel restored both original levels, and disabling grouped control produced a decline without changing audio. No physical MIDI hardware was involved. Use `--midi-plugin PATH` with the private mix fixture to exercise this integration.

## Master preset verification — November 4, 2026

The current package imports one file, **OBS Fadester for TourBox.tb**, and uses the map entry **presets.master**. Tour and Side + Tour both open its menu. The earlier observations above precede this consolidation.

| Check | Evidence |
|---|---|
| Native master import | Before the VJ layout: TourBox Console 5.12.1 successfully imported **OBS Fadester for TourBox**. Read-only decoding of the imported records matched the generated source: 68 physical shortcut assignments, 47 unique shortcuts, two native menu openers, 22 menu entries and 16 HUD selections. Bare Side, Top, Tall and Short retained their native UP/release settings. The current preset (68 assignments, 67 shortcuts, 30 menu entries, 20 HUD selections) has not been decoded after import. |
| Candidate package | The local rc5 candidate built successfully and passed its automated package checks and Windows shortcut transport test. This checks the software path; it does not establish acceptance of every physical combination on the controller. |
| Guide | The generated single-preset guide passed syntax, link-target and label-coverage checks. Visual inspection confirmed the expanded control reference, menu and release-mode notes are readable without clipped rows. |

### Physical master rehearsal pending

The imported master and the expanded modifier combinations still need the following physical rehearsal. Import and software checks alone do not establish their hardware behavior.

Use two visually different scenes in Studio Mode, choose Fade and check that no broadcast is running. Select **OBS Fadester for TourBox**. Keep an eye on **Program** and listen to the assigned audio.

1. Turn Scroll: only Preview changes. Tap Scroll: the companion reports both names. Hold Side and turn Scroll: media steps, and the scene should not jump. If no media is assigned, the Activity message identifies the missing assignment.
2. Turn the flat Dial until the picture is half mixed. Stop, then press and turn for a finer adjustment. A bare tap should report position. **Side + Dial press** cancels and the original Program picture returns.
3. Complete a full throw. Preview goes to Program once only; extra ticks toward the same end must not cause another. Turn in the other direction to return. Try a separate automatic Preview to Program on Tall.
4. With YouTube playing in Chrome and the VJster extension installed, turn the raised Knob, then press and turn it: the video’s speed should move in 0.25 and 0.05 steps, and Activity should read each new speed back. Tap the Knob to play or pause; tap bare **Side** (release) to return to 1x; hold **Side** and press the raised Knob to toggle **Loop clip**. Hold Side and turn the flat Dial: only the assigned Music level should move; hold Tall and turn the Knob for Content. **Undo last audio change** in the Tour menu should undo a continuous level adjustment. Duck music, then restore to the level you started at.
5. Press Tour, scroll to **Check recording status**, and press Tall. Dismiss with Short. Repeat with Side + Tour and confirm the same menu and unchanged preset name.
6. Confirm the menu includes transition type and duration, overlay show/hide, mic mute, screenshot, recording chapter, replay and reconnect, media play/pause, the whole-mix level readout, video quality back to Auto and both blend modes back to Normal. Test only assigned sources and available recording/replay functions.
7. With Layer 1 and Layer 2 assigned, hold Top and turn the Knob, then Scroll, then the Dial: Layer 1’s blend mode, Layer 2’s blend mode and Layer 2’s opacity should change in OBS, and Activity should read each back. Release Top after each: Program must not cut (Top’s bare action is Cut on release; a Top hold that moved a rotary must not fire it). Remove Layer 2 from its scene and confirm Top + Dial refuses rather than changing anything. Press and turn Scroll: the video’s quality should step; Side + D-pad Up should read the video back. Close OBS: the Knob must still change the video’s speed.
8. With whole-mix control enabled for rehearsal, try Side + Knob down/up, read the level from Tour (Side + Knob press now loops or unloops the video), then choose the whole-mix fade and restore from Tour. Confirm the source levels in OBS and preserve any source adjusted manually.
9. Rehearse each new modifier with disposable scenes and audio. Side, Tall, Short and Top have bare actions set to native UP mode. First test a bare press/release, then hold each while turning every rotary according to the guide. Check that the held gesture performs only the selected operation throughout the hold and release. Pay particular attention to Tall and Top so an unintended Preview to Program or Cut is caught.
10. Check Side + Top screenshot, Side + Tall cancel, Side + Short Preview sync, Top + Tall chapter, Top + Short replay, Tall + Short soundcheck, Top + D-pad overlay/transition controls, and Side + C1/C2 whole-mix fade/restore. Recording and replay functions need their corresponding OBS outputs active. Record which gestures the tested model actually accepts.
11. With an OBS Playlister source assigned as Media, try Side + Scroll and Side + D-pad Left / Right for previous and next, Side + D-pad Down to restart, and play or pause from Tour.

These master modifier tests are pending. TourBox documents UP mode as executing the bare action on release and supporting combination use. That documentation and the native slot registry establish the intended configuration; the new physical gestures still need observation. [TourBox UP mode](https://www.tourboxtech.com/en/news/up-mode-and-rep-mode.html)

For the public entry, use GALLERY.txt, an accessible companion download, and the verified **OBS Fadester for TourBox.tb** file. Before submitting a new TourBox Preset Square entry, decode and rehearse the release preset on the chosen hardware model with **Auto Switch** off, explicitly recording **Side + raised Knob press** (Loop clip), **Side + Dial** (music), and the imported Tour menu entry count (`30` in `tourbox/presets/map.json`). Confirm the model actually rehearsed rather than checking every compatible-looking model in the form.

## Physical rehearsal — December 4, 2026 (`1.8.0` / `1.8.1` release preset on TourBox Neo)

Rehearsed on Windows 11 with **TourBox Neo**, **TourBox Console 5.12.1** (**Auto Switch** off), **OBS Studio 33.0.1** (Studio Mode on), **Midi Fadester 1.8.0**, **Fadester Companion 1.8.1** (`v1.8.1`), and **VJster 1.8.0** in Google Chrome:

| Check | Observed result |
|---|---|
| Hardware model & Console setup | **TourBox Neo** with **TourBox Console 5.12.1**, **Auto Switch** off, preset **OBS Fadester for TourBox** active. |
| OBS cold-start T-bar (`1.8.1`) | With Fadester Companion 1.8.1 and Stream Deck 1.8.1 already running before OBS opened, OBS connected cleanly with all 5 lights green (`OBS`, `TourBox`, `VJster`, `Controller`, `Controls`) and flat **Dial** moved OBS's own T-bar smoothly on the first try without Stop/Start. |
| Scene Preview & T-bar fade | **Scroll** stepped Preview cleanly without touching Program; flat **Dial** clockwise threw partial and full fades smoothly (`5%`–`100%`). |
| Mid-fade Cancel | **Side + Tall** snapped a partial fade (`~45%`) cleanly back to `0%` without switching Program (`Cancel manual fade · 0%`). *(Note: holding **Side** while pressing the flat **Dial** rotated the Dial on Neo and triggered `Side + Dial` Music down instead of a straight Dial click; **Side + Tall** worked reliably.)* |
| `Side + Dial` (Music) | Holding **Side** and turning the flat **Dial** triggered `Music up` / `Music down` cleanly (and prompted to pick Music / bed on Assignments when unassigned). |
| `Side + raised Knob press` (VJster Loop clip) | With YouTube playing in Chrome (`VJster 1.8.0` Side Panel open), holding **Side** and pressing the raised **Knob** toggled **Loop clip** on and off (`Loop clip on` / `off` in Companion Activity, `Looping clip` green in Side Panel, YouTube player right-click menu `Loop ✓` synced); navigating to another video automatically cleared loop state. Raised **Knob** turn stepped speed (`0.75x`, `1x`, etc.), and **Side + Knob** turn reached Whole mix. |
| **Tour** menu (30 entries) | Pressing **Tour** opened the **OBS Fadester for TourBox** TourMenu showing all **30** entries in order, including **Loop or unloop the video** and **Video loop A-B (set or clear)**. |
