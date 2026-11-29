import { defineConfig, devices } from '@playwright/test';

/**
 * E2E (design.md §11.4): Supabase local + API (wrangler dev :8787) + web (vite preview :4173).
 * Requiere `npx supabase start`. Las pruebas comparten la base de datos: se ejecutan en serie.
 */
export default defineConfig({
  testDir: './e2e',
  globalSetup: './e2e/global-setup.ts',
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 60_000,
  expect: { timeout: 10_000 },
  reporter: [['list']],
  use: {
    baseURL: 'http://localhost:4173',
    locale: 'es-CO',
    timezoneId: 'America/Bogota',
    trace: 'retain-on-failure',
  },
  projects: [
    { name: 'movil', use: { ...devices['Pixel 7'] } },
    { name: 'escritorio', use: { ...devices['Desktop Chrome'] } },
  ],
  webServer: [
    {
      command: 'node scripts/preparar-local.mjs && npm run dev -w api',
      url: 'http://localhost:8787/v1/salud',
      reuseExistingServer: true,
      timeout: 120_000,
      env: { WRANGLER_SEND_METRICS: 'false' },
    },
    {
      command: 'npm run build -w web && npm run preview -w web',
      url: 'http://localhost:4173',
      reuseExistingServer: true,
      timeout: 180_000,
      env: { VITE_API_URL: 'http://localhost:8787/v1' },
    },
  ],
});
