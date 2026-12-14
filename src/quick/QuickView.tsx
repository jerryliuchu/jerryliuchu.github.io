import type { ReactNode } from 'react'
import {
  EDUCATION,
  FAITH,
  FAITH_IS_COMING_SOON,
  formatDateRange,
  HOBBIES,
  PATENT,
  PROFILE,
  PROJECT_SLIDES,
  SKILLS,
  WORK_SLIDES,
  type ProjectEntry,
  type WorkEntry,
} from '../content'
import { isPlaceholder, PLACEHOLDER_TEXT, type TextOrPlaceholder } from '../content/placeholder'

/**
 * The 2D version of the portfolio: every piece of content on one scrollable page. It is rendered to static HTML at
 * build time (scripts/quickViewPrerender.ts) for /quick/, and embedded hidden in the lab's page as the fallback for
 * browsers that cannot run the 3D lab. It must stay pure markup: no hooks, no state, no event handlers.
 */
export type QuickViewMode = 'page' | 'fallback'

const SECTIONS = [
  { id: 'about', label: 'About' },
  { id: 'work', label: 'Work' },
  { id: 'projects', label: 'Projects' },
  { id: 'education', label: 'Education' },
  { id: 'hobbies', label: 'Hobbies' },
] as const

export function QuickView({ mode }: { mode: QuickViewMode }) {
  return (
    <div className="lab-grid-bg min-h-screen text-lab-ink">
      <div className="mx-auto max-w-5xl px-4 pb-16 sm:px-6">
        <Header mode={mode} />
        <AboutSection />
        <WorkSection />
        <ProjectsSection />
        <EducationSection />
        <HobbiesSection />
        <footer className="mt-16 border-t border-lab-line pt-6 font-mono text-xs text-lab-muted">
          © {new Date().getFullYear()} {PROFILE.name}. The lab is built with three.js and React Three Fiber.
        </footer>
      </div>
    </div>
  )
}

function Header({ mode }: { mode: QuickViewMode }) {
  return (
    <header className="pt-10 pb-8 sm:pt-16">
      <p className="lab-kicker">Underground Lab · {mode === 'page' ? 'Quick view' : 'Text version'}</p>
      <h1 className="mt-3 text-5xl font-bold tracking-tight sm:text-7xl">{PROFILE.name}</h1>
      <p className="mt-3 text-lg text-lab-muted sm:text-xl">
        {PROFILE.role} · {PROFILE.location}
      </p>
      {mode === 'fallback' ? (
        <p className="lab-card mt-6 max-w-2xl px-4 py-3 text-sm" id="fallback-reason">
          The 3D lab needs WebGL 2, which this browser does not offer right now. Everything in the lab is here as text.
        </p>
      ) : null}
      <nav aria-label="Actions" className="mt-6 flex flex-wrap gap-3">
        {mode === 'page' ? (
          <a className="lab-button lab-button-primary" href="/">
            Enter the lab
          </a>
        ) : null}
        <a className="lab-button" href={PROFILE.resume} target="_blank" rel="noopener">
          Résumé (PDF)
        </a>
        <a className="lab-button" href={`mailto:${PROFILE.email}`}>
          Email
        </a>
        <a className="lab-button" href={PROFILE.linkedin} target="_blank" rel="noopener">
          LinkedIn
        </a>
        <a className="lab-button" href={PROFILE.github} target="_blank" rel="noopener">
          GitHub
        </a>
        {/* Wired by src/theme/themeToggle.ts; hidden without JavaScript, where the page stays light. */}
        <button type="button" className="lab-button qv-theme-toggle" data-theme-toggle aria-pressed="false">
          <span aria-hidden="true">☾</span> Dark mode
        </button>
      </nav>
      <nav aria-label="Sections" className="mt-8 flex flex-wrap gap-x-5 gap-y-2 font-mono text-sm">
        {SECTIONS.map((section, index) => (
          <a key={section.id} className="text-lab-muted no-underline hover:text-lab-cyan-deep" href={`#${section.id}`}>
            <span className="text-lab-cyan-deep">{String(index + 1).padStart(2, '0')}</span> {section.label}
          </a>
        ))}
      </nav>
    </header>
  )
}

function Section({ id, index, title, children }: { id: string; index: number; title: string; children: ReactNode }) {
  return (
    <section id={id} aria-labelledby={`${id}-title`} className="mt-14 scroll-mt-6">
      <p className="lab-kicker">{String(index).padStart(2, '0')} / {title}</p>
      <h2 id={`${id}-title`} className="mt-1 text-3xl font-bold tracking-tight sm:text-4xl">
        {title}
      </h2>
      <div className="mt-6">{children}</div>
    </section>
  )
}

export function Text({ value }: { value: TextOrPlaceholder }) {
  return isPlaceholder(value) ? <span className="lab-placeholder">{PLACEHOLDER_TEXT}</span> : <>{value}</>
}

