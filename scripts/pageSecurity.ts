import { createHash } from 'node:crypto'
import type { Plugin } from 'vite'

/**
 * What GitHub Pages can't send as response headers, added to every built page instead:
 * - a frame guard, so another site can't show the lab inside an invisible frame and steer visitors' clicks onto its
 *   buttons (Reset progress, Clear page). A framed page tries to take over the whole tab; where the browser doesn't let
 *   it, the page hides itself behind a link that opens it in its own tab.
 * - a Content-Security-Policy <meta>: scripts only from this site plus the page's own inline scripts (allowed by hash),
 *   images and fonts only from this site or data: URLs, requests only to this site, and no plugins, <base> or forms.
 * The dev server is left alone, because it injects inline scripts of its own.
 */

/** Runs first in <head>. The class goes on before the takeover, in case a browser blocks it without an error. */
export const FRAME_GUARD_SCRIPT =
  "if(window.top!==window.self){document.documentElement.classList.add('framed');try{window.top.location.replace(window.location.href)}catch(e){console.info('page.framed.stayed',{reason:String(e)})}}"

/** Hidden by its inline style until the frame guard marks the page as framed (src/styles/app.css then shows it). */
export function framedNotice(pagePath: string): string {
  return (
    '<div class="lab-framed-notice" style="display:none">' +
    '<p>This page is shown inside another site.</p>' +
    `<a class="lab-button lab-button-primary" href="${ownTabLink(pagePath)}" target="_blank" rel="noopener">Open in its own tab</a>` +
    '</div>'
  )
}

/** The address a built page is served at; the 404 page, served for any unknown path, links to the lab. */
function ownTabLink(pagePath: string): string {
  return pagePath.endsWith('/index.html') ? pagePath.slice(0, -'index.html'.length) : '/'
}

const INLINE_SCRIPT = /<script\b(?![^>]*\bsrc\s*=)[^>]*>([\s\S]*?)<\/script\s*>/gi

/** The text of every <script> without a src, exactly as the browser hashes it. */
export function inlineScripts(html: string): string[] {
  return [...html.matchAll(INLINE_SCRIPT)].map((match) => match[1] ?? '')
}

export function scriptHash(script: string): string {
  return `'sha256-${createHash('sha256').update(script, 'utf8').digest('base64')}'`
}

export function contentSecurityPolicy(inlineScriptHashes: readonly string[]): string {
  return [
    "default-src 'self'",
    ['script-src', "'self'", ...inlineScriptHashes].join(' '),
    // React and the Quick view set style attributes, and the notebook's eraser cursor is an SVG data: URL.
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data:",
    // The build inlines a few small font files into the stylesheet as data: URLs.
    "font-src 'self' data:",
    "connect-src 'self'",
    "media-src 'self'",
    "object-src 'none'",
    "base-uri 'none'",
    "form-action 'none'",
  ].join('; ')
}

const CHARSET_META = /<meta\s+charset=[^>]*>/i
const BODY_START = /<body\b[^>]*>/i

/** Adds the frame guard, its notice and a CSP that allows exactly the page's inline scripts. */
export function securePage(html: string, pagePath: string): string {
  if (/http-equiv=["']?content-security-policy/i.test(html)) {
    throw new Error(`${pagePath} already has a Content-Security-Policy`)
  }
  const charset = CHARSET_META.exec(html)
  const body = BODY_START.exec(html)
  if (charset === null || body === null) {
    throw new Error(`${pagePath} needs <meta charset> and <body> for the frame guard and the CSP`)
  }
  const withNotice = insertAt(html, body.index + body[0].length, framedNotice(pagePath))
  const withGuard = insertAt(withNotice, charset.index + charset[0].length, `<script>${FRAME_GUARD_SCRIPT}</script>`)
  const hashes = [...new Set(inlineScripts(withGuard).map(scriptHash))]
  // Right after the charset, ahead of every script: a CSP <meta> applies only to what comes after it.
  const meta = `<meta http-equiv="Content-Security-Policy" content="${contentSecurityPolicy(hashes)}" />`
  return insertAt(withGuard, charset.index + charset[0].length, meta)
}

function insertAt(text: string, index: number, insertion: string): string {
  return text.slice(0, index) + insertion + text.slice(index)
}

export function pageSecurity(): Plugin {
  return {
    name: 'page-security',
    apply: 'build',
    transformIndexHtml: {
      // After every other transform, so the hashes cover the page's final inline scripts.
      order: 'post',
      handler(html, context) {
        const secured = securePage(html, context.path)
        console.info(`[page-security] ${context.path}: frame guard and CSP added, ${inlineScripts(secured).length} inline script(s) allowed by hash`)
        return secured
      },
    },
  }
}
