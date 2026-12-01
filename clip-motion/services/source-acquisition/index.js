'use strict';

/**
 * Clip-Motion Source Acquisition Service (`clip-motion/services/source-acquisition/index.js`)
 * Implements AGENTS.md Part 6.1:
 *  - Mode A: Video URL (YouTube, TikTok, direct HTTP/HTTPS MP4 URL)
 *  - Mode B: Telegram Video Attachment (`telegram_file_id` via Telegram Bot API `getFile` OR `telegram_attachment_path`)
 *            stored directly in `clip-motion/downloads/{JOB_ID}/` and verified via FFprobe before editing.
 *  - Mode C: Existing Local Video File
 */

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const https = require('https');
const http = require('http');
const { execFileSync } = require('child_process');
const { ffmpegPath, probeMedia, runFfmpeg } = require('../../../shared/media-utils');

const ROOT_DIR = path.resolve(__dirname, '..', '..', '..');
const CLIP_ROOT = path.join(ROOT_DIR, 'clip-motion');
const DOWNLOADS_DIR = path.join(CLIP_ROOT, 'downloads');
const SOURCES_DIR = path.join(CLIP_ROOT, 'workspace', 'sources');
const CACHE_INDEX_PATH = path.join(DOWNLOADS_DIR, 'cache_index.json');

fs.mkdirSync(DOWNLOADS_DIR, { recursive: true });
fs.mkdirSync(SOURCES_DIR, { recursive: true });

function getPythonBinary() {
  const py311 = path.join(process.env.LOCALAPPDATA || '', 'Programs', 'Python', 'Python311', 'python.exe');
  if (fs.existsSync(py311)) return py311;
  return 'python';
}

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

function isProtectedReferencePath(candidatePath) {
  if (!candidatePath) return false;
  const norm = path.resolve(String(candidatePath)).replace(/\\/g, '/').toLowerCase();
  return (
    norm.includes('/clip-motion/reference/') ||
    norm.includes('/video-motion/reference/') ||
    norm.includes('/video-editor/reference/')
  );
}

