# PROJECT ARCHITECTURE — Cimosphere AI Content Studio (`n8n-studio`)

## Unified Ecosystem Overview

```text
                        TELEGRAM USER (Authorized ID)
                                     │
                                     ▼
                    HERMES AGENT (%LOCALAPPDATA%\hermes)
             Unified Client: cimosphere_client.py (v3.0 Intent Router)
                      │                                │
         [Intent: Interactive Video]        [Intent: Clip-Motion Clipper]
                      │                                │
                      ▼                                ▼
          WF_CIMOSPHERE_WEBHOOK_INGEST       WF-CLIP-001 — Telegram Intake
                      │                                │
                      ▼                                ▼
           WF_CIMOSPHERE_PRODUCTION          WF-CLIP-002 — Source Acquisition (yt-dlp)
          (9Router + Dynamic Scenes)                   │
                      │                                ▼
                      │                      WF-CLIP-003 — Faster-Whisper + Scene Analysis
                      │                                │
                      │                                ▼
                      │                      WF-CLIP-004 — Viral Clip Intelligence (6-Dim Score)
                      │                                │
                      ▼                                ▼
       ┌────────────────────────────────────────────────────────────────┐
       │     LOCAL VIDEO WORKER (:3001) + SHARED COMPUTE LOCK (GPU)     │
       │  • Workflow A: HeyGen HyperFrames v0.9.81 + OpenVoice v2 CUDA  │
       │  • Workflow B: FFmpeg 9:16 Reframe + ASS Word-Highlight Engine │
       └────────────────────────────────────────────────────────────────┘
                      │                                │
                      ▼                                ▼
        ./video-editor/export/CIM-NNN      ./clip-motion/export/final/CLIP-NNN/
                      │                                │
                      ▼                                ▼
       ┌────────────────────────────────────────────────────────────────┐
       │         GOOGLE DRIVE: CIMOSPHERE AI CONTENT STUDIO/            │
       │  ├── 01_INTERACTIVE_VIDEO/FINAL_EXPORTS/ & METADATA/           │
       │  │   └── CIMOSPHERE — INTERACTIVE VIDEO PRODUCTION TRACKER     │
       │  └── 02_CLIP_MOTION/FINAL_CLIPS/{CLIP-ID}/ & METADATA/         │
       │      └── CIMOSPHERE — CLIP MOTION PRODUCTION TRACKER           │
       └────────────────────────────────────────────────────────────────┘
```
