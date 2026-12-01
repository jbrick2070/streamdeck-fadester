// SPDX-License-Identifier: GPL-2.0-or-later
using System.Net;
using System.Net.Http;
using System.Net.Sockets;
using System.Net.WebSockets;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json.Nodes;

namespace Fadester.TourBox;

/// <summary>A small authenticated OBS-v5 peer on its own ephemeral loopback port.
/// No user configuration, installed OBS, native listener, or physical input is used.</summary>
internal static class ObsTransportChecks
{
    static void Check(bool value, string message)
    {
        if (!value) throw new InvalidOperationException("OBS transport check: " + message);
    }

    static string Hash(string value) => Convert.ToBase64String(SHA256.HashData(Encoding.UTF8.GetBytes(value)));

    static async Task<JsonObject> Receive(WebSocket socket, CancellationToken stop)
    {
        using var data = new MemoryStream();
        byte[] buffer = new byte[4096];
        while (true)
        {
            var part = await socket.ReceiveAsync(buffer.AsMemory(), stop);
            Check(part.MessageType == WebSocketMessageType.Text, "expected a text request");
            data.Write(buffer, 0, part.Count);
            Check(data.Length < 65536, "oversize fixture request");
            if (part.EndOfMessage) return JsonNode.Parse(data.ToArray())!.AsObject();
        }
    }

    static async Task Send(WebSocket socket, JsonObject packet, CancellationToken stop, bool fragmented = false)
    {
        byte[] bytes = Encoding.UTF8.GetBytes(packet.ToJsonString());
        int split = fragmented ? bytes.Length / 2 : 0;
        if (split > 0) await socket.SendAsync(bytes.AsMemory(0, split), WebSocketMessageType.Text, false, stop);
        await socket.SendAsync(bytes.AsMemory(split), WebSocketMessageType.Text, true, stop);
    }

    // TcpListener avoids HttpListener's platform-specific URL reservation requirements.
    // Only the fresh local client can know this ephemeral fixture port.
    static async Task<WebSocket> Upgrade(NetworkStream stream, CancellationToken stop)
    {
        using var data = new MemoryStream();
        byte[] one = new byte[1];
        string header;
        do
        {
            if (await stream.ReadAsync(one.AsMemory(), stop) == 0) throw new IOException("Fixture handshake ended early.");
            data.WriteByte(one[0]);
            Check(data.Length <= 8192, "oversize HTTP upgrade");
            header = Encoding.ASCII.GetString(data.GetBuffer(), 0, (int)data.Length);
        } while (!header.EndsWith("\r\n\r\n", StringComparison.Ordinal));
        Check(header.StartsWith("GET / HTTP/1.1\r\n", StringComparison.Ordinal), "unexpected HTTP request");
        var fields = header.Split("\r\n", StringSplitOptions.RemoveEmptyEntries).Skip(1)
            .Select(line => line.Split(':', 2)).ToDictionary(row => row[0], row => row[1].Trim(), StringComparer.OrdinalIgnoreCase);
        Check(fields.TryGetValue("Sec-WebSocket-Protocol", out var protocol) && protocol == "obswebsocket.json", "OBS subprotocol missing");
        Check(fields.TryGetValue("Sec-WebSocket-Key", out var key), "WebSocket key missing");
        string accept = Convert.ToBase64String(SHA1.HashData(Encoding.ASCII.GetBytes(key + "258EAFA5-E914-47DA-95CA-C5AB0DC85B11")));
        byte[] response = Encoding.ASCII.GetBytes("HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: " + accept + "\r\nSec-WebSocket-Protocol: obswebsocket.json\r\n\r\n");
        await stream.WriteAsync(response.AsMemory(), stop);
        return WebSocket.CreateFromStream(stream, isServer: true, subProtocol: "obswebsocket.json", keepAliveInterval: Timeout.InfiniteTimeSpan);
    }

    static JsonObject Request(JsonObject packet)
    {
        Check((int?)packet["op"] == 6 && packet["d"] is JsonObject, "expected an OBS request envelope");
        return packet["d"]!.AsObject();
    }

    static Task Reply(WebSocket socket, JsonObject request, JsonObject data, CancellationToken stop, int code = 100) =>
        Send(socket, new()
        {
            ["op"] = 7,
            ["d"] = new JsonObject
            {
                ["requestId"] = request["requestId"]!.DeepClone(),
                ["requestStatus"] = new JsonObject { ["result"] = code == 100, ["code"] = code, ["comment"] = code == 100 ? "" : "Fixture refused" },
                ["responseData"] = data
            }
        }, stop, fragmented: true);

