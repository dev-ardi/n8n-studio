# Architecture Specification (`clip-motion/docs/ARCHITECTURE.md`)

## Dual-Workflow Studio Architecture
**Cimosphere AI Content Studio** runs two isolated yet infrastructure-sharing production pipelines under one Hermes Agent and one n8n instance:

| Component | Workflow A: Interactive Video Generator | Workflow B: Automation Clipper (`clip-motion/`) |
| :--- | :--- | :--- |
| **Job ID Namespace** | `CIM-001`, `CIM-002`, `CIM-005`, ... | `CLIP-001`, `CLIP-002`, ... |
| **Hermes Entry Command** | `cimosphere_client.py request --paragraph "..."` | `cimosphere_client.py clip --url "..."` |
| **n8n Workflows** | `WF_CIMOSPHERE_WEBHOOK_INGEST`, `WF_CIMOSPHERE_PRODUCTION`, `WF_CIMOSPHERE_STATUS` | `WF-CLIP-001` through `WF-CLIP-007` |
| **Rendering Engine** | HeyGen HyperFrames v0.9.81 (HTML/CSS/GSAP 30 FPS) + Remotion fallback + OpenVoice v2 | FFmpeg 9:16 vertical reframe/blur-stage + ASS dynamic word-highlight subtitle engine + EBU R128 loudnorm |
| **Local Export Path** | `video-editor/export/{CIM-ID}_final.mp4` | `clip-motion/export/final/{CLIP-ID}/clip_01.mp4` |
| **Google Drive Path** | `CIMOSPHERE AI CONTENT STUDIO/01_INTERACTIVE_VIDEO/FINAL_EXPORTS/` | `CIMOSPHERE AI CONTENT STUDIO/02_CLIP_MOTION/FINAL_CLIPS/{CLIP-ID}/` |
| **Google Spreadsheet** | `CIMOSPHERE — INTERACTIVE VIDEO PRODUCTION TRACKER` | `CIMOSPHERE — CLIP MOTION PRODUCTION TRACKER` |

## Concurrency & Resource Isolation
Both workflows share `shared/job-manager/index.js`, which enforces a single heavy-compute lock (`acquireComputeLock`) so concurrent requests queue safely without exceeding the 4 GB VRAM budget of the NVIDIA GeForce GTX 1050.
