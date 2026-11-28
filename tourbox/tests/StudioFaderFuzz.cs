// SPDX-License-Identifier: GPL-2.0-or-later
using System.Diagnostics;
using System.Text;
using System.Text.Json.Nodes;

namespace Fadester.TourBox;

/**
 * A randomised fault-injection self-test of the T-bar contract (docs/TBAR-SAFETY-CONTRACT.md; Sonnet QA round 14). Each
 * run drives one StudioFader against StudioFaderSelfTests.Obs, the fake that answers as the real helper does (equal
 * ticks are a read that throws "OBS did not park" when the slider is elsewhere; a move from the wrong tick is refused
 * "T-bar moved; actual N" in ticks), on a virtual clock, so a few thousand runs take seconds and every run is the same
 * for its seed. Half the runs allow the automatic close-out (Windows), half do not (the Mac host).
 *
 * The operator: Dial turns, trigger pulls, Cancel presses, waits, reconnects; a hand that grabs OBS's slider (also in
 * the middle of a throw, between the fader's reads and its write) and lets it go at a rail or leaves it part-way.
 * The faults: an OBS request that is lost before it lands, or lands and loses its reply (the release among them: the
 * native write lands, then the release request fails); a helper move lost before it lands, or landed and unconfirmed;
 * the helper unreachable for a stretch (OBS minimised); and a release whose cursor OBS reports late (a busy UI thread).
 * The hand never grabs while the helper is unreachable, nor within 0.06 of a position the fader wrote from or to since
 * its last throw from rest (or of a write under way): a helper that fails right then cannot report it, and OBS's cursor cannot tell it from the fader's own slider
 * (StudioFader.HandTolerance), so the contract's recovery ladder closes it out over the WebSocket as a lost slider. For
 * the same reason the helper does not fail on a write whose target sits within 0.06 of a hand.
 *
 * The invariants, checked on every request: no second release in one throw; no release with the Qt slider in 103..920;
 * no Studio Mode toggle without the automatic close-out; no write (slider move, release, Studio Mode toggle) on a
 * slider a hand holds; no write at all for a move or Cancel while everything is parked; and with the automatic
 * close-out, LeftPartWay only for a T-bar a hand has had since it was last at rest (never the fader's own throw). At the end (faults off, the
 * operator's Cancel, then the stop's cancel and settle): OBS at rest with the operator's transition back, or the T-bar
 * part-way in the operator's hand, or part-way with the operator told (LeftPartWay) since that throw opened.
 */
internal static class StudioFaderFuzz
{
    // 20 000 runs at these fault rates, about 5 s. Each fault the fuzz found also has its own case in Program.CheckRound14.
    internal const int Runs = 20_000, Steps = 32;
    // Ticks the fader itself can write (targets, Dial and fine steps): a hand there would be indistinguishable from it.
    private static readonly HashSet<int> HandTicksAvoid = [.. Enumerable.Range(0, 81).Select(k => StudioFader.ToSliderTick(k * 0.0125))];

    private sealed class Rig
    {
        public readonly StudioFaderSelfTests.Obs Obs = new();
        public readonly Random Rnd;
        public readonly bool Auto;
        public readonly List<string> Broken = [];
        public readonly StringBuilder Log = new();
        public bool Verbose;
        public long Now = Stopwatch.Frequency * 1000L;
        public bool Faults = true, HandOwned, ReleasedThisThrow, ToldSinceOpen, HandSinceRest;
        public int Outage, TbarWrites, Calls;
        public long LagUntil;
        // Every slider position the fader wrote from or to since its last throw from rest: any may be its own (OBS at rest
        // meanwhile does not end that: a lost reply can hide it from the fader).
        public readonly List<double> FaderSpots = [];
        public double LagCursor;
        public string Original = "";

        public Rig(int seed) { Rnd = new Random(seed); Auto = seed % 2 == 0; }

        public StudioFader Fader(StudioFader.Memory? resume) =>
            new(Rpc, nativeMove: Move, resume: resume, allowAutoCloseout: Auto)
            {
                Clock = () => Now,
                DelayAsync = ms => { Now += ms * Stopwatch.Frequency / 1000; return Task.CompletedTask; }
            };

        private void Break(string what) { Broken.Add(what); Log.Append(" !! ").Append(what); }
        private bool Chance(double p) => Faults && Rnd.NextDouble() < p;
        private bool Open => Obs.Origin != null;
        private void Opened(bool wasOpen) { if (!wasOpen && Open) { ReleasedThisThrow = false; ToldSinceOpen = false; } }
        public bool AtRest => !Open && StudioFader.ToSliderTick(Obs.Slider) == 0 && Obs.Cursor is 0 or 1 && Now >= LagUntil;

