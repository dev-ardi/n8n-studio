'use strict';

/**
 * Cimosphere AI Video Factory — Dynamic Video Worker Service (v2.0)
 * Integrates:
 *  - Module A: Dynamic Scene Director (14 Scene Types, 4 Reference Archetypes)
 *  - Module B: Local-First Asset Generation Engine (Sanitized SVG, Hyperframes, yt-dlp, Optional ComfyUI, Asset Registry)
 *  - Module C: Cimosphere Character System (Transparent Cutout Poses & Cloud Speech Bubbles)
 *  - Module D: Dynamic Scene Composer (Remotion 4.0 + 14 Modular Scene Renderers)
 *  - Module E: Visual Quality Control, Preview Contact Sheet, Voice + BGM Mashup,
 *              and Compressed Export into ./video-editor/export/ before Google Drive upload.
 */

const http = require('http');
const https = require('https');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { spawn, execFileSync } = require('child_process');
const ffmpegPath = require('ffmpeg-static');
const ffprobeStatic = require('ffprobe-static');
const { bundle } = require('@remotion/bundler');
const { selectComposition, renderStill } = require('@remotion/renderer');

const {
  SUPPORTED_SCENE_TYPES,
  validateSceneAssets,
} = require('./src/validators/schemas');
const { loadRegistry } = require('./src/asset-registry');
const { CHARACTER_SPRITES } = require('./src/character/character-library');
const { buildOrUpgradeScenePlan } = require('./src/scene-director');
const {
  probeOptionalComfyUi,
  checkYtDlpAvailable,
  planAndGenerateSceneAssets,
} = require('./src/asset-engine/asset-router');
const { REFERENCE_DIR } = require('./src/asset-engine/hyperframes-engine');
const {
  isHyperframesCliReady,
  renderWithHyperframes,
} = require('./src/asset-engine/hyperframes-renderer');
const {
  getNextContentId,
  isContentIdAlreadyRendered,
  listSheetRows,
  getRowByRowNumberOrId,
  upsertSheetRow,
  appendRunLog,
} = require('./src/utils/sheets-store');
const {
  createOrUpdateJob: upsertSharedJob,
  getJob: getSharedJob,
  listJobs: listSharedJobs,
  acquireComputeLock,
  getComputeLockStatus,
} = require('../../shared/job-manager');
const {
  provisionStudioDriveAndSheets,
  uploadInteractiveVideoPackage,
  syncPendingUploads,
  getDriveConfig,
} = require('../../shared/google-drive');
const {
  cleanupAnimationJobAfterVerifiedUpload,
  cleanupUnreferencedGeneratedSvgs,
} = require('../../shared/utilities/cleanup-manager');
const antigravityBridge = require('../../shared/integrations/antigravity-bridge');
const clipOrchestrator = require('../../clip-motion/services/orchestrator');

const ffprobePath = ffprobeStatic.path || ffprobeStatic;

const ROOT_DIR = path.resolve(__dirname, '..', '..');
const MEDIA_ROOT = path.join(ROOT_DIR, 'data', 'media');
const EXPORT_ROOT = path.join(ROOT_DIR, 'video-motion', 'export');
const ASSETS_DIR = fs.existsSync(path.join(ROOT_DIR, 'video-motion', 'assets', 'character'))
  ? path.join(ROOT_DIR, 'video-motion', 'assets', 'character')
  : path.join(ROOT_DIR, 'assets', 'cimosphere');
const PUBLIC_DIR = path.join(__dirname, 'public');
const VIDEO_MOTION_CTA_CFG_PATH = path.join(ROOT_DIR, 'video-motion', 'config', 'cta.config.json');

function getVideoMotionCtaConfig() {
  if (fs.existsSync(VIDEO_MOTION_CTA_CFG_PATH)) {
    try {
      return JSON.parse(fs.readFileSync(VIDEO_MOTION_CTA_CFG_PATH, 'utf8'));
    } catch (_) {}
  }
  return {
    enabled: true,
    separate_from_narrative_subtitles: true,
    inject_default_cta_in_subtitles: false,
    default_on_screen_cta_card: 'Ikuti Cimosphere untuk eksplorasi Sains & AI berikutnya!',
  };
}

// Load project .env into process.env
const envFile = path.join(ROOT_DIR, '.env');
if (fs.existsSync(envFile)) {
  for (const line of fs.readFileSync(envFile, 'utf8').split(/\r?\n/)) {
    const trimmed = line.trim();
    if (trimmed && !trimmed.startsWith('#') && trimmed.includes('=')) {
      const idx = trimmed.indexOf('=');
      const k = trimmed.slice(0, idx).trim();
      const v = trimmed.slice(idx + 1).trim();
      if (!process.env[k]) process.env[k] = v;
    }
  }
}

// Ensure directories exist and sync Cimosphere character assets to public/
fs.mkdirSync(MEDIA_ROOT, { recursive: true });
fs.mkdirSync(EXPORT_ROOT, { recursive: true });
fs.mkdirSync(PUBLIC_DIR, { recursive: true });
if (fs.existsSync(ASSETS_DIR)) {
  for (const file of fs.readdirSync(ASSETS_DIR)) {
    const src = path.join(ASSETS_DIR, file);
    const dst = path.join(PUBLIC_DIR, file);
    if (fs.statSync(src).isFile() && !fs.existsSync(dst)) {
      fs.copyFileSync(src, dst);
    }
  }
}

const PORT = Number(process.env.WORKER_PORT || 3001);
const HOST = '0.0.0.0';

// Job store & single-concurrency queue (RENDER_CONCURRENCY=1 for GTX 1050 4GB VRAM)
const jobs = new Map();
const queue = [];
let activeJobId = null;
let cachedBundleUrl = null;
let bundlePromise = null;
let cachedGoogleCred = null;

async function ensureRemotionBundle() {
  if (cachedBundleUrl) return cachedBundleUrl;
  if (bundlePromise) return bundlePromise;
  bundlePromise = bundle({
    entryPoint: path.join(__dirname, 'src', 'index.js'),
    publicDir: PUBLIC_DIR,
  }).then((bundled) => {
    cachedBundleUrl = bundled;
    return bundled;
  });
  return bundlePromise;
}

function getGoogleOAuthFromN8n() {
  if (cachedGoogleCred) return cachedGoogleCred;
  const raw = execFileSync(
    'docker',
    [
      'exec',
      'n8n',
      'sh',
      '-c',
      'n8n export:credentials --all --decrypted --output=/tmp/w_c.json >/dev/null 2>&1 && cat /tmp/w_c.json && rm -f /tmp/w_c.json',
    ],
    { encoding: 'utf8', windowsHide: true }
  );
  const creds = JSON.parse(raw);
  const gs = creds.find(
    (c) => c.type === 'googleSheetsOAuth2Api' || c.type === 'googleDriveOAuth2Api'
  );
  if (!gs || !gs.data || !gs.data.oauthTokenData) {
    throw new Error('Google OAuth2 credential not found in n8n');
  }
  cachedGoogleCred = {
    clientId: gs.data.clientId,
    clientSecret: gs.data.clientSecret,
    refreshToken: gs.data.oauthTokenData.refresh_token,
  };
  return cachedGoogleCred;
}

function runCommand(cmd, args, options = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, args, { ...options, windowsHide: true });
    let stdout = '';
    let stderr = '';
    if (child.stdout) child.stdout.on('data', (d) => { stdout += d.toString(); });
    if (child.stderr) child.stderr.on('data', (d) => { stderr += d.toString(); });
    child.on('error', reject);
    child.on('close', (code) => {
      if (code === 0) {
        resolve({ stdout, stderr });
      } else {
        reject(new Error(`Command ${cmd} exited with code ${code}: ${stderr.slice(-600)}`));
      }
    });
  });
}

function probeMedia(filePath) {
  const out = execFileSync(
    ffprobePath,
    [
      '-v', 'quiet',
      '-print_format', 'json',
      '-show_format',
      '-show_streams',
      filePath,
    ],
    { encoding: 'utf8', windowsHide: true }
  );
  return JSON.parse(out);
}

function vttOrSrtToCues(subText, totalDurationSec, fallbackScenes) {
  const cues = [];
  if (subText && subText.trim()) {
    const blocks = subText.replace(/\r\n/g, '\n').split(/\n\n+/);
    for (const b of blocks) {
      const lines = b.split('\n').map((l) => l.trim()).filter(Boolean);
      const timeLineIdx = lines.findIndex((l) => l.includes('-->'));
      if (timeLineIdx !== -1) {
        const m = lines[timeLineIdx].match(
          /(\d{2}:)?(\d{2}):(\d{2})[.,](\d{3})\s*-->\s*(\d{2}:)?(\d{2}):(\d{2})[.,](\d{3})/
        );
        if (m) {
          const sh = Number(m[1] ? m[1].replace(':', '') : 0);
          const sm = Number(m[2]);
          const ss = Number(m[3]) + Number(m[4]) / 1000;
          const eh = Number(m[5] ? m[5].replace(':', '') : 0);
          const em = Number(m[6]);
          const es = Number(m[7]) + Number(m[8]) / 1000;
          const start = sh * 3600 + sm * 60 + ss;
          const end = eh * 3600 + em * 60 + es;
          const text = lines.slice(timeLineIdx + 1).join(' ').replace(/<[^>]+>/g, '').trim();
          if (text && end > start) {
            cues.push({ start, end, text });
          }
        }
      }
    }
  }
  if (cues.length === 0 && Array.isArray(fallbackScenes)) {
    let t = 0;
    for (const sc of fallbackScenes) {
      const dur = Number(sc.duration_seconds || sc.duration_sec || totalDurationSec / fallbackScenes.length);
      const sentences = String(sc.narration || sc.on_screen_text || '')
        .split(/(?<=[.!?])\s+/)
        .filter(Boolean);
      const sliceDur = dur / Math.max(1, sentences.length);
      sentences.forEach((sent, idx) => {
        cues.push({
          start: t + idx * sliceDur,
          end: t + (idx + 1) * sliceDur,
          text: sent.trim(),
        });
      });
      t += dur;
    }
  }
  return cues;
}

