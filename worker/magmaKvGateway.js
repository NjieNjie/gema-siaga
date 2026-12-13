import {
  DEMO_DISCLAIMER,
  MAGMA_ORIGIN,
  OFFICIAL_DISCLAIMER,
  OFFICIAL_SOURCE,
  sanitizeCredentialValue,
} from '../server/constants.js';
import {
  DEMO_EARTHQUAKES,
  DEMO_GROUND_MOVEMENTS,
  DEMO_LATEST_VEN,
  DEMO_LATEST_VONA,
  DEMO_PRESS_RELEASES,
  DEMO_PROVINCES,
  DEMO_VOLCANO_STATUS_DATE,
  getDemoLocationHazard,
} from '../server/demoData.js';
import {
  detectWafRejection,
  normalizeEarthquakeItem,
  parseCapFeedEntries,
  parseExpiredAt,
  parseRetryAfterMs,
} from '../server/magmaHelpers.js';

const LOGIN_COOLDOWN_MS = 60 * 60 * 1000;
const OUTAGE_COOLDOWN_MS = 45 * 1000;
const OUTBOUND_LIMIT_PER_MIN = 40;
const TOKEN_KV_KEY = 'magma:token';
const STATE_KV_KEY = 'magma:state';

const DEFAULT_STATE = {
  lastLoginAttemptAt: 0,
  lastSuccessfulLoginAt: 0,
  retryAfterUntil: 0,
  lastWafSupportId: null,
  lastUpstreamError: null,
  lastUpstreamOkAt: null,
  upstreamCooldownUntil: 0,
};

function logStructured(level, payload) {
  const line = JSON.stringify({ ts: new Date().toISOString(), service: 'gema-siaga-worker', ...payload });
  if (level === 'error') {
    console.error(line);
  } else {
    console.log(line);
  }
}

/**
 * Cloudflare Workers KV-backed MAGMA API Gateway.
 * Persists Bearer tokens, 1-hour login cooldown, and response cache across edge isolates.
 */
export class MagmaKvGateway {
  constructor(env = {}, deps = {}) {
    this.env = env;
    this.kv = env.MAGMA_KV || null;
    this.fetchImpl = deps.fetchImpl || ((...args) => globalThis.fetch(...args));
    this.now = deps.now || (() => Date.now());
    this.cacheStorage = deps.cacheStorage || (typeof caches !== 'undefined' ? caches.default : null);

    const modeRaw = sanitizeCredentialValue(env.DATA_MODE || 'auto').toLowerCase();
    this.dataMode = modeRaw === 'live' || modeRaw === 'demo' ? modeRaw : 'auto';
    this.appId = sanitizeCredentialValue(env.MAGMA_APP_ID || '');
    this.secretKey = sanitizeCredentialValue(env.MAGMA_SECRET_KEY || '');
    this.preseededToken = sanitizeCredentialValue(env.MAGMA_ACCESS_TOKEN || '');
    this.preseededExpiresAt = parseExpiredAt(sanitizeCredentialValue(env.MAGMA_TOKEN_EXPIRES_AT || ''));
    this.requestTimeoutMs = Number(env.MAGMA_TIMEOUT_MS || 8000);
    this.osrmBaseUrl = sanitizeCredentialValue(env.OSRM_BASE_URL || 'https://router.project-osrm.org');

    this.loginInFlight = null;
    this.inflightRequests = new Map();
    this.memoryCache = new Map();
    this.outboundTimestamps = [];
    this.metrics = { cacheHits: 0, liveRequests: 0, fallbackCount: 0 };
  }

  hasValidCredentials() {
    return (
      Boolean(this.appId) &&
      Boolean(this.secretKey) &&
      !this.appId.startsWith('replace-') &&
      !this.secretKey.startsWith('replace-')
    );
  }

  async kvGetJson(key) {
    if (!this.kv) return null;
    try {
      return await this.kv.get(key, 'json');
    } catch {
      return null;
    }
  }

