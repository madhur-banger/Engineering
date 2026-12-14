import { describe, expect, it } from 'vitest'
import { guideSchema } from './guide-schema'
import { ROADMAP } from './roadmap'

const modules = import.meta.glob<{ guide: unknown }>('./guides/*.ts', { eager: true })
const entries = Object.entries(modules)

const tier8 = ROADMAP.filter((t) => t.tier.startsWith('Tier 8') || /^Tier [A-D] /.test(t.tier) || t.tier === 'Flagship project')

describe('guides', () => {
  it('every Tier 8 and Vertical 2 topic has a guide', () => {
    const have = new Set(entries.map(([, m]) => (m.guide as { slug: string }).slug))
    const missing = tier8.filter((t) => !have.has(t.slug)).map((t) => t.slug)
    expect(missing).toEqual([])
  })

  for (const [path, mod] of entries) {
    describe(path, () => {
      const parsed = guideSchema.safeParse(mod.guide)
      it('matches the schema', () => {
        if (!parsed.success) throw new Error(JSON.stringify(parsed.error.issues.slice(0, 10), null, 2))
      })
      if (!parsed.success) return
      const guide = parsed.data
      const blocks = guide.sections.flatMap((s) => s.blocks)

      it('belongs to a roadmap topic', () => {
        expect(ROADMAP.some((t) => t.slug === guide.slug)).toBe(true)
      })
      it('is deep enough to teach from', () => {
        const words = JSON.stringify(guide).split(/\s+/).length
        expect(words).toBeGreaterThan(3500)
        expect(guide.sections.length).toBeGreaterThanOrEqual(8)
      })
      it('shows real code or config, not just prose', () => {
        expect(blocks.filter((b) => b.type === 'code').length).toBeGreaterThanOrEqual(8)
      })
      it('has worked examples and in-practice notes', () => {
        expect(blocks.filter((b) => b.type === 'callout' && b.tone === 'example').length).toBeGreaterThanOrEqual(3)
        expect(blocks.filter((b) => b.type === 'callout' && b.tone === 'practice').length).toBeGreaterThanOrEqual(3)
      })
      it('defines its terms for a newcomer', () => {
        expect(blocks.some((b) => b.type === 'terms')).toBe(true)
      })
      it('cites at least five sources with links', () => {
        expect(guide.sources.filter((s) => s.url).length).toBeGreaterThanOrEqual(5)
      })
      it('is not written as an interview question list', () => {
        const prose = JSON.stringify(guide.sections)
        expect((prose.match(/\?/g) ?? []).length).toBeLessThan(12)
      })
    })
  }
})
