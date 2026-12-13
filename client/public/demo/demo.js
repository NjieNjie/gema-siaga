const CHAPTERS = [
  {
    id: 'dashboard',
    shortLabel: '1. Beranda & Pesisir',
    kicker: 'Bab 1 dari 6 · Portal Beranda',
    title: 'Beranda Terpadu, Buletin Edukasi & Cari 45 Wilayah Pesisir',
    image: '/demo/shot-dashboard.jpg',
    whatShown:
      'Halaman utama bergaya portal bersih (kuning-hitam-putih KESDM) berisi slider poster edukasi otomatis, 4 menu Layanan utama, dan daftar pencari cepat 45 pantai/pesisir di seluruh Indonesia.',
    howToOperate: [
      'Klik langsung poster mana saja untuk membuka tampilan gambar penuh beserta ringkasan poin keselamatan.',
      'Gunakan kolom pencarian "Cari pantai, kota, atau provinsi..." atau filter kepulauan (Sumatera, Jawa, Bali & Nusra, Sulawesi, Maluku & Papua).',
      'Klik nama pantai untuk langsung menghitung status zona bahaya dan jalur aman terdekat.',
    ],
    techNote:
      'Poster 16:9 dioptimalkan secara lokal; pencarian pesisir menggunakan daftar kurasi 45 wilayah pantai Nusantara di impactEngine.js.',
  },
  {
    id: 'map',
    shortLabel: '2. Peta Multi-Bencana',
    kicker: 'Bab 2 dari 6 · Peta Interaktif Satelit',
    title: 'Peta Satelit Real-Time, 69 Gunung Api & Layer Resmi PVMBG',
    image: '/demo/shot-map.jpg',
    whatShown:
      'Peta interaktif default citra satelit yang menyatukan titik gempa bumi, radius perkiraan getaran radial, 69 gunung api aktif (Level I–IV), dan laporan gerakan tanah.',
    howToOperate: [
      'Pilih ukuran tampilan peta di pojok kanan atas: Default, Bioskop, atau Layar Penuh.',
      'Buka "Filter & Lapisan" untuk berganti peta dasar (Satelit / Peta Jalan), mencentang kategori bencana, atau menyalakan overlay WMS resmi PVMBG.',
      'Klik tab "Daftar" di panel kanan untuk memilih gempa terkini atau simulasi sejarah; grafik di bawah peta tetap berada di posisinya.',
    ],
    techNote:
      'Leaflet.js terhubung ke server-side WMS whitelist proxy (/api/wms) & endpoint resmi MAGMA API v2 tanpa mengirim kredensial ke browser.',
  },
  {
    id: 'evacuation',
    shortLabel: '3. Rute Evakuasi',
    kicker: 'Bab 3 dari 6 · Navigasi Selamat 20-20-20',
    title: 'Cek Keamanan Wilayah & Rute Jalan Kaki ke Tempat Tinggi',
    image: '/demo/shot-evac.jpg',
    whatShown:
      'Hasil pemeriksaan koordinat daratan yang menampilkan ringkasan bahaya "Wilayah" (Tsunami, Gempa, Longsor, Gunung Api), estimasi waktu jalan kaki, serta garis rute kuning menuju titik aman ≥20 mdpl.',
    howToOperate: [
      'Tekan tombol kuning "Cek Lokasi" di kiri bawah peta lalu klik titik daratan mana saja, atau gunakan tombol GPS / tab "Lokasi".',
      'Periksa status "Aman < 20 mnt" untuk aturan evakuasi tsunami 20-20-20 (waktu tempuh dewasa & kelompok rentan).',
      'Tekan "Buka Rute di Google Maps" untuk memulai navigasi jalan kaki langsung di ponsel.',
    ],
    techNote:
      'Routing pejalan kaki ditenagai OSRM Foot Routing dengan fallback koridor jalan pesisir aman dan proteksi koordinat perairan.',
  },
  {
    id: 'multihazard',
    shortLabel: '4. Analitik Data',
    kicker: 'Bab 4 dari 6 · Info Multi-Bencana',
    title: 'Dashboard Analitik Frekuensi Gempa, Kedalaman & Sebaran Bencana',
    image: '/demo/shot-multihazard.jpg',
    whatShown:
      'Halaman khusus Info Multi-Bencana yang melengkapi status gunung api dengan grafik batang frekuensi gempa per tanggal, distribusi kedalaman/magnitudo, donat gunung api, dan peringkat provinsi gerakan tanah.',
    howToOperate: [
      'Klik filter "Semua", "M ≥ 5.0", atau "Dangkal (≤60 km)" untuk memperbarui grafik frekuensi gempa seketika.',
      'Arahkan atau klik batang tanggal untuk melihat lokasi puncak guncangan dan melompat ke titiknya di peta.',
      'Klik kartu level gunung api atau batang provinsi untuk menyaring daftar di bagian bawah, serta klik berita PVMBG untuk membaca detail lengkap.',
    ],
    techNote:
      'Dibangun memakai SVG murni tanpa pustaka grafik eksternal berat sehingga ringan dan bebas overflow di layar ponsel 390px.',
  },
  {
    id: 'chatbot',
    shortLabel: '5. Asisten AI',
    kicker: 'Bab 5 dari 6 · Tanya Asisten GEMA-SIAGA',
    title: 'Asisten AI Cerdas untuk Cek Kota & Penjelasan Awam',
    image: '/demo/shot-chatbot.jpg',
    whatShown:
      'Widget chat mengambang di pojok kanan bawah yang menjawab pertanyaan masyarakat dengan bahasa sederhana berbasis data MAGMA terkini, sekaligus menolak meramal gempa atau menjawab topik di luar kebencanaan.',
    howToOperate: [
      'Klik tombol "Tanya Asisten" lalu pilih contoh cepat seperti "Aku ada di Padang, apakah aku aman?".',
      'Jika lokasi aman, asisten memberi kepastian singkat; jika di pesisir aktif atau dekat gunung Siaga/Awas, asisten memberi opsi titik evakuasi & langkah dini.',
      'Coba tanyakan topik di luar bencana (misal resep makanan): asisten akan mengklarifikasi batas kemampuannya secara jelas.',
    ],
    techNote:
      'Menggunakan OpenRouter :free & Cloudflare Workers AI dengan fallback deterministik berbasis lokasi serta proteksi rate-limiter 429 anti-brute-force.',
  },
  {
    id: 'security',
    shortLabel: '6. Arsitektur & Keamanan',
    kicker: 'Bab 6 dari 6 · Kepatuhan Hackathon 2026',
    title: 'Edge Gateway Aman, OAuth Opsional & Verifikasi Pentest',
    image: '/posters/poster-multibencana.jpg',
    whatShown:
      'Seluruh kredensial API MAGMA, login Google OIDC (JWKS RS256), sesi PBKDF2-SHA256, sanitasi HTML PVMBG, dan Content Security Policy berjalan aman di Cloudflare Workers Edge Gateway.',
    howToOperate: [
      'Klik tombol "Masuk" di kanan atas untuk mencoba login Google, email, atau langsung Mode Tamu tanpa hambatan.',
      'Akun yang masuk menerima panduan tur spotlight otomatis (dapat dilewati atau dimatikan permanen per pengguna).',
      'Kode sumber, arsitektur, dan suite 35 unit test tersedia terbuka pada repositori GitHub resmi tim.',
    ],
    techNote:
      'Tervalidasi dengan 35/35 unit test (termasuk suite OWASP CSRF, XSS, SSRF, DoS, Path Traversal), npm audit 0 vulnerabilities, dan deploy Edge KV.',
  },
];