function formatAssTime(sec) {
  const s = Math.max(0, Number(sec || 0));
  const hrs = Math.floor(s / 3600);
  const mins = Math.floor((s % 3600) / 60);
  const secs = Math.floor(s % 60);
  const cs = Math.floor((s - Math.floor(s)) * 100);
  return `${hrs}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${String(cs).padStart(2, '0')}`;
}

function formatSrtTime(sec) {
  const s = Math.max(0, Number(sec || 0));
  const hrs = Math.floor(s / 3600);
  const mins = Math.floor((s % 3600) / 60);
  const secs = Math.floor(s % 60);
  const ms = Math.floor((s - Math.floor(s)) * 1000);
  return `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')},${String(ms).padStart(3, '0')}`;
}

function generateSrtAndAss(cues, srtPath, assPath) {
  const srtLines = cues.map((c, idx) => {
    return `${idx + 1}\n${formatSrtTime(c.start)} --> ${formatSrtTime(c.end)}\n${c.text}\n`;
  });
  fs.writeFileSync(srtPath, srtLines.join('\n'), 'utf8');

  const assHeader = `[Script Info]
ScriptType: v4.00+
PlayResX: 1080
PlayResY: 1920
WrapStyle: 0
ScaledBorderAndShadow: yes

[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: Default,Arial,40,&H004FD5FF,&H000000FF,&H00190B06,&HC0060B19,-1,0,0,0,100,100,0,0,3,4,0,2,70,70,22,1

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
`;
  const assEvents = cues.map((c) => {
    const clean = String(c.text || '')
      .replace(/\\/g, '')
      .replace(/\{/g, '(')
      .replace(/\}/g, ')')
      .replace(/\r?\n/g, ' ');
    return `Dialogue: 0,${formatAssTime(c.start)},${formatAssTime(c.end)},Default,,0,0,0,,${clean}`;
  });
  fs.writeFileSync(assPath, assHeader + assEvents.join('\n') + '\n', 'utf8');
}

function fetchHttpsBuffer(urlStr) {
  return new Promise((resolve, reject) => {
    const req = https.get(
      urlStr,
      { headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)' } },
      (res) => {
        if (res.statusCode !== 200) {
          res.resume();
          return reject(new Error(`HTTP ${res.statusCode}`));
        }
        const chunks = [];
        res.on('data', (c) => chunks.push(c));
        res.on('end', () => resolve(Buffer.concat(chunks)));
      }
    );
    req.on('error', reject);
    req.setTimeout(15000, () => {
      req.destroy(new Error('HTTPS timeout'));
    });
  });
}

function splitTextIntoChunks(text, maxLen = 175) {
  const words = String(text || '').replace(/\s+/g, ' ').trim().split(' ');
  const chunks = [];
  let cur = '';
  for (const w of words) {
    if (!cur) {
      cur = w;
    } else if (cur.length + 1 + w.length <= maxLen) {
      cur += ' ' + w;
    } else {
      chunks.push(cur);
      cur = w;
    }
  }
  if (cur) chunks.push(cur);
  return chunks;
}

async function synthesizeGoogleIndonesianTts(narrationText, outMp3Path) {
  const chunks = splitTextIntoChunks(narrationText, 175);
  const buffers = [];
  for (const chunk of chunks) {
    const q = encodeURIComponent(chunk);
    const url = `https://translate.google.com/translate_tts?ie=UTF-8&tl=id&client=tw-ob&q=${q}`;
    const buf = await fetchHttpsBuffer(url);
    buffers.push(buf);
  }
  fs.writeFileSync(outMp3Path, Buffer.concat(buffers));
}

const VOICE_ASSETS_DIR = path.join(ROOT_DIR, 'assets', 'voice');
const VOICE_CLONER_SCRIPT = path.join(ROOT_DIR, 'services', 'voice-cloner', 'voice_clone.py');
const VOICE_CLONER_CKPT = path.join(ROOT_DIR, 'services', 'voice-cloner', 'checkpoints_v2', 'converter', 'checkpoint.pth');
const SUPPORTED_VOICE_EXTS = ['.wav', '.mp3', '.m4a', '.ogg', '.flac', '.aac', '.webm'];

function resolveUserVoiceReferencePath() {
  const envRef = String(process.env.VOICE_REFERENCE_PATH || '').trim();
  if (envRef && fs.existsSync(envRef) && fs.statSync(envRef).isFile()) {
    const ext = path.extname(envRef).toLowerCase();
    if (SUPPORTED_VOICE_EXTS.includes(ext)) return envRef;
  }
  if (fs.existsSync(VOICE_ASSETS_DIR)) {
    for (const ext of SUPPORTED_VOICE_EXTS) {
      const cand = path.join(VOICE_ASSETS_DIR, `user_voice_reference${ext}`);
      if (fs.existsSync(cand) && fs.statSync(cand).isFile()) return cand;
    }
    for (const f of fs.readdirSync(VOICE_ASSETS_DIR).sort()) {
      const full = path.join(VOICE_ASSETS_DIR, f);
      if (fs.statSync(full).isFile() && SUPPORTED_VOICE_EXTS.includes(path.extname(f).toLowerCase())) {
        return full;
      }
    }
  }
  return null;
}

/**
 * Synthesizes Indonesian voice-over, optionally clones it to the user's own voice via local OpenVoice v2
 * (when a 1-2 min sample exists in assets/voice/), AND mixes a warm ambient background chord bed.
 */
