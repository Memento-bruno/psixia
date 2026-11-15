// A ficha da página pública da agenda (servidor/agenda/cliente/ficha.ts) vira um arquivo estático,
// publico/_/ficha.js, servido pelo Cloudflare sem acordar o Worker. `pnpm build:agenda`.
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';

export default defineConfig({
  logLevel: 'warn',
  build: {
    outDir: fileURLToPath(new URL('../../servidor/agenda/publico/_', import.meta.url)),
    emptyOutDir: false,
    target: 'es2022',
    minify: true,
    lib: {
      entry: fileURLToPath(new URL('../../servidor/agenda/cliente/ficha.ts', import.meta.url)),
      formats: ['es'],
      fileName: () => 'ficha.js',
    },
  },
});
