import { defineConfig } from 'vite';

export default defineConfig({
  // Relative asset paths so the bundle also works from a GitHub Pages
  // project URL such as https://<user>.github.io/<repo>/.
  base: './',
  root: '.',
  css: {
    postcss: {}
  },
  build: {
    outDir: 'dist',
  },
});
