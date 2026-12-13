/**
 * Reference coordinates [lat, lng] for 69 PVMBG-monitored Indonesian volcanoes
 * reported by MAGMA Indonesia (`volcano_status_date`).
 */
export const VOLCANO_COORDS = {
  agung: [-8.343, 115.508],
  ambang: [0.75, 124.42],
  'anak krakatau': [-6.102, 105.423],
  'anak ranakah': [-8.62, 120.52],
  'arjuno welirang': [-7.725, 112.58],
  awu: [3.68, 125.5],
  'banda api': [-4.525, 129.871],
  batur: [-8.242, 115.375],
  batutara: [-7.792, 123.579],
  bromo: [-7.942, 112.95],
  'bur ni telong': [4.77, 96.82],
  ciremai: [-6.892, 108.4],
  colo: [-0.17, 121.608],
  dempo: [-4.03, 103.13],
  dieng: [-7.2, 109.92],
  dukono: [1.693, 127.894],
  ebulobo: [-8.82, 121.18],
  egon: [-8.67, 122.45],
  galunggung: [-7.25, 108.058],
  gamalama: [0.8, 127.33],
  gamkonora: [1.38, 127.53],
  gede: [-6.78, 106.98],
  guntur: [-7.143, 107.84],
  hobal: [-8.55, 123.58],
  ibu: [1.488, 127.63],
  ijen: [-8.058, 114.242],
  'ile werung': [-8.53, 123.57],
  'ili boleng': [-8.342, 123.258],
  'ili lewotolok': [-8.272, 123.505],
  inielika: [-8.73, 120.98],
  inierie: [-8.875, 120.95],
  iya: [-8.897, 121.645],
  kaba: [-3.52, 102.62],
  karangetang: [2.78, 125.4],
  kelimutu: [-8.77, 121.82],
  kelud: [-7.93, 112.308],
  kerinci: [-1.697, 101.264],
  'kie besi': [0.32, 127.4],
  lamongan: [-7.979, 113.342],
  lereboleng: [-8.358, 122.842],
  'lewotobi laki-laki': [-8.542, 122.775],
  'lewotobi perempuan': [-8.558, 122.783],
  lokon: [1.358, 124.792],
  mahawu: [1.358, 124.858],
  marapi: [-0.381, 100.473],
  merapi: [-7.54, 110.446],
  papandayan: [-7.32, 107.73],
  'peut sague': [4.914, 96.329],
  raung: [-8.125, 114.042],
  rinjani: [-8.42, 116.47],
  rokatenda: [-8.32, 121.708],
  ruang: [2.3, 125.37],
  salak: [-6.72, 106.73],
  sangeangapi: [-8.2, 119.07],
  semeru: [-8.108, 112.922],
  'seulawah agam': [5.448, 95.658],
  sinabung: [3.17, 98.392],
  sirung: [-8.508, 124.13],
  slamet: [-7.242, 109.208],
  soputan: [1.112, 124.737],
  sorikmarapi: [0.686, 99.539],
  sumbing: [-7.384, 110.07],
  sundoro: [-7.3, 109.992],
  talang: [-0.978, 100.679],
  tambora: [-8.25, 118.0],
  tandikat: [-0.433, 100.317],
  tangkoko: [1.52, 125.2],
  'tangkuban parahu': [-6.77, 107.6],
  wurlali: [-7.125, 128.675],
};

/**
 * Resolve normalized Indonesian volcano name to `{ lat, lng }` or `null`.
 */
export function lookupVolcanoCoords(name) {
  const key = String(name || '')
    .trim()
    .toLowerCase()
    .replace(/^g\.\s*/i, '')
    .replace(/\s+/g, ' ');
  const pair = VOLCANO_COORDS[key];
  return pair ? { lat: pair[0], lng: pair[1] } : null;
}
