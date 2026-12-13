// Fadester Suite Setup for the Mac: one window, in SwiftUI, in place of Installer's wizard.
// It ticks what this Mac needs (the same rules as the Windows Suite Setup's choose page), then runs the
// suite package inside this app with /usr/sbin/installer for the signed-in person's home folder, so
// macOS asks for no administrator password. It never closes OBS or Fadester Companion: it asks.
//
//   "Fadester Suite Setup" --self-test          rules, choice file and progress parsing; no install, no GUI
//   "Fadester Suite Setup" --snapshot <folder>  draws each page to a PNG there (for the hand check)
import AppKit
import SwiftUI

// MARK: - Rules (pure)

/// Fadester Companion's two Mac editions: this download's (Developer ID) and the Mac App Store's. The store edition's
/// identifier is also in tourbox/macos/panel/build.sh and ../distribution.xml (tests/mac-store-edition.test.ts).
let downloadCompanionID = "io.github.jbrick2070.fadester-tourbox.panel"
let storeCompanionID = "io.github.jbrick2070.fadester-companion"

enum PartID: String, CaseIterable {
    case midiFadester, playlister, fadesterForObs, companion
}

struct Versions: Equatable {
    var suite = "", midiFadester = "", playlister = "", fadesterForObs = "", companion = ""
    func of(_ id: PartID) -> String {
        switch id {
        case .midiFadester: return midiFadester
        case .playlister: return playlister
        case .fadesterForObs: return fadesterForObs
        case .companion: return companion
        }
    }
}

/// What this Mac has. Read once when the window opens; the two "running" values are read again every two seconds.
struct Facts: Equatable {
    var obsFound = false, streamDeckFound = false, tourBoxFound = false
    var installed: [PartID: String] = [:]
    var obsRunning = false, companionRunning = false
    var arm = true
    /// The Mac App Store edition of Fadester Companion is installed (it updates itself through the App Store).
    var storeCompanion = false
    var cleanMac: Bool { !obsFound && !streamDeckFound && !tourBoxFound && installed.isEmpty }
}

struct Row: Identifiable, Equatable {
    let id: PartID
    var title: String
    var version: String
    var about: String
    var status: String
    var symbol: String
    var ticked: Bool
    var enabled: Bool
}

func compareVersions(_ a: String, _ b: String) -> Int {
    let x = a.split(separator: ".").map { Int($0) ?? 0 }, y = b.split(separator: ".").map { Int($0) ?? 0 }
    for i in 0..<max(x.count, y.count) {
        let l = i < x.count ? x[i] : 0, r = i < y.count ? y[i] : 0
        if l != r { return l < r ? -1 : 1 }
    }
    return 0
}

/// A manifest's "1.8.1.0" is shown as "1.8.1", as the Windows setup shows it.
func threeParts(_ version: String) -> String {
    let parts = version.split(separator: ".")
    return parts.count > 3 ? parts.prefix(3).joined(separator: ".") : version
}

func row(_ id: PartID, bundled: Versions, facts: Facts) -> Row {
    let title: String, about: String, symbol: String, hostFound: Bool, missing: String, found: String
    switch id {
    case .midiFadester:
        title = "Midi Fadester"; about = "OBS plugin for any MIDI controller. Includes Visual Sidechain."
        symbol = "slider.vertical.3"; hostFound = facts.obsFound; missing = "OBS not found"; found = "New"
    case .playlister:
        title = "Playlister"; about = "OBS plugin: playlists of video and audio files as an OBS source."
        symbol = "list.and.film"; hostFound = facts.obsFound; missing = "OBS not found"; found = "New"
    case .fadesterForObs:
        title = "Fadester for OBS"; about = "For a Stream Deck. Includes VJster."
        symbol = "square.grid.3x2.fill"; hostFound = facts.streamDeckFound
        missing = "Stream Deck app not found"; found = "Stream Deck app found"
    case .companion:
        title = "Fadester Companion"; about = "For a TourBox. Also whole-mix audio."
        symbol = "dial.medium.fill"; hostFound = facts.tourBoxFound
        missing = "TourBox Console not found"; found = "TourBox Console found"
    }
    let version = bundled.of(id)
    var status = found, ticked = true, enabled = true
    if id == .companion && facts.storeCompanion {
        // Never a second copy beside the App Store edition: the two would fight over the OBS connection and VJster's
        // port, as on Windows beside the Microsoft Store edition (installer/store-state.iss).
        status = "App Store edition installed: it updates itself"; ticked = false; enabled = false
    } else if let have = facts.installed[id].map(threeParts) {
        switch compareVersions(have, version) {
        case -1: status = "Updates your \(have)"
        case 0: status = "Already installed, up to date"; ticked = false
        default: status = "Your newer \(have) is kept"; ticked = false; enabled = false
        }
    } else if !hostFound {
        // Everything is installed unless the person switches it off (owner's decision, 2026-12-06): the host app may
        // simply come later, and Midi Fadester carries the T-bar for every controller.
        status = "New (\(missing) yet)"
    } else {
        status = facts.cleanMac ? "New" : found
    }
    return Row(id: id, title: title, version: version, about: about, status: status, symbol: symbol,
               ticked: ticked, enabled: enabled)
}

