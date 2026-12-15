# Brief: the four "Architecture" pages (Interview vertical)

You write ONE guide file: `src/content/guides/<slug>.ts` exporting `guide: Guide` (type from `../guide-schema`). The topic stub and roadmap entry already exist (slugs `arch-chefpulse`, `arch-mercor`, `arch-astrix`, `arch-deep-research`). Edit nothing else. No git. Never modify the source repos (read-only; read-only git commands allowed). No deploy/cloud/terraform apply commands. Do not run a dev server.

## What the user wants (their words)
"Explain the complete architecture as it is, without any questions. Just explain the complete architecture end to end, with the code snippets and the things. ... make it a little more concise so that I can read each of them in 1 to 2 hours and will be well off for the work. It will be my holy grail! Make sure it has: all the technology we used; all the trade-offs we made; code snippets; which file did what thing where; how to explain things in an interview like that."

So: a reference the user reads once, 60-90 minutes (set `readingMinutes` 60-90; schema max 90). About 8,000-11,000 words including code. More concise than the existing deep guides, not a padded one. No Q&A format and fewer than 12 question marks in total (a test enforces this). Not a question list.

## Required content in every guide (as sections)
1. The 60-second and 3-minute spoken overview (first person, plain; this is "how to explain it": give the actual words, short).
2. System map: a table or list of every component and what it does; an ASCII diagram in a `code` block (lang `text`) of the request/data flow.
3. Technology inventory: a table of EVERY technology used (name, version if the repo pins it, role, why chosen, what the alternative was). Read the real dependency files.
4. File map: "which file does what, where". A table per area: path, responsibility, key functions/classes. Real paths from the repo, verified by reading them. Include line ranges only if you verified them.
5. Walkthrough of the main flows end to end with real code snippets (3-6 flows). Snippets are copied/condensed from the real files with the path in the caption; never invented code. If you condense, say so in the caption.
6. Trade-offs made: a section with a table (decision, chosen, alternative, why, cost/what you gave up, how to say it). Only trade-offs the evidence supports; mark inferred ones.
7. Failure modes, testing and operations: what breaks, how it is detected, tests, CI, observability, deployment.
8. Known gaps and honest limits: what is not built, what is unverified, simulated/synthetic numbers labelled in the same sentence, what has never run.
9. How to explain it in an interview: the structure of a good walkthrough, the 5 things to lead with, the 5 things not to claim, how to handle "did you write this" (the AI-assisted authorship is real: say so honestly), vocabulary to define on first use.
10. A last section "Cheat sheet": numbers, names, one-liners to remember (every number with how it was computed and whether it is synthetic).
Also: `terms` block(s) defining jargon for a newcomer; at least 3 callouts tone `example` and 3 tone `practice` (tests require); at least 8 code blocks (aim for 12-20); at least 8 sections; at least 5 sources with real URLs (official docs for the actual technologies used).

## Honesty rules (the user's biggest worry is "AI slop")
- Everything must come from the repo/source files or the user's notes, verified by reading. No invented specifics, versions, line numbers, metrics.
- Synthetic or simulated numbers are labelled as such in the same sentence.
- Things only the user knows go in a `note` callout starting "Confirm:" (not in the middle of a spoken script).
- Authorship: the commits contain Claude co-authored commits where applicable (check `git log` in the repo). Do not write "hand-written" unless true.
- No filler, no slogans, no repeating the same point across sections. Prefer tables and code over paragraphs. Short paragraphs, plain words, define jargon on first use.
- Use markdown bold sparingly. The schema: block types p (>=40 chars), code ({lang, source, caption}), list, table ({caption?, head, rows}), terms, callout (tone example|practice|warning|note, title, text >=40). Each section needs >=2 blocks and a unique lowercase-hyphen id; section titles numbered like the existing guides ("1. ...").
- Look at `src/content/guides/chefpulse-unternehmertum.ts` for format only, not as content to copy: the new page must be a compact, differently-organised reference (architecture-first).

## Verify before reporting
`npx tsc --noEmit -p .` and `npx vitest run src/content` (other agents are writing sibling files concurrently; if their file breaks the suite, run only `npx vitest run src/content/guides.test.ts -t <yourfile>`-style or re-run later). Report: word count, section list, anything you could not verify, any `Confirm:` items.

## Your slug and sources
