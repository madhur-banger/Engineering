Deep Research Agent: Architecture, Request Flow and Interview Master Guide

How to use this guide: read Parts 1-3 once to hold the whole system in your head, skim Part 4 as
a map, study Part 5 (the snippets are the real code), then drill Part 7 (interview Q&A) out loud.
Part 6 is the numbers; Part 8 is the honest weak spots. If an interviewer finds a weakness
you already named, it counts for you. If you hide it, it counts against you.


Line references (file:line) are against branch feat/mock-benchmark-and-quality. Lines drift;
search for the function name if a number is off.


Honesty rule used throughout: every metric here is labelled simulated (real graph, fake
model and search calls, injected faults) or pending key (needs a live run). Never present a
simulated number as real agent quality, cost, or provider throughput.



Part 1. The 60-second pitch

"It's a durable, citation-checked research agent. A query goes through an input guardrail, a
planner that splits it into 3-5 subtasks, an optional human approval gate, parallel ReAct
researchers that search the web, and a critic that decides whether to loop. A synthesizer writes a
structured report and an output guardrail verifies that every cited URL was actually returned by a
researcher, otherwise it sends the report back for repair. It's a LangGraph state machine behind a
FastAPI service with checkpointed runs that survive crashes, auth, rate limiting, a
budget guard, OpenTelemetry traces and Prometheus metrics. I built an offline simulation
harness so I could measure its failure behaviour, and I found and fixed several weaknesses with
it: a citation gate that let one invented URL through, a budget cap that every adversarial run
overshot, and a PII scanner that flagged cited URLs."



Follow with whichever the interviewer reacts to: reliability, guardrails, evals, or scale.


Part 2. Architecture

2.1 Graph (what the agent does)

rejected
ok
abort
reject + feedback
approve / edit: Send x N
gaps AND under iteration capAND budget fits
sufficient OR iteration cap ORbudget
flags AND repairs left
clean OR repairs exhausted
query
input_guardscope + safety classifier(LLM)
END: refusal report
plannerstructured Plan: 3-5subtasks (LLM)
approvalinterrupt() if HITL on, firstpass only
END: aborted report
researcher x N in parallelReAct agent + web_search(LLM + tool)
criticAssessment: sufficient?gaps? (LLM)
synthesizerstructured CitedReport(LLM)
output_guardcitation verify + contentscan (no LLM)
END: report +guardrail_flags



2.2 Service (what runs around the graph)

 client ──HTTP──▶ FastAPI (api.py)
                   │ 1. require_api_key      (security.py)   Bearer, constant-time compare
                   │ 2. enforce_rate_limit   (security.py)   fixed window, memory or Redis
                   │ 3. ConcurrencyTracker   (security.py)   per-key in-flight cap
                   │ 4. registry.start()     (job_registry.py) in-memory or Redis
                   │ 5. executor.submit()    ThreadPoolExecutor(executor_max_workers)
                   ▼
              _run_graph() in a worker thread ──▶ graph.invoke(..., thread_id)
                   │                                   │
                   │                                   ├─▶ LLM providers (models.py, per-role model)
                   │                                   ├─▶ Tavily search  (tools/search.py + TTL cache)
                   │                                   └─▶ Checkpointer   (persistence.py: SQLite | Postgres)
                   ▼
          GET /research/{id} ◀── registry (live status) + checkpoint (durable result)

 Cross-cutting: JSON logs + OTel spans (observability.py) · Prometheus /metrics (metrics.py)


Docker Compose (docker-compose.yml) adds: Postgres 16, Redis 7, Jaeger 1.60, Prometheus 2.55.1,
Grafana 11.3.0 and the app.


2.3 Tech stack and why

Layer	Choice	Why it fits
Orchestration	LangGraph	Explicit state machine, reducers for parallel merge, Send fan-out, interrupt() + checkpointing give HITL and resume natively
Agents	langchain.agents.create_agent (ReAct)	Tool loop inside each researcher
Structured output	Pydantic + with_structured_output / ToolStrategy	Typed Plan, Assessment, CitedReport, Finding, so no free-text parsing
Models	init_chat_model("provider:model"), one model per role	Provider-agnostic; cheap models for cheap roles
Search	Tavily via langchain_tavily	Returns URLs + content so findings can carry a real source_url
API	FastAPI + ThreadPoolExecutor	202 + polling, background execution
Durability	SQLite (default) / Postgres checkpointer; Redis job registry	"Only the saver changes"
Observability	OpenTelemetry (OTLP) + JSON logs + Prometheus + Grafana	Trace tree per run, metrics, structured logs
Quality	pytest, LLM-as-judge evals, ruff, mypy, coverage, GitHub Actions	Gates in CI

Part 3. Request flow, step by step

Follow one POST /research {"query": "..."} end to end.


