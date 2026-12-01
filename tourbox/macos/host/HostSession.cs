// SPDX-License-Identifier: GPL-2.0-or-later
using System.Text.Json.Nodes;

namespace Fadester.TourBox;

/// One connection, one native helper, no fallback and no write during cleanup.
internal sealed class HostSession
{
    readonly CommandIngress ingress;
    readonly int generation;
    readonly Func<string, JsonObject?, Task<JsonObject>> rpc;
    readonly Func<double, double, Task> native;
    readonly Func<bool> connected;
    readonly CancellationToken stop;
    readonly bool readOnly;
    readonly Func<Task<int>>? nativeRead;
    readonly VjsterDesk? vjster;
    /** Midi Fadester's T-bar backend (the T-bar design v7, section 6) through this session's own checks, or null. */
    readonly TbarBackend? tbar;
    static readonly HashSet<string> StatusActions = ["preview.status", "fader.status", "recording.status", "mix.status", "vjster.status", "host.native.status"];
    readonly AsyncLocal<DispatchPermit?> active = new();
    internal DeskActions Desk { get; }
    internal HostSession(BridgeConfig config, CommandIngress ingress, int generation,
        Func<string, JsonObject?, Task<JsonObject>> rpc, Func<double, double, Task> native,
        Func<bool> connected, CancellationToken stop, bool readOnly = false, Func<Task<int>>? nativeRead = null,
        VjsterDesk? vjster = null, Action<int, string, string>? onPick = null, DeskActions.Memory? resume = null,
        TbarBackend? tbar = null, string obsIdentity = "", Func<IReadOnlyCollection<string>>? runningTransitions = null)
    {
        this.ingress = ingress; this.generation = generation; this.rpc = rpc;
        this.native = native ?? throw new ArgumentNullException(nameof(native));
        this.connected = connected; this.stop = stop; this.readOnly = readOnly; this.nativeRead = nativeRead;
        this.vjster = vjster;
        // The backend's read, move and release go through the same checks as an OBS request and a native move: the session
        // current, read-only, and the command's permit (design 6). The OBS version is not asked on that route (StudioFader).
        this.tbar = tbar?.Around(TbarRead, TbarWrite);
        Desk = new DeskActions(config, Call, nativeMove: Move, resume: resume, allowAutoCloseout: false, onPick: onPick,
            tbar: this.tbar, obsIdentity: obsIdentity, runningTransitions: runningTransitions);
    }
    async Task<TbarAnswer> TbarRead(Func<Task<TbarAnswer>> read)
    {
        Current();
        active.Value?.Check(write: false);
        return await read();
    }
    /** A move or release refused here wrote nothing: a refusal, so the fader needs no Cancel (as Move's NativeRefusal). */
    async Task<int> TbarWrite(Func<Task<int>> write)
    {
        try { Current(); }
        catch (Exception e) when (e is IOException or OperationCanceledException) { throw new TbarRefusal("inactive", e.Message); }
        if (readOnly) throw new TbarRefusal("read_only", "Read-only session refuses native slider moves.");
        try { active.Value?.Check(write: true); }
        catch (InvalidOperationException e) { throw new TbarRefusal("expired", e.Message); }
        int at = await write();
        Current();
        return at;
    }
    void Current()
    {
        stop.ThrowIfCancellationRequested();
        if (!connected() || ingress.Generation != generation)
            throw new IOException("OBS session is inactive; command was not replayed.");
    }
    async Task<JsonObject> Call(string request, JsonObject? args)
    {
        Current();
        if (readOnly && !request.StartsWith("Get", StringComparison.Ordinal))
            throw new InvalidOperationException("Read-only session refuses every OBS mutation, including event broadcasts.");
        active.Value?.Check(write: !request.StartsWith("Get", StringComparison.Ordinal));
        return await rpc(request, args);
    }
    async Task Move(double from, double to)
    {
        Current();
        if (readOnly) throw new InvalidOperationException("Read-only session refuses native slider moves.");
        // A post-release equal-value read verifies parking, never writes a reset.
        // An input that expired before native() ran wrote nothing, so StudioFader must not latch needsReset.
        try { active.Value?.Check(write: from != to); }
        catch (InvalidOperationException e) when (from != to) { throw new NativeRefusal(e.Message); }
        await native(from, to);
        Current();
    }
    internal async Task<string> Dispatch(HostCommand command)
    {
        Current(); ingress.Require(command, freshness: true);
        if (readOnly && !StatusActions.Contains(command.Action))
            throw new InvalidOperationException("Read-only session accepts status actions only.");
        if (command.Action == "host.native.status")
        {
            int value;
            // On the Midi Fadester route the slider's tick comes from its read: the native helper is never started there.
            if (nativeRead is null && tbar is { Route: TbarRoute.MidiFadester } backend)
                value = (await backend.Read(false)).Tick ?? throw new InvalidOperationException("Native readback is unavailable.");
            else if (nativeRead is null) throw new InvalidOperationException("Native readback is unavailable.");
            else value = await nativeRead();
            Current();
            return "Native slider: " + value + " / 1023";
        }
        if (command.Action == "bridge.reconnect") throw new InvalidOperationException("Reconnect must be handled by the host.");
        if (VjsterDesk.Actions.Contains(command.Action))
        {
            if (readOnly) return "VJster: disabled in read-only mode.";
            if (vjster is null) throw new InvalidOperationException("VJster is disabled in Setup.");
            var vjPermit = new DispatchPermit(ingress, command);
            vjPermit.Check(write: command.Action != "vjster.status");
            return await vjster.Dispatch(command.Action);
        }
        active.Value = new DispatchPermit(ingress, command);
        try { return await Desk.Dispatch(command.Action); }
        finally { active.Value = null; }
    }
}
