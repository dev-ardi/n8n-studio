#!/usr/bin/env node
'use strict';

/**
 * Generates and imports the 7 executable Clip-Motion n8n workflows (`WF-CLIP-001` .. `WF-CLIP-007`)
 * into `clip-motion/workflows/` (and mirrors to `workflows/`), then deploys & activates them via n8n REST API.
 * Preserves all existing Interactive Video workflows (`WF_CIMOSPHERE_*`).
 */

const fs = require('fs');
const path = require('path');
const http = require('http');
const crypto = require('crypto');

const ROOT_DIR = path.resolve(__dirname, '..', '..');
const CLIP_WF_DIR = path.join(ROOT_DIR, 'clip-motion', 'workflows');
const ROOT_WF_DIR = path.join(ROOT_DIR, 'workflows');
fs.mkdirSync(CLIP_WF_DIR, { recursive: true });
fs.mkdirSync(ROOT_WF_DIR, { recursive: true });

const uid = () => crypto.randomUUID();

function buildStageWorkflow({
  fileName,
  wfName,
  webhookPath,
  webhookId,
  workerEndpoint,
  stageLabel,
  nextWebhookPath = null,
  isIntake = false,
}) {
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
    webhook: `[WEBHOOK] POST /webhook/${webhookPath}`,
    validate: `[VALIDATE] ${stageLabel} Input`,
    callWorker: `[WORKER] POST ${workerEndpoint}`,
    respond: `[RESPONSE] Return ${stageLabel} Result`,
    triggerNext: nextWebhookPath ? `[CHAIN] Trigger /webhook/${nextWebhookPath}` : null,
  };

  add({
    id: uid(),
    name: N.webhook,
    type: 'n8n-nodes-base.webhook',
    typeVersion: 2,
    position: [0, 0],
    webhookId,
    parameters: {
      httpMethod: 'POST',
      path: webhookPath,
      responseMode: 'responseNode',
      options: {},
    },
  });

  const validateJs = isIntake
    ? `
const raw = $input.first().json || {};
const headers = raw.headers || {};
const body = raw.body || raw;
const token = String(headers['x-cimosphere-token'] || headers['X-Cimosphere-Token'] || body.token || '').trim();
const expected = String($env.N8N_WEBHOOK_TOKEN || $env.HERMES_N8N_WEBHOOK_TOKEN || '').trim();
if (expected && token && token !== expected) {
  throw new Error('UNAUTHORIZED: Invalid X-Cimosphere-Token header');
}
const sourceUrl = String(body.source_url || body.url || body.telegram_attachment_path || body.telegram_file_id || '').trim();
if (!sourceUrl) {
  throw new Error('INTAKE_VALIDATION: source_url, telegram_file_id, or telegram_attachment_path is required');
}
return [{
  json: {
    source_url: String(body.source_url || body.url || ''),
    telegram_file_id: String(body.telegram_file_id || ''),
    telegram_attachment_path: String(body.telegram_attachment_path || ''),
    manual_timestamps: body.manual_timestamps || body.timestamps || null,
    job_id: body.job_id || '',
    max_clips: Number(body.max_clips || 3),
    design_preset: String(body.design_preset || body.preset || 'auto'),
    min_duration_sec: Number(body.min_duration_sec || 12),
    max_duration_sec: Number(body.max_duration_sec || 60),
    language: String(body.language || ''),
    chat_id: String(body.chat_id || ''),
    user_id: String(body.user_id || ''),
    send_telegram: body.send_telegram !== false,
    auto_chain: body.auto_chain !== false,
    force_new: Boolean(body.force_new),
    simulate_upload_failure: Boolean(body.simulate_upload_failure),
    cleanup_local_export: Boolean(body.cleanup_local_export),
    cleanup_downloaded_source: body.cleanup_downloaded_source !== false,
  }
}];`
    : `
const raw = $input.first().json || {};
const body = raw.body || raw;
if (!body.job_id) {
  throw new Error('${stageLabel}: job_id is required');
}
return [{ json: body }];`;

  add({
    id: uid(),
    name: N.validate,
    type: 'n8n-nodes-base.code',
    typeVersion: 2,
    position: [240, 0],
    parameters: {
      mode: 'runOnceForAllItems',
      jsCode: validateJs,
    },
  });

  add({
    id: uid(),
    name: N.callWorker,
    type: 'n8n-nodes-base.httpRequest',
    typeVersion: 4.2,
    position: [500, 0],
    retryOnFail: true,
    maxTries: 2,
    waitBetweenTries: 2000,
    parameters: {
      method: 'POST',
      url: `={{ ($env.WORKER_BASE_URL || "http://host.docker.internal:3001") + "${workerEndpoint}" }}`,
      sendHeaders: true,
      headerParameters: {
        parameters: [{ name: 'Content-Type', value: 'application/json' }],
      },
      sendBody: true,
      specifyBody: 'json',
      jsonBody: '={{ JSON.stringify($json) }}',
      options: { timeout: 300000 },
    },
  });

  add({
    id: uid(),
    name: N.respond,
    type: 'n8n-nodes-base.respondToWebhook',
    typeVersion: 1.1,
    position: [760, 0],
    parameters: {
      respondWith: 'json',
      responseBody: '={{ JSON.stringify($json) }}',
      options: { responseCode: 200 },
    },
  });

  link(N.webhook, N.validate);
  link(N.validate, N.callWorker);
  link(N.callWorker, N.respond);

  if (nextWebhookPath && N.triggerNext) {
    add({
      id: uid(),
      name: N.triggerNext,
      type: 'n8n-nodes-base.httpRequest',
      typeVersion: 4.2,
      position: [1020, 0],
      parameters: {
        onError: 'continueRegularOutput',
        method: 'POST',
        url: `={{ "http://127.0.0.1:5678/webhook/${nextWebhookPath}" }}`,
        sendHeaders: true,
        headerParameters: {
          parameters: [{ name: 'Content-Type', value: 'application/json' }],
        },
        sendBody: true,
        specifyBody: 'json',
        jsonBody: `={{ JSON.stringify({ job_id: $("${N.callWorker}").first().json.job_id, source_url: $("${N.validate}").first().json.source_url, max_clips: $("${N.validate}").first().json.max_clips, design_preset: $("${N.validate}").first().json.design_preset, language: $("${N.validate}").first().json.language, chat_id: $("${N.validate}").first().json.chat_id, send_telegram: $("${N.validate}").first().json.send_telegram, auto_chain: $("${N.validate}").first().json.auto_chain }) }}`,
        options: { timeout: 300000 },
      },
    });

    if (isIntake) {
      // Only chain next workflow automatically when auto_chain !== false and not deduplicated
      const gateName = '[GATE] Auto Chain Enabled?';
      add({
        id: uid(),
        name: gateName,
        type: 'n8n-nodes-base.if',
        typeVersion: 2,
        position: [900, 140],
        parameters: {
          conditions: {
            options: { caseSensitive: true, leftValue: '', typeValidation: 'loose' },
            combinator: 'and',
            conditions: [
              {
                id: uid(),
                leftValue: `={{ $("${N.validate}").first().json.auto_chain }}`,
                rightValue: true,
                operator: { type: 'boolean', operation: 'true', singleValue: true },
              },
              {
                id: uid(),
                leftValue: `={{ Boolean($("${N.callWorker}").first().json.deduplicated) }}`,
                rightValue: false,
                operator: { type: 'boolean', operation: 'false', singleValue: true },
              },
            ],
          },
        },
      });
      link(N.respond, gateName);
      link(gateName, N.triggerNext, 0);
    } else {
      const gateName = '[GATE] Continue Pipeline Chain?';
      add({
        id: uid(),
        name: gateName,
        type: 'n8n-nodes-base.if',
        typeVersion: 2,
        position: [900, 140],
        parameters: {
          conditions: {
            options: { caseSensitive: true, leftValue: '', typeValidation: 'loose' },
            combinator: 'and',
            conditions: [
              {
                id: uid(),
                leftValue: `={{ $("${N.validate}").first().json.auto_chain !== false }}`,
                rightValue: true,
                operator: { type: 'boolean', operation: 'true', singleValue: true },
              },
              {
                id: uid(),
                leftValue: `={{ Boolean($("${N.callWorker}").first().json.success) }}`,
                rightValue: true,
                operator: { type: 'boolean', operation: 'true', singleValue: true },
              },
            ],
          },
        },
      });
      link(N.respond, gateName);
      link(gateName, N.triggerNext, 0);
    }
  }

  const wfObj = {
    name: wfName,
    nodes,
    connections: conn,
    settings: { executionOrder: 'v1' },
  };

  fs.writeFileSync(path.join(CLIP_WF_DIR, fileName), JSON.stringify(wfObj, null, 2), 'utf8');
  fs.writeFileSync(path.join(ROOT_WF_DIR, fileName), JSON.stringify(wfObj, null, 2), 'utf8');
  return wfObj;
}

