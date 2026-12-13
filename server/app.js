import compression from 'compression';
import express from 'express';
import { existsSync } from 'node:fs';
import { chmod, mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import {
  buildClearSessionCookie,
  buildSessionCookie,
  deriveSessionSecret,
  emailToStorageKey,
  hashPassword,
  isSameOriginRequest,
  normalizeEmail,
  parseCookies,
  sanitizeChecklist,
  sanitizeDisplayName,
  sanitizeSavedLocations,
  signSessionToken,
  verifyGoogleIdToken,
  verifyPassword,
  verifySessionToken,
} from './authCore.js';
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
import { answerDisasterChat, validateChatPayload } from './chatAssistant.js';
import {
  createDefaultUxAggregate,
  formatUxAggregatePublic,
  mergeUxAggregate,
  validateUxSubmission,
} from './uxMetricsCore.js';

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
      "script-src 'self' https://accounts.google.com/gsi/client",
      "style-src 'self' 'unsafe-inline' https://accounts.google.com/gsi/style",
      "img-src 'self' data: https://tile.openstreetmap.org https://*.tile.openstreetmap.org https://server.arcgisonline.com https://vsi.esdm.go.id https://*.esdm.go.id https://lh3.googleusercontent.com",
      "font-src 'self'",
      "connect-src 'self' https://accounts.google.com/gsi/",
      "frame-src https://accounts.google.com/gsi/",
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
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin-allow-popups');
  if (req.secure || req.headers['x-forwarded-proto'] === 'https') {
    res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  }
  next();
}

async function readJsonFileSafe(filePath, fallback) {
  try {
    return JSON.parse(await readFile(filePath, 'utf8'));
  } catch {
    return fallback;
  }
}

async function writeJsonFileAtomic(filePath, value, mode = 0o600) {
  const dir = resolve(filePath, '..');
  await mkdir(dir, { recursive: true });
  const tmpPath = `${filePath}.${Date.now()}.${Math.random().toString(16).slice(2)}.tmp`;
  await writeFile(tmpPath, JSON.stringify(value, null, 2), { mode });
  await rename(tmpPath, filePath);
  await chmod(filePath, mode).catch(() => {});
}

