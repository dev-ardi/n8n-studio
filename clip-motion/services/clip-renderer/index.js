'use strict';

/**
 * Clip-Motion 9:16 HD Vertical Renderer Service (`clip-motion/services/clip-renderer/index.js`)
 * Implements AGENTS.md Part 3.5, 3.6, 3.7, and 3.8 with hardened stability:
 *  - PIL RGBA PNG overlays (`clip-motion/scripts/render_overlays.py`) for Top Category Badge,
 *    Hook Headline, and Bottom Source Attribution — eliminating fragile FFmpeg `drawtext` bugs.
 *  - Dynamic FULL CAPSLOCK word-highlighted ASS subtitles via `ass='...':fontsdir='...'`.
 *  - Atomic render staging (`clip_NN.tmp.mp4` -> FFprobe integrity check -> `clip_NN.mp4`)
 *    so crashes or stalls NEVER produce incomplete or corrupt MP4 files.
 *  - Automatic safe retry on transient FFmpeg failure + guaranteed output directory creation.
 *  - HD Vertical 9:16 (1080x1920 @ 30 FPS), lanczos scaling, x264 high profile (crf 18, maxrate 10M).
 *  - Dedicated copy-paste-ready `.txt` metadata file (`clip_NN.txt`) for EVERY rendered clip.
 */

const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const { runFfmpeg, probeMedia } = require('../../../shared/media-utils');
const { acquireComputeLock } = require('../../../shared/job-manager');
const { FONTS_DIR, buildClipAssSubtitles, loadDesignTokens } = require('../subtitle-engine');
const { generateClipMetadataTxt } = require('../metadata-generator');

const ROOT_DIR = path.resolve(__dirname, '..', '..', '..');
const CLIP_ROOT = path.join(ROOT_DIR, 'clip-motion');
const MUSIC_DIR = path.join(CLIP_ROOT, 'assets', 'music');
const RENDER_OVERLAYS_PY = path.join(CLIP_ROOT, 'scripts', 'render_overlays.py');

function getPythonBinary() {
  const py311 = path.join(process.env.LOCALAPPDATA || '', 'Programs', 'Python', 'Python311', 'python.exe');
  if (fs.existsSync(py311)) return py311;
  return 'python';
}

function resolveCategoryBgmPath(category = 'education') {
  const manifestPath = path.join(MUSIC_DIR, 'music-manifest.json');
  if (fs.existsSync(manifestPath)) {
    try {
      const m = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
      const fname = (m.tracks && m.tracks[category]) || 'education_bgm.wav';
      const full = path.join(MUSIC_DIR, fname);
      if (fs.existsSync(full)) return full;
    } catch (_) {}
  }
  const fallback = path.join(MUSIC_DIR, 'education_bgm.wav');
  return fs.existsSync(fallback) ? fallback : null;
}

function escapeFfmpegFilterPath(p) {
  return String(p || '').replace(/\\/g, '/').replace(/:/g, '\\:');
}

function generatePilOverlayPng({ outputPngPath, categoryStyle, badgeLabel, hookText, sourceAttribution }) {
  try {
    fs.mkdirSync(path.dirname(outputPngPath), { recursive: true });
    execFileSync(
      getPythonBinary(),
      [
        RENDER_OVERLAYS_PY,
        '--output', outputPngPath,
        '--category-style', categoryStyle || 'podcast',
        '--badge', badgeLabel || 'VIDEO CLIP',
        '--hook', hookText || 'HIGHLIGHT UTAMA',
        '--source', sourceAttribution || 'Source: Video Asli',
      ],
      { encoding: 'utf8', windowsHide: true, timeout: 20000, maxBuffer: 8 * 1024 * 1024 }
    );
    if (fs.existsSync(outputPngPath) && fs.statSync(outputPngPath).size > 1024) {
      return outputPngPath;
    }
  } catch (err) {
    console.warn(`[Clip-Motion Renderer] PIL overlay fallback to ASS (${err.message})`);
  }
  return null;
}

