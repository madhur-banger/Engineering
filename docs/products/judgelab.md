# judgelab: judge calibration against human labels

**What it is.** 30 tasks (10 factual-with-trap, 10 instruction-following, 10 short-reasoning), each with `task.md`, `rubric.md`, `reference.md`, `trap.md` and `task.yaml`. 90 answers, two human label passes at least 24 hours apart, metrics (kappa with a fixed-seed bootstrap interval, per-class precision and recall), probes and a drift gate. A rule-based judge and a `FakeClient` judge let the whole pipeline run with no model.

**Status.** Planned. Deterministic half first: `LLMClient` and `FakeClient`, metrics, corpus, label CLI.

## Vertical 1: engineering
- Clean seams: `LLMClient.complete(prompt, *, model, temperature, seed)`, a fake for tests, a real Ollama client last. Practise: #26 Low-level design (dependency injection), #6 API and backend design.
- Deterministic statistics: fixed bootstrap seed, reproducible numbers. Practise: #4 Distributed systems.
- A CLI for labelling and a drift gate that exits 1 on regression: a CI-friendly contract. Practise: #11 Release engineering and CI/CD.

## Vertical 2: agentic (derived from the SPEC, not from your V2 guide)
- The judge is an LLM call wrapped in a harness with sanity gates. Treat it like an agent component: test it with a fake, probe it, gate its drift.
- Independence: the judge model should differ from the model being scored.

## Vertical 3: RL, evals, rubrics
- Rubric writing, judge biases, calibration and agreement metrics are the core. Practise: #38 Rubrics and LLM judges.
- Report your intra-rater kappa first: you are the only labeller, and the README says so. Practise: #39 Benchmarks and evaluation methodology.
- Sanity gates: the judge must pass every reference answer and fail the empty string. Probes and a drift gate catch silent changes. Practise: #38.

## Questions this project lets you answer
1. "How do you know your judge is calibrated?" (kappa against your own labels, with an interval, plus per-class precision and recall)
2. "The judge disagrees with humans. What now?" (look at per-class errors, ambiguous criteria, traps; rewrite wording; re-measure)
3. "How do you stop a judge from drifting?" (fixed probes, a drift gate on a planted regression)

## The one trap
A kappa from a single labeller reads as stronger than it is. Say it is intra-rater and that there is one labeller.
