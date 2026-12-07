# Быстрый старт: Fadester Companion и VJster

[Fadester Companion](#companion) · [Геймпад](#gamepad) · [VJster](#vjster) · [VJster: установка](#vjster-install) · [VJster с TourBox](#vjster-tourbox)

<a id="companion"></a>

## Fadester Companion: геймпад или TourBox для OBS Studio

Fadester Companion позволяет микшировать сцены OBS Studio в Windows с помощью геймпада Xbox или другого геймпада XInput, полноразмерного TourBox или обоих сразу. Правый триггер геймпада или плоский Dial у TourBox двигает T-bar режима студии OBS.

<img src="../../../tourbox/companion-steps.svg" alt="Fadester Companion в три шага: 1 — установите и откройте; 2 — включите в OBS сервер WebSocket, и индикатор OBS в Fadester Companion станет зелёным; 3 — выведите следующую сцену в предпросмотр и нажмите правый триггер или поверните Dial у TourBox: T-bar в OBS следует за ним." width="900">

1. **Установите и откройте.** Установите **Fadester Companion** из [Microsoft Store](https://apps.microsoft.com/detail/9PN7D3P2X7F4) и откройте его из меню «Пуск». (Или запустите **Fadester Suite Setup** со [страницы релизов](https://github.com/jbrick2070/streamdeck-fadester/releases/latest): он установит Fadester Companion вместе с плагинами OBS и плагином Stream Deck.)
2. **Подключите к OBS.** В OBS откройте **Сервис → Настройки сервера WebSocket**, отметьте **Включить сервер WebSocket**, оставьте **Включить вход в аккаунт** отмеченным и нажмите **OK**. Индикатор **OBS** вверху Fadester Companion станет зелёным. Жёлтый? Нажмите кнопку рядом: **Включить** включает режим студии, **Показать** показывает нужные щелчки в OBS.
3. **Выберите контроллер и сделайте переход.** На вкладке **Настройка** в разделе **2 Выберите контроллер** включите **Использовать геймпад Xbox или XInput** (оставьте **Простой режим**), затем нажмите **Остановить** и **Запустить** в левом нижнем углу. С TourBox вместо этого следуйте разделу [Подключение TourBox](../../../tourbox/README.md#connect-a-tourbox) (на английском). Нажмите крестовину вниз (TourBox: поверните **Scroll**), чтобы вывести следующую сцену в предпросмотр, затем нажмите правый триггер (TourBox: поверните плоский **Dial**): T-bar в OBS следует за ним, а до упора — предпросмотр переходит в Передачу.

Вот и всё.

[Полное руководство (на английском)](../../../tourbox/README.md)

<a id="gamepad"></a>

## Геймпад

Управляйте OBS геймпадом Xbox (или любым совместимым с XInput): правый триггер — настоящий T-bar, кнопки выводят сцену в предпросмотр и переводят предпросмотр в Передачу. Всё работает внутри Fadester Companion в Windows.

<img src="../../gamepad/controller-map.svg" alt="Назначения геймпада XInput по умолчанию: правый триггер — T-bar, A переводит предпросмотр в Передачу, B делает склейку, крестовина вверх и вниз выводит в предпросмотр сцену выше или ниже, влево и вправо регулирует музыку, левый триггер приглушает музыку, View отменяет ручной переход, Menu включает или выключает повтор видео VJster." width="900">

1. **Подключите геймпад и включите связь с OBS.** Подключите геймпад (USB или Xbox Wireless; другой драйвер Windows не нужен). В OBS откройте **Сервис → Настройки сервера WebSocket**, отметьте **Включить сервер WebSocket**, оставьте **Включить вход в аккаунт** отмеченным и нажмите **OK**.
2. **Откройте Fadester Companion** ([Microsoft Store](https://apps.microsoft.com/detail/9PN7D3P2X7F4), затем меню «Пуск»; [руководство по настройке (на английском)](../../../tourbox/README.md)). Индикатор **OBS** вверху станет зелёным (жёлтый: нажмите **Показать** рядом). Если индикатор **Геймпад** сообщает, что он подключён, но не используется, нажмите **Использовать**. Иначе на вкладке **Настройка** в разделе **2 Выберите контроллер** включите **Использовать геймпад Xbox или XInput**, оставьте **Простой режим** включённым и нажмите **Запустить**, если индикатор **Управление** не зелёный.
3. **Сделайте переход.** В OBS 33 включите **Режим студии**, выберите переход **Затухание** и нажмите крестовину вниз, чтобы вывести следующую сцену в предпросмотр. Нажмите правый триггер наполовину: T-bar в OBS следует за ним. Отпустите — он вернётся. До упора — предпросмотр переходит в Передачу.

Вот и всё. Индикаторы вверху показывают *Геймпад: подключён* и *Управление: включено*.

[Полное руководство (на английском)](../../gamepad/README.md)

<a id="vjster"></a>

## VJster

**VJster 1.8.0** управляет скоростью и повтором видео YouTube прямо из боковой панели Chrome — или с вашего Stream Deck, OpenDeck, TourBox, геймпада Xbox или Fadester Desk. Работает во вкладке Chrome, в источнике «Браузер» OBS или сразу в обоих; ничто не покидает этот компьютер.

<img src="../../vjster/install-steps.svg" alt="VJster за три шага: 1, добавьте расширение VJster из Интернет-магазина Chrome; 2, нажмите значок VJster, чтобы открыть боковую панель; 3, запустите видео YouTube и управляйте скоростью или повтором на боковой панели (или подключите контроллер)." width="900">

1. **Добавьте расширение Chrome.** Установите [VJster из Интернет-магазина Chrome](https://chromewebstore.google.com/detail/daohboebokfmamkblejcpbblfnaijgnb) (Chrome 116 или новее).
2. **Откройте боковую панель.** Нажмите значок VJster на панели инструментов Chrome. Панель работает самостоятельно, без приложения контроллера и без OBS.
3. **Запустите видео и попробуйте.** Откройте видео YouTube в Chrome (уже открытую вкладку обновите один раз) и нажмите скорость или **Повтор видео** на боковой панели.

**По желанию: подключите контроллер.** Для Stream Deck или OpenDeck установите **Fadester for OBS** со [страницы релизов](https://github.com/jbrick2070/streamdeck-fadester/releases/latest) (действия VJster уже внутри). Для TourBox или геймпада Xbox установите **Fadester Companion**: для Windows — из [Microsoft Store](https://apps.microsoft.com/detail/9PN7D3P2X7F4), для macOS (TourBox) — со [страницы релизов](https://github.com/jbrick2070/streamdeck-fadester/releases/latest) (`arm64` для Apple Silicon, `x64` для Intel).

Вот и всё. Если клавиша показывает **РАСШИРЕНИЕ ВЫКЛ**, откройте *When something is off* в [INSTALL.md](../../vjster/INSTALL.md#when-something-is-off) (на английском).

[Полное руководство (на английском)](../../vjster/README.md)

<a id="vjster-install"></a>

## VJster: установка

С VJster вы управляете скоростью, повтором и качеством видео YouTube прямо из боковой панели Chrome или с помощью Stream Deck, OpenDeck, TourBox либо геймпада.

<img src="../../vjster/install-steps.svg" alt="VJster за три шага: 1, добавьте расширение VJster из Интернет-магазина Chrome; 2, нажмите значок VJster, чтобы открыть боковую панель; 3, запустите видео YouTube и управляйте скоростью или повтором на боковой панели (или подключите контроллер)." width="900">

1. **Добавьте расширение Chrome.** Установите [VJster из Интернет-магазина Chrome](https://chromewebstore.google.com/detail/daohboebokfmamkblejcpbblfnaijgnb) (Chrome 116 или новее).
2. **Откройте боковую панель.** Нажмите значок VJster на панели инструментов Chrome.
3. **Запустите видео и попробуйте.** Запустите видео YouTube в Chrome (уже открытую вкладку обновите один раз) и нажмите скорость или **Повтор видео** на боковой панели. По желанию: [Fadester for OBS](https://github.com/jbrick2070/streamdeck-fadester/releases/latest) для Stream Deck/OpenDeck или Fadester Companion для TourBox/геймпада (Windows: [Microsoft Store](https://apps.microsoft.com/detail/9PN7D3P2X7F4); Mac TourBox: [страница релизов](https://github.com/jbrick2070/streamdeck-fadester/releases/latest), `arm64` для Apple Silicon, `x64` для Intel).

Вот и всё. OBS может быть закрыт.

[Полное руководство (на английском)](../../vjster/INSTALL.md)

<a id="vjster-tourbox"></a>

## VJster с TourBox

Одно расширение VJster для Chrome работает со Stream Deck, OpenDeck и TourBox. С TourBox связь с расширением обеспечивает сам Fadester Companion.

1. **Настройте TourBox.** Установите Fadester Companion и импортируйте его пресет: [Подключение TourBox](../../../tourbox/README.md#connect-a-tourbox) (на английском).
2. **Добавьте расширение Chrome.** Добавьте [VJster из Chrome Web Store](https://chromewebstore.google.com/detail/daohboebokfmamkblejcpbblfnaijgnb) и включите видео YouTube в Chrome.
3. **Поверните выступающий Knob.** Скорость видео следует за ним. Коротко нажмите **Side**, чтобы вернуть 1x.

Вот и всё. OBS может быть закрыт.

[Полное руководство (на английском)](../../vjster/TOURBOX.md)
