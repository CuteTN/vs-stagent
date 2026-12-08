# Silently flash the taskbar button of the browser window showing VS-Stagent (D-37, spike S8).
# Finds visible top-level windows whose title contains "VS-Stagent" — only works when our tab is the
# active tab of its browser window. Flashes until that window comes to the front. No sound.
$ErrorActionPreference = 'Stop'
Add-Type @"
using System; using System.Runtime.InteropServices; using System.Text;
public static class StagentFlash {
  delegate bool EnumProc(IntPtr h, IntPtr p);
  [DllImport("user32.dll")] static extern bool EnumWindows(EnumProc f, IntPtr p);
  [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr h);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetWindowText(IntPtr h, StringBuilder s, int n);
  [StructLayout(LayoutKind.Sequential)] struct FLASHWINFO { public uint cbSize; public IntPtr hwnd; public uint dwFlags; public uint uCount; public uint dwTimeout; }
  [DllImport("user32.dll")] static extern bool FlashWindowEx(ref FLASHWINFO f);
  public static int Flash(string needle) {
    int n = 0;
    EnumWindows((h, p) => {
      if (!IsWindowVisible(h)) return true;
      var sb = new StringBuilder(512); GetWindowText(h, sb, 512);
      if (sb.ToString().Contains(needle)) {
        var f = new FLASHWINFO(); f.cbSize = (uint)Marshal.SizeOf(f); f.hwnd = h;
        f.dwFlags = 2 | 12; // FLASHW_TRAY | FLASHW_TIMERNOFG
        FlashWindowEx(ref f); n++;
      }
      return true;
    }, IntPtr.Zero);
    return n;
  }
}
"@
Write-Output ([StagentFlash]::Flash('VS-Stagent'))
