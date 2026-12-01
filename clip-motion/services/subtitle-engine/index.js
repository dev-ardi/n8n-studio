'use strict';

/**
 * Clip-Motion Dynamic Subtitle, Typography & Source Attribution Engine
 * (`clip-motion/services/subtitle-engine/index.js`)
 *
 * Enforces AGENTS.md Part 3.6 & Part 3.7:
 *  - ALL subtitles rendered in FULL CAPSLOCK
 *  - Category-specific typography loaded from `clip-motion/assets/fonts/` (with graceful fallback):
 *      * Movie Clip (`movie_clip` / `cinematic_storytelling`): `Luckiest Guy` (fallback `Impact`)
 *      * Educational Clip (`educational_highlight` / `business_finance`): `Press Start 2P` (fallback `Consolas`)
 *        with BRIGHT BLUE highlight (`#00D4FF`)
 *      * Podcast Clip (`podcast_highlight` / `motivational_highlight` / `minimalist_premium`):
 *        Combination of `Vogue` (fallback `Bodoni Moda`) and `Impact`, with YELLOW highlight (`#FFE500`)
 *        where the highlighted word's font color changes to BLACK (`#000000`).
 *  - NO Cimosphere promotional CTA ("Follow Cimosphere", "Ikuti Cimosphere", etc.).
 *  - Mandatory small, unobtrusive Source Attribution at the bottom of the video citing the
 *    YouTube/TikTok URL and/or speaker/creator name without obstructing main subtitles.
 */

const fs = require('fs');
const path = require('path');

const ROOT_DIR = path.resolve(__dirname, '..', '..', '..');
const CLIP_ROOT = path.join(ROOT_DIR, 'clip-motion');
const DESIGN_DIR = path.join(CLIP_ROOT, 'design');
const FONTS_DIR = path.join(CLIP_ROOT, 'assets', 'fonts');
const DESIGN_CFG_PATH = path.join(CLIP_ROOT, 'config', 'design.config.json');
const CTA_CFG_PATH = path.join(CLIP_ROOT, 'config', 'cta.config.json');

function loadDesignTokens(presetId = 'educational_highlight') {
  const designCfg = JSON.parse(fs.readFileSync(DESIGN_CFG_PATH, 'utf8'));
  const palettes = JSON.parse(fs.readFileSync(path.join(DESIGN_DIR, 'color-palette', 'palettes.json'), 'utf8'));
  const subSpec = JSON.parse(fs.readFileSync(path.join(DESIGN_DIR, 'subtitle', 'subtitle-spec.json'), 'utf8'));
  const ctaCfg = fs.existsSync(CTA_CFG_PATH) ? JSON.parse(fs.readFileSync(CTA_CFG_PATH, 'utf8')) : {};
  const preset = (designCfg.presets && designCfg.presets[presetId]) || designCfg.presets.educational_highlight;
  const pal = palettes[preset.id] || palettes.educational_highlight;
  return { preset, pal, subSpec, ctaCfg };
}

function getAvailableFontNames() {
  const names = new Set();
  const dirs = [
    FONTS_DIR,
    'C:\\Windows\\Fonts',
    path.join(process.env.LOCALAPPDATA || '', 'Microsoft', 'Windows', 'Fonts'),
  ];
  for (const d of dirs) {
    if (!d || !fs.existsSync(d)) continue;
    try {
      for (const f of fs.readdirSync(d)) {
        const lower = f.toLowerCase();
        if (!/\.(ttf|otf|ttc)$/i.test(lower)) continue;
        if (lower.includes('luckiest')) names.add('Luckiest Guy');
        if (lower.includes('pressstart2p') || lower.includes('press-start')) names.add('Press Start 2P');
        if (lower.includes('impact')) names.add('Impact');
        if (lower.includes('vogue')) names.add('Vogue');
        if (lower.includes('bodonimoda') || lower.includes('bodoni')) names.add('Bodoni Moda');
        if (lower.includes('playfair')) names.add('Playfair Display');
        if (lower.includes('consol')) names.add('Consolas');
        if (lower.includes('arial')) names.add('Arial');
        if (lower.includes('georgia')) names.add('Georgia');
      }
    } catch (_) {}
  }
  return names;
}

function resolveFontWithFallback(preferred, fallback = 'Arial', availableSet = null) {
  const avail = availableSet || getAvailableFontNames();
  if (avail.has(preferred)) return preferred;
  if (avail.has(fallback)) return fallback;
  return 'Arial';
}

