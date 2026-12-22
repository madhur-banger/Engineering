import { describe, expect, it } from 'vitest'
import { guideSchema } from './guide-schema'
import { ROADMAP } from './roadmap'

const modules = import.meta.glob<{ guide: unknown }>('./guides/*.ts', { eager: true })
const entries = Object.entries(modules)

const tier8 = ROADMAP.filter((t) => t.tier.startsWith('Tier 8') || /^Tier [A-D] /.test(t.tier) || t.tier === 'Flagship project')

const engineering = new Set(ROADMAP.filter((t) => /^Tier [1-7] /.test(t.tier)).map((t) => t.slug))

describe('guides', () => {
  it('every Tier 8 and Vertical 2 topic has a guide', () => {
    const have = new Set(entries.map(([, m]) => (m.guide as { slug: string }).slug))
    const missing = tier8.filter((t) => !have.has(t.slug)).map((t) => t.slug)
    expect(missing).toEqual([])
  })

  it('every Vertical 1 topic has a guide', () => {
    const have = new Set(entries.map(([, m]) => (m.guide as { slug: string }).slug))
    const missing = [...engineering].filter((slug) => !have.has(slug))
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
      if (engineering.has(guide.slug)) {
        it('has hands-on labs a reader can run, not just theory', () => {
          const labs = guide.sections.filter((s) => /^Lab\b/i.test(s.title))
          expect(labs.length).toBeGreaterThanOrEqual(3)
          for (const lab of labs) {
            expect(lab.blocks.some((b) => b.type === 'code'), `${lab.title} has no command or code`).toBe(true)
            expect(lab.blocks.some((b) => b.type === 'list' && b.ordered), `${lab.title} has no numbered steps`).toBe(true)
          }
        })
        it('keeps theory and code in balance (code is at least 35% of the words)', () => {
          const words = (b: unknown) => JSON.stringify(b).split(/\s+/).length
          const total = blocks.reduce((n, b) => n + words(b), 0)
          const code = blocks.filter((b) => b.type === 'code').reduce((n, b) => n + words(b), 0)
          expect(Math.round((100 * code) / total), `${guide.slug} code share`).toBeGreaterThanOrEqual(35)
        })
        it('has at least one break-it-on-purpose or debug-this scenario', () => {
          const text = JSON.stringify(guide.sections).toLowerCase()
          expect(/break it|debug this|find the fault|what went wrong/.test(text)).toBe(true)
        })
      }
      it('is not written as an interview question list', () => {
        const prose = JSON.stringify(blocks.filter((b) => b.type !== 'code'))
        expect((prose.match(/\?/g) ?? []).length).toBeLessThan(12)
      })
    })
  }
})
