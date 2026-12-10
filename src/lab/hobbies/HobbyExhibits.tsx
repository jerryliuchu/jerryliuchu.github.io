import { useFrame, useThree } from '@react-three/fiber'
import { useEffect, useMemo, useRef, useSyncExternalStore } from 'react'
import { MeshBasicMaterial, Object3D, Vector3, type Group, type InstancedMesh, type Mesh } from 'three'
import { hobbyStation, HOBBIES } from '../../content'
import { displayText } from '../../content/placeholder'
import type { HobbyStationId } from '../../content/schema'
import { useGameStore, type ClimbRoute } from '../../state/gameStore'
import { isTampered } from '../../state/integrity'
import { sound } from '../audio/sound'
import { consumeAction, consumeExit, input } from '../input/input'
import { openPanel } from '../input/pointerLock'
import { toWorld, WINGS, wingFrame } from '../layout'
import { currentPage, notebookSnapshot, PAGE_HEIGHT, PAGE_WIDTH, readNotebook, showsLegacyDrawing, subscribeNotebook, visibleActions } from '../notebook'
import { InkLayer, PAPER_COLOR } from '../notebookInk'
import { HOBBY_PLACES } from '../placements'
import { clampFrameDelta, placePlayer, runtime } from '../runtime'
import { drawWrapped, FONT } from '../textures/canvas'
import { CanvasPanel } from '../textures/CanvasPanel'
import { drawPlaque, drawSign } from '../textures/signs'
import { usePalette } from '../world/usePalette'
import { formatRecord, STATION_RECORDS } from '../ui/records'
import { glowMaterial, InteractableOnly, solidMaterial, WingSpace, wingBox } from '../exhibits/common'
import { activityRuntime } from './activityRuntime'
import { aimShotFromWorld, BACK_WALL_Z, BALL_RADIUS, predictShotPath, type ShotAim } from './basketball'
import { basketballGame, jumpShotTiming, MAX_LOOSE_BALLS, MIN_SHOT_DISTANCE, type BasketballEvent, type MissReason } from './basketballGame'
import { holdPosition, moveProgress, ROUTE_ORDER, ROUTES, startClimb, stepClimb, type Hand } from './climbing'
import { startCurl, stepCurl } from './curl'
import { collectCore } from '../systems/Challenges'

const ACCENT = WINGS.hobbies.color
const FRAME = wingFrame('hobbies')
const ZONE = 'wing:hobbies' as const

/** The Training Facility: five playable hobby stations, their plaques, and the intro sign. */
export function HobbyExhibits() {
  return (
    <>
      <WingSpace wing="hobbies">
        <IntroSign />
        {HOBBIES.stations.map((station) => (
          <StationPlaque key={station.id} station={station.id} />
        ))}
        <ClimbingWall />
        <DumbbellStation />
        <ShoesBench />
        <Hoop />
        <NotebookDesk />
      </WingSpace>
      <ClimbSystem />
      <CurlSystem />
      <BasketballSystem />
    </>
  )
}

function IntroSign() {
  const { position, size } = HOBBY_PLACES.introSign
  return (
    <CanvasPanel
      pixels={[1000, 320]}
      size={size as [number, number]}
      position={position}
      rotation={[0, Math.PI, 0]}
      version="intro"
      draw={(context, width, height) => {
        drawSign(context, width, height * 0.55, { number: '04', title: 'Training Facility', subtitle: 'Hobbies · every station is playable', accent: ACCENT })
        context.fillStyle = '#0b1520'
        context.fillRect(0, height * 0.55, width, height * 0.45)
        context.font = `400 30px ${FONT.sans}`
        context.fillStyle = 'rgba(255,255,255,0.85)'
        drawWrapped(context, HOBBIES.intro, 40, height * 0.6, width - 80, 38, 3)
      }}
    />
  )
}

