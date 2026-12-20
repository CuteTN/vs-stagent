// 🦊 VS-Stagent.exe: double-click it like an app (D-1147). Runs already → opens the page. Not yet → a small window says
// "Starting…" while start-vs-stagent.cmd builds and starts it (that script opens the page), then goes.
// Built on your own PC by start-vs-stagent.sh with the C# compiler Windows already has (no download, never in git).
// C# 5: that compiler is old, so no $"" strings and no => members.
using System;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Net;
using System.Text.RegularExpressions;
using System.Threading;
using System.Windows.Forms;

static class Launcher {
  static string Port() {
    string port = Environment.GetEnvironmentVariable("PORT");
    return string.IsNullOrEmpty(port) ? "4777" : port;
  }

  static bool Up(string page) {
    try {
      HttpWebRequest ask = (HttpWebRequest)WebRequest.Create(page + "api/sessions");
      ask.Timeout = 1500;
      ask.Proxy = null;
      using (ask.GetResponse()) return true;
    } catch (WebException e) {
      return e.Response != null; // it answered, even with an error: it runs
    } catch {
      return false;
    }
  }

  [STAThread]
  static void Main() {
    string page = "http://127.0.0.1:" + Port() + "/";
    bool first;
    using (new Mutex(true, "VS-Stagent launcher", out first)) {
      if (!first) return; // a second click while it starts: the first one is on it
      if (Up(page)) {
        Process.Start(page);
        return;
      }
      Application.EnableVisualStyles();
      Starting(page);
    }
  }

  static void Starting(string page) {
    string folder = AppDomain.CurrentDomain.BaseDirectory;
    string log = Path.Combine(Path.GetTempPath(), "vs-stagent-launch.log");
    Form window = new Form();
    window.Text = "VS-Stagent";
    window.Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath);
    window.FormBorderStyle = FormBorderStyle.FixedDialog;
    window.MaximizeBox = window.MinimizeBox = false;
    window.StartPosition = FormStartPosition.CenterScreen;
    window.ClientSize = new Size(340, 90);
    window.BackColor = Color.FromArgb(0x3a, 0x3f, 0x4b);
    Label text = new Label();
    text.Text = "Starting VS-Stagent...\nThe page opens by itself in a moment.";
    text.ForeColor = Color.FromArgb(0xf7, 0xf8, 0xfb);
    text.Font = new Font("Segoe UI", 11f);
    text.Dock = DockStyle.Fill;
    text.TextAlign = ContentAlignment.MiddleCenter;
    window.Controls.Add(text);

    int exitCode = 0;
    window.Shown += delegate {
      Thread work = new Thread(delegate () {
        ProcessStartInfo run = new ProcessStartInfo(Path.Combine(Environment.SystemDirectory, "cmd.exe"),
          "/d /s /c \"\"" + Path.Combine(folder, "start-vs-stagent.cmd") + "\" --app < nul > \"" + log + "\" 2>&1\"");
        run.WorkingDirectory = folder;
        run.UseShellExecute = false;
        run.CreateNoWindow = true;
        try {
          using (Process script = Process.Start(run)) {
            script.WaitForExit();
            exitCode = script.ExitCode;
          }
        } catch (Exception e) {
          exitCode = -1;
          File.WriteAllText(log, e.Message);
        }
        window.BeginInvoke((MethodInvoker)delegate { window.Close(); });
      });
      work.IsBackground = true;
      work.Start();
    };
    Application.Run(window);

    if (exitCode != 0 && !Up(page)) { // it runs anyway? then all is well
      string said = File.Exists(log) ? Regex.Replace(File.ReadAllText(log), "\x1b\\[[0-9;]*[A-Za-z]", "") : ""; // no colour codes
      if (said.Length > 1500) said = "..." + said.Substring(said.Length - 1500);
      MessageBox.Show("VS-Stagent didn't start. What the start script said:\n\n" + said, "VS-Stagent", MessageBoxButtons.OK, MessageBoxIcon.Warning);
    }
  }
}
