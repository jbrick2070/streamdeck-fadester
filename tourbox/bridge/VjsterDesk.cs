// SPDX-License-Identifier: GPL-2.0-or-later
// The VJster side of Fadester Companion: the actions that go to the Chrome
// extension over the VJster link (docs/vjster/REQUIREMENTS.md section 2) and
// the host that keeps the link up, outside the OBS connection loop, so the
// video can be driven with OBS closed.

using System.Diagnostics;
using System.Globalization;
using System.Text.Json.Nodes;
using System.Threading.Channels;

namespace Fadester.TourBox;

internal sealed record KeyInput(string Action, int Generation, long Timestamp);

/**
 * Side + Dial and Top + Dial must not move Program if Console sends one detent as the plain Dial. The bridge sees only
 * shortcuts, not which buttons are held, so this is a time window and a partial guard: it cannot catch a stray tick
 * before the first held turn or after a pause, and a deliberate fade in the window loses its first ticks.
 */
internal static class KeyGuards
{
    public static readonly TimeSpan AfterHeldTurn = TimeSpan.FromMilliseconds(400);
    public static bool IsHeldDialTurn(string action) => action is "music.up" or "music.down" or "layer2.opacity.up" or "layer2.opacity.down";
    public static bool IsFaderTick(string action) => action is "fader.back" or "fader.forward" or "fader.fineBack" or "fader.fineForward";
    /** Turn ticks drop sooner when late: a stale one would keep moving something after the hand stops. */
    public static bool IsTurnTick(string action) => IsFaderTick(action) || action is "layer2.opacity.up" or "layer2.opacity.down"
        or "layer1.blend.previous" or "layer1.blend.next" or "layer2.blend.previous" or "layer2.blend.next";
    public static bool IsStrayFaderTick(string action, long lastHeldTurn, long at) => IsFaderTick(action) && lastHeldTurn != 0 && Stopwatch.GetElapsedTime(lastHeldTurn, at) < AfterHeldTurn;
}

/**
 * Midi Fadester's APC40 mkII transport (Tempo knob, Nudge, Tap Tempo, Play) reaches VJster as obs-websocket vendor
 * events ("midi-fadester", "vjster_action"). One request goes out at a time, off the OBS session's own loop; steps that
 * arrive meanwhile add up and the next request carries them all, so a fast spin never floods VJster.
 */
internal sealed class VjsterRemote(VjsterDesk desk, Action<string> log)
{
    public const string Vendor = "midi-fadester", EventType = "vjster_action";
    const int MaxQueued = 16;
    readonly object gate = new();
    bool busy;
    /**
     * What Midi Fadester asked for, in order: an action id, (null, n) for n speed steps (steps in a row add up), or
     * ("vjster.speed.set", 0, rate) for a preset speed from its Fadester Desk dock.
     */
    readonly List<(string? Action, int Steps, double Rate)> queued = new();
    public const string SetAction = "vjster.speed.set";
    string lastLine = "";
    long lastLineAt;
    long? lastOverflowAt;

    internal int QueuedCount { get { lock (gate) return queued.Count; } }

    bool NoteOverflow()
    {
        long now = Stopwatch.GetTimestamp();
        if (lastOverflowAt is long prev && Stopwatch.GetElapsedTime(prev, now) < TimeSpan.FromSeconds(3)) return false;
        lastOverflowAt = now;
        return true;
    }

