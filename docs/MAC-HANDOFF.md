# Paste this into Claude Code on the other Mac

You are continuing work on my repo **jbrick2070/streamdeck-fadester** (Fadester for OBS, Fadester Companion and the Fadester Suite). Clone it and work on **`main`**, the repo's only branch (pull it first if you cloned earlier). Run `npm ci` in the repo before any of its Node checks. Read `installer/macos/README.md` and `docs/MAC-APP-STORE.md` first; they describe everything below in detail.

## Goal

I want the Fadester suite on the Mac with **no friction**, and I **really want Fadester Companion in the Mac App Store**. Two deliverables:

1. **A signed, notarized Mac download of the whole suite:** `Fadester-Suite-<version>-macOS.dmg`, containing "Fadester Suite Setup.app".
2. **A Mac App Store edition of Fadester Companion**, sandboxed, submitted for review.

## What is already done (on the branch)

- `installer/macos/build-suite.sh` builds `Fadester-Suite-<version>-macOS.pkg`, which contains:
  - Midi Fadester 1.8.0 and Playlister 1.7.0, each from its own release `.pkg`, SHA-256-pinned in `installer/macos/components.json`
  - Fadester for OBS 1.8.1 (`.streamDeckPlugin`): a postinstall opens it, so Stream Deck imports it
  - Fadester Companion 1.8.1 for arm64 and x64, from this repo's release ZIPs

  Everything installs into the user's home folder, so no administrator password is needed. `--sign-app` re-signs every program inside with Developer ID and the hardened runtime (`installer/macos/signing/sign-tree.sh`, plus `dotnet-host.entitlements` for the .NET host). `--sign` signs the package, and `--notarize <profile>` notarizes and staples it.
- `installer/macos/setup-app/` holds the setup app and its build script:
  - `Setup.swift`: a single-window SwiftUI app with a switch for each part, pre-switched by what the Mac has (the same rules as the Windows Suite Setup). It waits while OBS or Companion is open, runs `/usr/sbin/installer -target CurrentUserHomeDirectory` with a choice file, and shows a finish page with "Open Fadester Companion".
  - `build.sh`: wraps the package into the app, builds a universal binary, makes the app icon and the `.dmg`, and takes `--sign` and `--notarize`.
  - `--self-test` checks the rules. `--snapshot <folder>` renders each page in light and dark for review.
- Tested on the first Mac, unsigned:
  - Every self-test passes.
  - A real install worked: Midi Fadester updated from 1.7.0 to 1.8.0, Stream Deck imported Fadester for OBS 1.8.1, and Companion 1.8.1 landed in `~/Applications` and launched.
  - One bug was fixed: the package's "OBS is open" check misfired; it now uses `system.applications.all()`.
- Developer ID Application and Developer ID Installer certificates exist for team **C2QJ3SGZST** (they expire 2028-01-05). Their private keys are **only in the first Mac's keychain**.
- The sandbox test, recorded in `docs/MAC-APP-STORE.md`, shows that Companion works in the App Sandbox when:
  - the panel has `app-sandbox`, `network.client`, `network.server` and `files.downloads.read-write`
  - every child (the .NET `FadesterMacHost` and the Shortcuts helper) has `app-sandbox` + `inherit`, and the host also has `cs.allow-jit`, `cs.allow-unsigned-executable-memory` and `cs.disable-library-validation`

  Its self-tests and the fake-OBS discovery check pass that way. A sandboxed app cannot read `~/Library/Application Support/obs-studio`, and cannot use Accessibility.
- **The store edition's build and T-bar are done** (Part 2, steps 1 and 3a): `tourbox/macos/panel/build.sh --store` builds `tourbox/macos/panel/build/store/Fadester Companion.app` with no native T-bar helper and no Accessibility step; its T-bar goes through Midi Fadester (`FadesterMacHost --no-native-tbar`). The store host needs only `app-sandbox` + `inherit` + `cs.allow-jit` (tested sandboxed under the hardened runtime). It is ad-hoc signed so far.

## Part 1: sign and notarize the suite download

1. **Signing identities on this Mac.** Check with `security find-identity -v -p codesigning`. If there's no "Developer ID Application: Jeffrey Aaron Brick (C2QJ3SGZST)", stop and ask me which way to go:
   - **(a)** I export both identities as a `.p12` from Keychain Access on the first Mac and bring them over.
   - **(b)** We create new Developer ID certificates for this Mac at developer.apple.com → Certificates. I'm signed in to Chrome. Make a CSR with openssl, upload it, download the `.cer`, then import the key and certificate into the login keychain. Note: `security import` needs the key in traditional PKCS#1 form (`openssl rsa -traditional`).
   Ask me before creating any certificate.
2. **Notarization profile.** Check `xcrun notarytool history --keychain-profile fadester`. If it's missing, tell me to run this myself (it asks for an app-specific password from account.apple.com; never type passwords for me):
   `xcrun notarytool store-credentials fadester --apple-id <my Apple ID> --team-id C2QJ3SGZST`
