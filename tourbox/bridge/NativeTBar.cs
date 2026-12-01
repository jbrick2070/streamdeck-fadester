// SPDX-License-Identifier: GPL-2.0-or-later
using System.Diagnostics;
using System.Globalization;
using System.Net;
using System.Runtime.InteropServices;

namespace Fadester.TourBox;

// The websocket authenticates the OBS connection; the matching local listener identifies its
// Windows process. Never select a window by title or fall back to whatever app has the focus.
internal sealed class NativeTBar(int port) : IDisposable
{
    private Process? helper, target;
    private readonly SemaphoreSlim serial = new(1);
    // Set by Dispose under `life`: once Dispose has returned, no helper is started and no command is written (the
    // helper's start and each write happen under the same lock, after a look at this flag; Codex review 2 of PR #92).
    private bool disposed;
    private readonly object life = new();

    [DllImport("iphlpapi.dll")]
    private static extern uint GetExtendedTcpTable(IntPtr table, ref int size,
        [MarshalAs(UnmanagedType.Bool)] bool sorted, int family, int tableClass, uint reserved);

    private int ListenerPid()
    {
        var owners = new HashSet<int>();
        foreach (var family in new[] { 2, 23 }) // AF_INET, AF_INET6
        {
            int size = 0;
            const int listenerTable = 3; // TCP_TABLE_OWNER_PID_LISTENER
            var status = GetExtendedTcpTable(IntPtr.Zero, ref size, false, family, listenerTable, 0);
            if (status == 50 && family == 23) continue; // IPv6 unsupported
            if (status != 122 || size < 4) throw new IOException("Couldn't identify the local OBS listener.");
            IntPtr table = Marshal.AllocHGlobal(size);
            try
            {
                int capacity = size;
                status = GetExtendedTcpTable(table, ref size, false, family, listenerTable, 0);
                if (status != 0) throw new IOException("Couldn't read the local OBS listener.");
                bool v6 = family == 23;
                int stride = v6 ? 56 : 24, count = Marshal.ReadInt32(table);
                if (count < 0 || count > (capacity - 4) / stride) throw new InvalidDataException("Invalid TCP listener table.");
                for (int i = 0; i < count; i++)
                {
                    var row = IntPtr.Add(table, 4 + i * stride);
                    int portAt = v6 ? 20 : 8;
                    if ((Marshal.ReadByte(row, portAt) << 8 | Marshal.ReadByte(row, portAt + 1)) != port) continue;
                    var address = new byte[v6 ? 16 : 4];
                    Marshal.Copy(IntPtr.Add(row, v6 ? 0 : 4), address, 0, address.Length);
                    if (address.Any(b => b != 0) && !IPAddress.IsLoopback(new IPAddress(address))) continue;
                    owners.Add(Marshal.ReadInt32(row, v6 ? 52 : 20));
                }
            }
            finally { Marshal.FreeHGlobal(table); }
        }
        if (owners.Count != 1) throw new InvalidOperationException("Could not match the WebSocket port to exactly one local OBS process.");
        return owners.Single();
    }

    private const int AccessDenied = 5; // ERROR_ACCESS_DENIED
    /// <summary>
    /// Windows refuses a normal program any hold on one run as administrator, and UI Automation into its window too, so
    /// the T-bar cannot work in that setup. Nothing was written: a refusal, so no Cancel is needed, and a take falls
    /// back to OBS's own (StudioFader.SlidePlanAsync).
    /// </summary>
    internal const string ElevatedObs = "OBS is running as administrator, so Windows blocks the T-bar. Close OBS and start it normally (or start Fadester Companion as administrator too). Fade, Cut and the other controls still work.";

    private static IOException Lost() => new("Lost the OBS slider connection.");

    private bool IsDisposed()
    {
        lock (life) return disposed;
    }

    // Self-tests only (Program.CheckNativeTBarDisposed): stand-ins for OBS's process and the helper, and a wait in place of
    // the panel's job, so a Dispose can be placed exactly while a request waits or runs. Null in the app.
    internal Func<Process>? ObsForTests;
    internal Func<int, ProcessStartInfo>? HelperForTests;
    internal Func<Task>? BeforeChildForTests;
    internal Action<Process>? StartedForTests;

