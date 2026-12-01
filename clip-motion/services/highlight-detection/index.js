'use strict';

/**
 * Clip-Motion Viral Clip Intelligence & Transcript-Curated Highlight Detection Service
 * (`clip-motion/services/highlight-detection/index.js`)
 *
 * Implements AGENTS.md Part 3.2 & Part 3.3 powered by the `transcript-clip-curator` skill
 * (`.agents/skills/transcript-clip-curator/assets/curation-rules.json`):
 *  - Automatic Clip Detection (when no manual timestamps are provided):
 *      * Evaluates the timestamped transcript text-first using skill-defined interaction signals
 *        (opening hooks, contrarian tension, conversational sparks, analogies/facts, payoff endings)
 *      * Penalizes dangling out-of-context openers and filler-heavy segments
 *      * Combines 9Router LLM editorial curation (with skill directives injected) AND a
 *        deterministic sliding sentence-aligned transcript scorer (resilient to 9Router rate limits)
 *      * Snaps selected clips cleanly to word boundaries (`+0.20s` lead-in, `+0.35s` tail-out)
 *      * Enforces non-overlap (`<= 0.15`) and dynamic clip counts (e.g., 1, 3, 5 clips)
 *  - Manual Timestamp Mode (`manual_timestamps`):
 *      * Exact user-specified start/end ranges validated against source duration, never replaced.
 */

const fs = require('fs');
const path = require('path');
const http = require('http');

const ROOT_DIR = path.resolve(__dirname, '..', '..', '..');
const CLIP_ROOT = path.join(ROOT_DIR, 'clip-motion');
const SCORING_CFG_PATH = path.join(CLIP_ROOT, 'config', 'scoring.config.json');
const DESIGN_CFG_PATH = path.join(CLIP_ROOT, 'config', 'design.config.json');
const CLIPPER_CFG_PATH = path.join(CLIP_ROOT, 'config', 'clipper.config.json');
const FEEDBACK_PATH = path.join(CLIP_ROOT, 'config', 'feedback-memory.json');
const CURATOR_RULES_PATH = path.join(
  ROOT_DIR,
  '.agents',
  'skills',
  'transcript-clip-curator',
  'assets',
  'curation-rules.json'
);

function loadJson(filePath, fallback = {}) {
  if (fs.existsSync(filePath)) {
    try {
      return JSON.parse(fs.readFileSync(filePath, 'utf8'));
    } catch (_) {}
  }
  return fallback;
}

function loadTranscriptCuratorRules() {
  const rules = loadJson(CURATOR_RULES_PATH, null);
  if (rules && rules.skill_name) {
    return { loaded: true, path: CURATOR_RULES_PATH, rules };
  }
  return {
    loaded: false,
    path: CURATOR_RULES_PATH,
    rules: {
      skill_name: 'transcript-clip-curator',
      version: 'fallback',
      window_policy: {
        ideal_min_sec: 20,
        ideal_max_sec: 60,
        lead_in_pad_sec: 0.20,
        tail_out_pad_sec: 0.35,
        max_overlap_ratio: 0.15,
        min_words_per_clip: 15,
      },
      transcript_signals: {},
      penalties: { dangling_openers: { penalty: 14, patterns: [] }, filler_words: [], filler_penalty: 8 },
      llm_curation_directives: [],
    },
  };
}

function compileRegexList(patterns = []) {
  const out = [];
  for (const p of patterns) {
    try {
      out.push(new RegExp(p, 'i'));
    } catch (_) {}
  }
  return out;
}

/**
 * Evaluates a transcript text window against `transcript-clip-curator` skill rules.
 * Returns detected interaction signals, standalone text score, and penalties.
 */
