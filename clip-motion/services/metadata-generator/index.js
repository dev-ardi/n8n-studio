'use strict';

/**
 * Per-Clip Publish-Ready Metadata Generator (`clip-motion/services/metadata-generator/index.js`)
 * Implements AGENTS.md Part 3.8:
 *  - Generates a separate `.txt` metadata file for EVERY rendered clip (`clip_01.txt`, `clip_02.txt`, ...)
 *    matching its video basename (`clip_01.mp4`, `clip_02.mp4`, ...).
 *  - Output is ready to copy-paste directly into TikTok, YouTube Shorts, or Reels:
 *      Title:
 *      Source:
 *      Context:
 *      Description:
 *      Hashtags:
 *      Source Credit:
 *  - Uses 9Router LLM when available with deterministic high-quality offline fallback so rate limits
 *    never block metadata creation. Never injects Cimosphere promotional CTAs.
 */

const fs = require('fs');
const path = require('path');
const http = require('http');

const FORBIDDEN_PROMO_RE = /\b(follow|ikuti|subscribe)\s+cimosphere\b/gi;

function cleanNoPromo(text) {
  return String(text || '')
    .replace(FORBIDDEN_PROMO_RE, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function buildSourceLine(sourceMetadata = {}) {
  const url = String(sourceMetadata.webpage_url || sourceMetadata.source_url || '').trim();
  const uploader = String(sourceMetadata.uploader || '').trim();
  const isHttp = /^https?:\/\//i.test(url);
  const generic = new Set(['youtube', 'tiktok', 'local_file', 'local studio media', 'telegram direct upload', 'direct_url', '']);
  const speaker = !generic.has(uploader.toLowerCase()) ? uploader : '';

  if (speaker && isHttp) return `${speaker} — ${url}`;
  if (isHttp) return url;
  if (speaker) return speaker;
  return String(sourceMetadata.title || 'Sumber Video Asli').trim();
}

function buildSourceCreditLine(sourceMetadata = {}) {
  const url = String(sourceMetadata.webpage_url || sourceMetadata.source_url || '').trim();
  const uploader = String(sourceMetadata.uploader || '').trim();
  const title = String(sourceMetadata.title || '').trim();
  const isHttp = /^https?:\/\//i.test(url);
  const generic = new Set(['youtube', 'tiktok', 'local_file', 'local studio media', 'telegram direct upload', 'direct_url', '']);
  const speaker = !generic.has(uploader.toLowerCase()) ? uploader : '';

  const parts = [];
  if (speaker) parts.push(`Narasumber / Kreator: ${speaker}`);
  if (title) parts.push(`Video Asli: "${title}"`);
  if (isHttp) parts.push(`Link: ${url}`);
  if (parts.length === 0) return 'Sumber asli milik kreator terkait.';
  return `Credit — ${parts.join(' | ')}`;
}

function extractTopHashtags({ category = 'education', title = '', topic = '', excerpt = '', uploader = '' }) {
  const baseByCat = {
    podcast: ['#podcast', '#podcastindonesia', '#obrolanbermakna', '#clippodcast', '#shorts'],
    movie: ['#movieclip', '#film', '#cuplikanfilm', '#sinema', '#shorts'],
    storytelling: ['#movieclip', '#storytelling', '#cuplikanfilm', '#cerita', '#shorts'],
    education: ['#edukasi', '#belajar', '#wawasan', '#faktamenarik', '#shorts'],
    business: ['#bisnis', '#edukasibisnis', '#insight', '#finansial', '#shorts'],
    motivation: ['#motivasi', '#mindset', '#inspirasi', '#pengembangandiri', '#shorts'],
    minimalist: ['#perspektif', '#filosofi', '#wawasan', '#insight', '#shorts'],
  };
  const tags = [...(baseByCat[String(category || '').toLowerCase()] || baseByCat.education)];

  const stop = new Set([
    'yang', 'dan', 'atau', 'dari', 'untuk', 'dengan', 'pada', 'dalam', 'adalah', 'itu', 'ini',
    'kita', 'kami', 'saya', 'kamu', 'anda', 'mereka', 'tidak', 'bisa', 'akan', 'juga', 'karena',
    'tentang', 'bagaimana', 'kenapa', 'mana', 'video', 'clip', 'klip', 'bagian', 'menit', 'detik',
    'the', 'and', 'for', 'with', 'that', 'this', 'from', 'what', 'when', 'where', 'have',
  ]);

  const rawWords = `${topic} ${title} ${uploader} ${excerpt.slice(0, 260)}`
    .toLowerCase()
    .replace(/[^a-z0-9\s]/gi, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 4 && !stop.has(w) && !/^\d+$/.test(w));

  const seen = new Set(tags.map((t) => t.toLowerCase()));
  for (const w of rawWords) {
    const tag = `#${w}`;
    if (!seen.has(tag)) {
      seen.add(tag);
      tags.push(tag);
    }
    if (tags.length >= 9) break;
  }
  return tags.join(' ');
}

function call9RouterClipMetadataLlm({ sourceMetadata, clipCandidate }) {
  return new Promise((resolve) => {
    const routerUrl = process.env.AI_ROUTER_BASE_URL || 'http://127.0.0.1:20128/v1';
    const model = process.env.AI_MODEL_METADATA || 'gemini/gemini-3.5-flash-lite';
    let parsedUrl;
    try {
      parsedUrl = new URL(`${routerUrl.replace(/\/$/, '')}/chat/completions`);
    } catch (_) {
      return resolve(null);
    }

    const sysPrompt = [
      'Anda adalah editor media sosial profesional untuk konten klip pendek (TikTok, YouTube Shorts, Instagram Reels).',
      'Tugas Anda membuat metadata copy-paste siap upload dalam Bahasa Indonesia yang menarik, akurat, dan natural.',
      'ATURAN WAJIB:',
      '1. DILARANG KERAS menulis promosi seperti "Follow Cimosphere", "Ikuti Cimosphere", atau promosi akun sendiri.',
      '2. Kembalikan HANYA JSON valid tanpa markdown fence dengan key persis:',
      '   { "title": "...", "context": "...", "description": "...", "hashtags": "#tag1 #tag2 ..." }',
      '3. Title singkat (<= 75 karakter), hook kuat, tidak clickbait palsu.',
      '4. Context 1-2 kalimat menjelaskan konteks pembicaraan dan inti klip.',
      '5. Description 2-3 kalimat siap tempel ke TikTok/Shorts (tanpa promosi Cimosphere).',
      '6. Hashtags 6-9 tagar relevan dipisahkan spasi.',
    ].join('\n');

    const userPrompt = [
      `Judul Video Sumber: ${sourceMetadata.title || ''}`,
      `Narasumber / Channel: ${sourceMetadata.uploader || ''}`,
      `Kategori: ${clipCandidate.content_category || 'education'}`,
      `Timestamp: ${clipCandidate.original_timestamp_label || `${clipCandidate.start_sec}s - ${clipCandidate.end_sec}s`}`,
      `Topik / Hook: ${clipCandidate.topic || clipCandidate.hook_description || ''}`,
      `Transkrip Klip: ${String(clipCandidate.transcript_excerpt || '').slice(0, 1200)}`,
    ].join('\n');

    const bodyStr = JSON.stringify({
      model,
      stream: false,
      max_tokens: 1024,
      temperature: 0.4,
      messages: [
        { role: 'system', content: sysPrompt },
        { role: 'user', content: userPrompt },
      ],
    });

    const req = http.request(
      {
        hostname: parsedUrl.hostname,
        port: parsedUrl.port || 20128,
        path: parsedUrl.pathname,
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Content-Length': Buffer.byteLength(bodyStr),
          Authorization: `Bearer ${process.env.AI_ROUTER_API_KEY || '9router-local'}`,
        },
        timeout: 18000,
      },
      (res) => {
        let raw = '';
        res.on('data', (c) => { raw += c.toString(); });
        res.on('end', () => {
          try {
            const j = JSON.parse(raw);
            let txt = (j.choices && j.choices[0] && j.choices[0].message && j.choices[0].message.content) || '';
            txt = txt.replace(/^```(?:json)?/i, '').replace(/```$/i, '').trim();
            const firstBrace = txt.indexOf('{');
            const lastBrace = txt.lastIndexOf('}');
            if (firstBrace !== -1 && lastBrace > firstBrace) {
              const obj = JSON.parse(txt.slice(firstBrace, lastBrace + 1));
              if (obj.title && obj.description) {
                return resolve(obj);
              }
            }
          } catch (_) {}
          resolve(null);
        });
      }
    );
    req.on('error', () => resolve(null));
    req.on('timeout', () => { req.destroy(); resolve(null); });
    req.write(bodyStr);
    req.end();
  });
}

async function generateClipMetadataTxt({
  clipId,
  sourceMetadata = {},
  clipCandidate = {},
  outputTxtPath,
  useLlm = true,
}) {
  const sourceLine = buildSourceLine(sourceMetadata);
  const sourceCreditLine = buildSourceCreditLine(sourceMetadata);
  const excerpt = String(clipCandidate.transcript_excerpt || '').trim();
  const tsLabel = clipCandidate.original_timestamp_label || `${Math.round(clipCandidate.start_sec || 0)}s - ${Math.round(clipCandidate.end_sec || 0)}s`;

  const llmObj = useLlm ? await call9RouterClipMetadataLlm({ sourceMetadata, clipCandidate }) : null;

  const fallbackTitle = cleanNoPromo(
    clipCandidate.topic ||
      (sourceMetadata.title ? sourceMetadata.title.split('|')[0].trim() : '') ||
      clipCandidate.hook_description ||
      `Highlight ${clipId}`
  ).slice(0, 85);

  const fallbackContext = cleanNoPromo(
    clipCandidate.context_transition
      ? `${clipCandidate.context_transition}. ${excerpt ? `Cuplikan membahas: "${excerpt.slice(0, 180)}${excerpt.length > 180 ? '...' : ''}"` : ''}`
      : `Cuplikan dari "${sourceMetadata.title || 'video sumber'}" (${tsLabel})${excerpt ? ` yang mengulas: "${excerpt.slice(0, 180)}${excerpt.length > 180 ? '...' : ''}"` : ''}.`
  );

  const fallbackDescription = cleanNoPromo(
    `${fallbackTitle}. ${excerpt ? `${excerpt.slice(0, 200)}${excerpt.length > 200 ? '...' : ''}` : 'Simak poin penting dari cuplikan lengkap ini.'} Tonton video lengkapnya melalui tautan sumber di bawah.`
  );

  const fallbackHashtags = extractTopHashtags({
    category: clipCandidate.content_category,
    title: sourceMetadata.title || '',
    topic: clipCandidate.topic || '',
    excerpt,
    uploader: sourceMetadata.uploader || '',
  });

  const title = cleanNoPromo((llmObj && llmObj.title) || fallbackTitle) || fallbackTitle;
  const context = cleanNoPromo((llmObj && llmObj.context) || fallbackContext) || fallbackContext;
  const description = cleanNoPromo((llmObj && llmObj.description) || fallbackDescription) || fallbackDescription;
  const hashtags = cleanNoPromo((llmObj && llmObj.hashtags) || fallbackHashtags) || fallbackHashtags;

  const content = [
    `Title: ${title}`,
    ``,
    `Source: ${sourceLine}`,
    ``,
    `Context:`,
    context,
    ``,
    `Description:`,
    description,
    ``,
    `Hashtags:`,
    hashtags,
    ``,
    `Source Credit:`,
    sourceCreditLine,
    ``,
  ].join('\n');

  fs.mkdirSync(path.dirname(outputTxtPath), { recursive: true });
  fs.writeFileSync(outputTxtPath, content, 'utf8');

  return {
    clip_id: clipId,
    txt_path: outputTxtPath,
    file_name: path.basename(outputTxtPath),
    size_bytes: Buffer.byteLength(content, 'utf8'),
    generated_via: llmObj ? '9router_llm' : 'deterministic_fallback',
    fields: {
      title,
      source: sourceLine,
      context,
      description,
      hashtags,
      source_credit: sourceCreditLine,
    },
  };
}

module.exports = {
  buildSourceLine,
  buildSourceCreditLine,
  generateClipMetadataTxt,
};
