# Privacy: Fadester Companion

Fadester Companion (the game controller and TourBox app for OBS Studio) runs on your own computer and works with OBS Studio there. It has no account, sends nothing to its maker or to anyone else, apart from the once-a-day version question below (never in the Microsoft Store or Mac App Store edition), and contains no analytics, advertising or tracking. This policy covers the Windows and Mac editions.

## What it keeps on your computer: Windows

In `%LOCALAPPDATA%\FadesterTourBox` (or, when installed from the Microsoft Store, the app's own storage that Windows keeps for it):

- **`config.json`:** your settings. It holds the port of OBS's WebSocket server (the address is always this computer, `127.0.0.1`), the scene and source names you assign, your controller layout, and the VJster port. It does not hold your OBS password.
- **`panel.log`:** a short log of what the Fadester Companion window did, for troubleshooting. It does not contain your password.
- **`mix-state`:** only if you turn on control of all OBS mixer inputs. For each scene collection it keeps the collection's name and the volume levels of its audio inputs, so **Restore whole mix** can bring them back.
- **`update-check.json`:** whether the update check is on, when it last asked, and the newest version number it read. Not in the Microsoft Store edition.

If you use the screenshot action, pictures of OBS's Program output are saved in your Pictures folder, under `Fadester Companion`, and nowhere else.

These files stay on your computer. Uninstalling the Store app removes its own storage. A `%LOCALAPPDATA%\FadesterTourBox` folder (made by the ZIP version, which the Store app then keeps using) stays until you delete it. Screenshots stay in Pictures until you delete them.

## What it keeps on your computer: Mac

The app keeps its settings, including scene and source assignments and OBS and VJster port numbers, in its local application support folder. It also keeps a fingerprint of the TourBox preset you last saved, and, if you use whole-mix control, the saved mixer state. In its local application support folder, the download edition also keeps **`update-check.json`**: whether the update check is on, when it last asked, and the newest version number it read. Not in the Mac App Store edition. The Mac App Store edition keeps its application support files in its macOS app container.

If you choose OBS's settings folder, the Mac App Store edition stores a macOS security-scoped bookmark so it can access that folder again. Importing the TourBox preset saves a copy in Downloads (or in a location you choose). If you use the screenshot action, pictures of OBS's Program output are saved locally.

## The OBS password

On Windows, to sign in to OBS, Fadester Companion reads the WebSocket password that OBS saved in its own settings on this computer (`%APPDATA%\obs-studio\plugin_config\obs-websocket\config.json`). It uses that password only to sign in to OBS and never writes it anywhere. If you type a password in the panel instead, it is kept only in memory until you close the window.

In the Mac App Store edition, a password you type is kept in the Mac's Keychain; clearing the field and saving removes it. Alternatively, you can choose OBS's settings folder so the app can read the password stored by OBS. The Mac download edition reads OBS's saved password on this computer; a password typed in that edition is kept in memory.

## What it sends, and where

- **To OBS Studio:** Fadester Companion connects to OBS's WebSocket server on the same computer only. It refuses any other address. It signs in with the password the way OBS requires, then sends OBS the commands you give with your game controller, TourBox or Stream Deck: scenes, transitions, the T-bar, volume, media and filters.
- **To the VJster extension:** if you turn on VJster, Fadester Companion accepts a connection from the VJster extension in Chrome on this computer only (`127.0.0.1`), to set the speed and quality of the video playing there.
- **To GitHub, once a day:** the copies from Fadester Suite Setup or GitHub ask `api.github.com` for the number of the newest release. GitHub sees the app name, installed version and IP address. No OBS settings or credentials are included. If GitHub never responds, the app can retry after an hour. Turn it off with **Check for updates once a day** in the window's footer. The Microsoft Store and Mac App Store editions never ask.

The Companion app's connections to OBS and VJster are local. Links in the app open in your web browser when you choose them; OBS, your browser, the VJster extension and video services operate under their own privacy policies. Microsoft and Apple may collect data about installs and crashes through their operating systems and stores under their own privacy statements; Fadester Companion itself does not.

## Children

The app is a tool for live video production and does not knowingly collect information from anyone, children included.

## Changes and contact

If this policy changes, the new version will be published here, with the date below. Questions: open an issue at <https://github.com/jbrick2070/streamdeck-fadester/issues>.

Last updated: 2026-12-19
