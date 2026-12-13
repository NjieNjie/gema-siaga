import './styles.css';
import {
  Activity,
  AlertTriangle,
  ArrowUpRight,
  BookOpen,
  Building2,
  Check,
  ChevronRight,
  Clock,
  Columns2,
  Compass,
  ExternalLink,
  Flame,
  Gauge,
  Home,
  Layers,
  LayoutGrid,
  LocateFixed,
  Map as MapIcon,
  MapPin,
  Maximize2,
  Menu,
  Minimize2,
  Moon,
  Mountain,
  Navigation,
  RectangleHorizontal,
  Search,
  Shield,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Sun,
  User,
  UserRound,
  Waves,
  X,
} from 'lucide';
import {
  fetchEarthquakes,
  fetchGroundMovements,
  fetchLocationAssessment,
  fetchMultihazard,
  fetchProvinces,
  fetchScenarios,
  fetchSystemStatus,
} from './api.js';
import { renderAttenuationChart } from './attenuationChart.js';
import { renderMultihazardAnalytics } from './analyticsDashboard.js';
import { initAuthController } from './authUi.js';
import { initChatWidget } from './chatWidget.js';
import { createLucideSvg, el, formatTimeDisplay, renderSanitizedHtml } from './dom.js';
import { HazardMapController } from './mapController.js';
import { createPosterCarousel } from './posterCarousel.js';
import { initTourController } from './tour.js';
import { createUxTracker } from './uxMetrics.js';

const ICON_MAP = {
  Activity,
  AlertTriangle,
  ArrowUpRight,
  BookOpen,
  Building2,
  Check,
  ChevronRight,
  Clock,
  Columns2,
  Compass,
  ExternalLink,
  Flame,
  Gauge,
  Home,
  Layers,
  LayoutGrid,
  LocateFixed,
  Map: MapIcon,
  MapPin,
  Maximize2,
  Menu,
  Minimize2,
  Moon,
  Mountain,
  Navigation,
  RectangleHorizontal,
  Search,
  Shield,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Sun,
  User,
  UserRound,
  Waves,
  X,
};

const VIEW_TITLES = {
  dashboard: '',
  map: '',
  multihazard: 'Info Multi-Bencana',
};

const MMI_BANDS = [
  { maxMmi: 2.5, label: 'Lemah', color: '#38bdf8' },
  { maxMmi: 4.0, label: 'Ringan', color: '#22c55e' },
  { maxMmi: 5.0, label: 'Sedang', color: '#eab308' },
  { maxMmi: 6.0, label: 'Kuat', color: '#f97316' },
  { maxMmi: 7.2, label: 'Sangat Kuat', color: '#ef4444' },
  { maxMmi: 10.0, label: 'Parah', color: '#991b1b' },
];

const state = {
  activeView: 'dashboard',
  activeTab: 'official',
  mapMode: 'default',
  preFullscreenMode: 'default',
  sidebarCollapsed: localStorage.getItem('gema_sidebar_collapsed') === '1',
  mobileMenuOpen: false,
  theme: localStorage.getItem('gema_theme') === 'dark' ? 'dark' : 'light',
  earthquakes: [],
  scenarios: [],
  presets: [],
  activeEvent: null,
  activeScenarioId: '',
  attenuation: null,
  locationAssessment: null,
  multihazard: null,
  provincesLoaded: false,
  systemStatus: null,
};

const uxTracker = createUxTracker();

function isMobileViewport() {
  return window.matchMedia('(max-width: 780px)').matches;
}

function applySidebarState() {
  const frame = document.getElementById('app-frame');
  const sidebar = document.getElementById('app-sidebar');
  const backdrop = document.getElementById('sidebar-backdrop');
  const toggleBtn = document.getElementById('btn-sidebar-toggle');
  const mobile = isMobileViewport();

  if (frame) {
    frame.classList.toggle('is-sidebar-collapsed', !mobile && state.sidebarCollapsed);
  }
  if (sidebar) {
    sidebar.classList.toggle('is-mobile-open', mobile && state.mobileMenuOpen);
  }
  if (backdrop) {
    backdrop.hidden = !(mobile && state.mobileMenuOpen);
  }
  if (toggleBtn) {
    const expanded = mobile ? state.mobileMenuOpen : !state.sidebarCollapsed;
    toggleBtn.setAttribute('aria-expanded', String(expanded));
  }
}

function hydrateStaticIcons(root = document) {
  for (const holder of root.querySelectorAll('[data-lucide]')) {
    const name = holder.getAttribute('data-lucide');
    const iconData = ICON_MAP[name];
    if (iconData) {
      holder.replaceChildren(createLucideSvg(iconData, 18));
    }
  }
}

function applyTheme(theme) {
  state.theme = theme === 'dark' ? 'dark' : 'light';
  document.documentElement.setAttribute('data-theme', state.theme);
  localStorage.setItem('gema_theme', state.theme);

  const iconHolder = document.getElementById('theme-icon');
  const labelEl = document.getElementById('theme-label');
  if (iconHolder && labelEl) {
    const iconName = state.theme === 'dark' ? 'Sun' : 'Moon';
    iconHolder.setAttribute('data-lucide', iconName);
    iconHolder.replaceChildren(createLucideSvg(ICON_MAP[iconName], 18));
    labelEl.textContent = state.theme === 'dark' ? 'Mode terang' : 'Mode gelap';
  }
  mapController?.setTheme(state.theme);
}

function updateTopbarStatus({ mode, stale, disclaimer, diagnostic }) {
  const noticeEl = document.getElementById('global-notice');
  if (!noticeEl) return;

  if (mode !== 'live' || stale || diagnostic) {
    const msgParts = [disclaimer];
    if (diagnostic) {
      msgParts.push(`Catatan jaringan: ${diagnostic}`);
    }
    noticeEl.textContent = msgParts.filter(Boolean).join(' · ');
    noticeEl.hidden = false;
  } else {
    noticeEl.hidden = true;
  }
}

function openPosterModal(slide) {
  const dialog = document.getElementById('poster-dialog');
  const badgeEl = document.getElementById('poster-dialog-badge');
  const titleEl = document.getElementById('poster-dialog-title');
  const bodyEl = document.getElementById('poster-dialog-body');
  if (!dialog || !bodyEl || !slide) return;

  if (badgeEl) badgeEl.textContent = slide.badge || 'Buletin GEMA-SIAGA';
  if (titleEl) titleEl.textContent = slide.title || 'Poster Edukasi';

  const img = el('img', {
    src: slide.imageUrl || '/posters/poster-multibencana.jpg',
    alt: slide.title || 'Poster Informasi Kebencanaan',
    className: 'poster-lightbox-img',
  });
  img.addEventListener('error', () => {
    if (slide.fallbackImage && img.src !== new URL(slide.fallbackImage, window.location.origin).href) {
      img.src = slide.fallbackImage;
    }
  });

  const highlightsEl =
    Array.isArray(slide.highlights) && slide.highlights.length > 0
      ? el(
          'div',
          { className: 'poster-highlight-grid' },
          ...slide.highlights.map((item) =>
            el('div', { className: 'poster-highlight-pill' }, createLucideSvg(Check, 14), el('span', {}, item))
          )
        )
      : null;

  const actionsRow = el(
    'div',
    { className: 'poster-lightbox-actions' },
    typeof slide.onModalAction === 'function' && slide.modalActionLabel
      ? el(
          'button',
          {
            type: 'button',
            className: 'btn btn-primary btn-sm',
            onclick: () => {
              dialog.close();
              slide.onModalAction();
            },
          },
          slide.modalActionLabel,
          createLucideSvg(ArrowUpRight, 15)
        )
      : null,
    el(
      'button',
      {
        type: 'button',
        className: 'btn btn-secondary btn-sm',
        onclick: () => dialog.close(),
      },
      'Tutup'
    )
  );

  bodyEl.replaceChildren(
    ...[
      el('div', { className: 'poster-lightbox-media' }, img),
      slide.subtitle ? el('p', { className: 'poster-lightbox-caption' }, slide.subtitle) : null,
      highlightsEl,
      actionsRow,
    ].filter(Boolean)
  );

  posterCarousel?.setExternalPause(true);
  dialog.showModal();
}