function AboutSection() {
  return (
    <Section id="about" index={1} title="About">
      <div className="grid gap-6 md:grid-cols-[220px_1fr]">
        <img
          src={PROFILE.photo}
          alt={`Portrait of ${PROFILE.name}`}
          width={220}
          height={220}
          className="aspect-square w-40 rounded-2xl border border-lab-line object-cover md:w-full"
        />
        <div className="space-y-4">
          <p className="text-lg leading-relaxed">{PROFILE.bio}</p>
          <p className="leading-relaxed text-lab-muted">{PROFILE.personalNote}</p>
          <div className="lab-card p-5">
            <p className="lab-kicker text-lab-gold-deep">Faith & what drives me</p>
            {FAITH_IS_COMING_SOON ? (
              <p className="mt-3 leading-relaxed">
                <Text value={FAITH.note} />
              </p>
            ) : (
              <>
                <blockquote className="mt-3 text-lg">
                  <Text value={FAITH.verse} />
                  <footer className="mt-1 font-mono text-sm text-lab-muted">
                    <Text value={FAITH.verseReference} />
                  </footer>
                </blockquote>
                <p className="mt-3 leading-relaxed">
                  <Text value={FAITH.note} />
                </p>
              </>
            )}
          </div>
        </div>
      </div>
    </Section>
  )
}

function Carousel({ label, children, count }: { label: string; children: ReactNode; count: number }) {
  return (
    <div data-carousel className="relative" role="region" aria-roledescription="carousel" aria-label={label}>
      <div className="qv-carousel-track" data-carousel-track tabIndex={0}>
        {children}
      </div>
      <div className="qv-carousel-controls mt-2 items-center gap-3">
        <button type="button" className="lab-button" data-carousel-prev aria-label={`Previous ${label} slide`}>
          ◀
        </button>
        <span className="font-mono text-sm text-lab-muted" data-carousel-counter aria-live="polite">
          1 / {count}
        </span>
        <button type="button" className="lab-button" data-carousel-next aria-label={`Next ${label} slide`}>
          ▶
        </button>
      </div>
    </div>
  )
}

function Monogram({ name, className }: { name: string; className: string }) {
  return (
    <span aria-hidden="true" className={`grid place-items-center rounded-xl bg-lab-primary font-bold text-lab-on-primary ${className}`}>
      {name.trim().charAt(0).toUpperCase()}
    </span>
  )
}

export function WorkCard({ entry, index, total }: { entry: WorkEntry; index: number; total: number }) {
  return (
    <article className="lab-card flex flex-col p-5 sm:p-6" aria-label={`${entry.company}, slide ${index + 1} of ${total}`}>
      <div className="flex items-center gap-4">
        {entry.logo !== undefined ? (
          <img src={entry.logo} alt="" width={56} height={56} className="h-14 w-14 rounded-xl border border-lab-line bg-white object-contain p-1.5" />
        ) : (
          <Monogram name={entry.company} className="h-14 w-14 text-2xl" />
        )}
        <div className="min-w-0">
          <h3 className="text-xl font-bold leading-tight">{entry.company}</h3>
          <p className="text-sm font-semibold text-lab-cyan-deep">{entry.role}</p>
        </div>
      </div>
      <p className="mt-3 font-mono text-xs text-lab-muted">
        {formatDateRange(entry)} · {entry.location} · {entry.type}
      </p>
      {entry.upcoming === true ? (
        <p className="mt-3">
          <span className="lab-chip font-mono text-xs font-semibold tracking-[0.14em] uppercase">Upcoming</span>
        </p>
      ) : (
        <>
          <p className="mt-3 font-medium">{entry.summary}</p>
          <ul className="mt-3 list-disc space-y-2 pl-5 text-sm leading-relaxed text-lab-muted">
            {entry.bullets.map((bullet) => (
              <li key={bullet}>{bullet}</li>
            ))}
          </ul>
        </>
      )}
      {entry.id === PATENT.workId ? (
        <p className="mt-4 rounded-xl bg-lab-gold/15 px-3 py-2 text-sm">
          <span className="font-semibold">{PATENT.status}:</span> <em>{PATENT.title}</em> ({PATENT.filed})
        </p>
      ) : null}
      {entry.url !== undefined ? (
        <a className="mt-auto pt-4 text-sm font-semibold text-lab-cyan-deep" href={entry.url} target="_blank" rel="noopener">
          Visit {entry.company} ↗
        </a>
      ) : null}
    </article>
  )
}

function WorkSection() {
  return (
    <Section id="work" index={2} title="Work">
      <Carousel label="work" count={WORK_SLIDES.length}>
        {WORK_SLIDES.map((entry, index) => (
          <WorkCard key={entry.id} entry={entry} index={index} total={WORK_SLIDES.length} />
        ))}
      </Carousel>
    </Section>
  )
}

const PROJECT_LINK_LABELS: Record<keyof ProjectEntry['links'], string> = {
  live: 'Open it',
  repo: 'Code',
  video: 'Demo video',
  info: 'Read more',
}

