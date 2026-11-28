// SPDX-License-Identifier: GPL-2.0-or-later
using System.Diagnostics;
using System.Text;
using System.Text.Json.Nodes;

namespace Fadester.TourBox;

/**
 * A randomised fault-injection self-test of the T-bar contract (docs/TBAR-SAFETY-CONTRACT.md; Sonnet QA rounds 14 and
 * 15, agy QA round 7). Each run drives one StudioFader against StudioFaderSelfTests.Obs on a virtual clock, so the runs
 * take seconds and every run is the same for its seed. Half the runs allow the automatic close-out (Windows), half do
 * not (the Mac host, with the Mac helper's refusal text); half report an unreleased slider at tick 0 or 1023 as a rail.
 *
 * OBS, as the contract describes OBS 33 (StudioFaderSelfTests.Obs.ObsZones), with "swap scenes after a transition" off
 * on half the runs (its releases then leave Preview on Program; Obs.SwapOff): a release finishes from tick 921, cancels up
 * to tick 102 and leaves the transition open between; the cursor follows the slider as tick / 1024 and reads 1.0 at rest
 * after a finish; Studio Mode off closes an open transition. The helper as NativeTBar does it: equal ticks are a read
 * (600 ms, then "OBS did not park" when the slider is elsewhere); a move from the wrong tick is refused in ticks; a
 * request can time out after 3 s, its write landed or not.
 *
 * The operator: Dial turns, trigger pulls (also in the controller's 0.01-0.19 and 0.81-0.99 bands), Cancel presses,
 * waits, reconnects, stops; a hand that grabs OBS's slider (also in the middle of a throw, between the fader's checks and
 * its write), at once or dragging it over several reads, and lets it go at a rail or leaves it part-way; Transition
 * clicked in OBS (OBS's own timed transition, its cursor moving); Studio Mode turned off and on in OBS; another
 * transition chosen in OBS (also while the connection is down) and Program or Preview changed in OBS (also to a third
 * scene, c) while nothing is open.
 * The faults: an OBS request (reads too) lost before it lands, or landed with its reply lost (the release among them);
 * a slider move lost before it lands, landed and unconfirmed, or timed out; the helper unreachable for a stretch; and a
 * release whose effects OBS shows late (a busy UI thread: the cursor where the throw was, Program not yet changed).
 *
 * Blind spot, exactly: the code takes a steady cursor within StudioFader.HandTolerance (0.03, about 30 ticks; not
 * measured on a real OBS 33) of a position its own moves could have left the slider at for its own slider. A hand that
 * stops in that band at the very moment the helper fails is closed out as a lost slider: on Windows a Studio Mode toggle
 * under that small nudge (never a release, never a locked Transition button); on the Mac nothing (no automatic close-out).
 * So the helper never fails while the fuzz hand sits within 0.035 of such a position (or of a write's target); the hand
 * itself may stop anywhere a working helper can see it (agy QA round 9: it used to keep 0.035 away from them all, which
 * hid a hand found on the fader's own last position).
 *
 * The invariants, checked on every request, before any fault: no second release in one throw; no release with the Qt
 * slider at ticks 103..920; no Studio Mode toggle without the automatic close-out, or with nothing open in OBS (section
 * 5.2); no T-bar request with Studio Mode off; no write on a slider a hand holds or during OBS's own transition; no slider
 * write replayed after an uncertain one before a cursor read reconciles it (section 4.2: the same write again once
 * OBS's cursor shows the slider still where it starts, under the helper's own tick check, is a new write); no write at all for a move or Cancel while everything is parked,
 * also a full pull repeated within the 450 ms double-press guard (section 3.2; the controller sends 1 once per pull);
 * Studio Mode turned back on only within 30 s of the fader's own off (an operator's off inside that window cannot be told
 * from the fader's own restore whose answer was lost); and with the automatic close-out,
 * LeftPartWay only for a T-bar a hand (or OBS's own transition) has had since it was last at rest.
 * At the end, faults off: on Windows a Quit alone (the stop's cancel and settle), on the Mac the operator's Cancel and
 * then a Quit; then Studio Mode is on (unless the operator turned it off in OBS, or the fader's own 30 s to turn it
 * back on ran out), and OBS is at rest with the operator's transition back and Program and Preview two
 * different scenes (in runs only the fader drove: the sweep's two scenes; which way round, the half-way outcome, is
 * checked by StudioFaderSelfTests and TbarSafetyVectorChecks, not here), or the T-bar is in the operator's hand, or
 * part-way with the operator told, or (Sonnet QA round 21) the throw's destination as both at 1 after a cancel's
 * close-out cut short before Program was put back, with the Quit itself saying CancelCutShort, nothing written since and
 * the memory kept (Sonnet QA round 22; agy QA round 14: the destination is recorded when the throw opens, so it may be
 * the third scene). The fader cannot tell that from an operator's own transition with "swap scenes" off, so it does not
 * switch Program itself. During the run: Preview is never cued to the origin over a cancel's close-out cut short after
 * its Studio Mode off landed, however it was cut short; the rig judges a cancel itself by the half-way rule (agy QA
 * rounds 14 and 16). The fader's off also lands with only its answer lost, and with the read after it lost too (Sonnet
 * QA round 24); the summary counts both.
 * Not asserted: the 2 s for OBS's Transition button (section 5, acceptance); a close-out after an accepted release waits
 * up to 1.5 s for OBS and its reads take 0.45 s more, so with a busy OBS it can pass 2 s by design.
 */
