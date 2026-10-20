import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: 'tests',
  timeout: 120_000,
  reporter: [['list']],
  use: { baseURL: 'http://localhost:4174' },
  webServer: {
    command:
      'node_modules/.bin/vite build && node_modules/.bin/vite preview --port 4174 --strictPort',
    url: 'http://localhost:4174',
    reuseExistingServer: false,
  },
  projects: [
    { name: 'desktop-chromium', use: { ...devices['Desktop Chrome'] } },
    { name: 'celular-chromium', use: { ...devices['Pixel 7'] } },
  ],
});
