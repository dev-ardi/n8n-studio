# Narrative Packaging & Category Mapping Rules

## 1. Complete Micro-Narrative Structure
Every auto-selected clip must follow a self-contained arc:
1. **Hook (0–4s):** Attention-grabbing opener straight from the speaker's strongest line.
2. **Setup / Context (4–12s):** Enough background that a cold viewer understands the stakes; reinforced by the concise `context_transition` banner (`0.25s–4.2s`).
3. **Core Insight / Escalation (12–45s):** The explanation, analogy, debate turn, or dramatic peak.
4. **Payoff / Landing (Last 3–8s):** Clean sentence ending on a punchline, revelation, or clear takeaway.

## 2. Word-Boundary Snapping & Pacing
- Always snap `start_sec` to the start of a clean spoken sentence/clause (`-0.20s` breathing lead-in).
- Always snap `end_sec` to the end of a completed thought (`+0.35s` natural tail-out).
- Enforce `max_overlap_ratio <= 0.15` across selected clips in the same job.

## 3. Automatic Category & Design Preset Mapping
| Transcript & Video Signals | Category | Design Preset | Typography & Highlight |
| :--- | :--- | :--- | :--- |
| Podcast, interview, Chronicles, talkshow, host-guest discussion | `podcast` | `podcast_highlight` | `Vogue` (`Bodoni Moda` fallback) + `Impact`, yellow highlight (`#FFE500`) with black active text (`#000000`) |
| Science, AI, tech, explainer, tutorial, data, business/finance | `education` | `educational_highlight` | `Press Start 2P`, bright blue highlight (`#00D4FF`) |
| Movie scene, film, cinema, trailer, dramatic storytelling | `movie` | `movie_clip` | `Luckiest Guy`, golden-yellow pop |

## 4. Attribution & Publish-Ready Metadata
- Never insert Cimosphere promotional CTAs.
- Always display subtle bottom `Source:` attribution and generate a matching copy-paste `.txt` metadata file (`clip_NN.txt`) verified in the same Google Drive folder.
