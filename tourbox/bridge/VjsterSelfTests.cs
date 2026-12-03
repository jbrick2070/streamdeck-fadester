// SPDX-License-Identifier: GPL-2.0-or-later
// Offline checks for the VJster link and the Layer actions: the upgrade gate
// and the protocol parser case by case, a real loopback connection with a
// stand-in extension (ClientWebSocket), and the blend and opacity actions
// against a fake OBS. No Chrome, no TourBox, no OBS.

using System.Diagnostics;
using System.Net.Sockets;
using System.Net.WebSockets;
using System.Text;
using System.Text.Json.Nodes;

namespace Fadester.TourBox;

internal static class VjsterSelfTests
{
    const string Ext = "chrome-extension://abcdefghijklmnopabcdefghijklmnop";
    const string OtherExt = "chrome-extension://ppppppppppppppppaaaaaaaaaaaaaaaa";
    static void Check(bool ok, string msg) { if (!ok) throw new Exception("VJster self-test: " + msg); }

    /** Every panel line names the video, and the site when it is not YouTube (FIX-6). */
    static void Lines()
    {
        VjsterState S(string? title, string? host, bool playing = true) =>
            new(1, false, [1], "hd720", ["hd720"], true, title, host, playing, false, ["quality"], false, null);
        Check(VjsterDesk.Describe(S("YouTube 60fps Tester", "www.youtube.com"), false) == "YouTube 60fps Tester · Video 1x · Auto (720p) · playing", "title on an automatic line");
        Check(VjsterDesk.Describe(S("Clip", "m.youtube.com", false), false) == "Clip · Video 1x · Auto (720p) · paused", "no host for YouTube");
        Check(VjsterDesk.Describe(S("News", "www.example.com"), false) == "News · www.example.com · Video 1x · Auto (720p) · playing", "the site when it is not YouTube");
        Check(VjsterDesk.Describe(S(null, "www.youtube.com"), false) == "Video 1x · Auto (720p) · playing", "no title, no name");
        var longLine = VjsterDesk.Describe(S(new string('A', 80) + "  tail", "www.youtube.com"), false);
        Check(longLine.StartsWith(new string('A', VjsterDesk.LineTitleChars - 1) + "… · Video 1x", StringComparison.Ordinal), "a long title is shortened: " + longLine);
        Check(VjsterDesk.Describe(S("  two\n  lines  ", "www.youtube.com"), false).StartsWith("two lines · ", StringComparison.Ordinal), "whitespace in a title is folded");
        var loopClipOn = S("Clip", "www.youtube.com") with { LoopVideo = true };
        var loopClipOff = S("Clip", "www.youtube.com") with { LoopVideo = false };
        var loopAOnly = S("Clip", "www.youtube.com") with { LoopA = 72.4 };
        var loopAb = S("Clip", "www.youtube.com") with { LoopA = 72.4, LoopB = 80.9 };
        var loopHour = S("Clip", "www.youtube.com") with { LoopA = 3723, LoopB = 3909 };
        Check(VjsterDesk.Describe(loopClipOn, false, actionId: "vjster.loop.video") == "Clip · Video 1x · Auto (720p) · playing · Loop clip on", "loop clip on line");
        Check(VjsterDesk.Describe(loopClipOff, false, actionId: "vjster.loop.video") == "Clip · Video 1x · Auto (720p) · playing · Loop clip off", "loop clip off line");
        Check(VjsterDesk.Describe(loopAOnly, false, actionId: "vjster.loop.ab") == "Clip · Video 1x · Auto (720p) · playing · Loop A 1:12", "loop A line");
        Check(VjsterDesk.Describe(loopAb, false, actionId: "vjster.loop.ab") == "Clip · Video 1x · Auto (720p) · playing · Loop 1:12–1:20", "loop A-B line");
        Check(VjsterDesk.Describe(loopHour, false) == "Clip · Video 1x · Auto (720p) · playing · Loop 1:02:03–1:05:09", "loop range over an hour");
        Check(VjsterDesk.Describe(loopClipOff, false, actionId: "vjster.loop.ab") == "Clip · Video 1x · Auto (720p) · playing · Loop off", "loop off line");
        Check(VjsterDesk.Describe(loopClipOn, false) == "Clip · Video 1x · Auto (720p) · playing · Loop clip on", "spontaneous report shows active clip loop");
    }

    public static async Task RunAsync()
    {
        Gate();
        Lines();
        Parser();
        Ports();
        Guards();
        await Loopback();
        await ObsPageLoopback();
        await StopRace();
        DeckFirst();
        await DeckRestart();
        await Oversize();
        await GuidedSetupAsync();
        await Layers();
    }

    static void Gate()
    {
        string[] none = [];
        const string tok = "0123456789abcdef0123456789abcdef";
        Check(VjsterLink.ClassifyUpgrade("127.0.0.1:48150", 1, Ext, "", 48150, none).Ok, "extension origin on the right host");
        Check(VjsterLink.ClassifyUpgrade("localhost:48150", 1, Ext, "", 48150, none).Ok, "localhost is this server too");
        Check(VjsterLink.ClassifyUpgrade("127.0.0.1:48151", 1, Ext, "", 48150, none).Reason == "host", "wrong port is a host refusal");
        Check(VjsterLink.ClassifyUpgrade("evil.example:48150", 1, Ext, "", 48150, none).Reason == "host", "another host name (DNS rebinding)");
        Check(VjsterLink.ClassifyUpgrade("127.0.0.1:48150", 2, Ext, "", 48150, none).Reason == "host", "two Host headers");
        Check(VjsterLink.ClassifyUpgrade("127.0.0.1:48150", 0, Ext, "", 48150, none).Reason == "host", "no Host header");
        Check(VjsterLink.ClassifyUpgrade("127.0.0.1:48150", 1, "https://www.youtube.com", "", 48150, none).Reason == "origin", "a web page");
        Check(VjsterLink.ClassifyUpgrade("127.0.0.1:48150", 1, null, "", 48150, none).Reason == "origin", "no Origin");
        Check(VjsterLink.ClassifyUpgrade("127.0.0.1:48150", 1, "chrome-extension://ABCDEFGHIJKLMNOPABCDEFGHIJKLMNOP", "", 48150, none).Reason == "origin", "upper-case id is not an id");
        Check(VjsterLink.ClassifyUpgrade("127.0.0.1:48150", 1, Ext, $"token={tok}", 48150, none).Reason == "token", "without obsToken, token query is refused");
        Check(VjsterLink.ClassifyUpgrade("127.0.0.1:48150", 1, "http://127.0.0.1:48150", $"token={tok}", 48150, none, tok) == (true, "", "obs"), "obs page token on 127.0.0.1");
        Check(VjsterLink.ClassifyUpgrade("localhost:48150", 1, "http://localhost:48150", $"token={tok}", 48150, none, tok) == (true, "", "obs"), "obs page token on localhost");
        Check(VjsterLink.ClassifyUpgrade("127.0.0.1:48150", 1, "http://127.0.0.1:48150", "token=ffffffffffffffffffffffffffffffff", 48150, none, tok).Reason == "token", "wrong obs page token");
        Check(VjsterLink.ClassifyUpgrade("127.0.0.1:48150", 1, Ext, $"token={tok}", 48150, none, tok).Reason == "origin", "extension origin cannot use obs page token");
        Check(VjsterLink.ClassifyUpgrade("127.0.0.1:48150", 1, Ext, "", 48150, ["abcdefghijklmnopabcdefghijklmnop"]).Ok, "pinned id matches");
        Check(VjsterLink.ClassifyUpgrade("127.0.0.1:48150", 1, OtherExt, "", 48150, ["abcdefghijklmnopabcdefghijklmnop"]).Reason == "extension-id", "pinned id differs");
        Check(VjsterLink.VideoIdFrom("https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=5") == "dQw4w9WgXcQ", "watch url id");
        Check(VjsterLink.VideoIdFrom("https://youtu.be/dQw4w9WgXcQ") == "dQw4w9WgXcQ", "short url id");
        Check(VjsterLink.VideoIdFrom("https://www.youtube.com/shorts/dQw4w9WgXcQ") == "dQw4w9WgXcQ", "shorts url id");
        Check(VjsterLink.VideoIdFrom("https://www.youtube.com/embed/videoseries?list=PL123") == null, "playlist videoseries is not a video id");
        Check(VjsterLink.ObsPageAddress(48150, tok, "dQw4w9WgXcQ") == $"http://127.0.0.1:48150/obs?v=dQw4w9WgXcQ#token={tok}", "obs page address with video id");
        Check(VjsterLink.ObsPageAddress(48150, tok, "") == $"http://127.0.0.1:48150/obs?v=VIDEO_ID#token={tok}", "obs page address placeholder");
    }

    static void Ports()
    {
        static string Fails(Action run) { try { run(); return ""; } catch (Exception e) { return e.Message; } }
        var dir = Path.Combine(Path.GetTempPath(), "fadester-ports-" + Guid.NewGuid().ToString("N"));
        Directory.CreateDirectory(dir);
        try
        {
            var path = Path.Combine(dir, "config.json");
            File.WriteAllText(path, """{"port":48150,"vjsterPort":48150}""");
            Check(Fails(() => BridgeConfig.Load(path).CheckPorts()).Contains("cannot both be 48150"), "the OBS port on the VJster port is refused");
            Check(BridgeConfig.Load(path).Port == 48150, "a catalog read does not care about the VJster port");
            File.WriteAllText(path, """{"port":48150,"vjsterPort":48150,"vjsterEnabled":false}""");
            Check(Fails(() => BridgeConfig.Load(path).CheckPorts()) == "", "with VJster off, the port is free");
            File.WriteAllText(path, """{"vjsterObsToken":"zzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzz"}""");
            Check(Fails(() => BridgeConfig.Load(path)).Contains("32 lowercase hex digits"), "invalid obs token is refused");
            File.WriteAllText(path, """{"vjsterTarget":"tv"}""");
            Check(Fails(() => BridgeConfig.Load(path)).Contains("browser, obs, or both"), "invalid vjsterTarget is refused");
            File.WriteAllText(path, """{"vjsterObsToken":"0123456789ABCDEF0123456789abcdef","vjsterTarget":"OBS"}""");
            var loaded = BridgeConfig.Load(path);
            Check(loaded.VjsterObsToken == "0123456789abcdef0123456789abcdef" && loaded.VjsterTarget == "obs", "obs token and target normalize cleanly");
            const string obs = """{"server_port":4455,"server_password":"pw"}""";
            Check(BridgeConfig.SavedPassword(obs, 4455) == "pw", "the saved password on the matching port");
            Check(Fails(() => BridgeConfig.SavedPassword(obs, 48150)).Contains("uses port 4455"), "a wrong port says so instead of asking for a password");
            Check(Fails(() => BridgeConfig.SavedPassword("""{"server_password":"pw"}""", 4455)).Contains("(obs-no-password)"), "no port in OBS's settings asks for the password");
            Check(Fails(() => BridgeConfig.SavedPassword("""{"server_port":"4455","server_password":7}""", 4455)).Contains("(obs-no-password)"), "odd types ask for the password");
            Check(Fails(() => BridgeConfig.SavedPassword("{half", 4455)).Contains("(obs-no-password)"), "a half-written file asks for the password");
            Check(Fails(() => BridgeConfig.SavedPassword("[1]", 4455)).Contains("(obs-no-password)"), "a file that is not an object asks for the password");
            Check(Fails(() => BridgeConfig.SavedPassword(null, 4455)).Contains("(obs-no-password)"), "no OBS settings asks for the password");
            Check(Fails(() => BridgeConfig.SavedPassword("""{"server_port":4455,"server_password":""}""", 4455)).Contains("(obs-no-password)"), "an empty saved password asks for it");
        }
        finally { Directory.Delete(dir, true); }
    }