function buildVerticalFilterGraph({ sourceWidth, sourceHeight, assPath, overlayInputIndex = null, clipDur }) {
  const assEscaped = escapeFfmpegFilterPath(assPath);
  const fontsEscaped = escapeFfmpegFilterPath(FONTS_DIR);
  const assFilter = `ass='${assEscaped}':fontsdir='${fontsEscaped}'`;
  const isVerticalSource = sourceHeight > sourceWidth * 1.25;
  const fadeOutStart = Math.max(0.5, clipDur - 0.35).toFixed(2);
  const scaleFlags = 'lanczos+accurate_rnd+full_chroma_int';

  if (isVerticalSource) {
    const baseStage = [
      `[0:v]fps=30,scale=1080:1920:force_original_aspect_ratio=increase:flags=${scaleFlags},crop=1080:1920,unsharp=3:3:0.28:3:3:0.0,setsar=1`,
      `drawbox=x=0:y=0:w=1080:h=320:color=black@0.42:t=fill`,
      `drawbox=x=0:y=1340:w=1080:h=580:color=black@0.50:t=fill[stage]`,
    ].join(',');
    const withOv = overlayInputIndex !== null
      ? `[stage][${overlayInputIndex}:v]overlay=0:0:format=auto,${assFilter},fade=t=in:st=0:d=0.2,fade=t=out:st=${fadeOutStart}:d=0.3,format=yuv420p[vout]`
      : `[stage]${assFilter},fade=t=in:st=0:d=0.2,fade=t=out:st=${fadeOutStart}:d=0.3,format=yuv420p[vout]`;
    return `${baseStage};${withOv}`;
  }

  const baseStage = [
    `[0:v]fps=30,split=2[bg_in][fg_in]`,
    `[bg_in]scale=1080:1920:force_original_aspect_ratio=increase:flags=bilinear,crop=1080:1920,boxblur=24:2,eq=brightness=-0.26:saturation=0.85[bg]`,
    `[fg_in]scale=1080:-2:force_original_aspect_ratio=decrease:flags=${scaleFlags},unsharp=3:3:0.32:3:3:0.0,pad=1080:ih+8:0:4:color=0x38BDF8@0.65[fg]`,
    `[bg][fg]overlay=0:(H-h)/2-40,drawbox=x=0:y=0:w=1080:h=320:color=black@0.45:t=fill,drawbox=x=0:y=1340:w=1080:h=580:color=black@0.54:t=fill[stage]`,
  ].join(';');
  const withOv = overlayInputIndex !== null
    ? `[stage][${overlayInputIndex}:v]overlay=0:0:format=auto,${assFilter},fade=t=in:st=0:d=0.2,fade=t=out:st=${fadeOutStart}:d=0.3,setsar=1,format=yuv420p[vout]`
    : `[stage]${assFilter},fade=t=in:st=0:d=0.2,fade=t=out:st=${fadeOutStart}:d=0.3,setsar=1,format=yuv420p[vout]`;
  return `${baseStage};${withOv}`;
}

function validateRenderedMp4Atomic(tmpPath, expectedMinDurSec, expectAudio) {
  if (!fs.existsSync(tmpPath)) {
    throw new Error(`Rendered staging file missing: ${tmpPath}`);
  }
  const sz = fs.statSync(tmpPath).size;
  if (sz < 20000) {
    throw new Error(`Rendered staging file too small (${sz} bytes)`);
  }
  const probe = probeMedia(tmpPath);
  const vs = (probe.streams || []).find((s) => s.codec_type === 'video');
  const as = (probe.streams || []).find((s) => s.codec_type === 'audio');
  const dur = Number((probe.format && probe.format.duration) || (vs && vs.duration) || 0);
  if (!vs || vs.codec_name !== 'h264' || Number(vs.width) !== 1080 || Number(vs.height) !== 1920) {
    throw new Error(`Invalid rendered video stream: ${JSON.stringify(vs || {})}`);
  }
  if (dur < Math.max(2.5, expectedMinDurSec * 0.5)) {
    throw new Error(`Rendered duration truncated (${dur}s vs expected ~${expectedMinDurSec}s)`);
  }
  if (expectAudio && !as) {
    throw new Error('Rendered video is missing expected audio stream');
  }
  return { probe, vs, dur, sizeBytes: sz };
}

