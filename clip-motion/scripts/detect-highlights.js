#!/usr/bin/env node
'use strict';

/**
 * CLI Script: `clip-motion/scripts/detect-highlights.js`
 * Usage: node clip-motion/scripts/detect-highlights.js --job-id CLIP-001 [--max-clips 3] [--preset auto]
 */

const { detectHighlights } = require('../services/highlight-detection');

function parseArgs(argv) {
  const args = { maxClips: 3, forcedPreset: 'auto' };
  for (let i = 2; i < argv.length; i++) {
    if (argv[i] === '--job-id' && argv[i + 1]) args.jobId = argv[++i];
    else if (argv[i] === '--max-clips' && argv[i + 1]) args.maxClips = Number(argv[++i]);
    else if (argv[i] === '--preset' && argv[i + 1]) args.forcedPreset = argv[++i];
  }
  return args;
}

(async () => {
  const args = parseArgs(process.argv);
  if (!args.jobId) {
    console.error(JSON.stringify({ success: false, error: 'Usage: detect-highlights.js --job-id <ID>' }));
    process.exit(1);
  }
  try {
    const res = await detectHighlights(args);
    console.log(JSON.stringify({ success: true, ...res }, null, 2));
  } catch (err) {
    console.error(JSON.stringify({ success: false, error_stage: 'HIGHLIGHT_DETECTION', error: err.message }));
    process.exit(1);
  }
})();
