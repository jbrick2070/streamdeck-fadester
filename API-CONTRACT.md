# Fadester API contract (revision 3, 2026-10-28)

The agreement between Midi Fadester (inside OBS) and every surface that controls it: Fadester for OBS
(Stream Deck), scripts, Companion. Midi Fadester implements it as an obs-websocket vendor API; the surfaces
call it. Both sides build to this file; changes go here first.

Vendor name: `midi-fadester`. Transport: obs-websocket 5 `CallVendorRequest` and vendor events.
Values are floats 0.0 to 1.0. Slot ids are stable strings, never display names:
`crossfader`, `fader_1` .. `fader_8`, `master`, `fx_1` .. `fx_8` (18 slots total in `0.4.0+`; 10 slots in `0.3.0`).

## Requests

| requestType | requestData | responseData | Notes |
|---|---|---|---|
| `get_state` | none | `{ version, build: { commit, built_at }, api_version, studio_mode, profile, profile_display_name, profile_tier, device: { name, connected, error }, slots: [slot...] }` | The whole picture in one call. Surfaces call it on connect and after any error. `build` carries the short git commit and build time. `profile` is the active controller profile slug (`apc40mk2`, `apcminimk2`, `midimix`, `nanokontrol2`, `launchcontrolxl`, `generic`), `profile_display_name` is the human-readable desk name, and `profile_tier` is `verified`, `beta`, or `custom`. |
| `set_fader_value` | `{ slot, value, release? }` | `{ slot, value }` | Moves a slot directly through its target mapping. `release: true` on a T-bar explicitly finishes the transition, even if `value` is zero; a zero abort uses `release: false`. Soft takeover does not apply to this call. |
| `nudge_fader` | `{ slot, delta }` | `{ slot, value }` | For endless knobs and dials: adds `delta` (may be negative), clamps to 0..1. |
| `auto_fade` | `{ slot, to, ms }` | `{ slot }` | Timed fade from the current value to `to` over `ms` (50..20000). A new call on the same slot replaces the running one. |
| `set_slot` | `{ slot, enabled?, target_mode?, scene?, source_a?, source_b?, filter_name?, filter_prop?, from_val?, to_val?, bypass_at_zero?, curve?, afv?, cal_min?, cal_max? }` | the updated slot | Same fields as the OBS dialog. Unknown scene, source, filter, or property names — or duplicate `(source_a, filter_name, filter_prop)` writers across any of the 18 slots — return a validation error, never a silent no-op. |
| `load_profile` | `{ name }` | `{ loaded, profile_tier }` | `name`: `apc40mk2` (`verified`), `apcminimk2`, `midimix`, `nanokontrol2`, `launchcontrolxl` (`beta`), or `generic` (`custom`). Profiles for desks without a physical crossfader or master turn those fader slots off (`enabled: false`, `available: false`, `reason: "Not used. Click to set up."`), while `fx_1 .. fx_8` stay `enabled: true` across all 6 profiles so Stream Deck + and WebSocket surfaces always have 8 dedicated FX slots. |
| `get_catalog` | `{ source? }` | Overview (no `source`): `{ scenes: [{ name, layers: [{ name, has_audio, has_internal_opacity, opacity_slot }] }], audio_sources: [{ name, db }], filter_hosts: [{ source, is_scene, filter_count }] }`<br>Source detail (`source` set): `{ source, is_scene, filters: [{ name, type_id, enabled, properties: [{ name, label, type: "float" \| "int", min, max, step, suffix, current }] }] }` | Added in `0.4.0`. Discovers scenes, audio sources, filter-capable sources/scenes, and numeric (`OBS_PROPERTY_FLOAT` / `OBS_PROPERTY_INT`, recursing nested `OBS_PROPERTY_GROUP`s) filter settings without polling or calling `obs_source_properties()` on the video tick. Internal `__midi_fadester_opacity__` filters are excluded from `filters` and `filter_count`, while additive `has_internal_opacity` (`bool`) and `opacity_slot` (`string`, enabled `layer_opacity` slot id or `""`) report internal opacity ownership on each layer entry (`api_version` stays `1`). |
| `reset_fx` | `{ ms? }` | `{ eligible_count, reset_count, queued_unavailable_count, ms }` | Added in `0.4.0` (`Clean / All FX Off`). Resets every enabled `filter_param` slot, in either bank, to `0.0` (`from_val`), instantly (`ms` omitted or `0`) or over a timed ramp (`ms` in `50..20000`). It applies aggregated `bypass_at_zero` ownership. Nonfilter audio, opacity, A/B crossfade and T-bar assignments are untouched, including those in `fx_1..fx_8`. Unavailable eligible slots queue a clean for when availability returns. |
| `presence` | `{ app, version?, ttlMs? }` | `{ ok: true, app, ttlMs, version, tbar?, instance }` (1.7.0: `tbar: 1` when the T-bar requests below are registered; `instance` is made once per OBS run) | Added in Midi Fadester `1.7.0`. A controller app says it is connected to OBS, so the Fadester Desk dock can name it. `app` is exactly `"streamdeck"` (Fadester for OBS in the Stream Deck app), `"opendeck"` (the same plugin in OpenDeck) or `"companion"` (Fadester Companion); `version` is the sender's version (checked, not stored); `ttlMs` is how long the hello counts, clamped to `3000..30000`, `10000` when left out. Fadester for OBS and Fadester Companion send `ttlMs: 20000` every 5 s while connected (nothing on disconnect), ignore the reply, and pause for a minute after obs-websocket answers `600`/`604` (Midi Fadester 1.5.1 or older, or none). A bad request answers `{ ok: false, error, comment, error_code }` with `error_code` `invalid_app`, `invalid_version` or `invalid_parameter`. About the app, not hardware: no device plugged in still says hello. From Midi Fadester `1.7.0` the reply also carries `version`, `tbar: 1` (only when the T-bar requests below are registered) and `instance` (a UUID, one per OBS run); Fadester for OBS reads them once at sign-in (see "T-bar requests"). |
| `tbar_read` | `{ fence? }` | `{ ok: true, tick, max: 1023, epoch, throw, active, cursor }` | Added in Midi Fadester `1.7.0` (with `tbar` in `presence`). OBS's own T-bar slider (`tick` 0..1023), the transition on OBS's output 0 (`active`, `cursor` 0..1) and the throw Midi Fadester has open (`throw`, or `""`). `fence: true` raises the fence counter `epoch` first. See "T-bar requests". |
| `tbar_move` | `{ epoch, throw, from, to }` | `{ ok: true, tick, epoch, throw, active, cursor }` | Added in Midi Fadester `1.7.0`. Moves the slider from `from` (0..1023) to `to` (1..1023, not `from`), only with the current `epoch`. From 0 it opens the throw named `throw` (1..64 characters; the app makes it, a UUID); from above 0 it must name the open throw, or take over one a hand opened when none is open. |
| `tbar_release` | `{ epoch, throw, from, end }` | `{ ok: true, tick, epoch, throw, active, cursor }` | Added in Midi Fadester `1.7.0`. `from` 1..1023, `end` `"take"` or `"cancel"`: puts the slider in that end's zone (1023 or 1) and lets go, in one step on OBS's thread, for the named open throw only. |
| | | | T-bar refusals (`ok: false`, `error_code`), nothing written: `tbar_moved` (+ `actual`), `tbar_no_throw`, `tbar_no_studio_mode`, `tbar_no_slider`, `tbar_busy`, `tbar_no_start`, `tbar_stale`, `tbar_timeout`, `shutting_down`, `missing_parameter`, `invalid_parameter`. `tbar_unconfirmed`, an odd or missing answer: may have been written (callers fence before anything else). Numbers are whole. |

