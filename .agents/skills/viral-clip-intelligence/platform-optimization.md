# Platform Optimization (`platform-optimization.md`)

## Vertical 9:16 Safe Zones (`1080 × 1920`)
To ensure compatibility across **TikTok**, **YouTube Shorts**, and **Instagram Reels**:
- **Top Safe Zone (`y: 0–140px`):** Reserved for platform status bar & search bar. Place top hook banner at `y: 150–310px`.
- **Center Visual Stage (`y: 320–1320px`):** Main video frame (either smart 9:16 center/face crop or 16:9 high-clarity frame over darkened blurred 9:16 background glass canvas).
- **Right Edge UI Margin (`x: 940–1080px, y: 950–1700px`):** Reserved for platform Like/Comment/Share buttons. Keep text margins inside `x: 64–940px`.
- **Dynamic Subtitle Zone (`y: 1360–1620px`):** Active word-highlighted captions with dark pill background (`>= 7:1` contrast ratio).
- **Bottom Safe Zone (`y: 1630–1740px` for CTA pill; `y: 1740–1920px` kept clear for platform caption/audio ticker).**

## Technical Output Spec
- **Resolution:** `1080 × 1920` (`9:16`), `SAR 1:1`, `DAR 9:16`
- **Frame Rate:** `30 FPS` constant
- **Video Codec:** `H.264 (libx264)`, `yuv420p`, `CRF 21–23`, `+faststart`
- **Audio Codec:** `AAC`, `44.1 kHz`, stereo, loudness-normalized (`loudnorm=I=-16:TP=-1.5:LRA=11`)
