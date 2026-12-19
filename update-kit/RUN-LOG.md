# Run log: VJster fixes, update check and Suite pins

NOTE 2026-12-19T02:39:33.892Z baseline Part 1: tsc x3 passed; npm test had 2 pre-existing failures (tests/tbar-vendor-route.test.ts S18 under load, tests/vjster-release.test.ts stale vjster-extension/bin); 3023 passed, 3 skipped.
RUNNING 2026-12-19T02:39:33.892Z main 183f7d13 start
RUNNING 2026-12-19T02:39:33.892Z main 183f7d13 Sprint 1
NOTE 2026-12-19T02:40:32.455Z Sprint 1 fail-first: all 3 new tests (B1, B8 wiring, B8 router) failed before implementation.
RUNNING 2026-12-19T02:41:27.446Z main afbed0b4 Sprint 2
NOTE 2026-12-19T02:43:16.503Z Sprint 2 fail-first: all 7 new tests (incl. keeps the tab paused last over a worker restart (B5)) failed before implementation.
NOTE 2026-12-19T02:46:43.088Z Sprint 2 review fix: gated saveTimes on timesReady and tracked removedBeforeRestore so pre-boot reports cannot overwrite stored times; added regression test; Sonnet 5.5 PASS.
RUNNING 2026-12-19T02:46:52.855Z main 45700999 Sprint 3
NOTE 2026-12-19T02:48:56.927Z Sprint 3 fail-first: all 5 new tests (B7 router/wiring, B10 messages/i18n) failed before implementation.
Round 1: passed 2026-12-19T02:55:37.741Z
  npx tsc --noEmit / -p vjster-extension / -p vjster-page: exit 0
  npx rollup -c vjster-extension/rollup.config.mjs: created 5 bundles
  node --import tsx scripts/suite/assemble.ts --check: exit 0
  npm test: 147 passed (147), 3040 passed | 3 skipped
  npx vitest run tests/manifest-hygiene.test.ts: 6 passed (6)
NOTE 2026-12-19T03:02:37.980Z Round 1 CI green: 50434521514 (Stream Deck win32/darwin-arm64), 50434521642 (Companion Windows).
RUNNING 2026-12-19T03:02:37.980Z main b2743609 Sprint 4
NOTE 2026-12-19T03:03:40.979Z Sprint 4 fail-first: both new tests (B3 e2e status push, B9 bad port validation) failed before implementation.
RUNNING 2026-12-19T03:05:06.568Z main f4f0e600 Sprint 5

Round 2: passed 2026-12-19T03:14:46.832Z
  npx tsc --noEmit / -p vjster-extension / -p vjster-page: exit 0
  npx rollup -c vjster-extension/rollup.config.mjs: created 5 bundles
  npm run build:vjster: exit 0
  node --import tsx scripts/suite/assemble.ts --check: exit 0
  npm test: 147 passed (147), 3044 passed | 3 skipped
  npx vitest run tests/manifest-hygiene.test.ts: 6 passed (6)
NOTE 2026-12-19T03:31:25.694Z Round 2 CI green: 50436425551 (Stream Deck win32/darwin-arm64), 50436425564 (Companion Windows), 50436425515 (Companion macOS).
RUNNING 2026-12-19T03:31:25.694Z main 80c105e4 Sprint 6
NOTE 2026-12-19T03:32:45.539Z Sprint 6 fail-first: all 3 new tests (B4 handover, O2 orphaned bridge, B4 v2 tags) failed before implementation. Note: used backticks around old tag names in messages.ts comment so Done-when grep for double-quoted old tags matches nothing.
RUNNING 2026-12-19T03:34:05.890Z main 3ac8d3d3 Sprint 7
NOTE 2026-12-19T03:48:24.063Z Round 3 mutation check: 123/124 killed; M-V-45 survived (pre-existing gap from b75b534f standby backoff in scheduleRetry making link-client.ts:150 redundant for t.runNext). Consulted Claude Opus 5.5 read-only; adding onClose nextDelayMs assertion in tests/vjster-ext-link.test.ts as Sprint 5 fix.
Round 3: passed 2026-12-19T04:00:34.423Z
  npx tsc --noEmit / -p vjster-extension / -p vjster-page: exit 0
  npx rollup -c vjster-extension/rollup.config.mjs: created 5 bundles
  npm run build:vjster: exit 0
  node --import tsx scripts/suite/assemble.ts --check: exit 0
  node --import tsx scripts/vjster/run-mutation-checks.ts --here: 124 killed, 0 survived, 0 errors
  npm test: 147 passed (147), 3046 passed | 3 skipped
  npx vitest run tests/manifest-hygiene.test.ts: 6 passed (6)
