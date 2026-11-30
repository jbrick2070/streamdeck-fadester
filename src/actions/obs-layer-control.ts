// SPDX-License-Identifier: GPL-2.0-or-later
import {
  action, DialDownEvent, DialRotateEvent, DialUpEvent, DidReceiveSettingsEvent, KeyDownEvent, KeyUpEvent,
  SingletonAction, TouchTapEvent, WillAppearEvent, WillDisappearEvent
} from "@elgato/streamdeck";
import { logBindingSaveFailure } from "./binding-save.js";
import { BLEND_MODES, LayerController, LayerOperation, LayerSettings, matchesLayerIdentity, normalizeLayerSettings } from "../control/layer-controller.js";
import { toStripUri, toSvgDataUri } from "../gfx/svg-renderer.js";
import { accentColor, boxText, renderDirectKeySvg } from "../gfx/direct-obs-renderer.js";
import { CellRateLimiter } from "../gfx/cell-rate-limiter.js";
import { PLAYLISTER_PALETTE as P } from "../../packages/streamdeck-fadester-shared/src/palette.js";
import { LocalText, errorLocalText, ownText, wordText } from "../../packages/streamdeck-fadester-shared/src/i18n.js";
import { obsCellReason, pressToOpenObs, pressToOpenReason } from "../obs/press-to-open.js";
import { StringKey, onLanguageChanged, t, translate } from "../i18n/strings.js";
import { customCaption } from "../obs/preset-captions.js";

/** The key title of each operation, by key. */
export const LAYER_OPERATION_LABELS: Record<LayerOperation, StringKey> = {
  select_next: "layerOpNextSource", select_previous: "layerOpPreviousSource", move_up: "layerOpUp",
  move_down: "layerOpDown", show_hide: "layerOpShowHide", blend_next: "layerOpNextBlend",
  blend_previous: "layerOpPreviousBlend", blend_normal: "layerOpNormalBlend"
};
interface LayerSink {
  render(svg: string): Promise<void>;
  showAlert(): Promise<void>;
  /** Saves the control's settings when the plugin itself changes them (a scene rename followed, a UUID recorded). */
  saveSettings?(settings: LayerSettings): Promise<void>;
}

export class ObsLayerInstanceController {
  private settings: Required<LayerSettings>;
  /** The settings as saved, which a followed rename updates and saves again. */
  private raw: LayerSettings;
  private unwatch: (() => void) | undefined;
  private readonly limiter: CellRateLimiter<string>;
  private lastError: LocalText | null = null;
  private visible = false;
  /** Dial ticks not yet sent, and the turn that is sending (see rotate). */
  private pendingTicks = 0;
  private turning: Promise<void> | null = null;
  /** The dial was turned while held in, so its release is not a press. */
  private turnedWhileDown = false;
  /** Unsubscribes this control from language changes (PLAN.md 11.1). */
  private offLanguage: () => void = () => {};
  private readonly onChanged = (): void => {
    this.followBinding();
    if (this.layers.client.isConnected() && !this.layers.getScene(this.settings).error) this.lastError = null;
    this.render();
  };
  /** Whether OBS was connected at the last status change. */
  private wasConnected = false;
  /**
   * The connection came or went: an error from the last connection is not this one's. A refinement of the status
   * while it stays connected (or stays away) keeps the error.
   */
  private readonly onStatusChanged = (): void => {
    const connected = this.layers.client.isConnected();
    if (connected !== this.wasConnected) this.lastError = null;
    this.wasConnected = connected;
    this.onChanged();
  };

  /** Keeps a fixed scene through a rename in OBS, by its UUID (name-binding.ts). */
  private followBinding(): void {
    if (this.settings.scope !== "fixed") return;
    const next = this.layers.client.followBinding?.("scene", this.settings.sceneName, this.settings.sceneUuid);
    if (!next) return;
    this.settings = { ...this.settings, sceneName: next.name, sceneUuid: next.uuid };
    this.raw = { ...this.raw, sceneName: next.name, sceneUuid: next.uuid };
    if (this.visible && this.unwatch) {
      this.unwatch();
      this.unwatch = this.layers.watch(this.settings);
    }
    void this.sink.saveSettings?.(this.raw)?.catch(() => {}); // the action's sink logs a failed save
  }

