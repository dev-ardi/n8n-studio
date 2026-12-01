# IMPLEMENTATION PLAN — CIMOSPHERE AI VIDEO FACTORY

**Date:** 2026-11-06  
**Project Root:** `C:\Disk_O\real-project\n8n-studio`

---

## Phase 1 — Audit & Discovery (Completed)
- Audited workspace files, Docker containers, listening ports, Hermes Agent (`v0.23.0`), 9Router (`:20128`), n8n (`:5678`), Google Sheets (`CONTENT-FACTORY`), Google Drive (`REVIEW` / `ARCHIVED`), and Cimosphere brand assets (`C:\Disk_O\Brand`).
- Identified the exact root causes of the n8n <-> 9Router connection failure (Docker `localhost` vs `host.docker.internal`, API key mismatch against 9Router's `apiKeys` SQLite table, and `stream: false` / `max_tokens` behavior).

## Phase 2 — Configuration & 9Router Repair
1. Create a backup of `.env` (`.env.bak` — gitignored) before modifying.
2. Synchronize the active 9Router API key into `.env` (`AI_ROUTER_API_KEY`), Hermes `.env` (`HERMES_CUSTOM_LOCALHOST_20128_API_KEY` & `HERMES_CUSTOM_127_0_0_1_20128_API_KEY`), and n8n credential `MXLx9Q93ZaCKyGkl` (`OpenAI account`, setting `url` to `http://host.docker.internal:20128/v1`).
3. Set `AI_MODEL_SCRIPT=gemini/gemini-3.6-flash` and `AI_MODEL_METADATA=gemini/gemini-3.5-flash-lite` in `.env`.
4. Strip `?usp=sharing` from `GOOGLE_DRIVE_REVIEW_FOLDER_ID` and `GOOGLE_DRIVE_ARCHIVE_FOLDER_ID`, create/verify the `APPROVED` folder in Google Drive, and populate `GOOGLE_DRIVE_APPROVED_FOLDER_ID`.
5. Copy Cimosphere character/brand assets from `C:\Disk_O\Brand\*` into `C:\Disk_O\real-project\n8n-studio\assets\cimosphere\` (without deleting the originals) and set `CHARACTER_ASSET_DIRECTORY`.
6. Update `docker-compose.yml` so non-secret runtime URLs (`AI_ROUTER_BASE_URL`, `AI_MODEL_SCRIPT`, `AI_MODEL_METADATA`, `WORKER_BASE_URL`, `GOOGLE_SPREADSHEET_ID`, `GOOGLE_DRIVE_REVIEW_FOLDER_ID`, etc.) are available inside the `n8n` container.
7. Update `.env.example`, `.gitignore`, and `AGENTS.md` to reflect the Cimosphere AI Video Factory architecture.

## Phase 3 — Google Sheets & Google Drive Integration
1. Audit `CONTENT_QUEUE` headers in `CONTENT-FACTORY` and append the 9 missing review/Drive/Telegram columns (`approval_status`, `drive_folder_id`, `drive_file_id`, `drive_video_url`, `regenerate_instruction`, `approved_at`, `uploaded_at`, `cleanup_status`, `telegram_message_id`) without modifying existing rows (`EDU-0001`) or reordering existing columns.
2. Document the before/after comparison in `reports/CONTENT_QUEUE_AUDIT.md`.
3. Register the `googleDriveOAuth2Api` credential in n8n reusing the authorized Google OAuth2 client & refresh token from `RnTtrDcMjoOgIpkL` (which already includes `drive.file` and `drive.metadata` scopes).

## Phase 4 — Hermes Agent + Telegram Integration
1. Create the `cimosphere-video` skill in `%LOCALAPPDATA%\hermes\skills\media\cimosphere-video\SKILL.md` (plus a Mirror copy in the repository under `services/hermes-skill/cimosphere-video/`) with helper script `scripts/cimosphere_client.py`.
2. Enforce Telegram user ID authorization (`TELEGRAM_ALLOWED_USER_IDS=8918294614`) and shared header authentication (`X-Cimosphere-Token`).
3. Support both job submission (`POST /webhook/cimosphere/request`) and status checks (`GET /webhook/cimosphere/status`).

## Phase 5 — Local Video Worker (Remotion + FFmpeg + Voice Engine)
1. Build the local video worker in `services/video-worker/` running on `http://127.0.0.1:3001` (reachable from n8n container at `http://host.docker.internal:3001`).
2. Expose endpoints:
   - `GET /health`
   - `POST /jobs/render`
   - `GET /jobs/:job_id`
   - `POST /jobs/:job_id/cancel`
3. Implement:
   - **Voice Generation Interface:** Uses custom voice reference / local TTS if configured, with automatic high-quality Indonesian neural TTS (`edge-tts` `id-ID-ArdiNeural`) + SRT/JSON subtitle timing generation so the pipeline works out of the box without blocking on voice cloning.
   - **Remotion 9:16 Composition (`1080x1920`, `30 FPS`, `H.264`, `AAC`):** Uses the actual Cimosphere astronaut character assets (`cimosphere-no-bg.png`, `cimosphere-dark-no-bg.png`), animated scene cards, dynamic progress bar, on-screen educational callouts, and synchronized Indonesian captions.
   - **FFmpeg / FFprobe Validation & Thumbnail Extraction:** Generates `final_video.mp4`, `script.txt`, `thumbnail.jpg`, and `metadata.json` in `/data/media/{content_id}/final/`, and validates streams/resolution/duration via `ffprobe`.

## Phase 6 — n8n Webhooks & Orchestration Workflows
1. Build and import the Cimosphere n8n workflows (and export JSONs to `workflows/`):
   - `WF_CIMOSPHERE_WEBHOOK_INGEST`: Handles `POST /webhook/cimosphere/request` and `GET /webhook/cimosphere/status` with `X-Cimosphere-Token` authentication, input validation (`duration_sec` 60–120s, authorized `user_id`), idempotency check, Google Sheets `QUEUED` insertion, immediate HTTP 200 response, and asynchronous trigger of the production workflow.
   - `WF_CIMOSPHERE_PRODUCTION`: Executes 9Router script + scene plan + metadata generation -> calls Local Video Worker `/jobs/render` -> polls `/jobs/{job_id}` until completion -> verifies rendered artifacts -> creates `CIM-{id}` subfolder in Google Drive `REVIEW` -> uploads `final_video.mp4`, `script.txt`, `thumbnail.jpg`, `metadata.json` -> updates Google Sheets to `REVIEW_PENDING` with `drive_file_id` and `drive_video_url` -> sends Telegram completion notification with the real Google Drive review link.

## Phase 7 — Comprehensive Testing & End-to-End Demo
1. Run and verify **Test A (9Router)**, **Test B (n8n Webhooks & Auth)**, **Test C (Hermes Skill & Payload)**, **Test D (Google Sheets)**, **Test E (Google Drive)**, **Test F (Video Worker & Remotion/FFmpeg)**, and **Test G (End-to-End Demo: "Bagaimana AI Agent bekerja?", 90 detik, Indonesian)**.

## Phase 8 — Documentation & Final Report
1. Generate all required documentation in `docs/` (`ARCHITECTURE.md`, `ENVIRONMENT_CONFIGURATION.md`, `GOOGLE_INTEGRATION.md`, `HERMES_INTEGRATION.md`, `N8N_WORKFLOWS.md`, `VIDEO_WORKER.md`, `TESTING.md`), `README.md`, and `reports/FINAL_IMPLEMENTATION_REPORT.md`.

