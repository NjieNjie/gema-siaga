import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { MAGMA_ORIGIN, getRuntimeConfig, loadDotEnv } from '../server/config.js';
import { MagmaGateway } from '../server/magmaClient.js';

const rootDir = process.cwd();
loadDotEnv(rootDir);
const config = getRuntimeConfig(process.env, rootDir);
const args = new Set(process.argv.slice(2));
const allowLogin = args.has('--login');

console.log('=== GEMA-SIAGA MAGMA API DIAGNOSTIC ===');
console.log(`DATA_MODE        : ${config.dataMode}`);
console.log(`APP_ID           : ${config.appId ? `${config.appId.slice(0, 8)}...` : '(kosong)'}`);
console.log(`SECRET_KEY       : ${config.secretKey ? `[terisi, ${config.secretKey.length} karakter]` : '(kosong)'}`);
console.log(`WHITESPACE_CLEAN : ${config.appId === config.appId.trim() && config.secretKey === config.secretKey.trim()}`);

const gateway = new MagmaGateway(config);
await gateway.init();
const status = gateway.getGatewayStatus();
console.log(`TOKEN_CACHED     : ${status.tokenCached}${status.tokenExpiresAt ? ` (exp ${status.tokenExpiresAt})` : ''}`);
console.log(`LOGIN_COOLDOWN   : ${status.loginCooldownRemainingSec}s tersisa`);
console.log(`RETRY_AFTER      : ${status.retryAfterRemainingSec}s tersisa`);

try {
  const ipRes = await fetch('https://ifconfig.me/ip', { signal: AbortSignal.timeout(4000) });
  if (ipRes.ok) {
    console.log(`PUBLIC_IP        : ${(await ipRes.text()).trim()}`);
  }
} catch {
  console.log('PUBLIC_IP        : tidak dapat dicek');
}

console.log(`Checking connectivity to ${MAGMA_ORIGIN}/api/public/geohazard/map-layer/layers ...`);
try {
  const probe = await fetch(`${MAGMA_ORIGIN}/api/public/geohazard/map-layer/layers`, {
    signal: AbortSignal.timeout(6000),
  });
  console.log(`UPSTREAM_HTTP    : ${probe.status}`);
  if (allowLogin) {
    if (status.tokenCached) {
      console.log('Token sudah tersimpan di cache; tidak perlu memanggil endpoint login.');
    } else if (status.loginCooldownRemainingSec > 0) {
      console.log(`Cooldown login 1 jam masih aktif (${status.loginCooldownRemainingSec}s). Login dilewati.`);
    } else {
      await gateway.getAccessToken(false);
      console.log('LOGIN_STATUS     : Berhasil memperoleh dan menyimpan bearer token di .cache/magma-token.json');
    }
  }
} catch (err) {
  console.log(`UPSTREAM_ERROR   : ${err?.code || err?.name || err.message}`);
  console.log('CATATAN          : Jika timeout, jaringan WiFi/ISP saat ini kemungkinan memblokir/tidak merutekan ke vsi.esdm.go.id.');
  console.log('                   Coba ganti ke hotspot seluler atau jalankan di server cloud HTTPS (Render/Railway/VPS).');
}

try {
  const stateRaw = await readFile(resolve(config.cacheDir, 'magma-state.json'), 'utf8');
  const parsed = JSON.parse(stateRaw);
  if (parsed.lastWafSupportId) {
    console.log(`LAST_WAF_ID      : ${parsed.lastWafSupportId}`);
  }
} catch {
  // No prior state file.
}