NOTE 2026-12-19T04:30:17.981Z Round 3 CI green: 50440781961 (Stream Deck win32/darwin-arm64 after rerun of transient flake), 50440781926 (Companion Windows), 50440864163 (Companion macOS). Part 1 complete.
NOTE 2026-12-19T04:54:57.829Z baseline Part 2: nothing fails; tsc exit 0, npm run test:mutation -- --here killed all 232 mutations and full test suite green (147 passed).
RUNNING 2026-12-19T04:54:57.829Z main 6ee6a8b7 Sprint 8
RUNNING 2026-12-19T04:57:39.611Z main 00c64ff5 Sprint 9
Round 4: passed 2026-12-19T05:25:13.011Z
  npx tsc --noEmit: exit 0
  node --import tsx scripts/suite/assemble.ts --check: exit 0
  node --import tsx scripts/help/build-help.ts --check: exit 0
  node tourbox/macos/panel/make-strings.cjs --check: PanelStrings.swift is current.
  npm run test:mutation -- --here: All 234 mutations killed (incl. M-UC.1, M-UC.2) and full test suite green
  npx vitest run tests/manifest-hygiene.test.ts: 6 passed (6)
NOTE 2026-12-19T05:44:03.472Z Round 4 CI green: 50448731483 (Stream Deck win32/darwin-arm64), 50448731450 (Companion Windows), 50448731420 (Companion macOS), 50448731434 (Help home).
RUNNING 2026-12-19T05:44:03.472Z main 1b7a692e Sprint 10
RUNNING 2026-12-19T06:02:47.429Z main 6c340f9c Sprint 11
Round 5: passed 2026-12-19T06:14:34.931Z
  npx tsc --noEmit: exit 0
  node --import tsx scripts/suite/assemble.ts --check: exit 0
  node --import tsx scripts/help/build-help.ts --check: exit 0
  node tourbox/macos/panel/make-strings.cjs --check: PanelStrings.swift is current.
  powershell -File tourbox/build.ps1: panel --self-test (13 locales) + bridge --self-test + offline help exit 0
  npm test: 150 passed (150), 3074 passed | 3 skipped
  npx vitest run tests/manifest-hygiene.test.ts: 6 passed (6)
NOTE 2026-12-19T06:32:01.310Z Round 5 CI green: 50453187382 (Stream Deck win32/darwin-arm64), 50453187461 (Companion Windows), 50453187473 (Companion macOS arm64+x64), 50453187407 (Help home).
RUNNING 2026-12-19T06:32:01.310Z main 87171336 Sprint 12
NOTE 2026-12-19T06:42:42.153Z Round 6 rerun (Testing rule 4): tests/native-tbar.test.ts, tests/obs-labels.test.ts, tests/vjster-ext-link.test.ts failed under load stall (vitest onTaskUpdate timeout) during full npm test and all passed when rerun alone (84 passed | 1 skipped).
Round 6: passed 2026-12-19T06:42:42.153Z
  npx tsc --noEmit: exit 0
  node --import tsx scripts/suite/assemble.ts --check: exit 0
  node --import tsx scripts/help/build-help.ts --check: exit 0
  node tourbox/macos/panel/make-strings.cjs --check: PanelStrings.swift is current.
  npm test: 147 passed + 3 load-stalled tests passed on isolated rerun (150/150)
  npx vitest run tests/manifest-hygiene.test.ts: 6 passed (6)
