@echo off
cd /d "%~dp0"
echo ============================================
echo   Building ULTRON AI (.exe) untuk Windows
echo ============================================
echo.
call npm run build:win
echo.
if exist "release" (
  echo Selesai! File .exe ada di dalam folder "release".
  start "" explorer "%~dp0release"
) else (
  echo Build gagal. Cek pesan error di atas.
)
pause
