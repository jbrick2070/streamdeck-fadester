# Fadester Companion: Microsoft Store listing (English)

Paste each block into the matching field in Partner Center (Submission → Store listings → English). Images are in `listing/`. The same listing in twelve more languages is in [LISTING-translations.md](LISTING-translations.md).

## Description

Fadester Companion turns the controllers you already own into a hands-on vision mixer for OBS Studio.

Pull the right trigger of an Xbox or other XInput game controller like a real T-bar, and OBS's own T-bar follows. Hold A to push the mix and let go to leave it part-way. D-pad up and down walk your scene list, the left trigger ducks your music while you hold it, and the sticks ride a layer's opacity and blend mode and the speed of a YouTube video through the free VJster, in Chrome or in an OBS Browser Source. Every button can be remapped, with a second layer while LB is held, and Easy mode makes switches to Program need a short hold, so a bumped control does nothing.

Got a TourBox? The same companion runs it too: the Dial is your T-bar, Scroll puts scenes in Preview and the Knob sets the video speed.

It keeps working while OBS is in front, talks only to OBS and VJster on your own computer, and sends nothing to the internet.

Part of the free Fadester Suite, with Midi Fadester and Playlister for OBS and Fadester for OBS for Stream Deck and OpenDeck. While one of them is not on your PC, the Setup tab starts with Download Fadester Suite Setup: one installer that ticks what your PC needs.

Needs OBS Studio with its WebSocket server turned on (Tools → WebSocket Server Settings). The T-bar needs Studio Mode and either OBS Studio 33 or Midi Fadester 1.7.0 or later in OBS. Free and open source (GPL-2.0-or-later).

## Short description

Your game controller, now a vision mixer for OBS Studio: a real T-bar on the right trigger, scenes on the D-pad, music on the left trigger.

## What's new in this version

Version 1.8.1:

- Fixed OBS cold-start T-bar sign-in with Midi Fadester: when Fadester Companion is already running before OBS Studio opens, it now waits briefly while OBS finishes loading scenes and docks instead of locking the T-bar off until Stop and Start.
- VJster video looping on every controller: press Menu on an Xbox or XInput game controller, or hold Side and press the raised Knob on a TourBox, to loop or unloop the current YouTube clip in Chrome or in VJster's OBS Browser Source.
- A–B loop (Set A, Set B, Clear) is available in the Game controller button list and in the TourBox Tour menu.
- Works alongside VJster 1.8.0's Chrome Side Panel and Midi Fadester 1.8.0's Loop controls (APC40 mkII Shift + Play and the Fadester Desk dock), with updated Fadester Help links across all 13 languages.

## Product features

- The right trigger is a real T-bar for OBS Studio Mode
- Hold A to push the mix; let go to leave it part-way
- D-pad up and down walk your scene list
- The left trigger ducks your music while you hold it
- Remap every button, with a second layer while LB is held
- Easy mode: switches to Program need a short hold
- Video speed for VJster (Chrome or OBS Browser Source) from the right stick
- Runs a TourBox too: the Dial is your T-bar
- Works while OBS is in front; nothing leaves your PC

## Search terms

OBS · VJ · vision mixer · game controller · Xbox controller · TourBox · live streaming

## Additional system requirements (one per box, 200 characters at most each)

- Minimum: OBS Studio with its WebSocket server on (the T-bar needs Studio Mode and either OBS Studio 33 or Midi Fadester 1.7.0 or later in OBS).
- Recommended: Xbox or XInput game controller, TourBox, or both (optional when using Fadester Companion only with Stream Deck, OpenDeck, MIDI or VJster).

## Copyright and trademark info

© 2026 Fluxxuuss. OBS Studio is a project of the OBS Project. Xbox is a trademark of the Microsoft group of companies. TourBox is a trademark of TourBox Tech Inc. Fadester Companion is not affiliated with or endorsed by them.

## Support

- Website: https://jbrick2070.github.io/streamdeck-fadester/help/ (the root of Fadester Help; it opens in the reader's language)
- Support: https://jbrick2070.github.io/streamdeck-fadester/help/ (same localized Fadester Help root)
- Privacy policy: https://github.com/jbrick2070/streamdeck-fadester/blob/main/docs/PRIVACY.md

**Owner's hand step when updating Partner Center:** confirm both **Website** and **Support contact info** point to `https://jbrick2070.github.io/streamdeck-fadester/help/` across English and all twelve additional store listing languages (the same address serves every language). Nothing here changes Partner Center by itself.

## Notes for certification (Submission options)

Fadester Companion controls OBS Studio, which must run on the same PC. To test:

1. Install OBS Studio 33 (free, https://obsproject.com). In OBS open Tools → WebSocket Server Settings, tick Enable WebSocket server, keep authentication on and note the password. Turn on Studio Mode and add two scenes. (OBS's own Fade must still be in its Scene Transitions list, as it is in a new OBS; it does not have to be the selected one.)
2. Open Fadester Companion. It connects by itself and, the first time, starts the controls: the header says "Connected to OBS. The controls are on." and the OBS light "OBS: connected". If it does not connect, type the WebSocket password in OBS password (filled in from OBS), under Details in step 1 of the Setup tab (it opens by itself when OBS refuses the password), and click Read scenes and inputs from OBS.
3. On the Setup tab, tick Use an Xbox or XInput game controller, then click Stop and Start at the bottom left of the window (the controls start by themselves the first time, without the controller). With an Xbox controller connected, press D-pad down to put a scene in Preview and pull the right trigger: OBS's T-bar follows; pulled all the way, the scene goes to Program. Holding A also pushes the T-bar.
4. On a PC without our free OBS plugins, the first line of the Setup tab is Download Fadester Suite Setup. It opens our own installer's download address (github.com/jbrick2070/streamdeck-fadester, the newest release) in the default browser. Fadester Companion itself downloads, installs and starts nothing; the person opens the downloaded installer if they want the rest of the suite.

Without OBS running, the app opens and its header says "OBS isn't running. Click Open OBS below." (the Open OBS button is on the OBS light, just under it); the controls do nothing. No account or sign-in is needed, and the app makes no internet connection.

## Restricted capability: runFullTrust (justification, 500 characters at most)

Fadester Companion is a Win32 desktop app (.NET WinForms panel, .NET 8 background process, small C++ helper) packaged as MSIX. Full trust lets it read an Xbox/XInput controller while OBS Studio is in front, register global hotkeys for a TourBox, drive OBS Studio's T-bar through a helper that moves OBS's own slider, and connect to OBS's WebSocket server on the same PC. No internet connection, no data collected. Source: https://github.com/jbrick2070/streamdeck-fadester
