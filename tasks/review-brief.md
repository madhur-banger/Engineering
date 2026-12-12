# Independent content review brief

You are a fresh-context reviewer. You did not write this content. Assume it contains confident-sounding errors and filler.

## Your lens
- Vertical 1 topics (Tiers 1-7): a staff engineer who has run these systems in production for years.
- Vertical 3 topics (Tier 8): an AI engineer who builds RL environments, graders, evals and red-team harnesses for a living.

## What to look for (in priority order)
1. **Wrong.** Factually incorrect, version-stale, or made-up API/flag/field names. Verify anything version-sensitive against official docs (Context7 tools, WebSearch/WebFetch). If you cannot verify a claim, soften it ("check your version") or cut it; never leave a confident unverified specific.
2. **Flaky theory.** Textbook definitions nobody is asked in a real interview or uses on the job; answers that sound right but give no decision rule. Rewrite to: what you actually do, the trade-off, the failure you have seen.
3. **Missing practical.** Gaps a working engineer would expect in this topic: real commands, real config, real incident shapes, "what do you check first at 3am", cost and limit numbers, common mistakes, tooling names people actually use. Add chains for the most important gaps (up to 4 new chains per topic; replace the weakest chain rather than only growing the file).
4. **Broken code.** Code-bug steps whose bug is not the real bug, bugLines off, code-fill with several valid answers, snippets that would not run or compile.
5. **Human voice.** Answers should read like a senior person talking, not a spec. Fix robotic phrasing you touch; do not rewrite untouched content for style.

## Rules
- Edit only your assigned topic files in `src/content/topics/`. Do not touch schema, roadmap, tests or other files.
- Keep every existing contract: chain ids prefixed, step ids prefixed by chain id and unique, 5 step kinds present in the topic, an `open` in every chain, bridges on steps after the first, 3-5 steps per chain, bugLines 1-based, `___` count equals blanks. Match the surrounding idiom.
- Tier 8 rules in `tasks/content-brief-rl.md` still apply (sources, hedging, defensive red-teaming only).
- Surgical: fix what is wrong, do not churn what is fine.
- After editing, run `npm test` and fix failures you caused. Do not run the dev server or git commands; do not commit.
- Do not read all of a file in one go; files are 60-140 KB. Read in slices (offset/limit) and keep notes as you go.

## Report back (under 350 words)
- Counts: errors fixed, claims softened/cut, chains rewritten, chains added.
- The 5 most serious errors you found (topic, what was wrong, what is right).
- Gaps you saw but did not fill.
- Claims you could not verify.