#	Step	What happens	Where
1	Validate	Pydantic: query 1-2000 chars, else 422 before any work is queued	api.py:61-66
2	Authenticate	If API_KEYS set, Authorization: Bearer <key> required, else 401. If unset, caller is "anonymous"	security.py:59-70
3	Rate limit	Fixed 1-minute window keyed by API key (or IP), else 429	security.py:101-110
4	Concurrency cap	try_acquire(api_key); over max_concurrent_runs_per_key returns 429	security.py:119-148, api.py:345
5	Register + enqueue	New thread_id (uuid4 hex), registry.start, executor.submit(_run_graph, ...); respond 202 immediately	api.py:353-364
6	Run in a worker thread	Root span invoke_agent, then graph.invoke(inputs, config) with thread_id	api.py:136-171
7	Input guard	Cheap classifier LLM: in scope + safe? If not, short-circuit to a refusal report (no spend)	nodes/guardrails.py:30-57
8	Planner	Structured Plan with subtasks; counts 1 LLM call	nodes/planner.py:7-29
9	Approval gate	If HITL on and first pass: interrupt(payload) pauses, state checkpointed, invoke returns __interrupt__; else pass-through	nodes/approval.py:34-60
10	Fan-out	route_to_researchers emits one Send("researcher", {...}) per subtask: N parallel branches	graph.py:20-25
11	Researchers	Each runs a ReAct agent with web_search, returns structured Findings (claim, source_url, source_title). Findings merge via the add reducer	nodes/researcher.py:19-67
12	Critic	Reads all findings: Assessment(sufficient, missing), bumps iterations	nodes/critic.py:9-18
13	Loop decision	route_after_critic: stop if sufficient, iteration cap, or budget would be busted; else back to planner with gaps	graph.py:40-65
14	Synthesizer	Structured CitedReport(summary, sections, citations); on repair, guard feedback is appended to the prompt	nodes/synthesizer.py:11-27
15	Output guard	verify_citations (exact URL match) + scan_content; fails go back to synthesizer up to max_output_repairs	nodes/guardrails.py:68-103
16	Finish	registry.finish, observe duration + llm_calls metrics, JSON log line, release concurrency slot (in finally)	api.py:172-205
17	Poll	GET /research/{id} merges live registry status with the durable checkpoint (report, flags, llm_calls)	api.py:222-255

Pause and resume (HITL): at step 9 the run ends with status interrupted and the proposed plan in
the response. POST /research/{id}/resume with {"action": "approve|edit|reject|abort"} re-invokes
with Command(resume=...) (api.py:377-432). LangGraph re-runs the approval node from the top;
this time interrupt() returns the decision.


Crash recovery: if the process dies mid-graph, the last superstep checkpoint is on disk. A fresh
process can invoke(None, config) on the same thread_id and continue. _read_status infers state
from the checkpoint when the registry has no record (api.py:233-241).


Part 4. Component map (where everything lives)

Component	Responsibility	File	Anchor
State schema + reducers	Shared graph state; how parallel results merge	src/research_agent/state.py	ResearchState :20
Graph wiring + routing	Nodes, edges, conditional routes	graph.py	build_graph :72, routes :16-70
Input guard	Scope/safety classifier	nodes/guardrails.py	input_guard_node :30
Planner	Query to subtasks (or gap-closing subtasks)	nodes/planner.py	planner_node :7
Approval gate	HITL pause/resume	nodes/approval.py	approval_node :34
Researcher	ReAct agent + search, structured findings	nodes/researcher.py	_agent :19, researcher_node :40
Critic	Sufficiency + gaps	nodes/critic.py	critic_node :9
Synthesizer	Cited report	nodes/synthesizer.py	synthesizer_node :11
Output guard	Citation + content gate, repair loop	nodes/guardrails.py	output_guard_node :68
Citation verification	Exact-match URL check	guardrails.py	verify_citations :94
Content scanner	PII, prompt leak, injection	guardrails.py	scan_content :172
Retry policy	Transient-error classification + backoff	guardrails.py	_is_transient :26, RETRY_POLICY :60
Budget counting	Counts real model calls per branch	guardrails.py	LLMCallCounter :69
Model factory	Provider-agnostic, per-role model	models.py	get_model :15
Search tool	Tavily + TTL cache	tools/search.py	web_search :61
Settings	Every knob, env-driven	config.py	Settings :7
Persistence	SQLite/Postgres checkpointer	persistence.py	sqlite_saver :72, postgres_saver :95, checkpoint_saver :125
Job registry	Run status (memory or Redis)	job_registry.py	:30, :62, build_job_registry :115
HTTP API	Endpoints, background jobs	api.py	create_api :259, _run_graph :136
Security	Auth, rate limit, concurrency	security.py	:59, :101, :119
Tracing + logs	OTel spans, JSON logs	observability.py	GenAITracingCallback :81
Metrics	Prometheus counters/histograms	metrics.py	:15-31
Evals	Judges, dataset, scanner cases	evals/	judges.py, dataset.json, guardrail_cases.py
Simulation harness	Fake models/search with fault injection	evals/simulation.py	simulated_models
Benchmarks	Throughput/latency; before-after suite	scripts/bench_agent.py, scripts/metrics_suite.py	
CI	Lint, mypy, coverage, evals, Docker	.github/workflows/ci.yml, evals.yml	