        private async Task Move(double from, double to)
        {
            if (++Calls > 200_000) throw new TimeoutException("the fuzz run did not end");
            Now += Stopwatch.Frequency / 1000;
            if (Outage > 0) { Outage--; throw new NativeRefusal("Cannot find the OBS T-bar slider."); }
            bool equal = StudioFader.ToSliderTick(from) == StudioFader.ToSliderTick(to);
            // The hand grabs OBS's slider between the fader's checks and this write.
            if (!equal && !HandOwned && Chance(0.12)) Grab(to);
            // A new throw from rest ends what the fader remembered of the last one (MoveAsync clears it too).
            if (!equal && StudioFader.ToSliderTick(from) == 0 && !Open) FaderSpots.Clear();
            if (!equal) { FaderSpots.Add(from); FaderSpots.Add(to); }
            // A failed write whose target sits next to a hand cannot be told from a write that landed (see the header).
            bool telling = !(HandOwned && Math.Abs(Obs.Slider - to) < 0.06);
            if (telling && Chance(0.09)) { if (Verbose) Log.Append($" [N {from:0.###}->{to:0.###} LOST]"); throw new IOException("Lost the OBS slider connection."); }
            if (!equal) TbarWrites++;
            if (Verbose) Log.Append($" [N {from:0.###}->{to:0.###} sl={StudioFader.ToSliderTick(Obs.Slider)}]");
            bool wasOpen = Open, handBefore = HandOwned;
            await Obs.NativeMove(from, to);
            if (!equal && handBefore) Break($"slider moved {from:0.###}->{to:0.###} under the operator's hand");
            Opened(wasOpen);
            if (!equal && Chance(0.09)) throw new InvalidOperationException("write unconfirmed: the slider did not answer in time.");
        }

        private async Task<JsonObject> Rpc(string name, JsonObject? data)
        {
            if (++Calls > 200_000) throw new TimeoutException("the fuzz run did not end");
            Now += Stopwatch.Frequency / 1000;
            if (name == "GetCurrentSceneTransitionCursor" && Now < LagUntil) return new JsonObject { ["transitionCursor"] = LagCursor };
            bool write = !name.StartsWith("Get", StringComparison.Ordinal);
            if (write && Chance(0.09)) { if (Verbose) Log.Append($" [{name} LOST]"); throw new IOException("OBS did not answer."); }
            bool release = name == "SetTBarPosition" && (bool?)data?["release"] == true;
            bool studioOff = name == "SetStudioModeEnabled" && (bool?)data?["studioModeEnabled"] == false;
            if (name is "SetTBarPosition" or "SetStudioModeEnabled" or "SetCurrentProgramScene" or "SetCurrentPreviewScene") TbarWrites++;
            if (release)
            {
                int tick = StudioFader.ToSliderTick(Obs.Slider);
                if (tick is >= StudioFader.ObsCancelMaxTick + 1 and < StudioFader.ObsFinishMinTick) Break($"release with the slider at tick {tick}");
                if (ReleasedThisThrow) Break("a second release in one throw");
                if (HandOwned) Break("a release on the operator's slider");
            }
            if (name == "SetStudioModeEnabled")
            {
                if (!Auto) Break("a Studio Mode toggle without the automatic close-out");
                if (studioOff && HandOwned) Break("a Studio Mode toggle under the operator's hand");
            }
            if (Verbose && write) Log.Append($" [{name}{(data == null ? "" : data.ToJsonString())}]");
            if (Verbose && !write) Log.Append($" <{name.Replace("Get", "")}>");
            bool wasOpen = Open;
            double cursorBefore = Obs.Cursor;
            JsonObject result;
            try { result = await Obs.Call(name, data); }
            catch (InvalidOperationException e) when (e.Message.StartsWith("Studio fader test failed", StringComparison.Ordinal))
            { throw new IOException("OBS refused: Studio Mode is off."); } // what OBS says to a T-bar write then
            if (release)
            {
                ReleasedThisThrow = true;
                // A busy UI thread: OBS reports the cursor where it was for a while.
                if (Chance(0.9)) { LagUntil = Now + (100 + Rnd.Next(3000)) * Stopwatch.Frequency / 1000; LagCursor = cursorBefore is > 0 and < 1 ? cursorBefore : 0.5; }
            }
            if (studioOff) LagUntil = 0;
            if (studioOff && !Open) HandOwned = false;
            Opened(wasOpen);
            if (!Open && StudioFader.ToSliderTick(Obs.Slider) == 0) HandSinceRest = false;
            if (write && Chance(0.09)) throw new IOException("OBS did not answer."); // landed; the reply is lost
            return result;
        }

