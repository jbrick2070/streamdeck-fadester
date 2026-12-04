// SPDX-License-Identifier: GPL-2.0-or-later
using System.Diagnostics;
using System.Text;
using System.Text.Json.Nodes;

namespace Fadester.TourBox;

/**
 * The Companion's T-bar through Midi Fadester (the T-bar design v7, sections 4 to 6; build checklist 17.3 and 17.4), against
 * a fake Midi Fadester (FakeMidiFadester) that answers the presence hello and the three T-bar requests as the design says
 * Midi Fadester 1.6.0 does, over StudioFaderSelfTests.Obs (OBS 33 as the contract describes it). Midi Fadester itself is
 * built and tested in its own repository; the live checks (17.5) and the owner's hardware steps (17.6) are not here.
 * Every case names the checklist item (K = Companion, X = Mac host) it shows. At the end, the request log of every case
 * (K7): OBS never received SetTBarPosition or Studio Mode off on this route.
 */
internal static class VendorTbarSelfTests
{
    static void Check(bool ok, string why) { if (!ok) throw new InvalidOperationException("T-bar route self-test: " + why); }

    /** What reached OBS's own requests on the Midi Fadester route and with the T-bar off, over every case (K7). */
    static readonly List<string> Forbidden = [];

    /**
     * Midi Fadester 1.6.0 as the design describes it (sections 2 and 3), over the OBS fake: the fence counter; the one throw
     * record (its name, open or not), opened by a first move that started, taken over by a move from above 0 when none is open
     * and output 0 runs, ended by its release and by any hand on the slider; a move or release checked at the door (the
     * epoch), then on "OBS's thread" (Studio Mode, the slider at from, the record, busy); a release that puts the slider in
     * its zone and lets go. Faults for the self-tests: the next request of a kind lost before it lands, landed with its
     * answer lost, never sent, or refused with a code.
     */
    internal sealed class FakeMidiFadester(StudioFaderSelfTests.Obs obs)
    {
        public readonly StudioFaderSelfTests.Obs Obs = obs;
        public long Epoch = 7;
        public string? Record;
        public string Instance = "c5f0a1e2-0000-4000-8000-000000000001";
        /** The presence reply, or null for Midi Fadester 1.6.0's own; HelloError throws instead. */
        public JsonObject? Hello;
        public Exception? HelloError;
        public int HellosSilent;
        /** Hellos answered "OBS still loading" (obs-websocket's 207) before the real answer. */
        public int NotReady;
        public readonly List<string> Log = [];
        /** Moves and releases carried out, and asked for (sent, whatever the answer). */
        public int Writes, Sent;
        /** A release sent right after a fenced read (the closer's own read) that Midi Fadester had to refuse as not the app's:
         *  the closer's own name and tick checks should have kept it from being sent (K19). */
        public int CloserMisses;
        bool afterFence;
        /** A hand holds OBS's slider (the operator); no move or release may be carried out then (K19). */
        public bool HandHolds;
        public int WritesUnderHand;
        /** OBS's own timed transition on output 0 (the Transition button, a scene's own transition): active, cursor moving. */
        public bool OwnTransition;
        public double OwnCursor = 0.4;
        readonly Dictionary<string, Queue<string>> faults = [];
        /** The next request of this type ("presence", "tbar_read", "tbar_move", "tbar_release"): "lost" (never carried out, no
         *  answer), "landed" (carried out, no answer), "notsent" (refused before it was written), or an error_code. */
        public void Next(string type, string fault)
        {
            if (!faults.TryGetValue(type, out var q)) faults[type] = q = new();
            q.Enqueue(fault);
        }
        public void Clear() => faults.Clear();
        static int Tick(double v) => StudioFader.ToSliderTick(v);
        bool Active => OwnTransition || Obs.Origin != null;
        double Cursor => OwnTransition ? OwnCursor : Obs.Cursor;

        JsonObject State(JsonObject o)
        {
            o["epoch"] = Epoch; o["throw"] = Record ?? ""; o["active"] = Active; o["cursor"] = Cursor;
            return o;
        }
        JsonObject Ok(int? tick = null) { var o = State(new JsonObject { ["ok"] = true }); if (tick is int t) o["tick"] = t; return o; }
        JsonObject Error(string code, int? actual = null)
        {
            var o = State(new JsonObject { ["ok"] = false, ["error_code"] = code, ["error"] = code });
            if (actual is int a) o["actual"] = a;
            return o;
        }

        /** The operator's hand takes OBS's slider to at (a drag): the record ends, OBS's transition opens. */
        public void Hand(double at)
        {
            HandHolds = true; Record = null;
            Obs.Slider = at;
            if (Tick(at) > 0) Obs.MoveCursor(at);
        }
        /** The hand lets go: OBS finishes from tick 921, cancels up to 102, and leaves it open between. */
        public void LetGo()
        {
            HandHolds = false; Record = null;
            int tick = Tick(Obs.Slider);
            if (Obs.Origin == null || tick is > StudioFader.ObsCancelMaxTick and < StudioFader.ObsFinishMinTick) return;
            ReleaseAt(tick);
        }
        void ReleaseAt(int tick)
        {
            bool finished = tick >= StudioFader.ObsFinishMinTick;
            if (finished) { if (!Obs.SwapOff) Obs.Preview = Obs.Origin!; Obs.Commits++; }
            else Obs.Program = Obs.Origin!;
            Obs.Origin = null; Obs.Cursor = finished && Obs.ObsZones ? 1 : 0; Obs.Slider = 0; Obs.Releases++;
        }

        public Task<JsonObject> Call(string type, JsonObject data, int answerMs)
        {
            string fault = faults.TryGetValue(type, out var q) && q.Count > 0 ? q.Dequeue() : "";
            Log.Add(Describe(type, data) + (fault.Length > 0 ? " !" + fault : ""));
            if (type is "tbar_move" or "tbar_release") Sent++;
            bool closerRelease = type == "tbar_release" && afterFence;
            afterFence = type == "tbar_read" && (bool?)data["fence"] == true;
            if (fault == "notsent") return Task.FromException<JsonObject>(ObsCall.NotSent(new IOException(type + " was not sent: the connection is busy writing.")));
            if (fault == "lost") return Task.FromException<JsonObject>(new IOException(type + " was not answered in " + answerMs + " ms; the connection is kept."));
            JsonObject reply = fault.Length > 0 && fault != "landed" ? Error(fault, Tick(Obs.Slider)) : Answer(type, data);
            if (closerRelease && fault.Length == 0 && (string?)reply["error_code"] is "tbar_no_throw" or "tbar_moved") CloserMisses++;
            if (fault == "landed") return Task.FromException<JsonObject>(new IOException(type + " was not answered in " + answerMs + " ms; the connection is kept."));
            return Task.FromResult(reply);
        }

        static string Describe(string type, JsonObject d) => type switch
        {
            "tbar_read" => (bool?)d["fence"] == true ? "read+fence" : "read",
            "tbar_move" => $"move {(int)d["from"]!}->{(int)d["to"]!}",
            "tbar_release" => $"release {(int)d["from"]!} {(string)d["end"]!}",
            _ => type
        };

        JsonObject Answer(string type, JsonObject d)
        {
            switch (type)
            {
                case "presence":
                    if (HellosSilent > 0) { HellosSilent--; throw new IOException("presence was not answered in 1000 ms; the connection is kept."); }
                    if (NotReady > 0) { NotReady--; throw new ObsError("CallVendorRequest", 207, "OBS is not ready to perform the request."); }
                    if (HelloError != null) throw HelloError;
                    return Hello?.DeepClone().AsObject() ?? new JsonObject { ["ok"] = true, ["app"] = "companion", ["ttlMs"] = 20000, ["version"] = "1.7.0", ["tbar"] = 1, ["instance"] = Instance };
                case "tbar_read":
                    if ((bool?)d["fence"] == true) Epoch++;
                    if (!Obs.Studio) return Error("tbar_no_studio_mode");
                    var read = Ok(Tick(Obs.Slider)); read["max"] = 1023;
                    return read;
                case "tbar_move":
                {
                    if ((long?)d["epoch"] != Epoch) return Error("tbar_stale");
                    if (!Obs.Studio) return Error("tbar_no_studio_mode");
                    int from = (int)d["from"]!, to = (int)d["to"]!;
                    string name = (string)d["throw"]!;
                    if (Tick(Obs.Slider) != from) return Error("tbar_moved", Tick(Obs.Slider));
                    if (from > 0)
                    {
                        if (Record == null && Obs.Origin != null) Record = name; // a throw nobody named is taken over
                        else if (Record != name) return Error("tbar_no_throw");
                    }
                    else
                    {
                        if (Active) return Error("tbar_busy");
                        if (Obs.Program == Obs.Preview) return Error("tbar_no_start");
                    }
                    if (HandHolds) WritesUnderHand++;
                    Writes++;
                    Obs.Slider = to / 1023.0;
                    Obs.MoveCursor(to / 1023.0);
                    if (from == 0) Record = name;
                    return Ok(to);
                }
                case "tbar_release":
                {
                    if ((long?)d["epoch"] != Epoch) return Error("tbar_stale");
                    if (!Obs.Studio) return Error("tbar_no_studio_mode");
                    int from = (int)d["from"]!;
                    if (from < 1) return Error("invalid_parameter");
                    if (Tick(Obs.Slider) != from) return Error("tbar_moved", Tick(Obs.Slider));
                    if (Record != (string)d["throw"]! || Obs.Origin == null) return Error("tbar_no_throw");
                    bool take = (string)d["end"]! == "take";
                    if (HandHolds) WritesUnderHand++;
                    Writes++;
                    int at = take ? Math.Max(from, StudioFader.SliderMax) : Math.Min(from, 1);
                    Obs.Slider = at / 1023.0;
                    Record = null;
                    ReleaseAt(at);
                    return Ok(0);
                }
                default: throw new InvalidOperationException("Unexpected Midi Fadester request " + type);
            }
        }
    }

    /** One case: the OBS fake, the fake Midi Fadester, the backend, a virtual clock, and what reached OBS and the journal. */
    internal sealed class Rig
    {
        public readonly StudioFaderSelfTests.Obs Obs;
        public readonly FakeMidiFadester Mf;
        public VendorTBar Vendor { get; private set; }
        /** A new connection: a fresh backend (its own epoch and state), to be signed in with its fence. */
        public void NewConnection() => Vendor = new VendorTBar(Mf.Call);
        public long Now = Stopwatch.Frequency * 1000L;
        public readonly List<(StudioFader.Held? Held, bool Durable)> Notes = [];
        public readonly List<string> Wire = [];
        public bool NoteFails;
        /** The last fader made is on the Midi Fadester route or has its T-bar off: OBS must never get the two requests then. */
        bool oneWayIn = true;
        public const string Identity = "127.0.0.1:4455/mf:c5f0a1e2-0000-4000-8000-000000000001";

        public Rig(bool zones = true)
        {
            Obs = new StudioFaderSelfTests.Obs { ObsZones = zones };
            Mf = new FakeMidiFadester(Obs);
            Vendor = new VendorTBar(Mf.Call);
        }

        /** OBS's version asked (K8): Wire holds writes only. */
        public int VersionAsked;

        public async Task<JsonObject> Rpc(string name, JsonObject? data)
        {
            if (name == "GetVersion") VersionAsked++;
            if (!name.StartsWith("Get", StringComparison.Ordinal)) Wire.Add(name);
            if (oneWayIn && (name == "SetTBarPosition" || (name == "SetStudioModeEnabled" && (bool?)data?["studioModeEnabled"] == false)))
                lock (Forbidden) Forbidden.Add(name);
            return await Obs.Call(name, data);
        }

        public bool Note(StudioFader.Held? held, bool durable)
        {
            Notes.Add((held, durable));
            return !NoteFails;
        }

        public StudioFader Fader(StudioFader.Memory? resume = null, bool auto = true, TbarRoute route = TbarRoute.MidiFadester, string identity = Identity,
            RunningTransitions? running = null, Func<StudioFader.Held?, bool, bool>? journal = null)
        {
            oneWayIn = route != TbarRoute.Today;
            return new(Rpc, 0.05, route == TbarRoute.Today ? Obs.NativeMove : null, resume, auto,
                route == TbarRoute.MidiFadester ? Vendor.Backend() : route == TbarRoute.Off ? TbarBackend.Closed : null)
            {
                Clock = () => Now,
                DelayAsync = ms => { Now += ms * Stopwatch.Frequency / 1000; return Task.CompletedTask; },
                ObsIdentity = identity,
                Journal = journal ?? Note,
                Transitions = running,
                ObsEndpoint = "127.0.0.1:4455"
            };
        }

        public async Task SignInAsync() => Check(await Vendor.FenceAsync(), "the sign-in fence is answered from OBS's thread");
        public IEnumerable<string> Requests => Mf.Log.Where(l => !l.StartsWith("read", StringComparison.Ordinal));
    }

    static async Task<string> Said(Func<Task> act)
    {
        try { await act(); return ""; }
        catch (Exception e) when (e is InvalidOperationException or IOException) { return e.Message; }
    }

    internal static async Task RunAsync()
    {
        lock (Forbidden) Forbidden.Clear();
        await AnswersAndBackend();
        await SignInTable();
        await JournalNames();
        await ReadAndCompare();
        await Writing();
        await Closer();
        await ClosedAndVersion();
        await Memory();
        await TransitionInUse();
        await GuardAndLog();
        await ReviewRound1();
        Console.WriteLine(await FuzzAsync());
        lock (Forbidden) Check(Forbidden.Count == 0, "K7: OBS received SetTBarPosition or Studio Mode off on this route: " + string.Join(",", Forbidden));
    }