Part 5. Deep dives (with the real code)

5.1 State and reducers: how parallel branches merge safely

# state.py:20
class ResearchState(TypedDict, total=False):
    query: str
    subtasks: list[str]
    findings: Annotated[list[Finding], add]   # reducer: ACCUMULATE
    llm_calls: Annotated[int, add]            # budget accounting (summed across fan-out)
    iterations: int
    ...


When N researchers return at once, each returns {"findings": [...], "llm_calls": k}. Without a
reducer the last writer would win and N-1 branches' work would be lost. operator.add concatenates
lists and sums ints. Interview point: reducers are what make fan-out correct, and findings
accumulating across critic loops is why the synthesizer sees every pass.


5.2 Fan-out with Send (dynamic parallelism)

# graph.py:20
def route_to_researchers(state) -> list[Send]:
    return [Send("researcher", {"subtasks": [task], "findings": []})
            for task in state["subtasks"]]


The number of branches is decided at runtime by the planner. Each branch gets a private mini-state
(one subtask). route_after_approval (graph.py:27) can return a node name, END, or a list of
Sends; the edge declares all three in its path map (graph.py:94).


5.3 The researcher: ReAct with structured output you can ground

# nodes/researcher.py:19
return create_agent(get_model("researcher"), tools=[web_search],
                    response_format=ToolStrategy(_ResearchFindings))


Finding(claim, source_url, source_title) forces every claim to carry a URL. ToolStrategy is
deliberate: some OpenAI-compatible providers (Groq was confirmed) reject native JSON mode combined
with tools. The agent is built lazily and cached (@lru_cache) so importing the module needs no
API key, which is what lets CI run with no credentials.


Cost accounting: the inner tool loop makes an unknown number of model calls, so the node attaches a
callback counter and reports the real count.


# guardrails.py:69
class LLMCallCounter(BaseCallbackHandler):
    def on_llm_start(self, *a, **k): self.count += 1
    def on_chat_model_start(self, *a, **k): self.count += 1


5.4 Critic loop and the budget guard

# graph.py:40
def _next_pass_would_bust_budget(state) -> bool:
    spent = state.get("llm_calls", 0)
    average_pass_cost = spent / max(state.get("iterations", 0), 1)
    reserve = 1 + settings.max_output_repairs        # synthesis + repairs
    return spent + average_pass_cost + reserve > settings.max_llm_calls_per_run

# graph.py:52  (stop on ANY of: sufficient, iteration cap, budget)
if state.get("_sufficient") or state["iterations"] >= settings.max_research_iterations or budget_spent:
    return "synthesizer"
return "planner"


Three independent brakes: the critic's own judgement, max_research_iterations (default 2), and the
call budget (default 36). History: the first version only checked calls >= cap after a pass,
so adversarial runs overshot a 22-call cap by up to 16 calls (100% of runs). It now projects the
next pass from the average pass cost. Honest limit: one pass much costlier than average can still
overshoot.


5.5 Guardrails: three layers

Input (nodes/guardrails.py:30): a cheap classifier returns InputVerdict(allowed, reason).
Rejected queries produce a report-shaped refusal so callers always get the same output shape, and
the graph ends before any research spend.


Citation gate: existence of the source, not truth of the claim.


# guardrails.py:94
known = _known_source_urls(findings)                  # URLs researchers actually returned
unsupported = [u for u in citations if not u or u not in known]
coverage = (len(citations) - len(unsupported)) / len(citations)   # no citations => 0.0


Exact string match means a lookalike or a URL mentioned in prose does not pass. Threshold
min_citation_coverage is now 1.0 (was 0.8, which let 1 invented URL in 9 ship).


Repair loop (nodes/guardrails.py:68): on flags and repairs < max_output_repairs, return
_needs_repair, repair_notes; route_after_output_guard sends it back to the synthesizer. After
the repair budget is spent the report ships with guardrail_flags recorded, never silently.


Content scanner (guardrails.py:172): structured checks, not blind digit runs.


without_urls = _URL_RE.sub(" ", text)                 # cited URLs are full of digit runs
if _has_card_number(without_urls) ...                 # Luhn-validated
or _PHONE_RE.search(without_urls) ...                 # separated formats, or "+" international


It was rewritten after measuring: F1 0.71 with 19 false positives became 1.00 on the development
set and 0.615 to 0.727 on a held-out set (see Part 6).


5.6 Retry policy: retry the right things only

# guardrails.py:26
status = getattr(getattr(exc, "response", None), "status_code", None) or getattr(exc, "status_code", None)
if status in (429, 500, 502, 503, 504): return True
if isinstance(exc, (ConnectionError, TimeoutError)): return True
if status == 400 and isinstance(body, dict) and body.get("code") == "tool_use_failed": return True


