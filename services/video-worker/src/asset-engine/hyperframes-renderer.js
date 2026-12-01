'use strict';

/**
 * Official HeyGen HyperFrames (v0.9.81) HTML/CSS/GSAP Motion Renderer
 * Implements docs/CIMOSPHERE_DESIGN_TEMPLATE.md and .agents/skills/cimosphere-hyperframes-design/SKILL.md:
 *  - Deterministic 1080x1920 @ 30 FPS composition using data-composition-id, data-start,
 *    data-duration, class="clip", and paused GSAP timeline registered on window.__timelines["main"].
 *  - Enforces all 6 vertical safe zones (Header, Headline, Motion Stage, Character + Cloud Bubble,
 *    Active-Highlight Subtitle Pill synced to cues, and Pulsing CTA Banner).
 *  - Injects ffmpeg-static and ffprobe-static into PATH when invoking hyperframes CLI.
 */

const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');
const ffmpegPath = require('ffmpeg-static');
const ffprobeStatic = require('ffprobe-static');
const { getPalette } = require('../design-system/tokens');

const ffprobePath = ffprobeStatic.path || ffprobeStatic;
const WORKER_DIR = path.resolve(__dirname, '..', '..');
const PUBLIC_DIR = path.join(WORKER_DIR, 'public');
const HYPERFRAMES_BIN = path.join(WORKER_DIR, 'node_modules', 'hyperframes', 'bin', 'hyperframes.mjs');
const LOCAL_GSAP_MIN = path.join(WORKER_DIR, 'node_modules', 'gsap', 'dist', 'gsap.min.js');

function escHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function isHyperframesCliReady() {
  return fs.existsSync(HYPERFRAMES_BIN) && fs.existsSync(LOCAL_GSAP_MIN);
}

function buildHeaderHtml(palette, creativeDirection, scene, sceneIndex, totalScenes) {
  const chips =
    Array.isArray(creativeDirection.top_chips) && creativeDirection.top_chips.length > 0
      ? creativeDirection.top_chips.slice(0, 5)
      : ['01 HOOK', '02 KONSEP', '03 MEKANISME', '04 ANALISIS', '05 SOLUSI'];
  const activeIdx = Math.min(chips.length - 1, sceneIndex);
  const pct = Math.min(100, Math.round(((sceneIndex + 1) / Math.max(1, totalScenes)) * 100));

  if (palette.id === 'editorial_warm_paper') {
    const pills = chips
      .map((c, idx) => {
        const active = idx === activeIdx;
        return `<div class="ed-chip ${active ? 'active' : ''}">
          <span>${escHtml(c)}</span>${active ? '<i class="ed-dot"></i>' : ''}
        </div>`;
      })
      .join('');
    return `<div class="zone-header ed-header">${pills}</div>`;
  }

  if (palette.id === 'system_blueprint_light') {
    const pills = chips
      .map((c, idx) => `<div class="bp-tag ${idx === activeIdx ? 'active' : ''}">○ ${escHtml(c)}</div>`)
      .join('');
    return `<div class="zone-header bp-header">
      <div class="bp-bar">
        <div class="bp-brand">⊞ CIMOSPHERE 101</div>
        <div class="bp-sec">${escHtml(String(scene.section || scene.scene_type || 'BLUEPRINT').toUpperCase())}</div>
        <div class="bp-num">${String(sceneIndex + 1).padStart(2, '0')} / ${String(totalScenes).padStart(2, '0')}</div>
      </div>
      <div class="bp-tags">${pills}</div>
    </div>`;
  }

  return `<div class="zone-header dark-header">
    <div class="dark-row">
      <div class="dark-badge" style="border-color:${palette.accentPrimary};color:${palette.accentPrimary}">
        <span>🚀 CIMOSPHERE</span><span style="opacity:.45">|</span>
        <span style="color:${palette.textPrimary}">${escHtml(String(scene.section || scene.scene_type || '').toUpperCase().replace('_SCENE', ''))}</span>
      </div>
      <div class="dark-counter" style="color:${palette.accentSecondary}">SCENE ${String(sceneIndex + 1).padStart(2, '0')}/${String(totalScenes).padStart(2, '0')}</div>
    </div>
    <div class="dark-track"><div class="dark-fill" style="width:${pct}%;background:linear-gradient(90deg,${palette.accentPrimary},${palette.accentSecondary})"></div></div>
  </div>`;
}

