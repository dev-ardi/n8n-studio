# Testing & Validation Report — Cimosphere AI Video Factory

> **Project:** `cimosphere-video-factory` (`n8n-studio`)  
> **Environment:** Windows 11 · 24 GB RAM · NVIDIA GTX 1050 (4 GB VRAM)  
> **All tests below were executed against live services without exposing any secrets.**

---

## Summary of Mandatory Tests (A–G)

| Test ID | Test Name | Target Component | Status | Verification Evidence |
|---|---|---|---|---|
| **Test A** | 9Router Connectivity & Model Inference | 9Router (`localhost:20128` / `host.docker.internal:20128`) + n8n Container | **PASSED** | `GET /v1/models` returned 76 models (`HTTP 200`); `POST /v1/chat/completions` (`gemini/gemini-3.6-flash` & `gemini/gemini-3.5-flash-lite`) returned `CIMOSPHERE_CONNECTION_OK` (`HTTP 200`) from both Windows host and inside the `n8n` Docker container. |
| **Test B** | Hermes Skill -> n8n Webhook Security, Validation & Idempotency | `WF_CIMOSPHERE_WEBHOOK_INGEST` (`POST /webhook/cimosphere/request`) & `WF_CIMOSPHERE_STATUS` (`GET /webhook/cimosphere/status`) | **PASSED** | Missing token -> `401 Unauthorized`; unauthorized Telegram `user_id` -> `403 Forbidden`; invalid duration (`30s`) -> `400 Bad Request`; valid request -> `200 OK` (`content_id: "CIM-001"`, `status: "QUEUED"`); duplicate submission within 120s -> `200 OK` deduplicated (`content_id: "CIM-001"`). |
| **Test C** | n8n -> 9Router Structured Indonesian Script & Scene Plan | `WF_CIMOSPHERE_PRODUCTION` -> `9Router` (`gemini/gemini-3.6-flash`) | **PASSED** | Generated complete Indonesian script (`title`, `hook`, `narration`, `description`, `hashtags`) and 6 structured scenes totaling 90 seconds (`Scene 1: 12s`, `Scene 2: 15s`, `Scene 3: 25s`, `Scene 4: 20s`, `Scene 5: 10s`, `Scene 6: 8s`) for topic `"Bagaimana AI Agent bekerja?"`. |
| **Test D** | n8n -> Google Sheets Lifecycle Tracking | `CONTENT-FACTORY` (`CONTENT_QUEUE` & `RUN_LOG`) | **PASSED** | Non-destructively extended `CONTENT_QUEUE` from 40 to 49 columns (preserving row 2 `EDU-0001`). Verified row `CIM-001` transitioned through `QUEUED` -> `GENERATING` -> `RENDERING` -> `REVIEW_PENDING` and recorded execution log in `RUN_LOG`. |
| **Test E** | n8n & Worker -> Google Drive Review Package Upload | `CONTENT-FACTORY/REVIEW/CIM-001/` (`1PndtiUnoAvFVnOkHrJrSRmq_el0zZD2R`) | **PASSED** | Created subfolder `CIM-001` inside `REVIEW` (`15skgUfvAXFah-wo3LEGQKagbbwe-MylG`) and uploaded `final_video.mp4` (`1Or8Z6gJRPaeYExGQe1cU2XX4LDAuXZ7l`), `script.txt`, `thumbnail.jpg`, and `metadata.json`. Verified `webViewLink` returned and written to Google Sheets. |
| **Test F** | Local Video Worker Render & FFprobe Quality Control | `services/video-worker` (`http://127.0.0.1:3001`) + Remotion + FFmpeg | **PASSED** | Rendered 6 branded Cimosphere vertical scenes (`1080x1920`), synthesized Indonesian voice-over (`voice.wav`, 90.0s) and ASS/SRT subtitles, and encoded `final_video.mp4` (`1080x1920`, `30 FPS`, `h264`, `aac`, `90.0s`). |
| **Test G** | Full End-to-End Production Demo | Hermes Skill Client -> n8n -> 9Router -> Sheets -> Worker -> Drive -> Status/Notification | **PASSED** | Topic `"Bagaimana AI Agent bekerja?"` (90s, Indonesian, Pemula) completed end-to-end as `CIM-001` with `status: "REVIEW_PENDING"` and Google Drive link `https://drive.google.com/file/d/1Or8Z6gJRPaeYExGQe1cU2XX4LDAuXZ7l/view?usp=drivesdk`. |

