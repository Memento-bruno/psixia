import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig, type Plugin } from 'vitest/config';

// Política de segurança do conteúdo: o app só carrega o que vem dele mesmo e não manda nada para
// fora. A sincronização (Fase 3) vai abrir só os endereços do Google e da Microsoft. Só no build,
// porque o servidor de desenvolvimento do Vite precisa de scripts e websocket próprios.
const CSP = [
  "default-src 'self'",
  "script-src 'self' 'wasm-unsafe-eval'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self'",
  "connect-src 'self'",
  "worker-src 'self'",
  "form-action 'none'",
  "base-uri 'none'",
].join('; ');

const cspNoBuild: Plugin = {
  name: 'psieasy-csp',
  apply: 'build',
  transformIndexHtml: (html) =>
    html.replace(
      '<meta charset="UTF-8" />',
      `<meta charset="UTF-8" />\n    <meta http-equiv="Content-Security-Policy" content="${CSP}" />`,
    ),
};

export default defineConfig({
  base: './',
  plugins: [react(), tailwindcss(), cspNoBuild],
  optimizeDeps: { exclude: ['@psieasy/sqlite3mc'] },
  worker: { format: 'es' },
  test: { include: ['src/**/*.test.ts'] },
});
