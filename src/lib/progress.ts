import { type Card, type Grade, isDue, nextCard } from './srs'

export interface ChainProgress {
  grades: Record<string, Grade>
  completedAt?: number
}

export interface Progress {
  cards: Record<string, Card>
  chains: Record<string, ChainProgress>
  streak: { lastDay: string; count: number }
}

export const emptyProgress = (): Progress => ({
  cards: {},
  chains: {},
  streak: { lastDay: '', count: 0 },
})

function dayKey(ms: number): string {
  const d = new Date(ms)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

function nextStreak(streak: Progress['streak'], now: number): Progress['streak'] {
  const today = dayKey(now)
  if (streak.lastDay === today) return streak
  const yesterday = dayKey(now - 86_400_000)
  return { lastDay: today, count: streak.lastDay === yesterday ? streak.count + 1 : 1 }
}

export function recordGrade(p: Progress, chainId: string, stepId: string, grade: Grade, now: number): Progress {
  const chain = p.chains[chainId] ?? { grades: {} }
  return {
    cards: { ...p.cards, [stepId]: nextCard(p.cards[stepId], grade, now) },
    chains: { ...p.chains, [chainId]: { ...chain, grades: { ...chain.grades, [stepId]: grade } } },
    streak: nextStreak(p.streak, now),
  }
}

export function completeChain(p: Progress, chainId: string, now: number): Progress {
  const chain = p.chains[chainId] ?? { grades: {} }
  return { ...p, chains: { ...p.chains, [chainId]: { ...chain, completedAt: now } } }
}

export function dueStepIds(p: Progress, now: number): string[] {
  return Object.entries(p.cards)
    .filter(([, card]) => isDue(card, now))
    .sort((a, b) => a[1].dueAt - b[1].dueAt)
    .map(([id]) => id)
}

export function topicStats(p: Progress, chainIds: string[]): { completed: number; total: number } {
  return { completed: chainIds.filter((id) => p.chains[id]?.completedAt).length, total: chainIds.length }
}