`set_slot.enabled` must be a boolean. An explicit value overrides automatic enablement from a
`target_mode` edit; if absent, target edits enable the slot and other edits preserve its enabled state.
Disabling releases filter ownership and cancels active fades and queued cleans while preserving the
binding. A pure disable remains possible when that filter is missing. Re-enabling validates ownership,
reads the current live filter value, and does not write to the filter merely to enable the slot. Older
builds that ignore this field must not be reported as successfully applying an enabled change.

Filter `from_val` and `to_val` can be sent independently. On an unchanged binding, omitted bounds retain
their current values; on a new binding they default to the property's limits. To select the full range
explicitly, send both catalog limits. `load_profile` replaces all 18 slot configurations with the chosen
profile's defaults; it is not a merge and does not preserve existing channel or FX assignments.

For T-bar zero/abort commands use `release: false`. `release: true` always means finish, even with
`value: 0`; completion returns the T-bar to normalized `value: 0` with `parked: true`. An abort returns
`value: 0` without parking or committing the scene transition. Explicit Finish always uses release.

Slot object (`0.4.0`, backward-compatible superset of `0.3.0`):

```json
{
  "id": "fx_1",
  "name": "FX 1",
  "kind": "crossfader | fader | master | fx",
  "enabled": true,
  "target_mode": "unassigned | tbar | crossfade_ab | layer_opacity | audio_volume | filter_param | mix_master",
  "scene": "",
  "source_a": "Cam 1",
  "source_b": "",
  "filter_name": "Blur",
  "filter_prop": "radius",
  "from_val": 0.0,
  "to_val": 32.0,
  "bypass_at_zero": true,
  "curve": "dip_free | full_center | equal_power | linear | cut",
  "afv": false,
  "value": 0.44,
  "display_value": "14.1 px",
  "cal_min": 0,
  "cal_max": 127,
  "takeover_pending": "none | up | down",
  "parked": false,
  "label": "Cam 1 • Blur • Radius",
  "available": true,
  "reason": ""
}
```

