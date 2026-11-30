// SPDX-License-Identifier: GPL-2.0-or-later
import {
  action,
  DidReceiveSettingsEvent,
  KeyDownEvent,
  KeyUpEvent,
  SingletonAction,
  WillAppearEvent,
  WillDisappearEvent
} from "@elgato/streamdeck";
import { logBindingSaveFailure } from "./binding-save.js";
import {
  DIRECT_SCENE_CURRENT_PREVIEW,
  DIRECT_SCENE_NEXT,
  DIRECT_SCENE_PREVIOUS,
  DIRECT_SCENE_RANDOM,
  DirectObsClient,
  OBS_TRANSITION_CURRENT,
  OBS_TRANSITION_CUT,
  automaticSceneTargetLabel,
  sceneTargetIndex
} from "../obs/direct-obs-client.js";
import { VisualSignals } from "../control/visual-signals.js";
import { QuantizedKeyArm, quantizeBadge } from "../control/quantized-fade.js";
import {
  DEFAULT_OBS_SCENE_TRANSITION_KEY_SETTINGS,
  ObsSceneOperation,
  ObsSceneTransitionKeySettings,
  clampDurationMs,
  normalizeAccent,
  normalizeLabelOverride,
  normalizeQuantizeBeats,
  normalizeQuantizeStart
} from "../types/settings.js";
import { CellRateLimiter } from "../gfx/cell-rate-limiter.js";
import {
  renderDirectKeySvg,
  toSvgDataUri
} from "../gfx/direct-obs-renderer.js";
import { DIAL_HOLD_THRESHOLD_MS } from "./dial-math.js";
import { LocalText, errorLocalText, ownText, wordText } from "../../packages/streamdeck-fadester-shared/src/i18n.js";
import { obsCellReason, pressToOpenObs, pressToOpenReason } from "../obs/press-to-open.js";
import { onLanguageChanged, t, translate } from "../i18n/strings.js";
import { customCaption } from "../obs/preset-captions.js";

interface KeyImageSink {
  setImage(image: string): Promise<void>;
  showAlert(): Promise<void>;
  /** Saves the key's settings when the plugin itself changes them (a rename in OBS followed, a UUID recorded). */
  saveSettings?(settings: ObsSceneTransitionKeySettings): Promise<void>;
}

function normalizeOperation(raw: unknown): ObsSceneOperation {
  return raw === "preview" || raw === "cut" || raw === "transition"
    ? raw
    : DEFAULT_OBS_SCENE_TRANSITION_KEY_SETTINGS.operation;
}

function targetLabel(target: string): string {
  if (target === DIRECT_SCENE_CURRENT_PREVIEW) {
    return t("sceneTargetTakePreview");
  }
  if (target === DIRECT_SCENE_NEXT) {
    return t("sceneTargetNext");
  }
  if (target === DIRECT_SCENE_PREVIOUS) {
    return t("sceneTargetPrevious");
  }
  if (target === DIRECT_SCENE_RANDOM) return t("sceneTargetRandom");
  const automatic = automaticSceneTargetLabel(target);
  if (automatic) return automatic;
  return target;
}

/** Repair only the untouched placeholders shipped in earlier layouts.
 * Explicit scene names and custom labels always keep their existing binding. */
export function migrateScenePresetSettings(
  raw: ObsSceneTransitionKeySettings
): ObsSceneTransitionKeySettings {
  if (raw.presetBindingsVersion === 1) return raw;
  const match = /^Scene\s*([A-D1-4])$/i.exec(String(raw.labelOverride ?? "").trim());
  if (!match) return raw;
  if (typeof raw.sceneTarget === "string" && raw.sceneTarget.trim()) {
    return { ...raw, presetBindingsVersion: 1 };
  }
  const value = match[1].toUpperCase();
  const index = /[1-4]/.test(value) ? Number(value) - 1 : value.charCodeAt(0) - 65;
  return { ...raw, sceneTarget: `__scene_index_${index}__`, presetBindingsVersion: 1 };
}

