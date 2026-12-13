# Daftar Komponen Perangkat Lunak, Dataset, dan Lisensi

Dokumen ini disusun untuk memenuhi **Peraturan MAGMA API Hackathon 2026 Bagian 6.5 dan Ketentuan Teknis & Keamanan Bagian 10** mengenai keterbukaan komponen perangkat lunak berbasis *open source*.

---

## 1. Dependensi Runtime Aplikasi

Seluruh dependensi runtime menggunakan lisensi *open source* permisif (MIT, BSD-2-Clause, ISC, OFL-1.1) tanpa komponen *proprietary* berbayar.

| Nama Komponen | Versi Terpasang | Jenis | Sumber Resmi | Lisensi | Kegunaan dalam Aplikasi |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `node` (Node.js) | `>= 20.0.0` (diuji pada `v24.3.0`) | Runtime | https://nodejs.org | MIT | Lingkungan eksekusi backend server |
| `express` | `5.3.0` | Framework Backend | https://expressjs.com | MIT | Server HTTP, routing API, middleware keamanan & validasi |
| `compression` | `1.8.2` | Middleware HTTP | https://github.com/expressjs/compression | MIT | Kompresi Gzip/Deflate respons API dan aset statis |
| `leaflet` | `1.9.4` | Library Peta Frontend | https://leafletjs.com | BSD-2-Clause | Peta interaktif, marker episenter, lingkar MMI, & layer WMS PVMBG |
| `lucide` | `0.511.0` | Library Ikon SVG | https://lucide.dev | ISC | Ikon antarmuka vektor seragam (18px, stroke 1.5) |
| `@fontsource/source-serif-4` | `5.3.2` | Paket Tipografi Lokal | https://github.com/fontsource/fontsource | OFL-1.1 | Font serif editorial bergaya buletin geologi USGS/atlas ilmiah |
| `@fontsource/public-sans` | `5.3.1` | Paket Tipografi Lokal | https://github.com/fontsource/fontsource | OFL-1.1 | Font UI aksesibilitas USWDS untuk kontrol, formulir, dan tabel |
| `@fontsource/ibm-plex-mono` | `5.3.2` | Paket Tipografi Lokal | https://github.com/fontsource/fontsource | OFL-1.1 | Font monospasi dengan angka tabular untuk koordinat & metrik gempa |

---

## 2. Dependensi Pembangunan & Pengujian (*Dev Dependencies*)

| Nama Komponen | Versi Terpasang | Sumber Resmi | Lisensi | Kegunaan |
| :--- | :--- | :--- | :--- | :--- |
| `vite` | `6.4.6` | https://vite.dev | MIT | Bundler frontend (hanya saat build/dev, tidak dipakai di runtime produksi) |
| `node:test` & `node:assert` | Bawaan Node.js | https://nodejs.org | MIT | Pengujian otomatis unit, keamanan, dan integrasi API |

---

## 3. Layanan Peta Dasar, Routing, dan Dataset Terbuka

| Layanan / Dataset | Sumber | Lisensi | Keterangan & Alternatif |
| :--- | :--- | :--- | :--- |
| **MAGMA Indonesia API v2 & WMS** | PVMBG – Badan Geologi, ESDM (`https://vsi.esdm.go.id/data`) | Data Resmi Penyelenggara Hackathon | Sumber utama data gempa, gunung api, gerakan tanah, lokasi bahaya, CAP, dan layer WMS |
| **OpenStreetMap Basemaps** | OpenStreetMap contributors (`tile.openstreetmap.org`) | ODbL | Peta dasar interaktif terbuka; dapat ditukar kapan saja ke tile server OSM lokal |
| **OSRM Public Routing Engine** | Project OSRM (`router.project-osrm.org`) | BSD-2-Clause | Menghitung jalur jalan kaki evakuasi tsunami berbasis data OSM; dilengkapi fallback koridor geodetik lokal apabila offline |
| **Referensi Formula Atenuasi** | Fukushima & Tanaka (1990); Wald dkk. (1999) | Publikasi Ilmiah Terbuka | Digunakan khusus untuk estimasi pendamping guncangan lokal (PGA/MMI) |

### Catatan Kepatuhan Runtime Terbuka (Ketentuan Teknis Bagian 10.5)
Untuk demonstrasi daring HTTPS publik di internet bagi dewan juri, aplikasi ini menyediakan adaptor **Cloudflare Workers + Workers KV** (`worker/index.js`, `worker/magmaKvGateway.js`) yang memanggil modul logika terbuka yang sama dengan server Node.js. Sebagai **alternatif *open source* yang siap dijalankan dan dipelihara penuh oleh PVMBG**, proyek ini menyertakan runtime mandiri 100% *open source* berbasis **Node.js + Express + file-cache lokal** (`server/`) lengkap dengan `Dockerfile` tanpa ketergantungan layanan cloud *proprietary* apa pun.

---

## 4. Keterbukaan Penggunaan Asisten Kecerdasan Artifisial (Bagian 9.2)

- **Alat bantu AI yang digunakan:** Google Antigravity (asisten pengembang berbasis AI).
- **Kegunaan:** Membantu perancangan arsitektur *gateway* caching API MAGMA, adaptor Workers KV, penulisan kode backend/frontend v2 (USGS/GeoNet editorial, *anti-slop-design*, evaluasi metrik UX, serta autentikasi Google OIDC/PBKDF2), penulisan 28 kasus uji otomatis termasuk PoC OWASP lokal, dan penyusunan dokumentasi teknis.
- **Pertanggungjawaban:** Seluruh kode sumber, keamanan, kepatuhan lisensi, dan verifikasi hasil akhir diperiksa dan menjadi tanggung jawab penuh tim **last game**.
