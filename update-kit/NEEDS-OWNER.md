# Fadester 1.9.0 owner handoff

## Mac signing

The Suite draft must keep its current visibility until the signed disk image replaces the CI copy. The release folder on the wired Mac mini contains the LF archive of tag `v1.9.0` at `7809620`, both Companion ZIPs and the packaged Stream Deck plugin. SSH could authenticate to Apple but could not use the certificate private keys in the locked login keychain.

Run this once in the logged-in Mac Terminal. If macOS requests authorization, handle it on the Mac.

```bash
bash ~/fadester-ci/v1.9.0-7809620/sign-1.9.0.sh
```

The script checks input hashes, signs the suite, notarizes it with the locally configured profile, staples and verifies the disk image, then builds the universal App Store package. It does not publish either file. Report when it finishes. Keep both outputs in place.

- `~/fadester-ci/v1.9.0-7809620/out/Fadester-Suite-1.9.0-macOS.dmg`
- `~/fadester-ci/v1.9.0-7809620/out/Fadester-Companion-1.9.0-Mac-App-Store.pkg`

### Mac App Store · Fadester Companion

App Store Connect withdrew the pending 1.8.4 review at the owner’s request. The same macOS record for `io.github.jbrick2070.fadester-companion` is set to 1.9.0 with 13 localizations. The planned replacement is build 3. Keep the current after-approval release setting. Use the signed Store package above, never the Suite disk image. The [review notes](../tourbox/macos/panel/store/LISTING.md) cover OBS setup and hardware-free shortcuts.

The App Store Connect API is configured. The Mac needs the existing distribution identities and matching provisioning profile in a session that can access the private keys. Keep the Apple API key and signing credentials outside this repository.

## Store submissions

The packages are local build outputs excluded from Git. Use the copies on the Windows build PC in `C:\streamdeck-fadester\release\v1.9.0\assets\`. The [13-language draft copy](release-1.9.0/store-copy.md) includes English reviewer notes and links to each Microsoft What’s New field. No native speaker has reviewed these drafts. Keep the existing public listings where they are already accurate.

The verified SHA-256 hashes for store uploads are

```text
4cd6c857bca9158536ae404718975fad029711e9921726393553997153304dca  FadesterCompanion_1.9.0.0_x64.msix
ed2085faeeb6479bf5985d37f1214b1bfcb8b3f476c65e4f8cd94d2f1220f9f1  io.github.jbrick2070.fadester-for-obs.streamDeckPlugin
eddbcd7e51c7b8d91a571677ec65eb5b148cac5e1c27fd8aa7802b441654aad8  vjster-chrome-extension-1.9.0.zip
```

### Chrome Web Store · VJster

- Upload `C:\streamdeck-fadester\release\v1.9.0\assets\vjster-chrome-extension-1.9.0.zip` to item `daohboebokfmamkblejcpbblfnaijgnb`. The [public listing](https://chromewebstore.google.com/detail/vjster/daohboebokfmamkblejcpbblfnaijgnb) showed 1.8.1 on December 19. It already supports multiple sites.
- In the [dashboard](https://chrome.google.com/webstore/devconsole), check that the live and pending versions are lower. Choose **Package → Upload new package**, check the [permission answers and links](../docs/vjster/STORE.md), preserve visibility and submit. The ZIP supplies localized short descriptions. For this update highlight reconnection, last paused video and timeout messages.
- For [API access](https://developer.chrome.com/docs/webstore/using-api), enable Chrome Web Store API in Google Cloud, authorize a service account in the correct publisher’s settings or authorize OAuth for the Chrome Web Store scope, and configure the publisher ID. Save credentials outside the repository.

### Microsoft Store · Fadester Companion

- Upload `C:\streamdeck-fadester\release\v1.9.0\assets\FadesterCompanion_1.9.0.0_x64.msix` to product `9PN7D3P2X7F4` in [Partner Center](https://partner.microsoft.com/dashboard/). Update its existing submission or create an update. Replace the previous x64 package, check the 13 listings and support URLs, then submit for certification.
- [English listing and certification notes](../tourbox/store/LISTING.md) · [12 additional listings](../tourbox/store/LISTING-translations.md) · [Artwork](../tourbox/store/listing/). Keep the runFullTrust explanation. Store builds have no GitHub update switch.
- For the [packaged app submission API](https://learn.microsoft.com/en-us/windows/uwp/monetize/create-and-manage-submissions-using-windows-store-services), associate an Entra application with this Partner Center account, grant submission access and configure its tenant, client ID and credential in private storage.

### Elgato Marketplace · Fadester for OBS

- In [Maker Console](https://marketplace.elgato.com/), open **Products → Fadester for OBS** and [create a new version](https://docs.elgato.com/maker-console/managing-products/) when submissions are open. Upload `C:\streamdeck-fadester\release\v1.9.0\assets\io.github.jbrick2070.fadester-for-obs.streamDeckPlugin`. The manifest version is `1.9.0.0`.
- Paste the [English release notes and reviewer steps](release-1.9.0/store-copy.md). Verify the [listing description, screenshots and support URL](../PUBLISHING.md#elgato-marketplace), then submit. The all-sites wording assumes VJster 1.8.1 or later. Avoid promising an automatic installation.
- Use the existing publisher’s Maker account with product access. No automated submission integration was available here.
