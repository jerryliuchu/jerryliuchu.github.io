import { beforeAll, describe, expect, it, vi } from 'vitest'
import { DEG, HUB, polar, type Vec3Tuple } from '../../src/lab/layout'
import { footprintOverlapsTop } from '../../src/lab/physics/capsule'
import { ColliderWorld } from '../../src/lab/physics/colliders'
import { DEFAULT_TUNING, RUNNING_SHOES_MULTIPLIER, type MoveIntent, type PlayerController } from '../../src/lab/physics/playerController'
import { CATWALK_COURSE, HOBBY_PLACES, inWing, MAINTENANCE_COURSE } from '../../src/lab/placements'
import { capsuleFits, describeCollider, floatingStandingSpots, hasDrawnCover, recordLab, topSamples, type RecordedLab } from './support/geometry-lab'
import { canHop, canHopWalking, courseHops } from './support/geometry-courses'
import { BACK, FRAME_PATTERNS, frameClock, IDLE, JUMP_REACH, onDrawnTop, playerAt, SPRINT, WALK, yawToward, type FramePattern } from './support/geometry-play'

/**
 * Every surface a visitor can stand on is one they can see: no collider holds the player up in mid-air above what is
 * drawn, and props that are not meant as platforms (the plaque stands) offer no top at all. The checks run on the
 * real lab, with the real player controller, at the frame rates people play at.
 */

let lab: RecordedLab

beforeAll(() => {
  lab = recordLab()
})

/**
 * Plays `seconds` of frames at a frame pattern: `steer` picks each frame's input (given the time so far), and `check`
 * runs after each frame and stops the run by returning true.
 */
function play(player: PlayerController, pattern: FramePattern, seconds: number, steer: (time: number) => { intent: MoveIntent; yaw: number }, check: () => boolean): void {
  const nextFrame = frameClock(pattern)
  for (let time = 0; time < seconds; ) {
    const { intent, yaw } = steer(time)
    const frame = nextFrame()
    player.update(frame, intent, yaw)
    time += frame
    if (check()) {
      return
    }
  }
}

describe('every top a visitor can stand on is drawn', () => {
  it('no collider holds the player up more than 10 cm above what is drawn under them', () => {
    const floating = floatingStandingSpots(lab, 0.1)
    const colliders = [...new Set(floating.map((spot) => describeCollider(spot.box)))]
    expect(colliders).toEqual([])
  })

  it('no door can be stood on top of: each one meets the wall above its doorway', async () => {
    const quiet = vi.spyOn(console, 'info').mockImplementation(() => {})
    const { doorColliders } = await import('../../src/lab/world/Doors')
    quiet.mockRestore()
    const doors = doorColliders()
    const world = new ColliderWorld([...lab.colliders, ...doors])
    const standable = doors.flatMap((door) => topSamples(door, 0.1).filter(([x, z]) => capsuleFits(world, x, door.top, z, door)).map(() => describeCollider(door)))
    expect(doors.length).toBeGreaterThan(0)
    expect([...new Set(standable)]).toEqual([])
  })
})

