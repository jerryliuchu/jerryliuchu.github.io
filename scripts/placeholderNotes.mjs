// The notes in placeholder('…') calls say what each spot in the content files is waiting on. `npm run content:todo`
// lists them from the source, and production builds blank them, so they never ship to visitors.

/** A placeholder('…') call in a content file, with its note as the first group. A new RegExp each time: it's global. */
export function placeholderCalls() {
  return /placeholder\(\s*'([^']+)'\s*\)/g
}

/** The source with every placeholder note blanked (each call stays, so the site still shows "Coming soon"). */
export function withoutPlaceholderNotes(source) {
  return source.replace(placeholderCalls(), "placeholder('')")
}
