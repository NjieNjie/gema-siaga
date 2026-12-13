# Dokumentasi Aplikasi — GEMA-SIAGA

**Nama Aplikasi:** GEMA-SIAGA (*Sistem Cerdas Analisis Dampak Gempa dan Navigasi Evakuasi Tsunami Berbasis Data MAGMA*)  
**Tim Pengembang:** `last game` — Institut Teknologi Sepuluh Nopember (MAGMA API Hackathon 2026)  
**URL Aplikasi Publik (HTTPS):** https://gema-siaga.panjiaji90.workers.dev/  
**Repositori GitHub:** https://github.com/NjieNjie/gema-siaga

---

## 1. Deskripsi Singkat & Revisi Lingkup Sesuai Peraturan

GEMA-SIAGA adalah aplikasi web tanggap kebencanaan geologi yang menerjemahkan data resmi kajian gempa bumi, gunung api, dan gerakan tanah dari **MAGMA Indonesia, PVMBG** menjadi informasi spasial yang mudah dipahami masyarakat serta panduan navigasi evakuasi tsunami menuju titik aman terdekat.

Sesuai **Ketentuan Teknis dan Keamanan Bagian 8**, aplikasi ini **tidak** melakukan prakiraan kejadian bencana di masa depan (*forecasting*) dan **tidak** mengubah atau menafsirkan ulang status resmi PVMBG. Model matematis yang digunakan hanyalah **analisis atenuasi guncangan estimasi** (berdasarkan parameter gempa yang sudah terjadi) dan **perhitungan rute jalan kaki ke Tempat Evakuasi Sementara (TES)** yang seluruhnya diberi penandaan eksplisit sebagai *Model Estimasi Pendamping (Turunan) — Bukan Informasi Resmi PVMBG*.

---

## 2. Arsitektur Sistem

```text
[ Browser / Pengguna ]
        │  HTTPS (CSP, HSTS, Tanpa Secret Key/Token di Klien)
        ▼
[ Server Express.js (server/app.js) ]
   ├── Security Headers & Per-IP Rate Limiter (120 req/min API, 30 req/min assess)
   ├── Impact & Evacuation Engine (server/impactEngine.js)
   │     ├── Atenuasi Fukushima-Tanaka (1990) & MMI Wald (1999)
   │     └── Routing OSRM Pejalan Kaki + 18 TES Pesisir & Evaluasi 20-20-20
   ├── HTML Sanitizer & Input Validator (server/sanitizer.js)
   └── MAGMA API Gateway (server/magmaClient.js)
         ├── Token Cache (.cache/magma-token.json, 0600) & Cooldown Login 1 Jam
         ├── Single-Flight Mutex & Pembaca Retry-After
         ├── Detektor F5 WAF ("Request Rejected" + Support ID)
         ├── Response Cache Memory + Disk (.cache/responses/*.json)
         └── Fallback Simulasi Transparan (jika jaringan lokal memblokir upstream)
        │
        ├──► https://vsi.esdm.go.id/data/api/login/stakeholder (POST, maks 1x/jam)
        ├──► https://vsi.esdm.go.id/data/api/v2/* (GET + Bearer Token)
        ├──► https://vsi.esdm.go.id/data/api/public/geohazard/* & /cap/feed
        └──► https://router.project-osrm.org/route/v1/foot/*
```

---

## 3. Penjelasan Fitur & Alur Kerja Pengguna

1. **Beranda Dashboard Portal (`Dashboard`, terinspirasi myITS Portal):**
   - Menyajikan ringkasan cepat gempa terkini, status tsunami, jumlah gunung api Siaga/Awas, progres Tas Siaga, serta 6 kartu layanan interaktif dan pintasan wilayah pesisir agar masyarakat awam langsung menemukan fitur yang dibutuhkan.
