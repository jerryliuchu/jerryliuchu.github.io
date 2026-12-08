import { execFileSync } from 'node:child_process'
import { readdirSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { build, createServer, type Rolldown } from 'vite'
import { beforeAll, describe, expect, it, vi } from 'vitest'
import { EDUCATION, FAITH, HOBBIES, PATENT, PROFILE, SKILLS, VAULT } from '../../src/content'
import { isPlaceholder } from '../../src/content/placeholder'
import { PROJECTS } from '../../src/content/projects'
import { WORK } from '../../src/content/work'
import { contentSecurityPolicy, FRAME_GUARD_SCRIPT, inlineScripts, scriptHash, securePage } from '../../scripts/pageSecurity'
import { placeholderCalls, withoutPlaceholderNotes } from '../../scripts/placeholderNotes.mjs'

const ROOT = resolve(import.meta.dirname, '../..')
const PAGES = ['index.html', 'quick/index.html', '404.html']

interface BuiltSite {
  pages: Map<string, string>
  scripts: string[]
  styles: string[]
}

/** The production build, in memory: the same config and plugins as `npm run build`, without writing dist/. */
async function buildSite(): Promise<BuiltSite> {
  const info = vi.spyOn(console, 'info').mockImplementation(() => undefined)
  try {
    const result = await build({ root: ROOT, configFile: resolve(ROOT, 'vite.config.ts'), logLevel: 'error', build: { write: false } })
    const outputs: Rolldown.RolldownOutput[] = Array.isArray(result) ? result : 'output' in result ? [result] : []
    const files = outputs.flatMap((output) => output.output)
    const textOf = (file: (typeof files)[number]) => (file.type === 'chunk' ? file.code : typeof file.source === 'string' ? file.source : new TextDecoder().decode(file.source))
    return {
      pages: new Map(files.filter((file) => file.fileName.endsWith('.html')).map((file) => [file.fileName, textOf(file)])),
      scripts: files.filter((file) => file.fileName.endsWith('.js')).map(textOf),
      styles: files.filter((file) => file.fileName.endsWith('.css')).map(textOf),
    }
  } finally {
    info.mockRestore()
  }
}

function policyOf(html: string): string {
  const match = /<meta http-equiv="Content-Security-Policy" content="([^"]*)"/.exec(html)
  if (match === null) {
    throw new Error('no CSP <meta>')
  }
  return match[1]!
}

function directive(policy: string, name: string): string[] {
  const found = policy.split(';').map((part) => part.trim().split(/\s+/)).find(([directiveName]) => directiveName === name)
  return found?.slice(1) ?? []
}

