// SPDX-License-Identifier: GPL-2.0-or-later
using System.Diagnostics;
using System.Text.Json.Nodes;

namespace Fadester.TourBox;

/// <summary>
/// The native slider helper answered that it wrote nothing: the T-bar was hidden, had been moved, or could not be read.
/// OBS is as it was, so a fader that gets this needs no Cancel before it is used again.
/// </summary>
internal sealed class NativeRefusal(string message) : InvalidOperationException(message);

/// <summary>
/// One relative T-bar for one authenticated OBS connection. Recreate it on reconnect, handing the old one's
/// <see cref="Leave"/> to the new one and running <see cref="ResumeAsync"/> once.
/// </summary>
public sealed class StudioFader
{
    private readonly Func<string, JsonObject?, Task<JsonObject>> rpc;
    private readonly Func<double, double, Task>? nativeMove;
    private readonly SemaphoreSlim serial = new(1);
    private readonly double step;
    internal sealed record Scenes(string Program, string Preview);
    internal sealed record Sweep(Scenes Scenes, string Transition);
    private Sweep? sweep;
    private bool needsReset, supportedVersion;
    // After every Cut the original selection stays owed for a while: OBS may ignore the restore, or apply it and then
    // switch back to Cut once the cut finishes (seen on hardware on 2026-11-09 after a confirmed read-back).
    // A sweep that had to select a Fade (Lent) owes the operator's transition the same way, but its watch starts only
    // when the sweep ends (At is 0 until then) and stops once the transition is back: a Fade picked later is theirs.
    // A cut's watch that the lend replaced (Resume) carries on after it.
    internal sealed record Owed(string Borrowed, string Original, long At, bool Lent = false, Owed? Resume = null);
    private Owed? owed;
    private const double OwedForMs = 30_000;
    /// <summary>
    /// For a host that looks again about 1.5 s after every cut (<see cref="RecheckAsync"/>): a cut that went out returns
    /// at once and its put-back is left to that look, or to the next take, cut, T-bar move or Cancel if one comes first.
    /// OBS drops every selection for about a second after a cut, so putting it back inside the cut held up everything
    /// else the controls were asked to do for that long.
    /// </summary>
    internal bool DeferCutReturn { get; init; }
    /// <summary>The debt in <see cref="owed"/> is a cut's put-back that has not been tried yet (DeferCutReturn).</summary>
    private bool returnDeferred;
    // OBS drops every selection while a transition runs, and it counts one as running well after the picture is done
    // (measured on 33.0.1 with audio buffering at its 960 ms maximum: a Cut about 1.0 s, a 300 ms Fade about 1.3 s), when
    // its T-bar cursor already reads idle. Any selection can follow a transition (a cut pressed just after a take, its
    // put-back, a Fade lent right after a cut), so each keeps being sent for well past that: 120 polls 25 ms apart, 3 s or
    // more. The self-tests shorten SelectPolls where they run the whole wait on purpose.
    internal int SelectPolls { get; init; } = 120;
    /**
     * How long the selection waits of one action may last, however slow OBS answers: the same as the longest transition
     * the Companion sets, once for the action's own selections (the Cut or the Fade it selects; selectSpentMs) and once
     * more for the put-backs that give the operator's transition back (ReturnAsync, RepayAsync; returnSpentMs), so a
     * forward wait that ran out never starves a put-back (Sonnet QA round 9). The put-back allowance is per action, not
     * per put-back: a RepayAsync at the start of an action and the action's own ReturnAsync share it, so a slow repay
     * can leave the return less; a put-back that runs out keeps its debt for the next look (ReturnAsync's catch), which
     * keeps InFlightMs true. Both are counted per action and reset as
     * each action takes the fader's lock; each wait also stops after SelectPolls looks. Past its allowance a wait stops
     * with "OBS did not confirm the transition". SelectBudgetMs is the same number, shortened by the self-tests.
     */
    internal const int SelectWaitMs = 20_000;
    internal int SelectBudgetMs { get; init; } = SelectWaitMs;
    private long selectSpentMs, returnSpentMs;
    // Clockwise always throws towards Preview. OBS parks its handle at the start after every take and the TourBox Dial has
    // no end stop, so a direction that alternated per take read backwards on screen (hand test 2026-11-17). Kept as a field
    // (always 1) so the reconnect memory keeps its shape.
    private readonly int direction = 1;
    private long takeAt;
    /// <summary>How long after a take forward clicks are taken as the overshoot of the same spin (hand test 2026-11-17).</summary>
    internal int SettleMs { get; init; } = 700;
    /// <summary>When a Dial throw last reached its end; a take or cut by button leaves the Dial free at once.</summary>
    private long sweepEndAt;
    /// <summary>A forward Dial click; when it finishes the throw, the clicks that follow are the end of the same spin.</summary>
    private async Task DialForwardAsync(double delta)
    {
        long before = takeAt;
        await MoveAsync(delta, snapToRail: true);
        if (takeAt != before && sweep == null && Position == 0) sweepEndAt = takeAt;
    }
    /// <summary>
    /// Each ignored click starts the pause again, so a spin that keeps going, or a held controller button that repeats,
    /// never runs into the next throw: that waits for the hand to stop.
    /// </summary>
    private string SettlingNote(string action)
    {
        sweepEndAt = Stopwatch.GetTimestamp();
        return $"{ActionNames.Of(action)} ignored: the last throw just finished. Pause a moment, then turn clockwise for the next one.";
    }
    private bool Settling => sweep == null && Position == 0 && sweepEndAt != 0 && Stopwatch.GetElapsedTime(sweepEndAt).TotalMilliseconds < SettleMs;
    private readonly bool allowAutoCloseout;
    /**
     * What OBS may still be holding of a sweep the fader lost track of (an unconfirmed write, a cut-short check, a lost
     * slider whose close-out failed), in one record set in one place each time (Sonnet QA round 13, agy QA round 5):
     * the sweep, where its T-bar is believed to be, whether OBS already accepted its release (then it is never
     * released again, only waited for or closed out), and the target of a write that may still land late (only a
     * slider exactly there is the fader's own; anywhere else it is the operator's). Leave() hands it on whole.
     */
    internal sealed record Held(Sweep Sweep, double Position, bool Released, double? LateTarget);
    private Held? held;
    // Set when a held sweep was forgotten without being closed (the Mac host's Cancel): no stalled release afterwards.
    private bool leftToOperator;
    /** The message for a T-bar the fader leaves to the operator (log and Activity, English like the other bridge lines). */
    internal const string LeftPartWay = "OBS's T-bar was left part-way. Drag it to either end in OBS; Fadester Companion does not touch it.";

    /// <summary>
    /// The suite's one rail zone (controller_rail_zone in tests/vectors/tbar-safety.json, docs/TBAR-SAFETY-CONTRACT.md). It
    /// snaps step inputs only. The game controller's trigger applies the same 0.03 itself (PadTbar.Rest and Full) before it
    /// sends a position, so MoveToAsync must not snap that travel a second time.
    /// </summary>
    public const double RailZone = 0.03;
    public const int SliderMax = 1023;
    public const int ObsFinishMinTick = 921;
    public const int ObsCancelMaxTick = 102;

    /// <summary>
    /// Where a step input lands once the rail zone is applied. A forward step that lands in the target rail finishes, and a
    /// backward step from an open throw that lands in the origin rail cancels. A forward step never lands on 0, so a fine step
    /// from rest opens a throw rather than collapsing back to 0.
    /// </summary>
    internal static double SnapStep(double position, double delta, double raw) =>
        delta > 0 && raw >= 1 - RailZone ? 1 :
        delta < 0 && position > 0 && raw <= RailZone ? 0 :
        raw;

    public static bool IsSupportedObsVersion(string? version) =>
        !string.IsNullOrWhiteSpace(version) &&
        System.Text.RegularExpressions.Regex.IsMatch(version.Trim(), @"^33\.\d+\.\d+(\D|$)");

    public static int ToSliderTick(double normalized)
    {
        if (!double.IsFinite(normalized) || normalized < 0 || normalized > 1) throw new ArgumentOutOfRangeException(nameof(normalized));
        return (int)Math.Round(normalized * SliderMax, MidpointRounding.AwayFromZero);
    }

