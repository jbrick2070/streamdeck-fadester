// SPDX-License-Identifier: GPL-2.0-or-later
using System.Text.Json.Nodes;

namespace Fadester.TourBox;

/** How this connection works OBS's T-bar (docs/TBAR-SAFETY-CONTRACT.md; the T-bar design v7, section 4.1). */
internal enum TbarRoute
{
    /** Today's path: the slider helper (FadesterNativeSlider, or the Mac's Accessibility helper) and obs-websocket. */
    Today,
    /** Midi Fadester 1.6.0 in OBS: only its three vendor requests (read, move, release). */
    MidiFadester,
    /** Midi Fadester in OBS did not answer as it should: no T-bar on this connection (a closed backend). */
    Off
}

/** One answer from Midi Fadester's T-bar requests (design section 2): the fence counter, the name of the throw it has
 *  open ("" for none), whether the transition on OBS's output 0 runs and how far, and for a read the slider's tick. */
internal sealed record TbarAnswer(long Epoch, string Throw, bool Active, double Cursor, int Tick)
{
    /** A throw is open: output 0's transition runs and has not reached its end (also one that started and reads 0). */
    public bool Open => Active && Cursor < 1;
}

/** Midi Fadester (or obs-websocket before it) wrote nothing: the request was refused, or never sent. */
internal sealed class TbarRefusal(string code, string message, int? actual = null, bool fromObsThread = false) : NativeRefusal(message)
{
    public string Code { get; } = code;
    public int? Actual { get; } = actual;
    /** Answered from OBS's thread (design section 2): a fenced read refused this way still proves the fence. */
    public bool FromObsThread { get; } = fromObsThread;
    /** "Not yours any more" (design 4.3): the slider is not where the app left it, or no throw of that name is open. */
    public bool NotYours => Code is "tbar_moved" or "tbar_no_throw";
}

/** A move or release that was started and may or may not have landed (design 4.3, "uncertain"). */
internal sealed class TbarUncertain(string message, Exception? cause = null) : InvalidOperationException(message, cause);

/**
 * The T-bar backend one connection's fader uses on the Midi Fadester route, or the closed one (design 6): read (with the
 * fence), move and release, each a call the connection's gates can wrap (Around). Positions are slider ticks, 0..1023.
 */
internal sealed record TbarBackend(TbarRoute Route,
    Func<bool, Task<TbarAnswer>> Read,
    Func<string, int, int, Task<int>> Move,
    Func<string, int, bool, Task<int>> Release)
{
    /** Every call a plain refusal, until the next connection (design 4.2, Closed). */
    internal static TbarBackend Closed { get; } = ClosedWith(VendorTBar.OffLine);
    /** Closed because this Companion has no T-bar helper and Midi Fadester in OBS cannot move the T-bar (the Mac App Store
     *  edition: TbarSignIn.WithoutHelper). The same plain refusal, with the sentence that says what to do. */
    internal static TbarBackend NoHelper { get; } = ClosedWith(VendorTBar.NoHelperLine);

    static TbarBackend ClosedWith(string line) => new(TbarRoute.Off,
        _ => Task.FromException<TbarAnswer>(new TbarRefusal("closed", line)),
        (_, _, _) => Task.FromException<int>(new TbarRefusal("closed", line)),
        (_, _, _) => Task.FromException<int>(new TbarRefusal("closed", line)));

    /** The same backend with every read through read and every move and release through write (a gate, a counter). */
    internal TbarBackend Around(Func<Func<Task<TbarAnswer>>, Task<TbarAnswer>> read, Func<Func<Task<int>>, Task<int>> write)
    {
        var inner = this;
        return this with
        {
            Read = fence => read(() => inner.Read(fence)),
            Move = (name, from, to) => write(() => inner.Move(name, from, to)),
            Release = (name, from, take) => write(() => inner.Release(name, from, take))
        };
    }
}

/**
 * Midi Fadester's three T-bar requests over one OBS connection (design sections 2, 4 and 6): CallVendorRequest through
 * ObsConnection.CallKeepingConnection with no hold (holdOpen: null), so the send lock is waited for at most 250 ms (not sent:
 * a refusal) and the write for 1000 ms (then the connection is closed), and an answer that does not come in time keeps the
 * connection: 700 ms for a move or a release, 1000 ms for a read or the hello. One call at a time.
 *
 * The backend's state (design 4.2): the epoch of its own latest read, which every move and release carries; Uncertain after a
 * move or release that may have landed, when the next thing sent is a fenced read and nothing else goes until one is answered
 * from OBS's thread; and after tbar_stale a read before the next write. A read that fails is a refusal and never sets Uncertain.
 */
