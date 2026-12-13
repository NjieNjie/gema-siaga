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
} from '../server/authCore.js';
import { OFFICIAL_DISCLAIMER, OFFICIAL_SOURCE, WMS_LAYER_CATALOG, sanitizeCredentialValue } from '../server/constants.js';
import { answerDisasterChat, validateChatPayload } from '../server/chatAssistant.js';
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
import {
  createDefaultUxAggregate,
  formatUxAggregatePublic,
  mergeUxAggregate,
  validateUxSubmission,
} from '../server/uxMetricsCore.js';
import { MagmaKvGateway } from './magmaKvGateway.js';

const UX_METRICS_KV_KEY = 'ux:metrics:aggregate';

const SECURITY_HEADERS = {
  'Content-Security-Policy': [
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
  ].join('; '),
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Permissions-Policy': 'geolocation=(self), camera=(), microphone=(), payment=()',
  'Cross-Origin-Opener-Policy': 'same-origin-allow-popups',
  'Strict-Transport-Security': 'max-age=31536000; includeSubDomains',
};

const ALLOWED_POST_PATHS = new Set([
  '/api/auth/register',
  '/api/auth/login',
  '/api/auth/google',
  '/api/auth/profile',
  '/api/auth/logout',
  '/api/ux-metrics',
  '/api/chat',
]);

