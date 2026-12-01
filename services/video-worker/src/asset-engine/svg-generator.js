'use strict';

/**
 * Contextual SVG & Vector Diagram Generation Engine (`services/video-worker/src/asset-engine/svg-generator.js`)
 * Implements AGENTS.md Part 5.4:
 *  - Analyzes every scene's specific topic, narration, visual_concept, and sceneIndex.
 *  - NEVER reuses a generic neural network or black hole SVG across unrelated topics or repeats
 *    the same SVG across every scene of a video.
 *  - Includes dedicated contextual generators for:
 *      1. Gravity / Earth & Falling Apple / Force Vectors (F = G*m1*m2/r^2)
 *      2. Planetary Orbits (Sun, Earth, Moon orbital mechanics)
 *      3. Gravity Mass & Lunar Jump Comparison (Earth 9.8 m/s^2 vs Moon 1.62 m/s^2)
 *      4. Spacetime Curvature & Cosmic Harmony Grid
 *      5. Black Hole / Event Horizon (ONLY when black hole/singularity is explicitly discussed)
 *      6. AI Neural Network Architecture
 *      7. API & Autonomous Agent Workflow Graph
 *      8. System Architecture Step-by-Step Blueprint
 *      9. Productivity / Editorial Metric Runway
 */

const { sanitizeSvg } = require('../validators/schemas');

function escXml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

/**
 * 1. Gravity Scene A: Earth Gravitational Field & Falling Apple / Mass Attraction
 */
