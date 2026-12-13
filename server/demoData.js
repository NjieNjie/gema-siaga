/**
 * Realistic, historically grounded simulation fixtures matching exact MAGMA API v2 JSON contracts.
 * Used strictly when DATA_MODE=demo or as a transparent fallback when upstream is unreachable in DATA_MODE=auto.
 */

export const DEMO_EARTHQUAKES = [
  {
    id: 'demo-eq-20261213-sunda',
    judul: 'SIMULASI — Kajian Gempa Bumi Wilayah Selat Sunda',
    deskripsi:
      '<p>Data simulasi untuk demonstrasi antarmuka. Gempa tektonik di segmen Selat Sunda dengan mekanisme sesar naik dangkal pada kedalaman 14 km.</p><p>Guncangan diperkirakan terasa di pesisir Pandeglang, Serang Barat, dan Lampung Selatan.</p>',
    rekomendasi:
      '<ul><li>Masyarakat pesisir tetap tenang namun waspada terhadap gempa susulan.</li><li>Periksa kondisi struktur bangunan sebelum kembali masuk ke dalam rumah.</li><li>Ikuti informasi dan arahan resmi hanya dari PVMBG, BMKG, dan BPBD setempat.</li></ul>',
    date: '2026-12-13 06:42:15',
    local_datetime: '2026-12-13 06:42:15',
    time_zone: 'WIB',
    magnitude: 5.8,
    kedalaman: 14,
    latitude: -6.34,
    longitude: 105.42,
    lokasi: '48 km Barat Daya Sumur, Pandeglang, Banten',
    kota_terdekat: 'Pandeglang',
    intensitas: 'IV-V MMI Labuan, III-IV MMI Serang, III MMI Bandar Lampung',
    berpotensi_tsunami: false,
    url: 'https://magma.esdm.go.id/',
    thumbnail: null,
    share: {
      url: 'https://magma.esdm.go.id/',
      description: 'Data simulasi GEMA-SIAGA (bukan kejadian resmi MAGMA).',
    },
  },
  {
    id: 'demo-eq-20261212-garut',
    judul: 'SIMULASI — Kajian Gempa Bumi Selatan Garut, Jawa Barat',
    deskripsi:
      '<p>Data simulasi untuk demonstrasi. Gempa berkedalaman menengah pada zona subduksi selatan Jawa Barat dirasakan di Garut, Tasikmalaya, dan Bandung Raya.</p>',
    rekomendasi:
      '<ul><li>Hindari bangunan yang mengalami keretakan atau kerusakan struktural akibat guncangan.</li><li>Waspadai potensi gerakan tanah/longsor pada lereng terjal pascagempa.</li></ul>',
    date: '2026-12-12 21:18:40',
    local_datetime: '2026-12-12 21:18:40',
    time_zone: 'WIB',
    magnitude: 5.3,
    kedalaman: 42,
    latitude: -7.95,
    longitude: 107.62,
    lokasi: '78 km Barat Daya Kabupaten Garut, Jawa Barat',
    kota_terdekat: 'Garut',
    intensitas: 'IV MMI Pameungpeuk, III MMI Tasikmalaya, II-III MMI Bandung',
    berpotensi_tsunami: false,
    url: 'https://magma.esdm.go.id/',
    thumbnail: null,
    share: { url: 'https://magma.esdm.go.id/', description: 'Data simulasi GEMA-SIAGA.' },
  },
  {
    id: 'demo-eq-20261212-padang',
    judul: 'SIMULASI — Kajian Gempa Bumi Barat Daya Pariaman, Sumatera Barat',
    deskripsi:
      '<p>Data simulasi untuk demonstrasi. Aktivitas tektonik megathrust Mentawai–Siberut dengan pusat gempa dangkal di laut.</p>',
    rekomendasi:
      '<ul><li>Masyarakat di wilayah pesisir Sumatera Barat diimbau mengenali jalur evakuasi menuju tempat tinggi.</li><li>Pastikan informasi resmi berasal dari BMKG dan PVMBG.</li></ul>',
    date: '2026-12-12 15:05:10',
    local_datetime: '2026-12-12 15:05:10',
    time_zone: 'WIB',
    magnitude: 6.4,
    kedalaman: 16,
    latitude: -1.18,
    longitude: 99.64,
    lokasi: '68 km Barat Daya Pariaman, Sumatera Barat',
    kota_terdekat: 'Padang',
    intensitas: 'V MMI Pariaman, IV-V MMI Padang, III MMI Bukittinggi',
    berpotensi_tsunami: true,
    url: 'https://magma.esdm.go.id/',
    thumbnail: null,
    share: { url: 'https://magma.esdm.go.id/', description: 'Data simulasi GEMA-SIAGA.' },
  },
  {
    id: 'demo-eq-20261211-pacitan',
    judul: 'SIMULASI — Kajian Gempa Bumi Tenggara Pacitan, Jawa Timur',
    deskripsi:
      '<p>Data simulasi untuk demonstrasi. Gempa intraslab pada lempeng Indo-Australia di selatan Jawa Timur.</p>',
    rekomendasi:
      '<ul><li>Tetap tenang dan tidak terpengaruh isu yang tidak dapat dipertanggungjawabkan kebenarannya.</li><li>Periksa jalur evakuasi di kawasan pesisir selatan Jawa.</li></ul>',
    date: '2026-12-11 19:24:00',
    local_datetime: '2026-12-11 19:24:00',
    time_zone: 'WIB',
    magnitude: 5.5,
    kedalaman: 28,
    latitude: -8.68,
    longitude: 111.24,
    lokasi: '56 km Selatan Pacitan, Jawa Timur',
    kota_terdekat: 'Pacitan',
    intensitas: 'IV MMI Pacitan, III MMI Bantul, III MMI Trenggalek',
    berpotensi_tsunami: false,
    url: 'https://magma.esdm.go.id/',
    thumbnail: null,
    share: { url: 'https://magma.esdm.go.id/', description: 'Data simulasi GEMA-SIAGA.' },
  },
  {
    id: 'demo-eq-20261211-palu',
    judul: 'SIMULASI — Kajian Gempa Bumi Sesar Palu-Koro, Sulawesi Tengah',
    deskripsi:
      '<p>Data simulasi untuk demonstrasi. Gempa kerak dangkal di sekitar Teluk Palu yang berpotensi memicu guncangan kuat lokal.</p>',
    rekomendasi:
      '<ul><li>Waspadai kemungkinan likuifaksi dan longsoran tebing di sekitar jalur sesar aktif.</li><li>Siapkan tas siaga bencana dan kenali titik kumpul terbuka terdekat.</li></ul>',
    date: '2026-12-11 11:12:30',
    local_datetime: '2026-12-11 11:12:30',
    time_zone: 'WIB',
    magnitude: 5.9,
    kedalaman: 10,
    latitude: -0.78,
    longitude: 119.86,
    lokasi: '14 km Utara Kota Palu, Sulawesi Tengah',
    kota_terdekat: 'Palu',
    intensitas: 'V-VI MMI Palu, IV MMI Donggala, III MMI Poso',
    berpotensi_tsunami: false,
    url: 'https://magma.esdm.go.id/',
    thumbnail: null,
    share: { url: 'https://magma.esdm.go.id/', description: 'Data simulasi GEMA-SIAGA.' },
  },
  {
    id: 'demo-eq-20261210-halmahera',
    judul: 'SIMULASI — Kajian Gempa Bumi Laut Maluku Utara',
    deskripsi:
      '<p>Data simulasi untuk demonstrasi. Aktivitas tumbukan ganda Laut Maluku dengan kedalaman dangkal.</p>',
    rekomendasi:
      '<ul><li>Warga pesisir Ternate dan Halmahera Barat diimbau menjauhi pantai apabila merasakan guncangan kuat lebih dari 20 detik.</li></ul>',
    date: '2026-12-10 22:50:00',
    local_datetime: '2026-12-10 22:50:00',
    time_zone: 'WIB',
    magnitude: 6.1,
    kedalaman: 19,
    latitude: 1.04,
    longitude: 126.92,
    lokasi: '54 km Barat Laut Ternate, Maluku Utara',
    kota_terdekat: 'Ternate',
    intensitas: 'IV-V MMI Ternate, IV MMI Tidore, III MMI Bitung',
    berpotensi_tsunami: true,
    url: 'https://magma.esdm.go.id/',
    thumbnail: null,
    share: { url: 'https://magma.esdm.go.id/', description: 'Data simulasi GEMA-SIAGA.' },
  },
];