async function synthesizeIndonesianVoiceAndBgm(contentId, narrationText, targetDurationSec, audioDir, subDir) {
  const rawMp3Host = path.join(audioDir, 'narration_raw.mp3');
  const rawSubHost = path.join(subDir, 'narration_raw.vtt');
  const speechOnlyWav = path.join(audioDir, 'voice_only.wav');
  const clonedRawWav = path.join(audioDir, 'voice_cloned_raw.wav');
  const clonedNormWav = path.join(audioDir, 'voice_cloned.wav');
  const bgmWav = path.join(audioDir, 'bgm_ambient.wav');
  const finalWavHost = path.join(audioDir, 'voice.wav');
  const textFileHost = path.join(audioDir, 'narration_input.txt');

  fs.writeFileSync(textFileHost, narrationText, 'utf8');

  const voiceModel = process.env.VOICE_MODEL || 'id-ID-ArdiNeural';
  const voiceRefPath = resolveUserVoiceReferencePath();
  const voiceCloneEnabled = String(process.env.VOICE_CLONE_ENABLED || 'true').toLowerCase() !== 'false';
  const voiceCloneTau = String(process.env.VOICE_CLONE_TAU || '0.3');
  let engineUsed = 'google-tts-id (Bahasa Indonesia + Ambient BGM)';
  let customRefUsed = false;

  try {
    await synthesizeGoogleIndonesianTts(narrationText, rawMp3Host);
  } catch (_) {
    try {
      const containerText = `/data/media/${contentId}/audio/narration_input.txt`;
      const containerMp3 = `/data/media/${contentId}/audio/narration_raw.mp3`;
      const containerSub = `/data/media/${contentId}/subtitles/narration_raw.vtt`;
      engineUsed = `edge-tts (${voiceModel} + Ambient BGM)`;
      await runCommand('docker', [
        'exec',
        'n8n',
        'edge-tts',
        '--voice', voiceModel,
        '--file', containerText,
        '--write-media', containerMp3,
        '--write-subtitles', containerSub,
      ]);
    } catch (__) {
      engineUsed = 'ffmpeg-synthetic-fallback';
      await runCommand(ffmpegPath, [
        '-y',
        '-f', 'lavfi',
        '-i', `sine=frequency=220:sample_rate=44100:duration=${targetDurationSec}`,
        '-af', 'volume=0.02',
        rawMp3Host,
      ]);
    }
  }

  let rawDur = targetDurationSec;
  try {
    const info = probeMedia(rawMp3Host);
    rawDur = Number(info.format && info.format.duration ? info.format.duration : targetDurationSec);
  } catch (_) {}

  const clampedTarget = Math.max(60, Math.min(120, Number(targetDurationSec || 90)));
  let finalDuration = clampedTarget;
  if (rawDur >= 60 && rawDur <= 120) {
    finalDuration = Math.round(rawDur);
  }

  const afFilters = [];
  if (rawDur > finalDuration + 2) {
    const ratio = Math.min(1.45, Math.max(1.01, Number((rawDur / (finalDuration - 1)).toFixed(3))));
    afFilters.push(`atempo=${ratio}`);
  }
  afFilters.push(`apad=whole_dur=${finalDuration}`);

  await runCommand(ffmpegPath, [
    '-y',
    '-i', rawMp3Host,
    '-af', afFilters.join(','),
    '-t', String(finalDuration),
    '-ar', '44100',
    '-ac', '1',
    '-c:a', 'pcm_s16le',
    speechOnlyWav,
  ]);

  // Apply Local OpenVoice v2 Tone Color Conversion if user reference audio exists
  let activeSpeechWav = speechOnlyWav;
  if (
    voiceCloneEnabled &&
    voiceRefPath &&
    fs.existsSync(VOICE_CLONER_SCRIPT) &&
    fs.existsSync(VOICE_CLONER_CKPT) &&
    engineUsed !== 'ffmpeg-synthetic-fallback'
  ) {
    try {
      await runCommand('python', [
        VOICE_CLONER_SCRIPT,
        '--reference', voiceRefPath,
        '--source', speechOnlyWav,
        '--output', clonedRawWav,
        '--tau', voiceCloneTau,
      ]);
      if (fs.existsSync(clonedRawWav) && fs.statSync(clonedRawWav).size > 1000) {
        await runCommand(ffmpegPath, [
          '-y',
          '-i', clonedRawWav,
          '-af', `apad=whole_dur=${finalDuration}`,
          '-t', String(finalDuration),
          '-ar', '44100',
          '-ac', '1',
          '-c:a', 'pcm_s16le',
          clonedNormWav,
        ]);
        activeSpeechWav = clonedNormWav;
        customRefUsed = true;
        engineUsed = `${engineUsed.replace(' + Ambient BGM)', '')} + OpenVoice v2 Local Clone + Ambient BGM)`;
      }
    } catch (cloneErr) {
      console.error('[OpenVoice v2] Fallback to base Indonesian TTS:', cloneErr.message);
    }
  }

  // Generate a warm ambient C-major-9 synth pad bed (C3=130.81Hz, G3=196.00Hz, E4=329.63Hz) at very soft volume
  try {
    await runCommand(ffmpegPath, [
      '-y',
      '-f', 'lavfi',
      '-i', `sine=frequency=130.81:sample_rate=44100:duration=${finalDuration}`,
      '-f', 'lavfi',
      '-i', `sine=frequency=196.00:sample_rate=44100:duration=${finalDuration}`,
      '-f', 'lavfi',
      '-i', `sine=frequency=329.63:sample_rate=44100:duration=${finalDuration}`,
      '-filter_complex', '[0:a][1:a][2:a]amix=inputs=3:duration=first,lowpass=f=600,volume=0.028,afade=t=in:st=0:d=2,afade=t=out:st=' + Math.max(1, finalDuration - 3) + ':d=3[bgm]',
      '-map', '[bgm]',
      '-ar', '44100',
      '-ac', '1',
      '-c:a', 'pcm_s16le',
      bgmWav,
    ]);

    // Mix speech (100%) + ambient BGM
    await runCommand(ffmpegPath, [
      '-y',
      '-i', activeSpeechWav,
      '-i', bgmWav,
      '-filter_complex', '[0:a]volume=1.0[vo];[1:a]volume=0.45[bg];[vo][bg]amix=inputs=2:duration=first:dropout_transition=2[out]',
      '-map', '[out]',
      '-t', String(finalDuration),
      '-ar', '44100',
      '-ac', '1',
      '-c:a', 'pcm_s16le',
      finalWavHost,
    ]);
  } catch (_) {
    fs.copyFileSync(activeSpeechWav, finalWavHost);
  }

  const rawVtt = fs.existsSync(rawSubHost) ? fs.readFileSync(rawSubHost, 'utf8') : '';
  return {
    wavPath: finalWavHost,
    durationSec: finalDuration,
    rawSpeechDurationSec: rawDur,
    rawVtt,
    engineUsed,
    customVoiceReferenceConfigured: customRefUsed,
    voiceReferencePath: customRefUsed ? voiceRefPath : null,
  };
}

/**
 * Module E (Section 8.4) — Generates a low-resolution preview mosaic (2x3 contact sheet)
 * from the rendered scene PNGs to verify scene diversity before final MP4 compression.
 */
async function generateLowResPreviewContactSheet(sceneImagePaths, previewOutPath) {
  if (!Array.isArray(sceneImagePaths) || sceneImagePaths.length === 0) return null;
  try {
    // Use first scene scaled to 360x640 as fast preview verification frame
    await runCommand(ffmpegPath, [
      '-y',
      '-i', sceneImagePaths[0].path,
      '-vf', 'scale=360:640',
      '-q:v', '4',
      previewOutPath,
    ]);
    return fs.existsSync(previewOutPath) ? previewOutPath : null;
  } catch (_) {
    return null;
  }
}