    public void OnVendorEvent(string vendorName, string eventType, JsonObject data)
    {
        if (vendorName != Vendor || eventType != EventType) return;
        string? action = data["action"] is JsonValue a && a.TryGetValue<string>(out var text) ? text : null;
        long steps = data["steps"] is JsonValue n ? Math.Clamp(n.TryGetValue<long>(out var l) ? l : n.TryGetValue<int>(out var i) ? i : n.TryGetValue<double>(out var f) && double.IsFinite(f) ? (long)Math.Clamp(f, -80, 80) : 0, -80, 80) : 0;
        bool dropped = false, warnOverflow = false;
        lock (gate)
        {
            if (action == "vjster.speed.step")
            {
                if (steps == 0) return;
                if (queued.Count > 0 && queued[^1].Action is null)
                    queued[^1] = (null, (int)Math.Clamp(queued[^1].Steps + steps, -80, 80), 0);
                else if (queued.Count < MaxQueued) queued.Add((null, (int)steps, 0));
                else { dropped = true; warnOverflow = NoteOverflow(); }
            }
            else if (action == SetAction)
            {
                double rate = data["rate"] is JsonValue r && r.TryGetValue<double>(out var x) && double.IsFinite(x) ? x : 0;
                if (rate < VjsterDesk.MinRemoteRate || rate > VjsterDesk.MaxRemoteRate) return;
                // A preset says where the video should be: speed requests still waiting are overtaken; transport and loop stay.
                queued.RemoveAll(q => q.Action is null || q.Action == SetAction || q.Action == "vjster.speed.reset");
                if (queued.Count >= MaxQueued) { dropped = true; warnOverflow = NoteOverflow(); }
                else queued.Add((SetAction, 0, rate));
            }
            else if (action is not null && VjsterDesk.Actions.Contains(action))
            {
                if (action == "vjster.speed.reset") queued.RemoveAll(q => q.Action is null || q.Action == SetAction); // overtaken by 1x
                if (queued.Count >= MaxQueued) { dropped = true; warnOverflow = NoteOverflow(); }
                else queued.Add((action, 0, 0));
            }
            else return;
            if (!dropped)
            {
                if (busy) return;
                busy = true;
            }
        }
        if (dropped)
        {
            if (warnOverflow) log($"APC40: VJster queue full ({MaxQueued} waiting); dropped newest request.");
            return;
        }
        _ = Task.Run(Drain);
    }

    /** One Activity line per answer; the same line again within 3 s (a knob turned with no video open) is said once. */
    void Say(string line)
    {
        if (line.Length == 0) return;
        if (line == lastLine && Stopwatch.GetElapsedTime(lastLineAt) < TimeSpan.FromSeconds(3)) return;
        lastLine = line;
        lastLineAt = Stopwatch.GetTimestamp();
        log("APC40: " + line);
    }

    async Task Drain()
    {
        while (true)
        {
            (string? Action, int Steps, double Rate) next;
            lock (gate)
            {
                if (queued.Count == 0) { busy = false; return; }
                next = queued[0];
                queued.RemoveAt(0);
            }
            string line;
            try
            {
                line = next.Action == SetAction ? await desk.SetSpeed(next.Rate)
                     : next.Action is not null ? await desk.Dispatch(next.Action)
                     : await desk.SpeedBy(next.Steps);
            }
            catch (Exception e) { line = e.Message; }
            Say(line);
        }
    }
}

internal sealed class VjsterDesk(VjsterLink link, double fastSpeed = 2.0, double slowSpeed = 0.5, string targetChoice = "browser")
{
    readonly string targetChoice = targetChoice is "obs" or "both" ? targetChoice : "browser";
    // vjster.speed.fast and vjster.speed.slow are game-controller presets: not on the TourBox, so not in DeskActions.Supported.
    public static readonly HashSet<string> Actions = new(("vjster.speed.down vjster.speed.up vjster.speed.fineDown vjster.speed.fineUp vjster.speed.reset vjster.speed.fast vjster.speed.slow " +
        "vjster.quality.down vjster.quality.up vjster.quality.reset vjster.playPause vjster.loop.video vjster.loop.ab vjster.status").Split(' '));
    /** Turn actions: a detent that arrives late is dropped rather than applied (Program.Listen's sweep rule). */
    public static readonly HashSet<string> Ticks = new(["vjster.speed.down", "vjster.speed.up", "vjster.speed.fineDown", "vjster.speed.fineUp", "vjster.quality.down", "vjster.quality.up"]);
    public static readonly TimeSpan ReplyTimeout = TimeSpan.FromMilliseconds(600);
    static readonly Dictionary<string, int> Heights = new() { ["hd2160"] = 2160, ["hd1440"] = 1440, ["hd1080"] = 1080, ["hd720"] = 720, ["large"] = 480, ["medium"] = 360, ["small"] = 240, ["tiny"] = 144 };

    public VjsterLink Link => link;

    public async Task<string> Dispatch(string id)
    {
        if (!Actions.Contains(id)) throw new ArgumentException("Unknown VJster action: " + id);
        // Any other speed change (Tap Tempo, Nudge, the TourBox) makes the speed steps last asked for out of date:
        // the next step starts from the video's reported speed.
        bool speed = id.StartsWith("vjster.speed.", StringComparison.Ordinal);
        if (speed) ForgetAsked();
        try { return await DispatchCore(id); }
        finally { if (speed) ForgetAsked(); }
    }