describe('every built page', () => {
  let site: BuiltSite
  beforeAll(async () => {
    site = await buildSite()
  }, 120_000)

  it('carries a CSP <meta>, ahead of every script, that allows each of its inline scripts by hash and nothing else inline', () => {
    expect([...site.pages.keys()].sort()).toEqual([...PAGES].sort())
    for (const [name, html] of site.pages) {
      const scripts = inlineScripts(html)
      expect(scripts.length, name).toBeGreaterThanOrEqual(2)
      const allowed = directive(policyOf(html), 'script-src')
      expect(allowed, name).toEqual(["'self'", ...new Set(scripts.map(scriptHash))])
      expect(allowed, name).not.toContain("'unsafe-inline'")
      expect(html.indexOf('http-equiv="Content-Security-Policy"'), name).toBeLessThan(html.indexOf('<script'))
      expect(policyOf(html), name).toBe(contentSecurityPolicy(allowed.slice(1)))
    }
  })

  it('loads everything from this site: no address on another origin in its tags, styles or url() values', () => {
    for (const [name, html] of site.pages) {
      const loaded = [...html.matchAll(/<(?:script|link)\b[^>]*\b(?:src|href)="([^"]+)"/g)].map((match) => match[1]!)
      const offSite = loaded.filter((address) => /^(?:https?:)?\/\//.test(address) && !address.startsWith('https://jerryliuchu.github.io/'))
      expect(offSite, name).toEqual([])
    }
    const cssUrls = site.styles.flatMap((css) => [...css.matchAll(/url\(\s*["']?([^"')]+)/g)].map((match) => match[1]!))
    expect(cssUrls.length).toBeGreaterThan(0)
    const policy = policyOf(site.pages.get('index.html')!)
    for (const address of cssUrls) {
      if (address.startsWith('data:font/')) {
        expect(directive(policy, 'font-src')).toContain('data:')
      } else if (address.startsWith('data:image/')) {
        expect(directive(policy, 'img-src')).toContain('data:')
      } else {
        expect(address, 'a stylesheet url() on this site').toMatch(/^\/(?!\/)/)
      }
    }
  })

  it('starts with the frame guard and carries the "Open in its own tab" notice, hidden until the page is framed', () => {
    for (const [name, html] of site.pages) {
      expect(inlineScripts(html)[0], name).toBe(FRAME_GUARD_SCRIPT)
      const notice = /<div class="lab-framed-notice" style="display:none">[\s\S]*?href="([^"]+)" target="_blank" rel="noopener">Open in its own tab<\/a><\/div>/.exec(html)
      expect(notice?.[1], name).toBe(name === 'quick/index.html' ? '/quick/' : '/')
    }
    // The text version stays visible without JavaScript: only the .js class (added by a script) hides it.
    expect(site.pages.get('index.html')).toContain('<div id="fallback">')
    expect(readFileSync(resolve(ROOT, 'src/styles/app.css'), 'utf8')).toMatch(/\.js #fallback \{\s*display: none;/)
  })

  it('ships none of the notes on what each placeholder is waiting on, the vault message included', () => {
    const notes = placeholderNotesIn([EDUCATION, FAITH, HOBBIES, PATENT, PROFILE, SKILLS, VAULT, PROJECTS, WORK])
    expect(notes).toContain('a note or fun fact to hide in the vault for visitors who find all 8 data cores')
    const shipped = [...site.scripts, ...site.pages.values()]
    for (const note of notes) {
      expect(shipped.some((file) => file.includes(note)), note).toBe(false)
    }
  })
})

/** Every placeholder's note, found by walking the content as the site imports it (in tests, notes are kept). */
function placeholderNotesIn(value: unknown): string[] {
  if (isPlaceholder(value)) {
    return [value.needed]
  }
  if (typeof value === 'object' && value !== null) {
    return Object.values(value).flatMap(placeholderNotesIn)
  }
  return []
}

describe('the dev server', () => {
  it('serves pages without the CSP or the frame guard, since it injects inline scripts of its own', async () => {
    const info = vi.spyOn(console, 'info').mockImplementation(() => undefined)
    const server = await createServer({ root: ROOT, configFile: resolve(ROOT, 'vite.config.ts'), logLevel: 'error', server: { middlewareMode: true, ws: false } })
    try {
      const html = await server.transformIndexHtml('/404.html', readFileSync(resolve(ROOT, '404.html'), 'utf8'))
      expect(html).not.toContain('Content-Security-Policy')
      expect(html).not.toContain(FRAME_GUARD_SCRIPT)
    } finally {
      await server.close()
      info.mockRestore()
    }
  }, 60_000)
})

describe('securePage', () => {
  const page = '<!doctype html><html><head><meta charset="utf-8" /><script>one()</script></head><body class="x"><script type="module" src="/a.js"></script><script>two()</script></body></html>'

  it('hashes exactly the scripts without a src, the frame guard included', () => {
    const secured = securePage(page, '/index.html')
    expect(inlineScripts(secured)).toEqual([FRAME_GUARD_SCRIPT, 'one()', 'two()'])
    expect(directive(policyOf(secured), 'script-src')).toEqual(["'self'", scriptHash(FRAME_GUARD_SCRIPT), scriptHash('one()'), scriptHash('two()')])
    expect(secured.indexOf('<body class="x"><div class="lab-framed-notice"')).toBeGreaterThan(0)
  })

  it('refuses a page that has a policy already or nowhere to put one', () => {
    expect(() => securePage(page.replace('<head>', '<head><meta http-equiv="Content-Security-Policy" content="default-src *">'), '/a.html')).toThrow(/already/)
    expect(() => securePage('<html><body></body></html>', '/a.html')).toThrow(/charset/)
  })
})

describe('the frame guard', () => {
  function runGuard({ framed, takeoverBlocked }: { framed: boolean; takeoverBlocked: boolean }) {
    const classes = new Set<string>()
    const replaced: string[] = []
    const replace = (address: string) => {
      if (takeoverBlocked) {
        throw new DOMException('Blocked a frame from navigating the top window', 'SecurityError')
      }
      replaced.push(address)
    }
    const window: { location: { href: string }; self: unknown; top: unknown } = { location: { href: 'https://jerryliuchu.github.io/quick/' }, self: null, top: null }
    window.self = window
    window.top = framed ? { location: { replace } } : window
    const document = { documentElement: { classList: { add: (name: string) => classes.add(name) } } }
    const info = vi.spyOn(console, 'info').mockImplementation(() => undefined)
    new Function('window', 'document', FRAME_GUARD_SCRIPT)(window, document)
    const logged = info.mock.calls.map((call) => call[0])
    info.mockRestore()
    return { classes: [...classes], replaced, logged }
  }

  it('leaves a page that is not framed alone', () => {
    expect(runGuard({ framed: false, takeoverBlocked: false })).toEqual({ classes: [], replaced: [], logged: [] })
  })

  it('takes over the whole tab when the browser allows it', () => {
    expect(runGuard({ framed: true, takeoverBlocked: false })).toEqual({ classes: ['framed'], replaced: ['https://jerryliuchu.github.io/quick/'], logged: [] })
  })

  it('otherwise marks the page as framed, which shows only the "Open in its own tab" notice', () => {
    expect(runGuard({ framed: true, takeoverBlocked: true })).toEqual({ classes: ['framed'], replaced: [], logged: ['page.framed.stayed'] })
  })
})

describe('placeholder notes', () => {
  const contentFiles = readdirSync(resolve(ROOT, 'src/content'))
    .filter((name) => name.endsWith('.ts'))
    .map((name) => readFileSync(resolve(ROOT, 'src/content', name), 'utf8'))

  it('are blanked in each content file by the production build, which keeps every placeholder call', () => {
    const notesIn = (source: string) => [...source.matchAll(placeholderCalls())].length
    expect(contentFiles.map(notesIn).reduce((total, count) => total + count, 0)).toBeGreaterThan(0)
    for (const source of contentFiles) {
      const stripped = withoutPlaceholderNotes(source)
      expect(notesIn(stripped)).toBe(0)
      expect(stripped.split("placeholder('')").length - 1).toBe(notesIn(source))
    }
  })

  it('are still listed from the source by npm run content:todo', () => {
    const output = execFileSync(process.execPath, ['scripts/content-todo.mjs'], { cwd: ROOT, encoding: 'utf8' })
    expect(output).toContain('a note or fun fact to hide in the vault for visitors who find all 8 data cores')
    const listed = Number(/Placeholders \(shown on the site as "Coming soon"\): (\d+)/.exec(output)?.[1])
    expect(listed).toBe(placeholderNotesIn([EDUCATION, FAITH, HOBBIES, PATENT, PROFILE, SKILLS, VAULT, PROJECTS, WORK]).length)
  })
})
