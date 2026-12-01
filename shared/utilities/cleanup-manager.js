'use strict';

/**
 * Allowlisted Permanent File Lifecycle & Cleanup Manager (`shared/utilities/cleanup-manager.js`)
 * Implements AGENTS.md Part 1.4, Part 2.4, and Part 8.3:
 *  - Permanently deletes ONLY allowlisted temporary, intermediate, unreferenced generated SVGs,
 *    and verified-uploaded local exports.
 *  - NEVER deletes protected directories (source code, AGENTS.md, .env, master character assets,
 *    voice reference, reference videos in clip-motion/reference/clip-example/, workflows, or
 *    unverified local exports).
 *  - Logs every permanent deletion to `shared/logging/cleanup.log`.
 */

const fs = require('fs');
const path = require('path');

const ROOT_DIR = path.resolve(__dirname, '..', '..');
const LOG_DIR = path.join(ROOT_DIR, 'shared', 'logging');
const CLEANUP_LOG_PATH = path.join(LOG_DIR, 'cleanup.log');

fs.mkdirSync(LOG_DIR, { recursive: true });

// Strictly allowlisted directories where disposable files may be permanently deleted
const ALLOWLIST_DIRS = [
  path.join(ROOT_DIR, 'video-motion', 'temporary'),
  path.join(ROOT_DIR, 'video-motion', 'audio'),
  path.join(ROOT_DIR, 'video-motion', 'assets', 'generated'),
  path.join(ROOT_DIR, 'video-motion', 'export'),
  path.join(ROOT_DIR, 'clip-motion', 'temporary'),
  path.join(ROOT_DIR, 'clip-motion', 'downloads'),
  path.join(ROOT_DIR, 'clip-motion', 'workspace', 'temporary'),
  path.join(ROOT_DIR, 'clip-motion', 'workspace', 'audio'),
  path.join(ROOT_DIR, 'clip-motion', 'workspace', 'rendered'),
  path.join(ROOT_DIR, 'clip-motion', 'workspace', 'sources'),
  path.join(ROOT_DIR, 'clip-motion', 'export', 'final'),
  path.join(ROOT_DIR, 'assets', 'generated'),
  path.join(ROOT_DIR, 'services', 'video-worker', 'public', 'generated'),
  path.join(ROOT_DIR, 'data', 'media'),
];

// Strictly protected directories that must NEVER be deleted under any circumstance
const PROTECTED_DIRS = [
  path.join(ROOT_DIR, 'clip-motion', 'reference'),
  path.join(ROOT_DIR, 'video-motion', 'assets', 'character'),
  path.join(ROOT_DIR, 'video-motion', 'assets', 'master'),
  path.join(ROOT_DIR, 'assets', 'cimosphere'),
  path.join(ROOT_DIR, 'assets', 'voice'),
  path.join(ROOT_DIR, 'n8n'),
  path.join(ROOT_DIR, 'workflows'),
  path.join(ROOT_DIR, 'clip-motion', 'workflows'),
  path.join(ROOT_DIR, 'clip-motion', 'design'),
  path.join(ROOT_DIR, 'clip-motion', 'config'),
  path.join(ROOT_DIR, 'video-motion', 'config'),
];

function isPathInside(childPath, parentPath) {
  const rel = path.relative(parentPath, childPath);
  return Boolean(rel && !rel.startsWith('..') && !path.isAbsolute(rel));
}

function isSafeToDelete(targetPath) {
  if (!targetPath) return false;
  const resolved = path.resolve(targetPath);
  if (resolved === ROOT_DIR) return false;

  for (const prot of PROTECTED_DIRS) {
    if (resolved === prot || isPathInside(resolved, prot)) {
      return false;
    }
  }
  return ALLOWLIST_DIRS.some((allow) => isPathInside(resolved, allow));
}

function logCleanupAction(action, targetPath, reason, details = {}) {
  const entry = {
    timestamp: new Date().toISOString(),
    action,
    path: path.relative(ROOT_DIR, path.resolve(targetPath)).replace(/\\/g, '/'),
    reason,
    ...details,
  };
  fs.appendFileSync(CLEANUP_LOG_PATH, JSON.stringify(entry) + '\n', 'utf8');
  return entry;
}

function safePermanentDelete(targetPath, reason = 'lifecycle_cleanup') {
  if (!targetPath || !fs.existsSync(targetPath)) return { deleted: false, reason: 'not_found' };
  const resolved = path.resolve(targetPath);
  if (!isSafeToDelete(resolved)) {
    logCleanupAction('BLOCKED_PROTECTED_PATH', resolved, `Attempted deletion outside allowlist (${reason})`);
    return { deleted: false, reason: 'protected_or_outside_allowlist' };
  }
  const stat = fs.statSync(resolved);
  const bytes = stat.isDirectory() ? 0 : stat.size;
  fs.rmSync(resolved, { recursive: true, force: true });
  logCleanupAction('PERMANENT_DELETE', resolved, reason, { is_dir: stat.isDirectory(), size_bytes: bytes });
  return { deleted: true, path: resolved, size_bytes: bytes };
}

/**
 * Audits generated SVGs and permanently deletes unreferenced/obsolete generated SVGs
 * that are not used by any active job.
 */
