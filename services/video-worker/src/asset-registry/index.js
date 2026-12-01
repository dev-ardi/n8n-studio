'use strict';

/**
 * Module B (Section 5.6) — Central Asset Registry
 * Persists metadata for all generated, reused, and extracted visual assets in
 * data/asset-registry/registry.json and copies/links renderable assets into
 * services/video-worker/public/generated/ so Remotion staticFile() can load them deterministically.
 */

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const ROOT_DIR = path.resolve(__dirname, '..', '..', '..', '..');
const REGISTRY_DIR = path.join(ROOT_DIR, 'data', 'asset-registry');
const REGISTRY_FILE = path.join(REGISTRY_DIR, 'registry.json');
const GENERATED_ASSETS_DIR = path.join(ROOT_DIR, 'video-motion', 'assets', 'generated');
const PUBLIC_GENERATED_DIR = path.resolve(__dirname, '..', '..', 'public', 'generated');

function ensureRegistryDirs() {
  fs.mkdirSync(REGISTRY_DIR, { recursive: true });
  fs.mkdirSync(GENERATED_ASSETS_DIR, { recursive: true });
  fs.mkdirSync(PUBLIC_GENERATED_DIR, { recursive: true });
}

function loadRegistry() {
  ensureRegistryDirs();
  if (!fs.existsSync(REGISTRY_FILE)) {
    return { version: '2.0.0', updated_at: new Date().toISOString(), assets: {} };
  }
  try {
    return JSON.parse(fs.readFileSync(REGISTRY_FILE, 'utf8'));
  } catch (_) {
    return { version: '2.0.0', updated_at: new Date().toISOString(), assets: {} };
  }
}

function saveRegistry(reg) {
  ensureRegistryDirs();
  reg.updated_at = new Date().toISOString();
  fs.writeFileSync(REGISTRY_FILE, JSON.stringify(reg, null, 2), 'utf8');
}

function computeFileHash(filePath) {
  if (!filePath || !fs.existsSync(filePath)) return null;
  const buf = fs.readFileSync(filePath);
  return crypto.createHash('sha256').update(buf).digest('hex');
}

function registerAsset({
  asset_id,
  asset_type = 'illustration',
  file_path,
  public_rel_path = null,
  source = 'local_generation',
  generation_method = 'programmatic_svg',
  prompt = '',
  license = 'local_generated_internal_use',
  attribution = null,
  width = 1080,
  height = 1920,
  status = 'completed',
  usage_reference = null,
}) {
  const reg = loadRegistry();
  const id = asset_id || `asset_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;
  const hash = computeFileHash(file_path);

  // Sync to public/generated/ if file exists and compute data_uri so Remotion renders dynamically generated assets without re-bundling
  let resolvedPublicRel = public_rel_path;
  let dataUri = null;
  if (file_path && fs.existsSync(file_path)) {
    const baseName = path.basename(file_path);
    const dstPublic = path.join(PUBLIC_GENERATED_DIR, baseName);
    if (!resolvedPublicRel) {
      if (path.resolve(file_path) !== path.resolve(dstPublic)) {
        fs.copyFileSync(file_path, dstPublic);
      }
      resolvedPublicRel = `generated/${baseName}`;
    }
    const ext = path.extname(file_path).toLowerCase();
    const mime =
      ext === '.svg'
        ? 'image/svg+xml'
        : ext === '.png'
        ? 'image/png'
        : 'image/jpeg';
    const b64 = fs.readFileSync(file_path).toString('base64');
    dataUri = `data:${mime};base64,${b64}`;
  }

  const existing = reg.assets[id] || {};
  const refs = new Set(Array.isArray(existing.usage_references) ? existing.usage_references : []);
  if (usage_reference) refs.add(usage_reference);

  const entry = {
    asset_id: id,
    asset_type,
    file_path: file_path ? path.relative(ROOT_DIR, file_path).replace(/\\/g, '/') : null,
    abs_path: file_path ? path.resolve(file_path) : null,
    public_rel_path: resolvedPublicRel,
    data_uri: dataUri,
    source,
    generation_method,
    prompt,
    license,
    attribution,
    width,
    height,
    file_hash: hash,
    status,
    created_at: existing.created_at || new Date().toISOString(),
    updated_at: new Date().toISOString(),
    usage_references: Array.from(refs),
  };

  reg.assets[id] = entry;
  saveRegistry(reg);
  return entry;
}

function findReusableAsset({ asset_type, prompt, generation_method }) {
  const reg = loadRegistry();
  const normPrompt = String(prompt || '').trim().toLowerCase();
  if (!normPrompt) return null;

  for (const entry of Object.values(reg.assets)) {
    if (
      entry.status === 'completed' &&
      entry.asset_type === asset_type &&
      (!generation_method || entry.generation_method === generation_method) &&
      String(entry.prompt || '').trim().toLowerCase() === normPrompt &&
      entry.abs_path &&
      fs.existsSync(entry.abs_path)
    ) {
      return entry;
    }
  }
  return null;
}

module.exports = {
  GENERATED_ASSETS_DIR,
  PUBLIC_GENERATED_DIR,
  REGISTRY_FILE,
  loadRegistry,
  registerAsset,
  findReusableAsset,
  computeFileHash,
};
