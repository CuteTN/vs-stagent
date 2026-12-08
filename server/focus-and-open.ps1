# Jump to a Claude session (wiki/data-sources.md, D-08):
#   1. `code <folder>` focuses (or opens) the window with that folder
#   2. wait until that window is really in front — the vscode:// URI goes to the LAST FOCUSED window,
#      so firing it too early resumes a duplicate session in the wrong window
#   3. `code --open-url vscode://anthropic.claude-code/open?session=<id>` reveals / resumes the tab
# Insiders: `code-insiders` + `vscode-insiders://` instead (server/vscode.ts picks them).
# Prints one word: opened | window-not-confirmed
param(
  [Parameter(Mandatory)] [string] $Folder,
  [Parameter(Mandatory)] [ValidatePattern('^[0-9a-fA-F-]{36}$')] [string] $SessionId,
  [int] $TimeoutMs = 6000,
  [switch] $Force,
  [string] $Prompt = '', # pre-fills the session's input box; you still press Enter
  [string] $Cli = 'code', # the edition's CLI: a full path or a name on PATH
  [ValidateSet('vscode', 'vscode-insiders')] [string] $Scheme = 'vscode'
)
$ErrorActionPreference = 'Stop'

Add-Type @"
using System; using System.Runtime.InteropServices; using System.Text;
public static class StagentWin {
  [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetWindowText(IntPtr h, StringBuilder s, int n);
  public static string ForegroundTitle() { var sb = new StringBuilder(512); GetWindowText(GetForegroundWindow(), sb, 512); return sb.ToString(); }
}
"@

& $Cli $Folder | Out-Null

# VSCode titles look like "file.ts - my-app - Visual Studio Code" or "my-app - Visual Studio Code - Insiders"
$leaf = [regex]::Escape((Split-Path $Folder -Leaf))
$pattern = "(^|\s-\s)$leaf(\s-\s|$)"

if ($Force) {
  Start-Sleep -Milliseconds 1500
} else {
  $sw = [Diagnostics.Stopwatch]::StartNew()
  $ok = $false
  while ($sw.ElapsedMilliseconds -lt $TimeoutMs) {
    if ([StagentWin]::ForegroundTitle() -match $pattern) { $ok = $true; break }
    Start-Sleep -Milliseconds 100
  }
  if (-not $ok) { Write-Output 'window-not-confirmed'; exit 0 }
  Start-Sleep -Milliseconds 300 # let the window settle before the URI arrives
}

$url = "${Scheme}://anthropic.claude-code/open?session=$SessionId"
if ($Prompt) { $url += '&prompt=' + [Uri]::EscapeDataString($Prompt) }
& $Cli --open-url $url | Out-Null
Write-Output 'opened'