    /** VendorTBar: the answers of section 4.3 row by row; Uncertain and its fenced read; tbar_stale; a failed read (K1's backend). */
    static async Task AnswersAndBackend()
    {
        var rig = new Rig();
        await rig.SignInAsync();
        var b = rig.Vendor.Backend();
        long fenced = rig.Mf.Epoch;
        Check(rig.Vendor.Epoch == fenced, "the fence's epoch is the backend's");
        // Each "nothing was written" code is a refusal; moved and no_throw are "not yours"; moved carries the tick it found.
        foreach (string code in new[] { "tbar_moved", "tbar_no_throw", "tbar_no_studio_mode", "tbar_no_slider", "tbar_busy", "tbar_no_start", "tbar_stale", "tbar_timeout", "shutting_down", "missing_parameter", "invalid_parameter" })
        {
            rig.Mf.Next("tbar_move", code);
            try { await b.Move("t", 0, 51); Check(false, code + " was taken as written"); }
            catch (TbarRefusal r)
            {
                Check(r.Code == code && r.NotYours == code is "tbar_moved" or "tbar_no_throw" && !rig.Vendor.Uncertain, code + ": a refusal, " + (r.NotYours ? "not yours" : "dropped"));
                if (code == "tbar_moved") Check(r.Actual == 0 && r.Message == "T-bar moved; actual 0", "moved carries the tick it found: " + r.Message);
            }
            if (code == "tbar_stale")
            {
                // tbar_stale: dropped, no second copy sent; the next write reads first, in a later action.
                int before = rig.Mf.Log.Count;
                Check(rig.Mf.Log.Count(l => l.EndsWith("!tbar_stale")) == 1 && rig.Mf.Log.Last().EndsWith("!tbar_stale"), "a stale move is not sent again by itself");
                rig.Mf.Next("tbar_move", "tbar_busy");
                try { await b.Move("t", 0, 51); } catch (TbarRefusal) { }
                Check(rig.Mf.Log.Skip(before).First() == "read", "after tbar_stale the next write reads first: " + string.Join(",", rig.Mf.Log.Skip(before)));
            }
        }
        // obs-websocket's own "no such vendor / request", and a request never sent: refusals.
        foreach (string fault in new[] { "notsent" })
        {
            rig.Mf.Next("tbar_move", fault);
            try { await b.Move("t", 0, 51); Check(false, "not sent was taken as written"); } catch (TbarRefusal) { }
            Check(!rig.Vendor.Uncertain, "a request never sent leaves the backend certain");
        }
        // Uncertain: no answer, tbar_unconfirmed, an odd reply, a wrong tick. The next thing sent is a fenced read, and nothing
        // else goes until one is answered from OBS's thread (K1, S10's Companion side).
        foreach (string fault in new[] { "lost", "landed", "tbar_unconfirmed", "something_new" })
        {
            var r2 = new Rig(); await r2.SignInAsync(); var b2 = r2.Vendor.Backend();
            r2.Mf.Next("tbar_move", fault);
            try { await b2.Move("t", 0, 51); Check(false, fault + " was taken as written"); }
            catch (TbarUncertain) { }
            Check(r2.Vendor.Uncertain, fault + ": uncertain");
            r2.Mf.Next("tbar_read", "lost");
            int at = r2.Mf.Log.Count;
            try { await b2.Move("t", 51, 102); Check(false, "a move went with the fence unanswered"); }
            catch (TbarRefusal) { }
            Check(r2.Mf.Log.Skip(at).SequenceEqual(["read+fence !lost"]) && r2.Vendor.Uncertain, fault + ": the fence unanswered, nothing else sent: " + string.Join(",", r2.Mf.Log.Skip(at)));
            at = r2.Mf.Log.Count;
            var read = await b2.Read(false);
            Check(r2.Mf.Log.Skip(at).SequenceEqual(["read+fence"]) && !r2.Vendor.Uncertain && r2.Vendor.Epoch == r2.Mf.Epoch, fault + ": a read while uncertain is a fenced one");
        }
        // A wrong tick in an ok answer is uncertain too.
        var w = new Rig(); await w.SignInAsync();
        var real = w.Mf;
        var odd = new VendorTBar(async (type, data, ms) => { var a = await real.Call(type, data, ms); if (type == "tbar_move") a["tick"] = 50; return a; });
        Check(await odd.FenceAsync(), "fence");
        try { await odd.Backend().Move("t", 0, 51); Check(false, "a wrong tick was taken as written"); } catch (TbarUncertain) { }
        Check(odd.Uncertain, "a wrong tick: uncertain");
        // agy review r1 on PR #91, finding 1: an ok answer with the right tick but the wrong throw is no confirmation either: a
        // move that names another throw (or none), a release that still names its own. Uncertain, and a fenced read goes next.
        foreach (var (why, type, named) in new (string, string, Func<string, string>)[]
        {
            ("a move naming another throw", "tbar_move", _ => "someone-else"),
            ("a move naming no throw", "tbar_move", _ => ""),
            ("a release still naming its own throw", "tbar_release", own => own)
        })
        {
            var t = new Rig(); await t.SignInAsync();
            var mf = t.Mf;
            var mixed = new VendorTBar(async (kind, data, ms) =>
            {
                var a = await mf.Call(kind, data, ms);
                if (kind == type && (bool?)a["ok"] == true) a["throw"] = named((string)data["throw"]!);
                return a;
            });
            Check(await mixed.FenceAsync(), why + ": fence");
            var backend = mixed.Backend();
            if (type == "tbar_release") await backend.Move("t", 0, 409); // a throw to release, its move confirmed
            try
            {
                if (type == "tbar_move") await backend.Move("t", 0, 51); else await backend.Release("t", 409, true);
                Check(false, why + ": taken as written");
            }
            catch (TbarUncertain) { }
            Check(mixed.Uncertain, why + ": uncertain");
            int at = mf.Log.Count;
            try { await backend.Read(false); } catch (TbarRefusal) { }
            Check(mf.Log.Skip(at).SequenceEqual(["read+fence"]) && !mixed.Uncertain, why + ": the next thing sent is a fenced read: " + string.Join(",", mf.Log.Skip(at)));
        }
        // A failed read is a refusal and never sets Uncertain.
        var f = new Rig(); await f.SignInAsync();
        f.Mf.Next("tbar_read", "lost");
        try { await f.Vendor.Backend().Read(false); Check(false, "a lost read answered"); } catch (TbarRefusal) { }
        Check(!f.Vendor.Uncertain, "a failed read never sets Uncertain");
        // A release: its own range, and the end it names.
        try { await f.Vendor.Backend().Release("t", 0, false); Check(false, "a release from 0 went"); } catch (ArgumentOutOfRangeException) { }
        // One call at a time: two callers never overlap at the transport.
        int inside = 0, most = 0;
        var gate = new TaskCompletionSource();
        var serial = new VendorTBar(async (type, data, ms) =>
        {
            most = Math.Max(most, Interlocked.Increment(ref inside));
            await gate.Task;
            Interlocked.Decrement(ref inside);
            return new JsonObject { ["ok"] = true, ["epoch"] = 1, ["throw"] = "", ["active"] = false, ["cursor"] = 0.0, ["tick"] = 0 };
        });
        var one = serial.Backend().Read(false); var two = serial.Backend().Read(false);
        await Task.Delay(20); gate.SetResult(); await Task.WhenAll(one, two);
        Check(most == 1, "K1: one call at a time");
    }

