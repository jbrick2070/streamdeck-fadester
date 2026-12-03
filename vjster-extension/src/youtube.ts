// SPDX-License-Identifier: GPL-2.0-or-later
// VJster extension: the YouTube player as a MediaControl. The method names are
// the ones the Phase 1 step 1 probe confirmed on `#movie_player`
// (docs/vjster/PROBE-LOG.md, F-4); the ad markers are V-3, still unconfirmed.
// No DOM types: the element and document are described by the few members
// used, so this file is tested in Node.

import type { MediaControl } from "./adapter-core.js";

/** The part of a video element the YouTube control reads and writes. */
export interface RateElement {
  playbackRate: number;
  currentTime?: number;
  readonly duration?: number;
  readonly ended?: boolean;
  loop?: boolean;
  readonly seekable?: { readonly length: number; end(index: number): number };
}

/** The part of YouTube's player element the adapter uses. */
export interface YouTubePlayerElement {
  readonly classList: { contains(name: string): boolean };
  querySelector(selector: "video"): RateElement | null;
  getAvailablePlaybackRates(): number[];
  getPlaybackRate(): number;
  setPlaybackRate(rate: number): void;
  getAvailableQualityLevels(): string[];
  getPlaybackQuality(): string;
  getPreferredQuality(): string;
  setPlaybackQualityRange(min: string, max?: string): void;
  getPlayerState(): number;
  getVideoData(): { title?: unknown; video_id?: unknown; isLive?: unknown };
  playVideo(): void;
  pauseVideo(): void;
  getCurrentTime?(): number;
  getDuration?(): number;
  seekTo?(seconds: number, allowSeekAhead?: boolean): void;
}

/** Without these the page has no usable YouTube player. */
export const CORE_METHODS = ["getAvailablePlaybackRates", "getPlaybackRate", "setPlaybackRate", "getPlayerState", "getVideoData", "playVideo", "pauseVideo"] as const;
/** Without these only quality control is lost; speed and play/pause stay (R-QLT-2). */
export const QUALITY_METHODS = ["getAvailableQualityLevels", "getPlaybackQuality", "getPreferredQuality", "setPlaybackQualityRange"] as const;

const hasAll = (el: Record<string, unknown>, names: readonly string[]): boolean => names.every((name) => typeof el[name] === "function");

/** Hosts where the YouTube adapter applies (D-4). */
export function isYouTubeHost(hostname: string): boolean {
  return hostname === "youtube.com" || hostname.endsWith(".youtube.com");
}

/** The player element when it exposes the core methods, else null. */
export function findYouTubePlayer(doc: { getElementById(id: string): unknown }): YouTubePlayerElement | null {
  const el = doc.getElementById("movie_player") as unknown as Record<string, unknown> | null;
  if (!el || !hasAll(el, CORE_METHODS)) return null;
  return el as unknown as YouTubePlayerElement;
}

/** The player also offers the quality methods the probe found (F-4). */
export function hasQualityApi(player: YouTubePlayerElement): boolean {
  return hasAll(player as unknown as Record<string, unknown>, QUALITY_METHODS);
}

/** YouTube's states: 0 ended, 1 playing, 3 buffering (still meant to play). */
const ENDED_STATE = 0;
const PLAYING_STATES = new Set([1, 3]);

function hasSeekableRange(el: RateElement | null): boolean {
  if (!el || el.seekable === undefined) return true;
  return el.seekable.length > 0 && el.seekable.end(el.seekable.length - 1) > 0;
}

export function youTubeControl(player: YouTubePlayerElement, doc: { querySelector(selector: string): unknown }): MediaControl {
  const video = (): RateElement | null => player.querySelector("video");
  // Asked each time: YouTube may attach the quality methods after the core ones.
  const canQuality = (): boolean => hasQualityApi(player);
  const isAd = (): boolean =>
    player.classList.contains("ad-showing") ||
    player.classList.contains("ad-interrupting") ||
    doc.querySelector(".ytp-ad-player-overlay, .ytp-ad-player-overlay-layout") !== null;
  const duration = (): number | null => {
    const v = video();
    if (v && typeof v.duration === "number" && Number.isFinite(v.duration) && v.duration > 0) return v.duration;
    const d = player.getDuration?.();
    return typeof d === "number" && Number.isFinite(d) && d > 0 ? d : null;
  };
  return {
    kind: "youtube",
    get canQuality() {
      return canQuality();
    },
    get canLoop() {
      if (isAd() || player.getVideoData()?.isLive === true) return false;
      const v = video();
      const canSeek = (v !== null && typeof v.currentTime === "number") || typeof player.seekTo === "function";
      return canSeek && duration() !== null && hasSeekableRange(v);
    },
    mediaIdentity: () => {
      if (isAd()) return { status: "unknown" };
      const vid = player.getVideoData()?.video_id;
      return typeof vid === "string" && vid.length > 0 ? { status: "known", key: vid } : { status: "unknown" };
    },
    elementRate: () => video()?.playbackRate ?? player.getPlaybackRate(),
    availableRates: () => player.getAvailablePlaybackRates(),
    quality: () => (canQuality() ? player.getPlaybackQuality() : null),
    preferredQuality: () => (canQuality() ? player.getPreferredQuality() : null),
    availableQualities: () => (canQuality() ? player.getAvailableQualityLevels() : []),
    title: () => {
      const title = player.getVideoData()?.title;
      return typeof title === "string" ? title : null;
    },
    playing: () => PLAYING_STATES.has(player.getPlayerState()),
    ended: () => video()?.ended === true || player.getPlayerState() === ENDED_STATE,
    adShowing: isAd,
    currentTime: () => {
      const v = video();
      if (v && typeof v.currentTime === "number" && Number.isFinite(v.currentTime) && v.currentTime >= 0) return v.currentTime;
      const t = player.getCurrentTime?.();
      return typeof t === "number" && Number.isFinite(t) && t >= 0 ? t : null;
    },
    duration,
    seekTo: (seconds) => {
      const v = video();
      if (v && typeof v.currentTime === "number") {
        v.currentTime = seconds;
        return;
      }
      if (typeof player.seekTo === "function") {
        player.seekTo(seconds, true);
        return;
      }
      throw new Error("no seek support");
    },
    getNativeLoop: () => video()?.loop === true,
    setNativeLoop: (enabled) => {
      const v = video();
      if (v && typeof v.loop === "boolean") v.loop = enabled;
    },
    setRate: (rate) => player.setPlaybackRate(rate),
    setElementRate: (rate) => {
      const v = video();
      if (!v) throw new Error("no video element");
      v.playbackRate = rate;
    },
    setQuality: (level) => player.setPlaybackQualityRange(level, level),
    setQualityAuto: () => player.setPlaybackQualityRange("auto"),
    play: () => player.playVideo(),
    pause: () => player.pauseVideo()
  };
}
