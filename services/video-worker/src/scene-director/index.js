'use strict';

/**
 * Module A — Dynamic Scene Director
 * Acts as the creative director for every Cimosphere video:
 *  1. Analyzes topic domain (AI/Tech, Science/Astrophysics, Productivity/Startup, System Design).
 *  2. Selects visual style & color palette inspired by ./video-editor/reference/ (Reference 1–4).
 *  3. Calls 9Router LLM (with fast multi-model fallback) when script/scenes need generation or expansion.
 *  4. Dynamically assigns diverse scene types from the 14-type registry, preventing layout repetition.
 *  5. Enriches each scene with domain-specific data points, comparisons, formulas, character poses,
 *     cloud speech bubbles, motion directives, and local asset requirements.
 */

const http = require('http');
const https = require('https');
const {
  SUPPORTED_SCENE_TYPES,
  validateAndNormalizeScenePlan,
} = require('../validators/schemas');
const { resolveCharacterForScene } = require('../character/character-library');

/**
 * Detects topic domain and assigns the optimal visual direction & palette
 * matching the 4 reference styles in ./video-editor/reference/.
 */
function classifyTopicDomain(topic = '', angle = '', tone = '') {
  const text = `${topic} ${angle}`.toLowerCase();

  // 1. Science / Space / Physics / Black Holes
  if (
    /(lubang hitam|black hole|bintang|galaksi|alam semesta|fisika|gravitasi|relativitas|kuantum|sains|astronomi|planet|roket|bulan|orbit|atmosfer|supernova)/.test(
      text
    )
  ) {
    return {
      domain: 'science_space',
      visual_style: 'cosmic_science_explainer',
      color_palette: 'cosmic_nebula_dark',
      mood: 'epic_scientific_discovery',
      visual_pacing: 'cinematic_progressive',
      reference_archetype: 'reference_3_4_manim_cosmic',
      preferred_scene_sequence: [
        'hero_scene',
        'illustration_scene',
        'timeline_scene',
        'diagram_scene',
        'data_visualization_scene',
        'conclusion_scene',
      ],
    };
  }

  // 2. Productivity / Deep Work / Startup / Business / Finance / Habits
  if (
    /(deep work|produktif|produktivitas|distraksi|startup|bisnis|runway|burn rate|manajemen waktu|kebiasaan|habit|karier|mental model|multitasking)/.test(
      text
    )
  ) {
    return {
      domain: 'productivity_business',
      visual_style: 'editorial_concept_grid',
      color_palette: 'editorial_warm_paper',
      mood: 'focused_editorial_clarity',
      visual_pacing: 'crisp_editorial',
      reference_archetype: 'reference_1_editorial_grid',
      preferred_scene_sequence: [
        'character_scene',
        'comparison_scene',
        'infographic_scene',
        'data_visualization_scene',
        'kinetic_typography_scene',
        'conclusion_scene',
      ],
    };
  }

  // 3. System Design / Cloud / Software Architecture / Databases
  if (
    /(system design|arsitektur|load balancer|cache|database|cloud|server|microservice|backend|devops|docker|kubernetes)/.test(
      text
    )
  ) {
    return {
      domain: 'system_architecture',
      visual_style: 'system_blueprint_explainer',
      color_palette: 'system_blueprint_light',
      mood: 'structured_engineering_blueprint',
      visual_pacing: 'step_by_step_technical',
      reference_archetype: 'reference_2_system_design',
      preferred_scene_sequence: [
        'hero_scene',
        'diagram_scene',
        'process_scene',
        'comparison_scene',
        'infographic_scene',
        'conclusion_scene',
      ],
    };
  }

  // 4. Default: AI / Neural Networks / Agents / Prompting / Technology (3Blue1Brown / Hyperframes Dark Math)
  return {
    domain: 'ai_technology',
    visual_style: 'hyperframes_manim_dark',
    color_palette: 'hyperframes_dark_math',
    mood: 'futuristic_analytical',
    visual_pacing: 'dynamic_tech',
    reference_archetype: 'reference_3_4_hyperframes_ai',
    preferred_scene_sequence: [
      'hero_scene',
      'full_visual_scene',
      'diagram_scene',
      'process_scene',
      'comparison_scene',
      'conclusion_scene',
    ],
  };
}

