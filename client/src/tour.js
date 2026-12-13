import { el } from './dom.js';

const SVG_NS = 'http://www.w3.org/2000/svg';
const TOUR_DISABLED_KEY = 'gema_tour_disabled_v2';
const TOUR_SEEN_SESSION_KEY = 'gema_tour_seen_v2';

const TOUR_STEPS = [
  {
    title: 'Aktifkan Lapisan Bahaya Resmi',
    summary: 'Tumpangkan peta KRB Gempa, Tsunami, Gunung Api, dan Gerakan Tanah resmi PVMBG di sini.',
    view: 'map',
    tab: 'official',
    selector: '#btn-toggle-layers',
  },
  {
    title: 'Pilih Titik Cek Lokasi & Evakuasi',
    summary: 'Klik titik pesisir mana saja di peta untuk cek zonasi my-location dan rute menuju TES terdekat.',
    view: 'map',
    tab: 'official',
    selector: '#btn-map-pick',
  },
  {
    title: 'Kajian Resmi, Simulasi & Navigasi',
    summary: 'Beralih cepat antara kajian gempa MAGMA, skenario historis, dan kalkulator rute 20-20-20.',
    view: 'map',
    tab: 'location',
    selector: '.tab-bar',
  },
  {
    title: 'Pantau Multi-Bencana Indonesia',
    summary: 'Lihat status gunung api Level I–IV, letusan VEN/VONA terkini, gerakan tanah, dan umpan CAP.',
    view: 'map',
    tab: null,
    selector: '[data-view="multihazard"]',
  },
  {
    title: 'Evaluasi Metrik Perilaku & Sikap UX',
    summary: 'Tinjau Task Completion Rate, Time on Task, Misclick Rate, serta kuesioner SUS, CSAT, NPS & UEQ-S.',
    view: 'map',
    tab: null,
    selector: '[data-view="ux"]',
  },
];

function svgEl(tag, attrs = {}) {
  const node = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) {
    node.setAttribute(k, String(v));
  }
  return node;
}

function clamp(val, min, max) {
  return Math.max(min, Math.min(max, val));
}

