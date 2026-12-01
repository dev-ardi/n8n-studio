# Clip-Motion Design System (`clip-motion/design/`)

> **Single Source of Truth** for all visual, typographic, subtitle, CTA, layout, and audio design decisions in the **Clip-Motion (`clip-motion/`)** short-form video clipping engine.

## Directory Map

| Path | Responsibility |
| :--- | :--- |
| [`brand-guidelines.md`](./brand-guidelines.md) | Cimosphere AI Content Studio visual identity, safe-zone contract, and editorial standards |
| [`layout/vertical-9x16.json`](./layout/vertical-9x16.json) | 1080×1920 pixel coordinate system, speaker framing modes, and platform UI exclusion margins |
| [`subtitle/subtitle-spec.json`](./subtitle/subtitle-spec.json) | Dynamic word-highlight ASS/HTML subtitle styling, chunk sizing (3–6 words), and readability rules |
| [`typography/typography.json`](./typography/typography.json) | Font families, weights, line heights, and responsive scaling rules |
| [`color-palette/palettes.json`](./color-palette/palettes.json) | Color tokens for all 6 Design Presets |
| [`background/backgrounds.json`](./background/backgrounds.json) | Blurred 9:16 glass canvas, dark vignette, and grid backdrop specifications |
| [`sound-design/audio-spec.json`](./sound-design/audio-spec.json) | EBU R128 / `-16 LUFS` loudness normalization, ambient BGM ducking (`-16dB` to `-20dB`), and voice clarity EQ |
| [`transitions/transitions.json`](./transitions/transitions.json) | Smooth lead-in/out fades, zoom punch-ins on hook peaks, and badge entrance animations |
| [`cta/cta-rules.json`](./cta/cta-rules.json) | Opening hook banner, non-intrusive lower CTA pill, and category-specific engagement prompts |
| [`templates/presets.json`](./templates/presets.json) | Complete definitions for the 6 automatic Design Presets |
| [`references/README.md`](./references/README.md) | Reference alignment with `./video-editor/reference/video-content-reference-1..4.mp4` |
