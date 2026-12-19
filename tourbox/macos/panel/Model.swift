// SPDX-License-Identifier: GPL-2.0-or-later
import Foundation
import CoreFoundation
import CryptoKit
import zlib
import Security

enum PanelFailure: Error, CustomStringConvertible {
    case message(String)
    /// An OBS connection problem: the words people read, and the code Readiness.obsProblem reads (never shown).
    case obs(String, code: String)
    var description: String {
        switch self { case .message(let value): return value; case .obs(let value, _): return value }
    }
    var code: String? { if case .obs(_, let code) = self { return code }; return nil }
}

struct Settings {
    var port = 4455
    var musicInput = "", contentInput = "", micInput = "", mediaInput = ""
    var overlayScene = "", overlaySource = ""
    var anchors = ["", "", "", ""]
    var volumeStepDb = 1.0, duckDb = -12.0, faderStep = 0.05
    var transitionStepMs = 50, mixStepDb = 3.0, mixFadeMs = 600
    var mixEnabled = false
    // Stream Deck, OpenDeck and MIDI only: the host runs --mix-only (the Windows panel's "mixOnly").
    var mixOnly = false
    var vjsterEnabled = true, vjsterPort = 48150
    var vjsterExtensionId = "", vjsterObsToken = Settings.newObsToken(), vjsterTarget = "both"
    var layer1Scene = "", layer1Source = "", layer2Scene = "", layer2Source = ""
    var opacityStep = 0.05
    /// The OBS port fills itself in from OBS's own settings file (as the password does) until another one is typed.
    /// True for a first run; a settings file saved before this existed keeps the port it has.
    var portAuto = true
    /// Whether two settings agree on everything the host sets up at start, so a Save while it runs applies by reload alone.
    static func sameAtStart(_ a: Settings, _ b: Settings) -> Bool {
        a.port == b.port && a.faderStep == b.faderStep && a.mixEnabled == b.mixEnabled && a.mixOnly == b.mixOnly &&
        a.vjsterEnabled == b.vjsterEnabled && a.vjsterPort == b.vjsterPort && a.vjsterExtensionId == b.vjsterExtensionId &&
        a.vjsterObsToken == b.vjsterObsToken && a.vjsterTarget == b.vjsterTarget
    }

    static func newObsToken() -> String {
        (0..<16).map { _ in String(format: "%02x", UInt8.random(in: 0...255)) }.joined()
    }
    /// A page key the OBS page accepts: 32 hex digits (an empty one, allowed in the file, is not).
    static func validObsToken(_ token: String) -> Bool { token.range(of: "^[0-9a-f]{32}$", options: .regularExpression) != nil }
    /// What the host serves the OBS page from, as read at start (Windows ObsPageServed): VJster on or off, its port and the key.
    /// Mix-only controls (--mix-only, saved as mixOnly with mixEnabled) start no VJster host, so no OBS page either.
    static func obsPageServed(_ s: Settings) -> String { "\(s.vjsterEnabled && !(s.mixOnly && s.mixEnabled))\n\(s.vjsterPort)\n\(s.vjsterObsToken)" }
    /// The running controls (started with `startedWith`) do not serve the link the saved settings give: Stop and Start are
    /// needed (Windows ObsPageRestartNeeded).
    static func obsPageRestartNeeded(running: Bool, startedWith: Settings?, saved: Settings) -> Bool {
        guard running, let started = startedWith else { return false }
        return obsPageServed(started) != obsPageServed(saved)
    }
    static func videoId(from input: String) -> String? {
        let trimmed = input.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !trimmed.isEmpty else { return nil }
        let idPattern = "^[A-Za-z0-9_-]{11}$"
        if trimmed.range(of: idPattern, options: .regularExpression) != nil {
            return trimmed != "videoseries" ? trimmed : nil
        }
        let lower = trimmed.lowercased()
        let withScheme = (lower.hasPrefix("http://") || lower.hasPrefix("https://")) ? trimmed : "https://" + trimmed
        guard let components = URLComponents(string: withScheme), let rawHost = components.host?.lowercased() else { return nil }
        let youtube = rawHost == "youtube.com" || rawHost.hasSuffix(".youtube.com")
            || rawHost == "youtube-nocookie.com" || rawHost.hasSuffix(".youtube-nocookie.com")
        let segments = components.path.split(separator: "/").map(String.init)
        var candidate: String?
        if rawHost == "youtu.be" {
            candidate = segments.first
        } else if youtube {
            if let v = components.queryItems?.first(where: { $0.name == "v" })?.value {
                candidate = v
            } else if segments.count >= 2, ["shorts", "embed", "live", "v"].contains(segments[0]) {
                candidate = segments[1]
            }
        }
        guard let id = candidate, id != "videoseries", id.range(of: idPattern, options: .regularExpression) != nil else { return nil }
        return id
    }
    func obsBrowserUrl(videoInput: String) throws -> String {
        try validate()
        guard Settings.validObsToken(vjsterObsToken) else { throw PanelFailure.message(L("macErrGeneric")) }
        let video = Settings.videoId(from: videoInput) ?? "VIDEO_ID"
        return "http://127.0.0.1:\(vjsterPort)/obs?v=\(video)#token=\(vjsterObsToken)"
    }

    init() {}
    init(data: Data) throws {
        guard let json = try JSONSerialization.jsonObject(with: data) as? [String: Any] else { throw PanelFailure.message("Settings must contain a JSON object.") }
        if let host = json["host"], host as? String != "127.0.0.1" { throw PanelFailure.message("Fadester Companion connects only to OBS on this Mac.") }
        func text(_ key: String, _ fallback: String = "") throws -> String {
            guard let value = json[key] else { return fallback }
            guard let text = value as? String else { throw PanelFailure.message("Invalid setting: \(key).") }; return text
        }
        func number(_ key: String, _ fallback: Double) throws -> Double {
            guard let value = json[key] else { return fallback }
            guard let number = value as? NSNumber, CFGetTypeID(number) != CFBooleanGetTypeID() else { throw PanelFailure.message("Invalid number: \(key).") }
            return number.doubleValue
        }
        func integer(_ key: String, _ fallback: Int) throws -> Int {
            let value = try number(key, Double(fallback))
            guard value.isFinite, value.rounded() == value, (-1_000_000...1_000_000).contains(value) else { throw PanelFailure.message("Invalid integer: \(key).") }
            return Int(value)
        }
        func boolean(_ key: String, _ fallback: Bool) throws -> Bool {
            guard let raw = json[key] else { return fallback }
            guard let value = raw as? NSNumber, CFGetTypeID(value) == CFBooleanGetTypeID() else { throw PanelFailure.message("Invalid boolean setting: \(key).") }
            return value.boolValue
        }
        port = try integer("port", port)
        portAuto = try boolean("portAuto", false)
        musicInput = try text("musicInput"); contentInput = try text("contentInput"); micInput = try text("micInput"); mediaInput = try text("mediaInput")
        overlayScene = try text("overlayScene"); overlaySource = try text("overlaySource")
        if let raw = json["anchors"] {
            guard let list = raw as? [String], list.count == 4 else { throw PanelFailure.message("Settings need four D-pad assignments.") }; anchors = list
        }
        volumeStepDb = try number("volumeStepDb", volumeStepDb); duckDb = try number("duckDb", duckDb); faderStep = try number("faderStep", faderStep)
        transitionStepMs = try integer("transitionStepMs", transitionStepMs); mixStepDb = try number("mixStepDb", mixStepDb); mixFadeMs = try integer("mixFadeMs", mixFadeMs)
        mixEnabled = try boolean("mixEnabled", mixEnabled)
        mixOnly = try boolean("mixOnly", mixOnly)
        vjsterEnabled = try boolean("vjsterEnabled", vjsterEnabled)
        vjsterPort = try integer("vjsterPort", vjsterPort)
        vjsterExtensionId = try text("vjsterExtensionId").trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
        if json["vjsterObsToken"] != nil {
            vjsterObsToken = try text("vjsterObsToken").trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
        }
        let rawTarget = try text("vjsterTarget", "both").trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
        vjsterTarget = rawTarget.isEmpty ? "both" : rawTarget
        layer1Scene = try text("layer1Scene"); layer1Source = try text("layer1Source")
        layer2Scene = try text("layer2Scene"); layer2Source = try text("layer2Source")
        opacityStep = try number("opacityStep", opacityStep)
        try validate()
    }
    func validate() throws {
        guard (1...65535).contains(port) else { throw PanelFailure.message(L("macErrPortRange")) }
        // Not editable on the page: only a damaged settings file, which loads as macSettingsUnreadable.
        guard anchors.count == 4 else { throw PanelFailure.message("Settings need four D-pad assignments.") }
        guard volumeStepDb.isFinite, volumeStepDb > 0, volumeStepDb <= 12, duckDb.isFinite, (-100...0).contains(duckDb),
              faderStep.isFinite, faderStep > 0, faderStep <= 1, (1...5000).contains(transitionStepMs),
              mixStepDb.isFinite, mixStepDb > 0, mixStepDb <= 12, (0...10000).contains(mixFadeMs) else {
            throw PanelFailure.message(L("macErrSteps"))
        }
        guard (1024...65535).contains(vjsterPort) else { throw PanelFailure.message(L("macErrVjPort")) }
        guard opacityStep.isFinite, (0.01...0.5).contains(opacityStep) else { throw PanelFailure.message(L("macErrOpacity")) }
        if vjsterEnabled && vjsterPort == port {
            throw PanelFailure.message(L("portsClash"))
        }
        // A box on the Setup tab.
        guard vjsterExtensionId.isEmpty || vjsterExtensionId.range(of: "^[a-p]{32}$", options: .regularExpression) != nil else {
            throw PanelFailure.message(L("macErrVjExtensionId"))
        }
        // The two below are not on the page: only a damaged settings file has them, and it loads as macSettingsUnreadable.
        guard vjsterObsToken.isEmpty || vjsterObsToken.range(of: "^[0-9a-f]{32}$", options: .regularExpression) != nil else {
            throw PanelFailure.message("A VJster OBS page token must be 32 hex digits.")
        }
        guard ["browser", "obs", "both"].contains(vjsterTarget) else {
            throw PanelFailure.message("VJster target must be browser, obs, or both.")
        }
    }
    func encoded() throws -> Data {
        try validate()
        return try JSONSerialization.data(withJSONObject: ["host":"127.0.0.1", "port":port, "portAuto":portAuto,
            "musicInput":musicInput, "contentInput":contentInput, "micInput":micInput, "mediaInput":mediaInput,
            "overlayScene":overlayScene, "overlaySource":overlaySource, "anchors":anchors,
            "volumeStepDb":volumeStepDb, "duckDb":duckDb, "faderStep":faderStep, "transitionStepMs":transitionStepMs,
            "mixEnabled":mixEnabled, "mixOnly":mixOnly && mixEnabled, "mixStepDb":mixStepDb, "mixFadeMs":mixFadeMs,
            "vjsterEnabled":vjsterEnabled, "vjsterPort":vjsterPort, "vjsterExtensionId":vjsterExtensionId,
            "vjsterObsToken":vjsterObsToken, "vjsterTarget":vjsterTarget,
            "layer1Scene":layer1Scene, "layer1Source":layer1Source, "layer2Scene":layer2Scene, "layer2Source":layer2Source,
            "opacityStep":opacityStep], options: [.prettyPrinted, .sortedKeys])
    }
}

struct Catalog {
    var scenes: [String] = [], audio: [String] = [], media: [String] = []
    var items: [String: [String]] = [:]
    var program = "", preview = "", studio = false
    /// The Visual Sidechain meter as a VS-METER line ("" when the scan could not tell), as the Windows catalog's "visualSidechain".
    var visualSidechain = ""
}

enum PresetSyncState: Equatable { case neverSaved, current, updateAvailable }