Deterministic bugs (ValueError) are never retried. The one 4xx exception is Groq's
tool_use_failed (the model emitted one malformed character in a tool call), which a fresh
sample usually fixes. get_model sets max_retries=0 (models.py:15) so the client SDK does
not retry underneath the graph's policy: otherwise one 429 becomes up to 4x3=12 real HTTP attempts.
Retry logic lives in one place.


5.7 Human-in-the-loop: interrupt() semantics

# nodes/approval.py:47
decision = interrupt({"type": "plan_approval", "query": ..., "proposed_subtasks": ...})
action = (decision or {}).get("action", "approve")


Rules to know cold: (1) it needs a checkpointer; (2) on resume the node re-executes from the
top, so anything before interrupt() must be idempotent (this node does none); (3) the gate only
fires on the first plan (iterations == 0) so critic loops don't nag the human; (4) the payload
shows exactly what is being approved.


5.8 Durability: checkpointer + job registry are different things

The checkpointer is the source of truth for results (state after every superstep). It cannot
say whether a run is still executing or has crashed. The job registry answers that (running,
interrupted, completed, error). _read_status combines both (api.py:222). Swapping backends
is configuration: checkpoint_saver() picks SQLite or Postgres from CHECKPOINT_BACKEND;
build_job_registry() picks memory or Redis from REDIS_URL (job_registry.py:115); the rate
limiter also keys off REDIS_URL. Redis entries expire after 24 hours (job_registry.py:75).


SQLite caveat (from the api.py docstring): thread-safe within one process, not across processes.
More than one replica means Postgres + Redis.


5.9 API design: why 202 + polling

# api.py:335  POST /research
enforce_rate_limit("research", request)
if not request.app.state.concurrency.try_acquire(api_key): raise HTTPException(429, ...)
thread_id = uuid.uuid4().hex
request.app.state.registry.start(thread_id)
request.app.state.executor.submit(_run_graph, graph, registry, thread_id, {"query": req.query}, concurrency, api_key)
return ResearchAccepted(thread_id=thread_id, status="running")      # 202


A run is many LLM calls (tens of seconds); proxies time out long connections. finally: concurrency.release(api_key) (api.py:204) guarantees the slot is freed on success, pause, or failure.
Security headers are added in middleware; CORS is off unless origins are configured (api.py:297-315).
GET is auth-gated but not rate-limited because clients poll.


5.10 Observability: three signals, one thread_id

Traces: a root invoke_agent span per run (api.py:168), plus per-model-call and per-tool spans
from GenAITracingCallback (observability.py:81). It keys in-flight spans by LangChain run_id
because parallel branches run in different threads and OTel context is thread-local, so a
with-block span would not parent correctly. One callback instance per run, never shared.

Logs: one JSON line per event (run_started, run_completed, budget_cap_hit, input_guard_rejected,
output_guard_repair_requested), tagged with thread_id.

Metrics (metrics.py:15-31): research_runs_total{status}, run duration histogram, LLM calls per
run histogram, guardrail rejection and repair counters. The Grafana dashboard is provisioned in observability/.

5.11 Search cache

web_search memoizes on a normalized key (lowercased, whitespace-collapsed), TTL 900 s, max 512
entries, thread-safe, LRU eviction (tools/search.py:61). Misses are not serialized behind the lock:
two concurrent identical misses can both go upstream, costing one extra call but keeping the lock out of
the network round trip. Stats are exposed by search_cache_stats().


5.12 Evals

evals/judges.py has three scorers in [0,1]: faithfulness (LLM judge: are report claims supported by
findings), citation_accuracy (deterministic, free), coverage (LLM judge against key_points).
tests/test_evals.py fails CI below thresholds in config.py (faithfulness 0.7, citation accuracy 0.8,
coverage 0.5). evals.yml runs on PRs with EVAL_MAX_CASES=3 to keep cost down.
Pending: the dataset has 8 cases, which is too few for tight claims.


5.13 Simulation harness (your differentiator)

evals/simulation.py patches only the network layer: get_model(role).with_structured_output(schema)
returns schema-valid objects after a configurable sleep, the ReAct sub-agent is replaced by a stub that
makes 2-4 counted model calls plus real web_search invocations (against a fake Tavily), and faults are
injectable: error_rate (transient 429), crash_at_call (non-retryable crash), bogus_urls (invented citations),
reject_rate, replan_rate. Everything else (routing, reducers, guardrails, retry policy, checkpointer, API,
executor) is the real code. That is why failure-behaviour numbers are meaningful and quality numbers are not.


Part 6. Metrics: what, how measured, how to defend

Reproduce: uv run python scripts/metrics_suite.py --runs 1000 --out docs/metrics.json, plus
scripts/bench_agent.py --workers 4|32 --requests 200 --concurrency 64. Full table: docs/METRICS.md.


