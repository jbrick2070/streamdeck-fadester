// SPDX-License-Identifier: GPL-2.0-or-later
/**
 * Once-a-day update check for Fadester for OBS (update-kit/DESIGN.md, REQUIREMENTS.md R-ID-6).
 * Kept free of `@elgato/streamdeck` imports so unit tests run directly in Node without the SDK.
 */
import type { GlobalSettingsStore } from "../settings/global-store.js";
import { updateCheckSetting } from "../types/settings.js";

export const UPDATE_API_URL = "https://api.github.com/repos/jbrick2070/streamdeck-fadester/releases/latest";
export const UPDATE_PAGE_URL = "https://github.com/jbrick2070/streamdeck-fadester/releases/latest";
export const UPDATE_INTERVAL_SECONDS = 86400;
export const UPDATE_REPLY_LIMIT_BYTES = 262144;
export const UPDATE_REQUEST_LIMIT_MS = 15000;
export const UPDATE_RETRY_SECONDS = 3600;

/** Thrown when a request got no HTTP status at all (name lookup, connect, TLS, or timeout). */
export class UpdateNoStatusError extends Error {
  public constructor(message: string) {
    super(message);
    this.name = "UpdateNoStatusError";
  }
}

const RELEASE_VERSION_RE = /^v?(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/;
const MAX_VERSION_PART = 65535;

/** Parses `x.y.z` or `vx.y.z` with three decimal parts (0..65535, no leading zeros); null otherwise. */
export function parseReleaseVersion(text: unknown): [number, number, number] | null {
  if (typeof text !== "string") return null;
  const match = RELEASE_VERSION_RE.exec(text);
  if (!match) return null;
  const a = Number(match[1]);
  const b = Number(match[2]);
  const c = Number(match[3]);
  if (a > MAX_VERSION_PART || b > MAX_VERSION_PART || c > MAX_VERSION_PART) return null;
  return [a, b, c];
}

/** True only when both versions parse and `latest` is strictly greater than `own`. */
export function isNewerRelease(latest: string, own: string): boolean {
  const a = parseReleaseVersion(latest);
  const b = parseReleaseVersion(own);
  if (!a || !b) return false;
  if (a[0] !== b[0]) return a[0] > b[0];
  if (a[1] !== b[1]) return a[1] > b[1];
  return a[2] > b[2];
}

/** Reads `tag_name` from a plain GitHub release object and returns `x.y.z` (no `v`), else null. */
export function releaseTagVersion(reply: unknown): string | null {
  if (typeof reply !== "object" || reply === null || Array.isArray(reply)) return null;
  const parsed = parseReleaseVersion((reply as { tag_name?: unknown }).tag_name);
  return parsed ? `${parsed[0]}.${parsed[1]}.${parsed[2]}` : null;
}

/** True when at least one day has passed since `lastCheck` (or the clock moved backwards, or `lastCheck` is invalid). */
export function updateCheckDue(nowSeconds: number, lastCheck: unknown): boolean {
  const last = typeof lastCheck === "number" && Number.isFinite(lastCheck) ? lastCheck : 0;
  return nowSeconds < last || nowSeconds - last >= UPDATE_INTERVAL_SECONDS;
}

export type UpdateFetch = (url: string, init: RequestInit) => Promise<Response>;

/** Fetches the latest release version (`x.y.z`) from GitHub with no redirects, no cookies, and strict size/time bounds. */
export async function fetchLatestRelease(fetcher: UpdateFetch, ownVersion: string, signal: AbortSignal): Promise<string> {
  signal.throwIfAborted();
  let response: Response;
  try {
    response = await fetcher(UPDATE_API_URL, {
      method: "GET",
      redirect: "manual",
      headers: {
        "User-Agent": "streamdeck-fadester/" + (ownVersion || "0.0.0"),
        Accept: "application/vnd.github+json"
      },
      signal: AbortSignal.any([signal, AbortSignal.timeout(UPDATE_REQUEST_LIMIT_MS)])
    });
  } catch (error) {
    throw new UpdateNoStatusError(String(error));
  }
  if (response.status !== 200) {
    await response.body?.cancel().catch(() => undefined);
    throw new Error("HTTP " + response.status);
  }

  const contentLength = response.headers.get("content-length");
  if (contentLength !== null && /^\d+$/.test(contentLength) && Number(contentLength) > UPDATE_REPLY_LIMIT_BYTES) {
    await response.body?.cancel().catch(() => undefined);
    throw new Error("reply too large");
  }
  if (!response.body) throw new Error("no body");

  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    if (value) {
      total += value.byteLength;
      if (total > UPDATE_REPLY_LIMIT_BYTES) {
        await reader.cancel().catch(() => undefined);
        throw new Error("reply too large");
      }
      chunks.push(value);
    }
  }

  const merged = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    merged.set(chunk, offset);
    offset += chunk.byteLength;
  }
  const text = new TextDecoder("utf-8").decode(merged);
  const parsed: unknown = JSON.parse(text);
  const version = releaseTagVersion(parsed);
  if (version === null) throw new Error("no version in the reply");
  return version;
}

