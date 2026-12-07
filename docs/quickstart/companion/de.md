# Schnellstart: Fadester Companion und VJster

[Fadester Companion](#companion) · [Gamecontroller](#gamepad) · [VJster](#vjster) · [VJster: Installation](#vjster-install) · [VJster mit der TourBox](#vjster-tourbox)

<a id="companion"></a>

## Fadester Companion: ein Gamecontroller oder eine TourBox für OBS Studio

Mit Fadester Companion mischen Sie Szenen in OBS Studio unter Windows mit einem Xbox- oder anderen XInput-Controller, einer TourBox in voller Größe oder beidem. Der rechte Trigger des Controllers oder das flache Dial der TourBox bewegt den T-Bar des OBS-Studio-Modus.

<img src="../../../tourbox/companion-steps.svg" alt="Fadester Companion in drei Schritten: 1, installieren und öffnen; 2, in OBS den WebSocket-Server einschalten, die Lampe OBS in Fadester Companion wird grün; 3, die nächste Szene in die Vorschau holen und den rechten Trigger ziehen oder das Dial der TourBox drehen: der T-Bar von OBS folgt." width="900">

1. **Installieren und öffnen.** Holen Sie **Fadester Companion** aus dem [Microsoft Store](https://apps.microsoft.com/detail/9PN7D3P2X7F4) und öffnen Sie es über das Startmenü. (Oder führen Sie **Fadester Suite Setup** von der [Releases-Seite](https://github.com/jbrick2070/streamdeck-fadester/releases/latest) aus: Es installiert Fadester Companion zusammen mit den OBS-Plugins und dem Stream-Deck-Plugin.)
2. **Mit OBS verbinden.** Öffnen Sie in OBS **Werkzeuge → WebSocket-Servereinstellungen**, setzen Sie ein Häkchen bei **WebSocket-Server aktivieren**, lassen Sie **Authentifizierung aktivieren** an und klicken Sie auf **OK**. Die Lampe **OBS** oben in Fadester Companion wird grün. Gelb? Klicken Sie auf die Schaltfläche daneben: **Einschalten** schaltet den Studio-Modus ein, **So geht’s** zeigt die Klicks in OBS.
3. **Controller wählen und überblenden.** Aktivieren Sie auf der Registerkarte **Einrichtung** unter **2 Controller wählen** die Option **Einen Xbox- oder XInput-Controller verwenden** (lassen Sie **Einfacher Modus** an) und klicken Sie unten links auf **Stoppen** und dann **Starten**. Mit einer TourBox folgen Sie stattdessen [TourBox verbinden](../../../tourbox/README.md#connect-a-tourbox) (Englisch). Drücken Sie das Steuerkreuz nach unten (TourBox: **Scroll** drehen), um die nächste Szene in die Vorschau zu holen, und ziehen Sie dann den rechten Trigger (TourBox: das flache **Dial** drehen): Der T-Bar von OBS folgt, und ganz durchgezogen ist die Vorschau im Programm.

Das war's.

[Vollständige Anleitung (Englisch)](../../../tourbox/README.md)

<a id="gamepad"></a>

## Gamecontroller

Steuern Sie OBS mit einem Xbox-Controller (oder jedem XInput-kompatiblen Pad): Der rechte Trigger ist ein echter T-Bar, die Tasten holen eine Szene in die Vorschau und schicken die Vorschau ins Programm. Das läuft in Fadester Companion unter Windows.

<img src="../../gamepad/controller-map.svg" alt="Die Standardbelegung eines XInput-Controllers: rechter Trigger ist der T-Bar, A schickt die Vorschau ins Programm, B schneidet hart, Steuerkreuz hoch und runter holt die Szene darüber oder darunter in die Vorschau, Steuerkreuz links und rechts regelt die Musik, der linke Trigger senkt die Musik ab, View bricht eine manuelle Überblendung ab und Menu schaltet die VJster-Videoschleife um." width="900">

1. **Anschließen und OBS freigeben.** Schließen Sie den Controller an (USB oder Xbox Wireless; Windows braucht keinen weiteren Treiber). Öffnen Sie in OBS **Werkzeuge → WebSocket-Servereinstellungen**, setzen Sie ein Häkchen bei **WebSocket-Server aktivieren**, lassen Sie **Authentifizierung aktivieren** an und klicken Sie auf **OK**.
2. **Fadester Companion öffnen** ([Microsoft Store](https://apps.microsoft.com/detail/9PN7D3P2X7F4), dann Startmenü; [Einrichtungsanleitung (Englisch)](../../../tourbox/README.md)). Die Lampe **OBS** oben wird grün (gelb: daneben auf **So geht’s** klicken). Meldet die Lampe **Controller**, dass er angeschlossen, aber nicht aktiv ist, klicken Sie auf **Verwenden**. Sonst aktivieren Sie auf der Registerkarte **Einrichtung** unter **2 Controller wählen** die Option **Einen Xbox- oder XInput-Controller verwenden**, lassen **Einfacher Modus** an und klicken auf **Starten**, wenn die Lampe **Steuerung** nicht grün ist.
3. **Überblenden.** Schalten Sie in OBS 33 den **Studio-Modus** ein, wählen Sie den Übergang **Überblende** und drücken Sie das Steuerkreuz nach unten, um die nächste Szene in die Vorschau zu holen. Ziehen Sie den rechten Trigger halb: Der T-Bar von OBS folgt. Loslassen: Er geht zurück. Ganz durchziehen: Die Vorschau geht ins Programm.

Das war's. Die Lampen oben zeigen *Controller: verbunden* und *Steuerung: ein*.

[Vollständige Anleitung (Englisch)](../../gamepad/README.md)

<a id="vjster"></a>

## VJster

**VJster 1.8.0** regelt Tempo und Schleife eines YouTube-Videos direkt über die Chrome-Seitenleiste — oder von Ihrem Stream Deck, OpenDeck, TourBox, Xbox-Controller oder Fadester Desk. Es funktioniert in einem Chrome-Tab, in einer OBS-Browserquelle oder in beiden; nichts verlässt diesen Computer.

<img src="../../vjster/install-steps.svg" alt="VJster in drei Schritten: 1, die VJster-Erweiterung aus dem Chrome Web Store hinzufügen; 2, das VJster-Symbol anklicken, um die Seitenleiste zu öffnen; 3, ein YouTube-Video abspielen und Tempo oder Schleife in der Seitenleiste steuern (optional einen Controller koppeln)." width="900">

1. **Die Chrome-Erweiterung hinzufügen.** Fügen Sie [VJster aus dem Chrome Web Store](https://chromewebstore.google.com/detail/daohboebokfmamkblejcpbblfnaijgnb) hinzu (Chrome 116 oder neuer).
2. **Die Seitenleiste öffnen.** Klicken Sie in der Chrome-Symbolleiste auf das VJster-Symbol. Die Seitenleiste funktioniert auch allein, ohne Controller-App oder OBS.
3. **Abspielen und ausprobieren.** Spielen Sie ein YouTube-Video in Chrome ab (einen bereits offenen Tab einmal neu laden) und klicken Sie in der Seitenleiste auf eine Tempo-Vorgabe oder **Video wiederholen**.

**Optional: Controller koppeln.** Für Stream Deck oder OpenDeck installieren Sie **Fadester for OBS** von der [Releases-Seite](https://github.com/jbrick2070/streamdeck-fadester/releases/latest) (enthält bereits die VJster-Aktionen). Für TourBox oder Xbox-Controller installieren Sie **Fadester Companion**: unter Windows aus dem [Microsoft Store](https://apps.microsoft.com/detail/9PN7D3P2X7F4), unter macOS (TourBox) von der [Releases-Seite](https://github.com/jbrick2070/streamdeck-fadester/releases/latest) (`arm64` für Apple Silicon, `x64` für Intel).

Das war's. Steht auf einer Hardware-Taste **ERWEITERUNG AUS**, lesen Sie *When something is off* in [INSTALL.md](../../vjster/INSTALL.md#when-something-is-off) (Englisch).

[Vollständige Anleitung (Englisch)](../../vjster/README.md)

<a id="vjster-install"></a>

## VJster: Installation

Mit VJster steuern Sie Tempo, Schleife und Qualität eines YouTube-Videos direkt in der Chrome-Seitenleiste oder optional mit Stream Deck, OpenDeck, TourBox oder Gamecontroller.

<img src="../../vjster/install-steps.svg" alt="VJster in drei Schritten: 1, die VJster-Erweiterung aus dem Chrome Web Store hinzufügen; 2, das VJster-Symbol anklicken, um die Seitenleiste zu öffnen; 3, ein YouTube-Video abspielen und Tempo oder Schleife in der Seitenleiste steuern (optional einen Controller koppeln)." width="900">

1. **Die Chrome-Erweiterung hinzufügen.** Fügen Sie [VJster aus dem Chrome Web Store](https://chromewebstore.google.com/detail/daohboebokfmamkblejcpbblfnaijgnb) hinzu (Chrome 116 oder neuer).
2. **Die Seitenleiste öffnen.** Klicken Sie auf das VJster-Symbol in der Chrome-Symbolleiste.
3. **Abspielen und ausprobieren.** Spielen Sie ein YouTube-Video in Chrome ab (bereits offene Tabs einmal neu laden) und klicken Sie in der Seitenleiste auf ein Tempo oder **Video wiederholen**. Optional: [Fadester for OBS](https://github.com/jbrick2070/streamdeck-fadester/releases/latest) für Stream Deck/OpenDeck oder Fadester Companion für TourBox/Gamecontroller (Windows: [Microsoft Store](https://apps.microsoft.com/detail/9PN7D3P2X7F4); Mac TourBox: [Releases-Seite](https://github.com/jbrick2070/streamdeck-fadester/releases/latest), `arm64` für Apple Silicon, `x64` für Intel).

Das war's. OBS muss nicht geöffnet sein.

[Vollständige Anleitung (Englisch)](../../vjster/INSTALL.md)

<a id="vjster-tourbox"></a>

## VJster mit der TourBox

Die eine VJster-Chrome-Erweiterung funktioniert mit Stream Deck, OpenDeck und der TourBox. Mit einer TourBox stellt Fadester Companion die Verbindung zur Erweiterung selbst bereit.

1. **Die TourBox einrichten.** Installieren Sie Fadester Companion und importieren Sie sein Preset: [TourBox verbinden](../../../tourbox/README.md#connect-a-tourbox) (Englisch).
2. **Die Chrome-Erweiterung hinzufügen.** Fügen Sie [VJster aus dem Chrome Web Store](https://chromewebstore.google.com/detail/daohboebokfmamkblejcpbblfnaijgnb) hinzu und spielen Sie ein YouTube-Video in Chrome ab.
3. **Den erhöhten Knob drehen.** Das Tempo des Videos folgt. Tippen Sie auf **Side** für 1x.

Das war's. OBS darf geschlossen sein.

[Vollständige Anleitung (Englisch)](../../vjster/TOURBOX.md)
