# Feedback Learning System (`feedback-learning.md`)

## Purpose
Hermes Agent and Clip-Motion record user feedback on generated clips to continuously improve candidate ranking, preferred duration, hook style, and design preset selection without silently mutating the core scoring formula.

## Feedback Storage & Schema
Feedback is persisted in two places:
1. Local adaptive profile: `clip-motion/config/feedback-memory.json`
2. Cloud tracking sheet: **Spreadsheet B (`CIMOSPHERE — CLIP MOTION PRODUCTION TRACKER`) → Sheet 3: `Clip Performance & Feedback`**

### Recorded Signals
- `approved_clips`: List of approved clip descriptors (`job_id`, `clip_id`, `duration_sec`, `design_preset`, `hook_archetype`, `overall_score`).
- `rejected_clips`: List of rejected clips and rejection reason (e.g., *"terlalu panjang"*, *"kurang konteks"*, *"hook kurang kuat"*).
- `preferred_duration_range`: Moving average of approved clip durations.
- `preferred_design_presets`: Frequency map of user-approved presets per content category.
- `scoring_version`: Version identifier (`v1.0.0`) — core weights (`0.25 / 0.20 / 0.20 / 0.15 / 0.10 / 0.10`) remain locked unless a new version is explicitly bumped and logged in `CHANGELOG.md`.
