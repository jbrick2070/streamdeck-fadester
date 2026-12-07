# Prise en main : Fadester Companion et VJster

[Fadester Companion](#companion) · [Manette de jeu](#gamepad) · [VJster](#vjster) · [VJster : installation](#vjster-install) · [VJster avec la TourBox](#vjster-tourbox)

<a id="companion"></a>

## Fadester Companion : une manette de jeu ou une TourBox pour OBS Studio

Fadester Companion vous permet de mixer les scènes d’OBS Studio sous Windows avec une manette Xbox ou une autre manette XInput, une TourBox grand format, ou les deux. La gâchette droite de la manette, ou le Dial plat de la TourBox, pilote le T-bar du Mode studio d’OBS.

<img src="../../../tourbox/companion-steps.svg" alt="Fadester Companion en trois étapes : 1, l’installer et l’ouvrir ; 2, dans OBS, activer le serveur WebSocket, et le voyant OBS de Fadester Companion passe au vert ; 3, préparer la scène suivante dans l’aperçu puis tirer la gâchette droite ou tourner le Dial de la TourBox : le T-bar d’OBS suit." width="900">

1. **Installez et ouvrez.** Obtenez **Fadester Companion** sur le [Microsoft Store](https://apps.microsoft.com/detail/9PN7D3P2X7F4) et ouvrez-le depuis le menu Démarrer. (Ou lancez **Fadester Suite Setup** depuis la [page des versions](https://github.com/jbrick2070/streamdeck-fadester/releases/latest) : il installe Fadester Companion avec les plugins OBS et le plugin Stream Deck.)
2. **Reliez-le à OBS.** Dans OBS, ouvrez **Outils → Paramètres du serveur WebSocket**, cochez **Activer le serveur WebSocket**, laissez **Utiliser l’authentification** coché et cliquez sur **OK**. Le voyant **OBS** en haut de Fadester Companion passe au vert. Orange ? Cliquez sur le bouton à côté : **Activer** active le Mode studio, **Montrez-moi** montre les clics dans OBS.
3. **Choisissez votre manette et faites le fondu.** Dans l’onglet **Configuration**, sous **2 Choisir un contrôleur**, cochez **Utiliser une manette Xbox ou XInput** (laissez **Mode facile**), puis cliquez sur **Arrêter** et **Démarrer**, en bas à gauche. Avec une TourBox, suivez plutôt [Connecter une TourBox](../../../tourbox/README.md#connect-a-tourbox) (en anglais). Appuyez sur le bas du pavé directionnel (TourBox : tournez **Scroll**) pour préparer la scène suivante dans l’aperçu, puis tirez la gâchette droite (TourBox : tournez le **Dial** plat) : le T-bar d’OBS suit, et une fois au bout, l’aperçu passe au programme.

C’est tout.

[Guide complet (en anglais)](../../../tourbox/README.md)

<a id="gamepad"></a>

## Manette de jeu

Pilotez OBS avec une manette Xbox (ou toute manette compatible XInput) : la gâchette droite est un vrai T-bar, les boutons préparent une scène dans l’aperçu et envoient l’aperçu au programme. Cela fonctionne dans Fadester Companion sous Windows.

<img src="../../gamepad/controller-map.svg" alt="Les commandes par défaut d’une manette XInput : la gâchette droite est le T-bar, A envoie l’aperçu au programme, B coupe, haut et bas du pavé directionnel mettent la scène précédente ou suivante dans l’aperçu, gauche et droite règlent la musique, la gâchette gauche baisse la musique, View annule un fondu manuel et Menu active ou coupe la boucle vidéo VJster." width="900">

1. **Branchez la manette et autorisez la connexion d’OBS.** Branchez la manette (USB ou Xbox Wireless ; Windows n’a besoin d’aucun autre pilote). Dans OBS, ouvrez **Outils → Paramètres du serveur WebSocket**, cochez **Activer le serveur WebSocket**, laissez **Utiliser l’authentification** coché et cliquez sur **OK**.
2. **Ouvrez Fadester Companion** ([Microsoft Store](https://apps.microsoft.com/detail/9PN7D3P2X7F4), puis le menu Démarrer ; [guide de configuration (en anglais)](../../../tourbox/README.md)). Le voyant **OBS** en haut passe au vert (orange : cliquez sur **Montrez-moi** à côté). Si le voyant **Manette** indique qu’elle est branchée mais non utilisée, cliquez sur **L’utiliser**. Sinon, dans l’onglet **Configuration**, sous **2 Choisir un contrôleur**, cochez **Utiliser une manette Xbox ou XInput**, laissez **Mode facile** coché et cliquez sur **Démarrer** si le voyant **Commandes** n’est pas vert.
3. **Faites le fondu.** Dans OBS 33, activez le **Mode studio**, choisissez la transition **Fondu** et appuyez sur le bas du pavé directionnel pour préparer la scène suivante dans l’aperçu. Tirez la gâchette droite à moitié : le T-bar d’OBS suit. Relâchez : il revient. Tirez jusqu’au bout : l’aperçu passe au programme.

C’est tout. Les voyants en haut affichent *Manette : connectée* et *Commandes : actives*.

[Guide complet (en anglais)](../../gamepad/README.md)

<a id="vjster"></a>

## VJster

**VJster 1.8.0** contrôle la vitesse et la boucle d'une vidéo YouTube directement depuis le panneau latéral de Chrome — ou depuis votre Stream Deck, OpenDeck, TourBox, manette Xbox ou Fadester Desk. Il fonctionne dans un onglet Chrome, dans une source Navigateur web d'OBS ou les deux ; rien ne quitte cet ordinateur.

<img src="../../vjster/install-steps.svg" alt="VJster en trois étapes : 1, ajouter l'extension VJster depuis le Chrome Web Store ; 2, cliquer sur l'icône VJster pour ouvrir le panneau latéral ; 3, lancer une vidéo YouTube et régler vitesse ou boucle dans le panneau latéral (ou associer un contrôleur)." width="900">

1. **Ajoutez l'extension Chrome.** Ajoutez [VJster depuis le Chrome Web Store](https://chromewebstore.google.com/detail/daohboebokfmamkblejcpbblfnaijgnb) (Chrome 116 ou ultérieur).
2. **Ouvrez le panneau latéral.** Cliquez sur l'icône de VJster dans la barre d'outils de Chrome. Il fonctionne seul, sans application matérielle ni OBS.
3. **Lancez une vidéo et essayez.** Lancez une vidéo YouTube dans Chrome (rechargez une fois un onglet déjà ouvert), puis cliquez sur une vitesse ou sur **Boucler la vidéo** dans le panneau latéral.

**Optionnel : associez un contrôleur.** Pour Stream Deck ou OpenDeck, installez **Fadester for OBS** depuis la [page des versions](https://github.com/jbrick2070/streamdeck-fadester/releases/latest) (il inclut déjà les actions VJster). Pour TourBox ou manette Xbox, installez **Fadester Companion** : sous Windows depuis le [Microsoft Store](https://apps.microsoft.com/detail/9PN7D3P2X7F4), sous macOS (TourBox) depuis la [page des versions](https://github.com/jbrick2070/streamdeck-fadester/releases/latest) (`arm64` pour Apple Silicon, `x64` pour Intel).

C'est tout. Si une touche affiche **EXTENSION ARRÊTÉE**, voyez *When something is off* dans [INSTALL.md](../../vjster/INSTALL.md#when-something-is-off) (en anglais).

[Guide complet (en anglais)](../../vjster/README.md)

<a id="vjster-install"></a>

## VJster : installation

Avec VJster, modifiez la vitesse, la boucle et la qualité d'une vidéo YouTube depuis le panneau latéral de Chrome, ou avec votre Stream Deck, OpenDeck, TourBox ou manette de jeu.

<img src="../../vjster/install-steps.svg" alt="VJster en trois étapes : 1, ajouter l'extension VJster depuis le Chrome Web Store ; 2, cliquer sur l'icône VJster pour ouvrir le panneau latéral ; 3, lancer une vidéo YouTube et régler vitesse ou boucle dans le panneau latéral (ou associer un contrôleur)." width="900">

1. **Ajoutez l'extension Chrome.** Ajoutez [VJster depuis le Chrome Web Store](https://chromewebstore.google.com/detail/daohboebokfmamkblejcpbblfnaijgnb) (Chrome 116 ou ultérieur).
2. **Ouvrez le panneau latéral.** Cliquez sur l'icône de VJster dans la barre d'outils de Chrome.
3. **Lancez une vidéo et essayez.** Lancez une vidéo YouTube dans Chrome (rechargez une fois un onglet déjà ouvert) et cliquez sur une vitesse ou **Boucler la vidéo** dans le panneau latéral. Optionnel : [Fadester for OBS](https://github.com/jbrick2070/streamdeck-fadester/releases/latest) pour Stream Deck/OpenDeck, ou Fadester Companion pour TourBox/manette (Windows : [Microsoft Store](https://apps.microsoft.com/detail/9PN7D3P2X7F4) ; Mac TourBox : [page des versions](https://github.com/jbrick2070/streamdeck-fadester/releases/latest), `arm64` pour Apple Silicon, `x64` pour Intel).

C'est tout. OBS n'a pas besoin d'être ouvert.

[Guide complet (en anglais)](../../vjster/INSTALL.md)

<a id="vjster-tourbox"></a>

## VJster avec la TourBox

L’unique extension Chrome VJster fonctionne depuis Stream Deck, OpenDeck et la TourBox. Avec une TourBox, Fadester Companion héberge lui-même la liaison de l’extension.

1. **Configurez la TourBox.** Installez Fadester Companion et importez son préréglage : [Connecter une TourBox](../../../tourbox/README.md#connect-a-tourbox) (en anglais).
2. **Ajoutez l’extension Chrome.** Ajoutez [VJster depuis le Chrome Web Store](https://chromewebstore.google.com/detail/daohboebokfmamkblejcpbblfnaijgnb) et lisez une vidéo YouTube dans Chrome.
3. **Tournez le Knob en relief.** La vitesse de la vidéo suit. Appuyez brièvement sur **Side** pour revenir à 1x.

C’est tout. OBS peut rester fermé.

[Guide complet (en anglais)](../../vjster/TOURBOX.md)
