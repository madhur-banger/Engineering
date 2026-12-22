import { describe, expect, it } from 'vitest'
import { TOPICS } from '.'

const interview = TOPICS.filter((t) => t.tier === 'Interview' && t.chains.length > 0)

describe('Interview topics carry code, extra information and pushback', () => {
  it('has the six interview Q&A topics', () => {
    expect(interview.map((t) => t.slug).sort()).toEqual([
      'interview-astrix', 'interview-chefpulse', 'interview-deep-research', 'interview-fundamentals', 'interview-mercor', 'interview-resume',
    ])
  })

  for (const t of interview) {
    const open = t.chains.flatMap((c) => c.steps).filter((s) => s.kind === 'open')
    const withCode = open.filter((s) => s.code).length
    const withExtra = open.filter((s) => s.extra).length
    const chainsWithPushback = t.chains.filter((c) => c.steps.some((s) => s.kind === 'open' && s.pushbacks?.length)).length

    it(`${t.slug}: a pushback with an answer in at least 80% of chains`, () => {
      expect(chainsWithPushback / t.chains.length).toBeGreaterThanOrEqual(0.8)
    })
    it(`${t.slug}: extra information on at least a third of open answers`, () => {
      expect(withExtra / open.length).toBeGreaterThanOrEqual(1 / 3)
    })
    it(`${t.slug}: at least 12 open answers carry a code snippet`, () => {
      expect(withCode).toBeGreaterThanOrEqual(12)
    })
  }
})
