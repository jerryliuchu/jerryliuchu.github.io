import { PROJECT_SLIDES, WORK_SLIDES } from '../../content'
import type { WingId } from '../../state/ids'
import { WINGS } from '../layout'
import {
  ABOUT_PLACES,
  EDUCATION_PLACES,
  GALLERY,
  HOBBY_PLACES,
  PROJECT_PLACES,
  WORK_PLACES,
} from '../placements'
import type { WorldBuilder } from './builder'
import { crate, desk, plant, serverRack, shelf } from './kit'

/**
 * The static furniture of each wing: everything that never moves. The interactive parts that sit on it (screens,
 * buttons, gadgets, the dumbbell…) are React components in exhibits/ and hobbies/, placed from the same placements.
 */
export const FURNISHERS: Record<WingId, (builder: WorldBuilder) => void> = {
  work: furnishWork,
  projects: furnishProjects,
  education: furnishEducation,
  hobbies: furnishHobbies,
  about: furnishAbout,
}

/** The frame around a gallery screen and the console in front of it. */
function galleryScreenAndConsole(builder: WorldBuilder, accent: string): void {
  const [x, y, z] = GALLERY.screen.position
  const [width, height] = GALLERY.screen.size
  builder.box([x, y, z - 0.06], [width + 0.5, height + 0.5, 0.1], { color: builder.palette.trimDark, collide: false })
  builder.box([x, y - height / 2 - 0.3, z - 0.02], [width + 0.5, 0.06, 0.06], { color: accent, kind: 'glow' })
  builder.box([x, y + height / 2 + 0.3, z - 0.02], [width + 0.5, 0.06, 0.06], { color: accent, kind: 'glow' })
  const [cx, , cz] = GALLERY.console.position
  const [cw, ch, cd] = GALLERY.console.size
  builder.box([cx, (ch - 0.1) / 2, cz], [cw, ch - 0.1, cd], { color: builder.palette.trim })
  builder.box([cx, ch - 0.05, cz], [cw + 0.1, 0.1, cd + 0.1], { color: builder.palette.panel, collide: false })
  builder.box([cx, ch - 0.11, cz + cd / 2 + 0.04], [cw, 0.04, 0.03], { color: accent, kind: 'glow' })
  builder.box([cx, ch - 0.06, cz + 0.05], [0.9, 0.012, 0.3], { color: builder.palette.trimDark, collide: false })
}

function workstation(builder: WorldBuilder, base: [number, number, number], screenColor: string): void {
  desk(builder, base, [2, 0.76, 0.8])
  const [x, y, z] = base
  for (const offset of [-0.45, 0.45]) {
    builder.box([x + offset, y + 1.12, z - 0.18], [0.8, 0.5, 0.05], { color: builder.palette.trimDark, collide: false })
    builder.box([x + offset, y + 1.12, z - 0.15], [0.72, 0.42, 0.01], { color: screenColor, kind: 'glow' })
    builder.box([x + offset, y + 0.82, z - 0.2], [0.08, 0.14, 0.08], { color: builder.palette.trim, collide: false })
  }
}

