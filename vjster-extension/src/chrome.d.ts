// SPDX-License-Identifier: GPL-2.0-or-later
// The few Chrome extension APIs VJster uses, declared by hand. The full
// `@types/chrome` would be a new dev dependency in package.json, which carries
// someone else's uncommitted work today (docs/vjster/REQUIREMENTS.md R-STD-3,
// R-HOME-5); these declarations cover only what the code calls.

declare namespace chrome {
  namespace runtime {
    interface MessageSender {
      tab?: { id?: number; windowId: number };
      frameId?: number;
      id?: string;
      url?: string;
    }
    const id: string;
    function getManifest(): { version: string; host_permissions?: string[]; optional_host_permissions?: string[] };
    const lastError: { message?: string } | undefined;
    function sendMessage(message: unknown): Promise<unknown>;
    function getURL(path: string): string;
    function openOptionsPage(): Promise<void>;
    const onMessage: {
      addListener(cb: (message: unknown, sender: MessageSender, sendResponse: (response?: unknown) => void) => boolean | void): void;
      removeListener?(cb: (message: unknown, sender: MessageSender, sendResponse: (response?: unknown) => void) => boolean | void): void;
    };
    const onInstalled: { addListener(cb: (details: { reason: string }) => void): void };
    const onStartup: { addListener(cb: () => void): void };
  }

  namespace action {
    const onClicked: { addListener(cb: () => void): void };
  }

  namespace sidePanel {
    function setPanelBehavior(behavior: { openPanelOnActionClick: boolean }): Promise<void>;
  }

  namespace tabs {
    interface Tab {
      id?: number;
      windowId: number;
      active: boolean;
      /** Present only for tabs on a site the extension has access to. */
      url?: string;
    }
    function query(info: { active?: boolean; windowId?: number; currentWindow?: boolean }): Promise<Tab[]>;
    function sendMessage(tabId: number, message: unknown, options?: { frameId?: number }): Promise<unknown>;
    const onRemoved: { addListener(cb: (tabId: number, info: { windowId: number; isWindowClosing: boolean }) => void): void };
    const onActivated: { addListener(cb: (info: { tabId: number; windowId: number }) => void): void };
    const onAttached: { addListener(cb: (tabId: number, info: { newWindowId: number; newPosition: number }) => void): void };
    const onReplaced: { addListener(cb: (addedTabId: number, removedTabId: number) => void): void };
  }

  namespace windows {
    const WINDOW_ID_NONE: number;
    function getLastFocused(): Promise<{ id?: number; focused: boolean }>;
    const onFocusChanged: { addListener(cb: (windowId: number) => void): void };
  }

  namespace storage {
    interface StorageArea {
      get(keys: string | string[]): Promise<Record<string, unknown>>;
      set(items: Record<string, unknown>): Promise<void>;
    }
    const local: StorageArea;
    const session: StorageArea;
    const onChanged: {
      addListener(cb: (changes: Record<string, { oldValue?: unknown; newValue?: unknown }>, areaName: string) => void): void;
      removeListener(cb: (changes: Record<string, { oldValue?: unknown; newValue?: unknown }>, areaName: string) => void): void;
    };
  }

  namespace alarms {
    function create(name: string, info: { periodInMinutes: number }): Promise<void>;
    const onAlarm: { addListener(cb: (alarm: { name: string }) => void): void };
  }

  namespace permissions {
    function request(p: { origins?: string[] }): Promise<boolean>;
    function contains(p: { origins?: string[] }): Promise<boolean>;
    function remove(p: { origins?: string[] }): Promise<boolean>;
  }

  namespace i18n {
    /** The message in Chrome's language, `$1`... filled from `substitutions`; "" when there is none. */
    function getMessage(messageName: string, substitutions?: string | string[]): string;
    function getUILanguage(): string;
  }

  namespace scripting {
    interface RegisteredContentScript {
      id: string;
      matches?: string[];
      excludeMatches?: string[];
      js?: string[];
      runAt?: "document_start" | "document_end" | "document_idle";
      world?: "ISOLATED" | "MAIN";
      allFrames?: boolean;
      persistAcrossSessions?: boolean;
    }
    function registerContentScripts(scripts: RegisteredContentScript[]): Promise<void>;
    function unregisterContentScripts(filter?: { ids?: string[] }): Promise<void>;
    function getRegisteredContentScripts(filter?: { ids?: string[] }): Promise<RegisteredContentScript[]>;
  }
}
