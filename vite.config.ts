import { resolve } from 'node:path'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { quickViewPrerender } from './scripts/quickViewPrerender.ts'

// The site is served from the root of https://jerryliuchu.github.io/ (a GitHub Pages user site).
export default defineConfig({
  base: '/',
  plugins: [react(), tailwindcss(), quickViewPrerender()],
  build: {
    // .github/workflows/deploy.yml publishes dist/public.
    outDir: 'dist/public',
    target: 'es2022',
    // three.js alone is about 700 KB before compression; the lab chunk is lazy-loaded, so this only quiets the warning.
    chunkSizeWarningLimit: 1600,
    rolldownOptions: {
      input: {
        main: resolve(import.meta.dirname, 'index.html'),
        quick: resolve(import.meta.dirname, 'quick/index.html'),
        // GitHub Pages serves dist/public/404.html for unknown paths; built here so it shares the theme and styles.
        notFound: resolve(import.meta.dirname, '404.html'),
      },
    },
  },
})
