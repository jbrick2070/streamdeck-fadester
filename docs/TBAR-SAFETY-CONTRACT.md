# Fadester Suite — T-Bar Safety Contract

Status: **Contract v1 (`P0-5`, owner decisions `DEC-1`–`DEC-4` applied)** — shared across **Fadester for OBS** (`streamdeck-fadester`), **Fadester Companion** (`streamdeck-fadester/tourbox`), and **Midi Fadester** (`midi-fadester`).

Machine-readable vectors: [`tests/vectors/tbar-safety.json`](../tests/vectors/tbar-safety.json) (byte-identical copy in `midi-fadester/tests/vectors/tbar-safety.json`).

---

## 1. Purpose and Non-Negotiable Guarantee

OBS Studio 33's `obs-websocket` `SetTBarPosition` updates the preview/program blend cursor, **not** the visible Qt `slider-tbar` (`SliderIgnoreScroll`) widget (`obsproject/obs-studio#11372`). When `SetTBarPosition { release: true }` (or `obs_frontend_release_tbar()`) runs, `OBSBasic::TBarReleased()` reads that Qt slider:

- `tick >= 921` (`~90.03%`) completes the transition to Preview and parks the slider at `0`.
- `tick <= 102` (`~9.97%`) cancels the transition back to the starting Program and parks the slider at `0`.
- `103 <= tick <= 920` leaves the manual transition open and **locks OBS's Transition button**.

Three independent implementations drive OBS 33's T-bar without sharing runtime code:

| Surface | Repository & Files | How it reaches OBS's Qt slider |
|---|---|---|
| **Midi Fadester** (in-process OBS 33 plugin) | `midi-fadester`: `src/core/tbar-logic.{h,c}`, `src/obs/mfd-engine.c` | Finds `slider-tbar` (`QSlider`) on the Qt UI thread and calls `obs_frontend_set_tbar_position` / `obs_frontend_release_tbar`. |
| **Fadester for OBS** (Stream Deck / OpenDeck plugin) | `streamdeck-fadester`: `src/obs/direct-obs-client.ts`, `src/obs/native-tbar.ts`, `src/obs/uia/uia-worker.ts`, `src/obs/ax/ax-worker.ts` | Dedicated worker thread using Windows UI Automation or macOS Accessibility (`AXUIElement`), paired with `obs-websocket` v5 `SetTBarPosition` for release. |
| **Fadester Companion** (TourBox / gamepad / keyboard bridge) | `streamdeck-fadester`: `tourbox/bridge/StudioFader.cs`, `tourbox/bridge/NativeTBar.cs`, `tourbox/native/NativeSlider.cpp`, `tourbox/macos/native/{MacNativeTBar.cs,AXSlider.swift}` | Child helper (`FadesterNativeSlider`) pinned to the PID owning the authenticated loopback WebSocket port, paired with `SetTBarPosition` for release. |

**Primary safety invariant:** OBS's Transition button must never stay locked because a surface helper stalled, timed out, crashed, reconnected, or lost its controller.

---

## 2. Slider Range, Rounding, and Rail Thresholds

All implementations share the constants in `tests/vectors/tbar-safety.json` (`constants`, `tick_vectors`, and `step_vectors`):

| Constant | Value | Meaning |
|---|---:|---|
| `slider_max` | `1023` | Integer range of OBS 33's `slider-tbar` (`0..1023`, `1024` steps). |
| `obs_finish_min_tick` | `921` | Minimum Qt slider tick at which `OBSBasic::TBarReleased()` completes (`1023 - 102`). Implementations write `1023` (`1.0`) to finish and verify read-back `>= 921` before trusting `release: true`. |
| `obs_cancel_max_tick` | `102` | Maximum Qt slider tick at which `OBSBasic::TBarReleased()` cancels (`1024 / 10`). Implementations write `0` (`0.0`) to cancel and verify read-back `<= 102` before trusting `release: true`. |
| `controller_rail_zone` | `0.03` | Normalized rail width, one value for all three hosts: `<= 0.03` is the origin rail; `>= 0.97` is the target rail. Stream Deck: `TBAR_RAIL`. Midi Fadester: `MFD_TBAR_RAIL_ZONE`. Companion: `StudioFader.RailZone` for step inputs, and the gamepad trigger's own `PadTbar.Rest` (`0.03`) and `PadTbar.Full` (`0.97`). |
| `midi_start_deadband` | `0.06` | Analog MIDI start band (`Idle -> Throwing` requires `> 0.06` normal or `< 0.94` reversed) so pot jitter near rest never opens a manual transition. Once `Throwing`, `(0.03, 0.06]` stays `Throwing` and aborts only at `<= 0.03`. |