/// The choice file for `installer -applyChoiceChangesXML`: every choice of the package is named, so nothing is left
/// to the package's own defaults. The Companion's two choices are the two architectures.
func choiceChanges(ticked: Set<PartID>, arm: Bool) -> [[String: Any]] {
    let wanted: [(String, Bool)] = [
        ("midi-fadester", ticked.contains(.midiFadester)),
        ("playlister", ticked.contains(.playlister)),
        ("fadester-for-obs", ticked.contains(.fadesterForObs)),
        ("companion-arm64", ticked.contains(.companion) && arm),
        ("companion-x64", ticked.contains(.companion) && !arm),
    ]
    return wanted.map { ["choiceIdentifier": $0.0, "choiceAttribute": "selected", "attributeSetting": $0.1 ? 1 : 0] }
}

/// `installer -verboseR` prints "installer:%12.5" for progress and "installer:PHASE:…" for what it is doing.
func progress(fromLine line: String) -> Double? {
    guard line.hasPrefix("installer:%"), let value = Double(line.dropFirst("installer:%".count)) else { return nil }
    return min(max(value / 100, 0), 1)
}

func blockedReason(_ facts: Facts) -> String? {
    if facts.obsRunning { return "OBS is open. Quit OBS to continue." }
    if facts.companionRunning { return "Fadester Companion is open. Quit it from its menu-bar icon to continue." }
    return nil
}

func doneLines(installed: [Row], facts: Facts) -> [String] {
    var lines: [String] = []
    for part in installed {
        switch part.id {
        case .midiFadester: lines.append("Midi Fadester \(part.version) installed. Start OBS, then open Tools > Midi Fadester.")
        case .playlister: lines.append("Playlister \(part.version) installed. Start OBS, then add a Playlister source with the + under Sources.")
        case .fadesterForObs:
            lines.append(facts.streamDeckFound
                ? "Stream Deck was asked to import Fadester for OBS \(part.version): click Install in Stream Deck's own window."
                : "Fadester for OBS \(part.version) is ready in ~/Library/Application Support/Fadester Suite. Open it once Stream Deck is installed.")
        case .companion:
            lines.append("Fadester Companion \(part.version) installed in the Applications folder of your home folder.")
            if facts.tourBoxFound {
                lines.append("TourBox: open Fadester Companion, choose its Setup tab and click Import into TourBox Console.")
            }
        }
    }
    if facts.storeCompanion {
        lines.append("Fadester Companion: left alone, because the App Store edition is installed (it updates itself).")
    }
    return lines.isEmpty ? ["Nothing was installed."] : lines
}

// MARK: - This Mac

enum ThisMac {
    static let home = FileManager.default.homeDirectoryForCurrentUser

    static func plistVersion(_ url: URL) -> String? {
        (NSDictionary(contentsOf: url) as? [String: Any])?["CFBundleShortVersionString"] as? String
    }

    static func app(_ identifier: String, orNamed name: String) -> URL? {
        if let url = NSWorkspace.shared.urlForApplication(withBundleIdentifier: identifier) { return url }
        for folder in [URL(fileURLWithPath: "/Applications"), home.appendingPathComponent("Applications")] {
            let url = folder.appendingPathComponent(name)
            if FileManager.default.fileExists(atPath: url.path) { return url }
        }
        return nil
    }

