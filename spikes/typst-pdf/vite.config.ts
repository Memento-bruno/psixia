import { gzipSync } from 'node:zlib';
import { defineConfig, type Plugin } from 'vite';

// O compilador do Typst tem ~28 MB e o Cloudflare Pages não aceita arquivos acima de 25 MB.
// No build, o .wasm é trocado por um .wasm.gz (~11 MB), que a página descompacta no navegador.
function wasmCompactado(): Plugin {
  return {
    name: 'psieasy-wasm-gz',
    apply: 'build',
    generateBundle(_opcoes, bundle) {
      for (const [chave, item] of Object.entries(bundle)) {
        if (item.type !== 'asset' || !item.fileName.endsWith('.wasm')) continue;
        this.emitFile({
          type: 'asset',
          fileName: `${item.fileName}.gz`,
          source: gzipSync(item.source, { level: 9 }),
        });
        delete bundle[chave];
      }
    },
  };
}

export default defineConfig({
  base: './',
  optimizeDeps: { exclude: ['@myriaddreamin/typst-ts-web-compiler'] },
  assetsInclude: ['**/*.ttf'],
  plugins: [wasmCompactado()],
});
