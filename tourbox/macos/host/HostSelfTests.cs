// SPDX-License-Identifier: GPL-2.0-or-later
using System.Text.Json.Nodes;

namespace Fadester.TourBox;

internal static class HostSelfTests
{
    static void Check(bool condition, string message)
    {
        if (!condition) throw new InvalidOperationException("Host check: " + message);
    }
    static async Task Refused(Func<Task> action)
    {
        try { await action(); }
        catch (Exception error) when (error is InvalidOperationException or IOException) { return; }
        throw new InvalidOperationException("Host check: expected guarded refusal.");
    }
    static HostCommand Pop(CommandIngress ingress)
    {
        Check(ingress.Commands.Reader.TryRead(out var command), "expected queued command");
        return command!;
    }
    internal static async Task Run()
    {
        MacDevelopmentHost.CheckControlFrames();
        await MacDevelopmentHost.CheckGuardedOutput();
        long time = 1000, unix = 100000;
        var ingress = new CommandIngress(() => time, () => unix);
        Check(!ingress.SubmitLine("action take", out _), "offline input rejected");
        int first = ingress.Activate();
        Check(ingress.SubmitLine("action fader.forward", out _), "manual input admitted");
        var original = Pop(ingress);
        time += 180; Check(ingress.Fresh(original), "rotary boundary retained");
        time++; Check(!ingress.Fresh(original), "old rotary discarded");
        Check(!ingress.SubmitEvent("music.up", first, unix - 181, out _), "source callback age retained");
        Check(!ingress.SubmitEvent("take", first, unix + 101, out _), "future callback refused");
        Check(ingress.SubmitEvent("music.up", first, unix - 150, out _), "recent callback accepted");
        var partlyAged = Pop(ingress); time += 31;
        Check(!ingress.Fresh(partlyAged), "source and local queue ages accumulate");
        foreach (string action in new[] { "content.down", "preview.next", "media.previous", "transition.longer", "mix.down", "fader.fineBack" })
            Check(CommandIngress.Lifetime(action) == 180, "all relative rotary families expire promptly");
        Check(CommandIngress.Lifetime("take") == 1500, "button deadline");
        foreach (string bad in new[] { "action StartStream", "action take extra", " action take", "event -1 100000 take", "event 1 NaN take", "action take\t", new string('a', 257) })
            Check(!ingress.SubmitLine(bad, out _), "malformed/unknown input rejected");
        ingress.Disarm();
        Check(!ingress.Current(original), "disarm invalidates queued work");
        int second = ingress.Activate();
        Check(second > first && !ingress.SubmitEvent("take", first, unix, out _), "reconnect rejects old generation");
        ingress.Disarm(first);
        Check(ingress.Generation == second, "late old helper exit cannot disarm replacement connection");
        Check(ingress.SubmitLine($"event {second} {unix} preview.status", out _), "physical helper protocol");
        _ = Pop(ingress);
        Check(MacShortcutInput.TryParseEvent($"event {second} {unix - 150} fader.forward", DeskActions.Supported, out var nativeEvent), "real native transport event parser");
        Check(CommandIngress.Lifetime("vjster.loop.video") == 1500 && CommandIngress.Lifetime("vjster.loop.ab") == 1500 &&
              MacShortcutInput.TryParseEvent($"event {second} {unix} vjster.loop.video", DeskActions.Supported, out _) &&
              MacShortcutInput.TryParseEvent($"event {second} {unix} vjster.loop.ab", DeskActions.Supported, out _),
              "Mac host accepts vjster.loop.video and vjster.loop.ab with button lifetime");
        Check(ingress.SubmitEvent(nativeEvent!.Action, nativeEvent.Generation, nativeEvent.UnixMs, out _), "native event bridge");
        var nativeCommand = Pop(ingress); time += 31;
        Check(!ingress.Fresh(nativeCommand), "native callback timestamp is never refreshed by host integration");
        Check(!MacShortcutInput.TryParseEvent($"event {second} {unix} StartStream", DeskActions.Supported, out _), "unsupported input cannot reach host");
        for (int i = 0; i < 64; i++) Check(ingress.SubmitLine("action preview.status", out _), "bounded capacity");
        Check(!ingress.SubmitLine("action take", out _), "overflow rejected instead of buffered elsewhere");
        while (ingress.Commands.Reader.TryRead(out _)) { }

        Check(ingress.SubmitLine("action music.duck", out _), "ramp input");
        var permit = new DispatchPermit(ingress, Pop(ingress));
        permit.Check(write: true); time += 2000;
        permit.Check(write: true); // An accepted timed fade is not a new old input.
        ingress.Disarm();
        await Refused(() => { permit.Check(write: true); return Task.CompletedTask; });

        // Exercise the real DeskActions + StudioFader path, not a copied fader.
        time = 1000; unix = 100000; int generation = ingress.Activate();
        // Writes and reads are counted apart: before every sweep the fader reads the slider once (an equal-value call).
        var calls = new List<string>(); int nativeCalls = 0, nativeWrites = 0;
        bool expireOnScenes = true, failNative = false, changeGeneration = false;
        Task<JsonObject> Rpc(string method, JsonObject? args)
        {
            calls.Add(method);
            if (method == "GetSceneList" && expireOnScenes) time += 181;
            if (method == "GetSceneList" && changeGeneration) ingress.Disarm();
            return Task.FromResult<JsonObject>(method switch
            {
                "GetVersion" => new() { ["obsVersion"] = "33.0.1" },
                "GetStudioModeEnabled" => new() { ["studioModeEnabled"] = true },
                "GetSceneList" => new() { ["currentProgramSceneUuid"] = "a", ["currentPreviewSceneUuid"] = "b", ["currentProgramSceneName"] = "Fixture A", ["currentPreviewSceneName"] = "Fixture B" },
                "GetCurrentSceneTransitionCursor" => new() { ["transitionCursor"] = nativeWrites > 0 ? 0.05d : 0d },
                "GetCurrentSceneTransition" => new() { ["transitionKind"] = "fade_transition", ["transitionName"] = "Fade", ["transitionUuid"] = "fade" },
                "GetSceneSceneTransitionOverride" => new() { ["transitionName"] = "" },
                _ => throw new InvalidOperationException("Unexpected fixture RPC: " + method)
            });
        }
        Task Native(double from, double to)
        {
            nativeCalls++;
            if (from != to) nativeWrites++;
            return failNative ? Task.FromException(new IOException("Synthetic native refusal")) : Task.CompletedTask;
        }
        var config = new BridgeConfig();
        var session = new HostSession(config, ingress, generation, Rpc, Native, () => true, CancellationToken.None);
        Check(ingress.SubmitLine("action fader.forward", out _), "fader admitted before slow preflight");
        await Refused(() => session.Dispatch(Pop(ingress)));
        Check(nativeWrites == 0 && calls.All(c => c.StartsWith("Get", StringComparison.Ordinal)), "late first native write blocked after OBS reads");
        expireOnScenes = false;
        Check(ingress.SubmitLine("action fader.forward", out _), "next fader tick admitted after pre-write expiry");
        Check((await session.Dispatch(Pop(ingress))).Contains("T-bar"), "pre-write expiry does not latch StudioFader needsReset");
        Check(nativeWrites == 1, "fresh tick after pre-write expiry moves native T-bar");
        nativeWrites = 0; failNative = true; calls.Clear(); int seen = nativeCalls;
        session = new HostSession(config, ingress, generation, Rpc, Native, () => true, CancellationToken.None);
        Check(ingress.SubmitLine("action fader.forward", out _), "native refusal fixture admitted");
        await Refused(() => session.Dispatch(Pop(ingress)));
        Check(nativeCalls == seen + 1 && nativeWrites == 0 && calls.All(c => c.StartsWith("Get", StringComparison.Ordinal)), "native failure has no WebSocket-only fading fallback");
        failNative = false; changeGeneration = true; calls.Clear(); seen = nativeCalls;
        session = new HostSession(config, ingress, generation, Rpc, Native, () => true, CancellationToken.None);
        Check(ingress.SubmitLine("action fader.forward", out _), "generation fixture admitted");
        await Refused(() => session.Dispatch(Pop(ingress)));
        Check(nativeCalls == seen && !calls.Contains("GetCurrentSceneTransition"), "disconnect/generation change during preflight halts dispatch");
        generation = ingress.Activate(); calls.Clear();
        session = new HostSession(config, ingress, generation, Rpc, Native, () => false, CancellationToken.None);
        Check(ingress.SubmitLine("action fader.forward", out _), "input failure fixture admitted");
        await Refused(() => session.Dispatch(Pop(ingress)));
        Check(calls.Count == 0 && nativeCalls == seen, "failed input helper prevents subsequent OBS/native access");

        changeGeneration = false; calls.Clear(); config.MicInput = "Synthetic Mic";
        var readOnly = new HostSession(config, ingress, generation, Rpc, Native, () => true, CancellationToken.None, readOnly: true, nativeRead: () => Task.FromResult(51));
        Check(ingress.SubmitLine("action host.native.status", out _), "host native readback input admitted");
        Check(await readOnly.Dispatch(Pop(ingress)) == "Native slider: 51 / 1023" && nativeCalls == seen, "native readback is independent of local fader position and does not move");
        Check(ingress.SubmitLine("action preview.status", out _), "read-only status input admitted");
        Check((await readOnly.Dispatch(Pop(ingress))).Contains("Fixture A"), "read-only status uses production getter");
        int reads = calls.Count;
        Check(ingress.SubmitLine("action take", out _), "forbidden read-only input reaches policy guard");
        await Refused(() => readOnly.Dispatch(Pop(ingress)));
        Check(calls.Count == reads, "read-only whitelist blocks action before OBS access");
        // Even an internal call bypassing Dispatch's whitelist cannot write.
        await Refused(() => readOnly.Desk.Dispatch("mic.mute"));
        await Refused(() => readOnly.Desk.Dispatch("fader.forward"));
        Check(nativeCalls == seen && nativeWrites == 0 && calls.All(c => c.StartsWith("Get", StringComparison.Ordinal)), "read-only backend refuses OBS and native writes independently");
        Check(ingress.SubmitLine("action vjster.status", out _), "read-only vjster.status admitted");
        Check(await readOnly.Dispatch(Pop(ingress)) == "VJster: disabled in read-only mode.", "read-only vjster.status reports disabled");
        Check(ingress.SubmitLine("action vjster.speed.up", out _), "read-only vjster.speed.up reaches guard");
        await Refused(() => readOnly.Dispatch(Pop(ingress)));

        // What a session leaves for the next one of the same run (a reconnect): the duck, an owed transition and a
        // part-thrown T-bar, and the next session's desk starts from it without sending anything.
        int callsBefore = calls.Count, nativeBefore = nativeCalls;
        var duck = new AudioDesk.Duck("Synthetic Music", -3, -18);
        var owedCut = new StudioFader.Owed("Cut", "Fade", System.Diagnostics.Stopwatch.GetTimestamp());
        var left = new DeskActions.Memory(new StudioFader.Memory
        {
            Owed = owedCut, Sweep = new StudioFader.Sweep(new StudioFader.Scenes("Fixture A", "Fixture B"), "fade-uuid"), Position = 0.4, Direction = -1, TakeAt = 7
        }, duck);
        var kept = MacDevelopmentHost.Carry(left);
        Check(kept.Duck == duck && kept.Fader.Owed == owedCut && kept.Fader.Sweep is not null && kept.Fader.Position == 0.4 &&
              kept.Fader.Direction == -1 && kept.Fader.TakeAt == 7, "a session leaves its duck, its owed transition and a part-thrown T-bar");
        var resumed = new HostSession(config, ingress, generation, Rpc, Native, () => true, CancellationToken.None, resume: kept);
        var again = resumed.Desk.Leave();
        Check(again.Duck == duck && again.Fader.Owed == owedCut && again.Fader.Sweep is not null && resumed.Desk.TbarPosition == 0.4,
            "the next session's desk starts with the duck, the owed transition and the part-thrown T-bar");
        Check(new HostSession(config, ingress, generation, Rpc, Native, () => true, CancellationToken.None).Desk.Leave() is { Duck: null, Fader.Owed: null },
            "a first session starts with nothing carried");
        Check(calls.Count == callsBefore && nativeCalls == nativeBefore, "carrying memory into a session sends nothing to OBS or the native T-bar");

        await CheckTbarGate();
        await CheckTbarRoute();

        var noVjster = new HostSession(config, ingress, generation, Rpc, Native, () => true, CancellationToken.None);
        Check(ingress.SubmitLine("action vjster.speed.up", out _), "disabled vjster action admitted");
        await Refused(() => noVjster.Dispatch(Pop(ingress)));

        await using var vjLink = new VjsterLink(0, null, _ => { });
        await vjLink.StartAsync();
        using var fakeExt = new System.Net.WebSockets.ClientWebSocket();
        fakeExt.Options.SetRequestHeader("Origin", "chrome-extension://abcdefghijklmnopabcdefghijklmnop");
        await fakeExt.ConnectAsync(new Uri($"ws://127.0.0.1:{vjLink.BoundPort}/"), CancellationToken.None);
        var buf = new byte[4096];
        var initMsg = await fakeExt.ReceiveAsync(buf, CancellationToken.None);
        var initObj = JsonNode.Parse(System.Text.Encoding.UTF8.GetString(buf, 0, initMsg.Count))!.AsObject();
        Check(initObj["type"]!.GetValue<string>() == "state.get", "host vjster link requests initial state");
        var withVjster = new HostSession(config, ingress, generation, Rpc, Native, () => true, CancellationToken.None, vjster: new VjsterDesk(vjLink, targetChoice: "both"));
        Check(ingress.SubmitLine("action vjster.speed.up", out _), "live vjster rotary admitted");
        var vjTask = withVjster.Dispatch(Pop(ingress));
        var stepMsg = await fakeExt.ReceiveAsync(buf, CancellationToken.None);
        var stepObj = JsonNode.Parse(System.Text.Encoding.UTF8.GetString(buf, 0, stepMsg.Count))!.AsObject();
        string replyJson = $$"""{"v":1,"id":"r1","target":"browser","type":"state","inReplyTo":"{{stepObj["id"]!.GetValue<string>()}}","rate":1.25,"rateDirect":false,"availableRates":[1,1.25],"quality":"hd1080","availableQualities":["hd1080"],"qualityAuto":false,"title":"Test","host":"www.youtube.com","playing":true,"adPlaying":false,"capabilities":["speed","quality","transport"],"pinned":false}""";
        await fakeExt.SendAsync(System.Text.Encoding.UTF8.GetBytes(replyJson), System.Net.WebSockets.WebSocketMessageType.Text, true, CancellationToken.None);
        Check(await vjTask == "Test · Video 1.25x · 1080p · playing", "HostSession routes vjster actions through VjsterDesk (the line names the video)");
        Check(ingress.SubmitLine("action vjster.speed.up", out _), "stale vjster rotary admitted before clock advance");
        var staleVj = Pop(ingress); time += 181;
        await Refused(() => withVjster.Dispatch(staleVj));

        LogPass();
    }
    /// <summary>
    /// A T-bar that cannot be read at a session's start holds up the T-bar only (F-02): the move is a refusal that wrote
    /// nothing, the next look is at most every two seconds, and the first read that succeeds lets the T-bar go.
    /// </summary>
    static async Task CheckTbarGate()
    {
        long clock = 0; int reads = 0, moves = 0, at = 0; Exception? failure = new InvalidOperationException("Accessibility denied; grant the responsible app");
        var said = new List<string>();
        Task<int> Read() { reads++; return failure is null ? Task.FromResult(at) : Task.FromException<int>(failure); }
        Task Move(double from, double to) { moves++; return Task.CompletedTask; }
        int carriedTick = 0;
        var gate = new MacDevelopmentHost.TbarGate(Read, Move, () => carriedTick, said.Add, () => clock);
        Check(await gate.LookAsync() == "Accessibility denied; grant the responsible app" && gate.Blocked is not null, "an unreadable T-bar is remembered with its reason");
        clock = 500;
        try { await gate.MoveAsync(0, 0.05); throw new InvalidOperationException("Host check: blocked T-bar moved."); }
        catch (NativeRefusal refusal) { Check(refusal.Message.Contains("Accessibility denied") && reads == 1 && moves == 0, "a blocked T-bar refuses without writing or looking again at once"); }
        clock = 2600;
        try { await gate.MoveAsync(0, 0.05); throw new InvalidOperationException("Host check: blocked T-bar moved."); }
        catch (NativeRefusal) { Check(reads == 2 && moves == 0, "after two seconds a move looks again, and still refuses while the T-bar cannot be read"); }
        failure = null; clock = 5000;
        await gate.MoveAsync(0, 0.05);
        Check(reads == 3 && moves == 1 && gate.Blocked is null && said.Count == 1 && said[0].StartsWith("T-BAR:", StringComparison.Ordinal), "the first read that succeeds lets the T-bar go, and says so once");
        await gate.MoveAsync(0.05, 0.1);
        Check(reads == 3 && moves == 2 && said.Count == 1, "an open T-bar moves without another look");
        // Not parked: someone's own part-way T-bar blocks; the last session's own part-thrown sweep does not.
        at = 400; gate = new MacDevelopmentHost.TbarGate(Read, Move, () => carriedTick, said.Add, () => clock);
        Check(await gate.LookAsync() == MacDevelopmentHost.TbarGate.NotParked, "a T-bar part-way that is not ours waits");
        carriedTick = 400;
        Check(await gate.LookAsync() is null, "a T-bar where the last session's own sweep left it is taken over");
        // The fader treats the gate's refusal as "nothing written": no latch, and the next move works once the T-bar is back.
        var obsCalls = new List<string>(); double cursor = 0; bool studio = true;
        Task<JsonObject> Rpc(string request, JsonObject? args)
        {
            obsCalls.Add(request);
            return Task.FromResult(request switch
            {
                "GetVersion" => new JsonObject { ["obsVersion"] = "33.0.1" },
                "GetStudioModeEnabled" => new JsonObject { ["studioModeEnabled"] = studio },
                "GetSceneList" => new JsonObject { ["currentProgramSceneUuid"] = "a", ["currentPreviewSceneUuid"] = "b" },
                "GetCurrentSceneTransitionCursor" => new JsonObject { ["transitionCursor"] = cursor },
                "GetCurrentSceneTransition" => new JsonObject { ["transitionKind"] = "fade_transition", ["transitionName"] = "Fade", ["transitionUuid"] = "fade", ["transitionDuration"] = 300 },
                "GetSceneSceneTransitionOverride" => new JsonObject(),
                _ => new JsonObject()
            });
        }
        failure = new InvalidOperationException("expected exactly one native OBS T-bar"); at = 0; carriedTick = 0; clock = 10_000;
        gate = new MacDevelopmentHost.TbarGate(Read, Move, () => carriedTick, said.Add, () => clock);
        await gate.LookAsync();
        var fader = new StudioFader(Rpc, 0.25, gate.MoveAsync, allowAutoCloseout: false);
        try { await fader.DispatchAsync("fader.forward"); throw new InvalidOperationException("Host check: blocked T-bar started a throw."); }
        catch (NativeRefusal) { }
        Check(fader.Position == 0 && !obsCalls.Any(call => call.StartsWith("Set", StringComparison.Ordinal) || call.StartsWith("Trigger", StringComparison.Ordinal)),
            "a blocked T-bar starts no throw and writes nothing to OBS");
        await fader.DispatchAsync("fader.cancel"); // no latch was set: Cancel has nothing to clear and does not throw
    }
    /// <summary>
    /// The T-bar's route on the Mac host (the T-bar design v7, section 6; checklist X2 to X7), against the fake Midi Fadester:
    /// the hello, the fence, the backend, the identity and the carried memory's filter before TbarGate's look, which runs on
    /// today's path only (the bundled helper app is never started on the other routes); --read-only sends no hello; the
    /// session's own checks on the backend's three calls and the version flag; MacNativeTBar's identity; no automatic close-out.
    /// </summary>
    static async Task CheckTbarRoute()
    {
        var held = new StudioFader.Held(new(new("a", "b"), "Fondu-id") { Id = "old" }, 0.4, false, null);
        var duck = new AudioDesk.Duck("Music", -20, -8);
        var previous = MacDevelopmentHost.carried;
        try
        {
            // X2, X3: in that order, and the look only on today's path.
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
                var order = new List<string>();
                var vendor = new VendorTBar(async (type, data, ms) => { order.Add(type + ((bool?)data["fence"] == true ? "+fence" : "")); return await mf.Call(type, data, ms); });
                MacDevelopmentHost.carried = new DeskActions.Memory(new StudioFader.Memory { Held = held, Obs = "127.0.0.1:4455/mf:previous" }, duck);
                var (tbar, blocked) = await MacDevelopmentHost.PrepareTbarAsync(false, vendor, () => false, CancellationToken.None, "127.0.0.1", 4455,
                    () => { order.Add("identity"); return Task.FromResult("42@7"); }, () => { order.Add("look"); return Task.FromResult<string?>("not parked"); },
                    line => order.Add("log:" + line), _ => Task.CompletedTask);
                string filtered = "log:T-bar: " + StudioFader.LeftPartWay;
                string[] want = route switch
                {
                    TbarRoute.MidiFadester => ["presence", "tbar_read+fence", "log:T-BAR: " + VendorTBar.ViaMidiFadester, filtered],
                    TbarRoute.Today => ["presence", "log:T-BAR: " + VendorTBar.ViaHelper, "identity", filtered, "look"],
                    _ => ["presence", "presence", "presence", "tbar_read+fence", "log:T-BAR: " + VendorTBar.OffLine, filtered]
                };
                Check(tbar.Route == route && order.SequenceEqual(want), $"X2 ({why}): hello, fence, backend, identity, filter, then the look: {string.Join(" | ", order)}");
                Check((route == TbarRoute.Today) == (blocked != null) && (route == TbarRoute.Today ? tbar.Backend == null : tbar.Backend?.Route == route), $"X3 ({why}): the helper's look only on today's path");
                Check(tbar.Identity == route switch { TbarRoute.MidiFadester => "127.0.0.1:4455/mf:" + mf.Instance, TbarRoute.Today => "127.0.0.1:4455/42@7", _ => "" }, $"X2 ({why}): the identity");
                Check(MacDevelopmentHost.carried is { Fader: { Held: null, LeftToOperator: true } } kept && kept.Duck == duck, $"X2 ({why}): the memory filter ran (another OBS run)");
            }
            // X2b (Codex final review, finding 2): the T-bar off with its fence unanswered keeps fencing in the background, sends
            // nothing else, and once a fence is answered an earlier connection's late write is refused.
            {
                var obs = new StudioFaderSelfTests.Obs();
                var mf = new VendorTbarSelfTests.FakeMidiFadester(obs) { HellosSilent = 3 };
                long dead = mf.Epoch;
                mf.Next("tbar_read", "lost"); mf.Next("tbar_read", "lost"); mf.Next("tbar_read", "lost");
                MacDevelopmentHost.carried = null;
                var waits = new List<int>();
                var (tbar, _) = await MacDevelopmentHost.PrepareTbarAsync(false, new VendorTBar(mf.Call), () => false, CancellationToken.None, "127.0.0.1", 4455,
                    () => Task.FromResult("42@7"), () => Task.FromResult<string?>(null), _ => { }, ms => { waits.Add(ms); return Task.CompletedTask; });
                Check(tbar.Route == TbarRoute.Off && tbar.Fencing != null && await tbar.Fencing, "X2b: the T-bar off, fenced again until answered");
                Check(mf.Log.SequenceEqual(["presence", "presence", "presence", "read+fence !lost", "read+fence !lost", "read+fence !lost", "read+fence"]) &&
                      waits.SequenceEqual([TbarSignIn.OffFenceRetryMs, TbarSignIn.OffFenceRetryMs, TbarSignIn.OffFenceRetryMs]),
                    "X2b: only fences, a second apart: " + string.Join(",", mf.Log) + " / " + string.Join(",", waits));
                var late = await mf.Call("tbar_move", new System.Text.Json.Nodes.JsonObject { ["epoch"] = dead, ["throw"] = "old", ["from"] = 0, ["to"] = 400 }, 700);
                Check((string?)late["error_code"] == "tbar_stale" && mf.Writes == 0, "X2b: an earlier connection's write after the answered fence is refused");
            }
            // X4: --read-only sends no hello and keeps MacNativeTBar's read-only look.
            {
                var obs = new StudioFaderSelfTests.Obs();
                var mf = new VendorTbarSelfTests.FakeMidiFadester(obs);
                bool looked = false;
                MacDevelopmentHost.carried = null;
                var (tbar, _) = await MacDevelopmentHost.PrepareTbarAsync(true, new VendorTBar(mf.Call), () => false, CancellationToken.None, "127.0.0.1", 4455,
                    () => Task.FromResult("42@7"), () => { looked = true; return Task.FromResult<string?>(null); }, _ => { });
                Check(mf.Log.Count == 0 && tbar.Route == TbarRoute.Today && tbar.Backend == null && looked, "X4: read-only: no hello, the native helper's read-only look");
            }
            // X6 (the Mac App Store edition, --no-native-tbar: no helper identity, no look): today's path becomes the T-bar off with
            // its own sentence and refusal, nothing is fenced again, the memory filter still runs; Midi Fadester's route is kept,
            // also with the hand-test override, and a silent hello keeps the ordinary off route with its background fences.
            foreach (var (why, set, route, noHelper) in new (string, Action<VendorTbarSelfTests.FakeMidiFadester>, TbarRoute, bool)[]
            {
                ("no such vendor", m => m.HelloError = new ObsError("CallVendorRequest", 600, "No vendor"), TbarRoute.Off, true),
                ("Midi Fadester, override accessibility", _ => { }, TbarRoute.MidiFadester, false),
                ("silent", m => m.HellosSilent = 3, TbarRoute.Off, false)
            })
            {
                var obs = new StudioFaderSelfTests.Obs();
                var mf = new VendorTbarSelfTests.FakeMidiFadester(obs);
                set(mf);
                var order = new List<string>();
                var vendor = new VendorTBar(async (type, data, ms) => { order.Add(type + ((bool?)data["fence"] == true ? "+fence" : "")); return await mf.Call(type, data, ms); });
                MacDevelopmentHost.carried = new DeskActions.Memory(new StudioFader.Memory { Held = held, Obs = "127.0.0.1:4455/mf:previous" }, duck);
                var (tbar, blocked) = await MacDevelopmentHost.PrepareTbarAsync(false, vendor, () => false, CancellationToken.None, "127.0.0.1", 4455,
                    null, null, line => order.Add("log:" + line), _ => Task.CompletedTask, routeOverride: "accessibility");
                string filtered = "log:T-bar: " + StudioFader.LeftPartWay;
                string[] want = (route, noHelper) switch
                {
                    (TbarRoute.MidiFadester, _) => ["presence", "tbar_read+fence", "log:T-BAR: " + VendorTBar.ViaMidiFadester, filtered],
                    (_, true) => ["presence", "log:T-BAR: " + VendorTBar.NoHelperLine, filtered],
                    _ => ["presence", "presence", "presence", "tbar_read+fence", "log:T-BAR: " + VendorTBar.OffLine, filtered]
                };
                Check(tbar.Route == route && blocked == null && order.SequenceEqual(want), $"X6 ({why}): no helper, no identity or look: {string.Join(" | ", order)}");
                Check(tbar.Identity == (route == TbarRoute.MidiFadester ? "127.0.0.1:4455/mf:" + mf.Instance : "") && tbar.Backend?.Route == route, $"X6 ({why}): the identity and backend");
                // Here every fence is answered, so nothing is fenced again; without the helper never (X2b covers the unanswered case).
                Check(tbar.Fencing == null, $"X6 ({why}): nothing fenced again");
                Check(MacDevelopmentHost.carried is { Fader: { Held: null, LeftToOperator: true } } kept && kept.Duck == duck, $"X6 ({why}): the memory filter ran");
                if (route == TbarRoute.Off)
                {
                    string said = "";
                    try { await tbar.Backend!.Read(false); } catch (TbarRefusal refusal) { said = refusal.Message; }
                    Check(said == (noHelper ? VendorTBar.NoHelperLine : VendorTBar.OffLine), $"X6 ({why}): the refusal says why: {said}");
                }
            }
            // X6b: --read-only without the helper: no hello, no look, the T-bar off, nothing said.
            {
                var obs = new StudioFaderSelfTests.Obs();
                var mf = new VendorTbarSelfTests.FakeMidiFadester(obs);
                var said = new List<string>();
                MacDevelopmentHost.carried = null;
                var (tbar, blocked) = await MacDevelopmentHost.PrepareTbarAsync(true, new VendorTBar(mf.Call), () => false, CancellationToken.None, "127.0.0.1", 4455,
                    null, null, said.Add);
                Check(mf.Log.Count == 0 && tbar.Route == TbarRoute.Off && tbar.Backend == TbarBackend.NoHelper && blocked == null && said.Count == 0,
                    "X6b: read-only without the helper: no hello, no look, off");
            }
            // X6c: the helper's identity and look come together.
            {
                bool refused = false;
                try { await MacDevelopmentHost.PrepareTbarAsync(true, null, () => false, CancellationToken.None, "127.0.0.1", 4455, () => Task.FromResult(""), null, _ => { }); }
                catch (ArgumentException) { refused = true; }
                Check(refused, "X6c: an identity without a look is refused");
            }
            Check(TbarSignIn.WithoutHelper(new(TbarRoute.Today, "", FenceAgain: true)) == new TbarSignIn.Decision(TbarRoute.Off, "", false, true)
                  && TbarSignIn.WithoutHelper(new(TbarRoute.MidiFadester, "i")) == new TbarSignIn.Decision(TbarRoute.MidiFadester, "i")
                  && TbarSignIn.WithoutHelper(new(TbarRoute.Off, "", true)) == new TbarSignIn.Decision(TbarRoute.Off, "", true),
                "X6: WithoutHelper changes today's path only");
            // X5: the version flag and the backend's three calls through the session's own checks.
            {
                var rig = new VendorTbarSelfTests.Rig();
                await rig.SignInAsync();
                rig.Obs.Version = "34.0.0";
                long time = 1000, unix = 100000;
                var ingress = new CommandIngress(() => time, () => unix);
                int generation = ingress.Activate();
                bool connected = true;
                var asked = new List<string>();
                Task<JsonObject> Rpc(string name, JsonObject? data) { asked.Add(name); return rig.Obs.Call(name, data); }
                var session = new HostSession(new BridgeConfig(), ingress, generation, Rpc, (_, _) => Task.FromException(new NativeRefusal("unused")), () => connected,
                    CancellationToken.None, tbar: rig.Vendor.Backend(), obsIdentity: VendorTbarSelfTests.Rig.Identity);
                Check(ingress.SubmitLine("action fader.forward", out _), "fader admitted");
                await session.Dispatch(Pop(ingress));
                Check(rig.Requests.SequenceEqual(["move 0->51"]) && !asked.Contains("GetVersion") && session.Desk.TbarPosition == 0.05,
                    "X5: on the Midi Fadester route OBS 34 moves the T-bar and the version is not asked: " + string.Join(",", rig.Requests));
                Check(ingress.SubmitLine("action host.native.status", out _), "readback admitted");
                Check(await session.Dispatch(Pop(ingress)) == "Native slider: 51 / 1023", "X5: the readback through Midi Fadester's read");
                // An expired command: its move is refused before anything is sent, as a refusal (no latch).
                Check(ingress.SubmitLine("action fader.forward", out _), "fader admitted");
                var late = Pop(ingress);
                int sent = rig.Mf.Sent;
                time += 181;
                await Refused(() => session.Dispatch(late));
                Check(rig.Mf.Sent == sent, "X5: an expired command sends nothing to Midi Fadester");
                time += 10;
                // A session no longer current: none of the three goes, a read included.
                connected = false;
                int log = rig.Mf.Log.Count;
                await Refused(() => session.Desk.Dispatch("fader.forward"));
                await Refused(() => session.Desk.Dispatch("fader.cancel"));
                Check(rig.Mf.Log.Count == log, "X5: an inactive session sends none of the three: " + string.Join(",", rig.Mf.Log.Skip(log)));
                connected = true;
                // Read-only: even a call past Dispatch's whitelist cannot move or release.
                var readOnly = new HostSession(new BridgeConfig(), ingress, generation, Rpc, (_, _) => Task.CompletedTask, () => true, CancellationToken.None, readOnly: true,
                    tbar: rig.Vendor.Backend());
                sent = rig.Mf.Sent;
                await Refused(() => readOnly.Desk.Dispatch("fader.forward"));
                Check(rig.Mf.Sent == sent, "X5: read-only sends no move or release");
                // X7: allowAutoCloseout stays false: a remembered throw is the operator's Cancel, never a release by the host.
                var lost = new VendorTbarSelfTests.Rig();
                await lost.SignInAsync();
                var mac = new HostSession(new BridgeConfig(), ingress, generation, lost.Rpc, (_, _) => Task.CompletedTask, () => true, CancellationToken.None,
                    tbar: lost.Vendor.Backend(), obsIdentity: VendorTbarSelfTests.Rig.Identity);
                for (int i = 0; i < 4; i++) await mac.Desk.Dispatch("fader.forward");
                lost.Mf.Next("tbar_move", "lost");
                await Refused(() => mac.Desk.Dispatch("fader.forward"));
                sent = lost.Mf.Sent;
                try { await mac.Desk.Dispatch("fader.cancel"); } catch (InvalidOperationException) { }
                Check(lost.Mf.Sent == sent && !lost.Mf.Log.Skip(lost.Mf.Log.Count - 2).Any(l => l.StartsWith("release")), "X7: no automatic close-out on the Mac: the Cancel releases nothing");
                // X7b (Codex review of the final fixes, r1): a release whose answer was lost, then the operator's Cancel, on the
                // Mac as on Windows: the fenced read first; still open under the fader's name, back to Program (never a take);
                // ended, nothing more sent, and after a lost Preview to Program the Cancel came too late. The host's own stop
                // (CancelOwnedAsync) still closes nothing.
                foreach (var (action, fault, program) in new[] { ("take", "lost", "a"), ("take", "landed", "b"), ("fader.cancel", "lost", "a"), ("fader.cancel", "landed", "a") })
                {
                    var r = new VendorTbarSelfTests.Rig();
                    await r.SignInAsync();
                    var host = new HostSession(new BridgeConfig(), ingress, generation, r.Rpc, (_, _) => Task.CompletedTask, () => true, CancellationToken.None,
                        tbar: r.Vendor.Backend(), obsIdentity: VendorTbarSelfTests.Rig.Identity);
                    for (int i = 0; i < (action == "take" ? 6 : 14); i++) await host.Desk.Dispatch("fader.forward");
                    int tick = StudioFader.ToSliderTick(host.Desk.TbarPosition);
                    r.Mf.Next("tbar_release", fault);
                    await Refused(() => host.Desk.Dispatch(action));
                    Check(r.Requests.Last() == $"release {tick} {(action == "take" ? "take" : "cancel")} !{fault}", $"X7b {action} {fault}: the release went out, its answer lost: {string.Join(",", r.Requests)}");
                    int before = r.Mf.Sent;
                    await host.Desk.CancelOwnedAsync(); // the host's own close-out: nothing
                    Check(r.Mf.Sent == before, $"X7b {action} {fault}: the host's own stop releases nothing");
                    int beforeCancel = r.Requests.Count();
                    string said = await host.Desk.Dispatch("fader.cancel");
                    Check(r.Obs.Program == program && r.Obs.Origin == null, $"X7b {action} {fault}, then Cancel: Program {r.Obs.Program}: {said}");
                    Check(!r.Requests.Skip(beforeCancel).Any(l => l.EndsWith(" take", StringComparison.Ordinal)), $"X7b {action} {fault}: a Cancel never sends a take");
                    if (fault == "lost")
                        Check(r.Mf.Sent == before + 1 && r.Requests.Last() == $"release {tick} cancel", $"X7b {action} not landed: the Cancel wins: {string.Join(",", r.Requests)}");
                    else
                        Check(r.Mf.Sent == before && said.Contains(StudioFader.CancelTooLate) == (action == "take"),
                            $"X7b {action} landed: nothing more sent; too late only after Preview to Program: {said}");
                }
            }
            // X6: MacNativeTBar's identity, pid@start from the listener's owner; never equal to a Midi Fadester identity.
            int pid = MacNativeTBar.ParseOwner("p4242\nf31\nn127.0.0.1:4455\n", 4455);
            var started = new DateTime(2026, 12, 1, 9, 30, 0, DateTimeKind.Utc);
            string identity = MacNativeTBar.FormatIdentity(pid, started);
            Check(pid == 4242 && identity == "4242@" + started.Ticks.ToString(System.Globalization.CultureInfo.InvariantCulture), "X6: identity as pid@start: " + identity);
            Check(TbarSignIn.Identity(TbarRoute.Today, "127.0.0.1", 4455, "", identity) != TbarSignIn.Identity(TbarRoute.MidiFadester, "127.0.0.1", 4455, identity, identity),
                "X6: a pid identity never equals a Midi Fadester one");
        }
        finally { MacDevelopmentHost.carried = previous; }
    }
    static void LogPass() => Console.WriteLine("PASS: host bounded ingress, source timestamps, rotary/button expiry, generation invalidation, deliberate ramp lifetime, real DeskActions pre-write expiry, no native fallback and read-only action/backend guards.");
}
