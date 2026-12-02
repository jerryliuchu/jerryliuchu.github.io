import { BufferAttribute, BufferGeometry, Color } from 'three'
import type { Palette } from './palette'
import type { ZoneId } from '../../state/ids'
import { makeBoxCollider, type BoxCollider } from '../physics/colliders'
import type { Frame, Vec3Tuple } from '../layout'

/**
 * Builds the lab's static architecture from boxes and cylinders, merging everything in a zone into one mesh per
 * surface kind (a few draw calls per zone instead of thousands), and collecting the matching collision boxes.
 *
 * Shapes are placed in the current frame (see `withFrame`), so a wing's contents are written in the wing's own
 * coordinates.
 */
export type SurfaceKind = 'solid' | 'glow' | 'glass'

export interface ShapeOptions {
  color: string
  kind?: SurfaceKind
  /** Default true for solid boxes; glow and glass are decoration unless asked. */
  collide?: boolean
  /** Extra rotation.y on top of the frame's. */
  yaw?: number
  tag?: string
}

export interface CylinderOptions extends ShapeOptions {
  segments?: number
  /** Collide as a square box inscribed in the cylinder. */
  collide?: boolean
}

export interface ZoneGeometry {
  solid: BufferGeometry | null
  glow: BufferGeometry | null
  glass: BufferGeometry | null
}

export interface BuiltWorld {
  zones: Map<ZoneId, ZoneGeometry>
  colliders: BoxCollider[]
  triangleCount: number
}

const SURFACE_KINDS: SurfaceKind[] = ['solid', 'glow', 'glass']

/** Grows like an array but stores numbers in a Float32Array, to keep tens of thousands of vertices cheap. */
class FloatBuffer {
  private data = new Float32Array(4096)
  length = 0
  push3(a: number, b: number, c: number): void {
    if (this.length + 3 > this.data.length) {
      const grown = new Float32Array(this.data.length * 2)
      grown.set(this.data)
      this.data = grown
    }
    this.data[this.length++] = a
    this.data[this.length++] = b
    this.data[this.length++] = c
  }
  toArray(): Float32Array {
    return this.data.slice(0, this.length)
  }
}

class MeshAccumulator {
  readonly positions = new FloatBuffer()
  readonly normals = new FloatBuffer()
  readonly colors = new FloatBuffer()
  readonly indices: number[] = []
  vertexCount = 0

  toGeometry(): BufferGeometry | null {
    if (this.vertexCount === 0) {
      return null
    }
    const geometry = new BufferGeometry()
    geometry.setAttribute('position', new BufferAttribute(this.positions.toArray(), 3))
    geometry.setAttribute('normal', new BufferAttribute(this.normals.toArray(), 3))
    geometry.setAttribute('color', new BufferAttribute(this.colors.toArray(), 3))
    geometry.setIndex(this.vertexCount > 65535 ? new BufferAttribute(new Uint32Array(this.indices), 1) : new BufferAttribute(new Uint16Array(this.indices), 1))
    geometry.computeBoundingSphere()
    geometry.computeBoundingBox()
    return geometry
  }
}

// Each box face: its outward normal and its four corners as signs of the half extents, wound counter-clockwise
// seen from outside.
const BOX_FACES: { normal: Vec3Tuple; corners: Vec3Tuple[] }[] = [
  { normal: [1, 0, 0], corners: [[1, -1, 1], [1, -1, -1], [1, 1, -1], [1, 1, 1]] },
  { normal: [-1, 0, 0], corners: [[-1, -1, -1], [-1, -1, 1], [-1, 1, 1], [-1, 1, -1]] },
  { normal: [0, 1, 0], corners: [[-1, 1, 1], [1, 1, 1], [1, 1, -1], [-1, 1, -1]] },
  { normal: [0, -1, 0], corners: [[-1, -1, -1], [1, -1, -1], [1, -1, 1], [-1, -1, 1]] },
  { normal: [0, 0, 1], corners: [[-1, -1, 1], [1, -1, 1], [1, 1, 1], [-1, 1, 1]] },
  { normal: [0, 0, -1], corners: [[1, -1, -1], [-1, -1, -1], [-1, 1, -1], [1, 1, -1]] },
]

/** Side faces get a little darker toward the bottom: a cheap stand-in for ambient occlusion. */
const SIDE_BOTTOM_SHADE = 0.84
const UNDERSIDE_SHADE = 0.78

export class WorldBuilder {
  /** Every world file reads its colors from here, so one build makes the whole lab in one theme. */
  constructor(readonly palette: Palette) {}

