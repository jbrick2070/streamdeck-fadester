// SPDX-License-Identifier: GPL-2.0-or-later
import Foundation

#if !FADESTER_STORE

enum UpdateError: Error {
    case noStatus
    case status(Int)
    case tooLarge
    case noCompanionAsset
}

struct UpdateState: Codable {
    var enabled: Bool = true
    var lastCheck: Int64 = 0
    var latestSeen: String = ""

    enum CodingKeys: String, CodingKey {
        case enabled
        case lastCheck = "last_check"
        case latestSeen = "latest_seen"
    }

    init(enabled: Bool = true, lastCheck: Int64 = 0, latestSeen: String = "") {
        self.enabled = enabled
        self.lastCheck = lastCheck
        self.latestSeen = latestSeen
    }

    init(from decoder: Decoder) throws {
        let container = try decoder.container(keyedBy: CodingKeys.self)
        self.enabled = (try? container.decode(Bool.self, forKey: .enabled)) ?? true
        self.lastCheck = (try? container.decode(Int64.self, forKey: .lastCheck)) ?? 0
        self.latestSeen = (try? container.decode(String.self, forKey: .latestSeen)) ?? ""
    }

    static let file = LocalFiles.support.appendingPathComponent("update-check.json")

    static func load(from url: URL = file) -> UpdateState {
        do {
            let data = try Data(contentsOf: url)
            return try JSONDecoder().decode(UpdateState.self, from: data)
        } catch {
            return UpdateState()
        }
    }

    func save(to url: URL = file) {
        do {
            try FileManager.default.createDirectory(at: url.deletingLastPathComponent(), withIntermediateDirectories: true)
            let data = try JSONEncoder().encode(self)
            try data.write(to: url, options: .atomic)
        } catch {
            NSLog("update state: \(error)")
        }
    }
}

enum UpdateCheck {
    static let apiUrl = "https://api.github.com/repos/jbrick2070/streamdeck-fadester/releases/latest"
    static let pageUrl = "https://github.com/jbrick2070/streamdeck-fadester/releases/latest"
    static let intervalSeconds: Int64 = 86400
    static let retryAfterSeconds: Int64 = 3600
    static let replyLimit = 262144

    static func stampAfter(now: Int64, error: Error) -> Int64 {
        if case UpdateError.noStatus = error {
            return now - intervalSeconds + retryAfterSeconds
        }
        return now
    }

    static func parseVersion(_ text: String) -> [Int]? {
        let pattern = "^v?(0|[1-9][0-9]*)\\.(0|[1-9][0-9]*)\\.(0|[1-9][0-9]*)\\z"
        guard let regex = try? NSRegularExpression(pattern: pattern) else { return nil }
        let ns = text as NSString
        let range = NSRange(location: 0, length: ns.length)
        guard let match = regex.firstMatch(in: text, range: range), match.numberOfRanges == 4 else { return nil }
        var parts: [Int] = []
        for idx in 1...3 {
            let token = ns.substring(with: match.range(at: idx))
            guard let value = Int(token), value >= 0, value <= 65535 else { return nil }
            parts.append(value)
        }
        return parts
    }

    static func isNewer(_ latest: String, than own: String) -> Bool {
        guard let a = parseVersion(latest), let b = parseVersion(own) else { return false }
        if a[0] != b[0] { return a[0] > b[0] }
        if a[1] != b[1] { return a[1] > b[1] }
        return a[2] > b[2]
    }

    static func due(now: Int64, lastCheck: Int64) -> Bool {
        lastCheck < 0 || now < lastCheck || now - lastCheck >= intervalSeconds
    }

    static func releasedCompanion(in data: Data) -> String? {
        guard let obj = try? JSONSerialization.jsonObject(with: data) as? [String: Any],
              let assets = obj["assets"] as? [[String: Any]],
              let regex = try? NSRegularExpression(pattern: "^FadesterCompanion_([0-9]+\\.[0-9]+\\.[0-9]+)\\.0_x64\\.msix\\z")
        else { return nil }
        for asset in assets {
            guard let name = asset["name"] as? String else { continue }
            let ns = name as NSString
            let range = NSRange(location: 0, length: ns.length)
            guard let match = regex.firstMatch(in: name, range: range), match.numberOfRanges >= 2 else { continue }
            let ver = ns.substring(with: match.range(at: 1))
            if parseVersion(ver) != nil { return ver }
        }
        return nil
    }

