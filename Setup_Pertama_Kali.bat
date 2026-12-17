@echo off
cd /d "%~dp0"
echo ============================================
echo   ULTRON AI - Setup Otomatis Pertama Kali
echo ============================================
echo.
echo [1/3] Menginstall library...
call npm install
echo.
echo [2/3] Mengizinkan binary Electron & Esbuild...
echo y | call npm install-scripts approve electron esbuild
if not exist "node_modules\electron\dist\electron.exe" (
  node node_modules\electron\install.js
)
echo.
echo [3/3] Membuat shortcut ULTRON AI di Desktop...
powershell -NoProfile -Command "$s=(New-Object -ComObject WScript.Shell).CreateShortcut(\"$([Environment]::GetFolderPath('Desktop'))\ULTRON AI.lnk\"); $s.TargetPath='%~dp0Buka_ULTRON.vbs'; $s.WorkingDirectory='%~dp0'; $s.Save()"
echo.
echo SELESAI! Shortcut "ULTRON AI" sudah ada di Desktop kamu.
echo Menyalakan ULTRON sekarang...
wscript "%~dp0Buka_ULTRON.vbs"
pause