enum LocalFiles {
    static let support = FileManager.default.homeDirectoryForCurrentUser.appendingPathComponent("Library/Application Support/FadesterTourBox", isDirectory: true)
    static let settings = support.appendingPathComponent("panel-config.json")
    static let presetStamp = support.appendingPathComponent("saved-preset.sha256")
    /// The name TourBox Console's file window shows for the preset.
    static let presetFileName = "OBS Fadester for TourBox.tb"
    /// The file name every text and drawing shows for the preset: the one it was written under this time, which is
    /// "OBS Fadester for TourBox 2.tb" when an older, different copy was already there; the preset's own name before a save.
    static func shownPresetName(saved: URL?) -> String {
        let name = saved?.lastPathComponent ?? ""
        return name.isEmpty ? presetFileName : name
    }
    /// Puts the preset into a folder and returns where it is, without ever replacing a different file (QA-C01): a file
    /// of that name with the same bytes is used as it is; when its bytes differ (the user's own export, an older
    /// preset kept on purpose) the preset is written beside it as "OBS Fadester for TourBox 2.tb", then 3, as Finder
    /// numbers a copy.
    static func savePreset(_ bytes: Data, in folder: URL) throws -> URL {
        let stem = (presetFileName as NSString).deletingPathExtension
        let ending = (presetFileName as NSString).pathExtension
        for number in 1...99 {
            let name = number == 1 ? presetFileName : stem + " " + String(number) + "." + ending
            let url = folder.appendingPathComponent(name)
            if FileManager.default.fileExists(atPath: url.path) {
                if let existing = try? Data(contentsOf: url), existing == bytes { return url }
                continue
            }
            // Fails, rather than replaces, should a file of this name appear between the look and the write: the next
            // number is tried then. Any other failure (no such folder, no permission) is the caller's to handle.
            do {
                try bytes.write(to: url, options: .withoutOverwriting)
                return url
            } catch {
                if FileManager.default.fileExists(atPath: url.path) { continue }
                throw error
            }
        }
        throw PanelFailure.message(L("macPresetTooMany", presetFileName, folder.lastPathComponent))
    }
    /// Offline check of savePreset in a folder of its own under the temporary folder.
    /// The OBS page key in the settings file at `url`, when it holds a valid one (an older file, or none yet: nil).
    static func savedObsToken(at url: URL = LocalFiles.settings) -> String? {
        guard let data = try? Data(contentsOf: url), let json = try? JSONSerialization.jsonObject(with: data) as? [String: Any],
              let token = (json["vjsterObsToken"] as? String)?.trimmingCharacters(in: .whitespacesAndNewlines).lowercased(),
              Settings.validObsToken(token) else { return nil }
        return token
    }
    /// The key a copied OBS link carries, always one in the settings file: the saved one, or, with none saved yet, this
    /// session's key (a new one when it has none) written into the file first, leaving the file's other settings as they
    /// are (review round 1, finding 1).
    static func ensureObsToken(session: Settings, at url: URL = LocalFiles.settings) throws -> String {
        if let saved = savedObsToken(at: url) { return saved }
        // A settings file that cannot be read is never written over: the person repairs it first (review round 2).
        var base = session
        if FileManager.default.fileExists(atPath: url.path) {
            guard let data = try? Data(contentsOf: url), let saved = try? Settings(data: data) else { throw PanelFailure.message(L("macSettingsRepair")) }
            base = saved
        }
        base.vjsterObsToken = Settings.validObsToken(session.vjsterObsToken) ? session.vjsterObsToken : Settings.newObsToken()
        try save(base, to: url)
        guard savedObsToken(at: url) == base.vjsterObsToken else { throw PanelFailure.message(L("macErrGeneric")) }
        return base.vjsterObsToken
    }
    /// Offline check of ensureObsToken in a folder of its own: no file yet, a file from before the key, a file with one.
    static func obsTokenSelfTest() throws {
        func check(_ okay: Bool, _ label: String) throws { if !okay { throw PanelFailure.message("Self-test: " + label) } }
        let folder = FileManager.default.temporaryDirectory.appendingPathComponent("fadester-token-\(UUID().uuidString)")
        try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
        defer { try? FileManager.default.removeItem(at: folder) }
        let session = Settings(), file = folder.appendingPathComponent("panel-config.json")
        let first = try ensureObsToken(session: session, at: file)
        try check(first == session.vjsterObsToken && savedObsToken(at: file) == first, "a first run saves the copied link's key")
        try Data("{\"port\":4460,\"vjsterPort\":48151}".utf8).write(to: file)
        let older = try ensureObsToken(session: session, at: file)
        let reread = try Settings(data: Data(contentsOf: file))
        try check(savedObsToken(at: file) == older && reread.port == 4460 && reread.vjsterPort == 48151,
                  "a settings file without the key gets it, and keeps its other settings")
        let broken = folder.appendingPathComponent("broken.json")
        try Data("{\"port\":".utf8).write(to: broken)
        let refused = (try? ensureObsToken(session: session, at: broken)) == nil
        try check(refused && (try? Data(contentsOf: broken)) == Data("{\"port\":".utf8), "a settings file that cannot be read is not written over")
        var other = Settings(); other.vjsterObsToken = Settings.newObsToken()
        try check(try ensureObsToken(session: other, at: file) == older, "a saved key is the one the link carries")
        var mixOnly = session; mixOnly.mixEnabled = true; mixOnly.mixOnly = true
        try check(Settings.obsPageRestartNeeded(running: true, startedWith: mixOnly, saved: session), "controls started mix-only serve no OBS page")
        print("PASS: the OBS link's key is saved before it is copied (first run, older file, saved key; an unreadable file is left alone), and mix-only serves no OBS page.")
    }
    static func presetSaveSelfTest() throws {
        let folder = FileManager.default.temporaryDirectory.appendingPathComponent("fadester-preset-test-" + UUID().uuidString)
        try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
        defer { try? FileManager.default.removeItem(at: folder) }
        // No file there: written under its own name.
        let first = try savePreset(Data("one".utf8), in: folder)
        guard first.lastPathComponent == presetFileName, try Data(contentsOf: first) == Data("one".utf8) else {
            throw PanelFailure.message("Self-test: the preset is saved under its own name")
        }
        // The same bytes are there: that file is used, nothing is written.
        let stamp = try FileManager.default.attributesOfItem(atPath: first.path)[.modificationDate] as? Date
        let again = try savePreset(Data("one".utf8), in: folder)
        guard again == first, try FileManager.default.contentsOfDirectory(atPath: folder.path) == [presetFileName],
              try FileManager.default.attributesOfItem(atPath: first.path)[.modificationDate] as? Date == stamp else {
            throw PanelFailure.message("Self-test: a preset that is already there with the same bytes is reused")
        }
        // A different file of that name: it stays as it is, and the preset goes beside it under the next number.
        let second = try savePreset(Data("two".utf8), in: folder)
        let third = try savePreset(Data("three".utf8), in: folder)
        let secondAgain = try savePreset(Data("two".utf8), in: folder)
        guard second.lastPathComponent == "OBS Fadester for TourBox 2.tb", third.lastPathComponent == "OBS Fadester for TourBox 3.tb", secondAgain == second,
              try Data(contentsOf: first) == Data("one".utf8), try Data(contentsOf: second) == Data("two".utf8), try Data(contentsOf: third) == Data("three".utf8),
              try FileManager.default.contentsOfDirectory(atPath: folder.path).count == 3 else {
            throw PanelFailure.message("Self-test: a different file of the preset's name is never replaced; the preset is written beside it")
        }
        // What the user reads names the file that was written this time, never the older one beside it (QA-R201).
        let stepsText = Readiness.importSteps(saved: second)
        let whyText = L("macImportWhySaved", folder.lastPathComponent, shownPresetName(saved: second))
        guard shownPresetName(saved: second) == "OBS Fadester for TourBox 2.tb", shownPresetName(saved: nil) == presetFileName,
              stepsText.contains("open OBS Fadester for TourBox 2.tb"), stepsText.contains(folder.lastPathComponent),
              whyText.contains("Saved OBS Fadester for TourBox 2.tb in"), !stepsText.contains("TourBox.tb"), !whyText.contains("TourBox.tb"),
              Readiness.importSteps(saved: nil).contains("open " + presetFileName), Readiness.importSteps(saved: nil).contains(L("macDownloads")) else {
            throw PanelFailure.message("Self-test: the import steps and the guide name the file that was written, also when it is a numbered copy")
        }
        do {
            _ = try savePreset(Data("x".utf8), in: folder.appendingPathComponent("missing"))
            throw PanelFailure.message("Self-test: a folder that cannot be written must fail, so the save dialog can take over")
        } catch PanelFailure.message(let text) { throw PanelFailure.message(text) } catch { }
    }
    static func sha256Hex(_ data: Data) -> String {
        SHA256.hash(data: data).map { String(format: "%02x", $0) }.joined()
    }
    static func presetSyncState(bundledHash: String, savedHash: String?) -> PresetSyncState {
        guard let saved = savedHash?.trimmingCharacters(in: .whitespacesAndNewlines), !saved.isEmpty else { return .neverSaved }
        return saved == bundledHash ? .current : .updateAvailable
    }
    static func recordPresetSaved(bundledHash: String) throws {
        try FileManager.default.createDirectory(at: support, withIntermediateDirectories: true, attributes: [.posixPermissions: 0o700])
        try Data((bundledHash + "\n").utf8).write(to: presetStamp, options: .atomic)
    }
    static func password(port: Int, override: String) throws -> String {
        if !override.isEmpty { return override }
        return try password(port: port, settings: ObsAccess.configData().flatMap { try? JSONSerialization.jsonObject(with: $0) as? [String: Any] })
    }
    /// OBS's saved password from its obs-websocket settings, when they are for this port with authentication on.
    static func password(port: Int, settings json: [String: Any]?) throws -> String {
        // OBS's server on this port with its authentication off: that is what to fix, not a missing password (as the scan
        // reports it from OBS's hello, ObsDiscovery.authenticate).
        if let json, json["server_enabled"] as? Bool == true, json["server_port"] as? Int == port, json["auth_required"] as? Bool == false {
            throw PanelFailure.obs(L("obsAuthOff"), code: "obs-auth-off")
        }
        guard let json, json["server_enabled"] as? Bool == true, json["auth_required"] as? Bool == true,
              json["server_port"] as? Int == port, let value = json["server_password"] as? String, !value.isEmpty else {
            throw PanelFailure.obs(L("obsNoPassword"), code: "obs-no-password")
        }
        return value
    }
    /// OBS's own WebSocket port, from the settings file OBS keeps on this Mac (the one its password is read from); nil when unknown.
    static func obsPort() -> Int? { obsPort(from: ObsAccess.configData()) }
    static func obsPort(from data: Data?) -> Int? {
        guard let data = data, let json = try? JSONSerialization.jsonObject(with: data) as? [String: Any],
              let number = json["server_port"] as? NSNumber, CFGetTypeID(number) != CFBooleanGetTypeID() else { return nil }
        let value = number.doubleValue
        guard value.isFinite, value.rounded() == value, (1...65535).contains(value) else { return nil }
        return Int(value)
    }
    static func save(_ settings: Settings, to url: URL = LocalFiles.settings) throws {
        let directory = url.deletingLastPathComponent()
        try FileManager.default.createDirectory(at: directory, withIntermediateDirectories: true, attributes: [.posixPermissions:0o700])
        try settings.encoded().write(to: url, options: .atomic)
        try FileManager.default.setAttributes([.posixPermissions:0o600], ofItemAtPath: url.path)
    }
}

/// OBS's WebSocket settings file (its port and password). The download edition reads it where OBS keeps it, as always.
/// The store edition runs in the App Sandbox, where that file is out of reach (docs/MAC-APP-STORE.md, plan item 2): it
/// reads the file only through the folder the person chose once in an open panel ("Choose OBS settings folder…"),
/// remembered as a security-scoped bookmark; otherwise the person types the password, which ObsKeychain keeps.
enum ObsAccess {
    static let configPath = "Library/Application Support/obs-studio/plugin_config/obs-websocket/config.json"
    /// The person's own home folder, also in the sandbox (where the home folder Foundation gives is the app's container).
    static var realHome: URL {
        if let entry = getpwuid(getuid()), let directory = entry.pointee.pw_dir {
            return URL(fileURLWithPath: String(cString: directory), isDirectory: true)
        }
        return FileManager.default.homeDirectoryForCurrentUser
    }
    /// OBS's settings folder, where the open panel starts.
    static var obsFolder: URL { realHome.appendingPathComponent("Library/Application Support/obs-studio", isDirectory: true) }
    static let bookmarkFile = LocalFiles.support.appendingPathComponent("obs-settings-folder.bookmark")
    /// obs-websocket's config.json in a chosen folder: obs-studio itself, or its plugin_config or obs-websocket folder.
    static func configFile(in folder: URL) -> URL? {
        for relative in ["plugin_config/obs-websocket/config.json", "obs-websocket/config.json", "config.json"] {
            let file = folder.appendingPathComponent(relative)
            if FileManager.default.isReadableFile(atPath: file.path) { return file }
        }
        return nil
    }
    /// Remembers the chosen folder for the next launches (the open panel's permission lasts only until Quit).
    static func rememberFolder(_ folder: URL, at file: URL = ObsAccess.bookmarkFile) throws {
        let bookmark = try folder.bookmarkData(options: [.withSecurityScope, .securityScopeAllowOnlyReadAccess], includingResourceValuesForKeys: nil, relativeTo: nil)
        try FileManager.default.createDirectory(at: file.deletingLastPathComponent(), withIntermediateDirectories: true, attributes: [.posixPermissions: 0o700])
        try bookmark.write(to: file, options: .atomic)
    }
    /// The folder chosen earlier, or nil. A bookmark macOS calls stale (the folder moved) is written again.
    static func chosenFolder(at file: URL = ObsAccess.bookmarkFile) -> URL? {
        guard let bookmark = try? Data(contentsOf: file) else { return nil }
        var stale = false
        guard let folder = try? URL(resolvingBookmarkData: bookmark, options: .withSecurityScope, relativeTo: nil, bookmarkDataIsStale: &stale) else { return nil }
        if stale {
            let scoped = folder.startAccessingSecurityScopedResource()
            defer { if scoped { folder.stopAccessingSecurityScopedResource() } }
            try? rememberFolder(folder, at: file)
        }
        return folder
    }
    static func forgetFolder(at file: URL = ObsAccess.bookmarkFile) { try? FileManager.default.removeItem(at: file) }
    /// The settings file's bytes, or nil when this edition cannot reach them.
    static func configData(edition: Edition = .current, bookmark: URL = ObsAccess.bookmarkFile) -> Data? {
        if edition.readsObsFiles {
            return try? Data(contentsOf: FileManager.default.homeDirectoryForCurrentUser.appendingPathComponent(configPath))
        }
        guard let folder = chosenFolder(at: bookmark) else { return nil }
        let scoped = folder.startAccessingSecurityScopedResource()
        defer { if scoped { folder.stopAccessingSecurityScopedResource() } }
        return configFile(in: folder).flatMap { try? Data(contentsOf: $0) }
    }
    /// Offline check in a folder of its own: the three folders a person may choose, a folder without the file, and the
    /// bookmark that remembers the choice. Never the Keychain, and never OBS's real settings.
    static func selfTest() throws {
        func check(_ okay: Bool, _ label: String) throws { if !okay { throw PanelFailure.message("Self-test: " + label) } }
        let root = FileManager.default.temporaryDirectory.appendingPathComponent("fadester-obs-folder-\(UUID().uuidString)", isDirectory: true)
        let websocket = root.appendingPathComponent("obs-studio/plugin_config/obs-websocket", isDirectory: true)
        try FileManager.default.createDirectory(at: websocket, withIntermediateDirectories: true)
        defer { try? FileManager.default.removeItem(at: root) }
        let json = Data("{\"server_enabled\":true,\"auth_required\":true,\"server_port\":4466,\"server_password\":\"pw\"}".utf8)
        try json.write(to: websocket.appendingPathComponent("config.json"))
        let studio = root.appendingPathComponent("obs-studio", isDirectory: true)
        for folder in [studio, studio.appendingPathComponent("plugin_config"), websocket] {
            try check(configFile(in: folder)?.resolvingSymlinksInPath() == websocket.appendingPathComponent("config.json").resolvingSymlinksInPath(), "OBS's settings file in \(folder.lastPathComponent)")
        }
        try check(configFile(in: root) == nil, "a folder without OBS's settings is refused")
        let bookmark = root.appendingPathComponent("support/obs-settings-folder.bookmark")
        try check(configData(edition: .store, bookmark: bookmark) == nil, "the store edition reads nothing before a folder is chosen")
        try rememberFolder(studio, at: bookmark)
        try check(chosenFolder(at: bookmark)?.standardizedFileURL.resolvingSymlinksInPath() == studio.standardizedFileURL.resolvingSymlinksInPath(), "the chosen folder is remembered")
        let read = configData(edition: .store, bookmark: bookmark)
        try check(read == json, "the store edition reads OBS's settings through the chosen folder")
        try check(LocalFiles.obsPort(from: read) == 4466 && (try? LocalFiles.password(port: 4466, settings: read.flatMap { try? JSONSerialization.jsonObject(with: $0) as? [String: Any] })) == "pw",
                  "the port and password come from the chosen folder")
        forgetFolder(at: bookmark)
        try check(chosenFolder(at: bookmark) == nil, "a forgotten folder is not read")
        try check(Edition.download.readsObsFiles && !Edition.download.keepsPassword && !Edition.store.readsObsFiles && Edition.store.keepsPassword,
                  "only the store edition keeps the password and reads OBS's settings through a chosen folder")
        print("PASS: the store edition reads OBS's settings only through the folder chosen once (obs-studio, plugin_config or obs-websocket), remembered by a bookmark.")
    }
}