function cleanupUnreferencedGeneratedSvgs(activeContentIds = []) {
  const activeSet = new Set(activeContentIds.map((id) => String(id).toUpperCase()));
  const genDirs = [
    path.join(ROOT_DIR, 'video-motion', 'assets', 'generated'),
    path.join(ROOT_DIR, 'assets', 'generated'),
    path.join(ROOT_DIR, 'services', 'video-worker', 'public', 'generated'),
  ];
  const deletedFiles = [];

  for (const dir of genDirs) {
    if (!fs.existsSync(dir)) continue;
    for (const file of fs.readdirSync(dir)) {
      const fullPath = path.join(dir, file);
      if (!fs.statSync(fullPath).isFile()) continue;
      const prefixMatch = /^([A-Za-z]+-\d+)_/i.exec(file);
      const ownerId = prefixMatch ? prefixMatch[1].toUpperCase() : null;
      if (ownerId && activeSet.has(ownerId)) continue;
      const res = safePermanentDelete(fullPath, 'unreferenced_generated_svg_cleanup');
      if (res.deleted) deletedFiles.push(fullPath);
    }
  }
  return { deleted_count: deletedFiles.length, deleted_files: deletedFiles };
}

/**
 * Cleans up intermediate & local export files for an Animation Video (`video-motion`) job
 * ONLY AFTER Google Drive upload has been verified (`driveVerified === true`).
 */
function cleanupAnimationJobAfterVerifiedUpload(contentId, { driveVerified = false, removeLocalExport = true } = {}) {
  const actions = [];
  if (!contentId) return { cleaned: false, actions };

  // Always safe to clean temporary/intermediate render & raw audio directories once job is done
  const intermediateDirs = [
    path.join(ROOT_DIR, 'video-motion', 'temporary', contentId),
    path.join(ROOT_DIR, 'video-motion', 'audio', contentId),
    path.join(ROOT_DIR, 'data', 'media', contentId, 'render'),
    path.join(ROOT_DIR, 'data', 'media', contentId, 'hyperframes'),
    path.join(ROOT_DIR, 'data', 'media', contentId, 'audio'),
  ];

  for (const d of intermediateDirs) {
    if (fs.existsSync(d)) {
      actions.push(safePermanentDelete(d, `video_motion_intermediate_cleanup:${contentId}`));
    }
  }

  // Only remove local final export if Google Drive upload is explicitly verified!
  if (driveVerified && removeLocalExport) {
    const exportTargets = [
      path.join(ROOT_DIR, 'video-motion', 'export', `${contentId}_final.mp4`),
      path.join(ROOT_DIR, 'video-motion', 'export', contentId),
      path.join(ROOT_DIR, 'data', 'media', contentId, 'final', 'final_video.mp4'),
    ];
    for (const t of exportTargets) {
      if (fs.existsSync(t)) {
        actions.push(safePermanentDelete(t, `video_motion_verified_export_cleanup:${contentId}`));
      }
    }
    cleanupUnreferencedGeneratedSvgs([]);
  }

  return {
    cleaned: true,
    drive_verified: driveVerified,
    local_export_removed: Boolean(driveVerified && removeLocalExport),
    actions,
  };
}

/**
 * Cleans up intermediate, downloaded source, and local export files for a Clip-Motion job
 * ONLY AFTER Google Drive upload has been verified (`driveVerified === true`).
 */
function cleanupClipJobAfterVerifiedUpload(jobId, { driveVerified = false, removeLocalExport = true, removeDownloadedSource = true } = {}) {
  const actions = [];
  if (!jobId) return { cleaned: false, actions };

  const tempTargets = [
    path.join(ROOT_DIR, 'clip-motion', 'temporary', jobId),
    path.join(ROOT_DIR, 'clip-motion', 'workspace', 'temporary', jobId),
    path.join(ROOT_DIR, 'clip-motion', 'workspace', 'audio', jobId),
    path.join(ROOT_DIR, 'clip-motion', 'workspace', 'rendered', jobId),
  ];

  for (const t of tempTargets) {
    if (fs.existsSync(t)) {
      actions.push(safePermanentDelete(t, `clip_motion_intermediate_cleanup:${jobId}`));
    }
  }

  if (driveVerified) {
    if (removeDownloadedSource) {
      for (const s of [
        path.join(ROOT_DIR, 'clip-motion', 'downloads', jobId),
        path.join(ROOT_DIR, 'clip-motion', 'workspace', 'sources', jobId),
      ]) {
        if (fs.existsSync(s)) {
          actions.push(safePermanentDelete(s, `clip_motion_verified_source_cleanup:${jobId}`));
        }
      }
    }
    if (removeLocalExport) {
      const expDir = path.join(ROOT_DIR, 'clip-motion', 'export', 'final', jobId);
      if (fs.existsSync(expDir)) {
        actions.push(safePermanentDelete(expDir, `clip_motion_verified_export_cleanup:${jobId}`));
      }
    }
  }

  return {
    cleaned: true,
    drive_verified: driveVerified,
    local_export_removed: Boolean(driveVerified && removeLocalExport),
    actions,
  };
}

module.exports = {
  CLEANUP_LOG_PATH,
  logCleanupAction,
  isSafeToDelete,
  safePermanentDelete,
  cleanupUnreferencedGeneratedSvgs,
  cleanupAnimationJobAfterVerifiedUpload,
  cleanupClipJobAfterVerifiedUpload,
};
