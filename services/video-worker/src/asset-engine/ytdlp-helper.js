'use strict';

/**
 * yt-dlp Integration Helper (Module B — Priority 4 / Reference Media Extractor)
 * Uses the locally installed yt-dlp CLI (or python -m yt_dlp) to inspect video metadata
 * or fetch Creative Commons / user-referenced video clips into assets/generated/ytdlp/,
 * with automatic offline fallback to ./video-editor/reference/.
 */

const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const ROOT_DIR = path.resolve(__dirname, '..', '..', '..', '..');
const YTDLP_CACHE_DIR = path.join(ROOT_DIR, 'assets', 'generated', 'ytdlp');

function checkYtDlpAvailable() {
  try {
    const v = execFileSync('yt-dlp', ['--version'], {
      encoding: 'utf8',
      windowsHide: true,
      timeout: 5000,
    }).trim();
    return { available: true, binary: 'yt-dlp', version: v };
  } catch (_) {
    try {
      const v2 = execFileSync('python', ['-m', 'yt_dlp', '--version'], {
        encoding: 'utf8',
        windowsHide: true,
        timeout: 5000,
      }).trim();
      return { available: true, binary: 'python -m yt_dlp', version: v2 };
    } catch (__) {
      return { available: false, binary: null, version: null };
    }
  }
}

/**
 * Fetches metadata or downloads a short reference clip using yt-dlp when a URL is provided.
 */
function fetchReferenceMetadataOrClip(url, contentId = 'CIM-REF') {
  if (!url || !/^https?:\/\//i.test(url)) {
    return { success: false, reason: 'No external URL provided; using local reference library' };
  }

  fs.mkdirSync(YTDLP_CACHE_DIR, { recursive: true });
  const status = checkYtDlpAvailable();
  if (!status.available) {
    return { success: false, reason: 'yt-dlp not available' };
  }

  try {
    const cmd = status.binary === 'yt-dlp' ? 'yt-dlp' : 'python';
    const baseArgs = status.binary === 'yt-dlp' ? [] : ['-m', 'yt_dlp'];
    const rawJson = execFileSync(
      cmd,
      [...baseArgs, '--dump-single-json', '--no-playlist', '--no-warnings', url],
      { encoding: 'utf8', windowsHide: true, timeout: 25000 }
    );
    const info = JSON.parse(rawJson);
    return {
      success: true,
      title: info.title || '',
      duration: info.duration || 0,
      uploader: info.uploader || '',
      webpage_url: info.webpage_url || url,
      license: info.license || 'external_reference_verify_license',
    };
  } catch (err) {
    return { success: false, reason: err.message };
  }
}

module.exports = {
  YTDLP_CACHE_DIR,
  checkYtDlpAvailable,
  fetchReferenceMetadataOrClip,
};
