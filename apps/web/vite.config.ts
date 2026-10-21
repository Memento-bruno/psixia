import { gzipSync } from 'node:zlib';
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

// O compilador do Typst (PDFs) tem ~28 MB e o Cloudflare não aceita arquivos acima de 25 MB.
// No build, o .wasm vira .wasm.gz (~11 MB), que o app descompacta no navegador (documentos/pdf.ts).
const wasmCompactado: Plugin = {
  name: 'psieasy-wasm-gz',
  apply: 'build',
  generateBundle(_opcoes, bundle) {
    for (const [chave, item] of Object.entries(bundle)) {
      if (item.type !== 'asset' || !item.fileName.startsWith('assets/typst_ts_web_compiler'))
        continue;
      this.emitFile({
        type: 'asset',
        fileName: `${item.fileName}.gz`,
        source: gzipSync(item.source, { level: 9 }),
      });
      delete bundle[chave];
    }
  },
};

export default defineConfig({
  base: './',
  plugins: [react(), tailwindcss(), cspNoBuild, wasmCompactado],
  optimizeDeps: { exclude: ['@psieasy/sqlite3mc', '@myriaddreamin/typst-ts-web-compiler'] },
  assetsInclude: ['**/*.ttf'],
  worker: { format: 'es' },
  test: { include: ['src/**/*.test.ts'] },
});
