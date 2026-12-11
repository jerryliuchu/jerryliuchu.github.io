import { DEG, polar, toWorld, wingFrame, LOBBY_FRAME, type Frame, type Vec3Tuple, type Viewpoint } from './layout'
import type { WingId } from '../state/ids'

/**
 * Where each exhibit stands, in its wing's own frame (−z points away from the hub; see layout.ts). The static
 * architecture (world/architecture.ts) and the interactive pieces (exhibits/, hobbies/) both read these, so a desk
 * and the screen on it can never drift apart.
 *
 * Yaw conventions in a wing frame: 0 faces +z (back toward the hub), π/2 faces +x, −π/2 faces −x, π faces −z.
 */
export const FACE_IN = 0
export const FACE_RIGHT = Math.PI / 2
export const FACE_LEFT = -Math.PI / 2
export const FACE_OUT = Math.PI

export interface Placement {
  position: Vec3Tuple
  yaw: number
}

/** The big slideshow screen and its console, shared by Operations Hall and Prototype Bay. */
export const GALLERY = {
  screen: { position: [0, 3.35, -39.76] as Vec3Tuple, size: [7.2, 4.05] as [number, number] },
  console: { position: [0, 0, -35.2] as Vec3Tuple, size: [3.4, 0.95, 0.9] as Vec3Tuple },
  previousButton: [-1.05, 0.98, -35.05] as Vec3Tuple,
  nextButton: [1.05, 0.98, -35.05] as Vec3Tuple,
} as const

export const WORK_PLACES = {
  timeline: { x: -7.2, nearZ: -27.5, farZ: -37.5 },
  patentCase: { position: [7.2, 0, -30.5] as Vec3Tuple, yaw: FACE_LEFT },
  racks: [-34.5, -35.5, -36.5, -37.5].map((z): Vec3Tuple => [9.25, 0, z]),
  rackHeight: 1.8,
  coreCrate: { position: [8.3, 0, -33.6] as Vec3Tuple, size: [0.9, 0.85, 0.9] as Vec3Tuple },
  core: [9.25, 2.45, -37.5] as Vec3Tuple,
  desks: [
    [-6.5, 0, -25.9],
    [6.5, 0, -25.9],
  ] as Vec3Tuple[],
} as const

export const PROJECT_PLACES = {
  /** Pedestal slots, filled in slide order: left front, right front, left middle, … */
  pedestals: [-28, -31.5, -35, -38.5].flatMap((z): Placement[] => [
    { position: [-7.5, 0, z], yaw: FACE_RIGHT },
    { position: [7.5, 0, z], yaw: FACE_LEFT },
  ]),
  pedestalHeight: 1,
  pegboard: { position: [-6.5, 2.45, -24.36] as Vec3Tuple, size: [6, 2.9] as [number, number] },
  cabinet: { position: [6.5, 0, -25.05] as Vec3Tuple, size: [1.6, 1.1, 0.8] as Vec3Tuple },
  shelf: { position: [6.5, 2.0, -24.46] as Vec3Tuple, width: 2.4, depth: 0.6 },
  core: [6.5, 2.6, -24.6] as Vec3Tuple,
} as const

export const EDUCATION_PLACES = {
  diploma: { position: [0, 3.05, -37.76] as Vec3Tuple, size: [5.6, 3.15] as [number, number] },
  gpa: { position: [-8.76, 2.6, -31] as Vec3Tuple, size: [3.2, 1.8] as [number, number] },
  courseShelf: { position: [8.35, 0, -31] as Vec3Tuple, width: 4.6 },
  /** The first course cartridge; the rest follow toward −z. */
  firstCartridge: [8.25, 1.36, -29.2] as Vec3Tuple,
  cartridgeSpacing: 0.72,
  readingTable: { position: [0, 0, -30.5] as Vec3Tuple, size: [3, 0.8, 1.4] as Vec3Tuple },
  lowCabinet: { position: [-6.05, 0, -36.9] as Vec3Tuple, size: [1, 1, 0.9] as Vec3Tuple },
  tallCabinet: { position: [-7.6, 0, -36.9] as Vec3Tuple, size: [1.4, 1.9, 0.9] as Vec3Tuple },
  core: [-7.6, 2.5, -36.9] as Vec3Tuple,
} as const