    /** The route table of 4.1 (K4, X2 with the hosts' own cases in Program.CheckTbarRoute and HostSelfTests). */
    static async Task SignInTable()
    {
        static async Task<TbarSignIn.Decision> Decide(Action<FakeMidiFadester> set, List<int>? waits = null, string? routeOverride = "")
        {
            var rig = new Rig();
            set(rig.Mf);
            return await TbarSignIn.DecideAsync(rig.Vendor, () => false, CancellationToken.None, ms => { waits?.Add(ms); return Task.CompletedTask; }, routeOverride);
        }
        var mf = await Decide(_ => { });
        Check(mf.Route == TbarRoute.MidiFadester && mf.Instance.Length > 0, "ok, tbar 1, an instance: the Midi Fadester route");
        Check((await Decide(m => m.HelloError = new ObsError("CallVendorRequest", 600, "No vendor"))).Route == TbarRoute.Today, "no such vendor: today's path");
        Check((await Decide(m => m.HelloError = new ObsError("CallVendorRequest", 600, "No request was found by that name."))).Route == TbarRoute.Today, "no such request: today's path");
        // obs-websocket answers 600 for no such vendor or request; 604 (InvalidResourceState) is not that answer.
        Check((await Decide(m => m.HelloError = new ObsError("CallVendorRequest", 604, "No request"))).Route == TbarRoute.Off, "604 is not no such request: T-bar off");
        // A hello never sent (the connection busy writing) says nothing about Midi Fadester: asked again, as one with no answer.
        {
            int notSent = 2;
            var rig = new Rig();
            var busy = new VendorTBar((type, data, ms) => type == "presence" && notSent-- > 0
                ? Task.FromException<JsonObject>(ObsCall.NotSent(new IOException("presence was not sent: the connection is busy writing.")))
                : rig.Mf.Call(type, data, ms));
            var d = await TbarSignIn.DecideAsync(busy, () => false, CancellationToken.None, _ => Task.CompletedTask, "");
            Check(d.Route == TbarRoute.MidiFadester, "a hello not sent twice, then answered: the Midi Fadester route");
        }
        Check((await Decide(m => m.Hello = new JsonObject { ["ok"] = true, ["app"] = "companion", ["ttlMs"] = 20000 })).Route == TbarRoute.Today, "ok with no tbar field (1.5.2): today's path");
        foreach (var (why, hello) in new (string, JsonObject)[]
        {
            ("tbar not a number", new() { ["ok"] = true, ["tbar"] = "1", ["instance"] = "x" }),
            ("tbar with a fraction", new() { ["ok"] = true, ["tbar"] = 1.5, ["instance"] = "x" }),
            ("tbar 0", new() { ["ok"] = true, ["tbar"] = 0, ["instance"] = "x" }),
            ("no instance", new() { ["ok"] = true, ["tbar"] = 1 }),
            ("an empty instance", new() { ["ok"] = true, ["tbar"] = 1, ["instance"] = "" }),
            ("an instance over 64", new() { ["ok"] = true, ["tbar"] = 1, ["instance"] = new string('x', 65) }),
            ("ok false", new() { ["ok"] = false, ["error_code"] = "invalid_app" })
        })
            Check((await Decide(m => m.Hello = hello)).Route == TbarRoute.Off, why + ": T-bar off");
        Check((await Decide(m => m.Hello = new JsonObject { ["ok"] = true, ["tbar"] = 2.0, ["instance"] = "x" })).Route == TbarRoute.MidiFadester, "a whole tbar as a double counts");
        Check((await Decide(m => m.HelloError = new ObsError("CallVendorRequest", 702, "failed"))).Route == TbarRoute.Off, "another error: T-bar off");
        Check((await Decide(m => m.HellosSilent = 2)).Route == TbarRoute.MidiFadester, "silent twice, then an answer: asked up to 3 times");
        Check((await Decide(m => m.HellosSilent = 3)).Route == TbarRoute.Off, "silent three times: T-bar off");
        var waits = new List<int>();
        Check((await Decide(m => { m.Next("presence", "nr"); }, waits)).Route == TbarRoute.Off, "an error code reply on the hello: T-bar off");
        // The sign-in fence: three not answered from OBS's thread turn the T-bar off.
        Check((await Decide(m => { m.Next("tbar_read", "lost"); m.Next("tbar_read", "tbar_timeout"); m.Next("tbar_read", "shutting_down"); })).Route == TbarRoute.Off,
            "three fences not answered from OBS's thread: T-bar off");
        // Startup busy (OBS's Qt UI thread still loading scenes/docks after obs-websocket opened): pure tbar_timeout backs
        // off across FenceBusyWaitsMs before giving up, so a 1-6 s cold startup connects on the Midi Fadester route without
        // needing Stop/Start. Any non-timeout failure immediately stops backoff and drops back to FenceTries (3).
        {
            Check(TbarSignIn.FenceBusyWaitsMs.SequenceEqual([250, 500, 750, 1000, 1250, 1500]), "expected FenceBusyWaitsMs");
            var busyWaits = new List<int>();
            var ok = await Decide(m => { for (int i = 0; i < TbarSignIn.FenceBusyWaitsMs.Length; i++) m.Next("tbar_read", "tbar_timeout"); }, busyWaits);
            Check(ok.Route == TbarRoute.MidiFadester && busyWaits.SequenceEqual(TbarSignIn.FenceBusyWaitsMs),
                "startup busy tbar_timeout backed off and succeeded on Midi Fadester route: " + string.Join(",", busyWaits));

            var exhaustedWaits = new List<int>();
            var exhausted = await Decide(m => { for (int i = 0; i <= TbarSignIn.FenceBusyWaitsMs.Length; i++) m.Next("tbar_read", "tbar_timeout"); }, exhaustedWaits);
            Check(exhausted.Route == TbarRoute.Off && exhausted.FenceAgain && exhaustedWaits.SequenceEqual(TbarSignIn.FenceBusyWaitsMs),
                "startup busy exhausted: T-bar off, fenced again: " + string.Join(",", exhaustedWaits));

            var mixedRig = new Rig();
            var mixedWaits = new List<int>();
            mixedRig.Mf.Next("tbar_read", "tbar_timeout"); mixedRig.Mf.Next("tbar_read", "lost"); mixedRig.Mf.Next("tbar_read", "tbar_timeout");
            var mixed = await TbarSignIn.DecideAsync(mixedRig.Vendor, () => false, CancellationToken.None, ms => { mixedWaits.Add(ms); return Task.CompletedTask; }, "");
            Check(mixed.Route == TbarRoute.Off && mixed.FenceAgain &&
                  mixedRig.Mf.Log.Count(l => l.StartsWith("read+fence", StringComparison.Ordinal)) == 3 &&
                  mixedWaits.SequenceEqual([TbarSignIn.FenceBusyWaitsMs[0]]),
                "mixed tbar_timeout + lost keeps 3-attempt cap: " + string.Join(",", mixedRig.Mf.Log));

            // Unanswered -> Busy -> Unanswered: backoff is disabled after the first non-busy failure (zero waits, 3 attempts).
            var unansFirst = new Rig();
            var unansFirstWaits = new List<int>();
            unansFirst.Mf.Next("tbar_read", "lost"); unansFirst.Mf.Next("tbar_read", "tbar_timeout"); unansFirst.Mf.Next("tbar_read", "lost");
            var uf = await TbarSignIn.DecideAsync(unansFirst.Vendor, () => false, CancellationToken.None, ms => { unansFirstWaits.Add(ms); return Task.CompletedTask; }, "");
            Check(uf.Route == TbarRoute.Off && uf.FenceAgain && unansFirstWaits.Count == 0 &&
                  unansFirst.Mf.Log.Count(l => l.StartsWith("read+fence", StringComparison.Ordinal)) == 3,
                "unanswered then busy incurs zero waits: " + string.Join(",", unansFirstWaits));

            // Late mixed outcome (Busy x3 -> lost): stops immediately on attempt 4 with no extra wait.
            var lateMixed = new Rig();
            var lateWaits = new List<int>();
            for (int i = 0; i < 3; i++) lateMixed.Mf.Next("tbar_read", "tbar_timeout");
            lateMixed.Mf.Next("tbar_read", "lost");
            var lm = await TbarSignIn.DecideAsync(lateMixed.Vendor, () => false, CancellationToken.None, ms => { lateWaits.Add(ms); return Task.CompletedTask; }, "");
            Check(lm.Route == TbarRoute.Off && lm.FenceAgain &&
                  lateMixed.Mf.Log.Count(l => l.StartsWith("read+fence", StringComparison.Ordinal)) == 4 &&
                  lateWaits.SequenceEqual(TbarSignIn.FenceBusyWaitsMs.Take(3)),
                "late mixed stops immediately on non-busy failure: " + string.Join(",", lateWaits));

            // Initially off route (unclear hello) receiving tbar_timeout: keeps 3-attempt foreground cap with zero waits.
            var offBusy = new Rig();
            var offBusyWaits = new List<int>();
            offBusy.Mf.Hello = new JsonObject { ["ok"] = false };
            for (int i = 0; i < 3; i++) offBusy.Mf.Next("tbar_read", "tbar_timeout");
            var ob = await TbarSignIn.DecideAsync(offBusy.Vendor, () => false, CancellationToken.None, ms => { offBusyWaits.Add(ms); return Task.CompletedTask; }, "");
            Check(ob.Route == TbarRoute.Off && ob.FenceAgain && offBusyWaits.Count == 0 &&
                  offBusy.Mf.Log.Count(l => l.StartsWith("read+fence", StringComparison.Ordinal)) == 3,
                "off route with tbar_timeout uses no busy backoff: " + string.Join(",", offBusyWaits));

            // Disconnect or Stop during the fence call itself never returns a decision (even if the call answers).
            bool dropped = false;
            var dropRig = new Rig();
            var dropVendor = new VendorTBar(async (type, data, ms) =>
            {
                var reply = await dropRig.Mf.Call(type, data, ms);
                if (type == "tbar_read") dropped = true;
                return reply;
            });
            Check(await Said(() => TbarSignIn.DecideAsync(dropVendor, () => dropped, CancellationToken.None, _ => Task.CompletedTask, "")) == "OBS disconnected.",
                "disconnect during answered fence throws instead of deciding");

            using var cts = new CancellationTokenSource();
            var stopRig = new Rig();
            var stopVendor = new VendorTBar(async (type, data, ms) =>
            {
                var reply = await stopRig.Mf.Call(type, data, ms);
                if (type == "tbar_read") cts.Cancel();
                return reply;
            });
            bool cancelled = false;
            try { await TbarSignIn.DecideAsync(stopVendor, () => false, cts.Token, _ => Task.CompletedTask, ""); }
            catch (OperationCanceledException) { cancelled = true; }
            Check(cancelled, "stop during answered fence throws OperationCanceledException");

            // DelayWhileConnected wakes immediately when OBS disconnects instead of sleeping the full interval.
            var disc = new TaskCompletionSource();
            var sw = System.Diagnostics.Stopwatch.StartNew();
            var sleepTask = TbarSignIn.DelayWhileConnected(disc.Task, CancellationToken.None)(5000);
            disc.SetResult();
            await sleepTask;
            sw.Stop();
            Check(sw.ElapsedMilliseconds < 1000, "DelayWhileConnected woke immediately on disconnect: " + sw.ElapsedMilliseconds + " ms");

            // Proof validation parity with TypeScript: negative epoch or wrong max is rejected.
            var badEpoch = new VendorTBar((_, _, _) => Task.FromResult(new JsonObject
                { ["ok"] = true, ["epoch"] = -1, ["throw"] = "", ["active"] = false, ["cursor"] = 0.0, ["tick"] = 0 }));
            Check(await badEpoch.FenceOutcomeAsync() == VendorTBar.FenceOutcome.Unanswered, "negative epoch ok reply rejected");
            var badRefusalEpoch = new VendorTBar((_, _, _) => Task.FromResult(new JsonObject
                { ["ok"] = false, ["error_code"] = "tbar_no_studio_mode", ["epoch"] = -1 }));
            Check(await badRefusalEpoch.FenceOutcomeAsync() == VendorTBar.FenceOutcome.Unanswered, "negative epoch refusal reply rejected");
            var badMax = new VendorTBar((_, _, _) => Task.FromResult(new JsonObject
                { ["ok"] = true, ["epoch"] = 1, ["throw"] = "", ["active"] = false, ["cursor"] = 0.0, ["tick"] = 0, ["max"] = 100 }));
            Check(await badMax.FenceOutcomeAsync() == VendorTBar.FenceOutcome.Unanswered, "wrong max reply rejected");
        }
        // Codex final review, finding 2: the T-bar off still fences (once after no answer, up to three times after an unclear
        // one); with none answered the caller fences again in the background (FenceAgain), and nothing else is sent.
        {
            var three = new Rig();
            three.Mf.Next("tbar_read", "lost"); three.Mf.Next("tbar_read", "lost"); three.Mf.Next("tbar_read", "lost");
            var d = await TbarSignIn.DecideAsync(three.Vendor, () => false, CancellationToken.None, _ => Task.CompletedTask, "");
            Check(d.Route == TbarRoute.Off && d.FenceAgain, "three sign-in fences unanswered: off, fenced again");
            var unclear = new Rig();
            unclear.Mf.Hello = new JsonObject { ["ok"] = true, ["tbar"] = 0, ["instance"] = "x" };
            d = await TbarSignIn.DecideAsync(unclear.Vendor, () => false, CancellationToken.None, _ => Task.CompletedTask, "");
            Check(d.Route == TbarRoute.Off && !d.FenceAgain && unclear.Mf.Log.SequenceEqual(["presence", "read+fence"]), "an unclear hello: off, its fence sent and answered: " + string.Join(",", unclear.Mf.Log));
            var unclearLost = new Rig();
            unclearLost.Mf.Hello = new JsonObject { ["ok"] = false };
            for (int i = 0; i < 3; i++) unclearLost.Mf.Next("tbar_read", "lost");
            d = await TbarSignIn.DecideAsync(unclearLost.Vendor, () => false, CancellationToken.None, _ => Task.CompletedTask, "");
            Check(d.Route == TbarRoute.Off && d.FenceAgain && unclearLost.Mf.Log.Count(l => l.StartsWith("read+fence", StringComparison.Ordinal)) == 3,
                "an unclear hello, its three fences unanswered: off, fenced again: " + string.Join(",", unclearLost.Mf.Log));
            var silent = new Rig();
            silent.Mf.HellosSilent = 3; silent.Mf.Next("tbar_read", "lost");
            d = await TbarSignIn.DecideAsync(silent.Vendor, () => false, CancellationToken.None, _ => Task.CompletedTask, "");
            Check(d.Route == TbarRoute.Off && d.FenceAgain && silent.Mf.Log.SequenceEqual(["presence", "presence", "presence", "read+fence !lost"]),
                "no answer to the hello: one fence, unanswered: fenced again: " + string.Join(",", silent.Mf.Log));
            // In the background: only fences, a second apart, until one is answered; then a late earlier write is refused.
            long dead = silent.Mf.Epoch; // the epoch an earlier connection's write carries
            silent.Mf.Next("tbar_read", "lost"); silent.Mf.Next("tbar_read", "tbar_timeout");
            var again = new List<int>();
            bool answered = await TbarSignIn.FenceUntilAnsweredAsync(silent.Vendor, () => false, CancellationToken.None, ms => { again.Add(ms); return Task.CompletedTask; });
            Check(answered && again.Count == 3 && again.All(w => w == TbarSignIn.OffFenceRetryMs) &&
                  silent.Mf.Log.Skip(4).SequenceEqual(["read+fence !lost", "read+fence !tbar_timeout", "read+fence"]), "fenced again until answered: " + string.Join(",", silent.Mf.Log));
            var late = await silent.Mf.Call("tbar_release", new JsonObject { ["epoch"] = dead, ["throw"] = "old", ["from"] = 409, ["end"] = "take" }, 700);
            Check((string?)late["error_code"] == "tbar_stale" && silent.Mf.Writes == 0, "an earlier write after the answered background fence is refused");
            // No such request: nothing to wait for. The connection gone: it stops.
            int asked = 0;
            var missing = new VendorTBar((_, _, _) => { asked++; return Task.FromException<JsonObject>(new ObsError("CallVendorRequest", 600, "No request was found by that name.")); });
            Check(!await TbarSignIn.FenceUntilAnsweredAsync(missing, () => false, CancellationToken.None, _ => Task.CompletedTask) && asked == 1, "no such request: stops");
            // 604 is not "no such request": the fence is asked again until it is answered.
            int asked604 = 0;
            var notMissing = new VendorTBar((_, _, _) => ++asked604 < 3
                ? Task.FromException<JsonObject>(new ObsError("CallVendorRequest", 604, "InvalidResourceState"))
                : Task.FromResult(new JsonObject { ["ok"] = true, ["epoch"] = 9, ["throw"] = "", ["active"] = false, ["cursor"] = 0.0, ["tick"] = 0 }));
            Check(await TbarSignIn.FenceUntilAnsweredAsync(notMissing, () => false, CancellationToken.None, _ => Task.CompletedTask) && asked604 == 3,
                "604 on the background fence: asked again until answered (" + asked604 + ")");
            // A move refused with 600 wrote nothing (a refusal); with 604 it may have written (uncertain).
            var move600 = new VendorTBar((_, _, _) => Task.FromException<JsonObject>(new ObsError("CallVendorRequest", 600, "No request was found by that name.")));
            bool refused600 = false;
            try { await move600.Backend().Move("throw-600", 0, 51); } catch (TbarRefusal) { refused600 = true; }
            Check(refused600 && !move600.Uncertain, "600 on a move: nothing written, not uncertain");
            var move604 = new VendorTBar((_, _, _) => Task.FromException<JsonObject>(new ObsError("CallVendorRequest", 604, "InvalidResourceState")));
            bool uncertain604 = false;
            try { await move604.Backend().Move("throw-604", 0, 51); } catch (TbarUncertain) { uncertain604 = true; }
            Check(uncertain604 && move604.Uncertain, "604 on a move: uncertain");
            int tries = 0;
            var lost = new VendorTBar((_, _, _) => { tries++; return Task.FromException<JsonObject>(new IOException("no answer")); });
            Check(!await TbarSignIn.FenceUntilAnsweredAsync(lost, () => tries >= 4, CancellationToken.None, _ => Task.CompletedTask) && tries == 4, "the connection gone: stops");
        }
        Check((await Decide(m => { m.Next("tbar_read", "lost"); m.Next("tbar_read", "tbar_no_studio_mode"); })).Route == TbarRoute.MidiFadester,
            "a fence refused from OBS's thread (Studio Mode off) still proves it");
        // FADESTER_TBAR_ROUTE=accessibility (hand tests): signs in and fences, then today's path.
        var hand = new Rig();
        var forced = await TbarSignIn.DecideAsync(hand.Vendor, () => false, CancellationToken.None, _ => Task.CompletedTask, "accessibility");
        Check(forced.Route == TbarRoute.Today && hand.Mf.Log.SequenceEqual(["presence", "read+fence"]), "the hand-test route signs in and fences first: " + string.Join(",", hand.Mf.Log));
        // A connection gone mid-hello: no decision, it throws.
        var gone = new Rig();
        gone.Mf.HelloError = new IOException("OBS disconnected.");
        Check(await Said(() => TbarSignIn.DecideAsync(gone.Vendor, () => true, CancellationToken.None, _ => Task.CompletedTask, "")) == "OBS disconnected.", "gone: no decision");
    }

