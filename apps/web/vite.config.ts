import { execSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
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
  // E-mail das campanhas (Gmail API).
  'https://gmail.googleapis.com',
  // WhatsApp automático das campanhas (API oficial da Meta, opcional).
  'https://graph.facebook.com',
  'https://graph.microsoft.com',
  'https://login.microsoftonline.com',
  'https://*.1drv.com',
  'https://*.sharepoint.com',
  'https://*.microsoftpersonalcontent.com',
  'https://*.livefilestore.com',
];
// A IA que o Psixia baixa para os navegadores sem IA embutida (app/ia-local.ts, ADR 0021): os
// arquivos do modelo vêm do Hugging Face (que redireciona para os servidores dele em *.hf.co) e o
// programa do modelo, do GitHub. Só downloads de arquivos públicos; o texto clínico não sai.
export const CONEXOES_IA = [
  'https://huggingface.co',
  'https://*.huggingface.co',
  'https://*.hf.co',
  'https://raw.githubusercontent.com',
];
const CSP = [
  "default-src 'self'",
  "script-src 'self' 'wasm-unsafe-eval'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self'",
  `connect-src 'self' ${[...CONEXOES_NUVEM, ...CONEXOES_IA].join(' ')}`,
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

// Ícones do Psixia para instalar o app (tela inicial do celular, menu do Windows): o manifesto e
// os PNGs entram no build antes do service worker, que os guarda junto para abrir sem internet.
const ICONES = ['icone-192.png', 'icone-512.png', 'icone-maskable-512.png', 'apple-touch-icon.png'];
const icones: Plugin = {
  name: 'psieasy-icones',
  apply: 'build',
  transformIndexHtml: {
    order: 'post',
    handler: (html, ctx) =>
      ctx.path.includes('entrar')
        ? html
        : html.replace(
            '<title>',
            '<link rel="manifest" href="./manifest.webmanifest" />\n    <link rel="apple-touch-icon" href="./icones/apple-touch-icon.png" />\n    <title>',
          ),
  },
  generateBundle() {
    for (const nome of ICONES)
      this.emitFile({
        type: 'asset',
        fileName: `icones/${nome}`,
        source: readFileSync(new URL(`./src/icones/${nome}`, import.meta.url)),
      });
    const manifesto = {
      name: 'Psixia',
      short_name: 'Psixia',
      lang: 'pt-BR',
      start_url: './',
      scope: './',
      display: 'standalone',
      background_color: '#ffffff',
      theme_color: '#2549b8',
      icons: [
        { src: 'icones/icone-192.png', sizes: '192x192', type: 'image/png' },
        { src: 'icones/icone-512.png', sizes: '512x512', type: 'image/png' },
        {
          src: 'icones/icone-maskable-512.png',
          sizes: '512x512',
          type: 'image/png',
          purpose: 'maskable',
        },
      ],
    };
    this.emitFile({
      type: 'asset',
      fileName: 'manifest.webmanifest',
      source: JSON.stringify(manifesto, null, 2),
    });
  },
};

// Service worker (src/sw/sw.js) com a lista de todos os arquivos do build, para o app abrir sem
// internet. O compilador de PDF (11 MB) e a biblioteca da IA baixada (6 MB) ficam de fora da lista:
// são guardados no primeiro uso.
const serviceWorker: Plugin = {
  name: 'psieasy-sw',
  apply: 'build',
  generateBundle(_opcoes, bundle) {
    const arquivos = [
      './',
      ...Object.keys(bundle)
        .filter((f) => !f.startsWith('assets/typst_ts_web_compiler') && !f.endsWith('.map'))
        .filter((f) => {
          const item = bundle[f];
          return !(item?.type === 'chunk' && item.moduleIds.some((m) => m.includes('web-llm')));
        })
        .sort(),
    ];
    const versao = createHash('sha256').update(arquivos.join('\n')).digest('hex').slice(0, 12);
    const codigo = readFileSync(new URL('./src/sw/sw.js', import.meta.url), 'utf8')
      .replace('__VERSAO__', versao)
      .replace('__ARQUIVOS__', JSON.stringify(arquivos));
    this.emitFile({ type: 'asset', fileName: 'sw.js', source: codigo });
  },
};

// Versão que aparece em Mais › Ajuda e no texto para o suporte: o commit publicado e o dia do build.
function versaoDoApp(): string {
  let commit = process.env.WORKERS_CI_COMMIT_SHA ?? '';
  if (!commit) {
    try {
      commit = execSync('git rev-parse HEAD', { stdio: ['ignore', 'pipe', 'ignore'] }).toString();
    } catch {
      commit = 'local';
    }
  }
  return `2.0.0-beta+${commit.trim().slice(0, 7)} (${new Date().toISOString().slice(0, 10)})`;
}

export default defineConfig({
  base: './',
  define: {
    __VERSAO_APP__: JSON.stringify(versaoDoApp()),
    // Só no build dos testes de tela (playwright.config.ts): o atalho para montar um aparelho de
    // antes de 28/10, com senha, e testar a passagem para a conta.
    __TESTE__: JSON.stringify(process.env.PSIXIA_TESTE === '1'),
  },
  plugins: [react(), tailwindcss(), cspNoBuild, wasmCompactado, icones, serviceWorker],
  optimizeDeps: { exclude: ['@psieasy/sqlite3mc', '@myriaddreamin/typst-ts-web-compiler'] },
  assetsInclude: ['**/*.ttf'],
  worker: { format: 'es' },
  build: {
    rollupOptions: {
      // A página /entrar/ recebe a volta do login do Google e da Microsoft (nuvem/conta.ts).
      input: { app: 'index.html', entrar: 'entrar/index.html' },
    },
  },
  test: { include: ['src/**/*.test.ts'] },
});
