import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: 'tests-site',
  timeout: 120_000,
  reporter: [['list']],
  use: { baseURL: 'http://localhost:4180', ...devices['Pixel 7'] },
  webServer: { command: 'node scripts/servir-site.mjs 4180', url: 'http://localhost:4180' },
});
