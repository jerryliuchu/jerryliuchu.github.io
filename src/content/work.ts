import type { WorkEntry } from './schema'

/*
 * Work experience. Each entry becomes one slide on the big screen in Operations Hall, one stop on its timeline, and
 * one card in the Quick view. Slides are sorted newest first by `start`, so the order in this list does not matter.
 *
 * ── To add a job: copy this template into the list below, fill it in, then run `npm test` ──────────────────────────
 *
 *   {
 *     id: 'acme',                           // unique, lowercase-with-hyphens
 *     company: 'Acme Corp',
 *     role: 'Software Engineering Intern',
 *     start: '2027-06',                     // YYYY-MM
 *     end: '2027-08',                       // YYYY-MM, or null while it is ongoing ("Present")
 *     location: 'San Francisco, CA',
 *     type: 'Internship',                   // Internship | Part-time | Full-time | Research | Contract | Volunteer
 *     url: 'https://acme.example.com',      // optional
 *     logo: '/content/work/acme.png',       // optional: put the file in public/content/work/
 *     summary: 'One line about the role, shown on the big screen.',
 *     bullets: [
 *       'What you built, and the result.',
 *       'Up to five bullets.',
 *     ],
 *   },
 *
 * Full walkthrough: docs/adding-content.md
 */
export const WORK: WorkEntry[] = [
  {
    id: 'aven',
    company: 'Aven',
    role: 'Software Engineering Intern',
    start: '2026-09',
    end: null,
    location: 'Campbell, CA',
    type: 'Internship',
    url: 'https://www.aven.com/',
    logo: '/content/work/aven.png',
    // Same wording as the public résumé. Aven's business figures are masked as XX until Aven clears them for public use.
    summary: 'Rewards backend, data pipelines, and response modeling for direct mail.',
    bullets: [
      'Shipping the Rewards OG selection backend, built with session-bound GET/PUT APIs and a five-category registry giving direct-mail cardholders XX% cashback on one category (+$XX/yr after HELOC upgrade), gaining ~XX cardholders and ~XX% YoY growth.',
      'Building the Snowflake data pipeline behind the direct-mail model: partitioned and sorted ~XM transaction, demographic, and household rows into response features, cutting model-prep runtime from ~6 hours to ~20 minutes and raising targeting lift to ~XX%.',
      'Training the direct-mail response model to target households most likely to respond (XX%→XX%), lifting cardholder-to-HELOC conversion to XX% - XX HELOCs, ~$XM revenue, saved ~$XM acquisition cost, providing ~$XM in annual customer cashback bonuses.',
    ],
  },
  {
    id: 'slb',
    company: 'SLB',
    role: 'Software Engineering Intern',
    start: '2026-06',
    end: '2026-08',
    location: 'Sunnyvale, CA',
    type: 'Internship',
    url: 'https://www.slb.com/',
    logo: '/content/work/slb.png',
    summary: 'Full-stack and agentic AI tooling that automates internal workflows.',
    bullets: [
      'Built a patent-pending agentic AI pipeline (OpenAI Agents SDK, GPT-5.4) with structured JSON output and multi-modal feedback loops to generate and refine slides, cutting slide creation from 2+ hours to under 3 minutes.',
      'Developed a Module Factory Agentic Harness (Pydantic v2, Jinja2, YAML) that mines agentic session traces into reusable interactive templates, reducing template dev from 5 days to a single CLI command (~$0.12/module).',
      'Shipped a full-stack platform (Streamlit, FastAPI/WebSocket, SQLite, Playwright) with browser-editable exports; adopted by 4 teams (40+ engineers), eliminating ~120 hours/quarter of manual PowerPoint work.',
    ],
  },
  {
    id: 'ti-lab',
    company: 'Ti Lab at Berkeley',
    role: 'EECS Undergraduate Researcher',
    start: '2026-01',
    end: '2026-06',
    location: 'Berkeley, CA',
    type: 'Part-time',
    url: 'https://tilabberkeley.com/research/',
    summary: 'Computational-biology research automating DNA origami design.',
    bullets: [
      'Built a Python pipeline to automate DNA scaffold strand routing, engineering 15+ novel 3D geometries at 78% thermodynamic yield.',
      'Applied PyTorch/TensorFlow models to optimize one-pot reaction conditions, predicting non-interacting DNA bond sets to prevent misfolding in 10,000+ nucleotide structures at 94% accuracy.',
      'Built a React/Node.js full-stack dashboard visualizing 3D nanostructure simulations for a team of 10+ researchers.',
    ],
  },
  {
    id: 'berkeleytime',
    company: 'BerkeleyTime',
    role: 'Full Stack Engineer',
    start: '2025-08',
    end: '2026-02',
    location: 'Berkeley, CA',
    type: 'Part-time',
    url: 'https://berkeleytime.com/',
    logo: '/content/work/berkeleytime.png',
    summary: 'Full-stack engineer on a course tool used by 20,000+ students.',
    bullets: [
      'Maintained and scaled an open-source platform for 20,000+ students/semester, refactoring React/GraphQL/MongoDB infrastructure to maximize peak registration uptime.',
      'Engineered an internal admin dashboard for 30+ staff, replacing REST endpoints with modular GraphQL components to cut manual coordination by ~15 hours/week.',
      'Shipped Course Scheduler features (4-year planning, grade trends), driving ~50% adoption (~10,000 students) during peak enrollment.',
    ],
  },
  {
    id: 'sports-analytics-group',
    company: 'Sports Analytics Group @ Berkeley',
    role: 'Data Scientist',
    start: '2025-08',
    end: '2025-12',
    location: 'Berkeley, CA',
    type: 'Part-time',
    url: 'https://sportsanalytics.studentorg.berkeley.edu/projects.html',
    logo: '/content/work/sports-analytics-group.png',
    summary: "Data science for Cal Men's Tennis using SwingVision analytics.",
    bullets: [
      'Executed a full data pipeline from SwingVision video analysis to structured CSV format via custom Python scripts.',
      'Conducted EDA and built statistical correlation models on real-time Cal Tennis data to isolate predictive swing features such as court heatmaps and ball/swing speed, achieving 88% classification accuracy.',
      "Translated feature importance into performance heuristics to optimize Cal Tennis players' shot selection.",
    ],
  },
  {
    id: 'anchor-logics',
    company: 'Anchor Logics',
    role: 'Software Engineering Intern',
    start: '2025-05',
    end: '2025-08',
    location: 'Berkeley, CA',
    type: 'Internship',
    url: 'https://www.anchorlogics.com/',
    logo: '/content/work/anchor-logics.png',
    summary: 'Full-stack and ML internship on a medical wearable product.',
    bullets: [
      'Shipped a patient-facing single-page application (React/Redux, Node.js) for 300+ patients to securely access and visualize wearable medical data, cutting data retrieval requests 25%.',
      'Engineered a demo request page (TypeScript, Next.js) with form validation and Salesforce CRM integration to streamline the sales pipeline.',
      "Operationalized the OpenPose ML model for real-time gait detection on AWS (S3) to optimize stimuli weight placement for the company's PIEZO2 medical wearable weighted vest.",
    ],
  },
]

/** SLB's patent application, shown in a display case in Operations Hall (from the résumé). */
export const PATENT = {
  title:
    'System and Method for Converting an Episodic, Feedback-Driven Language-Model Generation Workflow into a Deterministic Schema Bound Artifact Module',
  status: 'U.S. Patent Application Pending',
  filed: 'Filed August 2026, SLB',
  workId: 'slb',
} as const
