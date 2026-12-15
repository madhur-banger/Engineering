import { FLAGSHIP, INTERVIEW, JOBS, PROJECTS, ROADMAP } from './roadmap'
import type { TopicStub } from './schema'

export type VerticalId = 'engineering' | 'agentic' | 'rl' | 'interviews'

export interface Vertical {
  id: VerticalId
  number: 1 | 2 | 3 | 4
  title: string
  emoji: string
  blurb: string
  /** False until content exists; the page then explains what is missing instead of listing nothing. */
  available: boolean
  owns: (topic: TopicStub) => boolean
}

const isRl = (t: TopicStub) => t.tier.startsWith('Tier 8')
const isAgentic = (t: TopicStub) => /^Tier [A-D] /.test(t.tier) || t.tier === FLAGSHIP
const isInterviews = (t: TopicStub) => t.tier === INTERVIEW || t.tier === JOBS || t.tier === PROJECTS

export const VERTICALS: Vertical[] = [
  {
    id: 'engineering',
    number: 1,
    title: 'Deep engineering',
    emoji: '🛠️',
    blurb: 'Backend, infrastructure, cloud, DevOps, security and frontend, plus the Python, TypeScript, FastAPI and Express fundamentals behind them.',
    available: true,
    owns: (t) => !isRl(t) && !isInterviews(t) && !isAgentic(t),
  },
  {
    id: 'agentic',
    number: 2,
    title: 'Agentic engineering',
    emoji: '🤖',
    blurb: 'Agent = model + harness. Build and run AI agents from zero to production: tools, context, harnesses, evals, security, RAG, durable orchestration and deployment.',
    available: true,
    owns: isAgentic,
  },
  {
    id: 'rl',
    number: 3,
    title: 'RL environments, evals & red teaming',
    emoji: '🧪',
    blurb: 'Environments, graders, rubrics, benchmarks, sandbox infrastructure and red teaming, the work behind a number you can trust.',
    available: true,
    owns: isRl,
  },
  {
    id: 'interviews',
    number: 4,
    title: 'My interviews',
    emoji: '🎤',
    blurb: 'Your own work, ready to defend: the jobs you did and the projects you built, with every follow-up an interviewer will ask and a plausible answer for each.',
    available: true,
    owns: isInterviews,
  },
]

export const verticalById = (id: string): Vertical | undefined => VERTICALS.find((v) => v.id === id)

export const topicsOf = (v: Vertical): TopicStub[] => ROADMAP.filter(v.owns)

export const verticalOfSlug = (slug: string): Vertical | undefined => {
  const stub = ROADMAP.find((t) => t.slug === slug)
  return stub && VERTICALS.find((v) => v.owns(stub))
}