function renderDashboard() {
  const gridEl = document.getElementById('portal-launcher-grid');
  const quickEl = document.getElementById('dashboard-quick-row');
  if (!gridEl || !quickEl) return;

  const latestEq = state.earthquakes[0] || state.activeEvent;
  const volcanoLevels = state.multihazard?.volcanoStatusDate?.latest || [];
  const highVolcanoCount = volcanoLevels
    .filter((g) => Number(g.level) >= 3)
    .reduce((acc, g) => acc + Number(g.jumlah || 0), 0);

  const latestNewsImg =
    state.multihazard?.latestVen?.foto ||
    state.multihazard?.pressReleases?.[0]?.thumbnail ||
    '/posters/poster-multibencana.jpg';

  const slides = [
    {
      id: 'live-news',
      imageUrl: latestNewsImg,
      fallbackImage: '/posters/poster-multibencana.jpg',
      badge: 'Berita & Pantauan Terkini',
      title: latestEq
        ? `Gempa M ${Number(latestEq.magnitude).toFixed(1)} · ${latestEq.lokasi || latestEq.kota_terdekat || latestEq.judul}`
        : 'Pantauan Gempa & Gunung Api Resmi PVMBG',
      subtitle: latestEq
        ? `Status tsunami: ${latestEq.berpotensi_tsunami ? 'Waspada Tsunami — ikuti arahan resmi' : 'Aman (tidak berpotensi tsunami)'}${volcanoLevels.length ? ` · ${highVolcanoCount} gunung api Siaga/Awas.` : '.'}`
        : 'Data geologi terkini langsung dari MAGMA Indonesia untuk keselamatan masyarakat.',
      highlights: latestEq
        ? [
            `Kekuatan: M ${Number(latestEq.magnitude).toFixed(1)}`,
            `Kedalaman: ${latestEq.kedalaman} km`,
            latestEq.berpotensi_tsunami ? 'Status Tsunami: Waspada' : 'Status Tsunami: Aman',
            `${highVolcanoCount} Gunung Siaga/Awas`,
          ]
        : ['Data resmi MAGMA Indonesia', 'Pemantauan Gunung Api & Gempa Bumi'],
      ctaLabel: 'Lihat Peta & Dampak',
      onCta: () => switchView('map'),
      modalActionLabel: 'Buka Peta & Dampak',
      onModalAction: () => switchView('map'),
      onOpenPoster: (s) => openPosterModal(s),
    },
    {
      id: 'edu-tsunami',
      imageUrl: '/posters/poster-tsunami.jpg',
      badge: 'Edukasi Keselamatan Pesisir',
      title: 'Ingat Aturan Emas 20-20-20 Saat di Pantai',
      subtitle: 'Jika gempa kuat terasa lebih dari 20 detik, segera jauhi pantai dalam 20 menit menuju tempat aman setinggi minimal 20 meter.',
      highlights: [
        '20 Detik · Gempa kuat terasa lama, langsung bergerak',
        '20 Menit · Jauhi pantai lewat rute jalan kaki tercepat',
        '20 Meter · Naik ke dataran tinggi atau gedung beton kokoh',
      ],
      ctaLabel: 'Cek Jalur Aman Saya',
      onCta: () => {
        switchView('map');
        switchTab('location');
      },
      modalActionLabel: 'Cek Jalur Evakuasi Sekarang',
      onModalAction: () => {
        switchView('map');
        switchTab('location');
      },
      onOpenPoster: (s) => openPosterModal(s),
    },
    {
      id: 'edu-gempa',
      imageUrl: '/posters/poster-gempa.jpg',
      badge: 'Panduan Cepat Gempa Bumi',
      title: 'Merunduk, Berlindung, Bertahan',
      subtitle: 'Lindungi kepala di bawah meja kokoh, jauhi kaca dan lift, lalu keluar lewat tangga menuju area terbuka saat getaran berhenti.',
      highlights: [
        'Merunduk & Berlindung · Lindungi kepala di bawah meja kokoh',
        'Jauhi Kaca & Lemari · Hindari benda berat mudah jatuh',
        'Gunakan Tangga Darurat · Jangan pakai lift saat evakuasi',
        'Darurat Nasional · 112 (Terpadu) · 115 (BASARNAS) · 117 (BNPB)',
      ],
      ctaLabel: 'Lihat Poster Penuh',
      onCta: () => openPosterModal(slides[2]),
      modalActionLabel: 'Lihat Peta Gempa Terkini',
      onModalAction: () => switchView('map'),
      onOpenPoster: (s) => openPosterModal(s),
    },
    {
      id: 'edu-tas-siaga',
      imageUrl: '/posters/poster-tas-siaga.jpg',
      badge: 'Kesiapsiagaan Keluarga',
      title: 'Siapkan Tas Siaga Bencana Sebelum Terlambat',
      subtitle: 'Siapkan air minum 3 liter, makanan 3 hari, P3K & masker, senter, peluit, dokumen penting kedap air, dan power bank.',
      highlights: [
        'Air Minum 3L & Makanan Tahan Lama (3 Hari)',
        'Kotak P3K, Obat Pribadi & Masker Debu Vulkanik',
        'Senter LED, Baterai Cadangan, Peluit & Power Bank',
        'Salinan KTP/KK Kedap Air & Uang Tunai Secukupnya',
      ],
      ctaLabel: 'Lihat Poster Penuh',
      onCta: () => openPosterModal(slides[3]),
      modalActionLabel: 'Tanya Asisten Soal Persiapan',
      onModalAction: () => chatWidget?.open(),
      onOpenPoster: (s) => openPosterModal(s),
    },
    {
      id: 'edu-multihazard',
      imageUrl: '/posters/poster-multibencana.jpg',
      badge: 'Portal Info Multi-Bencana',
      title: 'Ikuti Info Gunung Api & Tanah Longsor Indonesia',
      subtitle: 'Baca laporan letusan, berita resmi PVMBG, atau tanya langsung Asisten AI GEMA-SIAGA dengan bahasa sederhana.',
      highlights: [
        'Status Resmi 69 Gunung Api Indonesia',
        'Laporan Letusan & Info Abu Penerbangan',
        'Laporan Tanggapan Gerakan Tanah & Pengumuman PVMBG',
      ],
      ctaLabel: 'Buka Info Multi-Bencana',
      onCta: () => switchView('multihazard'),
      modalActionLabel: 'Buka Info Multi-Bencana',
      onModalAction: () => switchView('multihazard'),
      onOpenPoster: (s) => openPosterModal(s),
    },
  ];

  posterCarousel?.updateSlides(slides);

  const portalApps = [
    {
      title: 'Peta & Zona Rawan',
      desc: 'Lihat sebaran gempa, gunung api, longsor, dan area guncangan.',
      icon: 'Map',
      tone: 'ocean',
      action: () => {
        switchView('map');
        switchTab('official');
      },
    },
    {
      title: 'Cek Lokasi & Rute Aman',
      desc: 'Periksa status wilayah Anda dan rute jalan kaki ke tempat tinggi.',
      icon: 'LocateFixed',
      tone: 'safe',
      action: () => {
        switchView('map');
        switchTab('location');
      },
    },
    {
      title: 'Info Gunung Api & Longsor',
      desc: 'Status gunung api Level I–IV, letusan terbaru, dan laporan longsor.',
      icon: 'Mountain',
      tone: 'warn',
      action: () => switchView('multihazard'),
    },
    {
      title: 'Tanya Asisten Bencana',
      desc: 'Tanya kondisi gempa terkini dan cara penyelamatan diri.',
      icon: 'Compass',
      tone: 'danger',
      action: () => chatWidget?.open(),
    },
  ];

  gridEl.replaceChildren();
  for (const appItem of portalApps) {
    gridEl.appendChild(
      el(
        'button',
        {
          type: 'button',
          className: 'portal-app-card',
          onclick: appItem.action,
        },
        el('span', { className: `portal-app-icon tone-${appItem.tone}` }, createLucideSvg(ICON_MAP[appItem.icon] || LayoutGrid, 22)),
        el('div', { className: 'portal-app-text' }, el('strong', {}, appItem.title), el('span', {}, appItem.desc)),
        el('span', { className: 'portal-app-arrow' }, createLucideSvg(ChevronRight, 18))
      )
    );
  }

  const coastalPickerHost = el('div', { className: 'coastal-picker-box' });
  renderCoastalPicker(coastalPickerHost, state.presets, {
    showIslandTabs: true,
    onSelect: (p) => {
      switchView('map');
      switchTab('location');
      runLocationCheck(p.lat, p.lng);
    },
  });

  const quickCoastalPanel = el(
    'article',
    { className: 'panel' },
    el('div', { className: 'panel-header' }, el('h3', { className: 'panel-title' }, 'Cek Cepat Wilayah Pesisir')),
    coastalPickerHost
  );

  quickEl.replaceChildren(quickCoastalPanel);
}

