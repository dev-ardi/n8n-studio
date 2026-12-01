# Timestamp Selection & Boundary Precision (`timestamp-selection.md`)

## Word-Level & Pause-Aware Cutting
1. **Snap to Word Boundaries:**
   - Always align `start_sec` to the exact `start` timestamp of the first word of the opening sentence (minus a `0.20s–0.30s` natural breath lead-in, clamped to `>= 0`).
   - Always align `end_sec` to the exact `end` timestamp of the final word of the closing sentence (plus a `0.35s–0.50s` tail buffer so the last syllable never feels clipped).
2. **Duration Window:**
   - Target duration: `18s – 65s` (hard bounds configurable: `min_duration_sec: 12`, `max_duration_sec: 90`).
   - For short source videos (`< 90s`), allow adaptive sub-segments (`12s – 35s`) so multiple distinct highlights can still be extracted cleanly.
3. **Zero Overlap Enforcement:**
   - Two selected clips must have `overlap_ratio < 0.15` (no more than 15% shared timeline). When two high-scoring candidates overlap, keep the higher `overall_score` candidate or merge them if the combined duration fits within `max_duration_sec`.