function StationPlaque({ station }: { station: HobbyStationId }) {
  const palette = usePalette()
  const details = hobbyStation(station)
  const bests = useGameStore((state) => state.bests)
  const placement = HOBBY_PLACES.plaques[station]
  const [x, , z] = placement.position
  const records = STATION_RECORDS[station]
  const body = [`${displayText(details.stat)}`, ...records.map((record) => `Your ${formatRecord(record, bests[record])}`)].join('\n')
  return (
    <>
      <group position={placement.position} rotation-y={placement.yaw}>
        <CanvasPanel
          pixels={[512, 400]}
          size={[0.72, 0.5625]}
          position={[0, 1.32, 0.08]}
          rotation={[-0.3, 0, 0]}
          lit
          version={body}
          draw={(context, width, height) => drawPlaque(context, width, height, { label: details.title, title: details.statLabel, body, accent: ACCENT }, palette)}
        />
      </group>
      <InteractableOnly
        id={`hobbies:plaque:${station}`}
        zone={ZONE}
        box={wingBox('hobbies', [x, 1.2, z], [0.9, 1.2, 0.9], placement.yaw)}
        label={`${details.title}: about & your bests`}
        onUse={() => {
          sound.play('beep')
          openPanel({ kind: 'info', topic: `station:${station}` })
        }}
      />
    </>
  )
}

// ── Climbing ───────────────────────────────────────────────────────────────────────────────────────────────────

/** A climb or a curl set starts only from free play: not during another game, nor while a fast travel moves the player. */
function canStartActivity(): boolean {
  return useGameStore.getState().activity === null && !runtime.traveling
}

function ClimbingWall() {
  return (
    <>
      {ROUTE_ORDER.map((route) =>
        ROUTES[route].holds.map((hold, index) => (
          <ClimbingHold key={`${route}:${index}`} route={route} index={index} position={holdPosition(hold)} />
        )),
      )}
      {ROUTE_ORDER.map((route) => {
        const [x, y, z] = holdPosition(ROUTES[route].holds[0]!)
        return (
          <InteractableOnly
            key={route}
            id={`hobbies:climb:${route}`}
            zone={ZONE}
            box={wingBox('hobbies', [x, y - 0.2, z + 0.3], [1.1, 1.6, 0.8])}
            label={`Climb the ${route} route`}
            enabled={canStartActivity}
            onUse={() => beginClimb(route)}
          />
        )
      })}
    </>
  )
}

function ClimbingHold({ route, index, position }: { route: ClimbRoute; index: number; position: [number, number, number] }) {
  const mesh = useRef<Mesh>(null)
  const base = useMemo(() => solidMaterial(ROUTES[route].color), [route])
  const lit = useMemo(() => glowMaterial(ROUTES[route].color), [route])
  useFrame(() => {
    const climb = activityRuntime.climb
    if (mesh.current === null) {
      return
    }
    const isNext = climb !== null && climb.route === route && index === climb.hold + 1
    mesh.current.material = isNext ? lit : base
    mesh.current.scale.setScalar(isNext ? 1.25 + Math.sin(runtime.time * 8) * 0.08 : 1)
  })
  const size = index === 0 || index === ROUTES[route].holds.length - 1 ? 0.13 : 0.1
  return (
    <mesh ref={mesh} position={position} rotation={[index, index * 2, 0]} material={base}>
      <dodecahedronGeometry args={[size, 0]} />
    </mesh>
  )
}

function beginClimb(route: ClimbRoute): void {
  activityRuntime.climb = startClimb(route)
  useGameStore.getState().setActivity({ kind: 'climb', route })
  useGameStore.getState().toast(`${capitalize(route)} route: press the hand each glowing hold needs. Watch your grip!`)
  sound.play('click')
  console.info('lab.climb.started', { route })
}

function capitalize(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1)
}