function renderCoastalPicker(containerEl, presets = [], { showIslandTabs = false, compact = false, onSelect } = {}) {
  if (!containerEl) return;
  let query = '';
  let activeIsland = 'Semua';

  const countPill = el('span', { className: 'mono-badge' }, `${presets.length} pesisir`);
  const searchInput = el('input', {
    type: 'search',
    className: 'coastal-search-input',
    placeholder: 'Cari pantai, kota, atau provinsi...',
    'aria-label': 'Cari wilayah pesisir Indonesia',
    oninput: (e) => {
      query = e.target.value.trim().toLowerCase();
      updateGrid();
    },
  });

  const gridWrap = el('div', { className: compact ? 'coastal-chip-grid is-compact' : 'coastal-chip-grid' });

  const islands = ['Semua', 'Sumatera', 'Jawa', 'Bali & Nusra', 'Sulawesi', 'Maluku & Papua'];
  const islandTabs = showIslandTabs
    ? el(
        'div',
        { className: 'coastal-island-tabs', role: 'group', 'aria-label': 'Filter kepulauan pesisir' },
        ...islands.map((isl) =>
          el(
            'button',
            {
              type: 'button',
              className: `coastal-island-pill${isl === activeIsland ? ' is-active' : ''}`,
              onclick: (e) => {
                activeIsland = isl;
                for (const b of e.currentTarget.parentElement.querySelectorAll('.coastal-island-pill')) {
                  b.classList.toggle('is-active', b === e.currentTarget);
                }
                updateGrid();
              },
            },
            isl
          )
        )
      )
    : null;

  function updateGrid() {
    const filtered = (presets || []).filter((p) => {
      if (showIslandTabs && activeIsland !== 'Semua' && p.island !== activeIsland) return false;
      if (!query) return true;
      const hay = `${p.label || ''} ${p.region || ''} ${p.island || ''}`.toLowerCase();
      return hay.includes(query);
    });

    countPill.textContent = query || activeIsland !== 'Semua' ? `${filtered.length} / ${presets.length}` : `${presets.length} pesisir`;

    if (filtered.length === 0) {
      gridWrap.replaceChildren(el('div', { className: 'empty-box' }, 'Tidak ada wilayah pesisir yang cocok.'));
      return;
    }

    gridWrap.replaceChildren(
      ...filtered.map((p) =>
        el(
          'button',
          {
            type: 'button',
            className: 'preset-btn coastal-chip',
            onclick: () => {
              if (typeof onSelect === 'function') onSelect(p);
            },
          },
          el('strong', { className: 'coastal-chip-name' }, p.label),
          p.region ? el('span', { className: 'coastal-chip-region' }, p.region) : null
        )
      )
    );
  }

  containerEl.replaceChildren(
    ...[
      el(
        'div',
        { className: 'coastal-search-row' },
        el('span', { className: 'coastal-search-icon', 'aria-hidden': 'true' }, createLucideSvg(Search, 15)),
        searchInput,
        countPill
      ),
      islandTabs,
      gridWrap,
    ].filter(Boolean)
  );
  updateGrid();
}

function renderVulnerabilityCards(attenuation) {
  const wrap = document.getElementById('vulnerability-cards');
  if (!wrap) return;
  wrap.replaceChildren();
  const rows = attenuation?.buildingVulnerability || [];
  if (rows.length === 0) {
    wrap.appendChild(el('div', { className: 'empty-box' }, 'Pilih gempa untuk melihat perkiraan risiko bangunan.'));
    return;
  }

  const icons = [Home, Building2, Shield];
  const shortTitles = ['Rumah Bata Biasa', 'Gedung Beton Tahan Gempa', 'Rumah Kayu / Panggung'];

  rows.forEach((item, idx) => {
    const level = item.susceptibility === 'Tinggi' ? 3 : item.susceptibility === 'Sedang' ? 2 : 1;
    const badgeClass = level === 3 ? 'mono-badge badge-danger' : level === 2 ? 'mono-badge badge-warn' : 'mono-badge badge-safe';
    const IconComp = icons[idx] || Building2;
    const shortTip =
      level === 3
        ? 'Cek retakan dinding & kolom'
        : level === 2
          ? 'Periksa bagian sambungan & plafon'
          : 'Relatif aman terhadap guncangan ini';

    wrap.appendChild(
      el(
        'div',
        { className: 'vuln-card' },
        el('span', { className: 'vuln-card-icon' }, createLucideSvg(IconComp, 18)),
        el(
          'div',
          { className: 'vuln-card-copy' },
          el('strong', { className: 'vuln-card-name' }, shortTitles[idx] || item.structureType),
          el('span', { className: 'vuln-card-tip' }, shortTip)
        ),
        el(
          'div',
          { className: 'vuln-card-status' },
          el('span', { className: badgeClass }, item.susceptibility),
          el(
            'div',
            { className: 'vuln-risk-meter', 'aria-hidden': 'true' },
            el('span', { className: level >= 1 ? `is-on tone-${level}` : '' }),
            el('span', { className: level >= 2 ? `is-on tone-${level}` : '' }),
            el('span', { className: level >= 3 ? `is-on tone-${level}` : '' })
          )
        )
      )
    );
  });
}

function buildMmiMeter(mmiNumeric) {
  const num = Number(mmiNumeric || 0);
  const activeIdx = Math.max(0, MMI_BANDS.findIndex((b) => num <= b.maxMmi));
  return el(
    'div',
    { className: 'mmi-meter-wrap' },
    el(
      'div',
      { className: 'mmi-meter' },
      ...MMI_BANDS.map((band, idx) =>
        el('span', {
          className: `mmi-seg${idx === activeIdx ? ' is-current' : idx < activeIdx ? ' is-passed' : ''}`,
          style: `--seg-color: ${band.color};`,
          title: band.label,
        })
      )
    ),
    el(
      'div',
      { className: 'mmi-scale-labels' },
      el('span', {}, 'Lemah'),
      el('strong', {}, MMI_BANDS[activeIdx]?.label || '-'),
      el('span', {}, 'Parah')
    )
  );
}

function renderOfficialInspector(eventData, isScenario = false) {
  const container = document.getElementById('official-event-card');
  if (!container) return;
  container.replaceChildren();

  if (!eventData) {
    container.appendChild(el('div', { className: 'empty-box' }, 'Belum ada data gempa dimuat.'));
    return;
  }

  const mag = Number(eventData.magnitude || 0);
  const depth = Number(eventData.kedalaman || 0);
  const depthLabel = depth <= 60 ? 'Dangkal' : depth <= 300 ? 'Menengah' : 'Dalam';
  const orbTone = mag >= 6.0 ? 'is-danger' : mag >= 5.0 ? 'is-warn' : 'is-normal';

  const heroCard = el(
    'div',
    { className: 'eq-visual-hero' },
    el('div', { className: `mag-orb ${orbTone}` }, el('span', { className: 'mag-orb-prefix' }, 'M'), el('strong', {}, mag.toFixed(1))),
    el(
      'div',
      { className: 'eq-visual-meta' },
      el(
        'div',
        { className: 'eq-visual-badges' },
        el('span', { className: eventData.berpotensi_tsunami ? 'mono-badge badge-danger' : 'mono-badge badge-safe' }, eventData.berpotensi_tsunami ? 'Waspada Tsunami' : 'Aman'),
        el('span', { className: 'mono-badge' }, isScenario ? 'Simulasi' : 'MAGMA')
      ),
      el('h3', { className: 'eq-visual-title' }, eventData.lokasi || eventData.kota_terdekat || eventData.judul),
      el('div', { className: 'eq-visual-time' }, createLucideSvg(Clock, 13), el('span', {}, `${eventData.local_datetime || '-'} ${eventData.time_zone || ''}`))
    )
  );

  let thumbEl = null;
  if (eventData.thumbnail) {
    const img = el('img', {
      src: eventData.thumbnail,
      alt: `Peta guncangan ${eventData.lokasi || 'gempa'}`,
      className: 'eq-thumb-img',
      loading: 'lazy',
    });
    const thumbBtn = el('button', {
      type: 'button',
      className: 'eq-thumb-card',
      title: 'Perbesar peta resmi PVMBG',
      onclick: () =>
        openPosterModal({
          badge: 'Peta Kajian PVMBG',
          title: eventData.judul,
          subtitle: `${eventData.local_datetime || '-'} ${eventData.time_zone || ''}`,
          imageUrl: eventData.thumbnail,
          highlights: [`Magnitudo: M ${mag.toFixed(1)}`, `Kedalaman: ${depth} km`, eventData.berpotensi_tsunami ? 'Waspada Tsunami' : 'Aman Tsunami'],
        }),
    }, img);
    img.addEventListener('error', () => thumbBtn.remove());
    thumbEl = thumbBtn;
  }

  const metricGrid = el(
    'div',
    { className: 'eq-visual-stats' },
    el(
      'div',
      { className: 'metric-box' },
      el('span', { className: 'metric-label' }, 'Kedalaman'),
      el('span', { className: 'metric-value' }, `${depth} km`),
      el('span', { className: 'list-card-meta' }, depthLabel)
    ),
    el(
      'div',
      { className: 'metric-box' },
      el('span', { className: 'metric-label' }, 'Pusat Gempa'),
      el('span', { className: 'metric-value' }, state.attenuation?.epicenterImpact?.label || '-'),
      el('span', { className: 'list-card-meta' }, `${Number(eventData.latitude).toFixed(2)}, ${Number(eventData.longitude).toFixed(2)}`)
    )
  );

  const mmiMeterSection = state.attenuation?.epicenterImpact
    ? el(
        'div',
        { className: 'visual-subblock' },
        el('div', { className: 'visual-subblock-head' }, el('span', {}, 'Skala Getaran Pusat'), el('span', { className: 'meta-mono' }, eventData.intensitas || state.attenuation.epicenterImpact.label)),
        buildMmiMeter(state.attenuation.epicenterImpact.mmiNumeric)
      )
    : null;

  const radiiChips =
    state.attenuation?.radiiKm?.length > 0
      ? el(
          'div',
          { className: 'radius-chip-row' },
          ...state.attenuation.radiiKm.slice(0, 3).map((r) =>
            el('span', { className: 'radius-chip' }, el('i', { style: `background:${r.color || '#f7d117'};` }), `${r.label.replace(/Estimasi MMI [IVX+]+ \(|\)/g, '')} ~${r.radiusKm} km`)
          )
        )
      : null;

  const detailBtn = el(
    'button',
    {
      type: 'button',
      className: 'btn btn-secondary btn-sm full-width-btn',
      onclick: () => openEarthquakeDetailModal(eventData, isScenario),
    },
    el('span', {}, 'Baca Kajian Resmi PVMBG'),
    createLucideSvg(ArrowUpRight, 15)
  );

  container.append(...[heroCard, thumbEl, metricGrid, mmiMeterSection, radiiChips, detailBtn].filter(Boolean));
}