    /** K9, K23: the throw's name, made at the start of a throw and journaled; an entry without it; the journal's identities. */
    static async Task JournalNames()
    {
        var rig = new Rig(); await rig.SignInAsync();
        var fader = rig.Fader();
        await fader.DispatchAsync("fader.forward");
        var first = rig.Notes.First(n => n.Held != null);
        Check(first.Durable && first.Held!.Sweep.Id.Length == 36 && rig.Mf.Record == first.Held.Sweep.Id, "K9: the throw's name is made at its start, noted durably and sent with it");
        string text = TbarJournal.Serialize(first.Held!, DateTime.UtcNow, Rig.Identity);
        var back = TbarJournal.Parse(text)!;
        Check(back.Held.Sweep.Id == first.Held!.Sweep.Id && back.Obs == Rig.Identity, "K9: the name and the identity go through the journal");
        var old = JsonNode.Parse(text)!.AsObject(); old.Remove("throw");
        Check(TbarJournal.Parse(old.ToJsonString())!.Held.Sweep.Id == "", "K9: an entry from before names reads with none");
        old["throw"] = 5; Check(TbarJournal.Parse(old.ToJsonString()) == null, "an odd name: not this bridge's file");
        old["throw"] = new string('n', 65); Check(TbarJournal.Parse(old.ToJsonString()) == null, "a name over 64: not this bridge's file");
        await fader.DispatchAsync("fader.cancel");
        // K23: host:port/mf:instance never equals host:port/pid@start, and an off T-bar has no identity.
        string mf = TbarSignIn.Identity(TbarRoute.MidiFadester, "127.0.0.1", 4455, "abc", "42@7");
        string pid = TbarSignIn.Identity(TbarRoute.Today, "127.0.0.1", 4455, "abc", "42@7");
        Check(mf == "127.0.0.1:4455/mf:abc" && pid == "127.0.0.1:4455/42@7" && TbarSignIn.Identity(TbarRoute.Off, "127.0.0.1", 4455, "abc", "42@7") == "" &&
              TbarSignIn.Identity(TbarRoute.Today, "127.0.0.1", 4455, "", "") == "", "K23: identities");
        var entry = new TbarJournal.Entry(first.Held!, DateTime.UtcNow, mf);
        Check(TbarJournal.Usable(entry, mf, DateTime.UtcNow) && !TbarJournal.Usable(entry, pid, DateTime.UtcNow) &&
              !TbarJournal.Usable(entry, "127.0.0.1:4455/mf:other", DateTime.UtcNow), "K23: a journal is acted on only for the same OBS run");
        // An entry without a name, restored on the Midi Fadester route: left to the operator, nothing written (K9).
        var r2 = new Rig(); await r2.SignInAsync();
        var f2 = r2.Fader();
        await f2.DispatchAsync("fader.forward"); await f2.DispatchAsync("fader.forward");
        var held = r2.Notes.Last(n => n.Held != null).Held!;
        var nameless = held with { Sweep = held.Sweep with { Id = "" } };
        var restored = r2.Fader(StudioFader.Memory.FromJournal(nameless, Rig.Identity));
        int writes = r2.Mf.Sent;
        string said = await restored.ResumeAsync();
        Check(said == "T-bar: " + StudioFader.JournalLeftToOperator && r2.Mf.Sent == writes && !restored.ThrowOpen, "K9: a restored throw without a name is the operator's: " + said);
    }

    /** K10: move(at, at) stays a read and compare, with today's loop: true, false (did not park), null (cannot say). */
    static async Task ReadAndCompare()
    {
        var rig = new Rig(); await rig.SignInAsync();
        var fader = rig.Fader();
        Check(await fader.SliderAtForTestAsync(0) == true, "K10: at 0, read so");
        rig.Obs.Slider = 0.5;
        long before = rig.Now;
        Check(await fader.SliderAtForTestAsync(0) == false, "K10: elsewhere: OBS did not park");
        Check((rig.Now - before) * 1000 / Stopwatch.Frequency >= 24 * 25, "K10: today's loop, 24 reads 25 ms apart");
        rig.Obs.Slider = 0;
        rig.Mf.Next("tbar_read", "lost");
        Check(await fader.SliderAtForTestAsync(0) == null, "K10: a read refused: cannot say");
        Check(rig.Requests.Count() == 0, "K10: a read and compare writes nothing");
    }

    /** K11 to K16: writing on this route (design 6, the table under "Writing"). */
    static async Task Writing()
    {
        // K11: a full trigger pull from rest: the opening move 0 to 1023, noted as a first move, then the release from 1023.
        {
            var rig = new Rig(); await rig.SignInAsync();
            var fader = rig.Fader();
            Check(await fader.MoveToAsync(1), "the pull goes");
            Check(rig.Requests.SequenceEqual(["move 0->1023", "release 1023 take"]) && rig.Obs.Program == "b" && rig.Obs.Commits == 1 && !fader.ThrowOpen,
                "K11: open, then release: " + string.Join(",", rig.Requests));
            var opening = rig.Notes.First(n => n.Held != null);
            Check(opening.Durable && !opening.Held!.Released && StudioFader.ToSliderTick(opening.Held.Position) == 1023, "K11: the opening move is noted as a first move, durably");
            Check(rig.Notes.Any(n => n.Held is { Released: true } && n.Durable), "K11: the release is noted durably before it goes");
        }
        // K12: a release above tick 0 is one release, with no move to the rail first; a cancel from rest sends nothing.
        {
            var rig = new Rig(); await rig.SignInAsync();
            var fader = rig.Fader();
            for (int i = 0; i < 10; i++) await fader.DispatchAsync("fader.forward");
            await fader.DispatchAsync("take");
            Check(rig.Requests.Last() == "release 512 take" && !rig.Requests.Contains("move 512->1023") && rig.Obs.Program == "b" && rig.Obs.Preview == "a",
                "K12: one release from 512: " + string.Join(",", rig.Requests));
            var rest = new Rig(); await rest.SignInAsync();
            // A sweep still at rest (Position 0) with OBS's transition open: its Cancel writes nothing (the confirmation
            // that follows may wait for OBS; only what is sent counts here).
            var parked = rest.Fader(new StudioFader.Memory { Sweep = new(new("a", "b"), "Fondu-id") { Id = "n" }, Position = 0, Obs = Rig.Identity });
            rest.Mf.OwnTransition = true;
            string parkedSaid = await Said(() => parked.DispatchAsync("fader.cancel"));
            Check(!rest.Requests.Any() && rest.Mf.Sent == 0 && parkedSaid == "" && !parked.HasRememberedSweep && !parked.ThrowOpen,
                "K12: a cancel from rest sends nothing, waits for nothing and latches nothing: " + parkedSaid);
        }
        // K13: a move refused mid-throw keeps the sweep and Position, no rescue, no Studio Mode request; the next move goes on.
        {
            var rig = new Rig(); await rig.SignInAsync();
            var fader = rig.Fader();
            await fader.DispatchAsync("fader.forward"); await fader.DispatchAsync("fader.forward");
            rig.Mf.Next("tbar_move", "tbar_busy");
            string said = await Said(() => fader.DispatchAsync("fader.forward"));
            Check(said == StudioFader.InProgress && fader.Position == 0.1 && fader.ThrowOpen && !rig.Wire.Contains("SetStudioModeEnabled"), "K13: dropped: " + said);
            var last = rig.Notes.Last();
            Check(last.Held is { Released: false, LateTarget: null } h && h.Position == 0.1, "K13: the note goes back to open at Position");
            await fader.DispatchAsync("fader.forward");
            Check(fader.Position == 0.15 && rig.Requests.Last() == "move 102->153", "K13: the next move goes on from where it was");
            // A first move refused: the sweep ends, as today.
            await fader.DispatchAsync("fader.cancel");
            rig.Mf.Next("tbar_move", "tbar_no_start");
            said = await Said(() => fader.DispatchAsync("fader.forward"));
            Check(said == "Choose a different Preview scene first." && !fader.ThrowOpen && fader.Position == 0, "a first move refused ends the sweep: " + said);
            await fader.DispatchAsync("fader.forward");
            Check(fader.Position == 0.05, "and the next turn starts a throw");
            await fader.DispatchAsync("fader.cancel");
        }
        // K14: "not yours" mirrors today's refusal: the throw goes, the operator's when no held throw is being closed; nothing
        // is written after, also by a Cancel.
        foreach (bool releasing in new[] { false, true })
        {
            var rig = new Rig(); await rig.SignInAsync();
            var fader = rig.Fader();
            for (int i = 0; i < 6; i++) await fader.DispatchAsync("fader.forward");
            rig.Mf.Hand(0.6); rig.Mf.HandHolds = false; // a hand moved it and left it part-way
            string said = await Said(() => fader.DispatchAsync(releasing ? "take" : "fader.forward"));
            Check(said.StartsWith("T-bar moved; actual", StringComparison.Ordinal) && !fader.ThrowOpen && fader.Position == 0 && rig.Mf.Writes == 6,
                $"K14 ({(releasing ? "release" : "move")}): not yours, nothing carried out: {said}");
            int writes = rig.Mf.Sent;
            said = await Said(() => fader.DispatchAsync("fader.cancel"));
            Check(said == StudioFader.LeftPartWay && rig.Mf.Sent == writes, "K14: the operator's: a Cancel writes nothing: " + said);
        }
        // K15: a release refused: nothing marked released, sweep and Position kept, the note open at Position; the next press goes.
        {
            var rig = new Rig(); await rig.SignInAsync();
            var fader = rig.Fader();
            for (int i = 0; i < 4; i++) await fader.DispatchAsync("fader.forward");
            rig.Mf.Next("tbar_release", "tbar_busy");
            string said = await Said(() => fader.DispatchAsync("take"));
            Check(said == StudioFader.InProgress && fader.ThrowOpen && fader.Position == 0.2 && rig.Notes.Last().Held is { Released: false } h && h.Position == 0.2,
                "K15: refused release: " + said);
            int released = rig.Notes.FindLastIndex(n => n.Held is { Released: true });
            Check(released >= 0 && rig.Notes.Skip(released + 1).First() is { Durable: true, Held.Released: false }, "K15: the note goes back to open durably (Codex r1, 4)");
            await fader.DispatchAsync("take");
            Check(rig.Obs.Program == "b" && !fader.ThrowOpen && rig.Requests.Count(r => r.StartsWith("release")) == 2, "K15: the next press releases");
        }
        // K16: a release uncertain: remembered as released with its end and origin (never the half-way rule): a cancel from above
        // 0.5 stays a cancel and a take from below stays a take, for a close-out the app starts.
        // Codex final review, finding 1 (the owner's rule): the next Cancel's closer reads first. Still open under the dial's name
        // (the release never landed): the Cancel wins, a release to Program; a Cancel never sends a take. Ended (it landed): what
        // OBS did stands, nothing more is sent, and after a lost take the Cancel came too late.
        foreach (var (steps, action, fault, program) in new[] { (14, "fader.cancel", "lost", "a"), (6, "take", "lost", "a"), (6, "take", "landed", "b"), (14, "fader.cancel", "landed", "a") })
        {
            var rig = new Rig(); await rig.SignInAsync();
            var fader = rig.Fader();
            for (int i = 0; i < steps; i++) await fader.DispatchAsync("fader.forward");
            int tick = StudioFader.ToSliderTick(fader.Position);
            rig.Mf.Next("tbar_release", fault);
            string said = await Said(() => fader.DispatchAsync(action));
            Check(said == VendorTBar.NotConfirmed && fader.HasRememberedSweep && rig.Notes.Last().Held is { Released: true, Unanswered: true } h &&
                  (h.Position == 1) == (action == "take") && h.EarlierTarget is double e && StudioFader.ToSliderTick(e) == tick, $"K16: {action} uncertain: remembered as released: {said}");
            Check(!rig.Requests.Any(r => r.StartsWith("move") && r.EndsWith("->1023")) && !rig.Wire.Contains("SetStudioModeEnabled"), "K16: never into the old recovery");
            int sent = rig.Mf.Sent;
            said = await fader.DispatchAsync("fader.cancel");
            Check(rig.Obs.Program == program && rig.Obs.Origin == null && !fader.HasRememberedSweep, $"K16: {action} {fault}, then Cancel: Program {rig.Obs.Program}: {said}");
            Check(!rig.Requests.Any(r => r.EndsWith(" take", StringComparison.Ordinal) && action != "take"), "K16: a Cancel never sends a take");
            if (fault == "lost")
                Check(rig.Mf.Sent == sent + 1 && rig.Requests.Last() == $"release {tick} cancel" && said == "", $"K16: {action} that did not land: the Cancel wins, from the tick it was released from: {rig.Requests.Last()} {said}");
            else
                Check(rig.Mf.Sent == sent && said == (action == "take" ? "T-bar: " + StudioFader.CancelTooLate : ""), $"K16: {action} that landed: nothing more sent: {said}");
        }
        // An automatic close-out (the stop's cancel, a Cue) is not the operator's gesture: a take sent before whose answer was
        // lost goes to its own end.
        {
            var rig = new Rig(); await rig.SignInAsync();
            var fader = rig.Fader();
            for (int i = 0; i < 6; i++) await fader.DispatchAsync("fader.forward");
            int tick = StudioFader.ToSliderTick(fader.Position);
            rig.Mf.Next("tbar_release", "lost");
            await Said(() => fader.DispatchAsync("take"));
            await fader.CancelOwnedAsync();
            Check(rig.Obs.Program == "b" && !fader.HasRememberedSweep && rig.Requests.Last() == $"release {tick} take", "K16: the stop's close-out keeps the take's own end: " + rig.Requests.Last());
        }
        // An uncertain move mid-throw: the closer, with the end the lost write was going for (as today: by where the throw was).
        foreach (bool landed in new[] { false, true })
        {
            var rig = new Rig(); await rig.SignInAsync();
            var fader = rig.Fader();
            for (int i = 0; i < 4; i++) await fader.DispatchAsync("fader.forward");
            rig.Mf.Next("tbar_move", landed ? "landed" : "lost");
            string said = await Said(() => fader.DispatchAsync("fader.forward"));
            Check(said == "The OBS T-bar slider was lost mid-throw; returned to Program automatically." && rig.Obs.Program == "a" && rig.Obs.Origin == null && !fader.ThrowOpen,
                $"an uncertain move ({(landed ? "landed" : "lost")}) goes to the closer: {said}");
            int lost = rig.Mf.Log.FindLastIndex(l => l.StartsWith("move", StringComparison.Ordinal) && l.Contains('!'));
            Check(lost >= 0 && rig.Mf.Log[lost + 1] == "read+fence", "the closer's fenced read is the next thing sent: " + string.Join(",", rig.Mf.Log.Skip(lost)));
            Check(!rig.Wire.Contains("SetStudioModeEnabled") && !rig.Wire.Contains("SetCurrentProgramScene"), "no Studio Mode toggle, no Program write: " + string.Join(",", rig.Wire));
        }
    }

