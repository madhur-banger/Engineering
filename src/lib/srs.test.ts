import { describe, expect, it } from 'vitest'
import { INTERVAL_DAYS, isDue, nextCard } from './srs'

const DAY = 86_400_000
const now = 1_700_000_000_000

describe('nextCard', () => {
  it('moves a new card up one box when nailed', () => {
    const c = nextCard(undefined, 'nailed', now)
    expect(c.box).toBe(1)
    expect(c.dueAt).toBe(now + INTERVAL_DAYS[1]! * DAY)
  })

  it('caps the box at the last interval', () => {
    const top = INTERVAL_DAYS.length - 1
    const c = nextCard({ box: top, dueAt: 0, lastGrade: 'nailed', seen: 3 }, 'nailed', now)
    expect(c.box).toBe(top)
  })

  it('resets to box 0 and schedules a short retry when missed', () => {
    const c = nextCard({ box: 4, dueAt: 0, lastGrade: 'nailed', seen: 5 }, 'missed', now)
    expect(c.box).toBe(0)
    expect(c.dueAt - now).toBeLessThan(DAY)
    expect(c.dueAt).toBeGreaterThan(now)
  })

  it('drops one box (never below 1) when partial', () => {
    expect(nextCard({ box: 3, dueAt: 0, lastGrade: 'nailed', seen: 1 }, 'partial', now).box).toBe(2)
    expect(nextCard(undefined, 'partial', now).box).toBe(1)
  })

  it('counts how many times a card was seen', () => {
    const a = nextCard(undefined, 'nailed', now)
    expect(nextCard(a, 'nailed', now).seen).toBe(2)
  })
})

describe('isDue', () => {
  it('is due once the due time has passed', () => {
    const c = nextCard(undefined, 'missed', now)
    expect(isDue(c, now)).toBe(false)
    expect(isDue(c, c.dueAt)).toBe(true)
  })
})
