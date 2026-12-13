import './styles.css';
import {
  AlertTriangle,
  BookOpen,
  Check,
  Compass,
  Layers,
  LocateFixed,
  Map as MapIcon,
  Moon,
  Mountain,
  RefreshCw,
  ShieldCheck,
  Sun,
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
import { createLucideSvg, el, formatTimeDisplay, renderSanitizedHtml } from './dom.js';
import { HazardMapController } from './mapController.js';
import { initTourDialog } from './tour.js';

const ICON_MAP = {
  Map: MapIcon,
  Mountain,
  Compass,
  ShieldCheck,
  BookOpen,
  AlertTriangle,
  Moon,
  Sun,
  RefreshCw,
  Layers,
  LocateFixed,
  X,
  Check,
};

const VIEW_TITLES = {
  map: 'Peta & Analisis Dampak Gempa',
  multihazard: 'Pemantauan Multi-Bencana PVMBG',
  evacuation: 'Panduan Evakuasi & Kesiapsiagaan',
  compliance: 'Status Gateway API, Keamanan & Lisensi',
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
  activeView: 'map',
  activeTab: 'official',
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
  lastManualRefreshAt: 0,
  checklist: JSON.parse(localStorage.getItem('gema_checklist') || '{}'),
};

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

function updateTopbarStatus({ mode, stale, updatedAt, source, disclaimer, diagnostic }) {
  const modeChip = document.getElementById('mode-chip');
  const modeText = document.getElementById('mode-text');
  const updatedEl = document.getElementById('updated-at-text');
  const sourceEl = document.getElementById('source-attribution');
  const noticeEl = document.getElementById('global-notice');

  modeChip.classList.remove('is-live', 'is-demo', 'is-stale');
  if (mode === 'live' && !stale) {
    modeChip.classList.add('is-live');
    modeText.textContent = 'API MAGMA langsung';
  } else if (mode === 'live' && stale) {
    modeChip.classList.add('is-stale');
    modeText.textContent = 'Data cache (tertahan)';
  } else {
    modeChip.classList.add('is-demo');
    modeText.textContent = 'Mode simulasi / fallback';
  }

  updatedEl.textContent = updatedAt ? `Pembaruan: ${formatTimeDisplay(updatedAt)}` : 'Pembaruan: Data simulasi';
  if (source) {
    sourceEl.textContent = `Sumber: ${source}`;
  }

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

function renderVulnerabilityTable(attenuation) {
  const tbody = document.getElementById('vulnerability-tbody');
  tbody.replaceChildren();
  const rows = attenuation?.buildingVulnerability || [];
  if (rows.length === 0) {
    tbody.appendChild(
      el('tr', {}, el('td', { colspan: '3' }, 'Pilih kejadian gempa untuk melihat analisis tipologi bangunan.'))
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
    ? el('span', { className: 'mono-badge badge-danger' }, 'Berpotensi tsunami')
    : el('span', { className: 'mono-badge badge-safe' }, 'Tidak berpotensi tsunami');

  const descBox = el('div', { className: 'official-html-box' });
  renderSanitizedHtml(descBox, eventData.deskripsiHtml || '<p>Tidak ada deskripsi tambahan.</p>');

  const recoBox = el('div', { className: 'official-html-box' });
  renderSanitizedHtml(recoBox, eventData.rekomendasiHtml || '<p>Ikuti arahan resmi PVMBG dan BPBD setempat.</p>');

  const card = el(
    'div',
    { className: 'eq-hero-card' },
    el(
      'div',
      { className: 'list-card-head' },
      el('span', { className: 'mono-badge' }, isScenario ? 'Skenario latihan historis' : 'Kajian resmi MAGMA'),
      tsunamiBadge
    ),
    el('h3', { className: 'panel-title' }, eventData.judul),
    el('p', { className: 'panel-subtitle' }, eventData.lokasi || eventData.kota_terdekat || '-'),
    el(
      'div',
      { className: 'eq-metric-row' },
      el('div', { className: 'metric-box' }, el('span', { className: 'metric-label' }, 'Magnitudo'), el('span', { className: 'metric-value' }, `M ${Number(eventData.magnitude).toFixed(1)}`)),
      el('div', { className: 'metric-box' }, el('span', { className: 'metric-label' }, 'Kedalaman'), el('span', { className: 'metric-value' }, `${eventData.kedalaman} km`)),
      el(
        'div',
        { className: 'metric-box' },
        el('span', { className: 'metric-label' }, 'Estimasi MMI pusat'),
        el('span', { className: 'metric-value' }, state.attenuation?.epicenterImpact?.roman || '-')
      )
    ),
    el(
      'div',
      { className: 'kv-list' },
      el('div', { className: 'kv-row' }, el('dt', {}, 'Waktu kejadian'), el('dd', { className: 'meta-mono' }, `${eventData.local_datetime || '-'} ${eventData.time_zone || ''}`)),
      el('div', { className: 'kv-row' }, el('dt', {}, 'Koordinat pusat'), el('dd', { className: 'meta-mono' }, `${Number(eventData.latitude).toFixed(2)}, ${Number(eventData.longitude).toFixed(2)}`)),
      eventData.intensitas
        ? el('div', { className: 'kv-row' }, el('dt', {}, 'Intensitas tercatat'), el('dd', {}, eventData.intensitas))
        : null
    ),
    el('h4', { className: 'section-mini-title' }, 'Deskripsi kajian'),
    descBox,
    el('h4', { className: 'section-mini-title' }, 'Rekomendasi resmi PVMBG'),
    recoBox,
    el(
      'div',
      { className: 'attribution-box' },
      isScenario
        ? 'Catatan: Skenario latihan historis untuk edukasi evakuasi — bukan prakiraan atau peringatan resmi PVMBG.'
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
  fetchEarthquakes({ selected: id })
    .then((res) => {
      state.attenuation = res.attenuation;
      renderActiveAnalysis();
      if (state.locationAssessment?.coordinates) {
        runLocationCheck(state.locationAssessment.coordinates.lat, state.locationAssessment.coordinates.lng);
      }
    })
    .catch(() => {});
}

function selectScenario(id) {
  const found = state.scenarios.find((s) => s.id === id);
  if (!found) return;
  state.activeScenarioId = id;
  state.activeEvent = found;
  state.attenuation = found.attenuation;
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

  const { hazard, localShaking, evacuationRoute } = data;
  const officialCard = el(
    'div',
    { className: 'result-block' },
    el(
      'div',
      { className: 'list-card-head' },
      el('strong', {}, 'Zonasi resmi MAGMA (my-location)'),
      el('span', { className: 'mono-badge' }, data.mode === 'live' ? 'Resmi PVMBG' : 'Simulasi')
    ),
    el(
      'dl',
      { className: 'kv-list' },
      el('div', { className: 'kv-row' }, el('dt', {}, 'Wilayah'), el('dd', {}, `${hazard?.kab_kota || '-'}, ${hazard?.provinsi || '-'}`)),
      el('div', { className: 'kv-row' }, el('dt', {}, 'Zona Tsunami'), el('dd', {}, hazard?.tsunami ? (hazard.tsunami.unsur || hazard.tsunami.level || hazard.tsunami.keterangan || 'Tercatat dalam KRB Tsunami') : 'Tidak berada di poligon KRB Tsunami')),
      el('div', { className: 'kv-row' }, el('dt', {}, 'KRB Gempa'), el('dd', {}, hazard?.earthquake?.kelas || hazard?.earthquake?.remark || hazard?.earthquake?.namobj || 'Informasi tersedia di layer WMS')),
      el('div', { className: 'kv-row' }, el('dt', {}, 'Gerakan Tanah'), el('dd', {}, hazard?.ground_movement?.unsur || hazard?.ground_movement?.keterangan || hazard?.ground_movement?.zona || 'Rendah / di luar zona utama')),
      el('div', { className: 'kv-row' }, el('dt', {}, 'KRB Gunung Api'), el('dd', {}, hazard?.volcano ? `${hazard.volcano.namobj || hazard.volcano.nama || 'KRB'} (Indeks ${hazard.volcano.indga ?? '-'})` : 'Di luar KRB Gunung Api'))
    )
  );

  const shakingCard = localShaking
    ? el(
        'div',
        { className: 'result-block' },
        el(
          'div',
          { className: 'list-card-head' },
          el('strong', {}, 'Estimasi guncangan di titik Anda'),
          el('span', { className: 'mono-badge badge-warn' }, `MMI ${localShaking.roman}`)
        ),
        el(
          'dl',
          { className: 'kv-list' },
          el('div', { className: 'kv-row' }, el('dt', {}, 'Jarak dari episenter'), el('dd', { className: 'meta-mono' }, `${localShaking.distanceKm} km`)),
          el('div', { className: 'kv-row' }, el('dt', {}, 'Estimasi PGA'), el('dd', { className: 'meta-mono' }, `${localShaking.pgaG} g (${localShaking.pgaGal} gal)`)),
          el('div', { className: 'kv-row' }, el('dt', {}, 'Waktu tiba P / S'), el('dd', { className: 'meta-mono' }, `${localShaking.pWaveSec}s / ${localShaking.sWaveSec}s`)),
          el('div', { className: 'kv-row' }, el('dt', {}, 'Interpretasi skala'), el('dd', {}, `${localShaking.label} — ${localShaking.damageBand}`))
        ),
        el('p', { className: 'section-mini-note' }, 'Model estimasi turunan dari kajian aktif, bukan peringatan resmi PVMBG.')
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
      el('strong', {}, 'Rute evakuasi tsunami ke titik tinggi'),
      el(
        'span',
        { className: route.meets202020 ? 'mono-badge badge-safe' : 'mono-badge badge-warn' },
        route.meets202020 ? 'Sesuai 20-20-20' : '> 20 menit'
      )
    ),
    el(
      'dl',
      { className: 'kv-list' },
      el('div', { className: 'kv-row' }, el('dt', {}, 'Tujuan aman (TES)'), el('dd', {}, `${route.safeZone.name} (~${route.safeZone.elevationM} mdpl)`)),
      el('div', { className: 'kv-row' }, el('dt', {}, 'Jarak tempuh'), el('dd', { className: 'meta-mono' }, `${route.distanceKm} km (${route.distanceMeters} m)`)),
      el('div', { className: 'kv-row' }, el('dt', {}, 'Waktu jalan kaki dewasa'), el('dd', { className: 'meta-mono' }, `${route.etaMinutesAdult} menit`)),
      el('div', { className: 'kv-row' }, el('dt', {}, 'Waktu jalan kaki lansia/anak'), el('dd', { className: 'meta-mono' }, `${route.etaMinutesVulnerable} menit`)),
      el('div', { className: 'kv-row' }, el('dt', {}, 'Sumber jalur'), el('dd', {}, route.routingSource === 'osrm-foot' ? 'Jaringan jalan terbuka OSRM' : 'Koridor geodetik (fallback offline)'))
    ),
    el('p', { className: 'section-mini-note' }, route.rule202020Status),
    routeSteps
  );

  out.append(officialCard, shakingCard, evacCard);
}

async function runLocationCheck(lat, lng) {
  document.getElementById('input-lat').value = Number(lat).toFixed(4);
  document.getElementById('input-lng').value = Number(lng).toFixed(4);
  const out = document.getElementById('location-result');
  out.replaceChildren(el('div', { className: 'empty-box' }, 'Memeriksa zonasi MAGMA dan menghitung rute evakuasi...'));

  try {
    const data = await fetchLocationAssessment({
      lat,
      lng,
      eqId: state.activeScenarioId ? '' : state.activeEvent?.id || '',
      scenarioId: state.activeScenarioId || '',
    });
    state.locationAssessment = data;
    renderLocationAssessment(data);
    mapController.renderEvacuationAssessment(data);
    renderAttenuationChart(
      document.getElementById('attenuation-chart-wrap'),
      state.attenuation,
      data.localShaking || null
    );
  } catch (err) {
    out.replaceChildren(el('div', { className: 'empty-box' }, `Gagal memeriksa lokasi: ${err.message}`));
  }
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
    venVona.appendChild(
      el(
        'div',
        { className: 'result-block' },
        el('div', { className: 'list-card-head' }, el('strong', {}, `VEN: ${ven.nama_gunung_api}`), el('span', { className: 'mono-badge' }, ven.tingkat_aktivitas || '-')),
        el('div', { className: 'list-card-meta meta-mono' }, `${ven.local_datetime || '-'} ${ven.time_zone || ''}`),
        el('p', { className: 'panel-subtitle' }, ven.deskripsi?.visual || ven.rekomendasi || '-'),
        el('p', { className: 'section-mini-note' }, `Rekomendasi: ${ven.rekomendasi || '-'}`)
      )
    );
  }
  if (data.latestVona) {
    const vona = data.latestVona;
    venVona.appendChild(
      el(
        'div',
        { className: 'result-block' },
        el('div', { className: 'list-card-head' }, el('strong', {}, `VONA: ${vona.volcano}`), el('span', { className: 'mono-badge badge-warn' }, `Kode ${vona.cu_code || '-'}`)),
        el('div', { className: 'list-card-meta meta-mono' }, `Notice ${vona.noticenumber} · ${vona.issued || '-'}`),
        el('p', { className: 'panel-subtitle' }, vona.vas || vona.remarks || '-')
      )
    );
  }

  renderGroundMovementList(data.groundMovements || []);

  const pressCap = document.getElementById('press-cap-list');
  pressCap.replaceChildren();
  for (const pr of data.pressReleases || []) {
    pressCap.appendChild(
      el(
        'div',
        { className: 'list-card' },
        el('div', { className: 'list-card-head' }, el('strong', { className: 'list-card-title' }, pr.title), el('span', { className: 'mono-badge' }, pr.letter_number || 'Laporan')),
        el('span', { className: 'list-card-meta meta-mono' }, formatTimeDisplay(pr.date))
      )
    );
  }
  for (const cap of data.capEntries || []) {
    pressCap.appendChild(
      el(
        'div',
        { className: 'list-card' },
        el('div', { className: 'list-card-head' }, el('strong', { className: 'list-card-title' }, cap.title), el('span', { className: 'mono-badge' }, 'CAP Atom')),
        el('span', { className: 'list-card-meta meta-mono' }, formatTimeDisplay(cap.updated))
      )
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
      el(
        'div',
        { className: 'list-card' },
        el('div', { className: 'list-card-title' }, gm.judul),
        el('div', { className: 'list-card-meta meta-mono' }, `${gm.kabupaten_kota || '-'}, ${gm.provinsi || '-'} · ${gm.local_datetime || '-'}`),
        el('p', { className: 'panel-subtitle' }, gm.deskripsi || gm.rekomendasi || '-')
      )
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
        renderChecklist();
      },
    });
    wrap.appendChild(el('label', { className: 'check-item' }, cb, el('span', {}, item.label)));
  }

  document.getElementById('checklist-progress').textContent = `${checkedCount} dari ${CHECKLIST_ITEMS.length} perlengkapan ditandai`;
}

function renderComplianceView(statusData) {
  const container = document.getElementById('compliance-content');
  container.replaceChildren();
  if (!statusData) return;

  const gw = statusData.gateway;
  const sec = statusData.securityPosture;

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
      el('li', {}, `Interval pembaruan otomatis minimum: ${sec.minPollingSec} detik (aturan >= 3 detik).`),
      el('li', {}, `Content Security Policy & sanitasi HTML PVMBG: ${sec.cspEnforced && sec.htmlSanitizationEnabled ? 'Aktif' : 'Nonaktif'}.`),
      el('li', {}, `Larangan prakiraan/ubah status resmi PVMBG: Terpenuhi (model atenuasi & rute diberi label Estimasi Pendamping).`)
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
          el('tr', {}, el('td', {}, 'Node.js & Express v5'), el('td', { className: 'meta-mono' }, 'MIT'), el('td', {}, 'Backend API gateway & proxy cache MAGMA')),
          el('tr', {}, el('td', {}, 'Leaflet v1.9'), el('td', { className: 'meta-mono' }, 'BSD-2-Clause'), el('td', {}, 'Peta interaktif & overlay WMS PVMBG')),
          el('tr', {}, el('td', {}, 'Lucide'), el('td', { className: 'meta-mono' }, 'ISC'), el('td', {}, 'Ikon vektor antarmuka')),
          el('tr', {}, el('td', {}, 'IBM Plex Sans & Mono'), el('td', { className: 'meta-mono' }, 'OFL-1.1'), el('td', {}, 'Tipografi keterbacaan & angka tabular')),
          el('tr', {}, el('td', {}, 'OpenStreetMap & OSRM'), el('td', { className: 'meta-mono' }, 'ODbL / BSD-2'), el('td', {}, 'Peta dasar terbuka dan rute pejalan kaki'))
        )
      )
    )
  );

  const aiPanel = el(
    'article',
    { className: 'panel' },
    el('div', { className: 'panel-header' }, el('h2', { className: 'panel-title' }, 'Keterbukaan Asisten AI & Atribusi Data (Bab 8 & 9)')),
    el(
      'p',
      { className: 'panel-subtitle' },
      'Pengembangan aplikasi ini dibantu oleh asisten pemrograman AI (Google Antigravity) untuk perancangan arsitektur gateway, antarmuka web modern, penulisan uji otomatis, dan penyusunan dokumentasi teknis. Seluruh kode sumber, keamanan dependensi, dan verifikasi fungsional telah diperiksa oleh tim pengembang.'
    ),
    el(
      'div',
      { className: 'attribution-box' },
      'Sumber data kebencanaan: MAGMA Indonesia, PVMBG. Aplikasi ini bukan kanal peringatan resmi PVMBG.'
    )
  );

  container.append(gatewayPanel, securityPanel, componentsPanel, aiPanel);
}