/** Drives the camera and the climbing game while a climb is on. */
function ClimbSystem() {
  const camera = useThree((state) => state.camera)
  const previousKeys = useRef({ left: false, right: false })
  useFrame((_, rawDelta) => {
    const climb = activityRuntime.climb
    if (climb === null) {
      return
    }
    const delta = clampFrameDelta(rawDelta)
    const leftHeld = input.keys.has('KeyA') || input.keys.has('ArrowLeft')
    const rightHeld = input.keys.has('KeyD') || input.keys.has('ArrowRight')
    let pressed: Hand | null = activityRuntime.touchHand
    activityRuntime.touchHand = null
    if (leftHeld && !previousKeys.current.left) {
      pressed = 'left'
    } else if (rightHeld && !previousKeys.current.right) {
      pressed = 'right'
    }
    previousKeys.current = { left: leftHeld, right: rightHeld }
    consumeAction()

    if (consumeExit()) {
      endClimb('left')
      return
    }
    const overlayOpen = useGameStore.getState().overlay !== null
    const event = overlayOpen ? null : stepClimb(climb, delta, pressed)
    if (event === 'moved') {
      sound.play('click')
    } else if (event === 'slipped') {
      sound.play('miss')
    } else if (event === 'topped') {
      endClimb('topped')
      return
    } else if (event === 'fell') {
      endClimb('fell')
      return
    }

    // The camera rests just below the current hold, leaning back from the wall, easing toward the next hold.
    const holds = ROUTES[climb.route].holds
    const from = holdPosition(holds[Math.max(0, climb.hold - 1)]!)
    const to = holdPosition(holds[climb.hold]!)
    const progress = moveProgress(climb)
    const t = progress * progress * (3 - 2 * progress)
    const local: [number, number, number] = [from[0] + (to[0] - from[0]) * t, from[1] + (to[1] - from[1]) * t - 0.25, from[2] + 0.85]
    const world = toWorld(FRAME, local)
    camera.position.set(world[0], world[1], world[2])
    camera.rotation.set(0.32, FRAME.yaw, 0)
  })
  return null
}

/** Ends the climb: drops the player onto the crash mat and, after a top-out, records the time and awards the core. */
export function endClimb(reason: 'topped' | 'fell' | 'left'): void {
  const climb = activityRuntime.climb
  activityRuntime.climb = null
  const store = useGameStore.getState()
  store.setActivity(null)
  if (climb === null) {
    return
  }
  const hold = ROUTES[climb.route].holds[climb.hold]!
  const [x] = holdPosition(hold)
  const standOn = toWorld(FRAME, [x, HOBBY_PLACES.crashMat.top, HOBBY_PLACES.crashMat.maxZ - 1.0])
  placePlayer({ position: standOn, yaw: FRAME.yaw, pitch: 0.35 })
  console.info('lab.climb.ended', { route: climb.route, reason, hold: climb.hold, elapsed: climb.elapsed, movedAt: climb.movedAt })
  if (reason === 'topped') {
    // The move onto the top hold ends the climb, so its time is the climb's time.
    const climbSeconds = climb.movedAt
    const result = store.recordResult(`climb:${climb.route}`, climbSeconds)
    sound.play('success')
    store.toast(`Topped out on ${climb.route} in ${climbSeconds.toFixed(1)} s${result.isNewBest ? ' · new best!' : ''}`, 'success')
    collectCore('core:climbing')
  } else if (reason === 'fell') {
    sound.play('land')
    store.toast('Pumped out! Shake out your arms and try again.')
  }
}

// ── Lifting ────────────────────────────────────────────────────────────────────────────────────────────────────

function DumbbellStation() {
  const activity = useGameStore((state) => state.activity)
  const home = HOBBY_PLACES.dumbbellHome
  return (
    <>
      <group position={home} visible={activity?.kind !== 'curl'}>
        <Dumbbell />
      </group>
      <InteractableOnly
        id="hobbies:dumbbell"
        zone={ZONE}
        box={wingBox('hobbies', [home[0], home[1], home[2]], [1.2, 0.9, 1.4])}
        label="Pick up the dumbbell: 30-second curl set"
        enabled={canStartActivity}
        onUse={beginCurlSet}
      />
    </>
  )
}

function beginCurlSet(): void {
  activityRuntime.curl = startCurl()
  useGameStore.getState().setActivity({ kind: 'curl' })
  useGameStore.getState().toast('One press each time the marker crosses the green. A miss costs the next pass. Go!')
  sound.play('click')
  console.info('lab.curl.started')
}

function Dumbbell() {
  const palette = usePalette()
  const plate = solidMaterial(palette.rubber)
  const bar = solidMaterial(palette.metal)
  return (
    <group rotation-y={Math.PI / 2}>
      <mesh rotation-z={Math.PI / 2} material={bar}>
        <cylinderGeometry args={[0.025, 0.025, 0.42, 8]} />
      </mesh>
      {[-0.17, 0.17].map((x) => (
        <mesh key={x} position-x={x} rotation-z={Math.PI / 2} material={plate}>
          <cylinderGeometry args={[0.09, 0.09, 0.09, 12]} />
        </mesh>
      ))}
    </group>
  )
}

