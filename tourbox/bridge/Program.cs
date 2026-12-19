// SPDX-License-Identifier: GPL-2.0-or-later
using System.Diagnostics;
using System.Globalization;
using System.Text;
using System.Text.Json;
using System.Text.Json.Nodes;
using System.Threading.Channels;

namespace Fadester.TourBox;

internal static class Program
{
    /** The game controller's take, queued under its own name: it may slide the T-bar (see Listen). Not a mappable action. */
    private const string PadTake = "pad.take";
    /** Queue markers, not actions: a release of LT waits in its mailbox (ReleaseMailbox), and a look at the transition after a cut. */
    private const string PadRelease = "pad.release", CutRecheck = "fader.recheck";
    /** OBS counts a cut as running for about a second after it (StudioFader); look again once it has stopped. */
    private const int CutRecheckMs = 1500;

    /** The wait before OBS is tried again; after a sign-in OBS refused it grows (NextRetryMs). */
    internal const int RetryMs = 1200, RetryRefusedMs = 5000, RetryLongestMs = 60_000;
    /**
     * The stop's time budget, one set of numbers for the bridge and the panel (PanelWindow.QuitWaitMs), checked
     * against each other by tests/companion-stop-budget.test.ts. A stop never leaves OBS worse than it was: nothing
     * new starts, but a desk action under way is never cut short, so its own cleanup always runs (a take puts back the
     * transition duration it lent, a T-bar move ends where the fader knows it, a duck ramp reaches its level).
     * - InFlightMs, 60 s: the longest such action, measured with OBS slow (0.6 s a call). It is a take that changes the
     *   transition: its waits for OBS to show a selection end when OBS does, which OBS holds back while a transition
     *   runs. They are bounded per action: 20 s for its own selections and 20 s more for the put-backs of the
     *   operator's transition (StudioFader.SelectWaitMs, the longest duration the Companion sets; each wait also stops
     *   after 120 looks), 40 s in all; its other calls, about 30 (scene and cursor reads, the override and duration it
     *   lends and puts back, the take, the 12 confirmation reads), add about 18 s. A Layer action that picks its layers itself reads at most
     *   DeskActions.MaxLayerLooks = 16 sizes (about 11 s). An armed take that is firing is waited for the same way
     *   (StopConnectionAsync). The fades and ramps run beside the loop and are stopped by LeaveAsync.
     * - then LeaveAsync, at most LeaveCapMs = 13 s: the T-bar cancel 8 s (CancelCapMs; its own calls are never refused
     *   within the cap), the settle 3 s, the mixer link and the fades 1 s each. The cancel is 10 to 16 calls, so with
     *   OBS slow it may not finish within 8 s; what frees OBS's Transition button is its release, call 6 or 7, about
     *   4 s in, and the settle that follows puts the transition back once more.
     * - InFlightMs is counted from the moment of the stop (ConnectionStop), the action the loop is inside included; an
     *   action still running then is given up and gets GiveUpMs, 1 s, to let go of the fader's lock;
     * - so the stop is done at most 74 s after it was asked for (StopWorstMs); the panel waits 76 s before it ends the
     *   bridge (PanelWindow.QuitWaitMs), then 3 s more at most. With OBS answering normally a stop takes well under a
     *   second; these are the bounds for an OBS that is slow, not the usual wait.
     * - StopBoundMs, 85 s: after that the bridge ends itself (a bridge started from a script, or one the panel failed to end).
     */
    internal const int CancelCapMs = 8000, SettleCapMs = 3000, LinkCapMs = 1000, InFlightMs = 60_000,
        GiveUpMs = 1000,
        LeaveCapMs = CancelCapMs + SettleCapMs + 2 * LinkCapMs, StopWorstMs = InFlightMs + GiveUpMs + LeaveCapMs, StopBoundMs = 85_000;
    /// <summary>
    /// OBS closed or not answering is asked again every 1.2 s, so the controls are back the moment it is. A sign-in OBS
    /// itself refused (wrong or missing password, authentication off) stays refused until a person changes something:
    /// 5 s, then twice as long each time up to a minute, the Mac host's intervals.
    /// </summary>
    internal static int NextRetryMs(Exception error, int previous) =>
        error is ObsSetupException { Code: not "obs-no-answer" }
            ? Math.Min(previous < RetryRefusedMs ? RetryRefusedMs : previous * 2, RetryLongestMs)
            : RetryMs;

    /**
     * Leaving a connection (a stop, a reconnect): the T-bar comes first (docs/TBAR-SAFETY-CONTRACT.md section 1). The mixer
     * link stops taking requests, then a sweep this bridge owns is cancelled and a transition it still owes goes back
     * while OBS can take them, and only then do the mixer link close and the fades stop. Up to the 2026-11-27 hand test
     * the mixer link and the fades came first, so a stop cut short (Quit ends the bridge after its wait) could leave a
     * sweep open with OBS's Transition button locked. Each step on its own: one that fails skips none of the others.
     * Each step has its own cap (CancelCapMs, SettleCapMs, LinkCapMs; the self-test passes shorter ones): with OBS stalled, a step
     * that has not finished is left behind and the next one still gets its try, so the whole is bounded by LeaveCapMs.
     * A step left behind is cancelled: from then on the desk's calls it makes are refused (GatedRpc, StepToken), so a
     * late T-bar cancel cannot land after the settle. Once LeaveAsync returns, the connection's gate closes too and
     * nothing of this desk (a fade, the mixer link's worker) reaches OBS or the slider again, also not on a reconnect,
     * after the next connection's desk has resumed.
     */
    internal static async Task LeaveAsync(Action stopTaking, Func<bool> obsGone, Func<Task> cancelTbar, Func<Task> settle,
        Func<Task> closeLink, Func<Task> stopAudio, Action<string> log, int cancelCapMs = CancelCapMs, int settleCapMs = SettleCapMs, int linkCapMs = LinkCapMs)
    {
        try { stopTaking(); } catch (Exception e) { log("Closing the mixer link: " + e.Message); }
        if (!obsGone()) { try { await Within(cancelTbar, cancelCapMs); } catch (Exception e) { log("Could not cancel T-bar: " + e.Message); } }
        // A transition still owed (a Fade the T-bar lent, a cut's) goes back while OBS can still take it.
        if (!obsGone()) { try { await Within(settle, settleCapMs); } catch (Exception e) { log("Could not put the transition back: " + e.Message); } }
        try { await Within(closeLink, linkCapMs); } catch (Exception e) { log("Closing the mixer link: " + e.Message); }
        try { await Within(stopAudio, linkCapMs); } catch (Exception e) { log("Stopping fades: " + e.Message); }
    }

    /** The token of the stop-path step that is running, for the calls that step makes (Within sets it for the step alone). */
    static readonly AsyncLocal<CancellationToken> StepToken = new();

    /** Runs step with its own token, giving up after capMs: the step is then cancelled, and its later calls are refused. */
    static async Task Within(Func<Task> step, int capMs)
    {
        using var abandon = new CancellationTokenSource();
        var running = RunStep(step, abandon.Token);
        if (await Task.WhenAny(running, Task.Delay(capMs)) != running)
        {
            abandon.Cancel();
            _ = running.ContinueWith(t => _ = t.Exception, TaskScheduler.Default);
            throw new TimeoutException(string.Create(CultureInfo.InvariantCulture, $"OBS did not answer within {capMs / 1000.0:0.#} s."));
        }
        await running;
    }

    static async Task RunStep(Func<Task> step, CancellationToken token)
    {
        StepToken.Value = token; // flows into the step's own calls only; restored when this method returns
        await step();
    }

    /**
     * Refused once the connection is left; for a stop-path step, once it was left behind at its cap; for any other call,
     * once the action it belongs to ran past the stop's InFlightMs (abandon), the one time a running action is given up.
     */
    static void ThrowIfLeft(CancellationToken connection, CancellationToken abandon)
    {
        connection.ThrowIfCancellationRequested();
        var step = StepToken.Value;
        if (step.CanBeCanceled) step.ThrowIfCancellationRequested();
        else abandon.ThrowIfCancellationRequested();
    }

    /**
     * One connection's stop state, shared by Listen, its stop callback and StopConnectionAsync: the gate (Left), closed
     * once the connection is left or its scope ends however it ends; Abandon, cancelled InFlightMs after the stop was
     * asked for when an action is still under way then; and when the stop was asked for, so one deadline covers the
     * action Listen awaits inline and the wait in StopConnectionAsync (agy QA round 2, finding 1). Safe from any thread.
     */
    internal sealed class ConnectionStop(Func<long>? clock = null) : IDisposable
    {
        public CancellationTokenSource Left { get; } = new();
        public CancellationTokenSource Abandon { get; } = new();
        long askedAt;
        // The self-test moves this clock instead of waiting (Sonnet QA round 18, finding 2).
        readonly Func<long> now = clock ?? Stopwatch.GetTimestamp;
        /** The first call wins: the moment the stop was asked for. */
        public void Mark() => Interlocked.CompareExchange(ref askedAt, now(), 0);
        /** What is left of total since the stop was asked for (marking it now if it was not yet). */
        public int RemainingMs(int total)
        {
            Mark();
            return (int)Math.Max(0, total - (now() - Interlocked.Read(ref askedAt)) * 1000.0 / Stopwatch.Frequency);
        }
        public void Dispose()
        {
            try { Left.Cancel(); } catch (ObjectDisposedException) { }
            Left.Dispose(); Abandon.Dispose();
        }
    }

    /**
     * The moment Listen's stop token is cancelled (Quit): nothing new starts on this connection, even while the loop is
     * still inside an action. The mixer link stops taking requests, an armed take that has not fired never will (one
     * already going out is still waited for), and the InFlightMs deadline starts. The action under way is not touched.
     * Runs on the thread that cancels the token: StopTaking completes a channel and unhooks an event, DropArmedTake takes
     * its own lock, Mark and CancelAfter are thread-safe; nothing here waits.
     */
    internal static CancellationTokenRegistration OnStop(CancellationToken stop, ConnectionStop conn, DeskActions desk, Action stopTaking, int inFlightMs = InFlightMs) =>
        stop.Register(() =>
        {
            conn.Mark();
            try { conn.Abandon.CancelAfter(conn.RemainingMs(inFlightMs)); } catch (ObjectDisposedException) { }
            try { stopTaking(); } catch (Exception) { }
            try { desk.DropArmedTake(); } catch (Exception) { }
        });

    /** A desk's answer on the output, unless it is "" (an armed take, which said ARMED on the status line itself). */
    internal static void Say(string line)
    {
        if (line.Length > 0) Console.WriteLine(line);
    }

    /**
     * One connection's desk, its OBS calls and slider moves behind the connection's gate (conn.Left) and its abandon
     * token. The stop itself never refuses a call: a stop never cuts an action short, so its cleanup always runs (Sonnet
     * QA round 6), and CheckStopKeepsCleanup fails if it does. Only an action still running InFlightMs after the stop is
     * given up (conn.Abandon): its waits end and the fader's lock is free for the stop's own steps.
     */
    internal static DeskActions ConnectionDesk(BridgeConfig cfg, Func<string, JsonObject?, Task<JsonObject>> rpc, Func<double, double, Task> move,
        ConnectionStop conn, DeskActions.Memory? memory = null, VisualSidechainMonitor? vsMonitor = null,
        Action<string>? onStatus = null, Action<int, string, string>? onPick = null, Func<StudioFader.Held?, bool, CancellationToken, bool>? tbarJournal = null,
        TbarBackend? tbar = null, string obsIdentity = "", RunningTransitions? runningTransitions = null) =>
        new(cfg, GatedRpc(rpc, conn.Left.Token, conn.Abandon.Token), nativeMove: GatedMove(move, conn.Left.Token, conn.Abandon.Token), resume: memory,
            vsMonitor: vsMonitor, onStatus: onStatus, onPick: onPick, deferCutReturn: true /* RecheckAfterCut puts the transition back; the loop is free meanwhile */,
            // A connection that was left never writes the T-bar journal again (checked under the journal's lock): the next
            // connection's throw is its own.
            tbarJournal: ForConnection(tbarJournal, conn.Left.Token),
            // Midi Fadester's read, move and release behind the same gate as the slider moves (the T-bar design v7, section 6).
            tbar: tbar is null ? null : GatedTbar(tbar, conn.Left.Token, conn.Abandon.Token), obsIdentity: obsIdentity, runningTransitions: runningTransitions,
            obsEndpoint: $"{cfg.Host}:{cfg.Port}");

    /** The T-bar journal as one connection notes it: refused once that connection has been left (TbarJournal.Note). */
    internal static Func<StudioFader.Held?, bool, bool>? ForConnection(Func<StudioFader.Held?, bool, CancellationToken, bool>? note, CancellationToken left) =>
        note == null ? null : (held, durable) => note(held, durable, left);

    /**
     * Leaving a connection, for a stop or a reconnect. Nothing new starts: the mixer link takes no more requests and an
     * armed take that has not fired never will (on a stop OnStop has done this already). What is under way is waited
     * for until InFlightMs after the stop was asked for (one deadline with the action Listen awaited inline): the action
     * the loop was running (underWay; Listen passes a finished task), an armed take that is firing, and the mixer link's
     * request in progress. Past it they are given up (conn.Abandon: their waits end and the fader's lock is released,
     * Studio Mode's restore still goes through), then LeaveAsync, then the gate closes.
     */
    internal static async Task StopConnectionAsync(Task underWay, DeskActions desk, Action stopTaking, Func<Task> drainLink, Func<bool> obsGone,
        ConnectionStop conn, Action<string> log, int inFlightMs = InFlightMs, Action<int>? waiting = null)
    {
        try { stopTaking(); } catch (Exception e) { log("Closing the mixer link: " + e.Message); }
        desk.DropArmedTake();
        int remaining = conn.RemainingMs(inFlightMs);
        waiting?.Invoke(remaining); // the self-test's seam: the wait asked for, whatever the machine's speed
        var running = Task.WhenAll(Quietly(underWay), Quietly(desk.ArmedTakeRun), Quietly(drainLink()));
        // Given up when the deadline passed with something still running, or when OnStop's own timer gave it up first
        // and the unwinding ended it (Sonnet QA round 11, finding 5: the two expired together).
        if (await Task.WhenAny(running, Task.Delay(remaining)) != running || conn.Abandon.IsCancellationRequested)
        {
            log(string.Create(CultureInfo.InvariantCulture, $"An action under way did not end within {inFlightMs / 1000.0:0.#} s of the stop; it is given up and the controls stop."));
            conn.Abandon.Cancel();
            await Task.WhenAny(running, Task.Delay(GiveUpMs)); // it lets go of the fader's lock at its next wait
        }
        await LeaveAsync(() => { }, obsGone, () => desk.CancelOwnedAsync(repay: false), desk.SettleAsync, () => Task.CompletedTask, desk.StopAudioAsync, log);
        conn.Left.Cancel();
    }

    static async Task Quietly(Task task) { try { await task; } catch (Exception) { } }

    /** The desk's OBS calls, refused after the connection is left (see LeaveAsync). */
    internal static Func<string, JsonObject?, Task<JsonObject>> GatedRpc(Func<string, JsonObject?, Task<JsonObject>> inner, CancellationToken connection,
        CancellationToken abandon = default) =>
        (name, data) =>
        {
            // Putting Studio Mode back on is a safety call (docs/TBAR-SAFETY-CONTRACT.md DEC-1): never refused, never left.
            if (IsStudioRestore(name, data)) return inner(name, data);
            // Refused before it is written: provably not sent (StudioFader tells that from a lost answer).
            try { ThrowIfLeft(connection, abandon); }
            catch (OperationCanceledException e) { throw ObsCall.NotSent(e); }
            return LeftBehindAtCap(inner(name, data), abandon);
        };

    static bool IsStudioRestore(string name, JsonObject? data) =>
        name == "SetStudioModeEnabled" && data?["studioModeEnabled"] is JsonValue on && on.TryGetValue(out bool enabled) && enabled;

    /**
     * A stop-path step that ran out of its cap, or an action given up at the stop's InFlightMs (abandon), stops waiting
     * for the call it is in, so it ends (and lets go of the fader's lock) at once. The call itself goes on to its own end
     * in ObsConnection or NativeTBar, which keeps their request and reply in step; only its caller has gone.
     */
    static Task<T> LeftBehindAtCap<T>(Task<T> call, CancellationToken abandon)
    {
        var step = StepToken.Value;
        var token = step.CanBeCanceled ? step : abandon;
        if (!token.CanBeCanceled) return call;
        _ = call.ContinueWith(t => _ = t.Exception, TaskContinuationOptions.OnlyOnFaulted);
        return call.WaitAsync(token);
    }

    static Task LeftBehindAtCap(Task call, CancellationToken abandon)
    {
        var step = StepToken.Value;
        var token = step.CanBeCanceled ? step : abandon;
        if (!token.CanBeCanceled) return call;
        _ = call.ContinueWith(t => _ = t.Exception, TaskContinuationOptions.OnlyOnFaulted);
        return call.WaitAsync(token);
    }

    /** The desk's moves of OBS's own slider, refused the same way. */
    internal static Func<double, double, Task> GatedMove(Func<double, double, Task> inner, CancellationToken connection, CancellationToken abandon = default) =>
        (from, to) => { ThrowIfLeft(connection, abandon); return LeftBehindAtCap(inner(from, to), abandon); };

    /** Midi Fadester's T-bar read, move and release, refused the same way (GatedMove; the T-bar design v7, section 6): refused
     *  before anything is sent, as a refusal (nothing was written). */
    internal static TbarBackend GatedTbar(TbarBackend inner, CancellationToken connection, CancellationToken abandon = default) =>
        inner.Around(
            read => { RefuseIfLeft(connection, abandon); return LeftBehindAtCap(read(), abandon); },
            write => { RefuseIfLeft(connection, abandon); return LeftBehindAtCap(write(), abandon); });

    static void RefuseIfLeft(CancellationToken connection, CancellationToken abandon)
    {
        try { ThrowIfLeft(connection, abandon); }
        catch (OperationCanceledException) { throw new TbarRefusal("left", StudioFader.SliderUnreachable); }
    }

    /** The journal a bridge that ended mid-throw left, read once at the start: taken by the first connection only. */
    internal sealed class LeftBehind { public TbarJournal.Entry? Entry; }

    /** One connection's T-bar: its route, the OBS its memory belongs to, and the backend on the Midi Fadester route or the
     *  closed one when the T-bar is off (null on today's path). */
    internal sealed record TbarSetup(TbarRoute Route, string Identity, TbarBackend? Backend)
    {
        /** The T-bar off with no fence answered: the fences asked again in the background (TbarSignIn.FenceUntilAnsweredAsync). */
        public Task<bool>? Fencing { get; init; }
    }

    /**
     * The order on each connection (the T-bar design v7, section 6), before the desk exists: the hello (gone or stopping: it
     * throws before anything is touched; OBS still loading: asked again, then it throws); the sign-in fence; one backend; the
     * identity, which the T-bar journal's entries carry; the journal the last bridge left (the first connection only); and the
     * carried memory's filter. The slider helper's process is looked at on today's path only (processIdentity): on the Midi
     * Fadester route and with the T-bar off no helper is started at all.
     */
    internal static async Task<(TbarSetup Setup, DeskActions.Memory? Memory)> SetUpTbarAsync(BridgeConfig cfg, VendorTBar vendor, Func<bool> gone,
        CancellationToken stop, Func<string> processIdentity, TbarJournal journal, LeftBehind left, DeskActions.Memory? memory,
        Func<string, JsonObject?, Task<JsonObject>> rpc, Action<string> say, Func<int, Task>? delay = null, string? routeOverride = null)
    {
        var decision = await TbarSignIn.DecideAsync(vendor, gone, stop, delay, routeOverride);
        say("T-bar: " + TbarSignIn.RouteLine(decision.Route));
        // The T-bar off and no fence answered: fenced again in the background until one is (Codex final review, finding 2).
        var fencing = decision.FenceAgain ? TbarSignIn.FenceUntilAnsweredAsync(vendor, gone, stop, delay) : null;
        var backend = decision.Route switch
        {
            TbarRoute.MidiFadester => vendor.Backend(),
            TbarRoute.Off => TbarBackend.Closed,
            _ => null
        };
        string identity = TbarSignIn.Identity(decision.Route, cfg.Host, cfg.Port, decision.Instance,
            decision.Route == TbarRoute.Today ? processIdentity() : "");
        journal.Obs = identity;
        if (left.Entry is { } journaled)
        {
            // On the Midi Fadester route "at rest" is output 0's own state (agy review r1, finding 12).
            Func<Task<bool>>? atRest = backend is { Route: TbarRoute.MidiFadester } mf
                ? async () => { var r = await mf.Read(false); return !r.Open && r.Tick == 0; } : null;
            memory = await TakeLeftJournalAsync(journaled, journal, () => LeftJournalAsync(journaled, identity, DateTime.UtcNow, rpc, atRest), say);
            left.Entry = null; // only once its memory is set: one shot, whatever the decision did
        }
        memory = TbarSignIn.ForObs(memory, identity, say, $"{cfg.Host}:{cfg.Port}");
        return (new(decision.Route, identity, backend) { Fencing = fencing }, memory);
    }

    /**
     * A T-bar journal the last bridge left (TbarJournal): acted on only for the same OBS and when recent (then the first
     * connection's ResumeAsync decides, StudioFader.CloseRestoredAsync). Another OBS, or long ago: never acted on, nothing
     * written to OBS; the operator is told only when OBS's T-bar is part-way (an OBS at rest has nothing to drag), and in
     * every case no Cancel of this bridge releases a T-bar that may be the old one's (Sonnet QA round 4).
     */
    internal static async Task<(bool Use, string Say)> LeftJournalAsync(TbarJournal.Entry e, string obs, DateTime nowUtc,
        Func<string, System.Text.Json.Nodes.JsonObject?, Task<System.Text.Json.Nodes.JsonObject>> rpc, Func<Task<bool>>? atRest = null)
    {
        if (TbarJournal.Usable(e, obs, nowUtc)) return (true, "");
        try
        {
            if (atRest != null ? await atRest() : (await rpc("GetCurrentSceneTransitionCursor", null))["transitionCursor"]?.GetValue<double>() is 0d or 1d) return (false, "");
        }
        catch (Exception x) when (x is not OperationCanceledException) { } // not known: said
        return (false, "T-bar: " + StudioFader.JournalLeftToOperator);
    }

    /** Said once when the journal's folder cannot be written (TbarJournal.Probe): the bridge runs as before the journal. */
    internal const string JournalOffLine = "Fadester Companion cannot save its T-bar note in its settings folder, so for this run it cannot close a T-bar left part-way if it is ended during a T-bar move. The T-bar works as before.";

    /**
     * The T-bar journal for this run's connections (Codex review r1, finding 1). A folder that can be written (Probe): the
     * journal. One that cannot: this bridge never updates the journal, so an entry an earlier bridge left must go first, or
     * a later bridge (the folder writable again) could close a new throw of this run as that old one. Removed now
     * (TbarJournal.Fence): then the T-bar works as before the journal (null). Not removable: every T-bar move is refused
     * (its first move's note is not saved: StudioFader.JournalUnwritable) until the entry can be removed, tried again at
     * each move; nothing else changes. The old entry is never acted on by this bridge either way.
     */
    internal static Func<StudioFader.Held?, bool, CancellationToken, bool>? TbarJournalFor(TbarJournal journal, bool on, Action<string> say)
    {
        if (on) return journal.Note;
        if (journal.Fence()) { say("T-bar: " + JournalOffLine); return null; }
        int fenced = 0;
        return (held, durable, left) =>
        {
            if (held == null || Volatile.Read(ref fenced) == 1) return true; // nothing noted: nothing to guard
            // A left connection removes nothing: what a durable note guards is not sent (as TbarJournal.Note).
            if (left.IsCancellationRequested) return !durable;
            if (!journal.Fence(left)) return false;
            if (Interlocked.Exchange(ref fenced, 1) == 0) say("T-bar: " + JournalOffLine);
            return true;
        };
    }

    /** The first connection's memory for a journal the last bridge left: its throw to look at, or the T-bar left to the operator. */
    /// <param name="cleared">Not acted on: whether its removal was written through (if not, the first connection tries again).</param>
    internal static DeskActions.Memory LeftJournalMemory(TbarJournal.Entry e, bool use, bool cleared = true) =>
        // Stamped with the entry's OBS (design 6): the carried memory's filter keeps it only for the same OBS run.
        new(use ? StudioFader.Memory.FromJournal(e.Held, e.Obs) : new StudioFader.Memory { LeftToOperator = true, JournalOpen = !cleared, Obs = e.Obs }, null);

    /**
     * The first connection's memory for a journal the last bridge left: the decision (LeftJournalAsync) applied, the journal
     * removed when it is not acted on, and the operator told when there is something to tell. A decision that fails leaves
     * the T-bar to the operator, so the one shot never depends on it (Sonnet QA round 5).
     */
    internal static async Task<DeskActions.Memory> TakeLeftJournalAsync(TbarJournal.Entry e, TbarJournal journal, Func<Task<(bool Use, string Say)>> decide, Action<string> say)
    {
        bool use; string words;
        try { (use, words) = await decide(); }
        catch (Exception x) { (use, words) = (false, $"T-bar: {StudioFader.JournalLeftToOperator} ({x.GetType().Name})"); } // a stop too: the stop goes on by its own token
        bool cleared = use || journal.Note(null, durable: true);
        if (words.Length > 0) say(words);
        return LeftJournalMemory(e, use, cleared);
    }