/// The store edition keeps the OBS password typed into the panel in the Keychain, never in the settings file. The
/// data-protection keychain needs the signed app's application identifier (the store profile gives it); an ad-hoc
/// test build has none, and falls back to the login keychain.
enum ObsKeychain {
    static let service = "Fadester Companion: OBS WebSocket password"
    static let account = "obs-websocket"
    private static func base(_ dataProtection: Bool) -> [String: Any] {
        var query: [String: Any] = [kSecClass as String: kSecClassGenericPassword, kSecAttrService as String: service, kSecAttrAccount as String: account]
        if dataProtection { query[kSecUseDataProtectionKeychain as String] = true }
        return query
    }
    private static func either(_ body: (Bool) -> OSStatus) -> OSStatus {
        let status = body(true)
        return status == errSecMissingEntitlement ? body(false) : status
    }
    /// The kept password, or "" when there is none.
    static func read() -> String {
        var found: String?
        _ = either { dataProtection in
            var query = base(dataProtection)
            query[kSecReturnData as String] = true
            query[kSecMatchLimit as String] = kSecMatchLimitOne
            var item: CFTypeRef?
            let status = SecItemCopyMatching(query as CFDictionary, &item)
            if status == errSecSuccess, let data = item as? Data { found = String(data: data, encoding: .utf8) }
            return status
        }
        return found ?? ""
    }
    /// Keeps this password; an empty one removes the kept password. True when the Keychain took it.
    @discardableResult
    static func write(_ password: String) -> Bool {
        if password.isEmpty {
            let status = either { SecItemDelete(base($0) as CFDictionary) }
            return status == errSecSuccess || status == errSecItemNotFound
        }
        let data = Data(password.utf8)
        let status = either { dataProtection in
            let updated = SecItemUpdate(base(dataProtection) as CFDictionary, [kSecValueData as String: data] as CFDictionary)
            guard updated == errSecItemNotFound else { return updated }
            var add = base(dataProtection)
            add[kSecValueData as String] = data
            add[kSecAttrLabel as String] = service
            return SecItemAdd(add as CFDictionary, nil)
        }
        return status == errSecSuccess
    }
}

enum Lamp: Equatable { case green, amber, red, grey }

struct LightState: Equatable {
    let lamp: Lamp
    let text: String
    let button: String?
    let action: String?
    init(_ lamp: Lamp, _ text: String, button: String? = nil, action: String? = nil) {
        self.lamp = lamp; self.text = text; self.button = button; self.action = action
    }
}

/// What Midi Fadester says about the controllers that work through their own plugin (the host's CONTROLLER-STATE line,
/// from the presence answer): the MIDI controller chosen or open, and Fadester for OBS in the Stream Deck app or OpenDeck.
/// known is false without Midi Fadester 1.9.1 or later, or while the controls are off. As on Windows (PluginControllers).
struct PluginControllers: Equatable {
    var known = false, midi = "", midiOpen = false, streamDeck = false, openDeck = false
}

/// Pure header readiness state machine (mirrors Windows Readiness in tourbox/panel/ShowMe.cs).
enum Readiness {
    static let controllerMarker = "CONTROLLER-STATE "
    /// The host's CONTROLLER-STATE line; nil for any other line. A line it cannot read is unknown. As on Windows.
    static func controllerState(_ line: String) -> PluginControllers? {
        guard line.hasPrefix(controllerMarker) else { return nil }
        guard let data = line.dropFirst(controllerMarker.count).data(using: .utf8),
              let object = try? JSONSerialization.jsonObject(with: data) as? [String: Any],
              object["known"] as? Bool == true else { return PluginControllers() }
        var state = PluginControllers(known: true)
        state.midi = (object["midi"] as? String ?? "").trimmingCharacters(in: .whitespaces)
        state.midiOpen = object["midiOpen"] as? Bool == true && !state.midi.isEmpty
        state.streamDeck = object["streamdeck"] as? Bool == true
        state.openDeck = object["opendeck"] as? Bool == true
        return state
    }
    /// A MIDI controller's name as the light shows it: at most 18 characters, then "…".
    static func shortName(_ name: String) -> String {
        let trimmed = name.trimmingCharacters(in: .whitespaces)
        return trimmed.count <= 18 ? trimmed : String(trimmed.prefix(17)).trimmingCharacters(in: .whitespaces) + "\u{2026}"
    }
    /// The one Controller light in the strip (owner decision 2026-12-19), as on Windows (Readiness.Controller): green names
    /// the one controller working (the TourBox light's own words) or counts two or more; with none working, the TourBox
    /// light when it needs attention, or "MIDI: disconnected" for one open earlier in this run of the controls; else grey.
    static func controller(tourBox: LightState, plugins: PluginControllers, midiEver: Bool) -> LightState {
        var working: [LightState] = []
        if tourBox.lamp == .green { working.append(tourBox) }
        if plugins.known {
            if plugins.midiOpen { working.append(LightState(.green, L("liCtrMidi", shortName(plugins.midi)))) }
            if plugins.streamDeck { working.append(LightState(.green, L("liCtrDeck"))) }
            if plugins.openDeck { working.append(LightState(.green, L("liCtrOpenDeck"))) }
        }
        if working.count == 1 { return working[0] }
        if working.count > 1 { return LightState(.green, L("liCtrMany", String(working.count))) }
        if tourBox.lamp == .amber || tourBox.lamp == .red { return tourBox }
        if plugins.known && midiEver && !plugins.midiOpen { return LightState(.amber, L("liCtrMidiLost")) }
        if tourBox.button != nil { return tourBox }
        return LightState(.grey, L("liCtrNone"))
    }
    static func obs(connected: Bool, running: Bool, problem: String?, studioOff: Bool, controlsOn: Bool) -> LightState {
        // Studio Mode off: the light's own button turns it on (it asks OBS, nothing else changes). Shown with the controls
        // on too: they start by themselves now, and Preview and the T-bar do nothing until Studio Mode is on.
        if connected {
            return studioOff
                ? LightState(.amber, L("liObsStudio"), button: L("btnTurnOn"), action: "studioOn")
                : LightState(.green, L("liObsOn"))
        }
        if !running {
            return LightState(.red, L("liObsClosed"), button: L("btnOpenObs"), action: "openObs")
        }
        if problem == "obs-bad-password" {
            return LightState(.amber, L("liObsPassword"), button: L("btnShowMe"), action: "password")
        }
        if problem == nil {
            return LightState(.grey, L("liObsLooking"))
        }
        return LightState(.amber, L("liObsSetting"), button: L("btnShowMe"), action: "server")
    }

    /// How long after OBS opened a "no answer" still counts as OBS starting up (its WebSocket server opens a few seconds
    /// after its window); as on Windows (ShowMe.cs Readiness.ObsStartSeconds).
    static let obsStartSeconds: TimeInterval = 20
    /// How long another message keeps the header before OBS's sentence comes back; a click that did not work keeps it longer.
    static let headlineHoldSeconds: TimeInterval = 8
    static let failureHoldSeconds: TimeInterval = 30

    /// The OBS problem the header, the OBS light and the port and password fields all use (hand test finding 22): OBS that
    /// opened moments ago and does not answer yet is still starting, not a WebSocket setting to change.
    static func obsProblemShown(running: Bool, problem: String?, justStarted: Bool) -> String? {
        running && justStarted && problem == "obs-no-answer" ? nil : problem
    }

    /// The header sentence OBS's state asks for (a catalog key), or nil when OBS is connected: the same state the OBS light
    /// shows, as on Windows (Readiness.ObsHeadline). OBS closed: open it (its button is on the OBS light, just below). OBS
    /// running and not answering: the WebSocket steps, and only then. A refused sign-in keeps its own steps.
    static func obsHeadline(connected: Bool, running: Bool, problem: String?) -> String? {
        if connected { return nil }
        if !running { return "obsClosedHead" }
        switch problem {
        case nil: return "obsWaiting" // OBS is starting, or a scan is under way
        case "obs-bad-password"?: return "obsBadPassword"
        case "obs-no-password"?: return "obsNoPassword"
        case "obs-auth-off"?: return "obsAuthOff"
        default: return "obsNoAnswer"
        }
    }

    /// Whether the header shows the OBS sentence now: it is new, or the header shows something else and that has had its time.
    static func headlineDue(key: String?, shownKey: String?, headerShowsIt: Bool, secondsSinceNote: TimeInterval, hold: TimeInterval = Readiness.headlineHoldSeconds) -> Bool {
        guard let key = key else { return false }
        if key != shownKey { return true }
        return !headerShowsIt && secondsSinceNote >= hold
    }

    /// What the panel and the host say by themselves while the controls start or wait (HostController's changed texts and
    /// the auto-start note): Activity only while OBS's sentence is in the header, so it does not hide "Click Open OBS below".
    static func isChatter(_ text: String) -> Bool {
        [L("macHostConnecting"), L("liCtlWaiting"), L("macHostDisarmed"), L("controlsOnObs"), L("autoStarted")].contains(text)
    }

    /// The header's OBS rule as a value the panel keeps (Panel.rule): what the header shows and which lines go to Activity,
    /// for every event, so ModelTests can run the Windows self-test's sequence on it without a window (Sonnet QA, step 2 r2).
    struct HeaderRule {
        /// What the header shows now.
        private(set) var header = ""
        /// The OBS sentence (a key) the header last showed, nil once OBS is connected.
        private(set) var shownHeadline: String?
        private var headlineLogged: String?, justAnnounced: String?
        private var noteAt = Date.distantPast, noteHold = Readiness.headlineHoldSeconds

        /// A message for the header (a save, an action, a failure with failureHoldSeconds). Activity is the caller's.
        mutating func message(_ text: String, hold: TimeInterval = Readiness.headlineHoldSeconds, now: Date = Date()) {
            header = text; noteAt = now; noteHold = hold
        }
        /// The message in the header has ended (a scan someone clicked has its answer): OBS's sentence may come back at once.
        mutating func endMessage() { noteAt = .distantPast }
        /// Every Activity line passes here: the OBS sentence just announced is remembered, so it is not logged twice in a row.
        mutating func noted(_ line: String) {
            headlineLogged = line == justAnnounced ? line : nil
            justAnnounced = nil
        }
        /// OBS's state now: key and its words (nil: connected, or no rule). Returns the new sentence for Activity, once.
        mutating func apply(key: String?, text: String, now: Date = Date()) -> [String] {
            guard let key = key else { shownHeadline = nil; return [] }
            guard Readiness.headlineDue(key: key, shownKey: shownHeadline, headerShowsIt: header == text,
                                        secondsSinceNote: now.timeIntervalSince(noteAt), hold: noteHold) else { return [] }
            let isNew = key != shownHeadline
            shownHeadline = key
            header = text
            if isNew { justAnnounced = text; return [text] }
            return []
        }
        /// What the panel or the host says by itself: Activity only while OBS's sentence is up, the header otherwise.
        /// quitting: a stop or Quit is under way; its "Stopping the controls…" stays and the chatter goes to Activity only.
        mutating func chatter(_ text: String, key: String?, keyText: String, quitting: Bool = false, now: Date = Date()) -> [String] {
            if quitting { return [text] }
            guard key != nil else { message(text, now: now); return [] }
            return apply(key: key, text: keyText, now: now) + [text]
        }
        /// A line about OBS's connection (a scan that failed): the header shows OBS's sentence; Activity gets the line once.
        /// With OBS closed or starting the WebSocket steps are not the advice: Activity gets raw, or the sentence itself.
        mutating func obsNote(_ text: String, raw: String? = nil, key: String?, keyText: String, now: Date = Date()) -> [String] {
            guard let key = key else { message(text, now: now); return [text] }
            let announced = apply(key: key, text: keyText, now: now)
            let kept = (key == "obsClosedHead" || key == "obsWaiting") ? (raw ?? keyText) : text
            // The sentence just announced is not logged again (it is the first line of `announced`, or was logged just before).
            if kept == headlineLogged || announced.contains(kept) { return announced }
            return announced + [kept]
        }
    }

    /// Whether the header follows OBS's state at all (Panel.headline): not before the desktop is read, not while the settings
    /// are unreadable (that message stays), not while a stop or Quit waits ("Stopping the controls…" stays however long the
    /// host takes, agy full QA, finding 5), and not in a preview picture.
    static func headlineShown(desktopRead: Bool, invalidSettings: Bool, quitting: Bool, stopping: Bool, preview: Bool) -> Bool {
        desktopRead && !invalidSettings && !quitting && !stopping && !preview
    }

    /// How a text HostController.changed hands the panel goes into the header.
    enum HostText: Equatable { case chatter, plain, failure }
    /// chatter: Activity only while OBS's sentence is up (isChatter). plain: an ordinary message (stopped, stopping,
    /// quitting). failure: kept failureHoldSeconds. Only the reason a host that ended with an error gives
    /// (HostController's lastError, or macHostStopped) is a failure: a new changed text must be added to one of the two
    /// lists here, or it is treated as that error reason.
    static func hostText(_ text: String) -> HostText {
        if isChatter(text) { return .chatter }
        if [L("stopped"), L("macHostStopping"), L("quitting")].contains(text) { return .plain }
        return .failure
    }

    static func isTourBoxConsole(bundleID: String?, localizedName: String?) -> Bool {
        switch bundleID?.lowercased() {
        case "com.tourbox.ui.launch", "com.tourbox.console", "com.tourbox.ui.tourboxconsole": return true
        case nil: return localizedName?.caseInsensitiveCompare("TourBox Console") == .orderedSame
        default: return false
        }
    }

    /// The Windows panel's Readiness.TourBox has the same states (and greys a closed Console while a game controller is in use).
    /// used: TourBox was chosen or has been used on this Mac (TourBox Console installed or running, a preset in Console, or
    /// the preset saved for import here). Until then nothing asks to get, open or import anything: a neutral grey light with
    /// no button; the TourBox setup stays on the Setup page and in Help (onboarding design v2, decision 6), as on Windows.
    static func tourBox(consoleRunning: Bool, consoleInstalled: Bool = true, mixOnly: Bool = false, oldPreset: Bool = false, noPreset: Bool = false, used: Bool = true) -> LightState {
        if mixOnly { return LightState(.grey, L("liTbOff")) }
        if !used && !consoleRunning && !consoleInstalled { return LightState(.grey, L("liTbNotUsed")) }
        // An older Fadester preset in Console: some controls do other things than the panel's map says (FIX-9).
        if consoleRunning && oldPreset { return LightState(.amber, L("liTbOld"), button: L("btnImportNew"), action: "importPreset") }
        // Console runs but holds no OBS Fadester preset (read from Console's own files, PresetAge): the TourBox does nothing
        // for OBS yet, so the light is not green. Unknown (files unreadable, a new Console format) stays "ready".
        if consoleRunning && noPreset { return LightState(.amber, L("liTbNone"), button: L("btnImport"), action: "importPreset") }
        if consoleRunning { return LightState(.green, L("liTbReady")) }
        if !consoleInstalled { return LightState(.amber, L("liTbMissing"), button: L("btnDownload"), action: "downloadConsole") }
        return LightState(.amber, L("liTbClosed"), button: L("btnOpenConsole"), action: "openConsole")
    }