  async kvPutJson(key, value, ttlSeconds) {
    if (!this.kv) return;
    const opts = ttlSeconds && ttlSeconds >= 60 ? { expirationTtl: Math.floor(ttlSeconds) } : undefined;
    await this.kv.put(key, JSON.stringify(value), opts);
  }

  async loadState() {
    const saved = await this.kvGetJson(STATE_KV_KEY);
    return { ...DEFAULT_STATE, ...(saved || {}) };
  }

  async saveState(state) {
    await this.kvPutJson(STATE_KV_KEY, state, 7 * 24 * 3600);
  }

  async loadTokenRecord() {
    if (this.preseededToken && (!this.preseededExpiresAt || this.now() < Date.parse(this.preseededExpiresAt))) {
      return { token: this.preseededToken, expiresAt: this.preseededExpiresAt };
    }
    const saved = await this.kvGetJson(TOKEN_KV_KEY);
    if (saved?.token && (!saved.expiresAt || this.now() < Date.parse(saved.expiresAt))) {
      return saved;
    }
    return null;
  }

  recordOutboundRequest() {
    const cutoff = this.now() - 60_000;
    this.outboundTimestamps = this.outboundTimestamps.filter((ts) => ts > cutoff);
    if (this.outboundTimestamps.length >= OUTBOUND_LIMIT_PER_MIN) {
      const err = new Error('Anggaran permintaan lokal (40 req/menit) tercapai. Menggunakan cache.');
      err.code = 'LOCAL_RATE_BUDGET';
      throw err;
    }
    this.outboundTimestamps.push(this.now());
    this.metrics.liveRequests += 1;
  }

