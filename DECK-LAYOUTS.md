# Fadester for OBS: ready-made layouts

Fourteen layouts for the Stream Deck +, the 15-key Stream Deck and the Stream Deck Mini. Each one opens as a Stream Deck profile you can edit.

## Start here: Fadester Starter

Each deck has one layout that works the moment it opens, with nothing to set up: **Fadester Starter +** for the Stream Deck +, **Fadester Starter 15 Keys** for the 15-key deck and **Fadester Starter Mini** for the Mini. When you install Fadester for OBS, Stream Deck offers to add the starter for your deck; it does not switch to it by itself. Choose it in Stream Deck's profile list (top of the Stream Deck window), or open it as below: it is first in the list, marked **Start here**.

- **Fadester Starter +** and **Fadester Starter 15 Keys** switch scenes with one press (previous, next, random and numbered scenes) and handle your audio; see [Scene Desk (Regular Mode)](#scene-desk-regular-mode).
- **Fadester Starter Mini** picks a source, shows or hides it and fades your audio; see [Source Desk](#source-desk-either-mode).

## Open one

<img src="docs/images/open-layout-steps.svg" alt="Open a ready-made layout in three steps: 1, click any Fadester for OBS key to open its settings; 2, click the line at the foot of the page, then Ready-made layouts; 3, choose a layout and press Open this layout." width="900">

1. **Click any Fadester for OBS key** in Stream Deck to open its settings.
2. **Click the line at the foot of the page** (it shows the version and the connection) and open **Ready-made layouts**.
3. **Choose a layout and press Open this layout** (the button under the list). Your deck switches to it.

Each layout in the list shows a picture of its keys and dials, one line on what it is for, **Needs Studio Mode** where it does, and **You choose after loading: …** where some keys ship without a source or filter.

That's it. The plugin connects to OBS by itself when OBS runs on the same computer with its WebSocket server on ([README, *Three steps to the first working key*](README.md#three-steps-to-the-first-working-key)); every layout uses that one connection.

Quick start in other languages: [Deutsch](docs/quickstart/de.md#layouts) · [Español](docs/quickstart/es.md#layouts) · [Français](docs/quickstart/fr.md#layouts) · [Italiano](docs/quickstart/it.md#layouts) · [日本語](docs/quickstart/ja.md#layouts) · [한국어](docs/quickstart/ko.md#layouts) · [Nederlands](docs/quickstart/nl.md#layouts) · [Português (Brasil)](docs/quickstart/pt-BR.md#layouts) · [Русский](docs/quickstart/ru.md#layouts) · [Türkçe](docs/quickstart/tr.md#layouts) · [简体中文](docs/quickstart/zh-CN.md#layouts) · [繁體中文](docs/quickstart/zh-TW.md#layouts)

- **The first time**, a line at the top of the settings page, **New deck? Fill it with a ready-made layout**, leads to the same place.
- **A Studio Mode layout** offers **Turn on Studio Mode and open** (or **Prepare Preview and open** when Studio Mode is already on) and prepares Preview for you.
- **The second time**, the same button returns to your edited copy.
- **Names:** the list shows the layouts for your deck, the Fadester Starter first, then the others with the OBS mode in front, as in **[Studio Mode] Scene Desk +**; in Stream Deck's own profile list the same layout is called **Fadester — Scene Desk + (Studio Mode)**. A Fadester Starter has the same name in both.
- **By hand:** double-click a `.streamDeckProfile` file linked below; Stream Deck imports it as a new profile. The [profile library](profiles/README.md) lists every file.

## Which one

| You want to | Layout | Mode |
|---|---|---|
| Choose scenes in Preview, then send Preview to Program with Cut, the transition or the T-bar dial | [Scene Desk](#scene-desk-studio-mode) | Studio |
| Start here: switch scenes directly, no Preview | [Fadester Starter](#start-here-fadester-starter) (Plus, 15 keys) | Regular |
| One scene with many sources: show, hide and fade audio | [Source Desk](#source-desk-either-mode) | Either |
| The same with half the deck free for other plugins | [Half Source Desk](#half-source-desk-either-mode) | Either |
| Blend modes and layer order | [Creative Layer Lab](#creative-layer-lab-either-mode) | Either |
| Play, pause and skip a Playlister source | [Playlister Transport +](#playlister-transport--either-mode) | Either |
| A VJ set: scenes, layers, looks and Panic on four pages | [VJ Rig](#vj-rig-studio-mode) | Studio |

**Studio Mode** layouts use Preview and separate keys that send Preview to Program. **Regular Mode** layouts send the chosen scene straight to Program with OBS's current transition. **Either Mode** layouts work in both.

What every layout already knows:

- **Scenes.** Previous, Next and Random follow your OBS scene list from top to bottom, including scenes you add or reorder, and wrap at the ends. Random avoids the Program scene (and, in Studio layouts, the Preview scene). Scene 1, 2, 3... are positions in that list; a number beyond the end does nothing until you add a scene. Pin any key to a named scene in its settings page.
- **Audio.** Music keys and dials pick your main audio input, Mic picks a microphone, Aux picks another input. Choose a specific OBS mixer input in the key's settings page whenever you want; keep both keys of a fade pair on the same input.
- **Sources.** Source controls follow Preview in Studio Mode and the Program scene otherwise, and share the selected source. A scene's content is shared, so when Preview and Program show the same scene, layer edits change both.

## Scene Desk (Studio Mode)

[Scene Desk +](io.github.jbrick2070.fadester-for-obs.sdPlugin/profiles/plus-scene-desk-v3.streamDeckProfile) for the Stream Deck +, [Scene Desk 15 Keys](io.github.jbrick2070.fadester-for-obs.sdPlugin/profiles/buttons-scene-desk-v2.streamDeckProfile) for the 15-key deck.

Browse scenes in Preview with **Previous**, **Next** or **Random**, then press **Cut** or **Transition** to send Preview to Program. The Plus layout adds a **Scene 1** key and the T-bar dial (turn to fade from PROGRAM to PREVIEW, press to send Preview to Program at once); the 15-key layout has **Scene 1-4**. A scene key is framed red with the word PROGRAM while its scene is on Program, and green with PREVIEW while it is in Preview. Both have audio controls.

The T-bar's optional **Scene loop** queues the next scene after each transition you finish, so one dial walks through all your scenes.

## Scene Desk (Regular Mode)

[Fadester Starter +](io.github.jbrick2070.fadester-for-obs.sdPlugin/profiles/plus-scene-regular-v3.streamDeckProfile) and [Fadester Starter 15 Keys](io.github.jbrick2070.fadester-for-obs.sdPlugin/profiles/buttons-scene-regular-v2.streamDeckProfile): these are the Plus's and the 15-key deck's starters.

**Previous**, **Next**, **Random** and the numbered keys change Program at once with OBS's current transition. The Plus layout has **Scene 1-3** and mixer dials; the 15-key layout has **Scene 1-4** plus **Cut previous** and **Cut next**. No Preview and no T-bar.

## Source Desk (Either Mode)

[Source Desk +](io.github.jbrick2070.fadester-for-obs.sdPlugin/profiles/plus-source-desk-v3.streamDeckProfile) for the Stream Deck +. Layer order stays fixed.

| Column 1 | Column 2 | Column 3 | Column 4 |
|---|---|---|---|
| Previous source | Next source | Show/hide selected | Free |
| Music down | Music up | Mic down | Mic up |
| **Dial:** Select source | **Dial:** Music | **Dial:** Mic | **Dial:** Aux |

The free key is ready for a recording, replay or chat action from another plugin.

Buttons only: [Source Desk 15 Keys](io.github.jbrick2070.fadester-for-obs.sdPlugin/profiles/buttons-source-desk-v4.streamDeckProfile) has source selection and visibility on the first row, then three audio fade pairs (main audio, microphone, Aux), with six keys free. [Fadester Starter Mini](io.github.jbrick2070.fadester-for-obs.sdPlugin/profiles/mini-source-desk-v2.streamDeckProfile), the Mini's starter, uses five of six keys: previous and next source, show/hide, one audio fade pair.

A fade pair is a **0 %** key and a **100 %** key, so every audio job works without a dial.

## Half Source Desk (Either Mode)

[Half Source Desk +](io.github.jbrick2070.fadester-for-obs.sdPlugin/profiles/plus-source-half-v2.streamDeckProfile): four keys and two dials; the other four keys and two dials are empty for the OBS actions you already use.

| Column 1 | Column 2 | Column 3 | Column 4 |
|---|---|---|---|
| Previous source | Next source | Free | Free |
| Show/hide selected | Audio down | Free | Free |
| **Dial:** Select source | **Dial:** Audio | **Dial:** Free | **Dial:** Free |

Turn the audio dial to bring the level back up. [Half Source Desk 15 Keys](io.github.jbrick2070.fadester-for-obs.sdPlugin/profiles/buttons-source-half-v2.streamDeckProfile) leaves eight of fifteen keys free.

## Creative Layer Lab (Either Mode)

[Creative Layer Lab +](io.github.jbrick2070.fadester-for-obs.sdPlugin/profiles/plus-creative-layer-lab-v2.streamDeckProfile) and [Creative Layer Lab 15 Keys](io.github.jbrick2070.fadester-for-obs.sdPlugin/profiles/buttons-creative-layer-lab-v2.streamDeckProfile).

| Column 1 | Column 2 | Column 3 | Column 4 |
|---|---|---|---|
| Previous layer | Next layer | Show/hide selected | Normal blend |
| Layer down | Layer up | Previous blend | Next blend |
| **Dial:** Select layer | **Dial:** Blend mode | **Dial:** Layer order | **Dial:** Audio |

This is the one layout whose layer keys may reorder your sources (**Allow reordering** is on). Blend mode is a compositing choice (Normal, Additive, Screen, Multiply...), not a transition and not a smooth fade. **Normal blend** puts the selected layer back to normal. Keep a Source Desk for everyday use.

## Playlister Transport + (Either Mode)

[Playlister Transport +](io.github.jbrick2070.fadester-for-obs.sdPlugin/profiles/plus-playlister-transport-v1.streamDeckProfile). Six keys for one [Playlister](https://github.com/jbrick2070/obs-playlister) source (Playlister 0.5 or later in OBS).

| Column 1 | Column 2 | Column 3 | Column 4 |
|---|---|---|---|
| Previous | Next | Play / pause | Stop |
| Restart | Status | Free | Free |
| **Dial:** Free | **Dial:** Free | **Dial:** Free | **Dial:** Free |

- **The keys ship unbound:** open each key's settings page once and choose the Playlister source by name. The key keeps following it if you rename it.
- **Each key shows what OBS reports** (Playing, Paused, Stopped, Ended, Empty, with the time), *Play sent* or *Pause sent* while a press waits for OBS, and *Busy* when presses are queued. Nothing is sent while the source is missing or OBS is unreachable. Status only watches.
- **With Playlister 1.5.0 or newer** (its `get_now_next` request), **Status** and **Play / pause** carry the playing item's name instead of their own word and **Next** names the item that follows (not with Shuffle on, where Playlister chooses the next item only as it starts). With an older Playlister the keys show their own words, as before.

## VJ Rig (Studio Mode)

[VJ Rig +](io.github.jbrick2070.fadester-for-obs.sdPlugin/profiles/plus-vj-rig-v1.streamDeckProfile) or [VJ Rig 15 Keys](io.github.jbrick2070.fadester-for-obs.sdPlugin/profiles/buttons-vj-rig-v1.streamDeckProfile). Four pages, each with its own colour: **Perform** (brass), **Layers** (teal), **Visuals** (magenta), **Scenes** (violet). **Next page** sits bottom left and the red **PANIC** key bottom right on every page; no Cut or Transition key is ever next to Panic.

- **Panic** sends [Visual Sidechain](https://github.com/jbrick2070/midi-fadester/blob/main/docs/VISUAL-SIDECHAIN.md)'s own Panic (part of Midi Fadester 0.9.0 or later) through OBS's hotkeys at once. The **Restore** keys (Restore visuals) need a 0.8 s hold. Panic keys read **PANIC SENT** until Restore visuals is accepted.
- **Every filter and Playlister control ships unbound:** choose the source and its filter (or the Playlister) once in its settings page.

![The Perform page of the VJ Rig on a Stream Deck +, as an earlier version drew it (a render from the plugin's own controllers against a running OBS, not a photo; the words on the keys have changed since): Preview to Program, Previous, Next and Random scene keys, Playlister Play / pause and Next, Panic, a T-bar strip and Effect mix, Reactivity and Forest Camera dials.](docs/images/vj-rig-perform-page.png)

Stream Deck +, one row per page (keys top row / bottom row; dials):

| Page | Keys | Dials |
|---|---|---|
| Perform | Transition, Prev scene, Next scene, Random scene / Next page, Play / pause, Next clip, PANIC | Scene blend (T-bar), Effect mix, Reactivity, Music |
| Layers | Prev layer, Next layer, Show / hide, Normal blend / Next page, Prev blend, Next blend, PANIC | Select layer, Blend mode, Layer A fade, Layer B fade |
| Visuals | Look 1, Look 2, Look 3, Restore / Next page, Still, Full react, PANIC | Mix B, React B, Mix C, React C |
| Scenes | Transition, Scene 1, Scene 2, Scene 3 / Next page, Cut preview, Scene 4, PANIC | Scene blend, Music, Aux, Mic |

15 keys, three rows per page:

| Page | Row 1 | Row 2 | Row 3 |
|---|---|---|---|
| Perform | Prev scene, Next scene, Random scene, Cut preview, Transition | Mix drop, Mix full, React -, React +, Restore | Next page, Prev clip, Play / pause, Next clip, PANIC |
| Layers | Prev layer, Next layer, Show / hide, Prev blend, Next blend | A fade out, A fade in, B fade out, B fade in, Restore | Next page, Music down, Music up, Normal blend, PANIC |
| Visuals | Look 1, Look 2, Look 3, Look 4, Look 5 | Still, Full react, React -, React +, Restore | Next page, Mix -, Mix +, Mix drop, PANIC |
| Scenes | Scene 1, Scene 2, Scene 3, Scene 4, Scene 5 | Cut preview, Scene 6, Scene 7, Scene 8, Restore | Next page, Transition, Prev scene, Next scene, PANIC |

The effect dials ride a Visual Sidechain Shader Filter's Effect mix or Reactivity; press one to drop it while held. Look keys turn a filter on and off. The layer fades ride a **Color Correction** filter's opacity, so add one to each layer source you want to fade. Writes move gently and are refused when an Audio Modulator or a fader already drives the setting.

## Good to know

- **Your edits stay.** An updated layout in a later release opens as its own profile and leaves the old one alone.
- **No host, port or password** in any layout. The shared OBS connection lives in the plugin.
- **Other plugins on the free keys:** a profile can reference another plugin's actions, but Stream Deck does not carry that plugin with the profile, so install it separately.
