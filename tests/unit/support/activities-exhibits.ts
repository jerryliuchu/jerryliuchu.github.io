/**
 * Renders the lab's exhibits to a string, outside a canvas, so a test can collect every interactable they register.
 * A test file using it installs the mocks itself, since vi.mock is hoisted per file:
 *
 *   const captured = vi.hoisted(() => new Map<string, Interactable>())
 *   vi.mock('@react-three/fiber', async () => (await import('./support/activities-exhibits')).fiberStub)
 *   vi.mock('../../src/lab/textures/CanvasPanel', () => ({ CanvasPanel: () => null }))
 *   vi.mock('../../src/lab/systems/interaction', async (importOriginal) => ({
 *     ...(await importOriginal<typeof import('../../src/lab/systems/interaction')>()),
 *     useInteractable: (config: Interactable | null) => captureInto(captured, config),
 *   }))
 *
 * The notebook desk also needs a 'react' mock whose useSyncExternalStore reads the snapshot directly.
 */
import { createElement } from 'react'
import { renderToString } from 'react-dom/server'
import type { Interactable } from '../../../src/lab/systems/interaction'

/** Stand-ins for the react-three-fiber hooks: frames never run, and the camera sits at the origin. */
export const fiberStub = {
  useFrame: () => {},
  useThree: (selector: (state: unknown) => unknown) => selector({ camera: { position: { x: 0, y: 0, z: 0 } }, gl: {}, size: { width: 1, height: 1 } }),
}

/** Keeps the first registration of each id, as a mounted exhibit would hold it. */
export function captureInto(captured: Map<string, Interactable>, config: Interactable | null): void {
  if (config !== null && !captured.has(config.id)) {
    captured.set(config.id, config)
  }
}

/** Renders every exhibit once, so each calls useInteractable for everything it offers. */
export async function renderExhibits(): Promise<void> {
  const { HubExhibits } = await import('../../../src/lab/exhibits/HubExhibits')
  const { WorkExhibits, ProjectExhibits } = await import('../../../src/lab/exhibits/WorkExhibits')
  const { EducationExhibits } = await import('../../../src/lab/exhibits/EducationExhibits')
  const { AboutExhibits } = await import('../../../src/lab/exhibits/AboutExhibits')
  const { HobbyExhibits } = await import('../../../src/lab/hobbies/HobbyExhibits')
  for (const component of [HubExhibits, WorkExhibits, ProjectExhibits, EducationExhibits, AboutExhibits, HobbyExhibits]) {
    renderToString(createElement(component))
  }
}
