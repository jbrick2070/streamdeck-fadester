# Inicio rápido: Fadester Companion y VJster

[Fadester Companion](#companion) · [Mando de juego](#gamepad) · [VJster](#vjster) · [VJster: instalación](#vjster-install) · [VJster con TourBox](#vjster-tourbox)

<a id="companion"></a>

## Fadester Companion: un mando de juego o un TourBox para OBS Studio

Fadester Companion te permite mezclar escenas de OBS Studio en Windows con un mando de Xbox u otro mando XInput, un TourBox de tamaño completo, o ambos. El gatillo derecho del mando, o el Dial plano del TourBox, mueve el T-bar del Modo Estudio de OBS.

<img src="../../../tourbox/companion-steps.svg" alt="Fadester Companion en tres pasos: 1, instálalo y ábrelo; 2, en OBS activa el servidor WebSocket y la luz OBS de Fadester Companion se pone verde; 3, prepara la siguiente escena en vista previa y aprieta el gatillo derecho o gira el Dial del TourBox: el T-bar de OBS lo sigue." width="900">

1. **Instala y abre.** Descarga **Fadester Companion** de [Microsoft Store](https://apps.microsoft.com/detail/9PN7D3P2X7F4) y ábrelo desde el menú Inicio. (O ejecuta **Fadester Suite Setup** desde la [página de versiones](https://github.com/jbrick2070/streamdeck-fadester/releases/latest): instala Fadester Companion junto con los plugins de OBS y el plugin de Stream Deck.)
2. **Conéctalo con OBS.** En OBS, abre **Herramientas → Ajustes del servidor WebSocket**, marca **Habilitar servidor WebSocket**, deja activado **Habilitar autenticación** y haz clic en **Aceptar**. La luz **OBS** de la parte superior de Fadester Companion se pone verde. ¿Ámbar? Haz clic en el botón de al lado: **Activar** activa el Modo Estudio y **Muéstramelo** reproduce los clics en OBS.
3. **Elige tu mando y haz la transición.** En la pestaña **Configuración**, bajo **2 Elige tu controlador**, marca **Usar un mando de Xbox o XInput** (deja el **Modo fácil**) y haz clic en **Detener** y luego en **Iniciar**, abajo a la izquierda. Con un TourBox, sigue en su lugar [Conectar un TourBox](../../../tourbox/README.md#connect-a-tourbox) (en inglés). Pulsa abajo en la cruceta (TourBox: gira **Scroll**) para preparar la siguiente escena en vista previa y aprieta el gatillo derecho (TourBox: gira el **Dial** plano): el T-bar de OBS lo sigue y, a fondo, la vista previa pasa a programa.

Eso es todo.

[Guía completa (en inglés)](../../../tourbox/README.md)

<a id="gamepad"></a>

## Mando de juego

Controla OBS con un mando de Xbox (o cualquier mando compatible con XInput): el gatillo derecho es un T-bar de verdad y los botones preparan una escena en vista previa y pasan la vista previa a programa. Funciona dentro de Fadester Companion en Windows.

<img src="../../gamepad/controller-map.svg" alt="Los controles por defecto de un mando XInput: el gatillo derecho es el T-bar, A pasa la vista previa a programa, B corta, arriba y abajo en la cruceta preparan la escena anterior o siguiente en vista previa, izquierda y derecha ajustan la música, el gatillo izquierdo baja la música, View cancela una transición manual y Menu activa o desactiva el bucle de vídeo de VJster." width="900">

1. **Conecta el mando y permite la conexión de OBS.** Conecta el mando (USB o Xbox Wireless; Windows no necesita otro controlador). En OBS, abre **Herramientas → Ajustes del servidor WebSocket**, marca **Habilitar servidor WebSocket**, deja marcado **Habilitar autenticación** y haz clic en **Aceptar**.
2. **Abre Fadester Companion** ([Microsoft Store](https://apps.microsoft.com/detail/9PN7D3P2X7F4) y luego el menú Inicio; [guía de configuración (en inglés)](../../../tourbox/README.md)). La luz **OBS** de arriba se pone verde (ámbar: haz clic en **Muéstramelo** a su lado). Si la luz **Mando** dice que está conectado pero sin usar, haz clic en **Usarlo**. Si no, en la pestaña **Configuración**, bajo **2 Elige tu controlador**, marca **Usar un mando de Xbox o XInput**, deja marcado el **Modo fácil** y haz clic en **Iniciar** si la luz **Controles** no está en verde.
3. **Haz la transición.** En OBS 33 activa el **Modo Estudio**, elige la transición **Desvanecimiento** y pulsa abajo en la cruceta para preparar la siguiente escena en vista previa. Aprieta el gatillo derecho hasta la mitad: el T-bar de OBS lo sigue. Suéltalo: vuelve atrás. Apriétalo a fondo: la vista previa pasa a programa.

Eso es todo. Las luces de arriba muestran *Mando: conectado* y *Controles: activos*.

[Guía completa (en inglés)](../../gamepad/README.md)

<a id="vjster"></a>

## VJster

**VJster 1.8.0** controla la velocidad y el bucle de un vídeo de YouTube directamente desde el panel lateral de Chrome, o desde tu Stream Deck, OpenDeck, TourBox, mando de Xbox o Fadester Desk. Funciona en una pestaña de Chrome, en una fuente de navegador de OBS o en ambas; nada sale de este equipo.

<img src="../../vjster/install-steps.svg" alt="VJster en tres pasos: 1, añadir la extensión VJster desde Chrome Web Store; 2, hacer clic en el icono de VJster para abrir el panel lateral; 3, reproducir un vídeo de YouTube y controlar velocidad o bucle en el panel lateral (o emparejar un mando)." width="900">

1. **Añade la extensión de Chrome.** Añade [VJster desde Chrome Web Store](https://chromewebstore.google.com/detail/daohboebokfmamkblejcpbblfnaijgnb) (Chrome 116 o posterior).
2. **Abre el panel lateral.** Haz clic en el icono de VJster en la barra de herramientas de Chrome. Funciona por sí solo, sin aplicación de mando ni OBS.
3. **Reproduce y pruébalo.** Reproduce un vídeo de YouTube en Chrome (recarga una vez cualquier pestaña ya abierta) y haz clic en una velocidad o en **Repetir vídeo** en el panel lateral.

**Opcional: conecta un mando.** Para Stream Deck u OpenDeck, instala **Fadester for OBS** desde la [página de versiones](https://github.com/jbrick2070/streamdeck-fadester/releases/latest) (ya incluye las acciones de VJster). Para TourBox o mando de Xbox, instala **Fadester Companion**: en Windows desde [Microsoft Store](https://apps.microsoft.com/detail/9PN7D3P2X7F4), y en macOS (TourBox) desde la [página de versiones](https://github.com/jbrick2070/streamdeck-fadester/releases/latest) (`arm64` para Apple Silicon, `x64` para Intel).

Eso es todo. Si una tecla muestra **EXTENSIÓN DESACT.**, consulta *When something is off* en [INSTALL.md](../../vjster/INSTALL.md#when-something-is-off) (en inglés).

[Guía completa (en inglés)](../../vjster/README.md)

<a id="vjster-install"></a>

## VJster: instalación

Con VJster puedes cambiar la velocidad, el bucle y la calidad de un vídeo de YouTube desde el panel lateral de Chrome, o con tu Stream Deck, OpenDeck, TourBox o mando de juego.

<img src="../../vjster/install-steps.svg" alt="VJster en tres pasos: 1, añadir la extensión VJster desde Chrome Web Store; 2, hacer clic en el icono de VJster para abrir el panel lateral; 3, reproducir un vídeo de YouTube y controlar velocidad o bucle en el panel lateral (o emparejar un mando)." width="900">

1. **Añade la extensión de Chrome.** Añade [VJster desde Chrome Web Store](https://chromewebstore.google.com/detail/daohboebokfmamkblejcpbblfnaijgnb) (Chrome 116 o posterior).
2. **Abre el panel lateral.** Haz clic en el icono de VJster en la barra de herramientas de Chrome.
3. **Reproduce y pruébalo.** Reproduce un vídeo de YouTube en Chrome (recarga una vez cualquier pestaña ya abierta) y pulsa una velocidad o **Repetir vídeo** en el panel lateral. Opcional: [Fadester for OBS](https://github.com/jbrick2070/streamdeck-fadester/releases/latest) para Stream Deck/OpenDeck, o Fadester Companion para TourBox/mando (Windows: [Microsoft Store](https://apps.microsoft.com/detail/9PN7D3P2X7F4); Mac TourBox: [página de versiones](https://github.com/jbrick2070/streamdeck-fadester/releases/latest), `arm64` para Apple Silicon, `x64` para Intel).

Eso es todo. OBS no tiene que estar abierto.

[Guía completa (en inglés)](../../vjster/INSTALL.md)

<a id="vjster-tourbox"></a>

## VJster con TourBox

La única extensión de Chrome de VJster funciona desde Stream Deck, OpenDeck y TourBox. Con un TourBox, Fadester Companion aloja él mismo la conexión de la extensión.

1. **Prepara el TourBox.** Instala Fadester Companion e importa su preset: [Conectar un TourBox](../../../tourbox/README.md#connect-a-tourbox) (en inglés).
2. **Añade la extensión de Chrome.** Añade [VJster desde Chrome Web Store](https://chromewebstore.google.com/detail/daohboebokfmamkblejcpbblfnaijgnb) y reproduce un vídeo de YouTube en Chrome.
3. **Gira el Knob elevado.** La velocidad del vídeo lo sigue. Toca **Side** para volver a 1x.

Eso es todo. OBS puede estar cerrado.

[Guía completa (en inglés)](../../vjster/TOURBOX.md)
