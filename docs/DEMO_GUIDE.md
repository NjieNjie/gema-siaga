# Panduan Demonstrasi Aplikasi (2 Menit) — GEMA-SIAGA

Dokumen ini merupakan panduan demonstrasi interaktif dan naskah video singkat sesuai **Peraturan MAGMA API Hackathon 2026 Bagian 6.4**. Aplikasi daring dapat dibuka pada **https://gema-siaga.panjiaji90.workers.dev/**, dan di dalam aplikasi web juga tersedia tombol **Tutorial interaktif** pada bilah navigasi kiri yang memandu dewan juri langkah demi langkah.

---

## Alur Demonstrasi 6 Langkah (Total ~2 Menit)

1. **[0:00–0:20] Pembukaan, Mode Tampilan Peta & Atribusi Resmi (`Peta & Dampak`)**
   - Tunjukkan layar utama GEMA-SIAGA: peta interaktif Indonesia, episenter gempa terpilih, status ramah masyarakat (`Aman` / `Waspada Tsunami`), sumber resmi **MAGMA Indonesia, PVMBG**, waktu pembaruan, dan penafian *"Aplikasi ini bukan kanal peringatan resmi PVMBG"*.
   - Sorot bilah status di kanan atas (`Data Resmi Aktif`, `Data Tersimpan (Cache)`, atau `Mode Latihan / Cadangan`) serta coba pengalih tampilan peta **Default → Bioskop → Layar Penuh**.

2. **[0:20–0:45] Analisis Guncangan & Dampak Bangunan (`Info Gempa` & `Riwayat & Latihan`)**
   - Pilih kejadian gempa terbaru atau buka tab **Riwayat & Latihan** dan pilih **Latihan simulasi kejadian terdahulu** (mis. Mentawai–Padang).
   - Tunjukkan lingkar perkiraan guncangan pada peta, grafik kekuatan getaran menurut jarak (dengan label sehari-hari *Lemah* hingga *Parah* tanpa rumus teknis), dan tabel perkiraan dampak jenis bangunan Indonesia.

3. **[0:45–1:10] Cek Zona Resmi (`my-location`) & Jalur Evakuasi Aman Terdekat (`Cek Lokasi Anda`)**
   - Buka tab **Cek Lokasi Anda**, klik contoh cepat **Pantai Padang** (atau tekan **Cek Titik di Peta**).
   - Tunjukkan hasil status resmi PVMBG (Tsunami, Gempa, Risiko Longsor, Gunung Api), perkiraan getaran lokal, serta rute jalan kaki menuju **TES Shelter Darussalam / Jl. Khatib Sulaiman** lengkap dengan waktu tempuh dewasa vs lansia/anak dan evaluasi standar **20-20-20**.

4. **[1:10–1:30] Lapisan Peta Resmi PVMBG (`Lapisan Peta`)**
   - Klik tombol **Lapisan Peta** di atas peta dan aktifkan `Zona Rawan Tsunami` atau `Zona Rawan Tanah Longsor` untuk menampilkan overlay geospasial PVMBG beserta legendanya.

5. **[1:30–1:45] Info Multi-Bencana & Panduan Selamat**
   - Pindah ke halaman **Info Multi-Bencana** untuk menunjukkan status Level I–IV gunung api Indonesia, laporan VEN/VONA, dan tanggapan gerakan tanah per provinsi.
   - Pindah singkat ke **Panduan Selamat** untuk memperlihatkan protokol 20-20-20, checklist Tas Siaga Bencana, dan tombol darurat `112` / `115` / `117`.

6. **[1:45–2:00] Akun Opsional, Tur Spotlight & Info Data (`Info Data & Keamanan`)**
   - Tunjukkan login **Google OIDC / Email** atau **Mode Tamu** tanpa login agar tidak menghambat kondisi darurat, serta buka **Info Data & Keamanan** untuk membuktikan perlindungan kredensial dan 28 uji otomatis (termasuk uji keamanan OWASP lokal).