    /// <summary>
    /// The helper for this connection, started when none runs. Every field it shares with Dispose is read or set under
    /// `life`: OBS's process is looked at in a local of its own and published with the helper, in one step, only while
    /// not disposed (agy and Sonnet reviews 3 of PR #92). A Dispose meanwhile leaves nothing started and nothing leaked.
    /// </summary>
    private async Task OpenAsync()
    {
        lock (life)
        {
            if (disposed) throw Lost();
            if (helper is { HasExited: false } && target is { HasExited: false }) return;
        }
        Close();
        Process? obs = ObsForTests?.Invoke() ?? Process.GetProcessById(ListenerPid());
        try
        {
            if (ObsForTests == null && !obs.ProcessName.Equals("obs64", StringComparison.OrdinalIgnoreCase))
                throw new InvalidOperationException("The local WebSocket listener isn't OBS Studio.");
            // Hold the OS handle for this connection; a recycled PID is not the same process.
            try { _ = obs.Handle; }
            catch (System.ComponentModel.Win32Exception e) when (e.NativeErrorCode == AccessDenied) { throw new NativeRefusal(ElevatedObs); }
            ProcessStartInfo start;
            if (HelperForTests != null) start = HelperForTests(obs.Id);
            else
            {
                string exe = Path.Combine(AppContext.BaseDirectory, "FadesterNativeSlider.exe");
                if (!File.Exists(exe)) throw new FileNotFoundException("A file of the app is missing: FadesterNativeSlider.exe. Install Fadester Companion again, or extract the whole ZIP again, to use the T-bar.", exe);
                start = new ProcessStartInfo(exe)
                {
                    UseShellExecute = false, CreateNoWindow = true, RedirectStandardInput = true,
                    RedirectStandardOutput = true, RedirectStandardError = true, WorkingDirectory = AppContext.BaseDirectory
                };
                start.ArgumentList.Add(obs.Id.ToString(CultureInfo.InvariantCulture));
            }
            // in the panel's job first, so the helper is in it from its start
            await (BeforeChildForTests?.Invoke() ?? PanelJob.BeforeChildAsync());
            lock (life)
            {
                // Closed or disposed while it waited: no helper is started for a connection that is gone.
                if (disposed || obs.HasExited) throw Lost();
                var started = Process.Start(start) ?? throw new IOException("Could not open the OBS slider helper.");
                target = obs;
                helper = started;
                obs = null; // the connection's now: Close disposes it
                StartedForTests?.Invoke(started);
                PanelLine.ForwardErrors(started); // never straight to the panel: through this process's guarded stderr
            }
        }
        finally { obs?.Dispose(); }
    }

    private static int Tick(double normalized) => StudioFader.ToSliderTick(normalized);

    /// <summary>
    /// The OBS process listening on this port, as "pid@start" (its start time in UTC ticks), for the T-bar journal: a journal
    /// is acted on after a restart only for the same OBS process. Empty when it cannot be told (then never acted on).
    /// </summary>
    public string Identity()
    {
        try
        {
            using var obs = Process.GetProcessById(ListenerPid());
            return string.Create(CultureInfo.InvariantCulture, $"{obs.Id}@{obs.StartTime.ToUniversalTime().Ticks}");
        }
        catch (Exception e) when (e is not OperationCanceledException) { return ""; }
    }

    private async Task<int> RequestAsync(string request)
    {
        await serial.WaitAsync();
        try
        {
            await OpenAsync();
            Process? obs;
            StreamReader answers;
            lock (life)
            {
                // The write starts only while not disposed, and completes under the same lock (a short line into the pipe),
                // so nothing is sent once Dispose has returned.
                if (disposed || helper is not { } running) throw Lost();
                obs = target;
                answers = running.StandardOutput;
                running.StandardInput.WriteLine(request);
                running.StandardInput.Flush();
            }
            string? line;
            try
            {
                line = await answers.ReadLineAsync().WaitAsync(TimeSpan.FromSeconds(3));
                bool gone;
                lock (life) gone = disposed || obs == null || obs.HasExited;
                if (gone || line == null) throw Lost();
            }
            // Disposed meanwhile: its pipe and process handles are gone, and the read ends however the pipe says so. Said as a
            // lost connection, not a crash.
            catch (Exception e) when (e is ObjectDisposedException || IsDisposed()) { throw Lost(); }
            if (line.StartsWith("ERR ", StringComparison.Ordinal))
            {
                // The helper says when a write may have landed; any other refusal wrote nothing.
                string why = line[4..];
                if (why.StartsWith("write unconfirmed", StringComparison.Ordinal) || why.StartsWith("prior write unconfirmed", StringComparison.Ordinal))
                    throw new InvalidOperationException(why);
                throw new NativeRefusal(why);
            }
            if (!line.StartsWith("OK ", StringComparison.Ordinal) ||
                !int.TryParse(line.AsSpan(3), NumberStyles.None, CultureInfo.InvariantCulture, out int result) ||
                result is < 0 or > 1023) throw new IOException("Unexpected OBS slider response.");
            return result;
        }
        catch { Close(); throw; } // A timed-out write may already have arrived. Never replay it.
        finally { serial.Release(); }
    }

