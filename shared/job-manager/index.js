'use strict';

/**
 * Shared Centralized Job Manager (`shared/job-manager/index.js`)
 * Coordinates both:
 *  - Workflow A: Interactive Video Generator (`CIM-001`, `CIM-002`, ...)
 *  - Workflow B: Automation Clipper / Clip-Motion (`CLIP-001`, `CLIP-002`, ...)
 *
 * Enforces standardized statuses:
 *  QUEUED | PROCESSING | ANALYZING | RENDERING | UPLOADING | SUCCESS | FAILED | CANCELLED
 *
 * Provides:
 *  - Persistent job storage (`data/shared_jobs_store.json`) with crash/restart recovery
 *  - Duplicate job prevention & Job ID namespace isolation
 *  - Cross-workflow heavy-compute mutex (GPU/FFmpeg/Whisper lock for GTX 1050 4GB VRAM)
 *  - Retry & timeout tracking
 */

const fs = require('fs');
const path = require('path');

const ROOT_DIR = path.resolve(__dirname, '..', '..');
const DATA_DIR = path.join(ROOT_DIR, 'data');
const STORE_PATH = path.join(DATA_DIR, 'shared_jobs_store.json');
const CLIP_EXPORT_FINAL_DIR = path.join(ROOT_DIR, 'clip-motion', 'export', 'final');

fs.mkdirSync(DATA_DIR, { recursive: true });
fs.mkdirSync(CLIP_EXPORT_FINAL_DIR, { recursive: true });

const VALID_STATUSES = [
  'QUEUED',
  'PROCESSING',
  'ANALYZING',
  'RENDERING',
  'UPLOADING',
  'SUCCESS',
  'FAILED',
  'CANCELLED',
];

let computeLockHolder = null;
const computeWaitQueue = [];

function loadStore() {
  if (!fs.existsSync(STORE_PATH)) {
    const initial = {
      version: '1.0.0',
      updated_at: new Date().toISOString(),
      jobs: {},
    };
    fs.writeFileSync(STORE_PATH, JSON.stringify(initial, null, 2), 'utf8');
    return initial;
  }
  try {
    const parsed = JSON.parse(fs.readFileSync(STORE_PATH, 'utf8'));
    parsed.jobs = parsed.jobs || {};
    return parsed;
  } catch (_) {
    return { version: '1.0.0', updated_at: new Date().toISOString(), jobs: {} };
  }
}

function saveStore(store) {
  store.updated_at = new Date().toISOString();
  fs.writeFileSync(STORE_PATH, JSON.stringify(store, null, 2), 'utf8');
}

/**
 * Recovers interrupted jobs after a process restart (marks stale active jobs as FAILED with recovery note).
 */
function recoverStaleJobsOnStartup() {
  const store = loadStore();
  let changed = false;
  for (const job of Object.values(store.jobs)) {
    if (['PROCESSING', 'ANALYZING', 'RENDERING', 'UPLOADING'].includes(job.status)) {
      job.status = 'FAILED';
      job.error_stage = job.stage || 'RECOVERY';
      job.error_message = 'Job interrupted by worker restart; ready for retry.';
      job.updated_at = new Date().toISOString();
      changed = true;
    }
  }
  if (changed) saveStore(store);
}

function getNextClipJobId() {
  const store = loadStore();
  let maxNum = 0;
  for (const jId of Object.keys(store.jobs)) {
    const m = /^CLIP-(\d+)$/i.exec(jId);
    if (m) maxNum = Math.max(maxNum, Number(m[1]));
  }
  if (fs.existsSync(CLIP_EXPORT_FINAL_DIR)) {
    for (const entry of fs.readdirSync(CLIP_EXPORT_FINAL_DIR)) {
      const m = /^CLIP-(\d+)$/i.exec(entry);
      if (m) maxNum = Math.max(maxNum, Number(m[1]));
    }
  }
  return `CLIP-${String(maxNum + 1).padStart(3, '0')}`;
}

