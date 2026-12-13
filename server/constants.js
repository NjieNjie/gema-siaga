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
    title: 'Zona Rawan Gempa Bumi',
    category: 'Gempa Bumi',
    description: 'Peta wilayah yang sering atau rawan mengalami guncangan gempa.',
  },
  {
    layer: 'pmbgi:krb_tsunami_indonesia',
    title: 'Zona Rawan Tsunami',
    category: 'Tsunami',
    description: 'Wilayah pantai yang rawan terkena gelombang tsunami.',
  },
  {
    layer: 'pmbgi:peta_potensi_tsunami_indonesia',
    title: 'Peta Potensi Tsunami',
    category: 'Tsunami',
    description: 'Sebaran potensi bahaya tsunami di pesisir Indonesia.',
  },
  {
    layer: 'pmbgi:KRB_GA_2023_KSP',
    title: 'Zona Rawan Gunung Api',
    category: 'Gunung Api',
    description: 'Wilayah sekitar gunung api aktif yang rawan terdampak letusan.',
  },
  {
    layer: 'pmbgi:ga_rek',
    title: 'Batas Aman Gunung Api',
    category: 'Gunung Api',
    description: 'Peta batas jarak aman yang disarankan di sekitar gunung api.',
  },
  {
    layer: 'pmbgi:zkgt_indonesia',
    title: 'Zona Rawan Tanah Longsor',
    category: 'Gerakan Tanah',
    description: 'Wilayah yang rentan mengalami tanah longsor di Indonesia.',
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