internal sealed class VendorTBar
{
    /** The one constant that turns the route off (design 4.1): false, and every connection takes today's path. */
    internal static readonly bool RouteOn = true;
    internal const string VendorName = "midi-fadester";
    internal const int MoveWaitMs = 700, ReadWaitMs = 1000, HelloWaitMs = 1000;
    /** Said when this connection's T-bar is off (design 7). */
    internal const string OffLine = "Midi Fadester in OBS did not answer, so the T-bar is off until the next connection. Fade and Cut work.";
    /** Said when this Companion has no T-bar helper (the Mac App Store edition) and Midi Fadester in OBS cannot move the T-bar. */
    internal const string NoHelperLine = "This Fadester Companion moves the T-bar only through Midi Fadester in OBS: install or update it from the Fadester Suite. Fade and Cut work.";
    /** Said once per connection: which way the T-bar goes (design 7). */
    internal const string ViaMidiFadester = "through Midi Fadester in OBS.";
    internal const string ViaHelper = "through the T-bar helper.";
    /** Said once when what the last connection owed (a transition to put back, Studio Mode) is dropped for an OBS that may not be
     *  the same one. */
    internal const string CheckObsLine = "Check the scene transition and Studio Mode in OBS: Fadester Companion does not put them back on this connection.";

    /** requestType, requestData, how long the answer is waited for: Midi Fadester's own reply (the inner responseData). */
    readonly Func<string, JsonObject, int, Task<JsonObject>> call;
    readonly SemaphoreSlim one = new(1);
    long epoch;
    bool uncertain, stale;

    internal VendorTBar(Func<string, JsonObject, int, Task<JsonObject>> call) { this.call = call; }

    /** Over a real connection: obs-websocket's CallVendorRequest, Midi Fadester's reply unwrapped. */
    internal static VendorTBar Over(ObsConnection obs) => new(async (type, data, ms) =>
    {
        var envelope = new JsonObject { ["vendorName"] = VendorName, ["requestType"] = type, ["requestData"] = data };
        var reply = await obs.CallKeepingConnection("CallVendorRequest", envelope, ms, holdOpen: null);
        return reply["responseData"] as JsonObject ?? new JsonObject();
    });

    /** The backend's own state, for the self-tests. */
    internal bool Uncertain => Volatile.Read(ref uncertain);
    internal long Epoch => Interlocked.Read(ref epoch);

    /** This connection's backend on the Midi Fadester route. */
    internal TbarBackend Backend() => new(TbarRoute.MidiFadester, ReadAsync, MoveAsync, ReleaseAsync);

    /** The eleven "nothing was written" codes (design 4.3); obs-websocket's own "no such vendor / request" is told apart below. */
    static readonly HashSet<string> NotWritten = ["tbar_moved", "tbar_no_throw", "tbar_no_studio_mode", "tbar_no_slider", "tbar_busy",
        "tbar_no_start", "tbar_stale", "tbar_timeout", "shutting_down", "missing_parameter", "invalid_parameter"];
    /** Answered from OBS's thread (design section 2): a fenced read with one of these proves the fence. */
    static readonly HashSet<string> FromObsThread = ["tbar_moved", "tbar_no_throw", "tbar_no_studio_mode", "tbar_no_slider", "tbar_busy", "tbar_no_start"];

    /** obs-websocket says it has no such vendor or request (Midi Fadester missing, or older than 1.6.0): CallVendorRequest
     *  answers 600 (ResourceNotFound) for both, "No vendor was found by that name." or "No request was found by that name.".
     *  Any other code (604 InvalidResourceState included) is not that answer. */
    internal static bool NoSuchVendor(Exception e) => e is ObsError { Code: 600 };