3. **Build:**
   ```bash
   installer/macos/build-suite.sh out --sign "Developer ID Installer: Jeffrey Aaron Brick (C2QJ3SGZST)" --sign-app "Developer ID Application: Jeffrey Aaron Brick (C2QJ3SGZST)" --notarize fadester
   installer/macos/setup-app/build.sh out/Fadester-Suite-1.8.1-macOS.pkg out --sign "Developer ID Application: Jeffrey Aaron Brick (C2QJ3SGZST)" --notarize fadester
   ```
   The first `codesign` use triggers a keychain pop-up; I click **Always Allow**.
4. **If notarization rejects something**, run `xcrun notarytool log <id> --keychain-profile fadester`, fix the cause in `sign-tree.sh` or the build, and rebuild. Re-signed Companion must still pass the checks `tourbox/macos/package.sh` runs: panel, host, T-bar and shortcuts `--self-test`, plus `node tourbox/macos/panel/tests/discovery-server.mjs`. Run them on the signed copy. The .NET host must work under the hardened runtime.
5. **Verify:** `spctl -a -vv -t install` on the pkg, `spctl -a -vv` on the app, `xcrun stapler validate` on the dmg. Then open the dmg and run Fadester Suite Setup by clicking **Install** in its window. Check that no Gatekeeper warning appears. Before installing, tell me what will change on this Mac.
6. **Add a CI job** in `.github/workflows/release.yml`, modelled on the `companion-macos` job, that builds the dmg unsigned on macOS. Signing in CI needs secrets: ask me before adding any.

## Part 2: App Store edition of Fadester Companion

Follow `docs/MAC-APP-STORE.md` → "The plan":
1. **Store build** of Companion: **done** (`tourbox/macos/panel/build.sh --store`; see `tourbox/macos/panel/README.md`). Its bundle ID defaults to `io.github.jbrick2070.fadester-companion` (`FADESTER_STORE_BUNDLE_ID` overrides it); ask me before registering it. Rebuild it after steps 2 and 4.
2. **OBS password**: **done** (store edition only; `ObsAccess`, `ObsKeychain`; docs/MAC-APP-STORE.md, plan item 2). The password field is kept in the Keychain, and **Choose OBS settings folder…** remembers the `obs-studio` folder as a security-scoped bookmark. Try both once by hand in the signed store build: type the password, quit and reopen (it is filled in); then clear it, choose the folder, and check that OBS connects.
3. **Preset reading.** Already done on the branch (commit f5e2781): presets unpack in-process with zlib. The TourBox light can only use "Console running / not running" unless I pick Console's folder.
3a. **The host without the native T-bar**: **done** (`--no-native-tbar`, `TbarSignIn.WithoutHelper`; docs/TBAR-SAFETY-CONTRACT.md, "No helper"). Test it once by hand with OBS and Midi Fadester 1.8.0: the T-bar moves with the Dial; with Midi Fadester removed, the panel says the T-bar works only through Midi Fadester, and Fade and Cut still work.
4. **Plugins link**: **done** (store edition only, one link to the latest release). Suite Setup also never installs a second Companion beside the store edition. Owner's decision: one installer per platform (the Suite); the Mac App Store has Companion only.
5. Keep the download edition unchanged, and keep all 13 languages for any new strings: see `tourbox/macos/panel/mac-strings.json` and `make-strings.cjs`, and run the repo's tests (`npm test`).
6. **Store signing.** It needs a **Mac App Distribution** (or Apple Distribution) and a **Mac Installer Distribution** certificate, plus a Mac App Store provisioning profile for the new bundle ID. Ask me before creating any of them or registering the bundle ID. Then: `tourbox/macos/panel/build.sh --store --sign "Apple Distribution: Jeffrey Aaron Brick (C2QJ3SGZST)" --profile <file>.provisionprofile`, and `productbuild --component "<app>" /Applications --sign "3rd Party Mac Developer Installer: …" <out>.pkg` (or the Mac Installer Distribution name your certificate shows). The `--store` build is for this Mac's chip; for the store, build on both chips or make the host and helpers universal (lipo) before upload.
7. **App Store Connect.** I'm signed in to Chrome. **Ask me before creating the app record** and before submitting anything. Prepare:
   - privacy details (no data collected)
   - screenshots from `--snapshot`-style renders or the real window
   - review notes saying OBS and TourBox Console are required, how to test without a TourBox (keyboard shortcuts), and a demo video if review asks
8. **Upload** with Transporter or Xcode once I approve.

## Rules

- Work directly on `main`; make no other branches. Commit as you go; push only when I say so.
- Never close OBS, Stream Deck or Fadester Companion yourself; ask me.
- Never type my passwords or app-specific passwords; I do that.
- Don't change sharing or settings on my Apple accounts beyond what a step above says, and ask first.
- When you finish, tell me what is signed, notarized and verified, and what is not.