  public constructor(
    private readonly layers: LayerController,
    private readonly sink: LayerSink,
    private readonly dial: boolean,
    settings?: LayerSettings
  ) {
    this.settings = normalizeLayerSettings(settings);
    this.raw = settings ?? {};
    this.limiter = new CellRateLimiter((svg) => sink.render(svg), 100);
  }

  public appear(): void {
    this.visible = true;
    this.offLanguage();
    this.offLanguage = onLanguageChanged(() => this.render());
    this.layers.on("changed", this.onChanged);
    this.wasConnected = this.layers.client.isConnected();
    this.layers.client.on("statusChanged", this.onStatusChanged);
    this.layers.client.on("directStateChanged", this.onChanged);
    this.unwatch = this.layers.watch(this.settings);
    this.followBinding();
    this.render();
  }

  public disappear(): void {
    this.visible = false;
    this.offLanguage();
    this.offLanguage = () => {};
    this.unwatch?.();
    this.unwatch = undefined;
    this.layers.off("changed", this.onChanged);
    this.layers.client.off("statusChanged", this.onStatusChanged);
    this.layers.client.off("directStateChanged", this.onChanged);
    this.limiter.dispose();
    this.pendingTicks = 0;
  }

  public updateSettings(settings: LayerSettings): void {
    // Ticks counted under the old settings are not turned into another kind of turn.
    this.pendingTicks = 0;
    this.unwatch?.();
    this.unwatch = undefined;
    this.settings = normalizeLayerSettings(settings);
    this.raw = settings;
    this.lastError = null;
    if (this.visible) this.unwatch = this.layers.watch(this.settings);
    this.followBinding();
    this.render();
  }

  public async press(): Promise<void> {
    const operation = this.dial ? (this.settings.dialMode === "blend" ? "blend_normal" : "show_hide") : this.settings.operation;
    await this.perform(operation);
  }

  public dialDown(): void {
    this.turnedWhileDown = false;
  }

  /** The dial's release presses, unless the dial was turned while held in (a push-and-turn is a turn). */
  public async dialUp(): Promise<void> {
    if (this.turnedWhileDown) {
      this.turnedWhileDown = false;
      return;
    }
    await this.press();
  }

  /**
   * A dial turn. Each turn is a list read, a write and a list read in OBS; ticks that arrive while one is on its way
   * are added up and sent as one turn when it has finished (clockwise and counter-clockwise ticks cancel), so a fast
   * spin against a slow OBS does not go on moving after the hand has stopped.
   */
  public rotate(ticks: number, pressed = false): Promise<void> {
    if (pressed) this.turnedWhileDown = true;
    if (!Number.isFinite(ticks) || ticks === 0) return Promise.resolve();
    this.pendingTicks += ticks;
    this.turning ??= (async () => {
      try {
        while (this.pendingTicks !== 0) {
          const net = this.pendingTicks;
          this.pendingTicks = 0;
          const forward = net > 0;
          const operation = this.settings.dialMode === "blend" ? (forward ? "blend_next" : "blend_previous") :
            this.settings.dialMode === "order" ? (forward ? "move_up" : "move_down") :
              forward ? "select_next" : "select_previous";
          await this.perform(operation, Math.abs(net));
        }
      } finally {
        this.turning = null;
      }
    })();
    return this.turning;
  }

  private async perform(operation: LayerOperation, steps = 1): Promise<void> {
    try {
      await this.layers.perform(this.dial && this.settings.dialMode === "select_layer"
        ? { ...this.settings, target: "selected" } : this.settings, operation, steps);
      this.lastError = null;
    } catch (error) {
      this.lastError = errorLocalText(error, ownText("layerControlFailed"));
      if (!this.layers.client.isConnected()) this.layers.client.nudgeReconnect();
      await this.sink.showAlert();
    }
    this.render();
  }

