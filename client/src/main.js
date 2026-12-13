import './styles.css';
import {
  Activity,
  AlertTriangle,
  BookOpen,
  Check,
  ChevronRight,
  Columns2,
  Compass,
  ExternalLink,
  Flame,
  Layers,
  LayoutGrid,
  LocateFixed,
  Map as MapIcon,
  Maximize2,
  Minimize2,
  Moon,
  Mountain,
  RectangleHorizontal,
  Settings,
  ShieldAlert,
  ShieldCheck,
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
import { initAuthController } from './authUi.js';
import { initChatWidget } from './chatWidget.js';
import { createLucideSvg, el, formatTimeDisplay, renderSanitizedHtml } from './dom.js';
import { HazardMapController } from './mapController.js';
import { createPosterCarousel } from './posterCarousel.js';
import { initTourController } from './tour.js';
import { createUxTracker } from './uxMetrics.js';

const ICON_MAP = {
  Activity,
  ChevronRight,
  ExternalLink,
  Flame,
  LayoutGrid,
  Map: MapIcon,
  Mountain,
  Compass,
  Columns2,
  RectangleHorizontal,
  Maximize2,
  Minimize2,
  Settings,
  ShieldAlert,
  ShieldCheck,
  BookOpen,
  AlertTriangle,
  Moon,
  Sun,
  Layers,
  LocateFixed,
  User,
  Waves,
  UserRound,
  X,
  Check,
};

const VIEW_TITLES = {
  dashboard: '',
  map: '',
  multihazard: 'Info Multi-Bencana',
  compliance: 'Pengaturan & Info Data',
};

const CHECKLIST_ITEMS = [
  { id: 'water', label: 'Air minum kemasan minimal 3 liter per orang' },
  { id: 'food', label: 'Makanan tahan lama dan energi tinggi untuk 3 hari' },
  { id: 'firstaid', label: 'Kotak P3K, obat pribadi, dan masker debu vulkanik' },
  { id: 'light', label: 'Senter LED dengan baterai cadangan dan peluit darurat' },
  { id: 'docs', label: 'Salinan KTP, KK, dan dokumen penting dalam map kedap air' },
  { id: 'power', label: 'Power bank terisi penuh dan kabel pengisi daya' },
  { id: 'radio', label: 'Radio portabel AM/FM atau akses siaran informasi resmi' },
  { id: 'cash', label: 'Uang tunai pecahan kecil dan pakaian ganti ringan' },
];

const state = {
  activeView: 'dashboard',
  activeTab: 'official',
  mapMode: 'theater',
  preFullscreenMode: 'theater',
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
  streamStatus: {
    mode: 'auto',
    stale: false,
    updatedAt: null,
    source: 'MAGMA Indonesia, PVMBG',
    diagnostic: null,
  },
  uxAggregate: null,
  lastManualRefreshAt: 0,
  checklist: JSON.parse(localStorage.getItem('gema_checklist') || '{}'),
};

const uxTracker = createUxTracker();

function hydrateStaticIcons(root = document) {
  for (const holder of root.querySelectorAll('[data-lucide]')) {
    const name = holder.getAttribute('data-lucide');
    const iconData = ICON_MAP[name];
    if (iconData) {
      holder.replaceChildren(createLucideSvg(iconData, 18));
    }
  }
}

function updateTaskRibbon(snap) {
  const stepMap = {
    'task-step-1': snap.tasks.t1_inspect_quake?.done,
    'task-step-2': snap.tasks.t2_check_location?.done,
    'task-step-3': snap.tasks.t3_explore_wms_or_multihazard?.done,
  };
  for (const [id, isDone] of Object.entries(stepMap)) {
    document.getElementById(id)?.classList.toggle('is-done', Boolean(isDone));
  }
}

uxTracker.subscribe((snap) => {
  updateTaskRibbon(snap);
});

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

function updateTopbarStatus({ mode, stale, updatedAt, source, disclaimer, diagnostic }) {
  state.streamStatus = { mode, stale, updatedAt, source, diagnostic };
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

function renderDashboard() {
  const kpiEl = document.getElementById('dashboard-kpi-grid');
  const gridEl = document.getElementById('portal-launcher-grid');
  const quickEl = document.getElementById('dashboard-quick-row');
  if (!kpiEl || !gridEl || !quickEl) return;

  const latestEq = state.earthquakes[0] || state.activeEvent;
  const volcanoLevels = state.multihazard?.volcanoStatusDate?.latest || [];
  const highVolcanoCount = volcanoLevels
    .filter((g) => Number(g.level) >= 3)
    .reduce((acc, g) => acc + Number(g.jumlah || 0), 0);
  const checkedBagCount = Object.values(state.checklist || {}).filter(Boolean).length;

  const latestNewsImg =
    state.multihazard?.latestVen?.foto ||
    state.multihazard?.pressReleases?.[0]?.thumbnail ||
    '/posters/poster-multibencana.jpg';

  posterCarousel?.updateSlides([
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
      ctaLabel: 'Lihat Peta & Dampak',
      onCta: () => switchView('map'),
    },
    {
      id: 'edu-tsunami',
      imageUrl: '/posters/poster-tsunami.jpg',
      badge: 'Edukasi Keselamatan Pesisir',
      title: 'Ingat Aturan Emas 20-20-20 Saat di Pantai',
      subtitle: 'Jika gempa kuat terasa lebih dari 20 detik, segera jauhi pantai dalam 20 menit menuju tempat aman setinggi minimal 20 meter.',
      ctaLabel: 'Cek Jalur Aman Saya',
      onCta: () => {
        switchView('map');
        switchTab('location');
      },
    },
    {
      id: 'edu-gempa',
      imageUrl: '/posters/poster-gempa.jpg',
      badge: 'Panduan Cepat Gempa Bumi',
      title: 'Merunduk, Berlindung, Bertahan',
      subtitle: 'Lindungi kepala di bawah meja kokoh, jauhi kaca dan lift, lalu keluar lewat tangga menuju area terbuka saat getaran berhenti.',
      ctaLabel: 'Buka Panduan Selamat',
      onCta: () => openGuideDialog(),
    },
    {
      id: 'edu-tas-siaga',
      imageUrl: '/posters/poster-tas-siaga.jpg',
      badge: 'Kesiapsiagaan Keluarga',
      title: 'Siapkan Tas Siaga Bencana Sebelum Terlambat',
      subtitle: 'Pastikan air minum, makanan tahan lama, P3K, senter, dokumen penting kedap air, dan power bank siap dibawa kapan saja.',
      ctaLabel: 'Isi Checklist Tas Siaga',
      onCta: () => openGuideDialog(),
    },
    {
      id: 'edu-multihazard',
      imageUrl: '/posters/poster-multibencana.jpg',
      badge: 'Portal Info Multi-Bencana',
      title: 'Ikuti Info Gunung Api & Tanah Longsor Indonesia',
      subtitle: 'Baca laporan letusan, berita resmi PVMBG, atau tanya langsung Asisten AI GEMA-SIAGA dengan bahasa sederhana.',
      ctaLabel: 'Buka Info Multi-Bencana',
      onCta: () => switchView('multihazard'),
    },
  ]);

  kpiEl.replaceChildren(
    el(
      'div',
      { className: 'panel dashboard-kpi' },
      el('span', { className: 'stat-card-label' }, 'Gempa Terbaru'),
      el('div', { className: 'stat-card-num' }, latestEq ? `M ${Number(latestEq.magnitude).toFixed(1)}` : '-'),
      el('span', { className: 'list-card-meta' }, latestEq ? latestEq.lokasi || latestEq.kota_terdekat || '-' : 'Memuat data...')
    ),
    el(
      'div',
      { className: 'panel dashboard-kpi' },
      el('span', { className: 'stat-card-label' }, 'Status Tsunami'),
      el(
        'div',
        { className: 'stat-card-num' },
        latestEq ? (latestEq.berpotensi_tsunami ? 'Waspada' : 'Aman') : '-'
      ),
      el('span', { className: 'list-card-meta' }, latestEq?.berpotensi_tsunami ? 'Ikuti arahan evakuasi resmi' : 'Tidak berpotensi tsunami')
    ),
    el(
      'div',
      { className: 'panel dashboard-kpi' },
      el('span', { className: 'stat-card-label' }, 'Gunung Api Siaga / Awas'),
      el('div', { className: 'stat-card-num' }, volcanoLevels.length ? `${highVolcanoCount} Gunung` : '...'),
      el('span', { className: 'list-card-meta' }, 'Pantauan resmi PVMBG Indonesia')
    ),
    el(
      'div',
      { className: 'panel dashboard-kpi' },
      el('span', { className: 'stat-card-label' }, 'Kesiapan Tas Siaga'),
      el('div', { className: 'stat-card-num' }, `${checkedBagCount}/${CHECKLIST_ITEMS.length}`),
      el('span', { className: 'list-card-meta' }, 'Perlengkapan darurat ditandai')
    )
  );

  const portalApps = [
    {
      title: 'Peta & Zona Rawan',
      desc: 'Lihat sebaran gempa, lapisan peta resmi PVMBG, dan area getaran.',
      icon: 'Map',
      tone: 'ocean',
      action: () => {
        switchView('map');
        switchTab('official');
      },
    },
    {
      title: 'Cek Lokasi & Rute Aman',
      desc: 'Periksa status wilayah Anda dan buka rute jalan kaki ke tempat tinggi.',
      icon: 'LocateFixed',
      tone: 'safe',
      action: () => {
        switchView('map');
        switchTab('location');
      },
    },
    {
      title: 'Info Gunung Api & Longsor',
      desc: 'Cek status gunung berapi Indonesia, letusan, dan laporan longsor terkini.',
      icon: 'Mountain',
      tone: 'warn',
      action: () => switchView('multihazard'),
    },
    {
      title: 'Panduan Selamat & Tas Siaga',
      desc: 'Buka pop-up langkah keselamatan gempa, aturan 20-20-20, dan nomor darurat.',
      icon: 'ShieldAlert',
      tone: 'danger',
      action: () => openGuideDialog(),
    },
    {
      title: 'Tanya Asisten Bencana',
      desc: 'Chat interaktif seputar kondisi gempa terkini dan cara menyelamatkan diri.',
      icon: 'Compass',
      tone: 'ocean',
      action: () => chatWidget?.open(),
    },
    {
      title: 'Pengaturan & Info Data',
      desc: 'Lihat status aliran data MAGMA langsung, tema tampilan, dan keamanan.',
      icon: 'Settings',
      tone: 'earth',
      action: () => switchView('compliance'),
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
        el(
          'div',
          { className: 'portal-app-text' },
          el('strong', {}, appItem.title),
          el('span', {}, appItem.desc)
        ),
        el('span', { className: 'portal-app-arrow' }, createLucideSvg(ChevronRight, 18))
      )
    );
  }

  const recentEqPanel = el(
    'article',
    { className: 'panel' },
    el(
      'div',
      { className: 'panel-header' },
      el('div', {}, el('h3', { className: 'panel-title' }, 'Gempa Bumi Terbaru'), el('p', { className: 'panel-subtitle' }, 'Klik salah satu kejadian untuk melihat detail pada peta.')),
      el('button', { type: 'button', className: 'btn btn-secondary btn-sm', onclick: () => switchView('map') }, 'Lihat Semua')
    ),
    el(
      'div',
      { className: 'stack-list' },
      ...(state.earthquakes.slice(0, 3).map((eq) =>
        el(
          'button',
          {
            type: 'button',
            className: 'list-card',
            onclick: () => {
              selectEarthquake(eq.id);
              switchView('map');
            },
          },
          el(
            'div',
            { className: 'list-card-head' },
            el('strong', { className: 'meta-mono' }, `M ${Number(eq.magnitude).toFixed(1)} · ${eq.kedalaman} km`),
            el('span', { className: eq.berpotensi_tsunami ? 'mono-badge badge-danger' : 'mono-badge badge-safe' }, eq.berpotensi_tsunami ? 'Waspada Tsunami' : 'Aman')
          ),
          el('div', { className: 'list-card-title' }, eq.lokasi || eq.judul)
        )
      ))
    )
  );

  const quickCoastalPanel = el(
    'article',
    { className: 'panel' },
    el(
      'div',
      { className: 'panel-header' },
      el('div', {}, el('h3', { className: 'panel-title' }, 'Cek Cepat Wilayah Pesisir'), el('p', { className: 'panel-subtitle' }, 'Pilih pantai untuk melihat zona bahaya dan jalur aman terdekat di peta.'))
    ),
    el(
      'div',
      { className: 'preset-chips' },
      ...(state.presets.map((p) =>
        el(
          'button',
          {
            type: 'button',
            className: 'preset-btn',
            onclick: () => {
              switchView('map');
              switchTab('location');
              runLocationCheck(p.lat, p.lng);
            },
          },
          p.label
        )
      ))
    )
  );

  quickEl.replaceChildren(recentEqPanel, quickCoastalPanel);
}

