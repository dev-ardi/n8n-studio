# Clip-Motion (`clip-motion/`) — Cimosphere AI Content Studio

Automated short-form vertical (`9:16`, `1080×1920 @ 30 FPS`) highlight clipper & motion reframing module integrated into **Cimosphere AI Content Studio (`n8n-studio`)**.

## Key Features
- **Multi-Source Acquisition (`yt-dlp` + FFprobe):** Supports YouTube, TikTok, direct MP4 URLs, and local studio video files with SHA-256 source cache deduplication.
- **Multimodal Transcription & Analysis:** Combines `faster-whisper` (word-level timestamps, automatic language detection, confidence scores), acoustic RMS energy/emotion profiling (`soundfile`/`numpy`), and visual scene cut detection (`PySceneDetect`).
- **Viral Clip Intelligence (`viral-clip-intelligence` skill):** 6-dimension weighted engagement scoring (`Hook 25%`, `Emotion 20%`, `Information 20%`, `Story Completeness 15%`, `Curiosity Gap 10%`, `Visual Potential 10%`), strict context preservation, non-overlap filtering, and user feedback learning.
- **Design System (`clip-motion/design/`):** 6 automatic Design Presets (`podcast_highlight`, `educational_highlight`, `motivational_highlight`, `cinematic_storytelling`, `business_finance`, `minimalist_premium`) with dynamic word-highlighted ASS captions, opening hook banner, non-intrusive CTA pill, and `-16 LUFS` loudness normalization.
- **7 Modular n8n Workflows (`WF-CLIP-001` .. `WF-CLIP-007`):** Full stage orchestration from Telegram intake to 10-gate Quality Control and Google Drive + Google Sheets delivery.
