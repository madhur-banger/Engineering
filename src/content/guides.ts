import { type Guide, guideSchema } from './guide-schema'

const modules = import.meta.glob<{ guide: unknown }>('./guides/*.ts', { eager: true })

export const GUIDES: Guide[] = Object.values(modules).map((m) => guideSchema.parse(m.guide))

export const guideBySlug = (slug: string): Guide | undefined => GUIDES.find((g) => g.slug === slug)
