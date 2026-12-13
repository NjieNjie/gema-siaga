import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import {
  DEMO_DISCLAIMER,
  MAGMA_ORIGIN,
  OFFICIAL_DISCLAIMER,
  OFFICIAL_SOURCE,
  sanitizeCredentialValue,
} from './config.js';
import {
  DEMO_EARTHQUAKES,
  DEMO_GROUND_MOVEMENTS,
  DEMO_LATEST_VEN,
  DEMO_LATEST_VONA,
  DEMO_PRESS_RELEASES,
  DEMO_PROVINCES,
  DEMO_VOLCANO_STATUS_DATE,
  getDemoLocationHazard,
} from './demoData.js';
import { sanitizeOfficialHtml } from './sanitizer.js';

const LOGIN_COOLDOWN_MS = 60 * 60 * 1000;
const OUTBOUND_LIMIT_PER_MIN = 40;
const OUTAGE_COOLDOWN_MS = 45 * 1000;
const MAX_WMS_CACHE_ENTRIES = 150;

export function parseExpiredAt(value) {
  if (!value || typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    const nextDay = new Date(`${trimmed}T00:00:00.000Z`);
    nextDay.setUTCDate(nextDay.getUTCDate() + 1);
    return nextDay.toISOString();
  }
  if (/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(trimmed)) {
    const d = new Date(trimmed.replace(' ', 'T') + 'Z');
    // Postman docs: token remains valid until end of expired_at day (00:00 UTC following day).
    d.setUTCDate(d.getUTCDate() + 1);
    d.setUTCHours(0, 0, 0, 0);
    return d.toISOString();
  }
  const parsed = Date.parse(trimmed);
  return Number.isFinite(parsed) ? new Date(parsed).toISOString() : null;
}

export function parseRetryAfterMs(headerVal, nowMs = Date.now()) {
  if (!headerVal) return 0;
  const raw = String(headerVal).trim();
  if (/^\d+$/.test(raw)) {
    return Math.max(0, Number(raw) * 1000);
  }
  const parsed = Date.parse(raw);
  if (Number.isFinite(parsed)) {
    return Math.max(0, parsed - nowMs);
  }
  return 0;
}

/**
 * Detect F5 WAF "Request Rejected" HTML block responses and extract Support ID safely.
 */
export function detectWafRejection(status, contentType, bodyText) {
  const ct = String(contentType || '').toLowerCase();
  const body = String(bodyText || '');
  if (
    body.includes('Request Rejected') ||
    body.includes('Your support ID is:') ||
    (status === 403 && ct.includes('text/html'))
  ) {
    const match = body.match(/Your support ID is:\s*([0-9A-Za-z-]+)/i);
    return {
      isWafBlock: true,
      supportId: match ? match[1] : null,
    };
  }
  return { isWafBlock: false, supportId: null };
}

function normalizeEarthquakeItem(item) {
  if (!item || typeof item !== 'object') return null;
  return {
    id: String(item.id || ''),
    judul: String(item.judul || 'Kajian Gempa Bumi'),
    deskripsiHtml: sanitizeOfficialHtml(item.deskripsi || ''),
    rekomendasiHtml: sanitizeOfficialHtml(item.rekomendasi || ''),
    date: item.date || item.local_datetime || null,
    local_datetime: item.local_datetime || item.date || null,
    time_zone: item.time_zone || item.zone || 'WIB',
    magnitude: Number(item.magnitude ?? 0),
    kedalaman: Number(item.kedalaman ?? 0),
    latitude: Number(item.latitude ?? 0),
    longitude: Number(item.longitude ?? 0),
    lokasi: String(item.lokasi || ''),
    kota_terdekat: String(item.kota_terdekat || ''),
    intensitas: item.intensitas ? String(item.intensitas) : null,
    berpotensi_tsunami: Boolean(item.berpotensi_tsunami),
    url: item.url || 'https://magma.esdm.go.id/',
    thumbnail: item.thumbnail || null,
  };
}

