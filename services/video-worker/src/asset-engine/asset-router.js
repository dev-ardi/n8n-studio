'use strict';

/**
 * Module B (Section 5.3 & 5.4) — Local-First Asset Router & Generation Engine
 * Routes every scene's visual asset requirement through the strict priority hierarchy:
 *   Priority 1: Programmatic SVG / Vector / Diagram / Hyperframes Generation
 *   Priority 2: Optional Local ComfyUI probe (non-blocking, respects GTX 1050 4GB VRAM)
 *   Priority 3: Existing Local Asset Library (assets/cimosphere/ & ./video-editor/reference/)
 *   Priority 4: Optional yt-dlp / external reference & deterministic safe fallback
 */

const fs = require('fs');
const path = require('path');
const http = require('http');
const {
  GENERATED_ASSETS_DIR,
  PUBLIC_GENERATED_DIR,
  registerAsset,
  findReusableAsset,
} = require('../asset-registry');
const { generateSceneSvg } = require('./svg-generator');
const {
  generateHyperframesCurveGridSvg,
  extractReferenceFrame,
} = require('./hyperframes-engine');
const { checkYtDlpAvailable } = require('./ytdlp-helper');

/**
 * Non-blocking 350ms probe to check if an optional local ComfyUI server is running on port 8188.
 */
function probeOptionalComfyUi() {
  const baseUrl = process.env.COMFYUI_BASE_URL || 'http://127.0.0.1:8188';
  return new Promise((resolve) => {
    try {
      const req = http.get(`${baseUrl}/system_stats`, (res) => {
        res.resume();
        resolve({ available: res.statusCode === 200, url: baseUrl });
      });
      req.on('error', () => resolve({ available: false, url: baseUrl }));
      req.setTimeout(350, () => {
        req.destroy();
        resolve({ available: false, url: baseUrl });
      });
    } catch (_) {
      resolve({ available: false, url: baseUrl });
    }
  });
}

/**
 * Unified generateAsset() interface (Section 5.4).
 * Supports generation states: pending -> processing -> completed | failed | fallback_used.
 */
async function generateAsset({
  assetId,
  contentId = 'CIM-001',
  scene = {},
  sceneIndex = 0,
  creativeDirection = {},
  type = 'svg_diagram',
  prompt = '',
  outputFormat = 'svg',
  width = 960,
  height = 540,
  quality = 'high',
}) {
  fs.mkdirSync(GENERATED_ASSETS_DIR, { recursive: true });
  fs.mkdirSync(PUBLIC_GENERATED_DIR, { recursive: true });

  const usageRef = `${contentId}:${scene.scene_id || `scene_${sceneIndex + 1}`}`;

  // Priority 3 check first ONLY if an exact reusable asset for the same contentId + sceneIndex + prompt exists
  const uniquePromptKey = `${contentId}:scene_${sceneIndex + 1}:${creativeDirection.topic_domain || 'tech'}:${scene.scene_type}:${scene.on_screen_text || ''}:${prompt}`;
  const reusable = findReusableAsset({
    asset_type: type,
    prompt: uniquePromptKey,
  });
  if (reusable && reusable.abs_path && fs.existsSync(reusable.abs_path)) {
    return registerAsset({
      ...reusable,
      file_path: reusable.abs_path,
      usage_reference: usageRef,
      status: 'completed',
    });
  }

  // Route based on scene_type & asset type
  const sceneType = String(scene.scene_type || 'diagram_scene');

  // Case 1: stock_footage_scene or reference frame extraction from ./video-editor/reference/
  if (sceneType === 'stock_footage_scene' || type === 'reference_footage_frame') {
    const pngName = `${assetId}.jpg`;
    const outPath = path.join(GENERATED_ASSETS_DIR, pngName);
    const extracted = extractReferenceFrame({
      domain: creativeDirection.topic_domain,
      sceneIndex,
      outPngPath: outPath,
    });
    if (extracted && fs.existsSync(outPath)) {
      return registerAsset({
        asset_id: assetId,
        asset_type: 'reference_footage_frame',
        file_path: outPath,
        source: 'local_reference_library',
        generation_method: 'ffmpeg_reference_extract',
        prompt: `${prompt} (${extracted.reference_source} @ ${extracted.seek_sec}s)`,
        license: 'user_reference_library',
        attribution: extracted.reference_source,
        width: 720,
        height: 1280,
        status: 'completed',
        usage_reference: usageRef,
      });
    }
  }

  // Case 2: Hyperframes 6-panel mathematical/gradient curve SVG for data/math/full_visual scenes
  if (
    type === 'hyperframes_curve' ||
    (sceneType === 'full_visual_scene' && creativeDirection.topic_domain === 'ai_technology')
  ) {
    const svgName = `${assetId}.svg`;
    const outPath = path.join(GENERATED_ASSETS_DIR, svgName);
    const svgStr = generateHyperframesCurveGridSvg({
      formula: scene.formula_or_metric || '∇L = (∂L/∂w₁, ..., ∂L/∂wₙ)',
    });
    fs.writeFileSync(outPath, svgStr, 'utf8');
    return registerAsset({
      asset_id: assetId,
      asset_type: 'hyperframes_svg',
      file_path: outPath,
      source: 'local_generation',
      generation_method: 'hyperframes_svg_engine',
      prompt: `${creativeDirection.topic_domain}:${scene.scene_type}:${prompt}`,
      license: 'local_generated_internal_use',
      width,
      height,
      status: 'completed',
      usage_reference: usageRef,
    });
  }

  // Case 3 (Priority 1 Default): Programmatic Sanitized SVG & Vector Diagram Generator
  try {
    const svgName = `${assetId}.svg`;
    const outPath = path.join(GENERATED_ASSETS_DIR, svgName);
    const svgContent = generateSceneSvg({
      scene,
      sceneIndex,
      creativeDirection,
    });
    fs.writeFileSync(outPath, svgContent, 'utf8');
    return registerAsset({
      asset_id: assetId,
      asset_type: type || 'svg_diagram',
      file_path: outPath,
      source: 'local_generation',
      generation_method: 'programmatic_svg_engine',
      prompt: uniquePromptKey,
      license: 'local_generated_internal_use',
      width,
      height,
      status: 'completed',
      usage_reference: usageRef,
    });
  } catch (err) {
    // Safe fallback to Cimosphere brand asset
    const fallbackPath = path.resolve(__dirname, '..', '..', 'public', 'cimosphere-no-bg.png');
    return registerAsset({
      asset_id: assetId,
      asset_type: 'fallback_character',
      file_path: fallbackPath,
      public_rel_path: 'cimosphere-no-bg.png',
      source: 'local_asset_library',
      generation_method: 'safe_fallback',
      prompt: `Fallback for ${prompt}: ${err.message}`,
      license: 'cimosphere_brand_asset',
      width: 1080,
      height: 1080,
      status: 'fallback_used',
      usage_reference: usageRef,
    });
  }
}