    /** The words for a refusal: the lines the Companion already says (design 7: everything else uses existing lines). */
    static string Words(string code, int? actual) => code switch
    {
        "tbar_moved" => actual is int at ? $"T-bar moved; actual {at}" : "T-bar moved",
        "tbar_no_throw" => StudioFader.LeftPartWay,
        "tbar_no_studio_mode" => "Enable Studio Mode in OBS before using Preview or the T-bar.",
        "tbar_no_slider" => "Cannot find the T-bar in OBS. Keep the main OBS window open, with Studio Mode on and the T-bar visible.",
        "tbar_busy" => "OBS already has a transition in progress. If the T-bar is stuck part-way, press Cancel.",
        "tbar_no_start" => "Choose a different Preview scene first.",
        _ => StudioFader.SliderUnreachable
    };
    internal const string NotConfirmed = "OBS did not confirm the new slider position.";

    /** A JSON number, read from the wire (a JsonElement) or built in code (an int, a long, a double). */
    static double? Number(JsonNode? node)
    {
        if (node is not JsonValue v) return null;
        if (v.TryGetValue<double>(out double d)) return d;
        if (v.TryGetValue<int>(out int i)) return i;
        if (v.TryGetValue<long>(out long l)) return l;
        return null;
    }
    /** A whole number: an integer, or a finite double with no fraction (design 2). */
    static long? WholeLong(JsonNode? node)
    {
        if (node is JsonValue v && v.TryGetValue<long>(out long l)) return l;
        return Number(node) is double d && double.IsFinite(d) && d == Math.Floor(d) && Math.Abs(d) < 9e15 ? (long)d : null;
    }
    static int? Whole(JsonNode? node) => WholeLong(node) is long l && l is >= int.MinValue and <= int.MaxValue ? (int)l : null;
    static bool? Flag(JsonNode? node) => node is JsonValue v && v.TryGetValue<bool>(out bool b) ? b : null;
    static string? Text(JsonNode? node) => node is JsonValue v && v.TryGetValue<string>(out var s) ? s : null;

    /** An ok answer read whole (design 2: epoch, throw, active, cursor 0..1 and the slider's tick 0..1023), or null when a
     *  field is missing or odd: never proof of anything (Codex review r1, findings 2 and 3; agy r1, finding 5). */
    static TbarAnswer? Answer(JsonObject r)
    {
        if (WholeLong(r["epoch"]) is not long e || e < 0 || Text(r["throw"]) is not { Length: <= 64 } name || Flag(r["active"]) is not bool active ||
            Number(r["cursor"]) is not double cursor || !double.IsFinite(cursor) || cursor is < 0 or > 1 ||
            Whole(r["tick"]) is not int tick || tick is < 0 or > StudioFader.SliderMax ||
            (r.ContainsKey("max") && Whole(r["max"]) != StudioFader.SliderMax)) return null;
        return new(e, name, active, cursor, tick);
    }

    // ---- The hello (design 4.1) -----------------------------------------------------------------------------------------

    internal enum Hello { MidiFadester, Today, Off, NotReady, Silent }

    /** One presence hello and what its outcome says (the table in 4.1). Throws when the connection is gone or the app stops:
     *  no decision. */
    internal async Task<(Hello Outcome, string Instance)> HelloAsync(Func<bool> gone, CancellationToken stop)
    {
        var data = PresenceSender.Request(PresenceSender.CompanionVersion)["requestData"]!.DeepClone().AsObject();
        JsonObject reply;
        try { reply = await call(PresenceSender.RequestType, data, HelloWaitMs); }
        catch (Exception e) when (!gone() && !stop.IsCancellationRequested && e is not OperationCanceledException)
        {
            if (NoSuchVendor(e)) return (Hello.Today, "");
            if (e is ObsError { Code: 207 }) return (Hello.NotReady, "");
            // No answer in time, or never sent at all (the connection busy writing): says nothing about Midi Fadester, so the
            // hello is asked again, as for one with no answer.
            if (e is IOException) return (Hello.Silent, "");
            return (Hello.Off, "");
        }
        stop.ThrowIfCancellationRequested();
        if (Flag(reply["ok"]) != true) return (Hello.Off, "");
        // No tbar field at all (1.5.2): today's path. A field present but not valid, null included: the T-bar off.
        if (!reply.ContainsKey("tbar")) return (Hello.Today, "");
        if (Whole(reply["tbar"]) is not int tbar || tbar < 1) return (Hello.Off, "");
        if (Text(reply["instance"]) is not { Length: > 0 and <= 64 } instance) return (Hello.Off, "");
        return (Hello.MidiFadester, instance);
    }

    // ---- Reads, moves, releases (design 2, 4.2, 4.3) ---------------------------------------------------------------------