function evaluateTranscriptWithCuratorSkill(openingText, fullText, curatorRules) {
  const signals = (curatorRules && curatorRules.transcript_signals) || {};
  const penalties = (curatorRules && curatorRules.penalties) || {};
  const matchedSignals = [];
  const bonuses = {
    opening_hooks: 0,
    contrarian_and_tension: 0,
    conversational_interaction: 0,
    information_and_analogy: 0,
    payoff_and_conclusion: 0,
  };

  for (const [key, def] of Object.entries(signals)) {
    const regexes = compileRegexList(def.patterns || []);
    const targetText = key === 'opening_hooks' ? openingText : fullText;
    let hits = 0;
    for (const re of regexes) {
      if (re.test(targetText)) hits++;
    }
    if (hits > 0) {
      matchedSignals.push(key);
      bonuses[key] = Math.min(Number(def.weight_bonus || 10) + (hits - 1) * 3, Number(def.weight_bonus || 10) + 6);
    }
  }

  let penaltyTotal = 0;
  const danglingRe = compileRegexList((penalties.dangling_openers && penalties.dangling_openers.patterns) || []);
  const trimmedOpen = String(openingText || '').trim();
  const hasDanglingOpener = danglingRe.some((re) => re.test(trimmedOpen));
  if (hasDanglingOpener) {
    penaltyTotal += Number((penalties.dangling_openers && penalties.dangling_openers.penalty) || 14);
    matchedSignals.push('penalty:dangling_opener');
  }

  const words = String(fullText || '').toLowerCase().split(/\s+/).filter(Boolean);
  const fillerSet = new Set((penalties.filler_words || []).map((w) => w.toLowerCase()));
  if (words.length > 0 && fillerSet.size > 0) {
    const fillerCount = words.filter((w) => fillerSet.has(w.replace(/[^a-z]/g, ''))).length;
    const fillerRatio = fillerCount / words.length;
    if (fillerRatio >= Number(penalties.filler_heavy_ratio_threshold || 0.18)) {
      penaltyTotal += Number(penalties.filler_penalty || 10);
      matchedSignals.push('penalty:filler_heavy');
    }
  }

  // Reward clean sentence ending (. ? !)
  const endsCleanly = /[.?!]["'”’]?$/.test(String(fullText || '').trim());
  if (endsCleanly) matchedSignals.push('clean_sentence_ending');

  const rawTextScore =
    56 +
    bonuses.opening_hooks +
    bonuses.contrarian_and_tension +
    bonuses.conversational_interaction +
    bonuses.information_and_analogy +
    bonuses.payoff_and_conclusion +
    (endsCleanly ? 5 : 0) -
    penaltyTotal;

  const standaloneTextScore = Math.max(30, Math.min(98, Math.round(rawTextScore * 10) / 10));

  return {
    matchedSignals,
    bonuses,
    hasDanglingOpener,
    endsCleanly,
    penaltyTotal,
    standaloneTextScore,
  };
}

function parseTimestampToSec(val) {
  if (typeof val === 'number' && Number.isFinite(val)) return val;
  const s = String(val || '').trim().replace(/s$/i, '');
  if (!s) return NaN;
  if (/^\d+(\.\d+)?$/.test(s)) return Number(s);
  const parts = s.split(':').map((p) => Number(p.trim()));
  if (parts.some((n) => !Number.isFinite(n) || n < 0)) return NaN;
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  return NaN;
}

function parseManualTimestampsInput(input) {
  if (!input) return [];
  if (Array.isArray(input)) {
    return input
      .map((item) => ({
        start_sec: parseTimestampToSec(item.start !== undefined ? item.start : item.start_sec),
        end_sec: parseTimestampToSec(item.end !== undefined ? item.end : item.end_sec),
        label: item.label || item.hook || '',
      }))
      .filter((r) => Number.isFinite(r.start_sec) && Number.isFinite(r.end_sec));
  }
  if (typeof input === 'string') {
    const ranges = [];
    const regex = /(\d{1,2}:\d{2}(?::\d{2})?|\d+(?:\.\d+)?\s*(?:detik|s))\s*(?:sampai|hingga|ke|to|-|–|s\/d)\s*(\d{1,2}:\d{2}(?::\d{2})?|\d+(?:\.\d+)?\s*(?:detik|s))/gi;
    let m;
    while ((m = regex.exec(input)) !== null) {
      const s = parseTimestampToSec(m[1].replace(/detik/i, '').trim());
      const e = parseTimestampToSec(m[2].replace(/detik/i, '').trim());
      if (Number.isFinite(s) && Number.isFinite(e)) {
        ranges.push({ start_sec: s, end_sec: e, label: '' });
      }
    }
    return ranges;
  }
  return [];
}

function computeWeightedScore(scores) {
  const hook = Math.min(100, Math.max(0, Number(scores.hook_score || 70)));
  const emotion = Math.min(100, Math.max(0, Number(scores.emotional_impact || 70)));
  const info = Math.min(100, Math.max(0, Number(scores.information_value || 70)));
  const story = Math.min(100, Math.max(0, Number(scores.story_completeness || 70)));
  const curiosity = Math.min(100, Math.max(0, Number(scores.curiosity_gap || 70)));
  const visual = Math.min(100, Math.max(0, Number(scores.visual_potential || 70)));

  const overall =
    hook * 0.25 +
    emotion * 0.20 +
    info * 0.20 +
    story * 0.15 +
    curiosity * 0.10 +
    visual * 0.10;

  return {
    hook_score: Math.round(hook * 10) / 10,
    emotional_impact: Math.round(emotion * 10) / 10,
    information_value: Math.round(info * 10) / 10,
    story_completeness: Math.round(story * 10) / 10,
    curiosity_gap: Math.round(curiosity * 10) / 10,
    visual_potential: Math.round(visual * 10) / 10,
    overall_score: Math.round(overall * 100) / 100,
  };
}

function inferCategoryAndPreset(text, forcedPreset = '') {
  const designCfg = loadJson(DESIGN_CFG_PATH, {});
  const feedback = loadJson(FEEDBACK_PATH, {});
  const presets = designCfg.presets || {};

  if (forcedPreset && forcedPreset !== 'auto' && presets[forcedPreset]) {
    const cat = forcedPreset === 'movie_clip'
      ? 'movie'
      : forcedPreset.replace('_highlight', '');
    return {
      content_category: cat,
      design_preset: forcedPreset,
      cta_text: null,
    };
  }

  const lower = String(text || '').toLowerCase();
  let category = 'education';
  let preset = 'educational_highlight';

  if (/\b(film|movie|cinema|sinema|bioskop|adegan|trailer|aktor|sutradara|scene|drama|action|sejarah|kisah|cerita|dokumenter|misteri)\b/.test(lower)) {
    category = 'movie';
    preset = 'movie_clip';
  } else if (/\b(podcast|obrolan|wawancara|menurut saya|ngobrol|tamu|chronicles|talkshow|diskusi|interview)\b/.test(lower)) {
    category = 'podcast';
    preset = 'podcast_highlight';
  } else if (/\b(bisnis|investasi|uang|saham|revenue|startup|market|finansial|ekonomi|profit)\b/.test(lower)) {
    category = 'business';
    preset = 'business_finance';
  } else if (/\b(motivasi|sukses|mimpi|mental|semangat|disiplin|hidup|gagal|bangkit|mindset)\b/.test(lower)) {
    category = 'motivation';
    preset = 'motivational_highlight';
  } else if (/\b(desain|estetika|arsitektur|minimalis|filosofi|premium)\b/.test(lower)) {
    category = 'minimalist';
    preset = 'minimalist_premium';
  }

  const learned = feedback.preferences && feedback.preferences.preferred_presets_by_category;
  if (learned && learned[category] && presets[learned[category]]) {
    preset = learned[category];
  }

  return { content_category: category, design_preset: preset, cta_text: null };
}

function call9RouterHighlightLlm(transcriptObj, maxClips, targetMinDur, targetMaxDur, curatorRules, srcMeta = {}) {
  return new Promise((resolve) => {
    const routerUrl = process.env.AI_ROUTER_BASE_URL || 'http://127.0.0.1:20128/v1';
    const model = process.env.AI_MODEL_SCRIPT || 'gemini/gemini-3.6-flash';
    const segments = transcriptObj.segments || [];
    if (segments.length === 0) return resolve(null);

    const compactLines = segments.slice(0, 180).map((s) =>
      `[${s.start.toFixed(2)}s - ${s.end.toFixed(2)}s | energy=${s.audio_intensity_score || 65} | cuts=${s.scene_cuts_count || 0}] ${s.text}`
    ).join('\n');

    const directives = (curatorRules && curatorRules.llm_curation_directives) || [];
    const directivesBlock = directives.length
      ? ['ACTIVE SKILL RULES (`transcript-clip-curator`):', ...directives.map((d, i) => `${i + 1}. ${d}`)].join('\n')
      : '';

    const sysPrompt = [
      'You are the Transcript Clip Curator editorial engine for Clip-Motion.',
      'The user did NOT specify manual timestamps — your job is to read the timestamped transcript like a top short-form producer and select the most captivating, context-complete moments that shine even as standalone text.',
      directivesBlock,
      'Return ONLY a valid JSON object without markdown fences: { "candidates": [ ... ] }.',
      'Each candidate MUST include:',
      '  "start_sec": number,',
      '  "end_sec": number,',
      '  "topic": "concise topic of the segment",',
      '  "hook_description": "short punchy 4-8 word hook headline (no Cimosphere promo)",',
      '  "context_transition": "1-sentence context bridge orienting a cold viewer",',
      '  "content_category": "podcast|education|movie|motivation|business|minimalist",',
      '  "interaction_signals": ["opening_hooks", "contrarian_and_tension", "payoff_and_conclusion"],',
      '  "standalone_text_score": 0-100,',
      '  "hook_score": 0-100,',
      '  "emotional_impact": 0-100,',
      '  "information_value": 0-100,',
      '  "story_completeness": 0-100,',
      '  "curiosity_gap": 0-100,',
      '  "visual_potential": 0-100,',
      '  "reasoning": "Why this transcript excerpt works as a captivating standalone short-form video clip"',
    ].join('\n');

    const userPrompt = [
      `Video Title: ${srcMeta.title || 'Unknown'}`,
      `Creator / Speaker: ${srcMeta.uploader || 'Unknown'}`,
      `Video Duration: ${transcriptObj.duration_sec}s`,
      `Requested Clips Count: ${maxClips}`,
      `Target Clip Duration: ${targetMinDur}s to ${targetMaxDur}s (adapt proportionally if video is short)`,
      `Select at least ${Math.max(maxClips + 2, 5)} non-overlapping candidates.`,
      'Timestamped Transcript:',
      compactLines,
    ].join('\n');

    let parsedUrl;
    try {
      parsedUrl = new URL(`${routerUrl.replace(/\/$/, '')}/chat/completions`);
    } catch (_) {
      return resolve(null);
    }

    const bodyStr = JSON.stringify({
      model,
      stream: false,
      max_tokens: 2500,
      temperature: 0.3,
      messages: [
        { role: 'system', content: sysPrompt },
        { role: 'user', content: userPrompt },
      ],
    });

    const req = http.request(
      {
        hostname: parsedUrl.hostname,
        port: parsedUrl.port || 20128,
        path: parsedUrl.pathname,
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Content-Length': Buffer.byteLength(bodyStr),
          Authorization: `Bearer ${process.env.AI_ROUTER_API_KEY || '9router-local'}`,
        },
        timeout: 35000,
      },
      (res) => {
        let raw = '';
        res.on('data', (c) => { raw += c.toString(); });
        res.on('end', () => {
          try {
            const j = JSON.parse(raw);
            let txt = (j.choices && j.choices[0] && j.choices[0].message && j.choices[0].message.content) || '';
            txt = txt.replace(/^```(?:json)?/i, '').replace(/```$/i, '').trim();
            const firstBrace = txt.indexOf('{');
            const lastBrace = txt.lastIndexOf('}');
            if (firstBrace !== -1 && lastBrace > firstBrace) {
              const obj = JSON.parse(txt.slice(firstBrace, lastBrace + 1));
              if (Array.isArray(obj.candidates) && obj.candidates.length > 0) {
                return resolve(obj.candidates);
              }
            }
          } catch (_) {}
          resolve(null);
        });
      }
    );
    req.on('error', () => resolve(null));
    req.on('timeout', () => { req.destroy(); resolve(null); });
    req.write(bodyStr);
    req.end();
  });
}

