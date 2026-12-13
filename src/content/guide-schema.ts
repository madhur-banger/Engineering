import { z } from 'zod'
import { codeSnippet } from './schema'

const text = z.string().min(1)

const paragraph = z.object({ type: z.literal('p'), text: text.min(40) })
const code = z.object({ type: z.literal('code'), ...codeSnippet.shape })
const list = z.object({ type: z.literal('list'), ordered: z.boolean().optional(), items: z.array(text.min(10)).min(2) })
const table = z.object({
  type: z.literal('table'),
  caption: z.string().optional(),
  head: z.array(text).min(2),
  rows: z.array(z.array(text)).min(1),
})
const terms = z.object({
  type: z.literal('terms'),
  items: z.array(z.object({ term: text, meaning: text.min(15) })).min(2),
})
export const CALLOUT_TONES = ['example', 'practice', 'warning', 'note'] as const
const callout = z.object({
  type: z.literal('callout'),
  tone: z.enum(CALLOUT_TONES),
  title: z.string().min(3),
  text: text.min(40),
})

export const blockSchema = z.union([paragraph, code, list, table, terms, callout])

export const sectionSchema = z.object({
  id: z.string().regex(/^[a-z0-9-]+$/),
  title: z.string().min(3),
  blocks: z.array(blockSchema).min(2),
})

export const guideSchema = z
  .object({
    slug: z.string().regex(/^[a-z0-9-]+$/),
    intro: z.string().min(200),
    readingMinutes: z.number().int().min(5).max(90),
    sections: z.array(sectionSchema).min(6),
    sources: z
      .array(z.object({ title: text, url: z.string().url().optional(), note: z.string().min(10) }))
      .min(5),
  })
  .refine((g) => new Set(g.sections.map((s) => s.id)).size === g.sections.length, {
    message: 'section ids must be unique',
  })

export type Block = z.infer<typeof blockSchema>
export type Section = z.infer<typeof sectionSchema>
export type Guide = z.infer<typeof guideSchema>
