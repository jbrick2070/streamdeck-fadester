// SPDX-License-Identifier: GPL-2.0-or-later
import Foundation

/// The Mac panel's language: the same 13 languages and words as the Windows panel (tourbox/panel/PanelText.cs),
/// from the catalog that make-strings.cjs generates into PanelStrings.swift.
enum PanelText {
    private static let table: [String: [String]] = {
        guard let data = PanelStrings.json.data(using: .utf8),
              let rows = try? JSONSerialization.jsonObject(with: data) as? [String: [String]] else { return [:] }
        return rows
    }()
    private static var index = 0
    static var locale: String { PanelStrings.locales[index] }

    static func use(_ requested: String) {
        index = PanelStrings.locales.firstIndex(of: normalize(requested)) ?? 0
    }

    /// The same rules as the Windows panel: Traditional Chinese for Taiwan, Hong Kong and Macao, Simplified for the rest, else the language.
    static func normalize(_ requested: String) -> String {
        let code = requested.trimmingCharacters(in: .whitespaces).replacingOccurrences(of: "_", with: "-").lowercased()
        if ["zh-tw", "zh-hk", "zh-mo", "zh-cht", "zh-hant"].contains(code) || code.hasPrefix("zh-hant-") { return "zh-TW" }
        if ["zh", "zh-cn", "zh-sg", "zh-chs", "zh-hans"].contains(code) || code.hasPrefix("zh-hans-") { return "zh-CN" }
        let primary = String(code.split(separator: "-").first ?? "")
        // Portuguese is Brazilian Portuguese (pt-BR), for Portugal too: nearer than English.
        if primary == "pt" { return "pt-BR" }
        return PanelStrings.locales.contains(primary) ? primary : "en"
    }

    /// Takes --language CODE (or --language=CODE) out of the arguments; without it, the Mac's first preferred language.
    static func choose(from args: [String], preferred: [String] = Locale.preferredLanguages) -> [String] {
        var rest: [String] = [], chosen: String?
        var i = 0
        while i < args.count {
            if args[i] == "--language" && i + 1 < args.count { chosen = args[i + 1]; i += 2; continue }
            if args[i].hasPrefix("--language=") { chosen = String(args[i].dropFirst("--language=".count)); i += 1; continue }
            rest.append(args[i]); i += 1
        }
        use(chosen ?? preferred.first ?? "en")
        return rest
    }

    static func text(_ key: String, _ values: [Any]) -> String {
        guard let row = table[key], !row.isEmpty else { return key }
        // "&&" is how the Windows panel writes "&" on a button.
        var result = (index < row.count ? row[index] : row[0]).replacingOccurrences(of: "&&", with: "&")
        for (i, value) in values.enumerated() { result = result.replacingOccurrences(of: "{\(i)}", with: String(describing: value)) }
        return result
    }

    static func has(_ key: String) -> Bool { table[key] != nil }

    /// The host's T-bar lines (StudioFader, the same words as on Windows: PanelText.cs Tbar), by their exact English words:
    /// each known sentence, and the prefix before it, in the panel's language; anything else stays as the host said it.
    static let tbarSentenceKeys = ["tbLeftPartWay", "tbSliderUnreachable", "tbCancelCutShort", "tbRailNotParked", "tbJournalUnwritable", "tbJournalLeft", "tbJournalOff", "tbJournalClosed", "tbFinishedReconnect", "tbBackReconnect", "tbCouldNotFinish", "tbCouldNotBack", "tbStuckCancel", "tbCheckCancel", "tbNoRelease", "tbInProgress", "tbLatched", "tbChanged", "tbStillPartWay"]
    static let tbarPrefixKeys = ["tbPadPrefix", "tbCancelFailPrefix", "tbAfterReconnectPrefix", "tbPrefix"]
    static func tbar(_ line: String) -> String {
        guard index != 0, !line.isEmpty else { return line }
        var head = "", rest = line
        for key in tbarPrefixKeys {
            guard let en = table[key]?.first else { continue }
            if rest.hasPrefix(en + " ") { head = L(key) + " "; rest = String(rest.dropFirst(en.count + 1)); break }
        }
        for key in tbarSentenceKeys.sorted(by: { (table[$0]?.first?.count ?? 0) > (table[$1]?.first?.count ?? 0) }) {
            guard let en = table[key]?.first, rest.contains(en) else { continue }
            rest = rest.replacingOccurrences(of: en, with: L(key))
        }
        return head + rest
    }

    static func selfTest() throws {
        func check(_ okay: Bool, _ label: String) throws { if !okay { throw PanelFailure.message("Self-test: " + label) } }
        let previous = locale
        defer { use(previous) }
        try check(table.count > 100 && PanelStrings.locales.count == 13, "panel catalog loads")
        try check(normalize("zh-Hant-HK") == "zh-TW" && normalize("zh-Hans-CN") == "zh-CN" && normalize("de-DE") == "de" && normalize("pt-BR") == "pt-BR" && normalize("pt_PT") == "pt-BR" && normalize("nl-NL") == "nl" && normalize("tr-TR") == "tr" && normalize("sv-SE") == "en", "panel language selection")
        use("de"); try check(L("setup") == "Einrichtung" && L("obsConnected", 14).contains("14"), "German panel text")
        use("nl"); try check(L("saveStart") == "Starten", "Dutch panel text")
        use("pt-BR"); try check(L("stop") == "Parar", "Brazilian Portuguese panel text")
        use("tr"); try check(L("stop") == "Durdur", "Turkish panel text")
        use("en"); try check(L("saveStart") == "Start" && L("stop") == "Stop" && L("no.such.key") == "no.such.key", "English panel text")
        try check(choose(from: ["--language", "ja", "--self-test"]) == ["--self-test"] && locale == "ja", "--language argument")
        // The host's T-bar lines in every language, English and unknown text as the host said them.
        for code in PanelStrings.locales {
            use(code)
            let line = "REFUSED fader.cancel: " + (table["tbLeftPartWay"]?.first ?? "")
            let prefixed = (table["tbPrefix"]?.first ?? "") + " " + (table["tbStillPartWay"]?.first ?? "")
            try check((tbarSentenceKeys + tbarPrefixKeys).allSatisfy { !(table[$0]?[index] ?? "").isEmpty }, "T-bar lines: \(code)")
            try check(code == "en" ? tbar(line) == line : tbar(line) == "REFUSED fader.cancel: " + L("tbLeftPartWay"), "T-bar sentence: \(code)")
            try check(code == "en" ? tbar(prefixed) == prefixed : tbar(prefixed) == L("tbPrefix") + " " + L("tbStillPartWay"), "T-bar prefix: \(code)")
            try check(tbar("Connected to OBS at 127.0.0.1:4455.") == "Connected to OBS at 127.0.0.1:4455.", "other lines unchanged: \(code)")
        }
    }
}

/// A secondary window's title with the app's version, so a picture of any window says which build it is.
func titledWithVersion(_ title: String) -> String {
    let version = (Bundle.main.object(forInfoDictionaryKey: "CFBundleShortVersionString") as? String)?.trimmingCharacters(in: .whitespaces) ?? ""
    return version.isEmpty ? title : title + "  ·  Fadester Companion " + version
}

/// The panel text for key in the panel's language; {0}, {1}… take values.
func L(_ key: String, _ values: Any...) -> String { PanelText.text(key, values) }
