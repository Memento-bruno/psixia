import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: 'capturas',
  timeout: 60_000,
  reporter: [['list']],
  use: {
    baseURL: 'http://localhost:4291',
    locale: 'pt-BR',
    timezoneId: 'America/Sao_Paulo',
    launchOptions: { executablePath: '/opt/pw-browsers/chromium' },
  },
  webServer: {
    command:
      'PSIXIA_TESTE=1 node_modules/.bin/vite build && node_modules/.bin/vite preview --port 4291 --strictPort',
    url: 'http://localhost:4291',
    reuseExistingServer: true,
    timeout: 300_000,
  },
  projects: [
    {
      name: 'pc',
      use: {
        ...devices['Desktop Chrome'],
        viewport: { width: 1440, height: 900 },
        deviceScaleFactor: 1,
      },
    },
    { name: 'celular', use: { ...devices['Pixel 7'] } },
  ],
});
