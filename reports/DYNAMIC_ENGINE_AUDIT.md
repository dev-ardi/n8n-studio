# Phase 0 Audit Report — Dynamic Scene Director, Local-First Asset Generation Engine & Dynamic Scene Composer

> **Project:** `cimosphere-video-factory` (`n8n-studio`)  
> **Audit Date:** 2026-11-19  
> **Backup Location:** `backups/v1_working_baseline/` (8 working baseline files preserved prior to modification)

---

## 1. Existing Architecture Overview

The existing **Cimosphere Video Factory** v1 implementation operates on Windows 11 (24 GB RAM, NVIDIA GeForce GTX 1050 4 GB VRAM) using a local-first architecture:

- **Conversational Ingress:** Telegram Bot connected to **Hermes Agent** (`C:\Users\ardi\AppData\Local\hermes`, `v0.23.0`) with the custom skill `cimosphere-video` (`%LOCALAPPDATA%\hermes\skills\media\cimosphere-video\`).
- **Workflow Orchestrator:** **n8n** running in Docker Desktop (`n8n-studio-n8n`, `http://localhost:5678`) with three active workflows:
  1. `WF_CIMOSPHERE_WEBHOOK_INGEST` (`POST /webhook/cimosphere/request`)
  2. `WF_CIMOSPHERE_PRODUCTION` (`POST /webhook/cimosphere/produce` & `Execute Workflow Trigger`)
  3. `WF_CIMOSPHERE_STATUS` (`GET /webhook/cimosphere/status`)
- **LLM Inference Provider:** **9Router** (`http://localhost:20128/v1` on host, `http://host.docker.internal:20128/v1` from inside the n8n container).
- **Local Video Worker:** Node.js service (`services/video-worker/server.js`, port `3001`) utilizing **Remotion 4.0.242** (`@remotion/bundler`, `@remotion/renderer`), **FFmpeg** (`ffmpeg-static`), **FFprobe** (`ffprobe-static`), and Indonesian TTS synthesis (`edge-tts` / `google-tts-id`).
- **Storage & Delivery:**
  - Local render storage: `data/media/{content_id}/`
  - New export directory requested by user: `./video-editor/export/`
  - Reference videos provided by user: `./video-editor/reference/video-content-reference-1.mp4` .. `4.mp4`
  - Google Sheets lifecycle tracking: `CONTENT-FACTORY` (`CONTENT_QUEUE` with 49 columns + `RUN_LOG`)
  - Google Drive delivery: `CONTENT-FACTORY/REVIEW/{content_id}/`

---

## 2. Current Execution Flow

```text
Input Request (Telegram / Hermes Skill / Webhook)
   │
   ▼
WF_CIMOSPHERE_WEBHOOK_INGEST
   ├── Validates X-Cimosphere-Token, TELEGRAM_ALLOWED_USER_IDS, duration (60–120s)
   ├── Assigns content_id & writes status=QUEUED to CONTENT_QUEUE
   ├── Immediately responds HTTP 200 OK
   └── Triggers WF_CIMOSPHERE_PRODUCTION asynchronously
          │
          ▼
WF_CIMOSPHERE_PRODUCTION
   ├── Updates CONTENT_QUEUE -> GENERATING
   ├── Calls 9Router (/v1/chat/completions) for Indonesian script + 6 scenes
   ├── Validates JSON & updates CONTENT_QUEUE -> RENDERING
   ├── Submits render job to Local Video Worker (POST /jobs/render)
   ├── Polls GET /jobs/:id until COMPLETED
   ├── Verifies FFprobe QC -> Uploads review package (POST /drive/upload)
   ├── Updates CONTENT_QUEUE -> REVIEW_PENDING & appends RUN_LOG
   └── Sends Telegram notification (POST /telegram/notify)
```

---

## 3. Existing Components That Must Be Preserved

- **Working Demo Pipeline & Backward Compatibility:** Existing payloads passed to `POST /jobs/render`, `GET /jobs/:id`, `POST /drive/upload`, and `POST /telegram/notify` must continue to work without breaking existing n8n workflows.
- **Hermes Agent & Telegram Bot:** Existing bot connection (`C:\Users\ardi\AppData\Local\hermes`) and polling ownership must never be replaced.
- **Secrets & `.env`:** All credentials and `.env` variables remain protected and redacted.
- **Google Sheets 49-Column Schema:** All 40 baseline headers + 9 review/Drive headers (`content_id` through `telegram_message_id`) and existing rows (`EDU-0001`, `CIM-001`) must be preserved.
- **Cimosphere Brand Identity:** Blue astronaut engineer character assets in `assets/cimosphere/`.

---

## 4. Technical Limitations of the Current v1 Template & Issues Found During Audit

1. **Single Fixed Layout (`CimosphereSceneCard` in `CimosphereVideo.jsx`):**
   - Every scene in v1 rendered the exact same dark-blue card with a fixed top header, a static text box in the middle, and the exact same `cimosphere-no-bg.png` box at the bottom.
   - An AI explainer, an astrophysics/black hole explainer, and a deep-work productivity video looked identical except for text strings.
2. **Reference Style Gap vs. `./video-editor/reference/`:**
   - Inspection of the 4 reference videos in `./video-editor/reference/` revealed three distinct, high-craft visual paradigms that the user wants:
     - **Reference 1 (`video-content-reference-1.mp4` — Editorial Concept / Startup & Productivity):** Warm paper graph-grid canvas (`#F5F3EC`), top 5-segment topic progress bar (`RUNWAY | BURN | PMF | CHURN | LTV:CAC`), large editorial serif headings, custom SVG metaphor diagram + UI metric card, character on the right, and a floating bottom white caption pill with bold active keywords.
     - **Reference 2 (`video-content-reference-2.mp4` — System Blueprint / Architecture & Process):** Technical blueprint grid (`#F3F6FA`), dark/light system header bar (`SYSTEM DESIGN 101 | 00 THE MENTAL MODEL`) + concept tag chips, character standing on the left, numbered vertical process/comparison cards connected by arrows (`1 -> 2 -> 3`), and a floating bottom caption pill with yellow highlight marker (`#FDE047`).
     - **Reference 3 & 4 (`video-content-reference-3.mp4` & `4.mp4` — Hyperframes / Manim Deep Tech & Science):** Deep-space dark canvas (`#090C12`), glowing mathematical/scientific equations at the top, programmatic vector neural networks (`#3B82F6` nodes, `#F97316` weights, `#14B8A6` outputs), probability histograms, and multi-panel function/curve plots.
3. **Unused Character Pose Assets in `assets/cimosphere/`:**
   - The user added 6 expressive character pose files (`explain-pose.jpeg`, `pointing-pose-left.jpeg`, `pointing-pose-right.jpeg`, `confusing-pose.jpeg`, `shock-pose.jpeg`, `idle-pose.jpeg`) plus `cimosphere-no-bg.png` and `cimosphere-dark-no-bg.png`.
   - However, v1 hardcoded `cimosphere-no-bg.png` in every scene and did not remove the solid black/white backgrounds from the `.jpeg` pose files or map them to character poses/expressions.
4. **Operational Issues Discovered from the User's Live Telegram Test (`2026-11-07` & `2026-11-19`):**
   - **`content_id` Collision (`CIM-001` duplicate):** Because `WF_CIMOSPHERE_WEBHOOK_INGEST` relied on in-memory workflow static data (`state.counter`), workflow updates reset the counter to `0`, causing the second video (*"Perkenalan Cimosphere"*, 60s) to also receive `CIM-001` and collide with the first `CIM-001` row and Drive folder.
   - **Telegram Notification Default (`send_telegram`):** `cimosphere_client.py` did not set `send_telegram: true` by default when triggered from Telegram, so the automatic Drive link notification was skipped unless polled.
   - **Telegram Interactive Bubble Choice & Sheet Row Execution:** The user requested interactive Telegram bubble options (`inline_keyboard`) when chatting in Telegram:
     1. **Generate Langsung dari Telegram** (from a free-form paragraph/prompt, automatically filling all configuration & generated script columns in Google Sheets), OR
     2. **Eksekusi dari Google Spreadsheet** (by choosing a specific Row number or existing `content_id` from `CONTENT_QUEUE`).
   - **Export Compression into `./video-editor/export/`:** Rendered videos need to be compressed via FFmpeg and saved to `./video-editor/export/` before uploading to Google Drive.
   - **Hermes ↔ 9Router & Google OAuth Resilience:**
     - Hermes `config.yaml` had `provider: "nous"` as primary default, which logged `No access token found for Nous Portal login` when Nous token expired; configuring 9Router (`http://localhost:20128/v1`) and fallback cleanly prevents Hermes LLM errors.
     - Google OAuth tokens in "Testing" mode expire every 7 days (`invalid_grant`). We must provide both a local persistent sheet mirror (`data/sheets/content_queue.json`) + resilient Drive/Sheets sync AND a helper/endpoint to check and refresh/re-authorize Google OAuth without crashing the video production pipeline.

---

## 5. Reusable Assets, Tools & Dependencies

- **Character Assets (`assets/cimosphere/`):**
  - `cimosphere-no-bg.png`, `cimosphere-dark-no-bg.png`, `cimosphere-dark-no-bg.webp`, `cimosphere.jpg`, `cimosphere-dark.jpg`
  - `explain-pose.jpeg`, `pointing-pose-left.jpeg`, `pointing-pose-right.jpeg`, `confusing-pose.jpeg`, `shock-pose.jpeg`, `idle-pose.jpeg` (to be processed into transparent cutout PNGs in `services/video-worker/public/character/`).
- **Reference Videos (`video-editor/reference/`):**
  - `video-content-reference-1.mp4` (`720x1280`, 164s)
  - `video-content-reference-2.mp4` (`720x1280`, 155s)
  - `video-content-reference-3.mp4` (`720x1280`, 38.8s)
  - `video-content-reference-4.mp4` (`720x1280`, 31.5s)
- **Installed Node Packages (`services/video-worker/package.json`):**
  - `remotion@4.0.242`, `@remotion/bundler@4.0.242`, `@remotion/renderer@4.0.242`, `react@18.3.1`, `react-dom@18.3.1`, `ffmpeg-static@^5.2.0`, `ffprobe-static@^3.1.0`.
- **CLI Tools to Integrate:**
  - `yt-dlp`: Not yet installed in PATH; we will install `yt-dlp` via `pip install yt-dlp` and wrap it in `services/video-worker/src/asset-engine/ytdlp-helper.js`.
  - `Hyperframes`: We will build a dedicated **Hyperframes Motion & SVG Frame Engine** (`services/video-worker/src/asset-engine/hyperframes-engine.js`) that generates Manim/3Blue1Brown/Hyperframes-style mathematical, neural-network, astrophysical, and editorial motion-graphic frames and SVGs locally.
  - **ComfyUI Feasibility Evaluation:** Checked `C:\ComfyUI`, `C:\Disk_O\ComfyUI`, and `~/ComfyUI` — not installed. On an NVIDIA GTX 1050 with 4 GB dedicated VRAM, running SDXL/Flux locally would exceed VRAM and cause severe paging, whereas our **Programmatic SVG + Hyperframes + Reference Footage + Cutout Character Engine** renders crisp `1080x1920` visuals in seconds with `< 1.5 GB` RAM/VRAM, while exposing an optional ComfyUI HTTP adapter (`COMFYUI_BASE_URL=http://127.0.0.1:8188`) in the Asset Router if the user ever enables a lightweight SD 1.5 server.

---

## 6. Recommended Implementation Plan (Phases 1–6)

1. **Phase 1 — Foundation (`validators/`, `asset-registry/`, `character/`):**
   - Create JSON schemas and validators for Scene Plans and Asset Manifests (`services/video-worker/src/validators/`).
   - Create the central **Asset Registry** (`services/video-worker/src/asset-registry/index.js` -> `data/asset-registry/registry.json`).
   - Process all 6 new `.jpeg` character poses into transparent background PNGs and register them in the **Cimosphere Character System** (`services/video-worker/src/character/character-library.js`).
2. **Phase 2 — Module A: Dynamic Scene Director (`scene-director/`):**
   - Implement `services/video-worker/src/scene-director/index.js` supporting all **14 scene types** (`hero_scene`, `character_scene`, `full_visual_scene`, `illustration_scene`, `diagram_scene`, `infographic_scene`, `comparison_scene`, `process_scene`, `timeline_scene`, `data_visualization_scene`, `kinetic_typography_scene`, `stock_footage_scene`, `quote_scene`, `conclusion_scene`).
   - Automatically classify topics into visual paradigms inspired by `./video-editor/reference/` (`hyperframes_dark_tech`, `editorial_paper_grid`, `system_blueprint_light`, `cosmic_space_dark`) and enforce anti-repetition rules.
3. **Phase 3 — Module B: Local-First Asset Generation Engine (`asset-engine/`):**
   - Implement **Asset Router** (`asset-router.js`), **Sanitized SVG & Diagram Generator** (`svg-generator.js`), **Hyperframes Engine** (`hyperframes-engine.js`), **Reference & yt-dlp Footage Extractor** (`ytdlp-helper.js`), and **Optional ComfyUI Probe** (`comfyui-adapter.js`).
4. **Phase 4 — Module D: Dynamic Scene Composer (`design-system/`, `scene-renderers/`, `CimosphereVideo.jsx`):**
   - Create design tokens (`design-system/tokens.js`) matching the 4 reference videos in `./video-editor/reference/` (top multi-chip progress bars, editorial serif + tech mono typography, yellow keyword highlight captions, dark Manim math/neural layouts).
   - Build modular renderers for all 14 scene types + dynamic caption highlighter + subtle background music mixer (`FFmpeg` ambient synth bed mixed under the Indonesian voice-over as requested by the user in Telegram!).
5. **Phase 5 — Module E: Visual Quality Control & Export Compression (`validators/qc.js`):**
   - Validate scene plan, assets, SVG safety, and composition margins.
   - Compress final rendered MP4 via FFmpeg into `./video-editor/export/{content_id}_final.mp4` (and `./video-editor/export/final_video.mp4`) before uploading to Google Drive `REVIEW/{content_id}/`.
   - Fix `content_id` auto-increment (`CIM-001` -> `CIM-002` -> `CIM-003` -> ...) across local media, `./video-editor/export/`, Google Sheets, and Google Drive folders.
6. **Phase 6 — n8n, Hermes Telegram Bubble Menu & End-to-End Tests (Tests A, B, C):**
   - Upgrade `cimosphere_client.py` and `SKILL.md` with:
     - Interactive Telegram inline keyboard bubble options (`menu` command: **[1] Generate Langsung dari Telegram** vs **[2] Pilih dari Spreadsheet Row / Content ID**).
     - Full paragraph parser that populates all Google Sheets columns (`topic`, `angle`, `audience`, `duration_sec`, `tone`, `cta`, `hook`, `script_voice`, `scene_plan_json`, `visual_prompts_json`, `title_generated`, `description_generated`, `hashtags_generated`, `audio_path`, `subtitle_path`, `video_path`, `drive_folder_id`, `drive_file_id`, `drive_video_url`).
     - Live progress percentage & stage tracker (`status --content-id ...`).
   - Run the 3 mandatory end-to-end test scenarios (Test A: AI Agent, Test B: Black Hole / Science, Test C: Deep Work / Productivity), restart `start-worker.bat`, and produce the Final Report.