function buildCharacterBannerHtml(scene, palette, idx, compact = false) {
  const char = scene.character || {};
  if (char.visible === false) return '';
  const sprite = char.sprite_file || 'explain-pose-no-bg.png';
  const speech = char.speech_bubble || scene.speech_bubble || scene.on_screen_text || '';
  const isRight = char.position !== 'left';
  return `
  <div class="zone-char ${isRight ? 'char-right' : 'char-left'} ${compact ? 'char-compact' : ''}">
    <div class="char-sprite-wrap anim-char-${idx}">
      <img class="char-img" src="assets/${escHtml(sprite)}" alt="Cimosphere" />
    </div>
    <div class="char-bubble anim-bubble-${idx}" style="background:${palette.isLight ? '#FFFFFF' : 'rgba(15,23,42,0.92)'};border-color:${palette.isLight ? '#0F172A' : (char.accent_color || palette.accentPrimary)};color:${palette.textPrimary}">
      <div class="char-tag" style="background:${char.accent_color || palette.accentPrimary}">
        ${escHtml(char.expression_emoji || '👨‍🚀')} CIMOSPHERE · ${escHtml(char.expression_tag || 'AI ENGINEER')}
      </div>
      <div class="char-speech">“${escHtml(speech.slice(0, 92))}”</div>
    </div>
  </div>`;
}

function buildSideCharacterHtml(scene, palette, idx) {
  const char = scene.character || {};
  const sprite = char.sprite_file || 'explain-pose-no-bg.png';
  const speech = char.speech_bubble || scene.speech_bubble || scene.on_screen_text || '';
  return `
  <div class="side-char">
    <div class="cloud-bubble anim-bubble-${idx}">
      ☁️ “${escHtml(speech.slice(0, 68))}”
      <div class="cloud-tail"></div>
    </div>
    <div class="side-sprite-wrap anim-char-${idx}">
      <img class="char-img" src="assets/${escHtml(sprite)}" alt="Cimosphere" />
    </div>
    <div class="side-label" style="border-color:${char.accent_color || palette.accentPrimary}">
      ${escHtml(char.expression_emoji || '👨‍🚀')} ${escHtml(char.pose_label || 'CIMOSPHERE')}
    </div>
  </div>`;
}

