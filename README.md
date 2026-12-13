# GEMA-SIAGA — Sistem Cerdas Analisis Dampak Gempa dan Navigasi Evakuasi Tsunami Berbasis Data MAGMA

**Tim:** `last game` · **Kompetisi:** MAGMA API Hackathon 2026 (PVMBG – Badan Geologi, Kementerian ESDM)  
**Aplikasi Live (HTTPS):** https://gema-siaga.panjiaji90.workers.dev/  
**Repositori GitHub:** https://github.com/NjieNjie/gema-siaga

> **Atribusi & Penafian Wajib:**  
> Sumber data kebencanaan resmi berasal dari **MAGMA Indonesia, PVMBG**. **Aplikasi ini bukan kanal peringatan resmi PVMBG.** Seluruh hasil perhitungan atenuasi guncangan (PGA/MMI), estimasi kerentanan tipologi bangunan, dan rute evakuasi tsunami merupakan **Model Estimasi Pendamping (Turunan)** untuk mendukung kesiapsiagaan masyarakat serta tidak mengubah atau menafsirkan ulang status resmi PVMBG maupun melakukan prakiraan bencana di masa depan.

---

## Peta Dokumen Pengumpulan (Petunjuk untuk Dewan Juri)

Seluruh bahan wajib pengumpulan sesuai **Bagian 6 Peraturan MAGMA API Hackathon 2026** tersedia di repositori ini:

| Kebutuhan Pengumpulan | Lokasi Berkas |
| :--- | :--- |
| **Dokumentasi Singkat & Teknis Aplikasi** | [`docs/DOKUMENTASI_APLIKASI.md`](docs/DOKUMENTASI_APLIKASI.md) |
| **Daftar Komponen, Versi, Sumber, & Lisensi Open-Source (Bab 10)** | [`docs/COMPONENTS_AND_LICENSES.md`](docs/COMPONENTS_AND_LICENSES.md) |
| **Hasil Pemindaian Kerentanan (`npm audit`) & Postur Keamanan (Bab 7)** | [`docs/SECURITY_AUDIT.md`](docs/SECURITY_AUDIT.md) |
| **Panduan Demonstrasi & Skrip Video 2 Menit (Bab 6.4)** | [`docs/DEMO_GUIDE.md`](docs/DEMO_GUIDE.md) |
| **Tutorial Interaktif di Dalam Aplikasi** | Tombol **Tutorial interaktif** di bilah navigasi kiri aplikasi web |
| **Konfigurasi Contoh Lingkungan** | [`.env.example`](.env.example) |
| **Konfigurasi Deployment Publik (Docker & Render)** | [`Dockerfile`](Dockerfile), [`render.yaml`](render.yaml) |

---

## 1. Permasalahan yang Diselesaikan

1. **Kesenjangan pemahaman data teknis gempa di masyarakat:** Laporan parameter gempa (magnitudo, kedalaman, koordinat) sering kali sulit langsung diterjemahkan oleh warga pesisir menjadi perkiraan dampak guncangan lokal atau keputusan evakuasi mandiri.
2. **Kendala akses API peserta (Rate Limit 1x Login/Jam & WAF):** Dalam penggunaan API MAGMA di lingkungan server atau serverless, panggilan login berulang dan ketiadaan cache menyebabkan token terblokir `HTTP 429` maupun penolakan WAF (`Request Rejected`).
3. **Kepatuhan atribusi & larangan prakiraan:** Aplikasi kebencanaan harus menampilkan status resmi PVMBG apa adanya, tanpa memprakirakan kejadian mendatang, dan memisahkan secara tegas antara informasi resmi dengan model pendamping.

---

## 2. Fitur Utama & Cara Kerja

- **Gateway API MAGMA Tahan Gangguan (`server/magmaClient.js`):**
  - Autentikasi dan seluruh pemanggilan endpoint terlindungi `/api/v2/*` berjalan **100% di sisi server**.
  - Menyimpan Bearer token di memori dan disk (`.cache/magma-token.json`, izin `0600`) serta mendukung `MAGMA_ACCESS_TOKEN` untuk deployment stateless.
  - Menerapkan **penjaga cooldown login 1 jam** dan membaca header `Retry-After` pada respons `429`.
  - Mendeteksi respons HTML F5 WAF (`Request Rejected`) dan mengekstrak *Support ID* tanpa membuat aplikasi crash.
  - Menyimpan cache respons di memori dan disk (TTL 60–180 detik, anggaran keluar maks 40 req/menit < batas 60 req/menit) dengan strategi *stale-while-revalidate* serta fallback simulasi transparan apabila jaringan tidak menjangkau `vsi.esdm.go.id`.
