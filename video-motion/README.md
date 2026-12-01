# Video-Motion (`video-motion/`) — Animation Video Generation Workspace

Workspace for **Pipeline A: Animation Video Generation** in `CIMOSPHERE AI CONTENT STUDIO`.

## Directory Structure
- `config/cta.config.json` — Configurable CTA rules decoupled from narrative subtitles
- `scripts/` — CLI entrypoints for animation generation & cleanup
- `scene-director/` — Dynamic Scene Director bridge
- `asset-engine/` — Contextual SVG & HyperFrames asset generation bridge
- `scene-renderers/` — Scene composition bridge
- `assets/character/` — Protected Cimosphere character pose cutouts (`*-no-bg.png`)
- `assets/backgrounds/` — Background presets
- `assets/generated/` — Per-scene contextual generated SVGs (auto-cleaned after verified Drive upload)
- `assets/master/` — Protected master brand & SVG templates
- `audio/` — Voice-over & BGM synthesis workspace
- `temporary/` — Intermediate render files (auto-cleaned after verified Drive upload)
- `export/` — Final rendered MP4 packages prior to verified Google Drive upload & cleanup
