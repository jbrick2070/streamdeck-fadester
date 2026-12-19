// SPDX-License-Identifier: GPL-2.0-or-later
using System.Diagnostics;
using System.Text.Json.Nodes;
using System.Threading.Channels;

namespace Fadester.TourBox;

/**
 * The desk's own traffic to OBS (its requests and native T-bar moves): the presence hello prefers a moment when none is
 * under way and none ended in the last QuietMs, so it does not sit between two writes of a throw
 * (docs/TBAR-SAFETY-CONTRACT.md). Counting is all it does: a request or a move passes through unchanged, in the same
 * order, with no wait added.
 */
internal sealed class ObsTraffic(Func<long>? clock = null)
{
    internal const int QuietMs = 150;
    readonly Func<long> now = clock ?? Stopwatch.GetTimestamp;
    int inFlight;
    long lastEnd;

    /** A desk request or move is under way now. */
    public bool InFlight => Volatile.Read(ref inFlight) > 0;

    /** Whether a manual T-bar throw is open now, as the desk's fader says (set once the desk exists). Presence sends
     *  nothing while one is, and a hello already being written is never cut short then (codexfix review round 1, 4). */
    public Func<bool>? IsThrowOpen { get; set; }

    /** A manual T-bar throw is open (a question that fails counts as open: presence then waits). */
    public bool ThrowOpen
    {
        get
        {
            var ask = IsThrowOpen;
            if (ask is null) return false;
            try { return ask(); } catch (Exception) { return true; }
        }
    }

    /** Under way now, or one ended less than QuietMs ago. */
    public bool Busy =>
        InFlight || (Interlocked.Read(ref lastEnd) is long end && end != 0 && (now() - end) * 1000.0 / Stopwatch.Frequency < QuietMs);

    public Func<string, JsonObject?, Task<JsonObject>> Wrap(Func<string, JsonObject?, Task<JsonObject>> rpc) =>
        (name, data) => Track(() => rpc(name, data));

    public Func<double, double, Task> Wrap(Func<double, double, Task> move) =>
        (from, to) => Track(async () => { await move(from, to); return 0; });

    /** Midi Fadester's T-bar requests (VendorTBar), counted as the desk's own traffic. */
    public TbarBackend Wrap(TbarBackend tbar) => tbar.Around(read => Track(read), write => Track(write));

    async Task<T> Track<T>(Func<Task<T>> work)
    {
        Interlocked.Increment(ref inFlight);
        try { return await work(); }
        finally
        {
            Interlocked.Exchange(ref lastEnd, now());
            Interlocked.Decrement(ref inFlight);
        }
    }
}

/**
 * Presence (Midi Fadester docs/SCRIPTING.md, "Presence"): while this connection to OBS is up, Fadester Companion tells
 * Midi Fadester every 5 s that it is there, so the Fadester Desk dock says "Fadester Companion connected" and does not
 * warn about a missing MIDI controller. One sender per connection: started once it is ready, disposed when it ends or
 * on Quit (a reconnect makes a new one with the new connection). Quiet: the reply is not read, a failed answer is
 * ignored without a line and never retried sooner, and after obs-websocket's "no such vendor / request" (600, 604:
 * Midi Fadester missing, or 1.5.1 and older) the next hello waits a minute (the next connection starts afresh).
 *
 * Cadence: each hello is due IntervalMs after the previous one STARTED, however long that one took to answer (an
 * unanswered one is given up after AnswerWaitMs, which is less). The lowest priority on the socket: from the due
 * moment the hello waits, in BusyStepMs steps, for a quiet gap in the desk's traffic (ObsTraffic.Busy); audio and mixer
 * ramps step every 30-35 ms and leave no such gap, so after MaxQuietWaitMs it takes the first step with no desk request
 * under way, and at HardWaitMs it goes in any case. A hello is one independent frame, written whole between the desk's
 * own (ObsConnection), so it cannot reorder or change them.
 *
 * TTL: the hello declares 20 s while one is due every 5 s. Two hellos in a row may go unanswered: the starts are at
 * most IntervalMs + HardWaitMs = 6 s apart, so the third after the last one heard starts within 18 s, plus at most
 * ObsConnection.SendWaitMs to start its write and ObsConnection.WriteWaitMs to finish it (a write that takes longer
 * closes the connection, and the next connection starts afresh): inside the 20 s, and the dock keeps the line.
 *
 * Never during a manual T-bar throw (ObsTraffic.ThrowOpen): no hello starts while one is open, so presence can never
 * end a throw (a stalled hello closes the connection only outside a throw; codexfix review round 1, finding 4). The
 * 20 s span a fade; a throw held open longer lets the dock's line lapse until it closes, and the next hello then goes
 * at once.
 */
