import { el } from './dom.js';

const TOUR_DISABLED_KEY = 'gema_tour_disabled_v2';
const TOUR_SKIPPED_SESSION_KEY = 'gema_tour_skipped_v2';

const TOUR_STEPS = [
  {
    title: '1. Peta Sebaran Guncangan & Sumber Resmi PVMBG',
    view: 'map',
    tab: 'official',
    selector: '.map-panel',
    summary:
      'GEMA-SIAGA menampilkan peta episenter dan kajian gempa resmi dari MAGMA Indonesia, PVMBG tanpa mengharuskan login terlebih dahulu.',
  },
  {
    title: '2. Kajian Gempa Resmi & Model Atenuasi Pendamping',
    view: 'map',
    tab: 'official',
    selector: '#official-event-card',
    summary:
      'Narasi resmi PVMBG ditampilkan apa adanya di panel kanan, sementara kurva atenuasi (0–350 km) dan matriks bangunan berada terpisah dengan label Estimasi Pendamping.',
  },
  {
    title: '3. Peta Layer Resmi WMS PVMBG',
    view: 'map',
    tab: 'official',
    selector: '#btn-toggle-layers',
    summary:
      'Aktifkan 7 layer geospasial resmi pmbgi PVMBG (KRB Gempa, KRB Tsunami, KRB Gunung Api, dan ZKGT Gerakan Tanah) lengkap dengan legenda melalui tombol Layer WMS.',
  },
  {
    title: '4. Cek Zonasi Lokasi & Rute Evakuasi Tsunami 20-20-20',
    view: 'map',
    tab: 'location',
    selector: '#tab-location',
    summary:
      'Gunakan GPS, pilih cepat pesisir, atau klik langsung di peta untuk memeriksa zonasi /my-location serta rute jalan kaki menuju Tempat Evakuasi Sementara (TES).',
  },
  {
    title: '5. Pemantauan Multi-Bencana & Status Keamanan API',
    view: 'multihazard',
    tab: null,
    selector: '[data-view="multihazard"]',
    summary:
      'Pantau gunung api (Level I–IV), laporan VEN/VONA terbaru, gerakan tanah per provinsi, siaran pers, serta umpan CAP Atom dalam satu halaman.',
  },
  {
    title: '6. Pengukuran UX Perilaku, SUS, CSAT, NPS & UEQ',
    view: 'ux',
    tab: null,
    selector: '[data-view="ux"]',
    summary:
      'Panel Evaluasi UX memantau Completion Rate, Time on Task, Misclick Rate, Drop-off Funnel, dan menyediakan kuesioner SUS, CSAT, NPS, SEQ, serta UEQ-S.',
  },
];

