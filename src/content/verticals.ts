import { ROADMAP } from './roadmap'
import type { TopicStub } from './schema'

export type VerticalId = 'engineering' | 'agentic' | 'rl'

export interface Vertical {
  id: VerticalId
  number: 1 | 2 | 3
  title: string
  emoji: string
  blurb: string
  /** False until content exists; the page then explains what is missing instead of listing nothing. */
  available: boolean
  owns: (topic: TopicStub) => boolean
}

const isRl = (t: TopicStub) => t.tier.startsWith('Tier 8')

export const VERTICALS: Vertical[] = [
  {
    id: 'engineering',
    number: 1,
    title: 'Deep engineering',
    emoji: '🛠️',
    blurb: 'Backend, infrastructure, cloud, DevOps, security and frontend, plus the Python, TypeScript, FastAPI and Express fundamentals behind them.',
    available: true,
    owns: (t) => !isRl(t),
  },
  {
    id: 'agentic',
    number: 2,
    title: 'Agentic engineering',
    emoji: '🤖',
    blurb: 'Building and operating AI agents: tools, MCP, harnesses, guardrails and agent evaluation.',
    available: false,
    owns: () => false,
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
]

export const verticalById = (id: string): Vertical | undefined => VERTICALS.find((v) => v.id === id)

export const topicsOf = (v: Vertical): TopicStub[] => ROADMAP.filter(v.owns)

export const verticalOfSlug = (slug: string): Vertical | undefined => {
  const stub = ROADMAP.find((t) => t.slug === slug)
  return stub && VERTICALS.find((v) => v.owns(stub))
}
