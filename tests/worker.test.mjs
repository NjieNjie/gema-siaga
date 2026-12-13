import assert from 'node:assert/strict';
import test from 'node:test';
import { createWorkerHandler } from '../worker/index.js';

function createMockKv() {
  const store = new Map();
  return {
    async get(key, type) {
      const val = store.get(key);
      if (val === undefined) return null;
      return type === 'json' ? JSON.parse(val) : val;
    },
    async put(key, val) {
      store.set(key, String(val));
    },
  };
}

test('Worker handler enforces CSP/security headers, KV token reuse, and 1-hour login cooldown', async () => {
  const kv = createMockKv();
  let loginCalls = 0;

  const handler = createWorkerHandler({
    cacheStorage: null,
    fetchImpl: async (url) => {
      if (url.includes('/api/login/stakeholder')) {
        loginCalls += 1;
        return new Response(JSON.stringify({ token: 'kv-bearer-secret', expired_at: '2099-01-01 00:00:00' }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        });
      }
      return new Response(
        JSON.stringify({
          data: [
            {
              id: 'worker-eq-1',
              judul: 'Gempa Edge Live',
              deskripsi: '<p>Info resmi</p>',
              rekomendasi: '<p>Tetap tenang</p>',
              local_datetime: '2026-12-13 12:00:00',
              time_zone: 'WIB',
              magnitude: 5.4,
              kedalaman: 15,
              latitude: -6.5,
              longitude: 105.5,
            },
          ],
        }),
        { status: 200, headers: { 'content-type': 'application/json' } }
      );
    },
  });

  const env = {
    DATA_MODE: 'live',
    MAGMA_APP_ID: 'worker-app-id',
    MAGMA_SECRET_KEY: 'worker-secret-never-expose',
    MAGMA_KV: kv,
  };

  const res1 = await handler.fetch(new Request('https://example.workers.dev/api/earthquakes'), env, {});
  assert.equal(res1.status, 200);
  assert.ok(res1.headers.get('content-security-policy')?.includes("default-src 'self'"));
  assert.equal(res1.headers.get('x-frame-options'), 'DENY');
  const body1 = await res1.json();
  assert.equal(body1.mode, 'live');
  assert.equal(body1.items[0].id, 'worker-eq-1');
  assert.equal(loginCalls, 1);

  // Second request with refresh=1 reuses KV-cached Bearer token without calling login again.
  const res2 = await handler.fetch(new Request('https://example.workers.dev/api/earthquakes?refresh=1'), env, {});
  assert.equal(res2.status, 200);
  assert.equal(loginCalls, 1);

  const statusRes = await handler.fetch(new Request('https://example.workers.dev/api/system/status'), env, {});
  const statusText = await statusRes.text();
  assert.equal(statusText.includes('worker-secret-never-expose'), false);
  assert.equal(statusText.includes('kv-bearer-secret'), false);
  assert.ok(statusText.includes('cloudflare-workers-kv'));
});

test('Worker handler blocks GetCapabilities and unapproved WMS layers with 403 and validates location bounds', async () => {
  const handler = createWorkerHandler({
    cacheStorage: null,
    osrmFetchImpl: async () => {
      throw new Error('offline');
    },
  });
  const env = { DATA_MODE: 'demo', MAGMA_KV: createMockKv() };

  const cap = await handler.fetch(new Request('https://example.workers.dev/api/wms?service=WMS&request=GetCapabilities'), env, {});
  assert.equal(cap.status, 403);

  const badLayer = await handler.fetch(new Request('https://example.workers.dev/api/wms?service=WMS&request=GetMap&layers=evil:layer'), env, {});
  assert.equal(badLayer.status, 403);

  const badCoord = await handler.fetch(new Request('https://example.workers.dev/api/location/assess?lat=40&lng=100'), env, {});
  assert.equal(badCoord.status, 400);

  const okCoord = await handler.fetch(new Request('https://example.workers.dev/api/location/assess?lat=-0.9492&lng=100.3543'), env, {});
  assert.equal(okCoord.status, 200);
  const okBody = await okCoord.json();
  assert.equal(okBody.evacuationRoute.safeZone.city, 'Padang');
});
