import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: 'capturas',
  testMatch: 'layouts.spec.ts',
  timeout: 60_000,
  reporter: [['list']],
  use: {
    baseURL: 'http://localhost:4178',
    locale: 'pt-BR',
    colorScheme: process.env.ESCURO ? 'dark' : 'light',
    timezoneId: 'America/Sao_Paulo',
    launchOptions: { executablePath: '/opt/pw-browsers/chromium' },
  },
  webServer: {
    command:
      'PSIXIA_TESTE=1 node_modules/.bin/vite build && node_modules/.bin/vite preview --port 4178 --strictPort',
    url: 'http://localhost:4178',
    reuseExistingServer: true,
  },
  projects: [
    {
      name: 'pc-1366',
      use: {
        ...devices['Desktop Chrome'],
        viewport: { width: 1366, height: 768 },
        deviceScaleFactor: 1,
      },
    },
    {
      name: 'pc-1920',
      use: {
        ...devices['Desktop Chrome'],
        viewport: { width: 1920, height: 1080 },
        deviceScaleFactor: 1,
      },
    },
    {
      name: 'celular',
      use: {
        ...devices['Desktop Chrome'],
        viewport: { width: 412, height: 915 },
        deviceScaleFactor: 1,
        isMobile: true,
        hasTouch: true,
      },
    },
  ],
});