    static void Guards()
    {
        long t = System.Diagnostics.Stopwatch.GetTimestamp();
        long ms(int n) => t + n * System.Diagnostics.Stopwatch.Frequency / 1000;
        Check(KeyGuards.IsStrayFaderTick("fader.back", t, ms(100)), "a T-bar tick just after a Music turn is stray");
        Check(!KeyGuards.IsStrayFaderTick("fader.back", t, ms(600)), "a T-bar tick well after a Music turn is real");
        Check(!KeyGuards.IsStrayFaderTick("fader.back", 0, ms(100)), "with no Music turn yet, the T-bar works");
        Check(!KeyGuards.IsStrayFaderTick("take", t, ms(100)), "only ticks are filtered, never a Take");
        Check(KeyGuards.IsHeldDialTurn("music.up") && KeyGuards.IsHeldDialTurn("layer2.opacity.down") && !KeyGuards.IsHeldDialTurn("mix.up"), "held Dial turns");
        Check(KeyGuards.IsTurnTick("layer2.opacity.up") && KeyGuards.IsTurnTick("layer1.blend.next") && KeyGuards.IsTurnTick("fader.forward") && !KeyGuards.IsTurnTick("take.cut"), "turn ticks");
    }

    static void Parser()
    {
        const string state = """{"v":1,"id":"e1","target":"browser","type":"state","inReplyTo":"t1","rate":1.25,"rateDirect":false,"availableRates":[0.25,1,2],"quality":"hd1080","availableQualities":["hd1080","hd720"],"qualityAuto":true,"title":"Clip","host":"www.youtube.com","playing":true,"adPlaying":false,"capabilities":["speed","quality","transport","loop","future"],"pinned":false}""";
        var s = VjsterLink.ParseReport(state);
        Check(s.Ok && s.Type == "state" && s.State!.Rate == 1.25 && s.State.Quality == "hd1080" && s.State.QualityAuto == true && s.State.InReplyTo == "t1" &&
              s.State.Capabilities.SequenceEqual(new[] { "speed", "quality", "transport", "loop" }) &&
              !s.State.LoopVideo && s.State.LoopA == null && s.State.LoopB == null,
            "a full state report parses loop capability, defaults omitted loop fields for old peers, and drops unknown capabilities");
        var looped = VjsterLink.ParseReport(state.Replace("\"pinned\":false", "\"pinned\":false,\"loopVideo\":true,\"loopA\":72.5,\"loopB\":80.25"));
        Check(looped.Ok && looped.State!.LoopVideo && looped.State.LoopA == 72.5 && looped.State.LoopB == 80.25, "loopVideo, loopA and loopB parse");
        var maxLoop = VjsterLink.ParseReport(state.Replace("\"pinned\":false", "\"pinned\":false,\"loopVideo\":false,\"loopA\":0,\"loopB\":31536000"));
        Check(maxLoop.Ok && maxLoop.State!.LoopA == 0 && maxLoop.State.LoopB == 31536000, "loopA=0 and loopB=365*86400 parse");
        var nullLoop = VjsterLink.ParseReport(state.Replace("\"pinned\":false", "\"pinned\":false,\"loopA\":12,\"loopB\":null"));
        Check(nullLoop.Ok && nullLoop.State!.LoopA == 12 && nullLoop.State.LoopB == null, "loopA without loopB parses");
        foreach (var badLoop in new[]
        {
            "\"loopVideo\":null", "\"loopVideo\":1", "\"loopA\":-0.01", "\"loopA\":31536001", "\"loopA\":\"12\"",
            "\"loopB\":10", "\"loopA\":null,\"loopB\":10", "\"loopA\":10,\"loopB\":10", "\"loopA\":10,\"loopB\":5"
        })
            Check(VjsterLink.ParseReport(state.Replace("\"pinned\":false", "\"pinned\":false," + badLoop)).Code == "bad-message", "invalid loop state refused: " + badLoop);
        foreach (var loopIntent in new[] { "loop.video", "loop.ab", "loop.clear" })
            Check(VjsterLink.ParseReport($$"""{"v":1,"id":"a","target":"browser","type":"{{loopIntent}}"}""").Code == "unexpected-type", "loop intent is unexpected-type from peer: " + loopIntent);
        Check(VjsterLink.ParseReport(state.Replace("\"rate\":1.25", "\"rate\":null")).State!.Rate == null, "rate may be null");
        Check(VjsterLink.ParseReport(state.Replace("\"rate\":1.25", "\"rate\":99")).Code == "bad-message", "a rate above the range is refused");
        Check(VjsterLink.ParseReport(state.Replace("\"title\":\"Clip\"", "\"title\":\"" + new string('x', 301) + "\"")).Code == "bad-message", "a long title is refused");
        Check(VjsterLink.ParseReport(state.Replace(",\"pinned\":false", "")).State!.Pinned == false, "pinned defaults to false");
        Check(VjsterLink.ParseReport(state.Replace(",\"qualityAuto\":true", "")).Code == "bad-message", "qualityAuto is required");
        var ping = VjsterLink.ParseReport("""{"v":1,"id":"p1","target":"browser","type":"ping","t":42}""");
        Check(ping.Ok && ping.Type == "ping" && ping.T == 42, "ping");
        var err = VjsterLink.ParseReport("""{"v":1,"id":"e2","target":"browser","type":"error","code":"no-video","message":"no video","inReplyTo":"t9"}""");
        Check(err.Ok && err.Error!.Code == "no-video" && err.Error.InReplyTo == "t9", "error");
        Check(VjsterLink.ParseReport("""{"v":1,"id":"e3","target":"browser","type":"error","code":"made-up","message":"x"}""").Code == "bad-message", "unknown error code");
        Check(VjsterLink.ParseReport(null).Code == "bad-message", "binary");
        Check(VjsterLink.ParseReport(new string('{', 20000)).Code == "too-long", "too long");
        Check(VjsterLink.ParseReport("{nope").Code == "bad-json", "bad json");
        // .NET reads a JSON object's properties on first use, and a repeated name throws only then: still bad JSON, never a dropped link.
        Check(VjsterLink.ParseReport("""{"v":1,"v":1,"id":"a","target":"browser","type":"ping","t":1}""").Code == "bad-json", "a repeated property name");
        Check(VjsterLink.ParseReport("[1]").Code == "bad-message", "not an object");
        Check(VjsterLink.ParseReport("""{"v":2,"id":"a","target":"browser","type":"ping","t":1}""").Code == "bad-version", "wrong version");
        Check(VjsterLink.ParseReport("""{"v":1,"id":"a","target":"browser","type":"speed.step","delta":0.25}""").Code == "unexpected-type", "an intent is not accepted from the extension");
        Check(VjsterLink.ParseReport("""{"v":1,"id":"a","target":"browser","type":"dance"}""").Code == "unknown-type", "unknown type");
        Check(VjsterLink.ParseReport("""{"v":1,"target":"browser","type":"ping","t":1}""").Code == "bad-message", "missing id");
        Check(VjsterLink.ParseReport("""{"v":1,"id":"a","target":"tv","type":"ping","t":1}""").Code == "bad-message", "unknown target");
        Check(VjsterLink.ParseReport("""{"v":1,"id":"a","target":"browser","type":"ping","t":"soon"}""").Code == "bad-message", "ping without a number");
    }

    static async Task<string> Receive(ClientWebSocket ws, int ms = 3000)
    {
        var buffer = new byte[65536];
        using var cts = new CancellationTokenSource(ms);
        var r = await ws.ReceiveAsync(buffer, cts.Token);
        if (r.MessageType == WebSocketMessageType.Close) return "CLOSE " + (int?)ws.CloseStatus;
        return Encoding.UTF8.GetString(buffer, 0, r.Count);
    }

    static Task SendText(ClientWebSocket ws, string text) => ws.SendAsync(Encoding.UTF8.GetBytes(text), WebSocketMessageType.Text, true, CancellationToken.None);

    static async Task<ClientWebSocket> Connect(int port, string origin, string query = "")
    {
        var ws = new ClientWebSocket();
        ws.Options.SetRequestHeader("Origin", origin);
        using var cts = new CancellationTokenSource(3000);
        await ws.ConnectAsync(new Uri($"ws://127.0.0.1:{port}/{query}"), cts.Token);
        return ws;
    }

    static string StateJson(string inReplyTo, double rate, string title = "Clip", bool playing = true, string quality = "hd1080", string target = "browser", string rates = "0.25,0.5,1,1.25,1.5,2", string caps = "\"speed\",\"quality\",\"transport\"") =>
        $$"""{"v":1,"id":"e{{Random.Shared.Next()}}","target":"{{target}}","type":"state","inReplyTo":{{(inReplyTo == "" ? "null" : "\"" + inReplyTo + "\"")}},"rate":{{rate.ToString(System.Globalization.CultureInfo.InvariantCulture)}},"rateDirect":false,"availableRates":[{{rates}}],"quality":"{{quality}}","availableQualities":["hd1080","hd720"],"qualityAuto":false,"title":"{{title}}","host":"www.youtube.com","playing":{{(playing ? "true" : "false")}},"adPlaying":false,"capabilities":[{{caps}}],"pinned":false}""";

