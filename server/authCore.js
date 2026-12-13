const encoder = new TextEncoder();
const decoder = new TextDecoder();

const PBKDF2_ITERATIONS = 100_000;
const GOOGLE_CERTS_URL = 'https://www.googleapis.com/oauth2/v3/certs';
const JWKS_CACHE_TTL_MS = 60 * 60 * 1000;

let jwksCache = { keys: [], fetchedAt: 0 };

function bytesToHex(bytes) {
  let out = '';
  for (let i = 0; i < bytes.length; i += 1) {
    out += bytes[i].toString(16).padStart(2, '0');
  }
  return out;
}

function hexToBytes(hex) {
  if (typeof hex !== 'string' || hex.length % 2 !== 0 || !/^[0-9a-f]+$/i.test(hex)) {
    return null;
  }
  const out = new Uint8Array(hex.length / 2);
  for (let i = 0; i < out.length; i += 1) {
    out[i] = Number.parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

function bytesToBase64Url(bytes) {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function base64UrlToBytes(str) {
  if (typeof str !== 'string' || !/^[A-Za-z0-9_-]+$/.test(str)) {
    return null;
  }
  const padded = str.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (str.length % 4)) % 4);
  try {
    const binary = atob(padded);
    const out = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) {
      out[i] = binary.charCodeAt(i);
    }
    return out;
  } catch {
    return null;
  }
}

function timingSafeEqualBytes(a, b) {
  if (!(a instanceof Uint8Array) || !(b instanceof Uint8Array) || a.length !== b.length) {
    return false;
  }
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) {
    diff |= a[i] ^ b[i];
  }
  return diff === 0;
}

export function normalizeEmail(raw) {
  if (typeof raw !== 'string') return '';
  const trimmed = raw.trim().toLowerCase();
  if (!trimmed || trimmed.length > 120) return '';
  const emailRegex = /^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/;
  return emailRegex.test(trimmed) ? trimmed : '';
}

export async function sha256Hex(text) {
  const digest = await crypto.subtle.digest('SHA-256', encoder.encode(String(text)));
  return bytesToHex(new Uint8Array(digest));
}

export async function emailToStorageKey(email) {
  const norm = normalizeEmail(email);
  if (!norm) return '';
  const hex = await sha256Hex(norm);
  return `auth:user:${hex}`;
}

export async function deriveSessionSecret(envSecret, fallbackSeed = '') {
  const cleaned = typeof envSecret === 'string' ? envSecret.trim() : '';
  if (cleaned.length >= 16) return cleaned;
  const seed = typeof fallbackSeed === 'string' && fallbackSeed.trim() ? fallbackSeed.trim() : '';
  if (seed) {
    return sha256Hex(`${seed}:gema-siaga-session-v2`);
  }
  const randomBytes = new Uint8Array(32);
  crypto.getRandomValues(randomBytes);
  return bytesToHex(randomBytes);
}

export async function hashPassword(password) {
  if (typeof password !== 'string' || password.length < 8 || password.length > 128) {
    throw new Error('Kata sandi harus terdiri dari 8 hingga 128 karakter.');
  }
  const salt = new Uint8Array(16);
  crypto.getRandomValues(salt);
  const keyMaterial = await crypto.subtle.importKey('raw', encoder.encode(password), 'PBKDF2', false, [
    'deriveBits',
  ]);
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', salt, iterations: PBKDF2_ITERATIONS, hash: 'SHA-256' },
    keyMaterial,
    256
  );
  return `pbkdf2_sha256$${PBKDF2_ITERATIONS}$${bytesToHex(salt)}$${bytesToHex(new Uint8Array(bits))}`;
}

export async function verifyPassword(password, stored) {
  if (typeof password !== 'string' || typeof stored !== 'string') return false;
  const parts = stored.split('$');
  if (parts.length !== 4 || parts[0] !== 'pbkdf2_sha256') return false;
  const iterations = Number.parseInt(parts[1], 10);
  if (!Number.isFinite(iterations) || iterations < 10_000 || iterations > 500_000) return false;
  const salt = hexToBytes(parts[2]);
  const expected = hexToBytes(parts[3]);
  if (!salt || !expected || expected.length !== 32) return false;

  const keyMaterial = await crypto.subtle.importKey('raw', encoder.encode(password), 'PBKDF2', false, [
    'deriveBits',
  ]);
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', salt, iterations, hash: 'SHA-256' },
    keyMaterial,
    256
  );
  return timingSafeEqualBytes(new Uint8Array(bits), expected);
}

