import { el } from './dom.js';

const TOUR_STEPS = [
  {
    title: '1. Arsitektur Gateway API MAGMA yang Aman',
    view: 'compliance',
    summary:
      'Semua autentikasi dan pemanggilan API MAGMA berjalan di sisi server. Secret key disimpan di environment variable, token disimpan untuk dipakai ulang (maksimal login 1x/jam sesuai aturan), dan respons di-cache minimal 60 detik.',
    highlight: 'Lihat tab Status & Kepatuhan untuk memantau sisa cooldown login, anggaran 40 req/menit, serta status cache.',
  },
  {
    title: '2. Pemisahan Tegas Data Resmi PVMBG dan Model Pendamping',
    view: 'map',
    summary:
      'Kajian gempa bumi, deskripsi, dan rekomendasi dari MAGMA Indonesia ditampilkan apa adanya di panel Kajian Resmi. GEMA-SIAGA tidak mengubah status resmi atau melakukan prakiraan kejadian masa depan.',
    highlight: 'Periksa sumber "MAGMA Indonesia, PVMBG", waktu pembaruan, serta disclaimer non-resmi pada bilah atas dan bawah.',
  },
  {
    title: '3. Analisis Atenuasi Guncangan & Kerentanan Bangunan',
    view: 'map',
    summary:
      'Untuk mendukung kesiapsiagaan masyarakat, model estimasi pendamping menghitung perkiraan PGA (%g) dan intensitas MMI pada radius 0–250 km serta profil kerentanan tiga tipologi bangunan Indonesia.',
    highlight: 'Pilih kejadian gempa atau Skenario Latihan Historis di tab Daftar & Simulasi untuk melihat lingkar MMI dan kurva SVG berubah.',
  },
  {
    title: '4. Cek Zona Resmi PVMBG & Navigasi Evakuasi Tsunami',
    view: 'map',
    summary:
      'Melalui tab Lokasi & Evakuasi (atau klik langsung di peta), sistem memanggil endpoint publik /geohazard/my-location untuk zonasi resmi lalu menghitung rute jalan kaki ke Tempat Evakuasi Sementara (TES) terdekat.',
    highlight: 'Sistem menampilkan estimasi waktu tempuh dewasa vs lansia serta evaluasi standar kesiapsiagaan 20-20-20.',
  },
  {
    title: '5. Integrasi Lapisan Peta Resmi WMS PVMBG & Multi-Bencana',
    view: 'multihazard',
    summary:
      'Selain gempa & tsunami, GEMA-SIAGA mengintegrasikan status tingkat aktivitas gunung api (Level I–IV), laporan letusan (VEN), VONA, tanggapan gerakan tanah per provinsi, siaran pers, dan umpan CAP Atom publik.',
    highlight: 'Pada peta utama, klik tombol Layer WMS untuk menumpangkan layer KRB Gempa, KRB Tsunami, KRB Gunung Api, dan ZKGT.',
  },
  {
    title: '6. Mode Tutorial, Panduan Darurat, dan Kesiapan Audit',
    view: 'evacuation',
    summary:
      'Tersedia halaman Panduan Evakuasi dengan checklist Tas Siaga Bencana yang tersimpan lokal, tombol cepat panggilan darurat 112/115/117, serta dokumentasi komponen open-source dan hasil npm audit.',
    highlight: 'Aplikasi siap didemonstrasikan secara daring maupun luring (fallback simulasi transparan saat jaringan tidak menjangkau vsi.esdm.go.id).',
  },
];

export function initTourDialog({ onSwitchView }) {
  const dialog = document.getElementById('tour-dialog');
  const counterEl = document.getElementById('tour-step-counter');
  const titleEl = document.getElementById('tour-title');
  const bodyEl = document.getElementById('tour-body');
  const btnPrev = document.getElementById('btn-tour-prev');
  const btnNext = document.getElementById('btn-tour-next');
  const btnAction = document.getElementById('btn-tour-action');
  const btnClose = document.getElementById('btn-close-tour');

  let index = 0;

  const render = () => {
    const step = TOUR_STEPS[index];
    counterEl.textContent = `Langkah ${index + 1} dari ${TOUR_STEPS.length}`;
    titleEl.textContent = step.title;
    bodyEl.replaceChildren(
      el('p', {}, step.summary),
      el('div', { className: 'official-html-box' }, el('strong', {}, 'Sorotan demonstrasi: '), step.highlight)
    );
    btnPrev.disabled = index === 0;
    btnNext.textContent = index === TOUR_STEPS.length - 1 ? 'Selesai' : 'Berikutnya';
  };

  btnPrev.addEventListener('click', () => {
    if (index > 0) {
      index -= 1;
      render();
    }
  });

  btnNext.addEventListener('click', () => {
    if (index < TOUR_STEPS.length - 1) {
      index += 1;
      render();
    } else {
      dialog.close();
    }
  });

  btnAction.addEventListener('click', () => {
    const step = TOUR_STEPS[index];
    if (typeof onSwitchView === 'function') {
      onSwitchView(step.view);
    }
    dialog.close();
  });

  btnClose.addEventListener('click', () => dialog.close());
  dialog.addEventListener('click', (e) => {
    if (e.target === dialog) dialog.close();
  });

  return {
    open() {
      index = 0;
      render();
      dialog.showModal();
    },
  };
}
