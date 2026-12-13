# Fadester Suite Setup (Mac)

One download, `Fadester-Suite-<version>-macOS.dmg`, holding **Fadester Suite Setup.app**: a single SwiftUI window
(no Installer.app wizard) that switches on what this Mac needs and installs it for the signed-in person only, with
no administrator password.

| Part | How it is installed |
| --- | --- |
| Midi Fadester, Playlister | Each plugin's own released Mac package (pinned with SHA-256 in `components.json`), its component package used unchanged, to `~/Library/Application Support/obs-studio/plugins` |
| Fadester for OBS (Stream Deck, includes VJster) | The `.streamDeckPlugin` pinned in `../components.json` is put in `~/Library/Application Support/Fadester Suite` and opened, so Stream Deck imports it itself (the person clicks Install there) |
| Fadester Companion | The release ZIP's app for this Mac's chip, to `~/Applications/Fadester Companion.app` (not relocatable) |

Every part starts switched on (owner's decision, 2026-12-06: install everything; Midi Fadester carries the T-bar for
Stream Deck and TourBox alike), also when its host app (OBS, the Stream Deck app, TourBox Console) is not found yet; the
row then says so. Only the same version starts off (switch on to repair), and a newer copy is kept. Setup never closes OBS or Fadester Companion: Install waits until they are quit.

## Build

```bash
installer/macos/build-suite.sh out --sign "Developer ID Installer: NAME (TEAMID)" \
  --sign-app "Developer ID Application: NAME (TEAMID)"
installer/macos/setup-app/build.sh out/Fadester-Suite-<version>-macOS.pkg out \
  --sign "Developer ID Application: NAME (TEAMID)" --notarize <notarytool profile>
```

`--sign-app` re-signs every program inside (the OBS plugins, Fadester Companion and its helpers, and the Mac `.node` files in the Stream Deck plugin) with the hardened
runtime and a timestamp (`signing/sign-tree.sh`; the .NET host gets `signing/dotnet-host.entitlements`), because
notarization refuses ad-hoc code; the plugin components are then rebuilt with their own identifier, version and
scripts. Notarizing needs a notarytool profile, made once by the owner:
`xcrun notarytool store-credentials fadester --apple-id <Apple ID> --team-id <TEAMID>` (asks for an app-specific
password from account.apple.com).

Without `--sign` both are unsigned/ad-hoc (fine for testing on the build Mac; another Mac shows Gatekeeper's
**Open Anyway**). Both scripts check what they built; `"Fadester Suite Setup" --self-test` checks the rules and
`--snapshot <folder>` draws every page, light and dark, for the hand check.

For a Mac-only update, pass the same `--version X.Y.Z` to both commands. Pass the two tested
Companion archives to the first command with `--companion-arm64` and `--companion-x64`.

## The one Mac installer; the App Store has Companion only

Owner's decision (2026-12-06): **one installer per platform**, and this is the Mac's. The App Store requires the App
Sandbox, and App Review forbids an app that installs other software (guidelines 2.4.5, 2.5.2): a store app cannot
install into OBS's or Stream Deck's folders. So the suite ships as this notarized download, and the Mac App Store gets
Fadester Companion alone (docs/MAC-APP-STORE.md), which installs nothing and has one link, **Get the OBS plugins…**,
to this download.

**Never two Companions.** When the App Store edition is installed (`/Applications/Fadester Companion.app` with the
identifier `io.github.jbrick2070.fadester-companion`; the App Store always installs into /Applications), Setup's Fadester Companion row is off and greyed ("App Store edition installed: it updates
itself"), and the package's own Companion choices are off and locked (`distribution.xml`, `storeCompanion()`): two
copies would fight over the OBS connection and VJster's port, as on Windows beside the Microsoft Store edition. Only
a Companion with this download's identifier counts as installed.
