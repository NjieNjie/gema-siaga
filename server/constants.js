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
    title: 'Rawan Gempa',
    category: 'Gempa Bumi',
    icon: 'Activity',
    tone: 'danger',
    description: 'Wilayah yang sering mengalami guncangan gempa kuat.',
  },
  {
    layer: 'pmbgi:krb_tsunami_indonesia',
    title: 'Rawan Tsunami',
    category: 'Tsunami',
    icon: 'Waves',
    tone: 'ocean',
    description: 'Daerah pantai yang berisiko terdampak ombak tsunami.',
  },
  {
    layer: 'pmbgi:peta_potensi_tsunami_indonesia',
    title: 'Potensi Tsunami',
    category: 'Tsunami',
    icon: 'Waves',
    tone: 'ocean',
    description: 'Perkiraan jangkauan air laut saat tsunami terjadi.',
  },
  {
    layer: 'pmbgi:KRB_GA_2023_KSP',
    title: 'Rawan Gunung Api',
    category: 'Gunung Api',
    icon: 'Flame',
    tone: 'warn',
    description: 'Area sekitar gunung api aktif yang berisiko letusan.',
  },
  {
    layer: 'pmbgi:ga_rek',
    title: 'Batas Aman Gunung',
    category: 'Gunung Api',
    icon: 'Flame',
    tone: 'warn',
    description: 'Batas jarak aman beraktivitas di dekat gunung api.',
  },
  {
    layer: 'pmbgi:zkgt_indonesia',
    title: 'Rawan Longsor',
    category: 'Gerakan Tanah',
    icon: 'Mountain',
    tone: 'earth',
    description: 'Lahan miring atau tanah labil yang mudah longsor.',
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
