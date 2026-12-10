import { useRef } from 'react'
import { useGameStore } from '../../state/gameStore'
import { input } from '../input/input'
import { clearCourt } from '../hobbies/HobbyExhibits'
import { toggleShotGuide } from './shotGuide'
import { activityRuntime } from '../hobbies/activityRuntime'
import { handForMove, ROUTES } from '../hobbies/climbing'
import { greenZone, markerPosition, passCanScore, SET_SECONDS } from '../hobbies/curl'
import { LAP_RINGS } from '../placements'
import { runtime } from '../runtime'
import { RECORD_NAMES, formatSeconds } from './records'
import { useAnimationFrame } from './useAnimationFrame'

/** The heads-up displays for whatever game is running: a climb, a curl set, a shot, a parkour run, a lap. */
export function ActivityHud() {
  const activity = useGameStore((state) => state.activity)
  const holdingBall = useGameStore((state) => state.holdingBall)
  const courseRun = useGameStore((state) => state.courseRun)
  const shoesOn = useGameStore((state) => state.shoesOn)
  return (
    <>
      {activity?.kind === 'climb' ? <ClimbHud /> : null}
      {activity?.kind === 'curl' ? <CurlHud /> : null}
      {holdingBall && activity === null ? <BallHud /> : null}
      {courseRun !== null ? <CourseTimer /> : null}
      {shoesOn ? <LapStatus /> : null}
    </>
  )
}

function HudCard({ children, position = 'bottom' }: { children: React.ReactNode; position?: 'bottom' | 'top' }) {
  return (
    <div
      className={`pointer-events-none fixed left-1/2 z-20 w-[min(26rem,calc(100vw-2rem))] -translate-x-1/2 ${
        position === 'bottom'
          ? 'bottom-[max(7rem,calc(env(safe-area-inset-bottom)+6rem))] sm:bottom-24'
          : // Below the minimap and zone label until the screen is wide enough for the card to fit beside them.
            'top-[max(12.5rem,calc(env(safe-area-inset-top)+12rem))] sm:top-60 lg:top-[max(4.5rem,env(safe-area-inset-top))]'
      }`}
    >
      <div className="rounded-2xl bg-lab-night/85 px-4 py-3 text-white shadow-xl">{children}</div>
    </div>
  )
}

function ActivityButton({ label, onPress, wide = false, testId }: { label: string; onPress: () => void; wide?: boolean; testId?: string }) {
  return (
    <button
      type="button"
      data-testid={testId}
      className={`pointer-events-auto touch-none rounded-2xl bg-white/15 px-4 py-3 text-base font-bold text-white active:bg-lab-cyan active:text-lab-night ${wide ? 'flex-1' : ''}`}
      onPointerDown={(event) => {
        event.preventDefault()
        onPress()
      }}
    >
      {label}
    </button>
  )
}

function ClimbHud() {
  const isTouch = useGameStore((state) => state.isTouch)
  const bar = useRef<HTMLDivElement>(null)
  const hand = useRef<HTMLSpanElement>(null)
  const time = useRef<HTMLSpanElement>(null)
  useAnimationFrame(() => {
    const climb = activityRuntime.climb
    if (climb === null) {
      return
    }
    if (bar.current !== null) {
      bar.current.style.width = `${climb.stamina}%`
      bar.current.style.background = climb.stamina > 35 ? '#39d98a' : '#ff5a5a'
    }
    const needed = handForMove(climb.route, climb.hold)
    if (hand.current !== null) {
      hand.current.textContent = needed === 'left' ? '◀ LEFT hand (A / ←)' : needed === 'right' ? 'RIGHT hand (D / →) ▶' : 'Top!'
    }
    if (time.current !== null) {
      time.current.textContent = formatSeconds(climb.elapsed)
    }
  })
  const route = useGameStore((state) => (state.activity?.kind === 'climb' ? state.activity.route : 'green'))
  return (
    <HudCard>
      <p className="flex items-center justify-between font-mono text-xs uppercase">
        <span style={{ color: ROUTES[route].color }}>{route} route</span>
        <span ref={time} />
      </p>
      <p className="mt-2 text-center text-lg font-bold" aria-live="polite">
        <span ref={hand} />
      </p>
      <div className="mt-2 h-2.5 overflow-hidden rounded-full bg-white/15" aria-label="Grip">
        <div ref={bar} className="h-full rounded-full" style={{ width: '100%' }} />
      </div>
      <p className="mt-1 font-mono text-[0.7rem] text-white/60">Grip · {isTouch ? 'tap Leave to drop down' : 'Q to drop down'}</p>
      {isTouch ? (
        <div className="mt-3 flex gap-2">
          <ActivityButton label="◀ Left" wide onPress={() => (activityRuntime.touchHand = 'left')} />
          <ActivityButton label="Right ▶" wide onPress={() => (activityRuntime.touchHand = 'right')} />
          <ActivityButton label="Leave" onPress={() => (input.exitRequested = true)} />
        </div>
      ) : null}
    </HudCard>
  )
}

