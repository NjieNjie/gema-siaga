import { ALLOWED_WMS_STATIC_LAYERS } from './constants.js';

const ALLOWED_HTML_TAGS = new Set([
  'p',
  'br',
  'ul',
  'ol',
  'li',
  'strong',
  'b',
  'em',
  'i',
]);

const DANGEROUS_BLOCK_RE =
  /<\s*(script|style|iframe|object|embed|svg|math|form|textarea|select|option|template)[^>]*>[\s\S]*?<\s*\/\s*\1\s*>/gi;
const DANGEROUS_VOID_RE =
  /<\s*(script|style|iframe|object|embed|svg|link|meta|base|input|button|img)[^>]*\/?>/gi;

/**
 * Sanitize official PVMBG HTML narrative strings into a strict subset of safe tags
 * with zero attributes so untrusted markup cannot execute scripts or inject styles.
 */
export function sanitizeOfficialHtml(input) {
  if (input === null || input === undefined) return '';
  const text = String(input);
  if (!text.trim()) return '';

  let cleaned = text
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(DANGEROUS_BLOCK_RE, '')
    .replace(DANGEROUS_VOID_RE, '');

  cleaned = cleaned.replace(/<\/?([a-zA-Z0-9-]+)(?:\s[^>]*)?>/g, (full, rawTag) => {
    const tag = rawTag.toLowerCase();
    if (!ALLOWED_HTML_TAGS.has(tag)) {
      return '';
    }
    const isClosing = full.startsWith('</');
    if (tag === 'br') {
      return isClosing ? '' : '<br>';
    }
    return isClosing ? `</${tag}>` : `<${tag}>`;
  });

  // Escape any stray angle brackets that were not part of an allowed tag.
  cleaned = cleaned.replace(/<(?![/]?[a-z]+>)/gi, '&lt;');
  return cleaned.trim();
}

/**
 * Strip HTML tags into clean single-line plain text for summaries and ARIA labels.
 */
export function stripHtmlToText(input) {
  if (input === null || input === undefined) return '';
  return String(input)
    .replace(DANGEROUS_BLOCK_RE, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Validate geographic coordinates within the official MAGMA Indonesia bounding box.
 */
export function validateIndonesiaCoords(latRaw, lngRaw) {
  if (latRaw === undefined || latRaw === null || lngRaw === undefined || lngRaw === null) {
    return { valid: false, error: 'Parameter lat dan lng wajib diisi.' };
  }
  const latStr = String(latRaw).trim();
  const lngStr = String(lngRaw).trim();
  if (!latStr || !lngStr) {
    return { valid: false, error: 'Parameter lat dan lng tidak boleh kosong.' };
  }
  const lat = Number(latStr);
  const lng = Number(lngStr);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
    return { valid: false, error: 'Koordinat harus berupa angka valid.' };
  }
  if (lat < -11.5 || lat > 6.5 || lng < 94.5 || lng > 141.5) {
    return {
      valid: false,
      error: 'Koordinat berada di luar cakupan Indonesia (lat -11.5..6.5, lng 94.5..141.5).',
    };
  }
  return { valid: true, lat, lng };
}

export function validateDateIso(raw) {
  if (raw === undefined || raw === null || String(raw).trim() === '') {
    return { valid: true, value: '' };
  }
  const value = String(raw).trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return { valid: false, error: 'Format tanggal harus YYYY-MM-DD.' };
  }
  const parsed = Date.parse(`${value}T00:00:00Z`);
  if (!Number.isFinite(parsed)) {
    return { valid: false, error: 'Tanggal tidak valid.' };
  }
  const check = new Date(parsed).toISOString().slice(0, 10);
  if (check !== value) {
    return { valid: false, error: 'Tanggal kalender tidak valid.' };
  }
  return { valid: true, value };
}

export function validateIdentifier(raw, maxLen = 100) {
  if (typeof raw !== 'string') return '';
  const cleaned = raw.trim();
  if (!cleaned || cleaned.length > maxLen) return '';
  if (!/^[A-Za-z0-9._:-]+$/.test(cleaned)) return '';
  return cleaned;
}

export function validateSearchQuery(raw, maxLen = 80) {
  if (raw === undefined || raw === null) return '';
  const cleaned = String(raw)
    .replace(/[\u0000-\u001f\u007f<>]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return cleaned.slice(0, maxLen);
}

export function validatePage(raw, fallback = 1) {
  if (raw === undefined || raw === null || raw === '') return fallback;
  const num = Number(raw);
  if (!Number.isInteger(num) || num < 1 || num > 100) return fallback;
  return num;
}

/**
 * Validate WMS layer strictly against the official PVMBG pmbgi workspace allowlist.
 */
export function validateWmsLayer(layerRaw) {
  if (typeof layerRaw !== 'string') return false;
  const layer = layerRaw.trim();
  if (ALLOWED_WMS_STATIC_LAYERS.has(layer)) return true;

  // Dynamic monthly landslide forecast layer: pmbgi:prakiraan_{year}_{month} (no leading 0)
  const match = layer.match(/^pmbgi:prakiraan_(\d{4})_([1-9]|1[0-2])$/);
  if (!match) return false;
  const year = Number(match[1]);
  return year >= 2020 && year <= 2030;
}

export function validateWmsRequest(reqRaw) {
  if (typeof reqRaw !== 'string') return '';
  const normalized = reqRaw.trim();
  if (normalized === 'GetMap' || normalized === 'GetLegendGraphic') {
    return normalized;
  }
  return '';
}