export class ObsSceneTransitionKeyInstanceController {
  private settings: Required<ObsSceneTransitionKeySettings>;
  /** The settings as saved, which a followed rename updates and saves again. */
  private raw: ObsSceneTransitionKeySettings;
  private visible = false;
  /** Unsubscribes this control from language changes (PLAN.md 11.1). */
  private offLanguage: () => void = () => {};
  private lastError: LocalText | null = null;
  private readonly rateLimiter: CellRateLimiter<string>;
  private readonly arm: QuantizedKeyArm;
  private readonly clock: () => number;
  /** The scenes as they were when `lastError` was set: the reason stays until they change, or the next press. */
  private lastErrorScenes = "";
  private readonly onStatusChanged = (): void => {
    if (!this.client.isConnected()) {
      this.arm.cancelSilently();
    }
    this.lastError = null;
    this.renderNow();
  };
  private readonly onStateChanged = (): void => {
    if (!this.client.isConnected()) {
      this.arm.cancelSilently();
    }
    // A volume change, a T-bar move or another scene event says nothing about why this press failed: the reason stays
    // on the key until what refused it may have gone (the scene list, Program, Preview or Studio Mode changed).
    this.followBinding();
    if (this.lastError !== null && this.sceneSignature() !== this.lastErrorScenes) this.lastError = null;
    this.renderNow();
  };

  /** Keeps a scene chosen by name through a rename in OBS, by its UUID (name-binding.ts); placeholders are left alone. */
  private followBinding(): void {
    const next = this.client.followBinding?.("scene", this.settings.sceneTarget, this.settings.sceneUuid);
    if (!next) return;
    this.settings = { ...this.settings, sceneTarget: next.name, sceneUuid: next.uuid };
    this.raw = { ...this.raw, sceneTarget: next.name, sceneUuid: next.uuid };
    void this.sink.saveSettings?.(this.raw)?.catch(() => {}); // the action's sink logs a failed save
  }

  private sceneSignature(): string {
    const catalog = this.client.getCatalog();
    return JSON.stringify([catalog.studioMode, catalog.currentProgramScene, catalog.currentPreviewScene, catalog.scenes]);
  }

  public constructor(
    private readonly client: DirectObsClient,
    private readonly sink: KeyImageSink,
    initialSettings?: ObsSceneTransitionKeySettings,
    rateLimitMs = 100,
    signals?: VisualSignals,
    holdMs: number = DIAL_HOLD_THRESHOLD_MS,
    clock: () => number = Date.now
  ) {
    this.clock = clock;
    this.settings = this.mergeSettings(initialSettings);
    this.raw = initialSettings ?? {};
    this.rateLimiter = new CellRateLimiter<string>(async (svg) => {
      await this.sink.setImage(toSvgDataUri(svg));
    }, rateLimitMs, clock);
    this.arm = new QuantizedKeyArm(signals, () => this.renderNow(), holdMs, clock);
  }

  public appear(settings?: ObsSceneTransitionKeySettings): void {
    if (settings) {
      this.settings = this.mergeSettings(settings);
      this.raw = settings;
    }
    this.visible = true;
    this.offLanguage();
    this.offLanguage = onLanguageChanged(() => this.renderNow());
    this.client.on("statusChanged", this.onStatusChanged);
    this.client.on("directStateChanged", this.onStateChanged);
    this.followBinding();
    this.renderNow();
  }

  public disappear(): void {
    this.visible = false;
    this.offLanguage();
    this.offLanguage = () => {};
    this.arm.dispose();
    this.rateLimiter.dispose();
    this.client.off("statusChanged", this.onStatusChanged);
    this.client.off("directStateChanged", this.onStateChanged);
  }

  public updateSettings(settings: ObsSceneTransitionKeySettings): void {
    const prev = this.settings;
    this.settings = this.mergeSettings(settings);
    this.raw = settings;
    this.followBinding();
    if (
      prev.sceneTarget !== this.settings.sceneTarget ||
      prev.operation !== this.settings.operation ||
      prev.transitionName !== this.settings.transitionName ||
      prev.quantizeBeats !== this.settings.quantizeBeats ||
      prev.quantizeStart !== this.settings.quantizeStart
    ) {
      this.arm.cancelSilently();
    }
    this.lastError = null;
    this.renderNow();
  }

  public async handleKeyDown(now = this.clock()): Promise<void> {
    if (!this.arm.isArmed()) {
      if (!this.settings.sceneTarget) {
        await this.sink.showAlert();
        return;
      }
      if (!this.client.isConnected()) {
        this.client.nudgeReconnect(2000, now);
        await this.sink.showAlert();
        return;
      }
    }

    const canQuantize =
      this.settings.operation === "transition" &&
      this.settings.transitionName !== OBS_TRANSITION_CUT;

    if (!canQuantize) {
      await this.executeSceneAction(undefined);
      return;
    }

    const fallbackMs = this.settings.durationMs > 0 ? this.settings.durationMs : undefined;

    await this.arm.handleKeyDown(
      this.settings.quantizeBeats,
      this.settings.quantizeStart,
      fallbackMs,
      async (effectiveMs) => {
        if (!this.client.isConnected()) return;
        await this.executeSceneAction(effectiveMs);
      },
      now
    );
  }