export function initTourController({ onSwitchView, onSwitchTab, onTrackTour }) {
  const overlay = document.getElementById('tour-overlay');
  const btnSidebarTour = document.getElementById('btn-open-tour');

  let isAuthenticated = false;
  let currentUserId = 'anon';
  let isOpen = false;
  let index = 0;
  let rafId = null;

  const disabledKey = () => `${TOUR_DISABLED_KEY}:${currentUserId}`;
  const seenKey = () => `${TOUR_SEEN_SESSION_KEY}:${currentUserId}`;
  const isDisabled = () => localStorage.getItem(disabledKey()) === '1';
  const setDisabled = (disabled) => {
    if (disabled) localStorage.setItem(disabledKey(), '1');
    else localStorage.removeItem(disabledKey());
  };

  function closeTour({ markSeen = true } = {}) {
    isOpen = false;
    if (rafId) {
      cancelAnimationFrame(rafId);
      rafId = null;
    }
    if (overlay) {
      overlay.hidden = true;
      overlay.replaceChildren();
    }
    if (markSeen && isAuthenticated) {
      sessionStorage.setItem(seenKey(), '1');
    }
  }

  function buildArrowGeometry(cut, capBox) {
    const cutCx = cut.x + cut.w / 2;
    const cutCy = cut.y + cut.h / 2;
    const capCx = capBox.x + capBox.w / 2;
    const capCy = capBox.y + capBox.h / 2;

    let sx;
    let sy;
    let ex;
    let ey;

    if (capBox.placement === 'left') {
      sx = capBox.x + capBox.w + 8;
      sy = capBox.y + capBox.h * 0.45;
      ex = cut.x - 10;
      ey = cutCy;
    } else if (capBox.placement === 'right') {
      sx = capBox.x - 8;
      sy = capBox.y + capBox.h * 0.45;
      ex = cut.x + cut.w + 10;
      ey = cutCy;
    } else if (capBox.placement === 'above') {
      sx = capBox.x + Math.min(capBox.w * 0.65, capBox.w - 24);
      sy = capBox.y + capBox.h + 8;
      ex = cutCx;
      ey = cut.y - 10;
    } else {
      sx = capBox.x + Math.min(capBox.w * 0.65, capBox.w - 24);
      sy = capBox.y - 8;
      ex = cutCx;
      ey = cut.y + cut.h + 10;
    }

    // Arc gracefully perpendicular to chord
    const dx = ex - sx;
    const dy = ey - sy;
    const midX = (sx + ex) / 2;
    const midY = (sy + ey) / 2;
    const curveSign = capCy >= cutCy ? -1 : 1;
    const cx = midX + (Math.abs(dx) > Math.abs(dy) ? 0 : curveSign * 48);
    const cy = midY + (Math.abs(dx) > Math.abs(dy) ? -48 : 0);

    // Arrowhead tangent angle from quadratic Bézier derivative at t=1 (P2 - P1)
    const angle = Math.atan2(ey - cy, ex - cx);
    const headLen = 11;
    const a1x = ex - headLen * Math.cos(angle - Math.PI / 6);
    const a1y = ey - headLen * Math.sin(angle - Math.PI / 6);
    const a2x = ex - headLen * Math.cos(angle + Math.PI / 6);
    const a2y = ey - headLen * Math.sin(angle + Math.PI / 6);

    return {
      curvePath: `M ${sx.toFixed(1)} ${sy.toFixed(1)} Q ${cx.toFixed(1)} ${cy.toFixed(1)} ${ex.toFixed(1)} ${ey.toFixed(1)}`,
      headPath: `M ${a1x.toFixed(1)} ${a1y.toFixed(1)} L ${ex.toFixed(1)} ${ey.toFixed(1)} L ${a2x.toFixed(1)} ${a2y.toFixed(1)}`,
    };
  }

  function positionStep() {
    if (!isOpen || !overlay) return;
    const step = TOUR_STEPS[index];
    const target = document.querySelector(step.selector);
    if (!target) {
      closeTour();
      return;
    }

    target.scrollIntoView({ behavior: 'instant', block: 'center', inline: 'nearest' });

    const rect = target.getBoundingClientRect();
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const pad = 8;

    const cut = {
      x: clamp(rect.left - pad, 6, vw - 24),
      y: clamp(rect.top - pad, 6, vh - 24),
      w: Math.max(24, Math.min(rect.width + pad * 2, vw - 12)),
      h: Math.max(24, Math.min(rect.height + pad * 2, vh - 12)),
    };

    const capW = Math.min(340, vw - 48);
    const capH = 148;
    const spaceLeft = cut.x;
    const spaceRight = vw - (cut.x + cut.w);
    const spaceBelow = vh - (cut.y + cut.h);
    const spaceAbove = cut.y;

    let placement = 'below';
    let capX = clamp(cut.x, 24, vw - capW - 24);
    let capY = clamp(cut.y + cut.h + 56, 24, vh - capH - 64);

    if (spaceLeft >= capW + 70) {
      placement = 'left';
      capX = clamp(cut.x - capW - 64, 24, vw - capW - 24);
      capY = clamp(cut.y - 20, 24, vh - capH - 64);
    } else if (spaceRight >= capW + 70) {
      placement = 'right';
      capX = clamp(cut.x + cut.w + 64, 24, vw - capW - 24);
      capY = clamp(cut.y - 20, 24, vh - capH - 64);
    } else if (spaceAbove >= capH + 76) {
      placement = 'above';
      capX = clamp(cut.x - 40, 24, vw - capW - 24);
      capY = clamp(cut.y - capH - 64, 24, vh - capH - 64);
    } else if (spaceBelow >= capH + 76) {
      placement = 'below';
      capX = clamp(cut.x - 40, 24, vw - capW - 24);
      capY = clamp(cut.y + cut.h + 64, 24, vh - capH - 64);
    }

    const { curvePath, headPath } = buildArrowGeometry(cut, { x: capX, y: capY, w: capW, h: capH, placement });

    const svg = svgEl('svg', {
      class: 'tour-svg',
      width: vw,
      height: vh,
      viewBox: `0 0 ${vw} ${vh}`,
      'aria-hidden': 'true',
    });

    const defs = svgEl('defs');
    const mask = svgEl('mask', { id: 'tour-spot-mask' });
    mask.append(
      svgEl('rect', { x: 0, y: 0, width: vw, height: vh, fill: '#ffffff' }),
      svgEl('rect', { x: cut.x, y: cut.y, width: cut.w, height: cut.h, rx: 8, fill: '#000000' })
    );
    defs.appendChild(mask);

    svg.append(
      defs,
      svgEl('rect', {
        x: 0,
        y: 0,
        width: vw,
        height: vh,
        fill: 'rgba(11, 16, 18, 0.82)',
        mask: 'url(#tour-spot-mask)',
      }),
      svgEl('rect', {
        x: cut.x,
        y: cut.y,
        width: cut.w,
        height: cut.h,
        rx: 8,
        fill: 'none',
        stroke: '#ffffff',
        'stroke-width': 2.5,
      }),
      svgEl('path', {
        d: curvePath,
        fill: 'none',
        stroke: '#ffffff',
        'stroke-width': 2.5,
        'stroke-linecap': 'round',
      }),
      svgEl('path', {
        d: headPath,
        fill: 'none',
        stroke: '#ffffff',
        'stroke-width': 2.5,
        'stroke-linecap': 'round',
        'stroke-linejoin': 'round',
      })
    );

    const optOutInput = el('input', {
      type: 'checkbox',
      checked: isDisabled(),
      onchange: (e) => setDisabled(e.target.checked),
    });

    const caption = el(
      'div',
      {
        class: 'tour-caption',
        style: `left: ${Math.round(capX)}px; top: ${Math.round(capY)}px; width: ${Math.round(capW)}px;`,
      },
      el('div', { className: 'tour-caption-kicker meta-mono' }, `Panduan ${index + 1} / ${TOUR_STEPS.length}`),
      el('h3', { className: 'tour-caption-title' }, step.title),
      el('p', { className: 'tour-caption-desc' }, step.summary),
      el(
        'div',
        { className: 'tour-caption-controls' },
        el(
          'button',
          {
            type: 'button',
            className: 'tour-btn-ghost',
            id: 'btn-tour-prev',
            disabled: index === 0,
            onclick: () => {
              if (index > 0) {
                index -= 1;
                showStep();
              }
            },
          },
          'Kembali'
        ),
        el(
          'button',
          {
            type: 'button',
            className: 'tour-btn-solid',
            id: 'btn-tour-next',
            onclick: () => {
              if (index < TOUR_STEPS.length - 1) {
                index += 1;
                showStep();
              } else {
                closeTour();
              }
            },
          },
          index === TOUR_STEPS.length - 1 ? 'Selesai' : 'Lanjut'
        )
      ),
      el('label', { className: 'tour-optout-light' }, optOutInput, el('span', {}, 'Jangan tampilkan otomatis lagi'))
    );

    const skipBtn = el(
      'button',
      {
        type: 'button',
        className: 'tour-skip-pill',
        id: 'btn-tour-skip',
        onclick: closeTour,
      },
      'Skip'
    );

    overlay.replaceChildren(svg, caption, skipBtn);
    overlay.hidden = false;
  }

  function showStep() {
    const step = TOUR_STEPS[index];
    if (typeof onSwitchView === 'function' && step.view) {
      onSwitchView(step.view, { fromTour: true });
    }
    if (typeof onSwitchTab === 'function' && step.tab) {
      onSwitchTab(step.tab);
    }
    if (rafId) cancelAnimationFrame(rafId);
    rafId = requestAnimationFrame(() => positionStep());
  }

  function openTour() {
    if (!isAuthenticated) return;
    isOpen = true;
    index = 0;
    if (typeof onTrackTour === 'function') onTrackTour();
    showStep();
  }

  btnSidebarTour?.addEventListener('click', openTour);

  window.addEventListener('resize', () => {
    if (isOpen) positionStep();
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && isOpen) closeTour();
  });

  return {
    setAuthenticated(authenticated, { justLoggedIn = false, userId = 'anon' } = {}) {
      isAuthenticated = Boolean(authenticated);
      currentUserId = String(userId || 'anon');
      if (btnSidebarTour) btnSidebarTour.hidden = !isAuthenticated;
      if (!isAuthenticated) {
        closeTour({ markSeen: false });
        return;
      }
      if (justLoggedIn && !isDisabled() && sessionStorage.getItem(seenKey()) !== '1') {
        setTimeout(() => openTour(), 350);
      }
    },
    open: openTour,
    close: closeTour,
  };
}
