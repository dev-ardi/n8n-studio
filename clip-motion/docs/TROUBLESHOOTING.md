# Troubleshooting Guide (`clip-motion/docs/TROUBLESHOOTING.md`)

## 1. Google Drive / Sheets Upload Shows `PENDING_OAUTH_RECONNECT` (`invalid_grant`)
- **Cause:** Google Cloud OAuth Consent Screen in "Testing" mode automatically expires refresh tokens every 7 days.
- **Impact:** Local rendering and local tracker sheets (`data/tracker_interactive_video.json` and `data/tracker_clip_motion.json`) complete normally, and the upload package is safely queued in `data/pending_drive_uploads.json`.
- **Fix:**
  1. Open `http://localhost:5678/home/credentials` in your browser.
  2. Open **Google Sheets account** (`RnTtrDcMjoOgIpkL`) and **Google Drive account** (`GdCimosphereDrv1`) and click **Sign in with Google / Reconnect**.
  3. Run:
     ```powershell
     curl.exe -X POST http://127.0.0.1:3001/drive/provision
     curl.exe -X POST http://127.0.0.1:3001/drive/sync-pending
     ```

## 2. Local Video Worker Port 3001 Not Responding
- **Check Status:**
  ```powershell
  curl.exe http://127.0.0.1:3001/health
  ```
- **Restart Worker:**
  ```powershell
  Get-NetTCPConnection -LocalPort 3001 -ErrorAction SilentlyContinue | ForEach-Object { Stop-Process -Id $_.OwningProcess -Force }
  node services/video-worker/server.js
  ```

## 3. Faster-Whisper CUDA Out of Memory on GTX 1050 (4 GB VRAM)
- `clip-motion/scripts/transcribe.py` automatically catches CUDA OOM and falls back to `device="cpu", compute_type="int8"`, and `shared/job-manager` serializes heavy jobs via `acquireComputeLock`.