`display_value` (added in `0.4.0`) carries the engine's human-formatted value string (`"14.1 px"`, `"-40%"`,
`"-6.0 dB"`, `"0 (Off)"`, `"42%"`). Surfaces connected to `0.3.0` fall back to `${Math.round(value * 100)}%`
when `display_value` is absent. `target_mode: "mix_master"` drives the whole OBS audio mix through a running whole-mix provider using the `io.github.jbrick2070.fadester.mix.v1` protocol (`client: "midi-fadester"` and `mix_reply`) defined in **Shared whole-mix protocol** below.

### Layer 1, Layer 2, and single-owner layer opacity

- **Layer 1** and **Layer 2** are Fadester Companion's two configured VJ scene items (`layer1Scene` + `layer1Source` and `layer2Scene` + `layer2Source`); both expose blend-mode stepping, and **Layer 2** also exposes Companion's opacity controls (`layer2.opacity.up`, `layer2.opacity.down`).
- **Single-owner opacity rule:** For any source, exactly one writer owns opacity — a Midi Fadester `layer_opacity` slot (which drives Midi Fadester's hidden `__midi_fadester_opacity__` filter) if one exists for that source, otherwise Fadester Companion's `"Fadester opacity"` Color Correction filter (`color_filter_v2` / `color_filter`).
- In `get_catalog` overview replies, each scene layer entry carries additive `has_internal_opacity` (`true` when `__midi_fadester_opacity__` is attached to that source) and `opacity_slot` (the slot `id`, such as `"fx_3"`, of the enabled `layer_opacity` slot targeting that source, or `""` when none is enabled) so surfaces can explain dim layers without exposing `__midi_fadester_opacity__` as an editable user filter.
- When Fadester Companion handles a Layer 2 opacity step and Midi Fadester answers `get_state` with an enabled, available `layer_opacity` slot whose `source_a` and `scene` match Layer 2, Companion drives that slot via `set_fader_value` instead of creating or writing a Color Correction filter; otherwise Companion behaves as before. If a `"Fadester opacity"` filter already exists on that source while Midi Fadester owns Layer 2 opacity, Companion never deletes or modifies the user's filter and reports in its Activity line that the two filters stack.

`parked: true` means the slot just completed a throw or reached a rail and ignores physical MIDI input until
the control leaves that rail by the hysteresis amount; surfaces show it (a dot or "at end") and do not treat
the frozen value as a fault. A deliberate move away from the parked rail can unpark it; repeating the
same parked-rail value is a no-op. `reset_fx` applies only to enabled filter bindings, regardless of park.

`available: false` with a `reason` sentence ("Studio Mode is off", "Filter 'Blur' was removed from 'Cam 1'")
is how a surface learns why a dial does nothing. Surfaces show the reason as text; they never guess.

### T-bar requests (Midi Fadester `1.7.0`)

Positions are whole slider ticks; numbers must be whole. Every T-bar answer, refusals included, carries `epoch`,
`throw`, `active` and `cursor`. A refusal is `{ ok: false, error, comment, error_code }`:

| `error_code` | Meaning | Written? |
|---|---|---|
| `tbar_moved` (+ `actual`) | The slider is not at `from` | no |
| `tbar_no_throw` | No throw of that name is open | no |
| `tbar_no_studio_mode` | Studio Mode is off | no |
| `tbar_no_slider` | Studio Mode is on, the slider was not recognised | no |
| `tbar_busy` | Another transition or a MIDI throw is under way, or OBS is changing collection | no |
| `tbar_no_start` | A first move: Preview and Program are the same, or OBS did not start (undone) | no |
| `tbar_stale` | `epoch` is not the current one | no |
| `tbar_timeout` | OBS's thread did not start the job in 150 ms | no |
| `shutting_down` | OBS is closing | no |
| `missing_parameter`, `invalid_parameter` | Bad parameters | no |
| `tbar_unconfirmed` | The write was started and did not end cleanly | maybe |

How Fadester for OBS (Stream Deck, OpenDeck) uses them:

- **Route, once per connection, before it says "connected":** the `presence` hello (1 s, asked up to 3 times when
  unanswered). `ok` with `tbar` a whole number >= 1 and `instance` 1..64 characters → Midi Fadester's route, after
  a sign-in fence (`tbar_read { fence: true }` answered from OBS's thread, up to 3 tries; or, while every failure so
  far is `tbar_timeout` because OBS's UI thread is busy loading scenes/docks at startup, backing off across
  `[250, 500, 750, 1000, 1250, 1500]` ms for up to 7 attempts, dropping back to no further waits and the 3-attempt cap
  as soon as any non-`tbar_timeout` failure occurs). "No such vendor / request",
  or `ok` without a `tbar` field → today's path (OBS's slider through Windows UI Automation / macOS Accessibility, or
  obs-websocket). Anything else → the T-bar is off for that connection (the dial's settings page says Midi Fadester
  did not answer); that connection still sends the sign-in fence once while signing in (up to 3 times when the hello
  was answered) and, while none is answered from OBS's thread, once a second in the background until one is; once
  one is answered, a write an earlier connection sent that reaches Midi Fadester's door after it is refused. Until then
  nothing is promised about such a write (see the next point); nothing else of the T-bar is sent. (A deliberate
  deviation from design v7, which sends nothing of the T-bar on such a connection: without a fence nothing could ever
  rule out a late write.) The same when a valid hello's three sign-in fences go unanswered (the T-bar is off then too). A silent Midi
  Fadester holds up "connected" by about 4 s (three hellos and one fence, 1 s each).