    /**
     * The T-bar's route on each connection as Listen sets it up (SetUpTbarAsync; the T-bar design v7, section 6, checklist K2 to
     * K6 and K21), against the fake Midi Fadester (VendorTbarSelfTests.FakeMidiFadester): the hello first, and a connection gone
     * or a stop then touches nothing (the left journal, the memory, the journal file); OBS still loading is asked five more
     * times; the route table at the connection, with the slider helper looked at on today's path only; the sign-in fence before
     * the left journal; the gate on the backend; and LeftJournalMemory stamped with the entry's OBS.
     */
    private static async Task CheckTbarRoute()
    {
        static void Check(bool ok, string message) { if (!ok) throw new Exception("T-bar route self-test: " + message); }
        var cfg = new BridgeConfig { Host = "127.0.0.1", Port = 4455 };
        string dir = Path.Combine(Path.GetTempPath(), "fadester-tbar-route-" + Guid.NewGuid().ToString("N"));
        try
        {
            string file = TbarJournal.Location(dir, 4455);
            var held = new StudioFader.Held(new(new("a", "b"), "Fondu-id") { Id = "old-throw" }, 0.4, false, null);
            new TbarJournal(file) { Obs = "127.0.0.1:4455/mf:previous" }.Note(held, durable: true);
            string before = File.ReadAllText(file);
            var memory = new DeskActions.Memory(new StudioFader.Memory { Owed = new("Coupe", "Fondu", 1), Obs = "127.0.0.1:4455/mf:previous" }, null);
            Task<JsonObject> NoRpc(string name, JsonObject? data) => throw new InvalidOperationException("nothing may be asked of OBS here: " + name);

            // K2: gone during the hello, or the app stopping: it throws before anything is touched; no backend, no helper.
            foreach (bool stopping in new[] { false, true })
            {
                var obs = new StudioFaderSelfTests.Obs();
                var mf = new VendorTbarSelfTests.FakeMidiFadester(obs) { HelloError = new IOException("OBS disconnected.") };
                var journal = new TbarJournal(file) { Obs = "unchanged" };
                var left = new LeftBehind { Entry = journal.Read() };
                bool helper = false; var said = new List<string>();
                using var stop = new CancellationTokenSource();
                if (stopping) stop.Cancel();
                Exception? thrown = null;
                try { await SetUpTbarAsync(cfg, new VendorTBar(mf.Call), () => !stopping, stop.Token, () => { helper = true; return "42@7"; }, journal, left, memory, NoRpc, said.Add); }
                catch (Exception e) { thrown = e; }
                Check(thrown is IOException or OperationCanceledException && left.Entry != null && journal.Obs == "unchanged" && File.ReadAllText(file) == before &&
                      !helper && said.Count == 0 && memory.Fader.Owed != null, $"K2 ({(stopping ? "stopping" : "gone")}): nothing touched: {thrown?.GetType().Name}");
            }
            // K3: OBS still loading (207): asked again after 200, 400, 800, 1600 and 2000 ms, then the connection fails; an answer
            // in between decides.
            foreach (int notReady in new[] { 6, 5 })
            {
                var obs = new StudioFaderSelfTests.Obs();
                var mf = new VendorTbarSelfTests.FakeMidiFadester(obs) { NotReady = notReady };
                var waits = new List<int>();
                var left = new LeftBehind();
                Exception? thrown = null; TbarSetup? setup = null;
                try { (setup, _) = await SetUpTbarAsync(cfg, new VendorTBar(mf.Call), () => false, CancellationToken.None, () => "42@7", new TbarJournal(file), left, null, NoRpc, _ => { }, ms => { waits.Add(ms); return Task.CompletedTask; }); }
                catch (Exception e) { thrown = e; }
                Check(waits.SequenceEqual([200, 400, 800, 1600, 2000]), $"K3: five asks again, 200 to 2000 ms: {string.Join(",", waits)}");
                if (notReady == 6) Check(thrown is IOException && mf.Log.Count(l => l == "presence") == 6, "K3: still loading after five more: the connection fails");
                else Check(setup?.Route == TbarRoute.MidiFadester, "K3: an answer on the last ask decides");
            }
            // K4: the route at the connection: Midi Fadester (its identity, its backend, no helper), today's path (the helper's OBS
            // process, no backend), silent three times (T-bar off: the closed backend, no helper, no identity, said once).
            foreach (var (why, set, route) in new (string, Action<VendorTbarSelfTests.FakeMidiFadester>, TbarRoute)[]
            {
                ("Midi Fadester", _ => { }, TbarRoute.MidiFadester),
                ("no such vendor", m => m.HelloError = new ObsError("CallVendorRequest", 600, "No vendor"), TbarRoute.Today),
                ("silent", m => m.HellosSilent = 3, TbarRoute.Off)
            })
            {
                var obs = new StudioFaderSelfTests.Obs();
                var mf = new VendorTbarSelfTests.FakeMidiFadester(obs);
                set(mf);
                int helper = 0; var said = new List<string>();
                var journal = new TbarJournal(file);
                var (setup, _) = await SetUpTbarAsync(cfg, new VendorTBar(mf.Call), () => false, CancellationToken.None, () => { helper++; return "42@7"; }, journal, new LeftBehind(), null, NoRpc, said.Add);
                Check(setup.Route == route, why + ": the route");
                if (route == TbarRoute.MidiFadester)
                    Check(setup.Identity == "127.0.0.1:4455/mf:" + mf.Instance && setup.Backend?.Route == TbarRoute.MidiFadester && helper == 0 && journal.Obs == setup.Identity &&
                          said.SequenceEqual(["T-bar: " + VendorTBar.ViaMidiFadester]), "K4: Midi Fadester: its identity and backend, no helper looked at, one line");
                else if (route == TbarRoute.Today)
                    Check(setup.Identity == "127.0.0.1:4455/42@7" && setup.Backend == null && helper == 1 && said.SequenceEqual(["T-bar: " + VendorTBar.ViaHelper]), "K4: today's path: the helper's OBS process");
                else
                    Check(setup.Identity == "" && setup.Backend?.Route == TbarRoute.Off && helper == 0 && said.SequenceEqual(["T-bar: " + VendorTBar.OffLine]) &&
                          mf.Log.Count(l => l == "presence") == 3, "K4: silent three times: the T-bar off, the closed backend, no helper started, said once");
            }
            // K4b (Codex final review, finding 2): the T-bar off with its fence unanswered keeps fencing in the background, sends
            // nothing else, and once a fence is answered an earlier connection's late write is refused.
            {
                var obs = new StudioFaderSelfTests.Obs();
                var mf = new VendorTbarSelfTests.FakeMidiFadester(obs) { HellosSilent = 3 };
                long dead = mf.Epoch;
                mf.Next("tbar_read", "lost"); mf.Next("tbar_read", "lost"); mf.Next("tbar_read", "lost");
                var waits = new List<int>();
                var (setup, _) = await SetUpTbarAsync(cfg, new VendorTBar(mf.Call), () => false, CancellationToken.None, () => "42@7", new TbarJournal(file), new LeftBehind(), null, NoRpc, _ => { },
                    ms => { waits.Add(ms); return Task.CompletedTask; });
                Check(setup.Route == TbarRoute.Off && setup.Backend?.Route == TbarRoute.Off && setup.Fencing != null && await setup.Fencing, "K4b: the T-bar off, fenced again until answered");
                Check(mf.Log.SequenceEqual(["presence", "presence", "presence", "read+fence !lost", "read+fence !lost", "read+fence !lost", "read+fence"]) &&
                      waits.SequenceEqual([TbarSignIn.OffFenceRetryMs, TbarSignIn.OffFenceRetryMs, TbarSignIn.OffFenceRetryMs]),
                    "K4b: only fences, a second apart: " + string.Join(",", mf.Log) + " / " + string.Join(",", waits));
                var late = await mf.Call("tbar_move", new JsonObject { ["epoch"] = dead, ["throw"] = "old", ["from"] = 0, ["to"] = 400 }, 700);
                Check((string?)late["error_code"] == "tbar_stale" && mf.Writes == 0, "K4b: an earlier connection's write after the answered fence is refused");
            }
            // K5: the sign-in fence before the left journal is looked at; a dead bridge's move and release, delivered after the
            // fence, are refused (their epoch is older).
            {
                var obs = new StudioFaderSelfTests.Obs { Cursor = 0.4 };
                var mf = new VendorTbarSelfTests.FakeMidiFadester(obs);
                long dead = mf.Epoch;
                var order = new List<string>();
                Task<JsonObject> Rpc(string name, JsonObject? data) { order.Add("journal:" + name); return obs.Call(name, data); }
                var vendor = new VendorTBar(async (type, data, ms) => { order.Add("mf:" + type + ((bool?)data["fence"] == true ? "+fence" : "")); return await mf.Call(type, data, ms); });
                var journal = new TbarJournal(file);
                var left = new LeftBehind { Entry = journal.Read() }; // from another OBS run: not acted on, its cursor looked at
                var said = new List<string>();
                var (setup, carried) = await SetUpTbarAsync(cfg, vendor, () => false, CancellationToken.None, () => "42@7", journal, left, null, Rpc, said.Add);
                // The left journal's look at OBS is Midi Fadester's read on this route (agy review r1, finding 12).
                Check(order.SequenceEqual(["mf:presence", "mf:tbar_read+fence", "mf:tbar_read"]), "K5: hello, fence, then the left journal: " + string.Join(",", order));
                Check(left.Entry == null && carried?.Fader.LeftToOperator == true && carried.Fader.Held == null, "K5: another OBS run's journal is not acted on");
                foreach (var late in new[]
                {
                    new JsonObject { ["epoch"] = dead, ["throw"] = "old-throw", ["from"] = 0, ["to"] = 400 },
                    new JsonObject { ["epoch"] = dead, ["throw"] = "old-throw", ["from"] = 409, ["end"] = "take" }
                })
                {
                    var answer = await mf.Call(late.ContainsKey("to") ? "tbar_move" : "tbar_release", late, 700);
                    Check((string?)answer["error_code"] == "tbar_stale" && mf.Writes == 0, "K5: a dead bridge's request after the fence is refused");
                }
            }
            // K6: a left connection sends none of the three: refused before anything goes, as a refusal.
            {
                var obs = new StudioFaderSelfTests.Obs();
                var mf = new VendorTbarSelfTests.FakeMidiFadester(obs);
                var vendor = new VendorTBar(mf.Call);
                Check(await vendor.FenceAsync(), "fence");
                int sent = mf.Log.Count;
                using var conn = new ConnectionStop();
                var desk = ConnectionDesk(cfg, obs.Call, (_, _) => Task.CompletedTask, conn, tbar: vendor.Backend(), obsIdentity: "127.0.0.1:4455/mf:" + mf.Instance);
                conn.Left.Cancel();
                var gated = GatedTbar(vendor.Backend(), conn.Left.Token);
                foreach (var call in new Func<Task>[] { () => gated.Read(true), () => gated.Move("n", 0, 51), () => gated.Release("n", 51, true) })
                {
                    try { await call(); Check(false, "a left connection's T-bar call went"); }
                    catch (TbarRefusal) { }
                }
                foreach (string action in new[] { "fader.forward", "take", "fader.cancel" })
                    try { await desk.Dispatch(action); } catch (Exception e) when (e is InvalidOperationException or IOException or OperationCanceledException) { }
                Check(mf.Log.Count == sent, "K6: a left connection sends none of the three: " + string.Join(",", mf.Log.Skip(sent)));
            }
            // The one-shot --dispatch refuses Preview to Program and Cut: only the running bridge watches the transitions OBS runs
            // (Codex review r1, finding 6).
            Check(NeedsSession("take") && NeedsSession("take.cut") && NeedsSession("fader.forward") && !NeedsSession("preview.next") && !NeedsSession("fader.status"),
                "--dispatch: Preview to Program and Cut need the running bridge");
            // K21: LeftJournalMemory stamps the entry's OBS, used or not.
            var entry = new TbarJournal.Entry(held, DateTime.UtcNow, "127.0.0.1:4455/mf:previous");
            Check(LeftJournalMemory(entry, true).Fader.Obs == entry.Obs && LeftJournalMemory(entry, false).Fader.Obs == entry.Obs, "K21: LeftJournalMemory stamps the entry's identity");
        }
        finally { if (Directory.Exists(dir)) Directory.Delete(dir, true); }
    }

    /** The bridge's handling of a journal the last bridge left (LeftJournalAsync, LeftJournalMemory, TakeLeftJournalAsync). */
    private static async Task CheckLeftJournal()
    {
        static void Check(bool ok, string message) { if (!ok) throw new Exception("Left journal self-test: " + message); }
        var held = new StudioFader.Held(new(new("a", "b"), "t"), 0.4, false, null);
        var now = new DateTime(2026, 11, 29, 12, 0, 0, DateTimeKind.Utc);
        const string Obs = "127.0.0.1:4455/42@7";
        var entry = new TbarJournal.Entry(held, now.AddMinutes(-1), Obs);
        double cursor = 0.4; bool fail = false; int reads = 0;
        Task<System.Text.Json.Nodes.JsonObject> Rpc(string name, System.Text.Json.Nodes.JsonObject? data)
        {
            reads++;
            if (fail) throw new IOException("OBS did not answer.");
            return Task.FromResult(new System.Text.Json.Nodes.JsonObject { ["transitionCursor"] = cursor });
        }
        var same = await LeftJournalAsync(entry, Obs, now, Rpc);
        Check(same.Use && same.Say == "" && reads == 0, "the same OBS, recent: looked at, nothing read or said here");
        Check(LeftJournalMemory(entry, true).Fader.Held == held && LeftJournalMemory(entry, true).Fader.Restored, "its throw goes to the first connection");
        foreach (var (e, why) in new[] { (entry, "another OBS"), (entry with { SavedUtc = now - TbarJournal.MaxAge - TimeSpan.FromMinutes(1) }, "too old"), (entry with { Obs = "" }, "an OBS not told") })
        {
            string obsNow = why == "another OBS" ? "127.0.0.1:4455/43@9" : Obs;
            cursor = 0.4; fail = false;
            var partWay = await LeftJournalAsync(e, obsNow, now, Rpc);
            cursor = 0;
            var atRest = await LeftJournalAsync(e, obsNow, now, Rpc);
            fail = true;
            var unknown = await LeftJournalAsync(e, obsNow, now, Rpc);
            Check(!partWay.Use && partWay.Say == "T-bar: " + StudioFader.JournalLeftToOperator && !atRest.Use && atRest.Say == "" &&
                  !unknown.Use && unknown.Say.Length > 0, why + ": never acted on; told only with the T-bar part-way or not known");
            var memory = LeftJournalMemory(e, false).Fader;
            Check(memory.Held == null && !memory.Restored && memory.LeftToOperator, why + ": the T-bar is left to the operator");
        }
        // Taken: a decision that throws still leaves the T-bar to the operator and removes the journal.
        string dir = Path.Combine(Path.GetTempPath(), "fadester-left-journal-" + Guid.NewGuid().ToString("N"));
        try
        {
            var journal = new TbarJournal(TbarJournal.Location(dir, 4455));
            var said = new List<string>();
            journal.Note(held, durable: true);
            var failed = await TakeLeftJournalAsync(entry, journal, () => throw new InvalidOperationException("broken"), said.Add);
            Check(failed.Fader.LeftToOperator && failed.Fader.Held == null && journal.Read() == null && said.Count == 1, "a decision that throws: left to the operator, journal removed, told");
            journal.Note(held, durable: true); said.Clear();
            var taken = await TakeLeftJournalAsync(entry, journal, () => Task.FromResult((true, "")), said.Add);
            Check(taken.Fader.Restored && taken.Fader.Held == held && journal.Read() != null && said.Count == 0, "a usable journal: its throw goes on, the journal stays");
            journal.Note(null, durable: true);
        }
        finally { if (Directory.Exists(dir)) Directory.Delete(dir, true); }
    }

    /**
     * A bridge whose journal folder cannot be written (Probe false) with an entry an earlier bridge left (TbarJournalFor,
     * Codex review r1, finding 1): the entry is removed before any T-bar move goes without notes, or the moves are refused
     * until it can be; then, the folder writable again, a restarted bridge finds no old entry to close a new throw as.
     */
    private static async Task CheckJournalFence()
    {
        static void Check(bool ok, string message) { if (!ok) throw new Exception("Journal fence self-test: " + message); }
        var old = new StudioFader.Held(new(new("a", "b"), "t"), 0.4, false, null);
        var fresh = new StudioFader.Held(new(new("a", "b"), "t"), 0.4, false, 0.4); // the same scenes, transition and spot
        const string Obs = "127.0.0.1:4455/42@7";
        string dir = Path.Combine(Path.GetTempPath(), "fadester-journal-fence-" + Guid.NewGuid().ToString("N"));
        try
        {
            string file = TbarJournal.Location(dir, 4455);
            void Leave() { var last = new TbarJournal(file) { Obs = Obs }; Check(last.Note(old, durable: true) && new TbarJournal(file).Read() != null, "the old entry is written"); }
            // Storage down at the start and through the first move: the probe fails, the old entry cannot be removed, the
            // move is refused; storage back: the next move removes it first, then goes on without notes (said once).
            Leave();
            bool down = true;
            var journal = new TbarJournal(file) { Obs = Obs, TestSeams = new() { Fail = () => down } };
            var said = new List<string>();
            Check(!journal.Probe(), "the probe fails");
            var note = TbarJournalFor(journal, false, said.Add);
            Check(note != null && said.Count == 0, "an old entry not removed: T-bar moves are gated, nothing said yet");
            Check(!note!(fresh, true, default), "a move while the old entry stays is refused");
            Check(note(null, true, default), "nothing to note is never refused");
            Check(new TbarJournal(file).Read() != null, "the old entry is still there (no move went)");
            down = false;
            Check(note(fresh, true, default) && note(fresh, false, default) && said.Count == 1 && said[0] == "T-bar: " + JournalOffLine, "storage back: the move goes, said once");
            Check(new TbarJournal(file).Read() == null, "the old entry was removed before the move went");
            // Restarted with storage back: the journal works and no entry can close this run's throw as the old one.
            var restarted = new TbarJournal(file) { Obs = Obs };
            Check(restarted.Probe() && restarted.Read() == null, "a restart finds no old entry");
            // The probe fails but the removal works: the T-bar works as before the journal (no gate), the entry gone.
            Leave(); said.Clear();
            int fails = 3; // the probe's tries
            var removable = new TbarJournal(file) { Obs = Obs, TestSeams = new() { Fail = () => fails-- > 0 } };
            Check(!removable.Probe(), "the probe fails (each try)");
            Check(TbarJournalFor(removable, false, said.Add) == null && said.Count == 1 && new TbarJournal(file).Read() == null, "removed at the start: no gate, said once");
            // A folder that can be written: the journal itself.
            var on = new TbarJournal(file) { Obs = Obs };
            Check(TbarJournalFor(on, true, said.Add) != null && said.Count == 1, "a writable folder: the journal, nothing said");
            // The removal is believed only when Windows says the file is gone (agy QA of the Codex r1 fixes, finding 1): a
            // journal file that cannot be removed (read-only), or a look that ends in an access error, is never "gone".
            Leave(); said.Clear();
            File.SetAttributes(file, FileAttributes.ReadOnly);
            var stuck = new TbarJournal(file) { Obs = Obs };
            var stuckNote = TbarJournalFor(stuck, false, said.Add);
            Check(stuckNote != null && !stuckNote(fresh, true, default) && new TbarJournal(file).Read() != null && said.Count == 0, "a journal file that cannot be removed: moves refused, the entry kept");
            File.SetAttributes(file, FileAttributes.Normal);
            Check(stuckNote!(fresh, true, default) && new TbarJournal(file).Read() == null && said.Count == 1, "removable again: the next move removes it first");
            Leave(); said.Clear();
            bool blind = true;
            var unseen = new TbarJournal(file) { Obs = Obs, TestSeams = new() { FailLook = () => blind } };
            Check(!unseen.Fence() && !File.Exists(file), "removed, but the look that confirms it fails: not fenced (the file is gone here, which the look could not tell)");
            blind = false;
            Check(unseen.Fence(), "the look answers: fenced");
            // A left connection removes nothing and sends nothing a durable note guards (agy finding 4); Idle waits for a fence.
            Leave(); said.Clear();
            bool held2 = true;
            var gated = new TbarJournal(file) { Obs = Obs, TestSeams = new() { Fail = () => held2 } };
            var gatedNote = TbarJournalFor(gated, false, said.Add)!;
            using (var gone = new CancellationTokenSource())
            {
                gone.Cancel();
                held2 = false;
                Check(!gatedNote(fresh, true, gone.Token) && gatedNote(fresh, false, gone.Token) && new TbarJournal(file).Read() != null, "a left connection: nothing removed, the durable move refused");
                Check(!gated.Fence(gone.Token) && new TbarJournal(file).Read() != null, "Fence for a left connection removes nothing");
            }
            await gated.Idle;
            new TbarJournal(file).Note(null, durable: true);

            // A real fader (agy finding 2): a refused first move from rest, here with a Cut that lends a Fade, latches
            // nothing and gives the Fade back; Preview to Program and Cut still work; once the entry can be removed the next
            // move goes.
            Leave(); said.Clear();
            bool down2 = true;
            var real = new TbarJournal(file) { Obs = Obs, TestSeams = new() { Fail = () => down2 } };
            Check(!real.Probe(), "the probe fails (fader case)");
            var realNote = TbarJournalFor(real, false, said.Add);
            var obs = new StudioFaderSelfTests.Obs { Transition = "Coupe" };
            StudioFader Fader(StudioFaderSelfTests.Obs o) => new(o.Call, 0.05, o.NativeMove) { Journal = ForConnection(realNote, default), DelayAsync = _ => Task.CompletedTask };
            var fader = Fader(obs);
            string refused = "";
            try { await fader.MoveToAsync(0.4); } catch (IOException e) { refused = e.Message; }
            Check(refused == StudioFader.JournalUnwritable && obs.Moves == 0 && obs.Cursor == 0 && obs.Transition == "Coupe" && !fader.HasRememberedSweep,
                $"a refused first move: nothing sent, the lent Fade given back ({obs.Transition}), no throw remembered: {refused}");
            refused = "";
            try { await fader.DispatchAsync("fader.forward"); } catch (IOException e) { refused = e.Message; }
            Check(refused == StudioFader.JournalUnwritable && obs.Moves == 0, "the next move tries again (refused again, not latched): " + refused);
            await fader.DispatchAsync("take");
            Check(obs.Program == "b" && obs.Transition == "Coupe", $"Preview to Program still works (Program {obs.Program}, transition {obs.Transition})");
            obs.Preview = obs.Program == "a" ? "b" : "a"; string before = obs.Program;
            await Task.Delay(500); // past the double-press window after the take
            await fader.DispatchAsync("take.cut");
            Check(obs.Program != before, $"Cut still works (Program {obs.Program}, was {before})");
            down2 = false;
            Check(await fader.MoveToAsync(0.4) && obs.Moves == 1 && obs.Cursor is > 0 and < 1 && new TbarJournal(file).Read() == null && said.Count == 1,
                $"storage back: the old entry is removed, then the move goes (moves {obs.Moves}, cursor {obs.Cursor})");
            await fader.CancelAsync();
            await real.Idle;
        }
        finally
        {
            // A journal file a failed check left read-only would make the clean-up throw and hide that failure.
            try { if (File.Exists(TbarJournal.Location(dir, 4455))) File.SetAttributes(TbarJournal.Location(dir, 4455), FileAttributes.Normal); } catch (IOException) { } catch (UnauthorizedAccessException) { }
            if (Directory.Exists(dir)) Directory.Delete(dir, true);
        }
    }

    [System.Runtime.InteropServices.DllImport("kernel32.dll", CharSet = System.Runtime.InteropServices.CharSet.Unicode, SetLastError = true)]
    private static extern IntPtr CreateJobObject(IntPtr attributes, string name);
    [System.Runtime.InteropServices.DllImport("kernel32.dll", SetLastError = true)]
    private static extern bool AssignProcessToJobObject(IntPtr job, IntPtr process);
    [System.Runtime.InteropServices.DllImport("kernel32.dll", SetLastError = true)]
    private static extern bool CloseHandle(IntPtr handle);

    /**
     * The T-bar helper and Dispose (agy reviews 3 and 4, Codex review 4 of PR #92), with stand-ins for OBS's process (this
     * one) and the helper (cmd.exe), so no OBS is needed: a request after Dispose starts nothing; a Dispose while a
     * request waits for the panel's job leaves no helper started; a Dispose while the helper has the request ends it at
     * once as a lost connection, with the helper gone.
     */
    private static async Task CheckNativeTBarDisposed()
    {
        static void Check(bool ok, string message) { if (!ok) throw new Exception("T-bar dispose self-test: " + message); }
        static async Task<string> Said(Func<Task> attempt)
        {
            try { await attempt(); return ""; } catch (IOException e) { return e.Message; }
        }
        const string lost = "Lost the OBS slider connection.";
        var tbar = new NativeTBar(1);
        tbar.Dispose();
        tbar.Dispose(); // twice is fine
        foreach (var attempt in new Func<Task>[] { () => tbar.ReadAsync(), () => tbar.MoveAsync(0, 0.5) })
            Check(await Said(attempt) == lost, "after Dispose: a lost connection, nothing started");

        // A stand-in helper (cmd.exe's own commands, no child process): reads the request, marks that it has it, then
        // waits for more input and never answers; it ends when its input is closed (Close).
        string mark = Path.Combine(Path.GetTempPath(), "fadester-tbar-" + Guid.NewGuid().ToString("N"));
        ProcessStartInfo Helper(int _)
        {
            var start = new ProcessStartInfo(Path.Combine(Environment.SystemDirectory, "cmd.exe"),
                "/d /q /c set /p line= & echo got>\"%FADESTER_MARK%\" & set /p wait=")
            { UseShellExecute = false, CreateNoWindow = true, RedirectStandardInput = true, RedirectStandardOutput = true, RedirectStandardError = true };
            start.Environment["FADESTER_MARK"] = mark;
            return start;
        }
        try
        {
            // Dispose while the request waits for the panel's job: no helper is ever started.
            var job = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);
            var waiting = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);
            int helpers = 0, starts = 0;
            var first = new NativeTBar(1)
            {
                ObsForTests = Process.GetCurrentProcess,
                HelperForTests = pid => { Interlocked.Increment(ref helpers); return Helper(pid); },
                BeforeChildForTests = () => { waiting.TrySetResult(); return job.Task; },
                StartedForTests = _ => Interlocked.Increment(ref starts)
            };
            var read = Said(() => first.ReadAsync());
            await waiting.Task.WaitAsync(TimeSpan.FromSeconds(10));
            first.Dispose();
            job.SetResult();
            Check(await read.WaitAsync(TimeSpan.FromSeconds(10)) == lost, "Dispose during the panel's job: a lost connection");
            await Task.Delay(300);
            Check(Volatile.Read(ref helpers) == 1 && Volatile.Read(ref starts) == 0 && !File.Exists(mark),
                $"Dispose during the panel's job: the helper was prepared but never started (prepared {helpers}, started {starts})");

