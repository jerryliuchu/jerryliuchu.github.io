import type { ReactNode } from 'react'
import { EDUCATION, FAITH, FAITH_IS_COMING_SOON, HOBBIES, hobbyStation, PATENT, PROFILE, SKILLS, VAULT, WORK_SLIDES } from '../../content'
import type { HobbyStationId } from '../../content/schema'
import { Text } from '../../quick/QuickView'
import { useGameStore, type InfoTopic } from '../../state/gameStore'
import { countFoundCores, DATA_CORE_IDS, type RecordId } from '../../state/ids'
import { openMap, openPanel } from '../input/pointerLock'
import { Panel } from './Panel'
import { formatRecord, STATION_RECORDS } from './records'

/** The panel for an exhibit that is not a slideshow: what it says comes straight from the content files. */
export function InfoPanel({ topic }: { topic: InfoTopic }) {
  if (topic.startsWith('course:')) {
    return <EducationPanel highlightCourse={Number(topic.slice('course:'.length))} />
  }
  if (topic.startsWith('station:')) {
    return <StationPanel station={topic.slice('station:'.length) as HobbyStationId} />
  }
  switch (topic) {
    case 'welcome':
      return <WelcomePanel />
    case 'patent':
      return <PatentPanel />
    case 'skills':
      return <SkillsPanel />
    case 'education':
      return <EducationPanel />
    case 'hobbies':
      return <HobbiesPanel />
    case 'about':
      return <AboutPanel />
    case 'faith':
      return <FaithPanel />
    case 'vault':
      return <VaultPanel />
    case 'vault-locked':
      return <VaultLockedPanel />
    case 'coffee':
      return <CoffeePanel />
    default:
      return null
  }
}

function LinkButtons({ children }: { children: ReactNode }) {
  return <div className="mt-4 flex flex-wrap gap-2">{children}</div>
}

function ExternalLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <a className="lab-button" href={href} target={href.startsWith('mailto:') ? undefined : '_blank'} rel="noopener">
      {children}
    </a>
  )
}

function WelcomePanel() {
  const isTouch = useGameStore((state) => state.isTouch)
  const startTour = () => {
    const store = useGameStore.getState()
    store.closeOverlay()
    store.setTourStop(1)
    store.requestTravel({ kind: 'tour', stop: 1 })
  }
  return (
    <Panel kicker="Underground Lab · Arrivals" title={`Welcome to ${PROFILE.firstName}'s lab`} testId="welcome-panel">
      <p className="leading-relaxed">{PROFILE.bio}</p>
      <p className="mt-3 leading-relaxed text-lab-muted">
        Five wings branch off the central atrium: work, projects, education, hobbies, and an office with a bit more about me.
        Eight data cores are hidden around the lab, some at the end of parkour courses.
      </p>
      <h3 className="lab-kicker mt-5">Controls</h3>
      <ul className="mt-2 grid gap-1.5 font-mono text-sm sm:grid-cols-2">
        {(isTouch
          ? ['Left thumb: move (push far to sprint)', 'Right thumb: look', 'Jump and Use buttons', 'Tap a screen or object to use it', 'Tap the minimap: map and fast travel', 'Tour: the quick way round']
          : ['WASD or arrows: move', 'Shift: sprint', 'Space: jump', 'E or click: use', 'Tab: map (keep walking)', 'Esc: menu', 'M: mute', 'Q: leave a game']
        ).map((line) => (
          <li key={line}>{line}</li>
        ))}
      </ul>
      <LinkButtons>
        <button type="button" className="lab-button lab-button-primary" onClick={startTour} data-testid="start-tour">
          Start the tour
        </button>
        <button
          type="button"
          className="lab-button"
          onClick={() => openMap({ fromPanel: true })}
        >
          Open the map
        </button>
        <a className="lab-button" href="/quick/">
          Quick view
        </a>
      </LinkButtons>
    </Panel>
  )
}

function PatentPanel() {
  const showSlide = useGameStore((state) => state.showSlide)
  const slb = WORK_SLIDES.findIndex((entry) => entry.id === PATENT.workId)
  return (
    <Panel kicker="Operations Hall · Display case" title={PATENT.status}>
      <p className="text-lg leading-relaxed italic">{PATENT.title}</p>
      <p className="mt-3 font-mono text-sm text-lab-muted">{PATENT.filed}</p>
      <LinkButtons>
        <button
          type="button"
          className="lab-button"
          onClick={() => {
            showSlide('work', slb, WORK_SLIDES.length)
            openPanel({ kind: 'slides', deck: 'work' })
          }}
        >
          See the SLB slide
        </button>
      </LinkButtons>
    </Panel>
  )
}

function SkillsPanel() {
  return (
    <Panel kicker="Prototype Bay · Tool wall" title="Skills & tools">
      {SKILLS.map((group) => (
        <section key={group.label} className="mt-2 first:mt-0">
          <h3 className="lab-kicker">{group.label}</h3>
          <ul className="mt-2 flex flex-wrap gap-2">
            {group.items.map((item) => (
              <li key={item} className="lab-chip">
                {item}
              </li>
            ))}
          </ul>
        </section>
      ))}
    </Panel>
  )
}