  async getAccessToken(forceRefresh = false) {
    if (!forceRefresh) {
      const existing = await this.loadTokenRecord();
      if (existing?.token) return existing.token;
    }
    if (this.loginInFlight) return this.loginInFlight;

    this.loginInFlight = (async () => {
      if (!this.hasValidCredentials()) {
        const err = new Error('Kredensial MAGMA_APP_ID dan MAGMA_SECRET_KEY belum diisi pada Worker secrets.');
        err.code = 'MISSING_CREDENTIALS';
        throw err;
      }

      const currentMs = this.now();
      const state = await this.loadState();

      if (state.retryAfterUntil && currentMs < state.retryAfterUntil) {
        const waitSec = Math.ceil((state.retryAfterUntil - currentMs) / 1000);
        const err = new Error(`Menunggu masa tunggu Retry-After login MAGMA (${waitSec} detik lagi).`);
        err.code = 'LOGIN_RETRY_AFTER';
        err.retryAfterSec = waitSec;
        throw err;
      }

      if (state.lastLoginAttemptAt && currentMs - state.lastLoginAttemptAt < LOGIN_COOLDOWN_MS) {
        const waitSec = Math.ceil((state.lastLoginAttemptAt + LOGIN_COOLDOWN_MS - currentMs) / 1000);
        const err = new Error(`Batas login MAGMA 1x/jam aktif. Percobaan baru diizinkan ${waitSec} detik lagi.`);
        err.code = 'LOGIN_COOLDOWN_ACTIVE';
        err.retryAfterSec = waitSec;
        throw err;
      }

      this.recordOutboundRequest();
      state.lastLoginAttemptAt = currentMs;
      await this.saveState(state);

      const loginUrl = new URL(`${MAGMA_ORIGIN}/api/login/stakeholder`);
      loginUrl.searchParams.set('app_id', this.appId);
      loginUrl.searchParams.set('secret_key', this.secretKey);

      let response;
      try {
        response = await this.fetchImpl(loginUrl.toString(), {
          method: 'POST',
          headers: { Accept: 'application/json' },
          signal: AbortSignal.timeout(this.requestTimeoutMs),
        });
      } catch (cause) {
        state.lastUpstreamError = `Koneksi ke endpoint login MAGMA gagal (${cause?.code || cause?.name || 'FETCH_FAILED'}).`;
        state.upstreamCooldownUntil = this.now() + OUTAGE_COOLDOWN_MS;
        await this.saveState(state);
        logStructured('error', { event: 'magma_login_network_error', code: cause?.code || cause?.name || 'FETCH_FAILED' });
        const err = new Error(state.lastUpstreamError);
        err.code = 'UPSTREAM_UNREACHABLE';
        throw err;
      }

      const contentType = response.headers.get('content-type') || '';
      const rawText = await response.text();
      const waf = detectWafRejection(response.status, contentType, rawText);
      if (waf.isWafBlock) {
        state.lastWafSupportId = waf.supportId;
        state.lastUpstreamError = `WAF Request Rejected (Support ID: ${waf.supportId || 'tidak tersedia'}).`;
        await this.saveState(state);
        logStructured('error', { event: 'magma_waf_block', supportId: waf.supportId });
        const err = new Error(state.lastUpstreamError);
        err.code = 'WAF_REQUEST_REJECTED';
        throw err;
      }

      if (response.status === 429) {
        const retryMs = parseRetryAfterMs(response.headers.get('retry-after'), currentMs) || LOGIN_COOLDOWN_MS;
        state.retryAfterUntil = currentMs + retryMs;
        state.lastUpstreamError = 'Login MAGMA terkena rate limit (HTTP 429).';
        await this.saveState(state);
        logStructured('error', { event: 'magma_login_rate_limit', retryAfterSec: Math.ceil(retryMs / 1000) });
        const err = new Error(state.lastUpstreamError);
        err.code = 'HTTP_429';
        throw err;
      }

      let payload = {};
      try {
        payload = JSON.parse(rawText);
      } catch {
        payload = {};
      }

      if (!response.ok) {
        state.lastUpstreamError = `Login MAGMA gagal (HTTP ${response.status}): ${payload.message || 'Periksa kredensial.'}`;
        await this.saveState(state);
        logStructured('error', { event: 'magma_login_http_error', status: response.status });
        const err = new Error(state.lastUpstreamError);
        err.code = `HTTP_${response.status}`;
        throw err;
      }

      const token = payload.token || payload.data?.token;
      if (!token) {
        const err = new Error('Respons login MAGMA tidak berisi token.');
        err.code = 'MISSING_TOKEN';
        throw err;
      }

      const expiresAt = parseExpiredAt(payload.expired_at || payload.data?.expired_at || null);
      const savedAt = new Date(this.now()).toISOString();
      const ttlSec = expiresAt ? Math.max(3600, Math.floor((Date.parse(expiresAt) - this.now()) / 1000)) : 48 * 3600;
      await this.kvPutJson(TOKEN_KV_KEY, { token, expiresAt, savedAt }, ttlSec);

      state.lastSuccessfulLoginAt = this.now();
      state.retryAfterUntil = 0;
      state.lastUpstreamError = null;
      state.lastUpstreamOkAt = savedAt;
      state.upstreamCooldownUntil = 0;
      await this.saveState(state);
      logStructured('info', { event: 'magma_login_success', expiresAt });
      return token;
    })();

    try {
      return await this.loginInFlight;
    } finally {
      this.loginInFlight = null;
    }
  }