/** Runs the curl set, and holds a dumbbell in front of the camera that lifts with each rep. */
function CurlSystem() {
  const camera = useThree((state) => state.camera)
  const viewModel = useRef<Group>(null)
  const offset = useMemo(() => new Vector3(), [])
  useFrame((_, rawDelta) => {
    const curl = activityRuntime.curl
    if (viewModel.current !== null) {
      viewModel.current.visible = curl !== null
    }
    if (curl === null) {
      return
    }
    const delta = clampFrameDelta(rawDelta)
    if (consumeExit()) {
      finishCurl(false)
      return
    }
    const overlayOpen = useGameStore.getState().overlay !== null
    const event = overlayOpen ? null : stepCurl(curl, delta, consumeAction())
    if (event === 'rep') {
      sound.play('rep')
    } else if (event === 'miss') {
      sound.play('miss')
    } else if (event === 'done') {
      finishCurl(true)
      return
    }
    if (viewModel.current !== null) {
      const lift = curl.sinceRep < 0.5 ? Math.sin((curl.sinceRep / 0.5) * Math.PI) : 0
      offset.set(0.32, -0.42 + lift * 0.22, -0.7)
      viewModel.current.position.copy(camera.position).add(offset.applyQuaternion(camera.quaternion))
      viewModel.current.quaternion.copy(camera.quaternion)
      viewModel.current.rotateX(-lift * 0.9)
    }
  })
  return (
    <group ref={viewModel} visible={false}>
      <Dumbbell />
    </group>
  )
}

function finishCurl(completed: boolean): void {
  const curl = activityRuntime.curl
  activityRuntime.curl = null
  const store = useGameStore.getState()
  store.setActivity(null)
  if (curl === null) {
    return
  }
  console.info('lab.curl.ended', { completed, reps: curl.reps, misses: curl.misses, elapsed: curl.elapsed })
  if (!completed) {
    return
  }
  const result = store.recordResult('curl', curl.reps)
  sound.play('success')
  store.toast(`Set done: ${curl.reps} reps${result.isNewBest ? ' · new best!' : ''}`, 'success')
}

// ── Running ────────────────────────────────────────────────────────────────────────────────────────────────────

function ShoesBench() {
  const palette = usePalette()
  const shoesOn = useGameStore((state) => state.shoesOn)
  const [x, y, z] = HOBBY_PLACES.shoes
  return (
    <>
      <group position={[x, y, z]} visible={!shoesOn}>
        {[-0.14, 0.14].map((offset) => (
          <group key={offset} position-x={offset} rotation-y={offset * 1.5}>
            <mesh position-y={0.05} material={solidMaterial('#f4f7fa')}>
              <boxGeometry args={[0.12, 0.1, 0.3]} />
            </mesh>
            <mesh position-y={0.012} material={glowMaterial(ACCENT)}>
              <boxGeometry args={[0.13, 0.025, 0.31]} />
            </mesh>
            <mesh position={[0, 0.11, -0.06]} material={solidMaterial(palette.trim)}>
              <boxGeometry args={[0.1, 0.04, 0.12]} />
            </mesh>
          </group>
        ))}
      </group>
      <InteractableOnly
        id="hobbies:shoes"
        zone={ZONE}
        box={wingBox('hobbies', [x, 0.6, z], [1.8, 1.2, 1])}
        label={shoesOn ? 'Take the running shoes off' : 'Put on the running shoes (1.6× speed)'}
        onUse={() => {
          const store = useGameStore.getState()
          store.setShoesOn(!shoesOn)
          sound.play(shoesOn ? 'click' : 'success')
          store.toast(shoesOn ? 'Shoes off.' : 'Shoes on: 1.6× speed! Run a lap of the atrium through the glowing rings.', shoesOn ? 'info' : 'success')
        }}
      />
    </>
  )
}

// ── Basketball ─────────────────────────────────────────────────────────────────────────────────────────────────

/** The part of the shooting arc (MIN_SHOT_DISTANCE around the rim) that is in front of the wall behind the hoop. */
const SHOOTING_ARC_BEHIND_RIM = Math.asin(Math.min(1, (HOBBY_PLACES.hoop.rim[2] - BACK_WALL_Z) / MIN_SHOT_DISTANCE))
const BALL_ORANGE = '#ff7a1a'