    public double Position { get; private set; }

    /// <summary>
    /// What a fader leaves for the next connection's fader: a part-thrown sweep, the transition a Cut still owes, and
    /// the dial's direction. The "check OBS" latch and the verified OBS version are not carried: the new connection
    /// reads OBS afresh.
    /// </summary>
    public sealed class Memory
    {
        internal Owed? Owed;
        internal Sweep? Sweep;
        internal double Position;
        /** A sweep whose release OBS accepted but whose close-out failed: never adopted as a throw, never released again. */
        internal Held? Released;
        internal int Direction = 1;
        internal long TakeAt;
    }

    public Memory Leave() => new()
    {
        Owed = owed,
        Sweep = sweep ?? (held is { Released: false } h ? h.Sweep : null),
        Position = sweep != null ? Position : held is { Released: false } p ? p.Position : 0,
        Released = sweep == null && held is { Released: true } ? held : null,
        Direction = direction,
        TakeAt = takeAt
    };

    public StudioFader(Func<string, JsonObject?, Task<JsonObject>> rpc, double step = 0.05,
        Func<double, double, Task>? nativeMove = null, Memory? resume = null, bool allowAutoCloseout = true)
    {
        if (!double.IsFinite(step) || step <= 0 || step > 1) throw new ArgumentOutOfRangeException(nameof(step));
        this.rpc = rpc;
        this.nativeMove = nativeMove;
        this.step = step;
        this.allowAutoCloseout = allowAutoCloseout;
        if (resume == null) return;
        owed = resume.Owed; sweep = resume.Sweep; takeAt = resume.TakeAt;
        Position = sweep != null ? resume.Position : 0;
        held = resume.Released;
    }

    /// <summary>
    /// Run once on a new connection, before any action: a sweep the last connection left part-thrown closes out
    /// automatically (finishing to Preview at &gt;= 0.5, returning to Program below 0.5), and a transition a Cut still
    /// owes goes back at once.
    /// </summary>
    /// <returns>A line for the log, or an empty string when there was nothing to say.</returns>
    public async Task<string> ResumeAsync()
    {
        await serial.WaitAsync(); selectSpentMs = 0; returnSpentMs = 0;
        try
        {
            string said = "";
            // A released sweep from the last connection: waited for and closed out, never adopted or released again.
            if (sweep == null && held is { Released: true } && allowAutoCloseout)
            {
                try { await CloseRememberedCoreAsync(); }
                catch (InvalidOperationException e) { said = "T-bar: " + e.Message; }
            }
            if (sweep != null)
            {
                var carried = sweep;
                double carriedPos = Position;
                double cursor = await ReadCursorAsync();
                bool still = cursor is not (0 or 1);
                if (still)
                {
                    // A cursor that moves is a transition OBS runs itself (someone clicked Transition meanwhile): not ours.
                    await Task.Delay(150);
                    still = await ReadCursorAsync() == cursor;
                }
                if (!still)
                {
                    sweep = null; Position = 0; held = null;
                }
                else if (!allowAutoCloseout)
                {
                    try { await CancelSweepAsync(); said = "T-bar: back to Program after the reconnect."; }
                    catch (InvalidOperationException e)
                    {
                        sweep = null; Position = 0; needsReset = false;
                        said = "T-bar: could not go back to Program after the reconnect. " + e.Message + " Check OBS, then press Cancel.";
                    }
                }
                else
                {
                    bool finish = carriedPos >= 0.5;
                    try
                    {
                        var current = await ReadScenesAsync();
                        bool scenesOurs =
                            (current.Program == carried.Scenes.Program || current.Program == carried.Scenes.Preview) &&
                            current.Preview == carried.Scenes.Preview;
                        if (!scenesOurs)
                            throw new InvalidOperationException("Program or Preview changed. Fader stopped without taking the new target.");

                        bool transitionMatches = Field(await rpc("GetCurrentSceneTransition", null), "transitionUuid") == carried.Transition;
                        bool closed = false;
                        if (transitionMatches)
                        {
                            try
                            {
                                if (finish) await FinishSweepAsync();
                                else await CancelSweepAsync();
                                closed = true;
                            }
                            catch (InvalidOperationException)
                            {
                                sweep = null; Position = 0; needsReset = false;
                            }
                        }
                        if (!closed)
                        {
                            sweep = null; Position = 0; needsReset = false;
                            if (nativeMove != null)
                            {
                                double rail = finish ? 1d : 0d;
                                try
                                {
                                    await nativeMove(carriedPos, rail);
                                    await rpc("SetTBarPosition", new() { ["position"] = rail, ["release"] = true });
                                    await nativeMove(0, 0);
                                }
                                catch (Exception) { }
                            }
                            await CloseSweepOverWebSocketAsync(carried, finish);
                        }
                        held = null;
                        said = finish ? "T-bar: finished Preview after the reconnect." : "T-bar: back to Program after the reconnect.";
                    }
                    catch (InvalidOperationException e)
                    {
                        // Not ours any more, or OBS would not confirm: nothing is replayed on its own. No latch is set,
                        // so one Cancel press is enough to release a T-bar that still sits part-way.
                        sweep = null; Position = 0; needsReset = false; held = null;
                        said = $"T-bar: could not {(finish ? "finish Preview" : "go back to Program")} after the reconnect. {e.Message} Check OBS, then press Cancel.";
                    }
                }
            }
            try { await RepayAsync(); }
            catch (InvalidOperationException e) when (said.Length > 0) { throw new InvalidOperationException(said + " " + e.Message, e); }
            return said;
        }
        finally { serial.Release(); }
    }

    /// <summary>
    /// For a host that writes to OBS only on a fresh command (the Mac host), run once on a new connection instead of
    /// <see cref="ResumeAsync"/>. A sweep the last connection left part-thrown is kept when OBS's T-bar still sits
    /// part-way and does not move: the operator's next Dial turn carries on from there, a Fade or Cut finishes it and
    /// Cancel goes back to Program, each with the usual ownership checks. When OBS's T-bar is at rest, or a transition of
    /// OBS's own is running, the sweep is over and is forgotten. Nothing is written either way.
    /// </summary>
    /// <returns>A line for the log, or an empty string when there was nothing to say.</returns>
    public async Task<string> ResumeWithoutWritingAsync()
    {
        await serial.WaitAsync(); selectSpentMs = 0; returnSpentMs = 0;
        try
        {
            if (sweep == null) return "";
            double cursor = await ReadCursorAsync();
            bool still = cursor is not (0 or 1);
            if (still)
            {
                await Task.Delay(150);
                still = await ReadCursorAsync() == cursor;
            }
            if (still) return "T-bar: still part-way after the reconnect. Turn the Dial to carry on, or press Cancel to go back to Program.";
            sweep = null; Position = 0; held = null;
            return "";
        }
        finally { serial.Release(); }
    }

    public Task CancelAsync() => DispatchAsync("fader.cancel");

    /** A sweep this connection lost track of after an unconfirmed write (Position 0, the sweep remembered for the next connection). */
    public bool HasRememberedSweep => sweep == null && held != null;

    /**
     * The stop's T-bar cancel, decided under the fader's lock (Sonnet QA round 11, finding 6): an open sweep is cancelled
     * back to Program; a sweep the fader lost track of but remembers is closed by the one rule (CloseRememberedCoreAsync); nothing else
     * is written (a T-bar at rest stays untouched, contract section 3).
     */
    public Task CancelOwnedAsync() => CancelOwnedAsync(repay: true);

    /// <param name="repay">Give back a Fade the throw lent, as fader.cancel does (Sonnet QA round 12, finding 4). The
    /// stop path passes false: its settle step does that next (agy QA round 4, finding 4).</param>
    public async Task CancelOwnedAsync(bool repay)
    {
        await serial.WaitAsync(); selectSpentMs = 0; returnSpentMs = 0;
        try
        {
            bool closed = false;
            if (sweep != null && Position > 0) { await CancelSweepAsync(); needsReset = false; closed = true; }
            // A remembered sweep only where an automatic close-out is allowed: the Mac host keeps the latch, and the
            // operator's Cancel decides there (contract section 5, macos_host; agy QA round 4, finding 3).
            else if (sweep == null && held != null && allowAutoCloseout) closed = await CloseRememberedCoreAsync();
            if (closed && repay) await RepayAsync();
        }
        finally { serial.Release(); }
    }

