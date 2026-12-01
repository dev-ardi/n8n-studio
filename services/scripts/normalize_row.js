'use strict';
/*
 * normalize_row.js v1 — kanonik untuk Code node "[INPUT] Normalize Row"
 * Acuan: n8n_content_automation_studio.md §13 STEP2 + AGENTS.md §10/§39.
 * Memakai crypto dari Node (tersedia di n8n Code node & CLI).
 *
 * Code node n8n meniru fungsi ini (lihat template workflow). Versi
 * kanonik ini dipakai untuk Level-1 test dan debugging via CLI:
 *   node normalize_row.js < row.json
 */

const crypto = require('crypto');

const ALLOWED_STATUSES = ['DRAFT', 'READY', 'PROCESSING', 'INPUT_VALIDATED', 'PLANNED', 'SCRIPTED', 'TTS_DONE', 'VISUAL_DONE', 'SUBTITLE_DONE', 'RENDERED', 'QC_PASSED', 'PUBLISHING', 'PARTIAL', 'DONE', 'ERROR'];

function toBool(v) {
  if (typeof v === 'boolean') return v;
  return String(v).trim().toUpperCase() === 'TRUE';
}

function normalizeRow(row) {
  const contentId = String(row.content_id || '').trim();
  if (!contentId) {
    throw new Error('content_id wajib diisi');
  }
  if (!/^[A-Za-z0-9._-]+$/.test(contentId)) {
    throw new Error(`content_id mengandung karakter tidak aman: ${contentId}`);
  }

  const status = String(row.status || 'DRAFT').trim().toUpperCase();
  if (!ALLOWED_STATUSES.includes(status)) {
    throw new Error(`status tidak valid: ${status}`);
  }

  const duration = Number(row.duration_sec || 45);
  const runId = `${contentId}-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;

  return {
    ...row,
    content_id: contentId,
    status,
    language: row.language || 'id-ID',
    duration_sec: duration,
    tone: row.tone || 'santai, jelas, edukatif',
    voice: row.voice || 'id_ID',
    visual_style: row.visual_style || 'clean educational documentary',
    publish_youtube: toBool(row.publish_youtube),
    publish_tiktok: toBool(row.publish_tiktok),
    run_id: runId,
    work_dir: `/data/media/${contentId}`,
    now_iso: new Date().toISOString(),
  };
}

module.exports = { normalizeRow, ALLOWED_STATUSES };

// CLI mode: node normalize_row.js < input.json
if (require.main === module) {
  let input = '';
  process.stdin.setEncoding('utf8');
  process.stdin.on('data', (chunk) => { input += chunk; });
  process.stdin.on('end', () => {
    try {
      const row = JSON.parse(input);
      const out = normalizeRow(row);
      process.stdout.write(JSON.stringify(out));
    } catch (err) {
      process.stderr.write(`NORMALIZE_ERROR: ${err.message}\n`);
      process.exit(1);
    }
  });
}