  public async handleKeyUp(): Promise<void> {
    await this.arm.handleKeyUp();
  }

  /** The key draws OBS's status while OBS is away, so a press may open OBS (press-to-open.ts): a scene is chosen. */
  public takesPartInOpenObs(): boolean {
    return Boolean(this.settings.sceneTarget);
  }

  private async executeSceneAction(transitionDurationMs: number | undefined): Promise<void> {
    try {
      if (transitionDurationMs !== undefined) {
        await this.client.runSceneAction(
          this.settings.sceneTarget,
          this.settings.operation,
          this.settings.transitionName,
          transitionDurationMs
        );
      } else {
        await this.client.runSceneAction(
          this.settings.sceneTarget,
          this.settings.operation,
          this.settings.transitionName
        );
      }
      this.lastError = null;
    } catch (error) {
      this.lastError = errorLocalText(error, ownText("sceneControlFailed"));
      this.lastErrorScenes = this.sceneSignature();
      if (this.visible) await this.sink.showAlert();
    }
    this.renderNow();
  }

  private renderNow(): void {
    if (!this.visible) {
      return;
    }
    const configured = Boolean(this.settings.sceneTarget);
    const target = this.settings.sceneTarget;
    const catalog = this.client.getCatalog();
    const isAutomatic = sceneTargetIndex(target) !== undefined;
    // A shipped caption ("Scene 1", "Next scene") is a default: the key draws the live scene or its role.
    const customLabel = customCaption("scene", this.settings);
    let resolved = "";
    // While OBS isn't running (press-to-open active) the key says so, never an error from before: a press opens
    // OBS then (src/obs/press-to-open.ts). Otherwise, as in 1.5.x, its last error first.
    let reason = (!this.client.isConnected() && pressToOpenReason(this.client.getStatus(), translate)) ||
      wordText(this.lastError, translate) || obsCellReason(this.client.getStatus(), translate);
    const needsStudio = this.settings.operation === "preview" || target === DIRECT_SCENE_CURRENT_PREVIEW;
    if (this.client.isConnected()) {
      if (needsStudio && !catalog.studioMode) reason = t("sceneEnableStudio");
      else if (target !== DIRECT_SCENE_RANDOM) {
        try { resolved = this.client.resolveSceneTarget(target, this.settings.operation === "preview"); }
        catch (error) { reason = wordText(errorLocalText(error, ownText("sceneUnavailable")), translate); }
        if (configured && !resolved && !reason) reason = t("sceneUnavailable");
      }
    }
    const title = customLabel || resolved || targetLabel(target) || t("sceneTitleFallback");
    // A chosen OBS transition keeps its OBS name; only our own words are translated.
    // OBS's own transition, the one selected in OBS now, is named too ("Next · Fade", "Next · Stinger"): a Fade
    // reads as Fade on every product. The general word only stands in while OBS has not said which it is.
    const operation = this.settings.operation === "preview"
      ? t("sceneOpPreview")
      : this.settings.operation === "cut" || this.settings.transitionName === OBS_TRANSITION_CUT
        ? t("sceneOpCut")
        : this.settings.transitionName === OBS_TRANSITION_CURRENT || !this.settings.transitionName
          ? (this.client.isConnected() && catalog.currentTransition) || t("sceneOpTransition")
          : this.settings.transitionName;
    const role = isAutomatic ? t("sceneRoleIndex", { n: sceneTargetIndex(target)! + 1 })
      : target === DIRECT_SCENE_NEXT ? t("sceneRoleNext")
        : target === DIRECT_SCENE_PREVIOUS ? t("sceneRolePrevious")
          : target === DIRECT_SCENE_RANDOM ? t("sceneRoleRandom")
            : target === DIRECT_SCENE_CURRENT_PREVIEW ? t("sceneRoleTake") : "";
    const subtitle = role ? t("sceneSubtitle", { role, operation }) : operation;
    const badge = quantizeBadge(this.arm.getBanner());
    this.rateLimiter.push(
      renderDirectKeySvg({
        connected: this.client.isConnected() && !reason,
        reason,
        title,
        subtitle,
        icon: target === DIRECT_SCENE_RANDOM ? "shuffle"
          : target === DIRECT_SCENE_NEXT ? "next"
            : target === DIRECT_SCENE_PREVIOUS ? "previous"
              : this.settings.operation === "cut" ? "cut"
                : this.settings.operation === "transition" ? "transition" : "scene",
        configured,
        accent: this.settings.accent,
        badge,
        // Which of the deck's scene keys is on air: its scene is on Program, or in Preview in Studio Mode. The key
        // that puts Preview on Program is not marked (its scene is always the one in Preview).
        onAir: !resolved || target === DIRECT_SCENE_CURRENT_PREVIEW ? undefined
          : resolved === catalog.currentProgramScene ? "program"
            : catalog.studioMode && resolved === catalog.currentPreviewScene ? "preview" : undefined
      })
    );
  }

