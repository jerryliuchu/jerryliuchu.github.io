import { useFrame } from '@react-three/fiber'
import { useEffect, useMemo, useRef } from 'react'
import { AdditiveBlending, MeshBasicMaterial, type Group, type Mesh } from 'three'
import { useGameStore, type RecordResult } from '../../state/gameStore'
import { allCoresFound, countFoundCores, DATA_CORE_IDS, type DataCoreId, type RecordId, type ZoneId } from '../../state/ids'
import { isTampered } from '../../state/integrity'
import { sound } from '../audio/sound'
import { DEG, wingFrame, type Vec3Tuple } from '../layout'
import type { PlayerController, Vec3 } from '../physics/playerController'
import {
  ABOUT_PLACES,
  ATRIUM_CORE,
  EDUCATION_PLACES,
  HOBBY_PLACES,
  inWing,
  LAP_RING_RADIUS,
  LAP_RINGS,
  MAINTENANCE_COURSE,
  PROJECT_PLACES,
  TRAINING_COURSE,
  WORK_PLACES,
} from '../placements'
import { placePlayer, runtime } from '../runtime'
import { formatSeconds, RECORD_NAMES } from '../ui/records'
import { COURSE_IDS, coursePadBox, type CourseId } from '../world/courses'
import { SHARED_COLORS } from '../world/palette'
import { ZoneGroup } from '../world/StaticWorld'
import { glowMaterial } from '../exhibits/common'
import { CourseTimer, LapTimer, type CourseEvent, type LapEvent, type TimedCourse } from './courseTiming'

interface CoreSpot {
  id: DataCoreId
  position: Vec3Tuple
  zone: ZoneId
  /** Collected by walking into it; the climbing core is awarded for topping out instead. */
  touchToCollect: boolean
}

export const CORE_SPOTS: CoreSpot[] = [
  { id: 'core:atrium', position: ATRIUM_CORE, zone: 'hub', touchToCollect: true },
  { id: 'core:work', position: inWing('work', WORK_PLACES.core), zone: 'wing:work', touchToCollect: true },
  { id: 'core:projects', position: inWing('projects', PROJECT_PLACES.core), zone: 'wing:projects', touchToCollect: true },
  { id: 'core:education', position: inWing('education', EDUCATION_PLACES.core), zone: 'wing:education', touchToCollect: true },
  { id: 'core:climbing', position: inWing('hobbies', HOBBY_PLACES.core), zone: 'wing:hobbies', touchToCollect: false },
  { id: 'core:about', position: inWing('about', ABOUT_PLACES.core), zone: 'wing:about', touchToCollect: true },
  { id: 'core:training', position: inWing('hobbies', TRAINING_COURSE.core), zone: 'wing:hobbies', touchToCollect: true },
  { id: 'core:maintenance', position: MAINTENANCE_COURSE.core, zone: 'hub', touchToCollect: true },
]

const PICKUP_DISTANCE = 1.1
/** The point that picks a core up sits this far above the feet, about chest height. */
const PICKUP_HEIGHT = 0.9
/**
 * Every touch core floats above something to climb (a rack, a shelf, a cabinet, the catwalk, a course's last
 * platform) and is picked up from up there: the feet must be at most this far below the core. A jump from the floor
 * beside the furniture peaks about 1.09 m up, below the limit of every core.
 */
const MAX_FEET_BELOW_CORE = 1.0

/** Whether a player whose feet are at `feet` picks up the core at `core`. */
export function reachesCore(feet: Vec3, core: Vec3Tuple): boolean {
  const [x, y, z] = core
  if (feet.y < y - MAX_FEET_BELOW_CORE) {
    return false
  }
  return Math.hypot(feet.x - x, feet.y + PICKUP_HEIGHT - y, feet.z - z) < PICKUP_DISTANCE
}

/** The eight hidden data cores. Finding all of them opens the vault. */
export function DataCores() {
  return (
    <>
      {CORE_SPOTS.map((spot) => (
        <ZoneGroup key={spot.id} zone={spot.zone}>
          <DataCore spot={spot} />
        </ZoneGroup>
      ))}
    </>
  )
}

function DataCore({ spot }: { spot: CoreSpot }) {
  const collected = useGameStore((state) => state.collected.includes(spot.id))
  const group = useRef<Group>(null)
  const halo = useMemo(
    () => new MeshBasicMaterial({ color: SHARED_COLORS.glowCyan, transparent: true, opacity: 0.35, blending: AdditiveBlending, depthWrite: false, toneMapped: false }),
    [],
  )
  useFrame((_, delta) => {
    const core = group.current
    if (core === null || collected) {
      return
    }
    core.rotation.y += delta * 1.6
    core.position.y = spot.position[1] + Math.sin(runtime.time * 2 + spot.position[0]) * 0.08
    const player = runtime.player
    if (!spot.touchToCollect || player === null || useGameStore.getState().phase !== 'playing') {
      return
    }
    if (reachesCore(player.position, spot.position)) {
      collectCore(spot.id)
    }
  })
  if (collected) {
    return null
  }
  return (
    <group ref={group} position={spot.position}>
      <mesh material={glowMaterial(SHARED_COLORS.glowCyan)}>
        <octahedronGeometry args={[0.2, 0]} />
      </mesh>
      <mesh material={halo} rotation-x={Math.PI / 2}>
        <torusGeometry args={[0.36, 0.025, 6, 24]} />
      </mesh>
      <mesh material={halo}>
        <sphereGeometry args={[0.32, 12, 8]} />
      </mesh>
    </group>
  )
}

