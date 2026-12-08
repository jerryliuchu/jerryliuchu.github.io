/**
 * A spot in the content that is waiting on Jerry. The site shows it as a styled "Coming soon", and
 * `npm run content:todo` lists every remaining one, so nothing about Jerry is ever made up to fill a gap.
 */
export interface Placeholder {
  readonly kind: 'placeholder'
  /**
   * What is needed, in words Jerry can act on ("your favorite verse"). Never shown on the site, and empty in
   * production builds, which blank these notes (scripts/placeholderNotes.mjs) so they don't ship to visitors.
   */
  readonly needed: string
}

export type TextOrPlaceholder = string | Placeholder

export const PLACEHOLDER_TEXT = 'Coming soon'

export function placeholder(needed: string): Placeholder {
  return { kind: 'placeholder', needed }
}

export function isPlaceholder(value: unknown): value is Placeholder {
  return typeof value === 'object' && value !== null && (value as { kind?: unknown }).kind === 'placeholder'
}

/** The text to show for a value that may still be a placeholder. */
export function displayText(value: TextOrPlaceholder): string {
  return isPlaceholder(value) ? PLACEHOLDER_TEXT : value
}
