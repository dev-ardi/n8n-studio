'use strict';
/*
 * build.js — generator workflow n8n Fase 1 (text-only).
 * Sumber tunggal:
 *   - prompt:   services/prompts/*_v1.prompt.md
 *   - kode:     inline di sini (acuan kanonik ada di services/scripts/*.js)
 *   - header:   Kontrak Google Sheet (AGENTS.md §5.1, §4)
 *
 * Cara pakai:
 *   node build.js                        -> tulis WF_CONTENT_INGEST.json + WF_CONTENT_GENERATE.json
 *   node build.js --set-cred <id>        -> isi id credential googleSheetsOAuth2Api (node Sheets)
 *   node build.js --set-trigger-cred <id>-> isi id credential googleSheetsTriggerOAuth2Api (trigger)
 *   node build.js --set-wf-generate <id> -> isi workflowId Execute Sub-workflow di INGEST
 *
 * Import ke n8n (id stabil => re-import = update in-place, bukan duplikat):
 *   docker cp n8n/workflows/WF_CONTENT_GENERATE.json n8n:/tmp/wgb.json
 *   docker exec n8n n8n import:workflow --input=/tmp/wgb.json
 *   (urut: GENERATE dulu, catat workflowId-nya, patch INGEST, import INGEST)
 *
 * Output ditulis ke n8n/workflows/ (siap di-import ke n8n 2.x).
 */

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const ROOT = path.resolve(__dirname, '..', '..');
const PROMPTS = path.join(ROOT, 'services', 'prompts');
const OUT = __dirname;

const credId = '__CRED_GOOGLE_SHEETS_ID__';
const triggerCredId = '__CRED_GOOGLE_SHEETS_TRIGGER_ID__';
// Id workflow STABIL. Karena id sama, re-import hasil build ulang = update in-place (bukan duplikat).
const WF_GENERATE_ID = 'a6ab7bec-c355-4489-bef0-4c873b810ebf';
const WF_INGEST_ID = 'af959d99-e047-4f9e-84c5-a26a35116649';

// ---------------------------------------------------------------- prompts
function readPrompt(file) {
  return fs.readFileSync(path.join(PROMPTS, file), 'utf8').trim();
}
const BRAND = readPrompt('brand_system_v1.prompt.md');
const P_PLANNER = readPrompt('content_planner_v1.prompt.md');
const P_SCRIPT = readPrompt('voice_script_v1.prompt.md');
const P_VISUAL = readPrompt('visual_director_v1.prompt.md');
const P_METADATA = readPrompt('social_metadata_v1.prompt.md');

const uid = () => crypto.randomUUID();
const sys = (stagePrompt) => `${BRAND}\n\n${stagePrompt}`;

// ---------------------------------------------------------------- headers
const CONTENT_QUEUE_HEADERS = [
  'content_id', 'status', 'topic', 'angle', 'audience', 'language',
  'duration_sec', 'tone', 'cta', 'source_notes', 'visual_style', 'voice',
  'publish_at', 'publish_youtube', 'publish_tiktok', 'title_override',
  'description_override', 'hashtags_override', 'retry_stage', 'hook',
  'script_voice', 'scene_plan_json', 'visual_prompts_json', 'title_generated',
  'description_generated', 'hashtags_generated', 'audio_path', 'subtitle_path',
  'video_path', 'youtube_video_id', 'youtube_url', 'tiktok_publish_id',
  'tiktok_status', 'render_status', 'youtube_status', 'publish_status',
  'error_stage', 'error_message', 'created_at', 'updated_at',
];

const RUN_LOG_HEADERS = [
  'run_id', 'content_id', 'stage', 'started_at', 'finished_at', 'status', 'execution_id', 'message',
];

function headerSchema(headers, matchCol) {
  return headers.map((h) => ({
    id: h,
    displayName: h,
    required: false,
    defaultMatch: h === matchCol,
    display: true,
    type: 'string',
    canBeUsedToMatch: h === matchCol,
  }));
}

// ---------------------------------------------------------------- node factories
function codeNode(name, pos, jsCode, mode = 'runOnceForEachItem', onError = true) {
  const node = {
    id: uid(),
    name,
    type: 'n8n-nodes-base.code',
    typeVersion: 2,
    position: pos,
    parameters: { mode, jsCode },
  };
  if (onError) node.parameters.onError = 'continueErrorOutput';
  return node;
}

