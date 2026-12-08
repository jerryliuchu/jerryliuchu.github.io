import { useEffect, useRef, useState } from 'react'
import { hobbyStation, HOBBIES } from '../../content'
import { Text } from '../../quick/QuickView'
import { useGameStore } from '../../state/gameStore'
import { sound } from '../audio/sound'
import {
  actionsAfterLastClear,
  addAction,
  addPage,
  isFirstStorageUnavailableNotice,
  canAddPage,
  canUndo,
  clearPage,
  currentPage,
  ERASER_WIDTH,
  FIRST_LANGUAGE,
  INKS,
  LANGUAGE_TAGS,
  MAX_PAGES,
  MAX_TEXT_LENGTH,
  onNotebookSavedElsewhere,
  PAGE_HEIGHT,
  PAGE_WIDTH,
  pageIsBlank,
  penWidth,
  readNotebook,
  saveNotebook,
  setText,
  showsLegacyDrawing,
  STARTER_WORDS,
  takeSavedElsewhere,
  turnTo,
  undo,
  visibleActions,
  type EraserStroke,
  type LanguageNotebook,
  type PenStroke,
} from '../notebook'
import { drawStrokeSegments, InkLayer, paintPaper, PAPER_COLOR } from '../notebookInk'
import { Panel } from './Panel'

/** Points closer together than this (in page units) add nothing visible, so they are not stored. */
const MIN_POINT_SPACING = 1.5
const TEXT_SAVE_DELAY_MS = 300
/** Browsers ignore cursor images larger than this many CSS pixels. */
const MAX_CURSOR_SIZE = 120

/** A round cursor as wide as the eraser actually erases at the page's current on-screen size. */
function eraserCursor(diameter: number): string {
  const size = Math.max(8, Math.min(MAX_CURSOR_SIZE, Math.round(diameter)))
  const center = size / 2
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}"><circle cx="${center}" cy="${center}" r="${center - 1}" fill="rgba(255,255,255,0.55)" stroke="#1b2a3a" stroke-width="1.5"/></svg>`
  return `url("data:image/svg+xml,${encodeURIComponent(svg)}") ${center} ${center}, cell`
}

type Tool = { kind: 'pen'; color: string } | { kind: 'eraser' }

/**
 * The language notebook from the Training Facility: a stack of pages per language to handwrite on (mouse, finger or
 * stylus) or type on, with undo, an eraser, and a few starter words to copy. Pages are kept in this browser only.
 */
export function Notebook() {
  const languages = HOBBIES.languages
  const [language, setLanguage] = useState(FIRST_LANGUAGE)
  const station = hobbyStation('languages')
  return (
    <Panel kicker="Training Facility · Language notebook" title="Language notebook" wide testId="notebook">
      <div role="tablist" aria-label="Languages" className="flex flex-wrap gap-2">
        {languages.map((entry) => (
          <button
            key={entry.name}
            type="button"
            role="tab"
            aria-selected={entry.name === language}
            lang={LANGUAGE_TAGS[entry.name]}
            className={`rounded-full px-3 py-1.5 text-sm font-semibold ${entry.name === language ? 'bg-lab-primary text-lab-on-primary' : 'bg-lab-line/50'}`}
            onClick={() => {
              setLanguage(entry.name)
              sound.play('click')
            }}
          >
            {entry.nativeName}
            {entry.inProgress ? <span className="ml-1.5 font-mono text-[0.65rem] opacity-70">in progress</span> : null}
          </button>
        ))}
      </div>
      <NotebookEditor key={language} language={language} />
      <p className="mt-4 text-sm">
        <span className="font-mono text-xs text-lab-muted">{station.statLabel}: </span>
        <Text value={station.stat} />
      </p>
    </Panel>
  )
}

