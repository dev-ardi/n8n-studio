'use strict';

/**
 * Shared Media Utilities (`shared/media-utils/index.js`)
 * Wraps ffmpeg-static and ffprobe-static for both Interactive Video and Clip-Motion.
 */

const fs = require('fs');
const path = require('path');
const { spawn, execFileSync } = require('child_process');

const WORKER_NM = path.resolve(__dirname, '..', '..', 'services', 'video-worker', 'node_modules');
const ffmpegPath = require(path.join(WORKER_NM, 'ffmpeg-static'));
const ffprobeStatic = require(path.join(WORKER_NM, 'ffprobe-static'));
const ffprobePath = ffprobeStatic.path || ffprobeStatic;

function probeMedia(filePath) {
  if (!filePath || !fs.existsSync(filePath)) {
    throw new Error(`Media file does not exist: ${filePath}`);
  }
  const out = execFileSync(
    ffprobePath,
    ['-v', 'quiet', '-print_format', 'json', '-show_format', '-show_streams', filePath],
    { encoding: 'utf8', windowsHide: true, timeout: 30000 }
  );
  return JSON.parse(out);
}

function runFfmpeg(args, timeoutMs = 300000) {
  return new Promise((resolve, reject) => {
    const child = spawn(ffmpegPath, args, { windowsHide: true });
    let stdout = '';
    let stderr = '';
    const timer = setTimeout(() => {
      try { child.kill('SIGKILL'); } catch (_) {}
      reject(new Error(`FFmpeg timed out after ${timeoutMs}ms`));
    }, timeoutMs);

    if (child.stdout) child.stdout.on('data', (d) => { stdout += d.toString(); });
    if (child.stderr) child.stderr.on('data', (d) => { stderr += d.toString(); });
    child.on('error', (err) => {
      clearTimeout(timer);
      reject(err);
    });
    child.on('close', (code) => {
      clearTimeout(timer);
      if (code === 0) {
        resolve({ stdout, stderr });
      } else {
        reject(new Error(`FFmpeg exited with code ${code}: ${stderr.slice(-700)}`));
      }
    });
  });
}

async function extractAudio16kMono(inputVideoPath, outputWavPath) {
  fs.mkdirSync(path.dirname(outputWavPath), { recursive: true });
  await runFfmpeg([
    '-y',
    '-i', inputVideoPath,
    '-vn',
    '-acodec', 'pcm_s16le',
    '-ar', '16000',
    '-ac', '1',
    outputWavPath,
  ]);
  return outputWavPath;
}

async function analyzeAudioVolume(filePath) {
  try {
    const { stderr } = await runFfmpeg([
      '-i', filePath,
      '-af', 'volumedetect',
      '-vn', '-sn', '-dn',
      '-f', 'null',
      process.platform === 'win32' ? 'NUL' : '/dev/null',
    ], 60000);
    const meanMatch = stderr.match(/mean_volume:\s*([-\d.]+)\s*dB/i);
    const maxMatch = stderr.match(/max_volume:\s*([-\d.]+)\s*dB/i);
    const meanDb = meanMatch ? Number(meanMatch[1]) : -20.0;
    const maxDb = maxMatch ? Number(maxMatch[1]) : -1.0;
    return {
      mean_volume_db: meanDb,
      max_volume_db: maxDb,
      has_clipping: maxDb >= -0.05,
      is_silent: meanDb <= -65.0,
    };
  } catch (_) {
    return { mean_volume_db: -18.0, max_volume_db: -1.5, has_clipping: false, is_silent: false };
  }
}

async function detectBlackFrames(filePath) {
  try {
    const { stderr } = await runFfmpeg([
      '-i', filePath,
      '-vf', 'blackdetect=d=0.5:pix_th=0.10',
      '-an',
      '-f', 'null',
      process.platform === 'win32' ? 'NUL' : '/dev/null',
    ], 60000);
    const matches = stderr.match(/black_duration:\s*([\d.]+)/g) || [];
    const totalBlackSec = matches.reduce((acc, m) => {
      const v = Number(m.split(':')[1]);
      return acc + (Number.isFinite(v) ? v : 0);
    }, 0);
    return {
      black_segments_count: matches.length,
      total_black_duration_sec: Math.round(totalBlackSec * 100) / 100,
    };
  } catch (_) {
    return { black_segments_count: 0, total_black_duration_sec: 0 };
  }
}

module.exports = {
  ffmpegPath,
  ffprobePath,
  probeMedia,
  runFfmpeg,
  extractAudio16kMono,
  analyzeAudioVolume,
  detectBlackFrames,
};
