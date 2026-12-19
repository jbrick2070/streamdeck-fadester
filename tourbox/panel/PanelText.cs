using System;
using System.Collections.Generic;
using System.Globalization;
using System.IO;
using System.Linq;
using System.Text.RegularExpressions;

namespace Fadester.TourBox {
  internal sealed class PanelText {
    static readonly string[] Locales = { "en", "es", "fr", "zh-CN" };
    /** Every language the panel has, built-in ones first. */
    internal static IEnumerable<string> AllLocales { get { return Locales.Concat(PanelExtraText.Messages.Keys); } }
    const string PresetName = "OBS Fadester for TourBox.tb";
    static readonly Regex Placeholder = new Regex(@"\{\d+\}");
    readonly Dictionary<string,string> extra;

    // English, Spanish, French, Simplified Chinese here; the other nine languages are in PanelExtraText.cs. Keep OBS names, paths and
    // bridge protocol values outside the catalog; placeholders hold runtime values.
    static readonly Dictionary<string, string[]> Messages = new Dictionary<string, string[]> {
      { "alreadyOpen", new[] { "Fadester Companion is already open. Check the taskbar.", "Fadester Companion ya está abierto. Comprueba la barra de tareas.", "Fadester Companion est déjà ouvert. Vérifiez la barre des tâches.", "Fadester Companion 已打开。请查看任务栏。" } },
      { "lookingForObs", new[] { "Looking for OBS on this PC…", "Buscando OBS en este equipo…", "Recherche d’OBS sur ce PC…", "正在此电脑上查找 OBS…" } },
      { "setup", new[] { "Setup", "Configuración", "Configuration", "设置" } },
      { "importHint", new[] { "Skip this part if you have no TourBox. The button below copies the preset’s path and opens TourBox Console. Do not double-click the .tb file: Windows cannot open it. Then turn Auto Switch off in TourBox Console and select the preset. Press Tour to open the production menu.", "Sin TourBox, omite esta parte. El botón de abajo copia la ruta del preajuste y abre TourBox Console. No hagas doble clic en el archivo .tb: Windows no puede abrirlo. Después desactiva Auto Switch en TourBox Console y selecciona el preajuste. Pulsa Tour para abrir el menú de producción.", "Sans TourBox, passez cette partie. Le bouton ci-dessous copie le chemin du préréglage et ouvre TourBox Console. Ne double-cliquez pas sur le fichier .tb : Windows ne peut pas l’ouvrir. Désactivez ensuite Auto Switch dans TourBox Console et sélectionnez le préréglage. Appuyez sur Tour pour ouvrir le menu de production.", "没有 TourBox 可跳过这一部分。下方按钮会复制预设路径并打开 TourBox Console。不要双击 .tb 文件：Windows 无法打开它。然后在 TourBox Console 中关闭 Auto Switch 并选择该预设。按 Tour 键可打开制作菜单。" } },
      { "openPreset", new[] { "Import into TourBox Console", "Importar en TourBox Console", "Importer dans TourBox Console", "导入到 TourBox Console" } },
      { "importCopied", new[] { "Path copied. In TourBox Console, click Import at the top of Preset List, press Ctrl+V, then Enter, turn Auto Switch off and select the preset. To update a preset you already imported, select it and use Import in its own menu instead.", "Ruta copiada. En TourBox Console, haz clic en Import arriba de Preset List, pulsa Ctrl+V y luego Intro, desactiva Auto Switch y selecciona el preajuste. Para actualizar un preajuste ya importado, selecciónalo y usa Import en su propio menú.", "Chemin copié. Dans TourBox Console, cliquez sur Import en haut de Preset List, appuyez sur Ctrl+V puis Entrée, désactivez Auto Switch et sélectionnez le préréglage. Pour mettre à jour un préréglage déjà importé, sélectionnez-le et utilisez Import dans son propre menu.", "路径已复制。在 TourBox Console 中点击 Preset List 上方的 Import，按 Ctrl+V 再按 Enter，关闭 Auto Switch 并选择该预设。要更新已导入的预设，请选中它并改用其自身菜单中的 Import。" } },
      { "importManual", new[] { "The path could not be copied. In TourBox Console, click Import and open: {0}", "No se pudo copiar la ruta. En TourBox Console, haz clic en Import y abre: {0}", "Impossible de copier le chemin. Dans TourBox Console, cliquez sur Import et ouvrez : {0}", "无法复制路径。在 TourBox Console 中点击 Import 并打开：{0}" } },
      { "portsClash", new[] { "The OBS port and the VJster port cannot be the same. The OBS port is usually 4455: check it in OBS under Tools → WebSocket Server Settings.", "El puerto de OBS y el de VJster no pueden ser el mismo. El de OBS suele ser 4455: compruébalo en OBS, en Herramientas → Ajustes del servidor WebSocket.", "Le port OBS et le port VJster ne peuvent pas être identiques. Le port OBS est généralement 4455 : vérifiez-le dans OBS, sous Outils → Paramètres du serveur WebSocket.", "OBS 端口和 VJster 端口不能相同。OBS 端口通常是 4455：请在 OBS 的「工具 → WebSocket 服务器设置」中查看。" } },
      { "obsReady", new[] { "Connected to OBS. Scenes found: {0}. Click Start to turn the controls on.", "Conexión con OBS establecida. Escenas encontradas: {0}. Haz clic en Iniciar para activar los controles.", "Connexion à OBS établie. Scènes trouvées : {0}. Cliquez sur Démarrer pour activer les commandes.", "已连接 OBS。找到 {0} 个场景。点击「启动」即可开启控制。" } },
      { "vjsterChrome", new[] { "Show YouTube in OBS one of two ways. Chrome: install the VJster extension, add a Window Capture of the Chrome window and keep it open, and add an Application Audio Capture of Chrome for its sound. OBS page: enter a video below, click Copy OBS Browser Source URL and paste the link into a new OBS browser source. A plain YouTube link in a browser source cannot be controlled.", "Muestra YouTube en OBS de una de dos formas. Chrome: instala la extensión VJster, añade una captura de ventana de Chrome y mantén esa ventana abierta, y añade una captura de audio de aplicación de Chrome para el sonido. Página de OBS: escribe un vídeo abajo, haz clic en Copiar URL para fuente de navegador de OBS y pega el enlace en una nueva fuente de navegador de OBS. Un enlace normal de YouTube en una fuente de navegador no se puede controlar.", "Affichez YouTube dans OBS de l’une de deux façons. Chrome : installez l’extension VJster, ajoutez une capture de la fenêtre Chrome et gardez-la ouverte, puis ajoutez une capture audio d’application de Chrome pour le son. Page OBS : saisissez une vidéo ci-dessous, cliquez sur Copier l’URL pour la source Navigateur web d’OBS et collez le lien dans une nouvelle source Navigateur web d’OBS. Un simple lien YouTube dans une source Navigateur web ne peut pas être contrôlé.", "可通过两种方式在 OBS 中显示 YouTube。Chrome：安装 VJster 扩展，添加 Chrome 窗口的窗口采集并保持该窗口打开，再添加 Chrome 的应用程序音频采集以获取声音。OBS 页面：在下方输入视频，点击「复制 OBS 浏览器源 URL」，然后将链接粘贴到新的 OBS 浏览器源中。浏览器源中普通的 YouTube 链接无法控制。" } },
      { "vjsterTarget", new[] { "Target", "Destino", "Cible", "目标" } },
      { "vjsterTargetBoth", new[] { "Chrome & OBS page", "Chrome y página de OBS", "Chrome et page OBS", "Chrome 和 OBS 页面" } },
      { "vjsterTargetBrowser", new[] { "Chrome extension only", "Solo la extensión de Chrome", "Extension Chrome seule", "仅 Chrome 扩展" } },
      { "vjsterTargetObs", new[] { "OBS Browser Source only", "Solo la fuente de navegador de OBS", "Source Navigateur web d’OBS seule", "仅 OBS 浏览器源" } },
      { "vjsterVideo", new[] { "OBS video URL / ID", "URL o ID del vídeo para OBS", "URL ou ID de la vidéo pour OBS", "OBS 视频 URL / ID" } },
      { "copyObsUrl", new[] { "Copy OBS Browser Source URL", "Copiar URL para fuente de navegador de OBS", "Copier l’URL pour la source Navigateur web d’OBS", "复制 OBS 浏览器源 URL" } },
      { "obsUrlCopied", new[] { "Copied the OBS Browser Source link. In OBS, add a Browser Source and paste it as the URL.", "Enlace copiado. En OBS, añade una fuente de navegador y pégalo como URL.", "Lien copié. Dans OBS, ajoutez une source Navigateur web et collez-le comme URL.", "已复制链接。在 OBS 中添加浏览器源，并将其粘贴为 URL。" } },
      { "obsUrlCopiedBlank", new[] { "Copied the OBS Browser Source link. Replace VIDEO_ID in it with a YouTube video ID, then paste it into an OBS Browser Source.", "Enlace copiado. Sustituye VIDEO_ID por el ID de un vídeo de YouTube y pégalo en una fuente de navegador de OBS.", "Lien copié. Remplacez VIDEO_ID par l’ID d’une vidéo YouTube, puis collez-le dans une source Navigateur web d’OBS.", "已复制链接。请将其中的 VIDEO_ID 替换为 YouTube 视频 ID，再粘贴到 OBS 浏览器源中。" } },
      { "obsUrlRestart", new[] { "Copied the OBS Browser Source link. Stop and start the controls once so the OBS page accepts it.", "Enlace para la fuente de navegador de OBS copiado. Detén e inicia los controles una vez para que la página de OBS lo acepte.", "Lien pour la source Navigateur web d’OBS copié. Arrêtez puis redémarrez les contrôles une fois pour que la page OBS l’accepte.", "已复制 OBS 浏览器源链接。请停止并重新启动一次控制，OBS 页面才会接受它。" } },
      { "obsUrlManual", new[] { "The link could not be copied. Paste this into an OBS Browser Source: {0}", "No se pudo copiar el enlace. Pega esto en una fuente de navegador de OBS: {0}", "Impossible de copier le lien. Collez ceci dans une source Navigateur web d’OBS : {0}", "无法复制链接。请将以下内容粘贴到 OBS 浏览器源中：{0}" } },
      { "obsUrlNotSaved", new[] { "The OBS page key could not be saved, so no link was copied: {0}", "No se pudo guardar la clave de la página de OBS, así que no se copió ningún enlace: {0}", "Impossible d’enregistrer la clé de la page OBS : aucun lien n’a été copié. {0}", "无法保存 OBS 页面密钥，因此未复制链接：{0}" } },
      { "connectTitle", new[] { "1   Connect to OBS", "1   Conecta con OBS", "1   Se connecter à OBS", "1   连接 OBS" } },
      { "controllerTitle", new[] { "2   Choose your controller", "2   Elige tu controlador", "2   Choisir un contrôleur", "2   选择控制器" } },
      { "connectHint", new[] { "In OBS, open Tools → WebSocket Server Settings and turn on Enable WebSocket server. Keep authentication on. The T-bar needs OBS 33, or Midi Fadester 1.7.0 in OBS. Turn on Studio Mode and keep a Fade among OBS's scene transitions. Without Midi Fadester, also keep the main OBS window open with its T-bar visible.", "En OBS, abre Herramientas → Ajustes del servidor WebSocket y marca Habilitar servidor WebSocket. Mantén activa la autenticación. El T-bar necesita OBS 33, o Midi Fadester 1.7.0 en OBS. Activa el Modo Estudio y conserva un Desvanecimiento entre las transiciones de escena de OBS. Sin Midi Fadester, mantén también abierta la ventana principal de OBS con su T-bar visible.", "Dans OBS, ouvrez Outils → Paramètres du serveur WebSocket et cochez Activer le serveur WebSocket. Laissez l’authentification activée. Le T-bar nécessite OBS 33, ou Midi Fadester 1.7.0 dans OBS. Activez le mode studio et gardez un Fondu parmi les transitions de scène d’OBS. Sans Midi Fadester, gardez aussi la fenêtre principale d’OBS ouverte avec son T-bar visible.", "在 OBS 中打开「工具 → WebSocket 服务器设置」，勾选「开启 WebSocket 服务器」。保持身份验证开启。T-bar 需要 OBS 33，或在 OBS 中安装 Midi Fadester 1.7.0。请启用工作室模式，并在 OBS 的转场动画中保留一个「淡入淡出」。未安装 Midi Fadester 时，还需保持 OBS 主窗口打开且 T-bar 可见。" } },
      { "port", new[] { "OBS port (filled in from OBS)", "Puerto de OBS (se rellena desde OBS)", "Port OBS (rempli depuis OBS)", "OBS 端口（自动从 OBS 读取）" } },
      { "password", new[] { "OBS password (filled in from OBS)", "Contraseña de OBS (se rellena desde OBS)", "Mot de passe OBS (rempli depuis OBS)", "OBS 密码（自动从 OBS 读取）" } },
      { "passwordHint", new[] { "Leave this empty. The app reads the password that OBS saved on this PC. Type a password here only if the connection fails. You find it in OBS under Tools → WebSocket Server Settings → Show Connect Info. A password typed here is not saved.", "Deja este campo vacío. La aplicación lee la contraseña que OBS guardó en este equipo. Escribe una contraseña aquí solo si la conexión falla. La encontrarás en OBS, en Herramientas → Ajustes del servidor WebSocket → Mostrar información de conexión. Una contraseña escrita aquí no se guarda.", "Laissez ce champ vide. L’application lit le mot de passe enregistré par OBS sur ce PC. Saisissez un mot de passe ici seulement si la connexion échoue. Vous le trouverez dans OBS sous Outils → Paramètres du serveur WebSocket → Afficher les informations de connexion. Un mot de passe saisi ici n’est pas enregistré.", "请留空。本应用会读取 OBS 在这台电脑上保存的密码。只有连接失败时才需要在此输入密码。密码可在 OBS 的「工具 → WebSocket 服务器设置 → 显示连接信息」中找到。在此输入的密码不会被保存。" } },
      { "discover", new[] { "Read scenes and inputs from OBS", "Leer escenas y entradas de OBS", "Lire les scènes et entrées d’OBS", "从 OBS 读取场景和输入" } },
      { "cueTitle", new[] { "3   Try Preview", "3   Prueba la Vista previa", "3   Essayer l’Aperçu", "3   试试预览" } },
      { "cueHint", new[] { "The controls start by themselves; if the Controls light at the top says off, click Start beside it. Bring OBS to the front. Press D-pad down on the controller, or select OBS Fadester for TourBox in Console and turn Scroll one step: Preview should change and Program should stay put. Pull the right trigger or turn the Dial to fade between them.", "Los controles se inician solos; si la luz Controles, arriba, dice que están apagados, haz clic en Iniciar junto a ella. Pon OBS en primer plano. Pulsa la cruceta hacia abajo en el mando, o selecciona OBS Fadester for TourBox en Console y gira Scroll un paso: la vista previa debería cambiar mientras el programa permanece igual. Tira del gatillo derecho o gira Dial para fundir entre ambos.", "Les commandes démarrent d’elles-mêmes ; si le voyant Commandes, en haut, indique qu’elles sont inactives, cliquez sur Démarrer à côté. Mettez OBS au premier plan. Appuyez sur le bas du pavé directionnel de la manette, ou sélectionnez OBS Fadester for TourBox dans Console et tournez Scroll d’un cran : l’aperçu doit changer et le programme rester fixe. Tirez la gâchette droite ou tournez Dial pour faire un fondu entre les deux.", "控制会自动启动；如果顶部的「控制」指示灯显示已关闭，请点击它旁边的「启动」。将 OBS 置于前台。按手柄方向键的下键，或在 Console 中选择 OBS Fadester for TourBox 并将 Scroll 转动一格：预览应切换而输出保持不变。扣右扳机或转动 Dial 可在两者之间淡入淡出。" } },
      { "inputsHint", new[] { "Open Assignments to pick Music, Content and your scene shortcuts. Empty assignments do nothing.", "Abre Asignaciones para elegir Música, Contenido y los atajos de escena. Las asignaciones vacías no hacen nada.", "Ouvrez Affectations pour choisir la musique, le contenu et les raccourcis de scènes. Une affectation vide reste inactive.", "打开「分配」，选择音乐、内容和场景快捷键。未分配的控制不会执行操作。" } },
      { "mixTitle", new[] { "Optional   Fade all OBS mixer inputs", "Opcional   Atenúa toda la mezcla de OBS", "Facultatif   Atténuer tout le mixage OBS", "可选   渐变 OBS 混音器的所有输入" } },
      { "enableMix", new[] { "Enable All OBS mixer inputs", "Controlar todas las entradas del mezclador de OBS", "Piloter toutes les entrées du mixeur OBS", "启用 OBS 混音器全部输入控制" } },
      { "mixHint", new[] { "One relative fade for the public audio inputs in this scene collection, including newly added inputs. Their balance is preserved. All tracks and monitors fed by these inputs follow the fade; mutes and routing stay as set.", "Aplica un fundido relativo a las entradas de audio de la colección de escenas, incluidas las nuevas, y conserva su equilibrio. Se ajustan todas las pistas y salidas de monitorización que reciben esas entradas. El silencio y el enrutamiento se mantienen.", "Un même fondu relatif pour les entrées audio publiques de cette collection de scènes, y compris les nouvelles. Leur équilibre est préservé. Les pistes et retours alimentés par ces entrées suivent le fondu. Les coupures et le routage restent tels quels.", "对场景集合中所有公开的音频输入（包括新添加的输入）应用同一相对音量渐变，保持原有平衡。由这些输入供给的音轨和监听都会随之渐变，静音状态和路由保持原样。" } },
      { "mixOnly", new[] { "Use only Stream Deck, OpenDeck or MIDI (no TourBox, no game controller, no VJster)", "Usar solo Stream Deck, OpenDeck o MIDI (sin TourBox, sin mando de juego, sin VJster)", "Utiliser Stream Deck, OpenDeck ou MIDI seuls (sans TourBox, sans manette de jeu, sans VJster)", "仅使用 Stream Deck、OpenDeck 或 MIDI（不使用 TourBox、游戏手柄和 VJster）" } },
      { "mixStep", new[] { "Group step (dB)", "Paso del grupo (dB)", "Pas du groupe (dB)", "组音量步长 (dB)" } },
      { "mixFade", new[] { "Group fade (ms)", "Fundido del grupo (ms)", "Fondu du groupe (ms)", "组渐变时长 (ms)" } },
      { "vjsterTitle", new[] { "Optional   VJster: YouTube from the TourBox", "Opcional   VJster: YouTube desde el TourBox", "Facultatif   VJster : YouTube depuis le TourBox", "可选   VJster：用 TourBox 控制 YouTube" } },
      { "enableVjster", new[] { "Enable VJster (the Chrome extension connects to Fadester Companion)", "Activar VJster (la extensión de Chrome se conecta a Fadester Companion)", "Activer VJster (l’extension Chrome se connecte à Fadester Companion)", "启用 VJster（Chrome 扩展程序连接到 Fadester Companion）" } },
      { "gamepadTitle", new[] { "Game controller", "Mando de juego", "Manette de jeu", "游戏手柄" } },
      { "otherTitle", new[] { "Stream Deck, OpenDeck or MIDI", "Stream Deck, OpenDeck o MIDI", "Stream Deck, OpenDeck ou MIDI", "Stream Deck、OpenDeck 或 MIDI" } },
      { "otherHint", new[] { "Each has its own plugin. Click yours to get it.", "Cada uno tiene su propio plugin. Haz clic en el tuyo para conseguirlo.", "Chacun a son propre plugin. Cliquez sur le vôtre pour l’obtenir.", "每种都有自己的插件。点击你的设备即可获取。" } },
      { "otherMidi", new[] { "MIDI controller", "Controlador MIDI", "Contrôleur MIDI", "MIDI 控制器" } },
      { "enableGamepad", new[] { "Use an Xbox or XInput game controller", "Usar un mando de Xbox o XInput", "Utiliser une manette Xbox ou XInput", "使用 Xbox 或 XInput 游戏手柄" } },
      { "gamepadHint", new[] { "The right trigger is the T-bar: pull to mix, pull all the way to put Preview on Program, let go early to go back. A fades Preview to Program, B cuts, the D-pad selects Preview and rides Music, and the left trigger ducks Music while you hold it. View resets the T-bar after an error. The controller keeps working while OBS is in front.", "El gatillo derecho es el T-bar: tira para mezclar, tira hasta el fondo para pasar la vista previa a programa y suelta antes para volver. A funde la vista previa a programa, B corta, la cruceta elige la vista previa y ajusta la música, y el gatillo izquierdo baja la música mientras lo mantienes. View reinicia el T-bar tras un error. El mando sigue funcionando con OBS en primer plano.", "La gâchette droite est le T-bar : tirez pour mélanger, tirez jusqu’au bout pour passer l’aperçu au programme, relâchez avant pour revenir. A fait un fondu de l’aperçu vers le programme, B coupe, le pavé directionnel choisit l’aperçu et règle la musique, et la gâchette gauche baisse la musique tant que vous la tenez. View réinitialise le T-bar après une erreur. La manette continue de fonctionner quand OBS est au premier plan.", "右扳机就是 T-bar：扣下即混合，扣到底即把预览送到输出，中途松开则返回。A 将预览淡变到输出，B 直接切换，方向键选择预览场景并调节音乐，按住左扳机时音乐会压低。出错后按 View 重置 T-bar。OBS 在前台时手柄仍可使用。" } },
      { "vjsterHint", new[] { "Turn the raised Knob for the video speed; press and turn it for fine steps; press Side to return to 1x; hold Side and press the Knob to loop or unloop the video. Press the Knob to play or pause. Press and turn Scroll for the quality. Side + D-pad Up reads the video. Works with the VJster Chrome extension, an OBS Browser Source, or both: choose under Target below.", "Gira el mando elevado para la velocidad del vídeo; púlsalo y gíralo para pasos finos; pulsa Side para volver a 1x; mantén Side y pulsa el mando para activar o quitar el bucle del vídeo. Pulsa el mando para reproducir o pausar. Pulsa y gira Scroll para la calidad. Side + cruceta ↑ lee el vídeo. Funciona con la extensión VJster para Chrome, una fuente de navegador de OBS o ambas: elige en Destino, abajo.", "Tournez le bouton surélevé pour la vitesse de la vidéo ; appuyez et tournez pour des pas fins ; appuyez sur Side pour revenir à 1x ; maintenez Side et appuyez sur le bouton pour activer ou arrêter la boucle vidéo. Appuyez sur le bouton pour lancer ou mettre en pause. Appuyez et tournez Scroll pour la qualité. Side + pavé ↑ lit l’état de la vidéo. Fonctionne avec l’extension Chrome VJster, une source Navigateur web d’OBS, ou les deux : choisissez sous Cible, plus bas.", "转动凸起旋钮调整视频速度；按住旋钮转动可微调；按 Side 恢复 1 倍速；按住 Side 再按旋钮开启或关闭视频循环。按旋钮播放或暂停。按住 Scroll 转动调整画质。Side + 方向键 ↑ 读出视频状态。适用于 VJster Chrome 扩展程序、OBS 浏览器源或两者：在下方「目标」中选择。" } },
      { "vjsterPort", new[] { "VJster port", "Puerto de VJster", "Port VJster", "VJster 端口" } },
      { "vjsterExtensionId", new[] { "Only this extension", "Solo esta extensión", "Seulement cette extension", "仅限此扩展程序" } },
      { "gamepadEasy", new[] { "Easy mode: hold a button 0.4 s to fade, cut or change what is on air (0.7 s to fade out or mute the mic; 0.15 s to start pushing the T-bar), so a stray press does nothing", "Modo fácil: mantén pulsado un botón 0,4 s para fundir, cortar o cambiar lo que está en emisión (0,7 s para fundir a silencio o silenciar el micrófono; 0,15 s para empezar a empujar el T-bar), para que una pulsación accidental no haga nada", "Mode facile : maintenez un bouton 0,4 s pour faire un fondu, couper ou changer ce qui est à l’antenne (0,7 s pour faire un fondu au silence ou couper le micro ; 0,15 s pour commencer à pousser le T-bar), afin qu’un appui accidentel ne fasse rien", "简易模式：淡变、切换或其他改变直播画面的操作需按住按钮 0.4 秒（淡出或麦克风静音需 0.7 秒；开始推动 T-bar 需 0.15 秒），误按不会生效" } },
      { "padMapTitle", new[] { "Controller map", "Mapa del mando", "Affectation de la manette", "手柄映射" } },
      { "padMapHint", new[] { "Choose what each control does. The right trigger is always the T-bar. Anything in the With LB held column makes LB a shift button, and LB then does nothing on its own. Changes apply the next time the controls start.", "Elige qué hace cada control. El gatillo derecho es siempre el T-bar. Cualquier acción en la columna «Con LB pulsado» convierte LB en un botón modificador, y entonces LB no hace nada por sí solo. Los cambios se aplican la próxima vez que se inicien los controles.", "Choisissez l’action de chaque commande. La gâchette droite est toujours le T-bar. Toute action dans la colonne « LB maintenu » fait de LB un bouton modificateur, et LB ne fait alors plus rien seul. Les changements s’appliquent au prochain démarrage des commandes.", "选择每个控制件的功能。右扳机始终是 T-bar。只要在「按住 LB 时」一列中设置了动作，LB 就会成为修饰键，单独按 LB 不再有任何作用。更改会在下次启动控制时生效。" } },
      { "padShift", new[] { "With LB held", "Con LB pulsado", "LB maintenu", "按住 LB 时" } },
      { "padFree", new[] { "(free)", "(libre)", "(libre)", "（无）" } },
      { "padReset", new[] { "Reset to defaults", "Restablecer valores predeterminados", "Rétablir les valeurs par défaut", "恢复默认" } },
      { "padResetDone", new[] { "Controller map back to the defaults. Save to keep it.", "Mapa del mando restablecido a los valores predeterminados. Guarda para conservarlo.", "Affectation de la manette revenue aux valeurs par défaut. Enregistrez pour la garder.", "手柄映射已恢复默认。请保存以保留。" } },
      { "padFast", new[] { "Fast speed preset", "Velocidad rápida predefinida", "Vitesse rapide prédéfinie", "快速播放预设" } },
      { "padSlow", new[] { "Slow speed preset", "Velocidad lenta predefinida", "Vitesse lente prédéfinie", "慢速播放预设" } },
      { "padRelease", new[] { "let go", "al soltar", "relâchement", "松开" } },
      { "speedFast", new[] { "Video speed: fast preset", "Velocidad del vídeo: rápida predefinida", "Vitesse vidéo : rapide prédéfinie", "视频速度：快速预设" } },
      { "speedSlow", new[] { "Video speed: slow preset", "Velocidad del vídeo: lenta predefinida", "Vitesse vidéo : lente prédéfinie", "视频速度：慢速预设" } },
      { "loopVideo", new[] { "Loop or unloop the video", "Bucle del vídeo (activar/quitar)", "Boucle vidéo marche/arrêt", "开启或关闭视频循环" } },
      { "loopAb", new[] { "Video loop A-B (set or clear)", "Bucle A-B del vídeo (fijar/borrar)", "Boucle vidéo A-B (définir/effacer)", "视频 A-B 循环（设置或清除）" } },
      { "padMapMissing", new[] { "The controller map file is missing, so the Game controller tab is off. Reinstall Fadester Companion.", "Falta el archivo del mapa del mando, así que la pestaña Mando de juego está desactivada. Reinstala Fadester Companion.", "Le fichier d’affectation de la manette est introuvable : l’onglet Manette de jeu est désactivé. Réinstallez Fadester Companion.", "缺少手柄映射文件，「游戏手柄」标签页已停用。请重新安装 Fadester Companion。" } },
      { "vjsterIdHint", new[] { "Leave empty to accept any VJster extension. The extension's options page shows its id.", "Déjalo vacío para aceptar cualquier extensión VJster. La página de opciones de la extensión muestra su id.", "Laissez vide pour accepter toute extension VJster. La page d’options de l’extension affiche son identifiant.", "留空则接受任何 VJster 扩展程序。扩展程序的选项页面会显示其 ID。" } },
      { "layersTitle", new[] { "VJ layers: blend modes and opacity", "Capas VJ: modos de fusión y opacidad", "Calques VJ : modes de fusion et opacité", "VJ 图层：混合模式与不透明度" } },
      { "layersHint", new[] { "Two sources in your mix scene. Hold Top and turn the Knob to cycle Layer 1's blend mode, Scroll for Layer 2's, and the Dial to ride Layer 2's opacity through a Color Correction filter (added when the source has none).", "Dos fuentes de tu escena de mezcla. Mantén Top y gira el mando para recorrer el modo de fusión de la capa 1, Scroll para la capa 2 y Dial para la opacidad de la capa 2 mediante un filtro de corrección de color (se añade si la fuente no tiene).", "Deux sources de votre scène de mixage. Maintenez Top et tournez le bouton pour faire défiler le mode de fusion du calque 1, Scroll pour le calque 2 et Dial pour l’opacité du calque 2 via un filtre de correction colorimétrique (ajouté si la source n’en a pas).", "混合场景中的两个源。按住 Top 转动旋钮可循环切换图层 1 的混合模式，转动 Scroll 切换图层 2 的混合模式，转动 Dial 通过色彩校正滤镜调整图层 2 的不透明度（源没有该滤镜时会自动添加）。" } },
      { "layer1Scene", new[] { "Layer 1 scene", "Escena de la capa 1", "Scène du calque 1", "图层 1 场景" } },
      { "layer1Source", new[] { "Layer 1 source", "Fuente de la capa 1", "Source du calque 1", "图层 1 源" } },
      { "layer2Scene", new[] { "Layer 2 scene", "Escena de la capa 2", "Scène du calque 2", "图层 2 场景" } },
      { "layer2Source", new[] { "Layer 2 source", "Fuente de la capa 2", "Source du calque 2", "图层 2 源" } },
      { "opacityStep", new[] { "Opacity step (%)", "Paso de opacidad (%)", "Pas d’opacité (%)", "不透明度步长 (%)" } },
      { "assignments", new[] { "Assignments", "Asignaciones", "Affectations", "分配" } },
      { "assignTitle", new[] { "Choose the OBS sources you want to control", "Elige las fuentes de OBS que quieres controlar", "Choisir les sources OBS à piloter", "选择要控制的 OBS 源" } },
      { "assignHint", new[] { "Saved assignments apply to running controls at once. A layer or Preview anchor left empty uses the live scene: Layer 1 and 2 are its top two pictures, and anchor N is the Nth scene in OBS's list.", "Las asignaciones guardadas se aplican de inmediato a los controles en marcha. Una capa o un ancla de vista previa vacía usa la escena en directo: las capas 1 y 2 son sus dos imágenes superiores y el ancla N es la escena N de la lista de OBS.", "Les affectations enregistrées s’appliquent aussitôt aux commandes en cours. Un calque vide ou une ancre d’aperçu vide utilise la scène en direct : les calques 1 et 2 sont ses deux images du dessus, l’ancre N est la N-ième scène de la liste d’OBS.", "保存的分配会立即应用到正在运行的控制。留空的图层或预览锚点会使用直播场景：图层 1 和 2 是其最上面的两个画面，锚点 N 是 OBS 列表中的第 N 个场景。" } },
      { "musicInput", new[] { "Music / bed", "Música / fondo", "Musique / fond", "音乐 / 背景音" } },
      { "contentInput", new[] { "Content / guest", "Contenido / invitado", "Contenu / invité", "内容 / 嘉宾" } },
      { "micInput", new[] { "Microphone", "Micrófono", "Microphone", "麦克风" } },
      { "mediaInput", new[] { "Media / Playlister", "Medios / Playlister", "Média / Playlister", "媒体 / Playlister" } },
      { "overlayScene", new[] { "Overlay scene", "Escena de superposición", "Scène de l’incrustation", "叠加层场景" } },
      { "overlaySource", new[] { "Overlay source", "Fuente de superposición", "Source de l’incrustation", "叠加层源" } },
      { "up", new[] { "D-pad Up", "Cruceta ↑", "Pavé ↑", "方向键 ↑" } },
      { "right", new[] { "D-pad Right", "Cruceta →", "Pavé →", "方向键 →" } },
      { "down", new[] { "D-pad Down", "Cruceta ↓", "Pavé ↓", "方向键 ↓" } },
      { "left", new[] { "D-pad Left", "Cruceta ←", "Pavé ←", "方向键 ←" } },
      { "assignFirstFour", new[] { "Assign the first four OBS scenes to anchors 1 to 4", "Asignar las primeras cuatro escenas de OBS a las anclas 1 a 4", "Affecter les quatre premières scènes OBS aux ancres 1 à 4", "将 OBS 的前四个场景分配给锚点 1 至 4" } },
      { "discoverFirst", new[] { "Read the scene list from OBS first.", "Primero lee la lista de escenas de OBS.", "Lisez d’abord la liste des scènes d’OBS.", "请先从 OBS 读取场景列表。" } },
      { "assignPreviewed", new[] { "Anchors 1 to 4 are filled in. Save to keep them.", "Anclas 1 a 4 rellenadas. Guarda para conservarlas.", "Ancres 1 à 4 remplies. Enregistrez-les pour les conserver.", "锚点 1 至 4 已填入。保存后即可保留。" } },
      { "adjust", new[] { "Adjust the feel", "Ajusta la respuesta", "Ajuster la réponse", "调整控制手感" } },
      { "musicStep", new[] { "Music step (dB)", "Paso de música (dB)", "Pas de la musique (dB)", "音乐音量步长 (dB)" } },
      { "duckCeiling", new[] { "Duck ceiling (dB)", "Límite de atenuación (dB)", "Plafond d’atténuation (dB)", "闪避音量上限 (dB)" } },
      { "fadeTicks", new[] { "Ticks per full fade", "Pasos del fundido", "Crans du fondu complet", "完整淡变所需格数" } },
      { "timingStep", new[] { "Timing step (ms)", "Paso de tiempo (ms)", "Pas de durée (ms)", "时长步长 (ms)" } },
      { "adjustHint", new[] { "Press and turn the Dial for a quarter fade step; hold Short and turn the Knob for a quarter Music step. Duck never raises a quiet input.", "Mantén pulsado y gira el Dial para ajustar el fundido un cuarto de paso; mantén pulsado Short y gira el Knob para ajustar la música un cuarto de paso. Atenuar nunca sube el volumen de una entrada baja.", "Enfoncez et tournez le Dial pour un quart de pas de fondu ; maintenez Short et tournez le Knob pour un quart de pas de musique. L’atténuation ne relève pas le niveau d’une entrée déjà faible.", "按住 Dial 转动，可按四分之一格微调淡变；按住 Short 并转动 Knob，可按四分之一格微调音乐。闪避不会提高原本较低的输入音量。" } },
      { "controlMap", new[] { "Control map", "Mapa de controles", "Plan des commandes", "控制映射" } },
      { "control", new[] { "Control", "Control", "Commande", "控制件" } },
      { "gesture", new[] { "Gesture", "Gesto", "Geste", "操作" } },
      { "action", new[] { "Action", "Acción", "Action", "动作" } },
      { "menu", new[] { "Tour menu", "Menú Tour", "Menu Tour", "Tour 菜单" } },
      { "press", new[] { "Press", "Pulsar", "Appuyer", "按下" } },
      { "select", new[] { "Select", "Elegir", "Choisir", "选择" } },
      { "cw", new[] { "Clockwise", "Horario", "Horaire", "顺时针" } },
      { "ccw", new[] { "Counterclockwise", "Antihorario", "Antihoraire", "逆时针" } },
      { "tbarCw", new[] { "T-bar at 0%: turn the Dial clockwise for this fade.", "T-bar al 0 %: gira el Dial en sentido horario para este fundido.", "T-bar à 0 % : tournez le Dial dans le sens horaire pour ce fondu.", "T-bar 位于 0%：此次淡变请顺时针转动 Dial。" } },
      { "tbLeftPartWay", new[] { "OBS's T-bar was left part-way. Drag it to either end in OBS; Fadester Companion does not touch it.", "El T-bar de OBS quedó a medias. Arrástralo hasta uno de los extremos en OBS; Fadester Companion no lo toca.", "Le T-bar d’OBS est resté à mi-course. Faites-le glisser jusqu’à l’une des extrémités dans OBS ; Fadester Companion n’y touche pas.", "OBS 的 T-bar 停在中途。请在 OBS 中把它拖到任意一端；Fadester Companion 不会动它。" } },
      { "tbSliderUnreachable", new[] { "Fadester Companion cannot reach OBS's T-bar slider (is OBS minimised?), so it leaves the T-bar as it is. Drag the T-bar in OBS to either end, or press Cancel again once OBS is in view.", "Fadester Companion no llega al deslizador del T-bar de OBS (¿está OBS minimizado?), así que deja el T-bar como está. Arrastra el T-bar hasta uno de los extremos en OBS, o vuelve a pulsar «Cancelar fundido» cuando OBS esté a la vista.", "Fadester Companion n’atteint pas le curseur du T-bar d’OBS (OBS est-il réduit ?) ; il laisse donc le T-bar tel quel. Faites glisser le T-bar jusqu’à l’une des extrémités dans OBS, ou appuyez de nouveau sur « Annuler fondu manuel » une fois OBS visible.", "Fadester Companion 无法够到 OBS 的 T-bar 滑块（OBS 是否已最小化？），因此保持 T-bar 原样。请在 OBS 中把 T-bar 拖到任意一端，或在 OBS 可见后再按一次“取消手动过渡”。" } },
      { "tbCancelCutShort", new[] { "A cancel was cut short with OBS showing the scene the T-bar was going to as both Program and Preview, so Fadester Companion leaves OBS as it is. To go back, click the scene you want in OBS's Scenes list, then click Transition in the middle of OBS's Studio Mode view, then press Cancel.", "Una cancelación se interrumpió y OBS muestra la escena a la que iba el T-bar como Programa y como Vista previa, así que Fadester Companion deja OBS como está. Para volver, haz clic en la escena que quieras en la lista Escenas de OBS, luego en Transición, en el centro de la vista Modo Estudio de OBS, y después pulsa «Cancelar fundido».", "Une annulation a été interrompue : OBS montre la scène vers laquelle allait le T-bar à la fois en Programme et en Aperçu ; Fadester Companion laisse donc OBS tel quel. Pour revenir, cliquez sur la scène voulue dans la liste Scènes d’OBS, puis sur Transition au milieu de la vue Mode studio d’OBS, puis appuyez sur « Annuler fondu manuel ».", "一次取消被中断，OBS 把 T-bar 要去的场景同时显示为输出和预览，因此 Fadester Companion 保持 OBS 原样。若要回去，请在 OBS 的场景列表中点击想要的场景，再点击 OBS 工作室模式视图中间的转场动画，然后按“取消手动过渡”。" } },
      { "tbRailNotParked", new[] { "OBS shows its T-bar at an end, but its slider did not come back to 0, so the transition may still be open. Drag the T-bar in OBS to either end, then press Cancel.", "OBS muestra su T-bar en un extremo, pero su deslizador no volvió a 0, así que la transición puede seguir abierta. Arrastra el T-bar hasta uno de los extremos en OBS y luego pulsa «Cancelar fundido».", "OBS montre son T-bar à une extrémité, mais son curseur n’est pas revenu à 0 : la transition est peut-être encore ouverte. Faites glisser le T-bar jusqu’à l’une des extrémités dans OBS, puis appuyez sur « Annuler fondu manuel ».", "OBS 显示其 T-bar 在一端，但滑块没有回到 0，过渡可能仍未结束。请在 OBS 中把 T-bar 拖到任意一端，然后按“取消手动过渡”。" } },
      { "tbJournalUnwritable", new[] { "Fadester Companion could not save its T-bar note (is the disk full, or the file held by another program?), so it leaves the T-bar as it is. Drag the T-bar in OBS to either end if it is part-way.", "Fadester Companion no pudo guardar su nota del T-bar (¿está el disco lleno o el archivo abierto en otro programa?), así que deja el T-bar como está. Si el T-bar está a medias, arrástralo hasta uno de los extremos en OBS.", "Fadester Companion n’a pas pu enregistrer sa note du T-bar (le disque est-il plein, ou le fichier est-il ouvert par un autre programme ?) ; il laisse donc le T-bar tel quel. S’il est à mi-course, faites glisser le T-bar jusqu’à l’une des extrémités dans OBS.", "Fadester Companion 无法保存它的 T-bar 记录（磁盘已满，或文件被其他程序占用？），因此保持 T-bar 原样。如果 T-bar 停在中途，请在 OBS 中把它拖到任意一端。" } },
      { "tbJournalLeft", new[] { "The last run ended during a T-bar move, and Fadester Companion cannot close that move for certain, so it leaves the T-bar to you. If OBS's T-bar is part-way, drag it to either end in OBS.", "La última sesión terminó durante un movimiento del T-bar y Fadester Companion no puede cerrar ese movimiento con seguridad, así que te deja el T-bar a ti. Si el T-bar de OBS está a medias, arrástralo hasta uno de los extremos en OBS.", "La dernière session s’est terminée pendant un mouvement du T-bar et Fadester Companion ne peut pas terminer ce mouvement à coup sûr ; il vous laisse donc le T-bar. Si le T-bar d’OBS est à mi-course, faites-le glisser jusqu’à l’une des extrémités dans OBS.", "上次运行在 T-bar 移动途中结束，Fadester Companion 无法确定地完成这次移动，因此把 T-bar 交给你。如果 OBS 的 T-bar 停在中途，请在 OBS 中把它拖到任意一端。" } },
      { "tbJournalOff", new[] { "Fadester Companion cannot save its T-bar note in its settings folder, so for this run it cannot close a T-bar left part-way if it is ended during a T-bar move. The T-bar works as before.", "Fadester Companion no puede guardar su nota del T-bar en su carpeta de ajustes, así que en esta sesión no podrá cerrar un T-bar que quede a medias si se cierra durante un movimiento del T-bar. El T-bar funciona como antes.", "Fadester Companion ne peut pas enregistrer sa note du T-bar dans son dossier de réglages ; pour cette session, il ne pourra donc pas terminer un T-bar resté à mi-course s’il est fermé pendant un mouvement du T-bar. Le T-bar fonctionne comme avant.", "Fadester Companion 无法在设置文件夹中保存 T-bar 记录，因此本次运行中，如果它在 T-bar 移动途中被关闭，就无法完成停在中途的 T-bar。T-bar 照常工作。" } },
      { "tbJournalClosed", new[] { "closed the T-bar the last run left part-way in OBS.", "se cerró el T-bar que la última sesión dejó a medias en OBS.", "le T-bar que la dernière session avait laissé à mi-course dans OBS a été terminé.", "已完成上次运行停在 OBS 中途的 T-bar。" } },
      { "tbFinishedReconnect", new[] { "finished Preview after the reconnect.", "Vista previa terminada tras la reconexión.", "Aperçu terminé après la reconnexion.", "重新连接后已完成预览。" } },
      { "tbBackReconnect", new[] { "back to Program after the reconnect.", "de vuelta a Programa tras la reconexión.", "retour au Programme après la reconnexion.", "重新连接后已回到输出。" } },
      { "tbCouldNotFinish", new[] { "could not finish Preview after the reconnect.", "no se pudo terminar Vista previa tras la reconexión.", "impossible de terminer l’Aperçu après la reconnexion.", "重新连接后无法完成预览。" } },
      { "tbCouldNotBack", new[] { "could not go back to Program after the reconnect.", "no se pudo volver a Programa tras la reconexión.", "impossible de revenir au Programme après la reconnexion.", "重新连接后无法回到输出。" } },
      { "tbStuckCancel", new[] { "If the T-bar in OBS is stuck part-way, press Cancel.", "Si el T-bar de OBS se quedó a medias, pulsa «Cancelar fundido».", "Si le T-bar d’OBS est bloqué à mi-course, appuyez sur « Annuler fondu manuel ».", "如果 OBS 中的 T-bar 卡在中途，请按“取消手动过渡”。" } },
      { "tbCheckCancel", new[] { "Check OBS, then press Cancel.", "Revisa OBS y luego pulsa «Cancelar fundido».", "Vérifiez OBS, puis appuyez sur « Annuler fondu manuel ».", "请检查 OBS，然后按“取消手动过渡”。" } },
      { "tbNoRelease", new[] { "The T-bar in OBS is part-way and did not release. Drag it to either end in OBS.", "El T-bar de OBS está a medias y no se soltó. Arrástralo hasta uno de los extremos en OBS.", "Le T-bar d’OBS est à mi-course et ne s’est pas relâché. Faites-le glisser jusqu’à l’une des extrémités dans OBS.", "OBS 中的 T-bar 停在中途，没有释放。请在 OBS 中把它拖到任意一端。" } },
      { "tbInProgress", new[] { "OBS already has a transition in progress. If the T-bar is stuck part-way, press Cancel.", "OBS ya tiene una transición en curso. Si el T-bar se quedó a medias, pulsa «Cancelar fundido».", "OBS a déjà une transition en cours. Si le T-bar est bloqué à mi-course, appuyez sur « Annuler fondu manuel ».", "OBS 已有一个过渡正在进行。如果 T-bar 卡在中途，请按“取消手动过渡”。" } },
      { "tbLatched", new[] { "The previous transition changed or could not be confirmed. Check OBS and cancel/reset the fader before using it again.", "La transición anterior cambió o no se pudo confirmar. Revisa OBS y cancela o restablece el fader antes de volver a usarlo.", "La transition précédente a changé ou n’a pas pu être confirmée. Vérifiez OBS et annulez ou réinitialisez le fader avant de le réutiliser.", "上一个过渡已改变或无法确认。请检查 OBS，并在再次使用前取消或重置推子。" } },
      { "tbChanged", new[] { "Program, Preview or transition changed. Fader stopped without going to the new target.", "Cambió Programa, Vista previa o la transición. El fader se detuvo sin ir al nuevo destino.", "Programme, Aperçu ou la transition a changé. Le fader s’est arrêté sans aller vers la nouvelle cible.", "输出、预览或过渡已改变。推子已停止，没有前往新目标。" } },
      { "tbStillPartWay", new[] { "still part-way after the reconnect. Turn the Dial to carry on, or press Cancel to go back to Program.", "sigue a medias tras la reconexión. Gira el Dial para continuar o pulsa «Cancelar fundido» para volver a Programa.", "toujours à mi-course après la reconnexion. Tournez le Dial pour continuer, ou appuyez sur « Annuler fondu manuel » pour revenir au Programme.", "重新连接后仍停在中途。转动 Dial 继续，或按“取消手动过渡”回到输出。" } },
      { "tbPrefix", new[] { "T-bar:", "T-bar:", "T-bar :", "T-bar：" } },
      { "tbPadPrefix", new[] { "Controller T-bar:", "T-bar del mando:", "T-bar de la manette :", "手柄 T-bar：" } },
      { "tbCancelFailPrefix", new[] { "Could not cancel T-bar:", "No se pudo cancelar el T-bar:", "Impossible d’annuler le T-bar :", "无法取消 T-bar：" } },
      { "tbAfterReconnectPrefix", new[] { "After reconnecting:", "Tras reconectar:", "Après la reconnexion :", "重新连接后：" } },
      { "tbSettling", new[] { "{0} ignored: the last throw just finished. Pause a moment, then turn clockwise for the next one.", "{0} ignorado: el último recorrido acaba de terminar. Espera un momento y gira en sentido horario para el siguiente.", "{0} ignoré : le dernier passage vient de se terminer. Marquez une pause, puis tournez dans le sens horaire pour le suivant.", "{0} 已忽略：上一次推动刚结束。稍等片刻，再顺时针转动进行下一次。" } },
      { "tbChangedPP", new[] { "Program or Preview changed. Fader stopped without going to the new target.", "Cambió Programa o Vista previa. El fader se detuvo sin ir al nuevo destino.", "Programme ou Aperçu a changé. Le fader s’est arrêté sans aller vers la nouvelle cible.", "输出或预览已改变。推子已停止，没有前往新目标。" } },
      { "tbNotConfirmedProgram", new[] { "OBS did not confirm the expected Program scene and transition state.", "OBS no confirmó la escena de Programa ni el estado de la transición esperados.", "OBS n’a pas confirmé la scène de Programme ni l’état de transition attendus.", "OBS 没有确认预期的输出场景和过渡状态。" } },
      { "tbWentBack", new[] { "Transition: OBS went back to {0} after the cut; {1} is selected again.", "Transición: OBS volvió a {0} tras el corte; {1} vuelve a estar seleccionada.", "Transition : OBS est revenu à {0} après la coupe ; {1} est de nouveau sélectionnée.", "转场动画：切换后 OBS 回到了 {0}；已重新选择 {1}。" } },
      { "tbDoublePress", new[] { "{0} ignored: a double press, within 0.45 s of the last fade or cut.", "{0} ignorado: doble pulsación, a menos de 0,45 s del último fundido o corte.", "{0} ignoré : double appui, moins de 0,45 s après le dernier fondu ou la dernière coupe.", "{0} 已忽略：重复按压，距上次淡变或切换不到 0.45 秒。" } },
      { "tbSamePreview", new[] { "{0} ignored: Preview is the same scene as Program. Put another scene in Preview first.", "{0} ignorado: Vista previa es la misma escena que Programa. Pon antes otra escena en Vista previa.", "{0} ignoré : Aperçu est la même scène que Programme. Mettez d’abord une autre scène en Aperçu.", "{0} 已忽略：预览与输出是同一个场景。请先把另一个场景放到预览。" } },
      { "tbStudioOff", new[] { "Enable Studio Mode in OBS before using Preview or the T-bar.", "Activa Modo Estudio en OBS antes de usar Vista previa o el T-bar.", "Activez le Mode studio dans OBS avant d’utiliser l’Aperçu ou le T-bar.", "使用预览或 T-bar 前，请先在 OBS 中开启工作室模式。" } },
      { "tbNoCursor", new[] { "OBS did not report its transition cursor.", "OBS no informó la posición de su transición.", "OBS n’a pas indiqué la position de sa transition.", "OBS 没有报告其过渡位置。" } },
      { "tbOverride", new[] { "The Preview scene has its own transition, {0}. Set its transition override to {1} or none for a manual mix.", "La escena de Vista previa tiene su propia transición, {0}. Para una mezcla manual, cambia su transición específica a {1} o a ninguna.", "La scène d’Aperçu a sa propre transition, {0}. Pour un mélange manuel, réglez sa transition propre sur {1} ou sur aucune.", "预览场景有自己的过渡 {0}。手动混合时，请把它的过渡覆盖设为 {1} 或无。" } },
      { "tbNoFade", new[] { "OBS has {0} selected and no Fade transition for the T-bar to mix with. Add a Fade in OBS's Scene Transitions.", "OBS tiene {0} seleccionada y ninguna transición Desvanecimiento con la que mezclar el T-bar. Añade un Desvanecimiento en Transiciones de escena de OBS.", "OBS a {0} sélectionnée et aucune transition Fondu pour que le T-bar mélange. Ajoutez un Fondu dans Transition de scènes d’OBS.", "OBS 选择了 {0}，没有可供 T-bar 混合的淡入淡出过渡。请在 OBS 的转场动画中添加一个淡入淡出。" } },
      { "tbChangedBeforeMove", new[] { "Program or Preview changed before the T-bar moved.", "Cambió Programa o Vista previa antes de que se moviera el T-bar.", "Programme ou Aperçu a changé avant que le T-bar ne bouge.", "T-bar 移动之前输出或预览已改变。" } },
      { "tbTransitionChangedBeforeMove", new[] { "The selected OBS transition changed before the T-bar moved.", "La transición seleccionada en OBS cambió antes de que se moviera el T-bar.", "La transition sélectionnée dans OBS a changé avant que le T-bar ne bouge.", "T-bar 移动之前 OBS 选中的过渡已改变。" } },
      { "tbObs33", new[] { "The T-bar works with OBS 33, or with Midi Fadester installed. With this OBS, use Preview to Program and Cut.", "El T-bar funciona con OBS 33, o con Midi Fadester instalado. Con este OBS, usa «Vista previa a Programa» y «Corte a Programa».", "Le T-bar fonctionne avec OBS 33, ou avec Midi Fadester installé. Avec cet OBS, utilisez « Aperçu en Programme » et « Coupe en Programme ».", "T-bar 配合 OBS 33 使用，或在安装了 Midi Fadester 时使用。在此 OBS 中，请使用“预览推至输出”和“硬切至输出”。" } },
      { "tbTbarOff", new[] { "Midi Fadester in OBS did not answer, so the T-bar is off until the next connection. Fade and Cut work.", "Midi Fadester en OBS no respondió, así que el T-bar está desactivado hasta la próxima conexión. El fundido y el corte funcionan.", "Midi Fadester dans OBS n’a pas répondu, donc le T-bar est désactivé jusqu’à la prochaine connexion. Le fondu et la coupe fonctionnent.", "OBS 中的 Midi Fadester 没有响应，因此在下次连接之前 T-bar 处于关闭状态。淡变和切换仍可使用。" } },
      { "tbTbarNoHelper", new[] { "This Fadester Companion moves the T-bar only through Midi Fadester in OBS: install or update it from the Fadester Suite. Fade and Cut work.", "Este Fadester Companion mueve el T-bar solo a través de Midi Fadester en OBS: instálalo o actualízalo desde Fadester Suite. El fundido y el corte funcionan.", "Ce Fadester Companion déplace le T-bar uniquement via Midi Fadester dans OBS : installez-le ou mettez-le à jour depuis Fadester Suite. Le fondu et la coupe fonctionnent.", "此 Fadester Companion 只能通过 OBS 中的 Midi Fadester 移动 T-bar：请从 Fadester Suite 安装或更新它。淡变和切换仍可使用。" } },
      { "tbViaMf", new[] { "through Midi Fadester in OBS.", "a través de Midi Fadester en OBS.", "via Midi Fadester dans OBS.", "通过 OBS 中的 Midi Fadester。" } },
      { "tbViaHelper", new[] { "through the T-bar helper.", "a través del ayudante del T-bar.", "via l’assistant du T-bar.", "通过 T-bar 助手。" } },
      { "tbCheckObs", new[] { "Check the scene transition and Studio Mode in OBS: Fadester Companion does not put them back on this connection.", "Comprueba la transición de escena y el Modo Estudio en OBS: Fadester Companion no los restablece en esta conexión.", "Vérifiez la transition de scène et le mode studio dans OBS : Fadester Companion ne les rétablit pas sur cette connexion.", "请在 OBS 中检查转场动画和工作室模式：Fadester Companion 在此连接中不会恢复它们。" } },
      { "tbProgramOwn", new[] { "OBS's Program scene has its own transition. When Preview is ready, click Transition in the middle of OBS's Studio Mode view once (this sends Preview to Program), then try again.", "La escena de Programa de OBS tiene su propia transición. Cuando la Vista previa esté lista, haz clic una vez en Transición, en el centro de la vista Modo Estudio de OBS (esto pasa la Vista previa a Programa), y vuelve a intentarlo.", "La scène de Programme d’OBS a sa propre transition. Quand l’Aperçu est prêt, cliquez une fois sur Transition au milieu de la vue Mode studio d’OBS (cela passe l’Aperçu en Programme), puis réessayez.", "OBS 的输出场景有自己的转场动画。预览准备好后，请在 OBS 工作室模式视图中间点击一次转场动画（这会把预览推至输出），然后重试。" } },
      { "tbCancelTooLate", new[] { "Preview to Program was already sent and OBS's T-bar is at rest, so Cancel came too late and did nothing.", "«Vista previa a Programa» ya se había enviado y el T-bar de OBS está en reposo, así que «Cancelar fundido» llegó tarde y no hizo nada.", "« Aperçu en Programme » était déjà envoyé et le T-bar d’OBS est au repos, donc « Annuler fondu manuel » est arrivé trop tard et n’a rien fait.", "“预览推至输出”已经发出，OBS 的 T-bar 已处于静止，因此“取消手动过渡”来得太晚，没有执行任何操作。" } },
      { "tbDifferentPreview", new[] { "Choose a different Preview scene first.", "Elige antes otra escena para Vista previa.", "Choisissez d’abord une autre scène d’Aperçu.", "请先选择另一个预览场景。" } },
      { "tbNotStarted", new[] { "OBS did not start the manual transition.", "OBS no inició la transición manual.", "OBS n’a pas lancé la transition manuelle.", "OBS 没有开始手动过渡。" } },
      { "tbReleaseUnchecked", new[] { "OBS accepted the release, but its T-bar slider could not be checked afterwards; Preview is on Program.", "OBS aceptó soltar, pero luego no se pudo comprobar el deslizador del T-bar; Vista previa está en Programa.", "OBS a accepté le relâchement, mais le curseur du T-bar n’a pas pu être vérifié ensuite ; l’Aperçu est en Programme.", "OBS 接受了释放，但之后无法检查 T-bar 滑块；预览已推至输出。" } },
      { "tbCancelUnchecked", new[] { "OBS accepted the cancel, but its T-bar slider could not be checked afterwards; Program is back.", "OBS aceptó la cancelación, pero luego no se pudo comprobar el deslizador del T-bar; Programa ha vuelto.", "OBS a accepté l’annulation, mais le curseur du T-bar n’a pas pu être vérifié ensuite ; le Programme est revenu.", "OBS 接受了取消，但之后无法检查 T-bar 滑块；“输出”已恢复。" } },
      { "tbLostFinished", new[] { "The OBS T-bar slider was lost mid-throw; finished Preview automatically.", "Se perdió el deslizador del T-bar de OBS a mitad del recorrido; Vista previa se terminó automáticamente.", "Le curseur du T-bar d’OBS a été perdu en cours de mouvement ; l’Aperçu a été terminé automatiquement.", "OBS 的 T-bar 滑块在推动途中丢失；已自动完成预览。" } },
      { "tbLostReturned", new[] { "The OBS T-bar slider was lost mid-throw; returned to Program automatically.", "Se perdió el deslizador del T-bar de OBS a mitad del recorrido; se volvió a Programa automáticamente.", "Le curseur du T-bar d’OBS a été perdu en cours de mouvement ; retour automatique au Programme.", "OBS 的 T-bar 滑块在推动途中丢失；已自动回到输出。" } },
      { "tbChangedRecovery", new[] { "Program or Preview changed during T-bar recovery.", "Cambió Programa o Vista previa durante la recuperación del T-bar.", "Programme ou Aperçu a changé pendant la récupération du T-bar.", "T-bar 恢复过程中输出或预览已改变。" } },
      { "tbSceneChangedRelease", new[] { "Scene changed during T-bar release: Program {0}, Preview {1}.", "La escena cambió al soltar el T-bar: Programa {0}, Vista previa {1}.", "La scène a changé pendant le relâchement du T-bar : Programme {0}, Aperçu {1}.", "释放 T-bar 时场景已改变：输出 {0}，预览 {1}。" } },
      { "tbReleaseExpected", new[] { "T-bar release expected Program {0}, Preview {1} and an idle cursor.", "Al soltar el T-bar se esperaba Programa {0}, Vista previa {1} y la transición en reposo.", "Le relâchement du T-bar attendait Programme {0}, Aperçu {1} et une transition au repos.", "释放 T-bar 时预期输出 {0}、预览 {1}，且过渡处于静止。" } },
      { "tbObsReported", new[] { "OBS reported Program {0}, Preview {1}, cursor {2}.", "OBS informó Programa {0}, Vista previa {1}, posición {2}.", "OBS a indiqué Programme {0}, Aperçu {1}, position {2}.", "OBS 报告输出 {0}，预览 {1}，位置 {2}。" } },
      { "tbPreviewOnProgramBut", new[] { "Preview is on Program, but", "Vista previa está en Programa, pero", "L’Aperçu est en Programme, mais", "预览已推至输出，但" } },
      { "tbProgramChangedAfter", new[] { "Program changed after the transition.", "Programa cambió después de la transición.", "Le Programme a changé après la transition.", "过渡之后“输出”已改变。" } },
      { "tbTransitionChangedTo", new[] { "The selected OBS transition changed to {0}.", "La transición seleccionada en OBS cambió a {0}.", "La transition sélectionnée dans OBS est passée à {0}.", "OBS 选中的过渡已变为 {0}。" } },
      { "tbTransitionNotConfirmed", new[] { "OBS did not confirm the transition {0}.", "OBS no confirmó la transición {0}.", "OBS n’a pas confirmé la transition {0}.", "OBS 没有确认过渡 {0}。" } },
      { "tbNoCut", new[] { "OBS has no Cut transition.", "OBS no tiene la transición Corte.", "OBS n’a pas de transition Coupure.", "OBS 没有直接切换过渡。" } },
      { "tbOverrideCut", new[] { "A scene override would prevent a true Cut.", "Una transición propia de la escena impediría un corte real.", "Une transition propre à la scène empêcherait une vraie coupe.", "场景的过渡覆盖会妨碍真正的直接切换。" } },
      { "tbChangedBeforeTransition", new[] { "Program or Preview changed before the transition.", "Cambió Programa o Vista previa antes de la transición.", "Programme ou Aperçu a changé avant la transition.", "过渡之前输出或预览已改变。" } },
      { "tbTransitionChangedBeforeCut", new[] { "The selected OBS transition changed before Cut.", "La transición seleccionada en OBS cambió antes del corte.", "La transition sélectionnée dans OBS a changé avant la coupe.", "切换之前 OBS 选中的过渡已改变。" } },
      { "tbCutSentBut", new[] { "Cut sent, but", "Corte enviado, pero", "Coupe envoyée, mais", "已发送切换，但" } },
      { "tbNoCutSent", new[] { "No cut sent:", "No se envió ningún corte:", "Aucune coupe envoyée :", "未发送切换：" } },
      { "tbStayedOn", new[] { "OBS stayed on {0}. {1} goes back with your next fade, cut, T-bar move or Cancel within 30 s; after that, choose it in OBS.", "OBS se quedó en {0}. {1} vuelve con tu próximo fundido, corte, movimiento del T-bar o cancelación en 30 s; después, elígela en OBS.", "OBS est resté sur {0}. {1} revient avec votre prochain fondu, coupe, mouvement du T-bar ou annulation dans les 30 s ; ensuite, choisissez-la dans OBS.", "OBS 停留在 {0}。{1} 会在 30 秒内随你的下一次淡变、切换、T-bar 移动或取消恢复；之后请在 OBS 中选择它。" } },
      { "tbStillPartWayPutBack", new[] { "The T-bar in OBS is still part-way. Drag it to either end in OBS, then press Cancel to put {0} back.", "El T-bar de OBS sigue a medias. Arrástralo hasta uno de los extremos en OBS y pulsa «Cancelar fundido» para volver a poner {0}.", "Le T-bar d’OBS est toujours à mi-course. Faites-le glisser jusqu’à l’une des extrémités dans OBS, puis appuyez sur « Annuler fondu manuel » pour remettre {0}.", "OBS 中的 T-bar 仍停在中途。请在 OBS 中把它拖到任意一端，然后按“取消手动过渡”恢复 {0}。" } },
      { "tbStillOn", new[] { "OBS is still on {0}. Choose {1} in OBS, or press Cancel to try again.", "OBS sigue en {0}. Elige {1} en OBS o pulsa «Cancelar fundido» para intentarlo de nuevo.", "OBS est toujours sur {0}. Choisissez {1} dans OBS, ou appuyez sur « Annuler fondu manuel » pour réessayer.", "OBS 仍停在 {0}。请在 OBS 中选择 {1}，或按“取消手动过渡”重试。" } },
      { "tbNotReturned", new[] { "OBS did not return {0}.", "OBS no devolvió {0}.", "OBS n’a pas renvoyé {0}.", "OBS 没有返回 {0}。" } },
      { "tbElevated", new[] { "OBS is running as administrator, so Windows blocks the T-bar. Close OBS and start it normally (or start Fadester Companion as administrator too). Fade, Cut and the other controls still work.", "OBS se está ejecutando como administrador, así que Windows bloquea el T-bar. Cierra OBS y ábrelo normalmente (o abre también Fadester Companion como administrador). El fundido, el corte y los demás controles siguen funcionando.", "OBS s’exécute en tant qu’administrateur, donc Windows bloque le T-bar. Fermez OBS et relancez-le normalement (ou lancez aussi Fadester Companion en tant qu’administrateur). Le fondu, la coupe et les autres commandes fonctionnent toujours.", "OBS 正以管理员身份运行，因此 Windows 阻止了 T-bar。请关闭 OBS 并正常启动（或同样以管理员身份启动 Fadester Companion）。淡变、切换和其他控制仍可使用。" } },
      { "tbNotObs", new[] { "The local WebSocket listener isn't OBS Studio.", "El servidor WebSocket local no es OBS Studio.", "Le serveur WebSocket local n’est pas OBS Studio.", "本地 WebSocket 监听程序不是 OBS Studio。" } },
      { "tbHelperMissing", new[] { "A file of the app is missing: FadesterNativeSlider.exe. Install Fadester Companion again, or extract the whole ZIP again, to use the T-bar.", "Falta un archivo de la aplicación: FadesterNativeSlider.exe. Instala de nuevo Fadester Companion, o vuelve a extraer todo el ZIP, para usar el T-bar.", "Un fichier de l’application manque : FadesterNativeSlider.exe. Réinstallez Fadester Companion, ou réextrayez tout le ZIP, pour utiliser le T-bar.", "缺少应用文件：FadesterNativeSlider.exe。要使用 T-bar，请重新安装 Fadester Companion，或重新解压整个 ZIP。" } },
      { "tbHelperNotOpened", new[] { "Could not open the OBS slider helper.", "No se pudo abrir el ayudante del deslizador de OBS.", "Impossible d’ouvrir l’assistant du curseur d’OBS.", "无法打开 OBS 滑块助手。" } },
      { "tbHelperLost", new[] { "Lost the OBS slider connection.", "Se perdió la conexión con el deslizador de OBS.", "Connexion au curseur d’OBS perdue.", "与 OBS 滑块的连接已断开。" } },
      { "tbHelperOdd", new[] { "Unexpected OBS slider response.", "Respuesta inesperada del deslizador de OBS.", "Réponse inattendue du curseur d’OBS.", "OBS 滑块的响应异常。" } },
      { "tbNotParkedNative", new[] { "OBS did not park the native slider at the expected position.", "OBS no dejó el deslizador en la posición esperada.", "OBS n’a pas laissé le curseur à la position attendue.", "OBS 没有把滑块停在预期位置。" } },
      { "tbNotConfirmedSlider", new[] { "OBS did not confirm the new slider position.", "OBS no confirmó la nueva posición del deslizador.", "OBS n’a pas confirmé la nouvelle position du curseur.", "OBS 没有确认滑块的新位置。" } },
      { "tbListenerUnknown", new[] { "Couldn't identify the local OBS listener.", "No se pudo identificar el servidor local de OBS.", "Impossible d’identifier le serveur local d’OBS.", "无法识别本地 OBS 监听程序。" } },
      { "tbListenerUnread", new[] { "Couldn't read the local OBS listener.", "No se pudo leer el servidor local de OBS.", "Impossible de lire le serveur local d’OBS.", "无法读取本地 OBS 监听程序。" } },
      { "tbListenerMatch", new[] { "Could not match the WebSocket port to exactly one local OBS process.", "No se pudo asociar el puerto WebSocket a un único proceso local de OBS.", "Impossible d’associer le port WebSocket à un seul processus OBS local.", "无法把 WebSocket 端口对应到唯一一个本地 OBS 进程。" } },
      { "tbPadSecondPull", new[] { "ignored a second full pull right after the last one", "se ignoró un segundo recorrido completo justo después del anterior", "second passage complet ignoré juste après le précédent", "已忽略紧接上一次之后的第二次完全推动" } },
      { "tbPadTook", new[] { "Preview to Program", "Vista previa a Programa", "Aperçu en Programme", "预览推至输出" } },
      { "tbPadBack", new[] { "back to Program", "de vuelta a Programa", "retour au Programme", "已回到输出" } },
      { "tbFinishFirst", new[] { "Finish or cancel the T-bar before changing the transition.", "Termina o cancela el T-bar antes de cambiar la transición.", "Terminez ou annulez le T-bar avant de changer de transition.", "更改过渡前，请先完成或取消 T-bar。" } },
      { "tbStrayTick", new[] { "Ignored a T-bar tick right after a held Dial turn: was the button still held?", "Se ignoró un paso del T-bar justo después de un giro del Dial con un botón pulsado: ¿seguía pulsado el botón?", "Cran du T-bar ignoré juste après un tour du Dial avec bouton maintenu : le bouton était-il encore enfoncé ?", "已忽略按住按钮转动 Dial 后紧接着的一格 T-bar：按钮是否仍被按住？" } },
      { "tbHostNotParked", new[] { "OBS's native T-bar is not parked at zero; move it back to its start in OBS.", "El T-bar de OBS no está en cero; devuélvelo a su inicio en OBS.", "Le T-bar d’OBS n’est pas à zéro ; ramenez-le à son début dans OBS.", "OBS 的 T-bar 不在 0；请在 OBS 中把它移回起点。" } },
      { "tbHostReadable", new[] { "OBS's T-bar can be read again; the Dial works.", "El T-bar de OBS se puede leer de nuevo; el Dial funciona.", "Le T-bar d’OBS peut de nouveau être lu ; le Dial fonctionne.", "OBS 的 T-bar 又能读取了；Dial 可以使用。" } },
      { "tbHostLookAgain", new[] { "The other controls work; the T-bar is looked at again when the Dial is turned.", "Los demás controles funcionan; el T-bar se vuelve a comprobar al girar el Dial.", "Les autres commandes fonctionnent ; le T-bar est de nouveau vérifié quand le Dial est tourné.", "其他控制可以使用；转动 Dial 时会重新检查 T-bar。" } },
      { "tbHostNoReset", new[] { "No automatic T-bar reset, transition or level restore was sent.", "No se envió ningún restablecimiento automático del T-bar, de la transición ni de los niveles.", "Aucune réinitialisation automatique du T-bar, de la transition ou des niveaux n’a été envoyée.", "没有发送任何自动的 T-bar 复位、过渡或音量恢复。" } },
      { "tbHostStray", new[] { "stray T-bar tick right after a held Dial turn.", "paso del T-bar suelto justo después de un giro del Dial con un botón pulsado.", "cran du T-bar isolé juste après un tour du Dial avec bouton maintenu.", "按住按钮转动 Dial 后紧接着的多余一格 T-bar。" } },
      { "tbHostMixOnly", new[] { "Native T-bar control is unavailable in mix-only mode.", "El control del T-bar no está disponible en el modo solo mezcla.", "La commande du T-bar n’est pas disponible en mode mélange seul.", "仅混音模式下无法控制 T-bar。" } },
      { "tbHelperStartFailed", new[] { "OBS's T-bar helper could not start ({0}). Nothing was moved; turn the Dial again.", "El ayudante del T-bar de OBS no pudo iniciarse ({0}). No se movió nada; vuelve a girar el Dial.", "L’assistant du T-bar d’OBS n’a pas pu démarrer ({0}). Rien n’a bougé ; tournez de nouveau le Dial.", "OBS 的 T-bar 助手无法启动（{0}）。什么都没有移动；请再次转动 Dial。" } },
      { "tbMacAppMissing", new[] { "Fadester Companion T-bar.app is missing.", "Falta Fadester Companion T-bar.app.", "Fadester Companion T-bar.app est introuvable.", "缺少 Fadester Companion T-bar.app。" } },
      { "tbMacAppNotStarted", new[] { "Could not start Fadester Companion T-bar.app.", "No se pudo iniciar Fadester Companion T-bar.app.", "Impossible de démarrer Fadester Companion T-bar.app.", "无法启动 Fadester Companion T-bar.app。" } },
      { "tbMacLost", new[] { "Native slider connection lost.", "Se perdió la conexión con el deslizador.", "Connexion au curseur perdue.", "与滑块的连接已断开。" } },
      { "tbMacReply", new[] { "Invalid native slider reply.", "Respuesta no válida del deslizador.", "Réponse du curseur non valide.", "滑块的回复无效。" } },
      { "tbMacExpired", new[] { "Queued native move expired.", "El movimiento en cola caducó.", "Le mouvement en attente a expiré.", "排队的移动已过期。" } },
      { "tbMacExpiredStart", new[] { "Native move expired during helper startup.", "El movimiento caducó mientras se iniciaba el ayudante.", "Le mouvement a expiré pendant le démarrage de l’assistant.", "助手启动期间移动已过期。" } },
      { "tbMacNotParked", new[] { "OBS did not park the native T-bar at the expected position.", "OBS no dejó el T-bar en la posición esperada.", "OBS n’a pas laissé le T-bar à la position attendue.", "OBS 没有把 T-bar 停在预期位置。" } },
      { "tbMacNotConfirmed", new[] { "Native slider position not confirmed.", "Posición del deslizador no confirmada.", "Position du curseur non confirmée.", "滑块位置未确认。" } },
      { "tbMacListenerOwner", new[] { "Expected exactly one local OBS listener owner.", "Se esperaba un único proceso dueño del servidor local de OBS.", "Un seul processus propriétaire du serveur local d’OBS était attendu.", "预期只有一个本地 OBS 监听程序进程。" } },
      { "tbMacListenerInspect", new[] { "Could not inspect the local OBS listener.", "No se pudo examinar el servidor local de OBS.", "Impossible d’examiner le serveur local d’OBS.", "无法检查本地 OBS 监听程序。" } },
      { "tbMacListenerUnknown", new[] { "Could not identify the local OBS listener.", "No se pudo identificar el servidor local de OBS.", "Impossible d’identifier le serveur local d’OBS.", "无法识别本地 OBS 监听程序。" } },
      { "tbHostInactive", new[] { "OBS session is inactive; command was not replayed.", "La sesión de OBS no está activa; el comando no se repitió.", "La session OBS est inactive ; la commande n’a pas été rejouée.", "OBS 会话未激活；命令没有重发。" } },
      { "tbHostNoReadback", new[] { "Native readback is unavailable.", "No se puede leer el deslizador.", "La lecture du curseur n’est pas disponible.", "无法读取滑块。" } },
      { "tbHostPrefix", new[] { "T-BAR:", "T-bar:", "T-bar :", "T-bar：" } },
      { "tbSliderPrefix", new[] { "Native slider:", "Deslizador:", "Curseur :", "滑块：" } },
      { "tbPadPushing", new[] { "Controller: pushing the T-bar while the button is held ({0} ms end to end)", "Mando: moviendo el T-bar mientras se mantiene el botón ({0} ms de extremo a extremo)", "Manette : le T-bar avance tant que le bouton est maintenu ({0} ms d’un bout à l’autre)", "手柄：按住按钮期间推动 T-bar（从头到尾 {0} 毫秒）" } },
      { "tbPadEasy", new[] { "Game controller: easy mode on. Hold a button 0.4 s for Preview to Program, Cut and other live actions (0.7 s for fade out and mic mute); a fade that pushes the T-bar starts after 0.15 s, and the right trigger works as usual.", "Mando: modo fácil activado. Mantén un botón 0,4 s para «Vista previa a Programa», el corte y otras acciones en directo (0,7 s para el fundido de salida y silenciar el micrófono); un fundido que mueve el T-bar empieza tras 0,15 s, y el gatillo derecho funciona como siempre.", "Manette : mode facile activé. Maintenez un bouton 0,4 s pour « Aperçu en Programme », la coupe et les autres actions en direct (0,7 s pour le fondu de sortie et la coupure du micro) ; un fondu qui pousse le T-bar démarre après 0,15 s, et la gâchette droite fonctionne comme d’habitude.", "手柄：简易模式已开启。按住按钮 0.4 秒执行“预览推至输出”、切换和其他直播操作（淡出和麦克风静音为 0.7 秒）；推动 T-bar 的淡变在 0.15 秒后开始，右扳机照常使用。" } },
      { "tbHostMixOnlyOn", new[] { "The controls are on for Stream Deck, OpenDeck and MIDI only: no TourBox shortcuts, native T-bar or VJster.", "Los controles están activos solo para Stream Deck, OpenDeck y MIDI: sin atajos de TourBox, T-bar ni VJster.", "Les commandes sont actives pour Stream Deck, OpenDeck et MIDI seulement : pas de raccourcis TourBox, de T-bar ni de VJster.", "控制仅对 Stream Deck、OpenDeck 和 MIDI 开启：没有 TourBox 快捷键、T-bar 或 VJster。" } },
      { "tbStatusThrow", new[] { "Studio Mode · Bridge T-bar {0}", "Modo Estudio · T-bar de Companion {0}", "Mode studio · T-bar de Companion {0}", "工作室模式 · Companion 的 T-bar {0}" } },
      { "tbStatusOn", new[] { "Studio Mode on · No bridge-owned manual fade", "Modo Estudio activado · Sin fundido manual de Companion", "Mode studio activé · Aucun fondu manuel de Companion", "工作室模式已开启 · 没有 Companion 的手动淡变" } },
      { "tbStatusOff", new[] { "Studio Mode off · No bridge-owned manual fade", "Modo Estudio desactivado · Sin fundido manual de Companion", "Mode studio désactivé · Aucun fondu manuel de Companion", "工作室模式已关闭 · 没有 Companion 的手动淡变" } },
      { "tbResult", new[] { "{0} · T-bar {1}", "{0} · T-bar {1}", "{0} · T-bar {1}", "{0} · T-bar {1}" } },
      { "tbHostArmedReadyOn", new[] { "Host armed; native T-bar available, grouped mix enabled.", "Controles listos; T-bar disponible, mezcla agrupada activada.", "Commandes prêtes ; T-bar disponible, mélange groupé activé.", "控制已就绪；T-bar 可用，分组混音已开启。" } },
      { "tbHostArmedReadyOff", new[] { "Host armed; native T-bar available, grouped mix disabled.", "Controles listos; T-bar disponible, mezcla agrupada desactivada.", "Commandes prêtes ; T-bar disponible, mélange groupé désactivé.", "控制已就绪；T-bar 可用，分组混音已关闭。" } },
      { "tbHostArmedWaitOn", new[] { "Host armed; native T-bar waiting, grouped mix enabled.", "Controles listos; T-bar en espera, mezcla agrupada activada.", "Commandes prêtes ; T-bar en attente, mélange groupé activé.", "控制已就绪；T-bar 等待中，分组混音已开启。" } },
      { "tbHostArmedWaitOff", new[] { "Host armed; native T-bar waiting, grouped mix disabled.", "Controles listos; T-bar en espera, mezcla agrupada desactivada.", "Commandes prêtes ; T-bar en attente, mélange groupé désactivé.", "控制已就绪；T-bar 等待中，分组混音已关闭。" } },
      { "tbHostStdin", new[] { "Stdin input only.", "Solo entrada estándar.", "Entrée standard seulement.", "仅标准输入。" } },
      { "tbHostShortcuts", new[] { "Exclusive Mac shortcuts enabled.", "Atajos exclusivos de Mac activados.", "Raccourcis Mac exclusifs activés.", "已开启 Mac 专用快捷键。" } },
      { "tbTcpTable", new[] { "Invalid TCP listener table.", "La tabla de conexiones TCP no es válida.", "La table des connexions TCP n’est pas valide.", "TCP 监听表无效。" } },
      { "tbLsofMeta", new[] { "Invalid local listener metadata.", "Los datos del servidor local no son válidos.", "Les données du serveur local ne sont pas valides.", "本地监听程序的数据无效。" } },
      { "tbLsofRecord", new[] { "Incomplete local listener record.", "El registro del servidor local está incompleto.", "L’enregistrement du serveur local est incomplet.", "本地监听程序的记录不完整。" } },
      { "tbLsofPid", new[] { "Invalid local listener PID.", "El PID del servidor local no es válido.", "Le PID du serveur local n’est pas valide.", "本地监听程序的 PID 无效。" } },
      { "tbLsofFd", new[] { "Invalid local listener descriptor.", "El descriptor del servidor local no es válido.", "Le descripteur du serveur local n’est pas valide.", "本地监听程序的描述符无效。" } },
      { "tbLsofEndpoint", new[] { "Listener is not a matching loopback endpoint.", "El servidor no es una dirección local (loopback) que coincida.", "Le serveur n’est pas une adresse locale (loopback) correspondante.", "监听程序不是匹配的本机（loopback）地址。" } },
      { "tbNativeNoWindow", new[] { "Cannot find the main OBS window. Keep it open on this desktop, with Studio Mode on and the T-bar visible.", "No se encuentra la ventana principal de OBS. Mantenla abierta en este escritorio, con Modo Estudio activado y el T-bar visible.", "Impossible de trouver la fenêtre principale d’OBS. Gardez-la ouverte sur ce bureau, avec le Mode studio activé et le T-bar visible.", "找不到 OBS 主窗口。请让它在此桌面上保持打开，开启工作室模式并让 T-bar 可见。" } },
      { "tbNativeNoTbar", new[] { "Cannot find the T-bar in OBS. Keep the main OBS window open, with Studio Mode on and the T-bar visible.", "No se encuentra el T-bar en OBS. Mantén abierta la ventana principal de OBS, con Modo Estudio activado y el T-bar visible.", "Impossible de trouver le T-bar dans OBS. Gardez la fenêtre principale d’OBS ouverte, avec le Mode studio activé et le T-bar visible.", "在 OBS 中找不到 T-bar。请保持 OBS 主窗口打开，开启工作室模式并让 T-bar 可见。" } },
      { "tbMacAx", new[] { "Accessibility denied; grant the responsible app through normal macOS controls", "Accesibilidad denegada; concede el permiso a la app responsable desde los ajustes normales de macOS", "Accessibilité refusée ; accordez l’autorisation à l’app responsable dans les réglages habituels de macOS", "辅助功能被拒绝；请在 macOS 的常规设置中为相应的 App 授权" } },
      { "tbObsExited", new[] { "OBS process exited", "OBS se cerró", "OBS s’est fermé", "OBS 已退出" } },
      { "tbObsExitedIdentity", new[] { "OBS process exited or identity changed", "OBS se cerró o se reinició", "OBS s’est fermé ou a été relancé", "OBS 已退出或已重新启动" } },
      { "tbPadRemap", new[] { "The right trigger is the T-bar and cannot be remapped.", "El gatillo derecho es el T-bar y no se puede reasignar.", "La gâchette droite est le T-bar et ne peut pas être réaffectée.", "右扳机就是 T-bar，不能重新指定。" } },
      { "tbPadLeftAt", new[] { "Game controller: T-bar left at {0}%.", "Mando: T-bar dejado en {0} %.", "Manette : T-bar laissé à {0} %.", "手柄：T-bar 停在 {0}%。" } },
      { "tbPadTriggerWaits", new[] { "Game controller: the right trigger waits while the T-bar is left part-way.", "Mando: el gatillo derecho espera mientras el T-bar está a medias.", "Manette : la gâchette droite attend tant que le T-bar est à mi-course.", "手柄：T-bar 停在中途时，右扳机会等待。" } },
      { "tbPadHold", new[] { "Hold {0} to carry on, press {1} to finish at once or {2} to go back to Program.", "Mantén {0} para continuar, pulsa {1} para terminar de inmediato o {2} para volver a Programa.", "Maintenez {0} pour continuer, appuyez sur {1} pour terminer tout de suite ou sur {2} pour revenir au Programme.", "按住 {0} 继续，按 {1} 立即完成，或按 {2} 回到输出。" } },
      { "tbNativeMoved", new[] { "T-bar moved; actual {0}", "El T-bar se movió a mano (está en {0}); no se tocó", "Le T-bar a été déplacé à la main (il est à {0}) ; il n’a pas été touché", "T-bar 已被手动移动（现在在 {0}）；未作改动" } },
      { "tbMacMoved", new[] { "guard: external movement: actual {0}, expected {1}", "el T-bar se movió a mano: está en {0}, se esperaba {1}", "le T-bar a été déplacé à la main : il est à {0}, {1} était attendu", "T-bar 已被手动移动：现在在 {0}，预期 {1}" } },
      { "tbPadFiresOnRelease", new[] { "`{0}` fires when the trigger is let go, so it cannot be `{1}`. Put `{1}` on a press.", "`{0}` actúa al soltar el gatillo, así que no puede ser `{1}`. Asigna `{1}` a una pulsación.", "`{0}` agit quand la gâchette est relâchée, donc ce ne peut pas être `{1}`. Mettez `{1}` sur un appui.", "`{0}` 在松开扳机时触发，因此不能是 `{1}`。请把 `{1}` 设为按下时触发。" } },
      { "tbPadLetGoTooSoon", new[] { "Game controller: {0} was let go too soon. OBS plays its own transition here, so Preview to Program needs a {1} s hold (easy mode).", "Mando: {0} se soltó demasiado pronto. Aquí OBS hace su propia transición, así que «Vista previa a Programa» necesita mantener {1} s (modo fácil).", "Manette : {0} a été relâché trop tôt. Ici OBS joue sa propre transition, donc « Aperçu en Programme » demande un maintien de {1} s (mode facile).", "手柄：{0} 松开得太早。这里由 OBS 播放它自己的过渡，所以“预览推至输出”需要按住 {1} 秒（简易模式）。" } },
      { "tbPadTooBrief", new[] { "Game controller: {0} was pressed too briefly. Hold it for {1} s for {2} (easy mode).", "Mando: {0} se pulsó demasiado poco. Mantenlo {1} s para {2} (modo fácil).", "Manette : {0} a été appuyé trop brièvement. Maintenez-le {1} s pour {2} (mode facile).", "手柄：{0} 按得太短。要执行 {2}，请按住 {1} 秒（简易模式）。" } },
      { "tbNoFocusChange", new[] { "UI Automation would change focus", "Leer el T-bar habría quitado el foco a OBS, así que no se tocó", "Lire le T-bar aurait retiré le focus à OBS ; il n’a donc pas été touché", "读取 T-bar 会让 OBS 失去焦点，因此没有动它" } },
      { "tbErrorPrefix", new[] { "ERROR:", "ERROR:", "ERREUR :", "错误：" } },
      { "tbNotReloadedPrefix", new[] { "Settings not reloaded:", "Ajustes no recargados:", "Paramètres non rechargés :", "设置未重新载入：" } },
      { "activity", new[] { "Activity", "Actividad", "Activité", "活动" } },
      { "saveStart", new[] { "Start", "Iniciar", "Démarrer", "启动" } },
      { "save", new[] { "Save assignments", "Guardar asignaciones", "Enregistrer les affectations", "保存分配" } },
      { "feedback", new[] { "Show / hide feedback", "Mostrar / ocultar avisos", "Afficher / masquer l’état", "显示 / 隐藏反馈" } },
      { "help", new[] { "Help", "Ayuda", "Aide", "帮助" } },
      { "configUnreadable", new[] { "Cannot read config.json. Back up or repair the file in {0}.", "No se puede leer config.json. Haz una copia de seguridad o repara el archivo en {0}.", "Impossible de lire config.json. Sauvegardez ou réparez le fichier dans {0}.", "无法读取 config.json。请备份或修复 {0} 中的文件。" } },
      { "mapUnreadable", new[] { "Cannot read the control map. Install Fadester Companion again, or extract the whole ZIP again.", "No se puede leer el mapa de controles. Vuelve a instalar Fadester Companion o vuelve a extraer todo el archivo ZIP.", "Impossible de lire le plan des commandes. Réinstallez Fadester Companion ou extrayez à nouveau tout le fichier ZIP.", "无法读取控制映射。请重新安装 Fadester Companion，或重新解压整个 ZIP 文件。" } },
      { "cannotWrite", new[] { "Existing config could not be read.", "No se pudo leer la configuración existente.", "Impossible de lire la configuration existante.", "无法读取现有配置。" } },
      { "saved", new[] { "Assignments saved.", "Asignaciones guardadas.", "Affectations enregistrées.", "分配已保存。" } },
      { "savedApplied", new[] { "Saved. The running controls use the new settings now.", "Guardado. Los controles en marcha ya usan los nuevos ajustes.", "Enregistré. Les commandes en cours utilisent déjà les nouveaux réglages.", "已保存。正在运行的控制现已使用新设置。" } },
      { "savedRestart", new[] { "Assignments saved. Stop and restart controls to apply.", "Asignaciones guardadas. Detén y reinicia los controles para aplicarlas.", "Affectations enregistrées. Arrêtez puis redémarrez les commandes pour les appliquer.", "分配已保存。请停止并重启控制以应用更改。" } },
      { "bridgeMissing", new[] { "A file of the app is missing: FadesterCompanionBridge.exe. Install Fadester Companion again, or extract the whole ZIP again.", "Falta un archivo de la aplicación: FadesterCompanionBridge.exe. Vuelve a instalar Fadester Companion o vuelve a extraer todo el archivo ZIP.", "Un fichier de l’application est introuvable : FadesterCompanionBridge.exe. Réinstallez Fadester Companion ou extrayez à nouveau tout le fichier ZIP.", "缺少应用文件：FadesterCompanionBridge.exe。请重新安装 Fadester Companion，或重新解压整个 ZIP 文件。" } },
      { "obsTimeout", new[] { "OBS did not answer. Check the port and password.", "OBS no responde. Comprueba el puerto y la contraseña.", "OBS n’a pas répondu. Vérifiez le port et le mot de passe.", "OBS 没有响应。请检查端口和密码。" } },
      { "obsUnavailable", new[] { "Cannot connect to OBS. Check WebSocket settings.", "No se puede conectar con OBS. Comprueba los ajustes de WebSocket.", "Impossible de se connecter à OBS. Vérifiez les paramètres WebSocket.", "无法连接 OBS。请检查 WebSocket 设置。" } },
      { "noScenes", new[] { "OBS sent no scene list. Click Read scenes and inputs from OBS to try again.", "OBS no envió la lista de escenas. Haz clic en Leer escenas y entradas de OBS para intentarlo de nuevo.", "OBS n’a pas envoyé la liste des scènes. Cliquez sur Lire les scènes et entrées d’OBS pour réessayer.", "OBS 未发送场景列表。请点击「从 OBS 读取场景和输入」重试。" } },
      { "sceneSummary", new[] { "Program: {0}   •   Preview: {1}   •   Studio Mode: {2}", "Programa: {0}   •   Vista previa: {1}   •   Modo Estudio: {2}", "Programme : {0}   •   Aperçu : {1}   •   Mode studio : {2}", "输出：{0}   •   预览：{1}   •   工作室模式：{2}" } },
      { "on", new[] { "On", "Activo", "Activé", "开启" } },
      { "off", new[] { "Off", "Inactivo", "Désactivé", "关闭" } },
      { "obsConnected", new[] { "Connected to OBS. Scenes found: {0}.", "Conexión con OBS establecida. Escenas encontradas: {0}.", "Connexion à OBS établie. Scènes trouvées : {0}.", "已连接 OBS。找到 {0} 个场景。" } },
      { "stopped", new[] { "Controls stopped.", "Controles detenidos.", "Commandes arrêtées.", "控制已停止。" } },
      { "bridgeFailed", new[] { "Could not start or continue controls. See Activity for the shortcut or connection error.", "No se pudieron iniciar o mantener los controles. Consulta Actividad para ver el error de atajo o conexión.", "Impossible de démarrer ou de maintenir les commandes. Consultez Activité pour voir l’erreur de raccourci ou de connexion.", "无法启动或继续控制。请在「活动」中查看快捷键或连接错误。" } },
      { "bridgeNotStarted", new[] { "The controls did not start.", "Los controles no se iniciaron.", "Les commandes n’ont pas démarré.", "控制未能启动。" } },
      { "stop", new[] { "Stop", "Detener", "Arrêter", "停止" } },
      { "starting", new[] { "Starting the controls…", "Iniciando los controles…", "Démarrage des commandes…", "正在启动控制…" } },
      { "quitting", new[] { "Stopping the controls, then Fadester Companion quits…", "Deteniendo los controles; después Fadester Companion se cerrará…", "Arrêt des commandes, puis Fadester Companion se ferme…", "正在停止控制，然后 Fadester Companion 将退出…" } },
      { "trayQuitting", new[] { "Stopping the controls…", "Deteniendo los controles…", "Arrêt des commandes…", "正在停止控制…" } },
      { "finishing", new[] { "The controls are still finishing their current action. Click Stop again to end them.", "Los controles aún están terminando la acción actual. Haz clic de nuevo en Detener para cerrarlos.", "Les commandes terminent encore l’action en cours. Cliquez de nouveau sur Arrêter pour y mettre fin.", "控制仍在完成当前操作。再次点击「停止」即可结束。" } },
      { "bridgeEnded", new[] { "The controls did not stop in time, so Fadester Companion ended them. Check the T-bar and the selected transition in OBS.", "Los controles no se detuvieron a tiempo, así que Fadester Companion los cerró. Comprueba en OBS el T-bar y la transición seleccionada.", "Les commandes ne se sont pas arrêtées à temps : Fadester Companion les a donc fermées. Vérifiez dans OBS le T-bar et la transition sélectionnée.", "控制未能及时停止，Fadester Companion 已将其结束。请在 OBS 中检查 T-bar 和所选的转场。" } },
      { "openSettings", new[] { "Open settings folder", "Abrir la carpeta de configuración", "Ouvrir le dossier des paramètres", "打开设置文件夹" } },
      { "lastAction", new[] { "Fadester Companion · last action", "Fadester Companion · última acción", "Fadester Companion · dernière action", "Fadester Companion · 最近操作" } },
      { "obsNoAnswer", new[] { "OBS is not answering. In OBS, open Tools → WebSocket Server Settings and turn on Enable WebSocket server. Then click Read scenes and inputs from OBS.", "OBS no responde. En OBS, abre Herramientas → Ajustes del servidor WebSocket y marca Habilitar servidor WebSocket. Después haz clic en Leer escenas y entradas de OBS.", "OBS ne répond pas. Dans OBS, ouvrez Outils → Paramètres du serveur WebSocket et cochez Activer le serveur WebSocket. Cliquez ensuite sur Lire les scènes et entrées d’OBS.", "OBS 没有响应。在 OBS 中打开「工具 → WebSocket 服务器设置」，勾选「开启 WebSocket 服务器」。然后点击「从 OBS 读取场景和输入」。" } },
      { "obsNoPassword", new[] { "OBS has no WebSocket password yet. In OBS, open Tools → WebSocket Server Settings. Turn on Enable WebSocket server and Enable Authentication, then click OK. Then click Read scenes and inputs from OBS.", "OBS aún no tiene contraseña de WebSocket. En OBS, abre Herramientas → Ajustes del servidor WebSocket. Marca Habilitar servidor WebSocket y Habilitar autenticación, y haz clic en Aceptar. Después haz clic en Leer escenas y entradas de OBS.", "OBS n’a pas encore de mot de passe WebSocket. Dans OBS, ouvrez Outils → Paramètres du serveur WebSocket. Cochez Activer le serveur WebSocket et Utiliser l’authentification, puis cliquez sur OK. Cliquez ensuite sur Lire les scènes et entrées d’OBS.", "OBS 还没有 WebSocket 密码。在 OBS 中打开「工具 → WebSocket 服务器设置」，勾选「开启 WebSocket 服务器」和「开启身份认证」，然后点击「确定」。再点击「从 OBS 读取场景和输入」。" } },
      { "obsAuthOff", new[] { "Authentication is off in OBS. In OBS, open Tools → WebSocket Server Settings and turn on Enable Authentication. Then click Read scenes and inputs from OBS.", "La autenticación está desactivada en OBS. En OBS, abre Herramientas → Ajustes del servidor WebSocket y marca Habilitar autenticación. Después haz clic en Leer escenas y entradas de OBS.", "L’authentification est désactivée dans OBS. Dans OBS, ouvrez Outils → Paramètres du serveur WebSocket et cochez Utiliser l’authentification. Cliquez ensuite sur Lire les scènes et entrées d’OBS.", "OBS 中的身份验证已关闭。在 OBS 中打开「工具 → WebSocket 服务器设置」，勾选「开启身份认证」。然后点击「从 OBS 读取场景和输入」。" } },
      { "obsBadPassword", new[] { "OBS did not accept the password. In OBS, open Tools → WebSocket Server Settings and click Show Connect Info. Type that password in OBS password (filled in from OBS) on the Setup tab.", "OBS no aceptó la contraseña. En OBS, abre Herramientas → Ajustes del servidor WebSocket y haz clic en Mostrar información de conexión. Escribe esa contraseña en Contraseña de OBS (se rellena desde OBS), en la pestaña Configuración.", "OBS n’a pas accepté le mot de passe. Dans OBS, ouvrez Outils → Paramètres du serveur WebSocket et cliquez sur Afficher les informations de connexion. Saisissez ce mot de passe dans Mot de passe OBS (rempli depuis OBS), dans l’onglet Configuration.", "OBS 不接受该密码。在 OBS 中打开「工具 → WebSocket 服务器设置」，点击「显示连接信息」。在「设置」标签页的「OBS 密码（自动从 OBS 读取）」中输入该密码。" } },
      { "keepOpen", new[] { "Closing this window does not stop the controls: Fadester Companion stays in the notification area, beside the clock. To stop, click Stop, or right-click that icon and choose Quit Fadester Companion.", "Cerrar esta ventana no detiene los controles: Fadester Companion sigue en el área de notificación, junto al reloj. Para detenerlos, haz clic en Detener, o haz clic derecho en ese icono y elige Salir de Fadester Companion.", "Fermer cette fenêtre n’arrête pas les commandes : Fadester Companion reste dans la zone de notification, à côté de l’horloge. Pour arrêter, cliquez sur Arrêter, ou faites un clic droit sur cette icône et choisissez Quitter Fadester Companion.", "关闭此窗口不会停止控制：Fadester Companion 会留在时钟旁的通知区域。要停止，请点击「停止」，或右键点击该图标并选择「退出 Fadester Companion」。" } },
      { "liObsOn", new[] { "OBS: connected", "OBS: conectado", "OBS : connecté", "OBS：已连接" } },
      { "liObsLooking", new[] { "OBS: connecting…", "OBS: conectando…", "OBS : connexion…", "OBS：正在连接…" } },
      { "liObsClosed", new[] { "OBS: not running", "OBS: no está abierto", "OBS : non lancé", "OBS：未运行" } },
      { "liObsSetting", new[] { "OBS: one setting to turn on", "OBS: falta activar un ajuste", "OBS : un réglage à activer", "OBS：有一项设置需要开启" } },
      { "liObsPassword", new[] { "OBS: password not accepted", "OBS: contraseña no aceptada", "OBS : mot de passe refusé", "OBS：密码未被接受" } },
      { "liObsStudio", new[] { "OBS: turn on Studio Mode", "OBS: activa el Modo Estudio", "OBS : activez le mode studio", "OBS：请开启工作室模式" } },
      { "liPadOn", new[] { "Controller: connected", "Mando: conectado", "Manette : connectée", "手柄：已连接" } },
      { "liPadReady", new[] { "Controller: ready", "Mando: listo", "Manette : prête", "手柄：就绪" } },
      { "liPadMissing", new[] { "Controller: not found", "Mando: no encontrado", "Manette : introuvable", "手柄：未找到" } },
      { "liPadNone", new[] { "Controller: none plugged in", "Mando: ninguno conectado", "Manette : aucune branchée", "手柄：未连接" } },
      { "liPadIdle", new[] { "Controller: plugged in, not in use", "Mando: conectado, sin usar", "Manette : branchée, non utilisée", "手柄：已插入，未启用" } },
      { "liPadOff", new[] { "Controller: off", "Mando: desactivado", "Manette : désactivée", "手柄：已关闭" } },
      { "liCtlOn", new[] { "Controls: on", "Controles: activos", "Commandes : actives", "控制：已开启" } },
      { "controlsOnObs", new[] { "Connected to OBS. The controls are on.", "Conectado a OBS. Los controles están activos.", "Connecté à OBS. Les commandes sont actives.", "已连接 OBS。控制已开启。" } },
      { "liCtlOff", new[] { "Controls: off", "Controles: detenidos", "Commandes : arrêtées", "控制：已关闭" } },
      { "btnShowMe", new[] { "Show me", "Muéstramelo", "Montrez-moi", "演示给我看" } },
      { "btnUseIt", new[] { "Use it", "Usarlo", "L’utiliser", "启用" } },
      { "btnStart", new[] { "Start", "Iniciar", "Démarrer", "启动" } },
      { "btnTryAgain", new[] { "Try again", "Reintentar", "Réessayer", "重试" } },
      { "liCtlWaiting", new[] { "Controls: on, waiting for OBS", "Controles: activos, esperando a OBS", "Commandes : actives, en attente d’OBS", "控制：已开启，等待 OBS" } },
      { "autoStarted", new[] { "Controls started by themselves. Click Stop to turn them off.", "Los controles se iniciaron solos. Haz clic en Detener para apagarlos.", "Les commandes ont démarré d’elles-mêmes. Cliquez sur Arrêter pour les couper.", "控制已自动启动。点击「停止」可关闭。" } },
      { "btnClose", new[] { "Close", "Cerrar", "Fermer", "关闭" } },
      { "remindObsOpen", new[] { "Keep the main OBS window open, not minimised: the T-bar needs it.", "Mantén abierta la ventana principal de OBS, sin minimizar: el T-bar la necesita.", "Gardez la fenêtre principale d’OBS ouverte, pas réduite : le T-bar en a besoin.", "请保持 OBS 主窗口打开，不要最小化：T-bar 需要它。" } },
      { "remindObsFront", new[] { "TourBox: bring OBS to the front, or turn Auto Switch off in TourBox Console so the preset works with any app in front.", "TourBox: pon OBS en primer plano, o desactiva Auto Switch en TourBox Console para que el preajuste funcione con cualquier aplicación delante.", "TourBox : mettez OBS au premier plan, ou désactivez Auto Switch dans TourBox Console pour que le préréglage fonctionne quelle que soit l’application au premier plan.", "TourBox：请将 OBS 置于前台，或在 TourBox Console 中关闭 Auto Switch，让预设在任何应用位于前台时都能使用。" } },
      { "remindSelectPreset", new[] { "TourBox: select OBS Fadester for TourBox in TourBox Console. Another preset is active, so the TourBox does other things.", "TourBox: selecciona OBS Fadester for TourBox en TourBox Console. Hay otro preajuste activo, así que el TourBox hace otras cosas.", "TourBox : sélectionnez OBS Fadester for TourBox dans TourBox Console. Un autre préréglage est actif, le TourBox fait donc autre chose.", "TourBox：请在 TourBox Console 中选择 OBS Fadester for TourBox。当前启用的是另一个预设，TourBox 会执行其他操作。" } },
      { "showServerTitle", new[] { "Turn on OBS's WebSocket server", "Activa el servidor WebSocket de OBS", "Activer le serveur WebSocket d’OBS", "开启 OBS 的 WebSocket 服务器" } },
      { "showPasswordTitle", new[] { "Find OBS's WebSocket password", "Busca la contraseña WebSocket de OBS", "Trouver le mot de passe WebSocket d’OBS", "查找 OBS 的 WebSocket 密码" } },
      { "showStudioTitle", new[] { "Turn on Studio Mode", "Activa el Modo Estudio", "Activer le mode studio", "开启工作室模式" } },
      { "showStudioHint", new[] { "In OBS, click Studio Mode under Controls, at the bottom right of the main window, and choose the Fade transition beside it. Then click Read scenes and inputs from OBS.", "En OBS, haz clic en Modo Estudio, en Controles, abajo a la derecha de la ventana principal, y elige la transición Desvanecimiento a su lado. Después haz clic en Leer escenas y entradas de OBS.", "Dans OBS, cliquez sur Mode studio dans Commandes, en bas à droite de la fenêtre principale, et choisissez la transition Fondu à côté. Cliquez ensuite sur Lire les scènes et entrées d’OBS.", "在 OBS 中，点击主窗口右下角「控制按钮」中的「工作室模式」，并在旁边选择「淡入淡出」转场。然后点击「从 OBS 读取场景和输入」。" } },
      { "obsUiTools", new[] { "Tools", "Herramientas", "Outils", "工具" } },
      { "obsUiWsSettings", new[] { "WebSocket Server Settings", "Ajustes del servidor WebSocket", "Paramètres du serveur WebSocket", "WebSocket 服务器设置" } },
      { "obsUiEnable", new[] { "Enable WebSocket server", "Habilitar servidor WebSocket", "Activer le serveur WebSocket", "开启 WebSocket 服务器" } },
      { "obsUiAuth", new[] { "Enable Authentication", "Habilitar autenticación", "Utiliser l’authentification", "开启身份认证" } },
      { "obsUiConnectInfo", new[] { "Show Connect Info", "Mostrar información de conexión", "Afficher les informations de connexion", "显示连接信息" } },
      { "obsUiOk", new[] { "OK", "Aceptar", "OK", "确定" } },
      { "obsUiStudio", new[] { "Studio Mode", "Modo Estudio", "Mode studio", "工作室模式" } },
      { "obsUiFade", new[] { "Fade", "Desvanecimiento", "Fondu", "淡入淡出" } },
      { "anchorField", new[] { "Preview anchor {0} (TourBox {1})", "Ancla vista previa {0} (TourBox {1})", "Ancre d’aperçu {0} (TourBox {1})", "预览锚点 {0}（TourBox {1}）" } },
      { "vsNotLoaded", new[] { "Visual Sidechain: NOT LOADED", "Visual Sidechain: NO CARGADO", "Visual Sidechain : NON CHARGÉ", "Visual Sidechain：未加载" } },
      { "vsPanic", new[] { "Visual Sidechain: PANIC", "Visual Sidechain: PÁNICO", "Visual Sidechain : PANIQUE", "Visual Sidechain：紧急停止" } },
      { "vsNoAudio", new[] { "Visual Sidechain: NO AUDIO", "Visual Sidechain: SIN AUDIO", "Visual Sidechain : SANS AUDIO", "Visual Sidechain：无音频" } },
      { "vsMeterActive", new[] { "Visual Sidechain: {0} BPM · Beat {1}/4 · {2}", "Visual Sidechain: {0} BPM · Pulso {1}/4 · {2}", "Visual Sidechain : {0} BPM · Temps {1}/4 · {2}", "Visual Sidechain：{0} BPM · 第 {1}/4 拍 · {2}" } },
      { "vsMeterLocked", new[] { "Visual Sidechain: {0} BPM [LOCK] · Beat {1}/4 · {2}", "Visual Sidechain: {0} BPM [FIJO] · Pulso {1}/4 · {2}", "Visual Sidechain : {0} BPM [FIXE] · Temps {1}/4 · {2}", "Visual Sidechain：{0} BPM [锁定] · 第 {1}/4 拍 · {2}" } },
      { "liCtrMidi", new[] { "MIDI: {0}", "MIDI: {0}", "MIDI : {0}", "MIDI：{0}" } },
      { "liCtrDeck", new[] { "Stream Deck: active", "Stream Deck: activo", "Stream Deck : actif", "Stream Deck：已启用" } },
      { "liCtrOpenDeck", new[] { "OpenDeck: active", "OpenDeck: activo", "OpenDeck : actif", "OpenDeck：已启用" } },
      { "liCtrMany", new[] { "Controllers: {0} active", "Controladores: {0} activos", "Contrôleurs : {0} actifs", "控制器：{0} 个在用" } },
      { "liCtrMidiLost", new[] { "MIDI: disconnected", "MIDI: desconectado", "MIDI : déconnecté", "MIDI：已断开" } },
      { "liCtrNone", new[] { "Controller: none", "Controlador: ninguno", "Contrôleur : aucun", "控制器：无" } },
      { "appearance", new[] { "Appearance", "Apariencia", "Apparence", "外观" } },
      { "appearanceSystem", new[] { "Match system", "Igual que el sistema", "Comme le système", "跟随系统" } },
      { "appearanceLight", new[] { "Light", "Claro", "Clair", "浅色" } },
      { "appearanceDark", new[] { "Dark", "Oscuro", "Sombre", "深色" } },
      { "appearanceNext", new[] { "Applies after you quit and reopen Fadester Companion.", "Se aplica al salir de Fadester Companion y volver a abrirlo.", "S’applique après avoir quitté puis rouvert Fadester Companion.", "退出并重新打开 Fadester Companion 后生效。" } },
      { "liTbReady", new[] { "TourBox: ready", "TourBox: listo", "TourBox : prêt", "TourBox：就绪" } },
      { "liTbNotUsed", new[] { "TourBox: not in use", "TourBox: no se usa", "TourBox : non utilisé", "TourBox：未使用" } },
      { "liTbClosed", new[] { "TourBox Console: closed", "TourBox Console: cerrado", "TourBox Console : fermé", "TourBox Console：未打开" } },
      { "importAutoHint", new[] { "Turn Auto Switch off in TourBox Console and select OBS Fadester for TourBox: the TourBox then works whichever app is in front (OBS, Chrome or any other).", "Desactiva Auto Switch en TourBox Console y selecciona OBS Fadester for TourBox: así el TourBox funciona con cualquier aplicación delante (OBS, Chrome u otra).", "Désactivez Auto Switch dans TourBox Console et sélectionnez OBS Fadester for TourBox : le TourBox fonctionne alors quelle que soit l’application au premier plan (OBS, Chrome ou autre).", "在 TourBox Console 中关闭 Auto Switch 并选择 OBS Fadester for TourBox：这样无论哪个应用在前台（OBS、Chrome 或其他），TourBox 都能使用。" } },
      { "liTbOld", new[] { "TourBox: old preset", "TourBox: preajuste antiguo", "TourBox : ancien préréglage", "TourBox：预设已过时" } },
      { "btnImportNew", new[] { "Import new preset", "Importar el nuevo", "Importer le nouveau", "导入新预设" } },
      { "tbOldNote", new[] { "TourBox Console has an older OBS Fadester preset: some controls do other things (the Knob may change the mix level instead of the video speed). Click Import new preset on the TourBox light and import it into each OBS Fadester preset in Console. Delete any old copy that Console still lists.", "TourBox Console tiene un preajuste OBS Fadester antiguo: algunos controles hacen otra cosa (el Knob puede cambiar el nivel de la mezcla en vez de la velocidad del vídeo). Haz clic en Importar el nuevo en la luz de TourBox e impórtalo en cada preajuste OBS Fadester de Console. Borra cualquier copia antigua que Console siga mostrando.", "TourBox Console contient un ancien préréglage OBS Fadester : certaines commandes font autre chose (le Knob peut changer le niveau du mixage au lieu de la vitesse de la vidéo). Cliquez sur Importer le nouveau sur le voyant TourBox et importez-le dans chaque préréglage OBS Fadester de Console. Supprimez toute ancienne copie que Console affiche encore.", "TourBox Console 中有旧版 OBS Fadester 预设：部分控件的作用不同（Knob 可能调整混音电平而不是视频速度）。点击 TourBox 指示灯上的“导入新预设”，并将其导入 Console 中的每个 OBS Fadester 预设。删除 Console 中仍列出的旧副本。" } },
      { "liTbMissing", new[] { "TourBox Console: not installed", "TourBox Console: no instalado", "TourBox Console : non installé", "TourBox Console：未安装" } },
      { "liTbOff", new[] { "TourBox: off", "TourBox: desactivado", "TourBox : désactivé", "TourBox：已关闭" } },
      { "liVjOff", new[] { "VJster: off", "VJster: desactivado", "VJster : désactivé", "VJster：已关闭" } },
      { "liVjReady", new[] { "VJster: ready", "VJster: listo", "VJster : prêt", "VJster：就绪" } },
      { "liVjOn", new[] { "VJster: connected", "VJster: conectado", "VJster : connecté", "VJster：已连接" } },
      { "liVjWait", new[] { "VJster: waiting for video", "VJster: esperando un vídeo", "VJster : en attente d’une vidéo", "VJster：正在等待视频" } },
      { "liVjPort", new[] { "VJster: port in use", "VJster: puerto en uso", "VJster : port occupé", "VJster：端口被占用" } },
      { "stillTrying", new[] { "Fadester Companion keeps trying, with a longer pause each time (up to a minute). Save assignments tries at once.", "Fadester Companion sigue intentándolo, con una pausa cada vez más larga (hasta un minuto). Guardar asignaciones lo intenta al momento.", "Fadester Companion continue d’essayer, avec une pause de plus en plus longue (jusqu’à une minute). Enregistrer les affectations réessaie tout de suite.", "Fadester Companion 会继续尝试，每次间隔更长（最长一分钟）。点击「保存分配」可立即重试。" } },
      { "unassigned", new[] { "Unassigned", "Sin asignar", "Non affecté", "未分配" } },
      { "unavailable", new[] { "Unavailable: {0}", "No disponible: {0}", "Indisponible : {0}", "不可用：{0}" } },
      { "liVjDeck", new[] { "VJster: on your Stream Deck", "VJster: en tu Stream Deck", "VJster : sur votre Stream Deck", "VJster：由 Stream Deck 控制" } },
      { "btnOpenConsole", new[] { "Open Console", "Abrir Console", "Ouvrir Console", "打开 Console" } },
      { "btnDownload", new[] { "Download", "Descargar", "Télécharger", "下载" } },
      { "btnBringObs", new[] { "Bring OBS to Front", "Traer OBS al frente", "Mettre OBS au premier plan", "将 OBS 置于前台" } },
      { "btnShowWhere", new[] { "Show me where to click", "Muéstrame dónde hacer clic", "Montrez-moi où cliquer", "告诉我点哪里" } },
      { "showVjWaitTitle", new[] { "Connect a YouTube video to VJster", "Conecta un vídeo de YouTube a VJster", "Connecter une vidéo YouTube à VJster", "将 YouTube 视频连接到 VJster" } },
      { "showVjWaitHint", new[] { "Either open a YouTube video in Google Chrome with the VJster extension on, or click Copy OBS Browser Source URL on the Setup tab and paste that link into an OBS Browser Source.", "Abre un vídeo de YouTube en Google Chrome con la extensión VJster activada, o haz clic en Copiar URL para fuente de navegador de OBS en la pestaña Configuración y pega ese enlace en una fuente de navegador de OBS.", "Ouvrez une vidéo YouTube dans Google Chrome avec l’extension VJster activée, ou cliquez sur Copier l’URL pour la source Navigateur web d’OBS dans l’onglet Configuration et collez ce lien dans une source Navigateur web d’OBS.", "在已启用 VJster 扩展程序的 Google Chrome 中打开一个 YouTube 视频，或在「设置」标签页点击「复制 OBS 浏览器源 URL」，然后将该链接粘贴到 OBS 浏览器源中。" } },
      { "showVjPortTitle", new[] { "VJster port {0} is in use", "El puerto {0} de VJster está en uso", "Le port VJster {0} est occupé", "VJster 端口 {0} 已被占用" } },
      { "showVjPortHint", new[] { "Quit Stream Deck (or untick Keep the link on under OBS page in a VJster action's settings, then remove the VJster actions from the deck), or stop the controls and change VJster port on the Setup tab and on the VJster extension's Options page.", "Cierra Stream Deck (o desmarca Mantener la conexión activa en Página de OBS, en los ajustes de una acción de VJster, y luego quita las acciones de VJster de Stream Deck), o detén los controles y cambia el puerto de VJster en la pestaña Configuración y en la página de opciones de la extensión VJster.", "Quittez Stream Deck (ou décochez Garder la liaison active sous Page OBS dans les réglages d’une action VJster, puis retirez les actions VJster de Stream Deck), ou arrêtez les commandes et changez le port VJster dans l’onglet Configuration et sur la page d’options de l’extension VJster.", "退出 Stream Deck（或在某个 VJster 操作的设置中，于「OBS 页面」下取消勾选「保持连接开启」，然后从 Stream Deck 移除 VJster 操作），或者停止控制，然后在「设置」标签页和 VJster 扩展程序的选项页中更改 VJster 端口。" } },
      { "vjCardPortHead", new[] { "Port {0} is held by another app, such as Stream Deck", "Otra aplicación, como Stream Deck, ocupa el puerto {0}", "Le port {0} est occupé par une autre application, comme Stream Deck", "端口 {0} 被其他应用（例如 Stream Deck）占用" } },
      { "vjCardPortA", new[] { "Option A: Quit Stream Deck", "Opción A: cierra Stream Deck", "Option A : quitter Stream Deck", "方案 A：退出 Stream Deck" } },
      { "vjCardPortABody", new[] { "Quit Elgato Stream Deck (or untick Keep the link on under OBS page in a VJster action's settings, then remove the VJster actions from the deck), then stop and start the controls.", "Cierra Elgato Stream Deck (o desmarca Mantener la conexión activa en Página de OBS, en los ajustes de una acción de VJster, y luego quita las acciones de VJster de Stream Deck) y luego detén e inicia los controles.", "Quittez Elgato Stream Deck (ou décochez Garder la liaison active sous Page OBS dans les réglages d’une action VJster, puis retirez les actions VJster de Stream Deck), puis arrêtez et redémarrez les commandes.", "退出 Elgato Stream Deck（或在某个 VJster 操作的设置中，于「OBS 页面」下取消勾选「保持连接开启」，然后从 Stream Deck 移除 VJster 操作），然后停止并重新启动控制。" } },
      { "vjCardPortB", new[] { "Option B: Pick another port", "Opción B: elige otro puerto", "Option B : choisir un autre port", "方案 B：选择其他端口" } },
      { "vjCardPortBBody", new[] { "Change VJster port (for example to 48151) on the Setup tab and on the VJster extension's Options page.", "Cambia el puerto de VJster (por ejemplo a 48151) en la pestaña Configuración y en la página de opciones de la extensión VJster.", "Changez le port VJster (par exemple 48151) dans l’onglet Configuration et sur la page d’options de l’extension VJster.", "在「设置」标签页和 VJster 扩展程序的选项页中更改 VJster 端口（例如改为 48151）。" } },
      { "vjCardWaitHead", new[] { "Connect a YouTube video to Fadester Companion", "Conecta un vídeo de YouTube a Fadester Companion", "Connectez une vidéo YouTube à Fadester Companion", "将 YouTube 视频连接到 Fadester Companion" } },
      { "vjCardChrome", new[] { "In Google Chrome", "En Google Chrome", "Dans Google Chrome", "在 Google Chrome 中" } },
      { "vjCardChromeBody", new[] { "1. Make sure the VJster extension is on.\n2. Open or refresh a YouTube video and press Play.", "1. Comprueba que la extensión VJster está activada.\n2. Abre o recarga un vídeo de YouTube y pulsa Reproducir.", "1. Vérifiez que l’extension VJster est activée.\n2. Ouvrez ou actualisez une vidéo YouTube et lancez la lecture.", "1. 确认 VJster 扩展程序已开启。\n2. 打开或刷新一个 YouTube 视频并点击播放。" } },
      { "vjCardObs", new[] { "Or directly in OBS Studio", "O directamente en OBS Studio", "Ou directement dans OBS Studio", "或直接在 OBS Studio 中" } },
      { "vjCardObsBody", new[] { "1. Click Copy OBS Browser Source URL.\n2. Add a Browser Source in OBS and paste that link.", "1. Haz clic en Copiar URL para fuente de navegador de OBS.\n2. Añade una fuente de navegador en OBS y pega ese enlace.", "1. Cliquez sur Copier l’URL pour la source Navigateur web d’OBS.\n2. Ajoutez une source Navigateur web dans OBS et collez ce lien.", "1. 点击「复制 OBS 浏览器源 URL」。\n2. 在 OBS 中添加浏览器源并粘贴该链接。" } },
      { "showTbTitle", new[] { "Import into TourBox Console: 3 quick clicks", "Importar en TourBox Console: 3 clics", "Importer dans TourBox Console : 3 clics", "导入 TourBox Console：只需点 3 下" } },
      { "showTbHint", new[] { "In TourBox Console, click Import at the top of Preset List, press Ctrl+V and then Enter to open the copied path. Then turn Auto Switch off and select OBS Fadester for TourBox.", "En TourBox Console, haz clic en Import arriba de Preset List y pulsa Ctrl+V y luego Intro para abrir la ruta copiada. Después desactiva Auto Switch y selecciona OBS Fadester for TourBox.", "Dans TourBox Console, cliquez sur Import en haut de Preset List, appuyez sur Ctrl+V puis Entrée pour ouvrir le chemin copié. Désactivez ensuite Auto Switch et sélectionnez OBS Fadester for TourBox.", "在 TourBox Console 中点击 Preset List 上方的 Import，按 Ctrl+V 再按 Enter 打开复制的路径。然后关闭 Auto Switch 并选择 OBS Fadester for TourBox。" } },
      { "obsNotFound", new[] { "OBS Studio is not running. Start it, then try again.", "OBS Studio no está abierto. Ábrelo e inténtalo de nuevo.", "OBS Studio n’est pas lancé. Démarrez-le, puis réessayez.", "OBS Studio 未运行。请启动它，然后重试。" } },
      { "consoleDownloadOpened", new[] { "Opened the TourBox Console download page in your browser.", "Se abrió la página de descarga de TourBox Console en el navegador.", "La page de téléchargement de TourBox Console s’est ouverte dans votre navigateur.", "已在浏览器中打开 TourBox Console 下载页面。" } },
      { "btnTurnOn", new[] { "Turn on", "Activar", "Activer", "开启" } },
      { "studioTurnedOn", new[] { "Studio Mode is on.", "El Modo Estudio está activado.", "Le mode studio est activé.", "工作室模式已开启。" } },
      { "liTbNone", new[] { "TourBox: preset not imported", "TourBox: preajuste sin importar", "TourBox : préréglage non importé", "TourBox：尚未导入预设" } },
      { "btnImport", new[] { "Import", "Importar", "Importer", "导入" } },
      { "btnOpenObs", new[] { "Open OBS", "Abrir OBS", "Ouvrir OBS", "打开 OBS" } },
      { "obsClosedHead", new[] { "OBS isn't running. Click {0} below.", "OBS no está abierto. Haz clic en {0} abajo.", "OBS n’est pas lancé. Cliquez sur {0} ci-dessous.", "OBS 未运行。请点击下方的「{0}」。" } },
      { "obsWaiting", new[] { "OBS is open. Waiting for its WebSocket server on port {0}…", "OBS está abierto. Esperando su servidor WebSocket en el puerto {0}…", "OBS est ouvert. En attente de son serveur WebSocket sur le port {0}…", "OBS 已打开。正在等待端口 {0} 上的 WebSocket 服务器…" } },
      { "trayOpen", new[] { "Open Fadester Companion", "Abrir Fadester Companion", "Ouvrir Fadester Companion", "打开 Fadester Companion" } },
      { "trayQuit", new[] { "Quit Fadester Companion", "Salir de Fadester Companion", "Quitter Fadester Companion", "退出 Fadester Companion" } },
      { "trayStillOn", new[] { "Fadester Companion is still running and the controls stay on. Click this icon to open the window; right-click it and choose Quit Fadester Companion to stop.", "Fadester Companion sigue abierto y los controles siguen activos. Haz clic en este icono para abrir la ventana; haz clic derecho en él y elige Salir de Fadester Companion para detenerlos.", "Fadester Companion tourne toujours et les commandes restent actives. Cliquez sur cette icône pour ouvrir la fenêtre ; faites un clic droit dessus et choisissez Quitter Fadester Companion pour arrêter.", "Fadester Companion 仍在运行，控制保持开启。点击此图标可打开窗口；要停止，请右键点击它并选择「退出 Fadester Companion」。" } },
      { "afterSetupTray", new[] { "Fadester Companion is running. Click its icon beside the clock to open it.", "Fadester Companion se está ejecutando. Haz clic en su icono junto al reloj para abrirlo.", "Fadester Companion est en cours d’exécution. Cliquez sur son icône à côté de l’horloge pour l’ouvrir.", "Fadester Companion 正在运行。点击时钟旁边的图标即可打开它。" } },
      { "vjsterStoreLead", new[] { "Don't have VJster yet?", "¿Aún no tienes VJster?", "Vous n’avez pas encore VJster ?", "还没有 VJster？" } },
      { "vjsterStoreLink", new[] { "Add VJster to Chrome", "Añadir VJster a Chrome", "Ajouter VJster à Chrome", "将 VJster 添加到 Chrome" } },
      { "suiteLead", new[] { "Midi Fadester, Playlister and Fadester for OBS come free in one setup.", "Midi Fadester, Playlister y Fadester for OBS vienen gratis en un solo instalador.", "Midi Fadester, Playlister et Fadester for OBS sont gratuits, dans un seul programme d’installation.", "Midi Fadester、Playlister 和 Fadester for OBS 都在一个免费安装程序里。" } },
      { "suiteLink", new[] { "Download Fadester Suite Setup", "Descargar Fadester Suite Setup", "Télécharger Fadester Suite Setup", "下载 Fadester Suite Setup" } },
      { "updateCheckDaily", new[] { "Check for updates once a day", "Buscar actualizaciones una vez al día", "Rechercher les mises à jour une fois par jour", "每天检查一次更新" } },
      { "updateIsOut", new[] { "{0} {1} is out.", "Ya está disponible {0} {1}.", "{0} {1} est disponible.", "{0} {1} 已发布。" } },
      { "updateDownload", new[] { "Download", "Descargar", "Télécharger", "下载" } },
      { "suiteDownloading", new[] { "Your browser is downloading Fadester Suite Setup. Open it when it finishes: it ticks what this PC needs. If Windows says it protected your PC, click More info, then Run anyway.", "Tu navegador está descargando Fadester Suite Setup. Ábrelo cuando termine: marca lo que este equipo necesita. Si Windows dice que protegió tu PC, haz clic en Más información y luego en Ejecutar de todas formas.", "Votre navigateur télécharge Fadester Suite Setup. Ouvrez-le une fois le téléchargement terminé : il coche ce dont ce PC a besoin. Si Windows indique avoir protégé votre ordinateur, cliquez sur Informations complémentaires, puis sur Exécuter quand même.", "浏览器正在下载 Fadester Suite Setup。下载完成后打开它：它会勾选这台电脑需要的组件。如果 Windows 提示已保护你的电脑，请点击「更多信息」，再点击「仍要运行」。" } },
      { "foldDetails", new[] { "Details", "Detalles", "Détails", "详情" } },
      { "foldShow", new[] { "Show", "Mostrar", "Afficher", "显示" } },
      { "foldHide", new[] { "Hide", "Ocultar", "Masquer", "隐藏" } },
      { "connectShort", new[] { "Open OBS. Fadester Companion finds it and connects by itself.", "Abre OBS. Fadester Companion lo encuentra y se conecta por sí solo.", "Ouvrez OBS. Fadester Companion le trouve et s’y connecte tout seul.", "打开 OBS。Fadester Companion 会自动找到它并连接。" } },
      { "cueShort", new[] { "Turn Scroll one step on the TourBox, or press D-pad down on the game controller: Preview changes and Program stays.", "Gira Scroll un paso en el TourBox, o pulsa la cruceta hacia abajo en el mando: la vista previa cambia y el programa sigue igual.", "Tournez Scroll d’un cran sur le TourBox, ou appuyez sur le bas du pavé directionnel de la manette : l’aperçu change et le programme reste.", "将 TourBox 的 Scroll 转动一格，或按手柄方向键的下键：预览会切换，输出保持不变。" } },
      { "sumMixOnly", new[] { "On, Stream Deck only", "Activo, solo Stream Deck", "Activé, Stream Deck seul", "开启，仅 Stream Deck" } },
      { "sumVjster", new[] { "On, {0}, port {1}", "Activo, {0}, puerto {1}", "Activé, {0}, port {1}", "开启，{0}，端口 {1}" } },
      { "openAtSignIn", new[] { "Open when I sign in", "Abrir al iniciar sesión", "Ouvrir à l’ouverture de session", "登录时打开" } },
      { "signInSettings", new[] { "Windows has this turned off. Turn Fadester Companion on in Settings → Apps → Startup.", "Windows lo tiene desactivado. Activa Fadester Companion en Configuración → Aplicaciones → Inicio.", "Windows l’a désactivé. Activez Fadester Companion dans Paramètres → Applications → Démarrage.", "Windows 已将其关闭。请在「设置 → 应用 → 启动」中打开 Fadester Companion。" } },
      { "signInFailed", new[] { "This setting could not be changed: {0}", "No se pudo cambiar este ajuste: {0}", "Impossible de modifier ce réglage : {0}", "无法更改此设置：{0}" } },
      { "signInManaged", new[] { "Windows or your organisation controls this setting.", "Windows o tu organización controla este ajuste.", "Windows ou votre organisation contrôle ce réglage.", "此设置由 Windows 或你的组织管理。" } },
    };

