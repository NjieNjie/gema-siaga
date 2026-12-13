import { el } from './dom.js';

const SVG_NS = 'http://www.w3.org/2000/svg';

function svgEl(tag, attrs = {}, text = '') {
  const node = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    node.setAttribute(k, String(v));
  }
  if (text) node.textContent = text;
  return node;
}

function shortDateLabel(dateKey) {
  if (!dateKey || !/^\d{4}-\d{2}-\d{2}$/.test(dateKey)) return dateKey || '-';
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
  const [, m, d] = dateKey.split('-');
  return `${Number(d)} ${months[Number(m) - 1] || m}`;
}

function extractDateKey(eq) {
  const raw = String(eq?.local_datetime || eq?.date || '');
  const m = raw.match(/\d{4}-\d{2}-\d{2}/);
  return m ? m[0] : 'Lainnya';
}

function filterEarthquakesByTab(earthquakes, tab) {
  const list = Array.isArray(earthquakes) ? earthquakes : [];
  if (tab === 'm5') return list.filter((eq) => Number(eq.magnitude || 0) >= 5.0);
  if (tab === 'shallow') return list.filter((eq) => Number(eq.kedalaman || 999) <= 60);
  return list;
}

function buildFrequencySvg(buckets, selectedKey, onSelectBucket) {
  const width = 620;
  const height = 210;
  const pad = { top: 24, right: 16, bottom: 34, left: 32 };
  const plotW = width - pad.left - pad.right;
  const plotH = height - pad.top - pad.bottom;

  const svg = svgEl('svg', {
    viewBox: `0 0 ${width} ${height}`,
    class: 'mh-chart-svg',
    role: 'img',
    'aria-label': 'Grafik frekuensi dan kekuatan puncak gempa per tanggal',
  });

  if (buckets.length === 0) {
    svg.appendChild(
      svgEl(
        'text',
        { x: width / 2, y: height / 2, 'text-anchor': 'middle', fill: 'currentColor', 'fill-opacity': '0.55', 'font-size': '13' },
        'Tidak ada kejadian gempa untuk filter ini.'
      )
    );
    return svg;
  }

  const maxCount = Math.max(1, ...buckets.map((b) => b.count));

  for (let tick = 0; tick <= maxCount; tick += Math.max(1, Math.ceil(maxCount / 3))) {
    const y = pad.top + plotH - (tick / maxCount) * plotH;
    svg.appendChild(
      svgEl('line', {
        x1: pad.left,
        y1: y,
        x2: width - pad.right,
        y2: y,
        stroke: 'currentColor',
        'stroke-opacity': '0.1',
        'stroke-width': '1',
      })
    );
    svg.appendChild(
      svgEl(
        'text',
        {
          x: pad.left - 8,
          y: y + 4,
          'text-anchor': 'end',
          fill: 'currentColor',
          'fill-opacity': '0.58',
          'font-size': '10.5',
          'font-family': 'IBM Plex Mono, monospace',
        },
        String(tick)
      )
    );
  }

  const slotW = plotW / Math.max(buckets.length, 1);
  const barW = Math.min(44, Math.max(14, slotW * 0.56));

  buckets.forEach((b, idx) => {
    const x = pad.left + slotW * idx + (slotW - barW) / 2;
    const h = Math.max(8, (b.count / maxCount) * plotH);
    const y = pad.top + plotH - h;
    const isSelected = b.dateKey === selectedKey;
    const color = b.maxMag >= 6 ? '#dc2626' : b.maxMag >= 5 ? '#ea580c' : '#eab308';

    const grp = svgEl('g', {
      class: `mh-bar-group${isSelected ? ' is-selected' : ''}`,
      tabindex: '0',
      role: 'button',
      'aria-label': `${shortDateLabel(b.dateKey)}: ${b.count} gempa, puncak M ${b.maxMag.toFixed(1)}`,
    });

    grp.addEventListener('mouseenter', () => onSelectBucket(b.dateKey, false));
    grp.addEventListener('click', () => onSelectBucket(b.dateKey, true));
    grp.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        onSelectBucket(b.dateKey, true);
      }
    });

    grp.appendChild(
      svgEl('rect', {
        x,
        y,
        width: barW,
        height: h,
        rx: 5,
        fill: color,
        'fill-opacity': isSelected ? '1' : '0.82',
        stroke: isSelected ? '#111214' : 'none',
        'stroke-width': isSelected ? '2' : '0',
      })
    );

    grp.appendChild(
      svgEl(
        'text',
        {
          x: x + barW / 2,
          y: y - 6,
          'text-anchor': 'middle',
          fill: 'currentColor',
          'font-size': '10.5',
          'font-weight': '700',
          'font-family': 'IBM Plex Mono, monospace',
        },
        `M${b.maxMag.toFixed(1)}`
      )
    );

    grp.appendChild(
      svgEl(
        'text',
        {
          x: x + barW / 2,
          y: height - 10,
          'text-anchor': 'middle',
          fill: 'currentColor',
          'fill-opacity': isSelected ? '0.95' : '0.68',
          'font-size': '10.5',
          'font-weight': isSelected ? '700' : '400',
          'font-family': 'IBM Plex Mono, monospace',
        },
        shortDateLabel(b.dateKey)
      )
    );

    svg.appendChild(grp);
  });

  return svg;
}

