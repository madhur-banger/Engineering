# Enrichment pass for the Interview topics

The user asked: "Make sure to include code snippets, some extra information, some pushback from the interviewer, and answers to those pushbacks as well."

The schema (`src/content/schema.ts`) now has two new optional fields on `open` steps, and `code` (already optional) is rendered under the answer:
- `extra`: string (40+ chars). Background worth knowing beyond the spoken answer: the mechanism, a correction, what a number does and does not prove, a related fact the interviewer may spring on you. Written for reading, not speaking.
- `pushbacks`: 1 to 3 entries `{ challenge, answer }`. `challenge` is the interviewer disagreeing or doubting in their own voice ("I don't buy that, 95% of what?", "That sounds like you just hid the problem", "Your own number says otherwise"). `answer` is how to respond in first-person spoken voice: hold the position with evidence, or concede the fair part and say what you would do. Never bluff; where the honest answer is "I don't know / not measured", say that and what you would do to find out. Mark real-memory dependencies with `[confirm: ...]` in `extra`/keyPoints, not in the spoken text.
- `code`: `{ lang, source, caption }`. Real code from the sources or the repos (read-only: `/Users/madhur/Desktop/astrix`, `/Users/madhur/orca/projects/RL-Env`, the ChefPulse deep dive, `tasks/*.md`), with `path:line` in the caption when it comes from a repo. Trim to the lines that matter. Verify any snippet you paste against its source; do not invent code. For Mercor use small, correct, illustrative snippets (a `np.int` fix, a constraints file, a Dockerfile fragment) captioned as illustrative.

## Required (gate: `src/content/interview.test.ts`, runs with `npx vitest run src/content/interview.test.ts`)
- At least 80% of chains have a pushback with an answer on at least one `open` step (aim for every chain; put pushbacks on the Level 2, 3 and 5 steps, where an interviewer actually pushes).
- At least one third of all `open` answers have `extra`.
- At least 12 `open` answers carry a `code` snippet (aim for 25+, spread across chains, concentrated where code is what the interviewer would ask about).
- Keep it honest and consistent with your existing file and the resume gaps in `tasks/interview-resume.md`. Synthetic/simulated labels still go in the same sentence as every spoken number.
- Edit only your own file `src/content/topics/<slug>.ts`. No git. Do not change ids. Keep every chain valid: `bridge` on steps 2+, 3 to 5 steps, `keyPoints` 2 to 7 entries.
- Finish with `npx tsc --noEmit` and `npx vitest run` green for your file. Report in under 120 words: counts of pushbacks, extras and code snippets, and anything you could not verify.
