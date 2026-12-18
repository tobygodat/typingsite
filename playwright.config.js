import { defineConfig, devices } from '@playwright/test';
import os from 'node:os';
import { ciWorkers, workersFor } from './scripts/e2e-workers.mjs';

// Browser verification for the shipped build. The app is served on 127.0.0.1 (not localhost), so
// generated runs never land in a real localhost profile, and Supabase is always faked (e2e/fake-supabase.js).
// CHROMIUM points at a system browser, as in scripts/measure-latency.mjs; otherwise run
// `bunx playwright install chromium` once.
// Chromium runs by default. E2E_BROWSERS picks engines (comma-separated, or `all`), so a plain
// `bunx playwright test` stays Chromium-only; Firefox and WebKit need `bunx playwright install firefox webkit`.
const port = Number(process.env.E2E_PORT || 4173);

// WebKit runs slowest, so it goes first and holds at most a third of the cores (the per-project cap below).
const engines = {
  webkit: devices['Desktop Safari'],
  chromium: {
    ...devices['Desktop Chrome'],
    // The full build, not the headless shell, which rounds text runs to whole pixels and so lays out
    // a few pixels wider than a real browser.
    channel: 'chromium',
    launchOptions: process.env.CHROMIUM ? { executablePath: process.env.CHROMIUM } : {},
  },
  firefox: devices['Desktop Firefox'],
};

const wanted = (process.env.E2E_BROWSERS || 'chromium').split(',').map((name) => name.trim());
const names = wanted.includes('all') ? Object.keys(engines) : wanted;
const unknown = names.filter((name) => !engines[name]);

if (unknown.length) throw new Error(`E2E_BROWSERS: unknown engine ${unknown.join(', ')} (chromium, firefox, webkit or all)`);

export default defineConfig({
  testDir: 'e2e',
  fullyParallel: true,
  // Dedicated CI Chromium runners use every core; Firefox, WebKit, and shared dev machines keep the polite idle-core cap (scripts/e2e-workers.mjs). `--workers` still overrides it.
  workers: process.env.CI && names.length === 1 && names[0] === 'chromium'
    ? ciWorkers(os.availableParallelism())
    : workersFor(os.availableParallelism(), os.loadavg()[0]),
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  // CI also writes each job's results, with per-test durations, for scripts/e2e-shards.mjs --refresh.
  reporter: process.env.CI ? [['github'], ['json', { outputFile: 'e2e-timings/results.json' }]] : 'list',
  use: {
    baseURL: `http://127.0.0.1:${port}`,
    trace: process.env.CI ? 'on-first-retry' : 'off',
    // The offline shell (sw.js) stays out of the way of the page.route fakes; e2e/pwa-offline.spec.js allows it.
    serviceWorkers: 'block',
  },
  projects: names.map((name) => ({
    name,
    ...(name !== 'chromium' && process.env.E2E_FULL !== '1' && { grep: /@compat/ }),
    ...(name === 'webkit' && names.length > 1 && { workers: '33%' }),
    use: { ...engines[name], viewport: { width: 1280, height: 800 } },
  })),
  webServer: {
    // Compiles dist/ first (no typecheck: lint and the unit job cover it). CI's e2e jobs set E2E_PREBUILT=1
    // to serve the dist/ the build job built in the same run, the one the unit tests read; server.mjs exits
    // if it is missing.
    command: process.env.E2E_PREBUILT === '1' ? 'node server.mjs' : 'bun run build:dist && node server.mjs',
    env: { PORT: String(port) },
    url: `http://127.0.0.1:${port}/`,
    reuseExistingServer: !process.env.CI,
  },
});
