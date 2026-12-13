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

1. **Peta Gempa & Zona Rawan Indonesia (Mode Default, Bioskop & Layar Penuh):**
   - Memuat data gempa resmi (`/api/v2/earthquake-tsunami`) dan menampilkannya pada peta Leaflet dengan peta dasar terbuka OpenStreetMap.
   - Dilengkapi switcher mode tampilan **Default**, **Bioskop** (peta lebar penuh sebaris), dan **Layar Penuh** (beserta tombol keluar `Escape`), serta bahasa Indonesia ramah masyarakat awam (`Aman`, `Waspada Tsunami`, `Data Resmi Aktif`).
   - Pengguna dapat mengaktifkan **7 lapisan peta resmi WMS PVMBG** (`Zona Rawan Gempa Bumi`, `Zona Rawan Tsunami`, `Peta Potensi Tsunami`, `Zona Rawan Gunung Api`, `Batas Aman Gunung Api`, `Zona Rawan Tanah Longsor`, dan `Prakiraan Gerakan Tanah Bulanan`) lengkap dengan `GetLegendGraphic` via tombol **Lapisan Peta**.
   - Menampilkan grafik kekuatan guncangan menurut jarak dengan label ramah awam (*Lemah*, *Ringan*, *Kuat*, *Parah*) tanpa persamaan matematika rumit, lingkar perkiraan guncangan pada peta, serta tabel perkiraan dampak untuk 3 jenis bangunan umum Indonesia.
2. **Riwayat Gempa & Latihan Simulasi Historis (`Riwayat & Latihan`):**
   - Pengguna dapat mencari gempa bumi terbaru berdasarkan kota/wilayah maupun rentang tanggal (`start_date` – `end_date`), serta memilih 3 latihan sejarah (Mentawai–Padang, Selatan Jawa–Pangandaran, Teluk Palu) dengan penafian jelas bukan ramalan masa depan.
3. **Cek Lokasi Resmi & Jalur Evakuasi Aman (`Cek Lokasi Anda`):**
   - Pengguna menekan **Pakai Lokasi Saya (GPS)**, memilih contoh wilayah pesisir, memasukkan koordinat, atau menekan **Cek Titik di Peta**.
   - Server memvalidasi koordinat Indonesia (`lat -11.5..6.5`, `lng 94.5..141.5`), memanggil `/api/public/geohazard/my-location`, menghitung perkiraan getaran lokal, dan mencari rute pejalan kaki menuju Tempat Evakuasi Sementara (TES) dengan elevasi >= 20 mdpl.
4. **Info Multi-Bencana PVMBG (`Info Multi-Bencana`):**
   - Menampilkan kartu ringkasan jumlah gunung api per level (Awas/Siaga/Waspada/Normal), daftar gunung api beserta tanggal berlaku status, laporan letusan terkini (VEN), VONA terkini, tanggapan gerakan tanah yang dapat difilter per provinsi, siaran pers PVMBG, dan umpan CAP Atom.
5. **Panduan Selamat, Tur Spotlight & Akun Opsional (`Panduan Selamat`):**
   - Menyajikan protokol tsunami 20-20-20, checklist Tas Siaga Bencana, panggilan cepat darurat (`112`, `115`, `117`), dan panduan **Tur Spotlight SVG 4 Langkah** untuk pengguna login (dapat dilewati atau dinonaktifkan kapan saja; otomatis dilewati pada **Mode Tamu**).
   - Mendukung 3 mode akun opsional (**Google OAuth 2.0 OIDC** via JWKS RS256, **Email/Kata Sandi** PBKDF2-SHA256, atau **Mode Tamu** langsung) untuk menyinkronkan lokasi tersimpan & tas siaga.

---

## 4. Atribusi & Keterbukaan Mode Data

- Setiap respons API menyertakan field `source`, `updatedAt`, `stale`, `mode`, dan `disclaimer`.
- Apabila aplikasi berjalan pada jaringan lokal yang mengalami *TCP timeout* ke `vsi.esdm.go.id` (seperti kendala sejumlah peserta di Klinik MAGMA), sistem dalam `DATA_MODE=auto` tidak membiarkan aplikasi macet: gateway mencatat diagnostik jaringan pada `/api/system/status` dan menampilkan banner amber yang jujur bahwa data yang ditampilkan adalah **data simulasi/fallback**.
- Aturan resmi `DATA_MODE=live` juga tersedia untuk lingkungan produksi cloud agar hanya menyajikan data langsung/cache MAGMA resmi.
- **Deployment Cloudflare Workers + KV (`worker/index.js`, `worker/magmaKvGateway.js`):** Selain backend Node.js/Express (`server/`), GEMA-SIAGA tersedia langsung melalui HTTPS pada https://gema-siaga.panjiaji90.workers.dev/ dengan token dan cache respons disimpan di Cloudflare KV (`MAGMA_KV`) serta dapat dibangun ulang lewat `npm run build:cf`.
