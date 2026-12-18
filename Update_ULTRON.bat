@echo off
cd /d "%~dp0"
echo ============================================
echo   ULTRON AI - Update Otomatis dari GitHub
echo ============================================
echo.
echo [1/3] Menutup proses ULTRON lama...
taskkill /F /IM electron.exe >nul 2>&1
taskkill /F /IM node.exe >nul 2>&1

echo [2/3] Mengambil file terbaru dari GitHub...
powershell -NoProfile -ExecutionPolicy Bypass -Command "$u='https://raw.githubusercontent.com/jarvismozza-ux/ultron-assistant/main'; New-Item -ItemType Directory -Force -Path 'assets' | Out-Null; @('electron/main.ts','electron/preload.ts','electron/pcControl.ts','electron/skills.ts','electron/localChat.ts','electron/ttsService.ts','electron/chatgptEmbed.ts','src/types.ts','src/index.css','src/App.tsx','src/components/OrbView.tsx','src/components/HudPanel.tsx','assets/chatgpt_voice_btn.png','Update_ULTRON.bat') | ForEach-Object { irm \"$u/$_\" -OutFile $_ }"

echo [3/3] Mem-build ulang & menyalakan ULTRON...
call npm run build
if %errorlevel% neq 0 (
  echo.
  echo Build gagal! Cek pesan error di atas.
  pause
  exit /b 1
)
echo.
echo SELESAI! Menyalakan ULTRON...
wscript "%~dp0Buka_ULTRON.vbs"
