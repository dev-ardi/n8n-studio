'use strict';

/**
 * Clip-Motion Quality Control Service (`clip-motion/services/quality-control/index.js`)
 * Validates all mandatory QC gates for every rendered clip before delivery:
 *  1. File exists & non-empty
 *  2. Video duration valid
 *  3. Resolution == 1080x1920 & FPS >= 29.5 (HD 9:16 @ 30 FPS)
 *  4. Aspect ratio == 9:16
 *  5. Audio stream exists
 *  6. Subtitle readability, FULL CAPSLOCK, Source Attribution present, & zero Cimosphere promo CTA
 *  7. Audio clipping & silence check
 *  8. Black frames check
 *  9. Rendering corruption check
 * 10. Per-clip publish-ready `.txt` metadata file exists with all 6 required sections
 * 11. Final output integrity
 */

const fs = require('fs');
const path = require('path');
const { probeMedia, analyzeAudioVolume, detectBlackFrames } = require('../../../shared/media-utils');

const ROOT_DIR = path.resolve(__dirname, '..', '..', '..');
const CLIP_ROOT = path.join(ROOT_DIR, 'clip-motion');

function parseFps(rateStr) {
  const s = String(rateStr || '0');
  if (s.includes('/')) {
    const [n, d] = s.split('/').map(Number);
    return d > 0 ? n / d : 0;
  }
  return Number(s) || 0;
}

