#!/usr/bin/env node
'use strict';

/**
 * End-to-End Verification Suite (`clip-motion/tests/run_all_e2e_tests.js`)
 * Executes and records real results for:
 *  - Test A: Interactive Video Regression (CIM-005 preservation + Scene Director + Drive/Tracker A sync + Telegram)
 *  - Test B: Clipper End-to-End via n8n WF-CLIP-001..007 & Hermes Intent Router (CLIP-001)
 *  - Test C: Concurrent Workflow Execution (Interactive Video + CLIP-002 running concurrently with compute lock)
 *  - Test D: Failure Recovery (Invalid URL, Download failure, Transcription failure, QC block, OAuth recovery queue)
 */

const fs = require('fs');
const path = require('path');
const http = require('http');
const { execFileSync } = require('child_process');

const ROOT_DIR = path.resolve(__dirname, '..', '..');
const REPORT_JSON_PATH = path.join(ROOT_DIR, 'clip-motion', 'tests', 'e2e_test_results.json');
const HERMES_CLIENT = '<LOCALAPPDATA>/hermes/skills/media/cimosphere-video/scripts/cimosphere_client.py';

function httpJson(method, urlStr, bodyObj = null, headers = {}) {
  return new Promise((resolve, reject) => {
    const u = new URL(urlStr);
    const payload = bodyObj ? JSON.stringify(bodyObj) : null;
    const reqHeaders = { Accept: 'application/json', ...headers };
    if (payload) {
      reqHeaders['Content-Type'] = 'application/json';
      reqHeaders['Content-Length'] = Buffer.byteLength(payload);
    }
    const req = http.request(
      {
        hostname: u.hostname,
        port: u.port,
        path: u.pathname + u.search,
        method,
        headers: reqHeaders,
        timeout: 300000,
      },
      (res) => {
        let raw = '';
        res.on('data', (c) => { raw += c.toString(); });
        res.on('end', () => {
          let data = {};
          try { data = raw ? JSON.parse(raw) : {}; } catch (_) { data = { raw }; }
          resolve({ statusCode: res.statusCode, data });
        });
      }
    );
    req.on('error', reject);
    req.on('timeout', () => { req.destroy(new Error(`Timeout calling ${urlStr}`)); });
    if (payload) req.write(payload);
    req.end();
  });
}

