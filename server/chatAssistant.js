import { OFFICIAL_DISCLAIMER, OFFICIAL_SOURCE } from './constants.js';
import { COASTAL_SAFE_ZONES, estimatePgaAndMmi, haversineKm } from './impactEngine.js';

const CHAT_SUGGESTIONS = [
  'Aku ada di Padang, apakah aku aman?',
  'Gempa terbaru hari ini?',
  'Gunung api apa yang berstatus Siaga/Awas?',
  'Bagaimana cara evakuasi 20-20-20?',
];

/**
 * Validate and sanitize chat payload from browser clients.
 */
export function validateChatPayload(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw Object.assign(new Error('Format permintaan chat tidak valid.'), { status: 400 });
  }
  const rawMessage = typeof body.message === 'string'
    ? body.message.replace(/[\u0000-\u001f\u007f]/g, ' ').trim()
    : '';
  if (!rawMessage) {
    throw Object.assign(new Error('Pertanyaan tidak boleh kosong.'), { status: 400 });
  }
  if (rawMessage.length > 400) {
    throw Object.assign(new Error('Pertanyaan terlalu panjang (maksimal 400 karakter).'), { status: 400 });
  }
  if (/(.)\1{25,}/.test(rawMessage)) {
    throw Object.assign(new Error('Pesan terdeteksi sebagai spam berulang.'), { status: 400 });
  }

  const history = [];
  if (Array.isArray(body.history)) {
    for (const turn of body.history.slice(-6)) {
      if (!turn || typeof turn !== 'object') continue;
      const role = turn.role === 'assistant' ? 'assistant' : turn.role === 'user' ? 'user' : null;
      const content = typeof turn.content === 'string'
        ? turn.content.replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, 400)
        : '';
      if (role && content) {
        history.push({ role, content });
      }
    }
  }

  const context = body.context && typeof body.context === 'object' ? body.context : {};
  return { message: rawMessage, history, context };
}