    /** K17 to K20: the closer (design 4.5) for remembered and restored throws. */
    static async Task Closer()
    {
        // K17: take and cancel lost before running, in memory (the next Cancel), across a reconnect (Leave, ResumeAsync), and
        // after a restart (the journal): closed with the right end.
        foreach (bool take in new[] { false, true })
            foreach (string where in new[] { "memory", "reconnect", "restart" })
            {
                var rig = new Rig(); await rig.SignInAsync();
                string dir = Path.Combine(Path.GetTempPath(), "fadester-vendor-journal-" + Guid.NewGuid().ToString("N"));
                TbarJournal? journal = null;
                try
                {
                    journal = new TbarJournal(TbarJournal.Location(dir, 4455)) { Obs = Rig.Identity };
                    var fader = rig.Fader(journal: (h, d) => { rig.Note(h, d); return journal.Note(h, d); });
                    for (int i = 0; i < (take ? 6 : 14); i++) await fader.DispatchAsync("fader.forward");
                    rig.Mf.Next("tbar_release", "lost");
                    await Said(() => fader.DispatchAsync(take ? "take" : "fader.cancel"));
                    Check(fader.HasRememberedSweep, where + ": remembered");
                    string said;
                    if (where == "memory") said = await Said(() => fader.DispatchAsync("fader.cancel"));
                    else if (where == "reconnect")
                    {
                        var next = rig.Fader(TbarSignIn.ForObs(new DeskActions.Memory(fader.Leave(), null), Rig.Identity, _ => { })!.Fader);
                        said = await next.ResumeAsync();
                        fader = next;
                    }
                    else
                    {
                        await journal.Idle;
                        var entry = new TbarJournal(TbarJournal.Location(dir, 4455)).Read()!;
                        Check(entry.Held.Released && entry.Held.Sweep.Id.Length > 0, "restart: the journal holds the released throw with its name");
                        Check(TbarJournal.Usable(entry, Rig.Identity, DateTime.UtcNow), "restart: the same OBS run");
                        var memory = new DeskActions.Memory(StudioFader.Memory.FromJournal(entry.Held, entry.Obs), null); // as Program.LeftJournalMemory
                        var next = rig.Fader(TbarSignIn.ForObs(memory, Rig.Identity, _ => { })!.Fader);
                        said = await next.ResumeAsync();
                        Check(said == "T-bar: closed the T-bar the last run left part-way in OBS.", "restart: said " + said);
                        fader = next;
                    }
                    // The memory case is closed by the operator's Cancel, which wins over a take that never landed (Codex final
                    // review, finding 1); a reconnect and a restart close it to the release's own end.
                    Check(rig.Obs.Program == (take && where != "memory" ? "b" : "a") && rig.Obs.Origin == null && !fader.ThrowOpen, $"K17 {where} {(take ? "take" : "cancel")}: closed to the right end ({rig.Obs.Program}): {said}");
                    Check(!rig.Wire.Contains("SetStudioModeEnabled") && !rig.Wire.Contains("SetCurrentProgramScene"), $"K17 {where}: the old decision code did not run: " + string.Join(",", rig.Wire));
                }
                finally
                {
                    // The journal's background writer finishes first: a write under way holds its .tmp file open (a removal then
                    // failed on a busy CI machine).
                    if (journal != null) await journal.Idle;
                    try { if (Directory.Exists(dir)) Directory.Delete(dir, true); } catch (Exception e) when (e is IOException or UnauthorizedAccessException) { }
                }
            }
        // K18: the closer saves "released" durably before it sends, and puts it back on a plain refusal.
        {
            var rig = new Rig(); await rig.SignInAsync();
            var fader = rig.Fader();
            for (int i = 0; i < 4; i++) await fader.DispatchAsync("fader.forward");
            rig.Mf.Next("tbar_move", "lost");
            rig.Mf.Next("tbar_release", "tbar_busy");
            int notes = rig.Notes.Count;
            string said = await Said(() => fader.DispatchAsync("fader.forward"));
            var after = rig.Notes.Skip(notes).ToList();
            int released = after.FindIndex(n => n.Held is { Released: true });
            Check(released >= 0 && after[released].Durable && after.Skip(released + 1).First() is { Durable: true, Held.Released: false } && fader.HasRememberedSweep,
                "K18: saved as released durably before the release, put back when it was refused: " + said);
            // A note that cannot be saved: nothing is sent.
            rig.NoteFails = true;
            int writes = rig.Mf.Sent;
            said = await Said(() => fader.DispatchAsync("fader.cancel"));
            Check(said == StudioFader.JournalUnwritable && rig.Mf.Sent == writes && fader.HasRememberedSweep, "K18: a release whose note is not saved is not sent: " + said);
            rig.NoteFails = false;
            await fader.DispatchAsync("fader.cancel");
            Check(rig.Obs.Program == "a" && !fader.HasRememberedSweep, "and once it can be saved, the Cancel closes it");
        }
        // K19: steps 1 to 4, with the name and own-tick checks.
        {
            // A new throw at the remembered tick: the operator finished the throw and started their own there; nothing written.
            var rig = new Rig(); await rig.SignInAsync();
            var fader = rig.Fader();
            for (int i = 0; i < 8; i++) await fader.DispatchAsync("fader.forward");
            rig.Mf.Next("tbar_move", "lost");
            rig.Mf.Next("tbar_read", ""); rig.Mf.Next("tbar_read", "lost"); // the closer cannot prove its read: stop, remembered
            string said = await Said(() => fader.DispatchAsync("fader.forward"));
            Check(said == StudioFader.SliderUnreachable && fader.HasRememberedSweep, "K19 step 1: not proven, nothing written, remembered: " + said);
            int at = StudioFader.ToSliderTick(0.4);
            rig.Mf.Hand(1); rig.Mf.LetGo();           // the operator finishes it by hand
            rig.Mf.Hand(at / 1023.0); rig.Mf.HandHolds = false; // and opens their own throw at the same tick
            int writes = rig.Mf.Sent;
            said = await Said(() => fader.DispatchAsync("fader.cancel"));
            Check(said == StudioFader.LeftPartWay && rig.Mf.Sent == writes && !fader.HasRememberedSweep, "K19: a new throw at a remembered tick: nothing written: " + said);
            // The name right but the slider on a tick the fader never put it on (a fake that kept its record): the operator's.
            var r2 = new Rig(); await r2.SignInAsync();
            var f2 = r2.Fader();
            for (int i = 0; i < 4; i++) await f2.DispatchAsync("fader.forward");
            r2.Mf.Next("tbar_move", "lost"); r2.Mf.Next("tbar_read", ""); r2.Mf.Next("tbar_read", "lost");
            await Said(() => f2.DispatchAsync("fader.forward"));
            string keep = r2.Mf.Record!;
            r2.Mf.Hand(0.33); r2.Mf.HandHolds = false; r2.Mf.Record = keep;
            writes = r2.Mf.Sent;
            said = await Said(() => f2.DispatchAsync("fader.cancel"));
            Check(said == StudioFader.LeftPartWay && r2.Mf.Sent == writes, "K19: a foreign tick: nothing written");
            // Step 2: at tick 0 with nothing open the throw has ended (forgotten, quiet); open at 0 it is the operator's.
            var r3 = new Rig(); await r3.SignInAsync();
            var f3 = r3.Fader();
            for (int i = 0; i < 4; i++) await f3.DispatchAsync("fader.forward");
            r3.Mf.Next("tbar_move", "lost"); r3.Mf.Next("tbar_read", ""); r3.Mf.Next("tbar_read", "lost");
            await Said(() => f3.DispatchAsync("fader.forward"));
            r3.Mf.Hand(0); r3.Mf.LetGo();
            said = await Said(() => f3.DispatchAsync("fader.cancel"));
            Check(said == "" && !f3.HasRememberedSweep && r3.Obs.Origin == null, "K19 step 2: ended, forgotten: " + said);
        }
        // K20: no release with the slider at 0 on this route; a T-bar part-way the fader does not remember is left part-way.
        {
            var rig = new Rig(); await rig.SignInAsync();
            var fader = rig.Fader();
            rig.Mf.Hand(0.4); rig.Mf.HandHolds = false; rig.Obs.Slider = 0; // OBS's transition open, its slider at 0
            int writes = rig.Mf.Sent;
            string said = await Said(() => fader.DispatchAsync("fader.cancel"));
            Check(said == StudioFader.LeftPartWay && rig.Mf.Sent == writes && !rig.Wire.Any(), "K20: left part-way, nothing written: " + said);
        }
    }

    /** K8, X5's flag: the OBS version gate on today's path only; the closed backend (T-bar off). */
    static async Task ClosedAndVersion()
    {
        foreach (string version in new[] { "33.0.1", "34.0.0" })
            foreach (var route in new[] { TbarRoute.Today, TbarRoute.MidiFadester, TbarRoute.Off })
            {
                var rig = new Rig(); await rig.SignInAsync();
                rig.Obs.Version = version;
                var fader = rig.Fader(route: route);
                // K8, the second call site (agy r1, 9): the game controller's slide plan.
                var plan = await fader.SlidePlanAsync();
                Check((plan != null) == (route == TbarRoute.MidiFadester || (route == TbarRoute.Today && version.StartsWith("33"))), $"K8: the slide plan, {route}, OBS {version}");
                Check((rig.VersionAsked > 0) == (route == TbarRoute.Today), $"K8: only today's path asks the version ({route}: {rig.VersionAsked})");
                string said = await Said(() => fader.DispatchAsync("fader.forward"));
                bool moved = fader.ThrowOpen;
                if (route == TbarRoute.MidiFadester) Check(moved && said == "", $"K8: Midi Fadester route, OBS {version}: the T-bar works: {said}");
                else if (route == TbarRoute.Off) Check(!moved && said == VendorTBar.OffLine && rig.Mf.Sent == 0 && !rig.Wire.Any(), $"K8: T-bar off: {said}");
                else if (version.StartsWith("33")) Check(moved, "K8: today's path, OBS 33: the T-bar works");
                else Check(!moved && said == StudioFader.VersionLine, $"K8: today's path, OBS 34: {said}");
                // Re-checked after the Dial turn too, MoveAsync's call site (agy r3 note).
                Check((rig.VersionAsked > 0) == (route == TbarRoute.Today), $"K8: after the Dial turn, only today's path asked the version ({route})");
                if (moved) await fader.DispatchAsync("fader.cancel");
                // The T-bar off: Preview to Program still goes (OBS's own), and Cut.
                if (route == TbarRoute.Off)
                {
                    await fader.DispatchAsync("take");
                    Check(rig.Obs.Takes == 1, "T-bar off: Preview to Program works");
                }
            }
    }

    /** K21, K22: the carried memory stamped with the OBS it is from, and the filter before the next connection's desk. */
    static async Task Memory()
    {
        // K21: Leave stamps the identity; a reconnect to the same OBS keeps the throw (the Program.cs:2899 case) and closes it.
        var rig = new Rig(); await rig.SignInAsync();
        var fader = rig.Fader();
        for (int i = 0; i < 6; i++) await fader.DispatchAsync("fader.forward");
        var left = new DeskActions.Memory(fader.Leave(), new AudioDesk.Duck("Music", -20, -8));
        Check(left.Fader.Obs == Rig.Identity, "K21: Leave stamps the identity");
        var said = new List<string>();
        var same = TbarSignIn.ForObs(left, Rig.Identity, said.Add)!;
        Check(ReferenceEquals(same, left) && said.Count == 0, "K21: the same OBS keeps the memory whole");
        var next = rig.Fader(same.Fader);
        string line = await next.ResumeAsync();
        Check(rig.Obs.Program == "a" && rig.Obs.Origin == null, "K21: the next connection closes the throw it kept: " + line);
        // K22: every row of the filter.
        var owed = new StudioFader.Memory
        {
            Owed = new StudioFader.Owed("Coupe", "Fondu", 1), StudioOwedAt = 5, JournalOpen = true, Obs = "127.0.0.1:4455/mf:old",
            Held = new StudioFader.Held(new(new("a", "b"), "Fondu-id") { Id = "n" }, 0.4, false, null)
        };
        foreach (string now in new[] { Rig.Identity, "127.0.0.1:4455/42@7", "" })
        {
            said.Clear();
            var duck = new AudioDesk.Duck("Music", -20, -8);
            var kept = TbarSignIn.ForObs(new DeskActions.Memory(owed, duck), now, said.Add)!;
            Check(kept.Fader.Owed == null && kept.Fader.StudioOwedAt == 0 && kept.Fader.Held == null && kept.Fader.Sweep == null && kept.Fader.LeftToOperator &&
                  kept.Fader.JournalOpen && kept.Duck == duck && said.SequenceEqual(["T-bar: " + StudioFader.LeftPartWay, "T-bar: " + VendorTBar.CheckObsLine]),
                $"K22 ({(now.Length == 0 ? "not known" : now)}): owed transitions and Studio Mode dropped, the held throw left to the operator and said once, duck and journal mark kept");
            var noThrow = TbarSignIn.ForObs(new DeskActions.Memory(new StudioFader.Memory { Owed = owed.Owed, StudioOwedAt = 5, Obs = "127.0.0.1:4455/mf:old" }, duck), now, said.Add)!;
            Check(noThrow.Fader.Owed == null && noThrow.Fader.StudioOwedAt == 0 && !noThrow.Fader.LeftToOperator && said.Count == 3 && said[2] == "T-bar: " + VendorTBar.CheckObsLine,
                "K22: without a throw only the check line is said");
            said.Clear();
            TbarSignIn.ForObs(new DeskActions.Memory(new StudioFader.Memory { Obs = "127.0.0.1:4455/mf:old" }, duck), now, said.Add);
            Check(said.Count == 0, "K22: nothing owed, nothing held: nothing said");
        }
        // Not known on either side: not the same OBS.
        var unknown = TbarSignIn.ForObs(new DeskActions.Memory(new StudioFader.Memory { Owed = owed.Owed }, null), "", _ => { })!;
        Check(unknown.Fader.Owed == null, "K22: identities not known: dropped");
        // A restarted OBS with the same transition names: a cut's owed Fade is not put back on the new OBS.
        var restart = new Rig(); await restart.SignInAsync();
        restart.Obs.Transition = "Coupe";
        var carried = TbarSignIn.ForObs(new DeskActions.Memory(new StudioFader.Memory { Owed = new("Coupe", "Fondu", restart.Now), Obs = "127.0.0.1:4455/mf:old" }, null), Rig.Identity, _ => { })!;
        var afterRestart = restart.Fader(carried.Fader);
        await afterRestart.ResumeAsync();
        Check(restart.Obs.Transition == "Coupe" && !restart.Wire.Contains("SetCurrentSceneTransition"), "K22: a restarted OBS keeps its own transition");
    }