    /** A fenced read: true when answered from OBS's thread (ok, or a refusal from there), which proves no earlier move or
     *  release can still act (design 3.2). Under the call lock. */
    async Task<bool> FenceCoreAsync() => await FenceOutcomeCoreAsync() == FenceOutcome.Answered;

    internal enum FenceOutcome { Answered, Unanswered, Busy, NoSuchRequest }

    /** A fenced read and what came of it: answered from OBS's thread, busy at Midi Fadester's door (tbar_timeout while OBS's
     *  UI thread is loading), not answered (lost, shutting_down or unclear), or obs-websocket says Midi Fadester has no such
     *  request (nothing of it can be waiting to act). */
    async Task<FenceOutcome> FenceOutcomeCoreAsync()
    {
        JsonObject r;
        try { r = await call("tbar_read", new JsonObject { ["fence"] = true }, ReadWaitMs); }
        catch (Exception e) when (e is not OperationCanceledException) { return NoSuchVendor(e) ? FenceOutcome.NoSuchRequest : FenceOutcome.Unanswered; }
        bool proven;
        if (Flag(r["ok"]) == true) proven = Answer(r) != null;
        else proven = Text(r["error_code"]) is { } code && FromObsThread.Contains(code) && WholeLong(r["epoch"]) is >= 0;
        if (!proven) return Flag(r["ok"]) != true && Text(r["error_code"]) == "tbar_timeout" ? FenceOutcome.Busy : FenceOutcome.Unanswered;
        Interlocked.Exchange(ref epoch, WholeLong(r["epoch"])!.Value);
        uncertain = false; stale = false;
        return FenceOutcome.Answered;
    }

    /** The sign-in fence (design 4.1): a fenced read answered from OBS's thread. */
    internal async Task<bool> FenceAsync() => await FenceOutcomeAsync() == FenceOutcome.Answered;

    internal async Task<FenceOutcome> FenceOutcomeAsync()
    {
        await one.WaitAsync();
        try { return await FenceOutcomeCoreAsync(); }
        finally { one.Release(); }
    }

    async Task<TbarAnswer> ReadAsync(bool fence)
    {
        await one.WaitAsync();
        try { return await ReadCoreAsync(fence); }
        finally { one.Release(); }
    }

    /** One read, under the call lock: a refusal (with its own words) when it fails or is odd; never sets Uncertain. */
    async Task<TbarAnswer> ReadCoreAsync(bool fence)
    {
        // While Uncertain every read is a fenced one: nothing else goes until one is answered from OBS's thread.
        bool fenced = fence || uncertain;
        JsonObject r;
        try { r = await call("tbar_read", fenced ? new JsonObject { ["fence"] = true } : new JsonObject(), ReadWaitMs); }
        catch (Exception e) when (e is not OperationCanceledException) { throw new TbarRefusal("read", StudioFader.SliderUnreachable); }
        if (Flag(r["ok"]) == true && Answer(r) is { } a)
        {
            Interlocked.Exchange(ref epoch, a.Epoch);
            stale = false;
            if (fenced) uncertain = false;
            return a;
        }
        string code = Text(r["error_code"]) ?? "odd";
        bool there = FromObsThread.Contains(code);
        if (there && WholeLong(r["epoch"]) is long e2)
        {
            Interlocked.Exchange(ref epoch, e2);
            stale = false;
            if (fenced) uncertain = false;
        }
        throw new TbarRefusal(code, Words(code, Whole(r["actual"])), Whole(r["actual"]), there);
    }

    /** Before a move or a release: a fenced read while Uncertain, a plain one after tbar_stale (design 4.2, 4.3). */
    async Task ReadyAsync()
    {
        if (uncertain)
        {
            if (!await FenceCoreAsync()) throw new TbarRefusal("unproven", StudioFader.SliderUnreachable);
            return;
        }
        if (stale) await ReadCoreAsync(fence: false);
    }

    async Task<int> MoveAsync(string name, int from, int to)
    {
        if (name.Length is 0 or > 64 || from is < 0 or > StudioFader.SliderMax || to is < 1 or > StudioFader.SliderMax || from == to)
            throw new ArgumentOutOfRangeException(nameof(to), "Not a T-bar move.");
        return await WriteAsync("tbar_move", name, from, new JsonObject { ["to"] = to }, to, closes: false);
    }