export const HOBBY_PLACES = {
  climbingWall: { left: -12.5, right: -4.5, face: -45.6, bottom: 0.2, top: 7.8 },
  crashMat: { minZ: -45.6, maxZ: -42.6, top: 0.3 },
  hoop: {
    rim: [8, 3.05, -45.1] as Vec3Tuple,
    rimRadius: 0.24,
    board: [8, 3.38, -45.55] as Vec3Tuple,
    boardSize: [1.8, 1.05, 0.06] as Vec3Tuple,
    /**
     * The dashed 3-point line's distance from the rim's center, along the floor (a real court's is 7.24 m). On the side
     * nearest the wall the line runs into the wall, as the court is narrower than a real one there.
     */
    threePointDistance: 7.2,
  },
  freeThrowZ: -40.5,
  ballRack: { position: [12.2, 0, -41] as Vec3Tuple, size: [0.7, 0.9, 1.4] as Vec3Tuple },
  /** On the wall beside the ball rack: takes away the balls left lying on the court. */
  clearBallsButton: { position: [13.93, 1.25, -42.6] as Vec3Tuple, yaw: FACE_LEFT },
  ballHome: [12.2, 1.03, -41] as Vec3Tuple,
  dumbbellRack: { position: [13.3, 0, -31] as Vec3Tuple, size: [2, 0.85, 0.9] as Vec3Tuple, yaw: FACE_LEFT },
  dumbbellHome: [13.1, 0.98, -31] as Vec3Tuple,
  bench: { position: [11.5, 0, -31] as Vec3Tuple, size: [0.5, 0.5, 1.5] as Vec3Tuple },
  shoesBench: { position: [-3.5, 0, -26.6] as Vec3Tuple, size: [1.6, 0.45, 0.5] as Vec3Tuple },
  shoes: [-3.5, 0.47, -26.6] as Vec3Tuple,
  notebookDesk: { position: [-13.2, 0, -30] as Vec3Tuple, size: [1.8, 0.78, 0.9] as Vec3Tuple, yaw: FACE_RIGHT },
  notebook: [-13.15, 0.8, -30] as Vec3Tuple,
  introSign: { position: [-7.6, 3.3, -24.36] as Vec3Tuple, size: [5, 1.6] as [number, number] },
  plaques: {
    climbing: { position: [-3.4, 0, -44.2], yaw: FACE_LEFT },
    basketball: { position: [4.6, 0, -43.8], yaw: FACE_RIGHT },
    lifting: { position: [12.4, 0, -33.6], yaw: FACE_LEFT },
    running: { position: [-1.4, 0, -26.4], yaw: FACE_IN },
    languages: { position: [-12.6, 0, -32.4], yaw: FACE_RIGHT },
  } satisfies Record<string, Placement>,
  core: [-8.5, 8.0, -45.2] as Vec3Tuple,
} as const

/** The medium parkour course over the foam pit in the Training Facility. Tops are the standing heights. */
export const TRAINING_COURSE = {
  pit: { minX: -10.8, maxX: 2.2, minZ: -40.4, maxZ: -29.8, top: 0.45 },
  /**
   * On a block as high as the pit's frame, just outside it: landing on the frame ends a run, so the gap leaves room to
   * jump from the pad's edge without stepping on to the frame first.
   */
  start: { position: [3.425, 0.54, -33.8] as Vec3Tuple, size: 1.6 },
  platforms: [
    { position: [-2.175, 0, -33.8], size: [1.3, 1.3], top: 0.9 },
    { position: [-2.175, 0, -38.65], size: [1.2, 1.2], top: 1.7 },
    { position: [-6.975, 0, -38.65], size: [1.2, 1.2], top: 2.5 },
    { position: [-6.975, 0, -33.3], size: [1.4, 1.4], top: 2.9 },
  ] as { position: Vec3Tuple; size: [number, number]; top: number }[],
  core: [-6.975, 3.6, -33.3] as Vec3Tuple,
} as const