  private mergeSettings(
    raw?: ObsSceneTransitionKeySettings
  ): Required<ObsSceneTransitionKeySettings> {
    const rawMs = Number(raw?.durationMs ?? DEFAULT_OBS_SCENE_TRANSITION_KEY_SETTINGS.durationMs);
    const rounded = Math.round(rawMs);
    const durationMs = Number.isFinite(rounded) && rounded > 0 ? clampDurationMs(rounded) : 0;
    return {
      sceneTarget:
        typeof raw?.sceneTarget === "string" ? raw.sceneTarget.trim() : DEFAULT_OBS_SCENE_TRANSITION_KEY_SETTINGS.sceneTarget,
      sceneUuid: typeof raw?.sceneUuid === "string" ? raw.sceneUuid.trim() : "",
      operation: normalizeOperation(raw?.operation),
      transitionName:
        typeof raw?.transitionName === "string" && raw.transitionName.trim()
          ? raw.transitionName.trim()
          : OBS_TRANSITION_CURRENT,
      durationMs,
      quantizeBeats: normalizeQuantizeBeats(raw?.quantizeBeats),
      quantizeStart: normalizeQuantizeStart(raw?.quantizeStart),
      labelOverride: normalizeLabelOverride(raw?.labelOverride),
      accent: normalizeAccent(raw?.accent)
    };
  }
}

@action({ UUID: "io.github.jbrick2070.fadester-for-obs.scene-transition" })
export class ObsSceneTransitionKeyAction extends SingletonAction<ObsSceneTransitionKeySettings> {
  private readonly instances = new Map<
    string,
    ObsSceneTransitionKeyInstanceController
  >();

  public constructor(
    private readonly client: DirectObsClient,
    private readonly signals?: VisualSignals
  ) {
    super();
  }

  public override async onWillAppear(
    ev: WillAppearEvent<ObsSceneTransitionKeySettings>
  ): Promise<void> {
    if (!ev.action.isKey()) {
      return;
    }
    const key = ev.action;
    const settings = migrateScenePresetSettings(ev.payload.settings);
    // Stream Deck can send willAppear twice for one context: the first controller stops first.
    this.instances.get(key.id)?.disappear();
    const controller = new ObsSceneTransitionKeyInstanceController(
      this.client,
      {
        setImage: (image) => key.setImage(image),
        showAlert: () => key.showAlert(),
        saveSettings: (next) => key.setSettings(next).catch((error: unknown) => logBindingSaveFailure(error))
      },
      settings,
      100,
      this.signals
    );
    this.instances.set(key.id, controller);
    // Saved before the controller appears, which may save once more with the scene's UUID added.
    const saved = settings !== ev.payload.settings ? key.setSettings(settings) : undefined;
    controller.appear(settings);
    await saved;
  }

  public override onWillDisappear(
    ev: WillDisappearEvent<ObsSceneTransitionKeySettings>
  ): void {
    pressToOpenObs.forget(ev.action.id);
    const controller = this.instances.get(ev.action.id);
    if (controller) {
      controller.disappear();
      this.instances.delete(ev.action.id);
    }
  }

  public override onDidReceiveSettings(
    ev: DidReceiveSettingsEvent<ObsSceneTransitionKeySettings>
  ): void {
    this.instances.get(ev.action.id)?.updateSettings(ev.payload.settings);
  }

  public override async onKeyDown(
    ev: KeyDownEvent<ObsSceneTransitionKeySettings>
  ): Promise<void> {
    const controller = this.instances.get(ev.action.id);
    // OBS isn't running: the press opens OBS and does nothing else (press-to-open.ts).
    if (pressToOpenObs.keyDown(ev.action.id, this.client, () => controller?.takesPartInOpenObs() ?? false)) return;
    await controller?.handleKeyDown();
  }

  public override async onKeyUp(
    ev: KeyUpEvent<ObsSceneTransitionKeySettings>
  ): Promise<void> {
    if (pressToOpenObs.keyUp(ev.action.id)) return;
    await this.instances.get(ev.action.id)?.handleKeyUp();
  }
}