    /**
     * Closes a sweep the fader lost track of but remembers (held), with one rule (Sonnet QA rounds 12 and 13): act only
     * on a T-bar that is part-way and at rest and not under the operator's hand, and only the way the throw path would.
     * - Read OBS's cursor until two reads 150 ms apart agree (at most four reads). Never steady: OBS's own transition or
     *   a hand: left alone (LeftPartWay).
     * - At rest at a rail: nothing is open; the memory and the latch go, and nothing is written (contract section 3).
     * - Released (OBS accepted its release): waited for; then, if still part-way, the slider must be where a release
     *   leaves it (a read-only check that writes nothing), and it is closed out the way RecoverLostNativeThrowAsync
     *   would, finishing at 0.5 and above. Never cancelled or released again.
     * - Otherwise CancelSweepAsync from where the fader left it (the throw path, whose own lost-slider close-out runs
     *   only where a throw's would). If the helper finds the slider exactly at the tick a failed write was going to,
     *   that write landed late and the cancel runs once more from there; anywhere else is the operator's: left alone.
     * Only with allowAutoCloseout (the Mac host keeps the latch for the operator's Cancel). Returns true when nothing of
     * the sweep is open any more; otherwise the memory and the latch stay as they were.
     */
    private async Task<bool> CloseRememberedCoreAsync()
    {
        if (!allowAutoCloseout) return false;
        if (sweep != null || held is not { } h) return true;
        bool wasLatched = needsReset;
        var (steady, cursor) = await SteadyCursorAsync();
        if (!steady) throw new InvalidOperationException(LeftPartWay);
        if (cursor is 0 or 1) { held = null; needsReset = false; return true; }
        if (h.Released)
        {
            bool finish = h.Position >= 0.5;
            try { await WaitForReleaseRestAsync(finish ? h.Sweep.Scenes.Preview : h.Sweep.Scenes.Program); }
            catch (InvalidOperationException) { } // not at rest within its wait: read again below
            (steady, cursor) = await SteadyCursorAsync();
            if (!steady) throw new InvalidOperationException(LeftPartWay);
            if (cursor is 0 or 1) { held = null; needsReset = false; return true; }
            // A release leaves the Qt slider at zero: anywhere else a hand has it (contract section 4.1).
            if (nativeMove != null)
            {
                try { await nativeMove(0, 0); }
                catch (NativeRefusal refused) when (IsOperatorMovedSlider(refused)) { throw new InvalidOperationException(LeftPartWay, refused); }
            }
            await CloseSweepOverWebSocketAsync(h.Sweep, finish);
            held = null; needsReset = false;
            return true;
        }
        Exception? failure = await TryCancelHeld(h, h.Position); // a held sweep that is not released is always held above 0
        if (failure is NativeRefusal refusedLate && IsOperatorMovedSlider(refusedLate) && h.LateTarget is double to &&
            RefusedTick(refusedLate) is int tick && tick == ToSliderTick(to))
            failure = await TryCancelHeld(h, to);
        if (failure == null) { held = null; return true; }
        if (sweep == null && held == null) return true; // closed by the throw path's own close-out
        // Left as it was: what the attempt learnt (a release it got accepted) is kept, else the memory as before; the
        // latch stays (agy QA round 5, findings 1 and 2).
        sweep = null; Position = 0;
        if (held is not { Released: true }) held = h;
        needsReset = wasLatched || needsReset;
        if (failure is NativeRefusal operators && IsOperatorMovedSlider(operators)) throw new InvalidOperationException(LeftPartWay, operators);
        throw failure;
    }

    private async Task<(bool Steady, double Cursor)> SteadyCursorAsync()
    {
        double cursor = await ReadCursorAsync();
        for (int look = 0; look < 3; look++)
        {
            await Task.Delay(150);
            double next = await ReadCursorAsync();
            if (next == cursor) return (true, cursor);
            cursor = next;
        }
        return (false, cursor);
    }

    private async Task<Exception?> TryCancelHeld(Held h, double from)
    {
        sweep = h.Sweep; Position = from; needsReset = false;
        held = h with { Position = from };
        try { await CancelSweepAsync(); return null; }
        catch (Exception e) { return e; }
    }

    /** The slider tick a "T-bar moved; actual N" refusal found (the helper's 0..1023; a value with a point is 0..1). */
    internal static int? RefusedTick(NativeRefusal e)
    {
        var m = System.Text.RegularExpressions.Regex.Match(e.Message, @"actual (\d+(?:\.\d+)?)");
        if (!m.Success || !double.TryParse(m.Groups[1].Value, System.Globalization.NumberStyles.Float, System.Globalization.CultureInfo.InvariantCulture, out double v)) return null;
        return m.Groups[1].Value.Contains('.') ? ToSliderTick(Math.Clamp(v, 0, 1)) : (int)v;
    }

    /// <summary>
    /// Run when a connection ends while OBS is still there: puts back a transition still owed (a lent Fade a failed
    /// sweep left behind, or a cut's), latch or not, so the debt does not end with this fader.
    /// </summary>
    public async Task SettleAsync()
    {
        await serial.WaitAsync(); selectSpentMs = 0; returnSpentMs = 0;
        try { await RepayAsync(); }
        finally { serial.Release(); }
    }

    /// <summary>
    /// Run about 1.5 s after a cut, once OBS has stopped counting the cut as running. OBS can switch back to Cut as a cut
    /// ends, so the operator's transition goes back now, not only with the next take, cut, T-bar move or Cancel.
    /// </summary>
    /// <returns>A line for the log, or an empty string when OBS still had the operator's transition.</returns>
    public async Task<string> RecheckAsync()
    {
        await serial.WaitAsync(); selectSpentMs = 0; returnSpentMs = 0;
        try
        {
            var debt = owed;
            // A put-back that was left to this look is the cut's ordinary end, not news.
            bool planned = returnDeferred;
            return await RepayAsync() && debt != null && !planned ? $"Transition: OBS went back to {debt.Borrowed} after the cut; {debt.Original} is selected again." : "";
        }
        finally { serial.Release(); }
    }

    /// <summary>
    /// Selects a transition the operator chose (transition previous or next). OBS drops a selection while it counts a
    /// transition as running, which lasts past a take or cut, so the request is sent again until OBS shows it, as for
    /// the companion's own selections. The operator's choice ends any transition a cut still owes.
    /// </summary>
    /// <returns>The transition OBS holds afterwards: <paramref name="to"/>, or what OBS kept.</returns>
    public async Task<string> ChooseTransitionAsync(string from, string to)
    {
        await serial.WaitAsync(); selectSpentMs = 0; returnSpentMs = 0;
        try
        {
            try { await SelectTransitionAsync(from, to); }
            catch (InvalidOperationException) { } // what OBS holds is read and reported below
            string held = await ReadTransitionNameAsync();
            if (held == to) owed = null;
            return held;
        }
        finally { serial.Release(); }
    }

    /// <summary>
    /// Moves to an absolute position for a spring-loaded control (the game controller's trigger): 0 cancels, 1 takes, and
    /// anything between is a throw from the current Program towards Preview. Unlike the dial, the turn direction never
    /// swaps after a take: a trigger always pulls from 0 towards 1. The position is only clamped: the trigger's own rails
    /// (PadTbar.Rest and Full) already send an exact 0 or 1, so there is no second rail snap here (see RailZone).
    /// </summary>
    /// <returns>False when the move was ignored as a second take right after a take.</returns>
    public async Task<bool> MoveToAsync(double target)
    {
        if (!double.IsFinite(target)) throw new ArgumentOutOfRangeException(nameof(target));
        target = Math.Clamp(target, 0, 1);
        await serial.WaitAsync(); selectSpentMs = 0; returnSpentMs = 0;
        try
        {
            if (needsReset) throw new InvalidOperationException("The previous transition changed or could not be confirmed. Check OBS and cancel/reset the fader before using it again.");
            await RepayAsync();
            // Like a second Take press: a full pull from rest right after a take must not take straight back.
            if (target == 1 && sweep == null && takeAt != 0 && Stopwatch.GetElapsedTime(takeAt).TotalMilliseconds < 450) return false;
            await MoveAsync(target - Position);
            return true;
        }
        finally { serial.Release(); }
    }