function renderVulnerabilityTable(attenuation) {
  const tbody = document.getElementById('vulnerability-tbody');
  tbody.replaceChildren();
  const rows = attenuation?.buildingVulnerability || [];
  if (rows.length === 0) {
    tbody.appendChild(
      el('tr', {}, el('td', { colspan: '3' }, 'Pilih gempa untuk melihat perkiraan dampak pada rumah dan bangunan.'))
    );
    return;
  }

  for (const item of rows) {
    const badgeClass =
      item.susceptibility === 'Tinggi'
        ? 'mono-badge badge-danger'
        : item.susceptibility === 'Sedang'
          ? 'mono-badge badge-warn'
          : 'mono-badge badge-safe';
    tbody.appendChild(
      el(
        'tr',
        {},
        el('td', {}, el('strong', {}, item.structureType), el('div', { className: 'list-card-meta' }, item.codeRef)),
        el('td', {}, el('span', { className: badgeClass }, item.susceptibility)),
        el('td', {}, item.guidance)
      )
    );
  }
}

function renderOfficialInspector(eventData, isScenario = false) {
  const container = document.getElementById('official-event-card');
  container.replaceChildren();

  if (!eventData) {
    container.appendChild(el('div', { className: 'empty-box' }, 'Belum ada kajian gempa yang dimuat.'));
    return;
  }

  const tsunamiBadge = eventData.berpotensi_tsunami
    ? el('span', { className: 'mono-badge badge-danger' }, 'Waspada Tsunami')
    : el('span', { className: 'mono-badge badge-safe' }, 'Aman');

  const descBox = el('div', { className: 'official-html-box' });
  renderSanitizedHtml(descBox, eventData.deskripsiHtml || '<p>Belum ada keterangan tambahan untuk gempa ini.</p>');

  const recoBox = el('div', { className: 'official-html-box' });
  renderSanitizedHtml(recoBox, eventData.rekomendasiHtml || '<p>Tetap tenang dan ikuti arahan resmi PVMBG serta BPBD setempat.</p>');

  const card = el(
    'div',
    { className: 'eq-hero-card' },
    el(
      'div',
      { className: 'list-card-head' },
      el('span', { className: 'mono-badge' }, isScenario ? 'Latihan sejarah gempa' : 'Laporan resmi MAGMA'),
      tsunamiBadge
    ),
    el('h3', { className: 'panel-title' }, eventData.judul),
    el('p', { className: 'panel-subtitle' }, eventData.lokasi || eventData.kota_terdekat || '-'),
    el(
      'div',
      { className: 'eq-metric-row' },
      el('div', { className: 'metric-box' }, el('span', { className: 'metric-label' }, 'Kekuatan'), el('span', { className: 'metric-value' }, `M ${Number(eventData.magnitude).toFixed(1)}`)),
      el('div', { className: 'metric-box' }, el('span', { className: 'metric-label' }, 'Kedalaman'), el('span', { className: 'metric-value' }, `${eventData.kedalaman} km`)),
      el(
        'div',
        { className: 'metric-box' },
        el('span', { className: 'metric-label' }, 'Guncangan pusat'),
        el('span', { className: 'metric-value' }, state.attenuation?.epicenterImpact?.label || '-')
      )
    ),
    el(
      'div',
      { className: 'kv-list' },
      el('div', { className: 'kv-row' }, el('dt', {}, 'Waktu gempa'), el('dd', { className: 'meta-mono' }, `${eventData.local_datetime || '-'} ${eventData.time_zone || ''}`)),
      el('div', { className: 'kv-row' }, el('dt', {}, 'Titik pusat'), el('dd', { className: 'meta-mono' }, `${Number(eventData.latitude).toFixed(2)}, ${Number(eventData.longitude).toFixed(2)}`)),
      eventData.intensitas
        ? el('div', { className: 'kv-row' }, el('dt', {}, 'Getaran terasa'), el('dd', {}, eventData.intensitas))
        : null,
      el('div', { className: 'kv-row' }, el('dt', {}, 'Status tsunami'), el('dd', {}, eventData.berpotensi_tsunami ? 'Berpotensi tsunami — ikuti arahan evakuasi resmi' : 'Aman (tidak berpotensi tsunami)'))
    ),
    el('h4', { className: 'section-mini-title' }, 'Penjelasan kondisi gempa'),
    descBox,
    el('h4', { className: 'section-mini-title' }, 'Saran resmi PVMBG'),
    recoBox,
    el(
      'div',
      { className: 'attribution-box' },
      isScenario
        ? 'Catatan: Latihan simulasi dari gempa masa lalu untuk belajar rute evakuasi — bukan ramalan gempa.'
        : 'Sumber resmi: MAGMA Indonesia, PVMBG. Aplikasi ini bukan kanal peringatan resmi PVMBG.'
    )
  );

  container.appendChild(card);
}

