import { useId, useRef, type KeyboardEvent, type MouseEvent } from 'react'
import { useGameStore } from '../../../state/gameStore'
import { DATA_CORE_IDS, WING_IDS, WING_NAMES, WING_SUBTITLES, type WingId, type ZoneId } from '../../../state/ids'
import { CORRIDOR, ELEVATOR, HUB, LOBBY, VAULT, WINGS, zoneAt } from '../../layout'
import { runtime } from '../../runtime'
import { TOUR_STOPS } from '../../systems/tour'
import { useAnimationFrame } from '../useAnimationFrame'
import { travelTo } from './travel'

/**
 * The lab's floor plan, drawn from the same layout the 3D world is built from. SVG units are meters in world space:
 * x to the right, world −z (north, toward the work wing) up. Both maps sit on a dark background in either theme.
 */

/** The whole lab fits in this square around the atrium's center (the hobbies wing reaches about 48 m out). */
export const FULL_PLAN_VIEWBOX = '-50 -50 100 100'

/** Keeps a label upright at `radius` meters out along a compass angle. */
function uprightAt(angle: number, radius: number): string {
  return `rotate(${angle}) translate(0 ${-radius}) rotate(${-angle})`
}

/**
 * Props that make an SVG group a keyboard-usable button (Enter activates; Space is the game's jump key). Tour badges sit
 * inside their room's button, so the innermost button handles the event and the room underneath doesn't also travel.
 */
function svgButton(label: string, activate: () => void) {
  return {
    role: 'button' as const,
    tabIndex: 0,
    'aria-label': label,
    className: 'pointer-events-auto cursor-pointer outline-none focus-visible:[&_:is(rect,circle)]:stroke-white',
    onClick: (event: MouseEvent) => {
      event.stopPropagation()
      activate()
    },
    onKeyDown: (event: KeyboardEvent) => {
      if (event.key === 'Enter') {
        event.preventDefault()
        event.stopPropagation()
        activate()
      }
    },
  }
}

interface NumberedStop {
  index: number
  title: string
}

/** Each guided-tour stop belongs to the room its viewpoint stands in (the lobby counts as the atrium's). */
const TOUR_STOPS_BY_ZONE: ReadonlyMap<ZoneId, NumberedStop[]> = (() => {
  const byZone = new Map<ZoneId, NumberedStop[]>()
  TOUR_STOPS.forEach((stop, index) => {
    const [x, , z] = stop.viewpoint.position
    const zone = zoneAt(x, z)
    byZone.set(zone, [...(byZone.get(zone) ?? []), { index, title: stop.title }])
  })
  return byZone
})()

/**
 * Rooms, corridors and labels. With `interactive`, every room is a fast-travel button and the guided tour's numbered
 * stops sit on their rooms' labels (so they never cover them). The vault stays off the map until it's unlocked.
 */
export function FloorPlan({ interactive, zone }: { interactive: boolean; zone: ZoneId }) {
  const gridId = useId()
  const atriumHere = zone === 'hub'
  const vaultUnlocked = useGameStore((state) => state.collected.length >= DATA_CORE_IDS.length)
  return (
    <>
      <defs>
        <pattern id={gridId} width="4" height="4" patternUnits="userSpaceOnUse">
          <path d="M 4 0 L 0 0 0 4" fill="none" stroke="rgba(159,179,198,0.12)" strokeWidth="0.15" />
        </pattern>
      </defs>
      <rect x="-60" y="-60" width="120" height="120" fill={`url(#${gridId})`} />
      <g transform={`rotate(${LOBBY.angle})`}>
        <rect x={-LOBBY.width / 2} y={-ELEVATOR.end} width={LOBBY.width} height={ELEVATOR.end - HUB.radius} fill="rgba(255,255,255,0.08)" stroke="rgba(255,255,255,0.35)" strokeWidth="0.3" />
        {vaultUnlocked || zone === 'vault' ? (
          <rect x={VAULT.minX} y={-VAULT.end} width={VAULT.maxX - VAULT.minX} height={VAULT.end - VAULT.start} fill="rgba(255,201,74,0.12)" stroke="rgba(255,201,74,0.7)" strokeWidth="0.3" />
        ) : null}
      </g>
      {WING_IDS.map((wing) => (
        <WingRoom
          key={wing}
          wing={wing}
          interactive={interactive}
          here={zone === `wing:${wing}` || zone === `corridor:${wing}`}
          stops={interactive ? (TOUR_STOPS_BY_ZONE.get(`wing:${wing}`) ?? []) : []}
        />
      ))}
      <circle r={HUB.radius} fill={atriumHere ? 'rgba(63,224,247,0.16)' : 'rgba(255,255,255,0.1)'} stroke="rgba(63,224,247,0.8)" strokeWidth={atriumHere ? 0.7 : 0.4} />
      <circle r={HUB.tableRadius} fill="rgba(63,224,247,0.5)" />
      <g {...(interactive ? svgButton('Go to the atrium', () => travelTo({ kind: 'atrium' })) : {})}>
        <circle r="5" cy="-4.6" fill="transparent" />
        <text y="-4" textAnchor="middle" fontSize="2.4" fontWeight="700" fill="#fff">
          Atrium
        </text>
      </g>
      <text transform={uprightAt(LOBBY.angle, (ELEVATOR.start + ELEVATOR.end) / 2 + 0.7)} textAnchor="middle" fontSize="1.8" fill="rgba(255,255,255,0.7)">
        Elevator
      </text>
      {interactive ? (
        <g transform={uprightAt(LOBBY.angle, (LOBBY.start + LOBBY.end) / 2)}>
          <StopBadges stops={TOUR_STOPS_BY_ZONE.get('hub') ?? []} y={0} />
        </g>
      ) : null}
    </>
  )
}