export interface UpdatePageState {
  enabled: boolean;
  latest: string;
}

export interface UpdateCheckerOptions {
  store: Pick<GlobalSettingsStore, "patch" | "snapshot" | "isKnown">;
  ownVersion(): string;
  fetchLatest(signal: AbortSignal): Promise<string>;
  nowSeconds(): number;
  changed(): void;
  log(message: string): void;
}

export class UpdateChecker {
  private updateRequest: AbortController | null = null;
  private readonly activeRuns = new Set<Promise<void>>();
  private toggleSeq = 0;
  private pendingOff: number | null = null;

  public constructor(private readonly options: UpdateCheckerOptions) {}

  public maybeCheck(): void {
    if (!this.options.store.isKnown()) return;
    if (this.pendingOff !== null) return;
    const snapshot = this.options.store.snapshot();
    if (!updateCheckSetting(snapshot)) return;
    if (this.updateRequest !== null) return;
    const now = this.options.nowSeconds();
    if (!updateCheckDue(now, snapshot.updateLastCheck)) return;

    const controller = new AbortController();
    this.updateRequest = controller;

    const run = (async () => {
      try {
        try {
          await this.options.store.patch({ updateLastCheck: now });
        } catch {
          // A refused write is held by the store; carry on.
        }
        if (controller.signal.aborted) return;

        const latest = await this.options.fetchLatest(controller.signal);
        if (controller.signal.aborted) return;
        const current = this.options.store.snapshot();
        if (!updateCheckSetting(current)) return;
        if (latest !== current.updateLatestSeen) {
          try {
            await this.options.store.patch({ updateLatestSeen: latest });
          } catch {
            // A refused write is held by the store.
          }
        }
        this.options.changed();
      } catch (error) {
        if (!controller.signal.aborted) {
          const message = error instanceof Error ? error.message : String(error);
          this.options.log("update check failed: " + message);
          if (error instanceof UpdateNoStatusError) {
            try {
              await this.options.store.patch({
                updateLastCheck: now - UPDATE_INTERVAL_SECONDS + UPDATE_RETRY_SECONDS
              });
            } catch {
              // A refused write is held by the store.
            }
          }
        }
      } finally {
        if (this.updateRequest === controller) this.updateRequest = null;
      }
    })();

    this.activeRuns.add(run);
    void run.finally(() => {
      this.activeRuns.delete(run);
    });
  }

  public async idle(): Promise<void> {
    while (this.activeRuns.size > 0) {
      await Promise.all([...this.activeRuns]);
    }
  }

  public pageState(): UpdatePageState {
    const snapshot = this.options.store.snapshot();
    const enabled = updateCheckSetting(snapshot);
    const seen = snapshot.updateLatestSeen;
    const latest =
      enabled && typeof seen === "string" && isNewerRelease(seen, this.options.ownVersion()) ? seen : "";
    return { enabled, latest };
  }

  public async handleMessage(payload: { event?: string; enabled?: unknown } | undefined): Promise<boolean> {
    if (payload?.event !== "setUpdateCheck") return false;
    if (typeof payload.enabled !== "boolean") {
      this.options.changed();
      return true;
    }
    const seq = ++this.toggleSeq;
    if (!payload.enabled) {
      this.pendingOff = seq;
      if (this.updateRequest !== null) {
        const current = this.updateRequest;
        this.updateRequest = null;
        current.abort();
      }
    } else {
      this.pendingOff = null;
    }
    try {
      await this.options.store.patch({ updateCheck: payload.enabled });
    } catch {
      this.options.log("update setting not saved");
    } finally {
      if (this.pendingOff === seq) this.pendingOff = null;
    }
    this.options.changed();
    if (payload.enabled) {
      this.maybeCheck();
    }
    return true;
  }
}
