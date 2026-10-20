import { defineConfig } from 'vite';

// O SQLite em WebAssembly carrega o próprio .wasm; o pré-empacotamento do Vite atrapalha esse carregamento.
// Os cabeçalhos COOP/COEP não são exigidos pelo VFS "opfs-sahpool" usado aqui, mas ficam ligados para
// que a mesma página sirva de base caso a prova precise testar o VFS "opfs" (que exige SharedArrayBuffer).
const crossOriginIsolation = {
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Cross-Origin-Embedder-Policy': 'require-corp',
};

export default defineConfig({
  base: './',
  optimizeDeps: { exclude: ['@aztec/sqlite3mc-wasm'] },
  worker: { format: 'es' },
  server: { headers: crossOriginIsolation },
  preview: { headers: crossOriginIsolation },
});