function Hoop() {
  const palette = usePalette()
  const holding = useGameStore((state) => state.holdingBall)
  const { rim, rimRadius } = HOBBY_PLACES.hoop
  const [rackX, , rackZ] = HOBBY_PLACES.ballRack.position
  const orange = solidMaterial(BALL_ORANGE)
  return (
    <>
      {/* Shots count from outside this arc. Flat on the floor, just above the court lines and the key. */}
      <mesh position={[rim[0], 0.018, rim[2]]} rotation-x={-Math.PI / 2} material={solidMaterial(palette.courtLine)}>
        <ringGeometry
          args={[MIN_SHOT_DISTANCE - 0.03, MIN_SHOT_DISTANCE + 0.03, 64, 1, Math.PI - SHOOTING_ARC_BEHIND_RIM, Math.PI + 2 * SHOOTING_ARC_BEHIND_RIM]}
        />
      </mesh>
      <mesh position={rim} rotation-x={Math.PI / 2} material={orange}>
        <torusGeometry args={[rimRadius, 0.018, 6, 24]} />
      </mesh>
      <mesh position={[rim[0], rim[1] - 0.22, rim[2]]} material={solidMaterial('#f4f7fa')}>
        <cylinderGeometry args={[rimRadius * 0.98, rimRadius * 0.62, 0.42, 12, 1, true]} />
      </mesh>
      <mesh position={[rim[0], rim[1], rim[2] - 0.25]} material={solidMaterial(palette.metal)}>
        <boxGeometry args={[0.06, 0.04, 0.24]} />
      </mesh>
      {[0, 1, 2].map((index) => (
        <mesh key={index} position={[rackX, 1.0 + BALL_RADIUS, rackZ - 0.4 + index * 0.4]} visible={index !== 1 || !holding} material={orange}>
          <sphereGeometry args={[BALL_RADIUS, 14, 10]} />
        </mesh>
      ))}
      <InteractableOnly
        id="hobbies:ball"
        zone={ZONE}
        box={wingBox('hobbies', [rackX, 1.0, rackZ], [1.2, 1.4, 1.8])}
        label={holding ? 'Put the ball back' : 'Pick up a basketball'}
        onUse={() => {
          const store = useGameStore.getState()
          // The game notices the ball going down on its next frame, and ends the streak (see BasketballGame).
          store.setHoldingBall(!holding)
          sound.play('bounce')
          if (!holding) {
            store.toast('Hold E to charge, release to shoot. From the dashed line, jump and release together for a 3!')
          }
        }}
      />
      <ClearBallsButton />
    </>
  )
}

/** A button on the wall by the rack that takes away the balls left lying on the court. */
function ClearBallsButton() {
  const palette = usePalette()
  const { position, yaw } = HOBBY_PLACES.clearBallsButton
  return (
    <>
      <group position={position} rotation-y={yaw}>
        <mesh material={solidMaterial(palette.trim)}>
          <boxGeometry args={[0.36, 0.36, 0.04]} />
        </mesh>
        <mesh position-z={0.04} rotation-x={Math.PI / 2} material={glowMaterial('#ff5a5a')}>
          <cylinderGeometry args={[0.1, 0.1, 0.05, 20]} />
        </mesh>
        <CanvasPanel
          pixels={[256, 64]}
          size={[0.5, 0.125]}
          position={[0, 0.3, 0.025]}
          version="clear-balls"
          draw={(context, width, height) => {
            context.fillStyle = '#0b1520'
            context.fillRect(0, 0, width, height)
            context.font = `700 30px ${FONT.mono}`
            context.fillStyle = '#ffffff'
            context.textAlign = 'center'
            context.textBaseline = 'middle'
            context.fillText('CLEAR BALLS', width / 2, height / 2)
          }}
        />
      </group>
      <InteractableOnly
        id="hobbies:clear-balls"
        zone={ZONE}
        box={wingBox('hobbies', position, [0.6, 0.8, 0.6], yaw)}
        label="Clear the balls off the court"
        onUse={clearCourt}
      />
    </>
  )
}