    internal PanelText(string requestedLocale) {
      Locale = Normalize(requestedLocale);
      PanelExtraText.Messages.TryGetValue(Locale, out extra);
    }

    /**
     * A UI language to one of the 13 (the help folders too): the suite's one language rule (help everywhere, design v2,
     * A0; midi-fadester's src/core/help-url.c). Case is ignored and _ is -. Chinese: the script decides first (Hans
     * Simplified, Hant Traditional), else TW, HK or MO is Traditional and anything else Simplified; Windows' old
     * zh-CHS and zh-CHT names say the script too. Any Portuguese is Brazilian Portuguese. Else the primary subtag when
     * it is one of the 13, else English. tests/vectors/help-lang.tsv holds the rows every copy of the rule must give
     * (HelpLangVectors below, checked by the self-test; tests/companion-help-lang.test.ts keeps the two the same).
     */
    internal static string Normalize(string locale) {
      string[] tags = (locale ?? "").Trim().Replace('_', '-').ToLowerInvariant().Split('-');
      string primary = tags[0];
      if (primary == "zh") {
        if (tags.Contains("hans") || tags.Contains("chs")) return "zh-CN";
        if (tags.Contains("hant") || tags.Contains("cht") || tags.Contains("tw") || tags.Contains("hk") || tags.Contains("mo")) return "zh-TW";
        return "zh-CN";
      }
      // Portuguese is Brazilian Portuguese (pt-BR), for Portugal too: nearer than English.
      if (primary == "pt") return "pt-BR";
      return Locales.Contains(primary) || PanelExtraText.Messages.ContainsKey(primary) ? primary : "en";
    }