    void ForgetAsked() { lock (lastAsked) lastAsked.Clear(); }

    async Task<string> DispatchCore(string id)
    {
        if (!link.Running)
        {
            var holder = await VjsterLink.ProbePortHolderAsync(link.Port);
            return holder is not null
                ? $"VJster link is held by {holder.DisplayName}. Close it or turn off VJster there."
                : $"VJster: the link is not running (port {link.Port} is in use).";
        }
        string[] candidates = this.targetChoice switch
        {
            "obs" => ["obs"],
            "both" => ["browser", "obs"],
            _ => ["browser"]
        };
        string[] open = candidates.Where(link.IsConnected).ToArray();
        if (open.Length == 0)
        {
            return this.targetChoice switch
            {
                "obs" => $"VJster: no OBS video page is connected on port {link.Port}. Add an OBS Browser Source with the VJster URL from Setup.",
                "both" => $"VJster: no Chrome extension or OBS video page is connected on port {link.Port}. Open YouTube in Chrome with VJster or load the /obs Browser Source in OBS.",
                _ => $"VJster: no Chrome extension is connected on port {link.Port}. Open YouTube in Chrome with the VJster extension."
            };
        }
        open = Ready(open, NeedOf(id));
        string type;
        Action<JsonObject>? fill = null;
        switch (id)
        {
            case "vjster.speed.down": type = "speed.step"; fill = Step(-0.25); break;
            case "vjster.speed.up": type = "speed.step"; fill = Step(0.25); break;
            case "vjster.speed.fineDown": type = "speed.step"; fill = Step(-0.05); break;
            case "vjster.speed.fineUp": type = "speed.step"; fill = Step(0.05); break;
            case "vjster.speed.reset": type = "speed.reset"; break;
            case "vjster.speed.fast": type = "speed.set"; fill = Rate(fastSpeed); break;
            case "vjster.speed.slow": type = "speed.set"; fill = Rate(slowSpeed); break;
            case "vjster.quality.down": type = "quality.step"; fill = o => { o["direction"] = -1; o["hold"] = false; }; break;
            case "vjster.quality.up": type = "quality.step"; fill = o => { o["direction"] = 1; o["hold"] = false; }; break;
            case "vjster.quality.reset": type = "quality.reset"; break;
            case "vjster.playPause": type = "transport.toggle"; break;
            case "vjster.loop.video":
                type = "loop.video";
                if (this.targetChoice == "both" && open.Any(t => link.GetLastState(t) is { Rate: not null } s && s.Capabilities.Contains("loop")))
                {
                    bool enabled = !open.All(t => link.GetLastState(t)?.LoopVideo == true);
                    fill = o => o["enabled"] = enabled;
                }
                break;
            case "vjster.loop.ab": type = "loop.ab"; break;
            case "vjster.status": type = "state.get"; break;
            default: throw new ArgumentException("Unknown VJster action: " + id);
        }
        if (open.Length == 1)
            return FormatReply(id, open[0], await link.Request(type, fill, ReplyTimeout, open[0]));
        var replies = await Task.WhenAll(open.Select(t => link.Request(type, fill, ReplyTimeout, t)));
        return $"Chrome: {FormatReply(id, open[0], replies[0])} | OBS: {FormatReply(id, open[1], replies[1])}";
    }

    /** What an action needs of a target; null for a status read, which every open target answers. */
    static string? NeedOf(string id) =>
        id.StartsWith("vjster.speed.", StringComparison.Ordinal) ? "speed"
        : id.StartsWith("vjster.quality.", StringComparison.Ordinal) ? "quality"
        : id.StartsWith("vjster.loop.", StringComparison.Ordinal) ? "loop"
        : id == "vjster.playPause" ? "transport" : null;

    /**
     * The open targets an action goes to, as the plugin's host chooses them (controllers.ts readyTargets): with two open,
     * only those whose last report has a video and the capability the action needs (the OBS page never has quality), and
     * any that has not reported yet. When
     * neither can take it, both still get it, so a target's own answer says why; one open target always gets it.
     */
    string[] Ready(string[] open, string? need)
    {
        if (need == null || open.Length < 2) return open;
        var ready = open.Where(t => CanTake(link.GetLastState(t), need)).ToArray();
        return ready.Length > 0 ? ready : open;
    }

    /** A target can take an intent needing `need`: it has a video with that capability, or has not reported yet (never left out for that). */
    internal static bool CanTake(VjsterState? s, string need) => s == null || (s.Rate != null && s.Capabilities.Contains(need));