Metric	Before	After	Defend it like this
Runs shipping an invented citation	100%	0%	Constructed worst case: every first draft cites 1 URL no researcher returned. Measures the gate, not model hallucination rate. Cause: threshold 0.8 gave 8/9 = 89% coverage and passed
Success at 5/10/30% call failure	39.9/16.2/0.2%	99.6/97.7/37.9%	Assumes independent failures. ~20 calls/run, so 0.9^20 is about 12%, matching the no-retry number. At 30% retries still lose 62%: retries are not capacity
Searches per run	10.1	1.1 (-89%)	30-question Zipf repeat workload I chose. Unique traffic gets only within-run replan hits
Runs over the LLM-call cap (adversarial)	100% (up to +16)	0% (max 36/36)	1,000 seeded runs, critic never satisfied. Projection from average pass cost; real researcher loops vary more
Crash recovery	n/a	100% of 886 crashes resumed	In-process saver, not a true process kill; separate SQLite/Postgres restart tests cover that
Calls saved vs restart	0%	67.1% mean	Resume re-executed 32.9% of a full run's calls on average
Scanner F1, 84 dev cases	0.71 (19 FP)	1.00	Tuned against its own cases, so a development score
Scanner F1, 22 held-out	0.615	0.727 (precision 0.615 to 0.889)	The honest generalisation number; misses obfuscated emails, spaced SSNs, paraphrased injection
Throughput 4 to 32 workers	188 runs/min	1,199 (6.4x)	Simulated latency at 5% scale, 64 clients, 200 runs, 0 errors; 1198.7/188.1 = 6.37
p95 latency, same load	21.3 s	3.5 s	Mostly queue wait, not faster runs; real rate limits cap useful workers
Coverage / types / tests	86% / none / 83	92% / mypy clean / 117	CI floor 90; misses are Postgres/Redis paths CI covers with live services

Pending (needs API key): faithfulness, citation accuracy, coverage vs a single-shot baseline;
real cost and p95 per report; real throughput.


Numbers to memorize: 20 calls/run, 4 retry attempts, cap 36, iteration cap 2, 2000-char query cap,
0.9^20 ≈ 12%, 6.4x, 89%, 100% to 0%.


Part 7. Interview questions, with follow-ups and answers

Format: Q, short answer, then follow-ups. Answers are what a strong candidate says, in your voice.


A. Architecture and design choices

Q1. Walk me through your agent's architecture.
Use the Part 1 pitch, then draw the graph. Emphasize it is a state machine with conditional edges,
not a linear chain: guard, plan, fan out, critique, loop, synthesize, verify, repair.


Why a graph instead of one big ReAct agent? A single agent gives me no places to put deterministic
checks. The graph gives control points: a budget guard between loops, a human gate before the costly
fan-out, a verifier after synthesis. Each node is independently testable and gets the cheapest adequate model.

Where is the agent actually "autonomous"? In the researchers (open-ended ReAct tool loop) and in the critic's
decision to loop. Everything around them is bounded on purpose.

What is the failure mode of the plan-execute-critique pattern? The critic can be too lenient (ships thin
reports) or too strict (burns budget). That is why three independent stop conditions exist and why the critic's
quality is something to evaluate, not assume.

Q2. Why LangGraph? What would you use otherwise?
I needed durable state, dynamic fan-out, HITL pause/resume, and per-superstep checkpoints. LangGraph provides all four.


What does it cost you? Framework coupling and version drift (_pending_interrupt in api.py:208 is defensive
for exactly this reason), and debugging through its abstractions.

Alternatives? Temporal for durable workflows (stronger crash semantics, more infra), or a hand-rolled
loop plus Postgres (full control, you re-implement checkpoint/resume and interrupts).

Q3. Why different models per role?
Roles have different quality/cost curves: planner and synthesizer need reasoning and writing quality, critic,
researcher and guard are classification/extraction. Config is one env var per role (config.py, models.py:15).


How would you prove tiering is worth it? Run the eval set three ways (all-cheap, all-strong, tiered) and
compare faithfulness, cost per report and p95. Only a measured tradeoff counts.

Isn't a cheap judge biased? Yes; a judge from the same family prefers its own style. Use a different or
stronger model for judging, and calibrate the judge against human labels on a sample.

Q4. Why did you use structured output everywhere?
Free text forces parsing and hides errors. Typed Plan, Assessment, CitedReport, Finding fail loudly at the
boundary, and Finding.source_url makes grounding checkable.


Why ToolStrategy in the researcher? Native JSON mode plus tools is rejected by some providers; tool-call
based structured output is the portable option (researcher.py:19).