internal static class StudioFaderFuzz
{
    // 20 000 runs at these fault rates, a few seconds. Each fault the fuzz found also has its own case in Program.CheckRound14
    // or CheckRound15.
    internal const int Runs = 20_000, Steps = 32;
    internal const double HandMargin = 0.035;
    // Ticks the fader itself can write (targets, Dial and fine steps): a hand there would be indistinguishable from it.
    private static readonly HashSet<int> HandTicksAvoid = [.. Enumerable.Range(0, 81).Select(k => StudioFader.ToSliderTick(k * 0.0125))];
    private static readonly double[] Targets = [0.05, 0.15, 0.2, 0.35, 0.5, 0.65, 0.8, 0.85, 0.95, 1.0, 0.0];

    private sealed class Rig
    {
        public readonly StudioFaderSelfTests.Obs Obs = new() { ObsZones = true };
        public readonly Random Rnd;
        public readonly bool Auto;
        public readonly List<string> Broken = [];
        public readonly StringBuilder Log = new();
        public bool Verbose;
        public long Now = Stopwatch.Frequency * 1000L;
        public bool Others;                              // a hand, OBS's own transition or the operator's changes in OBS took part
        public bool StaleRead;                           // the fader's last cursor read showed OBS as it was (a busy OBS)
        public bool OperatorStudioOff;                   // the last Studio Mode off was the operator's (in OBS)
        public long FaderOffAt;                          // when the fader last turned Studio Mode off
        public bool Faults = true, HandOwned, ReleasedThisThrow, ToldSinceOpen, OtherSinceRest;
        public string? LastOrigin, LastDestination; // the scenes of the throw that last opened OBS's transition (agy QA round 14)
        public bool FaderStudioOffSinceOpen;       // the fader turned Studio Mode off since then
        public bool CancelCutShortOpen;            // a cancel's close-out lost its Program write after Studio Mode off and on
        public static int OffAnswersLost, OffAnswerAndReadLost; // across the runs: the fader's off landed with its answer lost (and the read after it)
        private bool OffAnswerJustLost;
        public string Op = "";                     // the operation under way (Do)

        public double FaderPos;                    // where the fader's slider is by its own account: a move's start, its end once confirmed
        public double ReleasedAt;                  // where this throw's release was sent (with ReleasedThisThrow)
        public bool MoveFailedInOp;                // a slider write failed during the operation under way (a lost-slider recovery follows)

        /**
         * Whether the fader's Studio Mode off that just landed is a cancel's close-out, judged by the rig from what it saw
         * written, by the fader's rules (agy QA rounds 16 and 17; Sonnet QA round 25, findings 2 and 3; nothing of the
         * fader's state is read): a released throw by where its release went; after a failed slider move in this
         * operation, a lost-slider recovery, by where the fader's slider was (FaderPos), below 0.5 a cancel; otherwise a
         * reconnect (half-way) by the slider position the fader wrote nearest OBS's cursor, and a Cancel, Quit or stop
         * (never half-way) is always a cancel.
         */
        private bool CancelCloseOutNow()
        {
            if (ReleasedThisThrow) return ReleasedAt < 0.5;
            if (MoveFailedInOp) return FaderPos < 0.5;
            if (Op == "reconnect")
            {
                double shown = Now < LagUntil ? LagCursor : Obs.Cursor;
                return FaderSpots.Append(FaderPos).OrderBy(spot => Math.Abs(spot - shown)).First() < 0.5;
            }
            return Op is "cancel" or "quit" or "stop";
        }
        public int Outage, TbarWrites, Calls;
        public long LagUntil, AutoFrom, AutoUntil;
        public double LagCursor;
        public double LastFrom;                          // where the slider was before the fader's last move
        public string? LagProgram;
        public string Original = "";
        public (double From, double To)? Uncertain;     // the last slider write that may or may not have landed
        public bool Reconciled;                          // a cursor read since showed the slider still where that write starts
        public readonly Queue<int> HandPath = new();     // a dragging hand: one tick per cursor read
        // Every slider position the fader wrote from or to since its last throw from rest: any may be its own (OBS at rest
        // meanwhile does not end that: a lost reply can hide it from the fader).
        public readonly List<double> FaderSpots = [];

        public Rig(int seed)
        {
            Rnd = new Random(seed);
            Auto = seed % 2 == 0;
            Obs.ReportRails = seed / 2 % 2 == 1;
            Obs.SwapOff = seed / 4 % 2 == 1;
            Obs.MacText = !Auto;
        }