    /// An optional section's state in a few words, beside its title, so a closed section still says what it does (U3-05).
    static func mixSummary(on: Bool, only: Bool) -> String { L(!on ? "off" : only ? "sumMixOnly" : "on") }
    static func vjsterSummary(on: Bool, target: String, port: Int) -> String { on ? L("sumVjster", target, String(port)) : L("off") }
    /// Whether the OBS port and password are worth showing: OBS runs here and refuses the sign-in or does not answer.
    static func needsObsFields(connected: Bool, running: Bool, problem: String?) -> Bool { !connected && running && problem != nil }
    /// The Setup page's three import steps, naming the folder and the file the preset was written to; before a save,
    /// Downloads and the preset's own name.
    static func importSteps(saved: URL?) -> String {
        let folder = saved?.deletingLastPathComponent().lastPathComponent ?? ""
        return L("macImportSteps", folder.isEmpty || folder == "/" ? L("macDownloads") : folder, LocalFiles.shownPresetName(saved: saved))
    }
    /// A light needs a closed part of the Setup page: it opens once per problem, so a part the user closed again stays closed.
    static func opensFold(needed: Bool, called: Bool, open: Bool) -> Bool { needed && !called && !open }
    /// The parts to open again at the next start: the ones the user opened, never one a light opened (QA-C04).
    static func foldsToRemember(_ folds: [(id: String, byUser: Bool)]) -> [String] { folds.filter { $0.byUser }.map { $0.id } }

    /// usedBefore: a video has been connected on this Mac at some time. VJster is on by default, so until then a missing
    /// video is not a fault (grey, with the same button), and a busy port is amber, not red. As on Windows.
    static func vjster(enabled: Bool, controlsOn: Bool, connectedPeers: Int, portBusy: Bool = false, mixOnly: Bool = false, usedBefore: Bool = true, onDeck: Bool = false) -> LightState {
        if !enabled || mixOnly { return LightState(.grey, L("liVjOff")) }
        // The suite's own Stream Deck or OpenDeck plugin holds the port: the deck has the video. No fault, so no red.
        if portBusy && onDeck { return LightState(.grey, L("liVjDeck"), button: L("btnShowMe"), action: "vjsterPort") }
        if portBusy { return LightState(usedBefore ? .red : .amber, L("liVjPort"), button: L("btnShowMe"), action: "vjsterPort") }
        if !controlsOn { return LightState(usedBefore ? .green : .grey, L("liVjReady")) }
        return connectedPeers > 0
            ? LightState(.green, L("liVjOn"))
            : LightState(usedBefore ? .amber : .grey, L("liVjWait"), button: L("btnShowMe"), action: "vjsterWait")
    }

    /// VJster's Chrome Web Store page (Fadester Suite Setup's VjsterStoreUrl); no ?hl=, the store picks its own language. As on Windows.
    static let vjsterStoreUrl = "https://chromewebstore.google.com/detail/daohboebokfmamkblejcpbblfnaijgnb"
    /// "2 Choose your controller" also names the controllers that work through their own plugin (owner request 2026-12-19),
    /// each a Fadester Help picture (artwork/devices/<id>.png) that opens a link which does not go stale: Fadester for OBS on
    /// the Elgato Marketplace, the OpenDeck help page in this language, Midi Fadester's latest GitHub release. As on Windows.
    static let deviceIds = ["stream-deck", "opendeck", "midi"]
    static let streamDeckUrl = "https://marketplace.elgato.com/product/fadester-for-obs-5b595330-d74f-4619-9d25-568589d07222"
    static let midiFadesterUrl = "https://github.com/jbrick2070/midi-fadester/releases/latest"
    static func deviceUrl(_ id: String, locale: String) -> String {
        switch id {
        case "stream-deck": return streamDeckUrl
        case "opendeck": return RuntimePaths.helpSite + locale + "/opendeck.html"
        default: return midiFadesterUrl
        }
    }
    /// Whether the VJster section shows "Don't have VJster yet? Add VJster to Chrome" (owner decision 2026-11-30): while the
    /// Chrome extension is not connected (Chrome may just be closed, so it never says VJster is missing), hidden once it is.
    /// Only the Chrome extension ("browser") counts: the OBS video page says nothing about VJster being in Chrome. As on Windows.
    static func showsVjsterStore(peers: Set<String>) -> Bool { !peers.contains("browser") }

    /// The host's own sentence when Preview or the T-bar is used with Studio Mode off (StudioFader.ReadScenesAsync).
    static func saysStudioOff(_ line: String) -> Bool { line.contains("Enable Studio Mode in OBS before using Preview or the T-bar.") }

    /// As on Windows (ShowMe.cs Readiness.Controls): with the controls off and OBS not connected the button is Try again,
    /// which reads OBS and then starts them. With VJster on, the host stays armed without OBS for Chrome's videos (FIX-8):
    /// amber "on, waiting for OBS", as on Windows.
    static func controls(running: Bool, armed: Bool, axTrusted: Bool = true, obsConnected: Bool = true) -> LightState {
        if !running {
            if !axTrusted { return LightState(.amber, L("macLiAxNeeded"), button: L("macBtnGrant"), action: "grantAx") }
            return obsConnected
                ? LightState(.grey, L("liCtlOff"), button: L("btnStart"), action: "start")
                : LightState(.grey, L("liCtlOff"), button: L("btnTryAgain"), action: "tryAgain")
        }
        if !armed { return LightState(.amber, L("macLiCtlStarting"), button: L("macBtnStop"), action: "stop") }
        if !obsConnected { return LightState(.amber, L("liCtlWaiting"), button: L("macBtnStop"), action: "stop") }
        return LightState(.green, L("liCtlOn"), button: L("macBtnStop"), action: "stop")
    }

    /// Whether the controls start by themselves at launch (FIX-5 and FIX-8, hand test 2026-11-17), as on Windows
    /// (ShowMe.cs Readiness.AutoStart). OBS need not be open while VJster is on: the host serves Chrome's videos without
    /// it and connects to OBS when it appears. Without VJster, or in mix-only mode, there is nothing to do before OBS
    /// answers, so those still wait for it. One Mac rule: never when Accessibility is still needed, so no system prompt
    /// appears at launch: a first run starts as soon as Accessibility is granted. On a first run too (the owner's decision,
    /// 2026-11-20), and never after the user pressed Stop ("off"). settingsSaved is no longer part of the rule; it is kept
    /// for the callers.
    static func autoStart(settingsSaved: Bool, settingsValid: Bool, remembered: String?, obsConnected: Bool, controlsOn: Bool, axReady: Bool,
                          vjsterOn: Bool = false, mixOnly: Bool = false) -> Bool {
        settingsValid && remembered != "off" && !controlsOn && axReady && (obsConnected || (vjsterOn && !mixOnly))
    }

    /// Like the Windows panel's Readiness.Reminder: nothing in Stream Deck-only mode, which needs neither the T-bar nor the
    /// TourBox preset; nothing while Chrome is in front (VJster's turn) or OBS is closed (nothing to bring forward), FIX-8.
    static func reminder(controlsOn: Bool, obsHidden: Bool, consoleRunning: Bool, frontIsObs: Bool, mixOnly: Bool = false,
                         frontIsChrome: Bool = false, obsRunning: Bool = true, autoSwitch: Bool? = nil, activeFadester: Bool? = nil) -> String? {
        guard controlsOn && !mixOnly else { return nil }
        // Auto Switch off (TourBox Console's customConfig): the selected preset serves every app in front, so OBS need not be
        // in front; but another selected preset makes every TourBox control do something else (hand test 2026-11-17).
        if consoleRunning && autoSwitch == false && activeFadester == false { return L("remindSelectPreset") }
        guard obsRunning else { return nil }
        if obsHidden { return L("macRemindObsHidden") }
        // Auto Switch unknown (Console's settings unreadable or in a new format): no strip rather than a wrong one.
        if consoleRunning && autoSwitch == true && !frontIsObs && !frontIsChrome { return L("remindObsFront") }
        return nil
    }

    static func banner(controlsOn: Bool, obsHidden: Bool, consoleRunning: Bool, frontIsObs: Bool, axTrusted: Bool = true, mixOnly: Bool = false,
                       frontIsChrome: Bool = false, obsRunning: Bool = true, autoSwitch: Bool? = nil, activeFadester: Bool? = nil) -> (text: String, button: String, action: String)? {
        if !controlsOn && !axTrusted {
            return (L("macAxBanner"), L("macBtnGrantAx"), "grantAx")
        }
        if let obsText = reminder(controlsOn: controlsOn, obsHidden: obsHidden, consoleRunning: consoleRunning, frontIsObs: frontIsObs, mixOnly: mixOnly,
                                  frontIsChrome: frontIsChrome, obsRunning: obsRunning, autoSwitch: autoSwitch, activeFadester: activeFadester) {
            if obsText == L("remindSelectPreset") { return (obsText, L("btnOpenConsole"), "openConsole") }
            return (obsText, L("btnBringObs"), "openObs")
        }
        return nil
    }

    /// A VS-METER line from the host (or a scan) as the meter line, in the panel's language; nil for any other line.
    /// The same words and bars as the Windows panel's FormatVsMeter.
    static func vsMeter(_ line: String) -> String? {
        guard line.hasPrefix("VS-METER: ") else { return nil }
        let body = line.dropFirst(10).trimmingCharacters(in: .whitespaces)
        switch body {
        case "not_loaded": return L("vsNotLoaded")
        case "panic": return L("vsPanic")
        case "no_audio": return L("vsNoAudio")
        default: break
        }
        let parts = body.split(separator: " ").map(String.init)
        guard parts.count >= 8, parts[0] == "active" else { return "" }
        let numbers = parts[1...7].compactMap { Int($0) }
        guard numbers.count == 7 else { return "" }
        let blocks = Array("▁▂▃▄▅▆▇█")
        let bars = numbers[3...6].map { String(blocks[max(0, min(7, ($0 * 7 + 50) / 100))]) }.joined()
        return L(numbers[1] != 0 ? "vsMeterLocked" : "vsMeterActive", numbers[0], numbers[2], bars)
    }

    static func obsProblem(from text: String) -> String {
        let lower = text.lowercased()
        if lower.contains("obs-bad-password") || lower.contains("did not accept authentication") || lower.contains("did not accept the password") {
            return "obs-bad-password"
        }
        if lower.contains("obs-auth-off") || lower.contains("authentication enabled") {
            return "obs-auth-off"
        }
        if lower.contains("obs-no-password") || lower.contains("enable authenticated obs websocket") {
            return "obs-no-password"
        }
        return "obs-no-answer"
    }

    static func vjsterPeers(after line: String, current: Set<String>) -> Set<String> {
        var next = current
        if line == "VJster: the Chrome extension connected" || line == "VJster: extension connected" {
            next.insert("browser")
        } else if line == "VJster: the OBS video page connected" || line == "VJster: OBS page connected" {
            next.insert("obs")
        } else if line.hasPrefix("VJster: the Chrome extension disconnected") || line.hasPrefix("VJster: extension disconnected") {
            next.remove("browser")
        } else if line.hasPrefix("VJster: the OBS video page disconnected") || line.hasPrefix("VJster: OBS page disconnected") {
            next.remove("obs")
        } else if line == "VJster link stopped" {
            next.removeAll()
        }
        return next
    }

    /// How a line starts that names a layer the host picked by itself (PanelLine.PickedMarker in the host).
    static let pickedMarker = "LAYER-PICKED "

    /// The layer the host picked by itself (DeskActions.FillLayers), from the one line it writes for that: the marker at
    /// the very start, then one JSON object (layer 1 or 2, scene, source). Empty for every other line. Activity text also
    /// carries video titles and other text from outside, so the sentence people read ("Layer 1 = scene › source (picked
    /// automatically…") is never searched: the host lets no free text start a line with the marker (PanelLine.Free).
    static func pickedLayers(_ line: String) -> [(layer: Int, scene: String, source: String)] {
        guard line.hasPrefix(pickedMarker),
              let object = try? JSONSerialization.jsonObject(with: Data(line.dropFirst(pickedMarker.count).utf8)),
              let fields = object as? [String: Any], fields.count == 3,
              let number = fields["layer"] as? NSNumber, CFGetTypeID(number) != CFBooleanGetTypeID(),
              let scene = fields["scene"] as? String, let source = fields["source"] as? String else { return [] }
        let layer = number.doubleValue
        guard layer == 1 || layer == 2,
              !scene.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty,
              !source.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty else { return [] }
        return [(Int(layer), scene, source)]
    }

    static func hostFeedback(from line: String) -> String? {
        if line.hasPrefix("RESULT ") {
            guard let sep = line.range(of: ": ") else { return nil }
            let action = String(line[line.index(line.startIndex, offsetBy: 7)..<sep.lowerBound])
            let summary = String(line[sep.upperBound...]).trimmingCharacters(in: .whitespaces)
            guard !summary.isEmpty else { return nil }
            // P0 formats by the host's culture: "0%", or "0 %" with a (narrow) no-break space.
            if summary.range(of: #"· T-bar 0[\s\x{00A0}\x{202F}]?%$"#, options: .regularExpression) != nil {
                if action == "fader.back" || action == "fader.fineBack" {
                    return L("macTbarCw")
                }
            }
            return summary
        }
        if line.hasPrefix("REFUSED ") {
            guard let sep = line.range(of: ": ") else { return nil }
            let reason = String(line[sep.upperBound...]).trimmingCharacters(in: .whitespaces)
            if reason.localizedCaseInsensitiveContains("Choose a different Preview scene first") || reason.localizedCaseInsensitiveContains("Preview is the same scene as Program") {
                return L("macPreviewMatches")
            }
            if reason.localizedCaseInsensitiveContains("cancel/reset the fader") || reason.localizedCaseInsensitiveContains("stuck part-way, press Cancel") {
                return L("macTbarPaused")
            }
            return reason.isEmpty ? nil : reason
        }
        // A VJster line: "Video 1x · …", or since FIX-6 "<title> · [site · ]Video 1x · …" (bridge/VjsterDesk.cs Describe), and the
        // OBS page's own reports "OBS page · [<title> · ]Video 1x · …" (VjsterDesk.ReportLine): both targets alike. Lines that say a
        // target has no video ("VJster: no video is …") are feedback for neither.
        if line.hasPrefix("Video ") || line.contains(" · Video ") {
            return line
        }
        return nil
    }

    /// The VJster port is held by the suite's own Stream Deck or OpenDeck plugin (the host asked it; VjsterDesk.PortInUseLine).
    static func vjsterOnDeck(after line: String, current: Bool) -> Bool {
        // R-LNK-6: the bridge leaves the port to a deck app that has just started (VjsterHost.LeftToDeckLine).
        if line.hasPrefix("VJster port ") { return line.contains(" is held by the VJster actions of ") || line.contains(" is left to Stream Deck or OpenDeck") }
        if line.hasPrefix("The VJster port could not be opened") || line.hasPrefix("VJster link listening on ") || line == "VJster link stopped" { return false }
        return current
    }

