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
    static let tbarSentenceKeys = ["tbLeftPartWay", "tbSliderUnreachable", "tbCancelCutShort", "tbRailNotParked", "tbJournalUnwritable", "tbJournalLeft", "tbJournalOff", "tbJournalClosed", "tbFinishedReconnect", "tbBackReconnect", "tbCouldNotFinish", "tbCouldNotBack", "tbStuckCancel", "tbCheckCancel", "tbNoRelease", "tbInProgress", "tbLatched", "tbChanged", "tbStillPartWay", "tbSettling", "tbChangedPP", "tbNotConfirmedProgram", "tbWentBack", "tbDoublePress", "tbSamePreview", "tbStudioOff", "tbNoCursor", "tbOverride", "tbNoFade", "tbChangedBeforeMove", "tbTransitionChangedBeforeMove", "tbObs33", "tbDifferentPreview", "tbNotStarted", "tbReleaseUnchecked", "tbCancelUnchecked", "tbLostFinished", "tbLostReturned", "tbChangedRecovery", "tbSceneChangedRelease", "tbReleaseExpected", "tbObsReported", "tbPreviewOnProgramBut", "tbProgramChangedAfter", "tbTransitionChangedTo", "tbTransitionNotConfirmed", "tbNoCut", "tbOverrideCut", "tbChangedBeforeTransition", "tbTransitionChangedBeforeCut", "tbCutSentBut", "tbNoCutSent", "tbStayedOn", "tbStillPartWayPutBack", "tbStillOn", "tbNotReturned", "tbElevated", "tbNotObs", "tbHelperMissing", "tbHelperNotOpened", "tbHelperLost", "tbHelperOdd", "tbNotParkedNative", "tbNotConfirmedSlider", "tbListenerUnknown", "tbListenerUnread", "tbListenerMatch", "tbFinishFirst", "tbStrayTick", "tbHostNotParked", "tbHostReadable", "tbHostLookAgain", "tbHostNoReset", "tbHostStray", "tbHostMixOnly", "tbHelperStartFailed", "tbMacAppMissing", "tbMacAppNotStarted", "tbMacLost", "tbMacReply", "tbMacExpired", "tbMacExpiredStart", "tbMacNotParked", "tbMacNotConfirmed", "tbMacListenerOwner", "tbMacListenerInspect", "tbMacListenerUnknown", "tbHostInactive", "tbHostNoReadback", "tbPadPushing", "tbPadEasy", "tbHostMixOnlyOn", "tbStatusThrow", "tbStatusOn", "tbStatusOff", "tbResult", "tbHostArmedReadyOn", "tbHostArmedReadyOff", "tbHostArmedWaitOn", "tbHostArmedWaitOff", "tbHostStdin", "tbHostShortcuts", "tbTcpTable", "tbLsofMeta", "tbLsofRecord", "tbLsofPid", "tbLsofFd", "tbLsofEndpoint", "tbNativeNoWindow", "tbNativeNoTbar", "tbMacAx", "tbObsExited", "tbObsExitedIdentity", "tbPadRemap", "tbPadLeftAt", "tbPadTriggerWaits", "tbPadHold"]
    static let tbarPrefixKeys = ["tbPadPrefix", "tbCancelFailPrefix", "tbAfterReconnectPrefix", "tbPrefix", "tbHostPrefix", "tbSliderPrefix"]
    static let tbarWholeKeys = ["tbPadSecondPull", "tbPadTook", "tbPadBack"]
    static func tbar(_ line: String) -> String {
        guard index != 0, !line.isEmpty else { return line }
        var head = "", rest = line
        // The host's own tags ("REFUSED fader.cancel: ", "RESULT take: ", "DROPPED: ") are kept as they are, before the rest.
        if let tag = rest.range(of: #"^(?:(?:RESULT|REFUSED) [A-Za-z0-9.]+|DROPPED): "#, options: .regularExpression) {
            head = String(rest[tag]); rest = String(rest[tag.upperBound...])
        }
        // Prefixes may nest ("After reconnecting: T-bar: ..."): each is taken off and said in this language, outermost first.
        let prefixes = tbarPrefixKeys.sorted(by: { (table[$0]?.first?.count ?? 0) > (table[$1]?.first?.count ?? 0) })
        var found = true
        while found {
            found = false
            for key in prefixes {
                guard let en = table[key]?.first, rest.hasPrefix(en + " ") else { continue }
                head += L(key) + " "; rest = String(rest.dropFirst(en.count + 1)); found = true; break
            }
        }
        for key in tbarWholeKeys where rest == table[key]?.first { return head + L(key) }
        for key in tbarSentenceKeys.sorted(by: { (table[$0]?.first?.count ?? 0) > (table[$1]?.first?.count ?? 0) }) {
            guard let en = table[key]?.first else { continue }
            if !en.contains("{") { if rest.contains(en) { rest = rest.replacingOccurrences(of: en, with: L(key)) }; continue }
            // A sentence with values: matched around them; each value stays as the host said it.
            guard let pattern = try? NSRegularExpression(pattern: tbarPattern(en)) else { continue }
            var out = "", last = rest.startIndex
            for match in pattern.matches(in: rest, range: NSRange(rest.startIndex..., in: rest)) {
                guard let whole = Range(match.range, in: rest) else { continue }
                let values: [Any] = (1..<match.numberOfRanges).compactMap { Range(match.range(at: $0), in: rest).map { String(rest[$0]) } }
                out += String(rest[last..<whole.lowerBound]) + PanelText.text(key, values)
                last = whole.upperBound
            }
            rest = out + String(rest[last...])
        }
        return head + rest
    }

    /// A sentence with values ({0}, {1}…) as a pattern, as on Windows (PanelText.cs TbarPattern): a value before a full stop
    /// runs to the stop that ends the sentence, a value at the end to the end of the line, a value the sentence starts with
    /// starts the line and holds no colon.
    static func tbarPattern(_ en: String) -> String {
        let marks = try! NSRegularExpression(pattern: "\\{\\d\\}")
        var parts: [String] = [], from = en.startIndex
        for mark in marks.matches(in: en, range: NSRange(en.startIndex..., in: en)) {
            guard let r = Range(mark.range, in: en) else { continue }
            parts.append(String(en[from..<r.lowerBound])); from = r.upperBound
        }
        parts.append(String(en[from...]))
        var out = parts[0].isEmpty ? "^" : ""
        for (i, part) in parts.enumerated() {
            out += NSRegularExpression.escapedPattern(for: part)
            if i == parts.count - 1 { break }
            let next = parts[i + 1]
            if i == 0 && parts[0].isEmpty { out += "([^:]+?)" }
            else if next.isEmpty { out += "(.+)$" }
            else if next.hasPrefix(".") { out += "(.+?)(?=\\.(?:\\s|$))" }
            else { out += "(.+?)" }
        }
        return out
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
            let valued = "OBS is still on Stinger 2. Choose Fade in OBS, or press Cancel to try again."
            try check(code == "en" ? tbar(valued) == valued : tbar(valued) == L("tbStillOn", "Stinger 2", "Fade"), "T-bar line with values: \(code)")
            let nested = "After reconnecting: T-bar: " + (table["tbFinishedReconnect"]?.first ?? "")
            try check(code == "en" ? tbar(nested) == nested : tbar(nested) == L("tbAfterReconnectPrefix") + " " + L("tbPrefix") + " " + L("tbFinishedReconnect"), "nested T-bar prefixes: \(code)")
            // Values with decimal points, commas, spaces; a sentence-initial value never takes in words before it.
            for cursor in ["0.4", "0,4"] {
                let line = "OBS reported Program Main Stage, Preview Guest Cam, cursor \(cursor)."
                try check(code == "en" ? tbar(line) == line : tbar(line) == L("tbObsReported", "Main Stage", "Guest Cam", cursor), "values with \(cursor): \(code)")
            }
            let spaced = "The selected OBS transition changed to Fade Slow 2."
            try check(code == "en" ? tbar(spaced) == spaced : tbar(spaced) == L("tbTransitionChangedTo", "Fade Slow 2"), "a value with spaces: \(code)")
            let unknown = "Some prefix: Cut ignored: a double press, within 0.45 s of the last fade or cut."
            try check(tbar(unknown) == unknown, "a sentence-initial value does not take in an unknown prefix: \(code)")
            let refused = "REFUSED take.cut: Cut ignored: a double press, within 0.45 s of the last fade or cut."
            try check(code == "en" ? tbar(refused) == refused : tbar(refused) == "REFUSED take.cut: " + L("tbDoublePress", "Cut"), "the host's tag is kept: \(code)")
            let composite = "T-bar: could not go back to Program after the reconnect. OBS did not return transitionUuid. Check OBS, then press Cancel."
            try check(code == "en" ? tbar(composite) == composite : tbar(composite) == L("tbPrefix") + " " + L("tbCouldNotBack") + " " + L("tbNotReturned", "transitionUuid") + " " + L("tbCheckCancel"), "a composite line: \(code)")
            let wrapped = "OBS's T-bar helper could not start (Invalid local listener PID.). Nothing was moved; turn the Dial again."
            try check(code == "en" ? tbar(wrapped) == wrapped : tbar(wrapped) == L("tbHelperStartFailed", L("tbLsofPid")), "a sentence inside another: \(code)")
            let mac = "T-BAR: " + (table["tbHostNotParked"]?.first ?? "")
            try check(code == "en" ? tbar(mac) == mac : tbar(mac) == L("tbHostPrefix") + " " + L("tbHostNotParked"), "Mac host T-bar line: \(code)")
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
