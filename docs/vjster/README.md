# VJster

**VJster 1.8.0** rides the speed and loops a YouTube video right from Chrome's Side Panel — or from your Stream Deck, OpenDeck, TourBox, Xbox controller or Fadester Desk: change speed while a clip plays, press a key for 0.5x, 1x or 2x, toggle **Loop clip**, or punch an **A–B loop**. It works on a video in a Chrome tab, inside an OBS browser source, or both at once. Nothing leaves this computer, and it needs no OBS connection.

## First five minutes

<img src="install-steps.svg" alt="VJster in three steps: 1, add the VJster extension from the Chrome Web Store; 2, click VJster's toolbar icon to open the Side Panel; 3, play a YouTube video and control speed or Loop clip in the Side Panel, or optionally pair a controller." width="900">

1. **Add the Chrome extension.** Add [VJster from the Chrome Web Store](https://chromewebstore.google.com/detail/daohboebokfmamkblejcpbblfnaijgnb) (Chrome 116 or later).
2. **Open the Side Panel.** Click VJster's icon in Chrome's toolbar. Its Side Panel opens beside the video with speed presets, **Loop clip**, **A–B loop**, YouTube quality, **Pin tab** and all link settings — and works standalone even with no controller app open.
3. **Play a YouTube video and try it.** Play a YouTube video in Chrome (reload an already-open tab once), then click a speed preset or **Loop clip** in the Side Panel.

**Optional: pair a controller.**
- **Stream Deck or OpenDeck:** install **Fadester for OBS** from the [releases page](https://github.com/jbrick2070/streamdeck-fadester/releases/latest) — it already includes the VJster actions (drag **VJster Speed** onto a dial or **VJster Loop** onto a key; from source in OpenDeck, `npm run opendeck:install -- --layout` puts Loop on key 5 if free). The standalone VJster plugin is built from source ([For developers](INSTALL.md#for-developers)).
- **TourBox or Xbox / XInput controller:** install **Fadester Companion** — on Windows from the [Microsoft Store](https://apps.microsoft.com/detail/9PN7D3P2X7F4) (or the Windows ZIP), and on macOS (TourBox) from the [releases page](https://github.com/jbrick2070/streamdeck-fadester/releases/latest) (`Fadester-Companion-macOS-arm64-…zip` for Apple Silicon or `Fadester-Companion-macOS-x64-…zip` for Intel).

That's it. If a hardware key says **EXTENSION OFF**, see *When something is off* in [INSTALL.md](INSTALL.md).

**Keys on the keyboard, if you want them.** The extension has optional hotkeys, off until you tick **Keyboard hotkeys** in its Side Panel or options page: `[` slower, `]` faster, `\` back to 1x, `;` loop or unloop the clip. They work on the page you are watching, need no deck, and keep out of the way while you type.

Quick start in other languages: [Deutsch](../quickstart/companion/de.md#vjster) · [Español](../quickstart/companion/es.md#vjster) · [Français](../quickstart/companion/fr.md#vjster) · [Italiano](../quickstart/companion/it.md#vjster) · [日本語](../quickstart/companion/ja.md#vjster) · [한국어](../quickstart/companion/ko.md#vjster) · [Nederlands](../quickstart/companion/nl.md#vjster) · [Português (Brasil)](../quickstart/companion/pt-BR.md#vjster) · [Русский](../quickstart/companion/ru.md#vjster) · [Türkçe](../quickstart/companion/tr.md#vjster) · [简体中文](../quickstart/companion/zh-CN.md#vjster) · [繁體中文](../quickstart/companion/zh-TW.md#vjster)

**Install only one of them.** With Fadester for OBS, install only the Chrome extension: do not add the VJster plugin too, because both would want the same link port. Install steps, the OBS page, languages and uninstall: [INSTALL.md](INSTALL.md).

## The controls

| Action | Does |
|---|---|
| **Speed** (dial) | Turn for speed, hold and turn for fine steps, press for 1x, tap the strip to play or pause. |
| **Quality** (dial) | Step through the video's quality levels; press or tap for Auto. YouTube only. |
| **Speed Preset** (key) | One fixed speed. Lights up while it is the speed playing. |
| **Speed Step** (key) | Faster or slower by one step. |
| **Quality Preset** (key) | One fixed quality level, or Auto. |
| **Pin Tab** (key) | Keep controlling the current Chrome tab whatever else plays. Press again to let go. |
| **Play / Pause** (key) | Play or pause the video. |
| **Loop** (key) | Loop or unloop the current clip (**Loop clip**), step through **A–B loop** (**Set A** → **Set B** → **Clear**), or **Clear loop**. |

Each action's **Control** setting picks what it drives: **Chrome tab**, **OBS page**, or **Both**. Both sends every turn and press to both and shows Chrome's state.

## The three parts

| Part | What it does |
|---|---|
| The keys and dials | In Fadester for OBS 0.9.0 or later, or in the VJster plugin for decks without Fadester. They also serve the OBS page. |
| The Chrome extension | Controls the video in a Chrome tab. |
| The OBS page | A browser source for OBS that plays one YouTube video at the speed the deck sets (0.25x to 2x). |

## Languages

The plugin, its keys and its settings page, the Chrome extension and the OBS page all come in the same thirteen languages: English, German, Spanish, French, Italian, Japanese, Korean, Dutch, Brazilian Portuguese, Russian, Turkish, Simplified Chinese and Traditional Chinese. On the deck, choose under **Language** on the settings page (Automatic follows Stream Deck's language). The Chrome extension follows Chrome's language and the OBS page uses the language in its address. Details and how to send corrections: [INSTALL.md](INSTALL.md).

## Licence

GPL-2.0-or-later, like Fadester for OBS. VJster is an independent project and is not made, endorsed or supported by Google, YouTube, the OBS Project or Elgato.