function ifNode(name, pos) {
  return {
    id: uid(),
    name,
    type: 'n8n-nodes-base.if',
    typeVersion: 2,
    position: pos,
    parameters: {
      conditions: {
        options: { caseSensitive: true, leftValue: '', typeValidation: 'loose' },
        conditions: [
          { id: uid(), leftValue: '={{$json.status}}', rightValue: 'READY', operator: { type: 'string', operation: 'equals' } },
        ],
      },
    },
  };
}

function stickyNote(name, pos, content, width = 260, height = 120) {
  return {
    id: uid(),
    name,
    type: 'n8n-nodes-base.stickyNote',
    typeVersion: 1,
    position: pos,
    parameters: { content, width, height },
  };
}

function googleSheetsCred() {
  return { googleSheetsOAuth2Api: { id: credId, name: 'Google account' } };
}

function docLocator() {
  return { __rl: true, mode: 'id', value: '={{$env.SPREADSHEET_ID}}' };
}
function sheetLocator(sheetEnv) {
  return { __rl: true, mode: 'name', value: `={{$env.${sheetEnv}}}` };
}

function sheetsUpdateNode(name, pos, valueMap, queueSheetEnv = 'SHEET_QUEUE') {
  return {
    id: uid(),
    name,
    type: 'n8n-nodes-base.googleSheets',
    typeVersion: 4.5,
    position: pos,
    credentials: googleSheetsCred(),
    parameters: {
      onError: 'continueErrorOutput',
      authentication: 'oAuth2',
      resource: 'sheet',
      operation: 'update',
      documentId: docLocator(),
      sheetName: sheetLocator(queueSheetEnv),
      columns: {
        mappingMode: 'defineBelow',
        schema: headerSchema(CONTENT_QUEUE_HEADERS, 'content_id'),
        value: valueMap,
        matchingColumns: ['content_id'],
      },
      options: {},
    },
  };
}

function sheetsAppendNode(name, pos, headers, valueMap, sheetKey, docEnv = 'SPREADSHEET_ID') {
  return {
    id: uid(),
    name,
    type: 'n8n-nodes-base.googleSheets',
    typeVersion: 4.5,
    position: pos,
    credentials: googleSheetsCred(),
    parameters: {
      onError: 'continueErrorOutput',
      authentication: 'oAuth2',
      resource: 'sheet',
      operation: 'append',
      documentId: { __rl: true, mode: 'id', value: `={{$env.${docEnv}}}` },
      sheetName: { __rl: true, mode: 'name', value: `={{$env.${sheetKey}}}` },
      columns: { mappingMode: 'defineBelow', schema: headerSchema(headers), value: valueMap },
      options: {},
    },
  };
}

function aiHttpNode(name, pos, stagePrompt, userContent) {
  const sysLit = JSON.stringify(sys(stagePrompt));
  const userLit = JSON.stringify(userContent);
  const jsonBody =
    `={{ JSON.stringify({ model: $env.OLLAMA_MODEL, temperature: 0.3, max_tokens: 2048, stream: false, ` +
    `response_format: { type: 'json_object' }, messages: [ { role: 'system', content: ${sysLit} }, ` +
    `{ role: 'user', content: ${userLit} } ] }) }}`;
  return {
    id: uid(),
    name,
    type: 'n8n-nodes-base.httpRequest',
    typeVersion: 4.5,
    position: pos,
    parameters: {
      onError: 'continueErrorOutput',
      method: 'POST',
      url: '={{$env.OLLAMA_BASE_URL}}/v1/chat/completions',
      sendBody: true,
      contentType: 'json',
      specifyBody: 'json',
      jsonBody,
      options: {},
    },
  };
}

function executeSubWorkflowNode(name, pos, wfId) {
  return {
    id: uid(),
    name,
    type: 'n8n-nodes-base.executeWorkflow',
    typeVersion: 1.2,
    position: pos,
    parameters: {
      onError: 'continueErrorOutput',
      source: 'database',
      workflowId: String(wfId),
      mode: 'once',
    },
  };
}

