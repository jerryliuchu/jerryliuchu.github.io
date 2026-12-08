import { resolve } from 'node:path'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig, type Plugin } from 'vite'
import { pageSecurity } from './scripts/pageSecurity.ts'
import { withoutPlaceholderNotes } from './scripts/placeholderNotes.mjs'
import { quickViewPrerender } from './scripts/quickViewPrerender.ts'

const CONTENT_FILE = /\/src\/content\/[^/]+\.ts$/

/** Production builds blank the notes on what each placeholder is waiting on; `npm run content:todo` reads the source. */
function stripPlaceholderNotes(): Plugin {
  return {
    name: 'strip-placeholder-notes',
    apply: 'build',
    // Before TypeScript is compiled, so the calls are matched exactly as written (and as content:todo reads them).
    enforce: 'pre',
    transform(code, id) {
      return CONTENT_FILE.test(id) ? withoutPlaceholderNotes(code) : null
    },
  }
}

// The site is served from the root of https://jerryliuchu.github.io/ (a GitHub Pages user site).
export default defineConfig({
  base: '/',
  plugins: [stripPlaceholderNotes(), react(), tailwindcss(), quickViewPrerender(), pageSecurity()],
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
