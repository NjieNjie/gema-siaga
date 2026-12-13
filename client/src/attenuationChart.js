const SVG_NS = 'http://www.w3.org/2000/svg';

function svgEl(tag, attrs = {}, text = '') {
  const node = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) {
    node.setAttribute(k, String(v));
  }
  if (text) {
    node.textContent = text;
  }
  return node;
}

/**
 * Render an accessible, crisp SVG seismic attenuation curve (MMI vs Distance km)
 * following Unslop chart rules: muted grid, mono tabular ticks, single accent marker.
 */
export function renderAttenuationChart(container, attenuation, userPoint = null) {
  container.replaceChildren();

  if (!attenuation?.curve || attenuation.curve.length === 0) {
    const empty = document.createElement('p');
    empty.className = 'panel-subtitle';
    empty.textContent = 'Pilih gempa untuk melihat perkiraan getaran berdasarkan jarak.';
    container.appendChild(empty);
    return;
  }

  const width = 640;
  const height = 220;
  const pad = { top: 18, right: 20, bottom: 34, left: 54 };
  const plotW = width - pad.left - pad.right;
  const plotH = height - pad.top - pad.bottom;

  const maxDist = 350;
  const minMmi = 1;
  const maxMmi = 9;

  const xOf = (dist) => pad.left + (Math.min(maxDist, Math.max(0, dist)) / maxDist) * plotW;
  const yOf = (mmi) =>
    pad.top + plotH - ((Math.min(maxMmi, Math.max(minMmi, mmi)) - minMmi) / (maxMmi - minMmi)) * plotH;

  const svg = svgEl('svg', {
    viewBox: `0 0 ${width} ${height}`,
    class: 'chart-svg',
    role: 'img',
    'aria-label': 'Grafik perkiraan kekuatan guncangan berdasarkan jarak dari pusat gempa hingga 350 kilometer',
  });

  svg.appendChild(svgEl('title', {}, 'Grafik Perkiraan Kekuatan Guncangan Menurut Jarak'));

  // Horizontal grid lines labeled with everyday shaking descriptors
  const tickLabels = {
    2: 'Lemah',
    4: 'Ringan',
    6: 'Kuat',
    8: 'Parah',
  };
  for (const mmiTick of [2, 4, 6, 8]) {
    const y = yOf(mmiTick);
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
          'fill-opacity': '0.68',
          'font-size': '11',
          'font-family': 'Public Sans, sans-serif',
        },
        tickLabels[mmiTick] || String(mmiTick)
      )
    );
  }

  // Distance axis ticks
  for (const dTick of [0, 70, 140, 210, 280, 350]) {
    const x = xOf(dTick);
    svg.appendChild(
      svgEl(
        'text',
        {
          x,
          y: height - 10,
          'text-anchor': 'middle',
          fill: 'currentColor',
          'fill-opacity': '0.6',
          'font-size': '11',
          'font-family': 'IBM Plex Mono, monospace',
        },
        `${dTick} km`
      )
    );
  }

  // Area + Curve path
  const points = attenuation.curve.map((pt) => [xOf(pt.distanceKm), yOf(pt.mmiNumeric)]);
  const lineD = points.map(([x, y], idx) => `${idx === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`).join(' ');
  const areaD = `${lineD} L${points[points.length - 1][0].toFixed(1)},${yOf(minMmi).toFixed(1)} L${points[0][0].toFixed(1)},${yOf(minMmi).toFixed(1)} Z`;

  svg.appendChild(
    svgEl('path', {
      d: areaD,
      fill: 'var(--accent)',
      'fill-opacity': '0.09',
    })
  );

  svg.appendChild(
    svgEl('path', {
      d: lineD,
      fill: 'none',
      stroke: 'var(--ink-primary)',
      'stroke-width': '2',
      'stroke-linecap': 'round',
      'stroke-linejoin': 'round',
    })
  );

  // User checked location marker (single cobalt accent moment)
  if (userPoint && Number.isFinite(userPoint.distanceKm) && userPoint.distanceKm <= maxDist) {
    const ux = xOf(userPoint.distanceKm);
    const uy = yOf(userPoint.mmiNumeric);

    svg.appendChild(
      svgEl('line', {
        x1: ux,
        y1: pad.top,
        x2: ux,
        y2: pad.top + plotH,
        stroke: 'var(--link-color)',
        'stroke-width': '1.5',
        'stroke-dasharray': '4 3',
      })
    );
    svg.appendChild(
      svgEl('circle', {
        cx: ux,
        cy: uy,
        r: '5',
        fill: 'var(--accent)',
        stroke: 'var(--ink-primary)',
        'stroke-width': '2',
      })
    );
    const labelAnchor = ux > width - 170 ? 'end' : 'start';
    const labelOffset = labelAnchor === 'end' ? -8 : 8;
    svg.appendChild(
      svgEl(
        'text',
        {
          x: ux + labelOffset,
          y: pad.top + 12,
          'text-anchor': labelAnchor,
          fill: 'var(--link-color)',
          'font-size': '11',
          'font-weight': '600',
          'font-family': 'IBM Plex Mono, monospace',
        },
        `Lokasi Anda: ${userPoint.distanceKm} km · ${userPoint.label}`
      )
    );
  }

  container.appendChild(svg);
}
