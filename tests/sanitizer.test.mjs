import assert from 'node:assert/strict';
import test from 'node:test';
import { sanitizeCredentialValue } from '../server/config.js';
import {
  sanitizeOfficialHtml,
  stripHtmlToText,
  validateDateIso,
  validateIdentifier,
  validateIndonesiaCoords,
  validateWmsLayer,
  validateWmsRequest,
} from '../server/sanitizer.js';

test('sanitizeOfficialHtml strips scripts, event handlers, and unsafe tags while preserving safe formatting', () => {
  const dirty =
    '<p onclick="alert(1)">Info <strong>Resmi</strong><script>steal()</script></p><img src=x onerror=alert(2)><ul><li style="color:red">Evakuasi</li></ul>';
  const clean = sanitizeOfficialHtml(dirty);
  assert.equal(clean.includes('<script'), false);
  assert.equal(clean.includes('onerror'), false);
  assert.equal(clean.includes('onclick'), false);
  assert.equal(clean.includes('style='), false);
  assert.equal(clean.includes('<strong>Resmi</strong>'), true);
  assert.equal(clean.includes('<li>Evakuasi</li>'), true);
});

test('stripHtmlToText produces clean plain text', () => {
  assert.equal(stripHtmlToText('<p>Gempa <b>M 5.8</b>&nbsp;di Selat Sunda</p>'), 'Gempa M 5.8 di Selat Sunda');
});

test('validateIndonesiaCoords accepts Indonesia coordinates and rejects out-of-range or NaN inputs', () => {
  assert.equal(validateIndonesiaCoords('-6.34', '105.42').valid, true);
  assert.equal(validateIndonesiaCoords('35.67', '139.65').valid, false);
  assert.equal(validateIndonesiaCoords('NaN', '105').valid, false);
  assert.equal(validateIndonesiaCoords(undefined, '105').valid, false);
});

test('validateDateIso checks calendar correctness', () => {
  assert.equal(validateDateIso('2026-12-13').valid, true);
  assert.equal(validateDateIso('2026-02-30').valid, false);
  assert.equal(validateDateIso('13-12-2026').valid, false);
});

test('validateIdentifier rejects path traversal and invalid characters', () => {
  assert.equal(validateIdentifier('demo-eq-20261213-sunda'), 'demo-eq-20261213-sunda');
  assert.equal(validateIdentifier('../etc/passwd'), '');
  assert.equal(validateIdentifier('id with spaces'), '');
});

test('WMS validation enforces official pmbgi whitelist and forbids GetCapabilities', () => {
  assert.equal(validateWmsLayer('pmbgi:krb_tsunami_indonesia'), true);
  assert.equal(validateWmsLayer('pmbgi:prakiraan_2026_12'), true);
  assert.equal(validateWmsLayer('pmbgi:prakiraan_2026_05'), false);
  assert.equal(validateWmsLayer('evil:secret_layer'), false);
  assert.equal(validateWmsRequest('GetMap'), 'GetMap');
  assert.equal(validateWmsRequest('GetLegendGraphic'), 'GetLegendGraphic');
  assert.equal(validateWmsRequest('GetCapabilities'), '');
});

test('sanitizeCredentialValue trims whitespace, newlines, and accidental Postman braces', () => {
  assert.equal(sanitizeCredentialValue('  "abc-123"\r\n '), 'abc-123');
  assert.equal(sanitizeCredentialValue('{{my-secret-key}}'), 'my-secret-key');
});