function renderCatalogLists() {
  const eqListEl = document.getElementById('eq-list');
  eqListEl.replaceChildren();

  if (state.earthquakes.length === 0) {
    eqListEl.appendChild(el('div', { className: 'empty-box' }, 'Tidak ada kajian gempa yang sesuai filter pencarian.'));
  } else {
    for (const eq of state.earthquakes) {
      const isSelected = !state.activeScenarioId && state.activeEvent?.id === eq.id;
      const btn = el(
        'button',
        {
          type: 'button',
          className: `list-card${isSelected ? ' is-selected' : ''}`,
          onclick: () => selectEarthquake(eq.id),
        },
        el(
          'div',
          { className: 'list-card-head' },
          el('strong', { className: 'meta-mono' }, `M ${Number(eq.magnitude).toFixed(1)} · ${eq.kedalaman} km`),
          el('span', { className: 'list-card-meta meta-mono' }, eq.local_datetime || '-')
        ),
        el('div', { className: 'list-card-title' }, eq.judul),
        el('div', { className: 'list-card-meta' }, eq.lokasi || eq.kota_terdekat)
      );
      eqListEl.appendChild(btn);
    }
  }

  const scenarioListEl = document.getElementById('scenario-list');
  scenarioListEl.replaceChildren();
  for (const sc of state.scenarios) {
    const isSelected = state.activeScenarioId === sc.id;
    const btn = el(
      'button',
      {
        type: 'button',
        className: `list-card${isSelected ? ' is-selected' : ''}`,
        onclick: () => selectScenario(sc.id),
      },
      el(
        'div',
        { className: 'list-card-head' },
        el('strong', { className: 'meta-mono' }, `M ${Number(sc.magnitude).toFixed(1)} · ${sc.kedalaman} km`),
        el('span', { className: 'mono-badge badge-warn' }, 'Simulasi historis')
      ),
      el('div', { className: 'list-card-title' }, sc.judul),
      el('div', { className: 'list-card-meta' }, sc.lokasi)
    );
    scenarioListEl.appendChild(btn);
  }
}

