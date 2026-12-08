import { useFrame, useThree } from '@react-three/fiber'
import { useEffect, useRef } from 'react'
import { Vector3, type PerspectiveCamera } from 'three'
import { markFirstFrame } from '../../boot/fallback'
import { useGameStore, type TravelRequest } from '../../state/gameStore'
import { onTampered } from '../../state/integrity'
import { ClockReferee } from '../anticheat/clockReferee'
import { MovementReferee } from '../anticheat/movementReferee'
import { sound } from '../audio/sound'
import { consumeJump, consumeLook, readMoveIntent, STILL } from '../input/input'
import { ATRIUM_VIEWPOINT, polar, SPAWN, wingEntranceViewpoint, zoneAt, type Viewpoint } from '../layout'
import { clampFrameDelta, PITCH_LIMIT, placePlayer, runtime } from '../runtime'
import { TOUR_STOPS } from './tour'
import { clearTarget, refreshTarget } from './interaction'
import { updateVisibleZones } from './zones'

/** Radians of turn per pixel of mouse movement, and per pixel of touch drag. */
const MOUSE_LOOK = 0.0022
const TOUCH_LOOK = 0.0048
const TARGET_REFRESH_SECONDS = 0.05
/** Feet below this have fallen out of the lab (through a gap in the floor, or a console edit). */
const FELL_OUT_OF_WORLD_Y = -15
const FADE_SECONDS = 0.22
const WALK_STRIDE = 1.6
const SPRINT_STRIDE = 2.1

const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches

/** Shown once, the first time the anti-cheat referees catch something this visit. */
export const TAMPERED_MESSAGE = "Anti-cheat: that wasn't possible in this game, so records are off until you reload."

/**
 * The per-frame heartbeat of the lab: reads input, moves the player, places the camera, decides which zones to draw,
 * aims at interactables, and runs fades for travel. Activities (climbing, curls) take the camera over while active.
 */
export function GameLoop() {
  const camera = useThree((state) => state.camera) as PerspectiveCamera
  const gl = useThree((state) => state.gl)
  const size = useThree((state) => state.size)
  const loop = useRef({
    targetTimer: 0,
    firstFrameSent: false,
    bobPhase: 0,
    dip: 0,
    stepDistance: 0,
    travel: null as { viewpoint: Viewpoint; fadingIn: boolean; onArrive: (() => void) | null } | null,
    clock: new ClockReferee(),
  })

  useEffect(() => {
    runtime.camera = camera
    camera.rotation.order = 'YXZ'
  }, [camera])

  useEffect(() => {
    // Keep a similar sideways view on narrow (portrait) screens by widening the vertical field of view.
    const aspect = size.width / Math.max(1, size.height)
    const horizontalFov = 86 * (Math.PI / 180)
    const verticalFov = aspect >= 1.3 ? 70 : Math.min(98, (2 * Math.atan(Math.tan(horizontalFov / 2) / aspect) * 180) / Math.PI)
    camera.fov = verticalFov
    camera.updateProjectionMatrix()
  }, [camera, size.width, size.height])

  useEffect(() => {
    const player = runtime.player
    if (player === null) {
      return
    }
    player.onJump = () => sound.play('jump')
    player.onLand = (impact) => {
      if (impact > 2.5) {
        sound.play('land', { volume: Math.min(1, impact / 9) })
        loop.current.dip = reducedMotion ? 0 : Math.min(0.2, impact * 0.018)
      }
    }
  }, [])

  useEffect(() => {
    const player = runtime.player
    if (player === null) {
      return
    }
    // The referee judges every physics step the player takes; the game's own moves go through placePlayer.
    const referee = new MovementReferee(player)
    runtime.referee = referee
    const stopJudging = player.addStepListener(() => referee.judgeStep())
    const stopNotice = onTampered(() => useGameStore.getState().toast(TAMPERED_MESSAGE))
    return () => {
      stopJudging()
      stopNotice()
      runtime.referee = null
    }
  }, [])

  useFrame((_, rawDelta) => {
    loop.current.clock.observe(rawDelta, Date.now(), document.hidden)
    const delta = clampFrameDelta(rawDelta)
    const state = useGameStore.getState()
    const player = runtime.player
    runtime.time += delta
    runtime.frames += 1
    runtime.renderStats.calls = gl.info.render.calls
    runtime.renderStats.triangles = gl.info.render.triangles
    if (!loop.current.firstFrameSent) {
      loop.current.firstFrameSent = true
      requestAnimationFrame(() => markFirstFrame())
    }
    if (player === null) {
      return
    }

    if (state.phase === 'start') {
      attractCamera(camera, runtime.time)
      updateVisibleZones('hub')
      return
    }

    runTravel(loop.current, state.consumeTravel(), delta)

    const overlayOpen = state.overlay !== null
    const look = consumeLook()
    if (!overlayOpen && state.activity === null) {
      const sensitivity = (state.isTouch ? TOUCH_LOOK : MOUSE_LOOK) * state.settings.lookSensitivity
      runtime.look.yaw -= look.x * sensitivity
      runtime.look.pitch = Math.max(-PITCH_LIMIT, Math.min(PITCH_LIMIT, runtime.look.pitch - look.y * sensitivity))
    }

    if (state.activity === null) {
      if (consumeJump() && !overlayOpen) {
        player.requestJump()
      }
      player.setRunningShoes(state.shoesOn)
      const intent = overlayOpen || loop.current.travel !== null ? STILL : readMoveIntent()
      player.update(delta, intent, runtime.look.yaw)
      // Written as "not at or above" so a NaN height, which fails every comparison, also counts as out of the world.
      if (!(player.position.y >= FELL_OUT_OF_WORLD_Y) || !Number.isFinite(player.position.x + player.position.z)) {
        console.warn('lab.player.fellOutOfWorld', { ...player.position })
        placePlayer(SPAWN)
      }
      placeCamera(camera, loop.current, delta, intent.sprint)
    } else {
      consumeJump()
    }

    const zone = zoneAt(player.position.x, player.position.z)
    state.setZone(zone)
    updateVisibleZones(zone)

    loop.current.targetTimer += delta
    if (loop.current.targetTimer >= TARGET_REFRESH_SECONDS) {
      loop.current.targetTimer = 0
      if (overlayOpen || state.mapOpen || state.activity !== null || loop.current.travel !== null) {
        clearTarget()
      } else {
        const direction = camera.getWorldDirection(scratchDirection)
        refreshTarget([camera.position.x, camera.position.y, camera.position.z], [direction.x, direction.y, direction.z])
      }
    }
  })

  return null
}