function buildSceneBodyHtml(scene, palette, idx, topic, cta, assetRelName) {
  const st = scene.scene_type || 'illustration_scene';
  const headline = escHtml(scene.on_screen_text || topic);
  const narration = escHtml(scene.narration || '');
  const formula = escHtml(scene.formula_or_metric || 'CIMOSPHERE CORE INSIGHT');
  const assetImg = assetRelName
    ? `<div class="media-stage anim-media-${idx}" style="border-color:${palette.cardBorder};background:${palette.cardBg}">
         <img class="media-img" src="assets/${escHtml(assetRelName)}" alt="Visual" />
       </div>`
    : '';

  if (st === 'comparison_scene') {
    const cmp = scene.comparison || {
      left_title: 'CARA LAMA',
      left_badge: '❌ KONVENSIONAL',
      left_points: ['Manual & lambat', 'Rawan salah', 'Output terbatas'],
      right_title: 'CARA BARU',
      right_badge: '✅ OPTIMAL',
      right_points: ['Terstruktur & mandiri', 'Presisi tinggi', 'Hasil nyata'],
    };
    const lPts = (cmp.left_points || []).slice(0, 3).map((p) => `<div class="cmp-pt left-pt">• ${escHtml(p)}</div>`).join('');
    const rPts = (cmp.right_points || []).slice(0, 3).map((p) => `<div class="cmp-pt right-pt">✓ ${escHtml(p)}</div>`).join('');
    return `
      <div class="zone-headline center anim-head-${idx}">
        <div class="h-main" style="font-family:${palette.fontHeading}">${headline}</div>
      </div>
      <div class="cmp-grid">
        <div class="cmp-card cmp-left anim-card-${idx}" style="background:${palette.cardBg}">
          <div class="cmp-badge bad">${escHtml(cmp.left_badge)}</div>
          <div class="cmp-title">${escHtml(cmp.left_title)}</div>
          ${lPts}
        </div>
        <div class="cmp-card cmp-right anim-card-${idx}" style="background:${palette.cardBg}">
          <div class="cmp-badge good">${escHtml(cmp.right_badge)}</div>
          <div class="cmp-title">${escHtml(cmp.right_title)}</div>
          ${rPts}
        </div>
      </div>
      ${buildCharacterBannerHtml(scene, palette, idx, true)}`;
  }

  if (st === 'process_scene' || st === 'character_scene') {
    const steps = (Array.isArray(scene.bullet_points) && scene.bullet_points.length >= 2
      ? scene.bullet_points
      : [scene.on_screen_text || topic, 'Analisis mekanisme sistem', 'Eksekusi terukur']
    ).slice(0, 3);
    const cards = steps
      .map(
        (s, i) => `
        <div class="step-card anim-card-${idx} ${i === 0 ? 'primary' : ''}" style="background:${palette.cardBg};border-color:${i === 0 ? palette.accentPrimary : palette.cardBorder}">
          <div class="step-num" style="background:${i === 0 ? palette.accentPrimary : 'transparent'};border-color:${palette.accentPrimary};color:${i === 0 ? '#0F172A' : palette.textPrimary}">${i + 1}</div>
          <div>
            <div class="step-kicker" style="color:${palette.textMuted}">LANGKAH 0${i + 1}</div>
            <div class="step-text">${escHtml(s)}</div>
          </div>
        </div>
        ${i < steps.length - 1 ? `<div class="step-arrow" style="color:${palette.accentPrimary}">↓</div>` : ''}`
      )
      .join('');
    return `
      <div class="split-layout">
        ${buildSideCharacterHtml(scene, palette, idx)}
        <div class="split-right">
          <div class="h-split anim-head-${idx}" style="font-family:${palette.fontHeading}">${headline}</div>
          ${cards}
          ${st === 'character_scene' && assetRelName ? `<div class="media-mini anim-media-${idx}"><img class="media-img" src="assets/${escHtml(assetRelName)}" alt="Visual" /></div>` : ''}
        </div>
      </div>`;
  }

  if (st === 'data_visualization_scene' || st === 'timeline_scene') {
    const pts = (Array.isArray(scene.data_points) && scene.data_points.length > 0
      ? scene.data_points
      : [
          { label: 'Tahap 1', value: 40, unit: '%', highlight: false },
          { label: 'Tahap 2', value: 75, unit: '%', highlight: true },
          { label: 'Tahap 3', value: 95, unit: '%', highlight: true },
        ]
    ).slice(0, 4);
    const rows = pts
      .map((d, i) => {
        const val = Math.min(100, Math.max(12, Number(d.value || 55)));
        return `<div class="bar-row anim-card-${idx}">
          <div class="bar-top">
            <span>${escHtml(d.label)}</span>
            <span style="color:${d.highlight ? palette.accentPrimary : palette.textSecondary}">${val}${escHtml(d.unit || '%')}</span>
          </div>
          <div class="bar-bg">
            <div class="bar-fill anim-bar-${idx}" data-target-w="${val}%" style="width:0%;background:${d.highlight ? `linear-gradient(90deg,${palette.accentPrimary},${palette.accentSecondary})` : '#64748B'}"></div>
          </div>
        </div>`;
      })
      .join('');
    return `
      <div class="zone-headline anim-head-${idx}">
        <div class="h-main" style="font-family:${palette.fontHeading}">${st === 'timeline_scene' ? '⏳ ' : '📈 '}${headline}</div>
        <div class="h-formula" style="color:${palette.accentPrimary}">${formula}</div>
      </div>
      <div class="data-card" style="background:${palette.cardBg};border-color:${palette.cardBorder}">
        ${rows}
      </div>
      ${buildCharacterBannerHtml(scene, palette, idx, true)}`;
  }

  if (st === 'kinetic_typography_scene' || st === 'quote_scene') {
    return `
      <div class="kinetic-wrap">
        <div class="kinetic-pill anim-head-${idx}" style="background:${palette.highlightBg};color:${palette.highlightText}">💡 PRINSIP UTAMA</div>
        <div class="kinetic-quote anim-head-${idx}" style="font-family:${palette.fontHeading}">“${headline}”</div>
        <div class="kinetic-sub anim-card-${idx}" style="border-left-color:${palette.accentPrimary};color:${palette.textSecondary}">${narration}</div>
      </div>`;
  }

  if (st === 'conclusion_scene') {
    const ctaText = escHtml(cta || 'Ikuti Cimosphere untuk belajar AI & Sains setiap hari!');
    const celeScene = {
      ...scene,
      character: {
        ...(scene.character || {}),
        visible: true,
        sprite_file: 'shock-pose-no-bg.png',
        expression_emoji: '🚀',
        expression_tag: 'KESIMPULAN & CTA',
        position: 'right',
      },
    };
    return `
      <div class="concl-card anim-card-${idx}" style="background:${palette.cardBg};border-color:${palette.accentPrimary}">
        <div class="concl-kicker" style="color:${palette.accentPrimary}">🚀 KESIMPULAN & LANGKAH SELANJUTNYA</div>
        <div class="h-main" style="font-family:${palette.fontHeading};margin-bottom:16px">${headline}</div>
        <div class="concl-body" style="color:${palette.textSecondary}">${narration}</div>
        <div class="cta-banner anim-cta-${idx}" style="background:${palette.highlightBg};color:${palette.highlightText}">
          🔔 ${ctaText}
        </div>
      </div>
      ${buildCharacterBannerHtml(celeScene, palette, idx, false)}`;
  }

  // Default: hero_scene, diagram_scene, illustration_scene, infographic_scene, full_visual_scene, stock_footage_scene
  const showChar = st !== 'full_visual_scene';
  return `
    <div class="zone-headline center anim-head-${idx}">
      <div class="formula-pill" style="border-color:${palette.accentPrimary};color:${palette.isLight ? '#FFFFFF' : palette.accentPrimary};background:${palette.isLight ? '#0F172A' : 'rgba(56,189,248,0.14)'}">⚡ ${formula}</div>
      <div class="h-hero" style="font-family:${palette.fontHeading}">${headline}</div>
      <div class="h-sub" style="color:${palette.textSecondary}">${narration.slice(0, 145)}</div>
    </div>
    ${assetImg}
    ${showChar ? buildCharacterBannerHtml(scene, palette, idx, true) : ''}`;
}

