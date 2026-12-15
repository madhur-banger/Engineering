# ChefPulse claims register (pasted by the user, 2026-12-14; generated in their repo by docs/tools/build_claims_register.py)

Status key: measured = produced by a script in the repo; derived = arithmetic on measured values; assumption = a choice the author made.
ALL accuracy and load numbers come from a SYNTHETIC evaluation with a SIMULATED LLM. They must always be labelled "synthetic / simulated" when spoken.

| ID | Claim | Value | Status | Source | Reproduce |
|---|---|---|---|---|---|
| A1 | In-tolerance share, baseline (v1.5) | 78.5% | measured, synthetic | results.local.json headline.v1.within_tolerance_pct | make eval |
| A2 | In-tolerance share, v3 | 99.1% | measured, synthetic | headline.v3.within_tolerance_pct | make eval |
| A3 | Gross-error rate, baseline to v3 | 5.7% to 0.0% | measured, synthetic | headline.*.gross_error_pct | make eval |
| A4 | Temperature MAE, baseline to v3 | 3.329 to 0.992 C | measured, synthetic | headline.*.mae_temp_c | make eval |
| A5 | Duration MAPE, baseline to v3 | 9.0% to 2.0% | measured, synthetic | headline.*.mape_duration_pct | make eval |
| A6 | Ablation: + rated history only | 91.4% | measured, synthetic | headline.v1+rated_history | make eval |
| A7 | Ablation: agent only (recent history) | 85.7% | measured, synthetic | headline.agent_only | make eval |
| A8 | Ablation: agent + rated history (no blend) | 98.2% | measured, synthetic | headline.agent_no_blend | make eval |
| A9 | Regressor alone (reference) | 99.1%, temp MAE 0.227 C | measured, synthetic; circular | headline.ml_only | make eval |
| A10 | Cold start (unseen recipe, no history): baseline, v3, regressor | 68.7%, 98.3%, 99.3% | measured, synthetic | cold_start.* | make eval |
| A11 | At 3x injected faults: baseline vs v3 in tolerance | 60.8% vs 99.2% | measured, synthetic | fault_sweep.3.0 | make eval |
| A12 | Eval cases / training sessions | 2000 / 4000 | setting | eval_cases, train_sessions | evalkit/run_eval.py args |
| L1 | Load-test speedup over three runs | 29.6x, 24.9x, 23.7x (mean 26.1x) | measured, simulated 150 ms LLM | results.loadtest*.json speedup_rps | make loadtest |
| L2 | Baseline p95 latency over three runs | 5.9-8.4 s | measured | v1.p95_ms | make loadtest |
| L3 | v3 p95 latency over three runs | 0.49-0.60 s | measured | v3.p95_ms | make loadtest |
| L4 | v3 model calls for 400 requests (baseline 400) | 72-77 | measured; traffic mix assumed | v3.llm_calls | make loadtest |
| L5 | v3 cache hit rate | 76%-77% | measured; Zipf mix assumed | v3.cache_hit_rate | make loadtest |
| L6 | Threading alone (no cache) req/s | 52.6-56.3 vs baseline 5.6-5.9 | measured | v3_no_cache.rps | make loadtest |
| Q1 | Tests collected | 59 | measured | pytest --collect-only | make test |
| Q2 | Line coverage of backend/app | 72.8% (1451/1993) | measured | coverage.json totals | make coverage |
| T1 | Little's law, baseline: 32 / throughput vs measured p50 | 5.42 s vs 5.40 s | derived check | L = lambda x W; run 1 | arithmetic on L1 |
| T2 | Expected LLM calls per request, 1 + p + p^2 with p = 0.21 | 1.254 vs measured 1.248-1.256 | derived check | headline.agent_*.llm_calls_per_100 | arithmetic on the fault profile |
| T3 | Baseline fallback rate, theory 9% vs measured | 9.9% | derived check | headline.v1.fallback_pct | timeout 3% + malformed 6% |
| T4 | Standard error of a 99.1% rate on 2,000 cases | 0.21 percentage points | derived | sqrt(p(1-p)/n) | arithmetic |

## Assumptions behind the numbers
- Injected LLM fault rates (malformed 6%, schema 5%, missing phase 3%, timeout 3%, nonsense 4%): backend/app/agent/providers/local_llm.py FaultProfile; assumption, not measured from a real model.
- Time scales with mass^0.67; temperature, fan and humidity adjustments: backend/app/agent/synthetic.py ideal_phases; assumption (heat-transfer rule of thumb), not measured.
- Careful/careless chef split 70/30 and rating thresholds: synthetic.py _cook; assumption.
- Tolerance thresholds (10 C, 15%, 1 fan step) and gross-error thresholds (30 C, 50%): backend/evalkit/pipelines.py score; definitions chosen by the author.
- Critic thresholds (25 C, 0.6x-1.6x): backend/app/agent/critic.py; judgement, not tuned.
- Traffic mix: Zipf over 6 batch sizes x 11 recipes; 150 ms simulated model: backend/evalkit/loadtest.py; assumption.
- Cost: 2,500 in + 400 out tokens at $0.003 per 1K: backend/evalkit/report.py; placeholder prices; call counts are measured.
- Prior blend weight 0.5: backend/app/core/config.py PRIOR_BLEND; hedge; inverse-variance weight on this data is about 0.99.

## Context given by the user
"This is another job I did at UnternehmerTUM for Marmon Holdings, their combi-oven business. We integrated AI into their platform. Add that in the Jobs section."