    async Task<int> ReleaseAsync(string name, int from, bool take)
    {
        if (name.Length is 0 or > 64 || from is < 1 or > StudioFader.SliderMax) throw new ArgumentOutOfRangeException(nameof(from), "Not a T-bar release.");
        // OBS parks its slider at 0 inside the release (TBarReleased): that is the tick the answer carries.
        return await WriteAsync("tbar_release", name, from, new JsonObject { ["end"] = take ? "take" : "cancel" }, 0, closes: true);
    }

    /// <param name="closes">A release: its answer must name a throw other than this one (this one is closed); a move's must
    /// name this one (Codex final review, finding 3).</param>
    async Task<int> WriteAsync(string type, string name, int from, JsonObject extra, int expected, bool closes)
    {
        await one.WaitAsync();
        try
        {
            await ReadyAsync();
            var data = new JsonObject { ["epoch"] = Interlocked.Read(ref epoch), ["throw"] = name, ["from"] = from };
            foreach (var (key, value) in extra) data[key] = value?.DeepClone();
            JsonObject r;
            try { r = await call(type, data, MoveWaitMs); }
            // Provably never sent (the send lock busy, the connection closed first), or obs-websocket has no such vendor or
            // request: nothing was written. Anything else (no answer, a stalled write that closed the connection): uncertain.
            catch (Exception e) when (ObsCall.WasNotSent(e) || NoSuchVendor(e)) { throw new TbarRefusal("not_sent", StudioFader.SliderUnreachable); }
            catch (Exception e) when (e is not OperationCanceledException) { uncertain = true; throw new TbarUncertain(NotConfirmed, e); }
            catch (OperationCanceledException) { uncertain = true; throw; }
            if (Flag(r["ok"]) == true)
            {
                // Every answer carries the epoch, the throw and output 0's state; the tick is what the job left the slider on. An
                // answer missing any of them is no confirmation: uncertain, and the next thing sent is a fenced read. So is one
                // whose throw is not what the write left: a move's own name, after a release any name but this one (Codex final
                // review, finding 3).
                if (Answer(r) is { } a && a.Tick == expected && (closes ? a.Throw != name : a.Throw == name)) return expected;
                uncertain = true;
                throw new TbarUncertain(NotConfirmed);
            }
            string code = Text(r["error_code"]) ?? "";
            if (!NotWritten.Contains(code)) { uncertain = true; throw new TbarUncertain(NotConfirmed); } // tbar_unconfirmed, an odd reply
            if (code == "tbar_stale") stale = true; // the next write reads again first, in a later action
            int? actual = Whole(r["actual"]);
            throw new TbarRefusal(code, Words(code, actual), actual, FromObsThread.Contains(code));
        }
        finally { one.Release(); }
    }
}

/** The sign-in on one connection (design 4.1, 6): the hello, asked again while OBS is still loading, and the fence. */
internal static class TbarSignIn
{
    /** The waits before each hello asked again while OBS answers "still loading" (207): five, then the connection fails. */
    internal static readonly int[] NotReadyWaitsMs = [200, 400, 800, 1600, 2000];
    /** The waits between sign-in fences when Midi Fadester is loaded (presence answered) but OBS's UI thread is still busy
     *  loading scenes/docks (tbar_timeout at Midi Fadester's 150 ms door): ~6.3 s nominal across 7 attempts (5.25 s sleeps). */
    internal static readonly int[] FenceBusyWaitsMs = [250, 500, 750, 1000, 1250, 1500];
    internal const int SilentTries = 3, FenceTries = 3;
    /** Hand tests only (design 4.1): signs in and fences, then takes today's path. */
    internal const string RouteVariable = "FADESTER_TBAR_ROUTE";

    /** The wait between the off route's fences asked again in the background (FenceUntilAnsweredAsync). */
    internal const int OffFenceRetryMs = 1000;

    /// <param name="FenceAgain">The T-bar is off and no fence of this connection was answered from OBS's thread: an earlier
    /// connection's write may still be on its way, so the caller keeps fencing in the background (FenceUntilAnsweredAsync).</param>
    /// <param name="NoHelper">Off because this Companion has no T-bar helper (WithoutHelper), not because Midi Fadester failed.</param>
    internal sealed record Decision(TbarRoute Route, string Instance, bool FenceAgain = false, bool NoHelper = false);