/**
 * Calls 9Router /v1/chat/completions with an ordered list of fast models so it never hangs.
 */
function call9RouterChatCompletion(messages, maxTokens = 3500, timeoutMs = 28000) {
  const baseUrl = (process.env.AI_ROUTER_BASE_URL || 'http://localhost:20128/v1')
    .replace('host.docker.internal', '127.0.0.1');
  const apiKey = process.env.AI_ROUTER_API_KEY || '';

  const candidateModels = [
    'gemini/gemini-3.1-flash-lite-preview',
    'oc/big-pickle',
    process.env.AI_MODEL_METADATA || 'gemini/gemini-3.5-flash-lite',
    process.env.AI_MODEL_SCRIPT || 'gemini/gemini-3.6-flash',
  ];

  function tryModel(modelId) {
    return new Promise((resolve, reject) => {
      const urlObj = new URL(`${baseUrl.replace(/\/$/, '')}/chat/completions`);
      const lib = urlObj.protocol === 'https:' ? https : http;
      const payload = JSON.stringify({
        model: modelId,
        stream: false,
        temperature: 0.35,
        max_tokens: maxTokens,
        messages,
      });

      const req = lib.request(
        urlObj,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Content-Length': Buffer.byteLength(payload),
            ...(apiKey ? { Authorization: `Bearer ${apiKey}` } : {}),
          },
        },
        (res) => {
          let raw = '';
          res.on('data', (c) => { raw += c.toString(); });
          res.on('end', () => {
            if (res.statusCode !== 200) {
              return reject(new Error(`HTTP ${res.statusCode}: ${raw.slice(0, 200)}`));
            }
            try {
              const parsed = JSON.parse(raw);
              const content =
                parsed.choices &&
                parsed.choices[0] &&
                parsed.choices[0].message &&
                parsed.choices[0].message.content;
              if (!content) return reject(new Error('Empty content from 9Router'));
              resolve({ model: modelId, content });
            } catch (e) {
              reject(e);
            }
          });
        }
      );
      req.on('error', reject);
      req.setTimeout(timeoutMs, () => {
        req.destroy(new Error(`Timeout after ${timeoutMs}ms on ${modelId}`));
      });
      req.write(payload);
      req.end();
    });
  }

  return (async () => {
    let lastErr = null;
    for (const m of candidateModels) {
      try {
        return await tryModel(m);
      } catch (err) {
        lastErr = err;
      }
    }
    throw lastErr || new Error('All 9Router candidate models failed');
  })();
}

/**
 * Extracts structured JSON from LLM response text, stripping optional markdown fences.
 */
function parseJsonFromLlm(rawText) {
  let text = String(rawText || '').trim();
  const fence = '```';
  if (text.startsWith(fence)) {
    text = text.slice(fence.length).replace(/^[a-zA-Z]*[\r\n]+/, '').trim();
  }
  if (text.endsWith(fence)) {
    text = text.slice(0, -fence.length).trim();
  }
  const first = text.indexOf('{');
  const last = text.lastIndexOf('}');
  if (first !== -1 && last > first) {
    text = text.slice(first, last + 1);
  }
  return JSON.parse(text);
}

/**
 * Generates domain-specific visual enrichment (formulas, comparison tables, process steps,
 * data points, and top header chips) for each scene so every scene renderer has rich structured data.
 */