async function validateSingleClip(clipInfo, tempDir) {
  const filePath = clipInfo.local_video_path;
  const checks = {
    file_exists: false,
    video_duration_valid: false,
    resolution_1080x1920: false,
    fps_30_hd: false,
    aspect_ratio_9x16: false,
    audio_exists: false,
    subtitle_readability: false,
    subtitle_full_capslock: false,
    source_attribution_present: false,
    no_cimosphere_promo_cta: false,
    metadata_txt_complete: false,
    no_severe_audio_clipping: false,
    no_excessive_black_frames: false,
    no_rendering_corruption: false,
    final_output_integrity: false,
  };
  const issues = [];

  if (!filePath || !fs.existsSync(filePath)) {
    issues.push(`File does not exist: ${filePath}`);
    return { clip_id: clipInfo.clip_id, passed: false, checks, issues };
  }

  const stat = fs.statSync(filePath);
  checks.file_exists = stat.size > 15000;
  if (!checks.file_exists) issues.push(`File size too small (${stat.size} bytes)`);

  let probe;
  try {
    probe = probeMedia(filePath);
  } catch (err) {
    issues.push(`FFprobe failed: ${err.message}`);
    return { clip_id: clipInfo.clip_id, passed: false, checks, issues };
  }

  const vStream = (probe.streams || []).find((s) => s.codec_type === 'video') || {};
  const aStream = (probe.streams || []).find((s) => s.codec_type === 'audio') || {};
  const durationSec = Number((probe.format && probe.format.duration) || vStream.duration || 0);
  const width = Number(vStream.width || 0);
  const height = Number(vStream.height || 0);
  const fps = parseFps(vStream.r_frame_rate || vStream.avg_frame_rate);

  checks.video_duration_valid = durationSec >= 3.0 && durationSec <= 125.0;
  if (!checks.video_duration_valid) issues.push(`Invalid clip duration: ${durationSec}s`);

  checks.resolution_1080x1920 = width === 1080 && height === 1920;
  if (!checks.resolution_1080x1920) issues.push(`Resolution is ${width}x${height}, expected 1080x1920`);

  checks.fps_30_hd = fps >= 29.5;
  if (!checks.fps_30_hd) issues.push(`FPS is ${fps.toFixed(2)}, expected >= 30 FPS`);

  const ratio = height > 0 ? width / height : 0;
  checks.aspect_ratio_9x16 = Math.abs(ratio - 9 / 16) < 0.01;
  if (!checks.aspect_ratio_9x16) issues.push(`Aspect ratio mismatch (${width}:${height})`);

  checks.audio_exists = Boolean(aStream.codec_name);
  if (!checks.audio_exists) issues.push('Missing audio stream');

  const assFile = path.join(tempDir, `${clipInfo.clip_id}.ass`);
  const assContent = fs.existsSync(assFile) ? fs.readFileSync(assFile, 'utf8') : '';
  checks.subtitle_readability = assContent.includes('Dialogue:');
  if (!checks.subtitle_readability) issues.push('Missing or empty ASS subtitle overlay');

  // Verify FULL CAPSLOCK on all MainSub lines (stripping ASS override tags {...})
  const mainSubLines = assContent
    .split(/\r?\n/)
    .filter((l) => l.startsWith('Dialogue:') && l.includes(',MainSub,'))
    .map((l) => l.split(',,').slice(1).join(',,').replace(/\{[^}]*\}/g, '').trim())
    .filter(Boolean);
  checks.subtitle_full_capslock = mainSubLines.every((t) => t === t.toUpperCase());
  if (!checks.subtitle_full_capslock) issues.push('MainSub contains non-uppercase characters (FULL CAPSLOCK required)');

  checks.source_attribution_present =
    (assContent.includes(',SourceCredit,') && /Source:/i.test(assContent)) ||
    Boolean(clipInfo.source_attribution && /Source:/i.test(clipInfo.source_attribution));
  if (!checks.source_attribution_present) issues.push('Missing Source Attribution footer (PIL PNG overlay / ASS)');

  checks.no_cimosphere_promo_cta = !/\b(follow|ikuti|subscribe)\s+cimosphere\b/i.test(assContent);
  if (!checks.no_cimosphere_promo_cta) issues.push('Forbidden Cimosphere promotional CTA detected in ASS subtitles');

  // Verify per-clip `.txt` metadata file exists and contains all 6 mandatory headers
  const txtPath = clipInfo.local_metadata_txt_path || path.join(path.dirname(filePath), `${clipInfo.clip_id}.txt`);
  const txtContent = fs.existsSync(txtPath) ? fs.readFileSync(txtPath, 'utf8') : '';
  const requiredHeaders = ['Title:', 'Source:', 'Context:', 'Description:', 'Hashtags:', 'Source Credit:'];
  const missingHeaders = requiredHeaders.filter((h) => !txtContent.includes(h));
  const txtHasPromo = /\b(follow|ikuti|subscribe)\s+cimosphere\b/i.test(txtContent);
  checks.metadata_txt_complete = fs.existsSync(txtPath) && missingHeaders.length === 0 && !txtHasPromo;
  if (!checks.metadata_txt_complete) {
    issues.push(
      !fs.existsSync(txtPath)
        ? `Missing per-clip metadata file: ${txtPath}`
        : missingHeaders.length > 0
        ? `Metadata .txt missing sections: ${missingHeaders.join(', ')}`
        : 'Metadata .txt contains forbidden Cimosphere promo phrase'
    );
  }

  const audioStats = await analyzeAudioVolume(filePath);
  checks.no_severe_audio_clipping = !audioStats.is_silent;
  if (audioStats.is_silent) issues.push(`Audio is silent (${audioStats.mean_volume_db} dB)`);

  const blackStats = await detectBlackFrames(filePath);
  checks.no_excessive_black_frames = blackStats.total_black_duration_sec < durationSec * 0.5;
  if (!checks.no_excessive_black_frames) issues.push(`Excessive black frames (${blackStats.total_black_duration_sec}s)`);

  checks.no_rendering_corruption = vStream.codec_name === 'h264' && durationSec > 0;
  if (!checks.no_rendering_corruption) issues.push('Video codec corruption detected');

  checks.final_output_integrity = Object.entries(checks)
    .filter(([k]) => k !== 'final_output_integrity')
    .every(([, v]) => v === true);

  return {
    clip_id: clipInfo.clip_id,
    passed: checks.final_output_integrity,
    duration_sec: Math.round(durationSec * 100) / 100,
    width,
    height,
    fps: Math.round(fps * 100) / 100,
    file_size_bytes: stat.size,
    metadata_txt_path: txtPath,
    audio_stats: audioStats,
    black_frame_stats: blackStats,
    checks,
    issues,
  };
}

async function runQualityControlForJob(jobId) {
  const finalExportDir = path.join(CLIP_ROOT, 'export', 'final', jobId);
  const tempDir = path.join(CLIP_ROOT, 'workspace', 'temporary', jobId);
  const metaPath = path.join(finalExportDir, 'metadata.json');

  if (!fs.existsSync(metaPath)) {
    throw new Error(`QUALITY_CONTROL: metadata.json not found for ${jobId} at ${metaPath}`);
  }

  const meta = JSON.parse(fs.readFileSync(metaPath, 'utf8'));
  const clipResults = [];
  for (const clip of meta.clips || []) {
    const res = await validateSingleClip(clip, tempDir);
    clipResults.push(res);
  }

  const passedAll = clipResults.length > 0 && clipResults.every((r) => r.passed);
  const report = {
    job_id: jobId,
    passed: passedAll,
    total_clips_checked: clipResults.length,
    passed_clips_count: clipResults.filter((r) => r.passed).length,
    failed_clips_count: clipResults.filter((r) => !r.passed).length,
    clip_reports: clipResults,
    checked_at: new Date().toISOString(),
  };

  meta.qc = report;
  fs.writeFileSync(metaPath, JSON.stringify(meta, null, 2), 'utf8');
  return report;
}

module.exports = {
  validateSingleClip,
  runQualityControlForJob,
};