- **Peta Interaktif & Integrasi 7 Layer Resmi WMS PVMBG:**
  - Menampilkan peta Indonesia dengan overlay resmi `pmbgi:krb_gempa_bumi_indonesia`, `pmbgi:krb_tsunami_indonesia`, `pmbgi:peta_potensi_tsunami_indonesia`, `pmbgi:KRB_GA_2023_KSP`, `pmbgi:ga_rek`, `pmbgi:zkgt_indonesia`, serta `pmbgi:prakiraan_{tahun}_{bulan}` dan legendanya (`GetLegendGraphic`) melalui proxy tervalidasi whitelist (`/api/wms`).
- **Model Estimasi Pendamping Dampak Gempa (Atenuasi PGA & MMI):**
  - Menghitung perkiraan Peak Ground Acceleration (Fukushima & Tanaka, 1990) dan skala MMI (Wald dkk., 1999) pada jarak 0–350 km dalam bentuk lingkar peta, grafik kurva SVG interaktif, waktu tiba gelombang P/S referensi, serta matriks kerentanan 3 tipologi bangunan Indonesia.
- **Cek Zona Resmi (`my-location`) & Navigasi Evakuasi Tsunami:**
  - Memeriksa koordinat pengguna melalui endpoint publik `/api/public/geohazard/my-location`, lalu menghitung rute jalan kaki ke Titik Evakuasi Sementara (TES) / dataran tinggi terdekat menggunakan layanan terbuka **OSRM** (dengan fallback koridor geodetik offline), dilengkapi estimasi waktu tempuh dewasa vs lansia serta evaluasi standar **20-20-20**.
- **Dashboard Portal Terpadu (Terinspirasi myITS Portal) & Pop-up Panduan Selamat:**
  - Laman awal berisi ringkasan langsung kejadian terbaru, 4 kartu status cepat, dan menu peluncur visual layanan (`Peta & Zona Rawan`, `Cek Lokasi & Rute Aman`, `Info Gunung Api & Longsor`, `Panduan Selamat & Tas Siaga`, `Tanya Asisten Bencana`, dan `Pengaturan & Info Data`).
  - **Panduan Selamat** dibuka sebagai jendela pop-up lengkap berisi langkah penyelamatan gempa, aturan 20-20-20, checklist Tas Siaga Bencana, serta tombol darurat (`112`, `115`, `117`).
- **Peta Heatmap Guncangan, Rute Jalan Nyata & Lapisan Berikon:**
  - Zona getaran gempa divisualisasikan sebagai lapisan heatmap radial bertingkat yang ramah awam.
  - Rute evakuasi tidak lagi menggambar garis putus-putus lurus di atas laut maupun bangunan: titik di laut otomatis dideteksi, rute jalan kaki ditampilkan mengikuti jalur jalan serta dilengkapi tombol **Buka Rute di Google Maps**.
  - Lapisan peta resmi PVMBG disajikan lewat kartu berikon warna tematik (`Rawan Gempa`, `Rawan Tsunami`, `Potensi Tsunami`, `Rawan Gunung Api`, `Batas Aman Gunung`, `Rawan Longsor`) tanpa kode teknis `pmbgi:...`.
- **Asisten Chat Bencana Interaktif (`free-llm-api-resources` + Cloudflare Workers AI):**
  - Widget chatbot mengambang di pojok kanan bawah (`server/chatAssistant.js`, `client/src/chatWidget.js`) dengan integrasi **Cloudflare Workers AI** (`env.AI`), dukungan API LLM gratis kompatibel OpenAI (Groq/OpenRouter), serta responder berbasis data langsung MAGMA Indonesia yang tetap mematuhi larangan prakiraan gempa.
- **Antarmuka Login Bersih (Terinspirasi MyEBSCO) & Streaming Topbar Tanpa Gangguan:**
  - Modal masuk/daftar menampilkan formulir terpusat dengan ikon lihat kata sandi, **Google Sign-In**, opsi **Lanjut sebagai Tamu**, serta tombol **Keluar (Kembali ke Mode Tamu)**.
  - Status aliran data (*Data Resmi Aktif*, waktu pembaruan terakhir, dan sinkronisasi manual opsional) dirapikan ke menu **Pengaturan & Info Data** karena aplikasi berjalan dengan pembaruan streaming otomatis.

---

## 3. Pemanfaatan API MAGMA Indonesia v2

| Kelompok Endpoint | Endpoint MAGMA yang Digunakan | Peran di GEMA-SIAGA |
| :--- | :--- | :--- |
| **Authentication** | `POST /data/api/login/stakeholder` | Memperoleh Bearer token sisi server (dibatasi 1x/jam & di-cache) |
| **Gempa Bumi** | `GET /api/v2/earthquake-tsunami`, `.../latest`, `.../:id`, `.../filter` | Sumber data resmi kajian gempa, pencarian wilayah, & tanggal |
| **Gunung Api** | `GET /api/v2/volcano/list/status-date`, `ven/latest`, `vona/latest` | Ringkasan Level I–IV gunung api, letusan terkini, & VONA |
| **Gerakan Tanah & Pers** | `GET /api/v2/ground-movement`, `.../filter`, `area/provinces`, `press-release` | Daftar tanggapan gerakan tanah per provinsi & siaran pers PVMBG |
| **Geospatial (Publik)** | `GET /api/public/geohazard/my-location`, `GET /api/public/geohazard/map-layer/wms` | Pemeriksaan zonasi resmi koordinat pengguna & layer peta/legenda WMS |
| **CAP (Publik)** | `GET /api/public/cap/feed` | Umpan standar peringatan umum VONA/VEN terbaru |

