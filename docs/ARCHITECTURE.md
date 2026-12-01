# CIMOSPHERE AI VIDEO FACTORY — ARCHITECTURE

## 1. End-to-End Architecture

```text
TELEGRAM (Authorized User ID: <YOUR_TELEGRAM_USER_ID>)
    │
    ▼
EXISTING HERMES AGENT (`v0.23.0` + `cimosphere-video` Skill)
    │  HTTP POST http://localhost:5678/webhook/cimosphere/request
    │  Header: X-Cimosphere-Token
    ▼
N8N WEBHOOK INGEST (`WF_CIMOSPHERE_WEBHOOK_INGEST`)
    ├── 1. Verify X-Cimosphere-Token & Authorized Telegram User ID
    ├── 2. Validate Payload (`topic`, `duration_sec` 60–120s, `audience`, `language`)
    ├── 3. Enforce Idempotency & Allocate Unique Content ID (`CIM-001`, `CIM-002`, ...)
    ├── 4. Insert `QUEUED` Row into Google Sheets (`CONTENT-FACTORY` → `CONTENT_QUEUE`)
    ├── 5. Immediately Respond HTTP 200 (`QUEUED`) to Hermes
    └── 6. Trigger Asynchronous Production Sub-Workflow (`WF_CIMOSPHERE_PRODUCTION`)
            │
            ├──► 9ROUTER LLM (`http://host.docker.internal:20128/v1`)
            │       ├── Primary Model: `gemini/gemini-3.6-flash`
            │       ├── Generates 6-section Indonesian Script (Hook, Intro, Explanation, Examples, Conclusion, CTA)
            │       ├── Generates 6 Structured Scenes (`scene_id`, `narration`, `duration_sec`, `visual_description`, `character_action`, `on_screen_text`)
            │       └── Generates Title, Description, and Hashtags
            │
            ├──► GOOGLE SHEETS (`CONTENT_QUEUE` & `RUN_LOG`)
            │       └── Updates lifecycle: `QUEUED` → `GENERATING` → `RENDERING` → `REVIEW_PENDING` (or `FAILED`)
            │
            ├──► LOCAL VIDEO WORKER (`http://host.docker.internal:3001`)
            │       ├── Indonesian Voice-Over Generation (`edge-tts` `id-ID-ArdiNeural` + custom voice reference hook)
            │       ├── Subtitle / Caption Alignment (`subtitles.srt` & `subtitles.ass`)
            │       ├── Remotion 9:16 Scene Card Rendering (`1080x1920`, Cimosphere Blue Astronaut Character)
            │       ├── FFmpeg 30 FPS H.264 (`yuv420p`) + AAC Audio + Burned-in Subtitles + Thumbnail Extraction
            │       └── FFprobe Quality Control (`1080x1920`, `30 FPS`, `h264`, `aac`, `60–120s`)
            │
            ├──► GOOGLE DRIVE (`CONTENT-FACTORY / REVIEW / {content_id}/`)
            │       ├── `final_video.mp4`
            │       ├── `script.txt`
            │       ├── `thumbnail.jpg`
            │       └── `metadata.json`
            │
            └──► TELEGRAM NOTIFICATION
                    └── Sends completion summary + Google Drive review link (`webViewLink`)
```

---

## 2. Network & Execution Boundaries

| Component | Execution Context | Local Host Address | Docker Container (`n8n`) Address |
|---|---|---|---|
| **n8n** | Docker Container (`n8n`) | `http://localhost:5678` | `http://localhost:5678` |
| **9Router** | Windows Host (`node.exe`) | `http://localhost:20128/v1` | `http://host.docker.internal:20128/v1` |
| **Local Video Worker** | Windows Host (`node.exe`) | `http://127.0.0.1:3001` | `http://host.docker.internal:3001` |
| **Hermes Agent** | Windows Host (`python.exe`) | `%LOCALAPPDATA%\hermes` | Calls n8n at `http://localhost:5678` |

---

## 3. State Lifecycle (`CONTENT_QUEUE`)

```text
DRAFT
  │
  ▼
QUEUED ──► GENERATING ──► RENDERING ──► REVIEW_PENDING ──► APPROVED / REJECTED
  │            │              │               │
  └────────────┴──────────────┴───────────────┴──► FAILED (with error_stage & error_message)
```

- During the MVP, `REVIEW_PENDING` is the terminal automated state.
- Automatic social publishing to YouTube and TikTok is disabled (`PUBLISHING_ENABLED=false`, `YOUTUBE_ENABLED=false`, `TIKTOK_ENABLED=false`).

