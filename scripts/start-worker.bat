@echo off
REM scripts\start-worker.bat — Start or Restart Cimosphere Video Worker v2.0 in background (port 3001)
set "PROJECT_ROOT=%~dp0.."
cd /d "%PROJECT_ROOT%"
echo Memeriksa proses lama di port 3001...
for /f "tokens=5" %%a in ('netstat -aon ^| findstr :3001 ^| findstr LISTENING') do (
    echo Menghentikan proses worker lama PID %%a...
    taskkill /F /PID %%a >nul 2>&1
)
echo Menjalankan Cimosphere Local Video Worker v2.0 pada port 3001...
powershell -NoProfile -Command "Start-Process -FilePath 'node' -ArgumentList 'services\video-worker\server.js' -WorkingDirectory '%PROJECT_ROOT%' -WindowStyle Hidden"
ping 127.0.0.1 -n 4 >nul
curl.exe -s http://127.0.0.1:3001/health
echo.
echo [OK] Cimosphere Local Video Worker v2.0 aktif di latar belakang (port 3001).