function NotebookEditor({ language }: { language: string }) {
  // Read once per language tab. The latest notebook then lives in a ref, so pointer handlers and the debounced text
  // save never act on a stale copy.
  const [initialNotebook] = useState(() => readNotebook(language))
  const notebook = useRef<LanguageNotebook>(initialNotebook)
  const [, setRevision] = useState(0)
  const [tool, setTool] = useState<Tool>({ kind: 'pen', color: INKS[0].color })
  const [text, setTextValue] = useState(currentPage(notebook.current).text)
  const textRef = useRef(text)
  textRef.current = text
  // Bumped to redraw the ink when a stroke is dropped without the page changing.
  const [inkRedraws, setInkRedraws] = useState(0)
  const pageView = useRef<HTMLDivElement>(null)
  const paper = useRef<HTMLCanvasElement>(null)
  const ink = useRef<HTMLCanvasElement>(null)
  const stroke = useRef<{ pointerId: number; stroke: PenStroke | EraserStroke } | null>(null)
  /** Another tab saved this notebook while a stroke was in progress; it is read back once the stroke ends. */
  const reloadAfterStroke = useRef(false)
  const toldReloaded = useRef(false)
  const [pageWidthOnScreen, setPageWidthOnScreen] = useState(PAGE_WIDTH)
  const pendingText = useRef<ReturnType<typeof setTimeout> | null>(null)
  const pixelRatio = useRef(Math.min(window.devicePixelRatio || 1, 2)).current
  const [inkLayer] = useState(() => new InkLayer(pixelRatio))
  const page = currentPage(notebook.current)
  const legacyImage = useLegacyImage(showsLegacyDrawing(page) ? page.legacyDrawing : null)
  const words = STARTER_WORDS[language] ?? []
  const tag = LANGUAGE_TAGS[language]
  const pageCount = notebook.current.pages.length
  const pageNumber = notebook.current.currentPage + 1

  const commit = (next: LanguageNotebook) => {
    notebook.current = next
    setRevision((revision) => revision + 1)
    const result = saveNotebook(language, next)
    if (result === 'full') {
      // Undo is what actually shrinks a page's stored history.
      useGameStore.getState().toast("This browser's storage is full, so that change wasn't saved. Undo a few strokes to make room.")
    } else if (result === 'unavailable' && isFirstStorageUnavailableNotice()) {
      useGameStore.getState().toast("This browser isn't saving site data, so the notebook lasts only until you leave.")
    }
  }

  const flushText = () => {
    if (pendingText.current !== null) {
      clearTimeout(pendingText.current)
      pendingText.current = null
      commit(setText(notebook.current, textRef.current))
    }
  }
  const flushTextOnClose = useRef(flushText)
  flushTextOnClose.current = flushText

  /**
   * Picks up what another tab saved, so this tab's next save doesn't write over it. This tab stays on its page, and
   * text typed here that isn't saved yet is kept and saved on top.
   */
  const reloadSavedElsewhere = () => {
    if (stroke.current !== null) {
      reloadAfterStroke.current = true
      return
    }
    reloadAfterStroke.current = false
    const unsavedText = pendingText.current === null ? null : textRef.current
    const next = takeSavedElsewhere(readNotebook(language), notebook.current.currentPage, unsavedText)
    if (pendingText.current !== null) {
      clearTimeout(pendingText.current)
      pendingText.current = null
      commit(next)
    } else {
      notebook.current = next
      setRevision((revision) => revision + 1)
      setTextValue(currentPage(next).text)
    }
    console.info('lab.notebook.reloadedFromOtherTab', { language, page: notebook.current.currentPage + 1, of: notebook.current.pages.length })
    if (!toldReloaded.current) {
      toldReloaded.current = true
      useGameStore.getState().toast('This notebook is open in another tab too, so it now shows what you wrote there.')
    }
  }
  const reloadSavedElsewhereLatest = useRef(reloadSavedElsewhere)
  reloadSavedElsewhereLatest.current = reloadSavedElsewhere
  useEffect(
    () =>
      onNotebookSavedElsewhere((saved) => {
        if (saved === null || saved === language) {
          reloadSavedElsewhereLatest.current()
        }
      }),
    [language],
  )

  /** A short page-turn: the page swings in from the side it came from (skipped for reduced motion). */
  const animateTurn = (direction: 'next' | 'previous') => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      return
    }
    const sign = direction === 'next' ? 1 : -1
    pageView.current?.animate(
      [
        { transform: `perspective(1600px) rotateY(${-12 * sign}deg) translateX(${2 * sign}%)`, opacity: 0.55 },
        { transform: 'none', opacity: 1 },
      ],
      { duration: 260, easing: 'cubic-bezier(0.2, 0.7, 0.2, 1)' },
    )
  }

  const goToPage = (index: number) => {
    const target = turnTo(notebook.current, index)
    if (target === notebook.current) {
      return
    }
    flushText()
    const direction = index > notebook.current.currentPage ? 'next' : 'previous'
    commit(turnTo(notebook.current, index))
    setTextValue(currentPage(notebook.current).text)
    animateTurn(direction)
    sound.play('slide')
    console.info('lab.notebook.pageTurned', { language, page: notebook.current.currentPage + 1, of: notebook.current.pages.length })
  }
  const startNewPage = () => {
    if (!canAddPage(notebook.current)) {
      return
    }
    flushText()
    commit(addPage(notebook.current))
    setTextValue('')
    animateTurn('next')
    sound.play('slide')
    console.info('lab.notebook.pageAdded', { language, pages: notebook.current.pages.length })
  }
  const undoLast = () => {
    if (!canUndo(notebook.current)) {
      return
    }
    commit(undo(notebook.current))
    sound.play('click')
    console.info('lab.notebook.undo', { language, page: pageNumber, actionsLeft: currentPage(notebook.current).actions.length })
  }
  const clear = () => {
    const cleared = clearPage(notebook.current)
    if (cleared === notebook.current) {
      console.info('lab.notebook.clearSkipped', { language, page: pageNumber, reason: 'blank' })
      return
    }
    commit(cleared)
    sound.play('click')
    console.info('lab.notebook.cleared', { language, page: pageNumber })
  }

  // Paper is drawn once; ink is redrawn from the page's strokes whenever they change.
  useEffect(() => {
    const context = paper.current?.getContext('2d')
    if (context !== null && context !== undefined) {
      paintPaper(context, pixelRatio)
    }
  }, [pixelRatio])
  // Keyed on the page's actions rather than the page, so a text save doesn't touch the ink. A finished stroke is
  // already on the canvas (it was drawn as the pointer moved), so only undo, clear and page turns replay the page.
  const pageActions = page.actions
  useEffect(() => {
    const context = ink.current?.getContext('2d')
    if (context === null || context === undefined) {
      return
    }
    inkLayer.draw(context, actionsAfterLastClear(pageActions), legacyImage)
  }, [pageActions, legacyImage, inkLayer, inkRedraws])

  // Ctrl/Cmd+Z undoes the last stroke and PageUp/PageDown turn pages; the text box keeps its own undo.
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target
      if (target instanceof HTMLElement && (target.isContentEditable || ['INPUT', 'TEXTAREA'].includes(target.tagName))) {
        return
      }
      if ((event.metaKey || event.ctrlKey) && !event.shiftKey && event.key.toLowerCase() === 'z') {
        event.preventDefault()
        undoLast()
      } else if (event.key === 'PageUp') {
        event.preventDefault()
        goToPage(notebook.current.currentPage - 1)
      } else if (event.key === 'PageDown') {
        event.preventDefault()
        goToPage(notebook.current.currentPage + 1)
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  })

  // Typed text that hasn't been saved yet is saved when the notebook closes, and before the tab is closed, reloaded or
  // sent to the background (React doesn't unmount on those, and a phone may discard a background tab).
  useEffect(() => {
    const flush = () => flushTextOnClose.current()
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') {
        flush()
      }
    }
    window.addEventListener('pagehide', flush)
    document.addEventListener('visibilitychange', onVisibility)
    return () => {
      window.removeEventListener('pagehide', flush)
      document.removeEventListener('visibilitychange', onVisibility)
      flush()
    }
  }, [])

  // The eraser cursor matches the eraser's width on screen, which changes with the panel's size.
  useEffect(() => {
    const element = pageView.current
    if (element === null) {
      return
    }
    const observer = new ResizeObserver(() => setPageWidthOnScreen(element.clientWidth))
    observer.observe(element)
    return () => observer.disconnect()
  }, [])

  const toPage = (event: { clientX: number; clientY: number }, bounds: DOMRect) => ({
    x: Math.round(((event.clientX - bounds.left) / bounds.width) * PAGE_WIDTH * 10) / 10,
    y: Math.round(((event.clientY - bounds.top) / bounds.height) * PAGE_HEIGHT * 10) / 10,
  })
  /** Pen pressure (when there is one) sets the line width; mouse and touch draw at a medium width. */
  const widthFor = (sample: PointerEvent) => {
    if (tool.kind === 'eraser') {
      return ERASER_WIDTH
    }
    return penWidth(sample.pointerType === 'pen' ? sample.pressure : 0.5)
  }
  const finishStroke = (event: React.PointerEvent) => {
    const active = stroke.current
    if (active === null || active.pointerId !== event.pointerId) {
      return
    }
    stroke.current = null
    const tookOtherTabsWork = reloadAfterStroke.current
    if (tookOtherTabsWork) {
      reloadSavedElsewhere()
    }
    const next = addAction(notebook.current, active.stroke)
    if (next === notebook.current) {
      // Too many strokes on one page: drop this one (redrawn away) and point to a fresh page.
      setInkRedraws((count) => count + 1)
      useGameStore.getState().toast('This page is full. Start a new page to keep writing.')
      console.warn('lab.notebook.pageFull', { language, page: pageNumber })
      return
    }
    commit(next)
    if (!tookOtherTabsWork) {
      inkLayer.markShown(visibleActions(currentPage(next)), legacyImage)
    }
  }

  return (
    <div className="mt-4 grid gap-4 md:grid-cols-[1fr_13rem]">
      <div>
        {/* The paper stays paper in the dark theme, just a little dimmer so it doesn't glare. */}
        <div ref={pageView} className="relative aspect-[900/560] w-full overflow-hidden rounded-xl border border-lab-line dark:brightness-[0.9]" style={{ background: PAPER_COLOR }}>
          <canvas ref={paper} width={PAGE_WIDTH * pixelRatio} height={PAGE_HEIGHT * pixelRatio} aria-hidden="true" className="absolute inset-0 h-full w-full" />
          <canvas
            ref={ink}
            width={PAGE_WIDTH * pixelRatio}
            height={PAGE_HEIGHT * pixelRatio}
            aria-label={`Page ${pageNumber} of the ${language} notebook: draw here`}
            data-testid="notebook-ink"
            className="absolute inset-0 h-full w-full touch-none"
            style={{ cursor: tool.kind === 'eraser' ? eraserCursor((ERASER_WIDTH * pageWidthOnScreen) / PAGE_WIDTH) : 'crosshair' }}
            onPointerDown={(event) => {
              // One stroke at a time: a second finger or a resting palm doesn't start another or join this one.
              if ((event.button !== 0 && event.pointerType === 'mouse') || stroke.current !== null) {
                return
              }
              event.currentTarget.setPointerCapture(event.pointerId)
              const point = toPage(event, event.currentTarget.getBoundingClientRect())
              const width = widthFor(event.nativeEvent)
              const started: PenStroke | EraserStroke =
                tool.kind === 'eraser' ? { tool: 'eraser', points: [point.x, point.y, width] } : { tool: 'pen', color: tool.color, points: [point.x, point.y, width] }
              stroke.current = { pointerId: event.pointerId, stroke: started }
              inkLayer.invalidate()
              const context = event.currentTarget.getContext('2d')
              if (context !== null) {
                drawStrokeSegments(context, started, pixelRatio, 0)
              }
            }}
            onPointerMove={(event) => {
              const active = stroke.current
              const context = event.currentTarget.getContext('2d')
              if (active === null || active.pointerId !== event.pointerId || context === null) {
                return
              }
              const current = active.stroke
              const bounds = event.currentTarget.getBoundingClientRect()
              const samples = event.nativeEvent.getCoalescedEvents?.() ?? [event.nativeEvent]
              const firstNewPoint = current.points.length / 3
              for (const sample of samples.length > 0 ? samples : [event.nativeEvent]) {
                const point = toPage(sample, bounds)
                const lastX = current.points[current.points.length - 3]!
                const lastY = current.points[current.points.length - 2]!
                if (Math.hypot(point.x - lastX, point.y - lastY) >= MIN_POINT_SPACING) {
                  current.points.push(point.x, point.y, widthFor(sample))
                }
              }
              if (current.points.length / 3 > firstNewPoint) {
                drawStrokeSegments(context, current, pixelRatio, firstNewPoint)
              }
            }}
            onPointerUp={finishStroke}
            onPointerCancel={finishStroke}
            onLostPointerCapture={finishStroke}
          />
        </div>

        <div className="mt-2 flex flex-wrap items-center gap-2">
          {INKS.map((option) => {
            const selected = tool.kind === 'pen' && tool.color === option.color
            return (
              <button
                key={option.name}
                type="button"
                aria-label={`${option.name} pen`}
                aria-pressed={selected}
                className={`h-8 w-8 rounded-full border-2 ring-1 ring-lab-line ${selected ? 'border-lab-ink' : 'border-transparent'}`}
                style={{ background: option.color }}
                onClick={() => setTool({ kind: 'pen', color: option.color })}
              />
            )
          })}
          <button
            type="button"
            aria-pressed={tool.kind === 'eraser'}
            className={`lab-button min-h-9 py-1 ${tool.kind === 'eraser' ? 'border-lab-ink' : ''}`}
            onClick={() => setTool({ kind: 'eraser' })}
            data-testid="notebook-eraser"
          >
            Eraser
          </button>
          <button type="button" className="lab-button min-h-9 py-1 disabled:opacity-40" disabled={!canUndo(notebook.current)} onClick={undoLast} data-testid="notebook-undo">
            ↶ Undo
          </button>
          <button type="button" className="lab-button ml-auto min-h-9 py-1 disabled:opacity-40" disabled={pageIsBlank(page)} onClick={clear} data-testid="notebook-clear">
            Clear page
          </button>
        </div>

        <div className="mt-2 flex items-center gap-2">
          <button
            type="button"
            className="lab-button min-h-9 px-3 py-1 disabled:opacity-40"
            aria-label="Previous page"
            disabled={pageNumber <= 1}
            onClick={() => goToPage(notebook.current.currentPage - 1)}
            data-testid="notebook-previous"
          >
            ◀
          </button>
          <span className="min-w-24 text-center font-mono text-xs text-lab-muted" aria-live="polite" data-testid="notebook-page-label">
            Page {pageNumber} of {pageCount}
          </span>
          <button
            type="button"
            className="lab-button min-h-9 px-3 py-1 disabled:opacity-40"
            aria-label="Next page"
            disabled={pageNumber >= pageCount}
            onClick={() => goToPage(notebook.current.currentPage + 1)}
            data-testid="notebook-next"
          >
            ▶
          </button>
          <button
            type="button"
            className="lab-button ml-auto min-h-9 py-1 disabled:opacity-40"
            disabled={!canAddPage(notebook.current)}
            title={canAddPage(notebook.current) ? undefined : `The notebook holds ${MAX_PAGES} pages per language`}
            onClick={startNewPage}
            data-testid="notebook-new-page"
          >
            + New page
          </button>
        </div>

        <label className="mt-3 block text-sm font-semibold">
          Or type here
          <textarea
            lang={tag}
            value={text}
            maxLength={MAX_TEXT_LENGTH}
            rows={2}
            className="mt-1 block w-full rounded-xl border border-lab-line bg-lab-panel px-3 py-2 text-base font-normal"
            placeholder={words[0]?.word}
            onChange={(event) => {
              setTextValue(event.target.value)
              if (pendingText.current !== null) {
                clearTimeout(pendingText.current)
              }
              pendingText.current = setTimeout(flushText, TEXT_SAVE_DELAY_MS)
            }}
            onBlur={flushText}
          />
        </label>
        {text.length >= MAX_TEXT_LENGTH ? (
          <p className="mt-1 text-xs text-lab-muted" data-testid="notebook-text-full">
            This page's text is full. Start a new page to keep typing.
          </p>
        ) : null}
      </div>
      <div>
        <h3 className="lab-kicker">Try writing</h3>
        <ul className="mt-2 space-y-2">
          {words.map((word) => (
            <li key={word.word} className="rounded-xl border border-lab-line px-3 py-2">
              <span lang={tag} className="text-xl font-semibold">
                {word.word}
              </span>
              {word.reading !== '' ? <span className="block font-mono text-xs text-lab-muted">{word.reading}</span> : null}
              {word.meaning !== '' ? <span className="block text-xs text-lab-muted">{word.meaning}</span> : null}
            </li>
          ))}
        </ul>
      </div>
    </div>
  )
}

/** Loads a first-version drawing (a data URL) for display under the strokes. */
function useLegacyImage(source: string | null): HTMLImageElement | null {
  const [loaded, setLoaded] = useState<{ source: string; image: HTMLImageElement } | null>(null)
  useEffect(() => {
    if (source === null) {
      return
    }
    let cancelled = false
    const image = new Image()
    image.onload = () => {
      if (!cancelled) {
        setLoaded({ source, image })
      }
    }
    image.onerror = () => console.warn('lab.notebook.legacyDrawingFailed', { length: source.length })
    image.src = source
    return () => {
      cancelled = true
    }
  }, [source])
  return loaded !== null && loaded.source === source ? loaded.image : null
}
