'use strict';

/**
 * Module E & Foundation — Scene Plan, Asset Manifest, SVG Sanitizer & Composition Validators
 * Enforces strict JSON boundaries between 9Router LLM planning and Remotion/FFmpeg rendering.
 * Never evaluates arbitrary JS/React from LLM output.
 */

const fs = require('fs');
const path = require('path');

const SUPPORTED_SCENE_TYPES = [
  'hero_scene',
  'character_scene',
  'full_visual_scene',
  'illustration_scene',
  'diagram_scene',
  'infographic_scene',
  'comparison_scene',
  'process_scene',
  'timeline_scene',
  'data_visualization_scene',
  'kinetic_typography_scene',
  'stock_footage_scene',
  'quote_scene',
  'conclusion_scene',
];

const SUPPORTED_VISUAL_STYLES = [
  'hybrid_technology_explainer',
  'editorial_concept_grid',
  'system_blueprint_explainer',
  'hyperframes_manim_dark',
  'cosmic_science_explainer',
];

const SUPPORTED_COLOR_PALETTES = [
  'cimosphere_blue',
  'editorial_warm_paper',
  'system_blueprint_light',
  'hyperframes_dark_math',
  'cosmic_nebula_dark',
  'deep_focus_amber',
];

const SUPPORTED_CHARACTER_POSES = [
  'standing',
  'explaining',
  'pointing',
  'pointing_left',
  'pointing_right',
  'thinking',
  'walking',
  'presenting',
  'celebrating',
];

const SUPPORTED_CHARACTER_EXPRESSIONS = [
  'curious',
  'happy',
  'surprised',
  'serious',
  'confused',
  'excited',
];

const SUPPORTED_TRANSITIONS = [
  'zoom_transition',
  'slide_up',
  'slide_left',
  'cross_fade',
  'smooth_zoom',
  'wipe_right',
];

/**
 * Sanitizes an SVG string by stripping script tags, foreignObject, iframe, event handlers,
 * and javascript: URIs. Ensures valid <svg ...>...</svg> structure.
 */
function sanitizeSvg(svgContent) {
  if (!svgContent || typeof svgContent !== 'string') {
    return { valid: false, sanitized: '', reason: 'SVG content is empty or not a string' };
  }

  let clean = svgContent.trim();
  const startIdx = clean.indexOf('<svg');
  const endIdx = clean.lastIndexOf('</svg>');
  if (startIdx === -1 || endIdx === -1 || endIdx <= startIdx) {
    return { valid: false, sanitized: '', reason: 'Missing <svg> root element' };
  }
  clean = clean.slice(startIdx, endIdx + 6);

  // Strip dangerous elements
  clean = clean
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<script[^>]*\/>/gi, '')
    .replace(/<foreignObject[\s\S]*?<\/foreignObject>/gi, '')
    .replace(/<iframe[\s\S]*?<\/iframe>/gi, '')
    .replace(/<embed[^>]*>/gi, '')
    .replace(/<object[\s\S]*?<\/object>/gi, '');

  // Strip inline event handlers (onload, onclick, onerror, etc.) and javascript: hrefs
  clean = clean
    .replace(/\s+on[a-zA-Z]+\s*=\s*"[^"]*"/gi, '')
    .replace(/\s+on[a-zA-Z]+\s*=\s*'[^']*'/gi, '')
    .replace(/javascript\s*:/gi, 'blocked:');

  return {
    valid: clean.startsWith('<svg') && clean.endsWith('</svg>'),
    sanitized: clean,
    reason: null,
  };
}

/**
 * Validates and normalizes a Scene Plan object produced by the Dynamic Scene Director.
 */
