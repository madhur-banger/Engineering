import { ROADMAP } from './roadmap'
import type { TopicStub } from './schema'

export interface TopicGroup {
  id: string
  title: string
  emoji: string
  blurb: string
}

export const GROUPS: TopicGroup[] = [
  {
    id: 'astrix',
    title: 'AstriX',
    emoji: '⭐',
    blurb: 'Your Jira-style project manager end to end: Express and TypeScript API, Postgres and Redis, a React SPA, Terraform on AWS, GitHub Actions. Nine parts, each with a guide and practice questions.',
  },
]

export const groupById = (id: string): TopicGroup | undefined => GROUPS.find((g) => g.id === id)

export const topicsInGroup = (id: string): TopicStub[] => ROADMAP.filter((t) => t.group === id)