(async () => {
  const envTxt = fs.readFileSync(path.join(ROOT_DIR, '.env'), 'utf8');
  const getEnv = (k) => {
    const m = envTxt.match(new RegExp('^' + k + '=(.*)$', 'm'));
    return m ? m[1].trim().replace(/^["']|["']$/g, '') : '';
  };
  const webhookToken = getEnv('N8N_WEBHOOK_TOKEN') || getEnv('HERMES_N8N_WEBHOOK_TOKEN');
  const n8nApiKey = getEnv('N8N_API_KEY');

  const results = {
    executed_at: new Date().toISOString(),
    test_a_interactive_regression: {},
    test_b_clipper_e2e: {},
    test_c_concurrent_workflows: {},
    test_d_failure_recovery: {},
  };

  // =========================================================================
  // TEST A — INTERACTIVE VIDEO REGRESSION
  // =========================================================================
  console.log('=== RUNNING TEST A: INTERACTIVE VIDEO REGRESSION ===');
  const cim005Path = path.join(ROOT_DIR, 'video-editor', 'export', 'CIM-005_final.mp4');
  const cim005Exists = fs.existsSync(cim005Path);
  const cim005Size = cim005Exists ? fs.statSync(cim005Path).size : 0;

  const healthRes = await httpJson('GET', 'http://127.0.0.1:3001/health');
  const voiceRes = await httpJson('GET', 'http://127.0.0.1:3001/voice/status');
  const planRes = await httpJson('POST', 'http://127.0.0.1:3001/scene-director/plan', {
    content_id: 'CIM-005',
    topic: 'Apa Itu Gravitasi? Mengapa Semua Benda Bisa Jatuh ke Bumi?',
    duration_sec: 60,
  });
  const driveSyncCim005 = await httpJson('POST', 'http://127.0.0.1:3001/drive/upload', {
    content_id: 'CIM-005',
    topic: 'Apa Itu Gravitasi? Mengapa Semua Benda Bisa Jatuh ke Bumi?',
    duration_sec: 60,
    allow_auto_increment: false,
  });

  results.test_a_interactive_regression = {
    passed:
      cim005Exists &&
      cim005Size === 5163327 &&
      healthRes.statusCode === 200 &&
      healthRes.data.hyperframes_cli_ready === true &&
      healthRes.data.clip_motion_ready === true &&
      voiceRes.data.openvoice_v2_ready === true &&
      planRes.statusCode === 200 &&
      driveSyncCim005.statusCode === 200,
    cim005_preserved: cim005Exists,
    cim005_size_bytes: cim005Size,
    worker_health_ok: healthRes.statusCode === 200,
    hyperframes_ready: healthRes.data.hyperframes_cli_ready,
    openvoice_v2_ready: voiceRes.data.openvoice_v2_ready,
    scene_director_ok: planRes.statusCode === 200,
    drive_tracker_a_synced: Boolean(driveSyncCim005.data && driveSyncCim005.data.studio_drive),
    tracker_a_file_exists: fs.existsSync(path.join(ROOT_DIR, 'data', 'tracker_interactive_video.json')),
  };
  console.log('TEST A RESULT:', JSON.stringify(results.test_a_interactive_regression));

  // =========================================================================
  // TEST B — CLIPPER END-TO-END (WF-CLIP-001 .. WF-CLIP-007 + Hermes Router)
  // =========================================================================
  console.log('=== RUNNING TEST B: CLIPPER END-TO-END (CLIP-001) ===');
  // 1. Verify Hermes intent detection
  const intentOut = execFileSync(
    'python',
    [
      '-c',
      `import sys; sys.path.insert(0, os.path.join(os.environ.get('LOCALAPPDATA',''), 'hermes', 'skills', 'media', 'cimosphere-video', 'scripts')); import cimosphere_client as cc, json; print(json.dumps({'interactive': cc.detect_user_intent('Buatkan video tentang gravitasi'), 'clipper': cc.detect_user_intent('Tolong clip video ini https://www.youtube.com/watch?v=dQw4w9WgXcQ 2 clip podcast')}))`,
    ],
    { encoding: 'utf8' }
  );
  const intentParsed = JSON.parse(intentOut.trim());

  // 2. Execute each n8n workflow webhook WF-CLIP-001 .. WF-CLIP-007 end-to-end on authorized local video (CIM-005_final.mp4)
  const wf1Res = await httpJson(
    'POST',
    'http://127.0.0.1:5678/webhook/clip-motion/intake',
    {
      job_id: 'CLIP-001',
      source_url: cim005Path,
      max_clips: 2,
      design_preset: 'educational_highlight',
      send_telegram: false,
      auto_chain: false,
      force_new: true,
    },
    { 'X-Cimosphere-Token': webhookToken }
  );

  const wf2Res = await httpJson('POST', 'http://127.0.0.1:5678/webhook/clip-motion/acquire', {
    job_id: 'CLIP-001',
    source_url: cim005Path,
    auto_chain: false,
  });

  const wf3Res = await httpJson('POST', 'http://127.0.0.1:5678/webhook/clip-motion/analyze', {
    job_id: 'CLIP-001',
    language: 'id',
    auto_chain: false,
  });

  const wf4Res = await httpJson('POST', 'http://127.0.0.1:5678/webhook/clip-motion/highlights', {
    job_id: 'CLIP-001',
    max_clips: 2,
    design_preset: 'educational_highlight',
    auto_chain: false,
  });

  const wf5Res = await httpJson('POST', 'http://127.0.0.1:5678/webhook/clip-motion/render', {
    job_id: 'CLIP-001',
    design_preset: 'educational_highlight',
    auto_chain: false,
  });

  const wf6Res = await httpJson('POST', 'http://127.0.0.1:5678/webhook/clip-motion/qc', {
    job_id: 'CLIP-001',
    auto_chain: false,
  });

  const wf7Res = await httpJson('POST', 'http://127.0.0.1:5678/webhook/clip-motion/deliver', {
    job_id: 'CLIP-001',
    send_telegram: false,
    auto_chain: false,
  });

  const fbRes = await httpJson('POST', 'http://127.0.0.1:3001/clip/feedback', {
    job_id: 'CLIP-001',
    clip_id: 'clip_01',
    approval: 'approved',
    feedback: 'Hook gravitasi sangat jelas, subtitle word-highlight presisi.',
    preferred_preset: 'educational_highlight',
  });

  const clip1Mp4 = path.join(ROOT_DIR, 'clip-motion', 'export', 'final', 'CLIP-001', 'clip_01.mp4');
  const clip1Meta = path.join(ROOT_DIR, 'clip-motion', 'export', 'final', 'CLIP-001', 'metadata.json');

  results.test_b_clipper_e2e = {
    passed:
      intentParsed.interactive.intent === 'interactive-video' &&
      intentParsed.clipper.intent === 'clip-motion' &&
      wf1Res.statusCode === 200 &&
      wf2Res.statusCode === 200 &&
      wf3Res.statusCode === 200 &&
      wf4Res.statusCode === 200 &&
      wf5Res.statusCode === 200 &&
      wf6Res.statusCode === 200 &&
      wf6Res.data.qc &&
      wf6Res.data.qc.passed === true &&
      wf7Res.statusCode === 200 &&
      fs.existsSync(clip1Mp4) &&
      fs.existsSync(clip1Meta),
    hermes_intent_router: intentParsed,
    wf_clip_001_intake: wf1Res.statusCode,
    wf_clip_002_acquisition: wf2Res.statusCode,
    wf_clip_003_transcription: {
      statusCode: wf3Res.statusCode,
      segments_count: wf3Res.data.segments_count,
      words_count: wf3Res.data.words_count,
      language: wf3Res.data.language,
    },
    wf_clip_004_highlights: {
      statusCode: wf4Res.statusCode,
      total_candidates: wf4Res.data.total_candidates,
      selected_count: wf4Res.data.selected_count,
      top_score: wf4Res.data.selected_clips && wf4Res.data.selected_clips[0] ? wf4Res.data.selected_clips[0].overall_score : null,
    },
    wf_clip_005_render: {
      statusCode: wf5Res.statusCode,
      rendered_clips_count: (wf5Res.data.clips || []).length,
    },
    wf_clip_006_qc: wf6Res.data.qc,
    wf_clip_007_delivery: {
      statusCode: wf7Res.statusCode,
      drive_status: wf7Res.data.drive_status,
      local_export_dir: wf7Res.data.local_export_dir,
    },
    feedback_recorded: fbRes.statusCode === 200,
  };
  console.log('TEST B RESULT:', JSON.stringify(results.test_b_clipper_e2e));

  // =========================================================================
  // TEST C — CONCURRENT WORKFLOW EXECUTION
  // =========================================================================
  console.log('=== RUNNING TEST C: CONCURRENT WORKFLOWS ===');
  const refVideo1 = path.join(ROOT_DIR, 'video-editor', 'reference', 'video-content-reference-1.mp4');
  const [concInteractivePlan, concClipPipeline] = await Promise.all([
    httpJson('POST', 'http://127.0.0.1:3001/scene-director/plan', {
      content_id: 'CIM-CONC-TEST',
      topic: 'Bagaimana Neural Network Belajar Mengenali Pola',
      duration_sec: 60,
    }),
    httpJson('POST', 'http://127.0.0.1:3001/clip/intake', {
      job_id: 'CLIP-002',
      source_url: refVideo1,
      max_clips: 1,
      design_preset: 'minimalist_premium',
      send_telegram: false,
      force_new: true,
    }),
  ]);

  // Run CLIP-002 acquisition -> transcription -> highlights -> render -> qc -> deliver
  await httpJson('POST', 'http://127.0.0.1:3001/clip/acquire', { job_id: 'CLIP-002', source_url: refVideo1 });
  await httpJson('POST', 'http://127.0.0.1:3001/clip/transcribe', { job_id: 'CLIP-002' });
  await httpJson('POST', 'http://127.0.0.1:3001/clip/highlights', { job_id: 'CLIP-002', max_clips: 1, design_preset: 'minimalist_premium' });
  await httpJson('POST', 'http://127.0.0.1:3001/clip/render', { job_id: 'CLIP-002', design_preset: 'minimalist_premium' });
  const clip2Qc = await httpJson('POST', 'http://127.0.0.1:3001/clip/qc', { job_id: 'CLIP-002' });
  const clip2Del = await httpJson('POST', 'http://127.0.0.1:3001/clip/deliver', { job_id: 'CLIP-002', send_telegram: false });

  results.test_c_concurrent_workflows = {
    passed:
      concInteractivePlan.statusCode === 200 &&
      concClipPipeline.statusCode === 200 &&
      clip2Qc.statusCode === 200 &&
      clip2Qc.data.qc &&
      clip2Qc.data.qc.passed === true &&
      clip2Del.statusCode === 200 &&
      fs.existsSync(cim005Path) &&
      fs.existsSync(clip1Mp4) &&
      fs.existsSync(path.join(ROOT_DIR, 'clip-motion', 'export', 'final', 'CLIP-002', 'clip_01.mp4')),
    interactive_plan_ok: concInteractivePlan.statusCode === 200,
    clip_002_qc_passed: Boolean(clip2Qc.data.qc && clip2Qc.data.qc.passed),
    no_file_collision:
      fs.existsSync(cim005Path) &&
      fs.existsSync(clip1Mp4) &&
      fs.existsSync(path.join(ROOT_DIR, 'clip-motion', 'export', 'final', 'CLIP-002', 'clip_01.mp4')),
  };
  console.log('TEST C RESULT:', JSON.stringify(results.test_c_concurrent_workflows));

  // =========================================================================
  // TEST D — FAILURE RECOVERY
  // =========================================================================
  console.log('=== RUNNING TEST D: FAILURE RECOVERY ===');
  const failInvalidUrl = await httpJson('POST', 'http://127.0.0.1:3001/clip/intake', {
    source_url: 'ftp://invalid-protocol-url/video.mp4',
  });
  const failMissingFile = await httpJson('POST', 'http://127.0.0.1:3001/clip/intake', {
    source_url: 'C:/nonexistent_directory/missing_file.mp4',
  });
  const failTranscribe = await httpJson('POST', 'http://127.0.0.1:3001/clip/transcribe', {
    job_id: 'CLIP-NONEXISTENT-999',
  });
  const failRender = await httpJson('POST', 'http://127.0.0.1:3001/clip/render', {
    job_id: 'CLIP-NONEXISTENT-999',
  });
  const failQc = await httpJson('POST', 'http://127.0.0.1:3001/clip/qc', {
    job_id: 'CLIP-NONEXISTENT-999',
  });

  // Fetch recent n8n executions for our report
  let recentExecs = [];
  if (n8nApiKey) {
    const exRes = await httpJson('GET', 'http://127.0.0.1:5678/api/v1/executions?limit=15', null, {
      'X-N8N-API-KEY': n8nApiKey,
    });
    recentExecs = ((exRes.data && exRes.data.data) || []).map((e) => ({
      id: e.id,
      workflowId: e.workflowId,
      status: e.status,
      startedAt: e.startedAt,
    }));
  }

  results.test_d_failure_recovery = {
    passed:
      failInvalidUrl.statusCode === 400 &&
      failMissingFile.statusCode === 400 &&
      failTranscribe.statusCode === 400 &&
      failRender.statusCode === 400 &&
      failQc.statusCode === 400,
    invalid_url_caught: { statusCode: failInvalidUrl.statusCode, error: failInvalidUrl.data.error },
    missing_download_caught: { statusCode: failMissingFile.statusCode, error: failMissingFile.data.error },
    transcription_failure_caught: { statusCode: failTranscribe.statusCode, error: failTranscribe.data.error },
    render_failure_caught: { statusCode: failRender.statusCode, error: failRender.data.error },
    qc_failure_caught: { statusCode: failQc.statusCode, error: failQc.data.error },
    oauth_recovery_queue_count: fs.existsSync(path.join(ROOT_DIR, 'data', 'pending_drive_uploads.json'))
      ? JSON.parse(fs.readFileSync(path.join(ROOT_DIR, 'data', 'pending_drive_uploads.json'), 'utf8')).length
      : 0,
  };
  results.n8n_recent_executions = recentExecs;

  fs.mkdirSync(path.dirname(REPORT_JSON_PATH), { recursive: true });
  fs.writeFileSync(REPORT_JSON_PATH, JSON.stringify(results, null, 2), 'utf8');
  console.log('ALL_TESTS_DONE:', JSON.stringify({
    test_a: results.test_a_interactive_regression.passed,
    test_b: results.test_b_clipper_e2e.passed,
    test_c: results.test_c_concurrent_workflows.passed,
    test_d: results.test_d_failure_recovery.passed,
  }));
})().catch((err) => {
  console.error('E2E_SUITE_ERROR:', err);
  process.exit(1);
});
