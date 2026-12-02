import { useFrame } from '@react-three/fiber'
import { useMemo, useRef } from 'react'
import { AdditiveBlending, MeshBasicMaterial, type Group, type Mesh } from 'three'
import { useGameStore } from '../../state/gameStore'
import { DATA_CORE_IDS, type DataCoreId, type RecordId, type ZoneId } from '../../state/ids'
import { sound } from '../audio/sound'
import { DEG, toWorld, wingFrame, type Vec3Tuple } from '../layout'
import {
  ABOUT_PLACES,
  ATRIUM_CORE,
  CATWALK_COURSE,
  EDUCATION_PLACES,
  HOBBY_PLACES,
  inWing,
  LAP_RINGS,
  MAINTENANCE_COURSE,
  PROJECT_PLACES,
  TRAINING_COURSE,
  WORK_PLACES,
} from '../placements'
import { placePlayer, runtime } from '../runtime'
import { formatSeconds } from '../ui/records'
import { FOAM_TAG, PAD_TAG, type CourseId } from '../world/courses'
import { SHARED_COLORS } from '../world/palette'
import { ZoneGroup } from '../world/StaticWorld'
import { glowMaterial } from '../exhibits/common'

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
    const distance = Math.hypot(player.position.x - spot.position[0], player.position.y + 0.9 - spot.position[1], player.position.z - spot.position[2])
    if (distance < PICKUP_DISTANCE) {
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

export function collectCore(id: DataCoreId): void {
  const store = useGameStore.getState()
  if (!store.collect(id)) {
    return
  }
  const count = useGameStore.getState().collected.length
  sound.play('chime')
  if (count === DATA_CORE_IDS.length) {
    store.toast(`All ${count} data cores found! The vault by the elevator is open.`, 'success')
  } else {
    store.toast(`Data core found (${count}/${DATA_CORE_IDS.length})`, 'success')
  }
}

// ── Parkour courses ───────────────────────────────────────────────────────────────────────────────────────────

const COURSES: { id: CourseId; record: RecordId; name: string; startPad: Vec3Tuple }[] = [
  { id: 'catwalks', record: 'course:catwalks', name: 'Catwalk run', startPad: CATWALK_COURSE.start.position },
  { id: 'training', record: 'course:training', name: 'Training course', startPad: toWorld(wingFrame('hobbies'), TRAINING_COURSE.start.position) },
  { id: 'maintenance', record: 'course:maintenance', name: 'Maintenance run', startPad: MAINTENANCE_COURSE.start.position },
]
const MAX_RUN_SECONDS = 180
/** Time allowed between leaving the start pad and leaving the floor, before touching the floor ends a run. */
const FLOOR_GRACE_SECONDS = 1.6

/** Starts a course timer when the player leaves its start pad, and stops it on the finish pad (or on a fall). */
export function CourseSystem() {
  const state = useRef({ armed: null as CourseId | null, run: null as { course: CourseId; startedAt: number } | null })
  useFrame(() => {
    const player = runtime.player
    const store = useGameStore.getState()
    if (player === null || store.phase !== 'playing') {
      return
    }
    const tag = player.grounded ? player.groundTag : null
    const onStart = COURSES.find((course) => tag === PAD_TAG.start(course.id))
    const current = state.current
    if (onStart !== undefined) {
      if (current.run !== null) {
        current.run = null
        store.setCourseRun(null)
      }
      if (current.armed !== onStart.id) {
        current.armed = onStart.id
        store.toast(`${onStart.name}: leave the pad to start the clock.`)
        sound.play('beep')
      }
      return
    }
    if (current.armed !== null && current.run === null) {
      const course = COURSES.find((candidate) => candidate.id === current.armed)!
      current.run = { course: course.id, startedAt: runtime.time }
      current.armed = null
      store.setCourseRun({ courseId: course.record, startedAt: runtime.time })
      sound.play('beep', { pitch: 1.5 })
    }
    const run = current.run
    if (run === null) {
      return
    }
    const course = COURSES.find((candidate) => candidate.id === run.course)!
    const elapsed = runtime.time - run.startedAt
    if (tag === PAD_TAG.finish(course.id)) {
      current.run = null
      store.setCourseRun(null)
      const result = store.recordResult(course.record, elapsed)
      sound.play('success')
      store.toast(`${course.name}: ${formatSeconds(elapsed)}${result.isNewBest ? ' · new best!' : ''}`, 'success')
      return
    }
    const fellOnFoam = tag === FOAM_TAG
    const fellToFloor = player.grounded && player.position.y < 0.05 && elapsed > FLOOR_GRACE_SECONDS
    if (fellOnFoam || fellToFloor || elapsed > MAX_RUN_SECONDS) {
      current.run = null
      store.setCourseRun(null)
      if (elapsed <= MAX_RUN_SECONDS) {
        sound.play('fail')
        store.toast(`${course.name}: off the course! Back to the start pad to try again.`)
      }
      if (fellOnFoam && course.id === 'training') {
        const [x, y, z] = course.startPad
        placePlayer({ position: [x, y + 0.1, z], yaw: wingFrame('hobbies').yaw + 30 * DEG, pitch: 0 })
      }
    }
  })
  return null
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
      <torusGeometry args={[1.25, isNext ? 0.07 : 0.04, 6, 32]} />
    </mesh>
  )
}

function LapSystem() {
  const inside = useRef<number | null>(null)
  useFrame(() => {
    const player = runtime.player
    const store = useGameStore.getState()
    const lap = store.lap
    if (player === null || lap === null) {
      return
    }
    let current: number | null = null
    LAP_RINGS.forEach((ring, index) => {
      const angle = ring.angle * DEG
      const dx = player.position.x - ring.position[0]
      const dz = player.position.z - ring.position[2]
      const along = dx * Math.cos(angle) + dz * Math.sin(angle)
      const radial = dx * Math.sin(angle) - dz * Math.cos(angle)
      if (Math.abs(along) < 0.7 && Math.abs(radial) < 1.3 && player.position.y < 2.6) {
        current = index
      }
    })
    const entered = current !== null && current !== inside.current
    inside.current = current
    if (!entered || current !== lap.nextCheckpoint) {
      return
    }
    const ring: number = current
    if (ring === 0) {
      if (lap.startedAt !== null) {
        const seconds = runtime.time - lap.startedAt
        const result = store.recordResult('lap', seconds)
        sound.play('success')
        store.toast(`Lap: ${formatSeconds(seconds)}${result.isNewBest ? ' · new best!' : ''}`, 'success')
      } else {
        sound.play('beep', { pitch: 1.5 })
      }
      store.setLap({ nextCheckpoint: 1, startedAt: runtime.time })
      return
    }
    sound.play('beep')
    store.setLap({ nextCheckpoint: (ring + 1) % LAP_RINGS.length, startedAt: lap.startedAt })
  })
  return null
}
