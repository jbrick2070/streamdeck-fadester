# Distribution and Marketplace readiness

Checked against Elgato's official documentation on 28 October 2026. The current work is a development build for operator acceptance, not a Marketplace submission. Changes to the Stream Deck UI are expected after hands-on testing.

## Keep the plugins independently updateable

| Component | Install location/runtime | Role |
|---|---|---|
| Midi Fadester | OBS Studio 33 on Windows x64 and macOS 13.0+ | Optional integration that owns slots, MIDI control, filter bindings and the vendor API. Since 0.9.0 it also carries Visual Sidechain (audio modulation, shader effects, Tape Deck), which can consume Midi's 18 slots or expose numeric filter settings for Midi to control. |
| Playlister | OBS Studio | Optional media source that plays a running order of clips; the Playlister keys drive it. |
| Fadester for OBS | Stream Deck 7.6+ on Windows 10+ and macOS 13.5+ (and OpenDeck) | Provides dial/key controls, a Neo Info Bar display, VJster actions, and configuration. Updates independently of the OBS plugins. |

Use one coordinated setup guide and a compatibility matrix. Fadester Suite Setup offers Midi Fadester (with Visual Sidechain) and Playlister as separate choices, and each plugin keeps its own version, uninstall behavior and downloads. Do not bundle OBS binaries into the Stream Deck plugin. Keep the two OBS plugins optional for users who need only one. For Stream Deck users, clearly disclose that Midi Fadester is optional for the main OBS controls and required for its two optional actions, and that Playlister is needed only for the Playlister keys.

Retain the existing plugin/action UUIDs (`io.github.jbrick2070.fadester-for-obs`, the same for the Marketplace, GitHub, Suite Setup and OpenDeck; up to 0.9.x it was `com.jbrick2070.fadester-for-obs`: see "Elgato Marketplace"). Use a new package version when publishing an update; do not change identities to distribute a revised implementation. Keep development packages off Marketplace until the operator signs off on real hardware behavior.

## Operator acceptance before submission

- Test on the actual Stream Deck +: rotation, fine/coarse steps, short press, hold, touch rails, and immediate/timed keys. Specifically confirm that zero aborts a partial T-bar throw and Finish commits it.
- Test the Neo Info Bar on a real Stream Deck Neo, including scene changes, Studio Mode changes, disconnection, and reconnection. Confirm the display stays readable with long scene names.
- Confirm Clean FX resets enabled filters in either bank, leaves audio/opacity/A/B controls unchanged, and handles missing/re-added filters. Check custom All FX labels and mapped units.
- Configure a slot entirely in the inspector; test partial ranges, full-range reset, enabled state, calibration, save/reopen, rapid source changes and catalog failures. Pending edits must stay intact.
- Exercise wrong password, disconnected OBS, reconnect and Midi 0.3 compatibility. Confirm the exact required OBS/Stream Deck versions and Windows support in the listing.
- Load a controller profile only in a disposable test setup: it replaces all slot assignments. Keep unsupported physical controllers marked Beta.

The browser harness and automated suites help catch regressions but do not replace this device pass. Live OBS runs use this machine's one test OBS: `npm run test:obs-live` and `npm run opendeck:parity` here, and Midi Fadester's own `scripts/run-live-selftest.ps1` in that repository ([docs/SUITE.md](docs/SUITE.md)).

## Packaging and submission

Run `npm test`, `npx tsc --noEmit`, `npm run build`, `npm run validate`, and `npm run test:mutation`, then `npm run pack`. Packaging produces a `.streamDeckPlugin` file; it does not publish or install the plugin. Elgato's CLI validates and bundles the `.sdPlugin` directory. [Official distribution guide](https://docs.elgato.com/streamdeck/sdk/introduction/distribution/).

Review the plugin metadata, names, icons, feedback and inspector behavior. Action settings should save on change; the explicit Apply control here edits a shared OBS configuration, not the action's saved settings. Confirm readable touch targets, validation feedback, and action-list icon styling before submission. Ensure the manifest Author matches the chosen Maker organization. [Official plugin guidelines](https://docs.elgato.com/guidelines/stream-deck/plugins/).