    static string FormatReply(string id, string target, (VjsterState? State, VjsterError? Error)? reply)
    {
        string peer = target == "obs" ? "OBS video page" : "extension";
        if (reply == null) return $"VJster: the {peer} disconnected.";
        var (state, error) = reply.Value;
        // A peer's own words, on one line: a line break in them would start a line the panel reads as the bridge's.
        if (error != null) return "VJster: " + error.Message.Replace('\r', ' ').Replace('\n', ' ');
        if (state == null) return $"VJster: sent {id["vjster.".Length..]}; no reply from the {peer} yet.";
        return Describe(state, id == "vjster.status", target, id);
    }

    static Action<JsonObject> Rate(double rate) => o => { o["rate"] = rate; o["direct"] = false; o["hold"] = false; };

    /**
     * The speed a run of steps last asked each target for, so steps that follow faster than the replies still add up,
     * and which video it was for (a step on another video starts from that video's own speed).
     */
    readonly Dictionary<string, (double Rate, long At, string? Video)> lastAsked = new();
    public const double StepRate = 0.05, MinRemoteRate = 0.25, MaxRemoteRate = 4.0;

    static string? VideoOf(VjsterState? s) => s == null ? null : (s.Host ?? "") + "\n" + (s.Title ?? "");

    /**
     * The speeds a step may ask a target for: 0.25x to 4x, narrowed to the lowest and highest speed the video reports
     * (the OBS page's video tops out at 2x), so a run of steps never asks past what the video can play and a step back
     * down moves the video at once.
     */
    internal static (double Min, double Max) StepRange(VjsterState? s)
    {
        var usable = s?.AvailableRates.Where(r => double.IsFinite(r) && r > 0).ToArray() ?? [];
        if (usable.Length == 0) return (MinRemoteRate, MaxRemoteRate);
        double lo = Math.Max(MinRemoteRate, usable.Min()), hi = Math.Min(MaxRemoteRate, usable.Max());
        return hi < lo ? (MinRemoteRate, MaxRemoteRate) : (lo, hi);
    }

    /**
     * A preset speed (Midi Fadester's Fadester Desk dock, vjster_action "vjster.speed.set"): one speed.set per target,
     * kept within the speeds that video plays. Steps that follow within 1.5 s start from it.
     */
    public async Task<string> SetSpeed(double rate)
    {
        if (!double.IsFinite(rate)) return "";
        if (!link.Running) return await Dispatch("vjster.status");
        string[] candidates = this.targetChoice switch { "obs" => ["obs"], "both" => ["browser", "obs"], _ => ["browser"] };
        string[] open = candidates.Where(link.IsConnected).ToArray();
        if (open.Length == 0) return await Dispatch("vjster.status");
        open = Ready(open, "speed");
        var replies = new List<string>();
        foreach (var target in open)
        {
            double asked;
            lock (lastAsked)
            {
                var known = link.GetLastState(target);
                var (lo, hi) = StepRange(known); // within what this video plays (the OBS page tops out at 2x)
                asked = Math.Clamp(Math.Round(rate * 100) / 100, lo, hi);
                // the base for a dial turn right after, on this video
                lastAsked[target] = (asked, Stopwatch.GetTimestamp(), VideoOf(known));
            }
            replies.Add(FormatReply("vjster.speed.set", target, await link.Request("speed.set", Rate(asked), ReplyTimeout, target)));
        }
        return open.Length == 1 ? replies[0] : $"Chrome: {replies[0]} | OBS: {replies[1]}";
    }