  private render(): void {
    if (!this.visible) return;
    const state = this.layers.getScene(this.settings);
    const fixedTarget = this.settings.target === "fixed" && (!this.dial || this.settings.dialMode !== "select_layer");
    const id = fixedTarget
      ? this.settings.sceneItemId : state.selectedId;
    const layer = state.layers.find((entry) => entry.sceneItemId === id &&
      (!fixedTarget || matchesLayerIdentity(entry, this.settings)));
    const connected = this.layers.client.isConnected();
    // While OBS isn't running (press-to-open active) the control says so, never an error from before: a press opens
    // OBS then (press-to-open.ts). Otherwise, as in 1.5.x, its last error first, then OBS's status.
    const reason = (!connected && pressToOpenReason(this.layers.client.getStatus(), translate)) ||
      wordText(this.lastError ?? state.error, translate) || obsCellReason(this.layers.client.getStatus(), translate);
    const loaded = this.layers.hasScene(state.sceneName);
    const missingSource = t(!connected ? "layerConnectObs" : !state.sceneName ? "layerChooseScene" :
      !loaded ? "layerLoading" : fixedTarget && this.settings.sceneItemId >= 0 && !layer ? "layerFixedUnavailable" :
        state.layers.length ? "layerChooseSource" : "layerNoSources");
    const name = layer ? layer.sourceName || t("sourceFallback") : missingSource;
    const blend = t(BLEND_MODES.find((entry) => entry.id === layer?.blendMode)?.label ?? "blendNormal");
    const operationLabel = t(LAYER_OPERATION_LABELS[this.settings.operation]);
    const shownState = t(layer?.enabled ? "layerShown" : "layerHidden");
    if (!this.dial) {
      const operation = this.settings.operation;
      const icon = operation === "select_next" ? "source-next" : operation === "select_previous" ? "source-previous" :
        operation === "move_up" ? "layer-up" : operation === "move_down" ? "layer-down" :
          operation === "blend_normal" ? "reset" : operation.startsWith("blend_") ? "blend" : layer?.enabled ? "hide" : "show";
      this.limiter.push(renderDirectKeySvg({
        connected: connected && !reason,
        configured: true,
        reason,
        icon,
        accent: this.settings.accent,
        // A shipped caption ("Prev source") is a default: the key draws its translated operation.
        title: customCaption("layerKey", this.settings) || operationLabel,
        subtitle: layer ? t("layerKeySubtitle", { state: operation.startsWith("blend_") ? blend : shownState, source: name }) : missingSource,
        ...(!layer && connected ? { problem: missingSource } : {}),
        // A key that changes the picture on Program says so before it is pressed (browsing changes nothing in OBS).
        onAir: layer && !operation.startsWith("select_") && state.sceneName === this.layers.client.getCatalog().currentProgramScene
          ? "program" : undefined
      }));
      return;
    }
    const index = state.layers.findIndex((entry) => entry.sceneItemId === id);
    const modeLabel = this.settings.dialMode === "blend" ? t("layerBlendMode", { mode: blend }) :
      this.settings.dialMode === "order" ? t(this.settings.allowReorder ? "layerTurnReorder" : "layerReorderDisabled") :
        t("layerPosition", { i: index + 1, n: state.layers.length, state: shownState });
    const catalog = this.layers.client.getCatalog();
    const live = state.sceneName === catalog.currentProgramScene;
    const preview = catalog.studioMode && state.sceneName === catalog.currentPreviewScene;
    const sceneRole = t(live ? "layerRoleLive" : preview ? "layerRolePreview" : "layerRoleScene");
    const footer = t(layer ? this.settings.dialMode === "blend" ? "pressNormalBlend" : "pressShowHide" :
      !connected ? "layerFooterConnect" : !state.sceneName ? "layerFooterChooseScene" : !loaded ? "layerFooterWaiting" :
        !state.layers.length ? "layerFooterAddSources" : this.settings.dialMode === "select_layer" ? "layerFooterBrowse" :
          this.settings.target === "fixed" ? "layerFooterChooseSource" : "layerFooterSelectOnDeck");
    // Each row is fitted to the dial's 176 px by width (R-I18N-4).
    const header = boxText(state.sceneName ? t("layerHeader", { role: sceneRole, scene: state.sceneName }) : t("layerHeaderNone"), 11, 176);
    const sourceText = boxText(name, 16, 176);
    const statusText = boxText(reason || (layer ? modeLabel : missingSource), 13, 176);
    const footerText = boxText(footer, 10, 176);
    this.limiter.push([
      '<svg xmlns="http://www.w3.org/2000/svg" width="200" height="100" viewBox="0 0 200 100">',
      `<defs><linearGradient id="layerBg" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="${P.bgTop}"/><stop offset="100%" stop-color="${P.bgBottom}"/></linearGradient></defs>`,
      `<rect x="2" y="2" width="196" height="96" rx="11" fill="url(#layerBg)" stroke="${reason || !layer ? "#df6d38" : accentColor(this.settings.accent)}" stroke-width="3"/>`,
      `<text x="100" y="22" text-anchor="middle" fill="${live ? P.programRed : preview ? P.previewGreen : accentColor(this.settings.accent)}" ${header.attrs}>${header.text}</text>`,
      `<text x="100" y="47" text-anchor="middle" fill="${P.whiteGlyph}" ${sourceText.attrs} font-weight="700">${sourceText.text}</text>`,
      `<text x="100" y="69" text-anchor="middle" fill="${reason || !layer ? P.orangeAccent : P.mutedText}" ${statusText.attrs}>${statusText.text}</text>`,
      `<text x="100" y="89" text-anchor="middle" fill="${P.accentYellow}" ${footerText.attrs}>${footerText.text}</text>`,
      '</svg>'
    ].join(""));
  }
}

