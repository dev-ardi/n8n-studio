# PROJECT AUDIT — Cimosphere AI Content Studio (`n8n-studio`)

> **Audit Date:** 2026-11-23  
> **Scope:** Full workspace audit prior to integrating the **Clip-Motion (`clip-motion/`)** module alongside the existing **Interactive Video Generator** inside a unified Hermes Agent + n8n + Google Drive/Sheets ecosystem.

---

## 1. Existing Architecture

The current repository (`c:\Disk_O\real-project\n8n-studio`) implements the **Cimosphere AI Video Factory v2.0** (Interactive Video Generator):

```text
TELEGRAM (Authorized User: TELEGRAM_ALLOWED_USER_IDS)
   │
   ▼
HERMES AGENT (%LOCALAPPDATA%\hermes — single running bot gateway)
   │  Skill: cimosphere-video (scripts/cimosphere_client.py)
   │  HTTP POST /webhook/cimosphere/request (Header: X-Cimosphere-Token)
   ▼
N8N ORCHESTRATOR (Docker container `n8n` on port 5678)
   ├── WF_CIMOSPHERE_WEBHOOK_INGEST (active)
   ├── WF_CIMOSPHERE_PRODUCTION (active)
   └── WF_CIMOSPHERE_STATUS (active)
   │
   ├──► 9ROUTER LLM (http://host.docker.internal:20128/v1)
   │      ├── Script & Scene Plan: gemini/gemini-3.6-flash
   │      └── Metadata: gemini/gemini-3.5-flash-lite
   │
   ├──► LOCAL VIDEO WORKER (http://host.docker.internal:3001 — services/video-worker/server.js)
   │      ├── Module A: Dynamic Scene Director (14 scene types, 4 visual archetypes)
   │      ├── Module B: Local-First Asset Generation Engine (SVG, HyperFrames curves, yt-dlp, Asset Registry)
   │      ├── Module C: Cimosphere Character Cutout System (8 transparent poses + cloud speech bubbles)
   │      ├── Voice Pipeline: Indonesian TTS + OpenVoice v2 ToneColorConverter on GTX 1050 CUDA (assets/voice/voice-ref.wav) + Ambient BGM
   │      ├── Module D: HeyGen HyperFrames v0.9.81 (HTML/CSS/GSAP 30 FPS primary) + Remotion 4.0 fallback
   │      └── Module E: FFmpeg compression to ./video-editor/export/{content_id}_final.mp4 + FFprobe QC
   │
   └──► DELIVERY & TRACKING
          ├── Local Export: ./video-editor/export/{content_id}_final.mp4 & ./video-editor/export/{content_id}/
          ├── Google Drive Helper: services/scripts/drive_upload_helper.py
          ├── Local & Cloud Sheet Store: services/video-worker/src/utils/sheets-store.js + Google Sheets API
          └── Telegram Notification: POST /telegram/notify via Hermes Telegram Bot token
```

---

## 2. Existing Directory Structure

