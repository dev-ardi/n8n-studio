# Hermes Agent Integration Guide (`clip-motion/docs/HERMES_INTEGRATION.md`)

## Single Hermes Agent for Two Content Systems
Hermes Agent (`%LOCALAPPDATA%\hermes`) serves as the single conversational orchestrator over Telegram. No second bot or second Hermes instance is created.

## Intent Routing Logic (`detect_user_intent` in `cimosphere_client.py`)
- **Clip-Motion Intent (`WF-CLIP-001`):**
  - Triggered when the message contains a video URL (`http://`, `https://`, `.mp4`) or clipping keywords (`clip`, `klip`, `potong`, `highlight`, `podcast`).
  - Extracts optional clip count (e.g., `"2 clip"` → `max_clips=2`, default `3`) and optional preset keyword (`podcast`, `edukasi`, `motivasi`, `cinematic`, `bisnis`, `minimalis`, default `auto`).
  - If user asks to clip a podcast/video without providing a URL yet, Hermes prompts only for the missing URL.
- **Interactive Video Intent (`WF_CIMOSPHERE_WEBHOOK_INGEST`):**
  - Triggered when the user asks to create or explain a topic (e.g., *"Buatkan video tentang gravitasi"*).

## CLI Commands Available to Hermes
```bash
# Auto-route any natural language Telegram message
python "C:/Users/ardi/AppData/Local/hermes/skills/media/cimosphere-video/scripts/cimosphere_client.py" route --message "<pesan user>"

# Direct Clip-Motion execution
python "C:/Users/ardi/AppData/Local/hermes/skills/media/cimosphere-video/scripts/cimosphere_client.py" clip --url "<URL>" --max-clips 3 --preset auto

# Check Clip-Motion status
python "C:/Users/ardi/AppData/Local/hermes/skills/media/cimosphere-video/scripts/cimosphere_client.py" clip-status --job-id latest-clip

# Record user feedback on a clip
python "C:/Users/ardi/AppData/Local/hermes/skills/media/cimosphere-video/scripts/cimosphere_client.py" clip-feedback --job-id CLIP-001 --clip-id clip_01 --approval approved --feedback "Hook bagus"
```