    static async Task Loopback()
    {
        var lines = new List<string>();
        await using var link = new VjsterLink(0, null, l => { lock (lines) lines.Add(l); });
        var desk = new VjsterDesk(link);
        int connections = 0;
        link.ConnectionChanged += up => { if (up) Interlocked.Increment(ref connections); };
        Check((await desk.Dispatch("vjster.speed.up")).Contains("not running"), "before start: not running");
        await link.StartAsync();
        int port = link.BoundPort;
        Check(port > 0 && link.Running, "bound an ephemeral port");
        Check((await desk.Dispatch("vjster.speed.up")).Contains("no Chrome extension is connected"), "no extension yet");

        // Plain HTTP and a wrong Host get the plugin's answers, before any WebSocket exists.
        Check((await Raw(port, $"GET / HTTP/1.1\r\nHost: 127.0.0.1:{port}\r\n\r\n")).StartsWith("HTTP/1.1 426"), "plain GET is 426");
        Check((await Raw(port, $"GET / HTTP/1.1\r\nHost: evil.example:{port}\r\nOrigin: {Ext}\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==\r\nSec-WebSocket-Version: 13\r\n\r\n")).StartsWith("HTTP/1.1 403"), "wrong host is 403");
        Check((await Raw(port, $"GET / HTTP/1.1\r\nHost: 127.0.0.1:{port}\r\nHost: 127.0.0.1:{port}\r\nOrigin: {Ext}\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==\r\nSec-WebSocket-Version: 13\r\n\r\n")).StartsWith("HTTP/1.1 403"), "two Host headers is 403");
        try { await Connect(port, "https://www.youtube.com"); throw new Exception("VJster self-test: a web page origin was accepted"); }
        catch (WebSocketException) { }

        // The extension connects: it is asked for its state at once, and its answer becomes LastState.
        using var ext = await Connect(port, Ext);
        var first = JsonNode.Parse(await Receive(ext))!.AsObject();
        Check(first["type"]!.GetValue<string>() == "state.get" && first["target"]!.GetValue<string>() == "browser" && first["v"]!.GetValue<int>() == 1, "state.get on connect");
        await SendText(ext, StateJson(first["id"]!.GetValue<string>(), 1));
        for (int i = 0; i < 50 && link.LastState == null; i++) await Task.Delay(20);
        Check(link.LastState?.Rate == 1 && link.Connected && connections == 1, "the first state is kept");

        // A TourBox detent becomes one intent; the reply the extension sends for it becomes the panel line.
        var turn = desk.Dispatch("vjster.speed.up");
        var intent = JsonNode.Parse(await Receive(ext))!.AsObject();
        Check(intent["type"]!.GetValue<string>() == "speed.step" && intent["delta"]!.GetValue<double>() == 0.25 && intent["hold"]!.GetValue<bool>() == false, "speed.step +0.25");
        await SendText(ext, StateJson(intent["id"]!.GetValue<string>(), 1.25));
        Check(await turn == "Clip · Video 1.25x · 1080p · playing", "the panel line comes from the reply and names the video: " + await turn);
        var fine = desk.Dispatch("vjster.speed.fineDown");
        intent = JsonNode.Parse(await Receive(ext))!.AsObject();
        Check(intent["delta"]!.GetValue<double>() == -0.05, "fine step is 0.05");
        await SendText(ext, StateJson(intent["id"]!.GetValue<string>(), 1.2));
        Check((await fine).StartsWith("Clip · Video 1.2x"), "fine reply");
        var fast = desk.Dispatch("vjster.speed.fast");
        intent = JsonNode.Parse(await Receive(ext))!.AsObject();
        Check(intent["type"]!.GetValue<string>() == "speed.set" && intent["rate"]!.GetValue<double>() == 2.0 && intent["direct"]!.GetValue<bool>() == false, "the controller's fast preset sets 2x");
        await SendText(ext, StateJson(intent["id"]!.GetValue<string>(), 2));
        Check((await fast).StartsWith("Clip · Video 2x"), "fast preset reply");
        var slow = desk.Dispatch("vjster.speed.slow");
        intent = JsonNode.Parse(await Receive(ext))!.AsObject();
        Check(intent["type"]!.GetValue<string>() == "speed.set" && intent["rate"]!.GetValue<double>() == 0.5, "the slow preset sets 0.5x");
        await SendText(ext, StateJson(intent["id"]!.GetValue<string>(), 0.5));
        Check((await slow).StartsWith("Clip · Video 0.5x"), "slow preset reply");

        // Midi Fadester's APC40 Tempo knob: steps of 0.05x as one speed.set from the speed last asked for, kept within
        // 0.25x..4x and the video's own speeds, so steps that come faster than the replies still add up.
        var by = desk.SpeedBy(3);
        intent = JsonNode.Parse(await Receive(ext))!.AsObject();
        Check(intent["type"]!.GetValue<string>() == "speed.set" && Math.Abs(intent["rate"]!.GetValue<double>() - 0.65) < 1e-9, "3 steps from 0.5x ask for 0.65x");
        await SendText(ext, StateJson(intent["id"]!.GetValue<string>(), 0.65));
        Check((await by).StartsWith("Clip · Video 0.65x"), "step reply");
        by = desk.SpeedBy(-20);
        intent = JsonNode.Parse(await Receive(ext))!.AsObject();
        Check(Math.Abs(intent["rate"]!.GetValue<double>() - 0.25) < 1e-9, "steps stop at 0.25x");
        await SendText(ext, StateJson(intent["id"]!.GetValue<string>(), 0.25));
        await by;
        by = desk.SpeedBy(80);
        intent = JsonNode.Parse(await Receive(ext))!.AsObject();
        Check(Math.Abs(intent["rate"]!.GetValue<double>() - 2.0) < 1e-9, "steps stop at the video's top speed (2x here)");
        await SendText(ext, StateJson(intent["id"]!.GetValue<string>(), 2));
        await by;
        by = desk.SpeedBy(-1);
        intent = JsonNode.Parse(await Receive(ext))!.AsObject();
        Check(Math.Abs(intent["rate"]!.GetValue<double>() - 1.95) < 1e-9, "one step back down from the top moves the video at once");
        await SendText(ext, StateJson(intent["id"]!.GetValue<string>(), 1.95, rates: "0.25,1,2,4"));
        await by;
        by = desk.SpeedBy(80);
        intent = JsonNode.Parse(await Receive(ext))!.AsObject();
        Check(Math.Abs(intent["rate"]!.GetValue<double>() - 4.0) < 1e-9, "a video that plays 4x lets steps reach 4x");
        await SendText(ext, StateJson(intent["id"]!.GetValue<string>(), 3, rates: "0.25,1,2,4"));
        await by;
        // A player that rounds (the OBS page's embed plays 3.05x as 3x): steps still add up from what was asked.
        by = desk.SpeedBy(-1);
        intent = JsonNode.Parse(await Receive(ext))!.AsObject();
        Check(Math.Abs(intent["rate"]!.GetValue<double>() - 3.95) < 1e-9, "steps add up from the speed asked for, not the one the video rounded to");
        await SendText(ext, StateJson(intent["id"]!.GetValue<string>(), 3, rates: "0.25,1,2,4"));
        await by;
        // Left at 3x by a video that played 4x, now one that tops out at 2x: a step up never lowers the speed.
        await SendText(ext, StateJson("", 3, title: "Capped"));
        for (int i = 0; i < 100 && link.GetLastState("browser")?.Title != "Capped"; i++) await Task.Delay(10);
        by = desk.SpeedBy(1);
        intent = JsonNode.Parse(await Receive(ext))!.AsObject();
        Check(Math.Abs(intent["rate"]!.GetValue<double>() - 3.0) < 1e-9, "a step up from above the video's top stays put: " + intent["rate"]);
        await SendText(ext, StateJson(intent["id"]!.GetValue<string>(), 3, title: "Capped"));
        await by;
        // Another video comes up (its own state, not a reply): the next step starts from that video's speed.
        await SendText(ext, StateJson("", 1.5, title: "Other"));
        for (int i = 0; i < 100 && link.GetLastState("browser")?.Title != "Other"; i++) await Task.Delay(10);
        by = desk.SpeedBy(1);
        intent = JsonNode.Parse(await Receive(ext))!.AsObject();
        Check(Math.Abs(intent["rate"]!.GetValue<double>() - 1.55) < 1e-9, "a step on another video starts from its speed: " + intent["rate"]);
        await SendText(ext, StateJson(intent["id"]!.GetValue<string>(), 1.55));
        await by;
        // Tap Tempo (or any other speed change) in between: the next step starts from the video's speed, not the last step.
        var reset = desk.Dispatch("vjster.speed.reset");
        intent = JsonNode.Parse(await Receive(ext))!.AsObject();
        await SendText(ext, StateJson(intent["id"]!.GetValue<string>(), 1));
        await reset;
        by = desk.SpeedBy(1);
        intent = JsonNode.Parse(await Receive(ext))!.AsObject();
        Check(Math.Abs(intent["rate"]!.GetValue<double>() - 1.05) < 1e-9, "a step after a reset starts from 1x");
        await SendText(ext, StateJson(intent["id"]!.GetValue<string>(), 1.05));
        await by;
        var remoteLines = new List<string>();
        var remote = new VjsterRemote(desk, l => { lock (remoteLines) remoteLines.Add(l); });
        remote.OnVendorEvent("other-vendor", VjsterRemote.EventType, new JsonObject { ["action"] = "vjster.speed.reset" });
        remote.OnVendorEvent(VjsterRemote.Vendor, VjsterRemote.EventType, new JsonObject { ["action"] = "not.an.action" });
        remote.OnVendorEvent(VjsterRemote.Vendor, VjsterRemote.EventType, new JsonObject { ["action"] = "vjster.speed.reset" });
        intent = JsonNode.Parse(await Receive(ext))!.AsObject();
        Check(intent["type"]!.GetValue<string>() == "speed.reset", "the APC40's Tap Tempo resets the speed (other vendors and unknown actions ignored)");
        await SendText(ext, StateJson(intent["id"]!.GetValue<string>(), 1));
        for (int i = 0; i < 50; i++) { lock (remoteLines) if (remoteLines.Count > 0) break; await Task.Delay(20); }
        lock (remoteLines) Check(remoteLines.Count == 1 && remoteLines[0].StartsWith("APC40: Clip · Video 1x"), "the APC40 line says where it came from");
        // While one request waits for its reply, what the APC40 asks for queues in order: steps in a row add up, Tap
        // Tempo drops the steps queued before it, and at most 16 wait.
        JsonObject Step(int n) => new() { ["action"] = "vjster.speed.step", ["steps"] = n };
        JsonObject Act(string id) => new() { ["action"] = id };
        void Send(JsonObject d) => remote.OnVendorEvent(VjsterRemote.Vendor, VjsterRemote.EventType, d);
        async Task<JsonObject> Answer(double rate)
        {
            var got = JsonNode.Parse(await Receive(ext))!.AsObject();
            await SendText(ext, StateJson(got["id"]!.GetValue<string>(), rate));
            return got;
        }
        Send(Step(2));
        var held = JsonNode.Parse(await Receive(ext))!.AsObject();
        Check(Math.Abs(held["rate"]!.GetValue<double>() - 1.10) < 1e-9, "the first step run asks for 1.10x");
        Send(Step(3)); Send(Step(1)); Send(Act("vjster.playPause")); Send(Step(-1));
        Check(remote.QueuedCount == 3, "steps in a row are one entry: " + remote.QueuedCount);
        await SendText(ext, StateJson(held["id"]!.GetValue<string>(), 1.10));
        var next = await Answer(1.30);
        Check(next["type"]!.GetValue<string>() == "speed.set" && Math.Abs(next["rate"]!.GetValue<double>() - 1.30) < 1e-9, "the queued +4 steps follow as 1.30x");
        Check((await Answer(1.30))["type"]!.GetValue<string>() == "transport.toggle", "then play/pause, in order");
        Check(Math.Abs((await Answer(1.25))["rate"]!.GetValue<double>() - 1.25) < 1e-9, "then the last step");
        Send(Act("vjster.playPause"));
        held = JsonNode.Parse(await Receive(ext))!.AsObject();
        Send(Step(5)); Send(Act("vjster.loop.video")); Send(Act("vjster.loop.ab")); Send(Act("vjster.speed.reset")); Send(Set(1.25));
        Check(remote.QueuedCount == 3, "speed reset and speed set keep queued loop actions intact: " + remote.QueuedCount);
        int warnsBefore; lock (remoteLines) warnsBefore = remoteLines.Count(l => l.Contains("queue full"));
        for (int i = 0; i < 20; i++) Send(Act("vjster.playPause"));
        Check(remote.QueuedCount == 16, "at most 16 wait: " + remote.QueuedCount);
        lock (remoteLines) Check(remoteLines.Count(l => l.Contains("queue full")) == warnsBefore + 1, "queue overflow logs a single rate-limited warning line");
        await SendText(ext, StateJson(held["id"]!.GetValue<string>(), 1.25));
        Check((await Answer(1.25))["type"]!.GetValue<string>() == "loop.video", "queued loop.video survives speed changes");
        Check((await Answer(1.25))["type"]!.GetValue<string>() == "loop.ab", "queued loop.ab survives speed changes");
        Check((await Answer(1.25))["type"]!.GetValue<string>() == "speed.set", "the speed preset follows");
        for (int i = 0; i < 13; i++) await Answer(1);
        for (int i = 0; i < 50 && remote.QueuedCount > 0; i++) await Task.Delay(20);
        // Direct vjster.loop.video and vjster.loop.ab dispatch never falls through to state.get.
        var loopToggle = desk.Dispatch("vjster.loop.video");
        intent = JsonNode.Parse(await Receive(ext))!.AsObject();
        Check(intent["type"]!.GetValue<string>() == "loop.video" && !intent.ContainsKey("enabled"), "single-target loop.video toggles without explicit enabled");
        await SendText(ext, StateJson(intent["id"]!.GetValue<string>(), 1, caps: "\"speed\",\"quality\",\"transport\",\"loop\"").Replace("\"pinned\":false", "\"pinned\":false,\"loopVideo\":true"));
        Check(await loopToggle == "Clip · Video 1x · 1080p · playing · Loop clip on", "loop.video reply");
        var loopAbStep = desk.Dispatch("vjster.loop.ab");
        intent = JsonNode.Parse(await Receive(ext))!.AsObject();
        Check(intent["type"]!.GetValue<string>() == "loop.ab", "loop.ab intent");
        await SendText(ext, StateJson(intent["id"]!.GetValue<string>(), 1, caps: "\"speed\",\"quality\",\"transport\",\"loop\"").Replace("\"pinned\":false", "\"pinned\":false,\"loopA\":72,\"loopB\":80"));
        Check(await loopAbStep == "Clip · Video 1x · 1080p · playing · Loop 1:12–1:20", "loop.ab reply");
        // Midi Fadester's dock presets (vjster.speed.set): one speed.set at the rate; a dial step right after starts from
        // it; a preset overtakes the steps still waiting; a rate outside 0.25x..4x is refused.
        JsonObject Set(double r) => new() { ["action"] = VjsterRemote.SetAction, ["rate"] = r };
        Send(Set(1.5));
        var set = await Answer(1.5);
        Check(set["type"]!.GetValue<string>() == "speed.set" && Math.Abs(set["rate"]!.GetValue<double>() - 1.5) < 1e-9, "a preset sets 1.5x");
        Send(Step(1));
        Check(Math.Abs((await Answer(1.55))["rate"]!.GetValue<double>() - 1.55) < 1e-9, "a dial step after the preset starts from it");
        Send(Act("vjster.playPause"));
        held = JsonNode.Parse(await Receive(ext))!.AsObject();
        Send(Step(3)); Send(Set(0.75)); Send(Step(1));
        Check(remote.QueuedCount == 2, "the preset overtook the steps before it: " + remote.QueuedCount);
        await SendText(ext, StateJson(held["id"]!.GetValue<string>(), 1.55));
        Check(Math.Abs((await Answer(0.75))["rate"]!.GetValue<double>() - 0.75) < 1e-9, "then the preset 0.75x");
        Check(Math.Abs((await Answer(0.8))["rate"]!.GetValue<double>() - 0.8) < 1e-9, "and the step after it");
        Send(Set(9));
        for (int i = 0; i < 10; i++) await Task.Delay(10);
        Check(remote.QueuedCount == 0, "a preset outside 0.25x..4x is refused");
        for (int i = 0; i < 50 && remote.QueuedCount > 0; i++) await Task.Delay(20);
        var status = desk.Dispatch("vjster.status");
        intent = JsonNode.Parse(await Receive(ext))!.AsObject();
        Check(intent["type"]!.GetValue<string>() == "state.get", "status asks for state");
        await SendText(ext, StateJson(intent["id"]!.GetValue<string>(), 1.2, "Big Buck Bunny", playing: false));
        Check(await status == "Big Buck Bunny · Video 1.2x · 1080p · paused", "status reads the title: " + await status);
        var quality = desk.Dispatch("vjster.quality.down");
        intent = JsonNode.Parse(await Receive(ext))!.AsObject();
        Check(intent["type"]!.GetValue<string>() == "quality.step" && intent["direction"]!.GetValue<int>() == -1, "quality.step down");
        await SendText(ext, $$"""{"v":1,"id":"x1","target":"browser","type":"error","code":"unsupported","message":"no quality control","inReplyTo":"{{intent["id"]!.GetValue<string>()}}"}""");
        Check(await quality == "VJster: no quality control", "an error reply is shown");
        var toggle = desk.Dispatch("vjster.playPause");
        intent = JsonNode.Parse(await Receive(ext))!.AsObject();
        Check(intent["type"]!.GetValue<string>() == "transport.toggle", "play/pause");
        Check((await toggle).Contains("no reply"), "an unanswered intent times out into a plain line");

        // Keepalive and malformed messages, as the plugin handles them.
        await SendText(ext, """{"v":1,"id":"p7","target":"browser","type":"ping","t":77}""");
        var pong = JsonNode.Parse(await Receive(ext))!.AsObject();
        Check(pong["type"]!.GetValue<string>() == "pong" && pong["t"]!.GetValue<double>() == 77, "ping is answered with its t");
        await SendText(ext, "garbage");
        var reask = JsonNode.Parse(await Receive(ext))!.AsObject();
        Check(reask["type"]!.GetValue<string>() == "state.get", "a malformed message is answered with state.get");
        await SendText(ext, "garbage again"); // within two seconds: no second state.get, so the next message on ext is the close below
        string[] logged; lock (lines) logged = lines.ToArray();
        Check(logged.Count(l => l.Contains("dropped a message")) == 1, "one warning per connection, without the content");
        Check(!logged.Any(l => l.Contains("garbage") || l.Contains("Bunny")), "logs never carry message bodies or titles");

        // A second extension takes over; the first is closed with 4000.
        using var second = await Connect(port, Ext);
        Check((await Receive(ext)).StartsWith("CLOSE 4000"), "the first connection is replaced with close 4000");
        var again = JsonNode.Parse(await Receive(second))!.AsObject();
        Check(again["type"]!.GetValue<string>() == "state.get" && link.Connected && link.LastState == null, "the newcomer is asked for state; the old state is gone");
        await SendText(second, StateJson(again["id"]!.GetValue<string>(), 2));
        for (int i = 0; i < 50 && link.LastState == null; i++) await Task.Delay(20);
        Check(link.LastState?.Rate == 2, "the newcomer's state is kept");

        // The client that was replaced asks again with standby=1 (every 24 to 30 s): refused while the newer one holds
        // the link, which it keeps; said once. Without this the two took the link from each other for ever.
        Check(VjsterLink.IsStandbyRequest("standby=1") && VjsterLink.IsStandbyRequest("token=abc&standby=1") &&
              !VjsterLink.IsStandbyRequest("") && !VjsterLink.IsStandbyRequest("standby=0") && !VjsterLink.IsStandbyRequest("token=standby"), "the standby parameter");
        for (int knock = 0; knock < 2; knock++)
        {
            try { using var waiting = await Connect(port, Ext, "?standby=1"); throw new Exception("VJster self-test: a standby connection took a held link"); }
            catch (WebSocketException) { }
        }
        Check(link.Connected && second.State == WebSocketState.Open && link.LastState?.Rate == 2, "the holder keeps the link and its state when a standby client knocks");
        lock (lines) logged = lines.ToArray();
        Check(logged.Count(l => l.Contains("standing by")) == 1, "a standby client is said once per holder");

        // Pinned to one id: another extension is refused, the pinned one accepted.
        await using var pinned = new VjsterLink(0, ["abcdefghijklmnopabcdefghijklmnop"], _ => { });
        await pinned.StartAsync();
        try { await Connect(pinned.BoundPort, OtherExt); throw new Exception("VJster self-test: an unpinned extension was accepted"); }
        catch (WebSocketException) { }
        // A standby connection for a target nobody holds is an ordinary one.
        using (var free = await Connect(pinned.BoundPort, Ext, "?standby=1"))
            Check((await Receive(free)).Contains("state.get"), "a standby client takes a free link");
        using var ok = await Connect(pinned.BoundPort, Ext);
        Check((await Receive(ok)).Contains("state.get"), "the pinned extension connects");
        await pinned.StopAsync();
        Check((await Receive(ok)).StartsWith("CLOSE 1001"), "stopping closes the extension with 1001");

        // The port stays exclusive: a second link on the same port fails with the typed error.
        var clash = new VjsterLink(port, null, _ => { });
        try { await clash.StartAsync(); throw new Exception("VJster self-test: two links bound one port"); }
        catch (VjsterPortInUseException e) { Check(e.Port == port, "the error names the port"); }
        // What Activity says meanwhile: the suite's own deck plugin is named (the panels show a grey light for it); any
        // other answer, or none, is the plain "in use" line, and a holder's own words never reach the line.
        string deck = VjsterHost.PortInUseLine(48150, "Fadester for OBS"), plain = VjsterHost.PortInUseLine(48150, null);
        Check(deck.StartsWith("VJster port 48150 is held by the VJster actions of Fadester for OBS ", StringComparison.Ordinal) && !deck.Contains(" is in use"), "the suite's deck plugin is named as the holder");
        Check(VjsterHost.PortInUseLine(48150, "VJster").Contains(" is held by the VJster actions of VJster "), "the standalone VJster plugin is named as the holder");
        Check(plain.StartsWith("VJster port 48150 is in use, probably by ", StringComparison.Ordinal) && !plain.Contains(" is held by "), "an unknown holder is the plain line");
        Check(VjsterHost.PortInUseLine(48150, "Fadester Companion") == plain && VjsterHost.PortInUseLine(48150, "x is held by the VJster actions of y") == plain, "no other holder's words are printed");
        // Removing the actions alone no longer frees the port once Keep the link on holds it: both lines name that
        // tick box and where it is, quitting the deck software, and another port.
        foreach (var line in new[] { deck, plain })
            Check(line.Contains("untick Keep the link on under OBS page in a VJster action's settings", StringComparison.OrdinalIgnoreCase) &&
                  line.Contains("quit Stream Deck or OpenDeck") && line.Contains("choose another port here and on the extension's options page"),
                "the port-in-use line says what frees the port: Keep the link on (OBS page, a VJster action's settings), quitting, or another port");
        await link.StopAsync();
        Check(!link.Running && !link.Connected, "stopped");
        await clash.StartAsync();
        Check(clash.Running, "the port is free again after a stop");
        await clash.StopAsync();
    }