    static func vjsterPortBusy(after line: String, current: Bool) -> Bool {
        if (line.hasPrefix("VJster port ") && (line.contains(" is in use") || line.contains(" is held by ") || line.contains(" is left to Stream Deck or OpenDeck"))) || line.hasPrefix("The VJster port could not be opened") {
            return true
        }
        if line.hasPrefix("VJster link listening on ") || line == "VJster link stopped" {
            return false
        }
        return current
    }
}

struct ControlMapRow: Equatable {
    let category: String
    let control: String
    let gesture: String
    let action: String

    static func categoryName(for id: String) -> String {
        switch id.split(separator: ".").first.map(String.init) ?? "" {
        case "mix", "music", "content", "mic", "soundcheck", "undo": return "audio"
        case "fader": return "fade"
        case "media", "vjster": return "media"
        case "overlay", "layer1", "layer2": return "overlay"
        case "capture", "recording", "replay": return "capture"
        case "transition", "take": return "transition"
        case "anchor", "preview": return "scenes"
        default: return "diagnostics"
        }
    }

    static func formatControl(_ raw: String) -> String {
        if raw == "Tour menu" { return L("menu") }
        return raw.split(separator: "+").map { token -> String in
            let part = String(token)
            switch part {
            case "press", "up", "right", "down", "left": return L(part)
            case "c1", "c2": return part.uppercased()
            default: return part.prefix(1).uppercased() + part.dropFirst()
            }
        }.joined(separator: " + ")
    }

    static func formatGesture(_ raw: String) -> String {
        switch raw {
        case "press", "select", "cw", "ccw": return L(raw)
        default: return raw
        }
    }

    static func load(data: Data) throws -> [ControlMapRow] {
        guard let root = try JSONSerialization.jsonObject(with: data) as? [String: Any],
              let presets = root["presets"] as? [String: Any] else {
            throw PanelFailure.message(L("mapUnreadable"))
        }
        var rows: [ControlMapRow] = []
        for key in presets.keys.sorted() {
            guard let bank = presets[key] as? [String: Any] else { continue }
            for section in ["bindings", "nativeBindings", "menuBindings"] {
                guard let items = bank[section] as? [[String: Any]] else { continue }
                for item in items {
                    let id = (item["action"] as? String) ?? (item["function"] as? String) ?? ""
                    let control = item["control"] as? String ?? ""
                    let gesture = item["gesture"] as? String ?? ""
                    let label = item["label"] as? String ?? id
                    rows.append(ControlMapRow(category: categoryName(for: id), control: formatControl(control), gesture: formatGesture(gesture), action: label))
                }
            }
        }
        return rows
    }
}

func redact(_ value: String, secrets: [String]) -> String {
    var clean = value
    for secret in secrets.filter({ !$0.isEmpty }).sorted(by: { $0.count > $1.count }) {
        clean = clean.replacingOccurrences(of: secret, with: "[redacted]")
    }
    return clean.replacingOccurrences(of: "\r", with: " ").replacingOccurrences(of: "\n", with: " ")
}
func redact(_ value: String, secret: String) -> String { redact(value, secrets: [secret]) }

enum ModelTests {
    /// The Windows self-test's status-rule sequence (FadesterTourBox.cs PanelWindow.Test) on Readiness.HeaderRule, the value
    /// Panel keeps: launch with OBS closed, start-up chatter, the controls' OFFLINE: line, a failed click held 30 s, quitting,
    /// OBS starting, OBS open without WebSocket, a Save held 8 s, connected, and a scan someone clicked with OBS closed.
    static func headerRuleSequence(_ check: (Bool, String) throws -> Void) throws {
        var rule = Readiness.HeaderRule(), activity: [String] = []
        var connected = false, running = false, problem: String? = nil, quitting = false, stopping = false
        var now = Date(timeIntervalSinceReferenceDate: 1_000_000)
        let closed = L("obsClosedHead", L("btnOpenObs")), webSocket = L("obsNoAnswer")
        let offline = "OFFLINE: OBS is not answering on port 4455. (obs-no-answer)"
        func key() -> String? {
            guard Readiness.headlineShown(desktopRead: true, invalidSettings: false, quitting: quitting, stopping: stopping, preview: false) else { return nil }
            return Readiness.obsHeadline(connected: connected, running: running, problem: problem)
        }
        func words(_ k: String?) -> String {
            guard let k = k else { return "" }
            return k == "obsClosedHead" ? closed : k == "obsWaiting" ? L(k, 4455) : L(k)
        }
        func log(_ lines: [String]) { for line in lines { activity.append(line); rule.noted(line) } }
        func update() { log(rule.apply(key: key(), text: words(key()), now: now)) }
        func message(_ text: String, hold: TimeInterval = Readiness.headlineHoldSeconds) { rule.message(text, hold: hold, now: now); log([text]) }

        // Launch with OBS closed: the closed sentence, once in Activity.
        update()
        try check(rule.header == closed && activity == [closed], "header rule: OBS closed at launch")
        // The controls start by themselves: their chatter goes to Activity, the header keeps the closed sentence.
        log(rule.chatter(L("macHostConnecting"), key: key(), keyText: words(key()), now: now))
        log(rule.chatter(L("autoStarted"), key: key(), keyText: words(key()), now: now)); update()
        try check(rule.header == closed && activity.last == L("autoStarted"), "header rule: start-up chatter stays out of the header")
        // A scan with OBS closed: the header still says to open OBS; Activity gets the plain line, never the WebSocket steps.
        problem = "obs-no-answer"
        log(rule.obsNote(webSocket, raw: offline, key: key(), keyText: words(key()), now: now)); update()
        try check(rule.header == closed && activity.last == offline && !activity.contains(webSocket), "header rule: a scan with OBS closed")
        // A click that did not work keeps its reason 30 s, not 8.
        message(L("macObsAppMissing"), hold: Readiness.failureHoldSeconds)
        now += Readiness.headlineHoldSeconds + 1; update()
        try check(rule.header == L("macObsAppMissing"), "header rule: a failure is held")
        now += Readiness.failureHoldSeconds; update()
        try check(rule.header == closed, "header rule: a failure is held for a while only")
        // Quitting keeps its line however long the stop takes.
        quitting = true; message(L("quitting")); now += 60; update()
        try check(rule.header == L("quitting") && rule.shownHeadline == nil, "header rule: quitting")
        // The host's own lines while it stops (READY or waiting for OBS) go to Activity; "Stopping the controls…" stays.
        log(rule.chatter(L("controlsOnObs"), key: key(), keyText: words(key()), quitting: true, now: now))
        log(rule.chatter(L("liCtlWaiting"), key: key(), keyText: words(key()), quitting: true, now: now)); update()
        try check(rule.header == L("quitting") && activity.last == L("liCtlWaiting"), "header rule: chatter while quitting stays out of the header")
        quitting = false
        // A normal Stop (not Quit: the OBS rule still runs, host.isStopping is true): the host's own lines go to Activity and
        // the header keeps "Stopping the controls…".
        stopping = true
        message(L("macHostStopping"))
        log(rule.chatter(L("controlsOnObs"), key: key(), keyText: words(key()), quitting: true, now: now))
        log(rule.chatter(L("macHostDisarmed"), key: key(), keyText: words(key()), quitting: true, now: now))
        try check(rule.header == L("macHostStopping") && activity.last == L("macHostDisarmed"), "header rule: chatter during a normal Stop stays out of the header")
        // A slow Stop with OBS closed (it can wait over a minute): past the 8 s hold, "Stopping the controls…" still stays.
        now += Readiness.headlineHoldSeconds + 30; update()
        try check(rule.header == L("macHostStopping"), "header rule: a slow Stop keeps its line past the hold")
        stopping = false
        // OBS opened moments ago (no problem shown during its first seconds): waiting, not the WebSocket steps.
        running = true; problem = nil; update()
        try check(rule.header == words("obsWaiting") && !activity.contains(webSocket), "header rule: OBS starting")
        // OBS open past its first seconds and not answering: the WebSocket steps, once in Activity also with the scan's own note.
        problem = "obs-no-answer"; update()
        log(rule.obsNote(webSocket, key: key(), keyText: words(key()), now: now))
        try check(rule.header == webSocket && activity.filter { $0 == webSocket }.count == 1, "header rule: OBS open, no answer, logged once")
        // The same state again (an automatic look every 15 s) changes nothing and logs nothing.
        let before = activity.count; now += 15; update()
        try check(activity.count == before && rule.header == webSocket, "header rule: an automatic look changes nothing")
        // A Save keeps the header 8 s, then OBS's sentence comes back.
        message(L("saved")); update()
        try check(rule.header == L("saved"), "header rule: a message keeps the header a moment")
        now += Readiness.headlineHoldSeconds; update()
        try check(rule.header == webSocket, "header rule: OBS's sentence comes back")
        // Connected: the header is free for actions; chatter shows in it.
        connected = true; problem = nil; update()
        try check(rule.shownHeadline == nil, "header rule: connected")
        log(rule.chatter(L("controlsOnObs"), key: key(), keyText: words(key()), now: now))
        try check(rule.header == L("controlsOnObs"), "header rule: chatter in the header once OBS is connected")
        // OBS quits, and a scan someone clicked ends its "Reading…" at once.
        connected = false; running = false
        message(L("macReading")); rule.endMessage(); update()
        try check(rule.header == closed && activity.last == closed, "header rule: a scan someone clicked with OBS closed")
    }