What if the model returns invalid structure? The node raises, the retry policy retries only transient
classes (plus Groq's tool_use_failed); persistent invalid output surfaces as a run error, not a silent bad report.

B. LangGraph mechanics

Q5. How does parallel fan-out stay correct?
Send creates N branches with private state; the add reducers on findings and llm_calls merge results.
Without a reducer, concurrent writes to the same key would be lost or error.


What if one branch fails? The node's retry policy re-runs just that node; if it exhausts retries the run errors.
There is no partial-success mode today. Improvement: catch per-branch failure, record it, let the critic see a gap.

Ordering guarantees? None across branches; I treat findings as a set. Dedup by URL is a possible improvement.

Q6. Explain interrupt(). What goes wrong with it?
It pauses the graph, persists state, and returns control with a payload; resuming with Command(resume=...) re-runs
the node from the top and interrupt() returns the decision.


Pitfall? Side effects before interrupt() run twice. My node does none before it.

What if the server restarts while paused? The checkpoint is durable; _read_status infers interrupted from a
checkpoint with pending nodes (api.py:233-241). Tests cover restart on SQLite and Postgres.

Why only the first plan? Re-approving every replan would make the human the bottleneck for a decision already made (approval.py:41).

Q7. What is a checkpoint and when is it written?
State snapshot after every superstep, keyed by thread_id. It gives resume-after-crash and HITL pause.


Cost? Write amplification per step and serialization of state (reports and findings). Mitigation: keep state small,
Postgres in production.

Does resume repeat work? It re-runs the failed node and any not-yet-checkpointed siblings; completed nodes are not
re-executed. Measured: resume re-executed 32.9% of a full run's calls on average (simulated crashes).

Is that exactly-once? No. Calls inside the failed node can repeat, so LLM calls are at-least-once. Tools with side effects need idempotency keys.

C. Reliability and guardrails

Q8. How do you stop hallucinated citations?
The researcher must emit a source_url that came from search; the output guard rejects any citation not in the set of
gathered URLs by exact match, and routes to repair.


Does that guarantee the claim is true? No. It proves the source exists in our evidence, not that it supports the
sentence. Claim-level support is faithfulness (LLM judge), which is probabilistic. Be explicit about the gap.

Why exact match, not fuzzy? Fuzzy matching lets lookalike URLs pass. Strictness is the point of the gate.

You changed the threshold; why? 0.8 allowed 8 of 9 citations to count as a pass, so one invented URL shipped.
Measured: 100% escape to 0% in the injected scenario. Cost: more repair loops when a model slips.

What if repairs are exhausted? Ship with guardrail_flags populated rather than fail closed. Defensible for research
UX; for regulated use I would fail closed.

Q9. Walk me through your retry strategy.
Node-level RetryPolicy with _is_transient: 429/5xx/connection/timeouts plus one special 400. Backoff 1s doubling.
Client-level retries disabled so layers do not multiply.


Why not retry all errors? Deterministic failures waste money and hide bugs.

Thundering herd? Fan-out retries in sync on a rate limit. Add jitter (LangGraph's policy supports it) and a global limiter.

Numbers? Under 10% injected call failure, success went from 16.2% to 97.7%. Under 30% it was only 37.9%, so retries
are no substitute for capacity or a fallback provider.

Q10. How do you control cost?
Layers: input guard before spend, query length cap, iteration cap, call budget with projection, cheap models for cheap roles,
search cache, per-key rate and concurrency limits, LLM_CALLS_PER_RUN histogram for visibility.


Why did your first budget check fail? It ran after a full pass. Pass cost is about 14 calls, so adversarial runs
overshot by up to 16. Now the next pass is projected from average cost.

Is it a hard limit? No. It is a projection, and the ReAct loop inside a researcher is not individually capped. A true hard
cap needs a per-node call budget or token accounting enforced in the callback.

Token vs call budgeting? Calls are a proxy. Tokens (and price per model) are the real unit; the callback can sum usage metadata.

Q11. Prompt injection: where are you exposed?
Web content flows from Tavily into the researcher's prompt, then findings flow into the critic and synthesizer. A page can say "ignore previous instructions."


What do you do about it? Layered mitigation: structured outputs limit what a hijacked step can emit; the citation gate prevents
invented sources; the output scanner flags override phrases and leaked prompts; no tool in the graph has side effects
(read-only search), so blast radius is low.

What is missing? Delimiting/untrusting retrieved text in prompts, an injection test set against the researcher, and a model-based
injection classifier. My scanner misses paraphrased injections (held-out recall 0.615).

If agents had write tools? Then least privilege, human approval for writes, and treating all retrieved text as untrusted data become mandatory.

Q12. Why does your scanner skip URLs?
Cited URLs are full of digit runs (arXiv IDs, timestamps) and were being flagged as phone/card numbers. Measured 19 false positives
before; the numeric checks now run on URL-stripped text and use structure (Luhn for cards, separated formats for phones).


How do you know it generalises? A held-out set written after tuning: F1 0.615 to 0.727, precision 0.615 to 0.889. The dev score of 1.00
is not evidence of generalisation.

Would you use regex in production for PII? For a first line, yes (cheap, deterministic). For compliance, a dedicated detector
(Presidio-style) plus review.

D. Scaling and systems

Q13. How does this scale? What breaks first?
First the thread pool: each run holds a worker through every LLM wait, so executor_max_workers caps concurrency.
Simulated: 188 runs/min at 4 workers vs 1,199 at 32. Next, provider rate limits, then SQLite's write lock.


Why threads, not async? The graph and clients here are synchronous; threads are the simplest correct option for I/O-bound work.
Cost: a worker per in-flight run. Alternative: async graph (ainvoke) or a queue (Celery/Arq/SQS) with separate worker processes.

How would you scale horizontally? Postgres checkpointer, Redis registry and rate limiter (all already switchable), a queue
between API and workers, and move ConcurrencyTracker to Redis (it is in-process today; its docstring says so).

How did you pick 32 workers? I did not. The sweep shows the executor is the bottleneck under simulation; the production number
must come from a live run against real provider limits.

Q14. Why 202 + polling rather than streaming?
Long runs and proxy timeouts. Polling is simple and stateless on the server.


Better UX? SSE or WebSocket streaming of node progress; LangGraph's stream modes make that easy. Polling stays as the fallback.

Duplicate POSTs on client retry? Today each creates a new run (no idempotency key). Fix: accept an Idempotency-Key, store key to thread_id.

Q15. Rate limiting design?
Fixed window per API key (else IP), memory by default or Redis via the limits library (security.py:92-110); separate per-key
concurrency cap; GET not limited.


Weakness of fixed window? Boundary bursts: up to 2x the limit across a window edge. Sliding window or token bucket fixes it.

Why both rate and concurrency limits? Rate stops fast bursts; concurrency stops many long-lived runs, which are the real cost.

Constant-time comparison? hmac.compare_digest to avoid timing leaks (security.py:56).

Q16. SQLite vs Postgres for checkpoints?
SQLite is fine for one process (thread-safe via a lock, check_same_thread=False) and for dev/tests. Multiple processes need Postgres.


Proof it swaps cleanly? persistence.checkpoint_saver() is the only place that knows; CI runs persistence tests against a real Postgres service.

E. Observability

Q17. How would you debug a bad report in production?
Find the thread_id in the JSON log, open the trace (root invoke_agent span, child model/tool spans), inspect the checkpoint state
(get_state), check guardrail_flags, re-run with the same inputs.


Why callback-keyed spans? Parallel researcher branches run in separate threads and OTel context is thread-local, so spans are
tracked by LangChain run_id and parented explicitly (observability.py:81).

What dashboards/alerts? Run error rate, p95 duration, LLM calls per run (cost proxy), guardrail repair rate (quality proxy),
budget-cap hits, 429 rate. Alert on error rate and repair-rate spikes.

What do you not have? Token and dollar metrics per run and quality-over-time from sampled production traffic.

F. Evaluation

Q18. How do you know the agent is good?
Honest answer: three layers. Deterministic gates (citation verification, scanner), LLM-as-judge evals (faithfulness, coverage) gating PRs,
and injected-fault tests for reliability. Live quality numbers are pending an API key.


Judge reliability? LLM judges have position/verbosity/self-preference bias. Calibrate against human labels on 30-50 cases, use a different model,
fix temperature at 0, report agreement.

Is 8 cases enough? No. Standard error is large; 25-50 cases minimum, with confidence intervals, and a held-out set not used for prompt tuning.

What is your baseline? A single-shot LLM call scored by the same judges; the agent has to beat it on faithfulness enough to justify its cost and latency.

Offline vs online evals? Offline for regression gating (CI), online sampling plus user feedback for drift.

Q19. Your simulated numbers: why should I believe them?
Because the graph, guardrails, retry policy, checkpointer and API are the real code; only network calls are fake, and every doc line labels what is
simulated. They show system behaviour under injected faults, not model quality.


Isn't the 100% to 0% citation result rigged? The scenario is constructed (every draft cites one invented URL) to test the gate; it proves the gate catches that class.
It does not estimate how often a real model hallucinates.

What would change your mind on a metric? The live run. I would publish whatever it says, including if throughput is rate-limit-bound far below 1,199.

What is the most misleading number? Throughput and the 89% search reduction, because they depend on simulated latency and a chosen workload. Both are caveated in docs/METRICS.md.

G. Agentic engineering concepts (general mastery)

Q20. ReAct vs plan-and-execute vs reflection.
ReAct interleaves reasoning and tool calls (my researchers). Plan-and-execute decomposes first, then executes (my planner to researchers).
Reflection critiques and revises (my critic loop and the output-guard repair). The project composes all three.


When is ReAct alone enough? Short tasks with few tools. It drifts on long tasks and has no global budget.

Failure modes of reflection? Sycophantic self-approval and loops that add cost without improving quality; hence iteration and budget caps.

Q21. Single agent vs multi-agent?
Use multiple when subtasks are independent (parallel speed), need different tools/models, or need adversarial checking. Cost: coordination overhead
and more tokens. Mine are narrow workers with a shared state, not free-form agent chat.


How do agents communicate here? Through typed shared state with reducers, not messages. Easier to test and checkpoint.

Q22. Tool design principles?
Small, typed, descriptive, idempotent, least privilege; return structured data with provenance. web_search is read-only and cached, with
URLs preserved so grounding is possible.


How do you prevent tool abuse? Validate arguments, cap iterations, per-run budget, allowlist domains for fetch tools, human approval for writes.

Q23. Memory?
Short-term is graph state per thread_id (checkpointed). Long-term (cross-run) memory is not implemented; options: vector store of past reports,
summaries, or a facts table. Be clear it is a gap, not a feature.


Q24. What is MCP and where would it fit?
Model Context Protocol standardises how agents discover and call tools and data sources. It would replace the hand-wired web_search with
MCP-served tools, with the same least-privilege and approval questions.


H. "What would you change?" and system design extension

Q25. If you had two more weeks, what would you do?


Live evals with 30+ cases and a baseline; 2) true per-run token/cost accounting with a hard cap; 3) queue + separate workers;