/** Takes away the loose balls (from the wall button or the touch HUD's button). */
export function clearCourt(): void {
  const cleared = basketballGame.clearBalls()
  sound.play('click')
  useGameStore.getState().toast(cleared === 0 ? 'The court is already clear.' : `Cleared ${cleared} ball${cleared === 1 ? '' : 's'}.`)
}

/** Every ball the game has on the court (the shot in play and the loose ones), drawn as instances of one mesh. */
const MAX_BALLS_DRAWN = MAX_LOOSE_BALLS + 1
/**
 * The shot guide: this many dots at most, this far apart along the path, starting this far out from the hand so the
 * nearest dots don't loom over the view.
 */
const GUIDE_DOTS = 48
const GUIDE_DOT_SPACING = 0.3
const GUIDE_START = 1.2

/**
 * Feeds the basketball game (basketballGame.ts) each frame, and shows what it reports: sounds, toasts, the record,
 * the balls on the court, the ball in hand, and the dotted shot guide. The game's state stays in that module, never in
 * this component's refs.
 */
function BasketballSystem() {
  const camera = useThree((state) => state.camera)
  const handBall = useRef<Mesh>(null)
  const balls = useRef<InstancedMesh>(null)
  const guide = useRef<InstancedMesh>(null)
  const offset = useMemo(() => new Vector3(), [])
  const placement = useMemo(() => new Object3D(), [])
  const orange = useMemo(() => solidMaterial(BALL_ORANGE), [])
  const dotMaterial = useMemo(() => new MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.85, toneMapped: false }), [])
  useEffect(() => () => dotMaterial.dispose(), [dotMaterial])

  useFrame((_, rawDelta) => {
    const store = useGameStore.getState()
    if (store.holdingBall && (store.zone !== ZONE || consumeExit())) {
      store.setHoldingBall(false)
    }
    const holding = useGameStore.getState().holdingBall
    const events = basketballGame.update({
      delta: clampFrameDelta(rawDelta),
      holding,
      inWing: store.zone === ZONE,
      paused: store.overlay !== null,
      useHeld: input.useHeld,
      progressEpoch: store.progressEpoch,
      tampered: isTampered(),
      aim: currentShotAim,
      secondsSinceJump: currentSecondsSinceJump,
    })
    for (const event of events) {
      showBasketballEvent(event)
    }

    if (balls.current !== null) {
      const positions = basketballGame.ballPositions
      balls.current.count = positions.length
      positions.forEach((position, index) => {
        placement.position.set(...toWorld(FRAME, [...position]))
        placement.updateMatrix()
        balls.current!.setMatrixAt(index, placement.matrix)
      })
      balls.current.instanceMatrix.needsUpdate = true
    }
    if (guide.current !== null) {
      showShotGuide(guide.current, placement, holding && store.settings.shotGuide && basketballGame.charging)
    }
    if (handBall.current !== null) {
      handBall.current.visible = holding && basketballGame.cooldown < 0.6
      if (handBall.current.visible) {
        const pull = basketballGame.charging ? basketballGame.charge * 0.12 : 0
        offset.set(0.18, -0.32 + pull * 0.5, -0.55 + pull).applyQuaternion(camera.quaternion)
        handBall.current.position.copy(camera.position).add(offset)
      }
    }
  })

  return (
    <>
      <mesh ref={handBall} visible={false} material={orange}>
        <sphereGeometry args={[BALL_RADIUS, 16, 12]} />
      </mesh>
      {/* Instances move around the whole court, so the mesh's own bounds (at the origin) can't be used to cull it. */}
      <instancedMesh ref={balls} args={[undefined, undefined, MAX_BALLS_DRAWN]} material={orange} frustumCulled={false}>
        <sphereGeometry args={[BALL_RADIUS, 16, 12]} />
      </instancedMesh>
      <instancedMesh ref={guide} args={[undefined, undefined, GUIDE_DOTS]} material={dotMaterial} frustumCulled={false}>
        <sphereGeometry args={[0.022, 8, 6]} />
      </instancedMesh>
    </>
  )
}

/**
 * Lays the guide's dots along the path the charging shot would take if released now, including any jump-shot boost
 * the release would get, so the arc grows with the power and jumps out when a jump shot is timed right.
 */
