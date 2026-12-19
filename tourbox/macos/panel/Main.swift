// SPDX-License-Identifier: GPL-2.0-or-later
import AppKit

@MainActor enum LifecycleTests {
    static func run(executable: URL) async throws {
        try await exercise(executable: executable, password: "token-test-only", fastFailure: false)
        try await exercise(executable: executable, password: "1", fastFailure: false)
        try await exercise(executable: executable, password: "token-test-only", fastFailure: true)
        print("PASS: owned child READY/open-pipe quit, numeric-password control frames, log redaction and immediate startup-failure output. No actual host, OBS, helpers or GUI.")
    }
    private static func exercise(executable: URL, password: String, fastFailure: Bool) async throws {
        let host = HostController()
        try await withCheckedThrowingContinuation { (continuation: CheckedContinuation<Void, Error>) in
            var finished = false, armed = false, redacted = false
            var meterRead = false, layerRead = false, privateFrameLogged = false
            func complete(_ result: Result<Void, Error>) {
                guard !finished else { return }; finished = true; continuation.resume(with: result)
            }
            let original = fastFailure ? "ERROR: synthetic startup failure token-test-only" : "Test token-test-only"
            host.line = { text in
                if text == redact(original, secret: password) { redacted = true }
                if text.hasPrefix(Readiness.pickedMarker) || text.hasPrefix("VS-METER:") || text == "SETTINGS-RELOADED" {
                    privateFrameLogged = true
                }
            }
            host.meter = { meterRead = $0.hasPrefix("Visual Sidechain: 120 BPM") }
            host.pickedLayers = { picks in
                layerRead = picks.count == 1 && picks[0].layer == 1 && picks[0].scene == "Scene 1" && picks[0].source == "Source 1"
            }
            host.changed = { text, _ in
                if text.hasPrefix("Connected") { armed = host.launchPassword == password; host.stop() }
            }
            host.exited = {
                let observed = fastFailure ? !armed && !meterRead && !layerRead : armed && meterRead && layerRead
                complete(observed && host.launchPassword.isEmpty && redacted && !privateFrameLogged ? .success(()) : .failure(PanelFailure.message("Host lifecycle test lost status, control data or final redacted output.")))
            }
            do { try host.launch(executable: executable, arguments: [fastFailure ? "--self-test-host-fail-child" : "--self-test-host-child"], password: password) }
            catch { complete(.failure(error)) }
            DispatchQueue.main.asyncAfter(deadline: .now() + 10) {
                guard !finished else { return }; host.stop(); complete(.failure(PanelFailure.message("Host lifecycle test timed out.")))
            }
        }
    }
}

