import { DEG, HUB, wingFrame, type Vec3Tuple } from '../layout'
import { CATWALK_COURSE, MAINTENANCE_COURSE, TRAINING_COURSE } from '../placements'
import type { WorldBuilder } from './builder'
import { crate } from './kit'

/**
 * The three optional parkour courses. Each has a start pad and a finish pad: colliders tagged
 * `pad:start:<course>` and `pad:finish:<course>`, so standing on one is reported by the player controller.
 * Heights and gaps are sized to the jump (about 1.09 m up, up to ~4.5 m across at a sprint).
 */
export const PAD_TAG = {
  start: (course: CourseId) => `pad:start:${course}`,
  finish: (course: CourseId) => `pad:finish:${course}`,
}
export const FOAM_TAG = 'foam'

export type CourseId = 'catwalks' | 'training' | 'maintenance'

export function buildCourses(builder: WorldBuilder): void {
  buildCatwalkCourse(builder)
  buildMaintenanceCourse(builder)
  builder.withFrame(wingFrame('hobbies'), () => builder.inZone('wing:hobbies', () => buildTrainingCourse(builder)))
}

/** Glowing border width on a start or finish pad. */
const PAD_EDGE = 0.1

function pad(builder: WorldBuilder, center: Vec3Tuple, size: number, tag: string, color: string): void {
  const [x, y, z] = center
  builder.box([x, y + 0.015, z], [size + 0.16, 0.03, size + 0.16], { color: builder.palette.trimDark, collide: false })
  builder.box([x, y + 0.03, z], [size, 0.06, size], { color: builder.palette.panelAlt, collide: false })
  // A glowing border in the course's color marks the pad; a fully glowing pad washes out the view when you stand on it.
  const inset = size / 2 - PAD_EDGE / 2 - 0.05
  const edgeLength = size - 0.1
  for (const side of [-1, 1]) {
    builder.box([x + side * inset, y + 0.062, z], [PAD_EDGE, 0.01, edgeLength], { color, kind: 'glow', collide: false })
    builder.box([x, y + 0.062, z + side * inset], [edgeLength, 0.01, PAD_EDGE], { color, kind: 'glow', collide: false })
  }
  builder.collider([x, y + 0.03, z], [size, 0.06, size], { tag })
}

/** A platform on a post: a slab whose top is at `top`, standing on the floor. */
function postPlatform(builder: WorldBuilder, at: Vec3Tuple, size: [number, number], top: number, yaw: number): void {
  const slab = 0.3
  builder.box([at[0], top - slab / 2, at[2]], [size[0], slab, size[1]], { color: builder.palette.metal, yaw })
  builder.box([at[0], top - 0.02, at[2]], [size[0] - 0.12, 0.05, size[1] - 0.12], { color: builder.palette.panelAlt, yaw, collide: false })
  builder.box([at[0], top - slab - 0.02, at[2]], [size[0] + 0.02, 0.04, size[1] + 0.02], { color: builder.palette.glowCyan, kind: 'glow', yaw })
  builder.cylinder([at[0], 0, at[2]], 0.16, top - slab, { color: builder.palette.metalDark, segments: 8, collide: true })
}

/** A platform hanging from the ceiling on two cables. */
function hangingPlatform(builder: WorldBuilder, at: Vec3Tuple, size: [number, number], top: number, yaw: number): void {
  const slab = 0.28
  builder.box([at[0], top - slab / 2, at[2]], [size[0], slab, size[1]], { color: builder.palette.metal, yaw })
  builder.box([at[0], top - slab - 0.02, at[2]], [size[0] + 0.02, 0.04, size[1] + 0.02], { color: builder.palette.glowGold, kind: 'glow', yaw })
  const cableLength = HUB.height - top
  const cos = Math.cos(yaw)
  const sin = Math.sin(yaw)
  for (const side of [-1, 1]) {
    const offset = side * (size[0] / 2 - 0.1)
    builder.box([at[0] + offset * cos, top + cableLength / 2, at[2] - offset * sin], [0.04, cableLength, 0.04], {
      color: builder.palette.trimDark,
      collide: false,
      yaw,
    })
  }
}