    /**
     * What --language may say: one of the 13 (or any language tag), or the code Fadester Suite Setup and the Companion's
     * own installer use for a language (Inno Setup's names: ptbr, zhcn, zhtw), which Normalize alone reads as English.
     */
    internal static string LanguageArgument(string code) {
      switch ((code ?? "").Trim().ToLowerInvariant()) {
        case "ptbr": return "pt-BR";
        case "zhcn": return "zh-CN";
        case "zhtw": return "zh-TW";
        default: return code;
      }
    }

    /** tests/vectors/help-lang.tsv, row by row: a UI language (null: none at all) and the help folder it gives. */
    internal static readonly string[][] HelpLangVectors = {
      new[] { "en", "en" }, new[] { "de", "de" }, new[] { "es", "es" }, new[] { "fr", "fr" }, new[] { "it", "it" },
      new[] { "ja", "ja" }, new[] { "ko", "ko" }, new[] { "nl", "nl" }, new[] { "pt-BR", "pt-BR" }, new[] { "ru", "ru" },
      new[] { "tr", "tr" }, new[] { "zh-CN", "zh-CN" }, new[] { "zh-TW", "zh-TW" }, new[] { "pt-PT", "pt-BR" },
      new[] { "pt_br", "pt-BR" }, new[] { "zh-HK", "zh-TW" }, new[] { "zh-Hant-TW", "zh-TW" }, new[] { "zh-Hans-TW", "zh-CN" },
      new[] { "zh-Hant-HK", "zh-TW" }, new[] { "ZH-tw", "zh-TW" }, new[] { "xx", "en" }, new[] { "", "en" }, new[] { null, "en" },
    };

