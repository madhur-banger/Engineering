export type Grade = 'nailed' | 'partial' | 'missed'

export interface Card {
  box: number
  dueAt: number
  lastGrade: Grade
  seen: number
}

const DAY_MS = 86_400_000
const RETRY_AFTER_MISS_MS = 10 * 60_000

/** Days until the next review for each Leitner box. Box 0 is only used right after a miss. */
export const INTERVAL_DAYS = [0, 1, 3, 7, 14, 30]
const TOP_BOX = INTERVAL_DAYS.length - 1

export function nextCard(prev: Card | undefined, grade: Grade, now: number): Card {
  const box = prev?.box ?? 0
  const seen = (prev?.seen ?? 0) + 1

  if (grade === 'missed') {
    return { box: 0, dueAt: now + RETRY_AFTER_MISS_MS, lastGrade: grade, seen }
  }

  // A partial answer means the idea is shaky, so step back one box instead of resetting.
  const nextBox = grade === 'nailed' ? Math.min(box + 1, TOP_BOX) : Math.max(1, box - 1)
  return { box: nextBox, dueAt: now + INTERVAL_DAYS[nextBox]! * DAY_MS, lastGrade: grade, seen }
}

export function isDue(card: Card, now: number): boolean {
  return card.dueAt <= now
}