function showShotGuide(dots: InstancedMesh, placement: Object3D, visible: boolean): void {
  const aim = visible ? currentShotAim() : null
  if (aim === null) {
    dots.count = 0
    return
  }
  const path = predictShotPath(aim, basketballGame.charge, jumpShotTiming(currentSecondsSinceJump()))
  let count = 0
  let travelled = 0
  let sinceDot = GUIDE_DOT_SPACING
  for (let index = 1; index < path.length && count < GUIDE_DOTS; index++) {
    const from = path[index - 1]!
    const to = path[index]!
    const step = Math.hypot(to[0] - from[0], to[1] - from[1], to[2] - from[2])
    travelled += step
    sinceDot += step
    if (travelled >= GUIDE_START && sinceDot >= GUIDE_DOT_SPACING) {
      sinceDot = 0
      placement.position.set(...toWorld(FRAME, to))
      placement.updateMatrix()
      dots.setMatrixAt(count, placement.matrix)
      count += 1
    }
  }
  dots.count = count
  dots.instanceMatrix.needsUpdate = true
}

/**
 * The shot from where the player really stands and looks. It's read from the player and the look angles rather
 * than from the camera, which anything holding the three.js scene can move.
 */
function currentShotAim(): ShotAim | null {
  const player = runtime.player
  if (player === null) {
    return null
  }
  const { x, y, z } = player.renderPosition
  return aimShotFromWorld([x, y + player.tuning.eyeHeight, z], runtime.look.yaw, runtime.look.pitch)
}

/**
 * How long ago the player took off in a jump. A jump pressed this frame takes off later in the same frame (the game
 * loop runs after this system), so a release pressed together with it counts as right at take-off.
 */
function currentSecondsSinceJump(): number | null {
  const player = runtime.player
  if (player === null) {
    return null
  }
  if (input.jumpRequested && player.grounded) {
    return 0
  }
  return player.secondsSinceJump
}

function showBasketballEvent(event: BasketballEvent): void {
  const store = useGameStore.getState()
  switch (event.kind) {
    case 'released':
      sound.play('swish', { volume: 0.3 })
      if (event.jump !== null && event.jump.timing > 0.5) {
        // A well-timed jump shot gets a little extra whoosh.
        sound.play('swish', { volume: 0.5, pitch: 1.4 })
      }
      return
    case 'made': {
      const result = store.recordResult('basketball', event.streak)
      sound.play('swish')
      const shot = event.points === 3 ? 'Swish! 3-pointer!' : 'Swish!'
      store.toast(`${shot} Streak: ${event.streak}${result.isNewBest && event.streak > 1 ? ' · new best!' : ''}`, 'success')
      return
    }
    case 'missed': {
      const text = missText(event.reason, event.streakLost)
      if (text !== null) {
        store.toast(text)
      }
      return
    }
    case 'streakEnded':
      if (event.reason === 'putDown' && event.streakLost > 0) {
        store.toast('Ball down. Streak reset.')
      }
      return
    case 'hit':
      sound.play(event.surface === 'rim' ? 'rim' : 'bounce', { volume: event.surface === 'rim' ? 0.6 : 0.5 })
      return
  }
}

/** The toast for a miss: always for a ball that went through but doesn't count, otherwise only if it cost a streak. */
function missText(reason: MissReason, streakLost: number): string | null {
  const reset = streakLost > 0 ? ' Streak reset.' : ''
  switch (reason) {
    case 'fromBelow':
      return `No basket from under the hoop.${reset}`
    case 'behindBoard':
      return `No basket from behind the board.${reset}`
    case 'tooClose':
      return `Too close to count: shoot from outside the arc.${reset}`
    case 'replaced':
      return streakLost > 0 ? 'Too quick! Wait for each shot to come down. Streak reset.' : null
    case 'floor':
    case 'rest':
    case 'expired':
      return streakLost > 0 ? 'Missed. Streak reset.' : null
  }
}

// ── Languages ──────────────────────────────────────────────────────────────────────────────────────────────────

/** The desk notebook's texture, and its right-hand page, where the open page's ink is shown. */
const DESK_PIXELS: [number, number] = [768, 512]
const DESK_PAGE = { left: DESK_PIXELS[0] / 2 + 16, top: 30, width: DESK_PIXELS[0] / 2 - 40 }
const DESK_PAGE_HEIGHT = (DESK_PAGE.width * PAGE_HEIGHT) / PAGE_WIDTH

