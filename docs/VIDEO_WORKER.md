# LOCAL VIDEO WORKER — REMOTION + FFMPEG + VOICE

**Directory:** `services/video-worker/`  
**Host Endpoint:** `http://127.0.0.1:3001`  
**Container Endpoint:** `http://host.docker.internal:3001`

---

## 1. Overview & Hardware Optimization

Designed specifically for Windows 11 with an NVIDIA GeForce GTX 1050 (4 GB VRAM) and 24 GB RAM:
- **Single Concurrency Queue (`RENDER_CONCURRENCY=1`):** Processes one video render job at a time to prevent GPU/RAM contention.
- **No Heavy Diffusion or Local LLM Weights:** Uses Remotion (`@remotion/bundler`, `@remotion/renderer`) to render 1080×1920 vertical scene compositions featuring the **Cimosphere** blue astronaut engineer character (`assets/cimosphere/cimosphere-no-bg.png`), combined with FFmpeg (`libx264`, `yuv420p`, `30 FPS`, `aac` 192 kbps) and burned-in synchronized Indonesian `.ass` subtitles.
- **Indonesian Voice-Over Synthesis:** Uses `edge-tts` (`id-ID-ArdiNeural`) with word/sentence boundary timing extraction (`subtitles.srt` & `subtitles.ass`), and exposes a `VOICE_REFERENCE_PATH` hook for custom 44.1/48 kHz mono `.wav` voice cloning models.

---

## 2. HTTP API Endpoints

### `GET /health`
Returns worker status, active job ID, queue length, Remotion bundle status, FFmpeg/FFprobe availability, and Cimosphere character asset readiness.

### `POST /jobs/render`
Enqueues a new asynchronous video render job.
- **Request Body:**
  ```json
  {
    "content_id": "CIM-001",
    "topic": "Bagaimana AI Agent bekerja",
    "angle": "Penjelasan untuk pemula",
    "audience": "Pemula",
    "language": "id",
    "duration_sec": 90,
    "tone": "Edukasi santai",
    "cta": "Ikuti Cimosphere untuk belajar AI",
    "hook": "Pernah kebayang punya asisten digital yang bisa mikir dan kerja sendiri?",
    "narration": "...",
    "scenes": [
      {
        "scene_id": 1,
        "duration_sec": 15,
        "narration": "...",
        "visual_description": "...",
        "character_action": "...",
        "on_screen_text": "APA ITU AI AGENT?"
      }
    ]
  }
  ```
- **Response (`202 Accepted`):**
  ```json
  {
    "success": true,
    "job_id": "job_CIM-001_...",
    "content_id": "CIM-001",
    "status": "QUEUED",
    "stage": "QUEUED",
    "status_url": "/jobs/job_CIM-001_..."
  }
  ```

### `GET /jobs/:job_id`
Returns current status (`QUEUED`, `PREPARING_ASSETS`, `VOICE_GENERATING`, `RENDERING`, `VALIDATING`, `COMPLETED`, `FAILED`, `CANCELLED`), FFprobe QC report (`width: 1080`, `height: 1920`, `fps: 30`, `video_codec: "h264"`, `audio_codec: "aac"`, `duration_sec`), and output artifact paths.

### `POST /jobs/:job_id/cancel`
Cancels a queued or running job.

### `POST /drive/upload`
Uploads `final_video.mp4`, `script.txt`, `thumbnail.jpg`, and `metadata.json` from `data/media/{content_id}/final/` into Google Drive `REVIEW/{content_id}/` and returns `drive_folder_id`, `drive_file_id`, and `drive_video_url`.

---

## 3. Output Artifacts (`data/media/{content_id}/final/`)

Every completed job produces:
1. `final_video.mp4` (`1080x1920`, `30 FPS`, `H.264`, `AAC`, `60–120s`)
2. `script.txt` (complete Indonesian voice-over script and scene plan)
3. `thumbnail.jpg` (`1080x1920` JPEG cover frame)
4. `metadata.json` (complete job metadata + FFprobe QC metrics)