    /// <summary>
    /// The game controller's take moves the T-bar like a hand would when OBS would play a Fade anyway: from where the
    /// T-bar is towards the end while the take is held, end to end in the Fade's Duration (Ms; the controller then drives
    /// <see cref="MoveToAsync"/>). Null means
    /// OBS's own take instead: another transition or a scene override, an OBS version without T-bar support, the same
    /// Preview as Program, a double press, or a fader that needs a Cancel first. The ordinary take then acts or says why.
    /// </summary>
    /// <param name="pressedAt">When the control was pressed (a Stopwatch timestamp), if known; see DispatchAsync.</param>
    public async Task<(double From, int Ms)?> SlidePlanAsync(long pressedAt = 0, int? durationOverrideMs = null)
    {
        await serial.WaitAsync(); selectSpentMs = 0; returnSpentMs = 0;
        try
        {
            if (needsReset || DoublePress(pressedAt) || !await VersionSupportedAsync()) return null;
            // After a cut OBS can be back on Cut: put the operator's Fade back first, as any take does.
            await RepayAsync();
            var transition = await rpc("GetCurrentSceneTransition", null);
            if (Field(transition, "transitionKind") != "fade_transition") return null;
            double ms = Milliseconds(transition["transitionDuration"]);
            if (sweep == null)
            {
                var scenes = await ReadScenesAsync();
                if (scenes.Program == scenes.Preview) return null;
                var sceneOverride = await rpc("GetSceneSceneTransitionOverride", new() { ["sceneUuid"] = scenes.Preview });
                if (sceneOverride["transitionName"]?.GetValue<string>() is { Length: > 0 } name)
                {
                    if (name != Field(transition, "transitionName")) return null;
                    // The same Fade as the Preview scene's override: OBS's own take would run for the override's Duration.
                    if (Milliseconds(sceneOverride["transitionDuration"]) is > 0 and var own) ms = own;
                }
            }
            if (durationOverrideMs is int overrideMs and > 0) ms = Math.Clamp(overrideMs, 50, 20000);
            // A fixed-length transition has no Duration; a Fade always has one.
            if (!double.IsFinite(ms) || ms <= 0) return null;
            // From rest, read the slider once before promising a slide: when the helper cannot reach it (OBS minimised
            // or run as administrator, the T-bar not found) the first move would fail and no take would go out at all.
            // The read writes nothing, so OBS's own take is still the right answer.
            if (sweep == null && nativeMove != null)
            {
                try { await nativeMove(0, 0); }
                catch (Exception e) when (e is not OperationCanceledException) { return null; }
            }
            return (Position, (int)Math.Ceiling(ms));
        }
        finally { serial.Release(); }
    }

    private static double Milliseconds(JsonNode? node) =>
        node is not JsonValue value ? 0 : value.TryGetValue<double>(out var d) ? d : value.TryGetValue<int>(out var i) ? i : 0;

    /// <summary>A second take within 450 ms of the last, or one pressed before the last went out.</summary>
    private bool DoublePress(long pressedAt) =>
        takeAt != 0 && Stopwatch.GetElapsedTime(takeAt, pressedAt != 0 ? pressedAt : Stopwatch.GetTimestamp()).TotalMilliseconds < 450;

    private async Task<bool> VersionSupportedAsync()
    {
        if (!supportedVersion) supportedVersion = IsSupportedObsVersion(Field(await rpc("GetVersion", null), "obsVersion"));
        return supportedVersion;
    }

    /// <param name="pressedAt">When the control was pressed (a Stopwatch timestamp), if known. A take or cut pressed while an
    /// earlier one still waited for OBS is then caught as a double press, though it runs only afterwards.</param>
    /// <param name="durationOverrideMs">Optional one-shot fade duration (50–20000 ms) computed by P1-4 quantized take.</param>
    /// <returns>An empty string, or for a take or cut that sent nothing, the line that says why.</returns>
    public async Task<string> DispatchAsync(string action, long pressedAt = 0, int? durationOverrideMs = null)
    {
        await serial.WaitAsync(); selectSpentMs = 0; returnSpentMs = 0;
        try
        {
            if (action == "fader.cancel")
            {
                if (sweep != null) await CancelSweepAsync();
                // A sweep the fader still holds in memory: closed by the one rule, or left to the operator; a T-bar
                // there is never released by a Cancel (agy QA round 5, finding 2; Sonnet QA round 13, finding 3).
                else if (held != null)
                {
                    if (allowAutoCloseout) await CloseRememberedCoreAsync();
                    // The Mac host: the operator's Cancel clears the latch without a write, as before; a T-bar it may
                    // have left part-way is then never release-written by a later Cancel (leftToOperator).
                    else leftToOperator = true;
                }
                // With the latch set, this press only clears it: an unconfirmed write is never replayed for the operator.
                else if (!needsReset) await ReleaseStalledAsync();
                needsReset = false;
                held = null;
                await RepayAsync();
                return "";
            }
            if (needsReset) throw new InvalidOperationException("The previous transition changed or could not be confirmed. Check OBS and cancel/reset the fader before using it again.");
            await RepayAsync();
            switch (action)
            {
                // With clockwise always towards Preview, a spin that overshoots the end of a throw would start the next one;
                // clicks right after a take are that spin, so the next throw starts after a short pause.
                case "fader.forward": if (Settling) return SettlingNote(action); await DialForwardAsync(direction * step); break;
                case "fader.back": await MoveAsync(-direction * step, snapToRail: true); break;
                case "fader.fineForward": if (Settling) return SettlingNote(action); await DialForwardAsync(direction * step / 4); break;
                case "fader.fineBack": await MoveAsync(-direction * step / 4, snapToRail: true); break;
                case "take": case "take.cut":
                    // A second take within 450 ms of the last is a double press, and so is one pressed before the last
                    // went out (a cut can wait about 1 s for OBS). Measured from the press when it is known.
                    if (DoublePress(pressedAt)) return $"{Named(action)} ignored: a double press, within 0.45 s of the last fade or cut.";
                    sweepEndAt = 0; // a take or cut by button leaves the Dial free at once
                    if (sweep != null) await FinishAndReturnAsync();
                    else if (!await TakeAsync(action == "take.cut", action == "take" ? durationOverrideMs : null))
                        return $"{Named(action)} ignored: Preview is the same scene as Program. Put another scene in Preview first.";
                    break;
                default: throw new ArgumentException("Unknown Studio fader action: " + action, nameof(action));
            }
            return "";
        }
        finally { serial.Release(); }
    }

    /// <summary>The two button actions as people read them in Activity; the ids themselves are protocol names.</summary>
    internal static string Named(string action) => action == "take.cut" ? "Cut" : action == "take" ? "Preview to Program" : action;

    private static string Field(JsonObject value, string key) =>
        value[key]?.GetValue<string>() is { Length: > 0 } text ? text : throw new InvalidOperationException("OBS did not return " + key);

    private async Task<Scenes> ReadScenesAsync()
    {
        if ((await rpc("GetStudioModeEnabled", null))["studioModeEnabled"]?.GetValue<bool>() != true)
            throw new InvalidOperationException("Enable Studio Mode in OBS before using Preview or the T-bar.");
        var list = await rpc("GetSceneList", null);
        return new Scenes(Field(list, "currentProgramSceneUuid"), Field(list, "currentPreviewSceneUuid"));
    }

    private async Task RequireIdleAsync()
    {
        double cursor = await ReadCursorAsync();
        if (cursor is not (0 or 1))
            throw new InvalidOperationException("OBS already has a transition in progress. If the T-bar is stuck part-way, press Cancel.");
    }

