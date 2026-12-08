import type { Vec3Tuple } from '../layout'
import type { WorldBuilder } from './builder'

/**
 * Reusable pieces of the lab's architecture and furniture, built from boxes so they merge into each zone's mesh.
 * All coordinates are in the builder's current frame.
 */

/** How thick `wallBetween` makes a wall unless told otherwise. */
export const WALL_THICKNESS = 0.3

export interface WallOptions {
  height: number
  thickness?: number
  baseY?: number
  /** Which faces get trim and a glow strip: the +normal side, the −normal side, or both. */
  sides?: 'front' | 'back' | 'both'
  /** Glow strip color and height above the base. */
  accent?: string
  accentHeight?: number
  panelColor?: string
  seamSpacing?: number
  collide?: boolean
}

/**
 * A straight wall from (x1, z1) to (x2, z2), centered on that line, with base trim, panel seams and a glow strip.
 * Its front faces right when walking from the first point to the second: draw a room's walls with the room on your
 * right and their fronts face inside.
 */
export function wallBetween(builder: WorldBuilder, x1: number, z1: number, x2: number, z2: number, options: WallOptions): void {
  const { height, thickness = WALL_THICKNESS, baseY = 0, sides = 'both', accentHeight = 2.4, seamSpacing = 2, collide = true } = options
  const dx = x2 - x1
  const dz = z2 - z1
  const length = Math.hypot(dx, dz)
  if (length < 0.01) {
    return
  }
  // A box turned by rotation.y = φ runs its x axis along (cos φ, −sin φ); its front (+z) is (sin φ, cos φ).
  const yaw = Math.atan2(-dz, dx)
  const normalX = Math.sin(yaw)
  const normalZ = Math.cos(yaw)
  const centerX = (x1 + x2) / 2
  const centerZ = (z1 + z2) / 2
  builder.box([centerX, baseY + height / 2, centerZ], [length, height, thickness], {
    color: options.panelColor ?? builder.palette.panel,
    yaw,
    collide,
  })

  const faceSigns = sides === 'both' ? [1, -1] : sides === 'front' ? [1] : [-1]
  for (const sign of faceSigns) {
    const face = (offset: number): [number, number] => [centerX + normalX * sign * offset, centerZ + normalZ * sign * offset]
    const [trimX, trimZ] = face(thickness / 2 + 0.03)
    builder.box([trimX, baseY + 0.12, trimZ], [length, 0.24, 0.06], { color: builder.palette.trim, yaw, collide: false })
    if (options.accent !== undefined && accentHeight < height - 0.2) {
      const [glowX, glowZ] = face(thickness / 2 + 0.02)
      builder.box([glowX, baseY + accentHeight, glowZ], [length, 0.06, 0.04], { color: options.accent, kind: 'glow', yaw })
    }
    const [topX, topZ] = face(thickness / 2 + 0.025)
    builder.box([topX, baseY + height - 0.08, topZ], [length, 0.16, 0.05], { color: builder.palette.panelDark, yaw, collide: false })
    const seams = Math.floor(length / seamSpacing)
    for (let seam = 1; seam < seams; seam++) {
      const along = -length / 2 + (seam * length) / seams
      const [seamX, seamZ] = face(thickness / 2 + 0.01)
      builder.box(
        [seamX + Math.cos(yaw) * along, baseY + height / 2 + 0.06, seamZ - Math.sin(yaw) * along],
        [0.04, height - 0.36, 0.02],
        { color: builder.palette.panelDark, yaw, collide: false },
      )
    }
  }
}

export interface RoomFloorOptions {
  minX: number
  maxX: number
  minZ: number
  maxZ: number
  tile?: number
  colorA?: string
  colorB?: string
}

/** A tiled floor surface (decoration; the lab has one floor collider for all of it). */
export function tiledFloor(builder: WorldBuilder, options: RoomFloorOptions): void {
  const { minX, maxX, minZ, maxZ, tile = 2, colorA = builder.palette.floor, colorB = builder.palette.floorAlt } = options
  const gap = 0.05
  builder.box([(minX + maxX) / 2, -0.06, (minZ + maxZ) / 2], [maxX - minX, 0.1, maxZ - minZ], {
    color: builder.palette.floorDark,
    collide: false,
  })
  const columns = Math.max(1, Math.round((maxX - minX) / tile))
  const rows = Math.max(1, Math.round((maxZ - minZ) / tile))
  const tileX = (maxX - minX) / columns
  const tileZ = (maxZ - minZ) / rows
  for (let column = 0; column < columns; column++) {
    for (let row = 0; row < rows; row++) {
      builder.box(
        [minX + (column + 0.5) * tileX, -0.005, minZ + (row + 0.5) * tileZ],
        [tileX - gap, 0.01, tileZ - gap],
        { color: (column + row) % 2 === 0 ? colorA : colorB, collide: false },
      )
    }
  }
}

export interface CeilingOptions {
  minX: number
  maxX: number
  minZ: number
  maxZ: number
  height: number
  /** Light panels every this many meters along x and z. */
  lightSpacing?: number
  lightColor?: string
}