function buildSubtitleCueHtml(cues, palette) {
  if (!Array.isArray(cues) || cues.length === 0) return '';
  return cues
    .map((c, idx) => {
      const start = Math.max(0, Number(c.start || 0));
      const dur = Math.max(0.25, Number(c.end || start + 2) - start);
      const words = String(c.text || '').trim().split(/\s+/).slice(0, 9);
      if (words.length === 0) return '';
      const hlIdx = Math.min(words.length - 1, Math.max(0, Math.floor(words.length / 2)));
      const spans = words
        .map((w, wi) =>
          wi === hlIdx || wi === hlIdx + 1
            ? `<span class="hl-word" style="background:${palette.highlightBg};color:${palette.highlightText}">${escHtml(w)}</span>`
            : `<span>${escHtml(w)}</span>`
        )
        .join(' ');
      return `<div id="sub_${idx}" class="clip sub-cue" data-start="${start.toFixed(2)}" data-duration="${dur.toFixed(2)}" data-track-index="10">
        <div class="sub-pill" style="background:${palette.captionBg};border-color:${palette.captionBorder};color:${palette.captionText}">${spans}</div>
      </div>`;
    })
    .join('\n');
}

/**
 * Generates the HyperFrames project directory (index.html + local gsap + copied assets)
 * and renders it deterministically to MP4 via `hyperframes render`.
 */