function detectPlatform(urlOrPath, options = {}) {
  if (options.telegramFileId || options.telegramAttachmentPath) {
    const attPath = options.telegramAttachmentPath
      ? path.isAbsolute(options.telegramAttachmentPath)
        ? options.telegramAttachmentPath
        : path.resolve(ROOT_DIR, options.telegramAttachmentPath)
      : `telegram_file_id:${options.telegramFileId}`;
    if (options.telegramAttachmentPath && isProtectedReferencePath(attPath)) {
      throw new Error('REFERENCE_DESIGN_ONLY: Video di folder reference/ hanya untuk referensi desain visual dan tidak boleh diproses sebagai input clipping.');
    }
    if (options.telegramAttachmentPath && (!fs.existsSync(attPath) || !fs.statSync(attPath).isFile())) {
      throw new Error(`SOURCE_ACQUISITION: Telegram video attachment file not found at ${attPath}`);
    }
    return {
      platform: 'telegram_attachment',
      normalizedUrl: attPath,
      isLocal: Boolean(options.telegramAttachmentPath),
      isTelegramAttachment: true,
    };
  }

  const raw = String(urlOrPath || '').trim();
  if (!raw) throw new Error('SOURCE_ACQUISITION: Empty source URL or file path.');

  if (raw.startsWith('tg://file/') || raw.startsWith('telegram://')) {
    return {
      platform: 'telegram_attachment',
      normalizedUrl: raw,
      isLocal: false,
      isTelegramAttachment: true,
    };
  }

  const localCandidate = raw.startsWith('file:///')
    ? raw.replace(/^file:\/\/\//i, '')
    : raw.startsWith('file://')
    ? raw.replace(/^file:\/\//i, '')
    : raw;

  if (
    fs.existsSync(localCandidate) ||
    /^[a-zA-Z]:[\\/]/.test(localCandidate) ||
    localCandidate.startsWith('./') ||
    localCandidate.startsWith('../')
  ) {
    const resolved = path.isAbsolute(localCandidate)
      ? localCandidate
      : path.resolve(ROOT_DIR, localCandidate);
    if (isProtectedReferencePath(resolved)) {
      throw new Error('REFERENCE_DESIGN_ONLY: Video di folder reference/ hanya untuk referensi desain visual dan tidak boleh diproses sebagai input clipping.');
    }
    if (!fs.existsSync(resolved) || !fs.statSync(resolved).isFile()) {
      throw new Error(`SOURCE_ACQUISITION: Local video file does not exist: ${resolved}`);
    }
    return { platform: 'local_file', normalizedUrl: resolved, isLocal: true, isTelegramAttachment: false };
  }

  let parsed;
  try {
    parsed = new URL(raw);
  } catch (_) {
    throw new Error(`SOURCE_ACQUISITION: Invalid URL or non-existent file path: "${raw}"`);
  }

  if (!['http:', 'https:'].includes(parsed.protocol)) {
    throw new Error(`SOURCE_ACQUISITION: Unsupported URL protocol "${parsed.protocol}"`);
  }

  const host = parsed.hostname.toLowerCase();
  if (host.includes('youtube.com') || host.includes('youtu.be')) {
    return { platform: 'youtube', normalizedUrl: raw, isLocal: false, isTelegramAttachment: false };
  }
  if (host.includes('tiktok.com')) {
    return { platform: 'tiktok', normalizedUrl: raw, isLocal: false, isTelegramAttachment: false };
  }
  return { platform: 'direct_url', normalizedUrl: raw, isLocal: false, isTelegramAttachment: false };
}

function loadCacheIndex() {
  if (fs.existsSync(CACHE_INDEX_PATH)) {
    try {
      return JSON.parse(fs.readFileSync(CACHE_INDEX_PATH, 'utf8'));
    } catch (_) {}
  }
  return {};
}

function saveCacheIndex(idx) {
  fs.writeFileSync(CACHE_INDEX_PATH, JSON.stringify(idx, null, 2), 'utf8');
}

function downloadHttpFile(urlStr, destPath) {
  return new Promise((resolve, reject) => {
    const client = urlStr.startsWith('https') ? https : http;
    const req = client.get(urlStr, { headers: { 'User-Agent': 'Mozilla/5.0' } }, (res) => {
      if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
        res.resume();
        return resolve(downloadHttpFile(res.headers.location, destPath));
      }
      if (res.statusCode !== 200) {
        res.resume();
        return reject(new Error(`HTTP ${res.statusCode} downloading ${urlStr}`));
      }
      const file = fs.createWriteStream(destPath);
      res.pipe(file);
      file.on('finish', () => file.close(() => resolve(destPath)));
      file.on('error', reject);
    });
    req.on('error', reject);
    req.setTimeout(120000, () => req.destroy(new Error('Download timeout')));
  });
}

async function downloadTelegramFileById(fileId, destPath) {
  const token = getTelegramBotToken();
  if (!token) {
    throw new Error('SOURCE_ACQUISITION: Missing TELEGRAM_BOT_TOKEN for downloading Telegram attachment.');
  }
  const getFileUrl = `https://api.telegram.org/bot${token}/getFile?file_id=${encodeURIComponent(fileId)}`;
  const metaJson = await new Promise((resolve, reject) => {
    https.get(getFileUrl, (res) => {
      let raw = '';
      res.on('data', (c) => { raw += c.toString(); });
      res.on('end', () => {
        try { resolve(JSON.parse(raw)); } catch (e) { reject(e); }
      });
    }).on('error', reject);
  });
  if (!metaJson.ok || !metaJson.result || !metaJson.result.file_path) {
    throw new Error(`SOURCE_ACQUISITION: Telegram getFile failed for file_id=${fileId}`);
  }
  const dlUrl = `https://api.telegram.org/file/bot${token}/${metaJson.result.file_path}`;
  await downloadHttpFile(dlUrl, destPath);
  return destPath;
}

function formatSecToHms(sec) {
  const s = Math.max(0, Math.floor(Number(sec || 0)));
  const hh = Math.floor(s / 3600);
  const mm = Math.floor((s % 3600) / 60);
  const ss = s % 60;
  return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}:${String(ss).padStart(2, '0')}`;
}

async function acquireSource({
  jobId,
  sourceUrl,
  telegramFileId = '',
  telegramAttachmentPath = '',
  sectionRange = null,
  forceDownload = false,
}) {
  const { platform, normalizedUrl, isLocal, isTelegramAttachment } = detectPlatform(sourceUrl, {
    telegramFileId,
    telegramAttachmentPath,
  });

  // Store downloaded files in clip-motion/downloads/{jobId}/ per Part 4.1 & 6.1 Mode B
  const jobDownloadDir = path.join(DOWNLOADS_DIR, jobId);
  const jobSourceDir = path.join(SOURCES_DIR, jobId);
  fs.mkdirSync(jobDownloadDir, { recursive: true });
  fs.mkdirSync(jobSourceDir, { recursive: true });

  const targetVideoPath = path.join(jobDownloadDir, 'source.mp4');
  const legacyMirrorPath = path.join(jobSourceDir, 'source.mp4');
  const targetThumbPath = path.join(jobDownloadDir, 'thumbnail.jpg');
  const metadataOutPath = path.join(jobSourceDir, 'source_metadata.json');
  const downloadMetaPath = path.join(jobDownloadDir, 'source_metadata.json');

  const sectionTag =
    sectionRange && Number.isFinite(sectionRange.start_sec) && Number.isFinite(sectionRange.end_sec)
      ? `#sec:${sectionRange.start_sec}-${sectionRange.end_sec}`
      : '';
  const cacheKey = crypto.createHash('sha256').update(normalizedUrl + sectionTag).digest('hex').slice(0, 20);
  const cacheIndex = loadCacheIndex();
  const cachedEntry = cacheIndex[cacheKey];

  let originalTitle = '';
  let uploader = '';
  let webpageUrl = normalizedUrl;
  let originalFullDurationSec = 0;
  let sectionOffsetSec = 0;
  let sectionEndSec = null;

  if (!forceDownload && cachedEntry && fs.existsSync(cachedEntry.video_path)) {
    if (path.resolve(cachedEntry.video_path) !== path.resolve(targetVideoPath)) {
      fs.copyFileSync(cachedEntry.video_path, targetVideoPath);
    }
    originalTitle = cachedEntry.title || path.basename(normalizedUrl, path.extname(normalizedUrl));
    uploader = cachedEntry.uploader || platform;
    sectionOffsetSec = Number(cachedEntry.section_offset_sec || 0);
    sectionEndSec = cachedEntry.section_end_sec || null;
    originalFullDurationSec = Number(cachedEntry.original_full_duration_sec || 0);
  } else if (isTelegramAttachment) {
    if (telegramAttachmentPath || isLocal) {
      fs.copyFileSync(normalizedUrl, targetVideoPath);
      originalTitle = `Telegram Video Attachment (${path.basename(normalizedUrl)})`;
    } else {
      const fid = telegramFileId || normalizedUrl.replace(/^(tg:\/\/file\/|telegram:\/\/|telegram_file_id:)/i, '');
      await downloadTelegramFileById(fid, targetVideoPath);
      originalTitle = `Telegram Video Attachment (${fid.slice(0, 12)})`;
    }
    uploader = 'Telegram Direct Upload';
  } else if (isLocal) {
    fs.copyFileSync(normalizedUrl, targetVideoPath);
    originalTitle = path.basename(normalizedUrl, path.extname(normalizedUrl)).replace(/[_-]+/g, ' ');
    uploader = 'Local Studio Media';
  } else if (platform === 'direct_url' && /\.(mp4|mov|webm|mkv)(\?.*)?$/i.test(normalizedUrl)) {
    await downloadHttpFile(normalizedUrl, targetVideoPath);
    originalTitle = path.basename(new URL(normalizedUrl).pathname, '.mp4').replace(/[_-]+/g, ' ') || 'Direct Video Source';
    uploader = new URL(normalizedUrl).hostname;
  } else {
    const py = getPythonBinary();
    try {
      const metaRaw = execFileSync(
        py,
        [
          '-m', 'yt_dlp',
          '--js-runtimes', 'node',
          '--remote-components', 'ejs:github',
          '--dump-single-json',
          '--no-playlist',
          '--no-warnings',
          normalizedUrl,
        ],
        { encoding: 'utf8', windowsHide: true, timeout: 90000, maxBuffer: 64 * 1024 * 1024 }
      );
      const yMeta = JSON.parse(metaRaw);
      originalTitle = yMeta.title || 'Online Video';
      uploader = yMeta.uploader || yMeta.channel || platform;
      webpageUrl = yMeta.webpage_url || normalizedUrl;
      originalFullDurationSec = Number(yMeta.duration || 0);
    } catch (metaErr) {
      throw new Error(`SOURCE_ACQUISITION: Failed to fetch video metadata via yt-dlp: ${metaErr.message.slice(0, 300)}`);
    }

    const ytArgs = [
      '-m', 'yt_dlp',
      '--js-runtimes', 'node',
      '--remote-components', 'ejs:github',
      '--no-playlist',
      '--force-overwrites',
      '--ffmpeg-location', path.dirname(ffmpegPath),
      '-f', 'bestvideo[height<=1080][vcodec^=avc1][protocol=https]+bestaudio[ext=m4a][protocol=https]/bestvideo[height<=1080][ext=mp4]+bestaudio[ext=m4a]/best[height<=1080][ext=mp4]/best',
      '--merge-output-format', 'mp4',
    ];

    if (sectionRange && Number.isFinite(sectionRange.start_sec) && Number.isFinite(sectionRange.end_sec)) {
      if (originalFullDurationSec > 0 && sectionRange.end_sec > originalFullDurationSec + 1) {
        throw new Error(
          `TIMESTAMP_VALIDATION: Requested end timestamp (${sectionRange.end_sec}s) exceeds YouTube video duration (${originalFullDurationSec}s).`
        );
      }
      sectionOffsetSec = Math.max(0, Number(sectionRange.start_sec));
      sectionEndSec = Number(sectionRange.end_sec);
      ytArgs.push(
        '--download-sections',
        `*${formatSecToHms(sectionOffsetSec)}-${formatSecToHms(sectionEndSec)}`,
        '--force-keyframes-at-cuts'
      );
    }

    ytArgs.push('-o', targetVideoPath, normalizedUrl);

    try {
      execFileSync(py, ytArgs, { encoding: 'utf8', windowsHide: true, timeout: 600000, maxBuffer: 64 * 1024 * 1024 });
    } catch (dlErr) {
      throw new Error(`SOURCE_ACQUISITION: Failed to download video via yt-dlp: ${dlErr.message.slice(0, 350)}`);
    }
  }

  if (!fs.existsSync(targetVideoPath) || fs.statSync(targetVideoPath).size < 4096) {
    throw new Error('SOURCE_ACQUISITION: Downloaded source video is missing or empty.');
  }

  // Keep workspace/sources/{jobId}/source.mp4 synced for stage compatibility
  if (path.resolve(targetVideoPath) !== path.resolve(legacyMirrorPath)) {
    fs.copyFileSync(targetVideoPath, legacyMirrorPath);
  }

  const probe = probeMedia(targetVideoPath);
  const vStream = (probe.streams || []).find((s) => s.codec_type === 'video') || {};
  const aStream = (probe.streams || []).find((s) => s.codec_type === 'audio') || {};
  const durationSec = Math.round(Number((probe.format && probe.format.duration) || vStream.duration || 0) * 100) / 100;

  if (!vStream.codec_name || durationSec < 3) {
    throw new Error(`SOURCE_ACQUISITION: Invalid video stream or duration too short (${durationSec}s).`);
  }

  const thumbTime = Math.max(0.5, Math.min(5.0, durationSec * 0.15)).toFixed(2);
  fs.mkdirSync(path.dirname(targetThumbPath), { recursive: true });
  await runFfmpeg(['-y', '-ss', thumbTime, '-i', targetVideoPath, '-frames:v', '1', '-update', '1', '-q:v', '2', targetThumbPath]);

  const metadata = {
    job_id: jobId,
    source_url: sourceUrl || normalizedUrl,
    normalized_url: normalizedUrl,
    webpage_url: webpageUrl,
    platform,
    is_local: isLocal,
    is_telegram_attachment: isTelegramAttachment,
    title: originalTitle || `Clip Source ${jobId}`,
    uploader,
    duration_sec: durationSec,
    original_full_duration_sec: originalFullDurationSec || durationSec,
    section_offset_sec: sectionOffsetSec,
    section_end_sec: sectionEndSec,
    is_pretrimmed_section: sectionEndSec !== null,
    width: Number(vStream.width || 0),
    height: Number(vStream.height || 0),
    video_codec: vStream.codec_name,
    audio_codec: aStream.codec_name || null,
    has_audio: Boolean(aStream.codec_name),
    file_size_bytes: fs.statSync(targetVideoPath).size,
    download_video_path: targetVideoPath,
    local_video_path: targetVideoPath,
    local_thumbnail_path: targetThumbPath,
    cache_key: cacheKey,
    acquired_at: new Date().toISOString(),
  };

  fs.writeFileSync(metadataOutPath, JSON.stringify(metadata, null, 2), 'utf8');
  fs.writeFileSync(downloadMetaPath, JSON.stringify(metadata, null, 2), 'utf8');

  cacheIndex[cacheKey] = {
    cache_key: cacheKey,
    normalized_url: normalizedUrl,
    platform,
    title: metadata.title,
    uploader: metadata.uploader,
    duration_sec: durationSec,
    video_path: targetVideoPath,
    cached_at: metadata.acquired_at,
  };
  saveCacheIndex(cacheIndex);

  return metadata;
}

module.exports = {
  DOWNLOADS_DIR,
  detectPlatform,
  acquireSource,
};
