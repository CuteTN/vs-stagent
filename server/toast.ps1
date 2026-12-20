# One Windows notification (Phase 31b), then this script ends. A click opens the page by itself: Windows does it, nothing has to
# keep running. The texts ride in env vars, never in the command. No sound (D-37).
$ErrorActionPreference = 'Stop'
$app = $env:STAGENT_TOAST_APP
# without this Windows would show it as from "Windows PowerShell"
$key = "HKCU:\Software\Classes\AppUserModelId\$app"
New-Item -Path $key -Force | Out-Null
Set-ItemProperty -Path $key -Name DisplayName -Value 'VS-Stagent'
Set-ItemProperty -Path $key -Name IconUri -Value $env:STAGENT_TOAST_ICON
[Windows.UI.Notifications.ToastNotificationManager, Windows.UI.Notifications, ContentType = WindowsRuntime] | Out-Null
[Windows.Data.Xml.Dom.XmlDocument, Windows.Data.Xml.Dom, ContentType = WindowsRuntime] | Out-Null
$esc = { param($text) [Security.SecurityElement]::Escape($text) }
$xml = New-Object Windows.Data.Xml.Dom.XmlDocument
$xml.LoadXml("<toast activationType=`"protocol`" launch=`"$(& $esc $env:STAGENT_TOAST_URL)`"><visual><binding template=`"ToastGeneric`"><text>$(& $esc $env:STAGENT_TOAST_TITLE)</text><text>$(& $esc $env:STAGENT_TOAST_BODY)</text></binding></visual><audio silent=`"true`"/></toast>")
$toast = New-Object Windows.UI.Notifications.ToastNotification $xml
$toast.Tag = 'hello'
[Windows.UI.Notifications.ToastNotificationManager]::CreateToastNotifier($app).Show($toast)