interface DeskInk {
  canvas: HTMLCanvasElement
  context: CanvasRenderingContext2D | null
  layer: InkLayer
}

/**
 * The page's ink on its own canvas, so eraser strokes don't cut through the paper. It is kept between redraws: a new
 * stroke is added to it, and only a different page (or undo, or clear) replays every stroke. The canvas is made on the
 * first draw, so rendering the desk itself never touches the DOM.
 */
function useDeskInk(): () => DeskInk {
  const ink = useRef<DeskInk | null>(null)
  return () => {
    if (ink.current === null) {
      const canvas = document.createElement('canvas')
      canvas.width = Math.ceil(DESK_PAGE.width)
      canvas.height = Math.ceil(DESK_PAGE_HEIGHT)
      ink.current = { canvas, context: canvas.getContext('2d'), layer: new InkLayer(DESK_PAGE.width / PAGE_WIDTH) }
    }
    return ink.current
  }
}

/** The notebook on the desk shows the page left open in the notebook last saved (written in, or turned to). */
function NotebookDesk() {
  const snapshot = useSyncExternalStore(subscribeNotebook, notebookSnapshot)
  const notebook = useMemo(() => snapshot.notebook ?? readNotebook(snapshot.language), [snapshot])
  const page = currentPage(notebook)
  const pageNumber = notebook.currentPage + 1
  const drawing = showsLegacyDrawing(page) ? page.legacyDrawing : null
  const deskInk = useDeskInk()
  const [x, y, z] = HOBBY_PLACES.notebook
  const { yaw } = HOBBY_PLACES.notebookDesk
  useEffect(() => {
    console.info('lab.notebook.shown', { language: snapshot.language, page: pageNumber, strokes: visibleActions(page).length, hasLegacyDrawing: drawing !== null })
  }, [snapshot.language, pageNumber, page, drawing])
  return (
    <>
      <group position={[x, y, z]} rotation-y={yaw}>
        <mesh position-y={0.015} material={solidMaterial('#7a4b2a')}>
          <boxGeometry args={[0.78, 0.03, 0.52]} />
        </mesh>
        <CanvasPanel
          pixels={DESK_PIXELS}
          size={[0.74, 0.49]}
          position={[0, 0.032, 0]}
          rotation={[-Math.PI / 2, 0, 0]}
          lit
          version={`${snapshot.version}`}
          images={drawing === null ? [] : [drawing]}
          draw={(context, width, height, images) => {
            context.fillStyle = PAPER_COLOR
            context.fillRect(0, 0, width, height)
            context.fillStyle = 'rgba(0,0,0,0.12)'
            context.fillRect(width / 2 - 2, 0, 4, height)
            const ink = deskInk()
            if (ink.context !== null) {
              const picture = drawing === null ? null : (images.get(drawing) ?? null)
              ink.layer.draw(ink.context, visibleActions(page), picture)
              context.drawImage(ink.canvas, DESK_PAGE.left, DESK_PAGE.top)
            }
            // CanvasPanel reuses one context for every redraw, so text settings are set explicitly each time.
            context.font = `400 20px ${FONT.mono}`
            context.fillStyle = '#536273'
            context.textAlign = 'right'
            context.textBaseline = 'top'
            context.fillText(`p. ${pageNumber}`, width - 28, DESK_PAGE.top + DESK_PAGE_HEIGHT + 8)
            context.textAlign = 'left'
            context.fillStyle = '#1b2a3a'
            context.font = `600 34px ${FONT.handwriting}`
            context.textBaseline = 'top'
            const languages = HOBBIES.languages
            languages.forEach((language, index) => {
              context.fillText(`${language.nativeName}${language.inProgress ? ' …' : ''}`, 40, 60 + index * 70)
            })
            context.font = `400 22px ${FONT.mono}`
            context.fillStyle = '#536273'
            context.fillText('Open me and write!', 40, height - 70)
          }}
        />
      </group>
      <InteractableOnly
        id="hobbies:notebook"
        zone={ZONE}
        box={wingBox('hobbies', [x, y + 0.3, z], [1.4, 0.9, 1.4])}
        label="Write in the language notebook"
        onUse={() => {
          sound.play('click')
          openPanel({ kind: 'notebook' })
        }}
      />
    </>
  )
}

