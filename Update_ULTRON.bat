@echo off
cd /d "%~dp0"
echo ============================================
echo   ULTRON AI - Update Otomatis dari GitHub
echo ============================================
echo.
echo [1/3] Menutup proses ULTRON lama...
taskkill /F /IM electron.exe >nul 2>&1
taskkill /F /IM node.exe >nul 2>&1

echo [2/3] Mengambil file terbaru dari GitHub (ZIP Sync)...
powershell -NoProfile -ExecutionPolicy Bypass -Command "$ProgressPreference='SilentlyContinue'; $zip=Join-Path $env:TEMP 'ultron-main.zip'; $ext=Join-Path $env:TEMP 'ultron-main-ext'; if(Test-Path $ext){Remove-Item $ext -Recurse -Force}; Invoke-WebRequest 'https://github.com/jarvismozza-ux/ultron-assistant/archive/refs/heads/main.zip' -OutFile $zip; Expand-Archive -Path $zip -DestinationPath $ext -Force; $src=Join-Path $ext 'ultron-assistant-main'; $dst=(Get-Location).Path; foreach($d in @('electron','src','assets')){ $sd=Join-Path $src $d; if(Test-Path $sd){ Get-ChildItem -Path $sd -Recurse -File | ForEach-Object { $rel=$_.FullName.Substring($src.Length + 1); $out=Join-Path $dst $rel; New-Item -ItemType Directory -Force -Path (Split-Path $out -Parent) | Out-Null; Copy-Item $_.FullName -Destination $out -Force } } }; foreach($f in @('package.json','Buka_ULTRON.vbs','Setup_Pertama_Kali.bat','Build_EXE.bat')){ $sf=Join-Path $src $f; if(Test-Path $sf){ Copy-Item $sf -Destination (Join-Path $dst $f) -Force } }; Remove-Item $zip,$ext -Recurse -Force -ErrorAction SilentlyContinue"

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
