// SPDX-License-Identifier: GPL-2.0-or-later
import Foundation
import Darwin
import ApplicationServices

/// Which Mac edition this app is, from Info.plist's FadesterEdition (docs/MAC-APP-STORE.md). The download edition
/// (Developer ID) moves OBS's own T-bar through the native helper, which needs Accessibility. The Mac App Store edition
/// runs in the App Sandbox, which forbids Accessibility: it ships without the helper, never asks for Accessibility, and
/// its T-bar goes only through Midi Fadester (the host's --no-native-tbar). This is the one place that decides it.
enum Edition: String {
    case download, store
    static let current = Edition(rawValue: Bundle.main.object(forInfoDictionaryKey: "FadesterEdition") as? String ?? "") ?? .download
    var usesAccessibility: Bool { self == .download }
    /// The download edition reads OBS's WebSocket settings file itself; the sandboxed store edition reads it only through
    /// the folder the person chose (ObsAccess), and keeps a typed password in the Keychain (ObsKeychain).
    var readsObsFiles: Bool { self == .download }
    var keepsPassword: Bool { self == .store }
    /// Accessibility is granted, or this edition does not use it: what every "Accessibility ready?" question asks.
    func accessibilityGranted() -> Bool { !usesAccessibility || AXIsProcessTrusted() }
}