export class MagmaGateway {
  constructor(config, deps = {}) {
    this.config = config;
    this.fetchImpl = deps.fetchImpl || globalThis.fetch;
    this.now = deps.now || (() => Date.now());
    this.tokenFile = resolve(config.cacheDir, 'magma-token.json');
    this.stateFile = resolve(config.cacheDir, 'magma-state.json');
    this.responseDir = resolve(config.cacheDir, 'responses');

    this.token = sanitizeCredentialValue(config.preseededToken || '') || null;
    this.tokenExpiresAt = parseExpiredAt(config.preseededExpiresAt || '') || null;

    this.state = {
      lastLoginAttemptAt: 0,
      lastSuccessfulLoginAt: 0,
      retryAfterUntil: 0,
      lastWafSupportId: null,
      lastUpstreamError: null,
      lastUpstreamOkAt: null,
      upstreamCooldownUntil: 0,
    };

    this.loginInFlight = null;
    this.inflightRequests = new Map();
    this.memoryCache = new Map();
    this.wmsCache = new Map();
    this.outboundTimestamps = [];
    this.metrics = {
      cacheHits: 0,
      liveRequests: 0,
      fallbackCount: 0,
    };
    this.initialized = false;
  }

  async init() {
    if (this.initialized) return;
    await mkdir(this.responseDir, { recursive: true });
    try {
      const savedToken = JSON.parse(await readFile(this.tokenFile, 'utf8'));
      if (
        !this.token &&
        savedToken?.token &&
        (!savedToken.expiresAt || this.now() < Date.parse(savedToken.expiresAt))
      ) {
        this.token = savedToken.token;
        this.tokenExpiresAt = savedToken.expiresAt || null;
      }
    } catch {
      // No saved token yet.
    }
    try {
      const savedState = JSON.parse(await readFile(this.stateFile, 'utf8'));
      this.state = { ...this.state, ...savedState };
    } catch {
      // No prior state yet.
    }
    this.initialized = true;
  }

  async atomicWriteJson(filePath, data, mode = 0o600) {
    await mkdir(this.config.cacheDir, { recursive: true });
    const tmpPath = `${filePath}.${process.pid}.${this.now()}.tmp`;
    await writeFile(tmpPath, JSON.stringify(data, null, 2), { encoding: 'utf8', mode });
    await rename(tmpPath, filePath);
  }

  async persistState() {
    await this.atomicWriteJson(this.stateFile, this.state);
  }

  hasValidCredentials() {
    const { appId, secretKey } = this.config;
    return (
      Boolean(appId) &&
      Boolean(secretKey) &&
      !appId.startsWith('replace-') &&
      !secretKey.startsWith('replace-')
    );
  }

  hasUsableToken() {
    if (!this.token) return false;
    if (!this.tokenExpiresAt) return true;
    return this.now() < Date.parse(this.tokenExpiresAt);
  }

  recordOutboundRequest() {
    const cutoff = this.now() - 60_000;
    this.outboundTimestamps = this.outboundTimestamps.filter((ts) => ts > cutoff);
    if (this.outboundTimestamps.length >= OUTBOUND_LIMIT_PER_MIN) {
      const error = new Error('Anggaran permintaan lokal (40 req/menit) tercapai. Menggunakan cache.');
      error.code = 'LOCAL_RATE_BUDGET';
      throw error;
    }
    this.outboundTimestamps.push(this.now());
    this.metrics.liveRequests += 1;
  }

