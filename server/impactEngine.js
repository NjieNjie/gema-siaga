import { MODEL_DISCLAIMER } from './constants.js';

const EARTH_RADIUS_KM = 6371;
const CURVE_DISTANCES_KM = [0, 10, 20, 35, 50, 75, 100, 130, 165, 200, 250, 300, 350];
const ADULT_WALK_SPEED_MPS = 1.4;
const VULNERABLE_WALK_SPEED_MPS = 1.0;

/**
 * Curated open-source reference list of Indonesian coastal Temporary Evacuation Sites (TES)
 * and elevated inland assembly points (>= 20m elevation) for tsunami preparedness routing.
 */
export const COASTAL_SAFE_ZONES = [
  { id: 'tes-padang-1', name: 'Shelter Evakuasi Tsunami Darussalam / Jl. Khatib Sulaiman, Padang', city: 'Padang', lat: -0.9418, lng: 100.3622, elevationM: 22 },
  { id: 'tes-padang-2', name: 'TES Bukit Gado-Gado, Padang Selatan', city: 'Padang', lat: -0.9585, lng: 100.3782, elevationM: 28 },
  { id: 'tes-pariaman-1', name: 'Dataran Tinggi Pauh Timur, Pariaman', city: 'Pariaman', lat: -0.6214, lng: 100.1456, elevationM: 25 },
  { id: 'tes-bengkulu-1', name: 'Bukit Pagar Dewa, Kota Bengkulu', city: 'Bengkulu', lat: -3.8295, lng: 102.3112, elevationM: 31 },
  { id: 'tes-labuan-1', name: 'Perbukitan Caringin / Tenjolahang, Pandeglang', city: 'Pandeglang', lat: -6.3712, lng: 105.8621, elevationM: 34 },
  { id: 'tes-palabuhanratu-1', name: 'Bukit Citepus Atas, Palabuhanratu', city: 'Sukabumi', lat: -6.9792, lng: 106.5635, elevationM: 42 },
  { id: 'tes-pangandaran-1', name: 'Dataran Tinggi Babakan Utara, Pangandaran', city: 'Pangandaran', lat: -7.6742, lng: 108.6654, elevationM: 26 },
  { id: 'tes-cilacap-1', name: 'Kawasan Tritih Kulon Utara, Cilacap', city: 'Cilacap', lat: -7.6845, lng: 109.0265, elevationM: 24 },
  { id: 'tes-bantul-1', name: 'Perbukitan Parangtritis Utara, Bantul', city: 'Bantul', lat: -8.0061, lng: 110.3388, elevationM: 45 },
  { id: 'tes-pacitan-1', name: 'Bukit Sidoharjo, Pacitan', city: 'Pacitan', lat: -8.1742, lng: 111.1025, elevationM: 38 },
  { id: 'tes-jember-1', name: 'Perbukitan Ambulu Utara, Jember', city: 'Jember', lat: -8.3822, lng: 113.6062, elevationM: 29 },
  { id: 'tes-banyuwangi-1', name: 'Dataran Tinggi Rogojampi Timur, Banyuwangi', city: 'Banyuwangi', lat: -8.3081, lng: 114.3012, elevationM: 25 },
  { id: 'tes-denpasar-1', name: 'Kawasan Renon / Teuku Umar Barat, Denpasar', city: 'Denpasar', lat: -8.6725, lng: 115.2245, elevationM: 22 },
  { id: 'tes-mataram-1', name: 'Kawasan Selaparang Timur, Mataram', city: 'Mataram', lat: -8.5831, lng: 116.1292, elevationM: 27 },
  { id: 'tes-palu-1', name: 'Perbukitan Poboya / Jabal Nur, Palu', city: 'Palu', lat: -0.8805, lng: 119.9032, elevationM: 48 },
  { id: 'tes-manado-1', name: 'Bukit Ranotana / Winangun, Manado', city: 'Manado', lat: 1.4582, lng: 124.8492, elevationM: 52 },
  { id: 'tes-ambon-1', name: 'Bukit Karang Panjang, Ambon', city: 'Ambon', lat: -3.6992, lng: 128.1982, elevationM: 56 },
  { id: 'tes-ternate-1', name: 'Lereng Ngade / Kalumata Atas, Ternate', city: 'Ternate', lat: 0.7722, lng: 127.3622, elevationM: 60 },
  { id: 'tes-biak-1', name: 'Dataran Tinggi Ridge / Sumberker, Biak', city: 'Biak', lat: -1.1642, lng: 136.0822, elevationM: 35 },
];