internal sealed class PresenceSender : IDisposable
{
    internal const string VendorName = "midi-fadester";
    internal const string RequestType = "presence";
    internal const string App = "companion";
    internal const int TtlMs = 20_000;
    internal const int IntervalMs = 5_000;
    internal const int MissingBackoffMs = 60_000;
    internal const int BusyStepMs = 100;
    internal const int MaxQuietWaitMs = 750;
    internal const int HardWaitMs = 1_000;
    /** How long an answer is waited for (ObsConnection.CallKeepingConnection: no answer never closes the connection). */
    internal const int AnswerWaitMs = 4_000;

    /** The line that starts what Midi Fadester says the Controller light shows (ControllerStateLine). */
    internal const string StateMarker = "CONTROLLER-STATE ";
    /** Where ControllerStateLine goes when it changes (the panel reads it); null prints nothing. */
    readonly Action<string>? report;
    string? lastReport;
    readonly Func<string, JsonObject?, Task<JsonObject>> call;
    readonly string version;
    readonly Func<bool> busy;
    readonly Func<bool> inFlight;
    readonly Func<bool> throwOpen;
    readonly Func<int, CancellationToken, Task> delay;
    readonly Func<long> nowMs;
    readonly CancellationTokenSource lifetime = new();
    readonly object gate = new();
    bool disposed;
    Task? loop;
    /** The wait before the next hello, from the last one's start: IntervalMs, or MissingBackoffMs after 600/604. */
    int gap = IntervalMs;
    int sequence;

    internal PresenceSender(Func<string, JsonObject?, Task<JsonObject>> call, string version, Func<bool>? busy = null,
        Func<bool>? inFlight = null, Func<int, CancellationToken, Task>? delay = null, Func<long>? nowMs = null, Func<bool>? throwOpen = null,
        Action<string>? report = null)
    {
        this.report = report;
        this.call = call; this.version = version ?? ""; this.busy = busy ?? (() => false); this.inFlight = inFlight ?? (() => false);
        this.throwOpen = throwOpen ?? (() => false);
        this.delay = delay ?? ((ms, token) => Task.Delay(ms, token));
        this.nowMs = nowMs ?? (() => Environment.TickCount64);
    }

    /**
     * One connection's sender: hellos through ObsConnection.CallKeepingConnection, so one Midi Fadester never answers
     * never closes the connection, waiting for the desk's quiet.
     */
    internal static PresenceSender For(ObsConnection obs, ObsTraffic traffic, int answerWaitMs = AnswerWaitMs, Action<string>? report = null) =>
        new((request, data) => obs.CallKeepingConnection(request, data, answerWaitMs, () => traffic.ThrowOpen), CompanionVersion,
            () => traffic.Busy, () => traffic.InFlight, throwOpen: () => traffic.ThrowOpen, report: report);

