# Brief: Vertical 3 teaching guides

You are writing ONE long-form guide for ONE Tier 8 topic. The reader is a newcomer (2026 graduate, strong software engineer, new to RL environments and evals) who wants to *understand and build* this stuff. This is a textbook chapter plus a practitioner's field notes, **not** an interview Q&A. No "interviewer says", no quiz voice, no question lists.

## Output
Create exactly one file: `src/content/guides/<slug>.ts`
```ts
import type { Guide } from '../guide-schema'
export const guide: Guide = { slug: '<slug>', intro: '...', readingMinutes: 25, sections: [ ... ], sources: [ ... ] }
```
Schema: `src/content/guide-schema.ts` (read it). Blocks: `p`, `code`, `list`, `table`, `terms`, `callout` (tone `example` | `practice` | `warning` | `note`). Inline markup in text: `` `code` `` and `**bold**`; blank line = new paragraph. Code langs: python, typescript, tsx, sql, hcl, yaml, bash, json, toml, dockerfile, text (use `text` for ASCII diagrams and logs).
Do not edit any other file. Do not run git. Run `npm test` when done and fix failures in your file (the gate `src/content/guides.test.ts` checks: ≥8 sections, >3,500 words, ≥8 code blocks, ≥3 `example` and ≥3 `practice` callouts, a `terms` block, ≥5 sources with URLs, fewer than 12 question marks).

## Quality bar: high fidelity, real-world
- **Teach from zero, then go deep.** Section 1 says what the thing is and why it exists, defining every term the first time. Put a `terms` block early. Build up: concept, mechanism, concrete artefact, how it fails, how builders handle that.
- **Show real artefacts.** Complete, runnable-looking code and config: Python graders and verifiers, `task.toml` / Dockerfile / `test.sh`, JSONL trajectory rows, SQL, rubric text with weights, harness loops, YAML. Mark anything schematic as such. Every code block has a caption saying what to notice.
- **Worked examples with numbers.** `example` callouts walk one case end to end with the arithmetic shown (pass@k, kappa, bootstrap, cost per rollout, reward shaping, etc.). Check every calculation twice.
- **What builders actually do.** `practice` callouts report real-world practice from open-source repos, docs, papers, lab blog posts and engineering write-ups: what Harbor / Terminal-Bench / SWE-bench / SWE-Gym / SWE-smith / Inspect / OpenAI Evals / verifiers (Prime Intellect) / OpenEnv / Gym-style libraries / METR / Epoch / τ-bench / OSWorld etc. do, the mistakes teams publicly reported, and the fixes. Name the source in the callout text. If you cannot find evidence, do not make a "practice" claim up.
- **Research with the internet.** Use WebSearch/WebFetch (and Context7 for library docs if available) to find primary sources: official docs, GitHub READMEs and source files, papers, engineering blogs. Read them; do not cite a URL you did not open. Prefer primary over commentary. Knowledge on this niche is thin, so dig: repo issues, changelogs, postmortems, benchmark audits.
- **Hedge honestly.** Numbers, versions and vendor claims are phrased "as reported by X (date)". Never invent benchmark scores, task counts, versions, flags or file formats. If unverified, say so in the text or drop it.
- **Defensive security only** for reward hacking and red teaming: categories of exploit and how to close them, no working attacks against real systems.
- **Human voice.** Plain, direct, staff-engineer-to-new-colleague. Short paragraphs. No filler ("it is important to note"), no hype, no robotic definitions. Opinions with reasons are good ("I'd start with exact match because...").
- **Practical bias.** For every concept answer: what do I do on Monday? what breaks? how do I know it broke? what does it cost?

## Sources (in priority order)
1. The PDF (main source): `/Users/madhur/orca/projects/Engineering/From_a_failing_trace_to_a_number_you_trust_retypeset-13852189.pdf` — Read tool with `pages` (max 20/call). Map: Part 1 words p4-19, Part 2 landscape p20-21, Part 3 six-step workflow p22-32, Part 4 benchmark families p33-36, Part 5 rubrics/graders/judges p37-40, Part 6 infrastructure p41-43, Part 7 red teaming p44-46, Part 8 shared data model and build order p47-50, Part 9 open source p51-56, Part 10 builders p57-60, Part 11 three builds p61-64, Part 12 sources p65-67. Known issue: p.42 has an arithmetic inconsistency (11 hours vs 11,000 hours per rollout run); use corrected arithmetic and say so.
2. The text guide (22 topics): `/Users/madhur/Library/Application Support/orca/agent-session-attachments/126751b9-0fb2-4d67-bc3d-eb76e1587cdd/orca-paste-1797087935936-a0993505-d1e5-4251-b2b3-16eb7e61f138.txt`
3. The internet (see above).
4. The author's three projects, as worked examples only: `/Users/madhur/orca/projects/RL-Env` (SPEC.md, tasks/plan.md, tasks/todo.md, docs/, src/): `hacklab` (grader-attack lab), `envd` (environment server), `judgelab` (judge harness). Read-only. Label built vs planned from `tasks/todo.md`. Use them where they illustrate the topic (a snippet of real code from the repo is more convincing than an invented one; say which file).
5. Existing practice chains for the same topic in `src/content/topics/<slug>.ts` were already reviewed for accuracy: mine them for correct facts and good examples, but do not copy their Q&A shape. They stay as separate practice questions.

## Structure (adapt to the topic; 8-11 sections)
Orientation, vocabulary, core mechanism, a complete worked artefact built step by step, how it fails (with a debugging walk-through on real-looking evidence), what builders do in the wild, cost/scale numbers, a checklist for shipping one, common mistakes, and where to go next. Finish with a short "If you only remember five things" list inside the last section.

## Report back (under 200 words)
Word count, number of code blocks, sources actually opened, claims you could not verify, and what you cut.
