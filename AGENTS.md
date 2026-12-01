# AGENTS.md — CIMOSPHERE AI CONTENT STUDIO (Central Rulebook)

> **Project:** `CIMOSPHERE AI CONTENT STUDIO` (`n8n-studio`)  
> **Role of This File:** Central, authoritative rulebook for all agents (Hermes Agent, Antigravity, n8n workflows, and local worker services). All automation across both content pipelines must strictly obey these rules.

---

## Project Architecture

`CIMOSPHERE AI CONTENT STUDIO` operates **two strictly separated content production pipelines** orchestrated by **Hermes Agent** (via a single Telegram bot) and **n8n**, powered by **9Router LLM** and the **Local Video Worker (`http://localhost:3001`)**, and delivered to **Google Drive** with **Google Sheets** tracking:

```text
                         TELEGRAM USER (Authorized ID)
                                       │
                                       ▼
                     HERMES AGENT (%LOCALAPPDATA%\hermes)
                  Single Bot · Intent Detection · Job Context
                       │                                │
     [PIPELINE A: Animation Video]            [PIPELINE B: Video Clipper]
     (Prompt / CONTENT-FACTORY Sheet)         (YouTube / TikTok / TG Video / Local / Timestamp)
                       │                                │
                       ▼                                ▼
         WF_CIMOSPHERE_WEBHOOK_INGEST         WF-CLIP-001 — Telegram Intake
         WF_CIMOSPHERE_PRODUCTION             WF-CLIP-002..007 — Clipper Pipeline
                       │                                │
                       ▼                                ▼
         ┌───────────────────────────┐    ┌───────────────────────────┐
         │      video-motion/        │    │       clip-motion/        │
         │ • Dynamic Scene Director  │    │ • Video Downloader        │
         │ • Contextual SVG Engine   │    │ • Faster-Whisper + Scene  │
         │ • HeyGen HyperFrames/Remo │    │ • Clip Selector / Manual  │
         │ • OpenVoice v2 + BGM      │    │ • Intro/Context/Sub/CTA   │
         │ • video-motion/export/    │    │ • clip-motion/export/     │
         └───────────────────────────┘    └───────────────────────────┘
                       │                                │
                       ▼                                ▼
    Google Drive: 01_INTERACTIVE_VIDEO/      Google Drive: 02_CLIP_MOTION/
    Tracker Sheet A (Video Production)       Tracker Sheet B (Clip Jobs & Analysis)
                       │                                │
                       ▼                                ▼
        Verified Upload Check ──► Allowlisted Local Temporary & Export Cleanup
```

---

## Working Directory Rules

All files in `c:\Disk_O\real-project\n8n-studio` are organized into two isolated pipeline workspaces (`video-motion/` and `clip-motion/`) plus `shared/` infrastructure:

```text
CIMOSPHERE AI CONTENT STUDIO (n8n-studio)/
├── AGENTS.md                        # Central Rulebook (this file)
├── video-motion/                    # PIPELINE A: Animation Video Generation Workspace
│   ├── config/cta.config.json       # Configurable CTA template (decoupled from narrative subtitles)
│   ├── scripts/                     # Animation pipeline CLI scripts
│   ├── scene-director/              # Dynamic Scene Director module
│   ├── asset-engine/                # Contextual SVG & HyperFrames asset generation engine
│   ├── scene-renderers/             # Modular scene compositions
│   ├── assets/
│   │   ├── character/               # Master Cimosphere astronaut character cutouts (protected)
│   │   ├── backgrounds/             # Background templates
│   │   ├── generated/               # Per-scene contextual generated SVGs (subject to dependency cleanup)
│   │   └── master/                  # Protected master SVG/brand components
│   ├── audio/                       # Voice-over & BGM synthesis workspace
│   ├── temporary/                   # Intermediate render & HyperFrames build files (cleaned post-upload)
│   ├── export/                      # Final Animation Video MP4 outputs prior to verified Drive cleanup
│   └── README.md
├── clip-motion/                     # PIPELINE B: Video Clip Generation Workspace
│   ├── config/                      # Clipper, scoring, design, CTA, and Google Drive configs
│   ├── scripts/                     # Clipper CLI scripts (download, transcribe, detect, render, upload)
│   ├── reference/
│   │   └── clip-example/            # Protected visual editing reference videos (NEVER delete/modify)
│   ├── assets/
│   │   ├── music/                   # Royalty-free / procedural background music beds
│   │   ├── transitions/             # Context transition cards & SFX specs
│   │   ├── overlays/                # Safe-zone framing & badge overlays
│   │   └── fonts/                   # Subtitle typography tokens
│   ├── downloads/                   # Downloaded YouTube/TikTok/Telegram attachment source videos
│   ├── temporary/                   # Intermediate 16kHz WAV, ASS subtitles, & scratch segments
│   ├── export/                      # Final rendered vertical clips prior to verified Drive cleanup
│   └── README.md
├── shared/                          # Shared Cross-Pipeline Utilities (No Business Logic Mixing)
│   ├── utilities/                   # media-utils, cleanup-manager (allowlisted permanent deletion)
│   ├── integrations/                # Google Drive, Google Sheets, Telegram helpers
│   ├── logging/                     # Structured job & cleanup audit logs
│   └── schemas/                     # Shared validation schemas
└── services/ & n8n/ & workflows/    # Core runtime services (video-worker :3001, voice-cloner, n8n JSONs)
```