  async getAccessToken(forceRefresh = false) {
    await this.init();
    if (!forceRefresh && this.hasUsableToken()) {
      return this.token;
    }
    if (this.loginInFlight) {
      return this.loginInFlight;
    }

    this.loginInFlight = (async () => {
      if (!this.hasValidCredentials()) {
        const err = new Error('Kredensial MAGMA_APP_ID dan MAGMA_SECRET_KEY belum diisi pada .env.');
        err.code = 'MISSING_CREDENTIALS';
        throw err;
      }

      const currentMs = this.now();
      if (this.state.retryAfterUntil && currentMs < this.state.retryAfterUntil) {
        const waitSec = Math.ceil((this.state.retryAfterUntil - currentMs) / 1000);
        const err = new Error(`Menunggu masa tunggu Retry-After login MAGMA (${waitSec} detik lagi).`);
        err.code = 'LOGIN_RETRY_AFTER';
        err.retryAfterSec = waitSec;
        throw err;
      }

      if (
        this.state.lastLoginAttemptAt &&
        currentMs - this.state.lastLoginAttemptAt < LOGIN_COOLDOWN_MS
      ) {
        const waitSec = Math.ceil((this.state.lastLoginAttemptAt + LOGIN_COOLDOWN_MS - currentMs) / 1000);
        const err = new Error(
          `Batas login MAGMA 1x/jam aktif. Percobaan login baru diizinkan ${waitSec} detik lagi.`
        );
        err.code = 'LOGIN_COOLDOWN_ACTIVE';
        err.retryAfterSec = waitSec;
        throw err;
      }

      this.recordOutboundRequest();
      this.state.lastLoginAttemptAt = currentMs;
      await this.persistState();

      const loginUrl = new URL(`${MAGMA_ORIGIN}/api/login/stakeholder`);
      loginUrl.searchParams.set('app_id', this.config.appId);
      loginUrl.searchParams.set('secret_key', this.config.secretKey);

      let response;
      try {
        response = await this.fetchImpl(loginUrl.toString(), {
          method: 'POST',
          headers: { Accept: 'application/json' },
          signal: AbortSignal.timeout(this.config.requestTimeoutMs),
        });
      } catch (cause) {
        this.state.lastUpstreamError = `Koneksi ke endpoint login MAGMA timeout/gagal (${cause?.code || cause?.name || 'FETCH_FAILED'}).`;
        this.state.upstreamCooldownUntil = this.now() + OUTAGE_COOLDOWN_MS;
        await this.persistState();
        const err = new Error(this.state.lastUpstreamError);
        err.code = cause?.code || 'UPSTREAM_UNREACHABLE';
        throw err;
      }

      const contentType = response.headers.get('content-type') || '';
      const rawText = await response.text();
      const waf = detectWafRejection(response.status, contentType, rawText);
      if (waf.isWafBlock) {
        this.state.lastWafSupportId = waf.supportId;
        this.state.lastUpstreamError = `WAF Request Rejected (Support ID: ${waf.supportId || 'tidak tersedia'}).`;
        await this.persistState();
        const err = new Error(this.state.lastUpstreamError);
        err.code = 'WAF_REQUEST_REJECTED';
        err.supportId = waf.supportId;
        throw err;
      }

      if (response.status === 429) {
        const retryMs = parseRetryAfterMs(response.headers.get('retry-after'), currentMs) || LOGIN_COOLDOWN_MS;
        this.state.retryAfterUntil = currentMs + retryMs;
        this.state.lastUpstreamError = `Login MAGMA terkena rate limit (HTTP 429).`;
        await this.persistState();
        const err = new Error(this.state.lastUpstreamError);
        err.code = 'HTTP_429';
        err.retryAfterSec = Math.ceil(retryMs / 1000);
        throw err;
      }

      let payload = {};
      try {
        payload = JSON.parse(rawText);
      } catch {
        payload = {};
      }

      if (!response.ok) {
        // NEVER include loginUrl in error message because it contains secret_key.
        this.state.lastUpstreamError = `Login MAGMA gagal (HTTP ${response.status}): ${payload.message || 'Periksa kredensial atau batas login.'}`;
        await this.persistState();
        const err = new Error(this.state.lastUpstreamError);
        err.code = `HTTP_${response.status}`;
        throw err;
      }

      const token = payload.token || payload.data?.token;
      if (!token) {
        const err = new Error('Respons login MAGMA tidak berisi token.');
        err.code = 'MISSING_TOKEN';
        throw err;
      }

      this.token = token;
      this.tokenExpiresAt = parseExpiredAt(payload.expired_at || payload.data?.expired_at || null);
      this.state.lastSuccessfulLoginAt = this.now();
      this.state.retryAfterUntil = 0;
      this.state.lastUpstreamError = null;
      this.state.lastUpstreamOkAt = new Date(this.now()).toISOString();
      this.state.upstreamCooldownUntil = 0;

      await this.atomicWriteJson(this.tokenFile, {
        token: this.token,
        expiresAt: this.tokenExpiresAt,
        savedAt: this.state.lastUpstreamOkAt,
      });
      await this.persistState();
      return this.token;
    })();

    try {
      return await this.loginInFlight;
    } finally {
      this.loginInFlight = null;
    }
  }

  async readDiskCache(cacheKey) {
    const safeKey = cacheKey.replace(/[^A-Za-z0-9_.-]/g, '_');
    const filePath = resolve(this.responseDir, `${safeKey}.json`);
    try {
      return JSON.parse(await readFile(filePath, 'utf8'));
    } catch {
      return null;
    }
  }

  async writeDiskCache(cacheKey, entry) {
    const safeKey = cacheKey.replace(/[^A-Za-z0-9_.-]/g, '_');
    const filePath = resolve(this.responseDir, `${safeKey}.json`);
    await this.atomicWriteJson(filePath, entry, 0o644);
  }