    static func run() throws {
        func check(_ okay: Bool, _ label: String) throws { if !okay { throw PanelFailure.message("Self-test: " + label) } }
        var settings = Settings(); settings.musicInput = "Bed • 音楽"; settings.anchors[1] = "Guest / Δ"
        settings.layer1Scene = "Guest"; settings.layer1Source = "Cam A"; settings.layer2Scene = "Guest"; settings.layer2Source = "Clip B"
        settings.vjsterTarget = "obs"; settings.opacityStep = 0.1
        let roundtrip = try Settings(data: settings.encoded())
        try check(roundtrip.musicInput == settings.musicInput && roundtrip.anchors == settings.anchors && roundtrip.layer2Source == "Clip B" && roundtrip.vjsterTarget == "obs" && roundtrip.opacityStep == 0.1, "Unicode, VJster and layer assignments survive JSON")
        try check(roundtrip.vjsterObsToken.count == 32, "OBS page token is generated and roundtripped")
        try check(!Settings.validObsToken("") && Settings.validObsToken(roundtrip.vjsterObsToken), "OBS page key check")
        var moved = roundtrip; moved.vjsterPort = 48151
        try check(Settings.obsPageRestartNeeded(running: true, startedWith: roundtrip, saved: moved) &&
                  !Settings.obsPageRestartNeeded(running: false, startedWith: roundtrip, saved: moved) &&
                  !Settings.obsPageRestartNeeded(running: true, startedWith: roundtrip, saved: roundtrip), "OBS link asks for Stop and Start only when the running page differs")
        try check(try settings.obsBrowserUrl(videoInput: "https://youtu.be/dQw4w9WgXcQ") == "http://127.0.0.1:48150/obs?v=dQw4w9WgXcQ#token=\(settings.vjsterObsToken)", "OBS Browser Source URL extraction")
        try check(Settings.videoId(from: "https://www.youtube.com/embed/videoseries?list=PL123") == nil, "playlist path is not a video id")
        try check(!String(data: try settings.encoded(), encoding: .utf8)!.contains("password"), "password is not a saved setting")
        for bad in ["{\"port\":0}", "{\"port\":true}", "{\"host\":\"example.com\"}", "{\"host\":true}", "{\"host\":null}", "{\"anchors\":[\"one\"]}", "{\"mixEnabled\":1}", "{\"faderStep\":0}", "{\"port\":48150,\"vjsterPort\":48150}", "{\"vjsterExtensionId\":\"bad\"}", "{\"vjsterObsToken\":\"zzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzz\"}", "{\"vjsterTarget\":\"tv\"}", "{\"opacityStep\":0.9}"] {
            do { _ = try Settings(data: Data(bad.utf8)); throw PanelFailure.message("accepted invalid settings") }
            catch PanelFailure.message(let text) { try check(text != "accepted invalid settings", "invalid settings rejected") }
        }
        let disabledClash = try Settings(data: Data("{\"port\":48150,\"vjsterPort\":48150,\"vjsterEnabled\":false}".utf8))
        try check(!disabledClash.vjsterEnabled && disabledClash.port == 48150, "clashing port allowed when VJster is disabled")
        settings.volumeStepDb = .nan
        do { _ = try settings.encoded(); throw PanelFailure.message("accepted nonfinite step") }
        catch PanelFailure.message(let text) { try check(text != "accepted nonfinite step", "nonfinite step rejected") }
        try check(redact("ERROR test-secret\nagain", secret: "test-secret") == "ERROR [redacted] again", "secret redaction")
        try check(redact("pw 1 tok 0123456789abcdef0123456789abcdef", secrets: ["1", "0123456789abcdef0123456789abcdef"]) == "pw [redacted] tok [redacted]", "longest-first multi-secret redaction")
        try check(Readiness.obs(connected: true, running: true, problem: nil, studioOff: false, controlsOn: false) == LightState(.green, "OBS: connected"), "OBS connected light")
        try check(Readiness.mixSummary(on: false, only: false) == "Off" && Readiness.mixSummary(on: true, only: false) == "On" && Readiness.mixSummary(on: true, only: true) == "On, Stream Deck only" &&
                  Readiness.vjsterSummary(on: true, target: "Chrome & OBS page", port: 48150) == "On, Chrome & OBS page, port 48150" && Readiness.vjsterSummary(on: false, target: "x", port: 1) == "Off", "optional sections say their state in one line")
        try check(Readiness.needsObsFields(connected: false, running: true, problem: "obs-bad-password") && !Readiness.needsObsFields(connected: true, running: true, problem: nil) &&
                  !Readiness.needsObsFields(connected: false, running: false, problem: "obs-no-answer") && !Readiness.needsObsFields(connected: false, running: true, problem: nil), "the OBS port and password show when OBS refuses or does not answer")
        try check(Readiness.opensFold(needed: true, called: false, open: false) && !Readiness.opensFold(needed: true, called: true, open: false) &&
                  !Readiness.opensFold(needed: true, called: false, open: true) && !Readiness.opensFold(needed: false, called: false, open: false), "a light opens a closed part once per problem")
        try check(Readiness.foldsToRemember([("obs", false), ("mix", true), ("vjster", false)]) == ["mix"], "only the parts the user opened are remembered")
        try check(Readiness.obs(connected: true, running: true, problem: nil, studioOff: true, controlsOn: false) == LightState(.amber, "OBS: turn on Studio Mode", button: "Turn on", action: "studioOn") &&
                  Readiness.obs(connected: true, running: true, problem: nil, studioOff: true, controlsOn: true).action == "studioOn", "OBS Studio Mode light")
        try check(HostController.tbarReason("T-BAR: Accessibility denied; grant the responsible app The other controls work; the T-bar is looked at again when the Dial is turned.") == L("macTbarAx") &&
                  HostController.tbarReason("OFFLINE: OBS's native T-bar is not parked at zero; move it back to its start in OBS.") == L("macTbarZero") &&
                  HostController.tbarReason("T-BAR: OBS's T-bar can be read again; the Dial works.") == nil &&
                  HostController.tbarReason("RESULT music.up: Music up") == nil, "A waiting T-bar says why in the panel's words")
        try check(HostController.tbarReason("T-BAR: This Fadester Companion moves the T-bar only through Midi Fadester in OBS: install or update it from the Fadester Suite. Fade and Cut work.") == L("tbTbarNoHelper"),
                  "The store edition without Midi Fadester says why the T-bar is off")
        // The store edition (App Sandbox): no T-bar helper, never asks for Accessibility, and the host runs --no-native-tbar.
        let here = URL(fileURLWithPath: "/Fadester"), config = URL(fileURLWithPath: "/settings.json")
        let store = RuntimePaths(resources: here, edition: .store), download = RuntimePaths(resources: here, edition: .download)
        let storeArgs = HostController.runArguments(paths: store, config: config, mixEnabled: true, mixOnly: false)
        let downloadArgs = HostController.runArguments(paths: download, config: config, mixEnabled: false, mixOnly: false)
        try check(!Edition.store.usesAccessibility && Edition.store.accessibilityGranted() && Edition.download.usesAccessibility &&
                  store.native == nil && download.native?.lastPathComponent == "Fadester Companion T-bar.app", "Edition: only the download edition has the T-bar helper and Accessibility")
        try check(storeArgs.contains("--no-native-tbar") && !storeArgs.contains("--native-app") && storeArgs.contains("--input-app") && !storeArgs.contains("--no-mix-provider") &&
                  downloadArgs.contains("--native-app") && !downloadArgs.contains("--no-native-tbar") && downloadArgs.contains("--no-mix-provider") &&
                  HostController.runArguments(paths: store, config: config, mixEnabled: true, mixOnly: true) == ["--run", "--config", "/settings.json", "--mix-only"],
                  "Host arguments for each edition")
        try check(Readiness.autoStart(settingsSaved: true, settingsValid: true, remembered: nil, obsConnected: true, controlsOn: false, axReady: Edition.store.accessibilityGranted()),
                  "The store edition starts the controls without Accessibility")
        try check(Readiness.saysStudioOff("REFUSED preview.next: Enable Studio Mode in OBS before using Preview or the T-bar.") && !Readiness.saysStudioOff("RESULT music.up: Music up"), "Studio Mode line")
        try check(LocalFiles.obsPort(from: Data("{\"server_port\":4466,\"server_password\":\"x\"}".utf8)) == 4466 && LocalFiles.obsPort(from: Data("{\"server_port\":0}".utf8)) == nil &&
                  LocalFiles.obsPort(from: Data("{\"server_port\":true}".utf8)) == nil && LocalFiles.obsPort(from: Data("{ half".utf8)) == nil && LocalFiles.obsPort(from: nil) == nil, "OBS's own port")
        let savedBefore = try Settings(data: Data("{\"port\":4455}".utf8)), firstRun = try Settings(data: Settings().encoded())
        try check(Settings().portAuto && !savedBefore.portAuto && firstRun.portAuto, "The port follows OBS on a first run only")
        try check(Readiness.obs(connected: false, running: false, problem: nil, studioOff: false, controlsOn: false) == LightState(.red, "OBS: not running", button: "Open OBS", action: "openObs"), "OBS closed light")
        try check(Readiness.obs(connected: false, running: true, problem: "obs-bad-password", studioOff: false, controlsOn: false).action == "password", "OBS bad password light")
        try check(Readiness.obs(connected: false, running: true, problem: nil, studioOff: false, controlsOn: false) == LightState(.grey, "OBS: connecting…"), "OBS connecting light")
        let gzOne = Data(base64Encoded: "H4sIAAAAAAACA8tIzcnJV0hLTEktLkkt4gIApLBtmg8AAAA=")!
        let gzTwo = Data(base64Encoded: "H4sIAAAAAAAAAytILCpRyM9LVQAA2miGIgkAAAAfiwgAAAAAAAADK0gsKlEoKc8HACcfsuAIAAAA")!
        try check(PresetAge.gunzip(gzOne) == Data("hello fadester\n".utf8) && PresetAge.gunzip(gzTwo) == Data("part one part two".utf8)
            && PresetAge.gunzip(gzOne.dropLast(4)) == nil && PresetAge.gunzip(Data("not gzip at all, really".utf8)) == nil
            && PresetAge.gunzip(gzOne, limit: 4) == nil, "presets unpack in-process: one and two gzip members; cut, foreign and oversized input refused")
        try check(Readiness.isTourBoxConsole(bundleID: "com.tourbox.ui.launch", localizedName: nil) &&
                  Readiness.isTourBoxConsole(bundleID: "com.tourbox.console", localizedName: "TourBox") &&
                  Readiness.isTourBoxConsole(bundleID: "com.tourbox.ui.TourBoxConsole", localizedName: nil) &&
                  Readiness.isTourBoxConsole(bundleID: nil, localizedName: "TourBox Console") &&
                  !Readiness.isTourBoxConsole(bundleID: "io.github.jbrick2070.fadester-tourbox.panel", localizedName: "Fadester Companion") &&
                  !Readiness.isTourBoxConsole(bundleID: "com.tourbox.console.helper.Renderer", localizedName: "TourBox Helper (Renderer)"),
                  "TourBox readiness recognizes the launcher and Console, not Companion or a helper")
        try check(Readiness.tourBox(consoleRunning: true) == LightState(.green, "TourBox: ready") && Readiness.tourBox(consoleRunning: false).action == "openConsole" && Readiness.tourBox(consoleRunning: false, consoleInstalled: false).action == "downloadConsole", "TourBox Console light")
        try check(Readiness.vjster(enabled: true, controlsOn: false, connectedPeers: 0) == LightState(.green, "VJster: ready"), "VJster ready before start")
        try check(Readiness.vjster(enabled: true, controlsOn: true, connectedPeers: 1) == LightState(.green, "VJster: connected") && Readiness.vjster(enabled: true, controlsOn: true, connectedPeers: 0).action == "vjsterWait", "VJster readiness light")
        try check(Readiness.vjster(enabled: true, controlsOn: true, connectedPeers: 0, portBusy: true).action == "vjsterPort", "VJster port busy light")
        try check(Readiness.vjster(enabled: true, controlsOn: true, connectedPeers: 0, usedBefore: false) == LightState(.grey, "VJster: waiting for video", button: "Show me", action: "vjsterWait") &&
                  Readiness.vjster(enabled: true, controlsOn: false, connectedPeers: 0, usedBefore: false) == LightState(.grey, "VJster: ready") &&
                  Readiness.vjster(enabled: true, controlsOn: true, connectedPeers: 0, portBusy: true, usedBefore: false).lamp == .amber &&
                  Readiness.vjster(enabled: true, controlsOn: true, connectedPeers: 1, usedBefore: false).lamp == .green, "VJster light before a video was ever connected")
        try check(Readiness.showsVjsterStore(peers: []) && !Readiness.showsVjsterStore(peers: ["browser"]) && !Readiness.showsVjsterStore(peers: ["browser", "obs"]) &&
                  Readiness.showsVjsterStore(peers: ["obs"]) &&
                  Readiness.vjsterStoreUrl == "https://chromewebstore.google.com/detail/daohboebokfmamkblejcpbblfnaijgnb" &&
                  L("vjsterStoreLead") == "Don't have VJster yet?" && L("vjsterStoreLink") == "Add VJster to Chrome", "Add VJster to Chrome: shown until VJster is connected, the store page")
        try check(Readiness.deviceIds == ["stream-deck", "opendeck", "midi"] &&
                  Readiness.deviceUrl("stream-deck", locale: "de") == "https://marketplace.elgato.com/product/fadester-for-obs-5b595330-d74f-4619-9d25-568589d07222" &&
                  Readiness.deviceUrl("opendeck", locale: "pt-BR") == "https://jbrick2070.github.io/streamdeck-fadester/help/pt-BR/opendeck.html" &&
                  Readiness.deviceUrl("midi", locale: "ja") == "https://github.com/jbrick2070/midi-fadester/releases/latest" &&
                  L("otherTitle") == "Stream Deck, OpenDeck or MIDI" && L("otherMidi") == "MIDI controller", "Stream Deck, OpenDeck or MIDI: the links, as on Windows")
        do {
            // The one Controller light, as on Windows: Midi Fadester's word, the TourBox light, the MIDI controller's name.
            let apc = Readiness.controllerState("CONTROLLER-STATE {\"known\":true,\"midi\":\"APC40 mkII\",\"midiOpen\":true,\"streamdeck\":false,\"opendeck\":false}") ?? PluginControllers()
            let decks = Readiness.controllerState("CONTROLLER-STATE {\"known\":true,\"midi\":\"\",\"midiOpen\":false,\"streamdeck\":true,\"opendeck\":true}") ?? PluginControllers()
            let gone = Readiness.controllerState("CONTROLLER-STATE {\"known\":true,\"midi\":\"APC40 mkII\",\"midiOpen\":false,\"streamdeck\":false,\"opendeck\":false}") ?? PluginControllers()
            let ready = LightState(.green, L("liTbReady")), idle = LightState(.grey, L("liTbNotUsed"))
            let closed = LightState(.amber, L("liTbClosed"), button: L("btnOpenConsole"), action: "openConsole")
            try check(Readiness.controllerState("Music up") == nil && Readiness.controllerState("CONTROLLER-STATE {\"known\":false}") == PluginControllers() &&
                      Readiness.controllerState("CONTROLLER-STATE nonsense") == PluginControllers() && apc.known && apc.midiOpen && apc.midi == "APC40 mkII" &&
                      !decks.midiOpen && decks.streamDeck && decks.openDeck, "Controller light: the host's CONTROLLER-STATE line")
            try check(Readiness.controller(tourBox: idle, plugins: PluginControllers(), midiEver: false) == LightState(.grey, "Controller: none") &&
                      Readiness.controller(tourBox: ready, plugins: PluginControllers(), midiEver: false) == ready &&
                      Readiness.controller(tourBox: idle, plugins: apc, midiEver: true) == LightState(.green, "MIDI: APC40 mkII") &&
                      Readiness.controller(tourBox: ready, plugins: apc, midiEver: true) == LightState(.green, "Controllers: 2 active") &&
                      Readiness.controller(tourBox: idle, plugins: decks, midiEver: false) == LightState(.green, "Controllers: 2 active") &&
                      Readiness.controller(tourBox: closed, plugins: PluginControllers(), midiEver: false) == closed &&
                      Readiness.controller(tourBox: closed, plugins: apc, midiEver: true) == LightState(.green, "MIDI: APC40 mkII") &&
                      Readiness.controller(tourBox: idle, plugins: gone, midiEver: true) == LightState(.amber, "MIDI: disconnected") &&
                      Readiness.controller(tourBox: idle, plugins: gone, midiEver: false) == LightState(.grey, "Controller: none") &&
                      Readiness.shortName("Novation Launch Control XL") == "Novation Launch C\u{2026}", "Controller light: one light for every controller")
        }
        try check(Readiness.controls(running: false, armed: false, obsConnected: false).action == "tryAgain" &&
                  Readiness.controls(running: false, armed: false, axTrusted: false, obsConnected: false).action == "grantAx", "Controls light offers Try again while OBS is not connected")
        try check(Readiness.autoStart(settingsSaved: true, settingsValid: true, remembered: nil, obsConnected: true, controlsOn: false, axReady: true) &&
                  Readiness.autoStart(settingsSaved: true, settingsValid: true, remembered: "on", obsConnected: true, controlsOn: false, axReady: true) &&
                  !Readiness.autoStart(settingsSaved: true, settingsValid: true, remembered: "off", obsConnected: true, controlsOn: false, axReady: true) &&
                  Readiness.autoStart(settingsSaved: false, settingsValid: true, remembered: nil, obsConnected: true, controlsOn: false, axReady: true) &&
                  !Readiness.autoStart(settingsSaved: false, settingsValid: true, remembered: nil, obsConnected: true, controlsOn: false, axReady: false) &&
                  !Readiness.autoStart(settingsSaved: false, settingsValid: true, remembered: "off", obsConnected: true, controlsOn: false, axReady: true) &&
                  !Readiness.autoStart(settingsSaved: true, settingsValid: false, remembered: "on", obsConnected: true, controlsOn: false, axReady: true) &&
                  !Readiness.autoStart(settingsSaved: true, settingsValid: true, remembered: "on", obsConnected: false, controlsOn: false, axReady: true) &&
                  Readiness.autoStart(settingsSaved: true, settingsValid: true, remembered: "on", obsConnected: false, controlsOn: false, axReady: true, vjsterOn: true) &&
                  !Readiness.autoStart(settingsSaved: true, settingsValid: true, remembered: "on", obsConnected: false, controlsOn: false, axReady: true, vjsterOn: true, mixOnly: true) &&
                  !Readiness.autoStart(settingsSaved: true, settingsValid: true, remembered: "on", obsConnected: false, controlsOn: false, axReady: false, vjsterOn: true) &&
                  !Readiness.autoStart(settingsSaved: true, settingsValid: true, remembered: "on", obsConnected: true, controlsOn: true, axReady: true) &&
                  !Readiness.autoStart(settingsSaved: true, settingsValid: true, remembered: "on", obsConnected: true, controlsOn: false, axReady: false), "Auto-start decision")
        try check(Readiness.tourBox(consoleRunning: true, oldPreset: true).action == "importPreset" &&
                  Readiness.tourBox(consoleRunning: true, mixOnly: true, oldPreset: true).action == nil &&
                  Readiness.tourBox(consoleRunning: false, oldPreset: true).action == "openConsole", "TourBox light with an old preset")
        try check(Readiness.tourBox(consoleRunning: true, noPreset: true) == LightState(.amber, "TourBox: preset not imported", button: "Import", action: "importPreset") &&
                  Readiness.tourBox(consoleRunning: true, oldPreset: true, noPreset: true).text == "TourBox: old preset" &&
                  Readiness.tourBox(consoleRunning: false, noPreset: true).action == "openConsole" &&
                  Readiness.tourBox(consoleRunning: true, mixOnly: true, noPreset: true).action == nil, "TourBox light with no preset imported")
        try check(Readiness.tourBox(consoleRunning: false, consoleInstalled: false, used: false) == LightState(.grey, "TourBox: not in use") &&
                  Readiness.tourBox(consoleRunning: false, consoleInstalled: false, used: true).action == "downloadConsole" &&
                  Readiness.tourBox(consoleRunning: false, consoleInstalled: true, used: false).action == "openConsole" &&
                  Readiness.tourBox(consoleRunning: false, consoleInstalled: false, mixOnly: true, used: false) == LightState(.grey, "TourBox: off"), "TourBox light before TourBox is used here")
        try check(L("obsClosedHead", L("btnOpenObs")) == "OBS isn't running. Click Open OBS below." && L("help") == "Help", "OBS closed sentence and Help")
        try check(!L("obsNoAnswer").contains("Start OBS"), "the WebSocket steps (shown only with OBS running) never ask to start OBS")
        // OBS's saved settings: a password only with authentication on for this port; authentication off is said as that,
        // not as a missing password (the review of 1.6.0).
        func passwordCode(_ settings: [String: Any]?) -> String? {
            do { _ = try LocalFiles.password(port: 4455, settings: settings); return nil } catch let failure as PanelFailure { return failure.code } catch { return "?" }
        }
        try check((try? LocalFiles.password(port: 4455, settings: ["server_enabled": true, "auth_required": true, "server_port": 4455, "server_password": "pw"])) == "pw" &&
                  passwordCode(["server_enabled": true, "auth_required": false, "server_port": 4455, "server_password": "pw"]) == "obs-auth-off" &&
                  passwordCode(["server_enabled": true, "auth_required": false, "server_port": 4466]) == "obs-no-password" &&
                  passwordCode(["server_enabled": true, "auth_required": true, "server_port": 4455, "server_password": ""]) == "obs-no-password" &&
                  passwordCode(nil) == "obs-no-password", "OBS's saved password, and authentication off said as that")
        // One status rule for the header and the OBS light (finding 22), as on Windows.
        try check(Readiness.obsHeadline(connected: true, running: true, problem: nil) == nil &&
                  Readiness.obsHeadline(connected: false, running: false, problem: nil) == "obsClosedHead" &&
                  Readiness.obsHeadline(connected: false, running: false, problem: "obs-no-answer") == "obsClosedHead" &&
                  Readiness.obsHeadline(connected: false, running: false, problem: "obs-bad-password") == "obsClosedHead" &&
                  Readiness.obsHeadline(connected: false, running: true, problem: "obs-no-answer") == "obsNoAnswer" &&
                  Readiness.obsHeadline(connected: false, running: true, problem: "obs-bad-password") == "obsBadPassword" &&
                  Readiness.obsHeadline(connected: false, running: true, problem: "obs-no-password") == "obsNoPassword" &&
                  Readiness.obsHeadline(connected: false, running: true, problem: "obs-auth-off") == "obsAuthOff" &&
                  Readiness.obsHeadline(connected: false, running: true, problem: nil) == "obsWaiting", "OBS headline")
        try check(Readiness.obsProblemShown(running: true, problem: "obs-no-answer", justStarted: true) == nil &&
                  Readiness.obsProblemShown(running: true, problem: "obs-no-answer", justStarted: false) == "obs-no-answer" &&
                  Readiness.obsProblemShown(running: true, problem: "obs-bad-password", justStarted: true) == "obs-bad-password" &&
                  Readiness.obsProblemShown(running: false, problem: "obs-no-answer", justStarted: true) == "obs-no-answer", "OBS starting up")
        for running in [false, true] {
            for problem in [nil, "obs-no-answer", "obs-bad-password", "obs-no-password", "obs-auth-off"] as [String?] {
                let light = Readiness.obs(connected: false, running: running, problem: problem, studioOff: false, controlsOn: true)
                let head = Readiness.obsHeadline(connected: false, running: running, problem: problem)
                try check((light.action == "openObs") == (head == "obsClosedHead") &&
                          (head == "obsNoAnswer" || head == "obsNoPassword" || head == "obsAuthOff") == (light.action == "server") &&
                          (head == "obsBadPassword") == (light.action == "password") && (head == "obsWaiting") == (light.lamp == .grey),
                          "OBS light and header agree (\(running), \(problem ?? "nil"))")
            }
        }
        let hold = Readiness.headlineHoldSeconds, failHold = Readiness.failureHoldSeconds
        try check(Readiness.headlineDue(key: "obsClosedHead", shownKey: nil, headerShowsIt: false, secondsSinceNote: 0) &&
                  Readiness.headlineDue(key: "obsNoAnswer", shownKey: "obsClosedHead", headerShowsIt: true, secondsSinceNote: 0) &&
                  !Readiness.headlineDue(key: nil, shownKey: "obsClosedHead", headerShowsIt: false, secondsSinceNote: 99) &&
                  !Readiness.headlineDue(key: "obsClosedHead", shownKey: "obsClosedHead", headerShowsIt: true, secondsSinceNote: 99) &&
                  !Readiness.headlineDue(key: "obsClosedHead", shownKey: "obsClosedHead", headerShowsIt: false, secondsSinceNote: hold - 1) &&
                  Readiness.headlineDue(key: "obsClosedHead", shownKey: "obsClosedHead", headerShowsIt: false, secondsSinceNote: hold) &&
                  !Readiness.headlineDue(key: "obsClosedHead", shownKey: "obsClosedHead", headerShowsIt: false, secondsSinceNote: hold, hold: failHold) &&
                  Readiness.headlineDue(key: "obsClosedHead", shownKey: "obsClosedHead", headerShowsIt: false, secondsSinceNote: failHold, hold: failHold) &&
                  Readiness.obsStartSeconds == 20 && hold == 8 && failHold == 30, "OBS headline timing, as on Windows")
        try check(Readiness.isChatter(L("macHostConnecting")) && Readiness.isChatter(L("liCtlWaiting")) && Readiness.isChatter(L("macHostDisarmed")) &&
                  Readiness.isChatter(L("autoStarted")) && !Readiness.isChatter(L("stopped")) && !Readiness.isChatter(L("macHostStopped")), "start-up chatter")
        try check(Readiness.hostText(L("macHostConnecting")) == .chatter && Readiness.hostText(L("liCtlWaiting")) == .chatter &&
                  Readiness.hostText(L("stopped")) == .plain && Readiness.hostText(L("macHostStopping")) == .plain && Readiness.hostText(L("quitting")) == .plain &&
                  Readiness.hostText(L("macHostStopped")) == .failure && Readiness.hostText("OBS refused the connection.") == .failure, "host texts in the header")
        try headerRuleSequence(check)
        try PresetAge.check(check)
        try check(Readiness.reminder(controlsOn: true, obsHidden: false, consoleRunning: true, frontIsObs: false, autoSwitch: false, activeFadester: true) == nil &&
                  Readiness.reminder(controlsOn: true, obsHidden: false, consoleRunning: true, frontIsObs: false, autoSwitch: true, activeFadester: true) == L("remindObsFront") &&
                  Readiness.reminder(controlsOn: true, obsHidden: false, consoleRunning: true, frontIsObs: false, obsRunning: false, autoSwitch: false, activeFadester: false) == L("remindSelectPreset") &&
                  Readiness.banner(controlsOn: true, obsHidden: false, consoleRunning: true, frontIsObs: true, autoSwitch: false, activeFadester: false)?.action == "openConsole" &&
                  Readiness.reminder(controlsOn: true, obsHidden: false, consoleRunning: false, frontIsObs: false, autoSwitch: false, activeFadester: false) == nil, "Reminder with Auto Switch")
        try check(Readiness.controls(running: true, armed: true, obsConnected: false) == LightState(.amber, L("liCtlWaiting"), button: L("macBtnStop"), action: "stop"), "Controls light while armed for videos only")
        try check(Readiness.reminder(controlsOn: true, obsHidden: false, consoleRunning: true, frontIsObs: false, autoSwitch: true) != nil &&
                  Readiness.reminder(controlsOn: true, obsHidden: false, consoleRunning: true, frontIsObs: false, frontIsChrome: true) == nil &&
                  Readiness.reminder(controlsOn: true, obsHidden: false, consoleRunning: true, frontIsObs: false, obsRunning: false) == nil, "No bring-OBS reminder with Chrome in front or OBS closed")
        try check(Readiness.controls(running: false, armed: false).action == "start" && Readiness.controls(running: false, armed: false, axTrusted: false).action == "grantAx" && Readiness.controls(running: true, armed: true) == LightState(.green, "Controls: on", button: "Stop", action: "stop"), "Controls readiness light")
        try check(Readiness.banner(controlsOn: false, obsHidden: false, consoleRunning: true, frontIsObs: false, axTrusted: false)?.action == "grantAx", "Accessibility banner before start")
        try check(HostController.explainHostError("ERROR: initialization: guardFailed(\"Accessibility denied; grant the responsible app\")").contains("Grant Accessibility"), "Host Accessibility error explanation")
        try check(Readiness.reminder(controlsOn: true, obsHidden: false, consoleRunning: true, frontIsObs: false, autoSwitch: true) != nil && Readiness.reminder(controlsOn: true, obsHidden: false, consoleRunning: true, frontIsObs: true) == nil, "Frontmost OBS reminder")
        try check(Readiness.reminder(controlsOn: true, obsHidden: true, consoleRunning: true, frontIsObs: false, mixOnly: true) == nil && Readiness.tourBox(consoleRunning: true, mixOnly: true) == LightState(.grey, "TourBox: off") && Readiness.vjster(enabled: true, controlsOn: true, connectedPeers: 1, mixOnly: true) == LightState(.grey, "VJster: off"), "Stream Deck-only lights and reminder")
        try check(Readiness.vsMeter("Music up") == nil && Readiness.vsMeter("VS-METER: not_loaded") == "Visual Sidechain: NOT LOADED" && Readiness.vsMeter("VS-METER: no_audio") == "Visual Sidechain: NO AUDIO" && Readiness.vsMeter("VS-METER: active 120 1 2 100 50 0 25") == "Visual Sidechain: 120 BPM [LOCK] · Beat 2/4 · █▅▁▃" && Readiness.vsMeter("VS-METER: active x") == "", "Visual Sidechain meter line")
        var mixOnlySettings = Settings(); mixOnlySettings.mixEnabled = true; mixOnlySettings.mixOnly = true
        let mixOnlyRoundtrip = try Settings(data: mixOnlySettings.encoded()), defaultRoundtrip = try Settings(data: Settings().encoded())
        try check(mixOnlyRoundtrip.mixOnly && !defaultRoundtrip.mixOnly, "Stream Deck-only setting roundtrips")
        var peers = Readiness.vjsterPeers(after: "VJster: the Chrome extension connected", current: [])
        peers = Readiness.vjsterPeers(after: "VJster: the OBS video page connected", current: peers)
        try check(peers.count == 2 && Readiness.vjsterPeers(after: "VJster: the Chrome extension disconnected (closed)", current: peers) == ["obs"], "VJster peer tracking")
        try check(Readiness.vjsterPeers(after: "VJster: the OBS video page disconnected (closed)", current: ["obs"]).isEmpty, "VJster OBS peer disconnect tracking")
        try check(Readiness.hostFeedback(from: "RESULT vjster.speed.up: Video 1.25x · 1080p · playing") == "Video 1.25x · 1080p · playing", "Host RESULT feedback")
        try check(Readiness.hostFeedback(from: "Clip · Video 1x · Auto (720p) · playing") == "Clip · Video 1x · Auto (720p) · playing" &&
                  Readiness.hostFeedback(from: "News · www.example.com · Video 1x · paused") == "News · www.example.com · Video 1x · paused", "VJster lines that name the video are feedback")
        try check(Readiness.hostFeedback(from: "OBS page · Clip · Video 1x · playing") == "OBS page · Clip · Video 1x · playing" &&
                  Readiness.hostFeedback(from: "OBS page · Video 1x · paused") == "OBS page · Video 1x · paused" &&
                  Readiness.hostFeedback(from: "VJster: no video is loaded in the OBS page.") == nil &&
                  Readiness.hostFeedback(from: "VJster: no video is playing in Chrome.") == nil, "the OBS page's reports are feedback as Chrome's are")
        try check(Readiness.hostFeedback(from: "RESULT fader.forward: T-bar right · T-bar 0%") == "T-bar right · T-bar 0%" &&
                  Readiness.hostFeedback(from: "RESULT fader.back: T-bar left · T-bar 0 %") == L("macTbarCw"), "T-bar hints: a finished throw reads as is, back at rest says turn clockwise")
        let picks = Readiness.pickedLayers(#"LAYER-PICKED {"layer":2,"scene":"Kit Visuals","source":"Kit \u203A Title"}"#)
        try check(picks.count == 1 && picks[0].layer == 2 && picks[0].scene == "Kit Visuals" && picks[0].source == "Kit › Title" && Readiness.pickedLayers("Music up").isEmpty, "Picked layer")
        // Only the host's own line counts: the sentence people read, a video title that copies it, or a marker that is
        // not at the very start of the line or is malformed, changes nothing.
        let forgedPicks = [
            "RESULT layer1.blend.next: Layer 1 blend: Additive Layer 1 = Kit Visuals › Kit Motion (picked automatically; change it on the Assignments tab)",
            "Layer 2 = Live › Camera (picked automatically · Video 1x · playing",
            #"> LAYER-PICKED {"layer":1,"scene":"a","source":"b"}"#, #" LAYER-PICKED {"layer":1,"scene":"a","source":"b"}"#,
            #"LAYER-PICKED {"layer":3,"scene":"a","source":"b"}"#, #"LAYER-PICKED {"layer":"1","scene":"a","source":"b"}"#,
            #"LAYER-PICKED {"layer":true,"scene":"a","source":"b"}"#, #"LAYER-PICKED {"layer":1,"scene":"a"}"#,
            #"LAYER-PICKED {"layer":1,"scene":"a","source":""}"#, #"LAYER-PICKED {"layer":1,"scene":"a","source":"b","more":1}"#,
            "LAYER-PICKED Layer 1 = a › b (picked automatically", "LAYER-PICKED "
        ]
        try check(forgedPicks.allSatisfy { Readiness.pickedLayers($0).isEmpty }, "Forged picked layers are refused")
        try check(Readiness.hostFeedback(from: "REFUSED fader.forward: Choose a different Preview scene first.")?.contains("Scroll") == true, "Same-scene Preview hint")
        let busy = Readiness.vjsterPortBusy(after: "VJster port 48150 is in use, probably by the VJster actions in your Stream Deck or OpenDeck software.", current: false)
        try check(busy && !Readiness.vjsterPortBusy(after: "VJster link listening on 127.0.0.1:48150", current: busy), "VJster port busy tracking")
        let deckLine = "VJster port 48150 is held by the VJster actions of Fadester for OBS on your Stream Deck or OpenDeck: the deck controls the video."
        let leftLine = "VJster port 48150 is left to Stream Deck or OpenDeck, which has just started: its VJster actions get the port first. Trying again in 60 s."
        try check(Readiness.vjsterPortBusy(after: leftLine, current: false) && Readiness.vjsterOnDeck(after: leftLine, current: false), "VJster port left to a deck app that has just started is the deck's light")
        try check(Readiness.vjsterPortBusy(after: deckLine, current: false) && Readiness.vjsterOnDeck(after: deckLine, current: false) &&
                  !Readiness.vjsterOnDeck(after: "VJster port 48150 is in use, probably by the VJster actions in your Stream Deck or OpenDeck software.", current: true) &&
                  !Readiness.vjsterOnDeck(after: "VJster link listening on 127.0.0.1:48150", current: true) && Readiness.vjsterOnDeck(after: "RESULT music.up: Music up", current: true) &&
                  Readiness.vjster(enabled: true, controlsOn: true, connectedPeers: 0, portBusy: true, onDeck: true) == LightState(.grey, L("liVjDeck"), button: L("btnShowMe"), action: "vjsterPort") &&
                  Readiness.vjster(enabled: true, controlsOn: true, connectedPeers: 0, portBusy: true).lamp == .red, "VJster held by the deck is a grey light")
        let sampleHash = LocalFiles.sha256Hex(Data("preset-v1".utf8))
        try check(LocalFiles.presetSyncState(bundledHash: sampleHash, savedHash: nil) == .neverSaved && LocalFiles.presetSyncState(bundledHash: sampleHash, savedHash: sampleHash) == .current && LocalFiles.presetSyncState(bundledHash: sampleHash, savedHash: "older") == .updateAvailable, "Preset freshness tracking")
        let sampleMap = Data("{\"presets\":{\"master\":{\"bindings\":[{\"control\":\"side+knob\",\"gesture\":\"cw\",\"action\":\"vjster.speed.up\",\"label\":\"Video speed up\"}]}}}".utf8)
        let mapRows = try ControlMapRow.load(data: sampleMap)
        try check(mapRows == [ControlMapRow(category: "media", control: "Side + Knob", gesture: "Clockwise", action: "Video speed up")], "Control map formatting")
        print("PASS: panel settings, readiness lights, control map formatting, Unicode/layer/VJster assignments, strict ranges, secret-free serialization and log redaction. No files, OBS, shortcuts or GUI used.")
    }
}

/// Whether TourBox Console holds an older OBS Fadester preset than the one this Companion ships (FIX-9, hand test
/// 2026-11-17: an old copy turned the Knob into the mix level instead of the video speed), as on Windows (PresetAge.cs).
/// Console keeps one ShortDesc per shortcut (modifiers and key code) in the .tb it imports and in the copy it stores; the
/// labels are translated, the shortcuts are not, so this works in every language.
/// unknown: Console's presets could not be read (yet), or none were found to judge. none: Console holds presets, and none
/// is an OBS Fadester preset.
enum PresetState { case unknown, none, current, old }

enum PresetAge {
    /// A stored preset counts as a Fadester preset when at least this many of its shortcuts make up at least this share of
    /// it; Console's factory presets share at most a tenth with ours.
    static let minShared = 10, minShare = 0.6

