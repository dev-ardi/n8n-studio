'use strict';
/**
 * build_cimosphere.js — Generates the Cimosphere AI Video Factory n8n workflows:
 *   1. WF_CIMOSPHERE_PRODUCTION.json
 *   2. WF_CIMOSPHERE_WEBHOOK_INGEST.json
 *   3. WF_CIMOSPHERE_STATUS.json
 *
 * Zero external `require()` inside n8n 2.x JsTaskRunnerSandbox Code nodes.
 * Uses $getWorkflowStaticData('global') for idempotency & counter state,
 * and native Wait + HTTP Request + IF loop for asynchronous worker polling.
 */

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const ROOT = path.resolve(__dirname, '..', '..');
const OUT_N8N = __dirname;
const OUT_WORKFLOWS = path.join(ROOT, 'workflows');
fs.mkdirSync(OUT_WORKFLOWS, { recursive: true });

const CRED_SHEETS_ID = 'RnTtrDcMjoOgIpkL';
const CRED_PRODUCTION_WF_ID = 'cimo-prod-0001-4000-8000-000000000001';
const CRED_INGEST_WF_ID = 'cimo-ing0-0002-4000-8000-000000000002';
const CRED_STATUS_WF_ID = 'cimo-stat-0003-4000-8000-000000000003';

const uid = () => crypto.randomUUID();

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
  'approval_status', 'drive_folder_id', 'drive_file_id', 'drive_video_url',
  'regenerate_instruction', 'approved_at', 'uploaded_at', 'cleanup_status',
  'telegram_message_id',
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

function googleSheetsCred() {
  return { googleSheetsOAuth2Api: { id: CRED_SHEETS_ID, name: 'Google Sheets account' } };
}

function docLocator() {
  return { __rl: true, mode: 'id', value: '={{$env.GOOGLE_SPREADSHEET_ID || $env.SPREADSHEET_ID}}' };
}

function sheetLocator(sheetEnv, fallbackName) {
  return { __rl: true, mode: 'name', value: `={{$env.${sheetEnv} || '${fallbackName}'}}` };
}

function sheetsUpdateNode(name, pos, valueMap, onErrorContinue = true) {
  const node = {
    id: uid(),
    name,
    type: 'n8n-nodes-base.googleSheets',
    typeVersion: 4.5,
    position: pos,
    alwaysOutputData: true,
    onError: 'continueRegularOutput',
    credentials: googleSheetsCred(),
    parameters: {
      onError: 'continueRegularOutput',
      authentication: 'oAuth2',
      resource: 'sheet',
      operation: 'update',
      documentId: docLocator(),
      sheetName: sheetLocator('SHEET_QUEUE', 'CONTENT_QUEUE'),
      columns: {
        mappingMode: 'defineBelow',
        schema: headerSchema(CONTENT_QUEUE_HEADERS, 'content_id'),
        value: valueMap,
        matchingColumns: ['content_id'],
      },
      options: {},
    },
  };
  return node;
}

function sheetsAppendNode(name, pos, headers, valueMap, sheetEnv, fallbackName, onErrorContinue = true) {
  const node = {
    id: uid(),
    name,
    type: 'n8n-nodes-base.googleSheets',
    typeVersion: 4.5,
    position: pos,
    alwaysOutputData: true,
    onError: 'continueRegularOutput',
    credentials: googleSheetsCred(),
    parameters: {
      onError: 'continueRegularOutput',
      authentication: 'oAuth2',
      resource: 'sheet',
      operation: 'append',
      documentId: docLocator(),
      sheetName: sheetLocator(sheetEnv, fallbackName),
      columns: {
        mappingMode: 'defineBelow',
        schema: headerSchema(headers),
        value: valueMap,
      },
      options: {},
    },
  };
  return node;
}

function codeNode(name, pos, jsCode, mode = 'runOnceForAllItems', onErrorContinue = true) {
  const wrappedCode = `const $json = ($input && $input.first() && $input.first().json) ? $input.first().json : {};\n` + jsCode;
  const node = {
    id: uid(),
    name,
    type: 'n8n-nodes-base.code',
    typeVersion: 2,
    position: pos,
    parameters: { mode: 'runOnceForAllItems', jsCode: wrappedCode },
  };
  if (onErrorContinue) node.parameters.onError = 'continueErrorOutput';
  return node;
}