    /**
     * A Companion without the T-bar helper (the Mac App Store edition: no Accessibility in the App Sandbox) cannot take
     * today's path, so that decision becomes the T-bar off. Today means obs-websocket said Midi Fadester or its T-bar
     * requests are not there (the same evidence as NoSuchRequest), so no earlier write of Midi Fadester's can still land:
     * nothing is fenced again. Every other decision stands as it is.
     */
    internal static Decision WithoutHelper(Decision decision) =>
        decision.Route == TbarRoute.Today ? new(TbarRoute.Off, "", FenceAgain: false, NoHelper: true) : decision;

    /**
     * Which way this connection's T-bar goes. Throws (no decision, nothing else touched) when the connection is gone, the app
     * is stopping, or OBS is still loading after five more hellos. On the Midi Fadester route the decision stands only after
     * the sign-in fence; three fences not answered from OBS's thread turn the T-bar off for this connection.
     */
    internal static async Task<Decision> DecideAsync(VendorTBar vendor, Func<bool> gone, CancellationToken stop,
        Func<int, Task>? delay = null, string? routeOverride = null)
    {
        delay ??= ms => Task.Delay(ms, stop);
        routeOverride ??= Environment.GetEnvironmentVariable(RouteVariable);
        if (!VendorTBar.RouteOn) return new(TbarRoute.Today, "");
        int notReady = 0, silent = 0;
        string instance;
        while (true)
        {
            stop.ThrowIfCancellationRequested();
            var (outcome, named) = await vendor.HelloAsync(gone, stop);
            if (outcome == VendorTBar.Hello.NotReady)
            {
                if (notReady == NotReadyWaitsMs.Length) throw new IOException("OBS is still loading; the T-bar route is asked again on the next connection.");
                await delay(NotReadyWaitsMs[notReady++]);
                continue;
            }
            if (outcome == VendorTBar.Hello.Silent && ++silent < SilentTries) continue;
            if (outcome == VendorTBar.Hello.Today) return new(TbarRoute.Today, "");
            if (outcome != VendorTBar.Hello.MidiFadester)
            {
                // The T-bar off (Codex final review, finding 2; as the Stream Deck plugin): nothing of the T-bar is sent on this
                // connection except fences. One when Midi Fadester gave no answer at all, up to three when it answered something
                // unclear; none answered from OBS's thread: asked again in the background (FenceAgain). The route stays off.
                var fenced = await FenceTimesAsync(vendor, gone, stop, outcome == VendorTBar.Hello.Silent ? 1 : FenceTries, delay, allowBusyBackoff: false);
                return new(TbarRoute.Off, "", fenced != VendorTBar.FenceOutcome.Answered && fenced != VendorTBar.FenceOutcome.NoSuchRequest);
            }
            instance = named;
            break;
        }
        var signIn = await FenceTimesAsync(vendor, gone, stop, FenceTries, delay, allowBusyBackoff: true);
        if (signIn == VendorTBar.FenceOutcome.Answered) return Decided(TbarRoute.MidiFadester, instance, routeOverride);
        return new(TbarRoute.Off, "", signIn != VendorTBar.FenceOutcome.NoSuchRequest);
    }

    /** Delay helper that wakes immediately on either stop cancellation or OBS socket disconnect. */
    internal static Func<int, Task> DelayWhileConnected(Task disconnected, CancellationToken stop) => async ms =>
    {
        stop.ThrowIfCancellationRequested();
        if (disconnected.IsCompleted) return;
        using var wake = CancellationTokenSource.CreateLinkedTokenSource(stop);
        _ = disconnected.ContinueWith(_ => { try { wake.Cancel(); } catch (ObjectDisposedException) { } },
            CancellationToken.None, TaskContinuationOptions.ExecuteSynchronously, TaskScheduler.Default);
        try { await Task.Delay(ms, wake.Token); }
        catch (OperationCanceledException) when (!stop.IsCancellationRequested && disconnected.IsCompleted) { }
    };