function renderActiveAnalysis() {
  const badge = document.getElementById('curve-meta-badge');
  if (state.activeEvent) {
    badge.textContent = `M ${Number(state.activeEvent.magnitude).toFixed(1)} · Kedalaman ${state.activeEvent.kedalaman} km`;
  }
  renderOfficialInspector(state.activeEvent, Boolean(state.activeScenarioId));
  renderCatalogLists();
  renderVulnerabilityTable(state.attenuation);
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
      if (!state.activeScenarioId) selectEarthquake(id);
    }
  );
}

function selectEarthquake(id) {
  const found = state.earthquakes.find((item) => item.id === id);
  if (!found) return;
  state.activeScenarioId = '';
  state.activeEvent = found;
  uxTracker.completeTask('t1_inspect_quake');
  uxTracker.advanceFunnel(2);

  fetchEarthquakes({ selected: id })
    .then((res) => {
      state.attenuation = res.attenuation;
      renderActiveAnalysis();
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

  renderActiveAnalysis();
  if (found.defaultCheckPoint) {
    switchTab('location');
    runLocationCheck(found.defaultCheckPoint.lat, found.defaultCheckPoint.lng);
  }
}

function renderLocationAssessment(data) {
  const out = document.getElementById('location-result');
  out.replaceChildren();

  if (!data) return;

  const { hazard, localShaking, evacuationRoute, isOverWater } = data;

  if (isOverWater) {
    const waterCard = el(
      'div',
      { className: 'result-block' },
      el(
        'div',
        { className: 'list-card-head' },
        el('strong', {}, 'Titik Berada di Perairan / Laut'),
        el('span', { className: 'mono-badge' }, 'Area Laut')
      ),
      el(
        'p',
        { className: 'panel-subtitle' },
        'Titik yang Anda pilih berada di perairan atau di luar wilayah daratan. Silakan pilih titik di daratan atau garis pantai untuk melihat zona bahaya dan jalur aman jalan kaki.'
      )
    );
    out.append(waterCard);
    return;
  }

  const officialCard = el(
    'div',
    { className: 'result-block' },
    el(
      'div',
      { className: 'list-card-head' },
      el('strong', {}, 'Status Wilayah Anda (Data Resmi)'),
      el('span', { className: data.mode === 'live' ? 'mono-badge badge-safe' : 'mono-badge' }, data.mode === 'live' ? 'Resmi PVMBG' : 'Mode Latihan')
    ),
    el(
      'dl',
      { className: 'kv-list' },
      el('div', { className: 'kv-row' }, el('dt', {}, 'Daerah'), el('dd', {}, `${hazard?.kab_kota || '-'}, ${hazard?.provinsi || '-'}`)),
      el('div', { className: 'kv-row' }, el('dt', {}, 'Zona Tsunami'), el('dd', {}, hazard?.tsunami ? (hazard.tsunami.unsur || hazard.tsunami.level || hazard.tsunami.keterangan || 'Masuk wilayah rawan tsunami — kenali jalur aman') : 'Aman (di luar zona rawan tsunami)')),
      el('div', { className: 'kv-row' }, el('dt', {}, 'Zona Gempa'), el('dd', {}, hazard?.earthquake?.kelas || hazard?.earthquake?.remark || hazard?.earthquake?.namobj || 'Lihat peta lapisan gempa resmi')),
      el('div', { className: 'kv-row' }, el('dt', {}, 'Risiko Longsor'), el('dd', {}, hazard?.ground_movement?.unsur || hazard?.ground_movement?.keterangan || hazard?.ground_movement?.zona || 'Rendah / di luar zona utama')),
      el('div', { className: 'kv-row' }, el('dt', {}, 'Zona Gunung Api'), el('dd', {}, hazard?.volcano ? (hazard.volcano.namobj || hazard.volcano.nama || 'Masuk zona bahaya gunung api') : 'Aman (di luar zona bahaya gunung api)'))
    )
  );

  const shakingBadgeClass = localShaking?.mmiLevel >= 6
    ? 'mono-badge badge-danger'
    : localShaking?.mmiLevel >= 4
      ? 'mono-badge badge-warn'
      : 'mono-badge badge-safe';

  const shakingCard = localShaking
    ? el(
        'div',
        { className: 'result-block' },
        el(
          'div',
          { className: 'list-card-head' },
          el('strong', {}, 'Perkiraan getaran di lokasi Anda'),
          el('span', { className: shakingBadgeClass }, localShaking.label)
        ),
        el(
          'dl',
          { className: 'kv-list' },
          el('div', { className: 'kv-row' }, el('dt', {}, 'Jarak dari pusat gempa'), el('dd', { className: 'meta-mono' }, `${localShaking.distanceKm} km`)),
          el('div', { className: 'kv-row' }, el('dt', {}, 'Tingkat getaran'), el('dd', {}, localShaking.label)),
          el('div', { className: 'kv-row' }, el('dt', {}, 'Dampak yang dirasakan'), el('dd', {}, localShaking.damageBand))
        ),
        el('p', { className: 'section-mini-note' }, 'Perkiraan pendamping dari kejadian gempa aktif, bukan peringatan resmi PVMBG.')
      )
    : null;

  const route = evacuationRoute;
  const routeSteps = el('ol', { className: 'step-list' });
  for (const s of route.steps || []) {
    routeSteps.appendChild(el('li', {}, s));
  }

  const evacCard = el(
    'div',
    { className: 'result-block' },
    el(
      'div',
      { className: 'list-card-head' },
      el('strong', {}, 'Jalur Evakuasi Aman Terdekat'),
      el(
        'span',
        { className: route.meets202020 ? 'mono-badge badge-safe' : 'mono-badge badge-warn' },
        route.meets202020 ? 'Aman < 20 menit' : 'Perlu berangkat lebih cepat (> 20 menit)'
      )
    ),
    el(
      'dl',
      { className: 'kv-list' },
      el('div', { className: 'kv-row' }, el('dt', {}, 'Titik aman tujuan'), el('dd', {}, `${route.safeZone.name} (ketinggian ~${route.safeZone.elevationM} meter)`)),
      el('div', { className: 'kv-row' }, el('dt', {}, 'Jarak jalan kaki'), el('dd', { className: 'meta-mono' }, `${route.distanceKm} km (${route.distanceMeters} m)`)),
      el('div', { className: 'kv-row' }, el('dt', {}, 'Waktu tempuh dewasa'), el('dd', { className: 'meta-mono' }, `${route.etaMinutesAdult} menit`)),
      el('div', { className: 'kv-row' }, el('dt', {}, 'Waktu tempuh lansia / anak'), el('dd', { className: 'meta-mono' }, `${route.etaMinutesVulnerable} menit`)),
      el('div', { className: 'kv-row' }, el('dt', {}, 'Peta rute'), el('dd', {}, route.hasRoadGeometry ? 'Mengikuti jalur jalan terdekat' : 'Gunakan tombol Google Maps di bawah'))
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
      : null,
    el('p', { className: 'section-mini-note' }, route.rule202020Status),
    routeSteps
  );

  out.append(...[officialCard, shakingCard, evacCard].filter(Boolean));
}

async function runLocationCheck(lat, lng) {
  document.getElementById('input-lat').value = Number(lat).toFixed(4);
  document.getElementById('input-lng').value = Number(lng).toFixed(4);
  const out = document.getElementById('location-result');
  out.replaceChildren(el('div', { className: 'empty-box' }, 'Memeriksa zonasi MAGMA dan menghitung rute evakuasi...'));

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
    out.replaceChildren(el('div', { className: 'empty-box' }, `Gagal memeriksa lokasi: ${err.message}`));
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

function renderMultihazard(data) {
  state.multihazard = data;
  const statStrip = document.getElementById('volcano-stat-strip');
  statStrip.replaceChildren();
  const levels = data?.volcanoStatusDate?.latest || [];
  const sortedLevels = [...levels].sort((a, b) => b.level - a.level);

  for (const lvl of sortedLevels) {
    statStrip.appendChild(
      el(
        'div',
        { className: 'stat-card' },
        el('div', { className: 'stat-card-label' }, lvl.status),
        el('div', { className: 'stat-card-num' }, String(lvl.jumlah ?? 0))
      )
    );
  }

  renderVolcanoList();

  const venVona = document.getElementById('ven-vona-cards');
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

  renderGroundMovementList(data.groundMovements || []);

  const pressCap = document.getElementById('press-cap-list');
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

function renderVolcanoList() {
  const listEl = document.getElementById('volcano-status-list');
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
        onClick: () =>
          openNewsDetailModal({
            badge: 'Laporan Gerakan Tanah PVMBG',
            title: gm.judul,
            subtitle: `${gm.kabupaten_kota || '-'}, ${gm.provinsi || '-'} · ${gm.local_datetime || '-'}`,
            imageUrl: gm.thumbnail || '',
            sections: [
              { heading: 'Deskripsi Kejadian / Pemeriksaan', text: gm.deskripsi || '-' },
              { heading: 'Kondisi Kerentanan', text: gm.kerentanan || '' },
              { heading: 'Kesimpulan & Rekomendasi', text: gm.rekomendasi || '-' },
            ],
            externalUrl: gm.share?.url || '',
          }),
      })
    );
  }
}

function renderChecklist() {
  const wrap = document.getElementById('bag-checklist');
  wrap.replaceChildren();
  let checkedCount = 0;

  for (const item of CHECKLIST_ITEMS) {
    const isChecked = Boolean(state.checklist[item.id]);
    if (isChecked) checkedCount += 1;
    const cb = el('input', {
      type: 'checkbox',
      checked: isChecked,
      onchange: (e) => {
        state.checklist[item.id] = e.target.checked;
        localStorage.setItem('gema_checklist', JSON.stringify(state.checklist));
        authController?.syncProfile({ checklist: state.checklist }).catch(() => {});
        renderChecklist();
      },
    });
    wrap.appendChild(el('label', { className: 'check-item' }, cb, el('span', {}, item.label)));
  }

  document.getElementById('checklist-progress').textContent = `${checkedCount} dari ${CHECKLIST_ITEMS.length} perlengkapan ditandai`;
}

function loadUxView() {}

function syncMapModeButtons() {
  const viewMap = document.getElementById('view-map');
  const mapPanel = document.getElementById('map-panel');
  const fsBtn = document.getElementById('btn-mode-fullscreen');
  const fsLabel = document.getElementById('fullscreen-btn-label');

  if (viewMap) {
    viewMap.dataset.mapMode = state.mapMode;
  }
  if (mapPanel) {
    mapPanel.classList.toggle('is-map-fullscreen', state.mapMode === 'fullscreen');
  }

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
      iconHolder.replaceChildren(createLucideSvg(ICON_MAP[iconName], 16));
    }
    fsLabel.textContent = isFs ? 'Keluar Penuh' : 'Layar Penuh';
  }
}