    static func running(_ identifier: String) -> Bool {
        !NSRunningApplication.runningApplications(withBundleIdentifier: identifier).isEmpty
    }

    static var arm: Bool {
        var value: Int32 = 0, size = MemoryLayout<Int32>.size
        return sysctlbyname("hw.optional.arm64", &value, &size, nil, 0) == 0 && value == 1
    }

    static func facts() -> Facts {
        var facts = Facts()
        facts.obsFound = app("com.obsproject.obs-studio", orNamed: "OBS.app") != nil
        facts.streamDeckFound = app("com.elgato.StreamDeck", orNamed: "Elgato Stream Deck.app") != nil
        facts.tourBoxFound = app("com.tourbox.ui.launch", orNamed: "TourBox Console.app") != nil
            || NSWorkspace.shared.urlForApplication(withBundleIdentifier: "com.tourbox.ui.TourBoxConsole") != nil
        let plugins = home.appendingPathComponent("Library/Application Support/obs-studio/plugins")
        facts.installed[.midiFadester] = plistVersion(plugins.appendingPathComponent("midi-fadester.plugin/Contents/Info.plist"))
        facts.installed[.playlister] = plistVersion(plugins.appendingPathComponent("obs-playlister.plugin/Contents/Info.plist"))
        let manifest = home.appendingPathComponent(
            "Library/Application Support/com.elgato.StreamDeck/Plugins/io.github.jbrick2070.fadester-for-obs.sdPlugin/manifest.json")
        if let data = try? Data(contentsOf: manifest),
           let json = try? JSONSerialization.jsonObject(with: data) as? [String: Any] {
            facts.installed[.fadesterForObs] = json["Version"] as? String
        }
        // Only this download's Companion counts as installed; the App Store edition (same name, own identifier) is
        // looked for by its identifier.
        for folder in [home.appendingPathComponent("Applications"), URL(fileURLWithPath: "/Applications")] {
            let info = folder.appendingPathComponent("Fadester Companion.app/Contents/Info.plist")
            if (NSDictionary(contentsOf: info) as? [String: Any])?["CFBundleIdentifier"] as? String == downloadCompanionID,
               let version = plistVersion(info) {
                facts.installed[.companion] = version
                break
            }
        }
        // The App Store always installs into /Applications (the same rule as distribution.xml's storeCompanion()).
        facts.storeCompanion = (NSDictionary(contentsOf: URL(fileURLWithPath: "/Applications/Fadester Companion.app/Contents/Info.plist"))
            as? [String: Any])?["CFBundleIdentifier"] as? String == storeCompanionID
        facts.obsRunning = running("com.obsproject.obs-studio")
        facts.companionRunning = running(downloadCompanionID)
        facts.arm = arm
        return facts
    }

    static func bundledVersions() -> Versions? {
        guard let url = Bundle.main.url(forResource: "suite", withExtension: "json"),
              let data = try? Data(contentsOf: url),
              let json = try? JSONSerialization.jsonObject(with: data) as? [String: String] else { return nil }
        return Versions(suite: json["suite"] ?? "", midiFadester: json["midiFadester"] ?? "",
                        playlister: json["playlister"] ?? "", fadesterForObs: json["fadesterForObs"] ?? "",
                        companion: json["companion"] ?? "")
    }

    static var package: URL? { Bundle.main.url(forResource: "Fadester-Suite", withExtension: "pkg") }
    static var companionApp: URL { home.appendingPathComponent("Applications/Fadester Companion.app") }
}

// MARK: - Model

enum Page: Equatable {
    case choose
    case installing
    case done([String])
    case failed(String)
}

@MainActor
final class SetupModel: ObservableObject {
    @Published var page: Page = .choose
    @Published var rows: [Row]
    @Published var facts: Facts
    @Published var fraction = 0.0
    @Published var phase = "Preparing…"
    let versions: Versions
    private var timer: Timer?

    init(versions: Versions, facts: Facts) {
        self.versions = versions
        self.facts = facts
        rows = PartID.allCases.map { row($0, bundled: versions, facts: facts) }
    }

    var blocked: String? { blockedReason(facts) }
    var ticked: [Row] { rows.filter { $0.ticked && $0.enabled } }
    var companionInstalled = false

