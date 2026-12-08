import { useState } from 'react'
import { PROFILE } from '../../content'
import { LOOK_SENSITIVITY_MAX, LOOK_SENSITIVITY_MIN, useGameStore, type Quality } from '../../state/gameStore'
import { THEMES } from '../../theme/theme'
import { RECORD_IDS } from '../../state/ids'
import { closePanelAndResume, openMap } from '../input/pointerLock'
import { Panel } from './Panel'
import { formatRecord } from './records'

const QUALITY_OPTIONS: { value: Quality; label: string }[] = [
  { value: 'auto', label: 'Auto' },
  { value: 'low', label: 'Low' },
  { value: 'high', label: 'High' },
]

/** Esc (or the menu button): resume, travel, settings, and your personal bests. */
export function PauseMenu() {
  const settings = useGameStore((state) => state.settings)
  const updateSettings = useGameStore((state) => state.updateSettings)
  const bests = useGameStore((state) => state.bests)
  const resetProgress = useGameStore((state) => state.resetProgress)
  const isTouch = useGameStore((state) => state.isTouch)
  const theme = useGameStore((state) => state.theme)
  const setTheme = useGameStore((state) => state.setTheme)
  const [confirmReset, setConfirmReset] = useState(false)

  return (
    <Panel kicker="Paused" title="Menu" testId="pause-menu">
      <div className="grid gap-2 sm:grid-cols-2">
        <button type="button" className="lab-button lab-button-primary" onClick={closePanelAndResume} data-testid="resume">
          {isTouch ? 'Back to the lab' : 'Resume (click to look)'}
        </button>
        <button
          type="button"
          className="lab-button"
          onClick={() => openMap({ fromPanel: true })}
        >
          Map & tour
        </button>
        <a className="lab-button" href="/quick/">
          Quick view
        </a>
        <a className="lab-button" href={PROFILE.resume} target="_blank" rel="noopener">
          Résumé (PDF)
        </a>
      </div>

      <h3 className="lab-kicker mt-6">Settings</h3>
      <div className="mt-2 space-y-3 text-sm">
        <label className="flex items-center justify-between gap-3">
          <span>Sound</span>
          <input type="checkbox" className="h-5 w-5 accent-lab-cyan-deep" checked={settings.sound} onChange={(event) => updateSettings({ sound: event.target.checked })} />
        </label>
        <div className="flex items-center justify-between gap-3">
          <span id="quality-label">Graphics</span>
          <div className="flex gap-1" role="radiogroup" aria-labelledby="quality-label">
            {QUALITY_OPTIONS.map((option) => (
              <button
                key={option.value}
                type="button"
                role="radio"
                aria-checked={settings.quality === option.value}
                className={`rounded-full px-3 py-1 font-semibold ${settings.quality === option.value ? 'bg-lab-primary text-lab-on-primary' : 'bg-lab-line/50'}`}
                onClick={() => updateSettings({ quality: option.value })}
              >
                {option.label}
              </button>
            ))}
          </div>
        </div>
        <div className="flex items-center justify-between gap-3">
          <span id="theme-label">Theme</span>
          <div className="flex gap-1" role="radiogroup" aria-labelledby="theme-label">
            {THEMES.map((option) => (
              <button
                key={option}
                type="button"
                role="radio"
                aria-checked={theme === option}
                className={`rounded-full px-3 py-1 font-semibold ${theme === option ? 'bg-lab-primary text-lab-on-primary' : 'bg-lab-line/50'}`}
                onClick={() => setTheme(option)}
                data-testid={`theme-${option}`}
              >
                {option === 'light' ? 'Light' : 'Dark'}
              </button>
            ))}
          </div>
        </div>
        <label className="flex items-center justify-between gap-3">
          <span>Look speed</span>
          <input
            type="range"
            min={LOOK_SENSITIVITY_MIN}
            max={LOOK_SENSITIVITY_MAX}
            step="0.1"
            value={settings.lookSensitivity}
            onChange={(event) => updateSettings({ lookSensitivity: Number(event.target.value) })}
            className="w-40 accent-lab-cyan-deep"
          />
        </label>
      </div>

      <h3 className="lab-kicker mt-6">Your bests</h3>
      <ul className="mt-2 grid gap-1 font-mono text-xs sm:grid-cols-2">
        {RECORD_IDS.map((record) => (
          <li key={record}>{formatRecord(record, bests[record])}</li>
        ))}
      </ul>
      <div className="mt-4">
        {confirmReset ? (
          <span className="flex items-center gap-2 text-sm">
            Clear data cores and bests?
            <button
              type="button"
              className="lab-button min-h-9 py-1"
              onClick={() => {
                resetProgress()
                setConfirmReset(false)
              }}
            >
              Clear
            </button>
            <button type="button" className="lab-button min-h-9 py-1" onClick={() => setConfirmReset(false)}>
              Keep
            </button>
          </span>
        ) : (
          <button type="button" className="text-sm text-lab-muted underline" onClick={() => setConfirmReset(true)}>
            Reset progress
          </button>
        )}
      </div>
    </Panel>
  )
}
