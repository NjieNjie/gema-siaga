import { OFFICIAL_DISCLAIMER, OFFICIAL_SOURCE, WMS_LAYER_CATALOG } from '../server/constants.js';
import { DEMO_EARTHQUAKES, HISTORICAL_SCENARIOS } from '../server/demoData.js';
import {
  COASTAL_SAFE_ZONES,
  QUICK_COASTAL_PRESETS,
  buildAttenuationProfile,
  computeEvacuationRoute,
  estimatePgaAndMmi,
  haversineKm,
} from '../server/impactEngine.js';
import {
  sanitizeOfficialHtml,
  validateDateIso,
  validateIdentifier,
  validateIndonesiaCoords,
  validatePage,
  validateSearchQuery,
  validateWmsLayer,
  validateWmsRequest,
} from '../server/sanitizer.js';
import { MagmaKvGateway } from './magmaKvGateway.js';

const SECURITY_HEADERS = {
  'Content-Security-Policy': [
    "default-src 'self'",
    "script-src 'self'",
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: https://tile.openstreetmap.org https://*.tile.openstreetmap.org https://vsi.esdm.go.id",
    "font-src 'self'",
    "connect-src 'self'",
    "frame-ancestors 'none'",
    "base-uri 'self'",
    "object-src 'none'",
    "form-action 'self'",
  ].join('; '),
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Permissions-Policy': 'geolocation=(self), camera=(), microphone=(), payment=()',
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Strict-Transport-Security': 'max-age=31536000; includeSubDomains',
};

function jsonResponse(body, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      ...SECURITY_HEADERS,
      ...extraHeaders,
    },
  });
}