function buildGravityEarthAppleSvg({ title, formula }) {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 960 540" width="960" height="540">
    <defs>
      <radialGradient id="earthGrad" cx="45%" cy="40%" r="55%">
        <stop offset="0%" stop-color="#38BDF8" />
        <stop offset="55%" stop-color="#0284C7" />
        <stop offset="100%" stop-color="#0F172A" />
      </radialGradient>
      <radialGradient id="spaceBg1" cx="50%" cy="50%" r="70%">
        <stop offset="0%" stop-color="#0F172A" />
        <stop offset="100%" stop-color="#030712" />
      </radialGradient>
    </defs>
    <rect width="960" height="540" rx="28" fill="url(#spaceBg1)" stroke="#1E293B" stroke-width="2" />
    <!-- Stars -->
    <circle cx="120" cy="85" r="2.5" fill="#F8FAFC" opacity="0.8" />
    <circle cx="830" cy="95" r="3" fill="#38BDF8" opacity="0.9" />
    <circle cx="760" cy="420" r="2" fill="#FACC15" opacity="0.7" />
    <circle cx="180" cy="410" r="2.5" fill="#F8FAFC" opacity="0.6" />
    <!-- Gravitational Field Rings -->
    <circle cx="480" cy="340" r="230" fill="none" stroke="#38BDF8" stroke-width="1.8" stroke-dasharray="10 8" stroke-opacity="0.35" />
    <circle cx="480" cy="340" r="175" fill="none" stroke="#38BDF8" stroke-width="2.2" stroke-dasharray="8 6" stroke-opacity="0.55" />
    <!-- Planet Earth -->
    <circle cx="480" cy="340" r="118" fill="url(#earthGrad)" stroke="#7DD3FC" stroke-width="4" />
    <path d="M 420 285 Q 455 265 485 295 T 535 335 Q 505 375 445 350 Z" fill="#22C55E" fill-opacity="0.75" />
    <path d="M 510 250 Q 545 260 555 295 Q 525 305 510 250 Z" fill="#16A34A" fill-opacity="0.7" />
    <!-- Falling Object / Apple & Force Vectors -->
    <circle cx="480" cy="105" r="22" fill="#EF4444" stroke="#FCA5A5" stroke-width="3" />
    <path d="M 480 80 Q 492 68 500 76" fill="none" stroke="#22C55E" stroke-width="4" stroke-linecap="round" />
    <line x1="480" y1="135" x2="480" y2="205" stroke="#FACC15" stroke-width="6" stroke-linecap="round" />
    <polygon points="466,198 494,198 480,220" fill="#FACC15" />
    <!-- Side Force Vectors Pulling Inward -->
    <line x1="250" y1="210" x2="345" y2="265" stroke="#38BDF8" stroke-width="4" stroke-dasharray="6 4" />
    <polygon points="348,254 358,273 336,272" fill="#38BDF8" />
    <line x1="710" y1="210" x2="615" y2="265" stroke="#38BDF8" stroke-width="4" stroke-dasharray="6 4" />
    <polygon points="624,272 602,273 612,254" fill="#38BDF8" />
    <!-- Labels -->
    <rect x="65" y="130" width="235" height="54" rx="12" fill="#0F172A" stroke="#38BDF8" stroke-width="2" />
    <text x="182" y="164" text-anchor="middle" fill="#38BDF8" font-family="Consolas, monospace" font-weight="bold" font-size="20">GAYA TARIK MASSA</text>
    <rect x="655" y="130" width="240" height="54" rx="12" fill="#0F172A" stroke="#FACC15" stroke-width="2" />
    <text x="775" y="164" text-anchor="middle" fill="#FACC15" font-family="Consolas, monospace" font-weight="bold" font-size="20">g = 9.8 m/s² (BUMI)</text>
    <text x="480" y="512" text-anchor="middle" fill="#E2E8F0" font-family="Consolas, monospace" font-weight="bold" font-size="21">${escXml(formula || 'F = G · (m₁ · m₂) / r² — Hukum Gravitasi Universal')}</text>
  </svg>`;
}

/**
 * 2. Gravity Scene B: Sun, Earth & Moon Planetary Orbit System
 */
function buildPlanetaryOrbitSvg({ title, formula }) {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 960 540" width="960" height="540">
    <defs>
      <radialGradient id="sunCore" cx="50%" cy="50%" r="50%">
        <stop offset="0%" stop-color="#FEF08A" />
        <stop offset="55%" stop-color="#F59E0B" />
        <stop offset="100%" stop-color="#EA580C" stop-opacity="0.15" />
      </radialGradient>
    </defs>
    <rect width="960" height="540" rx="28" fill="#040814" stroke="#1E293B" stroke-width="2" />
    <!-- Solar Orbit Ellipse -->
    <ellipse cx="320" cy="270" rx="430" ry="185" fill="none" stroke="#38BDF8" stroke-width="2.5" stroke-dasharray="14 8" stroke-opacity="0.6" />
    <!-- Sun -->
    <circle cx="240" cy="270" r="88" fill="url(#sunCore)" />
    <circle cx="240" cy="270" r="56" fill="#FACC15" stroke="#FEF08A" stroke-width="4" />
    <text x="240" y="382" text-anchor="middle" fill="#FACC15" font-family="Consolas, monospace" font-weight="bold" font-size="20">MATAHARI (Massa Pusat)</text>
    <!-- Earth on Orbit -->
    <circle cx="670" cy="165" r="42" fill="#0284C7" stroke="#7DD3FC" stroke-width="3.5" />
    <path d="M 650 150 Q 670 140 685 162 T 665 185 Z" fill="#22C55E" />
    <text x="670" y="92" text-anchor="middle" fill="#38BDF8" font-family="Consolas, monospace" font-weight="bold" font-size="20">ORBIT BUMI</text>
    <!-- Moon Orbiting Earth -->
    <ellipse cx="670" cy="165" rx="115" ry="62" fill="none" stroke="#E2E8F0" stroke-width="2" stroke-dasharray="6 6" stroke-opacity="0.75" />
    <circle cx="778" cy="145" r="16" fill="#CBD5E1" stroke="#F8FAFC" stroke-width="2.5" />
    <text x="845" y="152" text-anchor="middle" fill="#E2E8F0" font-family="Consolas, monospace" font-size="18">BULAN</text>
    <!-- Gravitational Centripetal Force Vector -->
    <line x1="622" y1="180" x2="315" y2="252" stroke="#F43F5E" stroke-width="4.5" stroke-dasharray="10 6" />
    <polygon points="322,238 300,256 328,262" fill="#F43F5E" />
    <text x="480" y="510" text-anchor="middle" fill="#94A3B8" font-family="Consolas, monospace" font-size="20">${escXml(formula || 'Keseimbangan Kecepatan Orbit & Gaya Tarik Gravitasi')}</text>
  </svg>`;
}