### Rail rule by input type

The rail zone is applied once, where the input is read. No host snaps the same travel a second time.

1. **Step and rotary inputs** (Stream Deck `nudgeTbar`; Companion `StudioFader.DispatchAsync` for `fader.forward`, `fader.back`, `fader.fineForward` and `fader.fineBack`; both run `step_vectors`):
   - A forward step that lands at `>= 0.97` finishes (take).
   - A backward step from an open throw that lands at `<= 0.03` cancels (back to Program).
   - A backward step at rest (position `0`) is ignored and writes nothing.
   - A forward step from rest never snaps to `0`: fine steps (`0.005`, `0.0125`, `0.02`) open a throw at their own position.
   - Any other step leaves the throw open at the position it landed on.
2. **Absolute inputs** apply the rail where the position is read:
   - Midi Fadester: `tbar-logic` uses the `0.03` rails with the `0.06` start deadband (`midi_start_deadband`).
   - Stream Deck `writeTbarPosition`: a position `>= 0.97` takes.
   - Companion's gamepad trigger: `PadTbar` owns the rail zone (`Rest = 0.03`, `Full = 0.97`). It sends exactly `0` or `1` at the rails and `0.01..0.99` between them. `StudioFader.MoveToAsync` only clamps and never snaps again, because a second snap would clip the trigger's travel twice. The `TriggerTravel` self-test pins the trigger path to the positions Companion produced on `main` before this contract, across its full travel.

### Normalized-to-tick conversion

For any finite normalized position `p` in `[0.0, 1.0]`:

```text
tick = round_half_away_from_zero(p * 1023)
```

Values outside `[0.0, 1.0]` or non-finite values are rejected before any slider write (or clamped at the controller normalization boundary in Midi Fadester before state-machine entry).

---

## 3. Release At Most Once Per Throw

1. **Single release per throw.** A throw that starts from rest and either completes at the target rail or cancels at the origin rail sends `SetTBarPosition { release: true }` (or `obs_frontend_release_tbar()`) **at most once**.
2. **Zero writes while parked.** Repeated ticks or fader overshoot into a rail after completion (`1.0, 1.0, 1.0`) or cancellation (`0.0, 0.0`) emit **zero** slider writes and **zero** release calls until a new throw is armed. For Companion's game-controller trigger the parked state is the controller's own: `PadTbar` sends `1.0` once per pull and nothing on the way back to rest, so `StudioFader.MoveToAsync` treats a repeated `1.0` within 450 ms of a take as a double press (zero writes) and a later `1.0` as a new pull (`tests/vectors/tbar-safety.json` `complete_throw_with_overshoot` runs on a virtual clock).
3. **Never release in `103..920`.** No implementation sends `release: true` expecting completion or cancellation while OBS's Qt slider sits in `103..920`.

---

## 4. Pre-Write Refusal vs Uncertain Write (Never Replay a Write)

Every native-slider or frontend guard outcome falls into exactly one of two classes:

### 4.1 Pre-write refusal (nothing reached OBS)

Examples:
- Helper reports the slider was hidden, off-screen, disabled, out of `[0, 1023]`, owned by another PID, blocked by OS permissions/elevation, or moved by hand before the write (`NativeTbarRefusal` in Stream Deck; `NativeRefusal` in Companion).
- Studio Mode is off or Qt `slider-tbar` is absent (`allow_frontend_calls == false` in Midi Fadester).

**Required handling:**
- Replay **zero** writes (`writes_replayed = 0`).
- Set **no** operator-reset latch (`needs_operator_reset = false`).
- Leave OBS untouched (`transition_left_open = false` when refused from rest; an operator hand-moved slider mid-throw is never overwritten or force-released). Stream Deck may fall back cleanly to its `obs-websocket` / Studio Mode toggle path when refused before a native throw starts.