```text
c:\Disk_O\real-project\n8n-studio\
├── .agents/skills/                  # Agent skills (openmotion*, cimosphere-hyperframes-design, skill-creator, add-byok-provider, odui-*)
├── assets/
│   ├── cimosphere/                  # 8 transparent PNG character poses (*-no-bg.png) + original character sheets
│   └── voice/                       # OpenVoice v2 reference sample (voice-ref.wav, 173.1s)
├── backups/                         # Configuration and workflow backups
├── data/
│   ├── asset-registry.json          # 24 registered reusable visual assets
│   ├── content_queue_store.json     # Local persistent mirror of 49-column CONTENT_QUEUE & RUN_LOG
│   └── media/{content_id}/          # Per-job working directories (audio, subtitles, visuals, render, final)
├── docs/
│   └── CIMOSPHERE_DESIGN_TEMPLATE.md # 6-zone vertical 9:16 layout & GSAP motion spec
├── n8n/workflows/
│   ├── build_cimosphere.js          # Generator for WF_CIMOSPHERE_PRODUCTION, INGEST, STATUS
│   └── *.json                       # Compiled n8n workflow JSON exports
├── services/
│   ├── scripts/
│   │   ├── drive_upload_helper.py   # Multipart Google Drive uploader with OAuth refresh
│   │   ├── error_sanitize.js
│   │   ├── normalize_row.js
│   │   ├── prepare_character_poses.py
│   │   └── validate_output.js
│   ├── video-worker/                # Node.js HTTP service on port 3001
│   │   ├── package.json             # hyperframes@0.9.81, gsap, @remotion/*, ffmpeg-static, ffprobe-static
│   │   ├── server.js                # Main HTTP worker server
│   │   └── src/                     # scene-director, asset-engine, character, compositions, validators
│   └── voice-cloner/                # OpenVoice v2 ToneColorConverter (CUDA on GTX 1050)
├── video-editor/
│   ├── reference/                   # 4 reference MP4 videos (video-content-reference-1..4.mp4)
│   └── export/                      # Final compressed MP4 outputs
│       ├── CIM-005_final.mp4        # Verified 64.02s 1080x1920 30fps H.264/AAC output (5.16 MB)
│       └── CIM-005/                 # Package folder (final_video.mp4, script.txt, thumbnail.jpg, metadata.json)
└── workflows/                       # Mirrors of n8n workflow JSONs
```

---

## 3. Audit of Existing Video Generation Pipeline (`CIM-005_final.mp4`)

Inspection of `video-editor/export/CIM-005/metadata.json` and `GET /sheets/status?content_id=CIM-005` confirms:
- **Entry Point:** User Telegram request via Hermes (`cimosphere_client.py`) → `POST http://localhost:5678/webhook/cimosphere/request` (`WF_CIMOSPHERE_WEBHOOK_INGEST`) → triggers `WF_CIMOSPHERE_PRODUCTION`.
- **Rendering Script & Composer:** `services/video-worker/server.js` (`processRenderJob`) invokes `renderWithHyperframes()` in `services/video-worker/src/asset-engine/hyperframes-renderer.js` (`HeyGen HyperFrames v0.9.81 (HTML/CSS/GSAP 30fps)`), with automatic fallback to Remotion 4.0 (`CimosphereVideo.jsx`).
- **Voice & Audio:** `synthesizeIndonesianVoiceAndBgm()` generates Indonesian TTS, converts tone color via `services/voice-cloner/voice_clone.py` (`OpenVoice v2` on `cuda:0` GTX 1050) using `assets/voice/voice-ref.wav`, and mixes procedural ambient background music via FFmpeg.
- **Asset Generation:** `planAndGenerateSceneAssets()` in `src/asset-engine/asset-router.js` generates sanitized programmatic SVGs and HyperFrames curves and pairs them with transparent Cimosphere character cutouts.
- **Final Export Location:** Compressed to `video-editor/export/CIM-005_final.mp4` (`5,163,327` bytes, `1080x1920`, `30 FPS`, `H.264`, `AAC`, `64.02s`) and packaged in `video-editor/export/CIM-005/`.

---

## 4. Existing Workflows in n8n

Verified via `GET http://127.0.0.1:5678/api/v1/workflows`:
1. `WF_CIMOSPHERE_WEBHOOK_INGEST` (`id: cimo-ing0-0002-4000-8000-000000000002`, **Active**)
2. `WF_CIMOSPHERE_PRODUCTION` (`id: cimo-prod-0001-4000-8000-000000000001`, **Active**)
3. `WF_CIMOSPHERE_STATUS` (`id: cimo-stat-0003-4000-8000-000000000003`, **Active**)
4. Legacy inactive templates (`My workflow`, `WF_CONTENT_GENERATE`, `WF_CONTENT_INGEST`).

---

## 5. Existing Dependencies & Runtime Environment

