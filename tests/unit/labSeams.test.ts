import { beforeAll, describe, expect, it } from 'vitest'
import { ELEVATOR, HUB, LOBBY, LOBBY_FRAME, toWorld, VAULT } from '../../src/lab/layout'
import { capsuleBoxContact, type Contact } from '../../src/lab/physics/capsule'
import type { BoxCollider } from '../../src/lab/physics/colliders'
import { DEFAULT_TUNING } from '../../src/lab/physics/playerController'
import { LOBBY_PLACES } from '../../src/lab/placements'
import { WALL_THICKNESS } from '../../src/lab/world/kit'
import { recordLab, roomViewLeaks, type RecordedLab, type Room, type ViewLeak } from './support/geometry-lab'

/**
 * The lobby and the vault are closed rooms: wherever a visitor stands or jumps, every way they look meets something
 * drawn, so no strip of sky shows at the floor, the ceiling or the corners. Room boxes are in the lobby's frame.
 */

const HALF_WIDTH = LOBBY.width / 2
/** The face of the lobby's east wall on the vault side: where the vault ends. */
const LOBBY_WALL_FACE = -(HALF_WIDTH + WALL_THICKNESS)
const VAULT_DOOR = LOBBY_PLACES.vaultDoor
const VAULT_DOOR_SPAN = { from: VAULT_DOOR.position[2] - VAULT.doorWidth / 2, to: VAULT_DOOR.position[2] + VAULT.doorWidth / 2 }

const VAULT_ROOM: Room = {
  frame: LOBBY_FRAME,
  minX: VAULT.minX,
  maxX: LOBBY_WALL_FACE,
  minZ: -VAULT.end,
  maxZ: -VAULT.start,
  height: VAULT.height,
  doorways: [{ wall: 'maxX', ...VAULT_DOOR_SPAN, height: VAULT_DOOR.height }],
  tolerance: 0.02,
}

const LOBBY_ROOM: Room = {
  frame: LOBBY_FRAME,
  minX: -HALF_WIDTH,
  maxX: HALF_WIDTH,
  minZ: -LOBBY.end,
  maxZ: -LOBBY.start,
  height: LOBBY.height,
  doorways: [
    { wall: 'minX', ...VAULT_DOOR_SPAN, height: VAULT_DOOR.height },
    { wall: 'minZ', from: -ELEVATOR.width / 2, to: ELEVATOR.width / 2, height: ELEVATOR.height },
    // The hub's doorway, between the jambs of its round wall and under the catwalk.
    { wall: 'maxZ', from: -2.6, to: 2.6, height: HUB.catwalkTop - HUB.catwalkThickness },
  ],
  // The hub's round wall closes the lobby's end, bulging up to its thickness past the lobby's straight end.
  tolerance: HUB.wallThickness,
}

let lab: RecordedLab

beforeAll(() => {
  lab = recordLab()
})

function describeLeaks(leaks: ViewLeak[]): string[] {
  return leaks.slice(0, 5).map((leak) => `leaves at (${leak.exit.map((value) => value.toFixed(2)).join(', ')})`)
}

function expectClosed(room: Room, spacing: number): void {
  const { rays, leaks } = roomViewLeaks(lab, room, { spacing, directions: 900 })
  expect(rays).toBeGreaterThan(50_000)
  expect(describeLeaks(leaks)).toEqual([])
}

describe('the vault and the lobby are closed rooms', () => {
  it('shows no sky from the vault: its floor, ceiling and walls meet the lobby wall', () => {
    expectClosed(VAULT_ROOM, 0.45)
  })

  it('shows no sky from the lobby, including its corners by the hub', () => {
    expectClosed(LOBBY_ROOM, 0.5)
  })

  it('draws a floor under every spot a visitor can stand in the lobby, the vault and the doorway between them', () => {
    const contact: Contact = { nx: 0, ny: 0, nz: 0, depth: 0 }
    const thinProbe = { radius: 0.01, height: DEFAULT_TUNING.height }
    const nearby: BoxCollider[] = []
    const holes: string[] = []
    let standingSpots = 0
    // A 5 cm grid over both rooms and the hub wall's thickness at the lobby's end, where its corners are.
    for (let x = VAULT.minX; x <= HALF_WIDTH; x += 0.05) {
      for (let z = -LOBBY.end; z <= -LOBBY.start + HUB.wallThickness; z += 0.05) {
        const inVault = x < -HALF_WIDTH && z >= -VAULT.end && z <= -VAULT.start
        if (x < -HALF_WIDTH && !inVault) {
          continue
        }
        const [worldX, , worldZ] = toWorld(LOBBY_FRAME, [x, 0, z])
        // Spots inside furniture or walls are not stood on; the floor slab under everything is.
        lab.world.query(worldX, worldZ, worldX, worldZ, nearby)
        if (nearby.some((box) => box.top > 0 && box.bottom < thinProbe.height && capsuleBoxContact(worldX, 0.001, worldZ, thinProbe, box, contact) !== null)) {
          continue
        }
        standingSpots += 1
        const floor = lab.drawn.at(worldX, worldZ).some((shape) => shape.bottom <= 0.02 && shape.top >= -0.02)
        if (!floor) {
          holes.push(`(${x.toFixed(2)}, ${z.toFixed(2)})`)
        }
      }
    }
    expect(standingSpots).toBeGreaterThan(20_000)
    expect(holes.slice(0, 8)).toEqual([])
  })

  it('draws the floor under the vault door with the lobby, so it shows while the door is shut and the vault is hidden', () => {
    const undrawn: string[] = []
    let samples = 0
    // Cell centers of a 5 cm grid over the doorway's floor, from the vault's side of the wall to the lobby's.
    for (let x = LOBBY_WALL_FACE + 0.025; x < -HALF_WIDTH; x += 0.05) {
      for (let z = VAULT_DOOR_SPAN.from + 0.025; z < VAULT_DOOR_SPAN.to; z += 0.05) {
        samples += 1
        const [worldX, , worldZ] = toWorld(LOBBY_FRAME, [x, 0, z])
        const lobbyFloor = lab.drawn.at(worldX, worldZ).some((shape) => shape.zone === 'hub' && Math.abs(shape.top) < 0.011)
        if (!lobbyFloor) {
          undrawn.push(`(${x.toFixed(2)}, ${z.toFixed(2)})`)
        }
      }
    }
    expect(samples).toBeGreaterThan(100)
    expect(undrawn.slice(0, 8)).toEqual([])
  })
})