/**
 * Adds a data core to the visitor's finds and announces it: the one place that tells them how many they have and that
 * the vault is open. `foundMessage` replaces "Data core found" for a core found some other way (the climbing wall's).
 * Returns whether this call found it, false if it was already found.
 */
export function collectCore(id: DataCoreId, foundMessage = 'Data core found'): boolean {
  const store = useGameStore.getState()
  if (!store.collect(id)) {
    return false
  }
  const collected = useGameStore.getState().collected
  const found = countFoundCores(collected)
  const vaultOpen = allCoresFound(collected)
  console.info('lab.core.found', { id, found, vaultOpen })
  sound.play('chime')
  if (vaultOpen) {
    store.toast(`All ${DATA_CORE_IDS.length} data cores found! The vault by the elevator is open.`, 'success')
  } else {
    store.toast(`${foundMessage} (${found}/${DATA_CORE_IDS.length})`, 'success')
  }
  return true
}

/** " · new best!", nothing, or " · not counted" after a finished run, from what the store did with it. */
function resultSuffix(result: RecordResult): string {
  if (!result.accepted) {
    return ' · not counted'
  }
  return result.isNewBest ? ' · new best!' : ''
}

/**
 * Keeps one step listener on the lab's player, made by `createListener`. It attaches on the first frame (and again if
 * the player is ever replaced). The timers live only inside the listeners, outside React state, so nothing a page
 * script can reach through the component tree holds a run's start or its clock.
 */
class StepWatch {
  private player: PlayerController | null = null
  private unsubscribe: (() => void) | null = null

  constructor(
    private readonly area: string,
    private readonly createListener: (player: PlayerController) => () => void,
  ) {}

  follow(player: PlayerController | null): void {
    if (player === this.player) {
      return
    }
    this.stop()
    if (player === null) {
      return
    }
    this.player = player
    const listener = this.createListener(player)
    let reported = false
    // The listener runs inside the physics loop; an error in it must not stop the player from moving.
    this.unsubscribe = player.addStepListener(() => {
      try {
        listener()
      } catch (error) {
        if (!reported) {
          reported = true
          console.error(`lab.${this.area}.stepFailed`, { error })
        }
      }
    })
  }

  stop(): void {
    this.unsubscribe?.()
    this.unsubscribe = null
    this.player = null
  }
}

// ── Parkour courses ───────────────────────────────────────────────────────────────────────────────────────────

const COURSE_RECORD: Record<CourseId, RecordId> = {
  catwalks: 'course:catwalks',
  training: 'course:training',
  maintenance: 'course:maintenance',
}

/** The courses' pads, copied from the course layout when this module loads, out of reach of anything that edits colliders. */
const TIMED_COURSES: readonly TimedCourse[] = Object.freeze(
  COURSE_IDS.map((id) => Object.freeze({ id, startPad: coursePadBox(id, 'start'), finishPad: coursePadBox(id, 'finish') })),
)

const courseWatch = new StepWatch('course', (player) => {
  const timer = new CourseTimer(player, TIMED_COURSES)
  return () => {
    const store = useGameStore.getState()
    if (store.phase !== 'playing') {
      return
    }
    const event = timer.step({ shoesOn: store.shoesOn, tampered: isTampered() })
    if (event !== null) {
      announceCourseEvent(event)
    }
  }
})

/**
 * Times the parkour courses, step by step: standing on a start pad arms its course, leaving the pad starts the clock,
 * and standing on the finish pad stops it. Touching the foam or the floor ends a run.
 */
export function CourseSystem() {
  useFrame(() => courseWatch.follow(runtime.player))
  useEffect(() => () => courseWatch.stop(), [])
  return null
}

const VOIDED_COURSE_MESSAGES: Record<Extract<CourseEvent, { kind: 'voided' }>['reason'], (name: string) => string> = {
  teleport: (name) => `${name} cancelled: traveling stops the clock.`,
  shoes: (name) => `${name}: not timed with the running shoes on.`,
  tampered: (name) => `${name}: not timed on this visit.`,
}

