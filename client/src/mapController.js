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
    this.pendingView = null;

    this.map.on('click', (event) => {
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
      // Draw outer-to-inner concentric estimated MMI contours (derived model).
      const ordered = [...attenuation.radiiKm].sort((a, b) => b.radiusKm - a.radiusKm);
      for (const ring of ordered) {
        L.circle([activeEvent.latitude, activeEvent.longitude], {
          radius: ring.radiusKm * 1000,
          color: ring.color,
          weight: 1.25,
          dashArray: '4 4',
          fillColor: ring.color,
          fillOpacity: 0.06,
          interactive: false,
        }).addTo(this.mmiLayerGroup);
      }
      const size = this.map.getSize();
      if (this.routeLayerGroup.getLayers().length === 0) {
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
    if (!assessment?.coordinates || !assessment?.evacuationRoute) return;

    const { coordinates, evacuationRoute } = assessment;
    const { safeZone, coordinates: pathCoords, routingSource } = evacuationRoute;

    const userMarker = L.circleMarker([coordinates.lat, coordinates.lng], {
      radius: 8,
      color: '#ffffff',
      weight: 2,
      fillColor: '#0f5c6e',
      fillOpacity: 0.95,
    }).bindTooltip('Lokasi Anda');
    userMarker.addTo(this.routeLayerGroup);

    const tesMarker = L.circleMarker([safeZone.lat, safeZone.lng], {
      radius: 8,
      color: '#ffffff',
      weight: 2,
      fillColor: '#0c5a2e',
      fillOpacity: 0.95,
    }).bindTooltip(`${safeZone.name} (ketinggian ~${safeZone.elevationM} meter)`);
    tesMarker.addTo(this.routeLayerGroup);

    const polyline = L.polyline(pathCoords, {
      color: '#0f5c6e',
      weight: 3.5,
      opacity: 0.9,
      dashArray: routingSource === 'fallback-geodetic' ? '6 6' : null,
    });
    polyline.addTo(this.routeLayerGroup);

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

  renderWmsControls(listContainer, layers, dataMode) {
    listContainer.replaceChildren();
    const now = new Date();
    const monthlyLayer = `pmbgi:prakiraan_${now.getFullYear()}_${now.getMonth() + 1}`;
    const fullList = [
      ...(layers || []),
      {
        layer: monthlyLayer,
        title: `Prakiraan Gerakan Tanah (${now.getMonth() + 1}/${now.getFullYear()})`,
        category: 'Gerakan Tanah',
        description: 'Overlay kerentanan gerakan tanah bulanan resmi PVMBG.',
      },
    ];

    for (const item of fullList) {
      const checkbox = el('input', {
        type: 'checkbox',
        value: item.layer,
        onchange: (e) => this.toggleWmsLayer(item.layer, e.target.checked, legendImg),
      });

      const legendImg = el('img', {
        className: 'wms-legend-img',
        alt: `Legenda ${item.title}`,
        hidden: true,
        loading: 'lazy',
      });

      legendImg.addEventListener('error', () => {
        legendImg.hidden = true;
      });

      const row = el(
        'div',
        { className: 'wms-layer-item' },
        el('label', { className: 'wms-layer-check' }, checkbox, el('span', {}, item.title)),
        el('span', { className: 'list-card-meta' }, `${item.category} · ${item.layer}`),
        legendImg
      );

      if (dataMode === 'demo') {
        checkbox.title = 'Lapisan peta ini membutuhkan koneksi langsung ke server PVMBG';
      }

      listContainer.appendChild(row);
    }
  }

  toggleWmsLayer(layerName, enabled, legendImgEl) {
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
      if (legendImgEl) {
        legendImgEl.src = `/api/wms?service=WMS&version=1.1.1&request=GetLegendGraphic&layer=${encodeURIComponent(layerName)}&format=image/png`;
        legendImgEl.hidden = false;
      }
    } else {
      const existing = this.wmsOverlays.get(layerName);
      if (existing) {
        this.map.removeLayer(existing);
        this.wmsOverlays.delete(layerName);
      }
      if (legendImgEl) {
        legendImgEl.hidden = true;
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