    internal static PanelText FromArguments(string[] args, CultureInfo culture) {
      for (int i = 0; i < args.Length; i++) {
        if (args[i].Equals("--language", StringComparison.OrdinalIgnoreCase) && i + 1 < args.Length)
          return new PanelText(LanguageArgument(args[i + 1]));
        if (args[i].StartsWith("--language=", StringComparison.OrdinalIgnoreCase))
          return new PanelText(LanguageArgument(args[i].Substring("--language=".Length)));
      }
      return new PanelText(culture.Name);
    }

    internal string Locale { get; private set; }

    internal string Get(string key, params object[] values) {
      var translations = Messages[key];
      var builtIn = Array.IndexOf(Locales, Locale);
      string text;
      if (builtIn >= 0) text = translations[builtIn];
      else if (extra == null || !extra.TryGetValue(key, out text)) text = translations[0];
      return values.Length == 0 ? text : String.Format(CultureInfo.CurrentCulture, text, values);
    }

    // The bridge ends the message of each way OBS can refuse a connection with its code (ObsSetupException).
    static readonly Regex ObsProblem = new Regex(@"\((obs-no-answer|obs-no-password|obs-auth-off|obs-bad-password)\)");
    static readonly Dictionary<string,string> ObsProblemKeys = new Dictionary<string,string> {
      { "obs-no-answer", "obsNoAnswer" }, { "obs-no-password", "obsNoPassword" },
      { "obs-auth-off", "obsAuthOff" }, { "obs-bad-password", "obsBadPassword" } };

