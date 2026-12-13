import { el } from './dom.js';
import { calculateSusScore, calculateUeqShort } from '../../server/uxMetricsCore.js';

export const SUS_STATEMENTS_ID = [
  'Saya merasa akan sering menggunakan GEMA-SIAGA apabila diperlukan untuk kesiapsiagaan.',
  'Saya merasa aplikasi GEMA-SIAGA terlalu rumit untuk dipahami.',
  'Saya merasa antarmuka GEMA-SIAGA mudah digunakan.',
  'Saya merasa membutuhkan bantuan ahli teknis untuk dapat menggunakan aplikasi ini.',
  'Saya merasa fitur-fitur pada GEMA-SIAGA (peta, atenuasi, rute evakuasi) terintegrasi dengan baik.',
  'Saya merasa terdapat terlalu banyak ketidakkonsistenan di dalam aplikasi ini.',
  'Saya membayangkan sebagian besar masyarakat dapat mempelajari cara memakai GEMA-SIAGA dengan sangat cepat.',
  'Saya merasa aplikasi ini merepotkan atau membingungkan saat digunakan.',
  'Saya merasa percaya diri membaca informasi zonasi dan jalur evakuasi di GEMA-SIAGA.',
  'Saya perlu mempelajari banyak hal terlebih dahulu sebelum dapat mengoperasikan aplikasi ini.',
];

export const UEQ_ITEMS_ID = [
  { key: 'u1', left: 'Menghambat', right: 'Mendukung', dimension: 'Pragmatis' },
  { key: 'u2', left: 'Rumit', right: 'Sederhana', dimension: 'Pragmatis' },
  { key: 'u3', left: 'Tidak efisien', right: 'Efisien', dimension: 'Pragmatis' },
  { key: 'u4', left: 'Membingungkan', right: 'Jelas', dimension: 'Pragmatis' },
  { key: 'u5', left: 'Membosankan', right: 'Menarik', dimension: 'Hedonis' },
  { key: 'u6', left: 'Tidak menarik', right: 'Memikat', dimension: 'Hedonis' },
  { key: 'u7', left: 'Konvensional', right: 'Berdaya cipta', dimension: 'Hedonis' },
  { key: 'u8', left: 'Ketinggalan zaman', right: 'Mutakhir', dimension: 'Hedonis' },
];

export const CSAT_DIMENSIONS_ID = [
  { key: 'map', label: 'Kejelasan Peta & Layer Resmi WMS PVMBG' },
  { key: 'impact', label: 'Pemahaman Kurva Atenuasi & Kerentanan Bangunan' },
  { key: 'evacuation', label: 'Kemudahan Cek Lokasi & Rute Evakuasi Tsunami' },
  { key: 'clarity', label: 'Tipografi Editorial & Pemisahan Status Resmi vs Estimasi' },
];

const FEATURE_LABELS = {
  map_wms: 'Layer Peta Resmi WMS',
  location_evac: 'Cek Lokasi & Rute TES',
  scenarios: 'Skenario Latihan Historis',
  multihazard: 'Pemantauan Multi-Bencana',
  evacuation_guide: 'Panduan 20-20-20 & Checklist',
  guided_tour: 'Panduan Tur Interaktif',
  account: 'Akun & Lokasi Tersimpan',
};

const FUNNEL_LABELS = [
  '1. Masuk ke Portal',
  '2. Eksplorasi Kajian & Peta',
  '3. Cek Lokasi & Rute TES',
  '4. Eksplorasi Lanjutan (WMS / Multi-Bencana)',
];

const RETENTION_STORAGE_KEY = 'gema_ux_retention_v2';

