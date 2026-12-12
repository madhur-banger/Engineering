# Addendum for Tier 8 (RL environments, evals, rubrics, graders, red teaming)

Read `tasks/content-brief.md` first; everything there applies, with these changes.

## Sources (main knowledge base)
1. The PDF "From a failing trace to a number you trust" (67 pages): /Users/madhur/orca/projects/Engineering/From_a_failing_trace_to_a_number_you_trust_retypeset-13852189.pdf
   Read it with the Read tool and the `pages` parameter (max 20 pages per call). Contents: Part 1 words p4-19, Part 2 landscape p20-21, Part 3 six-step workflow p22-32,
   Part 4 benchmark families p33-36, Part 5 rubrics/graders/judges p37-40, Part 6 infrastructure p41-43, Part 7 red teaming p44-46, Part 8 shared data model and build order p47-50,
   Part 9 open source p51-56, Part 10 builders p57-60, Part 11 three builds p61-64, Part 12 sources p65-67.
2. The text guide "RL Environments, Benchmarks, Evals, Rubrics and Red Teaming" (22 numbered topics): 
   /Users/madhur/Library/Application Support/orca/agent-session-attachments/126751b9-0fb2-4d67-bc3d-eb76e1587cdd/orca-paste-1797087935936-a0993505-d1e5-4251-b2b3-16eb7e61f138.txt
3. The internet, to verify or sharpen specific facts (benchmark numbers, tool behaviour, file formats). Use WebSearch/WebFetch if you have them, sparingly and only for facts you will actually use.
4. For topic 44 only: the author's repo at /Users/madhur/orca/projects/RL-Env (SPEC.md, tasks/plan.md, tasks/todo.md, docs/design-guide.md, src/). Treat it as a worked example, NOT the main source.

## Rules for this tier
- Numbers keep their source. Any figure from the PDF or guide is phrased as reported ("one paper reported...", "the guide cites... as of Dec 2026"); never present vendor claims, pay or funding figures as established fact. Prefer concepts and mechanisms over numbers.
- Do not invent benchmark scores, task counts, versions or file formats. If the PDF/guide gives a format (Harbor task layout, reward file path), use exactly that; otherwise hedge.
- The audience is an engineer interviewing for environment engineer / eval engineer / RL-data roles, and for backend/infra roles at AI labs. Questions are the ones such an interviewer would ask:
  "design a grader for X and how would you attack it", "this task has a 0% pass rate, what do you check", "the agent passes but the answer is wrong, why", "how would you run 1,000 rollouts reliably", "how do you know your judge is calibrated".
- Debugging flavour is required: at least 3 chains are "Debug: ..." (a failing trace, a suspicious 100% pass rate, a flaky verifier, a leaked solution, a judge that disagrees with humans). Show evidence as `text`/code snippets and ask for first move -> narrowing -> root cause -> fix/prevention.
- Code is valuable and welcome: Python graders/verifiers (pytest, state checkers, reward file writers), Dockerfile / task.toml / test.sh snippets (lang `yaml`/`bash`/`text` as fits; use `text` for TOML), JSONL trajectory rows, SQL for the ledger, bash harness scripts, rubric text with weights (lang `text`). code-bug `bugLines` 1-based, single line where possible.
- Include arithmetic questions where natural (pass@k, bootstrap confidence intervals in words, Cohen's kappa by hand on a 2x2 table, cost per rollout, expected successes in N rollouts). Show the working in `why`/`explanation` and be sure it is right.
- 12-14 chains, 3-4 steps each, mixed levels; formats ~40% open, 20% mcq, 10% oneword, 15% code-bug, 15% code-fill; all five kinds; every chain has an `open`.
- Keep reward hacking content defensive: describe categories of exploit and how to close them, never working attack payloads against real systems.
