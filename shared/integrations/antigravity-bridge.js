'use strict';

/**
 * Antigravity Agent Bridge & 9Router Fallback Queue (`shared/integrations/antigravity-bridge.js`)
 * Enables seamless collaboration between Telegram/Hermes, n8n workflows, Local Video Worker,
 * and Antigravity Agent:
 *  1. 9Router Rate-Limit Fallback Queue: When 9Router hits 429/limit or fails, records structured
 *     creative tasks (`generate_script`, `regenerate_svg`, `cleanup_audit`, `inspect_workflow`) in
 *     `data/antigravity_task_queue.json` so Antigravity Agent can pick them up directly in workspace.
 *  2. Local n8n Workflow Reader: Reads live workflow JSON definitions (`workflows/` & `clip-motion/workflows/`
 *     plus live n8n REST API `/api/v1/workflows`) so Antigravity Agent can inspect, audit, and sync workflows.
 *  3. Post-Telegram Maintenance Actions: Exposes safe, allowlisted triggers for SVG regeneration and
 *     temporary/unreferenced file cleanup (`shared/utilities/cleanup-manager.js`).
 */

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const http = require('http');
const {
  cleanupUnreferencedGeneratedSvgs,
  cleanupAnimationJobAfterVerifiedUpload,
  cleanupClipJobAfterVerifiedUpload,
} = require('../utilities/cleanup-manager');

const ROOT_DIR = path.resolve(__dirname, '..', '..');
const QUEUE_PATH = path.join(ROOT_DIR, 'data', 'antigravity_task_queue.json');

fs.mkdirSync(path.dirname(QUEUE_PATH), { recursive: true });

function loadQueue() {
  if (!fs.existsSync(QUEUE_PATH)) {
    return { version: '1.0.0', updated_at: new Date().toISOString(), tasks: [] };
  }
  try {
    const parsed = JSON.parse(fs.readFileSync(QUEUE_PATH, 'utf8'));
    parsed.tasks = Array.isArray(parsed.tasks) ? parsed.tasks : [];
    return parsed;
  } catch (_) {
    return { version: '1.0.0', updated_at: new Date().toISOString(), tasks: [] };
  }
}

function saveQueue(q) {
  q.updated_at = new Date().toISOString();
  fs.writeFileSync(QUEUE_PATH, JSON.stringify(q, null, 2), 'utf8');
}

function enqueueAntigravityTask({
  task_type = 'general',
  job_id = '',
  pipeline = 'video-motion',
  reason = 'manual_or_9router_fallback',
  prompt = '',
  payload = {},
}) {
  const q = loadQueue();
  const task = {
    task_id: `AGY-${Date.now()}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`,
    task_type,
    job_id,
    pipeline,
    reason,
    prompt,
    payload,
    status: 'PENDING',
    created_at: new Date().toISOString(),
    completed_at: null,
    result: null,
  };
  q.tasks.push(task);
  saveQueue(q);
  return task;
}

function listAntigravityTasks(statusFilter = null) {
  const q = loadQueue();
  if (!statusFilter) return q.tasks;
  return q.tasks.filter((t) => String(t.status).toUpperCase() === String(statusFilter).toUpperCase());
}

function completeAntigravityTask(taskId, result = {}) {
  const q = loadQueue();
  const task = q.tasks.find((t) => t.task_id === taskId);
  if (!task) return null;
  task.status = 'COMPLETED';
  task.completed_at = new Date().toISOString();
  task.result = result;
  saveQueue(q);
  return task;
}

function listAllN8nWorkflowFiles() {
  const dirs = [
    path.join(ROOT_DIR, 'workflows'),
    path.join(ROOT_DIR, 'clip-motion', 'workflows'),
  ];
  const files = [];
  for (const d of dirs) {
    if (!fs.existsSync(d)) continue;
    for (const f of fs.readdirSync(d)) {
      if (!f.endsWith('.json')) continue;
      const full = path.join(d, f);
      try {
        const j = JSON.parse(fs.readFileSync(full, 'utf8'));
        files.push({
          file: path.relative(ROOT_DIR, full).replace(/\\/g, '/'),
          name: j.name || f,
          nodes_count: Array.isArray(j.nodes) ? j.nodes.length : 0,
        });
      } catch (_) {}
    }
  }
  return files;
}

function fetchLiveN8nWorkflows() {
  return new Promise((resolve) => {
    const envPath = path.join(ROOT_DIR, '.env');
    let apiKey = process.env.N8N_API_KEY || '';
    if (!apiKey && fs.existsSync(envPath)) {
      const m = fs.readFileSync(envPath, 'utf8').match(/^N8N_API_KEY=(.*)$/m);
      if (m) apiKey = m[1].trim().replace(/^["']|["']$/g, '');
    }
    if (!apiKey) return resolve({ available: false, workflows: [] });
    const req = http.request(
      {
        hostname: '127.0.0.1',
        port: 5678,
        path: '/api/v1/workflows',
        method: 'GET',
        headers: { 'X-N8N-API-KEY': apiKey },
        timeout: 4000,
      },
      (res) => {
        let raw = '';
        res.on('data', (c) => { raw += c.toString(); });
        res.on('end', () => {
          try {
            const j = JSON.parse(raw);
            resolve({
              available: res.statusCode === 200,
              workflows: (j.data || []).map((w) => ({ id: w.id, name: w.name, active: w.active })),
            });
          } catch (_) {
            resolve({ available: false, workflows: [] });
          }
        });
      }
    );
    req.on('error', () => resolve({ available: false, workflows: [] }));
    req.on('timeout', () => { req.destroy(); resolve({ available: false, workflows: [] }); });
    req.end();
  });
}

function runMaintenanceCleanup({ activeContentIds = [] } = {}) {
  const svgRes = cleanupUnreferencedGeneratedSvgs(activeContentIds);
  return {
    success: true,
    unreferenced_svgs_deleted: svgRes.deleted_count,
    deleted_files: svgRes.deleted_files,
  };
}

module.exports = {
  QUEUE_PATH,
  enqueueAntigravityTask,
  listAntigravityTasks,
  completeAntigravityTask,
  listAllN8nWorkflowFiles,
  fetchLiveN8nWorkflows,
  runMaintenanceCleanup,
  cleanupAnimationJobAfterVerifiedUpload,
  cleanupClipJobAfterVerifiedUpload,
};