            // Dispose while the helper has the request: the request ends at once as a lost connection.
            int startedId = 0;
            var second = new NativeTBar(1)
            {
                ObsForTests = Process.GetCurrentProcess, HelperForTests = Helper, BeforeChildForTests = () => Task.CompletedTask,
                StartedForTests = p => startedId = p.Id
            };
            var reading = Said(() => second.ReadAsync());
            for (int i = 0; i < 200 && !File.Exists(mark); i++) await Task.Delay(25);
            Check(File.Exists(mark), "the stand-in helper has the request (precondition)");
            // Timed from the Dispose: well under the request's own 3 s answer wait, so it is the Dispose that ends it.
            var clock = Stopwatch.StartNew();
            second.Dispose();
            Check(await reading.WaitAsync(TimeSpan.FromSeconds(10)) == lost && clock.ElapsedMilliseconds < 1000,
                "Dispose during a request: a lost connection, at once (" + clock.ElapsedMilliseconds + " ms after Dispose)");
            // The helper itself is gone: Dispose closed its input (it ends then) or ended it. Its Process object was
            // disposed with the connection, so it is looked up again by its id (taken when it started).
            int helperId = startedId;
            Check(helperId != 0, "the stand-in helper was started (precondition)");
            bool helperGone;
            try { using var again = Process.GetProcessById(helperId); helperGone = again.WaitForExit(5000); }
            catch (ArgumentException) { helperGone = true; } // no such process any more
            Check(helperGone, "Dispose during a request: the helper ended");
        }
        finally { try { File.Delete(mark); } catch (Exception) { } }
    }

    /**
     * The bridge waits to be in the panel's job before it starts the OBS slider helper (PanelJob, the review of 1.6.0): a
     * process outside the named job is waited for until it is put in it, or until the wait runs out; a job that is gone, or
     * no job named, is not waited for. Run against a child process and a job of the test's own (no limits set).
     */
    private static void CheckPanelJob()
    {
        static void Check(bool ok, string message) { if (!ok) throw new Exception("Panel job self-test: " + message); }
        static bool Wait(IntPtr process, string? job, int timeoutMs) => PanelJob.WaitAsync(process, job, timeoutMs).GetAwaiter().GetResult();
        string name = @"Local\FadesterCompanionJobTest-" + Guid.NewGuid().ToString("N");
        IntPtr job = CreateJobObject(IntPtr.Zero, name);
        Check(job != IntPtr.Zero, "a job of the test's own");
        using var child = Process.Start(new ProcessStartInfo(Path.Combine(Environment.SystemDirectory, "cmd.exe"), "/d /c \"set /p line=\"")
            { UseShellExecute = false, CreateNoWindow = true, RedirectStandardInput = true, RedirectStandardOutput = true })!;
        Task<bool> adding = Task.FromResult(false);
        try
        {
            Check(Wait(child.Handle, null, 1000) && Wait(child.Handle, "", 1000), "not started by the panel: no wait");
            Check(Wait(child.Handle, name + "-gone", 1000), "a job that is gone: no wait");
            var waited = Stopwatch.StartNew();
            Check(!Wait(child.Handle, name, 200) && waited.ElapsedMilliseconds >= 190, "outside the job: waited for, up to the limit");
            // Put in the job while the bridge waits, as the panel does a moment after the start.
            adding = Task.Run(async () => { await Task.Delay(100); return AssignProcessToJobObject(job, child.Handle); });
            waited.Restart();
            Check(Wait(child.Handle, name, 5000) && adding.Result && waited.ElapsedMilliseconds < 4000, "put in the job meanwhile: the wait ends");
            Check(Wait(child.Handle, name, 0), "in the job: no wait");
        }
        // The job handle stays open until the add has run, whatever failed.
        finally { try { adding.Wait(5000); } catch (Exception) { } try { child.Kill(); } catch (Exception) { } CloseHandle(job); }
    }

    private static async Task CheckLeaveOrder()
    {
        static void Check(bool ok, string message) { if (!ok) throw new Exception("Leave self-test: " + message); }
        var order = new List<string>(); var said = new List<string>();
        Task Step(string name) { order.Add(name); return Task.CompletedTask; }
        await LeaveAsync(() => order.Add("stop-taking"), () => false, () => Step("cancel"), () => Step("settle"), () => Step("close"), () => Step("audio"), said.Add);
        Check(string.Join(",", order) == "stop-taking,cancel,settle,close,audio", "the T-bar cancel and the settle come before the mixer link and the fades: " + string.Join(",", order));
        // A slow mixer link or fade stop cannot hold up the T-bar: it is already safe when they start.
        order.Clear();
        var slow = new TaskCompletionSource();
        var leaving = LeaveAsync(() => { }, () => false, () => Step("cancel"), () => Step("settle"), () => { order.Add("close"); return slow.Task; }, () => Step("audio"), said.Add);
        Check(string.Join(",", order) == "cancel,settle,close" && !leaving.IsCompleted, "the T-bar is settled while the mixer link is still closing");
        slow.SetResult(); await leaving;
        // A cancel that fails skips nothing; with OBS gone there is nothing to cancel or settle.
        order.Clear(); said.Clear();
        await LeaveAsync(() => { }, () => false, () => throw new IOException("lost"), () => Step("settle"), () => Step("close"), () => Step("audio"), said.Add);
        Check(string.Join(",", order) == "settle,close,audio" && said.SequenceEqual(new[] { "Could not cancel T-bar: lost" }), "a failed cancel skips no other step");
        order.Clear();
        await LeaveAsync(() => { }, () => true, () => Step("cancel"), () => Step("settle"), () => Step("close"), () => Step("audio"), said.Add);
        Check(string.Join(",", order) == "close,audio", "with OBS gone, no T-bar call is made");
        // OBS stalls (each call would wait its full 5 s): the cancel and the settle each get their try within their own
        // cap, and the whole stays bounded. Here with caps of 300 ms and 100 ms; the real ones are CancelCapMs, SettleCapMs and LinkCapMs.
        order.Clear(); said.Clear();
        var stalled = new TaskCompletionSource();
        Task Stall(string name) { order.Add(name); return stalled.Task; }
        var took = System.Diagnostics.Stopwatch.StartNew();
        await LeaveAsync(() => { }, () => false, () => Stall("cancel"), () => Stall("settle"), () => Stall("close"), () => Stall("audio"), said.Add, 300, 300, 100);
        Check(string.Join(",", order) == "cancel,settle,close,audio", "with OBS stalled every step still gets its try: " + string.Join(",", order));
        // About 0.8 s; the bound only has to show that the leave ends at all with OBS stalled for good, so it leaves a loaded
        // machine plenty of room (Sonnet QA round 18, finding 2).
        Check(took.ElapsedMilliseconds < 10 * (2 * 300 + 2 * 100), "with OBS stalled the leave is bounded by its caps (" + took.ElapsedMilliseconds + " ms)");
        Check(said.Count == 4 && said[0] == "Could not cancel T-bar: OBS did not answer within 0.3 s." && said[1].StartsWith("Could not put the transition back: OBS did not answer", StringComparison.Ordinal),
            "each step that OBS left unanswered is said: " + string.Join(" | ", said));
        stalled.SetResult();
        await CheckLeftCalls();
        Check(LeaveCapMs == 13_000 && CancelCapMs == 8000 && SettleCapMs == 3000 && StopWorstMs == 74_000 && StopBoundMs > StopWorstMs + 3000,
            "the budget: the action under way 60 s, cancel 8 s, settle 3 s, link 1 s + 1 s, below the bridge's own bound");
        await CheckSlowStop();
        await CheckStopKeepsCleanup();
        await CheckAbandonedCancel();
        await CheckLateCut();
        await CheckGivenUpAction();
        await CheckPutBackCatch();
        await CheckRound3();
        await CheckRound12();
        await CheckRound13();
        await CheckRound14();
        await CheckRound15();
        CheckPanelJob();
        await CheckNativeTBarDisposed();
        await CheckLeftJournal();
        await CheckJournalFence();
        await CheckTbarRoute();
        Console.WriteLine(await StudioFaderFuzz.RunAsync());
    }

    /**
     * A reconnect with OBS slow to answer, with the gate the bridge puts on each connection's desk: the cancel that was
     * left behind does not land after the settle, nothing of the old desk (its fades, its mixer link) reaches OBS after
     * the leave, and the next connection's desk is not held back by it.
     */
    private static async Task CheckLeftCalls()
    {
        static void Check(bool ok, string message) { if (!ok) throw new Exception("Leave self-test: " + message); }
        var sent = new List<string>();
        Task<JsonObject> Obs(string name, JsonObject? data) { lock (sent) sent.Add(name); return Task.FromResult(new JsonObject()); }
        using var oldConnection = new CancellationTokenSource();
        var oldRpc = GatedRpc(Obs, oldConnection.Token);
        var oldMove = GatedMove((from, to) => { lock (sent) sent.Add($"slider {from}->{to}"); return Task.CompletedTask; }, oldConnection.Token);
        var obsSlow = new TaskCompletionSource();
        bool lateRefused = false, fadeRefused = false;
        async Task Cancel()
        {
            await oldMove(0.4, 0.2);
            await obsSlow.Task; // OBS is slow: the cancel is left behind here
            try { await oldMove(0.2, 0); await oldRpc("SetTBarPosition", null); }
            catch (OperationCanceledException) { lateRefused = true; }
        }
        async Task Settle()
        {
            obsSlow.SetResult(); // the late cancel goes on now, while the settle runs
            await Task.Delay(100);
            await oldRpc("SetCurrentSceneTransition", null);
        }
        var said = new List<string>();
        await LeaveAsync(() => { }, () => false, Cancel, Settle, () => Task.CompletedTask, () => Task.CompletedTask, said.Add, 200, 1000, 100);
        oldConnection.Cancel(); // as Listen does once LeaveAsync returns
        // A fade of the old desk that wakes up after the leave, as the mixer link's worker or a ramp would.
        try { await oldRpc("SetInputVolume", null); } catch (OperationCanceledException) { fadeRefused = true; }
        // The next connection's desk resumes on its own gate.
        using var newConnection = new CancellationTokenSource();
        await GatedRpc(Obs, newConnection.Token)("GetSceneTransitionList", null);
        List<string> order; lock (sent) order = sent.ToList();
        Check(lateRefused && !order.Contains("slider 0.2->0") && !order.Contains("SetTBarPosition"), "a cancel left behind does not reach OBS after the settle: " + string.Join(",", order));
        Check(fadeRefused && !order.Contains("SetInputVolume"), "nothing of the old desk reaches OBS after the leave");
        Check(string.Join(",", order) == "slider 0.4->0.2,SetCurrentSceneTransition,GetSceneTransitionList", "what reached OBS, in order: " + string.Join(",", order));
    }

    /**
     * A stop with OBS slow: a T-bar cancel of ten calls with its release at call 7 (the real one is 10 to 16, release at
     * call 6 or 7) runs within the real CancelCapMs, none of its calls is refused, and the release reaches OBS, so OBS's
     * Transition button is not left locked. Then the settle runs. OBS slow is 0.6 s a call: that case is checked by
     * arithmetic against the caps; the run itself uses 60 ms a call, so a busy machine cannot make it race (Sonnet QA
     * rounds 18 and 19).
     */
    private static async Task CheckSlowStop()
    {
        static void Check(bool ok, string message) { if (!ok) throw new Exception("Leave self-test: " + message); }
        var sent = new List<string>();
        using var connection = new CancellationTokenSource();
        // OBS slow is 0.6 s a call: the ten-call cancel and the settle fit their caps by these numbers (checked here), and
        // the run below uses 60 ms a call against the real caps, so a loaded machine cannot make it race (Sonnet QA round
        // 18, finding 2).
        const int SlowCallMs = 600;
        var rpc = GatedRpc(async (name, data) => { await Task.Delay(SlowCallMs / 10); lock (sent) sent.Add(name); return new JsonObject(); }, connection.Token);
        var move = GatedMove(async (from, to) => { await Task.Delay(SlowCallMs / 10); lock (sent) sent.Add("slider"); }, connection.Token);
        async Task Cancel()
        {
            await rpc("GetCurrentSceneTransition", null); await rpc("GetTBarPosition", null); await rpc("GetStudioModeEnabled", null);
            await move(0.5, 0.25); await move(0.25, 0); await rpc("GetTBarPosition", null);
            await rpc("SetTBarPosition", new JsonObject { ["release"] = true });
            await rpc("GetTBarPosition", null); await rpc("GetSceneTransitionCursor", null); await rpc("GetCurrentProgramScene", null);
        }
        var said = new List<string>();
        var took = System.Diagnostics.Stopwatch.StartNew();
        await LeaveAsync(() => { }, () => false, Cancel, () => rpc("SetCurrentSceneTransition", null), () => Task.CompletedTask, () => Task.CompletedTask, said.Add);
        connection.Cancel();
        List<string> order; lock (sent) order = sent.ToList();
        // The cancel's calls and where its release is, counted from what Cancel() sent (no literals to keep in step).
        int cancelCalls = order.Count - 1, releaseAt = order.IndexOf("SetTBarPosition");
        Check(cancelCalls * SlowCallMs + SlowCallMs < CancelCapMs && SlowCallMs < SettleCapMs, $"OBS at 0.6 s a call fits the cancel ({cancelCalls} calls) and the settle caps");
        Check(said.Count == 0, "with OBS slow, no stop step runs out of time: " + string.Join(" | ", said));
        Check(releaseAt is > 0 && releaseAt < cancelCalls && order[^1] == "SetCurrentSceneTransition",
            "the whole cancel reaches OBS, the release included, then the settle: " + string.Join(",", order));
        Check(took.ElapsedMilliseconds < CancelCapMs + SettleCapMs, "the slow stop stays within its caps (" + took.ElapsedMilliseconds + " ms)");
    }

    /**
     * A stop never leaves OBS worse than it was (Sonnet QA round 6): with OBS slow, the stop comes while a desk action
     * is under way, the loop lets it end through its own path, and only then leaves. Up to that round the stop refused
     * the action's next call, which skipped its cleanup: a T-bar throw cut at 40 % disarmed the fader, so the leave's
     * cancel did nothing and OBS's Transition button stayed locked; a take with a tempo duration kept that duration.
     */
    private static async Task CheckStopKeepsCleanup()
    {
        static void Check(bool ok, string message) { if (!ok) throw new Exception("Stop self-test: " + message); }
        var said = new List<string>();
        // Each case runs the bridge's own stop path: the desk Listen builds (ConnectionDesk, with Listen's stop token),
        // the stop token cancelled while an action is under way, then StopConnectionAsync, as Listen's leave runs it.
        async Task Stop(DeskActions desk, CancellationTokenSource stop, ConnectionStop conn, Task underWay, int inFlightMs = InFlightMs)
        {
            using var onStop = OnStop(stop.Token, conn, desk, () => { }, inFlightMs);
            stop.Cancel();
            await StopConnectionAsync(underWay, desk, () => { }, () => Task.CompletedTask, () => false, conn, said.Add, inFlightMs);
        }
        // Quit during a T-bar throw.
        {
            var obs = new StudioFaderSelfTests.Obs();
            using var stop = new CancellationTokenSource(); using var conn = new ConnectionStop();
            async Task<JsonObject> Slow(string name, JsonObject? data) { await Task.Delay(30); return await obs.Call(name, data); }
            async Task SlowMove(double from, double to) { await Task.Delay(30); await obs.NativeMove(from, to); }
            var desk = ConnectionDesk(new BridgeConfig(), Slow, SlowMove, conn);
            await desk.TbarTo(0.4); // the throw is at 40 %
            Check(obs.Cursor is > 0 and < 1 && obs.Origin != null, "the throw is part-way when the stop comes (" + obs.Cursor + ")");
            var throwing = desk.TbarTo(0.6); // the trigger's next step is under way
            await Task.Delay(15);
            await Stop(desk, stop, conn, throwing);
            Check(obs.Cursor == 0 && obs.Origin == null && obs.Releases >= 1 && obs.Program == "a",
                $"Quit during a T-bar throw: the T-bar is released and OBS's Transition button is free (cursor {obs.Cursor}, releases {obs.Releases}, Program {obs.Program})");
        }
        // Quit during a take that lends the transition its tempo duration (no tempo here: the fallback duration, 1200 ms).
        {
            var obs = new StudioFaderSelfTests.Obs { Duration = 300 };
            using var stop = new CancellationTokenSource(); using var conn = new ConnectionStop();
            async Task<JsonObject> Slow(string name, JsonObject? data) { await Task.Delay(30); return await obs.Call(name, data); }
            var desk = ConnectionDesk(new BridgeConfig { TakeBeats = 4, TakeFallbackMs = 1200 }, Slow, obs.NativeMove, conn);
            var taking = desk.Dispatch("take");
            for (int i = 0; i < 200 && obs.Duration != 1200; i++) await Task.Delay(10);
            Check(obs.Duration == 1200, "the take has lent the transition its tempo duration when the stop comes (" + obs.Duration + ")");
            await Stop(desk, stop, conn, taking);
            Check(obs.Writes.Count(w => w == "SetCurrentSceneTransitionDuration") == 2 && obs.Duration == 300 && obs.Takes == 1,
                $"Quit during a tempo take: the take goes out and the transition duration is put back (duration {obs.Duration}, writes {string.Join(",", obs.Writes)})");
        }
        // Quit while an armed (quantized) take is firing, outside the loop: the stop waits for it, so its duration comes back.
        {
            var obs = new StudioFaderSelfTests.Obs { Duration = 300 };
            using var stop = new CancellationTokenSource(); using var conn = new ConnectionStop();
            // OBS turns slow (1.5 s a call) once the take has lent its duration, so what is left of the take outlasts the
            // stop's settle cap (3 s), which would otherwise wait for it too (the fader runs one thing at a time): only
            // the stop's own wait for the armed take can cover it.
            async Task<JsonObject> Slow(string name, JsonObject? data) { await Task.Delay(obs.Duration == 1200 ? 1500 : 20); return await obs.Call(name, data); }
            var desk = ConnectionDesk(new BridgeConfig(), Slow, obs.NativeMove, conn);
            desk.Arm(1200, 20);
            for (int i = 0; i < 1500 && obs.Duration != 1200; i++) await Task.Delay(10);
            Check(obs.Duration == 1200, "the armed take is firing when the stop comes (" + obs.Duration + ")");
            await Stop(desk, stop, conn, Task.CompletedTask);
            Check(obs.Duration == 300 && obs.Takes == 1, $"Quit during an armed take that fires: its duration is put back (duration {obs.Duration}, takes {obs.Takes})");
        }
        // A second press arms nothing while the first armed take is going out; the stop then waits for that first one.
        {
            var obs = new StudioFaderSelfTests.Obs { Duration = 300 };
            using var stop = new CancellationTokenSource(); using var conn = new ConnectionStop();
            async Task<JsonObject> Slow(string name, JsonObject? data) { await Task.Delay(obs.Duration == 1200 ? 1500 : 20); return await obs.Call(name, data); }
            var desk = ConnectionDesk(new BridgeConfig(), Slow, obs.NativeMove, conn);
            desk.Arm(1200, 20);
            for (int i = 0; i < 1500 && obs.Duration != 1200; i++) await Task.Delay(10);
            Check(obs.Duration == 1200, "the first armed take is going out (" + obs.Duration + ")");
            string again = desk.Arm(1200, 3000);
            Check(again.Contains("ignored"), "a second press while the armed take goes out arms nothing: " + again);
            await Stop(desk, stop, conn, Task.CompletedTask);
            Check(obs.Duration == 300 && obs.Takes == 1, $"Quit after a second press: the first armed take's duration is put back (duration {obs.Duration}, takes {obs.Takes})");
        }
        // Quit while the loop is inside an action and a take is armed (agy QA round 2, finding 1): from the moment of the
        // stop the mixer link takes nothing more and the armed take never fires, though the loop's action runs on.
        {
            var obs = new StudioFaderSelfTests.Obs { Duration = 300 };
            using var stop = new CancellationTokenSource(); using var conn = new ConnectionStop();
            var desk = ConnectionDesk(new BridgeConfig(), obs.Call, obs.NativeMove, conn);
            bool linkStopped = false;
            using var onStop = OnStop(stop.Token, conn, desk, () => linkStopped = true);
            desk.Arm(1200, 1500);                     // fires 1.5 s from now
            var inline = Task.Delay(2500);            // the action the loop is inside (a slow Layer action, say)
            await Task.Delay(500);
            stop.Cancel();                            // Quit, 0.5 s in
            Check(linkStopped, "the mixer link stops taking requests at the stop, not after the action under way");
            await inline;                             // Listen awaits its action, then leaves
            await StopConnectionAsync(Task.CompletedTask, desk, () => { }, () => Task.CompletedTask, () => false, conn, said.Add);
            Check(obs.Takes == 0, "a take armed before the stop does not fire while the loop finishes its action (takes " + obs.Takes + ")");
        }
        // One deadline from the stop: the time the loop spent in its action counts against InFlightMs.
        {
            var obs = new StudioFaderSelfTests.Obs();
            // A fully fake clock (Sonnet QA round 19, finding 1): real time does not run in it. It starts at 1, since Mark
            // takes 0 for "not marked".
            long t = 1;
            using var stop = new CancellationTokenSource(); using var conn = new ConnectionStop(() => t);
            var desk = ConnectionDesk(new BridgeConfig(), obs.Call, obs.NativeMove, conn);
            using var onStop = OnStop(stop.Token, conn, desk, () => { }, 1500);
            stop.Cancel();
            t += Stopwatch.Frequency * 1400 / 1000; // the loop's own action took 1.4 s of the 1.5 s (moved, not waited)
            // One deadline from the stop, by arithmetic alone: exactly 0.1 s is left (a wait counted from the loop's action
            // would have 1.5 s).
            Check(conn.RemainingMs(1500) == 100, "the stop's deadline counts from the stop: " + conn.RemainingMs(1500) + " ms left");
            var still = new TaskCompletionSource();   // something that does not end
            said.Clear();
            int asked = -1;
            await StopConnectionAsync(still.Task, desk, () => { }, () => Task.CompletedTask, () => false, conn, said.Add, 1500, ms => asked = ms);
            // The wait asked for is that remainder, not a fresh 1.5 s (Sonnet QA round 20, finding 3), and the action is
            // given up at it.
            Check(asked == 100 && said.Any(l => l.StartsWith("An action under way did not end within 1.5 s of the stop", StringComparison.Ordinal)),
                $"the stop waits only what is left of its deadline ({asked} ms asked): " + string.Join(" | ", said));
            still.SetResult();
        }
        // Quit while a take is armed and has not fired: it never fires (nothing new starts).
        {
            var obs = new StudioFaderSelfTests.Obs { Duration = 300 };
            using var stop = new CancellationTokenSource(); using var conn = new ConnectionStop();
            var desk = ConnectionDesk(new BridgeConfig(), obs.Call, obs.NativeMove, conn);
            desk.Arm(1200, 3000);
            await Stop(desk, stop, conn, Task.CompletedTask);
            await Task.Delay(100);
            Check(obs.Takes == 0 && obs.Duration == 300 && desk.ArmedTakeRun.IsCompleted, "a take armed but not fired when the stop comes never fires");
        }
    }

    /**
     * The stop's T-bar cancel runs out of its cap with OBS not answering (agy QA, 2026-11-27, finding 2), with a real desk:
     * the cancel lets go at its cap, so the settle that follows is not starved by the fader's lock; the open sweep stays
     * in the desk's memory for the next connection; and putting Studio Mode back on is never refused, also from a step
     * that ran out of its cap.
     */
    private static async Task CheckAbandonedCancel()
    {
        static void Check(bool ok, string message) { if (!ok) throw new Exception("Leave self-test: " + message); }
        var obs = new StudioFaderSelfTests.Obs();
        using var conn = new ConnectionStop();
        var silent = new TaskCompletionSource<JsonObject>();
        bool obsSilent = false;
        Task<JsonObject> Rpc(string name, JsonObject? data) => obsSilent ? silent.Task : obs.Call(name, data);
        Task Move(double from, double to) => obsSilent ? silent.Task : obs.NativeMove(from, to);
        var desk = ConnectionDesk(new BridgeConfig(), Rpc, Move, conn);
        await desk.TbarTo(0.4);
        Check(obs.Cursor is > 0 and < 1, "the throw is part-way (" + obs.Cursor + ")");
        obsSilent = true; // OBS stops answering
        var said = new List<string>();
        var took = Stopwatch.StartNew();
        await LeaveAsync(() => { }, () => false, desk.CancelOwnedAsync, desk.SettleAsync, () => Task.CompletedTask, () => Task.CompletedTask, said.Add, 300, 1000, 100);
        long ms = took.ElapsedMilliseconds;
        Check(said.Count >= 1 && said[0].StartsWith("Could not cancel T-bar: OBS did not answer", StringComparison.Ordinal), "the cancel ran out of its cap: " + string.Join(" | ", said));
        Check(!said.Any(l => l.StartsWith("Could not put the transition back: OBS did not answer", StringComparison.Ordinal)) && ms < 10 * (300 + 1000),
            $"the settle is not starved by the cancel left behind ({ms} ms): " + string.Join(" | ", said));
        var memory = desk.Leave();
        Check(memory.Fader.Sweep != null && memory.Fader.Position > 0, "the open sweep stays in the desk's memory for the next connection");
        // Putting Studio Mode back on goes through from a step that ran out of its cap.
        var sent = new List<string>();
        var rpc = GatedRpc((name, data) => { lock (sent) sent.Add(name + " " + data?["studioModeEnabled"]); return Task.FromResult(new JsonObject()); }, conn.Left.Token);
        await LeaveAsync(() => { }, () => false, async () => { await Task.Delay(400); await rpc("SetStudioModeEnabled", new JsonObject { ["studioModeEnabled"] = true }); },
            () => Task.CompletedTask, () => Task.CompletedTask, () => Task.CompletedTask, said.Add, 200, 100, 100);
        conn.Left.Cancel();
        await Task.Delay(400);
        await rpc("SetStudioModeEnabled", new JsonObject { ["studioModeEnabled"] = true });
        lock (sent) Check(sent.Count(l => l == "SetStudioModeEnabled true") == 2, "putting Studio Mode back on is never refused: " + string.Join(",", sent));
        silent.TrySetResult(new JsonObject());
    }

    /**
     * agy QA round 2, finding 2: an action still running when the stop's deadline passes holds the fader's lock; it is
     * given up (its waits end), so the stop's cancel gets the lock and closes the open throw, also when the fader had
     * lost track of it (a remembered sweep, Position 0). And a stop step cut at its cap during the ownership reads of an
     * open throw leaves the throw as it was (Position kept), so a later cancel can still close it.
     */
    private static async Task CheckGivenUpAction()
    {
        static void Check(bool ok, string message) { if (!ok) throw new Exception("Given-up action self-test: " + message); }
        var said = new List<string>();
        {
            var obs = new StudioFaderSelfTests.Obs();
            using var stop = new CancellationTokenSource(); using var conn = new ConnectionStop();
            var silent = new TaskCompletionSource();
            bool stall = false;
            Task Move(double from, double to) => stall ? silent.Task : obs.NativeMove(from, to);
            var desk = ConnectionDesk(new BridgeConfig(), obs.Call, Move, conn);
            await desk.TbarTo(0.4);
            Check(obs.Cursor is > 0 and < 1, "the throw is part-way (" + obs.Cursor + ")");
            stall = true;
            var underWay = desk.TbarTo(0.6);          // its slider move never answers: it holds the fader's lock
            await Task.Delay(100);
            stall = false;                            // OBS answers again for the stop's own steps
            using var onStop = OnStop(stop.Token, conn, desk, () => { }, 400);
            stop.Cancel();
            await StopConnectionAsync(underWay, desk, () => { }, () => Task.CompletedTask, () => false, conn, said.Add, 400);
            Check(said.Any(l => l.StartsWith("An action under way did not end", StringComparison.Ordinal)), "the action is given up at the deadline: " + string.Join(" | ", said));
            Check(obs.Cursor == 0 && obs.Origin == null && obs.Releases >= 1,
                $"the stop's cancel gets the lock and releases the T-bar (cursor {obs.Cursor}, releases {obs.Releases}): " + string.Join(" | ", said));
            silent.TrySetResult();
        }
        {
            var obs = new StudioFaderSelfTests.Obs();
            using var conn = new ConnectionStop();
            var silent = new TaskCompletionSource<JsonObject>();
            bool stall = false;
            Task<JsonObject> Rpc(string name, JsonObject? data) => stall ? silent.Task : obs.Call(name, data);
            var desk = ConnectionDesk(new BridgeConfig(), Rpc, obs.NativeMove, conn);
            await desk.TbarTo(0.4);
            stall = true; // the cancel's ownership reads get no answer
            await LeaveAsync(() => { }, () => false, desk.CancelOwnedAsync, () => Task.CompletedTask, () => Task.CompletedTask, () => Task.CompletedTask, said.Add, 300, 100, 100);
            Check(desk.TbarPosition > 0, "an ownership check cut before any answer leaves the throw as it was (position " + desk.TbarPosition + ")");
            stall = false;
            await desk.CancelOwnedAsync();
            Check(obs.Cursor == 0 && obs.Releases >= 1, "a later cancel still closes it (cursor " + obs.Cursor + ")");
            silent.TrySetResult(new JsonObject());
        }
    }

    /**
     * Sonnet QA round 10: the put-back itself runs out of looks while OBS still shows the Cut, and when it is read once
     * more the operator's Fade has landed; the Cut was never confirmed, so it may still land late, and the debt is kept
     * (ReturnAsync's catch) with the "No cut sent: " prefix. When the late Cut lands, the settle gives the Fade back.
     * Script: the forward wait's 4 looks read Fondu; the put-back's first read and its 4 looks read Coupe; the read after
     * reads Fondu. SelectPolls 4 makes each wait 4 looks.
     */
    private static async Task CheckPutBackCatch()
    {
        static void Check(bool ok, string message) { if (!ok) throw new Exception("Put-back self-test: " + message); }
        var obs = new StudioFaderSelfTests.Obs();
        bool scripted = false; int reads = 0;
        Task<JsonObject> Rpc(string name, JsonObject? data)
        {
            if (name == "SetCurrentSceneTransition" && (string?)data?["transitionName"] == "Coupe" && !scripted && reads == 0) { scripted = true; return Task.FromResult(new JsonObject()); }
            if (scripted && name == "SetCurrentSceneTransition") return Task.FromResult(new JsonObject()); // OBS holds them
            if (scripted && name == "GetCurrentSceneTransition")
            {
                reads++;
                string shown = reads <= 4 ? "Fondu" : reads <= 9 ? "Coupe" : "Fondu";
                return Task.FromResult(new JsonObject { ["transitionName"] = shown, ["transitionUuid"] = shown + "-id", ["transitionKind"] = StudioFaderSelfTests.Obs.Kind(shown) });
            }
            return obs.Call(name, data);
        }
        var fader = new StudioFader(Rpc, nativeMove: obs.NativeMove) { SelectPolls = 4 };
        string said = "";
        try { await fader.DispatchAsync("take.cut"); } catch (InvalidOperationException e) { said = e.Message; }
        Check(reads >= 10, "the script ran to the read after the put-back (" + reads + " reads)");
        Check(said.StartsWith("No cut sent: ", StringComparison.Ordinal), "the error still says no cut was sent: " + said);
        scripted = false;
        obs.Transition = "Coupe"; // the late Cut lands
        await fader.SettleAsync();
        Check(obs.Transition == "Fondu", "the debt was kept and the settle gives the Fade back (OBS is on " + obs.Transition + "; " + said + ")");
    }

    /** agy QA round 3: findings 1, 2, 5 and 7, each against a real fader or desk. */
    private static async Task CheckRound3()
    {
        static void Check(bool ok, string message) { if (!ok) throw new Exception("Round 3 self-test: " + message); }
        var said = new List<string>();
        // 1: a throw's first move lends the Fade, then its ownership check is cut by the stop's deadline before any
        // answer: the stop's settle still gives the Cut back.
        {
            var obs = new StudioFaderSelfTests.Obs { Transition = "Coupe" };
            using var stop = new CancellationTokenSource(); using var conn = new ConnectionStop();
            var silent = new TaskCompletionSource<JsonObject>();
            int modeReads = 0;
            Task<JsonObject> Rpc(string name, JsonObject? data)
            {
                if (name == "GetStudioModeEnabled" && obs.Transition == "Fondu" && ++modeReads == 2) return silent.Task; // the ownership check
                return obs.Call(name, data);
            }
            var desk = ConnectionDesk(new BridgeConfig(), Rpc, obs.NativeMove, conn);
            var throwing = desk.TbarTo(0.4);
            for (int i = 0; i < 300 && modeReads < 2; i++) await Task.Delay(10);
            Check(modeReads >= 2 && obs.Transition == "Fondu", "the Fade is lent and the ownership check is waiting (" + obs.Transition + ")");
            using var onStop = OnStop(stop.Token, conn, desk, () => { }, 300);
            stop.Cancel();
            await StopConnectionAsync(throwing, desk, () => { }, () => Task.CompletedTask, () => false, conn, said.Add, 300);
            Check(obs.Transition == "Coupe", "after a first move cut short, the stop gives the operator's Cut back (OBS is on " + obs.Transition + ")");
            silent.TrySetResult(new JsonObject());
        }
        // 2: the action given up at the deadline moved OBS's slider late (to 0.6) after the fader remembered 0.4: the
        // stop's cancel finds the slider moved and closes the throw over the WebSocket instead.
        {
            var obs = new StudioFaderSelfTests.Obs();
            using var stop = new CancellationTokenSource(); using var conn = new ConnectionStop();
            var silent = new TaskCompletionSource();
            bool stall = false, late = false;
            async Task Move(double from, double to)
            {
                if (stall) { stall = false; late = true; await silent.Task; return; }
                if (late) { late = false; await obs.NativeMove(0.4, 0.6); } // the abandoned move lands just before the cancel's
                await obs.NativeMove(from, to);
            }
            var desk = ConnectionDesk(new BridgeConfig(), obs.Call, Move, conn);
            await desk.TbarTo(0.4);
            stall = true;
            var underWay = desk.TbarTo(0.6);
            await Task.Delay(100);
            using var onStop = OnStop(stop.Token, conn, desk, () => { }, 300);
            stop.Cancel();
            await StopConnectionAsync(underWay, desk, () => { }, () => Task.CompletedTask, () => false, conn, said.Add, 300);
            Check(obs.Cursor == 0 && obs.Origin == null, $"a slider moved late is still closed (cursor {obs.Cursor}): " + string.Join(" | ", said));
            silent.TrySetResult();
        }
        // Sonnet QA round 11, findings 1 and 4: a sweep's first write fails unconfirmed. If the helper wrote it, the
        // T-bar sits part-way: the sweep is remembered there and the stop's cancel closes it. If it did not, the T-bar is
        // at rest: the cancel reads the cursor and writes nothing (one release per throw, nothing while parked).
        foreach (bool wrote in new[] { true, false })
        {
            var obs = new StudioFaderSelfTests.Obs();
            using var conn = new ConnectionStop();
            bool failNext = true;
            async Task Move(double from, double to)
            {
                if (failNext && from == 0 && to > 0)
                {
                    failNext = false;
                    if (wrote) await obs.NativeMove(from, to);
                    throw new IOException("The slider helper did not confirm the move.");
                }
                await obs.NativeMove(from, to);
            }
            var desk = ConnectionDesk(new BridgeConfig(), obs.Call, Move, conn);
            try { await desk.TbarTo(0.4); } catch (Exception) { }
            int movesBefore = obs.Moves, releasesBefore = obs.Releases;
            await desk.CancelOwnedAsync();
            if (wrote)
                Check(obs.Cursor == 0 && obs.Origin == null && obs.Releases == releasesBefore + 1,
                    $"a first write that reached OBS is remembered and closed (cursor {obs.Cursor}, releases {obs.Releases})");
            else
                Check(obs.Cursor == 0 && obs.Releases == releasesBefore && obs.Moves == movesBefore && !obs.Writes.Contains("SetTBarPosition"),
                    $"a T-bar at rest gets no write (releases {obs.Releases}, moves {obs.Moves - movesBefore})");
        }
        // 5: a take that was still planning when the stop came arms nothing afterwards.
        {
            var obs = new StudioFaderSelfTests.Obs();
            using var conn = new ConnectionStop();
            var desk = ConnectionDesk(new BridgeConfig(), obs.Call, obs.NativeMove, conn);
            desk.DropArmedTake(); // the stop
            string armed = desk.Arm(null, 11);
            await Task.Delay(200);
            Check(armed.Contains("ignored") && obs.Takes == 0, "nothing arms after the stop: " + armed);
        }
        // 7: with no allowance left, a selection OBS already shows is still a success: the cut goes out and the
        // operator's transition is back, without an error.
        {
            var obs = new StudioFaderSelfTests.Obs();
            var fader = new StudioFader(obs.Call, nativeMove: obs.NativeMove) { SelectBudgetMs = 0 };
            string error = "";
            try { await fader.DispatchAsync("take.cut"); } catch (InvalidOperationException e) { error = e.Message; }
            Check(error == "" && obs.Takes == 1 && obs.Transition == "Fondu", $"a selection OBS shows at the one look counts (takes {obs.Takes}, {obs.Transition}): {error}");
        }
    }

    /**
     * Sonnet QA round 12: the stop's close of a remembered sweep acts only on a T-bar that is part-way and at rest, and
     * only the way the throw path would. Each case fails against e40a095's close (tried).
     */
    private static async Task CheckRound12()
    {
        static void Check(bool ok, string message) { if (!ok) throw new Exception("Round 12 self-test: " + message); }
        // A sweep remembered after an unconfirmed second write (0.4 -> 0.6, not written) whose own close-out also failed
        // once (OBS did not answer): remembered at 0.4, its late target 0.6. extra runs before each later native move (a
        // hand on the slider, say); failMoves makes them fail.
        static async Task<(StudioFaderSelfTests.Obs Obs, StudioFader Fader)> Remembered(bool autoCloseout, Func<StudioFaderSelfTests.Obs, Task>? extra = null, Func<bool>? failMoves = null)
        {
            var obs = new StudioFaderSelfTests.Obs();
            bool failSecond = true, modeFailsOnce = false, setUp = false;
            async Task Move(double from, double to)
            {
                if (failSecond && from == 0.4 && to == 0.6) { failSecond = false; modeFailsOnce = true; throw new IOException("The slider helper did not confirm the move."); }
                // From the first call after the setup (the recovery reads the slider during the setup itself).
                if (setUp && extra != null) await extra(obs);
                if (failMoves?.Invoke() == true && from != to) throw new IOException("The slider helper does not answer.");
                await obs.NativeMove(from, to);
            }
            Task<JsonObject> Rpc(string name, JsonObject? data)
            {
                if (modeFailsOnce && name == "GetStudioModeEnabled") { modeFailsOnce = false; throw new IOException("OBS did not answer."); }
                return obs.Call(name, data);
            }
            var fader = new StudioFader(Rpc, nativeMove: Move, allowAutoCloseout: autoCloseout);
            await fader.MoveToAsync(0.4);
            try { await fader.MoveToAsync(0.6); } catch (Exception) { }
            Check(fader.HasRememberedSweep && obs.Cursor is > 0.39 and < 0.41, "the sweep is remembered at 0.4 (" + obs.Cursor + ")");
            setUp = true;
            return (obs, fader);
        }
        // 1: the Mac host (no automatic close-out), with a working slider: the stop's cancel writes nothing at all, the
        // sweep stays remembered and the latch stays, so the next move is refused (agy QA round 5, finding 8).
        {
            var (obs, fader) = await Remembered(false);
            int moves = obs.Moves, writes = obs.Writes.Count;
            try { await fader.CancelOwnedAsync(); } catch (Exception) { }
            string next = "";
            try { await fader.MoveToAsync(0.5); } catch (InvalidOperationException e) { next = e.Message; }
            Check(obs.Moves == moves && obs.Writes.Count == writes && fader.HasRememberedSweep && next.Contains("could not be confirmed"),
                $"without automatic close-out nothing is written and the latch stays (moves +{obs.Moves - moves}, writes +{obs.Writes.Count - writes}): {next}");
        }
        // 2: a hand on the slider (moved to 0.7, not where the failed write would have put it): left alone, and the
        // memory goes (a hand found is final; found by the fuzz self-test).
        {
            bool moved = false;
            var (obs, fader) = await Remembered(true, extra: o => { if (!moved) { moved = true; o.Slider = 0.7; o.Cursor = 0.7; } return Task.CompletedTask; });
            int releases = obs.Releases, studio = obs.Writes.Count(w => w == "SetStudioModeEnabled");
            try { await fader.CancelOwnedAsync(); } catch (Exception) { }
            Check(obs.Releases == releases && obs.Writes.Count(w => w == "SetStudioModeEnabled") == studio && obs.Slider == 0.7 && !fader.HasRememberedSweep,
                $"an operator's slider is not closed under their hand, and is theirs from then on (releases {obs.Releases - releases}, slider {obs.Slider})");
        }
        // 3: remembered at 0.8, the cancel's slider moves fail and its own close-out fails too: a take that may be
        // nearly done is never undone (Program stays), and the sweep stays remembered.
        {
            var obs = new StudioFaderSelfTests.Obs();
            bool failFirst = true, failAll = false, modeFailsOnce = false;
            async Task Move(double from, double to)
            {
                if (failFirst && from == 0 && to == 0.8) { failFirst = false; await obs.NativeMove(from, to); throw new IOException("unconfirmed"); }
                if (failAll && from != to) { modeFailsOnce = true; throw new IOException("The slider helper does not answer."); }
                await obs.NativeMove(from, to);
            }
            Task<JsonObject> Rpc(string name, JsonObject? data)
            {
                if (modeFailsOnce && name == "GetStudioModeEnabled") { modeFailsOnce = false; throw new IOException("OBS did not answer."); }
                return obs.Call(name, data);
            }
            var fader = new StudioFader(Rpc, nativeMove: Move);
            try { await fader.MoveToAsync(0.8); } catch (Exception) { }
            string program = obs.Program;
            failAll = true;
            try { await fader.CancelOwnedAsync(); } catch (Exception) { }
            Check(obs.Program == program && obs.Cursor is > 0.79 and < 0.81, $"a take at 0.8 is not undone (Program {obs.Program}, cursor {obs.Cursor})");
        }
        // 4: Cue (CancelOwnedAsync) during a throw that lent the Fade: the operator's Cut comes back at once.
        {
            var obs = new StudioFaderSelfTests.Obs { Transition = "Coupe" };
            using var conn = new ConnectionStop();
            var desk = ConnectionDesk(new BridgeConfig(), obs.Call, obs.NativeMove, conn);
            await desk.TbarTo(0.4);
            Check(obs.Transition == "Fondu", "the throw lent the Fade");
            await desk.CancelOwnedAsync();
            Check(obs.Cursor == 0 && obs.Transition == "Coupe", "the cancel gives the operator's Cut back (" + obs.Transition + ")");
        }
        // 5 and 6: a first write that failed unconfirmed and lands 50 ms later: the close does not take the first
        // read (at rest) as the answer, reads again, and closes it; with nothing landing, the latch goes too and the
        // next move works.
        foreach (bool lands in new[] { true, false })
        {
            var obs = new StudioFaderSelfTests.Obs();
            bool failFirst = true;
            Task Move(double from, double to)
            {
                if (failFirst && from == 0 && to == 0.4)
                {
                    failFirst = false;
                    if (lands) _ = Task.Delay(50).ContinueWith(_ => obs.NativeMove(0, 0.4), TaskScheduler.Default);
                    throw new IOException("unconfirmed");
                }
                return obs.NativeMove(from, to);
            }
            var fader = new StudioFader(obs.Call, nativeMove: Move);
            try { await fader.MoveToAsync(0.4); } catch (Exception) { }
            await fader.CancelOwnedAsync();
            await Task.Delay(100);
            Check(obs.Cursor == 0 && !fader.HasRememberedSweep, $"the late first write is closed (lands {lands}, cursor {obs.Cursor})");
            string next = "";
            try { await fader.MoveToAsync(0.3); } catch (Exception e) { next = e.Message; }
            Check(next == "" && obs.Cursor is > 0.29 and < 0.31, "after a close at rest the latch is cleared and the next move works: " + next);
            await fader.CancelAsync();
        }
        // agy QA round 4, finding 2: a one-step full throw from rest (one write with its release) whose slider move
        // reached OBS and then failed unconfirmed is remembered, so the stop's cancel closes it.
        {
            var obs = new StudioFaderSelfTests.Obs();
            bool failFirst = true;
            async Task Move(double from, double to)
            {
                if (failFirst && from == 0 && to == 1) { failFirst = false; await obs.NativeMove(from, to); throw new IOException("unconfirmed"); }
                await obs.NativeMove(from, to);
            }
            var fader = new StudioFader(obs.Call, nativeMove: Move);
            try { await fader.MoveToAsync(1.0); } catch (Exception) { }
            Check(fader.HasRememberedSweep, "a full throw's unconfirmed first write is remembered (cursor " + obs.Cursor + ")");
            try { await fader.CancelOwnedAsync(); } catch (Exception) { }
            Check(obs.Cursor is 0 or 1 && obs.Origin == null, "and closed (cursor " + obs.Cursor + ")");
        }
        // 8 (Sonnet's case): the cancel's release was accepted, its parking check failed and so did its close-out
        // over the WebSocket: remembered at 0 with OBS at rest. The next cancel writes nothing.
        {
            var obs = new StudioFaderSelfTests.Obs();
            bool parkFails = false, modeFailsOnce = false;
            Task Move(double from, double to)
            {
                if (parkFails && from == 0 && to == 0) { parkFails = false; modeFailsOnce = true; throw new IOException("The slider helper did not answer."); }
                return obs.NativeMove(from, to);
            }
            Task<JsonObject> Rpc(string name, JsonObject? data)
            {
                if (modeFailsOnce && name == "GetStudioModeEnabled") { modeFailsOnce = false; throw new IOException("OBS did not answer."); }
                return obs.Call(name, data);
            }
            var fader = new StudioFader(Rpc, nativeMove: Move);
            await fader.MoveToAsync(0.4);
            parkFails = true;
            try { await fader.CancelOwnedAsync(); } catch (Exception) { }
            Check(obs.Cursor == 0 && fader.HasRememberedSweep, "the released throw is remembered at rest (" + obs.Cursor + ")");
            int releases = obs.Releases, moves = obs.Moves;
            try { await fader.CancelOwnedAsync(); } catch (Exception) { }
            Check(obs.Releases == releases && obs.Moves == moves, $"a remembered throw at rest gets no write (releases +{obs.Releases - releases}, moves +{obs.Moves - moves})");
        }
    }

    /**
     * A fake OBS with the faults Sonnet QA rounds 13 and 14 and agy QA rounds 5 and 6 need, around
     * StudioFaderSelfTests.Obs. Its faders run on a virtual clock, so no case here waits in real time or can hang (agy QA
     * round 6, finding 6); OBS's lagging cursor ends when Studio Mode goes off, as a transition does.
     */
    private sealed class Rig13
    {
        public readonly StudioFaderSelfTests.Obs Obs = new();
        public double? Lag;                        // the cursor OBS reports while set (a release still finishing)
        public double? LagAfterRelease;            // Lag from the moment a release lands (a busy UI thread)
        public Func<double>? Moving;               // a cursor OBS moves itself, one value per read
        public Func<double, double, bool>? WriteThenFail, FailMove;
        public Action? AfterWrite;                 // runs after a WriteThenFail write landed, before its failure
        public bool ModeFailsOnce, ModeFailsAfterMove, ReleaseFails, ReleaseReplyLost, ToggleFails;
        public int StudioOnFails;                  // Studio Mode on requests that fail before they land
        public int ProgramFails;                   // Program scene requests that fail before they land
        public bool OffAnswerLost;                 // the next Studio Mode off lands and its answer is lost
        public bool ReadBackLost;                  // with a failed off: the Studio Mode read that follows is lost too
        public Action? AfterToggleFail;            // runs when ToggleFails refuses an off (before it lands)
        public bool OffLandsLate;                  // the next Studio Mode off: its answer lost, OBS applies it after the next Studio Mode read
        public bool ToggleRefused, ToggleNotSent;  // the next Studio Mode off: refused by OBS's reply, or never sent
        JsonObject? lateOff;
        public bool ReleaseNotRunOnce;             // OBS takes the next release and does not run it (a busy UI thread)
        public Action? AfterRelease;               // runs once a release has landed
        public Action? AfterNative;                // runs once, after the next slider call has answered
        public int ReleaseWrites;                  // every release the fader sent, landed or not
        public long Now = Stopwatch.Frequency * 1000L;
        public int StudioToggles => Obs.Writes.Count(w => w == "SetStudioModeEnabled");
        public StudioFader Fader(bool autoCloseout = true, StudioFader.Memory? resume = null) =>
            new(Rpc, nativeMove: Move, resume: resume, allowAutoCloseout: autoCloseout) { Clock = () => Now, DelayAsync = Wait };
        /** The WebSocket-only driver (no slider helper). */
        public StudioFader WebSocketFader(StudioFader.Memory? resume = null) => new(Rpc, resume: resume) { Clock = () => Now, DelayAsync = Wait };
        Task Wait(int ms) { Now += ms * Stopwatch.Frequency / 1000; return Task.CompletedTask; }
        /** A hand on OBS's slider at this position; OBS's manual transition follows it. */
        public void Hand(double at) { Obs.Slider = at; Obs.Cursor = at; Obs.Origin ??= Obs.Program; Obs.Program = Obs.Preview; Lag = null; }
        async Task Move(double from, double to)
        {
            if (WriteThenFail?.Invoke(from, to) == true) { await Obs.NativeMove(from, to); AfterWrite?.Invoke(); throw new IOException("The slider helper did not confirm the move."); }
            if (FailMove?.Invoke(from, to) == true) { if (ModeFailsAfterMove) ModeFailsOnce = true; throw new IOException("The slider helper did not answer."); }
            await Obs.NativeMove(from, to);
            if (AfterNative is { } after) { AfterNative = null; after(); }
        }
        async Task<JsonObject> Rpc(string name, JsonObject? data)
        {
            if (name == "GetCurrentSceneTransitionCursor" && Moving != null) return new JsonObject { ["transitionCursor"] = Moving() };
            if (name == "GetCurrentSceneTransitionCursor" && Lag is double lag) return new JsonObject { ["transitionCursor"] = lag };
            if (ModeFailsOnce && name == "GetStudioModeEnabled") { ModeFailsOnce = false; throw new IOException("OBS did not answer."); }
            bool release = name == "SetTBarPosition" && (bool?)data?["release"] == true;
            bool off = name == "SetStudioModeEnabled" && (bool?)data?["studioModeEnabled"] == false;
            if (release) ReleaseWrites++;
            if (ReleaseFails && release) { ReleaseFails = false; throw new IOException("OBS did not answer the release."); }
            if (ToggleFails && off) { ToggleFails = false; AfterToggleFail?.Invoke(); ModeFailsOnce |= ReadBackLost; throw new IOException("OBS did not answer."); }
            if (ToggleRefused && off) { ToggleRefused = false; throw new ObsError(name, 702, "refused"); }
            if (ToggleNotSent && off) { ToggleNotSent = false; throw ObsCall.NotSent(new IOException("OBS is disconnected.")); }
            if (OffLandsLate && off) { OffLandsLate = false; lateOff = data; throw new IOException("OBS did not answer."); }
            if (lateOff is { } queued && name == "GetStudioModeEnabled")
            {
                lateOff = null;
                var read = await Obs.Call(name, data); // read before the queued off runs
                await Obs.Call("SetStudioModeEnabled", queued); Lag = null;
                return read;
            }
            if (OffAnswerLost && off) { OffAnswerLost = false; await Obs.Call(name, data); Lag = null; ModeFailsOnce |= ReadBackLost; throw new IOException("OBS did not answer."); }
            if (StudioOnFails > 0 && name == "SetStudioModeEnabled" && !off) { StudioOnFails--; throw new IOException("OBS did not answer."); }
            if (ProgramFails > 0 && name == "SetCurrentProgramScene") { ProgramFails--; throw new IOException("OBS did not answer."); }
            if (release && ReleaseNotRunOnce) { ReleaseNotRunOnce = false; AfterRelease?.Invoke(); return new JsonObject(); }
            var result = await Obs.Call(name, data);
            if (release && LagAfterRelease is double later) Lag = later;
            if (release) AfterRelease?.Invoke();
            if (off) Lag = null; // Studio Mode off ends the transition, and its cursor with it
            if (release && ReleaseReplyLost) { ReleaseReplyLost = false; throw new IOException("OBS did not answer the release."); }
            return result;
        }
    }

    /**
     * Sonnet QA round 13 and agy QA round 5, on the virtual clock since agy QA round 6. Tried against 1511b87: the
     * released, hand, operator's-slider, finish and full-throw cases fail there; the never-settles case fails there only
     * on its message (nothing was written either); the one-tick case and the unconfirmed-release case pass there too (the
     * helper's own tick check refused the retry, and the release left the slider at 0), and stay as guards.
     */
    private static async Task CheckRound13()
    {
        static void Check(bool ok, string message) { if (!ok) throw new Exception("Round 13 self-test: " + message); }
        // A sweep held at 0.8: its first write reached OBS and was not confirmed.
        static async Task<(Rig13 Rig, StudioFader Fader)> HeldAt(double at, bool autoCloseout = true)
        {
            var rig = new Rig13();
            bool once = true;
            rig.WriteThenFail = (f, t) => { if (once && f == 0 && t == at) { once = false; return true; } return false; };
            var fader = rig.Fader(autoCloseout);
            try { await fader.MoveToAsync(at); } catch (Exception) { }
            Check(fader.HasRememberedSweep, "held at " + at);
            return (rig, fader);
        }
        // Sonnet 1 / agy 1: the held sweep's cancel had its release accepted, then its parking check and its close-out
        // failed: it is held as released at 0. With OBS's cursor still finishing (part-way), the next cancel waits and
        // closes out towards Program, never towards Preview, and writes no second release (agy QA round 6, finding 6:
        // nothing swallowed, and the close-out is checked).
        {
            var (rig, fader) = await HeldAt(0.8);
            rig.FailMove = (f, t) => f == 0 && t == 0; rig.ModeFailsAfterMove = true;
            try { await fader.CancelOwnedAsync(); } catch (Exception) { }
            rig.FailMove = null;
            Check(fader.HasRememberedSweep, "the accepted release is held after its close-out failed");
            int releases = rig.ReleaseWrites;
            rig.Lag = 0.8; // OBS still shows the throw where it was before its release (a cursor elsewhere is a hand)
            await fader.CancelOwnedAsync();
            Check(rig.Obs.Program == "a" && rig.ReleaseWrites == releases && rig.Obs.Origin == null,
                $"a cancelled throw stays cancelled and gets no second release (Program {rig.Obs.Program}, releases +{rig.ReleaseWrites - releases})");
            // The memory stays while OBS still shows the cursor part-way (agy QA round 7), and goes once OBS shows the rail.
            rig.Lag = null;
            await fader.CancelOwnedAsync();
            Check(!fader.HasRememberedSweep && rig.ReleaseWrites == releases, "and is forgotten once OBS shows it at rest");
        }
        // Sonnet 2 (Sonnet 14 / agy 6, finding 1: the fake now answers as the helper does, "OBS did not park"): the same,
        // but the operator has OBS's slider (at 0.6, not where a release leaves it): left alone.
        {
            var (rig, fader) = await HeldAt(0.8);
            rig.FailMove = (f, t) => f == 0 && t == 0; rig.ModeFailsAfterMove = true;
            try { await fader.CancelOwnedAsync(); } catch (Exception) { }
            rig.FailMove = null;
            rig.Obs.Slider = 0.6; rig.Lag = 0.6;
            int studio = rig.StudioToggles, releases = rig.ReleaseWrites;
            string said = "";
            try { await fader.CancelOwnedAsync(); } catch (InvalidOperationException e) { said = e.Message; }
            Check(rig.StudioToggles == studio && rig.ReleaseWrites == releases && said == StudioFader.LeftPartWay,
                "a released throw under the operator's hand is left alone and the operator is told: " + said);
        }
        // Sonnet 4 / 5: a late landing is the fader's own only at exactly its target tick; one tick off is the operator's,
        // and then forgotten (a hand found is final).
        foreach (int off in new[] { 0, 1 })
        {
            var rig = new Rig13();
            var fader = rig.Fader();
            await fader.MoveToAsync(0.4);
            bool once = true;
            rig.FailMove = (f, t) => { if (once && f == 0.4 && t == 0.6) { once = false; return true; } return false; };
            rig.ModeFailsAfterMove = true; // its own close-out fails: held at 0.4, late target 0.6
            try { await fader.MoveToAsync(0.6); } catch (Exception) { }
            Check(fader.HasRememberedSweep, "held with a late target");
            double landed = (StudioFader.ToSliderTick(0.6) + off) / (double)StudioFader.SliderMax;
            rig.Obs.Slider = landed; rig.Obs.Cursor = landed;
            int releases = rig.ReleaseWrites;
            string said = "";
            try { await fader.CancelOwnedAsync(); } catch (InvalidOperationException e) { said = e.Message; }
            if (off == 0) Check(rig.Obs.Cursor == 0 && rig.ReleaseWrites == releases + 1, "a late landing at its exact tick is closed (cursor " + rig.Obs.Cursor + "): " + said);
            else Check(rig.ReleaseWrites == releases && !fader.HasRememberedSweep && said == StudioFader.LeftPartWay,
                "one tick off is the operator's and is left alone (releases +" + (rig.ReleaseWrites - releases) + "): " + said);
        }
        // Sonnet 3 / agy 2: the operator's slider at 0.7 after a held sweep: neither the stop's cancel nor any number of
        // Cancel presses releases it; each says what to do.
        {
            var (rig, fader) = await HeldAt(0.4);
            rig.Obs.Slider = 0.7; rig.Obs.Cursor = 0.7;
            int releases = rig.ReleaseWrites;
            var said = new List<string>();
            try { await fader.CancelOwnedAsync(); } catch (InvalidOperationException e) { said.Add(e.Message); }
            for (int i = 0; i < 2; i++) { try { await fader.CancelAsync(); } catch (InvalidOperationException e) { said.Add(e.Message); } }
            Check(rig.ReleaseWrites == releases && rig.Obs.Slider == 0.7 && said.Count == 3 && said.All(l => l == StudioFader.LeftPartWay),
                $"an operator's slider is never released (releases +{rig.ReleaseWrites - releases}): " + string.Join(" | ", said));
        }
        // Never settles (a transition OBS runs itself): nothing is written; the operator is told.
        {
            var (rig, fader) = await HeldAt(0.4);
            double v = 0.4;
            rig.Moving = () => v = Math.Min(0.98, v + 0.01);
            int writes = rig.Obs.Writes.Count, moves = rig.Obs.Moves;
            string said = "";
            try { await fader.CancelOwnedAsync(); } catch (InvalidOperationException e) { said = e.Message; }
            Check(rig.Obs.Writes.Count == writes && rig.Obs.Moves == moves && said == StudioFader.LeftPartWay, "a moving T-bar is left alone: " + said);
        }
        // agy 3: an open throw's finish whose slider move reached OBS (1023) and whose release then failed: held as
        // released (it may have been accepted), and the stop's cancel closes the T-bar at its finish rail.
        {
            var rig = new Rig13();
            var fader = rig.Fader();
            await fader.MoveToAsync(0.4);
            rig.ReleaseFails = true;
            try { await fader.MoveToAsync(1.0); } catch (Exception) { }
            Check(fader.HasRememberedSweep, "a finish whose release failed is held");
            int releases = rig.ReleaseWrites;
            try { await fader.CancelOwnedAsync(); } catch (Exception e) { Check(false, "closing it: " + e.Message); }
            Check(rig.Obs.Cursor is 0 or 1 && rig.Obs.Origin == null && rig.ReleaseWrites == releases && rig.Obs.Program == "b",
                $"and closed at its finish rail without a second release (cursor {rig.Obs.Cursor}, Program {rig.Obs.Program}, releases +{rig.ReleaseWrites - releases})");
        }
        // agy 4: a one-step full throw from rest whose release was accepted and whose parking check failed is closed
        // out as any lost slider (no latch left behind): the next move works.
        {
            var rig = new Rig13();
            var fader = rig.Fader();
            bool once = true;
            rig.FailMove = (f, t) => { if (once && f == 0 && t == 0 && rig.Obs.Releases > 0) { once = false; return true; } return false; };
            try { await fader.MoveToAsync(1.0); } catch (Exception) { }
            string program = rig.Obs.Program;
            string next = "";
            try { await fader.MoveToAsync(0.3); } catch (InvalidOperationException e) { next = e.Message; }
            Check(program == "b" && next == "", $"the full throw is closed out (Program {program}) and the next move works: " + next);
        }
        // agy 1b, rewritten for agy QA round 6, finding 6: a held sweep's cancel whose release went out and could not be
        // confirmed (OBS slow to show it) is held as released; the next cancel, with OBS still slow, writes no second
        // release and closes it. Without CancelSweepAsync holding the release, the second cancel takes the slider at 0
        // for a hand.
        {
            var (rig, fader) = await HeldAt(0.4);
            int releases = rig.ReleaseWrites;
            rig.LagAfterRelease = 0.4; // OBS still shows the throw where it was
            string first = "";
            try { await fader.CancelOwnedAsync(); } catch (InvalidOperationException e) { first = e.Message; }
            Check(rig.ReleaseWrites == releases + 1 && fader.HasRememberedSweep, "the cancel's release went out and is held unconfirmed: " + first);
            await fader.CancelOwnedAsync();
            Check(rig.ReleaseWrites == releases + 1 && rig.Obs.Program == "a" && rig.Obs.Origin == null,
                $"one release for the throw, and it is closed (releases +{rig.ReleaseWrites - releases}, Program {rig.Obs.Program})");
            rig.Lag = null; // OBS shows it at rest: the memory goes
            await fader.CancelOwnedAsync();
            Check(!fader.HasRememberedSweep && rig.ReleaseWrites == releases + 1, "and forgotten once OBS shows the rail");
        }
    }

    /**
     * Sonnet QA round 14 and agy QA round 6, and what the T-bar fuzz self-test (StudioFaderFuzz) found, case by case.
     * Each case was tried with its fix undone; where it still passed, the case says which other guard stops the same
     * write (no case here hides a failing guard).
     */
    private static async Task CheckRound14()
    {
        static void Check(bool ok, string message) { if (!ok) throw new Exception("Round 14 self-test: " + message); }
        static async Task<string> Said(Func<Task> act)
        {
            try { await act(); return ""; }
            catch (Exception e) when (e is InvalidOperationException or IOException) { return e.Message; }
        }
        // A held cancel whose release went out and is not confirmed: held as released, OBS still showing 0.4.
        static async Task<(Rig13 Rig, StudioFader Fader)> ReleasedHeld()
        {
            var rig = new Rig13();
            bool once = true;
            rig.WriteThenFail = (f, t) => { if (once && f == 0 && t == 0.4) { once = false; return true; } return false; };
            var fader = rig.Fader();
            try { await fader.MoveToAsync(0.4); } catch (Exception) { }
            rig.LagAfterRelease = 0.4;
            try { await fader.CancelOwnedAsync(); } catch (Exception) { }
            Check(fader.HasRememberedSweep && rig.ReleaseWrites == 1, "a released, unconfirmed cancel is held");
            return (rig, fader);
        }
        // agy 6, finding 1 (1b): the slider helper unreachable (OBS minimised: "Cannot find", or the helper gone) on a
        // released sweep: OBS accepted the release, so the close-out goes ahead (OBS's cursor where the throw was, the
        // fader's own), with no second release.
        foreach (bool offscreen in new[] { true, false })
        {
            var (rig, fader) = await ReleasedHeld();
            if (offscreen) rig.Obs.SliderOffscreen = true; else rig.FailMove = (_, _) => true;
            string said = await Said(() => fader.CancelOwnedAsync());
            Check(said == "" && rig.ReleaseWrites == 1 && rig.Obs.Program == "a" && rig.Obs.Origin == null,
                $"a helper that cannot be reached does not keep a released T-bar open ({(offscreen ? "Cannot find" : "no answer")}; releases {rig.ReleaseWrites}): " + said);
            rig.Lag = null; // OBS shows it at rest: the memory goes
            await fader.CancelOwnedAsync();
            Check(!fader.HasRememberedSweep && rig.ReleaseWrites == 1, "and is forgotten once OBS shows the rail");
        }
        // Sonnet 14, finding 2: a Cue (the desk's cancel) right after a Cut, with nothing to close and no lent Fade owed,
        // does not put the transition back now (OBS drops selections then; the Cut's own recheck does it).
        {
            var obs = new StudioFaderSelfTests.Obs();
            using var conn = new ConnectionStop();
            var desk = ConnectionDesk(new BridgeConfig(), obs.Call, obs.NativeMove, conn);
            await desk.Dispatch("take.cut");
            int selections = obs.Writes.Count(w => w == "SetCurrentSceneTransition");
            await desk.CancelOwnedAsync();
            Check(obs.Writes.Count(w => w == "SetCurrentSceneTransition") == selections, "a Cue right after a Cut leaves the transition to the Cut's recheck");
        }
        // Sonnet 14, finding 3: the Mac host's first Cancel on a T-bar it leaves part-way says so, and writes nothing.
        {
            var rig = new Rig13();
            bool once = true;
            rig.WriteThenFail = (f, t) => { if (once && f == 0 && t == 0.4) { once = false; return true; } return false; };
            var fader = rig.Fader(autoCloseout: false);
            try { await fader.MoveToAsync(0.4); } catch (Exception) { }
            int writes = rig.Obs.Writes.Count, moves = rig.Obs.Moves;
            string said = await Said(() => fader.CancelAsync());
            Check(said == StudioFader.LeftPartWay && rig.Obs.Writes.Count == writes && rig.Obs.Moves == moves, "the Mac host's first Cancel tells the operator: " + said);
        }
        // Sonnet 14, finding 4 and agy 6 / round 5, finding 8: a finish whose release OBS accepted while its cursor is
        // still finishing (0.6 shown): held as released at 1; the stop's cancel, and a reconnect, close it with Preview on
        // Program and no second release.
        foreach (bool reconnect in new[] { false, true })
        {
            var rig = new Rig13();
            var fader = rig.Fader();
            await fader.MoveToAsync(0.6);
            rig.LagAfterRelease = 0.6;
            try { await fader.MoveToAsync(1.0); } catch (Exception) { }
            Check(fader.HasRememberedSweep && rig.ReleaseWrites == 1 && rig.Obs.Program == "b", "a lagging finish is held as released");
            string said;
            if (reconnect) { fader = rig.Fader(resume: fader.Leave()); said = await fader.ResumeAsync(); }
            else said = await Said(() => fader.CancelOwnedAsync());
            if (fader.HasRememberedSweep) { rig.Lag = null; said += await Said(() => fader.CancelOwnedAsync()); } // OBS shows it at rest
            Check(said == "" && rig.ReleaseWrites == 1 && rig.Obs.Program == "b" && rig.Obs.Preview == "a" && rig.Obs.Origin == null && !fader.HasRememberedSweep,
                $"{(reconnect ? "the reconnect" : "the stop's cancel")} finishes it (Program {rig.Obs.Program}, releases {rig.ReleaseWrites}): " + said);
        }
        // Sonnet 14, finding 5 and agy 6, finding 7: a held sweep goes to the next connection whole, its late target
        // too: a late landing exactly there is the fader's own and is closed on reconnect.
        {
            var rig = new Rig13();
            var fader = rig.Fader();
            await fader.MoveToAsync(0.4);
            bool once = true;
            rig.FailMove = (f, t) => { if (once && f == 0.4 && t == 0.6) { once = false; return true; } return false; };
            rig.ModeFailsAfterMove = true;
            try { await fader.MoveToAsync(0.6); } catch (Exception) { }
            rig.Obs.Slider = 0.6; rig.Obs.Cursor = 0.6; // the write landed late
            var next = rig.Fader(resume: fader.Leave());
            string said = await next.ResumeAsync();
            Check(said == "" && rig.Obs.Cursor == 0 && rig.Obs.Origin == null && !next.HasRememberedSweep, "the late target crosses the reconnect: " + said);
        }
        // Sonnet 14, finding 7 and agy QA round 7, finding 1 (OBS reporting an unreleased slider at tick 1023 as a rail; not
        // checked against a real OBS 33): not taken as at rest. The fader's own finish write landed there unconfirmed, so
        // the throw's one release goes out at 1023 and Preview is on Program; with the helper unreachable meanwhile,
        // nothing is written and the memory stays (Sonnet QA round 15, finding 5).
        {
            var rig = new Rig13();
            rig.Obs.ReportRails = true;
            var fader = rig.Fader();
            await fader.MoveToAsync(0.6);
            rig.WriteThenFail = (f, t) => f == 0.6 && t == 1;
            rig.AfterWrite = () => rig.Obs.SliderOffscreen = true;
            string first = await Said(() => fader.MoveToAsync(1.0));
            rig.WriteThenFail = null; rig.AfterWrite = null;
            Check(first == StudioFader.SliderUnreachable && fader.HasRememberedSweep && rig.Obs.Origin != null && rig.ReleaseWrites == 0,
                "a lost slider at a rail the helper cannot reach is not called closed, and nothing is written: " + first);
            string again = await Said(() => fader.CancelOwnedAsync());
            Check(again == StudioFader.SliderUnreachable && fader.HasRememberedSweep && rig.ReleaseWrites == 0, "nor by the stop's cancel: " + again);
            rig.Obs.SliderOffscreen = false;
            string said = await Said(() => fader.CancelOwnedAsync());
            Check(said == "" && rig.ReleaseWrites == 1 && rig.Obs.Origin == null && rig.Obs.Program == "b" && rig.Obs.Preview == "a" && !fader.HasRememberedSweep,
                $"with the helper back, the finish rail the fader wrote gets its one release (releases {rig.ReleaseWrites}, Program {rig.Obs.Program}): " + said);
        }
        // Sonnet QA round 15, finding 2: OBS reports an unreleased transition held open at tick 0 as cursor 0 (the cancel's
        // move landed unconfirmed): not at rest while OBS shows the destination as Program and Preview; the throw's one
        // release goes out at 0 and Program is back.
        {
            var rig = new Rig13();
            rig.Obs.ReportRails = true;
            var fader = rig.Fader();
            await fader.MoveToAsync(0.4);
            rig.WriteThenFail = (f, t) => f == 0.4 && t == 0;
            string said = await Said(() => fader.MoveToAsync(0));
            rig.WriteThenFail = null;
            if (fader.HasRememberedSweep) said += " | " + await Said(() => fader.CancelOwnedAsync());
            Check(rig.ReleaseWrites == 1 && rig.Obs.Origin == null && rig.Obs.Program == "a" && !fader.HasRememberedSweep,
                $"a transition open at 0 is released once (releases {rig.ReleaseWrites}, Program {rig.Obs.Program}): " + said);
        }
        // agy 6, finding 2: the cancel's own move landed (tick 0) and its close-out then failed: what that attempt
        // recorded (a possible landing at 0) stands, so the next cancel finds its slider there and closes it.
        {
            var rig = new Rig13();
            bool once = true;
            rig.WriteThenFail = (f, t) => { if (once && f == 0 && t == 0.4) { once = false; return true; } return false; };
            var fader = rig.Fader();
            try { await fader.MoveToAsync(0.4); } catch (Exception) { }
            bool twice = true;
            rig.WriteThenFail = (f, t) => { if (twice && f == 0.4 && t == 0) { twice = false; rig.ToggleFails = true; return true; } return false; };
            string first = await Said(() => fader.CancelOwnedAsync());
            Check(fader.HasRememberedSweep, "the cancel whose close-out failed is still held: " + first);
            rig.WriteThenFail = null;
            string said = await Said(() => fader.CancelOwnedAsync());
            Check(said == "" && rig.Obs.Origin == null && rig.Obs.Cursor == 0 && !fader.HasRememberedSweep, "a cancel that landed at 0 is closed, not left to a hand: " + said);
        }
        // agy 6, finding 4: a reconnect whose live sweep finds the operator's hand reports it (no exception) and writes
        // nothing, and no later Cancel releases it.
        {
            var rig = new Rig13();
            var fader = rig.Fader();
            await fader.MoveToAsync(0.4);
            rig.Hand(0.7);
            var next = rig.Fader(resume: fader.Leave());
            int studio = rig.StudioToggles, releases = rig.ReleaseWrites;
            string said = await next.ResumeAsync();
            string cancel = await Said(() => next.CancelAsync());
            Check(said == "T-bar: " + StudioFader.LeftPartWay && cancel == StudioFader.LeftPartWay && rig.StudioToggles == studio && rig.ReleaseWrites == releases,
                "a hand found on reconnect is left alone: " + said + " | " + cancel);
        }
        // agy 6, finding 4b: the WebSocket-only driver's reconnect whose cancel release OBS accepted but could not confirm
        // closes it by the one rule, never with a second release.
        {
            var rig = new Rig13();
            var fader = rig.WebSocketFader();
            await fader.MoveToAsync(0.4);
            rig.LagAfterRelease = 0.4;
            var next = rig.WebSocketFader(fader.Leave());
            string said = await next.ResumeAsync();
            Check(rig.ReleaseWrites == 1 && rig.Obs.Program == "a" && rig.Obs.Origin == null, $"one release on reconnect (releases {rig.ReleaseWrites}): " + said);
        }
        // agy 6, finding 5: a hand found mid-throw: no later Cancel releases it. (The stalled-release check the fuzz found,
        // below, stops the same release: this case also passes with either guard alone.)
        {
            var rig = new Rig13();
            var fader = rig.Fader();
            await fader.MoveToAsync(0.4);
            rig.Hand(0.7);
            string moved = await Said(() => fader.MoveToAsync(0.5));
            string cancel = await Said(() => fader.CancelAsync());
            Check(rig.ReleaseWrites == 0 && cancel == StudioFader.LeftPartWay, "a hand found mid-throw is never released: " + moved + " | " + cancel);
        }
        // Fuzz: Cancel with no throw of the fader's own and a hand holding OBS's slider part-way: no release (OBS's
        // release reads that slider, contract section 3.3).
        {
            var rig = new Rig13();
            var fader = rig.Fader();
            rig.Hand(0.6);
            string said = await Said(() => fader.CancelAsync());
            Check(rig.ReleaseWrites == 0 && said == StudioFader.LeftPartWay, "a stalled-looking T-bar in a hand is not released: " + said);
        }
        // Fuzz: a release that went out and lost its reply (OBS slow to show it) is held as released: never sent again.
        {
            var rig = new Rig13();
            var fader = rig.Fader();
            await fader.MoveToAsync(0.4);
            rig.ReleaseReplyLost = true; rig.LagAfterRelease = 0.4;
            await Said(() => fader.MoveToAsync(0));
            string said = await Said(() => fader.CancelOwnedAsync());
            rig.Lag = null; // OBS shows it at rest
            said += await Said(() => fader.CancelOwnedAsync());
            Check(rig.ReleaseWrites == 1 && rig.Obs.Origin == null && !fader.HasRememberedSweep, $"an unanswered release is not sent again (releases {rig.ReleaseWrites}): " + said);
        }
        // Fuzz: a T-bar left to the operator stays theirs on the next connection (Mac host, OBS still showing a release
        // it accepted): that connection's Cancel writes no second release.
        {
            var rig = new Rig13();
            var fader = rig.Fader(autoCloseout: false);
            await fader.MoveToAsync(0.4);
            rig.LagAfterRelease = 0.4;
            await Said(() => fader.MoveToAsync(0));
            string first = await Said(() => fader.CancelAsync());
            var next = rig.Fader(autoCloseout: false, resume: fader.Leave());
            string said = await Said(() => next.CancelAsync());
            Check(rig.ReleaseWrites == 1 && first == StudioFader.LeftPartWay && said == StudioFader.LeftPartWay, $"left to the operator across a reconnect (releases {rig.ReleaseWrites}): " + first + " | " + said);
        }
        // Fuzz: once a hand is found on a held sweep the memory goes: a later Cancel, on a helper that then fails, cannot
        // close it out from under the hand. (The cursor check below stops the same Studio Mode toggle.)
        {
            var rig = new Rig13();
            bool once = true;
            rig.WriteThenFail = (f, t) => { if (once && f == 0 && t == 0.4) { once = false; return true; } return false; };
            var fader = rig.Fader();
            try { await fader.MoveToAsync(0.4); } catch (Exception) { }
            rig.Hand(0.7);
            string first = await Said(() => fader.CancelOwnedAsync());
            Check(first == StudioFader.LeftPartWay && !fader.HasRememberedSweep, "a hand found is final: " + first);
            rig.FailMove = (_, _) => true;
            int studio = rig.StudioToggles;
            await Said(() => fader.CancelAsync());
            Check(rig.StudioToggles == studio, "no Studio Mode toggle under the hand");
        }
        // Fuzz: the helper fails on the cancel's own move while a hand holds the slider well away from anywhere the fader
        // wrote: OBS's cursor shows the hand, and nothing is closed out under it.
        {
            var rig = new Rig13();
            var fader = rig.Fader();
            await fader.MoveToAsync(0.35);
            rig.Hand(0.7);
            rig.FailMove = (f, t) => f == 0.35 && t == 0;
            int studio = rig.StudioToggles;
            string said = await Said(() => fader.CancelAsync());
            Check(rig.StudioToggles == studio && rig.ReleaseWrites == 0 && said == StudioFader.LeftPartWay, "a hand the failed helper could not report is left alone: " + said);
        }
        // Fuzz: a write that landed late (0.6) and then a cancel the helper refused outright ("Cannot find"): the late
        // target stays, so OBS's cursor at 0.6 is the fader's own and the close-out goes ahead.
        // Fuzz: the same with a cancel move lost before it landed: the earlier late target (0.6) stays beside the new
        // one (0), so the cursor at 0.6 is still the fader's own.
        foreach (bool refused in new[] { true, false })
        {
            var rig = new Rig13();
            var fader = rig.Fader();
            await fader.MoveToAsync(0.4);
            rig.WriteThenFail = (f, t) => { if (f == 0.4 && t == 0.6) { rig.ModeFailsOnce = true; return true; } return false; };
            await Said(() => fader.MoveToAsync(0.6));
            rig.WriteThenFail = null;
            Check(fader.HasRememberedSweep && StudioFader.ToSliderTick(rig.Obs.Slider) == StudioFader.ToSliderTick(0.6), "a late landing at 0.6 is held");
            bool once = true;
            if (refused) rig.Obs.SliderOffscreen = true;
            else rig.FailMove = (f, t) => { if (once && t == 0) { once = false; return true; } return false; };
            string said = await Said(() => fader.CancelOwnedAsync());
            Check(said != StudioFader.LeftPartWay && rig.Obs.Origin == null && !fader.HasRememberedSweep,
                $"the fader's own late landing is closed ({(refused ? "refused" : "lost")} cancel): " + said);
        }
        // Fuzz: a reconnect whose cancel's own lost-slider close-out already closed the T-bar does not close it a second
        // time (its fallback then took the slider at 0 for a hand).
        {
            var rig = new Rig13();
            var fader = rig.Fader();
            await fader.MoveToAsync(0.4);
            bool once = true;
            rig.FailMove = (f, t) => { if (once && f == 0.4 && t == 0) { once = false; return true; } return false; };
            var next = rig.Fader(resume: fader.Leave());
            string said = await next.ResumeAsync();
            Check(said == "T-bar: back to Program after the reconnect." && rig.Obs.Origin == null, "one close-out on reconnect: " + said);
        }
    }

    /**
     * agy QA round 7 and Sonnet QA round 15, case by case (the rails and tick-0 cases are in CheckRound14). The faults
     * the rebuilt fuzz self-test found are guarded by StudioFaderFuzz itself; each was checked to break it when undone.
     */
    private static async Task CheckRound15()
    {
        static void Check(bool ok, string message) { if (!ok) throw new Exception("Round 15 self-test: " + message); }
        static async Task<string> Said(Func<Task> act)
        {
            try { await act(); return ""; }
            catch (Exception e) when (e is InvalidOperationException or IOException or ObsError) { return e.Message; }
        }
        // agy 7, finding 1: a finish whose release never reached OBS, with OBS reporting the unreleased slider at 1023 as a
        // rail (Program and Preview both on the destination): not at rest; closed with Studio Mode off and on, and no
        // second release.
        {
            var rig = new Rig13();
            rig.Obs.ReportRails = true;
            var fader = rig.Fader();
            await fader.MoveToAsync(0.6);
            rig.ReleaseFails = true;
            await Said(() => fader.MoveToAsync(1.0));
            Check(fader.HasRememberedSweep && rig.Obs.Origin != null, "a finish whose release was lost is held");
            int studio = rig.StudioToggles;
            string said = await Said(() => fader.CancelOwnedAsync());
            Check(rig.ReleaseWrites == 1 && rig.StudioToggles > studio && rig.Obs.Origin == null && rig.Obs.Program == "b" && !fader.HasRememberedSweep,
                $"an open rail is closed without a second release (releases {rig.ReleaseWrites}, Program {rig.Obs.Program}): " + said);
        }
        // agy 7, finding 2: the reconnect goes through the one rule: a carried sweep whose cancel move is lost and whose
        // close-out then fails is not moved again by a fallback of its own (the uncertain write is never replayed), and
        // its memory stays for the next Cancel.
        {
            var rig = new Rig13();
            var fader = rig.Fader();
            await fader.MoveToAsync(0.4);
            int lost = 0;
            rig.FailMove = (f, t) => f == 0.4 && t == 0 && lost++ == 0;
            rig.ModeFailsAfterMove = true;
            var next = rig.Fader(resume: fader.Leave());
            string said = await next.ResumeAsync();
            int tries = rig.Obs.NativeCalls.Count(c => c == (0.4, 0d));
            Check(tries == 0 && lost == 1 && next.HasRememberedSweep && said.Contains("could not"), $"no fallback write after a lost one (tries {tries}): " + said);
            string closed = await Said(() => next.CancelOwnedAsync());
            Check(closed == "" && rig.Obs.Origin == null && rig.Obs.Program == "a", "and the next Cancel closes it by the one rule: " + closed);
        }
        // agy 7, finding 3 and Sonnet 15, finding 1: the helper fails mid-throw and OBS's cursor then moves. Inside the
        // fader's own band: left alone for now, no Studio Mode toggle, the memory kept. Any read outside it: a hand.
        foreach (bool outside in new[] { false, true })
        {
            var rig = new Rig13();
            var fader = rig.Fader();
            await fader.MoveToAsync(0.4);
            rig.FailMove = (f, t) => f == 0.4 && t == 0.35;
            int read = 0;
            // Never steady: inside the band it wavers by a tick or two; outside, every other read is far off (a hand).
            rig.Moving = () => read++ % 2 == 0 ? (outside ? 0.6 : 0.39) : (outside ? 0.41 : 0.38);
            int studio = rig.StudioToggles;
            string said = await Said(() => fader.MoveToAsync(0.35));
            Check(rig.StudioToggles == studio && said == StudioFader.LeftPartWay && fader.HasRememberedSweep == !outside,
                $"a moving cursor {(outside ? "outside the band is a hand" : "inside the band is left alone")}: " + said);
        }
        // agy 7, finding 4: a late landing of the fader's own (closed by the retry) does not leave the T-bar to the
        // operator afterwards: a stalled T-bar later is released by Cancel as before. On the Mac helper's refusal text too.
        foreach (bool macText in new[] { false, true })
        {
            var rig = new Rig13();
            rig.Obs.MacText = macText;
            var fader = rig.Fader();
            await fader.MoveToAsync(0.4);
            bool once = true;
            rig.FailMove = (f, t) => { if (once && f == 0.4 && t == 0.6) { once = false; return true; } return false; };
            rig.ModeFailsAfterMove = true;
            await Said(() => fader.MoveToAsync(0.6));
            rig.Obs.Slider = 0.6; rig.Obs.Cursor = 0.6; // the write landed late
            int read = 0;
            rig.Moving = () => read++ < 2 ? 0.4 : rig.Obs.Cursor; // a busy OBS first shows it where it was: the retry runs
            int studio = rig.StudioToggles;
            string closed = await Said(() => fader.CancelOwnedAsync());
            rig.Moving = null;
            // Closed by the retry from where it landed (its release), not by a lost-slider close-out.
            Check(rig.Obs.Origin == null && !fader.HasRememberedSweep && rig.StudioToggles == studio, $"the late landing is the fader's own ({(macText ? "Mac" : "Windows")} text): " + closed);
            // An earlier run's T-bar stalled part-way, its slider at 0: Cancel releases it.
            rig.Obs.Origin = rig.Obs.Program; rig.Obs.Program = rig.Obs.Preview; rig.Obs.Cursor = 0.5;
            int releases = rig.ReleaseWrites;
            string said = await Said(() => fader.CancelAsync());
            Check(rig.ReleaseWrites == releases + 1, "no T-bar is left to the operator after the fader's own late landing: " + said);
        }
        // Sonnet 16, finding 1 (replacing the round-15 "parked at full" flag): the controller's trigger sends 1 once per
        // pull and nothing when it comes back to rest, so two full pulls take twice; a repeat within 450 ms is the double
        // press and writes nothing.
        {
            var rig = new Rig13();
            var fader = rig.Fader();
            bool first = await fader.MoveToAsync(1.0);
            int writes = rig.Obs.Writes.Count, moves = rig.Obs.Moves;
            bool doubled = await fader.MoveToAsync(1.0); // within 450 ms
            Check(first && !doubled && rig.Obs.Writes.Count == writes && rig.Obs.Moves == moves, "a repeat within 450 ms writes nothing");
            rig.Now += Stopwatch.Frequency; // released to rest (no sample) and pulled again a second later
            bool second = await fader.MoveToAsync(1.0);
            Check(second && rig.Obs.Commits == 2 && rig.Obs.Program == "a", $"two full pulls take twice (commits {rig.Obs.Commits}, Program {rig.Obs.Program})");
        }
        // agy QA round 8, finding 2: a finish whose release OBS took but has not run (its slider still at 1023, the
        // destination as both Program and Preview, OBS reporting the cursor at 1): not taken as done; closed with Studio
        // Mode off and on, and one release.
        {
            var rig = new Rig13();
            rig.Obs.ReportRails = true;
            var fader = rig.Fader();
            await fader.MoveToAsync(0.6);
            rig.ReleaseNotRunOnce = true;
            int studio = rig.StudioToggles;
            string said = await Said(() => fader.MoveToAsync(1.0));
            if (fader.HasRememberedSweep) said += " | " + await Said(() => fader.CancelOwnedAsync());
            Check(rig.Obs.Origin == null && rig.ReleaseWrites == 1 && rig.StudioToggles > studio && rig.Obs.Program == "b",
                $"a release OBS has not run is closed, not called done (releases {rig.ReleaseWrites}, Program {rig.Obs.Program}): " + said);
        }
        // agy QA round 8, finding 3: a held sweep, then the operator ends it in OBS (a Cut: Program b, Preview a, at
        // rest): forgotten, nothing written, and the latch goes, so the next move works.
        {
            var rig = new Rig13();
            bool once = true;
            rig.WriteThenFail = (f, t) => { if (once && f == 0 && t == 0.4) { once = false; return true; } return false; };
            var fader = rig.Fader();
            await Said(() => fader.MoveToAsync(0.4));
            rig.Obs.Origin = null; rig.Obs.Slider = 0; rig.Obs.Cursor = 0; rig.Obs.Program = "b"; rig.Obs.Preview = "a";
            int writes = rig.Obs.Writes.Count;
            string said = await Said(() => fader.CancelOwnedAsync());
            var after = rig.Obs.Writes.Skip(writes).ToList();
            string next = await Said(() => fader.MoveToAsync(0.3));
            Check(!fader.HasRememberedSweep && said == "" && next == "" &&
                !after.Any(w => w is "SetTBarPosition" or "SetStudioModeEnabled" or "SetCurrentProgramScene" or "SetCurrentPreviewScene"),
                $"an operator's own end is accepted, nothing written ({string.Join(",", after)}): " + said + " | " + next);
        }
        // agy QA round 8, finding 4: at rest with one scene as both Program and Preview, only the sweep's own scenes get
        // Preview cued; Program never changes, and a third scene is left alone.
        // (agy QA round 9, finding 3: held at 0.6, so the code before round 8 took the destination live here.) Sonnet QA
        // round 17, finding 4: Preview is cued only with the sign of a close-out cut short (OBS at 1, the slider at 0);
        // at 0 Preview on Program may be the operator's own guard and is left as it is.
        foreach (var (both, at) in new[] { ("a", 0d), ("a", 1d), ("c", 1d) })
        {
            var rig = new Rig13();
            bool once = true;
            rig.WriteThenFail = (f, t) => { if (once && f == 0 && t == 0.6) { once = false; return true; } return false; };
            var fader = rig.Fader();
            await Said(() => fader.MoveToAsync(0.6));
            rig.Obs.Origin = null; rig.Obs.Slider = 0; rig.Obs.Cursor = at; rig.Obs.Program = both; rig.Obs.Preview = both;
            int writes = rig.Obs.Writes.Count;
            string said = await Said(() => fader.CancelOwnedAsync());
            var after = rig.Obs.Writes.Skip(writes).ToList();
            bool cue = both == "a" && at == 1;
            Check(said == "" && !fader.HasRememberedSweep && !after.Contains("SetCurrentProgramScene") && rig.Obs.Program == both &&
                (cue ? rig.Obs.Preview == "b" : !after.Contains("SetCurrentPreviewScene")),
                $"Program stays {both} at {at}, Preview {(cue ? "cued" : "left")} ({string.Join(",", after)}): " + said);
        }
        // agy QA round 8, finding 4, released: a release whose answer was lost, then OBS at rest on a third scene as both
        // Program and Preview: nothing of the sweep's is put back there.
        {
            var rig = new Rig13();
            var fader = rig.Fader();
            await fader.MoveToAsync(0.4);
            rig.ReleaseReplyLost = true;
            await Said(() => fader.MoveToAsync(0));
            Check(fader.HasRememberedSweep, "a release whose answer was lost is held");
            rig.Obs.Program = "c"; rig.Obs.Preview = "c";
            int writes = rig.Obs.Writes.Count;
            string said = await Said(() => fader.CancelOwnedAsync());
            var after = rig.Obs.Writes.Skip(writes).ToList();
            Check(said == "" && !fader.HasRememberedSweep && !after.Contains("SetCurrentPreviewScene") && !after.Contains("SetCurrentProgramScene") && rig.Obs.Program == "c",
                $"a third scene is left alone ({string.Join(",", after)}): " + said);
        }
        // agy QA round 8, finding 5: a reconnect that hands its sweep to the one rule keeps the latch when the rule cannot
        // close it (a cursor still moving): the next move is refused until a Cancel.
        {
            var rig = new Rig13();
            var fader = rig.Fader();
            await fader.MoveToAsync(0.4);
            int read = 0;
            var next = rig.Fader(resume: fader.Leave());
            rig.Moving = () => read++ < 2 ? 0.4 : (read % 2 == 0 ? 0.39 : 0.38); // steady for the reconnect's look, then moving
            string said = await next.ResumeAsync();
            rig.Moving = null;
            string move = await Said(() => next.MoveToAsync(0.6));
            Check(next.HasRememberedSweep && move.Contains("could not be confirmed"), "the latch stays with the held sweep: " + said + " | " + move);
        }
        // agy QA round 8, finding 6: the fader's own first move landed (slider at 0.4) and OBS still shows the cursor at 0:
        // its own open T-bar, not a hand; the memory stays and the operator is told the transition may be open.
        {
            var rig = new Rig13();
            bool once = true;
            rig.WriteThenFail = (f, t) => { if (once && f == 0 && t == 0.4) { once = false; return true; } return false; };
            var fader = rig.Fader();
            await Said(() => fader.MoveToAsync(0.4));
            rig.Lag = 0; // OBS has not drawn it yet
            string said = await Said(() => fader.CancelOwnedAsync());
            Check(said == StudioFader.RailNotParked && fader.HasRememberedSweep && rig.ReleaseWrites == 0, "its own lagging move is not a hand: " + said);
        }
        // agy QA round 9, finding 1: a finish whose release OBS accepted, then a hand on OBS's slider at 0.6 before the
        // parking check: the recovery finds the hand and leaves the T-bar to the operator, and that stays: no memory, no
        // latch, and no later Cancel or Quit toggles Studio Mode under the hand.
        {
            var rig = new Rig13();
            var fader = rig.Fader();
            await fader.MoveToAsync(0.6);
            rig.AfterRelease = () => rig.Hand(0.6);
            string said = await Said(() => fader.MoveToAsync(1.0));
            rig.AfterRelease = null;
            Check(said == StudioFader.LeftPartWay && !fader.HasRememberedSweep, "the hand found is final: " + said);
            int studio = rig.StudioToggles;
            string quit = await Said(() => fader.CancelOwnedAsync());
            string cancel = await Said(() => fader.CancelAsync());
            Check(rig.StudioToggles == studio && rig.ReleaseWrites == 1 && cancel == StudioFader.LeftPartWay,
                $"no Studio Mode toggle under the hand (toggles +{rig.StudioToggles - studio}): " + quit + " | " + cancel);
        }
        // agy QA round 9, finding 3 (round 8, finding 1): the fader's own first move landed, OBS still shows the cursor at 0
        // with the destination on both scenes, and the helper cannot be reached: nothing is written.
        {
            var rig = new Rig13();
            bool once = true;
            rig.WriteThenFail = (f, t) => { if (once && f == 0 && t == 0.4) { once = false; return true; } return false; };
            var fader = rig.Fader();
            await Said(() => fader.MoveToAsync(0.4));
            rig.Lag = 0; rig.Obs.SliderOffscreen = true;
            string said = await Said(() => fader.CancelOwnedAsync());
            Check(said == StudioFader.SliderUnreachable && rig.ReleaseWrites == 0 && fader.HasRememberedSweep, "no release with the slider out of reach: " + said);
        }
        // Sonnet QA round 17, finding 1: OBS's "swap scenes after a transition" off: the fader's own release at 1023
        // leaves Preview on Program; that is rest, and Preview is cued to the other scene.
        {
            var rig = new Rig13();
            rig.Obs.ReportRails = true; rig.Obs.SwapOff = true; rig.Obs.ObsZones = true; // OBS 33 reads 1.0 after a finish
            var fader = rig.Fader();
            await fader.MoveToAsync(0.6);
            rig.WriteThenFail = (f, t) => f == 0.6 && t == 1;
            string said = await Said(() => fader.MoveToAsync(1.0));
            rig.WriteThenFail = null;
            Check(!fader.HasRememberedSweep && rig.Obs.Origin == null && rig.Obs.Program == "b" && rig.Obs.Preview == "a" && rig.ReleaseWrites == 1,
                $"a release with swap off is rest, Preview cued (Program {rig.Obs.Program}, Preview {rig.Obs.Preview}): " + said);
        }
        // Sonnet QA round 18, finding 1 (agy QA round 10, finding 1): a released CANCEL at rest at 0, and the operator puts
        // Program's scene in Preview too (a guard): not taken for "swap scenes off", nothing cued.
        {
            var rig = new Rig13();
            var fader = rig.Fader();
            await fader.MoveToAsync(0.4);
            rig.ReleaseReplyLost = true;
            await Said(() => fader.MoveToAsync(0));
            Check(fader.HasRememberedSweep && rig.Obs.Origin == null, "a cancel whose release answer was lost is held");
            rig.Obs.Preview = rig.Obs.Program; // the operator's guard: Program "a" in Preview too
            int writes = rig.Obs.Writes.Count;
            string said = await Said(() => fader.CancelOwnedAsync());
            var after = rig.Obs.Writes.Skip(writes).ToList();
            Check(said == "" && !fader.HasRememberedSweep && !after.Contains("SetCurrentPreviewScene") && rig.Obs.Preview == "a",
                $"the operator's Preview stays ({string.Join(",", after)}): " + said);
        }
        // agy QA round 10, finding 2: OBS ends the transition between the fader's look and a slider read that then fails (a
        // hand took it to the end: Program b, Preview a): the rail rule decides, and Program is not switched back over it.
        {
            var rig = new Rig13();
            bool once = true;
            rig.WriteThenFail = (f, t) => { if (once && f == 0 && t == 0.6) { once = false; return true; } return false; };
            var fader = rig.Fader();
            await Said(() => fader.MoveToAsync(0.6));
            rig.Obs.Transition = "Coupe"; // chosen meanwhile: the close-out goes over the WebSocket, after a slider read
            bool ends = true;
            rig.FailMove = (f, t) =>
            {
                if (!ends || f != t) return false;
                ends = false; // the hand ends it at Preview, then this read fails
                rig.Obs.Origin = null; rig.Obs.Slider = 0; rig.Obs.Cursor = 1; rig.Obs.Program = "b"; rig.Obs.Preview = "a";
                return true;
            };
            int writes = rig.Obs.Writes.Count;
            string said = await Said(() => fader.CancelOwnedAsync());
            var after = rig.Obs.Writes.Skip(writes).Where(w => w != "SetCurrentSceneTransition").ToList();
            Check(said == "" && !fader.HasRememberedSweep && after.Count == 0 && rig.Obs.Program == "b",
                $"OBS's own end stands ({string.Join(",", after)}): " + said);
        }
        // Sonnet QA round 18, finding 4: Program and Preview both on the sweep's origin at 1, with the slider out of reach:
        // said, nothing written, the memory kept.
        {
            var rig = new Rig13();
            bool once = true;
            rig.WriteThenFail = (f, t) => { if (once && f == 0 && t == 0.6) { once = false; return true; } return false; };
            var fader = rig.Fader();
            await Said(() => fader.MoveToAsync(0.6));
            rig.Obs.Origin = null; rig.Obs.Slider = 0; rig.Obs.Cursor = 1; rig.Obs.Program = "a"; rig.Obs.Preview = "a";
            rig.Obs.SliderOffscreen = true;
            int writes = rig.Obs.Writes.Count;
            string said = await Said(() => fader.CancelOwnedAsync());
            Check(said == StudioFader.SliderUnreachable && fader.HasRememberedSweep && rig.Obs.Writes.Count == writes, "out of reach at 1 on the origin: " + said);
        }
        // agy QA round 11, finding 1 (reworked for agy QA round 12): a finish whose release OBS took and has not run (open at
        // 1023), OBS's cursor shown part-way through both looks and at 1 only from the slider read after the second one
        // (counted reads, not time). (a) The helper misses the next read: the close-out never takes the open rail for
        // closed: "cannot reach" with the memory kept. (b) The helper out of reach from then on: "cannot reach", nothing
        // written, the memory kept. (c) No read fails (Sonnet QA round 21, finding 2): the slider read on its finish rail,
        // the cursor caught up at 1: closed with Studio Mode off and on, one release, nothing remembered.
        foreach (string mode in new[] { "missed", "offscreen", "clean" })
        {
            bool reachable = mode != "offscreen";
            var rig = new Rig13();
            rig.Obs.ReportRails = true; rig.Obs.ObsZones = true;
            var fader = rig.Fader();
            await fader.MoveToAsync(0.6);
            bool afterRelease = false, caught = false;
            int reads = 0;
            rig.ReleaseNotRunOnce = true;
            rig.AfterRelease = () => afterRelease = true;
            rig.Moving = () => caught ? rig.Obs.Cursor : 0.6;
            rig.FailMove = (f, t) =>
            {
                if (!afterRelease || StudioFader.ToSliderTick(f) != StudioFader.ToSliderTick(t)) return false;
                reads++;
                if (reads == 2) { caught = true; if (!reachable) rig.Obs.SliderOffscreen = true; } // OBS catches up here
                return mode == "missed" && reads == 3; // (a) one read the helper misses
            };
            int studio = rig.StudioToggles;
            string said = await Said(() => fader.MoveToAsync(1.0));
            rig.FailMove = null; rig.Moving = null; rig.AfterRelease = null;
            bool closedForReal = rig.Obs.Origin == null && rig.StudioToggles > studio && !fader.HasRememberedSweep;
            bool keptAndSaid = said == StudioFader.SliderUnreachable && rig.Obs.Origin != null && fader.HasRememberedSweep && rig.StudioToggles == studio;
            Check(rig.ReleaseWrites == 1 && (mode == "clean" ? closedForReal && said == "OBS accepted the release, but its T-bar slider could not be checked afterwards; Preview is on Program." : keptAndSaid),
                $"an open rail after a lagging cursor is never taken for closed ({mode}; Origin {rig.Obs.Origin}, toggles +{rig.StudioToggles - studio}, held {fader.HasRememberedSweep}): " + said);
        }
        // agy QA round 12: the same for a cancel whose release OBS took and has not run (open at 0, the destination as both
        // scenes, the cursor shown part-way until the one check's slider read): closed with Studio Mode off and on, Program
        // back, not a scene switch over an open transition.
        {
            var rig = new Rig13();
            rig.Obs.ReportRails = true; rig.Obs.ObsZones = true;
            var fader = rig.Fader();
            await fader.MoveToAsync(0.4);
            bool afterRelease = false, caught = false;
            int reads = 0;
            rig.ReleaseNotRunOnce = true;
            rig.AfterRelease = () => afterRelease = true;
            rig.Moving = () => caught ? rig.Obs.Cursor : 0.4;
            rig.FailMove = (f, t) =>
            {
                if (!afterRelease || StudioFader.ToSliderTick(f) != StudioFader.ToSliderTick(t)) return false;
                if (++reads == 2) caught = true; // OBS catches up at the one check's slider read
                return false;
            };
            await Said(() => fader.MoveToAsync(0)); // the release is not run; its confirmation runs out: held as released
            Check(fader.HasRememberedSweep, "a cancel whose release OBS has not run is held");
            int studio = rig.StudioToggles;
            string said = await Said(() => fader.CancelOwnedAsync());
            rig.FailMove = null; rig.Moving = null; rig.AfterRelease = null;
            Check(said == "" && rig.Obs.Origin == null && rig.StudioToggles > studio && rig.Obs.Program == "a" && rig.ReleaseWrites == 1 && !fader.HasRememberedSweep,
                $"an open cancel at 0 after a lagging cursor is closed (Origin {rig.Obs.Origin}, toggles +{rig.StudioToggles - studio}, Program {rig.Obs.Program}): " + said);
        }
        // Sonnet QA round 20, finding 1: the one check's last look at OBS's cursor is a steady look with hand detection: a
        // hand that comes right after the slider read (OBS's cursor at 0.7) gets no Studio Mode toggle under it.
        {
            var rig = new Rig13();
            rig.Obs.ReportRails = true; rig.Obs.ObsZones = true;
            var fader = rig.Fader();
            await fader.MoveToAsync(0.6);
            bool afterRelease = false, hand = false;
            rig.ReleaseNotRunOnce = true;
            rig.AfterRelease = () => afterRelease = true;
            rig.Moving = () => hand ? 0.7 : rig.Obs.Cursor;
            int railReads = 0;
            rig.FailMove = (f, t) =>
            {
                // The one check's read of the finish rail (the only one: the release's own check reads 0): the hand comes
                // right after it.
                if (afterRelease && f == 1 && t == 1 && ++railReads == 1) rig.AfterNative = () => hand = true;
                return false;
            };
            int studio = rig.StudioToggles;
            string said = await Said(() => fader.MoveToAsync(1.0));
            if (fader.HasRememberedSweep) said += " | " + await Said(() => fader.CancelOwnedAsync());
            rig.FailMove = null; rig.Moving = null; rig.AfterRelease = null; rig.AfterNative = null;
            Check(rig.StudioToggles == studio && said.Contains(StudioFader.LeftPartWay), $"no Studio Mode toggle under a hand seen on the last look (toggles +{rig.StudioToggles - studio}): " + said);
        }
        // Sonnet QA round 20, finding 2: the same mark with the slider read at 0 (a released cancel's close-out cut short at
        // 1, the origin as both): Preview is cued, after a cancel as after a finish; at 0 it is left (the operator's guard).
        foreach (double at in new[] { 1d, 0d })
        {
            var rig = new Rig13();
            var fader = rig.Fader();
            await fader.MoveToAsync(0.4);
            rig.ReleaseReplyLost = true;
            await Said(() => fader.MoveToAsync(0));
            rig.Obs.Cursor = at; rig.Obs.Program = "a"; rig.Obs.Preview = "a";
            int writes = rig.Obs.Writes.Count;
            string said = await Said(() => fader.CancelOwnedAsync());
            var after = rig.Obs.Writes.Skip(writes).ToList();
            Check(said == "" && !fader.HasRememberedSweep && !after.Contains("SetCurrentProgramScene") &&
                (at == 1 ? rig.Obs.Preview == "b" : !after.Contains("SetCurrentPreviewScene")),
                $"a cut-short mark at {at}: Preview {(at == 1 ? "cued" : "left")} ({string.Join(",", after)}): " + said);
        }
        // Sonnet QA round 21, finding 1: a released cancel at 1 with the slider read at 0. The destination as both (the
        // close-out cut short before Program was put back): not closed, the memory kept, nothing written, said. A scene not
        // the sweep's as both (the operator's guard): left, nothing written, the memory goes.
        foreach (string both in new[] { "b", "c" })
        {
            var rig = new Rig13();
            var fader = rig.Fader();
            await fader.MoveToAsync(0.4);
            rig.ReleaseReplyLost = true;
            await Said(() => fader.MoveToAsync(0));
            rig.Obs.Cursor = 1; rig.Obs.Program = both; rig.Obs.Preview = both;
            int writes = rig.Obs.Writes.Count, studio = rig.StudioToggles;
            string said = await Said(() => fader.CancelOwnedAsync());
            var after = rig.Obs.Writes.Skip(writes).ToList();
            bool ok = both == "b"
                ? said == StudioFader.CancelCutShort && fader.HasRememberedSweep
                : said == "" && !fader.HasRememberedSweep;
            Check(ok && after.Count == 0 && rig.StudioToggles == studio && rig.Obs.Program == both && rig.Obs.Preview == both,
                $"a cancel at 1 with {both} as both: {(both == "b" ? "kept and said" : "left")} ({string.Join(",", after)}): " + said);
            if (both != "b") continue;
            // Sonnet QA round 22, finding 1: no stuck state. A second Cancel says the same; a move is refused, nothing
            // written; the operator follows the line (clicks the origin in Scenes, then Transition: Program back, Preview
            // the destination, "swap scenes" on); the next Cancel forgets the memory and writes nothing.
            string again = await Said(() => fader.CancelOwnedAsync());
            string move = await Said(() => fader.MoveToAsync(0.5));
            bool stillKept = fader.HasRememberedSweep;
            rig.Obs.Preview = "a"; rig.Obs.Program = "a"; rig.Obs.Preview = "b"; rig.Obs.Cursor = 1;
            string last = await Said(() => fader.CancelOwnedAsync());
            after = rig.Obs.Writes.Skip(writes).ToList();
            Check(again == StudioFader.CancelCutShort && move != "" && stillKept && last == "" && !fader.HasRememberedSweep &&
                after.Count == 0 && rig.StudioToggles == studio && rig.Obs.Program == "a" && rig.Obs.Preview == "b",
                $"a cancel cut short is not a stuck state (again: {again} | move: {move} | after the operator: {last}; writes {string.Join(",", after)}, kept {fader.HasRememberedSweep})");
        }
        // agy QA round 14, finding 3, Sonnet QA rounds 23 and 24: an unreleased sweep at 0.4 whose slider is lost; its
        // close-out (a cancel) turns Studio Mode off, which lands or may have, and is cut short before Program is put back
        // (OBS at 1 with the destination as both; at 0 in the older model, ObsZones off). The next Cancel, or the next
        // connection's ResumeAsync (the mark goes with the memory), says CancelCutShort, writes nothing (at most the owed
        // Studio Mode on) and keeps the memory: never Preview cued to the origin with the destination live, never a release
        // into the transition its own off closed.
        //   program: the Program write lost; program0: the same, OBS showing 0 after the off (Sonnet QA round 24, finding 2);
        //   studioOn: Studio Mode on failing twice (the close-out throws from its restore); offReply: the off's answer lost
        //   (marked from OBS reading Studio Mode off); offReplyStudioOn: that and Studio Mode on failing twice; unknown: the
        //   off's answer and the read after it both lost (Sonnet QA round 24, finding 1); operatorOff: the off refused before
        //   it lands while the operator turns Studio Mode off in OBS, read back as off (the same state).
        foreach (var (cut, reconnect) in new[] { ("program", false), ("program", true), ("program0", false), ("studioOn", false),
                                                 ("offReply", false), ("offReplyStudioOn", false), ("unknown", false), ("unknown", true), ("operatorOff", false) })
        {
            var rig = new Rig13();
            rig.Obs.ObsZones = cut != "program0";
            var fader = rig.Fader();
            await fader.MoveToAsync(0.4);
            rig.FailMove = (f, t) => StudioFader.ToSliderTick(f) != StudioFader.ToSliderTick(t); // the slider lost on the next move
            bool owed = cut is "studioOn" or "offReplyStudioOn";
            if (cut is "program" or "program0") rig.ProgramFails = 1;
            if (owed) rig.StudioOnFails = 2;
            if (cut is "offReply" or "offReplyStudioOn" or "unknown") rig.OffAnswerLost = true;
            if (cut == "unknown") rig.ReadBackLost = true;
            if (cut == "operatorOff")
            {
                rig.ToggleFails = true;
                rig.AfterToggleFail = () => { rig.Obs.Studio = false; rig.Obs.Origin = null; rig.Obs.Cursor = 1; rig.Obs.Slider = 0; };
            }
            string first = await Said(() => fader.MoveToAsync(0.3));
            rig.FailMove = null; rig.AfterToggleFail = null;
            double rail = rig.Obs.ObsZones ? 1 : 0;
            bool cutShort = rig.Obs.Cursor == rail && rig.Obs.Program == "b" && rig.Obs.Preview == "b" && rig.Obs.Origin == null;
            int writes = rig.Obs.Writes.Count(w => w != "SetStudioModeEnabled"), toggles = rig.StudioToggles;
            string said;
            bool kept;
            if (reconnect)
            {
                var next = rig.Fader(resume: fader.Leave());
                said = await next.ResumeAsync();
                kept = next.HasRememberedSweep;
            }
            else
            {
                said = await Said(() => fader.CancelOwnedAsync());
                kept = fader.HasRememberedSweep;
            }
            int after = rig.Obs.Writes.Count(w => w != "SetStudioModeEnabled") - writes, toggled = rig.StudioToggles - toggles;
            Check(cutShort && said == (reconnect ? "T-bar: " : "") + StudioFader.CancelCutShort && kept && after == 0 &&
                  toggled <= (owed && !reconnect ? 1 : 0) && rig.Obs.Program == "b" && rig.Obs.Preview == "b",
                $"an unreleased cancel's close-out cut short is not called closed ({cut}{(reconnect ? ", reconnect" : "")}; OBS {rig.Obs.Cursor} {rig.Obs.Program}/{rig.Obs.Preview}; first: {first}; writes +{after}, toggles +{toggled}): " + said);
        }
        // Sonnet QA rounds 23 to 25 and the coordinator's decision after round 25: an off whose answer is lost is Unknown,
        // whatever the read after it says (OBS queues requests on its UI thread, so a read of Studio Mode on cannot prove the
        // off will not still land); only an off OBS refused in its reply, or that never left, is None. Here the off did not
        // land: (rail0) a late write then parks the slider at 0 with OBS's transition still open at 0: the throw's one
        // release goes out there, once, None or Unknown alike (OBS 33 shows 1 after an off). (hand1) A hand finishes the
        // transition ("swap scenes" off: the destination as both at 1): None gets Preview cued and the memory goes; Unknown
        // gets the line and the memory kept (the accepted cost: one click for the operator). Studio Mode: refused or never
        // sent, never turned on (the fader never turned it off); the answer lost and the read saying on, not turned on then
        // but owed (repaid by the next Cancel); the read lost too, turned on at once.
        foreach (string how in new[] { "refused", "notSent", "lost", "lostRead" })
        foreach (string then in new[] { "rail0", "hand1" })
        {
            var rig = new Rig13();
            rig.Obs.ObsZones = true; rig.Obs.SwapOff = then == "hand1";
            var fader = rig.Fader();
            await fader.MoveToAsync(0.4);
            rig.FailMove = (f, t) => StudioFader.ToSliderTick(f) != StudioFader.ToSliderTick(t);
            if (how == "refused") rig.ToggleRefused = true;
            else if (how == "notSent") rig.ToggleNotSent = true;
            else { rig.ToggleFails = true; rig.ReadBackLost = how == "lostRead"; } // lost before it lands, its answer with it
            bool unknown = how is "lost" or "lostRead";
            int togglesBefore = rig.StudioToggles;
            string first = await Said(() => fader.MoveToAsync(0.3));
            rig.FailMove = null;
            bool stillOpen = rig.Obs.Origin != null && rig.Obs.Studio && rig.StudioToggles - togglesBefore == (how == "lostRead" ? 1 : 0);
            if (then == "rail0") { rig.Obs.Slider = 0; rig.Obs.Cursor = 0; } // the late write lands: open at 0
            else { rig.Obs.Origin = null; rig.Obs.Slider = 0; rig.Obs.Cursor = 1; } // finished by a hand; "swap scenes" off
            int releases = rig.ReleaseWrites, toggles = rig.StudioToggles, writes = rig.Obs.Writes.Count(w => w != "SetStudioModeEnabled");
            string said = await Said(() => fader.CancelOwnedAsync());
            bool ok = then == "rail0"
                ? said == "" && !fader.HasRememberedSweep && rig.ReleaseWrites == releases + 1 && rig.Obs.Origin == null && rig.Obs.Program == "a"
                : unknown
                    ? said == StudioFader.CancelCutShort && fader.HasRememberedSweep && rig.Obs.Writes.Count(w => w != "SetStudioModeEnabled") == writes && rig.Obs.Preview == "b"
                    : said == "" && !fader.HasRememberedSweep && rig.ReleaseWrites == releases && rig.Obs.Program == "b" && rig.Obs.Preview == "a";
            Check(stillOpen && ok && rig.StudioToggles - toggles == (how == "lost" ? 1 : 0),
                $"an off that did not land is handled by its end ({how}, {then}; releases +{rig.ReleaseWrites - releases}, toggles +{rig.StudioToggles - toggles}, OBS {rig.Obs.Program}/{rig.Obs.Preview}; first: {first}): " + said);
        }
        // A call the stop refuses before writing it is provably not sent (ObsCall.WasNotSent), so a refused Studio Mode off
        // leaves no cancel mark (the coordinator's decision after Sonnet QA round 25).
        {
            using var left = new CancellationTokenSource();
            left.Cancel();
            bool called = false;
            var gated = GatedRpc((n, d) => { called = true; return Task.FromResult(new JsonObject()); }, left.Token);
            Exception? caught = null;
            try { await gated("SetStudioModeEnabled", new JsonObject { ["studioModeEnabled"] = false }); } catch (Exception e) { caught = e; }
            Check(!called && caught is OperationCanceledException && ObsCall.WasNotSent(caught!), "a call refused by the stop before it is written is marked not sent");
        }
        // agy QA round 18, finding 1, in OBS 33 (zones, rails reported): an Unknown off leaves a transition open at 0 that
        // must still be closed. (A) A released cancel whose release did not reach OBS; its close-out's off fails, answer and
        // read lost. (B) An unreleased cancel's close-out off fails with its answer lost (read on), a late write parks the
        // slider at 0, and the release CloseAtRailAsync sends there fails (the memory released, Unknown). Either way the
        // next Cancel closes it (Studio Mode off and on), Program back, OBS's Transition button free, one release in all.
        foreach (string path in new[] { "A", "B" })
        {
            var rig = new Rig13();
            rig.Obs.ObsZones = true; rig.Obs.ReportRails = true;
            var fader = rig.Fader();
            await fader.MoveToAsync(0.4);
            string first, second;
            if (path == "A")
            {
                rig.ReleaseFails = true;
                first = await Said(() => fader.MoveToAsync(0)); // the slider at 0, the release lost: held as released
                rig.ToggleFails = true; rig.ReadBackLost = true;
                second = await Said(() => fader.CancelOwnedAsync());
            }
            else
            {
                rig.FailMove = (f, t) => StudioFader.ToSliderTick(f) != StudioFader.ToSliderTick(t);
                rig.ToggleFails = true;
                first = await Said(() => fader.MoveToAsync(0.3));
                rig.FailMove = null;
                rig.Obs.Slider = 0; rig.Obs.Cursor = 0; // the late write lands: open at 0
                rig.ReleaseFails = true;
                second = await Said(() => fader.CancelOwnedAsync());
            }
            bool openAt0 = rig.Obs.Origin != null && rig.Obs.Cursor == 0 && fader.HasRememberedSweep;
            string last = await Said(() => fader.CancelOwnedAsync());
            Check(openAt0 && last == "" && rig.Obs.Origin == null && rig.Obs.Program == "a" && rig.Obs.Studio && !fader.HasRememberedSweep && rig.ReleaseWrites == 1,
                $"an Unknown off with OBS's transition open at 0 is closed ({path}; releases {rig.ReleaseWrites}, OBS {rig.Obs.Program}/{rig.Obs.Preview}, open {rig.Obs.Origin != null}; {first} | {second}): " + last);
        }
        // agy QA round 18, finding 1: Landed at 0 (an OBS that shows 0 after Studio Mode off, ObsZones off) on a released
        // cancel's close-out cut short, then the slider out of the helper's reach: "cannot reach", no Studio Mode toggle.
        {
            var rig = new Rig13();
            var fader = rig.Fader();
            await fader.MoveToAsync(0.4);
            rig.ReleaseFails = true;
            await Said(() => fader.MoveToAsync(0));
            rig.ProgramFails = 1;
            string cut = await Said(() => fader.CancelOwnedAsync()); // Studio Mode off lands, Program's write lost
            bool cutShort = rig.Obs.Cursor == 0 && rig.Obs.Program == "b" && rig.Obs.Preview == "b" && rig.Obs.Origin == null && fader.HasRememberedSweep;
            rig.Obs.SliderOffscreen = true;
            int toggles = rig.StudioToggles, writes = rig.Obs.Writes.Count;
            string said = await Said(() => fader.CancelOwnedAsync());
            Check(cutShort && said == StudioFader.SliderUnreachable && rig.StudioToggles == toggles && rig.Obs.Writes.Count == writes && fader.HasRememberedSweep,
                $"Landed at 0 with the slider out of reach: cannot reach, nothing written ({cut}; toggles +{rig.StudioToggles - toggles}): " + said);
        }
        // agy QA round 18, finding 2: a finish's Studio Mode off is told as a cancel's is. (recovery) A lost-slider recovery at
        // 0.6 closes as a finish over the WebSocket; (websocket) the WebSocket-only driver finishes with Studio Mode off and
        // on. Refused in OBS's reply: no Studio Mode on written, nothing owed. Its answer lost with the read saying on: no
        // Studio Mode on then, owed, and turned on before the next own action 5 s later.
        foreach (string where in new[] { "recovery", "websocket" })
        foreach (bool refused in new[] { true, false })
        {
            var rig = new Rig13();
            rig.Obs.ObsZones = true;
            var fader = where == "websocket" ? rig.WebSocketFader() : rig.Fader();
            await fader.MoveToAsync(0.6);
            if (refused) rig.ToggleRefused = true; else rig.ToggleFails = true;
            int before = rig.StudioToggles;
            string said;
            if (where == "recovery")
            {
                rig.FailMove = (f, t) => StudioFader.ToSliderTick(f) != StudioFader.ToSliderTick(t);
                said = await Said(() => fader.MoveToAsync(0.7));
                rig.FailMove = null;
            }
            else said = await Said(() => fader.MoveToAsync(1.0));
            bool noOn = rig.StudioToggles == before && rig.Obs.Studio;
            rig.Now += Stopwatch.Frequency * 5;
            int toggles = rig.StudioToggles;
            string next = await Said(() => fader.CancelOwnedAsync());
            bool owed = refused ? rig.StudioToggles == toggles : rig.StudioToggles > toggles;
            Check(said != "" && noOn && owed,
                $"a finish's off told as a cancel's ({where}, {(refused ? "refused" : "answer lost, read on")}; toggles then +{rig.StudioToggles - toggles}): {said} | {next}");
        }
        // Sonnet QA round 25, finding 4, and agy QA rounds 17 and 18: unknown0, OBS showing 0 after Studio Mode off (the
        // older model, ObsZones off), the off's answer and the read after it both lost. Unknown at 0 goes on as an off that
        // did not land would (the contract: OBS 33 shows 1 after an off, so at 0 its transition is open): one release, which
        // here finds nothing open, so OBS is not at rest where the cancel goes, which is said; the next Cancel closes it with
        // Studio Mode off and on, Program back. In this model that toggle runs over the transition the off had closed, which
        // OBS 33 does not show at 0 (the accepted reading of agy QA round 18's decision); Landed at 0 is refused instead
        // (the "cannot reach" case above, and program0).
        {
            var rig = new Rig13();
            var fader = rig.Fader();
            await fader.MoveToAsync(0.4);
            rig.FailMove = (f, t) => StudioFader.ToSliderTick(f) != StudioFader.ToSliderTick(t);
            rig.OffAnswerLost = true; rig.ReadBackLost = true;
            string first = await Said(() => fader.MoveToAsync(0.3));
            rig.FailMove = null;
            bool cutShort = rig.Obs.Cursor == 0 && rig.Obs.Program == "b" && rig.Obs.Preview == "b" && rig.Obs.Origin == null;
            int releases = rig.ReleaseWrites;
            string said = await Said(() => fader.CancelOwnedAsync());
            string again = await Said(() => fader.CancelOwnedAsync());
            Check(cutShort && said == "OBS did not confirm the expected Program scene and transition state." && again == "" &&
                  !fader.HasRememberedSweep && rig.Obs.Program == "a" && rig.Obs.Preview == "b" && rig.Obs.Studio && rig.ReleaseWrites == releases + 1,
                $"unknown0: one release, said, then the next Cancel closes it (releases +{rig.ReleaseWrites - releases}, OBS {rig.Obs.Program}/{rig.Obs.Preview}; first: {first}): {said} | {again}");
        }
        // Sonnet QA round 25, finding 1: an off read back as on, which OBS still had queued and runs after that read. No Studio
        // Mode on is written then, but it stays owed: before the fader's own next T-bar action within 30 s it is turned on;
        // the off is Unknown, so the cut-short state it leaves gets the line, never a Preview cue.
        // (late) The next action comes 5 s later: Studio Mode on first. (expired) It comes 40 s later, with Studio Mode off
        // (now as the operator's): nothing is written to Studio Mode. Either way, an operator's off more than 30 s after that
        // is never overridden.
        foreach (bool soon in new[] { true, false })
        {
            var rig = new Rig13();
            rig.Obs.ObsZones = true;
            var fader = rig.Fader();
            await fader.MoveToAsync(0.4);
            rig.FailMove = (f, t) => StudioFader.ToSliderTick(f) != StudioFader.ToSliderTick(t);
            rig.OffLandsLate = true;
            int togglesBefore = rig.StudioToggles;
            string first = await Said(() => fader.MoveToAsync(0.3));
            rig.FailMove = null;
            bool offLate = !rig.Obs.Studio && rig.StudioToggles - togglesBefore == 1; // the late off, and no on after it
            rig.Now += Stopwatch.Frequency * (soon ? 5 : 40);
            int toggles = rig.StudioToggles;
            string next = await Said(() => fader.CancelOwnedAsync());
            bool repaid = soon ? rig.Obs.Studio && rig.StudioToggles > toggles : !rig.Obs.Studio && rig.StudioToggles == toggles;
            // The off's answer was lost: Unknown, whatever the read said, so the destination as both is never taken for a
            // rest to cue (the coordinator's decision after Sonnet QA round 25): soon, the line with the memory kept; after
            // 30 s with Studio Mode off, the Cancel stops at that; either way nothing is cued.
            bool scenes = rig.Obs.Program == "b" && rig.Obs.Preview == "b" && fader.HasRememberedSweep &&
                          (soon ? next == StudioFader.CancelCutShort : next != "");
            rig.Now += Stopwatch.Frequency * 40;
            rig.Obs.Studio = false; // the operator's own off, much later
            toggles = rig.StudioToggles;
            string later = await Said(() => fader.MoveToAsync(0.5));
            Check(offLate && repaid && scenes && !rig.Obs.Studio && rig.StudioToggles == toggles,
                $"an off that lands after its read-back: Studio Mode {(soon ? "turned on before the next own action" : "left off after 30 s")}, an operator's later off kept (first: {first}; next: {next}; later: {later})");
        }
        // agy QA round 11, finding 3: a released cancel whose close-out was cut short between putting Program back and
        // cueing Preview (OBS at 1, the origin as both scenes), the slider out of reach: said, the memory kept.
        {
            var rig = new Rig13();
            var fader = rig.Fader();
            await fader.MoveToAsync(0.4);
            rig.ReleaseReplyLost = true;
            await Said(() => fader.MoveToAsync(0));
            Check(fader.HasRememberedSweep, "a cancel whose release answer was lost is held");
            rig.Obs.Cursor = 1; rig.Obs.Program = "a"; rig.Obs.Preview = "a"; rig.Obs.SliderOffscreen = true;
            int writes = rig.Obs.Writes.Count;
            string said = await Said(() => fader.CancelOwnedAsync());
            Check(said == StudioFader.SliderUnreachable && fader.HasRememberedSweep && rig.Obs.Writes.Count == writes, "the origin as both at 1, out of reach: " + said);
        }
        // Fuzz: a reconnect's half-way finish of a sweep with an uncertain write in its memory goes over the WebSocket, not
        // through the slider: the lost write (0.95 to 1) is never sent again (contract section 4.2).
        {
            var rig = new Rig13();
            var fader = rig.Fader();
            await fader.MoveToAsync(0.95);
            int sends = 0;
            rig.FailMove = (f, t) => f == 0.95 && t == 1 && ++sends > 0;
            rig.ModeFailsAfterMove = true;
            await Said(() => fader.MoveToAsync(1.0)); // lost, and its close-out fails: held at 0.95, late target 1
            Check(fader.HasRememberedSweep && sends == 1, "a lost finish write is held");
            var next = rig.Fader(resume: fader.Leave());
            string said = await next.ResumeAsync();
            Check(sends == 1 && rig.Obs.Origin == null && rig.Obs.Program == "b" && !next.HasRememberedSweep,
                $"finished on reconnect without that write again (sends {sends}, Program {rig.Obs.Program}): " + said);
        }
        // Fuzz: a held sweep retried from another of its spots keeps the one it was at: OBS still showing the throw at 0.2
        // after the retry's release is the fader's own, not a hand.
        {
            var rig = new Rig13();
            var fader = rig.Fader();
            await fader.MoveToAsync(0.2);
            rig.WriteThenFail = (f, t) => { if (f == 0.2 && t == 0) { rig.ToggleFails = true; return true; } return false; };
            await Said(() => fader.MoveToAsync(0)); // landed at 0 unconfirmed; its Studio Mode close-out fails
            rig.WriteThenFail = null;
            Check(fader.HasRememberedSweep, "a cancel that landed unconfirmed is held");
            rig.LagAfterRelease = 0.2; // OBS shows the throw where it was, after the release
            string first = await Said(() => fader.CancelOwnedAsync());
            string said = await Said(() => fader.CancelOwnedAsync());
            Check(first != StudioFader.LeftPartWay && said != StudioFader.LeftPartWay && rig.ReleaseWrites == 1 && rig.Obs.Origin == null,
                $"the throw's old spot is its own (releases {rig.ReleaseWrites}): " + first + " | " + said);
        }
        // agy 7, finding 5: Studio Mode the fader turned off and could not turn back on is turned on again before the next
        // action.
        {
            var rig = new Rig13();
            var fader = rig.Fader();
            await fader.MoveToAsync(0.4);
            rig.FailMove = (f, t) => f == 0.4 && t == 0.35;
            rig.StudioOnFails = 2;
            await Said(() => fader.MoveToAsync(0.35));
            int off = rig.Obs.Studio ? 0 : 1;
            rig.FailMove = null;
            await Said(() => fader.CancelAsync());
            Check(off == 1 && rig.Obs.Studio, "Studio Mode is turned back on by the next action");
        }
        // Sonnet 16, finding 2: that debt is the fader's own for 30 s and only before its own T-bar action. Not on a
        // reconnect, not after 30 s, and not once OBS has read Studio Mode on (the operator turning it off later keeps it
        // off).
        foreach (string when in new[] { "reconnect", "late", "read on" })
        {
            var rig = new Rig13();
            var fader = rig.Fader();
            await fader.MoveToAsync(0.4);
            rig.FailMove = (f, t) => f == 0.4 && t == 0.35;
            rig.StudioOnFails = 2;
            await Said(() => fader.MoveToAsync(0.35));
            rig.FailMove = null;
            Check(!rig.Obs.Studio, "Studio Mode left off by two failed restores");
            if (when == "reconnect")
            {
                // Carried across the reconnect (Sonnet QA round 17, finding 7), but never repaid by the reconnect itself.
                fader = rig.Fader(resume: fader.Leave());
                await Said(() => fader.ResumeAsync());
                Check(!rig.Obs.Studio, "the reconnect itself does not turn Studio Mode on");
                await Said(() => fader.CancelAsync());
                Check(rig.Obs.Studio, "the next T-bar action within 30 s does, after a reconnect too");
                continue;
            }
            if (when == "late") rig.Now += 31 * Stopwatch.Frequency;
            if (when == "read on")
            {
                // OBS has Studio Mode on, and the debt's own write fails: only the fader's read of it can end the debt
                // (agy QA round 9, finding 2).
                rig.Obs.Studio = true;
                rig.StudioOnFails = 1;
                await Said(() => fader.CancelAsync());
                rig.Obs.Studio = false; // then the operator turns it off
            }
            await Said(() => fader.CancelAsync());
            Check(!rig.Obs.Studio, $"Studio Mode stays off ({when})");
        }
    }

    /**
     * Sequence A (Sonnet QA round 9): a Cut is pressed while OBS still counts a long Fade as running. OBS holds the Cut
     * back past the forward wait, which runs out; the put-back of the operator's Fade must still get its own wait, and
     * the debt must stay, so when the late Cut lands the next look (here the stop's settle) gives the Fade back. With
     * the shared allowance of 9d9d960 the put-back had no wait left, the debt was dropped, and OBS stayed on Cut.
     */
    private static async Task CheckLateCut()
    {
        static void Check(bool ok, string message) { if (!ok) throw new Exception("Late cut self-test: " + message); }
        var obs = new StudioFaderSelfTests.Obs(); // the operator's transition: the Fade "Fondu"; the Cut is "Coupe"
        bool cutHeld = false, cutSent = false;
        Task<JsonObject> Rpc(string name, JsonObject? data)
        {
            if (name == "SetCurrentSceneTransition")
            {
                string to = (string)data!["transitionName"]!;
                if (to == "Coupe" && !cutSent)
                {
                    // OBS queues the Cut while its Fade still runs and applies it later (below, when the test lets it land:
                    // no timer racing the test's own wait; Sonnet QA round 18, finding 2).
                    cutSent = true; cutHeld = true;
                    return Task.FromResult(new JsonObject());
                }
                if (cutHeld) return Task.FromResult(new JsonObject()); // dropped while OBS counts the Fade as running
            }
            lock (obs) return obs.Call(name, data);
        }
        var fader = new StudioFader(Rpc, nativeMove: obs.NativeMove) { SelectBudgetMs = 300 };
        string? said = null;
        try { said = await fader.DispatchAsync("take.cut"); } catch (Exception e) { said = e.Message; }
        Check(obs.Takes == 0, "no cut is sent while OBS has not taken the Cut (" + said + ")");
        lock (obs) { obs.Transition = "Coupe"; cutHeld = false; } // the late Cut lands
        Check(obs.Transition == "Coupe", "the late Cut has landed (" + obs.Transition + ")");
        await fader.SettleAsync(); // as the stop's settle, or the next action, looks again
        Check(obs.Transition == "Fondu", "the operator's Fade is given back after the late Cut (OBS is on " + obs.Transition + "; " + said + ")");

        // The put-back has its own allowance (agy QA round 11, finding 4), on a virtual clock: the Cut lands just as the
        // forward wait runs out, and OBS drops the put-back of the Fade for two reads before it takes it. With one shared
        // allowance the put-back would have no wait left and OBS would stay on the Cut until the next look.
        var obs2 = new StudioFaderSelfTests.Obs();
        long now = Stopwatch.Frequency * 1000L, t0 = now;
        bool held2 = false, sent2 = false, fadePending = false;
        int fadeDrops = 0;
        Task<JsonObject> Rpc2(string name, JsonObject? data)
        {
            if (name == "SetCurrentSceneTransition")
            {
                string to = (string)data!["transitionName"]!;
                if (to == "Coupe" && !sent2) { sent2 = true; held2 = true; return Task.FromResult(new JsonObject()); }
                if (held2) return Task.FromResult(new JsonObject());
                if (to == "Fondu" && fadeDrops > 0) { fadePending = true; return Task.FromResult(new JsonObject()); }
            }
            if (name == "GetCurrentSceneTransition")
            {
                // The Cut lands as the forward wait (300 ms) runs out.
                if (held2 && (now - t0) * 1000 / Stopwatch.Frequency >= 300) { obs2.Transition = "Coupe"; held2 = false; fadeDrops = 2; }
                if (fadePending) { if (fadeDrops > 0) fadeDrops--; else { obs2.Transition = "Fondu"; fadePending = false; } }
            }
            return obs2.Call(name, data);
        }
        var fader2 = new StudioFader(Rpc2, nativeMove: obs2.NativeMove)
        {
            SelectBudgetMs = 300,
            Clock = () => now,
            DelayAsync = ms => { now += ms * Stopwatch.Frequency / 1000; return Task.CompletedTask; }
        };
        string? said2;
        try { said2 = await fader2.DispatchAsync("take.cut"); } catch (Exception e) { said2 = e.Message; }
        Check(obs2.Transition == "Fondu", "the put-back gets its own wait when the Cut lands late (OBS is on " + obs2.Transition + "; " + said2 + ")");
    }

    private static void CheckRetryWaits()
    {
        static void Check(bool ok, string message) { if (!ok) throw new Exception("Retry self-test: " + message); }
        Check(NextRetryMs(ObsSetupException.NotAnswering(4455), RetryMs) == RetryMs && NextRetryMs(new IOException("OBS disconnected."), 40_000) == RetryMs,
            "OBS closed or lost is asked again every 1.2 s");
        int wait = RetryMs; var waits = new List<int>();
        for (int i = 0; i < 6; i++) waits.Add(wait = NextRetryMs(ObsSetupException.PasswordRejected(), wait));
        Check(waits.SequenceEqual(new[] { 5000, 10_000, 20_000, 40_000, 60_000, 60_000 }), "a refused password waits longer each time, up to a minute");
        Check(NextRetryMs(ObsSetupException.NoPassword(), RetryMs) == RetryRefusedMs && NextRetryMs(ObsSetupException.AuthenticationOff(), RetryMs) == RetryRefusedMs,
            "a missing password and authentication off wait the same way");
    }

    static string DefaultMap()
    {
        var packaged = Path.Combine(AppContext.BaseDirectory, "presets", "map.json");
        if (File.Exists(packaged)) return packaged;
        foreach (var root in new[] { Environment.CurrentDirectory, AppContext.BaseDirectory })
            for (var dir = new DirectoryInfo(root); dir != null; dir = dir.Parent)
            {
                var candidate = Path.Combine(dir.FullName, "tourbox", "presets", "map.json");
                if (File.Exists(candidate)) return candidate;
            }
        return packaged;
    }
    internal static async Task<int> Main(string[] argv)
    {
        Console.OutputEncoding = new UTF8Encoding(false);
        try
        {
            var args = argv.ToList();
            string Option(string key, string fallback)
            {
                int i = args.IndexOf(key); if (i < 0) return fallback;
                if (i + 1 >= args.Count || args[i + 1].StartsWith("--")) throw new ArgumentException(key + " needs a path.");
                string v = args[i + 1]; args.RemoveRange(i, 2); return Path.GetFullPath(v);
            }
            string configPath = Option("--config", BridgeConfig.DefaultPath), map = Option("--map", DefaultMap());
            bool traceTransitions = args.Remove("--trace-transitions");
            string command = args.FirstOrDefault() ?? "--listen";
            if ((command == "--dispatch" && args.Count != 2) || (command != "--dispatch" && args.Count > 1)) throw new ArgumentException("Invalid arguments. See --help.");
            if (command == "--help") { Console.WriteLine("FadesterCompanionBridge [--config PATH] [--map PATH] [--trace-transitions] [--init | --catalog | --check | --studio-on | --self-test | --dispatch ACTION | --listen | --mix-only]\n--studio-on turns OBS's Studio Mode on and changes nothing else (the panel's Turn on button).\nMix-only serves other controllers without registering shortcuts. Type quit or press Ctrl+C to stop.\n--trace-transitions, with --listen or --mix-only, prints each change of OBS's selected transition with the time and whether the companion asked for it."); return 0; }
            if (traceTransitions && command is not ("--listen" or "--mix-only")) throw new ArgumentException("--trace-transitions works with --listen or --mix-only.");
            if (command == "--init")
            {
                Directory.CreateDirectory(Path.GetDirectoryName(configPath)!);
                if (!File.Exists(configPath)) { using var f = new FileStream(configPath, FileMode.CreateNew); JsonSerializer.Serialize(f, new BridgeConfig(), BridgeConfig.Options); }
                Console.WriteLine("Configuration: " + configPath); return 0;
            }
            if (command == "--self-test")
            {
                var bindings = Binding.Load(map); await BridgeSelfTests.RunAsync(); await StudioFaderSelfTests.RunAsync(); GamepadSelfTests.Run();
                await TransitionTraceSelfTests.RunAsync(); await PresenceSelfTests.RunAsync(); await ObsTransportChecks.PresenceKeepsConnectionAsync(); ConsoleQueue.SelfTest(); CheckRetryWaits(); await CheckLeaveOrder();
                // The packaged panel reads the controller map from here; a source checkout without it skips the check.
                var padFile = Path.Combine(Path.GetDirectoryName(Path.GetFullPath(map))!, "gamepad.json");
                if (File.Exists(padFile)) GamepadSelfTests.CheckPresetFile(padFile);
                Console.WriteLine($"PASS: dispatcher, Studio T-bar, game controller and {bindings.Count} mapped shortcuts. No live OBS commands sent."); return 0;
            }
            var config = BridgeConfig.Load(configPath);
            ActionNames.Load(map);
            using var stop = new CancellationTokenSource();
            Console.CancelKeyPress += (_, eventArgs) => { eventArgs.Cancel = true; stop.Cancel(); };
            if (command is "--listen" or "--mix-only")
            {
                if (command == "--mix-only" && !config.MixEnabled) throw new ArgumentException("Enable All OBS mixer inputs in Setup first.");
                if (command == "--listen") config.CheckPorts();
                // Every line of the run goes through one queue: a console that stops taking lines never holds up the controls.
                using (ConsoleQueue.Install()) await Listen(config, command == "--listen" ? Binding.Load(map) : [], stop, traceTransitions, configPath);
                return 0;
            }
            if (command is not ("--catalog" or "--check" or "--dispatch" or "--studio-on")) throw new ArgumentException("Unknown option " + command + ". See --help.");
            using var obs = await ObsConnection.Connect(config, stop.Token);
            if (command == "--studio-on")
            {
                // Asked for by a person, on the panel's OBS light: Preview and the T-bar need Studio Mode. Nothing else is touched.
                await obs.Call("SetStudioModeEnabled", new() { ["studioModeEnabled"] = true });
                Console.WriteLine("Studio Mode is on.");
                return 0;
            }
            using var native = new NativeTBar(config.Port);
            var desk = new DeskActions(config, obs.Call, nativeMove: native.MoveAsync);
            if (command == "--catalog") Console.WriteLine((await desk.Catalog()).ToJsonString());
            else if (command == "--check") Console.WriteLine($"OBS {(await obs.Call("GetVersion"))["obsVersion"]} connected. {Binding.Load(map).Count} global shortcuts validated.");
            else
            {
                if (NeedsSession(args[1])) throw new ArgumentException("This action needs the running bridge's session state. Use --listen.");
                string said = await desk.Dispatch(args[1]);
                // An armed take says ARMED on the status line itself and answers "" (DeskActions.Arm).
                if (said.Length > 0) Console.WriteLine(said);
            }
            return 0;
        }
        catch (Exception e) { Console.Error.WriteLine("ERROR: " + e.Message); return 1; }
    }

    /** An action the one-shot --dispatch refuses: it needs the running bridge's session, which also watches the transitions OBS
     *  runs (RunningTransitions), so Preview to Program and Cut never go while a scene's own transition runs (Codex review r1, 6). */
    internal static bool NeedsSession(string action) =>
        action.StartsWith("mix.") || action.StartsWith("vjster.") || (action.StartsWith("fader.") && action != "fader.status") ||
        action is "music.duck" or "music.restore" or "undo" or "bridge.reconnect" or "take" or "take.cut";

    private static async Task Listen(BridgeConfig cfg, List<Binding> bindings, CancellationTokenSource stop, bool traceTransitions = false, string? configPath = null)
    {
        // One gain authority per local OBS endpoint, including other Windows login sessions.
        // Retain the handle without thread ownership: awaiting OBS can resume on another thread.
        using var single = new Mutex(false, @"Global\FadesterMixBridge-" + cfg.Port, out bool first);
        if (!first) throw new InvalidOperationException("Fadester Companion controls are already running for this OBS port. Use the existing window.");
        // Once asked to stop, the bridge ends within StopBoundMs however its own shutdown goes: a stop that hangs must not
        // keep the shortcuts, the OBS port and the VJster port (hand test 2026-11-27, finding 18). The panel also ends it
        // after its own wait (PanelWindow.StopOrEnd); this covers a bridge started from a script.
        using var stopBound = stop.Token.Register(() => _ = Task.Delay(StopBoundMs).ContinueWith(_ =>
        {
            try { Console.Error.WriteLine($"The controls did not stop within {StopBoundMs / 1000} s: ending them."); } catch (Exception) { }
            Environment.Exit(3);
        }, TaskScheduler.Default));
        var input = Channel.CreateBounded<KeyInput>(new BoundedChannelOptions(128) { SingleReader = true, FullMode = BoundedChannelFullMode.Wait });
        // VJster actions go to the Chrome extension, never to OBS, so they are queued whether or not OBS is connected.
        var vjInput = Channel.CreateBounded<KeyInput>(new BoundedChannelOptions(64) { SingleReader = true, FullMode = BoundedChannelFullMode.DropOldest });
        int current = 0, generation = 0;
        VjsterHost? vjster = cfg.VjsterEnabled && bindings.Count > 0 ? new VjsterHost(cfg, Console.WriteLine) : null;
        VjsterRemote? vjRemote = vjster is null ? null : new VjsterRemote(vjster.Desk, Console.WriteLine);
        void Enqueue(string action)
        {
            if (action.StartsWith("vjster."))
            {
                if (vjster == null) Console.WriteLine("VJster is off: ignored " + ActionNames.Of(action));
                else if (!vjInput.Writer.TryWrite(new(action, 1, Stopwatch.GetTimestamp()))) Console.WriteLine("VJster queue closed: ignored " + ActionNames.Of(action));
                return;
            }
            int g = Volatile.Read(ref current);
            // The panel reads "OBS is not connected." for its status line.
            if (g == 0) { Console.WriteLine($"OBS is not connected. {ActionNames.Of(action)} was not sent."); return; }
            if (!input.Writer.TryWrite(new(action, g, Stopwatch.GetTimestamp()))) Console.WriteLine("Input queue full: ignored " + ActionNames.Of(action));
        }
        var keys = new Hotkeys(bindings, Enqueue, Console.WriteLine);
        keys.Start(stop.Token);
        // The game controller: buttons go through the same queue as the shortcuts; the trigger T-bar posts its newest
        // position to a mailbox and queues one marker, so the dispatch loop always moves to where the trigger is now.
        var tbarMail = new TbarMailbox();
        void PostTbar()
        {
            int g = Volatile.Read(ref current);
            if (g == 0 || !input.Writer.TryWrite(new("pad.tbar", g, Stopwatch.GetTimestamp()))) { tbarMail.Take(); tbarMail.Fail(); }
        }
        // A held stick repeats every 200 ms: say once that its target is missing, not five times a second.
        bool toldVjsterOff = false, toldPadOffline = false;
        // Letting go of LT is never lost (a ducked Music must come back): it waits here for the dispatch loop.
        var releases = new ReleaseMailbox();
        void PadEnqueue(string id)
        {
            bool release = PadControls.IsRelease(id, out var action);
            if (action.StartsWith("vjster.") && vjster == null)
            {
                if (!toldVjsterOff) { toldVjsterOff = true; Console.WriteLine("VJster is off: the controller's video actions do nothing."); }
                return;
            }
            if (release && !action.StartsWith("vjster."))
            {
                releases.Post(action);
                int g = Volatile.Read(ref current);
                // The marker only wakes the dispatch loop; offline, the next connection runs the release once it is up.
                if (g == 0) Console.WriteLine("Not connected to OBS: " + ActionNames.Of(action) + " runs as soon as OBS is back.");
                else if (!input.Writer.TryWrite(new(PadRelease, g, Stopwatch.GetTimestamp()))) Console.WriteLine("Input queue full: " + ActionNames.Of(action) + " runs after the next reconnect or LT release.");
                return;
            }
            if (!action.StartsWith("vjster."))
            {
                // A held stick repeats, so say it once for each stretch without OBS.
                if (Volatile.Read(ref current) == 0)
                {
                    if (!toldPadOffline) { toldPadOffline = true; Console.WriteLine("Not connected to OBS: the controller's OBS actions do nothing until it is back."); }
                    return;
                }
                toldPadOffline = false;
            }
            // The controller's take slides OBS's T-bar when it can (PadTake below), so the operator sees it move.
            Enqueue(action == "take" ? PadTake : action);
        }
        bool padOn = cfg.GamepadEnabled && bindings.Count > 0;
        var padMap = padOn ? PadControls.Build(cfg.GamepadMap) : null;
        var padReader = padMap != null ? new PadReader(padMap, cfg.GamepadEasy) : null;
        if (padMap != null)
        {
            Console.WriteLine(cfg.GamepadEasy
                ? "Game controller: easy mode on. Hold a button 0.4 s for Preview to Program, Cut and other live actions (0.7 s for fade out and mic mute); a fade that pushes the T-bar starts after 0.15 s, and the right trigger works as usual."
                : "Game controller: easy mode off. Every button acts on press.");
            if (padMap.Keys.Any(k => k.StartsWith(PadControls.ShiftPrefix, StringComparison.OrdinalIgnoreCase)))
                Console.WriteLine("Game controller: LB is the shift button and does nothing on its own.");
        }
        Task padTask = padReader != null
            ? new GamepadLoop(new XInputPadSource(), padReader, tbarMail, PadEnqueue, PostTbar, Console.WriteLine).Run(stop.Token)
            : Task.CompletedTask;
        // The newest release of LT, unless LT is held again; run on the dispatch loop only.
        async Task RunReleaseAsync(DeskActions desk, ObsConnection obs)
        {
            if (releases.Take(padReader?.LeftTriggerHeld == true) is not { } action) return;
            try { Say(await desk.Dispatch(action)); }
            catch (Exception e)
            {
                Console.WriteLine(ActionNames.Of(action) + ": " + e.Message);
                // Cut off by a dropped connection, not refused: it waits again and runs on the next connection.
                if (!stop.IsCancellationRequested && ReleaseMailbox.CutOff(e, obs.Disconnected.IsCompleted))
                {
                    releases.Return(action);
                    Console.WriteLine("Not connected to OBS: " + ActionNames.Of(action) + " runs as soon as OBS is back.");
                }
            }
            if (PadControls.StopsThrow(action)) tbarMail.Fail();
        }
        // After a cut OBS can switch back to Cut as the cut ends: look again once it has stopped counting it as running.
        void RecheckAfterCut(int g) => _ = Task.Delay(CutRecheckMs, stop.Token).ContinueWith(
            t => { if (t.IsCompletedSuccessfully) input.Writer.TryWrite(new(CutRecheck, g, Stopwatch.GetTimestamp())); }, TaskScheduler.Default);
        var retryNow = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);
        // The panel and the tests can type "dispatch <action>" on stdin; it runs exactly as the hotkey would.
        void Command(string line)
        {
            line = line.Trim();
            if (line.Equals("quit", StringComparison.OrdinalIgnoreCase)) { stop.Cancel(); return; }
            if (line.Equals("reload", StringComparison.OrdinalIgnoreCase))
            {
                retryNow.TrySetResult(); // a wait for OBS's sign-in ends now: the password may be the thing just fixed
                try { if (configPath is null) return; cfg.ApplyLive(BridgeConfig.Load(configPath)); Console.WriteLine("SETTINGS-RELOADED"); }
                catch (Exception e) when (e is IOException or UnauthorizedAccessException or InvalidDataException or System.Text.Json.JsonException)
                { Console.WriteLine("Settings not reloaded: " + e.Message); }
                return;
            }
            if (line.StartsWith("dispatch ", StringComparison.OrdinalIgnoreCase))
            {
                var action = line["dispatch ".Length..].Trim();
                if (DeskActions.Supported.Contains(action)) Enqueue(action); else Console.WriteLine("Unknown action: " + action);
            }
        }
        Task vjTask = vjster?.Run(vjInput.Reader, stop.Token) ?? Task.CompletedTask;
        // This port's T-bar journal: one bridge per port (the mutex above), and written out before that mutex goes (finally).
        var tbarJournal = new TbarJournal(TbarJournal.Location(cfg.MixStateDirectory, cfg.Port));
        // A folder that cannot be written: this bridge runs without a journal, as before it, and says so once, once an
        // entry an earlier bridge left is removed (TbarJournalFor: until then T-bar moves are refused).
        tbarJournal.RemoveLeftovers(); // its own .tmp and .probe files a bridge ended at the wrong moment may have left
        bool journalOn = tbarJournal.Probe();
        var tbarNote = TbarJournalFor(tbarJournal, journalOn, Console.WriteLine);
        try
        {
            await keys.Ready;
            // Started by the panel, stdin ending means the panel is gone: nothing else could stop this process, and it would
            // keep the shortcuts and block the next start. A launch from a script with no input is not a panel going away.
            bool panelOwned = Environment.GetEnvironmentVariable("FADESTER_PANEL") == "1";
            string quit = panelOwned ? "" : " Type quit to stop.";
            Console.WriteLine(bindings.Count > 0 ? $"The controls are on. TourBox shortcuts: {keys.Count}.{quit}"
                : $"The controls are on for Stream Deck, OpenDeck and MIDI only: no TourBox shortcuts, game controller or VJster.{quit}");
            if (Console.IsInputRedirected) _ = Task.Run(async () => { try { while (!stop.IsCancellationRequested && await Console.In.ReadLineAsync() is { } line) Command(line); if (panelOwned && !stop.IsCancellationRequested) { Console.WriteLine("The control panel closed: stopping."); stop.Cancel(); } } catch (IOException) { } });
            else _ = Task.Run(() => { try { while (!stop.IsCancellationRequested && Console.ReadLine() is { } line) Command(line); } catch (IOException) { } });
            string? lastError = null;
            // A sign-in OBS refuses is not retried every 1.2 s for the whole show (OBS logs and announces each one):
            // the wait grows to a minute, as on the Mac. Save in the panel ("reload") tries again at once.
            int retryMs = RetryMs;
            string providerId = BridgeConfig.ResolveProviderId(cfg.MixStateDirectory);
            // A duck, a cut's owed transition and a part-thrown T-bar outlive a dropped connection.
            DeskActions.Memory? memory = null;
            // A part-thrown T-bar outlives this bridge too (a crash, or ended with the panel): the last bridge's journal is
            // read once and looked at on the first connection, for the same OBS only and only when recent (TbarJournal).
            var leftBehind = new LeftBehind { Entry = journalOn ? tbarJournal.Read() : null };
            // Console.WriteLine is queued for the whole run (ConsoleQueue), so the trace never holds up a request or a reply.
            Action<string>? traceLog = traceTransitions ? Console.WriteLine : null;
            while (!stop.IsCancellationRequested)
            {
                try
                {
                    // Transition events always: RunningTransitions needs them (and the trace, when it is on).
                    using var obs = await ObsConnection.Connect(cfg, stop.Token, transitionEvents: true, vendorEvents: true); lastError = null; retryMs = RetryMs;
                    var running = new RunningTransitions();
                    obs.TransitionEvent += running.OnEvent;
                    // The T-bar's route, its identity (the OBS this connection's journal entries and memory are for), the journal
                    // the last bridge left and the carried memory's filter, in that order (SetUpTbarAsync).
                    NativeTBar? helper = null;
                    TbarSetup tbar; DeskActions.Memory? carried;
                    try
                    {
                        (tbar, carried) = await SetUpTbarAsync(cfg, VendorTBar.Over(obs), () => obs.Disconnected.IsCompleted, stop.Token,
                            () => (helper ??= new NativeTBar(cfg.Port)).Identity(), tbarJournal, leftBehind, memory, obs.Call, Console.WriteLine,
                            TbarSignIn.DelayWhileConnected(obs.Disconnected, stop.Token));
                    }
                    catch { helper?.Dispose(); throw; }
                    memory = carried;
                    // The slider helper on today's path only; it starts at the first T-bar move.
                    using var native = tbar.Route == TbarRoute.Today ? helper ?? new NativeTBar(cfg.Port) : null;
                    // --trace-transitions: the desk's requests pass through the trace, which only reads and prints.
                    TransitionTrace? trace = traceLog != null ? new TransitionTrace(obs.Call, traceLog) : null;
                    Func<string, System.Text.Json.Nodes.JsonObject?, Task<System.Text.Json.Nodes.JsonObject>> rpc = obs.Call;
                    if (trace != null) { obs.TransitionEvent += trace.OnEvent; rpc = trace.Call; }
                    // The desk's requests and slider moves are counted (nothing else changes), so presence waits for quiet.
                    var traffic = new ObsTraffic();
                    rpc = traffic.Wrap(rpc);
                    // Presence (Midi Fadester's Fadester Desk dock): this connection's hellos, ended with the connection, and
                    // the moment Quit is asked for, before anything else of the stop.
                    // Its answers also feed the panel's Controller light (CONTROLLER-STATE lines), when the panel runs this bridge.
                    using var presence = PresenceSender.For(obs, traffic, report: panelOwned ? Console.WriteLine : null);
                    using var presenceOnStop = stop.Token.Register(presence.Dispose);
                    // This connection's gate and stop state (LeaveAsync, StopConnectionAsync): the gate closes once it is left,
                    // so nothing of this desk reaches OBS after, and on the way out in any case, also when the setup throws.
                    using var conn = new ConnectionStop();
                    using var vsMonitor = new VisualSidechainMonitor(obs.Call, panelOwned ? Console.WriteLine : null);
                    vsMonitor.Attach(obs);
                    // Midi Fadester's APC40 transport (Tempo, Nudge, Tap Tempo, Play) drives VJster through this OBS.
                    if (vjRemote is not null) obs.VendorEvent += vjRemote.OnVendorEvent;
                    Func<double, double, Task> slider = native is null
                        ? (_, _) => Task.FromException(new NativeRefusal(StudioFader.SliderUnreachable)) // never called on these routes
                        : traffic.Wrap(native.MoveAsync);
                    var desk = ConnectionDesk(cfg, rpc, slider, conn, memory, vsMonitor, Console.WriteLine,
                        (layer, scene, source) => ConsoleQueue.Marker(PanelLine.PickedLayer(layer, scene, source)), tbarNote,
                        tbar.Backend is { } backend ? traffic.Wrap(backend) : null, tbar.Identity, running); int mine = ++generation;
                    obs.InputVolumeChanged += desk.OnVolumeChanged;
                    obs.InputLevelChangedById += desk.OnMixInputLevelChanged;
                    // Presence sends nothing while a manual T-bar throw is open, so it can never end one.
                    traffic.IsThrowOpen = () => desk.TbarThrowOpen;
                    desk.StartMixMonitor();
                    var protocol = new MixProtocolServer(obs, desk, providerId: providerId);
                    // From the moment of a Quit, even while the loop is still inside an action: nothing new starts.
                    using var onStop = OnStop(stop.Token, conn, desk, protocol.StopTaking);
                    // From here on every way out leaves through StopConnectionAsync (the finally below), also a Quit while
                    // the resume of the last connection's sweep is still under way (agy QA round 3, finding 3).
                    try
                    {
                        Console.WriteLine($"Connected to OBS at {cfg.Host}:{cfg.Port}."); // the panel reads this line for its status line
                        await vsMonitor.StartAsync(stop.Token);
                        if (trace != null) await trace.StartAsync();
                        // Before any input is accepted: finish what the last connection left behind.
                        try { var said = await desk.ResumeAsync(); if (said.Length > 0) Console.WriteLine(said); }
                        catch (Exception e) when (!stop.IsCancellationRequested) { Console.WriteLine("After reconnecting: " + e.Message); }
                        finally { memory = desk.Leave(); } // what could not be finished now is tried again on the next connection
                        Volatile.Write(ref current, mine);
                        tbarMail.Fail(); // a trigger held across a reconnect must return to rest before it can throw on the new connection
                        // LT let go while OBS was away: its release runs now, after the duck it ends was carried over; not after a Quit.
                        if (!stop.IsCancellationRequested) await RunReleaseAsync(desk, obs);
                        // After what the last connection left behind is done: the first hello now, then every 5 s.
                        presence.Start();
                        using var wait = CancellationTokenSource.CreateLinkedTokenSource(stop.Token);
                        long lastHeldTurn = 0, ordinaryPressedAt = 0;
                        while (!stop.IsCancellationRequested && !obs.Disconnected.IsCompleted)
                        {
                            var readable = input.Reader.WaitToReadAsync(wait.Token).AsTask();
                            var completed = await Task.WhenAny(readable, obs.Disconnected, keys.Done);
                            if (completed == keys.Done) { await keys.Done; stop.Cancel(); break; }
                            if (completed != readable) { wait.Cancel(); break; }
                            if (!await readable) break;
                            if (!input.Reader.TryRead(out var ev)) continue;
                            if (ev.Action == "pad.tbar")
                            {
                                // Never stale: it carries no value of its own and reads the trigger's newest position.
                                var target = tbarMail.Take();
                                if (ev.Generation != mine || target is not double t || stop.IsCancellationRequested) continue;
                                try { var said = await desk.TbarTo(t); if (said.Length > 0) Console.WriteLine(said); }
                                catch (Exception e)
                                {
                                    tbarMail.Fail(); Console.WriteLine("Controller T-bar: " + e.Message);
                                    // The pad is disarmed, so its spring return will not cancel: leave nothing half thrown.
                                    try { await desk.CancelOwnedAsync(); } catch (Exception c) { Console.WriteLine("Could not cancel T-bar: " + c.Message); }
                                }
                                continue;
                            }
                            if (ev.Action == PadRelease)
                            {
                                // Never stale and never from the wrong connection: the release itself waits in its mailbox.
                                if (!stop.IsCancellationRequested) await RunReleaseAsync(desk, obs);
                                continue;
                            }
                            if (ev.Generation != mine) continue;
                            if (stop.IsCancellationRequested) break;
                            if (ev.Action == CutRecheck)
                            {
                                // Never stale: it was queued on purpose, 1.5 s after the cut.
                                try { var said = await desk.RecheckTransitionAsync(); if (said.Length > 0) Console.WriteLine(said); }
                                catch (Exception e) { Console.WriteLine("After the cut: " + e.Message); }
                                continue;
                            }
                            if (Stopwatch.GetElapsedTime(ev.Timestamp) > TimeSpan.FromMilliseconds(KeyGuards.IsTurnTick(ev.Action) ? 180 : 1500)) { Console.WriteLine("Discarded stale input: " + ActionNames.Of(ev.Action)); continue; }
                            if (KeyGuards.IsStrayFaderTick(ev.Action, lastHeldTurn, ev.Timestamp)) { Console.WriteLine("Ignored a T-bar tick right after a held Dial turn: was the button still held?"); continue; }
                            if (KeyGuards.IsHeldDialTurn(ev.Action)) lastHeldTurn = ev.Timestamp;
                            if (ev.Action == "bridge.reconnect") { Console.WriteLine("Reconnecting."); break; }
                            if (ev.Action == PadTake)
                            {
                                // When OBS would play a Fade, the pad pushes the T-bar while the take is held, end to end in
                                // the Fade's Duration, and reaching the end takes. Anything else is OBS's own take, all at
                                // once, so in easy mode one from rest waits for the full hold (the pad then sends TakeNow).
                                // With the T-bar already part-way it goes at once: it finishes the mix or says what is wrong.
                                bool slid = false;
                                try
                                {
                                    if (await desk.SlidePlan(ev.Timestamp) is { } slide)
                                    {
                                        tbarMail.Slide(slide.From, slide.Ms); slid = true;
                                        Console.WriteLine($"Controller: pushing the T-bar while the button is held ({slide.Ms} ms end to end){(slide.NoTempo ? " · NO TEMPO" : "")}");
                                    }
                                    else if (cfg.GamepadEasy && desk.TbarPosition == 0 && !desk.IsTakeArmed) { tbarMail.Ordinary(); slid = true; ordinaryPressedAt = ev.Timestamp; }
                                    else Say(await desk.Dispatch("take", ev.Timestamp));
                                }
                                catch (Exception e)
                                {
                                    Console.WriteLine(ActionNames.Of("take") + ": " + e.Message);
                                    // The press already stopped a slide or throw in progress: leave nothing half thrown.
                                    try { await desk.CancelOwnedAsync(); } catch (Exception c) { Console.WriteLine("Could not cancel T-bar: " + c.Message); }
                                }
                                if (!slid) tbarMail.Fail();
                                continue;
                            }
                            if (ev.Action == PadControls.TakeNow)
                            {
                                // Measured from the take's first moment, so a double press stays a double press.
                                try { Say(await desk.Dispatch("take", ordinaryPressedAt != 0 ? ordinaryPressedAt : ev.Timestamp)); }
                                catch (Exception e) { Console.WriteLine(ActionNames.Of("take") + ": " + e.Message); }
                                tbarMail.Fail();
                                continue;
                            }
                            try { Say(await desk.Dispatch(ev.Action, ev.Timestamp)); }
                            catch (Exception e) { Console.WriteLine(ActionNames.Of(ev.Action) + ": " + e.Message); }
                            // A take, cancel or dial move from any surface owns the T-bar now: a trigger held meanwhile
                            // must return to rest before it throws, or it would throw back towards the scene just taken.
                            // A Preview or anchor cue cancels a manual sweep first (DeskActions.Cue), so it disarms too.
                            if (PadControls.StopsThrow(ev.Action)) tbarMail.Fail();
                            if (ev.Action == "take.cut") RecheckAfterCut(mine);
                        }
                    }
                    finally
                    {
                        presence.Dispose(); // nothing more is said on this connection, also while it is being left
                        Volatile.Write(ref current, 0);
                        tbarMail.Fail();
                        await StopConnectionAsync(Task.CompletedTask, desk, protocol.StopTaking, () => protocol.DisposeAsync().AsTask(),
                            () => obs.Disconnected.IsCompleted, conn, Console.WriteLine);
                        memory = desk.Leave();
                    }
                }
                catch (OperationCanceledException) when (stop.IsCancellationRequested) { break; }
                // The panel reads "Offline:" for its status line, and shows its own text for an ObsSetupException's code.
                catch (Exception e)
                {
                    if (e.Message != lastError) { Console.WriteLine("Offline: " + e.Message); lastError = e.Message; }
                    int next = NextRetryMs(e, retryMs);
                    if (next > retryMs && retryMs == RetryMs) Console.WriteLine("Still trying: OBS is asked again after a longer pause each time, up to once a minute. Save in Setup tries at once.");
                    retryMs = next;
                }
                if (!stop.IsCancellationRequested)
                {
                    var again = retryNow.Task;
                    try { await Task.WhenAny(Task.Delay(retryMs, stop.Token), again); stop.Token.ThrowIfCancellationRequested(); }
                    catch (OperationCanceledException) { break; }
                    if (again.IsCompleted) { retryNow = new(TaskCreationOptions.RunContinuationsAsynchronously); retryMs = RetryMs; }
                }
            }
        }
        finally
        {
            stop.Cancel(); try { await keys.Done; } catch (Exception) { /* already reported through keys.Ready or the dispatch loop */ }
            try { await padTask; } catch (Exception e) when (e is not OperationCanceledException) { Console.WriteLine("Game controller stopped: " + e.Message); } catch (OperationCanceledException) { }
            vjInput.Writer.TryComplete();
            try { await vjTask; } catch (OperationCanceledException) { }
            if (vjster != null) await vjster.DisposeAsync();
            // The T-bar journal's last entries on the disk before the port's mutex goes and the next bridge may read it.
            try { await tbarJournal.Idle.WaitAsync(TimeSpan.FromSeconds(2)); } catch (TimeoutException) { }
        }
        Console.WriteLine("Bridge stopped.");
    }
}