/**
 * Skill-guided sliding sentence-aligned transcript curator (`transcript-clip-curator`).
 * Works both alongside 9Router LLM and as a high-quality deterministic curator when 9Router hits rate limits.
 */
function buildSkillGuidedCandidates(transcriptObj, maxClips, targetMinDur, targetMaxDur, curatorRules) {
  const segments = transcriptObj.segments || [];
  const totalDur = Number(transcriptObj.duration_sec || 60);
  const desiredCount = Math.max(3, Number(maxClips || 3));

  const maxPossibleWindow = Math.max(5, Math.floor((totalDur / desiredCount) * 0.92));
  const effectiveMin = Math.min(targetMinDur, Math.max(5, Math.floor(maxPossibleWindow * 0.65)));
  const effectiveMax = Math.min(targetMaxDur, Math.max(effectiveMin + 4, Math.min(60, maxPossibleWindow)));

  const candidates = [];

  // Build overlapping sentence-aligned windows directly from transcript segments
  if (segments.length >= 2) {
    for (let i = 0; i < segments.length; i++) {
      const startSeg = segments[i];
      const winStart = Number(startSeg.start || 0);
      let j = i;
      let winEnd = Number(startSeg.end || winStart + 3);
      const winSegs = [startSeg];

      while (j + 1 < segments.length) {
        const nextSeg = segments[j + 1];
        const nextDur = Number(nextSeg.end || 0) - winStart;
        if (nextDur > effectiveMax && winEnd - winStart >= effectiveMin) break;
        j++;
        winSegs.push(nextSeg);
        winEnd = Number(nextSeg.end || winEnd);
        if (winEnd - winStart >= effectiveMin && /[.?!]$/.test(String(nextSeg.text || '').trim())) {
          // Stop cleanly on a completed sentence once we are inside the sweet spot
          if (winEnd - winStart >= Math.min(effectiveMax * 0.78, 38)) break;
        }
      }

      const dur = winEnd - winStart;
      if (dur < Math.max(4, effectiveMin * 0.7)) continue;

      const combinedText = winSegs.map((s) => s.text).join(' ').trim();
      const openingText = winSegs.slice(0, 2).map((s) => s.text).join(' ').trim();
      const evalRes = evaluateTranscriptWithCuratorSkill(openingText, combinedText, curatorRules);

      const avgEnergy = winSegs.reduce((acc, s) => acc + Number(s.audio_intensity_score || 68), 0) / winSegs.length;
      const totalCuts = winSegs.reduce((acc, s) => acc + Number(s.scene_cuts_count || 1), 0);

      const hookScore = Math.min(
        98,
        Math.max(45, 66 + evalRes.bonuses.opening_hooks + (evalRes.hasDanglingOpener ? -15 : 4))
      );
      const emotionScore = Math.min(
        97,
        Math.max(50, Math.round(avgEnergy * 0.72 + 18 + evalRes.bonuses.conversational_interaction + evalRes.bonuses.contrarian_and_tension * 0.5))
      );
      const infoScore = Math.min(
        97,
        Math.max(50, 64 + evalRes.bonuses.information_and_analogy + evalRes.bonuses.contrarian_and_tension * 0.5)
      );
      const storyScore = Math.min(
        97,
        Math.max(45, 65 + evalRes.bonuses.payoff_and_conclusion + (evalRes.endsCleanly ? 8 : -4) + (winSegs.length >= 2 ? 6 : 0) - (evalRes.hasDanglingOpener ? 12 : 0))
      );
      const curiosityScore = Math.min(
        96,
        Math.max(50, 64 + evalRes.bonuses.opening_hooks * 0.8 + evalRes.bonuses.contrarian_and_tension * 0.7)
      );
      const visualScore = Math.min(95, Math.max(60, 66 + Math.min(22, totalCuts * 4)));

      const firstWords = openingText.replace(/[?!.,;:]+/g, '').split(/\s+/).slice(0, 7).join(' ');
      const signalsLabel = evalRes.matchedSignals.filter((s) => !s.startsWith('penalty:')).join(', ') || 'narrative_completeness';

      candidates.push({
        start_sec: Math.round(winStart * 100) / 100,
        end_sec: Math.round(winEnd * 100) / 100,
        topic: firstWords || `Highlight ${candidates.length + 1}`,
        hook_description: (firstWords || `HIGHLIGHT UTAMA #${candidates.length + 1}`).toUpperCase(),
        context_transition: `Pembahasan: ${(firstWords || 'poin penting dalam video').toLowerCase()}`,
        transcript_excerpt: combinedText,
        interaction_signals: evalRes.matchedSignals,
        standalone_text_score: evalRes.standaloneTextScore,
        hook_score: hookScore,
        emotional_impact: emotionScore,
        information_value: infoScore,
        story_completeness: storyScore,
        curiosity_gap: curiosityScore,
        visual_potential: visualScore,
        reasoning: `Curated via transcript-clip-curator (${signalsLabel}; standalone_text=${evalRes.standaloneTextScore}, vocal_energy=${avgEnergy.toFixed(1)}).`,
        source_engine: 'transcript_clip_curator_skill',
      });
    }
  }

  // Fallback partition if transcript had < 2 segments (e.g., very short or sparse audio)
  if (candidates.length < desiredCount) {
    const numPartitions = Math.max(desiredCount, Math.min(desiredCount + 2, Math.floor(totalDur / Math.max(5, effectiveMin))));
    const slotDur = totalDur / Math.max(1, numPartitions);
    for (let p = 0; p < numPartitions; p++) {
      const rawStart = p * slotDur;
      const rawEnd = Math.min(totalDur, rawStart + Math.min(effectiveMax, slotDur * 0.95));
      if (rawEnd - rawStart < 4) continue;
      const matchedSegs = segments.filter((s) => s.end > rawStart && s.start < rawEnd);
      const combinedText = matchedSegs.map((s) => s.text).join(' ').trim() || `Highlight Segment ${p + 1}`;
      const evalRes = evaluateTranscriptWithCuratorSkill(combinedText.slice(0, 140), combinedText, curatorRules);
      const firstWords = combinedText.replace(/[?!.,;:]+/g, '').split(/\s+/).slice(0, 7).join(' ');
      candidates.push({
        start_sec: Math.round(rawStart * 100) / 100,
        end_sec: Math.round(rawEnd * 100) / 100,
        topic: firstWords || `Topik Highlight ${p + 1}`,
        hook_description: (firstWords || `HIGHLIGHT UTAMA #${p + 1}`).toUpperCase(),
        context_transition: `Bagian ${p + 1}: ${(firstWords || 'materi utama').toLowerCase()}`,
        transcript_excerpt: combinedText,
        interaction_signals: evalRes.matchedSignals,
        standalone_text_score: evalRes.standaloneTextScore,
        hook_score: Math.min(94, 68 + evalRes.bonuses.opening_hooks),
        emotional_impact: 74,
        information_value: Math.min(94, 70 + evalRes.bonuses.information_and_analogy),
        story_completeness: 76,
        curiosity_gap: 72,
        visual_potential: 74,
        reasoning: `Curated fallback window #${p + 1} (standalone_text=${evalRes.standaloneTextScore}).`,
        source_engine: 'transcript_clip_curator_fallback',
      });
    }
  }

  return candidates;
}

