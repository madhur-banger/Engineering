import type { Grade } from './srs'

export function normalizeAnswer(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/[-_]/g, ' ')
    .replace(/[^a-z0-9 ]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
}

function matches(input: string, accepted: string[]): boolean {
  const n = normalizeAnswer(input)
  return n.length > 0 && accepted.some((a) => normalizeAnswer(a) === n)
}

export function gradeOneWord(input: string, accepted: string[]): Grade {
  return matches(input, accepted) ? 'nailed' : 'missed'
}

export function gradeMcq(picked: number, answerIndex: number): Grade {
  return picked === answerIndex ? 'nailed' : 'missed'
}

export function gradeBug(picked: number[], bugLines: number[]): Grade {
  const pickedSet = new Set(picked)
  const bugSet = new Set(bugLines)
  const hits = [...pickedSet].filter((n) => bugSet.has(n)).length
  if (hits === 0) return 'missed'
  return hits === bugSet.size && pickedSet.size === bugSet.size ? 'nailed' : 'partial'
}

export function gradeFill(inputs: string[], blanks: string[][]): Grade {
  const right = blanks.filter((accepted, i) => matches(inputs[i] ?? '', accepted)).length
  if (right === blanks.length) return 'nailed'
  return right === 0 ? 'missed' : 'partial'
}
