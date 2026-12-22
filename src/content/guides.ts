import { type Guide, guideSchema } from './guide-schema'

const modules = import.meta.glob<{ guide: unknown }>('./guides/*.ts', { eager: true })

// A malformed guide is skipped, not thrown: one bad file must not blank the whole app.
// guides.test.ts still fails on any guide that does not match the schema.
export const GUIDES: Guide[] = Object.entries(modules).flatMap(([path, m]) => {
  const parsed = guideSchema.safeParse(m.guide)
  if (parsed.success) return [parsed.data]
  console.error(`Skipping invalid guide ${path}`, parsed.error.issues.slice(0, 3))
  return []
})

export const guideBySlug = (slug: string): Guide | undefined => GUIDES.find((g) => g.slug === slug)