struct RuntimePaths {
    let resources: URL
    var edition: Edition = .current
    /// The .NET host. The universal store build carries one per architecture (.NET makes no universal single-file
    /// program), in host-arm64 and host-x64 beside runtime, so the host's ../vjster/obs still finds the OBS page; the
    /// download edition, built for one chip, has it in runtime.
    var host: URL {
        let perArchitecture = resources.appendingPathComponent("\(RuntimePaths.hostFolder)/FadesterMacHost")
        return FileManager.default.fileExists(atPath: perArchitecture.path) ? perArchitecture : resources.appendingPathComponent("runtime/FadesterMacHost")
    }
    #if arch(arm64)
    static let hostFolder = "host-arm64"
    #else
    static let hostFolder = "host-x64"
    #endif
    /// The native T-bar helper; nil in the edition without it (the store edition).
    var native: URL? { edition.usesAccessibility ? resources.appendingPathComponent("runtime/Fadester Companion T-bar.app") : nil }
    var input: URL { resources.appendingPathComponent("runtime/Fadester Companion Shortcuts.app") }
    var map: URL { resources.appendingPathComponent("presets/map.json") }
    var preset: URL { resources.appendingPathComponent("presets/OBS Fadester for TourBox.tb") }
    var icons: URL { resources.appendingPathComponent("artwork/icons") }
    var vjsterObsHtml: URL { resources.appendingPathComponent("vjster/obs/player.html") }
    var vjsterObsScript: URL { resources.appendingPathComponent("vjster/obs/player.js") }
    /// The TourBox preset in the panel's language (translated labels, the same shortcuts); English when that language has none.
    var localizedPreset: URL { localized("presets/\(PanelText.locale)/OBS Fadester for TourBox.tb", fallback: preset) }
    /// The help home on the web (GitHub Pages, built from docs/help-src): what Help opens when the offline copy is missing.
    static let helpSite = "https://jbrick2070.github.io/streamdeck-fadester/help/"
    /// Where the Fadester Suite (the OBS plugins, the Stream Deck plugin and this app) is downloaded: the store
    /// edition's one "Get the OBS plugins" link.
    static let suiteDownload = "https://github.com/jbrick2070/streamdeck-fadester/releases/latest"
    /// What Help opens (the header's Help button, the menu bar icon's Help and Help → Help): the one place that names it.
    /// The help page `page` (helpPage) from the offline copy in the app (help/<language>/<page>.html, written by
    /// scripts/help/build-help.ts) in the panel's language, else the same page on the web in that language. The build
    /// checks that the app holds all 13 languages, so there is no English step in between (help everywhere, design v2, A3).
    func help(page: String) -> URL {
        let language = PanelText.locale
        let offline = resources.appendingPathComponent("help/\(language)/\(page).html")
        if FileManager.default.fileExists(atPath: offline.path) { return offline }
        return URL(string: RuntimePaths.helpSite + language + "/" + page + ".html")!
    }
    /// The help page for what is in use (design v2, A3): the Control map tab selected, or TourBox in use without mix-only
    /// (Stream Deck only), opens the TourBox page; anything else the help home. The Mac has no game controller page.
    static func helpPage(controlMapTab: Bool, tourBoxUsed: Bool, mixOnly: Bool) -> String {
        controlMapTab || (tourBoxUsed && !mixOnly) ? "tourbox" : "index"
    }
    /// The page map and the two steps, without the app (the panel's own --self-test runs it).
    static func helpSelfTest() throws {
        let rows: [(Bool, Bool, Bool, String)] = [
            (true, false, true, "tourbox"), (true, true, true, "tourbox"), (false, true, false, "tourbox"),
            (false, true, true, "index"), (false, false, false, "index"), (false, false, true, "index"),
        ]
        for (tab, used, mixOnly, page) in rows where helpPage(controlMapTab: tab, tourBoxUsed: used, mixOnly: mixOnly) != page {
            throw PanelFailure.message("Self-test: Help's page for tab \(tab), TourBox \(used), mix-only \(mixOnly) is not \(page)")
        }
        let folder = FileManager.default.temporaryDirectory.appendingPathComponent("fadester-help-\(UUID().uuidString)")
        defer { try? FileManager.default.removeItem(at: folder) }
        let previous = PanelText.locale
        defer { PanelText.use(previous) }
        for language in ["de", "en"] {
            let pages = folder.appendingPathComponent("help/\(language)")
            try FileManager.default.createDirectory(at: pages, withIntermediateDirectories: true)
            for page in ["index", "tourbox"] { try Data("x".utf8).write(to: pages.appendingPathComponent(page + ".html")) }
        }
        let paths = RuntimePaths(resources: folder)
        for page in ["index", "tourbox"] {
            PanelText.use("de")
            guard paths.help(page: page).path == folder.appendingPathComponent("help/de/\(page).html").path else { throw PanelFailure.message("Self-test: Help's offline page in the language") }
            PanelText.use("fr")
            guard paths.help(page: page).absoluteString == helpSite + "fr/\(page).html" else { throw PanelFailure.message("Self-test: Help goes to the web in the language, not to English") }
        }
    }
    private func localized(_ path: String, fallback: URL) -> URL {
        let url = resources.appendingPathComponent(path)
        return PanelText.locale != "en" && FileManager.default.fileExists(atPath: url.path) ? url : fallback
    }
    /// In the built app: every panel language but English has its own Mac preset and quick start, and English falls back.
    static func selfTest(resources: URL) throws {
        let paths = RuntimePaths(resources: resources)
        guard FileManager.default.fileExists(atPath: paths.resources.appendingPathComponent("START-HERE.html").path) else { return } // not run from the app
        // The sentence macOS shows when it asks for Downloads is there in each of the 13 languages (QA-R202).
        for language in ["en", "de", "es", "fr", "it", "ja", "ko", "nl", "pt-BR", "ru", "tr", "zh-Hans", "zh-Hant"] {
            let file = paths.resources.appendingPathComponent(language + ".lproj/InfoPlist.strings")
            guard let table = (try? String(contentsOf: file, encoding: .utf8))?.propertyListFromStringsFileFormat(), !(table["NSDownloadsFolderUsageDescription"] ?? "").isEmpty else {
                throw PanelFailure.message("Self-test: InfoPlist.strings for " + language + " is missing or has no Downloads sentence")
            }
        }
        let previous = PanelText.locale
        defer { PanelText.use(previous) }
        for locale in PanelStrings.locales {
            PanelText.use(locale)
            let presetOk = locale == "en" ? paths.localizedPreset == paths.preset : paths.localizedPreset.path.hasSuffix("/presets/\(locale)/OBS Fadester for TourBox.tb")
            // Help (the header's button, the menu bar icon's menu and the Help menu) opens this language's pages in the app.
            let helpOk = ["index", "tourbox"].allSatisfy { page in
                let url = paths.help(page: page)
                return url.isFileURL && FileManager.default.fileExists(atPath: url.path) && url.path.hasSuffix("/help/\(locale)/\(page).html")
            }
            guard presetOk && helpOk else { throw PanelFailure.message("Self-test: the \(locale) TourBox preset or Help page is missing from the app.") }
        }
    }
    func validate() throws {
        let helper = native.map { [$0.appendingPathComponent("Contents/MacOS/FadesterNativeSlider")] } ?? []
        for file in [host] + helper + [input.appendingPathComponent("Contents/MacOS/FadesterMacShortcuts"), map, preset, vjsterObsHtml, vjsterObsScript] {
            guard FileManager.default.fileExists(atPath: file.path) else { throw PanelFailure.message(L("macIncomplete")) }
        }
    }
}