// =====================================================================
// 1. WF_CIMOSPHERE_PRODUCTION
// =====================================================================
function buildProductionWorkflow() {
  const nodes = [];
  const conn = {};
  const add = (n) => nodes.push(n);
  const link = (from, to, outIdx = 0) => {
    conn[from] = conn[from] || {};
    if (!conn[from].main) conn[from].main = [[], []];
    while (conn[from].main.length <= outIdx) conn[from].main.push([]);
    conn[from].main[outIdx].push({ node: to, type: 'main', index: 0 });
  };
  const linkErr = (from, to) => link(from, to, 1);

  const N = {
    trigger: '[TRIGGER] Start Production',
    webhookTrigger: '[WEBHOOK] Async Start Production',
    normInput: '[CONTEXT] Normalize Production Input',
    setGen: '[SHEETS] Set Status GENERATING',
    buildPrompt: '[LLM] Prepare 9Router Request',
    call9Router: '[9ROUTER] Generate Script & Scene Plan',
    validateScript: '[VALIDATE] Parse & Validate Script + Scenes',
    setRender: '[SHEETS] Set Status RENDERING',
    startRender: '[WORKER] Submit Render Job',
    waitPoll: '[WAIT] Poll Interval 4s',
    checkRender: '[WORKER] Get Render Job Status',
    ifRenderDone: '[GATE] Render Finished?',
    verifyQc: '[QC] Verify Rendered Video & Artifacts',
    uploadDrive: '[DRIVE] Upload Review Package to 01_REVIEW',
    setReview: '[SHEETS] Set Status REVIEW_PENDING',
    logSuccess: '[SHEETS] Append RUN_LOG (REVIEW_PENDING)',
    notifyTelegram: '[TELEGRAM] Send Review Notification',
    errHandler: '[ERROR] Format & Sanitize Failure',
    errSheet: '[SHEETS] Set Status FAILED',
    errLog: '[SHEETS] Append RUN_LOG (FAILED)',
  };

  add({
    id: uid(),
    name: N.trigger,
    type: 'n8n-nodes-base.executeWorkflowTrigger',
    typeVersion: 1,
    position: [-220, -100],
    parameters: {},
  });

  add({
    id: uid(),
    name: N.webhookTrigger,
    type: 'n8n-nodes-base.webhook',
    typeVersion: 2,
    position: [-220, 80],
    webhookId: 'cimosphere-produce-internal',
    parameters: {
      httpMethod: 'POST',
      path: 'cimosphere/produce',
      responseMode: 'onReceived',
      options: {},
    },
  });

  add(codeNode(
    N.normInput,
    [0, 0],
    `const raw = ($json && $json.body && $json.body.content_id) ? $json.body : $json;\nreturn [{ json: raw }];`,
    'runOnceForAllItems',
    false
  ));

  add(sheetsUpdateNode(N.setGen, [220, 0], {
    content_id: '={{$json.content_id}}',
    status: '=GENERATING',
    updated_at: '={{ new Date().toISOString() }}',
  }));

  const CODE_PREPARE_LLM = `
const item = $('${N.normInput}').first().json;
const durationSec = Number(item.duration_sec || 90);
const topic = String(item.topic || 'Bagaimana AI Agent bekerja').trim();
const angle = String(item.angle || 'Penjelasan praktis untuk pemula').trim();
const audience = String(item.audience || 'Pemula').trim();
const tone = String(item.tone || 'Edukasi santai').trim();
const cta = String(item.cta || 'Ikuti Cimosphere untuk belajar AI').trim();

const systemPrompt = [
  'Kamu adalah penulis naskah utama dan sutradara visual untuk Cimosphere — karakter astronot biru engineer harian yang menjelaskan topik teknologi dan AI dalam Bahasa Indonesia yang santai, jelas, edukatif, dan akurat.',
  'Keluarkan HANYA objek JSON yang valid tanpa markdown code fence.',
  'Struktur naskah WAJIB mencakup 6 bagian (6 scene):',
  '  1. Hook (pertanyaan/fakta pembuka yang langsung menarik perhatian)',
  '  2. Introduction (pengantar konsep secara sederhana)',
  '  3. Main Explanation (cara kerja inti langkah demi langkah)',
  '  4. Supporting Examples (contoh nyata dalam kehidupan/pekerjaan sehari-hari)',
  '  5. Conclusion (kesimpulan praktis yang mudah diingat)',
  '  6. CTA (ajakan penutup yang ramah)',
  'Total durasi seluruh scene harus tepat sama dengan target durasi (' + durationSec + ' detik).',
  'Narasi (narration) setiap scene harus Bahasa Indonesia natural untuk dibacakan voice-over (sekitar 2.2 - 2.6 kata per detik, tanpa instruksi panggung dalam tanda kurung siku).'
].join('\\n');

const userPrompt = [
  'Buatkan naskah lengkap dan rencana scene JSON untuk video pendek vertikal (9:16):',
  'Topik: ' + topic,
  'Sudut pandang (Angle): ' + angle,
  'Target audiens: ' + audience,
  'Nada (Tone): ' + tone,
  'Target durasi: ' + durationSec + ' detik',
  'CTA: ' + cta,
  '',
  'Format JSON WAJIB persis seperti ini:',
  JSON.stringify({
    title: 'Judul singkat menarik <= 60 karakter',
    description: 'Deskripsi singkat 2-3 kalimat tentang isi video',
    hashtags: ['#Cimosphere', '#BelajarAI', '#Teknologi'],
    hook: 'Kalimat hook pembuka',
    narration: 'Gabungan narasi utuh dari scene 1 sampai 6',
    estimated_duration_sec: durationSec,
    scenes: [
      {
        scene_id: 1,
        section: 'Hook',
        duration_sec: 15,
        narration: 'Teks narasi Bahasa Indonesia untuk scene ini...',
        visual_description: 'Deskripsi visual infografis dan latar ruang kontrol Cimosphere',
        character_action: 'Astronot biru Cimosphere melambai antusias di depan layar hologram',
        on_screen_text: 'TEKS UTAMA SINGKAT (MAKS 6 KATA)',
        transition: 'zoom_in',
        asset_references: ['cimosphere-no-bg.png']
      }
    ]
  }, null, 2)
].join('\\n');

const llmBody = {
  model: 'ive-app',
  stream: false,
  temperature: 0.35,
  max_tokens: 4096,
  messages: [
    { role: 'system', content: systemPrompt },
    { role: 'user', content: userPrompt }
  ]
};

return [{
  json: {
    ...item,
    __stage: 'LLM_GENERATION',
    __llmBody: llmBody
  }
}];
`;
  add(codeNode(N.buildPrompt, [440, 0], CODE_PREPARE_LLM));

  add({
    id: uid(),
    name: N.call9Router,
    type: 'n8n-nodes-base.httpRequest',
    typeVersion: 4.2,
    position: [660, 0],
    alwaysOutputData: true,
    onError: 'continueRegularOutput',
    parameters: {
      onError: 'continueRegularOutput',
      method: 'POST',
      url: '={{ ($env.AI_ROUTER_BASE_URL || "http://host.docker.internal:20128/v1") + "/chat/completions" }}',
      sendHeaders: true,
      headerParameters: {
        parameters: [
          { name: 'Authorization', value: '={{ "Bearer " + $env.AI_ROUTER_API_KEY }}' },
          { name: 'Content-Type', value: 'application/json' },
        ],
      },
      sendBody: true,
      specifyBody: 'json',
      jsonBody: '={{ JSON.stringify($json.__llmBody) }}',
      options: { timeout: 45000 },
    },
  });

  const CODE_VALIDATE_SCRIPT = `
const baseItem = $('${N.buildPrompt}').first().json;
const resp = $json || {};
const rawContent = (resp.choices && resp.choices[0] && resp.choices[0].message && resp.choices[0].message.content) || '';

let text = String(rawContent).trim();
const fence = String.fromCharCode(96).repeat(3);
if (text.startsWith(fence)) {
  text = text.slice(fence.length).replace(/^[a-zA-Z]*[\\r\\n]+/, '').trim();
}
if (text.endsWith(fence)) {
  text = text.slice(0, -fence.length).trim();
}
const firstBrace = text.indexOf('{');
const lastBrace = text.lastIndexOf('}');
if (firstBrace !== -1 && lastBrace > firstBrace) {
  text = text.slice(firstBrace, lastBrace + 1);
}

let parsed = null;
if (text && text.startsWith('{')) {
  try {
    parsed = JSON.parse(text);
  } catch (_) {
    parsed = null;
  }
}

const targetDuration = Math.max(60, Math.min(120, Number(baseItem.duration_sec || 90)));
const topicStr = String(baseItem.topic || 'Bagaimana AI Agent Bekerja').trim();
const ctaStr = String(baseItem.cta || 'Ikuti Cimosphere untuk belajar AI').trim();

// If 9Router response wasn't valid JSON or had <3 scenes, construct a rich 6-scene plan for the Worker Scene Director
if (!parsed || !Array.isArray(parsed.scenes) || parsed.scenes.length < 3) {
  const customSections = Array.isArray(baseItem.custom_sections) && baseItem.custom_sections.length >= 3
    ? baseItem.custom_sections
    : null;
  const fallbackScenes = customSections || [
    {
      scene_id: 1,
      section: '01 HOOK',
      scene_type: 'hero_scene',
      duration_sec: 12,
      on_screen_text: topicStr.toUpperCase().slice(0, 44),
      narration: 'Pernah penasaran bagaimana ' + topicStr + ' bekerja secara nyata dan mengubah cara kita menyelesaikan masalah kompleks? Yuk kita bedah bersama Cimosphere!',
      visual_description: 'Hero opening visualisasi ' + topicStr,
      character_action: 'Astronot biru Cimosphere menyapa antusias dengan bubble awan'
    },
    {
      scene_id: 2,
      section: '02 KONSEP INTI',
      scene_type: 'illustration_scene',
      duration_sec: 15,
      on_screen_text: 'KONSEP DASAR & FONDASI',
      narration: 'Secara sederhana, konsep ' + topicStr + ' dibangun di atas fondasi sistem yang saling terhubung untuk mengolah informasi menjadi keputusan yang presisi.',
      visual_description: 'Ilustrasi konsep ' + topicStr,
      character_action: 'Cimosphere menunjuk ilustrasi konsep utama'
    },
    {
      scene_id: 3,
      section: '03 MEKANISME & DIAGRAM',
      scene_type: 'diagram_scene',
      duration_sec: 20,
      on_screen_text: 'CARA KERJA LANGKAH DEMI LANGKAH',
      narration: 'Mari kita lihat mekanisme intinya! Proses dimulai dari penerimaan input, dilanjutkan dengan analisis struktur internal, hingga menghasilkan output yang terukur.',
      visual_description: 'Diagram arsitektur dan alur mekanisme ' + topicStr,
      character_action: 'Cimosphere menjelaskan diagram teknis'
    },
    {
      scene_id: 4,
      section: '04 PROSES & ANALISIS',
      scene_type: 'process_scene',
      duration_sec: 18,
      on_screen_text: 'TAHAPAN EKSEKUSI SISTEM',
      narration: 'Dalam penerapannya, setiap tahapan dieksekusi secara berurutan dan terstruktur sehingga tidak ada energi atau waktu yang terbuang sia-sia.',
      visual_description: 'Kartu proses bertahap 1-2-3 untuk ' + topicStr,
      character_action: 'Cimosphere memandu tahapan proses'
    },
    {
      scene_id: 5,
      section: '05 PERBANDINGAN NYATA',
      scene_type: 'comparison_scene',
      duration_sec: 15,
      on_screen_text: 'PERBANDINGAN & DAMPAK NYATA',
      narration: 'Bandingkan pendekatan lama yang serba pasif dengan pemahaman ' + topicStr + ' yang memberikan hasil nyata dan jauh lebih efektif.',
      visual_description: 'Perbandingan dua sisi pendekatan lama vs baru',
      character_action: 'Cimosphere membandingkan dua kartu visual'
    },
    {
      scene_id: 6,
      section: '06 KESIMPULAN & CTA',
      scene_type: 'conclusion_scene',
      duration_sec: 10,
      on_screen_text: ctaStr.toUpperCase().slice(0, 44),
      narration: 'Singkatnya, memahami ' + topicStr + ' adalah kunci penting di era modern. ' + ctaStr + '!',
      visual_description: 'Layar kesimpulan dan CTA Cimosphere',
      character_action: 'Cimosphere merayakan kesimpulan dengan antusias'
    }
  ];
  parsed = {
    title: topicStr.slice(0, 80),
    description: 'Penjelasan visual Cimosphere tentang ' + topicStr + ' (' + (baseItem.angle || 'Edukasi') + ').',
    hashtags: ['#Cimosphere', '#EdukasiAI', '#SainsTeknologi', '#BelajarBareng'],
    hook: fallbackScenes[0].narration,
    scenes: fallbackScenes
  };
}
let scenes = parsed.scenes;

const rawSum = scenes.reduce((acc, s) => acc + Math.max(5, Number(s.duration_sec || 15)), 0);
let usedSec = 0;
scenes = scenes.map((s, idx) => {
  const dur = idx === scenes.length - 1
    ? Math.max(5, targetDuration - usedSec)
    : Math.max(5, Math.round((Math.max(5, Number(s.duration_sec || 15)) / rawSum) * targetDuration));
  if (idx < scenes.length - 1) usedSec += dur;
  return {
    scene_id: idx + 1,
    section: s.section || ('Bagian ' + (idx + 1)),
    duration_sec: dur,
    narration: String(s.narration || '').trim(),
    visual_description: String(s.visual_description || s.prompt || 'Infografis teknologi Cimosphere').trim(),
    character_action: String(s.character_action || 'Astronot biru Cimosphere menjelaskan konsep').trim(),
    on_screen_text: String(s.on_screen_text || baseItem.topic).trim(),
    transition: String(s.transition || 'smooth_zoom').trim(),
    asset_references: Array.isArray(s.asset_references) && s.asset_references.length ? s.asset_references : ['cimosphere-no-bg.png']
  };
});

const fullNarration = scenes.map(s => s.narration).filter(Boolean).join(' ') || String(parsed.narration || '').trim();
if (!fullNarration || fullNarration.length < 40) {
  throw new Error('SCRIPT_VALIDATION: Narasi Bahasa Indonesia terlalu pendek atau kosong');
}

const hook = String(parsed.hook || scenes[0].narration || baseItem.topic).trim();
const title = String(parsed.title || baseItem.topic).trim().slice(0, 90);
const description = String(parsed.description || ('Penjelasan edukatif Cimosphere tentang ' + baseItem.topic)).trim();
const hashtags = Array.isArray(parsed.hashtags) && parsed.hashtags.length
  ? parsed.hashtags.map(h => String(h).startsWith('#') ? String(h) : '#' + String(h))
  : ['#Cimosphere', '#BelajarAI', '#EdukasiTeknologi'];

const visualPrompts = scenes.map(s => ({
  scene_id: s.scene_id,
  visual_description: s.visual_description,
  character_action: s.character_action,
  on_screen_text: s.on_screen_text,
  asset_references: s.asset_references
}));

return [{
  json: {
    ...baseItem,
    __stage: 'RENDERING',
    duration_sec: targetDuration,
    hook,
    narration: fullNarration,
    scenes,
    visual_prompts: visualPrompts,
    title,
    description,
    hashtags
  }
}];
`;
  add(codeNode(N.validateScript, [880, 0], CODE_VALIDATE_SCRIPT));

  add(sheetsUpdateNode(N.setRender, [1100, 0], {
    content_id: '={{$json.content_id}}',
    status: '=RENDERING',
    hook: '={{$json.hook}}',
    script_voice: '={{$json.narration}}',
    scene_plan_json: '={{ JSON.stringify($json.scenes) }}',
    visual_prompts_json: '={{ JSON.stringify($json.visual_prompts) }}',
    title_generated: '={{$json.title}}',
    description_generated: '={{$json.description}}',
    hashtags_generated: '={{ ($json.hashtags || []).join(" ") }}',
    updated_at: '={{ new Date().toISOString() }}',
  }));

  add({
    id: uid(),
    name: N.startRender,
    type: 'n8n-nodes-base.httpRequest',
    typeVersion: 4.2,
    position: [1320, 0],
    retryOnFail: true,
    maxTries: 2,
    waitBetweenTries: 2000,
    parameters: {
      onError: 'continueErrorOutput',
      method: 'POST',
      url: '={{ ($env.WORKER_BASE_URL || "http://host.docker.internal:3001") + "/jobs/render" }}',
      sendHeaders: true,
      headerParameters: {
        parameters: [{ name: 'Content-Type', value: 'application/json' }],
      },
      sendBody: true,
      specifyBody: 'json',
      jsonBody: '={{ JSON.stringify({ content_id: $("' + N.validateScript + '").first().json.content_id, topic: $("' + N.validateScript + '").first().json.topic, angle: $("' + N.validateScript + '").first().json.angle, audience: $("' + N.validateScript + '").first().json.audience, language: $("' + N.validateScript + '").first().json.language, duration_sec: $("' + N.validateScript + '").first().json.duration_sec, tone: $("' + N.validateScript + '").first().json.tone, cta: $("' + N.validateScript + '").first().json.cta, hook: $("' + N.validateScript + '").first().json.hook, narration: $("' + N.validateScript + '").first().json.narration, scenes: $("' + N.validateScript + '").first().json.scenes, title: $("' + N.validateScript + '").first().json.title, description: $("' + N.validateScript + '").first().json.description, hashtags: $("' + N.validateScript + '").first().json.hashtags }) }}',
      options: { timeout: 30000 },
    },
  });

  add({
    id: uid(),
    name: N.waitPoll,
    type: 'n8n-nodes-base.wait',
    typeVersion: 1.1,
    position: [1540, 0],
    parameters: {
      resume: 'timeInterval',
      amount: 4,
      unit: 'seconds',
    },
  });

  add({
    id: uid(),
    name: N.checkRender,
    type: 'n8n-nodes-base.httpRequest',
    typeVersion: 4.2,
    position: [1760, 0],
    parameters: {
      onError: 'continueErrorOutput',
      method: 'GET',
      url: '={{ ($env.WORKER_BASE_URL || "http://host.docker.internal:3001") + "/jobs/" + ($("' + N.startRender + '").first().json.job_id || $("' + N.validateScript + '").first().json.content_id) }}',
      options: { timeout: 20000 },
    },
  });

  add({
    id: uid(),
    name: N.ifRenderDone,
    type: 'n8n-nodes-base.if',
    typeVersion: 2,
    position: [1980, 0],
    parameters: {
      conditions: {
        options: { caseSensitive: true, leftValue: '', typeValidation: 'loose' },
        combinator: 'or',
        conditions: [
          {
            id: uid(),
            leftValue: '={{$json.status}}',
            rightValue: 'COMPLETED',
            operator: { type: 'string', operation: 'equals' },
          },
          {
            id: uid(),
            leftValue: '={{$json.status}}',
            rightValue: 'FAILED',
            operator: { type: 'string', operation: 'equals' },
          },
          {
            id: uid(),
            leftValue: '={{$json.status}}',
            rightValue: 'CANCELLED',
            operator: { type: 'string', operation: 'equals' },
          },
        ],
      },
    },
  });

  const CODE_VERIFY_QC = `
const baseItem = $('${N.validateScript}').first().json;
const jobStatus = $json;

if (jobStatus.status !== 'COMPLETED') {
  throw new Error('RENDERING: Worker gagal merender video (' + (jobStatus.stage || jobStatus.status) + '): ' + (jobStatus.error_message || 'Unknown error'));
}

if (!jobStatus.qc || !jobStatus.qc.passed) {
  throw new Error('VIDEO_VALIDATION: Render selesai tetapi QC gagal: ' + JSON.stringify(jobStatus.qc));
}

return [{
  json: {
    ...baseItem,
    __stage: 'DRIVE_UPLOAD',
    job_id: jobStatus.job_id,
    qc: jobStatus.qc,
    artifacts: jobStatus.artifacts
  }
}];
`;
  add(codeNode(N.verifyQc, [2200, 0], CODE_VERIFY_QC));

  add({
    id: uid(),
    name: N.uploadDrive,
    type: 'n8n-nodes-base.httpRequest',
    typeVersion: 4.2,
    position: [2420, 0],
    retryOnFail: true,
    maxTries: 2,
    waitBetweenTries: 3000,
    parameters: {
      onError: 'continueErrorOutput',
      method: 'POST',
      url: '={{ ($env.WORKER_BASE_URL || "http://host.docker.internal:3001") + "/drive/upload" }}',
      sendHeaders: true,
      headerParameters: {
        parameters: [{ name: 'Content-Type', value: 'application/json' }],
      },
      sendBody: true,
      specifyBody: 'json',
      jsonBody: '={{ JSON.stringify({ content_id: $json.content_id, review_folder_id: $env.GOOGLE_DRIVE_REVIEW_FOLDER_ID }) }}',
      options: { timeout: 180000 },
    },
  });

  add(sheetsUpdateNode(N.setReview, [2640, 0], {
    content_id: '={{ $("' + N.verifyQc + '").first().json.content_id }}',
    status: '=REVIEW_PENDING',
    render_status: '=QC_PASSED',
    approval_status: '=PENDING_REVIEW',
    audio_path: '={{ $("' + N.verifyQc + '").first().json.artifacts.container.audio_path }}',
    subtitle_path: '={{ $("' + N.verifyQc + '").first().json.artifacts.container.subtitle_path }}',
    video_path: '={{ $("' + N.verifyQc + '").first().json.artifacts.container.video_path }}',
    drive_folder_id: '={{ $json.drive_folder_id }}',
    drive_file_id: '={{ $json.drive_file_id }}',
    drive_video_url: '={{ $json.drive_video_url }}',
    uploaded_at: '={{ new Date().toISOString() }}',
    cleanup_status: '=KEPT_LOCAL',
    error_stage: '=',
    error_message: '=',
    updated_at: '={{ new Date().toISOString() }}',
  }));

  add(sheetsAppendNode(N.logSuccess, [2860, 0], RUN_LOG_HEADERS, {
    run_id: '={{ $("' + N.verifyQc + '").first().json.run_id }}',
    content_id: '={{ $("' + N.verifyQc + '").first().json.content_id }}',
    stage: '=DRIVE_UPLOAD',
    started_at: '={{ $("' + N.verifyQc + '").first().json.created_at }}',
    finished_at: '={{ new Date().toISOString() }}',
    status: '=REVIEW_PENDING',
    execution_id: '={{ $execution ? $execution.id : "" }}',
    message: '={{ "Video Cimosphere berhasil dirender dan diunggah ke Google Drive: " + $("' + N.uploadDrive + '").first().json.drive_video_url }}',
  }, 'SHEET_RUN_LOG', 'RUN_LOG'));

  add({
    id: uid(),
    name: N.notifyTelegram,
    type: 'n8n-nodes-base.httpRequest',
    typeVersion: 4.2,
    position: [3080, 0],
    parameters: {
      onError: 'continueErrorOutput',
      method: 'POST',
      url: '={{ ($env.WORKER_BASE_URL || "http://host.docker.internal:3001") + "/telegram/notify" }}',
      sendHeaders: true,
      headerParameters: {
        parameters: [{ name: 'Content-Type', value: 'application/json' }],
      },
      sendBody: true,
      specifyBody: 'json',
      jsonBody: '={{ JSON.stringify({ content_id: $("' + N.verifyQc + '").first().json.content_id, topic: $("' + N.verifyQc + '").first().json.topic, duration_sec: $("' + N.verifyQc + '").first().json.duration_sec, status: "REVIEW_PENDING", drive_video_url: $("' + N.uploadDrive + '").first().json.drive_video_url, chat_id: $("' + N.verifyQc + '").first().json.chat_id, send_telegram: Boolean($("' + N.verifyQc + '").first().json.send_telegram) }) }}',
      options: { timeout: 20000 },
    },
  });

  // Error Handling Path
  const CODE_FORMAT_ERROR = `
const trig = $('${N.normInput}').first() ? $('${N.normInput}').first().json : {};
const errObj = $json.error || $json || {};
let rawMsg = String(errObj.message || errObj.error || 'Unknown workflow error');
rawMsg = rawMsg.replace(/(Bearer\\s+|sk-[a-zA-Z0-9_-]+|cimo_[a-zA-Z0-9_-]+)[a-zA-Z0-9._-]*/gi, '[REDACTED]');

let errorStage = 'LLM_GENERATION';
const stageMatch = rawMsg.match(/^(VALIDATION|LLM_GENERATION|SCRIPT_VALIDATION|VOICE_GENERATION|ASSET_PREPARATION|RENDERING|VIDEO_VALIDATION|DRIVE_UPLOAD|SHEETS_UPDATE|TELEGRAM_NOTIFICATION):/);
if (stageMatch) {
  errorStage = stageMatch[1];
} else if ($json.error_stage) {
  errorStage = String($json.error_stage);
}

return [{
  json: {
    content_id: trig.content_id || 'UNKNOWN',
    run_id: trig.run_id || ('RUN-ERR-' + Date.now()),
    created_at: trig.created_at || new Date().toISOString(),
    error_stage: errorStage,
    error_message: rawMsg.slice(0, 500),
    updated_at: new Date().toISOString()
  }
}];
`;
  add(codeNode(N.errHandler, [1980, 320], CODE_FORMAT_ERROR, 'runOnceForEachItem', false));

  add(sheetsUpdateNode(N.errSheet, [2200, 320], {
    content_id: '={{$json.content_id}}',
    status: '=FAILED',
    error_stage: '={{$json.error_stage}}',
    error_message: '={{$json.error_message}}',
    retry_stage: '={{$json.error_stage}}',
    updated_at: '={{$json.updated_at}}',
  }, false));

  add(sheetsAppendNode(N.errLog, [2420, 320], RUN_LOG_HEADERS, {
    run_id: '={{$json.run_id}}',
    content_id: '={{$json.content_id}}',
    stage: '={{$json.error_stage}}',
    started_at: '={{$json.created_at}}',
    finished_at: '={{$json.updated_at}}',
    status: '=FAILED',
    execution_id: '={{ $execution ? $execution.id : "" }}',
    message: '={{ "[" + $json.error_stage + "] " + $json.error_message }}',
  }, 'SHEET_RUN_LOG', 'RUN_LOG', false));

  // Connect main flow
  link(N.trigger, N.normInput);
  link(N.webhookTrigger, N.normInput);
  link(N.normInput, N.setGen);
  link(N.setGen, N.buildPrompt);
  link(N.buildPrompt, N.call9Router);
  link(N.call9Router, N.validateScript);
  link(N.validateScript, N.setRender);
  link(N.setRender, N.startRender);
  link(N.startRender, N.waitPoll);
  link(N.waitPoll, N.checkRender);
  link(N.checkRender, N.ifRenderDone);
  link(N.ifRenderDone, N.verifyQc, 0); // Done -> Verify QC
  link(N.ifRenderDone, N.waitPoll, 1); // Still running -> Wait 4s & Poll again
  link(N.verifyQc, N.uploadDrive);
  link(N.uploadDrive, N.setReview);
  link(N.setReview, N.logSuccess);
  link(N.logSuccess, N.notifyTelegram);

  // Connect error wires
  [
    N.setGen,
    N.buildPrompt,
    N.call9Router,
    N.validateScript,
    N.setRender,
    N.startRender,
    N.checkRender,
    N.verifyQc,
    N.uploadDrive,
    N.setReview,
  ].forEach((nodeName) => linkErr(nodeName, N.errHandler));

  link(N.errHandler, N.errSheet);
  link(N.errSheet, N.errLog);

  return {
    id: CRED_PRODUCTION_WF_ID,
    name: 'WF_CIMOSPHERE_PRODUCTION',
    nodes,
    connections: conn,
    active: true,
    settings: { executionOrder: 'v1' },
    meta: { templateCredsSetupCompleted: true },
  };
}