---

# PART 1 — GENERAL AUTOMATION RULES

## 1.1 Workflow Separation
- **Animation Video (`video-motion/`)** and **Video Clipper (`clip-motion/`)** are strictly separate pipelines.
- Each pipeline owns its own working directory, asset directory, temporary directory, export directory, rendering process, job ID namespace (`CIM-NNN` vs `CLIP-NNN`), Google Drive destination folder, and Google Sheets tracker.
- Never mix generated files, temporary files, or exports between `video-motion/` and `clip-motion/`.

## 1.2 Telegram Interaction Rules (Concise & Quiet Execution)
1. Telegram (via the single existing Hermes Agent bot) is the primary user interface. Never create a second Telegram bot or hijack polling from Hermes.
2. Hermes must accurately classify every incoming request as either **Animation Video (`video-motion`)** or **Video Clipper (`clip-motion`)**.
3. Maintain active job context and assign a unique, non-colliding Job ID (`CIM-NNN` or `CLIP-NNN`) with idempotency protection so duplicate Telegram retries never trigger duplicate renders.
4. **No Excessive Yapping:** When a production request is accepted, send ONLY one short confirmation (e.g., *"Oke, permintaan sudah dikonfirmasi. Saya proses dulu ya. Nanti saya kabari jika selesai atau ada kendala."*). Do NOT spam Telegram with polling status, PIDs, terminal logs, or mid-process technical narration during normal execution.
5. Notify the user again ONLY when:
   - The job completes successfully (deliver concise summary + verified Google Drive link), OR
   - An unrecoverable error occurs that genuinely requires user intervention (concise root cause + what was tried + required action).
6. If required input is missing (e.g., user asks to clip a video without providing a URL/attachment or topic), ask **only** for the missing essential information. Do not start rendering before mandatory inputs are present.
7. Use interactive Telegram inline keyboard bubbles when presenting source or row choices.

## 1.3 Google Drive Delivery Rules
- Google Drive (`CIMOSPHERE AI CONTENT STUDIO`) is the authoritative permanent archive for final rendered videos and metadata:
  - Pipeline A (`video-motion`): `01_INTERACTIVE_VIDEO/FINAL_EXPORTS/` and `01_INTERACTIVE_VIDEO/METADATA/`
  - Pipeline B (`clip-motion`): `02_CLIP_MOTION/FINAL_CLIPS/{JOB_ID}/` and `02_CLIP_MOTION/METADATA/`
- **Mandatory Post-Upload Verification:**
  1. Confirm HTTP upload success and retrieve the remote `file_id`.
  2. Query Google Drive API to verify the file exists in the target parent folder and its remote `size` matches the local file size.
  3. Record file name, byte size, MIME type, upload timestamp, Drive `file_id`, and `webViewLink`.
  4. Update job status to `uploaded` / `completed` **only after** verification passes.
