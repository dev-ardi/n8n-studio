---
name: cimosphere-video
description: Create, select from Google Sheets rows, and track Cimosphere AI educational videos with interactive Telegram choice bubbles and Dynamic Scene Director v2.0.
version: 2.0.0
author: Ardi (ardi), Hermes Agent
license: MIT
platforms: [linux, macos, windows]
metadata:
  hermes:
    tags: [video, cimosphere, n8n, telegram, automation, remotion, hyperframes]
    related_skills: []
---

# Cimosphere Video Skill (v2.0 — Dynamic Scene Director & Interactive Telegram Bubbles)

Produces visually diverse 9:16 Indonesian educational short-form videos (60–120s) featuring the **Cimosphere** blue astronaut engineer character (with animated pose cutouts, cloud speech bubbles, programmatic SVG/Hyperframes diagrams, ambient background music mashup, and automatic compression into `./video-editor/export/` before Google Drive `REVIEW` upload).

## When to Use

1. **Interactive Mode Selection (Default when user asks to create a video or says "buat video"):**
   - First run `cimosphere_client.py menu --send-telegram` to present interactive Telegram Bubble options asking whether the user wants to:
     - **[1] Generate Langsung dari Telegram (Paragraf Bebas)** — user writes any paragraph or topic directly in Telegram, and all 49 columns in Google Sheets (`CONTENT_QUEUE`) are automatically populated with the generated script, scenes, and video links.
     - **[2] Eksekusi dari Google Spreadsheet (`CONTENT_QUEUE`)** — user specifies which **Row number** (e.g. `Row 2`) or **Content ID** (e.g. `EDU-0001`, `CIM-001`) from the sheet to execute.
2. **Direct Paragraph / Topic Generation:**
   - If the user already wrote a full paragraph or explicit topic (e.g., *"Buatkan video Cimosphere tentang..."*), run `cimosphere_client.py request --paragraph "<teks lengkap user>"` (or `--topic "<topik>" --duration 90`).
3. **Spreadsheet Row / Content ID Execution:**
   - If the user chooses a spreadsheet row (e.g. *"Row 2"* or *"Eksekusi EDU-0001"*), run `cimosphere_client.py execute-row --row <nomor_baris>` or `--content-id <ID>`.
4. **Live Progress Tracking (%):**
   - If the user asks *"Sudah berapa persen?"* or *"Cek status video"*, run `cimosphere_client.py status --content-id latest` (or specific `CIM-002`). Always report `progress_percent` (`0%..100%`), `stage`, `progress_detail`, `./video-editor/export/` file path, and `drive_video_url`.

## How to Run (Always Use `cimosphere_client.py`)

Invoke the pre-built client script via `terminal` (do NOT write ad-hoc inline Python scripts):

- **Show Interactive Telegram Bubble Menu & Available Sheet Rows:**
  `terminal(command="python \"C:/Users/ardi/AppData/Local/hermes/skills/media/cimosphere-video/scripts/cimosphere_client.py\" menu --send-telegram", timeout=30)`
- **Generate Directly from a Free-Form Telegram Paragraph (Auto-fills all 49 Sheet columns & auto-increments CIM-002, CIM-003...):**
  `terminal(command="python \"C:/Users/ardi/AppData/Local/hermes/skills/media/cimosphere-video/scripts/cimosphere_client.py\" request --paragraph \"Buatkan video Cimosphere tentang bagaimana lubang hitam terbentuk, durasi 90 detik untuk pemula\"", timeout=60)`
- **Execute an Existing Row from Google Spreadsheet (`CONTENT_QUEUE`):**
  `terminal(command="python \"C:/Users/ardi/AppData/Local/hermes/skills/media/cimosphere-video/scripts/cimosphere_client.py\" execute-row --row 2", timeout=60)`
- **Check Live Progress Percentage (%) & Google Drive / Export Status:**
  `terminal(command="python \"C:/Users/ardi/AppData/Local/hermes/skills/media/cimosphere-video/scripts/cimosphere_client.py\" status --content-id latest", timeout=30)`

## Important Rules

- **Auto-Increment Content ID:** `cimosphere_client.py` automatically queries `/content/next-id` so new videos never collide with existing IDs (`CIM-001` -> `CIM-002` -> `CIM-003` -> ...) and never overwrite previous Google Drive folders.
- **Duration Clamping (60–120s):** In `--paragraph` or `execute-row` mode, durations outside 60–120s are automatically clamped to 60–120s so n8n never rejects the job.
- **Compressed Export Directory:** Every finished video is compressed via FFmpeg into `C:/Disk_O/real-project/n8n-studio/video-editor/export/{content_id}_final.mp4` before being uploaded to Google Drive `REVIEW/{content_id}/`.