function buildCatwalkCourse(builder: WorldBuilder): void {
  const course = CATWALK_COURSE
  pad(builder, course.start.position, course.start.size, PAD_TAG.start('catwalks'), builder.palette.glowCyan)
  course.steps.forEach((step, index) => {
    const angle = Math.atan2(step.at[0], -step.at[2]) / DEG
    const yaw = -angle * DEG
    if (step.top <= 1.6) {
      crate(builder, step.at, [step.size, step.top, step.size], { yaw, color: index % 2 === 0 ? builder.palette.panelAlt : builder.palette.panelDark })
    } else {
      postPlatform(builder, step.at, [step.size, step.size], step.top, yaw)
    }
  })
  pad(builder, course.finish.position, course.finish.size, PAD_TAG.finish('catwalks'), builder.palette.glowGold)
}

function buildMaintenanceCourse(builder: WorldBuilder): void {
  const course = MAINTENANCE_COURSE
  pad(builder, course.start.position, course.start.size, PAD_TAG.start('maintenance'), builder.palette.glowCyan)
  course.platforms.forEach((platform, index) => {
    const isLast = index === course.platforms.length - 1
    hangingPlatform(builder, platform.at, platform.size as [number, number], platform.top, platform.yaw)
    if (isLast) {
      const [x, , z] = platform.at
      pad(builder, [x, platform.top, z], Math.min(...platform.size) - 0.2, PAD_TAG.finish('maintenance'), builder.palette.glowGold)
    }
  })
}

function buildTrainingCourse(builder: WorldBuilder): void {
  const course = TRAINING_COURSE
  const { pit } = course
  const borderHeight = 0.6
  const centerX = (pit.minX + pit.maxX) / 2
  const centerZ = (pit.minZ + pit.maxZ) / 2
  // A bordered foam pit: soft blue blocks inside a low frame. Landing on the foam ends a run.
  for (const [x, z, width, depth] of [
    [centerX, pit.maxZ, pit.maxX - pit.minX + 0.25, 0.25],
    [centerX, pit.minZ, pit.maxX - pit.minX + 0.25, 0.25],
    [pit.minX, centerZ, 0.25, pit.maxZ - pit.minZ],
    [pit.maxX, centerZ, 0.25, pit.maxZ - pit.minZ],
  ] as const) {
    builder.box([x, borderHeight / 2, z], [width, borderHeight, depth], { color: builder.palette.trim })
    builder.box([x, borderHeight + 0.015, z], [width, 0.03, depth], { color: builder.palette.glowCyan, kind: 'glow' })
  }
  builder.collider([centerX, 0.35 / 2, centerZ], [pit.maxX - pit.minX, 0.35, pit.maxZ - pit.minZ], { tag: FOAM_TAG })
  const block = 0.65
  for (let x = pit.minX + block / 2 + 0.15; x < pit.maxX - 0.2; x += block) {
    for (let z = pit.minZ + block / 2 + 0.15; z < pit.maxZ - 0.2; z += block) {
      const jitter = Math.sin(x * 12.9898 + z * 78.233) * 0.5 + 0.5
      builder.box([x, 0.18 + jitter * 0.06, z], [block - 0.04, 0.36 + jitter * 0.1, block - 0.04], {
        color: jitter > 0.5 ? builder.palette.foam : builder.palette.foamAlt,
        collide: false,
        yaw: (jitter - 0.5) * 0.4,
      })
    }
  }
  pad(builder, course.start.position, course.start.size, PAD_TAG.start('training'), builder.palette.glowCyan)
  course.platforms.forEach((platform, index) => {
    postPlatform(builder, platform.position, platform.size, platform.top, 0)
    if (index === course.platforms.length - 1) {
      const [x, , z] = platform.position
      pad(builder, [x, platform.top, z], Math.min(...platform.size) - 0.2, PAD_TAG.finish('training'), builder.palette.glowGold)
    }
  })
}