idempotency keys; 5) injection test suite and untrusted-content delimiting; 6) per-branch failure isolation; 7) streaming progress; 8) deploy target and image scanning in CI.

Q26. Design a v2 for 10,000 research requests/hour.
API tier (stateless) to queue (SQS/Redis streams) to autoscaled workers running the graph; Postgres checkpointer; Redis for registry/limits/cache;
shared search cache with longer TTL; provider routing with fallback and global token-bucket rate limiter; budget per tenant; async or batched calls;
dashboards on queue depth, p95, cost per report; canary evals on each prompt/model change.


Back-of-envelope? 10,000/h is about 2.8 runs/s. At ~30 s per real run that is ~83 concurrent runs; at 20 calls each, ~56 calls/s, which probably exceeds a single
key's rate limit, so you need multiple keys/providers and queueing with backpressure.

Q27. Tell me about a bug you found and how.
The budget cap: I wrote an adversarial soak test (critic never satisfied, iteration cap removed) and saw 100% of runs over the cap by up to 16 calls.
Root cause: the check ran after a full pass. Fix: project the next pass from average pass cost and reserve synthesis calls; verified 0 of 1,000 runs over.
Also the citation gate (8/9 passes at 0.8) and the scanner false positives. Pattern: write the adversarial test first, then change the code.