    /** A bridge line in this language when it is one of the OBS connection problems; otherwise the line itself. */
    internal string Explain(string line) {
      var match = ObsProblem.Match(line ?? "");
      return match.Success ? Get(ObsProblemKeys[match.Groups[1].Value]) : line;
    }

    // The bridge's T-bar lines (StudioFader, Program.cs), by their exact English words: the bridge speaks English, the panel
    // shows each known sentence, and the prefix the bridge puts before it, in its language; anything else in the line stays as
    // the bridge said it (Sonnet QA round 10). tests/companion-tbar-lines.test.ts holds each English text to the bridge's.
    static readonly Regex HostTag = new Regex(@"^(?:(?:RESULT|REFUSED) [A-Za-z0-9.]+|DROPPED): ");
    internal static readonly string[] TbarSentenceKeys = { "tbLeftPartWay", "tbSliderUnreachable", "tbCancelCutShort", "tbRailNotParked", "tbJournalUnwritable", "tbJournalLeft", "tbJournalOff", "tbJournalClosed", "tbFinishedReconnect", "tbBackReconnect", "tbCouldNotFinish", "tbCouldNotBack", "tbStuckCancel", "tbCheckCancel", "tbNoRelease", "tbInProgress", "tbLatched", "tbChanged", "tbStillPartWay", "tbSettling", "tbChangedPP", "tbNotConfirmedProgram", "tbWentBack", "tbDoublePress", "tbSamePreview", "tbStudioOff", "tbNoCursor", "tbOverride", "tbNoFade", "tbChangedBeforeMove", "tbTransitionChangedBeforeMove", "tbDifferentPreview", "tbNotStarted", "tbReleaseUnchecked", "tbCancelUnchecked", "tbLostFinished", "tbLostReturned", "tbChangedRecovery", "tbSceneChangedRelease", "tbReleaseExpected", "tbObsReported", "tbPreviewOnProgramBut", "tbProgramChangedAfter", "tbTransitionChangedTo", "tbTransitionNotConfirmed", "tbNoCut", "tbOverrideCut", "tbChangedBeforeTransition", "tbTransitionChangedBeforeCut", "tbCutSentBut", "tbNoCutSent", "tbStayedOn", "tbStillPartWayPutBack", "tbStillOn", "tbNotReturned", "tbElevated", "tbNotObs", "tbHelperMissing", "tbHelperNotOpened", "tbHelperLost", "tbHelperOdd", "tbNotParkedNative", "tbNotConfirmedSlider", "tbListenerUnknown", "tbListenerUnread", "tbListenerMatch", "tbFinishFirst", "tbStrayTick", "tbHostNotParked", "tbHostReadable", "tbHostLookAgain", "tbHostNoReset", "tbHostStray", "tbHostMixOnly", "tbHelperStartFailed", "tbMacAppMissing", "tbMacAppNotStarted", "tbMacLost", "tbMacReply", "tbMacExpired", "tbMacExpiredStart", "tbMacNotParked", "tbMacNotConfirmed", "tbMacListenerOwner", "tbMacListenerInspect", "tbMacListenerUnknown", "tbHostInactive", "tbHostNoReadback", "tbPadPushing", "tbPadEasy", "tbHostMixOnlyOn", "tbHostArmedReadyOn", "tbHostArmedReadyOff", "tbHostArmedWaitOn", "tbHostArmedWaitOff", "tbHostStdin", "tbHostShortcuts", "tbTcpTable", "tbLsofMeta", "tbLsofRecord", "tbLsofPid", "tbLsofFd", "tbLsofEndpoint", "tbNativeNoWindow", "tbNativeNoTbar", "tbMacAx", "tbObsExited", "tbObsExitedIdentity", "tbPadRemap", "tbPadLeftAt", "tbPadTriggerWaits", "tbPadHold", "tbNativeMoved", "tbMacMoved", "tbPadFiresOnRelease", "tbPadLetGoTooSoon", "tbPadTooBrief", "tbNoFocusChange", "tbObs33", "tbTbarOff", "tbTbarNoHelper", "tbViaMf", "tbViaHelper", "tbCheckObs", "tbProgramOwn", "tbCancelTooLate" };
    internal static readonly string[] TbarReadoutKeys = { "tbStatusThrow", "tbStatusOn", "tbStatusOff", "tbResult" };
    internal static readonly string[] TbarPrefixKeys = { "tbPadPrefix", "tbCancelFailPrefix", "tbAfterReconnectPrefix", "tbPrefix", "tbHostPrefix", "tbSliderPrefix" };
    /** Prefixes the bridge and host put before many lines (a refused configuration): said in this language only when the
     *  line after them has a known T-bar sentence, else the whole line stays as it was (agy QA round 14). */
    internal static readonly string[] TbarOuterKeys = { "tbErrorPrefix", "tbNotReloadedPrefix" };
    internal static readonly string[] TbarWholeKeys = { "tbPadSecondPull", "tbPadTook", "tbPadBack" };