const BADGE_RADIUS = 1.6
const BADGE_SPACING = 4.2

/** Numbered tour-stop buttons in a row centred at (0, y). */
function StopBadges({ stops, y }: { stops: readonly NumberedStop[]; y: number }) {
  const firstX = -((stops.length - 1) * BADGE_SPACING) / 2
  return (
    <>
      {stops.map((stop, position) => (
        <g
          key={stop.index}
          {...svgButton(`Tour stop ${stop.index + 1}: ${stop.title}`, () => travelTo({ kind: 'tour', stop: stop.index }))}
          transform={`translate(${firstX + position * BADGE_SPACING} ${y})`}
        >
          <circle r={BADGE_RADIUS} fill="#0b1520" stroke="#ffc94a" strokeWidth="0.35" />
          <text y="0.7" textAnchor="middle" fontSize="1.9" fontWeight="700" fill="#ffc94a">
            {stop.index + 1}
          </text>
        </g>
      ))}
    </>
  )
}

function WingRoom({ wing, interactive, here, stops }: { wing: WingId; interactive: boolean; here: boolean; stops: readonly NumberedStop[] }) {
  const spec = WINGS[wing]
  const labelRadius = CORRIDOR.end + spec.depth / 2
  return (
    <g {...(interactive ? svgButton(`Go to ${WING_NAMES[wing]}`, () => travelTo({ kind: 'wing', wing })) : {})}>
      <g transform={`rotate(${spec.angle})`}>
        <rect x={-CORRIDOR.width / 2} y={-CORRIDOR.end} width={CORRIDOR.width} height={CORRIDOR.end - HUB.radius} fill="rgba(255,255,255,0.08)" />
        <rect
          x={-spec.width / 2}
          y={-(CORRIDOR.end + spec.depth)}
          width={spec.width}
          height={spec.depth}
          rx="1"
          fill={`${spec.color}${here ? '66' : '33'}`}
          stroke={spec.color}
          strokeWidth={here ? 0.9 : 0.5}
        />
      </g>
      <g transform={uprightAt(spec.angle, labelRadius)}>
        <text textAnchor="middle" fontSize="2.6" fontWeight="700" fill="#fff">
          {WING_NAMES[wing]}
        </text>
        <text y="3" textAnchor="middle" fontSize="1.9" fill="rgba(255,255,255,0.7)">
          {WING_SUBTITLES[wing]}
        </text>
        <StopBadges stops={stops} y={-4.6} />
      </g>
    </g>
  )
}

/** "You are here": a gold arrow in a ring that follows the player and points where they look. */
export function PlayerMarker({ size = 1 }: { size?: number }) {
  const marker = useRef<SVGGElement>(null)
  useAnimationFrame(() => {
    const player = runtime.player
    if (player !== null && marker.current !== null) {
      const position = player.renderPosition
      // Yaw turns counter-clockwise seen from above; SVG rotation is clockwise, so the sign flips.
      marker.current.setAttribute('transform', `translate(${position.x} ${position.z}) rotate(${(-runtime.look.yaw * 180) / Math.PI}) scale(${size})`)
    }
  })
  return (
    <g ref={marker} data-testid="map-player-marker">
      <circle r="1.4" fill="#ffc94a" stroke="#0b1520" strokeWidth="0.4" />
      <path d="M 0 -3.4 L 1.1 -1.2 L -1.1 -1.2 Z" fill="#ffc94a" stroke="#0b1520" strokeWidth="0.25" />
    </g>
  )
}