function setMapMode(nextMode) {
  const mapPanel = document.getElementById('map-panel');
  const targetMode = ['theater', 'fullscreen'].includes(nextMode) ? nextMode : 'theater';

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

function renderComplianceView(statusData) {
  const container = document.getElementById('compliance-content');
  container.replaceChildren();
  if (!statusData) return;

  const gw = statusData.gateway;
  const sec = statusData.securityPosture;
  const stream = state.streamStatus || {};
  const streamLabel =
    stream.mode === 'live' && !stream.stale
      ? 'Data Resmi Aktif (Streaming 60 detik)'
      : stream.mode === 'live' && stream.stale
        ? 'Data Tersimpan (Cache)'
        : 'Mode Latihan / Cadangan';

  const syncNowBtn = el(
    'button',
    {
      type: 'button',
      className: 'btn btn-secondary btn-sm',
      onclick: async () => {
        const now = Date.now();
        if (now - state.lastManualRefreshAt < 15_000) return;
        state.lastManualRefreshAt = now;
        syncNowBtn.disabled = true;
        syncNowBtn.textContent = 'Menyinkronkan...';
        await loadInitialData(true);
        await loadMultihazard(true);
        syncNowBtn.textContent = 'Sinkronkan Data Sekarang';
        setTimeout(() => {
          syncNowBtn.disabled = false;
        }, 15_000);
      },
    },
    'Sinkronkan Data Sekarang'
  );

  const settingsPanel = el(
    'article',
    { className: 'panel' },
    el('div', { className: 'panel-header' }, el('h2', { className: 'panel-title' }, 'Pengaturan & Status Aliran Data')),
    el(
      'dl',
      { className: 'kv-list' },
      el('div', { className: 'kv-row' }, el('dt', {}, 'Status data'), el('dd', {}, streamLabel)),
      el(
        'div',
        { className: 'kv-row' },
        el('dt', {}, 'Terakhir diperbarui'),
        el('dd', { className: 'meta-mono' }, stream.updatedAt ? formatTimeDisplay(stream.updatedAt) : 'Mode latihan')
      ),
      el('div', { className: 'kv-row' }, el('dt', {}, 'Pembaruan otomatis'), el('dd', {}, 'Streaming otomatis tiap 60 detik'))
    ),
    el(
      'div',
      { className: 'btn-row' },
      syncNowBtn,
      el(
        'button',
        {
          type: 'button',
          className: 'btn btn-secondary btn-sm',
          onclick: () => applyTheme(state.theme === 'dark' ? 'light' : 'dark'),
        },
        state.theme === 'dark' ? 'Ganti ke Mode Terang' : 'Ganti ke Mode Gelap'
      )
    )
  );

  const gatewayPanel = el(
    'article',
    { className: 'panel' },
    el('div', { className: 'panel-header' }, el('h2', { className: 'panel-title' }, 'Status Gateway API MAGMA (Perlindungan Kredensial)')),
    el(
      'dl',
      { className: 'kv-list' },
      el('div', { className: 'kv-row' }, el('dt', {}, 'Mode operasi'), el('dd', { className: 'meta-mono' }, gw.dataMode)),
      el('div', { className: 'kv-row' }, el('dt', {}, 'Kredensial terpasang di server'), el('dd', {}, gw.credentialsConfigured ? 'Ya (tersembunyi dari klien)' : 'Belum diisi')),
      el('div', { className: 'kv-row' }, el('dt', {}, 'Bearer token tersimpan'), el('dd', {}, gw.tokenCached ? `Aktif (exp ${gw.tokenExpiresAt || '-'})` : 'Belum ada di cache')),
      el('div', { className: 'kv-row' }, el('dt', {}, 'Sisa cooldown login (maks 1x/jam)'), el('dd', { className: 'meta-mono' }, `${gw.loginCooldownRemainingSec} detik`)),
      el('div', { className: 'kv-row' }, el('dt', {}, 'Anggaran keluar (60 detik terakhir)'), el('dd', { className: 'meta-mono' }, `${gw.outboundRequestsLastMin} / ${gw.outboundLimitPerMin} req (batas MAGMA 60)`)),
      el('div', { className: 'kv-row' }, el('dt', {}, 'Cache hit / Fallback'), el('dd', { className: 'meta-mono' }, `${gw.cacheHits} hit · ${gw.fallbackCount} fallback`)),
      gw.lastWafSupportId
        ? el('div', { className: 'kv-row' }, el('dt', {}, 'WAF Support ID terakhir'), el('dd', { className: 'meta-mono' }, gw.lastWafSupportId))
        : null,
      gw.lastUpstreamError
        ? el('div', { className: 'kv-row' }, el('dt', {}, 'Diagnostik jaringan terakhir'), el('dd', {}, gw.lastUpstreamError))
        : null
    )
  );

  const securityPanel = el(
    'article',
    { className: 'panel' },
    el('div', { className: 'panel-header' }, el('h2', { className: 'panel-title' }, 'Postur Keamanan & Kepatuhan Peraturan 2026')),
    el(
      'ul',
      { className: 'step-list' },
      el('li', {}, `Autentikasi server-side wajib: ${sec.serverSideAuthOnly ? 'Aktif' : 'Nonaktif'} (Secret key tidak pernah dikirim ke browser).`),
      el('li', {}, `Proteksi login 1x/jam & penghormatan header Retry-After: ${sec.oneHourLoginCooldown ? 'Aktif' : 'Nonaktif'}.`),
      el('li', {}, `Autentikasi akun opsional: Google OIDC (JWKS RS256 ${sec.googleOAuthReady ? 'terpasang' : 'siap aktif'}), PBKDF2-SHA256 Email, & Mode Tamu.`),
      el('li', {}, `Same-origin CSRF guard, cookie HttpOnly SameSite=Lax, Content Security Policy ketat, & sanitasi HTML PVMBG aktif.`),
      el('li', {}, `Larangan prakiraan/ubah status resmi PVMBG: Terpenuhi (perkiraan guncangan & rute diberi label Estimasi Pendamping).`)
    )
  );

  const componentsPanel = el(
    'article',
    { className: 'panel' },
    el('div', { className: 'panel-header' }, el('h2', { className: 'panel-title' }, 'Daftar Komponen Perangkat Lunak Terbuka (Bab 10)')),
    el(
      'div',
      { className: 'table-wrap' },
      el(
        'table',
        { className: 'data-table' },
        el('thead', {}, el('tr', {}, el('th', {}, 'Komponen'), el('th', {}, 'Lisensi'), el('th', {}, 'Kegunaan'))),
        el(
          'tbody',
          {},
          el('tr', {}, el('td', {}, 'Node.js, Express v5 & Workers Web Crypto'), el('td', { className: 'meta-mono' }, 'MIT / Web Standard'), el('td', {}, 'Backend API gateway, proxy cache MAGMA & autentikasi PBKDF2/JWKS')),
          el('tr', {}, el('td', {}, 'Leaflet v1.9'), el('td', { className: 'meta-mono' }, 'BSD-2-Clause'), el('td', {}, 'Peta interaktif & overlay WMS PVMBG')),
          el('tr', {}, el('td', {}, 'Lucide'), el('td', { className: 'meta-mono' }, 'ISC'), el('td', {}, 'Ikon vektor antarmuka')),
          el('tr', {}, el('td', {}, 'Source Serif 4, Public Sans & IBM Plex Mono'), el('td', { className: 'meta-mono' }, 'OFL-1.1'), el('td', {}, 'Tipografi atlas geologi USGS/GeoNet & angka tabular')),
          el('tr', {}, el('td', {}, 'OpenStreetMap & OSRM'), el('td', { className: 'meta-mono' }, 'ODbL / BSD-2'), el('td', {}, 'Peta dasar terbuka dan rute pejalan kaki'))
        )
      )
    )
  );

  const aiPanel = el(
    'article',
    { className: 'panel' },
    el('div', { className: 'panel-header' }, el('h2', { className: 'panel-title' }, 'Keterbukaan Asisten AI & Metodologi Evaluasi UX (Bab 8 & 9)')),
    el(
      'p',
      { className: 'panel-subtitle' },
      'Pengembangan aplikasi ini dibantu oleh asisten pemrograman AI (Google Antigravity) untuk perancangan arsitektur gateway, antarmuka atlas geologi v2 (USGS/GeoNet & anti-slop-design), modul metrik UX perilaku & sikap, uji keamanan OWASP lokal, dan penyusunan dokumentasi teknis. Seluruh kode sumber dan kerentanan telah diperiksa oleh tim pengembang.'
    ),
    el(
      'div',
      { className: 'attribution-box' },
      'Sumber data kebencanaan: MAGMA Indonesia, PVMBG. Aplikasi ini bukan kanal peringatan resmi PVMBG.'
    )
  );

  container.append(settingsPanel, gatewayPanel, securityPanel, componentsPanel, aiPanel);
}

function switchView(viewName, { fromTour = false } = {}) {
  state.activeView = viewName;
  const titleEl = document.getElementById('active-view-title');
  const nextTitle = VIEW_TITLES[viewName] ?? '';
  if (titleEl) {
    titleEl.textContent = nextTitle;
    titleEl.hidden = !nextTitle;
  }

  for (const btn of document.querySelectorAll('.nav-item[data-view]')) {
    const active = btn.dataset.view === viewName;
    btn.classList.toggle('is-active', active);
    if (active) {
      btn.setAttribute('aria-current', 'page');
    } else {
      btn.removeAttribute('aria-current');
    }
  }

  for (const sec of document.querySelectorAll('.view-section')) {
    sec.hidden = sec.id !== `view-${viewName}`;
  }

  if (viewName === 'dashboard') {
    renderDashboard();
  } else if (viewName === 'map') {
    setTimeout(() => mapController.invalidateSize(), 60);
  } else if (viewName === 'multihazard') {
    if (!fromTour) {
      uxTracker.trackFeature('multihazard');
      uxTracker.completeTask('t3_explore_wms_or_multihazard');
      uxTracker.advanceFunnel(4);
    }
    if (!state.multihazard) loadMultihazard();
  } else if (viewName === 'compliance') {
    loadSystemStatus();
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
    renderDashboard();
    mapController.renderWmsControls(
      document.getElementById('wms-layer-list'),
      statusData.wmsLayers,
      statusData.gateway?.dataMode,
      (iconName) => createLucideSvg(ICON_MAP[iconName] || Layers, 18)
    );
    renderComplianceView(statusData);
    if (!state.multihazard) {
      loadMultihazard(false);
    }
  } catch (err) {
    uxTracker.recordError();
    updateTopbarStatus({
      mode: 'demo',
      stale: true,
      source: 'MAGMA Indonesia, PVMBG',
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
      for (const p of prov.provinces) {
        select.appendChild(el('option', { value: p.id }, p.name));
      }
    }
  } catch (err) {
    uxTracker.recordError();
    document.getElementById('volcano-status-list').replaceChildren(
      el('div', { className: 'empty-box' }, `Data multi-bencana sementara tidak tersedia: ${err.message}`)
    );
  }
}

async function loadSystemStatus() {
  try {
    const statusData = await fetchSystemStatus();
    state.systemStatus = statusData;
    renderComplianceView(statusData);
  } catch {
    // Keep last known status.
  }
}

function renderPresets(presets) {
  const wrap = document.getElementById('coastal-presets');
  wrap.replaceChildren();
  for (const p of presets) {
    wrap.appendChild(
      el(
        'button',
        {
          type: 'button',
          className: 'preset-btn',
          onclick: () => runLocationCheck(p.lat, p.lng),
        },
        p.label
      )
    );
  }
}

// Initialize Map, Auth, Tour & Dialogs
hydrateStaticIcons(document);

const mapController = new HazardMapController(document.getElementById('hazard-map'), {
  onMapPick: (lat, lng) => {
    document.getElementById('map-pick-label').textContent = 'Cek Titik di Peta';
    switchTab('location');
    runLocationCheck(lat, lng);
  },
});
applyTheme(state.theme);
const posterCarousel = createPosterCarousel(document.getElementById('dashboard-poster-carousel'));
renderChecklist();
renderDashboard();
updateTaskRibbon(uxTracker.getSnapshot());

const guideDialog = document.getElementById('guide-dialog');
function openGuideDialog() {
  renderChecklist();
  guideDialog?.showModal();
}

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
    if (isAuth && auth.user.checklist && Object.keys(auth.user.checklist).length > 0) {
      state.checklist = { ...state.checklist, ...auth.user.checklist };
      localStorage.setItem('gema_checklist', JSON.stringify(state.checklist));
      renderChecklist();
      renderDashboard();
    }
  },
});

