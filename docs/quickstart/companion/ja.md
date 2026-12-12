# クイックスタート: Fadester Companion と VJster

[Fadester Companion](#companion) · [ゲームコントローラー](#gamepad) · [VJster](#vjster) · [VJster: インストール](#vjster-install) · [TourBox で VJster](#vjster-tourbox)

<a id="companion"></a>

## Fadester Companion: OBS Studio 用のゲームコントローラーまたは TourBox

Fadester Companion を使うと、Windows で Xbox などの XInput ゲームコントローラー、フルサイズの TourBox、またはその両方で OBS Studio のシーンをミックスできます。コントローラーの右トリガー、または TourBox の平たい Dial が、OBS のスタジオモードの T バーを動かします。

<img src="../../../tourbox/companion-steps.svg" alt="Fadester Companion の 3 ステップ: 1、インストールして開く。2、OBS で WebSocket サーバーをオンにすると、Fadester Companion の OBS ランプが緑になる。3、次のシーンをプレビューに送り、右トリガーを引くか TourBox の Dial を回すと、OBS の T バーが追従する。" width="900">

1. **インストールして開く。** [Microsoft Store](https://apps.microsoft.com/detail/9PN7D3P2X7F4) から **Fadester Companion** を入手し、スタート メニューから開きます。（または [リリースページ](https://github.com/jbrick2070/streamdeck-fadester/releases/latest) の **Fadester Suite Setup** を実行します。Fadester Companion を OBS プラグインや Stream Deck プラグインと一緒にインストールします。）
2. **OBS とつなぐ。** OBS で **ツール → WebSocket サーバー設定** を開き、**WebSocketサーバーを有効にする** にチェックを入れ、**認証を有効にする** はオンのままにして **OK** をクリックします。Fadester Companion の上部の **OBS** ランプが緑になります。黄色の場合は、横のボタンをクリックします: **オンにする** でスタジオモードがオンになり、**やり方を見る** で OBS でのクリック手順が表示されます。
3. **コントローラーを選んでフェードする。** **セットアップ** タブの **2 コントローラーの選択** で **Xbox または XInput 対応のコントローラーを使う** にチェックを入れ（**かんたんモード** はそのまま）、左下の **停止**、続いて **開始** をクリックします。TourBox の場合は、代わりに [TourBox を接続する](../../../tourbox/README.md#connect-a-tourbox)（英語）に従ってください。十字キーの下（TourBox: **Scroll** を回す）で次のシーンをプレビューに送り、右トリガーを引きます（TourBox: 平たい **Dial** を回す）。OBS の T バーが追従し、奥まで引くとプレビューがプログラムに切り替わります。

これで完了です。

[完全なガイド（英語）](../../../tourbox/README.md)

<a id="gamepad"></a>

## ゲームコントローラー

Xbox コントローラー（または XInput 対応のパッド）で OBS を操作します。右トリガーが本物の T バーになり、ボタンでシーンをプレビューに送り、プレビューをプログラムに切り替えます。Windows の Fadester Companion の中で動きます。

<img src="../../gamepad/controller-map.svg" alt="XInput コントローラーの標準の割り当て: 右トリガーは T バー、A はプレビューをプログラムへ、B はカット、十字キーの上下は上または下のシーンをプレビューへ、左右は音楽の調整、左トリガーは音楽を下げる、View は手動フェードの取り消し、Menu は VJster の動画ループを切り替える。" width="900">

1. **接続して OBS の WebSocket をオンにする。** コントローラーを接続します（USB または Xbox ワイヤレス。追加のドライバーは不要です）。OBS で **ツール → WebSocket サーバー設定** を開き、**WebSocketサーバーを有効にする** にチェックを入れ、**認証を有効にする** はチェックしたままにして **OK** をクリックします。
2. **Fadester Companion を開く**（[Microsoft Store](https://apps.microsoft.com/detail/9PN7D3P2X7F4) から入手し、スタート メニューから。[セットアップガイド（英語）](../../../tourbox/README.md)）。上部の **OBS** ランプが緑になります（黄色なら横の **やり方を見る** をクリック）。**コントローラー** ランプが「接続済み・未使用」と表示していれば **使う** をクリックします。そうでなければ **セットアップ** タブの **2 コントローラーの選択** で **Xbox または XInput 対応のコントローラーを使う** にチェックを入れ、**かんたんモード** はオンのまま、**コントロール** ランプが緑でなければ **開始** をクリックします。
3. **フェードする。** OBS 33 で **スタジオモード** をオンにし、トランジション **フェード** を選び、十字キーの下で次のシーンをプレビューに送ります。右トリガーを半分引くと OBS の T バーが追従します。離すと戻ります。奥まで引くとプレビューがプログラムに切り替わります。

これで完了です。上部のランプには *コントローラー: 接続済み* と *コントロール: オン* と表示されます。

[完全なガイド（英語）](../../gamepad/README.md)

<a id="vjster"></a>

## VJster

**VJster 1.8.0** は、Chrome のサイドパネルから直接、または Stream Deck・OpenDeck・TourBox・Xbox コントローラー・Fadester Desk から YouTube 動画の速度とループを操作します。Chrome タブ、OBS ブラウザソース、またはその両方で動作し、このパソコンの外には何も送信しません。

<img src="../../vjster/install-steps.svg" alt="VJster の 3 ステップ: 1、Chrome ウェブストアから VJster 拡張機能を追加; 2、ツールバーの VJster アイコンをクリックしてサイドパネルを開く; 3、YouTube 動画を再生してサイドパネルで速度やループを操作（必要に応じてコントローラーを連携）。" width="900">

1. **Chrome 拡張機能を追加。** [Chrome ウェブストアから VJster](https://chromewebstore.google.com/detail/daohboebokfmamkblejcpbblfnaijgnb) を追加します（Chrome 116 以降）。
2. **サイドパネルを開く。** Chrome のツールバーで VJster のアイコンをクリックします。コントローラーアプリや OBS がなくても単独で動きます。
3. **動画を再生して試す。** Chrome で YouTube 動画を再生し（すでに開いていたタブは一度再読み込み）、サイドパネルで速度プリセットまたは **動画をループ** をクリックします。

**任意：コントローラーを連携する。** Stream Deck や OpenDeck では [リリースページ](https://github.com/jbrick2070/streamdeck-fadester/releases/latest) から **Fadester for OBS** をインストールします（VJster のアクションが含まれています）。TourBox や Xbox コントローラーでは **Fadester Companion** をインストールします：Windows は [Microsoft Store](https://apps.microsoft.com/detail/9PN7D3P2X7F4)、macOS（TourBox）は [リリースページ](https://github.com/jbrick2070/streamdeck-fadester/releases/latest)（Apple Silicon は `arm64`、Intel は `x64`）。

以上です。キーに **拡張機能オフ** と表示された場合は、[INSTALL.md](../../vjster/INSTALL.md#when-something-is-off) の *When something is off*（英語）を参照してください。

[完全なガイド（英語）](../../vjster/README.md)

<a id="vjster-install"></a>

## VJster：インストール

VJster を使うと、Chrome のサイドパネル、または Stream Deck・OpenDeck・TourBox・ゲームコントローラーから YouTube 動画の速度・ループ・画質を操作できます。

<img src="../../vjster/install-steps.svg" alt="VJster の 3 ステップ: 1、Chrome ウェブストアから VJster 拡張機能を追加; 2、ツールバーの VJster アイコンをクリックしてサイドパネルを開く; 3、YouTube 動画を再生してサイドパネルで速度やループを操作（必要に応じてコントローラーを連携）。" width="900">

1. **Chrome 拡張機能を追加。** [Chrome ウェブストアから VJster](https://chromewebstore.google.com/detail/daohboebokfmamkblejcpbblfnaijgnb) を追加します（Chrome 116 以降）。
2. **サイドパネルを開く。** Chrome のツールバーで VJster のアイコンをクリックします。
3. **動画を再生して試す。** Chrome で YouTube 動画を再生し（すでに開いていたタブは一度再読み込み）、サイドパネルで速度や **動画をループ** をクリックします。任意で Stream Deck / OpenDeck 用の [Fadester for OBS](https://github.com/jbrick2070/streamdeck-fadester/releases/latest)、または TourBox / ゲームコントローラー用の Fadester Companion（Windows: [Microsoft Store](https://apps.microsoft.com/detail/9PN7D3P2X7F4)、Mac TourBox: [リリースページ](https://github.com/jbrick2070/streamdeck-fadester/releases/latest) の Apple Silicon 用 `arm64` または Intel 用 `x64`）を追加できます。

以上です。OBS を開いておく必要はありません。

[完全なガイド（英語）](../../vjster/INSTALL.md)

<a id="vjster-tourbox"></a>

## TourBox で VJster

VJster の Chrome 拡張機能は一つだけで、Stream Deck、OpenDeck、TourBox のどれからでも使えます。TourBox の場合は、Fadester Companion 自身が拡張機能との接続を受け持ちます。

1. **TourBox を準備する。** Fadester Companion をインストールし、そのプリセットをインポートします: [TourBox を接続する](../../../tourbox/README.md#connect-a-tourbox)（英語）。
2. **Chrome 拡張機能を追加する。** [Chrome Web Store から VJster](https://chromewebstore.google.com/detail/daohboebokfmamkblejcpbblfnaijgnb) を追加し、Chrome で YouTube 動画を再生します。
3. **突き出た Knob を回す。** 動画の速度が追従します。**Side** を軽く押すと 1x に戻ります。

これで完了です。OBS は閉じていても構いません。

[完全なガイド（英語）](../../vjster/TOURBOX.md)
