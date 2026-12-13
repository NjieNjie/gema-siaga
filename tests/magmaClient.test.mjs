import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { MagmaGateway, detectWafRejection, parseExpiredAt, parseRetryAfterMs } from '../server/magmaClient.js';

test('parseExpiredAt handles YYYY-MM-DD and full datetime formats to 00:00 UTC next day', () => {
  assert.equal(parseExpiredAt('2026-12-13'), '2026-12-14T00:00:00.000Z');
  assert.equal(parseExpiredAt('2028-04-09 00:00:00'), '2028-04-10T00:00:00.000Z');
});

test('parseRetryAfterMs supports integer seconds', () => {
  assert.equal(parseRetryAfterMs('120', 1000), 120_000);
});

test('detectWafRejection extracts Support ID from F5 HTML rejection body', () => {
  const html =
    '<html><head><title>Request Rejected</title></head><body>Your support ID is: 13175577313342325947<br></body></html>';
  const waf = detectWafRejection(403, 'text/html', html);
  assert.equal(waf.isWafBlock, true);
  assert.equal(waf.supportId, '13175577313342325947');
});

test('MagmaGateway caches token, enforces 1-hour login cooldown, and never leaks secrets in status', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'gema-gw-'));
  let loginCalls = 0;
  let currentTime = 1_700_000_000_000;

  const mockFetch = async (url) => {
    if (url.includes('/api/login/stakeholder')) {
      loginCalls += 1;
      return new Response(
        JSON.stringify({ token: 'bearer-tok-123', expired_at: '2099-01-01 00:00:00' }),
        { status: 200, headers: { 'content-type': 'application/json' } }
      );
    }
    return new Response(
      JSON.stringify({
        data: [
          {
            id: 'live-eq-1',
            judul: 'Gempa Uji Live',
            deskripsi: '<p>Aman</p>',
            rekomendasi: '<p>Tetap tenang</p>',
            local_datetime: '2026-12-13 10:00:00',
            time_zone: 'WIB',
            magnitude: 5.1,
            kedalaman: 12,
            latitude: -7.1,
            longitude: 107.2,
          },
        ],
      }),
      { status: 200, headers: { 'content-type': 'application/json' } }
    );
  };

  try {
    const gw = new MagmaGateway(
      {
        dataMode: 'live',
        cacheDir: dir,
        appId: 'app-id-test',
        secretKey: 'super-secret-value-never-expose',
        requestTimeoutMs: 2000,
      },
      { fetchImpl: mockFetch, now: () => currentTime }
    );

    // Concurrent calls share a single login request.
    const [r1, r2] = await Promise.all([gw.getEarthquakes({ page: 1 }), gw.getEarthquakes({ page: 1 })]);
    assert.equal(loginCalls, 1);
    assert.equal(r1.mode, 'live');
    assert.equal(r2.items[0].id, 'live-eq-1');

    // Status output must NEVER expose secretKey or token value.
    const statusJson = JSON.stringify(gw.getGatewayStatus());
    assert.equal(statusJson.includes('super-secret-value'), false);
    assert.equal(statusJson.includes('bearer-tok-123'), false);

    // Forced login within 1 hour cooldown must be rejected locally.
    await assert.rejects(() => gw.getAccessToken(true), /Batas login MAGMA 1x\/jam/);
    assert.equal(loginCalls, 1);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('MagmaGateway handles WAF 403 HTML cleanly and falls back transparently in auto mode', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'gema-waf-'));
  try {
    const gw = new MagmaGateway(
      {
        dataMode: 'auto',
        cacheDir: dir,
        appId: 'app-id-test',
        secretKey: 'secret-test',
        requestTimeoutMs: 2000,
      },
      {
        fetchImpl: async () =>
          new Response(
            '<html><title>Request Rejected</title><body>Your support ID is: 999888777</body></html>',
            { status: 403, headers: { 'content-type': 'text/html' } }
          ),
      }
    );

    const res = await gw.getEarthquakes({ page: 1 });
    assert.equal(res.mode, 'demo');
    assert.equal(res.upstreamReachable, false);
    assert.equal(gw.getGatewayStatus().lastWafSupportId, '999888777');
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