const JUDGE_STEPS = [
  { id: 'j1', text: 'Buka Dashboard, klik salah satu poster edukasi untuk melihat pratinjau penuh, dan cari kota pantai pada kolom "Cari pantai".' },
  { id: 'j2', text: 'Buka "Peta & Dampak", uji tombol resolusi Default -> Bioskop -> Layar Penuh di pojok kanan atas peta.' },
  { id: 'j3', text: 'Buka "Filter & Lapisan", ubah peta dasar Satelit <-> Peta Jalan, dan nyalakan salah satu layer resmi PVMBG.' },
  { id: 'j4', text: 'Pilih tab "Lokasi", klik salah satu pantai untuk memunculkan ringkasan "Wilayah" dan rute evakuasi jalan kaki.' },
  { id: 'j5', text: 'Buka "Info Multi-Bencana", uji filter grafik "M ≥ 5.0" / "Dangkal (≤60 km)" serta klik berita PVMBG berfoto.' },
  { id: 'j6', text: 'Buka "Tanya Asisten" di kanan bawah, coba "Aku ada di Padang, apakah aku aman?" serta satu pertanyaan di luar bencana.' },
];

function el(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v === undefined || v === null || v === false) continue;
    if (k === 'className') node.className = String(v);
    else if (k.startsWith('on') && typeof v === 'function') node.addEventListener(k.slice(2).toLowerCase(), v);
    else if (v === true) node.setAttribute(k, '');
    else node.setAttribute(k, String(v));
  }
  for (const child of children.flat()) {
    if (child === undefined || child === null || child === false) continue;
    node.appendChild(child instanceof Node ? child : document.createTextNode(String(child)));
  }
  return node;
}

