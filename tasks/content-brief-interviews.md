# Brief: Vertical 4, interview prep on the user's own work (Jobs and Projects)

The user is a 2026 graduate software engineer who did an "AI Training & Evaluation Contractor" contract at Mercor (frontier AI lab project, 2025) and built the Verity RL-Env project. They want to be **genuinely ready** for interviews about it: every likely follow-up answered with the most plausible, technically correct answer, in a human first-person voice they can say out loud.

## Sources
1. `tasks/mercor-source.md`: the user's verbatim resume bullets, ten issues, drafted answers, two workflows, three scenarios. This is the canon for what they did. Do not contradict it.
2. The internet and official docs, to make every technical claim correct (NumPy release notes, Python "What's New", Cython 3 migration notes, pytest changelog, scikit-learn/SciPy changelogs, setuptools/distutils, Docker/BuildKit docs, Debian archive notes, conda docs, OpenBLAS/MKL docs). Use Context7 / WebSearch / WebFetch. Never cite a page you did not open.
3. Existing content to mine, not copy: `src/content/topics/{rubrics-judges,graders-reward-hacking,env-task-anatomy,benchmarks-evals,sandbox-infra}.ts` and the matching guides in `src/content/guides/`.

## Honesty rules (important: the user will say these words to a real interviewer)
- Specifics that come from `mercor-source.md` (5-10 libraries, 30-40% to 95%+, 3-4 models, the six rubric dimensions, the ten issues, the listed tools) may be used as stated.
- Everything else is *plausible detail the user must confirm*. Keep such detail generic where possible ("one library", "an older release of the same library"). When a concrete version or name adds real value (e.g. "NumPy 1.23 is the last release with `np.int`", which is a verifiable fact), use it only if you verified it. Never invent a repo name, a person, a company claim, a score, a percentage, or a duration. Do not put fake precision in the user's mouth.
- Mark answer text that depends on the user's real memory with the phrase `[confirm: ...]` in the *coaching* text (not inside the spoken answer), so the user knows what to swap for what really happened.
- Confidentiality: the user was under contract for a frontier lab project. Include coaching on what they can say (techniques, categories, generic results) and should not (lab name, proprietary prompts, task contents, model-specific scores unless public) and how to deflect gracefully.
- No overselling. If a follow-up exposes a gap in their story (e.g. "did you fix the code in any case?"), the plausible answer is honest and still strong.
- Correct their notes where they are technically wrong or incomplete (e.g. what exactly was deprecated/removed in which version, "ABC aliases" detail, pytest nose support timeline, Python/NumPy/SciPy compatibility matrices, `numpy.int` fix `np.int_`/`int`, Cython 3 semantics, MKL vs OpenBLAS threading and reproducibility, AVX under QEMU/Rosetta, Debian archive.debian.org for old releases, `PIP_CONSTRAINT`, `uv`/`pip-tools` for locks). State the correction plainly in the coaching text; keep the user's drafted answer when it is right.

## Voice
First person, plain, specific, concise: 20-45 seconds spoken per answer, then a deeper version for follow-ups. No buzzwords, no "leveraged", no "I orchestrated". Sound like a strong junior-to-mid engineer who is calm and exact. Opinions with reasons.

## Style of the questions
Interviewers escalate: opener, then follow-ups that probe why, how do you know, what if, what would you do differently, what did it cost, how would you scale it, how do you know you were right. Include skeptical ones ("isn't pinning just hiding the problem?", "95% of what?", "how do you know the other 5% weren't your fault?", "why does that matter for model evaluation?", "how do you prevent reward hacking in a coding eval?", "how would you automate this across 1,000 repos?").

## Addendum: the ChefPulse job (UnternehmerTUM x Marmon Holdings combi-oven business)
Source canon: the user's own generated deep-dive (6,486 lines, real code from their repo, Q1-Q37 plus Theory A-H, rapid fire, traps, behavioural): `/Users/madhur/Library/Application Support/orca/agent-session-attachments/7e9e8d45-7630-4d05-a988-65ec7e963fff/orca-paste-1797264879509-8fd67dbd-21b1-4599-928a-d297ef40d226.txt` (read it ALL with the Read tool in slices of about 1,500 lines using offset/limit; it is large) and `tasks/chefpulse-claims-register.md`. They are the canon for what the system does and what the numbers are.
- Every accuracy/load number is from a SYNTHETIC evaluation with a SIMULATED LLM. Whenever a number appears in a spoken answer it carries that label in the same sentence. Never present a synthetic number as production performance. The doc already says "never say them without that label"; enforce it.
- The user's real role, title, dates, team size and what the client actually saw in production are NOT in the sources. Do not invent them. Use `[confirm: ...]` in coaching text. Use "we" for team work and "I" only for things the doc states the author did.
- Confidentiality: client is a named industrial group; coach on what is safe to say (architecture, techniques, labelled synthetic results) versus client-internal data, recipes, customer names, and any real production figures.
- Where the doc cites general knowledge flagged "(approx.; check)" (e.g. YOLOv8n parameter count and mAP), verify it against Ultralytics docs or soften it.
- Keep the doc's honesty (it admits unused config, untested real-key paths, untuned thresholds): honest limits make the answers credible, keep them.
- Correct anything technically wrong in the doc, in the coaching text.