/// Owns exactly one child host. It never sends an OBS action or addresses another process.
@MainActor final class HostController {
    private var process: Process?
    private var input: Pipe?
    private(set) var launchPassword = ""
    private var armed = false, obsLive = false
    // READY was seen once for the child this controller owns: a later DISARMED (a reconnect, OBS lost) is not a failed start.
    private var reachedReady = false
    private var stopping = false
    private var lastError: String?
    var changed: ((String, Bool) -> Void)?
    var line: ((String) -> Void)?
    var meter: ((String) -> Void)?
    /// Midi Fadester's word on the plugin controllers (the host's CONTROLLER-STATE lines), for the Controller light.
    var controllers: ((PluginControllers) -> Void)?
    var pickedLayers: (([(layer: Int, scene: String, source: String)]) -> Void)?
    var exited: (() -> Void)?
    var running: Bool { process != nil }
    var isArmed: Bool { armed }
    /// Armed with OBS (READY), not just for videos (VIDEO-READY, FIX-8).
    var isObsLive: Bool { armed && obsLive }

    /// Why the T-bar is not available, in the panel's words, when a host line names one of the reasons the panel can
    /// explain (Accessibility, the T-bar not at its start, Studio Mode off); nil for any other line. The host keeps
    /// every other control working and says so on an OFFLINE or T-BAR line (F-02).
    nonisolated static func tbarReason(_ text: String) -> String? {
        guard text.hasPrefix("OFFLINE:") || text.hasPrefix("T-BAR:") else { return nil }
        if text.localizedCaseInsensitiveContains("Accessibility denied") { return L("macTbarAx") }
        if text.localizedCaseInsensitiveContains("not parked at zero") { return L("macTbarZero") }
        if text.localizedCaseInsensitiveContains("expected exactly one native OBS T-bar") { return L("macTbarStudio") }
        // The store edition without Midi Fadester's T-bar requests (VendorTBar.NoHelperLine).
        if text.localizedCaseInsensitiveContains("only through Midi Fadester") { return L("tbTbarNoHelper") }
        return nil
    }

    nonisolated static func explainHostError(_ text: String) -> String {
        if text.localizedCaseInsensitiveContains("Accessibility denied") {
            return L("macHostAx")
        }
        if text.localizedCaseInsensitiveContains("not parked at zero") {
            return L("macHostTbarZero")
        }
        if text.localizedCaseInsensitiveContains("expected exactly one native OBS T-bar") {
            return L("macHostStudio")
        }
        var clean = text
        if clean.hasPrefix("ERROR: ") { clean = String(clean.dropFirst(7)) }
        if clean.hasPrefix("OFFLINE: ") { clean = String(clean.dropFirst(9)) }
        if clean.hasPrefix("initialization: ") { clean = String(clean.dropFirst(16)) }
        if clean.hasPrefix("guardFailed(\"") && clean.hasSuffix("\")") {
            clean = String(clean.dropFirst(13).dropLast(2))
        }
        clean = clean.trimmingCharacters(in: .whitespacesAndNewlines)
        return clean.isEmpty ? L("macHostStopped") : L("macHostStoppedReason", clean)
    }

