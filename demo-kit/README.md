# Suite Demo Kit 1.1

One scene collection, a few small media files and a Stream Deck profile that show what Playlister,
Visual Sidechain, Fadester for OBS and VJster do together. The keys are already bound to the kit's
sources and filters, so nothing needs picking first.

Windows only (10 or later), OBS Studio 33 in Studio Mode, and a 1920x1080 canvas.

## Quick start

1. **Unzip and import.** Unzip to a short folder such as `C:\SuiteDemoKit`. In OBS (canvas
   1920x1080), choose **Scene Collection > Import** in the top menu bar, pick `Suite Demo Kit.json`,
   then choose the collection under **Scene Collection**.
2. **Connect the deck.** In OBS turn on Studio Mode and the WebSocket server, and put its address and
   password into one Fadester key's settings. Double-click `Suite Demo Kit +.streamDeckProfile` and
   switch to it in Stream Deck.
3. **Press the keys.** Each page's first key puts its scene in Preview; turn dial 1 to fade it in.

That's it. The full steps, with the plugin versions you need, are under
[Install and import](#install-and-import).

## What is in the zip

| File | What it is |
|---|---|
| `Suite Demo Kit.json` | the scene collection, to import into OBS |
| `media/` | three 8 s stock clips, a 16 s beat and the title image, about 10 MB |
| `vjster-setup.html` | the setup card the Speed Page shows until you give it your VJster address |
| `Suite Demo Kit +.streamDeckProfile` | the Stream Deck + profile for the kit's Fadester keys (Studio Mode) |
| `Suite Demo Kit Speed +.streamDeckProfile` | the Stream Deck + profile for the Speed Page's VJster keys |
| `README.md`, `CREDITS.md` | this file; who made every clip, under which licence, and what was changed |

## The six scenes

Every scene fills the whole frame; nothing is shown side by side.

| # | Scene | What it shows |
|---|---|---|
| 1 | Kit Welcome | the title, how the deck works and the clip credits |
| 2 | Kit Visuals | the train clip under three Visual Sidechain looks and an Audio Modulator, all following the beat |
| 3 | Kit Layers | two clips as layers (the sprint, the hurdles) to fade, toggle and mix |
| 4 | Kit Playlister | one Playlister with the three clips at 100 %, Previous, Play / pause and Next from the deck |
| 5 | Kit Playlister 50% | the hurdles clip in a Playlister set to 50 % speed, with Restart from the deck |
| 6 | Kit Speed Page | a YouTube video in a browser source whose speed the deck sets live with VJster |

Each page of the deck drives one scene: its first key puts that scene in Preview; fade it in with the dial.
Dial 1 on every page is the T-bar (Scene blend): turn it to blend Preview into Program, press it to put
Preview on Program. No key cuts straight to Program.

**About speed.** Playlister speed is a setting (Properties > Speed); changing it restarts the clip,
which is why the kit has a 100 % scene and a 50 % scene instead of a speed dial. Live speed is
VJster's: in OBS it plays the video at 0.25x to 2x, set from the deck while it plays.

## Install and import

1. Install the plugins:
   - Playlister 0.5.0 or later, and Visual Sidechain 0.6.0 or later (Panic and Restore need 0.6.0),
     both for OBS 33.
   - Fadester for OBS 0.11.0 or later (0.10.0 or later for the kit's plugin ID), in Stream Deck 7.6 or later.
   - For the optional `Suite Demo Kit Speed +.streamDeckProfile`, VJster 0.2.1 or later (or build a Speed Page key from Fadester for OBS's own built-in VJster actions instead; keep only one VJster link active on port 48150).
2. Unzip the kit to a short folder of its own, such as `C:\SuiteDemoKit`. Not directly in a drive
   root (`D:\`), not inside the zip, and not in a folder whose path is long: OBS only turns the
   kit's `./media/...` paths into real ones when the result fits in 260 characters. Do not copy the
   JSON into OBS's scenes folder by hand either: only Import fixes the paths.
3. In OBS, set Settings > Video > Base (Canvas) Resolution to 1920x1080. Then choose
   Scene Collection > Import, pick `Suite Demo Kit.json`, press Import, and choose
   Scene Collection > Suite Demo Kit.
4. Turn Studio Mode on (the Studio Mode button under Controls, at the bottom right of the main window). The
   kit's scene keys put scenes in Preview and the Scene blend dial fades into Program; without Studio
   Mode the scene keys refuse and the dial shows that Studio Mode is off.
5. Tools > WebSocket Server Settings: tick Enable WebSocket server. Put the address and password into
   one Fadester key's settings in Stream Deck; the other keys use the same connection.
6. Double-click `Suite Demo Kit +.streamDeckProfile`, then switch to it in Stream Deck. Do the same
   for `Suite Demo Kit Speed +.streamDeckProfile` if you use the Speed Page.
7. Speed Page: open scene 6 and follow its card. In short: in a VJster action's settings, under OBS
   page, tick Keep the link on, paste a YouTube link and press Copy address; in OBS open the Speed
   Page source's Properties, untick Local file and paste the address as the URL. From then on the
   collection holds this computer's OBS page key, so do not share or export it, and keep the Speed
   Page's Properties out of screenshots.
8. Press the keys.

> **Do not rename these.** The keys and the looks find them by name:
> `Kit Beat`, `Look Prism`, `Look Kaleido`, `Look Pulse`, `Layer Fade`, and the `Color Correction`
> filter on `Kit Motion` (the Audio Modulator drives it by name).
> Keep the scene names too: the layer keys find their scene by name. Renaming `Kit Clips`,
> `Kit Motion`, `Layer A` or `Layer B` is fine: the keys find those by their fixed ids.

## The pages of the deck

| Page | Keys | Dials |
|---|---|---|
| Visuals | Scene 2 (Kit Visuals to Preview), Look 1, Look 2, Look 3, Next page, Scene 1 (Kit Welcome to Preview), Restore, PANIC | Scene blend, Effect mix, Reactivity, Mix B |
| Layers | Scene 3 (Kit Layers to Preview), Show / hide Layer A, Show / hide Layer B, Still, Next page, Scene 6 (Kit Speed Page to Preview), Restore, PANIC | Scene blend, Layer A fade, Layer B fade, Kit Beat |
| Clips | Scene 4 (Kit Playlister to Preview), Previous, Play / pause, Next, Next page, Scene 5 (Kit Playlister 50% to Preview), Restart (the 50 % one), PANIC | Scene blend, Effect mix, Layer A fade, Kit Beat |

Next page sits bottom left and PANIC bottom right on every page.

## The beat

`Kit Beat` is a beat made for the kit. It plays to your monitor and to the stream at -12 dB, and
every look follows it. Mute it in the Audio Mixer and the looks still follow it (React When Source Is
Muted), so you can demo in silence. The clips themselves are silent (their audio was removed) and
the three clip sources under the looks and the layers are muted as well.

To make the looks follow your own music instead: on `Kit Motion`, open Filters, and in each of
Look Prism, Look Kaleido, Look Pulse and Audio Modulator set Audio Input to Track 1 (Main Mix).

## When something is off

| What you see | Why, and what to do |
|---|---|
| OBS lists missing files after the import | The kit was imported from a drive root, from inside the zip, from a long path, or copied by hand. Unzip to a short folder (step 2) and import again; or use Search Directory... in that list and pick the kit's `media` folder. |
| The collection is called "Suite Demo Kit 2" | An earlier import is still there. Either works; the keys find the sources by id. |
| A scene key does nothing, or the Scene blend dial says Studio Mode is off | Turn Studio Mode on (step 4). |
| Keys show "Playlister missing" or "Filter not found" | Another scene collection is active: switch to Suite Demo Kit. If you renamed a filter, rename it back. |
| The looks do not move | `Kit Beat` was renamed, or its file is missing. Rename it back, or check its Properties. |
| The Speed Page shows an error page | Stream Deck was not running when OBS loaded the page. Start Stream Deck, then select the Speed Page source and press Refresh in the bar under the preview. |
| Items sit in odd places | The canvas is not 1920x1080 (step 3). |

## Credits and licences

Every clip, who made it, its licence and what was changed are in `CREDITS.md`; the same credits are
on screen in scenes 1, 4, 5 and 6. The scene collection, the profiles and the setup card are
GPL-2.0-or-later; the media made for the kit are CC BY 4.0; the stock clips keep their own
Creative Commons licences.

## Building the kit (for the repository)

The kit is built in `demo-kit/` of the streamdeck-fadester repository; nothing here touches an
installed OBS.

```
python demo-kit/build-kit.py media          # the media, into demo-kit/build/media
python demo-kit/build-kit.py roundtrip --obs <fresh folder>   # the collection, through a portable OBS 33
python demo-kit/build-kit.py check-collection
python demo-kit/build-kit.py credits        # CREDITS.md from the stock list
node --import tsx scripts/build-kit-profiles.ts   # the two profiles, into demo-kit/build/profiles
python demo-kit/build-kit.py zip --out <folder>     # Suite-Demo-Kit-1.1.zip from all of the above
python demo-kit/check-kit.py run --zip <zip> --dir <new folder>   # the install-check (TESTING.md)
```

Three inputs live only on the operator's machine and are given by flags, whose defaults (in
`build-kit.py` and `kit_obs.py`) are that machine's paths; the plan accepts this. The stock originals
the media are cut from: `--stock <your stock folder>` of `media` and `credits`. The official OBS 33
portable tree a fresh portable is copied from: `--core <the OBS 33 portable>` of `roundtrip` and
`check-kit.py run`, with the Playlister and Visual Sidechain build folders of `kit_obs.DEFAULT_PLUGINS`.
The lock file every OBS run on that machine takes: `--lock <lock file>`. On another machine pass the
flags; nothing else in the build depends on where it runs.

`kit-ids.json` holds every name and fixed id the profiles bind to; `kit-template.json` is the
collection that ships as `Suite Demo Kit.json`; `kit-layouts.json` holds the two profiles' keys.
