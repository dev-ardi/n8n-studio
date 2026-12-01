# Skills Documentation (`clip-motion/docs/SKILLS_DOCUMENTATION.md`)

## 1. `viral-clip-intelligence` Skill
Installed in both:
- Workspace: `.agents/skills/viral-clip-intelligence/`
- Hermes Agent: `C:\Users\ardi\AppData\Local\hermes\skills\media\viral-clip-intelligence\`

### Files Included
- `SKILL.md` — Core instructions, intent routing, and CLI usage
- `hook-detection.md` — 9 opening hook archetypes and anti-filler rules
- `storytelling-analysis.md` — Micro-narrative arc (`Hook → Context → Conflict → Explanation → Payoff`)
- `engagement-scoring.md` — 6-dimension weighted formula (`0.25 / 0.20 / 0.20 / 0.15 / 0.10 / 0.10`)
- `context-preservation.md` — Conditional/negation integrity and anti-distortion safeguards
- `timestamp-selection.md` — Word-boundary snapping, breath buffers, and `<15%` overlap rules
- `editorial-guidelines.md` — Content category to Design Preset mapping
- `platform-optimization.md` — 1080×1920 safe zones and `-16 LUFS` audio standards
- `feedback-learning.md` — Adaptive preference memory (`clip-motion/config/feedback-memory.json`)

## 2. `find-skills` Evaluation Report
Installed via:
```bash
npx skills add https://github.com/vercel-labs/skills --skill find-skills
```
Location: `.agents/skills/find-skills/SKILL.md`

### Evaluated Community Skills
| Skill Package | Installs | Evaluation & Decision |
| :--- | ---: | :--- |
| `heygen-com/hyperframes@hyperframes` | 1.6M | **Installed & Active** — Official HeyGen deterministic 30 FPS HTML/CSS/GSAP video engine used by Workflow A |
| `affaan-m/ecc@video-editing` | 18.9K | **Evaluated (Reference)** — General FFmpeg patterns already covered by our native `shared/media-utils/` |
| `melvynx/video-agent-skills@clips` | 2.3K | **Evaluated (Not Installed)** — Tailored for Remotion TS templates; our custom `viral-clip-intelligence` provides tighter Indonesian + 9Router + Hermes integration |
| Low-install skills (`<100` installs) | <100 | **Rejected** per security & quality guidelines in `find-skills` |