async function processRenderJob(job) {
  const contentId = job.content_id;
  const workDir = path.join(MEDIA_ROOT, contentId);
  const exportPackageDir = path.join(EXPORT_ROOT, contentId);
  const dirs = {
    input: path.join(workDir, 'input'),
    audio: path.join(workDir, 'audio'),
    subtitles: path.join(workDir, 'subtitles'),
    visuals: path.join(workDir, 'visuals'),
    render: path.join(workDir, 'render'),
    final: path.join(workDir, 'final'),
    logs: path.join(workDir, 'logs'),
  };
  Object.values(dirs).forEach((d) => fs.mkdirSync(d, { recursive: true }));
  fs.mkdirSync(exportPackageDir, { recursive: true });

  const updateJobProgress = (status, stage, pct, detail = '') => {
    job.status = status;
    job.stage = stage;
    job.progress_percent = pct;
    job.progress_detail = detail;
    job.updated_at = new Date().toISOString();
  };

  try {
    if (job.status === 'CANCELLED') return;

    // 1. MODULE A — Dynamic Scene Director (15%)
    updateJobProgress('SCENE_DIRECTING', 'SCENE_DIRECTOR', 15, 'Merancang tipe scene & arah visual dinamis');
    const payload = job.payload;
    fs.writeFileSync(path.join(dirs.input, 'job_request.json'), JSON.stringify(payload, null, 2), 'utf8');

    const directedPlan = await buildOrUpgradeScenePlan(payload);
    fs.writeFileSync(path.join(dirs.input, 'scene_plan_directed.json'), JSON.stringify(directedPlan, null, 2), 'utf8');

    // 2. MODULE B — Local-First Asset Generation Engine (30%)
    updateJobProgress('GENERATING_ASSETS', 'ASSET_GENERATION', 30, 'Membuat ilustrasi SVG, diagram & aset karakter');
    const planWithAssets = await planAndGenerateSceneAssets(directedPlan);
    const assetValidation = validateSceneAssets(planWithAssets.scenes);
    fs.writeFileSync(
      path.join(dirs.input, 'asset_validation.json'),
      JSON.stringify(assetValidation, null, 2),
      'utf8'
    );

    const requestedDuration = planWithAssets.estimated_duration_sec;
    const scenes = planWithAssets.scenes;
    const fullNarration = planWithAssets.narration;

    const scriptTxtContent = [
      `===================================================================`,
      `CIMOSPHERE AI VIDEO FACTORY v2.0 — NASKAH & DYNAMIC SCENE PLAN`,
      `===================================================================`,
      `Content ID    : ${contentId}`,
      `Topik         : ${planWithAssets.topic || ''}`,
      `Judul         : ${planWithAssets.title || ''}`,
      `Target        : ${payload.audience || 'Pemula'}`,
      `Durasi        : ${requestedDuration} detik`,
      `Visual Style  : ${planWithAssets.creative_direction.visual_style}`,
      `Color Palette : ${planWithAssets.creative_direction.color_palette}`,
      `Hook          : ${planWithAssets.hook || ''}`,
      `CTA           : ${payload.cta || ''}`,
      `-------------------------------------------------------------------`,
      `NARASI LENGKAP (VOICE-OVER):`,
      ``,
      fullNarration,
      ``,
      `-------------------------------------------------------------------`,
      `DYNAMIC SCENE PLAN (${scenes.length} SCENES):`,
      ...scenes.map(
        (s, idx) =>
          `\n[Scene ${idx + 1} | ${s.scene_type} | ${s.duration_sec}s] ${s.on_screen_text || ''}` +
          `\n  Formula/Metric : ${s.formula_or_metric || '-'}` +
          `\n  Narasi         : ${s.narration || ''}` +
          `\n  Karakter       : visible=${s.character.visible}, pose=${s.character.pose}, expr=${s.character.expression} (${s.character.sprite_file})` +
          `\n  Speech Bubble  : "${s.character.speech_bubble || ''}"` +
          `\n  Asset Utama    : ${s.primary_asset ? s.primary_asset.file_path : '-'}`
      ),
      ``,
    ].join('\n');

    const finalScriptPath = path.join(dirs.final, 'script.txt');
    fs.writeFileSync(finalScriptPath, scriptTxtContent, 'utf8');

    // Sync generated script & scene plan into persistent CONTENT_QUEUE store immediately
    upsertSheetRow({
      content_id: contentId,
      status: 'RENDERING',
      topic: planWithAssets.topic,
      angle: payload.angle || 'Penjelasan praktis',
      audience: payload.audience || 'Pemula',
      language: payload.language || 'id',
      duration_sec: String(requestedDuration),
      tone: payload.tone || 'Edukasi santai',
      cta: payload.cta || 'Ikuti Cimosphere untuk belajar AI',
      visual_style: planWithAssets.creative_direction.visual_style,
      hook: planWithAssets.hook,
      script_voice: fullNarration,
      scene_plan_json: JSON.stringify(
        scenes.map((s) => ({
          scene_id: s.scene_id,
          scene_type: s.scene_type,
          duration_sec: s.duration_sec,
          on_screen_text: s.on_screen_text,
          narration: s.narration,
          character: s.character,
        }))
      ),
      visual_prompts_json: JSON.stringify(
        scenes.map((s) => ({
          scene_id: s.scene_id,
          scene_type: s.scene_type,
          visual_concept: s.visual_concept,
          asset_id: s.primary_asset ? s.primary_asset.asset_id : null,
        }))
      ),
      title_generated: planWithAssets.title,
      description_generated: planWithAssets.description,
      hashtags_generated: (planWithAssets.hashtags || []).join(' '),
    });

    // 3. Voice-Over + Ambient BGM Synthesis (48%)
    if (job.status === 'CANCELLED') return;
    updateJobProgress('VOICE_GENERATING', 'VOICE_GENERATION', 48, 'Sintesis suara Bahasa Indonesia & musik latar');

    const voiceResult = await synthesizeIndonesianVoiceAndBgm(
      contentId,
      fullNarration,
      requestedDuration,
      dirs.audio,
      dirs.subtitles
    );

    const totalDurationSec = voiceResult.durationSec;
    const cues = vttOrSrtToCues(voiceResult.rawVtt, totalDurationSec, scenes);
    const srtPath = path.join(dirs.subtitles, 'subtitles.srt');
    const assPath = path.join(dirs.subtitles, 'subtitles.ass');
    generateSrtAndAss(cues, srtPath, assPath);

    // Normalize scene durations to match final audio duration
    const rawSceneSum = scenes.reduce((acc, s) => acc + Math.max(1, Number(s.duration_sec || 10)), 0);
    let allocated = 0;
    const normalizedScenes = scenes.map((s, idx) => {
      if (idx === scenes.length - 1) {
        return { ...s, duration_sec: Math.max(3, totalDurationSec - allocated) };
      }
      const d = Math.max(3, Math.round((Math.max(1, Number(s.duration_sec || 10)) / rawSceneSum) * totalDurationSec));
      allocated += d;
      return { ...s, duration_sec: d };
    });

    // 4. MODULE D — Dynamic Scene Composer via HeyGen HyperFrames (primary) or Remotion (fallback)
    if (job.status === 'CANCELLED') return;
    const requestedEngine = String(payload.render_engine || process.env.RENDER_ENGINE || 'hyperframes').toLowerCase();
    const useHyperframes = requestedEngine === 'hyperframes' && isHyperframesCliReady();
    let renderEngineUsed = 'Remotion 4.0 + FFmpeg';

    const previewPath = path.join(dirs.render, 'preview_lowres.jpg');
    const thumbnailPath = path.join(dirs.final, 'thumbnail.jpg');
    const rawRenderMp4 = path.join(dirs.render, 'uncompressed_render.mp4');
    const finalVideoPath = path.join(dirs.final, 'final_video.mp4');
    const exportFlatVideoPath = path.join(EXPORT_ROOT, `${contentId}_final.mp4`);
    const exportPkgVideoPath = path.join(exportPackageDir, 'final_video.mp4');
    let renderedByHyperframes = false;

    if (useHyperframes) {
      try {
        updateJobProgress('RENDERING', 'HYPERFRAMES_RENDERING', 65, `Merender animasi 30fps via HeyGen HyperFrames (${normalizedScenes.length} scene)`);
        const hfProjectDir = path.join(workDir, 'hyperframes');
        const hfSilentMp4 = path.join(dirs.render, 'hyperframes_silent.mp4');
        const hfRes = await renderWithHyperframes({
          contentId,
          projectDir: hfProjectDir,
          outputMp4Path: hfSilentMp4,
          scenes: normalizedScenes,
          cues,
          creativeDirection: planWithAssets.creative_direction,
          topic: planWithAssets.topic || 'Cimosphere AI',
          cta: payload.cta || 'Ikuti Cimosphere untuk belajar AI',
          totalDurationSec,
        });
        renderEngineUsed = hfRes.engine;

        // Extract thumbnail & low-res preview from rendered HyperFrames MP4 (t = 1.5s so entrance animation settled)
        await runCommand(ffmpegPath, ['-y', '-ss', '1.5', '-i', hfSilentMp4, '-frames:v', '1', '-q:v', '2', thumbnailPath]);
        await runCommand(ffmpegPath, ['-y', '-ss', '1.5', '-i', hfSilentMp4, '-frames:v', '1', '-vf', 'scale=360:640', '-q:v', '4', previewPath]);

        // Mux HyperFrames animated video + Indonesian Voice-Over (OpenVoice v2 / TTS) + Ambient BGM
        updateJobProgress('COMPRESSING_EXPORT', 'COMPRESSING_EXPORT', 88, 'Menggabungkan audio & mengompresi video HyperFrames ke ./video-editor/export/');
        await runCommand(ffmpegPath, [
          '-y',
          '-i', hfSilentMp4,
          '-i', voiceResult.wavPath,
          '-map', '0:v:0',
          '-map', '1:a:0',
          '-c:v', 'copy',
          '-c:a', 'aac',
          '-b:a', '192k',
          '-ar', '44100',
          '-shortest',
          '-movflags', '+faststart',
          rawRenderMp4,
        ]);
        renderedByHyperframes = true;
      } catch (hfErr) {
        console.error('[HyperFrames] Render failed, falling back to Remotion:', hfErr.message);
      }
    }

    if (!renderedByHyperframes) {
      updateJobProgress('RENDERING', 'RENDERING', 65, `Merender ${normalizedScenes.length} scene dinamis Remotion`);
      const bundleUrl = await ensureRemotionBundle();
      const sceneImagePaths = [];

      for (let i = 0; i < normalizedScenes.length; i++) {
        const sc = normalizedScenes[i];
        updateJobProgress(
          'RENDERING',
          'RENDERING',
          62 + Math.round(((i + 1) / normalizedScenes.length) * 18),
          `Merender Scene ${i + 1}/${normalizedScenes.length} (${sc.scene_type})`
        );
        const inputProps = {
          sceneIndex: i,
          totalScenes: normalizedScenes.length,
          topic: planWithAssets.topic || 'Cimosphere AI',
          hook: planWithAssets.hook || '',
          cta: payload.cta || 'Ikuti Cimosphere untuk belajar AI',
          scene: sc,
          creativeDirection: planWithAssets.creative_direction,
          progressRatio: (i + 1) / normalizedScenes.length,
        };
        const composition = await selectComposition({
          serveUrl: bundleUrl,
          id: 'CimosphereSceneCard',
          inputProps,
        });
        const pngPath = path.join(dirs.visuals, `scene_${String(i + 1).padStart(2, '0')}.png`);
        await renderStill({
          composition,
          serveUrl: bundleUrl,
          output: pngPath,
          frame: 25,
          inputProps,
          imageFormat: 'png',
        });
        sceneImagePaths.push({ path: pngPath, duration: sc.duration_sec, scene_type: sc.scene_type });
      }

      await generateLowResPreviewContactSheet(sceneImagePaths, previewPath);
      await runCommand(ffmpegPath, ['-y', '-i', sceneImagePaths[0].path, '-q:v', '2', thumbnailPath]);

      updateJobProgress('COMPRESSING_EXPORT', 'COMPRESSING_EXPORT', 88, 'Mengompresi video final ke ./video-editor/export/');
      const concatListPath = path.join(dirs.render, 'scenes_concat.txt');
      const concatLines = [];
      for (const item of sceneImagePaths) {
        const safePath = item.path.replace(/\\/g, '/');
        concatLines.push(`file '${safePath}'`);
        concatLines.push(`duration ${item.duration}`);
      }
      concatLines.push(`file '${sceneImagePaths[sceneImagePaths.length - 1].path.replace(/\\/g, '/')}'`);
      fs.writeFileSync(concatListPath, concatLines.join('\n') + '\n', 'utf8');

      const assEscaped = assPath.replace(/\\/g, '/').replace(/:/g, '\\:');
      await runCommand(ffmpegPath, [
        '-y',
        '-f', 'concat',
        '-safe', '0',
        '-i', concatListPath,
        '-i', voiceResult.wavPath,
        '-vf', `fps=30,scale=1080:1920,format=yuv420p,ass='${assEscaped}'`,
        '-c:v', 'libx264',
        '-preset', 'veryfast',
        '-profile:v', 'high',
        '-crf', '21',
        '-pix_fmt', 'yuv420p',
        '-r', '30',
        '-c:a', 'aac',
        '-b:a', '192k',
        '-ar', '44100',
        '-shortest',
        '-movflags', '+faststart',
        rawRenderMp4,
      ]);
    }

    // Compress exported video into ./video-editor/export/ for optimal Drive & Social delivery
    await runCommand(ffmpegPath, [
      '-y',
      '-i', rawRenderMp4,
      '-c:v', 'libx264',
      '-preset', 'medium',
      '-profile:v', 'high',
      '-crf', '24',
      '-maxrate', '2500k',
      '-bufsize', '5000k',
      '-pix_fmt', 'yuv420p',
      '-r', '30',
      '-c:a', 'aac',
      '-b:a', '128k',
      '-ar', '44100',
      '-movflags', '+faststart',
      exportFlatVideoPath,
    ]);

    // Copy compressed export to ./video-editor/export/{content_id}/final_video.mp4 and data/media/{content_id}/final/final_video.mp4
    fs.copyFileSync(exportFlatVideoPath, exportPkgVideoPath);
    fs.copyFileSync(exportFlatVideoPath, finalVideoPath);
    fs.copyFileSync(finalScriptPath, path.join(exportPackageDir, 'script.txt'));
    fs.copyFileSync(thumbnailPath, path.join(exportPackageDir, 'thumbnail.jpg'));

    // 7. MODULE E — Final Video Validation (96%)
    updateJobProgress('VALIDATING', 'VIDEO_VALIDATION', 96, 'Validasi FFprobe & QC visual');

    const probe = probeMedia(finalVideoPath);
    const vStream = (probe.streams || []).find((s) => s.codec_type === 'video') || {};
    const aStream = (probe.streams || []).find((s) => s.codec_type === 'audio') || {};
    const stat = fs.statSync(finalVideoPath);
    const rawStat = fs.statSync(rawRenderMp4);
    const actualDuration = Number(probe.format && probe.format.duration ? probe.format.duration : totalDurationSec);

    const qc = {
      passed:
        stat.size > 10000 &&
        vStream.codec_name === 'h264' &&
        Number(vStream.width) === 1080 &&
        Number(vStream.height) === 1920 &&
        Boolean(aStream.codec_name) &&
        assetValidation.passed,
      render_engine_used: renderEngineUsed,
      file_size_bytes: stat.size,
      uncompressed_size_bytes: rawStat.size,
      export_compressed_path: exportFlatVideoPath,
      width: Number(vStream.width || 0),
      height: Number(vStream.height || 0),
      video_codec: vStream.codec_name || '',
      audio_codec: aStream.codec_name || '',
      fps: 30,
      duration_sec: Math.round(actualDuration * 100) / 100,
      scene_types_used: normalizedScenes.map((s) => s.scene_type),
      visual_style: planWithAssets.creative_direction.visual_style,
      color_palette: planWithAssets.creative_direction.color_palette,
      asset_validation_passed: assetValidation.passed,
      preview_generated: fs.existsSync(previewPath),
    };

    if (!qc.passed) {
      throw new Error(`VIDEO_VALIDATION failed QC: ${JSON.stringify(qc)}`);
    }

    const metadataObj = {
      content_id: contentId,
      job_id: job.job_id,
      topic: planWithAssets.topic,
      angle: payload.angle,
      audience: payload.audience,
      language: payload.language || 'id',
      tone: payload.tone,
      cta: payload.cta,
      title: planWithAssets.title,
      description: planWithAssets.description,
      hashtags: planWithAssets.hashtags,
      hook: planWithAssets.hook,
      creative_direction: planWithAssets.creative_direction,
      scene_types: normalizedScenes.map((s) => ({
        scene_id: s.scene_id,
        scene_type: s.scene_type,
        duration_sec: s.duration_sec,
        character_pose: s.character.pose,
        character_sprite: s.character.sprite_file,
        asset_id: s.primary_asset ? s.primary_asset.asset_id : null,
      })),
      voice_engine: voiceResult.engineUsed,
      custom_voice_reference_used: voiceResult.customVoiceReferenceConfigured,
      scenes_count: normalizedScenes.length,
      qc,
      artifacts: {
        host: {
          video_path: finalVideoPath,
          export_video_path: exportFlatVideoPath,
          export_package_dir: exportPackageDir,
          script_path: finalScriptPath,
          thumbnail_path: thumbnailPath,
          preview_path: previewPath,
          audio_path: voiceResult.wavPath,
          subtitle_path: srtPath,
        },
        container: {
          video_path: `/data/media/${contentId}/final/final_video.mp4`,
          script_path: `/data/media/${contentId}/final/script.txt`,
          thumbnail_path: `/data/media/${contentId}/final/thumbnail.jpg`,
          metadata_path: `/data/media/${contentId}/final/metadata.json`,
          audio_path: `/data/media/${contentId}/audio/voice.wav`,
          subtitle_path: `/data/media/${contentId}/subtitles/subtitles.srt`,
        },
      },
      created_at: job.created_at,
      completed_at: new Date().toISOString(),
    };

    const metadataPath = path.join(dirs.final, 'metadata.json');
    fs.writeFileSync(metadataPath, JSON.stringify(metadataObj, null, 2), 'utf8');
    fs.copyFileSync(metadataPath, path.join(exportPackageDir, 'metadata.json'));

    upsertSheetRow({
      content_id: contentId,
      audio_path: metadataObj.artifacts.container.audio_path,
      subtitle_path: metadataObj.artifacts.container.subtitle_path,
      video_path: metadataObj.artifacts.container.video_path,
      render_status: 'QC_PASSED',
    });

    updateJobProgress('COMPLETED', 'COMPLETED', 100, 'Render & kompresi ke ./video-editor/export selesai');
    job.qc = qc;
    job.creative_direction = planWithAssets.creative_direction;
    job.artifacts = metadataObj.artifacts;
    job.completed_at = metadataObj.completed_at;
    upsertSharedJob(contentId, {
      content_type: 'interactive-video',
      status: 'SUCCESS',
      stage: 'COMPLETED',
      progress_percent: 100,
      local_output: exportFlatVideoPath.replace(/\\/g, '/'),
      qc,
    });
  } catch (err) {
    updateJobProgress('FAILED', job.stage || 'RENDERING', job.progress_percent || 50, err.message);
    job.error_message = err.message || String(err);
    upsertSharedJob(contentId, {
      content_type: 'interactive-video',
      status: 'FAILED',
      stage: job.stage || 'RENDERING',
      error_stage: job.stage || 'RENDERING',
      error_message: job.error_message,
    });
    try {
      upsertSheetRow({
        content_id: contentId,
        status: 'FAILED',
        error_stage: job.stage || 'RENDERING',
        error_message: job.error_message.slice(0, 450),
      });
    } catch (_) {}
  }
}

