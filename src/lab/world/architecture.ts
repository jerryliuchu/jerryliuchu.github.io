import { WING_IDS, type WingId } from '../../state/ids'
import {
  CORRIDOR,
  DEG,
  DOORWAY,
  ELEVATOR,
  HUB,
  LOBBY,
  LOBBY_FRAME,
  polar,
  VAULT,
  WINGS,
  wingFrame,
  type Vec3Tuple,
} from '../layout'
import { CATWALK_COURSE, LOBBY_PLACES, MAINTENANCE_COURSE } from '../placements'
import type { Palette } from './palette'
import { WorldBuilder, type BuiltWorld } from './builder'
import { buildCourses } from './courses'
import { FURNISHERS } from './furnishing'
import { crate, litCeiling, plant, tiledFloor, WALL_THICKNESS, wallBetween } from './kit'

/** Builds the whole lab's static architecture once, at load. */
export function buildLab(palette: Palette): BuiltWorld {
  const startedAt = performance.now()
  const builder = new WorldBuilder(palette)
  // Every floor in the lab is at y = 0, so one collider serves them all.
  builder.collider([0, -0.5, 0], [160, 1, 160])

  builder.inZone('hub', () => {
    buildHub(builder)
    builder.withFrame(LOBBY_FRAME, () => buildLobby(builder))
    buildCourses(builder)
  })
  for (const wing of WING_IDS) {
    builder.withFrame(wingFrame(wing), () => {
      builder.inZone(`corridor:${wing}`, () => buildCorridor(builder, wing))
      builder.inZone(`wing:${wing}`, () => {
        buildWingShell(builder, wing)
        FURNISHERS[wing](builder)
      })
    })
  }
  builder.inZone('vault', () => builder.withFrame(LOBBY_FRAME, () => buildVault(builder)))

  const world = builder.build()
  console.info('lab.world.built', { colliders: world.colliders.length, triangles: world.triangleCount, zones: world.zones.size, ms: Math.round(performance.now() - startedAt) })
  return world
}

/** Compass angles of the hub's doorways: the five wings and the lobby. */
const DOORWAY_ANGLES = [...WING_IDS.map((wing) => WINGS[wing].angle), LOBBY.angle]
const WALL_SEGMENTS = 36
const WALL_CENTER_RADIUS = HUB.radius + HUB.wallThickness / 2

function angleDistance(a: number, b: number): number {
  const difference = Math.abs((((a - b) % 360) + 540) % 360 - 180)
  return difference
}

function isDoorwayAngle(angle: number): boolean {
  return DOORWAY_ANGLES.some((doorway) => angleDistance(angle, doorway) < 10)
}

/** Runs `build` in a frame turned to face out along a compass angle, as if it were a wing. */
function atAngle(builder: WorldBuilder, angle: number, build: () => void): void {
  builder.withFrame({ origin: [0, 0, 0], yaw: -angle * DEG }, build)
}

