import { cp, mkdir, rm, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';

const rootDir = process.cwd();
const workerBundleSrc = resolve(rootDir, 'dist', 'worker.js');
const assetsSrcDir = resolve(rootDir, 'dist', 'public');
const outputRoot = resolve(rootDir, '.cloudflare', 'output', 'v1');
const defaultWorkerDir = resolve(outputRoot, 'workers', 'default');

if (!existsSync(workerBundleSrc) || !existsSync(assetsSrcDir)) {
  console.error('Missing dist/worker.js or dist/public. Run "npm run build && npm run build:worker" first.');
  process.exit(1);
}

await rm(outputRoot, { recursive: true, force: true });
await mkdir(resolve(defaultWorkerDir, 'bundle'), { recursive: true });

const kvNamespaceId = process.env.CLOUDFLARE_KV_ID || '116a1a96508949938ba23eb0980e9ad6';
const accountId = (process.env.CLOUDFLARE_ACCOUNT_ID || '').trim();
const googleClientId = (process.env.GOOGLE_CLIENT_ID || '').trim();

const rootConfig = {
  buildContext: {
    isPreview: false,
  },
  ...(accountId ? { settings: { accountId } } : {}),
};

const workerConfig = {
  name: 'gema-siaga',
  compatibilityDate: '2026-12-13',
  compatibilityFlags: ['nodejs_compat'],
  workersDev: true,
  assets: {
    notFoundHandling: 'single-page-application',
    runWorkerFirst: true,
  },
  env: {
    ASSETS: { type: 'assets' },
    MAGMA_KV: { type: 'kv', id: kvNamespaceId },
    AI: { type: 'ai' },
    DATA_MODE: { type: 'text', value: 'auto' },
    OSRM_BASE_URL: { type: 'text', value: 'https://router.project-osrm.org' },
    GOOGLE_CLIENT_ID: { type: 'text', value: googleClientId },
    MAGMA_APP_ID: { type: 'secret' },
    MAGMA_SECRET_KEY: { type: 'secret' },
    SESSION_SECRET: { type: 'secret' },
    OPENROUTER_API_KEY: { type: 'secret' },
  },
  observability: {
    enabled: true,
    headSamplingRate: 1,
    logs: {
      enabled: true,
      invocationLogs: true,
      persist: true,
    },
    traces: {
      enabled: true,
      headSamplingRate: 1,
      persist: true,
    },
  },
  manifest: {
    type: 'complete',
    mainModule: 'index.js',
    modules: {
      'index.js': { type: 'esm' },
    },
  },
};

await writeFile(resolve(outputRoot, 'config.json'), JSON.stringify(rootConfig, null, 2));
await writeFile(resolve(defaultWorkerDir, 'worker.config.json'), JSON.stringify(workerConfig, null, 2));
await cp(workerBundleSrc, resolve(defaultWorkerDir, 'bundle', 'index.js'));
await cp(assetsSrcDir, resolve(defaultWorkerDir, 'assets'), { recursive: true });

console.log('Built Cloudflare Build Output v1 at .cloudflare/output/v1');
