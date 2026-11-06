import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: 'tests',
  timeout: 60_000,
  reporter: [['list']],
  // Como nos aparelhos da clínica: datas e horas no formato brasileiro.
  use: {
    baseURL: 'http://localhost:4177',
    locale: 'pt-BR',
    timezoneId: 'America/Sao_Paulo',
    launchOptions: { executablePath: '/opt/pw-browsers/chromium' },
  },
  webServer: {
    command:
      'PSIXIA_TESTE=1 node_modules/.bin/vite build && node_modules/.bin/vite preview --port 4177 --strictPort',
    url: 'http://localhost:4177',
    reuseExistingServer: false,
  },
  projects: [
    { name: 'desktop-chromium', use: { ...devices['Desktop Chrome'] } },
    { name: 'celular-chromium', use: { ...devices['Pixel 7'] } },
  ],
});