        public StudioFader Fader(StudioFader.Memory? resume) =>
            new(Rpc, nativeMove: Move, resume: resume, allowAutoCloseout: Auto)
            {
                Clock = () => Now,
                DelayAsync = ms => { Now += ms * Stopwatch.Frequency / 1000; return Task.CompletedTask; }
            };

        private void Break(string what) { if (Broken.Count == 0 || Verbose) Broken.Add(what); Log.Append(" !! ").Append(what); }
        private bool Chance(double p) => Faults && Rnd.NextDouble() < p;
        private bool Open => Obs.Origin != null;
        private bool AutoRunning => AutoUntil != 0;
        private void Ms(int ms) => Now += ms * Stopwatch.Frequency / 1000;
        private void Opened(bool wasOpen)
        {
            if (wasOpen || !Open) return;
            ReleasedThisThrow = false; ToldSinceOpen = false; FaderStudioOffSinceOpen = false; CancelCutShortOpen = false;
            LastOrigin = Obs.Origin; LastDestination = Obs.Preview; // while open, OBS shows the destination as Preview
        }
        public bool AtRest => !Open && StudioFader.ToSliderTick(Obs.Slider) == 0 && Obs.Cursor is 0 or 1 && Now >= LagUntil && !AutoRunning && HandPath.Count == 0;

        /** OBS's own timed transition (Transition clicked in OBS): ends by itself, Preview to Program. */
        private void Tick()
        {
            if (AutoRunning && Now >= AutoUntil)
            {
                (Obs.Program, Obs.Preview) = (Obs.Preview, Obs.Program);
                Obs.Cursor = 1; AutoUntil = 0;
            }
        }

        private async Task Move(double from, double to)
        {
            if (++Calls > 200_000) throw new TimeoutException("the fuzz run did not end");
            Ms(1); Tick();
            bool equal = StudioFader.ToSliderTick(from) == StudioFader.ToSliderTick(to);
            if (!equal) FaderPos = from; // the fader's own position until the move is confirmed
            try { await MoveCore(from, to, equal); }
            catch { MoveFailedInOp |= !equal; throw; } // a failed write (not a slider read) starts a lost-slider recovery
            if (!equal) FaderPos = to;
        }

        private async Task MoveCore(double from, double to, bool equal)
        {
            if (Outage > 0) { Outage--; throw new NativeRefusal("Cannot find the OBS T-bar slider."); }
            // The hand grabs OBS's slider between the fader's checks and this write.
            // A hand holding the slider ends the transition at a rail just before a read (agy QA round 10, finding 2: OBS ends
            // it between the fader's look and a slider read that then fails).
            if (equal && HandOwned && HandPath.Count == 0 && Chance(0.05)) LetGo();
            // ... or before a read, such as the check that a release parked the slider (agy QA round 9, finding 1).
            if (!HandOwned && HandPath.Count == 0 && Chance(equal ? 0.06 : 0.12)) Grab(equal ? null : to);
            // A failed write whose target sits next to a hand cannot be told from a write that landed (see the header).
            bool telling = !(HandOwned && (Math.Abs(Obs.Slider - to) < HandMargin || FaderSpots.Any(spot => Math.Abs(Obs.Slider - spot) < HandMargin))) &&
                !(HandPath.Count > 0 && Math.Abs(HandPath.Last() / (double)StudioFader.SliderMax - to) < HandMargin);
            if (telling && Chance(0.06)) { Lost(from, to, equal); throw new IOException("Lost the OBS slider connection."); }
            if (!equal) TbarWrites++;
            if (Verbose) Log.Append($" [N {from:0.###}->{to:0.###} sl={StudioFader.ToSliderTick(Obs.Slider)}]");
            bool wasOpen = Open, handBefore = HandOwned;
            if (equal && StudioFader.ToSliderTick(Obs.Slider) != StudioFader.ToSliderTick(to)) Ms(600); // NativeTBar polls 24 reads first
            await Obs.NativeMove(from, to);
            if (!equal)
            {
                // A replay is a write the helper made (a refused one wrote nothing).
                if (Uncertain is var (uf, ut) && !Reconciled && StudioFader.ToSliderTick(uf) == StudioFader.ToSliderTick(from) && StudioFader.ToSliderTick(ut) == StudioFader.ToSliderTick(to))
                    Break($"an uncertain slider write {from:0.###}->{to:0.###} was replayed");
                Uncertain = null;
                if (handBefore) Break($"slider moved {from:0.###}->{to:0.###} under the operator's hand");
                // A move the helper made (a refused one wrote nothing: OBS's own transition leaves its slider at 0).
                if (AutoRunning) Break("a slider moved during OBS's own transition");
            }
            Opened(wasOpen);
            if (!equal && StudioFader.ToSliderTick(from) == 0 && !wasOpen) FaderSpots.Clear(); // a new throw from rest
            if (!equal) { FaderSpots.Add(from); FaderSpots.Add(to); LastFrom = from; }
            if (!equal && telling && Chance(0.06)) { Uncertain = (from, to); Reconciled = false; throw new InvalidOperationException("write unconfirmed: the slider did not answer in time."); }
            if (!equal && telling && Chance(0.03)) { Uncertain = (from, to); Reconciled = false; Ms(3000); throw new TimeoutException("The operation has timed out."); }
        }

