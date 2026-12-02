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
  bio: "I'm a Data Science & Computer Science student at UC Berkeley who loves building at the intersection of engineering and data. From agentic AI tooling and full-stack platforms to computational-biology research, I care about shipping polished, high-impact software.",
  personalNote:
    "Outside of class, you'll find me at the gym either lifting weights, playing basketball, or bouldering. If I'm not exercising, I'm probably on a walk listening to Christian worship music while scouting out cafes only to get distracted looking for good deals at a local thrift store!",
}
