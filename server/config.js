import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

export const MAGMA_ORIGIN = 'https://vsi.esdm.go.id/data';

export const OFFICIAL_SOURCE = 'MAGMA Indonesia, PVMBG';
export const OFFICIAL_DISCLAIMER = 'Aplikasi ini bukan kanal peringatan resmi PVMBG.';
export const DEMO_DISCLAIMER =
  'DATA SIMULASI / CONTOH (mode offline/fallback) — bukan data resmi terkini MAGMA Indonesia, PVMBG dan bukan peringatan bencana.';
export const MODEL_DISCLAIMER =
  'Model Estimasi Pendamping (Turunan) — Bukan Informasi Resmi PVMBG. Status resmi tetap merujuk pada MAGMA Indonesia, PVMBG.';

export const ALLOWED_WMS_STATIC_LAYERS = new Set([
  'pmbgi:KRB_GA_2023_KSP',
  'pmbgi:ga_rek',
  'pmbgi:zkgt_indonesia',
  'pmbgi:krb_gempa_bumi_indonesia',
  'pmbgi:krb_tsunami_indonesia',
  'pmbgi:peta_potensi_tsunami_indonesia',
]);

export const WMS_LAYER_CATALOG = [
  {
    layer: 'pmbgi:krb_gempa_bumi_indonesia',
    title: 'Kawasan Rawan Bencana Gempa Bumi',
    category: 'Gempa Bumi',
    description: 'Peta zonasi tingkat kerawanan guncangan gempa bumi di Indonesia.',
  },
  {
    layer: 'pmbgi:krb_tsunami_indonesia',
    title: 'Kawasan Rawan Bencana Tsunami',
    category: 'Tsunami',
    description: 'Zona pesisir rawan landaan gelombang tsunami resmi PVMBG.',
  },
  {
    layer: 'pmbgi:peta_potensi_tsunami_indonesia',
    title: 'Peta Potensi Tsunami Indonesia',
    category: 'Tsunami',
    description: 'Sebaran potensi bahaya tsunami di wilayah pesisir Indonesia.',
  },
  {
    layer: 'pmbgi:KRB_GA_2023_KSP',
    title: 'KRB Gunung Api (2023)',
    category: 'Gunung Api',
    description: 'Kawasan Rawan Bencana I, II, dan III di sekitar gunung api aktif.',
  },
  {
    layer: 'pmbgi:ga_rek',
    title: 'Zona Rekomendasi Gunung Api',
    category: 'Gunung Api',
    description: 'Peta radius/zona rekomendasi keselamatan gunung api terkini.',
  },
  {
    layer: 'pmbgi:zkgt_indonesia',
    title: 'Zona Kerentanan Gerakan Tanah',
    category: 'Gerakan Tanah',
    description: 'Zona kerentanan longsor dan gerakan tanah di seluruh Indonesia.',
  },
];

/**
 * Strip surrounding quotes, whitespace, newlines, and accidental Postman {{...}} braces.
 */
export function sanitizeCredentialValue(raw) {
  if (typeof raw !== 'string') return '';
  let cleaned = raw.trim().replace(/^(['"])(.*)\1$/, '$2').trim();
  const braceMatch = cleaned.match(/^\{\{(.+)\}\}$/);
  if (braceMatch) {
    cleaned = braceMatch[1].trim();
  }
  return cleaned;
}

/**
 * Load a .env file into an env map without overwriting existing process.env keys.
 */
export function loadDotEnv(rootDir = process.cwd(), targetEnv = process.env) {
  try {
    const envPath = resolve(rootDir, '.env');
    const raw = readFileSync(envPath, 'utf8').replace(/^\uFEFF/, '');
    for (const line of raw.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('#')) continue;
      const match = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$/);
      if (match && !Object.hasOwn(targetEnv, match[1])) {
        targetEnv[match[1]] = sanitizeCredentialValue(match[2]);
      }
    }
  } catch {
    // .env is optional; environment variables may be supplied directly by the host.
  }
}

export function getRuntimeConfig(env = process.env, rootDir = process.cwd()) {
  const modeRaw = sanitizeCredentialValue(env.DATA_MODE || 'auto').toLowerCase();
  const dataMode = modeRaw === 'live' || modeRaw === 'demo' ? modeRaw : 'auto';
  const port = Number(env.PORT || 3000);
  const cacheDirRaw = sanitizeCredentialValue(env.CACHE_DIR || '.cache');
  const cacheDir = resolve(rootDir, cacheDirRaw || '.cache');

  return {
    rootDir,
    port: Number.isFinite(port) && port > 0 ? port : 3000,
    dataMode,
    cacheDir,
    appId: sanitizeCredentialValue(env.MAGMA_APP_ID || ''),
    secretKey: sanitizeCredentialValue(env.MAGMA_SECRET_KEY || ''),
    preseededToken: sanitizeCredentialValue(env.MAGMA_ACCESS_TOKEN || ''),
    preseededExpiresAt: sanitizeCredentialValue(env.MAGMA_TOKEN_EXPIRES_AT || ''),
    requestTimeoutMs: Number(env.MAGMA_TIMEOUT_MS || 6500),
    osrmBaseUrl: sanitizeCredentialValue(env.OSRM_BASE_URL || 'https://router.project-osrm.org'),
  };
}