function loadRetentionInfo() {
  const today = new Date().toISOString().slice(0, 10);
  try {
    const raw = JSON.parse(localStorage.getItem(RETENTION_STORAGE_KEY) || '{}');
    const prevVisits = Number(raw.visitCount || 0);
    const daysSet = new Set(Array.isArray(raw.days) ? raw.days : []);
    daysSet.add(today);
    const next = {
      visitCount: prevVisits + 1,
      days: [...daysSet].slice(-30),
      lastVisit: new Date().toISOString(),
    };
    localStorage.setItem(RETENTION_STORAGE_KEY, JSON.stringify(next));
    return {
      visitCount: next.visitCount,
      uniqueDays: next.days.length,
      returningUser: prevVisits >= 1,
    };
  } catch {
    return { visitCount: 1, uniqueDays: 1, returningUser: false };
  }
}

export function createUxTracker() {
  const startPerf = performance.now();
  const retention = loadRetentionInfo();

  const tasks = {
    t1_inspect_quake: { label: 'Baca kajian resmi gempa & kurva atenuasi', done: false, durationSec: null },
    t2_check_location: { label: 'Cek zonasi PVMBG & rute evakuasi', done: false, durationSec: null },
    t3_explore_wms_or_multihazard: { label: 'Aktifkan layer WMS atau buka Multi-Bencana', done: false, durationSec: null },
  };

  const featureCounts = {
    map_wms: 0,
    location_evac: 0,
    scenarios: 0,
    multihazard: 0,
    evacuation_guide: 0,
    guided_tour: 0,
    account: 0,
  };

  let totalClicks = 0;
  let misclicks = 0;
  let errorCount = 0;
  let funnelMaxStep = 1;
  let inlineSeqScore = null;
  let inlineSeqDismissed = false;
  const listeners = new Set();

  const notify = () => {
    const snap = getSnapshot();
    for (const fn of listeners) fn(snap);
  };

  const interactiveSelector =
    'button, a, input, select, textarea, label, summary, [role="tab"], [role="button"], .leaflet-container, .leaflet-control-zoom a, .leaflet-interactive, .tour-coachmark, dialog';

  document.addEventListener('click', (event) => {
    totalClicks += 1;
    const target = event.target;
    if (!(target instanceof Element) || !target.closest(interactiveSelector)) {
      misclicks += 1;
    }
    notify();
  });

  function completeTask(taskId) {
    const t = tasks[taskId];
    if (!t || t.done) return;
    t.done = true;
    t.durationSec = Number(((performance.now() - startPerf) / 1000).toFixed(1));
    notify();
  }

  function advanceFunnel(step) {
    if (step > funnelMaxStep && step <= 4) {
      funnelMaxStep = step;
      notify();
    }
  }

  function trackFeature(featureKey) {
    if (Object.hasOwn(featureCounts, featureKey)) {
      featureCounts[featureKey] += 1;
    }
    notify();
  }

  function recordError() {
    errorCount += 1;
    notify();
  }

  function setInlineSeqScore(score) {
    inlineSeqScore = score;
    notify();
  }

  function dismissInlineSeq() {
    inlineSeqDismissed = true;
    notify();
  }

  function getSnapshot() {
    const list = Object.values(tasks);
    const doneTasks = list.filter((t) => t.done);
    const taskCompletionPct = Number(((doneTasks.length / list.length) * 100).toFixed(1));
    const avgTimeOnTaskSec =
      doneTasks.length > 0
        ? Number((doneTasks.reduce((s, t) => s + (t.durationSec || 0), 0) / doneTasks.length).toFixed(1))
        : Number(((performance.now() - startPerf) / 1000).toFixed(1));
    const misclickRatePct = totalClicks > 0 ? Number(((misclicks / totalClicks) * 100).toFixed(1)) : 0;

    return {
      tasks: { ...tasks },
      doneCount: doneTasks.length,
      totalTasks: list.length,
      taskCompletionPct,
      avgTimeOnTaskSec,
      totalClicks,
      misclicks,
      misclickRatePct,
      errorCount,
      funnelMaxStep,
      returningUser: retention.returningUser,
      visitCount: retention.visitCount,
      uniqueDays: retention.uniqueDays,
      featureCounts: { ...featureCounts },
      inlineSeqScore,
      inlineSeqDismissed,
    };
  }

  return {
    completeTask,
    advanceFunnel,
    trackFeature,
    recordError,
    setInlineSeqScore,
    dismissInlineSeq,
    getSnapshot,
    subscribe(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
  };
}

export function createInlineSeqCard({ currentScore, onRate, onDismiss }) {
  const buttons = [1, 2, 3, 4, 5, 6, 7].map((val) =>
    el(
      'button',
      {
        type: 'button',
        className: `seq-btn${currentScore === val ? ' is-selected' : ''}`,
        onclick: () => onRate(val),
        'aria-label': `Nilai kemudahan ${val} dari 7`,
      },
      String(val)
    )
  );

  return el(
    'div',
    { className: 'seq-card', id: 'inline-seq-card' },
    el(
      'div',
      { className: 'list-card-head' },
      el('strong', {}, 'Single Ease Question (SEQ)'),
      el(
        'button',
        {
          type: 'button',
          className: 'preset-btn',
          onclick: onDismiss,
        },
        'Tutup'
      )
    ),
    el(
      'p',
      { className: 'section-mini-note' },
      'Seberapa mudah alur cek zona PVMBG dan rute evakuasi ini? (1 = Sangat sulit, 7 = Sangat mudah)'
    ),
    el('div', { className: 'seq-scale-row' }, ...buttons),
    currentScore
      ? el(
          'p',
          { className: 'section-mini-note meta-mono' },
          `Skor SEQ Anda: ${currentScore}/7 — tercatat untuk evaluasi UX.`
        )
      : null
  );
}

export function renderUxWorkspace(containerEl, { tracker, aggregate, onSubmit, onRefresh }) {
  if (!containerEl) return;
  const snap = tracker.getSnapshot();
  const agg = aggregate || null;
  const behAgg = agg?.behavioral || {};
  const attAgg = agg?.attitudinal || {};

  // Local questionnaire draft state preserved on containerEl
  if (!containerEl.__uxDraft) {
    containerEl.__uxDraft = {
      sus: new Array(10).fill(null),
      csat: {},
      nps: null,
      seq: snap.inlineSeqScore || null,
      ueq: new Array(8).fill(null),
      note: '',
      statusMsg: '',
      statusError: false,
    };
  }
  const draft = containerEl.__uxDraft;
  if (snap.inlineSeqScore && draft.seq === null) {
    draft.seq = snap.inlineSeqScore;
  }

  const formatOpt = (val, suffix = '') => (val === null || val === undefined ? 'Belum ada data' : `${val}${suffix}`);

  // 1. Behavioral KPI Strip
  const kpiStrip = el(
    'div',
    { className: 'ux-kpi-grid' },
    el(
      'div',
      { className: 'panel ux-kpi-card' },
      el('span', { className: 'stat-card-label' }, 'Task Success / Completion Rate'),
      el('div', { className: 'stat-card-num' }, `${snap.taskCompletionPct}%`),
      el(
        'span',
        { className: 'list-card-meta meta-mono' },
        `Sesi: ${snap.doneCount}/${snap.totalTasks} tugas · Agregat: ${formatOpt(behAgg.avgCompletionPct, '%')}`
      )
    ),
    el(
      'div',
      { className: 'panel ux-kpi-card' },
      el('span', { className: 'stat-card-label' }, 'Rata-rata Time on Task'),
      el('div', { className: 'stat-card-num' }, `${snap.avgTimeOnTaskSec} dtk`),
      el(
        'span',
        { className: 'list-card-meta meta-mono' },
        `Agregat responden: ${formatOpt(behAgg.avgTimeOnTaskSec, ' dtk')}`
      )
    ),
    el(
      'div',
      { className: 'panel ux-kpi-card' },
      el('span', { className: 'stat-card-label' }, 'Misclick & Error Rate'),
      el('div', { className: 'stat-card-num' }, `${snap.misclickRatePct}%`),
      el(
        'span',
        { className: 'list-card-meta meta-mono' },
        `${snap.misclicks}/${snap.totalClicks} klik · ${snap.errorCount} error API`
      )
    ),
    el(
      'div',
      { className: 'panel ux-kpi-card' },
      el('span', { className: 'stat-card-label' }, 'Retensi Kunjungan'),
      el('div', { className: 'stat-card-num' }, `${snap.visitCount}x`),
      el(
        'span',
        { className: 'list-card-meta meta-mono' },
        `${snap.uniqueDays} hari unik · ${snap.returningUser ? 'Pengguna kembali' : 'Sesi perdana'}`
      )
    )
  );

  // 2. Funnel & Feature Usage Panel
  const aggFunnel = Array.isArray(behAgg.funnelCounts) ? behAgg.funnelCounts : [0, 0, 0, 0];
  const funnelMaxVal = Math.max(1, aggFunnel[0] || 0, 1);

  const funnelRows = FUNNEL_LABELS.map((label, idx) => {
    const stepNum = idx + 1;
    const sessionReached = snap.funnelMaxStep >= stepNum;
    const aggCount = aggFunnel[idx] || 0;
    const prevCount = idx === 0 ? aggFunnel[0] : aggFunnel[idx - 1];
    const dropPct = idx > 0 && prevCount > 0 ? Math.max(0, Math.round(((prevCount - aggCount) / prevCount) * 100)) : 0;
    const barPct = aggFunnel[0] > 0 ? Math.round((aggCount / funnelMaxVal) * 100) : sessionReached ? 100 : 12;

    return el(
      'div',
      { className: 'funnel-item' },
      el(
        'div',
        { className: 'list-card-head' },
        el('span', {}, label),
        el(
          'span',
          { className: 'meta-mono' },
          `${sessionReached ? 'Tercapai di sesi ini' : 'Belum di sesi ini'} · ${aggCount} sesi agregat${idx > 0 && prevCount > 0 ? ` (Drop-off ${dropPct}%)` : ''}`
        )
      ),
      el(
        'div',
        { className: 'funnel-track' },
        el('div', {
          className: `funnel-bar${sessionReached ? ' is-active' : ''}`,
          style: `width: ${barPct}%`,
        })
      )
    );
  });

  const maxFeatureVal = Math.max(
    1,
    ...Object.keys(FEATURE_LABELS).map((k) => (snap.featureCounts[k] || 0) + (behAgg.featureTotals?.[k] || 0))
  );

  const featureRows = Object.entries(FEATURE_LABELS).map(([key, label]) => {
    const sessVal = snap.featureCounts[key] || 0;
    const aggVal = behAgg.featureTotals?.[key] || 0;
    const widthPct = Math.max(4, Math.round(((sessVal + aggVal) / maxFeatureVal) * 100));
    return el(
      'div',
      { className: 'funnel-item' },
      el(
        'div',
        { className: 'list-card-head' },
        el('span', {}, label),
        el('span', { className: 'meta-mono' }, `Sesi: ${sessVal} · Total server: ${aggVal}`)
      ),
      el(
        'div',
        { className: 'funnel-track' },
        el('div', { className: 'funnel-bar is-active', style: `width: ${widthPct}%` })
      )
    );
  });

  const behavioralPanel = el(
    'div',
    { className: 'ux-two-col' },
    el(
      'article',
      { className: 'panel' },
      el(
        'div',
        { className: 'panel-header' },
        el(
          'div',
          {},
          el('h2', { className: 'panel-title' }, 'Funnel Alur & Drop-off Rate'),
          el('p', { className: 'panel-subtitle' }, 'Mengukur keberhasilan pengguna dari masuk portal hingga pemanfaatan layer WMS / Multi-Bencana.')
        )
      ),
      el('div', { className: 'funnel-list' }, ...funnelRows)
    ),
    el(
      'article',
      { className: 'panel' },
      el(
        'div',
        { className: 'panel-header' },
        el(
          'div',
          {},
          el('h2', { className: 'panel-title' }, 'Tingkat Penggunaan Fitur (Feature Usage)'),
          el('p', { className: 'panel-subtitle' }, 'Menunjukkan fitur kebencanaan yang paling aktif dimanfaatkan.')
        )
      ),
      el('div', { className: 'funnel-list' }, ...featureRows)
    )
  );

  // 3. Attitudinal Summary Strip
  const attitudinalSummary = el(
    'article',
    { className: 'panel' },
    el(
      'div',
      { className: 'panel-header' },
      el(
        'div',
        {},
        el('h2', { className: 'panel-title' }, 'Ringkasan Agregat Metrik Sikap & Kuesioner (Server)'),
        el(
          'p',
          { className: 'panel-subtitle' },
          `Total evaluasi tersimpan: ${agg?.totalSubmissions ?? 0} responden. Anda dapat mengisi kuesioner di bawah dan mengirimkannya langsung.`
        )
      ),
      el(
        'button',
        { type: 'button', className: 'btn btn-secondary btn-sm', onclick: onRefresh },
        'Segarkan agregat'
      )
    ),
    el(
      'div',
      { className: 'stat-strip ux-att-strip' },
      el(
        'div',
        { className: 'metric-box' },
        el('span', { className: 'metric-label' }, 'Rata-rata SUS (0–100)'),
        el('span', { className: 'metric-value' }, formatOpt(attAgg.avgSus)),
        el('span', { className: 'list-card-meta' }, `${attAgg.susCount || 0} responden (standar lulus >= 68)`)
      ),
      el(
        'div',
        { className: 'metric-box' },
        el('span', { className: 'metric-label' }, 'CSAT (% puas 4–5)'),
        el('span', { className: 'metric-value' }, formatOpt(attAgg.csatPct, '%')),
        el('span', { className: 'list-card-meta' }, `${attAgg.csatResponses || 0} item dinilai`)
      ),
      el(
        'div',
        { className: 'metric-box' },
        el('span', { className: 'metric-label' }, 'Net Promoter Score (NPS)'),
        el('span', { className: 'metric-value' }, formatOpt(attAgg.npsScore)),
        el('span', { className: 'list-card-meta' }, `${attAgg.npsTotal || 0} responden (-100 s/d +100)`)
      ),
      el(
        'div',
        { className: 'metric-box' },
        el('span', { className: 'metric-label' }, 'UEQ-S & SEQ'),
        el(
          'span',
          { className: 'metric-value' },
          attAgg.ueqOverall !== null && attAgg.ueqOverall !== undefined ? `${attAgg.ueqOverall}` : '-'
        ),
        el('span', { className: 'list-card-meta' }, `Pragmatis ${formatOpt(attAgg.ueqPragmatic)} · SEQ ${formatOpt(attAgg.avgSeq, '/7')}`)
      )
    )
  );

  // 4. Interactive Survey Form (SUS + CSAT + NPS + SEQ + UEQ-S)
  const liveSus = draft.sus.every((v) => v !== null) ? calculateSusScore(draft.sus) : null;
  const liveUeq = draft.ueq.every((v) => v !== null) ? calculateUeqShort(draft.ueq) : null;

  const susRows = SUS_STATEMENTS_ID.map((stmt, idx) =>
    el(
      'div',
      { className: 'sus-item' },
      el('div', { className: 'sus-stmt' }, el('strong', { className: 'meta-mono' }, `${idx + 1}. `), stmt),
      el(
        'div',
        { className: 'likert-row', role: 'group', 'aria-label': `SUS pernyataan ${idx + 1}` },
        ...[1, 2, 3, 4, 5].map((val) =>
          el(
            'button',
            {
              type: 'button',
              className: `scale-pill${draft.sus[idx] === val ? ' is-selected' : ''}`,
              onclick: () => {
                draft.sus[idx] = val;
                renderUxWorkspace(containerEl, { tracker, aggregate, onSubmit, onRefresh });
              },
            },
            String(val)
          )
        )
      )
    )
  );

  const csatRows = CSAT_DIMENSIONS_ID.map((dim) =>
    el(
      'div',
      { className: 'sus-item' },
      el('div', { className: 'sus-stmt' }, dim.label),
      el(
        'div',
        { className: 'likert-row' },
        ...[1, 2, 3, 4, 5].map((val) =>
          el(
            'button',
            {
              type: 'button',
              className: `scale-pill${draft.csat[dim.key] === val ? ' is-selected' : ''}`,
              onclick: () => {
                draft.csat[dim.key] = val;
                renderUxWorkspace(containerEl, { tracker, aggregate, onSubmit, onRefresh });
              },
            },
            String(val)
          )
        )
      )
    )
  );

  const npsButtons = Array.from({ length: 11 }, (_, val) =>
    el(
      'button',
      {
        type: 'button',
        className: `scale-pill${draft.nps === val ? ' is-selected' : ''}`,
        onclick: () => {
          draft.nps = val;
          renderUxWorkspace(containerEl, { tracker, aggregate, onSubmit, onRefresh });
        },
      },
      String(val)
    )
  );

  const seqButtons = [1, 2, 3, 4, 5, 6, 7].map((val) =>
    el(
      'button',
      {
        type: 'button',
        className: `scale-pill${draft.seq === val ? ' is-selected' : ''}`,
        onclick: () => {
          draft.seq = val;
          tracker.setInlineSeqScore(val);
          renderUxWorkspace(containerEl, { tracker, aggregate, onSubmit, onRefresh });
        },
      },
      String(val)
    )
  );

  const ueqRows = UEQ_ITEMS_ID.map((item, idx) =>
    el(
      'div',
      { className: 'ueq-row' },
      el('span', { className: 'ueq-pole ueq-left' }, item.left),
      el(
        'div',
        { className: 'ueq-scale' },
        ...[-3, -2, -1, 0, 1, 2, 3].map((val) =>
          el(
            'button',
            {
              type: 'button',
              className: `scale-pill${draft.ueq[idx] === val ? ' is-selected' : ''}`,
              onclick: () => {
                draft.ueq[idx] = val;
                renderUxWorkspace(containerEl, { tracker, aggregate, onSubmit, onRefresh });
              },
            },
            val > 0 ? `+${val}` : String(val)
          )
        )
      ),
      el('span', { className: 'ueq-pole ueq-right' }, `${item.right} (${item.dimension})`)
    )
  );

  const noteInput = el('input', {
    type: 'text',
    maxlength: '240',
    placeholder: 'Catatan masukan UX atau temuan selama mencoba alur (opsional)',
    value: draft.note,
    oninput: (e) => {
      draft.note = e.target.value;
    },
  });

  const submitBtn = el(
    'button',
    {
      type: 'button',
      className: 'btn btn-primary',
      id: 'btn-submit-ux',
      onclick: async () => {
        const currentSnap = tracker.getSnapshot();
        const payload = {
          behavioral: {
            taskCompletionPct: currentSnap.taskCompletionPct,
            avgTimeOnTaskSec: currentSnap.avgTimeOnTaskSec,
            misclickRatePct: currentSnap.misclickRatePct,
            errorCount: currentSnap.errorCount,
            funnelMaxStep: currentSnap.funnelMaxStep,
            returningUser: currentSnap.returningUser,
            featureCounts: currentSnap.featureCounts,
          },
          ...(draft.seq !== null ? { seq: draft.seq } : {}),
          ...(Object.keys(draft.csat).length > 0 ? { csat: draft.csat } : {}),
          ...(draft.nps !== null ? { nps: draft.nps } : {}),
          ...(liveSus ? { sus: draft.sus } : {}),
          ...(liveUeq ? { ueq: draft.ueq } : {}),
          ...(draft.note.trim() ? { note: draft.note.trim() } : {}),
        };
        draft.statusMsg = 'Mengirim evaluasi UX...';
        draft.statusError = false;
        renderUxWorkspace(containerEl, { tracker, aggregate, onSubmit, onRefresh });
        try {
          const updatedAgg = await onSubmit(payload);
          draft.statusMsg = 'Evaluasi UX dan metrik perilaku sesi berhasil tersimpan di server.';
          draft.statusError = false;
          renderUxWorkspace(containerEl, { tracker, aggregate: updatedAgg, onSubmit, onRefresh });
        } catch (err) {
          draft.statusMsg = `Gagal mengirim evaluasi: ${err.message}`;
          draft.statusError = true;
          renderUxWorkspace(containerEl, { tracker, aggregate, onSubmit, onRefresh });
        }
      },
    },
    'Kirim Metrik & Kuesioner UX'
  );

  const exportBtn = el(
    'button',
    {
      type: 'button',
      className: 'btn btn-secondary',
      onclick: () => {
        const report = {
          generatedAt: new Date().toISOString(),
          sessionBehavioral: tracker.getSnapshot(),
          serverAggregate: aggregate || null,
          draftSurvey: {
            susScore: liveSus,
            ueqShort: liveUeq,
            csat: draft.csat,
            nps: draft.nps,
            seq: draft.seq,
          },
        };
        const blob = new Blob([JSON.stringify(report, null, 2)], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `gema-siaga-ux-report-${new Date().toISOString().slice(0, 10)}.json`;
        a.click();
        URL.revokeObjectURL(url);
      },
    },
    'Unduh Laporan UX (JSON)'
  );

  const formPanel = el(
    'article',
    { className: 'panel' },
    el(
      'div',
      { className: 'panel-header' },
      el(
        'div',
        {},
        el('h2', { className: 'panel-title' }, 'Kuesioner Sikap Pengguna (SUS, CSAT, NPS, SEQ & UEQ-S)'),
        el('p', { className: 'panel-subtitle' }, 'Isi instrumen di bawah (bisa sebagian atau lengkap) untuk menilai kejelasan, kemudahan, dan kepuasan.')
      )
    ),
    el(
      'div',
      { className: 'ux-survey-stack' },
      el(
        'div',
        { className: 'result-block' },
        el(
          'div',
          { className: 'list-card-head' },
          el('strong', {}, '1. CSAT, NPS & SEQ'),
          el('span', { className: 'mono-badge' }, 'Skala kepuasan cepat')
        ),
        ...csatRows,
        el(
          'div',
          { className: 'sus-item' },
          el('div', { className: 'sus-stmt' }, 'NPS — Seberapa besar kemungkinan Anda merekomendasikan GEMA-SIAGA? (0–10)'),
          el('div', { className: 'nps-row' }, ...npsButtons)
        ),
        el(
          'div',
          { className: 'sus-item' },
          el('div', { className: 'sus-stmt' }, 'SEQ — Kemudahan alur tugas secara keseluruhan (1–7)'),
          el('div', { className: 'likert-row' }, ...seqButtons)
        )
      ),
      el(
        'details',
        { className: 'result-block ux-details' },
        el(
          'summary',
          {},
          el('span', {}, '2. System Usability Scale (SUS — 10 Pernyataan, skala 1–5)'),
          el('span', { className: 'mono-badge' }, liveSus ? `Skor SUS: ${liveSus.score} (Grade ${liveSus.grade})` : 'Buka 10 item · 0–100')
        ),
        el('div', { className: 'sus-grid' }, ...susRows)
      ),
      el(
        'details',
        { className: 'result-block ux-details' },
        el(
          'summary',
          {},
          el('span', {}, '3. User Experience Questionnaire Short (UEQ-S — 8 Pasangan Bipolar)'),
          el('span', { className: 'mono-badge' }, liveUeq ? `Pragmatis ${liveUeq.pragmatic} · Hedonis ${liveUeq.hedonic}` : 'Buka 8 item · -3 s/d +3')
        ),
        ...ueqRows
      ),
      el(
        'div',
        { className: 'ux-submit-row' },
        noteInput,
        el('div', { className: 'btn-row' }, submitBtn, exportBtn)
      ),
      draft.statusMsg
        ? el(
            'div',
            { className: `attribution-box${draft.statusError ? ' badge-danger' : ' badge-safe'}` },
            draft.statusMsg
          )
        : null
    )
  );

  containerEl.replaceChildren(kpiStrip, behavioralPanel, attitudinalSummary, formPanel);
}