    /**
     * The transition actually in use (the pre-existing bug the designer found): obs-websocket's cursor is the selected
     * transition's, so while OBS runs a scene's own transition on output 0 it reads idle. Where the cursor comes from
     * obs-websocket (today's path, the T-bar off) OBS's own events say what runs (RunningTransitions), until its end after the
     * audio, a later start, or the fader's own throw ending, never by time or a Cancel; just after connecting, a Program scene
     * with a transition of its own holds every start until OBS shows a transition (with its own line). The Midi Fadester route
     * reads output 0 itself.
     */
    static async Task TransitionInUse()
    {
        foreach (var route in new[] { TbarRoute.Today, TbarRoute.Off })
        {
            var rig = new Rig();
            var running = new RunningTransitions();
            running.OnEvent("SceneTransitionStarted", "Fondu"); running.OnEvent("SceneTransitionEnded", "Fondu"); // OBS seen since the connection
            var fader = rig.Fader(route: route, running: running);
            running.OnEvent("SceneTransitionStarted", "Swipe"); // the Preview scene's own transition, run by OBS
            rig.Obs.Cursor = 1; // the selected Fade sits idle
            string said = await Said(() => fader.DispatchAsync("take"));
            Check(said == StudioFader.InProgress && rig.Obs.Takes == 0, $"{route}: no Preview to Program while a scene's own transition runs: {said}");
            if (route == TbarRoute.Today)
            {
                said = await Said(() => fader.DispatchAsync("fader.forward"));
                Check(said == StudioFader.InProgress && rig.Obs.Moves == 0, "today's path: no throw while it runs: " + said);
            }
            // The picture ended, the audio not yet: still running; however long, and whatever the operator's Cancel: still running.
            running.OnEvent("SceneTransitionVideoEnded", "Swipe");
            rig.Now += 600_000L * Stopwatch.Frequency / 1000;
            await Said(() => fader.DispatchAsync("fader.cancel"));
            said = await Said(() => fader.DispatchAsync("take"));
            Check(said == StudioFader.InProgress, $"{route}: still running until its end, never by time or a Cancel (Codex r2, 5): {said}");
            running.OnEvent("SceneTransitionEnded", "Swipe");
            await fader.DispatchAsync("take");
            Check(rig.Obs.Takes == 1, $"{route}: once it ended, Preview to Program works");
            // A start whose end never came is ended by the next start (OBS starts none over one still running).
            running.OnEvent("SceneTransitionStarted", "Stinger");
            running.OnEvent("SceneTransitionStarted", "Fondu");
            Check(!running.Names().Contains("Stinger"), $"{route}: a later start ends an earlier one");
            running.OnEvent("SceneTransitionEnded", "Fondu");
        }
        // The selected transition's own run is read by its cursor, and the fader's own lent Fade is forgotten once its throw
        // ends, so a Cut right after a cancelled lent-Fade throw is not held back (Sonnet r1).
        {
            var rig = new Rig();
            var running = new RunningTransitions();
            running.OnEvent("SceneTransitionEnded", "x");
            rig.Obs.Transition = "Coupe";
            var fader = rig.Fader(route: TbarRoute.Today, running: running);
            await fader.DispatchAsync("fader.forward"); // lends the Fade "Fondu"
            running.OnEvent("SceneTransitionStarted", "Fondu");
            await fader.DispatchAsync("fader.cancel");  // a cancelled manual transition: OBS may never say it ended
            Check(!running.Names().Contains("Fondu") && rig.Obs.Transition == "Coupe", "the fader's own lent Fade is forgotten when its throw ends");
            await fader.DispatchAsync("take.cut");
            Check(rig.Obs.Takes == 1, "a Cut right after goes");
        }
        // agy r2, 3: the lent Fade is forgotten on the close-out paths too: a lost slider (the recovery), and a remembered throw
        // closed on the next connection.
        foreach (string path in new[] { "recovery", "remembered" })
        {
            var rig = new Rig();
            var running = new RunningTransitions();
            running.OnEvent("SceneTransitionEnded", "x");
            rig.Obs.Transition = "Coupe";
            bool lose = false;
            Task Move(double from, double to)
            {
                if (lose && StudioFader.ToSliderTick(from) != StudioFader.ToSliderTick(to)) { lose = false; throw new IOException("Lost the OBS slider connection."); }
                return rig.Obs.NativeMove(from, to);
            }
            StudioFader Make(StudioFader.Memory? resume) =>
                new(rig.Obs.Call, 0.05, Move, resume, true, null) { Clock = () => rig.Now, DelayAsync = ms => { rig.Now += ms * Stopwatch.Frequency / 1000; return Task.CompletedTask; }, Transitions = running, SelectPolls = 4 };
            var fader = Make(null);
            for (int i = 0; i < 4; i++) await fader.DispatchAsync("fader.forward");
            running.OnEvent("SceneTransitionStarted", "Fondu");
            if (path == "recovery") { lose = true; await Said(() => fader.DispatchAsync("fader.forward")); }
            else { var next = Make(fader.Leave()); await next.ResumeAsync(); fader = next; }
            Check(!running.Names().Contains("Fondu") && rig.Obs.Origin == null, $"agy r2, 3 ({path}): the closed throw's own Fade is forgotten");
            await Said(() => fader.DispatchAsync("fader.cancel"));
            int takes = rig.Obs.Takes;
            await fader.DispatchAsync("take.cut");
            Check(rig.Obs.Takes == takes + 1, $"agy r2, 3 ({path}): a Cut goes after it");
        }
        // agy r3: the lent Fade is forgotten on the remaining end paths: the Mac host's Cancel of a remembered throw that is over,
        // a hand that took the throw to an end (the ownership check), and the put-back of the operator's transition.
        foreach (string path in new[] { "mac-cancel", "hand", "repay" })
        {
            var rig = new Rig();
            var running = new RunningTransitions();
            running.OnEvent("SceneTransitionEnded", "x");
            rig.Obs.Transition = "Coupe";
            bool lose = false;
            Task Move(double from, double to)
            {
                if (lose && StudioFader.ToSliderTick(from) != StudioFader.ToSliderTick(to)) { lose = false; throw new IOException("Lost the OBS slider connection."); }
                return rig.Obs.NativeMove(from, to);
            }
            var fader = new StudioFader(rig.Obs.Call, 0.05, Move, null, path != "mac-cancel", null)
            { Clock = () => rig.Now, DelayAsync = ms => { rig.Now += ms * Stopwatch.Frequency / 1000; return Task.CompletedTask; }, Transitions = running, SelectPolls = 4 };
            for (int i = 0; i < 4; i++) await fader.DispatchAsync("fader.forward");
            running.OnEvent("SceneTransitionStarted", "Fondu");
            if (path == "mac-cancel")
            {
                lose = true; await Said(() => fader.DispatchAsync("fader.forward")); // remembered (no automatic close-out on the Mac)
                rig.Obs.Slider = 0; rig.Obs.Program = rig.Obs.Origin!; rig.Obs.Origin = null; rig.Obs.Cursor = 0; // the operator dragged it back
                rig.Obs.Transition = "Coupe"; // the operator chose Cut again in OBS: no put-back on this Cancel
                Check(running.Names().Contains("Fondu"), "mac-cancel: still listed before the Cancel");
                await fader.DispatchAsync("fader.cancel");
            }
            else if (path == "hand")
            {
                rig.Obs.Slider = 0; rig.Obs.Program = rig.Obs.Origin!; rig.Obs.Origin = null; rig.Obs.Cursor = 0; // a hand cancelled it
                await Said(() => fader.DispatchAsync("fader.forward"));
            }
            else
            {
                // A lent Fade still owed back (carried from the last connection) with its start listed and no end: OBS takes the
                // operator's Cut back only with no transition running, so the put-back forgets it.
                await Said(() => fader.DispatchAsync("fader.cancel"));
                var claim = running.ClaimNext("Fondu");
                running.OnEvent("SceneTransitionStarted", "Fondu"); // the lent throw's own start
                rig.Obs.Transition = "Fondu";
                var lentFor = new StudioFader.Sweep(new("a", "b"), "Fondu-id") { TransitionName = "Fondu", StartClaim = claim };
                fader = new StudioFader(rig.Obs.Call, 0.05, Move, new StudioFader.Memory { Owed = new("Fondu", "Coupe", 0, Lent: true) { For = lentFor } }, true, null)
                { Clock = () => rig.Now, DelayAsync = ms => { rig.Now += ms * Stopwatch.Frequency / 1000; return Task.CompletedTask; }, Transitions = running, SelectPolls = 4 };
                Check(running.Names().Contains("Fondu"), "repay: listed before the put-back");
                await fader.SettleAsync();
                Check(rig.Obs.Transition == "Coupe", "repay: Cut put back");
            }
            Check(!running.Names().Contains("Fondu"), $"agy r3 ({path}): the lent Fade is forgotten");
            await Said(() => fader.DispatchAsync("fader.cancel"));
            int takes = rig.Obs.Takes;
            await fader.DispatchAsync("take.cut");
            Check(rig.Obs.Takes == takes + 1, $"agy r3 ({path}): a Cut goes after it");
        }
        // Codex r4: the fader forgets only its own throw's start, never a newer start of the same name: the lent Fade's throw ends
        // while a newer start of "Fondu" (a scene's own transition) is listed: that one still blocks.
        {
            var rig = new Rig();
            var running = new RunningTransitions();
            running.OnEvent("SceneTransitionEnded", "x");
            rig.Obs.Transition = "Coupe";
            var fader = new StudioFader(rig.Obs.Call, 0.05, rig.Obs.NativeMove, null, true, null)
            { Clock = () => rig.Now, DelayAsync = ms => { rig.Now += ms * Stopwatch.Frequency / 1000; return Task.CompletedTask; }, Transitions = running, SelectPolls = 4 };
            for (int i = 0; i < 4; i++) await fader.DispatchAsync("fader.forward"); // lends "Fondu"
            running.OnEvent("SceneTransitionStarted", "Fondu"); // the throw's own start
            running.OnEvent("SceneTransitionStarted", "Fondu"); // a newer start of the same name
            await Said(() => fader.DispatchAsync("fader.cancel")); // ends the throw and puts Cut back: two forget paths
            Check(running.Names().Contains("Fondu"), "Codex r4: the newer same-named start is still listed");
            string said = await Said(() => fader.DispatchAsync("take.cut"));
            Check(said == StudioFader.InProgress && rig.Obs.Takes == 0, "Codex r4: and still blocks: " + said);
            running.OnEvent("SceneTransitionEnded", "Fondu");
            await fader.DispatchAsync("take.cut");
            Check(rig.Obs.Takes == 1, "Codex r4: once it ended, a Cut goes");
        }
        // Codex r5: forgetting goes by the throw's exact start, attributed when it arrived; however many starts came since (well
        // past any history), a newer start of the same name is never taken for it, and a claim that never got its start forgets
        // nothing.
        {
            var running = new RunningTransitions();
            var claim = running.ClaimNext("Fondu");
            running.OnEvent("SceneTransitionStarted", "Fondu");                     // the throw's own start
            for (int i = 0; i < 200; i++) running.OnEvent("SceneTransitionStarted", "Other " + i);
            running.OnEvent("SceneTransitionStarted", "Fondu");                     // a newer one, long after
            running.Forget(claim);
            Check(running.Names().Contains("Fondu"), "Codex r5: a newer same-named start after a long history stays");
            var own = running.ClaimNext("Fondu");
            running.OnEvent("SceneTransitionStarted", "Fondu");
            running.Forget(own);
            Check(!running.Names().Contains("Fondu"), "Codex r5: the throw's own exact start is forgotten");
            var never = running.ClaimNext("Fondu");
            running.Forget(never);
            running.OnEvent("SceneTransitionStarted", "Fondu");
            Check(running.Names().Contains("Fondu") && never.Seq == null, "Codex r5: a claim that never got its start forgets nothing and stops waiting");
        }
        // Codex r6: a throw that never opened gives up its claim, and a newer throw's claim replaces one still waiting: a later
        // throw's start is never given to an earlier claim.
        {
            var running = new RunningTransitions();
            var stale = running.ClaimNext("Fondu");
            var next = running.ClaimNext("Fondu");
            running.OnEvent("SceneTransitionStarted", "Fondu");
            Check(stale.Seq == null && next.Seq != null, "Codex r6: the newest claim gets the start, not a stale one");
            var dropped = running.ClaimNext("Swipe");
            running.Release(dropped);
            running.OnEvent("SceneTransitionStarted", "Swipe");
            Check(dropped.Seq == null && running.Names().Contains("Swipe"), "Codex r6: a released claim gets no start");
        }
        // Through the fader: a first move refused (the throw never opened), then a throw that opens: that throw's own start is
        // forgotten when it ends, and Cut goes.
        {
            var rig = new Rig();
            var running = new RunningTransitions();
            running.OnEvent("SceneTransitionEnded", "x");
            rig.Obs.Transition = "Coupe";
            int calls = 0;
            Task Move(double from, double to)
            {
                if (StudioFader.ToSliderTick(from) != StudioFader.ToSliderTick(to) && ++calls == 1) throw new NativeRefusal("native T-bar disabled or range changed");
                return rig.Obs.NativeMove(from, to);
            }
            var fader = new StudioFader(rig.Obs.Call, 0.05, Move, null, true, null)
            { Clock = () => rig.Now, DelayAsync = ms => { rig.Now += ms * Stopwatch.Frequency / 1000; return Task.CompletedTask; }, Transitions = running, SelectPolls = 4 };
            string said = await Said(() => fader.DispatchAsync("fader.forward"));
            Check(said.Length > 0 && !fader.ThrowOpen, "Codex r6: the first move refused, the throw never opened: " + said);
            await fader.DispatchAsync("fader.forward"); // opens, lending "Fondu" again
            running.OnEvent("SceneTransitionStarted", "Fondu"); // this throw's own start
            await fader.DispatchAsync("fader.cancel");
            Check(!running.Names().Contains("Fondu"), "Codex r6: the throw that opened forgets its own start");
            await fader.DispatchAsync("take.cut");
            Check(rig.Obs.Takes == 1, "Codex r6: and a Cut goes");
        }
        // Codex r5: a lent Fade's put-back that OBS refuses keeps the throw on the debt; the retry that succeeds forgets its start.
        {
            var rig = new Rig();
            var running = new RunningTransitions();
            running.OnEvent("SceneTransitionEnded", "x");
            var claim = running.ClaimNext("Fondu");
            running.OnEvent("SceneTransitionStarted", "Fondu");
            rig.Obs.Transition = "Fondu";
            bool drop = true; // OBS ignores the selection, as while a transition runs
            Task<JsonObject> Rpc(string name, JsonObject? data) =>
                drop && name == "SetCurrentSceneTransition" ? Task.FromResult(new JsonObject()) : rig.Obs.Call(name, data);
            var lentFor = new StudioFader.Sweep(new("a", "b"), "Fondu-id") { TransitionName = "Fondu", StartClaim = claim };
            var fader = new StudioFader(Rpc, 0.05, rig.Obs.NativeMove, new StudioFader.Memory { Owed = new("Fondu", "Coupe", 0, Lent: true) { For = lentFor } }, true, null)
            { Clock = () => rig.Now, DelayAsync = ms => { rig.Now += ms * Stopwatch.Frequency / 1000; return Task.CompletedTask; }, Transitions = running, SelectPolls = 4 };
            string said = await Said(() => fader.SettleAsync());
            Check(said.StartsWith("OBS is still on Fondu", StringComparison.Ordinal) && running.Names().Contains("Fondu"), "Codex r5: the refused put-back: still owed, still listed: " + said);
            drop = false;
            await fader.SettleAsync();
            Check(rig.Obs.Transition == "Coupe" && !running.Names().Contains("Fondu"), "Codex r5: the retry puts Cut back and forgets the lent throw's start");
        }
        // Just connected, before OBS has shown any transition: a Program scene with a transition of its own (not the selected one)
        // may still be running it, however long: nothing starts until OBS shows a transition (Codex r2, 5). Its own transition
        // being the selected one, or none: at once; and a Cut or a lent Fade after the borrow is not held back (agy r2, 2).
        {
            var rig = new Rig();
            var running = new RunningTransitions();
            rig.Obs.Override = "Swipe"; rig.Obs.OverrideDuration = 2000;
            var fader = rig.Fader(route: TbarRoute.Today, running: running);
            string said = await Said(() => fader.DispatchAsync("take"));
            rig.Now += 600_000L * Stopwatch.Frequency / 1000;
            string later = await Said(() => fader.DispatchAsync("take"));
            Check(said == StudioFader.ProgramOwnTransition && later == StudioFader.ProgramOwnTransition && rig.Obs.Takes == 0,
                "just connected, Program has its own transition: nothing starts, however long, with its own line: " + later);
            string dial = await Said(() => fader.DispatchAsync("fader.forward"));
            Check(dial == StudioFader.ProgramOwnTransition && rig.Obs.Moves == 0, "and a Dial turn says the same: " + dial);
            // A real transition in progress (the cursor part-way) still says the Cancel line, not this one.
            rig.Obs.Cursor = 0.4;
            string moving = await Said(() => fader.DispatchAsync("take"));
            Check(moving == StudioFader.InProgress, "a transition in progress keeps the Cancel line: " + moving);
            rig.Obs.Cursor = 0;
            running.OnEvent("SceneTransitionStarted", "Fondu"); running.OnEvent("SceneTransitionEnded", "Fondu"); // the operator clicked Transition
            rig.Obs.Override = null;
            await fader.DispatchAsync("take");
            Check(rig.Obs.Takes == 1, "once OBS showed a transition: Preview to Program goes");
            foreach (var (selected, action) in new[] { ("Fondu", "take.cut"), ("Coupe", "fader.forward") })
            {
                var fresh = new Rig();
                fresh.Obs.Transition = selected; fresh.Obs.Override = selected; fresh.Obs.OverrideScene = fresh.Obs.Program;
                var f = fresh.Fader(route: TbarRoute.Today, running: new RunningTransitions());
                string s2 = await Said(() => f.DispatchAsync(action));
                Check(s2 == "" && (action == "take.cut" ? fresh.Obs.Takes == 1 : f.ThrowOpen), $"agy r2, 2: Program's own transition is the selected {selected}: {action} goes after its borrow: {s2}");
            }
        }
        // The Midi Fadester route: output 0 runs (a scene's own transition) while obs-websocket's cursor reads idle.
        var mf = new Rig(); await mf.SignInAsync();
        var f2 = mf.Fader();
        mf.Mf.OwnTransition = true; mf.Obs.Cursor = 1;
        string busy = await Said(() => f2.DispatchAsync("fader.forward"));
        Check(busy == StudioFader.InProgress && mf.Mf.Sent == 0 && mf.Requests.All(r => !r.StartsWith("move")), "Midi Fadester route: output 0 running is in progress: " + busy);
        // A throw that started and still reads 0 (a scene's own transition after the first move) counts as open.
        mf.Mf.OwnTransition = false;
        await f2.DispatchAsync("fader.forward");
        mf.Obs.Cursor = 0; // output 0 runs, its cursor still 0
        await f2.DispatchAsync("fader.forward");
        Check(f2.Position == 0.1 && f2.ThrowOpen, "started, cursor 0: open, and the next step moves it");
        await f2.DispatchAsync("fader.cancel");
        Check(mf.Obs.Program == "a" && mf.Obs.Origin == null, "and it cancels");
    }

