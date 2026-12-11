import { z } from 'zod'

/**
 * The shape of every piece of site content. The content files (work.ts, projects.ts, …) are typed from these
 * schemas, and tests/unit/content.test.ts parses them with zod, so a malformed entry fails `npm test` and CI before
 * it can ship.
 */

const textSchema = z.string().trim().min(1)

export const placeholderSchema = z.object({ kind: z.literal('placeholder'), needed: textSchema })
export const textOrPlaceholderSchema = z.union([textSchema, placeholderSchema])

export const idSchema = z
  .string()
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'use lowercase words joined by hyphens, like "my-project"')

/** A month, like "2026-09". */
export const yearMonthSchema = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, 'use YYYY-MM, like "2026-09"')

export const httpsUrlSchema = z.url({ protocol: /^https$/, error: 'use a full https:// link' })

/** A file in public/, written as the path the site serves it at, like "/content/work/aven.png". */
export const publicPathSchema = z
  .string()
  .regex(/^\/[\w\-./]+\.(?:png|jpe?g|webp|svg|pdf)$/, 'use a path under public/, like "/content/work/aven.png"')

export const WORK_TYPES = ['Internship', 'Part-time', 'Full-time', 'Research', 'Contract', 'Volunteer'] as const

const workEntryFields = {
  id: idSchema,
  company: textSchema,
  /** The title, with the team after a dash where the résumé names one ("Software Engineering Intern – Workplace"). */
  role: textSchema,
  start: yearMonthSchema,
  /** null while the role is ongoing ("Present"). */
  end: yearMonthSchema.nullable(),
  location: textSchema,
  type: z.enum(WORK_TYPES),
  url: httpsUrlSchema.optional(),
  /** A square-ish logo in public/content/work/. Without one, the slide shows the company's first letter. */
  logo: publicPathSchema.optional(),
}

/** A role that has happened or is under way, with what was done in it. */
const pastOrCurrentWorkSchema = z.object({
  ...workEntryFields,
  upcoming: z.undefined().optional(),
  /** One line shown on the big screen and in the Quick view. */
  summary: textSchema,
  bullets: z.array(textSchema).min(1).max(5),
})

/**
 * A role that hasn't started yet: shown as "Upcoming", with the company, the role and its team, and no word about
 * the work, which hasn't happened. Strict, so a summary or bullets can't slip in.
 */
const upcomingWorkSchema = z.object({ ...workEntryFields, upcoming: z.literal(true) }).strict()

export const workEntrySchema = z.union([pastOrCurrentWorkSchema, upcomingWorkSchema]).refine((entry) => entry.end === null || entry.end >= entry.start, {
  message: 'end must not be before start',
  path: ['end'],
})

/** The 3D prop on a project's pedestal in Prototype Bay. "hologram" is a generic one that fits any project. */
export const GADGETS = ['arcade', 'clock', 'ballMachine', 'padlock', 'miniBoard', 'diorama', 'hologram'] as const

export const projectEntrySchema = z.object({
  id: idSchema,
  name: textSchema,
  tagline: textSchema,
  description: textSchema,
  role: textSchema,
  year: z.number().int().min(2000).max(2100),
  tags: z.array(textSchema).max(8),
  links: z
    .object({
      live: httpsUrlSchema.optional(),
      repo: httpsUrlSchema.optional(),
      video: httpsUrlSchema.optional(),
      info: httpsUrlSchema.optional(),
    })
    .strict(),
  /** A screenshot in public/content/projects/ (16:9 works best). */
  image: publicPathSchema.optional(),
  gadget: z.enum(GADGETS),
})

export const profileSchema = z.object({
  name: textSchema,
  firstName: textSchema,
  role: textSchema,
  location: textSchema,
  email: z.email(),
  linkedin: httpsUrlSchema,
  github: httpsUrlSchema,
  resume: publicPathSchema,
  photo: publicPathSchema,
  bio: textSchema,
  personalNote: textSchema,
})

export const educationSchema = z.object({
  school: textSchema,
  degrees: z.array(textSchema).min(1),
  gpa: textSchema,
  graduation: textSchema,
  courses: z.array(textSchema).min(1),
  seal: publicPathSchema,
})

export const skillsSchema = z.array(z.object({ label: textSchema, items: z.array(textSchema).min(1) })).min(1)

export const HOBBY_STATIONS = ['climbing', 'lifting', 'running', 'basketball', 'languages'] as const

export const hobbiesSchema = z.object({
  intro: textSchema,
  stations: z
    .array(
      z.object({
        id: z.enum(HOBBY_STATIONS),
        title: textSchema,
        blurb: textSchema,
        /** The label on the station's "my stats" plaque, like "Bouldering grade". */
        statLabel: textSchema,
        stat: textOrPlaceholderSchema,
      }),
    )
    .length(HOBBY_STATIONS.length),
  languages: z.array(z.object({ name: textSchema, nativeName: textSchema, inProgress: z.boolean() })).min(1),
})

export const faithSchema = z.object({
  verse: textOrPlaceholderSchema,
  verseReference: textOrPlaceholderSchema,
  /** A short note on what drives Jerry. */
  note: textOrPlaceholderSchema,
  /** A real line from Jerry's current site, shown as a caption. */
  musicLine: textSchema,
})

export const vaultSchema = z.object({ message: textOrPlaceholderSchema })

export type WorkEntry = z.infer<typeof workEntrySchema>
export type ProjectEntry = z.infer<typeof projectEntrySchema>
export type Gadget = (typeof GADGETS)[number]
export type Profile = z.infer<typeof profileSchema>
export type Education = z.infer<typeof educationSchema>
export type SkillGroup = z.infer<typeof skillsSchema>[number]
export type Hobbies = z.infer<typeof hobbiesSchema>
export type HobbyStationId = (typeof HOBBY_STATIONS)[number]
export type HobbyStation = Hobbies['stations'][number]
export type Faith = z.infer<typeof faithSchema>
export type Vault = z.infer<typeof vaultSchema>