/**
 * Generates and registers all visual assets required by a validated Scene Plan.
 */
async function planAndGenerateSceneAssets(scenePlan) {
  const contentId = scenePlan.content_id || scenePlan.video_id || 'CIM-001';
  const cd = scenePlan.creative_direction || {};
  const scenesWithAssets = [];

  for (let i = 0; i < scenePlan.scenes.length; i++) {
    const sc = scenePlan.scenes[i];
    const assetId = `${contentId}_${sc.scene_id}_vis`;
    const primaryReq =
      Array.isArray(sc.asset_requirements) && sc.asset_requirements[0]
        ? sc.asset_requirements[0]
        : { asset_type: 'svg_diagram', prompt: sc.visual_concept };

    const mainAsset = await generateAsset({
      assetId,
      contentId,
      scene: sc,
      sceneIndex: i,
      creativeDirection: cd,
      type: primaryReq.asset_type || 'svg_diagram',
      prompt: primaryReq.prompt || sc.visual_concept || sc.on_screen_text,
    });

    // Also generate a reference frame asset if needed for hybrid visual richness
    let refFrameAsset = null;
    if (['stock_footage_scene', 'full_visual_scene', 'illustration_scene'].includes(sc.scene_type)) {
      refFrameAsset = await generateAsset({
        assetId: `${contentId}_${sc.scene_id}_ref`,
        contentId,
        scene: { ...sc, scene_type: 'stock_footage_scene' },
        sceneIndex: i,
        creativeDirection: cd,
        type: 'reference_footage_frame',
        prompt: `Reference frame for ${sc.on_screen_text}`,
      });
    }

    scenesWithAssets.push({
      ...sc,
      primary_asset: mainAsset,
      reference_asset: refFrameAsset,
      resolved_assets: [mainAsset, ...(refFrameAsset ? [refFrameAsset] : [])],
    });
  }

  return {
    ...scenePlan,
    scenes: scenesWithAssets,
  };
}

module.exports = {
  probeOptionalComfyUi,
  checkYtDlpAvailable,
  generateAsset,
  planAndGenerateSceneAssets,
};