export const ABOUT_PLACES = {
  desk: { position: [0, 0, -36.2] as Vec3Tuple, size: [3, 0.78, 1.2] as Vec3Tuple },
  monitor: { position: [0.75, 1.24, -36.45] as Vec3Tuple, size: [1.3, 0.75] as [number, number] },
  photo: { position: [-0.2, 3.15, -39.76] as Vec3Tuple, size: [1.9, 1.9] as [number, number] },
  bookshelf: { position: [6.5, 0, -39.4] as Vec3Tuple, size: [2.4, 2, 0.6] as Vec3Tuple },
  sideTable: { position: [4.75, 0, -39.25] as Vec3Tuple, size: [0.6, 0.9, 0.6] as Vec3Tuple },
  couch: { position: [6.5, 0, -37.65] as Vec3Tuple, size: [2.4, 0.9, 0.9] as Vec3Tuple },
  core: [6.5, 2.6, -39.4] as Vec3Tuple,
  faith: {
    verse: { position: [-9.76, 2.45, -37.4] as Vec3Tuple, size: [2.3, 1.55] as [number, number] },
    lectern: { position: [-7.7, 0, -36.6] as Vec3Tuple, yaw: FACE_RIGHT + 0.5 },
    bench: { position: [-8.7, 0, -34.9] as Vec3Tuple, size: [1.6, 0.45, 0.5] as Vec3Tuple },
    alcove: { minX: -10, maxX: -6.4, minZ: -40, maxZ: -34.2 },
  },
  printer: { position: [7.6, 0, -28.4] as Vec3Tuple, size: [1.2, 0.9, 0.7] as Vec3Tuple, yaw: FACE_LEFT },
  tube: { position: [9.42, 0, -31.6] as Vec3Tuple, radius: 0.26 },
  coffee: { position: [9.05, 0, -34.6] as Vec3Tuple, size: [1.8, 0.95, 0.7] as Vec3Tuple, yaw: FACE_LEFT },
  linkedin: { position: [-7.4, 0, -27.6] as Vec3Tuple, yaw: FACE_RIGHT },
  github: { position: [-7.4, 0, -30.4] as Vec3Tuple, yaw: FACE_RIGHT },
} as const

/** Lobby pieces, in the lobby frame (−z points south, away from the hub; +x is west). */
export const LOBBY_PLACES = {
  kiosk: { position: [3.75, 0, -17.6] as Vec3Tuple, yaw: FACE_LEFT },
  vaultDoor: { position: [-4.65, 0, -17.75] as Vec3Tuple, height: 2.6 },
  vaultPanel: { position: [-4.47, 1.65, -15.7] as Vec3Tuple, yaw: FACE_RIGHT },
  vaultPedestal: [-8.2, 0, -17.75] as Vec3Tuple,
} as const

/**
 * The parkour courses' gaps are wider than a walking jump reaches, even one pressed late off the edge, and well inside
 * what a sprinting jump from a standstill on the platform before reaches: each one needs a sprint. See
 * labStandingSurfaces.test.ts for both bounds.
 */

/** Facing out of the atrium at 125°, between the lap rings at 95° and 140°, so the posts stand clear of the lap. */
const CATWALK_COURSE_FRAME: Frame = { origin: [0, 0, 0], yaw: -125 * DEG }

/**
 * The easy parkour course: a crate and two ledges up to the catwalk, east of the atrium (world coordinates). The start
 * pad is on a low block, one step up from the floor; the crate is higher than any jump from the floor reaches.
 */