function buildHub(builder: WorldBuilder): void {
  // Floor: a dark disc with a lighter center, seam rings, and a glowing ring around the map table.
  builder.cylinder([0, -0.12, 0], HUB.radius + 0.4, 0.11, { color: builder.palette.floor, segments: 48 })
  builder.cylinder([0, -0.01, 0], 4, 0.012, { color: builder.palette.floorAlt, segments: 48 })
  for (const [radius, color, kind] of [
    [4.05, builder.palette.glowCyan, 'glow'],
    [9.6, builder.palette.floorDark, 'solid'],
  ] as const) {
    for (let segment = 0; segment < 48; segment++) {
      const angle = (segment + 0.5) * 7.5
      atAngle(builder, angle, () =>
        builder.box([0, 0.006, -radius], [(2 * Math.PI * radius) / 48 + 0.02, 0.012, 0.1], { color, kind, collide: false }),
      )
    }
  }
  // Guide lines from the center ring to each doorway, in the wing's color.
  for (const wing of WING_IDS) {
    atAngle(builder, WINGS[wing].angle, () =>
      builder.box([0, 0.01, -(4.3 + HUB.radius - 0.4) / 2], [0.14, 0.02, HUB.radius - 0.4 - 4.3], {
        color: WINGS[wing].color,
        kind: 'glow',
      }),
    )
  }

  // The round wall: lower panels with doorways cut out, and the upper wall above the catwalk.
  const segmentWidth = (2 * Math.PI * WALL_CENTER_RADIUS) / WALL_SEGMENTS + 0.06
  const catwalkBottom = HUB.catwalkTop - HUB.catwalkThickness
  for (let segment = 0; segment < WALL_SEGMENTS; segment++) {
    const angle = (segment + 0.5) * (360 / WALL_SEGMENTS)
    atAngle(builder, angle, () => {
      const z = -WALL_CENTER_RADIUS
      const face = -HUB.radius + 0.03
      if (!isDoorwayAngle(angle)) {
        builder.box([0, catwalkBottom / 2, z], [segmentWidth, catwalkBottom, HUB.wallThickness], { color: builder.palette.panel })
        builder.box([0, 0.12, face], [segmentWidth, 0.24, 0.06], { color: builder.palette.trim, collide: false })
        builder.box([0, 2.4, face + 0.01], [segmentWidth, 0.06, 0.04], { color: builder.palette.glowCyan, kind: 'glow' })
      }
      const upperHeight = HUB.height - catwalkBottom
      builder.box([0, catwalkBottom + upperHeight / 2, z], [segmentWidth, upperHeight, HUB.wallThickness], {
        color: segment % 2 === 0 ? builder.palette.panel : builder.palette.panelAlt,
      })
      builder.box([0, HUB.catwalkTop + 0.12, face], [segmentWidth, 0.24, 0.06], { color: builder.palette.trim, collide: false })
      builder.box([0, 7.4, face + 0.01], [segmentWidth, 0.06, 0.04], { color: builder.palette.glowCyan, kind: 'glow' })
      builder.box([0, 10.1, face + 0.01], [segmentWidth, 0.08, 0.04], { color: builder.palette.glowGold, kind: 'glow' })
      // A vertical seam at the segment's edge, only where there is wall: over a doorway it would hang in the opening.
      const seamBottom = isDoorwayAngle(angle) ? catwalkBottom : 0
      builder.box([segmentWidth / 2 - 0.03, (seamBottom + HUB.height) / 2, face], [0.05, HUB.height - seamBottom, 0.04], {
        color: builder.palette.panelDark,
        collide: false,
      })
    })
  }
  for (const angle of DOORWAY_ANGLES) {
    atAngle(builder, angle, () => {
      const isLobby = angle === LOBBY.angle
      const jambOffset = isLobby ? 2.6 : DOORWAY.width / 2 + 0.2
      for (const side of [-1, 1]) {
        builder.box([side * jambOffset, catwalkBottom / 2, -WALL_CENTER_RADIUS], [0.5, catwalkBottom, HUB.wallThickness + 0.2], {
          color: builder.palette.trim,
        })
      }
      const wing = WING_IDS.find((candidate) => WINGS[candidate].angle === angle)
      builder.box([0, catwalkBottom - 0.06, -HUB.radius + 0.05], [jambOffset * 2, 0.08, 0.1], {
        color: wing === undefined ? builder.palette.glowWhite : WINGS[wing].color,
        kind: 'glow',
      })
    })
  }

  buildCatwalk(builder)

  // Pillars under the catwalk, between the doorways.
  for (const angle of [30, 90, 150, 210, 270, 330]) {
    const base = polar(angle, HUB.catwalkInnerRadius + 0.45)
    builder.cylinder(base, 0.32, catwalkBottom, { color: builder.palette.metal, segments: 12, collide: true })
    builder.cylinder([base[0], 1.2, base[2]], 0.34, 0.08, { color: builder.palette.glowCyan, kind: 'glow', segments: 12 })
  }

  // Ceiling: a dark disc with a ring of light panels and a round skylight.
  builder.cylinder([0, HUB.height, 0], HUB.radius + 0.6, 0.4, { color: builder.palette.ceiling, segments: 48 })
  builder.collider([0, HUB.height + 0.5, 0], [32, 1, 32])
  builder.cylinder([0, HUB.height - 0.04, 0], 3.2, 0.05, { color: builder.palette.glowWhite, kind: 'glow', segments: 32 })
  builder.cylinder([0, HUB.height - 0.02, 0], 3.5, 0.03, { color: builder.palette.trim, segments: 32 })
  for (let segment = 0; segment < 24; segment++) {
    atAngle(builder, segment * 15, () => {
      builder.box([0, HUB.height - 0.05, -8.6], [1.7, 0.06, 0.7], { color: builder.palette.glowWhite, kind: 'glow' })
      builder.box([0, HUB.height - 0.15, -6], [0.25, 0.3, 5.2], { color: builder.palette.trim, collide: false })
    })
  }

  // The holo-map table at the center.
  builder.cylinder([0, 0, 0], HUB.tableRadius, 0.85, { color: builder.palette.trim, segments: 24, collide: true })
  builder.cylinder([0, 0.85, 0], HUB.tableRadius - 0.08, 0.06, { color: builder.palette.glowCyan, kind: 'glow', segments: 24 })
  builder.cylinder([0, 0, 0], HUB.tableRadius + 0.25, 0.12, { color: builder.palette.trimDark, segments: 24 })
}

