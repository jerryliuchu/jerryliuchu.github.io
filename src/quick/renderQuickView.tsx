import { renderToStaticMarkup } from 'react-dom/server'
import { QuickView, type QuickViewMode } from './QuickView'

/** The Quick view as static HTML, for prerendering at build time (and in the dev server). */
export function renderQuickView(mode: QuickViewMode): string {
  return renderToStaticMarkup(<QuickView mode={mode} />)
}
