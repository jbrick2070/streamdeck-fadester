// SPDX-License-Identifier: GPL-2.0-or-later
using System.Text.Json;
using System.Text.Json.Nodes;
using System.Text.Json.Serialization;

namespace Fadester.TourBox;

internal sealed class BridgeConfig
{
    public string Host { get; set; } = "127.0.0.1";
    public int Port { get; set; } = 4455;
    public string MusicInput { get; set; } = "";
    public string ContentInput { get; set; } = "";
    public string MicInput { get; set; } = "";
    public string MediaInput { get; set; } = "";
    public string OverlayScene { get; set; } = "";
    public string OverlaySource { get; set; } = "";
    public string[] Anchors { get; set; } = ["", "", "", ""];
    public double VolumeStepDb { get; set; } = 1.0;
    public double DuckDb { get; set; } = -12.0;
    public double FaderStep { get; set; } = 0.05;
    public int TransitionStepMs { get; set; } = 50;
    public bool MixEnabled { get; set; }
    public double MixStepDb { get; set; } = 3;
    public int MixFadeMs { get; set; } = 600;
    /** VJster: the link the Chrome extension and the /obs Browser Source page connect to (docs/vjster R-LNK-1..2); off leaves the port alone. */
    public bool VjsterEnabled { get; set; } = true;
    public int VjsterPort { get; set; } = VjsterLink.DefaultPort;
    /** Empty lets any VJster extension connect; otherwise only this 32-letter id (the extension's options page shows it). */
    public string VjsterExtensionId { get; set; } = "";
    /** The OBS Browser Source page token (32 lowercase hex digits); empty refuses every token connection. */
    public string VjsterObsToken { get; set; } = "";
    /** Which VJster target receives video controls: browser, obs, or both. */
    public string VjsterTarget { get; set; } = "both";
    /** The two VJ layers: a scene item each, by scene and source name. Layer 2 is the one opacity rides. */
    public string Layer1Scene { get; set; } = "";
    public string Layer1Source { get; set; } = "";
    public string Layer2Scene { get; set; } = "";
    public string Layer2Source { get; set; } = "";
    public double OpacityStep { get; set; } = 0.05;
    /** A game controller read through XInput (docs/gamepad/DESIGN.md): off by default. */
    public bool GamepadEnabled { get; set; }
    /** Changes to the controller's default map: control name to action id; "" leaves a control free. */
    public Dictionary<string, string> GamepadMap { get; set; } = new();
    /** Easy mode: take, cut and other actions that change the live picture need a short hold on the controller. On by default. */
    public bool GamepadEasy { get; set; } = true;
    /** The controller's speed presets (vjster.speed.fast / vjster.speed.slow), one of YouTube's own rates. */
    public double GamepadFastSpeed { get; set; } = 2.0;
    public double GamepadSlowSpeed { get; set; } = 0.5;
    /** Quantized, operator-armed Take (P1-4): 0 = OBS's transition duration, or 1/2/4/8/16 beats; start now, next_beat, or next_bar. */
    public int TakeBeats { get; set; }
    public string TakeQuantize { get; set; } = "now";
    public int TakeFallbackMs { get; set; } = 500;
    public static readonly int[] ValidTakeBeats = [0, 1, 2, 4, 8, 16];
    public static readonly double[] PresetSpeeds = [0.25, 0.5, 0.75, 1.25, 1.5, 1.75, 2.0];
    [JsonIgnore] public string MixStateDirectory { get; set; } = Path.Combine(Path.GetDirectoryName(DefaultPath)!, "mix-state");
    public static readonly JsonSerializerOptions Options = new() { PropertyNamingPolicy = JsonNamingPolicy.CamelCase, WriteIndented = true };
    public static string DefaultPath => Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "FadesterTourBox", "config.json");

    /**
     * Takes the settings a running bridge reads at each action from a freshly loaded config (the panel's Save sends
     * "reload", hand test 2026-11-17: a saved layer did nothing until Stop and Start). Restarting instead would let go of a
     * T-bar fade part-way. Ports, VJster, the game controller (and its speed presets), the mixer mode and the fader step are set up at start and
     * keep their values until the controls restart.
     */
    public void ApplyLive(BridgeConfig next)
    {
        MusicInput = next.MusicInput; ContentInput = next.ContentInput; MicInput = next.MicInput; MediaInput = next.MediaInput;
        OverlayScene = next.OverlayScene; OverlaySource = next.OverlaySource; Anchors = next.Anchors;
        VolumeStepDb = next.VolumeStepDb; DuckDb = next.DuckDb; TransitionStepMs = next.TransitionStepMs;
        MixStepDb = next.MixStepDb; MixFadeMs = next.MixFadeMs;
        Layer1Scene = next.Layer1Scene; Layer1Source = next.Layer1Source; Layer2Scene = next.Layer2Scene; Layer2Source = next.Layer2Source;
        OpacityStep = next.OpacityStep; // the game controller's speed presets are copied at start, so they wait for a restart
        TakeBeats = next.TakeBeats; TakeQuantize = next.TakeQuantize; TakeFallbackMs = next.TakeFallbackMs;
    }

    /** This computer, exactly as the Stream Deck plugin's isLoopbackObsHost decides: localhost, ::1 or [::1], or any of
     *  127.0.0.0/8 as four plain dotted parts, ignoring case and surrounding spaces. Nothing else, so the bridge never
     *  signs in to an OBS on another computer. */
    public static bool IsLoopbackHost(string? host)
    {
        string h = (host ?? "").Trim().ToLowerInvariant();
        return h is "localhost" or "::1" or "[::1]" || System.Text.RegularExpressions.Regex.IsMatch(h,
            @"^127\.(25[0-5]|2[0-4][0-9]|1[0-9][0-9]|[1-9]?[0-9])\.(25[0-5]|2[0-4][0-9]|1[0-9][0-9]|[1-9]?[0-9])\.(25[0-5]|2[0-4][0-9]|1[0-9][0-9]|[1-9]?[0-9])\z");
    }

    public static BridgeConfig Load(string path)
    {
        var config = File.Exists(path) ? JsonSerializer.Deserialize<BridgeConfig>(File.ReadAllText(path), Options)
            ?? throw new InvalidDataException("Empty bridge configuration.") : new();
        // Kept without surrounding spaces, so the connection uses the same host the check accepted.
        config.Host = (config.Host ?? "").Trim();
        if (!IsLoopbackHost(config.Host) || config.Port is <= 0 or > 65535)
            throw new InvalidDataException("Choose a loopback OBS host and port 1–65535.");
        if (config.Anchors?.Length != 4 || config.VolumeStepDb is <= 0 or > 12 || config.DuckDb is < -100 or > 0 ||
            config.FaderStep is <= 0 or > 1 || config.TransitionStepMs is < 1 or > 5000)
            throw new InvalidDataException("Invalid anchors, volume step (0–12 dB), duck level (−100–0 dB), fader step (0–1), or transition step (1–5000 ms).");
        if (!double.IsFinite(config.MixStepDb) || config.MixStepDb is <= 0 or > 12 || config.MixFadeMs is < 0 or > 10000)
            throw new InvalidDataException("Mix steps must be above 0 and at most 12 dB, and mix fade duration must be 0–10000 ms.");
        if (config.VjsterPort is < 1024 or > 65535 || !double.IsFinite(config.OpacityStep) || config.OpacityStep is < 0.01 or > 0.5)
            throw new InvalidDataException("The VJster port must be 1024–65535 and the opacity step 0.01–0.5.");
        config.VjsterExtensionId = (config.VjsterExtensionId ?? "").Trim().ToLowerInvariant();
        if (config.VjsterExtensionId.Length > 0 && !System.Text.RegularExpressions.Regex.IsMatch(config.VjsterExtensionId, @"^[a-p]{32}\z"))
            throw new InvalidDataException("The VJster extension id is 32 letters a to p, as the extension's options page shows it.");
        config.VjsterObsToken = (config.VjsterObsToken ?? "").Trim().ToLowerInvariant();
        if (config.VjsterObsToken.Length > 0 && !System.Text.RegularExpressions.Regex.IsMatch(config.VjsterObsToken, @"^[0-9a-f]{32}\z"))
            throw new InvalidDataException("The VJster OBS page token must be 32 lowercase hex digits (0–9, a–f).");
        config.VjsterTarget = string.IsNullOrWhiteSpace(config.VjsterTarget) ? "both" : config.VjsterTarget.Trim().ToLowerInvariant();
        if (config.VjsterTarget is not ("browser" or "obs" or "both"))
            throw new InvalidDataException("The VJster target must be browser, obs, or both.");
        foreach (var layer in new[] { config.Layer1Scene, config.Layer1Source, config.Layer2Scene, config.Layer2Source }) if (layer == null) throw new InvalidDataException("Layer assignments must be text.");
        config.GamepadMap ??= new();
        if (!PresetSpeeds.Contains(config.GamepadFastSpeed) || !PresetSpeeds.Contains(config.GamepadSlowSpeed))
            throw new InvalidDataException("The controller's speed presets must each be one of " + string.Join(", ", PresetSpeeds.Select(r => r.ToString(System.Globalization.CultureInfo.InvariantCulture))) + ".");
        config.TakeQuantize = string.IsNullOrWhiteSpace(config.TakeQuantize) ? "now" : config.TakeQuantize.Trim().ToLowerInvariant();
        if (!ValidTakeBeats.Contains(config.TakeBeats) || config.TakeQuantize is not ("now" or "next_beat" or "next_bar") || config.TakeFallbackMs is < 50 or > 20000)
            throw new InvalidDataException("takeBeats must be 0, 1, 2, 4, 8, or 16; takeQuantize must be now, next_beat, or next_bar; takeFallbackMs must be 50–20000.");
        if (config.GamepadEnabled) PadControls.Build(config.GamepadMap); // refuses an unknown control or action now, not at the first press
        config.MixStateDirectory = Path.Combine(Path.GetDirectoryName(Path.GetFullPath(path))!, "mix-state");
        return config;
    }

    /** Stable per-install UUID in MixStateDirectory so restarting Companion keeps one provider.id across restarts. */
    public static string ResolveProviderId(string? stateDirectory)
    {
        if (!string.IsNullOrWhiteSpace(stateDirectory))
        {
            try
            {
                Directory.CreateDirectory(stateDirectory);
                string file = Path.Combine(stateDirectory, "provider-id");
                if (File.Exists(file) && Guid.TryParse(File.ReadAllText(file).Trim(), out var existing) && existing != Guid.Empty)
                    return existing.ToString("D");
                string created = Guid.NewGuid().ToString("D");
                string tmp = file + ".tmp-" + Environment.ProcessId;
                File.WriteAllText(tmp, created);
                File.Move(tmp, file, overwrite: true);
                return created;
            }
            catch (Exception ex) when (ex is IOException or UnauthorizedAccessException or ArgumentException or NotSupportedException) { }
        }
        return MixProtocolServer.DefaultProviderId;
    }

    /** Only `--listen` hosts the VJster link; a catalog read or mix-only run has no use for its port. */
    public void CheckPorts()
    {
        if (VjsterEnabled && VjsterPort == Port)
            throw new InvalidDataException($"The OBS port and the VJster port cannot both be {Port}. The OBS port is usually 4455.");
    }

    public string Password()
    {
        var supplied = Environment.GetEnvironmentVariable("FADESTER_OBS_PASSWORD");
        if (!string.IsNullOrEmpty(supplied)) return supplied;
        var path = ObsWebsocketConfigPath();
        return SavedPassword(File.Exists(path) ? File.ReadAllText(path) : null, Port);
    }

    /** OBS's local `plugin_config/obs-websocket/config.json` path on Windows (`%APPDATA%`) and macOS (`~/Library/Application Support`). */
    internal static string ObsWebsocketConfigPath(bool? isMacOS = null, string? appData = null, string? userProfile = null)
    {
        if (isMacOS ?? OperatingSystem.IsMacOS())
        {
            string home = userProfile ?? Environment.GetFolderPath(Environment.SpecialFolder.UserProfile);
            return Path.Combine(home, "Library", "Application Support", "obs-studio", "plugin_config", "obs-websocket", "config.json");
        }
        string roaming = appData ?? Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData);
        return Path.Combine(roaming, "obs-studio", "plugin_config", "obs-websocket", "config.json");
    }

    /** OBS's saved password from its obs-websocket settings, when they are for this port; otherwise what to fix. */
    internal static string SavedPassword(string? obsSettings, int port, bool requireEnabledAndAuth = false)
    {
        JsonObject? local = null;
        try { if (obsSettings != null) local = JsonNode.Parse(obsSettings) as JsonObject; }
        catch (JsonException) { } // half-written or hand-edited: ask for the password rather than show a parser error
        if (requireEnabledAndAuth)
        {
            if ((int?)local?["server_port"] != port || (bool?)local?["server_enabled"] != true ||
                (bool?)local?["auth_required"] != true || local?["server_password"] is not JsonValue strictPw ||
                !strictPw.TryGetValue<string>(out var strictSaved) || strictSaved.Length == 0)
                throw new InvalidOperationException("Local OBS must be enabled, authenticated, and match the configured loopback port.");
            return strictSaved;
        }
        if (local?["server_port"] is JsonValue portValue && portValue.TryGetValue<int>(out var obsPort) && obsPort > 0)
        {
            if (obsPort != port) throw new InvalidOperationException($"OBS on this PC uses port {obsPort}, but the OBS port in Setup is {port}. Set it to {obsPort}, or for another OBS enter that OBS's password in Setup.");
            if (local["server_password"] is JsonValue passwordValue && passwordValue.TryGetValue<string>(out var saved) && saved.Length > 0) return saved;
        }
        throw ObsSetupException.NoPassword();
    }
}