function CurlHud() {
  const isTouch = useGameStore((state) => state.isTouch)
  const marker = useRef<HTMLDivElement>(null)
  const zone = useRef<HTMLDivElement>(null)
  const reps = useRef<HTMLSpanElement>(null)
  const left = useRef<HTMLSpanElement>(null)
  useAnimationFrame(() => {
    const curl = activityRuntime.curl
    if (curl === null) {
      return
    }
    const [low, high] = greenZone(curl.reps)
    if (marker.current !== null) {
      marker.current.style.left = `${markerPosition(curl) * 100}%`
    }
    if (zone.current !== null) {
      zone.current.style.left = `${low * 100}%`
      zone.current.style.width = `${(high - low) * 100}%`
      // The green fades while the marker's pass can't score (it already has, or a miss spent it).
      zone.current.style.opacity = passCanScore(curl) ? '1' : '0.3'
    }
    if (reps.current !== null) {
      reps.current.textContent = `${curl.reps} reps`
    }
    if (left.current !== null) {
      left.current.textContent = `${Math.max(0, SET_SECONDS - curl.elapsed).toFixed(1)} s`
    }
  })
  return (
    <HudCard>
      <p className="flex items-center justify-between font-mono text-sm">
        <span ref={reps} className="font-bold" aria-live="polite" />
        <span ref={left} />
      </p>
      <div className="relative mt-3 h-6 rounded-full bg-white/15">
        <div ref={zone} className="absolute inset-y-0 rounded-full bg-[#39d98a]/70" />
        <div ref={marker} className="absolute top-1/2 h-8 w-1.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-white shadow-[0_0_10px_white]" />
      </div>
      <p className="mt-2 font-mono text-[0.7rem] text-white/60">
        {isTouch ? 'Tap Curl in the green, once per pass · a miss costs the next pass' : 'Space, E or click in the green, once per pass · a miss costs the next pass · Q to stop'}
      </p>
      {isTouch ? (
        <div className="mt-3 flex gap-2">
          <ActivityButton label="Curl!" wide onPress={() => (input.actionRequested = true)} testId="curl-button" />
          <ActivityButton label="Leave" onPress={() => (input.exitRequested = true)} />
        </div>
      ) : null}
    </HudCard>
  )
}

function BallHud() {
  const isTouch = useGameStore((state) => state.isTouch)
  const guideOn = useGameStore((state) => state.settings.shotGuide)
  const bar = useRef<HTMLDivElement>(null)
  const streak = useRef<HTMLSpanElement>(null)
  useAnimationFrame(() => {
    if (bar.current !== null) {
      bar.current.style.width = `${activityRuntime.ballCharge * 100}%`
    }
    if (streak.current !== null) {
      streak.current.textContent = `Streak ${activityRuntime.streak}`
    }
  })
  return (
    <HudCard>
      <p className="flex items-center justify-between font-mono text-xs uppercase">
        <span>Basketball{guideOn ? '' : ' · hard mode'}</span>
        <span ref={streak} />
      </p>
      <div className="mt-2 h-3 overflow-hidden rounded-full bg-white/15" aria-label="Shot power">
        <div ref={bar} className="h-full rounded-full bg-gradient-to-r from-[#39d98a] via-[#ffc94a] to-[#ff5a5a]" style={{ width: '0%' }} />
      </div>
      <p className="mt-1 font-mono text-[0.7rem] text-white/60">
        {isTouch
          ? 'Hold Use to charge, let go to shoot. For a 3, tap Jump as you let go.'
          : `Hold E to charge, release to shoot · for a 3, press Space as you release · G: guide ${guideOn ? 'off' : 'on'} · Q: put down`}
      </p>
      {isTouch ? (
        <div className="mt-2 flex gap-2">
          <ActivityButton label={guideOn ? 'Guide: on' : 'Guide: off'} onPress={toggleShotGuide} wide testId="shot-guide-toggle" />
          <ActivityButton label="Clear balls" onPress={clearCourt} wide testId="clear-balls" />
        </div>
      ) : null}
    </HudCard>
  )
}

function CourseTimer() {
  const run = useGameStore((state) => state.courseRun)
  const time = useRef<HTMLSpanElement>(null)
  useAnimationFrame(() => {
    if (run !== null && time.current !== null) {
      time.current.textContent = formatSeconds(runtime.time - run.startedAt)
    }
  })
  if (run === null) {
    return null
  }
  return (
    <HudCard position="top">
      <p className="flex items-center justify-between font-mono text-sm">
        <span className="text-lab-cyan">{RECORD_NAMES[run.courseId]}</span>
        <span ref={time} className="text-lg font-bold" data-testid="course-timer" />
      </p>
    </HudCard>
  )
}

function LapStatus() {
  const lap = useGameStore((state) => state.lap)
  const time = useRef<HTMLSpanElement>(null)
  useAnimationFrame(() => {
    if (time.current !== null) {
      time.current.textContent = lap?.startedAt === null || lap === null ? '' : formatSeconds(runtime.time - lap.startedAt)
    }
  })
  return (
    <div className="pointer-events-none fixed top-[max(3.6rem,env(safe-area-inset-top))] right-4 z-10 rounded-full bg-lab-night/80 px-3 py-1.5 font-mono text-xs text-white sm:right-6">
      Shoes on ·{' '}
      {lap === null || lap.startedAt === null ? 'run through the white ring to start a lap' : `ring ${lap.nextCheckpoint === 0 ? LAP_RINGS.length : lap.nextCheckpoint}/${LAP_RINGS.length} · `}
      <span ref={time} />
    </div>
  )
}