export const HISTORICAL_SCENARIOS = [
  {
    id: 'hist-mentawai-2010',
    type: 'historical-simulation',
    judul: 'Skenario Latihan Historis: Mentawai–Padang (Referensi M 7.7 / 12 km)',
    deskripsi:
      'Skenario latihan edukasi berbasis data historis megathrust Sumatera Barat untuk melatih simulasi radius guncangan dan rute evakuasi pesisir Padang–Pariaman.',
    rekomendasi:
      'Latihan protokol 20-20-20: jika guncangan terasa kuat lebih dari 20 detik di pesisir, segera bergerak menuju Zona Aman / TES dengan ketinggian >= 20 m dalam waktu < 20 menit.',
    magnitude: 7.7,
    kedalaman: 12,
    latitude: -3.48,
    longitude: 100.11,
    lokasi: 'Perairan Mentawai, Sumatera Barat (Skenario Latihan Historis)',
    kota_terdekat: 'Padang',
    berpotensi_tsunami: true,
    defaultCheckPoint: { lat: -0.9492, lng: 100.3543, label: 'Pantai Padang' },
  },
  {
    id: 'hist-pangandaran-2006',
    type: 'historical-simulation',
    judul: 'Skenario Latihan Historis: Pesisir Selatan Jawa (Referensi M 7.7 / 20 km)',
    deskripsi:
      'Skenario latihan edukasi berbasis karakteristik gempa tsunami selatan Jawa Barat untuk mengukur waktu tempuh jalan kaki warga menuju dataran tinggi Pangandaran.',
    rekomendasi:
      'Latihan evakuasi horizontal menuju Cagar Alam Pananjung atau perbukitan utara Pangandaran. Ini adalah skenario latihan, bukan prakiraan kejadian mendatang.',
    magnitude: 7.7,
    kedalaman: 20,
    latitude: -9.28,
    longitude: 107.41,
    lokasi: 'Samudra Hindia Selatan Jawa Barat (Skenario Latihan Historis)',
    kota_terdekat: 'Pangandaran',
    berpotensi_tsunami: true,
    defaultCheckPoint: { lat: -7.6945, lng: 108.6512, label: 'Pantai Barat Pangandaran' },
  },
  {
    id: 'hist-palu-2018',
    type: 'historical-simulation',
    judul: 'Skenario Latihan Historis: Teluk Palu (Referensi M 7.4 / 10 km)',
    deskripsi:
      'Skenario latihan edukasi guncangan sesar dangkal dan jalur evakuasi pesisir Teluk Palu menuju perbukitan aman.',
    rekomendasi:
      'Latihan jalur keluar dari kawasan pantai menuju titik tinggi di Kelurahan Poboya / Bukit Jabal Nur. Bukan prediksi atau peringatan aktif.',
    magnitude: 7.4,
    kedalaman: 10,
    latitude: -0.18,
    longitude: 119.85,
    lokasi: 'Donggala–Palu, Sulawesi Tengah (Skenario Latihan Historis)',
    kota_terdekat: 'Palu',
    berpotensi_tsunami: true,
    defaultCheckPoint: { lat: -0.8872, lng: 119.8655, label: 'Pantai Talise, Palu' },
  },
];