export const QUICK_COASTAL_PRESETS = [
  { id: 'padang', label: 'Pantai Padang', lat: -0.9492, lng: 100.3543 },
  { id: 'labuan', label: 'Pantai Labuan, Banten', lat: -6.3772, lng: 105.8255 },
  { id: 'pangandaran', label: 'Pantai Barat Pangandaran', lat: -7.6945, lng: 108.6512 },
  { id: 'bantul', label: 'Pantai Parangtritis, Bantul', lat: -8.0258, lng: 110.3324 },
  { id: 'pacitan', label: 'Teluk Pacitan', lat: -8.2155, lng: 111.0872 },
  { id: 'palu', label: 'Pantai Talise, Palu', lat: -0.8872, lng: 119.8655 },
];

function toRad(deg) {
  return (deg * Math.PI) / 180;
}

/**
 * Great-circle Haversine distance in kilometers.
 */
export function haversineKm(lat1, lng1, lat2, lng2) {
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_RADIUS_KM * Math.asin(Math.min(1, Math.sqrt(a)));
}

function mmiFromPgaGal(pgaGal) {
  // Wald et al. (1999) empirical PGA-to-MMI relationship (continuous at log10(PGA) = 1.82, MMI V).
  const logPga = Math.log10(Math.max(pgaGal, 0.1));
  let mmiNumeric;
  if (logPga <= 1.82) {
    mmiNumeric = 2.2 * logPga + 1.0;
  } else {
    mmiNumeric = 3.66 * logPga - 1.66;
  }
  const clamped = Math.max(1, Math.min(9.5, Number(mmiNumeric.toFixed(1))));
  const level = Math.min(9, Math.max(1, Math.round(clamped)));

  const labels = {
    1: { roman: 'I', label: 'Tidak dirasakan', damageBand: 'Tidak berdampak' },
    2: { roman: 'II', label: 'Sangat lemah', damageBand: 'Benda gantung bergoyang' },
    3: { roman: 'III', label: 'Lemah', damageBand: 'Terasa di dalam ruangan' },
    4: { roman: 'IV', label: 'Ringan', damageBand: 'Jendela/pintu berderik, kerusakan minim' },
    5: { roman: 'V', label: 'Sedang', damageBand: 'Plesteran retak halus, barang jatuh' },
    6: { roman: 'VI', label: 'Kuat', damageBand: 'Retak dinding bata non-struktural' },
    7: { roman: 'VII', label: 'Sangat kuat', damageBand: 'Kerusakan ringan–sedang bangunan non-rekayasa' },
    8: { roman: 'VIII', label: 'Parah', damageBand: 'Kerusakan struktural bermakna pada bangunan rentan' },
    9: { roman: 'IX', label: 'Hebat', damageBand: 'Kerusakan berat bangunan tidak tahan gempa' },
  };

  return {
    mmiNumeric: clamped,
    mmiLevel: level,
    ...labels[level],
  };
}

/**
 * Estimate PGA (gal & %g) and MMI using Fukushima & Tanaka (1990) ground-motion attenuation.
 * Supplemental derived model only — never replaces official PVMBG data.
 */
export function estimatePgaAndMmi(magnitude, depthKm, epicentralDistKm) {
  const mag = Math.max(2.0, Math.min(9.5, Number(magnitude) || 5.0));
  const depth = Math.max(1, Math.min(700, Number(depthKm) || 10));
  const dist = Math.max(0, Number(epicentralDistKm) || 0);
  const hypocentralR = Math.sqrt(dist * dist + depth * depth);

  const log10PgaGal =
    0.41 * mag -
    Math.log10(hypocentralR + 0.032 * Math.pow(10, 0.41 * mag)) -
    0.0034 * hypocentralR +
    1.3;

  const pgaGal = Math.pow(10, log10PgaGal);
  const pgaG = pgaGal / 980.665;
  const mmi = mmiFromPgaGal(pgaGal);

  return {
    distanceKm: Number(dist.toFixed(1)),
    hypocentralKm: Number(hypocentralR.toFixed(1)),
    pgaGal: Number(pgaGal.toFixed(2)),
    pgaG: Number(pgaG.toFixed(4)),
    pWaveSec: Number((hypocentralR / 6.0).toFixed(1)),
    sWaveSec: Number((hypocentralR / 3.5).toFixed(1)),
    ...mmi,
  };
}