    static async Task ObsPageLoopback()
    {
        var dir = Path.Combine(Path.GetTempPath(), "fadester-obs-page-" + Guid.NewGuid().ToString("N"));
        Directory.CreateDirectory(dir);
        try
        {
            File.WriteAllText(Path.Combine(dir, "player.html"), "<!doctype html><title>VJster OBS</title>");
            File.WriteAllText(Path.Combine(dir, "player.js"), "// script");
            string tok = VjsterLink.NewObsToken();
            var pages = VjsterLink.LoadObsPages(dir);
            await using var link = new VjsterLink(0, null, _ => { }, tok, pages);
            await link.StartAsync();
            int port = link.BoundPort;

            string htmlResp = await Raw(port, $"GET /obs?v=dQw4w9WgXcQ HTTP/1.1\r\nHost: 127.0.0.1:{port}\r\n\r\n");
            Check(htmlResp.StartsWith("HTTP/1.1 200 OK") && htmlResp.Contains("Content-Security-Policy: " + VjsterLink.PageCsp) && htmlResp.Contains("<title>VJster OBS</title>"), "/obs serves player.html with CSP");
            string headResp = await Raw(port, $"HEAD /obs/player.js HTTP/1.1\r\nHost: localhost:{port}\r\n\r\n");
            Check(headResp.StartsWith("HTTP/1.1 200 OK") && headResp.Contains("text/javascript") && !headResp.Contains("// script"), "HEAD /obs/player.js omits body");
            Check((await Raw(port, $"GET /obs HTTP/1.1\r\nHost: evil.example:{port}\r\n\r\n")).StartsWith("HTTP/1.1 403"), "/obs refuses foreign Host header");

            var obsOnlyDesk = new VjsterDesk(link, targetChoice: "obs");
            var bothDesk = new VjsterDesk(link, targetChoice: "both");
            Check((await obsOnlyDesk.Dispatch("vjster.speed.up")).Contains("no OBS video page is connected"), "obs-only offline message");
            Check((await bothDesk.Dispatch("vjster.speed.up")).Contains("no Chrome extension or OBS video page is connected"), "both offline message");

            using var browser = await Connect(port, Ext);
            using var obs = await Connect(port, $"http://127.0.0.1:{port}", $"?token={tok}");
            var bInit = JsonNode.Parse(await Receive(browser))!.AsObject();
            var oInit = JsonNode.Parse(await Receive(obs))!.AsObject();
            Check(bInit["target"]!.GetValue<string>() == "browser" && oInit["target"]!.GetValue<string>() == "obs", "browser and obs coexist on separate slots");
            Check(link.IsConnected("browser") && link.IsConnected("obs"), "both targets open");
            await SendText(browser, StateJson(bInit["id"]!.GetValue<string>(), 1, target: "browser"));
            await SendText(obs, StateJson(oInit["id"]!.GetValue<string>(), 1, target: "obs"));

            // Dispatch to obs only leaves browser untouched.
            var obsStep = obsOnlyDesk.Dispatch("vjster.speed.up");
            var oIntent = JsonNode.Parse(await Receive(obs))!.AsObject();
            Check(oIntent["type"]!.GetValue<string>() == "speed.step" && oIntent["target"]!.GetValue<string>() == "obs", "obs-only desk targets obs");
            await SendText(obs, StateJson(oIntent["id"]!.GetValue<string>(), 1.25, target: "obs"));
            Check(await obsStep == "Clip · Video 1.25x · 1080p · playing", "obs-only reply");

            // Dispatch to both sends to both simultaneously.
            var bothStep = bothDesk.Dispatch("vjster.speed.down");
            var bIntent = JsonNode.Parse(await Receive(browser))!.AsObject();
            oIntent = JsonNode.Parse(await Receive(obs))!.AsObject();
            await SendText(browser, StateJson(bIntent["id"]!.GetValue<string>(), 0.75, target: "browser"));
            await SendText(obs, StateJson(oIntent["id"]!.GetValue<string>(), 1.0, target: "obs"));
            Check(await bothStep == "Chrome: Clip · Video 0.75x · 1080p · playing | OBS: Clip · Video 1x · 1080p · playing", "both targets reply");

            // A spontaneous report says which target it came from (Activity names the OBS page; Chrome stays as before).
            var reports = new List<(string Target, VjsterState State)>();
            var heard = new TaskCompletionSource();
            link.StateReceived += r => { lock (reports) reports.Add(r); if (r.Target == "obs" && r.State.InReplyTo == null) heard.TrySetResult(); };
            // The OBS page can never set quality (embed-control.ts canQuality false): it reports no quality capability.
            await SendText(obs, StateJson("", 1.0, target: "obs", caps: "\"speed\",\"transport\""));
            Check(await Task.WhenAny(heard.Task, Task.Delay(3000)) == heard.Task, "the OBS page's own report arrives");
            Check(reports.Any(r => r.Target == "obs" && r.State.InReplyTo == null), "a spontaneous report carries its target");
            string obsLine = VjsterDesk.ReportLine("obs", reports.Last(r => r.Target == "obs").State);
            Check(obsLine == "OBS page · Clip · Video 1x · playing", "an OBS page report is named as the OBS page's: " + obsLine);
            var clip = new VjsterState(1, false, [1], "hd720", ["hd720", "auto"], true, "Clip", "www.youtube.com", true, false, ["speed", "quality", "transport"], false, null);
            Check(VjsterDesk.ReportLine("browser", clip) == VjsterDesk.Describe(clip, false) && VjsterDesk.ReportLine("browser", clip).StartsWith("Clip · Video 1x", StringComparison.Ordinal), "a Chrome report reads as before");
            var noVideo = new VjsterState(null, false, [], null, [], null, null, null, false, false, [], false, null);
            Check(VjsterDesk.ReportLine("obs", noVideo) == "VJster: no video is loaded in the OBS page." && VjsterDesk.ReportLine("browser", noVideo) == "VJster: no video is playing in Chrome.",
                "no video is said of the target that has none, not always of Chrome");

            // Both: a quality step goes only to the target that can take it, so no "quality control needs the YouTube player" from OBS.
            var qualityStep = bothDesk.Dispatch("vjster.quality.up");
            bIntent = JsonNode.Parse(await Receive(browser))!.AsObject();
            Check(bIntent["type"]!.GetValue<string>() == "quality.step", "the quality step reaches Chrome");
            await SendText(browser, StateJson(bIntent["id"]!.GetValue<string>(), 0.75, target: "browser"));
            Check(await qualityStep == "Clip · Video 0.75x · 1080p · playing", "Both: a quality step skips the OBS page, which cannot set quality");

            // Both: a speed step skips a target with no video while the other can take it.
            await SendText(browser, """{"v":1,"id":"e-nv","target":"browser","type":"state","inReplyTo":null,"rate":null,"rateDirect":false,"availableRates":[],"quality":null,"availableQualities":[],"qualityAuto":null,"title":null,"host":null,"playing":false,"adPlaying":false,"capabilities":[],"pinned":false}""");
            for (int i = 0; i < 50 && link.GetLastState("browser")?.Rate != null; i++) await Task.Delay(20);
            var speedStep = bothDesk.Dispatch("vjster.speed.up");
            oIntent = JsonNode.Parse(await Receive(obs))!.AsObject();
            Check(oIntent["type"]!.GetValue<string>() == "speed.step", "the speed step reaches the OBS page");
            await SendText(obs, StateJson(oIntent["id"]!.GetValue<string>(), 1.25, target: "obs", caps: "\"speed\",\"transport\""));
            Check(await speedStep == "Clip · Video 1.25x · playing", "Both: a speed step skips Chrome with no video");

            // When no target can take it, it still goes to them, so the target's own answer says why.
            var refused = obsOnlyDesk.Dispatch("vjster.quality.up");
            oIntent = JsonNode.Parse(await Receive(obs))!.AsObject();
            await SendText(obs, $$"""{"v":1,"id":"x2","target":"obs","type":"error","code":"unsupported","message":"quality control needs the YouTube player","inReplyTo":"{{oIntent["id"]!.GetValue<string>()}}"}""");
            Check(await refused == "VJster: quality control needs the YouTube player", "with no target able to take it, the target's own answer is shown");
            // A target connected but not reported yet (the moment after it connects) is never left out for that.
            Check(VjsterDesk.CanTake(null, "quality") && VjsterDesk.CanTake(clip, "quality") && !VjsterDesk.CanTake(noVideo, "speed") &&
                  !VjsterDesk.CanTake(clip with { Capabilities = ["speed", "transport"] }, "quality") &&
                  !VjsterDesk.CanTake(clip, "loop") && VjsterDesk.CanTake(clip with { Capabilities = ["speed", "loop"] }, "loop"),
                "a target that has not reported yet can take a command, and loop requires capability loop");

            // Both: loop actions gate each target by "loop" capability and synchronize explicit enabled across loop-capable targets.
            await SendText(browser, StateJson("", 1.0, target: "browser", caps: "\"speed\",\"quality\",\"transport\",\"loop\""));
            await SendText(obs, StateJson("", 1.0, target: "obs", caps: "\"speed\",\"transport\""));
            for (int i = 0; i < 50 && !(link.GetLastState("browser")?.Capabilities.Contains("loop") == true && link.GetLastState("obs")?.Capabilities.Contains("loop") == false); i++) await Task.Delay(20);
            var gatedLoop = bothDesk.Dispatch("vjster.loop.ab");
            bIntent = JsonNode.Parse(await Receive(browser))!.AsObject();
            Check(bIntent["type"]!.GetValue<string>() == "loop.ab", "Both: loop.ab reaches loop-capable Chrome and skips old OBS page");
            await SendText(browser, StateJson(bIntent["id"]!.GetValue<string>(), 1.0, target: "browser", caps: "\"speed\",\"quality\",\"transport\",\"loop\"").Replace("\"pinned\":false", "\"pinned\":false,\"loopA\":72"));
            Check(await gatedLoop == "Clip · Video 1x · 1080p · playing · Loop A 1:12", "Both: single loop-capable target reply");

            // Both loop-capable with mixed loopVideo (Chrome on, OBS off) -> explicit enabled=true synchronizes both on; then enabled=false turns both off.
            await SendText(browser, StateJson("", 1.0, target: "browser", caps: "\"speed\",\"quality\",\"transport\",\"loop\"").Replace("\"pinned\":false", "\"pinned\":false,\"loopVideo\":true"));
            await SendText(obs, StateJson("", 1.0, target: "obs", caps: "\"speed\",\"transport\",\"loop\"").Replace("\"pinned\":false", "\"pinned\":false,\"loopVideo\":false"));
            for (int i = 0; i < 50 && !(link.GetLastState("browser")?.LoopVideo == true && link.GetLastState("obs")?.Capabilities.Contains("loop") == true); i++) await Task.Delay(20);
            var syncOn = bothDesk.Dispatch("vjster.loop.video");
            bIntent = JsonNode.Parse(await Receive(browser))!.AsObject();
            oIntent = JsonNode.Parse(await Receive(obs))!.AsObject();
            Check(bIntent["type"]!.GetValue<string>() == "loop.video" && bIntent["enabled"]!.GetValue<bool>() &&
                  oIntent["type"]!.GetValue<string>() == "loop.video" && oIntent["enabled"]!.GetValue<bool>(),
                "Both: mixed loopVideo sends explicit enabled=true to both targets");
            await SendText(browser, StateJson(bIntent["id"]!.GetValue<string>(), 1.0, target: "browser", caps: "\"speed\",\"quality\",\"transport\",\"loop\"").Replace("\"pinned\":false", "\"pinned\":false,\"loopVideo\":true"));
            await SendText(obs, StateJson(oIntent["id"]!.GetValue<string>(), 1.0, target: "obs", caps: "\"speed\",\"transport\",\"loop\"").Replace("\"pinned\":false", "\"pinned\":false,\"loopVideo\":true"));
            Check(await syncOn == "Chrome: Clip · Video 1x · 1080p · playing · Loop clip on | OBS: Clip · Video 1x · playing · Loop clip on", "Both: synchronized loop clip on reply");

            var syncOff = bothDesk.Dispatch("vjster.loop.video");
            bIntent = JsonNode.Parse(await Receive(browser))!.AsObject();
            oIntent = JsonNode.Parse(await Receive(obs))!.AsObject();
            Check(!bIntent["enabled"]!.GetValue<bool>() && !oIntent["enabled"]!.GetValue<bool>(), "Both: when all loop-capable targets already loop, sends explicit enabled=false");
            await SendText(browser, StateJson(bIntent["id"]!.GetValue<string>(), 1.0, target: "browser", caps: "\"speed\",\"quality\",\"transport\",\"loop\"").Replace("\"pinned\":false", "\"pinned\":false,\"loopVideo\":false"));
            await SendText(obs, StateJson(oIntent["id"]!.GetValue<string>(), 1.0, target: "obs", caps: "\"speed\",\"transport\",\"loop\"").Replace("\"pinned\":false", "\"pinned\":false,\"loopVideo\":false"));
            Check(await syncOff == "Chrome: Clip · Video 1x · 1080p · playing · Loop clip off | OBS: Clip · Video 1x · playing · Loop clip off", "Both: synchronized loop clip off reply");
        }
        finally { Directory.Delete(dir, true); }
    }