// Bind Navigation & UI Actions
for (const btn of document.querySelectorAll('.nav-item[data-view]')) {
  btn.addEventListener('click', () => switchView(btn.dataset.view));
}

for (const btn of document.querySelectorAll('.tab-btn[data-tab]')) {
  btn.addEventListener('click', () => switchTab(btn.dataset.tab));
}

document.getElementById('btn-toggle-theme').addEventListener('click', () => {
  applyTheme(state.theme === 'dark' ? 'light' : 'dark');
});

document.getElementById('btn-open-guide')?.addEventListener('click', openGuideDialog);
document.getElementById('btn-close-guide')?.addEventListener('click', () => guideDialog?.close());
guideDialog?.addEventListener('click', (e) => {
  if (e.target === guideDialog) guideDialog.close();
});

const detailDialog = document.getElementById('detail-dialog');
document.getElementById('btn-close-detail').addEventListener('click', () => detailDialog.close());
detailDialog.addEventListener('click', (e) => {
  if (e.target === detailDialog) detailDialog.close();
});

document.getElementById('btn-toggle-layers').addEventListener('click', () => {
  const drawer = document.getElementById('wms-drawer');
  drawer.hidden = !drawer.hidden;
  if (!drawer.hidden) {
    uxTracker.trackFeature('map_wms');
    uxTracker.completeTask('t3_explore_wms_or_multihazard');
    uxTracker.advanceFunnel(4);
  }
});
document.getElementById('btn-close-wms').addEventListener('click', () => {
  document.getElementById('wms-drawer').hidden = true;
});
document.getElementById('wms-opacity').addEventListener('input', (e) => {
  mapController.setWmsOpacity(e.target.value);
});