    func watch() {
        timer = Timer.scheduledTimer(withTimeInterval: 2, repeats: true) { [weak self] _ in
            Task { @MainActor in
                guard let self, self.page == .choose else { return }
                self.facts.obsRunning = ThisMac.running("com.obsproject.obs-studio")
                self.facts.companionRunning = ThisMac.running(downloadCompanionID)
            }
        }
    }

    func install() {
        guard blocked == nil, !ticked.isEmpty, let package = ThisMac.package else { return }
        let parts = ticked
        let choices = FileManager.default.temporaryDirectory.appendingPathComponent("fadester-suite-choices-\(UUID().uuidString).plist")
        do {
            let data = try PropertyListSerialization.data(
                fromPropertyList: choiceChanges(ticked: Set(parts.map(\.id)), arm: facts.arm), format: .xml, options: 0)
            try data.write(to: choices)
        } catch {
            page = .failed("Setup could not write its choice file: \(error.localizedDescription)")
            return
        }
        page = .installing
        fraction = 0
        phase = "Installing \(parts.map(\.title).joined(separator: ", "))…"
        let process = Process()
        process.executableURL = URL(fileURLWithPath: "/usr/sbin/installer")
        process.arguments = ["-verboseR", "-pkg", package.path, "-target", "CurrentUserHomeDirectory",
                             "-applyChoiceChangesXML", choices.path]
        let pipe = Pipe()
        process.standardOutput = pipe
        process.standardError = pipe
        var log = ""
        pipe.fileHandleForReading.readabilityHandler = { handle in
            guard let text = String(data: handle.availableData, encoding: .utf8), !text.isEmpty else { return }
            Task { @MainActor in
                log += text
                for line in text.split(whereSeparator: \.isNewline) {
                    if let value = progress(fromLine: String(line)) { self.fraction = max(self.fraction, value) }
                }
            }
        }
        process.terminationHandler = { finished in
            pipe.fileHandleForReading.readabilityHandler = nil
            try? FileManager.default.removeItem(at: choices)
            Task { @MainActor in
                if finished.terminationStatus == 0 {
                    self.fraction = 1
                    self.companionInstalled = parts.contains { $0.id == .companion }
                    self.page = .done(doneLines(installed: parts, facts: self.facts))
                } else {
                    let tail = log.split(whereSeparator: \.isNewline).filter { !$0.hasPrefix("installer:%") }.suffix(4)
                    self.page = .failed("Nothing more was changed (installer exit code \(finished.terminationStatus)).\n"
                        + tail.joined(separator: "\n"))
                }
            }
        }
        do { try process.run() } catch { page = .failed("Setup could not start the installer: \(error.localizedDescription)") }
    }
}

// MARK: - Window

let helpURL = URL(string: "https://jbrick2070.github.io/streamdeck-fadester/help/en/companion-mac.html")!

struct PartRow: View {
    @Binding var row: Row
    var body: some View {
        HStack(spacing: 12) {
            Image(systemName: row.symbol)
                .font(.system(size: 17, weight: .medium))
                .foregroundStyle(row.ticked ? Color.accentColor : Color.secondary)
                .frame(width: 36, height: 36)
                .background((row.ticked ? Color.accentColor : Color.secondary).opacity(0.14),
                            in: RoundedRectangle(cornerRadius: 9, style: .continuous))
                .accessibilityHidden(true)
            VStack(alignment: .leading, spacing: 2) {
                HStack(alignment: .firstTextBaseline, spacing: 6) {
                    Text(row.title).font(.headline)
                    Text(row.version).font(.subheadline).foregroundStyle(.secondary).monospacedDigit()
                }
                Text(row.about).font(.subheadline).foregroundStyle(.secondary).fixedSize(horizontal: false, vertical: true)
                Text(row.status).font(.caption).foregroundStyle(.tertiary)
            }
            Spacer(minLength: 8)
            Toggle("\(row.title) \(row.version), \(row.status)", isOn: $row.ticked)
                .labelsHidden().toggleStyle(.switch).disabled(!row.enabled)
        }
        .padding(.horizontal, 14).padding(.vertical, 10)
    }
}

struct SetupView: View {
    @ObservedObject var model: SetupModel

