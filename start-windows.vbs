' ZCode Usage Widget launcher (Windows)
' Starts the resident injector hidden in the background (no console window).
Option Explicit
Dim sh, fso, dir
Set sh = CreateObject("WScript.Shell")
Set fso = CreateObject("Scripting.FileSystemObject")
dir = fso.GetParentFolderName(WScript.ScriptFullName)
sh.CurrentDirectory = dir
sh.Run "cmd /c node inject_widget.js >> usage-widget.log 2>&1", 0, False