    /**
     * What one presence answer says the Controller light shows, as one line: StateMarker and a JSON object. Midi
     * Fadester 1.9.1 and later answer with "midi" {name, connected} and "apps" {streamdeck, opendeck}: those as
     * {"known":true,"midi":"APC40 mkII","midiOpen":true,"streamdeck":false,"opendeck":false}. An older Midi Fadester,
     * none (600/604) or a refused hello: {"known":false}. The MIDI name is the controller chosen or open ("" for none).
     */
    internal static string ControllerStateLine(JsonObject? answer)
    {
        var data = answer?["responseData"] as JsonObject;
        if (data?["ok"] is JsonValue ok && ok.TryGetValue<bool>(out bool fine) && fine &&
            data["midi"] is JsonObject midi && data["apps"] is JsonObject apps)
        {
            static bool Flag(JsonObject o, string key) => o[key] is JsonValue v && v.TryGetValue<bool>(out bool b) && b;
            string name = midi["name"] is JsonValue n && n.TryGetValue<string>(out string? text) ? (text ?? "").Trim() : "";
            return StateMarker + new JsonObject
            {
                ["known"] = true, ["midi"] = name, ["midiOpen"] = Flag(midi, "connected"),
                ["streamdeck"] = Flag(apps, "streamdeck"), ["opendeck"] = Flag(apps, "opendeck"),
            }.ToJsonString();
        }
        return StateMarker + "{\"known\":false}";
    }

    /** Prints the line once for each change (the panel keeps the last one). */
    void Report(string line)
    {
        if (report is null) return;
        lock (gate) { if (line == lastReport) return; lastReport = line; }
        try { report(line); } catch (Exception) { }
    }

    internal Task Running { get { lock (gate) return loop ?? Task.CompletedTask; } }

    /** The CallVendorRequest's data, exactly as the contract names it. */
    internal static JsonObject Request(string version, int ttlMs = TtlMs)
    {
        var data = new JsonObject { ["app"] = App };
        if (!string.IsNullOrWhiteSpace(version)) data["version"] = version.Trim();
        data["ttlMs"] = ttlMs;
        return new JsonObject { ["vendorName"] = VendorName, ["requestType"] = RequestType, ["requestData"] = data };
    }

    /** Fadester Companion's version, as the mixer link reports it (the build's -p:Version). */
    internal static string CompanionVersion => MixProtocolServer.DefaultProviderVersion;

    /** Starts the hellos: the first at once, then one every 5 s. A second call, or one after Dispose, does nothing. */
    public void Start()
    {
        lock (gate)
        {
            if (loop != null || disposed) return;
            loop = Run(lifetime.Token);
        }
    }

    static bool Ask(Func<bool> question) { try { return question(); } catch (Exception) { return true; } }

    async Task Run(CancellationToken token)
    {
        try
        {
            await Task.Yield();
            long? lastStart = null;
            long first = nowMs(); // the first hello is due at Start
            while (!token.IsCancellationRequested)
            {
                long now = nowMs();
                long due = lastStart is long last ? last + Volatile.Read(ref gap) : first;
                if (now < due) { await delay((int)Math.Min(due - now, int.MaxValue), token); continue; }
                long late = now - due;
                // Never during a manual T-bar throw, however late: it goes once the throw has closed.
                if (Ask(throwOpen)) { await delay(BusyStepMs, token); continue; }
                // A quiet gap if there is one; past MaxQuietWaitMs, any moment with no desk request under way; at HardWaitMs, now.
                bool go = late >= HardWaitMs || (late >= MaxQuietWaitMs ? !Ask(inFlight) : !Ask(busy));
                if (!go)
                {
                    long until = late < MaxQuietWaitMs ? MaxQuietWaitMs : HardWaitMs;
                    await delay((int)Math.Max(1, Math.Min(BusyStepMs, until - late)), token);
                    continue;
                }
                lastStart = now;
                Volatile.Write(ref gap, IntervalMs);
                int mine = Interlocked.Increment(ref sequence);
                Task<JsonObject> sent;
                try { sent = call("CallVendorRequest", Request(version)); }
                catch (Exception) { continue; } // ignored on purpose; the next one is due in IntervalMs
                // The answer is not waited for: the next hello keeps its own time. Only "no such vendor / request" counts.
                _ = sent.ContinueWith(t =>
                {
                    bool missing = t.Exception?.InnerException is ObsError { Code: 600 or 604 };
                    if (missing && Volatile.Read(ref sequence) == mine)
                        Volatile.Write(ref gap, MissingBackoffMs);
                    // The Controller light: what this answer says, or unknown when Midi Fadester is not there. A hello
                    // that went unanswered (a slow OBS) changes nothing.
                    if (t.IsCompletedSuccessfully) Report(ControllerStateLine(t.Result));
                    else if (missing) Report(ControllerStateLine(null));
                }, CancellationToken.None, TaskContinuationOptions.ExecuteSynchronously, TaskScheduler.Default);
            }
        }
        catch (OperationCanceledException) { }
    }