    static func selfTest() throws {
        guard isNewer("1.10.0", than: "1.9.0"), !isNewer("1.9.0", than: "1.10.0") else {
            throw PanelFailure.message("Self-test: update check, 1.10.0 vs 1.9.0")
        }
        guard !isNewer("1.9.0", than: "v1.9.0"), !isNewer("v1.9.0", than: "1.9.0") else {
            throw PanelFailure.message("Self-test: update check, v prefix equality")
        }
        guard isNewer("2.0.0", than: "1.99.99"), !isNewer("1.99.99", than: "2.0.0") else {
            throw PanelFailure.message("Self-test: update check, 2.0.0 vs 1.99.99")
        }
        for bad in ["1.9", "1.9.0.1", "1.9.0\n", "1.9.0-rc1", "v", "", "01.2.3", "1.65536.0"] {
            if parseVersion(bad) != nil {
                throw PanelFailure.message("Self-test: update check, bad version \(bad)")
            }
        }
        guard !due(now: 100000, lastCheck: 13601), due(now: 100000, lastCheck: 13600), due(now: 100000, lastCheck: 200000),
              due(now: 100000, lastCheck: .min) else {
            throw PanelFailure.message("Self-test: update check, due")
        }

        let sample = Data(#"{"tag_name":"v1.8.5","assets":[{"name":"FadesterCompanion_9.0.0.0_x64.msix.sha256"},{"name":"FadesterCompanion_1.8.4.0_x64.msix"}]}"#.utf8)
        guard releasedCompanion(in: sample) == "1.8.4" else {
            throw PanelFailure.message("Self-test: update check, asset version")
        }
        for badJson in [
            #"{"tag_name":"v1.8.5","assets":[]}"#,
            #"{"assets":"x"}"#,
            #"{"assets":[{"name":"FadesterCompanion_1.8.4.1_x64.msix"}]}"#,
            #"{"assets":[{"name":"FadesterCompanion_01.8.4.0_x64.msix"}]}"#,
            "{broken"
        ] {
            if releasedCompanion(in: Data(badJson.utf8)) != nil {
                throw PanelFailure.message("Self-test: update check, invalid asset reply")
            }
        }

        let retryStamp = stampAfter(now: 100000, error: UpdateError.noStatus)
        guard retryStamp == 17200, !due(now: 103599, lastCheck: 17200), due(now: 103600, lastCheck: 17200) else {
            throw PanelFailure.message("Self-test: update check, retry stamp")
        }
        guard stampAfter(now: 100000, error: UpdateError.status(403)) == 100000,
              stampAfter(now: 100000, error: UpdateError.tooLarge) == 100000 else {
            throw PanelFailure.message("Self-test: update check, status stamp")
        }

        let tempDir = FileManager.default.temporaryDirectory.appendingPathComponent("fadester-uc-\(UUID().uuidString)", isDirectory: true)
        let stateFile = tempDir.appendingPathComponent("update-check.json")
        defer { try? FileManager.default.removeItem(at: tempDir) }

        let missing = UpdateState.load(from: stateFile)
        guard missing.enabled, missing.lastCheck == 0, missing.latestSeen.isEmpty else {
            throw PanelFailure.message("Self-test: update check, missing defaults")
        }

        let saved1 = UpdateState(enabled: false, lastCheck: 123456, latestSeen: "1.9.0")
        saved1.save(to: stateFile)
        let loaded1 = UpdateState.load(from: stateFile)
        guard !loaded1.enabled, loaded1.lastCheck == 123456, loaded1.latestSeen == "1.9.0" else {
            throw PanelFailure.message("Self-test: update check, roundtrip 1")
        }

        let saved2 = UpdateState(enabled: true, lastCheck: 654321, latestSeen: "2.0.0")
        saved2.save(to: stateFile)
        let loaded2 = UpdateState.load(from: stateFile)
        guard loaded2.enabled, loaded2.lastCheck == 654321, loaded2.latestSeen == "2.0.0" else {
            throw PanelFailure.message("Self-test: update check, roundtrip 2")
        }

        try Data(#"{"enabled":"yes","last_check":"x","latest_seen":5}"#.utf8).write(to: stateFile, options: .atomic)
        let badTypes = UpdateState.load(from: stateFile)
        guard badTypes.enabled, badTypes.lastCheck == 0, badTypes.latestSeen.isEmpty else {
            throw PanelFailure.message("Self-test: update check, bad field types")
        }

        try Data("not json".utf8).write(to: stateFile, options: .atomic)
        let badJson = UpdateState.load(from: stateFile)
        guard badJson.enabled, badJson.lastCheck == 0, badJson.latestSeen.isEmpty else {
            throw PanelFailure.message("Self-test: update check, not json")
        }
    }
}

final class UpdateFetcher: NSObject, URLSessionTaskDelegate {
    private var session: URLSession!

    override init() {
        super.init()
        let config = URLSessionConfiguration.ephemeral
        config.httpShouldSetCookies = false
        config.httpCookieAcceptPolicy = .never
        config.urlCache = nil
        config.timeoutIntervalForRequest = 10
        config.timeoutIntervalForResource = 15
        self.session = URLSession(configuration: config, delegate: self, delegateQueue: nil)
    }

    func urlSession(
        _ session: URLSession,
        task: URLSessionTask,
        willPerformHTTPRedirection response: HTTPURLResponse,
        newRequest request: URLRequest,
        completionHandler: @escaping (URLRequest?) -> Void
    ) {
        completionHandler(nil)
    }

    func fetch(ownVersion: String) async throws -> String {
        var request = URLRequest(url: URL(string: UpdateCheck.apiUrl)!)
        request.httpMethod = "GET"
        let versionPart = ownVersion.isEmpty ? "0.0.0" : ownVersion
        request.setValue("fadester-companion/\(versionPart)", forHTTPHeaderField: "User-Agent")
        request.setValue("application/vnd.github+json", forHTTPHeaderField: "Accept")
        let bytes: URLSession.AsyncBytes
        let response: URLResponse
        do {
            (bytes, response) = try await session.bytes(for: request)
        } catch {
            throw UpdateError.noStatus
        }
        defer { bytes.task.cancel() }
        guard let http = response as? HTTPURLResponse else {
            throw UpdateError.noStatus
        }
        guard http.statusCode == 200 else {
            throw UpdateError.status(http.statusCode)
        }
        guard response.expectedContentLength <= Int64(UpdateCheck.replyLimit) else {
            throw UpdateError.tooLarge
        }
        var data = Data()
        for try await byte in bytes {
            guard data.count < UpdateCheck.replyLimit else { throw UpdateError.tooLarge }
            data.append(byte)
        }
        guard let version = UpdateCheck.releasedCompanion(in: data) else {
            throw UpdateError.noCompanionAsset
        }
        return version
    }

    func finishCheck() {
        session.finishTasksAndInvalidate()
    }
}

#endif
