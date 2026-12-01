'use strict';

/**
 * Clip-Motion Transcription & Multimodal Video Analysis Service (`clip-motion/services/transcription/index.js`)
 * Extracts 16kHz mono WAV and runs `clip-motion/scripts/transcribe.py` asynchronously (non-blocking)
 * with generous timeout for long podcasts (up to 30 min) and graceful error diagnostics.
 */

const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');
const { extractAudio16kMono, probeMedia } = require('../../../shared/media-utils');

const ROOT_DIR = path.resolve(__dirname, '..', '..', '..');
const CLIP_ROOT = path.join(ROOT_DIR, 'clip-motion');
const TRANSCRIBE_PY = path.join(CLIP_ROOT, 'scripts', 'transcribe.py');

function getPythonBinary() {
  const py311 = path.join(process.env.LOCALAPPDATA || '', 'Programs', 'Python', 'Python311', 'python.exe');
  if (fs.existsSync(py311)) return py311;
  return 'python';
}

function runPythonAsync(pyBin, args, timeoutMs = 1800000) {
  return new Promise((resolve, reject) => {
    const child = spawn(pyBin, args, { windowsHide: true });
    let stdout = '';
    let stderr = '';
    const timer = setTimeout(() => {
      try { child.kill('SIGKILL'); } catch (_) {}
      reject(new Error(`TRANSCRIPTION: transcribe.py timed out after ${Math.round(timeoutMs / 1000)}s`));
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
        reject(new Error(`TRANSCRIPTION: transcribe.py exited with code ${code}: ${(stderr || stdout).slice(-600)}`));
      }
    });
  });
}

async function transcribeAndAnalyzeVideo({ jobId, videoPath, language = '' }) {
  if (!videoPath || !fs.existsSync(videoPath)) {
    throw new Error(`TRANSCRIPTION: Video file not found: ${videoPath}`);
  }

  const probe = probeMedia(videoPath);
  const hasAudio = (probe.streams || []).some((s) => s.codec_type === 'audio');
  if (!hasAudio) {
    throw new Error(`TRANSCRIPTION: Source video has no audio stream (${path.basename(videoPath)}). Ensure yt-dlp merged both video and audio streams.`);
  }

  const audioDir = path.join(CLIP_ROOT, 'workspace', 'audio', jobId);
  fs.mkdirSync(audioDir, { recursive: true });
  const wavPath = path.join(audioDir, 'audio_16k.wav');

  await extractAudio16kMono(videoPath, wavPath);

  const args = [
    TRANSCRIBE_PY,
    '--job-id', jobId,
    '--audio', wavPath,
    '--video', videoPath,
  ];
  if (language) {
    args.push('--language', language);
  }

  const { stdout } = await runPythonAsync(getPythonBinary(), args, 1800000);

  const jsonLine = stdout
    .trim()
    .split(/\r?\n/)
    .reverse()
    .find((l) => l.trim().startsWith('{') && l.trim().endsWith('}'));
  const parsed = JSON.parse(jsonLine || stdout.trim());
  if (!parsed.success) {
    throw new Error(`TRANSCRIPTION: ${parsed.error || 'Whisper transcription failed'}`);
  }
  return parsed;
}

module.exports = {
  transcribeAndAnalyzeVideo,
};
