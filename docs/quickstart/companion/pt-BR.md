# Início rápido: Fadester Companion e VJster

[Fadester Companion](#companion) · [Controle de jogo](#gamepad) · [VJster](#vjster) · [VJster: instalação](#vjster-install) · [VJster com o TourBox](#vjster-tourbox)

<a id="companion"></a>

## Fadester Companion: um controle de jogo ou um TourBox para o OBS Studio

O Fadester Companion permite mixar cenas do OBS Studio no Windows com um controle Xbox ou outro controle XInput, um TourBox de tamanho normal, ou os dois. O gatilho direito do controle, ou o Dial plano do TourBox, move o T-bar do Modo estúdio do OBS.

<img src="../../../tourbox/companion-steps.svg" alt="Fadester Companion em três passos: 1, instale e abra; 2, no OBS ative o servidor WebSocket, e a luz OBS do Fadester Companion fica verde; 3, coloque a próxima cena na pré-visualização e puxe o gatilho direito ou gire o Dial do TourBox: o T-bar do OBS acompanha." width="900">

1. **Instale e abra.** Baixe o **Fadester Companion** na [Microsoft Store](https://apps.microsoft.com/detail/9PN7D3P2X7F4) e abra-o pelo menu Iniciar. (Ou execute o **Fadester Suite Setup** da [página de versões](https://github.com/jbrick2070/streamdeck-fadester/releases/latest): ele instala o Fadester Companion junto com os plugins do OBS e o plugin do Stream Deck.)
2. **Conecte ao OBS.** No OBS, abra **Ferramentas → Configurações do servidor WebSocket**, marque **Ativar servidor WebSocket**, mantenha **Habilitar autenticação** ligado e clique em **OK**. A luz **OBS** no alto do Fadester Companion fica verde. Âmbar? Clique no botão ao lado: **Ativar** liga o Modo estúdio, **Mostre-me** mostra os cliques no OBS.
3. **Escolha seu controle e faça a transição.** Na aba **Configuração**, em **2 Escolha seu controle**, marque **Usar um controle de jogo Xbox ou XInput** (mantenha o **Modo fácil**) e clique em **Parar** e depois em **Iniciar**, no canto inferior esquerdo. Com um TourBox, siga em vez disso [Conectar um TourBox](../../../tourbox/README.md#connect-a-tourbox) (em inglês). Pressione o direcional para baixo (TourBox: gire o **Scroll**) para colocar a próxima cena na Pré-visualização e puxe o gatilho direito (TourBox: gire o **Dial** plano): o T-bar do OBS acompanha e, ao chegar ao fim, a Pré-visualização vai para o Programa.

Pronto.

[Guia completo (em inglês)](../../../tourbox/README.md)

<a id="gamepad"></a>

## Controle de jogo

Controle o OBS com um controle Xbox (ou qualquer controle compatível com XInput): o gatilho direito é um T-bar de verdade, e os botões colocam uma cena na Pré-visualização e mandam a Pré-visualização para o Programa. Funciona dentro do Fadester Companion no Windows.

<img src="../../gamepad/controller-map.svg" alt="Os comandos padrão de um controle XInput: o gatilho direito é o T-bar, A manda a Pré-visualização para o Programa, B corta, o direcional para cima e para baixo coloca a cena acima ou abaixo na Pré-visualização, esquerda e direita ajustam a música, o gatilho esquerdo abaixa a música, View cancela um fade manual e Menu liga ou desliga o loop de vídeo do VJster." width="900">

1. **Conecte o controle e ative a conexão do OBS.** Conecte o controle (USB ou Xbox Wireless; o Windows não precisa de outro driver). No OBS, abra **Ferramentas → Configurações do servidor WebSocket**, marque **Ativar servidor WebSocket**, deixe **Habilitar autenticação** marcado e clique em **OK**.
2. **Abra o Fadester Companion** ([Microsoft Store](https://apps.microsoft.com/detail/9PN7D3P2X7F4), depois o menu Iniciar; [guia de configuração (em inglês)](../../../tourbox/README.md)). A luz **OBS** no alto fica verde (âmbar: clique em **Mostre-me** ao lado). Se a luz **Controle** disser que ele está conectado, sem uso, clique em **Usar**. Senão, na aba **Configuração**, em **2 Escolha seu controle**, marque **Usar um controle de jogo Xbox ou XInput**, deixe o **Modo fácil** marcado e clique em **Iniciar** se a luz **Controles** não estiver verde.
3. **Faça a transição.** No OBS 33, ative o **Modo estúdio**, escolha a transição **Esmaecer** e pressione o direcional para baixo para colocar a próxima cena na Pré-visualização. Puxe o gatilho direito até a metade: o T-bar do OBS acompanha. Solte: ele volta. Puxe até o fim: a Pré-visualização vai para o Programa.

Pronto. As luzes no alto mostram *Controle: conectado* e *Controles: ligados*.

[Guia completo (em inglês)](../../gamepad/README.md)

<a id="vjster"></a>

## VJster

O **VJster 1.8.0** controla a velocidade e o loop de um vídeo do YouTube direto do painel lateral do Chrome — ou do seu Stream Deck, OpenDeck, TourBox, controle Xbox ou Fadester Desk. Funciona em uma aba do Chrome, em uma Fonte de navegador do OBS ou nos dois; nada sai deste computador.

<img src="../../vjster/install-steps.svg" alt="VJster em três passos: 1, adicione a extensão VJster na Chrome Web Store; 2, clique no ícone do VJster para abrir o painel lateral; 3, reproduza um vídeo do YouTube e controle velocidade ou loop no painel lateral (ou pareie um controle)." width="900">

1. **Adicione a extensão do Chrome.** Adicione o [VJster na Chrome Web Store](https://chromewebstore.google.com/detail/daohboebokfmamkblejcpbblfnaijgnb) (Chrome 116 ou posterior).
2. **Abra o painel lateral.** Clique no ícone do VJster na barra de ferramentas do Chrome. Ele funciona sozinho, sem aplicativo de controle nem OBS.
3. **Reproduza e teste.** Reproduza um vídeo do YouTube no Chrome (recarregue uma vez qualquer aba já aberta) e clique em uma velocidade ou em **Repetir vídeo** no painel lateral.

**Opcional: conecte um controle.** Para Stream Deck ou OpenDeck, instale o **Fadester for OBS** na [página de lançamentos](https://github.com/jbrick2070/streamdeck-fadester/releases/latest) (já inclui as ações do VJster). Para TourBox ou controle Xbox, instale o **Fadester Companion**: no Windows pela [Microsoft Store](https://apps.microsoft.com/detail/9PN7D3P2X7F4), no macOS (TourBox) pela [página de lançamentos](https://github.com/jbrick2070/streamdeck-fadester/releases/latest) (`arm64` para Apple Silicon, `x64` para Intel).

É só isso. Se uma tecla mostrar **EXTENSÃO OFF**, veja *When something is off* em [INSTALL.md](../../vjster/INSTALL.md#when-something-is-off) (em inglês).

[Guia completo (em inglês)](../../vjster/README.md)

<a id="vjster-install"></a>

## VJster: instalação

Com o VJster você altera a velocidade, o loop e a qualidade de um vídeo do YouTube pelo painel lateral do Chrome, ou com Stream Deck, OpenDeck, TourBox ou controle de jogo.

<img src="../../vjster/install-steps.svg" alt="VJster em três passos: 1, adicione a extensão VJster na Chrome Web Store; 2, clique no ícone do VJster para abrir o painel lateral; 3, reproduza um vídeo do YouTube e controle velocidade ou loop no painel lateral (ou pareie um controle)." width="900">

1. **Adicione a extensão do Chrome.** Adicione o [VJster na Chrome Web Store](https://chromewebstore.google.com/detail/daohboebokfmamkblejcpbblfnaijgnb) (Chrome 116 ou posterior).
2. **Abra o painel lateral.** Clique no ícone do VJster na barra de ferramentas do Chrome.
3. **Reproduza e teste.** Reproduza um vídeo do YouTube no Chrome (recarregue uma vez qualquer aba já aberta) e clique em uma velocidade ou **Repetir vídeo** no painel lateral. Opcional: [Fadester for OBS](https://github.com/jbrick2070/streamdeck-fadester/releases/latest) para Stream Deck/OpenDeck, ou Fadester Companion para TourBox/controle (Windows: [Microsoft Store](https://apps.microsoft.com/detail/9PN7D3P2X7F4); Mac TourBox: [página de lançamentos](https://github.com/jbrick2070/streamdeck-fadester/releases/latest), `arm64` para Apple Silicon, `x64` para Intel).

É só isso. O OBS não precisa estar aberto.

[Guia completo (em inglês)](../../vjster/INSTALL.md)

<a id="vjster-tourbox"></a>

## VJster com o TourBox

A única extensão do Chrome do VJster funciona pelo Stream Deck, pelo OpenDeck e pelo TourBox. Com um TourBox, o próprio Fadester Companion cuida da conexão com a extensão.

1. **Prepare o TourBox.** Instale o Fadester Companion e importe o preset dele: [Conectar um TourBox](../../../tourbox/README.md#connect-a-tourbox) (em inglês).
2. **Adicione a extensão do Chrome.** Adicione o [VJster pela Chrome Web Store](https://chromewebstore.google.com/detail/daohboebokfmamkblejcpbblfnaijgnb) e reproduza um vídeo do YouTube no Chrome.
3. **Gire o Knob elevado.** A velocidade do vídeo acompanha. Toque em **Side** para voltar a 1x.

Pronto. O OBS pode estar fechado.

[Guia completo (em inglês)](../../vjster/TOURBOX.md)