const INDONESIA_CITY_POINTS = [
  { key: 'padang', label: 'Padang', lat: -0.9492, lng: 100.3543, coastal: true },
  { key: 'pariaman', label: 'Pariaman', lat: -0.6214, lng: 100.1456, coastal: true },
  { key: 'bengkulu', label: 'Bengkulu', lat: -3.8295, lng: 102.3112, coastal: true },
  { key: 'labuan', label: 'Labuan, Pandeglang', lat: -6.3772, lng: 105.8255, coastal: true },
  { key: 'pandeglang', label: 'Pandeglang', lat: -6.3712, lng: 105.8621, coastal: true },
  { key: 'palabuhanratu', label: 'Palabuhanratu, Sukabumi', lat: -6.9792, lng: 106.5635, coastal: true },
  { key: 'sukabumi', label: 'Sukabumi', lat: -6.9277, lng: 106.93, coastal: false },
  { key: 'pangandaran', label: 'Pangandaran', lat: -7.6945, lng: 108.6512, coastal: true },
  { key: 'cilacap', label: 'Cilacap', lat: -7.72, lng: 109.01, coastal: true },
  { key: 'parangtritis', label: 'Parangtritis, Bantul', lat: -8.0258, lng: 110.3324, coastal: true },
  { key: 'bantul', label: 'Bantul', lat: -7.89, lng: 110.33, coastal: true },
  { key: 'yogyakarta', label: 'Yogyakarta', lat: -7.7956, lng: 110.3695, coastal: false, nearVolcanoes: ['merapi'] },
  { key: 'jogja', label: 'Yogyakarta', lat: -7.7956, lng: 110.3695, coastal: false, nearVolcanoes: ['merapi'] },
  { key: 'sleman', label: 'Sleman', lat: -7.716, lng: 110.355, coastal: false, nearVolcanoes: ['merapi'] },
  { key: 'magelang', label: 'Magelang', lat: -7.4797, lng: 110.2177, coastal: false, nearVolcanoes: ['merapi'] },
  { key: 'pacitan', label: 'Pacitan', lat: -8.2155, lng: 111.0872, coastal: true },
  { key: 'jember', label: 'Jember', lat: -8.1845, lng: 113.6681, coastal: true },
  { key: 'banyuwangi', label: 'Banyuwangi', lat: -8.2192, lng: 114.3691, coastal: true },
  { key: 'lumajang', label: 'Lumajang', lat: -8.1335, lng: 113.2246, coastal: false, nearVolcanoes: ['semeru'] },
  { key: 'malang', label: 'Malang', lat: -7.9666, lng: 112.6326, coastal: false, nearVolcanoes: ['semeru'] },
  { key: 'denpasar', label: 'Denpasar, Bali', lat: -8.6705, lng: 115.2126, coastal: true },
  { key: 'bali', label: 'Bali', lat: -8.6705, lng: 115.2126, coastal: true },
  { key: 'mataram', label: 'Mataram, Lombok', lat: -8.5833, lng: 116.1167, coastal: true },
  { key: 'lombok', label: 'Lombok', lat: -8.5833, lng: 116.1167, coastal: true },
  { key: 'palu', label: 'Palu', lat: -0.8872, lng: 119.8655, coastal: true },
  { key: 'manado', label: 'Manado', lat: 1.4748, lng: 124.8421, coastal: true },
  { key: 'ambon', label: 'Ambon', lat: -3.6954, lng: 128.1814, coastal: true },
  { key: 'ternate', label: 'Ternate', lat: 0.7893, lng: 127.3771, coastal: true },
  { key: 'biak', label: 'Biak', lat: -1.1767, lng: 136.0822, coastal: true },
  { key: 'jakarta', label: 'Jakarta', lat: -6.2088, lng: 106.8456, coastal: false },
  { key: 'bandung', label: 'Bandung', lat: -6.9175, lng: 107.6191, coastal: false },
  { key: 'bogor', label: 'Bogor', lat: -6.5971, lng: 106.806, coastal: false },
  { key: 'garut', label: 'Garut', lat: -7.2279, lng: 107.9087, coastal: false },
  { key: 'semarang', label: 'Semarang', lat: -6.9667, lng: 110.4167, coastal: false },
  { key: 'solo', label: 'Solo / Surakarta', lat: -7.5755, lng: 110.8243, coastal: false },
  { key: 'surabaya', label: 'Surabaya', lat: -7.2575, lng: 112.7521, coastal: false },
  { key: 'medan', label: 'Medan', lat: 3.5952, lng: 98.6722, coastal: false },
  { key: 'banda aceh', label: 'Banda Aceh', lat: 5.5483, lng: 95.3238, coastal: true },
  { key: 'makassar', label: 'Makassar', lat: -5.1477, lng: 119.4327, coastal: false },
  { key: 'balikpapan', label: 'Balikpapan', lat: -1.2379, lng: 116.8529, coastal: false },
  { key: 'samarinda', label: 'Samarinda', lat: -0.5022, lng: 117.1536, coastal: false },
  { key: 'pontianak', label: 'Pontianak', lat: -0.0263, lng: 109.3425, coastal: false },
  { key: 'jayapura', label: 'Jayapura', lat: -2.5916, lng: 140.669, coastal: true },
  { key: 'melonguane', label: 'Melonguane, Talaud', lat: 4.005, lng: 126.678, coastal: true },
  { key: 'kupang', label: 'Kupang', lat: -10.1772, lng: 123.607, coastal: true },
  { key: 'bima', label: 'Bima', lat: -8.4601, lng: 118.7267, coastal: true },
  { key: 'solok', label: 'Solok', lat: -0.7997, lng: 100.6544, coastal: false },
  { key: 'mandailing natal', label: 'Mandailing Natal', lat: 0.78, lng: 99.55, coastal: false },
  { key: 'sangihe', label: 'Kepulauan Sangihe', lat: 3.6, lng: 125.5, coastal: true, nearVolcanoes: ['awu'] },
  { key: 'tahuna', label: 'Tahuna, Sangihe', lat: 3.61, lng: 125.49, coastal: true, nearVolcanoes: ['awu'] },
];

const PLACE_STOPWORDS = new Set([
  'sini',
  'rumah',
  'dalam',
  'luar',
  'kampus',
  'kantor',
  'sekolah',
  'peta',
  'indonesia',
  'mana',
  'lokasi',
  'tempat',
]);

function extractQueriedPlace(message) {
  const clean = String(message || '').toLowerCase();

  for (const city of INDONESIA_CITY_POINTS) {
    const escaped = city.key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    if (new RegExp(`\\b${escaped}\\b`, 'i').test(clean)) {
      return { matched: city, rawName: city.label };
    }
  }

  const locRegex =
    /(?:aku|saya|kami|posisi|tinggal|berada)\s+(?:lagi\s+)?(?:ada\s+)?di\s+([a-z\s-]{2,36}?)(?:[?,!.]|\s+(?:apakah|apa|aman|gimana|bagaimana|bahaya|rawan|dekat)|$)/i;
  const altRegex = /apakah\s+(?:di\s+)?([a-z\s-]{2,36}?)\s+(?:aman|bahaya|rawan)/i;
  const rawMatch = clean.match(locRegex) || clean.match(altRegex);
  if (rawMatch) {
    const candidate = rawMatch[1].trim().replace(/\s+/g, ' ');
    if (candidate && !PLACE_STOPWORDS.has(candidate)) {
      return { matched: null, rawName: candidate };
    }
  }
  return null;
}

