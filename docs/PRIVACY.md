# Privacy: Fadester Companion

Fadester Companion (the game controller and TourBox app for OBS Studio) runs on your own computer and works with OBS Studio there. It has no account, sends nothing to its maker or to anyone else, and contains no analytics, advertising or tracking. This policy covers every edition: Windows (the ZIP and the Microsoft Store app) and the Mac (the Fadester Suite download and the Mac App Store app).

**Data collected: none.** Nothing you do in the app leaves your computer, except the commands it sends to OBS Studio and the VJster extension on that same computer.

## What it keeps on your computer: Windows

In `%LOCALAPPDATA%\FadesterTourBox` (or, when installed from the Microsoft Store, the app's own storage that Windows keeps for it):

- **`config.json`:** your settings. It holds the port of OBS's WebSocket server (the address is always this computer, `127.0.0.1`), the scene and source names you assign, your controller layout, and the VJster port. It does not hold your OBS password.
- **`panel.log`:** a short log of what the Fadester Companion window did, for troubleshooting. It does not contain your password.
- **`mix-state`:** only if you turn on control of all OBS mixer inputs. For each scene collection it keeps the collection's name and the volume levels of its audio inputs, so **Restore whole mix** can bring them back.

If you use the screenshot action, pictures of OBS's Program output are saved in your Pictures folder, under `Fadester Companion`, and nowhere else.

These files stay on your computer. Uninstalling the Store app removes its own storage. A `%LOCALAPPDATA%\FadesterTourBox` folder (made by the ZIP version, which the Store app then keeps using) stays until you delete it. Screenshots stay in Pictures until you delete them.

## What it keeps on your computer: the Mac

In `~/Library/Application Support/FadesterTourBox`, or, in the Mac App Store edition, the same folder inside the app's own container (`~/Library/Containers/io.github.jbrick2070.fadester-companion`), which macOS keeps for it:

- **`panel-config.json`:** your settings, as on Windows (OBS's port, the names you assign, the VJster port). It does not hold your OBS password.
- **`saved-preset.sha256`:** a fingerprint of the TourBox preset you last saved, so the app can tell you when a newer one comes with an update.
- **`obs-settings-folder.bookmark`:** Mac App Store edition only, when you click **Choose OBS settings folder…**: macOS's permission to read the folder you chose, so the app can read OBS's WebSocket port and password there. It names that folder and nothing else.
- **`mix-state`:** as on Windows, only if you turn on control of all OBS mixer inputs.

**Import into TourBox Console** saves the TourBox preset (`OBS Fadester for TourBox.tb`) in your Downloads folder. The screenshot action saves pictures of OBS's Program output in a `Fadester Companion` folder under Pictures.

Deleting the app from Applications leaves these files; delete the folder to remove them. Deleting the Mac App Store app also lets macOS remove its container.

## The OBS password

**On the Mac (Fadester Suite download)**, Fadester Companion reads the password OBS saved in `~/Library/Application Support/obs-studio/plugin_config/obs-websocket/config.json`, as on Windows; a password you type is kept only in memory.

**In the Mac App Store edition**, the app may not read OBS's files on its own. You either type the password, and the app keeps it in the Keychain on this Mac, where macOS protects it (it is removed when you clear the field and click Save or Start); or you choose OBS's settings folder once, and the app reads the password there each time it signs in, without copying it anywhere. The password never leaves your Mac, except to sign in to OBS on this Mac.

**On Windows**, Fadester Companion reads the WebSocket password that OBS saved in its own settings on this computer (`%APPDATA%\obs-studio\plugin_config\obs-websocket\config.json`). It uses that password only to sign in to OBS and never writes it anywhere. If you type a password in the panel instead, it is kept only in memory until you close the window.

## What it sends, and where

- **To OBS Studio:** Fadester Companion connects to OBS's WebSocket server on the same computer only. It refuses any other address. It signs in with the password the way OBS requires, then sends OBS the commands you give with your game controller, TourBox or Stream Deck: scenes, transitions, the T-bar, volume, media and filters.
- **To the VJster extension:** if you turn on VJster, Fadester Companion accepts a connection from the VJster extension in Chrome on this computer only (`127.0.0.1`), to set the speed and quality of the video playing there.

It makes no connection to the internet. Links in the app (help, the Fadester Suite download, TourBox Console, the VJster extension) open in your web browser only when you click them. Microsoft and Apple may collect data about installs and crashes through their operating systems and stores, under their own privacy statements; Fadester Companion itself does not.

## Children

The app is a tool for live video production and does not knowingly collect information from anyone, children included.

## Changes and contact

If this policy changes, the new version will be published here, with the date below. Questions: open an issue at <https://github.com/jbrick2070/streamdeck-fadester/issues>.

Last updated: 2026-12-06
