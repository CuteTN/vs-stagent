# Open a task's jump target: URL, file/folder, or an app from your list (server/open.ts).
# Start-Process = ShellExecute: resolves App Paths (outlook.exe) and default handlers (https:, mailto:).
# The target arrives as a parameter — it is never executed as PowerShell code.
param(
  [Parameter(Mandatory)] [string] $Target,
  [string] $ArgsJson = '[]' # one JSON array: `-File` can't bind several values to one array parameter
)
$ErrorActionPreference = 'Stop'

# Windows PowerShell 5.1: ConvertFrom-Json returns a JSON array as ONE nested object →
# piping it enumerates the items. Start-Process also joins args with plain spaces, so quote any with spaces.
$list = @((ConvertFrom-Json $ArgsJson) | ForEach-Object {
    $a = [string]$_
    if ($a -match '\s') { '"' + ($a -replace '"', '\"') + '"' } else { $a }
  })

if ($list.Count -gt 0) { Start-Process -FilePath $Target -ArgumentList $list }
else { Start-Process -FilePath $Target }
