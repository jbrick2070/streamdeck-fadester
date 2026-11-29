# Putting the VJster extension on the Chrome Web Store

This is for the person publishing. Players of VJster do not need it: once the extension is listed, [INSTALL.md](INSTALL.md) points to the store page.

## 1. Build the store zip

```bash
npx rollup -c vjster-extension/rollup.config.mjs
node --import tsx scripts/vjster/pack-extension.ts --store
```

This writes `release/vjster-chrome-extension-<version>-store.zip`. It is the same extension as the zip to load unpacked, with one difference: **YouTube only**. The "every site" permission (`<all_urls>`, which the unpacked zip asks for at install) and `scripting`, which only it uses, are left out, so the review is shorter. The options page hides the "every site" box when the permission is not in the manifest.

The zip has no `key`: the store refuses one on a first upload and gives the extension its own id.

## 2. Upload it

1. Open the [Chrome Web Store developer dashboard](https://chrome.google.com/webstore/devconsole) and choose **Add new item**.
2. Upload the store zip.
3. Fill in the listing from section 3 below.
4. Under **Distribution**, choose **Unlisted** (anyone with the link can install it; it is not searchable). Public can come later.
5. Submit for review.

## 3. What to paste

**Name:** VJster

**Short description** (the manifest's, in all 13 languages): the dashboard reads it from the zip.

**Detailed description:**

> VJster lets your own controls change the speed and picture quality of a YouTube video in Chrome: slow it for a beat-match, speed it up, nudge it in small steps, set the quality, play or pause. Use the dials and keys of a Stream Deck or OpenDeck, the knobs of a TourBox, or the sticks of an Xbox controller. A Stream Deck shows the video's title and speed.
>
> VJster needs one free program on this computer: Fadester for OBS (the Stream Deck and OpenDeck plugin, with VJster included) or Fadester Companion (for an Xbox controller or a TourBox). Both are at github.com/jbrick2070/streamdeck-fadester. Without one, the extension does only one thing: the optional keyboard hotkeys, which are off until you turn them on in the extension's options (`[` slower, `]` faster, `\` back to 1x, on the page you are watching).
>
> It talks only to your own computer. No account, no tracking, nothing sent to any server.
>
> Made with the help of AI (Claude, by Anthropic); the code is open source (GPL-2.0-or-later).

**Category:** Productivity. **Language:** English (the listing; the extension itself has 13).

**Single purpose:** Let the user change the speed and quality of the YouTube video in a tab from their Stream Deck, OpenDeck, TourBox or Xbox controller (through Fadester for OBS or Fadester Companion on the same computer), or, if they turn the option on, from the keyboard.

**Privacy policy URL:** https://github.com/jbrick2070/streamdeck-fadester/blob/main/docs/vjster/PRIVACY.md

**Permission justifications** (the dashboard asks for each):

| Permission | Why |
|---|---|
| `storage` | Keeps the port number, whether the user turned on the keyboard hotkeys, and the pinned tab until the browser closes. |
| `alarms` | Checks once a minute that the link to the companion is open, because Chrome stops an idle extension worker after 30 seconds. |
| Host `*://*.youtube.com/*` | The content scripts that read the player's state and change its speed and quality run on YouTube pages. |
| Host `ws://127.0.0.1/*` | The connection to the VJster companion on this computer. |
| Remote code | None. All code is in the package. |

**Data use form:** it collects no user data for transmission anywhere. Tick none of the collected data types; certify that data is not sold, not used for unrelated purposes and not used for creditworthiness. The keyboard hotkeys (version 1.5.1) are off until the user turns them on, look at a key only to act on `[`, `]` or `\`, and keep and send no key; `PRIVACY.md` says so, and the policy URL below must show that text before the version is submitted (merge it first).

**Screenshots** (1280x800): the options page; a YouTube tab with the deck simulator beside it. To be added before submission.

**What changed in 1.6.0** (written on 29 November 2026; the dashboard has no release-notes field, so this is for the description or the reviewer if wanted; English only, as the listing is):

> VJster moves to version 1.6.0 with the rest of the Fadester suite; nothing changes in how the extension works. Fadester Help now has a VJster page in 13 languages, and Fadester Suite Setup can open this page for you when it finishes.

## 4. After it is listed

1. The dashboard shows the extension's **id**. Give it to the install steps in [INSTALL.md](INSTALL.md): paste it into the VJster settings on the deck so only this extension can connect (R-LNK-2).
2. Replace "loaded unpacked for now" in INSTALL.md with the store link, and keep the unpacked zip as the way to get the "every site" option.
3. Each new version: raise `version` in `vjster-extension/manifest.json` (the store refuses an upload whose version is not higher than the published one), build, pack with `--store`, then in the dashboard open the item, choose **Package**, **Upload new package**, check that the description and the privacy answers above still hold, and submit for review. A version that adds a feature the listing does not mention needs its description updated too (1.5.1: the keyboard hotkeys paragraph in section 3).
