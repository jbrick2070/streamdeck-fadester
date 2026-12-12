# Guida rapida: Fadester Companion e VJster

[Fadester Companion](#companion) · [Controller di gioco](#gamepad) · [VJster](#vjster) · [VJster: installazione](#vjster-install) · [VJster con TourBox](#vjster-tourbox)

<a id="companion"></a>

## Fadester Companion: un controller di gioco o un TourBox per OBS Studio

Fadester Companion ti permette di mixare le scene di OBS Studio su Windows con un controller Xbox o un altro controller XInput, un TourBox di dimensioni standard, o entrambi. Il grilletto destro del controller, o il Dial piatto del TourBox, muove il T-bar della Modalità studio di OBS.

<img src="../../../tourbox/companion-steps.svg" alt="Fadester Companion in tre passi: 1, installalo e aprilo; 2, in OBS attiva il server WebSocket e la spia OBS di Fadester Companion diventa verde; 3, metti la scena successiva in anteprima e tira il grilletto destro o gira il Dial del TourBox: il T-bar di OBS segue." width="900">

1. **Installa e apri.** Scarica **Fadester Companion** da [Microsoft Store](https://apps.microsoft.com/detail/9PN7D3P2X7F4) e aprilo dal menu Start. (Oppure avvia **Fadester Suite Setup** dalla [pagina delle release](https://github.com/jbrick2070/streamdeck-fadester/releases/latest): installa Fadester Companion insieme ai plugin OBS e al plugin Stream Deck.)
2. **Collegalo a OBS.** In OBS apri **Strumenti → Impostazioni server WebSocket**, seleziona **Abilita il server WebSocket**, lascia attivo **Abilita autenticazione** e fai clic su **OK**. La spia **OBS** in alto in Fadester Companion diventa verde. Arancione? Fai clic sul pulsante accanto: **Attiva** accende la Modalità studio, **Mostrami** mostra i clic in OBS.
3. **Scegli il controller e fai la dissolvenza.** Nella scheda **Configurazione**, sotto **2 Scegli il controller**, seleziona **Usa un controller Xbox o XInput** (lascia la **Modalità facile**), poi fai clic su **Ferma** e **Avvia** in basso a sinistra. Con un TourBox segui invece [Collegare un TourBox](../../../tourbox/README.md#connect-a-tourbox) (in inglese). Premi giù sul D-pad (TourBox: gira **Scroll**) per mettere la scena successiva in anteprima, poi tira il grilletto destro (TourBox: gira il **Dial** piatto): il T-bar di OBS segue e, una volta in fondo, l’anteprima passa al Programma.

Tutto qui.

[Guida completa (in inglese)](../../../tourbox/README.md)

<a id="gamepad"></a>

## Controller di gioco

Comanda OBS con un controller Xbox (o qualsiasi pad compatibile XInput): il grilletto destro è un vero T-bar, i pulsanti mettono una scena in anteprima e mandano l’anteprima al Programma. Funziona dentro Fadester Companion su Windows.

<img src="../../gamepad/controller-map.svg" alt="I comandi predefiniti di un controller XInput: il grilletto destro è il T-bar, A manda l’anteprima al Programma, B taglia, su e giù sul D-pad mettono in anteprima la scena sopra o sotto, sinistra e destra regolano la musica, il grilletto sinistro abbassa la musica, View annulla una dissolvenza manuale e Menu attiva o disattiva la ripetizione video di VJster." width="900">

1. **Collega il controller e attiva la connessione di OBS.** Collega il controller (USB o Xbox Wireless; a Windows non serve un altro driver). In OBS apri **Strumenti → Impostazioni server WebSocket**, seleziona **Abilita il server WebSocket**, lascia selezionato **Abilita autenticazione** e fai clic su **OK**.
2. **Apri Fadester Companion** ([Microsoft Store](https://apps.microsoft.com/detail/9PN7D3P2X7F4), poi il menu Start; [guida alla configurazione (in inglese)](../../../tourbox/README.md)). La spia **OBS** in alto diventa verde (arancione: fai clic su **Mostrami** accanto). Se la spia **Controller** dice che è collegato ma non in uso, fai clic su **Usalo**. Altrimenti, nella scheda **Configurazione**, sotto **2 Scegli il controller**, seleziona **Usa un controller Xbox o XInput**, lascia attiva la **Modalità facile** e fai clic su **Avvia** se la spia **Controlli** non è verde.
3. **Fai la dissolvenza.** In OBS 33 attiva la **Modalità studio**, scegli la transizione **Dissolvenza** e premi giù sul D-pad per mettere la scena successiva in anteprima. Tira il grilletto destro a metà: il T-bar di OBS segue. Rilascia: torna indietro. Tira fino in fondo: l’anteprima passa al Programma.

Tutto qui. Le spie in alto mostrano *Controller: connesso* e *Controlli: attivi*.

[Guida completa (in inglese)](../../gamepad/README.md)

<a id="vjster"></a>

## VJster

**VJster 1.8.0** regola velocità e loop di un video YouTube direttamente dal pannello laterale di Chrome, oppure da Stream Deck, OpenDeck, TourBox, controller Xbox o Fadester Desk. Funziona in una scheda di Chrome, in una sorgente browser di OBS o in entrambe; nulla esce da questo computer.

<img src="../../vjster/install-steps.svg" alt="VJster in tre passi: 1, aggiungi l'estensione VJster dal Chrome Web Store; 2, fai clic sull'icona di VJster per aprire il pannello laterale; 3, avvia un video YouTube e controlla velocità o loop nel pannello laterale (o abbina un controller)." width="900">

1. **Aggiungi l'estensione Chrome.** Aggiungi [VJster dal Chrome Web Store](https://chromewebstore.google.com/detail/daohboebokfmamkblejcpbblfnaijgnb) (Chrome 116 o successivo).
2. **Apri il pannello laterale.** Fai clic sull'icona di VJster nella barra degli strumenti di Chrome. Funziona anche da solo, senza app hardware né OBS.
3. **Avvia un video e prova.** Avvia un video YouTube in Chrome (ricarica una volta una scheda già aperta), poi fai clic su una velocità o su **Ripeti video** nel pannello laterale.

**Facoltativo: abbina un controller.** Per Stream Deck o OpenDeck installa **Fadester for OBS** dalla [pagina dei rilasci](https://github.com/jbrick2070/streamdeck-fadester/releases/latest) (include già le azioni VJster). Per TourBox o controller Xbox installa **Fadester Companion**: su Windows dal [Microsoft Store](https://apps.microsoft.com/detail/9PN7D3P2X7F4), su macOS (TourBox) dalla [pagina dei rilasci](https://github.com/jbrick2070/streamdeck-fadester/releases/latest) (`arm64` per Apple Silicon, `x64` per Intel).

Tutto qui. Se un tasto mostra **ESTENSIONE OFF**, vedi *When something is off* in [INSTALL.md](../../vjster/INSTALL.md#when-something-is-off) (in inglese).

[Guida completa (in inglese)](../../vjster/README.md)

<a id="vjster-install"></a>

## VJster: installazione

Con VJster cambi velocità, loop e qualità di un video YouTube dal pannello laterale di Chrome, oppure da Stream Deck, OpenDeck, TourBox o controller di gioco.

<img src="../../vjster/install-steps.svg" alt="VJster in tre passi: 1, aggiungi l'estensione VJster dal Chrome Web Store; 2, fai clic sull'icona di VJster per aprire il pannello laterale; 3, avvia un video YouTube e controlla velocità o loop nel pannello laterale (o abbina un controller)." width="900">

1. **Aggiungi l'estensione Chrome.** Aggiungi [VJster dal Chrome Web Store](https://chromewebstore.google.com/detail/daohboebokfmamkblejcpbblfnaijgnb) (Chrome 116 o successivo).
2. **Apri il pannello laterale.** Fai clic sull'icona di VJster nella barra degli strumenti di Chrome.
3. **Avvia un video e prova.** Avvia un video YouTube in Chrome (ricarica una volta una scheda già aperta) e fai clic su una velocità o **Ripeti video** nel pannello laterale. Facoltativo: [Fadester for OBS](https://github.com/jbrick2070/streamdeck-fadester/releases/latest) per Stream Deck/OpenDeck, oppure Fadester Companion per TourBox/controller (Windows: [Microsoft Store](https://apps.microsoft.com/detail/9PN7D3P2X7F4); Mac TourBox: [pagina dei rilasci](https://github.com/jbrick2070/streamdeck-fadester/releases/latest), `arm64` per Apple Silicon, `x64` per Intel).

Tutto qui. OBS non deve essere aperto.

[Guida completa (in inglese)](../../vjster/INSTALL.md)

<a id="vjster-tourbox"></a>

## VJster con TourBox

L’unica estensione di Chrome di VJster funziona da Stream Deck, OpenDeck e TourBox. Con un TourBox è Fadester Companion stesso a gestire il collegamento con l’estensione.

1. **Prepara il TourBox.** Installa Fadester Companion e importa il suo preset: [Collegare un TourBox](../../../tourbox/README.md#connect-a-tourbox) (in inglese).
2. **Aggiungi l’estensione di Chrome.** Aggiungi [VJster dal Chrome Web Store](https://chromewebstore.google.com/detail/daohboebokfmamkblejcpbblfnaijgnb) e riproduci un video di YouTube in Chrome.
3. **Gira il Knob in rilievo.** La velocità del video segue. Tocca **Side** per tornare a 1x.

Tutto qui. OBS può restare chiuso.

[Guida completa (in inglese)](../../vjster/TOURBOX.md)