- **Upload Failure Policy:**
  - **NEVER delete local exported files before Google Drive upload is verified.**
  - If upload fails: keep all local export files intact, mark the job status as `upload_failed`, log the sanitized error, notify Telegram, and allow upload-only retry (`POST /drive/sync-pending` or stage retry) without re-running video rendering.

## 1.4 File Lifecycle and Permanent Cleanup Rules
- Permanent deletion (`fs.rmSync` / `fs.unlinkSync`, bypassing Recycle Bin) is authorized **automatically without per-file confirmation ONLY** for allowlisted disposable categories:
  1. Temporary video downloads (`clip-motion/downloads/`, `clip-motion/workspace/sources/`) after job completion & verified upload.
  2. Intermediate rendering files (`video-motion/temporary/`, `clip-motion/temporary/`, `clip-motion/workspace/rendered/`, `data/media/{id}/render/`, `data/media/{id}/hyperframes/`).
  3. Temporary audio files (`video-motion/audio/`, `clip-motion/workspace/audio/`, `data/media/{id}/audio/`).
  4. Rebuildable caches.
  5. Unreferenced/obsolete generated SVGs in `video-motion/assets/generated/` (and legacy `assets/generated/`) that are no longer referenced by any active job or composition.
  6. Local exported videos (`video-motion/export/`, `clip-motion/export/final/`) **ONLY AFTER** their Google Drive upload has been cryptographically/size-verified (`drive_verified === true` and `CLEANUP_LOCAL_EXPORT_AFTER_DRIVE_VERIFY=true`).
- **Strict Deletion Safeguards (`shared/utilities/cleanup-manager.js`):**
  - Every path must pass an explicit allowlist directory check before deletion.
  - **FORBIDDEN to delete:** Source code, `AGENTS.md`, `package.json` / lockfiles, `.env` / configs, OAuth credentials, API keys, n8n workflows, Google Sheets data, master character assets (`assets/cimosphere/`, `video-motion/assets/character/`, `video-motion/assets/master/`), voice reference (`assets/voice/voice-ref.wav`), reference videos (`clip-motion/reference/clip-example/`), or any final output whose Google Drive upload is not yet verified.
  - Log every cleanup action to `shared/logging/cleanup.log`.

## 1.5 Error Handling, Job Management & Hermes Autonomy
- Every job tracks standardized statuses:
  `queued` | `processing` | `asset_generation` | `rendering` | `uploading` | `completed` (`uploaded`) | `failed` | `upload_failed` | `cancelled`
- Every job record stores: `job_id`, `pipeline_type` (`video-motion` or `clip-motion`), `input_source`, `created_at`, `current_stage`, `output_path`, `drive_file_id`, `error_info`, and `cleanup_status`.
- Stage-isolated retry: if failure occurs at `uploading`, retry only the upload stage without re-rendering.
- **Autonomous Debugging & Recovery (Hermes Agent):**
  - Hermes does NOT need user permission to inspect logs, run diagnostics, fix pipeline/render bugs, try safe technical alternatives (e.g., PIL RGBA PNG overlay instead of FFmpeg `drawtext`), and re-run failed jobs.
  - Ask user approval ONLY for high-risk/destructive changes, credential/OAuth/integration modifications, deleting important user assets, or decisions requiring user preference.
  - Escalate to Telegram ONLY if the issue remains unresolved after reasonable automated attempts, with a concise summary of the error, attempted fixes, and why user input is needed.

## 1.6 Security, Hardware Constraints & Configuration
- **Hardware:** Windows 11, 24 GB RAM, NVIDIA GeForce GTX 1050 (4 GB VRAM). Enforce `RENDER_CONCURRENCY=1` across all heavy compute tasks. Do not install large local LLM weights or heavy diffusion models.
- **AI Provider (9Router):** Host `http://localhost:20128/v1`, Container `http://host.docker.internal:20128/v1`, primary model `gemini/gemini-3.6-flash`, metadata model `gemini/gemini-3.5-flash-lite`, `"stream": false`, `max_tokens >= 2048`.
- **Secrets Protection:** Never print, log, or commit API keys, `.env` secrets, OAuth tokens, or Telegram bot tokens. Always backup configuration files before modification. Never expose worker ports publicly.