        /** A hand on OBS's slider, at least 0.06 away from anywhere the fader's own slider may be (see the header). */
        public void Grab(double? writing = null)
        {
            double from = Obs.Slider;
            bool Near(double at) => Math.Abs(at - from) < 0.06 || (writing is double w && Math.Abs(at - w) < 0.06) ||
                FaderSpots.Any(spot => Math.Abs(at - spot) < 0.06);
            int tick = -1;
            for (int look = 0; look < 200 && tick < 0; look++)
            {
                int t = 150 + Rnd.Next(720);
                if (!HandTicksAvoid.Contains(t) && !Near(t / (double)StudioFader.SliderMax)) tick = t;
            }
            if (tick < 0) return; // nowhere a hand could be told from the fader's own slider
            bool wasOpen = Open;
            Obs.Slider = tick / (double)StudioFader.SliderMax;
            Obs.Origin ??= Obs.Program;
            Obs.Program = Obs.Preview;
            Obs.Cursor = Obs.Slider;
            LagUntil = 0;
            HandOwned = true; HandSinceRest = true;
            Opened(wasOpen);
            Log.Append($" hand@{tick}");
        }

        public void LetGo()
        {
            if (!HandOwned) return;
            bool finish = Rnd.Next(2) == 0;
            if (finish) { Obs.Preview = Obs.Origin!; Obs.Commits++; }
            else Obs.Program = Obs.Origin!;
            Obs.Origin = null; Obs.Cursor = 0; Obs.Slider = 0; HandOwned = false; HandSinceRest = false;
            Log.Append(finish ? " hand->Preview" : " hand->Program");
        }

        public async Task<string> Do(string what, Func<Task<string>> act)
        {
            Log.Append(' ').Append(what);
            string said;
            try { said = await act(); }
            catch (Exception e) when (e is InvalidOperationException or IOException or ObsError) { said = e.Message; }
            catch (Exception e) { Break(what + " threw " + e.GetType().Name + ": " + e.Message); said = e.Message; }
            if (said.Contains(StudioFader.LeftPartWay, StringComparison.Ordinal))
            {
                ToldSinceOpen = true; Log.Append("(told)");
                // Told only about a T-bar a hand has had since it was last at rest: otherwise the fader abandons its own
                // throw with a false message (how agy QA round 6 findings 2, 4 and 5 show once no write gets through).
                // The Mac host leaves every remembered T-bar to the operator, by design.
                if (Auto && !HandSinceRest) Break("told the operator a T-bar no hand touched is theirs");
            }
            else if (said.Length > 0) Log.Append(Verbose ? "(x: " + said + ")" : "(x)");
            return said;
        }

        public bool Parked(StudioFader f) => AtRest && !HandOwned && f.Position == 0 && !f.HasRememberedSweep;
    }

    /** Returns a line for the self-test output; throws with the first broken run's seed and steps. */
    internal static async Task<string> RunAsync()
    {
        int broken = 0, toldEnds = 0, handEnds = 0, restEnds = 0;
        var kinds = new SortedDictionary<string, int>();
        var examples = new SortedDictionary<string, string>();
        string? first = null;
        // FADESTER_FUZZ_SEED=n replays one run with every request in its log (for a failure this reports).
        int only = int.TryParse(Environment.GetEnvironmentVariable("FADESTER_FUZZ_SEED"), out int o) ? o : -1;
        for (int seed = 0; seed < Runs; seed++)
        {
            if (only >= 0 && seed != only) continue;
            var rig = new Rig(seed) { Verbose = only >= 0 };
            await OneRunAsync(rig);
            if (rig.Broken.Count > 0) { string kind = System.Text.RegularExpressions.Regex.Replace(rig.Broken[0], @"[\d.]+", "N"); kinds[kind] = kinds.GetValueOrDefault(kind) + 1; if (!examples.ContainsKey(kind)) examples[kind] = $"seed {seed} ({(rig.Auto ? "auto" : "Mac host")}):{rig.Log}"; broken++; first ??= $"seed {seed} ({(rig.Auto ? "auto" : "Mac host")}): {rig.Broken[0]}\n steps:{rig.Log}"; }
            else if (rig.AtRest) restEnds++;
            else if (rig.HandOwned) handEnds++;
            else toldEnds++;
        }
        if (first != null) throw new Exception($"T-bar fuzz self-test: {broken} of {Runs} runs broke the contract ({string.Join("; ", kinds.Select(k => k.Value + " x " + k.Key))}). First: {first}\n{string.Join("\n", examples.Select(e => e.Key + " <= " + e.Value))}");
        return $"T-bar fuzz: {Runs} runs x {Steps} steps (half without automatic close-out), no invariant broken; ended at rest {restEnds}, in the operator's hand {handEnds}, left part-way and told {toldEnds}.";
    }