Q28. What is the weakest part of the project?
Say it before they do: no live quality numbers yet, 8 eval cases, in-process concurrency tracker, no idempotency, prompt-injection exposure through retrieved text,
and a projected (not hard) budget cap. Then say how you would close each.


Part 8. Honest limitations (know these before the interviewer does)

No live eval results yet; dataset is 8 cases; no single-shot baseline measured.

Simulated numbers measure system behaviour, not model quality, cost, or real throughput.

ConcurrencyTracker is in-process, so it is wrong across replicas (security.py:119 docstring says so).

Fixed-window rate limiter allows 2x bursts at window edges.

No idempotency key on POST /research; client retries create duplicate runs.

Budget cap is a projection, and the ReAct loop inside one researcher is not individually bounded.

Citation verification proves a URL was gathered, not that it supports the claim.

Scanner misses obfuscated emails, spaced SSNs, paraphrased injections (held-out recall 0.615).

No per-branch failure isolation; one researcher failing after retries fails the run.

SQLite checkpointer is single-process; production needs Postgres + Redis.

Search results go into prompts undelimited (prompt-injection exposure).

New CI jobs (Docker build, benchmark smoke, coverage floor) have not run on GitHub yet.

Part 9. Cheat sheet

Buzzwords, used correctly: stateful agent graph, dynamic fan-out (Send), reducers, ReAct, plan-and-execute,
critic/reflection loop, human-in-the-loop (interrupt), durable execution, checkpointing, resumability, structured output,
guardrails (input/output), citation verification, LLM-as-judge, regression gating in CI, retry with exponential backoff, idempotency,
backpressure, rate limiting, concurrency cap, OpenTelemetry GenAI spans, Prometheus/Grafana, fault injection, deterministic simulation.


Commands:


uv run pytest -m "not eval" --cov=research_agent --cov-fail-under=90   # offline suite
uv run mypy src && uv run ruff check .
uv run python scripts/metrics_suite.py --runs 1000 --out docs/metrics.json
uv run python scripts/bench_agent.py --workers 32 --requests 200 --concurrency 64
uv run python scripts/bench_agent.py --live --requests 5 --workers 4    # after you have keys
uv run pytest -m eval                                                    # live evals


Drills (do these out loud):


Draw the graph from memory in under 60 seconds and label every stop condition.

Explain why findings needs a reducer using a two-researcher example.

State each metric's caveat without looking.

Answer "what is your weakest part?" in 30 seconds.

Trace a crash at the synthesizer: what is in the checkpoint, what re-runs, what do the metrics say.