    /** A connection that arrives while the link stops is never kept as the peer of a stopped link. */
    static async Task StopRace()
    {
        // A fixed port, as in use (48150 by default). On port 0 a stopping link would check the late handshake's Host
        // against port 0 and refuse it anyway, which hides the race.
        var probe = new TcpListener(System.Net.IPAddress.Loopback, 0);
        probe.Start();
        int port = ((System.Net.IPEndPoint)probe.LocalEndpoint).Port;
        probe.Stop();
        await using var link = new VjsterLink(port, null, _ => { });
        await link.StartAsync();
        using var first = await Connect(port, Ext);
        await Receive(first); // the state.get; from here on `first` never reads, so it never answers the close and the stop waits
        var stopping = link.StopAsync();
        await Task.Delay(200);
        ClientWebSocket? late = null;
        try { late = await Connect(port, Ext); } catch (WebSocketException) { }
        await stopping;
        Check(!link.Connected, "a connection that arrives while the link stops is not kept");
        if (late != null)
        {
            Check((await Receive(late)).StartsWith("CLOSE 1001"), "a connection that arrives while the link stops is closed with 1001");
            late.Dispose();
        }
    }

    /** R-LNK-6, the rule alone: which deck apps make the Companion leave the port, and for how long. */
    static void DeckFirst()
    {
        var now = new DateTime(2026, 11, 27, 21, 0, 0, DateTimeKind.Utc);
        var apps = new List<DeckWatch.App>(); var plugins = new HashSet<DeckWatch.Deck> { DeckWatch.Deck.StreamDeck, DeckWatch.Deck.OpenDeck };
        DeckWatch Watch() => new(() => apps.ToList(), deck => plugins.Contains(deck), () => now, TimeSpan.FromSeconds(60));
        const DeckWatch.Deck Sd = DeckWatch.Deck.StreamDeck, Od = DeckWatch.Deck.OpenDeck;
        Check(!Watch().LeaveToDeck(), "no deck app: the Companion may take the port");
        // This computer's own look (the process list, a plugin folder check per deck app) runs before the VJster link
        // binds, so it must be quick: the link comes up promptly when no deck app holds the port (PR #66 CI, 2026-11-28).
        // The bound covers this lookup only; a stall in starting the bridge itself (the runtime, an antivirus scan of a
        // new exe) is outside it, and the VJster link test times that separately.
        var looked = System.Diagnostics.Stopwatch.StartNew();
        DeckWatch.ForThisComputer().LeaveToDeck();
        Check(looked.Elapsed < TimeSpan.FromSeconds(5), $"looking for deck apps on this computer takes {looked.ElapsedMilliseconds} ms (under 5 s)");
        var w = Watch();
        apps.Add(new(10, now.AddMinutes(-10), Sd));
        Check(!w.LeaveToDeck(), "a deck app that was already running: the Companion keeps what it does");
        // Stream Deck restarts (hand test 2026-11-27, finding 14): gone for 2 s, then a new process.
        apps.Clear(); now = now.AddSeconds(3);
        Check(!w.LeaveToDeck(), "in the gap, with no deck app, the port is not held for anyone");
        apps.Add(new(11, now.AddSeconds(-1), Sd)); now = now.AddSeconds(3);
        Check(w.LeaveToDeck(), "a deck app that has just started gets the port first");
        now = now.AddSeconds(50);
        Check(w.LeaveToDeck(), "still within the grace after it was first seen");
        now = now.AddSeconds(11);
        Check(!w.LeaveToDeck(), "after the grace a free port is the Companion's again (a deck with no VJster action)");
        // A deck app quit again within the grace: nothing is held for it.
        apps.Add(new(12, null, Od)); now = now.AddSeconds(3);
        Check(w.LeaveToDeck(), "another deck app starts");
        apps.RemoveAll(a => a.Pid == 12); apps.Clear(); now = now.AddSeconds(3);
        Check(!w.LeaveToDeck(), "no deck app left: nothing is held");
        // At the Companion's first look: a deck app younger than the grace counts as just started, an old one does not.
        apps.Clear(); apps.Add(new(20, now.AddSeconds(-5), Sd));
        Check(Watch().LeaveToDeck(), "the Companion starts a few seconds after the deck app: the deck gets the port first");
        apps.Clear(); apps.Add(new(21, null, Sd));
        Check(!Watch().LeaveToDeck(), "a deck app of unknown age at the first look: the Companion does not wait for it");
        // No plugin that hosts VJster in the deck app: nothing to leave the port to.
        plugins.Clear();
        var none = Watch(); apps.Clear();
        Check(!none.LeaveToDeck(), "first look");
        apps.Add(new(30, now, Sd)); now = now.AddSeconds(3);
        Check(!none.LeaveToDeck(), "a deck app without Fadester for OBS or VJster does not hold the port");
        // The plugin must be in the folder of the app that runs: Fadester for OBS in OpenDeck holds nothing for Stream Deck.
        plugins.Add(Od);
        var other = Watch(); apps.Clear();
        Check(!other.LeaveToDeck(), "first look");
        apps.Add(new(31, now, Sd)); now = now.AddSeconds(3);
        Check(!other.LeaveToDeck(), "Stream Deck starts, the plugin is only in OpenDeck: nothing is held");
        apps.Add(new(32, now, Od)); now = now.AddSeconds(3);
        Check(other.LeaveToDeck(), "OpenDeck starts with the plugin in its own folder: the port is left to it");
        // The app that holds the port quits; only one without the plugin is left: nothing is held any more.
        plugins.Clear(); plugins.Add(Sd);
        var held = Watch(); apps.Clear();
        Check(!held.LeaveToDeck(), "first look");
        apps.Add(new(40, now, Sd)); now = now.AddSeconds(3);
        Check(held.LeaveToDeck(), "Stream Deck with the plugin starts: the port is left to it");
        apps.Clear(); apps.Add(new(41, now.AddMinutes(-5), Od)); now = now.AddSeconds(3);
        Check(!held.LeaveToDeck(), "Stream Deck quits within the grace and only OpenDeck without the plugin runs: the port is not held");
        Check(VjsterHost.LeftToDeckLine(48150, TimeSpan.FromSeconds(60)) == "VJster port 48150 is left to Stream Deck or OpenDeck, which has just started: its VJster actions get the port first. Trying again in 60 s.",
            "the line the panels read as the deck holding VJster");
    }

