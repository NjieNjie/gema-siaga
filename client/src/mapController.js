import L from 'leaflet';
import { el } from './dom.js';

const BASEMAP_OSM = {
  url: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
  attribution: '© OpenStreetMap contributors',
};

export class HazardMapController {
  constructor(containerEl, { onMapPick } = {}) {
    this.containerEl = containerEl;
    this.onMapPick = onMapPick;
    this.map = L.map(containerEl, {
      center: [-2.5, 118.0],
      zoom: 5,
      minZoom: 4,
      maxZoom: 18,
      zoomControl: true,
    });

    this.theme = 'light';
    this.containerEl.setAttribute('data-map-theme', 'light');
    this.baseLayer = L.tileLayer(BASEMAP_OSM.url, {
      attribution: BASEMAP_OSM.attribution,
      maxZoom: 19,
    }).addTo(this.map);

    this.eqLayerGroup = L.layerGroup().addTo(this.map);
    this.mmiLayerGroup = L.layerGroup().addTo(this.map);
    this.routeLayerGroup = L.layerGroup().addTo(this.map);
    this.wmsOverlays = new Map();
    this.wmsOpacity = 0.65;
    this.pickMode = false;
    this.isDragging = false;
    this.lastFlownEventId = null;
    this.pendingView = null;

    this.map.on('dragstart', () => {
      this.isDragging = true;
    });
    this.map.on('dragend', () => {
      setTimeout(() => {
        this.isDragging = false;
      }, 220);
    });
    this.map.on('click', (event) => {
      if (!this.pickMode || this.isDragging) return;
      if (typeof this.onMapPick === 'function') {
        const { lat, lng } = event.latlng;
        this.setPickMode(false);
        this.onMapPick(Number(lat.toFixed(5)), Number(lng.toFixed(5)));
      }
    });
  }

  setTheme(theme) {
    const next = theme === 'dark' ? 'dark' : 'light';
    this.theme = next;
    this.containerEl.setAttribute('data-map-theme', next);
  }

  setPickMode(active) {
    this.pickMode = Boolean(active);
    this.containerEl.classList.toggle('is-picking', this.pickMode);
  }

  invalidateSize() {
    this.map.invalidateSize();
    const size = this.map.getSize();
    if (size.x > 0 && size.y > 0 && this.pendingView) {
      const pending = this.pendingView;
      this.pendingView = null;
      if (pending.type === 'bounds') {
        this.map.fitBounds(pending.bounds, { maxZoom: 15 });
      } else if (pending.type === 'point') {
        this.map.setView(pending.latlng, pending.zoom);
      }
    }
  }

