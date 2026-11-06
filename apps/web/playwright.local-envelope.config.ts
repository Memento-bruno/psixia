import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: 'tests',
  timeout: 60_000,
  reporter: [['list']],
  // Como nos aparelhos da clínica: datas e horas no formato brasileiro.
  use: {
    launchOptions: { executablePath: '/opt/pw-browsers/chromium' },
    baseURL: 'http://localhost:47613',
    locale: 'pt-BR',
    timezoneId: 'America/Sao_Paulo',
  },
  webServer: {
    command:
      'PSIXIA_TESTE=1 node_modules/.bin/vite build && node_modules/.bin/vite preview --port 47613 --strictPort',
    url: 'http://localhost:47613',
    reuseExistingServer: false,
    timeout: 400_000,
  },
  projects: [
    { name: 'desktop-chromium', use: { ...devices['Desktop Chrome'] } },
    { name: 'celular-chromium', use: { ...devices['Pixel 7'] } },
  ],
});
