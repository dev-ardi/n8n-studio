# Engagement Scoring Specification (`engagement-scoring.md`)

## 6-Dimension Weighted Formula

Every candidate segment is evaluated across six dimensions on a `0–100` scale:

| Dimension | Key | Weight | Description |
| :--- | :--- | ---: | :--- |
| **Hook Strength** | `hook_score` | **25%** | Clarity, punchiness, and curiosity pull of the opening 3 seconds |
| **Emotional Impact** | `emotional_impact` | **20%** | Vocal energy, conviction, empathy, humor, or urgency |
| **Information Value** | `information_value` | **20%** | Density of actionable, educational, or insightful takeaways |
| **Story Completeness** | `story_completeness` | **15%** | Presence of full Hook → Context → Explanation → Payoff arc |
| **Curiosity Gap** | `curiosity_gap` | **10%** | Strength of the open loop that motivates watching to the end |
| **Visual Potential** | `visual_potential` | **10%** | Visual movement, scene variety, speaker expressiveness, diagram potential |

### Exact Formula

```text
Overall Score =
  (Hook × 0.25) +
  (Emotion × 0.20) +
  (Information × 0.20) +
  (Story × 0.15) +
  (Curiosity × 0.10) +
  (Visual × 0.10)
```

## Thresholds & Editorial Honesty
- **Default Selection Threshold:** `Overall Score >= 68.0` (configurable in `clip-motion/config/scoring.config.json`).
- **Context Safety Gate:** Any candidate with `story_completeness < 55` is automatically disqualified or expanded to include surrounding sentences, regardless of its `hook_score`.
- **Terminology Rule:** Always report scores as **Engagement Potential** or **Viral Potential Score** (prediction based on editorial, acoustic, and structural signals), never as a guarantee of views or virality.