function toPublicUser(user) {
  if (!user) return null;
  return {
    id: user.sub,
    email: user.email,
    name: user.name,
    provider: user.provider,
    picture: user.picture || null,
    savedLocations: Array.isArray(user.savedLocations) ? user.savedLocations : [],
    checklist: user.checklist && typeof user.checklist === 'object' ? user.checklist : {},
  };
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
  app.use(express.json({ limit: '16kb' }));
  app.use(securityHeadersMiddleware);

  const usersFile = resolve(config.cacheDir, 'users.json');
  const uxFile = resolve(config.cacheDir, 'ux-metrics.json');
  const sessionSecretPromise = deriveSessionSecret(
    config.sessionSecret,
    config.secretKey || `${config.rootDir}:dev`
  );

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
  const authLimiter = createIpRateLimiter({
    windowMs: 15 * 60_000,
    maxRequests: 40,
    keyPrefix: 'auth',
  });
  const chatBurstLimiter = createIpRateLimiter({
    windowMs: 60_000,
    maxRequests: 8,
    keyPrefix: 'chat_min',
  });
  const chatHourlyLimiter = createIpRateLimiter({
    windowMs: 3_600_000,
    maxRequests: 30,
    keyPrefix: 'chat_hr',
  });

  app.use('/api', apiLimiter);

  const isSecureReq = (req) => Boolean(req.secure || req.headers['x-forwarded-proto'] === 'https');
  const requireSameOrigin = (req, res) => {
    const ok = isSameOriginRequest(
      req.headers.origin,
      req.headers.host,
      req.headers['sec-fetch-site']
    );
    if (!ok) {
      res.status(403).json({ error: 'Permintaan lintas origin tidak diizinkan.' });
      return false;
    }
    return true;
  };

  const getCurrentUser = async (req) => {
    const cookies = parseCookies(req.headers.cookie || '');
    const token = cookies.gema_session;
    if (!token) return null;
    const secret = await sessionSecretPromise;
    const claims = await verifySessionToken(token, secret);
    if (!claims) return null;
    const usersDb = await readJsonFileSafe(usersFile, {});
    const key = await emailToStorageKey(claims.email);
    const stored = usersDb[key];
    return stored || {
      sub: claims.sub,
      email: claims.email,
      name: claims.name,
      provider: claims.provider,
      savedLocations: [],
      checklist: {},
    };
  };

  app.get('/api/auth/config', (_req, res) => {
    res.json({
      googleEnabled: Boolean(config.googleClientId),
      googleClientId: config.googleClientId || null,
      registrationEnabled: true,
      guestEnabled: true,
    });
  });

  app.get('/api/auth/me', async (req, res) => {
    const user = await getCurrentUser(req);
    if (!user) {
      return res.json({ authenticated: false, mode: 'guest', user: null });
    }
    return res.json({ authenticated: true, mode: user.provider, user: toPublicUser(user) });
  });

  app.post('/api/auth/register', authLimiter, async (req, res) => {
    if (!requireSameOrigin(req, res)) return;
    const email = normalizeEmail(req.body?.email || '');
    const password = String(req.body?.password || '');
    const name = sanitizeDisplayName(req.body?.name, email);

    if (!email) {
      return res.status(400).json({ error: 'Format alamat email tidak valid.' });
    }
    if (password.length < 8 || password.length > 128) {
      return res.status(400).json({ error: 'Kata sandi wajib 8 hingga 128 karakter.' });
    }

    const usersDb = await readJsonFileSafe(usersFile, {});
    const key = await emailToStorageKey(email);
    if (usersDb[key]) {
      return res.status(409).json({ error: 'Email sudah terdaftar. Silakan masuk dengan akun Anda.' });
    }

    const passwordHash = await hashPassword(password);
    const sub = `usr_${key.slice(10, 26)}`;
    const record = {
      sub,
      email,
      name,
      provider: 'email',
      passwordHash,
      picture: null,
      savedLocations: [],
      checklist: {},
      createdAt: new Date().toISOString(),
    };
    usersDb[key] = record;
    await writeJsonFileAtomic(usersFile, usersDb, 0o600);

    const secret = await sessionSecretPromise;
    const sessionToken = await signSessionToken(record, secret);
    res.setHeader('Set-Cookie', buildSessionCookie(sessionToken, { secure: isSecureReq(req) }));
    return res.status(201).json({ authenticated: true, mode: 'email', user: toPublicUser(record) });
  });

  const DUMMY_PBKDF2_HASH =
    'pbkdf2_sha256$100000$00112233445566778899aabbccddeeff$00112233445566778899aabbccddeeff00112233445566778899aabbccddeeff';

  app.post('/api/auth/login', authLimiter, async (req, res) => {
    if (!requireSameOrigin(req, res)) return;
    const email = normalizeEmail(req.body?.email || '');
    const password = String(req.body?.password || '');
    if (!email || !password) {
      return res.status(400).json({ error: 'Email dan kata sandi wajib diisi.' });
    }

    const usersDb = await readJsonFileSafe(usersFile, {});
    const key = await emailToStorageKey(email);
    const stored = usersDb[key];
    const hashToVerify = stored?.passwordHash || DUMMY_PBKDF2_HASH;
    const ok = await verifyPassword(password, hashToVerify);
    if (!stored || !stored.passwordHash || !ok) {
      return res.status(401).json({ error: 'Email atau kata sandi tidak cocok.' });
    }

    const secret = await sessionSecretPromise;
    const sessionToken = await signSessionToken(stored, secret);
    res.setHeader('Set-Cookie', buildSessionCookie(sessionToken, { secure: isSecureReq(req) }));
    return res.json({ authenticated: true, mode: stored.provider, user: toPublicUser(stored) });
  });

  app.post('/api/auth/google', authLimiter, async (req, res) => {
    if (!requireSameOrigin(req, res)) return;
    if (!config.googleClientId) {
      return res.status(503).json({
        error: 'Login Google belum diaktifkan (GOOGLE_CLIENT_ID belum dikonfigurasi di server).',
      });
    }
    const idToken = String(req.body?.credential || '');
    if (!idToken) {
      return res.status(400).json({ error: 'Credential token Google tidak ditemukan.' });
    }

    try {
      const profile = await verifyGoogleIdToken(idToken, config.googleClientId, {
        fetchImpl: options.googleFetchImpl,
      });
      const usersDb = await readJsonFileSafe(usersFile, {});
      const key = await emailToStorageKey(profile.email);
      const prev = usersDb[key];
      const record = {
        sub: `google_${profile.sub.slice(0, 24)}`,
        email: profile.email,
        name: profile.name,
        provider: 'google',
        passwordHash: prev?.passwordHash || null,
        picture: profile.picture,
        savedLocations: prev?.savedLocations || [],
        checklist: prev?.checklist || {},
        createdAt: prev?.createdAt || new Date().toISOString(),
        lastLoginAt: new Date().toISOString(),
      };
      usersDb[key] = record;
      await writeJsonFileAtomic(usersFile, usersDb, 0o600);

      const secret = await sessionSecretPromise;
      const sessionToken = await signSessionToken(record, secret);
      res.setHeader('Set-Cookie', buildSessionCookie(sessionToken, { secure: isSecureReq(req) }));
      return res.json({ authenticated: true, mode: 'google', user: toPublicUser(record) });
    } catch (err) {
      return res.status(401).json({ error: err.message || 'Verifikasi akun Google gagal.' });
    }
  });

  app.post('/api/auth/profile', authLimiter, async (req, res) => {
    if (!requireSameOrigin(req, res)) return;
    const cookies = parseCookies(req.headers.cookie || '');
    const secret = await sessionSecretPromise;
    const claims = cookies.gema_session ? await verifySessionToken(cookies.gema_session, secret) : null;
    if (!claims) {
      return res.status(401).json({ error: 'Silakan masuk terlebih dahulu untuk menyinkronkan profil.' });
    }

    const usersDb = await readJsonFileSafe(usersFile, {});
    const key = await emailToStorageKey(claims.email);
    const existing = usersDb[key] || {
      sub: claims.sub,
      email: claims.email,
      name: claims.name,
      provider: claims.provider,
      savedLocations: [],
      checklist: {},
    };
    if (req.body?.savedLocations !== undefined) {
      existing.savedLocations = sanitizeSavedLocations(req.body.savedLocations);
    }
    if (req.body?.checklist !== undefined) {
      existing.checklist = sanitizeChecklist(req.body.checklist);
    }
    existing.updatedAt = new Date().toISOString();
    usersDb[key] = existing;
    await writeJsonFileAtomic(usersFile, usersDb, 0o600);

    return res.json({ ok: true, user: toPublicUser(existing) });
  });

  app.post('/api/auth/logout', (req, res) => {
    if (!requireSameOrigin(req, res)) return;
    res.setHeader('Set-Cookie', buildClearSessionCookie({ secure: isSecureReq(req) }));
    res.json({ ok: true, authenticated: false, mode: 'guest' });
  });

  app.get('/api/ux-metrics', async (_req, res) => {
    const agg = await readJsonFileSafe(uxFile, createDefaultUxAggregate());
    res.json(formatUxAggregatePublic(agg));
  });

  app.post('/api/ux-metrics', async (req, res) => {
    if (!requireSameOrigin(req, res)) return;
    const check = validateUxSubmission(req.body);
    if (check.error) {
      return res.status(400).json({ error: check.error });
    }
    const current = await readJsonFileSafe(uxFile, createDefaultUxAggregate());
    const next = mergeUxAggregate(current, check.value);
    await writeJsonFileAtomic(uxFile, next, 0o644);
    return res.status(200).json({ ok: true, aggregate: formatUxAggregatePublic(next) });
  });

  app.post('/api/chat', chatBurstLimiter, chatHourlyLimiter, async (req, res, next) => {
    if (!requireSameOrigin(req, res)) return;
    try {
      const { message, history, context } = validateChatPayload(req.body);
      const [eqRes, mhRes] = await Promise.all([
        gateway.getEarthquakes({ page: 1 }).catch(() => ({})),
        gateway.getMultihazardSnapshot(false).catch(() => ({})),
      ]);
      const chatResult = await answerDisasterChat({
        message,
        history,
        context,
        liveContext: {
          latestEvent: eqRes.latest || DEMO_EARTHQUAKES[0],
          multihazard: mhRes || {},
        },
        env: { ...(options.env || process.env), AI: options.aiBinding },
        fetchImpl: options.chatFetchImpl,
      });
      return res.status(200).json(chatResult);
    } catch (err) {
      return next(err);
    }
  });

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
        googleOAuthReady: Boolean(config.googleClientId),
        accountModes: ['google', 'email', 'guest'],
        uxEvaluationEnabled: true,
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

      const isOverWater = Boolean(
        hazardResult.mode === 'live' && !hazardResult.hazard?.kab_kota && !hazardResult.hazard?.provinsi
      );

      return res.json({
        coordinates: { lat, lng },
        isOverWater,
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