function openEarthquakeDetailModal(eventData, isScenario = false) {
  const dialog = document.getElementById('detail-dialog');
  const badgeEl = document.getElementById('detail-badge');
  const titleEl = document.getElementById('detail-title');
  const bodyEl = document.getElementById('detail-body');
  if (!dialog || !bodyEl) return;

  if (badgeEl) badgeEl.textContent = isScenario ? 'Simulasi Sejarah Gempa' : 'Kajian Resmi PVMBG';
  if (titleEl) titleEl.textContent = eventData.judul || 'Detail Gempa';

  bodyEl.replaceChildren();
  if (eventData.thumbnail) {
    const img = el('img', { src: eventData.thumbnail, alt: eventData.judul, className: 'detail-hero-img', loading: 'lazy' });
    img.addEventListener('error', () => img.remove());
    bodyEl.appendChild(img);
  }

  const descBox = el('div', { className: 'official-html-box' });
  renderSanitizedHtml(descBox, eventData.deskripsiHtml || '<p>Belum ada keterangan tambahan.</p>');
  const recoBox = el('div', { className: 'official-html-box' });
  renderSanitizedHtml(recoBox, eventData.rekomendasiHtml || '<p>Ikuti arahan resmi PVMBG dan BPBD setempat.</p>');

  bodyEl.append(
    el('p', { className: 'meta-mono' }, `${eventData.local_datetime || '-'} ${eventData.time_zone || ''} · M ${Number(eventData.magnitude).toFixed(1)} · Kedalaman ${eventData.kedalaman} km`),
    el('h4', { className: 'section-mini-title', style: 'margin:12px 0 6px;' }, 'Keterangan Kejadian'),
    descBox,
    el('h4', { className: 'section-mini-title', style: 'margin:14px 0 6px;' }, 'Rekomendasi Resmi'),
    recoBox
  );

  if (eventData.url && !isScenario) {
    bodyEl.appendChild(
      el(
        'div',
        { className: 'btn-row', style: 'margin-top:14px;' },
        el(
          'a',
          {
            className: 'btn btn-primary btn-sm',
            href: eventData.url.startsWith('https://vsi.esdm.go.id/data/api/') ? 'https://magma.esdm.go.id/' : eventData.url,
            target: '_blank',
            rel: 'noopener noreferrer',
          },
          createLucideSvg(ExternalLink, 15),
          el('span', {}, 'Buka Portal MAGMA ESDM')
        )
      )
    );
  }
  dialog.showModal();
}

function renderCatalogLists() {
  const eqListEl = document.getElementById('eq-list');
  if (!eqListEl) return;
  eqListEl.replaceChildren();

  if (state.earthquakes.length === 0) {
    eqListEl.appendChild(el('div', { className: 'empty-box' }, 'Tidak ada gempa sesuai pencarian.'));
  } else {
    for (const eq of state.earthquakes) {
      const isSelected = !state.activeScenarioId && state.activeEvent?.id === eq.id;
      const mag = Number(eq.magnitude || 0);
      eqListEl.appendChild(
        el(
          'button',
          {
            type: 'button',
            className: `eq-compact-row${isSelected ? ' is-selected' : ''}`,
            onclick: () => selectEarthquake(eq.id, true),
          },
          el('span', { className: `eq-mag-pill${mag >= 6 ? ' is-high' : mag >= 5 ? ' is-mid' : ''}` }, mag.toFixed(1)),
          el(
            'div',
            { className: 'eq-compact-info' },
            el('strong', {}, eq.lokasi || eq.kota_terdekat || eq.judul),
            el('span', {}, `${eq.kedalaman} km · ${eq.local_datetime || '-'}`)
          ),
          el('span', { className: eq.berpotensi_tsunami ? 'mono-badge badge-danger' : 'mono-badge badge-safe' }, eq.berpotensi_tsunami ? 'Waspada' : 'Aman')
        )
      );
    }
  }

  const scenarioListEl = document.getElementById('scenario-list');
  if (!scenarioListEl) return;
  scenarioListEl.replaceChildren();
  for (const sc of state.scenarios) {
    const isSelected = state.activeScenarioId === sc.id;
    scenarioListEl.appendChild(
      el(
        'button',
        {
          type: 'button',
          className: `eq-compact-row${isSelected ? ' is-selected' : ''}`,
          onclick: () => selectScenario(sc.id),
        },
        el('span', { className: 'eq-mag-pill is-high' }, Number(sc.magnitude).toFixed(1)),
        el(
          'div',
          { className: 'eq-compact-info' },
          el('strong', {}, sc.judul),
          el('span', {}, `${sc.lokasi} · ${sc.kedalaman} km`)
        ),
        el('span', { className: 'mono-badge badge-warn' }, 'Latihan')
      )
    );
  }
}

function renderActiveAnalysis({ forceFly = false } = {}) {
  const badge = document.getElementById('curve-meta-badge');
  if (badge && state.activeEvent) {
    badge.textContent = `M ${Number(state.activeEvent.magnitude).toFixed(1)} · ${state.activeEvent.kedalaman} km`;
  }
  renderOfficialInspector(state.activeEvent, Boolean(state.activeScenarioId));
  renderCatalogLists();
  renderVulnerabilityCards(state.attenuation);
  renderAttenuationChart(
    document.getElementById('attenuation-chart-wrap'),
    state.attenuation,
    state.locationAssessment?.localShaking || null
  );
  mapController.renderEarthquakes(
    state.activeScenarioId ? [state.activeEvent] : state.earthquakes,
    state.activeEvent?.id,
    state.attenuation,
    (id) => {
      if (!state.activeScenarioId) selectEarthquake(id, true);
    },
    { forceFly }
  );
}

function selectEarthquake(id, forceFly = false) {
  const found = state.earthquakes.find((item) => item.id === id);
  if (!found) return;
  state.activeScenarioId = '';
  state.activeEvent = found;
  uxTracker.completeTask('t1_inspect_quake');
  uxTracker.advanceFunnel(2);

  fetchEarthquakes({ selected: id })
    .then((res) => {
      state.attenuation = res.attenuation;
      renderActiveAnalysis({ forceFly });
      if (state.locationAssessment?.coordinates) {
        runLocationCheck(state.locationAssessment.coordinates.lat, state.locationAssessment.coordinates.lng);
      }
    })
    .catch(() => uxTracker.recordError());
}

function selectScenario(id) {
  const found = state.scenarios.find((s) => s.id === id);
  if (!found) return;
  state.activeScenarioId = id;
  state.activeEvent = found;
  state.attenuation = found.attenuation;
  uxTracker.trackFeature('scenarios');
  uxTracker.completeTask('t1_inspect_quake');
  uxTracker.advanceFunnel(2);

  renderActiveAnalysis({ forceFly: true });
  if (found.defaultCheckPoint) {
    switchTab('location');
    runLocationCheck(found.defaultCheckPoint.lat, found.defaultCheckPoint.lng);
  }
}

function simplifyHazardLabel(raw, fallbackSafe = 'Aman') {
  if (!raw) return { text: fallbackSafe, tone: 'safe' };
  const s = String(raw).trim();
  if (/tinggi/i.test(s)) return { text: 'Tinggi', tone: 'danger' };
  if (/menengah|sedang|rawan|waspada/i.test(s)) return { text: 'Rawan', tone: 'warn' };
  if (/rendah|aman/i.test(s)) return { text: 'Rendah', tone: 'safe' };
  return { text: s.length > 24 ? `${s.slice(0, 22)}...` : s, tone: 'warn' };
}

