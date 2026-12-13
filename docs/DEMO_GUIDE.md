# Panduan Demonstrasi Aplikasi (2 Menit) — GEMA-SIAGA

Dokumen ini merupakan panduan demonstrasi interaktif dan naskah video singkat sesuai **Peraturan MAGMA API Hackathon 2026 Bagian 6.4**. Aplikasi daring dapat dibuka pada **https://gema-siaga.panjiaji90.workers.dev/**, dan di dalam aplikasi web juga tersedia tombol **Tutorial interaktif** pada bilah navigasi kiri yang memandu dewan juri langkah demi langkah.

---

## Alur Demonstrasi 6 Langkah (Total ~2 Menit)

1. **[0:00–0:20] Pembukaan & Atribusi Resmi (`Peta & Dampak`)**
   - Tunjukkan layar utama GEMA-SIAGA: peta interaktif Indonesia, episenter kajian gempa, sumber resmi **MAGMA Indonesia, PVMBG**, waktu pembaruan, dan penafian *"Aplikasi ini bukan kanal peringatan resmi PVMBG"*.
   - Sorot bilah status di kanan atas (menunjukkan mode `API MAGMA langsung`, `Data cache`, atau `Mode simulasi / fallback` secara transparan).

2. **[0:20–0:45] Analisis Atenuasi & Kerentanan Bangunan (Model Estimasi Pendamping)**
   - Pilih kejadian gempa atau buka tab **Daftar & simulasi** dan pilih **Skenario Latihan Historis: Mentawai–Padang**.
   - Tunjukkan lingkar estimasi intensitas MMI pada peta, grafik kurva atenuasi SVG terhadap jarak 0–350 km, dan tabel estimasi kerentanan tiga tipologi bangunan Indonesia beserta label *"Model Estimasi Pendamping — Bukan Informasi Resmi PVMBG"*.

3. **[0:45–1:10] Cek Zona Resmi (`my-location`) & Rute Evakuasi Tsunami**
   - Buka tab **Lokasi & evakuasi**, klik contoh cepat **Pantai Padang** (atau klik langsung di peta).
   - Tunjukkan hasil zonasi resmi PVMBG (Gempa, Tsunami, Gerakan Tanah, Gunung Api), jarak ke episenter & penanda garis biru pada grafik kurva SVG, serta rute jalan kaki menuju **TES Shelter Darussalam / Masjid Raya Padang** lengkap dengan estimasi waktu tempuh dewasa vs lansia dan status standar **20-20-20**.

4. **[1:10–1:30] Overlay Layer Peta Resmi WMS PVMBG**
   - Klik tombol **Layer WMS** di kanan atas peta dan aktifkan `Kawasan Rawan Bencana Tsunami` atau `Zona Kerentanan Gerakan Tanah` untuk menampilkan overlay geospasial PVMBG beserta legendanya.

5. **[1:30–1:45] Pemantauan Multi-Bencana & Panduan Evakuasi**
   - Pindah ke halaman **Multi-Bencana** untuk menunjukkan status Level I–IV gunung api Indonesia, laporan VEN/VONA, dan tanggapan gerakan tanah per provinsi.
   - Pindah singkat ke **Panduan Evakuasi** untuk memperlihatkan protokol 20-20-20, checklist Tas Siaga Bencana, dan tombol darurat `112` / `115` / `117`.

6. **[1:45–2:00] Evaluasi Metrik UX, Akun & Keamanan (`Evaluasi UX` & `Status & Kepatuhan`)**
   - Buka halaman **Evaluasi UX** untuk memperlihatkan metrik perilaku otomatis (*Completion Rate*, *Time on Task*, *Misclick/Error Rate*, *Drop-off Funnel*, *Feature Usage*) serta kuesioner **SUS, CSAT, NPS, UEQ-S, & SEQ**, lalu klik **Status & Kepatuhan** untuk membuktikan perlindungan kredensial dan 28 uji otomatis (termasuk PoC keamanan OWASP lokal).