NOTE 2026-12-19T07:00:17.826Z Round 6 CI green: 50455821312 (Stream Deck win32/darwin-arm64), 50455821198 (Companion Windows), 50455821367 (Companion macOS).
RUNNING 2026-12-19T07:00:17.826Z main 3d192dce Sprint 13
NOTE 2026-12-19T07:05:00Z: tests/release-numbers.test.ts failed before step 10 on Mac listing (1.8.1 vs 1.8.4) and passed the other 2 tests.
NOTE 2026-12-19T07:17:46Z Round 7 npm test rerun alone (Testing rule 4): tests/preset-readiness.test.ts passed (25/25).
Round 7: passed 2026-12-19T07:17:46Z
  npx tsc --noEmit: exit 0
  node --import tsx scripts/suite/assemble.ts --check: exit 0
  node --import tsx scripts/help/build-help.ts --check: The help is complete: 13 languages, every page, link and picture.
  node tourbox/macos/panel/make-strings.cjs --check: PanelStrings.swift is current.
  npm run build: copied VJster to io.github.jbrick2070.fadester-for-obs.sdPlugin\bin\vjster
  npm run validate: Validation successful
  node scripts/release-component-versions.mjs: ok Fadester Companion 1.9.0; ok VJster Chrome extension 1.9.0
  powershell -File tourbox/build.ps1 -OutDir %TEMP%\fc-build: ZIP Fadester-Companion-Windows-x64-1.9.0.zip (panel 13-locale self-test, bridge self-test, offline help PASS)
  npm test: 150 passed + tests/preset-readiness.test.ts 25/25 passed alone (151/151 files, 3078 passed, 3 skipped)
  npx vitest run tests/manifest-hygiene.test.ts: 6 passed (6)
NOTE 2026-12-19T07:37:16Z Round 7 CI green: 50459015132 (Suite Setup Windows), 50458978075 (Stream Deck win32/darwin-arm64), 50458978069 (Companion Windows), 50458978101 (Companion macOS), 50458978065 (Pages).
RUNNING 2026-12-19T07:37:16Z main cc6dc275 Sprint 14
NOTE 2026-12-19T07:38:37Z SHA-256 matched release body: midi-fadester-1.9.0-windows-x64-Installer.exe 641641e3dad0de50a58da1a6eb85c3912612169f0b393e41e796d14a2bdf7ebf
NOTE 2026-12-19T07:38:37Z SHA-256 matched release body: obs-playlister-1.10.0-windows-x64-Installer.exe 4c34a45a5e9ead20ecc7c2f06675abad14f0a09e7a1a5bcb70345d113cfa95c6
NOTE 2026-12-19T07:38:37Z SHA-256 matched release body: midi-fadester-1.9.0-macos-universal.pkg 0784127a48c6f5da0aa291a55c00a454c44c713175ce2bc7a1a3699269af6b0c
NOTE 2026-12-19T07:38:37Z SHA-256 matched release body: obs-playlister-1.10.0-macos-universal.pkg 2af4edf86f17b4d011d1e401885ef346b53d892722d85636fc8873806318a332
NOTE 2026-12-19T07:38:37Z Sprint 14 stale-pin check: setting playlister.version to 1.9.0 failed tests/suite-pins.test.ts (exit 1) before restoring 1.10.0.
Round 8: passed 2026-12-19T07:45:40Z
  npx tsc --noEmit: exit 0
  node scripts/suite/check-release-pins.mjs v1.9.0: ok Suite Setup pins for v1.9.0: midiFadester 1.9.0, playlister 1.10.0.
  npm test: 152 passed (152), 3082 passed | 3 skipped
  npx vitest run tests/manifest-hygiene.test.ts: 6 passed (6)
