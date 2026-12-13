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