const scratchDirection = new Vector3()

function placeCamera(
  camera: PerspectiveCamera,
  loop: { bobPhase: number; dip: number; stepDistance: number },
  delta: number,
  sprinting: boolean,
): void {
  const player = runtime.player!
  const speed = Math.hypot(player.velocity.x, player.velocity.z)
  let bob = 0
  if (player.grounded && speed > 0.5) {
    loop.bobPhase += (speed * delta * Math.PI) / WALK_STRIDE
    bob = reducedMotion ? 0 : Math.sin(loop.bobPhase * 2) * 0.03 * Math.min(1, speed / 4.5)
    loop.stepDistance += speed * delta
    const stride = sprinting ? SPRINT_STRIDE : WALK_STRIDE
    if (loop.stepDistance >= stride) {
      loop.stepDistance = 0
      sound.play('step', { pitch: 0.85 + Math.random() * 0.3, volume: sprinting ? 1 : 0.75 })
    }
  }
  loop.dip *= Math.exp(-9 * delta)
  const position = player.renderPosition
  camera.position.set(position.x, position.y + player.tuning.eyeHeight + bob - loop.dip, position.z)
  camera.rotation.set(runtime.look.pitch, runtime.look.yaw, 0)
}

/** The slow fly-around behind the start screen. */
function attractCamera(camera: PerspectiveCamera, time: number): void {
  const angle = 150 + time * 4
  const [x, y, z] = polar(angle, 8.6, 3.3)
  const [tx, ty, tz] = polar(angle + 140, 7, 2.6)
  camera.position.set(x, y, z)
  camera.lookAt(tx, ty, tz)
}

function viewpointFor(travel: TravelRequest): { viewpoint: Viewpoint; onArrive: (() => void) | null } {
  switch (travel.kind) {
    case 'atrium':
      return { viewpoint: ATRIUM_VIEWPOINT, onArrive: null }
    case 'wing':
      return { viewpoint: wingEntranceViewpoint(travel.wing), onArrive: null }
    case 'tour': {
      const stop = TOUR_STOPS[travel.stop]
      return stop === undefined ? { viewpoint: ATRIUM_VIEWPOINT, onArrive: null } : { viewpoint: stop.viewpoint, onArrive: stop.open }
    }
  }
}

/** Fades to black, moves the player, and fades back in. */
function runTravel(
  loop: { travel: { viewpoint: Viewpoint; fadingIn: boolean; onArrive: (() => void) | null } | null },
  request: TravelRequest | null,
  delta: number,
): void {
  if (request !== null) {
    const { viewpoint, onArrive } = viewpointFor(request)
    loop.travel = { viewpoint, fadingIn: false, onArrive }
    runtime.traveling = true
    sound.play('whoosh')
    console.info('lab.travel.started', { request })
  }
  const travel = loop.travel
  if (travel === null) {
    return
  }
  const step = delta / FADE_SECONDS
  if (!travel.fadingIn) {
    runtime.fade = Math.min(1, runtime.fade + step)
    if (runtime.fade >= 1) {
      placePlayer(travel.viewpoint)
      travel.fadingIn = true
      travel.onArrive?.()
    }
    return
  }
  runtime.fade = Math.max(0, runtime.fade - step)
  if (runtime.fade <= 0) {
    loop.travel = null
    runtime.traveling = false
  }
}