function snapToWordBoundaries(startSec, endSec, segments, totalDur, leadPad = 0.20, tailPad = 0.35) {
  const allWords = [];
  for (const s of segments || []) {
    for (const w of s.words || []) {
      allWords.push(w);
    }
  }
  let snappedStart = startSec;
  let snappedEnd = endSec;
  if (allWords.length > 0) {
    const firstWord = allWords.find((w) => w.end >= startSec - 0.15) || allWords[0];
    const revWords = [...allWords].reverse();
    const lastWord = revWords.find((w) => w.start <= endSec + 0.15) || allWords[allWords.length - 1];
    if (firstWord && lastWord && lastWord.end > firstWord.start + 3) {
      snappedStart = Math.max(startSec - 1.5, Math.min(startSec + 1.5, firstWord.start));
      snappedEnd = Math.min(endSec + 1.5, Math.max(snappedStart + 4, lastWord.end));
    }
  }
  const finalStart = Math.max(0, Math.round((snappedStart - leadPad) * 100) / 100);
  const finalEnd = Math.min(totalDur, Math.round((snappedEnd + tailPad) * 100) / 100);
  return { start_sec: finalStart, end_sec: Math.max(finalStart + 4, finalEnd) };
}

function overlapRatio(a, b) {
  const interStart = Math.max(a.start_sec, b.start_sec);
  const interEnd = Math.min(a.end_sec, b.end_sec);
  if (interEnd <= interStart) return 0;
  const inter = interEnd - interStart;
  const minDur = Math.min(a.end_sec - a.start_sec, b.end_sec - b.start_sec);
  return minDur > 0 ? inter / minDur : 0;
}