    /** The review round of f962917 (Codex r1, agy r1, Sonnet r1): each case names its finding. */
    static async Task ReviewRound1()
    {
        // Codex 1: the hand-test override never takes today's path after a failed hello or fence: the T-bar stays off.
        foreach (Action<FakeMidiFadester> fail in new Action<FakeMidiFadester>[]
        {
            m => { m.Next("tbar_read", "lost"); m.Next("tbar_read", "lost"); m.Next("tbar_read", "lost"); },
            m => m.HellosSilent = 3,
            m => m.Hello = new JsonObject { ["ok"] = true, ["tbar"] = "x", ["instance"] = "i" }
        })
        {
            var rig = new Rig(); fail(rig.Mf);
            var d = await TbarSignIn.DecideAsync(rig.Vendor, () => false, CancellationToken.None, _ => Task.CompletedTask, "accessibility");
            Check(d.Route == TbarRoute.Off, "Codex 1: the override keeps a failed sign-in off");
        }
        // agy 6: "tbar": null is a field present but not valid: off.
        {
            var rig = new Rig(); rig.Mf.Hello = new JsonObject { ["ok"] = true, ["tbar"] = null, ["instance"] = "i" };
            Check((await TbarSignIn.DecideAsync(rig.Vendor, () => false, CancellationToken.None, _ => Task.CompletedTask, "")).Route == TbarRoute.Off, "agy 6: tbar null: off");
        }
        // Codex 2, agy 5: a malformed read (a cursor out of range, no tick) proves nothing: not idle, not a fence.
        foreach (Action<JsonObject> spoil in new Action<JsonObject>[] { a => a["cursor"] = 2.0, a => a.Remove("tick"), a => a["tick"] = 2000, a => a.Remove("throw") })
        {
            var rig = new Rig();
            var odd = new VendorTBar(async (type, data, ms) => { var a = await rig.Mf.Call(type, data, ms); if (type == "tbar_read" && (bool?)a["ok"] == true) spoil(a); return a; });
            Check(!await odd.FenceAsync(), "Codex 2: a malformed read proves no fence");
            try { await odd.Backend().Read(false); Check(false, "a malformed read answered"); } catch (TbarRefusal) { }
            var fader = new StudioFader(rig.Rpc, 0.05, null, null, true, odd.Backend()) { DelayAsync = _ => Task.CompletedTask };
            string said = await Said(() => fader.DispatchAsync("fader.forward"));
            Check(said == StudioFader.SliderUnreachable && rig.Mf.Sent == 0, "Codex 2: a malformed read is not idle: nothing is moved: " + said);
            Check(await fader.SliderAtForTestAsync(0) == null, "agy 5: a malformed read says nothing about the slider (cannot say)");
        }
        // Codex 3, agy 5: an ok write answer missing a common field is no confirmation: uncertain, and the next thing a fence.
        foreach (string field in new[] { "epoch", "throw", "active", "cursor" })
        {
            var rig = new Rig();
            var odd = new VendorTBar(async (type, data, ms) => { var a = await rig.Mf.Call(type, data, ms); if (type == "tbar_move") a.Remove(field); return a; });
            Check(await odd.FenceAsync(), "fence");
            try { await odd.Backend().Move("t", 0, 51); Check(false, "a write answer without " + field + " was taken as written"); } catch (TbarUncertain) { }
            int at = rig.Mf.Log.Count;
            await odd.Backend().Read(false);
            Check(odd.Uncertain == false && rig.Mf.Log[at] == "read+fence", $"Codex 3: without {field}: uncertain, the next read fenced");
        }
        // Codex r2, 4 and agy r2, 1: a refused release never closes to its end. Its undoing not saved: latched, the throw still
        // open in memory, and the next Cancel cancels. Its note not saved before it went: nothing went, nothing marked. A crash
        // between the note and the answer (the disk's released entry, no Unanswered): the restart's closer closes it to Program.
        {
            var rig = new Rig(); await rig.SignInAsync();
            bool failUndo = false;
            var f = rig.Fader(journal: (h, d) => { rig.Notes.Add((h, d)); return !(failUndo && d && h is { Released: false }); });
            for (int i = 0; i < 4; i++) await f.DispatchAsync("fader.forward");
            rig.Mf.Next("tbar_release", "tbar_busy");
            failUndo = true;
            string said = await Said(() => f.DispatchAsync("take"));
            failUndo = false;
            Check(said == StudioFader.JournalUnwritable && f.ThrowOpen && !f.HasRememberedSweep && f.Position == 0.2, "Codex r2, 4: undoing not saved: latched, still open: " + said);
            said = await Said(() => f.DispatchAsync("fader.forward"));
            Check(said.StartsWith("The previous transition changed", StringComparison.Ordinal), "and the latch holds the next move: " + said);
            await f.DispatchAsync("fader.cancel");
            Check(rig.Obs.Program == "a" && rig.Obs.Origin == null && rig.Obs.Commits == 0, "Codex r2, 4: the Cancel cancels, never the refused take");
        }
        {
            var rig = new Rig(); await rig.SignInAsync();
            bool failRelease = false;
            var f = rig.Fader(journal: (h, d) => { rig.Notes.Add((h, d)); return !(failRelease && d && h is { Released: true }); });
            for (int i = 0; i < 4; i++) await f.DispatchAsync("fader.forward");
            failRelease = true;
            string said = await Said(() => f.DispatchAsync("take"));
            failRelease = false;
            Check(said == StudioFader.JournalUnwritable && f.ThrowOpen && f.Position == 0.2 && !rig.Requests.Any(r => r.StartsWith("release")), "agy r2, 1: the release's note not saved: nothing went, nothing marked: " + said);
            await f.DispatchAsync("fader.cancel");
            Check(rig.Obs.Program == "a" && rig.Obs.Commits == 0, "agy r2, 1: a later Cancel cancels");
        }
        foreach (bool unanswered in new[] { false, true })
        {
            var rig = new Rig(); await rig.SignInAsync();
            var f = rig.Fader();
            for (int i = 0; i < 4; i++) await f.DispatchAsync("fader.forward");
            var open = rig.Notes.Last(n => n.Held != null).Held!;
            // What a crash left: the take's note, sent or not (unanswered: it went and got no answer).
            var onDisk = new StudioFader.Held(open.Sweep, 1, true, null, open.Position) { Also = [.. open.Spots()], Unanswered = unanswered };
            var restored = TbarJournal.Parse(TbarJournal.Serialize(onDisk, DateTime.UtcNow, Rig.Identity))!;
            Check(restored.Held.Unanswered == unanswered, "the journal keeps Unanswered");
            var next = rig.Fader(StudioFader.Memory.FromJournal(restored.Held, restored.Obs));
            await next.ResumeAsync();
            Check(rig.Obs.Origin == null && rig.Obs.Program == (unanswered ? "b" : "a"),
                $"Codex r2, 4: after a crash, a released entry {(unanswered ? "that went unanswered closes to its end" : "the disk cannot tell from a refused one closes to Program")}");
        }
        // agy 1: a refused read during a mid-throw step (also the gate's refusal) drops the step: the throw stays, no latch.
        foreach (string action in new[] { "fader.forward", "take", "fader.cancel" })
        {
            var rig = new Rig(); await rig.SignInAsync();
            var fader = rig.Fader();
            for (int i = 0; i < 4; i++) await fader.DispatchAsync("fader.forward");
            rig.Mf.Next("tbar_read", action == "fader.cancel" ? "left" : "tbar_timeout");
            int sent = rig.Mf.Sent;
            string said = await Said(() => fader.DispatchAsync(action));
            Check(said.Length > 0 && fader.ThrowOpen && fader.Position == 0.2 && !fader.HasRememberedSweep && rig.Mf.Sent == sent, $"agy 1 ({action}): dropped, the throw kept: {said}");
            await fader.DispatchAsync("fader.forward");
            Check(fader.Position == 0.25, $"agy 1 ({action}): no latch, the next step goes");
            await fader.DispatchAsync("fader.cancel");
        }
        // agy 3: a take from rest whose release was refused: the next full pull, or a forward turn, releases it.
        foreach (bool pull in new[] { true, false })
        {
            var rig = new Rig(); await rig.SignInAsync();
            var fader = rig.Fader();
            rig.Mf.Next("tbar_release", "tbar_busy");
            await Said(() => fader.MoveToAsync(1));
            Check(fader.ThrowOpen && fader.Position == 1 && rig.Obs.Origin != null, "agy 3: open at 1023 after the refused release");
            if (pull) await fader.MoveToAsync(1); else await fader.DispatchAsync("fader.forward");
            Check(!fader.ThrowOpen && rig.Obs.Program == "b" && rig.Obs.Origin == null && rig.Requests.Count(r => r.StartsWith("release 1023 take", StringComparison.Ordinal)) == 2,
                $"agy 3 ({(pull ? "pull" : "forward")}): released: {string.Join(",", rig.Requests)}");
        }
        // agy 4: the Mac host's resume keeps a carried throw only under its own name and tick.
        foreach (string how in new[] { "ours", "operator's new throw at the same tick", "ended" })
        {
            var rig = new Rig(); await rig.SignInAsync();
            var fader = rig.Fader(auto: false);
            for (int i = 0; i < 6; i++) await fader.DispatchAsync("fader.forward");
            var memory = fader.Leave();
            if (how != "ours") { rig.Mf.Hand(1); rig.Mf.LetGo(); }
            if (how.StartsWith("operator's")) { rig.Mf.Hand(0.3); rig.Mf.HandHolds = false; }
            var next = rig.Fader(memory, auto: false);
            string said = await next.ResumeWithoutWritingAsync();
            int sent = rig.Mf.Sent;
            if (how == "ours") Check(next.ThrowOpen && said.Contains("still part-way"), "agy 4: our own carried throw is kept");
            else
            {
                Check(!next.ThrowOpen && said == (how == "ended" ? "" : "T-bar: " + StudioFader.LeftPartWay), $"agy 4 ({how}): not kept: {said}");
                await Said(() => next.DispatchAsync("fader.forward"));
                Check(how == "ended" || rig.Mf.Sent == sent, $"agy 4 ({how}): nothing moved under the operator's throw");
            }
        }
        // agy 10, Sonnet 5: a carried throw that had ended before the reconnect: no "back to Program" line.
        {
            var rig = new Rig(); await rig.SignInAsync();
            var fader = rig.Fader();
            for (int i = 0; i < 4; i++) await fader.DispatchAsync("fader.forward");
            var memory = fader.Leave();
            rig.Mf.Hand(0); rig.Mf.LetGo();
            string said = await rig.Fader(memory).ResumeAsync();
            Check(said == "", "agy 10: an ended carried throw is forgotten without a line: " + said);
        }
        // Sonnet 1 and Codex r2, 8 (decided fail closed): identity not known on either side, whatever the host and port: the
        // owed transition, Studio Mode and the throw all go, and the operator is asked to check.
        {
            var held = new StudioFader.Held(new(new("a", "b"), "Fondu-id") { Id = "n" }, 0.4, false, null);
            var mem = new DeskActions.Memory(new StudioFader.Memory { Owed = new("Coupe", "Fondu", 1), StudioOwedAt = 9, Held = held, Obs = "", Endpoint = "127.0.0.1:4455" }, null);
            var said = new List<string>();
            var same = TbarSignIn.ForObs(mem, "", said.Add, "127.0.0.1:4455")!;
            Check(same.Fader.Owed == null && same.Fader.StudioOwedAt == 0 && same.Fader.Held == null && same.Fader.LeftToOperator &&
                  said.SequenceEqual(["T-bar: " + StudioFader.LeftPartWay, "T-bar: " + VendorTBar.CheckObsLine]),
                "Codex r2, 8 (decided fail closed): identity unknown, same endpoint: the debt goes too, and the operator is asked to check once");
            var other = TbarSignIn.ForObs(mem, "", _ => { }, "127.0.0.1:4456")!;
            Check(other.Fader.Owed == null && other.Fader.StudioOwedAt == 0, "Sonnet 1: another endpoint: all goes");
            var known = TbarSignIn.ForObs(mem with { Fader = new StudioFader.Memory { Owed = new("Coupe", "Fondu", 1), Obs = "127.0.0.1:4455/1@2", Endpoint = "127.0.0.1:4455" } },
                "127.0.0.1:4455/3@4", _ => { }, "127.0.0.1:4455")!;
            Check(known.Fader.Owed == null, "Sonnet 1: both known and different (a restarted OBS): all goes");
            var rig = new Rig(); await rig.SignInAsync();
            Check(rig.Fader().Leave().Endpoint == "127.0.0.1:4455", "Sonnet 1: Leave stamps the endpoint");
        }
        // Sonnet nit: the one way in passes Studio Mode only when it is explicitly turned on.
        {
            var sent = new List<string>();
            var guarded = StudioFader.OneWayIn((name, _) => { sent.Add(name); return Task.FromResult(new JsonObject()); });
            foreach (var data in new JsonObject?[] { null, new(), new() { ["studioModeEnabled"] = "true" }, new() { ["studioModeEnabled"] = 1 } })
            {
                try { await guarded("SetStudioModeEnabled", data); Check(false, "an odd Studio Mode value passed"); } catch (IOException) { }
            }
            Check(sent.Count == 0, "Sonnet nit: only an explicit true passes");
        }
    }