  async fetchMagmaJson(cacheKey, pathWithQuery, { requiresAuth = true, ttlMs = 60_000, forceRefresh = false } = {}) {
    const kvKey = `magma:cache:${cacheKey}`;
    let cached = this.memoryCache.get(cacheKey);
    if (!cached) {
      cached = await this.kvGetJson(kvKey);
      if (cached) this.memoryCache.set(cacheKey, cached);
    }

    const currentMs = this.now();
    if (!forceRefresh && cached && currentMs < cached.expiresAt) {
      this.metrics.cacheHits += 1;
      return { data: cached.data, fetchedAt: cached.fetchedAt, stale: false };
    }

    if (this.inflightRequests.has(cacheKey)) {
      return this.inflightRequests.get(cacheKey);
    }

    const reqPromise = (async () => {
      const state = await this.loadState();
      if (!forceRefresh && state.upstreamCooldownUntil && this.now() < state.upstreamCooldownUntil) {
        if (cached) {
          return { data: cached.data, fetchedAt: cached.fetchedAt, stale: true };
        }
        const err = new Error(state.lastUpstreamError || 'Endpoint MAGMA sedang dalam masa tunggu koneksi.');
        err.code = 'UPSTREAM_COOLDOWN';
        throw err;
      }

      try {
        const isXml = pathWithQuery.includes('/cap/');
        const headers = {
          Accept: isXml ? 'application/atom+xml, application/xml, text/xml' : 'application/json',
        };
        if (requiresAuth) {
          const bearer = await this.getAccessToken(false);
          headers.Authorization = `Bearer ${bearer}`;
        }

        this.recordOutboundRequest();
        const response = await this.fetchImpl(`${MAGMA_ORIGIN}${pathWithQuery}`, {
          headers,
          signal: AbortSignal.timeout(this.requestTimeoutMs),
        });

        const contentType = response.headers.get('content-type') || '';
        const rawText = await response.text();
        const waf = detectWafRejection(response.status, contentType, rawText);
        if (waf.isWafBlock) {
          state.lastWafSupportId = waf.supportId;
          state.lastUpstreamError = `WAF Request Rejected (Support ID: ${waf.supportId || 'tidak tersedia'}).`;
          await this.saveState(state);
          const err = new Error(state.lastUpstreamError);
          err.code = 'WAF_REQUEST_REJECTED';
          throw err;
        }

        if (response.status === 429) {
          const retryMs = parseRetryAfterMs(response.headers.get('retry-after'), this.now()) || 60_000;
          state.lastUpstreamError = `Rate limit MAGMA terlampaui (HTTP 429, tunggu ${Math.ceil(retryMs / 1000)}s).`;
          await this.saveState(state);
          const err = new Error(state.lastUpstreamError);
          err.code = 'HTTP_429';
          throw err;
        }

        if (!response.ok) {
          const err = new Error(`Permintaan ke MAGMA gagal (HTTP ${response.status}).`);
          err.code = `HTTP_${response.status}`;
          state.lastUpstreamError = err.message;
          await this.saveState(state);
          throw err;
        }

        const parsedData = isXml ? rawText : JSON.parse(rawText);
        const fetchedAt = new Date(this.now()).toISOString();
        const entry = { data: parsedData, fetchedAt, expiresAt: this.now() + ttlMs };

        this.memoryCache.set(cacheKey, entry);
        // Keep KV record slightly longer (min 600s) to support stale-while-revalidate.
        await this.kvPutJson(kvKey, entry, Math.max(600, Math.ceil((ttlMs * 5) / 1000)));

        state.lastUpstreamError = null;
        state.lastUpstreamOkAt = fetchedAt;
        state.upstreamCooldownUntil = 0;
        await this.saveState(state);

        return { data: parsedData, fetchedAt, stale: false };
      } catch (error) {
        if (error.name === 'TimeoutError' || error.name === 'AbortError' || error.code === 'UPSTREAM_UNREACHABLE') {
          state.lastUpstreamError = error.message;
          state.upstreamCooldownUntil = this.now() + OUTAGE_COOLDOWN_MS;
          await this.saveState(state).catch(() => {});
        }
        if (cached) {
          return { data: cached.data, fetchedAt: cached.fetchedAt, stale: true, upstreamWarning: error.message };
        }
        throw error;
      }
    })();

    this.inflightRequests.set(cacheKey, reqPromise);
    try {
      return await reqPromise;
    } finally {
      this.inflightRequests.delete(cacheKey);
    }
  }

