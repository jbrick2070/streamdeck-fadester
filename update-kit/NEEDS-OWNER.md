# Fadester 1.9.0 owner handoff

## Mac App Store · Fadester Companion

The [Suite download](https://github.com/jbrick2070/streamdeck-fadester/releases/tag/v1.9.0) is signed, notarized and public. Only the separate Mac App Store package needs signing. App Store Connect has 1.9.0 in Prepare for Submission for `io.github.jbrick2070.fadester-companion`. Keep its 13 localizations and release-after-approval setting.

The original command paused while macOS read the provisioning profile from Downloads. Check the Mac for a file or Keychain prompt. Approve it locally if it belongs to this build. If the command finishes, skip the retry. If it stalls, check that the same profile read has made no progress for several minutes and that no prompt is awaiting approval. Only in that case, interrupt the original command with Control-C and run the local recovery script in Mac Terminal.

```bash
bash ~/fadester-ci/v1.9.0-7809620/retry-store.sh
```

The script and verified profile copy are local to the Mac release folder, outside Git. This retry builds only the Store package. The expected output is `~/fadester-ci/v1.9.0-7809620/out/Fadester-Companion-1.9.0-Mac-App-Store.pkg`. Leave the package in place for validation and upload as 1.9.0 build 3. Verify the build has processed successfully, attach it to the existing version, submit for review and confirm the status. The [review notes](../tourbox/macos/panel/store/LISTING.md) describe the OBS setup and keyboard shortcuts. App Store Connect API access is configured on the Mac. Keep credentials there.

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