function furnishWork(builder: WorldBuilder): void {
  const accent = WINGS.work.color
  galleryScreenAndConsole(builder, accent)
  // The timeline: a glowing floor line with a pylon per job (labels and interaction are in Timeline.tsx).
  const { x, nearZ, farZ } = WORK_PLACES.timeline
  builder.box([x, 0.015, (nearZ + farZ) / 2], [0.12, 0.03, nearZ - farZ + 1.2], { color: accent, kind: 'glow' })
  const count = WORK_SLIDES.length
  for (let index = 0; index < count; index++) {
    const z = count === 1 ? nearZ : nearZ + ((farZ - nearZ) * index) / (count - 1)
    builder.cylinder([x, 0, z], 0.28, 0.9, { color: builder.palette.trim, segments: 8, collide: true })
    builder.cylinder([x, 0.9, z], 0.3, 0.05, { color: accent, kind: 'glow', segments: 8 })
  }
  // The patent display case: a pedestal and a glass case (the document inside is in PatentCase.tsx).
  const [px, , pz] = WORK_PLACES.patentCase.position
  builder.box([px, 0.5, pz], [0.85, 1, 1.1], { color: builder.palette.trim, yaw: WORK_PLACES.patentCase.yaw })
  builder.box([px, 1.4, pz], [0.75, 0.8, 1.0], { color: builder.palette.glass, kind: 'glass', collide: true, yaw: WORK_PLACES.patentCase.yaw })
  builder.box([px, 1.01, pz], [0.9, 0.03, 1.15], { color: builder.palette.glowGold, kind: 'glow', yaw: WORK_PLACES.patentCase.yaw })
  for (const rack of WORK_PLACES.racks) {
    serverRack(builder, rack, { yaw: -Math.PI / 2, height: WORK_PLACES.rackHeight })
  }
  crate(builder, WORK_PLACES.coreCrate.position, WORK_PLACES.coreCrate.size)
  for (const deskBase of WORK_PLACES.desks) {
    workstation(builder, deskBase, accent)
  }
  plant(builder, [-3.4, 0, -24.9])
  plant(builder, [3.4, 0, -24.9])
}

function furnishProjects(builder: WorldBuilder): void {
  const accent = WINGS.projects.color
  galleryScreenAndConsole(builder, accent)
  const pedestals = PROJECT_PLACES.pedestals.slice(0, Math.min(PROJECT_SLIDES.length, PROJECT_PLACES.pedestals.length))
  for (const pedestal of pedestals) {
    const [x, , z] = pedestal.position
    builder.cylinder([x, 0, z], 0.62, 0.12, { color: builder.palette.trimDark, segments: 6 })
    builder.cylinder([x, 0, z], 0.52, PROJECT_PLACES.pedestalHeight, { color: builder.palette.panel, segments: 6, collide: true })
    builder.cylinder([x, PROJECT_PLACES.pedestalHeight, z], 0.56, 0.05, { color: accent, kind: 'glow', segments: 6 })
  }
  const [bx, by, bz] = PROJECT_PLACES.pegboard.position
  const [bw, bh] = PROJECT_PLACES.pegboard.size
  builder.box([bx, by, bz + 0.035], [bw + 0.3, bh + 0.3, 0.05], { color: builder.palette.trimDark, collide: false })
  builder.box([bx, by - bh / 2 - 0.2, bz + 0.03], [bw + 0.3, 0.05, 0.06], { color: accent, kind: 'glow' })
  crate(builder, PROJECT_PLACES.cabinet.position, PROJECT_PLACES.cabinet.size, { color: builder.palette.panelDark })
  shelf(builder, PROJECT_PLACES.shelf.position, PROJECT_PLACES.shelf.width, { depth: PROJECT_PLACES.shelf.depth })
  // A workbench of half-built prototypes in the middle.
  desk(builder, [0, 0, -28.2], [3.2, 0.9, 1.2])
  for (const [offset, height, color, kind] of [
    [-1.1, 0.25, builder.palette.metal, 'solid'],
    [-0.4, 0.4, accent, 'solid'],
    [0.5, 0.18, builder.palette.glowGold, 'glow'],
    [1.1, 0.32, builder.palette.metalDark, 'solid'],
  ] as const) {
    builder.box([offset, 0.9 + height / 2, -28.2], [0.35, height, 0.35], { color, kind, collide: false, yaw: offset })
  }
  plant(builder, [-10.2, 0, -39.2], 1.2)
  plant(builder, [10.2, 0, -39.2], 1.2)
}