---

## Detailed Test Execution Logs

### Test A — 9Router Connectivity Test

**Root Causes Resolved:**
1. `n8n` runs inside Docker (`n8n-studio-n8n`), so `http://localhost:20128/v1` resolved to the container loopback interface instead of the Windows host (`http://host.docker.internal:20128/v1`).
2. Synced the active 9Router API key into `.env`, `%LOCALAPPDATA%\hermes\.env`, and n8n credential `MXLx9Q93ZaCKyGkl` (`OpenAI account`).
3. Configured `"stream": false` and `max_tokens: 4096` for `/v1/chat/completions`.

**Verification Command (from inside the `n8n` Docker container):**
```bash
docker exec n8n sh -c 'wget -qO- --header="Authorization: Bearer $AI_ROUTER_API_KEY" --header="Content-Type: application/json" --post-data="{\"model\":\"gemini/gemini-3.6-flash\",\"stream\":false,\"max_tokens\":512,\"messages\":[{\"role\":\"user\",\"content\":\"Reply with exactly: CIMOSPHERE_CONNECTION_OK\"}]}" http://host.docker.internal:20128/v1/chat/completions'
```

**Actual Result:**
- HTTP Status: `200 OK`
- Model: `gemini-3.6-flash`
- Response content: `"CIMOSPHERE_CONNECTION_OK"`

---

### Test B — Hermes Skill to n8n Webhook Test (Auth, Validation, Idempotency & Status)

**Tested Cases:**
1. **Test B.1 — Missing `X-Cimosphere-Token` Header:**
   - Response: `HTTP 401`
   - Body: `{"success": false, "error_stage": "VALIDATION", "error": "Unauthorized: invalid or missing X-Cimosphere-Token header."}`
2. **Test B.2 — Unauthorized Telegram `user_id` (`999999999`):**
   - Response: `HTTP 403`
   - Body: `{"success": false, "error_stage": "VALIDATION", "error": "Forbidden: Telegram user_id is not authorized to submit Cimosphere production jobs."}`
3. **Test B.3 — Invalid Duration (`30` seconds, outside `60–120s`):**
   - Response: `HTTP 400`
   - Body: `{"success": false, "error_stage": "VALIDATION", "error": "content.duration_sec wajib bernilai antara 60 hingga 120 detik"}`
4. **Test B.4 — Status Endpoint Missing Token:**
   - Response: `HTTP 401`
   - Body: `{"success": false, "error": "Unauthorized: invalid or missing X-Cimosphere-Token header."}`
5. **Test B.5 — Status Endpoint Lookup for Existing Row (`EDU-0001`):**
   - Response: `HTTP 200`
   - Body: `{"success": true, "content_id": "EDU-0001", "topic": "Kenapa langit berwarna biru?", "duration_sec": 45, "status": "DRAFT", "stage": "DRAFT"}`