// ---------------------------------------------------------------- CODE (inline n8n)
const PARSE_HELPER = `
const FACE = String.fromCharCode(96).repeat(3);
const raw = ($json.choices && $json.choices[0] && $json.choices[0].message && $json.choices[0].message.content) || '';
let text = String(raw).trim();
if (text.startsWith(FACE)) {
  text = text.slice(FACE.length).replace(/^[a-zA-Z]*[\n\r]+/, '').replace(/\s*$/, '');
}
if (text.endsWith(FACE)) {
  text = text.slice(0, -FACE.length).trim();
}
`;

const CODE_PARSE_PLANNER = `${PARSE_HELPER}
let parsed;
try { parsed = JSON.parse(text); } catch (e) { throw new Error('AI: output planner bukan JSON valid - ' + e.message); }
if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) { throw new Error('AI: output planner bukan object JSON'); }
return [{ json: { ...$json, __planner: parsed } }];`;

const CODE_PARSE_SCRIPT = `${PARSE_HELPER}
let parsed;
try { parsed = JSON.parse(text); } catch (e) { throw new Error('AI: output voice script bukan JSON valid - ' + e.message); }
if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) { throw new Error('AI: output voice script bukan object JSON'); }
if (!parsed.narration || !String(parsed.narration).trim()) { throw new Error('AI: narration kosong'); }
return [{ json: { ...$json, __script: parsed } }];`;

const CODE_PARSE_VISUAL = `${PARSE_HELPER}
let parsed;
try { parsed = JSON.parse(text); } catch (e) { throw new Error('AI: output visual director bukan JSON valid - ' + e.message); }
if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) { throw new Error('AI: output visual director bukan object JSON'); }
if (!Array.isArray(parsed.scenes) || parsed.scenes.length < 3) { throw new Error('AI: scenes.length harus >= 3'); }
return [{ json: { ...$json, __visual: parsed } }];`;

const CODE_METADATA_OVERRIDES = `${PARSE_HELPER}
let m;
try { m = JSON.parse(text); } catch (e) { throw new Error('AI: output metadata bukan JSON valid - ' + e.message); }
if (!m || typeof m !== 'object' || Array.isArray(m)) { throw new Error('AI: output metadata bukan object JSON'); }
const norm = (x) => Array.isArray(x)
  ? x.map(String).filter(v => v && v.trim())
  : String(x || '').split(/[,; ]+/).map(String).filter(v => v && v.trim());
const overrideHashtags = norm($json.hashtags_override);
const generatedHashtags = norm(m.hashtags);
const hashtags = (overrideHashtags.length ? overrideHashtags : generatedHashtags).map(t => t.startsWith('#') ? t : '#' + t);
const title = String($json.title_override || '').trim() || String(m.title || '').trim();
const description = String($json.description_override || '').trim() || String(m.description || '').trim();
return [{ json: { ...$json, __metadata: m, title, description, hashtags } }];`;

const CODE_MERGE_VALIDATE = `
const p = $json.__planner || {};
const s = $json.__script || {};
const v = $json.__visual || {};
const scenes = Array.isArray(v.scenes) ? v.scenes : [];
const merged = {
  content_id: $json.content_id,
  run_id: $json.run_id,
  hook: p.hook,
  core_message: p.core_message,
  key_points: Array.isArray(p.key_points) ? p.key_points : [],
  narration: s.narration,
  caption_lines: Array.isArray(s.caption_lines) ? s.caption_lines : [],
  estimated_duration_sec: Number(s.estimated_duration_sec || 0),
  scenes,
  title: $json.title,
  description: $json.description,
  hashtags: Array.isArray($json.hashtags) ? $json.hashtags : [],
};
const errors = [];
if (!merged.hook || !String(merged.hook).trim()) errors.push('hook kosong');
if (!merged.narration || !String(merged.narration).trim()) errors.push('narration kosong');
if (!Array.isArray(merged.scenes) || merged.scenes.length < 3) {
  errors.push('scenes.length >= 3 (dapat ' + merged.scenes.length + ')');
} else {
  const ids = new Set();
  merged.scenes.forEach((sc, i) => {
    if (!sc || !sc.prompt || !String(sc.prompt).trim()) errors.push('scenes[' + i + '].prompt kosong');
    if (!(Number(sc.duration_sec) > 0)) errors.push('scenes[' + i + '].duration_sec harus > 0');
    if (sc && sc.scene_id !== undefined) {
      if (ids.has(sc.scene_id)) errors.push('scene_id duplikat: ' + sc.scene_id);
      ids.add(sc.scene_id);
    }
  });
}
if (!(merged.estimated_duration_sec > 0)) errors.push('estimated_duration_sec harus > 0');
if (!merged.title || !String(merged.title).trim()) errors.push('title kosong');
if (errors.length) throw new Error('AI_VALIDATION: ' + errors.join('; '));
return [{ json: { ...$json, ...merged } }];`;