    /** Sign-in fences until one is answered from OBS's thread or obs-websocket says there is no such request. When Midi
     *  Fadester's hello already succeeded and every failure so far is tbar_timeout (OBS's UI thread busy during startup),
     *  backs off across FenceBusyWaitsMs before giving up; once any non-busy failure occurs, backoff stops and attempts
     *  drop back to the tries cap (stopping immediately if at least tries attempts have already run).
     *  Throws when the connection is gone or the app stops: no decision. */
    static async Task<VendorTBar.FenceOutcome> FenceTimesAsync(VendorTBar vendor, Func<bool> gone, CancellationToken stop, int tries,
        Func<int, Task> delay, bool allowBusyBackoff)
    {
        var outcome = VendorTBar.FenceOutcome.Unanswered;
        bool allBusy = true;
        int attempts = 0;
        while (true)
        {
            stop.ThrowIfCancellationRequested();
            if (gone()) throw new IOException("OBS disconnected.");
            outcome = await vendor.FenceOutcomeAsync();
            stop.ThrowIfCancellationRequested();
            if (gone()) throw new IOException("OBS disconnected.");
            if (outcome is VendorTBar.FenceOutcome.Answered or VendorTBar.FenceOutcome.NoSuchRequest) return outcome;
            attempts++;
            if (outcome != VendorTBar.FenceOutcome.Busy) allBusy = false;
            int maxAttempts = allowBusyBackoff && allBusy ? Math.Max(tries, FenceBusyWaitsMs.Length + 1) : tries;
            if (attempts >= maxAttempts) return outcome;
            if (allowBusyBackoff && allBusy)
            {
                await delay(FenceBusyWaitsMs[Math.Min(attempts - 1, FenceBusyWaitsMs.Length - 1)]);
                stop.ThrowIfCancellationRequested();
                if (gone()) throw new IOException("OBS disconnected.");
            }
        }
    }

    /**
     * The T-bar off with no fence answered (Decision.FenceAgain; Codex final review, finding 2): a fence once a second, in the
     * background, until one is answered from OBS's thread, obs-websocket says there is no such request, the connection is
     * gone or the app stops. Nothing else of the T-bar is sent, and the route stays off either way. Never throws; true when a
     * fence was answered.
     */
    internal static async Task<bool> FenceUntilAnsweredAsync(VendorTBar vendor, Func<bool> gone, CancellationToken stop, Func<int, Task>? delay = null)
    {
        delay ??= ms => Task.Delay(ms, stop);
        try
        {
            while (true)
            {
                await delay(OffFenceRetryMs);
                if (gone() || stop.IsCancellationRequested) return false;
                switch (await vendor.FenceOutcomeAsync())
                {
                    case VendorTBar.FenceOutcome.Answered: return true;
                    case VendorTBar.FenceOutcome.NoSuchRequest: return false;
                }
            }
        }
        catch (Exception) { return false; } // stopping, or a connection that went away under the call
    }

    /** The hand-test override takes today's path only after a proven sign-in fence; a hello or fence that failed keeps the
     *  T-bar off, so no late request of Midi Fadester's can meet the helper's writes (Codex review r1, finding 1). */
    static Decision Decided(TbarRoute route, string instance, string? routeOverride) =>
        route == TbarRoute.MidiFadester && string.Equals(routeOverride, "accessibility", StringComparison.OrdinalIgnoreCase) ? new(TbarRoute.Today, "") : new(route, instance);

    /** The OBS a connection's T-bar memory belongs to (design 6): host:port/mf:instance on the Midi Fadester route,
     *  host:port/pid@start on today's path (empty when the process cannot be told), empty when the T-bar is off. */
    internal static string Identity(TbarRoute route, string host, int port, string instance, string process) => route switch
    {
        TbarRoute.MidiFadester when instance.Length > 0 => $"{host}:{port}/mf:{instance}",
        TbarRoute.Today when process.Length > 0 => $"{host}:{port}/{process}",
        _ => ""
    };

    /** The line said once per connection that names the route (design 7). */
    internal static string RouteLine(TbarRoute route) => route switch
    {
        TbarRoute.MidiFadester => VendorTBar.ViaMidiFadester,
        TbarRoute.Today => VendorTBar.ViaHelper,
        _ => VendorTBar.OffLine
    };