    /**
     * Moves the video speed by steps of 0.05x (negative: slower) with one speed.set per target: Midi Fadester's APC40
     * Tempo knob and Nudge buttons (VjsterRemote). The base is the speed last asked for within 1.5 s on the same video,
     * else the video's reported speed, else 1x. The base stays the speed asked for, not the one the video answers:
     * the OBS page's YouTube embed rounds to its own rates (1.05x plays as 1x), so steps must add up until they reach
     * the next one. A step never moves the speed against its direction: from 3x on a video that tops out at 2x, a step
     * up stays at 3x.
     */
    public async Task<string> SpeedBy(int steps)
    {
        if (steps == 0) return "";
        if (!link.Running) return await Dispatch("vjster.status");
        string[] candidates = this.targetChoice switch { "obs" => ["obs"], "both" => ["browser", "obs"], _ => ["browser"] };
        string[] open = candidates.Where(link.IsConnected).ToArray();
        if (open.Length == 0) return await Dispatch("vjster.status");
        open = Ready(open, "speed");
        var replies = new List<string>();
        foreach (var target in open)
        {
            double rate;
            lock (lastAsked)
            {
                var known = link.GetLastState(target);
                string? video = VideoOf(known);
                double baseRate = lastAsked.TryGetValue(target, out var asked) && asked.Video == video &&
                                  Stopwatch.GetElapsedTime(asked.At) < TimeSpan.FromSeconds(1.5)
                    ? asked.Rate : known?.Rate ?? 1.0;
                var (lo, hi) = StepRange(known);
                double from = Math.Clamp(baseRate, MinRemoteRate, MaxRemoteRate);
                if (steps > 0) hi = Math.Max(hi, from);
                else lo = Math.Min(lo, from);
                rate = Math.Clamp(Math.Round((baseRate + steps * StepRate) * 100) / 100, lo, hi);
                lastAsked[target] = (rate, Stopwatch.GetTimestamp(), video);
            }
            replies.Add(FormatReply("vjster.speed.step", target, await link.Request("speed.set", Rate(rate), ReplyTimeout, target)));
        }
        return open.Length == 1 ? replies[0] : $"Chrome: {replies[0]} | OBS: {replies[1]}";
    }

    static Action<JsonObject> Step(double delta) => o => { o["delta"] = delta; o["direct"] = false; o["hold"] = false; };

    /** The longest title a panel line shows; a longer one ends in "…". */
    internal const int LineTitleChars = 60;

    /**
     * One line for the panel: which video, on which site (when not YouTube), and what it is doing now. Every line names
     * the video, so the operator can tell which tab VJster follows (hand test 2026-11-17, FIX-6); withTitle is kept for
     * the callers and the tests, and only a status read without a title says nothing more.
     */
    public static string Describe(VjsterState s, bool withTitle, string target = "browser", string? actionId = null)
    {
        if (s.Rate == null && s.Title == null) return target == "obs" ? "VJster: no video is loaded in the OBS page." : "VJster: no video is playing in Chrome.";
        var parts = new List<string> { "Video " + Rate(s.Rate) };
        if (s.Capabilities.Contains("quality")) parts.Add(s.QualityAuto == true ? $"Auto ({Quality(s.Quality)})" : Quality(s.Quality));
        parts.Add(s.Playing ? "playing" : "paused");
        if (LoopPhrase(s, actionId) is string loop) parts.Add(loop);
        if (s.AdPlaying) parts.Add("ad playing");
        if (s.Pinned) parts.Add("pinned tab");
        var named = new List<string>();
        if (!string.IsNullOrWhiteSpace(s.Title)) named.Add(ShortTitle(s.Title));
        if (!string.IsNullOrWhiteSpace(s.Host) && !IsYouTube(s.Host)) named.Add(s.Host.Trim());
        parts.InsertRange(0, named);
        return string.Join(" · ", parts);
    }

    static string? LoopPhrase(VjsterState s, string? actionId)
    {
        if (actionId == "vjster.loop.video") return s.LoopVideo ? "Loop clip on" : "Loop clip off";
        if (s.LoopA is double a && s.LoopB is double b && b > a) return "Loop " + FormatLoopRange(a, b);
        if (s.LoopA is double aOnly) return "Loop A " + FormatLoopTime(aOnly);
        if (actionId == "vjster.loop.ab") return "Loop off";
        return s.LoopVideo ? "Loop clip on" : null;
    }

    internal static string FormatLoopTime(double seconds)
    {
        long whole = Math.Max(0L, (long)Math.Floor(double.IsFinite(seconds) ? seconds : 0d));
        long h = whole / 3600L, m = (whole % 3600L) / 60L, sec = whole % 60L;
        return h > 0
            ? string.Create(CultureInfo.InvariantCulture, $"{h}:{m:00}:{sec:00}")
            : string.Create(CultureInfo.InvariantCulture, $"{m}:{sec:00}");
    }

    internal static string FormatLoopRange(double a, double b) => $"{FormatLoopTime(a)}\u2013{FormatLoopTime(b)}";

    /**
     * The Activity line for a target's own report (a new video, play, pause): Chrome's as it always read, the OBS page's
     * named as such, so with Target Both the two can be told apart and "no video" is said of the target that has none.
     */
    public static string ReportLine(string target, VjsterState s)
    {
        string line = Describe(s, false, target);
        return target == "obs" && !line.StartsWith("VJster: ", StringComparison.Ordinal) ? "OBS page · " + line : line;
    }