/**
 * 3. Gravity Scene C: Earth vs Moon Gravity & Astronaut Jump Trajectory Comparison
 */
function buildGravityMassComparisonSvg({ title, formula }) {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 960 540" width="960" height="540">
    <rect width="960" height="540" rx="28" fill="#070B19" stroke="#1E293B" stroke-width="2" />
    <!-- Left Panel: Earth Gravity (1G) -->
    <rect x="45" y="45" width="415" height="420" rx="22" fill="#0F172A" stroke="#38BDF8" stroke-width="3" />
    <text x="252" y="92" text-anchor="middle" fill="#38BDF8" font-family="Consolas, monospace" font-weight="bold" font-size="24">DI BUMI (g = 9.8 m/s²)</text>
    <path d="M 75 395 Q 252 365 425 395" fill="none" stroke="#22C55E" stroke-width="8" stroke-linecap="round" />
    <!-- Low Jump Arc on Earth -->
    <path d="M 140 385 Q 252 290 360 385" fill="none" stroke="#38BDF8" stroke-width="5" stroke-dasharray="10 6" />
    <circle cx="252" cy="332" r="22" fill="#38BDF8" />
    <text x="252" y="255" text-anchor="middle" fill="#E2E8F0" font-family="Segoe UI, sans-serif" font-weight="bold" font-size="21">Lompatan Normal (~0.5m)</text>
    <text x="252" y="438" text-anchor="middle" fill="#94A3B8" font-family="Consolas, monospace" font-size="18">Massa Bumi Besar → Tarikan Kuat</text>

    <!-- Right Panel: Moon Gravity (1/6 G) -->
    <rect x="500" y="45" width="415" height="420" rx="22" fill="#0F172A" stroke="#FACC15" stroke-width="3" />
    <text x="707" y="92" text-anchor="middle" fill="#FACC15" font-family="Consolas, monospace" font-weight="bold" font-size="24">DI BULAN (g = 1.62 m/s²)</text>
    <path d="M 530 395 Q 707 365 880 395" fill="none" stroke="#94A3B8" stroke-width="8" stroke-linecap="round" />
    <!-- High Astronaut Jump Arc on Moon -->
    <path d="M 565 385 Q 707 110 850 385" fill="none" stroke="#FACC15" stroke-width="5" stroke-dasharray="10 6" />
    <circle cx="707" cy="185" r="24" fill="#FACC15" stroke="#FEF08A" stroke-width="3" />
    <text x="707" y="142" text-anchor="middle" fill="#FEF08A" font-family="Segoe UI, sans-serif" font-weight="bold" font-size="21">Lompatan 6× Lebih Tinggi (~3m)</text>
    <text x="707" y="438" text-anchor="middle" fill="#94A3B8" font-family="Consolas, monospace" font-size="18">Gravitasi Bulan Hanya 16.5% Bumi</text>

    <text x="480" y="512" text-anchor="middle" fill="#F8FAFC" font-family="Consolas, monospace" font-weight="bold" font-size="20">${escXml(formula || 'Perbandingan Gravitasi Permukaan: Bumi vs Bulan (6 : 1)')}</text>
  </svg>`;
}

/**
 * 4. Gravity Scene D: Spacetime Gravity Well & Cosmic Structure
 */
function buildSpacetimeGravityWellSvg({ title, formula }) {
  const gridLines = [];
  for (let i = 0; i <= 8; i++) {
    const x = 120 + i * 90;
    const pull = Math.max(0, 125 - Math.abs(x - 480) * 0.34);
    gridLines.push(
      `<path d="M ${x} 190 Q 480 ${250 + pull} ${x} 455" fill="none" stroke="#38BDF8" stroke-width="2" stroke-opacity="0.55" />`
    );
  }
  for (let j = 0; j < 5; j++) {
    const y = 215 + j * 48;
    const dip = (5 - j) * 26;
    gridLines.push(
      `<path d="M 110 ${y} Q 480 ${y + dip} 850 ${y}" fill="none" stroke="#818CF8" stroke-width="2.2" stroke-opacity="0.65" />`
    );
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 960 540" width="960" height="540">
    <rect width="960" height="540" rx="28" fill="#050814" stroke="#1E293B" stroke-width="2" />
    ${gridLines.join('\n')}
    <circle cx="480" cy="275" r="74" fill="#0284C7" stroke="#38BDF8" stroke-width="4" />
    <circle cx="265" cy="235" r="18" fill="#FACC15" />
    <circle cx="705" cy="245" r="22" fill="#A855F7" />
    <text x="480" y="102" text-anchor="middle" fill="#F8FAFC" font-family="Segoe UI, sans-serif" font-weight="900" font-size="30">${escXml(String(title || 'LENGKUNGAN GRAVITASI RUANG-WAKTU').slice(0, 42))}</text>
    <text x="480" y="510" text-anchor="middle" fill="#38BDF8" font-family="Consolas, monospace" font-size="20">${escXml(formula || 'Massa Melengkungkan Ruang-Waktu & Menjaga Keteraturan Kosmos')}</text>
  </svg>`;
}