function renderLocationAssessment(data) {
  const out = document.getElementById('location-result');
  if (!out) return;
  out.replaceChildren();
  if (!data) return;

  const { hazard, localShaking, evacuationRoute, isOverWater } = data;

  if (isOverWater) {
    out.append(
      el(
        'div',
        { className: 'result-block' },
        el('div', { className: 'list-card-head' }, el('strong', {}, 'Area Perairan / Laut'), el('span', { className: 'mono-badge' }, 'Laut')),
        el('p', { className: 'panel-subtitle' }, 'Pilih titik di daratan atau garis pantai untuk menghitung jalur evakuasi.')
      )
    );
    return;
  }

  const tsunamiState = hazard?.tsunami
    ? { text: hazard.tsunami.level || hazard.tsunami.unsur || 'Rawan', tone: 'warn' }
    : { text: 'Aman', tone: 'safe' };
  const eqState = simplifyHazardLabel(hazard?.earthquake?.kelas || hazard?.earthquake?.remark || hazard?.earthquake?.namobj, 'Sedang');
  const gmState = simplifyHazardLabel(hazard?.ground_movement?.unsur || hazard?.ground_movement?.zona, 'Rendah');
  const volState = hazard?.volcano ? { text: hazard.volcano.namobj || 'Zona KRB', tone: 'warn' } : { text: 'Aman', tone: 'safe' };

  const hazardTiles = [
    { label: 'Tsunami', icon: Waves, ...tsunamiState },
    { label: 'Gempa', icon: Activity, ...eqState },
    { label: 'Longsor', icon: Mountain, ...gmState },
    { label: 'Gunung Api', icon: Flame, ...volState },
  ];

  const officialCard = el(
    'div',
    { className: 'result-block' },
    el(
      'div',
      { className: 'list-card-head' },
      el('strong', {}, 'Wilayah'),
      el('span', { className: data.mode === 'live' ? 'mono-badge badge-safe' : 'mono-badge' }, data.mode === 'live' ? 'Resmi PVMBG' : 'Simulasi')
    ),
    el('div', { className: 'wilayah-place-line' }, createLucideSvg(MapPin, 14), el('span', {}, `${hazard?.kab_kota || '-'}, ${hazard?.provinsi || '-'}`)),
    el(
      'div',
      { className: 'hazard-mini-grid' },
      ...hazardTiles.map((t) =>
        el(
          'div',
          { className: `hazard-mini-tile tone-${t.tone}` },
          el('div', { className: 'hazard-mini-head' }, createLucideSvg(t.icon, 15), el('span', {}, t.label)),
          el('strong', { className: 'hazard-mini-val' }, t.text)
        )
      )
    )
  );

  const shakingCard = localShaking
    ? el(
        'div',
        { className: 'result-block' },
        el(
          'div',
          { className: 'list-card-head' },
          el('strong', {}, 'Getaran di Lokasi'),
          el(
            'span',
            { className: localShaking.mmiLevel >= 6 ? 'mono-badge badge-danger' : localShaking.mmiLevel >= 4 ? 'mono-badge badge-warn' : 'mono-badge badge-safe' },
            localShaking.label
          )
        ),
        el(
          'div',
          { className: 'eq-visual-stats' },
          el('div', { className: 'metric-box' }, el('span', { className: 'metric-label' }, 'Jarak Pusat'), el('span', { className: 'metric-value' }, `${localShaking.distanceKm} km`)),
          el('div', { className: 'metric-box' }, el('span', { className: 'metric-label' }, 'Dampak'), el('span', { className: 'metric-value', style: 'font-size:13px;' }, localShaking.damageBand))
        ),
        buildMmiMeter(localShaking.mmiNumeric)
      )
    : null;

  const route = evacuationRoute;
  const evacCard = el(
    'div',
    { className: 'result-block' },
    el(
      'div',
      { className: 'list-card-head' },
      el('strong', {}, 'Rute Evakuasi'),
      el('span', { className: route.meets202020 ? 'mono-badge badge-safe' : 'mono-badge badge-warn' }, route.meets202020 ? 'Aman < 20 mnt' : '> 20 mnt')
    ),
    el(
      'div',
      { className: 'evac-dest-pill' },
      el('strong', {}, route.safeZone.name),
      el('span', { className: 'mono-badge' }, `Tinggi ~${route.safeZone.elevationM} mdpl`)
    ),
    el(
      'div',
      { className: 'evac-kpi-grid' },
      el('div', { className: 'metric-box' }, el('span', { className: 'metric-label' }, 'Jarak'), el('span', { className: 'metric-value' }, `${route.distanceKm} km`)),
      el('div', { className: 'metric-box' }, el('span', { className: 'metric-label' }, 'Dewasa'), el('span', { className: 'metric-value' }, `${route.etaMinutesAdult} mnt`)),
      el('div', { className: 'metric-box' }, el('span', { className: 'metric-label' }, 'Rentan'), el('span', { className: 'metric-value' }, `${route.etaMinutesVulnerable} mnt`))
    ),
    route.googleMapsUrl
      ? el(
          'a',
          {
            className: 'btn btn-primary btn-sm gmaps-route-btn',
            href: route.googleMapsUrl,
            target: '_blank',
            rel: 'noopener noreferrer',
          },
          createLucideSvg(ExternalLink, 15),
          el('span', {}, 'Buka Rute di Google Maps')
        )
      : null
  );

  out.append(...[officialCard, shakingCard, evacCard].filter(Boolean));
}

async function runLocationCheck(lat, lng) {
  const latInput = document.getElementById('input-lat');
  const lngInput = document.getElementById('input-lng');
  if (latInput) latInput.value = Number(lat).toFixed(4);
  if (lngInput) lngInput.value = Number(lng).toFixed(4);

  const out = document.getElementById('location-result');
  if (out) {
    out.replaceChildren(el('div', { className: 'empty-box' }, 'Memeriksa zonasi & rute evakuasi...'));
  }

  uxTracker.trackFeature('location_evac');
  uxTracker.advanceFunnel(3);

  try {
    const data = await fetchLocationAssessment({
      lat,
      lng,
      eqId: state.activeScenarioId ? '' : state.activeEvent?.id || '',
      scenarioId: state.activeScenarioId || '',
    });
    state.locationAssessment = data;
    uxTracker.completeTask('t2_check_location');
    renderLocationAssessment(data);
    mapController.renderEvacuationAssessment(data);
    renderAttenuationChart(
      document.getElementById('attenuation-chart-wrap'),
      state.attenuation,
      data.localShaking || null
    );
  } catch (err) {
    uxTracker.recordError();
    if (out) {
      out.replaceChildren(el('div', { className: 'empty-box' }, `Gagal memeriksa lokasi: ${err.message}`));
    }
  }
}

function openNewsDetailModal({ badge = 'Info Resmi PVMBG', title, subtitle = '', imageUrl = '', sections = [], externalUrl = '' }) {
  const dialog = document.getElementById('detail-dialog');
  const badgeEl = document.getElementById('detail-badge');
  const titleEl = document.getElementById('detail-title');
  const bodyEl = document.getElementById('detail-body');
  if (!dialog || !bodyEl) return;

  if (badgeEl) badgeEl.textContent = badge;
  if (titleEl) titleEl.textContent = title || 'Detail Berita & Laporan';

  bodyEl.replaceChildren();
  if (imageUrl) {
    const heroImg = el('img', {
      src: imageUrl,
      alt: title || 'Foto dokumentasi PVMBG',
      className: 'detail-hero-img',
      loading: 'lazy',
    });
    heroImg.addEventListener('error', () => heroImg.remove());
    bodyEl.appendChild(heroImg);
  }
  if (subtitle) {
    bodyEl.appendChild(el('p', { className: 'meta-mono' }, subtitle));
  }
  for (const sec of sections) {
    if (!sec?.text) continue;
    bodyEl.appendChild(
      el(
        'div',
        { className: 'result-block', style: 'margin-top:10px;' },
        sec.heading ? el('strong', {}, sec.heading) : null,
        el('p', { style: 'margin:4px 0 0;white-space:pre-line;' }, sec.text)
      )
    );
  }
  if (externalUrl) {
    bodyEl.appendChild(
      el(
        'div',
        { className: 'btn-row', style: 'margin-top:14px;' },
        el(
          'a',
          {
            className: 'btn btn-primary btn-sm',
            href: externalUrl,
            target: '_blank',
            rel: 'noopener noreferrer',
          },
          createLucideSvg(ExternalLink, 15),
          el('span', {}, 'Baca Tuntas di Portal PVMBG')
        )
      )
    );
  }
  dialog.showModal();
}

function openVolcanoDetailModal(volcano) {
  const ven = volcano.latestVen;
  const sections = [
    {
      heading: 'Status Aktivitas Resmi PVMBG',
      text: `Gunung Api ${volcano.name} berada pada ${volcano.status} (pembaruan ${volcano.date || '-'}). Koordinat ${volcano.lat.toFixed(3)}, ${volcano.lng.toFixed(3)}.`,
    },
  ];
  if (ven) {
    sections.push({ heading: 'Laporan Letusan Terkini', text: ven.deskripsi?.visual || '-' });
    if (ven.rekomendasi) {
      sections.push({ heading: 'Rekomendasi Keselamatan', text: ven.rekomendasi });
    }
  }
  openNewsDetailModal({
    badge: volcano.status,
    title: `Gunung Api ${volcano.name}`,
    subtitle: `Pembaruan status: ${volcano.date || '-'} · MAGMA Indonesia PVMBG`,
    imageUrl: ven?.foto || ven?.share?.photo || '',
    sections,
    externalUrl: ven?.share?.url || 'https://magma.esdm.go.id/volcano/activity-report',
  });
}

function openLandslideDetailModal(gm) {
  openNewsDetailModal({
    badge: 'Gerakan Tanah PVMBG',
    title: gm.judul,
    subtitle: `${gm.kabupaten_kota || '-'}, ${gm.provinsi || '-'} · ${gm.local_datetime || '-'}`,
    imageUrl: gm.thumbnail || '',
    sections: [
      { heading: 'Pemeriksaan Lapangan', text: gm.deskripsi || '-' },
      { heading: 'Kerentanan', text: gm.kerentanan || '' },
      { heading: 'Kesimpulan & Rekomendasi', text: gm.rekomendasi || '-' },
    ],
    externalUrl: gm.share?.url || 'https://magma.esdm.go.id/landslide/event-response',
  });
}