    /// The host's --run arguments for this edition and these choices (the panel's self-test checks them).
    nonisolated static func runArguments(paths: RuntimePaths, config: URL, mixEnabled: Bool, mixOnly: Bool) -> [String] {
        // Stream Deck, OpenDeck and MIDI only: no shortcut helper, native T-bar or VJster (the host's --mix-only).
        if mixOnly { return ["--run", "--config", config.path, "--mix-only"] }
        // The T-bar helper when this edition has it; otherwise the host's T-bar goes only through Midi Fadester.
        let tbar = paths.native.map { ["--native-app", $0.path] } ?? ["--no-native-tbar"]
        return ["--run", "--config", config.path] + tbar + ["--input-app", paths.input.path, "--map", paths.map.path]
            + (mixEnabled ? [] : ["--no-mix-provider"])
    }
    func start(paths: RuntimePaths, config: URL, password: String, mixEnabled: Bool, mixOnly: Bool = false, extraSecrets: [String] = []) throws {
        try paths.validate()
        guard process == nil else { throw PanelFailure.message("Stop the current controls first.") }
        let args = Self.runArguments(paths: paths, config: config, mixEnabled: mixEnabled, mixOnly: mixOnly)
        try launch(executable: paths.host, arguments: args, password: password, extraSecrets: extraSecrets)
    }
    func launch(executable: URL, arguments: [String], password: String, extraSecrets: [String] = []) throws {
        guard process == nil else { throw PanelFailure.message("A child host is already owned.") }
        let child = Process(), output = Pipe(), commands = Pipe(), drained = DispatchGroup()
        var environment = ProcessInfo.processInfo.environment
        environment.removeValue(forKey: "FADESTER_MAC_OBS_PASSWORD")
        environment.removeValue(forKey: "FADESTER_OBS_PASSWORD")
        if !password.isEmpty { environment["FADESTER_OBS_PASSWORD"] = password }
        child.environment = environment; child.executableURL = executable; child.arguments = arguments
        child.standardInput = commands; child.standardOutput = output; child.standardError = output
        launchPassword = password; armed = false; reachedReady = false; stopping = false; lastError = nil; process = child; input = commands
        child.terminationHandler = { [weak self] owned in
            DispatchQueue.global(qos: .utility).async {
                _ = drained.wait(timeout: .now() + 2)
                DispatchQueue.main.async {
                    guard let self, self.process === owned else { return }
                    let reason = self.lastError ?? L("macHostStopped")
                    self.input = nil; self.process = nil; self.launchPassword = ""; self.armed = false; self.stopping = false; self.lastError = nil
                    self.changed?(owned.terminationStatus == 0 ? L("stopped") : reason, false)
                    self.exited?()
                }
            }
        }
        drained.enter()
        do { try child.run() }
        catch { drained.leave(); process = nil; input = nil; launchPassword = ""; throw PanelFailure.message(L("macHostNoStart")) }
        changed?(L("macHostConnecting"), true)
        let redactionSecrets = [password] + extraSecrets
        DispatchQueue.global(qos: .utility).async { [weak self] in
            defer { drained.leave() }
            var pending = [UInt8](), truncated = false, bytes = [UInt8](repeating: 0, count: 4096)
            let fd = output.fileHandleForReading.fileDescriptor
            while true {
                let count = bytes.withUnsafeMutableBytes { Darwin.read(fd, $0.baseAddress, $0.count) }
                if count < 0 && errno == EINTR { continue }
                if count <= 0 { break }
                for byte in bytes.prefix(count) {
                    if byte == 10 {
                        let raw = truncated ? "Host output exceeded its line limit." : String(decoding: pending, as: UTF8.self).trimmingCharacters(in: .newlines)
                        let text = redact(raw, secrets: redactionSecrets)
                        let ready = raw.range(of: "^(VIDEO-)?READY [1-9][0-9]*$", options: .regularExpression) != nil
                        let withObs = !raw.hasPrefix("VIDEO-")
                        // DISARMED alone: with VJster on, OFFLINE: is followed by VIDEO-READY, and every session that ends writes DISARMED.
                        let disarmed = raw.hasPrefix("DISARMED ")
                        pending.removeAll(keepingCapacity: true); truncated = false
                        DispatchQueue.main.async {
                            guard let self, self.process === child else { return }
                            // Decode the host's control data from the original pipe before redacting Activity text.
                            if raw == "SETTINGS-RELOADED" { return }
                            if let meter = Readiness.vsMeter(raw) {
                                self.meter?(meter)
                                return
                            }
                            if let said = Readiness.controllerState(raw) {
                                self.controllers?(said)
                                return
                            }
                            if raw.hasPrefix(Readiness.pickedMarker) {
                                self.pickedLayers?(Readiness.pickedLayers(raw))
                                return
                            }
                            if raw.hasPrefix("ERROR:") {
                                self.lastError = Self.explainHostError(text)
                            }
                            self.line?(text)
                            if ready && child.isRunning {
                                self.armed = true
                                self.obsLive = withObs
                                self.reachedReady = true
                                self.lastError = nil
                                self.changed?(L(withObs ? "controlsOnObs" : "liCtlWaiting"), true)
                            } else if disarmed {
                                self.armed = false
                                if !self.stopping {
                                    self.changed?(L("macHostDisarmed"), true)
                                }
                            }
                        }
                    } else if !truncated {
                        if pending.count < 8192 { pending.append(byte) } else { pending.removeAll(); truncated = true }
                    }
                }
            }
            try? output.fileHandleForReading.close()
        }
        DispatchQueue.main.asyncAfter(deadline: .now() + 30) { [weak self, weak child] in
            guard let self, let child, self.process === child, child.isRunning, !self.reachedReady, !self.stopping else { return }
            self.line?(L("macHostTimeout"))
            self.stop()
        }
    }
    /// Hands the saved settings to the running host (its "reload" command, BridgeConfig.ApplyLive).
    func reload() {
        guard process != nil, !stopping else { return }
        try? input?.fileHandleForWriting.write(contentsOf: Data("reload\n".utf8))
    }

