# Fadester for OBS

**Fadester for OBS 1.9.1** puts OBS Studio on your Stream Deck: scenes, transitions, sources, filters and audio on keys and dials. It talks to OBS's built-in WebSocket server, so the main controls need no MIDI desk and no extra OBS plugin. Fourteen ready-made layouts. Thirteen languages.

> **Setting up the whole Fadester Suite?** One installer per computer: **Fadester Suite Setup** from the [Releases page](https://github.com/jbrick2070/streamdeck-fadester/releases/latest) (`Fadester-Suite-Setup-<version>-Windows-x64.exe` on Windows, `Fadester-Suite-<version>-macOS.dmg` on a Mac) installs this plugin, Midi Fadester, Playlister and Fadester Companion; every part starts switched on, and you switch off what you don't want. What each controller needs and the first-run OBS settings: **[docs/START-HERE.md](docs/START-HERE.md)**.

## Three steps to the first working key

<img src="docs/images/first-key-steps.svg" alt="The first working key in three steps: 1, double-click the .streamDeckPlugin file and press Install; 2, in OBS, Tools, WebSocket Server Settings, tick Enable WebSocket server; 3, drag Scene onto a key in Stream Deck and press it: OBS goes to the next scene." width="900">

1. **Install the plugin.** On the [Releases page](https://github.com/jbrick2070/streamdeck-fadester/releases/latest), download the file whose name ends in `.streamDeckPlugin` and double-click it. Stream Deck asks to install it: press **Install**.
2. **Turn on OBS's WebSocket server.** In OBS's menu bar: **Tools > WebSocket Server Settings**, tick **Enable WebSocket server**, press **OK**. Leave **Enable Authentication** as it is: there is nothing to copy.
3. **Drag Scene onto a key.** In Stream Deck's action list, open the category *Fadester for OBS* and drag **Scene** (the first action) onto a key. It starts as **Next scene**: press it, and OBS goes to the next scene in your list.

That's it. With OBS on the same computer the plugin finds OBS's port and signs in with the password OBS saved. While OBS is not connected, the key and the first line of its settings page say what to do, for example **Turn on OBS WebSocket**. When OBS is not running on this computer, the keys say **Press to open OBS**: one press opens OBS (and does nothing else), a dial turn never does. To turn that off: on a Fadester for OBS key's settings page, click the **Fadester for OBS** line at its foot and untick **Press a key to open OBS when it isn't running** under **OBS connection**; on the settings page of a Midi Fadester key or dial (**Midi Fadester Fader (optional)**, **Midi Fadester Auto-fade (optional)**), the same switch is in the **OBS connection** section.

Quick start in other languages: [Deutsch](docs/quickstart/de.md#fadester-for-obs) · [Español](docs/quickstart/es.md#fadester-for-obs) · [Français](docs/quickstart/fr.md#fadester-for-obs) · [Italiano](docs/quickstart/it.md#fadester-for-obs) · [日本語](docs/quickstart/ja.md#fadester-for-obs) · [한국어](docs/quickstart/ko.md#fadester-for-obs) · [Nederlands](docs/quickstart/nl.md#fadester-for-obs) · [Português (Brasil)](docs/quickstart/pt-BR.md#fadester-for-obs) · [Русский](docs/quickstart/ru.md#fadester-for-obs) · [Türkçe](docs/quickstart/tr.md#fadester-for-obs) · [简体中文](docs/quickstart/zh-CN.md#fadester-for-obs) · [繁體中文](docs/quickstart/zh-TW.md#fadester-for-obs)

**Using [OpenDeck](docs/OPENDECK.md)**, the free open-source alternative to Elgato's Stream Deck software? Follow the [OpenDeck quick start](docs/OPENDECK.md#first-five-minutes).

### Then, if you like

- **Fill the deck with a ready-made layout.** Click any Fadester for OBS key to open its settings. Once OBS is connected, the first line reads **See the ready-made layouts**: click it, pick a layout (your deck's **Fadester Starter** is already chosen) and press **Open this layout** under the list.
- **The plugin's own settings** are in the line at the foot of every settings page (it shows the version and the connection): **Language**, **OBS connection**, **Setup checklist** and **Ready-made layouts**, for every key and dial at once.
- **Updates:** once a day the plugin asks GitHub for the number of its newest version and shows a line with **Download** on the settings pages when there is a newer one. GitHub sees the plugin name, installed version and IP address. No OBS settings or credentials are included. If GitHub never responds, the plugin can retry after an hour. Untick **Check for updates once a day** in the same line to turn it off.
- **OBS on another computer, or another port?** Click the foot line, open **OBS on another computer, or another port**, fill in the host, the port and OBS's password, and press **Save for all controls & test**.

## Good to know

- **Needs** Stream Deck 7.6 or later (6.x is not supported) on Windows 10 or later or macOS 13.5 or later, and OBS Studio with its WebSocket server on (tested with OBS 33). Works on a Stream Deck, Stream Deck +, Stream Deck Mini and Stream Deck Neo.
- **One plugin, two products.** From 0.9.0 this plugin also carries [VJster](docs/vjster/README.md): speed, quality and loop controls for the video playing in Chrome or in an OBS browser source, named **VJster Speed**, **VJster Loop** and so on in the same action list ([docs/SUITE.md](docs/SUITE.md)). VJster is still released on its own for decks with no OBS.
- **Only Fadester Starter offers itself.** When the plugin installs, Stream Deck offers to add **Fadester Starter** for your deck (Stream Deck +, 15 keys or Mini); it does not switch to it by itself, and if you say no nothing is added. Every other layout arrives the first time you open it, so your profile list stays yours.
- **Upgrading from 0.9.x or earlier?** Up to 0.9.x the plugin had another ID (`com.jbrick2070.fadester-for-obs`), and Stream Deck holds the old and the new one as two plugins, so uninstall the old one first, then install this one. In Stream Deck, click the gear icon (top right of the window) to open **Preferences**. Back up your profiles first (**Profiles** tab, **Create Backup…**) and note any settings you changed on the old keys; then choose the **Plugins** tab, select the older **Fadester for OBS** in the list (the lower version number) and click the minus button (**−**) at the bottom left of the list. (The **Plugins** tab in the main window's right-hand panel only lists Marketplace plugins and cannot uninstall.) Then install the `.streamDeckPlugin` from this page (Fadester Suite Setup adds no second copy while the old one is still there). The new plugin has settings of its own: let it sign in to OBS again. Keys and dials placed from the old plugin show a question mark and need placing again, or open a ready-made layout. The standalone VJster ID has not changed.

## Ready-made layouts

All fourteen are in [DECK-LAYOUTS.md](DECK-LAYOUTS.md), key by key; the files are in the [profile library](profiles/README.md). The list shows only the layouts for your deck: **Fadester Starter** first, marked **Start here**, then the others under **More layouts**. Each one shows a picture of its keys and dials, one line on what it is for, and **Needs Studio Mode** where it does.

| You want to | Open | Stream Deck + | 15 keys | Mini |
|---|---|---|---|---|
| Choose scenes in Preview, then send Preview to Program with Cut, the transition or the T-bar | **Scene Desk** (needs Studio Mode) | yes | yes | |
| Switch scenes directly, no Preview (the place to start) | **Fadester Starter** | yes | yes | |
| Show and hide the sources of one scene, fade audio | **Source Desk**, or **Half Source Desk** (on the Mini: **Fadester Starter Mini**) | yes | yes | yes |
| Try blend modes and layer order | **Creative Layer Lab** | yes | yes | |
| Drive a Playlister source (needs Playlister 0.5) | **Playlister Transport +** | yes | | |
| Run a VJ set: four pages with Panic on every page | **VJ Rig** (needs Studio Mode) | yes | yes | |

Every layout is an editable copy, and it never contains your password. The Stream Deck XL and the Neo have no ready-made layout yet.

## The controls

All in the *Fadester for OBS* category of Stream Deck's action list. Every setting and how each dial behaves: **[docs/ACTIONS.md](docs/ACTIONS.md)**.

| Control | On | What it does |
|---|---|---|
| **Scene** | key | Next, previous, random, numbered or named scene, or the one in Preview: transition, cut, or put it in Preview |
| **Volume & T-bar** | dial | Ride one audio input, or choose **Switch scenes (T-bar)**: the strip shows the PROGRAM and PREVIEW scenes and the dial fades Preview into Program |
| **Audio Fade** | key | Fade one audio input to 0 % or 100 %, or the Whole mix with **All OBS mixer inputs** (needs Fadester Companion). Restore mix returns each managed input to its own level |
| **Source & Layer** | key or dial | Pick a source of the scene, show or hide it, blend modes, layer order |
| **Filter** | key or dial | Ride, switch or glide one filter setting |
| **Playlister** | key | Transport and status for one Playlister source; with Playlister 1.5.0 or newer it names what plays |
| **Tape Deck** | key or dial | Speed and transport for a Visual Sidechain Tape Deck |
| **Visual Panic** | key | Visual Sidechain's Panic, and Restore visuals (hold 0.8 s) |
| **Visual Sidechain Meter** | key or dial | BPM and beat: tap, lock, resync |
| **Scene Info Bar** | Stream Deck Neo | Connection, Program and Preview scene |
| **Midi Fadester Fader (optional)**, **Midi Fadester Auto-fade (optional)** | dial, key | One slot of Midi Fadester |

## Optional OBS plugins

None of these is needed for scenes, transitions, sources, audio or filters.

| Plugin | What it adds on the deck |
|---|---|
| [Playlister](https://github.com/jbrick2070/obs-playlister) 0.5 or later | The Playlister keys and the Playlister Transport layout. Item names on the keys need Playlister 1.5.0 or newer. |
| [Visual Sidechain](https://github.com/jbrick2070/midi-fadester/blob/main/docs/VISUAL-SIDECHAIN.md), part of Midi Fadester 0.9.0 or later | Visual Panic, Visual Sidechain Meter, Tape Deck, quantized beat/bar fades, and the Effect mix and Reactivity dials of the VJ Rig. |
| [Midi Fadester](https://github.com/jbrick2070/midi-fadester) | The two actions labelled *(optional)*, for an APC40 or another MIDI controller. |

While it is connected to OBS, Fadester for OBS tells Midi Fadester every 5 seconds that it is there (its `presence` request, as `streamdeck` or, inside OpenDeck, `opendeck`, counting for 20 seconds), so the Fadester Desk dock can say *Stream Deck connected*. Nothing is shown when Midi Fadester is older or not installed.

The [Suite Demo Kit](demo-kit/README.md) is one OBS scene collection with media and two Stream Deck + profiles that show the plugins working together.

## Which video player when

Four players have speed control: **VJster** in a Chrome tab, the **VJster OBS page** in a Browser Source, Visual Sidechain's **Tape Deck** for one video file, and **OBS Playlister** for a running order of clips (where changing Speed restarts the clip). Speed ranges and which to pick: [docs/VIDEO-PLAYERS.md](docs/VIDEO-PLAYERS.md).

## When something is off

The key says what is wrong, and the settings page's first line says it in full. The three most common:

| The key or dial says | What to do |
|---|---|
| **Turn on OBS WebSocket** | In OBS: **Tools > WebSocket Server Settings**, tick **Enable WebSocket server**. |
| **Press to open OBS** | OBS is not running on this computer. Press the key once: OBS opens, and the plugin connects by itself. That press does nothing else. |
| **Choose a different Preview** | The T-bar needs Preview and Program to be two different scenes. Pick another scene in Preview. |

Every other message (wrong password, Studio Mode, unbound keys, **PANIC SENT**, the plugin listed twice): [docs/TROUBLESHOOTING.md](docs/TROUBLESHOOTING.md).

## Languages

Fadester for OBS speaks thirteen languages, the same thirteen as the rest of the Fadester suite. Choose under **Language** in the line at the foot of any settings page; **Automatic** follows Stream Deck, which offers eight of them. Found a problem or a wrong translation? Report it on [GitHub Issues](https://github.com/jbrick2070/streamdeck-fadester/issues). Details: [docs/ACTIONS.md](docs/ACTIONS.md#languages).

## Bring your own controller or robot

Every surface in the suite drives OBS through the same four doors: plain obs-websocket requests, the Midi Fadester vendor API, the shared whole-mix protocol, and keystrokes to Fadester Companion. A new controller, a script or a robot can use them too: [docs/ADD-YOUR-OWN-CONTROLLER.md](docs/ADD-YOUR-OWN-CONTROLLER.md) has the JSON and a worked example.

## Documentation

- [DECK-LAYOUTS.md](DECK-LAYOUTS.md) and [profiles/README.md](profiles/README.md): the ready-made layouts and their files.
- [docs/ACTIONS.md](docs/ACTIONS.md): every action and setting. [docs/TROUBLESHOOTING.md](docs/TROUBLESHOOTING.md): every message on a key.
- [docs/vjster/README.md](docs/vjster/README.md) and [docs/vjster/INSTALL.md](docs/vjster/INSTALL.md): VJster. [docs/SUITE.md](docs/SUITE.md): the one plugin that carries both.
- [docs/OPENDECK.md](docs/OPENDECK.md): running the plugin with OpenDeck.
- [tourbox/README.md](tourbox/README.md): Fadester Companion for TourBox on Windows; [tourbox/MACOS.md](tourbox/MACOS.md) for Mac setup and keyboard controls; [docs/gamepad/README.md](docs/gamepad/README.md) for an Xbox controller.
- [docs/ADD-YOUR-OWN-CONTROLLER.md](docs/ADD-YOUR-OWN-CONTROLLER.md), [API-CONTRACT.md](API-CONTRACT.md) and [FEATURE-AUDIT.md](FEATURE-AUDIT.md): the doors into Fadester and the optional `midi-fadester` vendor API.
- [CHANGELOG.md](CHANGELOG.md), [demo-kit/README.md](demo-kit/README.md) (the Suite Demo Kit), [PUBLISHING.md](PUBLISHING.md) (for the maintainer), [LICENSE](LICENSE) (GNU General Public License v2.0).

## For developers

```powershell
npm test
npm run build
npm run validate
npm run pack
```

`npm run pi:harness [-- --page auto-fade-key]` serves the optional Midi Fadester settings pages against the fake OBS server. The engineering record is in `REQUIREMENTS.md`, `PLAN.md` and `TESTING.md`.

## Credits and licence

Fadester for OBS is free software under the [GNU General Public License v2.0](LICENSE).

> **Disclaimer:** Fadester for OBS is an independent third-party plugin and is not made, endorsed, or supported by the OBS Project or Elgato.
