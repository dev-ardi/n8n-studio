# scripts/stop-worker.ps1
$conns = Get-NetTCPConnection -LocalPort 3001 -ErrorAction SilentlyContinue
if ($conns) {
    foreach ($c in $conns) {
        $pidToKill = $c.OwningProcess
        Write-Host "Menghentikan Video Worker (PID: $pidToKill)..." -ForegroundColor Yellow
        Stop-Process -Id $pidToKill -Force -ErrorAction SilentlyContinue
    }
    Write-Host "Local Video Worker berhasil dihentikan." -ForegroundColor Green
} else {
    Write-Host "Tidak ada proses yang berjalan di port 3001." -ForegroundColor Gray
}

