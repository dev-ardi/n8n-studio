'use strict';

/**
 * Clip-Motion Stage & Pipeline Orchestrator (`clip-motion/services/orchestrator.js`)
 * Provides stage-by-stage handlers for `WF-CLIP-001` through `WF-CLIP-007` as well as
 * full async execution, shared job-manager state tracking, and Telegram notifications.
 */

const fs = require('fs');
const path = require('path');
const https = require('https');
const {
  recoverStaleJobsOnStartup,
  getNextClipJobId,
  createOrUpdateJob,
  getJob,
  listJobs,
  findActiveDuplicateClipJob,
} = require('../../shared/job-manager');
const {
  upsertLocalTrackerRow,
} = require('../../shared/google-drive');
const {
  cleanupClipJobAfterVerifiedUpload,
} = require('../../shared/utilities/cleanup-manager');
const { detectPlatform, acquireSource } = require('./source-acquisition');
const { transcribeAndAnalyzeVideo } = require('./transcription');
const { detectHighlights, recordClipFeedback, parseManualTimestampsInput } = require('./highlight-detection');
const { renderSelectedClips } = require('./clip-renderer');
const { runQualityControlForJob } = require('./quality-control');
const { deliverClipMotionJob } = require('../scripts/upload-to-drive');

const ROOT_DIR = path.resolve(__dirname, '..', '..');
const CLIP_ROOT = path.join(ROOT_DIR, 'clip-motion');

recoverStaleJobsOnStartup();

function getTelegramBotToken() {
  const hermesEnvPath = path.join(process.env.LOCALAPPDATA || '', 'hermes', '.env');
  if (fs.existsSync(hermesEnvPath)) {
    for (const line of fs.readFileSync(hermesEnvPath, 'utf8').split(/\r?\n/)) {
      if (line.trim().startsWith('TELEGRAM_BOT_TOKEN=')) {
        return line.trim().split('=', 2)[1].trim().replace(/^["']|["']$/g, '');
      }
    }
  }
  return process.env.TELEGRAM_BOT_TOKEN || '';
}

function sendTelegramMessage(chatId, text, replyMarkup = null) {
  return new Promise((resolve) => {
    const botToken = getTelegramBotToken();
    if (!botToken || !chatId) {
      return resolve({ sent_live: false, notification_text: text });
    }
    const payloadObj = {
      chat_id: chatId,
      text,
      disable_web_page_preview: false,
    };
    if (replyMarkup) payloadObj.reply_markup = replyMarkup;
    const payload = JSON.stringify(payloadObj);

    const req = https.request(
      `https://api.telegram.org/bot${botToken}/sendMessage`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Content-Length': Buffer.byteLength(payload),
        },
      },
      (res) => {
        let raw = '';
        res.on('data', (c) => { raw += c.toString(); });
        res.on('end', () => {
          let parsed = {};
          try { parsed = JSON.parse(raw); } catch (_) {}
          resolve({
            sent_live: Boolean(parsed.ok),
            telegram_message_id: parsed.result ? parsed.result.message_id : null,
            notification_text: text,
          });
        });
      }
    );
    req.on('error', (e) => resolve({ sent_live: false, warning: e.message, notification_text: text }));
    req.write(payload);
    req.end();
  });
}