    /// <summary>
    /// Cancel with no sweep of our own: a T-bar that sits part-way and does not move was left by an earlier run or a
    /// lost connection, and nothing else here could ever clear it. A transition OBS is running itself moves, and is
    /// left alone. The release returns to the Program the throw started from; it cannot take.
    /// </summary>
    private async Task ReleaseStalledAsync()
    {
        double cursor = await ReadCursorAsync();
        if (cursor is 0 or 1) { leftToOperator = false; return; }
        // A T-bar the fader may have left part-way after a write it could not confirm is the operator's to move: no
        // release is written against it (contract section 3.3; Sonnet QA round 13, finding 3).
        if (leftToOperator) throw new InvalidOperationException(LeftPartWay);
        await Task.Delay(150);
        if (await ReadCursorAsync() != cursor) return;
        await rpc("SetTBarPosition", new() { ["position"] = 0d, ["release"] = true });
        for (int i = 0; i < 12; i++)
        {
            if (await ReadCursorAsync() is 0 or 1) return;
            await Task.Delay(25);
        }
        // OBS only releases at a rail: its own slider is still part-way, and only a hand can move that one safely.
        throw new InvalidOperationException("The T-bar in OBS is part-way and did not release. Drag it to either end in OBS.");
    }

    private async Task<double> ReadCursorAsync() =>
        (await rpc("GetCurrentSceneTransitionCursor", null))["transitionCursor"]?.GetValue<double>()
        ?? throw new InvalidOperationException("OBS did not report its transition cursor.");

    private async Task<string?> SceneOverrideAsync(string scene) =>
        (await rpc("GetSceneSceneTransitionOverride", new() { ["sceneUuid"] = scene }))["transitionName"]?.GetValue<string>();

    private static string OverrideRefusal(string sceneOverride, string fade) =>
        $"The Preview scene has its own transition, {sceneOverride}. Set its transition override to {fade} or none for a manual mix.";

    /// <summary>
    /// The T-bar mixes with a Fade. With anything else selected (the Cut a cut left behind, a Stinger) the first Fade
    /// in OBS's list is selected for this sweep, and the operator's transition is owed back from the moment the sweep
    /// ends. OBS is left untouched when the sweep cannot start.
    /// </summary>
    /// <returns>The selected Fade as OBS reads it back.</returns>
    private async Task<JsonObject> LendFadeAsync(Scenes scenes, string original, string? sceneOverride)
    {
        var list = await rpc("GetSceneTransitionList", null);
        string fade = list["transitions"]?.AsArray().OfType<JsonObject>()
            .Where(tr => (string?)tr["transitionKind"] == "fade_transition").Select(tr => Field(tr, "transitionName")).FirstOrDefault()
            ?? throw new InvalidOperationException($"OBS has {original} selected and no Fade transition for the T-bar to mix with. Add a Fade in OBS's Scene Transitions.");
        if (!string.IsNullOrEmpty(sceneOverride) && sceneOverride != fade)
            throw new InvalidOperationException(OverrideRefusal(sceneOverride, fade));
        var watch = owed is { Lent: false } cut && cut.Original == original ? cut : null; // a cut's watch resumes afterwards
        owed = new(fade, original, 0, Lent: true, Resume: watch); // owed before the request: an unanswered selection may still land
        bool confirmed = false;
        try
        {
            // Right after a take or cut OBS drops selections for about a second: re-send until it takes it.
            await SelectTransitionAsync(original, fade);
            confirmed = true;
            // Selecting takes a moment: nothing else may change meanwhile.
            if (await ReadScenesAsync() != scenes) throw new InvalidOperationException("Program or Preview changed before the T-bar moved.");
            await RequireIdleAsync();
            var transition = await rpc("GetCurrentSceneTransition", null);
            if (Field(transition, "transitionName") != fade || Field(transition, "transitionKind") != "fade_transition")
                throw new InvalidOperationException("The selected OBS transition changed before the T-bar moved.");
            return transition;
        }
        catch
        {
            // Put the operator's transition back at once. What OBS will not take yet stays owed for the next action.
            try { await ReturnAsync(fade, original, confirmed, lent: true, failurePrefix: "", resume: watch); }
            catch (Exception) { } // the first failure is the one to report
            throw;
        }
    }

    /// <param name="snapToRail">True for the dial and hotkey steps, which land on the rails by SnapStep. The trigger's absolute
    /// move (MoveToAsync) leaves it off: its position is already railed.</param>
    private async Task MoveAsync(double delta, bool snapToRail = false)
    {
        double raw = Math.Clamp(Math.Round(Position + delta, 12), 0, 1);
        double next = snapToRail ? SnapStep(Position, delta, raw) : raw;
        if (next == Position) return; // Repeated ticks towards a parked rail cannot start a second take.
        if (sweep == null)
        {
            if (!await VersionSupportedAsync())
                throw new InvalidOperationException("The T-bar works only with OBS 33. With this OBS version, use Preview to Program and Cut.");
            var scenes = await ReadScenesAsync();
            if (scenes.Program == scenes.Preview) throw new InvalidOperationException("Choose a different Preview scene first.");
            await RequireIdleAsync();
            var transition = await rpc("GetCurrentSceneTransition", null);
            var sceneOverride = await SceneOverrideAsync(scenes.Preview);
            bool fade = Field(transition, "transitionKind") == "fade_transition";
            if (fade && !string.IsNullOrEmpty(sceneOverride) && sceneOverride != Field(transition, "transitionName"))
                throw new InvalidOperationException(OverrideRefusal(sceneOverride, Field(transition, "transitionName")));
            // Before every sweep, and before a Fade is lent: a slider the helper cannot read would only fail at the
            // first write. This read writes nothing, so a failure here needs no Cancel; the next try finds the slider
            // again (OBS rebuilds it when Studio Mode is turned off and on).
            if (nativeMove != null) await nativeMove(0, 0);
            if (!fade) transition = await LendFadeAsync(scenes, Field(transition, "transitionName"), sceneOverride);
            sweep = new Sweep(scenes, Field(transition, "transitionUuid"));
            held = null; leftToOperator = false;
        }
        bool firstMove = Position == 0;
        try
        {
            if (next == 0) { await CancelSweepAsync(); await RepayAsync(); return; }
            if (next == 1) { await FinishAndReturnAsync(); return; }
            await CheckOwnershipAsync();
            await WritePositionAsync(next, false);
        }
        catch (NativeRefusal) when (firstMove && !needsReset)
        {
            // The helper wrote nothing (no latch was set), so a Fade lent for this sweep goes back at once.
            try { await RepayAsync(); } catch (Exception) { } // the refusal is the one to report
            throw;
        }
        Position = next;
        if (firstMove)
        {
            // A successful RPC only queues TBarChanged on the UI thread. Wait until OBS confirms
            // a blend before accepting further ticks; a stopped cursor after that means ownership was lost.
            for (int i = 0; i < 12; i++)
            {
                if (await ReadCursorAsync() is > 0 and < 1) return;
                await Task.Delay(25);
            }
            Disarm();
            throw new InvalidOperationException("OBS did not start the manual transition.");
        }
    }

    /// <param name="activeInObs">The sweep is open in OBS whatever Position says (the cancel, also from 0 after a
    /// late write: OBS 33 shows the destination as Program while a manual transition runs; agy QA round 5, finding 3).</param>
    private async Task CheckOwnershipAsync(bool activeInObs = false)
    {
        var own = sweep ?? throw new InvalidOperationException("No manual sweep.");
        double activePos = Position;
        bool active = activePos > 0 || activeInObs;
        bool rpcCompleted = false;
        try
        {
            if ((await rpc("GetStudioModeEnabled", null))["studioModeEnabled"]?.GetValue<bool>() != true)
            {
                rpcCompleted = true;
                throw new InvalidOperationException("Enable Studio Mode in OBS before using Preview or the T-bar.");
            }
            var list = await rpc("GetSceneList", null);
            var current = new Scenes(Field(list, "currentProgramSceneUuid"), Field(list, "currentPreviewSceneUuid"));
            string currentTransition = Field(await rpc("GetCurrentSceneTransition", null), "transitionUuid");
            double cursor = active ? await ReadCursorAsync() : 0;
            rpcCompleted = true;
            // OBS 33 announces the destination as Program as soon as its manual transition starts.
            bool programMatches = current.Program == own.Scenes.Program || (active && current.Program == own.Scenes.Preview);
            if (!programMatches || current.Preview != own.Scenes.Preview ||
                currentTransition != own.Transition ||
                (active && cursor is not (> 0 and < 1)))
                throw new InvalidOperationException("Program, Preview or transition changed. Fader stopped without taking the new target.");
        }
        // Only reads, cut short (a stop step past its cap, or an action given up at the stop's deadline) before any of
        // them answered: nothing changed in OBS or here, so the sweep stays as it was and the stop's cancel still closes
        // it (agy QA round 2, finding 2).
        // A sweep that has not moved yet (its first move's check) holds nothing in OBS: it is dropped, so the stop's
        // settle can still give back a Fade it lent (agy QA round 3, finding 1).
        catch (OperationCanceledException) when (!rpcCompleted) { if (!active) sweep = null; throw; }
        catch
        {
            if (!rpcCompleted && activePos > 0) held = new(own, activePos, false, null);
            Disarm();
            throw;
        }
    }

