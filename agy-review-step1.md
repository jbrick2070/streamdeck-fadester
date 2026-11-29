# Review: onboarding step 1 (Fadester Starter layouts)

Read-only review. Do NOT edit, create or delete any file and do NOT run shell commands. Use only file viewing, directory listing and search inside this folder. Do not open .ico, .bmp, .exe or .png files.

This folder holds branch `onboarding-starter` (one commit on top of main): the Stream Deck plugin now auto-offers one "Fadester Starter" layout per device (AutoInstall on plus-scene-regular, buttons-scene-regular, mini-source-desk), renames them "Fadester Starter +", "Fadester Starter 15 Keys", "Fadester Starter Mini", replaces the property inspector's layout drop-down with cards that explain each layout (picture, one-line purpose, "Needs Studio Mode", "You choose after loading", starter first with "Start here"), and fixes the unbound filter dial title. See CHANGELOG.md (Unreleased), profiles/layouts.json, profiles/, scripts/build-profiles.ts, the property inspector under io.github.jbrick2070.fadester-for-obs.sdPlugin/ui/, src/gfx/direct-obs-renderer.ts, tests/onboarding-starter.test.ts.

Owner rules: teach people what they need; people may have any controller; Apple/Google consumer simplicity (not a developer console); 13 languages; never "Take" or its translation as an action name; instructions name the label and where it is.

Check: correctness against Elgato's Stream Deck SDK profile rules (AutoInstall, DontAutoSwitchWhenInstalled, profile identity across updates), the generator now rewriting manifest.json, OpenDeck compatibility, the card UI's wording in all 13 languages (natural, consistent, no "Take"), accessibility, tests that could pass for the wrong reason, and anything over-built or confusing.

Answer per finding: `N. [MUST | SHOULD | NOTE] statement / Where / Why / Change`, then `TOTAL: x MUST, y SHOULD, z NOTE`, and a line with only `CONVERGED` if nothing is left.