        private void Lost(double from, double to, bool equal)
        {
            if (Verbose) Log.Append($" [N {from:0.###}->{to:0.###} LOST]");
            if (!equal) { Uncertain = (from, to); Reconciled = false; FaderSpots.Add(from); FaderSpots.Add(to); }
        }

        private async Task<JsonObject> Rpc(string name, JsonObject? data)
        {
            if (++Calls > 200_000) throw new TimeoutException("the fuzz run did not end");
            Ms(1); Tick();
            bool write = !name.StartsWith("Get", StringComparison.Ordinal);
            bool release = name == "SetTBarPosition" && (bool?)data?["release"] == true;
            bool studioOff = name == "SetStudioModeEnabled" && (bool?)data?["studioModeEnabled"] == false;
            // The invariants, before any fault: an attempt is what counts.
            if (name == "SetTBarPosition" && !Obs.Studio) Break("a T-bar request with Studio Mode off");
            if (release)
            {
                int tick = StudioFader.ToSliderTick(Obs.Slider);
                if (tick is > StudioFader.ObsCancelMaxTick and < StudioFader.ObsFinishMinTick) Break($"release with the slider at tick {tick}");
                if (ReleasedThisThrow) Break("a second release in one throw");
                if (HandOwned) Break("a release on the operator's slider");
                ReleasedThisThrow = true; ReleasedAt = (double?)data?["position"] ?? Obs.Slider;
            }
            if (name == "SetStudioModeEnabled" && !studioOff && !Obs.Studio)
            {
                // Studio Mode back on only as the fader's own debt: after its own off, within 30 s (Sonnet QA round 16).
                // Within the window an operator's off cannot be told from the fader's own restore whose answer was lost (Sonnet
                // QA round 16: "except within the debt window right before its own T-bar action").
                if (Now - FaderOffAt > 31 * Stopwatch.Frequency) Break("Studio Mode turned back on outside the fader's own 30 s");
            }
            if (studioOff) { OperatorStudioOff = false; FaderOffAt = Now; }
            // A cancel whose own close-out (Studio Mode off, landed) was cut short before Program was put back, however it was
            // cut short (Program's write lost, the off's answer lost with or without the read after it, Studio Mode on
            // failing, a lost scene read): OBS with the destination as both. Preview is never cued to the origin over it (agy
            // QA rounds 14 and 16): that would call the cancel closed with the destination live. CancelCutShortOpen is the
            // rig's own judgement from what it saw written, not the fader's mark or memory (see CancelCloseOutNow).
            if (name == "SetCurrentPreviewScene" && (string?)data?["sceneUuid"] == LastOrigin && CancelCutShortOpen && !OtherSinceRest &&
                Obs.Program == LastDestination && Obs.Preview == LastDestination)
                Break("Preview cued to the origin over a cancel cut short with the destination live");
            if (name == "SetStudioModeEnabled")
            {
                if (!Auto) Break("a Studio Mode toggle without the automatic close-out");
                if (studioOff && HandOwned) Break("a Studio Mode toggle under the operator's hand");
                // Only when the fader's last look was true: a busy OBS can end what it still showed open in the meantime.
                if (studioOff && !Open && Now >= LagUntil && !StaleRead && !AutoRunning) Break("a Studio Mode toggle with nothing open in OBS");
            }
            if (AutoRunning && (release || studioOff)) Break("a write during OBS's own transition");
            // Studio Mode turned back on (owed after a lost restore) is not a T-bar write; turning it off is.
            if (name is "SetTBarPosition" or "SetCurrentProgramScene" or "SetCurrentPreviewScene" || studioOff) TbarWrites++;
            bool readAfterOff = name == "GetStudioModeEnabled" && OffAnswerJustLost;
            OffAnswerJustLost = false; // only the very next request is the read after the off (agy QA round 17, note)
            if (readAfterOff && Chance(0.5)) { OffAnswerAndReadLost++; if (Verbose) Log.Append(" [GetStudioModeEnabled LOST after the off]"); throw new IOException("OBS did not answer."); }
            if (Chance(write ? 0.08 : 0.03))
            {
                if (Verbose) Log.Append($" [{name} LOST]");
                throw new IOException("OBS did not answer.");
            }
            if (name == "SetCurrentProgramScene") CancelCutShortOpen = false;
            if (studioOff) { FaderStudioOffSinceOpen = true; CancelCutShortOpen = CancelCloseOutNow(); } // only an off that landed (Sonnet QA round 23, finding 5)
            if (name == "GetCurrentSceneTransitionCursor")
            {
                if (HandPath.Count > 0)
                {
                    int t = HandPath.Dequeue();
                    bool wasOpenHand = Open;
                    // A step that leaves the slider on its tick is not yet a hand anyone could see (the helper's own tick
                    // check passes): the hand holds the slider once it has moved it.
                    if (t == StudioFader.ToSliderTick(Obs.Slider) && !HandOwned) goto Shown;
                    Obs.Slider = t / (double)StudioFader.SliderMax; Obs.Cursor = t / 1024.0;
                    Obs.Origin ??= Obs.Program; Obs.Program = Obs.Preview;
                    HandOwned = true; OtherSinceRest = true; Others = true; LagUntil = 0;
                    Opened(wasOpenHand);
                }
                Shown:
                double shownNow = Now < LagUntil ? LagCursor : Obs.Cursor;
                StaleRead = Now < LagUntil;
                if (Uncertain is var (rf, _) && Math.Abs(shownNow - StudioFader.ToSliderTick(rf) / 1024.0) < 0.002) Reconciled = true;
                if (Verbose && (Now < LagUntil || AutoRunning)) Log.Append($" <cursor {(Now < LagUntil ? "lag " + LagCursor.ToString("0.####") : "auto")}>");
                if (Now < LagUntil) return new JsonObject { ["transitionCursor"] = LagCursor };
                if (AutoRunning) return new JsonObject { ["transitionCursor"] = Math.Clamp((Now - AutoFrom) / (double)(AutoUntil - AutoFrom), 0.001, 0.999) };
            }
            if (Verbose) Log.Append(write ? $" [{name}{(data == null ? "" : data.ToJsonString())}]" : $" <{name.Replace("Get", "")}>");
            if (name == "SetTBarPosition" && !Obs.Studio) throw new IOException("OBS refused: Studio Mode is off.");
            bool wasOpen = Open;
            double cursorBefore = Obs.Cursor;
            string programBefore = Obs.Program;
            JsonObject result = await Obs.Call(name, data);
            // A busy UI thread: OBS shows the cursor where the throw was before the slider's last move (that move waits for
            // the same thread), and Program as it was, for a while.
            double shown = LastFrom > 0 ? StudioFader.ToSliderTick(LastFrom) / 1024.0 : cursorBefore;
            if (release && shown is > 0 and < 1 && Chance(0.6))
            {
                LagUntil = Now + (100 + Rnd.Next(3000)) * Stopwatch.Frequency / 1000;
                LagCursor = shown;
                LagProgram = programBefore;
            }
            if (studioOff) { LagUntil = 0; if (!Open) HandOwned = false; }
            if (Now < LagUntil && LagProgram != null)
            {
                if (name == "GetSceneList") result["currentProgramSceneUuid"] = LagProgram;
                if (name == "GetCurrentProgramScene") result["sceneUuid"] = LagProgram;
            }
            Opened(wasOpen);
            if (!Open && StudioFader.ToSliderTick(Obs.Slider) == 0 && !AutoRunning && HandPath.Count == 0) HandOwned = false;
            if (write && Chance(0.08) || studioOff && Chance(0.15)) // landed; the reply is lost (an off more often: Sonnet QA round 24)
            {
                if (studioOff) { OffAnswersLost++; OffAnswerJustLost = true; }
                throw new IOException("OBS did not answer.");
            }
            return result;
        }

        /** A hand on OBS's slider, at least HandMargin from anywhere the fader's own slider may be (see the header). */
        public void Grab(double? writing = null, bool drag = false)
        {
            if (!Open && Obs.Program == Obs.Preview) return; // no transition from a scene to itself: the T-bar does nothing in OBS
            if (AutoRunning) return; // OBS's own timed transition is running: its cursor, not a hand's
            double from = Obs.Slider;
            // Not on the slider's own tick or the write under way's (a hand there is the fader's slider to anyone); near the
            // fader's other positions it may stop: the helper then never fails (see telling in Move; agy QA round 9).
            bool Near(double at) => Math.Abs(at - from) < 1.5 / StudioFader.SliderMax || (writing is double w && Math.Abs(at - w) < HandMargin) ||
                (Outage > 0 && FaderSpots.Any(spot => Math.Abs(at - spot) < HandMargin)); // an unreachable helper: the blind spot
            int tick = -1;
            for (int look = 0; look < 200 && tick < 0; look++)
            {
                int t = 103 + Rnd.Next(818);
                if (!HandTicksAvoid.Contains(t) && !Near(t / (double)StudioFader.SliderMax)) tick = t;
            }
            if (tick < 0) return; // nowhere a hand could be told from the fader's own slider
            if (drag)
            {
                // Over a few cursor reads, from where the slider is to where the hand stops.
                int start = StudioFader.ToSliderTick(from), steps = 2 + Rnd.Next(4);
                for (int i = 1; i <= steps; i++) HandPath.Enqueue(start + (tick - start) * i / steps);
                Log.Append($" drag@{tick}");
                return;
            }
            bool wasOpen = Open;
            Obs.Slider = tick / (double)StudioFader.SliderMax;
            Obs.Origin ??= Obs.Program;
            Obs.Program = Obs.Preview;
            Obs.Cursor = tick / 1024.0;
            LagUntil = 0;
            HandOwned = true; OtherSinceRest = true; Others = true;
            Opened(wasOpen);
            Log.Append($" hand@{tick}");
        }

        /** A drag stops where it was going. */
        public void StopDrag()
        {
            if (HandPath.Count == 0) return;
            int t = HandPath.Last(); HandPath.Clear();
            bool wasOpen = Open;
            Obs.Slider = t / (double)StudioFader.SliderMax; Obs.Cursor = t / 1024.0;
            Obs.Origin ??= Obs.Program; Obs.Program = Obs.Preview;
            HandOwned = true; OtherSinceRest = true;
            Opened(wasOpen);
        }

        public void LetGo()
        {
            if (!HandOwned || HandPath.Count > 0) return;
            int tick = StudioFader.ToSliderTick(Obs.Slider);
            bool finish = Rnd.Next(2) == 0;
            if (finish) { Obs.Preview = Obs.Origin!; Obs.Commits++; }
            else Obs.Program = Obs.Origin!;
            Obs.Origin = null; Obs.Cursor = finish ? 1 : 0; Obs.Slider = 0; HandOwned = false; LagUntil = 0;
            Log.Append(finish ? $" hand{tick}->Preview" : $" hand{tick}->Program");
        }

        /** Another transition chosen in OBS (OBS takes it only with nothing open): the operator's from now on. */
        public void OperatorTransition()
        {
            if (Open || AutoRunning || HandPath.Count > 0 || Obs.Cursor is > 0 and < 1) return;
            // Never the Fade the fader lends: picking that while a loan is owed back cannot be told from the loan.
            string pick = Obs.Transition == "Coupe" ? "Stinger" : "Coupe";
            Obs.Transition = pick; Original = pick; Others = true;
            Log.Append($" transition={pick}");
        }

        /** Program or Preview changed in OBS while nothing is open: a cut, a cue, or a third scene. */
        public void OperatorScenes()
        {
            if (Open || AutoRunning || HandPath.Count > 0 || !Obs.Studio) return;
            switch (Rnd.Next(3))
            {
                case 0: (Obs.Program, Obs.Preview) = (Obs.Preview, Obs.Program); break; // a Cut
                case 1: Obs.Preview = Obs.Preview == "c" ? (Obs.Program == "a" ? "b" : "a") : "c"; break; // a cue
                default: Obs.Program = "c"; Obs.Preview = Obs.Program == "a" ? "b" : "a"; break; // a third scene live
            }
            if (Obs.Program == Obs.Preview) Obs.Preview = Obs.Program == "a" ? "b" : "a";
            Others = true;
            Log.Append($" scenes={Obs.Program}/{Obs.Preview}");
        }

        /** Studio Mode turned off, or on, in OBS by the operator. */
        public void OperatorStudio(bool on)
        {
            if (!on && (!Obs.Studio || Open || HandOwned || HandPath.Count > 0 || AutoRunning)) return;
            if (on && Obs.Studio) return;
            Obs.Studio = on; OperatorStudioOff = !on; Others = true;
            Log.Append(on ? " studioOn" : " studioOff");
        }

        /** Transition clicked in OBS: OBS runs its own timed transition. */
        public void ObsTransition()
        {
            // Not while a busy OBS still shows a release it has run (its view and its scenes would disagree).
            if (Open || HandOwned || HandPath.Count > 0 || AutoRunning || !Obs.Studio || Obs.Program == Obs.Preview || Now < LagUntil) return;
            AutoFrom = Now; AutoUntil = Now + (300 + Rnd.Next(1200)) * Stopwatch.Frequency / 1000;
            OtherSinceRest = true; Others = true;
            Log.Append(" obsTransition");
        }

        public async Task<string> Do(string what, Func<Task<string>> act)
        {
            Log.Append(' ').Append(what);
            Op = what; MoveFailedInOp = false;
            string said;
            try { said = await act(); }
            catch (Exception e) when (e is InvalidOperationException or IOException or ObsError or TimeoutException) { said = e.Message; }
            catch (Exception e) { Break(what + " threw " + e.GetType().Name + ": " + e.Message); said = e.Message; }
            if (said.Contains(StudioFader.LeftPartWay, StringComparison.Ordinal))
            {
                ToldSinceOpen = true; Log.Append("(told)");
                // Told only about a T-bar a hand (or OBS's own transition) has had since it was last at rest: otherwise the
                // fader abandons its own throw with a false message. The Mac host leaves every remembered T-bar to the
                // operator, by design.
                if (Auto && !OtherSinceRest) Break("told the operator a T-bar no hand touched is theirs");
            }
            else if (said.Length > 0) Log.Append(Verbose ? "(x: " + said + ")" : "(x)");
            // Contains: through a reconnect's ResumeAsync the line comes prefixed ("T-bar: ...") (Sonnet QA round 22).
            if (said.Contains(StudioFader.CancelCutShort, StringComparison.Ordinal))
            {
                Log.Append("(told cut short)");
            }
            return said;
        }

        /** A hand within the margin of a position the fader's own moves could have left the slider at. */
        public bool HandNearOwnSpot => (HandOwned || HandPath.Count > 0) &&
            FaderSpots.Any(spot => Math.Abs((HandPath.Count > 0 ? HandPath.Last() / (double)StudioFader.SliderMax : Obs.Slider) - spot) < HandMargin);

        public bool Parked(StudioFader f) => AtRest && !HandOwned && f.Position == 0 && !f.HasRememberedSweep;
        public void Wait(int ms) { Ms(ms); Tick(); }
    }

