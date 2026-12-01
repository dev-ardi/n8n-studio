---
name: viral-clip-intelligence
description: Analyze long-form video transcripts, audio energy, and scene structure to identify high-engagement short-form video clips (15-90s, 9:16 vertical) with context preservation, 6-dimension engagement scoring, automatic design preset selection, and user feedback learning.
version: 1.0.0
author: Cimosphere AI Content Studio
license: MIT
platforms: [linux, macos, windows]
metadata:
  hermes:
    tags: [clipper, clip-motion, viral, highlights, shorts, tiktok, reels, youtube, cimosphere]
    related_skills: [cimosphere-video, cimosphere-hyperframes-design]
---

# Viral Clip Intelligence Skill (`viral-clip-intelligence`)

Equips Hermes Agent and the **Clip-Motion (`clip-motion/`)** engine with editorial intelligence to transform long-form videos (YouTube, TikTok, podcasts, lectures, interviews, or local recordings) into context-complete, high-retention 9:16 vertical short-form clips.

## Core Modules in This Skill

1. **[hook-detection.md](./hook-detection.md)** — Identifying opening statements, contrarian insights, curiosity gaps, and emotional peaks within the first 0–3 seconds of a candidate clip.
2. **[storytelling-analysis.md](./storytelling-analysis.md)** — Ensuring every candidate clip contains a complete micro-narrative (`Hook → Context → Conflict/Problem → Explanation → Payoff/Conclusion`).
3. **[engagement-scoring.md](./engagement-scoring.md)** — The 6-dimension weighted scoring formula (`0–100`) used to rank and filter clip candidates objectively as *engagement potential* (never claiming guaranteed virality).
4. **[context-preservation.md](./context-preservation.md)** — Strict editorial rules preventing out-of-context cutting that distorts the speaker's meaning.
5. **[timestamp-selection.md](./timestamp-selection.md)** — Word-boundary snapping, breath/pause padding (`+0.25s` lead-in, `+0.40s` tail-out), duration targeting (`18–75s`), and non-overlap enforcement.
6. **[editorial-guidelines.md](./editorial-guidelines.md)** — Content classification and automatic mapping to the 6 **Clip-Motion Design Presets** (`podcast_highlight`, `educational_highlight`, `motivational_highlight`, `cinematic_storytelling`, `business_finance`, `minimalist_premium`).
7. **[platform-optimization.md](./platform-optimization.md)** — Safe-zone layout compliance, loudness normalization (`-14 LUFS`), and platform pacing for YouTube Shorts, TikTok, and Instagram Reels.
8. **[feedback-learning.md](./feedback-learning.md)** — Recording user approvals, rejections, duration tweaks, and preset overrides to refine future candidate selection without silently mutating the core scoring formula.

---

## How Hermes Agent Uses This Skill

### 1. Intent Detection (Interactive Video vs. Clip-Motion)
- **Route to Interactive Video (`cimosphere-video`)** when the user asks to *create/explain a topic from scratch* with the Cimosphere astronaut character:
  - Example: *"Buatkan video tentang gravitasi"* or *"Jelaskan cara kerja neural network durasi 90 detik"*.
- **Route to Clip-Motion (`viral-clip-intelligence` + `cimosphere_client.py clip`)** when the user provides a *video URL / local video file* or asks to *clip / potong / ambil highlight*:
  - Example: *"Clip video ini: https://www.youtube.com/watch?v=XXXX"*
  - Example: *"Tolong ambil 3 highlight terbaik dari podcast ini dengan gaya podcast highlight"*

### 2. Sensible Defaults (Zero-Friction Execution)
When the user sends a video URL without extra parameters, execute immediately with sensible defaults:
- **Mode:** Auto-select best highlights (`--max-clips 3`)
- **Target Clip Duration:** `20–60` seconds (`min_duration=15`, `max_duration=75`)
- **Minimum Overall Score Threshold:** `68.0 / 100`
- **Design Preset:** `auto` (automatically selected per clip from content category)
- **Subtitle Language:** Auto-detected (`id` or `en`) with dynamic word highlighting

### 3. CLI Invocation from Hermes Agent

Always use the unified client script `cimosphere_client.py`:

- **Submit a Clip-Motion Job (URL or Local File):**
  ```bash
  python "C:/Users/ardi/AppData/Local/hermes/skills/media/cimosphere-video/scripts/cimosphere_client.py" clip --url "<VIDEO_URL_OR_PATH>" --max-clips 3 --preset auto
  ```
- **Check Clip-Motion Job Status & Candidates:**
  ```bash
  python "C:/Users/ardi/AppData/Local/hermes/skills/media/cimosphere-video/scripts/cimosphere_client.py" clip-status --job-id latest
  ```
- **Record User Feedback on a Generated Clip (Approval / Rejection / Preset Change):**
  ```bash
  python "C:/Users/ardi/AppData/Local/hermes/skills/media/cimosphere-video/scripts/cimosphere_client.py" clip-feedback --job-id CLIP-001 --clip-id clip_01 --approval approved --feedback "Hook sangat kuat, durasi pas"
  ```