- **Earlier writes and a new sign-in.** The guarantee: once a connection's sign-in fence is answered from OBS's
  thread, any write an earlier connection sent that reaches Midi Fadester's door after it carries an old epoch and is
  refused (`tbar_stale`). To keep such writes ahead of the fence, Fadester for OBS sends nothing (not even the hello)
  on a new connection to an OBS until 650 ms (`TBAR_SIGN_IN_QUIET_MS`: Midi Fadester's 150 ms start limit, its 300 ms
  answer wait, a margin, and 100 ms more) after the last socket that carried T-bar writes to that OBS (`host:port` it
  signed in to) closed; reconnects normally wait longer anyway. This narrows the window and proves nothing: a job
  that has started may still be running after the 300 ms answer wait, and obs-websocket may still hold a write before
  Midi Fadester's door. The limit: until a fence of the connection is answered, such a write can still land, and then
  the connection's T-bar is off: it writes nothing and never takes that movement for a throw of its own, so it fails
  safe (the slider shows where the earlier gesture put it). The close times are kept per process; across a plugin restart the wait is not enforced.
- **On that route the dial sends only these three requests**: never `SetTBarPosition`, never Studio Mode off. Moves
  and releases wait 700 ms for an answer, reads 1000 ms; one call at a time.
- **A write is confirmed** only by a whole `ok` answer (`tick`, `epoch`, `throw`, `active`, `cursor`, all well formed):
  a move with the tick asked and its throw open under its name; a release with `tick` 0 (OBS parked the slider) and
  that throw no longer open. Any other `ok` is unclear.
- **The settings page** says "Midi Fadester could not move the T-bar." after Midi Fadester itself refuses a step or a
  read (not for a stale fence, "not yours any more", a first move OBS did not start, or another transition running).
  A deliberate addition to design v7's lines.