// ============================================================================
// WF-CLIP-001: Telegram Intake
// ============================================================================
async function stageIntake(body = {}) {
  const sourceUrl = String(body.source_url || body.url || '').trim();
  const telegramFileId = String(body.telegram_file_id || '').trim();
  const telegramAttachmentPath = String(body.telegram_attachment_path || '').trim();
  const { platform, normalizedUrl } = detectPlatform(sourceUrl, {
    telegramFileId,
    telegramAttachmentPath,
  });

  const dup = findActiveDuplicateClipJob(normalizedUrl);
  if (dup && !body.force_new) {
    return {
      success: true,
      deduplicated: true,
      job_id: dup.job_id,
      status: dup.status,
      stage: dup.stage,
      platform,
      source_url: normalizedUrl,
    };
  }

  const jobId = body.job_id && /^CLIP-[A-Za-z0-9_-]+$/i.test(body.job_id) ? body.job_id.toUpperCase() : getNextClipJobId();
  const maxClips = Math.min(10, Math.max(1, Number(body.max_clips || 3)));
  const designPreset = String(body.design_preset || body.preset || 'auto').trim();
  const minDurationSec = Number(body.min_duration_sec || 12);
  const maxDurationSec = Number(body.max_duration_sec || 60);
  const manualTimestamps = body.manual_timestamps || body.timestamps || null;
  const chatId = String(body.chat_id || '').trim();
  const sendTelegram = Boolean(body.send_telegram);

  const job = createOrUpdateJob(jobId, {
    content_type: 'clip-motion',
    status: 'QUEUED',
    stage: 'WF-CLIP-001_INTAKE',
    progress_percent: 5,
    progress_detail: `Job ${jobId} diterima untuk platform ${platform}`,
    source: platform,
    source_url: normalizedUrl,
    telegram_file_id: telegramFileId || null,
    telegram_attachment_path: telegramAttachmentPath || null,
    manual_timestamps: manualTimestamps,
    workflow: 'WF-CLIP-001',
    max_clips: maxClips,
    design_preset: designPreset,
    min_duration_sec: minDurationSec,
    max_duration_sec: maxDurationSec,
    chat_id: chatId,
    send_telegram: sendTelegram,
    local_output: `clip-motion/export/final/${jobId}/`,
    drive_status: 'pending',
  });

  upsertLocalTrackerRow('clip_motion', 'Clip Jobs', 'Job ID', {
    'Job ID': jobId,
    'Source URL': normalizedUrl,
    Platform: platform,
    'Original Title': 'Pending Acquisition...',
    'Source Duration': '0',
    'Job Status': 'QUEUED',
    'Total Candidates': '0',
    'Selected Clips': '0',
    'Rendering Status': 'PENDING',
    'Upload Status': 'PENDING',
    'Google Drive Folder URL': '',
    'Created At': job.created_at,
    'Completed At': '',
    'Error Message': '',
  });

  if (sendTelegram && chatId) {
    await sendTelegramMessage(
      chatId,
      'Oke, permintaan sudah dikonfirmasi. Saya proses dulu ya. Nanti saya kabari jika selesai atau ada kendala.'
    );
  }

  return {
    success: true,
    job_id: jobId,
    status: 'QUEUED',
    platform,
    source_url: normalizedUrl,
    max_clips: maxClips,
    design_preset: designPreset,
    job,
  };
}

// ============================================================================
// WF-CLIP-002: Source Acquisition
// ============================================================================
async function stageAcquire(body = {}) {
  const jobId = String(body.job_id || '').trim();
  const job = getJob(jobId);
  const sourceUrl = String(body.source_url || (job && job.source_url) || '').trim();
  if (!jobId || !sourceUrl) {
    throw new Error('SOURCE_ACQUISITION: job_id and source_url are required.');
  }

  createOrUpdateJob(jobId, {
    status: 'PROCESSING',
    stage: 'WF-CLIP-002_ACQUISITION',
    workflow: 'WF-CLIP-002',
    progress_percent: 20,
    progress_detail: 'Mengunduh & memvalidasi video sumber via yt-dlp / FFprobe',
  });

  try {
    let sectionRange = body.section_range || null;
    const rawTs = body.manual_timestamps || (job && job.manual_timestamps) || null;
    if (!sectionRange && rawTs) {
      const parsedRanges = parseManualTimestampsInput(rawTs);
      if (parsedRanges.length > 0) {
        const minStart = Math.min(...parsedRanges.map((r) => r.start_sec));
        const maxEnd = Math.max(...parsedRanges.map((r) => r.end_sec));
        sectionRange = { start_sec: minStart, end_sec: maxEnd };
      }
    }

    const metadata = await acquireSource({
      jobId,
      sourceUrl,
      telegramFileId: body.telegram_file_id || (job && job.telegram_file_id) || '',
      telegramAttachmentPath: body.telegram_attachment_path || (job && job.telegram_attachment_path) || '',
      sectionRange,
      forceDownload: Boolean(body.force_download),
    });

    createOrUpdateJob(jobId, {
      status: 'PROCESSING',
      stage: 'ACQUISITION_COMPLETE',
      progress_percent: 32,
      progress_detail: `Sumber siap: "${metadata.title}" (${metadata.duration_sec}s)`,
      source_metadata: metadata,
    });

    upsertLocalTrackerRow('clip_motion', 'Clip Jobs', 'Job ID', {
      'Job ID': jobId,
      'Source URL': metadata.source_url,
      Platform: metadata.platform,
      'Original Title': metadata.title,
      'Source Duration': String(metadata.duration_sec),
      'Job Status': 'PROCESSING',
    });

    return { success: true, job_id: jobId, source_metadata: metadata };
  } catch (err) {
    createOrUpdateJob(jobId, {
      status: 'FAILED',
      stage: 'WF-CLIP-002_ACQUISITION',
      error_stage: 'SOURCE_ACQUISITION',
      error_message: err.message,
    });
    upsertLocalTrackerRow('clip_motion', 'Clip Jobs', 'Job ID', {
      'Job ID': jobId,
      'Job Status': 'FAILED',
      'Error Message': `SOURCE_ACQUISITION: ${err.message}`,
    });
    throw err;
  }
}