function createOrUpdateJob(jobId, patch = {}) {
  const store = loadStore();
  const now = new Date().toISOString();
  const existing = store.jobs[jobId] || {
    job_id: jobId,
    content_type: jobId.startsWith('CLIP-') ? 'clip-motion' : 'interactive-video',
    status: 'QUEUED',
    stage: 'QUEUED',
    progress_percent: 0,
    source: 'telegram',
    workflow: jobId.startsWith('CLIP-') ? 'WF-CLIP-001' : 'WF_CIMOSPHERE_PRODUCTION',
    local_output: jobId.startsWith('CLIP-')
      ? `clip-motion/export/final/${jobId}/`
      : `video-motion/export/${jobId}_final.mp4`,
    drive_status: 'pending',
    drive_url: '',
    spreadsheet_destination: jobId.startsWith('CLIP-')
      ? 'CIMOSPHERE — CLIP MOTION PRODUCTION TRACKER'
      : 'CIMOSPHERE — INTERACTIVE VIDEO PRODUCTION TRACKER',
    retry_count: 0,
    error_stage: null,
    error_message: null,
    created_at: now,
    updated_at: now,
    completed_at: null,
    history: [],
  };

  const prevStatus = existing.status;
  const nextStatus = patch.status && VALID_STATUSES.includes(patch.status) ? patch.status : existing.status;
  const updated = {
    ...existing,
    ...patch,
    job_id: jobId,
    status: nextStatus,
    updated_at: now,
  };

  if (nextStatus === 'SUCCESS' && !updated.completed_at) {
    updated.completed_at = now;
  }

  if (prevStatus !== nextStatus || patch.stage) {
    updated.history = Array.isArray(existing.history) ? existing.history.slice(-30) : [];
    updated.history.push({
      timestamp: now,
      status: nextStatus,
      stage: updated.stage || nextStatus,
      detail: patch.progress_detail || patch.error_message || '',
    });
  }

  store.jobs[jobId] = updated;
  saveStore(store);
  return updated;
}

function getJob(jobId) {
  const store = loadStore();
  if (!jobId || jobId.toLowerCase() === 'latest') {
    const all = Object.values(store.jobs);
    return all.length > 0 ? all[all.length - 1] : null;
  }
  if (jobId.toLowerCase() === 'latest-clip') {
    const clips = Object.values(store.jobs).filter((j) => j.content_type === 'clip-motion');
    return clips.length > 0 ? clips[clips.length - 1] : null;
  }
  return store.jobs[jobId] || null;
}

function listJobs(filterType = null) {
  const store = loadStore();
  const list = Object.values(store.jobs);
  if (!filterType) return list;
  return list.filter((j) => j.content_type === filterType);
}

function findActiveDuplicateClipJob(sourceUrl) {
  if (!sourceUrl) return null;
  const norm = String(sourceUrl).trim();
  const store = loadStore();
  for (const job of Object.values(store.jobs)) {
    if (
      job.content_type === 'clip-motion' &&
      job.source_url === norm &&
      ['QUEUED', 'PROCESSING', 'ANALYZING', 'RENDERING', 'UPLOADING'].includes(job.status)
    ) {
      return job;
    }
  }
  return null;
}

/**
 * Acquires the single heavy-compute slot (Whisper / FFmpeg / HyperFrames) so concurrent
 * Interactive Video and Clip-Motion jobs execute safely without crashing the 4GB VRAM GPU.
 */
function acquireComputeLock(jobId, timeoutMs = 600000) {
  return new Promise((resolve, reject) => {
    if (!computeLockHolder || computeLockHolder === jobId) {
      computeLockHolder = jobId;
      return resolve(() => releaseComputeLock(jobId));
    }
    const timer = setTimeout(() => {
      const idx = computeWaitQueue.findIndex((item) => item.jobId === jobId);
      if (idx !== -1) computeWaitQueue.splice(idx, 1);
      reject(new Error(`TIMEOUT: Timed out waiting for GPU/render lock held by ${computeLockHolder}`));
    }, timeoutMs);

    computeWaitQueue.push({
      jobId,
      grant: () => {
        clearTimeout(timer);
        computeLockHolder = jobId;
        resolve(() => releaseComputeLock(jobId));
      },
    });
  });
}

function releaseComputeLock(jobId) {
  if (computeLockHolder && computeLockHolder !== jobId) return;
  if (computeWaitQueue.length > 0) {
    const next = computeWaitQueue.shift();
    next.grant();
  } else {
    computeLockHolder = null;
  }
}

function getComputeLockStatus() {
  return {
    active_holder: computeLockHolder,
    waiting_jobs: computeWaitQueue.map((w) => w.jobId),
  };
}

module.exports = {
  VALID_STATUSES,
  recoverStaleJobsOnStartup,
  getNextClipJobId,
  createOrUpdateJob,
  getJob,
  listJobs,
  findActiveDuplicateClipJob,
  acquireComputeLock,
  releaseComputeLock,
  getComputeLockStatus,
};
