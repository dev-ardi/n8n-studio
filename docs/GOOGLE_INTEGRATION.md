# GOOGLE SHEETS & GOOGLE DRIVE INTEGRATION

## 1. OAuth2 Credentials in n8n

Google integrations are authenticated via n8n OAuth2 credentials (never stored as raw tokens in `.env` or Google Sheets):

- **Google Sheets Credential:** `Google Sheets account` (`id: RnTtrDcMjoOgIpkL`, type `googleSheetsOAuth2Api`)
- **Google Drive Credential:** `Google Drive account` (`id: GdCimosphereDrv1`, type `googleDriveOAuth2Api`)
- **Authorized Scopes Verified:**
  - `https://www.googleapis.com/auth/spreadsheets`
  - `https://www.googleapis.com/auth/drive.file`
  - `https://www.googleapis.com/auth/drive.metadata`

---

## 2. Google Sheets (`CONTENT-FACTORY`)

- **Worksheets:**
  1. `CONTENT_QUEUE` (49 columns: 40 baseline + 9 Cimosphere review/Drive/Telegram columns)
  2. `SETTINGS` (brand and format defaults)
  3. `RUN_LOG` (per-stage execution audit trail)
- **Appended Review & Drive Columns (`AO1:AW1`):**
  - `approval_status` (`PENDING_REVIEW`, `APPROVED`, `REJECTED`)
  - `drive_folder_id`
  - `drive_file_id`
  - `drive_video_url`
  - `regenerate_instruction`
  - `approved_at`
  - `uploaded_at`
  - `cleanup_status` (`KEPT_LOCAL`)
  - `telegram_message_id`

---

## 3. Google Drive Folder Hierarchy

Parent folder: **`CONTENT-FACTORY`** (`1rUG3JOM6R6bf8eamL7WRMKtnxE__7lkU`)

```text
CONTENT-FACTORY/ (1rUG3JOM6R6bf8eamL7WRMKtnxE__7lkU)
├── REVIEW/      (15skgUfvAXFah-wo3LEGQKagbbwe-MylG)  <-- GOOGLE_DRIVE_REVIEW_FOLDER_ID
│   └── CIM-001/
│       ├── final_video.mp4
│       ├── script.txt
│       ├── thumbnail.jpg
│       └── metadata.json
├── APPROVED/    (1SXQMv-TaiqefjdOSc3SpZn9wOHlqstFr)  <-- GOOGLE_DRIVE_APPROVED_FOLDER_ID
└── ARCHIVED/    (1hoydEZf9MTbVNcwYIZ1nO6yngpTfppKm)  <-- GOOGLE_DRIVE_ARCHIVE_FOLDER_ID
```

When a video render completes and passes FFprobe QC:
1. A subfolder `{content_id}` (e.g. `CIM-001`) is created (or reused idempotently) inside `REVIEW/`.
2. `final_video.mp4`, `script.txt`, `thumbnail.jpg`, and `metadata.json` are uploaded via multipart Drive API v3.
3. `drive_folder_id`, `drive_file_id`, and `drive_video_url` (`webViewLink`) are written back to `CONTENT_QUEUE` with `status = REVIEW_PENDING`.
4. Local files in `data/media/{content_id}/final/` are retained (`KEEP_LOCAL_RENDER=true`).