const toggleMapPick = () => {
  const next = !mapController.pickMode;
  mapController.setPickMode(next);
  document.getElementById('map-pick-label').textContent = next ? 'Klik titik pada peta...' : 'Cek Titik di Peta';
};
document.getElementById('btn-map-pick').addEventListener('click', toggleMapPick);
document.getElementById('btn-pick-from-tab').addEventListener('click', () => {
  mapController.setPickMode(true);
  document.getElementById('map-pick-label').textContent = 'Klik titik pada peta...';
});

for (const modeBtn of document.querySelectorAll('.map-mode-btn[data-map-mode]')) {
  modeBtn.addEventListener('click', () => {
    const requested = modeBtn.dataset.mapMode;
    if (requested === 'fullscreen' && state.mapMode === 'fullscreen') {
      setMapMode('theater');
    } else {
      setMapMode(requested);
    }
  });
}

document.addEventListener('fullscreenchange', () => {
  const mapPanel = document.getElementById('map-panel');
  if (!document.fullscreenElement && state.mapMode === 'fullscreen' && mapPanel) {
    state.mapMode = 'theater';
    syncMapModeButtons();
    chatWidget?.setHiddenForFullscreen(false);
    setTimeout(() => mapController.invalidateSize(), 120);
  }
});

document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && state.mapMode === 'fullscreen' && !document.fullscreenElement) {
    setMapMode('theater');
  }
});

