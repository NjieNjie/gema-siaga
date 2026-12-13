import assert from 'node:assert/strict';
import test from 'node:test';
import { createApp } from '../server/app.js';
import { computeEvacuationRoute } from '../server/impactEngine.js';
import { createWorkerHandler } from '../worker/index.js';

function createMemoryKv() {
  const store = new Map();
  return {
    async get(key, type) {
      const val = store.get(key);
      if (val === undefined) return null;
      return type === 'json' ? JSON.parse(val) : val;
    },
    async put(key, value) {
      store.set(key, String(value));
    },
  };
}

test('computeEvacuationRoute provides curated street polyline, Google Maps URL, and nearby safe zones for Pantai Padang offline', async () => {
  const route = await computeEvacuationRoute(-0.9492, 100.3543, {
    fetchImpl: async () => {
      throw new Error('offline');
    },
  });
  assert.equal(route.routingSource, 'fallback-geodetic');
  assert.equal(route.hasRoadGeometry, true);
  assert.ok(Array.isArray(route.roadCoordinates) && route.roadCoordinates.length >= 4);
  assert.ok(route.googleMapsUrl.startsWith('https://www.google.com/maps/dir/?api=1'));
  assert.ok(Array.isArray(route.nearbySafeZones) && route.nearbySafeZones.length >= 1);
});

test('Express POST /api/chat answers latest earthquake, refuses future forecasting, and validates input', async () => {
  const { app } = createApp({
    skipDotEnv: true,
    env: { DATA_MODE: 'demo' },
  });
  const server = app.listen(0);
  const port = server.address().port;
  const baseUrl = `http://127.0.0.1:${port}`;

  try {
    const emptyRes = await fetch(`${baseUrl}/api/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: baseUrl },
      body: JSON.stringify({ message: '   ' }),
    });
    assert.equal(emptyRes.status, 400);

    const eqRes = await fetch(`${baseUrl}/api/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: baseUrl },
      body: JSON.stringify({ message: 'Gempa terbaru hari ini bagaimana?' }),
    });
    assert.equal(eqRes.status, 200);
    const eqJson = await eqRes.json();
    assert.equal(eqJson.provider, 'magma-grounded-assistant');
    assert.ok(eqJson.reply.includes('MAGMA Indonesia'));

    const predRes = await fetch(`${baseUrl}/api/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: baseUrl },
      body: JSON.stringify({ message: 'Prediksi kapan gempa berikutnya terjadi?' }),
    });
    assert.equal(predRes.status, 200);
    const predJson = await predRes.json();
    assert.match(predJson.reply, /belum ada ilmu|tidak dapat|meramalkan/i);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

test('Worker POST /api/chat integrates Cloudflare Workers AI binding cleanly and rejects cross-origin calls', async () => {
  const worker = createWorkerHandler();
  const env = {
    DATA_MODE: 'demo',
    MAGMA_KV: createMemoryKv(),
    AI: {
      async run(model, opts) {
        assert.ok(model.startsWith('@cf/'));
        assert.ok(Array.isArray(opts.messages) && opts.messages.length >= 2);
        return { response: 'Gempa terbaru tercatat aman dan tidak berpotensi tsunami menurut MAGMA PVMBG.' };
      },
    },
  };

  const csrfRes = await worker.fetch(
    new Request('https://gema-siaga.example.workers.dev/api/chat', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Origin: 'https://evil-attacker.example',
      },
      body: JSON.stringify({ message: 'Halo' }),
    }),
    env
  );
  assert.equal(csrfRes.status, 403);

  const okRes = await worker.fetch(
    new Request('https://gema-siaga.example.workers.dev/api/chat', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Origin: 'https://gema-siaga.example.workers.dev',
      },
      body: JSON.stringify({ message: 'Bagaimana info gempa terkini?' }),
    }),
    env
  );
  assert.equal(okRes.status, 200);
  const okJson = await okRes.json();
  assert.ok(okJson.provider.startsWith('workers-ai:'));
  assert.match(okJson.reply, /MAGMA PVMBG/);
});

test('POST /api/chat supports OpenRouter :free model and enforces anti-brute-force 429 rate limits', async () => {
  const worker = createWorkerHandler({
    chatFetchImpl: async (url, init) => {
      assert.equal(url, 'https://openrouter.ai/api/v1/chat/completions');
      const parsedBody = JSON.parse(init.body);
      assert.ok(parsedBody.model.endsWith(':free'));
      return new Response(
        JSON.stringify({
          choices: [{ message: { content: 'Berdasarkan MAGMA PVMBG, status gempa terkini aman.' } }],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    },
  });

  const env = {
    DATA_MODE: 'demo',
    MAGMA_KV: createMemoryKv(),
    OPENROUTER_API_KEY: 'sk-or-test-key',
  };

  for (let i = 1; i <= 8; i += 1) {
    const res = await worker.fetch(
      new Request('https://gema-siaga.example.workers.dev/api/chat', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Origin: 'https://gema-siaga.example.workers.dev',
          'cf-connecting-ip': '203.0.113.55',
        },
        body: JSON.stringify({ message: `Pertanyaan uji ${i}` }),
      }),
      env
    );
    assert.equal(res.status, 200);
    if (i === 1) {
      const json = await res.json();
      assert.ok(json.provider.startsWith('openrouter-free:'));
    }
  }

  const blockedRes = await worker.fetch(
    new Request('https://gema-siaga.example.workers.dev/api/chat', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Origin: 'https://gema-siaga.example.workers.dev',
        'cf-connecting-ip': '203.0.113.55',
      },
      body: JSON.stringify({ message: 'Permintaan ke-9 harus diblokir rate limiter' }),
    }),
    env
  );
  assert.equal(blockedRes.status, 429);
  assert.ok(Number(blockedRes.headers.get('retry-after')) > 0);
});