// =====================================================================
// 2. WF_CIMOSPHERE_WEBHOOK_INGEST (POST /webhook/cimosphere/request)
// =====================================================================
function buildWebhookIngestWorkflow() {
  const nodes = [];
  const conn = {};
  const add = (n) => nodes.push(n);
  const link = (from, to, outIdx = 0) => {
    conn[from] = conn[from] || {};
    if (!conn[from].main) conn[from].main = [[], []];
    while (conn[from].main.length <= outIdx) conn[from].main.push([]);
    conn[from].main[outIdx].push({ node: to, type: 'main', index: 0 });
  };

  const N = {
    webhook: '[WEBHOOK] POST /webhook/cimosphere/request',
    validate: '[AUTH & VALIDATE] Verify Token, User, Payload & Idempotency',
    ifValid: '[GATE] Request Valid?',
    ifDedup: '[GATE] Is New Job?',
    upsertLocalStore: '[STORE] Upsert QUEUED Row in 49-Col Sheet Store',
    enqueueSheet: '[SHEETS] Append QUEUED Row to CONTENT_QUEUE',
    respondOk: '[RESPONSE] 200 Accepted (QUEUED)',
    restorePayload: '[CONTEXT] Prepare Production Payload',
    triggerAsync: '[ASYNC] Execute WF_CIMOSPHERE_PRODUCTION',
    respondDedup: '[RESPONSE] 200 Deduplicated',
    respondReject: '[RESPONSE] Reject Invalid/Unauthorized Request',
  };

  add({
    id: uid(),
    name: N.webhook,
    type: 'n8n-nodes-base.webhook',
    typeVersion: 2,
    position: [0, 0],
    webhookId: 'cimosphere-request-webhook',
    parameters: {
      httpMethod: 'POST',
      path: 'cimosphere/request',
      responseMode: 'responseNode',
      options: {},
    },
  });

  const CODE_VALIDATE_WEBHOOK = `
const headers = $json.headers || {};
const body = $json.body || $json || {};

// 1. Header Authentication (X-Cimosphere-Token)
const providedToken = String(
  headers['x-cimosphere-token'] ||
  headers['X-Cimosphere-Token'] ||
  ''
).trim();
const expectedToken = String($env.N8N_WEBHOOK_TOKEN || $env.HERMES_N8N_WEBHOOK_TOKEN || '').trim();

if (!expectedToken || !providedToken || providedToken !== expectedToken) {
  return [{
    json: {
      __valid: false,
      __httpStatus: 401,
      responseBody: {
        success: false,
        error_stage: 'VALIDATION',
        error: 'Unauthorized: invalid or missing X-Cimosphere-Token header.'
      }
    }
  }];
}

// 2. Telegram User Authorization
const allowedRaw = String($env.TELEGRAM_ALLOWED_USER_IDS || '').trim();
const allowedUsers = allowedRaw.split(',').map(s => s.trim()).filter(Boolean);
const userId = String(body.user_id || '').trim();
const chatId = String(body.chat_id || userId).trim();

if (!userId || (allowedUsers.length > 0 && !allowedUsers.includes(userId))) {
  return [{
    json: {
      __valid: false,
      __httpStatus: 403,
      responseBody: {
        success: false,
        error_stage: 'VALIDATION',
        error: 'Forbidden: Telegram user_id is not authorized to submit Cimosphere production jobs.'
      }
    }
  }];
}

// 3. Payload & Duration Validation (60 - 120 seconds)
const content = body.content || {};
const topic = String(content.topic || '').trim();
const durationSec = Number(content.duration_sec);
const audience = String(content.audience || 'Pemula').trim();
const angle = String(content.angle || ('Penjelasan untuk ' + audience.toLowerCase())).trim();
const language = String(content.language || 'id').trim();
const tone = String(content.tone || 'Edukasi santai').trim();
const cta = String(content.cta || 'Ikuti Cimosphere untuk belajar AI').trim();

const errors = [];
if (!topic || topic.length < 3) errors.push('content.topic wajib diisi (minimal 3 karakter)');
if (!Number.isFinite(durationSec) || durationSec < 60 || durationSec > 120) {
  errors.push('content.duration_sec wajib bernilai antara 60 hingga 120 detik');
}
if (!audience) errors.push('content.audience wajib diisi');
if (!language) errors.push('content.language wajib diisi');

if (errors.length > 0) {
  return [{
    json: {
      __valid: false,
      __httpStatus: 400,
      responseBody: {
        success: false,
        error_stage: 'VALIDATION',
        error: errors.join('; ')
      }
    }
  }];
}

// 4. Idempotency & Unique Content ID Generation via workflow static data
const state = $getWorkflowStaticData('global');
if (!state.counter) state.counter = 0;
if (!state.recent) state.recent = {};

const dedupKey = [userId, topic.toLowerCase(), String(durationSec), audience.toLowerCase()].join('|');
const nowMs = Date.now();
const existingEntry = state.recent[dedupKey];

if (existingEntry && (nowMs - existingEntry.timestampMs) < 120000 && !body.force_new) {
  return [{
    json: {
      __valid: true,
      __deduplicated: true,
      __httpStatus: 200,
      content_id: existingEntry.content_id,
      responseBody: {
        success: true,
        deduplicated: true,
        content_id: existingEntry.content_id,
        status: 'QUEUED',
        message: 'Permintaan identik sudah ada dalam antrean produksi.'
      }
    }
  }];
}

state.counter = Math.max(Number(state.counter || 1), 1) + 1;
const reqId = String(body.content_id || (body.content && body.content.content_id) || '').trim();
const contentId = reqId && /^(CIM|EDU)-[A-Za-z0-9_-]+$/i.test(reqId)
  ? reqId.toUpperCase()
  : 'CIM-' + String(state.counter).padStart(3, '0');

state.recent[dedupKey] = { content_id: contentId, timestampMs: nowMs };

const nowIso = new Date().toISOString();
const randHex = Math.floor(Math.random() * 0xffffff).toString(16).padStart(6, '0');
const runId = contentId + '-' + nowMs + '-' + randHex;
const sourceNotes = String(content.source_notes || body.source_notes || ('Triggered via ' + (body.source || 'hermes_telegram'))).trim();
const visualStyle = String(content.visual_style || 'hybrid_technology_explainer').trim();
const customSections = Array.isArray(content.custom_sections) ? content.custom_sections : null;

return [{
  json: {
    __valid: true,
    __deduplicated: false,
    __httpStatus: 200,
    content_id: contentId,
    row_number: body.row_number || content.row_number || null,
    run_id: runId,
    status: 'QUEUED',
    topic,
    angle,
    audience,
    language,
    duration_sec: durationSec,
    tone,
    cta,
    source_notes: sourceNotes,
    visual_style: visualStyle,
    custom_sections: customSections,
    chat_id: chatId,
    user_id: userId,
    send_telegram: body.send_telegram !== false,
    created_at: nowIso,
    updated_at: nowIso,
    responseBody: {
      success: true,
      content_id: contentId,
      status: 'QUEUED',
      progress_percent: 8,
      message: 'Permintaan produksi berhasil masuk antrean.'
    }
  }
}];
`;
  add(codeNode(N.validate, [240, 0], CODE_VALIDATE_WEBHOOK, 'runOnceForEachItem', false));

  add({
    id: uid(),
    name: N.ifValid,
    type: 'n8n-nodes-base.if',
    typeVersion: 2,
    position: [480, 0],
    parameters: {
      conditions: {
        options: { caseSensitive: true, leftValue: '', typeValidation: 'loose' },
        conditions: [
          {
            id: uid(),
            leftValue: '={{$json.__valid}}',
            rightValue: true,
            operator: { type: 'boolean', operation: 'equals' },
          },
        ],
      },
    },
  });

  add({
    id: uid(),
    name: N.ifDedup,
    type: 'n8n-nodes-base.if',
    typeVersion: 2,
    position: [700, -80],
    parameters: {
      conditions: {
        options: { caseSensitive: true, leftValue: '', typeValidation: 'loose' },
        conditions: [
          {
            id: uid(),
            leftValue: '={{$json.__deduplicated}}',
            rightValue: false,
            operator: { type: 'boolean', operation: 'equals' },
          },
        ],
      },
    },
  });

  add({
    id: uid(),
    name: N.upsertLocalStore,
    type: 'n8n-nodes-base.httpRequest',
    typeVersion: 4.2,
    position: [840, -140],
    alwaysOutputData: true,
    onError: 'continueRegularOutput',
    parameters: {
      onError: 'continueRegularOutput',
      method: 'POST',
      url: '={{ ($env.WORKER_BASE_URL || "http://host.docker.internal:3001") + "/sheets/upsert" }}',
      sendHeaders: true,
      headerParameters: {
        parameters: [{ name: 'Content-Type', value: 'application/json' }],
      },
      sendBody: true,
      specifyBody: 'json',
      jsonBody: '={{ JSON.stringify({ content_id: $json.content_id, row_number: $json.row_number, status: "QUEUED", topic: $json.topic, angle: $json.angle, audience: $json.audience, language: $json.language, duration_sec: String($json.duration_sec), tone: $json.tone, cta: $json.cta, source_notes: $json.source_notes, visual_style: $json.visual_style, voice: "id-ID-ArdiNeural", publish_youtube: "FALSE", publish_tiktok: "FALSE", approval_status: "PENDING_REVIEW", cleanup_status: "KEPT_LOCAL", telegram_message_id: $json.chat_id + ":" + $json.user_id, created_at: $json.created_at, updated_at: $json.updated_at }) }}',
      options: { timeout: 10000 },
    },
  });

  add(sheetsAppendNode(N.enqueueSheet, [1020, -140], CONTENT_QUEUE_HEADERS, {
    content_id: '={{ $("' + N.validate + '").first().json.content_id }}',
    status: '=QUEUED',
    topic: '={{ $("' + N.validate + '").first().json.topic }}',
    angle: '={{ $("' + N.validate + '").first().json.angle }}',
    audience: '={{ $("' + N.validate + '").first().json.audience }}',
    language: '={{ $("' + N.validate + '").first().json.language }}',
    duration_sec: '={{ String($("' + N.validate + '").first().json.duration_sec) }}',
    tone: '={{ $("' + N.validate + '").first().json.tone }}',
    cta: '={{ $("' + N.validate + '").first().json.cta }}',
    source_notes: '={{ $("' + N.validate + '").first().json.source_notes }}',
    visual_style: '={{ $("' + N.validate + '").first().json.visual_style }}',
    voice: '=id-ID-ArdiNeural',
    publish_youtube: '=FALSE',
    publish_tiktok: '=FALSE',
    approval_status: '=PENDING_REVIEW',
    cleanup_status: '=KEPT_LOCAL',
    telegram_message_id: '={{ $("' + N.validate + '").first().json.chat_id + ":" + $("' + N.validate + '").first().json.user_id }}',
    created_at: '={{ $("' + N.validate + '").first().json.created_at }}',
    updated_at: '={{ $("' + N.validate + '").first().json.updated_at }}',
  }, 'SHEET_QUEUE', 'CONTENT_QUEUE', false));

  add({
    id: uid(),
    name: N.respondOk,
    type: 'n8n-nodes-base.respondToWebhook',
    typeVersion: 1.1,
    position: [1180, -140],
    parameters: {
      respondWith: 'json',
      responseBody: '={{ JSON.stringify($("' + N.validate + '").first().json.responseBody) }}',
      options: {
        responseCode: 200,
      },
    },
  });

  add(codeNode(
    N.restorePayload,
    [1400, -140],
    `const v = $('${N.validate}').first().json;\nreturn [{ json: v }];`,
    'runOnceForAllItems',
    false
  ));

  add({
    id: uid(),
    name: N.triggerAsync,
    type: 'n8n-nodes-base.httpRequest',
    typeVersion: 4.2,
    position: [1620, -140],
    parameters: {
      onError: 'continueErrorOutput',
      method: 'POST',
      url: 'http://localhost:5678/webhook/cimosphere/produce',
      sendHeaders: true,
      headerParameters: {
        parameters: [{ name: 'Content-Type', value: 'application/json' }],
      },
      sendBody: true,
      specifyBody: 'json',
      jsonBody: '={{ JSON.stringify($json) }}',
      options: { timeout: 15000 },
    },
  });

  add({
    id: uid(),
    name: N.respondDedup,
    type: 'n8n-nodes-base.respondToWebhook',
    typeVersion: 1.1,
    position: [940, 20],
    parameters: {
      respondWith: 'json',
      responseBody: '={{ JSON.stringify($json.responseBody) }}',
      options: {
        responseCode: 200,
      },
    },
  });

  add({
    id: uid(),
    name: N.respondReject,
    type: 'n8n-nodes-base.respondToWebhook',
    typeVersion: 1.1,
    position: [700, 180],
    parameters: {
      respondWith: 'json',
      responseBody: '={{ JSON.stringify($json.responseBody) }}',
      options: {
        responseCode: '={{ $json.__httpStatus || 400 }}',
      },
    },
  });

  link(N.webhook, N.validate);
  link(N.validate, N.ifValid);
  link(N.ifValid, N.ifDedup, 0);
  link(N.ifValid, N.respondReject, 1);
  link(N.ifDedup, N.upsertLocalStore, 0);
  link(N.ifDedup, N.respondDedup, 1);
  link(N.upsertLocalStore, N.enqueueSheet);
  link(N.enqueueSheet, N.respondOk);
  link(N.respondOk, N.restorePayload);
  link(N.restorePayload, N.triggerAsync);

  return {
    id: CRED_INGEST_WF_ID,
    name: 'WF_CIMOSPHERE_WEBHOOK_INGEST',
    nodes,
    connections: conn,
    active: true,
    settings: { executionOrder: 'v1' },
    meta: { templateCredsSetupCompleted: true },
  };
}