function furnishEducation(builder: WorldBuilder): void {
  const accent = WINGS.education.color
  const [dx, dy, dz] = EDUCATION_PLACES.diploma.position
  const [dw, dh] = EDUCATION_PLACES.diploma.size
  builder.box([dx, dy, dz - 0.05], [dw + 0.4, dh + 0.4, 0.08], { color: builder.palette.berkeleyBlue, collide: false })
  builder.box([dx, dy, dz - 0.04], [dw + 0.16, dh + 0.16, 0.04], { color: accent, kind: 'glow' })
  const [gx, gy, gz] = EDUCATION_PLACES.gpa.position
  const [gw, gh] = EDUCATION_PLACES.gpa.size
  builder.box([gx - 0.05, gy, gz], [0.08, gh + 0.3, gw + 0.3], { color: builder.palette.trimDark, collide: false })
  // The course shelf: a two-level shelf unit along the right wall.
  const [sx, , sz] = EDUCATION_PLACES.courseShelf.position
  const shelfWidth = EDUCATION_PLACES.courseShelf.width
  builder.box([sx + 0.2, 1.1, sz], [0.4, 2.2, shelfWidth], { color: builder.palette.trim })
  for (const height of [0.3, 1.05, 1.95]) {
    builder.box([sx - 0.05, height, sz], [0.55, 0.06, shelfWidth], { color: builder.palette.metal, collide: false })
    builder.box([sx - 0.33, height - 0.04, sz], [0.02, 0.03, shelfWidth], { color: accent, kind: 'glow' })
  }
  desk(builder, EDUCATION_PLACES.readingTable.position, [3, 0.8, 1.4] as [number, number, number], { color: builder.palette.wood })
  builder.box([0.5, 1.15, -30.7], [0.9, 0.55, 0.05], { color: builder.palette.trimDark, collide: false })
  builder.box([0.5, 1.15, -30.67], [0.82, 0.47, 0.01], { color: accent, kind: 'glow' })
  for (const cabinet of [EDUCATION_PLACES.lowCabinet, EDUCATION_PLACES.tallCabinet]) {
    crate(builder, cabinet.position, cabinet.size, { color: builder.palette.panelDark })
    const [cx, , cz] = cabinet.position
    const drawers = Math.round(cabinet.size[1] / 0.45)
    for (let drawer = 0; drawer < drawers; drawer++) {
      builder.box([cx, 0.25 + drawer * 0.45, cz + cabinet.size[2] / 2 + 0.01], [0.35, 0.05, 0.03], { color: builder.palette.metal, collide: false })
    }
  }
  // Banners in Berkeley blue and gold.
  for (const x of [-4.5, 4.5]) {
    builder.box([x, 4.3, -37.8], [1.2, 2.4, 0.04], { color: builder.palette.berkeleyBlue, collide: false })
    builder.box([x, 3.15, -37.77], [1.2, 0.12, 0.02], { color: builder.palette.berkeleyGold, kind: 'glow' })
  }
  plant(builder, [8.1, 0, -36.8])
  plant(builder, [-8.1, 0, -25.2])
}