Prepare the package, name/description, release notes, support/setup links, a 1920×960 PNG thumbnail, and three gallery items using the required image/video formats. The product already exists in Maker Console (see "Elgato Marketplace" below): an update is **Create version** on that product, never a new product. Its name and monetization were chosen when it was created and are not freely editable in Maker Console. No account, agreement, upload or submission is performed by this integration task. [Official submission guide](https://docs.elgato.com/maker-console/submitting-products/).

Use screenshots from the final approved UI and real hardware, not the fake-server harness as evidence of device verification. Keep a public setup/troubleshooting page explaining how to enable OBS WebSocket and connect, and how to install optional Midi Fadester and Visual Sidechain integrations. Publish only after the operator has approved the hardware pass and Elgato has completed its review.

## Elgato Marketplace

The Marketplace product's ID is `io.github.jbrick2070.fadester-for-obs`, the same as every other download (GitHub, Suite Setup, OpenDeck): one package serves them all. `com.jbrick2070.fadester-for-obs` was the plugin's ID up to 0.9.x; it changed in 0.10 because the OpenDeck catalogue asks for an ID on a domain the author controls. Stream Deck keeps a person's keys under the plugin's ID, so a copy from before 0.10 is a separate plugin there: Suite Setup adds no second copy beside it and says how to uninstall it (`installer/README.md`), and the README's "Upgrading from 0.9.x or earlier" says the same for a download.

Before every upload, open the product's page in Maker Console and read its ID and current version: the ID must be `io.github.jbrick2070.fadester-for-obs`, and the version the one before the release being uploaded. Then choose **Create version** on that product, upload the release's own `io.github.jbrick2070.fadester-for-obs.streamDeckPlugin` (the file attached to the GitHub release), and write the release notes from `CHANGELOG.md`. The listing's pictures and video need changing only when the window they show has changed, not for a new version number. Publishing there is the owner's word, as every release is.

Support link (owner's hand step when updating listings): in Maker Console, set the product's support/setup link to the help root, https://jbrick2070.github.io/streamdeck-fadester/help/ (it opens each person's language). The same address is the Chrome Web Store listing's support URL (docs/vjster/STORE.md) and Partner Center's (tourbox/store/LISTING.md).

### Listing description (Maker Console, General tab)

Written on 17 December 2026; at most 4,000 characters. It leads with video art, VJing and live visuals, the words people search for.

> Make video art, VJ sets and live visuals with OBS Studio and your Stream Deck. Fadester for OBS turns keys and dials into an instrument for video artists, VJs, streamers and anyone who likes to experiment: mix scenes, blend layers, play with filters and video effects, and change video speed live.
>
> It talks to OBS's built-in WebSocket server, so the main controls need no extra OBS plugin.
>
> What you can do:
>
> - Mix scenes: next, previous, random, cut, or any transition you choose. In Studio Mode, a dial works as a T-bar and fades Preview into Program.
> - Blend layers: browse a scene's sources, show or hide them, and change blend modes and layer order.
> - Play with filters: ride a filter setting on a dial, or switch a filter on and off from a key.
> - Change video speed: slow down, speed up and loop a video in Chrome, with the free VJster Chrome extension. The Chrome Web Store version works on YouTube; the GitHub download works on other video sites too.
> - Fade audio: set any OBS audio source's volume on a dial, or fade it up and down from a key.
>
> Optional extras, both free: Midi Fadester (includes Visual Sidechain, for visuals that react to sound) and Playlister (video playlists in OBS).
>
> Fourteen ready-made layouts for Stream Deck +, 15 keys and Mini open from any action's settings page; your own profiles stay as they are.

The rest of the description (setup, languages, devices, licence and the VJster link) stays as it is.

### Release notes for 1.8.3 (Maker Console)

Written on 17 December 2026 from `CHANGELOG.md`, for **Create version** in Maker Console. English only: the Marketplace listing is in English.

> Version 1.8.3:
>
> - Every action now has a short, clear description of what it controls, in all eight Stream Deck languages.
> - AI agents connected to Stream Deck 8.0 read the same descriptions, so they can find the right Fadester action more easily.
> - Corrected the descriptions of Visual Panic and Visual Sidechain Meter.
>
> Full list: https://github.com/jbrick2070/streamdeck-fadester/blob/main/CHANGELOG.md

### Release notes for 1.8.1 (Maker Console)

Written on 3 December 2026 from `CHANGELOG.md`, for **Create version** in Maker Console. English only: the Marketplace listing is in English.

> Version 1.8.1:
>
> - Fixed OBS cold-startup T-bar sign-in with Midi Fadester: when Stream Deck or OpenDeck is already running before OBS opens, the sign-in fence now backs off briefly (up to ~6.3 s across 7 attempts) while OBS's UI thread finishes loading scenes and docks instead of locking the T-bar off for that connection.
> - Save & test in Settings now joins an already-authenticated cold-start sign-in instead of timing out at 5 s.
> - Includes everything from 1.8.0 (VJster Loop Clip and A–B loop across all four VJster layouts, Chrome Side Panel support, and updated Fadester Help links across 13 languages).
>
> Full list: https://github.com/jbrick2070/streamdeck-fadester/blob/main/CHANGELOG.md

### Release notes for 1.8.0 (Maker Console)

Written on 3 December 2026 from `CHANGELOG.md`, for **Create version** in Maker Console. English only: the Marketplace listing is in English.

> Version 1.8.0:
>
> - VJster Loop: loop or unloop the current clip with one press, or set an A–B loop (**Set A** → **Set B** → **Clear**), in Chrome and in VJster's OBS Browser Source. Included on all four VJster Stream Deck layouts (and OpenDeck's optional `--layout` starter slots).
> - VJster's Chrome extension now opens a persistent Side Panel beside the video (speed, Play/Pause, Loop Clip, A–B Loop, Pin Tab and all connection settings in one place), working even when no controller app is open, plus the `;` loop hotkey.
> - Built-in Loop Clip defaults across Fadester Companion (Xbox Menu button, TourBox Side + Knob press and Tour menu) and Midi Fadester 1.8.0 (APC40 mkII Shift + Play and Fadester Desk Loop).
> - Fadester Help and store/setup links updated across all 13 languages, including a direct Microsoft Store link and Mac download guidance for Apple Silicon and Intel.
>
> Full list: https://github.com/jbrick2070/streamdeck-fadester/blob/main/CHANGELOG.md

### Release notes for 1.7.0 (Maker Console)

Written on 2 December 2026 from `CHANGELOG.md`, for **Create version** in Maker Console. English only: the Marketplace listing is in English.

> Version 1.7.0:
>
> - With Midi Fadester 1.7.0 in OBS, the T-bar dial moves OBS's own T-bar, also with OBS minimized or run as administrator. It works with any transition.
> - Pressing a key or dial opens OBS when it isn't running. You can turn this off in the settings.
> - Fadester Starter: a ready profile and layouts that explain themselves.
> - Help is one click away on every settings page, in your language.
> - Buttons and menus use OBS's own words, Preview and Program, in all 13 languages.
>
> Full list: https://github.com/jbrick2070/streamdeck-fadester/blob/main/CHANGELOG.md

## Public introduction after final acceptance

The operator wants an OBS Reddit introduction only when the workflow is final and a sizzle video introduces all three plugins. First complete the hardware pass and remaining UI changes, then capture the finished workflow. A short sequence can introduce Midi's shared controls, show Stream Deck configuring and operating them, and finish with Visual Sidechain's reactive effects and Clean. Prepare the post around that real demonstration and obtain the operator's approval before posting. No video production or public posting is part of this integration pass.

## Version numbers at a release

A tag `vX.Y.Z` releases Fadester for OBS X.Y.Z; `package.json` and the plugin's `manifest.json` must say the same (the release workflow checks it). Fadester Suite Setup carries that number too: `installer/build-suite.ps1` reads it from `package.json` (up to 0.12.16 the setup was named by its build date). Two other things are attached to every release under versions of their own, and the workflow's job **Companion and VJster extension versions moved with their code** (`scripts/release-component-versions.mjs`) stops a tag that changed one of them without raising its number. Each is compared with the release that first carried its present version:

| Component | Raise | When any of these changed since that release |
|---|---|---|
| Fadester Companion | `components.companion.version` in `installer/components.json`, and what the tests keep equal to it (`tourbox/macos/panel/Info.plist`; `tests/companion-one-name.test.ts` names the rest) | `tourbox/`, the offline help's source and generator (`docs/help-src/`, `scripts/help/`) and what it reads (`profiles/layouts.json`, `src/types/layouts.ts`, `src/types/layout-guide.generated.ts`, `src/gfx/layout-picture.ts`, `packages/streamdeck-fadester-shared/src/palette.ts`, `tests/helpers/take-verbs.ts`, the plugin's 13 locale files `io.github.jbrick2070.fadester-for-obs.sdPlugin/<language>.json`), `vjster-page/`, `src/vjster/shared/`, and the three files of `vjster-extension/src/` the OBS page is built from (`adapter-core.ts`, `link-client.ts`, `page-state.ts`) |
| VJster Chrome extension | `version` in `vjster-extension/manifest.json` | `vjster-extension/`, `src/vjster/shared/` |

