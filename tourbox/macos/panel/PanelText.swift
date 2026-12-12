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
    static let tbarSentenceKeys = ["tbLeftPartWay", "tbSliderUnreachable", "tbCancelCutShort", "tbRailNotParked", "tbJournalUnwritable", "tbJournalLeft", "tbJournalOff", "tbJournalClosed", "tbFinishedReconnect", "tbBackReconnect", "tbCouldNotFinish", "tbCouldNotBack", "tbStuckCancel", "tbCheckCancel", "tbNoRelease", "tbInProgress", "tbLatched", "tbChanged", "tbStillPartWay", "tbSettling", "tbChangedPP", "tbNotConfirmedProgram", "tbWentBack", "tbDoublePress", "tbSamePreview", "tbStudioOff", "tbNoCursor", "tbOverride", "tbNoFade", "tbChangedBeforeMove", "tbTransitionChangedBeforeMove", "tbDifferentPreview", "tbNotStarted", "tbReleaseUnchecked", "tbCancelUnchecked", "tbLostFinished", "tbLostReturned", "tbChangedRecovery", "tbSceneChangedRelease", "tbReleaseExpected", "tbObsReported", "tbPreviewOnProgramBut", "tbProgramChangedAfter", "tbTransitionChangedTo", "tbTransitionNotConfirmed", "tbNoCut", "tbOverrideCut", "tbChangedBeforeTransition", "tbTransitionChangedBeforeCut", "tbCutSentBut", "tbNoCutSent", "tbStayedOn", "tbStillPartWayPutBack", "tbStillOn", "tbNotReturned", "tbElevated", "tbNotObs", "tbHelperMissing", "tbHelperNotOpened", "tbHelperLost", "tbHelperOdd", "tbNotParkedNative", "tbNotConfirmedSlider", "tbListenerUnknown", "tbListenerUnread", "tbListenerMatch", "tbFinishFirst", "tbStrayTick", "tbHostNotParked", "tbHostReadable", "tbHostLookAgain", "tbHostNoReset", "tbHostStray", "tbHostMixOnly", "tbHelperStartFailed", "tbMacAppMissing", "tbMacAppNotStarted", "tbMacLost", "tbMacReply", "tbMacExpired", "tbMacExpiredStart", "tbMacNotParked", "tbMacNotConfirmed", "tbMacListenerOwner", "tbMacListenerInspect", "tbMacListenerUnknown", "tbHostInactive", "tbHostNoReadback", "tbPadPushing", "tbPadEasy", "tbHostMixOnlyOn", "tbHostArmedReadyOn", "tbHostArmedReadyOff", "tbHostArmedWaitOn", "tbHostArmedWaitOff", "tbHostStdin", "tbHostShortcuts", "tbTcpTable", "tbLsofMeta", "tbLsofRecord", "tbLsofPid", "tbLsofFd", "tbLsofEndpoint", "tbNativeNoWindow", "tbNativeNoTbar", "tbMacAx", "tbObsExited", "tbObsExitedIdentity", "tbPadRemap", "tbPadLeftAt", "tbPadTriggerWaits", "tbPadHold", "tbNativeMoved", "tbMacMoved", "tbPadFiresOnRelease", "tbPadLetGoTooSoon", "tbPadTooBrief", "tbNoFocusChange", "tbObs33", "tbTbarOff", "tbTbarNoHelper", "tbViaMf", "tbViaHelper", "tbCheckObs", "tbProgramOwn", "tbCancelTooLate"]
    static let tbarReadoutKeys = ["tbStatusThrow", "tbStatusOn", "tbStatusOff", "tbResult"]
    static let tbarPrefixKeys = ["tbPadPrefix", "tbCancelFailPrefix", "tbAfterReconnectPrefix", "tbPrefix", "tbHostPrefix", "tbSliderPrefix"]
    /// Prefixes said in this language only when the line after them has a known T-bar sentence (as on Windows).
    static let tbarOuterKeys = ["tbErrorPrefix", "tbNotReloadedPrefix"]
    static let tbarWholeKeys = ["tbPadSecondPull", "tbPadTook", "tbPadBack"]
    static func tbar(_ line: String) -> String {
        guard index != 0, !line.isEmpty else { return line }
        for key in tbarOuterKeys where line.hasPrefix(english(key) + " ") {
            let inner = String(line.dropFirst(english(key).count + 1)), said = tbar(inner)
            return said == inner ? line : L(key) + " " + said
        }
        var head = "", rest = line
        // The host's own tags ("REFUSED fader.cancel: ", "RESULT take: ", "DROPPED: ") are kept as they are, before the rest.
        if let tag = rest.range(of: #"^(?:(?:RESULT|REFUSED) [A-Za-z0-9.]+|DROPPED): "#, options: .regularExpression) {
            head = String(rest[tag]); rest = String(rest[tag.upperBound...])
        }
        // Prefixes may nest ("After reconnecting: T-bar: ..."): each is taken off and said in this language, outermost first.
        let prefixes = tbarPrefixKeys.sorted(by: { english($0).count > english($1).count })
        var found = true
        while found {
            found = false
            for key in prefixes where rest.hasPrefix(english(key) + " ") {
                head += L(key) + " "; rest = String(rest.dropFirst(english(key).count + 1)); found = true; break
            }
        }
        for key in tbarWholeKeys where rest == english(key) { return head + L(key) }
        // The readouts are whole lines, tried in this order (as on Windows).
        for key in tbarReadoutKeys {
            guard let pattern = try? NSRegularExpression(pattern: "^" + tbarPattern(english(key)) + "$"),
                  let m = pattern.firstMatch(in: rest, range: NSRange(rest.startIndex..., in: rest)) else { continue }
            return head + PanelText.text(key, values(m, in: rest))
        }
        for key in tbarSentenceKeys.sorted(by: { english($0).count > english($1).count }) {
            let en = english(key)
            if !en.contains("{") { if rest.contains(en) { rest = rest.replacingOccurrences(of: en, with: L(key)) }; continue }
            rest = replace(rest, key: key, en: en)
        }
        return head + rest
    }

    private static func english(_ key: String) -> String { table[key]?.first ?? "" }

    /// Each value of a match, by its number ({0}, {1}…), as on Windows (PanelText.cs TbarValues).
    private static func values(_ m: NSTextCheckingResult, in text: String) -> [Any] {
        var out: [Any] = []
        var i = 0
        while let r = Range(m.range(withName: "p\(i)"), in: text) { out.append(String(text[r])); i += 1 }
        return out
    }

    /// Every match of a sentence with values, as on Windows (PanelText.cs TbarReplace).
    private static func replace(_ line: String, key: String, en: String) -> String {
        var rest = line
        guard let last = en.range(of: "{", options: .backwards), let close = en[last.lowerBound...].firstIndex(of: "}") else { return rest }
        let tail = String(en[en.index(after: close)...])
        let endsWithValue = tail == "."
        guard let pattern = try? NSRegularExpression(pattern: tbarPattern(endsWithValue ? String(en[..<last.lowerBound]) : en)) else { return rest }
        var from = 0
        while from <= (rest as NSString).length {
            let ns = rest as NSString
            guard let m = pattern.firstMatch(in: rest, range: NSRange(location: from, length: ns.length - from)) else { break }
            var end = m.range.location + m.range.length
            var vals = values(m, in: rest)
            if endsWithValue {
                let stop = sentenceEnd(ns, from: end)
                if stop < 0 { from = m.range.location + 1; continue }
                vals.append(ns.substring(with: NSRange(location: end, length: stop - end)))
                end = stop + 1
            }
            let said = PanelText.text(key, vals)
            rest = ns.substring(to: m.range.location) + said + ns.substring(from: end)
            from = m.range.location + (said as NSString).length
        }
        return rest
    }

    /// The full stop that ends a value's sentence, as on Windows (PanelText.cs TbarSentenceEnd).
    private static func sentenceEnd(_ text: NSString, from: Int) -> Int {
        var stops: [Int] = []
        let dot = UInt16(UInt8(ascii: ".")), space = CharacterSet.whitespaces
        for i in from..<text.length where i > from && text.character(at: i) == dot {
            if i + 1 == text.length || (UnicodeScalar(text.character(at: i + 1)).map { space.contains($0) } ?? false) { stops.append(i) }
        }
        guard !stops.isEmpty else { return -1 }
        for stop in stops {
            let next = text.substring(from: stop + 1).trimmingCharacters(in: .whitespaces)
            if next.isEmpty || knownStart(next) { return stop }
        }
        return stops[0]
    }

    private static func knownStart(_ text: String) -> Bool {
        for key in tbarSentenceKeys + tbarPrefixKeys + tbarWholeKeys {
            for words in [english(key), L(key)] {
                let start = words.components(separatedBy: "{").first ?? words
                let trimmed = start.trimmingCharacters(in: .whitespaces)
                if trimmed.count >= 4 && text.hasPrefix(trimmed) { return true }
            }
        }
        return false
    }

    /// A sentence with values ({0}, {1}…) as a pattern, as on Windows (PanelText.cs TbarPattern).
    static func tbarPattern(_ en: String) -> String {
        let marks = try! NSRegularExpression(pattern: "\\{(\\d)\\}")
        var parts: [String] = [], numbers: [String] = [], from = en.startIndex
        for mark in marks.matches(in: en, range: NSRange(en.startIndex..., in: en)) {
            guard let r = Range(mark.range, in: en), let n = Range(mark.range(at: 1), in: en) else { continue }
            parts.append(String(en[from..<r.lowerBound])); numbers.append(String(en[n])); from = r.upperBound
        }
        parts.append(String(en[from...]))
        // A sentence that starts with a value, or with a mark before it ("`{0}`"), starts the line (as on Windows).
        let lead = !numbers.isEmpty && parts[0].rangeOfCharacter(from: .alphanumerics) == nil
        var out = lead ? "^" : ""
        var seen = Set<String>()
        for (i, part) in parts.enumerated() {
            out += NSRegularExpression.escapedPattern(for: part)
            if i == parts.count - 1 { break }
            let n = numbers[i], next = parts[i + 1]
            if !seen.insert(n).inserted { out += "\\k<p\(n)>"; continue }
            let body = i == 0 && lead ? "[^:]+?" : next.isEmpty ? ".+" : "(?:.+?)"
            let after = next.isEmpty ? "$" : next.hasPrefix(".") ? "(?=\\.(?:\\s|$))" : ""
            out += "(?<p\(n)>\(body))\(after)"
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
            // A value with a full stop inside it, a value said twice, the helpers' own refusals, and the version refusal.
            let cases: [(String, String)] = [
                ("The selected OBS transition changed to Mr. Cam.", L("tbTransitionChangedTo", "Mr. Cam")),
                ("ERROR: `LTRelease` fires when the trigger is let go, so it cannot be `take`. Put `take` on a press.", L("tbErrorPrefix") + " " + L("tbPadFiresOnRelease", "LTRelease", "take")),
                ("Settings not reloaded: `Shift+LTRelease` fires when the trigger is let go, so it cannot be `take.cut`. Put `take.cut` on a press.", L("tbNotReloadedPrefix") + " " + L("tbPadFiresOnRelease", "Shift+LTRelease", "take.cut")),
                ("Some prefix: `LTRelease` fires when the trigger is let go, so it cannot be `take`. Put `take` on a press.", "Some prefix: `LTRelease` fires when the trigger is let go, so it cannot be `take`. Put `take` on a press."),
                ("ERROR: OBS did not answer.", "ERROR: OBS did not answer."),
                ("T-bar moved; actual 512", L("tbNativeMoved", "512")),
                ("guard: external movement: actual 512, expected 400", L("tbMacMoved", "512", "400")),
                ("UI Automation would change focus", L("tbNoFocusChange")),
                ("T-bar: " + (table["tbObs33"]?.first ?? ""), L("tbPrefix") + " " + L("tbObs33")),
            ]
            for (line, want) in cases {
                try check(tbar(line) == (code == "en" ? line : want), "T-bar line: \(code): \(line) -> \(tbar(line))")
            }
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
