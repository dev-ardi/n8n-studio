# Installation & Environment Guide (`clip-motion/docs/INSTALLATION.md`)

## 1. Prerequisites & Verified Versions
- **OS:** Windows 11 (24 GB RAM, NVIDIA GeForce GTX 1050 4 GB VRAM)
- **Node.js:** `v25.6.1`
- **Python:** `3.11` (`C:\Users\ardi\AppData\Local\Programs\Python\Python311\python.exe`)
- **Docker:** `n8n` container listening on `http://localhost:5678`
- **9Router LLM:** Listening on `http://localhost:20128/v1` (`gemini/gemini-3.6-flash`, `gemini/gemini-3.5-flash-lite`)

## 2. Installed Python & Node Dependencies
- **Python 3.11 Packages:**
  - `yt-dlp==2026.10.26`
  - `faster-whisper==1.2.1` (`ctranslate2`, `huggingface-hub`, `tokenizers`, `onnxruntime`)
  - `scenedetect==0.7.3`
  - `torch==2.14.0+cu126`, `librosa==0.11.0`, `soundfile`, `pydub`, `openvoice` (editable)
- **Node.js Packages (`services/video-worker/package.json`):**
  - `hyperframes@0.9.81`, `gsap@3.14.2`
  - `@remotion/bundler@4.0.448`, `@remotion/renderer@4.0.448`
  - `ffmpeg-static@5.3.0`, `ffprobe-static@3.1.0`
- **Agent Skills:**
  - `find-skills` (`.agents/skills/find-skills/`)
  - `viral-clip-intelligence` (`.agents/skills/viral-clip-intelligence/` & `%LOCALAPPDATA%\hermes\skills\media\viral-clip-intelligence/`)
  - `cimosphere-hyperframes-design` (`.agents/skills/cimosphere-hyperframes-design/`)
  - `cimosphere-video` v3.0 (`%LOCALAPPDATA%\hermes\skills\media\cimosphere-video/`)

## 3. Starting Services
1. **Start Local Video Worker (Port 3001):**
   ```powershell
   node services/video-worker/server.js
   ```
2. **Deploy / Refresh n8n Clip-Motion Workflows:**
   ```powershell
   node clip-motion/scripts/build-n8n-workflows.js
   ```
