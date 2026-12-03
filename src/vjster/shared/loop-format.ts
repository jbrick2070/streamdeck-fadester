// SPDX-License-Identifier: GPL-2.0-or-later
// Formats loop timestamps (`0:00`, `1:12`, `1:02:03`) shared by the Stream Deck
// keys and the Chrome Side Panel.

export function formatLoopTime(seconds: number): string {
  const whole = Math.max(0, Math.floor(Number.isFinite(seconds) ? seconds : 0));
  const h = Math.floor(whole / 3600);
  const m = Math.floor((whole % 3600) / 60);
  const s = whole % 60;
  const pad = (n: number): string => (n < 10 ? `0${n}` : String(n));
  return h > 0 ? `${h}:${pad(m)}:${pad(s)}` : `${m}:${pad(s)}`;
}

export function formatLoopRange(a: number, b: number): string {
  return `${formatLoopTime(a)}–${formatLoopTime(b)}`;
}
