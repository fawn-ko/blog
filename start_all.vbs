Set WshShell = CreateObject("WScript.Shell")
Set Fso = CreateObject("Scripting.FileSystemObject")
ProjectDir = Fso.GetParentFolderName(WScript.ScriptFullName)
WshShell.Run "cmd /c """ & ProjectDir & "\start_backend.bat""", 0, False
WScript.Sleep 2000
WshShell.Run "cmd /c """ & ProjectDir & "\start_frontend.bat""", 0, False