    /**
     * The carried memory's filter (design 6), before the next connection's desk: a memory from the same OBS (both identities
     * known and equal) is kept whole. Otherwise no transition is owed, no Studio Mode, and a throw it held is dropped, left to
     * the operator and said once; the duck and the journal's open mark are kept.
     */
    /// <param name="endpoint">host:port of this connection, stamped on the memory.</param>
    internal static DeskActions.Memory? ForObs(DeskActions.Memory? memory, string obs, Action<string> say, string endpoint = "")
    {
        if (memory is null) return null;
        var f = memory.Fader;
        if (f.Obs.Length > 0 && obs.Length > 0 && f.Obs == obs) return memory;
        bool heldThrow = f.Sweep != null || f.Held != null;
        // Fail closed (the coordinator's decision on Codex r2, finding 8): with either identity not known, nothing owed is put back
        // (it could change a different OBS on the same host and port); the operator is asked to check, once.
        bool owedDebt = f.Owed != null || f.StudioOwedAt != 0;
        var kept = new StudioFader.Memory
        {
            Endpoint = endpoint.Length > 0 ? endpoint : f.Endpoint,
            LeftToOperator = f.LeftToOperator || heldThrow,
            Direction = f.Direction,
            TakeAt = f.TakeAt,
            JournalOpen = f.JournalOpen,
            Obs = obs
        };
        if (heldThrow) say("T-bar: " + StudioFader.LeftPartWay);
        if (owedDebt) say("T-bar: " + VendorTBar.CheckObsLine);
        return memory with { Fader = kept };
    }
}

/**
 * The transitions OBS says are running (obs-websocket's SceneTransitionStarted until SceneTransitionEnded, after the audio
 * tail), for the routes where the cursor comes from obs-websocket: it is the selected transition's, so while a scene's own
 * transition runs on OBS's output 0 it reads idle. A throw or a take does not start while a transition other than the selected
 * one runs. An end is taken only from evidence, never from time (Codex review r1 and r2, finding 5): the transition's own
 * end; a later start (in Studio Mode OBS starts no transition while another is still running); or the fader's own throw on it
 * ending (Forget). Until it has seen any start since the connection (SeenSinceConnect), the fader also asks OBS whether Program
 * has a transition of its own (StudioFader.RequireIdleAsync). One per connection.
 */
internal sealed class RunningTransitions
{
    readonly Dictionary<string, long> started = [];   // name: the count of its start
    readonly List<Claim> claims = [];                 // throws waiting for their own start
    long sequence;
    bool seen;

    /** A throw's claim on its own start: made when the throw begins, given the exact count of the first start of its transition
     *  that OBS reports after that (Seq), then never changed. Forget goes by that exact count only (Codex review r4, r5). */
    internal sealed class Claim(RunningTransitions watch, string name)
    {
        public RunningTransitions Watch { get; } = watch;
        public string Name { get; } = name;
        public long? Seq { get; set; }
    }

    /** A throw on this transition begins now: its own start is the next one of that name OBS reports. A new throw's claim
     *  replaces any earlier claim still waiting on that name (a throw that never opened): only the newest throw can be given
     *  a start (Codex review r6). */
    public Claim ClaimNext(string name)
    {
        var claim = new Claim(this, name);
        lock (started)
        {
            claims.RemoveAll(c => c.Name == name);
            claims.Add(claim);
            if (claims.Count > 32) claims.RemoveAt(0);
        }
        return claim;
    }

    /** A throw that never opened gives up its claim: nothing is forgotten, a later start is never given to it. */
    public void Release(Claim claim) { lock (started) claims.Remove(claim); }

    public void OnEvent(string kind, string name)
    {
        lock (started)
        {
            if (kind == "SceneTransitionStarted")
            {
                // A new start proves the earlier ones stopped: OBS does not start a transition over one still running.
                started.Clear();
                started[name] = ++sequence;
                // The throw waiting on this name (only ever the newest) gets it, at the moment it arrives.
                int waiting = claims.FindIndex(c => c.Name == name);
                if (waiting >= 0) { claims[waiting].Seq = sequence; claims.RemoveAt(waiting); }
                seen = true;
            }
            else if (kind == "SceneTransitionEnded") { started.Remove(name); seen = true; }
        }
    }

    public IReadOnlyCollection<string> Names() { lock (started) return [.. started.Keys]; }

    /** OBS's events have shown a transition since this connection began. */
    public bool SeenSinceConnect { get { lock (started) return seen; } }

    /** How many starts have been seen. */
    public long Sequence { get { lock (started) return sequence; } }

    /** The fader's own throw has ended: its own start is forgotten, by its exact count and only while it is the one listed. A
     *  claim that never got its start forgets nothing (and stops waiting); any other start of that name stays. */
    public void Forget(Claim claim)
    {
        lock (started)
        {
            claims.Remove(claim);
            if (claim.Seq is long own && started.TryGetValue(claim.Name, out long listed) && listed == own) started.Remove(claim.Name);
        }
    }
}
