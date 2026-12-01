# INITIAL WORKSPACE & ENVIRONMENT AUDIT — CIMOSPHERE AI VIDEO FACTORY

**Audit Date:** 2026-11-06  
**Project Root:** `C:\Disk_O\real-project\n8n-studio`  
**Operating System:** Windows 11 (24 GB RAM, NVIDIA GeForce GTX 1050 4 GB VRAM)

---

## 1. Executive Summary

A full technical audit of the workspace, running processes, Docker containers, credentials, and connected services was completed prior to making any modifications.

Key findings:
1. **n8n (`n8n-studio-n8n`)** is running inside Docker Desktop on port `5678` (`0.0.0.0:5678 -> 5678/tcp`) with custom Alpine dependencies (`ffmpeg 8.1.2`, `ffprobe 8.1.2`, `python3`, `edge-tts 7.2.8`) baked into the container image.
2. **9Router** is running natively on the Windows host (`node.exe`, PID `2004`) listening on `0.0.0.0:20128` with 76 registered models and 3 combos (`aduh-jir`, `web-dev`, `ive-app`).
3. **Root Cause of n8n OpenAI Credential Error (`"Couldn't connect with these settings"`)**:
   - **Cause A (Network Boundary):** Inside the n8n Docker container, the credential `OpenAI account` (`id: MXLx9Q93ZaCKyGkl`) was configured with `url: http://localhost:20128/v1`. Inside a container, `localhost` resolves to the container's own loopback interface (`127.0.0.1`), not the Windows host. From inside the n8n container, 9Router must be addressed via `http://host.docker.internal:20128/v1`.
   - **Cause B (API Key Mismatch):** The API key stored in n8n's `OpenAI account` credential (and `.env` / Hermes `.env`) did not match the active keys in 9Router's SQLite database (`%APPDATA%\9router\db\data.sqlite`, table `apiKeys`: `Default Key` and `hermes-key`).
   - **Cause C (Streaming Default):** 9Router's `/v1/chat/completions` endpoint defaults to Server-Sent Events (SSE) unless `"stream": false` is explicitly sent or handled by a streaming parser, and thinking models (`gemini/gemini-3.6-flash`) require sufficient `max_tokens` budget (e.g. `>= 512`) so thinking tokens do not exhaust the completion limit.