- **OS & Hardware:** Windows 11, 24 GB RAM, NVIDIA GeForce GTX 1050 (4 GB VRAM).
- **Node.js:** `v25.6.1` (`services/video-worker` dependencies: `hyperframes@0.9.81`, `gsap`, `@remotion/bundler@4.0.448`, `@remotion/renderer@4.0.448`, `ffmpeg-static@5.3.0`, `ffprobe-static@3.1.0`).
- **Python 3.11 (`C:\Users\ardi\AppData\Local\Programs\Python\Python311\python.exe`):**
  - Installed: `torch 2.14.0+cu126` (CUDA enabled), `librosa`, `soundfile`, `pydub`, `yt_dlp` (`2026.10.26`), `openvoice` (editable).
  - Missing (to be installed for Clip-Motion): `faster-whisper`, `scenedetect`.

---

## 6. Existing Google Drive & Google Sheets Integration Audit

- **Configured Credentials in n8n:**
  - `RnTtrDcMjoOgIpkL` (`Google Sheets account`, `googleSheetsOAuth2Api`)
  - `GdCimosphereDrv1` (`Google Drive account`, `googleDriveOAuth2Api`)
  - `nMP6OpAt6hAD1yfd` (`YouTube account`, `youTubeOAuth2Api`)
- **Critical Finding on `CIM-005` Upload (`Identified Issue #1`):**
  - In `CIM-005`, `drive_file_id` was recorded as `LOCAL_EXPORT_CIM-005` because `drive_upload_helper.py` caught an OAuth token refresh failure (`invalid_grant: Token has been expired or revoked` — standard 7-day expiry on Google Cloud OAuth apps in "Testing" mode) and fell back to local staging.
  - Furthermore, in `drive_upload_helper.py`, OAuth failures returned `success: True, drive_uploaded: False`, which masked upload failures instead of retrying or flagging `UPLOAD_FAILED` / `PENDING_OAUTH_RECONNECT`.
  - Additionally, the existing Drive upload targeted a flat `GOOGLE_DRIVE_REVIEW_FOLDER_ID` rather than the new structured studio hierarchy (`CIMOSPHERE AI CONTENT STUDIO/01_INTERACTIVE_VIDEO/...` and `02_CLIP_MOTION/...`), and both workflows lacked dedicated separate production tracker spreadsheets (`CIMOSPHERE — INTERACTIVE VIDEO PRODUCTION TRACKER` and `CIMOSPHERE — CLIP MOTION PRODUCTION TRACKER`).

---

## 7. Existing Hermes Agent Integration Audit

