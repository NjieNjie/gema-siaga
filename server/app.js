import compression from 'compression';
import express from 'express';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  OFFICIAL_DISCLAIMER,
  OFFICIAL_SOURCE,
  WMS_LAYER_CATALOG,
  getRuntimeConfig,
  loadDotEnv,
} from './config.js';
import { DEMO_EARTHQUAKES, HISTORICAL_SCENARIOS } from './demoData.js';
import {
  COASTAL_SAFE_ZONES,
  QUICK_COASTAL_PRESETS,
  buildAttenuationProfile,
  computeEvacuationRoute,
  estimatePgaAndMmi,
  haversineKm,
} from './impactEngine.js';
import { MagmaGateway } from './magmaClient.js';
import {
  sanitizeOfficialHtml,
  validateDateIso,
  validateIdentifier,
  validateIndonesiaCoords,
  validatePage,
  validateSearchQuery,
  validateWmsLayer,
  validateWmsRequest,
} from './sanitizer.js';

function createIpRateLimiter({ windowMs, maxRequests, keyPrefix }) {
  const hits = new Map();
  return (req, res, next) => {
    const ip = req.ip || req.socket?.remoteAddress || 'unknown';
    const key = `${keyPrefix}:${ip}`;
    const now = Date.now();
    let bucket = hits.get(key);
    if (!bucket || now >= bucket.resetAt) {
      bucket = { count: 0, resetAt: now + windowMs };
      hits.set(key, bucket);
    }
    bucket.count += 1;
    if (hits.size > 2000) {
      for (const [k, v] of hits.entries()) {
        if (now >= v.resetAt) hits.delete(k);
      }
    }
    if (bucket.count > maxRequests) {
      const retrySec = Math.max(1, Math.ceil((bucket.resetAt - now) / 1000));
      res.set('Retry-After', String(retrySec));
      return res.status(429).json({
        error: 'Terlalu banyak permintaan dari IP ini. Silakan tunggu sebentar.',
        retryAfterSec: retrySec,
      });
    }
    return next();
  };
}

function securityHeadersMiddleware(req, res, next) {
  res.setHeader(
    'Content-Security-Policy',
    [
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
    ].join('; ')
  );
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'geolocation=(self), camera=(), microphone=(), payment=()');
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
  if (req.secure || req.headers['x-forwarded-proto'] === 'https') {
    res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  }
  next();
}