function renderMagmaHazardFilters() {
  const host = document.getElementById('magma-hazard-filters');
  if (!host) return;
  const levels = state.multihazard?.volcanoStatusDate?.latest || [];
  const countByLevel = (lvl) => Number(levels.find((g) => Number(g.level) === lvl)?.jumlah || 0);
  const gmCount = state.multihazard?.groundMovements?.length || 0;
  const eqCount = state.earthquakes?.length || 0;

  const filterDefs = [
    { key: 'volcano_4', label: 'Gunung Api · Awas (IV)', color: '#dc2626', fg: '#ffffff', icon: Flame, count: countByLevel(4) },
    { key: 'volcano_3', label: 'Gunung Api · Siaga (III)', color: '#ea580c', fg: '#ffffff', icon: Flame, count: countByLevel(3) },
    { key: 'volcano_2', label: 'Gunung Api · Waspada (II)', color: '#eab308', fg: '#111214', icon: Flame, count: countByLevel(2) },
    { key: 'volcano_1', label: 'Gunung Api · Normal (I)', color: '#16a34a', fg: '#ffffff', icon: Flame, count: countByLevel(1) },
    { key: 'earthquakes', label: 'Gempa Bumi', color: '#e03131', fg: '#ffffff', icon: Activity, count: eqCount },
    { key: 'landslides', label: 'Gerakan Tanah', color: '#c2410c', fg: '#ffffff', icon: Mountain, count: gmCount },
  ];

  host.replaceChildren(
    ...filterDefs.map((f) => {
      const checked = mapController.visibility[f.key] !== false;
      const input = el('input', {
        type: 'checkbox',
        className: 'layer-toggle-input',
        checked,
        onchange: (e) => mapController.setHazardVisibility(f.key, e.target.checked),
      });
      return el(
        'label',
        { className: 'magma-filter-row' },
        el('span', { className: 'magma-filter-badge', style: `background:${f.color};color:${f.fg};` }, createLucideSvg(f.icon, 12)),
        el('span', { className: 'magma-filter-label' }, f.label),
        el('span', { className: 'magma-filter-count meta-mono' }, String(f.count)),
        input
      );
    })
  );
}

function buildSocialNewsCard({ badge, badgeClass = 'mono-badge', title, meta, excerpt, imageUrl, cta = 'Baca selengkapnya', onClick }) {
  const mediaEl = imageUrl
    ? el(
        'div',
        { className: 'social-feed-media' },
        (() => {
          const img = el('img', { src: imageUrl, alt: title || 'Foto laporan resmi', loading: 'lazy' });
          img.addEventListener('error', () => mediaEl.remove());
          return img;
        })()
      )
    : null;

  return el(
    'button',
    { type: 'button', className: 'social-feed-card', onclick: onClick },
    mediaEl,
    el(
      'div',
      { className: 'social-feed-body' },
      el('div', { className: 'list-card-head' }, el('span', { className: badgeClass }, badge), meta ? el('span', { className: 'list-card-meta meta-mono' }, meta) : null),
      el('div', { className: 'list-card-title' }, title),
      excerpt ? el('p', { className: 'social-feed-excerpt' }, excerpt) : null,
      el('div', { className: 'social-feed-foot' }, el('span', {}, 'MAGMA Indonesia · PVMBG'), el('span', { className: 'social-feed-cta' }, `${cta} ->`))
    )
  );
}

function syncMultihazardAnalytics(mhData = state.multihazard) {
  const host = document.getElementById('mh-analytics-root');
  if (!host || !mhData) return;
  renderMultihazardAnalytics(host, {
    earthquakes: state.earthquakes,
    multihazard: mhData,
    onSelectEarthquake: (id) => {
      selectEarthquake(id, true);
      switchView('map');
    },
    onFilterVolcanoLevel: (lvl) => {
      const sel = document.getElementById('volcano-level-filter');
      if (sel) {
        sel.value = String(lvl);
        renderVolcanoList();
      }
    },
    onFilterProvince: (provName) => {
      const filtered = (state.multihazard?.groundMovements || []).filter(
        (gm) => String(gm.provinsi || '').trim().toLowerCase() === String(provName || '').trim().toLowerCase()
      );
      renderGroundMovementList(filtered);
    },
  });
}

function renderMultihazard(data) {
  state.multihazard = data;
  const statStrip = document.getElementById('volcano-stat-strip');
  if (statStrip) {
    statStrip.replaceChildren();
    const levels = data?.volcanoStatusDate?.latest || [];
    for (const lvl of [...levels].sort((a, b) => b.level - a.level)) {
      statStrip.appendChild(
        el(
          'button',
          {
            type: 'button',
            className: `stat-card stat-card-btn is-lvl-${lvl.level}`,
            onclick: () => {
              const sel = document.getElementById('volcano-level-filter');
              if (sel) {
                sel.value = String(lvl.level);
                renderVolcanoList();
              }
            },
          },
          el('div', { className: 'stat-card-label' }, lvl.status),
          el('div', { className: 'stat-card-num' }, String(lvl.jumlah ?? 0))
        )
      );
    }
  }

  syncMultihazardAnalytics(data);
  renderVolcanoList();

  const venVona = document.getElementById('ven-vona-cards');
  if (venVona) {
    venVona.replaceChildren();
    if (data.latestVen) {
      const ven = data.latestVen;
      const venImg = ven.foto || ven.share?.photo || '';
      const venText = ven.deskripsi?.visual || ven.rekomendasi || '-';
      venVona.appendChild(
        buildSocialNewsCard({
          badge: `Letusan · ${ven.tingkat_aktivitas || 'Gunung Api'}`,
          badgeClass: 'mono-badge badge-warn',
          title: `Gunung ${ven.nama_gunung_api}`,
          meta: `${ven.local_datetime || '-'} ${ven.time_zone || ''}`,
          excerpt: venText,
          imageUrl: venImg,
          onClick: () =>
            openNewsDetailModal({
              badge: `Laporan Letusan · ${ven.tingkat_aktivitas || '-'}`,
              title: `Gunung ${ven.nama_gunung_api}`,
              subtitle: `${ven.local_datetime || '-'} ${ven.time_zone || ''} · Pelapor: ${ven.pelapor || 'PVMBG'}`,
              imageUrl: venImg,
              sections: [
                { heading: 'Kronologi & Pengamatan Visual', text: venText },
                { heading: 'Rekomendasi Keselamatan Masyarakat', text: ven.rekomendasi || '' },
              ],
              externalUrl: ven.share?.url || '',
            }),
        })
      );
    }
    if (data.latestVona) {
      const vona = data.latestVona;
      venVona.appendChild(
        buildSocialNewsCard({
          badge: `Info Abu · Kode ${vona.cu_code || '-'}`,
          badgeClass: 'mono-badge badge-warn',
          title: `Gunung ${vona.volcano} (Info Penerbangan)`,
          meta: vona.issued || '-',
          excerpt: vona.vas || vona.remarks || '-',
          onClick: () =>
            openNewsDetailModal({
              badge: `Info Abu Penerbangan · Kode ${vona.cu_code || '-'}`,
              title: `Gunung ${vona.volcano}`,
              subtitle: `Nomor: ${vona.noticenumber || '-'} · ${vona.issued || '-'}`,
              sections: [
                { heading: 'Ringkasan Awan Abu', text: vona.vas || vona.remarks || '-' },
                { heading: 'Keterangan Tambahan', text: vona.remarks || '' },
              ],
              externalUrl: vona.share?.url || '',
            }),
        })
      );
    }
  }

  renderGroundMovementList(data.groundMovements || []);

  const pressCap = document.getElementById('press-cap-list');
  if (pressCap) {
    pressCap.replaceChildren();
    for (const pr of data.pressReleases || []) {
      pressCap.appendChild(
        buildSocialNewsCard({
          badge: pr.letter_number || 'Berita Resmi',
          title: pr.title,
          meta: formatTimeDisplay(pr.date),
          excerpt: pr.volcano?.name ? `Terkait aktivitas Gunung ${pr.volcano.name} — klik untuk membaca pengumuman resmi.` : 'Klik untuk membaca rincian berita resmi PVMBG.',
          imageUrl: pr.thumbnail || '',
          onClick: () =>
            openNewsDetailModal({
              badge: pr.letter_number || 'Siaran Pers PVMBG',
              title: pr.title,
              subtitle: `${formatTimeDisplay(pr.date)}${pr.author ? ` · ${pr.author}` : ''}`,
              imageUrl: pr.thumbnail || '',
              sections: [
                {
                  heading: 'Informasi Rilis',
                  text: pr.volcano?.name
                    ? `Informasi resmi terkait kondisi Gunung ${pr.volcano.name}. Klik tombol di bawah untuk membaca naskah lengkap pada situs resmi PVMBG.`
                    : 'Naskah lengkap tersedia pada portal resmi MAGMA Indonesia, PVMBG.',
                },
              ],
              externalUrl: pr.detail_url || '',
            }),
        })
      );
    }
    for (const cap of data.capEntries || []) {
      pressCap.appendChild(
        buildSocialNewsCard({
          badge: 'Info Resmi',
          title: cap.title,
          meta: formatTimeDisplay(cap.updated),
          excerpt: cap.summary || 'Klik untuk membaca isi pengumuman resmi.',
          onClick: () =>
            openNewsDetailModal({
              badge: 'Info Resmi PVMBG',
              title: cap.title,
              subtitle: formatTimeDisplay(cap.updated),
              sections: [{ heading: 'Isi Informasi', text: cap.summary || cap.title }],
            }),
        })
      );
    }
  }

  mapController.renderVolcanoes(data?.volcanoStatusDate?.latest, data?.latestVen, openVolcanoDetailModal);
  mapController.renderLandslides(data?.groundMovements || [], openLandslideDetailModal);
  renderMagmaHazardFilters();
}

