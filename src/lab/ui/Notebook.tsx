import { useEffect, useRef, useState } from 'react'
import { hobbyStation, HOBBIES } from '../../content'
import { Text } from '../../quick/QuickView'
import { sound } from '../audio/sound'
import { LANGUAGE_TAGS, readPage, savePage, STARTER_WORDS, type NotebookPage } from '../notebook'
import { Panel } from './Panel'

const CANVAS_WIDTH = 900
const CANVAS_HEIGHT = 560
const INKS = [
  { name: 'Ink', color: '#1b2a3a' },
  { name: 'Blue', color: '#1f6fd1' },
  { name: 'Red', color: '#d1453b' },
]

/**
 * The language notebook from the Training Facility: a page per language to handwrite on (mouse, finger or stylus)
 * or type on, with a few starter words to copy. Pages are kept in this browser only.
 */
export function Notebook() {
  const languages = HOBBIES.languages
  const [language, setLanguage] = useState(languages[0]?.name ?? 'English')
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
            className={`rounded-full px-3 py-1.5 text-sm font-semibold ${entry.name === language ? 'bg-lab-ink text-white' : 'bg-lab-line/50'}`}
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
      <NotebookPageEditor key={language} language={language} />
      <p className="mt-4 text-sm">
        <span className="font-mono text-xs text-lab-muted">{station.statLabel}: </span>
        <Text value={station.stat} />
      </p>
    </Panel>
  )
}

function NotebookPageEditor({ language }: { language: string }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const page = useRef<NotebookPage>(readPage(language))
  const [text, setText] = useState(page.current.text)
  const [ink, setInk] = useState(INKS[0]!.color)
  const drawing = useRef<{ x: number; y: number } | null>(null)
  const words = STARTER_WORDS[language] ?? []
  const tag = LANGUAGE_TAGS[language]

  useEffect(() => {
    const context = canvas.current?.getContext('2d')
    if (context === null || context === undefined) {
      return
    }
    paintPaper(context)
    const saved = page.current.drawing
    if (saved !== null) {
      const image = new Image()
      image.onload = () => context.drawImage(image, 0, 0, CANVAS_WIDTH, CANVAS_HEIGHT)
      image.src = saved
    }
  }, [])

  const toCanvas = (event: React.PointerEvent<HTMLCanvasElement>) => {
    const bounds = event.currentTarget.getBoundingClientRect()
    return {
      x: ((event.clientX - bounds.left) / bounds.width) * CANVAS_WIDTH,
      y: ((event.clientY - bounds.top) / bounds.height) * CANVAS_HEIGHT,
    }
  }
  const save = (next: Partial<NotebookPage>) => {
    page.current = { ...page.current, ...next }
    savePage(language, page.current)
  }

  return (
    <div className="mt-4 grid gap-4 md:grid-cols-[1fr_13rem]">
      <div>
        <canvas
          ref={canvas}
          width={CANVAS_WIDTH}
          height={CANVAS_HEIGHT}
          aria-label={`Drawing page for ${language}`}
          className="aspect-[900/560] w-full cursor-crosshair touch-none rounded-xl border border-lab-line bg-[#fbf7ee]"
          onPointerDown={(event) => {
            event.currentTarget.setPointerCapture(event.pointerId)
            drawing.current = toCanvas(event)
          }}
          onPointerMove={(event) => {
            const context = canvas.current?.getContext('2d')
            const from = drawing.current
            if (context === null || context === undefined || from === null) {
              return
            }
            const to = toCanvas(event)
            const pressure = event.pointerType === 'pen' ? event.pressure : 0.5
            context.strokeStyle = ink
            context.lineCap = 'round'
            context.lineJoin = 'round'
            context.lineWidth = 3 + pressure * 7
            context.beginPath()
            context.moveTo(from.x, from.y)
            context.lineTo(to.x, to.y)
            context.stroke()
            drawing.current = to
          }}
          onPointerUp={() => {
            if (drawing.current !== null && canvas.current !== null) {
              drawing.current = null
              save({ drawing: canvas.current.toDataURL('image/png') })
            }
          }}
          onPointerCancel={() => (drawing.current = null)}
        />
        <div className="mt-2 flex flex-wrap items-center gap-2">
          {INKS.map((option) => (
            <button
              key={option.name}
              type="button"
              aria-label={`${option.name} pen`}
              aria-pressed={ink === option.color}
              className={`h-8 w-8 rounded-full border-2 ${ink === option.color ? 'border-lab-ink' : 'border-transparent'}`}
              style={{ background: option.color }}
              onClick={() => setInk(option.color)}
            />
          ))}
          <button
            type="button"
            className="lab-button ml-auto min-h-9 py-1"
            onClick={() => {
              const context = canvas.current?.getContext('2d')
              if (context !== null && context !== undefined) {
                paintPaper(context)
              }
              save({ drawing: null })
            }}
          >
            Clear page
          </button>
        </div>
        <label className="mt-3 block text-sm font-semibold">
          Or type here
          <textarea
            lang={tag}
            value={text}
            rows={2}
            className="mt-1 block w-full rounded-xl border border-lab-line bg-white px-3 py-2 text-base font-normal"
            placeholder={words[0]?.word}
            onChange={(event) => {
              setText(event.target.value)
              save({ text: event.target.value })
            }}
          />
        </label>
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

/** Cream paper with faint ruled lines. */
function paintPaper(context: CanvasRenderingContext2D): void {
  context.fillStyle = '#fbf7ee'
  context.fillRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT)
  context.strokeStyle = 'rgba(31, 111, 209, 0.16)'
  context.lineWidth = 2
  for (let y = 70; y < CANVAS_HEIGHT; y += 70) {
    context.beginPath()
    context.moveTo(30, y)
    context.lineTo(CANVAS_WIDTH - 30, y)
    context.stroke()
  }
}
