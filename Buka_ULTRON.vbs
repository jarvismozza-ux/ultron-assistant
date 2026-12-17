Set fso = CreateObject("Scripting.FileSystemObject")
Set WshShell = CreateObject("WScript.Shell")
appDir = fso.GetParentFolderName(WScript.ScriptFullName)
WshShell.CurrentDirectory = appDir

If Not fso.FolderExists(appDir & "\node_modules\electron") Then
  MsgBox "Library belum terinstall. Klik 2x 'Setup_Pertama_Kali.bat' dulu sekali saja ya Bos!", vbInformation, "ULTRON AI"
Else
  WshShell.Run "cmd /c npm run dev", 0, False
End If