    /**
     * R-LNK-6 end to end, as in finding 14: the Companion holds the port, Stream Deck starts again, the Companion lets go,
     * the deck's host takes the port, and the Companion, trying again after the grace, finds it held and keeps off it.
     */
    static async Task DeckRestart()
    {
        var probe = new TcpListener(System.Net.IPAddress.Loopback, 0);
        probe.Start();
        int port = ((System.Net.IPEndPoint)probe.LocalEndpoint).Port;
        probe.Stop();
        var apps = new List<DeckWatch.App>();
        var gate = new object();
        var watch = new DeckWatch(() => { lock (gate) return apps.ToList(); }, _ => true, () => DateTime.UtcNow, TimeSpan.FromMilliseconds(1500));
        var said = new List<string>();
        void Log(string line) { lock (said) said.Add(line); }
        bool Said(string start) { lock (said) return said.Any(l => l.StartsWith(start, StringComparison.Ordinal)); }
        async Task<bool> Until(Func<bool> ok, int ms) { var t = Stopwatch.StartNew(); while (t.ElapsedMilliseconds < ms) { if (ok()) return true; await Task.Delay(25); } return ok(); }
        await using var host = new VjsterHost(new BridgeConfig { VjsterPort = port }, Log, watch, TimeSpan.FromMilliseconds(50), TimeSpan.FromMilliseconds(200));
        using var stop = new CancellationTokenSource();
        var binding = host.StartBinding(stop.Token);
        Check(await Until(() => host.Link.Running, 3000), "with no deck app the Companion opens the port");
        // Stream Deck starts: the Companion lets go at its next look.
        lock (gate) apps.Add(new DeckWatch.App(4242, DateTime.UtcNow, DeckWatch.Deck.StreamDeck));
        Check(await Until(() => !host.Link.Running, 3000), "a deck app that starts makes the Companion let go of the port");
        // The link reads as stopped as soon as StopAsync begins; the line is said once StopAsync has finished (after "VJster
        // link stopped"), so wait for it rather than reading Activity the moment Running turns false (CI run 46542336322).
        Check(await Until(() => Said($"VJster port {port} is left to Stream Deck or OpenDeck"), 3000), "Activity says the port is left to the deck");
        // ShowMe.cs and Model.swift clear the deck's light on "VJster link stopped", so the line must come after it.
        lock (said)
        {
            int stopped = said.FindIndex(l => l.StartsWith("VJster link stopped", StringComparison.Ordinal));
            int left = said.FindIndex(l => l.StartsWith($"VJster port {port} is left to Stream Deck or OpenDeck", StringComparison.Ordinal));
            Check(stopped >= 0 && stopped < left, "the left-to-deck line comes after \"VJster link stopped\", so the panels keep the deck's light");
        }
        // The deck's host opens the port, as Fadester for OBS does at its VJster actions' first appearance.
        var deckHost = new TcpListener(System.Net.IPAddress.Loopback, port) { ExclusiveAddressUse = true };
        try
        {
            deckHost.Start();
            // After the grace the Companion tries once more, finds the port held, and stays off it.
            Check(await Until(() => Said($"VJster port {port} is in use"), 6000), "after the grace the Companion finds the deck holding the port");
            await Task.Delay(400);
            Check(!host.Link.Running, "the Companion does not take the port back from the deck");
        }
        finally { deckHost.Stop(); }
        // The deck's VJster lets go of the port while Stream Deck runs on (its last VJster action removed): the grace is
        // over, so the free port is the Companion's again at its next try.
        Check(await Until(() => host.Link.Running, 3000), "a port the deck leaves free after the grace is the Companion's again");
        // Stream Deck starts once more and quits again within the grace: the Companion gets the port back at once, not
        // only when the grace is over.
        lock (gate) apps.Add(new DeckWatch.App(4343, DateTime.UtcNow, DeckWatch.Deck.StreamDeck));
        Check(await Until(() => !host.Link.Running, 3000), "a deck app that starts again makes the Companion let go once more");
        var quitAt = Stopwatch.StartNew();
        lock (gate) apps.Clear();
        Check(await Until(() => host.Link.Running, 3000) && quitAt.ElapsedMilliseconds < 1200,
            "with the deck app gone the Companion opens the port again before the grace is over (" + quitAt.ElapsedMilliseconds + " ms)");
        stop.Cancel();
        await binding;
    }