    public async Task MoveAsync(double from, double to)
    {
        int expected = Tick(from), next = Tick(to);
        if (expected == next)
        {
            // OBS releases the native control asynchronously. A verification may wait for the
            // handle to park but must never pull an operator's handle back to zero.
            for (int attempt = 0; attempt < 24; attempt++)
            {
                if (await ReadAsync() == next) return;
                await Task.Delay(25);
            }
            throw new InvalidOperationException("OBS did not park the native slider at the expected position.");
        }
        var actual = await RequestAsync(FormattableString.Invariant($"{expected} {next}"));
        if (actual != next) throw new InvalidOperationException("OBS did not confirm the new slider position.");
    }

    public Task<int> ReadAsync() => RequestAsync("READ");

    private void Close()
    {
        lock (life)
        {
            if (helper != null)
            {
                try { helper.StandardInput.Close(); if (!helper.HasExited && !helper.WaitForExit(200)) helper.Kill(); }
                catch (Exception ex) when (ex is IOException or InvalidOperationException or System.ComponentModel.Win32Exception) { }
                helper.Dispose(); helper = null;
            }
            target?.Dispose(); target = null;
        }
    }
    /// <summary>
    /// Nothing is started or written after this returns. The request lock is not disposed: a request waiting for it then
    /// finds the T-bar gone (OpenAsync) and says the connection was lost, rather than waiting on a disposed lock.
    /// </summary>
    public void Dispose()
    {
        lock (life) { disposed = true; Close(); }
    }
}

/// <summary>
/// The panel puts each bridge it starts in its kill-on-close job (the panel's ChildJob.cs), but only once Process.Start has
/// returned, with the bridge already running. A child the bridge started before that would not be in the job and could
/// outlive the panel. So before the bridge starts a child of its own (the OBS slider helper, NativeTBar.OpenAsync) it waits
/// until it is in the job whose name the panel handed it (FADESTER_PANEL_JOB): a child started from then on is in the job
/// from its first instruction, by Windows' own rule. Normally the bridge is in the job long before its first T-bar move (the
/// panel adds it right after the start; the helper starts only after the OBS connection is signed in), so this costs
/// nothing. A job that is gone or that Windows never made (the panel logged it) is not waited for; a job the bridge never
/// joins is waited for once, up to <see cref="WaitMs"/>.
/// </summary>
internal static class PanelJob
{
    internal const string Variable = "FADESTER_PANEL_JOB";
    internal const int WaitMs = 2000;
    private const uint JobObjectQuery = 0x0004; // JOB_OBJECT_QUERY
    private static int settled;

    [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
    private static extern IntPtr OpenJobObject(uint access, [MarshalAs(UnmanagedType.Bool)] bool inherit, string name);
    [DllImport("kernel32.dll", SetLastError = true)]
    [return: MarshalAs(UnmanagedType.Bool)]
    private static extern bool IsProcessInJob(IntPtr process, IntPtr job, [MarshalAs(UnmanagedType.Bool)] out bool result);
    [DllImport("kernel32.dll", SetLastError = true)]
    [return: MarshalAs(UnmanagedType.Bool)]
    private static extern bool CloseHandle(IntPtr handle);

    /// <summary>Once per run: this process in the panel's job, or nothing to wait for any more. Never blocks a thread while it
    /// waits (the T-bar move path runs on it).</summary>
    internal static async Task BeforeChildAsync()
    {
        if (Volatile.Read(ref settled) != 0) return;
        using var self = Process.GetCurrentProcess();
        await WaitAsync(self.Handle, Environment.GetEnvironmentVariable(Variable), WaitMs);
        Volatile.Write(ref settled, 1);
    }

    /// <returns>True when the process is in the named job, or there is no such job to wait for; false when the wait ran out.</returns>
    internal static async Task<bool> WaitAsync(IntPtr process, string? name, int timeoutMs)
    {
        if (string.IsNullOrEmpty(name)) return true; // not started by the panel
        var job = OpenJobObject(JobObjectQuery, false, name);
        if (job == IntPtr.Zero) return true; // gone with the panel, or never made
        try
        {
            var waited = Stopwatch.StartNew();
            while (true)
            {
                // A question Windows cannot answer is not waited on for the whole limit.
                if (!IsProcessInJob(process, job, out bool inJob)) return false;
                if (inJob) return true;
                if (waited.ElapsedMilliseconds >= timeoutMs) return false;
                await Task.Delay(10);
            }
        }
        finally { CloseHandle(job); }
    }
}
