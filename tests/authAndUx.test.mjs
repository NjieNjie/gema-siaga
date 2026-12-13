import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import {
  hashPassword,
  signSessionToken,
  verifyGoogleIdToken,
  verifyPassword,
  verifySessionToken,
} from '../server/authCore.js';
import { createApp } from '../server/app.js';
import {
  calculateSusScore,
  calculateUeqShort,
  classifyNps,
  createDefaultUxAggregate,
  formatUxAggregatePublic,
  mergeUxAggregate,
  validateUxSubmission,
} from '../server/uxMetricsCore.js';
import { createWorkerHandler } from '../worker/index.js';

function toBase64Url(buf) {
  return Buffer.from(buf).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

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

test('PBKDF2 password hashing and HMAC session tokens verify cleanly and reject tampering', async () => {
  const hash = await hashPassword('GempaAman2026!');
  assert.ok(hash.startsWith('pbkdf2_sha256$100000$'));
  assert.equal(await verifyPassword('GempaAman2026!', hash), true);
  assert.equal(await verifyPassword('SalahSandi', hash), false);

  const secret = '0123456789abcdef0123456789abcdef';
  const tok = await signSessionToken({ sub: 'u1', email: 'warga@gmail.com', name: 'Warga', provider: 'email' }, secret);
  const claims = await verifySessionToken(tok, secret);
  assert.equal(claims?.email, 'warga@gmail.com');
  assert.equal(claims?.provider, 'email');

  const tampered = `${tok.slice(0, -4)}AAAA`;
  assert.equal(await verifySessionToken(tampered, secret), null);
});

test('verifyGoogleIdToken cryptographically validates RS256 Google OIDC JWT via JWKS', async () => {
  const { publicKey, privateKey } = await crypto.subtle.generateKey(
    {
      name: 'RSASSA-PKCS1-v1_5',
      modulusLength: 2048,
      publicExponent: new Uint8Array([1, 0, 1]),
      hash: 'SHA-256',
    },
    true,
    ['sign', 'verify']
  );

  const publicJwk = await crypto.subtle.exportKey('jwk', publicKey);
  const kid = 'test-kid-2026';
  const jwksPayload = { keys: [{ ...publicJwk, kid, alg: 'RS256', use: 'sig' }] };

  const signJwt = async (headerObj, payloadObj) => {
    const h = toBase64Url(JSON.stringify(headerObj));
    const p = toBase64Url(JSON.stringify(payloadObj));
    const sig = await crypto.subtle.sign(
      'RSASSA-PKCS1-v1_5',
      privateKey,
      new TextEncoder().encode(`${h}.${p}`)
    );
    return `${h}.${p}.${toBase64Url(sig)}`;
  };

  const mockFetch = async () =>
    new Response(JSON.stringify(jwksPayload), { status: 200, headers: { 'content-type': 'application/json' } });

  const nowSec = Math.floor(Date.now() / 1000);
  const clientId = '12345-test.apps.googleusercontent.com';

  const validJwt = await signJwt(
    { alg: 'RS256', typ: 'JWT', kid },
    {
      iss: 'https://accounts.google.com',
      aud: clientId,
      sub: '11029384756',
      email: 'Panji.Game@gmail.com',
      email_verified: true,
      name: 'Panji Last Game',
      exp: nowSec + 3600,
    }
  );

  const verified = await verifyGoogleIdToken(validJwt, clientId, { fetchImpl: mockFetch });
  assert.equal(verified.email, 'panji.game@gmail.com');
  assert.equal(verified.sub, '11029384756');

  // Wrong audience must reject
  await assert.rejects(() => verifyGoogleIdToken(validJwt, 'wrong-client.apps.googleusercontent.com', { fetchImpl: mockFetch }));

  // Unverified email must reject
  const unverifiedJwt = await signJwt(
    { alg: 'RS256', kid },
    { iss: 'https://accounts.google.com', aud: clientId, sub: '123', email: 'a@gmail.com', email_verified: false, exp: nowSec + 300 }
  );
  await assert.rejects(() => verifyGoogleIdToken(unverifiedJwt, clientId, { fetchImpl: mockFetch }));

  // Tampered signature must reject
  const tamperedJwt = `${validJwt.slice(0, -5)}ZZZZZ`;
  await assert.rejects(() => verifyGoogleIdToken(tamperedJwt, clientId, { fetchImpl: mockFetch }));
});

test('UX metrics calculations (SUS, UEQ-S, NPS) and aggregation compute accurate values', () => {
  const perfectSus = calculateSusScore([5, 1, 5, 1, 5, 1, 5, 1, 5, 1]);
  assert.equal(perfectSus.score, 100);
  assert.equal(perfectSus.grade, 'A');

  const neutralSus = calculateSusScore([3, 3, 3, 3, 3, 3, 3, 3, 3, 3]);
  assert.equal(neutralSus.score, 50);

  const worstSus = calculateSusScore([1, 5, 1, 5, 1, 5, 1, 5, 1, 5]);
  assert.equal(worstSus.score, 0);

  const ueq = calculateUeqShort([2, 3, 2, 1, 1, 2, 1, 2]);
  assert.equal(ueq.pragmatic, 2);
  assert.equal(ueq.hedonic, 1.5);
  assert.equal(ueq.overall, 1.75);

  assert.equal(classifyNps(10), 'promoter');
  assert.equal(classifyNps(8), 'passive');
  assert.equal(classifyNps(4), 'detractor');

  const subCheck = validateUxSubmission({
    behavioral: {
      taskCompletionPct: 100,
      avgTimeOnTaskSec: 18.4,
      misclickRatePct: 2.5,
      errorCount: 0,
      funnelMaxStep: 4,
      returningUser: true,
      featureCounts: { location_evac: 2, map_wms: 1 },
    },
    sus: [5, 1, 5, 1, 5, 1, 5, 1, 5, 1],
    csat: { map: 5, impact: 4, evacuation: 5, clarity: 5 },
    nps: 10,
    seq: 7,
    ueq: [2, 2, 2, 2, 2, 2, 2, 2],
  });
  assert.ok(subCheck.value);
  const agg = mergeUxAggregate(createDefaultUxAggregate(), subCheck.value);
  const pub = formatUxAggregatePublic(agg);
  assert.equal(pub.attitudinal.avgSus, 100);
  assert.equal(pub.attitudinal.csatPct, 100);
  assert.equal(pub.attitudinal.npsScore, 100);
  assert.equal(pub.attitudinal.avgSeq, 7);
  assert.equal(pub.behavioral.avgCompletionPct, 100);
});

test('Express and Cloudflare Worker auth + UX metrics endpoints operate cleanly', async () => {
  const cacheDir = await mkdtemp(join(tmpdir(), 'gema-auth-test-'));
  const { app } = createApp({
    skipDotEnv: true,
    config: {
      rootDir: process.cwd(),
      dataMode: 'demo',
      cacheDir,
      appId: '',
      secretKey: '',
      sessionSecret: 'test-session-secret-0123456789abcdef',
      googleClientId: '',
      requestTimeoutMs: 2000,
      osrmBaseUrl: 'http://127.0.0.1:9',
    },
  });

  const server = await new Promise((resolve) => {
    const s = app.listen(0, () => resolve(s));
  });

  try {
    const { port } = server.address();
    const base = `http://127.0.0.1:${port}`;

    const reg = await fetch(`${base}/api/auth/register`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ name: 'Budi Warga', email: 'budi@gmail.com', password: 'PasswordKuat123' }),
    });
    assert.equal(reg.status, 201);
    const cookie = reg.headers.get('set-cookie')?.split(';')[0];
    assert.ok(cookie?.startsWith('gema_session='));

    const dup = await fetch(`${base}/api/auth/register`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ name: 'Budi', email: 'budi@gmail.com', password: 'PasswordKuat123' }),
    });
    assert.equal(dup.status, 409);

    const me = await fetch(`${base}/api/auth/me`, { headers: { cookie } });
    const meJson = await me.json();
    assert.equal(meJson.authenticated, true);
    assert.equal(meJson.user.email, 'budi@gmail.com');
    assert.equal(meJson.user.passwordHash, undefined);

    const prof = await fetch(`${base}/api/auth/profile`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', cookie },
      body: JSON.stringify({ savedLocations: [{ label: 'Padang Rumah', lat: -0.9492, lng: 100.3543 }] }),
    });
    assert.equal(prof.status, 200);

    const uxPost = await fetch(`${base}/api/ux-metrics`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ seq: 6, nps: 9, csat: { map: 5, clarity: 5 } }),
    });
    assert.equal(uxPost.status, 200);
    const uxGet = await fetch(`${base}/api/ux-metrics`);
    const uxJson = await uxGet.json();
    assert.equal(uxJson.totalSubmissions, 1);
    assert.equal(uxJson.attitudinal.avgSeq, 6);

    // Worker parity test with mock KV
    const kv = createMockKv();
    const worker = createWorkerHandler({ cacheStorage: null });
    const wEnv = {
      DATA_MODE: 'demo',
      MAGMA_KV: kv,
      SESSION_SECRET: 'worker-test-secret-0123456789abcdef',
    };
    const wReg = await worker.fetch(
      new Request('https://gema.example.workers.dev/api/auth/register', {
        method: 'POST',
        headers: { 'content-type': 'application/json', origin: 'https://gema.example.workers.dev', host: 'gema.example.workers.dev' },
        body: JSON.stringify({ name: 'Warga Edge', email: 'edge@gmail.com', password: 'EdgePassword123' }),
      }),
      wEnv,
      {}
    );
    assert.equal(wReg.status, 201);
    assert.equal(wReg.headers.get('cross-origin-opener-policy'), 'same-origin-allow-popups');
    const wCookie = wReg.headers.get('set-cookie')?.split(';')[0];

    const wMe = await worker.fetch(
      new Request('https://gema.example.workers.dev/api/auth/me', { headers: { cookie: wCookie } }),
      wEnv,
      {}
    );
    const wMeJson = await wMe.json();
    assert.equal(wMeJson.authenticated, true);
    assert.equal(wMeJson.user.email, 'edge@gmail.com');
  } finally {
    server.close();
    await rm(cacheDir, { recursive: true, force: true });
  }
});
