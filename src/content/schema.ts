import { z } from 'zod'

export const codeSnippet = z.object({
  lang: z.enum(['python', 'typescript', 'tsx', 'sql', 'hcl', 'yaml', 'bash', 'json', 'toml', 'dockerfile', 'text']),
  source: z.string().min(1),
  caption: z.string().optional(),
})

const base = {
  id: z.string().regex(/^[a-z0-9-]+$/),
  interviewer: z.string().min(10),
  bridge: z.string().min(5).optional(),
  hint: z.string().optional(),
}

export const openStep = z.object({
  ...base,
  kind: z.literal('open'),
  modelAnswer: z.string().min(80),
  keyPoints: z.array(z.string().min(3)).min(2).max(7),
  code: codeSnippet.optional(),
  /** Background worth knowing beyond the spoken answer: the mechanism, a correction, a number's meaning. */
  extra: z.string().min(40).optional(),
  /** The interviewer disagrees with the answer; each entry is the challenge and how to hold the position or concede. */
  pushbacks: z.array(z.object({ challenge: z.string().min(10), answer: z.string().min(40) })).min(1).max(3).optional(),
})

export const mcqStep = z.object({
  ...base,
  kind: z.literal('mcq'),
  code: codeSnippet.optional(),
  options: z.array(z.object({ text: z.string().min(1), why: z.string().min(10) })).min(3).max(5),
  answerIndex: z.number().int().min(0),
}).refine((s) => s.answerIndex < s.options.length, { message: 'answerIndex out of range' })

export const onewordStep = z.object({
  ...base,
  kind: z.literal('oneword'),
  accepted: z.array(z.string().min(1)).min(1),
  explanation: z.string().min(20),
})

export const codeBugStep = z.object({
  ...base,
  kind: z.literal('code-bug'),
  code: codeSnippet,
  bugLines: z.array(z.number().int().min(1)).min(1),
  explanation: z.string().min(20),
  fixedSource: z.string().optional(),
}).refine((s) => s.bugLines.every((n) => n <= s.code.source.split('\n').length), {
  message: 'bugLines refers to a line past the end of the snippet',
})

export const codeFillStep = z.object({
  ...base,
  kind: z.literal('code-fill'),
  lang: codeSnippet.shape.lang,
  template: z.string().min(1),
  blanks: z.array(z.array(z.string().min(1)).min(1)).min(1),
  explanation: z.string().min(20),
}).refine((s) => s.template.split('___').length - 1 === s.blanks.length, {
  message: 'number of ___ markers must equal number of blanks',
})

export const stepSchema = z.union([openStep, mcqStep, onewordStep, codeBugStep, codeFillStep])

export const chainSchema = z
  .object({
    id: z.string().regex(/^[a-z0-9-]+$/),
    title: z.string().min(3),
    level: z.enum(['warmup', 'core', 'deep']),
    setup: z.string().min(20),
    steps: z.array(stepSchema).min(3).max(5),
    takeaway: z.string().min(20),
  })
  .refine((c) => c.steps.slice(1).every((s) => !!s.bridge), {
    message: 'every follow-up step needs a bridge line',
  })

export const topicSchema = z.object({
  slug: z.string().regex(/^[a-z0-9-]+$/),
  number: z.number().int().min(1).max(200),
  title: z.string(),
  tier: z.string(),
  emoji: z.string(),
  blurb: z.string(),
  /** Empty for guide-only topics (Vertical 2); every other topic needs practice chains. */
  chains: z.array(chainSchema),
})

export type Step = z.infer<typeof stepSchema>
export type OpenStep = z.infer<typeof openStep>
export type McqStep = z.infer<typeof mcqStep>
export type OnewordStep = z.infer<typeof onewordStep>
export type CodeBugStep = z.infer<typeof codeBugStep>
export type CodeFillStep = z.infer<typeof codeFillStep>
export type Chain = z.infer<typeof chainSchema>
export type Topic = z.infer<typeof topicSchema>
export type CodeSnippet = z.infer<typeof codeSnippet>

export interface TopicStub {
  number: number
  slug: string
  title: string
  tier: string
  emoji: string
  blurb: string
  /** Topics sharing a group render as one card on their vertical page and open a hub page. */
  group?: string
}