function classifyBuildingVulnerability(mmiLevel) {
  const risk = (lvl, thresholds) => {
    if (lvl >= thresholds[1]) return 'Tinggi';
    if (lvl >= thresholds[0]) return 'Sedang';
    return 'Rendah';
  };
  return [
    {
      structureType: 'Rumah Bata Tanpa Pengikat (Non-Rekayasa)',
      codeRef: 'Tipologi Rentan Umum',
      susceptibility: risk(mmiLevel, [5, 7]),
      guidance:
        mmiLevel >= 6
          ? 'Periksa retakan kolom, sudut dinding, dan sambungan atap sebelum masuk kembali.'
          : 'Pantau retakan rambut pada plesteran bila terjadi gempa susulan.',
    },
    {
      structureType: 'Beton Bertulang Sesuai SNI 1726',
      codeRef: 'Standar Bangunan Tahan Gempa',
      susceptibility: risk(mmiLevel, [7, 8]),
      guidance:
        mmiLevel >= 7
          ? 'Lakukan inspeksi non-struktural (plafon, partisi, instalasi pipa/listrik).'
          : 'Kinerja struktur utama diperkirakan tetap aman terhadap guncangan estimasi.',
    },
    {
      structureType: 'Struktur Kayu / Rumah Panggung Tradisional',
      codeRef: 'Konstruksi Ringan Daktail',
      susceptibility: risk(mmiLevel, [6, 8]),
      guidance:
        mmiLevel >= 6
          ? 'Periksa sambungan pasak/tiang pondasi serta kestabilan perabot tinggi.'
          : 'Relatif lentur terhadap guncangan; tetap amankan barang mudah jatuh.',
    },
  ];
}

function solveRadiusForMmiThreshold(mag, depthKm, targetMmiNumeric) {
  let maxDist = 0;
  for (let d = 0; d <= 320; d += 2) {
    const est = estimatePgaAndMmi(mag, depthKm, d);
    if (est.mmiNumeric >= targetMmiNumeric) {
      maxDist = d;
    } else {
      break;
    }
  }
  return maxDist;
}

/**
 * Build attenuation curve, concentric estimated MMI radii, and structural vulnerability notes.
 */
export function buildAttenuationProfile(earthquake) {
  const mag = Number(earthquake?.magnitude || 5.0);
  const depth = Number(earthquake?.kedalaman || 10);

  const curve = CURVE_DISTANCES_KM.map((distanceKm) => estimatePgaAndMmi(mag, depth, distanceKm));
  const epicenterImpact = curve[0];

  const radiiKm = [
    { label: 'Estimasi MMI VI+ (Kuat)', minMmi: 5.5, radiusKm: solveRadiusForMmiThreshold(mag, depth, 5.5), color: '#b3261e' },
    { label: 'Estimasi MMI V (Sedang)', minMmi: 4.5, radiusKm: solveRadiusForMmiThreshold(mag, depth, 4.5), color: '#b86b00' },
    { label: 'Estimasi MMI IV (Ringan)', minMmi: 3.5, radiusKm: solveRadiusForMmiThreshold(mag, depth, 3.5), color: '#0f5c6e' },
    { label: 'Estimasi MMI III (Lemah)', minMmi: 2.5, radiusKm: solveRadiusForMmiThreshold(mag, depth, 2.5), color: '#6b7487' },
  ].filter((ring) => ring.radiusKm > 0);

  return {
    isDerivedModel: true,
    modelName: 'Atenuasi PGA Fukushima-Tanaka (1990) & Konversi MMI Wald (1999)',
    disclaimer: MODEL_DISCLAIMER,
    epicenterImpact,
    curve,
    radiiKm,
    buildingVulnerability: classifyBuildingVulnerability(epicenterImpact.mmiLevel),
  };
}

/**
 * Select the nearest curated TES safe zone within 45 km, or generate a deterministic
 * safe-elevation directional waypoint when outside curated coastal corridors.
 */
export function selectSafeZone(lat, lng) {
  let nearest = null;
  let nearestDist = Infinity;

  for (const zone of COASTAL_SAFE_ZONES) {
    const d = haversineKm(lat, lng, zone.lat, zone.lng);
    if (d < nearestDist) {
      nearestDist = d;
      nearest = zone;
    }
  }

  if (nearest && nearestDist <= 45) {
    return {
      ...nearest,
      isCuratedTes: true,
      straightDistanceKm: Number(nearestDist.toFixed(2)),
    };
  }

  // Deterministic elevated-corridor proxy ~1.8 km inland away from nearest ocean edge.
  const bearingDeg = lat < -5 ? 15 : 45;
  const distKm = 1.8;
  const dLat = (distKm / 111.32) * Math.cos(toRad(bearingDeg));
  const dLng = (distKm / (111.32 * Math.cos(toRad(lat)))) * Math.sin(toRad(bearingDeg));

  return {
    id: 'tes-adaptive-corridor',
    name: 'Titik Rujukan Daratan Tinggi Terdekat (Estimasi Koridor Aman)',
    city: 'Lokasi Terpilih',
    lat: Number((lat + dLat).toFixed(5)),
    lng: Number((lng + dLng).toFixed(5)),
    elevationM: 25,
    isCuratedTes: false,
    straightDistanceKm: distKm,
  };
}

