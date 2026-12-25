import { resolve } from 'node:path';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'electron-vite';

const alias = { '@core': resolve('src/core'), '@shared': resolve('src/shared'), '@updater': resolve('vendor/updater'), '@legal': resolve('build/legal/legal.json') };

export default defineConfig({
  main: { resolve: { alias }, build: { rollupOptions: { input: 'src/main/index.ts' } } },
  // The preload runs in a sandbox, which only accepts CommonJS.
  preload: {
    resolve: { alias },
    build: { rollupOptions: { input: 'src/preload/index.ts', output: { format: 'cjs', entryFileNames: 'index.cjs' } } },
  },
  renderer: {
    root: 'src/renderer',
    resolve: { alias },
    plugins: [react()],
    build: { assetsInlineLimit: 0, rollupOptions: { input: { index: 'src/renderer/index.html', bar: 'src/renderer/bar.html' } } },
  },
});