  private readonly zones = new Map<ZoneId, Record<SurfaceKind, MeshAccumulator>>()
  private readonly colliders: BoxCollider[] = []
  private frame: Frame = { origin: [0, 0, 0], yaw: 0 }
  private zone: ZoneId = 'hub'
  private readonly colorCache = new Map<string, Color>()

  /** Runs `build` with shapes placed in `frame` (relative to the current frame). */
  withFrame(frame: Frame, build: () => void): void {
    const previous = this.frame
    this.frame = { origin: this.toWorldPoint(frame.origin), yaw: previous.yaw + frame.yaw }
    try {
      build()
    } finally {
      this.frame = previous
    }
  }

  /** Runs `build` with shapes belonging to `zone`, which is drawn only when the player can see into it. */
  inZone(zone: ZoneId, build: () => void): void {
    const previous = this.zone
    this.zone = zone
    try {
      build()
    } finally {
      this.zone = previous
    }
  }

  box(center: Vec3Tuple, size: Vec3Tuple, options: ShapeOptions): void {
    const kind = options.kind ?? 'solid'
    const yaw = this.frame.yaw + (options.yaw ?? 0)
    const worldCenter = this.toWorldPoint(center)
    const mesh = this.accumulator(kind)
    const color = this.color(options.color)
    const cos = Math.cos(yaw)
    const sin = Math.sin(yaw)
    const half: Vec3Tuple = [size[0] / 2, size[1] / 2, size[2] / 2]
    for (const face of BOX_FACES) {
      const [nx, ny, nz] = face.normal
      const worldNX = nx * cos + nz * sin
      const worldNZ = -nx * sin + nz * cos
      const base = mesh.vertexCount
      for (const corner of face.corners) {
        const localX = corner[0] * half[0]
        const localY = corner[1] * half[1]
        const localZ = corner[2] * half[2]
        mesh.positions.push3(worldCenter[0] + localX * cos + localZ * sin, worldCenter[1] + localY, worldCenter[2] - localX * sin + localZ * cos)
        mesh.normals.push3(worldNX, ny, worldNZ)
        const shade = ny < 0 ? UNDERSIDE_SHADE : ny === 0 && corner[1] < 0 ? SIDE_BOTTOM_SHADE : 1
        mesh.colors.push3(color.r * shade, color.g * shade, color.b * shade)
        mesh.vertexCount += 1
      }
      mesh.indices.push(base, base + 1, base + 2, base, base + 2, base + 3)
    }
    if (options.collide ?? kind === 'solid') {
      this.colliders.push(makeBoxCollider({ center: worldCenter, size, yaw, tag: options.tag ?? null }))
    }
  }

  /** An invisible collision box. */
  collider(center: Vec3Tuple, size: Vec3Tuple, options: { yaw?: number; tag?: string } = {}): void {
    this.colliders.push(
      makeBoxCollider({ center: this.toWorldPoint(center), size, yaw: this.frame.yaw + (options.yaw ?? 0), tag: options.tag ?? null }),
    )
  }