    /** Returns a line for the self-test output; throws with the first broken run's seed and steps. */
    internal static async Task<string> RunAsync()
    {
        int broken = 0, toldEnds = 0, handEnds = 0, restEnds = 0; Rig.OffAnswersLost = 0; Rig.OffAnswerAndReadLost = 0;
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
            if (rig.Broken.Count > 0)
            {
                string kind = System.Text.RegularExpressions.Regex.Replace(rig.Broken[0], @"[\d.]+", "N");
                kinds[kind] = kinds.GetValueOrDefault(kind) + 1;
                if (!examples.ContainsKey(kind)) examples[kind] = $"seed {seed} ({(rig.Auto ? "auto" : "Mac host")}{(rig.Obs.ReportRails ? ", rails" : "")}):{rig.Log}";
                broken++;
                first ??= $"seed {seed} ({(rig.Auto ? "auto" : "Mac host")}): {rig.Broken[0]}\n steps:{rig.Log}";
            }
            else if (rig.AtRest) restEnds++;
            else if (rig.HandOwned) handEnds++;
            else toldEnds++;
        }
        if (first != null) throw new Exception($"T-bar fuzz self-test: {broken} of {Runs} runs broke the contract ({string.Join("; ", kinds.Select(k => k.Value + " x " + k.Key))}). First: {first}\n{string.Join("\n", examples.Select(e => e.Key + " <= " + e.Value))}");
        return $"T-bar fuzz: {Runs} runs x {Steps} steps (half without automatic close-out, half with rails reported), no invariant broken; ended at rest {restEnds}, in the operator's hand {handEnds}, left part-way and told {toldEnds}; the fader's Studio Mode off landed with its answer lost {Rig.OffAnswersLost} times, the read after it lost too {Rig.OffAnswerAndReadLost}.";
    }

