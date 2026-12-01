# Clip-Motion Design System (`clip-motion/docs/DESIGN_SYSTEM.md`)

All visual rendering decisions in `clip-motion/services/subtitle-engine/` and `clip-motion/services/clip-renderer/` read directly from `clip-motion/design/` and `clip-motion/config/design.config.json`.

## 1. Vertical 9:16 Safe-Zone Layout (`1080 × 1920`)
- **Top Status Exclusion (`y: 0–140px`)**
- **Top Category Badge & Hook Banner (`y: 150–310px`)**
- **Main Visual Stage (`y: 320–1340px`)**:
  - Landscape sources (`16:9`): Centered `1080px` high-clarity frame over a Gaussian-blurred (`boxblur=24:2`), darkened (`brightness=-0.24`) `1080×1920` backdrop.
  - Vertical sources (`9:16`): Native `1080×1920` fill with top and bottom contrast vignettes.
- **Dynamic Word-Highlighted Subtitle Zone (`y: 1360–1610px`, `x: 70–940px`)**:
  - 4 words per cue, active spoken word highlighted in preset accent color (`108%` scale pop), safe from right-side platform buttons (`x > 940px`).
- **Bottom CTA Pill (`y: 1630–1730px`)**:
  - Non-intrusive engagement callout positioned safely above the bottom 180px platform UI margin.

## 2. The 6 Automatic Design Presets
1. `podcast_highlight` (`#F59E0B` warm amber)
2. `educational_highlight` (`#38BDF8` cyan / `#FACC15` gold)
3. `motivational_highlight` (`#10B981` emerald)
4. `cinematic_storytelling` (`#E11D48` crimson)
5. `business_finance` (`#22C55E` executive green)
6. `minimalist_premium` (`#F8FAFC` monochrome ivory)

## 3. Audio Processing Chain
- High-pass filter at `80 Hz` + vocal presence boost at `3.2 kHz (+1.8 dB)`
- EBU R128 loudness normalization (`loudnorm=I=-16:TP=-1.5:LRA=11`)
- Smooth `0.20s` audio/video fade-in and `0.35s` fade-out
