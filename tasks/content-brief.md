# Content writer brief (shared by all topic writers)

You write ONE file: `src/content/topics/<slug>.ts`, exporting `export const topic: Topic` (type from '../schema'; no other imports).
Do not edit any other file, do not run git, do not install anything. Other agents write sibling files at the same time.

Read first: `src/content/schema.ts`, your entry in `src/content/roadmap.ts` (slug, number, title, tier, emoji, blurb must match exactly),
`src/content/content.test.ts`, and your topic's section in the syllabus file given in your prompt.
Gate: `npx vitest run src/content` must pass for your file (failures in other topics' files are not yours).
Look at `src/content/topics/databases.ts` for the house style (skim two chains only).

## Shape
- 10+ chains, levels mixed (`warmup`, `core`, `deep`). Each chain = 4 steps (3 allowed): an opener plus 2–3 follow-ups that build on the prior one:
  concept → mechanism → failure mode / production judgment → code or design.
- Every step after the first has a `bridge`: one sentence of the interviewer reacting to the previous answer and pivoting. No bridge on step 1.
- Formats across the file: ~40% open, 20% mcq, 10% oneword, 15% code-bug, 15% code-fill; all five kinds present; every chain has an `open`.
- Step ids start with the chain id plus a dash (`k8s-probes-1`). Chain ids unique, kebab-case, prefixed by a short topic prefix.
- Cover the whole syllabus section, one or more chains per bullet cluster.

## Style
- `interviewer`: spoken English, 1–3 sentences, second person, concrete scenarios.
- `open.modelAnswer`: how a strong candidate SPEAKS it. First person, conversational, 90–220 words, paragraphs split by `\n\n`; only `code` and **bold** markup (no lists/headings/tables). Include trade-offs, a recommendation, what you'd measure.
- `open.keyPoints`: 3–6 self-grading items. `open.code`: use often (FastAPI/Express/TypeScript/React/SQL/Terraform/YAML/bash as fits). Code must be correct and idiomatic.
- `mcq`: 3–4 options, EVERY option has a `why`; wrong options are plausible misconceptions; vary `answerIndex`.
- `oneword`: `accepted` lists synonyms; matching ignores case/punctuation/hyphens.
- `code-bug`: realistic snippet, a real subtle bug. `bugLines` are 1-based and MUST be correct. Keep the bug on ONE line where possible (put multi-line statements on a single line) so the learner has one click target. `fixedSource` shows the fix.
- `code-fill`: `___` markers == `blanks.length`; 1–3 meaningful blanks, several accepted spellings.
- Accuracy beats everything. If unsure of a fact, leave it out or hedge with "roughly". No invented benchmarks or version numbers.
- Template literals for code; avoid backticks and `${` inside code.

## Finish
Run the content test. Reply with a SHORT summary: chains, steps per kind, and technical claims you are least sure of. Do not paste the file.
