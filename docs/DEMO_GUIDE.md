# Panduan Demonstrasi Aplikasi (2 Menit) — GEMA-SIAGA

Dokumen ini merupakan panduan demonstrasi interaktif dan naskah video singkat sesuai **Peraturan MAGMA API Hackathon 2026 Bagian 6.4**. Aplikasi daring dapat dibuka pada **https://gema-siaga.panjiaji90.workers.dev/**, dan di dalam aplikasi web juga tersedia tombol **Tutorial interaktif** pada bilah navigasi kiri yang memandu dewan juri langkah demi langkah.

---

## Alur Demonstrasi 6 Langkah (Total ~2 Menit)

1. **[0:00–0:20] Beranda Portal GEMA-SIAGA (`Dashboard`)**
   - Tunjukkan laman utama bergaya portal cepat (*terinspirasi myITS Portal*): 4 indikator terkini (Gempa Terbaru, Status Tsunami `Aman` / `Waspada`, Gunung Api Siaga/Awas, Kesiapan Tas Siaga), 6 kartu peluncur layanan, serta atribusi wajib **MAGMA Indonesia, PVMBG** dan *"Aplikasi ini bukan kanal peringatan resmi PVMBG"*.

2. **[0:20–0:45] Peta Heatmap Guncangan & Mode Tampilan (`Peta & Dampak`)**
   - Buka **Peta & Dampak**, tunjukkan mode **Default → Bioskop → Layar Penuh** (`Escape`), area heatmap getaran radial yang ramah masyarakat awam, grafik kekuatan getaran (*Lemah* hingga *Parah*), serta tabel perkiraan dampak jenis bangunan tanpa istilah teknis.

3. **[0:45–1:10] Cek Lokasi, Lapisan Peta Berikon & Google Maps (`Cek Lokasi Anda`)**
   - Klik **Lapisan Peta** untuk memperlihatkan pilihan berikon warna bersih (**Rawan Gempa**, **Rawan Tsunami**, **Rawan Longsor**, dll.) lalu aktifkan **Rawan Tsunami**.
   - Buka tab **Cek Lokasi Anda** dan klik **Pantai Padang**: tunjukkan jalur rute jalan kaki nyata menuju **Shelter Darussalam**, tombol **Buka Rute di Google Maps**, serta uji klik titik di laut untuk melihat deteksi otomatis perairan tanpa garis putus-putus palsu.

4. **[1:10–1:30] Asisten Chat Bencana Interaktif (`Tanya Asisten`)**
   - Klik tombol mengambang **Tanya Asisten** di kanan bawah dan pilih salah satu pertanyaan cepat (mis. *"Gempa terbaru hari ini?"* atau *"Prediksi kapan gempa berikutnya?"*) untuk membuktikan jawaban ramah awam berbasis data MAGMA Indonesia (Cloudflare Workers AI / LLM gratis) yang tetap menolak meramal gempa.

5. **[1:30–1:45] Pop-up Panduan Selamat & Info Multi-Bencana**
   - Klik **Panduan Selamat** di menu samping untuk membuka jendela pop-up keselamatan gempa, aturan 20-20-20, checklist Tas Siaga Bencana, dan nomor darurat `112` / `115` / `117`. Buka singkat **Info Multi-Bencana**.

6. **[1:45–2:00] Akun MyEBSCO-Style & Pengaturan Streaming (`Pengaturan & Info Data`)**
   - Klik tombol akun di kanan atas untuk melihat modal login terpusat (Email + ikon lihat sandi, Google Sign-In, Mode Tamu, dan tombol Logout ke Tamu). Buka **Pengaturan & Info Data** untuk melihat status aliran data streaming otomatis PVMBG dan ringkasan keamanan.
