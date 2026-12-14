import { isPlaceholder, placeholder } from './placeholder'
import type { Faith, Hobbies, Vault } from './schema'

// Hobbies come from Jerry's previous site and answers: lifting, basketball and bouldering (site), running (Jerry), and
// languages: English, Chinese and Japanese (résumé), with Korean in progress (Jerry). The plaque stats are Jerry's to
// fill in.
export const HOBBIES: Hobbies = {
  intro: "Outside of class, you'll find me at the gym either lifting weights, running, or bouldering.",
  stations: [
    {
      id: 'climbing',
      title: 'Bouldering',
      blurb: 'Pick a route by its color, then climb hold to hold before your grip gives out.',
      statLabel: 'Bouldering grade',
      stat: placeholder('your bouldering grade (for example "V5")'),
    },
    {
      id: 'lifting',
      title: 'Lifting',
      blurb: 'Grab the dumbbell and curl in rhythm: press when the marker hits the green zone.',
      statLabel: 'Lifting PRs',
      stat: placeholder('a lifting PR or two'),
    },
    {
      id: 'running',
      title: 'Running',
      blurb: 'Lace up for a speed boost, then race a lap of the atrium through the checkpoint rings.',
      statLabel: 'Running',
      stat: placeholder('a running stat (a favorite distance or a PR)'),
    },
    {
      id: 'basketball',
      title: 'Basketball',
      blurb: 'Pick up a ball, hold to set your power, and release to shoot. Keep the streak alive.',
      statLabel: 'On the court',
      stat: placeholder('a line about you on the court (position, favorite move, team)'),
    },
    {
      id: 'languages',
      title: 'Languages',
      blurb: 'Open the notebook and write in it with your mouse, finger, or keyboard.',
      statLabel: 'Why I learn languages',
      stat: placeholder('why you learn languages, and your level in each'),
    },
  ],
  languages: [
    { name: 'English', nativeName: 'English', inProgress: false },
    { name: 'Chinese', nativeName: '中文', inProgress: false },
    { name: 'Japanese', nativeName: '日本語', inProgress: false },
    { name: 'Korean', nativeName: '한국어', inProgress: true },
  ],
}

export const FAITH: Faith = {
  verse: placeholder('your favorite verse (its text)'),
  verseReference: placeholder('the verse reference, like "John 3:16"'),
  note: placeholder('a short note on your faith and what drives you'),
}

/** Nothing in the faith section is written yet, so it shows a single "Coming soon" instead of one per part. */
export const FAITH_IS_COMING_SOON = isPlaceholder(FAITH.verse) && isPlaceholder(FAITH.verseReference) && isPlaceholder(FAITH.note)

// The vault's message is an Easter egg for visitors who find all 8 data cores, not a secret: it ships in the lab's
// JavaScript like the rest of the content, so anyone can read it there. Never put anything private in it.
export const VAULT: Vault = {
  message: placeholder('a note or fun fact to hide in the vault for visitors who find all 8 data cores'),
}