    var body: some View {
        VStack(spacing: 0) {
            header.padding(.top, 26).padding(.bottom, 18)
            Group {
                switch model.page {
                case .choose: choose
                case .installing: installing
                case .done(let lines): finished(lines)
                case .failed(let why): failed(why)
                }
            }
            .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .top)
            Divider()
            footer.padding(.horizontal, 20).padding(.vertical, 14)
        }
        .frame(width: 540, height: 600)
        .background(.regularMaterial)
    }

    var header: some View {
        VStack(spacing: 8) {
            Image(nsImage: NSApp?.applicationIconImage ?? NSImage())
                .resizable().frame(width: 72, height: 72).accessibilityHidden(true)
            Text("Fadester Suite").font(.system(size: 26, weight: .bold))
            Text("Version \(model.versions.suite)").font(.subheadline).foregroundStyle(.secondary).monospacedDigit()
        }
    }

    var choose: some View {
        VStack(alignment: .leading, spacing: 10) {
            Text("Setup installs the whole Fadester suite. Switch off anything you don't want, then click Install.")
                .font(.callout).foregroundStyle(.secondary).fixedSize(horizontal: false, vertical: true)
            VStack(spacing: 0) {
                ForEach($model.rows) { $row in
                    PartRow(row: $row)
                    if row.id != model.rows.last?.id { Divider().padding(.leading, 62) }
                }
            }
            .background(Color(nsColor: .controlBackgroundColor).opacity(0.6),
                        in: RoundedRectangle(cornerRadius: 12, style: .continuous))
            .overlay(RoundedRectangle(cornerRadius: 12, style: .continuous).strokeBorder(.separator))
            if let blocked = model.blocked {
                Label(blocked, systemImage: "exclamationmark.triangle.fill")
                    .font(.callout).symbolRenderingMode(.multicolor)
            } else {
                Label("Installs for your account only. No administrator password.", systemImage: "lock.open")
                    .font(.footnote).foregroundStyle(.secondary)
            }
        }
        .padding(.horizontal, 24)
    }

    var installing: some View {
        VStack(spacing: 14) {
            Spacer()
            ProgressView(value: model.fraction).progressViewStyle(.linear).frame(width: 340)
            Text(model.phase).font(.callout).foregroundStyle(.secondary).multilineTextAlignment(.center)
            Spacer()
        }
        .padding(.horizontal, 24)
    }

    func finished(_ lines: [String]) -> some View {
        VStack(alignment: .leading, spacing: 12) {
            Label("Fadester Suite is installed", systemImage: "checkmark.circle.fill")
                .font(.title3.weight(.semibold)).symbolRenderingMode(.multicolor)
            ForEach(lines, id: \.self) { line in
                Text(line).font(.callout).fixedSize(horizontal: false, vertical: true).textSelection(.enabled)
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding(.horizontal, 28)
    }

    func failed(_ why: String) -> some View {
        VStack(alignment: .leading, spacing: 12) {
            Label("Setup did not finish", systemImage: "xmark.octagon.fill")
                .font(.title3.weight(.semibold)).symbolRenderingMode(.multicolor)
            Text(why).font(.callout).fixedSize(horizontal: false, vertical: true).textSelection(.enabled)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding(.horizontal, 28)
    }

    var footer: some View {
        HStack {
            Link("Help", destination: helpURL)
            Spacer()
            switch model.page {
            case .choose:
                Button("Install") { model.install() }
                    .keyboardShortcut(.defaultAction).controlSize(.large)
                    .disabled(model.blocked != nil || model.ticked.isEmpty)
            case .installing:
                EmptyView()
            case .done:
                if model.companionInstalled {
                    Button("Done") { NSApp.terminate(nil) }.controlSize(.large)
                    Button("Open Fadester Companion") {
                        NSWorkspace.shared.open(ThisMac.companionApp)
                        NSApp.terminate(nil)
                    }
                    .keyboardShortcut(.defaultAction).controlSize(.large)
                } else {
                    Button("Done") { NSApp.terminate(nil) }.keyboardShortcut(.defaultAction).controlSize(.large)
                }
            case .failed:
                Button("Quit") { NSApp.terminate(nil) }.controlSize(.large)
                Button("Try Again") { model.page = .choose }.keyboardShortcut(.defaultAction).controlSize(.large)
            }
        }
    }
}

final class AppDelegate: NSObject, NSApplicationDelegate {
    func applicationShouldTerminateAfterLastWindowClosed(_ sender: NSApplication) -> Bool { true }
}

struct SetupApp: App {
    @NSApplicationDelegateAdaptor(AppDelegate.self) var delegate
    @StateObject private var model = SetupModel(versions: ThisMac.bundledVersions() ?? Versions(), facts: ThisMac.facts())

    var body: some Scene {
        Window("Fadester Suite Setup", id: "setup") {
            SetupView(model: model).onAppear { model.watch() }
        }
        .windowStyle(.hiddenTitleBar)
        .windowResizability(.contentSize)
        .commands { CommandGroup(replacing: .newItem) {} }
    }
}

// MARK: - Self-test and snapshots

func selfTest() -> Int32 {
    var failures = 0
    func check(_ ok: Bool, _ what: String) {
        if !ok { failures += 1; FileHandle.standardError.write("FAIL: \(what)\n".data(using: .utf8)!) }
    }
    let v = Versions(suite: "1.8.1", midiFadester: "1.8.0", playlister: "1.7.0", fadesterForObs: "1.8.1", companion: "1.8.1")
    check(compareVersions("1.7.0", "1.8.0") == -1 && compareVersions("1.10.0", "1.9.9") == 1
        && compareVersions("1.8", "1.8.0") == 0, "version order")
    check(threeParts("1.8.1.0") == "1.8.1" && threeParts("1.8.1") == "1.8.1", "three-part versions")

    var facts = Facts()
    check(PartID.allCases.allSatisfy { row($0, bundled: v, facts: facts).ticked }, "a clean Mac starts with everything on")
    facts.obsFound = true
    let noDeck = row(.fadesterForObs, bundled: v, facts: facts)
    check(PartID.allCases.allSatisfy { row($0, bundled: v, facts: facts).ticked } && noDeck.status == "New (Stream Deck app not found yet)",
          "every part starts on, also without its host app")
    facts.installed = [.midiFadester: "1.7.0", .playlister: "1.7.0", .companion: "1.9.0", .fadesterForObs: "1.8.1.0"]
    let older = row(.midiFadester, bundled: v, facts: facts), same = row(.playlister, bundled: v, facts: facts)
    let newer = row(.companion, bundled: v, facts: facts), four = row(.fadesterForObs, bundled: v, facts: facts)
    check(older.ticked && older.status == "Updates your 1.7.0", "an older copy is updated")
    check(!same.ticked && same.enabled && same.status == "Already installed, up to date", "the same version starts off, can repair")
    check(!newer.ticked && !newer.enabled && newer.status == "Your newer 1.9.0 is kept", "a newer copy is kept")
    check(!four.ticked && four.status == "Already installed, up to date", "a four-part manifest version equals its three-part one")

    let arm = choiceChanges(ticked: [.midiFadester, .companion], arm: true)
    let intel = choiceChanges(ticked: [.companion], arm: false)
    func setting(_ list: [[String: Any]], _ id: String) -> Int? {
        list.first { $0["choiceIdentifier"] as? String == id }?["attributeSetting"] as? Int
    }
    check(arm.count == 5 && setting(arm, "midi-fadester") == 1 && setting(arm, "playlister") == 0
        && setting(arm, "fadester-for-obs") == 0 && setting(arm, "companion-arm64") == 1
        && setting(arm, "companion-x64") == 0, "choice file, Apple silicon")
    check(setting(intel, "companion-x64") == 1 && setting(intel, "companion-arm64") == 0, "choice file, Intel")
    check((try? PropertyListSerialization.data(fromPropertyList: arm, format: .xml, options: 0)) != nil, "choice file is a property list")

    check(progress(fromLine: "installer:%45.5") == 0.455 && progress(fromLine: "installer:%250") == 1
        && progress(fromLine: "installer:PHASE:Writing files…") == nil, "progress lines")
    check(blockedReason(Facts(obsRunning: true))?.contains("OBS") == true
        && blockedReason(Facts(companionRunning: true))?.contains("Companion") == true
        && blockedReason(Facts()) == nil, "setup waits while OBS or the Companion is open")
    check(doneLines(installed: [], facts: Facts()) == ["Nothing was installed."], "nothing installed says so")
    var store = Facts(); store.storeCompanion = true; store.installed = [.companion: "1.0.0"]
    let beside = row(.companion, bundled: v, facts: store)
    check(!beside.ticked && !beside.enabled && beside.status.contains("App Store") && row(.midiFadester, bundled: v, facts: store).ticked
        && doneLines(installed: [], facts: store).first?.contains("App Store edition is installed") == true,
          "never a second Companion beside the App Store edition; the other parts are unaffected")
    let sd = Row(id: .fadesterForObs, title: "", version: "1.8.1", about: "", status: "", symbol: "", ticked: true, enabled: true)
    check(doneLines(installed: [sd], facts: Facts(streamDeckFound: true))[0].contains("click Install in Stream Deck")
        && doneLines(installed: [sd], facts: Facts())[0].contains("Open it once Stream Deck is installed"), "Stream Deck lines")

    if Bundle.main.bundleURL.pathExtension == "app" {
        check(ThisMac.package != nil, "the suite package is inside the app")
        check(ThisMac.bundledVersions().map { !$0.suite.isEmpty && !$0.companion.isEmpty } == true, "suite.json is inside the app")
    }
    if failures == 0 {
        print("PASS: suite setup rules (clean Mac, host found, older, same, newer, four-part versions), the choice file for both architectures, progress lines, the OBS and Companion wait, no second Companion beside the App Store edition, and the closing lines. Nothing installed; no GUI.")
    }
    return failures == 0 ? 0 : 1
}

@MainActor
func snapshot(to folder: String) -> Int32 {
    _ = NSApplication.shared
    let v = ThisMac.bundledVersions()
        ?? Versions(suite: "1.8.1", midiFadester: "1.8.0", playlister: "1.7.0", fadesterForObs: "1.8.1", companion: "1.8.1")
    var facts = Facts(obsFound: true, streamDeckFound: true, tourBoxFound: true)
    facts.installed = [.midiFadester: "1.7.0", .playlister: "1.7.0"]
    let pages: [(String, Page, Facts)] = [
        ("choose", .choose, facts),
        ("choose-obs-open", .choose, { var f = facts; f.obsRunning = true; return f }()),
        ("installing", .installing, facts),
        ("done", .done(doneLines(installed: PartID.allCases.map { row($0, bundled: v, facts: Facts()) }, facts: facts)), facts),
    ]
    try? FileManager.default.createDirectory(atPath: folder, withIntermediateDirectories: true)
    for appearance in [NSAppearance.Name.aqua, .darkAqua] {
        for (name, page, facts) in pages {
            let model = SetupModel(versions: v, facts: facts)
            model.page = page
            model.fraction = 0.6
            model.phase = "Installing Midi Fadester, Fadester for OBS, Fadester Companion…"
            model.companionInstalled = true
            let host = NSHostingView(rootView: SetupView(model: model))
            host.frame = NSRect(x: 0, y: 0, width: 540, height: 600)
            let window = NSWindow(contentRect: host.frame, styleMask: [.titled, .fullSizeContentView], backing: .buffered, defer: false)
            window.appearance = NSAppearance(named: appearance)
            window.contentView = host
            host.layoutSubtreeIfNeeded()
            RunLoop.current.run(until: Date().addingTimeInterval(0.3))
            guard let bitmap = host.bitmapImageRepForCachingDisplay(in: host.bounds) else { return 1 }
            host.cacheDisplay(in: host.bounds, to: bitmap)
            let suffix = appearance == .darkAqua ? "-dark" : ""
            guard let png = bitmap.representation(using: .png, properties: [:]) else { return 1 }
            do { try png.write(to: URL(fileURLWithPath: folder).appendingPathComponent("\(name)\(suffix).png")) } catch { return 1 }
        }
    }
    print("Wrote \(pages.count * 2) pictures to \(folder).")
    return 0
}

@main
enum Main {
    static func main() {
        let arguments = CommandLine.arguments
        if arguments.contains("--self-test") { exit(selfTest()) }
        if let index = arguments.firstIndex(of: "--snapshot"), index + 1 < arguments.count {
            exit(MainActor.assumeIsolated { snapshot(to: arguments[index + 1]) })
        }
        SetupApp.main()
    }
}
