// SPDX-License-Identifier: GPL-2.0-or-later
import AppKit
import ServiceManagement
import ApplicationServices

private func rgb(_ red: CGFloat, _ green: CGFloat, _ blue: CGFloat) -> NSColor { NSColor(srgbRed: red / 255, green: green / 255, blue: blue / 255, alpha: 1) }
/// One colour for the light appearance and one for the dark one: the window follows the Mac's Appearance setting.
/// The colour is chosen each time it is drawn, so switching the Mac between Light and Dark needs no restart.
func adaptive(light: NSColor, dark: NSColor) -> NSColor {
    NSColor(name: nil) { appearance in appearance.bestMatch(from: [.aqua, .darkAqua]) == .darkAqua ? dark : light }
}
/// The header, the feedback window and the buttons: the same in both appearances (white text on them).
private let navyColor = rgb(26, 34, 51)
private let accentColor = rgb(38, 90, 158)
/// Text that is navy on the light window: headings, the lights' words, the Program/Preview line.
private let inkColor = adaptive(light: rgb(26, 34, 51), dark: rgb(238, 242, 248))
/// Text that is the accent blue on the light window: sub-headings, the meter line, the preset note.
private let accentTextColor = adaptive(light: rgb(38, 90, 158), dark: rgb(128, 180, 250))
private let panelColor = adaptive(light: .white, dark: rgb(24, 27, 34))
/// Words that explain: one step softer than the words people act on, so the titles lead (as Windows' hints).
private let hintColor = adaptive(light: rgb(71, 85, 105), dark: rgb(160, 171, 190))
private let stripColor = adaptive(light: rgb(241, 244, 249), dark: rgb(33, 38, 49))
private let reminderBgColor = adaptive(light: rgb(255, 241, 214), dark: rgb(61, 46, 18))
private let reminderFgColor = adaptive(light: rgb(107, 74, 0), dark: rgb(246, 200, 110))
private let grantedColor = adaptive(light: rgb(40, 140, 72), dark: rgb(76, 208, 116))
/// The Activity page: the system's text background on the light window, one step above the window on the dark one.
private let activityBackColor = adaptive(light: .textBackgroundColor, dark: rgb(28, 32, 41))
/// A pill button that cannot be pressed now: grey with navy words on the light window, a muted slate on the dark one.
let disabledPillFill = adaptive(light: rgb(180, 186, 198), dark: rgb(52, 59, 74))
let disabledPillText = adaptive(light: rgb(26, 34, 51), dark: rgb(160, 171, 190))
/// A 1-point edge round the navy header on the dark window, where navy alone sits too close to the window colour.
private let headerEdgeColor = adaptive(light: .clear, dark: rgb(43, 53, 72))

/// Appearance (footer): Match system, Light or Dark, kept in UserDefaults "fadester.appearance" as system, light or dark.
enum AppearanceChoice: String, CaseIterable {
    case system, light, dark
    static let key = "fadester.appearance"
    static var saved: AppearanceChoice { AppearanceChoice(rawValue: UserDefaults.standard.string(forKey: key) ?? "") ?? .system }
    var title: String {
        switch self {
        case .system: return L("appearanceSystem")
        case .light: return L("appearanceLight")
        case .dark: return L("appearanceDark")
        }
    }
    /// nil follows the Mac (System Settings → Appearance); Light and Dark force the standard Aqua or Dark Aqua look.
    var appearance: NSAppearance? {
        switch self {
        case .system: return nil
        case .light: return NSAppearance(named: .aqua)
        case .dark: return NSAppearance(named: .darkAqua)
        }
    }
    @MainActor func apply() { NSApp.appearance = appearance }
}

private final class FlippedDocument: NSView { override var isFlipped: Bool { true } }

private final class PanelBackground: NSView {
    override var isOpaque: Bool { true }
    override func draw(_ dirtyRect: NSRect) { panelColor.setFill(); dirtyRect.fill() }
}

private final class RoundedCardView: NSView {
    var fill: NSColor
    var radius: CGFloat
    /// An optional 1-point edge (clear draws nothing).
    var border: NSColor?
    init(fill: NSColor, radius: CGFloat = 6, border: NSColor? = nil) {
        self.fill = fill; self.radius = radius; self.border = border
        super.init(frame: .zero)
        translatesAutoresizingMaskIntoConstraints = false
    }
    @available(*, unavailable) required init?(coder: NSCoder) { nil }
    override func draw(_ dirtyRect: NSRect) {
        fill.setFill()
        NSBezierPath(roundedRect: bounds, xRadius: radius, yRadius: radius).fill()
        if let border {
            border.setStroke()
            let edge = NSBezierPath(roundedRect: bounds.insetBy(dx: 0.5, dy: 0.5), xRadius: max(0, radius - 0.5), yRadius: max(0, radius - 0.5))
            edge.lineWidth = 1; edge.stroke()
        }
    }
}

private final class LampDotView: NSView {
    var lamp: Lamp = .grey { didSet { if oldValue != lamp { needsDisplay = true } } }
    override var intrinsicContentSize: NSSize { NSSize(width: 12, height: 12) }
    override func draw(_ dirtyRect: NSRect) {
        let color: NSColor
        switch lamp {
        case .green: color = NSColor(srgbRed: 76 / 255, green: 194 / 255, blue: 110 / 255, alpha: 1)
        case .amber: color = NSColor(srgbRed: 244 / 255, green: 176 / 255, blue: 48 / 255, alpha: 1)
        case .red: color = NSColor(srgbRed: 236 / 255, green: 86 / 255, blue: 74 / 255, alpha: 1)
        case .grey: color = NSColor(srgbRed: 150 / 255, green: 156 / 255, blue: 170 / 255, alpha: 1)
        }
        color.setFill()
        NSBezierPath(ovalIn: bounds.insetBy(dx: 0.5, dy: 0.5)).fill()
    }
}

private final class PillActionButton: NSControl {
    var titleText: String = "" { didSet { invalidateIntrinsicContentSize(); needsDisplay = true } }
    var fill: NSColor = accentColor { didSet { needsDisplay = true } }
    var onClick: (() -> Void)?
    override var intrinsicContentSize: NSSize {
        let attrs: [NSAttributedString.Key: Any] = [.font: NSFont.boldSystemFont(ofSize: 11.5)]
        let width = ceil((titleText as NSString).size(withAttributes: attrs).width) + 20
        return NSSize(width: max(54, width), height: 24)
    }
    override func resetCursorRects() {
        if isEnabled { addCursorRect(bounds, cursor: .pointingHand) }
    }
    override func mouseDown(with event: NSEvent) {
        guard isEnabled else { return }
        alphaValue = 0.82
        defer { alphaValue = 1.0 }
        let point = convert(event.locationInWindow, from: nil)
        if bounds.contains(point) { onClick?() }
    }
    // A real button for VoiceOver and the keyboard (agy QA, step 2, note 12): "Click Open OBS below" must be reachable
    // without a mouse. Tab reaches it when Keyboard navigation is on in System Settings; Space or Return presses it.
    override func isAccessibilityElement() -> Bool { true }
    override func accessibilityRole() -> NSAccessibility.Role? { .button }
    override func accessibilityLabel() -> String? { titleText }
    override func isAccessibilityEnabled() -> Bool { isEnabled }
    override func accessibilityPerformPress() -> Bool {
        guard isEnabled else { return false }
        onClick?()
        return true
    }
    override var acceptsFirstResponder: Bool { isEnabled && !isHidden }
    override var canBecomeKeyView: Bool { isEnabled && !isHidden }
    override func becomeFirstResponder() -> Bool { needsDisplay = true; return super.becomeFirstResponder() }
    override func resignFirstResponder() -> Bool { needsDisplay = true; return super.resignFirstResponder() }
    override func keyDown(with event: NSEvent) {
        // Space (49), Return (36) and keypad Enter (76) press it, as they press a standard button.
        if isEnabled && [49, 36, 76].contains(Int(event.keyCode)) { onClick?() } else { super.keyDown(with: event) }
    }
    override func draw(_ dirtyRect: NSRect) {
        let bg = isEnabled ? fill : disabledPillFill
        bg.setFill()
        NSBezierPath(roundedRect: bounds, xRadius: 5, yRadius: 5).fill()
        // The keyboard focus ring, as a standard button shows it.
        if window?.firstResponder === self {
            NSColor.keyboardFocusIndicatorColor.setStroke()
            let ring = NSBezierPath(roundedRect: bounds.insetBy(dx: 1, dy: 1), xRadius: 5, yRadius: 5)
            ring.lineWidth = 2; ring.stroke()
        }
        let attrs: [NSAttributedString.Key: Any] = [
            .font: NSFont.boldSystemFont(ofSize: 11.5),
            .foregroundColor: isEnabled ? NSColor.white : disabledPillText
        ]
        let size = (titleText as NSString).size(withAttributes: attrs)
        let rect = NSRect(x: (bounds.width - size.width) / 2, y: (bounds.height - size.height) / 2, width: size.width, height: size.height)
        (titleText as NSString).draw(in: rect, withAttributes: attrs)
    }
}

/// Lays its views out left to right and starts a new line when the next one does not fit, as the Windows panel's
/// FlowLayoutPanel does for the same four lights (agy full QA, finding 1): with several lights showing a button, in
/// German or Russian, one line is wider than the window's smallest width.
@MainActor final class FlowRowView: NSView {
    var spacing: CGFloat = 20, lineSpacing: CGFloat = 6
    private var measuredHeight: CGFloat = 24
    override var isFlipped: Bool { true }
    func add(_ view: NSView) { view.translatesAutoresizingMaskIntoConstraints = true; addSubview(view) }
    /// Which views go on which line: indexes into widths, in order, each line at most `available` wide.
    static func lines(widths: [CGFloat], available: CGFloat, spacing: CGFloat) -> [[Int]] {
        var lines: [[Int]] = [], current: [Int] = [], used: CGFloat = 0
        for (index, width) in widths.enumerated() {
            let needed = current.isEmpty ? width : used + spacing + width
            if !current.isEmpty && needed > available { lines.append(current); current = [index]; used = width }
            else { current.append(index); used = needed }
        }
        if !current.isEmpty { lines.append(current) }
        return lines
    }
    override var intrinsicContentSize: NSSize { NSSize(width: NSView.noIntrinsicMetric, height: measuredHeight) }
    override func layout() {
        super.layout()
        let views = subviews.filter { !$0.isHidden }
        let available = max(1, bounds.width)
        let sizes = views.map { view -> NSSize in let size = view.fittingSize; return NSSize(width: min(size.width, available), height: size.height) }
        var y: CGFloat = 0
        for line in Self.lines(widths: sizes.map { $0.width }, available: available, spacing: spacing) {
            let height = line.map { sizes[$0].height }.max() ?? 0
            var x: CGFloat = 0
            for index in line {
                views[index].frame = NSRect(x: x, y: y + (height - sizes[index].height) / 2, width: sizes[index].width, height: sizes[index].height)
                x += sizes[index].width + spacing
            }
            y += height + lineSpacing
        }
        let total = max(0, y - lineSpacing)
        if abs(total - measuredHeight) > 0.5 { measuredHeight = total; invalidateIntrinsicContentSize() }
    }
}

/// A plugin controller's card in Setup step 2: a rounded, outlined button with its picture above its name.
@MainActor private final class DeviceCardButton: NSButton {
    private var hovering = false { didSet { needsDisplay = true } }
    private static let face = adaptive(light: .controlBackgroundColor, dark: rgb(38, 44, 56))
    private static let hoverFace = adaptive(light: NSColor.controlAccentColor.withAlphaComponent(0.10), dark: rgb(48, 56, 72))
    private static let edge = adaptive(light: .separatorColor, dark: rgb(59, 68, 87))
    override func draw(_ dirtyRect: NSRect) {
        let path = NSBezierPath(roundedRect: bounds.insetBy(dx: 0.5, dy: 0.5), xRadius: 8, yRadius: 8)
        (hovering ? Self.hoverFace : Self.face).setFill(); path.fill()
        (hovering ? NSColor.controlAccentColor.withAlphaComponent(0.55) : Self.edge).setStroke(); path.lineWidth = 1; path.stroke()
        super.draw(dirtyRect)
    }
    override func updateTrackingAreas() {
        super.updateTrackingAreas()
        for area in trackingAreas { removeTrackingArea(area) }
        addTrackingArea(NSTrackingArea(rect: bounds, options: [.mouseEnteredAndExited, .activeInKeyWindow, .inVisibleRect], owner: self))
    }
    override func mouseEntered(with event: NSEvent) { hovering = true }
    override func mouseExited(with event: NSEvent) { hovering = false }
    override func resetCursorRects() { addCursorRect(bounds, cursor: .pointingHand) }
    // The keyboard focus ring follows the card's rounded outline.
    override var focusRingMaskBounds: NSRect { bounds }
    override func drawFocusRingMask() { NSBezierPath(roundedRect: bounds.insetBy(dx: 0.5, dy: 0.5), xRadius: 8, yRadius: 8).fill() }
}