document.getElementById('btn-gps-check').addEventListener('click', () => {
  if (!navigator.geolocation) {
    document.getElementById('location-result').replaceChildren(
      el('div', { className: 'empty-box' }, 'Browser ini tidak mendukung geolokasi. Gunakan tombol klik peta atau contoh pesisir.')
    );
    return;
  }
  navigator.geolocation.getCurrentPosition(
    (pos) => runLocationCheck(pos.coords.latitude, pos.coords.longitude),
    (err) => {
      uxTracker.recordError();
      document.getElementById('location-result').replaceChildren(
        el('div', { className: 'empty-box' }, `Izin lokasi tidak diperoleh (${err.message}). Gunakan titik peta atau contoh wilayah pesisir di atas.`)
      );
    },
    { enableHighAccuracy: true, timeout: 8000 }
  );
});

document.getElementById('coord-form').addEventListener('submit', (e) => {
  e.preventDefault();
  const lat = Number(document.getElementById('input-lat').value);
  const lng = Number(document.getElementById('input-lng').value);
  if (Number.isFinite(lat) && Number.isFinite(lng)) {
    runLocationCheck(lat, lng);
  }
});

document.getElementById('eq-filter-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const search = document.getElementById('eq-search-input').value.trim();
  const startDate = document.getElementById('eq-start-date').value;
  const endDate = document.getElementById('eq-end-date').value;
  try {
    const data = await fetchEarthquakes({ search, startDate, endDate });
    state.activeScenarioId = '';
    state.earthquakes = data.items || [];
    state.activeEvent = eqFirstOrNull(data);
    state.attenuation = data.attenuation;
    renderActiveAnalysis();
  } catch {
    uxTracker.recordError();
  }
});

function eqFirstOrNull(data) {
  return data.activeEvent || state.earthquakes[0] || null;
}

document.getElementById('volcano-level-filter').addEventListener('change', renderVolcanoList);

document.getElementById('gm-province-filter').addEventListener('change', async (e) => {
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