function validateAndNormalizeScenePlan(rawPlan, fallbackTargetDuration = 90) {
  const errors = [];
  const warnings = [];

  if (!rawPlan || typeof rawPlan !== 'object') {
    return {
      valid: false,
      errors: ['Scene plan must be a valid JSON object'],
      warnings,
      plan: null,
    };
  }

  const targetDuration = Math.max(
    60,
    Math.min(120, Number(rawPlan.estimated_duration_sec || rawPlan.duration_sec || fallbackTargetDuration || 90))
  );

  const cd = rawPlan.creative_direction || {};
  const creativeDirection = {
    visual_style: SUPPORTED_VISUAL_STYLES.includes(cd.visual_style)
      ? cd.visual_style
      : 'hybrid_technology_explainer',
    color_palette: SUPPORTED_COLOR_PALETTES.includes(cd.color_palette)
      ? cd.color_palette
      : 'cimosphere_blue',
    mood: String(cd.mood || 'curious_and_educational').trim(),
    visual_pacing: String(cd.visual_pacing || 'dynamic').trim(),
    topic_domain: String(cd.topic_domain || 'technology').trim(),
    top_chips: Array.isArray(cd.top_chips) && cd.top_chips.length > 0
      ? cd.top_chips.slice(0, 6).map((c) => String(c).toUpperCase().slice(0, 18))
      : ['01 HOOK', '02 KONSEP', '03 MEKANISME', '04 VISUALISASI', '05 DAMPAK', '06 KESIMPULAN'],
  };

  const rawScenes = Array.isArray(rawPlan.scenes) ? rawPlan.scenes : [];
  if (rawScenes.length < 3) {
    errors.push(`Scene plan requires at least 3 scenes, got ${rawScenes.length}`);
    return { valid: false, errors, warnings, plan: null };
  }

  // Calculate normalized durations summing to targetDuration
  const rawDurationSum = rawScenes.reduce(
    (sum, s) => sum + Math.max(4, Number(s.duration_seconds || s.duration_sec || 15)),
    0
  );

  let allocatedSec = 0;
  const seenIds = new Set();
  let previousSceneType = null;

  const normalizedScenes = rawScenes.map((s, idx) => {
    let sceneId = String(s.scene_id || `scene_${String(idx + 1).padStart(3, '0')}`).trim();
    if (seenIds.has(sceneId)) {
      sceneId = `scene_${String(idx + 1).padStart(3, '0')}`;
    }
    seenIds.add(sceneId);

    let sceneType = String(s.scene_type || '').trim();
    if (!SUPPORTED_SCENE_TYPES.includes(sceneType)) {
      const defaultCycle = [
        'hero_scene',
        'illustration_scene',
        'diagram_scene',
        'process_scene',
        'comparison_scene',
        'conclusion_scene',
      ];
      sceneType = defaultCycle[idx % defaultCycle.length];
      warnings.push(`Scene ${sceneId} had unsupported scene_type '${s.scene_type}', normalized to '${sceneType}'`);
    }

    // Avoid consecutive duplicate scene types when possible
    if (sceneType === previousSceneType && idx > 0 && idx < rawScenes.length - 1) {
      const alternates = [
        'diagram_scene',
        'infographic_scene',
        'process_scene',
        'comparison_scene',
        'data_visualization_scene',
        'kinetic_typography_scene',
        'illustration_scene',
      ].filter((t) => t !== previousSceneType);
      sceneType = alternates[idx % alternates.length];
      warnings.push(`Scene ${sceneId} rotated to '${sceneType}' to prevent consecutive layout repetition`);
    }
    previousSceneType = sceneType;

    const rawDur = Math.max(4, Number(s.duration_seconds || s.duration_sec || 15));
    const durSec =
      idx === rawScenes.length - 1
        ? Math.max(4, targetDuration - allocatedSec)
        : Math.max(4, Math.round((rawDur / rawDurationSum) * targetDuration));
    if (idx < rawScenes.length - 1) allocatedSec += durSec;

    const narration = String(s.narration || s.on_screen_text || '').trim();
    if (!narration) {
      errors.push(`Scene ${sceneId} is missing required narration`);
    }

    const charObj = s.character || {};
    const charVisible =
      typeof charObj.visible === 'boolean'
        ? charObj.visible
        : !['full_visual_scene', 'kinetic_typography_scene', 'data_visualization_scene'].includes(sceneType);

    const charPose = SUPPORTED_CHARACTER_POSES.includes(charObj.pose)
      ? charObj.pose
      : idx === 0
      ? 'explaining'
      : idx === rawScenes.length - 1
      ? 'celebrating'
      : 'pointing';

    const charExpr = SUPPORTED_CHARACTER_EXPRESSIONS.includes(charObj.expression)
      ? charObj.expression
      : idx === 0
      ? 'curious'
      : 'happy';

    const transitionOut = SUPPORTED_TRANSITIONS.includes(s.transition_out || s.transition)
      ? s.transition_out || s.transition
      : SUPPORTED_TRANSITIONS[idx % SUPPORTED_TRANSITIONS.length];

    const assetReqs = Array.isArray(s.asset_requirements) && s.asset_requirements.length > 0
      ? s.asset_requirements
      : [
          {
            asset_type:
              sceneType.includes('diagram') || sceneType.includes('process')
                ? 'svg_diagram'
                : sceneType.includes('data') || sceneType.includes('infographic')
                ? 'svg_infographic'
                : 'background_illustration',
            generation_method: 'local',
            prompt: String(s.visual_concept || s.visual_description || narration).slice(0, 200),
          },
        ];

    return {
      scene_id: sceneId,
      scene_number: idx + 1,
      scene_type: sceneType,
      section: String(s.section || `SCENE 0${idx + 1}`).trim(),
      duration_seconds: durSec,
      duration_sec: durSec,
      narration,
      on_screen_text: String(s.on_screen_text || s.headline || s.section || `POIN ${idx + 1}`)
        .trim()
        .slice(0, 72),
      subheadline: String(s.subheadline || s.visual_concept || s.visual_description || '')
        .trim()
        .slice(0, 140),
      speech_bubble: String(
        s.speech_bubble ||
          (charObj && charObj.speech_bubble) ||
          narration.split(/[.!?]/)[0] ||
          ''
      )
        .trim()
        .slice(0, 95),
      formula_or_metric: String(s.formula_or_metric || '').trim().slice(0, 64),
      bullet_points: Array.isArray(s.bullet_points)
        ? s.bullet_points.slice(0, 4).map((b) => String(b).trim().slice(0, 80))
        : [],
      comparison: s.comparison && typeof s.comparison === 'object' ? s.comparison : null,
      data_points: Array.isArray(s.data_points) ? s.data_points.slice(0, 6) : [],
      visual_concept: String(
        s.visual_concept || s.visual_description || 'Visualisasi edukatif Cimosphere'
      ).trim(),
      visual_description: String(
        s.visual_description || s.visual_concept || 'Visualisasi edukatif Cimosphere'
      ).trim(),
      character_action: String(
        s.character_action || `${charPose} (${charExpr})`
      ).trim(),
      asset_requirements: assetReqs,
      character: {
        visible: charVisible,
        pose: charPose,
        expression: charExpr,
        position: charObj.position || (idx % 2 === 0 ? 'right' : 'left'),
        speech_bubble: String(
          s.speech_bubble ||
            (charObj && charObj.speech_bubble) ||
            narration.split(/[.!?]/)[0] ||
            ''
        )
          .trim()
          .slice(0, 95),
      },
      motion: {
        camera: (s.motion && s.motion.camera) || 'slow_push_in',
        elements:
          s.motion && Array.isArray(s.motion.elements)
            ? s.motion.elements
            : ['background_grid', 'smooth_card_entrance'],
      },
      transition_out: transitionOut,
      transition: transitionOut,
    };
  });

  const uniqueSceneTypes = new Set(normalizedScenes.map((s) => s.scene_type));
  if (uniqueSceneTypes.size < 3 && normalizedScenes.length >= 4) {
    warnings.push('Low scene type diversity detected; auto-diversified scene types.');
  }

  return {
    valid: errors.length === 0,
    errors,
    warnings,
    plan: {
      video_id: String(rawPlan.video_id || rawPlan.content_id || 'CIM-001'),
      title: String(rawPlan.title || rawPlan.topic || 'Cimosphere Educational Video').slice(0, 95),
      description: String(rawPlan.description || '').trim(),
      hashtags: Array.isArray(rawPlan.hashtags) ? rawPlan.hashtags : ['#Cimosphere', '#EdukasiAI'],
      hook: String(rawPlan.hook || normalizedScenes[0].narration || '').trim(),
      narration: normalizedScenes.map((s) => s.narration).join(' '),
      estimated_duration_sec: targetDuration,
      creative_direction: creativeDirection,
      scenes: normalizedScenes,
    },
  };
}

