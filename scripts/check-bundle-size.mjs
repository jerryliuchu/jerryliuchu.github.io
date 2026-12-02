// Fails the build if the site grows past its budgets (gzipped sizes, which is roughly what visitors download).
// The 3D lab chunk is the big one; the Quick view must stay tiny because recruiters open it on phones.
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { gzipSync } from 'node:zlib'

const ASSETS = 'dist/public/assets'
const KB = 1024
const BUDGETS = [
  { name: '3D lab (three.js, the world, the games)', pattern: /^LabRoot-.*\.js$/, maxGzip: 500 * KB },
  { name: 'Boot (start screen, React)', pattern: /^main-.*\.js$/, maxGzip: 110 * KB },
  { name: 'Quick view script', pattern: /^quick-.*\.js$/, maxGzip: 10 * KB },
  { name: 'Styles', pattern: /^app-.*\.css$/, maxGzip: 40 * KB },
]

const files = readdirSync(ASSETS)
let failed = false
for (const budget of BUDGETS) {
  const matches = files.filter((file) => budget.pattern.test(file))
  if (matches.length === 0) {
    console.error(`✗ ${budget.name}: no file matching ${budget.pattern}`)
    failed = true
    continue
  }
  for (const file of matches) {
    const path = join(ASSETS, file)
    const gzip = gzipSync(readFileSync(path)).length
    const ok = gzip <= budget.maxGzip
    failed ||= !ok
    console.log(`${ok ? '✓' : '✗'} ${budget.name}: ${(gzip / KB).toFixed(1)} KB gzipped (budget ${budget.maxGzip / KB} KB, ${(statSync(path).size / KB).toFixed(0)} KB raw)`)
  }
}
if (failed) {
  console.error('Bundle budget exceeded.')
  process.exit(1)
}