@MainActor private final class LightView: NSView {
    private let dot = LampDotView()
    private let words = NSTextField(labelWithString: "")
    private let actionButton = PillActionButton()
    private var actionId: String?
    var onAction: ((String) -> Void)?
    /// A click on the words or the dot (the Controller light: Setup, step 2); nil for none.
    var onWords: (() -> Void)? {
        didSet {
            guard onWords != nil, !wordsHooked else { return }
            wordsHooked = true
            for view in [words, dot] as [NSView] { view.addGestureRecognizer(NSClickGestureRecognizer(target: self, action: #selector(wordsClicked))) }
        }
    }
    private var wordsHooked = false
    @objc private func wordsClicked() { onWords?() }

    override init(frame frameRect: NSRect) {
        super.init(frame: frameRect)
        translatesAutoresizingMaskIntoConstraints = false
        words.font = .boldSystemFont(ofSize: 12.5)
        words.textColor = inkColor
        words.lineBreakMode = .byTruncatingTail
        actionButton.isHidden = true
        actionButton.onClick = { [weak self] in
            if let id = self?.actionId { self?.onAction?(id) }
        }
        let row = NSStackView(views: [dot, words, actionButton])
        row.orientation = .horizontal; row.alignment = .centerY; row.spacing = 6
        row.translatesAutoresizingMaskIntoConstraints = false
        addSubview(row)
        NSLayoutConstraint.activate([
            dot.widthAnchor.constraint(equalToConstant: 12),
            dot.heightAnchor.constraint(equalToConstant: 12),
            row.leadingAnchor.constraint(equalTo: leadingAnchor),
            row.trailingAnchor.constraint(equalTo: trailingAnchor),
            row.topAnchor.constraint(equalTo: topAnchor, constant: 2),
            row.bottomAnchor.constraint(equalTo: bottomAnchor, constant: -2)
        ])
    }
    @available(*, unavailable) required init?(coder: NSCoder) { nil }

    func display(_ state: LightState, enabled: Bool = true) {
        dot.lamp = state.lamp
        words.stringValue = state.text
        actionId = state.action
        if let title = state.button {
            actionButton.titleText = title
            actionButton.fill = state.action == "stop" ? NSColor(srgbRed: 184 / 255, green: 58 / 255, blue: 52 / 255, alpha: 1) : accentColor
            actionButton.isEnabled = enabled
            actionButton.isHidden = false
        } else {
            actionButton.isHidden = true
        }
        setAccessibilityLabel(state.text)
        // Its width changed: the strip (FlowRowView) lays the lights out again, on one line or two.
        superview?.needsLayout = true
    }
}

/// The readiness strip's layout check for --self-test (agy full QA, finding 1): every light, with the widest words and
/// button it can show, fits the strip at the window's smallest width in all 13 languages, so the strip wraps onto a
/// second line instead of cutting a light off; and how many lines the worst case takes.
@MainActor enum LightStripLayout {
    /// The strip's width at the window's smallest width: 780 − 2 × 18 (the window's margins) − 2 × 14 (the card's).
    static let narrowest: CGFloat = 780 - 36 - 28
    static func selfTest() throws {
        let previous = PanelText.locale
        defer { PanelText.use(previous) }
        let candidates: [[(String, String?)]] = [
            [("liObsStudio", "btnTurnOn"), ("liObsClosed", "btnOpenObs"), ("liObsPassword", "btnShowMe"), ("liObsSetting", "btnShowMe"), ("liObsLooking", nil), ("liObsOn", nil)],
            [("liTbOld", "btnImportNew"), ("liTbNone", "btnImport"), ("liTbMissing", "btnDownload"), ("liTbClosed", "btnOpenConsole"), ("liTbNotUsed", nil), ("liTbReady", nil), ("liTbOff", nil),
             ("liCtrNone", nil), ("liCtrMidiLost", nil), ("liCtrMany", nil), ("liCtrDeck", nil), ("liCtrOpenDeck", nil), ("liCtrMidi", nil)],
            [("liVjDeck", "btnShowMe"), ("liVjPort", "btnShowMe"), ("liVjWait", "btnShowMe"), ("liVjReady", nil), ("liVjOff", nil), ("liVjOn", nil)],
            [("macLiAxNeeded", "macBtnGrant"), ("liCtlOff", "btnStart"), ("liCtlOff", "btnTryAgain"), ("macLiCtlStarting", "macBtnStop"), ("liCtlWaiting", "macBtnStop"), ("liCtlOn", "macBtnStop")]
        ]
        let light = LightView()
        // The strip as the window has it, at its narrowest: a real FlowRowView with the four lights, laid out.
        let flow = FlowRowView(frame: NSRect(x: 0, y: 0, width: narrowest, height: 24))
        let lights = (0..<4).map { _ in LightView() }
        for each in lights { flow.add(each) }
        var problems: [String] = [], mostLines = 0, mostAt = ""
        for locale in PanelStrings.locales {
            PanelText.use(locale)
            var widest: [CGFloat] = [], worst: [LightState] = []
            for states in candidates {
                var width: CGFloat = 0, chosen = LightState(.grey, "")
                for (text, button) in states {
                    // The Controller light's {0}: the longest a MIDI controller's name is shown (Readiness.shortName), or a count.
                    let words = text == "liCtrMidi" ? L(text, Readiness.shortName("Novation Launch Control XL")) : text == "liCtrMany" ? L(text, "3") : L(text)
                    let state = LightState(.amber, words, button: button.map { L($0) }, action: button == nil ? nil : "x")
                    light.display(state)
                    let fitting = light.fittingSize.width
                    if fitting > narrowest { problems.append("\(locale): “\(L(text))” is \(Int(fitting)) points, wider than the strip (\(Int(narrowest)))") }
                    if fitting > width { width = fitting; chosen = state }
                }
                widest.append(width); worst.append(chosen)
            }
            let lines = FlowRowView.lines(widths: widest, available: narrowest, spacing: 20).count
            if lines > mostLines { mostLines = lines; mostAt = locale }
            for (each, state) in zip(lights, worst) { each.display(state) }
            flow.layout(); flow.layout() // the second pass sees the height the first one measured
            let frames = lights.map { $0.frame }
            // Lights on one line share their middle (each is centred in its line), whatever their heights.
            let rows = Set(frames.map { $0.midY.rounded() }).count
            let bottom = frames.map { $0.maxY }.max() ?? 0
            if frames.contains(where: { $0.minX < 0 || $0.maxX > narrowest + 0.5 }) { problems.append("\(locale): a light runs past the strip's edge") }
            if frames.indices.contains(where: { a in frames.indices.contains { b in a < b && frames[a].intersects(frames[b]) } }) { problems.append("\(locale): two lights overlap") }
            if rows != lines { problems.append("\(locale): the strip laid out \(rows) line(s), \(lines) expected") }
            if abs(flow.intrinsicContentSize.height - bottom) > 0.5 { problems.append("\(locale): the strip asks for \(Int(flow.intrinsicContentSize.height)) points of height, its lights need \(Int(bottom))") }
        }
        // The flow itself: four lights of 300 points take two lines of two at 716 points, one at 1300.
        if FlowRowView.lines(widths: [300, 300, 300, 300], available: narrowest, spacing: 20) != [[0, 1], [2, 3]] ||
            FlowRowView.lines(widths: [300, 300, 300, 300], available: 1300, spacing: 20) != [[0, 1, 2, 3]] {
            problems.append("the strip does not wrap as expected")
        }
        if !problems.isEmpty { throw PanelFailure.message("Self-test: readiness lights do not fit:\n" + problems.joined(separator: "\n")) }
        print("PASS: every readiness light fits the strip at the smallest window width in all \(PanelStrings.locales.count) languages, laid out without overlap (worst case \(mostLines) line(s), \(mostAt)).")
    }
}

/// A part of the Setup page that stays closed until asked for (U3-05), as on Windows: a numbered step's Details link, or
/// an optional section's title with its state in a few words and Show / Hide.
@MainActor private final class SetupFold: NSObject {
    let id: String
    let section: Bool
    let link = NSButton(title: "", target: nil, action: nil)
    let summary = NSTextField(labelWithString: "")
    let content = NSStackView()
    private let accessibilityTitle: String
    private(set) var open = false
    /// A light asked for this part and it was opened for that: a later Hide by the user then stays.
    var called = false
    /// Open because the user opened it (or left it open last time): only these are remembered. A part a light opened
    /// is open for that problem, not for every start after it (QA-C04).
    var byUser = false
    var toggled: (() -> Void)?

    init(id: String, section: Bool, accessibilityTitle: String) {
        self.id = id; self.section = section; self.accessibilityTitle = accessibilityTitle
        super.init()
        link.isBordered = false
        link.target = self; link.action = #selector(clicked)
        content.orientation = .vertical; content.alignment = .leading; content.spacing = 10
        summary.font = .systemFont(ofSize: 12.5)
        summary.textColor = .secondaryLabelColor
        set(false)
    }

    func set(_ value: Bool) {
        open = value
        let action = L(value ? "foldHide" : section ? "foldShow" : "foldDetails")
        let words = action + (value ? " ▴" : " ▾")
        link.attributedTitle = NSAttributedString(string: words, attributes: [.foregroundColor: accentTextColor, .font: NSFont.systemFont(ofSize: 12.5)])
        link.setAccessibilityLabel("\(action) (\(accessibilityTitle))")
        link.setAccessibilityExpanded(value)
        content.isHidden = !value
    }

    @objc private func clicked() { set(!open); byUser = open; toggled?() }
}

@MainActor private final class FeedbackHud {
    private let panel: NSPanel
    private let textField = NSTextField(wrappingLabelWithString: "")
    private let meterField = NSTextField(labelWithString: "")
    var isVisible: Bool { panel.isVisible }

    init() {
        panel = NSPanel(
            contentRect: NSRect(x: 0, y: 0, width: 420, height: 82),
            styleMask: [.titled, .closable, .utilityWindow, .nonactivatingPanel],
            backing: .buffered,
            defer: false
        )
        panel.title = titledWithVersion(L("lastAction"))
        panel.level = .floating
        panel.hidesOnDeactivate = false
        panel.isReleasedWhenClosed = false
        let card = RoundedCardView(fill: navyColor, radius: 0)
        panel.contentView = card
        textField.font = .boldSystemFont(ofSize: 13)
        textField.textColor = .white
        textField.maximumNumberOfLines = 2
        textField.translatesAutoresizingMaskIntoConstraints = false
        card.addSubview(textField)
        meterField.font = .systemFont(ofSize: 11.5)
        meterField.textColor = NSColor(srgbRed: 196 / 255, green: 210 / 255, blue: 232 / 255, alpha: 1)
        meterField.lineBreakMode = .byTruncatingTail
        meterField.translatesAutoresizingMaskIntoConstraints = false
        card.addSubview(meterField)
        NSLayoutConstraint.activate([
            textField.leadingAnchor.constraint(equalTo: card.leadingAnchor, constant: 12),
            textField.trailingAnchor.constraint(equalTo: card.trailingAnchor, constant: -12),
            textField.topAnchor.constraint(equalTo: card.topAnchor, constant: 10),
            meterField.leadingAnchor.constraint(equalTo: card.leadingAnchor, constant: 12),
            meterField.trailingAnchor.constraint(equalTo: card.trailingAnchor, constant: -12),
            meterField.bottomAnchor.constraint(equalTo: card.bottomAnchor, constant: -8)
        ])
        if let screen = NSScreen.main?.visibleFrame {
            panel.setFrameOrigin(NSPoint(x: screen.maxX - 416, y: screen.maxY - 92))
        }
    }

    func set(_ value: String) { textField.stringValue = value }
    func setMeter(_ value: String) { meterField.stringValue = value }
    func show() { panel.orderFrontRegardless() }
    func close() { panel.close() }
}

@MainActor final class Panel: NSObject, NSApplicationDelegate, NSWindowDelegate, NSTableViewDataSource, NSTableViewDelegate {
    private let previewMode: Bool
    private let paths: RuntimePaths
    private var settings = Settings(), catalog = Catalog(), invalidSettings = false, scanning = false, terminating = false
    private var obsConnected = false, obsRunning = false, obsHidden = false, studioOff = false, tourboxConsoleRunning = false, tourboxConsoleInstalled = true, frontIsObs = false, frontIsChrome = false, vjsterPortBusy = false, vjsterOnDeck = false, axTrusted = true
    private var bannerActionId = "openObs"
    private var obsProblem: String?
    /// The header's OBS rule (Readiness.HeaderRule: the sentence last shown, the message holding the header and for how long),
    /// when OBS was last seen opening, and whether the desktop has been read once (as on Windows).
    private var rule = Readiness.HeaderRule()
    private var obsStartedAt = Date.distantPast, desktopRead = false
    private var vjsterPeers: Set<String> = []
    /// What Midi Fadester last said about the plugin controllers, and whether a MIDI controller was open in this run of the controls.
    private var plugins = PluginControllers(), midiEver = false
    /// Setup's step 2 title, where a click on the Controller light goes.
    private weak var stepTwo: NSView?
    private var lastSavedPreset: URL?
    private var bundledPresetHash = ""
    private var savedPresetHash: String?
    private var autoTries = 0
    /// Try again was pressed with the controls off: the next scan that reads OBS starts them.
    private var startAfterScan = false
    // Whether Console holds an older OBS Fadester preset than ours (Model.swift PresetAge, FIX-9): read every few seconds, said once.
    private var presetState = PresetState.unknown, shippedShortcuts: Set<String>?, presetCheckAt = Date.distantPast, toldOldPreset = false
    /// What Console's files looked like at the last complete read (PresetAge.stamp): unchanged, they are not read again.
    private var presetStamp: String?
    /// A video has been connected to VJster on this Mac at some time: until then its light does not nag.
    private var vjsterUsed: Bool {
        get { UserDefaults.standard.bool(forKey: "fadester.vjsterSeen") }
        set { UserDefaults.standard.set(newValue, forKey: "fadester.vjsterSeen") }
    }
    /// Studio Mode off is read again every 10 s while the controls run, so turning it on in OBS by hand clears the light.
    /// Twelve looks 10 s apart (two minutes) after the light turned amber, then one a minute: someone who works without
    /// Studio Mode must not have OBS asked every 10 s for the whole show.
    private var studioCheckAt = Date.distantPast, studioChecksLeft = 0
    /// The port last filled in from OBS's own settings file; another value in the box was typed by hand.
    private var filledPort: Int?
    /// The menu-bar icon: with the controls on, closing the window hides it and the show goes on.
    private var statusItem: NSStatusItem?
    private var statusToggle: NSMenuItem?
    /// TourBox Console's Auto Switch and whether its selected preset is ours (Model.swift PresetAge): they decide the reminder strip.
    private var startedWith: Settings?
    private var catalogAt = Date.distantPast
    private var consoleAutoSwitch: Bool?, activeFadester: Bool?, shippedLayout: String?
    /// Whether the user last started ("on") or stopped ("off") the controls; kept apart from panel-config.json, which start() rewrites.
    private var rememberedControls: String? { UserDefaults.standard.string(forKey: "fadester.controlsLastAction") }
    private func rememberControls(_ onOff: String) { UserDefaults.standard.set(onOff, forKey: "fadester.controlsLastAction") }
    private var nextAutoScan = Date.distantFuture
    private var nextSlowScan = Date.distantPast
    private var watchTimer: Timer?
    private var scanTask: Task<Void, Never>?
    private let host = HostController()
    private var hud: FeedbackHud?
    private var importGuideWindow: TourBoxImportWindow?
    /// "Open when I sign in" (U3-06): a login item of the app itself, off until ticked. macOS 13 and later.
    private var openAtLogin = NSButton(checkboxWithTitle: L("macOpenAtLogin"), target: nil, action: nil)
    private var appearancePopup = NSPopUpButton(frame: .zero, pullsDown: false)
#if !FADESTER_STORE
    private var updateTask: Task<Void, Never>?
    private var updateState = UpdateState()
    private var updateLoaded = false
    private let updateBox = NSButton(checkboxWithTitle: L("updateCheckDaily"), target: nil, action: nil)
    private let updateLabel = NSTextField(wrappingLabelWithString: "")
    private var updateRow: NSStackView?
#endif
    /// The folded parts of the Setup page, and which of them the user left open (a preference of this window, not a setting of the controls).
    private var folds: [SetupFold] = []
    private var obsFold: SetupFold?, mixFold: SetupFold?, vjFold: SetupFold?, diagramFold: SetupFold?
    /// The pages that already have a title: a line goes above every later title, none above the first.
    private var titledStacks = Set<ObjectIdentifier>()
    /// The connection picture folds away once, when OBS first connects in this run (a user's Show / Hide then wins).
    private var diagramSettled = false
    private let tabSwitch = NSSegmentedControl()
    /// "Don't have VJster yet? Add VJster to Chrome" under the VJster section's title: shown while the Chrome extension is not connected.
    private var vjsterStoreRow: NSStackView?
    private var openFolds: [String] { UserDefaults.standard.stringArray(forKey: "fadester.openFolds") ?? [] }
    private var showMeWindow: ObsShowMeWindow?
    private var window: NSWindow!
    private var tabs: NSTabView!
    private var obsLight = LightView(), tourboxLight = LightView(), vjsterLight = LightView(), controlsLight = LightView()
    private var diagramView = SetupDiagramView()
    private var reminderCard = RoundedCardView(fill: reminderBgColor, radius: 5)
    private var reminderLabel = NSTextField(wrappingLabelWithString: "")
    private var reminderAction = PillActionButton()
    private var status = NSTextField(wrappingLabelWithString: L("macLookingForObs"))
    private var snapshot = NSTextField(wrappingLabelWithString: L("macSnapshotHint"))
    // The Visual Sidechain meter (P1-3), from a scan or the running controls' VS-METER lines, as on Windows.
    private var vsLine = NSTextField(labelWithString: "")
    private var vsStatus = ""
    private var importNote = NSTextField(wrappingLabelWithString: "")
    /// The three import steps on the Setup page; they name the file as it was written this time (QA-R201).
    private lazy var presetSteps: NSTextField = label("")
    private var port = NSTextField(string: "4455"), password = NSSecureTextField(string: "")
    /// The store edition's OBS settings folder, as chosen once (ObsAccess): which folder the password is read from.
    private var obsFolderLine = NSTextField(wrappingLabelWithString: "")
    private var mix = NSButton(checkboxWithTitle: L("enableMix"), target: nil, action: nil)
    // Stream Deck, OpenDeck and MIDI only (the host's --mix-only), as on Windows.
    private var mixOnly = NSButton(checkboxWithTitle: L("mixOnly"), target: nil, action: nil)
    private var vjster = NSButton(checkboxWithTitle: L("enableVjster"), target: nil, action: nil)
    /// Each number field's label as the page shows it, for "Enter a valid number for …" (never the internal key).
    private var fieldTitles: [String: String] = [:]
    private var vjsterPort = NSTextField(string: "48150"), vjsterExtensionId = NSTextField(string: ""), vjsterVideo = NSTextField(string: "")
    private var vjsterTarget = NSPopUpButton(frame: .zero, pullsDown: false)
    private var fields: [String: NSTextField] = [:], choices: [String: NSPopUpButton] = [:]
    private var scanButton: NSButton!, primaryButton: NSButton!, saveButton: NSButton!, copyObsUrlButton: NSButton!, firstFourButton: NSButton!, savePresetStepButton: NSButton!, grantAxButton: NSButton!
    private var axStatusLabel = NSTextField(wrappingLabelWithString: "")
    private var activity = NSTextView()
    private var mapRows: [ControlMapRow] = []
    private var glyphs: [String: NSImage] = [:]
    private var mapTable = NSTableView()
    private var edits: [NSControl] = []

    init(preview: Bool = false) {
        previewMode = preview
        paths = RuntimePaths(resources: Bundle.main.resourceURL ?? Bundle.main.bundleURL)
        super.init()
        if preview {
            catalog.scenes = ["Opening", "Guest", "Closing"]; catalog.audio = ["Music bed", "Microphone", "Guest audio"]; catalog.media = ["Clips"]
            catalog.items = ["Guest": ["Lower third", "Guest camera"]]
            catalog.program = "Opening"; catalog.preview = "Guest"; catalog.studio = true
            settings.musicInput = "Music bed"; settings.contentInput = "Guest audio"; settings.micInput = "Microphone"; settings.mediaInput = "Clips"
            settings.overlayScene = "Guest"; settings.overlaySource = "Lower third"; settings.anchors = ["Opening", "Guest", "Closing", ""]
            settings.layer1Scene = "Guest"; settings.layer1Source = "Guest camera"; settings.layer2Scene = "Guest"; settings.layer2Source = "Lower third"
            obsConnected = true; obsRunning = true; tourboxConsoleRunning = true
            status.stringValue = L("obsReady", 3)
            snapshot.stringValue = L("sceneSummary", "Opening", "Guest", L("on"))
            vsStatus = Readiness.vsMeter("VS-METER: active 120 1 2 80 60 40 20") ?? ""
        }
        if !preview {
            axTrusted = paths.edition.accessibilityGranted()
            // The store edition fills the password in from the Keychain, where it kept the one typed last (ObsKeychain).
            if paths.edition.keepsPassword { password.stringValue = ObsKeychain.read() }
        }
        if !preview, let presetBytes = try? Data(contentsOf: paths.localizedPreset) {
            bundledPresetHash = LocalFiles.sha256Hex(presetBytes)
            savedPresetHash = try? String(contentsOf: LocalFiles.presetStamp, encoding: .utf8)
        }
        if !preview, FileManager.default.fileExists(atPath: LocalFiles.settings.path) {
            do { settings = try Settings(data: Data(contentsOf: LocalFiles.settings)) }
            catch { invalidSettings = true }
        }
    }

    func applicationDidFinishLaunching(_ notification: Notification) {
        build()
        // Never taller or wider than the screen it opens on (a 13-inch laptop has less room than the window asks for).
        if let room = (window.screen ?? NSScreen.main)?.visibleFrame, window.frame.height > room.height || window.frame.width > room.width {
            window.setFrame(NSRect(x: room.minX, y: room.minY, width: min(window.frame.width, room.width), height: min(window.frame.height, room.height)), display: false)
        }
        window.center()
        window.makeKeyAndOrderFront(nil)
        NSApp.activate(ignoringOtherApps: true)
        guard !previewMode else { return }
#if !FADESTER_STORE
        checkForUpdate()
#endif
        makeStatusItem()
        followObsPort()
        watchDesktop()
        watchTimer = Timer.scheduledTimer(withTimeInterval: 1.0, repeats: true) { [weak self] _ in
            Task { @MainActor in self?.watchDesktop() }
        }
        if !invalidSettings && obsRunning {
            performScan(silentIfOffline: true)
        } else if !invalidSettings && !obsRunning {
            // The header already says "OBS isn't running. Click Open OBS below." (watchDesktop → applyHeadline, finding 22).
            // No OBS: VJster can still control Chrome's videos, so the controls may start now (FIX-8).
            autoStartIfWanted()
        }
    }

    /// The icon in the menu bar (top right of the screen): Open, Start or Stop, and Quit. It is what brings the window
    /// back after it was closed with the controls on.
    private func makeStatusItem() {
        let item = NSStatusBar.system.statusItem(withLength: NSStatusItem.squareLength)
        if let icon = NSApplication.shared.applicationIconImage.copy() as? NSImage {
            icon.size = NSSize(width: 18, height: 18)
            item.button?.image = icon
        } else {
            item.button?.title = "F"
        }
        item.button?.toolTip = window.title
        item.button?.setAccessibilityLabel(window.title)
        let menu = NSMenu()
        // Items keep the state updateEnabled gives them (Stop unavailable while a stop or Quit waits); AppKit would
        // otherwise enable every item that has a target (Sonnet QA round 12, finding 7).
        menu.autoenablesItems = false
        let open = NSMenuItem(title: L("trayOpen"), action: #selector(showWindow), keyEquivalent: "")
        open.target = self; menu.addItem(open)
        let toggle = NSMenuItem(title: L("saveStart"), action: #selector(toggleControls), keyEquivalent: "")
        toggle.target = self; menu.addItem(toggle)
        let help = NSMenuItem(title: L("help"), action: #selector(openHelp), keyEquivalent: "")
        help.target = self; menu.addItem(help)
        menu.addItem(.separator())
        menu.addItem(withTitle: L("macQuit"), action: #selector(NSApplication.terminate(_:)), keyEquivalent: "")
        item.menu = menu
        statusItem = item; statusToggle = toggle
    }

    @objc private func showWindow() {
        window.makeKeyAndOrderFront(nil)
        NSApp.activate(ignoringOtherApps: true)
#if !FADESTER_STORE
        checkForUpdate()
#endif
    }

    /// A click on the Dock icon with the window closed brings it back.
    func applicationShouldHandleReopen(_ sender: NSApplication, hasVisibleWindows flag: Bool) -> Bool {
        if !flag && !previewMode { showWindow() }
        return true
    }

    /// The OBS port fills itself in from OBS's own settings file, as the password does, until a port is typed by hand
    /// (that is how another OBS is chosen). Never while the controls run, and never onto VJster's port.
    private func followObsPort() {
        guard settings.portAuto, !host.running, !previewMode, !invalidSettings else { return }
        // A value that is not the one filled in last was typed: it stays, and current() saves that choice.
        if let filled = filledPort, port.stringValue.trimmingCharacters(in: .whitespaces) != String(filled) { return }
        if filledPort == nil && port.stringValue.trimmingCharacters(in: .whitespaces) != String(settings.port) { return }
        guard let found = LocalFiles.obsPort() else { filledPort = filledPort ?? settings.port; return }
        let vjPort = Int(vjsterPort.stringValue.trimmingCharacters(in: .whitespaces)) ?? settings.vjsterPort
        if vjster.state == .on && found == vjPort { filledPort = filledPort ?? settings.port; return }
        port.stringValue = String(found); filledPort = found
    }

    /// The app's version (CFBundleShortVersionString in Info.plist); "" when the bundle does not say.
    static func appVersion() -> String {
        (Bundle.main.object(forInfoDictionaryKey: "CFBundleShortVersionString") as? String)?.trimmingCharacters(in: .whitespaces) ?? ""
    }

    func build() {
        window = NSWindow(contentRect: NSRect(x: 0, y: 0, width: 920, height: 856), styleMask: [.titled, .closable, .miniaturizable, .resizable], backing: .buffered, defer: false)
        // Light or dark with the Mac (System Settings → Appearance).
        window.contentView = PanelBackground(frame: NSRect(x: 0, y: 0, width: 920, height: 856))
        let version = Panel.appVersion()
        window.title = version.isEmpty ? "Fadester Companion" : "Fadester Companion " + version
        window.minSize = NSSize(width: 780, height: 660)
        // Tab follows the views where they are, the setup diagram's buttons among them (review round 1, finding 3). The
        // panel sets no key-view chain of its own, so AppKit already worked its loop out from where the views are, but only
        // once, when the window first showed: views added later (the diagram's buttons, another tab's page) were left out.
        // Recalculating keeps that same order for every other control and adds them.
        window.autorecalculatesKeyViewLoop = true
        window.delegate = self

        let root = NSStackView()
        root.orientation = .vertical; root.alignment = .leading; root.spacing = 8
        root.edgeInsets = NSEdgeInsets(top: 14, left: 18, bottom: 14, right: 18)
        root.translatesAutoresizingMaskIntoConstraints = false
        window.contentView!.addSubview(root)
        NSLayoutConstraint.activate([
            root.leadingAnchor.constraint(equalTo: window.contentView!.leadingAnchor),
            root.trailingAnchor.constraint(equalTo: window.contentView!.trailingAnchor),
            root.topAnchor.constraint(equalTo: window.contentView!.topAnchor),
            root.bottomAnchor.constraint(equalTo: window.contentView!.bottomAnchor)
        ])

        // 1. Top dark navy header banner (matches Windows Fadester Companion).
        let headerCard = RoundedCardView(fill: navyColor, radius: 6, border: headerEdgeColor)
        let titleLabel = NSTextField(labelWithString: "Fadester Companion")
        titleLabel.font = .boldSystemFont(ofSize: 21)
        titleLabel.textColor = .white
        status.font = .systemFont(ofSize: 13, weight: .regular)
        status.textColor = NSColor(srgbRed: 228 / 255, green: 234 / 255, blue: 245 / 255, alpha: 1)
        // Wrapped to the header's width, up to five lines, then an ellipsis, as on Windows (hand test 2026-11-27,
        // finding 12); the whole message is the tooltip and the newest line in Activity.
        status.isSelectable = false
        status.maximumNumberOfLines = 5
        status.lineBreakMode = .byWordWrapping
        status.cell?.truncatesLastVisibleLine = true
        status.setContentCompressionResistancePriority(.defaultLow, for: .horizontal)
        // Its wrapped lines are never squeezed away vertically; the tabs give way first (agy QA, 2026-11-27, finding 7).
        status.setContentCompressionResistancePriority(.required, for: .vertical)
        let headerText = NSStackView(views: [titleLabel, status])
        headerText.orientation = .vertical; headerText.alignment = .leading; headerText.spacing = 4
        headerText.translatesAutoresizingMaskIntoConstraints = false
        var headerViews: [NSView] = []
        if let appIcon = NSApplication.shared.applicationIconImage, !previewMode {
            let iconView = NSImageView(image: appIcon)
            iconView.setAccessibilityElement(false)
            iconView.imageScaling = .scaleProportionallyUpOrDown
            iconView.translatesAutoresizingMaskIntoConstraints = false
            NSLayoutConstraint.activate([iconView.widthAnchor.constraint(equalToConstant: 42), iconView.heightAnchor.constraint(equalToConstant: 42)])
            headerViews.append(iconView)
        }
        headerViews.append(headerText)
        let headerRow = NSStackView(views: headerViews)
        headerRow.orientation = .horizontal; headerRow.alignment = .centerY; headerRow.spacing = 12
        headerRow.translatesAutoresizingMaskIntoConstraints = false
        headerCard.addSubview(headerRow)
        // The version, top right, so a screenshot or a question about this window always says which build it is.
        let versionLabel = NSTextField(labelWithString: version.isEmpty ? "" : "v" + version)
        versionLabel.font = .systemFont(ofSize: 12, weight: .regular)
        versionLabel.textColor = NSColor(srgbRed: 190 / 255, green: 200 / 255, blue: 220 / 255, alpha: 1)
        versionLabel.translatesAutoresizingMaskIntoConstraints = false
        headerCard.addSubview(versionLabel)
        // Help, top right beside the version: one click from anywhere in the window (onboarding design v2, decision 3). It
        // replaces the footer's Quick guide button, as on Windows.
        let helpButton = NSButton(title: L("help"), target: self, action: #selector(openHelp))
        helpButton.bezelStyle = .rounded
        helpButton.controlSize = .small
        helpButton.font = .systemFont(ofSize: NSFont.smallSystemFontSize, weight: .semibold)
        helpButton.bezelColor = accentColor
        helpButton.contentTintColor = .white
        helpButton.attributedTitle = NSAttributedString(string: L("help"), attributes: [.foregroundColor: NSColor.white,
            .font: NSFont.systemFont(ofSize: NSFont.smallSystemFontSize, weight: .semibold)])
        helpButton.setAccessibilityLabel(L("help"))
        helpButton.translatesAutoresizingMaskIntoConstraints = false
        headerCard.addSubview(helpButton)
        root.addArrangedSubview(headerCard)
        NSLayoutConstraint.activate([
            headerCard.widthAnchor.constraint(equalTo: root.widthAnchor, constant: -36),
            headerRow.leadingAnchor.constraint(equalTo: headerCard.leadingAnchor, constant: 16),
            headerRow.trailingAnchor.constraint(equalTo: headerCard.trailingAnchor, constant: -16),
            headerRow.topAnchor.constraint(equalTo: headerCard.topAnchor, constant: 12),
            headerRow.bottomAnchor.constraint(equalTo: headerCard.bottomAnchor, constant: -12),
            helpButton.topAnchor.constraint(equalTo: headerCard.topAnchor, constant: 9),
            helpButton.trailingAnchor.constraint(equalTo: headerCard.trailingAnchor, constant: -14),
            versionLabel.centerYAnchor.constraint(equalTo: helpButton.centerYAnchor),
            versionLabel.trailingAnchor.constraint(equalTo: helpButton.leadingAnchor, constant: -8),
            status.widthAnchor.constraint(lessThanOrEqualTo: headerCard.widthAnchor, constant: -100)
        ])

        // 2. Top live readiness indicator strip (OBS, Controller, VJster, Controls + quick Start/Stop).
        let lightsCard = RoundedCardView(fill: stripColor, radius: 6)
        for light in [obsLight, tourboxLight, vjsterLight, controlsLight] {
            light.onAction = { [weak self] action in self?.handleLightAction(action) }
        }
        // A click on the Controller light's words: Setup, scrolled to 2 Choose your controller.
        tourboxLight.onWords = { [weak self] in self?.showStepTwo() }
        // Wraps onto a second line when the four lights and their buttons do not fit one (agy full QA, finding 1).
        let lightsRow = FlowRowView()
        for light in [obsLight, tourboxLight, vjsterLight, controlsLight] { lightsRow.add(light) }
        lightsRow.translatesAutoresizingMaskIntoConstraints = false
        // The strip keeps exactly the height its lines need; the tabs below (low hugging) take the rest (review round 1, finding 4).
        for view in [lightsRow, lightsCard] as [NSView] {
            view.setContentHuggingPriority(.required, for: .vertical)
            view.setContentCompressionResistancePriority(.required, for: .vertical)
        }
        lightsCard.addSubview(lightsRow)
        root.addArrangedSubview(lightsCard)
        NSLayoutConstraint.activate([
            lightsCard.widthAnchor.constraint(equalTo: root.widthAnchor, constant: -36),
            lightsRow.leadingAnchor.constraint(equalTo: lightsCard.leadingAnchor, constant: 14),
            lightsRow.trailingAnchor.constraint(equalTo: lightsCard.trailingAnchor, constant: -14),
            lightsRow.topAnchor.constraint(equalTo: lightsCard.topAnchor, constant: 8),
            lightsRow.bottomAnchor.constraint(equalTo: lightsCard.bottomAnchor, constant: -8)
        ])

        // 3. Contextual amber reminder strip (shown only when OBS is hidden or behind another app while controls run).
        reminderLabel.font = .boldSystemFont(ofSize: 12.5)
        reminderLabel.textColor = reminderFgColor
        reminderAction.titleText = L("btnBringObs")
        reminderAction.fill = accentColor
        reminderAction.onClick = { [weak self] in
            guard let self else { return }
            self.handleLightAction(self.bannerActionId)
        }
        let reminderRow = NSStackView(views: [reminderLabel, NSView(), reminderAction])
        reminderRow.orientation = .horizontal; reminderRow.alignment = .centerY; reminderRow.spacing = 12
        reminderRow.translatesAutoresizingMaskIntoConstraints = false
        reminderCard.addSubview(reminderRow)
        reminderCard.isHidden = true
        root.addArrangedSubview(reminderCard)
        NSLayoutConstraint.activate([
            reminderCard.widthAnchor.constraint(equalTo: root.widthAnchor, constant: -36),
            reminderRow.leadingAnchor.constraint(equalTo: reminderCard.leadingAnchor, constant: 12),
            reminderRow.trailingAnchor.constraint(equalTo: reminderCard.trailingAnchor, constant: -12),
            reminderRow.topAnchor.constraint(equalTo: reminderCard.topAnchor, constant: 6),
            reminderRow.bottomAnchor.constraint(equalTo: reminderCard.bottomAnchor, constant: -6)
        ])

        // 4. Tab navigation (Setup, Assignments, Control map, Activity).
        // One segmented control, as Mac apps switch pages (clean look, 2026-12-19).
        let pageNames = [L("setup"), L("assignments"), L("controlMap"), L("activity")]
        tabSwitch.segmentCount = pageNames.count; tabSwitch.trackingMode = .selectOne
        for (index, name) in pageNames.enumerated() { tabSwitch.setLabel(name, forSegment: index) }
        tabSwitch.segmentDistribution = .fillEqually; tabSwitch.controlSize = .large
        tabSwitch.target = self; tabSwitch.action = #selector(tabSwitched(_:)); tabSwitch.selectedSegment = 0
        root.addArrangedSubview(tabSwitch)

        tabs = NSTabView(); tabs.tabViewType = .noTabsNoBorder; tabs.translatesAutoresizingMaskIntoConstraints = false
        addTab(tabs, L("setup"), setup())
        addTab(tabs, L("assignments"), assignments())
        addTab(tabs, L("controlMap"), controlMapPage())
        addTab(tabs, L("activity"), activityPage())
        root.addArrangedSubview(tabs)
        NSLayoutConstraint.activate([
            tabs.widthAnchor.constraint(equalTo: root.widthAnchor, constant: -36),
            tabs.heightAnchor.constraint(greaterThanOrEqualToConstant: 240)
        ])
        tabs.setContentHuggingPriority(.defaultLow, for: .vertical)

        // 5. Footer bar (matches Windows Fadester Companion).
        primaryButton = button(L("saveStart"), #selector(toggleControls))
        primaryButton.bezelStyle = .rounded
        primaryButton.bezelColor = accentColor
        primaryButton.contentTintColor = .white
        primaryButton.keyEquivalent = ""
        saveButton = button(L("save"), #selector(save))
        let feedbackButton = button(L("feedback"), #selector(toggleFeedback))
        // A hairline sets the always-there buttons apart from the page above.
        let footerLine = NSBox(); footerLine.boxType = .separator
        root.addArrangedSubview(footerLine)
        footerLine.widthAnchor.constraint(equalTo: root.widthAnchor, constant: -36).isActive = true
        root.addArrangedSubview(horizontal([primaryButton, saveButton, feedbackButton]))
        // Appearance: Match system, Light or Dark, on every macOS this app runs on; Open at Login joins the row on macOS 13+.
        appearancePopup.removeAllItems()
        for choice in AppearanceChoice.allCases {
            appearancePopup.addItem(withTitle: choice.title)
            appearancePopup.lastItem?.representedObject = choice.rawValue
        }
        // The preview pictures read no settings: they show the default.
        let shownChoice: AppearanceChoice = previewMode ? .system : AppearanceChoice.saved
        appearancePopup.selectItem(at: AppearanceChoice.allCases.firstIndex(of: shownChoice) ?? 0)
        appearancePopup.target = self; appearancePopup.action = #selector(appearanceChosen)
        let footerRow = horizontal([formLabel(L("appearance"), for: appearancePopup), appearancePopup])
        // The box shows what macOS has: System Settings → General → Login Items can switch it off too.
        if #available(macOS 13.0, *) {
            openAtLogin.target = self; openAtLogin.action = #selector(openAtLoginToggled)
            openAtLogin.state = !previewMode && SMAppService.mainApp.status == .enabled ? .on : .off
            footerRow.addArrangedSubview(openAtLogin)
            footerRow.setCustomSpacing(28, after: appearancePopup)
        }
        root.addArrangedSubview(footerRow)
#if !FADESTER_STORE
        if paths.edition == .download && !previewMode {
            updateBox.target = self
            updateBox.action = #selector(updateToggled)
            updateBox.state = .on
            root.addArrangedSubview(updateBox)
            updateLabel.font = .systemFont(ofSize: 11.5)
            let row = horizontal([updateLabel, button(L("updateDownload"), #selector(openUpdatePage))])
            row.isHidden = true
            updateRow = row
            root.addArrangedSubview(row)
        }
#endif
        root.addArrangedSubview(label(L("macKeepOpen"), small: true))

        vjster.target = self; vjster.action = #selector(vjsterToggled)
        mix.target = self; mix.action = #selector(mixToggled)
        mixOnly.target = self; mixOnly.action = #selector(mixOnlyToggled)
        loadFields(); fillChoices(); readControlMap()

        host.line = { [weak self] text in self?.handleHostLine(text) }
        host.meter = { [weak self] text in self?.setMeter(text) }
        host.controllers = { [weak self] said in
            guard let self else { return }
            self.plugins = said; if said.midiOpen { self.midiEver = true }
            self.updateEnabled()
        }
        host.pickedLayers = { [weak self] picks in self?.takePickedLayers(picks) }
        host.changed = { [weak self] text, _ in
            guard let self else { return }
            // Armed with OBS (READY), or for Chrome's videos only while OBS is away (VIDEO-READY, FIX-8).
            if self.host.isArmed {
                let wasLive = self.obsConnected
                self.obsConnected = self.host.isObsLive
                if self.host.isObsLive { self.obsProblem = nil }
                if self.host.isObsLive && !wasLive { self.performScan(silentIfOffline: true, listsOnly: true) }
            }
            // Connecting, waiting for OBS, disarmed: the host saying what it does by itself stays out of the header while OBS's
            // sentence is there. A host that ended with an error keeps its reason in the header a while.
            switch Readiness.hostText(text) {
            case .chatter: self.chatter(text)
            case .plain: self.setStatus(text)
            case .failure: self.setStatus(text, hold: Readiness.failureHoldSeconds)
            }
            self.updateEnabled()
        }
        host.exited = { [weak self] in
            guard let self else { return }
            self.setMeter("")
            self.vjsterPeers.removeAll()
            self.vjsterPortBusy = false; self.vjsterOnDeck = false
            self.plugins = PluginControllers(); self.midiEver = false
            self.updateEnabled()
            if self.terminating { NSApp.reply(toApplicationShouldTerminate: true); return }
            // Without VJster the host stops when OBS goes away: look for OBS again, and the next scan that reads it starts the controls,
            // unless the user pressed Stop (FIX-5).
            self.obsConnected = false
            if self.obsRunning { self.autoTries = 4; self.nextAutoScan = Date().addingTimeInterval(3.5) }
        }
        if invalidSettings {
            setStatus(L("macSettingsUnreadable"))
            note(L("macSettingsRepair"))
        }
        updateEnabled()
    }

    /// A message for the header. hold: how long it keeps the header before OBS's sentence comes back while OBS is not
    /// connected (a change of OBS's state takes it at once); a click that did not work passes Readiness.failureHoldSeconds.
    private func setStatus(_ text: String, hold: TimeInterval = Readiness.headlineHoldSeconds, announce: Bool = false) {
        rule.message(text, hold: hold)
        showHeader(text)
        if announce { announceStatus(text) }
    }

    private func announceStatus(_ text: String) {
        guard let window, window.isKeyWindow else { return }
        NSAccessibility.post(element: window, notification: .announcementRequested, userInfo: [
            .announcement: text,
            .priority: NSAccessibilityPriorityLevel.medium.rawValue,
        ])
    }

    /// The header line itself (and the feedback window and the tooltip).
    private func showHeader(_ text: String) {
        status.stringValue = text
        status.toolTip = text // wrapped to five lines, then cut; the whole message is here and in Activity
        hud?.set(text)
    }

    /// What the panel and the host say by themselves (Readiness.isChatter): Activity only while OBS's sentence is up.
    private func chatter(_ text: String) {
        let key = headline()
        // While a stop or Quit waits, headline() is nil but "Stopping the controls…" must stay (Sonnet QA, step 2 r3).
        let lines = rule.chatter(text, key: key, keyText: key.map { headlineText($0) } ?? "", quitting: terminating || host.isStopping)
        if status.stringValue != rule.header { showHeader(rule.header) }
        for line in lines { note(line) }
    }

    /// The OBS problem the header, the OBS light and the port and password fields show (Readiness.obsProblemShown).
    private func shownProblem() -> String? {
        Readiness.obsProblemShown(running: obsRunning, problem: obsProblem, justStarted: Date().timeIntervalSince(obsStartedAt) < Readiness.obsStartSeconds)
    }

    /// The header sentence OBS's state asks for now, or nil: OBS connected, the desktop not read yet, the settings unreadable
    /// (that message stays), quitting or stopping (its line stays while a slow stop waits), or a preview picture.
    private func headline() -> String? {
        guard Readiness.headlineShown(desktopRead: desktopRead, invalidSettings: invalidSettings, quitting: terminating,
                                      stopping: host.isStopping, preview: previewMode) else { return nil }
        return Readiness.obsHeadline(connected: obsConnected, running: obsRunning, problem: shownProblem())
    }

    private func headlineText(_ key: String) -> String {
        switch key {
        case "obsClosedHead": return L(key, L("btnOpenObs"))
        case "obsWaiting": return L(key, host.running ? settings.port : (Int(port.stringValue.trimmingCharacters(in: .whitespaces)) ?? settings.port))
        default: return L(key)
        }
    }

    /// The header follows OBS's state on every update (refreshIndicators), as on Windows: a new state shows its sentence at
    /// once (and once in Activity); another message keeps the header for its hold, then OBS's sentence comes back.
    private func applyHeadline() {
        let key = headline()
        let lines = rule.apply(key: key, text: key.map { headlineText($0) } ?? "")
        if key != nil && status.stringValue != rule.header { showHeader(rule.header) }
        for line in lines { note(line) }
    }

    /// A line about OBS's connection (a scan that failed): Activity keeps it once, and the header shows what OBS's state asks
    /// for, the same state as the OBS light. With OBS closed or starting, the WebSocket steps are not the advice: Activity
    /// gets `raw` (the plain fact) then, when given.
    private func obsNote(_ text: String, raw: String? = nil) {
        let key = headline()
        let lines = rule.obsNote(text, raw: raw, key: key, keyText: key.map { headlineText($0) } ?? "")
        if status.stringValue != rule.header { showHeader(rule.header) }
        for line in lines { note(line) }
    }

    /// Whether OBS runs, read now (a host OFFLINE: line between two once-a-second looks at the desktop).
    private func lookForObs() {
        setObsRunning(NSWorkspace.shared.runningApplications.contains {
            $0.bundleIdentifier == "com.obsproject.obs-studio" || $0.localizedName == "OBS" || $0.localizedName == "OBS Studio"
        })
    }

    /// OBS running or not; seen opening (not already open when the panel started): a "no answer" in the next seconds is OBS starting up.
    private func setObsRunning(_ running: Bool) {
        if running && !obsRunning && desktopRead { obsStartedAt = Date() }
        obsRunning = running
    }

    /// The Visual Sidechain meter line in Setup and in the feedback window ("" hides it).
    private func setMeter(_ text: String) {
        vsStatus = text
        vsLine.stringValue = text
        vsLine.isHidden = text.isEmpty
        hud?.setMeter(text)
    }

    private func label(_ text: String, small: Bool = false) -> NSTextField {
        let value = NSTextField(wrappingLabelWithString: text)
        value.font = .systemFont(ofSize: small ? 11.5 : 13)
        value.textColor = small ? .secondaryLabelColor : .labelColor
        value.maximumNumberOfLines = 0
        value.setContentCompressionResistancePriority(.required, for: .vertical)
        return value
    }
    private func formLabel(_ text: String, for control: NSControl) -> NSTextField {
        let title = label(text)
        control.setAccessibilityLabel(text)
        control.setAccessibilityTitleUIElement(title)
        return title
    }
    private func button(_ text: String, _ action: Selector) -> NSButton { NSButton(title: text, target: self, action: action) }
    private func horizontal(_ views: [NSView]) -> NSStackView {
        let row = NSStackView(views: views); row.orientation = .horizontal; row.spacing = 12; row.alignment = .centerY; return row
    }
    private func column() -> NSStackView {
        let stack = NSStackView(); stack.orientation = .vertical; stack.alignment = .leading; stack.spacing = 10; return stack
    }
    /// A numbered step's title, one size up, with a hairline above it unless it is the page's first.
    private func heading(_ title: String, in stack: NSStackView) {
        divider(in: stack)
        let text = label(title); text.font = .boldSystemFont(ofSize: 15); text.textColor = inkColor; stack.addArrangedSubview(text)
        stack.setCustomSpacing(6, after: text)
    }
    /// The same room above every step and section: 16 above the line, 10 below it, whatever is open above.
    private func divider(in stack: NSStackView) {
        if titledStacks.insert(ObjectIdentifier(stack)).inserted { return }
        // The extra room sits on the line itself (6 + the stack's 10): spacing after a hidden view, such as a closed
        // fold, would be dropped.
        let holder = NSView(); holder.translatesAutoresizingMaskIntoConstraints = false
        let line = NSBox(); line.boxType = .separator; line.translatesAutoresizingMaskIntoConstraints = false
        holder.addSubview(line)
        NSLayoutConstraint.activate([
            line.leadingAnchor.constraint(equalTo: holder.leadingAnchor), line.trailingAnchor.constraint(equalTo: holder.trailingAnchor),
            line.bottomAnchor.constraint(equalTo: holder.bottomAnchor), line.topAnchor.constraint(equalTo: holder.topAnchor, constant: 6)
        ])
        stack.addArrangedSubview(holder); holder.widthAnchor.constraint(equalTo: stack.widthAnchor).isActive = true
        stack.setCustomSpacing(10, after: holder)
    }
    /// A part of a step (the TourBox in step 2): ink, not blue, since blue means something to click.
    private func subheading(_ title: String, in stack: NSStackView) {
        let text = label(title); text.font = .boldSystemFont(ofSize: 13); text.textColor = inkColor; stack.addArrangedSubview(text)
    }
    private func paragraph(_ text: String, in stack: NSStackView) {
        let field = label(text); field.textColor = hintColor
        stack.addArrangedSubview(field); field.widthAnchor.constraint(equalTo: stack.widthAnchor).isActive = true
    }
    private func addTab(_ tabs: NSTabView, _ name: String, _ content: NSView) {
        let item = NSTabViewItem(identifier: name); item.label = name; item.view = content; tabs.addTabViewItem(item)
    }
    @objc private func tabSwitched(_ sender: NSSegmentedControl) { selectTab(sender.selectedSegment) }
    /// A button whose tag is the page (Setup's "Assignments" button).
    @objc private func selectTabButton(_ sender: NSButton) { selectTab(sender.tag) }
    private func selectTab(_ index: Int) {
        tabs.selectTabViewItem(at: index); tabSwitch.selectedSegment = index
        // An old list is read again on the way to a page, as on Windows when Assignments opens (hand test 2026-11-17).
        if host.running && obsConnected && Date().timeIntervalSince(catalogAt) > 10 { performScan(silentIfOffline: true, listsOnly: true) }
    }
    private func scrolling(_ stack: NSStackView) -> NSScrollView {
        let scroll = NSScrollView(); scroll.hasVerticalScroller = true; scroll.drawsBackground = true; scroll.backgroundColor = panelColor
        let document = FlippedDocument(); document.translatesAutoresizingMaskIntoConstraints = false; scroll.documentView = document
        stack.translatesAutoresizingMaskIntoConstraints = false; document.addSubview(stack)
        NSLayoutConstraint.activate([
            document.widthAnchor.constraint(equalTo: scroll.contentView.widthAnchor),
            stack.leadingAnchor.constraint(equalTo: document.leadingAnchor, constant: 16),
            stack.trailingAnchor.constraint(equalTo: document.trailingAnchor, constant: -22),
            stack.topAnchor.constraint(equalTo: document.topAnchor, constant: 14),
            stack.bottomAnchor.constraint(equalTo: document.bottomAnchor, constant: -20)
        ])
        return scroll
    }

    /// Starts a folded part under what was just added: with a title an optional section, without one a step's Details.
    private func fold(_ id: String, title: String, showTitle: Bool = false, in stack: NSStackView) -> SetupFold {
        let part = SetupFold(id: id, section: showTitle, accessibilityTitle: title)
        if showTitle {
            divider(in: stack)
            let text = NSTextField(labelWithString: title)
            text.font = .boldSystemFont(ofSize: 15); text.textColor = inkColor
            text.lineBreakMode = .byTruncatingTail
            text.setContentCompressionResistancePriority(.defaultLow, for: .horizontal)
            stack.addArrangedSubview(horizontal([text, part.summary, part.link]))
        } else {
            stack.addArrangedSubview(part.link)
        }
        stack.addArrangedSubview(part.content)
        part.content.widthAnchor.constraint(equalTo: stack.widthAnchor).isActive = true
        part.toggled = { [weak self] in
            guard let self, !self.previewMode else { return }
            UserDefaults.standard.set(Readiness.foldsToRemember(self.folds.map { ($0.id, $0.byUser) }), forKey: "fadester.openFolds")
        }
        if !previewMode && openFolds.contains(id) { part.set(true); part.byUser = true }
        folds.append(part)
        return part
    }
    /// A light asks for something inside a closed part: open it, once per problem.
    private func call(_ part: SetupFold?, needed: Bool) {
        guard let part else { return }
        if Readiness.opensFold(needed: needed, called: part.called, open: part.open) { part.set(true) }
        part.called = needed
    }

    private func setup() -> NSView {
        let stack = column()
        diagramView.onAction = { [weak self] action in self?.handleDiagramAction(action) }
        // The connection picture helps until OBS has connected once; after that it folds away (Show brings it back).
        let diagramPart = fold("diagram", title: L("macDiagramTitle"), showTitle: true, in: stack)
        diagramFold = diagramPart
        diagramPart.content.addArrangedSubview(diagramView)
        diagramView.widthAnchor.constraint(equalTo: diagramPart.content.widthAnchor).isActive = true
        if !diagramPart.byUser { diagramPart.set(previewMode || !UserDefaults.standard.bool(forKey: "fadester.obsSeen")) }

        // Each step is one sentence and its button; the port and password OBS already gave, the long explanations and
        // the two optional sections are folded away until asked for, or until a light needs them (U3-05, as on Windows).
        heading(L("connectTitle"), in: stack)
        paragraph(L("connectShort"), in: stack)
        scanButton = button(L("discover"), #selector(scan))
        stack.addArrangedSubview(horizontal([scanButton, button(L("macKeyboardAndSetupHelp"), #selector(openMacSetupHelp))]))
        snapshot.font = .boldSystemFont(ofSize: 12.5)
        snapshot.textColor = inkColor
        stack.addArrangedSubview(snapshot)
        snapshot.widthAnchor.constraint(equalTo: stack.widthAnchor).isActive = true
        vsLine.font = .systemFont(ofSize: 12.5, weight: .medium)
        vsLine.textColor = accentTextColor
        vsLine.stringValue = vsStatus
        vsLine.isHidden = vsStatus.isEmpty
        stack.addArrangedSubview(vsLine)
        let obsPart = fold("obs", title: L("connectTitle"), in: stack)
        obsFold = obsPart
        paragraph(L("connectHint"), in: obsPart.content)
        port.widthAnchor.constraint(equalToConstant: 86).isActive = true
        password.widthAnchor.constraint(equalToConstant: 220).isActive = true
        password.placeholderString = L(paths.edition.keepsPassword ? "macPasswordPlaceholderStore" : "macPasswordPlaceholder")
        obsPart.content.addArrangedSubview(horizontal([formLabel(L("port"), for: port), port, formLabel(L("password"), for: password), password]))
        edits += [port, password]
        if paths.edition.readsObsFiles {
            paragraph(L("macPasswordHint"), in: obsPart.content)
        } else {
            // The sandbox keeps OBS's settings file out of reach: the person types the password (kept in the Keychain)
            // or chooses OBS's settings folder once, and the password and port are read from it (ObsAccess).
            paragraph(L("macPasswordHintStore"), in: obsPart.content)
            let choose = button(L("macChooseObsFolder"), #selector(chooseObsFolder))
            edits.append(choose)
            obsPart.content.addArrangedSubview(choose)
            obsFolderLine.font = .systemFont(ofSize: 12)
            obsFolderLine.textColor = .secondaryLabelColor
            obsPart.content.addArrangedSubview(obsFolderLine)
            obsFolderLine.widthAnchor.constraint(equalTo: obsPart.content.widthAnchor).isActive = true
            showObsFolder()
        }
        // The store edition installs nothing beside itself: one secondary link to the Fadester Suite download, which
        // has the OBS plugins (Midi Fadester carries its T-bar) and the Stream Deck plugin.
        if !paths.edition.usesAccessibility {
            paragraph(L("macGetPluginsInfo"), in: stack)
            stack.addArrangedSubview(button(L("macGetPlugins"), #selector(getPlugins)))
        }

        heading(L("controllerTitle"), in: stack)
        stepTwo = stack.arrangedSubviews.last
        subheading(L("macPresetTitle"), in: stack)
        // One button, named as on Windows (U3-23): it saves the preset to Downloads without a question, copies its
        // path, opens TourBox Console and shows where to click there.
        savePresetStepButton = button(L("openPreset"), #selector(saveAndGuidePreset))
        savePresetStepButton.bezelStyle = .rounded
        savePresetStepButton.bezelColor = accentColor
        let showGuideBtn = button(L("btnShowWhere"), #selector(showImportGuide))
        stack.addArrangedSubview(horizontal([savePresetStepButton, showGuideBtn]))
        if LocalFiles.presetSyncState(bundledHash: bundledPresetHash, savedHash: savedPresetHash) == .updateAvailable {
            importNote.stringValue = L("macPresetUpdated", L("openPreset"))
            importNote.isHidden = false
        } else {
            importNote.isHidden = true
        }
        importNote.font = .systemFont(ofSize: 12, weight: .medium)
        importNote.textColor = accentTextColor
        stack.addArrangedSubview(importNote)
        importNote.widthAnchor.constraint(equalTo: stack.widthAnchor).isActive = true
        let presetPart = fold("tourbox", title: L("macPresetTitle"), in: stack)
        presetSteps.stringValue = Readiness.importSteps(saved: lastSavedPreset)
        presetPart.content.addArrangedSubview(presetSteps)
        presetSteps.widthAnchor.constraint(equalTo: presetPart.content.widthAnchor).isActive = true
        let downloadConsoleBtn = button(L("macDownloadConsole"), #selector(downloadTourBoxConsole))
        let presetSquareBtn = button(L("macPresetSquare"), #selector(openPresetSquare))
        presetPart.content.addArrangedSubview(horizontal([label(L("macTourBoxInfo"), small: true), downloadConsoleBtn, presetSquareBtn]))

        // Stream Deck, OpenDeck or MIDI: each works through its own plugin, so each is a Fadester Help picture over its name,
        // both opening where to get that plugin (Readiness.deviceUrl; owner request 2026-12-19, as on Windows).
        subheading(L("otherTitle"), in: stack)
        paragraph(L("otherHint"), in: stack)
        let deviceRow = horizontal(Readiness.deviceIds.map { deviceTile($0) }); deviceRow.alignment = .top; deviceRow.spacing = 12
        stack.addArrangedSubview(deviceRow)

        // Accessibility: only the edition with the native T-bar helper asks for it (the store edition has neither).
        if paths.edition.usesAccessibility {
            subheading(L("macAxTitle"), in: stack)
            paragraph(L("macAxHint"), in: stack)
            grantAxButton = button(L("macAxGrant"), #selector(grantAccessibility))
            grantAxButton.bezelStyle = .rounded
            axStatusLabel.font = .systemFont(ofSize: 12, weight: .semibold)
            stack.addArrangedSubview(horizontal([grantAxButton, button(L("macNativeHelper"), #selector(permission)), axStatusLabel]))
        }

        heading(L("cueTitle"), in: stack)
        paragraph(L("macCueShort"), in: stack)
        let cuePart = fold("cue", title: L("cueTitle"), in: stack)
        paragraph(L(paths.edition.usesAccessibility ? "macCueHint" : "macCueHintStore"), in: cuePart.content)
        // Assign your inputs is one sentence here, with the button that opens its tab.
        paragraph(L("inputsHint"), in: stack)
        let toAssignments = button(L("assignments"), #selector(selectTabButton(_:)))
        toAssignments.tag = 1
        stack.addArrangedSubview(toAssignments)

        // The optional sections, in the order of the Windows panel: Whole mix, VJster. Each is one line until opened.
        let mixPart = fold("mix", title: L("mixTitle"), showTitle: true, in: stack)
        mixFold = mixPart
        mixPart.content.addArrangedSubview(mix); edits.append(mix)
        paragraph(L("mixHint"), in: mixPart.content)
        mixPart.content.addArrangedSubview(mixOnly); edits.append(mixOnly)
        number(L("mixStep"), key: "mixStepDb", in: mixPart.content)
        number(L("mixFade"), key: "mixFadeMs", in: mixPart.content)

        let vjPart = fold("vjster", title: L("vjsterTitle"), showTitle: true, in: stack)
        vjFold = vjPart
        // Add VJster to Chrome, right under the title and outside the fold, so it shows whether the section is open or closed
        // (owner decision 2026-11-30, as on Windows). It opens the Chrome Web Store page; refreshIndicators hides it while VJster is connected.
        let storeLink = NSButton(title: "", target: self, action: #selector(openVjsterStore))
        storeLink.isBordered = false
        storeLink.attributedTitle = NSAttributedString(string: L("vjsterStoreLink"), attributes: [.foregroundColor: accentTextColor, .font: NSFont.systemFont(ofSize: 13), .underlineStyle: NSUnderlineStyle.single.rawValue])
        storeLink.setAccessibilityLabel(L("vjsterStoreLink"))
        storeLink.toolTip = Readiness.vjsterStoreUrl
        let storeRow = horizontal([label(L("vjsterStoreLead")), storeLink]); storeRow.spacing = 6
        if let at = stack.arrangedSubviews.firstIndex(of: vjPart.content) { stack.insertArrangedSubview(storeRow, at: at) } else { stack.addArrangedSubview(storeRow) }
        vjsterStoreRow = storeRow
        let vjStack = vjPart.content
        vjsterPort.widthAnchor.constraint(equalToConstant: 86).isActive = true
        vjsterTarget.widthAnchor.constraint(greaterThanOrEqualToConstant: 205).isActive = true
        vjsterTarget.removeAllItems()
        for (titleText, code) in [(L("vjsterTargetBoth"), "both"), (L("vjsterTargetBrowser"), "browser"), (L("vjsterTargetObs"), "obs")] {
            vjsterTarget.addItem(withTitle: titleText); vjsterTarget.lastItem?.representedObject = code
        }
        vjStack.addArrangedSubview(vjster)
        vjStack.addArrangedSubview(horizontal([formLabel(L("vjsterPort"), for: vjsterPort), vjsterPort,
                                              formLabel(L("vjsterTarget"), for: vjsterTarget), vjsterTarget]))
        vjsterExtensionId.widthAnchor.constraint(equalToConstant: 300).isActive = true
        vjsterExtensionId.placeholderString = L("macExtensionPlaceholder")
        vjStack.addArrangedSubview(horizontal([formLabel(L("vjsterExtensionId"), for: vjsterExtensionId), vjsterExtensionId]))
        vjsterVideo.widthAnchor.constraint(equalToConstant: 300).isActive = true
        vjsterVideo.placeholderString = L("macVideoPlaceholder")
        copyObsUrlButton = button(L("copyObsUrl"), #selector(copyObsUrl))
        vjStack.addArrangedSubview(horizontal([formLabel(L("vjsterVideo"), for: vjsterVideo), vjsterVideo, copyObsUrlButton]))
        edits += [vjster, vjsterPort, vjsterTarget, vjsterExtensionId]
        paragraph(L("macVjsterHint"), in: vjStack)
        vjsterTarget.target = self; vjsterTarget.action = #selector(vjsterToggled)
        return scrolling(stack)
    }

    private func choice(_ title: String, key: String, in stack: NSStackView) {
        let popup = NSPopUpButton(frame: .zero, pullsDown: false)
        popup.widthAnchor.constraint(greaterThanOrEqualToConstant: 340).isActive = true
        let text = formLabel(title, for: popup); text.widthAnchor.constraint(equalToConstant: 195).isActive = true
        choices[key] = popup; edits.append(popup); stack.addArrangedSubview(horizontal([text, popup]))
        if key == "overlayScene" { popup.target = self; popup.action = #selector(overlayChanged) }
        else if key == "layer1Scene" { popup.target = self; popup.action = #selector(layer1Changed) }
        else if key == "layer2Scene" { popup.target = self; popup.action = #selector(layer2Changed) }
    }
    private func number(_ title: String, key: String, in stack: NSStackView) {
        let field = NSTextField(string: ""); field.widthAnchor.constraint(equalToConstant: 105).isActive = true
        let text = formLabel(title, for: field); text.widthAnchor.constraint(equalToConstant: 195).isActive = true
        fields[key] = field; fieldTitles[key] = title; edits.append(field); stack.addArrangedSubview(horizontal([text, field]))
    }

    private func assignments() -> NSView {
        let stack = column()
        heading(L("assignTitle"), in: stack)
        paragraph(L("assignHint"), in: stack)
        for key in ["musicInput", "contentInput", "micInput", "mediaInput", "overlayScene", "overlaySource"] { choice(L(key), key: key, in: stack) }
        for (index, direction) in ["up", "right", "down", "left"].enumerated() {
            choice(L("anchorField", index + 1, L(direction)), key: "anchor\(index)", in: stack)
        }
        firstFourButton = button(L("assignFirstFour"), #selector(assignFirstFour))
        stack.addArrangedSubview(firstFourButton); edits.append(firstFourButton)

        heading(L("layersTitle"), in: stack)
        paragraph(L("layersHint"), in: stack)
        for key in ["layer1Scene", "layer1Source", "layer2Scene", "layer2Source"] { choice(L(key), key: key, in: stack) }

        heading(L("adjust"), in: stack)
        for (name, key) in [
            ("musicStep", "volumeStepDb"),
            ("duckCeiling", "duckDb"),
            ("fadeTicks", "ticks"),
            ("timingStep", "transitionStepMs"),
            ("opacityStep", "opacityPct")
        ] { number(L(name), key: key, in: stack) }
        paragraph(L("adjustHint"), in: stack)
        return scrolling(stack)
    }

    private func controlMapPage() -> NSView {
        let scroll = NSScrollView()
        scroll.hasVerticalScroller = true
        scroll.hasHorizontalScroller = false
        mapTable.usesAlternatingRowBackgroundColors = true
        mapTable.rowHeight = 30
        mapTable.intercellSpacing = NSSize(width: 8, height: 2)
        mapTable.selectionHighlightStyle = .regular
        mapTable.setAccessibilityLabel(L("controlMap"))
        let iconCol = NSTableColumn(identifier: NSUserInterfaceItemIdentifier("icon"))
        iconCol.title = ""; iconCol.width = 32; iconCol.minWidth = 32; iconCol.maxWidth = 32
        let ctlCol = NSTableColumn(identifier: NSUserInterfaceItemIdentifier("control"))
        ctlCol.title = L("control"); ctlCol.width = 185; ctlCol.minWidth = 120
        let gesCol = NSTableColumn(identifier: NSUserInterfaceItemIdentifier("gesture"))
        gesCol.title = L("gesture"); gesCol.width = 155; gesCol.minWidth = 100
        let actCol = NSTableColumn(identifier: NSUserInterfaceItemIdentifier("action"))
        actCol.title = L("action"); actCol.width = 430; actCol.minWidth = 200
        for col in [iconCol, ctlCol, gesCol, actCol] { mapTable.addTableColumn(col) }
        mapTable.dataSource = self
        mapTable.delegate = self
        scroll.documentView = mapTable
        return scroll
    }

    func numberOfRows(in tableView: NSTableView) -> Int { mapRows.count }

    func tableView(_ tableView: NSTableView, viewFor tableColumn: NSTableColumn?, row: Int) -> NSView? {
        guard row >= 0 && row < mapRows.count, let id = tableColumn?.identifier.rawValue else { return nil }
        let entry = mapRows[row]
        if id == "icon" {
            let holder = NSView(frame: NSRect(x: 0, y: 0, width: 32, height: 30))
            if let image = glyph(for: entry.category) {
                let iv = NSImageView(image: image)
                iv.imageScaling = .scaleProportionallyUpOrDown
                iv.frame = NSRect(x: 4, y: 3, width: 24, height: 24)
                holder.addSubview(iv)
            }
            return holder
        }
        let textValue: String
        switch id {
        case "control": textValue = entry.control
        case "gesture": textValue = entry.gesture
        default: textValue = entry.action
        }
        let cell = NSTableCellView(frame: NSRect(x: 0, y: 0, width: 200, height: 30))
        let field = NSTextField(labelWithString: textValue)
        field.font = id == "control" ? .systemFont(ofSize: 12.5, weight: .medium) : .systemFont(ofSize: 12.5)
        field.lineBreakMode = .byTruncatingTail
        field.translatesAutoresizingMaskIntoConstraints = false
        cell.addSubview(field)
        NSLayoutConstraint.activate([
            field.leadingAnchor.constraint(equalTo: cell.leadingAnchor, constant: 2),
            field.trailingAnchor.constraint(equalTo: cell.trailingAnchor, constant: -4),
            field.centerYAnchor.constraint(equalTo: cell.centerYAnchor)
        ])
        return cell
    }

    private func glyph(for category: String) -> NSImage? {
        if let cached = glyphs[category] { return cached }
        let file = paths.icons.appendingPathComponent(category + ".png")
        guard let image = NSImage(contentsOf: file) else { return nil }
        glyphs[category] = image
        return image
    }

    private func readControlMap() {
        // The action names in the panel's language: build.sh bundles each language's map.json, as the Windows panel has them.
        let localized = paths.resources.appendingPathComponent("presets/\(PanelText.locale)/map.json")
        let file = PanelText.locale != "en" && FileManager.default.fileExists(atPath: localized.path) ? localized : paths.map
        guard FileManager.default.fileExists(atPath: file.path) else { return }
        do {
            mapRows = try ControlMapRow.load(data: Data(contentsOf: file))
            mapTable.reloadData()
        } catch {
            note(L("mapUnreadable"))
        }
    }

    private func activityPage() -> NSView {
        let scroll = NSScrollView(); scroll.hasVerticalScroller = true; scroll.hasHorizontalScroller = false
        activity.isEditable = false; activity.isSelectable = true; activity.font = .monospacedSystemFont(ofSize: 12, weight: .regular)
        activity.setAccessibilityLabel(L("activity"))
        activity.textColor = .labelColor; activity.backgroundColor = activityBackColor
        activity.textContainerInset = NSSize(width: 14, height: 14); activity.isVerticallyResizable = true; activity.isHorizontallyResizable = false
        activity.autoresizingMask = [.width]; activity.textContainer?.widthTracksTextView = true
        scroll.documentView = activity; return scroll
    }

    private func loadFields() {
        port.stringValue = String(settings.port); mix.state = settings.mixEnabled ? .on : .off
        mixOnly.state = settings.mixEnabled && settings.mixOnly ? .on : .off
        vjster.state = settings.vjsterEnabled ? .on : .off; vjsterPort.stringValue = String(settings.vjsterPort)
        vjsterExtensionId.stringValue = settings.vjsterExtensionId
        if let item = vjsterTarget.itemArray.first(where: { $0.representedObject as? String == settings.vjsterTarget }) { vjsterTarget.select(item) }
        let values: [String: Double] = [
            "volumeStepDb": settings.volumeStepDb,
            "duckDb": settings.duckDb,
            "ticks": 1 / settings.faderStep,
            "transitionStepMs": Double(settings.transitionStepMs),
            "mixStepDb": settings.mixStepDb,
            "mixFadeMs": Double(settings.mixFadeMs),
            "opacityPct": settings.opacityStep * 100
        ]
        for (key, value) in values { fields[key]?.stringValue = String(format: "%g", value) }
    }

    private func selected(_ key: String) -> String { choices[key]?.selectedItem?.representedObject as? String ?? "" }

    private func fill(_ key: String, _ values: [String], keep: String) {
        guard let popup = choices[key] else { return }
        popup.removeAllItems()
        popup.addItem(withTitle: L("macUnassigned")); popup.lastItem?.representedObject = ""
        for value in Array(Set(values)).sorted() { popup.addItem(withTitle: value); popup.lastItem?.representedObject = value }
        if !keep.isEmpty && !values.contains(keep) { popup.addItem(withTitle: L("macUnavailable", keep)); popup.lastItem?.representedObject = keep }
        if let item = popup.itemArray.first(where: { $0.representedObject as? String == keep }) { popup.select(item) }
    }

    private func fillChoices(preserveEdits: Bool = false) {
        func keep(_ key: String, _ saved: String) -> String { preserveEdits ? selected(key) : saved }
        for (key, value) in [("musicInput", settings.musicInput), ("contentInput", settings.contentInput), ("micInput", settings.micInput)] {
            fill(key, catalog.audio, keep: keep(key, value))
        }
        fill("mediaInput", catalog.media, keep: keep("mediaInput", settings.mediaInput))
        let ovScene = keep("overlayScene", settings.overlayScene), ovSource = keep("overlaySource", settings.overlaySource)
        fill("overlayScene", catalog.scenes, keep: ovScene)
        fill("overlaySource", catalog.items[ovScene] ?? [], keep: ovSource)
        let l1Scene = keep("layer1Scene", settings.layer1Scene), l1Source = keep("layer1Source", settings.layer1Source)
        fill("layer1Scene", catalog.scenes, keep: l1Scene)
        fill("layer1Source", catalog.items[l1Scene] ?? [], keep: l1Source)
        let l2Scene = keep("layer2Scene", settings.layer2Scene), l2Source = keep("layer2Source", settings.layer2Source)
        fill("layer2Scene", catalog.scenes, keep: l2Scene)
        fill("layer2Source", catalog.items[l2Scene] ?? [], keep: l2Source)
        for index in 0..<4 { fill("anchor\(index)", catalog.scenes, keep: keep("anchor\(index)", settings.anchors[index])) }
    }

    @objc private func overlayChanged() { fill("overlaySource", catalog.items[selected("overlayScene")] ?? [], keep: "") }
    @objc private func layer1Changed() { fill("layer1Source", catalog.items[selected("layer1Scene")] ?? [], keep: "") }
    @objc private func layer2Changed() { fill("layer2Source", catalog.items[selected("layer2Scene")] ?? [], keep: "") }
    @objc private func vjsterToggled() { refreshIndicators() }
    /// Applies at once and is kept for the next start (Main applies it before the window opens).
    @objc private func appearanceChosen() {
        guard !previewMode,
              let raw = appearancePopup.selectedItem?.representedObject as? String,
              let choice = AppearanceChoice(rawValue: raw) else { return }
        UserDefaults.standard.set(choice.rawValue, forKey: AppearanceChoice.key)
        choice.apply()
    }

    /// Ticked or cleared by the user. The app registers itself as a login item (no helper, no entitlement); when macOS
    /// wants the user's approval, say so and open Login Items.
    @objc private func openAtLoginToggled() {
        guard #available(macOS 13.0, *), !previewMode else { return }
        let service = SMAppService.mainApp
        let wanted = openAtLogin.state == .on
        do {
            if wanted { try service.register() } else { try service.unregister() }
        } catch {
            let message = L("signInFailed", error.localizedDescription)
            setStatus(message); note(message)
        }
        if wanted && service.status == .requiresApproval {
            setStatus(L("macLoginApprove")); note(L("macLoginApprove"))
            SMAppService.openSystemSettingsLoginItems()
        }
        openAtLogin.state = service.status == .enabled ? .on : .off
    }
    @objc private func mixToggled() {
        if mix.state != .on { mixOnly.state = .off }
        updateEnabled()
    }
    @objc private func mixOnlyToggled() { refreshIndicators() }
    /// Stream Deck-only mode: chosen, and possible (it needs All OBS mixer inputs).
    private var mixOnlyChosen: Bool { mix.state == .on && mixOnly.state == .on }

    @objc private func assignFirstFour() {
        guard !catalog.scenes.isEmpty else {
            let msg = L("discoverFirst")
            setStatus(msg); note(msg); return
        }
        for index in 0..<4 {
            let target = index < catalog.scenes.count ? catalog.scenes[index] : ""
            if let popup = choices["anchor\(index)"], let item = popup.itemArray.first(where: { $0.representedObject as? String == target }) {
                popup.select(item)
            }
        }
        let msg = L("assignPreviewed")
        setStatus(msg); note(msg)
    }

    private func current() throws -> Settings {
        var result = settings
        guard let value = Int(port.stringValue.trimmingCharacters(in: .whitespaces)) else { throw PanelFailure.message(L("macErrPort")) }; result.port = value
        if result.portAuto && value != (filledPort ?? settings.port) { result.portAuto = false }
        guard let vjPort = Int(vjsterPort.stringValue.trimmingCharacters(in: .whitespaces)) else { throw PanelFailure.message(L("macErrVjPort")) }; result.vjsterPort = vjPort
        result.vjsterEnabled = vjster.state == .on
        result.vjsterTarget = vjsterTarget.selectedItem?.representedObject as? String ?? "both"
        result.vjsterExtensionId = vjsterExtensionId.stringValue.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
        if result.vjsterObsToken.isEmpty { result.vjsterObsToken = Settings.newObsToken() }
        result.musicInput = selected("musicInput"); result.contentInput = selected("contentInput"); result.micInput = selected("micInput"); result.mediaInput = selected("mediaInput")
        result.overlayScene = selected("overlayScene"); result.overlaySource = selected("overlaySource")
        result.layer1Scene = selected("layer1Scene"); result.layer1Source = selected("layer1Source")
        result.layer2Scene = selected("layer2Scene"); result.layer2Source = selected("layer2Source")
        result.anchors = (0..<4).map { selected("anchor\($0)") }
        func number(_ key: String) throws -> Double {
            guard let text = fields[key]?.stringValue, let value = Double(text.trimmingCharacters(in: .whitespaces)), value.isFinite else { throw PanelFailure.message(L("macErrNumber", fieldTitles[key] ?? "")) }; return value
        }
        result.volumeStepDb = try number("volumeStepDb"); result.duckDb = try number("duckDb")
        let ticks = try number("ticks"); guard (1...1000).contains(ticks) else { throw PanelFailure.message(L("macErrTicks")) }; result.faderStep = 1 / ticks
        let opacityPct = try number("opacityPct"); guard (1...50).contains(opacityPct) else { throw PanelFailure.message(L("macErrOpacity")) }; result.opacityStep = opacityPct / 100.0
        let timing = try number("transitionStepMs"), duration = try number("mixFadeMs")
        guard timing.rounded() == timing, (1...5000).contains(timing), duration.rounded() == duration, (0...10000).contains(duration) else { throw PanelFailure.message(L("macErrTiming")) }
        result.transitionStepMs = Int(timing); result.mixFadeMs = Int(duration); result.mixStepDb = try number("mixStepDb"); result.mixEnabled = mix.state == .on
        result.mixOnly = mixOnlyChosen
        try result.validate(); return result
    }

    private func refreshIndicators() {
        let controlsOn = host.running
        let canAct = !scanning && !invalidSettings && !previewMode
        let consoleReady = tourboxConsoleInstalled || tourboxConsoleRunning
        let onlyMix = mixOnlyChosen
        // Stream Deck-only mode serves OBS's mixer and needs no Studio Mode: its light does not ask for it.
        // One OBS state for the light, the fields and the header (applyHeadline below), on every update (finding 22).
        let problemShown = shownProblem()
        let obsState = Readiness.obs(connected: obsConnected, running: obsRunning, problem: problemShown, studioOff: studioOff && !onlyMix, controlsOn: controlsOn)
        // Stream Deck-only mode needs no Accessibility: it moves no T-bar.
        let axReady = axTrusted || onlyMix
        // TourBox used on this Mac: Console found, Console holding presets, or the preset saved for import here. A key the
        // TourBox sends cannot be told from the same key typed, so keys are not a sign; nothing assumes a TourBox.
        // Console's factory presets left after an uninstall do not count: only the Fadester preset in Console does.
        let tourBoxUsed = tourBoxUsedHere
        let tbState = Readiness.tourBox(consoleRunning: tourboxConsoleRunning, consoleInstalled: consoleReady, mixOnly: onlyMix, oldPreset: presetState == .old, noPreset: presetState == .none, used: tourBoxUsed)
        let vjEnabled = vjster.state == .on
        let vjState = Readiness.vjster(enabled: vjEnabled, controlsOn: controlsOn, connectedPeers: vjsterPeers.count, portBusy: vjsterPortBusy, mixOnly: onlyMix, usedBefore: vjsterUsed, onDeck: vjsterOnDeck)
        let ctlState = Readiness.controls(running: controlsOn, armed: host.isArmed, axTrusted: axReady, obsConnected: obsConnected)

        let syncState: PresetSyncState = lastSavedPreset != nil
            ? .current
            : (bundledPresetHash.isEmpty ? .neverSaved : LocalFiles.presetSyncState(bundledHash: bundledPresetHash, savedHash: savedPresetHash))
        obsLight.display(obsState, enabled: !scanning)
        // The Controller light: every controller in one place (TourBox, a MIDI controller, Stream Deck, OpenDeck), as on Windows.
        // Midi Fadester's word holds only while OBS answers: with OBS gone nothing more is said, so it is forgotten.
        tourboxLight.display(Readiness.controller(tourBox: tbState, plugins: controlsOn && obsConnected ? plugins : PluginControllers(), midiEver: midiEver), enabled: true)
        vjsterLight.display(vjState, enabled: true)
        vjsterStoreRow?.isHidden = !Readiness.showsVjsterStore(peers: vjsterPeers)
        // Its Stop is unavailable while a stop or Quit waits (agy QA round 4, finding 5).
        let stopping = controlsOn && (terminating || host.isStopping)
        controlsLight.display(ctlState, enabled: !stopping && (controlsOn || !axReady || canAct))
        mixOnly.isEnabled = mix.state == .on && !controlsOn && !scanning
        mixFold?.summary.stringValue = Readiness.mixSummary(on: mix.state == .on, only: onlyMix)
        vjFold?.summary.stringValue = Readiness.vjsterSummary(on: vjEnabled, target: vjsterTarget.titleOfSelectedItem ?? "",
                                                              port: Int(vjsterPort.stringValue.trimmingCharacters(in: .whitespaces)) ?? settings.vjsterPort)
        // The port and password are needed when OBS runs and refuses the sign-in or does not answer; VJster's fields when its light is amber or red.
        call(obsFold, needed: Readiness.needsObsFields(connected: obsConnected, running: obsRunning, problem: problemShown))
        call(vjFold, needed: vjState.lamp == .amber || vjState.lamp == .red)
        grantAxButton?.bezelColor = axTrusted ? nil : accentColor
        axStatusLabel.stringValue = axTrusted ? L("macAxGranted") : L("macAxNeeded")
        axStatusLabel.textColor = axTrusted ? grantedColor : reminderFgColor
        importGuideWindow?.update(savedPreset: lastSavedPreset, consoleInstalled: consoleReady)
        presetSteps.stringValue = Readiness.importSteps(saved: lastSavedPreset)

        let parsedVjPort = Int(vjsterPort.stringValue.trimmingCharacters(in: .whitespaces)) ?? settings.vjsterPort
        if obsConnected && !diagramSettled && !previewMode {
            diagramSettled = true; UserDefaults.standard.set(true, forKey: "fadester.obsSeen")
            if let part = diagramFold, !part.byUser { part.set(false) }
        }
        diagramView.state = SetupDiagramView.State(
            obsLamp: obsState.lamp,
            obsRunning: obsRunning,
            obsConnected: obsConnected,
            studioOff: studioOff && !onlyMix,
            frontIsObs: frontIsObs,
            obsAction: obsState.action ?? "server",
            tourBoxLamp: tbState.lamp,
            consoleRunning: tourboxConsoleRunning,
            consoleInstalled: consoleReady,
            tourBoxUsed: tourBoxUsed,
            presetSync: syncState,
            vjsterLamp: vjState.lamp,
            vjsterEnabled: vjEnabled,
            vjsterPort: parsedVjPort,
            vjsterConnected: !vjsterPeers.isEmpty,
            vjsterPortBusy: vjsterPortBusy,
            controlsLamp: ctlState.lamp,
            controlsRunning: controlsOn,
            controlsStopping: controlsOn && (terminating || host.isStopping),
            controlsArmed: host.isArmed,
            axTrusted: axReady,
            canStart: canAct
        )

        if let banner = Readiness.banner(controlsOn: controlsOn, obsHidden: obsHidden, consoleRunning: tourboxConsoleRunning, frontIsObs: frontIsObs, axTrusted: axReady, mixOnly: onlyMix,
                                           frontIsChrome: frontIsChrome && vjster.state == .on, obsRunning: obsRunning,
                                           autoSwitch: consoleAutoSwitch, activeFadester: activeFadester) {
            reminderLabel.stringValue = banner.text
            reminderAction.titleText = banner.button
            bannerActionId = banner.action
            reminderCard.isHidden = false
        } else {
            reminderCard.isHidden = true
        }
        applyHeadline()
    }

    /// Compare Console's stored presets with the one this Companion ships, every 5 s (Console writes them when they change), FIX-9.
    private func checkPresetAge() {
        presetCheckAt = Date().addingTimeInterval(5)
        // Nothing in Console's folder changed since the last complete read: nothing is opened or parsed again.
        let stamp = PresetAge.stamp()
        if stamp != presetStamp || (shippedShortcuts?.isEmpty ?? true) {
            // An unreadable shipped preset is read again next time rather than turning the check off for good.
            if shippedShortcuts?.isEmpty ?? true { shippedShortcuts = PresetAge.shipped(paths.localizedPreset) }
            // A preset Console is still writing (or a file it holds) keeps the last answer instead of a false one.
            consoleAutoSwitch = PresetAge.autoSwitch(); activeFadester = PresetAge.activeIsFadester(shipped: shippedShortcuts ?? [])
            if shippedLayout == nil { shippedLayout = PresetAge.layout(PresetAge.unzip(paths.localizedPreset)) }
            let (stored, complete, layouts) = PresetAge.stored()
            guard complete else { return }
            presetState = PresetAge.judge(shipped: shippedShortcuts ?? [], stored: stored, shippedLayout: shippedLayout, layouts: layouts)
            presetStamp = stamp
        }
        // Said once, and only where the TourBox light shows it: Console running and not in Stream Deck-only mode.
        if presetState == .old && !toldOldPreset && tourboxConsoleRunning && !mixOnlyChosen { toldOldPreset = true; note(L("tbOldNote")) }
        if presetState != .old { toldOldPreset = false }
    }

    private func watchDesktop() {
        defer { if !previewMode && Date() >= presetCheckAt { checkPresetAge() } }
        guard !previewMode else { return }
        let wasTrusted = axTrusted
        axTrusted = paths.edition.accessibilityGranted()
        // Accessibility was just granted: the controls start now, as they would have at launch (never after Stop).
        if axTrusted && !wasTrusted { autoStartIfWanted() }
        let apps = NSWorkspace.shared.runningApplications
        let obsApp = apps.first {
            $0.bundleIdentifier == "com.obsproject.obs-studio" || $0.localizedName == "OBS" || $0.localizedName == "OBS Studio"
        }
        let wasObsRunning = obsRunning
        setObsRunning(obsApp != nil)
        obsHidden = obsApp?.isHidden == true
        tourboxConsoleRunning = apps.contains {
            Readiness.isTourBoxConsole(bundleID: $0.bundleIdentifier, localizedName: $0.localizedName)
        }
        tourboxConsoleInstalled = tourboxConsoleRunning
            || FileManager.default.fileExists(atPath: "/Applications/TourBox Console.app")
            || (NSWorkspace.shared.urlForApplication(withBundleIdentifier: "com.tourbox.ui.launch") != nil)
        if let front = NSWorkspace.shared.frontmostApplication {
            frontIsObs = front.bundleIdentifier == "com.obsproject.obs-studio" || front.localizedName == "OBS" || front.localizedName == "OBS Studio"
            frontIsChrome = front.bundleIdentifier == "com.google.Chrome"
        } else {
            frontIsObs = false; frontIsChrome = false
        }
        if obsRunning && !wasObsRunning && !host.running && !obsConnected {
            autoTries = 4
            nextAutoScan = Date().addingTimeInterval(3.5)
        }
        if !obsRunning && !host.running {
            obsConnected = false; studioOff = false; obsProblem = nil; autoTries = 0
            snapshot.stringValue = L("macObsNotRunning")
            if !vsStatus.isEmpty { setMeter("") }
        }
        if obsConnected || host.running { autoTries = 0 }
        if autoTries > 0 && !scanning && !invalidSettings && Date() >= nextAutoScan && (obsProblem == nil || obsProblem == "obs-no-answer") {
            autoTries -= 1
            nextAutoScan = Date().addingTimeInterval(4.5)
            performScan(silentIfOffline: true)
        }
        // Without VJster, or in Stream Deck-only mode, the host ends when OBS goes away and the four tries above are
        // soon used up: while OBS runs and Stop was not pressed, keep looking every 15 s (F-04).
        if obsRunning && !host.running && !obsConnected && autoTries == 0 && !scanning && !invalidSettings && rememberedControls != "off" &&
            (obsProblem == nil || obsProblem == "obs-no-answer") && Date() >= nextSlowScan {
            nextSlowScan = Date().addingTimeInterval(15)
            performScan(silentIfOffline: true)
        }
        // Studio Mode off is on the OBS light: look again now and then, so turning it on in OBS itself clears the light.
        if host.running && obsConnected && studioOff && !mixOnlyChosen && !scanning && Date() >= studioCheckAt {
            if studioChecksLeft > 0 { studioChecksLeft -= 1 }
            // Ten seconds apart for the first twelve looks, then one a minute, so turning Studio Mode on by hand later still clears the light.
            studioCheckAt = Date().addingTimeInterval(studioChecksLeft > 0 ? 10 : 60)
            performScan(silentIfOffline: true, listsOnly: true)
        }
        desktopRead = true
        refreshIndicators()
    }

    private func handleHostLine(_ safeLine: String) {
        vjsterPeers = Readiness.vjsterPeers(after: safeLine, current: vjsterPeers)
        vjsterPortBusy = Readiness.vjsterPortBusy(after: safeLine, current: vjsterPortBusy)
        vjsterOnDeck = Readiness.vjsterOnDeck(after: safeLine, current: vjsterOnDeck)
        // The first video ever connected here: from now on a missing one is worth an amber light.
        if !vjsterPeers.isEmpty && !vjsterUsed { vjsterUsed = true }
        // Preview or the T-bar was used with Studio Mode off: the OBS light says so, with its Turn on button.
        if Readiness.saysStudioOff(safeLine) && !studioOff { studioOff = true; studioChecksLeft = 12; studioCheckAt = Date().addingTimeInterval(10) }
        // The T-bar is unavailable for a reason the panel can explain (the other controls keep working): say it in the
        // status line, in the panel's language, not only as an English line on the Activity tab (F-02).
        if let reason = HostController.tbarReason(safeLine) { setStatus(reason) }
        if safeLine.hasPrefix("T-BAR:") {
            // Not an OBS failure: OBS stays connected and only the T-bar waits.
        } else if safeLine.hasPrefix("OFFLINE:") {
            obsConnected = false
            setMeter("")
            // OBS quit with the controls on: the line comes before the next look at the desktop, so look now (as on Windows).
            lookForObs()
            // Kept as the host says it, also "no answer": with OBS open past its first seconds that is the WebSocket steps on
            // the light and in the header; closed or starting, the one status rule shows Open OBS or waiting instead (finding 22).
            // A T-bar reason (said in the header just above) is not an OBS connection problem.
            if HostController.tbarReason(safeLine) == nil { obsProblem = Readiness.obsProblem(from: safeLine) }
        } else if safeLine.hasPrefix("ERROR:") {
            let problem = Readiness.obsProblem(from: safeLine)
            if problem != "obs-no-answer" || safeLine.localizedCaseInsensitiveContains("WebSocket") {
                obsProblem = problem
            }
        }
        // T-bar lines in the panel's language (PanelText.tbar); everything else as the host said it.
        if let feedback = Readiness.hostFeedback(from: safeLine) {
            setStatus(PanelText.tbar(feedback))
        }
        refreshIndicators()
        note(PanelText.tbar(safeLine))
    }

    /// A layer the host picked by itself (DeskActions.FillLayers), from the line the host writes for the panel alone
    /// (Readiness.pickedLayers; never from Activity text, which also carries video titles), as on Windows: shown on the
    /// Assignments page and saved, so the next start keeps it. The host already uses it.
    private func takePickedLayers(_ picks: [(layer: Int, scene: String, source: String)]) {
        guard !picks.isEmpty else { return }
        for pick in picks {
            if pick.layer == 1 { settings.layer1Scene = pick.scene; settings.layer1Source = pick.source }
            else { settings.layer2Scene = pick.scene; settings.layer2Source = pick.source }
            fill("layer\(pick.layer)Scene", catalog.scenes.contains(pick.scene) ? catalog.scenes : catalog.scenes + [pick.scene], keep: pick.scene)
            let items = catalog.items[pick.scene] ?? []
            fill("layer\(pick.layer)Source", items.contains(pick.source) ? items : items + [pick.source], keep: pick.source)
        }
        do { try LocalFiles.save(settings) } catch { failure(error) }
    }

    private func bringObsToFront() {
        guard !previewMode else { return }
        if let obsApp = NSWorkspace.shared.runningApplications.first(where: {
            $0.bundleIdentifier == "com.obsproject.obs-studio" || $0.localizedName == "OBS" || $0.localizedName == "OBS Studio"
        }) {
            obsApp.unhide()
            obsApp.activate(options: [.activateAllWindows])
            return
        }
        let obsUrl = NSWorkspace.shared.urlForApplication(withBundleIdentifier: "com.obsproject.obs-studio") ?? URL(fileURLWithPath: "/Applications/OBS.app")
        if FileManager.default.fileExists(atPath: obsUrl.path) {
            NSWorkspace.shared.openApplication(at: obsUrl, configuration: .init(), completionHandler: nil)
        } else {
            // The Open OBS click did not work: its reason stays, not "Click Open OBS below" after 8 s.
            setStatus(L("macObsAppMissing"), hold: Readiness.failureHoldSeconds); note(L("macObsAppMissing"))
        }
    }

    private func handleDiagramAction(_ action: String) {
        guard !previewMode else { return }
        switch action {
        case "savePreset": saveAndGuidePreset()
        case "guide": showImportGuide()
        case "scan": scan()
        case "copyObsUrl": copyObsUrl()
        default: handleLightAction(action)
        }
    }

    /// Setup, scrolled so 2 Choose your controller is at the top.
    private func showStepTwo() {
        guard let title = stepTwo else { return }
        tabs.selectTabViewItem(at: 0); tabSwitch.selectedSegment = 0
        guard let clip = title.enclosingScrollView?.contentView else { return }
        let point = title.convert(NSPoint(x: 0, y: -8), to: clip.documentView)
        clip.scroll(to: NSPoint(x: 0, y: max(0, point.y))); title.enclosingScrollView?.reflectScrolledClipView(clip)
    }
    private func handleLightAction(_ action: String) {
        guard !previewMode else { return }
        switch action {
        case "start": rememberControls("on"); start()
        case "stop": if terminating || host.isStopping { return }; rememberControls("off"); stop()
        case "tryAgain":
            rememberControls("on")
            if host.running { return }
            startAfterScan = true
            performScan(silentIfOffline: false)
        case "openObs": bringObsToFront()
        case "openConsole": openTourBoxConsole()
        case "importPreset": saveAndGuidePreset()
        case "downloadConsole": downloadTourBoxConsole()
        case "grantAx": grantAccessibility()
        case "studioOn": turnOnStudio()
        case "studio", "password", "server", "vjsterWait", "vjsterPort":
            openObsShowMe(mode: action)
        default: break
        }
    }

    private func openObsShowMe(mode: String) {
        showMeWindow?.close()
        let canvasMode: ShowMeCanvas.Mode
        let title: String
        let detail: String
        let buttonTitle: String?
        let action: (() -> Void)?
        switch mode {
        case "studio":
            canvasMode = .obsStudio
            title = L("showStudioTitle")
            detail = L("showStudioHint")
            buttonTitle = L("discover")
            action = { [weak self] in self?.scan() }
        case "password":
            canvasMode = .obsPassword
            title = L("showPasswordTitle")
            detail = L("obsBadPassword")
            buttonTitle = L("discover")
            action = { [weak self] in self?.scan() }
        case "vjsterWait":
            canvasMode = .vjsterWait
            title = L("showVjWaitTitle")
            detail = L("showVjWaitHint")
            buttonTitle = L("copyObsUrl")
            action = { [weak self] in self?.copyObsUrl() }
        case "vjsterPort":
            let activePort = Int(vjsterPort.stringValue.trimmingCharacters(in: .whitespaces)) ?? settings.vjsterPort
            canvasMode = .vjsterPort(port: activePort)
            title = L("showVjPortTitle", activePort)
            detail = L("showVjPortHint")
            buttonTitle = nil
            action = nil
        default:
            canvasMode = .obsServer
            title = L("showServerTitle")
            detail = obsProblem == "obs-no-password" ? L("obsNoPassword") : obsProblem == "obs-auth-off" ? L("obsAuthOff") : L("obsNoAnswer")
            buttonTitle = L("discover")
            action = { [weak self] in self?.scan() }
        }
        let win = ObsShowMeWindow(mode: canvasMode, title: title, detail: detail, actionTitle: buttonTitle, onAction: action)
        showMeWindow = win
        win.show(relativeTo: window)
    }

    /// The OBS light's Turn on button: asks OBS to switch Studio Mode on, then reads OBS again. Only on that click.
    private func turnOnStudio() {
        guard !scanning && !previewMode && !invalidSettings else { return }
        let proposedPort = Int(port.stringValue.trimmingCharacters(in: .whitespaces)) ?? settings.port
        let targetPort = host.running ? (startedWith?.port ?? settings.port) : proposedPort
        // As a scan: OBS's own answer says what to fix when no password is saved or typed (ObsDiscovery.authenticate).
        let secret = host.running ? host.launchPassword : pendingObsPassword(port: targetPort)
        let client: ObsDiscovery
        do { client = try ObsDiscovery(port: targetPort) } catch { failure(error); return }
        scanning = true; updateEnabled()
        Task { [weak self] in
            guard let self else { return }
            var turnedOn = false
            do { try await client.turnOnStudioMode(password: secret); turnedOn = true }
            catch { self.failure(error) }
            self.scanning = false
            if turnedOn {
                self.studioOff = false
                let said = L("studioTurnedOn"); self.setStatus(said); self.note(said)
            }
            self.updateEnabled()
            if turnedOn { self.performScan(silentIfOffline: true, listsOnly: self.host.running) }
        }
    }

    private func updateEnabled() {
        // Editing and Save stay open while the controls run: Save hands the new settings to the running host.
        let editable = !scanning
        edits.forEach { $0.isEnabled = editable }
        scanButton?.isEnabled = editable && !invalidSettings && !previewMode
        saveButton?.isEnabled = editable && !invalidSettings && !previewMode
        if host.running {
            primaryButton?.title = L("stop")
            primaryButton?.bezelColor = NSColor(srgbRed: 184 / 255, green: 58 / 255, blue: 52 / 255, alpha: 1)
            // Unavailable while a stop or Quit is under way: a second Stop must not replace Quit's own (agy QA round 3, finding 6).
            primaryButton?.isEnabled = !previewMode && !terminating && !host.isStopping
        } else {
            primaryButton?.title = L("saveStart")
            primaryButton?.bezelColor = accentColor
            primaryButton?.isEnabled = editable && !invalidSettings && !previewMode
        }
        statusToggle?.title = primaryButton?.title ?? L("saveStart")
        statusToggle?.isEnabled = !(host.running && (terminating || host.isStopping))
        refreshIndicators()
    }

    /// The last Activity line, so the same message again becomes one line with a count, as on Windows (ActivityText).
    private var lastNote = "", lastNoteCount = 0, lastNoteRange: NSRange?
    /// Activity lines carry their font and a colour that follows the light or dark appearance (text added without
    /// attributes is black, whatever the window's colour).
    private static let activityAttributes: [NSAttributedString.Key: Any] = [
        .font: NSFont.monospacedSystemFont(ofSize: 12, weight: .regular), .foregroundColor: NSColor.labelColor
    ]

    private func note(_ text: String) {
        rule.noted(text)
        let safe = redact(text, secrets: [password.stringValue, settings.vjsterObsToken])
        let repeated = safe == lastNote && lastNoteRange != nil
        lastNoteCount = repeated ? lastNoteCount + 1 : 1; lastNote = safe
        let shown = lastNoteCount > 1 ? safe + " (×\(lastNoteCount))" : safe
        let line = DateFormatter.localizedString(from: Date(), dateStyle: .none, timeStyle: .medium) + "  " + shown + "\n"
        guard let storage = activity.textStorage else { return }
        if repeated, let range = lastNoteRange, NSMaxRange(range) <= storage.length {
            storage.replaceCharacters(in: range, with: NSAttributedString(string: line, attributes: Self.activityAttributes))
            lastNoteRange = NSRange(location: range.location, length: (line as NSString).length)
        } else {
            lastNoteRange = NSRange(location: storage.length, length: (line as NSString).length)
            storage.append(NSAttributedString(string: line, attributes: Self.activityAttributes))
        }
        if activity.string.count > 60_000 { activity.string = String(activity.string.suffix(45_000)); lastNoteRange = nil }
        activity.scrollToEndOfDocument(nil)
    }

    /// Something that did not work: it keeps the header Readiness.failureHoldSeconds, or until OBS's state changes (Windows Fail).
    private func failure(_ error: Error) {
        let text = (error as? PanelFailure)?.description ?? L("macErrGeneric")
        setStatus(text, hold: Readiness.failureHoldSeconds, announce: true); note(text)
    }

    @objc private func toggleControls() {
        // While a stop or Quit waits nothing is remembered or started: Quit must not save the controls as off.
        if terminating || host.isStopping { return }
        if host.running { rememberControls("off"); stop() } else { rememberControls("on"); start() }
    }

    @objc private func toggleFeedback() {
        guard !previewMode else { return }
        if let existing = hud, existing.isVisible {
            existing.close(); return
        }
        if hud == nil { hud = FeedbackHud() }
        hud?.set(status.stringValue)
        hud?.setMeter(vsStatus)
        hud?.show()
    }

    /// Save. Running controls take the new assignments, inputs, anchors and steps at once ("reload", hand test 2026-11-17),
    /// as on Windows; the settings the host sets up at start (port, VJster, the mixer mode, the fade step) need Stop and Start.
    @objc private func save() {
        guard !invalidSettings && !previewMode else { return }
        do {
            let next = try current()
            settings = next; try LocalFiles.save(settings)
            keepPassword()
            if host.running {
                host.reload()
                // Compared with what the running host started with, so a second Save still says a restart is due.
                let liveSettingsMatch = Settings.sameAtStart(startedWith ?? next, next)
                let passwordMatches = pendingObsPassword(port: next.port) == host.launchPassword
                setStatus(L(liveSettingsMatch && passwordMatches ? "savedApplied" : "savedRestart"), announce: true)
            } else {
                setStatus(L("saved"), announce: true)
            }
            note(status.stringValue)
        } catch { failure(error) }
    }

    @objc private func start() {
        guard !invalidSettings && !host.running && !scanning && !previewMode else { return }
        do {
            let proposed = try current()
            // OBS not set up (or not installed): with VJster on, start anyway for Chrome's videos; the host keeps looking for OBS (FIX-8).
            let secret: String
            do { secret = try LocalFiles.password(port: proposed.port, override: password.stringValue) }
            catch where proposed.vjsterEnabled && !proposed.mixOnly { secret = "" }
            try paths.validate(); try LocalFiles.save(proposed); settings = proposed
            keepPassword()
            axTrusted = paths.edition.accessibilityGranted()
            if !axTrusted && !proposed.mixOnly {
                grantAccessibility()
                updateEnabled()
                return
            }
            vjsterPeers.removeAll()
            vjsterPortBusy = false; vjsterOnDeck = false
            plugins = PluginControllers(); midiEver = false
            try host.start(paths: paths, config: LocalFiles.settings, password: secret, mixEnabled: proposed.mixEnabled, mixOnly: proposed.mixOnly, extraSecrets: [proposed.vjsterObsToken])
            startedWith = proposed
            updateEnabled()
        } catch { failure(error); updateEnabled() }
    }

    @objc private func stop() { guard !terminating, !host.isStopping else { return }; host.stop(); updateEnabled() }

    /// As on Windows (CopyObsUrl, agy full QA, finding 4): the link comes from the saved settings. A box changed but not
    /// saved does not change it, and nothing else on the page is saved: only a page key made here, when none is saved, is
    /// written. Stop and Start are asked for when the running controls do not serve this link.
    @objc private func copyObsUrl() {
        guard !previewMode else { return }
        // The settings file could not be read: nothing is written over it, and the header says how to repair it.
        guard !invalidSettings else { let text = L("macSettingsRepair"); setStatus(text, hold: Readiness.failureHoldSeconds); note(text); return }
        // The link's key is the one in the settings file; with none there yet (a first run, an older file), this session's
        // key is saved first: a link whose key is not stored stops working at the next start (review round 1, finding 1).
        do { settings.vjsterObsToken = try LocalFiles.ensureObsToken(session: settings) }
        catch {
            let text = L("obsUrlNotSaved", (error as? PanelFailure)?.description ?? error.localizedDescription)
            setStatus(text, hold: Readiness.failureHoldSeconds); note(text); return
        }
        do {
            let url = try settings.obsBrowserUrl(videoInput: vjsterVideo.stringValue)
            NSPasteboard.general.clearContents()
            guard NSPasteboard.general.setString(url, forType: .string) else { let text = L("obsUrlManual", url); setStatus(text); note(text); return }
            let hasId = Settings.videoId(from: vjsterVideo.stringValue) != nil
            let restart = Settings.obsPageRestartNeeded(running: host.running, startedWith: startedWith, saved: settings)
            setStatus(L(restart ? "obsUrlRestart" : hasId ? "obsUrlCopied" : "obsUrlCopiedBlank"))
            note(status.stringValue)
        } catch { failure(error) }
    }

    private func pendingObsPassword(port: Int) -> String {
        (try? LocalFiles.password(port: port, override: password.stringValue)) ?? ""
    }

    /// Read and control the same OBS while the host is running. Edited connection details apply after a restart.
    @objc private func scan() {
        if host.running, let startedWith {
            let proposedPort = Int(port.stringValue.trimmingCharacters(in: .whitespaces)) ?? settings.port
            if proposedPort != startedWith.port || pendingObsPassword(port: proposedPort) != host.launchPassword {
                let msg = L("macObsRestartPending")
                setStatus(msg, announce: true)
                note(msg)
                return
            }
        }
        performScan(silentIfOffline: false, listsOnly: host.running, loud: true)
    }

    /// listsOnly: a refresh of the Assignments lists by itself while the controls run (OBS just answered the host, hand test
    /// 2026-11-17: the lists stayed empty until Read scenes was clicked). It changes no light and starts nothing.
    private func performScan(silentIfOffline: Bool, listsOnly: Bool = false, loud: Bool = false) {
        guard (listsOnly || !host.running) && !scanning && !previewMode && !invalidSettings else { return }
        if !listsOnly { followObsPort() }
        // A scan someone clicked (Read scenes, Try again): it says "Reading…" and ends the message in the header. The
        // automatic looks every few seconds change nothing on screen until they find something new (agy QA, step 2, r2 finding 1).
        let userAsked = !silentIfOffline && !listsOnly
        let targetPort: Int
        if listsOnly { targetPort = startedWith?.port ?? settings.port } else if let parsed = Int(port.stringValue.trimmingCharacters(in: .whitespaces)), (1...65535).contains(parsed) {
            targetPort = parsed
        } else {
            if !silentIfOffline { failure(PanelFailure.message(L("macErrPort"))) }
            if !listsOnly { startAfterScan = false } // nothing was read: a later scan must not start the controls for this click
            return
        }
        // No password saved or typed: the scan still asks OBS, and OBS's own answer says what to fix (not answering,
        // authentication off, a password needed, a wrong one: ObsDiscovery.authenticate). It never signs in without one.
        let secret = listsOnly ? host.launchPassword : pendingObsPassword(port: targetPort)
        let client: ObsDiscovery
        do { client = try ObsDiscovery(port: targetPort) }
        catch { if !silentIfOffline { failure(error) }; if !listsOnly { startAfterScan = false }; return }

        scanning = true
        // The OBS problem stays until the scan succeeds or reports another one (as on Windows): clearing it first made the light,
        // the header and the OBS Details fold flash on every automatic look while OBS's WebSocket server is off.
        updateEnabled()
        if userAsked { setStatus(L("macReading")) }
        scanTask = Task { [weak self] in
            guard let self else { return }
            do {
                self.catalog = try await client.scan(password: secret)
                self.fillChoices(preserveEdits: true)
                self.catalogAt = Date()
                self.snapshot.stringValue = L("sceneSummary", self.catalog.program, self.catalog.preview, L(self.catalog.studio ? "on" : "off"))
                if listsOnly {
                    if !self.catalog.studio && !self.studioOff { self.studioChecksLeft = 12; self.studioCheckAt = Date().addingTimeInterval(10) }
                    self.studioOff = !self.catalog.studio // the OBS light's Studio Mode state follows every read
                    if loud { let msg = L("obsConnected", self.catalog.scenes.count); self.setStatus(msg, announce: true); self.note(msg) } // controls already on
                    self.scanning = false; self.scanTask = nil; self.updateEnabled(); return
                }
                self.obsConnected = true
                self.obsRunning = true
                self.obsProblem = nil
                if !self.password.stringValue.isEmpty { self.keepPassword() }
                if !self.catalog.studio && !self.studioOff { self.studioChecksLeft = 12; self.studioCheckAt = Date().addingTimeInterval(10) }
                self.studioOff = !self.catalog.studio
                self.setMeter(Readiness.vsMeter(self.catalog.visualSidechain) ?? "")
                let readyMsg = L("obsReady", self.catalog.scenes.count)
                self.setStatus(readyMsg, announce: loud)
                self.note(readyMsg)
            } catch {
                if listsOnly { if loud { self.failure(error) }; self.scanning = false; self.scanTask = nil; self.updateEnabled(); return }
                self.obsConnected = false
                let desc = (error as? PanelFailure)?.description ?? error.localizedDescription
                self.obsProblem = Readiness.obsProblem(from: (error as? PanelFailure)?.code ?? desc)
                self.snapshot.stringValue = ""
                self.setMeter("")
                // One status rule, as on Windows (finding 22): the header shows what OBS's state asks for, the same as the
                // light: closed → Open OBS; starting → waiting; open and not answering → the WebSocket steps; a refused
                // password → its steps. "Reading…" has ended. A scan that was asked for leaves its words in Activity once; the
                // automatic looks every few seconds only update the header.
                if userAsked { self.rule.endMessage() } // "Reading…" has ended; an automatic look leaves a message alone
                self.refreshIndicators()
                if !silentIfOffline { self.obsNote(desc) }
                if loud { self.announceStatus(self.status.stringValue) }
            }
            self.scanning = false; self.scanTask = nil; self.updateEnabled()
            self.afterScan()
        }
    }

    /// After a scan, OBS or not (Windows AfterScan): a start Try again asked for, or the controls' own start. With VJster on,
    /// the host serves Chrome's videos without OBS (FIX-8).
    private func afterScan() {
        let asked = startAfterScan
        startAfterScan = false
        guard !host.running else { return }
        if asked { if obsConnected || (vjster.state == .on && !mixOnlyChosen) { start() }; return }
        autoStartIfWanted()
    }

    /// Start the controls by themselves if Readiness.autoStart allows it (FIX-5, FIX-8).
    private func autoStartIfWanted() {
        guard !host.running && !scanning && !previewMode else { return }
        let axReady = paths.edition.accessibilityGranted() || mixOnlyChosen
        if Readiness.autoStart(settingsSaved: FileManager.default.fileExists(atPath: LocalFiles.settings.path), settingsValid: !invalidSettings,
                               remembered: rememberedControls, obsConnected: obsConnected, controlsOn: host.running, axReady: axReady,
                               vjsterOn: vjster.state == .on, mixOnly: mixOnlyChosen) {
            start()
            if host.running { chatter(L("autoStarted")); if headline() == nil { note(L("autoStarted")) } }
        }
    }

    private func openTourBoxConsole() {
        let console = NSWorkspace.shared.urlForApplication(withBundleIdentifier: "com.tourbox.ui.launch") ?? URL(fileURLWithPath: "/Applications/TourBox Console.app")
        if FileManager.default.fileExists(atPath: console.path) {
            NSWorkspace.shared.openApplication(at: console, configuration: .init(), completionHandler: nil)
        } else {
            downloadTourBoxConsole()
        }
    }

    /// The store edition's "Choose OBS settings folder…": an open panel that starts in OBS's settings folder. The folder
    /// is remembered (a security-scoped bookmark), then the port and password are read from it and OBS is read again.
    @objc private func chooseObsFolder() {
        guard !paths.edition.readsObsFiles, !previewMode else { return }
        let panel = NSOpenPanel()
        panel.canChooseDirectories = true; panel.canChooseFiles = false; panel.allowsMultipleSelection = false
        panel.canCreateDirectories = false
        panel.message = L("macObsFolderPrompt")
        let start = ObsAccess.obsFolder
        panel.directoryURL = FileManager.default.fileExists(atPath: start.path) ? start : start.deletingLastPathComponent()
        panel.beginSheetModal(for: window) { [weak self] response in
            guard let self, response == .OK, let folder = panel.url else { return }
            let scoped = folder.startAccessingSecurityScopedResource()
            defer { if scoped { folder.stopAccessingSecurityScopedResource() } }
            guard ObsAccess.configFile(in: folder) != nil else { self.failure(PanelFailure.message(L("macObsFolderWrong"))); return }
            do { try ObsAccess.rememberFolder(folder) } catch { self.failure(error); return }
            self.showObsFolder()
            self.followObsPort()
            self.scan()
        }
    }

    private func showObsFolder() {
        let folder = ObsAccess.chosenFolder()
        obsFolderLine.stringValue = folder.map { L("macObsFolderChosen", $0.lastPathComponent) } ?? ""
        obsFolderLine.isHidden = folder == nil
    }

    /// The store edition keeps the password field in the Keychain (an empty field removes it): on Save, Start and a scan
    /// that signed in. The download edition never saves a typed password.
    private func keepPassword() {
        guard paths.edition.keepsPassword, !previewMode else { return }
        ObsKeychain.write(password.stringValue)
    }

    @objc private func getPlugins() {
        guard !previewMode, let url = URL(string: RuntimePaths.suiteDownload) else { return }
        NSWorkspace.shared.open(url)
    }

    @objc private func downloadTourBoxConsole() {
        guard !previewMode, let url = URL(string: "https://www.tourboxtech.com/en/downloads/") else { return }
        NSWorkspace.shared.open(url)
        setStatus(L("consoleDownloadOpened"))
        note(L("consoleDownloadOpened") + " https://www.tourboxtech.com/en/downloads/")
    }

    /// One plugin controller in "2 Choose your controller": its picture over its name, both opening its link (tag = its index).
    private func deviceTile(_ id: String) -> NSView {
        // A card (design review 2026-12-19: three equal cards, picture centred, name centred under it, the whole card one
        // click and one keyboard stop), as on Windows. One NSButton, so VoiceOver, Tab and the focus ring work as for any.
        let name = id == "midi" ? L("otherMidi") : id == "opendeck" ? "OpenDeck" : "Stream Deck"
        let card = DeviceCardButton(title: "", target: self, action: #selector(openDevice(_:)))
        card.isBordered = false; card.tag = Readiness.deviceIds.firstIndex(of: id) ?? 0
        let centred = NSMutableParagraphStyle(); centred.alignment = .center
        card.attributedTitle = NSAttributedString(string: name, attributes: [.foregroundColor: accentTextColor, .font: NSFont.systemFont(ofSize: 12.5, weight: .semibold), .paragraphStyle: centred])
        if let original = NSImage(contentsOf: paths.resources.appendingPathComponent("artwork/devices/\(id).png")), let image = original.copy() as? NSImage {
            image.size = NSSize(width: 104, height: 65) // the artwork's 16:10, drawn from its full 320 × 200 pixels
            card.image = image; card.imagePosition = .imageAbove; card.imageScaling = .scaleNone
        }
        card.setAccessibilityLabel(name)
        card.toolTip = Readiness.deviceUrl(id, locale: PanelText.locale)
        card.widthAnchor.constraint(equalToConstant: 150).isActive = true
        card.heightAnchor.constraint(equalToConstant: 112).isActive = true
        return card
    }

    @objc private func openDevice(_ sender: NSButton) {
        guard !previewMode, Readiness.deviceIds.indices.contains(sender.tag) else { return }
        let address = Readiness.deviceUrl(Readiness.deviceIds[sender.tag], locale: PanelText.locale)
        guard let url = URL(string: address) else { return }
        NSWorkspace.shared.open(url)
        note(address)
    }

    /// Add VJster to Chrome: VJster's Chrome Web Store page in the default browser (the Suite Setup's tick box opens the same page).
    @objc private func openVjsterStore() {
        guard !previewMode, let url = URL(string: Readiness.vjsterStoreUrl) else { return }
        NSWorkspace.shared.open(url)
        note(L("vjsterStoreLink") + " " + Readiness.vjsterStoreUrl)
    }

    @objc private func openPresetSquare() {
        guard !previewMode, let url = URL(string: "https://www.tourboxtech.com/en/presets/") else { return }
        NSWorkspace.shared.open(url)
        setStatus(L("macPresetSquareOpened"))
        note(L("macPresetSquareOpened") + " https://www.tourboxtech.com/en/presets/")
    }

    /// The preset is saved: remember it, copy its path for TourBox Console's file window (Command-Shift-G, Command-V,
    /// Return) and say where it is and what to press.
    private func presetSaved(_ presetBytes: Data, at url: URL) {
        let hash = LocalFiles.sha256Hex(presetBytes)
        bundledPresetHash = hash
        savedPresetHash = hash
        try? LocalFiles.recordPresetSaved(bundledHash: hash)
        lastSavedPreset = url
        NSPasteboard.general.clearContents()
        NSPasteboard.general.setString(url.path, forType: .string)
        let folder = url.deletingLastPathComponent().lastPathComponent
        importNote.stringValue = L("macPresetInDownloads", url.path)
        importNote.isHidden = false
        setStatus(L("macPresetSavedStatus", folder))
        note(L("macPresetInDownloads", url.path))
        refreshIndicators()
    }

    /// The Mac preset goes to Downloads without a question (U3-23). A copy that is already there is used; a different
    /// file of that name is never replaced (the preset then gets the next number, LocalFiles.savePreset). macOS may ask once
    /// whether Fadester Companion may use the Downloads folder; when the answer is no, or the folder cannot be written
    /// for another reason, the save dialog is the fallback.
    private func savePresetToDownloads() -> URL? {
        guard !previewMode else { return nil }
        do {
            let presetBytes = try Data(contentsOf: paths.localizedPreset)
            guard let downloads = FileManager.default.urls(for: .downloadsDirectory, in: .userDomainMask).first else { return savePresetDialog() }
            let url = try LocalFiles.savePreset(presetBytes, in: downloads)
            presetSaved(presetBytes, at: url)
            return url
        } catch {
            return savePresetDialog()
        }
    }

    private func savePresetDialog() -> URL? {
        guard !previewMode else { return nil }
        let save = NSSavePanel()
        save.nameFieldStringValue = LocalFiles.presetFileName
        save.title = L("macSaveDialogTitle")
        save.message = L("macSaveDialogMessage")
        guard save.runModal() == .OK, let url = save.url else { return nil }
        do {
            let presetBytes = try Data(contentsOf: paths.localizedPreset)
            try presetBytes.write(to: url, options: .atomic)
            presetSaved(presetBytes, at: url)
            return url
        } catch {
            failure(error)
            return nil
        }
    }

    /// Import into TourBox Console: save to Downloads, open Console when it is installed, and show where to click.
    @objc private func saveAndGuidePreset() {
        guard savePresetToDownloads() != nil else { return }
        if tourboxConsoleInstalled || tourboxConsoleRunning { openTourBoxConsole() }
        showImportGuide()
    }

    @objc private func showImportGuide() {
        guard !previewMode else { return }
        let consoleReady = tourboxConsoleInstalled || tourboxConsoleRunning
        if let existing = importGuideWindow {
            existing.update(savedPreset: lastSavedPreset, consoleInstalled: consoleReady)
            existing.show(relativeTo: window)
            return
        }
        let guide = TourBoxImportWindow(
            savedPreset: lastSavedPreset,
            consoleInstalled: consoleReady,
            // The first save goes to Downloads; "Save Another Copy…" asks where.
            onSavePreset: { [weak self] in self?.lastSavedPreset == nil ? self?.savePresetToDownloads() : self?.savePresetDialog() },
            onOpenConsole: { [weak self] in self?.openTourBoxConsole() },
            onDownloadConsole: { [weak self] in self?.downloadTourBoxConsole() }
        )
        importGuideWindow = guide
        guide.show(relativeTo: window)
    }

    @objc private func grantAccessibility() {
        guard !previewMode && paths.edition.usesAccessibility else { return }
        let opts = [kAXTrustedCheckOptionPrompt.takeUnretainedValue() as String: true] as CFDictionary
        axTrusted = AXIsProcessTrustedWithOptions(opts)
        if !axTrusted, let settingsUrl = URL(string: "x-apple.systempreferences:com.apple.preference.security?Privacy_Accessibility") {
            NSWorkspace.shared.open(settingsUrl)
        }
        let msg = axTrusted
            ? L("macAxGrantedMsg")
            : L("macAxEnableMsg")
        setStatus(msg)
        note(msg)
        refreshIndicators()
    }

    @objc private func permission() {
        guard !previewMode else { return }
        guard let native = paths.native, FileManager.default.fileExists(atPath: native.path) else { failure(PanelFailure.message(L("macNativeMissing"))); return }
        NSWorkspace.shared.openApplication(at: native, configuration: .init()) { _, error in
            if error != nil { DispatchQueue.main.async { self.note(L("macNativeOpenFailed")) } }
        }
    }

    /// TourBox used on this Mac: Console found, Console holding presets, or the preset saved for import here (refreshIndicators).
    private var tourBoxUsedHere: Bool {
        tourboxConsoleInstalled || tourboxConsoleRunning || presetState == .current || presetState == .old || savedPresetHash != nil || lastSavedPreset != nil
    }
    /// Help (the header's button, the menu bar icon's menu and Help → Help, Command-?): what RuntimePaths.help names, in the
    /// panel's language, for what is in use (RuntimePaths.helpPage): the Control map tab, or TourBox without mix-only.
    @objc private func openMacSetupHelp() {
        NSWorkspace.shared.open(paths.help(page: "companion-mac"))
    }

    @objc func openHelp() {
        guard !previewMode else { return }
        let onMap = (tabs.selectedTabViewItem?.identifier as? String) == L("controlMap")
        NSWorkspace.shared.open(paths.help(page: RuntimePaths.helpPage(controlMapTab: onMap, tourBoxUsed: tourBoxUsedHere, mixOnly: mixOnlyChosen)))
    }

    /// With the controls on, closing the window only hides it: the show goes on, and the icon in the menu bar (or the Dock
    /// icon) brings it back. Quit, in the menu bar icon's menu or the app menu, stops the controls and ends the app.
    func windowShouldClose(_ sender: NSWindow) -> Bool {
        if host.running && statusItem != nil { window.orderOut(nil); return false }
        NSApp.terminate(nil); return false
    }

    func applicationShouldTerminate(_ sender: NSApplication) -> NSApplication.TerminateReply {
#if !FADESTER_STORE
        updateTask?.cancel()
#endif
        watchTimer?.invalidate(); watchTimer = nil
        hud?.close(); hud = nil
        importGuideWindow?.close(); importGuideWindow = nil
        showMeWindow?.close(); showMeWindow = nil
        scanTask?.cancel()
        if host.running { terminating = true; host.stop(quitting: true); updateEnabled(); return .terminateLater }
        return .terminateNow
    }

#if !FADESTER_STORE
    private func showUpdate(_ latest: String) {
        let show = paths.edition == .download && updateBox.state == .on && UpdateCheck.isNewer(latest, than: Panel.appVersion())
        if show {
            updateLabel.stringValue = L("updateIsOut", "Fadester Companion", latest)
        }
        updateRow?.isHidden = !show
    }

    private func checkForUpdate() {
        guard paths.edition == .download, !previewMode, updateTask == nil else { return }
        if !updateLoaded {
            updateState = UpdateState.load()
            updateLoaded = true
        }
        updateBox.state = updateState.enabled ? .on : .off
        showUpdate(updateState.enabled ? updateState.latestSeen : "")
        let now = Int64(Date().timeIntervalSince1970)
        guard updateBox.state == .on, UpdateCheck.due(now: now, lastCheck: updateState.lastCheck) else { return }
        updateState.lastCheck = now
        updateState.save()
        let own = Panel.appVersion()
        updateTask = Task { @MainActor in
            let fetcher = UpdateFetcher()
            do {
                let latest = try await fetcher.fetch(ownVersion: own)
                if !Task.isCancelled && self.updateBox.state == .on {
                    self.updateState.latestSeen = latest
                    self.updateState.save()
                    self.showUpdate(latest)
                }
            } catch {
                if !Task.isCancelled {
                    NSLog("update check: \(error)")
                    let stamp = UpdateCheck.stampAfter(now: now, error: error)
                    if stamp != self.updateState.lastCheck {
                        self.updateState.lastCheck = stamp
                        self.updateState.save()
                    }
                }
            }
            fetcher.finishCheck()
            if !Task.isCancelled {
                self.updateTask = nil
            }
        }
    }

    @objc private func updateToggled() {
        let on = updateBox.state == .on
        updateState.enabled = on
        updateState.save()
        if !on {
            updateTask?.cancel()
            updateTask = nil
            showUpdate("")
        } else {
            checkForUpdate()
        }
    }

    @objc private func openUpdatePage() {
        guard !previewMode, let url = URL(string: UpdateCheck.pageUrl) else { return }
        NSWorkspace.shared.open(url)
    }
#endif

    func render(to url: URL, tab: Int = 0) throws {
        build(); selectTab(tab); window.contentView!.layoutSubtreeIfNeeded()
        guard let image = window.contentView!.bitmapImageRepForCachingDisplay(in: window.contentView!.bounds) else { throw PanelFailure.message("Preview image could not be created.") }
        window.contentView!.cacheDisplay(in: window.contentView!.bounds, to: image)
        guard let png = image.representation(using: .png, properties: [:]) else { throw PanelFailure.message("Preview PNG unavailable.") }
        try png.write(to: url)
    }
}
