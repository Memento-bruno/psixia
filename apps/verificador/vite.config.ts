import { defineConfig, type Plugin } from 'vite';

// Política de segurança do conteúdo: a página só carrega o que vem dela mesma e não consegue
// mandar nada para fora (connect-src 'self' serve só para buscar o próprio .wasm). Só no build,
// porque o servidor de desenvolvimento do Vite precisa de scripts e websocket próprios.
const CSP = [
  "default-src 'self'",
  "script-src 'self' 'wasm-unsafe-eval'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data:",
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
  plugins: [cspNoBuild],
  optimizeDeps: { exclude: ['@aztec/sqlite3mc-wasm'] },
  worker: { format: 'es' },
});