async function renderWithHyperframes({
  contentId,
  projectDir,
  outputMp4Path,
  scenes,
  cues,
  creativeDirection = {},
  topic = '',
  cta = '',
  totalDurationSec = 60,
}) {
  const assetsOutDir = path.join(projectDir, 'assets');
  fs.mkdirSync(assetsOutDir, { recursive: true });

  // Copy local GSAP into project assets for 100% offline deterministic rendering
  fs.copyFileSync(LOCAL_GSAP_MIN, path.join(assetsOutDir, 'gsap.min.js'));

  const palette = getPalette(creativeDirection.color_palette || 'cimosphere_blue', 0);

  // Copy character sprites & generated SVG/media assets into projectDir/assets/
  const sceneAssetNames = [];
  for (let i = 0; i < scenes.length; i++) {
    const sc = scenes[i];
    const sprite = (sc.character && sc.character.sprite_file) || 'explain-pose-no-bg.png';
    for (const sFile of [sprite, 'shock-pose-no-bg.png', 'cimosphere-no-bg.png']) {
      const srcSprite = path.join(PUBLIC_DIR, sFile);
      const dstSprite = path.join(assetsOutDir, sFile);
      if (fs.existsSync(srcSprite) && !fs.existsSync(dstSprite)) {
        fs.copyFileSync(srcSprite, dstSprite);
      }
    }

    let assetRelName = null;
    const primary = sc.primary_asset;
    if (primary && primary.abs_path && fs.existsSync(primary.abs_path)) {
      const bn = path.basename(primary.abs_path);
      fs.copyFileSync(primary.abs_path, path.join(assetsOutDir, bn));
      assetRelName = bn;
    }
    sceneAssetNames.push(assetRelName);
  }

  // Build scene clips & GSAP choreography script
  let cursorSec = 0;
  const sceneHtmlBlocks = [];
  const gsapCommands = [];

  for (let i = 0; i < scenes.length; i++) {
    const sc = scenes[i];
    const dur = Math.max(3, Number(sc.duration_sec || sc.duration_seconds || totalDurationSec / scenes.length));
    const startSec = cursorSec;
    cursorSec += dur;

    const headerHtml = buildHeaderHtml(palette, creativeDirection, sc, i, scenes.length);
    const bodyHtml = buildSceneBodyHtml(sc, palette, i, topic, cta, sceneAssetNames[i]);

    sceneHtmlBlocks.push(`
    <section id="scene_${i}" class="clip scene-wrap" data-start="${startSec.toFixed(2)}" data-duration="${dur.toFixed(2)}" data-track-index="1">
      <div class="scene-inner">
        ${headerHtml}
        ${bodyHtml}
      </div>
    </section>`);

    const t0 = startSec.toFixed(2);
    const tOut = Math.max(startSec + 0.5, startSec + dur - 0.35).toFixed(2);

    gsapCommands.push(`
      // Scene ${i + 1}: ${sc.scene_type} (${startSec.toFixed(2)}s -> ${(startSec + dur).toFixed(2)}s)
      tl.fromTo("#scene_${i} .scene-inner", { opacity: 0, scale: 0.985 }, { opacity: 1, scale: 1, duration: 0.35, ease: "power2.out" }, ${t0});
      if (document.querySelector(".anim-head-${i}")) {
        tl.fromTo(".anim-head-${i}", { opacity: 0, y: 26 }, { opacity: 1, y: 0, duration: 0.5, ease: "power3.out" }, ${(startSec + 0.08).toFixed(2)});
      }
      if (document.querySelector(".anim-media-${i}")) {
        tl.fromTo(".anim-media-${i}", { opacity: 0, clipPath: "inset(0 100% 0 0)", scale: 0.96 }, { opacity: 1, clipPath: "inset(0 0% 0 0)", scale: 1, duration: 0.72, ease: "power3.out" }, ${(startSec + 0.16).toFixed(2)});
        tl.to(".anim-media-${i} .media-img", { scale: 1.035, duration: ${Math.max(1, dur - 0.8).toFixed(2)}, ease: "none" }, ${(startSec + 0.6).toFixed(2)});
      }
      if (document.querySelectorAll(".anim-card-${i}").length) {
        tl.fromTo(".anim-card-${i}", { opacity: 0, y: 24 }, { opacity: 1, y: 0, duration: 0.48, stagger: 0.2, ease: "power3.out" }, ${(startSec + 0.18).toFixed(2)});
      }
      document.querySelectorAll(".anim-bar-${i}").forEach(function(el, bi) {
        var tw = el.getAttribute("data-target-w") || "75%";
        tl.to(el, { width: tw, duration: 0.85, ease: "power3.out" }, ${(startSec + 0.35).toFixed(2)} + bi * 0.14);
      });
      if (document.querySelector(".anim-char-${i}")) {
        tl.fromTo(".anim-char-${i}", { opacity: 0, y: 36, scale: 0.92 }, { opacity: 1, y: 0, scale: 1, duration: 0.52, ease: "back.out(1.4)" }, ${(startSec + 0.12).toFixed(2)});
        tl.to(".anim-char-${i}", { y: -8, rotation: 1.4, duration: 1.6, yoyo: true, repeat: ${Math.max(1, Math.floor((dur - 0.8) / 1.6))}, ease: "sine.inOut" }, ${(startSec + 0.7).toFixed(2)});
      }
      if (document.querySelector(".anim-bubble-${i}")) {
        tl.fromTo(".anim-bubble-${i}", { opacity: 0, scale: 0.86, y: 12 }, { opacity: 1, scale: 1, y: 0, duration: 0.45, ease: "back.out(1.6)" }, ${(startSec + 0.28).toFixed(2)});
      }
      if (document.querySelector(".anim-cta-${i}")) {
        tl.to(".anim-cta-${i}", { scale: 1.03, duration: 0.7, yoyo: true, repeat: ${Math.max(1, Math.floor((dur - 0.9) / 0.8))}, ease: "sine.inOut" }, ${(startSec + 0.8).toFixed(2)});
      }
      ${i < scenes.length - 1 ? `tl.to("#scene_${i} .scene-inner", { opacity: 0, duration: 0.32, ease: "power2.in" }, ${tOut});` : ''}
    `);
  }

  // Subtitle cue gentle pop synchronized to cues (clip visibility managed by HyperFrames via data-start/data-duration)
  const subHtml = buildSubtitleCueHtml(cues, palette);
  const subGsap = (cues || [])
    .map((c, idx) => {
      const s = Math.max(0, Number(c.start || 0));
      return `
      tl.fromTo("#sub_${idx} .sub-pill", { opacity: 0, y: 10, scale: 0.96 }, { opacity: 1, y: 0, scale: 1, duration: 0.18, ease: "power2.out" }, ${s.toFixed(2)});`;
    })
    .join('\n');

  const finalDur = Math.max(totalDurationSec, cursorSec);

  const html = `<!doctype html>
<html lang="id">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=1080, height=1920" />
  <script src="assets/gsap.min.js"></script>
  <style>
    * { margin: 0; padding: 0; box-sizing: border-box; }
    html, body {
      width: 1080px; height: 1920px; overflow: hidden;
      background: ${palette.bgGradient};
      font-family: ${palette.fontBody};
      color: ${palette.textPrimary};
    }
    #root {
      position: relative; width: 1080px; height: 1920px; overflow: hidden;
      background: ${palette.bgGradient};
    }
    .grid-bg {
      position: absolute; inset: 0; pointer-events: none;
      background-image: linear-gradient(${palette.gridColor} 1.5px, transparent 1.5px),
                        linear-gradient(90deg, ${palette.gridColor} 1.5px, transparent 1.5px);
      background-size: ${palette.gridSize};
    }
    .scene-wrap {
      position: absolute; inset: 0;
    }
    .scene-inner {
      position: absolute; inset: 0;
    }
    /* ZONE 1: Header */
    .zone-header { position: absolute; top: 56px; left: 48px; right: 48px; z-index: 20; }
    .ed-header { display: flex; gap: 12px; }
    .ed-chip {
      flex: 1; background: #fff; border: 1.5px dashed #CBD5E1; border-radius: 12px;
      padding: 10px 12px; position: relative; font-family: ${palette.fontMono};
      font-size: 15px; font-weight: 800; color: #64748B; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
    }
    .ed-chip.active { border: 2.5px solid #0F172A; color: #0F172A; box-shadow: 0 6px 16px rgba(15,23,42,0.08); }
    .ed-dot { position: absolute; top: 10px; right: 10px; width: 10px; height: 10px; border-radius: 50%; background: #EF4444; }
    .bp-bar {
      display: flex; background: #fff; border-radius: 14px; border: 2px solid #CBD5E1; overflow: hidden;
      font-family: ${palette.fontMono}; font-size: 19px; font-weight: 800;
    }
    .bp-brand { background: #0F172A; color: #fff; padding: 14px 22px; }
    .bp-sec { flex: 1; padding: 14px 18px; text-align: center; color: #334155; }
    .bp-num { padding: 14px 22px; border-left: 1.5px solid #E2E8F0; color: #4F46E5; }
    .bp-tags { display: flex; gap: 10px; justify-content: center; margin-top: 10px; }
    .bp-tag { background: #fff; border: 1px solid #CBD5E1; border-radius: 8px; padding: 6px 12px; font-family: ${palette.fontMono}; font-size: 14px; font-weight: 700; color: #64748B; }
    .bp-tag.active { background: #EEF2FF; border: 2px solid #4F46E5; color: #4F46E5; }
    .dark-row { display: flex; justify-content: space-between; align-items: center; margin-bottom: 12px; }
    .dark-badge { display: flex; gap: 12px; background: rgba(15,23,42,0.86); border: 2px solid; border-radius: 999px; padding: 10px 24px; font-family: ${palette.fontMono}; font-size: 20px; font-weight: 800; }
    .dark-counter { background: rgba(15,23,42,0.86); border: 1.5px solid rgba(148,163,184,0.35); border-radius: 999px; padding: 10px 22px; font-family: ${palette.fontMono}; font-size: 20px; font-weight: 800; }
    .dark-track { width: 100%; height: 8px; background: rgba(255,255,255,0.12); border-radius: 999px; overflow: hidden; }
    .dark-fill { height: 100%; }

    /* ZONE 2: Headline */
    .zone-headline { position: absolute; top: 158px; left: 52px; right: 52px; }
    .zone-headline.center { text-align: center; }
    .formula-pill { display: inline-block; border: 2px solid; border-radius: 999px; padding: 7px 22px; font-family: ${palette.fontMono}; font-size: 19px; font-weight: 800; margin-bottom: 12px; }
    .h-hero { font-size: 54px; font-weight: 900; line-height: 1.12; margin-bottom: 10px; }
    .h-main { font-size: 48px; font-weight: 900; line-height: 1.16; margin-bottom: 10px; }
    .h-sub { font-size: 24px; font-weight: 500; line-height: 1.34; max-width: 900px; margin: 0 auto; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
    .h-formula { font-family: ${palette.fontMono}; font-size: 22px; font-weight: 800; }

    /* ZONE 3: Motion Graphic / Diagram Stage */
    .media-stage {
      position: absolute; top: 470px; left: 52px; right: 52px; height: 575px;
      border-radius: 28px; border: 2.5px solid; overflow: hidden; padding: 14px;
      display: flex; align-items: center; justify-content: center;
      box-shadow: ${palette.cardShadow};
    }
    .media-img { width: 100%; height: 100%; object-fit: contain; }
    .media-mini { margin-top: 16px; height: 300px; border-radius: 22px; overflow: hidden; }

    /* Comparison & Process & Data Cards */
    .cmp-grid { position: absolute; top: 320px; left: 52px; right: 52px; height: 680px; display: flex; gap: 22px; }
    .cmp-card { flex: 1; border-radius: 28px; padding: 28px; border: 3px solid; box-shadow: ${palette.cardShadow}; display: flex; flex-direction: column; gap: 16px; }
    .cmp-left { border-color: #EF4444; }
    .cmp-right { border-color: #10B981; }
    .cmp-badge { align-self: flex-start; border-radius: 999px; padding: 6px 18px; font-family: ${palette.fontMono}; font-size: 18px; font-weight: 900; }
    .cmp-badge.bad { background: rgba(239,68,68,0.16); color: #EF4444; }
    .cmp-badge.good { background: rgba(16,185,129,0.18); color: #10B981; }
    .cmp-title { font-size: 30px; font-weight: 900; }
    .cmp-pt { font-size: 24px; line-height: 1.38; padding: 14px 16px; border-radius: 14px; background: rgba(148,163,184,0.1); }
    .split-layout { position: absolute; top: 185px; left: 48px; right: 48px; bottom: 230px; display: flex; gap: 26px; align-items: center; }
    .split-right { flex: 1; display: flex; flex-direction: column; gap: 14px; }
    .h-split { font-size: 42px; font-weight: 900; margin-bottom: 8px; }
    .step-card { border-radius: 24px; padding: 22px 24px; border: 2.5px dashed; display: flex; gap: 18px; align-items: flex-start; box-shadow: ${palette.cardShadow}; }
    .step-card.primary { border-style: solid; border-width: 3px; }
    .step-num { width: 46px; height: 46px; border-radius: 12px; border: 2.5px solid; display: flex; align-items: center; justify-content: center; font-family: ${palette.fontMono}; font-size: 22px; font-weight: 900; flex-shrink: 0; }
    .step-kicker { font-family: ${palette.fontMono}; font-size: 15px; font-weight: 800; letter-spacing: 1.5px; margin-bottom: 4px; }
    .step-text { font-size: 26px; font-weight: 800; line-height: 1.32; }
    .step-arrow { text-align: center; font-size: 28px; font-weight: 900; line-height: 1; }
    .data-card { position: absolute; top: 345px; left: 52px; right: 52px; border-radius: 28px; border: 2.5px solid; padding: 32px; display: flex; flex-direction: column; gap: 22px; box-shadow: ${palette.cardShadow}; }
    .bar-top { display: flex; justify-content: space-between; font-size: 26px; font-weight: 800; margin-bottom: 8px; }
    .bar-bg { width: 100%; height: 26px; background: rgba(148,163,184,0.2); border-radius: 999px; overflow: hidden; }
    .bar-fill { height: 100%; border-radius: 999px; }

    /* Kinetic Typography & Conclusion + CTA (ZONE 6) */
    .kinetic-wrap { position: absolute; top: 220px; left: 60px; right: 60px; bottom: 250px; display: flex; flex-direction: column; justify-content: center; gap: 30px; }
    .kinetic-pill { align-self: flex-start; padding: 10px 26px; border-radius: 14px; font-family: ${palette.fontMono}; font-size: 24px; font-weight: 900; }
    .kinetic-quote { font-size: 72px; font-weight: 900; line-height: 1.12; }
    .kinetic-sub { font-size: 34px; font-weight: 600; line-height: 1.44; border-left: 8px solid; padding-left: 26px; }
    .concl-card { position: absolute; top: 270px; left: 52px; right: 52px; border-radius: 34px; border: 3px solid; padding: 44px 42px; box-shadow: ${palette.cardShadow}; }
    .concl-kicker { font-family: ${palette.fontMono}; font-size: 22px; font-weight: 900; margin-bottom: 14px; }
    .concl-body { font-size: 30px; font-weight: 600; line-height: 1.44; margin-bottom: 32px; }
    .cta-banner { border-radius: 22px; padding: 26px 30px; font-size: 32px; font-weight: 900; text-align: center; box-shadow: 0 12px 30px rgba(0,0,0,0.24); }

    /* ZONE 4: Cimosphere Character + Cloud Speech Bubble */
    .zone-char {
      position: absolute; top: 1110px; left: 52px; right: 120px; height: 350px;
      display: flex; align-items: center; justify-content: space-between; gap: 22px; z-index: 15;
    }
    .zone-char.char-right { flex-direction: row-reverse; }
    .char-sprite-wrap { width: 295px; height: 325px; flex-shrink: 0; filter: drop-shadow(0 18px 28px rgba(0,0,0,0.4)); }
    .char-img { width: 100%; height: 100%; object-fit: contain; }
    .char-bubble { flex: 1; border: 3px solid; border-radius: 30px; padding: 22px 26px; box-shadow: ${palette.cardShadow}; }
    .char-tag { display: inline-block; color: #0F172A; border-radius: 999px; padding: 5px 14px; font-family: ${palette.fontMono}; font-size: 15px; font-weight: 900; margin-bottom: 10px; }
    .char-speech { font-size: 26px; font-weight: 800; line-height: 1.32; }
    .side-char { width: 325px; display: flex; flex-direction: column; align-items: center; flex-shrink: 0; }
    .cloud-bubble {
      background: #fff; color: #0F172A; border: 3px solid #0F172A; border-radius: 28px;
      padding: 14px 18px; margin-bottom: 16px; font-size: 20px; font-weight: 800; line-height: 1.28;
      text-align: center; box-shadow: 0 12px 24px rgba(0,0,0,0.18); position: relative;
    }
    .cloud-tail {
      position: absolute; bottom: -12px; left: 50%; transform: translateX(-50%) rotate(45deg);
      width: 18px; height: 18px; background: #fff; border-right: 3px solid #0F172A; border-bottom: 3px solid #0F172A;
    }
    .side-sprite-wrap { width: 300px; height: 350px; filter: drop-shadow(0 18px 28px rgba(0,0,0,0.34)); }
    .side-label { margin-top: 8px; background: #0F172A; color: #F8FAFC; border: 2px solid; border-radius: 999px; padding: 6px 16px; font-family: ${palette.fontMono}; font-size: 15px; font-weight: 800; }

    /* ZONE 5: Subtitle / Active Keyword Highlight Pill (Safe above 180px bottom margin) */
    .sub-cue {
      position: absolute; bottom: 190px; left: 64px; right: 64px;
      display: flex; justify-content: center; z-index: 30;
    }
    .sub-pill {
      border: 3px solid; border-radius: 24px; padding: 18px 32px;
      font-size: 34px; font-weight: 800; text-align: center; line-height: 1.32;
      box-shadow: 0 16px 38px rgba(0,0,0,0.28); max-width: 940px;
    }
    .hl-word { padding: 2px 10px; border-radius: 8px; }
  </style>
</head>
<body>
  <div id="root" data-composition-id="main" data-start="0" data-duration="${finalDur.toFixed(2)}" data-width="1080" data-height="1920" data-fps="30">
    <div class="grid-bg"></div>
    ${sceneHtmlBlocks.join('\n')}
    ${subHtml}
  </div>
  <script>
    window.__timelines = window.__timelines || {};
    const tl = gsap.timeline({ paused: true });
    ${gsapCommands.join('\n')}
    ${subGsap}
    // Pin timeline total duration cleanly
    tl.set("#root", { opacity: 1 }, ${finalDur.toFixed(2)});
    window.__timelines["main"] = tl;
    tl.seek(0);
  </script>
</body>
</html>`;

  fs.writeFileSync(path.join(projectDir, 'index.html'), html, 'utf8');
  fs.writeFileSync(
    path.join(projectDir, 'hyperframes.json'),
    JSON.stringify(
      {
        $schema: 'https://hyperframes.heygen.com/schema/hyperframes.json',
        paths: { blocks: 'compositions', components: 'compositions/components', assets: 'assets' },
        media: { autoProxy: true },
      },
      null,
      2
    ),
    'utf8'
  );
  fs.writeFileSync(
    path.join(projectDir, 'meta.json'),
    JSON.stringify({ id: contentId, name: contentId, createdAt: new Date().toISOString() }, null, 2),
    'utf8'
  );

  // Pass official HyperFrames binary overrides (avoids PATH trust filter on node_modules & avoids browser re-download)
  const chromeCandidates = [
    process.env.HYPERFRAMES_BROWSER_PATH,
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  ].filter(Boolean);
  const detectedBrowser = chromeCandidates.find((p) => fs.existsSync(p));
  const env = {
    ...process.env,
    HYPERFRAMES_FFMPEG_PATH: ffmpegPath,
    HYPERFRAMES_FFPROBE_PATH: ffprobePath,
    ...(detectedBrowser ? { HYPERFRAMES_BROWSER_PATH: detectedBrowser } : {}),
    HYPERFRAMES_TELEMETRY: '0',
  };

  await new Promise((resolve, reject) => {
    const child = spawn(
      process.execPath,
      [
        HYPERFRAMES_BIN,
        'render',
        projectDir,
        '-o',
        outputMp4Path,
        '--fps',
        '30',
        '--quality',
        'standard',
        '--low-memory-mode',
      ],
      { env, cwd: WORKER_DIR, windowsHide: true }
    );
    let stderr = '';
    let stdout = '';
    if (child.stdout) child.stdout.on('data', (d) => { stdout += d.toString(); });
    if (child.stderr) child.stderr.on('data', (d) => { stderr += d.toString(); });
    child.on('error', reject);
    child.on('close', (code) => {
      if (code === 0 && fs.existsSync(outputMp4Path)) {
        resolve({ stdout, stderr });
      } else {
        reject(new Error(`HyperFrames render exited with code ${code}: ${(stderr || stdout).slice(-600)}`));
      }
    });
  });

  return {
    engine: 'HeyGen HyperFrames v0.9.81 (HTML/CSS/GSAP 30fps)',
    projectDir,
    outputMp4Path,
  };
}

module.exports = {
  HYPERFRAMES_BIN,
  isHyperframesCliReady,
  renderWithHyperframes,
};