// ============================================================================
// WF-CLIP-003: Transcription & Multimodal Analysis
// ============================================================================
async function stageTranscribe(body = {}) {
  const jobId = String(body.job_id || '').trim();
  const srcMetaPath = path.join(CLIP_ROOT, 'workspace', 'sources', jobId, 'source_metadata.json');
  if (!jobId || !fs.existsSync(srcMetaPath)) {
    throw new Error(`TRANSCRIPTION: source_metadata.json not found for ${jobId}`);
  }
  const srcMeta = JSON.parse(fs.readFileSync(srcMetaPath, 'utf8'));

  createOrUpdateJob(jobId, {
    status: 'ANALYZING',
    stage: 'WF-CLIP-003_TRANSCRIPTION',
    workflow: 'WF-CLIP-003',
    progress_percent: 45,
    progress_detail: 'Transkripsi Faster-Whisper (word timestamps) & analisis energi audio/scene',
  });

  try {
    const res = await transcribeAndAnalyzeVideo({
      jobId,
      videoPath: srcMeta.local_video_path,
      language: body.language || '',
    });

    createOrUpdateJob(jobId, {
      status: 'ANALYZING',
      stage: 'TRANSCRIPTION_COMPLETE',
      progress_percent: 58,
      progress_detail: `Transkripsi selesai (${res.segments_count} segmen, ${res.words_count} kata)`,
      transcription_summary: res,
    });

    return { success: true, ...res };
  } catch (err) {
    createOrUpdateJob(jobId, {
      status: 'FAILED',
      stage: 'WF-CLIP-003_TRANSCRIPTION',
      error_stage: 'TRANSCRIPTION',
      error_message: err.message,
    });
    upsertLocalTrackerRow('clip_motion', 'Clip Jobs', 'Job ID', {
      'Job ID': jobId,
      'Job Status': 'FAILED',
      'Error Message': `TRANSCRIPTION: ${err.message}`,
    });
    throw err;
  }
}

// ============================================================================
// WF-CLIP-004: Viral Clip Intelligence & Highlight Detection
// ============================================================================
async function stageHighlights(body = {}) {
  const jobId = String(body.job_id || '').trim();
  const job = getJob(jobId) || {};

  createOrUpdateJob(jobId, {
    status: 'ANALYZING',
    stage: 'WF-CLIP-004_HIGHLIGHT_DETECTION',
    workflow: 'WF-CLIP-004',
    progress_percent: 68,
    progress_detail: 'Menjalankan Viral Clip Intelligence & 6-Dimension Engagement Scoring',
  });

  try {
    const hlRes = await detectHighlights({
      jobId,
      maxClips: Number(body.max_clips || job.max_clips || 3),
      forcedPreset: String(body.design_preset || job.design_preset || 'auto'),
      targetMinDurationSec: Number(body.min_duration_sec || job.min_duration_sec || 12),
      targetMaxDurationSec: Number(body.max_duration_sec || job.max_duration_sec || 60),
      manualTimestamps: body.manual_timestamps || body.timestamps || job.manual_timestamps || null,
    });

    createOrUpdateJob(jobId, {
      status: 'ANALYZING',
      stage: 'HIGHLIGHTS_SELECTED',
      progress_percent: 75,
      progress_detail: `${hlRes.selected_count} kandidat terbaik terpilih dari ${hlRes.total_candidates} kandidat`,
      highlights_summary: {
        total_candidates: hlRes.total_candidates,
        selected_count: hlRes.selected_count,
        selected_clips: hlRes.selected_clips,
      },
    });

    upsertLocalTrackerRow('clip_motion', 'Clip Jobs', 'Job ID', {
      'Job ID': jobId,
      'Job Status': 'ANALYZING',
      'Total Candidates': String(hlRes.total_candidates),
      'Selected Clips': String(hlRes.selected_count),
    });

    return { success: true, ...hlRes };
  } catch (err) {
    createOrUpdateJob(jobId, {
      status: 'FAILED',
      stage: 'WF-CLIP-004_HIGHLIGHT_DETECTION',
      error_stage: 'HIGHLIGHT_DETECTION',
      error_message: err.message,
    });
    throw err;
  }
}