    /// How long a stop waits for the host's own stop before it ends it, then how long after that before SIGKILL: the
    /// Windows panel's numbers (PanelWindow.QuitWaitMs, EndWaitMs; tests/companion-stop-budget.test.ts keeps them equal).
    /// The numbers match Windows so the two panels behave alike; the Mac host itself (FadesterMacHost) still stops at once
    /// on "quit" and does not run the Windows stop steps (no action is waited for, no T-bar or transition is put back),
    /// so with it the wait normally ends in well under a second. Not built or run on a Mac yet.
    static let quitWaitSeconds: Double = 76
    static let endWaitSeconds: Double = 3

    /// Whether a stop is under way (the panel keeps Stop unavailable meanwhile).
    var isStopping: Bool { stopping }

    /// quitting: the app is quitting (its status line says so).
    func stop(quitting: Bool = false) {
        guard let owned = process else { return }
        // One stop at a time: a second call (Stop while Quit waits, the start timeout) schedules nothing more, and the
        // quitting text stays (agy QA round 3, finding 6).
        if stopping {
            if quitting { changed?(L("quitting"), true) }
            return
        }
        stopping = true
        changed?(L(quitting ? "quitting" : "macHostStopping"), true)
        try? input?.fileHandleForWriting.write(contentsOf: Data("quit\n".utf8))
        try? input?.fileHandleForWriting.close(); input = nil
        // Never ended before the wait is over (Sonnet QA round 10): a stop cut short can leave OBS's T-bar half thrown.
        DispatchQueue.main.asyncAfter(deadline: .now() + HostController.quitWaitSeconds) { [weak self, weak owned] in
            guard let self, let owned, self.process === owned, owned.isRunning else { return }
            owned.terminate()
            DispatchQueue.main.asyncAfter(deadline: .now() + HostController.endWaitSeconds) { [weak self, weak owned] in
                guard let self, let owned, self.process === owned, owned.isRunning else { return }
                self.line?(L("macHostKilled"))
                _ = kill(owned.processIdentifier, SIGKILL)
            }
        }
    }
}