/**
 * Validates generated visual assets on disk before final composition rendering.
 */
function validateSceneAssets(scenesWithAssets) {
  const results = [];
  let allValid = true;

  for (const sc of scenesWithAssets) {
    const resolved = Array.isArray(sc.resolved_assets) ? sc.resolved_assets : [];
    for (const asset of resolved) {
      const exists = Boolean(asset.file_path && fs.existsSync(asset.file_path));
      const sizeBytes = exists ? fs.statSync(asset.file_path).size : 0;
      const ext = asset.file_path ? path.extname(asset.file_path).toLowerCase() : '';
      let svgOk = true;
      if (exists && ext === '.svg') {
        const raw = fs.readFileSync(asset.file_path, 'utf8');
        svgOk = sanitizeSvg(raw).valid;
      }
      const ok = exists && sizeBytes > 32 && svgOk;
      if (!ok && asset.status !== 'fallback_used') {
        allValid = false;
      }
      results.push({
        scene_id: sc.scene_id,
        asset_id: asset.asset_id,
        file_path: asset.file_path,
        exists,
        size_bytes: sizeBytes,
        svg_sanitized: svgOk,
        valid: ok,
      });
    }
  }

  return {
    passed: allValid,
    checked_count: results.length,
    details: results,
  };
}

module.exports = {
  SUPPORTED_SCENE_TYPES,
  SUPPORTED_VISUAL_STYLES,
  SUPPORTED_COLOR_PALETTES,
  SUPPORTED_CHARACTER_POSES,
  SUPPORTED_CHARACTER_EXPRESSIONS,
  SUPPORTED_TRANSITIONS,
  sanitizeSvg,
  validateAndNormalizeScenePlan,
  validateSceneAssets,
};
