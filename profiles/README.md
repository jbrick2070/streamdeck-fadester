# The Fadester layout library

Fourteen ready-made layouts ship inside the plugin for the Stream Deck +, the 15-key Stream Deck and the Stream Deck Mini. One per deck is its **Fadester Starter** (**Fadester Starter +**, **Fadester Starter 15 Keys**, **Fadester Starter Mini**): when the plugin installs, Stream Deck offers to add it, without switching to it. **The easy way to open any layout** is from any Fadester for OBS key's settings: click the line at the foot of the page, open **Ready-made layouts**, choose, press **Open this layout** ([DECK-LAYOUTS.md](../DECK-LAYOUTS.md#open-one), which also shows each layout key by key). This page is for importing a file by hand and for the people who build the files.

## Import a file by hand

1. **Double-click the file.** Pick the `.streamDeckProfile` for your deck in the table below; Stream Deck imports it as a new profile.
2. **Connect OBS (usually nothing to do).** With OBS on the same computer, Fadester signs in with the password OBS saved. For an OBS elsewhere, open one Fadester key's settings, click the line at the foot of the page, open **OBS on another computer, or another port**, fill in the host, the port and OBS's WebSocket password and press **Save for all controls & test**. Every Fadester control on every profile shares that connection.
3. **Press the keys.** Scene keys follow your OBS scene list; Music, Mic and Aux controls have found your mixer inputs.

That's it.

