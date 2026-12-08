# Move files or folders to the Windows Recycle Bin (recoverable): 💬 New Chat / 👽 New Lazer (D-51), 🧨 Clear data (D-670).
# -Target takes one path, or several joined with | (a character no Windows path can hold): one PowerShell start for all.
# Callers (server/recycleBin.ts) only pass paths VS-Stagent owns: its data folder, its agents' chat folders, redox skills.
param([Parameter(Mandatory)] [string] $Target)
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName Microsoft.VisualBasic
$ui = [Microsoft.VisualBasic.FileIO.UIOption]::OnlyErrorDialogs
$bin = [Microsoft.VisualBasic.FileIO.RecycleOption]::SendToRecycleBin
foreach ($t in $Target.Split('|')) {
  try {
    if (Test-Path -LiteralPath $t -PathType Container) { [Microsoft.VisualBasic.FileIO.FileSystem]::DeleteDirectory($t, $ui, $bin) }
    elseif (Test-Path -LiteralPath $t -PathType Leaf) { [Microsoft.VisualBasic.FileIO.FileSystem]::DeleteFile($t, $ui, $bin) }
  } catch { Write-Error "could not recycle ${t}: $_" -ErrorAction Continue } # one stuck file doesn't keep the rest
}
