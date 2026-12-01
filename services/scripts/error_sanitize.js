'use strict';
/*
 * error_sanitize.js v1 — kanonik untuk handler error.
 * Acuan: AGENTS.md §26 (error sanitization sebelum ditulis ke Sheet/log).
 * Jangan membocorkan token/secret ke error_message.
 */

const SENSITIVE_KEY_RE = /(authorization|bearer|access[_-]?token|refresh[_-]?token|api[_-]?key|x-api-key|apikey|client[_-]?secret|password|passwd|cookie|set-cookie|oauth[_-]?secret|secret|token)/i;
const TOKEN_VALUE_RE = /(Bearer\s+)[A-Za-z0-9._-]+/gi;
const KEY_VALUE_RE = /([\w-]*(?:token|key|secret|password|cookie|client_id)[\w-]*\s*[:=]\s*)(["']?)[A-Za-z0-9._-]+(\2)/gi;

function sanitizeMessage(input) {
  if (input === null || input === undefined) return '';
  let text = typeof input === 'string' ? input : '';
  if (!text && typeof input === 'object') {
    try { text = JSON.stringify(input); } catch { text = String(input); }
  } else if (typeof input !== 'string') {
    text = String(input);
  }
  text = text.replace(TOKEN_VALUE_RE, '$1[REDACTED]');
  text = text.replace(KEY_VALUE_RE, '$1$2[REDACTED]$3');
  text = text.replace(/"?(authorization|bearer|access[_-]?token|refresh[_-]?token|api[_-]?key|apikey|client[_-]?secret|password|cookie|set-cookie)"?\s*[:=]\s*["'][^"']*["']/gi, '$1=[REDACTED]');
  return text;
}

// sanitizeObject: kembalikan objek baru dengan field sensitif di-redact (preserve depth 1-2).
function sanitizeObject(obj) {
  if (Array.isArray(obj)) return obj.map(sanitizeObject);
  if (obj && typeof obj === 'object') {
    const out = {};
    for (const [k, v] of Object.entries(obj)) {
      out[k] = SENSITIVE_KEY_RE.test(k) ? '[REDACTED]' : (v && typeof v === 'object' ? sanitizeObject(v) : v);
    }
    return out;
  }
  return obj;
}

module.exports = { sanitizeMessage, sanitizeObject, SENSITIVE_KEY_RE };

// CLI mode: node error_sanitize.js "pesan dengan Bearer abc123 dan api_key=xyz"
if (require.main === module) {
  process.stdout.write(sanitizeMessage(process.argv[2] || ''));
  process.stdout.write('\n');
}