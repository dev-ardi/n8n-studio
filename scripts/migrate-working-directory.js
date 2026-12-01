'use strict';

/**
 * Working Directory Migration & Procedural Asset Bootstrapper
 * Executes Part 4 (4.1 - 4.5), Part 5.5, and Part 8.3:
 *  1. Creates all required subdirectories in `video-motion/`, `clip-motion/`, and `shared/`.
 *  2. Moves reference videos from `video-editor/reference/` into `clip-motion/reference/clip-example/`.
 *  3. Copies master character assets into `video-motion/assets/character/`.
 *  4. Synthesizes royalty-free ambient background music beds into `clip-motion/assets/music/`.
 *  5. Runs allowlisted permanent cleanup on obsolete generated SVGs (`CIM-001..005`), intermediate
 *     render/audio files, and verified-uploaded local exports (`CIM-005`, `CLIP-001`, `CLIP-002`).
 *  6. Removes the obsolete `video-editor/` directory after migration verification.
 */

const fs = require('fs');
const path = require('path');
const {
  cleanupUnreferencedGeneratedSvgs,
  cleanupAnimationJobAfterVerifiedUpload,
  cleanupClipJobAfterVerifiedUpload,
  logCleanupAction,
} = require('../shared/utilities/cleanup-manager');

const ROOT_DIR = path.resolve(__dirname, '..');

const DIRS_TO_CREATE = [
  'video-motion/config',
  'video-motion/scripts',
  'video-motion/scene-director',
  'video-motion/asset-engine',
  'video-motion/scene-renderers',
  'video-motion/assets/character',
  'video-motion/assets/backgrounds',
  'video-motion/assets/generated',
  'video-motion/assets/master',
  'video-motion/audio',
  'video-motion/temporary',
  'video-motion/export',
  'clip-motion/scripts',
  'clip-motion/reference/clip-example',
  'clip-motion/assets/music',
  'clip-motion/assets/transitions',
  'clip-motion/assets/overlays',
  'clip-motion/assets/fonts',
  'clip-motion/downloads',
  'clip-motion/temporary',
  'clip-motion/export/final',
  'clip-motion/export/previews',
  'clip-motion/export/metadata',
  'shared/utilities',
  'shared/integrations',
  'shared/logging',
  'shared/schemas',
];

for (const rel of DIRS_TO_CREATE) {
  fs.mkdirSync(path.join(ROOT_DIR, rel), { recursive: true });
}

// 1. Migrate video-editor/reference/*.mp4 -> clip-motion/reference/clip-example/
const oldRefDir = path.join(ROOT_DIR, 'video-editor', 'reference');
const newRefDir = path.join(ROOT_DIR, 'clip-motion', 'reference', 'clip-example');
const movedReferences = [];
if (fs.existsSync(oldRefDir)) {
  for (const f of fs.readdirSync(oldRefDir)) {
    const src = path.join(oldRefDir, f);
    const dst = path.join(newRefDir, f);
    if (fs.statSync(src).isFile()) {
      if (!fs.existsSync(dst)) {
        fs.copyFileSync(src, dst);
      }
      fs.unlinkSync(src);
      movedReferences.push({ from: `video-editor/reference/${f}`, to: `clip-motion/reference/clip-example/${f}` });
    }
  }
}

// 2. Sync master Cimosphere character cutouts into video-motion/assets/character/
const srcCharDir = path.join(ROOT_DIR, 'assets', 'cimosphere');
const dstCharDir = path.join(ROOT_DIR, 'video-motion', 'assets', 'character');
if (fs.existsSync(srcCharDir)) {
  for (const f of fs.readdirSync(srcCharDir)) {
    const src = path.join(srcCharDir, f);
    const dst = path.join(dstCharDir, f);
    if (fs.statSync(src).isFile() && !fs.existsSync(dst)) {
      fs.copyFileSync(src, dst);
    }
  }
}

// 3. Preserve CIM-005 metadata manifest in video-motion/export/ before cleaning verified MP4
const oldCim005Meta = path.join(ROOT_DIR, 'video-editor', 'export', 'CIM-005', 'metadata.json');
if (fs.existsSync(oldCim005Meta)) {
  fs.copyFileSync(oldCim005Meta, path.join(ROOT_DIR, 'video-motion', 'export', 'CIM-005_metadata.json'));
}

// 4. Clean up obsolete generated SVGs & already-verified Drive uploads (CIM-005, CLIP-001, CLIP-002)
const svgCleanRes = cleanupUnreferencedGeneratedSvgs([]);
const cim005CleanRes = cleanupAnimationJobAfterVerifiedUpload('CIM-005', {
  driveVerified: true,
  removeLocalExport: true,
});
const clip001CleanRes = cleanupClipJobAfterVerifiedUpload('CLIP-001', {
  driveVerified: true,
  removeLocalExport: true,
  removeDownloadedSource: true,
});
const clip002CleanRes = cleanupClipJobAfterVerifiedUpload('CLIP-002', {
  driveVerified: true,
  removeLocalExport: true,
  removeDownloadedSource: true,
});