4. **Hermes Agent (`v0.23.0`)** is installed and running natively on Windows at `C:\Users\ardi\AppData\Local\hermes` (gateway PID `6660`), actively connected to Telegram (`state: connected`) with authorized Telegram user ID `8918294614` (`MrMc Organs`).
5. **Google Sheets (`CONTENT-FACTORY`)** is accessible via the existing n8n OAuth2 credential (`RnTtrDcMjoOgIpkL`, `Google Sheets account`). It contains 3 tabs (`CONTENT_QUEUE`, `SETTINGS`, `RUN_LOG`) with all 40 baseline columns present in `CONTENT_QUEUE` and 1 existing draft row (`EDU-0001`).
6. **Google Drive (`CONTENT-FACTORY`)** is accessible using the same Google OAuth2 token (`RnTtrDcMjoOgIpkL`), which already carries scopes `https://www.googleapis.com/auth/spreadsheets`, `https://www.googleapis.com/auth/drive.metadata`, and `https://www.googleapis.com/auth/drive.file`. However, `.env` had `?usp=sharing` appended to both `GOOGLE_DRIVE_REVIEW_FOLDER_ID` and `GOOGLE_DRIVE_ARCHIVE_FOLDER_ID`, which must be stripped to clean 33-character Drive folder IDs (`15skgUfvAXFah-wo3LEGQKagbbwe-MylG` and `1hoydEZf9MTbVNcwYIZ1nO6yngpTfppKm`), and a dedicated `googleDriveOAuth2Api` credential in n8n was not yet registered.
7. **Cimosphere Brand Assets** exist on disk at `C:\Disk_O\Brand\` (`cimosphere-dark-no-bg.png`, `cimosphere-dark-no-bg.webp`, `cimosphere-dark.jpg`, `cimosphere-no-bg.png`, `cimosphere.jpg`), and a `voice` folder exists at `C:\Disk_O\Traument\My Film\voice` (containing image assets `cmxy1.png`, `cmxy2.png`, `Rampart One.png`, but no `.wav` voice reference recording yet).
8. **Local Video Worker & Remotion Project** did not exist yet and must be created to render 1080×1920 30 FPS H.264/AAC vertical videos with Cimosphere branding, animated scenes, Indonesian voice-over (using local voice engine / `edge-tts` `id-ID-ArdiNeural` fallback when no custom `.wav` clone engine is active), and burned-in/synced subtitles.

---

## 2. Inventory of Existing Components

### 2.1 Workspace Files (`C:\Disk_O\real-project\n8n-studio`)
- `.env` (2,313 bytes) & `.env.example` (1,137 bytes)
- `AGENTS.md` (31,481 bytes) & `n8n_content_automation_studio.md` (42,251 bytes)
- `Dockerfile` (custom multi-stage Alpine + `n8nio/n8n:latest` with `ffmpeg`, `ffprobe`, `python3`, `edge-tts`)
- `docker-compose.yml` (`n8n` service active; `piper`, `whisper`, `comfyui` under optional `media` profile)
- `n8n/workflows/build.js`, `n8n/workflows/check.js`, `n8n/workflows/WF_CONTENT_INGEST.json`, `n8n/workflows/WF_CONTENT_GENERATE.json`
- `services/prompts/`:
  - `brand_system_v1.prompt.md`
  - `content_planner_v1.prompt.md`
  - `voice_script_v1.prompt.md`
  - `visual_director_v1.prompt.md`
  - `social_metadata_v1.prompt.md`
- `services/scripts/`:
  - `normalize_row.js`
  - `validate_output.js`
  - `error_sanitize.js`
- `fixtures/`:
  - `TEST-EDU-001.json`
  - `mock_ai_output_ok.json`
  - `mock_ai_output_bad.json`

### 2.2 Environment & Network Topology

| Service | Runtime Environment | Port / Address | Status | Notes |
|---|---|---|---|---|
| **n8n** | Docker Desktop (`n8n-studio-n8n`) | Host `localhost:5678` / Container `5678` | Running | Reaches Windows host via `http://host.docker.internal` |
| **9Router** | Native Windows (`node.exe`, PID `2004`) | Host `0.0.0.0:20128` | Running | Reachable from host at `http://localhost:20128/v1` and from n8n container at `http://host.docker.internal:20128/v1` |
| **Hermes Agent** | Native Windows (`python.exe`, PID `6660`) | Gateway daemon (`v0.23.0`) | Running | Telegram platform state: `connected`; allowed user ID: `8918294614` |
| **FFmpeg / FFprobe** | Inside `n8n` container (`/usr/bin/ffmpeg`) | Container CLI (`v8.1.2`) | Installed | Available in n8n container; also Remotion bundles its own compositor/ffmpeg on Windows |
| **Edge-TTS** | Inside `n8n` container (`/usr/bin/edge-tts`) | Container CLI (`v7.2.8`) | Installed | Supports Indonesian neural voices (`id-ID-ArdiNeural`, `id-ID-GadisNeural`) |
| **Google Sheets** | Cloud API via n8n OAuth2 (`RnTtrDcMjoOgIpkL`) | `CONTENT-FACTORY` | Connected | Token refresh verified; `CONTENT_QUEUE` has 40 columns |
| **Google Drive** | Cloud API via Google OAuth2 (`RnTtrDcMjoOgIpkL`) | `REVIEW` & `ARCHIVED` folders | Connected | Multipart upload & delete verified against `REVIEW` folder (`15skgUfvAXFah-wo3LEGQKagbbwe-MylG`) |

### 2.3 Existing `.env` Variables Audit (Redacted)

| Variable | Current State | Audit Finding |
|---|---|---|
| `PROJECT_NAME` | `SET (cimosphere-video-factory)` | Valid |
| `TIMEZONE` | `SET (Asia/Jakarta)` | Valid |
| `APP_ENV` | `SET (local)` | Valid |
| `N8N_BASE_URL` | `SET (http://localhost:5678)` | Valid |
| `N8N_API_KEY` | `SET (len=289)` | Verified working against `GET /api/v1/workflows` |
| `HERMES_BOT_TOKEN` | `EMPTY` | Bot token is managed by Hermes in `%LOCALAPPDATA%\hermes\.env` (correct per security boundary) |
| `GOOGLE_SPREADSHEET_ID` | `SET (len=44)` | Valid (`CONTENT-FACTORY`) |
| `GOOGLE_DRIVE_REVIEW_FOLDER_ID` | `SET (len=45)` | Contains trailing `?usp=sharing` — must be stripped to 33-char folder ID |
| `GOOGLE_DRIVE_ARCHIVE_FOLDER_ID` | `SET (len=45)` | Contains trailing `?usp=sharing` — must be stripped to 33-char folder ID |
| `CHARACTER_NAME` | `SET (Cimosphere)` | Valid |
| `CHARACTER_ASSET_DIRECTORY` | `EMPTY` | Should point to `C:\Disk_O\real-project\n8n-studio\assets\cimosphere` (synced from `C:\Disk_O\Brand`) |
| `VOICE_REFERENCE_PATH` | `EMPTY` | No `.wav` voice sample found yet; interface & fallback needed |
| `VOICE_MODEL` | `EMPTY` | Set default Indonesian voice (`id-ID-ArdiNeural`) with custom clone hook |
| `AI_PROVIDER` | `SET (9router)` | Valid |
| `AI_ROUTER_BASE_URL` | `SET (http://localhost:20128/v1)` | Host URL is `http://localhost:20128/v1`, but container needs `http://host.docker.internal:20128/v1` |
| `AI_ROUTER_API_KEY` | `SET (len=28)` | Outdated placeholder; must be synced with 9Router's active `Default Key` (len=35) |
| `AI_MODEL_SCRIPT` | `REPLACE_WITH_MODEL_ID` | Must be set to verified model `gemini/gemini-3.6-flash` |
| `AI_MODEL_METADATA` | `REPLACE_WITH_MODEL_ID` | Must be set to verified model `gemini/gemini-3.5-flash-lite` |