    static string ShortTitle(string title)
    {
        var t = string.Join(" ", title.Split((char[]?)null, StringSplitOptions.RemoveEmptyEntries));
        return t.Length <= LineTitleChars ? t : t[..(LineTitleChars - 1)].TrimEnd() + "…";
    }

    static bool IsYouTube(string host)
    {
        var h = host.Trim().ToLowerInvariant();
        return h == "youtube.com" || h.EndsWith(".youtube.com", StringComparison.Ordinal);
    }

    static string Rate(double? rate) => rate == null ? "—" : rate.Value.ToString("0.##", CultureInfo.InvariantCulture) + "x";
    static string Quality(string? level) => level == null ? "—" : level == "unknown" ? "…" : Heights.TryGetValue(level, out var h) ? h + "p" : level;
}

/**
 * Keeps the VJster link bound (retrying a taken port every 30 s) and runs the VJster actions the hotkeys queue. The deck
 * comes first (R-LNK-6): while a Stream Deck or OpenDeck app that has just started may be opening its VJster port, the
 * Companion leaves the port free, and it lets go of a port it holds when such an app starts (DeckWatch).
 */
internal sealed class VjsterHost : IAsyncDisposable
{
    public static readonly TimeSpan PortRetry = TimeSpan.FromSeconds(30);
    readonly Action<string> log;
    readonly DeckWatch deck;
    readonly TimeSpan look, retry;
    public VjsterLink Link { get; }
    public VjsterDesk Desk { get; }

    /** deck, look and retry are for the self-tests; the bridge and the Mac host watch this computer's deck apps. */
    public VjsterHost(BridgeConfig cfg, Action<string> log, DeckWatch? deck = null, TimeSpan? look = null, TimeSpan? retry = null)
    {
        this.log = log;
        this.deck = deck ?? DeckWatch.ForThisComputer();
        this.look = look ?? DeckWatch.LookEvery;
        this.retry = retry ?? PortRetry;
        bool serveObs = cfg.VjsterObsToken.Length == 32;
        var pages = serveObs ? VjsterLink.LoadObsPages(FindObsPageDirectory(), log) : null;
        Link = new VjsterLink(cfg.VjsterPort, cfg.VjsterExtensionId.Length == 0 ? null : [cfg.VjsterExtensionId], log,
            serveObs ? cfg.VjsterObsToken : null, pages);
        Desk = new VjsterDesk(Link, cfg.GamepadFastSpeed, cfg.GamepadSlowSpeed, cfg.VjsterTarget);
        // Spontaneous reports (a new video, play, pause). The line starts with the video's title, which is text from a web
        // page: the panel takes no order from such a line (PanelLine).
        Link.StateReceived += r => { if (r.State.InReplyTo == null) log(VjsterDesk.ReportLine(r.Target, r.State)); };
    }

    static string? FindObsPageDirectory()
    {
        static bool HasPage(string dir) => File.Exists(Path.Combine(dir, "player.html")) && File.Exists(Path.Combine(dir, "player.js"));
        foreach (var local in new[] { Path.Combine(AppContext.BaseDirectory, "vjster", "obs"), Path.GetFullPath(Path.Combine(AppContext.BaseDirectory, "..", "vjster", "obs")) })
            if (HasPage(local)) return local;
        for (var dir = new DirectoryInfo(AppContext.BaseDirectory); dir != null; dir = dir.Parent)
        {
            foreach (var rel in new[] { Path.Combine("io.github.jbrick2070.fadester-for-obs.sdPlugin", "bin", "vjster", "obs"), Path.Combine("com.jbrick2070.vjster.sdPlugin", "bin", "obs") })
            {
                var candidate = Path.Combine(dir.FullName, rel);
                if (HasPage(candidate)) return candidate;
            }
        }
        return null;
    }

    public Task StartBinding(CancellationToken stop) => Bind(stop);

    public async Task Run(ChannelReader<KeyInput> input, CancellationToken stop)
    {
        var binder = Bind(stop);
        try
        {
            await foreach (var ev in input.ReadAllAsync(stop))
            {
                if (Stopwatch.GetElapsedTime(ev.Timestamp) > TimeSpan.FromMilliseconds(VjsterDesk.Ticks.Contains(ev.Action) ? 180 : 1500)) { log("Discarded stale input: " + ev.Action); continue; }
                try { log(await Desk.Dispatch(ev.Action)); }
                catch (Exception e) { log("Action " + ev.Action + ": " + e.Message); }
            }
        }
        catch (OperationCanceledException) { }
        await binder;
    }