function EducationPanel({ highlightCourse }: { highlightCourse?: number }) {
  return (
    <Panel kicker="The Archive · Education" title={EDUCATION.school} testId="education-panel">
      <div className="flex items-center gap-4">
        <img src={EDUCATION.seal} alt="" width={64} height={64} className="h-16 w-16 object-contain" />
        <div>
          <p className="text-lg font-semibold text-lab-cyan-deep">{EDUCATION.degrees.join(' & ')}</p>
          <p className="font-mono text-sm text-lab-muted">
            GPA {EDUCATION.gpa} · {EDUCATION.graduation}
          </p>
        </div>
      </div>
      <h3 className="lab-kicker mt-5">Relevant courses</h3>
      <ul className="mt-2 space-y-1.5">
        {EDUCATION.courses.map((course, index) => (
          <li
            key={course}
            className={`rounded-lg px-2 py-1 ${index === highlightCourse ? 'bg-lab-gold/25 font-semibold' : ''}`}
            aria-current={index === highlightCourse ? 'true' : undefined}
          >
            {course}
          </li>
        ))}
      </ul>
    </Panel>
  )
}

function HobbiesPanel() {
  return (
    <Panel kicker="Training Facility · Hobbies" title="Hobbies" wide>
      <p className="leading-relaxed">{HOBBIES.intro}</p>
      <p className="mt-2 text-sm text-lab-muted">Every station in this room is playable. Walk up to one and use it.</p>
      <ul className="mt-4 grid gap-3 sm:grid-cols-2">
        {HOBBIES.stations.map((station) => (
          <li key={station.id} className="rounded-xl border border-lab-line p-3">
            <h3 className="font-bold">{station.title}</h3>
            <p className="mt-1 text-sm text-lab-muted">{station.blurb}</p>
          </li>
        ))}
      </ul>
    </Panel>
  )
}

function StationPanel({ station }: { station: HobbyStationId }) {
  const details = hobbyStation(station)
  const bests = useGameStore((state) => state.bests)
  const records: readonly RecordId[] = STATION_RECORDS[station]
  return (
    <Panel kicker="Training Facility · Station" title={details.title}>
      <p className="leading-relaxed">{details.blurb}</p>
      <p className="mt-4">
        <span className="font-mono text-xs text-lab-muted">{details.statLabel}: </span>
        <Text value={details.stat} />
      </p>
      {station === 'languages' ? (
        <ul className="mt-3 flex flex-wrap gap-2">
          {HOBBIES.languages.map((language) => (
            <li key={language.name} className="lab-chip">
              {language.nativeName}
              {language.inProgress ? ' · in progress' : ''}
            </li>
          ))}
        </ul>
      ) : null}
      {records.length > 0 ? (
        <>
          <h3 className="lab-kicker mt-5">Your best</h3>
          <ul className="mt-2 space-y-1 font-mono text-sm">
            {records.map((record) => (
              <li key={record}>{formatRecord(record, bests[record])}</li>
            ))}
          </ul>
        </>
      ) : null}
    </Panel>
  )
}

export function AboutPanel() {
  return (
    <Panel kicker="Jerry's Office · About me" title={PROFILE.name} testId="about-panel">
      <div className="flex flex-col gap-4 sm:flex-row">
        <img src={PROFILE.photo} alt={`Portrait of ${PROFILE.name}`} width={140} height={140} className="h-32 w-32 rounded-2xl border border-lab-line object-cover" />
        <div>
          <p className="font-semibold text-lab-cyan-deep">
            {PROFILE.role} · {PROFILE.location}
          </p>
          <p className="mt-2 leading-relaxed">{PROFILE.bio}</p>
        </div>
      </div>
      <p className="mt-4 leading-relaxed text-lab-muted">{PROFILE.personalNote}</p>
      <LinkButtons>
        <ExternalLink href={PROFILE.resume}>Résumé (PDF)</ExternalLink>
        <ExternalLink href={`mailto:${PROFILE.email}`}>Email</ExternalLink>
        <ExternalLink href={PROFILE.linkedin}>LinkedIn</ExternalLink>
        <ExternalLink href={PROFILE.github}>GitHub</ExternalLink>
      </LinkButtons>
    </Panel>
  )
}

function FaithPanel() {
  return (
    <Panel kicker="Jerry's Office · Faith corner" title="Faith & what drives me" testId="faith-panel">
      {FAITH_IS_COMING_SOON ? (
        <p className="leading-relaxed">
          <Text value={FAITH.note} />
        </p>
      ) : (
        <>
          <blockquote className="text-xl leading-relaxed">
            <Text value={FAITH.verse} />
            <footer className="mt-2 font-mono text-sm text-lab-muted">
              <Text value={FAITH.verseReference} />
            </footer>
          </blockquote>
          <p className="mt-4 leading-relaxed">
            <Text value={FAITH.note} />
          </p>
        </>
      )}
    </Panel>
  )
}

function VaultPanel() {
  return (
    <Panel kicker="The Vault · All 8 data cores found" title="You found the vault">
      <p className="text-lg leading-relaxed">
        <Text value={VAULT.message} />
      </p>
      <p className="mt-4 text-sm text-lab-muted">Thanks for exploring the whole lab.</p>
    </Panel>
  )
}

function VaultLockedPanel() {
  const found = useGameStore((state) => countFoundCores(state.collected))
  return (
    <Panel kicker="Security door" title="The vault is sealed">
      <p className="leading-relaxed">
        It opens for visitors who find all {DATA_CORE_IDS.length} data cores hidden around the lab. You have found {found}.
      </p>
      <p className="mt-3 text-sm text-lab-muted">
        Look up high: on shelves, cabinets and racks, at the top of the climbing wall, and at the end of each parkour course.
      </p>
    </Panel>
  )
}

function CoffeePanel() {
  return (
    <Panel kicker="Jerry's Office · Coffee bar" title="One coffee, coming up">
      <p className="leading-relaxed">{PROFILE.personalNote}</p>
    </Panel>
  )
}
