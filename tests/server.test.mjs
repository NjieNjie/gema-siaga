import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { lookupVolcanoCoords } from '../client/src/volcanoCoords.js';
import { createApp } from '../server/app.js';

async function withTestServer(fn) {
  const dir = await mkdtemp(join(tmpdir(), 'gema-srv-'));
  const { app } = createApp({
    skipDotEnv: true,
    config: {
      rootDir: process.cwd(),
      port: 0,
      dataMode: 'demo',
      cacheDir: dir,
      appId: 'test-app-id',
      secretKey: 'super-secret-do-not-leak',
      preseededToken: 'eyJhbGciFakeTokenValue',
      preseededExpiresAt: '',
      requestTimeoutMs: 1000,
      osrmBaseUrl: 'http://127.0.0.1:9',
    },
    osrmFetchImpl: async () => {
      throw new Error('offline in unit test');
    },
  });

  const server = app.listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}`;

  try {
    await fn(baseUrl);
  } finally {
    await new Promise((resolve) => server.close(resolve));
    await rm(dir, { recursive: true, force: true });
  }
}

test('API enforces security headers and mandatory PVMBG attribution', async () => {
  await withTestServer(async (baseUrl) => {
    const res = await fetch(`${baseUrl}/api/earthquakes`);
    assert.equal(res.status, 200);
    assert.ok(res.headers.get('content-security-policy')?.includes("default-src 'self'"));
    assert.ok(res.headers.get('content-security-policy')?.includes('https://server.arcgisonline.com'));
    assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
    assert.equal(res.headers.get('x-frame-options'), 'DENY');
    assert.equal(res.headers.get('x-powered-by'), null);

    const body = await res.json();
    assert.equal(body.mode, 'demo');
    assert.ok(body.source.includes('MAGMA'));
    assert.ok(body.disclaimer.includes('bukan'));
    assert.ok(Array.isArray(body.items) && body.items.length > 0);
  });
});

test('Location assessment validates Indonesia bounds and computes evacuation route', async () => {
  await withTestServer(async (baseUrl) => {
    const bad = await fetch(`${baseUrl}/api/location/assess?lat=40&lng=100`);
    assert.equal(bad.status, 400);

    const ok = await fetch(`${baseUrl}/api/location/assess?lat=-0.9492&lng=100.3543`);
    assert.equal(ok.status, 200);
    const body = await ok.json();
    assert.equal(body.evacuationRoute.safeZone.city, 'Padang');
    assert.ok(body.localShaking.pgaGal > 0);
  });
});

test('WMS proxy rejects GetCapabilities and unapproved layers with 403', async () => {
  await withTestServer(async (baseUrl) => {
    const cap = await fetch(`${baseUrl}/api/wms?service=WMS&request=GetCapabilities`);
    assert.equal(cap.status, 403);

    const evilLayer = await fetch(`${baseUrl}/api/wms?service=WMS&request=GetMap&layers=evil:hack`);
    assert.equal(evilLayer.status, 403);
  });
});

test('System status masks credentials and never exposes secret keys', async () => {
  await withTestServer(async (baseUrl) => {
    const res = await fetch(`${baseUrl}/api/system/status`);
    assert.equal(res.status, 200);
    const text = await res.text();
    assert.equal(text.includes('super-secret-do-not-leak'), false);
    assert.equal(text.includes('eyJhbGciFakeTokenValue'), false);
    assert.equal(text.includes('test-app-id'), false);
  });
});

test('Volcano lookup resolves monitored PVMBG volcanoes to valid Indonesian coordinates', () => {
  for (const name of ['Semeru', 'Merapi', 'Awu', 'Anak Krakatau', 'Lewotobi Laki-laki', 'Tangkuban Parahu']) {
    const coords = lookupVolcanoCoords(name);
    assert.ok(coords, `Missing coords for ${name}`);
    assert.ok(coords.lat >= -11 && coords.lat <= 6, `Invalid lat for ${name}`);
    assert.ok(coords.lng >= 95 && coords.lng <= 141, `Invalid lng for ${name}`);
  }
  assert.equal(lookupVolcanoCoords('Gunung Fiktif'), null);
});
