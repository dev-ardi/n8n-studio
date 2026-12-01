# N8N WORKFLOWS — CIMOSPHERE AI VIDEO FACTORY

All Cimosphere n8n workflows are generated deterministically by `n8n/workflows/build_cimosphere.js` and exported to `workflows/` and `n8n/workflows/`.

---

## 1. Active Production Workflows

### 1.1 `WF_CIMOSPHERE_WEBHOOK_INGEST` (`id: cimo-ing0-0002-4000-8000-000000000002`)
- **Endpoint:** `POST http://localhost:5678/webhook/cimosphere/request`
- **Authentication:** Header `X-Cimosphere-Token` (compared against `$env.N8N_WEBHOOK_TOKEN`)
- **Responsibilities:**
  1. Validates `X-Cimosphere-Token` (returns `HTTP 401` on missing/invalid token).
  2. Validates `user_id` against `$env.TELEGRAM_ALLOWED_USER_IDS` (returns `HTTP 403` on unauthorized user).
  3. Validates `content.topic`, `content.duration_sec` (`60 <= duration_sec <= 120`), `content.audience`, and `content.language` (returns `HTTP 400` on validation error).
  4. Checks idempotency cache in `$getWorkflowStaticData('global')` to prevent duplicate job creation on repeated submissions within 2 minutes.
  5. Allocates a sequential Content ID (`CIM-001`, `CIM-002`, ...) and inserts a `QUEUED` row into Google Sheets `CONTENT_QUEUE`.
  6. Immediately returns `HTTP 200`:
     ```json
     {
       "success": true,
       "content_id": "CIM-001",
       "status": "QUEUED",
       "message": "Permintaan produksi berhasil masuk antrean."
     }
     ```
  7. Asynchronously triggers `WF_CIMOSPHERE_PRODUCTION` via `Execute Workflow`.

### 1.2 `WF_CIMOSPHERE_PRODUCTION` (`id: cimo-prod-0001-4000-8000-000000000001`)
- **Trigger:** `Execute Workflow Trigger` (called asynchronously by `WF_CIMOSPHERE_WEBHOOK_INGEST`)
- **Stages:**
  1. `[SHEETS] Set Status GENERATING` — Updates `CONTENT_QUEUE` to `GENERATING`.
  2. `[LLM] Prepare 9Router Request` & `[9ROUTER] Generate Script & Scene Plan` — Calls `POST http://host.docker.internal:20128/v1/chat/completions` (`model: gemini/gemini-3.6-flash`, `stream: false`, `max_tokens: 4096`, `maxTries: 2`) to generate a 6-section Indonesian script (Hook, Introduction, Main Explanation, Supporting Examples, Conclusion, CTA), 6 structured scenes, and metadata.
  3. `[VALIDATE] Parse & Validate Script + Scenes` — Validates JSON structure, normalizes scene durations to sum to `duration_sec` (60–120s), and prepares visual prompts.
  4. `[SHEETS] Set Status RENDERING` — Saves generated script, scene plan JSON, visual prompts JSON, title, description, and hashtags to `CONTENT_QUEUE` and sets `status = RENDERING`.
  5. `[WORKER] Submit Render Job` + `[WAIT] Poll Interval 4s` + `[WORKER] Get Render Job Status` + `[GATE] Render Finished?` — Submits the job to `http://host.docker.internal:3001/jobs/render` and polls until `COMPLETED` or `FAILED`.
  6. `[QC] Verify Rendered Video & Artifacts` — Verifies FFprobe QC (`1080x1920`, `30 FPS`, `h264`, `aac`, `passed: true`).
  7. `[DRIVE] Upload Review Package to 01_REVIEW` — Uploads `final_video.mp4`, `script.txt`, `thumbnail.jpg`, and `metadata.json` to Google Drive `REVIEW/{content_id}/`.
  8. `[SHEETS] Set Status REVIEW_PENDING` & `[SHEETS] Append RUN_LOG (REVIEW_PENDING)` — Saves `drive_folder_id`, `drive_file_id`, `drive_video_url`, local artifact paths, and sets `status = REVIEW_PENDING`.
  9. `[TELEGRAM] Send Review Notification` — Formats and dispatches the Indonesian review notification with the Google Drive `webViewLink`.
  10. `[ERROR] Format & Sanitize Failure` → `[SHEETS] Set Status FAILED` → `[SHEETS] Append RUN_LOG (FAILED)` — Captures any stage failure, sanitizes tokens/secrets, and records `error_stage` and `error_message`.

### 1.3 `WF_CIMOSPHERE_STATUS` (`id: cimo-stat-0003-4000-8000-000000000003`)
- **Endpoint:** `GET http://localhost:5678/webhook/cimosphere/status?content_id=CIM-001`
- **Authentication:** Header `X-Cimosphere-Token`
- **Responsibilities:** Looks up `content_id` in Google Sheets `CONTENT_QUEUE` and returns current `status`, `stage`, `drive_video_url`, `drive_file_id`, `drive_folder_id`, `approval_status`, and any error diagnostics.

---

## 2. Rebuilding & Re-Importing Workflows

```powershell
node n8n/workflows/build_cimosphere.js
```