function furnishHobbies(builder: WorldBuilder): void {
  const accent = WINGS.hobbies.color
  // Climbing wall: a dark textured panel with a crash mat below (holds are in ClimbingWall.tsx).
  const wall = HOBBY_PLACES.climbingWall
  const wallWidth = wall.right - wall.left
  const wallCenter = (wall.left + wall.right) / 2
  builder.box([wallCenter, (wall.bottom + wall.top) / 2, wall.face - 0.15], [wallWidth, wall.top - wall.bottom, 0.3], { color: builder.palette.climbingWall })
  for (let row = 0; row < 8; row++) {
    for (let column = 0; column < 8; column++) {
      if ((row + column) % 2 === 0) {
        builder.box(
          [wall.left + (column + 0.5) * (wallWidth / 8), wall.bottom + (row + 0.5) * ((wall.top - wall.bottom) / 8), wall.face + 0.005],
          [wallWidth / 8 - 0.05, (wall.top - wall.bottom) / 8 - 0.05, 0.01],
          { color: builder.palette.climbingWallAlt, collide: false },
        )
      }
    }
  }
  builder.box([wallCenter, wall.top + 0.1, wall.face - 0.1], [wallWidth + 0.2, 0.2, 0.4], { color: builder.palette.trim })
  builder.box([wallCenter, wall.top + 0.02, wall.face + 0.11], [wallWidth, 0.05, 0.03], { color: accent, kind: 'glow' })
  const mat = HOBBY_PLACES.crashMat
  builder.box([wallCenter, mat.top / 2, (mat.minZ + mat.maxZ) / 2], [wallWidth, mat.top, mat.maxZ - mat.minZ], { color: builder.palette.mat })
  builder.box([wallCenter, mat.top + 0.005, (mat.minZ + mat.maxZ) / 2], [wallWidth - 0.1, 0.01, mat.maxZ - mat.minZ - 0.1], { color: builder.palette.crashMat, collide: false })

  // Basketball: a half court with a backboard (the rim and net are drawn by Hoop in hobbies/HobbyExhibits.tsx).
  const [boardX, boardY, boardZ] = HOBBY_PLACES.hoop.board
  builder.box([boardX, boardY, boardZ], HOBBY_PLACES.hoop.boardSize, { color: builder.palette.white })
  builder.box([boardX, boardY - 0.15, boardZ + 0.035], [0.6, 0.45, 0.01], { color: builder.palette.trim, collide: false })
  builder.box([boardX, boardY - 0.15, boardZ + 0.04], [0.52, 0.37, 0.01], { color: builder.palette.white, collide: false })
  builder.box([boardX, boardY + 0.6, boardZ - 0.2], [0.2, 0.2, 0.5], { color: builder.palette.trim, collide: false })
  const [rimX, , rimZ] = HOBBY_PLACES.hoop.rim
  const courtLine = { color: builder.palette.courtLine, collide: false } as const
  builder.box([rimX, 0.012, HOBBY_PLACES.freeThrowZ], [3.6, 0.01, 0.06], courtLine)
  builder.box([rimX - 1.8, 0.012, (HOBBY_PLACES.freeThrowZ + boardZ) / 2], [0.06, 0.01, boardZ - HOBBY_PLACES.freeThrowZ], courtLine)
  builder.box([rimX + 1.8, 0.012, (HOBBY_PLACES.freeThrowZ + boardZ) / 2], [0.06, 0.01, boardZ - HOBBY_PLACES.freeThrowZ], courtLine)
  builder.box([rimX, 0.008, (HOBBY_PLACES.freeThrowZ + boardZ) / 2], [3.5, 0.008, boardZ - HOBBY_PLACES.freeThrowZ - 0.1], { color: builder.palette.courtKey, collide: false })
  // The 3-point line, dashed; where the court is narrower than the arc, the dashes stop at the side wall.
  const threePoint = HOBBY_PLACES.hoop.threePointDistance
  const courtHalfWidth = WINGS.hobbies.width / 2 - 0.4
  for (let segment = 0; segment < 32; segment++) {
    const angle = Math.PI + (segment / 31) * Math.PI
    const x = rimX + Math.cos(angle) * threePoint
    if (Math.abs(x) > courtHalfWidth) {
      continue
    }
    builder.box([x, 0.012, rimZ - Math.sin(angle) * threePoint], [0.6, 0.01, 0.06], { ...courtLine, yaw: -angle + Math.PI / 2 })
  }
  crate(builder, HOBBY_PLACES.ballRack.position, HOBBY_PLACES.ballRack.size, { color: builder.palette.trim })

  // Lifting corner: a dumbbell rack and a bench.
  const rack = HOBBY_PLACES.dumbbellRack
  builder.box([rack.position[0], rack.size[1] / 2, rack.position[2]], [rack.size[0], rack.size[1], rack.size[2]], { color: builder.palette.trim, yaw: rack.yaw })
  for (const offset of [-0.7, -0.35, 0.35, 0.7]) {
    builder.cylinder([rack.position[0] - 0.1, rack.size[1], rack.position[2] + offset], 0.1, 0.12, { color: builder.palette.rubber, segments: 8 })
  }
  const bench = HOBBY_PLACES.bench
  builder.box([bench.position[0], bench.size[1] / 2, bench.position[2]], bench.size, { color: builder.palette.rubber })
  builder.box([bench.position[0], bench.size[1] + 0.04, bench.position[2]], [bench.size[0] + 0.05, 0.08, bench.size[2] + 0.05], { color: '#2f3a46', collide: false })

  // The shoes' bench by the entrance, and the language notebook's desk.
  const shoesBench = HOBBY_PLACES.shoesBench
  builder.box([shoesBench.position[0], shoesBench.size[1] / 2, shoesBench.position[2]], shoesBench.size, { color: builder.palette.wood })
  const notebookDesk = HOBBY_PLACES.notebookDesk
  desk(builder, notebookDesk.position, [notebookDesk.size[0], notebookDesk.size[1], notebookDesk.size[2]], { yaw: notebookDesk.yaw, color: builder.palette.wood })
  const [nx, , nz] = notebookDesk.position
  builder.cylinder([nx - 0.25, 0.78, nz + 0.65], 0.1, 0.04, { color: builder.palette.trim, segments: 8 })
  builder.box([nx - 0.25, 1.05, nz + 0.65], [0.04, 0.5, 0.04], { color: builder.palette.trim, collide: false })
  builder.box([nx - 0.1, 1.3, nz + 0.65], [0.3, 0.06, 0.2], { color: builder.palette.glowGold, kind: 'glow' })

  // Plaque stands for each station (the plaque faces are in StationPlaque.tsx). A stand's top is tucked under its
  // plaque, so its collider runs on up to the ceiling and leaves no perch: one would put a visitor inside the plaque,
  // and by the hoop it would lift a shooter a meter above the floor.
  const postSize = 0.12
  const postHeight = 1.1
  const ceiling = WINGS.hobbies.height
  for (const plaque of Object.values(HOBBY_PLACES.plaques)) {
    const [px, , pz] = plaque.position
    builder.box([px, postHeight / 2, pz], [postSize, postHeight, postSize], { color: builder.palette.trim, collide: false, yaw: plaque.yaw })
    builder.collider([px, ceiling / 2, pz], [postSize, ceiling, postSize], { yaw: plaque.yaw })
    builder.box([px, 0.02, pz], [0.5, 0.04, 0.5], { color: builder.palette.trimDark, collide: false, yaw: plaque.yaw })
  }
  const [sx, sy, sz] = HOBBY_PLACES.introSign.position
  const [sw, sh] = HOBBY_PLACES.introSign.size
  builder.box([sx, sy, sz + 0.035], [sw + 0.3, sh + 0.3, 0.05], { color: builder.palette.trimDark, collide: false })
}

