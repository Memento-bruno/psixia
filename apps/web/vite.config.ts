import { execSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { gzipSync } from 'node:zlib';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig, type Plugin } from 'vitest/config';
import conexoes from './conexoes.json' with { type: 'json' };

// Política de segurança do conteúdo: o app só carrega o que vem dele mesmo. Conexões para fora
// (conexoes.json, a MESMA lista que scripts/montar-site-provas.mjs põe no cabeçalho do site; o
// navegador aplica as duas políticas juntas, então uma lista diferente da outra bloqueia):
// - nuvem: a API do Google Drive, a do OneDrive, o login da Microsoft (troca do código pelo
//   acesso) e os endereços de download do OneDrive (sincronização, tudo já sai cifrado); a Gmail
//   API (e-mail das campanhas) e a API oficial da Meta (WhatsApp automático, opcional);
// - transcricao (06/11): os pesos do Whisper (ADR 0025), do Hugging Face (huggingface.co e os
//   servidores de arquivos dele em *.hf.co). Quem baixa é só o worker do Whisper, que tem a CSP
//   dele (scripts/montar-site-provas.mjs): a página não fala com o Hugging Face.
// Só no build, porque o servidor de desenvolvimento do Vite precisa de scripts e websocket próprios.
export const CONEXOES_NUVEM: readonly string[] = conexoes.nuvem;
// A prévia da agenda incorporada (Configurações › Agenda pública) é um quadro da própria agenda.
const FRAMES_AGENDA = CONEXOES_NUVEM.filter((c) => c.includes('agenda'));
const CSP = [
  "default-src 'self'",
  "script-src 'self' 'wasm-unsafe-eval'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self'",
  `connect-src 'self' ${CONEXOES_NUVEM.join(' ')}`,
  "worker-src 'self'",
  `frame-src ${FRAMES_AGENDA.join(' ')}`,
  "form-action 'none'",
  "base-uri 'none'",
].join('; ');

