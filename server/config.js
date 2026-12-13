import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { sanitizeCredentialValue } from './constants.js';

export * from './constants.js';

/**
 * Load a .env file into an env map without overwriting existing process.env keys.
 */
export function loadDotEnv(rootDir = process.cwd(), targetEnv = process.env) {
  try {
    const envPath = resolve(rootDir, '.env');
    const raw = readFileSync(envPath, 'utf8').replace(/^\uFEFF/, '');
    for (const line of raw.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('#')) continue;
      const match = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$/);
      if (match && !Object.hasOwn(targetEnv, match[1])) {
        targetEnv[match[1]] = sanitizeCredentialValue(match[2]);
      }
    }
  } catch {
    // .env is optional; environment variables may be supplied directly by the host.
  }
}

export function getRuntimeConfig(env = process.env, rootDir = process.cwd()) {
  const modeRaw = sanitizeCredentialValue(env.DATA_MODE || 'auto').toLowerCase();
  const dataMode = modeRaw === 'live' || modeRaw === 'demo' ? modeRaw : 'auto';
  const port = Number(env.PORT || 3000);
  const cacheDirRaw = sanitizeCredentialValue(env.CACHE_DIR || '.cache');
  const cacheDir = resolve(rootDir, cacheDirRaw || '.cache');

  return {
    rootDir,
    port: Number.isFinite(port) && port > 0 ? port : 3000,
    dataMode,
    cacheDir,
    appId: sanitizeCredentialValue(env.MAGMA_APP_ID || ''),
    secretKey: sanitizeCredentialValue(env.MAGMA_SECRET_KEY || ''),
    preseededToken: sanitizeCredentialValue(env.MAGMA_ACCESS_TOKEN || ''),
    preseededExpiresAt: sanitizeCredentialValue(env.MAGMA_TOKEN_EXPIRES_AT || ''),
    googleClientId: sanitizeCredentialValue(env.GOOGLE_CLIENT_ID || ''),
    sessionSecret: sanitizeCredentialValue(env.SESSION_SECRET || ''),
    requestTimeoutMs: Number(env.MAGMA_TIMEOUT_MS || 6500),
    osrmBaseUrl: sanitizeCredentialValue(env.OSRM_BASE_URL || 'https://router.project-osrm.org'),
  };
}