    public static async Task RunAsync()
    {
        using var deadline = new CancellationTokenSource(TimeSpan.FromSeconds(20));
        var stop = deadline.Token;
        using var listener = new TcpListener(IPAddress.Loopback, 0);
        listener.Start();
        int port = ((IPEndPoint)listener.LocalEndpoint).Port;
        string password = Convert.ToBase64String(RandomNumberGenerator.GetBytes(32));
        string salt = Convert.ToBase64String(RandomNumberGenerator.GetBytes(16));
        string challenge = Convert.ToBase64String(RandomNumberGenerator.GetBytes(16));
        var inputId = Guid.NewGuid();
        const string inputName = "Portable fixture input";
        double level = -6;
        int writes = 0;
        var server = Task.Run(async () =>
        {
            using var tcp = await listener.AcceptTcpClientAsync(stop);
            using var stream = tcp.GetStream();
            using var socket = await Upgrade(stream, stop);
            await Send(socket, new() { ["op"] = 0, ["d"] = new JsonObject { ["rpcVersion"] = 1,
                ["authentication"] = new JsonObject { ["salt"] = salt, ["challenge"] = challenge } } }, stop);
            var identify = await Receive(socket, stop);
            Check((int?)identify["op"] == 1 && (string?)identify["d"]?["authentication"] == Hash(Hash(password + salt) + challenge), "authentication proof differs");
            Check((int?)identify["d"]?["rpcVersion"] == 1 && (int?)identify["d"]?["eventSubscriptions"] == 25, "RPC version differs, or the traced connection did not subscribe to general, input and transition events");
            await Send(socket, new() { ["op"] = 2, ["d"] = new JsonObject { ["negotiatedRpcVersion"] = 1 } }, stop);

            // Reply to two concurrent requests backwards, exercising request-ID correlation.
            var pair = new[] { Request(await Receive(socket, stop)), Request(await Receive(socket, stop)) };
            Check(pair.Select(p => (string)p["requestType"]!).ToHashSet().SetEquals(["GetVersion", "GetInputMute"]), "concurrent request pair differs");
            foreach (var request in pair.Reverse())
                await Reply(socket, request, (string?)request["requestType"] == "GetVersion"
                    ? new() { ["obsVersion"] = "fixture-33" } : new() { ["inputMuted"] = true }, stop);
            while (true)
            {
                var request = Request(await Receive(socket, stop));
                string op = (string)request["requestType"]!;
                switch (op)
                {
                    case "GetInputVolume":
                        Check((string?)request["requestData"]?["inputName"] == inputName, "unexpected audio source");
                        await Reply(socket, request, new() { ["inputVolumeDb"] = level, ["inputVolumeMul"] = Math.Pow(10, level / 20) }, stop);
                        break;
                    case "SetInputVolume":
                        Check((string?)request["requestData"]?["inputName"] == inputName, "unexpected audio write source");
                        level = (double)request["requestData"]!["inputVolumeDb"]!;
                        writes++;
                        await Send(socket, new() { ["op"] = 5, ["d"] = new JsonObject { ["eventType"] = "InputVolumeChanged", ["eventIntent"] = 8,
                            ["eventData"] = new JsonObject { ["inputName"] = inputName, ["inputUuid"] = inputId.ToString(), ["inputVolumeDb"] = level, ["inputVolumeMul"] = Math.Pow(10, level / 20) } } }, stop, fragmented: true);
                        await Send(socket, new() { ["op"] = 5, ["d"] = new JsonObject { ["eventType"] = "CustomEvent", ["eventIntent"] = 1,
                            ["eventData"] = new JsonObject { ["fixture"] = "received" } } }, stop);
                        // The transition trace's events: one well formed, one with a name that is not text, one more well formed.
                        await Send(socket, new() { ["op"] = 5, ["d"] = new JsonObject { ["eventType"] = "CurrentSceneTransitionChanged", ["eventIntent"] = 16,
                            ["eventData"] = new JsonObject { ["transitionName"] = "Fixture Fade", ["transitionUuid"] = Guid.NewGuid().ToString() } } }, stop);
                        await Send(socket, new() { ["op"] = 5, ["d"] = new JsonObject { ["eventType"] = "SceneTransitionStarted", ["eventIntent"] = 16,
                            ["eventData"] = new JsonObject { ["transitionName"] = 7 } } }, stop);
                        await Send(socket, new() { ["op"] = 5, ["d"] = new JsonObject { ["eventType"] = "SceneTransitionEnded", ["eventIntent"] = 16,
                            ["eventData"] = new JsonObject { ["transitionName"] = "Fixture Fade" } } }, stop);
                        await Send(socket, new() { ["op"] = 5, ["d"] = new JsonObject { ["eventType"] = "VendorEvent", ["eventIntent"] = 512,
                            ["eventData"] = new JsonObject { ["vendorName"] = "visual-sidechain", ["eventType"] = "signals_changed",
                                ["eventData"] = new JsonObject { ["bpm"] = 124.0, ["audio_present"] = true } } } }, stop);
                        await Reply(socket, request, new(), stop);
                        break;
                    case "GetReplayBufferStatus":
                        await Reply(socket, request, new(), stop, code: 604);
                        await Send(socket, new() { ["op"] = 5, ["d"] = new JsonObject { ["eventType"] = "CustomEvent", ["eventIntent"] = 1,
                            ["eventData"] = new JsonObject { ["namespace"] = MixProtocolServer.Scope, ["id"] = inputId.ToString("D"),
                                ["op"] = "mix.status", ["sentAtMs"] = DateTimeOffset.UtcNow.ToUnixTimeMilliseconds() } } }, stop);
                        break;
                    case "BroadcastCustomEvent":
                        var eventData = request["requestData"]?["eventData"]?.AsObject();
                        var prov = eventData?["provider"]?.AsObject();
                        Check((string?)eventData?["namespace"] == MixProtocolServer.Scope && (string?)eventData?["op"] == "reply" &&
                            (string?)eventData?["id"] == inputId.ToString("D") && prov is not null &&
                            Guid.TryParse((string?)prov["id"], out var pid) && pid != Guid.Empty &&
                            (string?)prov["name"] == "Fadester Companion" && !string.IsNullOrWhiteSpace((string?)prov["version"]),
                            "MixProtocolServer reply missing provider { id, name, version }");
                        await Send(socket, new() { ["op"] = 5, ["d"] = new JsonObject { ["eventType"] = "CustomEvent", ["eventIntent"] = 1,
                            ["eventData"] = eventData!.DeepClone() } }, stop);
                        await Reply(socket, request, new(), stop);
                        break;
                    case "GetStudioModeEnabled":
                        // Deliberately leave one correlated request unresolved before disconnect.
                        break;
                    case "GetStreamStatus":
                        await socket.CloseOutputAsync(WebSocketCloseStatus.NormalClosure, "Fixture complete", stop);
                        return;
                    default: throw new InvalidOperationException("Unexpected fixture request: " + op);
                }
            }
        }, stop);

        string? previous = Environment.GetEnvironmentVariable("FADESTER_OBS_PASSWORD");
        Environment.SetEnvironmentVariable("FADESTER_OBS_PASSWORD", password);
        try
        {
            var cfg = new BridgeConfig { Host = "127.0.0.1", Port = port, MusicInput = inputName };
            Check(ObsConnection.Subscriptions(false) == 9, "without the transition trace the connection must subscribe to general and input events only");
            Check(ObsConnection.Subscriptions(false, vendorEvents: true) == 521 && ObsConnection.Subscriptions(true, vendorEvents: true) == 537,
                "vendorEvents must add EventSubscription.Vendors (512)");
            using var obs = await ObsConnection.Connect(cfg, stop, transitionEvents: true);
            var version = obs.Call("GetVersion");
            var muted = obs.Call("GetInputMute", new() { ["inputName"] = inputName });
            await Task.WhenAll(version, muted).WaitAsync(stop);
            Check((string?)version.Result["obsVersion"] == "fixture-33" && (bool?)muted.Result["inputMuted"] == true, "out-of-order responses were misrouted");
            var named = new TaskCompletionSource<double>(TaskCreationOptions.RunContinuationsAsynchronously);
            var uuid = new TaskCompletionSource<double>(TaskCreationOptions.RunContinuationsAsynchronously);
            var custom = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);
            var vendorSeen = new TaskCompletionSource<double>(TaskCreationOptions.RunContinuationsAsynchronously);
            obs.InputVolumeChanged += (name, db) => { if (name == inputName) named.TrySetResult(db); };
            obs.InputLevelChangedById += (id, mul) => { if (id == inputId) uuid.TrySetResult(mul); };
            obs.CustomEvent += data => { if ((string?)data["fixture"] == "received") custom.TrySetResult(); };
            obs.VendorEvent += (vendor, evType, data) =>
            {
                if (vendor == "visual-sidechain" && evType == "signals_changed" && data["bpm"]?.GetValue<double>() is double bpmVal)
                    vendorSeen.TrySetResult(bpmVal);
            };
            obs.VendorEvent += (_, _, _) => throw new InvalidOperationException("fixture vendor listener");
            var transitions = new List<string>();
            var traced = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);
            obs.TransitionEvent += (kind, name) => { lock (transitions) transitions.Add(kind + ":" + name); if (kind == "SceneTransitionEnded") traced.TrySetResult(); };
            // A listener that fails must not cost the connection: the undo below still needs it.
            obs.TransitionEvent += (_, _) => throw new InvalidOperationException("fixture listener");
            var desk = new DeskActions(cfg, obs.Call);
            obs.InputVolumeChanged += desk.OnVolumeChanged;
            await desk.Dispatch("music.down").WaitAsync(stop);
            Check(await named.Task.WaitAsync(stop) == -7 && Math.Abs(await uuid.Task.WaitAsync(stop) - Math.Pow(10, -7d / 20)) < 1e-12, "volume events lost or changed");
            await custom.Task.WaitAsync(stop);
            await traced.Task.WaitAsync(stop);
            Check(await vendorSeen.Task.WaitAsync(stop) == 124.0, "VendorEvent was not delivered");
            lock (transitions) Check(transitions.Take(2).SequenceEqual(["CurrentSceneTransitionChanged:Fixture Fade", "SceneTransitionEnded:Fixture Fade"]),
                "transition events lost or changed, or one without a text name was passed on");
            await desk.Dispatch("undo").WaitAsync(stop);
            Check(level == -6 && writes == 2, "production dispatcher/undo did not complete its round trip");
            var mixReply = new TaskCompletionSource<JsonObject>(TaskCreationOptions.RunContinuationsAsynchronously);
            obs.CustomEvent += data => { if ((string?)data["namespace"] == MixProtocolServer.Scope && (string?)data["op"] == "reply") mixReply.TrySetResult(data); };
            await using var mixProtocol = new MixProtocolServer(obs, desk);
            try { await obs.Call("GetReplayBufferStatus"); throw new InvalidOperationException("Refused request was accepted."); }
            catch (ObsError e) when (e.Code == 604) { }
            var observedMixReply = await mixReply.Task.WaitAsync(stop);
            Check((string?)observedMixReply["provider"]?["id"] == MixProtocolServer.DefaultProviderId &&
                (string?)observedMixReply["provider"]?["name"] == "Fadester Companion" &&
                !string.IsNullOrWhiteSpace((string?)observedMixReply["provider"]?["version"]),
                "MixProtocolServer broadcast reply did not carry provider identity");
            var pending = obs.Call("GetStudioModeEnabled");
            var closing = obs.Call("GetStreamStatus");
            foreach (var request in new[] { pending, closing })
            {
                try { await request.WaitAsync(stop); throw new InvalidOperationException("Disconnected pending request succeeded."); }
                catch (IOException) { }
            }
            await obs.Disconnected.WaitAsync(stop);
            await server.WaitAsync(stop);
        }
        finally
        {
            Environment.SetEnvironmentVariable("FADESTER_OBS_PASSWORD", previous);
            deadline.Cancel();
            listener.Stop();
            try { await server; }
            catch (OperationCanceledException) when (deadline.IsCancellationRequested) { }
        }
        await PresenceKeepsConnectionAsync();
    }

    /**
     * Presence over the production connection (ObsConnection.CallKeepingConnection and PresenceSender.For): a hello
     * Midi Fadester never answers is given up after its own wait and the connection stays open, a late answer to it is
     * dropped without disturbing the next request's, obs-websocket's 600 comes back as an ObsError, and a sender made
     * by For leaves the connection open past Call's own 5 s timeout (which would have closed it), and a 600 that comes
     * back over the socket a moment after its hello pauses that sender for the minute.
     */
    public static async Task PresenceKeepsConnectionAsync()
    {
        using var deadline = new CancellationTokenSource(TimeSpan.FromSeconds(40));
        var stop = deadline.Token;
        using var listener = new TcpListener(IPAddress.Loopback, 0);
        listener.Start();
        int port = ((IPEndPoint)listener.LocalEndpoint).Port;
        string password = Convert.ToBase64String(RandomNumberGenerator.GetBytes(32));
        string salt = Convert.ToBase64String(RandomNumberGenerator.GetBytes(16));
        string challenge = Convert.ToBase64String(RandomNumberGenerator.GetBytes(16));
        var hellos = new List<JsonObject>();
        int Hellos() { lock (hellos) return hellos.Count; }
        var server = Task.Run(async () =>
        {
            using var tcp = await listener.AcceptTcpClientAsync(stop);
            using var stream = tcp.GetStream();
            using var socket = await Upgrade(stream, stop);
            await Send(socket, new() { ["op"] = 0, ["d"] = new JsonObject { ["rpcVersion"] = 1,
                ["authentication"] = new JsonObject { ["salt"] = salt, ["challenge"] = challenge } } }, stop);
            var identify = await Receive(socket, stop);
            Check((string?)identify["d"]?["authentication"] == Hash(Hash(password + salt) + challenge), "presence fixture: authentication proof differs");
            await Send(socket, new() { ["op"] = 2, ["d"] = new JsonObject { ["negotiatedRpcVersion"] = 1 } }, stop);
            JsonObject? held = null;
            while (true)
            {
                var request = Request(await Receive(socket, stop));
                switch ((string?)request["requestType"])
                {
                    case "CallVendorRequest":
                        int n;
                        lock (hellos) { hellos.Add(request["requestData"]!.DeepClone().AsObject()); n = hellos.Count; }
                        if (n == 1) held = request; // answered late, after the caller gave up
                        else if (n == 2) await Reply(socket, request, new(), stop, code: 600); // Midi Fadester missing
                        else if (n == 4) { await Task.Delay(50, stop); await Reply(socket, request, new(), stop, code: 600); } // a moment later
                        // Every other one: never answered, as a Midi Fadester holding its engine lock would.
                        break;
                    case "GetVersion":
                        // The late answer to the first hello comes first: it must find nothing waiting.
                        if (held is not null) { await Reply(socket, held, new() { ["ok"] = true }, stop); held = null; }
                        await Reply(socket, request, new() { ["obsVersion"] = "fixture-33" }, stop);
                        break;
                    case "GetStreamStatus":
                        await socket.CloseOutputAsync(WebSocketCloseStatus.NormalClosure, "Fixture complete", stop);
                        return;
                    default: throw new InvalidOperationException("Unexpected presence fixture request: " + request["requestType"]);
                }
            }
        }, stop);

        string? previous = Environment.GetEnvironmentVariable("FADESTER_OBS_PASSWORD");
        Environment.SetEnvironmentVariable("FADESTER_OBS_PASSWORD", password);
        try
        {
            var cfg = new BridgeConfig { Host = "127.0.0.1", Port = port };
            using var obs = await ObsConnection.Connect(cfg, stop);
            var hello = PresenceSender.Request("1.5.2");
            var started = System.Diagnostics.Stopwatch.StartNew();
            try
            {
                await obs.CallKeepingConnection("CallVendorRequest", hello, 300).WaitAsync(stop);
                throw new InvalidOperationException("An unanswered hello succeeded.");
            }
            catch (IOException) { }
            Check(started.ElapsedMilliseconds < 3000, "the unanswered hello was not given up after its own wait");
            Check(!obs.Disconnected.IsCompleted, "an unanswered hello closed the connection");
            lock (hellos) Check(hellos.Count == 1 && hellos[0].ToJsonString() == hello.ToJsonString(), "the hello did not reach OBS as the contract names it");
            Check((string?)(await obs.Call("GetVersion").WaitAsync(stop))["obsVersion"] == "fixture-33", "a late answer to a given-up hello disturbed the next request");
            try
            {
                await obs.CallKeepingConnection("CallVendorRequest", hello, 2000).WaitAsync(stop);
                throw new InvalidOperationException("A refused hello succeeded.");
            }
            catch (ObsError e) when (e.Code == 600) { }
            Check(!obs.Disconnected.IsCompleted, "a refused hello closed the connection");

            // A sender as the Companion makes it. Its hellos go unanswered; past ObsConnection.Call's 5 s timeout (which
            // closes the connection) the connection is still open: For uses the call that keeps it.
            using (var sender = PresenceSender.For(obs, new ObsTraffic(), answerWaitMs: 250))
            {
                sender.Start();
                var wait = System.Diagnostics.Stopwatch.StartNew();
                while (Hellos() < 3) { Check(wait.ElapsedMilliseconds < 4000, "the sender sent no hello"); await Task.Delay(10, stop); }
                await Task.Delay(5600, stop);
                Check(!obs.Disconnected.IsCompleted, "a sender made by For closed the connection over an unanswered hello");
                Check(Hellos() == 4, "the sender's next hello did not come 5 s after the last one, hellos: " + Hellos());
                // That fourth hello was refused (600) 50 ms after it went: no hello for the minute, not one 5 s later.
                await Task.Delay(5600, stop);
                Check(Hellos() == 4, "a refusal over the socket did not pause the sender, hellos: " + Hellos());
                Check(!obs.Disconnected.IsCompleted, "the connection closed");
            }
            Check((string?)(await obs.Call("GetVersion").WaitAsync(stop))["obsVersion"] == "fixture-33", "the next request did not come back after unanswered hellos");
            try { await obs.Call("GetStreamStatus").WaitAsync(stop); } catch (IOException) { }
            await obs.Disconnected.WaitAsync(stop);
            await server.WaitAsync(stop);
        }
        finally
        {
            Environment.SetEnvironmentVariable("FADESTER_OBS_PASSWORD", previous);
            deadline.Cancel();
            listener.Stop();
            try { await server; }
            catch (OperationCanceledException) when (deadline.IsCancellationRequested) { }
        }
        await PresenceStallDuringThrowAsync();
    }

    /** The connection's own stream, as .NET's HTTP stack hands it to the WebSocket: once armed, the next write sends
     *  half its bytes (a frame cut mid-way on the wire) and then stalls, as a socket whose peer has stopped reading
     *  does, until the write is cancelled or the stream is closed. */
    sealed class StallingStream(Stream inner) : Stream
    {
        readonly CancellationTokenSource closed = new();
        public volatile bool Armed;
        public readonly TaskCompletionSource Stalled = new(TaskCreationOptions.RunContinuationsAsynchronously);
        public override bool CanRead => true;
        public override bool CanWrite => true;
        public override bool CanSeek => false;
        public override long Length => throw new NotSupportedException();
        public override long Position { get => throw new NotSupportedException(); set => throw new NotSupportedException(); }
        public override void Flush() => inner.Flush();
        public override Task FlushAsync(CancellationToken token) => inner.FlushAsync(token);
        public override int Read(byte[] buffer, int offset, int count) => inner.Read(buffer, offset, count);
        public override ValueTask<int> ReadAsync(Memory<byte> buffer, CancellationToken token = default) => inner.ReadAsync(buffer, token);
        public override Task<int> ReadAsync(byte[] buffer, int offset, int count, CancellationToken token) => inner.ReadAsync(buffer, offset, count, token);
        public override void Write(byte[] buffer, int offset, int count) => WriteAsync(buffer.AsMemory(offset, count)).AsTask().GetAwaiter().GetResult();
        public override Task WriteAsync(byte[] buffer, int offset, int count, CancellationToken token) => WriteAsync(buffer.AsMemory(offset, count), token).AsTask();
        public override async ValueTask WriteAsync(ReadOnlyMemory<byte> buffer, CancellationToken token = default)
        {
            if (!Armed) { await inner.WriteAsync(buffer, token); return; }
            Armed = false;
            int half = Math.Max(1, buffer.Length / 2);
            await inner.WriteAsync(buffer[..half], token);
            await inner.FlushAsync(token);
            Stalled.TrySetResult();
            using var either = CancellationTokenSource.CreateLinkedTokenSource(token, closed.Token);
            await Task.Delay(Timeout.Infinite, either.Token);
        }
        public override long Seek(long offset, SeekOrigin origin) => throw new NotSupportedException();
        public override void SetLength(long value) => throw new NotSupportedException();
        protected override void Dispose(bool disposing)
        {
            if (disposing) { closed.Cancel(); inner.Dispose(); }
            base.Dispose(disposing);
        }
    }

    /**
     * Presence and a stalled socket during a real T-bar throw, through the Companion's own parts (codexfix review
     * round 1, findings 3 and 4): StudioFader on ObsConnection, PresenceSender.For with ObsTraffic, against a fake OBS
     * that answers as StudioFaderSelfTests.Obs (OBS 33's Program, Preview, cursor and slider) over a real WebSocket.
     *   1. While a manual throw is open no hello is written at all, past PresenceSender's interval and hard wait.
     *   2. The throw's next step stalls mid-frame on the wire: the connection closes by the request's own 5 s bound,
     *      the step is never completed on that connection, and on the next connection the fader's Leave / ResumeAsync
     *      close the throw by the section 6 rule (below half-way: back to Program, released once), with no write of
     *      the lost step replayed.
     *   3. Outside a throw, a hello whose write stalls mid-frame closes the connection within ObsConnection.WriteWaitMs,
     *      and the T-bar step asked for meanwhile fails at once, marked never sent (ObsCall.NotSent), with OBS untouched.
     */
    public static async Task PresenceStallDuringThrowAsync()
    {
        using var deadline = new CancellationTokenSource(TimeSpan.FromSeconds(60));
        var stop = deadline.Token;
        using var listener = new TcpListener(IPAddress.Loopback, 0);
        listener.Start();
        int port = ((IPEndPoint)listener.LocalEndpoint).Port;
        string password = Convert.ToBase64String(RandomNumberGenerator.GetBytes(32));
        string salt = Convert.ToBase64String(RandomNumberGenerator.GetBytes(16));
        string challenge = Convert.ToBase64String(RandomNumberGenerator.GetBytes(16));
        var model = new StudioFaderSelfTests.Obs();
        var gate = new object();
        // What OBS received on each connection, in order: request type, and position / release for SetTBarPosition.
        var seen = new[] { new List<string>(), new List<string>(), new List<string>() };
        int Count(int connection, Func<string, bool> which) { lock (gate) return seen[connection].Count(which); }
        string Seen(int connection) { lock (gate) return string.Join(" ", seen[connection]); }
        static string Describe(JsonObject request) => (string)request["requestType"]! +
            (request["requestData"]?["position"] is JsonNode p ? $"({(double)p}{((bool?)request["requestData"]?["release"] == true ? ",release" : "")})" : "");
        async Task Serve(int connection)
        {
            using var tcp = await listener.AcceptTcpClientAsync(stop);
            using var stream = tcp.GetStream();
            using var socket = await Upgrade(stream, stop);
            await Send(socket, new() { ["op"] = 0, ["d"] = new JsonObject { ["rpcVersion"] = 1,
                ["authentication"] = new JsonObject { ["salt"] = salt, ["challenge"] = challenge } } }, stop);
            var identify = await Receive(socket, stop);
            Check((string?)identify["d"]?["authentication"] == Hash(Hash(password + salt) + challenge), "stall fixture: authentication proof differs");
            await Send(socket, new() { ["op"] = 2, ["d"] = new JsonObject { ["negotiatedRpcVersion"] = 1 } }, stop);
            try
            {
                while (true)
                {
                    var request = Request(await Receive(socket, stop));
                    string type = (string)request["requestType"]!;
                    lock (gate) seen[connection].Add(Describe(request));
                    if (type == "GetStreamStatus") { await socket.CloseOutputAsync(WebSocketCloseStatus.NormalClosure, "Fixture complete", stop); return; }
                    if (type == "CallVendorRequest") { await Reply(socket, request, new() { ["ok"] = true }, stop); continue; }
                    JsonObject data; int code = 100;
                    try { lock (gate) data = model.Call(type, request["requestData"] as JsonObject).Result; }
                    catch (Exception e) { data = new(); code = (e.InnerException ?? e) is ObsError refused ? refused.Code : 500; }
                    await Reply(socket, request, data, stop, code);
                }
            }
            // A stalled connection ends with a frame cut short and the socket aborted: that is the point.
            catch (Exception e) when (e is WebSocketException or IOException or InvalidOperationException or System.Text.Json.JsonException) { }
        }
        var server = Task.Run(async () => { for (int c = 0; c < 3; c++) await Serve(c); }, stop);

        string? previous = Environment.GetEnvironmentVariable("FADESTER_OBS_PASSWORD");
        Environment.SetEnvironmentVariable("FADESTER_OBS_PASSWORD", password);
        StallingStream? wire = null;
        try
        {
            var cfg = new BridgeConfig { Host = "127.0.0.1", Port = port };
            using var handler = new SocketsHttpHandler
            {
                ConnectCallback = async (context, token) =>
                {
                    var tcp = new Socket(SocketType.Stream, ProtocolType.Tcp) { NoDelay = true };
                    try { await tcp.ConnectAsync(context.DnsEndPoint, token); }
                    catch { tcp.Dispose(); throw; }
                    return wire = new StallingStream(new NetworkStream(tcp, ownsSocket: true));
                }
            };
            using var invoker = new HttpMessageInvoker(handler);
            Task NativeMove(double from, double to) { lock (gate) return model.NativeMove(from, to); }
            static bool Hello(string line) => line == "CallVendorRequest";

            // 1 and 2: connection 0, the Companion's parts as Program.cs puts them together.
            StudioFader.Memory carried;
            using (var obs = await ObsConnection.Connect(cfg, stop, invoker: invoker))
            {
                var traffic = new ObsTraffic();
                var fader = new StudioFader(traffic.Wrap(obs.Call), 0.4, traffic.Wrap(NativeMove));
                traffic.IsThrowOpen = () => fader.ThrowOpen;
                using var presence = PresenceSender.For(obs, traffic, answerWaitMs: 250);
                presence.Start();
                var clock = System.Diagnostics.Stopwatch.StartNew();
                while (Count(0, Hello) < 1) { Check(clock.ElapsedMilliseconds < 4000, "the sender sent no first hello"); await Task.Delay(10, stop); }
                await fader.DispatchAsync("fader.forward").WaitAsync(stop);
                Check(fader.ThrowOpen && fader.Position == 0.4 && model.Slider == 0.4, $"a throw is open at 0.4 (fader {fader.Position}, slider {model.Slider})");
                // Past the next hello's due moment and its hard wait: nothing, while the throw stays open.
                await Task.Delay(PresenceSender.IntervalMs + PresenceSender.HardWaitMs + 500, stop);
                Check(Count(0, Hello) == 1, "a hello was written during an open T-bar throw: " + Seen(0));
                int before;
                lock (gate) before = seen[0].Count;
                wire!.Armed = true;
                clock.Restart();
                try { await fader.DispatchAsync("fader.forward").WaitAsync(stop); throw new InvalidOperationException("A T-bar step went through a stalled socket."); }
                catch (Exception e) when (e is IOException or InvalidOperationException && !e.Message.StartsWith("A T-bar step")) { }
                await wire.Stalled.Task.WaitAsync(stop);
                await obs.Disconnected.WaitAsync(TimeSpan.FromSeconds(7), stop);
                Check(clock.ElapsedMilliseconds < 7000, $"the stalled step was not given up by its own bound: {clock.ElapsedMilliseconds} ms");
                Check(Count(0, Hello) == 1, "a hello was written during the throw's stall: " + Seen(0));
                lock (gate) Check(seen[0].Count == before, "the stalled step reached OBS whole on the dropped connection: " + Seen(0));
                carried = fader.Leave();
            }
            // The step moved nothing: OBS still holds the throw where the connection left it.
            Check(model.Slider == 0.4 && model.Program == "b" && model.Commits == 0, $"the lost step changed OBS (slider {model.Slider}, Program {model.Program})");

            // 2: connection 1, the next connection's fader from the last one's memory.
            using (var again = await ObsConnection.Connect(cfg, stop))
            {
                var fader = new StudioFader(again.Call, 0.4, NativeMove, carried);
                string said = await fader.ResumeAsync().WaitAsync(stop);
                // The lost step leaves the sweep as a held one (the fader lost track of it), which ResumeAsync closes by
                // the one rule without a line; a carried live sweep would say "back to Program".
                Check(carried.Held != null || carried.Sweep != null, "the dropped connection's fader carried no throw to close");
                Check(said == "" || said.Contains("back to Program"), "the reconnect said: " + said);
                Check(fader.Position == 0 && !fader.ThrowOpen && model.Program == "a" && model.Slider == 0 && model.Cursor == 0 && model.Commits == 0 && model.Releases == 1,
                    $"the reconnect close-out (section 6, below half-way): Program {model.Program}, slider {model.Slider}, cursor {model.Cursor}, releases {model.Releases}");
                string writes;
                lock (gate) writes = string.Join(" ", seen[1].Where(line => !line.StartsWith("Get")));
                Check(writes == "SetTBarPosition(0,release)", "the next connection wrote more than the close-out (a replayed write?): " + writes);
                try { await again.Call("GetStreamStatus").WaitAsync(stop); } catch (IOException) { }
                await again.Disconnected.WaitAsync(stop);
            }

            // 3: connection 2, a hello that stalls outside a throw.
            using (var obs = await ObsConnection.Connect(cfg, stop, invoker: invoker))
            {
                var traffic = new ObsTraffic();
                var fader = new StudioFader(traffic.Wrap(obs.Call), 0.4, traffic.Wrap(NativeMove));
                traffic.IsThrowOpen = () => fader.ThrowOpen;
                using var presence = PresenceSender.For(obs, traffic, answerWaitMs: 250);
                wire!.Armed = true;
                presence.Start(); // the first hello at once, and it stalls
                await wire.Stalled.Task.WaitAsync(stop);
                var clock = System.Diagnostics.Stopwatch.StartNew();
                try { await fader.DispatchAsync("fader.forward").WaitAsync(stop); throw new InvalidOperationException("A T-bar step went through a stalled socket."); }
                catch (IOException e) { Check(ObsCall.WasNotSent(e), "the step held up by a stalled hello was not marked never sent: " + e.Message); }
                long stepMs = clock.ElapsedMilliseconds;
                Check(obs.Disconnected.IsCompleted, "a stalled hello's write left the connection open outside a throw");
                Check(stepMs < ObsConnection.WriteWaitMs + 1500 && stepMs < 5000,
                    $"the T-bar step waited behind the stalled hello for {stepMs} ms (its own timeout is 5 s; the hello's write bound is {ObsConnection.WriteWaitMs} ms)");
                Check(Seen(2) == "", "OBS got something on the stalled connection: " + Seen(2));
                Check(model.Slider == 0 && model.Program == "a" && model.Releases == 1, "a step held up by a stalled hello changed OBS");
            }
            listener.Stop();
            await server.WaitAsync(stop);
        }
        finally
        {
            Environment.SetEnvironmentVariable("FADESTER_OBS_PASSWORD", previous);
            deadline.Cancel();
            listener.Stop();
            try { await server; }
            catch (Exception) when (deadline.IsCancellationRequested) { }
        }
        await VendorTbarTransportAsync();
    }

    /**
     * Midi Fadester's T-bar requests over the production connection (VendorTBar.Over, ObsConnection.CallKeepingConnection with
     * no hold; the T-bar design v7, section 6, checklist K1), against a loopback fake that answers CallVendorRequest as Midi
     * Fadester would: the fence answered; a move never answered is uncertain after its own 700 ms and the connection is kept;
     * with the send lock held by a stalled write, a move is refused at once (never sent); a move whose own write stalls is
     * uncertain and the connection is closed after the write's 1000 ms.
     */
    public static async Task VendorTbarTransportAsync()
    {
        using var deadline = new CancellationTokenSource(TimeSpan.FromSeconds(40));
        var stop = deadline.Token;
        using var listener = new TcpListener(IPAddress.Loopback, 0);
        listener.Start();
        int port = ((IPEndPoint)listener.LocalEndpoint).Port;
        string password = Convert.ToBase64String(RandomNumberGenerator.GetBytes(32));
        string salt = Convert.ToBase64String(RandomNumberGenerator.GetBytes(16));
        string challenge = Convert.ToBase64String(RandomNumberGenerator.GetBytes(16));
        var gate = new object();
        var seen = new List<string>();
        async Task Serve()
        {
            using var tcp = await listener.AcceptTcpClientAsync(stop);
            using var stream = tcp.GetStream();
            using var socket = await Upgrade(stream, stop);
            await Send(socket, new() { ["op"] = 0, ["d"] = new JsonObject { ["rpcVersion"] = 1,
                ["authentication"] = new JsonObject { ["salt"] = salt, ["challenge"] = challenge } } }, stop);
            var identify = await Receive(socket, stop);
            Check((string?)identify["d"]?["authentication"] == Hash(Hash(password + salt) + challenge), "vendor fixture: authentication proof differs");
            await Send(socket, new() { ["op"] = 2, ["d"] = new JsonObject { ["negotiatedRpcVersion"] = 1 } }, stop);
            try
            {
                while (true)
                {
                    var request = Request(await Receive(socket, stop));
                    Check((string?)request["requestType"] == "CallVendorRequest" && (string?)request["requestData"]?["vendorName"] == VendorTBar.VendorName, "vendor fixture: a CallVendorRequest to midi-fadester");
                    string type = (string)request["requestData"]!["requestType"]!;
                    lock (gate) seen.Add(type);
                    if (type == "tbar_read")
                        await Reply(socket, request, new() { ["vendorName"] = VendorTBar.VendorName, ["requestType"] = type, ["responseData"] = new JsonObject
                            { ["ok"] = true, ["epoch"] = 3, ["throw"] = "", ["active"] = false, ["cursor"] = 0.0, ["tick"] = 0, ["max"] = 1023 } }, stop);
                    // A move or a hello: never answered, as a Midi Fadester whose job never ended.
                }
            }
            catch (Exception e) when (e is WebSocketException or IOException or InvalidOperationException or System.Text.Json.JsonException or OperationCanceledException) { }
        }
        var server = Task.Run(async () => { for (int c = 0; c < 2; c++) await Serve(); }, stop);
        string? previous = Environment.GetEnvironmentVariable("FADESTER_OBS_PASSWORD");
        Environment.SetEnvironmentVariable("FADESTER_OBS_PASSWORD", password);
        StallingStream? wire = null;
        try
        {
            var cfg = new BridgeConfig { Host = "127.0.0.1", Port = port };
            using var handler = new SocketsHttpHandler
            {
                ConnectCallback = async (context, token) =>
                {
                    var tcp = new Socket(SocketType.Stream, ProtocolType.Tcp) { NoDelay = true };
                    try { await tcp.ConnectAsync(context.DnsEndPoint, token); }
                    catch { tcp.Dispose(); throw; }
                    return wire = new StallingStream(new NetworkStream(tcp, ownsSocket: true));
                }
            };
            using var invoker = new HttpMessageInvoker(handler);
            using (var obs = await ObsConnection.Connect(cfg, stop, invoker: invoker))
            {
                var vendor = VendorTBar.Over(obs);
                Check(await vendor.FenceAsync().WaitAsync(stop) && vendor.Epoch == 3, "K1: the fence is answered and its epoch kept");
                // No answer: uncertain after the move's own wait, the connection kept.
                var clock = System.Diagnostics.Stopwatch.StartNew();
                try { await vendor.Backend().Move("throw-1", 0, 51).WaitAsync(stop); Check(false, "an unanswered move succeeded"); }
                catch (TbarUncertain) { }
                Check(clock.ElapsedMilliseconds is >= VendorTBar.MoveWaitMs - 50 and < 3000 && vendor.Uncertain && !obs.Disconnected.IsCompleted,
                    $"K1: no answer: uncertain after {clock.ElapsedMilliseconds} ms, the connection kept");
                // The send lock held by a stalled write (a hello, as presence sends it): the move is refused, never sent. The
                // write is held open (as during a manual throw), so it is never cut short by WriteWaitMs here: the checks
                // below have all the time they need, however slow the runner (agy review 2 of PR #92).
                wire!.Armed = true;
                var stalled = obs.CallKeepingConnection("CallVendorRequest", PresenceSender.Request("1.6.0"), VendorTBar.HelloWaitMs, holdOpen: () => true);
                await wire.Stalled.Task.WaitAsync(stop);
                var other = VendorTBar.Over(obs);
                clock.Restart();
                try { await other.Backend().Move("throw-2", 0, 51).WaitAsync(stop); Check(false, "a move went past a held send lock"); }
                catch (TbarRefusal) { }
                Check(clock.ElapsedMilliseconds < ObsConnection.WriteWaitMs && !other.Uncertain, $"K1: send lock busy: a refusal in {clock.ElapsedMilliseconds} ms, not uncertain");
                // Closed while a call still waits for the send lock: never sent, and said so (ObsCall.NotSent).
                // The stalled write still holds the lock (held open, so never closed by its bound), so this call waits for it.
                Check(!obs.Disconnected.IsCompleted, "the connection is still open before the close (precondition)");
                var waiting = obs.CallKeepingConnection("CallVendorRequest", PresenceSender.Request("1.6.0"), VendorTBar.HelloWaitMs, holdOpen: null);
                // Let it reach the lock and wait there (well inside SendWaitMs).
                await Task.Delay(50, stop);
                Check(!waiting.IsCompleted && !obs.Disconnected.IsCompleted, "the call waits for the send lock when the close comes (precondition)");
                obs.Dispose();
                try { await waiting.WaitAsync(stop); Check(false, "a call waiting for the send lock went out after a close"); }
                catch (IOException e) { Check(ObsCall.WasNotSent(e), "closed while waiting for the send lock: not sent (" + e.Message + ")"); }
                try { await stalled.WaitAsync(stop); } catch (Exception) when (!stop.IsCancellationRequested) { }
                await obs.Disconnected.WaitAsync(TimeSpan.FromSeconds(3), stop);
            }
            using (var obs = await ObsConnection.Connect(cfg, stop, invoker: invoker))
            {
                var vendor = VendorTBar.Over(obs);
                Check(await vendor.FenceAsync().WaitAsync(stop), "fence");
                // The move's own write stalls: the connection is closed after the write's bound, and the move is uncertain.
                wire!.Armed = true;
                var clock = System.Diagnostics.Stopwatch.StartNew();
                try { await vendor.Backend().Move("throw-3", 0, 51).WaitAsync(stop); Check(false, "a stalled move succeeded"); }
                catch (TbarUncertain) { }
                Check(obs.Disconnected.IsCompleted && vendor.Uncertain && clock.ElapsedMilliseconds < ObsConnection.WriteWaitMs + 2000,
                    $"K1: a stuck write: the connection closed, the move uncertain ({clock.ElapsedMilliseconds} ms)");
            }
            lock (gate) Check(seen.Count(t => t == "tbar_move") >= 1 && !seen.Contains("SetTBarPosition"), "K1: what reached the fixture: " + string.Join(",", seen));
            listener.Stop();
        }
        finally
        {
            Environment.SetEnvironmentVariable("FADESTER_OBS_PASSWORD", previous);
            deadline.Cancel();
            listener.Stop();
            try { await server; }
            catch (Exception) when (deadline.IsCancellationRequested) { }
        }
    }
}
