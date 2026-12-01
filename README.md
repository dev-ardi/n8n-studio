# Cimosphere AI Video Factory

Local AI-powered educational short-form video factory (60–120s, 9:16 vertical, Indonesian) featuring **Cimosphere** — the blue astronaut daily engineer.

## Architecture

```text
Telegram (Authorized User)
  └──► Hermes Agent (`cimosphere-video` skill)
         └──► n8n Webhook (`POST /webhook/cimosphere/request`)
                ├──► 9Router LLM (`gemini/gemini-3.6-flash`) — Indonesian script, 6 scenes & metadata
                ├──► Google Sheets (`CONTENT-FACTORY` → `CONTENT_QUEUE` & `RUN_LOG`)
                ├──► Local Video Worker (`Remotion` + `FFmpeg` + `edge-tts` `id-ID-ArdiNeural`)
                └──► Google Drive (`CONTENT-FACTORY/REVIEW/{content_id}/`)
                       ├── `final_video.mp4` (1080×1920, 30 FPS, H.264 + AAC)
                       ├── `script.txt`
                       ├── `thumbnail.jpg`
                       └── `metadata.json`
```

## Quick Start

1. **Start n8n (Docker Desktop):**
   ```powershell
   docker compose up -d n8n
   ```
2. **Start Local Video Worker:**
   ```powershell
   node services/video-worker/server.js
   ```
3. **Submit a Video Job via Hermes Skill CLI (or Telegram):**
   ```powershell
   python "services/hermes-skill/cimosphere-video/scripts/cimosphere_client.py" request `
     --topic "Bagaimana AI Agent bekerja?" `
     --duration 90 `
     --audience "Pemula" `
     --tone "Edukasi santai"
   ```
4. **Check Job Status:**
   ```powershell
   python "services/hermes-skill/cimosphere-video/scripts/cimosphere_client.py" status --content-id "CIM-001"
   ```

## Documentation & Reports

- [Architecture](docs/ARCHITECTURE.md)
- [Environment Configuration](docs/ENVIRONMENT_CONFIGURATION.md)
- [Google Sheets & Drive Integration](docs/GOOGLE_INTEGRATION.md)
- [Hermes Agent & Telegram Integration](docs/HERMES_INTEGRATION.md)
- [n8n Workflows](docs/N8N_WORKFLOWS.md)
- [Local Video Worker](docs/VIDEO_WORKER.md)
- [Testing Guide & Results](docs/TESTING.md)
- [Initial Workspace Audit](reports/INITIAL_AUDIT.md)
- [Implementation Plan](reports/IMPLEMENTATION_PLAN.md)
- [CONTENT_QUEUE Schema Audit](reports/CONTENT_QUEUE_AUDIT.md)
- [Final Implementation Report](reports/FINAL_IMPLEMENTATION_REPORT.md)