    /** A bridge line with its known T-bar sentences and prefix in this language; English, or a line with none, as it is.
     *  A sentence with values ({0}: a scene, a transition, an action) is matched around them, and they stay as they are. */
    internal string Tbar(string line) {
      if (String.IsNullOrEmpty(line) || Array.IndexOf(Locales, Locale) == 0) return line;
      foreach (var key in TbarOuterKeys) {
        string en = Messages[key][0];
        if (!line.StartsWith(en + " ", StringComparison.Ordinal)) continue;
        string inner = line.Substring(en.Length + 1), said = Tbar(inner);
        return said == inner ? line : Get(key) + " " + said;
      }
      string head = "", rest = line;
      // The Mac host's own tags ("REFUSED fader.cancel: ", "RESULT take: ", "DROPPED: ") are kept as they are, before the rest.
      var tag = HostTag.Match(rest);
      if (tag.Success) { head = tag.Value; rest = rest.Substring(tag.Length); }
      // Prefixes may nest ("After reconnecting: T-bar: ..."): each is taken off and said in this language, outermost first.
      for (bool found = true; found; ) {
        found = false;
        foreach (var key in TbarPrefixKeys.OrderByDescending(k => Messages[k][0].Length)) {
          string en = Messages[key][0];
          if (rest.StartsWith(en + " ", StringComparison.Ordinal)) { head += Get(key) + " "; rest = rest.Substring(en.Length + 1); found = true; break; }
        }
      }
      foreach (var key in TbarWholeKeys) if (rest == Messages[key][0]) return head + Get(key);
      // The readouts are whole lines, tried in this order (the fader.status ones before the generic result readout, whatever
      // their lengths; Sonnet QA round 13).
      foreach (var key in TbarReadoutKeys) {
        var m = new Regex("^" + TbarPattern(Messages[key][0]) + "$").Match(rest);
        if (m.Success) return head + Get(key, TbarValues(m));
      }
      foreach (var key in TbarSentenceKeys.OrderByDescending(k => Messages[k][0].Length)) {
        string en = Messages[key][0];
        if (en.IndexOf('{') < 0) { if (rest.IndexOf(en, StringComparison.Ordinal) >= 0) rest = rest.Replace(en, Get(key)); continue; }
        rest = TbarReplace(rest, key, en);
      }
      return head + rest;
    }