describe('the catwalk railing', () => {
  const railingRadius = HUB.catwalkInnerRadius + 0.08
  const glassTop = HUB.catwalkTop + HUB.railingHeight
  const gaps = [CATWALK_COURSE.railingGapAngle, MAINTENANCE_COURSE.railingGapAngle]

  it('blocks from the catwalk up to the ceiling all the way round, except at the two course gaps', () => {
    const open: string[] = []
    for (let angle = 0; angle < 360; angle += 1) {
      const inGap = gaps.some((gap) => Math.abs(((angle - gap + 540) % 360) - 180) < 5)
      for (let y = HUB.catwalkTop + 0.05; y < HUB.height; y += 0.25) {
        const [x, , z] = polar(angle, railingRadius)
        const nearby = lab.world.query(x, z, x, z, [])
        const blocked = nearby.some((box) => y > box.bottom && y < box.top && footprintOverlapsTop(x, z, 1e-6, box))
        if (blocked === inGap) {
          open.push(`${angle}° at ${y.toFixed(2)} m: ${blocked ? 'blocked in a gap' : 'open'}`)
        }
      }
    }
    expect(open.slice(0, 5)).toEqual([])
  })

  it('cannot be landed on from any Maintenance platform, with or without the running shoes, at any frame rate', () => {
    const problems: string[] = []
    let runs = 0
    for (const pattern of FRAME_PATTERNS) {
      const angleStep = pattern === 120 ? 2.5 : 7.5
      for (const speedMultiplier of [1, RUNNING_SHOES_MULTIPLIER]) {
        for (const [index, platform] of MAINTENANCE_COURSE.platforms.entries()) {
          for (let angle = 240; angle <= 420; angle += angleStep) {
            for (const backUpSeconds of [0.25, 0.5, 0.75]) {
              runs += 1
              const problem = jumpAtRailing(platform, angle, backUpSeconds, pattern, speedMultiplier)
              if (problem !== null) {
                problems.push(`platform ${index + 1}, ${angle}°, ${pattern} fps, shoes ${speedMultiplier}: ${problem}`)
              }
            }
          }
        }
      }
    }
    expect(runs).toBeGreaterThan(3000)
    expect(problems.slice(0, 5)).toEqual([])
  })

  /** Backs up on a platform, then sprints at the railing and jumps off the edge; reports standing above the glass or on air. */
  function jumpAtRailing(platform: (typeof MAINTENANCE_COURSE.platforms)[number], angle: number, backUpSeconds: number, pattern: FramePattern, speedMultiplier: number): string | null {
    const player = playerAt(lab.world, [platform.at[0], platform.top + 0.02, platform.at[2]], speedMultiplier)
    const railing = polar(angle, railingRadius)
    const yaw = yawToward(player.position.x, player.position.z, railing[0], railing[2])
    let jumped = false
    let problem: string | null = null
    play(
      player,
      pattern,
      backUpSeconds + 2,
      (time) => {
        if (time < backUpSeconds) {
          return { intent: BACK, yaw }
        }
        if (!jumped && player.grounded && player.position.y > platform.top - 0.05) {
          // Jump as the ground runs out: when a point just ahead of the feet leaves the platform.
          const aheadX = player.position.x - Math.sin(yaw) * 0.15
          const aheadZ = player.position.z - Math.cos(yaw) * 0.15
          if (Math.hypot(aheadX - platform.at[0], aheadZ - platform.at[2]) > Math.min(...platform.size) / 2) {
            player.requestJump()
            jumped = true
          }
        }
        return { intent: SPRINT, yaw }
      },
      () => {
        if (!player.grounded) {
          return false
        }
        const radius = Math.hypot(player.position.x, player.position.z)
        if (player.position.y > glassTop && radius > HUB.catwalkInnerRadius - 0.05) {
          problem = `stood above the glass at ${player.position.y.toFixed(2)} m`
        } else if (!onDrawnTop(lab, player)) {
          problem = `stood on air at ${player.position.y.toFixed(2)} m`
        }
        return problem !== null
      },
    )
    return problem
  }

  it('leaves every course hop open, at every frame rate, with and without the running shoes', () => {
    const blocked: string[] = []
    const hops = courseHops(lab.world)
    for (const pattern of FRAME_PATTERNS) {
      for (const speedMultiplier of [1, RUNNING_SHOES_MULTIPLIER]) {
        for (const hop of hops) {
          if (!canHop(lab.world, hop, pattern, speedMultiplier)) {
            blocked.push(`${hop.course}: ${describeCollider(hop.from)} → ${describeCollider(hop.to)} at ${pattern} fps, shoes ${speedMultiplier}`)
          }
        }
      }
    }
    expect(hops.length).toBeGreaterThan(10)
    expect(blocked).toEqual([])
  })

  it('needs a sprint for every course hop: no walking jump makes one, however it is timed, at any frame rate', () => {
    const walkable: string[] = []
    const hops = courseHops(lab.world)
    for (const pattern of FRAME_PATTERNS) {
      for (const hop of hops) {
        if (canHopWalking(lab.world, hop, pattern)) {
          walkable.push(`${hop.course}: ${describeCollider(hop.from)} → ${describeCollider(hop.to)} at ${pattern} fps`)
        }
      }
    }
    expect(walkable).toEqual([])
  })
})

