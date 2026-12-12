# envd: a replayable environment server

**What it is.** Four endpoints (`reset`, `step`, `verify`, `trajectory`) over a sandbox-provider interface, a 10-task corpus with 3 planted flakes, replay, a graded flake audit over five repeats, and a farm audit. Rollouts come from scripted reference and partial agents first, so everything is deterministic.

**Status.** Planned. It needs the `providers` module (interface, capabilities, local and Docker backends) first.

## Vertical 1: engineering
- This is the most infrastructure-heavy product: a service, a provider interface with an exact capability key set, a conformance suite run against every backend, a warm pool, snapshot and restore, a TTL reaper and a concurrency cap. Practise: #8 Kubernetes (pools, TTLs), #7 Containers, #2 Networking, #14 AWS, #13 Terraform.
- Capabilities must never overstate: `local` reports `kernel_isolation: false` and `egress_deny: "unenforced"`. Practise: #4 Distributed systems and #17 Application security.
- Idempotency and cleanup: `destroy` is idempotent, reapers handle orphaned sandboxes. Practise: #4.
- Observability of every rollout: trajectories as JSONL, replayable. Practise: #10 Observability.

## Vertical 2: agentic (derived from the SPEC, not from your V2 guide)
- A step API is the tool interface an agent drives. Scripted agents come first, so the loop is testable without a model, then a real agent is swapped in at the end.
- Sandbox, approval and isolation concerns are the same ones an agent platform has.

## Vertical 3: RL, evals
- Reset reliability, determinism and replay (score within 1e-4, check vector exact) are what make a reward trustworthy. Practise: #36, #40 Sandbox and rollout infrastructure, #41 Data model.
- Flake audits: a stable total with unstable parts (the planted `flaky-swap`) is the case that fools simple audits. Practise: #37, #39.
- Farm audit: how much reward can be farmed per task. Practise: #37.

## Questions this project lets you answer
1. "How would you run 1,000 rollouts reliably?" (limits, resets, warm pool, cap, reaper, trajectories)
2. "How do you know two backends agree?" (same tree hashes the same, same trajectory scores within tolerance)
3. "How do you find a flaky verifier?" (repeat runs, compare the check vector not only the total)

## The one trap
Claiming isolation you did not enforce. Report what each backend truly cannot do.