  async resolveWithFallback(liveLoader, demoLoader) {
    if (this.dataMode === 'demo') {
      return {
        payload: demoLoader(),
        mode: 'demo',
        stale: false,
        updatedAt: null,
        upstreamReachable: false,
        source: 'Data simulasi GEMA-SIAGA (berbasis format resmi MAGMA)',
        disclaimer: DEMO_DISCLAIMER,
        diagnostic: 'Mode simulasi aktif (DATA_MODE=demo).',
      };
    }

    try {
      const live = await liveLoader();
      return {
        payload: live.data,
        mode: 'live',
        stale: Boolean(live.stale),
        updatedAt: live.fetchedAt,
        upstreamReachable: !live.stale,
        source: OFFICIAL_SOURCE,
        disclaimer: live.stale
          ? `${OFFICIAL_DISCLAIMER} Menampilkan data cache terakhir (upstream sementara tidak merespons).`
          : OFFICIAL_DISCLAIMER,
        diagnostic: live.upstreamWarning || null,
      };
    } catch (error) {
      if (this.dataMode === 'live') throw error;
      this.metrics.fallbackCount += 1;
      logStructured('info', { event: 'magma_fallback_demo', reason: error.message });
      return {
        payload: demoLoader(),
        mode: 'demo',
        stale: false,
        updatedAt: null,
        upstreamReachable: false,
        source: 'Data simulasi GEMA-SIAGA (fallback karena upstream tidak terjangkau)',
        disclaimer: DEMO_DISCLAIMER,
        diagnostic: error.message,
      };
    }
  }

  async getEarthquakes({ search = '', startDate = '', endDate = '', page = 1, forceRefresh = false } = {}) {
    const hasFilter = Boolean(search || startDate || endDate);
    const cacheKey = hasFilter ? `eq_filter_${page}_${search}_${startDate}_${endDate}` : `eq_list_${page}`;
    const query = new URLSearchParams({ page: String(page) });
    if (search) query.set('search', search);
    if (startDate) query.set('start_date', startDate);
    if (endDate) query.set('end_date', endDate);
    const path = hasFilter ? `/api/v2/earthquake-tsunami/filter?${query.toString()}` : `/api/v2/earthquake-tsunami?${query.toString()}`;

    const result = await this.resolveWithFallback(
      () => this.fetchMagmaJson(cacheKey, path, { requiresAuth: true, ttlMs: 60_000, forceRefresh }),
      () => ({
        data: DEMO_EARTHQUAKES.filter((item) => {
          const ms = !search || item.judul.toLowerCase().includes(search.toLowerCase()) || item.lokasi.toLowerCase().includes(search.toLowerCase());
          const d = (item.local_datetime || '').slice(0, 10);
          return ms && (!startDate || d >= startDate) && (!endDate || d <= endDate);
        }),
      })
    );

    const rawList = Array.isArray(result.payload?.data)
      ? result.payload.data
      : Array.isArray(result.payload)
        ? result.payload
        : [];
    const items = rawList.map(normalizeEarthquakeItem).filter(Boolean);
    return { ...result, payload: undefined, items, latest: items[0] || null };
  }

  async getEarthquakeById(id) {
    const demoMatch = DEMO_EARTHQUAKES.find((e) => e.id === id);
    if (this.dataMode === 'demo' || demoMatch) {
      return {
        item: normalizeEarthquakeItem(demoMatch || DEMO_EARTHQUAKES[0]),
        mode: 'demo',
        stale: false,
        updatedAt: null,
        upstreamReachable: false,
        source: 'Data simulasi GEMA-SIAGA (berbasis format resmi MAGMA)',
        disclaimer: DEMO_DISCLAIMER,
      };
    }

    const result = await this.resolveWithFallback(
      () => this.fetchMagmaJson(`eq_detail_${id}`, `/api/v2/earthquake-tsunami/${encodeURIComponent(id)}`, { requiresAuth: true, ttlMs: 120_000 }),
      () => ({ data: DEMO_EARTHQUAKES[0] })
    );

    return {
      item: normalizeEarthquakeItem(result.payload?.data || result.payload),
      mode: result.mode,
      stale: result.stale,
      updatedAt: result.updatedAt,
      upstreamReachable: result.upstreamReachable,
      source: result.source,
      disclaimer: result.disclaimer,
      diagnostic: result.diagnostic,
    };
  }

  async getLocationHazard(lat, lng) {
    const roundedKey = `loc_${lat.toFixed(4)}_${lng.toFixed(4)}`;
    const result = await this.resolveWithFallback(
      () =>
        this.fetchMagmaJson(
          roundedKey,
          `/api/public/geohazard/my-location?lat=${encodeURIComponent(lat)}&lng=${encodeURIComponent(lng)}`,
          { requiresAuth: false, ttlMs: 60_000 }
        ),
      () => ({ data: getDemoLocationHazard(lat, lng) })
    );
    return {
      hazard: result.payload?.data || result.payload,
      mode: result.mode,
      stale: result.stale,
      updatedAt: result.updatedAt,
      upstreamReachable: result.upstreamReachable,
      source: result.source,
      disclaimer: result.disclaimer,
      diagnostic: result.diagnostic,
    };
  }

