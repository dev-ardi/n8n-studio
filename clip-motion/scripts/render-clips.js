#!/usr/bin/env node
'use strict';

/**
 * CLI Script: `clip-motion/scripts/render-clips.js`
 * Usage: node clip-motion/scripts/render-clips.js --job-id CLIP-001 [--preset auto]
 */

const fs = require('fs');
const path = require('path');
const { renderSelectedClips } = require('../services/clip-renderer');

const ROOT_DIR = path.resolve(__dirname, '..', '..');
const CLIP_ROOT = path.join(ROOT_DIR, 'clip-motion');

function parseArgs(argv) {
  const args = { forcedPreset: 'auto' };
  for (let i = 2; i < argv.length; i++) {
    if (argv[i] === '--job-id' && argv[i + 1]) args.jobId = argv[++i];
    else if (argv[i] === '--preset' && argv[i + 1]) args.forcedPreset = argv[++i];
  }
  return args;
}

(async () => {
  const args = parseArgs(process.argv);
  if (!args.jobId) {
    console.error(JSON.stringify({ success: false, error: 'Usage: render-clips.js --job-id <ID>' }));
    process.exit(1);
  }
  try {
    const srcMeta = JSON.parse(fs.readFileSync(path.join(CLIP_ROOT, 'workspace', 'sources', args.jobId, 'source_metadata.json'), 'utf8'));
    const hlRes = JSON.parse(fs.readFileSync(path.join(CLIP_ROOT, 'workspace', 'candidates', args.jobId, 'highlights.json'), 'utf8'));
    const transObj = JSON.parse(fs.readFileSync(path.join(CLIP_ROOT, 'workspace', 'transcripts', args.jobId, 'transcript.json'), 'utf8'));
    const rendered = await renderSelectedClips({
      jobId: args.jobId,
      sourceMetadata: srcMeta,
      highlightsResult: hlRes,
      transcriptObj: transObj,
      forcedPreset: args.forcedPreset,
    });
    console.log(JSON.stringify({ success: true, ...rendered }, null, 2));
  } catch (err) {
    console.error(JSON.stringify({ success: false, error_stage: 'RENDERING', error: err.message }));
    process.exit(1);
  }
})();
