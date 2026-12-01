# Changelog — Clip-Motion Module (`clip-motion/CHANGELOG.md`)

## [1.0.0] — 2026-11-23
### Added
- Created `clip-motion/` directory architecture alongside existing `video-editor/` and `services/video-worker/`.
- Added `shared/job-manager/`, `shared/media-utils/`, and `shared/google-drive/` for dual-workflow orchestration, GPU render mutex (`RENDER_CONCURRENCY=1`), and non-duplicated Google Drive & Google Sheets provisioning.
- Installed and verified `faster-whisper 1.2.1`, `scenedetect 0.7.3`, and `find-skills`.
- Authored `viral-clip-intelligence/` skill (9 markdown specifications) in `.agents/skills/viral-clip-intelligence/` and synced to Hermes Agent.
- Created `clip-motion/design/` single source of truth with 6 automatic Design Presets.
- Deployed and activated `WF-CLIP-001` through `WF-CLIP-007` in n8n.
- Upgraded Hermes `cimosphere_client.py` to v3.0 with automatic intent detection (`route`), `clip`, `clip-status`, and `clip-feedback`.