### 4.2 Uncertain write (write may or may not have landed)

Examples:
- Helper call times out, helper process exits or closes stdout mid-call, or helper reports `write unconfirmed` / `prior write unconfirmed` (`NativeTbarUncertain` / `NativeTbarTimeout` in Stream Deck; `IOException` / `InvalidOperationException` after helper dispatch in Companion).

**Required handling:**
- **Never replay the write** (`writes_replayed = 0`).
- Treat the slider position as unknown until reconciled by reading OBS's cursor and/or native slider (Section 5).

---

## 5. Recovery Ladder on Mid-Throw Helper Failure (`DEC-1`)

When a native helper fails mid-throw (`10%`, `30%`, `49%`, `50%`, `60%`, `90%`, `95%`, or during release confirmation), shipping surfaces follow this recovery ladder:

1. **Freeze input immediately.** Stop movement writes and drop any queued coalesced encoder/trigger steps so stale deltas cannot reopen a closed blend.
2. **Read OBS's transition cursor (`GetCurrentSceneTransitionCursor`).**
   - If `cursor == 0` or `cursor == 1`, OBS has already finished or cancelled the blend. Reconcile Program/Preview scene names if needed, clear throw state, and **do not** toggle Studio Mode (OBS 33 reports `cursor == 1.0` at rest after a completed transition).
3. **Reconcile on the real slider if reachable without replaying uncertain writes.**
   - Stream Deck checks a fresh `read()` when available: near-rail release is unchanged (`tick >= 921` finishes via `SetTBarPosition { position: 1, release: true }`; `tick <= 102` without an explicit take request cancels via `SetTBarPosition { position: 0, release: true }`; otherwise one endpoint move is attempted when reachable). Companion never replays an uncertain native write.
