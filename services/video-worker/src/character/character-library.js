'use strict';

/**
 * Module C — Cimosphere Character System & Pose/Expression Library
 * Maps requested character poses and expressions to the actual transparent cutout
 * PNG assets in services/video-worker/public/ (generated from assets/cimosphere/).
 * Ensures visual consistency of the blue astronaut engineer character across all 14 scene types.
 */

const CHARACTER_SPRITES = {
  explaining: {
    file: 'explain-pose-no-bg.png',
    fallback: 'cimosphere-no-bg.png',
    framing: 'half_body',
    label: 'MENJELASKAN KONSEP',
    default_expression: 'curious',
  },
  pointing_right: {
    file: 'pointing-pose-right-no-bg.png',
    fallback: 'cimosphere-no-bg.png',
    framing: 'full_body',
    label: 'MENUNJUK DIAGRAM',
    default_expression: 'happy',
  },
  pointing_left: {
    file: 'pointing-pose-left-no-bg.png',
    fallback: 'cimosphere-no-bg.png',
    framing: 'full_body',
    label: 'SOROTAN UTAMA',
    default_expression: 'happy',
  },
  thinking: {
    file: 'confusing-pose-no-bg.png',
    fallback: 'cimosphere-no-bg.png',
    framing: 'close_up',
    label: 'ANALISIS MENDALAM',
    default_expression: 'confused',
  },
  celebrating: {
    file: 'shock-pose-no-bg.png',
    fallback: 'cimosphere-no-bg.png',
    framing: 'close_up',
    label: 'KESIMPULAN & AHA!',
    default_expression: 'excited',
  },
  standing: {
    file: 'idle-pose-no-bg.png',
    fallback: 'cimosphere-no-bg.png',
    framing: 'full_body',
    label: 'CIMOSPHERE ENGINEER',
    default_expression: 'happy',
  },
  presenting: {
    file: 'cimosphere-no-bg.png',
    fallback: 'explain-pose-no-bg.png',
    framing: 'half_body',
    label: 'PRESENTASI VISUAL',
    default_expression: 'curious',
  },
  dark_hero: {
    file: 'cimosphere-dark-no-bg.png',
    fallback: 'cimosphere-no-bg.png',
    framing: 'half_body',
    label: 'CIMOSPHERE AI',
    default_expression: 'serious',
  },
};

const EXPRESSION_BADGES = {
  curious: { emoji: '🧐', tag: 'PENASARAN & ANALITIS', accent: '#00E5FF' },
  happy: { emoji: '😊', tag: 'EDUKATIF & RAMAH', accent: '#38BDF8' },
  surprised: { emoji: '😲', tag: 'FAKTA MENGEJUTKAN', accent: '#F59E0B' },
  serious: { emoji: '🎯', tag: 'FOKUS TEKNIS', accent: '#6366F1' },
  confused: { emoji: '🤔', tag: 'PERTANYAAN KRITIS', accent: '#EC4899' },
  excited: { emoji: '🚀', tag: 'INSIGHT PENTING!', accent: '#10B981' },
};

/**
 * Resolves the optimal character asset, pose metadata, and expression badge for a scene.
 */
function resolveCharacterForScene(scene = {}, sceneIndex = 0, totalScenes = 6) {
  const charCfg = scene.character || {};
  const sceneType = String(scene.scene_type || 'character_scene');

  // Determine whether character should be visible in this scene
  const visible =
    typeof charCfg.visible === 'boolean'
      ? charCfg.visible
      : !['full_visual_scene', 'kinetic_typography_scene'].includes(sceneType);

  const requestedPose = String(charCfg.pose || '').toLowerCase();
  const requestedExpr = String(charCfg.expression || '').toLowerCase();
  const position = charCfg.position || (sceneIndex % 2 === 0 ? 'right' : 'left');

  let spriteKey = 'explaining';
  if (requestedPose === 'thinking' || requestedExpr === 'confused') {
    spriteKey = 'thinking';
  } else if (
    requestedPose === 'celebrating' ||
    requestedExpr === 'surprised' ||
    requestedExpr === 'excited'
  ) {
    spriteKey = 'celebrating';
  } else if (requestedPose === 'pointing_left') {
    spriteKey = 'pointing_left';
  } else if (requestedPose === 'pointing_right') {
    spriteKey = 'pointing_right';
  } else if (requestedPose === 'pointing') {
    // Point toward the center diagram! If character is on right, point left; if on left, point right
    spriteKey = position === 'right' ? 'pointing_left' : 'pointing_right';
  } else if (requestedPose === 'standing' || requestedPose === 'walking') {
    spriteKey = 'standing';
  } else if (requestedPose === 'presenting') {
    spriteKey = sceneIndex === 0 ? 'presenting' : 'explaining';
  } else {
    const cycle = [
      'explaining',
      'pointing_right',
      'thinking',
      'pointing_left',
      'celebrating',
      'standing',
    ];
    spriteKey = cycle[sceneIndex % cycle.length];
  }

  const sprite = CHARACTER_SPRITES[spriteKey] || CHARACTER_SPRITES.explaining;
  const exprKey = EXPRESSION_BADGES[requestedExpr]
    ? requestedExpr
    : sprite.default_expression || 'curious';
  const exprMeta = EXPRESSION_BADGES[exprKey];

  const speechBubble = String(
    charCfg.speech_bubble ||
      scene.speech_bubble ||
      scene.on_screen_text ||
      (scene.narration ? scene.narration.split(/[.!?]/)[0] : '')
  )
    .trim()
    .slice(0, 95);

  return {
    visible,
    pose: requestedPose || spriteKey,
    sprite_key: spriteKey,
    sprite_file: sprite.file,
    fallback_file: sprite.fallback,
    framing: sprite.framing,
    pose_label: sprite.label,
    expression: exprKey,
    expression_emoji: exprMeta.emoji,
    expression_tag: exprMeta.tag,
    accent_color: exprMeta.accent,
    position,
    speech_bubble: speechBubble,
  };
}

module.exports = {
  CHARACTER_SPRITES,
  EXPRESSION_BADGES,
  resolveCharacterForScene,
};
