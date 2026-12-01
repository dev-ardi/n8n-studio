# Clip-Motion Visual & Editorial Guidelines

## 1. Visual Identity & Attribution Principles
- **Clarity First:** Every clip must communicate its topic immediately via a top category tag + hook headline (`y: 145–290px`) and high-contrast FULL CAPSLOCK active-word subtitles (`y: 1350–1610px`).
- **No Cimosphere Promotional CTA:** Never include *"Follow Cimosphere"*, *"Ikuti Cimosphere"*, or brand self-promotion overlays/VO in `clip-motion/`.
- **Mandatory Source Attribution:** Always display the third-party YouTube/TikTok URL and/or speaker name in small, crisp, unobtrusive text at the bottom (`MarginV: 195`, below main subtitles).
- **HD 9:16 Quality (`1080 × 1920 @ 30 FPS`):**
  - Encoded with H.264 `high` profile, `-crf 18`, `-maxrate 10M -bufsize 20M`, `lanczos` scaling, subtle foreground sharpening, and AAC `192k` @ `48 kHz`.
  - No blur on foreground content; blurred backdrop is used strictly behind 16:9 landscape frames.

## 2. Category Typography & Highlight Rules (ALL SUBTITLES FULL CAPSLOCK)
1. **Movie Clip (`movie_clip` / `cinematic_storytelling`)** — Font **`Luckiest Guy`** (fallback: `Impact`), crisp black outline, energetic golden highlight.
2. **Educational Clip (`educational_highlight` / `business_finance`)** — Font **`Press Start 2P`** (fallback: `Consolas`), **bright blue highlight** (`#00D4FF`).
3. **Podcast Clip (`podcast_highlight` / `motivational_highlight` / `minimalist_premium`)** — Combination of **`Vogue`** (fallback: `Bodoni Moda`) and **`Impact`**, with **yellow highlight** (`#FFE500`) where the active highlighted text changes to **black** (`#000000`).

## 3. Mandatory Safe Zones (`1080 × 1920`)
- **Top Status Exclusion (`y: 0–140px`)**: Keep clear of text.
- **Top Hook Banner (`y: 145–305px, x: 60–1020px`)**: Category tag + concise hook headline (`<= 8 words`).
- **Main Visual Stage (`y: 320–1340px`)**: Crisp HD speaker / video content.
- **Subtitle Zone (`y: 1350–1610px, x: 70–950px`)**: FULL CAPSLOCK category-styled dynamic captions.
- **Source Attribution Footer (`y: 1685–1735px, x: 70–950px`)**: Small, readable `Source: ...` credit without obstructing subtitles.
- **Right & Bottom Platform UI Exclusion (`x: 940–1080px` and `y: 1740–1920px`)**: Reserved for TikTok / Shorts / Reels UI buttons.
