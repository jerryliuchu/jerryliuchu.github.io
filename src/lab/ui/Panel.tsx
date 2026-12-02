import { useEffect, useRef, type ReactNode } from 'react'
import { closePanelAndResume } from '../input/pointerLock'

/**
 * The shell of every panel the lab opens over the 3D view: a dimmed backdrop, a card, and a close button. Esc closes
 * it too (handled by DesktopControls). Panels take focus when they open, for keyboard and screen-reader users.
 */
export function Panel({
  title,
  kicker,
  children,
  footer,
  wide = false,
  onClose = closePanelAndResume,
  testId,
}: {
  title: string
  kicker?: string
  children: ReactNode
  footer?: ReactNode
  wide?: boolean
  onClose?: () => void
  testId?: string
}) {
  const card = useRef<HTMLDivElement>(null)
  useEffect(() => {
    card.current?.focus()
  }, [])
  return (
    <div className="fixed inset-0 z-30 flex items-end justify-center bg-lab-night/45 p-3 backdrop-blur-[2px] sm:items-center sm:p-6" onPointerDown={(event) => event.target === event.currentTarget && onClose()}>
      <div
        ref={card}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        tabIndex={-1}
        data-testid={testId}
        className={`lab-card flex max-h-[min(88vh,52rem)] w-full flex-col overflow-hidden outline-none select-text ${wide ? 'max-w-3xl' : 'max-w-xl'}`}
      >
        <header className="flex items-start justify-between gap-4 border-b border-lab-line px-5 pt-4 pb-3 sm:px-6">
          <div className="min-w-0">
            {kicker !== undefined ? <p className="lab-kicker">{kicker}</p> : null}
            <h2 className="mt-0.5 text-2xl font-bold tracking-tight">{title}</h2>
          </div>
          <button type="button" className="lab-button min-h-10 shrink-0 px-3 py-1.5" onClick={onClose} aria-label="Close">
            ✕
          </button>
        </header>
        <div className="overflow-y-auto overscroll-contain px-5 py-4 sm:px-6">{children}</div>
        {footer !== undefined ? <footer className="border-t border-lab-line px-5 py-3 sm:px-6">{footer}</footer> : null}
      </div>
    </div>
  )
}