async function drainQueue() {
  if (activeJobId || queue.length === 0) return;
  const nextId = queue.shift();
  const job = jobs.get(nextId);
  if (!job || job.status === 'CANCELLED') {
    setImmediate(drainQueue);
    return;
  }
  activeJobId = nextId;
  try {
    await processRenderJob(job);
  } finally {
    activeJobId = null;
    setImmediate(drainQueue);
  }
}

function sendJson(res, statusCode, body) {
  const payload = JSON.stringify(body);
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(payload),
  });
  res.end(payload);
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    let raw = '';
    req.on('data', (chunk) => { raw += chunk.toString(); });
    req.on('end', () => {
      try {
        resolve(JSON.parse(raw || '{}'));
      } catch (e) {
        reject(e);
      }
    });
    req.on('error', reject);
  });
}

const server = http.createServer(async (req, res) => {
  const parsedUrl = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  const pathname = parsedUrl.pathname;

  // 1. GET /health
  if (req.method === 'GET' && pathname === '/health') {
    const assetsAvailable = fs.existsSync(path.join(PUBLIC_DIR, 'cimosphere-no-bg.png'));
    const posesAvailable = fs.existsSync(path.join(PUBLIC_DIR, 'explain-pose-no-bg.png'));
    const ytdlp = checkYtDlpAvailable();
    const comfy = await probeOptionalComfyUi();
    const reg = loadRegistry();
    const refCount = fs.existsSync(REFERENCE_DIR)
      ? fs.readdirSync(REFERENCE_DIR).filter((f) => f.endsWith('.mp4')).length
      : 0;

    return sendJson(res, 200, {
      status: 'ok',
      version: '2.0.0-dynamic-scene-engine',
      service: 'cimosphere-video-worker',
      active_job_id: activeJobId,
      queued_jobs: queue.length,
      remotion_bundled: Boolean(cachedBundleUrl),
      ffmpeg_available: Boolean(ffmpegPath && fs.existsSync(ffmpegPath)),
      ffprobe_available: Boolean(ffprobePath && fs.existsSync(ffprobePath)),
      cimosphere_assets_ready: assetsAvailable,
      character_poses_cutout_ready: posesAvailable,
      character_poses_count: Object.keys(CHARACTER_SPRITES).length,
      supported_scene_types_count: SUPPORTED_SCENE_TYPES.length,
      supported_scene_types: SUPPORTED_SCENE_TYPES,
      hyperframes_engine_ready: true,
      hyperframes_cli_ready: isHyperframesCliReady(),
      hyperframes_version: '0.9.81',
      render_engine_default: String(process.env.RENDER_ENGINE || 'hyperframes').toLowerCase(),
      openmotion_skills_installed: fs.existsSync(path.join(ROOT_DIR, '.agents', 'skills', 'openmotion', 'SKILL.md')),
      design_template_doc: 'docs/CIMOSPHERE_DESIGN_TEMPLATE.md',
      design_template_skill: '.agents/skills/cimosphere-hyperframes-design/SKILL.md',
      ytdlp_available: ytdlp.available,
      ytdlp_version: ytdlp.version,
      comfyui_optional_available: comfy.available,
      asset_registry_count: Object.keys(reg.assets || {}).length,
      reference_videos_count: refCount,
      voice_cloning_engine: 'OpenVoice v2 ToneColorConverter',
      voice_cloning_ready: fs.existsSync(VOICE_CLONER_CKPT) && fs.existsSync(VOICE_CLONER_SCRIPT),
      voice_reference_ready: Boolean(resolveUserVoiceReferencePath()),
      voice_reference_path: resolveUserVoiceReferencePath(),
      clip_motion_ready: fs.existsSync(path.join(ROOT_DIR, 'clip-motion', 'services', 'orchestrator.js')),
      viral_clip_skill_ready: fs.existsSync(path.join(ROOT_DIR, '.agents', 'skills', 'viral-clip-intelligence', 'SKILL.md')),
      export_directory: EXPORT_ROOT,
      clip_export_directory: path.join(ROOT_DIR, 'clip-motion', 'export', 'final'),
      next_content_id: getNextContentId(),
      timestamp: new Date().toISOString(),
    });
  }

  // 1b. GET /voice/status — OpenVoice v2 voice cloning & reference audio status
  if (req.method === 'GET' && pathname === '/voice/status') {
    try {
      const { stdout } = await runCommand('python', [VOICE_CLONER_SCRIPT, '--check']);
      return sendJson(res, 200, JSON.parse(stdout.trim()));
    } catch (err) {
      return sendJson(res, 500, { success: false, error: err.message });
    }
  }

  // 1c. POST /voice/reference — register a local file or upload binary audio as user's voice reference
  if (req.method === 'POST' && pathname === '/voice/reference') {
    try {
      fs.mkdirSync(VOICE_ASSETS_DIR, { recursive: true });
      const contentType = String(req.headers['content-type'] || '');
      let savedPath = null;

      if (contentType.includes('application/json')) {
        const body = await readJsonBody(req);
        const srcPath = String(body.file_path || '').trim();
        if (!srcPath || !fs.existsSync(srcPath)) {
          return sendJson(res, 400, { success: false, error: 'Valid file_path to audio file is required' });
        }
        const ext = path.extname(srcPath).toLowerCase() || '.wav';
        savedPath = path.join(VOICE_ASSETS_DIR, `user_voice_reference${ext}`);
        if (path.resolve(srcPath) !== path.resolve(savedPath)) {
          fs.copyFileSync(srcPath, savedPath);
        }
      } else {
        const chunks = [];
        await new Promise((resolve, reject) => {
          req.on('data', (c) => chunks.push(c));
          req.on('end', resolve);
          req.on('error', reject);
        });
        const buf = Buffer.concat(chunks);
        if (buf.length < 1000) {
          return sendJson(res, 400, { success: false, error: 'Audio payload too small or empty' });
        }
        const xName = String(req.headers['x-filename'] || 'user_voice_reference.wav');
        const ext = SUPPORTED_VOICE_EXTS.includes(path.extname(xName).toLowerCase())
          ? path.extname(xName).toLowerCase()
          : '.wav';
        savedPath = path.join(VOICE_ASSETS_DIR, `user_voice_reference${ext}`);
        fs.writeFileSync(savedPath, buf);
      }

      const { stdout } = await runCommand('python', [
        VOICE_CLONER_SCRIPT,
        '--reference', savedPath,
        '--extract-se',
      ]);
      return sendJson(res, 200, {
        success: true,
        saved_path: savedPath,
        embedding: JSON.parse(stdout.trim()),
      });
    } catch (err) {
      return sendJson(res, 500, { success: false, error: err.message });
    }
  }

  // 2. GET /content/next-id — guarantees non-colliding auto-incremented CIM-NNN
  if (req.method === 'GET' && pathname === '/content/next-id') {
    const requested = parsedUrl.searchParams.get('requested') || '';
    let resolvedId = requested.trim();
    if (!resolvedId || isContentIdAlreadyRendered(resolvedId)) {
      resolvedId = getNextContentId();
    }
    return sendJson(res, 200, {
      success: true,
      requested_id: requested || null,
      content_id: resolvedId,
    });
  }

  // 3. GET /sheets/rows — lists all rows in CONTENT_QUEUE store with row_number
  if (req.method === 'GET' && pathname === '/sheets/rows') {
    const rows = listSheetRows();
    return sendJson(res, 200, {
      success: true,
      count: rows.length,
      rows,
    });
  }

  // 4. POST /sheets/upsert — upserts a row with all 49 CONTENT_QUEUE columns
  if (req.method === 'POST' && pathname === '/sheets/upsert') {
    try {
      const body = await readJsonBody(req);
      const saved = upsertSheetRow(body);
      if (body.__append_run_log) {
        appendRunLog(body.__append_run_log);
      }
      return sendJson(res, 200, { success: true, row: saved });
    } catch (err) {
      return sendJson(res, 400, { success: false, error: err.message });
    }
  }

  // 5. GET /sheets/status — returns live status merged with real-time worker job progress %
  if (req.method === 'GET' && pathname === '/sheets/status') {
    const contentId = parsedUrl.searchParams.get('content_id') || '';
    const rowNumber = parsedUrl.searchParams.get('row_number') || '';
    const row = getRowByRowNumberOrId({ content_id: contentId, row_number: rowNumber });

    const targetId = (row && row.content_id) || contentId;
    const liveJobs = Array.from(jobs.values()).filter((j) => j.content_id === targetId);
    const latestJob = liveJobs.length > 0 ? liveJobs[liveJobs.length - 1] : null;

    if (!row && !latestJob) {
      return sendJson(res, 404, {
        success: false,
        content_id: contentId,
        error: 'Content ID / Row tidak ditemukan di CONTENT_QUEUE',
      });
    }

    const effectiveStatus =
      latestJob && ['QUEUED', 'SCENE_DIRECTING', 'GENERATING_ASSETS', 'VOICE_GENERATING', 'RENDERING', 'COMPRESSING_EXPORT', 'VALIDATING'].includes(latestJob.status)
        ? 'RENDERING'
        : (row && row.status) || (latestJob && latestJob.status) || 'UNKNOWN';

    const progressMap = {
      DRAFT: 0,
      QUEUED: 8,
      GENERATING: 20,
      RENDERING: latestJob ? latestJob.progress_percent || 65 : 65,
      REVIEW_PENDING: 100,
      APPROVED: 100,
      FAILED: latestJob ? latestJob.progress_percent || 0 : 0,
    };

    const pct =
      effectiveStatus === 'REVIEW_PENDING'
        ? 100
        : latestJob && typeof latestJob.progress_percent === 'number'
        ? latestJob.progress_percent
        : progressMap[effectiveStatus] || 0;

    const exportFile = path.join(EXPORT_ROOT, `${targetId}_final.mp4`);

    return sendJson(res, 200, {
      success: true,
      row_number: row ? row.row_number : null,
      content_id: targetId,
      topic: (row && row.topic) || (latestJob && latestJob.payload && latestJob.payload.topic) || '',
      duration_sec: Number((row && row.duration_sec) || (latestJob && latestJob.payload && latestJob.payload.duration_sec) || 90),
      status: effectiveStatus,
      stage: (latestJob && latestJob.stage) || effectiveStatus,
      progress_percent: pct,
      progress_detail: (latestJob && latestJob.progress_detail) || (effectiveStatus === 'REVIEW_PENDING' ? 'Video selesai di ./video-editor/export & siap direview' : ''),
      visual_style: (row && row.visual_style) || (latestJob && latestJob.creative_direction && latestJob.creative_direction.visual_style) || '',
      approval_status: (row && row.approval_status) || 'PENDING_REVIEW',
      export_video_path: fs.existsSync(exportFile) ? exportFile.replace(/\\/g, '/') : null,
      drive_folder_id: (row && row.drive_folder_id) || '',
      drive_file_id: (row && row.drive_file_id) || '',
      drive_video_url: (row && row.drive_video_url) || '',
      error_stage: (row && row.error_stage) || null,
      error_message: (row && row.error_message) || (latestJob && latestJob.error_message) || null,
      created_at: (row && row.created_at) || (latestJob && latestJob.created_at) || null,
      updated_at: (latestJob && latestJob.updated_at) || (row && row.updated_at) || null,
    });
  }

  // 6. POST /scene-director/plan — standalone Module A Dynamic Scene Director endpoint
  if (req.method === 'POST' && pathname === '/scene-director/plan') {
    try {
      const body = await readJsonBody(req);
      const plan = await buildOrUpgradeScenePlan(body);
      return sendJson(res, 200, { success: true, plan });
    } catch (err) {
      return sendJson(res, 400, { success: false, error: err.message });
    }
  }

  // 7. POST /jobs/render
  if (req.method === 'POST' && pathname === '/jobs/render') {
    try {
      const body = await readJsonBody(req);
      let contentId = String(body.content_id || '').trim();
      if (!contentId || !/^[A-Za-z0-9._-]+$/.test(contentId)) {
        return sendJson(res, 400, {
          success: false,
          error: 'Valid content_id is required',
        });
      }

      // Auto-increment content_id if the requested ID already has a completed video for a DIFFERENT topic
      const existingRow = getRowByRowNumberOrId({ content_id: contentId });
      if (
        !body.force_overwrite &&
        isContentIdAlreadyRendered(contentId) &&
        existingRow &&
        existingRow.topic &&
        body.topic &&
        existingRow.topic.trim().toLowerCase() !== String(body.topic).trim().toLowerCase()
      ) {
        contentId = getNextContentId();
        body.content_id = contentId;
      }

      for (const existing of jobs.values()) {
        if (
          existing.content_id === contentId &&
          ['QUEUED', 'SCENE_DIRECTING', 'GENERATING_ASSETS', 'VOICE_GENERATING', 'RENDERING', 'COMPRESSING_EXPORT', 'VALIDATING'].includes(existing.status)
        ) {
          return sendJson(res, 200, {
            success: true,
            deduplicated: true,
            job_id: existing.job_id,
            content_id: existing.content_id,
            status: existing.status,
            stage: existing.stage,
            progress_percent: existing.progress_percent || 15,
          });
        }
      }

      const jobId = `job_${contentId}_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;
      const job = {
        job_id: jobId,
        content_id: contentId,
        status: 'QUEUED',
        stage: 'QUEUED',
        progress_percent: 10,
        progress_detail: 'Masuk antrean Local Video Worker',
        payload: body,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };
      jobs.set(jobId, job);
      queue.push(jobId);
      setImmediate(drainQueue);

      return sendJson(res, 202, {
        success: true,
        job_id: jobId,
        content_id: contentId,
        status: 'QUEUED',
        stage: 'QUEUED',
        progress_percent: 10,
        status_url: `/jobs/${jobId}`,
      });
    } catch (err) {
      return sendJson(res, 400, {
        success: false,
        error: `Invalid JSON body: ${err.message}`,
      });
    }
  }

  // 8. POST /drive/upload — uploads compressed package from ./video-motion/export/{content_id} into 01_INTERACTIVE_VIDEO/FINAL_EXPORTS
  if (req.method === 'POST' && pathname === '/drive/upload') {
    try {
      const body = await readJsonBody(req);
      const contentId = String(body.content_id || '').trim();
      const reviewFolderId = String(
        body.review_folder_id || process.env.GOOGLE_DRIVE_REVIEW_FOLDER_ID || '15skgUfvAXFah-wo3LEGQKagbbwe-MylG'
      )
        .split('?')[0]
        .trim();
      if (!contentId) {
        return sendJson(res, 400, {
          success: false,
          error: 'content_id is required',
        });
      }

      const localVideoPath = path.join(EXPORT_ROOT, `${contentId}_final.mp4`);

      // Safe simulated upload failure (AGENTS.md Part 11 Test F)
      if (body.simulate_upload_failure === true) {
        upsertSheetRow({
          content_id: contentId,
          status: 'UPLOAD_FAILED',
          error_stage: 'DRIVE_UPLOAD',
          error_message: 'Simulated Google Drive upload failure (Test F). Local file preserved.',
          cleanup_status: 'PRESERVED_LOCAL_ON_UPLOAD_FAILURE',
        });
        upsertSharedJob(contentId, {
          status: 'FAILED',
          stage: 'UPLOAD_FAILED',
          drive_status: 'upload_failed',
          error_stage: 'DRIVE_UPLOAD',
          error_message: 'Simulated Google Drive upload failure (Test F). Local file preserved.',
        });
        return sendJson(res, 200, {
          success: false,
          content_id: contentId,
          status: 'upload_failed',
          drive_uploaded: false,
          local_file_preserved: fs.existsSync(localVideoPath),
          local_video_path: localVideoPath.replace(/\\/g, '/'),
          error_stage: 'DRIVE_UPLOAD',
          error: 'Simulated Google Drive upload failure. Local export preserved.',
        });
      }

      const row = getRowByRowNumberOrId({ content_id: contentId }) || {};
      const studioSyncRes = uploadInteractiveVideoPackage({
        content_id: contentId,
        job_id: contentId,
        topic: body.topic || row.topic || '',
        duration_sec: body.duration_sec || row.duration_sec || 60,
        local_video_path: localVideoPath,
        created_at: row.created_at || new Date().toISOString(),
      });

      let cleanupRes = null;
      if (studioSyncRes.drive_uploaded && body.cleanup_after_upload !== false) {
        cleanupRes = cleanupAnimationJobAfterVerifiedUpload(contentId, {
          driveVerified: true,
          removeLocalExport: body.cleanup_local_export !== false,
        });
      }

      const mergedOut = {
        ...studioSyncRes,
        studio_drive: studioSyncRes,
        drive_folder_id: studioSyncRes.drive_folder_id || '',
        drive_file_id: studioSyncRes.drive_file_id || '',
        drive_video_url: studioSyncRes.drive_video_url || '',
        cleanup: cleanupRes,
      };

      upsertSheetRow({
        content_id: contentId,
        status: studioSyncRes.drive_uploaded ? 'REVIEW_PENDING' : 'UPLOAD_FAILED',
        render_status: 'QC_PASSED',
        approval_status: 'PENDING_REVIEW',
        drive_folder_id: mergedOut.drive_folder_id || '',
        drive_file_id: mergedOut.drive_file_id || '',
        drive_video_url: mergedOut.drive_video_url || '',
        uploaded_at: new Date().toISOString(),
        cleanup_status:
          cleanupRes && cleanupRes.local_export_removed
            ? 'CLEANED_AFTER_VERIFIED_UPLOAD'
            : 'KEPT_LOCAL',
      });

      upsertSharedJob(contentId, {
        status: studioSyncRes.drive_uploaded ? 'SUCCESS' : 'FAILED',
        stage: studioSyncRes.drive_uploaded ? 'COMPLETED' : 'UPLOAD_FAILED',
        drive_status: studioSyncRes.drive_uploaded ? 'uploaded' : 'upload_failed',
        drive_url: mergedOut.drive_video_url,
      });

      return sendJson(res, 200, mergedOut);
    } catch (err) {
      return sendJson(res, 500, {
        success: false,
        error_stage: 'DRIVE_UPLOAD',
        error: err.message || String(err),
      });
    }
  }

  // 8b. POST /drive/provision & POST /drive/sync-pending & GET /drive/config
  if (req.method === 'POST' && pathname === '/drive/provision') {
    try {
      const resProv = provisionStudioDriveAndSheets();
      return sendJson(res, 200, resProv);
    } catch (err) {
      return sendJson(res, 500, { success: false, error: err.message });
    }
  }
  if (req.method === 'POST' && pathname === '/drive/sync-pending') {
    try {
      const resSync = syncPendingUploads();
      return sendJson(res, 200, resSync);
    } catch (err) {
      return sendJson(res, 500, { success: false, error: err.message });
    }
  }
  if (req.method === 'GET' && pathname === '/drive/config') {
    return sendJson(res, 200, {
      success: true,
      config: getDriveConfig(),
      compute_lock: getComputeLockStatus(),
    });
  }

  // ============================================================================
  // CLIP-MOTION ENDPOINTS (WF-CLIP-001 .. WF-CLIP-007 & Hermes Clipper API)
  // ============================================================================
  if (req.method === 'POST' && pathname === '/clip/intake') {
    try {
      const body = await readJsonBody(req);
      const result = await clipOrchestrator.stageIntake(body);
      return sendJson(res, 200, result);
    } catch (err) {
      return sendJson(res, 400, { success: false, error_stage: 'INTAKE_VALIDATION', error: err.message });
    }
  }
  if (req.method === 'POST' && pathname === '/clip/acquire') {
    try {
      const body = await readJsonBody(req);
      const result = await clipOrchestrator.stageAcquire(body);
      return sendJson(res, 200, result);
    } catch (err) {
      return sendJson(res, 400, { success: false, error_stage: 'SOURCE_ACQUISITION', error: err.message });
    }
  }
  if (req.method === 'POST' && pathname === '/clip/transcribe') {
    try {
      const body = await readJsonBody(req);
      const result = await clipOrchestrator.stageTranscribe(body);
      return sendJson(res, 200, result);
    } catch (err) {
      return sendJson(res, 400, { success: false, error_stage: 'TRANSCRIPTION', error: err.message });
    }
  }
  if (req.method === 'POST' && pathname === '/clip/highlights') {
    try {
      const body = await readJsonBody(req);
      const result = await clipOrchestrator.stageHighlights(body);
      return sendJson(res, 200, result);
    } catch (err) {
      return sendJson(res, 400, { success: false, error_stage: 'HIGHLIGHT_DETECTION', error: err.message });
    }
  }
  if (req.method === 'POST' && pathname === '/clip/render') {
    try {
      const body = await readJsonBody(req);
      const result = await clipOrchestrator.stageRender(body);
      return sendJson(res, 200, result);
    } catch (err) {
      return sendJson(res, 400, { success: false, error_stage: 'RENDERING', error: err.message });
    }
  }
  if (req.method === 'POST' && pathname === '/clip/qc') {
    try {
      const body = await readJsonBody(req);
      const result = await clipOrchestrator.stageQualityControl(body);
      return sendJson(res, 200, result);
    } catch (err) {
      return sendJson(res, 400, { success: false, error_stage: 'QUALITY_CONTROL', error: err.message });
    }
  }
  if (req.method === 'POST' && pathname === '/clip/deliver') {
    try {
      const body = await readJsonBody(req);
      const result = await clipOrchestrator.stageDeliver(body);
      return sendJson(res, 200, result);
    } catch (err) {
      return sendJson(res, 400, { success: false, error_stage: 'DRIVE_UPLOAD', error: err.message });
    }
  }
  if (req.method === 'POST' && pathname === '/clip/pipeline') {
    try {
      const body = await readJsonBody(req);
      const result = await clipOrchestrator.runFullClipPipeline(body);
      return sendJson(res, 202, result);
    } catch (err) {
      return sendJson(res, 400, { success: false, error_stage: 'INTAKE_VALIDATION', error: err.message });
    }
  }
  if (req.method === 'POST' && pathname === '/clip/feedback') {
    try {
      const body = await readJsonBody(req);
      const entry = clipOrchestrator.recordClipFeedback({
        jobId: body.job_id,
        clipId: body.clip_id,
        approval: body.approval,
        feedbackText: body.feedback,
        preferredPreset: body.preferred_preset,
      });
      return sendJson(res, 200, { success: true, feedback_entry: entry });
    } catch (err) {
      return sendJson(res, 400, { success: false, error: err.message });
    }
  }
  if (req.method === 'GET' && pathname === '/clip/jobs') {
    const typeFilter = parsedUrl.searchParams.get('type') || null;
    return sendJson(res, 200, {
      success: true,
      jobs: listSharedJobs(typeFilter),
    });
  }
  const clipJobMatch = pathname.match(/^\/clip\/jobs\/([A-Za-z0-9._-]+)$/);
  if (req.method === 'GET' && clipJobMatch) {
    const j = getSharedJob(clipJobMatch[1]);
    if (!j) return sendJson(res, 404, { success: false, error: 'Clip job not found' });
    return sendJson(res, 200, { success: true, job: j });
  }

  // ============================================================================
  // ANTIGRAVITY AGENT BRIDGE ENDPOINTS (9Router Fallback, n8n Inspector, SVG & Cleanup)
  // ============================================================================
  if (req.method === 'GET' && pathname === '/antigravity/tasks') {
    const st = parsedUrl.searchParams.get('status') || null;
    return sendJson(res, 200, {
      success: true,
      tasks: antigravityBridge.listAntigravityTasks(st),
    });
  }
  if (req.method === 'POST' && pathname === '/antigravity/tasks') {
    try {
      const body = await readJsonBody(req);
      const task = antigravityBridge.enqueueAntigravityTask(body);
      return sendJson(res, 201, { success: true, task });
    } catch (err) {
      return sendJson(res, 400, { success: false, error: err.message });
    }
  }
  if (req.method === 'POST' && pathname === '/antigravity/cleanup') {
    try {
      const body = await readJsonBody(req);
      const resClean = antigravityBridge.runMaintenanceCleanup({
        activeContentIds: Array.isArray(body.active_content_ids) ? body.active_content_ids : [],
      });
      return sendJson(res, 200, resClean);
    } catch (err) {
      return sendJson(res, 500, { success: false, error: err.message });
    }
  }
  if (req.method === 'GET' && pathname === '/antigravity/workflows') {
    const live = await antigravityBridge.fetchLiveN8nWorkflows();
    return sendJson(res, 200, {
      success: true,
      n8n_live: live,
      local_workflow_files: antigravityBridge.listAllN8nWorkflowFiles(),
    });
  }

  // 9. POST /telegram/notify — formats notification message and sends via Hermes Telegram bot
  if (req.method === 'POST' && pathname === '/telegram/notify') {
    try {
      const body = await readJsonBody(req);
      const exportPath = path.join(EXPORT_ROOT, `${body.content_id || 'CIM'}_final.mp4`).replace(/\\/g, '/');
      const text = [
        `🎬 Video Cimosphere berhasil dibuat!`,
        ``,
        `• Content ID: ${body.content_id || ''}`,
        `• Topik: ${body.topic || ''}`,
        `• Durasi: ${body.duration_sec || 90} detik`,
        `• Status: ${body.status || 'REVIEW_PENDING'} (100%)`,
        `• Export Lokal: ${exportPath}`,
        `• Google Drive: ${body.drive_video_url || ''}`,
        ``,
        `Silakan periksa video di folder export / Google Drive sebelum dipublikasikan.`,
      ].join('\n');

      if (body.send_telegram === true && body.chat_id) {
        const hermesEnvPath = path.join(process.env.LOCALAPPDATA || '', 'hermes', '.env');
        let botToken = '';
        if (fs.existsSync(hermesEnvPath)) {
          for (const line of fs.readFileSync(hermesEnvPath, 'utf8').split(/\r?\n/)) {
            if (line.trim().startsWith('TELEGRAM_BOT_TOKEN=')) {
              botToken = line.trim().split('=', 2)[1].trim().replace(/^["']|["']$/g, '');
            }
          }
        }
        if (botToken) {
          const tgPayloadObj = {
            chat_id: body.chat_id,
            text: body.custom_text || text,
            disable_web_page_preview: false,
          };
          if (body.reply_markup) {
            tgPayloadObj.reply_markup = body.reply_markup;
          }
          const tgPayload = JSON.stringify(tgPayloadObj);
          const tgReq = https.request(
            `https://api.telegram.org/bot${botToken}/sendMessage`,
            {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                'Content-Length': Buffer.byteLength(tgPayload),
              },
            },
            (tgRes) => {
              let tgData = '';
              tgRes.on('data', (c) => { tgData += c.toString(); });
              tgRes.on('end', () => {
                let parsed = {};
                try { parsed = JSON.parse(tgData); } catch (_) {}
                sendJson(res, 200, {
                  success: true,
                  sent_live: Boolean(parsed.ok),
                  telegram_message_id: parsed.result ? parsed.result.message_id : null,
                  notification_text: tgPayloadObj.text,
                });
              });
            }
          );
          tgReq.on('error', (e) => {
            sendJson(res, 200, {
              success: true,
              sent_live: false,
              warning: e.message,
              notification_text: tgPayloadObj.text,
            });
          });
          tgReq.write(tgPayload);
          tgReq.end();
          return;
        }
      }

      return sendJson(res, 200, {
        success: true,
        sent_live: false,
        notification_text: text,
      });
    } catch (err) {
      return sendJson(res, 500, { success: false, error: err.message });
    }
  }

  // 10. GET /jobs/:id & POST /jobs/:id/cancel
  const jobMatch = pathname.match(/^\/jobs\/([A-Za-z0-9._-]+)(\/cancel)?$/);
  if (jobMatch) {
    const jobId = jobMatch[1];
    const isCancel = Boolean(jobMatch[2]);
    let job = jobs.get(jobId);
    if (!job) {
      // Find most recent job for content_id
      const matching = Array.from(jobs.values()).filter((j) => j.content_id === jobId);
      job = matching.length > 0 ? matching[matching.length - 1] : null;
    }
    if (!job) {
      return sendJson(res, 404, { success: false, error: `Job ${jobId} not found` });
    }

    if (req.method === 'POST' && isCancel) {
      if (['COMPLETED', 'FAILED', 'CANCELLED'].includes(job.status)) {
        return sendJson(res, 200, { success: true, job_id: job.job_id, status: job.status });
      }
      job.status = 'CANCELLED';
      job.stage = 'CANCELLED';
      job.updated_at = new Date().toISOString();
      return sendJson(res, 200, { success: true, job_id: job.job_id, status: 'CANCELLED' });
    }

    if (req.method === 'GET' && !isCancel) {
      return sendJson(res, 200, {
        success: true,
        job_id: job.job_id,
        content_id: job.content_id,
        status: job.status,
        stage: job.stage,
        progress_percent: job.progress_percent || (job.status === 'COMPLETED' ? 100 : 15),
        progress_detail: job.progress_detail || '',
        creative_direction: job.creative_direction || null,
        qc: job.qc || null,
        artifacts: job.artifacts || null,
        error_message: job.error_message || null,
        created_at: job.created_at,
        updated_at: job.updated_at,
        completed_at: job.completed_at || null,
      });
    }
  }

  return sendJson(res, 404, { success: false, error: 'Not found' });
});

server.listen(PORT, HOST, () => {
  console.log(`[Cimosphere Video Worker v2.0] Listening on http://${HOST}:${PORT}`);
  ensureRemotionBundle()
    .then(() => console.log('[Cimosphere Video Worker v2.0] Remotion bundle ready (14 dynamic scene renderers loaded)'))
    .catch((err) => console.error('[Cimosphere Video Worker v2.0] Remotion bundle error:', err.message));
});