    private static async Task OneRunAsync(Rig rig)
    {
        var r = rig.Rnd;
        rig.Obs.Transition = r.Next(3) == 0 ? "Coupe" : "Fondu"; // a Cut selected: the throw lends the Fade
        rig.Original = rig.Obs.Transition;
        var fader = rig.Fader(null);
        for (int step = 0; step < Steps && rig.Broken.Count == 0; step++)
        {
            // What the fader has forgotten it cannot replay: a later write with the same ends is a new one.
            if (fader.Position == 0 && !fader.HasRememberedSweep) rig.Uncertain = null;
            // At rest between two steps: whatever a hand or OBS's own transition did is over.
            if (rig.AtRest) rig.OtherSinceRest = false;
            int op = r.Next(100);
            if (op < 22)
            {
                double t = Targets[r.Next(Targets.Length)];
                int commits = rig.Obs.Commits;
                string said = await rig.Do($"pull{t}", async () => { await fader.MoveToAsync(t); return ""; });
                // Parked at a rail after a finish or a cancel that went through: the same pull again, also after the 450 ms
                // double-press guard, writes nothing (contract section 3.2).
                if (said == "" && (t == 0 || rig.Obs.Commits > commits) && rig.Parked(fader))
                {
                    int writes = rig.TbarWrites;
                    // A repeated 0 writes nothing ever; a repeated 1 within 450 ms is the double press (later, a lone 1 is a
                    // new pull: the controller sends 1 once per pull; Sonnet QA round 16, finding 1).
                    if (t == 0) rig.Wait(500);
                    await rig.Do($"again{t}", async () => { await fader.MoveToAsync(t); await fader.MoveToAsync(t); return ""; });
                    if (rig.TbarWrites != writes && rig.Broken.Count == 0) rig.Broken.Add($"{rig.TbarWrites - writes} writes for a pull that stays parked at {t}");
                }
            }
            else if (op < 38) await rig.Do("dial+", () => fader.DispatchAsync(r.Next(4) == 0 ? "fader.fineForward" : "fader.forward"));
            else if (op < 47) await rig.Do("dial-", () => fader.DispatchAsync("fader.back"));
            else if (op < 58)
            {
                bool parked = rig.Parked(fader);
                int writes = rig.TbarWrites;
                await rig.Do("cancel", async () => { await fader.CancelAsync(); return ""; });
                if (parked && rig.TbarWrites != writes && rig.Broken.Count == 0) rig.Broken.Add("a Cancel wrote with everything parked");
            }
            else if (op < 64) { if (!rig.HandOwned && rig.HandPath.Count == 0) rig.Grab(drag: r.Next(2) == 0); }
            else if (op < 69) rig.LetGo();
            else if (op < 70) rig.ObsTransition();
            else if (op < 71) rig.OperatorStudio(on: r.Next(2) == 0);
            else if (op < 72) { if (r.Next(2) == 0) rig.OperatorTransition(); else rig.OperatorScenes(); }
            else if (op < 80) { int ms = r.Next(2500); rig.Wait(ms); rig.Log.Append($" wait{ms}"); }
            else if (op < 87)
            {
                var memory = fader.Leave();
                if (r.Next(4) == 0) rig.OperatorTransition(); // chosen in OBS while the connection was down
                fader = rig.Fader(memory);
                var next = fader;
                await rig.Do("reconnect", () => rig.Auto ? next.ResumeAsync() : next.ResumeWithoutWritingAsync());
            }
            else if (op < 91) { if (!rig.HandNearOwnSpot) { rig.Outage = 1 + r.Next(6); rig.Log.Append($" outage{rig.Outage}"); } }
            else
            {
                // The stop's cancel mid-run (a Quit), then the next connection.
                // The stop path's steps run one after the other whatever the first says (Program.LeaveAsync).
                await rig.Do("stop", async () => { await fader.CancelOwnedAsync(repay: false); return ""; });
                await rig.Do("settle", async () => { await fader.SettleAsync(); return ""; });
                var memory = fader.Leave();
                fader = rig.Fader(memory);
                var next = fader;
                await rig.Do("reconnect", () => rig.Auto ? next.ResumeAsync() : next.ResumeWithoutWritingAsync());
            }
        }
        if (rig.Broken.Count > 0) return;
        // The end: no more faults; OBS catches up (its own transition ends, a drag stops); then a Quit. On the Mac the
        // operator's Cancel comes first (the Mac host leaves remembered T-bars to it).
        rig.Faults = false; rig.Outage = 0;
        rig.StopDrag();
        rig.Wait(3000);
        rig.LagUntil = 0;
        if (rig.HandOwned && r.Next(2) == 0) rig.LetGo();
        if (!rig.Auto) for (int press = 0; press < 2; press++) await rig.Do("cancel", async () => { await fader.CancelAsync(); return ""; });
        int beforeQuit = rig.TbarWrites; // the Quit writes nothing when it says CancelCutShort (Sonnet QA round 23, finding 4)
        string quitSaid = await rig.Do("quit", async () => { await fader.CancelOwnedAsync(repay: false); return ""; });
        await rig.Do("settle", async () => { await fader.SettleAsync(); return ""; });
        if (rig.Broken.Count > 0) return;
        // Studio Mode on at the end, unless the operator turned it off or the fader's own 30 s ran out before the Quit.
        if (!rig.Obs.Studio && !rig.OperatorStudioOff && rig.Now - rig.FaderOffAt <= 30 * Stopwatch.Frequency) rig.Broken.Add("Studio Mode left off");
        else if (rig.AtRest)
        {
            if (rig.Obs.Transition != rig.Original) rig.Broken.Add($"ended at rest with {rig.Obs.Transition} selected, not the operator's {rig.Original}");
            // Two different scenes with Studio Mode on, in every run with "swap scenes" on (Sonnet QA round 17, finding 2); in runs only the fader
            // drove, the sweep's two (a hand, OBS's own transition or the operator's changes choose others). Which way round
            // is not checked here.
            // With "swap scenes" off, OBS itself leaves Preview on Program after a finish: there only the automatic
            // close-out's own re-cue is checked (in runs the fader drove alone); the Mac host writes nothing on a memory.
            else if (rig.Obs.Studio && ((rig.Obs.Program == rig.Obs.Preview && (!rig.Obs.SwapOff || (rig.Auto && !rig.Others)) &&
                       // CancelCutShort said by the Quit itself: only with the throw's destination as both at 1, nothing
                       // written since the line and the memory kept (Sonnet QA round 22, finding 3; agy QA round 14,
                       // finding 2: the destination may be the third scene).
                       !(quitSaid.Contains(StudioFader.CancelCutShort, StringComparison.Ordinal) && rig.Obs.Cursor == 1 &&
                         rig.Obs.Program == rig.LastDestination && rig.TbarWrites == beforeQuit && fader.HasRememberedSweep)) ||
                     (!rig.Others && (!new[] { "a", "b" }.Contains(rig.Obs.Program) || !new[] { "a", "b" }.Contains(rig.Obs.Preview)))))
                rig.Broken.Add($"ended at rest with Program {rig.Obs.Program} and Preview {rig.Obs.Preview}");
        }
        else if (!rig.HandOwned && !(rig.ToldSinceOpen && (rig.OtherSinceRest || !rig.Auto)))
            rig.Broken.Add($"{(rig.Auto ? "a Quit" : "Cancel and Quit")} left the T-bar open (slider tick {StudioFader.ToSliderTick(rig.Obs.Slider)}, cursor {rig.Obs.Cursor}) without telling the operator");
    }
}
