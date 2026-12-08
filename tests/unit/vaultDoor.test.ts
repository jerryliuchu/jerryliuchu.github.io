import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

/**
 * The vault door (src/lab/world/Doors.tsx), run as the lab runs it: the real <Doors/> component's frame callbacks and
 * the real player in the lab's colliders. It opens for visitors who found every data core, and it always lets a
 * visitor out from the vault side, even after "Reset progress" inside it.
 */

const frameCallbacks = vi.hoisted(() => {
  // The store loads before any test runs, and there is no browser storage here to load from.
  vi.spyOn(console, 'info').mockImplementation(() => {})
  vi.spyOn(console, 'warn').mockImplementation(() => {})
  return [] as ((state: unknown, delta: number) => void)[]
})
vi.mock('@react-three/fiber', () => ({
  useFrame: (callback: (state: unknown, delta: number) => void) => {
    frameCallbacks.push(callback)
  },
  useThree: () => ({}),
}))
vi.mock('../../src/lab/audio/sound', () => ({ sound: { play: () => {} } }))

import { createElement } from 'react'
import { renderToString } from 'react-dom/server'
import { LOBBY_FRAME, toLocal, toWorld } from '../../src/lab/layout'
import { ColliderWorld } from '../../src/lab/physics/colliders'
import { PlayerController, type MoveIntent } from '../../src/lab/physics/playerController'
import { LOBBY_PLACES } from '../../src/lab/placements'
import { runtime } from '../../src/lab/runtime'
import { doorId } from '../../src/lab/systems/zones'
import { buildLab } from '../../src/lab/world/architecture'
import { doorColliders, Doors, isOnVaultSide } from '../../src/lab/world/Doors'
import { PALETTES } from '../../src/lab/world/palette'
import { useGameStore } from '../../src/state/gameStore'
import { DATA_CORE_IDS, WING_IDS, type DataCoreId } from '../../src/state/ids'
import { FRAME_PATTERNS, type FrameTimes } from './support/records-courseBot'

const DOOR_X = LOBBY_PLACES.vaultDoor.position[0]
const DOOR_Z = LOBBY_PLACES.vaultDoor.position[2]
/** Facing lobby-frame −x (into the vault) and +x (out to the lobby). */
const TOWARD_VAULT = LOBBY_FRAME.yaw + Math.PI / 2
const TOWARD_LOBBY = LOBBY_FRAME.yaw - Math.PI / 2
const WALK: MoveIntent = { strafe: 0, forward: 1, sprint: false }
const SPRINT: MoveIntent = { strafe: 0, forward: 1, sprint: true }
/** A joystick pushed less than halfway, the slowest a visitor plausibly walks. */
const CREEP: MoveIntent = { strafe: 0, forward: 0.4, sprint: false }
const STILL: MoveIntent = { strafe: 0, forward: 0, sprint: false }

let world: ColliderWorld
let doorFrames: ((state: unknown, delta: number) => void)[] = []

beforeAll(() => {
  world =new ColliderWorld([...buildLab(PALETTES.light).colliders, ...doorColliders()])
  frameCallbacks.length = 0
  renderToString(createElement(Doors))
  doorFrames = [...frameCallbacks]
  useGameStore.getState().enter()
})

beforeEach(() => {
  for (const wing of WING_IDS) {
    runtime.doorOpenness.set(doorId.wing(wing), 1)
  }
  runtime.doorOpenness.set(doorId.elevator, 1)
  runtime.doorOpenness.set(doorId.vault, 0)
})

function lobbyX(player: PlayerController): number {
  return toLocal(LOBBY_FRAME, [player.position.x, 0, player.position.z])[0]
}

function playerAt(lobbyFrameX: number, offsetZ = 0): PlayerController {
  const player = new PlayerController(world)
  const [x, y, z] = toWorld(LOBBY_FRAME, [lobbyFrameX, 0, DOOR_Z + offsetZ])
  player.teleport(x, y, z)
  runtime.player = player
  return player
}

/** One frame of the lab: the doors decide how open they are, then the player moves. */
function frame(player: PlayerController, delta: number, intent: MoveIntent, yaw: number): void {
  for (const doorFrame of doorFrames) {
    doorFrame({}, delta)
  }
  player.update(delta, intent, yaw)
}

function play(player: PlayerController, frames: FrameTimes, seconds: number, intent: MoveIntent, yaw: number, jumpEvery = 0): void {
  for (let index = 0, time = 0; time < seconds; index++) {
    if (jumpEvery > 0 && index % jumpEvery === 0) {
      player.requestJump()
    }
    const delta = frames(index)
    frame(player, delta, intent, yaw)
    time += delta
  }
}

describe('the vault door', () => {
  it('knows the vault side by the door itself, in the lobby frame', () => {
    const at = (x: number) => {
      const [worldX, , worldZ] = toWorld(LOBBY_FRAME, [x, 0, DOOR_Z])
      return { x: worldX, y: 0, z: worldZ }
    }
    expect(isOnVaultSide(at(DOOR_X - 0.01))).toBe(true)
    expect(isOnVaultSide(at(-8))).toBe(true)
    expect(isOnVaultSide(at(DOOR_X + 0.01))).toBe(false)
    expect(isOnVaultSide(at(-3))).toBe(false)
  })

  it.each(FRAME_PATTERNS.map((pattern) => [pattern.name, pattern.frames] as const))(
    'lets a visitor walk out after "Reset progress" inside the vault (%s)',
    (_name, frames) => {
      for (const [start, intent] of [
        [-7, WALK],
        [-7, CREEP],
        [-7, SPRINT],
        [-5.15, CREEP],
        [-4.8, CREEP],
      ] as const) {
        useGameStore.setState({ collected: [...DATA_CORE_IDS] })
        const player = playerAt(start)
        play(player, frames(), 0.5, STILL, TOWARD_LOBBY)
        useGameStore.getState().resetProgress()
        // The pause menu stays open a moment after the reset, and the game keeps running behind it.
        play(player, frames(), 1, STILL, TOWARD_LOBBY)
        play(player, frames(), 4, intent, TOWARD_LOBBY)
        expect(lobbyX(player), `from x ${start} at forward ${intent.forward}`).toBeGreaterThan(DOOR_X + 0.4)
      }
    },
  )

  it.each(FRAME_PATTERNS.map((pattern) => [pattern.name, pattern.frames] as const))(
    'stays shut to the lobby until every data core is found (%s)',
    (_name, frames) => {
      // Seven of the eight cores, then one core eight times over.
      for (const collected of [DATA_CORE_IDS.slice(0, 7), Array<DataCoreId>(8).fill('core:atrium')]) {
        for (const offset of [-0.6, 0, 0.6]) {
          useGameStore.setState({ collected })
          const player = playerAt(-2, offset)
          const times = frames()
          let deepest = lobbyX(player)
          for (let index = 0, time = 0; time < 2; index++) {
            if (index % 20 === 0) {
              player.requestJump()
            }
            const delta = times(index)
            frame(player, delta, SPRINT, TOWARD_VAULT)
            time += delta
            deepest = Math.min(deepest, lobbyX(player))
          }
          expect(runtime.doorOpenness.get(doorId.vault)).toBe(0)
          expect(deepest).toBeGreaterThan(DOOR_X)
        }
      }
    },
  )

  it('opens for a visitor who found every core', () => {
    useGameStore.setState({ collected: [...DATA_CORE_IDS] })
    const player = playerAt(-2)
    play(player, () => 1 / 60, 2, WALK, TOWARD_VAULT)
    expect(lobbyX(player)).toBeLessThan(DOOR_X - 1)
  })
})