/** A flat ceiling with a grid of glowing light panels and a collider above it. */
export function litCeiling(builder: WorldBuilder, options: CeilingOptions): void {
  const { minX, maxX, minZ, maxZ, height, lightSpacing = 4, lightColor = builder.palette.glowWhite } = options
  const centerX = (minX + maxX) / 2
  const centerZ = (minZ + maxZ) / 2
  builder.box([centerX, height + 0.15, centerZ], [maxX - minX, 0.3, maxZ - minZ], { color: builder.palette.ceiling })
  const columns = Math.max(1, Math.floor((maxX - minX) / lightSpacing))
  const rows = Math.max(1, Math.floor((maxZ - minZ) / lightSpacing))
  for (let column = 0; column < columns; column++) {
    for (let row = 0; row < rows; row++) {
      const x = minX + ((column + 0.5) * (maxX - minX)) / columns
      const z = minZ + ((row + 0.5) * (maxZ - minZ)) / rows
      builder.box([x, height - 0.03, z], [Math.min(2.2, lightSpacing * 0.55), 0.06, Math.min(1.1, lightSpacing * 0.3)], {
        color: lightColor,
        kind: 'glow',
      })
      builder.box([x, height - 0.01, z], [Math.min(2.4, lightSpacing * 0.6), 0.04, Math.min(1.3, lightSpacing * 0.36)], {
        color: builder.palette.trim,
        collide: false,
      })
    }
  }
}

/** A crate with darker banding, standing on `base`. Collides; parkour uses these as steps. */
export function crate(builder: WorldBuilder, base: Vec3Tuple, size: Vec3Tuple, options: { yaw?: number; color?: string; tag?: string } = {}): void {
  const [x, y, z] = base
  const [width, height, depth] = size
  const yaw = options.yaw ?? 0
  builder.box([x, y + height / 2, z], size, { color: options.color ?? builder.palette.panelAlt, yaw, tag: options.tag })
  builder.box([x, y + height - 0.06, z], [width + 0.04, 0.1, depth + 0.04], { color: builder.palette.trim, yaw, collide: false })
  builder.box([x, y + 0.06, z], [width + 0.04, 0.1, depth + 0.04], { color: builder.palette.trim, yaw, collide: false })
}

/** A server rack with rows of status lights on its front (+z side). */
export function serverRack(builder: WorldBuilder, base: Vec3Tuple, options: { yaw?: number; height?: number; lightColor?: string } = {}): void {
  const [x, y, z] = base
  const yaw = options.yaw ?? 0
  const height = options.height ?? 2
  builder.box([x, y + height / 2, z], [0.8, height, 0.9], { color: builder.palette.trimDark, yaw })
  const cos = Math.cos(yaw)
  const sin = Math.sin(yaw)
  for (let row = 0; row < 6; row++) {
    const lightY = y + 0.35 + row * ((height - 0.6) / 5)
    for (const offset of [-0.25, 0, 0.25]) {
      // Front face is local +z = (sin, cos) in the frame.
      const frontX = x + offset * cos + 0.46 * sin
      const frontZ = z - offset * sin + 0.46 * cos
      builder.box([frontX, lightY, frontZ], [0.12, 0.05, 0.02], {
        color: (row + Math.round(offset * 8)) % 3 === 0 ? builder.palette.glowGold : (options.lightColor ?? builder.palette.glowCyan),
        kind: 'glow',
        yaw,
      })
    }
  }
}

/** A desk: a top on two side panels. Collides as one box so it can be jumped onto. */
export function desk(builder: WorldBuilder, base: Vec3Tuple, size: [number, number, number], options: { yaw?: number; color?: string } = {}): void {
  const [x, y, z] = base
  const [width, height, depth] = size
  const yaw = options.yaw ?? 0
  const cos = Math.cos(yaw)
  const sin = Math.sin(yaw)
  builder.box([x, y + height - 0.04, z], [width, 0.08, depth], { color: options.color ?? builder.palette.panel, yaw, collide: false })
  for (const side of [-1, 1]) {
    const offset = side * (width / 2 - 0.06)
    builder.box([x + offset * cos, y + (height - 0.08) / 2, z - offset * sin], [0.08, height - 0.08, depth * 0.9], {
      color: builder.palette.trim,
      yaw,
      collide: false,
    })
  }
  builder.collider([x, y + height / 2, z], [width, height, depth], { yaw })
}

/** A potted plant: a pot and a few stacked leaf clumps. */
export function plant(builder: WorldBuilder, base: Vec3Tuple, scale = 1): void {
  const [x, y, z] = base
  builder.cylinder([x, y, z], 0.28 * scale, 0.45 * scale, { color: builder.palette.trim, segments: 8, collide: true })
  builder.box([x, y + 0.75 * scale, z], [0.62 * scale, 0.5 * scale, 0.62 * scale], { color: builder.palette.plant, collide: false, yaw: 0.3 })
  builder.box([x, y + 1.05 * scale, z], [0.42 * scale, 0.45 * scale, 0.42 * scale], { color: '#5fb87c', collide: false, yaw: 1.1 })
  builder.box([x, y + 1.3 * scale, z], [0.22 * scale, 0.3 * scale, 0.22 * scale], { color: '#73c98e', collide: false, yaw: 0.7 })
}

/** A wall-mounted shelf at `height`, `depth` deep, against a wall behind it (−z side). Collides so it can be stood on. */
export function shelf(builder: WorldBuilder, center: Vec3Tuple, width: number, options: { yaw?: number; depth?: number } = {}): void {
  const yaw = options.yaw ?? 0
  builder.box(center, [width, 0.08, options.depth ?? 0.5], { color: builder.palette.metal, yaw })
  builder.box([center[0], center[1] - 0.06, center[2]], [width + 0.02, 0.04, (options.depth ?? 0.5) + 0.02], {
    color: builder.palette.glowCyan,
    kind: 'glow',
    yaw,
  })
}