function switchView(viewName) {
  state.activeView = viewName;
  document.getElementById('active-view-title').textContent = VIEW_TITLES[viewName] || 'GEMA-SIAGA';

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

  if (viewName === 'map') {
    setTimeout(() => mapController.invalidateSize(), 60);
  } else if (viewName === 'multihazard' && !state.multihazard) {
    loadMultihazard();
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

    updateTopbarStatus(eqData);
    renderActiveAnalysis();
    renderPresets(state.presets);
    mapController.renderWmsControls(
      document.getElementById('wms-layer-list'),
      statusData.wmsLayers,
      statusData.gateway?.dataMode
    );
    renderComplianceView(statusData);
  } catch (err) {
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
    if (prov?.provinces) {
      state.provincesLoaded = true;
      const select = document.getElementById('gm-province-filter');
      for (const p of prov.provinces) {
        select.appendChild(el('option', { value: p.id }, p.name));
      }
    }
  } catch (err) {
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

// Initialize Map & Dialogs
hydrateStaticIcons(document);
const mapController = new HazardMapController(document.getElementById('hazard-map'), {
  onMapPick: (lat, lng) => {
    document.getElementById('map-pick-label').textContent = 'Pilih titik di peta';
    switchTab('location');
    runLocationCheck(lat, lng);
  },
});
applyTheme(state.theme);
renderChecklist();

const tour = initTourDialog({ onSwitchView: switchView });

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

document.getElementById('btn-open-tour').addEventListener('click', () => tour.open());

const emergencyDialog = document.getElementById('emergency-dialog');
document.getElementById('btn-open-emergency').addEventListener('click', () => emergencyDialog.showModal());
document.getElementById('btn-close-emergency').addEventListener('click', () => emergencyDialog.close());
emergencyDialog.addEventListener('click', (e) => {
  if (e.target === emergencyDialog) emergencyDialog.close();
});

const detailDialog = document.getElementById('detail-dialog');
document.getElementById('btn-close-detail').addEventListener('click', () => detailDialog.close());
detailDialog.addEventListener('click', (e) => {
  if (e.target === detailDialog) detailDialog.close();
});

document.getElementById('btn-toggle-layers').addEventListener('click', () => {
  const drawer = document.getElementById('wms-drawer');
  drawer.hidden = !drawer.hidden;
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
  document.getElementById('map-pick-label').textContent = next ? 'Klik pada peta...' : 'Pilih titik di peta';
};
document.getElementById('btn-map-pick').addEventListener('click', toggleMapPick);
document.getElementById('btn-pick-from-tab').addEventListener('click', () => {
  mapController.setPickMode(true);
  document.getElementById('map-pick-label').textContent = 'Klik pada peta...';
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
  const data = await fetchEarthquakes({ search, startDate, endDate });
  state.activeScenarioId = '';
  state.earthquakes = data.items || [];
  state.activeEvent = data.activeEvent || state.earthquakes[0] || null;
  state.attenuation = data.attenuation;
  renderActiveAnalysis();
});

document.getElementById('volcano-level-filter').addEventListener('change', renderVolcanoList);

document.getElementById('gm-province-filter').addEventListener('change', async (e) => {
  const res = await fetchGroundMovements({ provinceId: e.target.value });
  renderGroundMovementList(res.items || []);
});

document.getElementById('btn-refresh').addEventListener('click', async () => {
  const now = Date.now();
  const btn = document.getElementById('btn-refresh');
  const label = document.getElementById('refresh-label');
  if (now - state.lastManualRefreshAt < 15_000) {
    return;
  }
  state.lastManualRefreshAt = now;
  btn.disabled = true;
  label.textContent = 'Memperbarui...';
  await loadInitialData(true);
  if (state.activeView === 'multihazard') {
    await loadMultihazard(true);
  }
  label.textContent = 'Muat ulang';
  setTimeout(() => {
    btn.disabled = false;
  }, 15_000);
});

// Auto-refresh cleanly every 60 seconds (Rule 3.4 prohibits polling < 3s).
setInterval(() => {
  if (!document.hidden && !state.activeScenarioId) {
    loadInitialData(false);
  }
}, 60_000);

loadInitialData(false);
