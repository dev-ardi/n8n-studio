#!/usr/bin/env node
'use strict';

/**
 * Cimosphere Local Video Worker Controller (`scripts/worker-ctl.js`)
 * Commands:
 *   n8n start   -> Starts Local Video Worker (port 3001) detached in background & verifies /health
 *   n8n stop    -> Stops Local Video Worker cleanly (PID file + port 3001 check)
 *   n8n restart -> Restarts Local Video Worker
 *   n8n status  -> Shows live running status, PID, port, and /health summary
 *   n8n logs    -> Prints last 50 lines of logs/video-worker.log
 */

const fs = require('fs');
const path = require('path');
const http = require('http');
const { spawn, execSync } = require('child_process');

const ROOT_DIR = path.resolve(__dirname, '..');
const WORKER_SCRIPT = path.join(ROOT_DIR, 'services', 'video-worker', 'server.js');
const DATA_DIR = path.join(ROOT_DIR, 'data');
const LOGS_DIR = path.join(ROOT_DIR, 'logs');
const PID_FILE = path.join(DATA_DIR, 'video-worker.pid');
const LOG_FILE = path.join(LOGS_DIR, 'video-worker.log');
const PORT = Number(process.env.WORKER_PORT || 3001);

fs.mkdirSync(DATA_DIR, { recursive: true });
fs.mkdirSync(LOGS_DIR, { recursive: true });

function checkHealth(timeoutMs = 5000) {
  return new Promise((resolve) => {
    const req = http.get(`http://127.0.0.1:${PORT}/health`, { timeout: timeoutMs }, (res) => {
      let body = '';
      res.on('data', (c) => { body += c.toString(); });
      res.on('end', () => {
        try {
          resolve({ running: res.statusCode === 200, data: JSON.parse(body) });
        } catch (_) {
          resolve({ running: res.statusCode === 200, data: {} });
        }
      });
    });
    req.on('error', () => resolve({ running: false }));
    req.on('timeout', () => { req.destroy(); resolve({ running: false }); });
  });
}

function getListeningPidsOnPort(port) {
  try {
    const out = execSync(
      `powershell -NoProfile -Command "(Get-NetTCPConnection -LocalPort ${port} -State Listen -ErrorAction SilentlyContinue | Select-Object -ExpandProperty OwningProcess -Unique) -join ','"`,
      { encoding: 'utf8', windowsHide: true }
    ).trim();
    if (!out) return [];
    return out.split(',').map((s) => Number(s.trim())).filter((n) => Number.isInteger(n) && n > 0);
  } catch (_) {
    return [];
  }
}

function isPidAlive(pid) {
  if (!pid || !Number.isInteger(pid)) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (_) {
    return false;
  }
}

function readSavedPid() {
  if (!fs.existsSync(PID_FILE)) return null;
  const n = Number(fs.readFileSync(PID_FILE, 'utf8').trim());
  return Number.isInteger(n) && n > 0 ? n : null;
}

async function cmdStart() {
  const existingPids = getListeningPidsOnPort(PORT);
  if (existingPids.length > 0) {
    console.log(`[n8n-studio] Local Video Worker sudah berjalan di http://127.0.0.1:${PORT} (PID: ${existingPids.join(', ')}).`);
    return;
  }

  const outFd = fs.openSync(LOG_FILE, 'a');
  const header = `\n--- [${new Date().toISOString()}] Starting Cimosphere Local Video Worker (port ${PORT}) ---\n`;
  fs.writeSync(outFd, header);

  const child = spawn(process.execPath, [WORKER_SCRIPT], {
    cwd: ROOT_DIR,
    detached: true,
    windowsHide: true,
    stdio: ['ignore', outFd, outFd],
  });
  child.unref();
  fs.closeSync(outFd);

  fs.writeFileSync(PID_FILE, String(child.pid), 'utf8');

  // Wait up to 15 seconds for port 3001 to bind and /health to respond
  for (let i = 0; i < 15; i++) {
    await new Promise((r) => setTimeout(r, 1000));
    const h = await checkHealth(4000);
    if (h.running) {
      console.log(`[n8n-studio] Local Video Worker BERHASIL dijalankan!`);
      console.log(`  • PID     : ${child.pid}`);
      console.log(`  • URL     : http://127.0.0.1:${PORT}/health`);
      console.log(`  • Engine  : ${h.data.render_engine_default || 'hyperframes'} | Clip-Motion: ${Boolean(h.data.clip_motion_ready)}`);
      console.log(`  • Log     : ${LOG_FILE}`);
      return;
    }
  }

  const listening = getListeningPidsOnPort(PORT);
  if (listening.length > 0) {
    console.log(`[n8n-studio] Local Video Worker BERHASIL dijalankan (PID: ${listening.join(', ')}) di http://127.0.0.1:${PORT} (warming up bundle).`);
    return;
  }

  console.error(`[n8n-studio] Worker gagal merespons di port ${PORT}. Cek log: ${LOG_FILE}`);
  process.exit(1);
}

