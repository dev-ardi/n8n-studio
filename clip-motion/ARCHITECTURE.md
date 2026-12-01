# Clip-Motion Module Architecture (`clip-motion/ARCHITECTURE.md`)

```text
TELEGRAM USER
   │
   ▼
HERMES AGENT (Unified Orchestrator: cimosphere_client.py)
   ├── Intent A: "Buatkan video tentang..." ──► WF_CIMOSPHERE_WEBHOOK_INGEST (Interactive Video)
   └── Intent B: "Clip video ini https://..." ─► WF-CLIP-001 — Telegram Intake (Clip-Motion)
                                                   │
                                                   ▼
                                            WF-CLIP-002 — Source Acquisition (yt-dlp + Cache)
                                                   │
                                                   ▼
                                            WF-CLIP-003 — Transcription & Analysis (Faster-Whisper + RMS + PySceneDetect)
                                                   │
                                                   ▼
                                            WF-CLIP-004 — Highlight Detection (9Router LLM + 6-Dim Scoring + Feedback Memory)
                                                   │
                                                   ▼
                                            WF-CLIP-005 — Rendering (9:16 1080x1920 + ASS Word Highlights + Loudnorm)
                                                   │
                                                   ▼
                                            WF-CLIP-006 — Quality Control (10 Mandatory Verification Gates)
                                                   │
                                                   ▼
                                            WF-CLIP-007 — Delivery (Google Drive 02_CLIP_MOTION + Tracker Sheet B + Telegram)
```