function announceCourseEvent(event: CourseEvent): void {
  console.info(`lab.course.${event.kind}`, event)
  const store = useGameStore.getState()
  const record = COURSE_RECORD[event.course]
  const name = RECORD_NAMES[record]
  switch (event.kind) {
    case 'armed':
      store.setCourseRun(null)
      if (store.shoesOn) {
        store.setShoesOn(false)
        store.toast("Shoes off for the course: they're for the atrium lap.")
      }
      store.toast(`${name}: leave the pad to start the clock.`)
      sound.play('beep')
      return
    case 'disarmed':
      return
    case 'started':
      // The HUD's clock runs on frame time; dating it back by the settling steps keeps it in line with the run's time.
      store.setCourseRun({ courseId: record, startedAt: runtime.time - event.seconds })
      sound.play('beep', { pitch: 1.5 })
      return
    case 'finished': {
      store.setCourseRun(null)
      const result = store.recordResult(record, event.seconds)
      sound.play('success')
      store.toast(`${name}: ${formatSeconds(event.seconds)}${resultSuffix(result)}`, 'success')
      return
    }
    case 'failed':
      store.setCourseRun(null)
      sound.play('fail')
      store.toast(`${name}: off the course! Back to the start pad to try again.`)
      if (event.reason === 'foam' && event.course === 'training') {
        returnToTrainingStart()
      }
      return
    case 'expired':
      store.setCourseRun(null)
      return
    case 'voided':
      store.setCourseRun(null)
      store.toast(VOIDED_COURSE_MESSAGES[event.reason](name))
      return
  }
}

/** After a fall into the foam pit, back onto the training course's start pad, facing the first platform. */
function returnToTrainingStart(): void {
  const pad = coursePadBox('training', 'start')
  placePlayer({ position: [pad.cx, pad.top, pad.cz], yaw: wingFrame('hobbies').yaw + 30 * DEG, pitch: 0 })
}

// ── Running-shoes lap ─────────────────────────────────────────────────────────────────────────────────────────

/** The checkpoint rings around the atrium, shown while the running shoes are on. */
export function LapRings() {
  const shoesOn = useGameStore((state) => state.shoesOn)
  const next = useGameStore((state) => state.lap?.nextCheckpoint ?? 0)
  if (!shoesOn) {
    return null
  }
  return (
    <ZoneGroup zone="hub">
      {LAP_RINGS.map((ring, index) => (
        <LapRing key={index} position={ring.position} yaw={ring.yaw} isNext={index === next} isStart={index === 0} />
      ))}
      <LapSystem />
    </ZoneGroup>
  )
}

function LapRing({ position, yaw, isNext, isStart }: { position: Vec3Tuple; yaw: number; isNext: boolean; isStart: boolean }) {
  const mesh = useRef<Mesh>(null)
  useFrame(() => {
    if (mesh.current !== null) {
      mesh.current.scale.setScalar(isNext ? 1 + Math.sin(runtime.time * 6) * 0.05 : 1)
    }
  })
  return (
    <mesh ref={mesh} position={position} rotation-y={yaw} material={glowMaterial(isNext ? SHARED_COLORS.glowGold : isStart ? '#ffffff' : SHARED_COLORS.glowCyan)}>
      <torusGeometry args={[LAP_RING_RADIUS, isNext ? 0.07 : 0.04, 6, 32]} />
    </mesh>
  )
}

const lapWatch = new StepWatch('lap', (player) => {
  const timer = new LapTimer(player)
  return () => {
    const store = useGameStore.getState()
    if (store.phase !== 'playing' || !store.shoesOn) {
      return
    }
    const event = timer.step(isTampered())
    if (event !== null) {
      announceLapEvent(event)
    }
  }
})

/** Times laps while the shoes are on (LapRings mounts it), step by step; a fresh lap starts with every mount. */
export function LapSystem() {
  useFrame(() => lapWatch.follow(runtime.player))
  useEffect(() => () => lapWatch.stop(), [])
  return null
}

const VOIDED_LAP_MESSAGES: Record<Extract<LapEvent, { kind: 'voided' }>['reason'], string> = {
  teleport: 'Lap cancelled: traveling stops the clock.',
  tampered: 'Lap not timed on this visit.',
}

function announceLapEvent(event: LapEvent): void {
  console.info(`lab.lap.${event.kind}`, event)
  const store = useGameStore.getState()
  switch (event.kind) {
    case 'started':
      sound.play('beep', { pitch: 1.5 })
      store.setLap({ nextCheckpoint: 1, startedAt: runtime.time })
      return
    case 'passed':
      sound.play('beep')
      store.setLap({ nextCheckpoint: event.next, startedAt: store.lap?.startedAt ?? runtime.time })
      return
    case 'finished': {
      const result = store.recordResult('lap', event.seconds)
      sound.play('success')
      store.toast(`Lap: ${formatSeconds(event.seconds)}${resultSuffix(result)}`, 'success')
      store.setLap({ nextCheckpoint: 1, startedAt: runtime.time })
      return
    }
    case 'wrongWay':
      store.toast('Wrong way! Turn around for the next ring.')
      return
    case 'voided':
      store.setLap({ nextCheckpoint: 0, startedAt: null })
      store.toast(VOIDED_LAP_MESSAGES[event.reason])
      return
  }
}