@action({ UUID: "io.github.jbrick2070.fadester-for-obs.layer-control" })
export class ObsLayerControlAction extends SingletonAction<LayerSettings> {
  private readonly instances = new Map<string, ObsLayerInstanceController>();
  public constructor(private readonly layers: LayerController) { super(); }

  public override onWillAppear(ev: WillAppearEvent<LayerSettings>): void {
    const control = ev.action;
    const dial = control.isDial();
    if (!dial && !control.isKey()) return;
    // Stream Deck can send willAppear twice for one context: the first controller stops first.
    this.instances.get(control.id)?.disappear();
    const controller = new ObsLayerInstanceController(this.layers, {
      render: (svg) => control.isDial() ? control.setFeedback({ canvas: toStripUri(svg) }) :
        control.isKey() ? control.setImage(toSvgDataUri(svg)) : Promise.resolve(),
      showAlert: () => control.showAlert(),
      saveSettings: (next) => control.setSettings(next).catch((error: unknown) => logBindingSaveFailure(error))
    }, dial, ev.payload.settings);
    this.instances.set(control.id, controller);
    controller.appear();
  }
  public override onWillDisappear(ev: WillDisappearEvent<LayerSettings>): void {
    pressToOpenObs.forget(ev.action.id);
    this.instances.get(ev.action.id)?.disappear();
    this.instances.delete(ev.action.id);
  }
  public override onDidReceiveSettings(ev: DidReceiveSettingsEvent<LayerSettings>): void {
    this.instances.get(ev.action.id)?.updateSettings(ev.payload.settings);
  }
  // Every Source & Layer control draws OBS's status while OBS is away, so while OBS isn't running a press, a release
  // without a turn or a tap opens OBS and does nothing else; a turn never does (press-to-open.ts).
  public override async onKeyDown(ev: KeyDownEvent<LayerSettings>): Promise<void> {
    if (pressToOpenObs.keyDown(ev.action.id, () => this.layers.client, () => this.instances.has(ev.action.id))) return;
    await this.instances.get(ev.action.id)?.press();
  }
  /** Only the release of a press that opened OBS: the key has no release action of its own. */
  public override onKeyUp(ev: KeyUpEvent<LayerSettings>): void {
    pressToOpenObs.keyUp(ev.action.id);
  }
  public override onDialDown(ev: DialDownEvent<LayerSettings>): void {
    if (pressToOpenObs.dialDown(ev.action.id, () => this.layers.client, () => this.instances.has(ev.action.id))) return;
    this.instances.get(ev.action.id)?.dialDown();
  }
  public override async onDialUp(ev: DialUpEvent<LayerSettings>): Promise<void> {
    if (pressToOpenObs.dialUp(ev.action.id)) return;
    await this.instances.get(ev.action.id)?.dialUp();
  }
  public override async onTouchTap(ev: TouchTapEvent<LayerSettings>): Promise<void> {
    if (pressToOpenObs.touchTap(ev.action.id, () => this.layers.client, () => this.instances.has(ev.action.id))) return;
    await this.instances.get(ev.action.id)?.press();
  }
  public override async onDialRotate(ev: DialRotateEvent<LayerSettings>): Promise<void> {
    if (pressToOpenObs.dialRotate(ev.action.id, () => this.layers.client, () => this.instances.has(ev.action.id))) return;
    await this.instances.get(ev.action.id)?.rotate(ev.payload.ticks, ev.payload.pressed);
  }
}