@main @MainActor enum Main {
    static func main() {
        // --language CODE picks the panel's language, as on Windows; without it, the Mac's first preferred language.
        let args = PanelText.choose(from: Array(CommandLine.arguments.dropFirst()))
        if args == ["--self-test-host-fail-child"] { print("ERROR: synthetic startup failure token-test-only"); fflush(stdout); exit(1) }
        if args == ["--self-test-host-child"] {
            print("Test token-test-only")
            print("SETTINGS-RELOADED")
            print("VS-METER: active 120 1 2 100 50 0 25")
            print(#"LAYER-PICKED {"layer":1,"scene":"Scene 1","source":"Source 1"}"#)
            print("READY 1")
            fflush(stdout)
            while let line = readLine() { if line == "quit" { print("STOPPED"); fflush(stdout); return } }
            return
        }
        if args == ["--self-test"] {
            Task {
                do {
                    try PanelText.selfTest()
                    try RuntimePaths.helpSelfTest()
                    try RuntimePaths.selfTest(resources: Bundle.main.resourceURL ?? Bundle.main.bundleURL)
                    try SetupDiagramView.selfTest()
                    try LightStripLayout.selfTest()
                    // The checks compare English words, whatever language this Mac uses.
                    PanelText.use("en")
                    try ModelTests.run()
                    try LocalFiles.presetSaveSelfTest()
                    try LocalFiles.obsTokenSelfTest()
                    try ObsAccess.selfTest()
#if !FADESTER_STORE
                    try UpdateCheck.selfTest()
#endif
                    try await LifecycleTests.run(executable: URL(fileURLWithPath: CommandLine.arguments[0]))
                    exit(0)
                } catch { fputs("\(error)\n", stderr); exit(1) }
            }
            dispatchMain()
        }
        if args.count == 2 && args[0] == "--self-test-discovery", let port = Int(args[1]) {
            Task {
                do {
                    guard let secret = ProcessInfo.processInfo.environment["FADESTER_TEST_PASSWORD"], !secret.isEmpty else { throw PanelFailure.message("Synthetic discovery test password missing.") }
                    let client = try ObsDiscovery(port: port), catalog = try await client.scan(password: secret)
                    guard catalog.scenes == ["Opening", "Guest"], catalog.audio == ["Music • 音楽"], catalog.media == ["Clips"], catalog.items["Guest"] == ["Lower third"], catalog.program == "Opening", catalog.preview == "Guest", catalog.studio else { throw PanelFailure.message("Synthetic catalog did not match expected roles.") }
                    guard catalog.visualSidechain == "VS-METER: active 128 1 3 100 50 0 25" else { throw PanelFailure.message("Synthetic Visual Sidechain meter did not match.") }
                    print("PASS: authenticated read-only WebSocket discovery, non-audio rejection, media NONE handling, the Visual Sidechain meter and Unicode names against the fake server."); exit(0)
                } catch { fputs("Synthetic discovery check failed.\n", stderr); exit(1) }
            }
            dispatchMain()
        }
        // The fake-OBS check of what discovery says before it signs in (tests/discovery-server.mjs): the problem code, from OBS's hello.
        if args.count == 2 && args[0] == "--self-test-discovery-refusal", let port = Int(args[1]) {
            Task {
                do {
                    let client = try ObsDiscovery(port: port)
                    _ = try await client.scan(password: ProcessInfo.processInfo.environment["FADESTER_TEST_PASSWORD"] ?? "")
                    print("REFUSAL: none"); exit(1)
                } catch let failure as PanelFailure { print("REFUSAL: \(failure.code ?? "message")"); exit(0) }
                catch { print("REFUSAL: other"); exit(1) }
            }
            dispatchMain()
        }
        if (3...6).contains(args.count) && args[0] == "--render-preview" {
            let app = NSApplication.shared; app.setActivationPolicy(.prohibited); app.appearance = NSAppearance(named: .aqua)
            do {
                try Panel(preview: true).render(to: URL(fileURLWithPath: args[1]))
                try Panel(preview: true).render(to: URL(fileURLWithPath: args[2]), tab: 1)
                if args.count >= 4 { try Panel(preview: true).render(to: URL(fileURLWithPath: args[3]), tab: 2) }
                if args.count >= 5 {
                    let previewSaved = URL(fileURLWithPath: "/Users/operator/Downloads/OBS Fadester for TourBox.tb")
                    let guide = TourBoxImportWindow(savedPreset: previewSaved, consoleInstalled: true, onSavePreset: { nil }, onOpenConsole: {}, onDownloadConsole: {})
                    try guide.renderPreview(to: URL(fileURLWithPath: args[4]), time: 2.05)
                    if args.count == 6 {
                        try guide.renderPreview(to: URL(fileURLWithPath: args[5]), time: 8.45)
                    }
                }
                print("Rendered offline Fadester Companion previews using synthetic names. No window shown, settings read or OBS connection.")
            } catch { fputs("Preview rendering failed: \(error)\n", stderr); exit(1) }
            return
        }
        guard args.isEmpty else { fputs("Use no arguments for Fadester Companion (optionally --language CODE), or --self-test for offline checks.\n", stderr); exit(2) }
        let app = NSApplication.shared, delegate = Panel()
        app.setActivationPolicy(.regular); app.delegate = delegate
        // The footer's Appearance choice (Match system, Light or Dark), before any window shows.
        AppearanceChoice.saved.apply()
        // The usual Mac menus. Without an Edit menu Command-V, Command-C and Command-A do nothing in the password, video
        // and extension fields; without About nothing in the menu bar says which version this is.
        let menu = NSMenu(), item = NSMenuItem(), application = NSMenu()
        application.addItem(withTitle: L("macMenuAbout"), action: #selector(NSApplication.orderFrontStandardAboutPanel(_:)), keyEquivalent: "")
        application.addItem(.separator())
        application.addItem(withTitle: L("macMenuHide"), action: #selector(NSApplication.hide(_:)), keyEquivalent: "h")
        application.addItem(.separator())
        application.addItem(withTitle: L("macQuit"), action: #selector(NSApplication.terminate(_:)), keyEquivalent: "q")
        item.submenu = application; menu.addItem(item)
        let editItem = NSMenuItem(), edit = NSMenu(title: L("macMenuEdit"))
        edit.addItem(withTitle: L("macMenuUndo"), action: Selector(("undo:")), keyEquivalent: "z")
        let redo = edit.addItem(withTitle: L("macMenuRedo"), action: Selector(("redo:")), keyEquivalent: "z")
        redo.keyEquivalentModifierMask = [.command, .shift]
        edit.addItem(.separator())
        edit.addItem(withTitle: L("macMenuCut"), action: #selector(NSText.cut(_:)), keyEquivalent: "x")
        edit.addItem(withTitle: L("macUiCopy"), action: #selector(NSText.copy(_:)), keyEquivalent: "c")
        edit.addItem(withTitle: L("macMenuPaste"), action: #selector(NSText.paste(_:)), keyEquivalent: "v")
        edit.addItem(withTitle: L("macMenuSelectAll"), action: #selector(NSText.selectAll(_:)), keyEquivalent: "a")
        editItem.submenu = edit; menu.addItem(editItem)
        let windowItem = NSMenuItem(), windows = NSMenu(title: L("macMenuWindow"))
        windows.addItem(withTitle: L("macMenuMinimize"), action: #selector(NSWindow.performMiniaturize(_:)), keyEquivalent: "m")
        windows.addItem(withTitle: L("macMenuZoom"), action: #selector(NSWindow.performZoom(_:)), keyEquivalent: "")
        windowItem.submenu = windows; menu.addItem(windowItem)
        // The Mac's own Help menu, with Command-? as in every Mac app: the same page as the window's Help button.
        let helpItem = NSMenuItem(), helpMenu = NSMenu(title: L("help"))
        let helpEntry = helpMenu.addItem(withTitle: L("help"), action: #selector(Panel.openHelp), keyEquivalent: "?")
        helpEntry.target = delegate
        helpItem.submenu = helpMenu; menu.addItem(helpItem)
        app.mainMenu = menu; app.windowsMenu = windows; app.helpMenu = helpMenu
        withExtendedLifetime(delegate) { app.run() }
    }
}
