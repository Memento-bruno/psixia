import { defineConfig } from 'vite';

export default defineConfig({
  base: './',
  optimizeDeps: { exclude: ['@myriaddreamin/typst-ts-web-compiler'] },
  assetsInclude: ['**/*.ttf'],
});
