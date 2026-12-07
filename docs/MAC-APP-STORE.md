# Fadester Companion in the Mac App Store: what it takes

Status, 2026-12-06: the store build exists (`tourbox/macos/panel/build.sh --store`, ad-hoc signed and tested), with
its "Connect to OBS" step (2). The owner has the store certificates and is registering the bundle identifier, the
provisioning profile and the App Store Connect record. Still to do: store signing (5) and App Store Connect (6).
Listing materials (description, privacy, review notes, screenshots): `tourbox/macos/panel/store/LISTING.md`.

## The short answer

**Fadester Companion can go in the Mac App Store as an edition of its own; the Suite cannot.** Every Mac App Store app
runs in the App Sandbox (App Review Guidelines 2.4.5). A sandboxed app cannot install into other apps' folders, so the
OBS plugins and the Stream Deck plugin keep coming from the notarized Fadester Suite download
(`installer/macos/README.md`). Companion itself is mostly sandbox-friendly; one feature, the native T-bar helper, is not, and the
store edition does without it: its T-bar goes through Midi Fadester.

## What Companion does today, checked against the sandbox

| What Companion does | Where | In the sandbox |
| --- | --- | --- |
| TourBox shortcuts | `input/Main.swift`: `RegisterEventHotKey` | **Works.** Carbon hot keys need no Accessibility and are allowed in the sandbox. |
| Talks to OBS (obs-websocket, `127.0.0.1:4455`) | the .NET host | **Works** with `com.apple.security.network.client`. |
| VJster link and the whole-mix port (listens on 127.0.0.1) | `bridge/VjsterLink.cs`, `MixProtocolServer.cs` | **Works** with `com.apple.security.network.server`. |
| Reads OBS's WebSocket port and password | `ObsAccess` in `panel/Model.swift` (`~/Library/Application Support/obs-studio/plugin_config/obs-websocket/config.json`) | **Blocked**, outside the container. **Done:** the store edition takes a typed password (kept in the Keychain) or reads the file through the `obs-studio` folder picked once in an open panel (security-scoped bookmark). Plan item 2. |
| Reads TourBox Console's presets to light "preset imported" | `panel/Model.swift:1185-1238` | **Blocked.** The TourBox light can only say "Console running" / "not running", or ask once for the folder (bookmark). |
| Saves the `.tb` preset to Downloads | `panel/Panel.swift:1942` | **Works** with `com.apple.security.files.downloads.read-write`. |
| Runs `/usr/bin/gzip` to read a preset | `panel/Model.swift:1157, 1170` | **Replace** with `Compression`/zlib in-process (a sandboxed child process inherits the sandbox; simpler to not spawn). |
| Starts the .NET host and two helper apps | `panel/HostController.swift:160` | **Works** if each is signed with `com.apple.security.app-sandbox` + `com.apple.security.inherit`. The host also needs `com.apple.security.cs.allow-jit`. |
| Native T-bar: reads and moves OBS's T-bar | `native/Main.swift`, `AXSlider.swift` (Accessibility, `AXIsProcessTrusted`) | **Not possible.** A sandboxed app cannot control another app through Accessibility. The store edition leaves the helper out; its T-bar works through Midi Fadester's T-bar requests over obs-websocket (`FadesterMacHost --no-native-tbar`), the same route the Stream Deck plugin uses. |
| Open at Login | `SMAppService.mainApp` | **Works.** |
| Opens OBS, TourBox Console, help pages | `NSWorkspace` | **Works.** |
| Looks for running apps | `NSRunningApplication` | **Works.** |

## Sandbox test (2026-12-06, Companion 1.8.1 release build, ad-hoc signed with sandbox entitlements)

| Check | Result |
| --- | --- |
| Panel `--self-test`, sandboxed (`app-sandbox`, `network.client`, `network.server`, `files.downloads.read-write`) | **PASS** |
| OBS discovery against the fake OBS (`panel/tests/discovery-server.mjs`), sandboxed panel | **PASS**: WebSocket sign-in and 12 read-only requests over 127.0.0.1 |
| `FadesterMacHost --self-test` with its own sandbox | **Crash at launch** (`_libsecinit_appsandbox`, SIGTRAP): a bare executable has no bundle identity to make a container from |
| `FadesterMacHost --self-test` launched by a sandboxed parent, signed `app-sandbox` + `inherit` + `cs.allow-jit` + `cs.allow-unsigned-executable-memory` + `cs.disable-library-validation` | **PASS**, including the authenticated fake-OBS transport: .NET 8 runs in the sandbox |
| Shortcuts helper with its own sandbox | Fails: cannot read `map.json` in the parent app's bundle |
| Shortcuts helper with `app-sandbox` + `inherit`, launched by a sandboxed parent | **PASS** |
| Reading `~/Library/Application Support/obs-studio` from the sandbox | **Not readable** (home is the container), as expected |

| The store build's host (`app-sandbox` + `inherit` + `cs.allow-jit` **only**), hardened runtime, launched by a sandboxed parent | **PASS**: all host self-tests, including the T-bar Midi Fadester route fuzz |
| The store build's Shortcuts helper (`app-sandbox` + `inherit`), launched by a sandboxed parent | **PASS** |

So the store edition signs every child with `app-sandbox` + `inherit` (the host also with `cs.allow-jit`, which is
enough), and only the panel carries the real entitlements (`tourbox/macos/panel/store/*.entitlements`). The test left three empty, macOS-protected containers in
`~/Library/Containers` (`io.github.jbrick2070.fadester-tourbox.panel`, `.shortcuts`, `.sandbox-probe`); they are
harmless.