function buildVolcanoDonutSvg(levelItems) {
  const size = 148;
  const cx = size / 2;
  const cy = size / 2;
  const radius = 52;
  const strokeWidth = 18;
  const circumference = 2 * Math.PI * radius;

  const total = Math.max(
    1,
    levelItems.reduce((acc, g) => acc + Number(g.jumlah || 0), 0)
  );

  const svg = svgEl('svg', {
    viewBox: `0 0 ${size} ${size}`,
    width: String(size),
    height: String(size),
    class: 'mh-donut-svg',
    role: 'img',
    'aria-label': `Proporsi status ${total} gunung api Indonesia`,
  });

  svg.appendChild(
    svgEl('circle', {
      cx,
      cy,
      r: radius,
      fill: 'none',
      stroke: 'currentColor',
      'stroke-opacity': '0.08',
      'stroke-width': strokeWidth,
    })
  );

  const colors = { 4: '#dc2626', 3: '#ea580c', 2: '#eab308', 1: '#16a34a' };
  let offset = 0;

  for (const grp of [...levelItems].sort((a, b) => b.level - a.level)) {
    const count = Number(grp.jumlah || 0);
    if (count <= 0) continue;
    const segLen = (count / total) * circumference;
    svg.appendChild(
      svgEl('circle', {
        cx,
        cy,
        r: radius,
        fill: 'none',
        stroke: colors[grp.level] || '#64748b',
        'stroke-width': strokeWidth,
        'stroke-dasharray': `${segLen} ${circumference - segLen}`,
        'stroke-dashoffset': String(-offset),
        transform: `rotate(-90 ${cx} ${cy})`,
      })
    );
    offset += segLen;
  }

  svg.appendChild(
    svgEl(
      'text',
      {
        x: cx,
        y: cy + 2,
        'text-anchor': 'middle',
        fill: 'currentColor',
        'font-size': '24',
        'font-weight': '700',
        'font-family': 'IBM Plex Mono, monospace',
      },
      String(total)
    )
  );
  svg.appendChild(
    svgEl(
      'text',
      {
        x: cx,
        y: cy + 18,
        'text-anchor': 'middle',
        fill: 'currentColor',
        'fill-opacity': '0.62',
        'font-size': '10.5',
      },
      'Gunung Api'
    )
  );

  return svg;
}

/**
 * Render interactive Multi-Hazard analytics dashboard:
 * 1) Earthquake frequency + peak magnitude chart with live filter pills & bar inspection
 * 2) Depth & magnitude distribution + tsunami status breakdown
 * 3) Volcano level donut + landslide frequency by province (clickable cross-filters)
 */