function furnishAbout(builder: WorldBuilder): void {
  const accent = WINGS.about.color
  // A rug and the desk with its chair. The chair's seat and back are its colliders, so a jump onto it lands on the seat.
  builder.box([0, 0.008, -34.5], [7, 0.016, 5], { color: '#c9b6a2', collide: false })
  desk(builder, ABOUT_PLACES.desk.position, [3, 0.78, 1.2], { color: builder.palette.wood })
  builder.box([0.75, 0.84, -36.45], [0.25, 0.1, 0.2], { color: builder.palette.trim, collide: false })
  builder.box([0, 0.5, -37.3], [0.6, 0.1, 0.6], { color: builder.palette.rubber })
  builder.box([0, 0.95, -37.58], [0.6, 0.8, 0.1], { color: builder.palette.rubber })
  builder.cylinder([0, 0, -37.3], 0.05, 0.45, { color: builder.palette.metal, segments: 6 })
  const [fx, fy, fz] = ABOUT_PLACES.photo.position
  const [fw, fh] = ABOUT_PLACES.photo.size
  builder.box([fx, fy, fz - 0.05], [fw + 0.24, fh + 0.24, 0.08], { color: builder.palette.wood, collide: false })

  // Bookshelf with books, a side table beside it, and a couch.
  const bookshelf = ABOUT_PLACES.bookshelf
  crate(builder, bookshelf.position, bookshelf.size, { color: builder.palette.wood })
  const bookColors = ['#c0392b', '#2e86c1', '#f1c40f', '#27ae60', '#8e44ad', '#e67e22', '#16a085', '#d35400']
  for (let row = 0; row < 3; row++) {
    let x = bookshelf.position[0] - bookshelf.size[0] / 2 + 0.15
    for (let book = 0; x < bookshelf.position[0] + bookshelf.size[0] / 2 - 0.2; book++) {
      const width = 0.08 + ((book * 7 + row * 3) % 5) * 0.025
      const height = 0.32 + ((book * 3 + row) % 4) * 0.05
      builder.box([x + width / 2, 0.15 + row * 0.62 + height / 2, bookshelf.position[2] + 0.32], [width, height, 0.04], {
        color: bookColors[(book + row * 3) % bookColors.length]!,
        collide: false,
      })
      x += width + 0.02
    }
  }
  crate(builder, ABOUT_PLACES.sideTable.position, ABOUT_PLACES.sideTable.size, { color: builder.palette.panelDark })
  const couch = ABOUT_PLACES.couch
  const [cx, , cz] = couch.position
  builder.box([cx, 0.22, cz], [couch.size[0], 0.44, couch.size[2]], { color: '#5d6d7e' })
  builder.box([cx, 0.62, cz - couch.size[2] / 2 + 0.1], [couch.size[0], 0.5, 0.2], { color: '#566573' })
  for (const side of [-1, 1]) {
    builder.box([cx + side * (couch.size[0] / 2 - 0.1), 0.55, cz], [0.2, 0.3, couch.size[2]], { color: '#566573', collide: false })
  }

  // The faith corner: a warmly lit alcove with a bench (the verse and note are in FaithCorner.tsx).
  const faith = ABOUT_PLACES.faith
  builder.box([faith.alcove.minX + 0.05, 2.45, (faith.alcove.minZ + faith.alcove.maxZ) / 2], [0.06, 0.05, faith.alcove.maxZ - faith.alcove.minZ], { color: builder.palette.glowGold, kind: 'glow' })
  builder.box([(faith.alcove.minX + faith.alcove.maxX) / 2, 0.01, (faith.alcove.minZ + faith.alcove.maxZ) / 2], [faith.alcove.maxX - faith.alcove.minX, 0.02, faith.alcove.maxZ - faith.alcove.minZ], { color: '#e8d9b5', collide: false })
  const [vx, vy, vz] = faith.verse.position
  const [vw, vh] = faith.verse.size
  builder.box([vx - 0.04, vy, vz], [0.06, vh + 0.24, vw + 0.24], { color: builder.palette.wood, collide: false })
  const [lx, , lz] = faith.lectern.position
  builder.box([lx, 0.55, lz], [0.4, 1.1, 0.4], { color: builder.palette.wood, yaw: faith.lectern.yaw })
  builder.box([faith.bench.position[0], faith.bench.size[1] / 2, faith.bench.position[2]], faith.bench.size, { color: builder.palette.wood })

  // Printer cabinet, coffee counter, the pneumatic mail tube, and the two link terminals' stands.
  const printer = ABOUT_PLACES.printer
  crate(builder, printer.position, printer.size, { yaw: printer.yaw, color: builder.palette.panelDark })
  const coffee = ABOUT_PLACES.coffee
  crate(builder, coffee.position, [coffee.size[0], coffee.size[1], coffee.size[2]], { yaw: coffee.yaw, color: builder.palette.panel })
  const [tx, , tz] = ABOUT_PLACES.tube.position
  builder.cylinder([tx, 0, tz], ABOUT_PLACES.tube.radius, 6, { color: builder.palette.glass, kind: 'glass', segments: 12, collide: true })
  builder.cylinder([tx, 0, tz], ABOUT_PLACES.tube.radius + 0.06, 0.25, { color: builder.palette.metal, segments: 12 })
  builder.cylinder([tx, 1.45, tz], ABOUT_PLACES.tube.radius + 0.07, 0.08, { color: accent, kind: 'glow', segments: 12 })
  for (const terminal of [ABOUT_PLACES.linkedin, ABOUT_PLACES.github]) {
    const [x, , z] = terminal.position
    builder.cylinder([x, 0, z], 0.32, 0.95, { color: builder.palette.trim, segments: 8, collide: true })
    builder.cylinder([x, 0.95, z], 0.34, 0.04, { color: accent, kind: 'glow', segments: 8 })
  }
  plant(builder, [-9.2, 0, -25.2], 1.1)
  plant(builder, [9.2, 0, -39.2], 1.1)
}