const CODE_NORMALIZE = `
const crypto = require('crypto');
const ALLOWED = ['DRAFT','READY','PROCESSING','INPUT_VALIDATED','PLANNED','SCRIPTED','TTS_DONE','VISUAL_DONE','SUBTITLE_DONE','RENDERED','QC_PASSED','PUBLISHING','PARTIAL','DONE','ERROR'];
const toBool = (v) => { if (typeof v === 'boolean') return v; return String(v).trim().toUpperCase() === 'TRUE'; };
const row = $json;
const contentId = String(row.content_id || '').trim();
if (!contentId) throw new Error('INPUT_VALIDATION: content_id wajib diisi');
if (!/^[A-Za-z0-9._-]+$/.test(contentId)) throw new Error('INPUT_VALIDATION: content_id mengandung karakter tidak aman: ' + contentId);
const status = String(row.status || 'DRAFT').trim().toUpperCase();
if (!ALLOWED.includes(status)) throw new Error('INPUT_VALIDATION: status tidak valid: ' + status);
const runId = contentId + '-' + Date.now() + '-' + crypto.randomBytes(3).toString('hex');
return [{ json: {
  ...row,
  content_id: contentId,
  status,
  language: row.language || 'id-ID',
  duration_sec: Number(row.duration_sec || 45),
  tone: row.tone || 'santai, jelas, edukatif',
  voice: row.voice || 'id_ID',
  visual_style: row.visual_style || 'clean educational documentary',
  publish_youtube: toBool(row.publish_youtube),
  publish_tiktok: toBool(row.publish_tiktok),
  run_id: runId,
  work_dir: '/data/media/' + contentId,
  now_iso: new Date().toISOString(),
} }];`;

const CODE_VALIDATE_INPUT = `
const errors = [];
if (!String($json.topic || '').trim()) errors.push('topic wajib diisi');
if (!String($json.audience || '').trim()) errors.push('audience wajib diisi');
if (!String($json.language || '').trim()) errors.push('language wajib diisi');
const duration = Number($json.duration_sec || 0);
if (!(duration >= 20 && duration <= 120)) errors.push('duration_sec harus 20-120 untuk short-form');
if (!String($json.run_id || '').trim()) errors.push('run_id belum dibuat');
if (errors.length) throw new Error('INPUT_VALIDATION: ' + errors.join('; '));
return [{ json: $json }];`;

const CODE_IDEMPOTENCY = `
const ytId = String($json.youtube_video_id || '').trim();
const ytStatus = String($json.youtube_status || '').toUpperCase();
const pubStatus = String($json.publish_status || '').toUpperCase();
if (ytId || ytStatus === 'PUBLISHED' || pubStatus === 'COMPLETE' || pubStatus === 'PUBLISHED') {
  return [];
}
return [{ json: $json }];`;

const CODE_LOG_ERROR = `
const out = [];
for (const item of items) {
  const err = (item.json && item.json.error) || {};
  const orig = (item.json && item.json.itemJson) || item.json || {};
  const contentId = String(orig.content_id || '');
  if (!contentId) continue;
  const msg = String(err.message || err.name || 'unknown error');
  let stage = String(err.node || '').replace(/^\\[([^\\]]+)\\].*/, '$1') || 'UNKNOWN';
  const stageHit = msg.match(/^(AI_VALIDATION|INPUT_VALIDATION|TTS|SUBTITLE|VISUAL|RENDER|QC|YOUTUBE|TIKTOK|AI|PLANNER|SCRIPT|METADATA):/);
  if (stageHit) stage = stageHit[1].trim();
  const map = { AI:'AI', AI_VALIDATION:'AI', PLANNER:'AI', SCRIPT:'AI', METADATA:'AI', INPUT_VALIDATION:'INPUT_VALIDATION', TTS:'TTS', SUBTITLE:'SUBTITLE', VISUAL:'VISUAL', RENDER:'RENDER', QC:'QC', YOUTUBE:'YOUTUBE', TIKTOK:'TIKTOK' };
  const retry = map[stage] || stage || 'UNKNOWN';
  out.push({ json: {
    ...orig,
    content_id: contentId,
    run_id: String(orig.run_id || ''),
    status: 'ERROR',
    error_stage: stage,
    retry_stage: retry,
    error_message: String(msg) + (err.description ? ' | ' + String(err.description) : ''),
    error_timestamp: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  }});
}
return out;`;