export const CATWALK_COURSE = {
  start: { position: toWorld(CATWALK_COURSE_FRAME, [-9.72, 0.34, -2.5]), size: 1.4 },
  steps: [
    { at: toWorld(CATWALK_COURSE_FRAME, [-4.75, 0, -2.5]), size: 1.1, top: 1.45, yaw: CATWALK_COURSE_FRAME.yaw },
    { at: toWorld(CATWALK_COURSE_FRAME, [-4.75, 0, -7.25]), size: 1.1, top: 2.4, yaw: CATWALK_COURSE_FRAME.yaw },
    { at: toWorld(CATWALK_COURSE_FRAME, [0, 0, -7.25]), size: 1.1, top: 3.3, yaw: CATWALK_COURSE_FRAME.yaw },
  ],
  /** The railing has a gap at this angle so the last step reaches the catwalk. */
  railingGapAngle: 125,
  finish: { position: polar(129, 12.6, 4.4), size: 1.4 },
} as const

/**
 * Facing out of the atrium at 275°. At a multiple of 90° the start pad's square sits square to the catwalk's edge,
 * so its inner edge is the edge: walking on to the catwalk's rim gets no closer to the first platform.
 */
const MAINTENANCE_COURSE_FRAME: Frame = { origin: [0, 0, 0], yaw: -275 * DEG }

/** The hard parkour course: floating maintenance platforms from the catwalk up toward the ceiling (world). */
export const MAINTENANCE_COURSE = {
  start: { position: polar(275, 11.85, 4.4), size: 1.4 },
  railingGapAngle: 275,
  platforms: [
    { at: toWorld(MAINTENANCE_COURSE_FRAME, [0, 0, -6.97]), size: [1.3, 1.3], top: 5.5, yaw: MAINTENANCE_COURSE_FRAME.yaw },
    { at: toWorld(MAINTENANCE_COURSE_FRAME, [4.9, 0, -6.97]), size: [1.2, 1.2], top: 6.4, yaw: MAINTENANCE_COURSE_FRAME.yaw },
    { at: toWorld(MAINTENANCE_COURSE_FRAME, [4.9, 0, -0.72]), size: [0.55, 3.2], top: 7.0, yaw: MAINTENANCE_COURSE_FRAME.yaw },
    { at: toWorld(MAINTENANCE_COURSE_FRAME, [4.9, 0, 5.73]), size: [1.6, 1.6], top: 7.6, yaw: MAINTENANCE_COURSE_FRAME.yaw },
  ],
  core: toWorld(MAINTENANCE_COURSE_FRAME, [4.9, 8.3, 5.73]),
} as const

export const ATRIUM_CORE = polar(205, 12.6, 5.25)

/**
 * The running-shoes lap: checkpoint rings around the atrium, run clockwise from ring 0. Each ring stands upright
 * across the lap, facing along it; `angle` is its compass angle around the atrium.
 */
export const LAP_RINGS = Array.from({ length: 8 }, (_, index) => {
  const angle = 230 + index * 45
  return { position: polar(angle, 7, 1.35), yaw: Math.PI / 2 - angle * DEG, angle }
})
export type LapRing = (typeof LAP_RINGS)[number]
/** Each lap ring's radius, to the middle of its rim. */
export const LAP_RING_RADIUS = 1.25

/** A point in a wing's frame → world. */
export function inWing(wing: WingId, local: Vec3Tuple): Vec3Tuple {
  return toWorld(wingFrame(wing), local)
}

export function inLobby(local: Vec3Tuple): Vec3Tuple {
  return toWorld(LOBBY_FRAME, local)
}

/** A viewpoint at `position` (feet) looking at `target`, as camera yaw and pitch. */
export function lookingAt(position: Vec3Tuple, target: Vec3Tuple, eyeHeight = 1.6): Viewpoint {
  const dx = target[0] - position[0]
  const dz = target[2] - position[2]
  const dy = target[1] - (position[1] + eyeHeight)
  return { position, yaw: Math.atan2(-dx, -dz), pitch: Math.atan2(dy, Math.hypot(dx, dz)) }
}

export function frameFor(wing: WingId | 'lobby'): Frame {
  return wing === 'lobby' ? LOBBY_FRAME : wingFrame(wing)
}