let activeIdx = 0;
let autoPlay = false;
let autoTimer = null;
const INTERVAL_MS = 6500;
const checkedJudge = new Set(JSON.parse(localStorage.getItem('gema_demo_judge_checks') || '[]'));

const pillsHost = document.getElementById('chapter-pills');
const detailHost = document.getElementById('chapter-detail');
const shotImg = document.getElementById('chapter-img');
const autoFill = document.getElementById('autoplay-fill');
const autoBtn = document.getElementById('btn-autoplay');
const zoomDialog = document.getElementById('zoom-dialog');
const zoomImg = document.getElementById('zoom-img');
const zoomTitle = document.getElementById('zoom-title');

function restartBar() {
  if (!autoFill) return;
  autoFill.style.transition = 'none';
  autoFill.style.transform = 'scaleX(0)';
  void autoFill.offsetWidth;
  if (autoPlay) {
    autoFill.style.transition = `transform ${INTERVAL_MS}ms linear`;
    autoFill.style.transform = 'scaleX(1)';
  }
}

function renderChapter(idx) {
  activeIdx = ((idx % CHAPTERS.length) + CHAPTERS.length) % CHAPTERS.length;
  const ch = CHAPTERS[activeIdx];

  if (shotImg) {
    shotImg.src = ch.image;
    shotImg.alt = ch.title;
  }

  if (pillsHost) {
    pillsHost.replaceChildren(
      ...CHAPTERS.map((item, i) =>
        el(
          'button',
          {
            type: 'button',
            role: 'tab',
            className: `chapter-pill${i === activeIdx ? ' is-active' : ''}`,
            'aria-selected': String(i === activeIdx),
            onclick: () => {
              renderChapter(i);
              if (autoPlay) startAutoTimer();
            },
          },
          item.shortLabel
        )
      )
    );
  }

  if (detailHost) {
    detailHost.replaceChildren(
      el('span', { className: 'chapter-kicker' }, ch.kicker),
      el('h3', {}, ch.title),
      el('div', { className: 'chapter-box' }, el('strong', {}, 'Apa yang Ditampilkan'), el('p', {}, ch.whatShown)),
      el(
        'div',
        { className: 'chapter-box' },
        el('strong', {}, 'Cara Operasi Pengguna'),
        el('ul', {}, ...ch.howToOperate.map((step) => el('li', {}, step)))
      ),
      el('div', { className: 'chapter-box' }, el('strong', {}, 'Data & Teknologi'), el('p', {}, ch.techNote)),
      el('a', { className: 'btn-primary btn-sm', href: '/' }, 'Coba Langsung di Aplikasi →')
    );
  }

  restartBar();
}

