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
    id: 'interview',
    title: 'Interview',
    emoji: '🎯',
    blurb: 'One page per job or project: the architecture first (end to end, no questions), then the interview questions below it, from the trivial to the trap. Plus the fundamentals page (theory, then questions) and the resume line by line.',
  },
  {
    id: 'astrix',
    title: 'AstriX',
    emoji: '⭐',
    blurb: 'Your Jira-style project manager end to end: Express and TypeScript API, Postgres and Redis, a React SPA, Terraform on AWS, GitHub Actions. Nine parts, each with a guide and practice questions.',
  },
]

export const groupById = (id: string): TopicGroup | undefined => GROUPS.find((g) => g.id === id)

export const topicsInGroup = (id: string): TopicStub[] => ROADMAP.filter((t) => t.group === id)