/**
 * 5. AI Neural Network & Agent Graph SVG
 */
function buildAiNeuralSvg({ title, formula, sceneIndex }) {
  const inputVals = ['x₁', 'x₂', 'x₃', 'x₄', 'x₅'];
  const hiddenY = [110, 210, 310, 410];
  const inputY = [70, 165, 260, 355, 450];
  const outLabels = ['PLAN', 'TOOL', 'API', 'MEM', 'ACT', 'DONE'];

  const edges = [];
  inputY.forEach((iy, i) => {
    hiddenY.forEach((hy, j) => {
      const active = (i + j + sceneIndex) % 2 === 0;
      edges.push(
        `<line x1="150" y1="${iy}" x2="430" y2="${hy}" stroke="${active ? '#F97316' : '#6366F1'}" stroke-width="${active ? '2.8' : '1.4'}" stroke-opacity="${active ? '0.78' : '0.32'}" />`
      );
    });
  });

  hiddenY.forEach((hy, j) => {
    outLabels.forEach((_, k) => {
      const oy = 75 + k * 74;
      const active = (j + k + sceneIndex) % 2 === 0;
      edges.push(
        `<line x1="430" y1="${hy}" x2="680" y2="${oy}" stroke="${active ? '#38BDF8' : '#A855F7'}" stroke-width="${active ? 2.6 : 1.3}" stroke-opacity="${active ? '0.8' : '0.28'}" />`
      );
    });
  });

  const inputNodes = inputY
    .map(
      (y, i) => `<g><circle cx="150" cy="${y}" r="30" fill="#0F172A" stroke="#3B82F6" stroke-width="4" /><text x="150" y="${y + 8}" text-anchor="middle" fill="#F8FAFC" font-family="Consolas, monospace" font-size="20">${inputVals[i]}</text></g>`
    )
    .join('');

  const hiddenNodes = hiddenY
    .map(
      (y, j) => `<g><circle cx="430" cy="${y}" r="28" fill="#1E293B" stroke="${j % 2 === 0 ? '#14B8A6' : '#F97316'}" stroke-width="4" /><text x="430" y="${y + 7}" text-anchor="middle" fill="#E2E8F0" font-family="Consolas, monospace" font-size="18">h${j + 1}</text></g>`
    )
    .join('');

  const outNodes = outLabels
    .map((lbl, k) => {
      const y = 75 + k * 74;
      const highlight = k === (sceneIndex % outLabels.length);
      const barW = highlight ? 150 : 45 + ((k * 29 + sceneIndex * 17) % 95);
      return `<g><circle cx="680" cy="${y}" r="22" fill="${highlight ? '#F8FAFC' : '#1E293B'}" stroke="${highlight ? '#EF4444' : '#94A3B8'}" stroke-width="${highlight ? 4 : 2.5}" /><text x="720" y="${y + 7}" fill="${highlight ? '#38BDF8' : '#CBD5E1'}" font-family="Consolas, monospace" font-weight="bold" font-size="18">${escXml(lbl)}</text><rect x="790" y="${y - 11}" width="${barW}" height="22" rx="4" fill="${highlight ? '#3B82F6' : '#334155'}" /></g>`;
    })
    .join('');

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 960 540" width="960" height="540">
    <rect width="960" height="540" rx="28" fill="#090D16" stroke="#1E293B" stroke-width="2" />
    ${edges.join('\n')}
    ${inputNodes}
    ${hiddenNodes}
    ${outNodes}
    <text x="480" y="512" text-anchor="middle" fill="#94A3B8" font-family="Consolas, monospace" font-size="18">${escXml(formula || 'σ(W·x + b) → Autonomous Decision Architecture')}</text>
  </svg>`;
}

/**
 * 6. Black Hole / Singularity SVG (used ONLY when topic/scene explicitly discusses black holes)
 */
function buildScienceBlackHoleSvg({ title, formula }) {
  const rings = [210, 170, 132, 96].map((rx, i) => {
    const ry = Math.round(rx * 0.36);
    const colors = ['#F97316', '#FB923C', '#FBBF24', '#38BDF8'];
    return `<ellipse cx="480" cy="255" rx="${rx}" ry="${ry}" fill="none" stroke="${colors[i]}" stroke-width="${5 - i}" stroke-opacity="0.82" />`;
  });
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 960 540" width="960" height="540">
    <rect width="960" height="540" rx="28" fill="#060913" stroke="#1E293B" stroke-width="2" />
    ${rings.join('\n')}
    <circle cx="480" cy="255" r="56" fill="#000000" stroke="#FBBF24" stroke-width="3.5" />
    <text x="480" y="515" text-anchor="middle" fill="#94A3B8" font-family="Consolas, monospace" font-size="19">${escXml(formula || 'Rs = 2GM / c² · Event Horizon')}</text>
  </svg>`;
}

