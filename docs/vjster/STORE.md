# Putting the VJster extension on the Chrome Web Store

This is for the person publishing. Players of VJster do not need it: once the extension is listed, [INSTALL.md](INSTALL.md) points to the store page.

## 1. Build the store zip

```bash
npx rollup -c vjster-extension/rollup.config.mjs
node --import tsx scripts/vjster/pack-extension.ts
```

This writes `release/vjster-chrome-extension-<version>.zip`, the same file as on the GitHub release: it controls videos on every site from the start. Store copies up to 1.8.0 were YouTube only. People who have one see Chrome's new permission warning, and VJster stays off until they accept it.

The zip has no `key`: the store refuses one on a first upload and gives the extension its own id.

## 2. Upload it

VJster is already listed (1.5.2 was live on 29 November 2026), so a new version goes up as in section 4, step 1: check the store's live version first, and raise `version` if it is not higher. The steps below are for a first listing.

1. Open the [Chrome Web Store developer dashboard](https://chrome.google.com/webstore/devconsole) and choose **Add new item**.
2. Upload the store zip.
3. Fill in the listing from section 3 below.
4. Under **Distribution**, choose **Unlisted** (anyone with the link can install it; it is not searchable). Public can come later.
5. Submit for review.

## 3. What to paste

**Name:** VJster

**Short description** (the manifest's, in all 13 languages): the dashboard reads it from the zip.

**Detailed description:**

> VJster gives you a clean Chrome Side Panel and hardware controls for the speed, looping and picture quality of web video in Chrome—while keeping the video frame clean for OBS Window Capture:
>
> • **Works on most video sites:** YouTube, Internet Archive and other pages that play video in the browser. Picture quality is for YouTube only. To keep VJster on YouTube, untick **Control videos on every site** in its settings.
> • **Chrome Side Panel (works standalone or with hardware):** click the VJster toolbar icon to play/pause, ride speed presets and fine nudges (`0.1x`–`16x`), toggle **Loop clip**, punch **A–B loop** (`Set A → Set B → Clear`), switch YouTube quality, **Pin tab** so background browsing never hijacks your live visual tab, and check connection settings in one place.
> • **Optional hardware companion:** pair with our free Fadester companion software on Windows or macOS (Fadester for OBS or Fadester Companion; Microsoft Store `https://apps.microsoft.com/detail/9PN7D3P2X7F4`, setup guide `https://jbrick2070.github.io/streamdeck-fadester/help/`) to control speed, looping and YouTube quality while Chrome stays in the background during an OBS broadcast.
> • **Optional keyboard hotkeys** (off until you turn them on): `[` slower, `]` faster, `\` back to `1x`, `;` toggle **Loop clip** on the page you are watching.
>
> Everything stays on `127.0.0.1` on your own computer. No account, no tracking, nothing sent to any server.
>
> Open source (`GPL-2.0-or-later`).

**Category:** Productivity. **Language:** English (the listing; the extension itself has 13).

**Single purpose:** Let the user control the speed, looping and quality of the video in a tab from Chrome's Side Panel, from their Stream Deck, OpenDeck, TourBox, Xbox controller or MIDI controller (through Fadester for OBS or Fadester Companion on the same computer), or, if they turn the option on, from four keyboard hotkeys.

**Privacy policy URL:** https://github.com/jbrick2070/streamdeck-fadester/blob/main/docs/vjster/PRIVACY.md

**Support URL** (the listing's **Support** field, under **Store listing** > **Additional fields**) and **Homepage URL:** https://jbrick2070.github.io/streamdeck-fadester/help/ , the root of Fadester Help. It opens in the reader's language. The manifest's `homepage_url` is the same address, so the store's "Website" link agrees with it.

**Permission justifications** (the dashboard asks for each):

| Permission | Why |
|---|---|
| `storage` | Saves the port, hotkey and site settings and whether a controller has connected. Session storage keeps the pinned tab, tab IDs, playback state and play/pause times, standby and reload flags so controls resume when the worker wakes. |
| `alarms` | Checks once a minute that the link to the companion is open, because Chrome stops an idle extension worker after 30 seconds. |
| `sidePanel` | Opens VJster's Side Panel (`sidepanel.html`) beside the video tab when the user clicks the extension's toolbar icon, keeping speed, loop, quality and settings controls outside the video frame. |
| Host `*://*.youtube.com/*` | The content scripts that read the player's state and change its speed, loop state and quality run on YouTube pages. |
| Host `<all_urls>` | The same content scripts control speed, looping and play/pause of a video on any site the user plays it on, such as Internet Archive. They look only for the page's video player. The user can untick **Control videos on every site** to keep VJster on YouTube. |
| `scripting` | Adds those content scripts to sites other than YouTube while **Control videos on every site** is on, and removes them when it is off. |
| Host `ws://127.0.0.1/*` | The connection to the VJster companion on this computer. |
| Remote code | None. All code is in the package. |

**Data use form:** it collects no user data for transmission anywhere. Tick none of the collected data types; certify that data is not sold, not used for unrelated purposes and not used for creditworthiness. The keyboard hotkeys are off until the user turns them on, look at a key only to act on `[`, `]`, `\` or `;`, and keep and send no key; `PRIVACY.md` says so.

**Screenshots** (1280x800): the Chrome Side Panel beside a YouTube tab; a YouTube tab with the deck simulator beside it. To add before the next store submission.

**What changed in 1.9.0** (for the reviewer)

> VJster keeps the same site permissions as 1.8.1. It reconnects to open video tabs after an update and remembers the last paused video when Chrome restarts the background worker. The Side Panel now reports a timeout when a tab does not respond within two seconds.

**What changed in 1.8.1** (for the reviewer):

> VJster now controls the speed and looping of videos on every site, not only YouTube. That is why this version asks for access to all sites and for `scripting`. A setting keeps it to YouTube.

**What changed in 1.8.0** (the dashboard has no release-notes field, so this is for the description or the reviewer if wanted; English only, as the listing is):

> VJster moves to version 1.8.0 with the rest of the Fadester suite. Clicking the toolbar icon now opens a Chrome **Side Panel** (`sidePanel` permission) that works standalone even without a hardware companion: play/pause, speed presets and nudges, **Loop clip** (per loaded clip), **A–B loop** (`Set A → Set B → Clear`), YouTube quality, **Pin tab**, and all link & hotkey settings in one place—outside the video DOM so OBS captures stay clean. Optional keyboard hotkeys add `;` for **Loop clip** alongside `[`, `]` and `\`, and the toolbar icon dims when waiting for a local companion link and lights up when connected.

## 4. After it is listed

The extension's id (`daohboebokfmamkblejcpbblfnaijgnb`) and the store link are in [INSTALL.md](INSTALL.md).

1. Each new version: first check the store's live version (the dashboard's item page, or the public store page's **Version** line), and any version still waiting for review there. The store refuses an upload whose version is not higher than both, so if `version` in `vjster-extension/manifest.json` is not higher than both, raise it. Then build, pack, open the item in the dashboard, choose **Package** → **Upload new package**, check that the description, support link and privacy answers above still hold, and submit for review. Any release that adds a feature the listing does not mention needs its description updated too.