function buildCatwalk(builder: WorldBuilder): void {
  const segments = 72
  const inner = HUB.catwalkInnerRadius
  const outer = HUB.radius + 0.3
  const middle = (inner + outer) / 2
  const slabY = HUB.catwalkTop - HUB.catwalkThickness / 2
  for (let segment = 0; segment < segments; segment++) {
    const angle = (segment + 0.5) * (360 / segments)
    atAngle(builder, angle, () => {
      builder.box([0, slabY, -middle], [(2 * Math.PI * outer) / segments + 0.05, HUB.catwalkThickness, outer - inner], {
        color: segment % 2 === 0 ? builder.palette.metal : builder.palette.metalDark,
      })
      builder.box([0, slabY, -inner + 0.02], [(2 * Math.PI * inner) / segments + 0.04, 0.08, 0.05], {
        color: builder.palette.glowCyan,
        kind: 'glow',
      })
    })
  }
  // Glass railing on the inner edge, with gaps where the parkour courses reach the catwalk.
  const railingSegments = 36
  const gapAngles = [CATWALK_COURSE.railingGapAngle, MAINTENANCE_COURSE.railingGapAngle]
  const railingWidth = (2 * Math.PI * inner) / railingSegments + 0.02
  for (let segment = 0; segment < railingSegments; segment++) {
    const angle = (segment + 0.5) * (360 / railingSegments)
    if (gapAngles.some((gap) => angleDistance(angle, gap) < 5)) {
      continue
    }
    atAngle(builder, angle, () => {
      const z = -inner - 0.08
      builder.box([0, HUB.catwalkTop + HUB.railingHeight / 2, z], [railingWidth, HUB.railingHeight - 0.08, 0.04], {
        color: builder.palette.glass,
        kind: 'glass',
      })
      builder.box([0, HUB.catwalkTop + HUB.railingHeight, z], [railingWidth, 0.07, 0.1], { color: builder.palette.metal, collide: false })
      builder.box([0, HUB.catwalkTop + HUB.railingHeight + 0.045, z], [railingWidth, 0.02, 0.05], {
        color: builder.palette.glowGold,
        kind: 'glow',
      })
      builder.box([railingWidth / 2 - 0.02, HUB.catwalkTop + HUB.railingHeight / 2, z], [0.05, HUB.railingHeight, 0.06], {
        color: builder.palette.metalDark,
        collide: false,
      })
      // Taller than it looks, so nobody falls (or jumps) off the catwalk by accident. It runs up to the ceiling, so it
      // has no top to stand on: a top above the glass would hold the player up in mid-air.
      builder.collider([0, (HUB.catwalkTop + HUB.height) / 2, z], [railingWidth, HUB.height - HUB.catwalkTop, 0.2])
    })
  }
}

