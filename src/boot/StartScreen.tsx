import { PROFILE } from '../content/profile'
import { useGameStore } from '../state/gameStore'

/**
 * The first thing a visitor sees, over a slow fly-through of the lab: who this is, a way in, and the two exits a
 * busy visitor wants (the Quick view and the résumé).
 */
export function StartScreen({ ready, onEnter }: { ready: boolean; onEnter: () => void }) {
  const isTouch = useGameStore((state) => state.isTouch)
  const sound = useGameStore((state) => state.settings.sound)
  const updateSettings = useGameStore((state) => state.updateSettings)
  const theme = useGameStore((state) => state.theme)
  const setTheme = useGameStore((state) => state.setTheme)

  return (
    <div className="fixed inset-0 z-30 flex items-end bg-gradient-to-t from-lab-bg via-lab-bg/75 to-lab-bg/0 sm:items-center sm:bg-gradient-to-r sm:from-lab-bg sm:via-lab-bg/80 sm:to-lab-bg/0">
      <main className="w-full max-w-xl px-5 pt-10 pb-[max(1.5rem,env(safe-area-inset-bottom))] sm:px-12">
        <p className="lab-kicker">Underground Lab</p>
        <h1 className="mt-2 text-5xl font-bold tracking-tight sm:text-7xl">{PROFILE.name}</h1>
        <p className="mt-2 text-lg text-lab-muted sm:text-xl">{PROFILE.role} · UC Berkeley</p>
        <p className="mt-5 max-w-md leading-relaxed text-lab-ink/80">
          Walk through my work, projects and hobbies, and play a few of them along the way.
        </p>

        <div className="mt-7 flex flex-wrap gap-3">
          <button
            type="button"
            className="lab-button lab-button-primary min-w-44 disabled:cursor-wait disabled:opacity-60"
            disabled={!ready}
            onClick={onEnter}
            data-testid="enter-lab"
          >
            {ready ? 'Enter the lab' : 'Powering up the lab…'}
          </button>
          <a className="lab-button" href="/quick/">
            Quick view
          </a>
          <a className="lab-button" href={PROFILE.resume} target="_blank" rel="noopener">
            Résumé
          </a>
        </div>

        <div className="mt-5 flex flex-wrap gap-x-5 gap-y-2">
          <label className="inline-flex cursor-pointer items-center gap-2 text-sm text-lab-muted">
            <input
              type="checkbox"
              className="h-4 w-4 accent-lab-cyan-deep"
              checked={sound}
              onChange={(event) => updateSettings({ sound: event.target.checked })}
            />
            Sound
          </label>
          <label className="inline-flex cursor-pointer items-center gap-2 text-sm text-lab-muted">
            <input
              type="checkbox"
              className="h-4 w-4 accent-lab-cyan-deep"
              checked={theme === 'dark'}
              onChange={(event) => setTheme(event.target.checked ? 'dark' : 'light')}
              data-testid="dark-mode-toggle"
            />
            Dark mode
          </label>
        </div>

        <p className="mt-5 font-mono text-xs leading-relaxed text-lab-muted">
          {isTouch
            ? 'Left thumb moves · right thumb looks · tap things to use them. Prefer reading? Quick view has everything.'
            : 'WASD move · Shift sprint · Space jump · E or click to use · Tab map · Esc menu'}
        </p>
      </main>
    </div>
  )
}