## 1.7 Antigravity Agent Bridge & 9Router Rate-Limit Fallback
- **Bridge Module:** `shared/integrations/antigravity-bridge.js` exposed via Local Video Worker (`http://localhost:3001`):
  - `GET /antigravity/workflows`: Inspects both live n8n workflows (`/api/v1/workflows`) and local workflow JSONs (`workflows/` & `clip-motion/workflows/`).
  - `GET /antigravity/tasks` & `POST /antigravity/tasks`: Persistent fallback task queue (`data/antigravity_task_queue.json`) for handing off creative tasks (`generate_script`, `regenerate_svg`, `cleanup_audit`, `inspect_workflow`) to Antigravity Agent whenever 9Router hits rate limits (`429`) or when triggered after a Telegram prompt.
  - `POST /antigravity/cleanup`: Runs allowlisted unreferenced SVG and post-upload temporary cleanup via `shared/utilities/cleanup-manager.js`.
- **Execution Rule:** When the user triggers production via Telegram or asks Antigravity to audit/clean up/regenerate contextual SVGs, Antigravity can inspect the live n8n workflows and task queue directly, regenerate topic-matched SVGs without relying solely on 9Router, and run allowlisted cleanup safely.

---

# PART 2 — ANIMATION VIDEO GENERATION RULES (`video-motion/`)

## 2.1 Content Input Sources
Pipeline A (`video-motion/`) supports two input modes:
- **Mode A — Generate from Telegram Prompt:**
  - Accepts both **Structured Prompts** (explicit topic, background, style, duration, audience, tone) and **General Prompts** (e.g., *"Buatkan video animasi edukasi tentang gravitasi dengan latar luar angkasa"*).
  - Translates general prompts into a structured creative brief using sensible defaults (`duration_sec: 60–90`, `audience: Pemula`, `tone: Edukasi santai`, `aspect_ratio: 9:16`) without inventing false factual claims.
- **Mode B — Generate from Google Sheets `CONTENT-FACTORY` (`CONTENT_QUEUE`):**
  - Reads the selected row and `content_id` (e.g., `EDU-0001`), preserves the user's prepared script and visual brief as the primary source, and renders directly without rewriting or distorting the substantive script.

## 2.2 Telegram Selection & Confirmation
- When the user initiates content generation without specifying a mode, present the interactive Telegram choice menu:
  1. Generate dari Prompt Telegram
  2. Generate dari Google Sheets `CONTENT-FACTORY`
- Display a clear production summary (`Content ID`, `Topik`, `Script/Brief`, `Visual Direction`, `Target Durasi`, `CTA`, `Status Produksi`) and enforce job idempotency.

## 2.3 Contextual SVG Animation Generation (No Generic Cross-Topic Reuse)
1. **Analyze every scene's specific narrative and visual concept before generating or selecting an SVG.**
2. **Never reuse a generic SVG across unrelated topics or repeat the same SVG across every scene:**
   - **Gravity / Planetary / Space topics** must generate distinct scene-specific space visuals: (1) Planetary Orbit & Gravity Vectors, (2) Earth-Moon Gravitational Pull & Falling Apple/Mass Comparison, (3) Spacetime Gravity Well & Escape Velocity, (4) Astronaut Zero-G / Lunar Jump Comparison, (5) Solar System Orbital Harmony.
   - **AI / Technology topics** must generate neural architectures, API workflow nodes, and data pipelines.
   - **Science / Physics / Biology / General topics** must generate domain-matched vector diagrams, process blueprints, and metric charts.
3. Validate and sanitize every generated SVG (`sanitizeSvg()`) before rendering in HeyGen HyperFrames (`0.9.81`) or Remotion.

## 2.4 Generated SVG Cleanup
- After a `video-motion` job finishes and its upload is verified (or during scheduled dependency audit), permanently delete generated SVGs in `video-motion/assets/generated/` (and legacy `assets/generated/`) that are not referenced by any active job or master template.
- Never delete master character poses (`video-motion/assets/character/`) or master design components (`video-motion/assets/master/`).