function buildLobby(builder: WorldBuilder): void {
  const halfWidth = LOBBY.width / 2
  const near = -LOBBY.start
  const far = -LOBBY.end
  tiledFloor(builder, { minX: -halfWidth, maxX: halfWidth, minZ: far, maxZ: near, tile: 1.5 })
  // Side walls; the east wall (−x) has the vault doorway.
  const wallX = halfWidth + WALL_THICKNESS / 2
  const vaultDoorZ = LOBBY_PLACES.vaultDoor.position[2]
  const vaultHalfWidth = VAULT.doorWidth / 2
  wallBetween(builder, wallX, near, wallX, far, { height: LOBBY.height, accent: builder.palette.glowCyan, sides: 'back' })
  wallBetween(builder, -wallX, far, -wallX, vaultDoorZ - vaultHalfWidth, { height: LOBBY.height, accent: builder.palette.glowCyan, sides: 'back' })
  wallBetween(builder, -wallX, vaultDoorZ + vaultHalfWidth, -wallX, near, { height: LOBBY.height, accent: builder.palette.glowCyan, sides: 'back' })
  const doorTop = LOBBY_PLACES.vaultDoor.height
  builder.box([-wallX, doorTop + (LOBBY.height - doorTop) / 2, vaultDoorZ], [WALL_THICKNESS, LOBBY.height - doorTop, VAULT.doorWidth], {
    color: builder.palette.panel,
  })
  // A sill under the wall along the vault: in the doorway it is the floor that joins the lobby's tiles to the vault's,
  // and elsewhere it seals the crack under the wall. It is part of the lobby, so the doorway's floor still shows while
  // the door is shut and the vault behind it is not drawn.
  builder.box([-wallX, -0.05, -(VAULT.start + VAULT.end) / 2], [WALL_THICKNESS, 0.1, VAULT.end - VAULT.start], {
    color: builder.palette.trim,
    collide: false,
  })
  for (const side of [-1, 1]) {
    builder.box([-wallX + 0.1, doorTop / 2, vaultDoorZ + side * (vaultHalfWidth + 0.08)], [0.45, doorTop, 0.16], {
      color: builder.palette.glowGold,
      kind: 'glow',
      collide: false,
    })
  }
  // Back wall around the elevator doorway, and the elevator cab behind it.
  const elevatorHalf = ELEVATOR.width / 2
  wallBetween(builder, -halfWidth - 0.3, far - 0.15, -elevatorHalf, far - 0.15, { height: LOBBY.height, sides: 'front', accent: builder.palette.glowCyan })
  wallBetween(builder, elevatorHalf, far - 0.15, halfWidth + 0.3, far - 0.15, { height: LOBBY.height, sides: 'front', accent: builder.palette.glowCyan })
  builder.box([0, ELEVATOR.height + (LOBBY.height - ELEVATOR.height) / 2, far - 0.15], [ELEVATOR.width, LOBBY.height - ELEVATOR.height, 0.3], {
    color: builder.palette.panelAlt,
  })
  builder.box([0, ELEVATOR.height + 0.08, far + 0.02], [ELEVATOR.width + 0.4, 0.1, 0.06], { color: builder.palette.glowGold, kind: 'glow' })
  const cabFar = -ELEVATOR.end
  wallBetween(builder, -elevatorHalf - 0.15, far, -elevatorHalf - 0.15, cabFar, { height: ELEVATOR.height, sides: 'front', panelColor: builder.palette.panelAlt })
  wallBetween(builder, elevatorHalf + 0.15, cabFar, elevatorHalf + 0.15, far, { height: ELEVATOR.height, sides: 'front', panelColor: builder.palette.panelAlt })
  wallBetween(builder, -elevatorHalf - 0.3, cabFar - 0.15, elevatorHalf + 0.3, cabFar - 0.15, {
    height: ELEVATOR.height,
    sides: 'front',
    panelColor: builder.palette.panelAlt,
    accent: builder.palette.glowGold,
    accentHeight: 1.1,
  })
  builder.box([0, -0.01, (far + cabFar) / 2], [ELEVATOR.width, 0.02, ELEVATOR.end - ELEVATOR.start], { color: builder.palette.trim, collide: false })
  builder.box([0, ELEVATOR.height + 0.1, (far + cabFar) / 2], [ELEVATOR.width + 0.6, 0.2, ELEVATOR.end - ELEVATOR.start + 0.3], {
    color: builder.palette.ceiling,
  })
  builder.box([0, ELEVATOR.height - 0.02, (far + cabFar) / 2], [ELEVATOR.width - 0.6, 0.04, 1.4], { color: builder.palette.glowWhite, kind: 'glow' })

  litCeiling(builder, { minX: -halfWidth, maxX: halfWidth, minZ: far, maxZ: near - 0.3, height: LOBBY.height, lightSpacing: 3 })
  // The hub's round wall curves away behind the lobby's straight corners. The ceiling runs on into the hub wall, and a
  // post at each corner fills what the curve leaves open, so no sky shows. Both sit out of reach, so they are drawn only.
  builder.box([0, LOBBY.height + 0.15, near - 0.15], [LOBBY.width, 0.3, 0.3], { color: builder.palette.ceiling, collide: false })
  // How far that gap reaches in from each side wall, and toward the hub from the lobby's end. The posts start below the
  // floor's tiles, so no crack opens under them either.
  const cornerGap = { width: 0.35, depth: 0.2 }
  const postWidth = cornerGap.width + WALL_THICKNESS
  const postBottom = -0.1
  for (const side of [-1, 1]) {
    const center: Vec3Tuple = [side * (halfWidth + WALL_THICKNESS - postWidth / 2), (postBottom + LOBBY.height) / 2, near + cornerGap.depth / 2]
    builder.box(center, [postWidth, LOBBY.height - postBottom, cornerGap.depth], {
      color: builder.palette.trim,
      collide: false,
    })
  }
  // The welcome kiosk's stand (its screen is interactive).
  const [kioskX, , kioskZ] = LOBBY_PLACES.kiosk.position
  builder.box([kioskX, 0.55, kioskZ], [0.5, 1.1, 1.2], { color: builder.palette.trim })
  builder.box([kioskX - 0.1, 1.1, kioskZ], [0.1, 0.05, 1.5], { color: builder.palette.glowCyan, kind: 'glow' })
  plant(builder, [3.5, 0, near - 1.2])
  plant(builder, [-3.5, 0, near - 1.2])
}