export async function signSessionToken(userPayload, secret, ttlSec = 7 * 86400, nowMs = Date.now()) {
  const payloadObj = {
    sub: String(userPayload.sub || ''),
    email: normalizeEmail(userPayload.email || ''),
    name: String(userPayload.name || '').slice(0, 60),
    provider: userPayload.provider === 'google' ? 'google' : 'email',
    exp: Math.floor(nowMs / 1000) + ttlSec,
  };
  const encodedPayload = bytesToBase64Url(encoder.encode(JSON.stringify(payloadObj)));
  const hmacKey = await crypto.subtle.importKey(
    'raw',
    encoder.encode(String(secret)),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const sigBuffer = await crypto.subtle.sign('HMAC', hmacKey, encoder.encode(encodedPayload));
  return `${encodedPayload}.${bytesToBase64Url(new Uint8Array(sigBuffer))}`;
}

export async function verifySessionToken(token, secret, nowMs = Date.now()) {
  if (typeof token !== 'string' || !secret) return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encodedPayload, encodedSig] = parts;
  const sigBytes = base64UrlToBytes(encodedSig);
  const payloadBytes = base64UrlToBytes(encodedPayload);
  if (!sigBytes || !payloadBytes) return null;

  const hmacKey = await crypto.subtle.importKey(
    'raw',
    encoder.encode(String(secret)),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const expectedBuffer = await crypto.subtle.sign('HMAC', hmacKey, encoder.encode(encodedPayload));
  if (!timingSafeEqualBytes(sigBytes, new Uint8Array(expectedBuffer))) {
    return null;
  }

  try {
    const parsed = JSON.parse(decoder.decode(payloadBytes));
    if (!parsed || typeof parsed !== 'object') return null;
    if (!parsed.exp || Number(parsed.exp) * 1000 <= nowMs) return null;
    const email = normalizeEmail(parsed.email || '');
    if (!email || !parsed.sub) return null;
    return {
      sub: String(parsed.sub),
      email,
      name: String(parsed.name || email.split('@')[0]).slice(0, 60),
      provider: parsed.provider === 'google' ? 'google' : 'email',
      exp: Number(parsed.exp),
    };
  } catch {
    return null;
  }
}

export function parseCookies(cookieHeader) {
  const out = {};
  if (typeof cookieHeader !== 'string' || !cookieHeader) return out;
  for (const part of cookieHeader.split(';')) {
    const eqIdx = part.indexOf('=');
    if (eqIdx <= 0) continue;
    const key = part.slice(0, eqIdx).trim();
    const val = part.slice(eqIdx + 1).trim();
    if (key) {
      try {
        out[key] = decodeURIComponent(val);
      } catch {
        out[key] = val;
      }
    }
  }
  return out;
}

export function buildSessionCookie(token, { secure = false, maxAgeSec = 7 * 86400 } = {}) {
  const parts = [
    `gema_session=${encodeURIComponent(token)}`,
    'HttpOnly',
    'Path=/',
    'SameSite=Lax',
    `Max-Age=${Math.max(0, Math.floor(maxAgeSec))}`,
  ];
  if (secure) parts.push('Secure');
  return parts.join('; ');
}

export function buildClearSessionCookie({ secure = false } = {}) {
  const parts = ['gema_session=', 'HttpOnly', 'Path=/', 'SameSite=Lax', 'Max-Age=0'];
  if (secure) parts.push('Secure');
  return parts.join('; ');
}

async function fetchGoogleJwks(fetchImpl, forceRefresh = false, nowMs = Date.now()) {
  if (!forceRefresh && jwksCache.keys.length > 0 && nowMs - jwksCache.fetchedAt < JWKS_CACHE_TTL_MS) {
    return jwksCache.keys;
  }
  const res = await fetchImpl(GOOGLE_CERTS_URL, {
    headers: { Accept: 'application/json' },
    signal: AbortSignal.timeout(6000),
  });
  if (!res.ok) {
    throw new Error(`Gagal memuat kunci publik Google OAuth (HTTP ${res.status}).`);
  }
  const payload = await res.json();
  const keys = Array.isArray(payload?.keys) ? payload.keys : [];
  if (keys.length === 0) {
    throw new Error('Daftar JWKS Google kosong.');
  }
  jwksCache = { keys, fetchedAt: nowMs };
  return keys;
}

export async function verifyGoogleIdToken(
  idToken,
  expectedClientId,
  { fetchImpl = (...args) => globalThis.fetch(...args), nowMs = Date.now() } = {}
) {
  if (typeof idToken !== 'string' || !expectedClientId) {
    throw new Error('Token Google atau Client ID tidak tersedia.');
  }
  const segments = idToken.split('.');
  if (segments.length !== 3) {
    throw new Error('Format Google ID token tidak valid.');
  }

  const [headerB64, payloadB64, sigB64] = segments;
  const headerBytes = base64UrlToBytes(headerB64);
  const payloadBytes = base64UrlToBytes(payloadB64);
  const sigBytes = base64UrlToBytes(sigB64);
  if (!headerBytes || !payloadBytes || !sigBytes) {
    throw new Error('Komponen Google ID token rusak.');
  }

  let header;
  let payload;
  try {
    header = JSON.parse(decoder.decode(headerBytes));
    payload = JSON.parse(decoder.decode(payloadBytes));
  } catch {
    throw new Error('Payload Google ID token tidak dapat diurai.');
  }

  if (header?.alg !== 'RS256' || !header?.kid) {
    throw new Error('Algoritma atau Key ID Google token tidak didukung.');
  }
  if (payload?.iss !== 'https://accounts.google.com' && payload?.iss !== 'accounts.google.com') {
    throw new Error('Issuer token Google tidak valid.');
  }
  if (payload?.aud !== expectedClientId) {
    throw new Error('Audience Google Client ID tidak cocok.');
  }
  if (!payload?.exp || Number(payload.exp) * 1000 <= nowMs) {
    throw new Error('Sesi token Google sudah kedaluwarsa.');
  }
  if (payload?.email_verified !== true) {
    throw new Error('Alamat email Google belum terverifikasi.');
  }
  const email = normalizeEmail(payload?.email || '');
  if (!email || !payload?.sub) {
    throw new Error('Email atau subjek Google tidak valid.');
  }

  let keys = await fetchGoogleJwks(fetchImpl, false, nowMs);
  let jwk = keys.find((k) => k.kid === header.kid);
  if (!jwk) {
    keys = await fetchGoogleJwks(fetchImpl, true, nowMs);
    jwk = keys.find((k) => k.kid === header.kid);
  }
  if (!jwk) {
    throw new Error('Kunci penandatanganan Google (kid) tidak ditemukan.');
  }

  const cryptoKey = await crypto.subtle.importKey(
    'jwk',
    jwk,
    { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
    false,
    ['verify']
  );

  const signedInput = encoder.encode(`${headerB64}.${payloadB64}`);
  const ok = await crypto.subtle.verify('RSASSA-PKCS1-v1_5', cryptoKey, sigBytes, signedInput);
  if (!ok) {
    throw new Error('Verifikasi tanda tangan kriptografi Google gagal.');
  }

  const rawPicture = typeof payload.picture === 'string' && payload.picture.startsWith('https://')
    ? payload.picture
    : null;

  return {
    sub: String(payload.sub),
    email,
    name: String(payload.name || email.split('@')[0]).replace(/[<>]/g, '').slice(0, 60),
    picture: rawPicture,
  };
}

export function sanitizeSavedLocations(list) {
  if (!Array.isArray(list)) return [];
  const out = [];
  for (const item of list.slice(0, 10)) {
    if (!item || typeof item !== 'object') continue;
    const label = String(item.label || '').replace(/[<>]/g, '').trim().slice(0, 60);
    const lat = Number(item.lat);
    const lng = Number(item.lng);
    if (!label || !Number.isFinite(lat) || !Number.isFinite(lng)) continue;
    if (lat < -11.5 || lat > 6.5 || lng < 94.5 || lng > 141.5) continue;
    out.push({
      label,
      lat: Number(lat.toFixed(4)),
      lng: Number(lng.toFixed(4)),
    });
  }
  return out;
}

const UNSAFE_PROTO_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

export function sanitizeChecklist(obj) {
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return {};
  const out = {};
  for (const [k, v] of Object.entries(obj).slice(0, 20)) {
    if (!UNSAFE_PROTO_KEYS.has(k) && /^[a-z0-9_-]{1,32}$/i.test(k)) {
      out[k] = Boolean(v);
    }
  }
  return out;
}

export function isSameOriginRequest(originHeader, requestHost, secFetchSite) {
  if (secFetchSite && String(secFetchSite).toLowerCase() === 'cross-site') {
    return false;
  }
  if (!originHeader) return true;
  try {
    const parsed = new URL(String(originHeader));
    if (!requestHost) return true;
    return parsed.host.toLowerCase() === String(requestHost).toLowerCase();
  } catch {
    return false;
  }
}

export function sanitizeDisplayName(raw, fallbackEmail = '') {
  const cleaned = String(raw || '').replace(/[<>\r\n]/g, '').trim().slice(0, 60);
  if (cleaned.length >= 2) return cleaned;
  return fallbackEmail ? fallbackEmail.split('@')[0].slice(0, 40) : 'Pengguna GEMA-SIAGA';
}