## 2.5 Subtitle and Configurable CTA Rules
- Narrative subtitles strictly follow the spoken voice-over timing.
- **CTA Decoupling:** CTA format for Animation Videos is controlled exclusively via `video-motion/config/cta.config.json` (and optional per-job override) and is separated from narrative subtitles.
- If no custom CTA is provided by the user and `cta.config.json` has `inject_default_cta_in_subtitles: false`, do not hardcode or force an unrequested CTA into the narrative subtitle track. Updating `video-motion/config/cta.config.json` updates CTA behavior immediately without modifying the rendering engine.

---

# PART 3 — VIDEO CLIP GENERATION RULES (`clip-motion/`)

## 3.1 Input Sources
Pipeline B (`clip-motion/`) supports three input modes:
- **Mode A — Video URL (YouTube / TikTok / Direct Video URL):**
  - Downloads via `yt-dlp` into `clip-motion/downloads/{JOB_ID}/` with format/access validation and clear error reporting if a URL is restricted or unavailable.
- **Mode B — Telegram Video Attachment:**
  - Detects video attachments sent directly to Telegram, downloads the file via Telegram Bot API into `clip-motion/downloads/{JOB_ID}/`, verifies completion, format, and duration via `ffprobe` before starting analysis.
- **Mode C — Existing Local Video File:**
  - Validates the local file path and streams via `ffprobe` before processing inside `clip-motion/`.

## 3.2 Automatic Clip Detection & Dynamic Clip Count (`transcript-clip-curator` Skill)
- When the user does not specify manual timestamps:
  1. Transcribe via `faster-whisper` (word-level timestamps) and analyze vocal RMS energy + visual scene changes.
  2. Apply the **`transcript-clip-curator`** skill (`.agents/skills/transcript-clip-curator/assets/curation-rules.json`) to evaluate the transcript text-first: detect opening hooks, conversational/Q&A interaction sparks, contrarian insights, analogies, and complete micro-narrative arcs (`Hook → Setup → Core Insight → Payoff`), penalizing dangling/out-of-context openers and snapping cleanly to word boundaries.
  3. **Respect Requested Clip Count:** If the user asks for **5 clips** (or no count is specified, default `3`), select `N` non-overlapping (`overlapRatio <= 0.15`) highest-scoring highlights.
  4. Record for every clip: `clip_id`, `source_video`, `start_timestamp`, `end_timestamp`, `duration`, `topic`, `hook`, `interaction_signals`, `standalone_text_score`, `selection_reasoning`, and `editing_status`.

## 3.3 Manual Timestamp Mode
- When the user specifies explicit start and end timestamps (e.g., *"Ambil bagian dari menit 02:15 sampai 03:05"* or `"00:10 - 00:35"`):
  1. Parse and validate the exact timestamp range(s) against the source video duration.
  2. Cut **only** the requested timestamp range(s) — never substitute or auto-replace manual ranges with different segments.
  3. If multiple timestamp ranges are provided, process each range as a distinct clip output.
  4. If a timestamp exceeds video duration or is invalid, immediately report the validation error to the user.

## 3.4 Reference Folders Are Visual Design Only (Never Input Content)
- Any video inside `clip-motion/reference/clip-example/` or `video-motion/reference/` is strictly a **VISUAL DESIGN REFERENCE** (typography, subtitle style, layout, colors, animation) — **NEVER** a source video to be clipped or processed as content.
- Both `video-motion/` and `clip-motion/` pipelines MUST remain 100% functional even when all reference video files are deleted.
- `clip-motion/services/source-acquisition/index.js` enforces a hard guard rejecting any path inside `reference/` as clipping input (`REFERENCE_DESIGN_ONLY`).