function enrichSceneWithDomainData(scene, idx, totalScenes, topic, domainInfo) {
  const sType = scene.scene_type;
  const narr = String(scene.narration || '');
  const sentences = narr
    .split(/(?<=[.!?])\s+/)
    .map((x) => x.trim())
    .filter(Boolean);

  // Extract or synthesize domain-relevant bullet points
  const domainDefaultBullets =
    domainInfo.domain === 'productivity_business'
      ? [
          narr || scene.on_screen_text || topic,
          'Mengeliminasi distraksi & residu perhatian (attention residue)',
          'Melatih fokus kognitif 60–90 menit untuk output bernilai tinggi',
        ]
      : domainInfo.domain === 'science_space'
      ? [
          narr || scene.on_screen_text || topic,
          'Runtuhnya inti bintang masif ketika bahan bakar fusi nuklir habis',
          'Kelengkungan ruang-waktu ekstrem di sekitar Event Horizon',
        ]
      : [
          narr || scene.on_screen_text || topic,
          'Perencanaan otonom (Reasoning & Sub-task Decomposition)',
          'Eksekusi tools, API & evaluasi mandiri hingga tujuan tercapai',
        ];

  const bullets =
    Array.isArray(scene.bullet_points) && scene.bullet_points.length >= 2
      ? scene.bullet_points
      : sentences.length >= 2
      ? [
          ...sentences.slice(0, 3).map((s) => s.slice(0, 78)),
          ...(sentences.length === 2 ? [domainDefaultBullets[2]] : []),
        ]
      : domainDefaultBullets;

  // Domain-specific formula or key metric badge (inspired by Reference 3 & 4 Manim/Hyperframes)
  let formulaOrMetric = scene.formula_or_metric || '';
  if (!formulaOrMetric) {
    if (domainInfo.domain === 'ai_technology') {
      const aiFormulas = [
        'π*(a|s) = argmax Q(s, a)',
        'σ(W·x + b) → Hidden State',
        'Context ⊕ Memory ⊕ Tools → Action',
        'ReAct: Thought → Act → Observe',
        'Loss: ∇L = ∂L/∂w → Optimal',
        'Autonomous Execution = 100%',
      ];
      formulaOrMetric = aiFormulas[idx % aiFormulas.length];
    } else if (domainInfo.domain === 'science_space') {
      const sciFormulas = [
        'Rs = 2GM / c² (Radius Schwarzschild)',
        'F_grav > P_fusion → Core Collapse',
        't′ = t / √(1 − 2GM/rc²)',
        'ρ → ∞ (Singularitas Ruang-Waktu)',
        'v_esc ≥ c (300.000 km/s)',
        'E = mc² · Horizon Peristiwa',
      ];
      formulaOrMetric = sciFormulas[idx % sciFormulas.length];
    } else if (domainInfo.domain === 'productivity_business') {
      const prodFormulas = [
        'Output = Waktu × Intensitas Fokus',
        'Deep Work: +240% Output Kognitif',
        'Context Switching = −40% Efisiensi',
        '90m Fokus Penuh > 8h Multitasking',
        'Attention Residue → 0%',
        'Fokus Terstruktur = Hasil Maksimal',
      ];
      formulaOrMetric = prodFormulas[idx % prodFormulas.length];
    } else {
      const sysFormulas = [
        'Throughput: 100K req/s · p99 < 12ms',
        'Availability: 99.99% SLA',
        'Pipeline: Input → Process → Output',
        'Scale: Horizontal Sharding & Cache',
        'Zero Bottleneck Architecture',
        'Verified Production System',
      ];
      formulaOrMetric = sysFormulas[idx % sysFormulas.length];
    }
  }

  // Comparison structure for comparison_scene
  let comparison = scene.comparison;
  if (!comparison || !comparison.left_title) {
    if (domainInfo.domain === 'productivity_business') {
      comparison = {
        left_title: 'SHALLOW WORK (DISTRANSI)',
        left_badge: '❌ EFISIENSI RENDAH',
        left_points: [
          'Buka notifikasi & chat tiap 5 menit',
          'Attention residue menguras energi otak',
          'Sibuk seharian tapi output dangkal',
        ],
        right_title: 'DEEP WORK (FOKUS PENUH)',
        right_badge: '✅ OUTPUT TINGGI',
        right_points: [
          'Blok waktu 60–90 menit tanpa gangguan',
          'Koneksi mielin otak bekerja maksimal',
          'Menyelesaikan tugas sulit 3× lebih cepat',
        ],
      };
    } else if (domainInfo.domain === 'science_space') {
      comparison = {
        left_title: 'BINTANG STABIL (FUSI AKTIF)',
        left_badge: '⚖️ SETIMBANG',
        left_points: [
          'Tekanan radiasi fusi nuklir mendorong keluar',
          'Menahan tarikan gravitasi massa bintang',
          'Memancarkan cahaya & energi stabil',
        ],
        right_title: 'KERUNTUHAN GRAVITASI',
        right_badge: '🌀 LUBANG HITAM',
        right_points: [
          'Bahan bakar nuklir habis di inti bintang',
          'Gravitasi meremukkan massa ke satu titik',
          'Terbentuk Event Horizon & Singularitas',
        ],
      };
    } else {
      comparison = {
        left_title: 'CHATBOT AI BIASA (PASIF)',
        left_badge: '💬 HANYA TEKS',
        left_points: [
          'Menunggu prompt di setiap langkah',
          'Tidak punya akses tools / API eksternal',
          'Hanya memberikan saran teks statis',
        ],
        right_title: 'AUTONOMOUS AI AGENT',
        right_badge: '⚡ EKSEKUSI MANDIRI',
        right_points: [
          'Menyusun rencana multi-langkah otomatis',
          'Memanggil browser, database & API',
          'Mengevaluasi hasil hingga tugas tuntas',
        ],
      };
    }
  }

  // Data points for data_visualization_scene / infographic_scene / timeline_scene
  let dataPoints = Array.isArray(scene.data_points) && scene.data_points.length >= 3
    ? scene.data_points
    : [];
  if (dataPoints.length === 0) {
    if (domainInfo.domain === 'productivity_business') {
      dataPoints = [
        { label: 'Deep Focus (90m)', value: 94, unit: '%', highlight: true },
        { label: 'Single Tasking', value: 78, unit: '%', highlight: false },
        { label: 'Light Multitask', value: 42, unit: '%', highlight: false },
        { label: 'Notifikasi Aktif', value: 21, unit: '%', highlight: false },
      ];
    } else if (domainInfo.domain === 'science_space') {
      dataPoints = [
        { label: 'Bintang Masif (>20 M☉)', value: 25, unit: 'tahap 1', highlight: false },
        { label: 'Supernova Core Collapse', value: 55, unit: 'tahap 2', highlight: false },
        { label: 'Event Horizon (v=c)', value: 85, unit: 'tahap 3', highlight: true },
        { label: 'Singularitas Gravitasi', value: 100, unit: 'tahap 4', highlight: true },
      ];
    } else {
      dataPoints = [
        { label: '1. Perception & Goal', value: 92, unit: 'Input', highlight: false },
        { label: '2. Reasoning & Plan', value: 96, unit: 'LLM', highlight: true },
        { label: '3. Tool & API Action', value: 89, unit: 'Act', highlight: true },
        { label: '4. Self-Reflection', value: 98, unit: 'Verify', highlight: false },
      ];
    }
  }

  return {
    ...scene,
    formula_or_metric: formulaOrMetric,
    bullet_points: bullets,
    comparison,
    data_points: dataPoints,
  };
}