export function createApp(options = {}) {
  const rootDir = options.rootDir || process.cwd();
  if (!options.skipDotEnv) {
    loadDotEnv(rootDir);
  }
  const config = options.config || getRuntimeConfig(options.env || process.env, rootDir);
  const gateway = options.gateway || new MagmaGateway(config, options.gatewayDeps);
  const distDir = options.distDir || resolve(rootDir, 'dist', 'public');

  const app = express();
  app.disable('x-powered-by');
  app.use(compression());
  app.use(securityHeadersMiddleware);

  const apiLimiter = createIpRateLimiter({
    windowMs: 60_000,
    maxRequests: 120,
    keyPrefix: 'api',
  });
  const assessLimiter = createIpRateLimiter({
    windowMs: 60_000,
    maxRequests: 30,
    keyPrefix: 'assess',
  });

  app.use('/api', apiLimiter);

  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      service: 'gema-siaga',
      source: OFFICIAL_SOURCE,
      disclaimer: OFFICIAL_DISCLAIMER,
      timestamp: new Date().toISOString(),
    });
  });

  app.get('/api/system/status', async (_req, res) => {
    await gateway.init();
    res.json({
      service: 'gema-siaga',
      gateway: gateway.getGatewayStatus(),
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
  });

  app.get('/api/earthquakes', async (req, res, next) => {
    try {
      const search = validateSearchQuery(req.query.search);
      const startCheck = validateDateIso(req.query.start_date);
      const endCheck = validateDateIso(req.query.end_date);
      if (!startCheck.valid || !endCheck.valid) {
        return res.status(400).json({ error: startCheck.error || endCheck.error });
      }
      if (startCheck.value && endCheck.value && startCheck.value > endCheck.value) {
        return res.status(400).json({ error: 'start_date tidak boleh lebih besar dari end_date.' });
      }
      const page = validatePage(req.query.page, 1);
      const forceRefresh = req.query.refresh === '1';

      const data = await gateway.getEarthquakes({
        search,
        startDate: startCheck.value,
        endDate: endCheck.value,
        page,
        forceRefresh,
      });

      const activeId = validateIdentifier(String(req.query.selected || ''));
      const activeEvent =
        (activeId && data.items.find((item) => item.id === activeId)) || data.latest || null;
      const attenuation = activeEvent ? buildAttenuationProfile(activeEvent) : null;

      return res.json({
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
    } catch (err) {
      return next(err);
    }
  });

  app.get('/api/earthquakes/:id', async (req, res, next) => {
    try {
      const id = validateIdentifier(req.params.id, 100);
      if (!id) {
        return res.status(400).json({ error: 'ID gempa tidak valid.' });
      }
      const result = await gateway.getEarthquakeById(id);
      const attenuation = result.item ? buildAttenuationProfile(result.item) : null;
      return res.json({
        ...result,
        attenuation,
      });
    } catch (err) {
      return next(err);
    }
  });

  app.get('/api/scenarios', (_req, res) => {
    res.json({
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
  });

  app.get('/api/location/assess', assessLimiter, async (req, res, next) => {
    try {
      const coordCheck = validateIndonesiaCoords(req.query.lat, req.query.lng);
      if (!coordCheck.valid) {
        return res.status(400).json({ error: coordCheck.error });
      }
      const { lat, lng } = coordCheck;

      const eqId = validateIdentifier(String(req.query.eqId || ''), 100);
      const scenarioId = validateIdentifier(String(req.query.scenarioId || ''), 100);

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
          osrmBaseUrl: config.osrmBaseUrl,
          fetchImpl: options.osrmFetchImpl,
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

      return res.json({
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
    } catch (err) {
      return next(err);
    }
  });

  app.get('/api/multihazard', async (req, res, next) => {
    try {
      const forceRefresh = req.query.refresh === '1';
      const data = await gateway.getMultihazardSnapshot(forceRefresh);
      return res.json(data);
    } catch (err) {
      return next(err);
    }
  });

  app.get('/api/provinces', async (_req, res, next) => {
    try {
      const data = await gateway.getProvinces();
      return res.json(data);
    } catch (err) {
      return next(err);
    }
  });

  app.get('/api/ground-movement', async (req, res, next) => {
    try {
      const provinceId = validateIdentifier(String(req.query.province_id || ''), 20);
      const search = validateSearchQuery(req.query.search);
      const page = validatePage(req.query.page, 1);
      const data = await gateway.getGroundMovements({ provinceId, search, page });
      return res.json(data);
    } catch (err) {
      return next(err);
    }
  });

  app.get('/api/wms', async (req, res) => {
    const getParam = (name) => String(req.query[name] ?? req.query[name.toUpperCase()] ?? '');
    const requestType = validateWmsRequest(getParam('request'));
    if (!requestType) {
      return res.status(403).json({
        error: 'Operasi WMS tidak diizinkan. Hanya GetMap dan GetLegendGraphic yang tersedia.',
      });
    }

    const layerParam =
      requestType === 'GetLegendGraphic' ? getParam('layer') : getParam('layers');

    if (!validateWmsLayer(layerParam)) {
      return res.status(403).json({
        error: 'Layer WMS tidak termasuk dalam whitelist resmi pmbgi PVMBG.',
      });
    }

    const forwarded =
      requestType === 'GetLegendGraphic'
        ? {
            service: 'WMS',
            version: '1.1.1',
            request: 'GetLegendGraphic',
            layer: layerParam,
            format: 'image/png',
          }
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
      const tile = await gateway.proxyWms(forwarded);
      res.setHeader('Content-Type', tile.contentType);
      res.setHeader('Cache-Control', 'public, max-age=3600');
      return res.status(200).send(tile.buffer);
    } catch (err) {
      const status = err.status === 400 || err.status === 404 ? err.status : 503;
      return res.status(status).json({ error: err.message || 'Layer WMS sementara tidak tersedia.' });
    }
  });

  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'Endpoint API tidak ditemukan.' });
  });

  if (existsSync(distDir)) {
    app.use(express.static(distDir, { maxAge: '1h', index: 'index.html' }));
    app.get('/{*splat}', (_req, res) => {
      res.sendFile(resolve(distDir, 'index.html'));
    });
  }

  // eslint-disable-next-line no-unused-vars
  app.use((err, _req, res, _next) => {
    const status = err.status || (err.code === 'HTTP_429' ? 429 : 502);
    res.status(status).json({
      error: 'Terjadi kendala saat memproses data kebencanaan.',
      detail: err.message || 'Kesalahan server internal.',
      code: err.code || 'INTERNAL_ERROR',
      source: OFFICIAL_SOURCE,
      disclaimer: OFFICIAL_DISCLAIMER,
    });
  });

  return { app, gateway, config };
}
