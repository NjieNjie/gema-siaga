# Panduan & Materi Demonstrasi Interaktif — GEMA-SIAGA

**Alamat URL Materi Demonstrasi Interaktif (Publik):**
**https://gema-siaga.panjiaji90.workers.dev/demo/**

**Alamat URL Aplikasi Utama (Live Production):**
**https://gema-siaga.panjiaji90.workers.dev/**

Halaman demonstrasi daring `/demo/` memuat panduan interaktif 6 bab disertai tangkapan layar asli, alur cara kerja arsitektur sistem (Edge Gateway + KV Cache + WMS PVMBG + OSRM + Free AI), checklist uji coba langsung bagi dewan juri, dan ringkasan kepatuhan keamanan sesuai **Peraturan MAGMA API Hackathon 2026**.

---

## Ringkasan Alur Demonstrasi 6 Bab (~2 Menit)

1. **Beranda Portal, Buletin Poster & Cari 45 Wilayah Pesisir (`Dashboard`)**
   - Slider otomatis berisi 5 buletin & poster edukasi bergaya ESDM (dapat diklik untuk memperbesar poster penuh), 4 tombol **Layanan** utama, dan pencarian interaktif **45 pantai/pesisir** di 5 kepulauan Indonesia (**Sumatera, Jawa, Bali & Nusra, Sulawesi, Maluku & Papua**).

2. **Peta Satelit Multi-Bencana & Kontrol Pojok Kanan Atas (`Peta & Dampak`)**
   - Default peta citra satelit (*World Imagery*) dengan opsi **Peta Jalan**, kontrol ukuran peta (**Default**, **Bioskop**, **Layar Penuh**) di pojok kanan atas, **Filter & Lapisan** dengan ikon seragam (**69 gunung api Level I–IV**, **gempa bumi**, **gerakan tanah**, serta layer WMS resmi PVMBG), dan inspektor visual kanan yang menjaga posisi **Grafik Kekuatan Guncangan** serta **Risiko Jenis Bangunan** saat tab **Daftar** dibuka.

3. **Cek Keamanan Wilayah & Navigasi Evakuasi Tsunami 20-20-20 (`Lokasi`)**
   - Klik tombol **Cek Lokasi** di peta, pilih salah satu dari 45 wilayah pesisir, atau pakai GPS untuk menampilkan kartu status **Wilayah** (*Tsunami, Gempa, Longsor, Gunung Api*), perkiraan guncangan setempat, dan jalur jalan kaki OSRM ke titik aman ≥20 mdpl lengkap dengan tombol **Buka Rute di Google Maps**.

4. **Dashboard Analitik Interaktif (`Info Multi-Bencana`)**
   - Dilengkapi **Analisis Frekuensi & Magnitudo Gempa Bumi** (filter langsung *Semua*, *M ≥ 5.0*, *Dangkal ≤60 km*, hover/klik tanggal menuju peta), **Distribusi Kedalaman & Kekuatan Gempa**, **Proporsi Gunung Api & Sebaran Longsor per Provinsi**, serta feed berita resmi PVMBG.

5. **Asisten AI Cerdas (`Tanya Asisten`)**
   - Didukung OpenRouter `:free` & Cloudflare Workers AI dengan klarifikasi topik di luar kapabilitas dan template cek lokasi (mis. *"Aku ada di Padang, apakah aku aman?"*) yang memberikan kepastian aman atau opsi titik evakuasi dini, sekaligus mematuhi larangan prakiraan gempa.

6. **Arsitektur Edge Aman & Pengujian**
   - Seluruh kredensial API MAGMA & kunci rahasia terlindungi 100% di Cloudflare Workers / Node server (`App ID` + `Secret Key` tidak pernah dikirim ke browser), token di-cache dengan jeda login 1×/jam, sanitasi HTML, proteksi CSRF/XSS/SSRF/DoS (`35/35` unit test lulus, `npm audit` `0 vulnerabilities`), serta dukungan Google OIDC, akun Email PBKDF2-SHA256, dan Mode Tamu.