export function renderMultihazardAnalytics(
  containerEl,
  { earthquakes = [], multihazard = null, onSelectEarthquake, onFilterVolcanoLevel, onFilterProvince } = {}
) {
  if (!containerEl) return;

  let activeTab = 'all';
  let activeDateKey = null;

  const freqCard = el('article', { className: 'panel mh-analytics-wide' });
  const distCard = el('article', { className: 'panel' });
  const hazardMixCard = el('article', { className: 'panel' });

  function renderFrequencyCard() {
    const filtered = filterEarthquakesByTab(earthquakes, activeTab);
    const byDate = new Map();

    for (const eq of filtered) {
      const dateKey = extractDateKey(eq);
      const entry = byDate.get(dateKey) || { dateKey, count: 0, maxMag: 0, topEq: eq };
      entry.count += 1;
      const mag = Number(eq.magnitude || 0);
      if (mag >= entry.maxMag) {
        entry.maxMag = mag;
        entry.topEq = eq;
      }
      byDate.set(dateKey, entry);
    }

    const buckets = Array.from(byDate.values())
      .sort((a, b) => a.dateKey.localeCompare(b.dateKey))
      .slice(-10);

    if (!activeDateKey || !buckets.some((b) => b.dateKey === activeDateKey)) {
      activeDateKey = buckets[buckets.length - 1]?.dateKey || null;
    }

    const avgMag = filtered.length
      ? (filtered.reduce((acc, eq) => acc + Number(eq.magnitude || 0), 0) / filtered.length).toFixed(1)
      : '-';
    const maxMag = filtered.length
      ? Math.max(...filtered.map((eq) => Number(eq.magnitude || 0))).toFixed(1)
      : '-';
    const shallowPct = filtered.length
      ? Math.round((filtered.filter((eq) => Number(eq.kedalaman || 999) <= 60).length / filtered.length) * 100)
      : 0;

    const selectedBucket = buckets.find((b) => b.dateKey === activeDateKey) || null;
    const callout = el(
      'div',
      { className: 'mh-callout-bar' },
      selectedBucket
        ? el(
            'div',
            { className: 'mh-callout-copy' },
            el('strong', { className: 'meta-mono' }, shortDateLabel(selectedBucket.dateKey)),
            el(
              'span',
              {},
              `${selectedBucket.count} kejadian · Puncak M ${selectedBucket.maxMag.toFixed(1)} (${selectedBucket.topEq?.lokasi || selectedBucket.topEq?.judul || '-'})`
            )
          )
        : el('span', { className: 'list-card-meta' }, 'Pilih batang tanggal untuk melihat rincian kejadian.'),
      selectedBucket?.topEq && typeof onSelectEarthquake === 'function'
        ? el(
            'button',
            {
              type: 'button',
              className: 'btn btn-secondary btn-sm',
              onclick: () => onSelectEarthquake(selectedBucket.topEq.id),
            },
            'Lihat di Peta'
          )
        : null
    );

    const tabs = [
      { id: 'all', label: 'Semua' },
      { id: 'm5', label: 'M ≥ 5.0' },
      { id: 'shallow', label: 'Dangkal (≤60 km)' },
    ];

    const tabRow = el(
      'div',
      { className: 'mh-filter-pills', role: 'group', 'aria-label': 'Filter frekuensi gempa' },
      ...tabs.map((t) =>
        el(
          'button',
          {
            type: 'button',
            className: `mh-filter-pill${activeTab === t.id ? ' is-active' : ''}`,
            'aria-pressed': String(activeTab === t.id),
            onclick: () => {
              activeTab = t.id;
              activeDateKey = null;
              renderFrequencyCard();
            },
          },
          t.label
        )
      )
    );

    const kpiRow = el(
      'div',
      { className: 'mh-micro-kpis' },
      el('div', { className: 'metric-box' }, el('span', { className: 'metric-label' }, 'Total Kejadian'), el('span', { className: 'metric-value' }, String(filtered.length))),
      el('div', { className: 'metric-box' }, el('span', { className: 'metric-label' }, 'Tertinggi'), el('span', { className: 'metric-value' }, maxMag === '-' ? '-' : `M ${maxMag}`)),
      el('div', { className: 'metric-box' }, el('span', { className: 'metric-label' }, 'Rata-rata'), el('span', { className: 'metric-value' }, avgMag === '-' ? '-' : `M ${avgMag}`)),
      el('div', { className: 'metric-box' }, el('span', { className: 'metric-label' }, 'Gempa Dangkal'), el('span', { className: 'metric-value' }, `${shallowPct}%`))
    );

    const svgWrap = el('div', { className: 'chart-wrap' });
    svgWrap.appendChild(
      buildFrequencySvg(buckets, activeDateKey, (dateKey, jumpToMap) => {
        activeDateKey = dateKey;
        if (jumpToMap) {
          const hit = buckets.find((b) => b.dateKey === dateKey);
          if (hit?.topEq && typeof onSelectEarthquake === 'function') {
            onSelectEarthquake(hit.topEq.id);
            return;
          }
        }
        renderFrequencyCard();
      })
    );

    freqCard.replaceChildren(
      el(
        'div',
        { className: 'panel-header' },
        el('div', {}, el('h2', { className: 'panel-title' }, 'Analisis Frekuensi & Magnitudo Gempa Bumi'), el('p', { className: 'panel-subtitle' }, 'Klik atau arahkan ke batang tanggal untuk melihat puncak guncangan dan membuka lokasi pada peta.')),
        tabRow
      ),
      kpiRow,
      svgWrap,
      callout
    );
  }

  function renderDistributionCard() {
    const total = earthquakes.length;
    const shallow = earthquakes.filter((e) => Number(e.kedalaman || 0) <= 60).length;
    const mid = earthquakes.filter((e) => Number(e.kedalaman || 0) > 60 && Number(e.kedalaman || 0) <= 300).length;
    const deep = earthquakes.filter((e) => Number(e.kedalaman || 0) > 300).length;

    const magLow = earthquakes.filter((e) => Number(e.magnitude || 0) < 5.0).length;
    const magMed = earthquakes.filter((e) => Number(e.magnitude || 0) >= 5.0 && Number(e.magnitude || 0) < 6.0).length;
    const magHigh = earthquakes.filter((e) => Number(e.magnitude || 0) >= 6.0).length;

    const tsunamiAlert = earthquakes.filter((e) => Boolean(e.berpotensi_tsunami)).length;
    const tsunamiSafe = Math.max(0, total - tsunamiAlert);

    const pct = (n) => (total > 0 ? Math.round((n / total) * 100) : 0);

    const depthItems = [
      { label: 'Dangkal (≤ 60 km)', count: shallow, color: '#ea580c' },
      { label: 'Menengah (61–300 km)', count: mid, color: '#eab308' },
      { label: 'Dalam (> 300 km)', count: deep, color: '#3b82f6' },
    ];

    const magItems = [
      { label: 'M < 5.0 (Ringan–Sedang)', count: magLow, color: '#eab308' },
      { label: 'M 5.0 – 5.9 (Kuat)', count: magMed, color: '#ea580c' },
      { label: 'M ≥ 6.0 (Signifikan)', count: magHigh, color: '#dc2626' },
    ];

    distCard.replaceChildren(
      el('div', { className: 'panel-header' }, el('h2', { className: 'panel-title' }, 'Distribusi Kedalaman & Kekuatan Gempa')),
      el(
        'div',
        { className: 'mh-dist-block' },
        el('div', { className: 'visual-subblock-head' }, el('span', {}, 'Proporsi Kedalaman Hiposenter'), el('span', { className: 'meta-mono' }, `${total} gempa`)),
        el(
          'div',
          { className: 'mh-stacked-bar' },
          ...depthItems
            .filter((d) => d.count > 0)
            .map((d) =>
              el('span', {
                style: `width:${Math.max(4, pct(d.count))}%;background:${d.color};`,
                title: `${d.label}: ${d.count} (${pct(d.count)}%)`,
              })
            )
        ),
        el(
          'div',
          { className: 'mh-legend-list' },
          ...depthItems.map((d) =>
            el(
              'div',
              { className: 'mh-legend-row' },
              el('span', { className: 'mh-dot', style: `background:${d.color};` }),
              el('span', { className: 'mh-legend-name' }, d.label),
              el('strong', { className: 'meta-mono' }, `${d.count} (${pct(d.count)}%)`)
            )
          )
        )
      ),
      el(
        'div',
        { className: 'mh-dist-block' },
        el('div', { className: 'visual-subblock-head' }, el('span', {}, 'Rentang Magnitudo & Tsunami'), el('span', { className: 'mono-badge badge-safe' }, `${tsunamiSafe} Aman · ${tsunamiAlert} Waspada`)),
        el(
          'div',
          { className: 'mh-prov-bars' },
          ...magItems.map((m) =>
            el(
              'div',
              { className: 'mh-hrow' },
              el('div', { className: 'mh-hrow-head' }, el('span', {}, m.label), el('strong', { className: 'meta-mono' }, `${m.count}`)),
              el(
                'div',
                { className: 'mh-htrack' },
                el('span', { className: 'mh-hfill', style: `width:${total > 0 ? Math.round((m.count / total) * 100) : 0}%;background:${m.color};` })
              )
            )
          )
        )
      )
    );
  }

  function renderHazardMixCard() {
    const levels = multihazard?.volcanoStatusDate?.latest || [];
    const gmItems = multihazard?.groundMovements || [];

    const byProv = new Map();
    for (const gm of gmItems) {
      const prov = String(gm.provinsi || 'Lainnya').trim();
      byProv.set(prov, (byProv.get(prov) || 0) + 1);
    }
    const topProvs = Array.from(byProv.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 5);
    const maxProv = Math.max(1, ...topProvs.map((p) => p[1]));

    const levelColors = { 4: '#dc2626', 3: '#ea580c', 2: '#eab308', 1: '#16a34a' };

    hazardMixCard.replaceChildren(
      el('div', { className: 'panel-header' }, el('h2', { className: 'panel-title' }, 'Proporsi Gunung Api & Sebaran Longsor')),
      el(
        'div',
        { className: 'mh-donut-wrap' },
        buildVolcanoDonutSvg(levels),
        el(
          'div',
          { className: 'mh-donut-legend' },
          ...[...levels]
            .sort((a, b) => b.level - a.level)
            .map((grp) =>
              el(
                'button',
                {
                  type: 'button',
                  className: 'mh-donut-btn',
                  onclick: () => {
                    if (typeof onFilterVolcanoLevel === 'function') onFilterVolcanoLevel(grp.level);
                  },
                },
                el('span', { className: 'mh-dot', style: `background:${levelColors[grp.level] || '#64748b'};` }),
                el('span', { className: 'mh-legend-name' }, grp.status),
                el('strong', { className: 'meta-mono' }, String(grp.jumlah ?? 0))
              )
            )
        )
      ),
      el(
        'div',
        { className: 'mh-dist-block' },
        el('div', { className: 'visual-subblock-head' }, el('span', {}, 'Provinsi dengan Laporan Gerakan Tanah'), el('span', { className: 'meta-mono' }, `${gmItems.length} laporan`)),
        topProvs.length > 0
          ? el(
              'div',
              { className: 'mh-prov-bars' },
              ...topProvs.map(([prov, count]) =>
                el(
                  'button',
                  {
                    type: 'button',
                    className: 'mh-prov-btn',
                    onclick: () => {
                      if (typeof onFilterProvince === 'function') onFilterProvince(prov);
                    },
                  },
                  el('div', { className: 'mh-hrow-head' }, el('span', {}, prov), el('strong', { className: 'meta-mono' }, `${count} lokasi`)),
                  el('div', { className: 'mh-htrack' }, el('span', { className: 'mh-hfill', style: `width:${Math.round((count / maxProv) * 100)}%;background:#c2410c;` }))
                )
              )
            )
          : el('div', { className: 'empty-box' }, 'Memuat data tanggapan gerakan tanah...')
      )
    );
  }

  renderFrequencyCard();
  renderDistributionCard();
  renderHazardMixCard();

  containerEl.replaceChildren(
    el('div', { className: 'mh-analytics-grid' }, freqCard, distCard, hazardMixCard)
  );
}
