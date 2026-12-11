import type { Profile } from './schema'

// From Jerry's previous site (client/src/data/resume.ts, tag v1-2d-site).
export const PROFILE: Profile = {
  name: 'Jerry Chu',
  firstName: 'Jerry',
  role: 'Software Engineer & Data Scientist',
  location: 'Berkeley, CA',
  email: 'jerry_chu@berkeley.edu',
  linkedin: 'https://www.linkedin.com/in/jerry-chu-33b776253',
  github: 'https://github.com/jerryliuchu',
  // Swap in a newer résumé by replacing public/resume.pdf; this path stays the same.
  resume: '/resume.pdf',
  photo: '/profile.jpg',
  bio: 'Ambitious and motivated Software Engineer at UC Berkeley with experience shipping e2e user facing products.',
  personalNote:
    "Outside of class, you'll find me at the gym either lifting weights, running, or bouldering. If I'm not exercising, I'm probably scouting out cafes and checking out local thrift stores while listening to Christian worship music!",
}