function renderVolcanoList() {
  const listEl = document.getElementById('volcano-status-list');
  if (!listEl) return;
  listEl.replaceChildren();
  const filterLevel = document.getElementById('volcano-level-filter').value;
  const levels = state.multihazard?.volcanoStatusDate?.latest || [];

  for (const grp of [...levels].sort((a, b) => b.level - a.level)) {
    if (filterLevel !== 'all' && String(grp.level) !== filterLevel) continue;
    for (const v of grp.daftar_gunungapi || []) {
      const badgeClass =
        grp.level >= 4
          ? 'mono-badge badge-danger'
          : grp.level === 3
            ? 'mono-badge badge-warn'
            : grp.level === 2
              ? 'mono-badge'
              : 'mono-badge badge-safe';
      listEl.appendChild(
        el(
          'div',
          { className: 'volcano-row' },
          el('div', {}, el('strong', {}, v.name), el('div', { className: 'list-card-meta meta-mono' }, `Berlaku sejak: ${v.date || '-'}`)),
          el('span', { className: badgeClass }, grp.status)
        )
      );
    }
  }
}

function renderGroundMovementList(items) {
  const gmEl = document.getElementById('ground-movement-list');
  if (!gmEl) return;
  gmEl.replaceChildren();
  if (!items || items.length === 0) {
    gmEl.appendChild(el('div', { className: 'empty-box' }, 'Tidak ada laporan gerakan tanah pada filter ini.'));
    return;
  }
  for (const gm of items) {
    gmEl.appendChild(
      buildSocialNewsCard({
        badge: gm.provinsi || 'Gerakan Tanah',
        title: gm.judul,
        meta: gm.local_datetime || '-',
        excerpt: gm.deskripsi || gm.rekomendasi || '-',
        imageUrl: gm.thumbnail || '',
        onClick: () => openLandslideDetailModal(gm),
      })
    );
  }
}

function syncMapModeButtons() {
  const viewMap = document.getElementById('view-map');
  const mapPanel = document.getElementById('map-panel');
  const fsBtn = document.getElementById('btn-mode-fullscreen');
  const fsLabel = document.getElementById('fullscreen-btn-label');

  if (viewMap) viewMap.dataset.mapMode = state.mapMode;
  if (mapPanel) mapPanel.classList.toggle('is-map-fullscreen', state.mapMode === 'fullscreen');

  for (const btn of document.querySelectorAll('.map-mode-btn[data-map-mode]')) {
    const isActive = btn.dataset.mapMode === state.mapMode;
    btn.classList.toggle('is-active', isActive);
    btn.setAttribute('aria-pressed', isActive ? 'true' : 'false');
  }

  if (fsBtn && fsLabel) {
    const isFs = state.mapMode === 'fullscreen';
    const iconHolder = fsBtn.querySelector('.btn-icon');
    const iconName = isFs ? 'Minimize2' : 'Maximize2';
    if (iconHolder) {
      iconHolder.setAttribute('data-lucide', iconName);
      iconHolder.replaceChildren(createLucideSvg(ICON_MAP[iconName], 15));
    }
    fsLabel.textContent = isFs ? 'Keluar' : 'Layar Penuh';
  }
}

function setMapMode(nextMode) {
  const mapPanel = document.getElementById('map-panel');
  const targetMode = ['default', 'theater', 'fullscreen'].includes(nextMode) ? nextMode : 'default';

  if (targetMode === 'fullscreen' && state.mapMode !== 'fullscreen') {
    state.preFullscreenMode = state.mapMode;
  }

  state.mapMode = targetMode;
  syncMapModeButtons();
  chatWidget?.setHiddenForFullscreen(targetMode === 'fullscreen');
  setTimeout(() => mapController.invalidateSize(), 120);

  if (targetMode !== 'fullscreen' && document.fullscreenElement === mapPanel && document.exitFullscreen) {
    Promise.resolve(document.exitFullscreen()).catch(() => {});
  } else if (targetMode === 'fullscreen' && mapPanel?.requestFullscreen && !document.fullscreenElement) {
    Promise.resolve(mapPanel.requestFullscreen()).catch(() => {});
  }
}

function switchView(viewName, { fromTour = false } = {}) {
  const resolved = ['dashboard', 'map', 'multihazard'].includes(viewName) ? viewName : 'dashboard';
  state.activeView = resolved;

  const titleEl = document.getElementById('active-view-title');
  const dividerEl = document.getElementById('topbar-view-divider');
  const nextTitle = VIEW_TITLES[resolved] ?? '';
  if (titleEl) {
    titleEl.textContent = nextTitle;
    titleEl.hidden = !nextTitle;
  }
  if (dividerEl) {
    dividerEl.hidden = !nextTitle;
  }

  for (const btn of document.querySelectorAll('.nav-item[data-view]')) {
    const active = btn.dataset.view === resolved;
    btn.classList.toggle('is-active', active);
    if (active) btn.setAttribute('aria-current', 'page');
    else btn.removeAttribute('aria-current');
  }

  for (const sec of document.querySelectorAll('.view-section')) {
    sec.hidden = sec.id !== `view-${resolved}`;
  }

  if (state.mobileMenuOpen) {
    state.mobileMenuOpen = false;
    applySidebarState();
  }

  if (resolved === 'dashboard') {
    renderDashboard();
  } else if (resolved === 'map') {
    setTimeout(() => mapController.invalidateSize(), 60);
  } else if (resolved === 'multihazard') {
    if (!fromTour) {
      uxTracker.trackFeature('multihazard');
      uxTracker.completeTask('t3_explore_wms_or_multihazard');
      uxTracker.advanceFunnel(4);
    }
    if (!state.multihazard) loadMultihazard();
  }
}

function switchTab(tabName) {
  state.activeTab = tabName;
  for (const btn of document.querySelectorAll('.tab-btn[data-tab]')) {
    const active = btn.dataset.tab === tabName;
    btn.classList.toggle('is-active', active);
    btn.setAttribute('aria-selected', String(active));
  }
  for (const pane of document.querySelectorAll('.tab-pane')) {
    pane.hidden = pane.id !== `tab-${tabName}`;
  }
  if (tabName === 'official' || tabName === 'catalog') {
    uxTracker.advanceFunnel(2);
  }
}

async function loadInitialData(forceRefresh = false) {
  try {
    const [statusData, eqData, scData] = await Promise.all([
      fetchSystemStatus(),
      fetchEarthquakes({ refresh: forceRefresh }),
      fetchScenarios(),
    ]);

    state.systemStatus = statusData;
    state.earthquakes = eqData.items || [];
    state.activeEvent = eqData.activeEvent || state.earthquakes[0] || null;
    state.attenuation = eqData.attenuation;
    state.scenarios = scData.scenarios || [];
    state.presets = scData.presets || [];

    if (state.activeEvent) {
      uxTracker.completeTask('t1_inspect_quake');
      uxTracker.advanceFunnel(2);
    }

    updateTopbarStatus(eqData);
    renderActiveAnalysis();
    renderPresets(state.presets);
    renderMagmaHazardFilters();
    renderDashboard();
    mapController.renderWmsControls(
      document.getElementById('wms-layer-list'),
      statusData.wmsLayers,
      statusData.gateway?.dataMode,
      (iconName) => createLucideSvg(ICON_MAP[iconName] || Layers, 18)
    );
    if (!state.multihazard) {
      loadMultihazard(false);
    } else {
      syncMultihazardAnalytics(state.multihazard);
    }
  } catch (err) {
    uxTracker.recordError();
    updateTopbarStatus({
      mode: 'demo',
      stale: true,
      disclaimer: `Gagal memuat data awal: ${err.message}`,
    });
  }
}

async function loadMultihazard(forceRefresh = false) {
  try {
    const [mh, prov] = await Promise.all([
      fetchMultihazard(forceRefresh),
      state.provincesLoaded ? Promise.resolve(null) : fetchProvinces(),
    ]);
    renderMultihazard(mh);
    renderDashboard();
    if (prov?.provinces) {
      state.provincesLoaded = true;
      const select = document.getElementById('gm-province-filter');
      if (select) {
        for (const p of prov.provinces) {
          select.appendChild(el('option', { value: p.id }, p.name));
        }
      }
    }
  } catch (err) {
    uxTracker.recordError();
    const listEl = document.getElementById('volcano-status-list');
    if (listEl) {
      listEl.replaceChildren(
        el('div', { className: 'empty-box' }, `Data multi-bencana sementara tidak tersedia: ${err.message}`)
      );
    }
  }
}