- **Processes:** Single Hermes instance running at `C:\Users\ardi\AppData\Local\hermes\bin\hermes.exe` with Telegram gateway (`python -m hermes_cli.main gateway run`).
- **Skills Directory:** `C:\Users\ardi\AppData\Local\hermes\skills\media\` currently contains:
  - `cimosphere-video` (`SKILL.md` + `scripts/cimosphere_client.py`)
  - `cimosphere-hyperframes-design` (`SKILL.md`)
- **Identified Issue #2:** Hermes currently only has a skill for Interactive Video (`cimosphere-video`) and has no intent router or skill for **Clip-Motion** (`clip-motion` / `viral-clip-intelligence`) to distinguish *"Buatkan video tentang gravitasi"* (Workflow A) from *"Tolong clip video ini https://..."* (Workflow B).

---

## 8. Identified Issues Summary

1. **Google OAuth Token Expiry & Drive Structure:** The Google OAuth refresh token in n8n (`RnTtrDcMjoOgIpkL`) returned `invalid_grant` (expired 7-day Google Cloud Testing token). Furthermore, Drive folder hierarchy (`CIMOSPHERE AI CONTENT STUDIO` with `01_INTERACTIVE_VIDEO`, `02_CLIP_MOTION`, `03_PROJECT_REPORTS`) and the two dedicated Google Spreadsheets must be provisioned and persisted by ID, with resilient retry + local synchronization queue so no job is lost and failed uploads are accurately reported.
2. **Missing Clip-Motion Module (`clip-motion/`):** No clipper pipeline, transcription engine (`faster-whisper`), highlight detection & viral scoring engine, 9:16 vertical clip renderer with dynamic word-highlighted captions, or QC gate exists yet.
3. **Missing Shared Infrastructure (`shared/`):** No centralized `shared/job-manager/`, `shared/google-drive/`, or `shared/media-utils/` coordinating concurrency locks across Workflow A (Interactive Video) and Workflow B (Clip-Motion) on the 4 GB VRAM GTX 1050.
4. **Missing Clip-Motion n8n Workflows (`WF-CLIP-001` .. `WF-CLIP-007`):** Only Interactive Video workflows exist in n8n.

---

## 9. Proposed Integration Architecture

1. **Preserve Workflow A (Interactive Video Generator) 100% Intact:**
   - Keep `WF_CIMOSPHERE_WEBHOOK_INGEST`, `WF_CIMOSPHERE_PRODUCTION`, `WF_CIMOSPHERE_STATUS`, `services/video-worker/server.js`, `hyperframes-renderer.js`, OpenVoice v2, and `video-editor/export/CIM-005_final.mp4` untouched in their core rendering flow.
   - Upgrade `/drive/upload` and `shared/google-drive/` so Interactive Video outputs (`CIM-005_final.mp4` and future `CIM-NNN_final.mp4`) upload to `CIMOSPHERE AI CONTENT STUDIO/01_INTERACTIVE_VIDEO/FINAL_EXPORTS/` and `01_INTERACTIVE_VIDEO/METADATA/` and update **Spreadsheet A (`CIMOSPHERE — INTERACTIVE VIDEO PRODUCTION TRACKER`)**.
2. **Build Shared Infrastructure (`shared/`):**
   - `shared/job-manager/index.js`: Unified persistent job state (`QUEUED`, `PROCESSING`, `ANALYZING`, `RENDERING`, `UPLOADING`, `SUCCESS`, `FAILED`, `CANCELLED`), Job ID namespace isolation (`CIM-NNN` vs `CLIP-NNN`), retry/timeout handling, and cross-workflow GPU/CPU render mutex.
   - `shared/google-drive/index.js`: Folder ID & Spreadsheet ID provisioning, token refresh across n8n/env credentials, multipart upload with SHA/size verification, exponential backoff retry (3x), duplicate folder/file prevention, and automatic spreadsheet row upsert by `Job ID`.
   - `shared/media-utils/index.js`: Shared FFmpeg/FFprobe wrappers, audio loudness normalization (`loudnorm`), silence/black-frame detection, and audio ducking helpers.
3. **Build Clip-Motion Module (`clip-motion/`):**
   - `clip-motion/config/`: `clipper.config.json`, `design.config.json`, `google-drive.config.json`, `scoring.config.json`.
   - `clip-motion/design/`: Single source of truth for 9:16 clipper layouts, dynamic word-highlight subtitles, CTA rules, audio ducking, and 6 automatic Design Presets (`podcast_highlight`, `educational_highlight`, `motivational_highlight`, `cinematic_storytelling`, `business_finance`, `minimalist_premium`).
   - `clip-motion/services/` & `clip-motion/scripts/`:
     - `source-acquisition` (`download-source.js` using `yt-dlp` with cache/dedup + local file support)
     - `transcription` (`transcribe.py` using `faster-whisper` with word-level timestamps, audio RMS energy analysis, and scene change detection)
     - `highlight-detection` (`detect-highlights.js` implementing the 6-dimension weighted engagement formula via 9Router LLM + heuristic acoustic/semantic scoring)
     - `clip-renderer` & `subtitle-engine` (`render-clips.js` generating 1080×1920 30fps vertical clips with speaker framing/blurred backdrop, ASS/HyperFrames word-highlighted captions, preset badge/CTA, and normalized audio)
     - `quality-control` (`qc.js` checking file existence, duration, 1080×1920 9:16 resolution, audio stream, black frames, and clipping)
     - `upload-to-drive` (`upload-to-drive.js` uploading clips + `metadata.json` to `02_CLIP_MOTION/FINAL_CLIPS/{JOB_ID}/` and updating **Spreadsheet B (`CIMOSPHERE — CLIP MOTION PRODUCTION TRACKER`)**).
4. **Deploy 7 Executable n8n Clip-Motion Workflows (`WF-CLIP-001` .. `WF-CLIP-007`):**
   - Import and activate all 7 workflows in n8n (`WF-CLIP-001-intake` through `WF-CLIP-007-delivery`), wired to the Local Video Worker & shared Google Drive/Sheets services.
5. **Upgrade Hermes Agent Orchestrator & Skills:**
   - Install & evaluate `find-skills`.
   - Create `viral-clip-intelligence/` skill (with all 9 required markdown guides) and `clip-motion` skill / unified routing in Hermes so a single Telegram bot seamlessly routes Interactive Video requests (`CIM-NNN`) and Clip-Motion requests (`CLIP-NNN`), records user feedback, and reports status.

---

## 10. Risk Assessment & Mitigation

| Risk | Impact | Mitigation |
| :--- | :---: | :--- |
| Concurrent GPU/CPU overload on GTX 1050 (4 GB VRAM) | High | Centralized render/Whisper queue lock in `shared/job-manager` (`RENDER_CONCURRENCY=1`) with separate `CIM-NNN` and `CLIP-NNN` workspace folders |
| Expired Google OAuth token (`invalid_grant`) | High | Check all n8n/env OAuth credentials; implement automatic token refresh, retry with backoff, clear error reporting (`OAUTH_RECONNECT_REQUIRED` if token is revoked), and one-command auto-provisioning/sync once OAuth is valid |
| Modifying existing Interactive Video pipeline causes regression | High | Keep `processRenderJob` and `WF_CIMOSPHERE_*` intact; add non-breaking hook to sync finished Interactive Video exports to `01_INTERACTIVE_VIDEO` and Spreadsheet A |
| Python package conflicts with OpenVoice v2 | Medium | Install `faster-whisper` and `scenedetect` into Python 3.11 without upgrading/breaking `torch 2.14.0+cu126`, `librosa`, or `openvoice` |

---

## 11. Implementation Plan

1. **Phase 1 (Audit & Backup):** Save backups of active n8n workflows and `.env` metadata; write `PROJECT_AUDIT.md` and `clip-motion/PROJECT_AUDIT.md`.
2. **Phase 2 (Dependencies & Skills):** Install `faster-whisper`, `scenedetect`, and `find-skills`; create `viral-clip-intelligence/` skill (9 files) and sync to Hermes.
3. **Phase 3 (Shared Infrastructure & Google Drive/Sheets):** Build `shared/google-drive/`, `shared/job-manager/`, `shared/media-utils/`; test all available Google OAuth tokens and provision `CIMOSPHERE AI CONTENT STUDIO` Drive tree + Spreadsheets A & B.
4. **Phase 4 (Clip-Motion Design System & Core Engine):** Create `clip-motion/config/`, `clip-motion/design/` (all 10 subdirectories + 6 presets), `clip-motion/services/`, and `clip-motion/scripts/`.
5. **Phase 5 (n8n Workflows & Hermes Central Orchestrator):** Build, export, import, and activate `WF-CLIP-001` through `WF-CLIP-007` in n8n; update Hermes `cimosphere_client.py` and skill routing for dual-workflow intent detection & feedback learning.
6. **Phase 6 (End-to-End Testing & Documentation):** Execute Test A (Interactive Video regression), Test B (Clipper E2E), Test C (Concurrent workflow), Test D (Failure recovery), and write all required docs in `clip-motion/docs/` and root.