async function readLimitedJsonBody(request) {
  const lenHeader = Number(request.headers.get('content-length') || 0);
  if (lenHeader > 16_384) {
    throw Object.assign(new Error('Ukuran permintaan melebihi batas 16 KB.'), { status: 413 });
  }
  const text = await request.text();
  if (text.length > 16_384) {
    throw Object.assign(new Error('Ukuran permintaan melebihi batas 16 KB.'), { status: 413 });
  }
  if (!text.trim()) return {};
  try {
    return JSON.parse(text);
  } catch {
    throw Object.assign(new Error('Format JSON tidak valid.'), { status: 400 });
  }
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

const workerChatBuckets = new Map();

async function checkWorkerChatRateLimit(request, env, nowMs = Date.now()) {
  const rawIp =
    request.headers.get('cf-connecting-ip') ||
    request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ||
    'unknown';
  const minWindow = Math.floor(nowMs / 60_000);
  const hrWindow = Math.floor(nowMs / 3_600_000);
  const memKey = `${rawIp}:${minWindow}:${hrWindow}`;

  let minCount = (workerChatBuckets.get(`m:${memKey}`) || 0) + 1;
  let hrCount = (workerChatBuckets.get(`h:${rawIp}:${hrWindow}`) || 0) + 1;

  if (env?.MAGMA_KV && rawIp !== 'unknown') {
    try {
      const kvKey = `rl:chat:${rawIp}:${minWindow}`;
      const kvHrKey = `rl:chathr:${rawIp}:${hrWindow}`;
      const [mStored, hStored] = await Promise.all([
        env.MAGMA_KV.get(kvKey),
        env.MAGMA_KV.get(kvHrKey),
      ]);
      minCount = Math.max(minCount, Number(mStored || 0) + 1);
      hrCount = Math.max(hrCount, Number(hStored || 0) + 1);
      await Promise.all([
        env.MAGMA_KV.put(kvKey, String(minCount), { expirationTtl: 120 }),
        env.MAGMA_KV.put(kvHrKey, String(hrCount), { expirationTtl: 3700 }),
      ]);
    } catch {
      // Fall back to isolate in-memory limiter gracefully.
    }
  }

  workerChatBuckets.set(`m:${memKey}`, minCount);
  workerChatBuckets.set(`h:${rawIp}:${hrWindow}`, hrCount);
  if (workerChatBuckets.size > 2000) {
    workerChatBuckets.clear();
  }

  if (minCount > 8 || hrCount > 30) {
    const retryAfterSec = minCount > 8 ? 60 : 600;
    return { allowed: false, retryAfterSec };
  }
  return { allowed: true, retryAfterSec: 0 };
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

      if (request.method !== 'GET' && !(request.method === 'POST' && ALLOWED_POST_PATHS.has(path))) {
        return jsonResponse({ error: 'Metode tidak diizinkan.' }, 405);
      }

      const googleClientId = sanitizeCredentialValue(env.GOOGLE_CLIENT_ID || '');
      const secureCookie = url.protocol === 'https:';
      const checkSameOrigin = () =>
        isSameOriginRequest(
          request.headers.get('origin'),
          request.headers.get('host') || url.host,
          request.headers.get('sec-fetch-site')
        );
      const getSessionSecret = () =>
        deriveSessionSecret(
          sanitizeCredentialValue(env.SESSION_SECRET || ''),
          sanitizeCredentialValue(env.MAGMA_SECRET_KEY || 'gema-siaga-worker-dev')
        );
      const kvGetJson = async (key) => {
        if (!env.MAGMA_KV) return null;
        try {
          return await env.MAGMA_KV.get(key, 'json');
        } catch {
          return null;
        }
      };
      const kvPutJson = async (key, val) => {
        if (!env.MAGMA_KV) return;
        await env.MAGMA_KV.put(key, JSON.stringify(val));
      };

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

        if (path === '/api/auth/config') {
          return jsonResponse({
            googleEnabled: Boolean(googleClientId),
            googleClientId: googleClientId || null,
            registrationEnabled: true,
            guestEnabled: true,
          });
        }

        if (path === '/api/auth/me') {
          const cookies = parseCookies(request.headers.get('cookie') || '');
          const token = cookies.gema_session;
          if (!token) return jsonResponse({ authenticated: false, mode: 'guest', user: null });
          const claims = await verifySessionToken(token, await getSessionSecret());
          if (!claims) return jsonResponse({ authenticated: false, mode: 'guest', user: null });
          const key = await emailToStorageKey(claims.email);
          const stored = (key && (await kvGetJson(key))) || {
            sub: claims.sub,
            email: claims.email,
            name: claims.name,
            provider: claims.provider,
            savedLocations: [],
            checklist: {},
          };
          return jsonResponse({ authenticated: true, mode: stored.provider, user: toPublicUser(stored) });
        }

        if (path === '/api/auth/register' && request.method === 'POST') {
          if (!checkSameOrigin()) return jsonResponse({ error: 'Permintaan lintas origin tidak diizinkan.' }, 403);
          const body = await readLimitedJsonBody(request);
          const email = normalizeEmail(body?.email || '');
          const password = String(body?.password || '');
          const name = sanitizeDisplayName(body?.name, email);
          if (!email) return jsonResponse({ error: 'Format alamat email tidak valid.' }, 400);
          if (password.length < 8 || password.length > 128) {
            return jsonResponse({ error: 'Kata sandi wajib 8 hingga 128 karakter.' }, 400);
          }
          const key = await emailToStorageKey(email);
          const existing = await kvGetJson(key);
          if (existing) {
            return jsonResponse({ error: 'Email sudah terdaftar. Silakan masuk dengan akun Anda.' }, 409);
          }
          const passwordHash = await hashPassword(password);
          const record = {
            sub: `usr_${key.slice(10, 26)}`,
            email,
            name,
            provider: 'email',
            passwordHash,
            picture: null,
            savedLocations: [],
            checklist: {},
            createdAt: new Date().toISOString(),
          };
          await kvPutJson(key, record);
          const sessionToken = await signSessionToken(record, await getSessionSecret());
          return jsonResponse(
            { authenticated: true, mode: 'email', user: toPublicUser(record) },
            201,
            { 'Set-Cookie': buildSessionCookie(sessionToken, { secure: secureCookie }) }
          );
        }

        if (path === '/api/auth/login' && request.method === 'POST') {
          if (!checkSameOrigin()) return jsonResponse({ error: 'Permintaan lintas origin tidak diizinkan.' }, 403);
          const body = await readLimitedJsonBody(request);
          const email = normalizeEmail(body?.email || '');
          const password = String(body?.password || '');
          if (!email || !password) return jsonResponse({ error: 'Email dan kata sandi wajib diisi.' }, 400);
          const key = await emailToStorageKey(email);
          const stored = key ? await kvGetJson(key) : null;
          const dummyHash =
            'pbkdf2_sha256$100000$00112233445566778899aabbccddeeff$00112233445566778899aabbccddeeff00112233445566778899aabbccddeeff';
          const ok = await verifyPassword(password, stored?.passwordHash || dummyHash);
          if (!stored || !stored.passwordHash || !ok) {
            return jsonResponse({ error: 'Email atau kata sandi tidak cocok.' }, 401);
          }
          const sessionToken = await signSessionToken(stored, await getSessionSecret());
          return jsonResponse(
            { authenticated: true, mode: stored.provider, user: toPublicUser(stored) },
            200,
            { 'Set-Cookie': buildSessionCookie(sessionToken, { secure: secureCookie }) }
          );
        }

        if (path === '/api/auth/google' && request.method === 'POST') {
          if (!checkSameOrigin()) return jsonResponse({ error: 'Permintaan lintas origin tidak diizinkan.' }, 403);
          if (!googleClientId) {
            return jsonResponse(
              { error: 'Login Google belum diaktifkan (GOOGLE_CLIENT_ID belum dikonfigurasi di Worker).' },
              503
            );
          }
          const body = await readLimitedJsonBody(request);
          const idToken = String(body?.credential || '');
          if (!idToken) return jsonResponse({ error: 'Credential token Google tidak ditemukan.' }, 400);
          try {
            const profile = await verifyGoogleIdToken(idToken, googleClientId, {
              fetchImpl: deps.googleFetchImpl || deps.fetchImpl,
            });
            const key = await emailToStorageKey(profile.email);
            const prev = await kvGetJson(key);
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
            await kvPutJson(key, record);
            const sessionToken = await signSessionToken(record, await getSessionSecret());
            return jsonResponse(
              { authenticated: true, mode: 'google', user: toPublicUser(record) },
              200,
              { 'Set-Cookie': buildSessionCookie(sessionToken, { secure: secureCookie }) }
            );
          } catch (err) {
            return jsonResponse({ error: err.message || 'Verifikasi akun Google gagal.' }, 401);
          }
        }

        if (path === '/api/auth/profile' && request.method === 'POST') {
          if (!checkSameOrigin()) return jsonResponse({ error: 'Permintaan lintas origin tidak diizinkan.' }, 403);
          const cookies = parseCookies(request.headers.get('cookie') || '');
          const claims = cookies.gema_session
            ? await verifySessionToken(cookies.gema_session, await getSessionSecret())
            : null;
          if (!claims) {
            return jsonResponse({ error: 'Silakan masuk terlebih dahulu untuk menyinkronkan profil.' }, 401);
          }
          const body = await readLimitedJsonBody(request);
          const key = await emailToStorageKey(claims.email);
          const existing = (await kvGetJson(key)) || {
            sub: claims.sub,
            email: claims.email,
            name: claims.name,
            provider: claims.provider,
            savedLocations: [],
            checklist: {},
          };
          if (body?.savedLocations !== undefined) {
            existing.savedLocations = sanitizeSavedLocations(body.savedLocations);
          }
          if (body?.checklist !== undefined) {
            existing.checklist = sanitizeChecklist(body.checklist);
          }
          existing.updatedAt = new Date().toISOString();
          await kvPutJson(key, existing);
          return jsonResponse({ ok: true, user: toPublicUser(existing) });
        }

        if (path === '/api/auth/logout' && request.method === 'POST') {
          if (!checkSameOrigin()) return jsonResponse({ error: 'Permintaan lintas origin tidak diizinkan.' }, 403);
          return jsonResponse(
            { ok: true, authenticated: false, mode: 'guest' },
            200,
            { 'Set-Cookie': buildClearSessionCookie({ secure: secureCookie }) }
          );
        }

        if (path === '/api/ux-metrics') {
          if (request.method === 'GET') {
            const agg = (await kvGetJson(UX_METRICS_KV_KEY)) || createDefaultUxAggregate();
            return jsonResponse(formatUxAggregatePublic(agg));
          }
          if (request.method === 'POST') {
            if (!checkSameOrigin()) return jsonResponse({ error: 'Permintaan lintas origin tidak diizinkan.' }, 403);
            const body = await readLimitedJsonBody(request);
            const check = validateUxSubmission(body);
            if (check.error) return jsonResponse({ error: check.error }, 400);
            const current = (await kvGetJson(UX_METRICS_KV_KEY)) || createDefaultUxAggregate();
            const next = mergeUxAggregate(current, check.value);
            await kvPutJson(UX_METRICS_KV_KEY, next);
            return jsonResponse({ ok: true, aggregate: formatUxAggregatePublic(next) });
          }
        }

        if (path === '/api/chat' && request.method === 'POST') {
          if (!checkSameOrigin()) return jsonResponse({ error: 'Permintaan lintas origin tidak diizinkan.' }, 403);
          if (!deps.disableChatRateLimit) {
            const rl = await checkWorkerChatRateLimit(request, env, deps.now ? deps.now() : Date.now());
            if (!rl.allowed) {
              return jsonResponse(
                { error: 'Terlalu banyak pesan ke asisten. Silakan tunggu sebentar sebelum bertanya lagi.', retryAfterSec: rl.retryAfterSec },
                429,
                { 'Retry-After': String(rl.retryAfterSec) }
              );
            }
          }
          const body = await readLimitedJsonBody(request);
          const { message, history, context } = validateChatPayload(body);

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
            env,
            fetchImpl: deps.chatFetchImpl || deps.fetchImpl,
          });
          return jsonResponse(chatResult);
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
              googleOAuthReady: Boolean(googleClientId),
              accountModes: ['google', 'email', 'guest'],
              uxEvaluationEnabled: true,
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

          const isOverWater = Boolean(
            hazardResult.mode === 'live' && !hazardResult.hazard?.kab_kota && !hazardResult.hazard?.provinsi
          );

          return jsonResponse({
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