  renderEarthquakes(items, activeId, attenuation, onSelect) {
    this.eqLayerGroup.clearLayers();
    this.mmiLayerGroup.clearLayers();

    let activeEvent = null;
    for (const eq of items || []) {
      if (!Number.isFinite(eq.latitude) || !Number.isFinite(eq.longitude)) continue;
      const isSelected = eq.id === activeId;
      if (isSelected) activeEvent = eq;

      const radius = Math.max(6, Math.min(18, (eq.magnitude || 4) * 2.2));
      const marker = L.circleMarker([eq.latitude, eq.longitude], {
        radius,
        color: isSelected ? '#0f5c6e' : '#b3261e',
        weight: isSelected ? 2.5 : 1.5,
        fillColor: '#b3261e',
        fillOpacity: isSelected ? 0.72 : 0.35,
      });

      marker.bindTooltip(`M ${eq.magnitude.toFixed(1)} · ${eq.lokasi || eq.judul}`, {
        direction: 'top',
      });
      marker.on('click', (e) => {
        L.DomEvent.stopPropagation(e);
        if (typeof onSelect === 'function') onSelect(eq.id);
      });
      marker.addTo(this.eqLayerGroup);
    }

    if (activeEvent && attenuation?.radiiKm) {
      // Render layered radial intensity heatmap zones (soft translucent fills, no harsh dashed borders).
      const heatPalette = [
        { match: 'VI+', fill: '#e03131', fillOpacity: 0.22, label: 'Area Guncangan Kuat' },
        { match: 'V', fill: '#f76707', fillOpacity: 0.16, label: 'Area Guncangan Sedang' },
        { match: 'IV', fill: '#f59f00', fillOpacity: 0.12, label: 'Area Guncangan Ringan' },
        { match: 'III', fill: '#1098ad', fillOpacity: 0.08, label: 'Area Guncangan Lemah' },
      ];
      const ordered = [...attenuation.radiiKm].sort((a, b) => b.radiusKm - a.radiusKm);
      for (const ring of ordered) {
        const style = heatPalette.find((h) => ring.label?.includes(h.match)) || {
          fill: ring.color || '#0f5c6e',
          fillOpacity: 0.1,
          label: 'Area Perkiraan Getaran',
        };
        L.circle([activeEvent.latitude, activeEvent.longitude], {
          radius: ring.radiusKm * 1000,
          color: style.fill,
          weight: 0.8,
          opacity: 0.35,
          fillColor: style.fill,
          fillOpacity: style.fillOpacity,
        })
          .bindTooltip(`${style.label} (~${ring.radiusKm} km)`)
          .addTo(this.mmiLayerGroup);
      }
      const size = this.map.getSize();
      if (this.routeLayerGroup.getLayers().length === 0 && activeEvent.id !== this.lastFlownEventId) {
        this.lastFlownEventId = activeEvent.id;
        if (size.x > 0 && size.y > 0) {
          this.map.flyTo([activeEvent.latitude, activeEvent.longitude], 7, { duration: 0.55 });
        } else {
          this.pendingView = { type: 'point', latlng: [activeEvent.latitude, activeEvent.longitude], zoom: 7 };
        }
      }
    }
  }

  renderEvacuationAssessment(assessment) {
    this.routeLayerGroup.clearLayers();
    if (!assessment?.coordinates) return;

    const { coordinates, evacuationRoute, isOverWater } = assessment;

    const userMarker = L.circleMarker([coordinates.lat, coordinates.lng], {
      radius: 8,
      color: '#ffffff',
      weight: 2.5,
      fillColor: isOverWater ? '#1c7ed6' : '#0f5c6e',
      fillOpacity: 0.96,
    }).bindTooltip(isOverWater ? 'Titik berada di perairan / laut' : 'Lokasi Anda');
    userMarker.addTo(this.routeLayerGroup);

    if (isOverWater || !evacuationRoute?.safeZone) {
      const size = this.map.getSize();
      if (size.x > 0 && size.y > 0) {
        this.map.setView([coordinates.lat, coordinates.lng], 11);
      } else {
        this.pendingView = { type: 'point', latlng: [coordinates.lat, coordinates.lng], zoom: 11 };
      }
      return;
    }

    const { safeZone, nearbySafeZones, hasRoadGeometry, roadCoordinates } = evacuationRoute;

    for (const alt of (nearbySafeZones || []).slice(1, 3)) {
      L.circleMarker([alt.lat, alt.lng], {
        radius: 6,
        color: '#0c5a2e',
        weight: 2,
        fillColor: '#ffffff',
        fillOpacity: 0.9,
      })
        .bindTooltip(`Alternatif aman: ${alt.name} (~${alt.elevationM} m)`)
        .addTo(this.routeLayerGroup);
    }

    const tesMarker = L.circleMarker([safeZone.lat, safeZone.lng], {
      radius: 9,
      color: '#ffffff',
      weight: 2.5,
      fillColor: '#0c5a2e',
      fillOpacity: 0.96,
    }).bindTooltip(`${safeZone.name} (ketinggian ~${safeZone.elevationM} meter)`);
    tesMarker.addTo(this.routeLayerGroup);

    if (hasRoadGeometry && Array.isArray(roadCoordinates) && roadCoordinates.length >= 2) {
      L.polyline(roadCoordinates, {
        color: '#0f5c6e',
        weight: 4.5,
        opacity: 0.92,
      })
        .bindTooltip('Rute jalan kaki menuju tempat aman terdekat')
        .addTo(this.routeLayerGroup);
    }

    const bounds = L.latLngBounds([
      [coordinates.lat, coordinates.lng],
      [safeZone.lat, safeZone.lng],
    ]);
    const padded = bounds.pad(0.35);
    const size = this.map.getSize();
    if (size.x > 0 && size.y > 0) {
      this.map.fitBounds(padded, { maxZoom: 15 });
    } else {
      this.pendingView = { type: 'bounds', bounds: padded };
    }
  }