async function renderSelectedClips({
  jobId,
  sourceMetadata,
  highlightsResult,
  transcriptObj,
  forcedPreset = 'auto',
}) {
  const sourceVideoPath = sourceMetadata.local_video_path;
  if (!sourceVideoPath || !fs.existsSync(sourceVideoPath)) {
    throw new Error(`RENDERING: Source video missing at ${sourceVideoPath}`);
  }

  const selectedClips = highlightsResult.selected_clips || [];
  if (selectedClips.length === 0) {
    throw new Error('RENDERING: No selected highlight clips to render.');
  }

  const releaseLock = await acquireComputeLock(jobId);
  try {
    const renderedWorkDir = path.join(CLIP_ROOT, 'workspace', 'rendered', jobId);
    const tempDir = path.join(CLIP_ROOT, 'temporary', jobId);
    const legacyTempDir = path.join(CLIP_ROOT, 'workspace', 'temporary', jobId);
    const finalExportDir = path.join(CLIP_ROOT, 'export', 'final', jobId);
    const previewExportDir = path.join(CLIP_ROOT, 'export', 'previews', jobId);
    const metaExportDir = path.join(CLIP_ROOT, 'export', 'metadata');

    for (const d of [renderedWorkDir, tempDir, legacyTempDir, finalExportDir, previewExportDir, metaExportDir]) {
      fs.mkdirSync(d, { recursive: true });
    }

    const renderedClips = [];

    for (let idx = 0; idx < selectedClips.length; idx++) {
      const cand = selectedClips[idx];
      const clipNum = idx + 1;
      const clipId = `clip_${String(clipNum).padStart(2, '0')}`;
      const presetId = (forcedPreset && forcedPreset !== 'auto') ? forcedPreset : (cand.design_preset || 'educational_highlight');
      const { preset } = loadDesignTokens(presetId);

      const startSec = Number(cand.start_sec || 0);
      const endSec = Number(cand.end_sec || startSec + 20);
      const clipDur = Math.max(4, Math.round((endSec - startSec) * 100) / 100);

      const assPath = path.join(tempDir, `${clipId}.ass`);
      const overlayPngPath = path.join(tempDir, `${clipId}_overlay.png`);

      // Step A: Build ASS subtitles first to resolve category style, hook, and source attribution
      let subInfo = buildClipAssSubtitles({
        clipId,
        clipStartSec: startSec,
        clipEndSec: endSec,
        hookHeadline: cand.hook_description,
        contextTransition: cand.context_transition,
        contentCategory: cand.content_category,
        presetId: preset.id,
        sourceUrl: sourceMetadata.source_url,
        webpageUrl: sourceMetadata.webpage_url,
        sourceUploader: sourceMetadata.uploader,
        sourcePlatform: sourceMetadata.platform,
        sourceTitle: sourceMetadata.title,
        includeStaticOverlays: false,
        transcriptSegments: transcriptObj.segments || [],
        outputAssPath: assPath,
      });

      // Step B: Render stable PIL RGBA PNG overlay (Category Badge + Hook Headline + Bottom Source Attribution)
      const activeOverlayPng = generatePilOverlayPng({
        outputPngPath: overlayPngPath,
        categoryStyle: subInfo.category_style,
        badgeLabel: subInfo.badge_label,
        hookText: subInfo.hook_clean,
        sourceAttribution: subInfo.source_attribution,
      });

      // If PIL overlay failed, automatically fall back to ASS static overlays so attribution & header never vanish
      if (!activeOverlayPng) {
        subInfo = buildClipAssSubtitles({
          clipId,
          clipStartSec: startSec,
          clipEndSec: endSec,
          hookHeadline: cand.hook_description,
          contextTransition: cand.context_transition,
          contentCategory: cand.content_category,
          presetId: preset.id,
          sourceUrl: sourceMetadata.source_url,
          webpageUrl: sourceMetadata.webpage_url,
          sourceUploader: sourceMetadata.uploader,
          sourcePlatform: sourceMetadata.platform,
          sourceTitle: sourceMetadata.title,
          includeStaticOverlays: true,
          transcriptSegments: transcriptObj.segments || [],
          outputAssPath: assPath,
        });
      }

      // Keep legacy temp copy for QC subtitle check
      fs.copyFileSync(assPath, path.join(legacyTempDir, `${clipId}.ass`));

      const outMp4Path = path.join(finalExportDir, `${clipId}.mp4`);
      const tmpMp4Path = path.join(finalExportDir, `${clipId}.tmp.mp4`);
      const outTxtPath = path.join(finalExportDir, `${clipId}.txt`);
      const workMp4Path = path.join(renderedWorkDir, `${clipId}.mp4`);
      const previewJpgPath = path.join(previewExportDir, `${clipId}_preview.jpg`);

      const fadeOutStart = Math.max(0.5, clipDur - 0.35).toFixed(2);
      const bgmPath = resolveCategoryBgmPath(cand.content_category);
      const useBgm = Boolean(bgmPath && sourceMetadata.has_audio !== false);

      // Determine FFmpeg input indices cleanly:
      // Input 0: sourceVideoPath
      // Input 1 (optional): bgmPath (if useBgm)
      // Input N (optional): activeOverlayPng (if PIL overlay succeeded)
      const bgmInputIdx = useBgm ? 1 : null;
      const overlayInputIdx = activeOverlayPng ? (useBgm ? 2 : 1) : null;

      const vfGraph = buildVerticalFilterGraph({
        sourceWidth: Number(sourceMetadata.width || 1080),
        sourceHeight: Number(sourceMetadata.height || 1920),
        assPath,
        overlayInputIndex: overlayInputIdx,
        clipDur,
      });

      const buildFfmpegArgs = (x264Preset) => {
        const inputs = [
          '-y',
          '-ss', startSec.toFixed(3),
          '-t', clipDur.toFixed(3),
          '-i', sourceVideoPath,
        ];
        if (useBgm) inputs.push('-i', bgmPath);
        if (activeOverlayPng) inputs.push('-i', activeOverlayPng);

        const hdEncodeArgs = [
          '-c:v', 'libx264',
          '-preset', x264Preset,
          '-profile:v', 'high',
          '-level:v', '4.2',
          '-crf', '18',
          '-maxrate', '10M',
          '-bufsize', '20M',
          '-g', '60',
          '-bf', '2',
          '-pix_fmt', 'yuv420p',
          '-r', '30',
          '-c:a', 'aac',
          '-b:a', '192k',
          '-ar', '48000',
          '-ac', '2',
          '-movflags', '+faststart',
          tmpMp4Path,
        ];

        if (useBgm) {
          const fullComplex = [
            vfGraph,
            `[0:a]highpass=f=80,equalizer=f=3200:t=q:w=1.2:g=1.8,volume=1.0[voice]`,
            `[${bgmInputIdx}:a]aloop=loop=-1:size=2e+09,atrim=0:${clipDur.toFixed(3)},volume=0.11[bgm]`,
            `[voice][bgm]amix=inputs=2:duration=first:dropout_transition=2,loudnorm=I=-16:TP=-1.5:LRA=11,afade=t=in:st=0:d=0.2,afade=t=out:st=${fadeOutStart}:d=0.35[aout]`,
          ].join(';');
          return [...inputs, '-filter_complex', fullComplex, '-map', '[vout]', '-map', '[aout]', ...hdEncodeArgs];
        }

        const afFilter = `highpass=f=80,equalizer=f=3200:t=q:w=1.2:g=1.8,loudnorm=I=-16:TP=-1.5:LRA=11,afade=t=in:st=0:d=0.2,afade=t=out:st=${fadeOutStart}:d=0.35`;
        return [...inputs, '-filter_complex', vfGraph, '-map', '[vout]', '-map', '0:a:0?', '-af', afFilter, ...hdEncodeArgs];
      };

      // Execute FFmpeg with atomic staging & 1 automatic recovery retry
      let validated;
      let lastRenderErr = null;
      for (const presetAttempt of ['medium', 'fast']) {
        try {
          if (fs.existsSync(tmpMp4Path)) fs.unlinkSync(tmpMp4Path);
          await runFfmpeg(buildFfmpegArgs(presetAttempt), Math.max(300000, Math.round(clipDur * 8000)));
          validated = validateRenderedMp4Atomic(tmpMp4Path, clipDur, sourceMetadata.has_audio !== false);
          lastRenderErr = null;
          break;
        } catch (err) {
          lastRenderErr = err;
          if (fs.existsSync(tmpMp4Path)) {
            try { fs.unlinkSync(tmpMp4Path); } catch (_) {}
          }
        }
      }
      if (lastRenderErr || !validated) {
        throw new Error(`RENDERING(${clipId}): ${lastRenderErr ? lastRenderErr.message : 'Unknown render failure'}`);
      }

      // Atomic promotion: only valid, verified MP4 reaches final path
      fs.renameSync(tmpMp4Path, outMp4Path);
      fs.copyFileSync(outMp4Path, workMp4Path);

      // Generate dedicated copy-paste-ready `.txt` metadata file for this clip
      const txtMetaInfo = await generateClipMetadataTxt({
        clipId,
        sourceMetadata,
        clipCandidate: cand,
        outputTxtPath: outTxtPath,
        useLlm: true,
      });

      const thumbTime = Math.min(2.0, clipDur * 0.25).toFixed(2);
      fs.mkdirSync(path.dirname(previewJpgPath), { recursive: true });
      await runFfmpeg(['-y', '-ss', thumbTime, '-i', outMp4Path, '-frames:v', '1', '-update', '1', '-q:v', '2', previewJpgPath]);

      const { probe, vs, dur, sizeBytes } = validated;
      const actualDur = Math.round(dur * 100) / 100;
      const bitRateBps = Number((probe.format && probe.format.bit_rate) || vs.bit_rate || 0);

      renderedClips.push({
        job_id: jobId,
        clip_id: clipId,
        clip_number: clipNum,
        candidate_id: cand.candidate_id,
        source_video: sourceMetadata.source_url,
        original_video_url: sourceMetadata.webpage_url || sourceMetadata.source_url,
        original_video_title: sourceMetadata.title,
        source_uploader: sourceMetadata.uploader || '',
        source_platform: sourceMetadata.platform,
        start_timestamp: startSec,
        end_timestamp: endSec,
        duration: actualDur,
        topic: cand.topic || cand.hook_description,
        hook: cand.hook_description,
        hook_description: cand.hook_description,
        context_transition: cand.context_transition || '',
        selection_reasoning: cand.reasoning || '',
        source_attribution: subInfo.source_attribution,
        overlay_engine: activeOverlayPng ? 'pil_png_rgba_overlay' : 'ass_fallback',
        promotional_cta: null,
        editing_status: 'COMPLETED',
        typography: subInfo.typography_used,
        storytelling_structure: {
          intro_hook: cand.hook_description,
          context_transition: cand.context_transition || '',
          main_clip_range_sec: [startSec, endSec],
          source_attribution: subInfo.source_attribution,
          promotional_cta: null,
          bgm_applied: Boolean(bgmPath),
          bgm_track: bgmPath ? path.basename(bgmPath) : null,
        },
        highlight_score: cand.overall_score,
        dimension_scores: {
          hook_score: cand.hook_score,
          emotional_impact: cand.emotional_impact,
          information_value: cand.information_value,
          story_completeness: cand.story_completeness,
          curiosity_gap: cand.curiosity_gap,
          visual_potential: cand.visual_potential,
        },
        content_category: cand.content_category,
        design_preset: preset.id,
        subtitle_cues_count: subInfo.cues_count,
        width: Number(vs.width || 1080),
        height: Number(vs.height || 1920),
        fps: 30,
        bitrate_kbps: Math.round(bitRateBps / 1000),
        file_size_bytes: sizeBytes,
        local_video_path: outMp4Path,
        local_metadata_txt_path: outTxtPath,
        metadata_txt_file_name: txtMetaInfo.file_name,
        metadata_txt_size_bytes: txtMetaInfo.size_bytes,
        metadata_txt_fields: txtMetaInfo.fields,
        preview_image_path: previewJpgPath,
        generation_timestamp: new Date().toISOString(),
        google_drive_url: '',
        google_drive_metadata_txt_url: '',
      });
    }

    const jobMetadata = {
      job_id: jobId,
      original_video_url: sourceMetadata.webpage_url || sourceMetadata.source_url,
      original_video_title: sourceMetadata.title,
      source_uploader: sourceMetadata.uploader || '',
      source_platform: sourceMetadata.platform,
      source_duration_sec: sourceMetadata.duration_sec,
      total_candidates_evaluated: highlightsResult.total_candidates,
      clips_count: renderedClips.length,
      clips: renderedClips,
      local_export_dir: finalExportDir,
      generation_timestamp: new Date().toISOString(),
      google_drive_folder_url: '',
    };

    const finalMetaPath = path.join(finalExportDir, 'metadata.json');
    const copyMetaPath = path.join(metaExportDir, `${jobId}_metadata.json`);
    fs.writeFileSync(finalMetaPath, JSON.stringify(jobMetadata, null, 2), 'utf8');
    fs.copyFileSync(finalMetaPath, copyMetaPath);

    return {
      job_id: jobId,
      local_export_dir: finalExportDir,
      metadata_path: finalMetaPath,
      clips: renderedClips,
    };
  } finally {
    releaseLock();
  }
}

module.exports = {
  renderSelectedClips,
};