/**
 * Assess safety of a named Indonesian city/region against live MAGMA hazards
 * and prepare multi-option early evacuation guidance when risks exist.
 */
export function assessNamedLocationForChat(message, liveContext = {}) {
  const place = extractQueriedPlace(message);
  if (!place) return null;

  const eq = liveContext.latestEvent || null;
  const mh = liveContext.multihazard || {};
  const city = place.matched;

  if (!city) {
    return {
      placeLabel: place.rawName,
      known: false,
      isSafe: null,
      reasons: [],
      safeZones: [],
      evacuationOptions: [
        'Opsi 1 — Cek Titik GPS / Peta: Buka menu Peta & Dampak -> tab Lokasi untuk cek zonasi resmi PVMBG pada koordinat persis Anda.',
        'Opsi 2 — Dataran Tinggi (Pesisir): Jika di tepi pantai dan terasa gempa >20 detik, segera jalan kaki menuju tempat tinggi minimal 20 meter.',
        'Opsi 3 — Ruang Terbuka & Darurat: Jauhi bangunan retak, tebing curam, serta hubungi 112 / BASARNAS 115 / BNPB 117 bila darurat.',
      ],
    };
  }

  const reasons = [];
  let distKm = null;
  let shaking = null;

  if (eq && Number.isFinite(eq.latitude) && Number.isFinite(eq.longitude)) {
    distKm = Math.round(haversineKm(city.lat, city.lng, eq.latitude, eq.longitude));
    shaking = estimatePgaAndMmi(eq.magnitude, eq.kedalaman, distKm);
    if (shaking.mmiLevel >= 5) {
      reasons.push(
        `Berada ~${distKm} km dari gempa terbaru M ${Number(eq.magnitude).toFixed(1)} (perkiraan guncangan ${shaking.label}).`
      );
    }
    if (eq.berpotensi_tsunami && city.coastal) {
      reasons.push(`Wilayah pesisir (${city.label}) perlu waspada terhadap status tsunami gempa terbaru.`);
    }
  }

  const highLevels = (mh.volcanoStatusDate?.latest || []).filter((g) => Number(g.level) >= 3);
  const activeVolcanoes = [];
  for (const grp of highLevels) {
    for (const v of grp.daftar_gunungapi || []) {
      activeVolcanoes.push({ name: v.name.toLowerCase(), rawName: v.name, status: grp.status });
    }
  }
  const nearHighVolcano = activeVolcanoes.filter(
    (v) =>
      (city.nearVolcanoes && city.nearVolcanoes.includes(v.name)) ||
      city.key.includes(v.name) ||
      v.name.includes(city.key)
  );
  for (const vol of nearHighVolcano) {
    reasons.push(`Berdekatan dengan Gunung ${vol.rawName} yang berstatus ${vol.status}.`);
  }

  const gmMatches = (mh.groundMovements || []).filter((gm) => {
    const hay = `${gm.kabupaten_kota || ''} ${gm.provinsi || ''} ${gm.judul || ''}`.toLowerCase();
    return hay.includes(city.key);
  });
  if (gmMatches.length > 0) {
    reasons.push(`Terdapat ${gmMatches.length} laporan tanggapan gerakan tanah / longsor PVMBG di sekitar ${city.label}.`);
  }

  const nearbyZones = COASTAL_SAFE_ZONES.map((z) => ({
    ...z,
    distKm: haversineKm(city.lat, city.lng, z.lat, z.lng),
  }))
    .filter((z) => z.distKm <= 60)
    .sort((a, b) => a.distKm - b.distKm)
    .slice(0, 3);

  if (city.coastal && reasons.length === 0) {
    reasons.push(
      `${city.label} berada di kawasan pesisir aktif sehingga kesiapsiagaan tsunami dini (20-20-20) tetap disarankan.`
    );
  }

  const isSafe = !city.coastal && reasons.length === 0;
  const evacuationOptions = [];

  if (nearbyZones.length > 0) {
    evacuationOptions.push(
      `Opsi 1 — Titik Aman Terdekat: ${nearbyZones
        .map((z) => `${z.name} (~${z.elevationM} mdpl, ${z.distKm.toFixed(1)} km)`)
        .join(' atau ')}.`
    );
  } else {
    evacuationOptions.push(
      'Opsi 1 — Evakuasi Horizontal: Menuju lapangan terbuka, dataran tinggi, atau zona aman di luar radius bahaya resmi PVMBG.'
    );
  }

  evacuationOptions.push(
    city.coastal
      ? 'Opsi 2 — Evakuasi Vertikal (Jika Waktu Sempit): Naik ke lantai 3 ke atas pada gedung beton kokoh bertingkat.'
      : 'Opsi 2 — Jauhi Lereng & Aliran Lembah: Hindari tebing curam saat hujan deras dan patuhi jarak aman kawah PVMBG.'
  );
  evacuationOptions.push(
    'Opsi 3 — Rute Jalan Kaki & Darurat: Pakai menu Peta & Dampak -> Lokasi untuk rute Google Maps tercepat; hubungi 112 / BASARNAS 115 / BNPB 117 bila butuh pertolongan.'
  );

  return {
    placeLabel: city.label,
    known: true,
    isSafe,
    distKm,
    shakingLabel: shaking?.label || null,
    reasons,
    safeZones: nearbyZones,
    evacuationOptions,
  };
}

