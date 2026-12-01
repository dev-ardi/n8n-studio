'use strict';

/**
 * Shared Google Drive & Google Sheets Integration (`shared/google-drive/index.js`)
 * Wraps `drive_sheets_sync.py` and n8n/env OAuth credential extraction.
 * Supports:
 *  - Non-duplicated folder hierarchy provisioning (`CIMOSPHERE AI CONTENT STUDIO`)
 *  - Two separate Tracker Spreadsheets (`Interactive Video` & `Clip-Motion`)
 *  - Upload verification, retry, local tracker persistence, and pending upload recovery
 */

const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const ROOT_DIR = path.resolve(__dirname, '..', '..');
const SYNC_SCRIPT = path.join(__dirname, 'drive_sheets_sync.py');
const CONFIG_PATH = path.join(ROOT_DIR, 'clip-motion', 'config', 'google-drive.config.json');
const PENDING_PATH = path.join(ROOT_DIR, 'data', 'pending_drive_uploads.json');
const { createOrUpdateJob } = require('../job-manager');

function getPythonBinary() {
  const py311 = path.join(process.env.LOCALAPPDATA || '', 'Programs', 'Python', 'Python311', 'python.exe');
  if (fs.existsSync(py311)) return py311;
  return 'python';
}

function getGoogleOAuthCredentials() {
  const oauthCachePath = path.join(ROOT_DIR, 'data', '.google_oauth_cache.json');
  if (process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET && process.env.GOOGLE_REFRESH_TOKEN) {
    const single = {
      clientId: process.env.GOOGLE_CLIENT_ID.trim(),
      clientSecret: process.env.GOOGLE_CLIENT_SECRET.trim(),
      refreshToken: process.env.GOOGLE_REFRESH_TOKEN.trim(),
    };
    return { ...single, driveAuth: single, sheetsAuth: single };
  }
  try {
    const raw = execFileSync(
      'docker',
      [
        'exec',
        'n8n',
        'sh',
        '-c',
        'n8n export:credentials --all --decrypted --output=/tmp/w_c.json >/dev/null 2>&1 && cat /tmp/w_c.json && rm -f /tmp/w_c.json',
      ],
      { encoding: 'utf8', windowsHide: true, timeout: 15000 }
    );
    const creds = JSON.parse(raw);
    const pick = (type) => {
      const c = creds.find((x) => x.type === type && x.data && x.data.oauthTokenData && x.data.oauthTokenData.refresh_token);
      if (!c) return null;
      return {
        clientId: c.data.clientId,
        clientSecret: c.data.clientSecret,
        refreshToken: c.data.oauthTokenData.refresh_token,
      };
    };
    const driveAuth = pick('googleDriveOAuth2Api') || pick('googleSheetsOAuth2Api');
    const sheetsAuth = pick('googleSheetsOAuth2Api') || pick('googleDriveOAuth2Api');
    if (driveAuth || sheetsAuth) {
      const result = {
        ...(driveAuth || sheetsAuth),
        driveAuth: driveAuth || sheetsAuth,
        sheetsAuth: sheetsAuth || driveAuth,
      };
      try {
        fs.writeFileSync(oauthCachePath, JSON.stringify(result, null, 2), 'utf8');
      } catch (_) {}
      return result;
    }
  } catch (_) {
    if (fs.existsSync(oauthCachePath)) {
      try {
        return JSON.parse(fs.readFileSync(oauthCachePath, 'utf8'));
      } catch (__) {}
    }
  }
  return { clientId: '', clientSecret: '', refreshToken: '', driveAuth: null, sheetsAuth: null };
}

function invokeSyncScript(action, payload = {}) {
  const auth = getGoogleOAuthCredentials();
  const out = execFileSync(getPythonBinary(), [SYNC_SCRIPT, action], {
    input: JSON.stringify({ ...payload, auth }),
    encoding: 'utf8',
    windowsHide: true,
    timeout: 180000,
  });
  return JSON.parse(out.trim());
}

function provisionStudioDriveAndSheets() {
  return invokeSyncScript('provision', {});
}

function uploadInteractiveVideoPackage(payload) {
  return invokeSyncScript('upload-interactive', payload);
}

function uploadClipMotionJobPackage(payload) {
  return invokeSyncScript('upload-clip-job', payload);
}

function upsertLocalTrackerRow(target, sheetName, matchCol, row) {
  return invokeSyncScript('upsert-local-only', {
    target,
    sheet_name: sheetName,
    match_col: matchCol,
    row,
  });
}

function syncPendingUploads() {
  if (!fs.existsSync(PENDING_PATH)) {
    return { success: true, synced_count: 0, remaining_count: 0, results: [] };
  }
  let items = [];
  try {
    items = JSON.parse(fs.readFileSync(PENDING_PATH, 'utf8'));
  } catch (_) {
    items = [];
  }
  const results = [];
  const remaining = [];
  for (const item of items) {
    try {
      const res = invokeSyncScript(item.type, item.payload || {});
      results.push({ job_id: item.job_id, ...res });
      if (!res.drive_uploaded) {
        remaining.push(item);
      } else if (item.job_id) {
        createOrUpdateJob(item.job_id, {
          status: 'SUCCESS',
          stage: 'COMPLETED',
          progress_percent: 100,
          drive_status: 'UPLOADED',
          drive_url: res.drive_folder_url || res.drive_video_url || '',
          error_stage: null,
          error_message: null,
        });
      }
    } catch (err) {
      results.push({ job_id: item.job_id, success: false, error: err.message });
      remaining.push(item);
    }
  }
  fs.writeFileSync(PENDING_PATH, JSON.stringify(remaining, null, 2), 'utf8');
  return {
    success: remaining.length === 0,
    synced_count: items.length - remaining.length,
    remaining_count: remaining.length,
    results,
  };
}

function getDriveConfig() {
  if (fs.existsSync(CONFIG_PATH)) {
    return JSON.parse(fs.readFileSync(CONFIG_PATH, 'utf8'));
  }
  return {};
}

module.exports = {
  getGoogleOAuthCredentials,
  provisionStudioDriveAndSheets,
  uploadInteractiveVideoPackage,
  uploadClipMotionJobPackage,
  upsertLocalTrackerRow,
  syncPendingUploads,
  getDriveConfig,
};