Quick start in other languages: [Deutsch](../docs/quickstart/de.md#profiles) · [Español](../docs/quickstart/es.md#profiles) · [Français](../docs/quickstart/fr.md#profiles) · [Italiano](../docs/quickstart/it.md#profiles) · [日本語](../docs/quickstart/ja.md#profiles) · [한국어](../docs/quickstart/ko.md#profiles) · [Nederlands](../docs/quickstart/nl.md#profiles) · [Português (Brasil)](../docs/quickstart/pt-BR.md#profiles) · [Русский](../docs/quickstart/ru.md#profiles) · [Türkçe](../docs/quickstart/tr.md#profiles) · [简体中文](../docs/quickstart/zh-CN.md#profiles) · [繁體中文](../docs/quickstart/zh-TW.md#profiles)

Then, if you like:

- Change any key in its settings page; keep both keys of a fade pair on the same input.
- The keys of the Playlister Transport and VJ Rig layouts ship unbound: open each one's settings page once and choose the source, filter or Playlister.
- Put your other actions on the empty keys and dials.

Opening a layout from the settings page does the same, and the second time returns you to your edited copy. A later release's updated layout opens as its own profile; your old one and its edits stay.

## The fourteen files

| Layout | Mode | Deck | Keys and dials used | What it is for |
|---|---|---|---|---|
| [Source Desk +](../io.github.jbrick2070.fadester-for-obs.sdPlugin/profiles/plus-source-desk-v3.streamDeckProfile) | Either | Stream Deck + | 7 keys, 4 dials | Browse sources, show/hide, three mixer dials, mic and music fade pairs. |
| [Half Source Desk +](../io.github.jbrick2070.fadester-for-obs.sdPlugin/profiles/plus-source-half-v2.streamDeckProfile) | Either | Stream Deck + | 4 keys, 2 dials | The same for one mixer input, with half the deck free. |
| [Source Desk 15 Keys](../io.github.jbrick2070.fadester-for-obs.sdPlugin/profiles/buttons-source-desk-v4.streamDeckProfile) | Either | 15 keys | 9 keys | Browse sources and three audio fade pairs; six keys free. |
| [Half Source Desk 15 Keys](../io.github.jbrick2070.fadester-for-obs.sdPlugin/profiles/buttons-source-half-v2.streamDeckProfile) | Either | 15 keys | 7 keys | Browse sources, show/hide, mic and music fade pairs; eight keys free. |
| [Fadester Starter Mini](../io.github.jbrick2070.fadester-for-obs.sdPlugin/profiles/mini-source-desk-v2.streamDeckProfile) | Either (starter) | Mini | 5 keys | The Mini's starter: previous and next source, show/hide, one audio fade pair. |
| [Creative Layer Lab +](../io.github.jbrick2070.fadester-for-obs.sdPlugin/profiles/plus-creative-layer-lab-v2.streamDeckProfile) | Either | Stream Deck + | 8 keys, 4 dials | Blend modes and layer order, plus source selection and audio. |
| [Creative Layer Lab 15 Keys](../io.github.jbrick2070.fadester-for-obs.sdPlugin/profiles/buttons-creative-layer-lab-v2.streamDeckProfile) | Either | 15 keys | 12 keys | The same through buttons, plus mic and music fade pairs. |
| [Scene Desk +](../io.github.jbrick2070.fadester-for-obs.sdPlugin/profiles/plus-scene-desk-v3.streamDeckProfile) | Studio | Stream Deck + | 8 keys, 3 dials | Previous, next and random Preview scene, Cut, Transition, Scene 1, the T-bar and mixer dials. |
| [Scene Desk 15 Keys](../io.github.jbrick2070.fadester-for-obs.sdPlugin/profiles/buttons-scene-desk-v2.streamDeckProfile) | Studio | 15 keys | 13 keys | Previous, next and random Preview scene, Cut, Transition, Scene 1-4, audio fade pairs. |
| [Fadester Starter +](../io.github.jbrick2070.fadester-for-obs.sdPlugin/profiles/plus-scene-regular-v3.streamDeckProfile) | Either (starter) | Stream Deck + | 8 keys, 3 dials | The Plus's starter: straight to the previous, next, random or numbered scene (1-3); mixer dials. |
| [Fadester Starter 15 Keys](../io.github.jbrick2070.fadester-for-obs.sdPlugin/profiles/buttons-scene-regular-v2.streamDeckProfile) | Either (starter) | 15 keys | 13 keys | The 15-key starter: the same with Scene 1-4, Cut previous and Cut next, audio fade pairs. |
| [Playlister Transport +](../io.github.jbrick2070.fadester-for-obs.sdPlugin/profiles/plus-playlister-transport-v1.streamDeckProfile) | Either | Stream Deck + | 6 keys | Previous, next, play/pause, stop, restart and status for one Playlister source. |
| [VJ Rig +](../io.github.jbrick2070.fadester-for-obs.sdPlugin/profiles/plus-vj-rig-v1.streamDeckProfile) | Studio | Stream Deck + | 4 pages of 8 keys and 4 dials | Perform, Layers, Visuals and Scenes pages; Panic on the same key on every page. |
| [VJ Rig 15 Keys](../io.github.jbrick2070.fadester-for-obs.sdPlugin/profiles/buttons-vj-rig-v1.streamDeckProfile) | Studio | 15 keys | 4 pages of 15 keys | The same four pages through buttons. |

Every other profile name carries its mode: **Studio Mode**, **Regular Mode** or **Either Mode**. A Fadester Starter is called just that and works with Studio Mode on or off (the Plus and 15-key starters' scene keys go straight to Program, as the Regular Mode Scene Desk's do). No file holds a host, a port, a password or a device serial number.

## Good to know: next to other plugins

The half layouts leave real empty keys for the OBS actions and tools you already use: recording, replay, chat, a transform. A profile can reference another plugin's actions, but Stream Deck does not carry that plugin inside the profile, so these layouts ship with Fadester actions only and the rest is yours to add.

## For developers: rebuilding the files

`layouts.json` in this folder is the source of truth. Run:

```powershell
node --import tsx scripts/build-profiles.ts
```

- The builder writes the `.streamDeckProfile` archives into the plugin's `profiles/` folder, plus `catalog.json` and `manifest-entries.json` here. It uses fixed IDs so the output is the same every time, rejects invalid positions and action IDs, and never reads or edits installed user profiles.
- Each profile ZIP holds a root `*.sdProfile/manifest.json` with `Device`, `Name`, `Pages` and `Version: "3.0"`; each page has `Controllers`, `Icon` and `Name`, with actions keyed by `column,row`. Device model values come from the default profiles the installed Stream Deck app ships.
- A layout marked `"starter": true` in `layouts.json` is its deck's Fadester Starter; the build checks there is exactly one each for the Stream Deck + (device type 7), the 15-key deck (0) and the Mini (1), and that each works at once (one page, no Studio Mode, nothing left to choose). Its manifest entry gets `AutoInstall: true`, so Stream Deck offers it when it installs the plugin; every other entry has `AutoInstall: false` and is installed the first time it is opened from a settings page. All of them keep `DontAutoSwitchWhenInstalled: true` (Stream Deck never switches to a layout by itself) and `Readonly: false`. A layout's manifest `Name` (`profiles/<slug>-v<revision>`) is its identity: renaming the shown name (`name`) keeps it, so an update adds no second copy; `formerNames` lets OpenDeck recognise a starter made under an earlier name.
- The builder also rewrites the `Profiles` list of the plugin manifest to match `manifest-entries.json` and refreshes its copy for OpenAction, `assets/manifest.json`, as `npm run suite:assemble` also does, and writes `src/types/layout-guide.generated.ts`, from which the settings pages draw each layout's picture and what is chosen after loading.
- Elgato's [Profiles SDK guide](https://docs.elgato.com/streamdeck/sdk/guides/profiles/) covers bundling exported profiles in a plugin, and the [manifest profile reference](https://docs.elgato.com/streamdeck/sdk/references/manifest/#profile) the device type, editability and install behaviour. Elgato's [profile guidance](https://docs.elgato.com/stream-deck/profiles/getting-started/) explains that other plugins a profile uses must be installed separately.
