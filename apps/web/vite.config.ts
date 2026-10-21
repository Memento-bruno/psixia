import { gzipSync } from 'node:zlib';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig, type Plugin } from 'vitest/config';

// Política de segurança do conteúdo: o app só carrega o que vem dele mesmo. Conexões para fora, só
// as da sincronização (Fase 3): a API do Google Drive, a do OneDrive, o login da Microsoft (troca do
// código pelo acesso) e os endereços de download do OneDrive. Tudo o que vai por elas já sai cifrado.
// Só no build, porque o servidor de desenvolvimento do Vite precisa de scripts e websocket próprios.
export const CONEXOES_NUVEM = [
  'https://www.googleapis.com',
  'https://graph.microsoft.com',
  'https://login.microsoftonline.com',
  'https://*.1drv.com',
  'https://*.sharepoint.com',
  'https://*.microsoftpersonalcontent.com',
  'https://*.livefilestore.com',
];
const CSP = [
  "default-src 'self'",
  "script-src 'self' 'wasm-unsafe-eval'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self'",
  `connect-src 'self' ${CONEXOES_NUVEM.join(' ')}`,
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
  build: {
    rollupOptions: {
      // A página /entrar/ recebe a volta do login do Google e da Microsoft (nuvem/conta.ts).
      // /mestra/ é a ferramenta do suporte para a chave mestra (src/mestra/), sem nada do app.
      input: { app: 'index.html', entrar: 'entrar/index.html', mestra: 'mestra/index.html' },
    },
  },
  test: { include: ['src/**/*.test.ts'] },
});