    private void Disarm() { sweep = null; Position = 0; needsReset = true; }

    private static bool IsOperatorMovedSlider(Exception e) =>
        e is NativeRefusal && e.Message.StartsWith("T-bar moved", StringComparison.Ordinal);

    /// <param name="released">OBS accepted the release at <paramref name="atPosition"/> (a rail) and only the check that
    /// its slider parked failed: the transition is ending on its own, so it is given time to come to rest before any
    /// Studio Mode toggle.</param>
    private async Task RecoverLostNativeThrowAsync(Sweep broken, double atPosition, Exception cause, bool released = false)
    {
        sweep = null;
        Position = 0;
        needsReset = false;
        // Kept until the close-out has succeeded: a Leave() meanwhile (a reconnect) hands the open sweep on (agy QA,
        // 2026-11-27, finding 2), so the next connection can still close it. A late target a write left is kept.
        double? late = !released && held is { } before && ReferenceEquals(before.Sweep, broken) ? before.LateTarget : null;
        held = new(broken, atPosition, released, late);
        bool finish = atPosition >= 0.5;
        try
        {
            // A release only queues work on OBS's UI thread, and a busy UI thread is the usual reason the check failed.
            if (released) await WaitForReleaseRestAsync(finish ? broken.Scenes.Preview : broken.Scenes.Program);
            await CloseSweepOverWebSocketAsync(broken, finish);
            held = null;
        }
        catch
        {
            held = new(broken, atPosition, released, late);
            Disarm();
            throw;
        }
        try { await RepayAsync(); }
        catch (Exception) { } // closing the open T-bar comes first; any owed transition remains recorded
        throw new InvalidOperationException(
            released
                ? finish
                    ? "OBS accepted the release, but its T-bar slider could not be checked afterwards; Preview is on Program."
                    : "OBS accepted the cancel, but its T-bar slider could not be checked afterwards; Program is back."
                : finish
                    ? "The OBS T-bar slider was lost mid-throw; finished Preview automatically."
                    : "The OBS T-bar slider was lost mid-throw; returned to Program automatically.",
            cause);
    }

    /// <summary>
    /// How long a close-out after a confirmed release waits for OBS to finish that release. docs/TBAR-SAFETY-CONTRACT.md
    /// section 5, step 4: OBS's Transition button must be usable again within 2 seconds, so the wait leaves about half a
    /// second for the close-out that follows it.
    /// </summary>
    internal const int ReleaseRestWaitMs = 1500;

    /// <summary>
    /// Waits for the release OBS accepted to come to rest, in the sense <see cref="ConfirmNativeReleaseAsync"/> uses:
    /// the cursor at a rail and Program on the scene the release targets. A rail read while Program has not changed
    /// yet is not rest.
    /// </summary>
    private async Task WaitForReleaseRestAsync(string targetProgram)
    {
        var started = Stopwatch.GetTimestamp();
        do
        {
            if (await ReadCursorAsync() is 0 or 1 &&
                Field(await rpc("GetCurrentProgramScene", null), "sceneUuid") == targetProgram) return;
            await Task.Delay(35);
        } while (Stopwatch.GetElapsedTime(started).TotalMilliseconds < ReleaseRestWaitMs);
    }

    private async Task CloseSweepOverWebSocketAsync(Sweep broken, bool finish)
    {
        var current = await ReadScenesAsync();
        bool programOurs = current.Program == broken.Scenes.Program || current.Program == broken.Scenes.Preview;
        if (!programOurs || (current.Preview != broken.Scenes.Preview && current.Preview != broken.Scenes.Program))
            throw new InvalidOperationException("Program or Preview changed during T-bar recovery.");

        double cursor = await ReadCursorAsync();
        if (finish)
        {
            if (cursor is > 0 and < 1)
            {
                try { await rpc("SetStudioModeEnabled", new() { ["studioModeEnabled"] = false }); }
                finally { await RestoreStudioAsync(); }
            }
            current = await ReadScenesAsync();
            if (current.Program != broken.Scenes.Preview)
                await rpc("SetCurrentProgramScene", new() { ["sceneUuid"] = broken.Scenes.Preview });
            await ConfirmProgramAsync(broken.Scenes.Preview, parked: true);
            current = await ReadScenesAsync();
            if (current.Preview != broken.Scenes.Program)
                await rpc("SetCurrentPreviewScene", new() { ["sceneUuid"] = broken.Scenes.Program });
            takeAt = Stopwatch.GetTimestamp();
        }
        else
        {
            if (cursor is > 0 and < 1)
            {
                if (nativeMove == null)
                {
                    await rpc("SetTBarPosition", new() { ["position"] = 0d, ["release"] = true });
                    for (int i = 0; i < 4; i++)
                    {
                        if (await ReadCursorAsync() is 0 or 1) break;
                        await Task.Delay(25);
                    }
                }
                if (await ReadCursorAsync() is > 0 and < 1)
                {
                    try { await rpc("SetStudioModeEnabled", new() { ["studioModeEnabled"] = false }); }
                    finally { await RestoreStudioAsync(); }
                }
            }
            current = await ReadScenesAsync();
            if (current.Program != broken.Scenes.Program)
                await rpc("SetCurrentProgramScene", new() { ["sceneUuid"] = broken.Scenes.Program });
            await ConfirmProgramAsync(broken.Scenes.Program, parked: true);
            current = await ReadScenesAsync();
            if (current.Preview != broken.Scenes.Preview)
                await rpc("SetCurrentPreviewScene", new() { ["sceneUuid"] = broken.Scenes.Preview });
        }
    }

    private async Task WritePositionAsync(double value, bool release)
    {
        var activeSweep = sweep;
        double activePos = Position;
        bool sent = false;
        bool nativeFailed = false;
        bool released = false;
        try
        {
            // Setting the actual Qt slider drives OBS's TBarChanged signal and moves the visible handle.
            if (nativeMove != null)
            {
                try { await nativeMove(Position, value); }
                catch { nativeFailed = true; throw; }
            }
            sent = true;
            if (nativeMove == null || release)
            {
                await rpc("SetTBarPosition", new() { ["position"] = value, ["release"] = release });
                released = release;
            }
            // OBS-WebSocket has no release-only request. At a rail its release resets the real
            // slider to zero. Equal arguments ask the native adapter to verify without moving it.
            if (nativeMove != null && release)
            {
                try { await nativeMove(0, 0); }
                catch { nativeFailed = true; throw; }
            }
        }
        catch (Exception ex) when (allowAutoCloseout && nativeFailed && activeSweep != null && (activePos > 0 || released) && !IsOperatorMovedSlider(ex))
        {
            // A move that was not released may still land at value (agy QA round 5, findings 3 and 4).
            if (!released) held = new(activeSweep, activePos, false, value);
            // Once OBS accepted the release, the throw ended on its target rail and only the parking check failed.
            // Closing out from the position before the write would undo a finished fade to Preview, or send Preview to
            // Program after a cancel.
            await RecoverLostNativeThrowAsync(activeSweep, released ? value : activePos, ex, released);
        }
        catch (NativeRefusal) when (!sent)
        {
            // The helper wrote nothing: OBS is as it was, so the sweep ends without the latch and the next move or a
            // Cancel works at once. A T-bar left part-way by an earlier move stays there, as after any refusal.
            sweep = null; Position = 0;
            throw;
        }
        catch
        {
            if (activeSweep != null && (activePos > 0 || released))
                held = new(activeSweep, released ? value : activePos, released, released ? null : value);
            // A sweep's first write that may have reached OBS (sent, or cut short while the helper was writing): the
            // T-bar may now sit at value, so the sweep is remembered there; a later close reads the cursor first and
            // writes nothing if it is still at rest (Sonnet QA round 11, finding 4).
            else if (activeSweep != null && activePos == 0 && !released && value > 0 && (sent || nativeFailed))
                held = new(activeSweep, value, false, value);
            Disarm();
            throw;
        } // An unanswered or unconfirmed write might have reached OBS; never replay it.
    }