---

## 4. Teknologi yang Digunakan

- **Backend:** Node.js (`>= 20`), Express `5.3.0`, Compression `1.8.2`
- **Frontend:** Vanilla ES Modules + Vite `6.4.6`, Leaflet `1.9.4`, Lucide `0.511.0`, Source Serif 4, Public Sans & IBM Plex Mono (`@fontsource`, OFL-1.1)
- **Peta & Routing Terbuka:** OpenStreetMap basemaps (ODbL), OSRM pedestrian routing (BSD-2-Clause)
- **Pengujian:** Node.js built-in test runner (`node:test`) — 28 pengujian unit, autentikasi kriptografis Google OIDC/PBKDF2, metrik UX, OWASP Pentest PoC lokal, Worker KV, dan integrasi API

---

## 5. Petunjuk Instalasi & Menjalankan Secara Lokal

### Prasyarat
- Node.js versi 20 atau lebih baru (`npm` terpasang)

### Langkah Menjalankan
```bash
# 1. Masuk ke direktori proyek
cd gema-siaga

# 2. Pasang dependensi
npm install

# 3. Salin konfigurasi contoh dan isi kredensial tim dari panitia
cp .env.example .env
# Edit .env: isi MAGMA_APP_ID dan MAGMA_SECRET_KEY, atur DATA_MODE=auto

# 4. (Opsional) Cek diagnostik koneksi & status cache sebelum menjalankan server
npm run magma:check

# 5. Bangun antarmuka produksi
npm run build

# 6. Jalankan server
npm start
```

Buka browser di `http://localhost:3000/`.

### Perintah Uji & Audit
```bash
# Menjalankan 28 uji otomatis (unit, atenuasi, proteksi gateway, auth OIDC/PBKDF2, UX metrics, OWASP PoC lokal, Worker KV)
npm test

# Membangun bundle Cloudflare Worker & Build Output v1 (`cf deploy --prebuilt`)
npm run build:worker
npm run build:cf

# Memeriksa kerentanan dependensi
npm audit
```

---

## 6. Deployment Daring (HTTPS Publik) & Verifikasi API Langsung

Aplikasi aktif secara publik melalui **Cloudflare Workers + KV** pada:
- **URL Aplikasi:** https://gema-siaga.panjiaji90.workers.dev/

Proyek ini juga mendukung kontainer/server mandiri via [`Dockerfile`](Dockerfile) dan [`render.yaml`](render.yaml) (Render, Railway, atau VPS). Pastikan mengisi `MAGMA_APP_ID` dan `MAGMA_SECRET_KEY` sebagai *Environment Variable / Worker Secret* (jangan pernah menuliskan kredensial ke repositori Git).

### Hasil Verifikasi Konektivitas API MAGMA (13 Desember 2026)
- **Jaringan Tethering Lokal (`npm run magma:check -- --login`):** `UPSTREAM_HTTP 200`, token berhasil diperoleh dalam ~1,2 detik dan disimpan di `.cache/magma-token.json`. Endpoint `/api/earthquakes`, `/api/location/assess`, `/api/multihazard`, `/api/provinces`, `/api/ground-movement`, dan `/api/wms` (`GetLegendGraphic`) mengembalikan data langsung PVMBG (`HTTP 200`, `mode: "live"`, tanpa blokir WAF).
- **Cloudflare Edge Workers (`https://gema-siaga.panjiaji90.workers.dev/`):** Menggunakan token cache di `MAGMA_KV` (`magma:token`) sehingga tidak memanggil `/login/stakeholder` berulang dalam jendela 1 jam. Seluruh endpoint API utama (`/api/earthquakes` 1,43s, `/api/location/assess` 1,13s, `/api/multihazard` 1,26s, `/api/wms?GetLegendGraphic` 0,13s) merespons `HTTP 200` (`mode: "live"`, `lastWafSupportId: null`, zero console/HTTP errors di peramban), sedangkan operasi terlarang `GetCapabilities` ditolak `HTTP 403`.

---

## 7. Pengungkapan Asisten Kecerdasan Artifisial (Bab 9.2)

Pengembangan GEMA-SIAGA dibantu oleh asisten pemrograman AI (**Google Antigravity**) untuk perancangan arsitektur gateway cache API, penulisan modul frontend dan CSS responsif, penyusunan rangkaian pengujian otomatis, serta penyusunan dokumentasi teknis. Seluruh kode sumber, keamanan dependensi, dan kebenaran fungsional telah ditinjau serta diverifikasi oleh tim **last game**.
