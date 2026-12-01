// SPDX-License-Identifier: GPL-2.0-or-later
using System.Diagnostics;
using System.Text.Json.Nodes;

namespace Fadester.TourBox;

/// <summary>
/// The native slider helper answered that it wrote nothing: the T-bar was hidden, had been moved, or could not be read.
/// OBS is as it was, so a fader that gets this needs no Cancel before it is used again.
/// </summary>
internal class NativeRefusal(string message) : InvalidOperationException(message);
/** A move or release not sent because its T-bar note could not be saved (StudioFader.Journal said false): nothing went to OBS. */
internal sealed class JournalRefusal(string message) : IOException(message);

/** A hand was found and the T-bar left to the operator (StudioFader.LeaveToOperator): final, never undone by a caller's
 *  cleanup (agy QA round 9, finding 1). Its message is StudioFader.LeftPartWay. */
internal sealed class LeftToOperatorException(string message, Exception? cause) : InvalidOperationException(message, cause);

/// <summary>
/// One relative T-bar for one authenticated OBS connection. Recreate it on reconnect, handing the old one's
/// <see cref="Leave"/> to the new one and running <see cref="ResumeAsync"/> once.
/// </summary>
public sealed class StudioFader
{
    private readonly Func<string, JsonObject?, Task<JsonObject>> rpc;
    private readonly Func<double, double, Task>? nativeMove;
    /** Midi Fadester's T-bar requests on this connection (the T-bar design v7, sections 4 to 6), or null for today's path. */
    private readonly TbarBackend? vendor;
    private readonly TbarRoute route;
    private readonly SemaphoreSlim serial = new(1);
    private readonly double step;
    internal sealed record Scenes(string Program, string Preview);
    internal sealed record Sweep(Scenes Scenes, string Transition)
    {
        /** The throw's name, made when it starts from rest and journaled with it (design 4.4): on the Midi Fadester route a
         *  move from above 0 and every release name it. An old journal entry has none: its throw is left to the operator. */
        public string Id { get; init; } = "";
        /** The name of the transition it throws with (the operator's Fade or the one lent): when the throw ends its start is
         *  the fader's own, not another transition's (RunningTransitions.Forget). */
        public string TransitionName { get; init; } = "";
        /** This throw's claim on its own start in this connection's RunningTransitions: the exact start OBS reported for it,
         *  attributed when that start arrived. Forgetting goes by that exact start only (Codex r4, r5). */
        public RunningTransitions.Claim? StartClaim { get; init; }
    }
    private Sweep? sweep;
    private bool needsReset, supportedVersion;
    // After every Cut the original selection stays owed for a while: OBS may ignore the restore, or apply it and then
    // switch back to Cut once the cut finishes (seen on hardware on 2026-11-09 after a confirmed read-back).
    // A sweep that had to select a Fade (Lent) owes the operator's transition the same way, but its watch starts only
    // when the sweep ends (At is 0 until then) and stops once the transition is back: a Fade picked later is theirs.
    // A cut's watch that the lend replaced (Resume) carries on after it.
    internal sealed record Owed(string Borrowed, string Original, long At, bool Lent = false, Owed? Resume = null)
    {
        /** A lent Fade: the throw it was lent for (its start in RunningTransitions is that throw's own). */
        public Sweep? For { get; init; }
    }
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
        sweepEndAt = Clock();
        return $"{ActionNames.Of(action)} ignored: the last throw just finished. Pause a moment, then turn clockwise for the next one.";
    }
    private bool Settling => sweep == null && Position == 0 && sweepEndAt != 0 && ElapsedMs(sweepEndAt) < SettleMs;
    private readonly bool allowAutoCloseout;
    /** The fader's clock and waits: real by default; the fuzz self-test runs them on a virtual clock (Program.CheckFuzz). */
    internal Func<long> Clock { get; init; } = Stopwatch.GetTimestamp;
    internal Func<int, Task> DelayAsync { get; init; } = ms => Task.Delay(ms);
    private double ElapsedMs(long since) => (Clock() - since) * 1000.0 / Stopwatch.Frequency;
    /**
     * What OBS may still be holding of a sweep the fader lost track of (an unconfirmed write, a cut-short check, a lost
     * slider whose close-out failed), in one record set in one place each time (Sonnet QA round 13, agy QA round 5):
     * the sweep, where its T-bar is believed to be, whether OBS already accepted its release (then it is never
     * released again, only waited for or closed out), and the target of a write that may still land late (only a
     * slider exactly there is the fader's own; anywhere else it is the operator's). Leave() hands it on whole.
     */
    /** What the last cancel close-out of a held sweep knows of its Studio Mode off (see Held.CancelOff). */
    internal enum CancelOff { None, Landed, Unknown }

    internal sealed record Held(Sweep Sweep, double Position, bool Released, double? LateTarget, double? EarlierTarget = null)
    {
        /** Every position the fader's own slider may show at: where it was, and each write that may have landed late
         *  (released: its rail, and where the throw was before the release, which a busy OBS may still show). The
         *  helper writes only from the tick it expects, so no other position is the fader's. */
        public IEnumerable<double> Spots() =>
            new[] { (double?)Position, LateTarget, EarlierTarget }.OfType<double>().Concat(Also).Distinct();
        /** Every other position this sweep's memory had (a retry from another spot, the spots before a release): kept, so
         *  a slider OBS still shows at any of them is the fader's own (found by the fuzz self-test). */
        public IReadOnlyList<double> Also { get; init; } = [];
        /** A cancel's close-out over the WebSocket turned Studio Mode off for this sweep (Landed: answered, or read back
         *  as off), or sent that off and cannot tell whether it landed (Unknown: its answer lost, whatever the read after
         *  it says; None only for an off OBS refused in its reply or that never left). With the destination as both,
         *  that is the close-out cut short before Program was put back, not a rest to cue (agy QA round 14, finding 3;
         *  Sonnet QA rounds 23 and 24). It describes the last close-out started. */
        public CancelOff CancelOff { get; init; }
        /** On the Midi Fadester route: a release that went out and got no answer (uncertain), saved so after it was sent. A
         *  released entry without it is a release that was about to go, or was refused and not yet undone on the disk: the
         *  closer then closes it to Program, never to its end (Codex review r2, finding 4). */
        public bool Unanswered { get; init; }
    }

    /**
     * The memory of an unreleased sweep after a write that failed: a new late target (value, null when nothing was
     * written) joins the ones an earlier write of the same sweep left, so none is forgotten (found by the fuzz self-test:
     * a slider an earlier write had moved was taken for a hand once a later write's target replaced it).
     */
    /** The spots the memory holds for this sweep now (none for another sweep). */
    private IReadOnlyList<double> SpotsOf(Sweep s) => held is { } b && ReferenceEquals(b.Sweep, s) ? [.. b.Spots()] : [];

    private Held HeldAt(Sweep s, double position, double? late)
    {
        var before = held is { Released: false } b && ReferenceEquals(b.Sweep, s) ? b : null;
        IReadOnlyList<double> also = SpotsOf(s);
        if (late == null) return new(s, position, false, before?.LateTarget, before?.EarlierTarget) { Also = also };
        double? earlier = before?.LateTarget is double old && ToSliderTick(old) != ToSliderTick(late.Value) ? old : before?.EarlierTarget;
        if (earlier is double e && ToSliderTick(e) == ToSliderTick(late.Value)) earlier = null;
        return new(s, position, false, late, earlier) { Also = also };
    }
    private Held? held;
    /** A throw read back from the journal and not yet written to (Memory.Restored): nothing of it is written unless OBS
     *  proves it is the fader's and still open (CloseRestoredAsync); otherwise it is left to the operator. */
    private bool restored;
    /** The journal holds an entry (a throw is noted open), so clearing it is written through (Unlock). */
    private bool journalOpen;
    /** A restored throw's proven close has not had a write confirmed yet: a failure before one is never recovered in
     *  memory (no Studio Mode toggle or other close-out on a write that may not have been sent; agy QA round 4). */
    private bool restoredUnconfirmed;

    /**
     * Told what OBS may hold of a throw whenever that changes (null: nothing), so a bridge that ends mid-throw (a crash,
     * or ended with the panel) leaves it for the next one (TbarJournal). Told before each slider move or release too, with
     * the position it goes to, so a move cut short by the end is known as the fader's own. Called under the fader's lock.
     * The flag asks for the entry on the disk before the call returns (durable): the first move of a throw, a move to a rail
     * and a release. The call answers whether what it guards may be sent: true when the entry is on the disk, or, for a
     * move, when no journal is left at all (a fresh bridge then writes nothing); false when an older entry may still be
     * there, when a release's entry is not on the disk (none would say it was sent), or when the connection was left. Then
     * the move or release is not sent (Persist throws), so a bridge ended at any instant never leaves a journal that would
     * let the next one release twice or replay a rail write (contract section 6). Every other entry may be written later: losing it can only leave
     * the journal one or more moves between the rails behind, and then a slider not on a position the journal holds is the
     * operator's (nothing written), and one on such a position is moved from exactly there, a new move towards a rail,
     * never the repeat of a lost one (rail moves and releases are never lost: they are durable).
     */
    internal Func<Held?, bool, bool>? Journal { get; init; }
    /** The T-bar note a move or release needs could not be saved (TbarJournal.Note said false): it is not sent. */
    internal const string JournalUnwritable = "Fadester Companion could not save its T-bar note (is the disk full, or the file held by another program?), so it leaves the T-bar as it is. Drag the T-bar in OBS to either end if it is part-way.";
    /** What OBS may hold now: an open sweep as a held one at its position (and the spot a move under way goes to, or its
     *  release), else the held sweep, else nothing. A throw at rest so far (Position 0) never names tick 0: its first move
     *  is held at the spot it goes to, and a release from rest has no earlier spot (agy QA round 2, finding 1: a journal that
     *  named tick 0 let an idle OBS read as a throw open at 0). */
    private Held? Snapshot(double? writing, bool releasing)
    {
        if (sweep is not { } s) return held;
        if (releasing && writing is double rail) return new(s, rail, true, null, ToSliderTick(Position) > 0 ? Position : null) { Also = SpotsOf(s) };
        if (ToSliderTick(Position) == 0) return writing is double first && ToSliderTick(first) > 0 ? new(s, first, false, first) { Also = SpotsOf(s) } : held;
        double? late = writing is double to && ToSliderTick(to) != ToSliderTick(Position) ? to : null;
        return new(s, Position, false, late) { Also = SpotsOf(s) };
    }
    private void Persist(double? writing = null, bool releasing = false, bool durable = false) => Note(Snapshot(writing, releasing), durable);
    /** Notes a state; a durable one that cannot be saved throws before anything it guards is sent. Callers set held to a
     *  new state only after this returns (agy QA round 3, finding 3). */
    private void Note(Held? state, bool durable)
    {
        if (Journal is { } journal)
        {
            if (!journal(state, durable) && durable) throw new JournalRefusal(JournalUnwritable);
            journalOpen = state != null;
        }
    }
    private void Unlock()
    {
        try
        {
            // The end of a throw (closed, cancelled, or left to the operator): the journal is cleared through to the disk
            // once, so a bridge ended right after cannot find it (agy QA round 3, finding 6). Never thrown out of here.
            var state = Snapshot(null, false);
            bool clearing = state == null && journalOpen;
            if (Journal is { } journal)
            {
                bool saved = journal(state, clearing);
                journalOpen = state != null || (clearing && !saved); // a clearing that failed is tried through again next time
            }
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException) { }
        finally { serial.Release(); }
    }
    // Set when a held sweep was forgotten without being closed (the Mac host's Cancel): no stalled release afterwards.
    private bool leftToOperator;
    /** The message for a T-bar the fader leaves to the operator (log and Activity, English like the other bridge lines). */
    internal const string LeftPartWay = "OBS's T-bar was left part-way. Drag it to either end in OBS; Fadester Companion does not touch it.";
    /** OBS reports the T-bar at an end while its slider is not back at 0 (English like the other bridge lines). */
    /** The helper cannot reach OBS's slider while OBS reports its T-bar at an end (Sonnet QA round 15, finding 5). */
    internal const string SliderUnreachable = "Fadester Companion cannot reach OBS's T-bar slider (is OBS minimised?), so it leaves the T-bar as it is. Drag the T-bar in OBS to either end, or press Cancel again once OBS is in view.";
    /** A cancel's close-out cut short before Program was put back: the destination as both (Sonnet QA round 21). */
    internal const string CancelCutShort = "A cancel was cut short with OBS showing the scene the T-bar was going to as both Program and Preview, so Fadester Companion leaves OBS as it is. To go back, click the scene you want in OBS's Scenes list, then click Transition in the middle of OBS's Studio Mode view, then press Cancel.";
    internal const string RailNotParked = "OBS shows its T-bar at an end, but its slider did not come back to 0, so the transition may still be open. Drag the T-bar in OBS to either end, then press Cancel.";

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

    /** A manual T-bar throw is open: a sweep under way, or one the fader lost track of that OBS may still hold. A cheap
     *  read for presence (ObsTraffic.ThrowOpen), never a lock: a moment's lag only delays a hello. */
    public bool ThrowOpen => Volatile.Read(ref sweep) != null || Volatile.Read(ref held) != null;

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
        /** What OBS may still hold of a sweep the fader lost track of, whole (released or not, its late target): never
         *  adopted as a live throw; the next fader closes it by the one rule (Sonnet QA round 14, finding 5). */
        internal Held? Held;
        /** A T-bar left to the operator stays theirs on the next connection: no Cancel there releases it (found by the
         *  fuzz self-test on the Mac host: the next connection's Cancel released a throw a second time). */
        internal bool LeftToOperator;
        /** When the last connection turned Studio Mode off and could not turn it back on (0: nothing owed). */
        internal long StudioOwedAt;
        internal int Direction = 1;
        internal long TakeAt;
        /** Read back from the T-bar journal a bridge that ended mid-throw left (TbarJournal): closed only if OBS still holds
         *  its T-bar part-way (ResumeAsync). */
        internal bool Restored;

        /** The journal may still hold an entry for this fader (a clearing not yet written through): the next connection's
         *  first action clears it through (agy QA round 7). */
        internal bool JournalOpen;

        /** The OBS this memory is from (TbarSignIn.Identity; "" not known): the next connection keeps what OBS may still hold
         *  only for the same OBS (TbarSignIn.ForObs; design 6). */
        internal string Obs = "";
        /** host:port of the connection the memory is from (TbarSignIn.ForObs). */
        internal string Endpoint = "";

        /** What a bridge that ended mid-throw left in its T-bar journal, for the next bridge's first connection. */
        internal static Memory FromJournal(Held held, string obs = "") => new() { Held = held, Restored = true, Obs = obs };
    }

    public Memory Leave() => new()
    {
        Owed = owed,
        Sweep = sweep,
        Position = sweep != null ? Position : 0,
        Held = sweep == null ? held : null,
        LeftToOperator = leftToOperator,
        StudioOwedAt = studioOwed ? studioOwedAt : 0,
        Direction = direction,
        TakeAt = takeAt,
        Restored = restored && sweep == null && held != null,
        JournalOpen = journalOpen,
        Obs = ObsIdentity,
        Endpoint = ObsEndpoint
    };

    /** The OBS this connection is to (TbarSignIn.Identity), stamped on what Leave hands on (design 6). */
    internal string ObsIdentity { get; init; } = "";
    /** host:port of this connection (TbarSignIn.ForObs). */
    internal string ObsEndpoint { get; init; } = "";
    /** Where the cursor comes from obs-websocket (today's path, the T-bar off): the transitions OBS says are running, so a
     *  throw or a take does not start while a scene's own transition runs on OBS's output 0, whose cursor obs-websocket does
     *  not report. */
    internal RunningTransitions? Transitions { get; init; }

    public StudioFader(Func<string, JsonObject?, Task<JsonObject>> rpc, double step = 0.05,
        Func<double, double, Task>? nativeMove = null, Memory? resume = null, bool allowAutoCloseout = true)
        : this(rpc, step, nativeMove, resume, allowAutoCloseout, null) { }

    /// <param name="tbar">Midi Fadester's T-bar backend (TbarRoute.MidiFadester) or the closed one (TbarRoute.Off); null for
    /// today's path. On either route the T-bar goes only through it: nativeMove is not used, and SetTBarPosition and Studio
    /// Mode off are refused in one place, this fader's own rpc (design 4.2).</param>
    internal StudioFader(Func<string, JsonObject?, Task<JsonObject>> rpc, double step,
        Func<double, double, Task>? nativeMove, Memory? resume, bool allowAutoCloseout, TbarBackend? tbar)
    {
        if (!double.IsFinite(step) || step <= 0 || step > 1) throw new ArgumentOutOfRangeException(nameof(step));
        route = tbar?.Route ?? TbarRoute.Today;
        this.rpc = route == TbarRoute.Today ? rpc : OneWayIn(rpc);
        vendor = route == TbarRoute.MidiFadester ? tbar : null;
        // On the Midi Fadester route an equal-value call stays a read and compare (VendorAtAsync); a T-bar that is off refuses
        // every one, so a take falls back to OBS's own and a Dial turn says why (VendorTBar.OffLine).
        this.nativeMove = route switch
        {
            TbarRoute.MidiFadester => (from, to) => VendorAtAsync(to),
            TbarRoute.Off => (_, _) => Task.FromException(new TbarRefusal("closed", VendorTBar.OffLine)),
            _ => nativeMove
        };
        this.step = step;
        this.allowAutoCloseout = allowAutoCloseout;
        if (resume == null) return;
        owed = resume.Owed; sweep = resume.Sweep; takeAt = resume.TakeAt;
        // Kept as remembered, not rounded to a whole tick (Sonnet QA round 14 nit, left on purpose): the journal spots and the
        // restore rule compare the exact values the fader sent, and rounding here would change what a restored fader proves.
        // A memory on a rail tick (a throw that never left tick 0, say) makes a move to exactly 0 or 1 a no-op: it writes
        // nothing, and Cancel or the restore rule then closes the throw. A no-op is the safe side of the contract. The stop path
        // (CancelOwnedAsync) closes a sweep only when ToSliderTick(Position) > 0, so a restored sweep at a tick-0 Position is left
        // as it is there too, with nothing written (Sonnet QA round 15).
        Position = sweep != null ? resume.Position : 0;
        held = resume.Held;
        leftToOperator = resume.LeftToOperator;
        restored = resume.Restored && held != null;
        // What the journal holds for it, cleared through when it ends; a clearing the last connection could not write through
        // (refused as it left, or the file held) is written through at the first action (Sonnet QA rounds 5 and 6, agy QA round 7).
        journalOpen = held != null || sweep != null || resume.JournalOpen; // not for an operator's hand within the run
        // The debt crosses a reconnect (a dropped connection is the likeliest reason both writes failed), with its time:
        // repaid only before the next T-bar action, within the same 30 s (Sonnet QA round 17, finding 7).
        if (resume.StudioOwedAt != 0) { studioOwed = true; studioOwedAt = resume.StudioOwedAt; }
        needsReset = held != null; // a held sweep keeps the latch on the next connection too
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
            // A throw a bridge that ended (a crash, or ended with the panel) left in its journal: closed below only when OBS
            // proves it is the fader's and still open, otherwise left to the operator with zero writes (CloseRestoredAsync,
            // contract section 6).
            bool fromJournal = restored && sweep == null && held != null;
            // A held sweep from the last connection: closed by the one rule, never adopted or released again.
            if (sweep == null && held != null && allowAutoCloseout)
            {
                try
                {
                    if (await CloseRememberedCoreAsync(halfWay: true))
                    {
                        needsReset = false;
                        // On the Midi Fadester route only when the closer released it (a throw found ended is just forgotten).
                        if (fromJournal && (vendor == null || closerReleased)) said = "T-bar: closed the T-bar the last run left part-way in OBS.";
                    }
                }
                // An OBS that does not answer is said too, and the reconnect goes on to put a transition back (agy QA
                // round 6, finding 1b).
                catch (Exception e) when (e is InvalidOperationException or IOException) { said = "T-bar: " + e.Message; }
            }
            if (sweep != null)
            {
                var carried = sweep;
                double carriedPos = Position;
                // The Midi Fadester route: the closer decides by the throw's name (design 4.5); no reading of OBS's cursor here.
                double cursor = vendor != null ? 0.5 : await ReadCursorAsync();
                bool partWay = cursor is not (0 or 1), moving = false;
                if (partWay && vendor == null)
                {
                    // A cursor that moves is a transition OBS runs itself (someone clicked Transition meanwhile): not ours.
                    await DelayAsync(150);
                    moving = await ReadCursorAsync() != cursor;
                }
                if (moving)
                {
                    sweep = null; Position = 0; held = null;
                }
                // The Mac host: a sweep at a rail is over (nothing is written there); part-way it goes back to Program.
                else if (!allowAutoCloseout && !partWay)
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
                    // One closing path (agy QA round 7, finding 2): the carried sweep becomes a held one and is closed by
                    // the one rule, with the reconnect's half-way rule (contract section 6): no fallback of its own, no
                    // write replayed, no release sent twice.
                    bool finish = carriedPos >= 0.5;
                    // The latch goes with it, as for any held sweep, until the rule has closed it (agy QA round 8, finding 5).
                    held = new(carried, carriedPos, false, null); sweep = null; Position = 0; needsReset = true;
                    try
                    {
                        if (await CloseRememberedCoreAsync(halfWay: true))
                        {
                            needsReset = false;
                            if (partWay && (vendor == null || closerReleased)) said = finish ? "T-bar: finished Preview after the reconnect." : "T-bar: back to Program after the reconnect.";
                        }
                    }
                    catch (Exception e) when (e is InvalidOperationException or IOException)
                    {
                        said = e.Message == LeftPartWay ? "T-bar: " + LeftPartWay
                            : "T-bar: " + (finish ? "could not finish Preview after the reconnect." : "could not go back to Program after the reconnect.") + " " + e.Message +
                              // Forgotten (Program or Preview no longer the sweep's): there is nothing of it for Cancel to
                              // close; a T-bar stalled part-way is still Cancel's (Sonnet QA round 16, finding 4).
                              (held == null ? " If the T-bar in OBS is stuck part-way, press Cancel." : " Check OBS, then press Cancel.");
                    }
                }
            }
            try { await RepayAsync(); }
            catch (InvalidOperationException e) when (said.Length > 0) { throw new InvalidOperationException(said + " " + e.Message, e); }
            return said;
        }
        finally { Unlock(); }
    }

    /** A restored throw OBS does not prove is the fader's and still open: left to the operator, nothing written. */
    internal const string JournalLeftToOperator = "The last run ended during a T-bar move, and Fadester Companion cannot close that move for certain, so it leaves the T-bar to you. If OBS's T-bar is part-way, drag it to either end in OBS.";

    /**
     * A throw read back from the journal (a bridge ended mid-throw left it): one rule, read only until it proves itself
     * (agy QA rounds 3 and 4; contract section 6). It is written to only when OBS proves it is the fader's and still open:
     * not released, Studio Mode on, OBS's cursor part-way and steady (two reads 150 ms apart), Program and Preview still the
     * throw's, the same transition, and the slider read exactly on one of the journal's part-way positions near that
     * cursor. Then it is closed once from that position by the throw path (back to Program, or with halfWay a finish at
     * 0.5 and above): one release at most, the helper checking the tick it expects. Any other outcome, whatever stopped it
     * (no proof, a hand, an entry that could not be saved, a write refused or cancelled, a stop or a reconnect meanwhile,
     * a close that did not end cleanly), leaves the T-bar to the operator: the throw is forgotten, no later Cancel or stop
     * releases it, and the journal goes. So the throw never becomes an ordinary remembered one, and nothing but this one
     * proven close is ever written from a restored journal.
     */
    private async Task<bool> CloseRestoredAsync(Held h, bool halfWay, bool gesture = false)
    {
        // The Midi Fadester route (design 6): the closer and nothing else, after the sign-in fence, with the name the journal
        // holds and only on a tick the journal holds (CloseByNameAsync). An entry without a name, or a throw Midi Fadester does
        // not hold under that name, is left to the operator with nothing written.
        if (vendor != null)
        {
            try
            {
                if (h.Sweep.Id.Length == 0) throw LeaveRestored(null);
                return await CloseByNameAsync(h, halfWay ? null : false, gesture);
            }
            catch (LeftToOperatorException e) { throw LeaveRestored(e); }
            finally { restored = false; }
        }
        // Every way out is decided by this: before the helper confirms the close's first move, left to the operator; after
        // it, the fader's own throw, a cancellation included (agy QA round 6: a cancel after the release went out must keep
        // the released throw and its journal entry, or a later bridge could release it a second time).
        bool confirmed = false;
        try
        {
            double? spot = null;
            try { spot = await ProveRestoredAsync(h); }
            catch (Exception e) when (e is not OperationCanceledException) { } // OBS not answering: no proof
            if (spot is not double from) throw LeaveRestored(null);
            var clean = new Held(h.Sweep, from, false, null);
            restoredUnconfirmed = true;
            Exception? failure;
            Held? attempt = null;
            try { failure = await TryCloseHeld(clean, from, halfWay && from >= 0.5, a => attempt = a); }
            finally { confirmed = !restoredUnconfirmed; restoredUnconfirmed = false; }
            if (failure == null) { held = null; return true; }
            if (!confirmed)
            {
                if (failure is OperationCanceledException) throw failure; // left to the operator below
                throw LeaveRestored(failure);
            }
            // The helper confirmed the close's first move: the fader's own throw from here on, its failure handled as any
            // close that failed (agy QA round 5, finding 1): a recovery that closed it is a close. A cancellation keeps what
            // the close recorded (a released throw stays released, in memory and in the journal) and is rethrown.
            if (failure is InvalidOperationException { Message: LeftPartWay } && held == null) throw failure;
            if (sweep == null && held == null) { if (failure is OperationCanceledException) throw failure; return true; }
            sweep = null; Position = 0;
            if (held == null || ReferenceEquals(held, attempt)) held = clean;
            needsReset = true;
            if (failure is NativeRefusal operators && IsOperatorMovedSlider(operators)) throw LeaveToOperator(operators);
            throw failure;
        }
        catch (OperationCanceledException) when (!confirmed) { LeaveRestoredToOperator(); throw; }
        finally { restored = false; }
    }

    private InvalidOperationException LeaveRestored(Exception? cause)
    {
        LeaveRestoredToOperator();
        return new InvalidOperationException(JournalLeftToOperator, cause);
    }

    /** Forgotten, and the operator's from here on: no later Cancel or stop releases that T-bar (as for any left to them). */
    private void LeaveRestoredToOperator() { sweep = null; Position = 0; held = null; needsReset = false; leftToOperator = true; }

    /** The journal position OBS's slider sits on, when OBS proves the restored throw is the fader's and still open; else null. Only reads. */
    private async Task<double?> ProveRestoredAsync(Held h)
    {
        // The proof needs the slider read exactly. An entry naming a rail (a move to tick 0 or 1023 that may or may not
        // have landed) is never proved: closing it from where the slider sits could replay that move, or turn a cancel
        // into a finish (agy QA round 8). Left to the operator.
        if (h.Released || nativeMove == null || h.Spots().Any(at => ToSliderTick(at) is 0 or SliderMax)) return null;
        double first = await ReadCursorAsync();
        if (first is 0 or 1) return null;
        await DelayAsync(150);
        if (await ReadCursorAsync() != first) return null;
        var now = await ReadScenesAsync(); // throws with Studio Mode off: left to the operator
        if (!(now.Program == h.Sweep.Scenes.Program || now.Program == h.Sweep.Scenes.Preview) || now.Preview != h.Sweep.Scenes.Preview) return null;
        if (Field(await rpc("GetCurrentSceneTransition", null), "transitionUuid") != h.Sweep.Transition) return null;
        var near = h.Spots().Where(at => ToSliderTick(at) is > 0 and < SliderMax && Math.Abs(at - first) <= HandTolerance)
            .OrderBy(at => Math.Abs(at - first)).ToList();
        foreach (double at in near)
            if (await SliderAtAsync(at) == true) return at;
        return null;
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
            if (vendor != null)
            {
                // The Midi Fadester route (agy review r1, finding 4): kept only when Midi Fadester still holds this throw, by its
                // name, with the slider where the fader left it. A throw open under another name is the operator's.
                TbarAnswer read;
                try { read = await vendor.Read(false); }
                catch (Exception e) when (e is not OperationCanceledException)
                {
                    // Not verified: not carried on (agy review r2, note 6b); the T-bar is the operator's.
                    sweep = null; Position = 0; held = null; leftToOperator = true;
                    throw;
                }
                if (read.Open && sweep.Id.Length > 0 && read.Throw == sweep.Id && read.Tick == ToSliderTick(Position))
                    return "T-bar: still part-way after the reconnect. Turn the Dial to carry on, or press Cancel to go back to Program.";
                sweep = null; Position = 0; held = null;
                if (!read.Open) return "";
                leftToOperator = true;
                return "T-bar: " + LeftPartWay;
            }
            double cursor = await ReadCursorAsync();
            bool still = cursor is not (0 or 1);
            if (still)
            {
                await DelayAsync(150);
                still = await ReadCursorAsync() == cursor;
            }
            if (still) return "T-bar: still part-way after the reconnect. Turn the Dial to carry on, or press Cancel to go back to Program.";
            sweep = null; Position = 0; held = null;
            return "";
        }
        finally { Unlock(); }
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
    /** A Fade a throw lent is still owed back. */
    public bool OwesLentFade => owed is { Lent: true };

    /// <param name="repay">Give back a Fade the throw lent, as fader.cancel does (Sonnet QA round 12, finding 4). The
    /// stop path passes false: its settle step does that next (agy QA round 4, finding 4).</param>
    public async Task<bool> CancelOwnedAsync(bool repay)
    {
        await serial.WaitAsync(); selectSpentMs = 0; returnSpentMs = 0; await OweStudioAsync();
        try
        {
            bool closed = false;
            if (sweep != null && ToSliderTick(Position) > 0) { await CancelSweepAsync(); needsReset = false; closed = true; }
            // A remembered sweep only where an automatic close-out is allowed: the Mac host keeps the latch, and the
            // operator's Cancel decides there (contract section 5, macos_host; agy QA round 4, finding 3).
            else if (sweep == null && held != null && allowAutoCloseout) closed = await CloseRememberedCoreAsync();
            if (closed && repay) await RepayAsync();
            return closed;
        }
        finally { Unlock(); }
    }

    /**
     * Closes a sweep the fader lost track of but remembers (held), with one rule (Sonnet QA rounds 12 to 15, agy QA rounds
     * 4 to 7): act only on a T-bar that is at rest and not under the operator's hand, and only the way the throw path would.
     * The reconnect closes a sweep it carried by this rule too (halfWay), so there is one closing path (agy QA round 7,
     * finding 2).
     * - Look at OBS's cursor (LookAsync): any read outside the band of positions the fader's own moves could have left the
     *   slider at is a hand, moving or not: the operator's from then on (LeaveToOperator). Moving inside the band: left
     *   alone for now (LeftPartWay), the memory kept.
     * - At a rail (CloseAtRailAsync): at rest only with the Qt slider at 0 and Program on the sweep's own scene; a sweep
     *   never released that OBS still holds open at 0 gets its one release there (tick 0, a cancel); a slider away from 0,
     *   or one the helper cannot reach, keeps the memory and says so.
     * - Released (OBS accepted, or may have accepted, its release): waited for; then, if still open, the slider must be
     *   where a release leaves it or on the finish rail the fader wrote (read-only checks), and it is closed out over the
     *   WebSocket, finishing at 0.5 and above. Never cancelled or released again.
     * - OBS's transition changed meanwhile (a non-Fade transition across a reconnect): closed out over the WebSocket, as
     *   a lost slider (contract section 6).
     * - Otherwise the throw path from the spot nearest OBS's cursor: a cancel, or with halfWay a finish at 0.5 and above.
     *   If the helper finds the slider exactly at another spot (a write that landed late), it runs once more from there;
     *   anywhere else is the operator's.
     * Only with allowAutoCloseout (the Mac host keeps the latch for the operator's Cancel). Returns true when nothing of
     * the sweep is open any more; otherwise the memory and the latch stay as they were.
     */
    /// <param name="gesture">The operator's own Cancel (fader.cancel), not a close-out the app started (a stop, a Cue): on
    /// the Midi Fadester route its end wins over a release sent before whose answer was lost (Codex final review, finding 1).</param>
    private async Task<bool> CloseRememberedCoreAsync(bool halfWay = false, bool gesture = false)
    {
        // Every way a remembered throw is closed ends the fader's own transition: its start is not another's (agy review r2, 3).
        var closing = held?.Sweep;
        bool closed = await CloseRememberedInnerAsync(halfWay, gesture);
        if (closed && closing != null) EndedOwn(closing);
        return closed;
    }

    private async Task<bool> CloseRememberedInnerAsync(bool halfWay, bool gesture)
    {
        if (!allowAutoCloseout) return false;
        if (sweep != null || held is not { } h) return true;
        if (restored) return await CloseRestoredAsync(h, halfWay, gesture && !halfWay);
        // The Midi Fadester route (design 6): the closer, and none of the decision code below, which is today's path's.
        if (vendor != null) return await CloseByNameAsync(h, halfWay ? null : false, gesture && !halfWay);
        bool wasLatched = needsReset;
        var look = await LookAsync(h.Spots());
        if (look.Hand) throw LeaveToOperator(null);
        if (!look.Steady) throw new InvalidOperationException(LeftPartWay);
        double cursor = look.Cursor;
        if (h.Released)
        {
            bool finish = h.Position >= 0.5;
            string target = finish ? h.Sweep.Scenes.Preview : h.Sweep.Scenes.Program;
            // At rest only with Program where the release goes and the slider not away from 0 (agy QA round 7, finding 1).
            if (cursor is 0 or 1 && await ReleasedAtRestAsync(h.Sweep, target, cursor)) { held = null; needsReset = false; return true; }
            try { await WaitForReleaseRestAsync(h.Sweep, target); }
            catch (InvalidOperationException) { } // not at rest within its wait: read again below
            look = await LookAsync(h.Spots());
            if (look.Hand) throw LeaveToOperator(null);
            if (!look.Steady) throw new InvalidOperationException(LeftPartWay);
            cursor = look.Cursor;
            // At rest by OBS's scenes too: a busy OBS can still show the cursor where the throw was after it finished the
            // release (found by the fuzz self-test: the close-out toggled Studio Mode over a closed transition). The
            // memory stays while that cursor still reads part-way, so a later Cancel comes back here rather than taking it
            // for a stalled T-bar and releasing it a second time (found by the fuzz self-test too).
            if (await ReleasedAtRestAsync(h.Sweep, target, cursor))
            {
                needsReset = false;
                if (cursor is 0 or 1) held = null;
                return true;
            }
            // One check right before the close-out, from the last reads (agy QA round 11, finding 1: separate checks before it
            // could miss OBS catching up from a lagging cursor, and leave a transition open).
            // The slider: at 0, on the release's own finish rail (the release never ran: open at 1023), or a hand. A read
            // the helper cannot answer: OBS's cursor is looked at again, since a hand may have come since the last look.
            bool? parked = await SliderAtAsync(0);
            if (parked == null) await LookAgainAsync(h.Spots(), new InvalidOperationException(SliderUnreachable));
            bool sliderOpen = false;
            if (parked == false)
            {
                bool? onOwnRail = h.Position == 1 ? await SliderAtAsync(1) : false;
                if (onOwnRail == false) throw LeaveToOperator(null);
                // Away from 0 and not known to be on the fader's own rail: nothing can be closed safely.
                if (onOwnRail == null) { await LookAgainAsync(h.Spots(), new InvalidOperationException(SliderUnreachable)); throw new InvalidOperationException(SliderUnreachable); }
                sliderOpen = true;
            }
            // Then OBS's cursor and scenes, as they are now. At an end: open with the slider on the finish rail, or at 0 with
            // OBS still showing the destination as both Program and Preview (the release never reached OBS); only Studio
            // Mode off closes that. At 1 with one of the sweep's scenes as both and the slider out of reach: cannot tell
            // (agy QA round 11, findings 1 and 3). Otherwise OBS is at rest and its scenes are the operator's: the memory
            // goes, nothing is written, unless a close-out cut short left one scene as both (OBS at 1, the slider at 0).
            // A steady look, with hand detection: a cursor still moving, or a hand that came after the slider read, is left
            // alone (Sonnet QA round 20, finding 1).
            var lastLook = await LookAsync(h.Spots());
            if (lastLook.Hand) throw LeaveToOperator(null);
            if (!lastLook.Steady) throw new InvalidOperationException(LeftPartWay);
            double lastCursor = lastLook.Cursor;
            if (lastCursor is 0 or 1)
            {
                var last = await ReadScenesAsync();
                bool onDestination = last.Program == h.Sweep.Scenes.Preview && last.Preview == h.Sweep.Scenes.Preview;
                bool oneOfOurs = last.Program == last.Preview && (last.Program == h.Sweep.Scenes.Program || last.Program == h.Sweep.Scenes.Preview);
                // A cancel whose close-out turned Studio Mode off (Landed): at 0 with the destination as both, that is in an
                // OBS that shows 0 after an off the close-out cut short, not a release that never reached OBS; no Studio
                // Mode toggle over a transition the off closed: the line with the slider read at 0, "cannot reach" without
                // it (agy QA rounds 17 and 18). An Unknown off goes on as one that did not land, as in CloseAtRailAsync:
                // OBS 33 shows 1 after an off, so at 0 its transition is open and is closed here (agy QA round 18,
                // finding 1).
                if (!finish && lastCursor == 0 && onDestination && h.CancelOff == CancelOff.Landed)
                {
                    if (parked == null) throw new InvalidOperationException(SliderUnreachable);
                    if (parked == true) throw new InvalidOperationException(CancelCutShort);
                }
                sliderOpen |= lastCursor == 0 && onDestination;
                if (!sliderOpen && lastCursor == 1 && oneOfOurs && parked == null) throw new InvalidOperationException(SliderUnreachable);
                if (!sliderOpen)
                {
                    // OBS at 1 with the slider read at 0 and one of the sweep's scenes as both: the mark of a close-out cut
                    // short between turning Studio Mode off and on and cueing Preview, after a finish or a cancel alike (a
                    // cancel's close-out puts Program back, then cues Preview): Preview is cued. Anything else with one
                    // scene as both (at 0, the slider not read) may be the operator's guard and is left (Sonnet QA round 20,
                    // finding 2). For a cancel only with the origin as both (Sonnet QA round 21, finding 1): with the
                    // destination as both, the close-out was cut short before Program was put back; that is not closed, so
                    // the memory stays, nothing is written, and Fadester Companion says so.
                    if (!finish && lastCursor == 1 && parked == true && last.Program == last.Preview && last.Program == h.Sweep.Scenes.Preview)
                        throw new InvalidOperationException(CancelCutShort);
                    if (last.Program == last.Preview && lastCursor == 1 && parked == true && (finish || last.Program == h.Sweep.Scenes.Program))
                        await CueOtherSceneAsync(h.Sweep, last.Program);
                    held = null; needsReset = false;
                    return true;
                }
            }
            await CloseSweepOverWebSocketAsync(h.Sweep, finish, released: true, sliderOpen: sliderOpen);
            held = null; needsReset = false;
            return true;
        }
        if (cursor is 0 or 1)
        {
            await CloseAtRailAsync(h.Sweep, cursor, h.Position, h.Spots(), h.CancelOff);
            held = null; needsReset = false;
            return true;
        }
        double from = h.Spots().OrderBy(at => Math.Abs(at - cursor)).First();
        // Program or Preview no longer the sweep's (the operator cued another scene): not the fader's any more. Forgotten,
        // as the reconnect always did, so one Cancel can still release a T-bar stalled part-way (ReleaseStalledAsync,
        // with its slider check); nothing is written here.
        var now = await ReadScenesAsync();
        if (!(now.Program == h.Sweep.Scenes.Program || now.Program == h.Sweep.Scenes.Preview) || now.Preview != h.Sweep.Scenes.Preview)
        {
            held = null; needsReset = false;
            throw new InvalidOperationException("Program or Preview changed. Fader stopped without going to the new target.");
        }
        // OBS's transition changed meanwhile (a Cut chosen across a reconnect): the throw path cannot run (its ownership
        // check refuses), so it is closed out over the WebSocket as a lost slider (contract section 6). So is a finish of a
        // sweep with an uncertain write in its memory: finishing it through the slider would write towards a target an
        // uncertain write may already have had (contract section 4.2; found by the fuzz self-test).
        bool uncertain = h.LateTarget != null || h.EarlierTarget != null;
        if (Field(await rpc("GetCurrentSceneTransition", null), "transitionUuid") != h.Sweep.Transition || (halfWay && from >= 0.5 && uncertain))
        {
            // The slider read first: on none of the fader's own positions it is a hand (found by the fuzz self-test).
            var own = await SliderOnOwnSpotAsync(h.Spots(), cursor);
            if (own.Rail is double rail)
            {
                await CloseAtRailAsync(h.Sweep, rail, from, h.Spots(), h.CancelOff);
                held = null; needsReset = false;
                return true;
            }
            if (!own.Own) throw LeaveToOperator(null);
            try { await CloseSweepOverWebSocketAsync(h.Sweep, halfWay && from >= 0.5); }
            catch { needsReset = true; throw; }
            held = null; needsReset = false;
            try { await RepayAsync(); } catch (InvalidOperationException) { } // closing comes first; the debt stays recorded
            return true;
        }
        Held? attempt = null;
        Exception? failure = await TryCloseHeld(h, from, halfWay && from >= 0.5, a => attempt = a);
        // The slider exactly at the tick of another write that may have landed late: that write did land, and the close
        // runs once more from there.
        if (failure is NativeRefusal refusedLate && IsOperatorMovedSlider(refusedLate) && RefusedTick(refusedLate) is int tick &&
            h.Spots().Where(at => at != from).FirstOrDefault(at => ToSliderTick(at) == tick, -1) is double to and >= 0)
            failure = await TryCloseHeld(h, to, halfWay && to >= 0.5, a => attempt = a);
        if (failure == null) { held = null; return true; }
        // The attempt's own lost-slider check found a hand (LeaveToOperator): the operator is told, nothing is put back.
        if (failure is InvalidOperationException { Message: LeftPartWay } && held == null) throw failure;
        if (sweep == null && held == null) return true; // closed by the throw path's own close-out
        sweep = null; Position = 0;
        // Whatever the attempt recorded stands (a release it got accepted, a move that may land at 0); only an attempt
        // that recorded nothing gives the memory back as it was (agy QA round 6, finding 2).
        // Without the cancel mark: the attempt was a new close-out (Sonnet QA round 24, finding 6).
        if (held == null || ReferenceEquals(held, attempt)) held = h with { CancelOff = CancelOff.None };
        needsReset = wasLatched || needsReset;
        if (failure is NativeRefusal operators && IsOperatorMovedSlider(operators)) throw LeaveToOperator(operators);
        throw failure;
    }

    /**
     * The closer (the T-bar design v7, section 4.5), the one routine that closes a throw this fader remembers on the Midi Fadester
     * route: after an uncertain write, after a reconnect or restart, and for Cancel. It uses only the name this fader made for
     * the throw (h.Sweep.Id), never one it has just read.
     * 1. A fenced read. Not answered: stop, nothing written, the throw stays remembered (SliderUnreachable).
     * 2. Slider at tick 0: nothing to write. No throw open: it has ended and is forgotten. One open: not ours, the operator's.
     * 3. Midi Fadester's open throw must carry the remembered name, and the slider sit on a tick this fader put it on (the
     *    throw's spots and, once a release was sent, tick 1 or 1023). Not both: the operator's; forgotten, nothing written.
     * 4. One release from that tick to the wanted end: the operator's own Cancel (gesture), always back to Program, also over a
     *    take sent before whose answer was lost (it did not land: the throw is still open under this name; Codex final review,
     *    finding 1); otherwise a release already sent, its own end; else wantTake (null: half-way, by the tick). A Cancel is
     *    never answered with a take. When that earlier take did land (step 2: ended), nothing more is sent and Cancel came too
     *    late (closerTooLate). Saved as released (durably) before it is sent, put back if it is plainly refused. "Not yours": the
     *    operator's. Any other refusal: stop as in 1. Uncertain: the throw stays remembered as released.
     * Returns true when nothing of the throw is open any more; throws otherwise (LeftToOperatorException for the operator's).
     */
    /// <param name="gesture">wantTake is the operator's own gesture (a Cancel), not an end the app chose.</param>
    private async Task<bool> CloseByNameAsync(Held h, bool? wantTake, bool gesture = false)
    {
        var v = vendor!;
        closerReleased = false; closerTooLate = false;
        // A release that went out unanswered: the end it was sent with.
        bool sentTake = h.Released && h.Unanswered && h.Position >= 0.5;
        TbarAnswer read;
        try { read = await v.Read(true); }
        catch (Exception e) when (e is not OperationCanceledException) { needsReset = true; throw new InvalidOperationException(SliderUnreachable, e); }
        int tick = read.Tick;
        if (tick == 0)
        {
            if (read.Open) throw LeaveToOperator(null);
            // Ended. A release sent before whose answer was lost landed: what OBS did stands, and a gesture asking for the
            // other end came too late. Nothing more is sent.
            closerTooLate = gesture && h.Released && h.Unanswered && wantTake is bool asked && asked != sentTake;
            held = null; needsReset = false; return true;
        }
        var mine = h.Spots().Select(ToSliderTick).ToHashSet();
        if (h.Released) { mine.Add(1); mine.Add(SliderMax); }
        if (h.Sweep.Id.Length == 0 || read.Throw != h.Sweep.Id || !mine.Contains(tick)) throw LeaveToOperator(null);
        // A release that went out unanswered goes to its own end; a released entry the disk cannot tell from a refused one, back
        // to Program (Codex review r2, finding 4).
        // The operator's Cancel wins over an earlier release that did not land (Codex final review, finding 1): a Cancel is
        // never answered with a take.
        bool take = gesture && wantTake is bool explicitEnd ? explicitEnd && !(h.Released && !h.Unanswered)
            : h.Released ? sentTake : wantTake ?? tick >= (SliderMax + 1) / 2;
        var before = held;
        var releasing = new Held(h.Sweep, take ? 1 : 0, true, null, tick / (double)SliderMax) { Also = [.. h.Spots()] };
        Note(releasing, durable: true); // a release whose note is not on the disk is not sent (JournalRefusal)
        held = releasing;
        try { await v.Release(h.Sweep.Id, tick, take); }
        catch (TbarRefusal no) when (no.NotYours) { throw LeaveToOperator(no); }
        catch (TbarRefusal no)
        {
            // Put back on the disk before anything else: a refused release never stays recorded as released. If that cannot be
            // saved, the memory still knows it was refused (a later Cancel closes it to Program), latched; the disk's released
            // entry without Unanswered is closed to Program too (Codex r2, finding 4; agy r2, finding 1).
            held = before; needsReset = true;
            Note(before, durable: true);
            throw new InvalidOperationException(SliderUnreachable, no);
        }
        catch (Exception e) when (e is not OperationCanceledException)
        {
            // Uncertain: remembered (and saved, best effort) as a release that went out unanswered, with its end.
            needsReset = true;
            held = releasing with { Unanswered = true };
            try { Note(held, durable: true); } catch (JournalRefusal) { }
            throw;
        }
        catch { needsReset = true; throw; }
        held = null; needsReset = false; closerReleased = true;
        EndedOwn(h.Sweep);
        if (take) takeAt = Clock();
        return true;
    }
    /** The closer's last run sent its release and Midi Fadester carried it out (not only found the throw ended). */
    private bool closerReleased;
    /** The closer's last run found the throw ended by a release sent before, the other end from the operator's gesture. */
    private bool closerTooLate;
    /** Said when a Cancel finds the throw ended after Preview to Program was sent with its answer lost. Only what the fenced read
     *  proves (the T-bar at rest, nothing open): OBS finished it, or a hand took it back (agy review r1 on PR #91, note 2). */
    internal const string CancelTooLate = "Preview to Program was already sent and OBS's T-bar is at rest, so Cancel came too late and did nothing.";

    /**
     * A released sweep is at rest: Program is where its release goes, the slider is not away from 0, and Preview is another
     * scene (OBS 33 shows the destination as both while its manual transition is still open; found by the fuzz self-test).
     * With OBS's "swap scenes after a transition" off, Preview stays on Program after a finish: after a finish (the target
     * is the sweep's Preview), with OBS's cursor at 1 and the slider read at 0, that is rest too, and Preview is cued to
     * the sweep's other scene, as ConfirmNativeReleaseAsync does (Sonnet QA rounds 17 and 18). Anything else with Preview
     * on Program is not rest by this rule, and nothing is cued here; the caller's last check cues Preview only on the mark
     * of a close-out cut short (OBS at 1, the slider read at 0), after a finish or a cancel alike (Sonnet QA round 20).
     */
    private async Task<bool> ReleasedAtRestAsync(Sweep s, string target, double cursor)
    {
        var now = await ReadScenesAsync();
        if (now.Program != target) return false;
        bool? parked = await SliderAtAsync(0);
        if (parked == false) return false;
        if (now.Preview != now.Program) return true;
        // Preview on Program: rest only after a finish, at 1, with the slider read at 0 (swap scenes off). After a cancel,
        // or without that evidence, Preview on Program may be the operator's own guard: not rest, and nothing is cued
        // (Sonnet QA round 18, finding 1; agy QA round 10, finding 1).
        if (target != s.Scenes.Preview || cursor != 1 || parked != true) return false;
        await CueOtherSceneAsync(s, now.Program);
        return true;
    }

    /**
     * OBS's cursor at a rail for a sweep that was never released (Sonnet QA round 15, findings 2 and 5; agy QA round 7,
     * finding 1). A slider away from 0 may still hold the transition open (RailNotParked). At 0 with Program back on the
     * sweep's own scene, or at 1 with Preview on Program after OBS's own finish, nothing is open. At 0 with OBS still
     * showing the destination as Program (OBS 33 does while its manual transition runs), the transition is open at 0 and
     * gets the throw's one release there, which cancels (tick 0, contract section 3). A slider the helper cannot reach:
     * said, nothing written. Throws when it cannot close; the caller keeps the memory then.
     */
    private async Task CloseAtRailAsync(Sweep s, double cursor, double from, IEnumerable<double>? spots = null, CancelOff cancelOff = CancelOff.None)
    {
        var mine = (spots ?? [from]).ToList();
        bool? parked = await SliderAtAsync(0);
        var now = await ReadScenesAsync();
        // OBS 33 shows the destination as both Program and Preview while its manual transition is open; so does OBS after
        // a close-out cut short between turning Studio Mode off and on and putting the scenes back (then at 1, the slider
        // back at 0). Found by the fuzz self-test.
        bool onDestination = now.Program == s.Scenes.Preview && now.Preview == s.Scenes.Preview;
        // At rest with two different scenes, whatever they are: OBS is fine (the operator cut, finished or moved on, or a
        // close-out ended): the sweep is forgotten and nothing is written (agy QA round 8, finding 3).
        if (parked != false && now.Program != now.Preview) return;
        if (parked == false)
        {
            // The slider away from 0 with OBS no longer holding this sweep: not the fader's.
            if (!onDestination) throw LeaveToOperator(null);
            // On the finish rail the fader's own write took it to (it landed, unconfirmed): the throw was never released,
            // and its one release goes out there (tick 1023, a finish, as the pull meant; the slider write is not
            // repeated), then OBS must show it at rest (found by the fuzz self-test; agy QA round 8, finding 6).
            if (mine.Any(at => ToSliderTick(at) == SliderMax))
            {
                bool? onOwnRail = await SliderAtAsync(1);
                if (onOwnRail == null) throw new InvalidOperationException(SliderUnreachable);
                if (onOwnRail == true)
                {
                    var onRail = new Held(s, 1, true, null, from) { Also = SpotsOf(s) }; // sent at most once
                    Note(onRail, durable: true);
                    held = onRail;
                    await rpc("SetTBarPosition", new() { ["position"] = 1d, ["release"] = true });
                    await ConfirmReleaseRestAsync(s, s.Scenes.Preview);
                    takeAt = Clock();
                    held = null;
                    return;
                }
            }
            // On one of the fader's own part-way spots (its move landed and OBS has not drawn it yet): its own open
            // T-bar, not a hand; the memory stays (agy QA round 8, finding 6). Anywhere else: a hand.
            foreach (double at in mine.Where(at => ToSliderTick(at) is > 0 and < SliderMax))
            {
                bool? there = await SliderAtAsync(at);
                if (there == null) throw new InvalidOperationException(SliderUnreachable);
                if (there == true) throw new InvalidOperationException(RailNotParked);
            }
            throw LeaveToOperator(null);
        }
        // From here OBS shows one scene as both Program and Preview, and the slider is at 0 or out of reach.
        if (now.Program == s.Scenes.Program)
        {
            // A close-out cut short after it put Program back: only Preview is cued (nothing changes on Program), and only
            // at 1 with the slider read at 0; otherwise Preview on Program may be the operator's guard (Sonnet QA round 17,
            // finding 4).
            if (cursor == 1 && parked == null) throw new InvalidOperationException(SliderUnreachable); // as on the destination (Sonnet QA round 18, finding 4)
            if (cursor == 1 && parked == true) await CueOtherSceneAsync(s, now.Program);
            return;
        }
        if (!onDestination) return; // a scene that is not the sweep's: OBS's, nothing of the fader's is open
        // A slider the helper cannot reach: at 1 the transition may be open at 1023 or closed; at 0 a release could meet
        // a slider still part-way. Nothing is written (agy QA round 8, finding 1; Sonnet QA round 16, finding 3).
        if (parked == null) throw new InvalidOperationException(SliderUnreachable);
        if (cursor == 1)
        {
            // The slider back at 0 at 1: a close-out cut short after Studio Mode closed the transition. Preview is cued;
            // nothing is taken live (agy QA round 8, finding 4). Not after a cancel's own close-out: that was cut short
            // before Program was put back, so it is not closed; the memory stays and Fadester Companion says so (agy QA
            // round 14, finding 3; as for a released cancel, Sonnet QA round 21). An off that may have landed counts too:
            // the safe side, the operator's way back is one click (Sonnet QA round 24, finding 1).
            if (cancelOff != CancelOff.None) throw new InvalidOperationException(CancelCutShort);
            await CueOtherSceneAsync(s, now.Program);
            return;
        }
        // At 0, the slider at 0, OBS still holding this sweep's transition: open at 0, and the throw's one release goes out
        // there, which cancels (tick 0, contract section 3).
        // Not into a transition the fader's own off closed (an OBS that shows 0 after Studio Mode off): that is the cancel's
        // close-out cut short (Sonnet QA round 24, finding 2). An off that may have landed is released here as one that did
        // not: OBS 33 shows 1 after Studio Mode off, never 0, so at 0 its transition is still open (Sonnet QA round 23).
        if (cancelOff == CancelOff.Landed) throw new InvalidOperationException(CancelCutShort);
        // Sent at most once: from here on it is a released sweep, which keeps the cancel mark (an Unknown off may have
        // landed after all: agy QA round 17, finding 1).
        var releasing = new Held(s, 0, true, null, from) { Also = SpotsOf(s), CancelOff = cancelOff };
        Note(releasing, durable: true);
        held = releasing;
        await rpc("SetTBarPosition", new() { ["position"] = 0d, ["release"] = true });
        await ConfirmReleaseRestAsync(s, s.Scenes.Program);
        held = null;
    }

    /** Preview cued to the sweep's other scene when OBS shows one scene as both (Program is never changed here). */
    private async Task CueOtherSceneAsync(Sweep s, string program)
    {
        if (program != s.Scenes.Program && program != s.Scenes.Preview) return; // not the sweep's: left as it is
        await rpc("SetCurrentPreviewScene", new() { ["sceneUuid"] = program == s.Scenes.Program ? s.Scenes.Preview : s.Scenes.Program });
    }

    /** After a release: OBS at rest with Program where it goes and Preview another scene, and the slider not away from 0. */
    private async Task ConfirmReleaseRestAsync(Sweep s, string target)
    {
        for (int i = 0; i < 12; i++)
        {
            if (await ReadCursorAsync() is var at and (0 or 1) && await ReleasedAtRestAsync(s, target, at)) return;
            await DelayAsync(25);
        }
        throw new InvalidOperationException("OBS did not confirm the expected Program scene and transition state.");
    }

    /**
     * OBS's cursor over up to four reads 150 ms apart (Sonnet QA round 15, finding 1; agy QA round 7, finding 3): Hand when
     * any part-way read is outside the band of the fader's own spots (widened by HandTolerance; a release ends at a
     * rail), or a steady cursor sits away from every spot; Steady when two reads in a row agree.
     */
    private async Task<(bool Steady, bool Hand, double Cursor)> LookAsync(IEnumerable<double> spots)
    {
        var at = spots.ToList();
        double lo = at.Min() - HandTolerance, hi = at.Max() + HandTolerance;
        double cursor = await ReadCursorAsync();
        bool outside = cursor is > 0 and < 1 && (cursor < lo || cursor > hi);
        for (int look = 0; look < 3; look++)
        {
            await DelayAsync(150);
            double next = await ReadCursorAsync();
            outside |= next is > 0 and < 1 && (next < lo || next > hi);
            if (next == cursor) return (true, outside || (next is > 0 and < 1 && AwayFrom(next, at)), next);
            cursor = next;
        }
        return (false, outside, cursor);
    }

    /** After a slider read the helper could not answer: OBS's cursor again. A hand, or a cursor still moving, stops here. */
    private async Task LookAgainAsync(IEnumerable<double> spots, Exception cause)
    {
        var again = await LookAsync(spots);
        if (again.Hand) throw LeaveToOperator(cause);
        if (!again.Steady) throw new InvalidOperationException(LeftPartWay, cause);
    }

    private static bool IsNotParked(Exception e) =>
        e is InvalidOperationException and not NativeRefusal && e.Message.StartsWith("OBS did not park", StringComparison.Ordinal);

    /**
     * A hand has OBS's slider: the held sweep is the operator's from now on. It is forgotten and no later Cancel, stop or
     * close-out writes to it (leftToOperator); the latch goes too, since the T-bar part-way already keeps new throws out
     * (RequireIdleAsync). Found by the fuzz self-test: a memory put back after the hand was found let the next Cancel,
     * on a helper that then failed, close the slider out from under the hand with a Studio Mode toggle.
     */
    private InvalidOperationException LeaveToOperator(Exception? cause)
    {
        held = null; needsReset = false; leftToOperator = true;
        return new LeftToOperatorException(LeftPartWay, cause);
    }

    /**
     * Before a close-out over the WebSocket of a sweep never released: whether the Qt slider sits on one of the fader's own
     * positions (equal-tick reads). False only when the helper answered for every one and the slider was on none: a hand,
     * also one resting within HandTolerance of a position, which OBS's cursor alone cannot tell (found by the fuzz
     * self-test). No helper: true. A helper that fails on the way: OBS's cursor is looked at again, since a hand may have
     * come since the last look (found by the fuzz self-test); a cursor that moves or is away from the positions is not the
     * fader's; a steady one on them: true (the blind spot in the CHANGELOG).
     */
    private async Task<(bool Own, double? Rail)> SliderOnOwnSpotAsync(IEnumerable<double> spots, double near)
    {
        if (nativeMove == null) return (true, null);
        var mine = spots.ToList();
        // Nearest OBS's last cursor first: each wrong one costs a 600 ms read (Sonnet QA round 18, finding 3).
        foreach (int tick in mine.Select(ToSliderTick).Distinct().OrderBy(t => Math.Abs(t / (double)SliderMax - near)))
        {
            bool? there = await SliderAtAsync(tick / (double)SliderMax);
            if (there == true) return (true, null);
            if (there == null)
            {
                var again = await LookAsync(mine);
                // A hand seen is final, before anything else (agy QA round 11, finding 2).
                if (again.Hand) return (false, null);
                if (!again.Steady) throw new InvalidOperationException(LeftPartWay);
                // OBS ended the transition meanwhile (a hand took it to an end): the rail rule decides (agy QA round 10,
                // finding 2).
                if (again.Cursor is 0 or 1) return (true, again.Cursor);
                return (true, null);
            }
        }
        return (false, null);
    }

    /** Whether OBS's Qt slider sits at zero (a read; no helper: assumed). A helper that cannot see it: not known to be. */
    private async Task<bool> SliderParkedAsync() => await SliderAtAsync(0) == true;

    /** The self-tests' look at SliderAtAsync (the T-bar design v7, K10: true, false, or null for "cannot say"). */
    internal Task<bool?> SliderAtForTestAsync(double at) => SliderAtAsync(at);

    /** Whether OBS's Qt slider sits at this position's tick (equal ticks are only a read); null when the helper cannot say. */
    private async Task<bool?> SliderAtAsync(double at)
    {
        if (nativeMove == null) return true;
        try { await nativeMove(at, at); return true; }
        catch (InvalidOperationException e) when (IsNotParked(e)) { return false; }
        catch (NativeRefusal e) when (IsOperatorMovedSlider(e)) { return false; }
        catch (Exception e) when (e is not OperationCanceledException) { return null; }
    }

    /**
     * How far a steady OBS cursor may sit from a slider position the fader wrote and still be the fader's own (OBS's
     * manual transition follows the slider; not measured against a real OBS 33, so it is generous: about 30 ticks). The
     * helper sets the slider in one step, so a steady cursor is near where the slider was or where the write took it,
     * never between the two.
     */
    internal const double HandTolerance = 0.03;
    private static bool AwayFrom(double cursor, IEnumerable<double> spots) =>
        spots.All(at => Math.Abs(cursor - at) > HandTolerance);
    private static bool AwayFrom(double cursor, params double[] spots) => AwayFrom(cursor, (IEnumerable<double>)spots);

    private async Task<Exception?> TryCloseHeld(Held h, double from, bool finish, Action<Held> started)
    {
        sweep = h.Sweep; Position = from; needsReset = false;
        held = h with { Position = from, Also = [.. h.Spots()], CancelOff = CancelOff.None }; // a new close-out (agy QA round 15, finding 2)
        started(held);
        try
        {
            if (finish) await FinishSweepAsync();
            else await CancelSweepAsync();
            return null;
        }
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
        finally { Unlock(); }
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
        finally { Unlock(); }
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
        finally { Unlock(); }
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
        await serial.WaitAsync(); selectSpentMs = 0; returnSpentMs = 0; await OweStudioAsync();
        try
        {
            if (needsReset) throw new InvalidOperationException("The previous transition changed or could not be confirmed. Check OBS and cancel/reset the fader before using it again.");
            await RepayAsync();
            // Like a second Take press: a full pull from rest right after a take must not take straight back.
            if (ToSliderTick(target) == SliderMax && sweep == null && takeAt != 0 && ElapsedMs(takeAt) < 450) return false; // a full pull by tick (agy QA round 13)
            // No "parked at full" flag (Sonnet QA round 16, finding 1): the controller's trigger sends 1 once per pull and
            // nothing when it comes back to rest (PadTbar), so a second 1 is a new pull and must take; repeats within a
            // pull are the 450 ms double press above.
            await MoveAsync(target - Position);
            return true;
        }
        finally { Unlock(); }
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
        await serial.WaitAsync(); selectSpentMs = 0; returnSpentMs = 0; await OweStudioAsync();
        try
        {
            if (needsReset || route == TbarRoute.Off || DoublePress(pressedAt) || !await VersionSupportedAsync()) return null;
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
        finally { Unlock(); }
    }

    private static double Milliseconds(JsonNode? node) =>
        node is not JsonValue value ? 0 : value.TryGetValue<double>(out var d) ? d : value.TryGetValue<int>(out var i) ? i : 0;

    /// <summary>A second take within 450 ms of the last, or one pressed before the last went out.</summary>
    private bool DoublePress(long pressedAt) =>
        takeAt != 0 && ((pressedAt != 0 ? pressedAt : Clock()) - takeAt) * 1000.0 / Stopwatch.Frequency < 450;

    private async Task<bool> VersionSupportedAsync()
    {
        // Only today's path is tied to OBS 33 (design 1): Midi Fadester answers for its own OBS, and an off T-bar says so.
        if (route != TbarRoute.Today) return true;
        if (!supportedVersion) supportedVersion = IsSupportedObsVersion(Field(await rpc("GetVersion", null), "obsVersion"));
        return supportedVersion;
    }

    /// <param name="pressedAt">When the control was pressed (a Stopwatch timestamp), if known. A take or cut pressed while an
    /// earlier one still waited for OBS is then caught as a double press, though it runs only afterwards.</param>
    /// <param name="durationOverrideMs">Optional one-shot fade duration (50–20000 ms) computed by P1-4 quantized take.</param>
    /// <returns>An empty string, or for a take or cut that sent nothing, the line that says why.</returns>
    public async Task<string> DispatchAsync(string action, long pressedAt = 0, int? durationOverrideMs = null)
    {
        await serial.WaitAsync(); selectSpentMs = 0; returnSpentMs = 0; await OweStudioAsync();
        try
        {
            if (action == "fader.cancel")
            {
                closerTooLate = false;
                if (sweep != null) await CancelSweepAsync();
                // A sweep the fader still holds in memory: closed by the one rule, or left to the operator; a T-bar
                // there is never released by a Cancel (agy QA round 5, finding 2; Sonnet QA round 13, finding 3).
                else if (held != null)
                {
                    if (allowAutoCloseout) await CloseRememberedCoreAsync(gesture: true);
                    // The Mac host on the Midi Fadester route, a release that went out unanswered: the operator's own Cancel
                    // goes to the closer as on Windows (Codex review of the final fixes, r1): the fenced read first; still open
                    // under the fader's name, back to Program (never a take); ended, nothing sent, and after a lost Preview to
                    // Program the Cancel came too late. The host itself still closes nothing (no automatic close-out).
                    else if (vendor != null && held is { Released: true, Unanswered: true } sent)
                    {
                        bool closed = restored ? await CloseRestoredAsync(sent, halfWay: false, gesture: true) : await CloseByNameAsync(sent, false, gesture: true);
                        if (closed) EndedOwn(sent.Sweep);
                    }
                    // The Mac host: the operator's Cancel clears the latch without a write, as before; a T-bar it may
                    // have left part-way is then never release-written by a later Cancel (leftToOperator), and if it is
                    // part-way now the operator is told at once (Sonnet QA round 14, finding 3).
                    else
                    {
                        leftToOperator = true;
                        var h = held;
                        double at = await ReadCursorAsync();
                        // Part-way, or open at a rail (the slider away from 0, or at 0 with OBS still showing the
                        // destination as Program: a release that never reached OBS; found by the fuzz self-test).
                        bool? parked = at is 0 or 1 ? await SliderAtAsync(0) : false;
                        bool open = at is not (0 or 1) || parked == false;
                        if (!open)
                        {
                            var sc = await ReadScenesAsync();
                            bool onDestination = sc.Program == h.Sweep.Scenes.Preview && sc.Preview == h.Sweep.Scenes.Preview;
                            open = onDestination && (at == 0 || parked != true);
                        }
                        if (open) { needsReset = false; held = null; throw new InvalidOperationException(LeftPartWay); }
                        EndedOwn(h.Sweep); // over in OBS: its transition's start is the fader's own (agy review r3)
                    }
                }
                // With the latch set, this press only clears it: an unconfirmed write is never replayed for the operator.
                else if (!needsReset) await ReleaseStalledAsync();
                needsReset = false;
                // The one rule decides what it keeps (CloseRememberedCoreAsync); the Mac host's Cancel forgets.
                if (!allowAutoCloseout) held = null;
                await RepayAsync();
                // A release sent before (its answer lost) had already finished the throw: what OBS did stands (Codex final review,
                // finding 1).
                if (closerTooLate) return "T-bar: " + CancelTooLate;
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
        finally { Unlock(); }
    }

    /// <summary>The two button actions as people read them in Activity; the ids themselves are protocol names.</summary>
    internal static string Named(string action) => action == "take.cut" ? "Cut" : action == "take" ? "Preview to Program" : action;

    private static string Field(JsonObject value, string key) =>
        value[key]?.GetValue<string>() is { Length: > 0 } text ? text : throw new InvalidOperationException("OBS did not return " + key + ".");

    private async Task<Scenes> ReadScenesAsync()
    {
        if ((await rpc("GetStudioModeEnabled", null))["studioModeEnabled"]?.GetValue<bool>() != true)
            throw new InvalidOperationException("Enable Studio Mode in OBS before using Preview or the T-bar.");
        studioOwed = false; // OBS has Studio Mode on: nothing is owed
        var list = await rpc("GetSceneList", null);
        return new Scenes(Field(list, "currentProgramSceneUuid"), Field(list, "currentPreviewSceneUuid"));
    }

    /// <param name="afterBorrow">The check after the fader selected a Cut or lent a Fade itself: the check before it already
    /// looked at OBS as it was (agy review r2, finding 2).</param>
    private async Task RequireIdleAsync(bool afterBorrow = false)
    {
        double cursor = await ReadCursorAsync();
        if (cursor is not (0 or 1)) throw new InvalidOperationException(InProgress);
        // Today's path: obs-websocket's cursor is the selected transition's. A scene's own transition OBS runs on output 0 meanwhile
        // (it swaps one in for a scene with its own transition) leaves that cursor idle, so OBS's own word that another transition
        // runs is asked too. The Midi Fadester route reads output 0 itself (ReadCursorAsync).
        if (vendor != null || Transitions is not { } watch) return;
        var running = watch.Names();
        string? selected = null;
        if (running.Count > 0)
        {
            selected = await ReadTransitionNameAsync();
            if (running.Any(name => name != selected)) throw new InvalidOperationException(InProgress);
        }
        // Until OBS's events have shown a transition since the connection, they cannot say whether one that started before is
        // still running (Codex review r1 and r2, finding 5). Only a Program scene with a transition of its own can run one the
        // cursor does not show: then nothing starts until OBS shows a transition (its Transition button, any start and end) or
        // the scene's own transition is the selected one. Evidence only, never time.
        if (!afterBorrow && !watch.SeenSinceConnect)
        {
            string program = (await rpc("GetCurrentProgramScene", null))["sceneUuid"]?.GetValue<string>() ?? "";
            var own = await rpc("GetSceneSceneTransitionOverride", new() { ["sceneUuid"] = program });
            if (own["transitionName"]?.GetValue<string>() is { Length: > 0 } name && name != (selected ??= await ReadTransitionNameAsync()))
                throw new InvalidOperationException(ProgramOwnTransition); // its own line: Cancel does not clear this
        }
    }

    /** A throw of the fader's own has ended: its transition's start is not another's (RunningTransitions). */
    private void EndedOwn(Sweep s)
    {
        // Only on the connection the throw started on, and only its own exact start (Codex review r4, r5): never another of that name.
        if (s.StartClaim is { } claim && ReferenceEquals(claim.Watch, Transitions)) claim.Watch.Forget(claim);
    }

    internal const string InProgress = "OBS already has a transition in progress. If the T-bar is stuck part-way, press Cancel.";
    /** Right after connecting, the Program scene's own transition may still be running unseen (RequireIdleAsync): OBS must show a
     *  transition first. */
    internal const string ProgramOwnTransition = "OBS's Program scene has its own transition. When Preview is ready, click Transition in the middle of OBS's Studio Mode view once (this sends Preview to Program), then try again.";
    /** The T-bar refused for the OBS version, on today's path only (design 7). */
    internal const string VersionLine = "The T-bar works with OBS 33, or with Midi Fadester installed. With this OBS, use Preview to Program and Cut.";

    /// <summary>
    /// Cancel with no sweep of our own: a T-bar that sits part-way and does not move was left by an earlier run or a
    /// lost connection, and nothing else here could ever clear it. A transition OBS is running itself moves, and is
    /// left alone. The release returns to the Program the throw started from; it cannot take.
    /// </summary>
    private async Task ReleaseStalledAsync()
    {
        double cursor = await ReadCursorAsync();
        if (cursor is 0 or 1) { leftToOperator = false; return; }
        // On the Midi Fadester route and with the T-bar off nothing is released that the fader does not remember: a throw it lost
        // track of is the closer's (CloseByNameAsync) or the operator's (design 6: the existing "left part-way" line).
        if (route != TbarRoute.Today) throw new InvalidOperationException(LeftPartWay);
        // A T-bar the fader may have left part-way after a write it could not confirm is the operator's to move: no
        // release is written against it (contract section 3.3; Sonnet QA round 13, finding 3).
        if (leftToOperator) throw new InvalidOperationException(LeftPartWay);
        await DelayAsync(150);
        if (await ReadCursorAsync() != cursor) return;
        // OBS's release reads the Qt slider: one a hand holds part-way (or one the helper cannot see) is never released
        // (contract section 3.3; found by the fuzz self-test). Only a slider parked at zero is released, which cancels.
        if (!await SliderParkedAsync()) throw new InvalidOperationException(LeftPartWay);
        // Still where it was: a T-bar OBS ended meanwhile (a hand let go at an end) gets no release (found by the fuzz
        // self-test).
        if (await ReadCursorAsync() != cursor) return;
        await rpc("SetTBarPosition", new() { ["position"] = 0d, ["release"] = true });
        for (int i = 0; i < 12; i++)
        {
            if (await ReadCursorAsync() is 0 or 1) return;
            await DelayAsync(25);
        }
        // OBS only releases at a rail: its own slider is still part-way, and only a hand can move that one safely.
        throw new InvalidOperationException("The T-bar in OBS is part-way and did not release. Drag it to either end in OBS.");
    }

    private async Task<double> ReadCursorAsync()
    {
        // The Midi Fadester route: output 0's own transition, the one actually in use (design 5). Open (running, not at its end)
        // reads part-way, also a throw that started and still reads 0; anything else is at rest, 0 or 1.
        if (vendor != null)
        {
            var at = await vendor.Read(false);
            return at.Open ? Math.Clamp(at.Cursor, 1e-6, 1 - 1e-6) : at.Cursor >= 0.5 ? 1 : 0;
        }
        return (await rpc("GetCurrentSceneTransitionCursor", null))["transitionCursor"]?.GetValue<double>()
            ?? throw new InvalidOperationException("OBS did not report its transition cursor.");
    }

    /**
     * The one way in on the Midi Fadester route and with the T-bar off (design 4.2): this fader's own rpc never sends
     * SetTBarPosition or Studio Mode off, whatever asks; each is refused before it is written, as a request never sent.
     */
    internal static Func<string, JsonObject?, Task<JsonObject>> OneWayIn(Func<string, JsonObject?, Task<JsonObject>> inner) =>
        // Studio Mode passes only when it is explicitly turned on (Sonnet r1 nit): an odd or missing value is refused too.
        (name, data) => name == "SetTBarPosition" || (name == "SetStudioModeEnabled" && !(data?["studioModeEnabled"] is JsonValue on && on.TryGetValue(out bool enabled) && enabled))
            ? Task.FromException<JsonObject>(ObsCall.NotSent(new IOException($"{name} was not sent: the T-bar goes only through Midi Fadester's requests on this connection.")))
            : inner(name, data);

    /** On the Midi Fadester route, an equal-value call: read and compare, with today's loop (design 4.3; NativeTBar.MoveAsync).
     *  A slider elsewhere did not park; a read refused is a refusal (SliderAtAsync: "cannot say"). */
    private async Task VendorAtAsync(double at)
    {
        int want = ToSliderTick(at);
        for (int attempt = 0; attempt < 24; attempt++)
        {
            if ((await vendor!.Read(false)).Tick == want) return;
            await DelayAsync(25);
        }
        throw new InvalidOperationException("OBS did not park the native slider at the expected position.");
    }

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
            await RequireIdleAsync(afterBorrow: true);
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
        // Rails and rest by slider tick, as everywhere else (agy QA round 12): a target that rounds to tick 1023 is a finish, one
        // that rounds to tick 0 from an open throw is a cancel (both released), and a Dial or key step forward from rest moves at least one
        // tick (a step smaller than a tick would write nothing and leave a throw that never started).
        if (ToSliderTick(next) == SliderMax) next = 1;
        else if (ToSliderTick(next) == 0 && ToSliderTick(Position) > 0) next = 0;
        else if (ToSliderTick(next) == 0 && ToSliderTick(Position) == 0 && next > Position && snapToRail) next = 1.0 / SliderMax; // a step, not the trigger (agy QA round 14)
        // A step smaller than a tick mid-throw (a Dial or key step) moves one tick its way; an absolute move (the trigger) to the
        // same tick moves nothing. So no move is ever written with equal ticks, which the helper would take for a read
        // (agy QA round 13).
        else if (ToSliderTick(next) == ToSliderTick(Position) && next != Position && snapToRail)
        {
            int tick = Math.Clamp(ToSliderTick(Position) + Math.Sign(delta), 0, SliderMax);
            next = tick == SliderMax ? 1 : tick == 0 && ToSliderTick(Position) > 0 ? 0 : (double)tick / SliderMax;
        }
        // Repeated ticks towards a parked rail cannot start a second take. On the Midi Fadester route a throw open at tick 1023 (a
        // take from rest whose release was refused) is still released by the next full pull or forward turn (agy review r1, 3).
        if (ToSliderTick(next) == ToSliderTick(Position) && !(vendor != null && sweep != null && ToSliderTick(next) == SliderMax)) return;
        if (sweep == null)
        {
            if (!await VersionSupportedAsync())
                throw new InvalidOperationException(VersionLine);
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
            sweep = new Sweep(scenes, Field(transition, "transitionUuid"))
            {
                Id = Guid.NewGuid().ToString("D"), TransitionName = Field(transition, "transitionName"),
                StartClaim = Transitions?.ClaimNext(Field(transition, "transitionName"))
            };
            if (owed is { Lent: true, For: null } lentFor) owed = lentFor with { For = sweep };
            held = null; leftToOperator = false;
        }
        bool firstMove = ToSliderTick(Position) == 0; // from rest by tick (agy QA round 11)
        var opening = firstMove ? sweep : null;
        try
        {
            await MoveFromAsync(next, firstMove);
        }
        catch
        {
            // A first move that never opened the throw (refused, abandoned, nothing held of it): its claim on a start goes, so it
            // can never take a later throw's start (Codex review r6).
            if (opening?.StartClaim is { } claim && !ReferenceEquals(sweep, opening) && !ReferenceEquals(held?.Sweep, opening)) claim.Watch.Release(claim);
            throw;
        }
    }

    private async Task MoveFromAsync(double next, bool firstMove)
    {
        try
        {
            if (next == 0) { await CancelSweepAsync(); await RepayAsync(); return; }
            if (next == 1) { await FinishAndReturnAsync(); return; }
            await CheckOwnershipAsync();
            await WritePositionAsync(next, false);
        }
        catch (Exception e) when (firstMove && !needsReset && e is NativeRefusal or JournalRefusal)
        {
            // The helper wrote nothing, or nothing was sent for want of its note (no latch was set), so a Fade lent for
            // this sweep goes back at once (agy QA of the Codex r1 fixes, finding 2).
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
                await DelayAsync(25);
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
        bool active = ToSliderTick(activePos) > 0 || activeInObs; // at rest by tick, as Snapshot and Persist judge it
        bool rpcCompleted = false;
        try
        {
            if ((await rpc("GetStudioModeEnabled", null))["studioModeEnabled"]?.GetValue<bool>() != true)
            {
                rpcCompleted = true;
                throw new InvalidOperationException("Enable Studio Mode in OBS before using Preview or the T-bar.");
            }
            studioOwed = false; // OBS has Studio Mode on: nothing is owed
            var list = await rpc("GetSceneList", null);
            var current = new Scenes(Field(list, "currentProgramSceneUuid"), Field(list, "currentPreviewSceneUuid"));
            string currentTransition = Field(await rpc("GetCurrentSceneTransition", null), "transitionUuid");
            double cursor = active ? await ReadCursorAsync() : 0;
            rpcCompleted = true;
            // OBS 33 announces the destination as Program as soon as its manual transition starts.
            bool programMatches = current.Program == own.Scenes.Program || (active && current.Program == own.Scenes.Preview);
            // The throw's own transition came to rest (a hand took it to an end): it is over in OBS (agy review r3). Only while that
            // transition is still the selected one: another selected transition's idle cursor proves nothing (Codex review r4).
            if (active && cursor is 0 or 1 && currentTransition == own.Transition) EndedOwn(own);
            if (!programMatches || current.Preview != own.Scenes.Preview ||
                currentTransition != own.Transition ||
                (active && cursor is not (> 0 and < 1)))
                throw new InvalidOperationException("Program, Preview or transition changed. Fader stopped without going to the new target.");
        }
        // Only reads, cut short (a stop step past its cap, or an action given up at the stop's deadline) before any of
        // them answered: nothing changed in OBS or here, so the sweep stays as it was and the stop's cancel still closes
        // it (agy QA round 2, finding 2).
        // A sweep that has not moved yet (its first move's check) holds nothing in OBS: it is dropped, so the stop's
        // settle can still give back a Fade it lent (agy QA round 3, finding 1).
        catch (OperationCanceledException) when (!rpcCompleted) { if (!active) sweep = null; throw; }
        // Midi Fadester's read refused (or the gate refused it before it went): nothing changed, the step is dropped and the throw
        // stays as it was, as for a refused write (agy review r1, finding 1).
        catch (TbarRefusal) when (!rpcCompleted) { if (ToSliderTick(activePos) == 0) sweep = null; throw; }
        catch
        {
            if (!rpcCompleted && ToSliderTick(activePos) > 0) held = HeldAt(own, activePos, null);
            Disarm();
            throw;
        }
    }

    private void Disarm() { sweep = null; Position = 0; needsReset = true; }

    /** A refusal for a slider not where the fader left it: Windows' helper (NativeSlider.cpp, "T-bar moved; actual N")
     *  or the Mac's (Protocol.swift, "guard: external movement: actual N, expected M"), both in ticks (agy QA round 7,
     *  finding 4). */
    private static bool IsOperatorMovedSlider(Exception e) =>
        e is TbarRefusal { NotYours: true } ||
        e is NativeRefusal and not TbarRefusal && (e.Message.StartsWith("T-bar moved", StringComparison.Ordinal) ||
                               e.Message.StartsWith("guard: external movement", StringComparison.Ordinal));

    /// <param name="released">OBS accepted the release at <paramref name="atPosition"/> (a rail) and only the check that
    /// its slider parked failed: the transition is ending on its own, so it is given time to come to rest before any
    /// Studio Mode toggle.</param>
    private async Task RecoverLostNativeThrowAsync(Sweep broken, double atPosition, Exception cause, bool released = false, double? releasedFrom = null)
    {
        sweep = null;
        Position = 0;
        needsReset = false;
        // Kept until the close-out has succeeded: a Leave() meanwhile (a reconnect) hands the open sweep on (agy QA,
        // 2026-11-27, finding 2), so the next connection can still close it. A late target a write left is kept.
        var keep = released ? new Held(broken, atPosition, true, null, releasedFrom) { Also = SpotsOf(broken) } : HeldAt(broken, atPosition, null);
        held = keep;
        bool finish = atPosition >= 0.5, hand = false;
        if (vendor != null)
        {
            // The Midi Fadester route (design 6): the closer, with the end the lost write was going for (a release's own end;
            // otherwise as today, by where the throw was). It keeps the memory when it cannot close.
            try { await CloseByNameAsync(keep, finish); }
            catch (LeftToOperatorException) { throw; }
            catch { needsReset = true; throw; }
            EndedOwn(broken);
            try { await RepayAsync(); } catch (Exception) { } // closing comes first; any owed transition stays recorded
            throw new InvalidOperationException(finish
                ? "The OBS T-bar slider was lost mid-throw; finished Preview automatically."
                : "The OBS T-bar slider was lost mid-throw; returned to Program automatically.", cause);
        }
        try
        {
            // A released sweep: the one rule's released branch, which waits for OBS, checks rest by the scenes and the
            // slider, and closes an open rail with Studio Mode off and on (agy QA round 8, finding 2).
            if (released) await CloseRememberedCoreAsync(); // it decides what it keeps (a stale cursor keeps the memory)
            // A steady cursor away from where the throw was and from where its write was going is a hand the failed
            // helper could not report (found by the fuzz self-test). Nothing is closed out under it.
            else if (await LookAsync(keep.Spots()) is var look && look.Hand) hand = true;
            // A cursor that moves inside the fader's own band (OBS's own transition, or a hand not yet clear of it): left
            // alone, never closed out under it (Sonnet QA round 15, finding 1; agy QA round 7, finding 3).
            else if (!look.Steady) throw new InvalidOperationException(LeftPartWay, cause);
            // Not released and OBS's cursor at an end: at rest only as CloseAtRailAsync says (the slider at 0, Program
            // on the sweep's own scene), and a transition still open at 0 gets the throw's one release (Sonnet QA round
            // 15, finding 2; an unreleased slider at 1023 or 0 may report a rail: Sonnet QA round 14, finding 7).
            else if (!released && look.Cursor is 0 or 1) { await CloseAtRailAsync(broken, look.Cursor, atPosition, keep.Spots()); held = null; }
            // The slider read first: on none of the fader's own positions it is a hand the cursor could not show (found by
            // the fuzz self-test); a transition OBS ended meanwhile goes by the rail rule (agy QA round 10, finding 2).
            else if (await SliderOnOwnSpotAsync(keep.Spots(), look.Cursor) is var own && own.Rail is double rail)
            { await CloseAtRailAsync(broken, rail, atPosition, keep.Spots()); held = null; }
            else if (!own.Own) hand = true;
            else
            {
                await CloseSweepOverWebSocketAsync(broken, finish, released);
                held = null;
            }
        }
        // A hand found on the way (LeaveToOperator): final, the memory and the latch stay as it left them (agy QA round 9,
        // finding 1: restoring them let a later Cancel or Quit toggle Studio Mode under that hand).
        catch (LeftToOperatorException) { throw; }
        catch
        {
            // A release the close-out sent meanwhile (CloseAtRailAsync, the WebSocket-only cancel) stays recorded: the
            // memory from before it would let a later Cancel release a second time (found by the fuzz self-test).
            var cancelOff = held is { } marked && ReferenceEquals(marked.Sweep, broken) ? marked.CancelOff : CancelOff.None;
            if (held is not { Released: true } sent || !ReferenceEquals(sent.Sweep, broken)) held = keep with { CancelOff = cancelOff };
            Disarm();
            throw;
        }
        if (hand) throw LeaveToOperator(cause);
        EndedOwn(broken); // closed: its transition's start is the fader's own (agy review r2, finding 3)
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
    private async Task WaitForReleaseRestAsync(Sweep s, string targetProgram)
    {
        var started = Clock();
        do
        {
            // Rest as ReleasedAtRestAsync says: Preview another scene (OBS 33 shows the destination as both while its manual
            // transition is still open; agy QA round 8, finding 2), or cued so with "swap scenes" off (Sonnet QA round 17).
            if (await ReadCursorAsync() is var at and (0 or 1) && await ReleasedAtRestAsync(s, targetProgram, at)) return;
            await DelayAsync(35);
        } while (ElapsedMs(started) < ReleaseRestWaitMs);
    }

    /// <param name="released">OBS already accepted this sweep's release: no release is written again (agy QA round 6, finding 4).</param>
    /// <param name="sliderOpen">The Qt slider was read away from 0 while OBS reports its cursor at a rail: the transition
    /// is still open, and Studio Mode is turned off and on to close it (agy QA round 7, finding 1).</param>
    private async Task CloseSweepOverWebSocketAsync(Sweep broken, bool finish, bool released = false, bool sliderOpen = false)
    {
        // The cancel mark describes the last close-out started: a new one (a finish, or a cancel whose off has not landed
        // yet) clears it (agy QA round 15, finding 2).
        if (held is { CancelOff: not CancelOff.None } stale && ReferenceEquals(stale.Sweep, broken)) held = stale with { CancelOff = CancelOff.None };
        var current = await ReadScenesAsync();
        bool programOurs = current.Program == broken.Scenes.Program || current.Program == broken.Scenes.Preview;
        if (!programOurs || (current.Preview != broken.Scenes.Preview && current.Preview != broken.Scenes.Program))
            throw new InvalidOperationException("Program or Preview changed during T-bar recovery.");

        double cursor = await ReadCursorAsync();
        // Never released, the slider not known open, and OBS at an end with two scenes: OBS ended the transition itself
        // (a hand took it there); Program is not switched over it (agy QA round 10, finding 2).
        if (!released && !sliderOpen && cursor is 0 or 1 && current.Program != current.Preview) return;
        if (finish)
        {
            if (cursor is > 0 and < 1 || sliderOpen) await StudioOffAndBackAsync();
            current = await ReadScenesAsync();
            if (current.Program != broken.Scenes.Preview)
                await rpc("SetCurrentProgramScene", new() { ["sceneUuid"] = broken.Scenes.Preview });
            await ConfirmProgramAsync(broken.Scenes.Preview, parked: true);
            current = await ReadScenesAsync();
            if (current.Preview != broken.Scenes.Program)
                await rpc("SetCurrentPreviewScene", new() { ["sceneUuid"] = broken.Scenes.Program });
            takeAt = Clock();
        }
        else
        {
            if (cursor is > 0 and < 1 || sliderOpen)
            {
                if (nativeMove == null && !released && !sliderOpen)
                {
                    // Sent at most once: a memory kept from here on holds it as released.
                    if (held is { } before && ReferenceEquals(before.Sweep, broken))
                    {
                        var releasing = before with { Released = true, Position = 0, LateTarget = null };
                        Note(releasing, durable: true);
                        held = releasing;
                    }
                    await rpc("SetTBarPosition", new() { ["position"] = 0d, ["release"] = true });
                    for (int i = 0; i < 4; i++)
                    {
                        if (await ReadCursorAsync() is 0 or 1) break;
                        await DelayAsync(25);
                    }
                }
                if (await ReadCursorAsync() is > 0 and < 1 || sliderOpen)
                {
                    // What is known of the off is recorded on the memory before Studio Mode goes back on: cut short after a
                    // Landed or Unknown off, OBS shows the destination as both, which is then not a rest to cue (agy QA
                    // round 14, finding 3; StudioOffAndBackAsync says how the off is told).
                    await StudioOffAndBackAsync(off =>
                    {
                        if (off != CancelOff.None && held is { } mark && ReferenceEquals(mark.Sweep, broken)) held = mark with { CancelOff = off };
                    });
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

    /** A move to a rail: to tick 0 or 1023, whatever the value that rounds there (agy QA round 9). */
    private static bool IsRail(double value) => ToSliderTick(value) is 0 or SliderMax;

    /**
     * A move or a release on the Midi Fadester route (design 6, "Writing"), with the throw's name:
     * - a move as today, through the backend, noted first (durably from rest and to a rail);
     * - a release with the throw above tick 0: one release from Position to its end (value 1: take), no move to the rail
     *   first; the parking check after it stays;
     * - a take from rest: the opening move 0 to 1023 first (noted as a first move; Position becomes 1), then the release;
     * - a cancel from rest: nothing is sent.
     * A refusal wrote nothing: from rest the sweep ends (as today's refusal); mid-throw the step is dropped, the sweep and
     * Position stay, and the note goes back to open at Position; "not yours any more" lets the throw go as today's refusal
     * does (the operator's only when no held throw is being closed). An uncertain move mid-throw goes to the closer
     * (RecoverLostNativeThrowAsync); an uncertain release is remembered as released, with its end and where it was released
     * from, never written again blindly.
     */
    private async Task WriteVendorAsync(double value, bool release)
    {
        var activeSweep = sweep ?? throw new InvalidOperationException("No manual sweep.");
        double activePos = Position;
        int fromTick = ToSliderTick(activePos), toTick = ToSliderTick(value);
        if (release && fromTick == 0)
        {
            if (toTick == 0) return;
            await WriteVendorAsync(1, release: false);
            Position = 1; activePos = 1; fromTick = SliderMax;
        }
        if (!release && toTick == 0) throw new InvalidOperationException("No manual sweep.");
        bool released = false, releaseNoted = false;
        try
        {
            if (!release)
            {
                Persist(value, durable: fromTick == 0 || IsRail(value));
                await vendor!.Move(activeSweep.Id, fromTick, toTick);
                return;
            }
            Persist(value, releasing: true, durable: true);
            releaseNoted = true;
            await vendor!.Release(activeSweep.Id, fromTick, toTick == SliderMax);
            released = true;
            await nativeMove!(0, 0); // the parking check
        }
        catch (TbarRefusal no) when (!released && no.NotYours)
        {
            if (fromTick > 0 && held == null) leftToOperator = true;
            sweep = null; Position = 0;
            throw;
        }
        catch (TbarRefusal) when (!released && !release && fromTick == 0)
        {
            sweep = null; Position = 0;
            throw;
        }
        catch (JournalRefusal) when (release && !releaseNoted)
        {
            // The release's note was not saved: nothing went to OBS or to the disk, the throw is open at Position as before
            // (agy review r2, finding 1).
            throw;
        }
        catch (Exception e) when (!released && e is TbarRefusal)
        {
            // Dropped: nothing was written, the throw is open at Position as before. A release was noted durably first, so its
            // undoing is durable too. One that cannot be saved latches the fader, the throw still open in memory (a Cancel then
            // closes it to Program); the disk's released entry without Unanswered is closed to Program too (Codex r2, 4).
            if (!release) { Persist(); throw; }
            try { Persist(durable: true); }
            catch (JournalRefusal) { needsReset = true; throw; }
            throw;
        }
        catch (JournalRefusal) when (!release && fromTick == 0)
        {
            sweep = null; Position = 0;
            throw;
        }
        catch (Exception e) when (!release && fromTick > 0 && allowAutoCloseout && e is not JournalRefusal and not OperationCanceledException)
        {
            held = HeldAt(activeSweep, activePos, value);
            await RecoverLostNativeThrowAsync(activeSweep, activePos, e);
            throw; // never reached: the recovery always throws
        }
        catch (Exception e)
        {
            // A release that went out and was not answered: saved so (best effort), with its end (Codex review r2, finding 4).
            if (release && !released)
            {
                held = new(activeSweep, value, true, null, activePos) { Also = SpotsOf(activeSweep), Unanswered = true };
                try { Note(held, durable: true); } catch (JournalRefusal) { }
            }
            else if (release) held = new(activeSweep, value, true, null, activePos) { Also = SpotsOf(activeSweep) };
            else if (fromTick > 0) held = HeldAt(activeSweep, activePos, e is JournalRefusal ? null : value);
            else if (toTick > 0) held = new(activeSweep, value, false, value);
            Disarm();
            throw;
        }
    }

    private async Task WritePositionAsync(double value, bool release)
    {
        if (vendor != null) { await WriteVendorAsync(value, release); return; }
        var activeSweep = sweep;
        double activePos = Position;
        bool sent = false, dispatched = false; // dispatched: a move went to the helper or OBS (only then a late target)
        bool nativeFailed = false;
        bool released = false, releaseSent = false;
        try
        {
            // Setting the actual Qt slider drives OBS's TBarChanged signal and moves the visible handle.
            if (nativeMove != null)
            {
                // The first move of a throw and a move to a rail are on the disk before they are sent.
                Persist(value, durable: ToSliderTick(Position) == 0 || IsRail(value)); // the first move from rest (tick 0), or to a rail
                dispatched = true;
                try { await nativeMove(Position, value); }
                catch { nativeFailed = true; throw; }
                sent = true;
                // The helper confirmed the move: a restored throw is the fader's own from here on, so a recovery after it
                // runs as for any throw (agy QA round 5, finding 1).
                if (restoredUnconfirmed) { restoredUnconfirmed = false; restored = false; }
            }
            if (nativeMove == null || release)
            {
                Persist(value, releasing: release, durable: release || ToSliderTick(Position) == 0 || IsRail(value));
                if (nativeMove == null) { sent = true; dispatched = true; }
                releaseSent = release;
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
        catch (Exception ex) when (allowAutoCloseout && nativeFailed && activeSweep != null && (ToSliderTick(activePos) > 0 || released) && !IsOperatorMovedSlider(ex) && !restoredUnconfirmed)
        {
            // A move that was not released may still land at value (agy QA round 5, findings 3 and 4). A refusal wrote
            // nothing: a late target an earlier write left stays (found by the fuzz self-test).
            if (!released) held = HeldAt(activeSweep, activePos, ex is NativeRefusal ? null : value);
            // Once OBS accepted the release, the throw ended on its target rail and only the parking check failed.
            // Closing out from the position before the write would undo a finished fade to Preview, or send Preview to
            // Program after a cancel.
            await RecoverLostNativeThrowAsync(activeSweep, released ? value : activePos, ex, released, activePos);
        }
        catch (NativeRefusal refused) when (!sent)
        {
            // A hand on OBS's slider mid-throw: it is the operator's now, and no later Cancel releases it (agy QA round
            // 6, finding 5).
            // Not while a held sweep is being closed: there the refusal may be its own late landing, and the close decides
            // (LeaveToOperator) (agy QA round 7, finding 4).
            if (ToSliderTick(activePos) > 0 && IsOperatorMovedSlider(refused) && held == null) leftToOperator = true;
            // The helper wrote nothing: OBS is as it was, so the sweep ends without the latch and the next move or a
            // Cancel works at once. A T-bar left part-way by an earlier move stays there, as after any refusal.
            sweep = null; Position = 0;
            throw;
        }
        catch (JournalRefusal) when (!dispatched && !releaseSent && !released && ToSliderTick(activePos) == 0)
        {
            // A throw's first move or release from rest whose note could not be saved: nothing went to OBS, so the sweep
            // ends without the latch, as after a refusal, and the next move tries again (a journal that could not be
            // fenced is retried there: Program.TbarJournalFor; agy QA of the Codex r1 fixes, finding 2).
            sweep = null; Position = 0;
            throw;
        }
        catch
        {
            // A release that went out and was not answered may have been accepted: it is held as released, so it is
            // never written again, only waited for and closed out (contract section 3.1; found by the fuzz self-test:
            // the native write landed, the release's reply was lost, and the next Cancel released the throw again).
            if (activeSweep != null && (releaseSent || released)) held = new(activeSweep, value, true, null, activePos) { Also = SpotsOf(activeSweep) };
            else if (activeSweep != null && ToSliderTick(activePos) > 0) held = HeldAt(activeSweep, activePos, dispatched ? value : null);
            // A sweep's first write that may have reached OBS (sent, or cut short while the helper was writing): the
            // T-bar may now sit at value, so the sweep is remembered there; a later close reads the cursor first and
            // writes nothing if it is still at rest (Sonnet QA round 11, finding 4).
            else if (activeSweep != null && ToSliderTick(activePos) == 0 && !released && ToSliderTick(value) > 0 && (sent || nativeFailed))
                held = new(activeSweep, value, false, value);
            Disarm();
            throw;
        } // An unanswered or unconfirmed write might have reached OBS; never replay it.
    }

    private async Task CancelSweepAsync()
    {
        var own = sweep!;
        var original = own.Scenes;
        double from = Position;
        // On the Midi Fadester route a throw still at rest has nothing in OBS: nothing is sent, read or waited for (agy review r1, 8).
        if (vendor != null && ToSliderTick(from) == 0) { sweep = null; Position = 0; return; }
        await CheckOwnershipAsync(activeInObs: true);
        await WritePositionAsync(0, true); // On OBS 33 this is a deliberate return to the original Program.
        sweep = null; Position = 0;
        EndedOwn(own);
        try
        {
            if (nativeMove != null) await ConfirmNativeReleaseAsync(original, completed: false);
            else await ConfirmProgramAsync(original.Program, parked: true);
        }
        catch
        {
            // OBS accepted the release; only its confirmation failed: remembered as released, never released again.
            held = new(own, 0, true, null, from) { Also = SpotsOf(own) };
            throw;
        }
    }

    private async Task ConfirmNativeReleaseAsync(Scenes original, bool completed)
    {
        var expected = completed ? new Scenes(original.Preview, original.Program) : original;
        var started = Clock();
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
                    if (parkedSince == 0) parkedSince = Clock();
                    if (completed && !cuedPrevious && ElapsedMs(parkedSince) >= 600)
                    {
                        await rpc("SetCurrentPreviewScene", new() { ["sceneUuid"] = expected.Preview });
                        cuedPrevious = true;
                        started = Clock();
                    }
                }
                else parkedSince = 0;
                await DelayAsync(35);
            } while (ElapsedMs(started) < 2500);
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
            await DelayAsync(25);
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
        finally { takeAt = Clock(); } // a restore can take a while: a held trigger must not take straight back
    }

    private async Task FinishSweepAsync()
    {
        var own = sweep!;
        var original = own.Scenes;
        await CheckOwnershipAsync();
        await WritePositionAsync(1, release: nativeMove != null);
        double from = Position; // after the write: a take from rest opened the throw at 1023 first (agy review r1, finding 3)
        bool releasedHere = nativeMove != null;
        try
        {
            if (nativeMove == null)
            {
                // The WebSocket-only driver leaves the Qt slider at zero, so a release would cancel.
                await StudioOffAndBackAsync();
                await ConfirmProgramAsync(original.Preview, parked: true);
                var current = await ReadScenesAsync();
                if (current.Program != original.Preview) throw new InvalidOperationException("Program changed after the transition.");
                if (current.Preview == original.Preview)
                    await rpc("SetCurrentPreviewScene", new() { ["sceneUuid"] = original.Program });
            }
            else await ConfirmNativeReleaseAsync(original, completed: true);
            takeAt = Clock();
            sweep = null; Position = 0;
            EndedOwn(own);
        }
        catch
        {
            Disarm();
            // OBS accepted the release; only its confirmation failed: held as released, never released again (Sonnet
            // QA round 14, finding 4).
            if (releasedHere) held = new(own, 1, true, null, from) { Also = SpotsOf(own) };
            throw;
        }
    }

    /**
     * Studio Mode off to close OBS's open transition, then on again, the same for every close-out (agy QA round 18,
     * finding 2). What is known of the off goes to recordOff before Studio Mode goes back on: Landed once Studio Mode is
     * known off (the request answered, or OBS reads it off after a failed answer); Unknown when its answer is lost,
     * whatever the read after it says, since OBS queues requests on its UI thread and a read of Studio Mode on cannot prove
     * a sent off will not still land (the coordinator's decision after Sonnet QA round 25); None only when OBS refused it in
     * its reply or it provably never left (ObsCall.WasNotSent). Studio Mode back on: after Landed, or Unknown with the read
     * failed, at once; not after None (the fader never turned it off: nothing written, nothing owed); with the read saying
     * on, not now (agy QA round 16, finding 2: never over an operator's off) but owed, freshly: repaid only before the
     * fader's own next T-bar action within 30 s, and dropped once OBS reads Studio Mode on (Sonnet QA round 25, finding 1).
     * The off's own failure is rethrown.
     */
    private async Task StudioOffAndBackAsync(Action<CancelOff>? recordOff = null)
    {
        var off = CancelOff.None;
        bool restore = true;
        try
        {
            try { await rpc("SetStudioModeEnabled", new() { ["studioModeEnabled"] = false }); off = CancelOff.Landed; }
            catch (Exception e) when (e is ObsError || ObsCall.WasNotSent(e)) { restore = false; throw; }
            catch
            {
                off = CancelOff.Unknown;
                bool? on = null;
                try { on = (await rpc("GetStudioModeEnabled", null))["studioModeEnabled"]?.GetValue<bool>(); }
                catch (Exception) { } // unknown
                if (on == false) off = CancelOff.Landed;
                if (on == true) { restore = false; studioOwed = true; studioOwedAt = Clock(); }
                throw;
            }
        }
        finally
        {
            recordOff?.Invoke(off);
            if (restore) await RestoreStudioAsync();
        }
    }

    private async Task RestoreStudioAsync()
    {
        studioOwed = true; studioOwedAt = Clock();
        try { await rpc("SetStudioModeEnabled", new() { ["studioModeEnabled"] = true }); }
        catch
        {
            // The acknowledgement or the write may have failed; re-enabling is idempotent.
            await rpc("SetStudioModeEnabled", new() { ["studioModeEnabled"] = true });
        }
        studioOwed = false;
    }

    /**
     * Studio Mode the fader turned off to close a T-bar and could not turn back on (both writes failed): turned on again
     * before the fader's next T-bar action (a move, a take, a cancel) within OwedForMs (agy QA round 7, finding 5), also
     * on the next connection (Sonnet QA round 17, finding 7). Never by the reconnect itself, a settle or a recheck, never
     * after 30 s, and never once OBS has read Studio Mode on: an operator who turns Studio Mode off, or restarts OBS with
     * it off more than 30 s later, keeps it off (Sonnet QA round 16, finding 2).
     * Never throws: it runs before the action's own try.
     */
    private bool studioOwed;
    private long studioOwedAt;
    private async Task OweStudioAsync()
    {
        if (!studioOwed) return;
        if (ElapsedMs(studioOwedAt) > OwedForMs) { studioOwed = false; return; }
        try { await rpc("SetStudioModeEnabled", new() { ["studioModeEnabled"] = true }); studioOwed = false; }
        catch (Exception) { } // the action that follows says what OBS answers
    }

    private async Task<string> ReadTransitionNameAsync() =>
        Field(await rpc("GetCurrentSceneTransition", null), "transitionName");

    /// <param name="putBack">A selection that gives the operator's transition back: it draws on its own allowance.</param>
    private async Task SelectTransitionAsync(string from, string to, bool putBack = false)
    {
        await rpc("SetCurrentSceneTransition", new() { ["transitionName"] = to });
        // The OBS frontend queues the selection on its UI thread. The RPC can return first. Bounded by looks and by time
        // (SelectWaitMs), so with OBS slow the wait still fits a stop's budget (Program.InFlightMs).
        long waitedFrom = Clock();
        try
        {
            long spent = putBack ? returnSpentMs : selectSpentMs;
            // At least one look, whatever is left of the allowance: a selection OBS has already shown is never a failure.
            for (int attempt = 0; attempt < SelectPolls && (attempt == 0 || spent + (long)ElapsedMs(waitedFrom) < SelectBudgetMs); attempt++)
            {
                var selected = await ReadTransitionNameAsync();
                if (selected == to) return;
                if (selected != from) throw new InvalidOperationException("The selected OBS transition changed to " + selected + ".");
                // OBS also silently ignores SetTransition while it counts a transition as running, which outlasts the
                // picture (the tail of a Cut or a Fade). A selection is safe to send again, a Take never.
                if (attempt > 0 && attempt % 4 == 0)
                    await rpc("SetCurrentSceneTransition", new() { ["transitionName"] = to });
                await DelayAsync(25);
            }
            throw new InvalidOperationException("OBS did not confirm the transition " + to + ".");
        }
        finally { if (putBack) returnSpentMs += (long)ElapsedMs(waitedFrom); else selectSpentMs += (long)ElapsedMs(waitedFrom); }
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
            await RequireIdleAsync(afterBorrow: requestedCut);
            if (cut && await ReadTransitionNameAsync() != replacement)
                throw new InvalidOperationException("The selected OBS transition changed before Cut.");
            // The double-press guard counts from a take that went out. One OBS refused sent nothing, so a retry goes;
            // one that got no answer may have gone out, so a retry within 0.45 s is still a double press.
            try { await rpc("TriggerStudioModeTransition", null); }
            catch (Exception e) when (e is not ObsError) { takeAt = Clock(); throw; }
            takeAt = Clock();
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
                owed = new(replacement!, previous!, Clock());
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
        owed = new(borrowed, original, Clock(), lent, resume);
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
                if (owed != null) owed = owed with { At = Clock() };
            }
            // Even a confirmed read-back of a cut's original stays owed: OBS can still return to Cut. A lent Fade is
            // settled, and the cut watch it replaced, if any, carries on.
            if (lent) owed = resume;
        }
        // Already back on the original: after a cut still watch for OBS returning to Cut. A third transition is the operator's.
        else if (selected == original) owed = lent ? resume : owed! with { At = Clock() };
        else owed = null;
    }

    /// <summary>Puts back the transition a recent Cut, or a finished sweep, borrowed if OBS is still on it.</summary>
    /// <returns>True when OBS was on the borrowed transition and the original went back.</returns>
    private async Task<bool> RepayAsync()
    {
        // A running sweep still uses what it borrowed: never swap the transition under a mix.
        if (sweep != null || owed is not var (borrowed, original, at, lent, resume)) return false;
        var lentFor = owed.For;
        bool deferred = returnDeferred; returnDeferred = false;
        if (at == 0)
        {
            // The sweep is over, but OBS drops every selection while its T-bar still sits part-way: the watch starts
            // only once OBS is idle, so the debt cannot lapse before it could be paid.
            if (await ReadCursorAsync() is not (0 or 1))
                throw new InvalidOperationException($"The T-bar in OBS is still part-way. Drag it to either end in OBS, then press Cancel to put {original} back.");
            owed = new(borrowed, original, at = Clock(), lent, resume) { For = lentFor }; // kept for a retry (Codex review r5)
        }
        // After half a minute a borrowed selection is more likely the operator's own choice than our leftover.
        if (ElapsedMs(at) > OwedForMs) { owed = null; return false; }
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
        // OBS took the operator's transition back, which it does only with no transition running: the lent throw is over (agy r3);
        // its own start only (Codex review r4).
        if (lent && putBack && lentFor != null) EndedOwn(lentFor);
        owed = lent ? resume : deferred && putBack ? new(borrowed, original, Clock()) : null;
        return putBack;
    }
}

/// <summary>
/// The T-bar journal: what OBS may hold of a manual throw (StudioFader.Journal), in a small file beside the mix journals,
/// with when it was noted and which OBS it was (host, port and the listening OBS process), so a bridge that ends
/// mid-throw (a crash, or ended with the panel: the panel's kill-on-close job) leaves it for the next bridge. The next
/// bridge acts on it only when it is recent, from the same OBS, and OBS proves the throw is the fader's and still open
/// (StudioFader.CloseRestoredAsync); otherwise it is left to the operator with zero writes (contract section 6).
/// Ordering (agy QA rounds 3 and 4, Sonnet QA round 4): every entry is numbered under a small state lock (gate), which no
/// one holds across disk I/O, so a note never waits for the disk unless it is durable. All disk I/O is serialized under a
/// second lock (disk, always taken before gate); right before each write the state lock is taken to check that no newer
/// entry is on the disk already and that the noting connection has not been left, and right after it to record what the
/// disk holds. So the newest entry always wins, by any path. A durable entry (the first move of a throw, every move to a
/// rail, every release, and the clearing at a throw's end) is written through and replaced atomically inside Note, tried
/// a few times (bounded: about 0.15 s at worst); if it cannot be, the file is removed (tried as often). Note says false
/// when what the entry guards must not be sent: a move whose entry could be neither written nor removed, a release whose
/// entry was not written (removed or not), or a durable entry from a connection that was left. Other entries are written by a background writer
/// that always writes the newest entry, retrying a refused write a few times. Tick 0 from rest is never written to the
/// file (Serialize), whatever the fader's memory holds.
/// WriteThrough and the atomic replace cover a process ended at any instant; after a power cut the disk keeps what it kept.
/// One journal per OBS port: only one bridge runs per port (Listen's Global\FadesterMixBridge-port mutex), and the bridge
/// waits for its journal (Idle, which includes a durable write under way) before it lets that mutex go.
/// </summary>
internal sealed class TbarJournal
{
    internal sealed record Entry(StudioFader.Held Held, DateTime SavedUtc, string Obs);
    /** A journal older than this, or from another OBS, is never acted on. */
    internal static readonly TimeSpan MaxAge = TimeSpan.FromHours(3);

    private readonly string path;
    private readonly object gate = new(), disk = new(); // order: disk, then gate; gate is never held across disk I/O
    private long sequence, onDiskSequence;     // under gate: the newest number given out; the newest the disk holds or fenced
    private string? onDisk;                    // under gate: what the file holds ("" none, null not known)
    private (string Text, long Sequence, CancellationToken Left)? latest; // under gate: the newest background entry to write
    private bool writing;                      // under gate: the background writer runs
    private int durableActive;                 // under gate: durable notes under way (numbered, not yet done)
    private const int Tries = 3, RetryMs = 20;

    /** The self-tests only: a disk operation that fails (true: fail this one), and a pause before a background write. */
    internal sealed class Seams
    {
        // Properties, not fields: a build that compiles no self-test assigning one (the Mac host) has no unassigned-field
        // warning, which is an error there (CS0649).
        public Func<bool>? Fail { get; set; }
        public Action? BeforeBackgroundWrite { get; set; }
        public Action<int>? BeforeRead { get; set; } // with the attempt's number
        public Func<bool>? FailDelete { get; set; }  // the probe's removal
        public Func<bool>? FailLook { get; set; }    // the look that confirms the journal is gone: an access or storage error
    }
    internal Seams? TestSeams { get; init; }

    /** The OBS the entries are for ("host:port/pid@start"; "" when it cannot be told: then never acted on after a restart). */
    internal string Obs { get { lock (gate) return obs; } set { lock (gate) obs = value; } }
    private string obs = "";

    internal TbarJournal(string path) { this.path = path; }

    internal static string Location(string directory, int port) => Path.Combine(directory, $"tbar-{port}.json");

    /** Whether a journal a bridge left may be acted on by this one: the same OBS, known, and recent (written no later than now). */
    internal static bool Usable(Entry e, string obs, DateTime nowUtc) =>
        obs.Length > 0 && e.Obs == obs && e.SavedUtc <= nowUtc.AddMinutes(1) && nowUtc - e.SavedUtc <= MaxAge;

    /// <summary>The journal's state now (StudioFader.Journal), null for none.</summary>
    /// <param name="durable">On the disk before this returns (written through, replaced atomically); otherwise written soon
    /// after by the background writer.</param>
    /// <param name="left">The connection noting it: once that connection has been left, it never changes the file again.</param>
    /// <returns>False for a durable entry that was not written and whose absence is not safe: the file could not be removed
    /// either (an older entry may still be there), or it is a release (no entry would say it was sent), or the connection was
    /// left. What it guards must not be sent.</returns>
    internal bool Note(StudioFader.Held? held, bool durable = false, CancellationToken left = default)
    {
        string text; long mine;
        lock (gate)
        {
            // A left connection changes nothing: a durable entry says false (what it guards is not sent; its OBS writes are
            // refused anyway, GatedRpc), so a clearing refused as it left is tried again by the next connection.
            if (left.IsCancellationRequested) return !durable;
            text = held == null ? "" : Serialize(held, DateTime.UtcNow, obs);
            mine = ++sequence;
            if (!durable)
            {
                latest = (text, mine, left);
                if (!writing) { writing = true; Task.Run(Flush); }
                return true;
            }
            latest = null; // older than this one, which goes to the disk now
            durableActive++; // Idle waits for it from here, also before it takes the disk lock (agy QA round 5, note 2)
        }
        try
        {
        lock (disk)
        {
            for (int attempt = 1; ; attempt++)
            {
                if (Superseded(mine, left)) return !left.IsCancellationRequested;
                if (TryWrite(text, durable: true)) { Record(text, mine); return true; }
                if (attempt >= Tries) break;
                Thread.Sleep(RetryMs);
            }
            // Not written: no older entry may stay to be acted on. Removed if it can be: with no journal, nothing is done.
            for (int attempt = 1; ; attempt++)
            {
                if (Superseded(mine, left)) return !left.IsCancellationRequested;
                // Removed: no older entry is left to act on. Enough for a move (with no journal a fresh bridge does nothing),
                // not for a release: with no entry saying it was sent, a later bridge's Cancel could release a stalled T-bar
                // a second time, so a release whose entry was not written is not sent (agy QA round 7).
                if (TryWrite("", durable: true)) { Record("", mine); return held is not { Released: true }; }
                if (attempt >= Tries) break;
                Thread.Sleep(RetryMs);
            }
            Record(null, mine); // fenced: nothing older is written after this; what the file holds is not known
            return false;
        }
        }
        finally { lock (gate) { durableActive--; Monitor.PulseAll(gate); } }
    }

    /** Under disk: a newer entry is on the disk already, or the connection was left. */
    private bool Superseded(long mine, CancellationToken left) { lock (gate) return left.IsCancellationRequested || mine <= onDiskSequence; }

    /** Under disk: what the disk holds now, unless a newer entry got there first. */
    private void Record(string? text, long mine) { lock (gate) if (mine > onDiskSequence) { onDisk = text; onDiskSequence = mine; } }

    /** Every entry noted so far is on the disk, or given up after its tries; includes a durable write under way. */
    internal Task Idle => Task.Run(() => { lock (gate) { while (writing || durableActive > 0) Monitor.Wait(gate); } });

    private void Flush()
    {
        int tries = 0; long retrying = 0;
        while (true)
        {
            TestSeams?.BeforeBackgroundWrite?.Invoke();
            bool again = false;
            lock (disk)
            {
                (string Text, long Sequence, CancellationToken Left) e;
                bool same;
                lock (gate)
                {
                    if (latest is not { } l || l.Sequence <= onDiskSequence) { latest = null; writing = false; Monitor.PulseAll(gate); return; }
                    e = l;
                    if (e.Sequence != retrying) { tries = 0; retrying = e.Sequence; } // a newer entry starts its own tries
                    if (e.Left.IsCancellationRequested) { latest = null; continue; } // a left connection's entry is never written
                    same = e.Text == onDisk;
                }
                bool ok = same || TryWrite(e.Text, durable: false);
                lock (gate)
                {
                    if (ok) { if (e.Sequence > onDiskSequence) { onDisk = e.Text; onDiskSequence = e.Sequence; } }
                    else if (++tries < Tries) again = true;
                    // Done, or given up (the file is as it was; the next note writes again): unless a newer entry came meanwhile.
                    if (!again && latest is { } still && still.Sequence == e.Sequence) latest = null;
                }
            }
            if (again) Thread.Sleep(RetryMs);
        }
    }

    /** One try; true when written. The file is as it was when it fails. Called under disk, never under gate. */
    private bool TryWrite(string text, bool durable)
    {
        try
        {
            if (TestSeams?.Fail?.Invoke() == true) throw new IOException("Synthetic write failure.");
            if (text.Length == 0)
            {
                // Removed directly, never behind File.Exists (which says false on an access or storage error, too), and
                // gone only when Windows says so (agy QA of the Codex r1 fixes, finding 1).
                try { File.Delete(path); } catch (DirectoryNotFoundException) { }
                return ConfirmedAbsent();
            }
            string? dir = Path.GetDirectoryName(path);
            if (!string.IsNullOrEmpty(dir)) Directory.CreateDirectory(dir);
            string next = path + "." + Guid.NewGuid().ToString("N") + ".tmp";
            try
            {
                using (var file = new FileStream(next, FileMode.CreateNew, FileAccess.Write, FileShare.None, 4096,
                    durable ? FileOptions.WriteThrough : FileOptions.None))
                {
                    file.Write(System.Text.Encoding.UTF8.GetBytes(text));
                    if (durable) file.Flush(flushToDisk: true);
                }
                File.Move(next, path, overwrite: true);
                return true;
            }
            finally { try { if (File.Exists(next)) File.Delete(next); } catch (Exception e) when (e is not OperationCanceledException) { } }
        }
        catch (Exception e) when (e is not OperationCanceledException) { return false; } // the writer never stops on a disk error
    }

    /**
     * Whether the journal's folder can be written: one file written through and removed, beside the journal (never the
     * journal itself), tried a few times. A bridge whose folder cannot be written runs without a journal, as before it
     * (Sonnet QA round 9): otherwise every release would be refused for want of its entry.
     */
    internal bool Probe()
    {
        string? dir = Path.GetDirectoryName(path);
        string probe = "";
        bool written = false;
        for (int attempt = 1; ; attempt++)
        {
            try
            {
                if (!written)
                {
                    // A fresh name for each write: a probe a failed try left (its removal refused) never blocks the next.
                    probe = path + "." + Guid.NewGuid().ToString("N") + ".probe";
                    if (TestSeams?.Fail?.Invoke() == true) throw new IOException("Synthetic write failure.");
                    if (!string.IsNullOrEmpty(dir)) Directory.CreateDirectory(dir);
                    using (var file = new FileStream(probe, FileMode.CreateNew, FileAccess.Write, FileShare.None, 4096, FileOptions.WriteThrough))
                    {
                        file.WriteByte(0);
                        file.Flush(flushToDisk: true);
                    }
                    written = true;
                }
                // Written: only its removal is tried again (a scanner holding it for a moment; agy QA round 10).
                if (TestSeams?.FailDelete?.Invoke() == true) throw new IOException("Synthetic removal failure.");
                File.Delete(probe);
                return true;
            }
            catch (Exception e) when (e is not OperationCanceledException)
            {
                if (!written) { try { if (probe.Length > 0 && File.Exists(probe)) File.Delete(probe); } catch (Exception again) when (again is not OperationCanceledException) { } }
                if (attempt >= Tries) { try { if (probe.Length > 0 && File.Exists(probe)) File.Delete(probe); } catch (Exception again) when (again is not OperationCanceledException) { } return false; }
            }
            Thread.Sleep(RetryMs);
        }
    }

    /** The journal file is not there, for certain: Windows says the file, or a folder above it, is not found. Any other
     *  answer (an access or storage error included) is not "gone". Called under disk. */
    private bool ConfirmedAbsent()
    {
        try
        {
            if (TestSeams?.FailLook?.Invoke() == true) throw new UnauthorizedAccessException("Synthetic look failure.");
            File.GetAttributes(path);
            return false;
        }
        catch (Exception e) when (e is FileNotFoundException or DirectoryNotFoundException) { return true; }
        catch (Exception e) when (e is not OperationCanceledException) { return false; }
    }

    /**
     * Removes an entry an earlier bridge left, for a bridge that runs without a journal (Probe said false; Codex review r1,
     * finding 1): that bridge never updates the file, so an old entry left there could later match a new throw of this run
     * and be closed as the old one once the folder can be written again. Tried a few times; true when the entry is gone
     * for certain (ConfirmedAbsent). Ordered like a durable note (agy QA of the Codex r1 fixes, finding 4): Idle waits for
     * it, a left connection changes nothing (false), and a removal that fails leaves what the file holds not known.
     */
    internal bool Fence(CancellationToken left = default)
    {
        long mine;
        lock (gate)
        {
            if (left.IsCancellationRequested) return false;
            mine = ++sequence;
            latest = null;
            durableActive++;
        }
        try
        {
            lock (disk)
            {
                for (int attempt = 1; ; attempt++)
                {
                    if (left.IsCancellationRequested) return false;
                    if (TryWrite("", durable: true)) { Record("", mine); return true; }
                    if (attempt >= Tries) break;
                    Thread.Sleep(RetryMs);
                }
                Record(null, mine);
                return false;
            }
        }
        finally { lock (gate) { durableActive--; Monitor.PulseAll(gate); } }
    }

    /**
     * Removes what a bridge ended at the wrong moment may have left beside the journal: its own temporary and probe files
     * only (the journal's exact name, 32 hex digits, .tmp or .probe), in the journal's folder, never anything else (Sonnet
     * QA round 10). Run once at the start, before anything is written; what cannot be removed now is left.
     */
    internal void RemoveLeftovers()
    {
        try
        {
            string? dir = Path.GetDirectoryName(path);
            if (string.IsNullOrEmpty(dir) || !Directory.Exists(dir)) return;
            var own = new System.Text.RegularExpressions.Regex("^" + System.Text.RegularExpressions.Regex.Escape(Path.GetFileName(path)) + @"\.[0-9a-f]{32}\.(tmp|probe)$");
            foreach (string file in Directory.EnumerateFiles(dir, Path.GetFileName(path) + ".*"))
            {
                if (!own.IsMatch(Path.GetFileName(file))) continue;
                try { File.Delete(file); } catch (Exception e) when (e is not OperationCanceledException) { }
            }
        }
        catch (Exception e) when (e is not OperationCanceledException) { }
    }

    /** The throw a bridge left, or null: none, or a file that cannot be read whole. */
    internal Entry? Read()
    {
        // A file held for a moment (a scanner) is tried again, as writes are (agy QA round 7); none, or one that does not
        // parse, is none at once.
        for (int attempt = 1; ; attempt++)
        {
            TestSeams?.BeforeRead?.Invoke(attempt);
            try { return File.Exists(path) ? Parse(File.ReadAllText(path)) : null; }
            catch (Exception e) when (e is IOException or UnauthorizedAccessException) { if (attempt >= Tries) return null; }
            catch (Exception e) when (e is not OperationCanceledException) { return null; } // an odd path: none, never the end of the bridge
            Thread.Sleep(RetryMs);
        }
    }

    internal static string Serialize(StudioFader.Held h, DateTime savedUtc, string obs) => new JsonObject
    {
        ["version"] = 2,
        ["saved"] = savedUtc.ToUniversalTime().ToString("O", System.Globalization.CultureInfo.InvariantCulture),
        ["obs"] = obs,
        ["program"] = h.Sweep.Scenes.Program,
        ["preview"] = h.Sweep.Scenes.Preview,
        ["transition"] = h.Sweep.Transition,
        // The throw's name (design 4.4): an entry without one can only be left to the operator on the Midi Fadester route.
        ["throw"] = h.Sweep.Id.Length > 0 ? h.Sweep.Id : null,
        ["position"] = h.Position,
        ["released"] = h.Released,
        ["unanswered"] = h.Unanswered ? true : null,
        ["late"] = h.LateTarget,
        // A released throw's earlier position at tick 0 is its rest, never written (the fader's memory may hold 0 there, as
        // before the journal). An unreleased throw's tick 0 is a move to the cancel rail and stays named (agy QA round 8).
        ["earlier"] = h.EarlierTarget is double e && (!h.Released || StudioFader.ToSliderTick(e) > 0) ? e : null,
        ["also"] = new JsonArray(h.Also.Where(at => !h.Released || StudioFader.ToSliderTick(at) > 0).Select(at => (JsonNode?)JsonValue.Create(at)).ToArray())
    }.ToJsonString();

    internal static Entry? Parse(string text)
    {
        try
        {
            if (JsonNode.Parse(text) is not JsonObject o || (int?)o["version"] != 2) return null;
            static double? Spot(JsonNode? n) => n is JsonValue v && v.TryGetValue<double>(out var d) && double.IsFinite(d) && d is >= 0 and <= 1 ? d : null;
            static string? Name(JsonNode? n) => n is JsonValue v && v.TryGetValue<string>(out var t) && t.Length > 0 ? t : null;
            if (Name(o["program"]) is not { } program || Name(o["preview"]) is not { } preview || Name(o["transition"]) is not { } transition ||
                Spot(o["position"]) is not double position || o["released"] is not JsonValue r || !r.TryGetValue<bool>(out bool released)) return null;
            if (o["obs"] is not JsonValue ov || !ov.TryGetValue<string>(out var obsId)) return null;
            if (Name(o["saved"]) is not { } savedText || !DateTime.TryParse(savedText, System.Globalization.CultureInfo.InvariantCulture,
                System.Globalization.DateTimeStyles.RoundtripKind, out var saved)) return null;
            double? late = Spot(o["late"]), earlier = Spot(o["earlier"]);
            // Absent (null) or a position; anything else and the file is not one this bridge wrote.
            if ((o["late"] != null && late == null) || (o["earlier"] != null && earlier == null) || o["also"] is not JsonArray list) return null;
            var also = list.Select(Spot).ToList();
            if (also.Any(at => at == null)) return null;
            // The throw's name: absent (an entry from before names) or 1..64 characters; anything else is not this bridge's file.
            string name = "";
            if (o["throw"] != null && (Name(o["throw"]) is not { Length: <= 64 } named || (name = named).Length == 0)) return null;
            bool unanswered = o["unanswered"] is JsonValue u && u.TryGetValue<bool>(out bool un) && un;
            var held = new StudioFader.Held(new(new(program, preview), transition) { Id = name }, position, released, late, earlier) { Also = [.. also.Select(at => at!.Value)], Unanswered = unanswered };
            return new(held, saved.ToUniversalTime(), obsId);
        }
        catch (Exception e) when (e is System.Text.Json.JsonException or InvalidOperationException or FormatException) { return null; }
    }
}