- **Cancel after a take whose release went unanswered** (and the same for a take after an unanswered cancel): the
  closer's fenced read decides. The throw gone (the release landed): nothing more is sent, what OBS did stands, and the
  log says "a take already sent was finished; Cancel came too late" (or "a cancel already sent was finished; the take
  came too late"). Still open under the dial's name (the release never landed): the new gesture is honoured. A Cancel
  is never answered with a take release, nor a take with a cancel. (Design 4.5 would keep the sent release's end; this
  follows the owner's decision to fail safe.)
- **A throw a hand opened** (no name in `tbar_read`) gets its record only from a move, so before its release the dial
  sends one `tbar_move` toward the release's end (to 1, or to 1023), which takes it over; then the one release.
- **After a reconnect** a remembered throw is taken on only on the same `instance`, with a fenced read that names it
  and a tick the dial put the slider on; one whose release was sent goes to the closer; anything else is left to the
  operator.
- **Answers:** the ten "no" rows wrote nothing; `tbar_moved` / `tbar_no_throw` mean the T-bar is no longer the dial's
  (it lets go); any other refusal drops the step and nothing is sent again by itself (after `tbar_stale` the next
  action reads first). Anything else on a move or release (`tbar_unconfirmed`, an odd reply, no reply, a lost link) is
  unclear: the next thing sent is a fenced read, and the throw is closed only by the closer below.
- **The closer:** a fenced read; tick 0 → nothing to write; otherwise only when `throw` is the name the dial itself
  gave the throw and the tick is one it put the slider on, one `tbar_release` to the end wanted (Cancel → cancel; a
  take → take; an automatic close-out of a throw whose release was sent → that release's end; a step the dial did not
  ask to end → take from 0.5 up, cancel below). Anything else is left to the operator.

## Events (Midi Fadester emits, surfaces subscribe)

| eventType | eventData | When |
|---|---|---|
| `fader_changed` | `{ slot, value, display_value, origin }` | Any slot value change from any origin (`midi`, `ui`, `api`, `auto_fade`, `obs`). `origin: "obs"` is emitted when an operator edits a bound filter setting directly inside OBS Filters UI (arming Soft Takeover for physical MIDI controls while syncing Stream Deck dials immediately). Coalesced to at most 30 per second per slot. |
| `state_changed` | `get_state` response | Slot assignment, filter availability/rename/properties, controller profile, MIDI device, or Studio Mode changed. |

## Errors

Transport-level errors (unknown `vendorName` or `requestType`) use obs-websocket's outer `requestStatus`.
Because `obs-websocket-api.h`'s `obs_websocket_request_callback_function` (`void (*)(obs_data_t *request_data, obs_data_t *response_data, void *priv_data)`) returns `void` and cannot set the outer `requestStatus`, vendor-level validation errors return `{ "error": "<sentence>", "comment": "<sentence>" }` inside `responseData`, with the sentence giving the fix — for example:
`"Slot 'fader_9' does not exist. Valid slots: crossfader, fader_1 .. fader_8, master, fx_1 .. fx_8."`

## Visual Sidechain vendor API (`visual-sidechain`)

Vendor name: `visual-sidechain`. Transport: obs-websocket 5 `CallVendorRequest` and vendor events.

Since **Midi Fadester 0.9.0** this vendor is registered by Midi Fadester, which includes Visual Sidechain; the separate Visual Sidechain plugin (0.8.0 and older) is retired. The vendor name, requests, events and payloads are unchanged, and `version` is Midi Fadester's version. A `visual-sidechain` answer with a version below 0.9.0 while `midi-fadester` reports 0.9.0 or newer is the old plugin loaded first (Midi Fadester then keeps its own copy off); clients should say so rather than ask the user to install anything. obs-websocket answers `600` both for a missing vendor and for a missing vendor request (told apart by the comment); test servers may answer `604` for the latter.
Visual Sidechain owns audio signals, Tape Deck descriptions, and visual safety (Panic / Restore). All requests and events carry `"version": "<semver>"` and `"api_version": 1`; new fields and requests are additive so older surfaces keep working.

### Requests (`visual-sidechain`)

| requestType | requestData | responseData | Notes |
|---|---|---|---|
| `get_signals` | none | `{ success: true, version, api_version: 1, panic, level, sub_bass, bass, mid, high, kick, snare, beat, beat_phase, beat_index, bar_phase, bar_index, spectral_centroid, spectral_flux, estimated_bpm, bpm, bpm_locked, audio_present, beat_confidence, spectrum: [{ band, value }] }` | Snapshot of the primary audio analyzer's normalized `0.0..1.0` envelopes, `estimated_bpm` (`bpm` alias), `bpm_locked` (`bool`, default `false`), 4-beat bar grid (`beat_index` in `0..3`, `bar_phase` in `0.0..1.0`, monotonic `bar_index >= 0`), 32-band spectrum, `audio_present` (`bool`), `beat_confidence` (`0.0..1.0`), and additive `panic` (`bool`). |
| `get_decks` | none | `{ success: true, version, api_version: 1, decks: [...] }` | Read-only snapshot of active Tape Deck Browser Sources as last reported by their pages (`source`, `filter`, `deck_id`, `role`, `state`, `tape`, `speed_percent`, `effective_speed_percent`, `speed_fader`, `tape_pitch`, `playing`, `loop`, `start_seconds`, `linked`, `reported?`). |
| `deck_command` | `{ deck: string, op: "play_pause" \| "cue_to_start" \| "speed_set" \| "speed_step" \| "normal_speed", percent?: number, steps?: number }` | `{ success: true, version, api_version: 1, deck, deck_id, op, playing, speed_percent, effective_speed_percent, speed_fader_live, state }` (`{ success: false, version, api_version: 1, error, comment }` on validation error) | Drives one Tape Deck (`deck` matched by Browser Source `source` name from `get_decks`, preferring the `owner` filter, with `deck_id` accepted as fallback) using the same transport/ladder code paths as the five `tubester_deck.*` hotkeys; commands reach the deck page through the Browser Source's `javascript_event` proc and emit `decks_changed`. |
| `get_safety` | `{}` | `{ success: true, version, api_version: 1, panic: boolean, since_ms: number }` | `since_ms` is the Unix epoch millisecond timestamp when the active Panic started, or `0` when `panic` is `false`. |
| `panic` | `{}` | Same payload as `get_safety` with `panic: true` | Immediately enters Panic (passes through Shader Filters, saves and zeroes strobe/flash/modulation amounts on the UI thread, and preserves the original `since_ms` across repeat Panic presses) and emits `safety_changed`. |
| `restore` | `{}` | `{ success: true, version, api_version: 1, panic: false, since_ms: 0 }` | Immediately clears Panic (restores saved pre-panic amounts on the UI thread) and emits `safety_changed`. |
| `tap_tempo` | `{}` | `{ success: true, version, api_version: 1, bpm, estimated_bpm, bpm_locked, beat, beat_phase, beat_index, bar_phase, bar_index, tap_count }` | Records an operator tap (up to 8 taps; chains reset after `> 2.5 s`, switch bounces `< 0.20 s` are ignored), updates `bpm` (`30.0..300.0`) once at least two taps are in the chain, steps `beat_index` from `0` on a fresh chain, and emits `signals_changed`. Matching frontend hotkey: `visual_sidechain_tap_tempo`. |
| `set_bpm` | `{ bpm: number }` | Same tempo payload as `tap_tempo` (`{ success: false, version, api_version: 1, error, comment }` if `bpm` is missing or outside `30.0..300.0`) | Sets `bpm` (`estimated_bpm`) directly in `30.0..300.0`, clears prior automatic IOI history so older kicks do not pull the tempo back, and emits `signals_changed`. (`set_bpm` takes a numeric argument and has no stateless frontend press hotkey.) |
| `lock_bpm` | `{ locked: boolean }` | Same tempo payload as `tap_tempo` (`{ success: false, version, api_version: 1, error, comment }` if `locked` is missing or not a boolean) | Locks or unlocks tempo (`bpm_locked`). When locked, kicks never change `bpm` and only gently nudge phase within `+/- 0.15` beats of the nearest beat, and the bar clock keeps running across kickless gaps and silence. Matching frontend toggle hotkey: `visual_sidechain_lock_bpm`. |
| `resync_downbeat` | `{}` | Same tempo payload as `tap_tempo` with `beat: 0`, `beat_phase: 0`, `beat_index: 0`, `bar_phase: 0` | Marks this press as beat 1 (`beat_index: 0`, `bar_phase: 0.0`, advancing `bar_index` when resetting from mid-bar so `bar_index` never decreases) and emits `signals_changed`. Matching frontend hotkey: `visual_sidechain_resync_downbeat`. |

### Events (`visual-sidechain`)

| eventType | eventData | When |
|---|---|---|
| `signals_changed` | Same signal fields as `get_signals` (without `success`) | Coalesced to at most 30 per second when any signal moves by more than `1e-3` or `audio_present`, `bpm_locked`, `beat_index`, or `bar_index` changes, and emitted immediately on `tap_tempo`, `set_bpm`, `lock_bpm`, `resync_downbeat`, and their frontend hotkeys. |
| `safety_changed` | `{ version, api_version: 1, panic: boolean, since_ms: number }` | Emitted whenever Panic or Restore is triggered from either a vendor request or the OBS frontend hotkeys (`visual_sidechain_panic` / `visual_sidechain_restore`). |
| `decks_changed` | `{ success: true, version, api_version: 1, decks: [...] }` (same payload as `get_decks`) | Emitted when a Tape Deck's speed (`speed_percent` / `effective_speed_percent` / `speed_fader.live`), playing/link state (`playing`, `state`, `reported.paused`, `reported.ended`, `reported.rate`), or presence/attachment (`role`, filter add/remove/destroy) changes; tick-driven Speed Fader updates coalesce to at most 30 events/s and ordinary playback time progress (`reported.position`) does not emit. |

### Tape Deck control rules

- `deck_command` never silently ignores bad input; every invalid call returns `{ success: false, version, api_version: 1, error: "<sentence>", comment: "<sentence>" }`:
  - Missing or empty `deck`: `"Field 'deck' must name an active Tape Deck source."`
  - Unknown `deck`: `"Tape Deck '<deck>' was not found."`
  - Missing or unsupported `op`: `"Field 'op' must be one of: play_pause, cue_to_start, speed_set, speed_step, normal_speed."`
  - `op: "cue_to_start"` with no usable video file selected on that deck: `"Choose a video file in Tape Deck before cueing to start."`
  - `op: "speed_set"` with missing, non-numeric, or non-finite `percent`: `"Field 'percent' must be a number between 25 and 800."`
  - `op: "speed_set"` with `percent < 25` or `percent > 800`: `"Field 'percent' must be between 25 and 800."`
  - `op: "speed_step"` with missing, non-numeric, non-finite, non-integer, or zero `steps`: `"Field 'steps' must be a non-zero integer."`
- `speed_set` snaps `percent` to integer `1%` (`llround(percent)` in `25..800`), matching the filter Properties integer slider (`obs_properties_add_int_slider(..., 25, 800, 1)`), and returns the applied integer in `speed_percent` (and `effective_speed_percent`, which reflects the bound Midi Fadester Speed Fader while `speed_fader_live` is `true`).
- Rapid `speed_set` calls within one video frame overwrite the pending target speed in place so `deck_video_tick` sends at most one `rate` command (`javascript_event`) for that video frame, further bounded across frames by the 50 ms rate coalescer (`TUB_COALESCE_INTERVAL_NS`).
- `speed_step` steps signed rungs along the 11-rung ladder (`25, 50, 75, 100, 125, 150, 200, 300, 400, 600, 800`), clamping at `25` and `800`. `normal_speed` sets `speed_percent` to `100` (`100% (1x)`).
- `play_pause` flips `playing`, or cues to `start_seconds` and plays again when the current tape has ended (`ended: true`), matching `tubester_deck.play_pause`.
- Tape Decks remain outside Visual Sidechain's Panic and Restore (`panic` and `restore` leave Tape Deck playback and speed untouched).
- Surfaces read initial deck state with `get_decks` on connect, subscribe to `decks_changed` (no polling loops), and cap cell redraws inside the 10 redraws/s limit.

### Silence hold, tempo lock, and beat confidence rules

- Before the first above-gate audio frame, or after `2.0 s` of continuous silence (below the noise gate) or audio starvation (`> 50 ms` with no audio callbacks, `VS_STARVATION_SEC`), Visual Sidechain sets `audio_present: false` and reports `beat_confidence: 0.0`.
- When `bpm_locked` is `false` (default), the `2.0 s` silence hold also freezes `beat` (`beat_phase`), `bar_phase`, and `beat_index` at `0` while `estimated_bpm` (`bpm`) retains its last/default BPM (`120.0`), so the `1e-3` change gate suppresses further `signals_changed` (and in-process `visual_sidechain_signals`) emissions until above-gate audio returns.
- When `bpm_locked` is `true`, kicks never alter `bpm` (only nudging phase within `+/- 0.15` beats of the grid) and the beat/bar clock (`beat`, `beat_index`, `bar_phase`, `bar_index`) continues advancing smoothly across kickless breakdowns and silent gaps while `audio_present` still honestly reports `false` after `2.0 s` below gate.
- `beat_confidence` (`0.0..1.0`) is computed from inter-onset interval regularity across the eight-interval window and decays when expected beats go missing (for example during a kickless breakdown).

### Safety client compatibility rules

- Clients query `get_safety` on connect, subscribe to `VendorEvent` for `vendorName: "visual-sidechain"` (`eventType: "safety_changed"`), and send `panic` / `restore` over `CallVendorRequest` when Visual Sidechain supports them.
- If `CallVendorRequest` returns obs-websocket status `600` or `604` (Visual Sidechain 0.6.0 without safety requests, or Visual Sidechain not loaded), clients fall back to `TriggerHotkeyByName` (`visual_sidechain_panic` / `visual_sidechain_restore`) and the local latch (`600` on the hotkey reports `"Visual Sidechain missing"`).
- Every Panic press sends unconditionally (no debounce); Restore requires its hold before sending.

## In-process bridge (plugin to plugin, inside OBS)

Plugins in the same OBS do not go through obs-websocket. They use `obs_get_proc_handler()` and
`obs_get_signal_handler()`. One owner per concept: Midi Fadester owns fader/FX slots, Visual Sidechain owns
audio signals. Neither plugin re-exposes the other's data over its own vendor API.

Midi Fadester registers:

| proc or signal | calldata in | calldata out |
|---|---|---|
| proc `midi_fadester_get_slot_value` | `string slot` | `float value`, `bool ok`, `string reason` |
| proc `midi_fadester_set_fader_value` | `string slot`, `float value` | `bool ok`, `string reason` |
| signal `midi_fadester_fader_changed` | `string slot`, `float value`, `string display_value`, `string origin` | (emitted on every change, coalesced like the vendor event) |

Visual Sidechain registers:

| proc or signal | calldata in | calldata out |
|---|---|---|
| proc `visual_sidechain_get_signals` | none | `float level, bass, mid, high, kick, snare, beat_phase, bar_phase, bpm, beat_confidence`, `int beat_index, bar_index`, `bool bpm_locked, audio_present`, `bool ok` |
| signal `visual_sidechain_signals` | none | `float level, bass, mid, high, kick, snare, beat_phase, bar_phase, bpm, beat_confidence`, `int beat_index, bar_index`, `bool bpm_locked, audio_present`, `bool ok`, emitted at most 30 times per second (suppressed after the `2.0 s` silence hold when `bpm_locked` is `false`, or emitted immediately on tempo requests/hotkeys) |

Rules for the bridge:

- The stable slot order is Crossfader, Fader 1–8, Master, then FX 1–8 (indices 0–17). Visual Sidechain's
  saved fader signal IDs remain 200–209 for the original ten slots; FX 1–8 append IDs 210–217.
- Visual Sidechain shader uniforms append `fader_fx_1` through `fader_fx_8`; existing uniform names
  remain unchanged. For a clean-neutral reactivity trim, bind a numeric `slot_N_amount_pct` setting
  with explicit `from_val: 0` and `to_val: 100`; its full property range also permits negative amounts.

- A consumer that finds the proc missing shows "Midi Fadester is not loaded" (or "Visual Sidechain is not
  loaded") in its UI next to the source that needs it, and reads 0. Never silent.
- Prefer the signal to polling. If a consumer polls, it polls once per video tick at most.
- Each side has a headless test with a fake proc handler, and the OBS harness loads both plugins and checks
  one value crossing each way.

## Shared whole-mix protocol (`io.github.jbrick2070.fadester.mix.v1`)

Transport: obs-websocket `BroadcastCustomEvent` (`CustomEvent` on the `General` subscription). Because
in-process native OBS plugins do not receive `BroadcastCustomEvent` callbacks, a request with
`"client": "midi-fadester"` also receives a copy of the reply via `CallVendorRequest`
(`vendorName: "midi-fadester"`, `requestType: "mix_reply"`, `requestData: <reply>`).

### Request envelope (`BroadcastCustomEvent.eventData`)

```json
{
  "namespace": "io.github.jbrick2070.fadester.mix.v1",
  "id": "3f0c6e7e-2b7a-4a1a-9b36-7c3f0c8d2a11",
  "op": "mix.down",
  "sentAtMs": 1794160800000,
  "steps": 2
}
```

| Field | Rule |
| --- | --- |
| `namespace` | Must equal `"io.github.jbrick2070.fadester.mix.v1"`. |
| `id` | Non-empty UUID per request; echoed in the reply. Providers ignore repeated `id`s for 12 s. |
| `op` | `"mix.status"`, `"mix.set"`, `"mix.up"`, `"mix.down"`, `"mix.fadeOut"`, or `"mix.restore"`. |
| `sentAtMs` | Unix milliseconds. Providers drop envelopes older than 10 s or more than 1.5 s in the future. |
| `steps` | `"mix.up"` and `"mix.down"` only: integer `1..32` (default `1`). |
| `db`, `durationMs` | `"mix.set"` only: finite `db` in `-100..0` and integer `durationMs` in `0..10000`. |
| `client` | Optional `"midi-fadester"` receipt selector for the in-process Midi Fadester plugin; external clients must omit it. |

### Reply envelope (`CustomEvent.eventData` and `midi-fadester` `mix_reply`)

```json
{
  "namespace": "io.github.jbrick2070.fadester.mix.v1",
  "id": "3f0c6e7e-2b7a-4a1a-9b36-7c3f0c8d2a11",
  "op": "reply",
  "ok": true,
  "enabled": true,
  "db": -12.0,
  "message": "All mixer inputs: -12.0 dB.",
  "active": true,
  "silent": false,
  "gain": 0.2512,
  "fading": false,
  "targetDb": -12.0,
  "managed": 4,
  "skipped": 0,
  "recovering": false,
  "provider": {
    "id": "8a1c0b9a-4f32-4e7b-9a8d-55b0f4f1c201",
    "name": "Fadester Companion",
    "version": "1.0.0"
  }
}
```

Rules for provider identity and single ownership:

- Every reply includes additive `provider: { id: string, name: string, version: string }`, where `id` is a
  non-empty UUID persisted per provider state directory (`mix-state/provider-id` in Fadester Companion, with an
  in-memory UUID fallback when no writable state folder is configured; each local OBS endpoint also holds an OS
  single-instance mutex/lock: `Global\FadesterMixBridge-<port>` in `tourbox/bridge/Program.cs` and
  `run/mix-<port>.lock` in `tourbox/macos/{bridge,host}/Program.cs`), `name` names the provider program, and
  `version` reports its build version.
- Older providers omit `provider`; clients continue to accept replies without `provider` when no conflicting
  provider has answered the same request.
- Clients pin the first `provider.id` that answers one of their requests. If two distinct providers answer the
  same request `id` (or a different `provider.id` answers an in-flight mutating command), the client latches a
  conflict, refuses to send or apply mix commands, and displays `"Two mix providers are answering"`.
- Recovery without restarting OBS: when an unconflicted provider goes silent (`mix.status` timeout in Stream Deck;
  `NO_REPLY` timeout or `UNAVAILABLE` in Midi Fadester), clients clear their pin so a restarted or replacement
  provider re-pins cleanly. Stream Deck's periodic read-only `mix.status` probe also clears a latched conflict
  (or re-pins a replaced `provider.id`) once a `250 ms` responder window on that probe hears at most one
  provider; in Midi Fadester (which sends no background polling traffic), resetting/reconfiguring the Master slot
  clears a latched conflict. Reconnecting (resetting the session) also clears the pin.

## Rules

- Every request is covered by a headless test on the Midi Fadester side (fake websocket) and by the OBS
  harness driving `set_fader_value`, `get_catalog`, `set_slot`, and `reset_fx` through real obs-websocket.
- If obs-websocket is not loaded, Midi Fadester logs one line at startup and still works from MIDI.
- Version the contract: `get_state.version` is the plugin version; `api_version` stays at `1` across additive
  `0.4.0` fields/requests and only increments on a breaking change.