    async Task Bind(CancellationToken stop)
    {
        string? last = null;
        void Once(string message) { if (message != last) { last = message; log(message); } }
        // Who holds the port is asked once (one /whoami) for each stretch it is taken, not at every retry.
        bool asked = false; string? holder = null;
        // Set when the Companion has just let go of the port for a deck app: that decision is said as it stands, not
        // asked again after StopAsync. Asking twice could find the grace over or the deck app gone by then (a slow
        // StopAsync), so the port was let go with no line saying why and the panels never showed the deck's light.
        bool letGo = false;
        while (!stop.IsCancellationRequested)
        {
            // R-LNK-6: a deck app that has just started gets the port first. Up to 1.5.2 the Companion took the port in
            // the seconds Stream Deck was restarting and kept it, so the deck's VJster read PORT IN USE (hand test
            // 2026-11-27, finding 14).
            if (letGo || deck.LeaveToDeck())
            {
                // Said after "VJster link stopped", which the panels read as clearing the deck's light.
                letGo = false;
                Once(LeftToDeckLine(Link.Port, deck.Grace));
                asked = false;
                if (!await Wait(look, stop)) return;
                continue;
            }
            bool bound = false;
            try { await Link.StartAsync(); bound = true; }
            catch (VjsterPortInUseException e)
            {
                if (!asked)
                {
                    asked = true;
                    try { holder = (await VjsterLink.ProbePortHolderAsync(e.Port, stop))?.Product; }
                    catch (Exception) { holder = null; }
                }
                Once(PortInUseLine(e.Port, holder));
            }
            catch (System.Net.Sockets.SocketException e)
            {
                Once($"The VJster port could not be opened ({e.SocketErrorCode}). Trying again every 30 s.");
            }
            if (!bound) { if (!await Wait(retry, stop)) return; continue; }
            last = null; asked = false;
            // Holding the port: let go of it when a deck app starts, so its VJster actions can open it.
            while (true)
            {
                if (!await Wait(look, stop)) return;
                if (deck.LeaveToDeck()) { await Link.StopAsync(); letGo = true; break; }
            }
        }
    }

    static async Task<bool> Wait(TimeSpan time, CancellationToken stop)
    {
        try { await Task.Delay(time, stop); return true; } catch (OperationCanceledException) { return false; }
    }

    /// <summary>
    /// What Activity says while the Companion leaves the port to a deck app that has just started (R-LNK-6). The panels
    /// read it as the deck holding VJster (grey light, "on your Stream Deck"): " is left to Stream Deck or OpenDeck".
    /// </summary>
    internal static string LeftToDeckLine(int port, TimeSpan grace) =>
        $"VJster port {port} is left to Stream Deck or OpenDeck, which has just started: its VJster actions get the port first. Trying again in {(int)grace.TotalSeconds} s.";

    /// <summary>
    /// What Activity says while another program holds the VJster port. When that program answers as the suite's own
    /// Stream Deck or OpenDeck plugin, the line says so ("is held by the VJster actions of"): the deck has the video, which
    /// is no fault, and the panels show a grey light for it. Only those two known names are ever printed. Once that plugin's
    /// "Keep the link on" is ticked (it ticks itself when an OBS page first connects), it holds the port while Stream Deck
    /// runs, so removing the actions alone frees nothing: the line names the tick box and where it is first.
    /// </summary>
    internal static string PortInUseLine(int port, string? holderProduct) =>
        holderProduct is "Fadester for OBS" or "VJster"
            ? $"VJster port {port} is held by the VJster actions of {holderProduct} on your Stream Deck or OpenDeck: the deck controls the video. To use this controller for VJster instead, untick Keep the link on under OBS page in a VJster action's settings there, then remove the VJster actions from the deck; or quit Stream Deck or OpenDeck; or choose another port here and on the extension's options page. Trying again every 30 s."
            : $"VJster port {port} is in use, probably by the VJster actions in your Stream Deck or OpenDeck software. Untick Keep the link on under OBS page in a VJster action's settings there, then remove the VJster actions from the deck; or quit Stream Deck or OpenDeck; or choose another port here and on the extension's options page. Trying again every 30 s.";

