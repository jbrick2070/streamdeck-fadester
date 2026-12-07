# 快速入门：Fadester Companion 与 VJster

[Fadester Companion](#companion) · [游戏手柄](#gamepad) · [VJster](#vjster) · [VJster：安装](#vjster-install) · [用 TourBox 控制 VJster](#vjster-tourbox)

<a id="companion"></a>

## Fadester Companion：用游戏手柄或 TourBox 控制 OBS Studio

Fadester Companion 让你在 Windows 上用 Xbox 或其他 XInput 游戏手柄、全尺寸 TourBox，或两者一起，混合 OBS Studio 的场景。手柄的右扳机或 TourBox 的平面 Dial 会推动 OBS 工作室模式自带的 T-bar。

<img src="../../../tourbox/companion-steps.svg" alt="Fadester Companion 三步上手：1，安装并打开；2，在 OBS 中开启 WebSocket 服务器，Fadester Companion 中的 OBS 指示灯变绿；3，把下一个场景放入预览，然后扣右扳机或转动 TourBox 的 Dial：OBS 的 T-bar 随之移动。" width="900">

1. **安装并打开。** 从 [Microsoft Store](https://apps.microsoft.com/detail/9PN7D3P2X7F4) 获取 **Fadester Companion**，然后从开始菜单打开。（或者运行[发布页面](https://github.com/jbrick2070/streamdeck-fadester/releases/latest)上的 **Fadester Suite Setup**：它会把 Fadester Companion 与 OBS 插件和 Stream Deck 插件一起安装。）
2. **连接 OBS。** 在 OBS 中打开 **工具 → WebSocket 服务器设置**，勾选 **开启 WebSocket 服务器** 和 **开启身份认证**，然后点击 **确定**。Fadester Companion 顶部的 **OBS** 指示灯会变绿。是琥珀色？点击旁边的按钮：**开启** 会打开工作室模式，**演示给我看** 会演示在 OBS 中要点哪里。
3. **选择控制器并转场。** 在 **设置** 选项卡的 **2 选择控制器** 下，勾选 **使用 Xbox 或 XInput 游戏手柄**（保持 **简易模式**），然后点击左下角的 **停止**，再点击 **启动**。使用 TourBox 时，请改为按照 [连接 TourBox](../../../tourbox/README.md#connect-a-tourbox)（英文）操作。按方向键下（TourBox：转动 **Scroll**）把下一个场景放入预览，然后扣右扳机（TourBox：转动平面 **Dial**）：OBS 的 T-bar 随之移动，扣到底时预览切换到输出。

就这样。

[完整指南（英文）](../../../tourbox/README.md)

<a id="gamepad"></a>

## 游戏手柄

用 Xbox 手柄（或任何兼容 XInput 的手柄）控制 OBS：右扳机就是真正的 T-bar，按钮可以把场景放入预览，并把预览切换到输出。它在 Windows 上的 Fadester Companion 中运行。

<img src="../../gamepad/controller-map.svg" alt="XInput 手柄的默认按键：右扳机是 T-bar，A 把预览切换到输出，B 直接切换，方向键上下把上一个或下一个场景放入预览，左右调节音乐，左扳机压低音乐，View 取消手动淡变，Menu 切换 VJster 视频循环。" width="900">

1. **接上手柄并开启 OBS 的连接。** 接上手柄（USB 或 Xbox 无线；Windows 不需要额外驱动）。在 OBS 中打开 **工具 → WebSocket 服务器设置**，勾选 **开启 WebSocket 服务器** 和 **开启身份认证**，然后点击 **确定**。
2. **打开 Fadester Companion**（从 [Microsoft Store](https://apps.microsoft.com/detail/9PN7D3P2X7F4) 获取，然后从开始菜单打开；[设置指南（英文）](../../../tourbox/README.md)）。顶部的 **OBS** 指示灯会变绿（琥珀色：点击旁边的 **演示给我看**）。如果 **手柄** 指示灯显示已插入但未启用，请点击 **启用**。否则在 **设置** 选项卡的 **2 选择控制器** 下勾选 **使用 Xbox 或 XInput 游戏手柄**，保持勾选 **简易模式**，如果 **控制** 指示灯不是绿色，就点击 **启动**。
3. **转场。** 在 OBS 33 中开启 **工作室模式**，选择 **淡入淡出** 转场，然后按方向键下把下一个场景放入预览。把右扳机扣到一半：OBS 的 T-bar 随之移动。松开：它会退回。扣到底：预览切换到输出。

就这样。顶部的指示灯会显示 *手柄：已连接* 和 *控制：已开启*。

[完整指南（英文）](../../gamepad/README.md)

<a id="vjster"></a>

## VJster

**VJster 1.8.0** 可直接通过 Chrome 侧边栏，或搭配 Stream Deck、OpenDeck、TourBox、Xbox 手柄与 Fadester Desk 控制 YouTube 视频的速度与循环。它适用于 Chrome 标签页、OBS 浏览器源或两者同时使用；不会有任何数据离开这台电脑。

<img src="../../vjster/install-steps.svg" alt="VJster 三步上手：1，从 Chrome 应用商店添加 VJster 扩展；2，点击 VJster 图标打开侧边栏；3，播放 YouTube 视频并在侧边栏中控制速度或循环（也可按需配对控制器）。" width="900">

1. **添加 Chrome 扩展。** 从 [Chrome 应用商店添加 VJster](https://chromewebstore.google.com/detail/daohboebokfmamkblejcpbblfnaijgnb)（Chrome 116 或更高版本）。
2. **打开侧边栏。** 点击 Chrome 工具栏中的 VJster 图标。无需控制器应用或 OBS 即可单独使用。
3. **播放并体验。** 在 Chrome 中播放一个 YouTube 视频（已打开的标签页请刷新一次），然后在侧边栏中点击速度预设或**循环当前视频**。

**可选：配对控制器。** Stream Deck 或 OpenDeck 请从[发布页](https://github.com/jbrick2070/streamdeck-fadester/releases/latest)安装 **Fadester for OBS**（已内置 VJster 动作）。TourBox 或 Xbox 手柄请安装 **Fadester Companion**：Windows 可从 [Microsoft Store](https://apps.microsoft.com/detail/9PN7D3P2X7F4) 获取，macOS（TourBox）请从[发布页](https://github.com/jbrick2070/streamdeck-fadester/releases/latest)下载（Apple Silicon 选 `arm64`，Intel 选 `x64`）。

就这样。如果硬件按键显示 **扩展未连接**，请参阅 [INSTALL.md](../../vjster/INSTALL.md#when-something-is-off) 的 *When something is off*（英文）。

[完整指南（英文）](../../vjster/README.md)

<a id="vjster-install"></a>

## VJster：安装

使用 VJster，可直接从 Chrome 侧边栏，或通过 Stream Deck、OpenDeck、TourBox 与游戏手柄调整 YouTube 视频的速度、循环和画质。

<img src="../../vjster/install-steps.svg" alt="VJster 三步上手：1，从 Chrome 应用商店添加 VJster 扩展；2，点击 VJster 图标打开侧边栏；3，播放 YouTube 视频并在侧边栏中控制速度或循环（也可按需配对控制器）。" width="900">

1. **添加 Chrome 扩展。** 从 [Chrome 应用商店添加 VJster](https://chromewebstore.google.com/detail/daohboebokfmamkblejcpbblfnaijgnb)（Chrome 116 或更高版本）。
2. **打开侧边栏。** 点击 Chrome 工具栏中的 VJster 图标。
3. **播放并体验。** 在 Chrome 中播放 YouTube 视频（已打开的标签页请刷新一次），并在侧边栏中点击速度或**循环当前视频**。可选：Stream Deck/OpenDeck 安装 [Fadester for OBS](https://github.com/jbrick2070/streamdeck-fadester/releases/latest)，TourBox/游戏手柄安装 Fadester Companion（Windows：[Microsoft Store](https://apps.microsoft.com/detail/9PN7D3P2X7F4)；Mac TourBox：[发布页](https://github.com/jbrick2070/streamdeck-fadester/releases/latest)，Apple Silicon 选 `arm64`，Intel 选 `x64`）。

就这样。不需要打开 OBS。

[完整指南（英文）](../../vjster/INSTALL.md)

<a id="vjster-tourbox"></a>

## 用 TourBox 控制 VJster

同一个 VJster Chrome 扩展可用于 Stream Deck、OpenDeck 和 TourBox。使用 TourBox 时，由 Fadester Companion 自己承担与扩展的连接。

1. **设置 TourBox。** 安装 Fadester Companion 并导入其预设：[连接 TourBox](../../../tourbox/README.md#connect-a-tourbox)（英文）。
2. **添加 Chrome 扩展。** 添加 [Chrome Web Store 中的 VJster](https://chromewebstore.google.com/detail/daohboebokfmamkblejcpbblfnaijgnb)，然后在 Chrome 中播放一个 YouTube 视频。
3. **转动凸起的 Knob。** 视频速度随之变化。轻按 **Side** 恢复 1x。

就这样。OBS 可以关闭。

[完整指南（英文）](../../vjster/TOURBOX.md)