async function detectHighlights({
  jobId,
  maxClips = 3,
  minScore = null,
  forcedPreset = 'auto',
  targetMinDurationSec = 18,
  targetMaxDurationSec = 60,
  manualTimestamps = null,
}) {
  const scoringCfg = loadJson(SCORING_CFG_PATH, {});
  const clipperCfg = loadJson(CLIPPER_CFG_PATH, {});
  const curatorSkill = loadTranscriptCuratorRules();
  const curatorRules = curatorSkill.rules;

  const threshold = minScore !== null ? Number(minScore) : Number((scoringCfg.thresholds && scoringCfg.thresholds.min_overall_score) || 68.0);
  const minStory = Number((scoringCfg.thresholds && scoringCfg.thresholds.min_story_completeness) || 55.0);

  const transPath = path.join(CLIP_ROOT, 'workspace', 'transcripts', jobId, 'transcript.json');
  if (!fs.existsSync(transPath)) {
    throw new Error(`HIGHLIGHT_DETECTION: Transcript not found for ${jobId} at ${transPath}`);
  }
  const transcriptObj = JSON.parse(fs.readFileSync(transPath, 'utf8'));
  const srcMetaPath = path.join(CLIP_ROOT, 'workspace', 'sources', jobId, 'source_metadata.json');
  const srcMeta = fs.existsSync(srcMetaPath) ? JSON.parse(fs.readFileSync(srcMetaPath, 'utf8')) : {};
  const sectionOffsetSec = Number(srcMeta.section_offset_sec || 0);
  const isPretrimmedSection = Boolean(srcMeta.is_pretrimmed_section);
  const totalDur = Number(transcriptObj.duration_sec || srcMeta.duration_sec || 60);
  const segments = transcriptObj.segments || [];

  // =========================================================================
  // PART 3.3 — MANUAL TIMESTAMP MODE (Strictly preserved when user provides timestamps)
  // =========================================================================
  const parsedManual = parseManualTimestampsInput(manualTimestamps);
  if (parsedManual.length > 0) {
    const manualSelected = [];
    for (let idx = 0; idx < parsedManual.length; idx++) {
      const m = parsedManual[idx];
      if (!Number.isFinite(m.start_sec) || !Number.isFinite(m.end_sec) || m.start_sec < 0 || m.end_sec <= m.start_sec) {
        throw new Error(`TIMESTAMP_VALIDATION: Invalid timestamp range (${m.start_sec}s to ${m.end_sec}s). Start must be >= 0 and < end.`);
      }
      const localStartRaw = isPretrimmedSection ? Math.max(0, m.start_sec - sectionOffsetSec) : m.start_sec;
      const localEndRaw = isPretrimmedSection ? Math.min(totalDur, m.end_sec - sectionOffsetSec) : m.end_sec;

      if (!isPretrimmedSection && m.end_sec > totalDur + 0.5) {
        throw new Error(`TIMESTAMP_VALIDATION: Requested end timestamp (${m.end_sec}s) exceeds video duration (${totalDur}s).`);
      }
      const clampedStart = Math.max(0, Math.round(localStartRaw * 100) / 100);
      const clampedEnd = Math.min(totalDur, Math.round(localEndRaw * 100) / 100);
      const dur = Math.round((clampedEnd - clampedStart) * 100) / 100;
      const matchedSegs = segments.filter((s) => s.end > clampedStart && s.start < clampedEnd);
      const excerpt = matchedSegs.map((s) => s.text).join(' ').trim() || `Manual Clip ${m.start_sec}s-${m.end_sec}s`;
      const firstWords = excerpt.replace(/[?!.,;:]+/g, '').split(/\s+/).slice(0, 7).join(' ');
      const { content_category, design_preset, cta_text } = inferCategoryAndPreset(
        `${srcMeta.title || ''} ${excerpt}`,
        forcedPreset
      );
      const scores = computeWeightedScore({
        hook_score: 88,
        emotional_impact: 85,
        information_value: 88,
        story_completeness: 90,
        curiosity_gap: 84,
        visual_potential: 85,
      });

      const fmtHms = (s) => {
        const h = Math.floor(s / 3600);
        const mm = Math.floor((s % 3600) / 60);
        const ss = Math.floor(s % 60);
        return h > 0
          ? `${String(h).padStart(2, '0')}:${String(mm).padStart(2, '0')}:${String(ss).padStart(2, '0')}`
          : `${String(mm).padStart(2, '0')}:${String(ss).padStart(2, '0')}`;
      };

      const clipNum = idx + 1;
      manualSelected.push({
        candidate_id: `${jobId}-MANUAL-${String(clipNum).padStart(2, '0')}`,
        job_id: jobId,
        clip_number: clipNum,
        clip_id: `clip_${String(clipNum).padStart(2, '0')}`,
        mode: 'manual_timestamp',
        start_sec: clampedStart,
        end_sec: clampedEnd,
        original_start_sec: m.start_sec,
        original_end_sec: m.end_sec,
        original_timestamp_label: `${fmtHms(m.start_sec)} - ${fmtHms(m.end_sec)}`,
        duration_sec: dur,
        topic: m.label || srcMeta.title || firstWords || `Manual Segment ${clipNum}`,
        hook_description: String(m.label || (srcMeta.title ? srcMeta.title.split('|')[0].trim() : firstWords) || `KLIP ${fmtHms(m.start_sec)}-${fmtHms(m.end_sec)}`).toUpperCase().slice(0, 56),
        context_transition: `Cuplikan ${fmtHms(m.start_sec)} - ${fmtHms(m.end_sec)} · ${(srcMeta.uploader || 'Video').slice(0, 32)}`,
        transcript_excerpt: excerpt,
        content_category,
        design_preset,
        cta_text,
        ...scores,
        context_preserved: true,
        reasoning: `User-specified manual timestamp range (${fmtHms(m.start_sec)} - ${fmtHms(m.end_sec)}, ${dur}s).`,
        selection_status: 'SELECTED_MANUAL_TIMESTAMP',
      });
    }

    const outDir = path.join(CLIP_ROOT, 'workspace', 'candidates', jobId);
    fs.mkdirSync(outDir, { recursive: true });
    const outPath = path.join(outDir, 'highlights.json');
    const result = {
      job_id: jobId,
      mode: 'manual_timestamp',
      curator_skill_loaded: curatorSkill.loaded,
      curator_skill_name: curatorRules.skill_name,
      scoring_formula: scoringCfg.formula,
      threshold_used: threshold,
      total_candidates: manualSelected.length,
      selected_count: manualSelected.length,
      selected_clips: manualSelected,
      all_candidates: manualSelected,
      generated_at: new Date().toISOString(),
    };
    fs.writeFileSync(outPath, JSON.stringify(result, null, 2), 'utf8');
    return { ...result, highlights_json_path: outPath };
  }

  // =========================================================================
  // PART 3.2 — AUTOMATIC TRANSCRIPT-CURATED CLIP DETECTION (`transcript-clip-curator`)
  // =========================================================================
  const requestedClips = Math.max(1, Math.min(10, Number(maxClips || 3)));
  const llmRaw = await call9RouterHighlightLlm(
    transcriptObj,
    requestedClips,
    targetMinDurationSec,
    targetMaxDurationSec,
    curatorRules,
    srcMeta
  );
  const skillRaw = buildSkillGuidedCandidates(
    transcriptObj,
    requestedClips,
    targetMinDurationSec,
    targetMaxDurationSec,
    curatorRules
  );

  // Merge LLM candidates (prioritized when available) with skill-guided sliding-window candidates
  const combinedRaw = Array.isArray(llmRaw) && llmRaw.length > 0
    ? [...llmRaw.map((c) => ({ ...c, source_engine: '9router_llm_with_curator_skill' })), ...skillRaw]
    : skillRaw;

  const wp = curatorRules.window_policy || {};
  const maxOverlap = Number(wp.max_overlap_ratio || (clipperCfg.clip_selection && clipperCfg.clip_selection.max_overlap_ratio) || 0.15);
  const leadPad = Number(wp.lead_in_pad_sec || 0.20);
  const tailPad = Number(wp.tail_out_pad_sec || 0.35);

  const normalizedCandidates = combinedRaw.map((c, idx) => {
    const sRaw = Math.max(0, Number(c.start_sec || 0));
    const eRaw = Math.min(totalDur, Math.max(sRaw + 4, Number(c.end_sec || sRaw + 20)));
    const snapped = snapToWordBoundaries(sRaw, eRaw, segments, totalDur, leadPad, tailPad);
    const dur = Math.round((snapped.end_sec - snapped.start_sec) * 100) / 100;

    const matchedSegs = segments.filter((s) => s.end > snapped.start_sec && s.start < snapped.end_sec);
    const excerpt = matchedSegs.map((s) => s.text).join(' ').trim() || c.transcript_excerpt || '';
    const openingText = matchedSegs.slice(0, 2).map((s) => s.text).join(' ').trim() || excerpt.slice(0, 140);
    const skillEval = evaluateTranscriptWithCuratorSkill(openingText, excerpt, curatorRules);

    const firstWords = excerpt.replace(/[?!.,;:]+/g, '').split(/\s+/).slice(0, 7).join(' ');
    const scores = computeWeightedScore(c);
    const { content_category, design_preset, cta_text } = inferCategoryAndPreset(
      `${srcMeta.title || ''} ${c.content_category || ''} ${c.hook_description || ''} ${excerpt}`,
      forcedPreset
    );

    const interactionSignals = Array.isArray(c.interaction_signals) && c.interaction_signals.length > 0
      ? Array.from(new Set([...c.interaction_signals, ...skillEval.matchedSignals]))
      : skillEval.matchedSignals;

    const standaloneTextScore = Number.isFinite(Number(c.standalone_text_score))
      ? Math.round(((Number(c.standalone_text_score) + skillEval.standaloneTextScore) / 2) * 10) / 10
      : skillEval.standaloneTextScore;

    // Slight boost for candidates verified by both LLM + skill text score
    const combinedRankScore = Math.min(
      100,
      Math.round((scores.overall_score * 0.75 + standaloneTextScore * 0.25) * 100) / 100
    );

    return {
      candidate_id: `${jobId}-CAND-${String(idx + 1).padStart(2, '0')}`,
      job_id: jobId,
      mode: 'automatic_transcript_curated',
      source_engine: c.source_engine || 'transcript_clip_curator_skill',
      start_sec: snapped.start_sec,
      end_sec: snapped.end_sec,
      duration_sec: dur,
      topic: String(c.topic || firstWords || `Topik Highlight ${idx + 1}`).slice(0, 72),
      hook_description: String(c.hook_description || firstWords || `HIGHLIGHT #${idx + 1}`).toUpperCase().slice(0, 56),
      context_transition: String(c.context_transition || `Konteks: ${(firstWords || 'pembahasan utama').toLowerCase()}`).slice(0, 80),
      transcript_excerpt: excerpt,
      interaction_signals: interactionSignals,
      standalone_text_score: standaloneTextScore,
      content_category,
      design_preset,
      cta_text,
      ...scores,
      overall_score: combinedRankScore,
      context_preserved: scores.story_completeness >= minStory && !skillEval.hasDanglingOpener,
      reasoning: String(c.reasoning || `High-engagement standalone transcript highlight (signals: ${interactionSignals.join(', ') || 'narrative_arc'}).`),
    };
  });

  normalizedCandidates.sort((a, b) => b.overall_score - a.overall_score);

  const selected = [];
  const allEvaluated = [];

  for (const cand of normalizedCandidates) {
    const overlapsExisting = selected.some((sel) => overlapRatio(cand, sel) > maxOverlap);
    const passesContext = cand.context_preserved || selected.length < requestedClips;
    const passesThreshold = cand.overall_score >= threshold || selected.length < requestedClips;

    if (!overlapsExisting && passesContext && passesThreshold && selected.length < requestedClips) {
      const clipNum = selected.length + 1;
      const selCand = {
        ...cand,
        clip_number: clipNum,
        clip_id: `clip_${String(clipNum).padStart(2, '0')}`,
        selection_status: 'SELECTED',
      };
      selected.push(selCand);
      allEvaluated.push(selCand);
    } else {
      allEvaluated.push({
        ...cand,
        clip_number: null,
        clip_id: null,
        selection_status: overlapsExisting
          ? 'SKIPPED_OVERLAP'
          : !passesContext
          ? 'REJECTED_LOW_CONTEXT'
          : selected.length >= requestedClips
          ? 'STANDBY_RANK'
          : 'BELOW_THRESHOLD',
      });
    }
  }

  // Sort final selected clips chronologically for cleaner editorial review
  selected.sort((a, b) => a.start_sec - b.start_sec);
  selected.forEach((c, i) => {
    c.clip_number = i + 1;
    c.clip_id = `clip_${String(i + 1).padStart(2, '0')}`;
  });

  const outDir = path.join(CLIP_ROOT, 'workspace', 'candidates', jobId);
  fs.mkdirSync(outDir, { recursive: true });
  const outPath = path.join(outDir, 'highlights.json');

  const result = {
    job_id: jobId,
    mode: 'automatic_transcript_curated',
    curator_skill_loaded: curatorSkill.loaded,
    curator_skill_name: curatorRules.skill_name,
    curator_skill_version: curatorRules.version,
    llm_candidates_count: Array.isArray(llmRaw) ? llmRaw.length : 0,
    skill_candidates_count: skillRaw.length,
    scoring_formula: scoringCfg.formula,
    threshold_used: threshold,
    total_candidates: allEvaluated.length,
    selected_count: selected.length,
    selected_clips: selected,
    all_candidates: allEvaluated,
    generated_at: new Date().toISOString(),
  };

  fs.writeFileSync(outPath, JSON.stringify(result, null, 2), 'utf8');
  return { ...result, highlights_json_path: outPath };
}