// ============================================================================
// WF-CLIP-005: Rendering 9:16 Vertical Clips
// ============================================================================
async function stageRender(body = {}) {
  const jobId = String(body.job_id || '').trim();
  const job = getJob(jobId) || {};

  createOrUpdateJob(jobId, {
    status: 'RENDERING',
    stage: 'WF-CLIP-005_RENDERING',
    workflow: 'WF-CLIP-005',
    progress_percent: 82,
    progress_detail: 'Merender video vertikal 9:16 (1080x1920), dynamic word-highlight subtitle & normalisasi audio',
  });

  try {
    const srcMeta = JSON.parse(fs.readFileSync(path.join(CLIP_ROOT, 'workspace', 'sources', jobId, 'source_metadata.json'), 'utf8'));
    const hlRes = JSON.parse(fs.readFileSync(path.join(CLIP_ROOT, 'workspace', 'candidates', jobId, 'highlights.json'), 'utf8'));
    const transObj = JSON.parse(fs.readFileSync(path.join(CLIP_ROOT, 'workspace', 'transcripts', jobId, 'transcript.json'), 'utf8'));

    const rendered = await renderSelectedClips({
      jobId,
      sourceMetadata: srcMeta,
      highlightsResult: hlRes,
      transcriptObj: transObj,
      forcedPreset: String(body.design_preset || job.design_preset || 'auto'),
    });

    createOrUpdateJob(jobId, {
      status: 'RENDERING',
      stage: 'RENDERING_COMPLETE',
      progress_percent: 90,
      progress_detail: `${rendered.clips.length} clip selesai dirender ke ${rendered.local_export_dir}`,
      rendered_clips: rendered.clips,
    });

    upsertLocalTrackerRow('clip_motion', 'Clip Jobs', 'Job ID', {
      'Job ID': jobId,
      'Job Status': 'RENDERING',
      'Rendering Status': 'COMPLETED',
    });

    return { success: true, ...rendered };
  } catch (err) {
    createOrUpdateJob(jobId, {
      status: 'FAILED',
      stage: 'WF-CLIP-005_RENDERING',
      error_stage: 'RENDERING',
      error_message: err.message,
    });
    upsertLocalTrackerRow('clip_motion', 'Clip Jobs', 'Job ID', {
      'Job ID': jobId,
      'Job Status': 'FAILED',
      'Rendering Status': 'FAILED',
      'Error Message': `RENDERING: ${err.message}`,
    });
    throw err;
  }
}

// ============================================================================
// WF-CLIP-006: Quality Control
// ============================================================================
async function stageQualityControl(body = {}) {
  const jobId = String(body.job_id || '').trim();
  createOrUpdateJob(jobId, {
    status: 'RENDERING',
    stage: 'WF-CLIP-006_QUALITY_CONTROL',
    workflow: 'WF-CLIP-006',
    progress_percent: 94,
    progress_detail: 'Memvalidasi 10 gerbang Quality Control (1080x1920, 9:16, audio, black frames, subtitle)',
  });

  const qcReport = await runQualityControlForJob(jobId);
  if (!qcReport.passed) {
    const errMsg = `QUALITY_CONTROL: ${qcReport.failed_clips_count} clip gagal QC: ${JSON.stringify(qcReport.clip_reports.map((c) => c.issues))}`;
    createOrUpdateJob(jobId, {
      status: 'FAILED',
      stage: 'WF-CLIP-006_QUALITY_CONTROL',
      error_stage: 'QUALITY_CONTROL',
      error_message: errMsg,
      qc: qcReport,
    });
    upsertLocalTrackerRow('clip_motion', 'Clip Jobs', 'Job ID', {
      'Job ID': jobId,
      'Job Status': 'FAILED',
      'Rendering Status': 'QC_FAILED',
      'Error Message': errMsg.slice(0, 400),
    });
    throw new Error(errMsg);
  }

  createOrUpdateJob(jobId, {
    status: 'UPLOADING',
    stage: 'QC_PASSED',
    progress_percent: 96,
    progress_detail: `Seluruh ${qcReport.passed_clips_count} clip lulus 10/10 pemeriksaan QC`,
    qc: qcReport,
  });

  return { success: true, qc: qcReport };
}

