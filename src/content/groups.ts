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
    blurb: 'Read the four architecture pages first (each one explains a job or project end to end, no questions), then drill the Q&A pages: your resume turned into questions, follow-ups and follow-ups on the follow-ups. Two jobs, two projects, and the resume itself, from the trivial to the trap.',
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