    private async Task CancelSweepAsync()
    {
        var own = sweep!;
        var original = own.Scenes;
        await CheckOwnershipAsync(activeInObs: true);
        await WritePositionAsync(0, true); // On OBS 33 this is a deliberate return to the original Program.
        sweep = null; Position = 0;
        try
        {
            if (nativeMove != null) await ConfirmNativeReleaseAsync(original, completed: false);
            else await ConfirmProgramAsync(original.Program, parked: true);
        }
        catch
        {
            // OBS accepted the release; only its confirmation failed: remembered as released, never released again.
            held = new(own, 0, true, null);
            throw;
        }
    }

    private async Task ConfirmNativeReleaseAsync(Scenes original, bool completed)
    {
        var expected = completed ? new Scenes(original.Preview, original.Program) : original;
        var started = Stopwatch.GetTimestamp();
        long parkedSince = 0;
        bool cuedPrevious = false;
        Scenes observed;
        double cursor;
        try
        {
            do
            {
                observed = await ReadScenesAsync();
                if ((observed.Program != original.Program && observed.Program != original.Preview) ||
                    (observed.Preview != original.Program && observed.Preview != original.Preview))
                    throw new InvalidOperationException($"Scene changed during T-bar release: Program {observed.Program}, Preview {observed.Preview}.");
                cursor = await ReadCursorAsync();
                if (observed.Program == expected.Program && cursor is 0 or 1)
                {
                    if (observed.Preview == expected.Preview) return;
                    // OBS may publish its Preview swap after the cursor parks. If automatic
                    // scene swapping is off, retain our previous Program for the return throw.
                    if (parkedSince == 0) parkedSince = Stopwatch.GetTimestamp();
                    if (completed && !cuedPrevious && Stopwatch.GetElapsedTime(parkedSince).TotalMilliseconds >= 600)
                    {
                        await rpc("SetCurrentPreviewScene", new() { ["sceneUuid"] = expected.Preview });
                        cuedPrevious = true;
                        started = Stopwatch.GetTimestamp();
                    }
                }
                else parkedSince = 0;
                await Task.Delay(35);
            } while (Stopwatch.GetElapsedTime(started).TotalSeconds < 2.5);
            throw new InvalidOperationException($"T-bar release expected Program {expected.Program}, Preview {expected.Preview} and an idle cursor. " +
                $"OBS reported Program {observed.Program}, Preview {observed.Preview}, cursor {cursor}.");
        }
        catch { Disarm(); throw; }
    }

    private async Task ConfirmProgramAsync(string target, bool parked = false)
    {
        for (int i = 0; i < 12; i++)
        {
            if (Field(await rpc("GetCurrentProgramScene", null), "sceneUuid") == target &&
                (!parked || await ReadCursorAsync() is 0 or 1)) return;
            await Task.Delay(25);
        }
        Disarm();
        throw new InvalidOperationException("OBS did not confirm the expected Program scene and transition state.");
    }

    /// <summary>Takes with the sweep, then puts back a transition the sweep borrowed.</summary>
    private async Task FinishAndReturnAsync()
    {
        await FinishSweepAsync();
        try { await RepayAsync(); }
        catch (InvalidOperationException e) { throw new InvalidOperationException("Preview is on Program, but " + e.Message, e); }
        finally { takeAt = Stopwatch.GetTimestamp(); } // a restore can take a while: a held trigger must not take straight back
    }

    private async Task FinishSweepAsync()
    {
        var original = sweep!.Scenes;
        await CheckOwnershipAsync();
        await WritePositionAsync(1, release: nativeMove != null);
        try
        {
            if (nativeMove == null)
            {
                // The WebSocket-only driver leaves the Qt slider at zero, so a release would cancel.
                try { await rpc("SetStudioModeEnabled", new() { ["studioModeEnabled"] = false }); }
                finally { await RestoreStudioAsync(); }
                await ConfirmProgramAsync(original.Preview, parked: true);
                var current = await ReadScenesAsync();
                if (current.Program != original.Preview) throw new InvalidOperationException("Program changed after the transition.");
                if (current.Preview == original.Preview)
                    await rpc("SetCurrentPreviewScene", new() { ["sceneUuid"] = original.Program });
            }
            else await ConfirmNativeReleaseAsync(original, completed: true);
            takeAt = Stopwatch.GetTimestamp();
            sweep = null; Position = 0;
        }
        catch { Disarm(); throw; }
    }

    private async Task RestoreStudioAsync()
    {
        try { await rpc("SetStudioModeEnabled", new() { ["studioModeEnabled"] = true }); }
        catch
        {
            // The acknowledgement or the write may have failed; re-enabling is idempotent.
            await rpc("SetStudioModeEnabled", new() { ["studioModeEnabled"] = true });
        }
    }

    private async Task<string> ReadTransitionNameAsync() =>
        Field(await rpc("GetCurrentSceneTransition", null), "transitionName");

    /// <param name="putBack">A selection that gives the operator's transition back: it draws on its own allowance.</param>
    private async Task SelectTransitionAsync(string from, string to, bool putBack = false)
    {
        await rpc("SetCurrentSceneTransition", new() { ["transitionName"] = to });
        // The OBS frontend queues the selection on its UI thread. The RPC can return first. Bounded by looks and by time
        // (SelectWaitMs), so with OBS slow the wait still fits a stop's budget (Program.InFlightMs).
        var waited = Stopwatch.StartNew();
        try
        {
            long spent = putBack ? returnSpentMs : selectSpentMs;
            // At least one look, whatever is left of the allowance: a selection OBS has already shown is never a failure.
            for (int attempt = 0; attempt < SelectPolls && (attempt == 0 || spent + waited.ElapsedMilliseconds < SelectBudgetMs); attempt++)
            {
                var selected = await ReadTransitionNameAsync();
                if (selected == to) return;
                if (selected != from) throw new InvalidOperationException("The selected OBS transition changed to " + selected + ".");
                // OBS also silently ignores SetTransition while it counts a transition as running, which outlasts the
                // picture (the tail of a Cut or a Fade). A selection is safe to send again, a Take never.
                if (attempt > 0 && attempt % 4 == 0)
                    await rpc("SetCurrentSceneTransition", new() { ["transitionName"] = to });
                await Task.Delay(25);
            }
            throw new InvalidOperationException("OBS did not confirm the transition " + to + ".");
        }
        finally { if (putBack) returnSpentMs += waited.ElapsedMilliseconds; else selectSpentMs += waited.ElapsedMilliseconds; }
    }