    private static async Task OneRunAsync(Rig rig)
    {
        var r = rig.Rnd;
        rig.Obs.Transition = r.Next(3) == 0 ? "Coupe" : "Fondu"; // a Cut selected: the throw lends the Fade
        rig.Original = rig.Obs.Transition;
        var fader = rig.Fader(null);
        double[] targets = [0.2, 0.35, 0.5, 0.65, 0.8, 1.0, 0.0];
        for (int step = 0; step < Steps && rig.Broken.Count == 0; step++)
        {
            int op = r.Next(100);
            if (op < 22)
            {
                double t = targets[r.Next(targets.Length)];
                int commits = rig.Obs.Commits;
                string said = await rig.Do($"pull{t}", async () => { await fader.MoveToAsync(t); return ""; });
                // Parked at a rail after a finish or a cancel that went through: the same pull again writes nothing.
                if (said == "" && (t == 0 || rig.Obs.Commits > commits) && rig.Parked(fader))
                {
                    int writes = rig.TbarWrites;
                    await rig.Do($"again{t}", async () => { await fader.MoveToAsync(t); await fader.MoveToAsync(t); return ""; });
                    if (rig.TbarWrites != writes && rig.Broken.Count == 0) rig.Broken.Add($"{rig.TbarWrites - writes} writes for a pull that stays parked at {t}");
                }
            }
            else if (op < 40) await rig.Do("dial+", () => fader.DispatchAsync(r.Next(4) == 0 ? "fader.fineForward" : "fader.forward"));
            else if (op < 50) await rig.Do("dial-", () => fader.DispatchAsync("fader.back"));
            else if (op < 62)
            {
                bool parked = rig.Parked(fader);
                int writes = rig.TbarWrites;
                await rig.Do("cancel", async () => { await fader.CancelAsync(); return ""; });
                if (parked && rig.TbarWrites != writes && rig.Broken.Count == 0) rig.Broken.Add("a Cancel wrote with everything parked");
            }
            else if (op < 68) { if (rig.Outage == 0 && !rig.HandOwned) rig.Grab(); }
            else if (op < 73) rig.LetGo();
            else if (op < 82) { int ms = r.Next(2500); rig.Now += ms * Stopwatch.Frequency / 1000; rig.Log.Append($" wait{ms}"); }
            else if (op < 89)
            {
                var memory = fader.Leave();
                fader = rig.Fader(memory);
                var next = fader;
                await rig.Do("reconnect", () => rig.Auto ? next.ResumeAsync() : next.ResumeWithoutWritingAsync());
            }
            else if (op < 93) { if (!rig.HandOwned) { rig.Outage = 1 + r.Next(6); rig.Log.Append($" outage{rig.Outage}"); } }
            else
            {
                // The stop's cancel mid-run (a Quit), then the next connection.
                await rig.Do("stop", async () => { await fader.CancelOwnedAsync(repay: false); await fader.SettleAsync(); return ""; });
                var memory = fader.Leave();
                fader = rig.Fader(memory);
                var next = fader;
                await rig.Do("reconnect", () => rig.Auto ? next.ResumeAsync() : next.ResumeWithoutWritingAsync());
            }
        }
        if (rig.Broken.Count > 0) return;
        // The end: no more faults; OBS catches up; the operator presses Cancel (a second press after a latch), then Quit.
        rig.Faults = false; rig.Outage = 0;
        rig.Now += 3000 * Stopwatch.Frequency / 1000;
        rig.LagUntil = 0;
        if (rig.HandOwned && r.Next(2) == 0) rig.LetGo();
        for (int press = 0; press < 2; press++) await rig.Do("cancel", async () => { await fader.CancelAsync(); return ""; });
        await rig.Do("quit", async () => { await fader.CancelOwnedAsync(repay: false); await fader.SettleAsync(); return ""; });
        if (rig.Broken.Count > 0) return;
        if (rig.AtRest)
        {
            if (rig.Obs.Transition != rig.Original) rig.Broken.Add($"ended at rest with {rig.Obs.Transition} selected, not the operator's {rig.Original}");
        }
        else if (!rig.HandOwned && !rig.ToldSinceOpen)
            rig.Broken.Add($"ended part-way (slider tick {StudioFader.ToSliderTick(rig.Obs.Slider)}, cursor {rig.Obs.Cursor}) without telling the operator");
    }
}
