import { HUB, toWorld, wingFrame, type Frame, type Vec3Tuple } from '../layout'
import { makeBoxCollider, type BoxCollider } from '../physics/colliders'
import { CATWALK_COURSE, MAINTENANCE_COURSE, TRAINING_COURSE } from '../placements'
import type { WorldBuilder } from './builder'
import { crate } from './kit'

/**
 * The three optional parkour courses. Each has a start pad and a finish pad: colliders tagged
 * `pad:start:<course>` and `pad:finish:<course>`, so standing on one is reported by the player controller.
 * Heights and gaps are sized to the jump (about 1.09 m up), wider than a walking jump reaches (see placements.ts).
 */
export const PAD_TAG = {
  start: (course: CourseId) => `pad:start:${course}`,
  finish: (course: CourseId) => `pad:finish:${course}`,
}
export const FOAM_TAG = 'foam'

export const COURSE_IDS = ['catwalks', 'training', 'maintenance'] as const
export type CourseId = (typeof COURSE_IDS)[number]
export type PadEnd = keyof typeof PAD_TAG

/** A square pad, by the center of the surface it rests on (the floor or a platform's top) in its course's frame. */
interface PadPlacement {
  position: Vec3Tuple
  size: number
}

interface CoursePads {
  /** The frame the course is built in. */
  frame: Frame
  start: PadPlacement
  finish: PadPlacement
}

const WORLD_FRAME: Frame = { origin: [0, 0, 0], yaw: 0 }

/** A finish pad sits on top of a course's last platform, 0.1 m in from its edges. */
function finishPadOn<Platform extends { size: readonly [number, number]; top: number }>(
  platforms: readonly Platform[],
  centerOf: (platform: Platform) => Vec3Tuple,
): PadPlacement {
  const last = platforms.at(-1)
  if (last === undefined) {
    throw new Error('a course needs at least one platform for its finish pad')
  }
  const [x, , z] = centerOf(last)
  return { position: [x, last.top, z], size: Math.min(...last.size) - 0.2 }
}

/** Where every course's pads are: the lab builds their colliders from these, and CourseSystem checks the player against them. */
const COURSE_PADS: Record<CourseId, CoursePads> = {
  catwalks: { frame: WORLD_FRAME, start: CATWALK_COURSE.start, finish: CATWALK_COURSE.finish },
  maintenance: {
    frame: WORLD_FRAME,
    start: MAINTENANCE_COURSE.start,
    finish: finishPadOn(MAINTENANCE_COURSE.platforms, (platform) => platform.at),
  },
  training: {
    frame: wingFrame('hobbies'),
    start: TRAINING_COURSE.start,
    finish: finishPadOn(TRAINING_COURSE.platforms, (platform) => platform.position),
  },
}

/** A pad's collider is this thick; the player stands on its top. */
const PAD_THICKNESS = 0.06

/**
 * A course pad's collider in world space, tagged like the one the lab builds. A fresh, frozen box on every call, so a
 * caller can keep its own copy that nothing else can reach or change.
 */
export function coursePadBox(course: CourseId, end: PadEnd): BoxCollider {
  const { frame } = COURSE_PADS[course]
  const { position, size } = COURSE_PADS[course][end]
  const [x, y, z] = position
  return Object.freeze(
    makeBoxCollider({ center: toWorld(frame, [x, y + PAD_THICKNESS / 2, z]), size: [size, PAD_THICKNESS, size], yaw: frame.yaw, tag: PAD_TAG[end](course) }),
  )
}

export function buildCourses(builder: WorldBuilder): void {
  buildCatwalkCourse(builder)
  buildMaintenanceCourse(builder)
  builder.withFrame(wingFrame('hobbies'), () => builder.inZone('wing:hobbies', () => buildTrainingCourse(builder)))
}

/** Glowing border width on a start or finish pad. */
const PAD_EDGE = 0.1

