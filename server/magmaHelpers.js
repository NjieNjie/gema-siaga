import { sanitizeOfficialHtml } from './sanitizer.js';

export function parseExpiredAt(value) {
  if (!value || typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    const nextDay = new Date(`${trimmed}T00:00:00.000Z`);
    nextDay.setUTCDate(nextDay.getUTCDate() + 1);
    return nextDay.toISOString();
  }
  if (/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(trimmed)) {
    const d = new Date(trimmed.replace(' ', 'T') + 'Z');
    // Postman docs: token remains valid until end of expired_at day (00:00 UTC following day).
    d.setUTCDate(d.getUTCDate() + 1);
    d.setUTCHours(0, 0, 0, 0);
    return d.toISOString();
  }
  const parsed = Date.parse(trimmed);
  return Number.isFinite(parsed) ? new Date(parsed).toISOString() : null;
}

export function parseRetryAfterMs(headerVal, nowMs = Date.now()) {
  if (!headerVal) return 0;
  const raw = String(headerVal).trim();
  if (/^\d+$/.test(raw)) {
    return Math.max(0, Number(raw) * 1000);
  }
  const parsed = Date.parse(raw);
  if (Number.isFinite(parsed)) {
    return Math.max(0, parsed - nowMs);
  }
  return 0;
}

/**
 * Detect F5 WAF "Request Rejected" HTML block responses and extract Support ID safely.
 */
export function detectWafRejection(status, contentType, bodyText) {
  const ct = String(contentType || '').toLowerCase();
  const body = String(bodyText || '');
  if (
    body.includes('Request Rejected') ||
    body.includes('Your support ID is:') ||
    (status === 403 && ct.includes('text/html'))
  ) {
    const match = body.match(/Your support ID is:\s*([0-9A-Za-z-]+)/i);
    return {
      isWafBlock: true,
      supportId: match ? match[1] : null,
    };
  }
  return { isWafBlock: false, supportId: null };
}

export function normalizeEarthquakeItem(item) {
  if (!item || typeof item !== 'object') return null;
  return {
    id: String(item.id || ''),
    judul: String(item.judul || 'Kajian Gempa Bumi'),
    deskripsiHtml: sanitizeOfficialHtml(item.deskripsi || ''),
    rekomendasiHtml: sanitizeOfficialHtml(item.rekomendasi || ''),
    date: item.date || item.local_datetime || null,
    local_datetime: item.local_datetime || item.date || null,
    time_zone: item.time_zone || item.zone || 'WIB',
    magnitude: Number(item.magnitude ?? 0),
    kedalaman: Number(item.kedalaman ?? 0),
    latitude: Number(item.latitude ?? 0),
    longitude: Number(item.longitude ?? 0),
    lokasi: String(item.lokasi || ''),
    kota_terdekat: String(item.kota_terdekat || ''),
    intensitas: item.intensitas ? String(item.intensitas) : null,
    berpotensi_tsunami: Boolean(item.berpotensi_tsunami),
    url: item.url || 'https://magma.esdm.go.id/',
    thumbnail: item.thumbnail || null,
  };
}

export function parseCapFeedEntries(xmlText) {
  if (!xmlText || typeof xmlText !== 'string') return [];
  const entries = [];
  const entryRegex = /<entry>([\s\S]*?)<\/entry>/gi;
  let match;
  while ((match = entryRegex.exec(xmlText)) !== null && entries.length < 6) {
    const block = match[1];
    const pick = (tag) => {
      const m = block.match(new RegExp(`<${tag}[^>]*>([\\s\\S]*?)<\\/${tag}>`, 'i'));
      return m ? m[1].replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1').trim() : '';
    };
    const title = pick('title');
    const updated = pick('updated');
    const summary = pick('summary');
    if (title) {
      entries.push({ title, updated, summary });
    }
  }
  return entries;
}