// =====================================================================
// 3. WF_CIMOSPHERE_STATUS (GET /webhook/cimosphere/status)
// =====================================================================
function buildStatusWorkflow() {
  const nodes = [];
  const conn = {};
  const add = (n) => nodes.push(n);
  const link = (from, to, outIdx = 0) => {
    conn[from] = conn[from] || {};
    if (!conn[from].main) conn[from].main = [[], []];
    while (conn[from].main.length <= outIdx) conn[from].main.push([]);
    conn[from].main[outIdx].push({ node: to, type: 'main', index: 0 });
  };

  const N = {
    webhook: '[WEBHOOK] GET /webhook/cimosphere/status',
    validate: '[AUTH] Verify Token & Query Param',
    ifValid: '[GATE] Valid Status Query?',
    readSheet: '[SHEETS] Read CONTENT_QUEUE Row',
    formatResp: '[FORMAT] Build Status Response',
    respondOk: '[RESPONSE] Return Status JSON',
    respondErr: '[RESPONSE] Reject Unauthorized/Invalid',
  };

  add({
    id: uid(),
    name: N.webhook,
    type: 'n8n-nodes-base.webhook',
    typeVersion: 2,
    position: [0, 0],
    webhookId: 'cimosphere-status-webhook',
    parameters: {
      httpMethod: 'GET',
      path: 'cimosphere/status',
      responseMode: 'responseNode',
      options: {},
    },
  });

  const CODE_VALIDATE_STATUS = `
const headers = $json.headers || {};
const query = $json.query || {};

const providedToken = String(
  headers['x-cimosphere-token'] ||
  headers['X-Cimosphere-Token'] ||
  ''
).trim();
const expectedToken = String($env.N8N_WEBHOOK_TOKEN || $env.HERMES_N8N_WEBHOOK_TOKEN || '').trim();

if (!expectedToken || !providedToken || providedToken !== expectedToken) {
  return [{
    json: {
      __valid: false,
      __httpStatus: 401,
      responseBody: {
        success: false,
        error: 'Unauthorized: invalid or missing X-Cimosphere-Token header.'
      }
    }
  }];
}

const contentId = String(query.content_id || '').trim();
if (!contentId) {
  return [{
    json: {
      __valid: false,
      __httpStatus: 400,
      responseBody: {
        success: false,
        error: 'Missing required query parameter: content_id'
      }
    }
  }];
}

return [{
  json: {
    __valid: true,
    content_id: contentId
  }
}];
`;
  add(codeNode(N.validate, [220, 0], CODE_VALIDATE_STATUS, 'runOnceForEachItem', false));

  add({
    id: uid(),
    name: N.ifValid,
    type: 'n8n-nodes-base.if',
    typeVersion: 2,
    position: [440, 0],
    parameters: {
      conditions: {
        options: { caseSensitive: true, leftValue: '', typeValidation: 'loose' },
        conditions: [
          {
            id: uid(),
            leftValue: '={{$json.__valid}}',
            rightValue: true,
            operator: { type: 'boolean', operation: 'equals' },
          },
        ],
      },
    },
  });

  add({
    id: uid(),
    name: N.readSheet,
    type: 'n8n-nodes-base.httpRequest',
    typeVersion: 4.2,
    position: [660, -80],
    alwaysOutputData: true,
    onError: 'continueRegularOutput',
    parameters: {
      onError: 'continueRegularOutput',
      method: 'GET',
      url: '={{ ($env.WORKER_BASE_URL || "http://host.docker.internal:3001") + "/sheets/status?content_id=" + encodeURIComponent($json.content_id) }}',
      options: { timeout: 10000 },
    },
  });

  const CODE_FORMAT_STATUS = `
const requestedId = $('${N.validate}').first().json.content_id;
const row = $json || {};

if (!row.content_id || row.success === false) {
  return [{
    json: {
      __httpStatus: 404,
      responseBody: {
        success: false,
        content_id: requestedId,
        error: 'Content ID not found in CONTENT_QUEUE'
      }
    }
  }];
}

const statusToStage = {
  DRAFT: 'DRAFT',
  QUEUED: 'QUEUED',
  GENERATING: 'LLM_GENERATION',
  RENDERING: row.stage || 'RENDERING',
  REVIEW_PENDING: 'COMPLETED_IN_DRIVE_REVIEW',
  APPROVED: 'APPROVED',
  REJECTED: 'REJECTED',
  FAILED: row.error_stage || 'FAILED'
};

return [{
  json: {
    __httpStatus: 200,
    responseBody: {
      success: true,
      row_number: row.row_number || null,
      content_id: row.content_id,
      topic: row.topic || '',
      duration_sec: Number(row.duration_sec || 0),
      status: row.status || 'UNKNOWN',
      stage: statusToStage[row.status] || row.stage || row.status || 'UNKNOWN',
      progress_percent: typeof row.progress_percent === 'number' ? row.progress_percent : (row.status === 'REVIEW_PENDING' ? 100 : 0),
      progress_detail: row.progress_detail || '',
      visual_style: row.visual_style || '',
      export_video_path: row.export_video_path || null,
      approval_status: row.approval_status || '',
      drive_folder_id: row.drive_folder_id || '',
      drive_file_id: row.drive_file_id || '',
      drive_video_url: row.drive_video_url || '',
      error_stage: row.error_stage || null,
      error_message: row.error_message || null,
      created_at: row.created_at || null,
      updated_at: row.updated_at || null
    }
  }
}];
`;
  add(codeNode(N.formatResp, [880, -80], CODE_FORMAT_STATUS, 'runOnceForEachItem', false));

  add({
    id: uid(),
    name: N.respondOk,
    type: 'n8n-nodes-base.respondToWebhook',
    typeVersion: 1.1,
    position: [1100, -80],
    parameters: {
      respondWith: 'json',
      responseBody: '={{ JSON.stringify($json.responseBody) }}',
      options: {
        responseCode: '={{ $json.__httpStatus || 200 }}',
      },
    },
  });

  add({
    id: uid(),
    name: N.respondErr,
    type: 'n8n-nodes-base.respondToWebhook',
    typeVersion: 1.1,
    position: [660, 140],
    parameters: {
      respondWith: 'json',
      responseBody: '={{ JSON.stringify($json.responseBody) }}',
      options: {
        responseCode: '={{ $json.__httpStatus || 401 }}',
      },
    },
  });

  link(N.webhook, N.validate);
  link(N.validate, N.ifValid);
  link(N.ifValid, N.readSheet, 0);
  link(N.ifValid, N.respondErr, 1);
  link(N.readSheet, N.formatResp);
  link(N.formatResp, N.respondOk);

  return {
    id: CRED_STATUS_WF_ID,
    name: 'WF_CIMOSPHERE_STATUS',
    nodes,
    connections: conn,
    active: true,
    settings: { executionOrder: 'v1' },
    meta: { templateCredsSetupCompleted: true },
  };
}

function main() {
  const workflows = [
    { file: 'WF_CIMOSPHERE_PRODUCTION.json', data: buildProductionWorkflow() },
    { file: 'WF_CIMOSPHERE_WEBHOOK_INGEST.json', data: buildWebhookIngestWorkflow() },
    { file: 'WF_CIMOSPHERE_STATUS.json', data: buildStatusWorkflow() },
  ];

  for (const wf of workflows) {
    const jsonStr = JSON.stringify(wf.data, null, 2);
    fs.writeFileSync(path.join(OUT_N8N, wf.file), jsonStr, 'utf8');
    fs.writeFileSync(path.join(OUT_WORKFLOWS, wf.file), jsonStr, 'utf8');
    console.log(`Generated ${wf.file} (${wf.data.nodes.length} nodes)`);
  }
}

main();
