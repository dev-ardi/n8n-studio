# n8n Workflow Guide (`clip-motion/docs/WORKFLOW_GUIDE.md`)

## Overview of Active Workflows

### Workflow A — Interactive Video Generator (Preserved)
- **`WF_CIMOSPHERE_WEBHOOK_INGEST`** (`POST /webhook/cimosphere/request`): Validates token/user, enqueues row, triggers async production.
- **`WF_CIMOSPHERE_PRODUCTION`** (`POST /webhook/cimosphere/produce`): Calls 9Router LLM, submits render job to `:3001/jobs/render`, polls completion, verifies QC, uploads to `01_INTERACTIVE_VIDEO/FINAL_EXPORTS/`, updates Sheets, and notifies Telegram.
- **`WF_CIMOSPHERE_STATUS`** (`GET /webhook/cimosphere/status`): Reports real-time progress percentage (`0%..100%`).

### Workflow B — Clip-Motion (`WF-CLIP-001` .. `WF-CLIP-007`)
1. **`WF-CLIP-001 — Telegram Intake`** (`POST /webhook/clip-motion/intake`):
   - Validates `source_url` and `X-Cimosphere-Token`, allocates `CLIP-NNN`, creates initial tracking row in Spreadsheet B (`Clip Jobs`), sends Telegram intake confirmation, and chains `WF-CLIP-002`.
2. **`WF-CLIP-002 — Source Acquisition`** (`POST /webhook/clip-motion/acquire`):
   - Detects platform (`youtube`, `tiktok`, `direct_url`, `local_file`), checks SHA-256 source cache, downloads via `yt-dlp`, probes streams via `ffprobe`, extracts thumbnail, and chains `WF-CLIP-003`.
3. **`WF-CLIP-003 — Transcription & Analysis`** (`POST /webhook/clip-motion/analyze`):
   - Extracts 16kHz mono WAV, runs `faster-whisper` with word timestamps, computes RMS vocal energy/emotion and PySceneDetect cuts, writes `transcript.json`, `transcript.txt`, `segments.json`, and chains `WF-CLIP-004`.
4. **`WF-CLIP-004 — Highlight Detection`** (`POST /webhook/clip-motion/highlights`):
   - Runs Viral Clip Intelligence (9Router LLM + 6-dimension weighted scoring formula), enforces context completeness and non-overlap, assigns Design Preset, writes `highlights.json`, and chains `WF-CLIP-005`.
5. **`WF-CLIP-005 — Rendering`** (`POST /webhook/clip-motion/render`):
   - Renders each selected clip to `1080×1920 @ 30 FPS (H.264/AAC)` with dynamic word-highlighted ASS captions, opening hook banner, bottom CTA pill, and `-16 LUFS` loudness normalization, then chains `WF-CLIP-006`.
6. **`WF-CLIP-006 — Quality Control`** (`POST /webhook/clip-motion/qc`):
   - Evaluates 10 mandatory QC checks per clip. Blocks delivery if any clip fails QC; chains `WF-CLIP-007` when all pass.
7. **`WF-CLIP-007 — Delivery`** (`POST /webhook/clip-motion/deliver`):
   - Uploads clips and `metadata.json` to `02_CLIP_MOTION/FINAL_CLIPS/{JOB_ID}/`, updates all sheets in `CIMOSPHERE — CLIP MOTION PRODUCTION TRACKER`, sends Telegram summary, and cleans temporary files.