    /** Ends the hellos at once (nothing is sent on disconnect); a request already written is left to finish. */
    public void Dispose()
    {
        lock (gate)
        {
            if (disposed) return;
            disposed = true;
            lifetime.Cancel();
            // The loop keeps only the token, which still reads cancelled once its source is disposed.
            lifetime.Dispose();
        }
    }
}

internal static class PresenceSelfTests
{
    static void Check(bool ok, string msg) { if (!ok) throw new Exception("Presence self-test: " + msg); }

    /** A virtual clock and waits a test moves by hand: Pass lets the next wait end and moves the clock by its length. */
    sealed class Rig
    {
        public long Now = 1_000_000;
        public readonly Channel<(int Ms, TaskCompletionSource Go)> Asked = Channel.CreateUnbounded<(int, TaskCompletionSource)>();
        public readonly List<long> Times = [];
        public readonly List<JsonObject?> Data = [];
        public Func<Task<JsonObject>> Answer = () => Task.FromResult(new JsonObject { ["ok"] = true });
        public int Count { get { lock (Times) return Times.Count; } }
        int lastWait;

        public Task Delay(int ms, CancellationToken token)
        {
            var go = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);
            token.Register(() => go.TrySetCanceled());
            Asked.Writer.TryWrite((ms, go));
            return go.Task;
        }
        public Task<JsonObject> Call(string request, JsonObject? data)
        {
            Check(request == "CallVendorRequest", "a CallVendorRequest");
            lock (Times) { Times.Add(Interlocked.Read(ref Now)); Data.Add(data?.DeepClone().AsObject()); }
            return Answer();
        }
        public PresenceSender Sender(Func<bool>? busy = null, Func<bool>? inFlight = null, Func<bool>? throwOpen = null) =>
            new(Call, "1.5.2", busy, inFlight, Delay, () => Interlocked.Read(ref Now), throwOpen);
        public async Task<int> Pass()
        {
            var (ms, go) = await Asked.Reader.ReadAsync().AsTask().WaitAsync(TimeSpan.FromSeconds(4));
            Interlocked.Add(ref Now, ms);
            go.SetResult();
            return ms;
        }
        /** Lets waits pass until the n-th hello has gone; its time. */
        public async Task<long> Hello(int n)
        {
            for (int i = 0; Count < n; i++)
            {
                Check(i < 5000, $"hello {n} never went (now {Now}, last wait {lastWait} ms)");
                // The loop either has asked for a wait, or is about to send and then ask.
                var read = Asked.Reader.WaitToReadAsync().AsTask();
                if (await Task.WhenAny(read, Task.Delay(2000)) != read) Check(Count >= n, "the sender stopped asking");
                if (Count >= n) break;
                lastWait = await Pass();
            }
            lock (Times) return Times[n - 1];
        }
    }

    internal static async Task RunAsync()
    {
        // The request, exactly as Midi Fadester's contract names it.
        var shape = PresenceSender.Request("1.5.2");
        Check(shape.ToJsonString() == "{\"vendorName\":\"midi-fadester\",\"requestType\":\"presence\",\"requestData\":{\"app\":\"companion\",\"version\":\"1.5.2\",\"ttlMs\":20000}}",
            "request shape " + shape.ToJsonString());
        Check(PresenceSender.Request("").ToJsonString() == "{\"vendorName\":\"midi-fadester\",\"requestType\":\"presence\",\"requestData\":{\"app\":\"companion\",\"ttlMs\":20000}}",
            "no version when unknown");
        Check(!string.IsNullOrWhiteSpace(PresenceSender.CompanionVersion), "a version to send");
        // The Controller light's line: Midi Fadester 1.9.1's answer, an older one, none.
        var full = JsonNode.Parse("{\"responseData\":{\"ok\":true,\"midi\":{\"name\":\" APC40 mkII \",\"connected\":true},\"apps\":{\"streamdeck\":true,\"opendeck\":false,\"companion\":true}}}")!.AsObject();
        Check(PresenceSender.ControllerStateLine(full) == "CONTROLLER-STATE {\"known\":true,\"midi\":\"APC40 mkII\",\"midiOpen\":true,\"streamdeck\":true,\"opendeck\":false}",
            "controller state " + PresenceSender.ControllerStateLine(full));
        var older = JsonNode.Parse("{\"responseData\":{\"ok\":true,\"app\":\"companion\"}}")!.AsObject();
        Check(PresenceSender.ControllerStateLine(older) == "CONTROLLER-STATE {\"known\":false}" &&
              PresenceSender.ControllerStateLine(null) == "CONTROLLER-STATE {\"known\":false}", "an older or missing Midi Fadester: unknown");
        Check(PresenceSender.IntervalMs == 5000 && PresenceSender.TtlMs == 20000, "every 5 s, counting for 20 s");

        // Nothing before Start; the first hello at once, then every 5 s from each start; one loop for two Starts.
        var rig = new Rig();
        var sender = rig.Sender();
        await Task.Delay(20);
        Check(rig.Count == 0, "nothing before the connection is ready");
        sender.Start(); sender.Start();
        long t1 = await rig.Hello(1), t2 = await rig.Hello(2), t3 = await rig.Hello(3);
        Check(t1 == 1_000_000 && t2 - t1 == 5000 && t3 - t2 == 5000, $"every 5 s: {t1} {t2} {t3}");
        Check(rig.Data[0]!.ToJsonString() == shape.ToJsonString(), "the contract's data");
        await Task.Delay(30);
        Check(rig.Asked.Reader.Count == 1, "a second Start adds no second loop");
        sender.Dispose();
        await sender.Running.WaitAsync(TimeSpan.FromSeconds(4));
        int before = rig.Count; await Task.Delay(30);
        Check(rig.Count == before, "nothing sent after the connection ended");
        sender.Start();
        Check(sender.Running.IsCompleted, "a disposed sender never starts again");

        // Quit before the connection was ready: Dispose before the first Start, and Start then refuses.
        var early = new Rig();
        var refused = early.Sender();
        refused.Dispose(); refused.Start();
        await Task.Delay(50);
        Check(early.Count == 0 && refused.Running.IsCompleted && early.Asked.Reader.Count == 0, "Start after Dispose sends nothing and starts no loop");

        // An answer that never comes: the next hello still starts 5 s after the last one started.
        var hung = new Rig { Answer = () => new TaskCompletionSource<JsonObject>().Task };
        var hanging = hung.Sender(); hanging.Start();
        long h1 = await hung.Hello(1), h2 = await hung.Hello(2);
        Check(h2 - h1 == 5000, "an unanswered hello keeps the 5 s cadence, got " + (h2 - h1));
        hanging.Dispose(); await hanging.Running.WaitAsync(TimeSpan.FromSeconds(4));

        // "No such vendor / request" (600 from obs-websocket, 604 from test servers): a minute, then 5 s again on success.
        foreach (int code in new[] { 600, 604 })
        {
            var old = new Rig { Answer = () => Task.FromException<JsonObject>(new ObsError("CallVendorRequest", code, "No request was found by that name.")) };
            var paused = old.Sender(); paused.Start();
            long o1 = await old.Hello(1);
            old.Answer = () => Task.FromResult(new JsonObject { ["ok"] = true });
            long o2 = await old.Hello(2), o3 = await old.Hello(3);
            Check(o2 - o1 == 60_000 && o3 - o2 == 5000, $"{code}: a minute's pause, then 5 s: {o2 - o1} {o3 - o2}");
            paused.Dispose(); await paused.Running.WaitAsync(TimeSpan.FromSeconds(4));
        }
        // The real path: the refusal comes back a moment after the hello, while the 5 s wait is already under way (an
        // answer over the socket). That wait ends, the loop looks again and waits out the rest of the minute.
        foreach (int code in new[] { 600, 604 })
        {
            // Without RunContinuationsAsynchronously: the sender's ExecuteSynchronously continuation then runs inside
            // SetException, on this thread, before it returns, so no timing is involved.
            var answer = new TaskCompletionSource<JsonObject>();
            var later = new Rig { Answer = () => answer.Task };
            var pausedLater = later.Sender(); pausedLater.Start();
            long l1 = await later.Hello(1);
            var (firstMs, firstGo) = await later.Asked.Reader.ReadAsync().AsTask().WaitAsync(TimeSpan.FromSeconds(4));
            Check(firstMs == 5000, $"{code}: the next hello was due in 5 s before the answer, asked {firstMs}");
            answer.SetException(new ObsError("CallVendorRequest", code, "No vendor was found by that name."));
            later.Answer = () => Task.FromResult(new JsonObject { ["ok"] = true });
            Interlocked.Add(ref later.Now, firstMs); firstGo.SetResult();
            int rest = await later.Pass();
            long l2 = await later.Hello(2);
            Check(rest == 55_000 && l2 - l1 == 60_000, $"{code}: a refusal that arrives later still pauses a minute: {rest} {l2 - l1}");
            pausedLater.Dispose(); await pausedLater.Running.WaitAsync(TimeSpan.FromSeconds(4));
        }
        // Other failures, an answer refused or a call that throws at once, keep the 5 s.
        var other = new Rig { Answer = () => Task.FromException<JsonObject>(new IOException("OBS is disconnected.")) };
        var steadyFail = other.Sender(); steadyFail.Start();
        long f1 = await other.Hello(1);
        other.Answer = () => throw new IOException("gone");
        long f2 = await other.Hello(2), f3 = await other.Hello(3);
        Check(f2 - f1 == 5000 && f3 - f2 == 5000, $"other failures: 5 s: {f2 - f1} {f3 - f2}");
        steadyFail.Dispose(); await steadyFail.Running.WaitAsync(TimeSpan.FromSeconds(4));

        // The lowest priority: a desk busy for 400 ms at the due moment holds the hello until it is quiet.
        var shy = new Rig();
        long quietAt = 0;
        var polite = shy.Sender(() => Interlocked.Read(ref shy.Now) < Interlocked.Read(ref quietAt), () => false);
        polite.Start();
        long q1 = await shy.Hello(1);
        quietAt = q1 + 5000 + 400;
        long q2 = await shy.Hello(2);
        Check(q2 - q1 == 5400, "busy at the due moment: the hello waits for quiet, got " + (q2 - q1));
        polite.Dispose(); await polite.Running.WaitAsync(TimeSpan.FromSeconds(4));

        // A ramp (never a quiet gap): past MaxQuietWaitMs the hello takes the first moment with no request under way.
        var ramp = new Rig();
        long freeAt = 0;
        var patient = ramp.Sender(() => true, () => Interlocked.Read(ref ramp.Now) < Interlocked.Read(ref freeAt));
        patient.Start();
        long r1 = await ramp.Hello(1);
        freeAt = r1 + 5000 + 850;
        long r2 = await ramp.Hello(2);
        Check(r2 - r1 == 5850, "a ramp: the hello goes between two of its requests, got " + (r2 - r1));
        patient.Dispose(); await patient.Running.WaitAsync(TimeSpan.FromSeconds(4));

        // The worst case: always busy, always a request under way, never an answer. The hellos still start at most
        // IntervalMs + HardWaitMs apart, so two unanswered ones in a row never let the 20 s run out.
        var worst = new Rig { Answer = () => new TaskCompletionSource<JsonObject>().Task };
        var stubborn = worst.Sender(() => true, () => true);
        stubborn.Start();
        long w1 = await worst.Hello(1), w2 = await worst.Hello(2), w3 = await worst.Hello(3), w4 = await worst.Hello(4);
        Check(w2 - w1 <= PresenceSender.IntervalMs + PresenceSender.HardWaitMs && w3 - w2 <= 6000 && w4 - w3 <= 6000,
            $"worst case: starts at most 6 s apart: {w2 - w1} {w3 - w2} {w4 - w3}");
        Check(w4 - w1 + ObsConnection.SendWaitMs + ObsConnection.WriteWaitMs < PresenceSender.TtlMs, $"worst case: the third hello after the last heard is inside the TTL: {w4 - w1} ms");
        // A stalled hello must give the send lock back long before a desk request's own 5 s timeout (ObsConnection.Call).
        Check(ObsConnection.SendWaitMs + ObsConnection.WriteWaitMs < 5_000, "a stalled hello holds the send lock for less than a request's own timeout");
        stubborn.Dispose(); await stubborn.Running.WaitAsync(TimeSpan.FromSeconds(4));

        // A manual T-bar throw open at the due moment, for 12 s (always busy, a request always under way): no hello at all
        // while it is open, not even at HardWaitMs; the next goes the moment it closes. Outside throws the TTL test above
        // still holds.
        var thrown = new Rig();
        long closesAt = 0;
        var waiting = thrown.Sender(() => true, () => true, () => Interlocked.Read(ref thrown.Now) < Interlocked.Read(ref closesAt));
        waiting.Start();
        long h0 = await thrown.Hello(1);
        closesAt = h0 + 5000 + 12_000;
        long hOpen = await thrown.Hello(2);
        Check(hOpen - h0 == 17_000, "an open throw holds the hello until it closes, got " + (hOpen - h0));
        Check(thrown.Count == 2, "no hello during the throw");
        waiting.Dispose(); await waiting.Running.WaitAsync(TimeSpan.FromSeconds(4));
        var asked = new ObsTraffic();
        Check(!asked.ThrowOpen, "no fader yet: no throw");
        asked.IsThrowOpen = () => throw new InvalidOperationException("fader gone");
        Check(asked.ThrowOpen, "a fader that cannot answer counts as a throw open (presence waits)");

        // The traffic count: busy while a desk request or move is under way and for QuietMs after, and nothing reordered.
        long clock = 1;
        var traffic = new ObsTraffic(() => clock);
        Check(!traffic.Busy && !traffic.InFlight, "idle before any request");
        var gate = new TaskCompletionSource<JsonObject>(TaskCreationOptions.RunContinuationsAsynchronously);
        var order = new List<string>();
        var rpc = traffic.Wrap((name, _) => { order.Add(name); return name == "SetTBarPosition" ? gate.Task : Task.FromResult(new JsonObject()); });
        var tbar = rpc("SetTBarPosition", new JsonObject { ["position"] = 0.5 });
        await rpc("GetCurrentSceneTransitionCursor", null);
        Check(traffic.Busy && traffic.InFlight, "busy while a T-bar write is under way");
        Check(string.Join(",", order) == "SetTBarPosition,GetCurrentSceneTransitionCursor", "requests pass in their own order");
        gate.SetResult(new JsonObject());
        await tbar;
        Check(traffic.Busy && !traffic.InFlight, "busy just after the last request, none under way");
        clock += Stopwatch.Frequency * (ObsTraffic.QuietMs + 1) / 1000;
        Check(!traffic.Busy, "quiet QuietMs after the last request");
        var move = traffic.Wrap((double _, double _) => Task.CompletedTask);
        await move(0, 0.5);
        Check(traffic.Busy, "a native T-bar move counts as traffic");
    }
}