function pad(builder: WorldBuilder, placement: PadPlacement, tag: string, color: string): void {
  const { position, size } = placement
  const [x, y, z] = position
  if (tag.startsWith('pad:start:') && y > 0) {
    // A start pad raised off the floor stands on a block of its own size.
    crate(builder, [x, 0, z], [size, y, size], { color: builder.palette.panelDark })
  }
  builder.box([x, y + 0.015, z], [size + 0.16, 0.03, size + 0.16], { color: builder.palette.trimDark, collide: false })
  builder.box([x, y + PAD_THICKNESS / 2, z], [size, PAD_THICKNESS, size], { color: builder.palette.panelAlt, collide: false })
  // A glowing border in the course's color marks the pad; a fully glowing pad washes out the view when you stand on it.
  const inset = size / 2 - PAD_EDGE / 2 - 0.05
  const edgeLength = size - 0.1
  for (const side of [-1, 1]) {
    builder.box([x + side * inset, y + 0.062, z], [PAD_EDGE, 0.01, edgeLength], { color, kind: 'glow', collide: false })
    builder.box([x, y + 0.062, z + side * inset], [edgeLength, 0.01, PAD_EDGE], { color, kind: 'glow', collide: false })
  }
  builder.collider([x, y + PAD_THICKNESS / 2, z], [size, PAD_THICKNESS, size], { tag })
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
function hangingPlatform(builder: WorldBuilder, at: Vec3Tuple, size: readonly [number, number], top: number, yaw: number): void {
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
  const pads = COURSE_PADS.catwalks
  pad(builder, pads.start, PAD_TAG.start('catwalks'), builder.palette.glowCyan)
  course.steps.forEach((step, index) => {
    if (step.top <= 1.6) {
      crate(builder, step.at, [step.size, step.top, step.size], { yaw: step.yaw, color: index % 2 === 0 ? builder.palette.panelAlt : builder.palette.panelDark })
    } else {
      postPlatform(builder, step.at, [step.size, step.size], step.top, step.yaw)
    }
  })
  pad(builder, pads.finish, PAD_TAG.finish('catwalks'), builder.palette.glowGold)
}

function buildMaintenanceCourse(builder: WorldBuilder): void {
  const pads = COURSE_PADS.maintenance
  pad(builder, pads.start, PAD_TAG.start('maintenance'), builder.palette.glowCyan)
  for (const platform of MAINTENANCE_COURSE.platforms) {
    hangingPlatform(builder, platform.at, platform.size, platform.top, platform.yaw)
  }
  pad(builder, pads.finish, PAD_TAG.finish('maintenance'), builder.palette.glowGold)
}

function buildTrainingCourse(builder: WorldBuilder): void {
  const course = TRAINING_COURSE
  const { pit } = course
  const borderHeight = 0.6
  const centerX = (pit.minX + pit.maxX) / 2
  const centerZ = (pit.minZ + pit.maxZ) / 2
  // A bordered foam pit: soft blue blocks inside a low frame. Landing on the foam or the frame ends a run; the frame
  // would otherwise be a ledge beside every platform to walk along and jump from.
  for (const [x, z, width, depth] of [
    [centerX, pit.maxZ, pit.maxX - pit.minX + 0.25, 0.25],
    [centerX, pit.minZ, pit.maxX - pit.minX + 0.25, 0.25],
    [pit.minX, centerZ, 0.25, pit.maxZ - pit.minZ],
    [pit.maxX, centerZ, 0.25, pit.maxZ - pit.minZ],
  ] as const) {
    builder.box([x, borderHeight / 2, z], [width, borderHeight, depth], { color: builder.palette.trim, tag: FOAM_TAG })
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
  const pads = COURSE_PADS.training
  pad(builder, pads.start, PAD_TAG.start('training'), builder.palette.glowCyan)
  for (const platform of course.platforms) {
    postPlatform(builder, platform.position, platform.size, platform.top, 0)
  }
  pad(builder, pads.finish, PAD_TAG.finish('training'), builder.palette.glowGold)
}