describe('the About desk chair', () => {
  /** The chair behind the About desk (furnishing.ts), in the About wing's frame. */
  const seat = inWing('about', [0, 0, -37.3])

  it('a jump onto it lands on the seat or the back, never on air above them', () => {
    const problems: string[] = []
    let chairLandings = 0
    for (const pattern of FRAME_PATTERNS) {
      for (const side of [-1, 1]) {
        const start = inWing('about', [side * 1.8, 0, -37.3])
        for (const intent of [WALK, SPRINT]) {
          for (let jumpAt = 0.3; jumpAt <= 1.3001; jumpAt += 0.1) {
            const player = playerAt(lab.world, start)
            const yaw = yawToward(start[0], start[2], seat[0], seat[2])
            let jumped = false
            let landed = false
            play(
              player,
              pattern,
              2,
              () => {
                const distance = Math.hypot(player.position.x - seat[0], player.position.z - seat[2])
                if (!jumped && player.grounded && distance - DEFAULT_TUNING.radius < jumpAt) {
                  player.requestJump()
                  jumped = true
                }
                return { intent: distance < 0.15 ? IDLE : intent, yaw }
              },
              () => {
                if (!player.grounded) {
                  return false
                }
                if (!onDrawnTop(lab, player)) {
                  problems.push(`${pattern} fps, jump at ${jumpAt.toFixed(1)} m: stood on air at ${player.position.y.toFixed(2)} m`)
                  return true
                }
                landed ||= jumped && player.position.y > 0.3
                return false
              },
            )
            chairLandings += landed ? 1 : 0
          }
        }
      }
    }
    expect(problems.slice(0, 5)).toEqual([])
    // Hopping up onto the chair still works.
    expect(chairLandings).toBeGreaterThan(20)
  })
})

describe('station plaque stands', () => {
  const posts = Object.values(HOBBY_PLACES.plaques).map((plaque) => inWing('hobbies', plaque.position))

  it('cannot be stood on: a walk or a sprint and a jump at one never lands on top', () => {
    const landings: string[] = []
    for (const pattern of [60, 120, 'jittery'] as const) {
      for (const post of posts) {
        for (let approach = 0; approach < 360; approach += 22.5) {
          for (const intent of [WALK, SPRINT]) {
            for (let jumpAt = 0.3; jumpAt <= 1.5001; jumpAt += 0.1) {
              const start: Vec3Tuple = [post[0] + Math.sin(approach * DEG) * 2.5, 0, post[2] + Math.cos(approach * DEG) * 2.5]
              const player = playerAt(lab.world, start)
              let jumped = false
              play(
                player,
                pattern,
                2,
                () => {
                  const distance = Math.hypot(player.position.x - post[0], player.position.z - post[2])
                  if (!jumped && distance <= jumpAt) {
                    player.requestJump()
                    jumped = true
                  }
                  return { intent, yaw: yawToward(player.position.x, player.position.z, post[0], post[2]) }
                },
                () => {
                  const distance = Math.hypot(player.position.x - post[0], player.position.z - post[2])
                  if (player.grounded && player.position.y > 0.05 && distance < 0.6) {
                    landings.push(`post at (${post[0].toFixed(1)}, ${post[2].toFixed(1)}), from ${approach}°: stood at ${player.position.y.toFixed(2)} m`)
                    return true
                  }
                  return false
                },
              )
            }
          }
        }
      }
    }
    expect(landings.slice(0, 5)).toEqual([])
  })

  it('leave nothing near the hoop to stand on within a jump of the floor', () => {
    const rim = inWing('hobbies', HOBBY_PLACES.hoop.rim)
    const perches: string[] = []
    for (const box of lab.colliders) {
      if (box.top <= 0 || box.top > JUMP_REACH) {
        continue
      }
      for (const [x, z] of topSamples(box, 0.05)) {
        if (Math.hypot(x - rim[0], z - rim[2]) < 4 && hasDrawnCover(lab.drawn, x, box.top + DEFAULT_TUNING.height, z) && capsuleFits(lab.world, x, box.top, z, box)) {
          perches.push(describeCollider(box))
          break
        }
      }
    }
    expect(perches).toEqual([])
  })
})