export function initTourController({ onSwitchView, onSwitchTab, onTrackTour }) {
  const coachmark = document.getElementById('tour-coachmark');
  const welcomeBar = document.getElementById('tour-welcome-bar');
  const btnWelcomeStart = document.getElementById('btn-welcome-start-tour');
  const btnWelcomeSkip = document.getElementById('btn-welcome-skip-tour');
  const btnWelcomeDisable = document.getElementById('btn-welcome-disable-tour');
  const btnSidebarTour = document.getElementById('btn-open-tour');
  const btnToggleAuto = document.getElementById('btn-toggle-tour-auto');
  const autoLabel = document.getElementById('tour-auto-label');

  let index = 0;
  let activeTarget = null;

  const isDisabled = () => localStorage.getItem(TOUR_DISABLED_KEY) === '1';
  const setDisabled = (disabled) => {
    if (disabled) {
      localStorage.setItem(TOUR_DISABLED_KEY, '1');
    } else {
      localStorage.removeItem(TOUR_DISABLED_KEY);
      sessionStorage.removeItem(TOUR_SKIPPED_SESSION_KEY);
    }
    syncLabels();
  };

  function clearSpotlight() {
    if (activeTarget) {
      activeTarget.classList.remove('tour-spotlight-target');
      activeTarget = null;
    }
  }

  function syncLabels() {
    if (autoLabel) {
      autoLabel.textContent = isDisabled() ? 'Aktifkan panduan otomatis' : 'Nonaktifkan tur otomatis';
    }
    if (welcomeBar) {
      const hidden = isDisabled() || sessionStorage.getItem(TOUR_SKIPPED_SESSION_KEY) === '1';
      welcomeBar.hidden = hidden;
    }
  }

  function closeTour(skipped = false) {
    clearSpotlight();
    if (coachmark) coachmark.hidden = true;
    if (skipped) {
      sessionStorage.setItem(TOUR_SKIPPED_SESSION_KEY, '1');
      syncLabels();
    }
  }

  function renderStep() {
    if (!coachmark) return;
    const step = TOUR_STEPS[index];
    clearSpotlight();

    if (typeof onSwitchView === 'function' && step.view) {
      onSwitchView(step.view, { fromTour: true });
    }
    if (typeof onSwitchTab === 'function' && step.tab) {
      onSwitchTab(step.tab);
    }

    setTimeout(() => {
      const target = document.querySelector(step.selector);
      if (target) {
        activeTarget = target;
        target.classList.add('tour-spotlight-target');
        target.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
    }, 90);

    const dots = TOUR_STEPS.map((_, i) =>
      el('span', { className: `tour-dot${i === index ? ' is-active' : ''}`, 'aria-hidden': 'true' })
    );

    const optOutCheckbox = el('input', {
      type: 'checkbox',
      checked: isDisabled(),
      onchange: (e) => setDisabled(e.target.checked),
    });

    coachmark.replaceChildren(
      el(
        'div',
        { className: 'tour-coachmark-head' },
        el('span', { className: 'mono-badge' }, `Panduan ${index + 1} / ${TOUR_STEPS.length}`),
        el(
          'button',
          {
            type: 'button',
            className: 'preset-btn',
            id: 'btn-tour-skip',
            onclick: () => closeTour(true),
          },
          'Lewati tur'
        )
      ),
      el('h3', { className: 'panel-title tour-title-serif' }, step.title),
      el('p', { className: 'panel-subtitle' }, step.summary),
      el(
        'label',
        { className: 'tour-optout' },
        optOutCheckbox,
        el('span', {}, 'Jangan tampilkan panduan otomatis lagi')
      ),
      el(
        'div',
        { className: 'tour-coachmark-foot' },
        el('div', { className: 'tour-dots' }, ...dots),
        el(
          'div',
          { className: 'btn-row' },
          el(
            'button',
            {
              type: 'button',
              className: 'btn btn-secondary btn-sm',
              id: 'btn-tour-prev',
              disabled: index === 0,
              onclick: () => {
                if (index > 0) {
                  index -= 1;
                  renderStep();
                }
              },
            },
            'Sebelumnya'
          ),
          el(
            'button',
            {
              type: 'button',
              className: 'btn btn-primary btn-sm',
              id: 'btn-tour-next',
              onclick: () => {
                if (index < TOUR_STEPS.length - 1) {
                  index += 1;
                  renderStep();
                } else {
                  closeTour(true);
                }
              },
            },
            index === TOUR_STEPS.length - 1 ? 'Selesai' : 'Berikutnya'
          )
        )
      )
    );

    coachmark.hidden = false;
  }

  function startTour() {
    index = 0;
    if (welcomeBar) welcomeBar.hidden = true;
    if (typeof onTrackTour === 'function') onTrackTour();
    renderStep();
  }

  btnWelcomeStart?.addEventListener('click', startTour);
  btnWelcomeSkip?.addEventListener('click', () => {
    sessionStorage.setItem(TOUR_SKIPPED_SESSION_KEY, '1');
    syncLabels();
  });
  btnWelcomeDisable?.addEventListener('click', () => {
    setDisabled(true);
    closeTour(false);
  });

  btnSidebarTour?.addEventListener('click', startTour);
  btnToggleAuto?.addEventListener('click', () => {
    const nextDisabled = !isDisabled();
    setDisabled(nextDisabled);
    if (nextDisabled) closeTour(false);
  });

  syncLabels();

  return {
    open: startTour,
    close: () => closeTour(true),
    isDisabled,
  };
}
