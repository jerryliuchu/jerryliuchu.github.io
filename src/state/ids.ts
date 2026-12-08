/** Ids shared by the boot code, the store and the 3D lab. Kept free of three.js so the boot chunk stays small. */

export const WING_IDS = ['work', 'projects', 'education', 'hobbies', 'about'] as const
export type WingId = (typeof WING_IDS)[number]

export type ZoneId = 'hub' | 'vault' | `corridor:${WingId}` | `wing:${WingId}`

export const WING_NAMES: Record<WingId, string> = {
  work: 'Operations Hall',
  projects: 'Prototype Bay',
  education: 'The Archive',
  hobbies: 'Training Facility',
  about: "Jerry's Office",
}

export const WING_SUBTITLES: Record<WingId, string> = {
  work: 'Work experience',
  projects: 'Personal projects',
  education: 'Education',
  hobbies: 'Hobbies',
  about: 'About me',
}

export function zoneLabel(zone: ZoneId): string {
  if (zone === 'hub') {
    return 'Central Atrium'
  }
  if (zone === 'vault') {
    return 'The Vault'
  }
  const [kind, wing] = zone.split(':') as ['corridor' | 'wing', WingId]
  return kind === 'corridor' ? `To ${WING_NAMES[wing]}` : WING_NAMES[wing]
}

export type DeckId = 'work' | 'projects'

/** The courses and games whose best results are kept. */
export const RECORD_IDS = [
  'course:catwalks',
  'course:training',
  'course:maintenance',
  'lap',
  'climb:green',
  'climb:blue',
  'climb:red',
  'curl',
  'basketball',
] as const
export type RecordId = (typeof RECORD_IDS)[number]

/** Lower is better for times; higher is better for reps and streaks. */
export const RECORD_DIRECTION: Record<RecordId, 'lower' | 'higher'> = {
  'course:catwalks': 'lower',
  'course:training': 'lower',
  'course:maintenance': 'lower',
  lap: 'lower',
  'climb:green': 'lower',
  'climb:blue': 'lower',
  'climb:red': 'lower',
  curl: 'higher',
  basketball: 'higher',
}

export const DATA_CORE_IDS = [
  'core:atrium',
  'core:work',
  'core:projects',
  'core:education',
  'core:climbing',
  'core:about',
  'core:training',
  'core:maintenance',
] as const
export type DataCoreId = (typeof DATA_CORE_IDS)[number]

/** How many different data cores `collected` holds, ignoring duplicates and anything that isn't a core. */
export function countFoundCores(collected: readonly string[]): number {
  return DATA_CORE_IDS.filter((id) => collected.includes(id)).length
}

/** Whether every data core has been found, which opens the vault. */
export function allCoresFound(collected: readonly string[]): boolean {
  return countFoundCores(collected) === DATA_CORE_IDS.length
}
