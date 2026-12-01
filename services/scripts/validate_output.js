'use strict';
/*
 * validate_output.js v1 — kanonik untuk Code node "[STATE] JSON Validation"
 * Acuan: n8n_content_automation_studio.md §18 + AGENTS.md §11.2/§33.
 *
 * Memvalidasi output gabungan AI (Planner + Script + Visual Director + Metadata).
 * Level-1 test:
 *   node validate_output.js < TEST-EDU-001.json
 *   node validate_output.js < (mock AI output)
 */

const ALLOWED_MOTIONS = ['slow_zoom_in', 'slow_zoom_out', 'slow_pan', 'pan_left', 'pan_right', 'ken_burns', 'none'];
const ALLOWED_VISUAL_TYPES = ['image', 'video'];

function validateContent(c) {
  const errors = [];
  const warnings = [];
  const v = c || {};

  if (!v.hook || String(v.hook).trim().length === 0) errors.push('hook kosong');
  if (!v.hook || String(v.hook).trim().length > 160) warnings.push('hook terlalu panjang (>160 char)');

  if (!v.narration || String(v.narration).trim().length === 0) errors.push('narration kosong');

  if (!Array.isArray(v.scenes) || v.scenes.length < 3) {
    errors.push(`scenes.length >= 3 (dapat ${Array.isArray(v.scenes) ? v.scenes.length : 'bukan array'})`);
  } else {
    const ids = new Set();
    let totalDur = 0;
    v.scenes.forEach((s, i) => {
      if (!s || !s.prompt || String(s.prompt).trim().length === 0) errors.push(`scenes[${i}].prompt kosong`);
      if (!s || !(Number(s.duration_sec) > 0)) errors.push(`scenes[${i}].duration_sec harus > 0`);
      else totalDur += Number(s.duration_sec);
      if (s && s.scene_id !== undefined) {
        if (ids.has(s.scene_id)) errors.push(`scene_id tidak unik: ${s.scene_id}`);
        ids.add(s.scene_id);
      }
      if (s && s.motion && !ALLOWED_MOTIONS.includes(s.motion)) warnings.push(`scenes[${i}].motion tidak dikenal: ${s.motion}`);
      if (s && s.visual_type && !ALLOWED_VISUAL_TYPES.includes(s.visual_type)) errors.push(`scenes[${i}].visual_type tidak dikenal: ${s.visual_type}`);
    });
    if (totalDur <= 0) errors.push('total duration scene harus > 0');
  }

  if (!(Number(v.estimated_duration_sec) > 0)) errors.push('estimated_duration_sec harus > 0');

  if (!v.title || String(v.title).trim().length === 0) errors.push('title kosong');
  if (v.description === undefined || String(v.description).trim().length === 0) warnings.push('description kosong');
  if (v.hashtags !== undefined && !Array.isArray(v.hashtags)) errors.push('hashtags harus array');
  if (Array.isArray(v.hashtags) && v.hashtags.length > 15) warnings.push('hashtags terlalu banyak (>15)');

  return { ok: errors.length === 0, errors, warnings };
}

module.exports = { validateContent, ALLOWED_MOTIONS, ALLOWED_VISUAL_TYPES };

// CLI mode
if (require.main === module) {
  const file = process.argv[2];
  let input = '';
  if (file && file !== '--http') {
    const fs = require('fs');
    input = fs.readFileSync(file, 'utf8');
  } else {
    process.stdin.setEncoding('utf8');
    process.stdin.on('data', (c) => { input += c; });
    process.stdin.on('end', run);
    return;
  }
  run();
  function run() {
    try {
      const parsed = JSON.parse(input);
      const result = validateContent(parsed);
      process.stdout.write(JSON.stringify(result));
      process.exit(result.ok ? 0 : 1);
    } catch (err) {
      process.stderr.write(`VALIDATE_ERROR: ${err.message}\n`);
      process.exit(2);
    }
  }
}