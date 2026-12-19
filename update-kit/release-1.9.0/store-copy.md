# Store copy for Fadester Suite 1.9.0

**Drafts in 13 languages. No native speaker has reviewed these texts.** Copy only the text inside each block into the named field. Use English for the existing English listings and the other versions where a matching locale is enabled. Each Microsoft Store link opens the matching 1.9.0 release notes.

## Submission notes for the owner

- **Elgato Maker Console.** Confirm the existing product ID `io.github.jbrick2070.fadester-for-obs` and its current version. Choose **Create version** and select `io.github.jbrick2070.fadester-for-obs.streamDeckPlugin` from the v1.9.0 release. Use the English release notes below and check the [General tab description and screenshots](../../PUBLISHING.md#elgato-marketplace). The [support and setup link](https://jbrick2070.github.io/streamdeck-fadester/help/) opens in the reader’s language.
- **Chrome Web Store.** Check the current and pending versions for `daohboebokfmamkblejcpbblfnaijgnb`. Use both paragraphs in the detailed description field. The extension supplies the localized short description. See [permission details](../../docs/vjster/STORE.md#3-what-to-paste) and [VJster privacy](../../docs/vjster/PRIVACY.md).
- **Mac App Store.** Check the existing 13 descriptions before using any draft for `io.github.jbrick2070.fadester-companion`. Keep the existing translations if accurate. This app has no previous live Mac version. See [App Review instructions and screenshots](../../tourbox/macos/panel/store/LISTING.md).
- **Microsoft Store.** Use the linked What’s New fields for `9PN7D3P2X7F4`. [English listing](../../tourbox/store/LISTING.md) · [Twelve additional listings](../../tourbox/store/LISTING-translations.md).

### Optional notes for Elgato review

```text
Open the settings for a Fadester for OBS action to find “Check for updates once a day”. The plugin asks GitHub for the latest release number. GitHub sees the app name, version and IP address. If the request gets no HTTP response, the plugin can retry after an hour. The Download link opens the release page in a browser. Installation is manual.

For VJster, open a VJster action’s settings and connect the Chrome extension on the same computer. The status line follows the connection. The port field accepts 1024 through 65535.
```

### Optional notes for Chrome review

```text
VJster 1.9.0 retains the all-sites permission from 1.8.1 so the Side Panel can control playback speed and loops on sites with compatible video players. The scripting permission lets VJster add its packaged scripts to those pages, including tabs open during an update. Open the Side Panel from the toolbar and play a video to try the controls. Turning off the all-sites option in VJster settings limits controls to YouTube. Chrome may retain the site permission. Controller software is optional and connects only on this computer.
```

### Optional notes for Mac App Review

```text
To try the controls without a TourBox, enable the authenticated WebSocket server in OBS Studio and connect through the app’s Setup tab. Add two scenes and enable Studio Mode. Press Control+Option+Shift+F6 to select the next scene in Preview and Control+Option+Shift+F7 to fade to it. On some keyboards, hold Fn as well. Standard fades and cuts work with OBS alone. The optional manual T-bar requires the Midi Fadester plugin. This Mac App Store build connects locally and does not check GitHub for updates.
```

## English (en)

### Chrome Web Store · VJster · Description and update

```text
Control playback from Chrome’s Side Panel while keeping the video clear. On most video sites you can pause, change speed, loop a whole clip or repeat a section between A and B. YouTube quality controls appear when the player supports them. No controller is required.

VJster 1.9.0 reconnects to open video tabs after an update and keeps the same site permissions as 1.8.1. Turn off the all-sites option in VJster settings to limit control to YouTube. If a tab fails to respond, the panel shows an error after two seconds.
```

### Elgato Maker Console · Fadester for OBS · Release notes

```text
Fadester for OBS 1.9.0 checks GitHub once a day by default and shows a Download link when a newer version is available. To opt out, turn off “Check for updates once a day” in the action settings. VJster now updates the connection status automatically and accepts port numbers from 1024 to 65535.
```

### Mac App Store · Fadester Companion · Description

```text
Control OBS Studio on your Mac with a TourBox. Scroll through scenes in Preview, switch with a cut or a fade, lower the music and mute the microphone.

Fadester Companion connects to OBS on this Mac. You need TourBox Console and OBS Studio 28 or later with its WebSocket server enabled. To move the T-bar with the Dial, enable Studio Mode and install the free Midi Fadester plugin in OBS.
```

[Microsoft Store · Fadester Companion · What’s New 1.9.0 (en)](../../tourbox/store/LISTING.md#L23-L27)

## Deutsch (de)

### Chrome Web Store · VJster · Description and update

```text
Steuern Sie die Wiedergabe über die Seitenleiste von Chrome, ohne das Video zu verdecken. Auf den meisten Videoseiten können Sie pausieren, das Tempo ändern und einen ganzen Clip oder einen Abschnitt zwischen A und B wiederholen. Auf YouTube können Sie die Bildqualität ändern, wenn der Player dies unterstützt. Ein Controller ist optional.

VJster 1.9.0 verbindet sich nach dem Update wieder mit offenen Video-Tabs. Die Websiteberechtigungen bleiben wie in 1.8.1. Deaktivieren Sie in VJster die Steuerung auf allen Websites, um sie auf YouTube zu beschränken. Antwortet ein Tab nicht, erscheint nach zwei Sekunden eine Fehlermeldung in der Seitenleiste.
```

### Elgato Maker Console · Fadester for OBS · Release notes

```text
Fadester for OBS 1.9.0 prüft standardmäßig einmal täglich auf GitHub, ob eine neue Version verfügbar ist. In diesem Fall erscheint der Link „Herunterladen“. In den Aktionseinstellungen können Sie „Einmal am Tag nach Updates suchen“ deaktivieren. VJster aktualisiert den Verbindungsstatus automatisch und akzeptiert Ports von 1024 bis 65535.
```

### Mac App Store · Fadester Companion · Description

```text
Steuern Sie OBS Studio auf Ihrem Mac mit einer TourBox. Blättern Sie mit dem Scrollrad durch die Szenen in der Vorschau, wechseln Sie per Schnitt oder Überblendung, senken Sie die Musik ab und schalten Sie das Mikrofon stumm.

Fadester Companion verbindet sich mit OBS auf diesem Mac. Sie benötigen TourBox Console und OBS Studio ab Version 28 mit aktiviertem WebSocket-Server. Um den T-Bar mit dem Dial zu bewegen, aktivieren Sie den Studio-Modus und installieren Sie das kostenlose Plugin Midi Fadester in OBS.
```

[Microsoft Store · Fadester Companion · What’s New 1.9.0 (de)](../../tourbox/store/LISTING-translations.md#L23-L25)

## Español (es)

### Chrome Web Store · VJster · Description and update

```text
Controla la reproducción desde el panel lateral de Chrome sin tapar el vídeo. En la mayoría de los sitios de vídeo puedes pausar, cambiar la velocidad y repetir un clip entero o un tramo entre A y B. En YouTube también puedes ajustar la calidad si el reproductor lo permite. No necesitas un mando.

VJster 1.9.0 vuelve a conectarse a las pestañas de vídeo abiertas tras la actualización y mantiene los permisos de acceso a sitios de la versión 1.8.1. Desactiva el control en todos los sitios en los ajustes de VJster para limitarlo a YouTube. Si una pestaña no responde, el panel muestra un error al cabo de dos segundos.
```

### Elgato Maker Console · Fadester for OBS · Release notes

```text
Por defecto, Fadester for OBS 1.9.0 consulta GitHub una vez al día y muestra el enlace «Descargar» si hay una versión más reciente. Puedes desactivar «Buscar actualizaciones una vez al día» en los ajustes de la acción. VJster actualiza automáticamente el estado de la conexión y admite puertos del 1024 al 65535.
```

### Mac App Store · Fadester Companion · Description

```text
Controla OBS Studio en tu Mac con un TourBox. Usa la rueda para recorrer las escenas en Vista previa, cambia de escena con un corte o un fundido, baja el volumen de la música y silencia el micrófono.

Fadester Companion se conecta a OBS en este Mac. Necesitas TourBox Console y OBS Studio 28 o posterior con el servidor WebSocket activado. Para mover el T-bar con el Dial, activa el modo Estudio e instala el plugin gratuito Midi Fadester en OBS.
```

[Microsoft Store · Fadester Companion · What’s New 1.9.0 (es)](../../tourbox/store/LISTING-translations.md#L59-L61)

## Français (fr)

### Chrome Web Store · VJster · Description and update

```text
Pilotez la lecture depuis le panneau latéral de Chrome sans masquer la vidéo. Sur la plupart des sites vidéo, vous pouvez mettre la lecture en pause, modifier la vitesse et répéter un clip entier ou un passage entre A et B. Sur YouTube, vous pouvez aussi régler la qualité si le lecteur le permet. Aucun contrôleur n’est nécessaire.

Après la mise à jour, VJster 1.9.0 se reconnecte aux onglets vidéo ouverts et conserve les mêmes autorisations d’accès aux sites que la version 1.8.1. Pour limiter les commandes à YouTube, désactivez le contrôle sur tous les sites dans les paramètres de VJster. Si un onglet ne répond pas, le panneau affiche une erreur après deux secondes.
```

### Elgato Maker Console · Fadester for OBS · Release notes

```text
Par défaut, Fadester for OBS 1.9.0 consulte GitHub une fois par jour et affiche le lien « Télécharger » si une nouvelle version est disponible. Vous pouvez désactiver « Rechercher les mises à jour une fois par jour » dans les paramètres de l’action. VJster actualise automatiquement l’état de la connexion et accepte les ports de 1024 à 65535.
```

### Mac App Store · Fadester Companion · Description

```text
Pilotez OBS Studio sur votre Mac avec un TourBox. Parcourez les scènes dans l’aperçu avec la molette, changez de scène par une coupe ou un fondu, baissez la musique et coupez le micro.

Fadester Companion se connecte à OBS sur ce Mac. Vous avez besoin de TourBox Console et d’OBS Studio 28 ou version ultérieure avec le serveur WebSocket activé. Pour déplacer le T-bar avec le Dial, activez le mode Studio et installez le module gratuit Midi Fadester dans OBS.
```

[Microsoft Store · Fadester Companion · What’s New 1.9.0 (fr)](../../tourbox/store/LISTING-translations.md#L95-L97)

## Italiano (it)

### Chrome Web Store · VJster · Description and update

```text
Controlla la riproduzione dal riquadro laterale di Chrome senza coprire il video. Sulla maggior parte dei siti video puoi mettere in pausa, cambiare velocità e ripetere un intero filmato o un tratto tra A e B. Su YouTube puoi anche regolare la qualità se il lettore lo consente. Non serve un controller.

Dopo l’aggiornamento, VJster 1.9.0 si ricollega alle schede video aperte e mantiene le stesse autorizzazioni di accesso ai siti della versione 1.8.1. Per limitare i comandi a YouTube, disattiva il controllo su tutti i siti nelle impostazioni di VJster. Se una scheda non risponde, dopo due secondi il riquadro mostra un errore.
```

### Elgato Maker Console · Fadester for OBS · Release notes

```text
Per impostazione predefinita, Fadester for OBS 1.9.0 controlla GitHub una volta al giorno e mostra il link «Scarica» se è disponibile una versione più recente. Puoi disattivare «Cerca aggiornamenti una volta al giorno» nelle impostazioni dell’azione. VJster aggiorna automaticamente lo stato della connessione e accetta porte da 1024 a 65535.
```

### Mac App Store · Fadester Companion · Description

```text
Controlla OBS Studio sul Mac con un TourBox. Usa la rotella per scorrere le scene in Anteprima, cambia scena con uno stacco o una dissolvenza, abbassa il volume della musica e disattiva il microfono.

Fadester Companion si collega a OBS su questo Mac. Servono TourBox Console e OBS Studio 28 o successivo con il server WebSocket attivo. Per muovere il T-bar con il Dial, attiva la modalità Studio e installa in OBS il plugin gratuito Midi Fadester.
```

[Microsoft Store · Fadester Companion · What’s New 1.9.0 (it)](../../tourbox/store/LISTING-translations.md#L131-L133)

## 日本語 (ja)

### Chrome Web Store · VJster · Description and update

```text
動画に操作ボタンを重ねずに、Chrome のサイドパネルから再生を操作できます。多くの動画サイトで、一時停止、再生速度の変更、動画全体や A–B 区間の繰り返し再生ができます。YouTube では、プレーヤーが対応していれば画質も変更できます。コントローラーは不要です。

VJster 1.9.0 は更新後に、開いている動画タブに再接続します。サイトへのアクセス権限は 1.8.1 と同じです。YouTube のみに限定するには、VJster の設定ですべてのサイトの動画を操作するオプションをオフにしてください。タブから 2 秒間応答がない場合は、サイドパネルにエラーが表示されます。
```

### Elgato Maker Console · Fadester for OBS · Release notes

```text
Fadester for OBS 1.9.0 は初期設定で 1 日 1 回 GitHub を確認し、新しいバージョンがあると「ダウンロード」リンクを表示します。アクション設定の「1 日 1 回アップデートを確認する」でオフにできます。VJster では接続状態が自動で更新され、ポート番号は 1024～65535 の範囲で設定できます。
```

### Mac App Store · Fadester Companion · Description

```text
TourBox で Mac の OBS Studio を操作できます。スクロールホイールでプレビューのシーンを選び、カットやフェードで切り替えられます。音楽の音量を下げたり、マイクをミュートしたりすることもできます。

Fadester Companion は同じ Mac 上の OBS に接続します。TourBox Console と、WebSocket サーバーを有効にした OBS Studio 28 以降が必要です。Dial で T バーを操作するには、スタジオモードを有効にして、無料の Midi Fadester プラグインを OBS にインストールしてください。
```

[Microsoft Store · Fadester Companion · What’s New 1.9.0 (ja)](../../tourbox/store/LISTING-translations.md#L167-L169)

## 한국어 (ko)

### Chrome Web Store · VJster · Description and update

```text
영상 화면을 가리지 않고 Chrome 사이드 패널에서 재생을 제어하세요. 대부분의 동영상 사이트에서 재생을 일시 중지하고 속도를 바꾸거나 영상 전체 또는 A–B 구간을 반복할 수 있습니다. YouTube에서는 플레이어가 지원하는 경우 화질도 바꿀 수 있습니다. 별도의 컨트롤러가 필요 없습니다.

VJster 1.9.0은 업데이트 후 열려 있는 동영상 탭에 다시 연결합니다. 사이트 액세스 권한은 1.8.1과 같습니다. YouTube에서만 사용하려면 VJster 설정에서 모든 사이트의 동영상을 조절하는 옵션을 끄세요. 탭이 2초 동안 응답하지 않으면 사이드 패널에 오류가 표시됩니다.
```

### Elgato Maker Console · Fadester for OBS · Release notes

```text
Fadester for OBS 1.9.0은 기본적으로 하루에 한 번 GitHub를 확인하고 새 버전이 있으면 ‘다운로드’ 링크를 표시합니다. 동작 설정에서 ‘하루에 한 번 업데이트 확인’을 끌 수 있습니다. VJster는 연결 상태를 자동으로 갱신하며 포트 번호는 1024부터 65535까지 설정할 수 있습니다.
```

### Mac App Store · Fadester Companion · Description

```text
TourBox로 Mac의 OBS Studio를 제어하세요. 스크롤 휠로 미리보기에서 장면을 고르고 컷이나 페이드로 전환할 수 있습니다. 음악 소리를 줄이고 마이크를 음소거할 수도 있습니다.

Fadester Companion은 같은 Mac의 OBS에 연결합니다. TourBox Console과 WebSocket 서버를 켠 OBS Studio 28 이상이 필요합니다. Dial로 T바를 움직이려면 스튜디오 모드를 켜고 OBS에 무료 Midi Fadester 플러그인을 설치하세요.
```

[Microsoft Store · Fadester Companion · What’s New 1.9.0 (ko)](../../tourbox/store/LISTING-translations.md#L203-L205)

## Русский (ru)

### Chrome Web Store · VJster · Description and update

```text
Управляйте воспроизведением на боковой панели Chrome, не закрывая видео. На большинстве видеосайтов можно поставить видео на паузу, изменить скорость и повторять весь ролик или отрезок между точками A и B. На YouTube можно менять качество, если плеер это поддерживает. Контроллер не требуется.

После обновления VJster 1.9.0 снова подключается к открытым вкладкам с видео. Разрешения на доступ к сайтам остались такими же, как в версии 1.8.1. Чтобы ограничить управление YouTube, отключите в настройках VJster управление видео на всех сайтах. Если вкладка не отвечает две секунды, на боковой панели появляется сообщение об ошибке.
```

### Elgato Maker Console · Fadester for OBS · Release notes

```text
По умолчанию Fadester for OBS 1.9.0 раз в день проверяет обновления на GitHub. Если есть новая версия, появляется ссылка «Скачать». В настройках действия можно отключить параметр «Проверять обновления раз в день». VJster автоматически обновляет состояние подключения и допускает номера портов от 1024 до 65535.
```

### Mac App Store · Fadester Companion · Description

```text
Управляйте OBS Studio на Mac с помощью TourBox. Выбирайте сцены в окне предпросмотра колёсиком прокрутки, переключайтесь между ними мгновенно или плавно, приглушайте музыку и выключайте микрофон.

Fadester Companion подключается к OBS на этом же Mac. Нужны TourBox Console и OBS Studio 28 или новее с включённым сервером WebSocket. Чтобы управлять T-баром с помощью Dial, включите режим студии и установите в OBS бесплатный плагин Midi Fadester.
```

[Microsoft Store · Fadester Companion · What’s New 1.9.0 (ru)](../../tourbox/store/LISTING-translations.md#L239-L241)

## 简体中文 (zh-CN)

### Chrome Web Store · VJster · Description and update

```text
在 Chrome 侧边栏中控制播放，不遮挡视频画面。在大多数视频网站上，你可以暂停、调节播放速度、循环播放整段视频或重复播放 A 到 B 之间的片段。在 YouTube 上，如果播放器支持，还可以调整画质。无需额外的控制器。

VJster 1.9.0 更新后会重新连接已打开的视频标签页。网站访问权限与 1.8.1 相同。若只想控制 YouTube 视频，请在 VJster 设置中关闭控制所有网站视频的选项。如果标签页在两秒内没有响应，侧边栏会显示错误提示。
```

### Elgato Maker Console · Fadester for OBS · Release notes

```text
Fadester for OBS 1.9.0 默认每天向 GitHub 检查一次更新。有新版本时会显示“下载”链接。你可以在操作设置中关闭“每天检查一次更新”。VJster 现在会自动更新连接状态，可设置的端口号范围为 1024 到 65535。
```

### Mac App Store · Fadester Companion · Description

```text
用 TourBox 控制 Mac 上的 OBS Studio。转动滚轮即可在预览中选择场景，通过硬切或渐变切换场景。你还可以调低音乐音量或将麦克风静音。

Fadester Companion 连接到同一台 Mac 上的 OBS。你需要安装 TourBox Console 和 OBS Studio 28 或更高版本，并启用 OBS 的 WebSocket 服务器。若要用 Dial 移动 T-bar，请开启工作室模式并在 OBS 中安装免费的 Midi Fadester 插件。
```

[Microsoft Store · Fadester Companion · What’s New 1.9.0 (zh-CN)](../../tourbox/store/LISTING-translations.md#L275-L277)

## 繁體中文 (zh-TW)

### Chrome Web Store · VJster · Description and update

```text
從 Chrome 側邊欄控制播放，不遮住影片畫面。在大多數影音網站上，你可以暫停播放、調整速度、循環播放整部影片，或重複播放 A 到 B 之間的片段。在 YouTube 上，如果播放器支援，還能調整畫質。無需額外的控制器。

VJster 1.9.0 更新後會重新連線至已開啟的影片分頁。網站存取權限與 1.8.1 相同。若只想控制 YouTube 影片，請在 VJster 設定中關閉控制所有網站影片的選項。如果分頁在兩秒內沒有回應，側邊欄就會顯示錯誤訊息。
```

### Elgato Maker Console · Fadester for OBS · Release notes

```text
Fadester for OBS 1.9.0 預設每天向 GitHub 檢查一次更新。有新版本時會顯示「下載」連結。你可以在動作設定中關閉「每天檢查一次更新」。VJster 現在會自動更新連線狀態，可設定的連接埠號碼範圍為 1024 到 65535。
```

### Mac App Store · Fadester Companion · Description

```text
用 TourBox 控制 Mac 上的 OBS Studio。轉動滾輪即可在預覽中選擇場景，再以直接切換或淡化效果切換場景。你也可以調低音樂音量或將麥克風靜音。

Fadester Companion 會連線到同一部 Mac 上的 OBS。你需要安裝 TourBox Console 和 OBS Studio 28 或更新版本，並啟用 OBS 的 WebSocket 伺服器。若要用 Dial 移動 T-bar，請開啟工作室模式並在 OBS 中安裝免費的 Midi Fadester 外掛程式。
```

[Microsoft Store · Fadester Companion · What’s New 1.9.0 (zh-TW)](../../tourbox/store/LISTING-translations.md#L311-L313)

## Nederlands (nl)

### Chrome Web Store · VJster · Description and update

```text
Bedien de video vanuit het zijpaneel van Chrome zonder het beeld te bedekken. Op de meeste videosites kun je pauzeren, de snelheid aanpassen en een hele clip of een fragment tussen A en B herhalen. Op YouTube kun je ook de beeldkwaliteit aanpassen als de speler dat ondersteunt. Je hebt geen controller nodig.

VJster 1.9.0 maakt na de update opnieuw verbinding met geopende videotabbladen. De toegangsrechten voor websites zijn gelijk aan die van 1.8.1. Wil je alleen YouTube bedienen, schakel dan in de instellingen van VJster de bediening op alle websites uit. Reageert een tabblad niet, dan verschijnt na twee seconden een foutmelding in het zijpaneel.
```

### Elgato Maker Console · Fadester for OBS · Release notes

```text
Fadester for OBS 1.9.0 controleert standaard één keer per dag op GitHub of er een nieuwe versie is. Zo ja, dan verschijnt de link ‘Downloaden’. Je kunt ‘Eén keer per dag naar updates zoeken’ uitschakelen in de actie-instellingen. VJster werkt de verbindingsstatus automatisch bij en accepteert poortnummers van 1024 tot en met 65535.
```

### Mac App Store · Fadester Companion · Description

```text
Bedien OBS Studio op je Mac met een TourBox. Kies met het scrolwiel een scène in de voorvertoning, wissel met een cut of fade, zet de muziek zachter en demp de microfoon.

Fadester Companion maakt verbinding met OBS op dezelfde Mac. Je hebt TourBox Console en OBS Studio 28 of hoger nodig met de WebSocket-server ingeschakeld. Wil je de T-bar bedienen met de Dial, schakel dan de studiomodus in en installeer de gratis plug-in Midi Fadester in OBS.
```

[Microsoft Store · Fadester Companion · What’s New 1.9.0 (nl)](../../tourbox/store/LISTING-translations.md#L347-L349)

## Português do Brasil (pt-BR)

### Chrome Web Store · VJster · Description and update

```text
Controle a reprodução pelo painel lateral do Chrome sem cobrir o vídeo. Na maioria dos sites de vídeo, você pode pausar, ajustar a velocidade e repetir o clipe inteiro ou um trecho entre A e B. No YouTube, também é possível ajustar a qualidade quando o player permite. Não é preciso ter um controle físico.

Após a atualização, o VJster 1.9.0 se reconecta às guias de vídeo abertas e mantém as mesmas permissões de acesso a sites da versão 1.8.1. Para limitar os comandos ao YouTube, desative o controle em todos os sites nas configurações do VJster. Se uma guia não responder, o painel exibirá um erro após dois segundos.
```

### Elgato Maker Console · Fadester for OBS · Release notes

```text
Por padrão, o Fadester for OBS 1.9.0 consulta o GitHub uma vez por dia e mostra o link “Baixar” quando há uma versão mais recente. Você pode desativar “Verificar atualizações uma vez por dia” nas configurações da ação. O VJster atualiza o status da conexão automaticamente e aceita portas de 1024 a 65535.
```

### Mac App Store · Fadester Companion · Description

```text
Controle o OBS Studio no Mac com um TourBox. Use a roda de rolagem para escolher uma cena na pré-visualização, alterne entre cenas com um corte ou uma transição suave, reduza o volume da música e silencie o microfone.

O Fadester Companion se conecta ao OBS no mesmo Mac. Você precisa do TourBox Console e do OBS Studio 28 ou posterior com o servidor WebSocket ativado. Para mover o T-bar com o Dial, ative o modo Estúdio e instale o plugin gratuito Midi Fadester no OBS.
```

[Microsoft Store · Fadester Companion · What’s New 1.9.0 (pt-BR)](../../tourbox/store/LISTING-translations.md#L383-L385)

## Türkçe (tr)

### Chrome Web Store · VJster · Description and update

```text
Videonun görüntüsünü kapatmadan Chrome’un yan panelinden oynatmayı yönetin. Çoğu video sitesinde oynatmayı duraklatabilir, hızı değiştirebilir, klibin tamamını veya A ile B arasındaki bölümü tekrarlayabilirsiniz. YouTube’da oynatıcı destekliyorsa görüntü kalitesini de değiştirebilirsiniz. Ek bir denetleyici gerekmez.

VJster 1.9.0 güncellemeden sonra açık video sekmelerine yeniden bağlanır. Site erişim izinleri 1.8.1 sürümündekiyle aynıdır. Denetimi YouTube ile sınırlamak için VJster ayarlarında tüm sitelerde video denetimi seçeneğini kapatın. Bir sekme iki saniye içinde yanıt vermezse yan panelde hata mesajı görünür.
```

### Elgato Maker Console · Fadester for OBS · Release notes

```text
Fadester for OBS 1.9.0 varsayılan olarak günde bir kez GitHub’da güncellemeleri denetler. Yeni bir sürüm varsa “İndir” bağlantısı görünür. Eylem ayarlarında “Güncellemeleri günde bir kez denetle” seçeneğini kapatabilirsiniz. VJster bağlantı durumunu otomatik olarak günceller ve 1024 ile 65535 arasındaki bağlantı noktası numaralarını kabul eder.
```

### Mac App Store · Fadester Companion · Description

```text
TourBox ile Mac’inizde OBS Studio’yu yönetin. Kaydırma tekerleğiyle önizlemede bir sahne seçin, sahneler arasında kesme veya soldurma ile geçiş yapın, müziğin sesini kısın ve mikrofonu sessize alın.

Fadester Companion aynı Mac’te çalışan OBS’ye bağlanır. TourBox Console ve WebSocket sunucusu etkinleştirilmiş OBS Studio 28 veya daha yeni bir sürüm gerekir. T-bar’ı Dial ile hareket ettirmek için Stüdyo Modu’nu açın ve OBS’ye ücretsiz Midi Fadester eklentisini yükleyin.
```

[Microsoft Store · Fadester Companion · What’s New 1.9.0 (tr)](../../tourbox/store/LISTING-translations.md#L419-L421)
