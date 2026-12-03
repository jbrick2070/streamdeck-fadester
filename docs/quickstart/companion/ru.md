# Быстрый старт: Fadester Companion и VJster

[Fadester Companion](#companion) · [Геймпад](#gamepad) · [VJster](#vjster) · [VJster: установка](#vjster-install) · [VJster с TourBox](#vjster-tourbox)

<a id="companion"></a>

## Fadester Companion: геймпад или TourBox для OBS Studio

Fadester Companion позволяет микшировать сцены OBS Studio в Windows с помощью геймпада Xbox или другого геймпада XInput, полноразмерного TourBox или обоих сразу. Правый триггер геймпада или плоский Dial у TourBox двигает T-bar режима студии OBS.

<img src="../../../tourbox/companion-steps.svg" alt="Fadester Companion в три шага: 1 — установите и откройте; 2 — включите в OBS сервер WebSocket, и индикатор OBS в Fadester Companion станет зелёным; 3 — выведите следующую сцену в предпросмотр и нажмите правый триггер или поверните Dial у TourBox: T-bar в OBS следует за ним." width="900">

1. **Установите и откройте.** Установите **Fadester Companion** из [Microsoft Store](https://apps.microsoft.com/detail/9PN7D3P2X7F4) и откройте его из меню «Пуск». (Из ZIP-архива: распакуйте всё в постоянную папку и откройте **Fadester Companion.exe**.)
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

**VJster 1.8.0** управляет скоростью и повтором видео YouTube со Stream Deck или из боковой панели Chrome: поверните ручку — и видео ускоряется или замедляется прямо во время воспроизведения; клавиши ставят 0.5x, 1x, 2x или повтор видео. Работает во вкладке Chrome, в источнике «Браузер» OBS или в обоих; ничего не покидает этот компьютер.

<img src="../../vjster/install-steps.svg" alt="VJster в три шага: 1 — получите клавиши (Fadester for OBS в Stream Deck или Fadester Companion); 2 — добавьте расширение VJster из Chrome Web Store; 3 — включите видео YouTube и поверните ручку: скорость следует за ней." width="900">

1. **Получите клавиши.** Установите **Fadester for OBS** со [страницы выпусков](https://github.com/jbrick2070/streamdeck-fadester/releases/latest); в нём есть восемь действий VJster. Уже есть 0.9.0 или новее? Пропустите этот шаг. Отдельного плагина VJster на странице выпусков нет: его собирают из исходного кода ([For developers](../../vjster/INSTALL.md#for-developers)).
2. **Добавьте расширение Chrome.** Добавьте [VJster из Chrome Web Store](https://chromewebstore.google.com/detail/daohboebokfmamkblejcpbblfnaijgnb). Нажатие на его значок открывает боковую панель.
3. **Попробуйте.** Перетащите **VJster Speed** на ручку или **VJster Speed Preset** на клавишу (Stream Deck показывает названия действий по-английски; в плагине VJster это **Speed** и **Speed Preset**, или переключитесь на профиль VJster). Включите видео YouTube в Chrome. Через несколько секунд полоса СКОРОСТЬ (SPEED по-английски) или клавиша 1x покажет воспроизведение. Поверните ручку.

Вот и всё. Если на полосе написано **НЕТ РАСШИРЕНИЯ** (EXTENSION OFF по-английски), см. *When something is off* в [INSTALL.md](../../vjster/INSTALL.md#when-something-is-off) (на английском).

[Полное руководство (на английском)](../../vjster/README.md)

<a id="vjster-install"></a>

## VJster: установка

С VJster ваш Stream Deck, TourBox или геймпад меняет скорость и качество видео YouTube в Chrome.

<img src="../../vjster/install-steps.svg" alt="VJster в три шага: 1 — получите клавиши (Fadester for OBS в Stream Deck или Fadester Companion); 2 — добавьте расширение VJster из Chrome Web Store; 3 — включите видео YouTube и поверните ручку: скорость следует за ней." width="900">

1. **Получите клавиши.** Установите [Fadester for OBS](https://github.com/jbrick2070/streamdeck-fadester/releases/latest) в Stream Deck: в его списке действий уже есть восемь действий **VJster**. (TourBox или геймпад? Установите [Fadester Companion](https://apps.microsoft.com/detail/9PN7D3P2X7F4) и запустите его управление.)
2. **Добавьте расширение Chrome.** Добавьте [VJster из Chrome Web Store](https://chromewebstore.google.com/detail/daohboebokfmamkblejcpbblfnaijgnb) (Chrome 116 или новее).
3. **Попробуйте.** Поставьте **VJster Speed** на клавишу или ручку и включите видео YouTube в Chrome. Через несколько секунд клавиша покажет воспроизведение; поверните ручку — видео следует за ней. Уже открытую вкладку обновите один раз.

Вот и всё. OBS можно не открывать.

[Полное руководство (на английском)](../../vjster/INSTALL.md)

<a id="vjster-tourbox"></a>

## VJster с TourBox

Одно расширение VJster для Chrome работает со Stream Deck, OpenDeck и TourBox. С TourBox связь с расширением обеспечивает сам Fadester Companion.

1. **Настройте TourBox.** Установите Fadester Companion и импортируйте его пресет: [Подключение TourBox](../../../tourbox/README.md#connect-a-tourbox) (на английском).
2. **Добавьте расширение Chrome.** Добавьте [VJster из Chrome Web Store](https://chromewebstore.google.com/detail/daohboebokfmamkblejcpbblfnaijgnb) и включите видео YouTube в Chrome.
3. **Поверните выступающий Knob.** Скорость видео следует за ним. Коротко нажмите **Side**, чтобы вернуть 1x.

Вот и всё. OBS может быть закрыт.

[Полное руководство (на английском)](../../vjster/TOURBOX.md)