  renderWmsControls(listContainer, layers, dataMode, renderIcon) {
    listContainer.replaceChildren();
    const now = new Date();
    const monthlyLayer = `pmbgi:prakiraan_${now.getFullYear()}_${now.getMonth() + 1}`;
    const fullList = [
      ...(layers || []),
      {
        layer: monthlyLayer,
        title: `Info Longsor (${now.getMonth() + 1}/${now.getFullYear()})`,
        category: 'Gerakan Tanah',
        icon: 'Mountain',
        tone: 'earth',
        description: 'Wilayah yang perlu waspada longsor bulan ini.',
      },
    ];

    for (const item of fullList) {
      const legendImg = el('img', {
        className: 'wms-legend-img',
        alt: `Keterangan warna ${item.title}`,
        loading: 'lazy',
      });
      const legendBox = el('div', { className: 'wms-legend-box', hidden: true }, legendImg);

      legendImg.addEventListener('error', () => {
        legendBox.hidden = true;
      });

      const checkbox = el('input', {
        type: 'checkbox',
        className: 'layer-toggle-input',
        value: item.layer,
        onchange: (e) => {
          row.classList.toggle('is-checked', e.target.checked);
          this.toggleWmsLayer(item.layer, e.target.checked, legendBox, legendImg);
        },
      });

      const iconNode = typeof renderIcon === 'function' ? renderIcon(item.icon || 'Layers') : null;
      const iconBadge = el('span', { className: `layer-icon-box tone-${item.tone || 'ocean'}` }, iconNode);

      const row = el(
        'label',
        { className: 'layer-card' },
        el(
          'div',
          { className: 'layer-card-main' },
          iconBadge,
          el(
            'div',
            { className: 'layer-card-copy' },
            el('strong', { className: 'layer-card-title' }, item.title),
            el('span', { className: 'layer-card-desc' }, item.description || item.category)
          ),
          checkbox
        ),
        legendBox
      );

      if (dataMode === 'demo') {
        checkbox.title = 'Lapisan peta ini membutuhkan koneksi langsung ke server PVMBG';
      }

      listContainer.appendChild(row);
    }
  }

  toggleWmsLayer(layerName, enabled, legendBoxEl, legendImgEl) {
    if (enabled) {
      if (!this.wmsOverlays.has(layerName)) {
        const wms = L.tileLayer.wms('/api/wms', {
          layers: layerName,
          format: 'image/png',
          transparent: true,
          version: '1.1.1',
          tiled: true,
          opacity: this.wmsOpacity,
          attribution: 'MAGMA Indonesia, PVMBG',
        });
        wms.addTo(this.map);
        this.wmsOverlays.set(layerName, wms);
      }
      if (legendBoxEl && legendImgEl) {
        legendImgEl.src = `/api/wms?service=WMS&version=1.1.1&request=GetLegendGraphic&layer=${encodeURIComponent(layerName)}&format=image/png`;
        legendBoxEl.hidden = false;
      }
    } else {
      const existing = this.wmsOverlays.get(layerName);
      if (existing) {
        this.map.removeLayer(existing);
        this.wmsOverlays.delete(layerName);
      }
      if (legendBoxEl) {
        legendBoxEl.hidden = true;
      }
    }
  }

  setWmsOpacity(opacity) {
    this.wmsOpacity = Number(opacity);
    for (const overlay of this.wmsOverlays.values()) {
      overlay.setOpacity(this.wmsOpacity);
    }
  }
}