    /// <returns>False when there was nothing to take: Preview is the same scene as Program.</returns>
    private async Task<bool> TakeAsync(bool cut, int? durationOverrideMs = null)
    {
        var scenes = await ReadScenesAsync();
        if (scenes.Program == scenes.Preview) return false;
        await RequireIdleAsync();
        string? previous = null, replacement = null;
        bool requestedCut = false, confirmedCut = false, triggered = false;
        string? overrideSceneUuid = null, overrideTransitionName = null;
        int? priorSceneOverrideMs = null, priorGlobalDurationMs = null;
        bool restoreSceneOverride = false, restoreGlobalDuration = false;
        try
        {
            if (cut)
            {
                var list = await rpc("GetSceneTransitionList", null);
                previous = Field(list, "currentSceneTransitionName");
                replacement = list["transitions"]?.AsArray().OfType<JsonObject>()
                    .Where(tr => (string?)tr["transitionKind"] == "cut_transition").Select(tr => Field(tr, "transitionName")).FirstOrDefault()
                    ?? throw new InvalidOperationException("OBS has no Cut transition.");
                var sceneOverride = await SceneOverrideAsync(scenes.Preview);
                if (!string.IsNullOrEmpty(sceneOverride) && sceneOverride != replacement)
                    throw new InvalidOperationException("A scene override would prevent a true Cut.");
                if (previous != replacement)
                {
                    requestedCut = true;
                    await SelectTransitionAsync(previous, replacement);
                    confirmedCut = true;
                }
            }
            else if (durationOverrideMs is int rawOverrideMs and > 0)
            {
                int clampedMs = Math.Clamp(rawOverrideMs, 50, 20000);
                var prevOverride = await rpc("GetSceneSceneTransitionOverride", new() { ["sceneUuid"] = scenes.Preview });
                if (prevOverride["transitionName"]?.GetValue<string>() is { Length: > 0 } ovName)
                {
                    overrideSceneUuid = scenes.Preview;
                    overrideTransitionName = ovName;
                    priorSceneOverrideMs = Milliseconds(prevOverride["transitionDuration"]) is > 0 and var ovMs ? (int)Math.Round(ovMs) : null;
                    restoreSceneOverride = true;
                    await rpc("SetSceneSceneTransitionOverride", new()
                    {
                        ["sceneUuid"] = scenes.Preview,
                        ["transitionName"] = ovName,
                        ["transitionDuration"] = clampedMs
                    });
                }
                else
                {
                    var current = await rpc("GetCurrentSceneTransition", null);
                    if (current["transitionFixed"]?.GetValue<bool>() != true && (string?)current["transitionKind"] != "cut_transition")
                    {
                        priorGlobalDurationMs = Milliseconds(current["transitionDuration"]) is > 0 and var curMs ? (int)Math.Round(curMs) : null;
                        restoreGlobalDuration = priorGlobalDurationMs is int p && p != clampedMs;
                        await rpc("SetCurrentSceneTransitionDuration", new() { ["transitionDuration"] = clampedMs });
                    }
                }
            }
            if (await ReadScenesAsync() != scenes) throw new InvalidOperationException("Program or Preview changed before the transition.");
            await RequireIdleAsync();
            if (cut && await ReadTransitionNameAsync() != replacement)
                throw new InvalidOperationException("The selected OBS transition changed before Cut.");
            // The double-press guard counts from a take that went out. One OBS refused sent nothing, so a retry goes;
            // one that got no answer may have gone out, so a retry within 0.45 s is still a double press.
            try { await rpc("TriggerStudioModeTransition", null); }
            catch (Exception e) when (e is not ObsError) { takeAt = Stopwatch.GetTimestamp(); throw; }
            takeAt = Stopwatch.GetTimestamp();
            triggered = true;
            await ConfirmProgramAsync(scenes.Preview);
            return true;
        }
        finally
        {
            if (restoreSceneOverride && overrideSceneUuid != null)
            {
                try
                {
                    await rpc("SetSceneSceneTransitionOverride", new()
                    {
                        ["sceneUuid"] = overrideSceneUuid,
                        ["transitionName"] = overrideTransitionName,
                        ["transitionDuration"] = priorSceneOverrideMs is int p ? JsonValue.Create(p) : null
                    });
                }
                catch { }
            }
            if (restoreGlobalDuration && priorGlobalDurationMs is int priorMs)
            {
                try { await rpc("SetCurrentSceneTransitionDuration", new() { ["transitionDuration"] = priorMs }); }
                catch { }
            }
            // The cut went out: with a host that looks again shortly, its put-back waits for that look (DeferCutReturn).
            if (requestedCut && triggered && confirmedCut && DeferCutReturn)
            {
                owed = new(replacement!, previous!, Stopwatch.GetTimestamp());
                returnDeferred = true;
            }
            // Say whether the cut was sent, so nobody presses it again to "retry".
            else if (requestedCut) await ReturnAsync(replacement!, previous!, confirmedCut, lent: false, triggered ? "Cut sent, but " : "No cut sent: ");
        }
    }

    /// <summary>
    /// Puts back what a Cut or a sweep borrowed and records the debt: OBS may drop the write while its transition is
    /// still active, or switch back afterwards, and the next action checks again.
    /// </summary>
    private async Task ReturnAsync(string borrowed, string original, bool confirmed, bool lent, string failurePrefix, Owed? resume = null)
    {
        owed = new(borrowed, original, Stopwatch.GetTimestamp(), lent, resume);
        var selected = await ReadTransitionNameAsync();
        // An unconfirmed selection may still be queued behind the stale read. Queue the
        // original after it, but leave a third-party selection alone.
        if (selected == borrowed || (!confirmed && selected == original))
        {
            try { await SelectTransitionAsync(borrowed, original, putBack: true); }
            catch (InvalidOperationException e)
            {
                string now = await ReadTransitionNameAsync();
                // The selection of the borrowed one was never confirmed, and OBS still shows the original: that selection
                // may still land late (OBS queues it while a transition runs), so the debt stays, and the next action or
                // the stop's settle checks again within OwedForMs. Only a third transition is the operator's own.
                // The prefix says whether the cut went out ("No cut sent: ", "Cut sent, but "), so nobody presses again to
                // retry; a lent Fade passes none.
                // Confirmed and OBS shows the original: the put-back took (only the wait ran out). A cut keeps its watch.
                if (confirmed && now == original) { if (lent) owed = resume; return; }
                if (!confirmed && now == original) throw new InvalidOperationException(failurePrefix + e.Message, e);
                if (now != borrowed) { owed = null; throw new InvalidOperationException(failurePrefix + e.Message, e); }
                throw new InvalidOperationException(failurePrefix +
                    $"OBS stayed on {borrowed}. {original} goes back with your next fade, cut, T-bar move or Cancel within 30 s; after that, choose it in OBS.", e);
            }
            finally
            {
                // The watch starts when our restore attempt ends, not before its retries.
                if (owed != null) owed = owed with { At = Stopwatch.GetTimestamp() };
            }
            // Even a confirmed read-back of a cut's original stays owed: OBS can still return to Cut. A lent Fade is
            // settled, and the cut watch it replaced, if any, carries on.
            if (lent) owed = resume;
        }
        // Already back on the original: after a cut still watch for OBS returning to Cut. A third transition is the operator's.
        else if (selected == original) owed = lent ? resume : owed! with { At = Stopwatch.GetTimestamp() };
        else owed = null;
    }

    /// <summary>Puts back the transition a recent Cut, or a finished sweep, borrowed if OBS is still on it.</summary>
    /// <returns>True when OBS was on the borrowed transition and the original went back.</returns>
    private async Task<bool> RepayAsync()
    {
        // A running sweep still uses what it borrowed: never swap the transition under a mix.
        if (sweep != null || owed is not var (borrowed, original, at, lent, resume)) return false;
        bool deferred = returnDeferred; returnDeferred = false;
        if (at == 0)
        {
            // The sweep is over, but OBS drops every selection while its T-bar still sits part-way: the watch starts
            // only once OBS is idle, so the debt cannot lapse before it could be paid.
            if (await ReadCursorAsync() is not (0 or 1))
                throw new InvalidOperationException($"The T-bar in OBS is still part-way. Drag it to either end in OBS, then press Cancel to put {original} back.");
            owed = new(borrowed, original, at = Stopwatch.GetTimestamp(), lent, resume);
        }
        // After half a minute a borrowed selection is more likely the operator's own choice than our leftover.
        if (Stopwatch.GetElapsedTime(at).TotalMilliseconds > OwedForMs) { owed = null; return false; }
        var selected = await ReadTransitionNameAsync();
        // Still on the original: after a cut keep watching, since OBS (or a late, unconfirmed Cut) may switch to Cut
        // afterwards. A Fade the T-bar lent is simply back.
        if (selected == original) { if (lent) owed = resume; return false; }
        bool putBack = false;
        if (selected == borrowed)
        {
            try { await SelectTransitionAsync(borrowed, original, putBack: true); putBack = true; }
            catch (InvalidOperationException e)
            {
                // The operator chose another transition meanwhile: theirs stands.
                if (await ReadTransitionNameAsync() == borrowed)
                    throw new InvalidOperationException($"OBS is still on {borrowed}. Choose {original} in OBS, or press Cancel to try again.", e);
            }
        }
        // A put-back that waited for the cut to end is watched like one made inside the cut: OBS can still go back to Cut.
        owed = lent ? resume : deferred && putBack ? new(borrowed, original, Stopwatch.GetTimestamp()) : null;
        return putBack;
    }
}