---

## 3. Missing Components & Configuration Problems

1. **9Router <-> n8n Connection:**
   - n8n credential `MXLx9Q93ZaCKyGkl` (`OpenAI account`) has `url: http://localhost:20128/v1` and an outdated API key.
   - `docker-compose.yml` passes `OLLAMA_BASE_URL` and `OLLAMA_MODEL` instead of the 9Router environment variables (`AI_ROUTER_BASE_URL`, `AI_ROUTER_API_KEY`, `AI_MODEL_SCRIPT`, `AI_MODEL_METADATA`, `WORKER_BASE_URL`, etc.).
2. **Google Sheets `CONTENT_QUEUE` Columns:**
   - All 40 baseline columns exist, but the 9 Cimosphere review/Drive/Telegram lifecycle columns (`approval_status`, `drive_folder_id`, `drive_file_id`, `drive_video_url`, `regenerate_instruction`, `approved_at`, `uploaded_at`, `cleanup_status`, `telegram_message_id`) and `chat_id` / `user_id` tracking need to be appended non-destructively.
3. **Google Drive Credential in n8n & `02_APPROVED` Folder:**
   - `RnTtrDcMjoOgIpkL` has valid Drive scopes (`drive.file`, `drive.metadata`), and we should register a matching `googleDriveOAuth2Api` credential in n8n and ensure an `APPROVED` folder exists alongside `REVIEW` and `ARCHIVED` inside the `CONTENT-FACTORY` Drive root (`1rUG3JOM6R6bf8eamL7WRMKtnxE__7lkU`).
4. **Hermes Skill (`cimosphere-video`):**
   - No `cimosphere-video` skill exists yet in `%LOCALAPPDATA%\hermes\skills\`.
5. **n8n Cimosphere Webhooks & Production Workflows:**
   - Existing `WF_CONTENT_INGEST` and `WF_CONTENT_GENERATE` are inactive Phase-1 text-only drafts tied to Google Sheets polling and Ollama (`$env.OLLAMA_BASE_URL`).
   - Missing `POST /webhook/cimosphere/request`, `GET /webhook/cimosphere/status`, asynchronous orchestration workflow (9Router -> Voice -> Local Video Worker -> QC -> Google Drive Upload -> Google Sheets `REVIEW_PENDING` -> Telegram notification).
6. **Local Video Worker (Remotion + FFmpeg + Voice Engine):**
   - No local HTTP worker service exists yet to render 1080×1920 30 FPS vertical videos with the Cimosphere character assets (`C:\Disk_O\Brand\cimosphere-*`), Indonesian voice narration, subtitles, and thumbnail extraction.

---

## 4. Risks & Mitigation

- **Hardware Constraint (GTX 1050 4 GB VRAM):** Avoid heavy local diffusion or local LLM models. Use 9Router for LLM inference and Remotion + FFmpeg for deterministic 1080×1920 @ 30 FPS rendering with `RENDER_CONCURRENCY=1`.
- **Webhook Timeout Risk:** Rendering a 60–120s video takes more than an HTTP webhook timeout window. `POST /webhook/cimosphere/request` must validate, enqueue (`status=QUEUED`), and immediately return HTTP 200 while asynchronous production runs in the background.
- **Duplicate Job Submission:** Enforce idempotency on active jobs and deduplicate identical requests within a cooldown window.
- **Secret Hygiene:** Keep all tokens and keys out of source code, Google Sheets, and markdown documentation.

