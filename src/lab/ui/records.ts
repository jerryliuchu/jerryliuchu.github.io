import type { HobbyStationId } from '../../content/schema'
import type { RecordId } from '../../state/ids'
import { isPossibleResult } from '../../state/recordRules'
import { SET_SECONDS } from '../hobbies/curl'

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
  curl: `Curls in ${SET_SECONDS} s`,
  basketball: 'Make streak',
}

/** "Green route: 12.4 s", "Make streak: 7", or "—" when there is no record yet (or none the game could have set). */
export function formatRecord(id: RecordId, value: number | undefined): string {
  const name = RECORD_NAMES[id]
  if (value === undefined || !isPossibleResult(id, value)) {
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

/** "42.3 s" under a minute, "1:05.0" from a minute on. Rounds to tenths first, so 59.97 s reads "1:00.0", not "60.0 s". */
export function formatSeconds(seconds: number): string {
  const tenths = Math.round(seconds * 10)
  if (tenths < 600) {
    return `${(tenths / 10).toFixed(1)} s`
  }
  const minutes = Math.floor(tenths / 600)
  const secondsPart = (tenths % 600) / 10
  return `${minutes}:${secondsPart.toFixed(1).padStart(4, '0')}`
}
