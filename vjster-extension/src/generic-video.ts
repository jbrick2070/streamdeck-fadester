// SPDX-License-Identifier: GPL-2.0-or-later
// VJster extension: any page's HTML video element as a MediaControl
// (docs/vjster/REQUIREMENTS.md R-SPD-4, R-TGT-3). Speed and transport only;
// quality needs a player API (R-QLT-4).

import type { MediaControl } from "./adapter-core.js";
export { chooseVideo, type VideoLike } from "./video-choice.js";

/** The part of a video element the control uses; no DOM types, so it is tested in Node. */
export interface PlayableVideo {
  playbackRate: number;
  currentTime?: number;
  readonly duration?: number;
  loop?: boolean;
  readonly currentSrc?: string;
  readonly src?: string;
  readonly seekable?: { readonly length: number; end(index: number): number };
  readonly paused: boolean;
  readonly ended: boolean;
  play(): Promise<void>;
  pause(): void;
}

/** The page's title, where there is a page. */
const pageTitle = (): string | null => {
  const title = (globalThis as { document?: { title?: unknown } }).document?.title;
  return typeof title === "string" ? title : null;
};

export function videoControl(pick: () => PlayableVideo | null): MediaControl {
  const ids = new WeakMap<object, number>();
  let nextId = 1;
  const objectId = (el: PlayableVideo): number => {
    let id = ids.get(el);
    if (id === undefined) {
      id = nextId++;
      ids.set(el, id);
    }
    return id;
  };
  const v = (): PlayableVideo => {
    const el = pick();
    if (!el) throw new Error("no video element");
    return el;
  };
  const duration = (): number | null => {
    const d = pick()?.duration;
    return typeof d === "number" && Number.isFinite(d) && d > 0 ? d : null;
  };
  return {
    kind: "video",
    canQuality: false,
    get canLoop() {
      const el = pick();
      if (!el || typeof el.currentTime !== "number" || duration() === null) return false;
      if (el.seekable !== undefined && (el.seekable.length === 0 || el.seekable.end(el.seekable.length - 1) <= 0)) return false;
      return true;
    },
    mediaIdentity: () => {
      const el = pick();
      if (!el) return { status: "unknown" };
      const src = typeof el.currentSrc === "string" && el.currentSrc.length > 0 ? el.currentSrc : typeof el.src === "string" ? el.src : "";
      return { status: "known", key: `${objectId(el)}:${src}` };
    },
    elementRate: () => pick()?.playbackRate ?? null,
    availableRates: () => [],
    quality: () => null,
    preferredQuality: () => null,
    availableQualities: () => [],
    title: pageTitle,
    playing: () => {
      const el = pick();
      return el !== null && !el.paused && !el.ended;
    },
    ended: () => pick()?.ended === true,
    adShowing: () => false,
    currentTime: () => {
      const t = pick()?.currentTime;
      return typeof t === "number" && Number.isFinite(t) && t >= 0 ? t : null;
    },
    duration,
    seekTo: (seconds) => {
      const el = v();
      if (typeof el.currentTime !== "number") throw new Error("no seek support");
      el.currentTime = seconds;
    },
    getNativeLoop: () => pick()?.loop === true,
    setNativeLoop: (enabled) => {
      const el = pick();
      if (el && typeof el.loop === "boolean") el.loop = enabled;
    },
    setRate: (rate) => {
      v().playbackRate = rate;
    },
    setElementRate: (rate) => {
      v().playbackRate = rate;
    },
    setQuality: () => {
      throw new Error("no quality control");
    },
    setQualityAuto: () => {
      throw new Error("no quality control");
    },
    play: () => {
      // A page may refuse to play (autoplay rules); the next state report shows it still paused.
      v()
        .play()
        .catch(() => undefined);
    },
    pause: () => v().pause()
  };
}