// ============================================================================
// WF-CLIP-007: Delivery (Google Drive + Google Sheets + Telegram)
// ============================================================================
async function stageDeliver(body = {}) {
  const jobId = String(body.job_id || '').trim();
  const job = getJob(jobId) || {};
  const finalExportDir = path.join(CLIP_ROOT, 'export', 'final', jobId).replace(/\\/g, '/');
  const metaPath = path.join(CLIP_ROOT, 'export', 'final', jobId, 'metadata.json');
  const meta = fs.existsSync(metaPath) ? JSON.parse(fs.readFileSync(metaPath, 'utf8')) : {};
  const clips = meta.clips || [];

  createOrUpdateJob(jobId, {
    status: 'UPLOADING',
    stage: 'WF-CLIP-007_DELIVERY',
    workflow: 'WF-CLIP-007',
    progress_percent: 98,
    progress_detail: 'Mengunggah hasil clip & metadata ke Google Drive 02_CLIP_MOTION/FINAL_CLIPS/ dan memperbarui Spreadsheet B',
  });

  // Support safe simulated upload failure (AGENTS.md Part 11 Test F)
  if (body.simulate_upload_failure === true) {
    const failJob = createOrUpdateJob(jobId, {
      status: 'FAILED',
      stage: 'UPLOAD_FAILED',
      drive_status: 'upload_failed',
      error_stage: 'DRIVE_UPLOAD',
      error_message: 'Simulated Google Drive upload failure (Test F). Local files preserved.',
      cleanup_status: 'PRESERVED_LOCAL_ON_UPLOAD_FAILURE',
    });
    upsertLocalTrackerRow('clip_motion', 'Clip Jobs', 'Job ID', {
      'Job ID': jobId,
      'Job Status': 'upload_failed',
      'Upload Status': 'upload_failed',
      'Error Message': 'Simulated Google Drive upload failure. Local files preserved for retry.',
    });
    return {
      success: false,
      job_id: jobId,
      status: 'upload_failed',
      drive_uploaded: false,
      drive_status: 'upload_failed',
      local_files_preserved: fs.existsSync(path.join(CLIP_ROOT, 'export', 'final', jobId)),
      local_export_dir: finalExportDir,
      error_stage: 'DRIVE_UPLOAD',
      error: failJob.error_message,
    };
  }

  const deliveryRes = deliverClipMotionJob(jobId, false);

  if (!deliveryRes.drive_uploaded || deliveryRes.metadata_verified === false) {
    const failStatus = deliveryRes.oauth_expired ? 'PENDING_OAUTH_RECONNECT' : 'upload_failed';
    createOrUpdateJob(jobId, {
      status: 'FAILED',
      stage: 'UPLOAD_FAILED',
      drive_status: failStatus,
      error_stage: 'DRIVE_UPLOAD',
      error_message: deliveryRes.error || 'Google Drive video/metadata upload verification failed; local files preserved.',
      cleanup_status: 'PRESERVED_LOCAL_ON_UPLOAD_FAILURE',
    });
    return {
      success: false,
      job_id: jobId,
      status: 'upload_failed',
      drive_uploaded: false,
      metadata_verified: Boolean(deliveryRes.metadata_verified),
      drive_status: failStatus,
      local_files_preserved: fs.existsSync(path.join(CLIP_ROOT, 'export', 'final', jobId)),
      local_export_dir: finalExportDir,
      error: deliveryRes.error || 'Drive upload or metadata verification failed',
    };
  }

  // Upload succeeded & verified (both MP4 + per-clip .txt metadata)! Execute allowlisted cleanup
  const shouldRemoveLocalExport = body.cleanup_local_export === true;
  const shouldRemoveSource = body.cleanup_downloaded_source !== false;
  const cleanupRes = cleanupClipJobAfterVerifiedUpload(jobId, {
    driveVerified: true,
    removeLocalExport: shouldRemoveLocalExport,
    removeDownloadedSource: shouldRemoveSource,
  });

  const finalJob = createOrUpdateJob(jobId, {
    status: 'SUCCESS',
    stage: 'COMPLETED',
    progress_percent: 100,
    progress_detail: `Selesai! ${clips.length} clip & ${(deliveryRes.uploaded_metadata_files || []).length} metadata .txt terunggah & terverifikasi di Google Drive 02_CLIP_MOTION/FINAL_CLIPS/${jobId}`,
    drive_status: 'uploaded',
    drive_url: deliveryRes.drive_folder_url || finalExportDir,
    cleanup_status: cleanupRes.local_export_removed ? 'CLEANED_AFTER_VERIFIED_UPLOAD' : 'INTERMEDIATE_CLEANED_EXPORT_KEPT',
    delivery: deliveryRes,
  });

  const chatId = body.chat_id || job.chat_id;
  const sendTelegram = body.send_telegram !== undefined ? Boolean(body.send_telegram) : Boolean(job.send_telegram);

  const clipLines = clips.map(
    (c) => `  • ${c.clip_id}.mp4 + ${c.clip_id}.txt (${c.duration}s | ${c.design_preset})\n    Sumber: ${c.source_attribution || c.original_video_url || '-'}`
  );

  const msgText = [
    `🎬 [CLIP-MOTION] Produksi Clip Selesai!`,
    ``,
    `• Job ID: ${jobId}`,
    `• Judul Sumber: ${meta.original_video_title || ''}`,
    `• Jumlah Clip: ${clips.length} video HD (1080x1920 30 FPS) + ${(deliveryRes.uploaded_metadata_files || []).length} file metadata .txt`,
    `• Google Drive Status: uploaded (terverifikasi)`,
    `• Google Drive Folder: ${deliveryRes.drive_folder_url || '02_CLIP_MOTION/FINAL_CLIPS/' + jobId}`,
    ``,
    `Daftar Clip & Metadata Siap Upload:`,
    ...clipLines,
  ].join('\n');

  let tgRes = { sent_live: false, notification_text: msgText };
  if (sendTelegram && chatId) {
    tgRes = await sendTelegramMessage(chatId, msgText);
  }

  return {
    success: true,
    job_id: jobId,
    status: 'uploaded',
    drive_uploaded: true,
    metadata_verified: true,
    drive_status: 'uploaded',
    drive_folder_url: deliveryRes.drive_folder_url || null,
    uploaded_clips: deliveryRes.uploaded_clips || [],
    uploaded_metadata_files: deliveryRes.uploaded_metadata_files || [],
    local_export_dir: finalExportDir,
    cleanup: cleanupRes,
    clips_count: clips.length,
    clips,
    telegram: tgRes,
  };
}

