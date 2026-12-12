import { ROADMAP } from './roadmap'
import { type Chain, type Topic, topicSchema } from './schema'

const modules = import.meta.glob<{ topic: unknown }>('./topics/*.ts', { eager: true })

export const TOPICS: Topic[] = Object.values(modules)
  .map((m) => topicSchema.parse(m.topic))
  .sort((a, b) => a.number - b.number)

export const topicBySlug = (slug: string): Topic | undefined => TOPICS.find((t) => t.slug === slug)

export const ALL_CHAINS: { topic: Topic; chain: Chain }[] = TOPICS.flatMap((topic) =>
  topic.chains.map((chain) => ({ topic, chain })),
)

export const chainById = (id: string) => ALL_CHAINS.find((c) => c.chain.id === id)

export { ROADMAP }
