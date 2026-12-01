'use strict';

/**
 * Clip-Motion Video Analysis Service (`clip-motion/services/video-analysis/index.js`)
 * Reads and summarizes the multimodal analysis generated during transcription (audio energy peaks,
 * speaker emotion distribution, visual scene cut density) for Highlight Detection.
 */

const fs = require('fs');
const path = require('path');

const ROOT_DIR = path.resolve(__dirname, '..', '..', '..');
const CLIP_ROOT = path.join(ROOT_DIR, 'clip-motion');

function loadVideoAnalysis(jobId) {
  const analPath = path.join(CLIP_ROOT, 'workspace', 'analysis', jobId, 'video_analysis.json');
  const transPath = path.join(CLIP_ROOT, 'workspace', 'transcripts', jobId, 'transcript.json');
  const analysis = fs.existsSync(analPath) ? JSON.parse(fs.readFileSync(analPath, 'utf8')) : {};
  const transcript = fs.existsSync(transPath) ? JSON.parse(fs.readFileSync(transPath, 'utf8')) : {};
  return { analysis, transcript };
}

module.exports = {
  loadVideoAnalysis,
};