// ---------------------------------------------------------------- WF_CONTENT_GENERATE
function buildGenerate() {
  const nodes = [];
  const conn = {};
  const add = (n) => nodes.push(n);
  const errOut = (name, target, withErr = true) => {
    conn[name] = conn[name] || {};
    const succ = conn[name].main ? conn[name].main[0] || [] : [];
    if (withErr) {
      conn[name].main = [succ, [{ node: target, type: 'main', index: 0 }]];
    } else {
      conn[name].main = [succ];
    }
  };
  const link = (from, to, idx = 0, withErr = false) => {
    conn[from] = conn[from] || {};
    if (!conn[from].main) conn[from].main = [[], []];
    conn[from].main[idx].push({ node: to, type: 'main', index: 0 });
  };
  const withErrorLink = (from, to) => {
    link(from, to, 1, true);
  };

  const N = {
    trigger: '[INPUT] Execute Workflow Trigger',
    planner: '[AI] Content Planner',
    pplans: '[AI] Parse Planner',
    script: '[AI] Voice Script',
    pscript: '[AI] Parse Voice Script',
    visual: '[AI] Visual Director',
    pvisual: '[AI] Parse Visual Director',
    meta: '[AI] Social Metadata',
    pmeta: '[AI] Parse Metadata + Overrides',
    merge: '[STATE] Merge + Validate',
    upSheet: '[STATE] Update Sheet (SCRIPTED)',
    logOk: '[STATE] Append RUN_LOG (SCRIPTED)',
    errLog: '[ERROR] Log Error',
    errUp: '[STATE] Update Sheet (ERROR)',
    errLogAppend: '[STATE] Append RUN_LOG (ERROR)',
  };

  // trigger
  add({
    id: uid(),
    name: N.trigger,
    type: 'n8n-nodes-base.executeWorkflowTrigger',
    typeVersion: 1,
    position: [0, 0],
    parameters: {},
  });

  // AI HTTP + parse
  add(aiHttpNode(N.planner, [220, 0], P_PLANNER,
    ['Topic: {{ $json.topic }}', 'Angle: {{ $json.angle }}', 'Audience: {{ $json.audience }}',
     'Language: {{ $json.language }}', 'Duration: {{ $json.duration_sec }} seconds',
     'Tone: {{ $json.tone }}', 'CTA: {{ $json.cta }}', 'Source notes: {{ $json.source_notes }}'].join('\n')));
  add(codeNode(N.pplans, [440, 0], CODE_PARSE_PLANNER));
  add(aiHttpNode(N.script, [660, 0], P_SCRIPT,
    ['Struktur perencanaan (JSON):', '{{ JSON.stringify($json.__planner) }}',
     '', 'CTA: {{ $json.cta }}', 'Target durasi: {{ $json.duration_sec }} detik'].join('\n')));
  add(codeNode(N.pscript, [880, 0], CODE_PARSE_SCRIPT));
  add(aiHttpNode(N.visual, [1100, 0], P_VISUAL,
    ['Topic: {{ $json.topic }}', 'Narration:', '{{ $json.__script.narration }}',
     '', 'Visual style: {{ $json.visual_style }}', 'Target durasi: {{ $json.duration_sec }} detik'].join('\n')));
  add(codeNode(N.pvisual, [1320, 0], CODE_PARSE_VISUAL));
  add(aiHttpNode(N.meta, [1540, 0], P_METADATA,
    ['Topic: {{ $json.topic }}', 'Audience: {{ $json.audience }}',
     'Core message: {{ $json.__planner.core_message }}', 'Narration:', '{{ $json.__script.narration }}',
     '', 'Title override: {{ $json.title_override }}',
     'Description override: {{ $json.description_override }}',
     'Hashtags override: {{ $json.hashtags_override }}'].join('\n')));
  add(codeNode(N.pmeta, [1760, 0], CODE_METADATA_OVERRIDES));
  add(codeNode(N.merge, [1980, 0], CODE_MERGE_VALIDATE));
  add(sheetsUpdateNode(N.upSheet, [2200, 0], {
    content_id: '={{$json.content_id}}',
    status: '=SCRIPTED',
    hook: '={{$json.hook}}',
    script_voice: '={{ JSON.stringify($json.__script) }}',
    scene_plan_json: '={{ JSON.stringify($json.scenes) }}',
    visual_prompts_json: '={{ JSON.stringify(($json.scenes || []).map(s => ({ scene_id: s.scene_id, prompt: s.prompt }))) }}',
    title_generated: '={{$json.title}}',
    description_generated: '={{$json.description}}',
    hashtags_generated: "={{$json.hashtags.join(' ')}}",
    error_stage: '=',
    error_message: '=',
    updated_at: '={{ $now.toISOString() }}',
  }));
  add(sheetsAppendNode(N.logOk, [2420, 2], RUN_LOG_HEADERS, {
    run_id: '={{$json.run_id}}',
    content_id: '={{$json.content_id}}',
    stage: '=GENERATE',
    started_at: '={{$json.now_iso}}',
    finished_at: '={{ $now.toISOString() }}',
    status: '=SCRIPTED',
    execution_id: "={{ $execution && $execution.id ? $execution.id : '' }}",
    message: '=text-only AI pipeline selesai (planner+script+visual+metadata valid)',
  }, 'SHEET_RUN_LOG'));

  // error path
  add(codeNode(N.errLog, [1760, 320], CODE_LOG_ERROR, 'runOnceForAllItems', false));
  add(sheetsUpdateNode(N.errUp, [1980, 320], {
    content_id: '={{$json.content_id}}',
    status: '=ERROR',
    error_stage: '={{$json.error_stage}}',
    error_message: '={{$json.error_message}}',
    retry_stage: '={{$json.retry_stage}}',
    updated_at: '={{ $now.toISOString() }}',
  }));
  add(sheetsAppendNode(N.errLogAppend, [2200, 320], RUN_LOG_HEADERS, {
    run_id: '={{$json.run_id}}',
    content_id: '={{$json.content_id}}',
    stage: '=GENERATE',
    started_at: '={{$json.now_iso}}',
    finished_at: '={{ $now.toISOString() }}',
    status: '=ERROR',
    execution_id: "={{ $execution && $execution.id ? $execution.id : '' }}",
    message: '={{ "[GENERATE] " + $json.error_stage + ": " + $json.error_message }}',
  }, 'SHEET_RUN_LOG'));

  add(stickyNote('[LABEL] EXECUTION — AI TEKS', [0, -260],
    'Fase 1 (text-only): Planner -> Voice Script -> Visual Director -> Metadata -> Validasi. Media pipeline (TTS/visual/render) menyusul di Fase 2+.', 340, 120));

  // links sukses
  link(N.trigger, N.planner);
  link(N.planner, N.pplans);
  link(N.pplans, N.script);
  link(N.script, N.pscript);
  link(N.pscript, N.visual);
  link(N.visual, N.pvisual);
  link(N.pvisual, N.meta);
  link(N.meta, N.pmeta);
  link(N.pmeta, N.merge);
  link(N.merge, N.upSheet);
  link(N.upSheet, N.logOk);

  // link error -> Log Error
  [N.planner, N.pplans, N.script, N.pscript, N.visual, N.pvisual, N.meta, N.pmeta, N.merge, N.upSheet, N.logOk]
    .forEach((n) => withErrorLink(n, N.errLog));

  // error path
  link(N.errLog, N.errUp);
  link(N.errUp, N.errLogAppend);

  return {
    id: WF_GENERATE_ID,
    name: 'WF_CONTENT_GENERATE',
    nodes,
    connections: conn,
    active: false,
    settings: { executionOrder: 'v1' },
    meta: { templateCredsSetupCompleted: false },
  };
}