const WORKFLOW_SPECS = [
  {
    fileName: 'WF-CLIP-001-intake.json',
    wfName: 'WF-CLIP-001 — Telegram Intake',
    webhookPath: 'clip-motion/intake',
    webhookId: 'wf-clip-001-intake-wh',
    workerEndpoint: '/clip/intake',
    stageLabel: 'WF-CLIP-001 Intake',
    nextWebhookPath: 'clip-motion/acquire',
    isIntake: true,
  },
  {
    fileName: 'WF-CLIP-002-acquisition.json',
    wfName: 'WF-CLIP-002 — Source Acquisition',
    webhookPath: 'clip-motion/acquire',
    webhookId: 'wf-clip-002-acquire-wh',
    workerEndpoint: '/clip/acquire',
    stageLabel: 'WF-CLIP-002 Acquisition',
    nextWebhookPath: 'clip-motion/analyze',
  },
  {
    fileName: 'WF-CLIP-003-analysis.json',
    wfName: 'WF-CLIP-003 — Transcription & Analysis',
    webhookPath: 'clip-motion/analyze',
    webhookId: 'wf-clip-003-analyze-wh',
    workerEndpoint: '/clip/transcribe',
    stageLabel: 'WF-CLIP-003 Analysis',
    nextWebhookPath: 'clip-motion/highlights',
  },
  {
    fileName: 'WF-CLIP-004-highlight-detection.json',
    wfName: 'WF-CLIP-004 — Highlight Detection',
    webhookPath: 'clip-motion/highlights',
    webhookId: 'wf-clip-004-highlights-wh',
    workerEndpoint: '/clip/highlights',
    stageLabel: 'WF-CLIP-004 Highlight Detection',
    nextWebhookPath: 'clip-motion/render',
  },
  {
    fileName: 'WF-CLIP-005-rendering.json',
    wfName: 'WF-CLIP-005 — Rendering',
    webhookPath: 'clip-motion/render',
    webhookId: 'wf-clip-005-render-wh',
    workerEndpoint: '/clip/render',
    stageLabel: 'WF-CLIP-005 Rendering',
    nextWebhookPath: 'clip-motion/qc',
  },
  {
    fileName: 'WF-CLIP-006-quality-control.json',
    wfName: 'WF-CLIP-006 — Quality Control',
    webhookPath: 'clip-motion/qc',
    webhookId: 'wf-clip-006-qc-wh',
    workerEndpoint: '/clip/qc',
    stageLabel: 'WF-CLIP-006 Quality Control',
    nextWebhookPath: 'clip-motion/deliver',
  },
  {
    fileName: 'WF-CLIP-007-delivery.json',
    wfName: 'WF-CLIP-007 — Delivery',
    webhookPath: 'clip-motion/deliver',
    webhookId: 'wf-clip-007-deliver-wh',
    workerEndpoint: '/clip/deliver',
    stageLabel: 'WF-CLIP-007 Delivery',
    nextWebhookPath: null,
  },
];