const cspNoBuild: Plugin = {
  name: 'psixia-csp',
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
  name: 'psixia-wasm-gz',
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

// O motor ONNX do Whisper (transcrição da sessão, ADR 0025) vai dentro do app, com a versão fixa da
// biblioteca: o worker o carrega daqui, nunca do CDN que a biblioteca usaria por padrão. O .wasm tem
// 27 MB (acima dos 25 MB do Cloudflare) e vai compactado, como o do Typst. Os arquivos ficam em
// assets/transcricao/, a pasta que recebe a CSP do worker (scripts/montar-site-provas.mjs).
const pastaOrt = dirname(
  createRequire(createRequire(import.meta.url).resolve('@huggingface/transformers')).resolve(
    'onnxruntime-web',
  ),
);
const versaoOrt = JSON.parse(readFileSync(join(pastaOrt, '..', 'package.json'), 'utf8')).version;
const ORT_ARQUIVOS = {
  mjs: `assets/transcricao/ort-${versaoOrt}.asyncify.mjs`,
  wasmGz: `assets/transcricao/ort-${versaoOrt}.asyncify.wasm.gz`,
};
const motorOrt: Plugin = {
  name: 'psixia-ort',
  apply: 'build',
  generateBundle() {
    this.emitFile({
      type: 'asset',
      fileName: ORT_ARQUIVOS.mjs,
      source: readFileSync(join(pastaOrt, 'ort-wasm-simd-threaded.asyncify.mjs')),
    });
    this.emitFile({
      type: 'asset',
      fileName: ORT_ARQUIVOS.wasmGz,
      source: gzipSync(readFileSync(join(pastaOrt, 'ort-wasm-simd-threaded.asyncify.wasm')), {
        level: 9,
      }),
    });
  },
};

// A biblioteca também aponta para o .wasm do motor (new URL(..., import.meta.url)), e o build do
// worker o copiaria inteiro (27 MB, acima do limite do Cloudflare). Ele nunca é pedido: o worker
// entrega o binário já descompactado (wasmBinary). Sai do build.
const semWasmOrtSolto: Plugin = {
  name: 'psixia-sem-wasm-ort-solto',
  apply: 'build',
  generateBundle(_opcoes, bundle) {
    for (const [chave, item] of Object.entries(bundle))
      if (item.type === 'asset' && /^assets\/ort-wasm-[^/]*\.wasm$/.test(item.fileName))
        delete bundle[chave];
  },
};

// Ícones do Psixia para instalar o app (tela inicial do celular, menu do Windows): o manifesto e
// os PNGs entram no build antes do service worker, que os guarda junto para abrir sem internet.
const ICONES = ['icone-192.png', 'icone-512.png', 'icone-maskable-512.png', 'apple-touch-icon.png'];
const icones: Plugin = {
  name: 'psixia-icones',
  apply: 'build',
  transformIndexHtml: {
    order: 'post',
    handler: (html, ctx) =>
      // A página do paciente (responder/) não é o app: nada de instalar o Psixia da psicóloga.
      ctx.path.includes('entrar') || ctx.path.includes('responder')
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
// internet. O compilador de PDF (11 MB) fica de fora da lista: é guardado no
// primeiro uso.
// Roda depois do plugin de HTML do Vite (`order: 'post'`): ele tira do build o arquivo de entrada
// de uma página que só importa outro (as duas páginas de entrar/ usam o mesmo src/entrar.ts, 25/11).
// Antes, esses arquivos entravam na lista, não existiam no site, e o service worker não instalava
// (o app deixava de abrir sem internet). As páginas .html ficam fora da lista, como antes.
const serviceWorker: Plugin = {
  name: 'psixia-sw',
  apply: 'build',
  generateBundle: {
    order: 'post',
    handler(_opcoes, bundle) {
      const arquivos = [
        './',
        ...Object.keys(bundle)
          .filter(
            (f) =>
              !f.startsWith('assets/typst_ts_web_compiler') &&
              !f.startsWith('assets/transcricao/') &&
              !f.endsWith('.map') &&
              !f.endsWith('.html'),
          )
          .sort(),
      ];
      const versao = createHash('sha256').update(arquivos.join('\n')).digest('hex').slice(0, 12);
      const codigo = readFileSync(new URL('./src/sw/sw.js', import.meta.url), 'utf8')
        .replace('__VERSAO__', versao)
        .replace('__ARQUIVOS__', JSON.stringify(arquivos));
      this.emitFile({ type: 'asset', fileName: 'sw.js', source: codigo });
    },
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
  return `2.0.0+${commit.trim().slice(0, 7)} (${new Date().toISOString().slice(0, 10)})`;
}

export default defineConfig({
  base: './',
  define: {
    __VERSAO_APP__: JSON.stringify(versaoDoApp()),
    // Só no build dos testes de tela (playwright.config.ts): o atalho para montar um aparelho de
    // antes de 28/10, com senha, e testar a passagem para a conta.
    __TESTE__: JSON.stringify(process.env.PSIXIA_TESTE === '1'),
    // Onde está o motor do Whisper no build (no servidor de desenvolvimento, não há).
    __ORT_ARQUIVOS__: process.argv.includes('build') ? JSON.stringify(ORT_ARQUIVOS) : 'null',
  },
  plugins: [
    react(),
    tailwindcss(),
    cspNoBuild,
    wasmCompactado,
    motorOrt,
    semWasmOrtSolto,
    icones,
    serviceWorker,
  ],
  optimizeDeps: { exclude: ['@psixia/sqlite3mc', '@myriaddreamin/typst-ts-web-compiler'] },
  assetsInclude: ['**/*.ttf'],
  worker: {
    format: 'es',
    plugins: () => [semWasmOrtSolto],
    // O worker do Whisper (e o que ele carrega) em assets/transcricao/: a pasta com a CSP dele.
    rollupOptions: {
      output: {
        entryFileNames: (c) =>
          c.name.includes('whisper')
            ? 'assets/transcricao/[name]-[hash].js'
            : 'assets/[name]-[hash].js',
        chunkFileNames: 'assets/transcricao/[name]-[hash].js',
      },
    },
  },
  build: {
    rollupOptions: {
      // A página /entrar/ recebe a volta do login do Google e da Microsoft (nuvem/conta.ts).
      // A página /responder/ é a do paciente (envelope cifrado, ADR 0026).
      input: {
        app: 'index.html',
        entrar: 'entrar/index.html',
        // A volta do login da Microsoft pela ponte (26/11): cadastrada no Entra como celular e
        // computador, para a renovação durar (ver nuvem/conta.ts).
        entrarMicrosoft: 'entrar/microsoft/index.html',
        responder: 'responder/index.html',
      },
    },
  },
  test: { include: ['src/**/*.test.ts'] },
});