function stopAutoTimer() {
  if (autoTimer) {
    clearInterval(autoTimer);
    autoTimer = null;
  }
  if (autoFill) {
    autoFill.style.transition = 'none';
    autoFill.style.transform = 'scaleX(0)';
  }
}

function startAutoTimer() {
  stopAutoTimer();
  autoTimer = setInterval(() => {
    renderChapter(activeIdx + 1);
  }, INTERVAL_MS);
  restartBar();
}

document.getElementById('btn-prev-chapter')?.addEventListener('click', () => {
  renderChapter(activeIdx - 1);
  if (autoPlay) startAutoTimer();
});

document.getElementById('btn-next-chapter')?.addEventListener('click', () => {
  renderChapter(activeIdx + 1);
  if (autoPlay) startAutoTimer();
});

autoBtn?.addEventListener('click', () => {
  autoPlay = !autoPlay;
  autoBtn.setAttribute('aria-pressed', String(autoPlay));
  autoBtn.textContent = autoPlay ? 'Hentikan Putar' : 'Putar Otomatis';
  if (autoPlay) startAutoTimer();
  else stopAutoTimer();
});

document.addEventListener('keydown', (e) => {
  if (zoomDialog?.open) return;
  if (e.key === 'ArrowLeft') renderChapter(activeIdx - 1);
  if (e.key === 'ArrowRight') renderChapter(activeIdx + 1);
});

document.getElementById('btn-zoom-shot')?.addEventListener('click', () => {
  const ch = CHAPTERS[activeIdx];
  if (!zoomDialog || !zoomImg) return;
  zoomImg.src = ch.image;
  zoomImg.alt = ch.title;
  if (zoomTitle) zoomTitle.textContent = ch.title;
  zoomDialog.showModal();
});

document.getElementById('btn-close-zoom')?.addEventListener('click', () => zoomDialog?.close());
zoomDialog?.addEventListener('click', (e) => {
  if (e.target === zoomDialog) zoomDialog.close();
});

for (const tabBtn of document.querySelectorAll('.explore-tab[data-explore]')) {
  tabBtn.addEventListener('click', () => {
    const target = tabBtn.dataset.explore;
    for (const b of document.querySelectorAll('.explore-tab[data-explore]')) {
      const on = b === tabBtn;
      b.classList.toggle('is-active', on);
      b.setAttribute('aria-selected', String(on));
    }
    for (const pane of document.querySelectorAll('.explore-pane')) {
      pane.hidden = pane.id !== `pane-${target}`;
    }
  });
}

function renderJudgeChecklist() {
  const host = document.getElementById('judge-list');
  const badge = document.getElementById('judge-progress');
  if (!host) return;
  host.replaceChildren(
    ...JUDGE_STEPS.map((item) => {
      const done = checkedJudge.has(item.id);
      const cb = el('input', {
        type: 'checkbox',
        checked: done,
        onchange: (e) => {
          if (e.target.checked) checkedJudge.add(item.id);
          else checkedJudge.delete(item.id);
          localStorage.setItem('gema_demo_judge_checks', JSON.stringify([...checkedJudge]));
          renderJudgeChecklist();
        },
      });
      return el('label', { className: `judge-item${done ? ' is-done' : ''}` }, cb, el('span', {}, item.text));
    })
  );
  if (badge) {
    badge.textContent = `${checkedJudge.size} / ${JUDGE_STEPS.length} langkah dicoba`;
  }
}

document.getElementById('btn-reset-checklist')?.addEventListener('click', () => {
  checkedJudge.clear();
  localStorage.removeItem('gema_demo_judge_checks');
  renderJudgeChecklist();
});

renderChapter(0);
renderJudgeChecklist();
