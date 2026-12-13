import assert from 'node:assert/strict';
import test from 'node:test';
import {
  QUICK_COASTAL_PRESETS,
  buildAttenuationProfile,
  computeEvacuationRoute,
  estimatePgaAndMmi,
  haversineKm,
  selectSafeZone,
} from '../server/impactEngine.js';

test('haversineKm computes expected Indonesia coastal distance', () => {
  const dist = haversineKm(-6.2, 106.8, -6.9175, 107.6191);
  assert.ok(dist > 110 && dist < 130, `Expected ~120 km, got ${dist}`);
});

test('estimatePgaAndMmi obeys attenuation physics (larger M -> higher PGA, greater distance -> lower PGA)', () => {
  const near = estimatePgaAndMmi(6.5, 12, 10);
  const far = estimatePgaAndMmi(6.5, 12, 150);
  const smallerMag = estimatePgaAndMmi(4.5, 12, 10);

  assert.ok(near.pgaGal > far.pgaGal);
  assert.ok(near.pgaGal > smallerMag.pgaGal);
  assert.ok(near.sWaveSec > near.pWaveSec);
  assert.ok(['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX'].includes(near.roman));
});

test('buildAttenuationProfile marks derived model disclaimer and produces monotonic curve + vulnerability rows', () => {
  const profile = buildAttenuationProfile({ magnitude: 7.7, kedalaman: 12 });
  assert.equal(profile.isDerivedModel, true);
  assert.equal(profile.disclaimer.includes('Bukan Informasi Resmi PVMBG'), true);
  assert.equal(profile.curve.length, 13);
  assert.equal(profile.buildingVulnerability.length, 3);
  for (let i = 1; i < profile.curve.length; i += 1) {
    assert.ok(profile.curve[i].mmiNumeric <= profile.curve[i - 1].mmiNumeric);
    assert.ok(profile.curve[i].pgaGal <= profile.curve[i - 1].pgaGal);
  }
});

test('selectSafeZone matches curated Padang TES and provides adaptive inland point elsewhere', () => {
  const padang = selectSafeZone(-0.9492, 100.3543);
  assert.equal(padang.isCuratedTes, true);
  assert.equal(padang.city, 'Padang');

  const remote = selectSafeZone(-2.0, 132.0);
  assert.equal(remote.isCuratedTes, false);
  assert.ok(remote.elevationM >= 20);
});

test('computeEvacuationRoute uses OSRM when available and falls back cleanly when offline', async () => {
  const offlineRoute = await computeEvacuationRoute(-0.9492, 100.3543, {
    fetchImpl: async () => {
      throw new Error('network disabled');
    },
  });
  assert.equal(offlineRoute.routingSource, 'fallback-geodetic');
  assert.ok(offlineRoute.etaMinutesVulnerable >= offlineRoute.etaMinutesAdult);
  assert.ok(offlineRoute.coordinates.length >= 2);

  const mockOsrm = await computeEvacuationRoute(-6.3772, 105.8255, {
    fetchImpl: async () =>
      new Response(
        JSON.stringify({
          routes: [
            {
              distance: 1400,
              geometry: {
                coordinates: [
                  [105.8255, -6.3772],
                  [105.84, -6.375],
                  [105.8621, -6.3712],
                ],
              },
              legs: [{ steps: [{ maneuver: { type: 'depart' }, name: 'Jl. Evakuasi', distance: 1400 }] }],
            },
          ],
        }),
        { status: 200, headers: { 'content-type': 'application/json' } }
      ),
  });
  assert.equal(mockOsrm.routingSource, 'osrm-foot');
  assert.equal(mockOsrm.distanceMeters, 1400);
});

test('QUICK_COASTAL_PRESETS covers full Indonesian archipelago with valid bounds', () => {
  assert.ok(QUICK_COASTAL_PRESETS.length >= 40);
  const islands = new Set(QUICK_COASTAL_PRESETS.map((p) => p.island));
  for (const required of ['Sumatera', 'Jawa', 'Bali & Nusra', 'Sulawesi', 'Maluku & Papua']) {
    assert.ok(islands.has(required), `Missing island group: ${required}`);
  }
  for (const p of QUICK_COASTAL_PRESETS) {
    assert.ok(p.lat >= -11.5 && p.lat <= 6.5, `Invalid lat for ${p.id}`);
    assert.ok(p.lng >= 94.5 && p.lng <= 141.5, `Invalid lng for ${p.id}`);
  }
});