    /** Each value of a match, by its number ({0}, {1}…), however often and in whatever order the sentence names them. */
    static object[] TbarValues(Match m) {
      var values = new List<object>();
      for (int i = 0; m.Groups["p" + i].Success; i++) values.Add(m.Groups["p" + i].Value);
      return values.ToArray();
    }

    /**
     * Every match of a sentence with values in the line, in this language. A sentence that ends with a value and its full stop
     * ("…changed to {0}.") takes the value to the first ". " (or the end) after which the line goes on with a known sentence or
     * ends, so a name with a full stop in it ("Mr. Cam") is kept whole and the next sentence is never taken in (Sonnet QA
     * round 13).
     */
    string TbarReplace(string rest, string key, string en) {
      int last = en.LastIndexOf('{');
      string tail = en.Substring(en.IndexOf('}', last) + 1);
      bool endsWithValue = tail == ".";
      var pattern = new Regex(endsWithValue ? TbarPattern(en.Substring(0, last)) : TbarPattern(en));
      int from = 0;
      while (from <= rest.Length) {
        var m = pattern.Match(rest, from);
        if (!m.Success) break;
        int end = m.Index + m.Length;
        var values = TbarValues(m).ToList();
        if (endsWithValue) {
          int stop = TbarSentenceEnd(rest, end);
          if (stop < 0) { from = m.Index + 1; continue; }
          values.Add(rest.Substring(end, stop - end));
          end = stop + 1;
        }
        string said = Get(key, values.ToArray());
        rest = rest.Substring(0, m.Index) + said + rest.Substring(end);
        from = m.Index + said.Length;
      }
      return rest;
    }

