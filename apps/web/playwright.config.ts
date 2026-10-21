import { defineConfig, devices } from '@playwright/test';
import { PUBLICA_TESTE } from './tests/mestra-apoio';

export default defineConfig({
  testDir: 'tests',
  timeout: 60_000,
  reporter: [['list']],
  // Como nos aparelhos da clínica: datas e horas no formato brasileiro.
  use: { baseURL: 'http://localhost:4177', locale: 'pt-BR', timezoneId: 'America/Sao_Paulo' },
  webServer: {
    // Modo e2e: só muda a chave mestra, que nos testes é uma inventada (src/chave-mestra.ts).
    command:
      'node_modules/.bin/vite build --mode e2e && node_modules/.bin/vite preview --port 4177 --strictPort',
    env: { VITE_CHAVE_MESTRA_TESTE: PUBLICA_TESTE },
    url: 'http://localhost:4177',
    reuseExistingServer: false,
  },
  projects: [
    { name: 'desktop-chromium', use: { ...devices['Desktop Chrome'] } },
    { name: 'celular-chromium', use: { ...devices['Pixel 7'] } },
  ],
});