## 3.5 HD Video Quality, Framing & Background Music Rules
- **Output Format (Mandatory HD):** Vertical `9:16` (`1080×1920 @ 30 FPS`, H.264 `high` profile, `yuv420p`, `-crf 18`, `-maxrate 10M -bufsize 20M`, `lanczos` scaling, AAC `192k` @ `48 kHz`).
- Never downgrade resolution below `1080×1920`, never use overly low bitrate or aggressive compression, and never blur the foreground clip.
- **Adaptive Speaker Framing:** Preserve speaker/subject visibility using adaptive framing (`center_crop`, `left_speaker_crop`, `right_speaker_crop`, or `blur_stage_with_header` for wide 16:9 diagrams/multi-speaker views).
- **Background Music & Sound Design:** Mix subtle category-matched background music (`clip-motion/assets/music/`) ducked at `-18 dB` to `-20 dB` beneath speech, with `-16 LUFS` loudness normalization, `0.20s` fade-in, `0.35s` fade-out, and zero audio clipping.

## 3.6 Typography & Subtitle Rules (FULL CAPSLOCK & Category Fonts)
- **ALL subtitles in `clip-motion/` MUST be FULL CAPSLOCK.**
- Category-specific subtitle typography (bundled in `clip-motion/assets/fonts/` with closest visual fallback if unavailable):
  1. **Movie Clip (`movie_clip` / `cinematic_storytelling`):** Font **`Luckiest Guy`** (fallback: `Impact` / `Arial Black`).
  2. **Educational Clip (`educational_highlight`):** Font **`Press Start 2P`** (fallback: `Consolas` / `Courier New`), with **bright blue highlight** (`#00D4FF` / `#38BDF8`).
  3. **Podcast Clip (`podcast_highlight`):** Combination of **`Vogue`** (fallback: `Bodoni Moda`) and **`Impact`**, with **yellow highlight** (`#FFE500`). **When text is highlighted, the font color MUST change to black (`#000000`).**
- Maintain mobile-friendly sizing, strong contrast, safe-zone positioning (`y: 1360–1610px`), and smooth active-word animation.

## 3.7 No Cimosphere Promo CTA & Mandatory Source Attribution
- **FORBIDDEN in `clip-motion/`:** Do NOT add promotional CTAs such as *"Follow Cimosphere"*, *"Ikuti Cimosphere"*, Cimosphere promotional voice-over CTAs, or similar self-promotion overlays.
- **Mandatory Source Attribution Footer:** Because clips originate from third-party content, every clip MUST display the original YouTube/TikTok URL and/or creator/speaker name in small, crisp, readable text at the bottom of the video (`y: ~1695–1735px`), positioned cleanly below the main subtitles without obstructing them.
- **Storytelling Structure (`Intro Hook → Context Transition → Main Clip → Source Attribution`):**
  1. **HOOK / INTRO:** Concise opening hook headline & category tag (without Cimosphere branding).
  2. **CONTEXT TRANSITION (`0.25s – 4.2s`):** Brief context banner orienting the viewer when a clip starts mid-conversation.
  3. **MAIN CLIP:** Original speaker audio and crisp HD video with FULL CAPSLOCK category-styled dynamic subtitles.
  4. **SOURCE ATTRIBUTION:** Persistent, subtle, readable bottom credit citing the source URL and/or speaker.

## 3.8 Per-Clip Publish-Ready Metadata (`.txt`) & Verified Drive Upload
- For **every rendered clip** (`clip_01.mp4`, `clip_02.mp4`, ...), automatically generate a separate matching `.txt` metadata file with a consistent basename (`clip_01.txt`, `clip_02.txt`, ...) ready for direct copy-paste to TikTok, YouTube Shorts, or Reels.
- Upload each `.txt` file into the **exact same Google Drive folder** as its video (`02_CLIP_MOTION/FINAL_CLIPS/{JOB_ID}/`).
- Every `.txt` file MUST include all 6 sections:
  - `Title:` engaging, relevant title
  - `Source:` YouTube/TikTok URL and/or speaker/creator name
  - `Context:` concise explanation of the clip's context and substance
  - `Description:` ready-to-paste short platform description
  - `Hashtags:` relevant topic hashtags
  - `Source Credit:` proper third-party source attribution
- **Mandatory Verification:** Never mark metadata as saved or a clip job as `uploaded` until BOTH the `.mp4` video and its matching `.txt` metadata file pass Google Drive existence, parent-folder, and exact byte-size verification.
