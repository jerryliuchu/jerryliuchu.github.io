// Lists what the site is still waiting on: every placeholder('…') in the content files, and every ✎ note asking
// Jerry to confirm wording. Run with `npm run content:todo`.
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { placeholderCalls } from './placeholderNotes.mjs'

const CONTENT = 'src/content'
const placeholders = []
const confirmations = []
for (const file of readdirSync(CONTENT).filter((name) => name.endsWith('.ts'))) {
  const lines = readFileSync(join(CONTENT, file), 'utf8').split('\n')
  lines.forEach((line, index) => {
    const location = `${CONTENT}/${file}:${index + 1}`
    for (const match of line.matchAll(placeholderCalls())) {
      placeholders.push(`${location}  ${match[1]}`)
    }
    if (line.includes('✎')) {
      confirmations.push(`${location}  ${line.trim().replace(/^\/\/\s*/, '')}`)
    }
  })
}

console.log(`Placeholders (shown on the site as "Coming soon"): ${placeholders.length}`)
for (const entry of placeholders) {
  console.log(`  ${entry}`)
}
console.log(`\nWording to confirm: ${confirmations.length}`)
for (const entry of confirmations) {
  console.log(`  ${entry}`)
}