  async getMultihazardSnapshot(forceRefresh = false) {
    const result = await this.resolveWithFallback(
      async () => {
        const [volcanoes, ven, vona, groundMovement, pressReleases, capFeed] = await Promise.all([
          this.fetchMagmaJson('volcano_status_date', '/api/v2/volcano/list/status-date', { requiresAuth: true, ttlMs: 180_000, forceRefresh }),
          this.fetchMagmaJson('ven_latest', '/api/v2/volcano/ven/latest', { requiresAuth: true, ttlMs: 180_000, forceRefresh }).catch(() => ({ data: null })),
          this.fetchMagmaJson('vona_latest', '/api/v2/volcano/vona/latest', { requiresAuth: true, ttlMs: 180_000, forceRefresh }).catch(() => ({ data: null })),
          this.fetchMagmaJson('gm_list_1', '/api/v2/ground-movement?page=1', { requiresAuth: true, ttlMs: 180_000, forceRefresh }).catch(() => ({ data: { data: [] } })),
          this.fetchMagmaJson('press_list_1', '/api/v2/press-release?limit=5', { requiresAuth: true, ttlMs: 180_000, forceRefresh }).catch(() => ({ data: { data: [] } })),
          this.fetchMagmaJson('cap_feed', '/api/public/cap/feed', { requiresAuth: false, ttlMs: 60_000, forceRefresh }).catch(() => ({ data: '' })),
        ]);
        return {
          data: {
            volcanoStatusDate: volcanoes.data,
            latestVen: ven.data?.data || ven.data || null,
            latestVona: vona.data?.data || vona.data || null,
            groundMovements: groundMovement.data?.data || [],
            pressReleases: pressReleases.data?.data || [],
            capFeedRaw: typeof capFeed.data === 'string' ? capFeed.data : '',
          },
          fetchedAt: volcanoes.fetchedAt,
          stale: volcanoes.stale,
        };
      },
      () => ({
        volcanoStatusDate: DEMO_VOLCANO_STATUS_DATE,
        latestVen: DEMO_LATEST_VEN,
        latestVona: DEMO_LATEST_VONA,
        groundMovements: DEMO_GROUND_MOVEMENTS,
        pressReleases: DEMO_PRESS_RELEASES,
        capFeedRaw: '',
      })
    );

    const p = result.payload;
    return {
      volcanoStatusDate: p.volcanoStatusDate,
      latestVen: p.latestVen,
      latestVona: p.latestVona,
      groundMovements: (p.groundMovements || []).slice(0, 8),
      pressReleases: (p.pressReleases || []).slice(0, 5),
      capEntries: parseCapFeedEntries(p.capFeedRaw),
      mode: result.mode,
      stale: result.stale,
      updatedAt: result.updatedAt,
      upstreamReachable: result.upstreamReachable,
      source: result.source,
      disclaimer: result.disclaimer,
      diagnostic: result.diagnostic,
    };
  }

  async getProvinces() {
    const result = await this.resolveWithFallback(
      () => this.fetchMagmaJson('area_provinces', '/api/v2/area/provinces', { requiresAuth: true, ttlMs: 24 * 60 * 60_000 }),
      () => ({ data: DEMO_PROVINCES })
    );
    return {
      provinces: result.payload?.data || result.payload || DEMO_PROVINCES,
      mode: result.mode,
      stale: result.stale,
      updatedAt: result.updatedAt,
      source: result.source,
      disclaimer: result.disclaimer,
    };
  }