2. **Peta Heatmap Guncangan & Lapisan Peta Berikon (`Peta & Dampak`, Default / Bioskop / Layar Penuh):**
   - Memuat data gempa resmi (`/api/v2/earthquake-tsunami`) dengan heatmap intensitas getaran radial (*Area Guncangan Kuat/Sedang/Ringan/Lemah*), mode tampilan **Default**, **Bioskop**, dan **Layar Penuh**, grafik kekuatan getaran (*Lemah* hingga *Parah*), serta tabel perkiraan dampak untuk 3 jenis bangunan umum.
   - Tombol **Lapisan Peta** menampilkan 7 lapisan resmi PVMBG melalui kartu berikon ramah awam (**Rawan Gempa**, **Rawan Tsunami**, **Potensi Tsunami**, **Rawan Gunung Api**, **Batas Aman Gunung**, **Rawan Longsor**, dan **Info Longsor Bulan Ini**).
3. **Cek Lokasi Resmi, Deteksi Laut & Jalur Jalan Kaki + Google Maps (`Cek Lokasi Anda`):**
   - Memvalidasi koordinat Indonesia, mendeteksi titik perairan/laut (tidak menggambar garis evakuasi palsu di atas laut), menampilkan hingga 3 titik tempat aman terdekat di sekitar pengguna, menggambar jalur jalan kaki pada jalan nyata, dan menyediakan tombol **Buka Rute di Google Maps**.
4. **Asisten Chat Bencana Interaktif (`Tanya Asisten`, terinspirasi PMI Careers & `free-llm-api-resources`):**
   - Endpoint `POST /api/chat` terhubung dengan **Cloudflare Workers AI** (`env.AI`), kompatibel dengan API LLM gratis (Groq/OpenRouter), serta dilengkapi responder berbasis data MAGMA Indonesia PVMBG sehingga tetap akurat dan selalu menolak meramal gempa masa depan.
5. **Info Multi-Bencana & Pop-up Panduan Selamat:**
   - **Info Multi-Bencana** menampilkan status gunung api Level I–IV, letusan terbaru, info abu penerbangan, laporan gerakan tanah per provinsi, dan pengumuman PVMBG dengan istilah yang mudah dipahami masyarakat.
   - **Panduan Selamat** tampil dalam pop-up modal berisi langkah gempa, aturan tsunami 20-20-20, checklist Tas Siaga Bencana, dan nomor darurat (`112`, `115`, `117`).
6. **Autentikasi Bersih (Gaya MyEBSCO) & Pengaturan Streaming Data (`Pengaturan & Info Data`):**
   - Mendukung **Google OAuth 2.0 OIDC**, **Email/Kata Sandi** (dengan tombol tampilkan sandi), **Mode Tamu** tanpa login, dan tombol **Keluar (Kembali ke Mode Tamu)**.
   - Status aliran data streaming (*Data Resmi Aktif*, waktu pembaruan terakhir, serta tombol sinkronisasi manual opsional) ditempatkan di **Pengaturan & Info Data** agar bilah atas tetap bersih.

---

## 4. Atribusi & Keterbukaan Mode Data

- Setiap respons API menyertakan field `source`, `updatedAt`, `stale`, `mode`, dan `disclaimer`.
- Apabila aplikasi berjalan pada jaringan lokal yang mengalami *TCP timeout* ke `vsi.esdm.go.id` (seperti kendala sejumlah peserta di Klinik MAGMA), sistem dalam `DATA_MODE=auto` tidak membiarkan aplikasi macet: gateway mencatat diagnostik jaringan pada `/api/system/status` dan menampilkan banner amber yang jujur bahwa data yang ditampilkan adalah **data simulasi/fallback**.
- Aturan resmi `DATA_MODE=live` juga tersedia untuk lingkungan produksi cloud agar hanya menyajikan data langsung/cache MAGMA resmi.
- **Deployment Cloudflare Workers + KV (`worker/index.js`, `worker/magmaKvGateway.js`):** Selain backend Node.js/Express (`server/`), GEMA-SIAGA tersedia langsung melalui HTTPS pada https://gema-siaga.panjiaji90.workers.dev/ dengan token dan cache respons disimpan di Cloudflare KV (`MAGMA_KV`) serta dapat dibangun ulang lewat `npm run build:cf`.