## The plan

1. **A `--store` build of Companion**: done. `tourbox/macos/panel/build.sh --store` builds `build/store/Fadester
   Companion.app`: no T-bar helper app; Info.plist `FadesterEdition=store`, which the panel reads in one place
   (`Edition` in `HostController.swift`): no Accessibility prompt, light, "Grant…" button or Setup step, the controls
   start without Accessibility, and the cue hint drops the Accessibility clause (`macCueHintStore`, 13 languages);
   bundle identifier `io.github.jbrick2070.fadester-companion` (override with `FADESTER_STORE_BUNDLE_ID`; **not yet
   registered**), its Shortcuts helper `<id>.shortcuts`, the host `<id>.host`; `LSApplicationCategoryType` Utilities;
   build number from `FADESTER_BUILD_NUMBER`. Universal (2026-12-06): the panel and the Shortcuts helper hold both
   chips; .NET makes no universal single-file program, so the app carries one host per chip (`host-arm64`,
   `host-x64`), and `RuntimePaths.host` picks this Mac's. The self-tests run before the sandbox is applied; the build checks
   each part's entitlements and that the helper is absent. `--sign "Apple Distribution: …" --profile <file>` signs
   for upload: it embeds the profile and adds its application and team identifiers to the panel's entitlements.
2. **OBS password without reading OBS's files**: done. Only in the store edition (`Edition.keepsPassword`,
   `readsObsFiles`), the Setup tab's OBS fold says "Type the password OBS shows under Tools → WebSocket Server Settings
   → Show Connect Info. Fadester Companion keeps it in your Keychain. Or choose OBS's settings folder once…"
   (`macPasswordHintStore`, 13 languages):
   - The password field is filled from the Keychain at launch and written to it on Save, Start and a scan that signed
     in; an empty field at Save or Start removes it (`ObsKeychain`: generic password, data-protection keychain, the login
     keychain for an ad-hoc test build that has no application identifier). Never in `panel-config.json`.
   - **Choose OBS settings folder…** opens an open panel in `~/Library/Application Support/obs-studio`. The chosen folder
     (`obs-studio`, `plugin_config` or `obs-websocket`) must hold obs-websocket's `config.json`. It is remembered as a
     read-only security-scoped bookmark (`obs-settings-folder.bookmark` in the container;
     `com.apple.security.files.bookmarks.app-scope`), and from then on the port and the password come from it as in
     the download edition (`ObsAccess.configData`). The fold then names the folder (`macObsFolderChosen`).
   - The download edition is unchanged: it reads OBS's file directly and never saves a typed password. Panel
     self-test: `ObsAccess.selfTest` (the three folders, a wrong folder, the bookmark), never the real Keychain or OBS.
   - Not yet tried by hand in the signed, sandboxed app (the open panel and the Keychain prompt need a person).
3. **Presets in-process**: done (commit f5e2781): `PresetAge.unzip`/`shipped` use zlib, identical to `gzip -dc` on
   all 26 shipped presets.
3a. **The host without the native T-bar**: done (owner: the T-bar belongs in the store version; design reviewed by
   Fable). `FadesterMacHost --run --no-native-tbar` (exclusive with `--native-app` and `--mix-only`) makes no
   `MacNativeTBar` or `TbarGate`. One rule, `TbarSignIn.WithoutHelper`: where today's helper path would be chosen, the
   T-bar is off (nothing fenced again, nothing written) and the panel says "This Fadester Companion moves the T-bar
   only through Midi Fadester in OBS: install or update it from the Fadester Suite. Fade and Cut work."
   (`tbTbarNoHelper`, 13 languages). With Midi Fadester in OBS the T-bar works exactly as on its route today
   (docs/TBAR-SAFETY-CONTRACT.md, "No helper"); every other control is unchanged. Host self-tests X6, X6b, X6c.
4. **"Get the OBS plugins" link**: done. The store edition's Setup tab has one secondary link, "For the T-bar and the
   full features, install the free OBS plugins from the Fadester Suite." with **Get the OBS plugins…**, opening
   `RuntimePaths.suiteDownload` (the latest release) in the browser (a link, not an install; one link only, guideline
   4.2.2). Fadester Suite Setup never installs a second Companion beside the store edition
   (installer/macos/README.md, "Never two Companions"); `tests/mac-store-edition.test.ts` keeps the store identifier
   the same in the build, Setup and the package.
5. **Signing for the store**: an **Apple Distribution** (or Mac App Distribution) certificate and a **Mac Installer
   Distribution** certificate, a Mac App Store provisioning profile for a new bundle ID, then `productbuild --component`
   and upload with Transporter or `xcrun altool`/`notarytool`'s successor in Xcode.
6. **App Store Connect**: a new app record (the owner creates it), privacy details (no data collected), screenshots,
   review notes that explain OBS and TourBox Console are needed and how to test without the hardware.

## Risks

- Review may ask for a demo video, because the reviewer has no TourBox. Plan one.
- The .NET runtime in a sandbox needs care with its temporary folder (`DOTNET_BUNDLE_EXTRACT_BASE_DIR` inside the
  container) if the host is ever published with native libraries to extract.
- Two Mac editions (store and download) share settings only if the download edition moves its settings into an app
  group; otherwise a person who switches sets up again.