/**
 * Upgrades an incoming payload (from n8n or direct API call) into a complete,
 * validated Dynamic Scene Plan with diverse scene types, character poses, and asset requirements.
 */
async function buildOrUpgradeScenePlan(payload = {}) {
  const contentId = String(payload.content_id || payload.video_id || 'CIM-001').trim();
  const topic = String(payload.topic || 'Bagaimana AI Agent Bekerja?').trim();
  const angle = String(payload.angle || 'Penjelasan praktis untuk pemula').trim();
  const audience = String(payload.audience || 'Pemula').trim();
  const tone = String(payload.tone || 'Edukasi santai').trim();
  const cta = String(payload.cta || 'Ikuti Cimosphere untuk belajar AI setiap hari').trim();
  const durationSec = Math.max(60, Math.min(120, Number(payload.duration_sec || 90)));

  const domainInfo = classifyTopicDomain(topic, angle, tone);

  let rawScenes = Array.isArray(payload.scenes) ? payload.scenes : [];
  let title = payload.title || topic;
  let description = payload.description || `Penjelasan visual Cimosphere tentang ${topic}`;
  let hashtags = Array.isArray(payload.hashtags) && payload.hashtags.length
    ? payload.hashtags
    : ['#Cimosphere', '#EdukasiAI', '#Teknologi', '#BelajarBareng'];
  let hook = payload.hook || '';

  // If no scenes were provided, call 9Router LLM to generate the complete script & dynamic scene plan
  if (rawScenes.length === 0) {
    try {
      const sysPrompt = [
        'Kamu adalah Dynamic Scene Director untuk Cimosphere — karakter astronot biru engineer harian.',
        'Keluarkan HANYA JSON valid tanpa markdown code fence.',
        `Pilih scene_type yang berbeda untuk setiap scene dari daftar resmi ini: ${SUPPORTED_SCENE_TYPES.join(', ')}.`,
        'JANGAN mengulang scene_type yang sama secara berurutan.',
        `Total durasi seluruh 6 scene harus tepat ${durationSec} detik.`,
      ].join('\n');

      const usrPrompt = [
        `Buatkan naskah Bahasa Indonesia dan rencana 6 scene visual untuk topik: "${topic}"`,
        `Angle: ${angle} | Audiens: ${audience} | Tone: ${tone} | Durasi: ${durationSec} detik | CTA: ${cta}`,
        `Gaya visual yang direkomendasikan: ${domainInfo.visual_style} (${domainInfo.color_palette})`,
        `Urutan scene_type yang disarankan: ${domainInfo.preferred_scene_sequence.join(' -> ')}`,
        'Kembalikan JSON dengan struktur:',
        JSON.stringify({
          title: 'Judul menarik <= 65 karakter',
          description: 'Deskripsi singkat 2 kalimat',
          hashtags: ['#Cimosphere', '#Edukasi'],
          hook: 'Kalimat pembuka yang memancing rasa ingin tahu',
          scenes: [
            {
              scene_id: 'scene_001',
              scene_type: domainInfo.preferred_scene_sequence[0],
              section: '01 HOOK',
              duration_seconds: 12,
              on_screen_text: 'HEADLINE SINGKAT <= 6 KATA',
              subheadline: 'Ringkasan konsep visual 1 kalimat',
              narration: 'Kalimat narasi voice-over Bahasa Indonesia yang mengalir alami...',
              speech_bubble: 'Kalimat singkat yang diucapkan karakter di bubble awan!',
              formula_or_metric: 'Rumus atau angka kunci topik ini',
              bullet_points: ['Poin 1', 'Poin 2', 'Poin 3'],
              visual_concept: 'Deskripsi ilustrasi/diagram SVG yang harus digambar',
              character: {
                visible: true,
                pose: 'explaining',
                expression: 'curious',
                position: 'right',
              },
              transition_out: 'zoom_transition',
            },
          ],
        }),
      ].join('\n');

      const llmRes = await call9RouterChatCompletion([
        { role: 'system', content: sysPrompt },
        { role: 'user', content: usrPrompt },
      ]);
      const parsed = parseJsonFromLlm(llmRes.content);
      if (Array.isArray(parsed.scenes) && parsed.scenes.length >= 3) {
        rawScenes = parsed.scenes;
        title = parsed.title || title;
        description = parsed.description || description;
        hashtags = Array.isArray(parsed.hashtags) ? parsed.hashtags : hashtags;
        hook = parsed.hook || hook;
      }
    } catch (_) {
      // Fallback to deterministic domain-aware scene builder if 9Router is temporarily unreachable
    }
  }

  // If rawScenes is still empty (offline fallback), construct a 6-scene plan from topic/narration
  if (rawScenes.length === 0) {
    const baseNarration =
      payload.narration ||
      `Pernah penasaran tentang ${topic}? Yuk kita bedah cara kerjanya bersama Cimosphere! Konsep ini sangat penting untuk memahami bagaimana sistem modern bekerja secara efektif. Pertama, kita mulai dari fondasi utamanya dan bagaimana setiap komponen saling terhubung. Kedua, perhatikan bagaimana proses ini berjalan langkah demi langkah menghasilkan dampak nyata. Ketiga, bandingkan pendekatan terstruktur ini dengan cara konvensional yang sering membuang waktu. Kesimpulannya, memahami ${topic} membuka peluang besar bagi kamu. ${cta}!`;
    const parts = baseNarration.match(/[^.!?]+[.!?]+/g) || [baseNarration];
    const perScene = Math.round(durationSec / 6);
    rawScenes = domainInfo.preferred_scene_sequence.map((st, idx) => ({
      scene_id: `scene_00${idx + 1}`,
      scene_type: st,
      section: `0${idx + 1} · ${st.replace('_scene', '').toUpperCase()}`,
      duration_seconds: idx === 5 ? durationSec - perScene * 5 : perScene,
      on_screen_text: idx === 0 ? topic.toUpperCase().slice(0, 42) : `TAHAP 0${idx + 1}: ${st.replace('_scene', '').toUpperCase()}`,
      narration: parts[idx] ? parts[idx].trim() : `${topic} — bagian ${idx + 1}.`,
      visual_concept: `Visualisasi ${st} untuk ${topic}`,
    }));
  }

  // Assign domain-specific diverse scene types if the incoming scenes don't already have diverse valid types
  const prefSeq = domainInfo.preferred_scene_sequence;
  const upgradedScenes = rawScenes.map((s, idx) => {
    let assignedType = s.scene_type;
    if (!assignedType || !SUPPORTED_SCENE_TYPES.includes(assignedType)) {
      if (idx === 0) {
        assignedType = prefSeq[0];
      } else if (idx === rawScenes.length - 1) {
        assignedType = 'conclusion_scene';
      } else {
        // Also inspect narration keywords for smart scene type selection
        const text = `${s.section || ''} ${s.on_screen_text || ''} ${s.narration || ''} ${s.visual_description || ''}`.toLowerCase();
        if (/(banding|vs|beda|dibandingkan|sedangkan|biasa vs)/.test(text)) {
          assignedType = 'comparison_scene';
        } else if (/(tahap|langkah|pertama|kedua|ketiga|proses|alur|step)/.test(text)) {
          assignedType = idx % 2 === 0 ? 'process_scene' : 'diagram_scene';
        } else if (/(sejarah|kronologi|waktu|detik|evolusi|mulai dari|awalnya)/.test(text)) {
          assignedType = 'timeline_scene';
        } else if (/(persen|angka|data|statistik|riset|grafik|naik|turun)/.test(text)) {
          assignedType = 'data_visualization_scene';
        } else if (/(contoh|studi kasus|misalnya|bayangkan|simulasi)/.test(text)) {
          assignedType = 'infographic_scene';
        } else if (/(intinya|singkatnya|kutipan|prinsip|aturan)/.test(text)) {
          assignedType = 'kinetic_typography_scene';
        } else {
          assignedType = prefSeq[idx % prefSeq.length];
        }
      }
    }

    const baseScene = {
      ...s,
      scene_id: s.scene_id || `scene_${String(idx + 1).padStart(3, '0')}`,
      scene_type: assignedType,
    };

    const enriched = enrichSceneWithDomainData(
      baseScene,
      idx,
      rawScenes.length,
      topic,
      domainInfo
    );
    const charResolved = resolveCharacterForScene(enriched, idx, rawScenes.length);
    return {
      ...enriched,
      character: charResolved,
    };
  });

  const topChips = upgradedScenes
    .slice(0, 6)
    .map((s, i) => {
      const clean = String(s.on_screen_text || s.section || `0${i + 1}`)
        .replace(/^(0\d\s*[·|-]\s*)/, '')
        .split(/\s+/)
        .slice(0, 2)
        .join(' ')
        .toUpperCase();
      return `0${i + 1} ${clean.slice(0, 12)}`;
    });

  const candidatePlan = {
    video_id: contentId,
    content_id: contentId,
    topic,
    title,
    description,
    hashtags,
    hook: hook || upgradedScenes[0].narration,
    estimated_duration_sec: durationSec,
    creative_direction: {
      visual_style: domainInfo.visual_style,
      color_palette: domainInfo.color_palette,
      mood: domainInfo.mood,
      visual_pacing: domainInfo.visual_pacing,
      topic_domain: domainInfo.domain,
      reference_archetype: domainInfo.reference_archetype,
      top_chips: topChips,
    },
    scenes: upgradedScenes,
  };

  const validation = validateAndNormalizeScenePlan(candidatePlan, durationSec);
  if (!validation.valid) {
    throw new Error(`ScenePlan validation failed: ${validation.errors.join('; ')}`);
  }

  // Re-attach resolved character fields after normalization
  validation.plan.scenes = validation.plan.scenes.map((sc, idx) => ({
    ...upgradedScenes[idx],
    ...sc,
    character: resolveCharacterForScene({ ...upgradedScenes[idx], ...sc }, idx, validation.plan.scenes.length),
  }));

  return validation.plan;
}

module.exports = {
  classifyTopicDomain,
  call9RouterChatCompletion,
  parseJsonFromLlm,
  buildOrUpgradeScenePlan,
};
