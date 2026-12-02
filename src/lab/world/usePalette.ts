import { useGameStore } from '../../state/gameStore'
import { PALETTES, type Palette } from './palette'

/** The lab's colors for the visitor's theme; components re-render (and redraw) when it changes. */
export function usePalette(): Palette {
  return PALETTES[useGameStore((state) => state.theme)]
}
