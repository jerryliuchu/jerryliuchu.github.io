import { existsSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  compareWorkNewestFirst,
  EDUCATION,
  FAITH,
  formatDateRange,
  formatYearMonth,
  HOBBIES,
  PATENT,
  PROFILE,
  PROJECT_SLIDES,
  SKILLS,
  VAULT,
  WORK_SLIDES,
} from '../../src/content'
import { isPlaceholder, placeholder } from '../../src/content/placeholder'
import { PROJECTS } from '../../src/content/projects'
import {
  educationSchema,
  faithSchema,
  hobbiesSchema,
  profileSchema,
  projectEntrySchema,
  skillsSchema,
  vaultSchema,
  workEntrySchema,
} from '../../src/content/schema'
import { WORK } from '../../src/content/work'

const PUBLIC_DIR = resolve(import.meta.dirname, '../../public')

function expectPublicFile(sitePath: string): void {
  expect(existsSync(resolve(PUBLIC_DIR, `.${sitePath}`)), `public${sitePath} should exist`).toBe(true)
}

function expectUniqueIds(entries: readonly { id: string }[]): void {
  const ids = entries.map((entry) => entry.id)
  expect(new Set(ids).size, `duplicate ids in ${ids.join(', ')}`).toBe(ids.length)
}

describe('work.ts', () => {
  it.each(WORK.map((entry) => [entry.id, entry] as const))('%s matches the schema and its logo exists', (_id, entry) => {
    expect(() => workEntrySchema.parse(entry)).not.toThrow()
    if (entry.logo !== undefined) {
      expectPublicFile(entry.logo)
    }
  })

  it('has unique ids, and the patent belongs to one of the jobs', () => {
    expectUniqueIds(WORK)
    expect(WORK.map((entry) => entry.id)).toContain(PATENT.workId)
  })

  it('rejects the mistakes the template warns about', () => {
    const valid = WORK.find((entry) => entry.id === 'aven')!
    expect(workEntrySchema.safeParse({ ...valid, start: '2026-9' }).success).toBe(false)
    expect(workEntrySchema.safeParse({ ...valid, start: '2026-09', end: '2026-01' }).success).toBe(false)
    expect(workEntrySchema.safeParse({ ...valid, url: 'http://insecure.example.com' }).success).toBe(false)
    expect(workEntrySchema.safeParse({ ...valid, id: 'Has Spaces' }).success).toBe(false)
    expect(workEntrySchema.safeParse({ ...valid, bullets: [] }).success).toBe(false)
    expect(workEntrySchema.safeParse({ ...valid, logo: 'content/work/missing-slash.png' }).success).toBe(false)
  })

  it('sorts slides newest first, ongoing roles before ended ones that started the same month', () => {
    expect(WORK_SLIDES.map((entry) => entry.id)).toEqual(['amazon', 'verkada', 'aven', 'slb', 'ti-lab', 'berkeleytime', 'anchor-logics'])
    const ended = { ...WORK.find((entry) => entry.id === 'aven')!, start: '2025-01', end: '2025-06' }
    const ongoing = { ...WORK.find((entry) => entry.id === 'aven')!, start: '2025-01', end: null }
    expect([ended, ongoing].sort(compareWorkNewestFirst)[0]).toBe(ongoing)
  })

  it('formats months and ranges for the screens', () => {
    expect(formatYearMonth('2026-09')).toBe('Sep 2026')
    expect(formatDateRange({ start: '2026-06', end: '2026-08' })).toBe('Jun 2026 – Aug 2026')
    expect(formatDateRange({ start: '2026-09', end: null })).toBe('Sep 2026 – Present')
    expect(() => formatYearMonth('2026-13')).toThrow()
  })

  it('masks Aven business figures as XX, keeping only the advertised cashback rate in the card name', () => {
    // Checks that no other digit is left rather than for the figures themselves, which would put them in this public
    // repo. The 7% is the card's public product name, not a business figure.
    const aven = WORK.find((entry) => entry.id === 'aven')
    if (aven === undefined || aven.upcoming === true) {
      throw new Error('the Aven entry is missing or marked upcoming')
    }
    const avenText = [aven.summary, ...aven.bullets].join(' ')
    expect(avenText.match(/\d+/g) ?? []).toEqual(['7'])
    expect(avenText).toContain('7% Cashback Rewards Card')
    expect(avenText).toContain('XX+ loan applications')
    expect(avenText).toContain('~$XXM in conversion value')
  })

  it('shows upcoming roles with their company, role and team only: no summary and no bullets', () => {
    const upcoming = WORK.filter((entry) => entry.upcoming === true)
    expect(upcoming.map((entry) => `${entry.company}: ${entry.role}`)).toEqual(['Amazon: SDE Intern L4 – AWS EBS', 'Verkada: Software Engineering Intern – Workplace'])
    for (const entry of upcoming) {
      expect(entry).not.toHaveProperty('summary')
      expect(entry).not.toHaveProperty('bullets')
    }
    const amazon = upcoming[0]!
    expect(workEntrySchema.safeParse({ ...amazon, bullets: ['Built things'] }).success).toBe(false)
    expect(workEntrySchema.safeParse({ ...amazon, summary: 'Did things' }).success).toBe(false)
  })
})

describe('projects.ts', () => {
  it.each(PROJECTS.map((entry) => [entry.id, entry] as const))('%s matches the schema and its image exists', (_id, entry) => {
    expect(() => projectEntrySchema.parse(entry)).not.toThrow()
    if (entry.image !== undefined) {
      expectPublicFile(entry.image)
    }
  })

  it('has unique ids and sorts slides newest first, keeping file order within a year', () => {
    expectUniqueIds(PROJECTS)
    expect(PROJECT_SLIDES.map((entry) => entry.id)).toEqual([
      'this-portfolio',
      'jeopardy',
      'berkeleytime',
      'cal-mens-tennis',
      'encrypted-file-storage',
      'heehaw-brawls',
    ])
  })

  it('rejects unknown link kinds and gadgets', () => {
    const valid = PROJECTS[0]!
    expect(projectEntrySchema.safeParse({ ...valid, links: { website: 'https://example.com' } }).success).toBe(false)
    expect(projectEntrySchema.safeParse({ ...valid, gadget: 'robot' }).success).toBe(false)
  })
})

describe('the other content files', () => {
  it('match their schemas, and their files exist', () => {
    expect(() => profileSchema.parse(PROFILE)).not.toThrow()
    expect(() => educationSchema.parse(EDUCATION)).not.toThrow()
    expect(() => skillsSchema.parse(SKILLS)).not.toThrow()
    expect(() => hobbiesSchema.parse(HOBBIES)).not.toThrow()
    expect(() => faithSchema.parse(FAITH)).not.toThrow()
    expect(() => vaultSchema.parse(VAULT)).not.toThrow()
    for (const sitePath of [PROFILE.resume, PROFILE.photo, EDUCATION.seal]) {
      expectPublicFile(sitePath)
    }
  })

  it('has one hobby station of each kind', () => {
    expect(HOBBIES.stations.map((station) => station.id).sort()).toEqual([
      'basketball',
      'climbing',
      'languages',
      'lifting',
      'running',
    ])
  })
})

describe('placeholders', () => {
  it('are recognised wherever text is allowed to be missing', () => {
    expect(isPlaceholder(placeholder('your favorite verse'))).toBe(true)
    expect(isPlaceholder('John 3:16')).toBe(false)
    expect(isPlaceholder(FAITH.verse)).toBe(true)
  })
})