function n8nApiRequest(method, apiPath, apiKey, bodyObj = null) {
  return new Promise((resolve, reject) => {
    const payload = bodyObj ? JSON.stringify(bodyObj) : null;
    const headers = {
      'X-N8N-API-KEY': apiKey,
      Accept: 'application/json',
    };
    if (payload) {
      headers['Content-Type'] = 'application/json';
      headers['Content-Length'] = Buffer.byteLength(payload);
    }
    const req = http.request(
      {
        hostname: '127.0.0.1',
        port: 5678,
        path: apiPath,
        method,
        headers,
      },
      (res) => {
        let raw = '';
        res.on('data', (c) => { raw += c.toString(); });
        res.on('end', () => {
          try {
            resolve({ statusCode: res.statusCode, data: raw ? JSON.parse(raw) : {} });
          } catch (_) {
            resolve({ statusCode: res.statusCode, raw });
          }
        });
      }
    );
    req.on('error', reject);
    if (payload) req.write(payload);
    req.end();
  });
}

async function deployAllWorkflows() {
  const envTxt = fs.readFileSync(path.join(ROOT_DIR, '.env'), 'utf8');
  const m = envTxt.match(/^N8N_API_KEY=(.*)$/m);
  const apiKey = m ? m[1].trim().replace(/^["']|["']$/g, '') : '';

  const built = WORKFLOW_SPECS.map(buildStageWorkflow);
  if (!apiKey) {
    console.log('BUILT_ONLY (no N8N_API_KEY)');
    return;
  }

  const listRes = await n8nApiRequest('GET', '/api/v1/workflows', apiKey);
  const existingList = (listRes.data && listRes.data.data) || [];

  const deployed = [];
  for (const wf of built) {
    const match = existingList.find((w) => w.name === wf.name);
    let wfId;
    if (match) {
      wfId = match.id;
      await n8nApiRequest('PUT', `/api/v1/workflows/${wfId}`, apiKey, wf);
    } else {
      const created = await n8nApiRequest('POST', '/api/v1/workflows', apiKey, wf);
      wfId = created.data && created.data.id;
    }
    if (wfId) {
      await n8nApiRequest('POST', `/api/v1/workflows/${wfId}/activate`, apiKey);
      deployed.push({ name: wf.name, id: wfId, active: true });
    }
  }
  console.log('DEPLOYED_CLIP_WORKFLOWS:', JSON.stringify(deployed, null, 2));
}

deployAllWorkflows().catch((err) => {
  console.error('DEPLOY_ERROR:', err.message);
  process.exit(1);
});