    /** K7: the one way in refuses both requests before they are written; K6's backend side is in Program.CheckTbarRoute. */
    static async Task GuardAndLog()
    {
        var sent = new List<string>();
        var guarded = StudioFader.OneWayIn((name, _) => { sent.Add(name); return Task.FromResult(new JsonObject()); });
        foreach (var (name, data) in new (string, JsonObject?)[] { ("SetTBarPosition", new() { ["position"] = 0.5, ["release"] = true }), ("SetStudioModeEnabled", new() { ["studioModeEnabled"] = false }) })
        {
            try { await guarded(name, data); Check(false, name + " went through the one way in"); }
            catch (IOException e) { Check(ObsCall.WasNotSent(e), name + ": refused as never sent"); }
        }
        await guarded("SetStudioModeEnabled", new() { ["studioModeEnabled"] = true });
        await guarded("GetSceneList", null);
        Check(sent.SequenceEqual(["SetStudioModeEnabled", "GetSceneList"]), "K7: Studio Mode on and reads pass; the two never: " + string.Join(",", sent));
    }

    // ---- K19's fuzz: never write under a hand, on the Midi Fadester route -------------------------------------------------

    internal const int FuzzRuns = 3000, FuzzSteps = 30;
    /** Ticks the fader itself can write: the fuzz hand stays off them (as StudioFaderFuzz: a hand there cannot be told from it). */
    static readonly HashSet<int> HandTicksAvoid = [.. Enumerable.Range(0, 81).Select(k => StudioFader.ToSliderTick(k * 0.0125))];

    /**
     * Random runs on the Midi Fadester route (half with the automatic close-out, Windows; half without, the Mac host): Dial
     * turns, trigger pulls, Preview to Program, Cancel, reconnects, another app's fence, a hand that drags OBS's slider and lets
     * go, OBS's own transition; faults on the backend (a request lost before it lands, landed with its answer lost, never sent,
     * refused). Invariants: nothing is carried out while a hand holds the slider; OBS never receives SetTBarPosition or
     * Studio Mode off; at the end, faults off and the hand gone, after up to three Cancels (Windows) OBS is at rest, or the
     * T-bar is the operator's and they were told.
     */
    internal static async Task<string> FuzzAsync(int runs = FuzzRuns)
    {
        int atRest = 0, told = 0, handEnd = 0;
        for (int run = 0; run < runs; run++)
        {
            var rnd = new Random(run);
            bool auto = run % 2 == 0;
            var rig = new Rig();
            await rig.SignInAsync();
            var fader = rig.Fader(auto: auto);
            var log = new StringBuilder();
            bool leftTold = false, others = false;
            async Task Act(string what, Func<Task> act)
            {
                log.Append(' ').Append(what);
                try { await act(); }
                catch (Exception e) when (e is InvalidOperationException or IOException)
                {
                    if (e.Message is StudioFader.LeftPartWay or StudioFader.JournalLeftToOperator || e.Message.Contains(StudioFader.LeftPartWay)) leftTold = true;
                    log.Append('!');
                }
            }
            for (int step = 0; step < FuzzSteps; step++)
            {
                double p = rnd.NextDouble();
                if (rnd.NextDouble() < 0.15)
                {
                    string type = rnd.Next(3) switch { 0 => "tbar_move", 1 => "tbar_release", _ => "tbar_read" };
                    string fault = rnd.Next(5) switch { 0 => "lost", 1 => "landed", 2 => "notsent", 3 => "tbar_busy", _ => "tbar_stale" };
                    if (type == "tbar_read" && fault == "landed") fault = "lost";
                    rig.Mf.Next(type, fault);
                }
                if (p < 0.30) await Act("fwd", () => fader.DispatchAsync(rnd.Next(4) == 0 ? "fader.fineForward" : "fader.forward"));
                else if (p < 0.40) await Act("back", () => fader.DispatchAsync("fader.back"));
                else if (p < 0.50) { double t = Math.Round(rnd.NextDouble() * 20) / 20; await Act("pull" + t, () => fader.MoveToAsync(t)); }
                else if (p < 0.57) await Act("take", () => fader.DispatchAsync("take"));
                else if (p < 0.65) await Act("cancel", () => fader.DispatchAsync("fader.cancel"));
                else if (p < 0.70)
                {
                    log.Append(" reconnect");
                    var memory = TbarSignIn.ForObs(new DeskActions.Memory(fader.Leave(), null), Rig.Identity, _ => { })!;
                    rig.NewConnection();
                    if (!await rig.Vendor.FenceAsync()) { log.Append(" fence-failed"); rig.Mf.Clear(); Check(await rig.Vendor.FenceAsync(), "fence"); }
                    fader = rig.Fader(memory.Fader, auto);
                    if (auto) await Act("resume", async () => await fader.ResumeAsync());
                    else await Act("resume", async () => await fader.ResumeWithoutWritingAsync());
                }
                else if (p < 0.74) { log.Append(" fence"); rig.Mf.Epoch++; } // another app fenced
                else if (p < 0.82 && !rig.Mf.HandHolds && !rig.Mf.OwnTransition)
                {
                    int tick;
                    do tick = rnd.Next(1, 1023); while (HandTicksAvoid.Contains(tick));
                    log.Append(" hand" + tick); others = true;
                    rig.Mf.Hand(tick / 1023.0);
                }
                else if (p < 0.88 && rig.Mf.HandHolds)
                {
                    if (rnd.Next(2) == 0) rig.Mf.Hand(rnd.Next(2) == 0 ? 0 : 1);
                    log.Append(" letgo"); rig.Mf.LetGo();
                }
                else if (p < 0.91 && !rig.Mf.HandHolds && rig.Obs.Origin == null && rig.Obs.Program != rig.Obs.Preview)
                {
                    log.Append(" obs-transition"); others = true;
                    rig.Mf.OwnTransition = true;
                }
                else if (rig.Mf.OwnTransition)
                {
                    log.Append(" obs-transition-end");
                    rig.Mf.OwnTransition = false; (rig.Obs.Program, rig.Obs.Preview) = (rig.Obs.Preview, rig.Obs.Program); rig.Obs.Cursor = 1;
                }
                if (rig.Mf.WritesUnderHand > 0) throw new InvalidOperationException($"T-bar fuzz, run {run}: a write under a hand:{log}");
                if (rig.Mf.CloserMisses > 0) throw new InvalidOperationException($"T-bar fuzz, run {run}: the closer sent a release for a throw not its own:{log}");
            }
            // The end: faults off, the hand and OBS's own transition gone; on Windows up to three Cancels, on the Mac one.
            rig.Mf.Clear();
            if (rig.Mf.HandHolds) { handEnd++; continue; }
            if (rig.Mf.OwnTransition) { rig.Mf.OwnTransition = false; (rig.Obs.Program, rig.Obs.Preview) = (rig.Obs.Preview, rig.Obs.Program); rig.Obs.Cursor = 1; }
            for (int i = 0; i < (auto ? 3 : 1) && (rig.Obs.Origin != null || fader.ThrowOpen); i++) await Act("end-cancel", () => fader.DispatchAsync("fader.cancel"));
            bool rest = rig.Obs.Origin == null && StudioFader.ToSliderTick(rig.Obs.Slider) == 0;
            if (rest) atRest++;
            else if (leftTold || others || !auto) told++;
            else throw new InvalidOperationException($"T-bar fuzz, run {run}: left open with nothing said (slider {StudioFader.ToSliderTick(rig.Obs.Slider)}, record {rig.Mf.Record}):{log}");
        }
        return $"PASS: T-bar Midi Fadester route fuzz: {runs} runs x {FuzzSteps} steps, no write under a hand; at rest {atRest}, the operator's {told}, hand at the end {handEnd}.";
    }
}
