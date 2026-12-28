import { defineConfig, externalizeDepsPlugin } from 'electron-vite';
import react from '@vitejs/plugin-react';
import { resolve, dirname } from 'path';
import { fileURLToPath } from 'url';
import { buildInfoPlugin } from './scripts/vite-plugins/buildInfo.ts';
import { geojsonPlugin } from './scripts/vite-plugins/geojson.ts';

const __dirname = dirname(fileURLToPath(import.meta.url));

export default defineConfig({
  main: {
    plugins: [externalizeDepsPlugin()],
    build: {
      outDir: 'dist/main',
      rollupOptions: {
        input: {
          main: resolve(__dirname, 'src/main/main.ts'),
        },
      },
    },
    resolve: {
      alias: {
        '@': resolve(__dirname, './src'),
        '@shared': resolve(__dirname, './src/shared'),
        '@server': resolve(__dirname, './src/server'),
      },
    },
  },
  preload: {
    plugins: [externalizeDepsPlugin()],
    build: {
      outDir: 'dist/preload',
      rollupOptions: {
        input: {
          index: resolve(__dirname, 'src/main/preload.ts'),
        },
        // Sandboxed renderers can only load a CommonJS preload (package.json is "type": "module",
        // so electron-vite would otherwise emit an ESM index.mjs that Electron cannot load).
        output: {
          format: 'cjs',
          entryFileNames: '[name].cjs',
        },
      },
    },
  },
  renderer: {
    root: '.',
    // Packaged Electron loads index.html via the `file://` protocol (BrowserWindow.loadFile),
    // where absolute asset paths (the Vite default `base: '/'`) resolve against the filesystem
    // root instead of the app directory and 404. Relative paths fix asset loading in production.
    base: './',
    plugins: [react(), geojsonPlugin(), buildInfoPlugin()],
    build: {
      outDir: 'dist/renderer',
      emptyOutDir: true,
      rollupOptions: {
        input: {
          main: resolve(__dirname, 'index.html'),
        },
      },
    },
    resolve: {
      alias: {
        '@': resolve(__dirname, './src'),
        '@shared': resolve(__dirname, './src/shared'),
        '@renderer': resolve(__dirname, './src/renderer'),
      },
    },
    server: {
      port: 5173,
      strictPort: true,
    },
  },
});
