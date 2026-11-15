// A área do paciente (ADR 0029): src/paciente vira publico/_/paciente.js e paciente.css no Worker
// da agenda (servidor/agenda/entrada.ts importa os dois como texto). `pnpm build:agenda`.
import { fileURLToPath } from 'node:url';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
  logLevel: 'warn',
  plugins: [react(), tailwindcss()],
  // Biblioteca não troca isto sozinha: sem isso, o React de desenvolvimento entraria no pacote.
  define: { 'process.env.NODE_ENV': JSON.stringify('production') },
  build: {
    outDir: fileURLToPath(new URL('../../servidor/agenda/publico/_', import.meta.url)),
    emptyOutDir: false,
    target: 'es2022',
    minify: true,
    // Fonte e ícones vão dentro do CSS (a página só fala com a própria origem).
    assetsInlineLimit: 100_000_000,
    lib: {
      entry: fileURLToPath(new URL('./src/paciente/main.tsx', import.meta.url)),
      formats: ['es'],
      fileName: () => 'paciente.js',
      cssFileName: 'paciente',
    },
  },
});
