import { describe, expect, it } from 'vitest'
import { gradeBug, gradeFill, gradeMcq, gradeOneWord, normalizeAnswer } from './grading'

describe('normalizeAnswer', () => {
  it('ignores case, punctuation, hyphens and extra spaces', () => {
    expect(normalizeAnswer('  Write-Skew! ')).toBe('write skew')
    expect(normalizeAnswer('write   skew')).toBe('write skew')
  })
})

describe('gradeOneWord', () => {
  it('accepts any listed synonym', () => {
    expect(gradeOneWord('Phantom', ['phantom read', 'phantom'])).toBe('nailed')
  })
  it('rejects a wrong answer', () => {
    expect(gradeOneWord('dirty', ['phantom'])).toBe('missed')
  })
  it('does not accept an empty answer', () => {
    expect(gradeOneWord('', [''])).toBe('missed')
  })
})

describe('gradeMcq', () => {
  it('is nailed only on the right option', () => {
    expect(gradeMcq(2, 2)).toBe('nailed')
    expect(gradeMcq(1, 2)).toBe('missed')
  })
})

describe('gradeBug', () => {
  it('is nailed on an exact match of lines', () => {
    expect(gradeBug([3, 5], [5, 3])).toBe('nailed')
  })
  it('is partial when some but not all bug lines are found without extras', () => {
    expect(gradeBug([3], [3, 5])).toBe('partial')
  })
  it('is partial when the bug is found but an extra line is flagged', () => {
    expect(gradeBug([3, 4], [3])).toBe('partial')
  })
  it('is missed when nothing overlaps', () => {
    expect(gradeBug([1], [3])).toBe('missed')
    expect(gradeBug([], [3])).toBe('missed')
  })
})

describe('gradeFill', () => {
  const blanks = [['for update'], ['version', 'version column']]
  it('is nailed when every blank matches', () => {
    expect(gradeFill(['FOR UPDATE', 'Version'], blanks)).toBe('nailed')
  })
  it('is partial when some blanks match', () => {
    expect(gradeFill(['for update', 'nope'], blanks)).toBe('partial')
  })
  it('is missed when none match', () => {
    expect(gradeFill(['x', 'y'], blanks)).toBe('missed')
  })
})