  async fetchMagmaJson(cacheKey, pathWithQuery, { requiresAuth = true, ttlMs = 60_000, forceRefresh = false } = {}) {
    await this.init();

    let cached = this.memoryCache.get(cacheKey);
    if (!cached) {
      cached = await this.readDiskCache(cacheKey);
      if (cached) {
        this.memoryCache.set(cacheKey, cached);
      }
    }

    const currentMs = this.now();
    if (!forceRefresh && cached && currentMs < cached.expiresAt) {
      this.metrics.cacheHits += 1;
      return {
        data: cached.data,
        fetchedAt: cached.fetchedAt,
        stale: false,
      };
    }

    if (this.inflightRequests.has(cacheKey)) {
      return this.inflightRequests.get(cacheKey);
    }

    const requestPromise = (async () => {
      // Skip immediate live attempt if upstream recently timed out unless user forces refresh.
      if (!forceRefresh && this.state.upstreamCooldownUntil && this.now() < this.state.upstreamCooldownUntil) {
        if (cached) {
          return { data: cached.data, fetchedAt: cached.fetchedAt, stale: true };
        }
        const err = new Error(this.state.lastUpstreamError || 'Endpoint MAGMA sedang dalam masa tunggu koneksi.');
        err.code = 'UPSTREAM_COOLDOWN';
        throw err;
      }

      try {
        const headers = { Accept: 'application/json' };
        if (requiresAuth) {
          const bearer = await this.getAccessToken(false);
          headers.Authorization = `Bearer ${bearer}`;
        }

        this.recordOutboundRequest();
        const response = await this.fetchImpl(`${MAGMA_ORIGIN}${pathWithQuery}`, {
          headers,
          signal: AbortSignal.timeout(this.config.requestTimeoutMs),
        });

        const contentType = response.headers.get('content-type') || '';
        const rawText = await response.text();
        const waf = detectWafRejection(response.status, contentType, rawText);
        if (waf.isWafBlock) {
          this.state.lastWafSupportId = waf.supportId;
          this.state.lastUpstreamError = `WAF Request Rejected (Support ID: ${waf.supportId || 'tidak tersedia'}).`;
          await this.persistState();
          const err = new Error(this.state.lastUpstreamError);
          err.code = 'WAF_REQUEST_REJECTED';
          throw err;
        }

        if (response.status === 429) {
          const retryMs = parseRetryAfterMs(response.headers.get('retry-after'), this.now()) || 60_000;
          this.state.lastUpstreamError = `Rate limit MAGMA terlampaui (HTTP 429, tunggu ${Math.ceil(retryMs / 1000)}s).`;
          await this.persistState();
          const err = new Error(this.state.lastUpstreamError);
          err.code = 'HTTP_429';
          throw err;
        }

        if (!response.ok) {
          const err = new Error(`Permintaan ke MAGMA gagal (HTTP ${response.status}).`);
          err.code = `HTTP_${response.status}`;
          this.state.lastUpstreamError = err.message;
          await this.persistState();
          throw err;
        }

        const isXml = pathWithQuery.includes('/cap/');
        const parsedData = isXml ? rawText : JSON.parse(rawText);
        const fetchedAt = new Date(this.now()).toISOString();
        const entry = {
          data: parsedData,
          fetchedAt,
          expiresAt: this.now() + ttlMs,
        };

        this.memoryCache.set(cacheKey, entry);
        await this.writeDiskCache(cacheKey, entry);

        this.state.lastUpstreamError = null;
        this.state.lastUpstreamOkAt = fetchedAt;
        this.state.upstreamCooldownUntil = 0;
        await this.persistState();

        return { data: parsedData, fetchedAt, stale: false };
      } catch (error) {
        if (error.name === 'TimeoutError' || error.name === 'AbortError' || error.code === 'UND_ERR_CONNECT_TIMEOUT') {
          this.state.lastUpstreamError = 'Koneksi ke vsi.esdm.go.id timeout dari jaringan saat ini.';
          this.state.upstreamCooldownUntil = this.now() + OUTAGE_COOLDOWN_MS;
          await this.persistState().catch(() => {});
        }
        if (cached) {
          return {
            data: cached.data,
            fetchedAt: cached.fetchedAt,
            stale: true,
            upstreamWarning: error.message,
          };
        }
        throw error;
      }
    })();

    this.inflightRequests.set(cacheKey, requestPromise);
    try {
      return await requestPromise;
    } finally {
      this.inflightRequests.delete(cacheKey);
    }
  }

