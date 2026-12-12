# Snelstart: Fadester Companion en VJster

[Fadester Companion](#companion) · [Gamecontroller](#gamepad) · [VJster](#vjster) · [VJster: installatie](#vjster-install) · [VJster met de TourBox](#vjster-tourbox)

<a id="companion"></a>

## Fadester Companion: een gamecontroller of een TourBox voor OBS Studio

Met Fadester Companion mix je scènes in OBS Studio op Windows met een Xbox- of andere XInput-gamecontroller, een TourBox van volledige grootte, of allebei. De rechtertrigger van de controller, of de platte Dial van de TourBox, bedient de T-bar van de Studiomodus van OBS.

<img src="../../../tourbox/companion-steps.svg" alt="Fadester Companion in drie stappen: 1, installeren en openen; 2, in OBS de WebSocket-server aanzetten, en het lampje OBS in Fadester Companion wordt groen; 3, de volgende scène in Voorvertoning zetten en aan de rechtertrigger trekken of de Dial van de TourBox draaien: de T-bar van OBS volgt." width="900">

1. **Installeren en openen.** Haal **Fadester Companion** uit de [Microsoft Store](https://apps.microsoft.com/detail/9PN7D3P2X7F4) en open het via het Startmenu. (Of start **Fadester Suite Setup** vanaf de [releasepagina](https://github.com/jbrick2070/streamdeck-fadester/releases/latest): die installeert Fadester Companion samen met de OBS-plug-ins en de Stream Deck-plug-in.)
2. **Verbinden met OBS.** Open in OBS **Tools → WebSocket Server Instellingen**, vink **WebSocket server inschakelen** aan, laat **Authenticatie inschakelen** aan en klik op **OK**. Het lampje **OBS** boven in Fadester Companion wordt groen. Oranje? Klik op de knop ernaast: **Aanzetten** zet de Studiomodus aan, **Laat zien** toont de klikken in OBS.
3. **Kies je controller en fade.** Vink op het tabblad **Instellen** onder **2 Kies je controller** de optie **Een Xbox- of XInput-gamecontroller gebruiken** aan (laat **Eenvoudige modus** aan) en klik linksonder op **Stoppen** en dan **Starten**. Met een TourBox volg je in plaats daarvan [Een TourBox verbinden](../../../tourbox/README.md#connect-a-tourbox) (Engels). Druk de D-pad omlaag (TourBox: draai **Scroll**) om de volgende scène in Voorvertoning te zetten en trek dan aan de rechtertrigger (TourBox: draai de platte **Dial**): de T-bar van OBS volgt, en helemaal doorgetrokken staat Voorvertoning op Programma.

Dat is alles.

[Volledige handleiding (Engels)](../../../tourbox/README.md)

<a id="gamepad"></a>

## Gamecontroller

Bedien OBS met een Xbox-controller (of elke XInput-compatibele pad): de rechtertrigger is een echte T-bar, de knoppen zetten een scène in Voorvertoning en sturen Voorvertoning naar Programma. Het draait in Fadester Companion op Windows.

<img src="../../gamepad/controller-map.svg" alt="De standaardbediening van een XInput-controller: de rechtertrigger is de T-bar, A stuurt Voorvertoning naar Programma, B maakt een cut, D-pad omhoog en omlaag zet de scène erboven of eronder in Voorvertoning, links en rechts regelen de muziek, de linkertrigger dempt de muziek, View breekt een handmatige fade af en Menu schakelt de VJster-videolus aan of uit." width="900">

1. **Aansluiten en de OBS-verbinding aanzetten.** Sluit de controller aan (USB of Xbox Wireless; Windows heeft geen extra driver nodig). Open in OBS **Tools → WebSocket Server Instellingen**, vink **WebSocket server inschakelen** aan, laat **Authenticatie inschakelen** aangevinkt en klik op **OK**.
2. **Open Fadester Companion** ([Microsoft Store](https://apps.microsoft.com/detail/9PN7D3P2X7F4), daarna het Startmenu; [installatiegids (Engels)](../../../tourbox/README.md)). Het lampje **OBS** bovenaan wordt groen (oranje: klik op **Laat zien** ernaast). Zegt het lampje **Controller** dat hij aangesloten maar niet in gebruik is, klik dan op **Gebruiken**. Anders vink je op het tabblad **Instellen** onder **2 Kies je controller** de optie **Een Xbox- of XInput-gamecontroller gebruiken** aan, laat je **Eenvoudige modus** aangevinkt en klik je op **Starten** als het lampje **Bediening** niet groen is.
3. **Fade.** Zet in OBS 33 de **Studiomodus** aan, kies de overgang **Vervagen** en druk de D-pad omlaag om de volgende scène in Voorvertoning te zetten. Trek de rechtertrigger half door: de T-bar van OBS volgt. Loslaten: hij gaat terug. Helemaal doortrekken: Voorvertoning gaat naar Programma.

Dat is alles. De lampjes bovenaan tonen *Controller: verbonden* en *Bediening: aan*.

[Volledige handleiding (Engels)](../../gamepad/README.md)

<a id="vjster"></a>

## VJster

**VJster 1.8.0** regelt de snelheid en het herhalen van een YouTube-video rechtstreeks vanuit het zijpaneel van Chrome — of vanaf je Stream Deck, OpenDeck, TourBox, Xbox-controller of Fadester Desk. Het werkt op een Chrome-tabblad, in een OBS-browserbron of allebei; niets verlaat deze computer.

<img src="../../vjster/install-steps.svg" alt="VJster in drie stappen: 1, voeg de VJster-extensie toe uit de Chrome Web Store; 2, klik op het VJster-pictogram om het zijpaneel te openen; 3, speel een YouTube-video af en regel snelheid of herhalen in het zijpaneel (of koppel optioneel een controller)." width="900">

1. **Voeg de Chrome-extensie toe.** Voeg [VJster uit de Chrome Web Store](https://chromewebstore.google.com/detail/daohboebokfmamkblejcpbblfnaijgnb) toe (Chrome 116 of nieuwer).
2. **Open het zijpaneel.** Klik op het VJster-pictogram in de werkbalk van Chrome. Het werkt zelfstandig, zonder controller-app of OBS.
3. **Speel af en probeer het.** Speel een YouTube-video af in Chrome (vernieuw een al geopend tabblad eenmaal) en klik in het zijpaneel op een snelheid of **Video herhalen**.

**Optioneel: koppel een controller.** Voor Stream Deck of OpenDeck installeer je **Fadester for OBS** van de [releasespagina](https://github.com/jbrick2070/streamdeck-fadester/releases/latest) (de VJster-acties zitten er al in). Voor TourBox of Xbox-controller installeer je **Fadester Companion**: op Windows uit de [Microsoft Store](https://apps.microsoft.com/detail/9PN7D3P2X7F4), op macOS (TourBox) van de [releasespagina](https://github.com/jbrick2070/streamdeck-fadester/releases/latest) (`arm64` voor Apple Silicon, `x64` voor Intel).

Dat is alles. Staat er **EXTENSIE UIT** op een toets, zie dan *When something is off* in [INSTALL.md](../../vjster/INSTALL.md#when-something-is-off) (Engels).

[Volledige handleiding (Engels)](../../vjster/README.md)

<a id="vjster-install"></a>

## VJster: installeren

Met VJster regel je de snelheid, het herhalen en de kwaliteit van een YouTube-video vanuit het zijpaneel van Chrome, of vanaf je Stream Deck, OpenDeck, TourBox of gamecontroller.

<img src="../../vjster/install-steps.svg" alt="VJster in drie stappen: 1, voeg de VJster-extensie toe uit de Chrome Web Store; 2, klik op het VJster-pictogram om het zijpaneel te openen; 3, speel een YouTube-video af en regel snelheid of herhalen in het zijpaneel (of koppel optioneel een controller)." width="900">

1. **Voeg de Chrome-extensie toe.** Voeg [VJster uit de Chrome Web Store](https://chromewebstore.google.com/detail/daohboebokfmamkblejcpbblfnaijgnb) toe (Chrome 116 of nieuwer).
2. **Open het zijpaneel.** Klik op het VJster-pictogram in de werkbalk van Chrome.
3. **Speel af en probeer het.** Speel een YouTube-video af in Chrome (vernieuw een al geopend tabblad eenmaal) en klik in het zijpaneel op een snelheid of **Video herhalen**. Optioneel: [Fadester for OBS](https://github.com/jbrick2070/streamdeck-fadester/releases/latest) voor Stream Deck/OpenDeck, of Fadester Companion voor TourBox/gamecontroller (Windows: [Microsoft Store](https://apps.microsoft.com/detail/9PN7D3P2X7F4); Mac TourBox: [releasespagina](https://github.com/jbrick2070/streamdeck-fadester/releases/latest), `arm64` voor Apple Silicon, `x64` voor Intel).

Dat is alles. OBS hoeft niet open te staan.

[Volledige handleiding (Engels)](../../vjster/INSTALL.md)

<a id="vjster-tourbox"></a>

## VJster met de TourBox

De ene VJster-extensie voor Chrome werkt vanaf Stream Deck, OpenDeck en de TourBox. Met een TourBox host Fadester Companion zelf de verbinding met de extensie.

1. **Richt de TourBox in.** Installeer Fadester Companion en importeer de preset: [Een TourBox verbinden](../../../tourbox/README.md#connect-a-tourbox) (Engels).
2. **Voeg de Chrome-extensie toe.** Voeg [VJster uit de Chrome Web Store](https://chromewebstore.google.com/detail/daohboebokfmamkblejcpbblfnaijgnb) toe en speel een YouTube-video af in Chrome.
3. **Draai aan de verhoogde Knob.** Het tempo van de video volgt. Tik op **Side** voor 1x.

Dat is alles. OBS mag dicht zijn.

[Volledige handleiding (Engels)](../../vjster/TOURBOX.md)
