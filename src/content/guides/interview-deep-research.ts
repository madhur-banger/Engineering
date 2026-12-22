import type { Guide } from '../guide-schema'

type Block = Guide['sections'][number]['blocks'][number]
type Tone = 'example' | 'practice' | 'warning' | 'note'
type Lang = 'python' | 'bash' | 'yaml' | 'dockerfile' | 'text' | 'toml' | 'json'

const p = (text: string): Block => ({ type: 'p', text })
const list = (items: string[], ordered = false): Block => ({ type: 'list', ordered, items })
const code = (lang: Lang, caption: string, source: string): Block => ({ type: 'code', lang, caption, source: source.replace(/^\n/, '').replace(/\n$/, '') })
const callout = (tone: Tone, title: string, text: string): Block => ({ type: 'callout', tone, title, text })
const table = (caption: string, head: string[], rows: string[][]): Block => ({ type: 'table', caption, head, rows })
const terms = (items: [string, string][]): Block => ({ type: 'terms', items: items.map(([term, meaning]) => ({ term, meaning })) })

export const guide: Guide = {
  slug: 'interview-deep-research',
  intro:
    "This is the whole architecture of your Deep Research Agent, read once, end to end: a LangGraph state machine (input guard, planner, optional human approval, parallel ReAct researchers, critic loop, synthesizer, output guard) behind a FastAPI service with durable checkpoints, retries, a budget cap, auth, rate limits, tracing and metrics. It is organised architecture-first: system map, technology inventory, file map, six flows with real code, trade-offs, failure modes, honest gaps, then how to say it. Every benchmark number in this repo comes from a simulation with fake model and search calls, and this page labels each one as simulated and shows exactly how it is computed. Facts were read from the repository at commit 8947945 and checked by running the test suite, mypy and parts of the metrics suite.",
  readingMinutes: 80,
  sections: [
    {
      id: 'spoken-overview',
      title: '1. The 60-second and 3-minute overview, in words you can say',
      blocks: [
        p("These are scripts to adapt, not to memorise. They contain only what the repository shows. Measurements marked 're-run' were done while preparing this page, not by you; re-run them yourself before you claim them in the first person. The two things only you know (authorship split, whether you ran it against a live model) are in the Confirm note at the end of this section, never inside the script."),
        callout('example', 'The 60-second version', "I built a durable, citation-checked research agent. A query goes through an input guardrail, then a planner that splits it into three to five subtasks, then optionally a human approval gate. Parallel researcher agents search the web, a critic decides whether the findings are enough, and a synthesizer writes a structured report. An output guardrail then checks that every cited URL was really returned by a researcher, and sends the report back for repair if not. It is a LangGraph state machine behind a FastAPI service. Runs are checkpointed to SQLite or Postgres, so they survive crashes and can pause for a human. To test failure behaviour offline I built a simulation harness that fakes the model and search calls and runs the real graph against injected failures. Those numbers are simulated, and I say so whenever I quote them."),
        callout('example', 'The 3-minute version, in five beats', "One, the shape: a graph with seven nodes. Input guard, planner, approval, researcher, critic, synthesizer, output guard. State is a typed dictionary, and two fields use reducers so parallel branches add to them instead of overwriting. Two, the fan-out: the planner writes subtasks, and a conditional edge returns one Send per subtask, so N researcher branches run in parallel, each a small tool-using ReAct agent with a web search tool. Three, the loops: the critic can send the graph back to the planner with the gaps it found, bounded by an iteration cap of two and by a budget guard that projects the cost of the next pass. The output guard can send the report back to the synthesizer once. Four, durability: a checkpointer saves state after every step under a thread id, so a crashed run resumes where it stopped, and the approval node uses interrupt to pause for a human, even across a process restart. Five, how I know it works: 117 offline tests at 92 percent coverage, mypy clean, plus a simulation harness that injects failures. Under 10 percent injected call failures, simulated run success went from about 16 percent to about 98 percent with the retry policy, and every one of 886 simulated crashes resumed to a finished report, redoing about a third of the calls. None of that is real answer quality, and the live evals have not been run."),
        callout('note', 'Confirm: two things only you know', "Confirm: (1) who wrote what. The git history has 76 commits and 17 carry a Claude Co-Authored-By trailer, from the simulation harness (December 2026) onward, including all the guide expansions. The earlier 59 commits have no trailer; say in your own words how you worked with an AI assistant on them. (2) Whether you ever ran the agent against a live model and search key. The repository's own docs say live evals and the live benchmark are pending an API key. A local untracked .env selected Google Gemini model specs, which suggests some live use, but nothing in the repo records results."),
        callout('practice', 'The sentence to lead with', "Say: 'Every state change in the graph is checkpointed, so a run is a resumable record rather than a process.' It is true of the code, it sets up retries, human approval, crash recovery and the API in one idea, and it invites the follow-up you want, which is the simulated crash-recovery experiment."),
      ],
    },
    {
      id: 'system-map',
      title: '2. System map: components and request flow',
      blocks: [
        table('Every runtime component and what it does', ['Component', 'What it does', 'Where'], [
          ['FastAPI app', 'Five endpoints: start a run (202), poll status, resume after human decision, health, Prometheus metrics. Start-then-poll, no streaming.', 'src/research_agent/api.py'],
          ['Thread pool', 'Runs graph.invoke in the background. Its size, not the rate limit, is the server concurrency ceiling (default 4).', 'api.py (ThreadPoolExecutor), config.py executor_max_workers'],
          ['Job registry', 'Tracks whether a run is running, interrupted, completed or errored from this server point of view. In-memory dict or Redis.', 'job_registry.py'],
          ['Security layer', 'Bearer API key (constant-time compare), fixed-window rate limit, per-caller concurrency cap, security headers, optional CORS.', 'security.py, api.py middleware'],
          ['LangGraph graph', 'The state machine: seven nodes, conditional edges, Send fan-out, retry policy per LLM node.', 'graph.py, nodes/*.py'],
          ['Checkpointer', 'Saves state after every superstep keyed by thread_id. SQLite file by default, Postgres in production.', 'persistence.py'],
          ['Model factory', 'One function maps a logical role (planner, researcher, synthesizer, critic, judge) to a provider-agnostic chat model.', 'models.py'],
          ['Search tool', 'Tavily search wrapped in an in-process TTL cache with an LRU size bound.', 'tools/search.py'],
          ['Guardrail helpers', 'Retry predicate, LLM call counter, citation verification, content scanner (pure functions, no graph import).', 'guardrails.py'],
          ['Observability', 'JSON logs, OpenTelemetry spans from a LangChain callback, Prometheus metrics, optional LangSmith.', 'observability.py, metrics.py'],
          ['Simulation harness', 'Replaces only the model and search network calls so the real graph and API run with no key.', 'evals/simulation.py'],
          ['Eval and metrics scripts', 'Judges, labelled scanner cases, the before/after metrics suite, the load benchmark.', 'evals/, scripts/'],
          ['Deploy stack', 'Dockerfile for the app, compose file with Postgres, Redis, Jaeger, Prometheus, Grafana.', 'Dockerfile, docker-compose.yml, observability/'],
        ]),
        code('text', 'Request and data flow. Control flow of the graph is in the middle; the service layer wraps it.', `
client
  | POST /research {query}                 (auth -> rate limit -> concurrency slot)
  v
FastAPI --202 {thread_id}--> client        client then polls GET /research/{thread_id}
  | submit to ThreadPoolExecutor
  v
graph.invoke({"query"}, thread_id)  <----> Checkpointer (SQLite | Postgres), one save per superstep
  |
  v
input_guard --rejected--> END (refusal report)
  | ok
  v
planner <-----------------------------------------------+
  |                                                       |
  v                                                       | gaps (critic says insufficient,
approval --abort--> END                                   |  under iteration cap and budget)
  |  reject (feedback) --> planner                        |
  | approve / edit                                        |
  v                                                       |
Send x N  ==> researcher(1) | researcher(2) | ... (parallel ReAct agents + web_search)
  |  findings and llm_calls are SUMMED by reducers        |
  v                                                       |
critic ---------------------------------------------------+
  | sufficient, or iterations >= 2, or budget projection
  v
synthesizer (CitedReport) <--- repair notes ---+
  v                                            |
output_guard: verify_citations + scan_content -+   (one repair, then ship with flags)
  v
END  --> report is read back from the checkpoint by GET /research/{thread_id}
`),
        p("Two properties of this picture matter in an interview. First, the HTTP layer never holds the graph result in memory: the worker thread writes into the checkpointer, and GET reads the report back from there. Second, every loop in the graph has a numeric bound (iteration cap, call budget, repair count), so no input can make it run forever."),
        terms([
          ['Superstep', "One round of LangGraph execution: all nodes that are ready run (in parallel if several), their writes are merged by reducers, and a checkpoint is saved. Fan-out branches share one superstep."],
          ['Checkpointer', "A storage backend LangGraph writes state to after each superstep, keyed by thread_id. It is what makes pause, resume and crash recovery possible."],
          ['Reducer', "A function that says how to merge a node's write into an existing state key. Without one, the new value replaces the old. With operator.add, lists concatenate and integers sum."],
          ['Send', "A LangGraph object that targets a node with its own private input. Returning a list of Sends from a conditional edge creates parallel branches."],
          ['ReAct', "A pattern where a model alternates between reasoning and calling tools until it can answer. Here each researcher branch is one such tool-using agent."],
          ['Thread id', "The name of one run in the checkpointer. Reusing it resumes that run; a new one starts fresh."],
        ]),
      ],
    },
    {
      id: 'technology-inventory',
      title: '3. Technology inventory',
      blocks: [
        p("Versions are the locked versions in uv.lock (pyproject.toml pins only minimums, and some libraries have no minimum at all). Where the 'why' is the author's stated reason (code comment or README design decision), it is plain; where I inferred it from the code, it is marked (inferred). Alternatives are what a reasonable engineer would have weighed, not necessarily what you considered."),
        table('Core runtime and agent stack', ['Technology', 'Version', 'Role', 'Why chosen', 'Alternative'], [
          ['Python', '3.12 (.python-version); requires >=3.11', 'Language', 'LangGraph and FastAPI ecosystem; mypy configured for 3.12', 'Node/TypeScript LangGraph'],
          ['LangGraph', '1.2.4', 'State machine, Send fan-out, interrupt, checkpointing, RetryPolicy', 'Durable execution and human-in-the-loop are built in; README design decision 1 to 3', 'Hand-written loop plus own persistence; Temporal; LlamaIndex workflows (inferred)'],
          ['langchain / langchain-core', '1.3.4 / 1.6.3', 'create_agent (researcher), init_chat_model, callbacks, tool decorator', 'Provider-agnostic model factory', 'Calling provider SDKs directly'],
          ['langchain-openai, -groq, -google-genai', '1.2.2, 1.1.3, 4.4.0', 'Provider adapters behind init_chat_model', 'Default model specs are OpenAI (gpt-4o planner and synthesizer, gpt-4o-mini researcher, critic, judge); Groq and Gemini are swappable by env var', 'A single provider'],
          ['Tavily via langchain-tavily', '0.2.18', 'Web search tool (max_results=4)', 'Returns url and title per result, so a finding can carry a real source_url', 'Serper, Brave, Bing APIs (inferred)'],
          ['Pydantic', '2.13.4', 'Structured output schemas (Plan, Assessment, CitedReport, InputVerdict, Finding), API models', 'Schemas double as LLM output contracts and validation', 'Plain dataclasses plus JSON parsing'],
          ['pydantic-settings, python-dotenv', '2.14.1, 1.2.2', 'Typed config from env and .env (config.py)', 'Every guardrail and backend is an env switch, off by default for dev and CI', 'Hard-coded constants'],
        ]),
        table('Service, persistence and security', ['Technology', 'Version', 'Role', 'Why chosen', 'Alternative'], [
          ['FastAPI / Starlette / uvicorn', '0.136.3 / 1.2.1 / 0.49.0', 'HTTP API, dependency injection, lifespan, TestClient', 'Small surface, typed request models, easy test client', 'Flask, Django REST, a task queue front end'],
          ['SQLite via langgraph-checkpoint-sqlite', '3.1.0', 'Default checkpointer, single file checkpoints.db', 'Zero setup; comment says threads serialize writes behind a lock', 'In-memory saver (loses durability)'],
          ['Postgres via langgraph-checkpoint-postgres', '3.1.2 (psycopg 3.3.5, psycopg-pool 3.3.1)', 'Production checkpointer, optional extra', 'Multi-process safe; only the saver changes (persistence.py)', 'SQLite everywhere; Redis checkpointer (inferred)'],
          ['Redis (client 8.1.0; server redis:7-alpine in compose)', 'see left', 'Shared rate-limit counters and the job registry across replicas', 'In-process counters multiply the limit under several workers (config.py comment)', 'Postgres for status; sticky sessions'],
          ['limits', '5.8.0', 'Fixed-window rate limiter on memory:// or Redis', 'Called explicitly in route body, not a decorator, so the app factory can be rebuilt per test (security.py docstring)', 'slowapi, nginx-level limiting'],
          ['hmac.compare_digest (stdlib)', 'n/a', 'Constant-time API key comparison', 'Avoids timing leaks on key prefixes', 'Plain ==, a hashed-key table'],
        ]),
        table('Observability, quality and delivery', ['Technology', 'Version', 'Role', 'Why chosen', 'Alternative'], [
          ['OpenTelemetry API, SDK, OTLP HTTP exporter', '1.44.0', 'Spans for every LLM and tool call with GenAI attribute names', 'Vendor-neutral; no account needed to view traces', 'LangSmith only (still optional via env)'],
          ['prometheus-client', '0.26.0', 'Five metrics on GET /metrics', 'Standard scrape format', 'StatsD, OTel metrics'],
          ['Jaeger / Prometheus / Grafana', '1.60 / v2.55.1 / 11.3.0 (compose image tags)', 'Local trace UI, scraper, provisioned dashboard', 'One-command local stack', 'Hosted Grafana Cloud, Honeycomb'],
          ['pytest, pytest-cov', '9.0.3, 7.1.0', 'Offline suite, coverage floor 90 in CI', 'Markers separate eval, postgres, redis tests', 'unittest'],
          ['mypy', '2.4.1', 'Type check of src, run in CI', 'Catches state-shape drift (PLAN.md found report typed str while nodes pass dicts)', 'pyright'],
          ['ruff', '0.15.16', 'Lint, line length 100, target py311', 'One fast tool', 'flake8 plus black'],
          ['uv', '0.11.19 in the Dockerfile', 'Dependency resolution, lockfile, frozen installs', 'Reproducible build; --frozen fails if the lock drifts', 'pip-tools, poetry'],
          ['Docker python:3.12-slim, GitHub Actions', 'actions/checkout@v4, astral-sh/setup-uv@v5', 'Image and CI', 'See section 13: neither has run on GitHub', 'Other CI'],
          ['LangSmith (optional)', 'env only', 'Vendor tracing with LANGSMITH_TRACING', 'Free tier mentioned in .env.example', 'OTel only'],
        ]),
        callout('note', 'Confirm: which providers you actually ran', "Confirm: the defaults in config.py are OpenAI, the CI eval workflow only injects OPENAI_API_KEY and TAVILY_API_KEY, and the model factory comments mention Groq failures seen in practice with real load. Decide which providers you can truthfully say you ran live, and in which month."),
      ],
    },
    {
      id: 'file-map',
      title: '4. File map: which file does what',
      blocks: [
        p("Paths are relative to the repository root; line ranges are from commit 8947945 and each range was checked against the file. Lines drift, so search by function name if a range is off."),
        table('Graph and nodes (src/research_agent/)', ['Path', 'Responsibility', 'Key symbols'], [
          ['state.py', 'The state schema and reducers; Finding model; one findings formatter shared by synthesizer, critic and judges', 'ResearchState (20-39), Finding, format_findings'],
          ['graph.py', 'Builds and compiles the graph; all routing functions; a CLI demo with an interactive approval loop', 'build_graph (72-99), route_after_input_guard, route_to_researchers (20-25), route_after_approval (27-38), _next_pass_would_bust_budget (40-50), route_after_critic (52-66), route_after_output_guard'],
          ['nodes/guardrails.py', 'Both ends of the shell: input classifier and output citation and content gate', 'input_guard_node (30-56), output_guard_node (68-103), InputVerdict'],
          ['nodes/planner.py', 'Turns the query into 3-5 subtasks; takes human feedback or critic gaps as a different prompt', 'planner_node, Plan'],
          ['nodes/approval.py', 'Human-in-the-loop gate using interrupt()', 'approval_node (34-90)'],
          ['nodes/researcher.py', 'One ReAct agent per subtask with web_search; findings via structured output; counts its own LLM calls', '_agent (18-37), researcher_node (40-67)'],
          ['nodes/critic.py', 'Decides if findings are sufficient; writes gaps and bumps iterations', 'critic_node, Assessment'],
          ['nodes/synthesizer.py', 'Writes the CitedReport; appends repair notes on a second try', 'synthesizer_node, CitedReport'],
          ['guardrails.py', 'Pure helpers: retry predicate and policy, call counter, citation verification, content scanner', '_is_transient (26-55), RETRY_POLICY (60-65), LLMCallCounter (69-85), verify_citations (94-111), scan_content (172-198)'],
          ['models.py', 'Role to chat model, cached; max_retries=0 so retries live in one place', 'get_model'],
          ['tools/search.py', 'Tavily wrapper with TTL and LRU cache and hit/miss stats', 'web_search (60-76), _cached, _store'],
          ['persistence.py', 'Checkpointer selection: SQLite or Postgres from one setting', 'sqlite_saver, postgres_saver, checkpoint_saver (124-138)'],
          ['config.py', 'Every knob, with the reason in comments; module-level settings singleton', 'Settings (7-132)'],
        ]),
        table('Service layer (src/research_agent/)', ['Path', 'Responsibility', 'Key symbols'], [
          ['api.py', 'FastAPI app factory, request and response models, background job runner, status assembly', 'create_api (259-434), _run_graph (136-205), _read_status (222-255), _run_config'],
          ['job_registry.py', 'Run status from this server view; memory or Redis; chosen by REDIS_URL', 'InMemoryJobRegistry, RedisJobRegistry, build_job_registry'],
          ['security.py', 'API key dependency, rate limit, concurrency tracker', 'require_api_key (59-70), enforce_rate_limit (101-110), ConcurrencyTracker (119-148)'],
          ['observability.py', 'Tracer provider, GenAI tracing callback, JSON log formatter', 'get_tracer, GenAITracingCallback, configure_json_logging'],
          ['metrics.py', 'Prometheus counters and histograms', 'RUNS_TOTAL, RUN_DURATION_SECONDS, LLM_CALLS_PER_RUN, GUARDRAIL_*'],
        ]),
        table('Evals, scripts, tests, deploy', ['Path', 'Responsibility', 'Key symbols'], [
          ['evals/simulation.py', 'Fake model, fake researcher agent and fake search with fault injection and a meter', 'simulated_models, SimulationConfig, Meter, SimulatedCrash'],
          ['evals/judges.py', 'Faithfulness and coverage by LLM judge; citation accuracy programmatic', 'faithfulness, coverage, citation_accuracy'],
          ['evals/guardrail_cases.py, guardrail_eval.py, baselines.py', 'Labelled scanner cases (development and held-out), scorer, frozen legacy scanner', 'CASES, HELDOUT_CASES, evaluate, legacy_scan_content'],
          ['evals/dataset.json', '10 live-eval cases with query and key_points', 'n/a'],
          ['conftest.py, tests/test_evals.py', 'Live eval fixture (skips without OPENAI_API_KEY) and three threshold gates', 'eval_results'],
          ['scripts/metrics_suite.py', 'Reproduces every before/after number into docs/metrics.json', 'citation_gate, fault_injection, search_cache, budget_soak, crash_recovery, content_scanner'],
          ['scripts/bench_agent.py, load_test.py', 'Throughput and latency benchmark through the real API; load test of the executor', 'run'],
          ['tests/ (17 files)', '124 collected without evals: 117 pass offline, 7 skipped (5 Redis, 2 Postgres)', 'see section 13'],
          ['Dockerfile, docker-compose.yml, .dockerignore', 'Image on python:3.12-slim, five-service stack', 'n/a'],
          ['.github/workflows/ci.yml, evals.yml', 'Test, docker-build and backend jobs; PR eval gate', 'n/a'],
          ['observability/', 'Prometheus scrape config, Grafana datasource and dashboard provisioning', 'n/a'],
          ['docs/METRICS.md, metrics.json, RUNBOOK.md; PLAN.md; SECURITY.md', 'Metric table with caveats, raw output, ops notes, plan, security policy', 'n/a'],
        ]),
      ],
    },
    {
      id: 'flow-state-machine',
      title: '5. Flow one: the state machine, schema and reducers',
      blocks: [
        p("State is a TypedDict with total=False, so every key is optional and nodes return partial dictionaries. The two Annotated fields are the only ones with reducers. Everything else is last-write-wins, which is why a node must not assume it can append to subtasks or report."),
        code('python', 'src/research_agent/state.py:6-39, condensed (comments trimmed, format_findings omitted)', `
class Finding(BaseModel):
    claim: str
    source_url: str
    source_title: str

class ResearchState(TypedDict, total=False):
    query: str
    subtasks: list[str]                       # written by planner
    findings: Annotated[list[Finding], add]   # reducer: ACCUMULATE
    report: dict                              # {summary, sections, citations}
    iterations: int                           # bumped each critic pass
    gaps: list[str]                           # critic's notes for the next round

    rejected: bool                            # input guard verdict
    rejection_reason: str
    llm_calls: Annotated[int, add]            # budget accounting, summed across fan-out
    repairs: int                              # output-guard repair attempts so far
    repair_notes: str                         # output guard -> synthesizer feedback
    guardrail_flags: list[str]

    plan_feedback: str                        # human notes when a plan is rejected
    _plan_rejected: bool                      # transient routing flag from the approval gate
    _aborted: bool                            # human aborted at the gate`),
        p("Why reducers matter: with Send, N researcher branches finish in the same superstep and each writes findings and llm_calls. Without a reducer the last branch would overwrite the others. With operator.add the lists concatenate and the integers sum, so the budget guard sees the true total cost of the fan-out. The same reducer also accumulates findings across critic passes, which is why the synthesizer sees everything gathered so far, and also why the list only grows."),
        code('python', 'src/research_agent/graph.py:72-99, condensed (docstring trimmed)', `
def build_graph(checkpointer=None):
    g = StateGraph(ResearchState)
    g.add_node("input_guard", input_guard_node, retry_policy=RETRY_POLICY)
    g.add_node("planner", planner_node, retry_policy=RETRY_POLICY)
    g.add_node("approval", approval_node)        # human gate; no LLM call
    g.add_node("researcher", researcher_node, retry_policy=RETRY_POLICY)
    g.add_node("critic", critic_node, retry_policy=RETRY_POLICY)
    g.add_node("synthesizer", synthesizer_node, retry_policy=RETRY_POLICY)
    g.add_node("output_guard", output_guard_node)  # no LLM call -> no retry needed

    g.add_edge(START, "input_guard")
    g.add_conditional_edges("input_guard", route_after_input_guard, ["planner", END])
    g.add_edge("planner", "approval")
    g.add_conditional_edges("approval", route_after_approval, ["planner", "researcher", END])
    g.add_edge("researcher", "critic")
    g.add_conditional_edges("critic", route_after_critic, ["planner", "synthesizer"])
    g.add_edge("synthesizer", "output_guard")
    g.add_conditional_edges("output_guard", route_after_output_guard, ["synthesizer", END])
    return g.compile(checkpointer=checkpointer)`),
        list([
          "Routing is plain Python functions returning a node name, the END sentinel or a list of Sends. The third argument of add_conditional_edges lists every legal target, which lets LangGraph draw and validate the graph.",
          "The edge researcher to critic is a normal edge, but researcher is only ever entered through Send. The critic runs once, after all branches of that superstep have finished and their writes were merged.",
          "Only nodes that call a model get retry_policy. The approval node and the output guard make no LLM call, so they have none.",
          "Passing no checkpointer gives an ephemeral graph. Evals and most tests use that. interrupt() needs a checkpointer, so the approval gate only works when one is present and HITL is switched on.",
        ]),
        callout('note', 'Two routing flags are not in the schema (verified by running it)', "The critic returns _sufficient and the output guard returns _needs_repair, and routers read both, but neither key is declared in ResearchState. Running the real graph on the simulated models showed that routing worked (one pass, then synthesis) and neither key appears in the final state, while _plan_rejected, which is declared, does. So these two flags travel only from a node to the router that follows it. That is fine for the happy path, but it means they are not part of any checkpoint; do not describe them as persisted state."),
      ],
    },
    {
      id: 'flow-guard-planner-approval',
      title: '6. Flow two: input guard, planner and the human approval gate',
      blocks: [
        p("The input guard is the first node: a cheap classifier call with structured output (InputVerdict: allowed and reason). If the query is out of scope or unsafe, it writes a report-shaped refusal and the graph ends before any research spend. It reuses the critic role model, so no extra model setting exists. The scope sentence comes from settings.guardrail_domain, so the domain changes by config, not code."),
        code('python', 'src/research_agent/nodes/guardrails.py:30-56, condensed (prompt shortened)', `
def input_guard_node(state):
    if not settings.guardrail_input_enabled:
        return {"rejected": False, "llm_calls": 0}

    model = get_model("critic").with_structured_output(InputVerdict)  # reuse the cheap role
    verdict = model.invoke(
        "You are an input guardrail for a deep-research agent.\\n"
        f"The agent only handles: {settings.guardrail_domain}.\\n"
        "Reject anything out of that scope, or anything unsafe/abusive ...\\n\\n"
        f"Query: {state['query']}"
    )
    if verdict.allowed:
        return {"rejected": False, "llm_calls": 1}
    GUARDRAIL_REJECTIONS_TOTAL.inc()
    return {
        "rejected": True,
        "rejection_reason": verdict.reason,
        "report": {"summary": f"Request refused: {verdict.reason}", "sections": [], "citations": []},
        "llm_calls": 1,
    }`),
        p("The planner has three prompts selected by state, in priority order: human feedback (a reject at the gate), critic gaps (a replan), or the plain query. It always clears plan_feedback in its return value so feedback from one rejection cannot leak into a later critic-loop replan. The output schema asks for 3 to 5 non-overlapping subtasks; the schema description is guidance, and there is no code that enforces the count."),
        code('python', 'src/research_agent/nodes/planner.py:7-30, condensed', `
def planner_node(state):
    model = get_model("planner").with_structured_output(Plan)
    feedback = state.get("plan_feedback")   # set when a human rejected the previous plan
    gaps = state.get("gaps")                # populated after a critic loop
    if feedback:
        prompt = (f"Original query: {state['query']}\\n\\n"
                  f"A human reviewer rejected your previous plan with this feedback:\\n{feedback}\\n\\n"
                  "Produce a revised set of subtasks that addresses their feedback.")
    elif gaps:
        prompt = (f"Original query: {state['query']}\\n\\n"
                  f"A first research pass left these gaps:\\n{gaps}\\n\\n"
                  "Produce focused subtasks that close ONLY these gaps.")
    else:
        prompt = f"Break this into research subtasks:\\n{state['query']}"
    plan = model.invoke(prompt)
    return {"subtasks": plan.subtasks, "llm_calls": 1, "plan_feedback": ""}`),
        p("The approval node sits between planner and fan-out, the point just before the expensive step. It is a pass-through unless HITL is enabled and this is the first plan (iterations is 0). interrupt() pauses the graph, saves state, and hands a payload to the caller. On resume LangGraph re-runs the node from the top and this time interrupt() returns the resume value."),
        code('python', 'src/research_agent/nodes/approval.py:34-90, condensed (comments trimmed)', `
def approval_node(state):
    if not settings.hitl_approval_enabled or state.get("iterations", 0) > 0:
        return {"_plan_rejected": False}      # off, or a critic-loop replan: do not nag

    decision = interrupt({
        "type": "plan_approval",
        "message": "Review the proposed research plan, then resume with a decision: ...",
        "query": state.get("query"),
        "proposed_subtasks": state.get("subtasks", []),
    })

    action = (decision or {}).get("action", "approve")   # bare resume means approve
    if action == "edit":
        return {"subtasks": decision["subtasks"], "_plan_rejected": False, "plan_feedback": ""}
    if action == "reject":
        return {"_plan_rejected": True, "plan_feedback": decision.get("feedback", "")}
    if action == "abort":
        reason = decision.get("reason") or "Run aborted by the operator at the approval gate."
        return {"_aborted": True,
                "report": {"summary": f"Run aborted: {reason}", "sections": [], "citations": []}}
    return {"_plan_rejected": False, "plan_feedback": ""}`),
        code('python', 'src/research_agent/graph.py:20-38', `
def route_to_researchers(state) -> list[Send]:
    return [Send("researcher", {"subtasks": [task], "findings": []})
            for task in state["subtasks"]]

def route_after_approval(state):
    if state.get("_aborted"):
        return END
    if state.get("_plan_rejected"):
        return "planner"
    return route_to_researchers(state)`),
        list([
          "approve runs the plan; edit replaces subtasks with the human list; reject goes back to the planner with feedback and pauses again; abort ends the run with a refusal-shaped report so callers always get the same output shape.",
          "Explicitly writing _plan_rejected False on approve stops a stale True from an earlier reject re-triggering the loop. The comment says so; test_reject_replans_and_repauses covers the loop.",
          "The gate only guards the first plan. A critic-loop replan skips it, so the human approves direction once, not every pass.",
          "Over HTTP the flag is process-wide: ResearchRequest carries only the query, and HITL_APPROVAL_ENABLED is an environment setting. config.py says 'per-run', but there is no per-request switch in the API.",
        ]),
        callout('practice', 'Why interrupt re-runs the node from the top', "A restart-from-top model means any side effect before interrupt() would run twice. The approval node has none before the call, which is why the code is safe. If you extend it (send a Slack message, write a row), put that after the interrupt or make it idempotent. This is a standard point from the LangGraph interrupt docs, linked in the sources."),
      ],
    },
    {
      id: 'flow-researcher-critic',
      title: '7. Flow three: parallel researchers, the critic loop and the budget guard',
      blocks: [
        p("Each Send creates one researcher branch with a private input: its single subtask and an empty findings list. The branch runs a ReAct agent built with langchain's create_agent, bound to the web_search tool. The agent is built lazily on first use, not at import time, so importing the module to build the graph or inspect routing never needs a provider credential."),
        code('python', 'src/research_agent/nodes/researcher.py:18-67, condensed (long comments trimmed to the reasons)', `
class _ResearchFindings(BaseModel):
    findings: list[Finding]

@lru_cache(maxsize=1)
def _agent():
    # ToolStrategy, not a bare schema: several OpenAI-compatible APIs (confirmed: Groq)
    # reject response_format combined with tools; ToolStrategy emits the structured
    # result as a synthetic tool call, which every tool-calling model supports.
    return create_agent(
        get_model("researcher"), tools=[web_search], response_format=ToolStrategy(_ResearchFindings)
    )

def researcher_node(state):
    task = state["subtasks"][0]
    counter = LLMCallCounter()           # the tool loop makes an unknown number of model calls
    result = _agent().invoke(
        {"messages": [HumanMessage(content=(
            f"Research: {task}\\n\\n"
            "Use web_search to gather sources, then extract one Finding per distinct claim "
            "you can support. Each Finding's source_url must be a URL returned by web_search "
            "- never invent or guess a URL. ..."))]},
        config={"callbacks": [counter]},
    )
    return {"findings": result["structured_response"].findings, "llm_calls": counter.count}`),
        p("Three details carry the design. The structured response is what ties a claim to a URL, so grounding is a schema property, not a prompt hope. The LLMCallCounter is a LangChain callback that increments on on_llm_start and on_chat_model_start (a call fires exactly one of them), so the budget guard sees the real cost of an unpredictable tool loop. And web_search sits behind a cache, so a replan that re-asks the same question does not pay Tavily twice."),
        code('python', 'src/research_agent/tools/search.py:60-76 (the tool; the cache helpers are above it)', `
@tool("web_search", description="Search the web for up-to-date information on a query.")
def web_search(query: str) -> str:
    # Concurrent identical misses may both go upstream; that costs one extra call
    # and keeps the lock out of the network round trip.
    if settings.search_cache_ttl_seconds <= 0:
        return _search().invoke({"query": query})

    key = _cache_key(query)               # lowercase, whitespace-collapsed
    cached = _cached(key)
    with _cache_lock:
        _stats["hits" if cached is not None else "misses"] += 1
    if cached is not None:
        return cached

    result = _search().invoke({"query": query})
    _store(key, result)                   # OrderedDict LRU, default 900 s TTL, 512 entries
    return result`),
        p("The critic reads the merged findings and returns an Assessment (sufficient flag plus a list of missing items). It increments iterations and counts one call. The router then decides among three stop conditions, any of which sends the graph to the synthesizer so a report still ships from what exists."),
        code('python', 'src/research_agent/graph.py:40-66, condensed (docstrings trimmed, logging kept)', `
def _next_pass_would_bust_budget(state) -> bool:
    spent = state.get("llm_calls", 0)
    average_pass_cost = spent / max(state.get("iterations", 0), 1)
    reserve = 1 + settings.max_output_repairs        # synthesizer plus allowed repairs
    return spent + average_pass_cost + reserve > settings.max_llm_calls_per_run

def route_after_critic(state) -> str:
    budget_spent = state.get("llm_calls", 0) >= settings.max_llm_calls_per_run
    budget_spent = budget_spent or _next_pass_would_bust_budget(state)
    if budget_spent and not state.get("_sufficient"):
        run_logger.warning("budget_cap_hit", extra={...})
    if state.get("_sufficient") or state["iterations"] >= settings.max_research_iterations or budget_spent:
        return "synthesizer"
    return "planner"`),
        table('Worked budget example with the default cap of 36', ['Moment', 'llm_calls', 'Projection (spent + average pass + reserve 2)', 'Decision'], [
          ['After pass 1 (guard 1, planner 1, researchers, critic 1), 15 calls in my simulated run', '15', '15 + 15 + 2 = 32 <= 36', 'Replan allowed if critic is unsatisfied and iterations < 2'],
          ['Same state with the cap at 22 (test_routing.py)', '15', '32 > 22', 'Go to synthesizer; a second pass would not fit'],
          ['After pass 2 (about 29)', '29', '29 + 14.5 + 2 = 45.5 > 36', 'Synthesize (also stopped by the iteration cap of 2)'],
        ]),
        p("The default 36 is a comment in config.py: two research passes of about 14 calls each, plus synthesis and one repair. The earlier default 22 left no room for a second pass, which is why docs/METRICS.md says it rose from 22 to 36. The projection is an average, so a later pass much costlier than the earlier ones could still overshoot; the docs say this themselves."),
        callout('warning', 'Retries are invisible to the budget counter (inferred from the code)', "LLMCallCounter lives inside researcher_node and its count is only returned if the node succeeds. If a node attempt raises and the retry policy reruns the node, the failed attempt's model calls are never added to llm_calls. The budget therefore counts successful work, not what the provider billed, and under heavy retrying the real call count can exceed the cap. The simulation test that checks counter equals provider calls runs with zero injected errors, so it does not cover this."),
      ],
    },
    {
      id: 'flow-synthesis-citations',
      title: '8. Flow four: synthesizer, structured CitedReport and the citation guardrail',
      blocks: [
        p("The synthesizer calls the strongest model with structured output into CitedReport (summary, sections as a list of strings, citations as a list of URLs). The prompt says every citation must be copied verbatim from the findings, and on a repair pass it appends the guard's specific complaints. A non-CitedReport result raises ValueError, which the retry predicate deliberately does not retry."),
        code('python', 'src/research_agent/nodes/synthesizer.py:6-27, condensed', `
class CitedReport(BaseModel):
    summary: str
    sections: list[str]
    citations: list[str]   # the source URLs actually used

def synthesizer_node(state):
    model = get_model("synthesizer").with_structured_output(CitedReport)
    prompt = ("Write a report. Every claim must reference one of these sources by URL, and every "
              "citation must be copied verbatim from a source below - the output guardrail rejects "
              "any URL that doesn't match exactly.\\n\\n"
              f"Findings:\\n{format_findings(state['findings'])}")
    if state.get("repair_notes"):
        prompt += f"\\n\\n{state['repair_notes']}"
    report = model.invoke(prompt)
    return {"report": report.model_dump(), "llm_calls": 1}`),
        p("The citation gate is deliberately simple and strict: set membership. A cited URL passes only if it equals a source_url some researcher actually returned. Substring matching over flattened text was rejected because a URL mentioned in passing prose or a lookalike would pass. A report with no citations scores 0.0, so an ungrounded report fails the gate."),
        code('python', 'src/research_agent/guardrails.py:94-111', `
def verify_citations(findings, report) -> tuple[float, list[str]]:
    citations = report.get("citations", []) if isinstance(report, dict) else []
    if not citations:
        return 0.0, []
    known = _known_source_urls(findings)
    unsupported = [url for url in citations if not url or url not in known]
    coverage = (len(citations) - len(unsupported)) / len(citations)
    return coverage, unsupported`),
        code('python', 'src/research_agent/nodes/guardrails.py:68-103, condensed (log lines and the disabled branch trimmed)', `
def output_guard_node(state):
    findings, report = state.get("findings", []), state.get("report", {})

    coverage, unsupported = verify_citations(findings, report)
    flags = list(scan_content(_report_text(report)))
    if coverage < settings.min_citation_coverage:        # default 1.0
        flags.append(f"citation coverage {coverage:.0%} < {settings.min_citation_coverage:.0%}; "
                     f"unsupported URLs: {unsupported}")

    repairs = state.get("repairs", 0)
    if flags and repairs < settings.max_output_repairs:  # default 1
        notes = ("Your previous report failed the output guardrail. Fix these issues:\\n"
                 + "\\n".join(f"- {f}" for f in flags)
                 + "\\nUse ONLY URLs that appear verbatim in the findings, and remove any "
                 "leaked instructions or personal data.")
        GUARDRAIL_REPAIRS_TOTAL.inc()
        return {"_needs_repair": True, "repairs": repairs + 1, "repair_notes": notes,
                "guardrail_flags": flags}

    return {"_needs_repair": False, "guardrail_flags": flags}   # ship; flags recorded`),
        list([
          "The threshold history is in config.py: min_citation_coverage is 1.0 because 'one invented URL fails the gate; 0.8 let 1-in-9 ship'. A nine-source report with one invented URL scored 8/9 = 0.89 and passed the old gate.",
          "After one repair the report ships even if it still fails; the unresolved flags are returned in guardrail_flags on the status response. This is fail-open, a choice you should name (section 12).",
          "scan_content checks four groups: leaked-prompt markers (including first-person instruction leaks); instruction-override phrases (prompt injection that survived into the report); email addresses; and card numbers (Luhn-valid), separated phone numbers and SSN layouts, checked on text with URLs removed because cited URLs are full of digit runs. It is regular expressions, not a model, so nothing semantic is checked.",
          "The scanner's old version flagged cited URLs and dates as PII and missed most injection phrases. The rewrite is what the 84-case and 22-case scanner numbers in section 11 measure.",
        ]),
      ],
    },
    {
      id: 'worked-trace',
      title: '8a. Worked trace: one run, superstep by superstep',
      blocks: [
        p("This is a real execution of the real graph on the simulation harness, not a model run and not copied from a test. It was captured while preparing this page with graph.stream(stream_mode='updates') under SimulationConfig(latency_scale=0, replan_rate=0.5, repair_rate=0, seed=1), query 'Compare RAG and fine-tuning for private knowledge bases.', budget cap 36. The capture script is not in the repo; the snippet below reproduces it. Treat it as illustrative: with a real model, subtask text, findings and call counts differ, and the order of the parallel researcher lines varies."),
        table('Simulated trace: writes per node and the state after it', ['Step', 'Node', 'Writes', 'State after (llm_calls running total)'], [
          ['1', 'input_guard', 'rejected False, llm_calls +1', 'calls 1'],
          ['2', 'planner', 'subtasks: four strings ending ":: aspect 1" to "aspect 4", llm_calls +1, plan_feedback cleared', 'calls 2, 4 subtasks'],
          ['3', 'approval', '_plan_rejected False (HITL off, so no interrupt)', 'unchanged'],
          ['4', 'researcher x4 (one superstep, parallel)', 'each 2 findings; llm_calls +2, +4, +4, +3', 'findings 8, calls 15'],
          ['5', 'critic', 'iterations 1, gaps ["simulated gap"], llm_calls +1; the unseen _sufficient flag is False', 'calls 16. Router: iterations 1 < 2, projection 16 + 16 + 2 = 34 <= 36, so back to planner'],
          ['6', 'planner', 'subtasks ending ":: gap 1" to "gap 4" (the gaps prompt), llm_calls +1', 'calls 17'],
          ['7', 'approval', 'passes through (iterations > 0)', 'unchanged'],
          ['8', 'researcher x4', 'each 2 findings; llm_calls +2, +4, +4, +4', 'findings 16, calls 31'],
          ['9', 'critic', 'iterations 2, gaps [], llm_calls +1', 'calls 32. Router: iterations 2 >= cap (and projection 50 > 36), so synthesizer'],
          ['10', 'synthesizer', 'report: summary plus 16 sections and 16 citations, llm_calls +1', 'calls 33'],
          ['11', 'output_guard', 'guardrail_flags [] (all 16 cited URLs are in findings, coverage 1.0, no content flags); no repair', 'END. Final llm_calls 33 equals the simulated provider meter, 33'],
        ]),
        code('python', 'Capture script written for this page (not in the repo); run from the repo root with the venv', `
from evals.simulation import SimulationConfig, simulated_models
from research_agent.graph import build_graph

cfg = SimulationConfig(latency_scale=0, replan_rate=0.5, repair_rate=0.0, seed=1)
with simulated_models(cfg) as meter:
    for step in build_graph().stream({"query": "Compare RAG and fine-tuning ..."},
                                     stream_mode="updates"):
        print(step)            # one dict per node: {node_name: its partial state update}
print(meter.calls)             # provider calls the simulator saw`),
        callout('example', 'What the trace shows', "Findings and llm_calls grow by addition across the four branches and across passes, while subtasks, gaps and report are overwritten. After the second critic pass both stop conditions held: iterations reached the cap of 2, and the projection 32 + 16 + 2 = 50 exceeded 36. The trace also shows that the stream carries no _sufficient key even though the router used it, which matches the schema note in section 5."),
      ],
    },
    {
      id: 'flow-checkpoint-retry',
      title: '9. Flow five: checkpointing, resume semantics and the retry policy',
      blocks: [
        p("One function decides the backend. graph.py and api.py call checkpoint_saver() and never name a saver class, which is what makes 'only the saver changes' true in the code rather than in a comment. SQLite creates its tables lazily; Postgres does not, so setup() runs at every start (it is idempotent: CREATE TABLE IF NOT EXISTS). The postgres packages are imported lazily so the default install never needs psycopg."),
        code('python', 'src/research_agent/persistence.py:94-138, condensed (docstrings trimmed)', `
@contextmanager
def postgres_saver(conn_string: str | None = None) -> Iterator:
    try:
        from langgraph.checkpoint.postgres import PostgresSaver
    except ImportError as exc:
        raise RuntimeError("CHECKPOINT_BACKEND=postgres requires the 'postgres' extra: "
                           "run 'uv sync --extra postgres'.") from exc
    conn = conn_string or settings.database_url
    if not conn:
        raise RuntimeError("DATABASE_URL must be set when CHECKPOINT_BACKEND=postgres.")
    with PostgresSaver.from_conn_string(conn) as saver:
        saver.setup()
        yield saver

@contextmanager
def checkpoint_saver() -> Iterator:
    if settings.checkpoint_backend == "postgres":
        with postgres_saver() as saver:
            yield saver
    else:
        with sqlite_saver() as saver:
            yield saver`),
        table('Resume semantics, as the code and tests show them', ['Situation', 'What happens', 'Evidence'], [
          ['Pause at the approval gate, then Command(resume=decision) on the same thread_id', 'The graph continues; the approval node re-runs from the top and interrupt() returns the decision', 'tests/test_persistence_hitl.py: approve, edit, reject (re-pauses), abort'],
          ['Process dies while paused, new process opens the same SQLite file', 'Resume works with a new connection', 'test_run_survives_restart (two sqlite_saver blocks on one file)'],
          ['Crash inside a node, then app.invoke(None, config) on the same thread', 'Continues from the last checkpoint; finished work is not redone (fewer provider calls than a full run)', 'tests/test_resilience_simulated.py with crash_at 3, 8, 14; metrics suite crash_recovery (simulated)'],
          ['Resume over HTTP', 'Only for interrupted runs: POST /research/{id}/resume rejects a run that is not waiting (409) or unknown (404). There is no endpoint that resumes a crashed run', 'api.py:377-432, tests/test_api.py'],
          ['Server restarted, GET for an old thread', 'Status is inferred from the checkpoint: no pending nodes plus a report means completed; anything else is reported as interrupted', 'api.py _read_status (222-255)'],
        ]),
        callout('warning', 'The status inference conflates a crashed run with a paused one', "After a restart, _read_status labels any unfinished checkpoint as 'interrupted' and tries to extract an interrupt payload. A run that crashed mid-research looks the same, with interrupt set to None. The job registry knows the difference while the process lives (it has an error state), but it is in memory by default and is not consulted after a restart. This is a reading of the code, not a tested scenario."),
        p("Retries are a separate mechanism: a RetryPolicy attached per node that re-runs the whole node when a predicate says the exception is transient. The predicate is an allowlist. It retries a 429 or a 5xx status (500, 502, 503, 504), ConnectionError and TimeoutError, any exception whose class name contains 'ratelimit' or 'timeout', and one narrow 400: a provider's tool_use_failed code, meaning the model emitted malformed JSON for its tool call. Everything else, including ValueError, other 4xx and bad schemas, fails fast."),
        code('python', 'src/research_agent/guardrails.py:26-65, condensed (docstring trimmed to the reasons)', `
def _is_transient(exc: Exception) -> bool:
    status = getattr(getattr(exc, "response", None), "status_code", None)
    if status is None:
        status = getattr(exc, "status_code", None)
    if status in (429, 500, 502, 503, 504):
        return True
    if isinstance(exc, (ConnectionError, TimeoutError)):
        return True
    body = getattr(exc, "body", None)
    if status == 400 and isinstance(body, dict) and body.get("code") == "tool_use_failed":
        return True       # a sampling slip, not a bad request: a fresh attempt usually works
    name = type(exc).__name__.lower()
    return "ratelimit" in name or "timeout" in name

RETRY_POLICY = RetryPolicy(
    max_attempts=settings.retry_max_attempts,        # 4, counting the first attempt
    initial_interval=settings.retry_initial_interval,  # 1.0 s
    backoff_factor=settings.retry_backoff_factor,      # 2.0
    retry_on=_is_transient,
)`),
        list([
          "Why a custom predicate. LangGraph's default_retry_on (read from the installed 1.2.4 source) retries ConnectionError and 5xx HTTP status errors, returns False for ValueError, TypeError, RuntimeError, OSError and a few other bug-like types (so TimeoutError, an OSError, is not retried), and returns True for everything else, including an authentication failure from a provider SDK. The repo's predicate inverts that to an allowlist and adds TimeoutError, 429 and the tool_use_failed case.",
          "Retry sits in exactly one place. models.py builds every chat model with max_retries=0, because provider clients default to their own retries (the comment cites ChatGroq at 2). Without that, one 429 could turn into up to 4 x 3 = 12 HTTP attempts with compounding delays.",
          "max_attempts=4 includes the first try (the RetryPolicy field docstring says so, and test_retry_resilience asserts attempts equal max_attempts), so there are three retries with waits of about 1, 2 and 4 seconds plus jitter (RetryPolicy jitter defaults to True). The comments in config.py and models.py say '1, 2, 4, 8'; that fourth wait would belong to a fifth attempt.",
          "Retry granularity is the node. A failed researcher reruns its whole ReAct loop, not the single failing call; the search cache softens the cost because repeated queries within 900 seconds are served from memory (inferred interaction).",
        ]),
      ],
    },
    {
      id: 'flow-api',
      title: '10. Flow six: the FastAPI service, background runs and the missing streaming',
      blocks: [
        table('Endpoints', ['Method and path', 'Auth', 'Rate limit', 'Behaviour'], [
          ['GET /health', 'none', 'none', 'Returns {"status": "ok"}'],
          ['GET /metrics', 'none', 'none', 'Prometheus text format'],
          ['POST /research', 'bearer key if API_KEYS set', '20 per minute, plus 3 concurrent runs per caller', 'Validates query (1 to 2000 chars), creates uuid thread_id, submits job, returns 202 with thread_id'],
          ['GET /research/{thread_id}', 'bearer key if set', 'none (clients poll)', 'Returns status running, completed, error or interrupted, plus report, guardrail_flags, llm_calls, error, interrupt payload; 404 if unknown'],
          ['POST /research/{thread_id}/resume', 'bearer key if set', 'same limiter, own route bucket; also the 3-concurrent cap', 'Body is the human decision; 409 if not waiting, 404 if unknown, 429 if the caller has no free concurrency slot (a resume takes a slot like a new run); 202 on accept'],
        ]),
        p("A run is many model calls, so the endpoint does not hold the connection. It acquires a concurrency slot, registers the job, and hands _run_graph to a ThreadPoolExecutor. The worker invokes the graph, then records one of three outcomes: interrupted (invoke returned an __interrupt__ payload), completed, or error. The finally block always releases the concurrency slot, even on failure; test_failed_run_reaches_error_status_through_the_real_run_graph_path covers that."),
        code('python', 'src/research_agent/api.py:136-205, condensed (logging and metrics lines abbreviated)', `
def _run_graph(graph, registry, thread_id, inputs, concurrency, api_key) -> None:
    started_at = time.perf_counter()
    tracer = get_tracer()
    try:
        with tracer.start_as_current_span("invoke_agent", attributes={...}):
            result = graph.invoke(inputs, config=_run_config(thread_id))
        RUN_DURATION_SECONDS.observe(time.perf_counter() - started_at)

        interrupts = result.get("__interrupt__") if isinstance(result, dict) else None
        if interrupts:
            registry.interrupt(thread_id, interrupts[0].value)
            RUNS_TOTAL.labels(status="interrupted").inc()
        else:
            registry.finish(thread_id)
            LLM_CALLS_PER_RUN.observe(result.get("llm_calls", 0))
            RUNS_TOTAL.labels(status="completed").inc()
    except Exception as exc:
        registry.fail(thread_id, f"{type(exc).__name__}: {exc}")
        RUNS_TOTAL.labels(status="error").inc()
    finally:
        concurrency.release(api_key)`),
        code('python', 'src/research_agent/api.py:268-289, condensed', `
@asynccontextmanager
async def lifespan(app: FastAPI):
    app.state.registry = build_job_registry()
    app.state.executor = ThreadPoolExecutor(max_workers=settings.executor_max_workers,
                                            thread_name_prefix="research")
    app.state.concurrency = ConcurrencyTracker(settings.max_concurrent_runs_per_key)
    try:
        if graph is not None:          # tests inject a stub graph
            app.state.graph = graph
            yield
        else:
            with checkpoint_saver() as saver:     # one connection for the server's life
                app.state.graph = build_graph(checkpointer=saver)
                yield
    finally:
        app.state.executor.shutdown(wait=False, cancel_futures=True)`),
        p("create_api is a factory taking an optional compiled graph so tests can inject a stub graph with an in-memory checkpointer, which is why the rate limiter is called explicitly inside the route and not through a decorator (a decorator would register a duplicate limit on the shared limiter every time the factory runs). The module bottom builds a default app for uvicorn research_agent.api:api."),
        code('python', 'src/research_agent/security.py:59-70 and 101-110, condensed', `
def require_api_key(authorization: str | None = Depends(_bearer_header)) -> str:
    if not settings.api_key_set:
        return "anonymous"                       # auth is OFF by default
    token = _extract_bearer_token(authorization)
    if not token or not _is_valid_key(token):    # hmac.compare_digest against each key
        raise HTTPException(status_code=401, detail="Missing or invalid API key")
    return token

def enforce_rate_limit(route: str, request: Request) -> None:
    key = rate_limit_key(request)                # API key if valid, else client IP
    item = RateLimitItemPerMinute(settings.rate_limit_per_minute)
    if not _rate_limit_strategy.hit(item, route, key):
        raise HTTPException(status_code=429, detail=f"Rate limit exceeded: ...")`),
        callout('warning', 'There is no streaming', "The service has no streaming: no server-sent events, no websocket, no graph.stream call. The service is start-then-poll. PLAN.md names 'why start-then-poll over streaming or websockets' as an ADR still to write, and lists streaming partial results as a 10x-traffic idea. The honest framing: polling is simpler behind proxies, and the cost is latency and polling load."),
        list([
          "No ownership check: any valid API key can read any thread_id (the id is an unguessable uuid4 hex, which is the only protection). Inferred by reading get_research.",
          "ConcurrencyTracker is in-process even when Redis is configured; its own docstring says a Redis version is the multi-replica upgrade. The rate limiter and job registry do move to Redis.",
          "Auth, rate limit and CORS are off by default so dev, CI and evals stay frictionless; SECURITY.md says to switch them on before the service is reachable by anyone else.",
          "Executor size is the real throughput ceiling (default 4). scripts/load_test.py was written to show that wall time tracks ceil(in-flight runs / workers) times work per run, per the config.py comment.",
        ]),
      ],
    },
    {
      id: 'observability',
      title: '11. Observability: logs, traces, metrics',
      blocks: [
        table('Three independent layers', ['Layer', 'What you get', 'How it is switched on'], [
          ['Structured logs', 'One JSON object per line on stdout for run_started, run_completed (with duration and llm_calls), run_failed, run_interrupted, input_guard_rejected, output_guard_repair_requested, budget_cap_hit, tagged with thread_id', 'Always on after configure_json_logging() at import of api.py'],
          ['OpenTelemetry traces', 'A root invoke_agent span per run; a span per LLM call (gen_ai.request.model, token usage, finish reasons) and per tool call, from GenAITracingCallback', 'OTEL_EXPORTER_OTLP_ENDPOINT; empty means spans are created and discarded'],
          ['Prometheus metrics', 'research_runs_total{status}, research_run_duration_seconds, research_llm_calls_per_run, research_guardrail_rejections_total, research_guardrail_repairs_total', 'GET /metrics, scraped every 5 s in the compose config'],
          ['LangSmith (optional)', 'Vendor trace tree with tokens and cost per node', 'LANGSMITH_TRACING and key in the environment'],
        ]),
        code('python', 'src/research_agent/observability.py:81-117, condensed (the tool and error handlers follow the same pattern)', `
class GenAITracingCallback(BaseCallbackHandler):
    def __init__(self, tracer) -> None:
        self._tracer = tracer
        self._spans: dict[Any, trace.Span] = {}      # in-flight spans by LangChain run_id

    def on_chat_model_start(self, serialized, messages, *, run_id, parent_run_id=None,
                            metadata=None, **kwargs) -> None:
        model = (metadata or {}).get("ls_model_name") or serialized.get("name") or "unknown"
        span = self._tracer.start_span(
            f"chat {model}",
            attributes={"gen_ai.operation.name": "chat", "gen_ai.request.model": model},
        )
        self._spans[run_id] = span

    def on_llm_end(self, response, *, run_id, parent_run_id=None, **kwargs) -> None:
        span = self._spans.pop(run_id, None)
        ...                                           # set token usage and finish reasons
        span.end()`),
        list([
          "One callback instance per run: it holds an in-flight span map, so _run_config builds a fresh one on every call. Sharing it across concurrent runs would mix spans. The same rule applies to LLMCallCounter.",
          "Known boundary written in the module docstring: spans from parallel researcher branches are created and exported, but are not guaranteed to nest under the run's root span, because context propagation is thread-local and Send branches run on separate threads. test_observability.py checks this with an in-memory exporter.",
          "Metric label cardinality is low on purpose: the only label is status with three values.",
          "The Grafana dashboard JSON and datasource are provisioned from observability/, so the compose stack shows panels with no manual setup. Rendering the dashboard was not checked.",
        ]),
      ],
    },
    {
      id: 'tradeoffs',
      title: '12. Trade-offs made',
      blocks: [
        p("Each row is evidenced by a code comment, config comment, README decision or docs/METRICS.md caveat unless marked (inferred). The last column is how to say it."),
        table('Decision table', ['Decision', 'Chosen', 'Alternative', 'Why', 'Cost or what you gave up', 'How to say it'], [
          ['Orchestration', 'LangGraph state machine', 'Hand-rolled loop; a workflow engine (inferred)', 'Checkpointing, interrupt, Send and RetryPolicy come built in', 'Framework coupling; version-sensitive snapshot internals (api.py _pending_interrupt is written defensively for this)', "I bought durability and human approval instead of building them, and paid in framework coupling."],
          ['Concurrency model', 'Send fan-out, one ReAct agent per subtask, N branches in parallel', 'Sequential researchers; one big agent', 'Subtasks are independent; wall time is the slowest branch, not the sum', 'Cost is N times the calls at once; 429 bursts; no per-branch rate control', "Parallel because the questions are independent; the price is bursty provider load."],
          ['Loop bounds', 'Iteration cap 2, projected budget cap 36, one repair', 'Unbounded reflection', 'A single query cannot run away', 'Projection uses the average pass cost, so a much costlier pass can still overshoot (METRICS.md #4)', "Every loop has a number. The budget check projects the next pass instead of checking after the fact."],
          ['Citation gate', 'Exact URL membership, coverage 1.0', 'Substring match, 0.8 threshold, an LLM judge', 'One invented URL in nine passed at 0.8', 'Proves retrieval, not that the claim is supported; ship-with-flags after one failed repair', "It guards provenance, not truth. Faithfulness is the LLM judge's job, offline."],
          ['Fail-open output guard', 'After max_output_repairs the report ships with flags', 'Fail closed (error out)', 'A usable report with a visible flag beats a failed run (inferred)', 'A bad report can reach the caller, and the caller must read guardrail_flags', "I chose degraded delivery with an explicit flag, and I would make it configurable."],
          ['Retry design', 'Node-level policy, allowlist predicate, max_retries=0 in clients', 'Client retries; LangGraph default predicate', 'Single retry layer; do not retry bugs or auth errors', 'Whole node reruns; retries are not in the call budget', "Retries in exactly one layer, with an allowlist so a bug or a bad key fails fast."],
          ['Persistence', 'SQLite default, Postgres by config, same graph code', 'Postgres everywhere; in-memory', 'Zero setup for dev; real DB for multi-process', 'Two backends to keep honest; Postgres tests have not run in CI (section 14)', "Dev on SQLite, production on Postgres, only the saver changes."],
          ['API style', 'Start-then-poll with 202', 'Streaming or websockets; blocking request', 'Proxies time out on long requests; simple client', 'Polling latency and load; no partial results', "Simple and proxy-safe, with streaming listed as future work."],
          ['Status tracking', 'In-memory job registry, Redis optional', 'Derive everything from the checkpoint', 'A checkpoint cannot say whether a run is still executing', 'After restart status is inferred and can mislabel crashed runs', "The checkpoint holds the result, the registry holds liveness."],
          ['Security defaults', 'Auth, Redis and CORS off by default', 'Secure by default', 'Frictionless dev, CI and evals', 'An exposed instance is open until configured', "Opt-in for dev convenience, documented in SECURITY.md."],
          ['Rate limiter', 'Fixed window via limits, explicit call in route', 'Sliding window; decorator', 'Factory rebuilt per test would duplicate decorator registrations', 'Fixed windows allow a burst at a window boundary (limits docs)', "Explicit call keeps tests honest."],
          ['Testing without keys', 'Simulation harness that patches model and search only', 'Mock the whole graph; always live', 'Exercises real routing, budget, retries, checkpoints and API offline', 'Proves system behaviour, not answer quality or real provider behaviour', "I measure system behaviour offline and quality only live."],
          ['Search cache', 'In-process TTL 900 s, LRU 512, key lowercased', 'Redis or shared cache; no cache', 'Replans and popular questions repeat', 'Per-process; stale results up to 15 minutes; not shared across replicas', "Cheap and local; it will not help across workers."],
        ]),
        callout('example', 'A trade-off told as a story: the budget cap', "'My first budget check ran after each research pass, so a pass of about 14 calls could run past the cap. In the simulated adversarial test every run overshot, by up to 16 calls. I changed it to project the next pass at the average pass cost and to reserve the synthesizer and one repair. In that simulation no run exceeded the cap; the caveat is that the projection is an average.'"),
      ],
    },
    {
      id: 'evals-simulated',
      title: '13. Evals and the simulated benchmarks, and exactly how each is computed',
      blocks: [
        callout('warning', 'Every number in this section is simulated unless it says otherwise', "The simulation replaces get_model for four nodes and the researcher's ReAct agent with stand-ins that sleep and return schema-valid objects, and replaces Tavily with a fake that returns a string. Routing, fan-out, critic loop, budget guard, repair loop, retries, checkpointing and the HTTP API run for real. So the numbers measure this system's own behaviour under injected faults, not model quality, real cost or provider throughput. Say 'simulated' every time."),
        p("How the simulation works. SimulationConfig sets latency_scale (0.05 by default, 1.0 is realistic seconds per call, 0 means no sleep), replan_rate (chance the critic asks for another pass, 0.3), repair_rate (chance the first synthesis cites invented URLs, 0.1), error_rate (chance each model call raises a 429), crash_at_call (the Nth model call raises a non-retryable crash once), and a seed. A single seeded random generator behind a lock decides every random event. The fake researcher makes 2 to 4 simulated model calls (reporting them to the call counter) and 1 to 3 searches, then returns two findings per subtask with URLs of the form example.com/hash/i. Every call passes begin_call, the one fault-injection point."),
        code('python', 'evals/simulation.py:121-131', `
    def begin_call(self) -> None:
        """Fault injection point shared by every simulated model call."""
        with self._rng_lock:
            self._started += 1
            crash_now = self._crash_armed and self._started == self.config.crash_at_call
            if crash_now:
                self._crash_armed = False
        if crash_now:
            raise SimulatedCrash("simulated process crash")
        if self.config.error_rate and self._roll() < self.config.error_rate:
            raise SimulatedProviderError("simulated 429 rate limit")`),
        p("SimulatedProviderError carries status_code 429, so the real _is_transient classifies it as retryable, and SimulatedCrash is a RuntimeError, which the predicate does not retry. That is how one simulation exercises both the retry path and the checkpoint-resume path. The model cost estimate in bench_agent comes from a Meter that estimates tokens as characters divided by 4 and multiplies by list prices, so it is simulated tokens at list prices."),
        table('The headline simulated benchmarks and how each is computed (scripts/metrics_suite.py, 1,000 runs per section, seeds 0 to 999)', ['Result', 'Computation', 'Caveat'], [
          ['Run success under injected failures: 16.2% without retries to 97.7% with retries at a 10% per-call failure rate (also 39.9 to 99.6 at 5%, 0.2 to 37.9 at 30%)', 'For each seed, run the real graph with error_rate = p on every model call, once with RetryPolicy(max_attempts=1) and once with the real attempt count (4), near-zero backoff (1 ms, no jitter). A run counts as success if it raised no exception and its report has a non-empty citations list. Percent of 1,000.', 'Failures are independent per call; real outages are correlated. At 30 percent most runs still fail, so retries are not capacity. docs/metrics.json labels calls_per_run as ~20, but the data fit about 17 to 18 (below).'],
          ['Crash recovery: 886 of 1,000 runs crashed, 100% of those resumed to a report; mean 32.9% of a full run re-executed, so about 67% of calls saved', 'For run i, pick crash_at = a seeded randint(2, 18); arm a crash at that model call; invoke on thread crash-i with a SQLite checkpointer; on SimulatedCrash, call app.invoke(None, config) on the same thread. Re-executed percent = provider calls during the resume divided by the final llm_calls in state. Saved = 100 minus the mean. Both replan_rate and repair_rate are 0 (metrics_suite.py:193), so every run is a single pass of 12 to 20 calls (guard 1, planner 1, four researchers at 2 to 4 each, critic 1, synthesizer 1). crash_at is uniform from 2 to 18, so a run only crashes when its drawn call index is within its own length; the other 114 (1,000 minus 886) drew an index beyond the end of a short run and finished normally.', "'Resumed' means the final report has a non-empty citations list, not that verify_citations was run. 'Saved' compares resume against restarting from scratch; the pre-crash calls were spent either way. The crash is a clean exception, not a kill -9."],
          ['Citation gate: runs shipping an invented URL, 100% at gate 0.8 to 0% at gate 1.0', 'Every first synthesis gets exactly one invented URL (repair_rate 1.0, bogus_urls 1). Run the graph, then check verify_citations on the final state. Eight real URLs plus one invented gives coverage 0.89, so 0.8 passes it and 1.0 triggers a repair.', 'Constructed worst case. The simulated repair always succeeds; a real model might not, and then the report ships with flags.'],
          ['Budget guard: runs over the cap, 100% (max +16 calls) before to 0% (max 36 of 36) after', 'The critic never accepts (replan_rate 1.0), max_research_iterations set to 50 so only the budget can stop the loop, repair_rate 0.3. Before: cap 22 with the projection patched out (check only after each pass). After: cap 36 with the projection. Count runs whose llm_calls exceed their own cap.', 'The two arms use different caps (22 and 36). Adversarial, not typical. Real researcher loops vary more than 2 to 4 calls.'],
          ['Search cache: 10.1 to 1.1 searches per run (-89%)', '1,000 sequential runs over 30 distinct questions drawn with Zipf weights 1/rank (seed 11), cache off (TTL 0) then on (TTL 900); count calls that reach the fake Tavily.', 'The Zipf workload is a stated synthetic assumption; unique traffic only gets within-run replan hits.'],
          ['Content scanner: F1 0.71 to 1.00 on 84 dev cases; 0.615 to 0.727 on 22 held-out', 'Labelled cases (text, is_violation, category) scored for precision, recall and F1 against a frozen copy of the old scanner (evals/baselines.py).', 'Dev score is from cases the scanner was tuned against. The held-out set was written after tuning and still misses obfuscated emails, spaced SSNs and paraphrased injections.'],
          ['Throughput 188 to 1,199 runs per minute (4 to 32 workers), p95 21.3 s to 3.5 s', 'scripts/bench_agent.py: 200 runs through the real API with 64 client threads, latency_scale 0.05, reading docs/METRICS.md. I did not re-run this one.', 'The p95 drop is mostly less queueing in the executor, not faster runs. Real providers will 429 well below 32 workers.'],
        ]),
        callout('note', "Re-run during preparation: what moved", "While preparing this page the suite was re-run with --runs 1000. Deterministic ones matched exactly (citation gate 100 to 0; scanner numbers). The ones that depend on parallel threads moved slightly: no-retry success 37.8, 13.1, 0.5 percent and with-retry 99.7, 97.7, 38.6 percent at 5, 10, 30 percent failure; crash runs 887 with 66.5 percent saved; budget overshoot 15 instead of 16; cache reduction about 91 percent. The reason is probably that all parallel researcher threads draw from one seeded generator, so thread scheduling changes the order of draws (an inference, not isolated). The takeaway: seeded does not mean bit-for-bit reproducible here, so quote the 97.7 and 67 figures as 'about'."),
        p("Where '17 to 18' comes from. If each run behaves like n independent calls each failing with probability p, the no-retry success is (1-p) to the n. Solving n = ln(success) / ln(1-p) with docs/metrics.json gives 17.9 at 5 percent (ln 0.399 over ln 0.95), 17.3 at 10 percent (ln 0.162 over ln 0.9) and 17.4 at 30 percent (ln 0.002 over ln 0.7). That is a fit, not a count, but the real count is 12 to 20 model calls in the happy path (one re-run used 15), so 'about 20' in the JSON is a rounding of a range."),
        p("The live evals have never run. tests/test_evals.py defines three CI gates over evals/dataset.json (10 cases): mean faithfulness at least 0.7 and coverage at least 0.5, both from an LLM judge (gpt-4o-mini by default), and citation accuracy at least 0.8, a deterministic exact-match check. The fixture skips unless OPENAI_API_KEY is set, and tasks/todo.md lists the live column as blocked on a key. The citation_accuracy function mirrors verify_citations on purpose, so the offline gate and the eval measure the same rule. Note two stale items: todo.md says the dataset has 8 cases and the repo has 10, and the CI evals job caps at 3 cases."),
        callout('practice', 'How to quote a simulated number', "Use this shape: 'In a simulation with fake model calls and 10 percent injected failures, 1,000 seeded runs, success went from about 16 percent to about 98 percent with the retry policy. It tells you the retry wiring works under independent failures. It does not tell you real provider behaviour.' Say what was real (graph, retries, checkpointer) and what was fake (model, search)."),
      ],
    },
    {
      id: 'failure-testing-ops',
      title: '14. Failure modes, testing, CI and deployment',
      blocks: [
        table('What breaks, how it is detected, what happens', ['Failure', 'Detection', 'Behaviour'], [
          ['Provider 429 or 5xx, timeout, connection drop', '_is_transient on the exception', 'Node retried up to 3 more times with 1, 2, 4 s backoff; then the run errors'],
          ['Malformed tool-call JSON from the model (400 tool_use_failed)', 'Same predicate, narrow rule', 'Retried; other 400s fail fast'],
          ['Deterministic bug (ValueError, bad schema, auth error)', 'Not transient', 'Fails immediately; status error with the exception name'],
          ['Out-of-scope or unsafe query', 'Input guard verdict', 'Graph ends with a refusal report after one model call'],
          ['Invented citation', 'verify_citations exact match', 'One repair pass, then ship with flags'],
          ['PII, leaked prompt or injection text in the report', 'scan_content flags', 'Same repair path, same fail-open outcome'],
          ['Runaway loop', 'Iteration cap, projected budget, repair count', 'Falls through to the synthesizer; budget_cap_hit logged'],
          ['Process dies mid-run', 'Checkpoint on disk or Postgres', 'Resumable by invoke(None, config); no HTTP endpoint or startup scan does it automatically'],
          ['Caller floods the API', 'Rate limit and concurrency cap', '429 with a reason'],
          ['Search outage', 'Tool exception inside the ReAct agent', 'Not specifically handled; surfaces as a node failure (inferred, not tested)'],
        ]),
        p("Tests, re-run during preparation of this page: 117 passed, 7 skipped, 4 eval tests deselected, coverage 92 percent (805 statements, 68 missed), and mypy reported no issues in 21 source files. The 7 skips are 5 Redis-backed and 2 Postgres-backed tests that need REDIS_URL and DATABASE_URL, so the Postgres and Redis paths are exactly where coverage is lowest (persistence.py 52 percent, job_registry.py 71 percent, models.py 75 percent). No test touches a real model or search API."),
        table('Test files by area (counts of test functions, 124 collected offline)', ['Area', 'Files (count)', 'Covers'], [
          ['Graph logic', 'test_routing (15), test_persistence_hitl (8), test_simulated_agent (9)', 'Every router, HITL approve, edit, reject, abort, restart survival, budget cap, repair loop, input refusal'],
          ['Resilience', 'test_retry_resilience (4), test_resilience_simulated (2)', 'Retry then succeed, retries exhausted, bug not retried, error status via the real runner, crash resume'],
          ['Guardrails', 'test_guardrails (15), test_guardrail_scanner (4), test_citation_accuracy (3)', 'Exact-match citations, scanner flags and false positives, transient predicate cases'],
          ['API and security', 'test_api (12), test_security (15), test_job_registry_redis (6, skipped here)', 'Lifecycle, validation, 404, resume 409, auth, rate limit per key, concurrency cap, CORS, headers'],
          ['Ops', 'test_observability (7), test_search_cache (7), test_persistence_postgres (2, skipped here)', 'Spans, metrics, cache TTL and LRU, Postgres saver'],
          ['Other', 'test_cli_helpers (2), test_no_credentials_required (1), test_evals (4, live)', 'CLI input parsing, import without keys, live gates'],
        ]),
        callout('warning', 'A clean checkout passes; a stale local .env breaks two tests', "On the first re-run 2 tests failed: test_critic_loop_stops_at_the_iteration_cap and test_a_single_invented_citation_is_caught_and_repaired. The cause is the local, git-ignored .env; the tracked .env.example (confirmed with git show) still carries MIN_CITATION_COVERAGE=0.8 and MAX_LLM_CALLS_PER_RUN=25 while config.py defaults are 1.0 and 36. With those two variables set to the config defaults, all 117 passed. A fresh GitHub checkout has no .env, so CI would see the defaults, but the stale example file is a trap for anyone who copies it. The fix is one line each in .env.example."),
        code('yaml', '.github/workflows/ci.yml, condensed: three jobs', `
jobs:
  test:
    steps:
      - run: uv sync --group dev
      - run: uv run ruff check .
      - run: uv run mypy src
      - run: uv run pytest -m "not eval" -q --cov=research_agent --cov-fail-under=90
      - run: uv run python scripts/bench_agent.py --requests 20 --concurrency 8 --workers 8
  docker-build:
    steps:
      - run: docker build -t deep-research-agent:ci .
  persistence-backends:        # postgres:16-alpine and redis:7-alpine service containers
    steps:
      - run: uv sync --group dev --extra postgres
      - run: uv run pytest -m postgres -q     # DATABASE_URL=postgresql://research:...@localhost
      - run: uv run pytest -m redis -q        # REDIS_URL=redis://localhost:6379`),
        code('dockerfile', 'Dockerfile, condensed (comments trimmed)', `
FROM python:3.12-slim
COPY --from=ghcr.io/astral-sh/uv:0.11.19 /uv /bin/uv
WORKDIR /app
COPY pyproject.toml uv.lock ./
COPY src/ ./src/
RUN uv sync --frozen --no-dev --extra postgres
EXPOSE 8000
CMD [".venv/bin/uvicorn", "research_agent.api:api", "--host", "0.0.0.0", "--port", "8000"]`),
        callout('warning', 'The Docker and CI jobs have never run on GitHub', "tasks/todo.md in the repo says it directly: 'Unverified in CI: docker-build job, new workflow steps (never run on GitHub)'. I verified the equivalent steps locally (pytest with the coverage figure, mypy), but not the Docker image build, the compose stack, the Postgres and Redis jobs, or the evals workflow. The repo has a GitHub remote, but I did not query it for workflow runs. Say 'written and designed to gate, not yet proven in CI'."),
        list([
          "The image installs from the frozen lockfile (fails if uv.lock drifts), skips dev dependencies, includes the postgres extra, and runs uvicorn from the built venv instead of uv run, to avoid re-syncing on every start. .dockerignore excludes .env, databases, tests, evals and docs.",
          "Compose runs app, Postgres 16, Redis 7, Jaeger, Prometheus and Grafana. The app container takes OPENAI_API_KEY and TAVILY_API_KEY from the environment, uses CHECKPOINT_BACKEND=postgres and points OTLP at Jaeger. Auth stays off unless you uncomment API_KEYS.",
          "docs/RUNBOOK.md and SECURITY.md exist; They are not audited line by line in this page.",
        ]),
      ],
    },
    {
      id: 'gaps',
      title: '15. Known gaps and honest limits',
      blocks: [
        table('What is not built, not verified, or only simulated', ['Gap', 'Status', 'Evidence'], [
          ['Real answer quality (faithfulness, coverage vs a single-shot baseline)', 'Never measured. Live evals never run; no baseline exists', 'tasks/todo.md, METRICS.md rows 13 and 14 say pending key'],
          ['Real cost and latency per report', 'Never measured. The $0.008 per run figure is simulated token counts at list prices; search is not priced', 'METRICS.md caveats'],
          ['Real throughput', 'Only under simulated latency (5 percent of realistic). Default executor size 4 not decided against real data', 'todo.md: decide the default EXECUTOR_MAX_WORKERS'],
          ['Streaming', 'Not built', 'No stream call anywhere in src/'],
          ['Docker image, compose stack, CI jobs, evals workflow', 'Written, never run on GitHub', 'todo.md'],
          ['Postgres and Redis paths', 'Tested only against live services when env vars are set; skipped here and in the default suite', 'persistence.py 52 percent, job_registry.py 71 percent coverage'],
          ['Researcher prompt injection', 'Not tested. The scanner checks the report text, not the scraped pages the researcher reads', 'todo.md: prompt-injection set not started'],
          ['Cost accounting', 'Counts calls, not tokens; calls from failed, retried attempts are not counted, so the cap can undercount provider calls', 'Sections 7 and 15a'],
          ['Findings growth', 'findings accumulates across passes with no dedupe or cap, so the synthesizer prompt can grow', 'state.py reducer (inferred risk)'],
          ['Ownership and tenancy', 'Any valid key can read any thread; no per-user data model', 'api.py get_research'],
          ['Crash recovery over HTTP', 'No endpoint resumes a crashed run; only graph.invoke(None, config) from code does', 'Sections 9 and 15a'],
          ['Status after restart', 'A crashed run is reported as interrupted with no payload', 'api.py _read_status, section 9'],
          ['Scale beyond one process', 'Executor of 4, in-process concurrency tracker, one uvicorn process, SQLite default', 'Section 15a'],
          ['Hot-path comment drift', 'Retry schedule documented as 1, 2, 4, 8; .env.example has stale defaults; todo.md says 8 dataset cases (there are 10)', 'Sections 9, 13, 14'],
        ]),
        callout('note', 'Confirm: the scale you can claim', "Confirm: the repo shows a portfolio-scale service (SQLite default, executor of 4, one process). Be ready to say whether it was ever deployed anywhere, who used it, and on what date. The code and docs do not record a deployment target; PLAN.md lists the deploy phase as not started."),
        p("Name a gap, say what exists, say how you would close it: 'Quality is not measured live yet; the harness, judges and CI gate are built, the dataset has 10 cases, and the next step is a single-shot baseline so the number means something.'"),
      ],
    },
    {
      id: 'hard-points',
      title: '15a. Hard points and how to land them',
      blocks: [
        p("Statements, not a question list. Each is what the evidence supports; where it is a design argument the repo does not record, it says so. Use them as the answer shape when pushed on that area."),
        p("Why not Temporal or Celery. The repo does not record that these were weighed, so present it as a scope choice (inferred). LangGraph already gives node-level checkpoints, resume, interrupt and retry in one library, and the whole service runs as one process plus a database. Celery would add distributed workers and queue-level retries; Temporal would add durable workflow history and cross-machine orchestration. Both are the right next step once runs must spread across machines, which PLAN.md hints at when it lists queue-based fan-out as a 10x idea. The cost of the current choice is that scheduling is a thread pool inside the API process."),
        p("What changes at 100 concurrent users. Today the executor has 4 workers, so at most 4 runs execute and the rest wait in the pool queue while their status reads running. Each run fans out to about four parallel researchers, so 100 runs would mean hundreds of simultaneous provider calls and 429s; the simulated 32-worker benchmark ignores that. The per-caller concurrency tracker is in-process, the Dockerfile starts one uvicorn process, and SQLite is a single-writer file, so you would move to Postgres checkpoints, Redis for the registry, several replicas, a queue in front of the workers, and a provider-aware limiter on tokens or calls rather than requests."),
        p("How answer quality is evaluated. There are three scorers over a 10-case dataset: citation accuracy (exact URL match, deterministic), faithfulness and coverage (a cheap LLM judge, default gpt-4o-mini), with CI thresholds of 0.8, 0.7 and 0.5. They have never run live, there is no single-shot baseline, and the judge is an unvalidated model. So the accurate claim is that provenance is enforced and measured, and quality measurement is built but not yet run."),
        p("How a crashed run is resumed over HTTP today. It is not. POST /research/{id}/resume only accepts a run that is waiting at the approval gate, and the code feeds it Command(resume=...). A crashed run ends with registry status error and a checkpoint at the failed step. Resuming it means calling graph.invoke(None, config) with the same thread_id from code, which the tests and the metrics suite do. Whether the HTTP resume endpoint would do the right thing on a crashed thread is untested."),
        p("The retry and budget blind spot. The call counter lives inside the node and is returned only when the node succeeds, so calls from an attempt that failed and was retried are never added to llm_calls. Under heavy retrying the provider can bill more calls than the cap counts. The injected-failure simulation does not catch this because the test that compares counter and meter runs with zero errors."),
        p("The status mislabel after a restart. _read_status treats any unfinished checkpoint as interrupted, so a run that crashed looks like one waiting for a human, with no interrupt payload. While the process lives, the in-memory registry has the right answer (error), but it is not durable unless Redis is configured."),
      ],
    },
    {
      id: 'interview',
      title: '16. How to explain it in an interview',
      blocks: [
        p("Structure of a good walkthrough, in about eight minutes: purpose and one-line shape (30 seconds), the graph on a whiteboard with the two loops marked (2 minutes), one deep flow chosen by the interviewer (3 minutes: checkpointing, citation gate, budget guard or retries), how you know it works with the simulated labels (2 minutes), and limits plus next steps (1 minute). Draw the diagram from section 2 and mark where state is saved."),
        callout('practice', 'The five things to lead with', "One, every loop is bounded by a number and the budget check projects the next pass. Two, checkpoint per superstep makes runs resumable and enables the human gate. Three, the citation gate checks provenance by exact match and fails into a repair. Four, retries live in one layer with an allowlist predicate. Five, a simulation harness runs the real graph with fake model and search calls, so I could test failure behaviour offline, and I label those numbers simulated."),
        callout('warning', 'The five things not to claim', "One, do not say the simulated success rates or the 67 percent savings are real or production figures. Two, do not say the agent produces accurate or high-quality reports; quality was never measured live. Three, do not say Docker, CI or Postgres were proven in CI. Four, do not say it supports streaming or is multi-tenant. Five, do not say the citation gate prevents false claims; it only prevents unretrieved URLs."),
        callout('example', 'If asked whether you wrote it', "Say what the history shows: 'I designed and directed it, I used Claude as a coding assistant throughout, and the simulation harness, the metrics work and the long documentation were co-authored with it; the commit trailers say so. I can walk through any file.' Add 'and I re-ran the tests and the metrics suite' only after you have done so (pytest -m 'not eval', then scripts/metrics_suite.py). Do not say 'hand-written'. Be ready for one follow-up: pick a function (verify_citations, route_after_critic) and explain it from memory, including why it is shaped that way."),
        callout('note', 'Confirm: your actual role', "Confirm: the split between what you decided and what the assistant produced, for the early 59 commits without trailers and the later 17 with them. The history alone cannot tell this, and an interviewer will ask."),
        terms([
          ['LangGraph state machine', "A directed graph of Python functions over a shared typed state, with conditional edges, loops, persistence and pause. Define it as 'a workflow that can loop and be saved after every step'."],
          ['Fan-out with Send', "One conditional edge that returns several Send objects, creating that many parallel branches from one node."],
          ['Interrupt and resume', "interrupt() pauses a graph and returns a payload to the caller; Command(resume=value) continues it. It needs a checkpointer."],
          ['Structured output', "Asking the model to return data matching a schema (a Pydantic class) so the program does not parse free text."],
          ['Guardrail', "A check before or after the model that blocks, repairs or flags. Here the input classifier and the citation and content gate."],
          ['Budget guard', "A bound on model calls per run, checked after each critic pass using a projection of the next pass."],
          ['Simulation harness', "Fake model and search calls with injected faults, run through the real graph. Measures system behaviour, not quality."],
          ['Start-then-poll', "An API style where the start request returns an id immediately and the client asks for status later."],
        ]),
      ],
    },
    {
      id: 'cheat-sheet',
      title: '17. Cheat sheet: numbers and names',
      blocks: [
        table('Numbers to remember (how each simulated one is computed is in section 13)', ['Number', 'What it is', 'Synthetic'], [
          ['7 nodes; 3 to 5 subtasks', 'input_guard, planner, approval, researcher, critic, synthesizer, output_guard; the subtask count is only a schema description, not enforced', 'No'],
          ['Defaults', 'Iteration cap 2; call budget 36; one repair; citation coverage 1.0; retry 4 attempts (3 retries, about 1, 2, 4 s); cache 900 s and 512 entries; 20 requests per minute; 3 concurrent runs per caller; 4 workers; query at most 2000 characters', 'No, config.py and api.py'],
          ['Tests', '117 passed, 7 skipped, 4 evals deselected; 92 percent coverage; mypy clean on 21 files. Re-run during preparation of this page; re-run them before quoting', 'No'],
          ['History', '76 commits, 17 with a Claude Co-Authored-By trailer (git log)', 'No'],
          ['Simulated results', '16.2 to 97.7 percent run success at 10 percent injected failures; 886 of 1,000 crashes resumed, about 67 percent of calls saved; 100 to 0 percent invented citations shipped; +16 calls over the cap to 0; 10.1 to 1.1 searches per run; scanner F1 1.00 on 84 development cases and 0.727 on 22 held-out; 188 to 1,199 runs per minute', 'Yes, all simulated'],
          ['Not measured', 'Live answer quality, real cost, real throughput', 'n/a'],
        ]),
        list([
          'What it is: a durable, citation-checked research agent as a LangGraph state machine behind FastAPI.',
          'Reducers: parallel branches write the same keys, so add merges findings and sums call counts.',
          'Checkpoint: every superstep is saved under a thread id, so runs resume and can pause for a human.',
          'Citations: exact URL membership at 1.0, because one invented URL in nine passed an 0.8 gate.',
          'Honest gaps: no live quality or cost data, no streaming, Docker and CI never run on GitHub.',
        ]),
        callout('practice', 'Names to have ready', "Files: graph.py, guardrails.py, nodes/approval.py, persistence.py, evals/simulation.py, scripts/metrics_suite.py. Functions: route_after_critic, _next_pass_would_bust_budget, verify_citations, _is_transient, checkpoint_saver, simulated_models. Commits: 813410a simulation harness, b0ddeca strict citation gate and search cache, 540f1fc project-aware budget guard."),
      ],
    },
  ],
  sources: [
    { title: 'LangGraph docs: Interrupts (human-in-the-loop)', url: 'https://docs.langchain.com/oss/python/langgraph/interrupts', note: 'Requires a checkpointer and thread_id; the node restarts from the beginning on resume, so side effects before interrupt must be idempotent.' },
    { title: 'LangGraph docs: Graph API (state, reducers, Send, supersteps)', url: 'https://docs.langchain.com/oss/python/langgraph/graph-api', note: 'Default reducer replaces; checkpoints at superstep boundaries; Send for map-reduce style fan-out.' },
    { title: 'LangGraph docs: Send and Command for map-reduce', url: 'https://docs.langchain.com/oss/python/langgraph/graph-api-send-command', note: 'Return Send objects from a conditional edge; reducers merge parallel worker writes.' },
    { title: 'LangGraph docs: Fault tolerance and RetryPolicy', url: 'https://docs.langchain.com/oss/python/langgraph/fault-tolerance', note: 'RetryPolicy fields and defaults, default_retry_on exclusions, resuming a failed run with invoke(None, config).' },
    { title: 'LangGraph docs: Checkpointers and threads', url: 'https://docs.langchain.com/oss/python/langgraph/checkpointers', note: 'thread_id semantics and how to continue a thread: new input, resume after error, answer an interrupt, replay.' },
    { title: 'LangChain docs: Structured output (create_agent, ToolStrategy, ProviderStrategy)', url: 'https://docs.langchain.com/oss/python/langchain/structured-output', note: 'response_format options and strategy auto-selection for a bare schema, which is why the researcher names ToolStrategy.' },
    { title: 'FastAPI documentation', url: 'https://fastapi.tiangolo.com/', note: 'Dependencies, lifespan events, background work and TestClient used by the service and the tests.' },
    { title: 'OpenTelemetry: Context propagation', url: 'https://opentelemetry.io/docs/specs/otel/context/', note: 'Background for why spans from Send branches on other threads may not nest under the root span.' },
    { title: 'OpenTelemetry GenAI semantic conventions (repository)', url: 'https://github.com/open-telemetry/semantic-conventions-genai', note: 'Where the gen_ai attribute names used by the tracing callback are defined; exact names were not re-verified here.' },
    { title: 'Prometheus: Histograms and summaries', url: 'https://prometheus.io/docs/practices/histograms/', note: 'Why the run-duration and calls-per-run metrics are histograms that aggregate across instances.' },
    { title: 'Tavily Search API reference', url: 'https://docs.tavily.com/documentation/api-reference/endpoint/search', note: 'Result fields (url, title, content, score) that let a finding carry a real source_url.' },
    { title: 'limits library: rate limiting strategies', url: 'https://limits.readthedocs.io/en/stable/strategies.html', note: 'Fixed window versus moving window trade-offs, including the boundary burst the repo accepts.' },
    { title: 'Python docs: hmac.compare_digest', url: 'https://docs.python.org/3/library/hmac.html#hmac.compare_digest', note: 'Constant-time comparison used for API keys.' },
    { title: 'uv documentation', url: 'https://docs.astral.sh/uv/', note: 'Lockfile, --frozen and --extra behaviour used in the Dockerfile and CI.' },
  ],
}
