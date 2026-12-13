import L from 'leaflet';
import { el } from './dom.js';
import { lookupVolcanoCoords } from './volcanoCoords.js';

const BASEMAPS = {
  satellite: {
    url: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
    attribution: 'Tiles © Esri — World Imagery',
  },
  osm: {
    url: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
    attribution: '© OpenStreetMap contributors',
  },
};

const VOLCANO_LEVEL_STYLES = {
  4: { color: '#dc2626', ring: '#ffffff', size: 28, pulse: true, label: 'Level IV (Awas)' },
  3: { color: '#ea580c', ring: '#ffffff', size: 26, pulse: true, label: 'Level III (Siaga)' },
  2: { color: '#eab308', ring: '#111214', size: 22, pulse: false, label: 'Level II (Waspada)' },
  1: { color: '#16a34a', ring: '#ffffff', size: 19, pulse: false, label: 'Level I (Normal)' },
};

const VOLCANO_SVG_SHAPE =
  '<svg viewBox="0 0 24 24" width="66%" height="66%" fill="currentColor" aria-hidden="true"><path d="M12 3c.7 0 1.4.4 1.8 1-.3.8-1 1.4-1.8 1.4S10.5 4.8 10.2 4c.4-.6 1.1-1 1.8-1zm-2.4 5h4.8l5.6 11H4l5.6-11zm1.3 2.3L8.2 16h7.6l-2.7-5.7h-2.2z"/></svg>';

const LANDSLIDE_SVG_SHAPE =
  '<svg viewBox="0 0 24 24" width="66%" height="66%" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 19h18M4 19V7l7 5 3 4 5 3"/><circle cx="15.5" cy="7.5" r="1.6" fill="currentColor" stroke="none"/><circle cx="19" cy="11" r="1.4" fill="currentColor" stroke="none"/></svg>';

const EARTHQUAKE_SVG_SHAPE =
  '<svg viewBox="0 0 24 24" width="66%" height="66%" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="2 12 6.5 12 9 5.5 12.5 18.5 15.5 9.5 17.8 12 22 12"/></svg>';

function makePinIcon(shapeHtml, bgColor, fgColor, borderColor, size, pulse = false) {
  return L.divIcon({
    className: 'gema-map-pin-wrap',
    iconSize: [size, size],
    iconAnchor: [size / 2, size / 2],
    html: `<span class="gema-map-pin${pulse ? ' is-pulse' : ''}" style="width:${size}px;height:${size}px;background:${bgColor};color:${fgColor};border-color:${borderColor}">${shapeHtml}</span>`,
  });
}

