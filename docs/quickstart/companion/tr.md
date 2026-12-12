# Hızlı başlangıç: Fadester Companion ve VJster

[Fadester Companion](#companion) · [Oyun kumandası](#gamepad) · [VJster](#vjster) · [VJster: kurulum](#vjster-install) · [TourBox ile VJster](#vjster-tourbox)

<a id="companion"></a>

## Fadester Companion: OBS Studio için oyun kumandası veya TourBox

Fadester Companion, Windows'ta OBS Studio sahnelerini Xbox veya başka bir XInput oyun kumandasıyla, tam boy bir TourBox'la ya da ikisiyle birden karıştırmanızı sağlar. Kumandanın sağ tetiği veya TourBox'ın düz Dial'ı, OBS Stüdyo Modu'nun T-bar'ını hareket ettirir.

<img src="../../../tourbox/companion-steps.svg" alt="Üç adımda Fadester Companion: 1, kurun ve açın; 2, OBS'te WebSocket sunucusunu açın, Fadester Companion'daki OBS ışığı yeşile döner; 3, sonraki sahneyi önizlemeye alın ve sağ tetiği çekin ya da TourBox'ın Dial'ını çevirin: OBS'in T-bar'ı onu izler." width="900">

1. **Kurun ve açın.** **Fadester Companion**'ı [Microsoft Store](https://apps.microsoft.com/detail/9PN7D3P2X7F4)'dan alın ve Başlat menüsünden açın. (Ya da [sürümler sayfasından](https://github.com/jbrick2070/streamdeck-fadester/releases/latest) **Fadester Suite Setup**'ı çalıştırın: Fadester Companion'ı OBS eklentileri ve Stream Deck eklentisiyle birlikte yükler.)
2. **OBS'e bağlayın.** OBS'te **Araçlar → WebSocket Suncusu Ayarları**'nı açın, **WebSocket sunucuyu etkinleştir** kutusunu işaretleyin, **Kimlik Doğrulamasını Etkinleştir** kutusunu işaretli bırakın ve **Tamam**'a tıklayın. Fadester Companion'ın üstündeki **OBS** ışığı yeşile döner. Turuncu mu? Yanındaki düğmeye tıklayın: **Aç** Stüdyo Modu'nu açar, **Göster** OBS'teki tıklamaları gösterir.
3. **Kumandanızı seçin ve geçiş yapın.** **Kurulum** sekmesinde, **2 Kumandanızı seçin** altında **Xbox veya XInput oyun kumandası kullan** kutusunu işaretleyin (**Kolay mod** açık kalsın), sonra sol alttaki **Durdur**'a ve ardından **Başlat**'a tıklayın. TourBox kullanıyorsanız bunun yerine [TourBox bağlama](../../../tourbox/README.md#connect-a-tourbox) (İngilizce) adımlarını izleyin. Sonraki sahneyi Önizleme'ye almak için yön tuşunun aşağısına basın (TourBox: **Scroll**'u çevirin), sonra sağ tetiği çekin (TourBox: düz **Dial**'ı çevirin): OBS'in T-bar'ı onu izler; sonuna kadar çekince Önizleme Program'a geçer.

Hepsi bu kadar.

[Tam kılavuz (İngilizce)](../../../tourbox/README.md)

<a id="gamepad"></a>

## Oyun kumandası

OBS'i bir Xbox kumandasıyla (veya XInput uyumlu herhangi bir kumandayla) yönetin: sağ tetik gerçek bir T-bar'dır, düğmeler bir sahneyi Önizleme'ye alır ve Önizleme'yi Program'a gönderir. Windows'ta Fadester Companion içinde çalışır.

<img src="../../gamepad/controller-map.svg" alt="XInput kumandasının varsayılan atamaları: sağ tetik T-bar'dır, A Önizleme'yi Program'a gönderir, B keser, yön tuşu yukarı ve aşağı üstteki veya alttaki sahneyi Önizleme'ye alır, sol ve sağ müziği ayarlar, sol tetik müziği kısar, View elle yapılan geçişi iptal eder, Menu VJster video döngüsünü açar veya kapatır." width="900">

1. **Takın ve OBS'in bağlantısını açın.** Kumandayı takın (USB veya Xbox Wireless; Windows'un başka bir sürücüye ihtiyacı yoktur). OBS'te **Araçlar → WebSocket Suncusu Ayarları**'nı açın, **WebSocket sunucuyu etkinleştir** kutusunu işaretleyin, **Kimlik Doğrulamasını Etkinleştir** kutusunu işaretli bırakın ve **Tamam**'a tıklayın.
2. **Fadester Companion'ı açın** ([Microsoft Store](https://apps.microsoft.com/detail/9PN7D3P2X7F4), sonra Başlat menüsü; [kurulum kılavuzu (İngilizce)](../../../tourbox/README.md)). Üstteki **OBS** ışığı yeşile döner (turuncuysa yanındaki **Göster**'e tıklayın). **Kumanda** ışığı kumandanın takılı olduğunu ama kullanılmadığını söylüyorsa **Kullan**'a tıklayın. Aksi hâlde **Kurulum** sekmesinde, **2 Kumandanızı seçin** altında **Xbox veya XInput oyun kumandası kullan** kutusunu işaretleyin, **Kolay mod**'u işaretli bırakın ve **Kontroller** ışığı yeşil değilse **Başlat**'a tıklayın.
3. **Geçiş yapın.** OBS 33'te **Stüdyo Modu**'nu açın, **Soldur** geçişini seçin ve sonraki sahneyi Önizleme'ye almak için yön tuşunun aşağısına basın. Sağ tetiği yarıya kadar çekin: OBS'in T-bar'ı onu izler. Bırakın: geri döner. Sonuna kadar çekin: Önizleme Program'a geçer.

Hepsi bu kadar. Üstteki ışıklar *Kumanda: bağlı* ve *Kontroller: açık* gösterir.

[Tam kılavuz (İngilizce)](../../gamepad/README.md)

<a id="vjster"></a>

## VJster

**VJster 1.8.0**, bir YouTube videosunun hızını ve döngüsünü doğrudan Chrome yan panelinden ya da Stream Deck, OpenDeck, TourBox, Xbox kumandası veya Fadester Desk üzerinden yönetir. Bir Chrome sekmesinde, bir OBS tarayıcı kaynağında veya ikisinde birden çalışır; bu bilgisayardan dışarı hiçbir şey çıkmaz.

<img src="../../vjster/install-steps.svg" alt="Üç adımda VJster: 1, VJster uzantısını Chrome Web Store'dan ekleyin; 2, yan paneli açmak için VJster simgesine tıklayın; 3, bir YouTube videosu oynatın ve yan panelden hızı veya döngüyü yönetin (isteğe bağlı olarak bir kumanda bağlayın)." width="900">

1. **Chrome uzantısını ekleyin.** [VJster'i Chrome Web Store'dan](https://chromewebstore.google.com/detail/daohboebokfmamkblejcpbblfnaijgnb) ekleyin (Chrome 116 veya daha yenisi).
2. **Yan paneli açın.** Chrome araç çubuğundaki VJster simgesine tıklayın. Herhangi bir kumanda uygulaması veya OBS olmadan tek başına çalışır.
3. **Oynatın ve deneyin.** Chrome'da bir YouTube videosu oynatın (zaten açık olan bir sekmeyi bir kez yenileyin), sonra yan panelde bir hıza veya **Klibi döngüle** düğmesine tıklayın.

**İsteğe bağlı: kumanda bağlayın.** Stream Deck veya OpenDeck için [sürümler sayfasından](https://github.com/jbrick2070/streamdeck-fadester/releases/latest) **Fadester for OBS**'i kurun (VJster eylemleri içindedir). TourBox veya Xbox kumandası için **Fadester Companion**'ı kurun: Windows'ta [Microsoft Store](https://apps.microsoft.com/detail/9PN7D3P2X7F4)'dan, macOS'ta (TourBox) [sürümler sayfasından](https://github.com/jbrick2070/streamdeck-fadester/releases/latest) (Apple Silicon için `arm64`, Intel için `x64`).

Hepsi bu kadar. Bir tuşta **UZANTI KAPALI** yazıyorsa [INSTALL.md](../../vjster/INSTALL.md#when-something-is-off) içindeki *When something is off* (İngilizce) bölümüne bakın.

[Tam kılavuz (İngilizce)](../../vjster/README.md)

<a id="vjster-install"></a>

## VJster: kurulum

VJster ile Chrome yan panelinden veya Stream Deck, OpenDeck, TourBox ya da oyun kumandanızdan bir YouTube videosunun hızını, döngüsünü ve kalitesini değiştirin.

<img src="../../vjster/install-steps.svg" alt="Üç adımda VJster: 1, VJster uzantısını Chrome Web Store'dan ekleyin; 2, yan paneli açmak için VJster simgesine tıklayın; 3, bir YouTube videosu oynatın ve yan panelden hızı veya döngüyü yönetin (isteğe bağlı olarak bir kumanda bağlayın)." width="900">

1. **Chrome uzantısını ekleyin.** [VJster'i Chrome Web Store'dan](https://chromewebstore.google.com/detail/daohboebokfmamkblejcpbblfnaijgnb) ekleyin (Chrome 116 veya daha yenisi).
2. **Yan paneli açın.** Chrome araç çubuğundaki VJster simgesine tıklayın.
3. **Oynatın ve deneyin.** Chrome'da bir YouTube videosu oynatın (zaten açık olan bir sekmeyi bir kez yenileyin) ve yan panelde bir hıza veya **Klibi döngüle** düğmesine tıklayın. İsteğe bağlı: Stream Deck/OpenDeck için [Fadester for OBS](https://github.com/jbrick2070/streamdeck-fadester/releases/latest) veya TourBox/oyun kumandası için Fadester Companion (Windows: [Microsoft Store](https://apps.microsoft.com/detail/9PN7D3P2X7F4); Mac TourBox: [sürümler sayfası](https://github.com/jbrick2070/streamdeck-fadester/releases/latest), Apple Silicon için `arm64`, Intel için `x64`).

Hepsi bu kadar. OBS'in açık olması gerekmez.

[Tam kılavuz (İngilizce)](../../vjster/INSTALL.md)

<a id="vjster-tourbox"></a>

## TourBox ile VJster

Tek VJster Chrome uzantısı Stream Deck, OpenDeck ve TourBox ile çalışır. TourBox'ta uzantının bağlantısını Fadester Companion'ın kendisi sağlar.

1. **TourBox'ı hazırlayın.** Fadester Companion'ı kurun ve hazır ayarını içe aktarın: [TourBox bağlama](../../../tourbox/README.md#connect-a-tourbox) (İngilizce).
2. **Chrome uzantısını ekleyin.** [VJster'i Chrome Web Store'dan](https://chromewebstore.google.com/detail/daohboebokfmamkblejcpbblfnaijgnb) ekleyin ve Chrome'da bir YouTube videosu oynatın.
3. **Çıkıntılı Knob'u çevirin.** Videonun hızı onu izler. 1x için **Side**'a hafifçe dokunun.

Hepsi bu kadar. OBS kapalı olabilir.

[Tam kılavuz (İngilizce)](../../vjster/TOURBOX.md)