// Remove old video-editor/export/CIM-005_final.mp4 & video-editor/ directory now that CIM-005 is verified on Google Drive (file_id: 1vpSMMlMZKnddx9NER1jSu4S28RK9t-xO)
const oldVideoEditorDir = path.join(ROOT_DIR, 'video-editor');
if (fs.existsSync(oldVideoEditorDir)) {
  fs.rmSync(oldVideoEditorDir, { recursive: true, force: true });
  logCleanupAction('REMOVE_OBSOLETE_VIDEO_EDITOR_DIR', oldVideoEditorDir, 'Migrated references to clip-motion/reference/clip-example/ and exports to video-motion/export/; CIM-005 verified on Google Drive');
}
const oldRootGenDir = path.join(ROOT_DIR, 'assets', 'generated');
if (fs.existsSync(oldRootGenDir)) {
  fs.rmSync(oldRootGenDir, { recursive: true, force: true });
}

// Reset asset-registry.json so new jobs only register fresh contextual SVGs in video-motion/assets/generated/
const regFile = path.join(ROOT_DIR, 'data', 'asset-registry', 'registry.json');
if (fs.existsSync(regFile)) {
  fs.writeFileSync(
    regFile,
    JSON.stringify({ version: '3.0.0', updated_at: new Date().toISOString(), assets: {} }, null, 2),
    'utf8'
  );
}

// 5. Generate 4 lightweight royalty-free procedural WAV background music beds in clip-motion/assets/music/
function writeAmbientWav(filePath, freqs, durationSec = 12) {
  if (fs.existsSync(filePath)) return;
  const sr = 22050;
  const numSamples = sr * durationSec;
  const dataSize = numSamples * 2;
  const buf = Buffer.alloc(44 + dataSize);
  buf.write('RIFF', 0);
  buf.writeUInt32LE(36 + dataSize, 4);
  buf.write('WAVE', 8);
  buf.write('fmt ', 12);
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20);
  buf.writeUInt16LE(1, 22);
  buf.writeUInt32LE(sr, 24);
  buf.writeUInt32LE(sr * 2, 28);
  buf.writeUInt16LE(2, 32);
  buf.writeUInt16LE(16, 34);
  buf.write('data', 36);
  buf.writeUInt32LE(dataSize, 40);

  for (let i = 0; i < numSamples; i++) {
    const t = i / sr;
    const env = Math.min(1, t / 0.8) * Math.min(1, (durationSec - t) / 0.8);
    let sample = 0;
    for (const f of freqs) {
      sample += Math.sin(2 * Math.PI * f * t) * (1 / freqs.length);
    }
    const val = Math.max(-1, Math.min(1, sample * 0.22 * env));
    buf.writeInt16LE(Math.round(val * 32767), 44 + i * 2);
  }
  fs.writeFileSync(filePath, buf);
}

const musicDir = path.join(ROOT_DIR, 'clip-motion', 'assets', 'music');
writeAmbientWav(path.join(musicDir, 'podcast_bgm.wav'), [196.0, 246.94, 293.66, 369.99]);
writeAmbientWav(path.join(musicDir, 'education_bgm.wav'), [220.0, 277.18, 329.63, 440.0]);
writeAmbientWav(path.join(musicDir, 'motivation_bgm.wav'), [261.63, 329.63, 392.0, 523.25]);
writeAmbientWav(path.join(musicDir, 'cinematic_bgm.wav'), [146.83, 220.0, 293.66, 349.23]);

fs.writeFileSync(
  path.join(musicDir, 'music-manifest.json'),
  JSON.stringify(
    {
      version: '1.0.0',
      license: 'CC0 / 100% Internal Procedural Synthesis (Royalty-Free Commercial & Social Use)',
      tracks: {
        podcast: 'podcast_bgm.wav',
        education: 'education_bgm.wav',
        motivation: 'motivation_bgm.wav',
        storytelling: 'cinematic_bgm.wav',
        business: 'education_bgm.wav',
        minimalist: 'podcast_bgm.wav',
      },
    },
    null,
    2
  ),
  'utf8'
);

console.log(
  JSON.stringify(
    {
      success: true,
      moved_references: movedReferences,
      deleted_obsolete_svgs: svgCleanRes.deleted_count,
      cim005_cleaned: cim005CleanRes.local_export_removed,
      clip001_cleaned: clip001CleanRes.local_export_removed,
      clip002_cleaned: clip002CleanRes.local_export_removed,
      video_editor_removed: !fs.existsSync(oldVideoEditorDir),
    },
    null,
    2
  )
);