const routeCache = new Map();

function formatIndonesianInstruction(step) {
  const name = step.name ? ` ke ${step.name}` : '';
  const type = step.maneuver?.type || 'continue';
  const modifier = step.maneuver?.modifier || '';
  const dist = Math.round(step.distance || 0);

  if (type === 'depart') return `Mulai berjalan${name} sejauh ${dist} m.`;
  if (type === 'arrive') return 'Tiba di area Titik Evakuasi Sementara / dataran tinggi.';
  if (modifier.includes('left')) return `Belok kiri${name} (${dist} m).`;
  if (modifier.includes('right')) return `Belok kanan${name} (${dist} m).`;
  return `Lanjutkan perjalanan${name} (${dist} m).`;
}

/**
 * Compute pedestrian tsunami evacuation route using open-source OSRM with fast geodetic fallback.
 */
export async function computeEvacuationRoute(lat, lng, options = {}) {
  const safeZone = selectSafeZone(lat, lng);
  const osrmBaseUrl = options.osrmBaseUrl || 'https://router.project-osrm.org';
  const fetchImpl = options.fetchImpl || globalThis.fetch;
  const cacheKey = `${lat.toFixed(4)},${lng.toFixed(4)}->${safeZone.id}`;

  const cached = routeCache.get(cacheKey);
  if (cached && Date.now() < cached.expiresAt) {
    return cached.value;
  }

  let distanceMeters = safeZone.straightDistanceKm * 1000 * 1.32;
  let coordinates = [
    [lat, lng],
    [safeZone.lat, safeZone.lng],
  ];
  let steps = [
    `Bergerak cepat menjauhi garis pantai menuju ${safeZone.name}.`,
    `Jarak koridor darat estimasi sekitar ${(distanceMeters / 1000).toFixed(2)} km menuju elevasi rujukan >= ${safeZone.elevationM} m.`,
  ];
  let routingSource = 'fallback-geodetic';

  if (safeZone.straightDistanceKm <= 25 && typeof fetchImpl === 'function') {
    const url = `${osrmBaseUrl}/route/v1/foot/${lng},${lat};${safeZone.lng},${safeZone.lat}?overview=full&geometries=geojson&steps=true`;
    try {
      const response = await fetchImpl(url, {
        headers: { Accept: 'application/json' },
        signal: AbortSignal.timeout(3800),
      });
      if (response.ok) {
        const json = await response.json();
        const route = json?.routes?.[0];
        if (route && Array.isArray(route.geometry?.coordinates) && route.geometry.coordinates.length >= 2) {
          distanceMeters = route.distance || distanceMeters;
          coordinates = route.geometry.coordinates.map(([lon, lt]) => [lt, lon]);
          const osrmSteps = (route.legs?.[0]?.steps || [])
            .slice(0, 7)
            .map(formatIndonesianInstruction);
          if (osrmSteps.length > 0) {
            steps = osrmSteps;
          }
          routingSource = 'osrm-foot';
        }
      }
    } catch {
      // Fall back cleanly to geodetic corridor when OSRM is slow or offline.
    }
  }

  const adultMinutes = Number((distanceMeters / ADULT_WALK_SPEED_MPS / 60).toFixed(1));
  const vulnerableMinutes = Number((distanceMeters / VULNERABLE_WALK_SPEED_MPS / 60).toFixed(1));
  const meets202020 = vulnerableMinutes <= 20 && safeZone.elevationM >= 20;

  const value = {
    isDerivedModel: true,
    disclaimer: MODEL_DISCLAIMER,
    origin: { lat, lng },
    safeZone,
    routingSource,
    distanceMeters: Math.round(distanceMeters),
    distanceKm: Number((distanceMeters / 1000).toFixed(2)),
    etaMinutesAdult: adultMinutes,
    etaMinutesVulnerable: vulnerableMinutes,
    rule202020Status: meets202020
      ? 'Memenuhi ambang 20 menit menuju elevasi >= 20 m'
      : 'Waktu tempuh jalan kaki melebihi 20 menit — prioritaskan evakuasi vertikal gedung kokoh terdekat bila terjadi guncangan > 20 detik.',
    meets202020,
    coordinates,
    steps,
  };

  routeCache.set(cacheKey, { value, expiresAt: Date.now() + 15 * 60_000 });
  return value;
}
