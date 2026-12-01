#!/usr/bin/env node
'use strict';

/**
 * CLI Script: `clip-motion/scripts/upload-to-drive.js`
 * Uploads verified clips & metadata for a Clip-Motion job to `02_CLIP_MOTION/FINAL_CLIPS/{JOB_ID}/`,
 * updates Spreadsheet B (`CIMOSPHERE — CLIP MOTION PRODUCTION TRACKER`), and cleans up temporary files
 * according to retention policy.
 */

const fs = require('fs');
const path = require('path');
const { uploadClipMotionJobPackage } = require('../../shared/google-drive');

const ROOT_DIR = path.resolve(__dirname, '..', '..');
const CLIP_ROOT = path.join(ROOT_DIR, 'clip-motion');

function buildTrackerPayloadForJob(jobId) {
  const finalExportDir = path.join(CLIP_ROOT, 'export', 'final', jobId);
  const metaPath = path.join(finalExportDir, 'metadata.json');
  const hlPath = path.join(CLIP_ROOT, 'workspace', 'candidates', jobId, 'highlights.json');
  const srcPath = path.join(CLIP_ROOT, 'workspace', 'sources', jobId, 'source_metadata.json');

  const meta = fs.existsSync(metaPath) ? JSON.parse(fs.readFileSync(metaPath, 'utf8')) : {};
  const hl = fs.existsSync(hlPath) ? JSON.parse(fs.readFileSync(hlPath, 'utf8')) : {};
  const src = fs.existsSync(srcPath) ? JSON.parse(fs.readFileSync(srcPath, 'utf8')) : {};

  const highlightRows = (hl.all_candidates || []).map((c) => ({
    'Job ID': jobId,
    'Candidate ID': c.candidate_id,
    'Start Timestamp': String(c.start_sec),
    'End Timestamp': String(c.end_sec),
    Duration: String(c.duration_sec),
    'Hook Score': String(c.hook_score),
    'Emotional Impact': String(c.emotional_impact),
    'Information Value': String(c.information_value),
    'Story Completeness': String(c.story_completeness),
    'Curiosity Gap': String(c.curiosity_gap),
    'Visual Potential': String(c.visual_potential),
    'Overall Score': String(c.overall_score),
    Reasoning: c.reasoning || '',
    'Selection Status': c.selection_status || 'EVALUATED',
  }));

  const feedbackRows = (meta.clips || []).map((clip) => ({
    'Job ID': jobId,
    'Clip ID': `${jobId}_${clip.clip_id}`,
    'Clip URL': clip.google_drive_url || clip.local_video_path.replace(/\\/g, '/'),
    'Design Preset': clip.design_preset,
    'User Approval': 'PENDING_REVIEW',
    'User Feedback': '',
    Platform: src.platform || meta.source_platform || 'youtube',
    Views: '0',
    Likes: '0',
    Comments: '0',
    Shares: '0',
    'Engagement Rate': '0%',
    'Performance Notes': `Hook: ${clip.hook_description} (Score: ${clip.highlight_score})`,
  }));

  return {
    job_id: jobId,
    source_url: src.source_url || meta.original_video_url || '',
    platform: src.platform || meta.source_platform || '',
    original_title: src.title || meta.original_video_title || '',
    source_duration: src.duration_sec || meta.source_duration_sec || 0,
    total_candidates: hl.total_candidates || (hl.all_candidates || []).length || 0,
    selected_clips_count: (meta.clips || []).length,
    local_export_dir: finalExportDir.replace(/\\/g, '/'),
    created_at: src.acquired_at || meta.generation_timestamp || new Date().toISOString(),
    highlight_rows: highlightRows,
    feedback_rows: feedbackRows,
  };
}

function deliverClipMotionJob(jobId, cleanupTemp = true) {
  const payload = buildTrackerPayloadForJob(jobId);
  const uploadRes = uploadClipMotionJobPackage(payload);

  if (cleanupTemp && uploadRes.drive_uploaded) {
    const tempDir = path.join(CLIP_ROOT, 'workspace', 'temporary', jobId);
    if (fs.existsSync(tempDir)) {
      fs.rmSync(tempDir, { recursive: true, force: true });
    }
  }
  return { ...uploadRes, tracker_payload: payload };
}

if (require.main === module) {
  const jobIdIdx = process.argv.indexOf('--job-id');
  const jobId = jobIdIdx !== -1 ? process.argv[jobIdIdx + 1] : '';
  if (!jobId) {
    console.error(JSON.stringify({ success: false, error: 'Usage: upload-to-drive.js --job-id <ID>' }));
    process.exit(1);
  }
  try {
    const res = deliverClipMotionJob(jobId);
    console.log(JSON.stringify(res, null, 2));
  } catch (err) {
    console.error(JSON.stringify({ success: false, error_stage: 'DRIVE_UPLOAD', error: err.message }));
    process.exit(1);
  }
}

module.exports = {
  buildTrackerPayloadForJob,
  deliverClipMotionJob,
};