    /** The full stop that ends a value's sentence: the first ". " (or the final ".") after which the line ends or goes on with a
     *  known sentence or prefix, in English or in this language; else the first. -1 when there is none. */
    int TbarSentenceEnd(string rest, int from) {
      var stops = new List<int>();
      for (int i = from; i < rest.Length; i++)
        if (rest[i] == '.' && i > from && (i + 1 == rest.Length || Char.IsWhiteSpace(rest[i + 1]))) stops.Add(i);
      if (stops.Count == 0) return -1;
      for (int s = 0; s < stops.Count; s++) {
        string next = rest.Substring(stops[s] + 1).TrimStart();
        if (next.Length == 0 || TbarKnownStart(next)) return stops[s];
      }
      return stops[0];
    }

    bool TbarKnownStart(string text) {
      foreach (var key in TbarSentenceKeys.Concat(TbarPrefixKeys).Concat(TbarWholeKeys)) {
        foreach (var words in new[] { Messages[key][0], Get(key) }) {
          int brace = words.IndexOf('{');
          string start = brace < 0 ? words : words.Substring(0, brace);
          if (start.Trim().Length >= 4 && text.StartsWith(start.TrimEnd(), StringComparison.Ordinal)) return true;
        }
      }
      return false;
    }

    /**
     * A sentence with values ({0}, {1}…) as a pattern: the words as they are, each value between them, captured by its number
     * (a value named twice must be the same both times). A value before a full stop runs to the stop that ends the sentence
     * (". " or the end), so "cursor 0.4." keeps 0.4; a value at the end runs to the end of the line, so a name with spaces is
     * kept whole; a value the sentence starts with must start the line (after the prefixes) and hold no colon, so it never takes
     * in words before it.
     */
    internal static string TbarPattern(string en) {
      var marks = Regex.Matches(en, @"\{(\d)\}").Cast<Match>().ToList();
      var parts = Regex.Split(en, @"\{\d\}");
      // A sentence that starts with a value, or with a mark before it ("`{0}`"), starts the line (agy QA round 14).
      bool lead = marks.Count > 0 && !parts[0].Any(Char.IsLetterOrDigit);
      var sb = new System.Text.StringBuilder(lead ? "^" : "");
      var seen = new HashSet<string>();
      for (int i = 0; i < parts.Length; i++) {
        sb.Append(Regex.Escape(parts[i]));
        if (i == parts.Length - 1) break;
        string n = marks[i].Groups[1].Value, next = parts[i + 1];
        if (!seen.Add(n)) { sb.Append(@"\k<p" + n + ">"); continue; }
        string body = i == 0 && lead ? "[^:]+?" : next.Length == 0 ? ".+" : "(?:.+?)";
        string after = next.Length == 0 ? "$" : next[0] == '.' ? @"(?=\.(?:\s|$))" : "";
        sb.Append("(?<p" + n + ">" + body + ")" + after);
      }
      return sb.ToString();
    }

    /** The OBS connection problem a bridge line names (obs-no-answer and so on), or null. */
    internal static string ProblemCode(string line) {
      var match = ObsProblem.Match(line ?? "");
      return match.Success ? match.Groups[1].Value : null;
    }

    internal string Control(string control) {
      if (control == "Tour menu") return Get("menu");
      return String.Join(" + ", control.Split('+').Select(part => {
        if (part == "press" || part == "up" || part == "right" || part == "down" || part == "left") return Get(part);
        if (part.Length == 0) return part;
        if (part == "c1" || part == "c2") return part.ToUpperInvariant();
        return Char.ToUpperInvariant(part[0]) + part.Substring(1);
      }));
    }

    internal string Gesture(string gesture) {
      switch (gesture) {
        case "press": case "select": case "cw": case "ccw": return Get(gesture);
        default: return gesture;
      }
    }

    internal string PresetFolder(string folder) {
      var root = Path.Combine(folder, "presets");
      var localized = Path.Combine(root, Locale);
      return Locale != "en" && File.Exists(Path.Combine(localized, PresetName)) ? localized : root;
    }

    internal string PresetPath(string folder) { return Path.Combine(PresetFolder(folder), PresetName); }

    internal string MapPath(string folder) {
      var localized = Path.Combine(PresetFolder(folder), "map.json");
      return File.Exists(localized) ? localized : Path.Combine(folder, "presets", "map.json");
    }

    /** The help home on the web (GitHub Pages, built from docs/help-src): what Help opens when the offline copy is missing. */
    internal const string HelpSite = "https://jbrick2070.github.io/streamdeck-fadester/help/";

    /** The help pages Help may open (HelpPage): the help home's start page, the game controller's and the TourBox's. */
    internal static readonly string[] HelpPages = { "index", "xbox", "tourbox" };

    /**
     * What Help opens (the header's Help button, the tray menu's Help and F1): the one place that names it. The help page
     * `page` (HelpPage) from the offline copy beside the app (help/<language>/<page>.html, written by
     * scripts/help/build-help.ts) in this language, else the same page on the web in this language. Every build checks
     * that the offline copy has all 13 languages, so there is no English step in between (design v2, A3).
     */
    internal string HelpTarget(string folder, string page) {
      var localized = Path.Combine(folder, "help", Locale, page + ".html");
      return File.Exists(localized) ? localized : HelpSite + Locale + "/" + page + ".html";
    }

    /**
     * The help page for what is in use (design v2, A3), checked in this order: the Game controller tab selected (xbox),
     * the Control map tab selected (tourbox), only the game controller ticked or connected (xbox), only TourBox used
     * (tourbox); otherwise, with neither, both, mix-only (Stream Deck only) or VJster only, the help home (index).
     */
    internal static string HelpPage(bool padTab, bool mapTab, bool padUsed, bool tourBoxUsed, bool mixOnly) {
      if (padTab) return "xbox";
      if (mapTab) return "tourbox";
      if (mixOnly) return "index";
      if (padUsed && !tourBoxUsed) return "xbox";
      if (tourBoxUsed && !padUsed) return "tourbox";
      return "index";
    }

    internal static void Test() {
      var english = FromArguments(new string[0], CultureInfo.GetCultureInfo("sv-SE"));
      // The suite's 13 languages: en, de, es, fr, it, ja, ko, nl, pt-BR, ru, tr, zh-CN, zh-TW.
      if (AllLocales.Count() != 13 || new PanelText("nl-NL").Locale != "nl" || new PanelText("pt-PT").Locale != "pt-BR" || new PanelText("pt_BR").Locale != "pt-BR" ||
          new PanelText("tr-TR").Locale != "tr" || new PanelText("nl").Get("saveStart") != "Starten" || new PanelText("tr").Get("stop") != "Durdur" ||
          new PanelText("pt-BR").Get("setup") != "Configuração")
        throw new InvalidOperationException("Panel languages: Dutch, Brazilian Portuguese or Turkish is missing.");
      var chinese = FromArguments(new[] { "--language", "zh-Hans" }, CultureInfo.GetCultureInfo("fr-CA"));
      if (english.Locale != "en" || chinese.Locale != "zh-CN" || chinese.Get("setup") != "设置" ||
          FromArguments(new string[0], CultureInfo.GetCultureInfo("fr-CA")).Locale != "fr" ||
          FromArguments(new[] { "--language=es-MX" }, CultureInfo.InvariantCulture).Locale != "es" ||
          new PanelText("de-DE").Locale != "de" || new PanelText("zh-Hant-HK").Locale != "zh-TW" ||
          !chinese.Get("obsConnected", 14).Contains("14"))
        throw new InvalidOperationException("Panel language selection failed.");
      if (chinese.Explain("ERROR: OBS did not accept the password. (obs-bad-password)") != chinese.Get("obsBadPassword") ||
          english.Explain("Offline: OBS is not answering on port 4455. (obs-no-answer)") != english.Get("obsNoAnswer") ||
          english.Explain("Offline: OBS disconnected.") != "Offline: OBS disconnected.")
        throw new InvalidOperationException("Panel OBS problem texts failed.");
      var folder = Path.Combine(Path.GetTempPath(), "fadester-panel-test-" + Guid.NewGuid().ToString("N"));
      if (chinese.PresetFolder(folder) != Path.Combine(folder, "presets") ||
          chinese.HelpTarget(folder, "index") != HelpSite + "zh-CN/index.html" ||
          chinese.MapPath(folder) != Path.Combine(folder, "presets", "map.json"))
        throw new InvalidOperationException("Panel asset fallback failed.");
      // The one language rule: every row of tests/vectors/help-lang.tsv.
      foreach (var row in HelpLangVectors)
        if (Normalize(row[0]) != row[1]) throw new InvalidOperationException("Help language: " + (row[0] ?? "<null>") + " gives " + Normalize(row[0]) + ", not " + row[1]);
      // --language: the 13 as they are, and Inno Setup's codes for the three with a region (Fadester Suite Setup's --language).
      foreach (var code in AllLocales) {
        if (FromArguments(new[] { "--language", code }, CultureInfo.InvariantCulture).Locale != code ||
            FromArguments(new[] { "--language=" + code }, CultureInfo.InvariantCulture).Locale != code)
          throw new InvalidOperationException("--language " + code);
      }
      foreach (var pair in new[] { new[] { "ptbr", "pt-BR" }, new[] { "zhcn", "zh-CN" }, new[] { "zhtw", "zh-TW" }, new[] { "PTBR", "pt-BR" } }) {
        if (FromArguments(new[] { "--language", pair[0], "--after-setup" }, CultureInfo.InvariantCulture).Locale != pair[1] ||
            FromArguments(new[] { "--language=" + pair[0] }, CultureInfo.InvariantCulture).Locale != pair[1])
          throw new InvalidOperationException("--language " + pair[0]);
      }
      if (Normalize("ptbr") != "en" || LanguageArgument("de") != "de" || LanguageArgument(null) != null)
        throw new InvalidOperationException("--language: Inno Setup's codes are read only by --language");
      // Help's page for what is in use (design v2, A3): padTab, mapTab, padUsed, tourBoxUsed, mixOnly.
      var pages = new[] {
        new object[] { true, true, false, true, true, "xbox" },       // the Game controller tab first, whatever else
        new object[] { false, true, true, false, true, "tourbox" },   // then the Control map tab
        new object[] { false, false, true, false, false, "xbox" },    // only the game controller
        new object[] { false, false, false, true, false, "tourbox" }, // only TourBox
        new object[] { false, false, false, false, false, "index" },  // neither (VJster only, or nothing yet)
        new object[] { false, false, true, true, false, "index" },    // both
        new object[] { false, false, true, false, true, "index" },    // mix-only
        new object[] { false, false, false, true, true, "index" },    // mix-only with TourBox
      };
      foreach (var row in pages) {
        string got = HelpPage((bool)row[0], (bool)row[1], (bool)row[2], (bool)row[3], (bool)row[4]);
        if (got != (string)row[5] || Array.IndexOf(HelpPages, got) < 0) throw new InvalidOperationException("Help page: " + String.Join(",", row) + " gives " + got);
      }
      // Two steps: the offline page in this language, else the web page in this language (never another language's file).
      try {
        foreach (var lang in new[] { "de", "en" }) {
          Directory.CreateDirectory(Path.Combine(folder, "help", lang));
          foreach (var page in HelpPages) File.WriteAllText(Path.Combine(folder, "help", lang, page + ".html"), "x");
        }
        foreach (var page in HelpPages) {
          if (new PanelText("de").HelpTarget(folder, page) != Path.Combine(folder, "help", "de", page + ".html") ||
              new PanelText("fr").HelpTarget(folder, page) != HelpSite + "fr/" + page + ".html" ||
              new PanelText("zh-TW").HelpTarget(Path.Combine(folder, "none"), page) != HelpSite + "zh-TW/" + page + ".html")
            throw new InvalidOperationException("Help target: " + page);
        }
      } finally { try { Directory.Delete(folder, true); } catch (IOException) { } catch (UnauthorizedAccessException) { } }
      // The balloon beside the clock after Fadester Suite Setup (--after-setup), in all 13 languages, each its own.
      var balloons = new HashSet<string>(AllLocales.Select(code => new PanelText(code).Get("afterSetupTray")));
      if (balloons.Count != 13 || balloons.Any(said => !said.Contains("Fadester Companion")))
        throw new InvalidOperationException("afterSetupTray is not said in each of the 13 languages");
      foreach (var row in Messages) {
        if (row.Value.Length != Locales.Length) throw new InvalidOperationException("Incomplete panel message: " + row.Key);
        foreach (var value in row.Value) CheckTranslation(row.Key, row.Value[0], value);
      }
      foreach (var locale in new[] { "de", "it", "ja", "ko", "ru", "zh-TW", "nl", "pt-BR", "tr" }) {
        var translation = PanelExtraText.Messages[locale];
        if (translation.Count != Messages.Count) throw new InvalidOperationException("Incomplete panel language: " + locale);
        foreach (var row in Messages) CheckTranslation(locale + ":" + row.Key, row.Value[0], translation[row.Key]);
      }
    }

    static void CheckTranslation(string key, string english, string text) {
      if (String.IsNullOrWhiteSpace(text) || !Placeholders(english).SequenceEqual(Placeholders(text)))
        throw new InvalidOperationException("Invalid panel translation: " + key);
      // Reject unmatched format braces while permitting translators to reorder placeholders.
      if (Placeholder.IsMatch(english)) String.Format(CultureInfo.InvariantCulture, text, "1", "2", "3");
    }

    static IEnumerable<string> Placeholders(string text) {
      return Placeholder.Matches(text).Cast<Match>().Select(match => match.Value).OrderBy(value => value);
    }
  }
}
