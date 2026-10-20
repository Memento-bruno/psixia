import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: 'tests',
  testMatch: '**/*.spec.ts',
  timeout: 120_000,
  reporter: [['list']],
  use: { baseURL: 'http://localhost:4176' },
  webServer: {
    command:
      'node_modules/.bin/vite build && node_modules/.bin/vite preview --port 4176 --strictPort',
    url: 'http://localhost:4176',
    reuseExistingServer: false,
  },
  projects: [
    { name: 'desktop-chromium', use: { ...devices['Desktop Chrome'] } },
    { name: 'celular-chromium', use: { ...devices['Pixel 7'] } },
  ],
});
