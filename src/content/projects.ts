import type { ProjectEntry } from './schema'

/*
 * Personal projects. Each entry becomes one slide on the big screen in Prototype Bay, one pedestal with a gadget on
 * it (the first eight), and one card in the Quick view. Slides are sorted newest first by `year`; projects from the
 * same year keep the order of this list.
 *
 * ── To add a project: copy this template into the list below, fill it in, then run `npm test` ─────────────────────
 *
 *   {
 *     id: 'my-project',                         // unique, lowercase-with-hyphens
 *     name: 'My Project',
 *     tagline: 'One short line, shown under the name.',
 *     description: 'Two or three sentences: what it is, what you did, what it achieved.',
 *     role: 'Creator',
 *     year: 2027,
 *     tags: ['TypeScript', 'React'],             // up to eight
 *     links: {                                   // all optional, all https
 *       live: 'https://…',                       // the running thing
 *       repo: 'https://github.com/…',            // the code
 *       video: 'https://…',                      // a demo video
 *       info: 'https://…',                       // a write-up or related page
 *     },
 *     image: '/content/projects/my-project.jpg', // optional screenshot in public/content/projects/
 *     gadget: 'hologram',                        // the pedestal prop: hologram fits anything; also arcade, clock,
 *                                                // ballMachine, padlock, miniBoard, diorama
 *   },
 *
 * Full walkthrough: docs/adding-content.md
 */
export const PROJECTS: ProjectEntry[] = [
  {
    id: 'this-portfolio',
    name: 'This Portfolio',
    tagline: 'A first-person 3D lab you can walk, jump, and play through',
    description:
      'The site you are in: an underground lab built from code-generated shapes with three.js and React Three Fiber, with WASD and touch controls, parkour courses, playable hobby stations, and a 2D quick view. Every slide comes from typed content files.',
    role: 'Creator',
    year: 2026,
    tags: ['TypeScript', 'React', 'three.js', 'React Three Fiber', 'WebGL'],
    links: { repo: 'https://github.com/jerryliuchu/jerryliuchu.github.io' },
    gadget: 'diorama',
  },
  {
    id: 'jeopardy',
    name: 'Jeopardy',
    tagline: 'A JeopardyLabs-style game builder and player',
    description:
      'Build boards with rich clues (images, video, formulas), play with teams and scoring, and share games as .jeopardy files. Runs as a macOS desktop app and as a web app that keeps games in the browser.',
    role: 'Creator',
    year: 2026,
    tags: ['TypeScript', 'React', 'Electron', 'IndexedDB'],
    links: { live: 'https://jerryliuchu.github.io/jeopardy-web/' },
    gadget: 'miniBoard',
  },
  {
    id: 'berkeleytime',
    name: 'BerkeleyTime',
    tagline: 'Course tool used by 20,000+ students/semester',
    description:
      'Contributed to the open-source UC Berkeley course enrollment tool, building a full-stack staff dashboard for 30+ staff and enhancing the beta Course Scheduler with historical grade distributions, enrollment trends, and four-year plan visualizations.',
    role: 'Full Stack Engineer',
    year: 2025,
    tags: ['React', 'TypeScript', 'MongoDB', 'Docker', 'GraphQL'],
    links: { live: 'https://berkeleytime.com/' },
    gadget: 'clock',
  },
  {
    id: 'cal-mens-tennis',
    name: "Cal Men's Tennis Analytics",
    tagline: 'SwingVision prediction model at 88% accuracy',
    description:
      "Built a data pipeline from SwingVision video to structured CSV, then modeled predictive swing features (court heatmaps, ball/swing speed) at 88% classification accuracy, translating feature importance into performance heuristics to optimize Cal Tennis players' shot selection. Built with Sports Analytics Group @ Berkeley.",
    role: 'Data Scientist',
    year: 2025,
    tags: ['Python', 'TensorFlow', 'Pandas', 'Seaborn'],
    links: { info: 'https://sportsanalytics.studentorg.berkeley.edu/projects.html' },
    gadget: 'ballMachine',
  },
  {
    id: 'encrypted-file-storage',
    name: 'Encrypted File Storage Client',
    tagline: 'End-to-end encryption over an untrusted datastore',
    description:
      'Designed end-to-end encrypted file sharing over an untrusted, active-adversary datastore. Implemented Encrypt-then-MAC (AES-CTR + HMAC-SHA512) for IND-CCA2 security, plus capability-based access control (RSA-OAEP key exchange, RSA-PSS signatures) for multi-user sharing and secure revocation.',
    role: 'Creator',
    year: 2025,
    tags: ['Golang', 'Cryptography', 'Security'],
    // No code link: it is a course project.
    links: {},
    gadget: 'padlock',
  },
  {
    id: 'heehaw-brawls',
    name: 'Heehaw Brawls',
    tagline: 'Online multiplayer 2D brawler',
    // ✎ Drafted from the game's code; Jerry to confirm.
    description:
      'An online multiplayer 2D brawler built as an AP Computer Science capstone with two classmates. Pick a knife, shotgun, sniper, or SMG, join a room, and fight in Deathmatch or King of the Hill on tile-based maps, with players and bullets synced through Firebase.',
    role: 'Co-creator',
    year: 2022,
    tags: ['Java', 'Processing', 'Firebase'],
    // The class repo's Google Drive demo video link no longer opens (404), so it is left out until there is a new one.
    links: { repo: 'https://github.com/jerryliuchu/heehaw-brawls' },
    image: '/content/projects/heehaw-brawls.png',
    gadget: 'arcade',
  },
]