  async getGroundMovements({ provinceId = '', search = '', page = 1 } = {}) {
    const hasFilter = Boolean(provinceId || search);
    const qs = new URLSearchParams({ page: String(page) });
    if (provinceId) qs.set('province_id', provinceId);
    if (search) qs.set('search', search);
    const path = hasFilter ? `/api/v2/ground-movement/filter?${qs.toString()}` : `/api/v2/ground-movement?${qs.toString()}`;

    const result = await this.resolveWithFallback(
      () => this.fetchMagmaJson(`gm_${page}_${provinceId}_${search}`, path, { requiresAuth: true, ttlMs: 180_000 }),
      () => ({
        data: DEMO_GROUND_MOVEMENTS.filter(
          (item) =>
            !search ||
            item.judul.toLowerCase().includes(search.toLowerCase()) ||
            item.provinsi.toLowerCase().includes(search.toLowerCase())
        ),
      })
    );

    return {
      items: result.payload?.data || result.payload || [],
      mode: result.mode,
      stale: result.stale,
      updatedAt: result.updatedAt,
      source: result.source,
      disclaimer: result.disclaimer,
      diagnostic: result.diagnostic,
    };
  }

  async proxyWms(params) {
    if (this.dataMode === 'demo') {
      const err = new Error('WMS tile tidak dimuat pada mode demo offline.');
      err.status = 503;
      throw err;
    }

    const searchParams = new URLSearchParams();
    for (const [key, val] of Object.entries(params)) {
      if (val !== undefined && val !== null && val !== '') {
        searchParams.set(key, String(val));
      }
    }
    const upstreamUrl = `${MAGMA_ORIGIN}/api/public/geohazard/map-layer/wms?${searchParams.toString()}`;
    const cacheReq = new Request(upstreamUrl, { method: 'GET' });

    if (this.cacheStorage) {
      const hit = await this.cacheStorage.match(cacheReq);
      if (hit) return hit;
    }

    const upstreamRes = await this.fetchImpl(upstreamUrl, {
      signal: AbortSignal.timeout(this.requestTimeoutMs),
    });

    if (!upstreamRes.ok) {
      const err = new Error(`Layanan WMS PVMBG mengembalikan HTTP ${upstreamRes.status}.`);
      err.status = upstreamRes.status;
      throw err;
    }

    const res = new Response(upstreamRes.body, {
      status: 200,
      headers: {
        'Content-Type': upstreamRes.headers.get('content-type') || 'image/png',
        'Cache-Control': 'public, max-age=3600',
      },
    });
    if (this.cacheStorage) {
      await this.cacheStorage.put(cacheReq, res.clone());
    }
    return res;
  }

  async getGatewayStatus() {
    const currentMs = this.now();
    const cutoff = currentMs - 60_000;
    const recentOutboundCount = this.outboundTimestamps.filter((ts) => ts > cutoff).length;
    const [tokenRec, state] = await Promise.all([this.loadTokenRecord(), this.loadState()]);

    const cooldownRemainingSec = state.lastLoginAttemptAt
      ? Math.max(0, Math.ceil((state.lastLoginAttemptAt + LOGIN_COOLDOWN_MS - currentMs) / 1000))
      : 0;
    const retryAfterRemainingSec = state.retryAfterUntil
      ? Math.max(0, Math.ceil((state.retryAfterUntil - currentMs) / 1000))
      : 0;

    return {
      runtime: 'cloudflare-workers-kv',
      dataMode: this.dataMode,
      credentialsConfigured: this.hasValidCredentials(),
      tokenCached: Boolean(tokenRec?.token),
      tokenExpiresAt: tokenRec?.expiresAt || null,
      loginCooldownRemainingSec: cooldownRemainingSec,
      retryAfterRemainingSec,
      outboundRequestsLastMin: recentOutboundCount,
      outboundLimitPerMin: OUTBOUND_LIMIT_PER_MIN,
      upstreamLimitPerMin: 60,
      cacheHits: this.metrics.cacheHits,
      liveRequests: this.metrics.liveRequests,
      fallbackCount: this.metrics.fallbackCount,
      lastUpstreamOkAt: state.lastUpstreamOkAt,
      lastUpstreamError: state.lastUpstreamError,
      lastWafSupportId: state.lastWafSupportId,
    };
  }
}