function summarizeLiveContext(liveContext = {}, clientContext = {}, message = '') {
  const eq = clientContext.activeEvent || liveContext.latestEvent || null;
  const mh = liveContext.multihazard || {};
  const loc = clientContext.locationAssessment || null;

  const lines = [];
  if (eq) {
    const tsunamiText = eq.berpotensi_tsunami ? 'Waspada Tsunami' : 'Aman (tidak berpotensi tsunami)';
    lines.push(
      `Gempa terpilih/terbaru: ${eq.judul || eq.lokasi || '-'} | Kekuatan M ${Number(eq.magnitude || 0).toFixed(1)} | Kedalaman ${eq.kedalaman || '-'} km | Status tsunami: ${tsunamiText} | Waktu: ${eq.local_datetime || '-'} ${eq.time_zone || ''}.`
    );
    if (eq.rekomendasiText) {
      lines.push(`Saran PVMBG untuk gempa ini: ${String(eq.rekomendasiText).slice(0, 260)}`);
    }
  }

  const levels = mh.volcanoStatusDate?.latest || [];
  if (levels.length > 0) {
    const summaryParts = levels
      .filter((g) => Number(g.jumlah) > 0)
      .sort((a, b) => b.level - a.level)
      .map((g) => {
        const names = (g.daftar_gunungapi || []).slice(0, 5).map((v) => v.name).join(', ');
        return `${g.status} (${g.jumlah}${names ? `: ${names}` : ''})`;
      });
    if (summaryParts.length > 0) {
      lines.push(`Status Gunung Api PVMBG: ${summaryParts.join(' | ')}.`);
    }
  }

  if (mh.latestVen?.nama_gunung_api) {
    lines.push(
      `Letusan terbaru: ${mh.latestVen.nama_gunung_api} (${mh.latestVen.local_datetime || '-'}) — ${mh.latestVen.rekomendasi || ''}`
    );
  }

  const gm = mh.groundMovements?.[0];
  if (gm) {
    lines.push(`Laporan tanah longsor terbaru: ${gm.judul || '-'} (${gm.kabupaten_kota || '-'}, ${gm.provinsi || '-'}).`);
  }

  if (loc?.hazard) {
    const h = loc.hazard;
    const tsunamiZone = h.tsunami?.unsur || h.tsunami?.level || h.tsunami?.keterangan || 'Aman (di luar zona rawan tsunami)';
    lines.push(
      `Lokasi yang sedang dicek pengguna: ${h.kab_kota || 'Perairan/Luar Wilayah'}, ${h.provinsi || '-'} | Zona Tsunami: ${tsunamiZone} | Rute evakuasi terdekat: ${loc.evacuationRoute?.safeZone?.name || '-'} (${loc.evacuationRoute?.etaMinutesAdult || '-'} menit jalan kaki).`
    );
  }

  const namedLoc = assessNamedLocationForChat(message, { latestEvent: eq, multihazard: mh });
  if (namedLoc?.known) {
    lines.push(
      `Analisis lokasi ditanyakan pengguna (${namedLoc.placeLabel}): Status=${namedLoc.isSafe ? 'Aman' : 'Perlu Kewaspadaan/Evakuasi Dini'} | Alasan=${namedLoc.reasons.join('; ') || 'Tidak ada bahaya aktif terdekat'} | Rekomendasi opsi=${namedLoc.evacuationOptions.join(' | ')}.`
    );
  }

  return lines.join('\n');
}

/**
 * Build a concise, layperson-friendly Indonesian system prompt grounded in MAGMA data.
 */