    static func shortcuts(_ xml: String) -> Set<String> {
        guard let block = try? NSRegularExpression(pattern: "<ShortDesc>(.*?)</ShortDesc>", options: [.dotMatchesLineSeparators]),
              let mods = try? NSRegularExpression(pattern: "<m>([0-9]+)</m>"), let key = try? NSRegularExpression(pattern: "<s>([0-9]+)</s>") else { return [] }
        let text = xml as NSString
        var found = Set<String>()
        for match in block.matches(in: xml, range: NSRange(location: 0, length: text.length)) {
            let inner = text.substring(with: match.range(at: 1)) as NSString
            let range = NSRange(location: 0, length: inner.length)
            guard let m = mods.firstMatch(in: inner as String, range: range), let s = key.firstMatch(in: inner as String, range: range) else { continue }
            found.insert(inner.substring(with: m.range(at: 1)) + ":" + inner.substring(with: s.range(at: 1)))
        }
        return found
    }

    /// unknown: nothing to judge (our own preset unreadable, or no stored preset found). none: Console holds presets and
    /// none is a Fadester preset. old: one of them lacks a shortcut of the shipped preset (Auto Switch may pick it).
    /// old also when Console's import copy shows the buttons laid out differently (0.12.11 swapped bare Side and Short without
    /// changing the set of shortcuts, hand test 2026-11-17), as on Windows. layouts[i] is stored[i]'s layout, or nil.
    static func judge(shipped: Set<String>, stored: [Set<String>], shippedLayout: String? = nil, layouts: [String?] = []) -> PresetState {
        guard !shipped.isEmpty, !stored.isEmpty else { return .unknown }
        var any = false
        for (i, preset) in stored.enumerated() {
            if !isFadester(shipped: shipped, preset: preset) { continue }
            any = true
            if !shipped.isSubset(of: preset) { return .old }
            if let want = shippedLayout, i < layouts.count, let have = layouts[i], have != want { return .old }
        }
        return any ? .current : .none
    }

