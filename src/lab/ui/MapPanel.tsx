import { useEffect, useRef } from 'react'
import { useGameStore, type TravelRequest } from '../../state/gameStore'
import { DATA_CORE_IDS, WING_IDS, WING_NAMES, WING_SUBTITLES, type WingId } from '../../state/ids'
import { CORRIDOR, ELEVATOR, HUB, LOBBY, VAULT, WINGS } from '../layout'
import { runtime } from '../runtime'
import { TOUR_STOPS } from '../systems/tour'
import { Panel } from './Panel'

/** Travels somewhere: closes the panel and lets the game loop fade, move the player, and fade back. */
function travelTo(request: TravelRequest): void {
  const store = useGameStore.getState()
  store.closeOverlay()
  store.setTourStop(request.kind === 'tour' ? request.stop : null)
  store.requestTravel(request)
}

/**
 * The lab's floor plan, drawn from the same layout the 3D world is built from. Every wing is a fast-travel button,
 * and the guided tour starts here.
 */
export function MapPanel() {
  const collected = useGameStore((state) => state.collected.length)
  return (
    <Panel kicker="Holo-map" title="Lab map" wide testId="map-panel">
      <div className="grid gap-5 md:grid-cols-[1fr_15rem]">
        <LabPlan />
        <div>
          <button type="button" className="lab-button lab-button-primary w-full" onClick={() => travelTo({ kind: 'tour', stop: 0 })} data-testid="map-start-tour">
            Start the guided tour
          </button>
          <ol className="mt-3 space-y-1 text-sm">
            {TOUR_STOPS.map((stop, index) => (
              <li key={stop.title}>
                <button type="button" className="w-full rounded-lg px-2 py-1 text-left hover:bg-lab-cyan/10" onClick={() => travelTo({ kind: 'tour', stop: index })}>
                  <span className="font-mono text-lab-cyan-deep">{String(index + 1).padStart(2, '0')}</span> {stop.title}
                </button>
              </li>
            ))}
          </ol>
          <p className="mt-4 font-mono text-xs text-lab-muted">
            Data cores found: {collected} / {DATA_CORE_IDS.length}
          </p>
        </div>
      </div>
    </Panel>
  )
}

function LabPlan() {
  const marker = useRef<SVGGElement>(null)
  useEffect(() => {
    let frame = 0
    const update = () => {
      const player = runtime.player
      if (player !== null && marker.current !== null) {
        marker.current.setAttribute('transform', `translate(${player.position.x} ${player.position.z}) rotate(${(-runtime.look.yaw * 180) / Math.PI})`)
      }
      frame = requestAnimationFrame(update)
    }
    frame = requestAnimationFrame(update)
    return () => cancelAnimationFrame(frame)
  }, [])
  return (
    <svg viewBox="-50 -50 100 100" className="aspect-square w-full rounded-2xl bg-lab-night" role="img" aria-label="Floor plan of the lab">
      <defs>
        <pattern id="map-grid" width="4" height="4" patternUnits="userSpaceOnUse">
          <path d="M 4 0 L 0 0 0 4" fill="none" stroke="rgba(159,179,198,0.12)" strokeWidth="0.15" />
        </pattern>
      </defs>
      <rect x="-50" y="-50" width="100" height="100" fill="url(#map-grid)" />
      <g transform={`rotate(${LOBBY.angle})`}>
        <rect x={-LOBBY.width / 2} y={-ELEVATOR.end} width={LOBBY.width} height={ELEVATOR.end - HUB.radius} fill="rgba(255,255,255,0.08)" stroke="rgba(255,255,255,0.35)" strokeWidth="0.3" />
        <rect x={VAULT.minX} y={-VAULT.end} width={VAULT.maxX - VAULT.minX} height={VAULT.end - VAULT.start} fill="rgba(255,201,74,0.08)" stroke="rgba(255,201,74,0.5)" strokeWidth="0.3" strokeDasharray="1 1" />
      </g>
      {WING_IDS.map((wing) => (
        <WingShape key={wing} wing={wing} />
      ))}
      <circle r={HUB.radius} fill="rgba(255,255,255,0.1)" stroke="rgba(63,224,247,0.8)" strokeWidth="0.4" />
      <circle r={HUB.tableRadius} fill="rgba(63,224,247,0.5)" />
      <g className="cursor-pointer" onClick={() => travelTo({ kind: 'atrium' })}>
        <text y="-4" textAnchor="middle" fontSize="2.4" fontWeight="700" fill="#fff">
          Atrium
        </text>
      </g>
      <text transform={`rotate(${LOBBY.angle}) translate(0 -18.5) rotate(${-LOBBY.angle})`} textAnchor="middle" fontSize="2" fill="rgba(255,255,255,0.7)">
        Elevator
      </text>
      <g ref={marker}>
        <circle r="1.4" fill="#ffc94a" stroke="#0b1520" strokeWidth="0.4" />
        <path d="M 0 -3.2 L 1 -1.2 L -1 -1.2 Z" fill="#ffc94a" />
      </g>
    </svg>
  )
}

function WingShape({ wing }: { wing: WingId }) {
  const spec = WINGS[wing]
  const labelRadius = CORRIDOR.end + spec.depth / 2
  return (
    <g className="cursor-pointer" onClick={() => travelTo({ kind: 'wing', wing })} role="button" aria-label={`Go to ${WING_NAMES[wing]}`}>
      <g transform={`rotate(${spec.angle})`}>
        <rect x={-CORRIDOR.width / 2} y={-CORRIDOR.end} width={CORRIDOR.width} height={CORRIDOR.end - HUB.radius} fill="rgba(255,255,255,0.08)" />
        <rect x={-spec.width / 2} y={-(CORRIDOR.end + spec.depth)} width={spec.width} height={spec.depth} rx="1" fill={`${spec.color}33`} stroke={spec.color} strokeWidth="0.5" />
      </g>
      <g transform={`rotate(${spec.angle}) translate(0 ${-labelRadius}) rotate(${-spec.angle})`}>
        <text textAnchor="middle" fontSize="2.6" fontWeight="700" fill="#fff">
          {WING_NAMES[wing]}
        </text>
        <text y="3" textAnchor="middle" fontSize="1.9" fill="rgba(255,255,255,0.7)">
          {WING_SUBTITLES[wing]}
        </text>
      </g>
    </g>
  )
}
