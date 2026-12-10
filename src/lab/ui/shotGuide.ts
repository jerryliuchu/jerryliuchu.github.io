import { useGameStore } from '../../state/gameStore'

/** Turns the basketball shot guide (the dotted arc) on or off; off is the harder mode. Kept in the settings. */
export function toggleShotGuide(): void {
  const store = useGameStore.getState()
  const on = !store.settings.shotGuide
  store.updateSettings({ shotGuide: on })
  store.toast(on ? 'Shot guide on: the dotted arc shows where your shot will go.' : 'Shot guide off: hard mode.')
  console.info('lab.basketball.shotGuide', { on })
}
