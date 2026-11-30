// SPDX-License-Identifier: GPL-2.0-or-later
/**
 * The switch "Press a key to open OBS when it isn't running" (press-to-open-obs design v2, section 9): a settings
 * page sends `{ event: "setPressToOpenObs", enabled }`, and it is saved as `pressToOpenObs` through the global
 * settings store's merged queue, never through the connection saver (which keeps only host, port and password).
 * Both page families send it; the coordinator is told, every control is drawn again and every page refilled.
 */
import type { GlobalSettingsStore } from "./global-store.js";

export interface PressToOpenSettingOptions {
  store: Pick<GlobalSettingsStore, "patch">;
  /** The stored value changed: the coordinator looks again, and the controls are drawn again. */
  changed(): void;
  /** Sends both page broadcasts again. */
  broadcast(): void;
  log?(message: string): void;
}

export interface SetPressToOpenMessage {
  [key: string]: unknown;
  event?: string;
  enabled?: unknown;
}

export class PressToOpenSettingController {
  public constructor(private readonly options: PressToOpenSettingOptions) {}

  /** Handles `{ event: "setPressToOpenObs", enabled }`; returns false for any other message. */
  public async handleMessage(payload: SetPressToOpenMessage | undefined): Promise<boolean> {
    if (payload?.event !== "setPressToOpenObs") return false;
    // A page sends only true or false; anything else changes nothing (the page is told what holds).
    if (typeof payload.enabled !== "boolean") {
      this.options.broadcast();
      return true;
    }
    try {
      await this.options.store.patch({ pressToOpenObs: payload.enabled });
    } catch {
      // The store holds the change in memory and writes it with the next save.
      this.options.log?.("press-to-open setting not saved");
    }
    this.options.changed();
    this.options.broadcast();
    return true;
  }
}
