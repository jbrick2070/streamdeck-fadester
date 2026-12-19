# v1.9.0 release text, the hand-written part

Insert everything below the line into the v1.9.0 release, between the "Which file do I need?" block and "### Checksums (SHA-256)", which the workflows write.

---

## What's new in 1.9.0

This release ships **Fadester for OBS 1.9.0**, **Fadester Suite Setup 1.9.0**, **Fadester Companion 1.9.0** and the **VJster Chrome extension 1.9.0**. **Midi Fadester** moves to 1.9.0 and **Playlister** to 1.10.0.

- **Midi Fadester 1.9.0 and Playlister 1.10.0 in Suite Setup:** the Windows and Mac setups now install them. [All changes in Midi Fadester 1.9.0](https://github.com/jbrick2070/midi-fadester/releases/tag/1.9.0) · [All changes in Playlister 1.10.0](https://github.com/jbrick2070/obs-playlister/releases/tag/1.10.0)
- **Update check:** once a day, Fadester for OBS and the Fadester Companion from Suite Setup or GitHub ask GitHub for the number of the newest release, and show one line with **Download** when a newer one is out. GitHub sees the app name, version and IP address. If no response arrives, the app can retry after an hour. Untick **Check for updates once a day** to turn it off. The Microsoft Store and Mac App Store editions never ask: their store updates them.
- **VJster:** the 1.9.0 extension works on most video sites. If you’re upgrading from Chrome Web Store 1.8.0 or earlier, Chrome may ask you to approve site access. Untick **Control videos on every site** to limit it to YouTube. When Chrome wakes the background worker, VJster remembers the port, standby setting and last paused video. It reconnects to open video tabs after an update. If a tab fails to respond, the Side Panel shows an error in your language after two seconds. The VJster settings page in Stream Deck follows the link as it changes and refuses a port outside 1024 to 65535.
- **Fadester Companion 1.9.0:** the built-in help's Playlister page points to Playlister's panel in OBS (**Docks → Playlister**).

Full details: [CHANGELOG.md](https://github.com/jbrick2070/streamdeck-fadester/blob/main/CHANGELOG.md) · Setup & Help: [Fadester Help](https://jbrick2070.github.io/streamdeck-fadester/help/)

Fadester for OBS is an independent third-party plugin and is not made, endorsed, or supported by the OBS Project or Elgato.

### Mac

Quit OBS and Fadester Companion, open `Fadester-Suite-1.9.0-macOS.dmg` and run **Fadester Suite Setup**. It works on Apple silicon and Intel Macs, and needs no administrator password.