/**
 * Runs the entire 7-stage Clip-Motion pipeline asynchronously in the background after intake.
 */
async function runFullClipPipeline(intakeBody = {}) {
  const intakeRes = await stageIntake(intakeBody);
  if (intakeRes.deduplicated) return intakeRes;

  const jobId = intakeRes.job_id;
  setImmediate(async () => {
    try {
      await stageAcquire({ job_id: jobId, source_url: intakeRes.source_url });
      await stageTranscribe({ job_id: jobId, language: intakeBody.language || '' });
      await stageHighlights({
        job_id: jobId,
        max_clips: intakeRes.max_clips,
        design_preset: intakeRes.design_preset,
      });
      await stageRender({
        job_id: jobId,
        design_preset: intakeRes.design_preset,
      });
      await stageQualityControl({ job_id: jobId });
      await stageDeliver({
        job_id: jobId,
        chat_id: intakeBody.chat_id,
        send_telegram: intakeBody.send_telegram,
      });
    } catch (err) {
      console.error(`[Clip-Motion Pipeline Error] ${jobId}:`, err.message);
    }
  });

  return intakeRes;
}

module.exports = {
  stageIntake,
  stageAcquire,
  stageTranscribe,
  stageHighlights,
  stageRender,
  stageQualityControl,
  stageDeliver,
  runFullClipPipeline,
  recordClipFeedback,
  getJob,
  listJobs,
};