  /** An upright cylinder standing on `base` (the center of its bottom face). */
  cylinder(base: Vec3Tuple, radius: number, height: number, options: CylinderOptions): void {
    const segments = options.segments ?? 12
    const kind = options.kind ?? 'solid'
    const worldBase = this.toWorldPoint(base)
    const mesh = this.accumulator(kind)
    const color = this.color(options.color)
    const startAngle = this.frame.yaw + (options.yaw ?? 0)
    // Sides: a ring of vertices at the bottom and top, with outward normals for smooth shading.
    const sideBase = mesh.vertexCount
    for (let segment = 0; segment <= segments; segment++) {
      const angle = startAngle + (segment / segments) * Math.PI * 2
      const nx = Math.sin(angle)
      const nz = Math.cos(angle)
      for (const [dy, shade] of [[0, SIDE_BOTTOM_SHADE], [height, 1]] as const) {
        mesh.positions.push3(worldBase[0] + nx * radius, worldBase[1] + dy, worldBase[2] + nz * radius)
        mesh.normals.push3(nx, 0, nz)
        mesh.colors.push3(color.r * shade, color.g * shade, color.b * shade)
        mesh.vertexCount += 1
      }
    }
    for (let segment = 0; segment < segments; segment++) {
      const bottom = sideBase + segment * 2
      mesh.indices.push(bottom, bottom + 2, bottom + 1, bottom + 1, bottom + 2, bottom + 3)
    }
    // Caps: fans around a center vertex.
    for (const [dy, ny, shade] of [[height, 1, 1], [0, -1, UNDERSIDE_SHADE]] as const) {
      const center = mesh.vertexCount
      mesh.positions.push3(worldBase[0], worldBase[1] + dy, worldBase[2])
      mesh.normals.push3(0, ny, 0)
      mesh.colors.push3(color.r * shade, color.g * shade, color.b * shade)
      mesh.vertexCount += 1
      for (let segment = 0; segment <= segments; segment++) {
        const angle = startAngle + (segment / segments) * Math.PI * 2
        mesh.positions.push3(worldBase[0] + Math.sin(angle) * radius, worldBase[1] + dy, worldBase[2] + Math.cos(angle) * radius)
        mesh.normals.push3(0, ny, 0)
        mesh.colors.push3(color.r * shade, color.g * shade, color.b * shade)
        mesh.vertexCount += 1
      }
      for (let segment = 0; segment < segments; segment++) {
        const first = center + 1 + segment
        if (ny > 0) {
          mesh.indices.push(center, first, first + 1)
        } else {
          mesh.indices.push(center, first + 1, first)
        }
      }
    }
    if (options.collide ?? false) {
      const side = radius * Math.SQRT2 * 0.95
      this.colliders.push(
        makeBoxCollider({
          center: [worldBase[0], worldBase[1] + height / 2, worldBase[2]],
          size: [side, height, side],
          yaw: startAngle + Math.PI / 4,
          tag: options.tag ?? null,
        }),
      )
    }
  }

  /** A horizontal cylinder (a pipe or a beam) between two points at the same height. */
  pipe(from: Vec3Tuple, to: Vec3Tuple, radius: number, options: CylinderOptions): void {
    const dx = to[0] - from[0]
    const dz = to[2] - from[2]
    const length = Math.hypot(dx, dz)
    // A box turned by rotation.y = φ has its own z axis along (sin φ, cos φ), which is the pipe's direction here.
    const localYaw = Math.atan2(dx, dz)
    const center: Vec3Tuple = [(from[0] + to[0]) / 2, from[1], (from[2] + to[2]) / 2]
    // Three overlapping boxes give a chunky octagonal profile, which reads as round at a fraction of the triangles.
    this.box(center, [radius * 1.6, radius * 1.6, length], { ...options, yaw: localYaw, collide: false })
    this.box(center, [radius * 1.1, radius * 2, length], { ...options, yaw: localYaw, collide: false })
    this.box(center, [radius * 2, radius * 1.1, length], { ...options, yaw: localYaw, collide: false })
    if (options.collide ?? false) {
      this.colliders.push(
        makeBoxCollider({
          center: this.toWorldPoint(center),
          size: [radius * 2, radius * 2, length],
          yaw: this.frame.yaw + localYaw,
          tag: options.tag ?? null,
        }),
      )
    }
  }

  build(): BuiltWorld {
    const zones = new Map<ZoneId, ZoneGeometry>()
    let triangleCount = 0
    for (const [zone, meshes] of this.zones) {
      const geometry: ZoneGeometry = { solid: null, glow: null, glass: null }
      for (const kind of SURFACE_KINDS) {
        geometry[kind] = meshes[kind].toGeometry()
        triangleCount += meshes[kind].indices.length / 3
      }
      zones.set(zone, geometry)
    }
    return { zones, colliders: this.colliders, triangleCount }
  }

  /** The current frame's point → world. */
  toWorldPoint(local: Vec3Tuple): Vec3Tuple {
    const cos = Math.cos(this.frame.yaw)
    const sin = Math.sin(this.frame.yaw)
    const [x, y, z] = local
    return [this.frame.origin[0] + x * cos + z * sin, this.frame.origin[1] + y, this.frame.origin[2] - x * sin + z * cos]
  }

  private accumulator(kind: SurfaceKind): MeshAccumulator {
    let meshes = this.zones.get(this.zone)
    if (meshes === undefined) {
      meshes = { solid: new MeshAccumulator(), glow: new MeshAccumulator(), glass: new MeshAccumulator() }
      this.zones.set(this.zone, meshes)
    }
    return meshes[kind]
  }

  private color(hex: string): Color {
    let color = this.colorCache.get(hex)
    if (color === undefined) {
      // three.js converts the sRGB hex to its linear working space, which is what vertex colors are read in.
      color = new Color(hex)
      this.colorCache.set(hex, color)
    }
    return color
  }
}