export class HazardMapController {
  constructor(containerEl, { onMapPick } = {}) {
    this.containerEl = containerEl;
    this.onMapPick = onMapPick;
    this.map = L.map(containerEl, {
      center: [-2.5, 118.0],
      zoom: 5,
      minZoom: 4,
      maxZoom: 18,
      zoomControl: false,
    });

    L.control.zoom({ position: 'bottomright' }).addTo(this.map);

    const ResetControl = L.Control.extend({
      options: { position: 'bottomright' },
      onAdd: () => {
        const wrap = L.DomUtil.create('div', 'leaflet-bar leaflet-control gema-reset-ctrl');
        const btn = L.DomUtil.create('a', 'gema-reset-btn', wrap);
        btn.href = '#';
        btn.title = 'Reset tampilan ke seluruh Indonesia';
        btn.setAttribute('aria-label', 'Reset tampilan peta Indonesia');
        btn.textContent = 'ID';
        L.DomEvent.disableClickPropagation(wrap);
        L.DomEvent.on(btn, 'click', (e) => {
          L.DomEvent.preventDefault(e);
          this.map.flyTo([-2.5, 118.0], 5, { duration: 0.45 });
        });
        return wrap;
      },
    });
    new ResetControl().addTo(this.map);

    this.theme = 'light';
    this.basemap = 'satellite';
    this.containerEl.setAttribute('data-map-theme', 'light');
    this.containerEl.setAttribute('data-basemap', 'satellite');

    this.baseLayer = L.tileLayer(BASEMAPS.satellite.url, {
      attribution: BASEMAPS.satellite.attribution,
      maxZoom: 19,
    }).addTo(this.map);

    this.mmiLayerGroup = L.layerGroup().addTo(this.map);
    this.eqLayerGroup = L.layerGroup().addTo(this.map);
    this.landslideLayerGroup = L.layerGroup().addTo(this.map);
    this.volcanoGroups = {
      1: L.layerGroup().addTo(this.map),
      2: L.layerGroup().addTo(this.map),
      3: L.layerGroup().addTo(this.map),
      4: L.layerGroup().addTo(this.map),
    };
    this.routeLayerGroup = L.layerGroup().addTo(this.map);

    this.visibility = {
      volcano_4: true,
      volcano_3: true,
      volcano_2: true,
      volcano_1: true,
      earthquakes: true,
      landslides: true,
    };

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

  setBasemap(name) {
    const key = name === 'osm' ? 'osm' : 'satellite';
    if (key === this.basemap) return;
    this.basemap = key;
    this.containerEl.setAttribute('data-basemap', key);
    if (this.baseLayer) {
      this.map.removeLayer(this.baseLayer);
    }
    const spec = BASEMAPS[key];
    this.baseLayer = L.tileLayer(spec.url, {
      attribution: spec.attribution,
      maxZoom: 19,
    }).addTo(this.map);
    this.baseLayer.bringToBack();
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

  setHazardVisibility(key, visible) {
    const show = Boolean(visible);
    this.visibility[key] = show;

    if (key === 'earthquakes') {
      if (show) {
        this.mmiLayerGroup.addTo(this.map);
        this.eqLayerGroup.addTo(this.map);
      } else {
        this.map.removeLayer(this.mmiLayerGroup);
        this.map.removeLayer(this.eqLayerGroup);
      }
      return;
    }

    if (key === 'landslides') {
      if (show) this.landslideLayerGroup.addTo(this.map);
      else this.map.removeLayer(this.landslideLayerGroup);
      return;
    }

    const match = key.match(/^volcano_([1-4])$/);
    if (match) {
      const lvl = Number(match[1]);
      const grp = this.volcanoGroups[lvl];
      if (!grp) return;
      if (show) grp.addTo(this.map);
      else this.map.removeLayer(grp);
    }
  }

  renderVolcanoes(volcanoLevels, latestVen, onSelectVolcano) {
    for (const lvl of [1, 2, 3, 4]) {
      this.volcanoGroups[lvl].clearLayers();
    }

    const latestVenName = String(latestVen?.nama_gunung_api || '').trim().toLowerCase();

    for (const grp of volcanoLevels || []) {
      const lvl = Number(grp.level);
      const targetGroup = this.volcanoGroups[lvl];
      const style = VOLCANO_LEVEL_STYLES[lvl] || VOLCANO_LEVEL_STYLES[1];
      if (!targetGroup) continue;

      for (const v of grp.daftar_gunungapi || []) {
        const isVenMatch = Boolean(latestVenName && String(v.name || '').trim().toLowerCase() === latestVenName);
        let coords = lookupVolcanoCoords(v.name);
        if (isVenMatch && Number.isFinite(latestVen?.latitude) && Number.isFinite(latestVen?.longitude)) {
          coords = { lat: Number(latestVen.latitude), lng: Number(latestVen.longitude) };
        }
        if (!coords) continue;

        const fgColor = lvl === 2 ? '#111214' : '#ffffff';
        const icon = makePinIcon(VOLCANO_SVG_SHAPE, style.color, fgColor, style.ring, style.size, style.pulse);
        const marker = L.marker([coords.lat, coords.lng], { icon });
        marker.bindTooltip(`G. ${v.name} · ${grp.status}`, { direction: 'top', offset: [0, -style.size / 2] });
        marker.on('click', (e) => {
          L.DomEvent.stopPropagation(e);
          if (typeof onSelectVolcano === 'function') {
            onSelectVolcano({
              name: v.name,
              date: v.date,
              level: lvl,
              status: grp.status,
              lat: coords.lat,
              lng: coords.lng,
              latestVen: isVenMatch ? latestVen : null,
            });
          }
        });
        marker.addTo(targetGroup);
      }
    }
  }

  renderLandslides(items, onSelectLandslide) {
    this.landslideLayerGroup.clearLayers();
    for (const gm of items || []) {
      const lat = Number(gm.latitude);
      const lng = Number(gm.longitude);
      if (!Number.isFinite(lat) || !Number.isFinite(lng) || (lat === 0 && lng === 0)) continue;

      const icon = makePinIcon(LANDSLIDE_SVG_SHAPE, '#c2410c', '#ffffff', '#ffffff', 22, false);
      const marker = L.marker([lat, lng], { icon });
      marker.bindTooltip(`Gerakan Tanah · ${gm.kabupaten_kota || gm.provinsi || gm.judul}`, {
        direction: 'top',
        offset: [0, -11],
      });
      marker.on('click', (e) => {
        L.DomEvent.stopPropagation(e);
        if (typeof onSelectLandslide === 'function') onSelectLandslide(gm);
      });
      marker.addTo(this.landslideLayerGroup);
    }
  }

  renderEarthquakes(items, activeId, attenuation, onSelect, { forceFly = false } = {}) {
    this.eqLayerGroup.clearLayers();
    this.mmiLayerGroup.clearLayers();

    let activeEvent = null;
    for (const eq of items || []) {
      if (!Number.isFinite(eq.latitude) || !Number.isFinite(eq.longitude)) continue;
      const isSelected = eq.id === activeId;
      if (isSelected) activeEvent = eq;

      const pinPx = Math.round(Math.max(20, Math.min(34, (eq.magnitude || 4) * 4.4)));
      const icon = makePinIcon(
        EARTHQUAKE_SVG_SHAPE,
        '#e03131',
        '#ffffff',
        isSelected ? '#f7d117' : '#ffffff',
        pinPx,
        isSelected
      );
      const marker = L.marker([eq.latitude, eq.longitude], { icon, zIndexOffset: isSelected ? 600 : 200 });

      marker.bindTooltip(`Gempa M ${eq.magnitude.toFixed(1)} · ${eq.lokasi || eq.judul}`, {
        direction: 'top',
      });
      marker.on('click', (e) => {
        L.DomEvent.stopPropagation(e);
        if (typeof onSelect === 'function') onSelect(eq.id);
      });
      marker.addTo(this.eqLayerGroup);
    }

    if (activeEvent && attenuation?.radiiKm) {
      const heatPalette = [
        { match: 'VI+', fill: '#e03131', fillOpacity: 0.24, label: 'Area Guncangan Kuat' },
        { match: 'V', fill: '#f76707', fillOpacity: 0.17, label: 'Area Guncangan Sedang' },
        { match: 'IV', fill: '#f59f00', fillOpacity: 0.12, label: 'Area Guncangan Ringan' },
        { match: 'III', fill: '#38bdf8', fillOpacity: 0.08, label: 'Area Guncangan Lemah' },
      ];
      const ordered = [...attenuation.radiiKm].sort((a, b) => b.radiusKm - a.radiusKm);
      for (const ring of ordered) {
        const style = heatPalette.find((h) => ring.label?.includes(h.match)) || {
          fill: ring.color || '#f7d117',
          fillOpacity: 0.1,
          label: 'Area Perkiraan Getaran',
        };
        L.circle([activeEvent.latitude, activeEvent.longitude], {
          radius: ring.radiusKm * 1000,
          color: style.fill,
          weight: 1,
          opacity: 0.45,
          fillColor: style.fill,
          fillOpacity: style.fillOpacity,
        })
          .bindTooltip(`${style.label} (~${ring.radiusKm} km)`)
          .addTo(this.mmiLayerGroup);
      }

      const size = this.map.getSize();
      const shouldFly =
        !this.isDragging &&
        (forceFly || (this.routeLayerGroup.getLayers().length === 0 && activeEvent.id !== this.lastFlownEventId));

      if (shouldFly) {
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
      color: '#111214',
      weight: 2.5,
      fillColor: isOverWater ? '#38bdf8' : '#f7d117',
      fillOpacity: 0.98,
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
        color: '#135e33',
        weight: 2,
        fillColor: '#ffffff',
        fillOpacity: 0.92,
      })
        .bindTooltip(`Alternatif aman: ${alt.name} (~${alt.elevationM} mdpl)`)
        .addTo(this.routeLayerGroup);
    }

    const tesMarker = L.circleMarker([safeZone.lat, safeZone.lng], {
      radius: 9,
      color: '#ffffff',
      weight: 2.5,
      fillColor: '#16a34a',
      fillOpacity: 0.98,
    }).bindTooltip(`${safeZone.name} (~${safeZone.elevationM} mdpl)`);
    tesMarker.addTo(this.routeLayerGroup);

    if (hasRoadGeometry && Array.isArray(roadCoordinates) && roadCoordinates.length >= 2) {
      L.polyline(roadCoordinates, {
        color: '#f7d117',
        weight: 5,
        opacity: 0.96,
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
        description: 'Wilayah rawan longsor bulan ini.',
      },
    ];

    for (const item of fullList) {
      const legendImg = el('img', {
        className: 'wms-legend-img',
        alt: `Legenda ${item.title}`,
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
