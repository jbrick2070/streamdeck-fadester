# Fadester 1.9.0 owner handoff

## Mac App Store · Fadester Companion

The [public Suite](https://github.com/jbrick2070/streamdeck-fadester/releases/tag/v1.9.0) is signed, notarized and published. These steps apply only to the separate Store installer. App Store Connect has 1.9.0 in Prepare for Submission for `io.github.jbrick2070.fadester-companion`, with 13 localizations and automatic release after approval.

Apple validation returned 90255 because the installer's payload included files readable only by root. The corrected bundle passed signature and package permissions checks. SSH could not access the installer signing key. In the logged-in Mac Terminal, run this once.

```bash
bash ~/fadester-ci/fix190.sh
```

This runs `repackage-store.sh` in the release directory and prints **READY FOR APPLE** on success. The script signs the corrected package, checks the certificate and file permissions, and records its SHA-256 in `store-readable.ok`. A repeat run verifies that receipt. Use `~/fadester-ci/v1.9.0-7809620/out/Fadester-Companion-1.9.0-Mac-App-Store.pkg` only after its SHA-256 matches `store-readable.ok`. The same path holds the rejected package until signing succeeds. Validate with Apple, upload 1.9.0 build 3, confirm processing, attach it to the existing version, and submit for review. Check the review status. The [review notes](../tourbox/macos/panel/store/LISTING.md) describe the OBS setup and keyboard shortcuts. The App Store Connect API is configured on the Mac. Keep credentials there.

## Store submissions

The packages are local build outputs excluded from Git. Use the copies on the Windows build PC in `C:\streamdeck-fadester\release\v1.9.0\assets\`. The [13-language draft copy](release-1.9.0/store-copy.md) includes English reviewer notes and links to each Microsoft What’s New field. No native speaker has reviewed these drafts. Keep the existing public listings where they are already accurate.

The verified SHA-256 hashes for store uploads are

```text
4cd6c857bca9158536ae404718975fad029711e9921726393553997153304dca  FadesterCompanion_1.9.0.0_x64.msix
ed2085faeeb6479bf5985d37f1214b1bfcb8b3f476c65e4f8cd94d2f1220f9f1  io.github.jbrick2070.fadester-for-obs.streamDeckPlugin
eddbcd7e51c7b8d91a571677ec65eb5b148cac5e1c27fd8aa7802b441654aad8  vjster-chrome-extension-1.9.0.zip
```

### Chrome Web Store · VJster

Google requires the publisher to complete **Verify it’s you** in the Chrome Web Store tab. No upload has been made for this update.

- Upload `C:\streamdeck-fadester\release\v1.9.0\assets\vjster-chrome-extension-1.9.0.zip` to item `daohboebokfmamkblejcpbblfnaijgnb`. The [public listing](https://chromewebstore.google.com/detail/vjster/daohboebokfmamkblejcpbblfnaijgnb) showed 1.8.1 on December 19. It already supports multiple sites.
- In the [dashboard](https://chrome.google.com/webstore/devconsole), check that the live and pending versions are lower. Choose **Package → Upload new package**, check the [permission answers and links](../docs/vjster/STORE.md), preserve visibility and submit. The ZIP supplies localized short descriptions. For this update highlight reconnection, last paused video and timeout messages.
- For [API access](https://developer.chrome.com/docs/webstore/using-api), enable Chrome Web Store API in Google Cloud, authorize a service account in the correct publisher’s settings or authorize OAuth for the Chrome Web Store scope, and configure the publisher ID. Save credentials outside the repository.

### Microsoft Store · Fadester Companion

- Submission 13 for product `9PN7D3P2X7F4` is live according to [Partner Center](https://partner.microsoft.com/en-us/dashboard/products/9PN7D3P2X7F4/overview). The uploaded package is `C:\streamdeck-fadester\release\v1.9.0\assets\FadesterCompanion_1.9.0.0_x64.msix`. All 13 What’s New fields were verified. It published automatically after approval. Do not create another submission for this build.
- [English listing and certification notes](../tourbox/store/LISTING.md) · [12 additional listings](../tourbox/store/LISTING-translations.md) · [Artwork](../tourbox/store/listing/). Keep the runFullTrust explanation. Store builds have no GitHub update switch.
- For the [packaged app submission API](https://learn.microsoft.com/en-us/windows/uwp/monetize/create-and-manage-submissions-using-windows-store-services), associate an Entra application with this Partner Center account, grant submission access and configure its tenant, client ID and credential in private storage.

### Elgato Marketplace · Fadester for OBS

On December 19, Maker Console showed 1.8.3 as published. The **Create version** button is disabled for the holiday pause. Elgato says submissions will reopen in the new year.

- In [Maker Console](https://maker.elgato.com/), open **Products → Fadester for OBS** and [create a new version](https://docs.elgato.com/maker-console/managing-products/) when submissions are open. Upload `C:\streamdeck-fadester\release\v1.9.0\assets\io.github.jbrick2070.fadester-for-obs.streamDeckPlugin`. The manifest version is `1.9.0.0`.
- Paste the [English release notes and reviewer steps](release-1.9.0/store-copy.md). Verify the [listing description, screenshots and support URL](../PUBLISHING.md#elgato-marketplace), then submit. In the existing Marketplace description, remove the outdated statement that the Chrome Web Store version supports only YouTube. The public VJster 1.8.1 release already supports multiple sites. Avoid promising an automatic installation.
- Use the existing publisher’s Maker account with product access. No automated submission integration was available here.
