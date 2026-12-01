# Google Drive Integration Guide (`clip-motion/docs/GOOGLE_DRIVE_INTEGRATION.md`)

## Target Folder Hierarchy
Managed by `shared/google-drive/drive_sheets_sync.py` and configured in `clip-motion/config/google-drive.config.json`:

```text
CIMOSPHERE AI CONTENT STUDIO/
├── 01_INTERACTIVE_VIDEO/
│   ├── FINAL_EXPORTS/
│   ├── PREVIEWS/
│   ├── PROJECT_ASSETS/
│   ├── METADATA/
│   └── ARCHIVE/
├── 02_CLIP_MOTION/
│   ├── SOURCE_REFERENCES/
│   ├── FINAL_CLIPS/
│   │   ├── CLIP-001/
│   │   │   ├── clip_01.mp4
│   │   │   ├── clip_02.mp4
│   │   │   └── metadata.json
│   ├── PREVIEWS/
│   ├── TRANSCRIPTS/
│   ├── HIGHLIGHT_ANALYSIS/
│   ├── METADATA/
│   └── ARCHIVE/
└── 03_PROJECT_REPORTS/
    ├── WORKFLOW_LOGS/
    └── EXECUTION_REPORTS/
```

## Reliability & OAuth Recovery
- **Folder ID Persistence:** Every created folder ID is saved in `clip-motion/config/google-drive.config.json` and verified before upload so duplicate folders are never created.
- **Upload Verification:** Remote file byte size is compared against local file byte size on every multipart upload, with 3x exponential backoff retry.
- **OAuth Expiry Recovery Queue (`data/pending_drive_uploads.json`):**
  - When the Google Cloud OAuth refresh token in n8n expires (7-day Google Cloud "Testing" mode limit, returning `invalid_grant`), uploads are queued in `data/pending_drive_uploads.json` and marked `PENDING_OAUTH_RECONNECT` (never falsely reported as `UPLOADED`).
  - Once you click **Reconnect** on the Google credential in n8n UI (`http://localhost:5678/home/credentials`), run:
    ```powershell
    curl.exe -X POST http://127.0.0.1:3001/drive/provision
    curl.exe -X POST http://127.0.0.1:3001/drive/sync-pending
    ```
    to automatically provision all folders/spreadsheets and upload all queued packages.
