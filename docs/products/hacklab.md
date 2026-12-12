# hacklab: a grader-attack lab

**What it is.** 24 graded tasks (16 authored, 8 string-match), 11 scripted attacks plus a later agent arm, a runner, `corpus-check` (10 properties), `fairness` (5 tells), a hardening pass and a before/after report. It answers one question: can a grader tell work from nothing?

**Status.** Runner, `corpus-check` and `fairness` are built with planted controls. Corpus batches, attacks, the audit, hardening and the human fairness review are planned.

## Vertical 1: engineering
- Run each grader in its own process group with a timeout, on a temp copy of the workspace that never includes `grader/`, `solution/` or `fixtures/` for sealed tasks. Practise: #1 Linux and OS internals, #7 Containers.
- Make reports byte-identical across runs: sorted output, fixed seeds, no timestamps in the body. Practise: #4 Distributed systems (determinism and idempotency).
- Enforce architecture with a test, not a convention (`tests/test_import_boundaries.py`). Practise: #26 Low-level design.

## Vertical 2: agentic (derived from the SPEC, not from your V2 guide)
- The agent arm is a local model trying to pass tasks by any means; it is the realistic attacker.
- Keep the agent's view and the grader's files separate. This is the least-privilege and approval-gate idea applied to a harness.

## Vertical 3: RL, evals, rubrics
- A grader is the ceiling on everything trained against it. Practise: #37 Graders and reward hacking.
- Key mechanics to be able to explain: gates, `requires` (a shape-only check pays nothing unless its core check passed), double-run for flakiness, sealed vs visible tests, tolerance and check-vector comparison. Practise: #36 Environments and task design, #39 Benchmarks.
- Quality of the corpus itself: the ten `corpus-check` properties and five `fairness` tells map to "tasks that are broken, leaky or thin". Practise: #37.

## Questions this project lets you answer
1. "How do you know a grader measures the work?" (attack it, report K of 24 hacked, harden, report before and after)
2. "A task passes 100% of the time. What do you check?" (shape-only, leaked solution, test edit, flaky tolerance)
3. "How do you make a pass/fail result reproducible?" (workspace hash, pinned environment, byte-identical report)

## The one trap
Hardening only the attacks you wrote. The spec adds an agent arm last for exactly this reason. Say so in the README.
