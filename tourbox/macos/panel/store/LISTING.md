<!-- SPDX-License-Identifier: GPL-2.0-or-later -->
# Fadester Companion in the Mac App Store: listing materials

Prepared on 2026-12-06 for the App Store Connect record "Fadester Companion" (macOS, English (U.S.), SKU
`fadester-companion-mac`, bundle ID `io.github.jbrick2070.fadester-companion`). **Nothing here has been entered or
uploaded**: the owner reviews it first and approves each upload and the submission. Background: docs/MAC-APP-STORE.md.

## App information

- **Name:** Fadester Companion
- **Subtitle (30 characters at most):** TourBox control for OBS Studio
- **Category:** Utilities (secondary: Photo & Video)
- **Content rights:** contains no third-party content.
- **Age rating:** 4+ (no objectionable content, no web browsing, no user-generated content).
- **Price:** Free.
- **Support URL:** https://jbrick2070.github.io/streamdeck-fadester/help/
- **Privacy policy URL:** https://github.com/jbrick2070/streamdeck-fadester/blob/main/docs/PRIVACY.md (the same page as
  the Microsoft Store listing; it covers the Mac App Store edition since 2026-12-06).

## Description

> Run your OBS Studio show from a TourBox. Fadester Companion turns the TourBox's knob, dial and scroll wheel into
> smooth fades, the T-bar, scene picks and audio moves in OBS, so you can keep your eyes on the show.
>
> - Pick the next scene in Preview with the scroll wheel, and send it to Program with one press, or fade by hand
>   with the dial.
> - Duck and restore the music, mute the microphone and move content audio without reaching for the mouse.
> - Jump to four anchor scenes, show and hide an overlay, save screenshots, chapters and replays.
> - With the VJster browser extension, control YouTube videos in Chrome: speed, loops and quality.
> - The setup page lights each part green as it is ready, with "Show me" animations for each step.
>
> Fadester Companion talks to OBS on this Mac through OBS's own WebSocket server, with its password. It installs
> nothing into OBS. For the T-bar and the full features, install the free Fadester OBS plugins (Midi Fadester) from
> the Fadester Suite download; the app links to it.
>
> Requires OBS Studio 28 or later with its WebSocket server turned on, and TourBox Console for a TourBox.

**Keywords (100 characters at most):** OBS,TourBox,streaming,T-bar,fader,scene,switcher,live,video,controller,crossfade

**Promotional text (optional):** In 13 languages.

## App Privacy

**Data Not Collected.** The app sends nothing off this Mac: it connects only to OBS and the VJster extension on
127.0.0.1. It has no analytics, accounts, ads or crash reporting. Links (help, the Fadester Suite, TourBox Console,
the Chrome Web Store) open in the browser. The OBS password stays in the Keychain on this Mac.

## Screenshots

Mac App Store sizes are 16:10: 1280 × 800, 1440 × 900, 2560 × 1600 or 2880 × 1800 (one to ten). The set in
`build/store-screenshots/` (made from the store build's offline renders, `--render-preview`, with synthetic scene
names; not committed) is 2880 × 1800:

1. `1-setup.png`: "Set up once: every part lights green"
2. `2-assignments.png`: "Choose your music, mic and anchor scenes"
3. `3-control-map.png`: "Every TourBox control, mapped for OBS"

The store build's Setup tab has no Accessibility step and shows the "Get the OBS plugins" link.

## Review notes (App Review Information → Notes)

> Fadester Companion controls OBS Studio, the free streaming app (obsproject.com), from a TourBox controller.
>
> **To test without the hardware:**
> 1. Install OBS Studio. In OBS, open Tools → WebSocket Server Settings, turn on "Enable WebSocket server" with
>    authentication, and click "Show Connect Info" to see the password.
> 2. Open Fadester Companion. On the Setup tab, open the OBS section, type that password (it is kept in the
>    Keychain), or click "Choose OBS settings folder…" and choose the obs-studio folder that opens. The OBS light
>    turns green and the scenes are listed.
> 3. In OBS, turn on Studio Mode (and keep a Fade among the scene transitions). The controls start by themselves; if
>    the Controls light says off, click Start.
> 4. A TourBox sends keyboard shortcuts, which the app receives as global hot keys (Carbon RegisterEventHotKey; no
>    Accessibility, no input monitoring). Press them on the keyboard instead (on a laptop, hold fn for the F keys):
>    - Control+Option+Shift+F6 / F5: next / previous scene in Preview
>    - Control+Option+Shift+F7: Preview to Program (fade); Control+Option+Shift+C: cut
>    - Control+Option+Shift+D / R: duck / restore the music
>    - Control+Option+Shift+M: mute the microphone
>    Watch Preview and Program change in OBS.
>
> **The T-bar** (Control+Option+Shift+F3 / F4) needs the free Midi Fadester plugin in OBS, from the Fadester Suite
> download that the app's one "Get the OBS plugins…" link opens (GitHub releases). Without it, the app says so, and
> Fade and Cut still work. The app installs nothing itself.
>
> **Network:** it connects only to 127.0.0.1 (OBS's WebSocket server; it also listens on 127.0.0.1 for the optional
> VJster Chrome extension). **Downloads:** "Import into TourBox Console" saves the TourBox preset to Downloads.

A demo video of a real TourBox may be asked for (docs/MAC-APP-STORE.md, Risks): record one before submitting.

## Before submitting (owner)

- The store build is universal (`build.sh --store`): the panel and the Shortcuts helper hold both chips, and the app
  carries a .NET host for each (`host-arm64`, `host-x64`). Only the Apple silicon host was run on the build Mac.
- Version: the record's version is set to 1.8.1, the app's `CFBundleShortVersionString`.
- Try the signed store build by hand once: Connect to OBS (password and folder), the T-bar with Midi Fadester, the
  preset save to Downloads.