async function cmdStop() {
  const pids = new Set(getListeningPidsOnPort(PORT));
  const savedPid = readSavedPid();
  if (savedPid && isPidAlive(savedPid)) {
    pids.add(savedPid);
  }

  if (pids.size === 0) {
    if (fs.existsSync(PID_FILE)) fs.unlinkSync(PID_FILE);
    console.log(`[n8n-studio] Local Video Worker sudah dalam keadaan berhenti (port ${PORT} kosong).`);
    return;
  }

  for (const pid of pids) {
    try {
      execSync(`taskkill /PID ${pid} /T /F`, { stdio: 'ignore', windowsHide: true });
      console.log(`[n8n-studio] Menghentikan proses Local Video Worker (PID: ${pid})...`);
    } catch (_) {
      try { process.kill(pid, 'SIGTERM'); } catch (__) {}
    }
  }

  if (fs.existsSync(PID_FILE)) fs.unlinkSync(PID_FILE);
  await new Promise((r) => setTimeout(r, 600));

  const remaining = getListeningPidsOnPort(PORT);
  if (remaining.length === 0) {
    console.log(`[n8n-studio] Local Video Worker BERHASIL dihentikan (port ${PORT} bebas).`);
  } else {
    console.error(`[n8n-studio] Peringatan: masih ada proses di port ${PORT}: ${remaining.join(', ')}`);
    process.exit(1);
  }
}

async function cmdStatus() {
  const pids = getListeningPidsOnPort(PORT);
  const health = await checkHealth(5000);
  if (health.running || pids.length > 0) {
    const d = health.data || {};
    console.log(`[n8n-studio] Status: RUNNING`);
    console.log(`  • PID             : ${pids.join(', ') || readSavedPid() || 'unknown'}`);
    console.log(`  • Endpoint        : http://127.0.0.1:${PORT}/health`);
    console.log(`  • Render Engine   : ${d.render_engine_default || 'hyperframes'} (HyperFrames ${d.hyperframes_version || ''})`);
    console.log(`  • Clip-Motion     : ${d.clip_motion_ready ? 'READY' : 'WARMING_UP'}`);
    console.log(`  • Voice Cloning   : ${d.voice_cloning_ready ? 'READY' : 'WARMING_UP'} (ref: ${d.voice_reference_ready ? 'OK' : 'CHECKING'})`);
    console.log(`  • Active Job      : ${d.active_job_id || 'none'} (queued: ${d.queued_jobs || 0})`);
  } else {
    console.log(`[n8n-studio] Status: STOPPED (port ${PORT} tidak aktif)`);
  }
}

function cmdLogs() {
  if (!fs.existsSync(LOG_FILE)) {
    console.log(`[n8n-studio] Belum ada file log di ${LOG_FILE}`);
    return;
  }
  const lines = fs.readFileSync(LOG_FILE, 'utf8').split(/\r?\n/);
  console.log(lines.slice(-50).join('\n'));
}

(async () => {
  const cmd = String(process.argv[2] || '').toLowerCase().trim();
  if (cmd === 'start') {
    await cmdStart();
  } else if (cmd === 'stop') {
    await cmdStop();
  } else if (cmd === 'restart') {
    await cmdStop();
    await cmdStart();
  } else if (cmd === 'status') {
    await cmdStatus();
  } else if (cmd === 'logs') {
    cmdLogs();
  } else {
    console.log('Cimosphere Local Video Worker CLI');
    console.log('Penggunaan:');
    console.log('  n8n start    — Jalankan Local Video Worker di latar belakang (port 3001)');
    console.log('  n8n stop     — Hentikan Local Video Worker');
    console.log('  n8n restart  — Restart Local Video Worker');
    console.log('  n8n status   — Cek status & health Local Video Worker');
    console.log('  n8n logs     — Lihat 50 baris log terakhir worker');
  }
})();