function buildVault(builder: WorldBuilder): void {
  const near = -VAULT.start
  const far = -VAULT.end
  // The vault reaches past VAULT.maxX to the lobby wall's face, and its floor, ceiling and end walls run on to it so no
  // sky shows along that side. Nobody can reach the ceiling or the wall ends over that strip, so they are drawn only.
  const lobbyWallFace = -(LOBBY.width / 2 + WALL_THICKNESS)
  const wall = { height: VAULT.height, accent: builder.palette.glowGold, panelColor: builder.palette.panelAlt }
  tiledFloor(builder, { minX: VAULT.minX, maxX: lobbyWallFace, minZ: far, maxZ: near, tile: 1.1, colorA: builder.palette.trim, colorB: builder.palette.trimDark })
  wallBetween(builder, VAULT.minX - 0.15, near + 0.15, VAULT.minX - 0.15, far - 0.15, { ...wall, sides: 'front' })
  wallBetween(builder, VAULT.minX - 0.3, near + 0.15, VAULT.maxX, near + 0.15, { ...wall, sides: 'back' })
  wallBetween(builder, VAULT.maxX, near + 0.15, lobbyWallFace, near + 0.15, { ...wall, sides: 'back', collide: false })
  wallBetween(builder, lobbyWallFace, far - 0.15, VAULT.maxX, far - 0.15, { ...wall, sides: 'back', collide: false })
  wallBetween(builder, VAULT.maxX, far - 0.15, VAULT.minX - 0.3, far - 0.15, { ...wall, sides: 'back' })
  litCeiling(builder, { minX: VAULT.minX, maxX: VAULT.maxX, minZ: far, maxZ: near, height: VAULT.height, lightSpacing: 2.6, lightColor: builder.palette.glowGold })
  builder.box([(VAULT.maxX + lobbyWallFace) / 2, VAULT.height + 0.15, (near + far) / 2], [lobbyWallFace - VAULT.maxX, 0.3, near - far], {
    color: builder.palette.ceiling,
    collide: false,
  })
  const [x, , z] = LOBBY_PLACES.vaultPedestal
  builder.cylinder([x, 0, z], 0.55, 1.0, { color: builder.palette.trimDark, segments: 8, collide: true })
  builder.cylinder([x, 1.0, z], 0.6, 0.06, { color: builder.palette.glowGold, kind: 'glow', segments: 8 })
}