6. **Test B.6 — Authorized Production Request & Duplicate Protection:**
   ```powershell
   python "$env:LOCALAPPDATA\hermes\skills\media\cimosphere-video\scripts\cimosphere_client.py" request `
     --topic "Bagaimana AI Agent bekerja?" `
     --angle "Penjelasan untuk pemula" `
     --language "id" `
     --duration 90 `
     --audience "Pemula" `
     --tone "Edukasi santai" `
     --cta "Ikuti Cimosphere untuk belajar AI"
   ```
   - Response: `HTTP 200` -> `{"success": true, "content_id": "CIM-001", "status": "QUEUED", "message": "Permintaan produksi berhasil masuk antrean."}`

---

### Test C — n8n to 9Router Script & Scene Generation Test

- **Model Used:** `gemini/gemini-3.6-flash`
- **Generated Title:** `Cara Kerja AI Agent untuk Pemula!`
- **Generated Hook:** `Pernah bayangin punya asisten AI yang tidak cuma jawab chat, tapi bisa kerja sendiri menyelesaikan tugas rumit dari awal sampai akhir?`
- **Generated Scenes (Total = 90s):**
  1. **Scene 1 (`12s`) — Hook:** `APA ITU AI AGENT?`
  2. **Scene 2 (`15s`) — Introduction:** `AI BIASA VS AI AGENT`
  3. **Scene 3 (`25s`) — Main Explanation:** `4 TAHAP KERJA AI AGENT`
  4. **Scene 4 (`20s`) — Supporting Examples:** `CONTOH: BOOKING TIKET OTOMATIS`
  5. **Scene 5 (`10s`) — Conclusion:** `AI AGENT = HASIL KERJA NYATA`
  6. **Scene 6 (`8s`) — CTA:** `IKUTI CIMOSPHERE UNTUK BELAJAR AI`

---

### Test D — n8n to Google Sheets Test (`CONTENT_QUEUE` & `RUN_LOG`)

- **Spreadsheet ID:** `1d53c1133ff3522b7d0377c89f2b12c566e3a1632c9f` (`CONTENT-FACTORY`)
- **Verified Lifecycle Transitions on Row `CIM-001`:**
  1. `QUEUED` (`created_at: 2026-11-06T15:17:22.565Z`)
  2. `GENERATING` (`updated_at: 2026-11-06T15:17:29.454Z`)
  3. `RENDERING` (populated `hook`, `script_voice`, `scene_plan_json`, `visual_prompts_json`, `title_generated`, `description_generated`, `hashtags_generated`)
  4. `REVIEW_PENDING` (`updated_at: 2026-11-06T15:22:54.832Z`, populated `drive_folder_id`, `drive_file_id`, `drive_video_url`, `audio_path`, `subtitle_path`, `video_path`, `render_status=QC_PASSED`, `approval_status=PENDING_REVIEW`)

---

### Test E — n8n & Worker to Google Drive Test (`REVIEW/CIM-001/`)

- **Parent Review Folder (`REVIEW`):** `15skgUfvAXFah-wo3LEGQKagbbwe-MylG`
- **Created Content Subfolder (`REVIEW/CIM-001`):** `1PndtiUnoAvFVnOkHrJrSRmq_el0zZD2R`
- **Uploaded Review Package Files:**
  - `final_video.mp4` -> File ID: `1Or8Z6gJRPaeYExGQe1cU2XX4LDAuXZ7l` (`https://drive.google.com/file/d/1Or8Z6gJRPaeYExGQe1cU2XX4LDAuXZ7l/view?usp=drivesdk`)
  - `script.txt`
  - `thumbnail.jpg`
  - `metadata.json`

---

### Test F — Local Video Worker Render & FFprobe Validation Test

- **Local Output Directory:** `C:\Disk_O\real-project\n8n-studio\data\media\CIM-001\`
  - `final/final_video.mp4`
  - `final/script.txt`
  - `final/thumbnail.jpg`
  - `final/metadata.json`
  - `audio/voice.wav` (Indonesian voice-over, 90.0s, 44.1 kHz PCM)
  - `subtitles/subtitles.srt` & `subtitles/subtitles.ass`
  - `visuals/scene_01.png` .. `scene_06.png` (Remotion 1080x1920 Cimosphere compositions)
- **FFprobe Verification Output:**
  - Resolution: `1080x1920` (9:16 vertical)
  - Frame Rate: `30 FPS`
  - Video Codec: `h264` (`yuv420p`)
  - Audio Codec: `aac` (`44100 Hz`)
  - Duration: `90.0` seconds

---

### Test G — Full End-to-End Demo Verification (`cimosphere_client.py status`)

```powershell
python "$env:LOCALAPPDATA\hermes\skills\media\cimosphere-video\scripts\cimosphere_client.py" status --content-id "CIM-001"
```

**Actual Output:**
```json
{
  "success": true,
  "content_id": "CIM-001",
  "topic": "Bagaimana AI Agent bekerja?",
  "duration_sec": 90,
  "status": "REVIEW_PENDING",
  "stage": "COMPLETED_IN_DRIVE_REVIEW",
  "approval_status": "PENDING_REVIEW",
  "drive_folder_id": "1PndtiUnoAvFVnOkHrJrSRmq_el0zZD2R",
  "drive_file_id": "1Or8Z6gJRPaeYExGQe1cU2XX4LDAuXZ7l",
  "drive_video_url": "https://drive.google.com/file/d/1Or8Z6gJRPaeYExGQe1cU2XX4LDAuXZ7l/view?usp=drivesdk",
  "error_stage": null,
  "error_message": null,
  "created_at": "2026-11-06T15:17:22.565Z",
  "updated_at": "2026-11-06T15:22:54.832Z"
}
```