// ---------------------------------------------------------------- WF_CONTENT_INGEST
function buildIngest(generateWfId = WF_GENERATE_ID) {
  const nodes = [];
  const conn = {};
  const link = (from, to, idx = 0) => {
    conn[from] = conn[from] || {};
    if (!conn[from].main) conn[from].main = [[], []];
    conn[from].main[idx].push({ node: to, type: 'main', index: 0 });
  };
  const linkErr = (from, to) => {
    conn[from] = conn[from] || {};
    if (!conn[from].main) conn[from].main = [[], []];
    conn[from].main[1].push({ node: to, type: 'main', index: 0 });
  };
  const add = (n) => nodes.push(n);

  const N = {
    trig: '[INPUT] Google Sheets Trigger',
    norm: '[INPUT] Normalize Row',
    val: '[INPUT] Validate Input',
    gate: '[STATE] READY Gate',
    idem: '[STATE] Idempotency Check',
    proc: '[STATE] Set PROCESSING',
    logStart: '[STATE] Append RUN_LOG (INGEST)',
    exec: '[EXEC] Run WF_CONTENT_GENERATE',
    logDone: '[STATE] Append RUN_LOG (COMPLETED)',
    errLog: '[ERROR] Log Error',
    errUp: '[STATE] Update Sheet (ERROR)',
    errAppend: '[STATE] Append RUN_LOG (ERROR)',
  };

  add({
    id: uid(),
    name: N.trig,
    type: 'n8n-nodes-base.googleSheetsTrigger',
    typeVersion: 1,
    position: [0, 0],
    credentials: { googleSheetsTriggerOAuth2Api: { id: triggerCredId, name: 'Google account' } },
    parameters: {
      authentication: 'triggerOAuth2',
      documentId: docLocator(),
      sheetName: sheetLocator('SHEET_QUEUE'),
      event: 'anyUpdate',
      includeInOutput: 'new',
      options: { columnsToWatch: ['status'] },
    },
  });

  add(codeNode(N.norm, [220, 0], CODE_NORMALIZE));
  add(codeNode(N.val, [440, 0], CODE_VALIDATE_INPUT));
  add(ifNode(N.gate, [660, 0]));
  add(codeNode(N.idem, [880, 0], CODE_IDEMPOTENCY));
  add(sheetsUpdateNode(N.proc, [1100, 0], {
    content_id: '={{$json.content_id}}',
    status: '=PROCESSING',
    error_stage: '=',
    error_message: '=',
    updated_at: '={{ $now.toISOString() }}',
  }));
  add(sheetsAppendNode(N.logStart, [1320, 0], RUN_LOG_HEADERS, {
    run_id: '={{$json.run_id}}',
    content_id: '={{$json.content_id}}',
    stage: '=INGEST',
    started_at: '={{$json.now_iso}}',
    finished_at: '=',
    status: '=PROCESSING',
    execution_id: "={{ $execution && $execution.id ? $execution.id : '' }}",
    message: '=row READY masuk pipeline',
  }, 'SHEET_RUN_LOG'));
  add(executeSubWorkflowNode(N.exec, [1540, 0], generateWfId));
  add(sheetsAppendNode(N.logDone, [1760, 2], RUN_LOG_HEADERS, {
    run_id: '={{$json.run_id}}',
    content_id: '={{$json.content_id}}',
    stage: '=INGEST',
    started_at: '={{$json.now_iso}}',
    finished_at: '={{ $now.toISOString() }}',
    status: '=COMPLETED',
    execution_id: "={{ $execution && $execution.id ? $execution.id : '' }}",
    message: '=sub-workflow GENERATE selesai',
  }, 'SHEET_RUN_LOG'));

  // error path
  add(codeNode(N.errLog, [880, 320], CODE_LOG_ERROR, 'runOnceForAllItems', false));
  add(sheetsUpdateNode(N.errUp, [1100, 320], {
    content_id: '={{$json.content_id}}',
    status: '=ERROR',
    error_stage: '={{$json.error_stage}}',
    error_message: '={{$json.error_message}}',
    retry_stage: '={{$json.retry_stage}}',
    updated_at: '={{ $now.toISOString() }}',
  }));
  add(sheetsAppendNode(N.errAppend, [1320, 320], RUN_LOG_HEADERS, {
    run_id: '={{$json.run_id}}',
    content_id: '={{$json.content_id}}',
    stage: '=INGEST',
    started_at: '={{$json.now_iso}}',
    finished_at: '={{ $now.toISOString() }}',
    status: '=ERROR',
    execution_id: "={{ $execution && $execution.id ? $execution.id : '' }}",
    message: '={{ "[INGEST] " + $json.error_stage + ": " + $json.error_message }}',
  }, 'SHEET_RUN_LOG'));

  add(stickyNote('[LABEL] INPUT', [0, -260],
    'Google Sheets adalah satu-satunya input manual. status=READY adalah sakelar produksi.', 320, 110));
  add(stickyNote('[LABEL] IDEMPOTENCY', [760, 240],
    'Jika youtube_video_id/PRESENT atau publish_status COMPLETE -> berhenti. Trigger memantau kolom status saja.', 320, 120));

  // links
  link(N.trig, N.norm);
  link(N.norm, N.val);
  link(N.val, N.gate, 0);            // true -> processing
  link(N.gate, N.idem, 0);           // true/READY
  link(N.idem, N.proc);
  link(N.proc, N.logStart);
  link(N.logStart, N.exec);
  link(N.exec, N.logDone);

  // error wires
  [N.norm, N.val, N.idem, N.proc, N.logStart, N.exec, N.logDone].forEach((n) => linkErr(n, N.errLog));
  link(N.errLog, N.errUp);
  link(N.errUp, N.errAppend);

  return {
    id: WF_INGEST_ID,
    name: 'WF_CONTENT_INGEST',
    nodes,
    connections: conn,
    active: false,
    settings: { executionOrder: 'v1' },
    meta: { templateCredsSetupCompleted: false },
  };
}