export function buildGroundedSystemPrompt(liveContext = {}, clientContext = {}, message = '') {
  const snapshot = summarizeLiveContext(liveContext, clientContext, message);
  return [
    'Anda adalah Asisten GEMA-SIAGA, asisten informasi bencana geologi berbahasa Indonesia untuk masyarakat umum (orang awam).',
    'Aturan wajib:',
    '1. Gunakan bahasa Indonesia yang hangat, singkat, jelas, dan mudah dipahami orang awam. Hindari rumus matematika atau istilah geologi rumit (seperti PGA, gal, MMI, SNI, VEN/VONA/CAP, atau OSRM).',
    '2. DILARANG KERAS meramal/memprediksi kapan atau di mana gempa akan terjadi di masa depan. Jika ditanya prediksi gempa masa depan, jelaskan dengan ramah bahwa gempa tidak dapat diramalkan waktunya, lalu beri langkah siap siaga.',
    '3. Jangan mengubah status resmi PVMBG. Selalu sertakan pengingat singkat bahwa rujukan resmi adalah MAGMA Indonesia, PVMBG.',
    '4. Jika pengguna menanyakan topik DI LUAR kebencanaan geologi (misalnya kuliner/resep, olahraga, hiburan, pemrograman, matematika, politik, belanja, dll.), JANGAN mengulang salam pembuka standar. Berikan klarifikasi jelas bahwa topik tersebut (<sebutkan topik yang ditanyakan>) berada di luar kapabilitas Anda, dan beri tahu Anda hanya menjawab seputar: (A) Gempa Bumi & Tsunami MAGMA PVMBG, (B) Status Gunung Api & Tanah Longsor, (C) Keamanan Lokasi & Rekomendasi Evakuasi Dini, serta (D) Panduan Selamat & Tas Siaga Bencana.',
    '5. Jika pengguna bertanya "aku ada di X, apakah aku aman?": bila hasil analisis aman, sampaikan singkat bahwa wilayahnya saat ini aman; bila kurang aman/pesisir/dekat gunung Siaga-Awas, sampaikan alasannya dan berikan pilihan beberapa titik atau opsi langkah evakuasi dini.',
    'Panduan darurat dasar: Gempa (Merunduk, Berlindung di bawah meja kokoh, Bertahan; keluar lewat tangga bukan lift). Tsunami 20-20-20 (Jika gempa kuat > 20 detik di pantai, segera menjauh dalam 20 menit menuju tempat tinggi minimal 20 meter). Nomor darurat: 112 (Terpadu), 115 (BASARNAS), 117 (BNPB).',
    snapshot ? `Data terbaru MAGMA Indonesia PVMBG saat ini:\n${snapshot}` : 'Data resmi MAGMA Indonesia sedang dalam mode latihan/siaga.',
  ].join('\n\n');
}

function detectOutOfScopeTopic(message) {
  const q = String(message || '').toLowerCase();
  if (/(resep|masak|makanan|minuman|kuliner|nasi goreng|mie|kopi|restoran)/.test(q)) {
    return 'kuliner atau resep masakan';
  }
  if (/(kode|coding|program|python|javascript|html|css|server|bug|laptop|hp)/.test(q)) {
    return 'pemrograman atau teknologi';
  }
  if (/(bola|sepakbola|basket|badminton|olahraga|skor|liga|jadwal pertandingan)/.test(q)) {
    return 'olahraga';
  }
  if (/(film|musik|lagu|artis|drakor|anime|game|main|hiburan)/.test(q)) {
    return 'hiburan atau permainan';
  }
  if (/(saham|crypto|bitcoin|harga emas|kurs|investasi|pinjaman|belanja)/.test(q)) {
    return 'keuangan atau bisnis';
  }
  if (/(matematika|hitung|sejarah dunia|bahasa inggris|pr sekolah|esai)/.test(q)) {
    return 'pelajaran umum';
  }
  const snippet = String(message || '').trim().replace(/\s+/g, ' ').slice(0, 42);
  return snippet ? `"${snippet}${String(message || '').trim().length > 42 ? '...' : ''}"` : 'topik tersebut';
}

/**
 * Deterministic layperson Indonesian responder using live MAGMA data when external LLMs are unavailable.
 */
