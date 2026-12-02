import { resolve } from 'node:path'
import react from '@vitejs/plugin-react'
import { runnerImport, type HtmlTagDescriptor, type Plugin, type ViteDevServer } from 'vite'
import { THEME_BOOT_SCRIPT } from '../src/theme/theme.ts'

/**
 * Replaces `<!--quick-view:page-->` and `<!--quick-view:fallback-->` in an HTML entry with the Quick view rendered to
 * static markup from the content files. The dev server renders it on each request (so content edits show on
 * reload); a build renders it once. Every page also gets the theme boot script in its <head>, so a visitor who chose
 * dark mode never sees a flash of the light page.
 */
const MARKER = /<!--\s*quick-view:(page|fallback)\s*-->/g
const RENDER_MODULE_PATH = 'src/quick/renderQuickView.tsx'

interface RenderModule {
  renderQuickView(mode: 'page' | 'fallback'): string
}

export function quickViewPrerender(): Plugin {
  let root = process.cwd()
  let devServer: ViteDevServer | undefined
  let buildModule: Promise<RenderModule> | undefined

  return {
    name: 'quick-view-prerender',
    configResolved(config) {
      root = config.root
    },
    configureServer(server) {
      devServer = server
    },
    transformIndexHtml: {
      order: 'pre',
      async handler(html, context) {
        const themeBoot: HtmlTagDescriptor = { tag: 'script', children: THEME_BOOT_SCRIPT, injectTo: 'head' }
        if (!html.includes('quick-view:')) {
          return { html, tags: [themeBoot] }
        }
        const renderModule =
          devServer !== undefined
            ? ((await devServer.ssrLoadModule(`/${RENDER_MODULE_PATH}`)) as RenderModule)
            : await (buildModule ??= loadForBuild(root))
        let replaced = 0
        const result = html.replace(MARKER, (_match, mode: 'page' | 'fallback') => {
          replaced += 1
          return renderModule.renderQuickView(mode)
        })
        console.info(`[quick-view-prerender] ${context.path}: rendered ${replaced} Quick view block(s)`)
        return { html: result, tags: [themeBoot] }
      },
    },
  }
}

async function loadForBuild(root: string): Promise<RenderModule> {
  const { module } = await runnerImport<RenderModule>(resolve(root, RENDER_MODULE_PATH), {
    configFile: false,
    root,
    logLevel: 'warn',
    plugins: [react()],
  })
  return module
}
