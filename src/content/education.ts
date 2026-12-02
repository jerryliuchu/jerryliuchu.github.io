import type { Education, SkillGroup } from './schema'

// From the résumé.
export const EDUCATION: Education = {
  school: 'University of California, Berkeley',
  degrees: ['B.A. Computer Science', 'B.A. Data Science'],
  gpa: '3.93',
  graduation: 'Expected May 2028',
  courses: [
    'Computer Security',
    'Efficient Algorithms and Intractable Problems',
    'Data Structures',
    'Principles & Techniques of Data Science',
    'Computer Architecture / Machine Structures',
    'Discrete Mathematics and Probability Theory',
  ],
  seal: '/content/ucb-seal.png',
}

// From the résumé's Technical Skills section. Shown on the pegboard in Prototype Bay.
export const SKILLS: SkillGroup[] = [
  {
    label: 'Skills',
    items: [
      'Java',
      'Python',
      'JavaScript',
      'TypeScript',
      'C/C++',
      'HTML',
      'CSS',
      'SQL',
      'React',
      'Node.js',
      'MongoDB',
      'PostgreSQL',
      'Golang',
    ],
  },
  {
    label: 'Tools',
    items: [
      'Claude Code',
      'DataGrip',
      'VS Code',
      'Docker',
      'AWS',
      'Apache Superset',
      'Snowflake',
      'Retool',
      'PagerDuty',
      'Buildkite',
      'Grafana',
    ],
  },
]
