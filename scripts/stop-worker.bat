@echo off
REM scripts\stop-worker.bat — Stop Cimosphere Video Worker on port 3001
echo Mencari proses Local Video Worker di port 3001...
for /f "tokens=5" %%a in ('netstat -aon ^| findstr :3001 ^| findstr LISTENING') do (
    echo Menghentikan proses PID %%a...
    taskkill /F /PID %%a
)
echo Selesai. Local Video Worker telah dihentikan.
pause

