'use strict';

/**
 * Hyperframes Motion & Mathematical Frame Generator + Reference Video Frame Extractor
 * Combines:
 *  1. Hyperframes multi-panel mathematical & function plot SVG generation (Reference 4 style:
 *     6-panel parabola/gradient curves, tangent vectors, loss landscapes).
 *  2. Frame extraction from ./video-editor/reference/video-content-reference-1..4.mp4 for
 *     stock_footage_scene and visual reference backdrops.
 */

const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const ffmpegPath = require('ffmpeg-static');
const { sanitizeSvg } = require('../validators/schemas');

const ROOT_DIR = path.resolve(__dirname, '..', '..', '..', '..');
const REFERENCE_DIR = path.join(ROOT_DIR, 'clip-motion', 'reference', 'clip-example');

/**
 * Generates a Reference-4 style Hyperframes 6-panel curve/function visualization SVG.
 */
function generateHyperframesCurveGridSvg({ formula = '∇L = (∂L/∂w₁, ..., ∂L/∂wₙ)', accent = '#EF4444' }) {
  const panels = [];
  const positions = [
    { x: 40, y: 40, tX: 225, tY: 105, slope: -0.65 },
    { x: 345, y: 40, tX: 135, tY: 165, slope: 0.25 },
    { x: 650, y: 40, tX: 170, tY: 172, slope: -0.12 },
    { x: 40, y: 275, tX: 95, tY: 145, slope: 0.52 },
    { x: 345, y: 275, tX: 165, tY: 173, slope: -0.28 },
    { x: 650, y: 275, tX: 155, tY: 176, slope: 0.04 },
  ];

  positions.forEach((p, idx) => {
    const px = p.x;
    const py = p.y;
    const cx = px + p.tX;
    const cy = py + p.tY;
    const dx = 58;
    const dy = Math.round(dx * p.slope);

    panels.push(`
      <g>
        <rect x="${px}" y="${py}" width="270" height="205" rx="14" fill="#0B0F17" stroke="#334155" stroke-width="2" />
        <!-- Axes -->
        <line x1="${px + 20}" y1="${py + 180}" x2="${px + 250}" y2="${py + 180}" stroke="#64748B" stroke-width="1.5" />
        <line x1="${px + 145}" y1="${py + 20}" x2="${px + 145}" y2="${py + 185}" stroke="#64748B" stroke-width="1.5" />
        <text x="${px + 145}" y="${py + 16}" text-anchor="middle" fill="#EF4444" font-family="Georgia, serif" font-style="italic" font-size="14">L</text>
        <text x="${px + 258}" y="${py + 184}" fill="#94A3B8" font-family="Georgia, serif" font-style="italic" font-size="14">w</text>
        <!-- Parabola Curve -->
        <path d="M ${px + 28} ${py + 88} Q ${px + 145} ${py + 255} ${px + 245} ${py + 45}" fill="none" stroke="${accent}" stroke-width="3" />
        <!-- Tangent Line & Optimizer Ball -->
        <line x1="${cx - dx}" y1="${cy - dy}" x2="${cx + dx}" y2="${cy + dy}" stroke="#FACC15" stroke-width="2.2" />
        <circle cx="${cx}" cy="${cy}" r="18" fill="none" stroke="#FDE047" stroke-width="2.2" />
      </g>
    `);
  });

  const raw = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 960 520" width="960" height="520">
    <rect width="960" height="520" rx="24" fill="#070A10" />
    ${panels.join('\n')}
  </svg>`;

  return sanitizeSvg(raw).sanitized;
}

/**
 * Reference videos in `reference/` are strictly visual design references (typography, layout, color, motion)
 * and must NEVER be read as content assets or required at runtime.
 * Always returns null so `asset-router.js` generates clean contextual SVG visuals instead.
 */
function extractReferenceFrame() {
  return null;
}

module.exports = {
  REFERENCE_DIR,
  generateHyperframesCurveGridSvg,
  extractReferenceFrame,
};
