---
name: transcript-clip-curator
description: Curate and select the most compelling, context-complete short-form vertical video clips automatically from a long-form video's transcript, audio energy, and scene structure whenever the user does NOT specify exact manual timestamps. Use this skill whenever the user sends a YouTube URL, TikTok URL, podcast link, movie/educational video, or local video asking to "ambil klip terbaik", "carikan highlight menarik", "clip otomatis", or clips a video without giving start/end seconds — ensuring every chosen clip reads like a captivating standalone text/story when packaged into a 9:16 vertical clip.
version: 1.0.0
author: Cimosphere AI Content Studio
license: MIT
platforms: [linux, macos, windows]
metadata:
  hermes:
    tags: [clip-motion, auto-clip, transcript, highlight-curation, storytelling, podcast, education, movie, shorts, tiktok]
    related_skills: [viral-clip-intelligence, cimosphere-video]
---

# Transcript Clip Curator (`transcript-clip-curator`)

When a user sends a video link or file **without specifying exact timestamps** (e.g., *"buatkan 3 klip terbaik dari podcast ini"* or simply drops a YouTube URL), this skill governs how `clip-motion` reads the transcript like an editorial producer and selects the strongest standalone moments to package as 9:16 HD vertical clips.

## Why Text-First Transcript Curation Matters

Great short-form clips work even if you read their transcript as plain text. If an excerpt only makes sense when you watched the previous 10 minutes of the podcast, viewers swipe away in 2 seconds. Conversely, when a 20–60 second transcript excerpt opens with tension, curiosity, or a vivid question, builds a clear point or conversational spark, and lands on an insight or punchline, packaging it with dynamic FULL CAPSLOCK subtitles and HD framing turns it into a high-retention clip.

## Bundled Resources

- **[assets/curation-rules.json](./assets/curation-rules.json)** — Machine-readable curation weights, Indonesian & English transcript interaction signals, dangling-opener penalties, duration targets, and category rules loaded directly at runtime by `clip-motion/services/highlight-detection/index.js`.
- **[references/transcript-interaction-patterns.md](./references/transcript-interaction-patterns.md)** — Detailed taxonomy of high-engagement text/transcript patterns (Q&A sparks, contrarian hooks, analogies, emotional turns, mic-drop payoffs).
- **[references/narrative-packaging-rules.md](./narrative-packaging-rules.md)** — Rules for complete micro-narratives, boundary snapping, avoiding out-of-context cuts, and matching output categories (`podcast_highlight`, `educational_highlight`, `movie_clip`).
- **[evals/evals.json](./evals/evals.json)** — Test cases for verifying automatic transcript-driven clip selection.

## Automatic Clip Selection Workflow (No Manual Timestamps)

1. **Check for Manual Timestamps First:**
   - If the user explicitly gave timestamps (e.g., `01:06:00 - 01:08:00`), defer strictly to **Manual Timestamp Mode** (`AGENTS.md` Part 3.3). Never override user timestamps.
   - If **no** timestamps were given, activate **Transcript Clip Curator Mode**.

2. **Apply the Standalone Text Test to the Transcript:**
   - Scan timestamped segments (`faster-whisper` word timestamps + RMS vocal energy + scene cuts).
   - Form sentence-aligned candidate windows (`18–65s` target; proportionally shorter if the source video is under 60s).
   - Evaluate every candidate window on 6 weighted editorial dimensions + **Transcript Interaction Signals** defined in `assets/curation-rules.json`:
     1. **Opening Hook Strength (`25%`):** First 3–4 seconds must grab attention via a sharp question, contrarian claim, surprising fact, or tension statement.
     2. **Emotional & Conversational Impact (`20%`):** Natural interaction, debate tension, humor, empathy, direct audience address, or vocal energy spikes.
     3. **Information & Quotable Value (`20%`):** Concrete numbers, memorable analogies, clear frameworks, or philosophical insights people want to save or share.
     4. **Story & Context Completeness (`15%`):** Contains a complete micro-arc (`Hook → Setup/Context → Insight/Twist → Payoff`) so a cold viewer understands immediately.
     5. **Curiosity Gap (`10%`):** Creates an open loop early that is resolved before the clip ends.
     6. **Visual & Pacing Potential (`10%`):** Speaker expressiveness, scene rhythm, and clean rhythm for FULL CAPSLOCK active-word captions.

3. **Reject Weak & Out-of-Context Cuts:**
   - Penalize or shift openings that start with dangling references (*"nah itu dia"*, *"seperti yang tadi saya bilang"*, *"terus habis itu"*).
   - Never cut mid-word or mid-clause; snap start/end cleanly to word/sentence boundaries with `+0.20s` lead-in and `+0.35s` tail-out breathing room.
   - Enforce non-overlap (`overlapRatio <= 0.15`) so multi-clip batches (e.g., 3 or 5 clips) cover genuinely distinct highlights.

4. **Package According to Content Category (`AGENTS.md` 3.5–3.8):**
   - Classify each selected clip into its matching category & typography preset:
     - **Podcast Clip (`podcast_highlight`)**: `Vogue`/`Bodoni Moda` + `Impact`, yellow highlight + black active text.
     - **Educational Clip (`educational_highlight`)**: `Press Start 2P`, bright blue highlight (`#00D4FF`).
     - **Movie Clip (`movie_clip`)**: `Luckiest Guy`, energetic golden highlight.
   - Always output HD `1080×1920 @ 30 FPS`, FULL CAPSLOCK subtitles, subtle bottom **Source Attribution** (never Cimosphere promo CTA), and a dedicated copy-paste `.txt` metadata file (`clip_NN.txt`) verified in the same Google Drive folder.

## Output Contract per Selected Clip

Every curated clip candidate written to `highlights.json` must record:
- `start_sec`, `end_sec`, `duration_sec` (snapped to clean word boundaries)
- `topic`, `hook_description` (4–8 punchy words), `context_transition` (1 concise orienting sentence)
- `content_category`, `design_preset`
- `interaction_signals` (list of transcript signals detected, e.g., `["question_hook", "contrast_tension", "payoff_conclusion"]`)
- `standalone_text_score` (`0–100`) and `overall_score` (`0–100`)
- `reasoning` (clear human-readable explanation of why this transcript moment works as a standalone video clip)
