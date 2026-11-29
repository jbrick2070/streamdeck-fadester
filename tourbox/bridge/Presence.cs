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

    /** Under way now, or one ended less than QuietMs ago. */
    public bool Busy =>
        InFlight || (Interlocked.Read(ref lastEnd) is long end && end != 0 && (now() - end) * 1000.0 / Stopwatch.Frequency < QuietMs);

    public Func<string, JsonObject?, Task<JsonObject>> Wrap(Func<string, JsonObject?, Task<JsonObject>> rpc) =>
        (name, data) => Track(() => rpc(name, data));

    public Func<double, double, Task> Wrap(Func<double, double, Task> move) =>
        (from, to) => Track(async () => { await move(from, to); return 0; });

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
 * on Quit (a reconnect makes a new one with the new connection). Quiet: the reply is not read, a failed answer (an
 * older Midi Fadester, none installed, no answer) is ignored without a line, and nothing is retried sooner.
 *
 * The lowest priority on the socket: while the desk is talking to OBS the hello waits, in BusyStepMs steps, for a quiet
 * gap (ObsTraffic.Busy). Audio and mixer ramps step every 30-35 ms and leave no such gap for as long as they run, so
 * after MaxQuietWaitMs the hello goes at the first step with no desk request under way: it is one independent frame,
 * written whole by ObsConnection.Send between the desk's own, and cannot reorder or change them.
 *
 * TTL: the hello declares 20 s while it is sent every 5 s (the contract's ttlMs / 2 would be 10 s): four intervals, so
 * a hello that waited for quiet, or one Midi Fadester answered late, never lets the dock drop the line.
 */
internal sealed class PresenceSender : IDisposable
{
    internal const string VendorName = "midi-fadester";
    internal const string RequestType = "presence";
    internal const string App = "companion";
    internal const int TtlMs = 20_000;
    internal const int IntervalMs = 5_000;
    internal const int BusyStepMs = 100;
    internal const int MaxQuietWaitMs = 3_000;
    /** How long an answer is waited for (ObsConnection.CallKeepingConnection: no answer never closes the connection). */
    internal const int AnswerWaitMs = 4_000;

    readonly Func<string, JsonObject?, Task<JsonObject>> call;
    readonly string version;
    readonly Func<bool> busy;
    readonly Func<bool> inFlight;
    readonly Func<int, CancellationToken, Task> delay;
    readonly CancellationTokenSource lifetime = new();
    Task? loop;

    internal PresenceSender(Func<string, JsonObject?, Task<JsonObject>> call, string version, Func<bool>? busy = null,
        Func<bool>? inFlight = null, Func<int, CancellationToken, Task>? delay = null)
    {
        this.call = call; this.version = version ?? ""; this.busy = busy ?? (() => false); this.inFlight = inFlight ?? (() => false);
        this.delay = delay ?? ((ms, token) => Task.Delay(ms, token));
    }

    /** One connection's sender: hellos through the call that never closes the connection, waiting for the desk's quiet. */
    internal static PresenceSender For(ObsConnection obs, ObsTraffic traffic) =>
        new((request, data) => obs.CallKeepingConnection(request, data, AnswerWaitMs), CompanionVersion, () => traffic.Busy, () => traffic.InFlight);

    internal Task Running => loop ?? Task.CompletedTask;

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

    /** Starts the hellos: the first at once, then one every 5 s. A second call does nothing. */
    public void Start()
    {
        if (loop != null || lifetime.IsCancellationRequested) return;
        loop = Run(lifetime.Token);
    }

    static bool Ask(Func<bool> question) { try { return question(); } catch (Exception) { return true; } }

    async Task Run(CancellationToken token)
    {
        try
        {
            await Task.Yield();
            int waited = 0;
            while (!token.IsCancellationRequested)
            {
                // A quiet gap if there is one; past MaxQuietWaitMs, any moment with no desk request under way.
                bool go = waited >= MaxQuietWaitMs ? !Ask(inFlight) : !Ask(busy);
                if (!go) { await delay(BusyStepMs, token); waited += BusyStepMs; continue; }
                waited = 0;
                try
                {
                    var sent = call("CallVendorRequest", Request(version));
                    // An answer that comes after the stop is still taken, so it is never an unobserved failure.
                    _ = sent.ContinueWith(t => _ = t.Exception, TaskContinuationOptions.OnlyOnFaulted);
                    await sent.WaitAsync(token);
                }
                catch (OperationCanceledException) when (token.IsCancellationRequested) { return; }
                catch (Exception) { /* Ignored on purpose: an older Midi Fadester, none, no answer, or OBS gone. */ }
                await delay(IntervalMs, token);
            }
        }
        catch (OperationCanceledException) { }
    }

    /** Ends the hellos at once (nothing is sent on disconnect); a request already written is left to finish. */
    public void Dispose()
    {
        try { lifetime.Cancel(); } catch (ObjectDisposedException) { }
    }
}

internal static class PresenceSelfTests
{
    static void Check(bool ok, string msg) { if (!ok) throw new Exception("Presence self-test: " + msg); }

    /** Waits a test moves by hand: each wait asked for is read from Asked and ends when the test lets it go. */
    sealed class HandDelays
    {
        public readonly Channel<(int Ms, TaskCompletionSource Go)> Asked = Channel.CreateUnbounded<(int, TaskCompletionSource)>();
        public Task Delay(int ms, CancellationToken token)
        {
            var go = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);
            token.Register(() => go.TrySetCanceled());
            Asked.Writer.TryWrite((ms, go));
            return go.Task;
        }
        public async Task<(int Ms, TaskCompletionSource Go)> Next() => await Asked.Reader.ReadAsync().AsTask().WaitAsync(TimeSpan.FromSeconds(4));
    }

    sealed class FakeObs
    {
        public readonly List<(string Request, JsonObject? Data)> Calls = [];
        public Func<Task<JsonObject>> Answer = () => Task.FromResult(new JsonObject { ["ok"] = true });
        public readonly SemaphoreSlim Called = new(0);
        public Task<JsonObject> Call(string request, JsonObject? data)
        {
            lock (Calls) Calls.Add((request, data?.DeepClone().AsObject()));
            Called.Release();
            return Answer();
        }
        public int Count { get { lock (Calls) return Calls.Count; } }
        public async Task WaitCall() { if (!await Called.WaitAsync(TimeSpan.FromSeconds(4))) throw new Exception("Presence self-test: no hello sent"); }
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

        // Nothing before Start; the first hello at once after it, then every ttlMs / 2.
        var obs = new FakeObs(); var delays = new HandDelays();
        var sender = new PresenceSender(obs.Call, "1.5.2", delay: delays.Delay);
        Check(PresenceSender.IntervalMs == 5000 && PresenceSender.TtlMs == 20000, "every 5 s, counting for 20 s");
        await Task.Delay(20);
        Check(obs.Count == 0, "nothing before the connection is ready");
        sender.Start(); sender.Start();
        await obs.WaitCall();
        var wait = await delays.Next();
        Check(wait.Ms == 5000, "waits 5 s after a hello, asked " + wait.Ms);
        Check(obs.Calls[0].Request == "CallVendorRequest" && obs.Calls[0].Data!.ToJsonString() == shape.ToJsonString(), "CallVendorRequest with the contract's data");
        wait.Go.SetResult();
        await obs.WaitCall();
        Check(obs.Count == 2, "a second Start adds no second loop");
        // Disconnect: disposed, nothing more is sent, and the loop has ended.
        sender.Dispose();
        await sender.Running.WaitAsync(TimeSpan.FromSeconds(4));
        while (delays.Asked.Reader.TryRead(out var left)) left.Go.TrySetResult();
        await Task.Delay(20);
        Check(obs.Count == 2, "nothing sent after the connection ended");
        sender.Start();
        Check(obs.Count == 2, "a disposed sender never starts again");

        // A reconnect is a new connection with its own sender: still one hello per interval, never two loops.
        var again = new PresenceSender(obs.Call, "1.5.2", delay: delays.Delay);
        again.Start();
        await obs.WaitCall();
        var next = await delays.Next();
        Check(obs.Count == 3 && next.Ms == 5000, "the new connection says hello at once");
        again.Dispose();
        await again.Running.WaitAsync(TimeSpan.FromSeconds(4));

        // A failed answer (an older Midi Fadester: obs-websocket refuses the request) is ignored and not retried sooner.
        var old = new FakeObs { Answer = () => Task.FromException<JsonObject>(new ObsError("CallVendorRequest", 604, "No request type 'presence'")) };
        var oldDelays = new HandDelays();
        var quiet = new PresenceSender(old.Call, "1.5.2", delay: oldDelays.Delay);
        quiet.Start();
        await old.WaitCall();
        var afterFailure = await oldDelays.Next();
        Check(afterFailure.Ms == 5000, "a failure waits the full interval, asked " + afterFailure.Ms);
        Check(!quiet.Running.IsCompleted, "a failure does not end the sender");
        // A call that throws at once is ignored the same way.
        old.Answer = () => throw new IOException("OBS is disconnected.");
        afterFailure.Go.SetResult();
        await old.WaitCall();
        Check((await oldDelays.Next()).Ms == 5000, "a throwing call waits the full interval");
        quiet.Dispose();
        await quiet.Running.WaitAsync(TimeSpan.FromSeconds(4));

        // An answer that never comes: the stop does not wait for it.
        var hung = new FakeObs { Answer = () => new TaskCompletionSource<JsonObject>().Task };
        var hanging = new PresenceSender(hung.Call, "1.5.2", delay: new HandDelays().Delay);
        hanging.Start();
        await hung.WaitCall();
        hanging.Dispose();
        await hanging.Running.WaitAsync(TimeSpan.FromSeconds(4));

        // The lowest priority: while the desk is busy with OBS the hello waits in short steps and goes once it is quiet.
        bool deskBusy = true;
        var shy = new FakeObs(); var shyDelays = new HandDelays();
        var polite = new PresenceSender(shy.Call, "1.5.2", () => deskBusy, () => false, delay: shyDelays.Delay);
        polite.Start();
        var step = await shyDelays.Next();
        Check(step.Ms == PresenceSender.BusyStepMs && shy.Count == 0, "busy: no hello, a short step");
        step.Go.SetResult();
        step = await shyDelays.Next();
        Check(step.Ms == PresenceSender.BusyStepMs && shy.Count == 0, "still busy: still no hello");
        deskBusy = false; step.Go.SetResult();
        await shy.WaitCall();
        Check((await shyDelays.Next()).Ms == 5000, "quiet: the hello goes, then the full interval");
        polite.Dispose();
        await polite.Running.WaitAsync(TimeSpan.FromSeconds(4));

        // A ramp that never leaves a quiet gap (busy always): the hello still goes once MaxQuietWaitMs has passed, at the
        // first step with no desk request under way, and never while one is.
        bool requestUnderWay = true;
        var ramp = new FakeObs(); var rampDelays = new HandDelays();
        var patient = new PresenceSender(ramp.Call, "1.5.2", () => true, () => requestUnderWay, delay: rampDelays.Delay);
        patient.Start();
        int extra = PresenceSender.MaxQuietWaitMs + 5 * PresenceSender.BusyStepMs;
        for (int waited = 0; waited < extra; waited += PresenceSender.BusyStepMs)
        {
            var s = await rampDelays.Next();
            Check(s.Ms == PresenceSender.BusyStepMs && ramp.Count == 0, "a request under way: no hello yet");
            if (waited + PresenceSender.BusyStepMs >= extra) requestUnderWay = false;
            s.Go.SetResult();
        }
        await ramp.WaitCall();
        Check(ramp.Count == 1, "the hello goes in the ramp's gap between requests");
        Check((await rampDelays.Next()).Ms == 5000, "then the normal interval");
        patient.Dispose();
        await patient.Running.WaitAsync(TimeSpan.FromSeconds(4));
        // With busy always true and nothing under way, the hello goes right at MaxQuietWaitMs.
        var steady = new FakeObs(); var steadyDelays = new HandDelays();
        var late = new PresenceSender(steady.Call, "1.5.2", () => true, () => false, delay: steadyDelays.Delay);
        late.Start();
        for (int waited = 0; waited < PresenceSender.MaxQuietWaitMs; waited += PresenceSender.BusyStepMs)
        {
            var s = await steadyDelays.Next();
            Check(s.Ms == PresenceSender.BusyStepMs && steady.Count == 0, "waiting for quiet first");
            s.Go.SetResult();
        }
        await steady.WaitCall();
        Check(steady.Count == 1, "busy always: a hello by MaxQuietWaitMs");
        late.Dispose();
        await late.Running.WaitAsync(TimeSpan.FromSeconds(4));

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