    /// A preset's button layout: the configBytes of Console's XML (labels live apart, so it is the same in every language).
    static func layout(_ xml: String?) -> String? {
        guard let xml = xml, let start = xml.range(of: "<configBytes>"), let end = xml.range(of: "</configBytes>", range: start.upperBound..<xml.endIndex) else { return nil }
        return String(xml[start.upperBound..<end.lowerBound].filter { !$0.isWhitespace })
    }
    /// An import copy's layout, read again only when the file changes: the check runs every 5 s on the main thread.
    /// read is false only for a copy that exists but cannot be unzipped yet; no copy, or one without a layout, gives nil.
    private static var layoutCache: [String: (Date, String?)] = [:]
    static func cachedLayout(_ url: URL) -> (read: Bool, layout: String?) {
        guard let changed = (try? FileManager.default.attributesOfItem(atPath: url.path))?[.modificationDate] as? Date else { return (true, nil) }
        if let hit = layoutCache[url.path], hit.0 == changed { return (true, hit.1) }
        guard let text = unzip(url) else { return (false, nil) }
        let found = layout(text)
        layoutCache[url.path] = (changed, found)
        return (true, found)
    }
    /// The gzip of Console's XML (a shipped .tb, or Console's import copy), as text; nil when it cannot be read.
    /// Unpacked in-process (zlib), not with /usr/bin/gzip: no child process, so it also works in the App Sandbox.
    static func unzip(_ url: URL) -> String? {
        guard let packed = try? Data(contentsOf: url), let data = gunzip(packed) else { return nil }
        return String(data: data, encoding: .utf8)
    }

    /// The preset this Companion ships (a gzip of Console's XML), or an empty set when it cannot be read.
    static func shipped(_ url: URL) -> Set<String> {
        guard let xml = unzip(url) else { return [] }
        return shortcuts(xml)
    }

    /// gzip (one member or several, as `gzip -dc` reads them) to bytes; nil for anything that is not complete gzip,
    /// or that would unpack to more than `limit` bytes (a preset is a few kilobytes).
    static func gunzip(_ packed: Data, limit: Int = 16 << 20) -> Data? {
        guard packed.count >= 18, packed[packed.startIndex] == 0x1f, packed[packed.startIndex + 1] == 0x8b else { return nil }
        var stream = z_stream()
        // 15 window bits + 16: gzip only (no zlib or raw deflate).
        guard inflateInit2_(&stream, 15 + 16, ZLIB_VERSION, Int32(MemoryLayout<z_stream>.size)) == Z_OK else { return nil }
        defer { inflateEnd(&stream) }
        var output = Data(), chunk = [UInt8](repeating: 0, count: 64 << 10)
        let ok: Bool = packed.withUnsafeBytes { (input: UnsafeRawBufferPointer) -> Bool in
            guard let base = input.bindMemory(to: Bytef.self).baseAddress else { return false }
            stream.next_in = UnsafeMutablePointer(mutating: base)
            stream.avail_in = uInt(input.count)
            while true {
                let status: Int32 = chunk.withUnsafeMutableBufferPointer { buffer in
                    stream.next_out = buffer.baseAddress
                    stream.avail_out = uInt(buffer.count)
                    let result = inflate(&stream, Z_NO_FLUSH)
                    output.append(buffer.baseAddress!, count: buffer.count - Int(stream.avail_out))
                    return result
                }
                if output.count > limit { return false }
                switch status {
                case Z_STREAM_END:
                    if stream.avail_in == 0 { return true }
                    guard inflateReset(&stream) == Z_OK else { return false }   // the next gzip member
                case Z_OK:
                    if stream.avail_in == 0 && stream.avail_out != 0 { return false }   // cut short
                default:
                    return false
                }
            }
        }
        return ok ? output : nil
    }

    /// Console's stored presets: ~/Library/Application Support/TourBox Console/presets/<number> (.bak files are its backups).
    /// complete is false when a preset file could not be read or is not finished (no closing </Preset> yet).
    /// layouts: each stored preset's button layout from Console's import copy (import/<number>), or nil without one.
    static func stored() -> (presets: [Set<String>], complete: Bool, layouts: [String?]) {
        let dir = FileManager.default.homeDirectoryForCurrentUser.appendingPathComponent("Library/Application Support/TourBox Console/presets")
        guard let names = try? FileManager.default.contentsOfDirectory(atPath: dir.path) else { return ([], true, []) }
        var presets: [Set<String>] = [], complete = true, layouts: [String?] = []
        for name in names where !name.isEmpty && name.allSatisfy(\.isNumber) {
            guard let xml = try? String(contentsOf: dir.appendingPathComponent(name), encoding: .utf8), xml.contains("</Preset>") else { complete = false; continue }
            presets.append(shortcuts(xml))
            let copy = dir.deletingLastPathComponent().appendingPathComponent("import/\(name)")
            let (read, found) = cachedLayout(copy)
            if !read { complete = false } // being written: keep the last answer
            layouts.append(found)
        }
        return (presets, complete, layouts)
    }

    /// What Console's files looked like when they were last read: every file in presets and import, customConfig and
    /// tableid, by name, size and time of last change. While it is the same, nothing is read or parsed again (the panel
    /// used to read every preset every 5 s on the main thread).
    static func stamp() -> String {
        let root = FileManager.default.homeDirectoryForCurrentUser.appendingPathComponent("Library/Application Support/TourBox Console")
        var parts: [String] = []
        func describe(_ url: URL, _ label: String) -> String {
            guard let attributes = try? FileManager.default.attributesOfItem(atPath: url.path) else { return label + ":none" }
            let size = (attributes[.size] as? NSNumber)?.int64Value ?? -1
            let changed = (attributes[.modificationDate] as? Date)?.timeIntervalSince1970 ?? 0
            return "\(label):\(size):\(changed)"
        }
        for folder in ["presets", "import"] {
            let dir = root.appendingPathComponent(folder)
            guard let names = try? FileManager.default.contentsOfDirectory(atPath: dir.path) else { parts.append(folder + ":none"); continue }
            for name in names.sorted() { parts.append(describe(dir.appendingPathComponent(name), folder + "/" + name)) }
        }
        parts.append(describe(root.appendingPathComponent("customConfig"), "customConfig"))
        parts.append(describe(root.appendingPathComponent("tableid"), "tableid"))
        return parts.joined(separator: "|")
    }

    /// TourBox Console's Auto Switch (customConfig switchByProcess): true, false, or nil when its settings cannot be read.
    static func autoSwitch() -> Bool? { parseAutoSwitch(consoleFile("customConfig")) }
    static func parseAutoSwitch(_ xml: String?) -> Bool? {
        guard let xml = xml, let r = xml.range(of: #"<string>switchByProcess</string>\s*<string>(true|false)</string>"#, options: .regularExpression) else { return nil }
        return xml[r].contains("<string>true</string>")
    }
    /// Whether the preset Console has selected (its tableid file names presets/<number>) is a Fadester preset; nil when unknown.
    static func activeIsFadester(shipped: Set<String>) -> Bool? {
        guard !shipped.isEmpty, let id = consoleFile("tableid")?.trimmingCharacters(in: .whitespacesAndNewlines), !id.isEmpty, id.allSatisfy(\.isNumber),
              let xml = consoleFile("presets/\(id)"), xml.contains("</Preset>") else { return nil }
        return isFadester(shipped: shipped, preset: shortcuts(xml))
    }
    static func isFadester(shipped: Set<String>, preset: Set<String>) -> Bool {
        let shared = preset.intersection(shipped).count
        return shared >= minShared && Double(shared) >= minShare * Double(preset.count)
    }
    private static func consoleFile(_ name: String) -> String? {
        let url = FileManager.default.homeDirectoryForCurrentUser.appendingPathComponent("Library/Application Support/TourBox Console/\(name)")
        return try? String(contentsOf: url, encoding: .utf8)
    }

    static func check(_ check: (Bool, String) throws -> Void) throws {
        func desc(_ pairs: [String]) -> String {
            pairs.map { p -> String in let part = p.split(separator: ":"); return "<ShortDesc><m>\(part[0])</m><s>\(part[1])</s><d>x</d></ShortDesc>" }.joined()
        }
        let shipped = shortcuts("<Preset>" + desc((1...20).map { "14:\($0)" }) + "</Preset>")
        let old = shortcuts(desc((1...15).map { "14:\($0)" }))
        let factory = shortcuts(desc((1...3).map { "14:\($0)" } + (100..<160).map { "2:\($0)" }))
        try check(shipped.count == 20 && shipped.contains("14:7"), "Preset shortcuts parse")
        try check(judge(shipped: shipped, stored: [factory]) == .none && judge(shipped: shipped, stored: [factory, shipped]) == .current &&
                  judge(shipped: shipped, stored: [old]) == .old && judge(shipped: shipped, stored: [shipped, old]) == .old &&
                  judge(shipped: [], stored: [old]) == .unknown && judge(shipped: shipped, stored: []) == .unknown, "Preset age decision")
        try check(judge(shipped: shipped, stored: [shipped], shippedLayout: "AAA", layouts: ["AAA"]) == .current &&
                  judge(shipped: shipped, stored: [shipped], shippedLayout: "AAA", layouts: ["BBB"]) == .old &&
                  judge(shipped: shipped, stored: [shipped], shippedLayout: "AAA", layouts: [nil]) == .current &&
                  layout("<TableTransfer><configBytes>QUJD\n  REVG</configBytes>") == "QUJDREVG" && layout("<Preset/>") == nil, "Preset layout")
        try check(parseAutoSwitch("<map><entry><string>switchByProcess</string>\n    <string>false</string></entry></map>") == false &&
                  parseAutoSwitch("<entry><string>switchByProcess</string><string>true</string></entry>") == true && parseAutoSwitch("<map/>") == nil &&
                  isFadester(shipped: shipped, preset: shipped) && !isFadester(shipped: shipped, preset: factory), "Console settings")
        let v170 = Set((1...65).map { "7:\($0)" })
        let v180 = v170.union(["6:16777233", "6:16777234"])
        try check(isFadester(shipped: v180, preset: v170) && judge(shipped: v180, stored: [v170]) == .old && judge(shipped: v180, stored: [v180]) == .current, "1.7.0 preset flagged old by 1.8.0")
    }
}
