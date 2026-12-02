// SPDX-License-Identifier: GPL-2.0-or-later
using System.Text.Json.Nodes;
using System.Runtime.CompilerServices;
using System.Threading.Channels;

namespace Fadester.TourBox;

internal static class BridgeSelfTests
{
    // Each tick waits for the production fade loop to finish processing that exact frame.
    // No assertions rely on thread scheduling, JIT speed or sleeping for the expected fade duration.
    private sealed class ManualFade
    {
        private sealed record Frame(double Fraction, TaskCompletionSource Done);
        private readonly Channel<Frame> frames = Channel.CreateUnbounded<Frame>();
        public Task Finished { get; private set; } = Task.CompletedTask;

        public async IAsyncEnumerable<double> Steps([EnumeratorCancellation] CancellationToken stop)
        {
            var finished = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);
            Finished = finished.Task;
            try
            {
                while (true)
                {
                    var frame = await frames.Reader.ReadAsync(stop);
                    try { yield return frame.Fraction; }
                    finally { frame.Done.TrySetResult(); }
                }
            }
            finally { finished.TrySetResult(); }
        }

        public async Task Tick(double fraction)
        {
            var done = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);
            await frames.Writer.WriteAsync(new(fraction, done));
            await done.Task.WaitAsync(TimeSpan.FromSeconds(4));
        }
    }

    public static async Task RunAsync()
    {
        await MixSelfTests.Run();
        await VisualSidechainMonitor.RunSelfTestsAsync();
        var cfg = new BridgeConfig { MusicInput = "Music", ContentInput = "Clips", MediaInput = "Player", Anchors = ["Two", "", "", ""] };
        var levels = new System.Collections.Concurrent.ConcurrentDictionary<string, double>();
        levels["Music"] = -4; levels["Clips"] = -20;
        string preview = "One", program = "Three";
        bool studio = true;
        var timing = new ManualFade();
        DeskActions? desk = null;
        Action? afterRead = null, beforeSet = null;
        int writes = 0;
        void SetActual(double db) { levels["Music"] = db; desk!.OnVolumeChanged("Music", db); }

        List<string> media = [];
        Task<JsonObject> Fake(string op, JsonObject? args)
        {
            JsonObject reply = new();
            switch (op)
            {
                case "GetInputVolume":
                    reply["inputVolumeDb"] = levels[args!["inputName"]!.GetValue<string>()];
                    var readHook = afterRead; afterRead = null; readHook?.Invoke();
                    break;
                case "SetInputVolume":
                    var hook = beforeSet; beforeSet = null; hook?.Invoke();
                    string name = args!["inputName"]!.GetValue<string>();
                    double value = args["inputVolumeDb"]!.GetValue<double>();
                    levels[name] = value; writes++; desk!.OnVolumeChanged(name, value);
                    break;
                case "GetStudioModeEnabled": reply["studioModeEnabled"] = studio; break;
                case "GetSceneList":
                    reply = new()
                    {
                        ["currentProgramSceneName"] = program,
                        ["currentPreviewSceneName"] = preview,
                        ["scenes"] = new JsonArray(new JsonObject { ["sceneIndex"] = 0, ["sceneName"] = "Three" }, new JsonObject { ["sceneIndex"] = 1, ["sceneName"] = "Two" }, new JsonObject { ["sceneIndex"] = 2, ["sceneName"] = "One" })
                    }; break;
                case "SetCurrentPreviewScene": preview = args!["sceneName"]!.GetValue<string>(); break;
                case "GetMediaInputStatus": reply["mediaState"] = "OBS_MEDIA_STATE_PLAYING"; break;
                case "TriggerMediaInputAction": media.Add(args!["mediaAction"]!.GetValue<string>()); break;
                default: throw new Exception("Unexpected OBS request in offline test: " + op);
            }
            return Task.FromResult(reply);
        }
        desk = new DeskActions(cfg, Fake, timing.Steps);
        static void Check(bool ok, string msg) { if (!ok) throw new Exception("Self-test: " + msg); }
        Check(ActionNames.Of("pad.take") == ActionNames.Of("take") && ActionNames.Of("take.now") == ActionNames.Of("take"),
            "the controller's take ids print as the take, not as internal ids");
        await desk.Dispatch("music.down"); await desk.Dispatch("content.up");
        Check(levels["Music"] == -5 && levels["Clips"] == -19, "independent music/content bindings");
        await desk.Dispatch("music.fineUp"); Check(levels["Music"] == -4.75, "fine detent is quarter normal step");
        await desk.Dispatch("undo"); Check(levels["Music"] == -5, "undo last level");
        await desk.Dispatch("music.up"); await desk.Dispatch("music.up"); await desk.Dispatch("music.fineUp");
        await desk.Dispatch("undo"); Check(levels["Music"] == -5, "undo restores the start of a continuous ride");
        await desk.Dispatch("music.up"); levels["Music"] = -21;
        await desk.Dispatch("undo"); Check(levels["Music"] == -21, "undo never tramples an external fader move");
        SetActual(-5);
        await desk.Dispatch("music.duck"); await desk.Dispatch("music.duck");
        await timing.Tick(0.5);
        Check(levels["Music"] == -8.5, "duck walks through intermediate levels");
        await timing.Tick(1);
        Check(levels["Music"] == -12, "duck reaches its exact ceiling");
        await desk.Dispatch("music.restore"); await timing.Tick(1);
        Check(levels["Music"] == -5, "restore returns to original pre-duck level");

        await desk.Dispatch("music.duck"); await timing.Tick(0.5);
        Task cancelled = timing.Finished;
        await desk.Dispatch("music.up"); await cancelled.WaitAsync(TimeSpan.FromSeconds(4));
        Check(levels["Music"] == -7.5, "hand ride cancels outstanding ramp");

        // A hand adjustment between completed ramp steps must remain untouched.
        await desk.Dispatch("music.duck"); await timing.Tick(0.25);
        SetActual(-30); int before = writes; await timing.Tick(0.5);
        await desk.Dispatch("music.restore"); await desk.Dispatch("undo");
        Check(levels["Music"] == -30 && writes == before, "external edit disarms ramp, restore and undo");

        // An event after OBS takes its read snapshot prevents an otherwise stale next write.
        SetActual(-5); await desk.Dispatch("music.duck"); await timing.Tick(0.25);
        afterRead = () => SetActual(-31); before = writes; await timing.Tick(0.5);
        await desk.Dispatch("music.restore");
        Check(levels["Music"] == -31 && writes == before, "external event arriving during read prevents stale write");

        // A setter already in flight cannot be recalled. It may win once, but never continues to the target.
        SetActual(-5); await desk.Dispatch("music.duck"); await timing.Tick(0.25);
        beforeSet = () => SetActual(-32); before = writes; await timing.Tick(0.5);
        await timing.Finished.WaitAsync(TimeSpan.FromSeconds(4));
        await desk.Dispatch("music.restore"); await desk.Dispatch("undo");
        Check(writes == before + 1 && levels["Music"] == -8.5, "an in-flight overlap stops further writes and disarms stale restore");
        SetActual(-24); await desk.Dispatch("music.duck"); await desk.Dispatch("music.restore");
        Check(levels["Music"] == -24, "duck never raises an already quiet channel");
        // Each connection gets a new desk; the duck crosses the reconnect so Restore still knows where to go back to.
        SetActual(-5); await desk.Dispatch("music.duck"); await timing.Tick(1);
        desk = new DeskActions(cfg, Fake, timing.Steps, resume: desk.Leave());
        await desk.Dispatch("music.restore"); await timing.Tick(1);
        Check(levels["Music"] == -5, "restore after a reconnect returns to the pre-duck level");
        SetActual(-5); await desk.Dispatch("music.duck"); await timing.Tick(1);
        desk = new DeskActions(cfg, Fake, timing.Steps, resume: desk.Leave());
        SetActual(-9); await desk.Dispatch("music.restore");
        Check(levels["Music"] == -9, "a level changed while offline is left alone after a reconnect");
        await desk.Dispatch("preview.previous"); Check(preview == "Three", "wrap to last OBS scene");
        await desk.Dispatch("preview.next"); Check(preview == "One", "wrap to first OBS scene");
        await desk.Dispatch("anchor.1"); Check(preview == "Two" && program == "Three", "anchor cues preview only");
        cfg.Anchors = ["Two", "", "", ""];
        await desk.Dispatch("anchor.3"); Check(preview == "Three", "an anchor nobody chose is the scene at that place in OBS's list");
        try { await desk.Dispatch("anchor.4"); throw new Exception("Self-test: an empty anchor past the last scene cued something"); }
        catch (InvalidOperationException e) { Check(e.Message.Contains("only 3 scene"), "an empty anchor past the last scene says so"); }
        await desk.Dispatch("anchor.1");
        await desk.Dispatch("preview.sync"); Check(preview == program, "sync preview to program");
        studio = false;
        try { await desk.Dispatch("anchor.1"); throw new Exception("Self-test: anchor changed scene outside Studio Mode"); }
        catch (InvalidOperationException) { }
        await desk.Dispatch("media.play"); Check(media.Single() == "OBS_WEBSOCKET_MEDIA_INPUT_ACTION_PAUSE", "play toggles a playing source");
        await RunQuantizedTakeTestsAsync();
        await RunAudioStopRaceTestAsync();
        CheckLoopbackHosts();
        await RunLayerOpacityOwnerTestsAsync();
        await VjsterSelfTests.RunAsync();
    }

    /** The bridge signs in only to OBS on this computer: localhost, ::1 and all of 127.0.0.0/8, nothing that looks like it. */
    private static void CheckLoopbackHosts()
    {
        static void Check(bool ok, string msg) { if (!ok) throw new Exception("Loopback host self-test: " + msg); }
        foreach (var host in new[] { "localhost", "LocalHost", "::1", "[::1]", " 127.0.0.1 ", "127.0.0.1", "127.0.0.2", "127.1.2.3", "127.255.255.255" })
            Check(BridgeConfig.IsLoopbackHost(host), host + " is this computer");
        foreach (var host in new[] { "", "128.0.0.1", "127.0.0.256", "127.01.0.1", "127.0.0", "127.0.0.1.5", "127.0.0.1:4455", "192.168.1.20", "0x7f.0.0.1", "127.0.0.1.example.com" })
            Check(!BridgeConfig.IsLoopbackHost(host), host + " is not this computer");
    }

    /**
     * AudioDesk.Stop while a duck is being set up (agy and Codex review of PR #92): Fade publishes the ramp and its run
     * under the gate, so a Stop that comes meanwhile waits for that ramp to reach its level, never stops it half-way.
     */
    private static async Task RunAudioStopRaceTestAsync()
    {
        static void Check(bool ok, string msg) { if (!ok) throw new Exception("Audio stop self-test: " + msg); }
        double level = 0;
        var firstRead = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);
        bool held = false;
        async Task<JsonObject> Rpc(string op, JsonObject? args)
        {
            if (op == "GetInputVolume")
            {
                if (!held) { held = true; await firstRead.Task; }
                return new JsonObject { ["inputVolumeDb"] = level };
            }
            if (op == "SetInputVolume") { level = args!["inputVolumeDb"]!.GetValue<double>(); return new JsonObject(); }
            throw new Exception("Unexpected OBS request in audio stop self-test: " + op);
        }
        static async IAsyncEnumerable<double> Steps([EnumeratorCancellation] CancellationToken token)
        {
            await Task.Delay(60, token);
            yield return 0.5;
            await Task.Delay(60, token);
            yield return 1.0;
        }
        var desk = new AudioDesk(Rpc, Steps);
        var fade = desk.Fade("Music", -20, false);
        // Fade holds the gate while it reads the level; Stop comes now and must wait for it.
        var stop = desk.Stop();
        firstRead.SetResult();
        string said = await fade;
        await stop;
        Check(said.StartsWith("Ducking Music", StringComparison.Ordinal) && Math.Abs(level - -20) < 0.001,
            $"a Stop during Fade lets the duck reach its level ({level:F2} dB): " + said);
    }

    private static async Task RunLayerOpacityOwnerTestsAsync()
    {
        static void Check(bool ok, string msg) { if (!ok) throw new Exception("Layer opacity owner self-test: " + msg); }

        var cfg = new BridgeConfig { Layer1Scene = "Mix", Layer1Source = "Clip A", Layer2Scene = "Mix", Layer2Source = "Clip B", OpacityStep = 0.25 };
        bool mfLoaded = true;
        bool slotEnabled = true;
        bool slotAvailable = true;
        string slotScene = "Mix";
        string slotSource = "Clip B";
        double slotValue = 1.0;
        string? lastSetFaderSlot = null;
        int createFilterCalls = 0;
        int setFilterCalls = 0;
        int removeFilterCalls = 0;
        var filters = new List<JsonObject>();
        double colorFilterOpacity = 0.6;

        Task<JsonObject> FakeObs(string op, JsonObject? args)
        {
            var reply = new JsonObject();
            string Arg(string k) => args![k]!.GetValue<string>();
            switch (op)
            {
                case "GetSceneItemList":
                    Check(Arg("sceneName") == "Mix", "scene item list uses Layer 2 scene");
                    reply["sceneItems"] = new JsonArray(
                        new JsonObject { ["sourceName"] = "Clip A", ["sceneItemId"] = 1 },
                        new JsonObject { ["sourceName"] = "Clip B", ["sceneItemId"] = 2 });
                    break;
                case "GetSourceFilterList":
                    Check(Arg("sourceName") == "Clip B", "filter list queries Layer 2 source");
                    reply["filters"] = new JsonArray(filters.Select(f => (JsonNode)f.DeepClone()).ToArray());
                    break;
                case "CreateSourceFilter":
                    createFilterCalls++;
                    colorFilterOpacity = 1.0;
                    filters.Add(new JsonObject { ["filterName"] = Arg("filterName"), ["filterKind"] = Arg("filterKind"), ["filterEnabled"] = true });
                    break;
                case "GetSourceFilter":
                    reply["filterSettings"] = new JsonObject { ["opacity"] = colorFilterOpacity };
                    break;
                case "SetSourceFilterSettings":
                    setFilterCalls++;
                    colorFilterOpacity = args!["filterSettings"]!["opacity"]!.GetValue<double>();
                    break;
                case "RemoveSourceFilter":
                    removeFilterCalls++;
                    break;
                case "CallVendorRequest":
                    Check(Arg("vendorName") == "midi-fadester", "opacity queries midi-fadester vendor");
                    if (!mfLoaded) throw new ObsError("CallVendorRequest", 600, "No vendor");
                    string reqType = Arg("requestType");
                    if (reqType == "get_state")
                    {
                        reply["responseData"] = new JsonObject
                        {
                            ["api_version"] = 1,
                            ["slots"] = new JsonArray(new JsonObject
                            {
                                ["id"] = "fx_3",
                                ["name"] = "FX 3",
                                ["enabled"] = slotEnabled,
                                ["available"] = slotAvailable,
                                ["target_mode"] = "layer_opacity",
                                ["scene"] = slotScene,
                                ["source_a"] = slotSource,
                                ["value"] = slotValue
                            })
                        };
                    }
                    else if (reqType == "set_fader_value")
                    {
                        var rdata = args!["requestData"]!.AsObject();
                        lastSetFaderSlot = rdata["slot"]!.GetValue<string>();
                        slotValue = rdata["value"]!.GetValue<double>();
                        reply["responseData"] = new JsonObject { ["ok"] = true, ["slot"] = lastSetFaderSlot, ["value"] = slotValue };
                    }
                    else
                    {
                        throw new Exception("Unexpected midi-fadester requestType: " + reqType);
                    }
                    break;
                default:
                    throw new Exception("Unexpected OBS request in layer opacity owner self-test: " + op);
            }
            return Task.FromResult(reply);
        }

        var desk = new DeskActions(cfg, FakeObs);

        // 1. Enabled, available Midi Fadester layer_opacity slot on Layer 2 -> drives set_fader_value across 100%..0%, never touches Color Correction.
        string down1 = await desk.Dispatch("layer2.opacity.down");
        Check(down1 == "Layer 2 opacity 75 % (Midi Fadester FX 3)" && lastSetFaderSlot == "fx_3" && Math.Abs(slotValue - 0.75) < 1e-6,
            "matching layer_opacity slot receives set_fader_value without stacking note");
        await desk.Dispatch("layer2.opacity.down");
        await desk.Dispatch("layer2.opacity.down");
        string down0 = await desk.Dispatch("layer2.opacity.down");
        Check(down0 == "Layer 2 opacity 0 % (Midi Fadester FX 3)" && Math.Abs(slotValue) < 1e-6, "reaches 0 % via Midi Fadester");
        await desk.Dispatch("layer2.opacity.up");
        await desk.Dispatch("layer2.opacity.up");
        await desk.Dispatch("layer2.opacity.up");
        string up100 = await desk.Dispatch("layer2.opacity.up");
        Check(up100 == "Layer 2 opacity 100 % (Midi Fadester FX 3)" && Math.Abs(slotValue - 1.0) < 1e-6, "reaches 100 % via Midi Fadester");
        Check(createFilterCalls == 0 && setFilterCalls == 0 && removeFilterCalls == 0, "never creates, edits, or deletes Color Correction when Midi Fadester owns Layer 2");

        // 2. Pre-existing Fadester opacity filter on the same source -> untouched (never deleted or edited) and Activity line warns that the two stack.
        filters.Add(new JsonObject { ["filterName"] = DeskActions.OpacityFilterName, ["filterKind"] = "color_filter_v2", ["filterEnabled"] = true });
        string stacked = await desk.Dispatch("layer2.opacity.down");
        Check(stacked.Contains("Midi Fadester FX 3", StringComparison.Ordinal) && stacked.Contains("stack", StringComparison.Ordinal),
            "Activity line warns that Fadester opacity and Midi Fadester stack");
        Check(filters.Count == 1 && Math.Abs(colorFilterOpacity - 0.6) < 1e-6 && createFilterCalls == 0 && setFilterCalls == 0 && removeFilterCalls == 0,
            "user Fadester opacity filter is neither modified nor deleted");

        // 3. Non-matching scene, disabled slot, unavailable slot, or absent Midi Fadester -> falls back to Color Correction as today.
        lastSetFaderSlot = null;
        slotScene = "Other Scene";
        string fallbackScene = await desk.Dispatch("layer2.opacity.up");
        Check(fallbackScene == "Layer 2 opacity 85 %" && lastSetFaderSlot == null && setFilterCalls == 1 && Math.Abs(colorFilterOpacity - 0.85) < 1e-6,
            "different scene falls back to Color Correction");

        slotScene = "Mix";
        slotEnabled = false;
        string fallbackDisabled = await desk.Dispatch("layer2.opacity.up");
        Check(fallbackDisabled == "Layer 2 opacity 100 %" && lastSetFaderSlot == null && setFilterCalls == 2,
            "disabled slot falls back to Color Correction");

        slotEnabled = true;
        slotAvailable = false;
        string fallbackUnavailable = await desk.Dispatch("layer2.opacity.down");
        Check(fallbackUnavailable == "Layer 2 opacity 75 %" && lastSetFaderSlot == null && setFilterCalls == 3,
            "unavailable slot falls back to Color Correction");

        mfLoaded = false;
        filters.Clear();
        string fallbackNoMf = await desk.Dispatch("layer2.opacity.down");
        Check(fallbackNoMf == "Layer 2 opacity 75 %" && createFilterCalls == 1 && setFilterCalls == 4 && removeFilterCalls == 0,
            "absent Midi Fadester creates and drives Fadester opacity as before");
    }

    private static async Task RunQuantizedTakeTestsAsync()
    {
        static void Check(bool ok, string msg) { if (!ok) throw new Exception("Quantized take self-test: " + msg); }

        long nowMs = 10_000;
        string programUuid = "uuid-one", previewUuid = "uuid-two";
        int transitionDuration = 300;
        var durationsUsedOnTake = new List<int>();
        int takesTriggered = 0;
        bool vsLoaded = true;

        TaskCompletionSource? holdTake = null;
        bool takeHeld = false;
        Task<JsonObject> FakeObs(string op, JsonObject? args)
        {
            // A take held on its way out (test 10): it lands when the test lets it.
            if (op == "TriggerStudioModeTransition" && holdTake is { } hold)
            {
                holdTake = null;
                Volatile.Write(ref takeHeld, true);
                return hold.Task.ContinueWith(_ => FakeObs(op, args)).Unwrap();
            }
            var reply = new JsonObject();
            switch (op)
            {
                case "GetVersion":
                    reply["obsVersion"] = "33.0.1";
                    break;
                case "GetStudioModeEnabled":
                    reply["studioModeEnabled"] = true;
                    break;
                case "GetSceneList":
                    reply["currentProgramSceneUuid"] = programUuid;
                    reply["currentPreviewSceneUuid"] = previewUuid;
                    reply["currentProgramSceneName"] = programUuid == "uuid-one" ? "One" : "Two";
                    reply["currentPreviewSceneName"] = previewUuid == "uuid-one" ? "One" : "Two";
                    break;
                case "GetCurrentProgramScene":
                    reply["sceneUuid"] = programUuid;
                    break;
                case "GetCurrentSceneTransitionCursor":
                    reply["transitionCursor"] = 0.0;
                    break;
                case "GetCurrentSceneTransition":
                    reply["transitionName"] = "Fade";
                    reply["transitionKind"] = "fade_transition";
                    reply["transitionFixed"] = false;
                    reply["transitionDuration"] = transitionDuration;
                    break;
                case "GetSceneSceneTransitionOverride":
                    reply["transitionName"] = null;
                    reply["transitionDuration"] = null;
                    break;
                case "SetCurrentSceneTransitionDuration":
                    transitionDuration = args!["transitionDuration"]!.GetValue<int>();
                    break;
                case "TriggerStudioModeTransition":
                    takesTriggered++;
                    durationsUsedOnTake.Add(transitionDuration);
                    (programUuid, previewUuid) = (previewUuid, programUuid);
                    break;
                case "CallVendorRequest":
                    if (!vsLoaded) throw new ObsError("CallVendorRequest", 600, "No vendor");
                    reply["responseData"] = new JsonObject
                    {
                        ["api_version"] = 1,
                        ["version"] = "0.5.0",
                        ["audio_present"] = true,
                        ["bpm"] = 120.0,
                        ["bpm_locked"] = true,
                        ["beat_phase"] = 0.5,
                        ["beat_index"] = 1,
                        ["bar_phase"] = 0.25,
                        ["bar_index"] = 4,
                        ["beat_confidence"] = 0.9,
                        ["panic"] = false
                    };
                    break;
                default:
                    throw new Exception("Unexpected OBS request in quantized take self-test: " + op);
            }
            return Task.FromResult(reply);
        }

        // 1. Saved config defaults: immediate take using OBS's own 300 ms duration, no NO TEMPO.
        var plainCfg = new BridgeConfig();
        var plainDesk = new DeskActions(plainCfg, FakeObs, clockMs: () => nowMs);
        string plainLine = await plainDesk.Dispatch("take");
        Check(takesTriggered == 1 && durationsUsedOnTake[^1] == 300 && !plainLine.Contains("NO TEMPO"),
            "default take uses OBS duration without NO TEMPO");

        // 2. 120 BPM locked, 4 beats, start now -> 2000 ms fade and restores 300 ms afterwards.
        using var vs = new VisualSidechainMonitor(FakeObs, clockMs: () => nowMs, enableBackgroundTick: false);
        await vs.StartAsync();
        var statusLines = new List<string>();
        TaskCompletionSource<bool>? pendingDelay = null;
        int recordedDelayMs = 0;
        Task FakeDelay(int ms, CancellationToken ct)
        {
            var tcs = new TaskCompletionSource<bool>(TaskCreationOptions.RunContinuationsAsynchronously);
            ct.Register(() => tcs.TrySetCanceled(ct));
            // The delay first, then its length: a test that sees the length set finds the delay set too (the run is on
            // another thread since Arm releases it after leaving its lock).
            Volatile.Write(ref pendingDelay, tcs);
            Volatile.Write(ref recordedDelayMs, ms);
            return tcs.Task;
        }

        var quantCfg = new BridgeConfig { TakeBeats = 4, TakeQuantize = "now", TakeFallbackMs = 650 };
        var quantDesk = new DeskActions(quantCfg, FakeObs, vsMonitor: vs, onStatus: statusLines.Add, clockMs: () => nowMs, delayAsync: FakeDelay);

        // Signal events alone never trigger a take.
        vs.OnVendorEvent(VisualSidechainMonitor.VendorName, "signals_changed", new JsonObject
        {
            ["audio_present"] = true, ["bpm"] = 120.0, ["bpm_locked"] = true,
            ["beat_phase"] = 0.0, ["beat_index"] = 0, ["bar_phase"] = 0.0, ["bar_index"] = 5, ["beat_confidence"] = 0.95
        });
        Check(takesTriggered == 1, "audio signal events never originate a Program change");

        string beatLine = await quantDesk.Dispatch("take");
        Check(takesTriggered == 2 && durationsUsedOnTake[^1] == 2000 && transitionDuration == 300 && !beatLine.Contains("NO TEMPO"),
            "4-beat take at 120 BPM runs at 2000 ms and restores 300 ms");

        // 3. Fallback branches: audio_present=false, low confidence when unlocked, and missing VS -> immediate fallback + NO TEMPO.
        vs.OnVendorEvent(VisualSidechainMonitor.VendorName, "signals_changed", new JsonObject
        {
            ["audio_present"] = false, ["bpm"] = 120.0, ["bpm_locked"] = true,
            ["beat_phase"] = 0.2, ["beat_index"] = 0, ["bar_phase"] = 0.05, ["bar_index"] = 5, ["beat_confidence"] = 0.9
        });
        quantCfg.TakeQuantize = "next_bar";
        var noAudioDesk = new DeskActions(quantCfg, FakeObs, vsMonitor: vs, clockMs: () => nowMs, delayAsync: FakeDelay);
        string noAudioLine = await noAudioDesk.Dispatch("take");
        Check(takesTriggered == 3 && durationsUsedOnTake[^1] == 650 && transitionDuration == 300 && noAudioLine.EndsWith(" · NO TEMPO", StringComparison.Ordinal),
            "audio_present=false fires immediately with fallback ms and shows NO TEMPO");

        vs.OnVendorEvent(VisualSidechainMonitor.VendorName, "signals_changed", new JsonObject
        {
            ["audio_present"] = true, ["bpm"] = 120.0, ["bpm_locked"] = false,
            ["beat_phase"] = 0.2, ["beat_index"] = 0, ["bar_phase"] = 0.25, ["bar_index"] = 5, ["beat_confidence"] = 0.15
        });
        var lowConfDesk = new DeskActions(quantCfg, FakeObs, vsMonitor: vs, clockMs: () => nowMs, delayAsync: FakeDelay);
        string lowConfLine = await lowConfDesk.Dispatch("take");
        Check(takesTriggered == 4 && durationsUsedOnTake[^1] == 650 && lowConfLine.EndsWith(" · NO TEMPO", StringComparison.Ordinal),
            "low confidence with unlocked tempo fires immediately with fallback ms and shows NO TEMPO");

        vsLoaded = false;
        using var vsMissing = new VisualSidechainMonitor(FakeObs, clockMs: () => nowMs, enableBackgroundTick: false);
        await vsMissing.StartAsync();
        var missingDesk = new DeskActions(quantCfg, FakeObs, vsMonitor: vsMissing, clockMs: () => nowMs, delayAsync: FakeDelay);
        string missingLine = await missingDesk.Dispatch("take");
        Check(takesTriggered == 5 && durationsUsedOnTake[^1] == 650 && missingLine.EndsWith(" · NO TEMPO", StringComparison.Ordinal),
            "missing Visual Sidechain fires immediately with fallback ms and shows NO TEMPO");

        // When TakeBeats == 0 (OBS's own duration) and TakeQuantize == next_bar, NO TEMPO preserves OBS's 300 ms duration.
        var zeroBeatsCfg = new BridgeConfig { TakeBeats = 0, TakeQuantize = "next_bar", TakeFallbackMs = 650 };
        var zeroBeatsMissing = new DeskActions(zeroBeatsCfg, FakeObs, vsMonitor: vsMissing, clockMs: () => nowMs, delayAsync: FakeDelay);
        string zeroBeatsLine = await zeroBeatsMissing.Dispatch("take");
        Check(takesTriggered == 6 && durationsUsedOnTake[^1] == 300 && zeroBeatsLine.EndsWith(" · NO TEMPO", StringComparison.Ordinal),
            "TakeBeats=0 fallback preserves OBS's own transition duration while showing NO TEMPO");
        vsLoaded = true;

        // 4. Low confidence WITH bpm_locked=true still quantizes cleanly.
        vs.OnVendorEvent(VisualSidechainMonitor.VendorName, "signals_changed", new JsonObject
        {
            ["audio_present"] = true, ["bpm"] = 120.0, ["bpm_locked"] = true,
            ["beat_phase"] = 0.0, ["beat_index"] = 1, ["bar_phase"] = 0.25, ["bar_index"] = 6, ["beat_confidence"] = 0.10
        });
        var armedDesk = new DeskActions(quantCfg, FakeObs, vsMonitor: vs, onStatus: statusLines.Add, clockMs: () => nowMs, delayAsync: FakeDelay);
        Volatile.Write(ref pendingDelay, null);
        Volatile.Write(ref recordedDelayMs, 0);
        string armedLine = await armedDesk.Dispatch("take");
        // The run starts only once Arm has left its lock, so its wait begins a moment after ARMED.
        for (int i = 0; i < 200 && Volatile.Read(ref recordedDelayMs) == 0; i++) await Task.Delay(5);
        // With a status line, ARMED is said there (once) and the answer is "" (the bridge prints nothing for it).
        Check(armedLine == "" && statusLines.Count == 1 && statusLines[0].EndsWith(" · ARMED", StringComparison.Ordinal) && armedDesk.IsTakeArmed &&
            Volatile.Read(ref recordedDelayMs) == 1500 && takesTriggered == 6, "next_bar at 120 BPM bar_phase=0.25 arms for 1500 ms, said once");
        Volatile.Read(ref pendingDelay)!.SetResult(true);
        await armedDesk.ArmedTakeRun;
        Check(takesTriggered == 7 && durationsUsedOnTake[^1] == 2000 && !armedDesk.IsTakeArmed && statusLines.Count == 2 &&
            statusLines[0].EndsWith(" · ARMED", StringComparison.Ordinal) && !statusLines[1].Contains("ARMED"),
            "armed take fires at bar boundary with 2000 ms duration, said after ARMED: " + string.Join(" | ", statusLines));

        // 5. Second press while ARMED fires immediately.
        var secondPressDesk = new DeskActions(quantCfg, FakeObs, vsMonitor: vs, clockMs: () => nowMs, delayAsync: FakeDelay);
        await secondPressDesk.Dispatch("take");
        Check(secondPressDesk.IsTakeArmed && takesTriggered == 7, "armed before second press");
        string firedNow = await secondPressDesk.Dispatch("take");
        Check(!secondPressDesk.IsTakeArmed && takesTriggered == 8 && durationsUsedOnTake[^1] == 2000 && !firedNow.Contains("ARMED"),
            "second press while ARMED fires immediately");
        await secondPressDesk.ArmedTakeRun; // its cancelled run is over before the next test

        // 6. fader.cancel while ARMED cancels visibly without firing.
        var cancelDesk = new DeskActions(quantCfg, FakeObs, vsMonitor: vs, clockMs: () => nowMs, delayAsync: FakeDelay);
        await cancelDesk.Dispatch("take");
        string cancelled = await cancelDesk.Dispatch("fader.cancel");
        Check(!cancelDesk.IsTakeArmed && takesTriggered == 8 && cancelled.EndsWith(" · CANCELLED", StringComparison.Ordinal),
            "fader.cancel while ARMED cancels visibly without firing");
        await cancelDesk.ArmedTakeRun;

        // 7. 4 s cap: at 60 BPM (1 bar = 4000 ms, bar_phase = 0.0), wait is capped at <= 4000 ms.
        vs.OnVendorEvent(VisualSidechainMonitor.VendorName, "signals_changed", new JsonObject
        {
            ["audio_present"] = true, ["bpm"] = 60.0, ["bpm_locked"] = true,
            ["beat_phase"] = 0.0, ["beat_index"] = 0, ["bar_phase"] = 0.0, ["bar_index"] = 7, ["beat_confidence"] = 0.95
        });
        // Its own delay and its own record of it: nothing an earlier test's run does can touch them.
        int capMs = 0;
        Task CapDelay(int ms, CancellationToken ct)
        {
            var tcs = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);
            ct.Register(() => tcs.TrySetCanceled(ct));
            Volatile.Write(ref capMs, ms);
            return tcs.Task;
        }
        var capDesk = new DeskActions(quantCfg, FakeObs, vsMonitor: vs, clockMs: () => nowMs, delayAsync: CapDelay);
        await capDesk.Dispatch("take");
        for (int i = 0; i < 200 && Volatile.Read(ref capMs) == 0; i++) await Task.Delay(5);
        Check(capDesk.IsTakeArmed && Volatile.Read(ref capMs) == 4000, "next_bar wait at 60 BPM is capped at 4000 ms");
        await capDesk.Dispatch("fader.cancel");
        await capDesk.ArmedTakeRun;

        // 8. A wait that is over at once still fires: the take is armed before its run starts (as 1.5.2 did).
        //    The output, as the Windows bridge makes it: the status line (onStatus) and each answer of Dispatch printed when
        //    not "" (Program.Say), in one list. ARMED comes once, before the take's own line, however soon the run goes.
        var output = new List<string>();
        void Print(string line) { lock (output) output.Add(line); }
        var instantDesk = new DeskActions(quantCfg, FakeObs, vsMonitor: vs, onStatus: Print, clockMs: () => nowMs, delayAsync: (_, _) => Task.CompletedTask);
        int beforeInstant = takesTriggered;
        string instantLine = instantDesk.Arm(2000, 0);
        if (instantLine.Length > 0) Print(instantLine);
        await instantDesk.ArmedTakeRun;
        Check(instantLine == "" && !instantDesk.IsTakeArmed && takesTriggered == beforeInstant + 1,
            "an armed take whose wait is over at once fires and is not left armed");
        lock (output)
            Check(output.Count == 2 && output[0].EndsWith(" · ARMED", StringComparison.Ordinal) && !output[1].Contains("ARMED"),
                "ARMED is said once, before the take's own line: " + string.Join(" | ", output));
        // A status line that throws still lets the armed take go (the run is released whatever it does).
        var throwingDesk = new DeskActions(quantCfg, FakeObs, vsMonitor: vs, onStatus: _ => throw new InvalidOperationException("output gone"),
            clockMs: () => nowMs, delayAsync: (_, _) => Task.CompletedTask);
        string throwingLine = throwingDesk.Arm(2000, 0); // the status line's failure is not the caller's
        var throwingRun = throwingDesk.ArmedTakeRun;
        Check(throwingLine == "" && await Task.WhenAny(throwingRun, Task.Delay(3000)) == throwingRun && takesTriggered == beforeInstant + 2,
            "a throwing status line does not leave the armed take waiting for ever, nor fail the press");

        // 8b. A slow status line never makes the take late: the wait is what is left after ARMED was said (Codex review 9).
        var slowLines = new List<string>();
        var slowDesk = new DeskActions(quantCfg, FakeObs, vsMonitor: vs, onStatus: line => { nowMs += 300; slowLines.Add(line); },
            clockMs: () => nowMs, delayAsync: FakeDelay);
        Volatile.Write(ref recordedDelayMs, 0);
        slowDesk.Arm(2000, 1500);
        for (int i = 0; i < 200 && Volatile.Read(ref recordedDelayMs) == 0; i++) await Task.Delay(5);
        Check(Volatile.Read(ref recordedDelayMs) == 1200 && slowLines.Count == 1,
            "a status line that took 300 ms leaves 1200 ms of a 1500 ms wait (" + Volatile.Read(ref recordedDelayMs) + ")");
        await slowDesk.Dispatch("fader.cancel");
        await slowDesk.ArmedTakeRun;

        // 9. A cancelled take that is still unwinding is not "still going out": the next arm is taken. Its wait ends only
        //    when the test lets it (barrier), so the cancelled run is certainly still running at the second Arm.
        var unwind = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);
        Task HeldCancel(int ms, CancellationToken ct)
        {
            var tcs = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);
            ct.Register(() => unwind.Task.ContinueWith(_ => tcs.TrySetCanceled(ct)));
            return tcs.Task;
        }
        var rearmDesk = new DeskActions(quantCfg, FakeObs, vsMonitor: vs, clockMs: () => nowMs, delayAsync: HeldCancel);
        rearmDesk.Arm(2000, 1000);
        string rearmCancelled = await rearmDesk.Dispatch("fader.cancel");
        Check(!rearmDesk.ArmedTakeRun.IsCompleted, "the cancelled take is still unwinding (precondition)");
        string rearmed = rearmDesk.Arm(2000, 1000);
        Check(rearmCancelled.EndsWith(" · CANCELLED", StringComparison.Ordinal) && rearmed.EndsWith(" · ARMED", StringComparison.Ordinal) && rearmDesk.IsTakeArmed,
            "a new arm while a cancelled take still unwinds is armed, not refused as still going out");
        await rearmDesk.Dispatch("fader.cancel");
        unwind.SetResult();
        await rearmDesk.ArmedTakeRun;
        Check(takesTriggered == beforeInstant + 2, "neither cancelled take went out");

        // 10. A take that is really going out refuses a second Arm as a double press.
        var firingDesk = new DeskActions(quantCfg, FakeObs, vsMonitor: vs, clockMs: () => nowMs, delayAsync: (_, _) => Task.CompletedTask);
        var held = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);
        holdTake = held;
        Volatile.Write(ref takeHeld, false);
        int beforeFiring = takesTriggered;
        string firstArm = firingDesk.Arm(2000, 0);
        for (int i = 0; i < 400 && !Volatile.Read(ref takeHeld); i++) await Task.Delay(5);
        string secondArm = firingDesk.Arm(2000, 0);
        Check(firstArm.EndsWith(" · ARMED", StringComparison.Ordinal) && Volatile.Read(ref takeHeld) && secondArm.EndsWith("ignored: the armed one is still going out", StringComparison.Ordinal),
            "a second arm while the first take goes out is refused: " + secondArm);
        held.SetResult();
        await firingDesk.ArmedTakeRun;
        Check(takesTriggered == beforeFiring + 1, "only the first take went out");

        // 11. Two arms planning at once: the later one stands and the earlier one is cancelled, never left waiting.
        var overlapDesk = new DeskActions(quantCfg, FakeObs, vsMonitor: vs, clockMs: () => nowMs, delayAsync: FakeDelay);
        overlapDesk.Arm(2000, 1000);
        overlapDesk.Arm(2000, 1000);
        await overlapDesk.Dispatch("fader.cancel");
        var overlapRun = overlapDesk.ArmedTakeRun;
        Check(await Task.WhenAny(overlapRun, Task.Delay(3000)) == overlapRun && takesTriggered == beforeFiring + 1,
            "the earlier of two overlapping arms is cancelled, so the run ends after the later one's cancel");
    }
}