    public ValueTask DisposeAsync() => Link.DisposeAsync();
}

/**
 * R-LNK-6: whether the Companion leaves the VJster port to a Stream Deck or OpenDeck app. Each look lists the deck apps
 * that run now. One that started less than Grace ago at the first look, or that was not there at the look before, holds
 * the port for the deck until Grace after it was first seen, as long as a deck app still runs and a plugin that hosts
 * VJster (Fadester for OBS, or the standalone VJster) is installed in that app's own plugin folder (Stream Deck's for
 * Stream Deck, OpenDeck's for OpenDeck). The app names and folders on the Mac are read from the apps' documentation,
 * not checked on a Mac yet. The deck's VJster actions open the port at
 * their first appearance and retry every 30 s (D-11), well inside Grace; a deck with no VJster action leaves it free,
 * and the Companion takes it once Grace is over.
 */
internal sealed class DeckWatch(Func<IReadOnlyList<DeckWatch.App>> apps, Func<DeckWatch.Deck, bool> pluginInstalled, Func<DateTime> utcNow, TimeSpan grace)
{
    public enum Deck { StreamDeck, OpenDeck }
    public readonly record struct App(int Pid, DateTime? StartedUtc, Deck Deck);
    public static readonly TimeSpan DefaultGrace = TimeSpan.FromSeconds(60), LookEvery = TimeSpan.FromSeconds(3);
    static readonly (string Name, Deck Deck)[] AppNames = [("StreamDeck", Deck.StreamDeck), ("Stream Deck", Deck.StreamDeck), ("opendeck", Deck.OpenDeck)];
    static readonly string[] PluginFolders = ["io.github.jbrick2070.fadester-for-obs.sdPlugin", "com.jbrick2070.fadester-for-obs.sdPlugin", "com.jbrick2070.vjster.sdPlugin"];
    HashSet<int>? seen;
    DateTime holdUntil = DateTime.MinValue;

    public TimeSpan Grace => grace;

    public static DeckWatch ForThisComputer() => new(RunningApps, PluginInstalled, () => DateTime.UtcNow, DefaultGrace);

    /** Called from one loop only (VjsterHost.Bind). */
    public bool LeaveToDeck()
    {
        var now = utcNow();
        IReadOnlyList<App> list;
        try { list = apps(); } catch (Exception) { list = []; }
        bool first = seen is null;
        foreach (var app in list)
        {
            DateTime? from = first
                ? (app.StartedUtc is { } started && now - started < grace ? started : null)
                : (seen!.Contains(app.Pid) ? null : now);
            if (from is { } f && f + grace > holdUntil && SafeInstalled(app.Deck)) holdUntil = f + grace;
        }
        seen = list.Select(a => a.Pid).ToHashSet();
        // Only while a deck app that can host VJster still runs: one without the plugin holds nothing (agy QA, note 11).
        return now < holdUntil && list.Any(a => SafeInstalled(a.Deck));
    }

    bool SafeInstalled(Deck deck) { try { return pluginInstalled(deck); } catch (Exception) { return false; } }

    static IReadOnlyList<App> RunningApps()
    {
        var found = new List<App>();
        foreach (var p in Process.GetProcesses())
        {
            using (p)
            {
                string name;
                try { name = p.ProcessName; } catch (Exception) { continue; }
                int known = Array.FindIndex(AppNames, a => string.Equals(a.Name, name, StringComparison.OrdinalIgnoreCase));
                if (known < 0) continue;
                DateTime? started = null;
                try { started = p.StartTime.ToUniversalTime(); } catch (Exception) { }
                found.Add(new App(p.Id, started, AppNames[known].Deck));
            }
        }
        return found;
    }

    /** A plugin that hosts VJster in that deck app's own plugin folder, on Windows or on the Mac. */
    static bool PluginInstalled(Deck deck)
    {
        string root = OperatingSystem.IsMacOS()
            ? Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.UserProfile), "Library", "Application Support",
                deck == Deck.StreamDeck ? Path.Combine("com.elgato.StreamDeck", "Plugins") : Path.Combine("opendeck", "plugins"))
            : Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData),
                deck == Deck.StreamDeck ? Path.Combine("Elgato", "StreamDeck", "Plugins") : Path.Combine("opendeck", "plugins"));
        return PluginFolders.Any(id => Directory.Exists(Path.Combine(root, id)));
    }
}
