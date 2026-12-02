# Adding a job or a project (without an agent)

All of the site's content lives in a few TypeScript files in `src/content/`. The 3D lab, the quick view, and the
text version for search engines all read from them, so one edit updates everything.

| File | What it holds |
|---|---|
| `work.ts` | Jobs (one slide each in Operations Hall, one timeline pylon, one quick-view card) and the patent |
| `projects.ts` | Projects (one slide each in Prototype Bay, a pedestal with a gadget for the first eight) |
| `education.ts` | School, degrees, GPA, courses, and the skills wall |
| `hobbies.ts` | The hobby stations' text and "my stats" plaques, languages, the faith corner, the vault note |
| `profile.ts` | Name, email, links, bio, photo and résumé paths |

## Add a job

1. Open `src/content/work.ts`. At the top is a commented template. Copy it into the `WORK` list (anywhere; slides
   are sorted newest first by `start`).
2. Fill it in:
   - `id`: lowercase words joined by hyphens, unique (`acme`, `uc-berkeley-ta`).
   - `start` / `end`: months as `YYYY-MM`. Use `end: null` while the job is ongoing ("Present").
   - `type`: one of `Internship`, `Part-time`, `Full-time`, `Research`, `Contract`, `Volunteer`.
   - `url`: the company's site, starting with `https://` (optional).
   - `logo`: optional. Save a square-ish PNG/JPG/SVG as `public/content/work/<id>.png` and write
     `logo: '/content/work/<id>.png'`. Without one, the slide shows the company's first letter.
   - `summary`: one line, shown big on the screen.
   - `bullets`: one to five. The screen shows the first two; the panel and quick view show all of them.
3. Run `npm test`. It checks every entry (dates, links, ids, that the logo file exists) and says exactly what is
   wrong if something is off.
4. Preview with `npm run dev` and walk into Operations Hall (or open `/quick/`).
5. Commit and push to `main`. GitHub Actions rebuilds and deploys the site in about two minutes.

## Add a project

Same steps in `src/content/projects.ts`:

- `year`: a number (`2027`). Slides are sorted newest first; projects from the same year keep their list order.
- `links`: any of `live`, `repo`, `video`, `info`, each a full `https://` link (all optional).
- `image`: an optional screenshot in `public/content/projects/` (16:9 works best; small pixel art is drawn sharp).
- `gadget`: the prop on the project's pedestal. `hologram` fits anything; the others are `arcade`, `clock`,
  `ballMachine`, `padlock`, `miniBoard` and `diorama`. Only the first eight projects get pedestals; every project gets
  a slide.

## Fill in a placeholder

`npm run content:todo` lists every `placeholder('…')` (shown on the site as "Coming soon") with its file and line.
Replace the `placeholder('…')` call with your text in quotes, for example:

```ts
verse: placeholder('your favorite verse (its text)'),   // before
verse: 'Your verse here.',                              // after
```

## Swap the résumé

Replace `public/resume.pdf` with the new file (keep the name). Every "Résumé" button already points to it.