function renderPresets(presets) {
  renderCoastalPicker(document.getElementById('coastal-presets'), presets, {
    showIslandTabs: false,
    compact: true,
    onSelect: (p) => runLocationCheck(p.lat, p.lng),
  });
}

function triggerGpsLocationCheck() {
  switchTab('location');
  if (!navigator.geolocation) {
    document.getElementById('location-result').replaceChildren(
      el('div', { className: 'empty-box' }, 'Browser tidak mendukung GPS. Klik titik di peta atau pilih pantai.')
    );
    return;
  }
  navigator.geolocation.getCurrentPosition(
    (pos) => runLocationCheck(pos.coords.latitude, pos.coords.longitude),
    (err) => {
      uxTracker.recordError();
      document.getElementById('location-result').replaceChildren(
        el('div', { className: 'empty-box' }, `Izin GPS tidak aktif (${err.message}). Gunakan Cek Lokasi pada peta.`)
      );
    },
    { enableHighAccuracy: true, timeout: 8000 }
  );
}

// Initialize Map, Poster Carousel, Auth, Tour & Chat
hydrateStaticIcons(document);
applySidebarState();

const mapController = new HazardMapController(document.getElementById('hazard-map'), {
  onMapPick: (lat, lng) => {
    document.getElementById('map-pick-label').textContent = 'Cek Lokasi';
    switchTab('location');
    runLocationCheck(lat, lng);
  },
});
applyTheme(state.theme);
const posterCarousel = createPosterCarousel(document.getElementById('dashboard-poster-carousel'));
renderDashboard();
renderMagmaHazardFilters();
syncMapModeButtons();

const chatWidget = initChatWidget({
  getContext: () => ({
    activeEvent: state.activeEvent,
    locationAssessment: state.locationAssessment,
  }),
});

const tourController = initTourController({
  onSwitchView: (v, opts) => switchView(v, opts),
  onSwitchTab: (t) => switchTab(t),
  onTrackTour: () => uxTracker.trackFeature('guided_tour'),
});

const authController = initAuthController({
  onTrackAccount: () => uxTracker.trackFeature('account'),
  onAuthChange: (auth) => {
    const isAuth = Boolean(auth?.authenticated && auth?.user);
    tourController.setAuthenticated(isAuth, {
      justLoggedIn: Boolean(auth?.fromInteractiveLogin),
      userId: auth?.user?.id || auth?.user?.email || 'anon',
    });
  },
});

// Sidebar & Header Navigation Events
document.getElementById('btn-sidebar-toggle')?.addEventListener('click', () => {
  if (isMobileViewport()) {
    state.mobileMenuOpen = !state.mobileMenuOpen;
  } else {
    state.sidebarCollapsed = !state.sidebarCollapsed;
    localStorage.setItem('gema_sidebar_collapsed', state.sidebarCollapsed ? '1' : '0');
  }
  applySidebarState();
  if (state.activeView === 'map') {
    setTimeout(() => mapController.invalidateSize(), 240);
  }
});

document.getElementById('sidebar-backdrop')?.addEventListener('click', () => {
  state.mobileMenuOpen = false;
  applySidebarState();
});

document.getElementById('btn-brand-home')?.addEventListener('click', () => {
  switchView('dashboard');
});

window.addEventListener('resize', applySidebarState);

for (const btn of document.querySelectorAll('.nav-item[data-view]')) {
  btn.addEventListener('click', () => switchView(btn.dataset.view));
}

for (const btn of document.querySelectorAll('.tab-btn[data-tab]')) {
  btn.addEventListener('click', () => switchTab(btn.dataset.tab));
}

document.getElementById('btn-toggle-theme')?.addEventListener('click', () => {
  applyTheme(state.theme === 'dark' ? 'light' : 'dark');
});

// Poster Lightbox Dialog Events
const posterDialog = document.getElementById('poster-dialog');
document.getElementById('btn-close-poster')?.addEventListener('click', () => posterDialog?.close());
posterDialog?.addEventListener('click', (e) => {
  if (e.target === posterDialog) posterDialog.close();
});
posterDialog?.addEventListener('close', () => {
  posterCarousel?.setExternalPause(false);
});

// Detail Dialog Events
const detailDialog = document.getElementById('detail-dialog');
document.getElementById('btn-close-detail')?.addEventListener('click', () => detailDialog?.close());
detailDialog?.addEventListener('click', (e) => {
  if (e.target === detailDialog) detailDialog.close();
});

// Map Overlays, Filter Drawer, Basemap & Resolution Switcher
document.getElementById('btn-toggle-layers')?.addEventListener('click', () => {
  const drawer = document.getElementById('wms-drawer');
  drawer.hidden = !drawer.hidden;
  if (!drawer.hidden) {
    uxTracker.trackFeature('map_wms');
    uxTracker.completeTask('t3_explore_wms_or_multihazard');
    uxTracker.advanceFunnel(4);
  }
});

document.getElementById('btn-close-wms')?.addEventListener('click', () => {
  document.getElementById('wms-drawer').hidden = true;
});

document.getElementById('wms-opacity')?.addEventListener('input', (e) => {
  mapController.setWmsOpacity(e.target.value);
});

for (const bmBtn of document.querySelectorAll('.basemap-pill[data-basemap]')) {
  bmBtn.addEventListener('click', () => {
    const key = bmBtn.dataset.basemap === 'osm' ? 'osm' : 'satellite';
    mapController.setBasemap(key);
    for (const pill of document.querySelectorAll('.basemap-pill[data-basemap]')) {
      pill.classList.toggle('is-active', pill.dataset.basemap === key);
    }
  });
}

const toggleMapPick = () => {
  const next = !mapController.pickMode;
  mapController.setPickMode(next);
  document.getElementById('map-pick-label').textContent = next ? 'Klik titik peta...' : 'Cek Lokasi';
};
document.getElementById('btn-map-pick')?.addEventListener('click', toggleMapPick);
document.getElementById('btn-pick-from-tab')?.addEventListener('click', () => {
  mapController.setPickMode(true);
  document.getElementById('map-pick-label').textContent = 'Klik titik peta...';
});
document.getElementById('btn-map-gps')?.addEventListener('click', triggerGpsLocationCheck);
document.getElementById('btn-gps-check')?.addEventListener('click', triggerGpsLocationCheck);

for (const modeBtn of document.querySelectorAll('.map-mode-btn[data-map-mode]')) {
  modeBtn.addEventListener('click', () => {
    const requested = modeBtn.dataset.mapMode;
    if (requested === 'fullscreen' && state.mapMode === 'fullscreen') {
      setMapMode(state.preFullscreenMode || 'default');
    } else {
      setMapMode(requested);
    }
  });
}

document.addEventListener('fullscreenchange', () => {
  const mapPanel = document.getElementById('map-panel');
  if (!document.fullscreenElement && state.mapMode === 'fullscreen' && mapPanel) {
    state.mapMode = state.preFullscreenMode || 'default';
    syncMapModeButtons();
    chatWidget?.setHiddenForFullscreen(false);
    setTimeout(() => mapController.invalidateSize(), 120);
  }
});

document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && state.mapMode === 'fullscreen' && !document.fullscreenElement) {
    setMapMode(state.preFullscreenMode || 'default');
  }
});

document.getElementById('coord-form')?.addEventListener('submit', (e) => {
  e.preventDefault();
  const lat = Number(document.getElementById('input-lat').value);
  const lng = Number(document.getElementById('input-lng').value);
  if (Number.isFinite(lat) && Number.isFinite(lng)) {
    runLocationCheck(lat, lng);
  }
});

document.getElementById('eq-filter-form')?.addEventListener('submit', async (e) => {
  e.preventDefault();
  const search = document.getElementById('eq-search-input').value.trim();
  const startDate = document.getElementById('eq-start-date').value;
  const endDate = document.getElementById('eq-end-date').value;
  try {
    const data = await fetchEarthquakes({ search, startDate, endDate });
    state.activeScenarioId = '';
    state.earthquakes = data.items || [];
    state.activeEvent = data.activeEvent || state.earthquakes[0] || null;
    state.attenuation = data.attenuation;
    renderActiveAnalysis();
  } catch {
    uxTracker.recordError();
  }
});

document.getElementById('volcano-level-filter')?.addEventListener('change', renderVolcanoList);

document.getElementById('gm-province-filter')?.addEventListener('change', async (e) => {
  const res = await fetchGroundMovements({ provinceId: e.target.value });
  renderGroundMovementList(res.items || []);
});

// Streaming auto-refresh cleanly every 60 seconds (Rule 3.4 prohibits polling < 3s).
setInterval(() => {
  if (!document.hidden && !state.activeScenarioId) {
    loadInitialData(false);
  }
}, 60_000);

authController.init();
loadInitialData(false);