  async resolveWithFallback(liveLoader, demoLoader, options = {}) {
    if (this.config.dataMode === 'demo') {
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
      if (this.config.dataMode === 'live') {
        throw error;
      }
      this.metrics.fallbackCount += 1;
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
    const cacheKey = hasFilter
      ? `eq_filter_${page}_${search}_${startDate}_${endDate}`
      : `eq_list_${page}`;
    const query = new URLSearchParams({ page: String(page) });
    if (search) query.set('search', search);
    if (startDate) query.set('start_date', startDate);
    if (endDate) query.set('end_date', endDate);
    const path = hasFilter
      ? `/api/v2/earthquake-tsunami/filter?${query.toString()}`
      : `/api/v2/earthquake-tsunami?${query.toString()}`;

    const result = await this.resolveWithFallback(
      () => this.fetchMagmaJson(cacheKey, path, { requiresAuth: true, ttlMs: 60_000, forceRefresh }),
      () => {
        const filtered = DEMO_EARTHQUAKES.filter((item) => {
          const matchesSearch =
            !search ||
            item.judul.toLowerCase().includes(search.toLowerCase()) ||
            item.lokasi.toLowerCase().includes(search.toLowerCase());
          const dateOnly = (item.local_datetime || '').slice(0, 10);
          const matchesStart = !startDate || dateOnly >= startDate;
          const matchesEnd = !endDate || dateOnly <= endDate;
          return matchesSearch && matchesStart && matchesEnd;
        });
        return { data: filtered };
      }
    );

    const rawList = Array.isArray(result.payload?.data)
      ? result.payload.data
      : Array.isArray(result.payload)
        ? result.payload
        : [];
    const items = rawList.map(normalizeEarthquakeItem).filter(Boolean);

    return {
      ...result,
      payload: undefined,
      items,
      latest: items[0] || null,
    };
  }

  async getEarthquakeById(id) {
    const demoMatch = DEMO_EARTHQUAKES.find((e) => e.id === id);
    if (this.config.dataMode === 'demo' || demoMatch) {
      const target = demoMatch || DEMO_EARTHQUAKES[0];
      return {
        item: normalizeEarthquakeItem(target),
        mode: 'demo',
        stale: false,
        updatedAt: null,
        upstreamReachable: false,
        source: 'Data simulasi GEMA-SIAGA (berbasis format resmi MAGMA)',
        disclaimer: DEMO_DISCLAIMER,
      };
    }

    const result = await this.resolveWithFallback(
      () =>
        this.fetchMagmaJson(`eq_detail_${id}`, `/api/v2/earthquake-tsunami/${encodeURIComponent(id)}`, {
          requiresAuth: true,
          ttlMs: 120_000,
        }),
      () => ({ data: DEMO_EARTHQUAKES[0] })
    );

    const raw = result.payload?.data || result.payload;
    return {
      item: normalizeEarthquakeItem(raw),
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
          this.fetchMagmaJson('volcano_status_date', '/api/v2/volcano/list/status-date', {
            requiresAuth: true,
            ttlMs: 180_000,
            forceRefresh,
          }),
          this.fetchMagmaJson('ven_latest', '/api/v2/volcano/ven/latest', {
            requiresAuth: true,
            ttlMs: 180_000,
            forceRefresh,
          }).catch(() => ({ data: null, fetchedAt: null, stale: true })),
          this.fetchMagmaJson('vona_latest', '/api/v2/volcano/vona/latest', {
            requiresAuth: true,
            ttlMs: 180_000,
            forceRefresh,
          }).catch(() => ({ data: null, fetchedAt: null, stale: true })),
          this.fetchMagmaJson('gm_list_1', '/api/v2/ground-movement?page=1', {
            requiresAuth: true,
            ttlMs: 180_000,
            forceRefresh,
          }).catch(() => ({ data: { data: [] }, fetchedAt: null, stale: true })),
          this.fetchMagmaJson('press_list_1', '/api/v2/press-release?limit=5', {
            requiresAuth: true,
            ttlMs: 180_000,
            forceRefresh,
          }).catch(() => ({ data: { data: [] }, fetchedAt: null, stale: true })),
          this.fetchMagmaJson('cap_feed', '/api/public/cap/feed', {
            requiresAuth: false,
            ttlMs: 60_000,
            forceRefresh,
          }).catch(() => ({ data: '', fetchedAt: null, stale: true })),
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
    const capEntries = parseCapFeedEntries(p.capFeedRaw);

    return {
      volcanoStatusDate: p.volcanoStatusDate,
      latestVen: p.latestVen,
      latestVona: p.latestVona,
      groundMovements: (p.groundMovements || []).slice(0, 8),
      pressReleases: (p.pressReleases || []).slice(0, 5),
      capEntries,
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
      () =>
        this.fetchMagmaJson('area_provinces', '/api/v2/area/provinces', {
          requiresAuth: true,
          ttlMs: 24 * 60 * 60_000,
        }),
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
    const path = hasFilter
      ? `/api/v2/ground-movement/filter?${qs.toString()}`
      : `/api/v2/ground-movement?${qs.toString()}`;
    const cacheKey = `gm_${page}_${provinceId}_${search}`;

    const result = await this.resolveWithFallback(
      () => this.fetchMagmaJson(cacheKey, path, { requiresAuth: true, ttlMs: 180_000 }),
      () => ({
        data: DEMO_GROUND_MOVEMENTS.filter((item) => {
          const matchesSearch =
            !search ||
            item.judul.toLowerCase().includes(search.toLowerCase()) ||
            item.provinsi.toLowerCase().includes(search.toLowerCase());
          return matchesSearch;
        }),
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
    if (this.config.dataMode === 'demo') {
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
    const cacheKey = searchParams.toString();
    const cached = this.wmsCache.get(cacheKey);
    if (cached && this.now() < cached.expiresAt) {
      return cached;
    }

    const upstreamUrl = `${MAGMA_ORIGIN}/api/public/geohazard/map-layer/wms?${cacheKey}`;
    const response = await this.fetchImpl(upstreamUrl, {
      signal: AbortSignal.timeout(this.config.requestTimeoutMs),
    });

    if (!response.ok) {
      const err = new Error(`Layanan WMS PVMBG mengembalikan HTTP ${response.status}.`);
      err.status = response.status;
      throw err;
    }

    const arrayBuffer = await response.arrayBuffer();
    const contentType = response.headers.get('content-type') || 'image/png';
    const entry = {
      buffer: Buffer.from(arrayBuffer),
      contentType,
      expiresAt: this.now() + 3600_000,
    };

    if (this.wmsCache.size >= MAX_WMS_CACHE_ENTRIES) {
      const oldestKey = this.wmsCache.keys().next().value;
      this.wmsCache.delete(oldestKey);
    }
    this.wmsCache.set(cacheKey, entry);
    return entry;
  }

  /**
   * Expose safe telemetry & compliance status. NEVER returns secretKey or bearer token.
   */
  getGatewayStatus() {
    const currentMs = this.now();
    const cutoff = currentMs - 60_000;
    const recentOutboundCount = this.outboundTimestamps.filter((ts) => ts > cutoff).length;
    const cooldownRemainingSec = this.state.lastLoginAttemptAt
      ? Math.max(0, Math.ceil((this.state.lastLoginAttemptAt + LOGIN_COOLDOWN_MS - currentMs) / 1000))
      : 0;
    const retryAfterRemainingSec = this.state.retryAfterUntil
      ? Math.max(0, Math.ceil((this.state.retryAfterUntil - currentMs) / 1000))
      : 0;

    return {
      dataMode: this.config.dataMode,
      credentialsConfigured: this.hasValidCredentials(),
      tokenCached: this.hasUsableToken(),
      tokenExpiresAt: this.tokenExpiresAt,
      loginCooldownRemainingSec: cooldownRemainingSec,
      retryAfterRemainingSec,
      outboundRequestsLastMin: recentOutboundCount,
      outboundLimitPerMin: OUTBOUND_LIMIT_PER_MIN,
      upstreamLimitPerMin: 60,
      cacheHits: this.metrics.cacheHits,
      liveRequests: this.metrics.liveRequests,
      fallbackCount: this.metrics.fallbackCount,
      lastUpstreamOkAt: this.state.lastUpstreamOkAt,
      lastUpstreamError: this.state.lastUpstreamError,
      lastWafSupportId: this.state.lastWafSupportId,
    };
  }
}

export function parseCapFeedEntries(xmlText) {
  if (!xmlText || typeof xmlText !== 'string') return [];
  const entries = [];
  const entryRegex = /<entry>([\s\S]*?)<\/entry>/gi;
  let match;
  while ((match = entryRegex.exec(xmlText)) !== null && entries.length < 6) {
    const block = match[1];
    const pick = (tag) => {
      const m = block.match(new RegExp(`<${tag}[^>]*>([\\s\\S]*?)<\\/${tag}>`, 'i'));
      return m ? m[1].replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1').trim() : '';
    };
    const title = pick('title');
    const updated = pick('updated');
    const summary = pick('summary');
    if (title) {
      entries.push({ title, updated, summary });
    }
  }
  return entries;
}
