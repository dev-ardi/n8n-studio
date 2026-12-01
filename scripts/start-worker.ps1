# scripts/start-worker.ps1
$ProjectRoot = Resolve-Path (Join-Path $PSScriptRoot "..")
Set-Location $ProjectRoot
$conn = Get-NetTCPConnection -LocalPort 3001 -ErrorAction SilentlyContinue
if ($conn) {
    Write-Host "Worker sudah aktif pada port 3001 (PID $($conn.OwningProcess[0]))." -ForegroundColor Yellow
} else {
    Write-Host "Menjalankan Local Video Worker pada port 3001..." -ForegroundColor Cyan
    Start-Process -FilePath "node" -ArgumentList "services\video-worker\server.js" -WorkingDirectory $ProjectRoot -WindowStyle Hidden
    Start-Sleep -Seconds 3
}
try {
    $res = Invoke-RestMethod -Uri "http://127.0.0.1:3001/health" -TimeoutSec 5
    Write-Host "Status Worker: OK (remotion_bundled=$($res.remotion_bundled), assets_ready=$($res.cimosphere_assets_ready))" -ForegroundColor Green
} catch {
    Write-Host "Gagal menghubungi worker di port 3001." -ForegroundColor Red
}