export function buildGroundedFallbackReply(message, liveContext = {}, clientContext = {}) {
  const q = message.toLowerCase().trim();
  const eq = clientContext.activeEvent || liveContext.latestEvent || null;
  const mh = liveContext.multihazard || {};
  const loc = clientContext.locationAssessment || null;

  // 1. Refuse future earthquake prediction (Hackathon rule)
  if (/(prediksi|ramal|kapan.*gempa|bakal gempa|akan gempa|susulan.*kapan)/.test(q)) {
    return [
      'Saat ini belum ada ilmu maupun alat di dunia yang bisa meramalkan waktu, lokasi, atau kekuatan gempa bumi yang akan datang.',
      eq
        ? `Berdasarkan catatan resmi MAGMA Indonesia terbaru, gempa yang baru tercatat terjadi di ${eq.lokasi || eq.judul} dengan kekuatan M ${Number(eq.magnitude).toFixed(1)} (${eq.berpotensi_tsunami ? 'Waspada Tsunami' : 'Aman dari tsunami'}).`
        : '',
      'Langkah terbaik adalah mengenali jalur ke dataran tinggi terdekat, menyiapkan Tas Siaga Bencana, dan mengikuti kanal resmi PVMBG/BMKG.',
    ]
      .filter(Boolean)
      .join('\n\n');
  }

  // 2. Named location safety & multi-option early evacuation ("aku ada di X apakah aku aman?")
  const locationIntent = /(aku|saya|kami|posisi|tinggal|berada|di\s+[a-z]{3,}|apakah.*aman|aman\s+gak|aman\s+tidak|rawan\s+tidak)/i.test(q);
  const namedLoc = locationIntent
    ? assessNamedLocationForChat(message, { latestEvent: eq, multihazard: mh })
    : null;

  if (namedLoc) {
    if (!namedLoc.known) {
      return [
        `Lokasi "${namedLoc.placeLabel}" belum memiliki koordinat otomatis di daftar cepat kami, sehingga status pastinya perlu dicek langsung di peta.`,
        ...namedLoc.evacuationOptions,
      ].join('\n');
    }

    if (namedLoc.isSafe) {
      return [
        `Wilayah ${namedLoc.placeLabel} saat ini terpantau Aman berdasarkan pantauan data resmi MAGMA Indonesia PVMBG.`,
        namedLoc.distKm !== null
          ? `• Jarak dari gempa terbaru (M ${Number(eq.magnitude).toFixed(1)}): sekitar ${namedLoc.distKm} km (${namedLoc.shakingLabel || 'Lemah'}), tidak berpotensi tsunami, dan jauh dari gunung api Siaga/Awas.`
          : '• Tidak terdeteksi ancaman gunung api Siaga/Awas maupun dampak gempa terbaru.',
        '• Tetap pantau informasi resmi PVMBG/BMKG dan siapkan Tas Siaga sebagai langkah waspada.',
      ].join('\n');
    }

    return [
      `Untuk posisi Anda di ${namedLoc.placeLabel}, berikut status dan pilihan evakuasi dini berdasarkan data MAGMA PVMBG:`,
      ...namedLoc.reasons.map((r) => `• Kondisi: ${r}`),
      ...namedLoc.evacuationOptions.map((opt) => `• ${opt}`),
    ].join('\n');
  }

  // 3. Active map-selected location context query
  if (/(lokasi|aman|titik|tempat saya|rute|pantai|evakuasi menuju)/.test(q) && loc?.hazard) {
    if (loc.isOverWater) {
      return 'Titik yang Anda pilih berada di area laut/perairan. Silakan klik titik di daratan atau daerah pesisir pada peta untuk melihat zona aman dan rute jalan kaki menuju tempat tinggi.';
    }
    const h = loc.hazard;
    const tsunamiZone = h.tsunami?.unsur || h.tsunami?.level || h.tsunami?.keterangan || 'Aman (di luar zona rawan tsunami)';
    const route = loc.evacuationRoute;
    return [
      `Status lokasi Anda (${h.kab_kota || '-'}, ${h.provinsi || '-'}):`,
      `• Zona Tsunami: ${tsunamiZone}`,
      `• Perkiraan getaran dari gempa terpilih: ${loc.localShaking?.label || 'Tidak berdampak'}`,
      route?.safeZone
        ? `• Opsi Tempat Aman Terdekat: ${route.safeZone.name} (sekitar ${route.distanceKm} km, ${route.etaMinutesAdult} menit jalan kaki orang dewasa). Anda bisa menekan "Buka Rute di Google Maps" di menu Peta & Dampak -> Lokasi.`
        : '• Opsi Darurat: Segera menjauh ke dataran lebih tinggi atau lantai 3+ gedung beton kokoh jika terasa gempa kuat.',
    ].join('\n');
  }

  // 4. Evacuation, 20-20-20, Tas Siaga & emergency steps
  if (/(20-20-20|cara selamat|selamat|evakuasi|tsunami|tas siaga|darurat|112|115|117|lindungi)/.test(q)) {
    return [
      'Panduan cepat penyelamatan diri saat gempa & tsunami:',
      '• Saat gempa: Merunduk, lindungi kepala di bawah meja kokoh, dan jauhi kaca atau lemari tinggi.',
      '• Setelah guncangan berhenti: Keluar lewat tangga ke ruang terbuka (jangan naik lift).',
      '• Di pantai (Aturan 20-20-20): Jika gempa kuat terasa lebih dari 20 detik, jangan tunggu air surut — segera menjauh dalam 20 menit ke tempat setinggi minimal 20 meter.',
      '• Isi Tas Siaga: Air minum, makanan tahan lama, obat/P3K, senter, salinan KTP/KK kedap air, power bank, dan uang tunai. Nomor darurat: 112 / BASARNAS 115 / BNPB 117.',
    ].join('\n');
  }

  // 5. Volcanoes & landslides
  if (/(gunung|erupsi|letusan|awas|siaga|waspada|longsor|gerakan tanah)/.test(q)) {
    const levels = (mh.volcanoStatusDate?.latest || []).filter((g) => g.level >= 3 && Number(g.jumlah) > 0);
    const lines = ['Pantauan gunung api & longsor terbaru (data MAGMA Indonesia PVMBG):'];
    if (levels.length > 0) {
      for (const grp of levels.sort((a, b) => b.level - a.level)) {
        const names = (grp.daftar_gunungapi || []).slice(0, 6).map((v) => v.name).join(', ');
        lines.push(`• ${grp.status} (${grp.jumlah} gunung): ${names || '-'}`);
      }
    } else {
      lines.push('• Daftar lengkap gunung api dan status terbarunya bisa Anda buka di menu Info Multi-Bencana.');
    }
    if (mh.latestVen?.nama_gunung_api) {
      lines.push(`• Letusan terkini: ${mh.latestVen.nama_gunung_api} — ${mh.latestVen.rekomendasi || ''}`);
    }
    if (mh.groundMovements?.[0]) {
      lines.push(`• Laporan longsor terbaru: ${mh.groundMovements[0].judul}`);
    }
    return lines.join('\n');
  }

  // 6. Earthquake info
  if (/(gempa|terbaru|hari ini|kekuatan|magnitudo|barusan|lindu)/.test(q) && eq) {
    const tsunamiStatus = eq.berpotensi_tsunami ? 'Waspada Tsunami — ikuti arahan evakuasi resmi' : 'Aman (tidak berpotensi tsunami)';
    return [
      'Catatan gempa terbaru dari MAGMA Indonesia PVMBG:',
      `• Kejadian: ${eq.judul}`,
      `• Kekuatan & kedalaman: M ${Number(eq.magnitude).toFixed(1)}, kedalaman ${eq.kedalaman} km (${eq.local_datetime || '-'} ${eq.time_zone || ''})`,
      `• Status tsunami: ${tsunamiStatus}`,
      eq.rekomendasiText ? `• Saran PVMBG: ${String(eq.rekomendasiText).slice(0, 220)}` : '',
    ]
      .filter(Boolean)
      .join('\n');
  }

  // 7. Short conversational greetings only
  if (/^(halo|hai|hi|hello|selamat (pagi|siang|sore|malam)|assalamu'?alaikum|permisi|tes|test|p)\b[!.?]*$/i.test(q)) {
    return [
      'Halo! Saya Asisten GEMA-SIAGA yang siap membantu info kebencanaan geologi.',
      eq
        ? `Info terkini: Gempa terakhir tercatat M ${Number(eq.magnitude).toFixed(1)} di ${eq.lokasi || eq.judul} (status tsunami: ${eq.berpotensi_tsunami ? 'Waspada Tsunami' : 'Aman'}).`
        : '',
      'Anda bisa langsung bertanya: gempa terbaru, gunung api Siaga/Awas, keamanan kota Anda (contoh: "Aku ada di Padang, apakah aku aman?"), atau langkah evakuasi.',
    ]
      .filter(Boolean)
      .join('\n\n');
  }

  // 8. Out-of-scope clarification (explicitly tell user topic is outside scope & list supported topics)
  const outTopic = detectOutOfScopeTopic(message);
  return [
    `Maaf, pertanyaan mengenai ${outTopic} bukan merupakan kapabilitas saya sebagai Asisten GEMA-SIAGA.`,
    'Saya hanya dapat membantu menjawab seputar:',
    '• A. Gempa Bumi & Tsunami — info gempa terbaru dan status tsunami resmi MAGMA PVMBG',
    '• B. Gunung Api & Tanah Longsor — status Level I–IV gunung api, letusan, dan gerakan tanah',
    '• C. Keamanan Lokasi & Evakuasi Dini — cek keamanan daerah Anda (misal: "Aku ada di Padang, apakah aku aman?") beserta pilihan jalur evakuasi',
    '• D. Keselamatan & Tas Siaga — langkah selamat saat gempa, aturan pantai 20-20-20, isi Tas Siaga, dan nomor darurat (112/115/117)',
  ].join('\n');
}

function extractAiText(result) {
  if (!result) return '';
  if (typeof result === 'string') return result.trim();
  if (typeof result.response === 'string') return result.response.trim();
  const choice = result.choices?.[0]?.message?.content;
  return typeof choice === 'string' ? choice.trim() : '';
}

/**
 * Generate a grounded response via free LLM providers (OpenRouter :free / Cloudflare Workers AI)
 * with a deterministic smart responder fallback.
 */
export async function answerDisasterChat({
  message,
  history = [],
  context = {},
  liveContext = {},
  env = {},
  fetchImpl = globalThis.fetch,
}) {
  const systemPrompt = buildGroundedSystemPrompt(liveContext, context, message);
  const messages = [
    { role: 'system', content: systemPrompt },
    ...history.map((h) => ({ role: h.role, content: h.content })),
    { role: 'user', content: message },
  ];

  // 1. OpenRouter free-only models (no paid fallback)
  if (env?.OPENROUTER_API_KEY && typeof fetchImpl === 'function') {
    const freeModels = [
      'nvidia/nemotron-3.5-super-vl:free',
      'google/gemma-4-26b-a4b-it:free',
      'openrouter/free',
    ];
    for (const model of freeModels) {
      try {
        const response = await fetchImpl('https://openrouter.ai/api/v1/chat/completions', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${env.OPENROUTER_API_KEY}`,
            'HTTP-Referer': 'https://gema-siaga.panjiaji90.workers.dev',
            'X-Title': 'GEMA-SIAGA',
          },
          body: JSON.stringify({
            model,
            messages,
            max_tokens: 450,
            temperature: 0.3,
            reasoning: { effort: 'none' },
          }),
          signal: AbortSignal.timeout(9000),
        });
        if (response.ok) {
          const json = await response.json();
          const reply = extractAiText(json);
          if (reply) {
            return {
              reply,
              provider: `openrouter-free:${model}`,
              groundedSource: OFFICIAL_SOURCE,
              disclaimer: `Jawaban asisten berbasis data ${OFFICIAL_SOURCE}. ${OFFICIAL_DISCLAIMER}`,
              suggestions: CHAT_SUGGESTIONS,
            };
          }
        }
      } catch {
        // Try next free OpenRouter model cleanly.
      }
    }
  }

  // 2. Cloudflare Workers AI binding (free 10,000 neurons/day tier)
  if (env?.AI && typeof env.AI.run === 'function') {
    for (const model of ['@cf/aisingapore/gemma-sea-lion-v4-27b-it', '@cf/meta/llama-3.1-8b-instruct']) {
      try {
        const res = await env.AI.run(model, {
          messages,
          max_tokens: 380,
          temperature: 0.3,
        });
        const reply = extractAiText(res);
        if (reply) {
          return {
            reply,
            provider: `workers-ai:${model}`,
            groundedSource: OFFICIAL_SOURCE,
            disclaimer: `Jawaban asisten berbasis data ${OFFICIAL_SOURCE}. ${OFFICIAL_DISCLAIMER}`,
            suggestions: CHAT_SUGGESTIONS,
          };
        }
      } catch {
        // Try secondary model or next free provider.
      }
    }
  }

  // 3. Optional OpenAI-compatible Free LLM API
  if (env?.LLM_API_KEY && typeof fetchImpl === 'function') {
    const endpoint = env.LLM_API_URL || 'https://api.groq.com/openai/v1/chat/completions';
    const model = env.LLM_MODEL || 'llama-3.1-8b-instant';
    try {
      const response = await fetchImpl(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${env.LLM_API_KEY}`,
        },
        body: JSON.stringify({
          model,
          messages,
          max_tokens: 380,
          temperature: 0.3,
        }),
        signal: AbortSignal.timeout(8000),
      });
      if (response.ok) {
        const json = await response.json();
        const reply = extractAiText(json);
        if (reply) {
          return {
            reply,
            provider: `free-llm:${model}`,
            groundedSource: OFFICIAL_SOURCE,
            disclaimer: `Jawaban asisten berbasis data ${OFFICIAL_SOURCE}. ${OFFICIAL_DISCLAIMER}`,
            suggestions: CHAT_SUGGESTIONS,
          };
        }
      }
    } catch {
      // Fall back cleanly to grounded local responder.
    }
  }

  // 4. Smart grounded local responder
  return {
    reply: buildGroundedFallbackReply(message, liveContext, context),
    provider: 'magma-grounded-assistant',
    groundedSource: OFFICIAL_SOURCE,
    disclaimer: `Jawaban asisten berbasis data ${OFFICIAL_SOURCE}. ${OFFICIAL_DISCLAIMER}`,
    suggestions: CHAT_SUGGESTIONS,
  };
}
