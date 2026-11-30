using System;
using System.ComponentModel;
using System.Diagnostics;
using System.Runtime.InteropServices;

namespace Fadester.TourBox {
  /**
   * The bridge (and the OBS slider helper it starts) in a Windows job that ends with the panel: however the panel goes,
   * by Quit, a crash or an installer ending it, Windows ends what is left in the job. Before this a bridge could outlive
   * the panel (hand test 2026-11-27, finding 18). Nothing else is put in the job: OBS and TourBox Console, which the
   * panel may open, are not its children here and stay open.
   *
   * The job has a name the bridge is handed (FADESTER_PANEL_JOB, Command): Process.Start returns with the bridge already
   * running, so the bridge is put in the job a moment after it starts, and a child it started in that moment would not be
   * in the job. The bridge therefore waits until it is in this job before it starts its one child, the OBS slider helper
   * (PanelJob in the bridge's NativeTBar.cs), so the helper is in the job from its start and ends with the panel too.
   */
  internal static class ChildJob {
    const int JobObjectExtendedLimitInformation = 9;
    const uint KillOnJobClose = 0x2000;

    [StructLayout(LayoutKind.Sequential)]
    struct BasicLimits {
      public long PerProcessUserTimeLimit, PerJobUserTimeLimit;
      public uint LimitFlags;
      public UIntPtr MinimumWorkingSetSize, MaximumWorkingSetSize;
      public uint ActiveProcessLimit;
      public UIntPtr Affinity;
      public uint PriorityClass, SchedulingClass;
    }
    [StructLayout(LayoutKind.Sequential)]
    struct IoCounters { public ulong ReadOperations, WriteOperations, OtherOperations, ReadBytes, WriteBytes, OtherBytes; }
    [StructLayout(LayoutKind.Sequential)]
    struct ExtendedLimits {
      public BasicLimits Basic;
      public IoCounters Io;
      public UIntPtr ProcessMemoryLimit, JobMemoryLimit, PeakProcessMemoryUsed, PeakJobMemoryUsed;
    }
    [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
    static extern IntPtr CreateJobObject(IntPtr attributes, string name);
    [DllImport("kernel32.dll", SetLastError = true)]
    static extern bool SetInformationJobObject(IntPtr job, int infoClass, ref ExtendedLimits info, uint length);
    [DllImport("kernel32.dll", SetLastError = true)]
    static extern bool AssignProcessToJobObject(IntPtr job, IntPtr process);
    [DllImport("kernel32.dll", SetLastError = true)]
    static extern bool CloseHandle(IntPtr handle);
    [DllImport("kernel32.dll", SetLastError = true)]
    static extern bool IsProcessInJob(IntPtr process, IntPtr job, out bool result);
    const int AlreadyExists = 183; // ERROR_ALREADY_EXISTS

    static readonly object gate = new object();
    // Never closed by the panel: Windows closes it as the process ends, and that ends the job's processes.
    static IntPtr job;
    static string name;

    /** The job, made once; IntPtr.Zero when Windows refused it (then only Quit's own stop ends the bridge). */
    static IntPtr Job() {
      lock (gate) {
        if (job != IntPtr.Zero) return job;
        // A name nobody can guess, in this session only: no other program holds a job by that name before this one.
        string named = @"Local\FadesterCompanionJob-" + Guid.NewGuid().ToString("N");
        var made = CreateJobObject(IntPtr.Zero, named);
        if (made == IntPtr.Zero) { Entry.Log("child job: " + new Win32Exception(Marshal.GetLastWin32Error()).Message); return IntPtr.Zero; }
        if (Marshal.GetLastWin32Error() == AlreadyExists) { Entry.Log("child job: the name is taken"); CloseHandle(made); return IntPtr.Zero; }
        var info = new ExtendedLimits();
        info.Basic.LimitFlags = KillOnJobClose;
        if (!SetInformationJobObject(made, JobObjectExtendedLimitInformation, ref info, (uint)Marshal.SizeOf(typeof(ExtendedLimits)))) {
          Entry.Log("child job limits: " + new Win32Exception(Marshal.GetLastWin32Error()).Message);
          CloseHandle(made); // a job without its limit would not end anything: not kept
          return IntPtr.Zero;
        }
        job = made; name = named;
        return job;
      }
    }

    /** The job's name for the bridge (FADESTER_PANEL_JOB); null when Windows refused the job (then the bridge does not wait). */
    internal static string Name { get { return Job() != IntPtr.Zero ? name : null; } }

    /** The process is in the job (the panel's self-test). */
    internal static bool Holds(Process p) {
      var j = Job(); bool inJob;
      return j != IntPtr.Zero && IsProcessInJob(p.Handle, j, out inJob) && inJob;
    }

    /** Puts a process the panel just started in the job. False (and a line in panel.log) when Windows refuses. */
    internal static bool Add(Process p) {
      try {
        var j = Job();
        if (j == IntPtr.Zero) return false;
        if (AssignProcessToJobObject(j, p.Handle)) return true;
        Entry.Log("child job: " + new Win32Exception(Marshal.GetLastWin32Error()).Message);
      } catch (Exception e) { Entry.Log("child job: " + e.Message); }
      return false;
    }
  }
}