/**
 * 7. Editorial Runway / Productivity Metric SVG
 */
function buildProductivityEditorialSvg({ title, formula }) {
  const dashes = [0, 1, 2, 3, 4, 5, 6]
    .map((i) => `<rect x="${135 + i * 95}" y="128" width="52" height="12" rx="6" fill="#F8FAFC" />`)
    .join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 960 500" width="960" height="500">
    <rect x="45" y="65" width="870" height="138" rx="18" fill="#D9F99D" stroke="#1E293B" stroke-width="3.5" />
    <rect x="68" y="84" width="745" height="100" rx="10" fill="#334155" stroke="#0F172A" stroke-width="2.5" />
    ${dashes}
    <rect x="45" y="255" width="870" height="200" rx="24" fill="#0F172A" stroke="#38BDF8" stroke-width="3" />
    <text x="90" y="330" fill="#F8FAFC" font-family="Segoe UI, sans-serif" font-weight="bold" font-size="30">${escXml(String(title || 'OPTIMASI SISTEM').slice(0, 44))}</text>
    <text x="90" y="405" fill="#38BDF8" font-family="Consolas, monospace" font-weight="bold" font-size="40">${escXml(formula || '+240% EFFICIENCY')}</text>
  </svg>`;
}

/**
 * 8. System Design Step-by-Step Blueprint Diagram SVG
 */
function buildSystemBlueprintSvg({ title, bulletPoints, formula }) {
  const steps =
    Array.isArray(bulletPoints) && bulletPoints.length >= 3
      ? bulletPoints.slice(0, 3)
      : [
          title || '1. INPUT & KONTEKS UTAMA',
          '2. MEKANISME & INTERAKSI INTI',
          formula || '3. DAMPAK & HASIL TERUKUR',
        ];
  const cards = steps
    .map((stepText, idx) => {
      const y = 30 + idx * 165;
      const isFirst = idx === 0;
      return `<g>
        <rect x="40" y="${y}" width="880" height="128" rx="20" fill="#0F172A" stroke="${isFirst ? '#38BDF8' : '#475569'}" stroke-width="3" />
        <rect x="74" y="${y + 42}" width="44" height="44" rx="12" fill="${isFirst ? '#38BDF8' : '#1E293B'}" />
        <text x="96" y="${y + 72}" text-anchor="middle" fill="${isFirst ? '#0F172A' : '#F8FAFC'}" font-family="Consolas, monospace" font-weight="bold" font-size="22">${idx + 1}</text>
        <text x="145" y="${y + 74}" fill="#F8FAFC" font-family="Segoe UI, sans-serif" font-weight="800" font-size="26">${escXml(String(stepText).slice(0, 48))}</text>
      </g>`;
    })
    .join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 960 520" width="960" height="520">${cards}</svg>`;
}