Release 1.5.0 (20 November 2026, branch `release/1.5`) was the suite-wide step: every product in this repository went to 1.5.0 at once, with Midi Fadester and Playlister, so that one round of hand tests covers them all. The second and third passes before it had changed the Companion and the extension and raised neither, on purpose. Release 1.7.0 (CHANGELOG; 1.6.0 was never published) is a second suite-wide step: every product moves to 1.7.0 together, with Midi Fadester and Playlister. Between such steps each product keeps a version of its own: a release always raises Fadester for OBS (and Suite Setup with it), and the others when the table above says so (the standalone VJster plugin: when `com.jbrick2070.vjster.sdPlugin/` or `src/vjster/` changed). Do the step in this order; each line names every file that holds the number.

1. **Fadester for OBS and Fadester Suite Setup** (the tag's number, `X.Y.Z`):
   - `package.json` (`version`), then `npm install --package-lock-only` so `package-lock.json` follows (two lines change and nothing else);
   - `io.github.jbrick2070.fadester-for-obs.sdPlugin/manifest.json` (`Version`, as `X.Y.Z.0`);
   - `README.md`: the first paragraph (**Fadester for OBS X.Y.Z**); `docs/ACTIONS.md`: the example foot line (`Fadester for OBS X.Y.Z · Connected to OBS …`);
   - Suite Setup has no file of its own to edit: its file name (`Fadester-Suite-Setup-X.Y.Z-Windows-x64.exe`), its version in Windows **Installed apps** and its wizard follow `package.json`.
2. **The standalone VJster plugin**: `Version` in `com.jbrick2070.vjster.sdPlugin/manifest.json` (four parts), then `node --import tsx scripts/vjster/build-profiles.ts`: its four bundled profiles hold the version, `npm run build` does not rebuild them, and `tests/vjster-plugin-package.test.ts` calls them stale until that script has run. Then the number in the first line of `docs/vjster/README.md` (**VJster A.B.C**) and in `docs/vjster/TESTING.md` ("… `manifest.json` (A.B.C.0 today)"). The plugin is not attached to this repository's releases, so no job checks its number.
3. **The VJster Chrome extension**: `version` in `vjster-extension/manifest.json`. Nothing else holds it. (Suite Setup does not carry the extension since Suite Setup 2: its last page links to the Chrome Web Store, so `installer/components.json` has no extension pin any more.)
4. **Fadester Companion**: `components.companion.version` in `installer/components.json` and `CFBundleShortVersionString` in `tourbox/macos/panel/Info.plist`. `tests/companion-one-name.test.ts` fails when the two differ. Every build reads the number from `components.json`: the Windows ZIP (`tourbox/build.ps1`), the installer Suite Setup runs (`installer/build-suite.ps1` compiles `FadesterCompanion.iss` with it), the Store package (`tourbox/store/make-msix.ps1` puts it, as `A.B.C.0`, in place of `$VERSION$` in `AppxManifest.xml`; a `-Version` passed to the script wins, and both workflows pass that same number) and the Mac app (`tourbox/macos/panel/build.sh` writes it into the built app's `Info.plist`). Not raised, because no window shows them: the 0.1 in the `Info.plist` of the Mac helpers (`tourbox/macos/native/`, `input/`, `probe/`, `write-probe/`) and the 1.0.0.0 in `tourbox/panel/app.manifest`. The Microsoft Store listing names the version it was written for: the line under **What's new in this version** in `tourbox/store/LISTING.md`, and in `tourbox/store/LISTING-translations.md` the first paragraph and each language's **What's new** line (thirteen places). The sentences under those lines are that version's news for a Store reader, so they are written again with the number, in all thirteen languages: from the changelog's **Fadester Companion and Suite Setup** part, in the Companion's own words for its buttons and lights (`tourbox/panel/PanelText.cs`, `PanelExtraText.cs`), 1,500 characters at most per language (Partner Center's limit for that field), and with none of the verbs `tests/companion-take-verbs.test.ts` lists (it reads both files). The notes for certification in `LISTING.md` name buttons and steps of the window: read them against the new window too.
5. **Refresh the copies**: `npm run suite:assemble`. It rewrites `assets/manifest.json` (a copy of the Fadester manifest) and `io.github.jbrick2070.fadester-for-obs.sdPlugin/vjster/manifest.json` (a copy of the VJster manifest); until it has run, `tests/suite-assemble.test.ts` reports both as different. Then `npm run build`, which also rebuilds the fourteen bundled profiles of Fadester for OBS (they hold the version too, so all fourteen change and are committed).
6. **The changelog**: the **Unreleased** heading in `CHANGELOG.md` becomes the new version and date, with its first line saying which Companion and extension versions the release ships; a new, empty **Unreleased** goes above it.
7. **Check, then commit, then check the versions**: `npm test`, `npm run build` and `npm run validate` on the edited files. Commit steps 1 to 6. Only then run `node scripts/release-component-versions.mjs`: it reads the committed files (`HEAD`), not the working folder, so before the commit it still reports the old numbers and stops. It needs the whole history and the release tags. A working clone made a few commits deep is shallow (`git rev-parse --is-shallow-repository` says `true`) and may fetch no tags: then first `git fetch --unshallow --tags` (on a full clone: `git fetch --tags`). The script refuses a shallow clone: with the tags fetched and the history cut, no tag counts as an earlier release and both lines would read "a version no earlier release carries" whatever the numbers are. Both component lines must start with `ok`, and there must be no `note` line (it means no tag was found at all).
8. **After the external OBS plugin releases are published, and BEFORE tagging a suite release that advertises them**: `node installer/update-pins.mjs …` downloads each published file you name and rewrites its `version`, `file`, `url` and `sha256` in `installer/components.json` (`--sd` for `fadesterForObs`, `--midi` for `midiFadester`, `--playlister`); it changes no other file, so set the Mac pins of Midi Fadester and Playlister in `installer/macos/components.json` by hand (`installer/README.md`, "Shipping a new plugin version"). For 1.5.0 it went in two steps: Midi Fadester 1.5.0 and Playlister 1.5.0 were published first and `node installer/update-pins.mjs --midi 1.5.0 --playlister 1.5.0` ran before the tag, so the release's setup carries them; once this repository's v1.5.0 was published (a draft cannot be downloaded), `node installer/update-pins.mjs --sd 1.5.0 --ext 1.5.0` moved the other two (the extension's pin went with Suite Setup 2). For 1.8.0 (where Midi Fadester moves to 1.8.0 while Playlister stays 1.7.0), publish Midi Fadester 1.8.0 first, run `node installer/update-pins.mjs --midi 1.8.0`, update `installer/README.md` (`Shipping a new plugin version` example and `Pins wait for publication`), commit both files, run `node scripts/suite/check-release-pins.mjs v1.8.0` locally **before** creating or pushing tag `v1.8.0`, and only then tag and push (`release.yml` and `suite-installer.yml` run `check-release-pins.mjs` after a tag push to stop draft-release and Suite Setup jobs if an unpinned tag is ever pushed, whereas preventing tag pushes themselves requires running the pre-tag check or configuring a GitHub tag ruleset). Once `v1.8.0` itself is published, run `node installer/update-pins.mjs --sd 1.8.0`.

What the three pins are, until step 8 has run: the labels and hashes of the last *published* files. `midiFadester` and `playlister` decide what every Suite Setup carries, because those two installers are never built here: a setup built from a commit holds the Midi Fadester and Playlister that commit's pins name. So the setup attached to a release is as new as the pins of the tagged commit; for a setup that carries a new Midi Fadester or Playlister, publish those two first, move their pins, and tag after that. `fadesterForObs` is different: the workflow builds it from the commit (`-Candidate`), so its pin only serves a build by hand without `-Candidate` and the checksum test of `installer/tests/Test-Suite.ps1`, which downloads all three pinned files. A release that a pin points to must stay published, or that test and every build by hand fail.

Version numbers that are floors, not the current version, stay as they are unless the requirement itself changes: "VJster 0.2.1 or later", "Fadester for OBS 0.11.0", "Visual Sidechain 0.6.0" and "Stream Deck 7.6" in `demo-kit/README.md` (the phrases `demo-kit/kit_docs.py` `README_MUSTS` requires there, so change both together), "Fadester for OBS 0.12.14 (or later) and VJster 0.2.1" in `demo-kit/TESTING.md`, "Midi Fadester 0.9.0 or newer" in the plugin's texts, "Fadester for OBS 0.9.0 or later" in VJster's guides, "Playlister 0.5 or later" for the Playlister keys, and the tag in the example of `.github/workflows/suite-installer.yml`. A floor is raised only where a feature needs it, and then for that feature alone: the names of the playing and the next item on the Playlister keys need Playlister 1.5.0 or newer (its `get_now_next` request), and `README.md` and `DECK-LAYOUTS.md` say so beside the 0.5 floor, with what an older Playlister shows. The version numbers inside `tests/release-component-versions.test.ts` are a pretend history and never change.

To see what a tag would say before pushing it: `node scripts/release-component-versions.mjs` (it needs the whole history and the release tags, see step 7, and it reads the last commit, so commit first; `node scripts/release-component-versions.mjs <commit>` checks another commit).

## Live publication checklist (after publishing a tag)

Automated tests stay offline and deterministic; check these public URLs and store fields once the release and GitHub Pages deployment are live:

1. **GitHub `/releases/latest` redirects and assets:** confirm `midi-fadester/releases/latest` and `streamdeck-fadester/releases/latest` resolve to the newly published version and attach the exact release filenames (`Fadester-Suite-Setup-<version>-Windows-x64.exe`, `io.github.jbrick2070.fadester-for-obs.streamDeckPlugin`, `Fadester-Suite-<version>-macOS.dmg`, `FadesterCompanion_<version>.0_x64.msix`, `vjster-chrome-extension-<version>.zip`; one installer per platform since 2026-12-06, so no Companion ZIP). Fadester Companion's update check reads its own version from the asset name FadesterCompanion_<x.y.z>.0_x64.msix, so that file must stay attached to every release.
2. **Deployed Fadester Help fragments:** confirm `https://jbrick2070.github.io/streamdeck-fadester/help/` redirects by browser language and key `#` fragments resolve (`setup.html#get`, `vjster.html#not-connected`, `vjster.html#opendeck`, `tourbox.html`, `obs-filters.html#tubester`).
3. **Store & Gallery plain-text fields:** confirm the Chrome Web Store, Microsoft Partner Center, Elgato Maker Console and TourBox Preset Square listings carry the exact clickable Support/Help, Privacy and Microsoft Store (`https://apps.microsoft.com/detail/9PN7D3P2X7F4`) URLs, and that `tourbox/REHEARSAL.md` records physical verification of the release `.tb` preset before submitting to Preset Square.
