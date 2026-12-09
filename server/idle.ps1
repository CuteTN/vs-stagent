# 📱 Away from the PC? (Phase 29a, D-1084) One long-lived helper, started by server/desk.ts: every 10 s it prints
# "<ms since your last mouse / keyboard input> <1 if the screen is locked, else 0>". It only reads; it never moves,
# clicks or types anything. It only works in your own desktop session (the server is started from your terminal).
$ErrorActionPreference = 'Stop'
Add-Type -TypeDefinition @"
using System;
using System.Runtime.InteropServices;
using System.Text;
public static class StagentDesk {
  [StructLayout(LayoutKind.Sequential)] struct LastInput { public uint cbSize; public uint dwTime; }
  [DllImport("user32.dll")] static extern bool GetLastInputInfo(ref LastInput p);
  [DllImport("kernel32.dll")] static extern uint GetTickCount();
  [DllImport("user32.dll", SetLastError = true)] static extern IntPtr OpenInputDesktop(uint flags, bool inherit, uint access);
  [DllImport("user32.dll")] static extern bool CloseDesktop(IntPtr h);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern bool GetUserObjectInformationW(IntPtr h, int index, StringBuilder info, int length, out int needed);
  // the tick count wraps after 49.7 days: unsigned subtraction still gives the right gap
  public static long IdleMs() {
    var l = new LastInput();
    l.cbSize = (uint)Marshal.SizeOf(l);
    if (!GetLastInputInfo(ref l)) return -1;
    return (long)unchecked(GetTickCount() - l.dwTime);
  }
  // locked = the input desktop isn't yours ("Default") any more: the lock screen runs on its own desktop, which we
  // aren't even allowed to open
  public static bool Locked() {
    IntPtr h = OpenInputDesktop(0, false, 0x0001);
    if (h == IntPtr.Zero) return true;
    try {
      var name = new StringBuilder(256);
      int needed;
      if (!GetUserObjectInformationW(h, 2, name, 512, out needed)) return false;
      return !string.Equals(name.ToString(), "Default", StringComparison.OrdinalIgnoreCase);
    } finally { CloseDesktop(h); }
  }
}
"@
$every = if ($args.Count -gt 0) { [int]$args[0] } else { 10 }
while ($true) {
  [Console]::Out.WriteLine(('{0} {1}' -f [StagentDesk]::IdleMs(), [int][StagentDesk]::Locked()))
  [Console]::Out.Flush()
  Start-Sleep -Seconds $every
}