    /** An oversized message is closed with 1009, and the disconnect is announced at once, not after the receive loop waits on itself. */
    static async Task Oversize()
    {
        await using var link = new VjsterLink(0, null, _ => { });
        var down = new TaskCompletionSource();
        link.ConnectionChanged += up => { if (!up) down.TrySetResult(); };
        await link.StartAsync();
        using var ext = await Connect(link.BoundPort, Ext);
        await Receive(ext); // the state.get
        await SendText(ext, new string('x', VjsterLink.MaxPayloadBytes + 1));
        Check((await Receive(ext)).StartsWith("CLOSE 1009"), "an oversized message is closed with 1009");
        Check(await Task.WhenAny(down.Task, Task.Delay(1500)) == down.Task, "the disconnect is announced at once, not after a two-second wait");
    }

    static async Task<string> Raw(int port, string request)
    {
        using var client = new TcpClient();
        await client.ConnectAsync("127.0.0.1", port);
        var stream = client.GetStream();
        await stream.WriteAsync(Encoding.ASCII.GetBytes(request));
        try { client.Client.Shutdown(SocketShutdown.Send); }
        catch (SocketException) { }
        var buffer = new byte[4096];
        using var ms = new MemoryStream();
        using var cts = new CancellationTokenSource(3000);
        while (true)
        {
            int n = await stream.ReadAsync(buffer, cts.Token);
            if (n == 0) break;
            ms.Write(buffer, 0, n);
        }
        return Encoding.UTF8.GetString(ms.ToArray());
    }

    static async Task GuidedSetupAsync()
    {
        static string Fails(Action run) { try { run(); return ""; } catch (Exception e) { return e.Message; } }

        // 1. Shared obs-websocket config path + strict/standard SavedPassword checks across Windows and macOS:
        string winPath = BridgeConfig.ObsWebsocketConfigPath(isMacOS: false, appData: Path.Combine("C:", "Users", "Alice", "AppData", "Roaming"));
        Check(winPath.EndsWith(Path.Combine("Roaming", "obs-studio", "plugin_config", "obs-websocket", "config.json"), StringComparison.Ordinal),
            "Windows obs-websocket config path under Roaming");
        string macPath = BridgeConfig.ObsWebsocketConfigPath(isMacOS: true, userProfile: "/Users/carol");
        Check(macPath.Replace('\\', '/').EndsWith("/Users/carol/Library/Application Support/obs-studio/plugin_config/obs-websocket/config.json", StringComparison.Ordinal),
            "macOS obs-websocket config path under Library/Application Support");

        const string strictGood = """{"server_port":4455,"server_enabled":true,"auth_required":true,"server_password":"secret-pw"}""";
        Check(BridgeConfig.SavedPassword(strictGood, 4455, requireEnabledAndAuth: true) == "secret-pw", "strict SavedPassword accepts enabled + auth_required");
        Check(Fails(() => BridgeConfig.SavedPassword("""{"server_port":4455,"server_enabled":false,"auth_required":true,"server_password":"secret-pw"}""", 4455, requireEnabledAndAuth: true)).Contains("enabled, authenticated"),
            "strict SavedPassword rejects disabled server");
        Check(Fails(() => BridgeConfig.SavedPassword("""{"server_port":4455,"server_enabled":true,"auth_required":false,"server_password":"secret-pw"}""", 4455, requireEnabledAndAuth: true)).Contains("enabled, authenticated"),
            "strict SavedPassword rejects disabled auth");

        // 2. VjsterLink GET /whoami + HEAD /whoami + ProbePortHolderAsync:
        string secretToken = VjsterLink.NewObsToken();
        const string pinnedId = "abcdefghijklmnopabcdefghijklmnop";
        await using var link = new VjsterLink(0, [pinnedId], _ => { }, secretToken);
        await link.StartAsync();
        int port = link.BoundPort;

        string whoamiIp = await Raw(port, $"GET /whoami HTTP/1.1\r\nHost: 127.0.0.1:{port}\r\n\r\n");
        Check(whoamiIp.StartsWith("HTTP/1.1 200 OK\r\n", StringComparison.Ordinal), "GET /whoami 200 on 127.0.0.1");
        Check(!whoamiIp.Contains("Access-Control-Allow-", StringComparison.OrdinalIgnoreCase), "/whoami carries no CORS headers");
        Check(!whoamiIp.Contains(secretToken, StringComparison.Ordinal) && !whoamiIp.Contains(pinnedId, StringComparison.Ordinal), "/whoami never leaks tokens or pinned ids");
        string bodyText = whoamiIp.Split("\r\n\r\n", 2)[1];
        var bodyObj = JsonNode.Parse(bodyText)!.AsObject();
        var keys = bodyObj.Select(kv => kv.Key).OrderBy(k => k, StringComparer.Ordinal).ToArray();
        Check(keys.SequenceEqual(new[] { "port", "product", "version" }), "/whoami returns only product, version, port");
        Check(bodyObj["product"]!.GetValue<string>() == "Fadester Companion" && bodyObj["port"]!.GetValue<int>() == port, "/whoami identifies Fadester Companion and port");

        string whoamiLocal = await Raw(port, $"GET /whoami HTTP/1.1\r\nHost: localhost:{port}\r\n\r\n");
        Check(whoamiLocal.StartsWith("HTTP/1.1 200 OK\r\n", StringComparison.Ordinal), "GET /whoami 200 on localhost");

        string whoamiHead = await Raw(port, $"HEAD /whoami HTTP/1.1\r\nHost: 127.0.0.1:{port}\r\n\r\n");
        Check(whoamiHead.StartsWith("HTTP/1.1 200 OK\r\n", StringComparison.Ordinal) && whoamiHead.Split("\r\n\r\n", 2)[1].Length == 0, "HEAD /whoami omits body");

        Check((await Raw(port, $"GET /whoami HTTP/1.1\r\nHost: evil.example:{port}\r\n\r\n")).StartsWith("HTTP/1.1 403", StringComparison.Ordinal), "/whoami refuses foreign Host");
        Check((await Raw(port, $"GET /whoami HTTP/1.1\r\nHost: 127.0.0.1:{port}\r\nHost: evil.example\r\n\r\n")).StartsWith("HTTP/1.1 403", StringComparison.Ordinal), "/whoami refuses two Host headers");
        Check((await Raw(port, "GET /whoami HTTP/1.1\r\n\r\n")).StartsWith("HTTP/1.1 403", StringComparison.Ordinal), "/whoami refuses missing Host");

        var holder = await VjsterLink.ProbePortHolderAsync(port);
        Check(holder is not null && holder.Product == "Fadester Companion" && holder.Port == port && holder.DisplayName.StartsWith("Fadester Companion", StringComparison.Ordinal),
            "ProbePortHolderAsync names Fadester Companion");

        await link.StopAsync();
        Check(await VjsterLink.ProbePortHolderAsync(port) is null, "ProbePortHolderAsync returns null when port is free");

        var silent = new TcpListener(System.Net.IPAddress.Loopback, 0);
        silent.Start();
        int silentPort = ((System.Net.IPEndPoint)silent.LocalEndpoint).Port;
        var acceptOne = Task.Run(async () =>
        {
            try { using var c = await silent.AcceptTcpClientAsync(); c.Close(); }
            catch (ObjectDisposedException) { }
            catch (SocketException) { }
        });
        try
        {
            Check(await VjsterLink.ProbePortHolderAsync(silentPort, timeoutMs: 400) is null, "ProbePortHolderAsync returns null for non-VJster holder");
            await acceptOne;
        }
        finally { silent.Stop(); }
    }

