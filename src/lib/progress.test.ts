import { describe, expect, it } from 'vitest'
import { dueStepIds, emptyProgress, recordGrade, topicStats } from './progress'

const t0 = Date.UTC(2026, 11, 12, 10, 0, 0)

describe('recordGrade', () => {
  it('stores the card and the chain grade', () => {
    const p = recordGrade(emptyProgress(), 'chain-a', 'step-1', 'nailed', t0)
    expect(p.cards['step-1']?.box).toBe(1)
    expect(p.chains['chain-a']?.grades['step-1']).toBe('nailed')
  })

  it('starts a streak and extends it on consecutive days', () => {
    const day1 = recordGrade(emptyProgress(), 'c', 's', 'nailed', t0)
    expect(day1.streak.count).toBe(1)
    const day2 = recordGrade(day1, 'c', 's2', 'nailed', t0 + 86_400_000)
    expect(day2.streak.count).toBe(2)
  })

  it('does not double count within one day and resets after a gap', () => {
    const a = recordGrade(emptyProgress(), 'c', 's', 'nailed', t0)
    const same = recordGrade(a, 'c', 's2', 'nailed', t0 + 1000)
    expect(same.streak.count).toBe(1)
    const gap = recordGrade(same, 'c', 's3', 'nailed', t0 + 3 * 86_400_000)
    expect(gap.streak.count).toBe(1)
  })
})

describe('dueStepIds', () => {
  it('returns missed cards after the retry delay, oldest first', () => {
    let p = recordGrade(emptyProgress(), 'c', 'late', 'missed', t0)
    p = recordGrade(p, 'c', 'early', 'missed', t0 - 5 * 60_000)
    expect(dueStepIds(p, t0)).toEqual([])
    expect(dueStepIds(p, t0 + 11 * 60_000)).toEqual(['early', 'late'])
  })
})

describe('topicStats', () => {
  it('counts completed chains for the given chain ids', () => {
    let p = recordGrade(emptyProgress(), 'a', 's1', 'nailed', t0)
    p = { ...p, chains: { ...p.chains, a: { ...p.chains['a']!, completedAt: t0 } } }
    expect(topicStats(p, ['a', 'b'])).toEqual({ completed: 1, total: 2 })
  })
})
