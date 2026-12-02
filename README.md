# Jerry Chu · Underground Lab

My portfolio as a first-person 3D lab you can walk, jump and play through in the browser: work experience and
projects as slideshow exhibits, an archive for education, a training facility of playable hobby stations, an office
with more about me, parkour courses, and eight hidden data cores. A 2D quick view has all of the same content.

- **The lab:** https://jerryliuchu.github.io/
- **Quick view:** https://jerryliuchu.github.io/quick/

Controls: WASD or arrows to move, Shift to sprint, Space to jump, E or click to use, Tab for the map (you keep
walking while it's open), Esc for the menu. On phones: a joystick under the left thumb, drag to look, Jump/Use buttons,
and a tap on the minimap for the full map. Dark mode is a switch on the start screen, in the menu, and on the Quick
view; the choice is remembered for both.

## Adding a job or a project

Everything on the site comes from the typed content files in [`src/content/`](src/content/). Adding an entry adds a
slide to the 3D gallery, a timeline pylon or pedestal, and a card in the quick view, with no 3D code changes. See
[docs/adding-content.md](docs/adding-content.md) for a step-by-step guide; in short:

1. Copy the template at the top of `src/content/work.ts` (or `projects.ts`) into the list and fill it in.
2. Optionally add a logo or screenshot under `public/content/`.
3. Run `npm test` to check it, then commit and push to `main`. GitHub Actions deploys in about two minutes.

`npm run content:todo` lists what is still a placeholder ("Coming soon" on the site).

## Development

```sh
npm ci              # dependencies, from the public npm registry (see .npmrc)
npm run dev         # local dev server; add --host to open it on a phone on the same Wi-Fi
npm test            # unit tests (content, movement, games)
npm run build       # typecheck, lint, tests, production build, bundle-size budgets → dist/public
npm run test:e2e    # Playwright end-to-end tests in Chrome (builds with test hooks first)
```

Add `?fps` to the URL to see frame rate, render resolution and draw calls.

## How it works

- **Vite + React + TypeScript**, with **three.js** through **React Three Fiber** for the 3D lab. The lab's code is
  lazy-loaded behind the start screen.
- **The world is built from code**, not models: every wall, desk and crate is a box (or a cylinder) merged into a few
  meshes per zone, so the whole lab is a few dozen draw calls. Only the zone you are in, plus what you can see through
  open doors, is drawn.
- **Movement** is a custom capsule controller against the same boxes (no physics engine), stepped at 120 Hz with
  coyote time, jump buffering, step-up and a forgiving ledge assist. It is unit-tested in
  [`tests/unit/playerController.test.ts`](tests/unit/playerController.test.ts).
- **Text in the world** (screens, signs, plaques) is drawn with the 2D canvas into textures.
- **Sound** is synthesized with Web Audio; there are no audio files.
- **Phones** run the same lab at a lower, adaptive resolution with touch controls. Browsers without WebGL 2 get the
  quick view's text instead, which is also prerendered into the page for search engines and link previews.

```
src/content/   the site's content (single source of truth), with zod schemas
src/quick/     the 2D quick view (prerendered to static HTML at build time)
src/boot/      start screen, WebGL detection, fallback
src/lab/       the 3D lab: layout, world builder, physics, exhibits, hobby games, UI overlays
scripts/       Quick view prerender plugin, bundle budgets, placeholder list, screenshots
tests/         unit tests (Vitest) and end-to-end tests (Playwright)
```

## License

The code is MIT licensed. The personal content (text, photo, résumé) is mine.