    static async Task Layers()
    {
        var cfg = new BridgeConfig { Layer1Scene = "Mix", Layer1Source = "Clip A", Layer2Scene = "Mix", Layer2Source = "Clip B" };
        string blendA = "OBS_BLEND_NORMAL", blendB = "OBS_BLEND_NORMAL";
        var filters = new List<JsonObject>();
        double opacity = 1.0; string? created = null; bool legacy = false; JsonObject? lastSet = null;
        var items = new[] { ("Clip A", 7), ("Clip B", 8) };
        Task<JsonObject> Fake(string op, JsonObject? args)
        {
            JsonObject reply = new();
            string Arg(string k) => args![k]!.GetValue<string>();
            switch (op)
            {
                case "GetSceneItemList":
                    Check(Arg("sceneName") == "Mix", "scene by name");
                    reply["sceneItems"] = new JsonArray(items.Select(i => (JsonNode)new JsonObject { ["sourceName"] = i.Item1, ["sceneItemId"] = i.Item2 }).ToArray());
                    break;
                case "GetSceneItemBlendMode": reply["sceneItemBlendMode"] = args!["sceneItemId"]!.GetValue<int>() == 7 ? blendA : blendB; break;
                case "SetSceneItemBlendMode": if (args!["sceneItemId"]!.GetValue<int>() == 7) blendA = Arg("sceneItemBlendMode"); else blendB = Arg("sceneItemBlendMode"); break;
                case "GetSourceFilterList": Check(Arg("sourceName") == "Clip B", "opacity rides layer 2"); reply["filters"] = new JsonArray(filters.Select(f => (JsonNode)f.DeepClone()).ToArray()); break;
                case "CreateSourceFilter":
                    created = Arg("filterName");
                    filters.Add(new JsonObject { ["filterName"] = created, ["filterKind"] = Arg("filterKind"), ["filterEnabled"] = true }); break;
                case "GetSourceFilter":
                    reply["filterSettings"] = new JsonObject();
                    if (opacity != 1.0) reply["filterSettings"]!["opacity"] = legacy ? (int)Math.Round(opacity * 100) : opacity; // OBS omits a default
                    break;
                case "SetSourceFilterSettings":
                    lastSet = args;
                    var raw = Convert.ToDouble(args!["filterSettings"]!["opacity"]!.GetValue<object>(), System.Globalization.CultureInfo.InvariantCulture);
                    opacity = legacy ? raw / 100 : raw; break;
                case "CallVendorRequest":
                    throw new ObsError("CallVendorRequest", 600, "No vendor");
                default: throw new Exception("Unexpected OBS request in the layer test: " + op);
            }
            return Task.FromResult(reply);
        }
        var desk = new DeskActions(cfg, Fake);
        Check(await desk.Dispatch("layer1.blend.next") == "Layer 1 blend: Additive" && blendA == "OBS_BLEND_ADDITIVE", "blend next");
        Check(await desk.Dispatch("layer2.blend.previous") == "Layer 2 blend: Darken" && blendB == "OBS_BLEND_DARKEN" && blendA == "OBS_BLEND_ADDITIVE", "blend previous wraps, per layer");
        Check(await desk.Dispatch("layer2.blend.reset") == "Layer 2 blend: Normal", "blend reset");
        async Task<string> Refused(string action) { try { await desk.Dispatch(action); return ""; } catch (InvalidOperationException e) { return e.Message; } }
        var all = items;
        items = [("Clip A", 7)];
        Check((await Refused("layer2.opacity.up")).Contains("found 0"), "opacity refuses a source that left the layer's scene");
        items = [("Clip A", 7), ("Clip A", 9), ("Clip B", 8)];
        Check((await Refused("layer1.blend.next")).Contains("found 2"), "blend refuses two copies of the source");
        items = all;
        Check(await desk.Dispatch("layer2.opacity.down") == "Layer 2 opacity 95 %" && created == DeskActions.OpacityFilterName && opacity == 0.95, "a missing Color Correction filter is created, then stepped");
        Check(lastSet!["overlay"]!.GetValue<bool>() && lastSet["filterName"]!.GetValue<string>() == DeskActions.OpacityFilterName, "settings are overlaid on the filter");
        for (int i = 0; i < 30; i++) await desk.Dispatch("layer2.opacity.down");
        Check(opacity == 0 && await desk.Dispatch("layer2.opacity.down") == "Layer 2 opacity 0 %", "clamped at 0");
        Check(await desk.Dispatch("layer2.opacity.up") == "Layer 2 opacity 5 %", "up again");
        filters[0]["filterEnabled"] = false;
        try { await desk.Dispatch("layer2.opacity.up"); throw new Exception("VJster self-test: a disabled filter was driven"); }
        catch (InvalidOperationException e) { Check(e.Message.Contains("disabled"), "a disabled filter is reported, not enabled"); }
        filters[0]["filterEnabled"] = true; filters[0]["filterKind"] = "color_filter"; legacy = true; opacity = 0.5;
        Check(await desk.Dispatch("layer2.opacity.up") == "Layer 2 opacity 55 %" && Convert.ToInt32(lastSet!["filterSettings"]!["opacity"]!.GetValue<object>()) == 55, "the legacy filter takes 0..100");
        // Unassigned layers fill themselves in from the live scene (hand test 2026-11-17): top visible picture first,
        // skipping a sound file (no size), a hidden item and an audio-only input.
        var scene = new[] { ("Backdrop", 1, 1, true, 1920.0), ("Beat", 2, 2, true, 0.0), ("Hidden", 3, 3, false, 640.0), ("Mic", 4, 4, true, 0.0),
                            ("Title", 5, 5, true, 1280.0), ("Motion", 6, 6, true, 1920.0) };
        string bareBlend = "OBS_BLEND_NORMAL"; int bareItem = 0;
        Task<JsonObject> BareFake(string op, JsonObject? args)
        {
            JsonObject reply = new();
            switch (op)
            {
                case "GetCurrentProgramScene": reply["currentProgramSceneName"] = "Live"; break;
                case "GetInputList":
                    reply["inputs"] = new JsonArray(scene.Select(i => (JsonNode)new JsonObject { ["inputName"] = i.Item1, ["inputKindCaps"] = i.Item1 == "Mic" ? 2 : 3 }).ToArray()); break;
                case "GetSceneItemList":
                    reply["sceneItems"] = new JsonArray(scene.Select(i => (JsonNode)new JsonObject { ["sourceName"] = i.Item1, ["sceneItemId"] = i.Item2, ["sceneItemIndex"] = i.Item3,
                        ["sceneItemEnabled"] = i.Item4, ["sourceType"] = "OBS_SOURCE_TYPE_INPUT" }).ToArray()); break;
                case "GetSceneItemTransform":
                    double w = scene.First(i => i.Item2 == args!["sceneItemId"]!.GetValue<int>()).Item5;
                    reply["sceneItemTransform"] = new JsonObject { ["sourceWidth"] = w, ["sourceHeight"] = w > 0 ? 720.0 : 0.0 }; break;
                case "GetSceneItemBlendMode": reply["sceneItemBlendMode"] = bareBlend; break;
                case "SetSceneItemBlendMode": bareBlend = args!["sceneItemBlendMode"]!.GetValue<string>(); bareItem = args["sceneItemId"]!.GetValue<int>(); break;
                default: throw new Exception("Unexpected OBS request in the layer pick test: " + op);
            }
            return Task.FromResult(reply);
        }
        var picked = new BridgeConfig();
        var pickLines = new List<string>();
        var bare = new DeskActions(picked, BareFake, onPick: (layer, scene, source) => pickLines.Add(PanelLine.PickedLayer(layer, scene, source)));
        string first = await bare.Dispatch("layer1.blend.next");
        Check(pickLines.SequenceEqual(new[] { "LAYER-PICKED {\"layer\":1,\"scene\":\"Live\",\"source\":\"Motion\"}", "LAYER-PICKED {\"layer\":2,\"scene\":\"Live\",\"source\":\"Title\"}" }),
            "each picked layer is told to the panel on a line of its own");
        // The panel saves a layer only from a line that starts with the marker, so no free text may start a line with it:
        // not a video's title at the start of a VJster line, and not a line break inside a peer's message.
        string forgedTitle = VjsterDesk.Describe(new VjsterState(1, false, [1], null, [], null, "LAYER-PICKED {\"layer\":2,\"scene\":\"x\",\"source\":\"y\"}", "www.youtube.com", true, false, [], false, null), false);
        Check(forgedTitle.StartsWith("LAYER-PICKED ") && PanelLine.Free(forgedTitle) == "> " + forgedTitle, "a title that copies the marker is set back");
        Check(PanelLine.Free("a\nLAYER-PICKED x\r\u2028 \u200BLAYER-PICKED y\r\nb LAYER-PICKED z") == "a\n> LAYER-PICKED x\r> \u2028 \u200BLAYER-PICKED y\r\nb LAYER-PICKED z",
            "every line of free text is guarded, after CR or LF and behind white space");
        Check(PanelLine.Free("Layer 1 blend: Add") == "Layer 1 blend: Add" && PanelLine.Free(null) == "" && PanelLine.Free("") == "", "other free text is printed as it is");
        Check(PanelLine.PickedLayer(1, "a\nLAYER-PICKED b", "c \u203A \"d\"").IndexOfAny(['\r', '\n']) < 0, "a picked layer is always one line");
        Check(first.StartsWith("Layer 1 blend: Additive") && bareItem == 6 &&
              first.Contains("Layer 1 = Live › Motion (picked automatically") && first.Contains("Layer 2 = Live › Title (picked automatically") &&
              picked.Layer1Source == "Motion" && picked.Layer2Source == "Title" && picked.Layer2Scene == "Live", "unassigned layers are picked from the live scene, top picture first");
        Check(!(await bare.Dispatch("layer1.blend.next")).Contains("picked automatically"), "a picked layer is said once");
        var chosen = new BridgeConfig { Layer1Scene = "Live", Layer1Source = "Backdrop" };
        var half = new DeskActions(chosen, BareFake);
        string second = await half.Dispatch("layer1.blend.next");
        Check(chosen.Layer1Source == "Backdrop" && chosen.Layer2Source == "Motion" && !second.Contains("Layer 1 ="), "a chosen layer is kept; only the empty one is picked");
        scene = [("Beat", 2, 2, true, 0.0)];
        try { await new DeskActions(new BridgeConfig(), BareFake).Dispatch("layer1.blend.next"); throw new Exception("VJster self-test: a layer was picked from a scene with no picture"); }
        catch (InvalidOperationException e) { Check(e.Message.Contains("has no picture"), "a scene with no picture says what to set and where"); }
        scene = [("Motion", 6, 6, true, 1920.0), ("Title", 5, 5, true, 1280.0)];
        var topChosen = new BridgeConfig { Layer1Scene = "Live", Layer1Source = "Motion" };
        await new DeskActions(topChosen, BareFake).Dispatch("layer1.blend.next");
        Check(topChosen.Layer2Source == "Title", "with Layer 1 chosen as the top picture, Layer 2 is the next one down");
        try { await desk.Dispatch("vjster.speed.up"); throw new Exception("VJster self-test: OBS desk took a VJster action"); }
        catch (InvalidOperationException) { }
        Check(DeskActions.BlendName("OBS_BLEND_SCREEN") == "Screen", "blend names");
    }
}
