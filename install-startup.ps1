# Run once: creates an autostart shortcut in the per-user Startup folder.
$dir = Split-Path -Parent $MyInvocation.MyCommand.Path
$startup = [Environment]::GetFolderPath('Startup')
$lnk = Join-Path $startup 'ZCode Usage Widget.lnk'
$ws = New-Object -ComObject WScript.Shell
$s = $ws.CreateShortcut($lnk)
$s.TargetPath = 'wscript.exe'
$s.Arguments = '"' + (Join-Path $dir 'start-windows.vbs') + '"'
$s.WorkingDirectory = $dir
$s.Save()
Write-Output "Startup shortcut created: $lnk"