// ---------------------------------------------------------------- main
function main() {
  const args = process.argv.slice(2);
  const genPath = path.join(OUT, 'WF_CONTENT_GENERATE.json');
  const ingPath = path.join(OUT, 'WF_CONTENT_INGEST.json');

  if (args[0] === '--set-cred') {
    const id = args[1];
    if (!id) { console.error('node build.js --set-cred <googleSheetsOAuth2Api-id>'); process.exit(1); }
    for (const p of [genPath, ingPath]) {
      let txt = fs.readFileSync(p, 'utf8');
      const regex = new RegExp(`"${credId}"`, 'g');
      txt = txt.replace(regex, id);
      fs.writeFileSync(p, txt, 'utf8');
    }
    console.log(`OK googleSheetsOAuth2Api id -> ${id} di INGEST + GENERATE`);
    return;
  }

  if (args[0] === '--set-trigger-cred') {
    const id = args[1];
    if (!id) { console.error('node build.js --set-trigger-cred <googleSheetsTriggerOAuth2Api-id>'); process.exit(1); }
    let txt = fs.readFileSync(ingPath, 'utf8');
    const regex = new RegExp(`"${triggerCredId}"`, 'g');
    txt = txt.replace(regex, id);
    fs.writeFileSync(ingPath, txt, 'utf8');
    console.log(`OK googleSheetsTriggerOAuth2Api id -> ${id} di INGEST`);
    return;
  }

  if (args[0] === '--set-wf-generate') {
    const id = args[1];
    if (!id) { console.error('node build.js --set-wf-generate <workflowId>'); process.exit(1); }
    let txt = fs.readFileSync(ingPath, 'utf8');
    txt = txt.replace(/"workflowId": "[^"]*"/, `"workflowId": "${id}"`);
    fs.writeFileSync(ingPath, txt, 'utf8');
    console.log(`OK workflowId GENERATE -> ${id} di INGEST`);
    return;
  }

  const gen = buildGenerate();
  const ing = buildIngest();
  fs.writeFileSync(genPath, JSON.stringify(gen, null, 2), 'utf8');
  fs.writeFileSync(ingPath, JSON.stringify(ing, null, 2), 'utf8');
  console.log(`OK output ditulis:\n  ${genPath}\n  ${ingPath}`);
  console.log('Node COUNT  GENERATE:', gen.nodes.length, '| INGEST:', ing.nodes.length);
}

main();