export function ProjectCard({ entry, index, total }: { entry: ProjectEntry; index: number; total: number }) {
  const links = Object.entries(entry.links) as [keyof ProjectEntry['links'], string][]
  return (
    <article className="lab-card flex flex-col p-5 sm:p-6" aria-label={`${entry.name}, slide ${index + 1} of ${total}`}>
      {entry.image !== undefined ? (
        <img
          src={entry.image}
          alt=""
          width={160}
          height={90}
          className="pixelated mb-4 h-24 w-24 rounded-xl border border-lab-line bg-lab-night object-contain p-2"
        />
      ) : null}
      <h3 className="text-xl font-bold leading-tight">{entry.name}</h3>
      <p className="mt-1 text-sm font-semibold text-lab-cyan-deep">{entry.tagline}</p>
      <p className="mt-2 font-mono text-xs text-lab-muted">
        {entry.year} · {entry.role}
      </p>
      <p className="mt-3 text-sm leading-relaxed text-lab-muted">{entry.description}</p>
      <ul className="mt-4 flex flex-wrap gap-2" aria-label="Built with">
        {entry.tags.map((tag) => (
          <li key={tag} className="lab-chip">
            {tag}
          </li>
        ))}
      </ul>
      {links.length > 0 ? (
        <p className="mt-auto flex flex-wrap gap-4 pt-4 text-sm font-semibold">
          {links.map(([kind, url]) => (
            <a key={kind} className="text-lab-cyan-deep" href={url} target="_blank" rel="noopener">
              {PROJECT_LINK_LABELS[kind]} ↗
            </a>
          ))}
        </p>
      ) : null}
    </article>
  )
}

function ProjectsSection() {
  return (
    <Section id="projects" index={3} title="Projects">
      <Carousel label="projects" count={PROJECT_SLIDES.length}>
        {PROJECT_SLIDES.map((entry, index) => (
          <ProjectCard key={entry.id} entry={entry} index={index} total={PROJECT_SLIDES.length} />
        ))}
      </Carousel>
    </Section>
  )
}

function EducationSection() {
  return (
    <Section id="education" index={4} title="Education">
      <div className="grid gap-4 md:grid-cols-2">
        <div className="lab-card flex gap-4 p-5 sm:p-6">
          <img src={EDUCATION.seal} alt="" width={72} height={72} className="h-18 w-18 shrink-0 object-contain" />
          <div>
            <h3 className="text-xl font-bold leading-tight">{EDUCATION.school}</h3>
            <p className="mt-1 font-semibold text-lab-cyan-deep">{EDUCATION.degrees.join(' & ')}</p>
            <p className="mt-2 font-mono text-sm text-lab-muted">
              GPA {EDUCATION.gpa} · {EDUCATION.graduation}
            </p>
          </div>
        </div>
        <div className="lab-card p-5 sm:p-6">
          <h3 className="lab-kicker">Relevant courses</h3>
          <ul className="mt-3 space-y-1.5 text-sm">
            {EDUCATION.courses.map((course) => (
              <li key={course}>{course}</li>
            ))}
          </ul>
        </div>
        <div className="lab-card p-5 sm:p-6 md:col-span-2">
          {SKILLS.map((group) => (
            <div key={group.label} className="mt-1 first:mt-0">
              <h3 className="lab-kicker mt-3 first:mt-0">{group.label}</h3>
              <ul className="mt-2 flex flex-wrap gap-2" aria-label={group.label}>
                {group.items.map((item) => (
                  <li key={item} className="lab-chip">
                    {item}
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </div>
    </Section>
  )
}

function HobbiesSection() {
  return (
    <Section id="hobbies" index={5} title="Hobbies">
      <p className="max-w-2xl leading-relaxed text-lab-muted">
        {HOBBIES.intro} In the lab, each of these is a station you can play.
      </p>
      <ul className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {HOBBIES.stations.map((station) => (
          <li key={station.id} className="lab-card p-5">
            <h3 className="text-lg font-bold">{station.title}</h3>
            <p className="mt-2 text-sm leading-relaxed text-lab-muted">{station.blurb}</p>
            <p className="mt-3 text-sm">
              <span className="font-mono text-xs text-lab-muted">{station.statLabel}: </span>
              <Text value={station.stat} />
            </p>
          </li>
        ))}
        <li className="lab-card p-5">
          <h3 className="text-lg font-bold">Languages</h3>
          <ul className="mt-3 space-y-1.5 text-sm">
            {HOBBIES.languages.map((language) => (
              <li key={language.name}>
                <span className="font-semibold">{language.nativeName}</span>
                {language.nativeName !== language.name ? <span className="text-lab-muted"> · {language.name}</span> : null}
                {language.inProgress ? <span className="lab-chip ml-2">in progress</span> : null}
              </li>
            ))}
          </ul>
        </li>
      </ul>
    </Section>
  )
}