export const DEMO_VOLCANO_STATUS_DATE = {
  url: 'https://magma.esdm.go.id/',
  latest: [
    {
      level: 4,
      status: 'Level IV (Awas)',
      jumlah: 1,
      daftar_gunungapi: [{ name: 'Lewotobi Laki-laki (Simulasi)', date: '2026-12-10' }],
    },
    {
      level: 3,
      status: 'Level III (Siaga)',
      jumlah: 4,
      daftar_gunungapi: [
        { name: 'Merapi (Simulasi)', date: '2026-12-08' },
        { name: 'Ili Lewotolok (Simulasi)', date: '2026-12-06' },
        { name: 'Awu (Simulasi)', date: '2026-12-04' },
        { name: 'Ibu (Simulasi)', date: '2026-12-01' },
      ],
    },
    {
      level: 2,
      status: 'Level II (Waspada)',
      jumlah: 6,
      daftar_gunungapi: [
        { name: 'Semeru (Simulasi)', date: '2026-12-09' },
        { name: 'Marapi (Simulasi)', date: '2026-12-05' },
        { name: 'Anak Krakatau (Simulasi)', date: '2026-12-02' },
        { name: 'Dukono (Simulasi)', date: '2026-11-28' },
        { name: 'Karangetang (Simulasi)', date: '2026-11-25' },
        { name: 'Soputan (Simulasi)', date: '2026-11-20' },
      ],
    },
    {
      level: 1,
      status: 'Level I (Normal)',
      jumlah: 116,
      daftar_gunungapi: [
        { name: 'Tangkuban Parahu (Simulasi)', date: '2026-11-01' },
        { name: 'Bromo (Simulasi)', date: '2026-10-15' },
        { name: 'Rinjani (Simulasi)', date: '2026-10-03' },
      ],
    },
  ],
};

