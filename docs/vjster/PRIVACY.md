# VJster privacy policy

VJster is a Chrome extension that lets its own Side Panel, or the VJster controls on your Stream Deck, OpenDeck, TourBox, Xbox controller or Fadester Desk, change the speed, looping and picture quality of a video in Chrome (picture quality on YouTube only).

**VJster collects nothing and sends nothing to anyone.** It has no server, no account, no analytics and no advertising.

## What it reads, and where it goes

- **On YouTube pages**, it reads the state of the video player: whether it is playing, its speed, loop state, playback position and duration (for A–B and clip looping), its quality level, the speeds and qualities it offers, whether an ad is playing, its title and the page's host name. It reads nothing else on the page.
- **On other sites, while "Control videos on every site" is on**: VJster asks Chrome for every site when you install it, and this option is on until you untick it in its settings (Chrome Web Store copies up to version 1.8.0 are YouTube only and have no such option). With it on, on a page that plays a video, VJster reads whether it is playing, its speed, loop state, playback position and duration, the page's title and its host name. When you turn the option off, VJster stops using it at once: a page already open may keep VJster's script until it is reloaded, but VJster ignores what that script reports.
- **It sends that state only to your own computer**, to its own Chrome Side Panel and to the VJster companion listening on `127.0.0.1` (this computer, port 48150 unless you change it): Fadester for OBS, the VJster plugin, or Fadester Companion. The plugins draw the title, speed and loop state on your deck's keys and dials; Fadester Companion shows them in its own window. Nothing leaves your computer.
- **It sends your controls' commands to the player**: change the speed, loop the clip or an A–B section, change the quality, play or pause.
- **Keyboard hotkeys, only if you turn them on.** They are off until you tick **Keyboard hotkeys** in Settings & connection (Side Panel or options page). While they are on, VJster sees each key you press on a page, and acts only on `[`, `]`, `\` and `;` (with no Ctrl, Alt or Command, though on a Mac the Option key that some layouts need to type `[`, `]` or `\` is allowed; on a layout whose `[`, `]`, `\` and `;` keys type a letter of a non-Latin script, such as Russian or Ukrainian, the same four physical keys, with no modifier held), only when you are not typing in a text box, and only on a page that has a video; on a site other than YouTube they also stop when you untick **Control videos on every site**. Every other key is left to the page and is not looked at again. A key that VJster acts on becomes a speed or loop change on that page's video and goes nowhere else: no key is saved, logged or sent anywhere, and the hotkeys need no other program.

## What it stores

VJster saves the port number, the keyboard hotkey and site settings, the Appearance choice (Match system, Light or Dark) and whether a controller has ever connected in Chrome’s local extension storage. It also keeps a copy of the Appearance choice in the extension’s own page storage, so its pages open in the right colours. None of this leaves your computer. Removing the extension clears these settings.

Until you close Chrome, VJster also keeps the pinned tab, standby and reload flags, and each video tab’s ID, playing state and most recent play and pause times. This lets the controls return to the same video when Chrome restarts the extension’s background worker. These records stay on your computer.

## What it does not do

It does not read your browsing history, your accounts, your passwords or other tabs' contents, and with "Control videos on every site" unticked it reads no site other than YouTube. It does not load code from the internet. It does not share anything with third parties.

## Contact and changes

Questions: open an issue at https://github.com/jbrick2070/streamdeck-fadester/issues. A change to this policy appears in this file's history, and the extension's version notes name it.