function recordClipFeedback({ jobId, clipId, approval = 'approved', feedbackText = '', preferredPreset = '' }) {
  const fb = loadJson(FEEDBACK_PATH, {
    scoring_version: '1.0.0',
    preferences: { preferred_presets_by_category: {} },
    approved_clips: [],
    rejected_clips: [],
    editing_corrections: [],
  });
  const entry = {
    job_id: jobId,
    clip_id: clipId,
    approval,
    feedback: feedbackText,
    preferred_preset: preferredPreset || null,
    recorded_at: new Date().toISOString(),
  };
  if (String(approval).toLowerCase().startsWith('approv')) {
    fb.approved_clips = [...(fb.approved_clips || []).slice(-100), entry];
  } else {
    fb.rejected_clips = [...(fb.rejected_clips || []).slice(-100), entry];
  }
  if (preferredPreset) {
    fb.editing_corrections = [...(fb.editing_corrections || []).slice(-100), entry];
  }
  fb.updated_at = new Date().toISOString();
  fs.writeFileSync(FEEDBACK_PATH, JSON.stringify(fb, null, 2), 'utf8');
  return entry;
}

module.exports = {
  loadTranscriptCuratorRules,
  evaluateTranscriptWithCuratorSkill,
  parseTimestampToSec,
  parseManualTimestampsInput,
  computeWeightedScore,
  inferCategoryAndPreset,
  detectHighlights,
  recordClipFeedback,
};