/**
 * Generates and sanitizes an SVG string tailored to the specific scene content & index.
 */
function generateSceneSvg({ scene, sceneIndex = 0, creativeDirection = {} }) {
  const domain = creativeDirection.topic_domain || 'ai_technology';
  const sType = scene.scene_type || 'diagram_scene';
  const title = scene.on_screen_text || 'CIMOSPHERE';
  const formula = scene.formula_or_metric || '';
  const bulletPoints = scene.bullet_points || [];
  const dataPoints = scene.data_points || [];
  const combinedText = `${title} ${scene.narration || ''} ${scene.visual_concept || ''} ${formula}`.toLowerCase();

  let rawSvg = '';
  const isBlackHoleExplicit = /lubang hitam|black hole|singularitas|event horizon/i.test(combinedText);
  const isGravityOrSpace =
    domain === 'science_space' ||
    /gravitasi|gravity|planet|bumi|bulan|orbit|matahari|astronot|astronaut|antariksa|luar angkasa|jatuh|apel|massa/i.test(combinedText);

  if (isBlackHoleExplicit) {
    rawSvg = buildScienceBlackHoleSvg({ title, formula, sceneIndex });
  } else if (isGravityOrSpace) {
    if (/bulan.*lompat|lompat.*bulan|perbandingan|1\/6|1\.62|lebih ringan|lebih tinggi/i.test(combinedText)) {
      rawSvg = buildGravityMassComparisonSvg({ title, formula, sceneIndex });
    } else if (/orbit|mengelilingi|matahari|tata surya|berputar/i.test(combinedText)) {
      rawSvg = buildPlanetaryOrbitSvg({ title, formula, sceneIndex });
    } else if (/ruang[- ]?waktu|alam semesta|teratur|kosmos|lengkungan/i.test(combinedText)) {
      rawSvg = buildSpacetimeGravityWellSvg({ title, formula, sceneIndex });
    } else {
      const spaceVariants = [
        buildGravityEarthAppleSvg,
        buildPlanetaryOrbitSvg,
        buildGravityMassComparisonSvg,
        buildSpacetimeGravityWellSvg,
      ];
      rawSvg = spaceVariants[sceneIndex % spaceVariants.length]({ title, formula, sceneIndex });
    }
  } else if (domain === 'productivity_business') {
    rawSvg =
      sType === 'process_scene' || sType === 'diagram_scene'
        ? buildSystemBlueprintSvg({ title, bulletPoints, formula })
        : buildProductivityEditorialSvg({ title, formula, sceneIndex, dataPoints });
  } else if (domain === 'system_architecture' || sType === 'process_scene') {
    rawSvg = buildSystemBlueprintSvg({ title, bulletPoints, formula });
  } else {
    rawSvg =
      sceneIndex % 2 === 1
        ? buildSystemBlueprintSvg({ title, bulletPoints, formula })
        : buildAiNeuralSvg({ title, formula, sceneIndex, dataPoints });
  }

  const check = sanitizeSvg(rawSvg);
  if (!check.valid) {
    throw new Error(`Generated SVG failed sanitization: ${check.reason}`);
  }
  return check.sanitized;
}

module.exports = {
  generateSceneSvg,
  buildGravityEarthAppleSvg,
  buildPlanetaryOrbitSvg,
  buildGravityMassComparisonSvg,
  buildSpacetimeGravityWellSvg,
  buildAiNeuralSvg,
  buildScienceBlackHoleSvg,
  buildProductivityEditorialSvg,
  buildSystemBlueprintSvg,
};