function buildCorridor(builder: WorldBuilder, wing: WingId): void {
  const { width, height } = CORRIDOR
  const color = WINGS[wing].color
  const near = -(HUB.radius + 0.25)
  const far = -CORRIDOR.end
  const half = width / 2
  tiledFloor(builder, { minX: -half, maxX: half, minZ: far, maxZ: near, tile: 1 })
  builder.box([0, 0.01, (near + far) / 2], [0.14, 0.02, near - far], { color, kind: 'glow' })
  wallBetween(builder, -half - 0.15, near, -half - 0.15, far, { height, accent: color, accentHeight: 1.1, sides: 'front' })
  wallBetween(builder, half + 0.15, far, half + 0.15, near, { height, accent: color, accentHeight: 1.1, sides: 'front' })
  builder.box([0, height + 0.15, (near + far) / 2], [width + 0.6, 0.3, near - far], { color: builder.palette.ceiling })
  builder.box([0, height - 0.02, (near + far) / 2], [0.5, 0.04, near - far - 1], { color: builder.palette.glowWhite, kind: 'glow' })
  for (const side of [-1, 1]) {
    builder.box([side * (half - 0.05), height - 0.04, (near + far) / 2], [0.06, 0.06, near - far], { color, kind: 'glow' })
  }
}

function buildWingShell(builder: WorldBuilder, wing: WingId): void {
  const { width, depth, height, color } = WINGS[wing]
  const near = -CORRIDOR.end
  const far = near - depth
  const half = width / 2
  const doorHalf = CORRIDOR.width / 2
  tiledFloor(builder, { minX: -half, maxX: half, minZ: far, maxZ: near })
  const wall = { height, accent: color, sides: 'front' } as const
  // Walls drawn with the room on the right, so their decorated fronts face inside.
  wallBetween(builder, -half - 0.3, far - 0.15, half + 0.3, far - 0.15, wall)
  wallBetween(builder, half + 0.15, far, half + 0.15, near, wall)
  wallBetween(builder, -half - 0.15, near, -half - 0.15, far, wall)
  wallBetween(builder, -doorHalf, near - 0.15, -half - 0.3, near - 0.15, wall)
  wallBetween(builder, half + 0.3, near - 0.15, doorHalf, near - 0.15, wall)
  builder.box([0, CORRIDOR.height + (height - CORRIDOR.height) / 2, near - 0.15], [CORRIDOR.width, height - CORRIDOR.height, 0.3], {
    color: builder.palette.panel,
  })
  builder.box([0, CORRIDOR.height + 0.05, near - 0.32], [CORRIDOR.width + 0.4, 0.1, 0.05], { color, kind: 'glow' })
  litCeiling(builder, { minX: -half, maxX: half, minZ: far, maxZ: near, height })
  // Dark corner posts tidy up where walls meet.
  for (const [x, z] of [
    [-half, far],
    [half, far],
    [-half, near],
    [half, near],
  ] as const) {
    builder.box([x, height / 2, z], [0.34, height, 0.34], { color: builder.palette.trim, collide: false })
  }
  // A ring of glow along the floor edge, in the wing's color.
  const floorGlow = (from: Vec3Tuple, size: Vec3Tuple) => builder.box(from, size, { color, kind: 'glow' })
  floorGlow([0, 0.02, far + 0.06], [width, 0.03, 0.06])
  floorGlow([half - 0.06, 0.02, (near + far) / 2], [0.06, 0.03, depth])
  floorGlow([-half + 0.06, 0.02, (near + far) / 2], [0.06, 0.03, depth])
}

export { crate }