4. **Symmetric half-way automatic closeout if still open (`0 < cursor < 1`).**
   - Both **Windows Companion** (`StudioFader`, `allowAutoCloseout: true` default) and **Stream Deck** (`DirectObsClient.recoverFailedNativeThrow`) close the open manual blend automatically via the **Studio Mode toggle** (`SetStudioModeEnabled(false)` closes OBS's locked manual transition, followed unconditionally by `SetStudioModeEnabled(true)` to restore Studio Mode), applying the same `0.5` rule on the **last known slider position**:
   - **At `>= 0.5` (`0.50`, `0.60`, `0.90`, `0.95`):** finishes to `Preview` (cues the prior `Program` or operator's mid-throw Preview pick into `Preview`; Windows Companion also arms the double-take guard, and repays any lent transition).
   - **Below `0.5` (`0.10`, `0.30`, `0.49`):** restores the starting `Program` (via an immediate `Cut` override once leaving Studio Mode closes OBS's locked blend, when the starting scene is known) and `Preview` (**no Program change remains committed below `0.5`**; Windows Companion also repays any lent transition).
   - **Acceptance:** OBS's Transition button is usable again within **2 seconds** with **zero operator action** (`transition_left_open = false`, `needs_operator_reset = false`).
   - **After `SetStudioModeEnabled(false)`:** Companion assumes OBS 33 then reports the transition cursor at `1` with the slider at `0` and the destination as both Program and Preview, never `0` (so a cancel's close-out cut short there is told from a transition still open at `0`). This is read from OBS 33's behaviour as the code and its fake OBS model it (`tourbox/bridge/StudioFader.cs`, `CloseAtRailAsync`; `tourbox/tests/StudioFaderSelfTests.cs`, `ObsZones`), not measured against a real OBS 33.

### Documented Exception (`macos_host`, `DEC-1`)

The macOS Companion host (`tourbox/macos/host/HostSession.cs`, `allowAutoCloseout: false`) intentionally retains strict no-fallback behavior: on an uncertain native failure mid-throw it disarms (`needsReset = true`, `outcome = "latched_needs_reset"`) without toggling Studio Mode. This sole exception is recorded under `known_exceptions.macos_host` in `tests/vectors/tbar-safety.json`.

---

## 6. Reconnect Policy (`DEC-1`, `DEC-2`)

When an `obs-websocket` session connects or reconnects in Studio Mode:

1. Read `GetCurrentSceneTransitionCursor` twice across a short sampling window (`100..150 ms`).
2. **Moving cursor (`c1 != c2`):** OBS is running a timed transition of its own. **Leave it alone** (`leave_alone`).
3. **Motionless open cursor (`0 < c1 < 1` and `c1 == c2`):** an unattended manual T-bar blend is open in OBS.
   - **Stream Deck (`DirectObsClient`):** when OBS's native slider remains reachable on reconnect, relative rotary encoders adopt the open blend (`adopt_open_throw`, preserving the remembered starting `Program` scene across a reconnect of the same client) so the next dial turn finishes or cancels it cleanly. If Stream Deck had a native slider throw open before the disconnect and native slider control is lost on reconnect (or fails or encounters a non-Fade transition when resuming that throw), `recoverFailedNativeThrow` closes the open blend using the same symmetric `< 0.5` restore `Program/Preview` vs `>= 0.5` finish to `Preview` rule.
   - **Fadester Companion on Windows (`StudioFader.ResumeAsync`):** because triggers are spring-loaded at `0` and hotkeys are stateless, Companion closes a remembered open sweep automatically using the `DEC-1` half-way rule (`finish_to_preview` at `Position >= 0.5`, `cancel_to_program` below `0.5`), **including when OBS was switched to a non-Fade transition (`Cut`, `Stinger`, etc.) across the disconnect**, provided Program and Preview still belong to the sweep.
     - **Across a bridge restart (Windows).** The remembered sweep also outlives the bridge process, through a T-bar journal (`TbarJournal` in `tourbox/bridge/StudioFader.cs`, the file `tbar-<port>.json` beside the mix journals), so a bridge ended at **any instant** (a crash, or ended with the panel by its kill-on-close job) can leave what the next one needs to close a throw that is provably its own. **The journal never causes a write this contract forbids: across a restart it is acted on only when OBS proves the throw is the fader's and still open; otherwise the T-bar is left to the operator with zero writes.**
       - **What is on the disk when.** Before the first slider move of a throw, before every move to a rail (tick `0` or `1023`), and before every `SetTBarPosition { release: true }`, the fader's entry (the throw, the positions its slider may be at including the one the move goes to, and for a release `released: true`) is written through (`FileOptions.WriteThrough`, `Flush(true)`) and atomically replaces the file, tried up to 3 times if the file is held for a moment (a scanner; bounded to about 0.15 s at worst). If it cannot be written, the file is removed (tried as often), so no older entry is left to act on. That is enough for a move (with no journal a fresh bridge writes nothing), but **not for a release**: with no entry saying it was sent, a later bridge's Cancel could release a stalled T-bar a second time, so a release whose entry was not written is not sent, whether or not the old file could be removed. Likewise a move whose entry could be neither written nor removed is not sent (an older entry may still be on the disk). In each case the operator is told and the T-bar is left as it is; the fader does not remember it as sent. The fader's memory is changed only after its entry is saved, and a move is remembered as possibly landed only when it was really sent. When a throw ends (closed, cancelled, or left to the operator), the clearing is written through too. Every other entry (a move between the rails, the state after an action) is written by a background writer that always writes the newest entry and retries a refused write. Every entry is numbered under a small state lock that is never held across disk I/O (so a note between the rails never waits for the disk); all disk I/O is serialized under a second lock, and right before each write (every retry included) the state lock is taken to check that no newer entry is on the disk and that the noting connection has not been left, and right after it to record what the disk holds. So **the newest entry always wins** by any path, and a connection that was left never changes the file (also for an entry of its own still waiting). A clearing that could not be written through (the file held, or refused as its connection left) is written through again at the next action, also on the next connections, until it is. A file held for a moment when it is read is read again (tried as often). The bridge waits for the journal, including a durable write under way, before it lets go of the port's mutex. WriteThrough and the atomic replace cover a process ended at any instant; after a power cut the disk keeps what it kept.
       - **What an entry says.** The throw (Program, Preview, transition), its positions, whether its release was sent, when it was noted, and which OBS (host, port and the listening OBS process: id and start time). The file never names tick `0` for a throw at rest so far (its first move is held at the spot it goes to, and a release from rest has no earlier position); what the fader keeps in memory during the run is unchanged from before the journal.
       - **What the next bridge does.** It reads the journal once, at its first connection. An entry from another OBS (or one whose OBS cannot be told), or older than 3 hours, is never acted on: it is removed, nothing is written, and the operator is told only when OBS's T-bar is part-way (an OBS at rest has nothing to drag). A decision that fails (OBS not answering) leaves the T-bar to the operator too; a T-bar left to the operator is cleared from the journal through to the disk at the next connection's first action. Otherwise it writes nothing of the entry unless OBS **proves** the throw is the fader's and still open: not released, naming no rail (an entry recording a move to tick `0` or `1023` that may or may not have landed is never proved: closing it could replay that move, or turn a cancel into a finish), Studio Mode on, OBS's cursor part-way and **steady** (two reads 150 ms apart), Program and Preview still the throw's, the same transition, and the slider read **exactly** on one of the entry's part-way positions near that cursor. Then, and only then, the throw is closed once from that position by the throw path (`CloseRestoredAsync`: back to Program, or at reconnect a finish at `0.5` and above; at most one release; the helper checks the tick it expects). In every other case — any rail (cursor `0` or `1`, including `0` with the slider at `0` and the destination as both Program and Preview, which an idle OBS can show too), a released throw, a moving cursor, a hand, a slider the helper cannot read, OBS not answering, Studio Mode off — **no release is sent, Studio Mode is not toggled, Program and Preview are not changed**: the entry is dropped, the operator is told, and the T-bar is theirs (no later Cancel of this bridge releases it). The decision is one shot, and the restored throw never becomes an ordinary remembered one: whatever stops the proven close (an entry that cannot be saved, a write refused or cancelled, a stop or reconnect meanwhile, a close that does not end cleanly), before the helper confirms that close's first move, the throw is forgotten and left to the operator the same way, and no failure is recovered in memory (no Studio Mode toggle on a write that may not have been sent). Once the helper confirms that move, the throw is the fader's own: a later failure (a release whose parking check fails) is recovered as for any throw (section 5), a recovery that closes it counts as closed, and a stop or reconnect that cancels the close keeps what it recorded (a released throw stays released in memory and in the journal, so no later bridge releases it again).
       - **Why a lost background entry is safe.** It can only leave the journal one or more moves between the rails behind. Then the slider is not on a position the entry holds (left to the operator), or it is, and it is moved from exactly there towards a rail: a new move, never the repeat of a lost one, because rail moves and releases are never lost.
       - **Not covered.** A Cancel with no throw of the fader's own that releases a T-bar stalled part-way (its slider at `0`) is outside the journal and behaves as in 1.5. A bridge whose journal folder cannot be written when it starts (one probe written and removed, tried a few times) runs without a journal, exactly as in 1.5, and says so once; a failure later in the run keeps the rule above (what an unsaved entry guards is not sent). The rule is conservative on purpose: more cases are left to the operator than strictly need to be, in exchange for never a forbidden write. Without a journal (or with one left to the operator) a fresh bridge cannot tell a T-bar left open from a hand and writes nothing: OBS's Transition button may stay locked until the operator drags the T-bar to an end. A Fade the throw lent is not carried across the restart (OBS keeps the Fade). The macOS host keeps no journal (`known_exceptions.macos_host`).
       - Checked by `StudioFaderSelfTests.FreshStartAsync` (the bridge's and the portable self-tests): proven throws closed (between moves, mid-move); left to the operator with zero writes and a later Cancel writing nothing: kills between a rail move and its release, right after a release (run with a lagging cursor, or taken and not yet run, with and without OBS reporting the rails), right after a first move's entry (an idle OBS), the cursor behind the slider on a rail (then finished by hand), an unreadable slider, the finish rail with the cursor behind, a cursor moving through the throw's position, a hand, OBS at rest, Studio Mode off; a full pull from rest never naming tick `0`; entries that cannot be saved (first move, rail move, rail release: not sent, not remembered as sent); which entries may be acted on (OBS, age); and the journal's ordering, retries, removal and left-connection rules.

### Presence never ends a throw (Fadester Companion)

Fadester Companion's presence hello to Midi Fadester (`tourbox/bridge/Presence.cs`) shares the control connection to `obs-websocket`. It must never end a throw:

- **No hello during a manual throw.** While `StudioFader.ThrowOpen` (a sweep under way, or one OBS may still hold) is true, no hello starts, however late it is; it goes once the throw has closed. The dock's 20 s presence span covers a fade; a throw held open longer lets the dock's line lapse until it closes. This holds on Windows (the bridge) and in both modes of the macOS host `FadesterMacHost` (full and `--mix-only`), the only Companion parts that send presence (Fadester for OBS, the Stream Deck plugin, sends its own from TypeScript) (`ObsTraffic.IsThrowOpen`), so a stalled hello can never disarm the macOS host mid-throw either.
- **Outside a throw**, a hello's write holds the shared send lock for at most `ObsConnection.WriteWaitMs` (1 s); a write still stalled then closes the connection, as a stalled control write would (a frame cut short leaves the socket broken), and the desk's requests waiting behind it fail at once, marked never sent. A hello already being written when a throw opens is never cut short by presence: only the connection's own bounds end it (a control request's 5 s timeout), as for any stalled control write.
- **Timing of the reconnect close-out (Windows).** After a connection is lost mid-throw, the next connection is tried after `RetryMs` (1.2 s; longer after OBS refuses a sign-in), and `StudioFader.ResumeAsync` closes the remembered throw by the half-way rule above before any input is accepted. A throw whose connection dies by a control request's timeout is closed about 5 s + 1.2 s after the stalled write, plus the connection's own set-up.
- Checked by `ObsTransportChecks.PresenceStallDuringThrowAsync` (the Windows bridge's, both macOS programs' and the portable self-tests): real `StudioFader` and `PresenceSender.For` against a fake OBS over a real WebSocket whose write stalls mid-frame.

---

## 7. Physical Controller Disconnect Policy (`DEC-4`)

If a physical MIDI controller disconnects unexpectedly while a manual T-bar throw is open (`MFD_TBAR_THROWING`):

- **Midi Fadester (`DEC-4`):** Aborts the open throw back to Program (`closed_idle`, `transition_left_open = false`) via `mfd_engine_abort_tbar_for_config_change_locked`, clears stale queued MIDI bytes, resets soft-takeover to pickup-waiting at `0.0`, and emits `state_changed`.
- **One abort per disconnect; no automatic resume:** The disconnect latch fires at most once per disconnect and re-arms only when a MIDI device reopens. Reconnecting the controller never resumes a throw automatically; the crossfader must pick up at the origin rail first.

---

## 8. Process Identity and OBS Version Gate (`DEC-3`)

Out-of-process UIA and Accessibility helpers must verify all of the following before touching any UI element:

1. **Supported OS:** `win32` (Windows UI Automation) or `darwin` (macOS Accessibility `AXUIElement`).
2. **Loopback WebSocket endpoint:** host is `127.0.0.1`, `localhost`, `::1`, or `[::1]`.
3. **Exact PID ownership:** the target process PID uniquely owns the listening TCP port of the authenticated `obs-websocket` connection (`GetExtendedTcpTable` on Windows, `lsof` on macOS). Never match by window title or foreground focus.
4. **Widget identity & range:** Qt slider identifier matches OBS 33's T-bar (`slider-tbar` / `SliderIgnoreScroll`), enabled, horizontal, integer range `0..1023`, expected pre-write value, and confirmed readback.
5. **OBS version gate (`DEC-3`):**
   - Both **Stream Deck** and **Fadester Companion** accept any OBS `33.x` (`/^33\.\d+\.\d+(\D|$)/` — e.g. `33.0.0`, `33.0.1`, `33.0.2`, `33.1.0`) while rejecting `< 33` and `>= 34`, keeping runtime slider validation (`AutomationId`, range, expected value, readback) as the real guard.


### The Midi Fadester route (Midi Fadester 1.7.0; Fadester Companion)

With Midi Fadester 1.7.0 in OBS (its `presence` reply carries `tbar` and `instance`), Fadester Companion works the T-bar only through Midi Fadester's three requests, `tbar_read`, `tbar_move` and `tbar_release` (API-CONTRACT.md), and starts no helper; the version gate above applies to the helper's path only. Every guarantee above still holds, carried out inside OBS by Midi Fadester:

- **One way in:** on this route, and on a connection whose sign-in Midi Fadester did not answer (the T-bar off), the Companion never sends `SetTBarPosition` or Studio Mode off.
- **Never replay, fence first:** a move or release that may have landed (no answer, `tbar_unconfirmed`, an odd answer) is uncertain; the next thing sent is a fenced read answered from OBS's thread, which proves nothing older can still act.
- **The throw's name:** the Companion names each throw; Midi Fadester carries out a move from above 0 or a release only for the throw open under that name, and ends the record when anything else touches the slider. The one routine that closes a remembered throw (the closer) releases only under the name the Companion made, from a tick it put the slider on; anything else is the operator's, with nothing written.
- **Release at most once, safely:** a release is saved before it is sent; a refused release is undone on the disk; a released entry not marked as sent-and-unanswered is closed back to Program, never to its end.
- **The same OBS only:** what a connection leaves for the next (a throw, a transition to put back, Studio Mode) is kept only when both connections know the OBS and it is the same run (`host:port/mf:<instance>`, or `host:port/pid@start`).
- **No helper (the Mac App Store edition):** the App Sandbox forbids Accessibility, so that edition of Fadester Companion has no native helper and runs `FadesterMacHost --no-native-tbar`. This route is then its only T-bar: where the helper's path would have been chosen, the T-bar is off instead (`TbarSignIn.WithoutHelper`), with nothing fenced again and nothing written, and the operator is told to install or update Midi Fadester (`VendorTBar.NoHelperLine`). Fade and Cut keep working. Checked by the macOS host's self-tests X6, X6b and X6c.

---

## 9. Resolved Owner Decisions Summary

| ID | Resolution | Status |
|---|---|---|
| **`DEC-1`** | Windows Companion and Stream Deck (`DirectObsClient.recoverFailedNativeThrow`) share symmetric half-way closeout when native slider control is lost mid-throw or across reconnect (`>= 0.5` finishes to Preview, `< 0.5` restores Program/Preview, including reconnect with a non-Fade transition). Experimental `FadesterMacHost` keeps strict no-fallback (`known_exceptions.macos_host`). | **Implemented** |
| **`DEC-2`** | One rail zone for all three hosts: `0.03` (`controller_rail_zone`). Companion step inputs snap directionally at `StudioFader.RailZone` (`>= 0.97` finishes, `<= 0.03` cancels, never to `0` on a forward move from rest); the gamepad trigger keeps its own `PadTbar` `0.03` rails and `MoveToAsync` does not snap. This replaces an earlier `StudioFader.Edge = 0.005` draft that wrongly named `0.005` as the other hosts' rail (it is only Stream Deck's finest dial step). Reconnect closeout is codified per surface control model (`adopt_open_throw` on stateful dials, half-rule closeout on Companion). | **Implemented** |
| **`DEC-3`** | Companion accepts any OBS `33.x` for `obs-websocket` and native T-bar features, matching Stream Deck, with runtime widget checks as the real guard. | **Implemented** |
| **`DEC-4`** | Midi Fadester aborts an open T-bar throw to Program once per unexpected MIDI disconnect using `mfd_engine_abort_tbar_for_config_change_locked`, with no automatic resume on reconnect. | **Implemented** |

---

## 10. Running the Shared Vector Suites

- **Stream Deck (`SD`):** `npx vitest run tests/tbar-safety-vectors.test.ts` (included in `npm test`)
- **Fadester Companion (`tourbox`):** `dotnet run --project tourbox/tests/portable/FadesterCoreChecks.csproj -- --strict-contract`
- **Midi Fadester (`MF`):** `MFD_STRICT_TBAR_CONTRACT=1 ctest --test-dir build_x64 -R "test-tbar-logic|test-vendor-api" --output-on-failure`
