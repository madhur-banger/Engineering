import { describe, expect, it } from 'vitest'
import { ROADMAP } from './roadmap'
import { topicSchema } from './schema'

const modules = import.meta.glob<{ topic: unknown }>('./topics/*.ts', { eager: true })
const entries = Object.entries(modules)

describe('content files', () => {
  it('has at least one topic file', () => {
    expect(entries.length).toBeGreaterThan(0)
  })

  for (const [path, mod] of entries) {
    describe(path, () => {
      const parsed = topicSchema.safeParse(mod.topic)

      it('matches the schema', () => {
        if (!parsed.success) throw new Error(JSON.stringify(parsed.error.issues.slice(0, 10), null, 2))
      })

      if (!parsed.success) return
      const topic = parsed.data

      it('matches its roadmap entry', () => {
        const stub = ROADMAP.find((s) => s.slug === topic.slug)
        expect(stub, `slug ${topic.slug} not in roadmap`).toBeDefined()
        expect(stub!.number).toBe(topic.number)
        expect(stub!.title).toBe(topic.title)
        expect(stub!.tier).toBe(topic.tier)
      })

      if (topic.chains.length === 0) return

      it('has 8 or more chains', () => {
        expect(topic.chains.length).toBeGreaterThanOrEqual(8)
      })

      it('uses every question format at least once', () => {
        const kinds = new Set(topic.chains.flatMap((c) => c.steps.map((s) => s.kind)))
        for (const k of ['open', 'mcq', 'oneword', 'code-bug', 'code-fill']) expect(kinds.has(k as never), k).toBe(true)
      })

      it('has an open question in every chain and a mix of levels', () => {
        for (const c of topic.chains) expect(c.steps.some((s) => s.kind === 'open'), c.id).toBe(true)
        expect(new Set(topic.chains.map((c) => c.level)).size).toBeGreaterThanOrEqual(2)
      })

      it('uses unique ids that are prefixed by the chain id', () => {
        const seen = new Set<string>()
        for (const c of topic.chains) {
          expect(seen.has(c.id), `duplicate chain id ${c.id}`).toBe(false)
          seen.add(c.id)
          for (const s of c.steps) {
            expect(s.id.startsWith(`${c.id}-`), `${s.id} must start with ${c.id}-`).toBe(true)
            expect(seen.has(s.id), `duplicate step id ${s.id}`).toBe(false)
            seen.add(s.id)
          }
        }
      })
    })
  }
})
