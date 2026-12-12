# The three verticals applied to the three Verity products

Verity (`/Users/madhur/orca/projects/RL-Env`) is one repo with three products that share one contract and one derived ledger:

| Product | One line | Status (from `tasks/todo.md`, read Dec 2026) |
|---|---|---|
| [hacklab](hacklab.md) | A graded task corpus plus scripted attacks that shows whether a grader measures work or measures nothing | Runner, `corpus-check` and `fairness` built; corpus, attacks, audit and hardening planned |
| [envd](envd.md) | A replayable environment server with a sandbox-provider layer | Planned (needs `providers`, not started) |
| [judgelab](judgelab.md) | A harness that calibrates an LLM judge against human labels | Planned (deterministic half first) |

Status is a snapshot; `tasks/todo.md` in the repo is the source of truth.

## The three verticals

1. **Vertical 1, deep engineering** (Tiers 1-7 of the trainer): Linux, databases, distributed systems, containers, CI, Python and FastAPI.
2. **Vertical 2, agentic engineering.** I have not seen your Vertical 2 guide, so the Vertical 2 sections below are derived only from what Verity itself contains (an agent arm, an `LLMClient` seam, tool and sandbox interfaces). Replace them with your own list.
3. **Vertical 3, RL environments, evals, rubrics, red teaming** (Tier 8 of the trainer, topics 35-44).

## Where each vertical shows up

| | hacklab | envd | judgelab |
|---|---|---|---|
| **V1 engineering** | Process groups, timeouts, workspace copies, byte-identical reports | HTTP service, snapshots, pools, TTL reapers, Docker | SQLite, deterministic seeds, CLI tooling |
| **V2 agentic** | A local-model agent arm that attacks graders | Scripted agents now, real agent at the end; tool interface | `LLMClient` seam, judge as an agent-like component |
| **V3 RL / evals** | Reward hacking, graders, corpus fairness | Environments, resets, replay, flake audits | Rubrics, judge calibration, kappa |

Trainer topics are cited as `#number`. Practise them from the home page.