export const DEMO_LATEST_VEN = {
  id: 'demo-ven-001',
  code_ga: 'SMR',
  nama_gunung_api: 'Semeru (Simulasi)',
  latitude: -8.108,
  longitude: 112.922,
  elevation: 3676,
  local_date: '2026-12-13',
  local_time: '05:40',
  local_datetime: '2026-12-13 05:40:00',
  time_zone: 'WIB',
  iso_datetime: '2026-12-12T22:40:00Z',
  foto: null,
  tingkat_aktivitas: 'Level II (Waspada)',
  rekomendasi:
    'Data simulasi: Tidak melakukan aktivitas di sektor tenggara sepanjang Besuk Kobokan sejauh 8 km dari puncak.',
  deskripsi: {
    visual: 'Teramati letusan dengan tinggi kolom abu sekitar 700 meter di atas puncak berwarna putih hingga kelabu.',
    instrumental: 'Terekam 1 kali gempa letusan dengan amplitudo maksimum 22 mm dan lama gempa 115 detik.',
  },
  pelapor: 'Pos Pengamatan Gunung Api (Simulasi)',
};

export const DEMO_LATEST_VONA = {
  uuid: 'demo-vona-001',
  noticenumber: '2026SMR0001-SIM',
  issued: '2026-12-13 05:45:00',
  issued_utc: '2026-12-12T22:45:00Z',
  code_id: '263300',
  smithsonian_id: 263300,
  volcano: 'Semeru (Simulasi)',
  cu_code: 'ORANGE',
  prev_code: 'ORANGE',
  location: 'S0806 E11255',
  vas: 'Volcanic ash cloud is observed reaching 4376 m above sea level moving toward SW.',
  vch_summit: 700,
  vch_asl: 4376,
  remarks: 'Data simulasi VONA untuk pengujian antarmuka.',
  type: 'SIMULATION',
};

export const DEMO_GROUND_MOVEMENTS = [
  {
    id: 'demo-gm-001',
    judul: 'SIMULASI — Tanggapan Gerakan Tanah Kec. Pakenjeng, Garut',
    pelapor: 'Tim Tanggap Darurat (Simulasi)',
    local_datetime: '2026-12-12 14:20:00',
    updated_at: '2026-12-12 14:20:00',
    time_zone: 'WIB',
    latitude: -7.42,
    longitude: 107.68,
    provinsi: 'Jawa Barat',
    kabupaten_kota: 'Garut',
    kecamatan: 'Pakenjeng',
    kelurahan: 'Tanjungmulya',
    deskripsi:
      'Data simulasi: Gerakan tanah tipe rayapan dan longsoran bahan rombakan pada lereng perbukitan dengan kemiringan terjal setelah curah hujan tinggi.',
    kerentanan: 'Zona Kerentanan Gerakan Tanah Menengah – Tinggi.',
    rekomendasi: 'Warga di lereng terjal agar mengungsi sementara saat hujan deras berlangsung lebih dari 2 jam.',
  },
  {
    id: 'demo-gm-002',
    judul: 'SIMULASI — Tanggapan Gerakan Tanah Kec. Purworejo, Jawa Tengah',
    pelapor: 'Tim Tanggap Darurat (Simulasi)',
    local_datetime: '2026-12-11 09:15:00',
    updated_at: '2026-12-11 09:15:00',
    time_zone: 'WIB',
    latitude: -7.68,
    longitude: 110.02,
    provinsi: 'Jawa Tengah',
    kabupaten_kota: 'Purworejo',
    kecamatan: 'Kaligesing',
    kelurahan: 'Donorejo',
    deskripsi:
      'Data simulasi: Retakan tanah sepanjang 35 meter pada mahkota tebing jalan penghubung desa.',
    kerentanan: 'Zona Kerentanan Gerakan Tanah Tinggi.',
    rekomendasi: 'Tutup retakan dengan tanah liat padat dan alihkan saluran air permukaan menjauhi lereng.',
  },
];

