#!/usr/bin/env node
'use strict';

/**
 * CLI Script: `clip-motion/scripts/download-source.js`
 * Usage: node clip-motion/scripts/download-source.js --job-id CLIP-001 --url <URL_OR_PATH>
 */

const { acquireSource } = require('../services/source-acquisition');

function parseArgs(argv) {
  const args = {};
  for (let i = 2; i < argv.length; i++) {
    if (argv[i] === '--job-id' && argv[i + 1]) args.jobId = argv[++i];
    else if (argv[i] === '--url' && argv[i + 1]) args.sourceUrl = argv[++i];
    else if (argv[i] === '--force') args.forceDownload = true;
  }
  return args;
}

(async () => {
  const args = parseArgs(process.argv);
  if (!args.jobId || !args.sourceUrl) {
    console.error(JSON.stringify({ success: false, error: 'Usage: download-source.js --job-id <ID> --url <URL_OR_PATH>' }));
    process.exit(1);
  }
  try {
    const meta = await acquireSource(args);
    console.log(JSON.stringify({ success: true, metadata: meta }, null, 2));
  } catch (err) {
    console.error(JSON.stringify({ success: false, error_stage: 'SOURCE_ACQUISITION', error: err.message }));
    process.exit(1);
  }
})();
