# The icon next to the clock (Phase 31a): shows that VS-Stagent runs. Started by server/tray.ts.
# It reads lines from the server and prints what you clicked; the server does it. Texts come as base64 (UTF-8), so no
# letter can break the line:   show <0|1: the dot> <tooltip>
# Prints: ready, restart, stop. Open is done here: you clicked here, so Windows lets the browser come to the front.
# The line from the server ends (it stopped or crashed) = the icon goes.
$ErrorActionPreference = 'Stop'
Add-Type -ReferencedAssemblies System.Windows.Forms, System.Drawing -TypeDefinition @"
using System;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;
using System.Windows.Forms;
public static class StagentTray {
  [DllImport("user32.dll")] static extern bool SetProcessDPIAware();
  static readonly object outLock = new object();
  static void Say(string word) { lock (outLock) { Console.Out.WriteLine(word); Console.Out.Flush(); } }
  static string Decode(string text) { return Encoding.UTF8.GetString(Convert.FromBase64String(text)); }

  // the picture made for this size, out of our .ico (they are PNGs inside, which .NET's own Icon can't turn into a bitmap)
  public static Image Logo(string iconFile, int size) {
    byte[] file = System.IO.File.ReadAllBytes(iconFile);
    int bestWidth = 0, length = 0, offset = 0;
    for (int i = 0; i < BitConverter.ToUInt16(file, 4); i++) {
      int entry = 6 + 16 * i, width = file[entry] == 0 ? 256 : file[entry];
      bool better = bestWidth == 0 || (width >= size && (width < bestWidth || bestWidth < size)) || (width > bestWidth && bestWidth < size);
      if (better) { bestWidth = width; length = BitConverter.ToInt32(file, entry + 8); offset = BitConverter.ToInt32(file, entry + 12); }
    }
    return Image.FromStream(new System.IO.MemoryStream(file, offset, length));
  }

  // the dot = something waits for you; its dark rim makes it show on any taskbar
  public static Bitmap Draw(Image logo, int size, bool dot) {
    var picture = new Bitmap(size, size);
    using (var g = Graphics.FromImage(picture)) {
      g.SmoothingMode = SmoothingMode.AntiAlias;
      g.InterpolationMode = InterpolationMode.HighQualityBicubic;
      g.PixelOffsetMode = PixelOffsetMode.HighQuality;
      g.DrawImage(logo, new Rectangle(0, 0, size, size));
      if (!dot) return picture;
      float width = size * 0.44f, at = size - width - 0.5f, rim = Math.Max(1f, size / 16f);
      using (var dark = new SolidBrush(Color.FromArgb(24, 26, 33))) g.FillEllipse(dark, at - rim, at - rim, width + 2 * rim, width + 2 * rim);
      using (var red = new SolidBrush(Color.FromArgb(255, 84, 84))) g.FillEllipse(red, at, at, width, width);
    }
    return picture;
  }

  static void Open(string url) { try { System.Diagnostics.Process.Start(url); } catch (Exception e) { Console.Error.WriteLine(e.Message); } }

  public static void Run(string iconFile, string url) {
    SetProcessDPIAware();
    Application.EnableVisualStyles();
    Icon plain, dotted;
    int size = SystemInformation.SmallIconSize.Width;
    using (var logo = Logo(iconFile, size)) {
      plain = Icon.FromHandle(Draw(logo, size, false).GetHicon());
      dotted = Icon.FromHandle(Draw(logo, size, true).GetHicon());
    }
    var menu = new ContextMenuStrip { ShowImageMargin = false };
    var open = menu.Items.Add("Open VS-Stagent", null, (s, e) => Open(url));
    open.Font = new Font(open.Font, FontStyle.Bold);
    menu.Items.Add("Restart", null, (s, e) => Say("restart"));
    menu.Items.Add("Stop", null, (s, e) => Say("stop"));
    var tray = new NotifyIcon { Icon = plain, Text = "VS-Stagent", ContextMenuStrip = menu, Visible = true };
    tray.MouseClick += (s, e) => { if (e.Button == MouseButtons.Left) Open(url); };
    var handle = menu.Handle; // made now: the reader below needs it to reach this thread
    var reader = new Thread(() => {
      string line;
      while ((line = Console.In.ReadLine()) != null) {
        var part = line.Split(' ');
        if (part.Length != 3 || part[0] != "show") continue;
        try {
          string tip = Decode(part[2]);
          bool dot = part[1] == "1";
          menu.BeginInvoke((Action)(() => { tray.Icon = dot ? dotted : plain; tray.Text = tip.Length > 63 ? tip.Substring(0, 62) + "\u2026" : tip; }));
        } catch (FormatException) { }
      }
      menu.BeginInvoke((Action)(() => { tray.Visible = false; tray.Dispose(); Application.Exit(); }));
    });
    reader.IsBackground = true;
    reader.Start();
    Say("ready");
    Application.Run();
  }
}
"@
[StagentTray]::Run($env:STAGENT_TRAY_ICON, $env:STAGENT_TRAY_URL)