function resolveCategoryStyleKey(presetId = '', contentCategory = '') {
  const p = String(presetId || '').toLowerCase();
  const c = String(contentCategory || '').toLowerCase();
  if (
    p.includes('movie') ||
    p.includes('cinematic') ||
    ['movie', 'film', 'cinema', 'scene', 'trailer', 'storytelling', 'drama', 'action', 'documentary'].includes(c)
  ) {
    return 'movie';
  }
  if (
    p.includes('podcast') ||
    p.includes('motivational') ||
    p.includes('minimalist') ||
    ['podcast', 'interview', 'talkshow', 'conversation', 'discussion', 'motivation', 'minimalist'].includes(c)
  ) {
    return 'podcast';
  }
  return 'educational';
}

function formatAssTime(sec) {
  const s = Math.max(0, Number(sec || 0));
  const hrs = Math.floor(s / 3600);
  const mins = Math.floor((s % 3600) / 60);
  const secs = Math.floor(s % 60);
  const cs = Math.floor((s - Math.floor(s)) * 100);
  return `${hrs}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${String(cs).padStart(2, '0')}`;
}

function sanitizeAssText(text) {
  return String(text || '')
    .replace(/\\/g, '')
    .replace(/\{/g, '(')
    .replace(/\}/g, ')')
    .replace(/\r?\n/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function formatCompactSourceUrl(rawUrl) {
  const s = String(rawUrl || '').trim();
  if (!/^https?:\/\//i.test(s)) return '';
  try {
    const u = new URL(s);
    const host = u.hostname.replace(/^www\./i, '');
    if (host.includes('youtube.com') && u.searchParams.get('v')) {
      return `youtube.com/watch?v=${u.searchParams.get('v')}`;
    }
    if (host === 'youtu.be') {
      return `youtu.be${u.pathname}`;
    }
    if (host.includes('tiktok.com')) {
      return `${host}${u.pathname}`.replace(/\/+$/, '');
    }
    const compact = `${host}${u.pathname}`.replace(/\/+$/, '');
    return compact.length > 52 ? `${compact.slice(0, 49)}...` : compact;
  } catch (_) {
    return s.slice(0, 52);
  }
}

function buildSourceAttributionText({ sourceUrl = '', webpageUrl = '', uploader = '', platform = '', title = '' } = {}) {
  const urlCandidate = webpageUrl || sourceUrl || '';
  const compactUrl = formatCompactSourceUrl(urlCandidate);
  const cleanUploader = sanitizeAssText(uploader);
  const genericUploaders = new Set(['youtube', 'tiktok', 'local_file', 'local studio media', 'telegram direct upload', 'direct_url', '']);
  const meaningfulSpeaker = !genericUploaders.has(cleanUploader.toLowerCase()) ? cleanUploader : '';

  let body = '';
  if (meaningfulSpeaker && compactUrl) {
    body = `${meaningfulSpeaker} · ${compactUrl}`;
  } else if (compactUrl) {
    body = compactUrl;
  } else if (meaningfulSpeaker) {
    body = meaningfulSpeaker;
  } else {
    const cleanTitle = sanitizeAssText(title).slice(0, 48);
    body = cleanTitle || `Sumber ${String(platform || 'Video').toUpperCase()}`;
  }

  const full = `Source: ${body}`;
  return full.length > 84 ? `${full.slice(0, 81)}...` : full;
}

function buildClipAssSubtitles({
  clipId,
  clipStartSec,
  clipEndSec,
  hookHeadline,
  contextTransition,
  contentCategory,
  presetId,
  sourceUrl = '',
  webpageUrl = '',
  sourceUploader = '',
  sourcePlatform = '',
  sourceTitle = '',
  includeStaticOverlays = true,
  transcriptSegments,
  outputAssPath,
}) {
  const { preset, pal, subSpec } = loadDesignTokens(presetId);
  const clipDur = Math.max(1, clipEndSec - clipStartSec);
  const availFonts = getAvailableFontNames();
  const categoryKey = resolveCategoryStyleKey(preset.id, contentCategory);

  // Resolve exact typography & highlight behavior per category
  let headingFont = 'Arial';
  let mainFont = 'Arial';
  let activeFont = null;
  let mainFontSize = 54;
  let wordsPerCue = 4;
  let outlinePx = 5;
  let shadowPx = 2;
  let highlightMode = 'bright_blue'; // 'movie_pop' | 'bright_blue' | 'podcast_yellow_black'
  let badgeLabel = 'EDUCATIONAL CLIP';
  let badgeColor = '&H00FFD400'; // Bright blue default

  if (categoryKey === 'movie') {
    headingFont = resolveFontWithFallback('Luckiest Guy', 'Impact', availFonts);
    mainFont = resolveFontWithFallback('Luckiest Guy', 'Impact', availFonts);
    mainFontSize = 58;
    wordsPerCue = 4;
    outlinePx = 6;
    shadowPx = 3;
    highlightMode = 'movie_pop';
    badgeLabel = 'MOVIE CLIP';
    badgeColor = '&H0015CCFA'; // Golden yellow pop
  } else if (categoryKey === 'educational') {
    headingFont = resolveFontWithFallback('Press Start 2P', 'Consolas', availFonts);
    mainFont = resolveFontWithFallback('Press Start 2P', 'Consolas', availFonts);
    mainFontSize = 34; // Pixel font is wide; 34px is crisp and readable on mobile without overflow
    wordsPerCue = 3;
    outlinePx = 4;
    shadowPx = 2;
    highlightMode = 'bright_blue';
    badgeLabel = 'EDUCATIONAL CLIP';
    badgeColor = '&H00FFD400'; // Bright blue (#00D4FF in BGR)
  } else {
    // Podcast Clip: Combination of Vogue (fallback Bodoni Moda) and Impact
    // Yellow highlight (#FFE500 -> &H0000E5FF) with BLACK font color (&H00000000) when highlighted
    const vogueResolved = resolveFontWithFallback('Vogue', 'Bodoni Moda', availFonts);
    const impactResolved = resolveFontWithFallback('Impact', 'Arial', availFonts);
    headingFont = vogueResolved;
    mainFont = vogueResolved;
    activeFont = impactResolved;
    mainFontSize = 56;
    wordsPerCue = 4;
    outlinePx = 5;
    shadowPx = 2;
    highlightMode = 'podcast_yellow_black';
    badgeLabel = 'PODCAST CLIP';
    badgeColor = '&H0000E5FF'; // Bright yellow (#FFE500 in BGR)
  }

  // Extract words and enforce FULL CAPSLOCK on ALL subtitles
  const words = [];
  for (const seg of transcriptSegments || []) {
    if (Array.isArray(seg.words) && seg.words.length > 0) {
      for (const w of seg.words) {
        if (w.end > clipStartSec && w.start < clipEndSec) {
          const cleanWord = sanitizeAssText(w.word).toUpperCase();
          if (cleanWord) {
            words.push({
              word: cleanWord,
              start: Math.max(0, w.start - clipStartSec),
              end: Math.min(clipDur, w.end - clipStartSec),
            });
          }
        }
      }
    } else if (seg.end > clipStartSec && seg.start < clipEndSec) {
      const segWords = sanitizeAssText(seg.text).toUpperCase().split(/\s+/).filter(Boolean);
      const s0 = Math.max(0, seg.start - clipStartSec);
      const e0 = Math.min(clipDur, seg.end - clipStartSec);
      const step = Math.max(0.15, (e0 - s0) / Math.max(1, segWords.length));
      segWords.forEach((sw, idx) => {
        words.push({
          word: sw,
          start: s0 + idx * step,
          end: Math.min(clipDur, s0 + (idx + 1) * step),
        });
      });
    }
  }

  const chunks = [];
  for (let i = 0; i < words.length; i += wordsPerCue) {
    const slice = words.slice(i, i + wordsPerCue);
    if (slice.length > 0) {
      chunks.push({
        start: slice[0].start,
        end: Math.max(slice[0].start + 0.35, slice[slice.length - 1].end),
        words: slice,
      });
    }
  }

  const hookFontSize = categoryKey === 'educational' ? 26 : 42;
  const subMarginV = Number((subSpec.position && subSpec.position.margin_v) || 360);
  const srcMarginV = Number((subSpec.source_attribution && subSpec.source_attribution.margin_v) || 195);
  const srcFontSize = Number((subSpec.source_attribution && subSpec.source_attribution.font_size) || 21);

  const assHeader = `[Script Info]
Title: Clip-Motion ${clipId} (${preset.name})
ScriptType: v4.00+
PlayResX: 1080
PlayResY: 1920
WrapStyle: 0
ScaledBorderAndShadow: yes

[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: CategoryBadge,Arial,22,${badgeColor},&H000000FF,&H000F172A,${pal.ass_back},-1,0,0,0,100,100,2,0,3,6,0,8,70,70,145,1
Style: HookBanner,${headingFont},${hookFontSize},&H00FFFFFF,&H000000FF,&H00090A0F,${pal.ass_back},-1,0,0,0,100,100,1,0,1,4,2,8,75,75,198,1
Style: ContextPill,Arial,24,${badgeColor},&H000000FF,&H000F172A,${pal.ass_back},-1,0,0,0,100,100,1,0,3,5,0,8,80,80,280,1
Style: MainSub,${mainFont},${mainFontSize},&H00FFFFFF,&H000000FF,&H00090A0F,${pal.ass_back},-1,0,0,0,100,100,1,0,1,${outlinePx},${shadowPx},2,70,130,${subMarginV},1
Style: SourceCredit,Arial,${srcFontSize},&H00E2E8F0,&H000000FF,&H00090A0F,&HB8090A0F,0,0,0,0,100,100,0.5,0,3,5,0,2,70,130,${srcMarginV},1

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
`;

  const events = [];
  const hookClean = sanitizeAssText(hookHeadline || 'HIGHLIGHT UTAMA').toUpperCase().slice(0, 56);
  const ctxClean = sanitizeAssText(contextTransition || `Konteks: ${hookClean}`).slice(0, 68);
  const sourceAttributionText = buildSourceAttributionText({
    sourceUrl,
    webpageUrl,
    uploader: sourceUploader,
    platform: sourcePlatform,
    title: sourceTitle,
  });

  // 1. HOOK / INTRO (When PIL PNG overlay is active, PIL draws CategoryBadge + HookBanner; otherwise ASS draws them)
  if (includeStaticOverlays) {
    events.push(`Dialogue: 2,${formatAssTime(0)},${formatAssTime(clipDur)},CategoryBadge,,0,0,0,,{\\fad(180,250)}  ${badgeLabel}  `);
    events.push(`Dialogue: 2,${formatAssTime(0)},${formatAssTime(clipDur)},HookBanner,,0,0,0,,{\\fad(180,250)}${hookClean}`);
  } else {
    events.push(`Comment: 0,${formatAssTime(0)},${formatAssTime(clipDur)},SourceCredit,,0,0,0,,PIL_OVERLAY_ACTIVE | ${badgeLabel} | ${sourceAttributionText}`);
  }

  // 2. CONTEXT TRANSITION (0.25s -> 4.2s context bridge pill)
  const ctxEnd = Math.min(clipDur - 0.5, 4.2);
  if (ctxEnd > 1.0) {
    events.push(`Dialogue: 2,${formatAssTime(0.25)},${formatAssTime(ctxEnd)},ContextPill,,0,0,0,,{\\fad(200,250)}  ${ctxClean}  `);
  }

  // 3. MAIN CLIP (FULL CAPSLOCK dynamic word-by-word highlighted subtitles)
  for (const chunk of chunks) {
    for (let wi = 0; wi < chunk.words.length; wi++) {
      const activeWord = chunk.words[wi];
      const wStart = activeWord.start;
      const wEnd = wi < chunk.words.length - 1 ? Math.max(wStart + 0.12, chunk.words[wi + 1].start) : chunk.end;

      const renderedWords = chunk.words.map((w, idx) => {
        const upperWord = w.word.toUpperCase();
        if (idx === wi) {
          if (highlightMode === 'podcast_yellow_black') {
            // Podcast Clip: Impact font on active word + Bright Yellow highlight (#FFE500 -> &H0000E5FF) + BLACK text (&H00000000)
            return `{\\fn${activeFont}\\b1\\c&H00000000&\\3c&H0000E5FF&\\bord10\\shad0\\fscx106\\fscy106} ${upperWord} {\\r}`;
          }
          if (highlightMode === 'bright_blue') {
            // Educational Clip: Press Start 2P + Bright Blue highlight (#00D4FF -> &H00FFD400)
            return `{\\c&H00FFD400&\\3c&H00331A00&\\bord5\\fscx108\\fscy108}${upperWord}{\\r}`;
          }
          // Movie Clip: Luckiest Guy + energetic golden highlight pop
          return `{\\c&H0015CCFA&\\3c&H00090A0F&\\bord7\\fscx108\\fscy108}${upperWord}{\\r}`;
        }
        return upperWord;
      }).join(' ');

      events.push(`Dialogue: 3,${formatAssTime(wStart)},${formatAssTime(wEnd)},MainSub,,0,0,0,,${renderedWords}`);
    }
  }

  // 4. MANDATORY THIRD-PARTY SOURCE ATTRIBUTION (Drawn by PIL PNG overlay when active, or ASS fallback)
  if (includeStaticOverlays) {
    events.push(
      `Dialogue: 2,${formatAssTime(0.3)},${formatAssTime(clipDur)},SourceCredit,,0,0,0,,{\\fad(250,250)}  ${sourceAttributionText}  `
    );
  }

  fs.mkdirSync(path.dirname(outputAssPath), { recursive: true });
  fs.writeFileSync(outputAssPath, assHeader + events.join('\n') + '\n', 'utf8');
  return {
    ass_path: outputAssPath,
    fonts_dir: FONTS_DIR,
    cues_count: chunks.length,
    words_highlighted: words.length,
    preset_used: preset.id,
    category_style: categoryKey,
    badge_label: badgeLabel,
    hook_clean: hookClean,
    typography_used: {
      uppercase: true,
      heading_font: headingFont,
      main_font: mainFont,
      active_font: activeFont || mainFont,
      highlight_mode: highlightMode,
    },
    source_attribution: sourceAttributionText,
    promotional_cta_used: null,
  };
}

module.exports = {
  FONTS_DIR,
  loadDesignTokens,
  getAvailableFontNames,
  resolveFontWithFallback,
  resolveCategoryStyleKey,
  buildSourceAttributionText,
  buildClipAssSubtitles,
};
