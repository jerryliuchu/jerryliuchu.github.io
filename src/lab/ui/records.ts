import type { HobbyStationId } from '../../content/schema'
import type { RecordId } from '../../state/ids'

/** Which personal bests each hobby station shows. */
export const STATION_RECORDS: Record<HobbyStationId, RecordId[]> = {
  climbing: ['climb:green', 'climb:blue', 'climb:red'],
  lifting: ['curl'],
  running: ['lap'],
  basketball: ['basketball'],
  languages: [],
}

export const RECORD_NAMES: Record<RecordId, string> = {
  'course:catwalks': 'Catwalk run',
  'course:training': 'Training course',
  'course:maintenance': 'Maintenance run',
  lap: 'Atrium lap',
  'climb:green': 'Green route',
  'climb:blue': 'Blue route',
  'climb:red': 'Red route',
  curl: 'Curls in 30 s',
  basketball: 'Make streak',
}

/** "Green route: 12.4 s", "Make streak: 7", or "—" when there is no record yet. */
export function formatRecord(id: RecordId, value: number | undefined): string {
  const name = RECORD_NAMES[id]
  if (value === undefined) {
    return `${name}: —`
  }
  if (id === 'curl') {
    return `${name}: ${value} reps`
  }
  if (id === 'basketball') {
    return `${name}: ${value}`
  }
  return `${name}: ${formatSeconds(value)}`
}

export function formatSeconds(seconds: number): string {
  return seconds >= 60 ? `${Math.floor(seconds / 60)}:${(seconds % 60).toFixed(1).padStart(4, '0')}` : `${seconds.toFixed(1)} s`
}