export const DEMO_PRESS_RELEASES = [
  {
    id: 'demo-pr-001',
    title: 'SIMULASI — Kajian Teknis Kegempaan Wilayah Pesisir Barat Sumatera',
    route: 'simulasi-kajian-pesisir-barat',
    letter_number: 'SIM/01/BGV/2026',
    date: '2026-12-12T10:00:00Z',
    author: 'PVMBG (Data Simulasi)',
    volcano: { code: null, name: null },
  },
  {
    id: 'demo-pr-002',
    title: 'SIMULASI — Evaluasi Tingkat Aktivitas Gunung Api Periode Desember 2026',
    route: 'simulasi-evaluasi-gunungapi',
    letter_number: 'SIM/02/BGV/2026',
    date: '2026-12-11T08:00:00Z',
    author: 'PVMBG (Data Simulasi)',
    volcano: { code: 'SMR', name: 'Semeru' },
  },
];

export const DEMO_PROVINCES = [
  { id: '11', name: 'Aceh' },
  { id: '13', name: 'Sumatera Barat' },
  { id: '17', name: 'Bengkulu' },
  { id: '32', name: 'Jawa Barat' },
  { id: '33', name: 'Jawa Tengah' },
  { id: '34', name: 'DI Yogyakarta' },
  { id: '35', name: 'Jawa Timur' },
  { id: '36', name: 'Banten' },
  { id: '51', name: 'Bali' },
  { id: '52', name: 'Nusa Tenggara Barat' },
  { id: '72', name: 'Sulawesi Tengah' },
  { id: '81', name: 'Maluku' },
  { id: '82', name: 'Maluku Utara' },
];

export function getDemoLocationHazard(lat, lng) {
  const isPadangCoast = lat > -1.3 && lat < -0.6 && lng > 100.1 && lng < 100.6;
  const isBantenCoast = lat > -6.8 && lat < -6.0 && lng > 105.4 && lng < 106.2;
  const isSouthJavaCoast = lat > -8.6 && lat < -7.6 && lng > 106.4 && lng < 114.5;
  const isPaluBay = lat > -1.1 && lat < -0.6 && lng > 119.6 && lng < 120.1;

  const isCoastal = isPadangCoast || isBantenCoast || isSouthJavaCoast || isPaluBay;

  return {
    provinsi: isPadangCoast
      ? 'Sumatera Barat (Simulasi)'
      : isBantenCoast
        ? 'Banten (Simulasi)'
        : isPaluBay
          ? 'Sulawesi Tengah (Simulasi)'
          : isSouthJavaCoast
            ? 'Jawa Selatan (Simulasi)'
            : 'Wilayah Indonesia (Simulasi)',
    kab_kota: isPadangCoast
      ? 'Kota Padang'
      : isBantenCoast
        ? 'Pandeglang'
        : isPaluBay
          ? 'Kota Palu'
          : isSouthJavaCoast
            ? 'Pesisir Selatan'
            : 'Koordinat Terpilih',
    volcano: null,
    volcano_advisory: null,
    ground_movement: {
      zona: isSouthJavaCoast || isPadangCoast ? 'Menengah' : 'Rendah',
      keterangan: 'Zona Kerentanan Gerakan Tanah (Data Simulasi)',
    },
    earthquake: {
      kelas: isCoastal ? 'Tinggi' : 'Menengah',
      remark: 'Kawasan Rawan Bencana Gempa Bumi (Data Simulasi)',
    },
    tsunami: isCoastal
      ? {
          unsur: 'Kawasan Rawan Bencana Tsunami Tinggi (Simulasi)',
          wilayah: 'Koridor Pesisir Teridentifikasi',
          tahun: 2023,
        }
      : null,
  };
}