function withSecurityHeaders(response) {
  const headers = new Headers(response.headers);
  for (const [k, v] of Object.entries(SECURITY_HEADERS)) {
    headers.set(k, v);
  }
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

export function createWorkerHandler(deps = {}) {
  return {
    async fetch(request, env, ctx) {
      const url = new URL(request.url);
      const path = url.pathname;

      if (!path.startsWith('/api')) {
        if (env.ASSETS) {
          const assetRes = await env.ASSETS.fetch(request);
          return withSecurityHeaders(assetRes);
        }
        return jsonResponse({ error: 'Not Found' }, 404);
      }

      if (request.method !== 'GET') {
        return jsonResponse({ error: 'Metode tidak diizinkan.' }, 405);
      }

      const gateway = deps.gatewayFactory
        ? deps.gatewayFactory(env)
        : new MagmaKvGateway(env, {
            fetchImpl: deps.fetchImpl,
            now: deps.now,
            cacheStorage: deps.cacheStorage,
          });

      try {
        if (path === '/api/health') {
          return jsonResponse({
            ok: true,
            service: 'gema-siaga',
            runtime: 'cloudflare-workers',
            source: OFFICIAL_SOURCE,
            disclaimer: OFFICIAL_DISCLAIMER,
            timestamp: new Date().toISOString(),
          });
        }

        if (path === '/api/system/status') {
          const gwStatus = await gateway.getGatewayStatus();
          return jsonResponse({
            service: 'gema-siaga',
            gateway: gwStatus,
            wmsLayers: WMS_LAYER_CATALOG,
            source: OFFICIAL_SOURCE,
            disclaimer: OFFICIAL_DISCLAIMER,
            securityPosture: {
              serverSideAuthOnly: true,
              secretKeyMasked: true,
              oneHourLoginCooldown: true,
              minPollingSec: 60,
              cspEnforced: true,
              htmlSanitizationEnabled: true,
              openSourceRuntimeOnly: true,
            },
          });
        }

        if (path === '/api/earthquakes') {
          const search = validateSearchQuery(url.searchParams.get('search'));
          const startCheck = validateDateIso(url.searchParams.get('start_date'));
          const endCheck = validateDateIso(url.searchParams.get('end_date'));
          if (!startCheck.valid || !endCheck.valid) {
            return jsonResponse({ error: startCheck.error || endCheck.error }, 400);
          }
          if (startCheck.value && endCheck.value && startCheck.value > endCheck.value) {
            return jsonResponse({ error: 'start_date tidak boleh lebih besar dari end_date.' }, 400);
          }
          const page = validatePage(url.searchParams.get('page'), 1);
          const forceRefresh = url.searchParams.get('refresh') === '1';

          const data = await gateway.getEarthquakes({
            search,
            startDate: startCheck.value,
            endDate: endCheck.value,
            page,
            forceRefresh,
          });

          const activeId = validateIdentifier(url.searchParams.get('selected') || '');
          const activeEvent = (activeId && data.items.find((item) => item.id === activeId)) || data.latest || null;
          const attenuation = activeEvent ? buildAttenuationProfile(activeEvent) : null;

          return jsonResponse({
            items: data.items,
            latest: data.latest,
            activeEvent,
            attenuation,
            mode: data.mode,
            stale: data.stale,
            updatedAt: data.updatedAt,
            upstreamReachable: data.upstreamReachable,
            source: data.source,
            disclaimer: data.disclaimer,
            diagnostic: data.diagnostic || null,
          });
        }

        if (path.startsWith('/api/earthquakes/')) {
          const rawId = decodeURIComponent(path.slice('/api/earthquakes/'.length));
          const id = validateIdentifier(rawId, 100);
          if (!id) return jsonResponse({ error: 'ID gempa tidak valid.' }, 400);
          const result = await gateway.getEarthquakeById(id);
          return jsonResponse({
            ...result,
            attenuation: result.item ? buildAttenuationProfile(result.item) : null,
          });
        }

        if (path === '/api/scenarios') {
          return jsonResponse({
            scenarios: HISTORICAL_SCENARIOS.map((s) => ({
              ...s,
              rekomendasiHtml: sanitizeOfficialHtml(`<p>${s.rekomendasi}</p>`),
              deskripsiHtml: sanitizeOfficialHtml(`<p>${s.deskripsi}</p>`),
              attenuation: buildAttenuationProfile(s),
            })),
            presets: QUICK_COASTAL_PRESETS,
            safeZones: COASTAL_SAFE_ZONES,
            source: 'Skenario latihan historis berbasis karakteristik tektonik Indonesia',
            disclaimer:
              'DATA SIMULASI LATIHAN HISTORIS — bukan prakiraan kejadian mendatang dan bukan informasi resmi terkini PVMBG.',
          });
        }

        if (path === '/api/location/assess') {
          const coordCheck = validateIndonesiaCoords(url.searchParams.get('lat'), url.searchParams.get('lng'));
          if (!coordCheck.valid) return jsonResponse({ error: coordCheck.error }, 400);
          const { lat, lng } = coordCheck;

          const eqId = validateIdentifier(url.searchParams.get('eqId') || '', 100);
          const scenarioId = validateIdentifier(url.searchParams.get('scenarioId') || '', 100);

          let targetEvent = null;
          let eventMeta = null;

          if (scenarioId) {
            targetEvent = HISTORICAL_SCENARIOS.find((s) => s.id === scenarioId) || HISTORICAL_SCENARIOS[0];
            eventMeta = { isScenario: true, label: targetEvent.judul };
          } else if (eqId) {
            const eqRes = await gateway.getEarthquakeById(eqId);
            targetEvent = eqRes.item;
            eventMeta = { isScenario: false, label: targetEvent?.judul || 'Kajian Gempa Terpilih' };
          } else {
            const eqList = await gateway.getEarthquakes({ page: 1 });
            targetEvent = eqList.latest || DEMO_EARTHQUAKES[0];
            eventMeta = { isScenario: false, label: targetEvent?.judul || 'Kajian Gempa Terbaru' };
          }

          const [hazardResult, evacuationRoute] = await Promise.all([
            gateway.getLocationHazard(lat, lng),
            computeEvacuationRoute(lat, lng, {
              osrmBaseUrl: gateway.osrmBaseUrl,
              fetchImpl: deps.osrmFetchImpl || deps.fetchImpl,
            }),
          ]);

          let localShaking = null;
          if (targetEvent && Number.isFinite(targetEvent.latitude) && Number.isFinite(targetEvent.longitude)) {
            const distKm = haversineKm(lat, lng, targetEvent.latitude, targetEvent.longitude);
            localShaking = {
              ...estimatePgaAndMmi(targetEvent.magnitude, targetEvent.kedalaman, distKm),
              eventTitle: eventMeta.label,
              isScenario: eventMeta.isScenario,
              eventMagnitude: targetEvent.magnitude,
              eventDepthKm: targetEvent.kedalaman,
            };
          }

          return jsonResponse({
            coordinates: { lat, lng },
            hazard: hazardResult.hazard,
            localShaking,
            evacuationRoute,
            mode: hazardResult.mode,
            stale: hazardResult.stale,
            updatedAt: hazardResult.updatedAt,
            upstreamReachable: hazardResult.upstreamReachable,
            source: hazardResult.source,
            disclaimer: hazardResult.disclaimer,
            diagnostic: hazardResult.diagnostic || null,
          });
        }

        if (path === '/api/multihazard') {
          const forceRefresh = url.searchParams.get('refresh') === '1';
          const data = await gateway.getMultihazardSnapshot(forceRefresh);
          return jsonResponse(data);
        }

        if (path === '/api/provinces') {
          const data = await gateway.getProvinces();
          return jsonResponse(data);
        }

        if (path === '/api/ground-movement') {
          const provinceId = validateIdentifier(url.searchParams.get('province_id') || '', 20);
          const search = validateSearchQuery(url.searchParams.get('search'));
          const page = validatePage(url.searchParams.get('page'), 1);
          const data = await gateway.getGroundMovements({ provinceId, search, page });
          return jsonResponse(data);
        }

        if (path === '/api/wms') {
          const getParam = (name) => url.searchParams.get(name) ?? url.searchParams.get(name.toUpperCase()) ?? '';
          const requestType = validateWmsRequest(getParam('request'));
          if (!requestType) {
            return jsonResponse(
              { error: 'Operasi WMS tidak diizinkan. Hanya GetMap dan GetLegendGraphic yang tersedia.' },
              403
            );
          }

          const layerParam =
            requestType === 'GetLegendGraphic' ? getParam('layer') : getParam('layers');

          if (!validateWmsLayer(layerParam)) {
            return jsonResponse({ error: 'Layer WMS tidak termasuk dalam whitelist resmi pmbgi PVMBG.' }, 403);
          }

          const forwarded =
            requestType === 'GetLegendGraphic'
              ? { service: 'WMS', version: '1.1.1', request: 'GetLegendGraphic', layer: layerParam, format: 'image/png' }
              : {
                  service: 'WMS',
                  version: '1.1.1',
                  request: 'GetMap',
                  layers: layerParam,
                  styles: '',
                  format: 'image/png',
                  transparent: 'true',
                  tiled: 'true',
                  width: '256',
                  height: '256',
                  srs: 'EPSG:3857',
                  bbox: getParam('bbox'),
                };

          try {
            const tileRes = await gateway.proxyWms(forwarded);
            return withSecurityHeaders(tileRes);
          } catch (err) {
            const status = err.status === 400 || err.status === 404 ? err.status : 503;
            return jsonResponse({ error: err.message || 'Layer WMS sementara tidak tersedia.' }, status);
          }
        }

        return jsonResponse({ error: 'Endpoint API tidak ditemukan.' }, 404);
      } catch (err) {
        console.error(JSON.stringify({ ts: new Date().toISOString(), event: 'worker_error', path, message: err.message }));
        const status = err.status || (err.code === 'HTTP_429' ? 429 : 502);
        return jsonResponse(
          {
            error: 'Terjadi kendala saat memproses data kebencanaan.',
            detail: err.message || 'Kesalahan server internal.',
            code: err.code || 'INTERNAL_ERROR',
            source: OFFICIAL_SOURCE,
            disclaimer: OFFICIAL_DISCLAIMER,
          },
          status
        );
      }
    },
  };
}

export default createWorkerHandler();
