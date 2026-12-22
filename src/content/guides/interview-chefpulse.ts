import type { Guide } from '../guide-schema'

export const guide: Guide = {
  slug: 'interview-chefpulse',
  intro:
    "This is the architecture of ChefPulse as the code in /Users/madhur/Desktop/batch24-marmon actually is today. ChefPulse predicts the cooking program (temperature, humidity, fan level, duration per phase) for a commercial combi oven from a recipe and a load. The page gives you the words to say, the component map, the technology inventory, a file map, the main flows with real code, the trade-offs, what breaks, what is not built, the hard points, and a cheat sheet of numbers with how each was computed. Two rules run through it. Every accuracy and load number comes from a SYNTHETIC evaluation with a SIMULATED LLM, and the caveats are stated once, in section 10. And the git history dates the agent, cache, observability and CI work to December 2026, unpushed, which affects how you describe it (section 13).",
  readingMinutes: 85,
  sections: [
    {
      id: 'spoken-overview',
      title: '1. The 60-second and 3-minute overview',
      blocks: [
        {
          type: 'p',
          text: "The 60-second version. Say it slowly; it is about 150 words. Every number in it carries its label because an interviewer who hears an unlabelled number will assume it is production data.",
        },
        {
          type: 'callout',
          tone: 'example',
          title: 'The 60-second version',
          text: "ChefPulse predicts the cooking program for a commercial combi oven. A chef picks a recipe and enters the weight and piece count, and the system proposes the temperature, humidity, fan level and duration of each phase. I directed and reviewed an AI-assisted build of the prediction layer and I can explain every part of it. It is a FastAPI backend with a React frontend. The prediction is an agent loop: a gradient-boosted regressor produces a prior, an LLM proposes a program, a critic checks the program against ranges and against the prior, and if the LLM keeps failing the agent falls over to the regressor and then to a deterministic rule. A circuit breaker skips a dead provider, and a two-layer cache with request coalescing stops identical requests paying for the same call. On a synthetic benchmark with a simulated LLM, in-tolerance predictions went from 78.5 percent to 99.1 percent and gross errors from 5.7 percent to zero. It has not been run against a real model yet.",
        },
        {
          type: 'p',
          text: "The 3-minute version adds the three engineering stories that interviewers like: how the loop is bounded, how the event loop was unblocked, and how the numbers were produced. Read it aloud once; it should take about three minutes.",
        },
        {
          type: 'callout',
          tone: 'example',
          title: 'The 3-minute version',
          text: "I directed and reviewed an AI-assisted build of this system, so I will describe what it does and how it was checked. A combi oven runs a program of phases, and the manufacturer's recipe is written for a 2 kg reference load. Real loads differ, so the program must change, and a wrong program ruins a batch. Version one called Gemini once, clamped the numbers, and shipped whatever came back; a clamp cannot catch a valid-looking wrong answer, and every request blocked the server for the length of the call. Version three is a bounded agent, at most 12 steps. It computes a regressor prior, asks the LLM, and runs a critic that rejects a wrong phase count, out-of-range values, or a temperature or duration far from the prior. A rejection goes back into the prompt as text, up to two retries. After that the agent uses the regressor, and last a rule that scales the closest past session, or the recipe baseline when there is no history, by load to the power 0.67. A circuit breaker skips a provider after 5 consecutive hard failures. Around the agent, the LLM call runs in a worker thread, the cache key buckets weight to 0.25 kg, and a single-flight table makes identical concurrent requests share one computation. The work also surfaced a connection-pool deadlock and two data bugs, all fixed. For evidence there is a harness: 2,000 held-out synthetic loads with a simulated LLM that injects faults. In-tolerance went from 78.5 to 99.1 percent, and a separate in-process load test with a simulated 150 millisecond model gave 24 to 30 times the throughput at 32 concurrent requests. Both are synthetic. The real-model run is the open item.",
        },
        {
          type: 'callout',
          tone: 'note',
          title: 'Confirm: the first-person claims in the scripts',
          text: "Confirm: what you personally did. The scripts use the pair-built voice on purpose, because the repo shows Claude co-author trailers on every commit from the v3 tracker onward, a teammate's commit for the original prediction algorithm, and v2 and v3 dated 11 to 14 Dec 2026 and unpushed. Write down which decisions were yours (design, constraints, acceptance checks, review), which parts you ran and reproduced yourself, and keep the scripts consistent with that and with the resume. Section 13 has the dates.",
        },
      ],
    },
    {
      id: 'system-map',
      title: '2. System map',
      blocks: [
        {
          type: 'p',
          text: "One process serves everything: FastAPI exposes the JSON API under /api, serves the built React app as static files, and exposes /metrics. The agent, the cache and the single-flight table all live in that process, in memory. Redis, Prometheus and Grafana are optional neighbours started by a separate compose file.",
        },
        {
          type: 'code',
          lang: 'text',
          caption: 'Request and data flow for POST /api/predictions/ (drawn from app/api/predictions.py, app/services/orchestrator.py and app/agent/loop.py)',
          source: `Browser (React)
   |  POST /api/predictions/  {recipe_id, weight, pieces}
   v
FastAPI route  create_prediction            [rate limit 30/min per IP, optional X-API-Key]
   |  to_thread(_load_recipe)  -> recipe + phases, connection released
   v
PredictionOrchestrator.run
   |-- cache_agent.get  --hit-->  L1 TTLCache (512 items, 600 s)
   |                       miss-->  L2 Redis GET (optional)  --hit--> promote to L1
   v miss
SingleFlight.do(key)   (followers await the leader's future)
   v
_compute:  to_thread(fetch_rated_history) -> select_history -> PredictionContext
   v
PredictionAgent.run   (max 12 steps, planner picks among legal actions)
   compute_prior (ML regressor)
        -> call_llm / retry_llm   (worker thread, 8 s timeout, breaker)
        -> critique  --reject--> feedback text back to retry_llm (max 2 retries)
        -> call_ml  (failover) -> critique -> call_rule (always accepted)
        -> finalize: blend LLM answer with prior (weight 0.5), set confidence
   v
ValidationAgent: clamp to safe ranges + outlier warnings
   v
cache set (only tier llm or ml)  ->  persist Prediction row (to_thread)  ->  JSON + agent trace
   |
   +--> Prometheus counters/histograms at /metrics  (scraped every 5 s by Prometheus)
   +--> OpenTelemetry spans (no-op unless OTEL_CONSOLE=1)
   +--> /api/agent/stats (rolling in-process percentiles, tier share, cache hit rate)`,
        },
        {
          type: 'table',
          caption: 'Every component and what it does (paths are in section 4)',
          head: ['Component', 'What it does'],
          rows: [
            ['React SPA', 'Recipe selection, weight and pieces, camera detection, cooking screens, feedback rating, an agent trace panel, an insights page'],
            ['FastAPI app', 'Routes under /api, static SPA, /health, /metrics, HTTP latency middleware, CORS; startup creates tables and preloads the regressor'],
            ['Prediction route', 'Loads the recipe, calls the orchestrator, persists a Prediction row, returns phases plus the agent trace'],
            ['Orchestrator', 'Cache lookup, coalescing, history load, context build, agent call, validation, cache write, request metrics'],
            ['PredictionAgent', 'Bounded loop over six actions; the planner can only pick legal ones'],
            ['Critic', 'Pure function: phase count, ranges, divergence from the prior'],
            ['Providers (tiers)', 'LLM (simulated, Gemini, Claude), ML regressor, rule scaler, behind one Protocol'],
            ['Circuit breaker', 'Closed, open and half-open with a failure threshold and cooldown'],
            ['Cache and SingleFlight', 'In-process TTL cache, optional Redis, request coalescing'],
            ['History selection', 'agent/history.py keeps rated 4 or more; similarity_agent.py ranks by weight and piece distance; historical_agent.py queries sessions joined to feedback'],
            ['ValidationAgent', 'services/agents/validation_agent.py: the call the orchestrator makes after the agent; wraps Validator to clamp to oven ranges and flag outliers against history'],
            ['Camera detection', 'Gemini Flash plus YOLO to guess food and piece count from a photo'],
            ['Database', 'SQLAlchemy models for recipes, phases, sessions, predictions, prediction_feedback; Alembic migrations'],
            ['evalkit', 'Accuracy and fault evaluation, in-process load test, report generator'],
            ['Observability stack', 'Prometheus scrape config, Grafana provisioning and one dashboard, compose file'],
          ],
        },
        {
          type: 'terms',
          items: [
            { term: 'Combi oven', meaning: 'A commercial oven that can cook with dry heat, steam or both. A program is an ordered list of phases.' },
            { term: 'Phase', meaning: 'One step of a program with four numbers: chamber temperature (C), humidity (percent), fan level (1 to 5) and duration (minutes).' },
            { term: 'Tier', meaning: 'One way to produce an answer: llm, ml (the regressor) or rule. The agent tries them best first.' },
            { term: 'Prior', meaning: 'The regressor prediction, used first as an independent estimate to judge the LLM answer and later blended into it.' },
            { term: 'Critic', meaning: 'A function that accepts or rejects a candidate program and returns the reasons. It never edits the program.' },
            { term: 'Event loop', meaning: 'The single thread that runs async Python code. A blocking call on it stalls every other request in the process.' },
          ],
        },
      ],
    },
    {
      id: 'technology-inventory',
      title: '3. Technology inventory',
      blocks: [
        {
          type: 'p',
          text: "Versions come from backend/requirements.txt, frontend/package.json, the Dockerfile, and the compose and CI files. Frontend versions are caret ranges, so the installed version can be newer. Reasons are inferred from the code unless quoted from a comment; only the author knows the real ones.",
        },
        {
          type: 'table',
          caption: 'Backend and data',
          head: ['Technology', 'Version', 'Role', 'Why, and the alternative'],
          rows: [
            ['Python', '3.11 in Docker, 3.12 in CI', 'Backend language', 'ML and LLM SDKs are Python; alternative Node.js'],
            ['FastAPI, Starlette, uvicorn', '0.109.0, 0.35.1, 0.27.0', 'API, static SPA, ASGI server', 'Async-native with Pydantic validation; Flask or Django'],
            ['Pydantic, pydantic-settings', '2.5.3, 2.1.0', 'Schemas; env-driven Settings', 'One typed object for every tunable; plain os.environ'],
            ['SQLAlchemy, Alembic', '2.0.25, 1.13.1', 'ORM, migrations', 'Same code on SQLite and Postgres; raw SQL'],
            ['PostgreSQL (psycopg2-binary)', '2.9.9 driver', 'Primary database, hosted on Neon per repo notes', 'Managed free tier; SQLite everywhere'],
            ['SQLite', 'stdlib', 'Tests, CI, load test, observability compose', 'No server to start; Postgres in CI'],
            ['scikit-learn, joblib, NumPy', '1.10.0, 1.6.0, 2.2.6', 'Regressor prior: 4 GradientBoosting models, 120 trees, depth 3', 'Small tabular problem, trains in seconds; linear model or LightGBM'],
            ['google-generativeai', '0.8.5', 'Gemini text predictions and camera detection', 'The v1 provider; the newer google-genai SDK'],
            ['anthropic', 'not pinned, lazy import', 'Claude provider, never run live', 'Second provider behind the same Protocol; OpenAI SDK'],
            ['ultralytics, opencv-python, Pillow', '8.3.227, 4.12.0.88, 12.0.0', 'YOLO detection on camera photos', 'Pretrained, no training; Gemini only'],
            ['cachetools TTLCache', '6.2.1', 'L1 cache, 512 entries, 600 s', 'No infrastructure; Redis only'],
            ['redis client, fakeredis', '8.2.0, 2.41.0', 'L2 cache shared across replicas; test double', 'Cross-process sharing; testcontainers'],
            ['slowapi', '0.1.10', 'Per-IP limit, 30 per minute on predictions', 'Starlette drop-in; proxy-level limits'],
            ['prometheus-client, opentelemetry-api and -sdk', '0.26.0, 1.46.1', 'Metrics at /metrics; spans per agent step', 'Scrape format Prometheus reads; vendor SDKs'],
            ['httpx, pytest, pytest-asyncio, pytest-cov', '0.26.0, 9.1.1, 1.4.0, 7.1.0', 'In-process ASGI client; tests and coverage', 'ASGITransport removes the need for a real server'],
          ],
        },
        {
          type: 'table',
          caption: 'Frontend, infrastructure and delivery',
          head: ['Technology', 'Version', 'Role', 'Why, and the alternative'],
          rows: [
            ['React, Vite (SWC plugin), TypeScript', '^18.3.1, ^5.4.19, ^5.8.3', 'UI, build, types', 'Large ecosystem, fast builds; CI skips tsc because tsconfig.app.json sets ignoreDeprecations 6.0, which TS 5.9 rejects'],
            ['Tailwind, Radix UI (49 shadcn-style files)', '^3.4.17', 'Styling, accessible primitives', 'Generated scaffold (package name vite_react_shadcn_ts); MUI'],
            ['react-router-dom, TanStack Query, axios, recharts', '^6.30.1, ^5.83.0, ^1.13.2, ^2.15.4', 'Routing, server state, HTTP, charts', 'Typical React stack; fetch and SWR'],
            ['Docker multi-stage, supervisor', 'node:18-alpine, python:3.11-slim', 'Builds the SPA, one runtime image, uvicorn restarts on crash', 'One artefact serves API and UI; separate frontend host'],
            ['docker-compose', 'v3.8 file', 'Production file pulls one image; observability file builds the app plus neighbours', 'Simple local orchestration; Kubernetes'],
            ['Redis, Prometheus, Grafana', 'redis:7-alpine, prom/prometheus:latest, grafana/grafana:latest', 'Cache, scrape, dashboards', 'Open-source trio; a hosted vendor'],
            ['GitHub Actions', 'checkout@v4, setup-python@v5, setup-node@v4', 'Tests with coverage floor, eval smoke run, frontend build', 'Lives with the repo; CircleCI'],
            ['make', '28-line Makefile', 'test, eval, loadtest, coverage, report, metrics, metrics-live', 'One command per reproducible number; shell scripts'],
          ],
        },
        {
          type: 'callout',
          tone: 'warning',
          title: 'Listed in requirements.txt but not used by the prediction path',
          text: "requirements.txt also lists openai, polars, scipy, matplotlib, sympy, psutil, deep-sort-realtime and others. No import of openai, polars, scipy or matplotlib exists in app/, evalkit/ or scripts/. Do not present them as architecture; the file is a full pip freeze, not a curated list.",
        },
      ],
    },
    {
      id: 'file-map',
      title: '4. File map: which file does what',
      blocks: [
        {
          type: 'p',
          text: "Paths are relative to /Users/madhur/Desktop/batch24-marmon. Line ranges were read at commit 69d3171 and drift when files change. Descriptions of what each component does are in section 2; this table says where it lives.",
        },
        {
          type: 'table',
          caption: 'backend/app/agent/ (the v3 agent)',
          head: ['Path', 'Responsibility', 'Key names'],
          rows: [
            ['agent/loop.py (215 lines)', 'State machine, step execution, blend, confidence', 'run 72-86, _allowed 91-102, _execute 108-142, _call_llm 144-160, _critique 167-182, _blend 184-199, _finalize 201-215'],
            ['agent/critic.py (45)', 'Accept or reject a candidate', 'critique 23-45, the three threshold constants'],
            ['agent/breaker.py (35), singleflight.py (35)', 'Circuit breaker; request coalescing', 'CircuitBreaker, SingleFlight.do'],
            ['agent/planner.py (53), factory.py (41)', 'Next-action choice; the only place provider names are resolved', 'RulePlanner, LLMPlanner, build_agent'],
            ['agent/history.py (20), types.py (42)', 'Rating filter then ranking; shared dataclasses and Provider Protocol', 'select_history, PredictionContext'],
            ['agent/telemetry.py (62), stats.py (46)', 'Agent, cache and HTTP metrics plus span helper; rolling 1,000-request stats', 'agent_steps_total, cache_events_total, span, StatsCollector'],
            ['agent/synthetic.py (180)', 'Synthetic recipes, sessions, eval cases', 'ideal_phases, _cook, generate_sessions'],
            ['agent/providers/ml.py (122)', 'Regressor features, training, prediction', '_features, train, load_or_train, predict_phases'],
            ['agent/providers/rule.py (57)', 'Last-resort tier: scales the closest past session, or the recipe baseline with no history, by load', '_scale_phase, TIME_EXPONENT 0.67'],
            ['agent/providers/local_llm.py (138)', 'The simulated LLM with injected faults', 'FaultProfile, predict_blocking'],
            ['agent/providers/gemini.py, claude.py', 'Real LLM tiers behind the same Protocol', 'GeminiProvider, ClaudeProvider'],
          ],
        },
        {
          type: 'table',
          caption: 'Serving, data and platform',
          head: ['Path', 'Responsibility', 'Key names'],
          rows: [
            ['app/main.py (165)', 'Wiring, lifespan, latency middleware, /health, /metrics, SPA fallback', 'lifespan, record_http_metrics'],
            ['app/api/predictions.py (403)', 'Prediction route plus history and feedback endpoints', '_load_recipe 30-40, _persist 43-46, create_prediction 49-132'],
            ['app/api/agent.py (36)', 'Live stats and committed evaluation results for the UI', '/api/agent/stats, /results'],
            ['app/services/orchestrator.py (115)', 'Request-level orchestration', 'run 52-61, _compute 63-99, _load_history 101-106'],
            ['app/services/agents/cache_agent.py (102)', 'Two-layer cache', 'get, set, _key, WEIGHT_BUCKET_KG'],
            ['app/services/agents/historical_agent.py (102), similarity_agent.py (30)', 'Rated history query; distance ranking', 'fetch_rated_history, rank_by_similarity'],
            ['app/services/agents/validation_agent.py (24)', 'What the orchestrator calls after the agent: clamp plus outlier check', 'ValidationAgent.validate'],
            ['app/services/validator.py (121)', 'The clamp and outlier logic that ValidationAgent wraps', 'validate_and_clamp_phases, check_outliers'],
            ['app/services/ai_predictor.py (663)', 'The v1 Gemini prompt builder and parser; SDK calls now in a thread', 'predict_phases, _parse_ai_response'],
            ['app/utils/units.py (60)', 'The single place for unit and duration parsing', 'normalize_to_celsius, cooking_time_to_minutes'],
            ['app/core/config.py (65), db.py (24)', 'Every tunable as an env var; engine and pool settings', 'Settings, pool_size, pool_pre_ping'],
            ['app/core/metrics.py (13)', 'The two request-level metrics: chefpulse_predictions_total and chefpulse_prediction_latency_ms', 'predictions_total, prediction_latency_ms'],
            ['app/core/auth.py, rate_limit.py', 'Optional API key (constant-time compare); per-IP limiter', 'require_api_key, limiter'],
          ],
        },
        {
          type: 'table',
          caption: 'Evidence, infrastructure and frontend',
          head: ['Path', 'Responsibility', 'Key names'],
          rows: [
            ['backend/evalkit/ (run_eval 156, pipelines 130, loadtest 167, v1_orchestrator 82, report 159)', 'Accuracy, ablation, cold start and fault sweep; the systems compared and the scoring; in-process load test; v1 handler reconstruction; RESULTS.md generator', 'run_pair, score, drive, build_v1_app'],
            ['backend/tests/ (11 files, 59 tests)', 'Section 12 lists them', 'test_agent_loop.py, test_concurrency.py'],
            ['Makefile, .github/workflows/ci.yml (32)', 'Reproduce every number; CI definition', 'make metrics; jobs backend, frontend'],
            ['Dockerfile (88), docker-compose.yml, docker-compose.observability.yml', 'Image build and two compose stacks', 'supervisor program backend'],
            ['observability/', 'prometheus.yml, Grafana provisioning, chefpulse.json with 8 panels', 'job_name chefpulse'],
            ['frontend/src/pages, components, services', 'Screens, AgentTracePanel, API clients', 'InsightsPage.tsx, predictionService.ts'],
            ['docs/metrics/, docs/IMPROVEMENTS.md, tasks/todo.md', 'Generated numbers; change ledger; the honest not-done list', 'RESULTS.md, results.local.json'],
          ],
        },
      ],
    },
    {
      id: 'flow-request-cache',
      title: '5. Flow A: a request through the cache and coalescing',
      blocks: [
        {
          type: 'p',
          text: "The route first loads the recipe in a worker thread and releases its database connection (section 7 explains why). It then calls the orchestrator. The orchestrator checks the cache before anything else. On a miss it goes through single-flight, so ten simultaneous requests for the same recipe, weight bucket and piece count cause one computation.",
        },
        {
          type: 'code',
          lang: 'python',
          caption: 'backend/app/services/orchestrator.py, run and _compute (condensed: the context construction and the result dict are shortened)',
          source: `async def run(self, db, recipe, weight, pieces):
    start = time.perf_counter()

    cached = cache_agent.get(recipe.id, weight, pieces)
    if cached is not None:
        return self._finish({**cached, "cache_hit": True}, start)

    key = cache_agent.key_for(recipe.id, weight, pieces)
    result, shared = await self._flight.do(key, lambda: self._compute(db, recipe, weight, pieces))
    return self._finish({**result, "cache_hit": False, "coalesced": shared}, start)

async def _compute(self, db, recipe, weight, pieces):
    baseline = baseline_phases_for(recipe)
    pool = await asyncio.to_thread(self._load_history, db, recipe.id)
    history = select_history(pool, weight, pieces, settings.HISTORICAL_SESSIONS_LIMIT, settings.MIN_GOOD_RATING)
    ctx = PredictionContext(recipe_id=recipe.id, recipe_name=recipe.name, weight=weight, pieces=pieces,
                            baseline_weight=settings.BASELINE_WEIGHT_KG, ..., baseline_phases=baseline, history=history)
    res = await self.agent.run(ctx)
    validated, outliers = self._validation_agent.validate(res.parsed["predicted_phases"], history_flat)
    ...
    # The rule tier is a degraded answer; caching it would outlive the outage that caused it.
    if res.tier in ("llm", "ml"):
        cache_agent.set(recipe.id, weight, pieces, result)
    return result`,
        },
        {
          type: 'code',
          lang: 'python',
          caption: 'backend/app/services/agents/cache_agent.py, key, get and set (condensed: metric and log lines removed)',
          source: `WEIGHT_BUCKET_KG = 0.25

def _key(self, recipe_id, weight, pieces):
    bucket = round(weight / WEIGHT_BUCKET_KG) * WEIGHT_BUCKET_KG
    return f"{self._ns}:{recipe_id}:{bucket:.2f}:{pieces}"

def get(self, recipe_id, weight, pieces):
    key = self._key(recipe_id, weight, pieces)
    cached = self._cache.get(key)          # L1: cachetools.TTLCache(maxsize=512, ttl=600)
    if cached is not None:
        return cached
    cached = self._redis_get(key)          # L2: returns None on any Redis error
    if cached is not None:
        self._cache[key] = cached          # promote so the next lookup stays in-process
        return cached
    return None

def set(self, recipe_id, weight, pieces, value):
    key = self._key(recipe_id, weight, pieces)
    self._cache[key] = value
    if self._redis is not None:
        try:
            self._redis.setex(key, self._ttl, json.dumps(value, default=str))
        except Exception as e:             # a cache outage must never fail a prediction
            logger.warning(f"redis set failed: {e}")`,
        },
        {
          type: 'code',
          lang: 'python',
          caption: 'backend/app/agent/singleflight.py, the whole class (lines 14-35)',
          source: `class SingleFlight:
    def __init__(self):
        self._inflight: dict[str, asyncio.Future] = {}

    async def do(self, key, fn):
        """Returns (result, shared). \`shared\` is True for followers."""
        existing = self._inflight.get(key)
        if existing is not None:
            coalesced_requests_total.inc()
            return await asyncio.shield(existing), True
        fut = asyncio.get_running_loop().create_future()
        self._inflight[key] = fut
        try:
            result = await fn()
            fut.set_result(result)
            return result, False
        except BaseException as e:
            fut.set_exception(e)
            fut.exception()  # mark retrieved so a leader-only failure does not log "never retrieved"
            raise
        finally:
            self._inflight.pop(key, None)`,
        },
        {
          type: 'list',
          items: [
            'The cache key is recipe id, weight rounded to the nearest 0.25 kg, and the exact piece count. 0.75 kg and 0.77 kg share an entry; 0.75 and 1.0 do not.',
            'L1 is an in-process TTL cache; L2 is Redis with SETEX and the same 600 second TTL. A Redis hit is copied into L1. Any Redis exception is logged and counted, never raised.',
            'Followers await the leader through asyncio.shield, so one cancelled follower does not cancel the shared computation. If the leader fails, followers receive the same exception (a test, test_singleflight_shares_failures_with_followers_and_then_recovers, covers this).',
            'Only llm and ml answers are cached. A rule answer means the better tiers were down, and caching it would keep serving the degraded answer for 10 minutes after recovery.',
          ],
        },
        {
          type: 'callout',
          tone: 'practice',
          title: 'How to say it',
          text: "The cache and the coalescing solve different problems. The cache stops repeat requests across time. Single-flight stops repeat requests at the same instant, before the first answer exists to cache, which is the stampede case. In the load test, 77 percent of requests were cache hits and 32 more shared an in-flight computation (simulated LLM, assumed Zipf traffic).",
        },
      ],
    },
    {
      id: 'flow-agent',
      title: '6. Flow B: the agent loop, prior, critic, failover, breaker, blend',
      blocks: [
        {
          type: 'p',
          text: "The agent is a loop of at most 12 steps. Each step computes the legal actions from the state, a planner picks one, and the loop executes it. The default planner takes the first legal action, so the default is a deterministic state machine. An LLM planner exists (PLANNER=llm) but can only choose among legal actions and falls back to the rules on an unusable reply. The model never calls tools through function calling; the 'tools' are six internal actions: compute_prior, call_llm, retry_llm, critique, call_ml and call_rule.",
        },
        {
          type: 'code',
          lang: 'python',
          caption: 'backend/app/agent/loop.py lines 72-102, the loop and the legal-action rules (verbatim)',
          source: `async def run(self, ctx: PredictionContext) -> AgentResult:
    st = _State()
    with span("agent.run", recipe_id=ctx.recipe_id, weight=ctx.weight):
        for _ in range(MAX_STEPS):
            allowed = self._allowed(st)
            action = await self.planner.choose(self._summary(st), allowed)
            if action not in allowed:
                action = allowed[0]
            if action == "finalize":
                return self._finalize(st)
            await self._execute(action, ctx, st)
        # The step budget is a hard stop; the rule tier cannot fail.
        await self._execute("call_rule", ctx, st)
        st.accepted = True
        return self._finalize(st)

def _llm_available(self, st: _State) -> bool:
    return self.llm is not None and self.breaker.allow() and st.llm_attempts <= self.max_retries

def _allowed(self, st: _State) -> list[str]:
    if st.accepted:
        return ["finalize"]
    if not st.prior_tried:
        return ["compute_prior"]
    if st.candidate is not None and not st.critiqued:
        return ["critique"]
    if st.ml_tried:
        return ["call_rule"]
    if self._llm_available(st):
        return ["call_llm" if st.llm_attempts == 0 else "retry_llm", "call_ml"]
    return ["call_ml"]`,
        },
        {
          type: 'p',
          text: "Read _allowed top to bottom as the whole policy. The prior comes first; a fresh candidate must be critiqued before anything else; if the regressor was tried and rejected, only the rule tier is left. Otherwise, while the LLM is available (provider exists, breaker not open, at most 3 calls), the first legal action is the LLM, so the rule planner always prefers it. With the LLM unavailable, the only move is the regressor.",
        },
        {
          type: 'code',
          lang: 'python',
          caption: 'backend/app/agent/providers/ml.py, the regressor prior (condensed: lines 26-36, 59-65 and 85-102, imports and the model cache removed)',
          source: `TARGETS = ("log_duration", "temp_delta", "fan_delta", "humidity_delta")

def _features(weight, pieces, baseline_weight, phase, idx, n_phases):
    return [
        math.log2(max(weight, 0.05) / baseline_weight),
        pieces / max(weight * synthetic.PIECES_PER_KG, 0.1),
        idx, n_phases,
        phase["temperature"], phase["duration"], phase["fan_speed"], phase["humidity"],
    ]

def train(sessions=None, seed=11):
    sessions = sessions if sessions is not None else synthetic.generate_sessions(4000, seed=7)
    X, Y = build_training_matrix(sessions)      # only sessions with rating >= 4
    return [
        GradientBoostingRegressor(n_estimators=120, max_depth=3, learning_rate=0.1, random_state=seed).fit(X, Y[:, j])
        for j in range(len(TARGETS))
    ]

def predict_phases(models, ctx):
    ...
    ld, dt, df, dh = (m.predict(X) for m in models)
    out.append({
        "temperature": int(round(max(50, min(250, b["temperature"] + dt[i])))),
        "duration": int(max(1, round(b["duration"] * math.exp(ld[i])))),
        ...})`,
        },
        {
          type: 'p',
          text: "The regressor predicts adjustments to the recipe baseline (log duration ratio, and deltas for temperature, fan and humidity), one GradientBoostingRegressor per target because the scikit-learn class is single-output. It trains on 4,000 synthetic sessions with a rating of 4 or more, is cached in data/ml_model.joblib (git-ignored), and loads in a worker thread at startup so the first request does not pay for training.",
        },
        {
          type: 'code',
          lang: 'python',
          caption: 'backend/app/agent/critic.py lines 12-45 (condensed: the message strings are shortened)',
          source: `TEMP_RANGE, HUM_RANGE, FAN_RANGE, DUR_RANGE = (50, 250), (0, 100), (1, 5), (1, 480)
MAX_TEMP_DIVERGENCE_C = 25
DURATION_RATIO_BOUNDS = (0.6, 1.6)

def critique(phases, expected_phase_count, prior):
    issues = []
    if len(phases) != expected_phase_count:
        issues.append(Issue("phase_count", ...))
    for p in phases:
        for key, (lo, hi) in (("temperature", TEMP_RANGE), ("humidity", HUM_RANGE),
                              ("fan_speed", FAN_RANGE), ("duration", DUR_RANGE)):
            v = p.get(key)
            if not isinstance(v, (int, float)) or not lo <= v <= hi:
                issues.append(Issue("range", ...))
    if prior and not issues:
        for p, q in zip(phases, prior):
            if abs(p["temperature"] - q["temperature"]) > MAX_TEMP_DIVERGENCE_C:
                issues.append(Issue("prior_divergence", ...))
            ratio = p["duration"] / max(q["duration"], 1)
            if not DURATION_RATIO_BOUNDS[0] <= ratio <= DURATION_RATIO_BOUNDS[1]:
                issues.append(Issue("prior_divergence", ...))
    return issues`,
        },
        {
          type: 'p',
          text: "The critic has two layers. Structure and range checks catch malformed output and unit mistakes (a fan level of 80, a Fahrenheit temperature). The prior check catches what a clamp cannot: an in-range but wrong answer, such as a duration 2.6 times the expected time. It runs only when structure is clean and only on LLM answers (loop.py line 170 passes prior=None for the ML and rule tiers, so an answer is never judged against itself). Rejection messages become feedback in the next prompt. The thresholds (25 C, 0.6 to 1.6) are judgement, not tuned.",
        },
        {
          type: 'code',
          lang: 'python',
          caption: 'backend/app/agent/loop.py lines 144-160 and backend/app/agent/breaker.py lines 7-35 (condensed: telemetry lines removed from _call_llm)',
          source: `async def _call_llm(self, ctx, st):
    st.llm_attempts += 1
    try:
        res = await asyncio.wait_for(self.llm.predict(ctx, st.feedback or None), self.timeout_s)  # 8.0 s
    except asyncio.TimeoutError as e:
        self._llm_failed(name); st.candidate = None
        raise ProviderError("timeout") from e
    except ProviderError:
        self._llm_failed(name); st.candidate = None
        raise
    self.breaker.record_success()
    st.candidate, st.candidate_provider, st.critiqued = res, self.llm, False

class CircuitBreaker:
    def __init__(self, failure_threshold=5, cooldown_s=30.0, clock=time.monotonic): ...

    @property
    def state(self):
        if self._opened_at is None:
            return self.CLOSED
        if self._clock() - self._opened_at >= self._cooldown:
            return self.HALF_OPEN
        return self.OPEN

    def allow(self):            # half-open lets calls through; it is not limited to one probe
        return self.state != self.OPEN

    def record_success(self):
        self._failures = 0
        self._opened_at = None

    def record_failure(self):
        self._failures += 1
        if self.state == self.HALF_OPEN or self._failures >= self._threshold:
            self._opened_at = self._clock()`,
        },
        {
          type: 'p',
          text: "Provider failures (timeout, malformed JSON, an SDK error wrapped as ProviderError) count toward the breaker. Critic rejections do not: the call worked and the content was bad, so the agent retries with feedback. Five consecutive hard failures open the breaker for 30 seconds and the loop goes straight to the regressor. Unlike Fowler's description, half-open here lets every call through after the cooldown rather than one trial, and the state is per process.",
        },
        {
          type: 'code',
          lang: 'python',
          caption: 'backend/app/agent/loop.py lines 184-215, blend and confidence (condensed: the blend lists are shortened to the temperature and duration fields)',
          source: `def _blend(self, phases, prior):
    """Model averaging: pull an accepted LLM answer toward the regressor prior."""
    w = self.prior_blend                                  # PRIOR_BLEND = 0.5
    mix = lambda a, b: a * (1 - w) + b * w
    return [{"phase_number": p["phase_number"],
             "temperature": int(round(mix(p["temperature"], q["temperature"]))),
             "duration": max(1, int(round(mix(p["duration"], q["duration"])))),
             ...}
            for p, q in zip(phases, prior)]

def _finalize(self, st):
    provider = st.candidate_provider
    parsed = dict(st.candidate["parsed"])
    if provider.tier == "llm" and self.prior_blend and st.prior:
        parsed["predicted_phases"] = self._blend(parsed["predicted_phases"], st.prior)
    retries = max(0, st.llm_attempts - 1)
    ...
    # Needing retries or a failover is evidence the answer is less trustworthy.
    if provider.tier == "llm" and (retries or st.issues_seen):
        idx = max(0, idx - 1)`,
        },
        {
          type: 'callout',
          tone: 'example',
          title: 'Worked trace: a rejected answer and a retry',
          text: "A heavy load arrives. compute_prior gives the regressor program. call_llm returns a program with fan_speed 80 (a simulated schema fault). critique returns one range issue, so the candidate is dropped and the message becomes feedback. The loop now allows retry_llm or call_ml; the rule planner takes the first, retry_llm, which re-prompts with the message. The second answer passes critique, and finalize blends it 50/50 with the prior (appending a blend step to the trace) and lowers confidence one level because a retry was needed. The trace the UI shows is: compute_prior, call_llm, critique (fail), retry_llm, critique (pass), blend. tests/test_agent_loop.py::test_retries_with_critic_feedback_then_accepts asserts the source is llm, retries is 1, the second prompt received feedback containing fan_speed, and confidence is medium. It does not assert the step order; the order above is read from loop.py.",
        },
        {
          type: 'callout',
          tone: 'practice',
          title: 'Honest framing of the word agent',
          text: "Say 'a bounded agent loop with a deterministic policy by default, and an optional LLM planner restricted to legal moves'. Do not say the LLM decides when to call tools. The loop, not the model, decides which actions are legal, so a bad model cannot skip validation or loop forever.",
        },
      ],
    },
    {
      id: 'flow-concurrency',
      title: '7. Flow C: off the event loop, and the connection-pool deadlock',
      blocks: [
        {
          type: 'p',
          text: "Two separate problems, both found by concurrent load. First, a synchronous call inside async def blocks the one thread serving every request (FastAPI runs async def path operations directly on the event loop). v1 called the Gemini SDK synchronously there, so 32 requests in flight each waited behind the others. Second, the database pool, below.",
        },
        {
          type: 'code',
          lang: 'python',
          caption: 'backend/app/agent/providers/local_llm.py lines 97-98 and backend/app/services/ai_predictor.py lines 219-220 (the two ways an LLM call is moved to a worker thread)',
          source: `# simulated provider
async def predict(self, ctx, feedback=None):
    return await asyncio.to_thread(self.predict_blocking, ctx, feedback)

# Gemini (v1 prompt builder), after the 2026-12-14 fix
response = await asyncio.to_thread(
    self.model.generate_content, prompt, generation_config=generation_config
)`,
        },
        {
          type: 'p',
          text: "Claude uses the SDK's async client, so it needs no thread. A hole worth knowing: the Gemini provider was still blocking until the interview guide was being written, and the fix commit says so. The test that covers it, tests/test_gemini_nonblocking.py, runs five 0.2 second fake calls concurrently and asserts the total is under 0.6 seconds, because serial calls would take 1.0 second.",
        },
        {
          type: 'p',
          text: "The deadlock: the old route kept its pooled connection across the slow await, a burst used every connection, and the next requests waited on pool checkout, a synchronous wait that blocked the event loop itself, so the holders could never resume to release. SQLAlchemy's QueuePool defaults are 5 plus 10 overflow with a 30 second timeout (from its documentation). The fix holds a connection only while using it.",
        },
        {
          type: 'code',
          lang: 'python',
          caption: 'backend/app/api/predictions.py lines 30-40 and backend/app/services/orchestrator.py lines 101-106 (verbatim, comments and docstrings kept)',
          source: `def _load_recipe(db: Session, recipe_id: int):
    """Fetch the recipe with its phases, then give the connection back before any await.

    Holding a pooled connection across the LLM call let a burst of requests exhaust the
    pool; the waiters then blocked the event loop and the holders could never resume.
    """
    recipe = db.query(Recipe).options(selectinload(Recipe.phases)).filter(Recipe.id == recipe_id).first()
    if recipe is not None:
        db.expunge_all()  # keep the loaded recipe usable after the transaction ends
    db.rollback()
    return recipe

# in the route:  recipe = await asyncio.to_thread(_load_recipe, db, body.recipe_id)

@staticmethod
def _load_history(db, recipe_id):
    try:
        return fetch_rated_history(db, recipe_id, settings.HISTORY_CANDIDATE_POOL)
    finally:
        db.rollback()  # release the connection before the (slow) agent call`,
        },
        {
          type: 'code',
          lang: 'python',
          caption: 'backend/tests/test_concurrency.py (condensed: the seeding and the SlowAgent stub are omitted)',
          source: `engine = create_engine(f"sqlite:///{tmp_path/'c.db'}", connect_args={"check_same_thread": False},
                       pool_size=2, max_overflow=0, pool_timeout=3)
...
bodies = [{"recipe_id": recipe_id, "weight": 1.0 + i, "pieces": 6 + i} for i in range(12)]
resps = await asyncio.wait_for(
    asyncio.gather(*(c.post("/api/predictions/", json=b) for b in bodies)), timeout=20)
assert [r.status_code for r in resps] == [200] * 12`,
        },
        {
          type: 'list',
          items: [
            'The regression test uses a 2-connection pool and 12 concurrent requests with a fake agent that sleeps 50 ms. Before the fix this combination hung; the test would hit its 20 second timeout. The ledger records that this test failed first and then passed.',
            'The DB work moved into asyncio.to_thread, so SQLAlchemy checkout waits in a worker thread instead of on the event loop. db.py now also sets pool_pre_ping, pool_timeout 10, and pool size and overflow from settings (10 and 20 by default). The v1 db.py passed no pool arguments, so it ran on the SQLAlchemy defaults of 5 and 10; the explicit settings came with the fix.',
            'SQLite needs check_same_thread=False because a worker thread now touches a session created on the loop thread (db.py comment).',
          ],
        },
        {
          type: 'callout',
          tone: 'practice',
          title: 'The one-sentence root cause',
          text: "Say: 'Requests held pooled connections across a slow await until the pool was exhausted; the waiters blocked the event loop, so the holders could never resume to release them. The fix was never to hold a connection across an await. The regression test uses a 2-connection pool and 12 requests, and it failed first.' The detail that makes it credible is that it surfaced because the load test hung. v1 passed no pool arguments to create_engine, so it ran on SQLAlchemy defaults of 5 plus 10 overflow; the 10 plus 20 settings arrived with the fix.",
        },
      ],
    },
    {
      id: 'flow-data-bugs',
      title: '8. Flow D: the unit and duration bugs',
      blocks: [
        {
          type: 'p',
          text: "The recipe JSON stores chamber temperature as a bare number. The values are Fahrenheit throughout (338, 399 and so on) but the column is named chamber_temperature, so every consumer guessed, and v1 guessed in three places with 'above 300 is Fahrenheit'. The oven cannot exceed 250 C, so anything above 250 must be Fahrenheit; the 300 threshold let 251 to 300 through as Celsius, which misread four seed recipes (266, 284 and 293 F per the ledger).",
        },
        {
          type: 'code',
          lang: 'python',
          caption: 'backend/app/utils/units.py lines 17-60 (condensed: the long docstrings are shortened)',
          source: `# The oven cannot exceed 250 C, so anything above is necessarily Fahrenheit. v1 used 300,
# which silently treated 251-300 (e.g. 266/284/293 F in four seed recipes) as impossible Celsius.
FAHRENHEIT_THRESHOLD = 250

def fahrenheit_to_celsius(value):    # explicit conversion for the manufacturer recipe JSON
    return round((value - 32) * 5 / 9)

def normalize_to_celsius(value):
    """Best-effort heuristic, not a guarantee: cannot tell 305 C from 305 F."""
    if value is None:
        return None
    if value > FAHRENHEIT_THRESHOLD:
        return round((value - 32) * 5 / 9)
    return value

def cooking_time_to_minutes(value):
    """Parse "HH:MM:SS" (or int minutes) into minutes."""
    if isinstance(value, (int, float)):
        return int(value)
    if isinstance(value, str) and ":" in value:
        parts = value.split(":")
        if len(parts) == 3:
            h, m, sec = (int(p) for p in parts)
            minutes = h * 60 + m + (1 if sec >= 30 else 0)
            # A non-zero duration must never collapse to 0 minutes.
            return max(minutes, 1) if (h or m or sec) else 0
    raise ValueError(f"Cannot parse cooking_time value: {value!r}")`,
        },
        {
          type: 'table',
          caption: 'The two data bugs and their status',
          head: ['Bug', 'Cause', 'Fix', 'Test', 'Still open'],
          rows: [
            ['Fahrenheit misread as Celsius (4 of 11 recipes)', 'Threshold 300 instead of 250', 'Threshold 250; seeding now converts (a live run had shown a 247 C stewed rabbit); explicit conversion in the synthetic loader', 'tests/test_units.py (12 tests)', 'In the database path, 212 to 250 F values (CF_54, CF_55 at 212, CF_61 at 248) are still read as Celsius because the heuristic cannot tell them apart'],
            ['Duration 00:00:20 parsed as 0 minutes (2 recipes)', 'The parser discarded seconds', 'Round seconds, and never let a non-zero duration collapse to 0', 'test_cooking_time_seconds_are_not_dropped', 'Seconds under 30 round down, so a 20 s phase becomes 1 minute through the max(.., 1) rule'],
          ],
        },
        {
          type: 'callout',
          tone: 'warning',
          title: 'Do not say the unit problem is solved',
          text: "The code comment says the heuristic is not a guarantee. The structural fix, an explicit unit column, needs a migration and was not done. Say: found, reduced to one tested function, one class of error removed, structural fix identified. The ledger records tests failing first for the pool deadlock, the seed bug and the Gemini fix, but not for the units and duration tests, so do not claim it for those two.",
        },
      ],
    },
    {
      id: 'flow-observability-ci',
      title: '9. Flow E: observability, the compose stack and CI',
      blocks: [
        {
          type: 'p',
          text: "Agent, cache, breaker and HTTP metrics are defined in app/agent/telemetry.py and incremented where events happen. The two request-level metrics, chefpulse_predictions_total and chefpulse_prediction_latency_ms, live in app/core/metrics.py and are recorded by the orchestrator. A middleware in main.py records every HTTP request using the route template as the label, so /recipes/1 and /recipes/2 share one series and label cardinality stays bounded. /metrics returns prometheus_client's text format.",
        },
        {
          type: 'code',
          lang: 'python',
          caption: 'backend/app/agent/telemetry.py lines 13-33 and 51-62 (condensed: five of the twelve metrics shown)',
          source: `agent_steps_total = Counter("chefpulse_agent_steps_total", "Agent steps executed", ["step", "ok"])
agent_step_latency_ms = Histogram("chefpulse_agent_step_latency_ms", "Latency per agent step", ["step"],
    buckets=[1, 2, 5, 10, 25, 50, 100, 250, 500, 1000, 2500, 5000])
critic_issues_total = Counter("chefpulse_critic_issues_total", "Critic issues found", ["kind"])
breaker_state = Gauge("chefpulse_breaker_open", "1 when the provider circuit is open", ["provider"])
cache_events_total = Counter("chefpulse_cache_events_total", "Cache lookups", ["layer", "result"])

tracer = trace.get_tracer("chefpulse.agent")

def configure_tracing():
    """Print spans to stdout when OTEL_CONSOLE=1. Real exporters are wired by env in the SDK."""
    if os.environ.get("OTEL_CONSOLE") != "1":
        return
    provider = TracerProvider()
    provider.add_span_processor(BatchSpanProcessor(ConsoleSpanExporter()))
    trace.set_tracer_provider(provider)`,
        },
        {
          type: 'code',
          lang: 'yaml',
          caption: 'observability/prometheus.yml, docker-compose.observability.yml (condensed: the volumes and Grafana auth lines removed), and the dashboard queries from observability/grafana/dashboards/chefpulse.json',
          source: `# prometheus.yml
global: { scrape_interval: 5s }
scrape_configs:
  - job_name: chefpulse
    metrics_path: /metrics
    static_configs: [{ targets: ["app:8000"] }]

# docker-compose.observability.yml
services:
  app:        { build: ., ports: ["8000:8000"], environment: { REDIS_URL: "redis://redis:6379/0", LLM_PROVIDER: local } }
  redis:      { image: redis:7-alpine }
  prometheus: { image: prom/prometheus:latest, ports: ["9090:9090"] }
  grafana:    { image: grafana/grafana:latest, ports: ["3000:3000"] }

# dashboard panel queries (8 panels)
histogram_quantile(0.95, sum(rate(chefpulse_prediction_latency_ms_bucket[1m])) by (le))
sum(rate(chefpulse_predictions_total{cache_hit="true"}[1m])) / sum(rate(chefpulse_predictions_total[1m]))
sum(rate(chefpulse_critic_issues_total[5m])) by (kind)
max(chefpulse_breaker_open)`,
        },
        {
          type: 'code',
          lang: 'yaml',
          caption: '.github/workflows/ci.yml (the whole file, condensed to one line per step; the comment on tsc is in the original)',
          source: `on: { pull_request: {}, push: { branches: [main] } }
jobs:
  backend:
    env: { DATABASE_URL: "sqlite:///./ci.db", SIM_FAULT_SCALE: "0" }
    steps:
      - setup-python 3.12 (pip cache)
      - pip install -r requirements.txt
      - pytest tests -q --cov=app --cov-fail-under=70
      - python -m evalkit.run_eval --provider local --cases 300   # "Eval smoke (accuracy must not regress)"
  frontend:
    steps:
      - setup-node 20, npm ci
      # tsc is not run: tsconfig.app.json sets ignoreDeprecations "6.0", which TypeScript 5.9 rejects.
      - npm run build`,
        },
        {
          type: 'list',
          items: [
            'OpenTelemetry: every agent step is wrapped in a span, but spans go nowhere unless OTEL_CONSOLE=1 installs a console exporter. The docstring mentions OTEL_EXPORTER_OTLP_ENDPOINT, but requirements.txt has no OTLP exporter package and no code configures one. Say spans are instrumented and console-exportable; do not say traces are shipped to a backend.',
            'CI has two details to know. The coverage floor is 70 percent and measured coverage is 72.8, so the margin is small. The eval smoke step runs 300 cases with faults off (SIM_FAULT_SCALE 0) and run_eval.py has no assertion or exit code on accuracy, so the step proves the harness runs, not that accuracy has not regressed, despite its name.',
          ],
        },
        {
          type: 'callout',
          tone: 'warning',
          title: 'What has actually been run',
          text: "docs/IMPROVEMENTS.md and tasks/todo.md say the Docker, Prometheus and Grafana files were never run, Redis was exercised only through fakeredis, the dashboard JSON was only validated as JSON, and CI had not run on GitHub; the 12 v2 and v3 commits are ahead of origin/main. Describe the stack as built and instrumented, not deployed.",
        },
      ],
    },
    {
      id: 'evaluation-numbers',
      title: '10. The benchmark and the numbers: how each is computed',
      blocks: [
        {
          type: 'p',
          text: "There is no real labelled dataset and no real-model run. The generator applies a heat-transfer rule of thumb (time proportional to mass to the power 0.67, temperature lowered for heavy loads, fan and humidity adjusted) to the 11 real recipes to define the ideal program for any load. Synthetic chefs add noise: 70 percent careful (small noise), 30 percent careless (large noise, some gross mistakes). The rating comes from the size of each session's noise; careful sessions are floored at 4 and careless ones capped at 3 (synthetic.py lines 107-111). The regressor trains on 4,000 such sessions; the evaluation scores 2,000 other loads against the noise-free ideal.",
        },
        {
          type: 'code',
          lang: 'python',
          caption: 'backend/app/agent/synthetic.py lines 61-80 and backend/evalkit/pipelines.py lines 109-125 (condensed: dict-building lines shortened)',
          source: `def ideal_phases(base_phases, weight, pieces):
    """The noise-free 'right answer' for a load, used only for scoring."""
    ratio = max(weight, 0.05) / BASELINE_KG                       # 2.0 kg
    density = pieces / max(weight * PIECES_PER_KG, 0.1)           # 6 pieces per kg
    for p in base_phases:
        duration = p["duration"] * ratio**TIME_EXPONENT * (1 + 0.08 * _clamp(density - 1, -0.5, 0.5))
        temperature = p["temperature"] - _clamp(7 * math.log2(ratio), -10, 20)
        fan = p["fan_speed"] + round(1.2 * math.log2(ratio))
        humidity = p["humidity"] + 6 * math.log2(ratio)
        ...

def score(pred, ideal):
    ...
    return {
        "within_tol": float(max(dt) <= 10 and max(dr) <= 0.15 and max(df) <= 1),
        "gross_error": float(max(dt) > 30 or max(dr) > 0.5),
        ...}`,
        },
        {
          type: 'p',
          text: "Within tolerance means every phase has temperature within 10 C, duration within 15 percent and fan within one step. Gross error means any phase more than 30 C or 50 percent off. Both are the author's definitions. The simulated LLM scales history with a slightly wrong exponent (0.75 against the true 0.67), adds noise, and injects faults at stated rates: malformed JSON 6 percent, schema violation 5, missing phase 3, timeout 3, plausible nonsense 4, 21 percent of calls in total.",
        },
        {
          type: 'table',
          caption: 'Every number on the resume against the claims register (all SYNTHETIC evaluation with a SIMULATED LLM)',
          head: ['Resume wording', 'Register ID and value', 'Verdict', 'How it is computed'],
          rows: [
            ['gross errors from 5.7% to 0%', 'A3: 5.7% to 0.0%', 'Matches', 'Share of the 2,000 cases where any phase is over 30 C or 50 percent off, baseline against v3'],
            ['in-tolerance 78.5% to 99.1% on a 2,000-load benchmark', 'A1, A2, A12: 78.5, 99.1; 2,000 cases, 4,000 training sessions', 'Matches; synthetic, and the resume does not say so', 'Share of cases with every phase inside tolerance; standard error about 0.21 points (T4)'],
            ['held 99% accuracy under 3x injected LLM faults', 'A11: 99.2% at 3x', 'Matches, with caveats (box below)', 'Fault profile times 3, so 63 percent of simulated calls are faulty; 1,000 cases, not 2,000'],
            ['where the previous design fell to 61%', 'A11: 60.8% at 3x', 'Matches (rounds to 61)', 'Same sweep; standard error about 1.5 points (arithmetic)'],
            ['throughput up 24 to 30x', 'L1: 29.6, 24.9, 23.7 (mean 26.1)', 'Matches; the low end 23.7 rounds up to 24', 'v3 req/s over baseline req/s; 400 requests, 32 concurrent, three runs'],
            ['p95 latency from about 7 s to 0.5 s', 'L2: 5.9 to 8.4 s; L3: 0.49 to 0.60 s', 'Roughly matches; 0.5 is the low end', 'Means of the three runs: about 6.9 s and 0.55 s. Say 0.5 to 0.6 s'],
            ['reducing LLM calls by about 80%', 'L4: 72 to 77 calls for 400 requests', 'Matches', '1 - 72/400 = 82 percent, 1 - 77/400 = 80.8 percent; depends on the 76 to 77 percent hit rate and the assumed Zipf traffic'],
            ['59 tests', 'Q1: 59', 'Matches', '59 test functions counted across 11 files; the register used pytest --collect-only'],
            ['73% coverage', 'Q2: 72.8% (1451 of 1993)', 'Matches (rounds to 73)', 'Line coverage of backend/app from coverage.json'],
            ['Interviewed professional chefs to define requirements', 'Not in the repo', 'Cannot verify here', 'Confirm: who, how many, what changed in the design because of it'],
          ],
        },
        {
          type: 'table',
          caption: 'The ablation ladder (2,000 cases, SYNTHETIC data, SIMULATED LLM, 1x faults; register A1 to A9)',
          head: ['System', 'In tolerance', 'Gross errors', 'Temp MAE (C)', 'What it adds'],
          rows: [
            ['Baseline: last-5 history, one call, clamp', '78.5%', '5.7%', '3.329', 'The v1 plus v2 behaviour'],
            ['+ rated, similarity-ranked history', '91.4%', '5.4%', '2.706', 'Learn only from well-rated sessions, closest loads first'],
            ['Agent only, recent history', '85.7%', '0.0%', '2.537', 'Critic, retries, failover (gross errors vanish)'],
            ['Agent + rated history, no blend', '98.2%', '0.0%', '1.935', 'Both changes together'],
            ['v3: agent + rated history + prior blend', '99.1%', '0.0%', '0.992', 'Blend 0.5 with the regressor'],
            ['Reference: regressor alone, no LLM', '99.1%', '0.0%', '0.227', 'Circular on this data'],
          ],
        },
        {
          type: 'callout',
          tone: 'warning',
          title: 'The caveats, stated once: they apply to every number in this guide',
          text: "All accuracy and load figures come from SYNTHETIC data and a SIMULATED LLM: behaviour under stated assumptions, not real-world accuracy. First, the regressor alone scores 99.1 percent on this data, the same as v3, because the data follows a smooth law it can learn (register A9, circular). Second, in the 3x fault run (results.local.json, v3 row) 998 of 1,000 answers came from the ml tier and 2 from the llm tier, at 1.8 LLM calls per 100 requests, so 99 percent at 3x is the regressor answering after failover. That shows the failover path ends on a good tier, not that the LLM-plus-critic path holds 99 percent. Inferred, not instrumented: the eval has no real latency, so once the breaker trips its 30 second cooldown outlasts the run. Other sections point here.",
        },
        {
          type: 'table',
          caption: 'Serving numbers (400 requests, concurrency 32, SIMULATED 150 ms median LLM, in-process; register L1 to L6)',
          head: ['Variant', 'Req/s', 'p50', 'p95', 'LLM calls', 'What it isolates'],
          rows: [
            ['Baseline: blocking call on the loop, no cache (run 3)', '5.8', '5,427 ms', '5,877 ms', '400', 'The v1 behaviour reconstructed in evalkit/v1_orchestrator.py'],
            ['v3 without cache: worker thread only (run 3)', '52.6', '545 ms', '894 ms', '495', 'The off-the-loop fix alone: about 9x'],
            ['v3: thread + cache + coalescing (run 3)', '137.5', '137 ms', '565 ms', '75', '23.7x; cache hit rate 77.25 percent, 32 coalesced'],
          ],
        },
        {
          type: 'code',
          lang: 'text',
          caption: 'Sanity arithmetic from the register (T1, T2) plus a check of the baseline rate',
          source: `Little's law, baseline run 1:   L = lambda x W
    32 in flight / 5.9 req/s = 5.42 s   vs measured p50 5.40 s     (register T1)
    150 ms median simulated model plus DB and framework; the loop serves one request at a time
Expected LLM calls per request:  1 + p + p^2 with p = 0.21 = 1.254   vs measured 1.248 to 1.256   (T2)`,
        },
        {
          type: 'list',
          items: [
            'The load test runs the FastAPI app in the same process through httpx.ASGITransport. There is no network, no real server and no lifespan, so the app startup, and with it the Redis attachment, never run in it. The L2 Redis layer did not contribute to the 77 percent hit rate; it is the in-process cache.',
            'The "before" is a reconstruction (build_v1_app) of the v1 handler, not the original code run. The commit message calls it faithful; the file docstring says it behaves like the committed v1 handler. Say reconstruction.',
            'The rate limiter is disabled in the load test (limiter.enabled = False). In production the route allows 30 requests per minute per IP, so 137 requests per second never reaches one app from one client.',
          ],
        },
      ],
    },
    {
      id: 'trade-offs',
      title: '11. Trade-offs made',
      blocks: [
        {
          type: 'p',
          text: "Rows marked inferred come from code and comments, not from a recorded decision. The 'how to say it' column is wording you can use; adjust it if the real reasoning was different.",
        },
        {
          type: 'table',
          head: ['Decision', 'Chosen', 'Alternative', 'Cost or what was given up', 'How to say it'],
          rows: [
            ['Who controls the loop', 'Deterministic state machine; planner picks among legal actions only (stated in planner.py docstring)', 'Free-form LLM tool use', 'The model cannot discover a better plan; 12-step hard stop', 'Bounded by design: a bad model cannot skip validation or loop forever'],
            ['Critic strictness', 'Reject and re-prompt, then fail over; thresholds 25 C and 0.6 to 1.6x chosen by judgement', 'Clamp only (v1)', 'Extra LLM calls: 124.8 per 100 requests against 100 in the 1x eval (simulated). Thresholds untuned', 'A clamp cannot catch a valid-looking wrong answer; the prior can'],
            ['Use a regressor as prior and fallback', 'GradientBoosting on rated sessions', 'LLM only; embeddings', 'Needs enough rated sessions; on real data it may be worse than on the synthetic law', 'An independent cheap estimator lets you judge the expensive one'],
            ['Blend weight', '0.5 (config comment: hedge)', 'Tune it; register notes inverse-variance weight on this data is about 0.99', 'Drags a good LLM answer toward the prior; unvalidated on real data', 'A hedge, not a tuned value'],
            ['Cache granularity', 'Weight buckets of 0.25 kg, exact pieces', 'Exact weight; coarser buckets', 'A bucket can serve a prediction tuned for a slightly different load (code comment names this trade)', 'Hit rate against accuracy, tunable by one constant'],
            ['Cache layers', 'In-process L1 plus optional Redis L2', 'Redis only', 'Sync Redis client called on the event loop with a 0.25 s socket timeout; L2 only tested with fakeredis', 'L1 is the speed, L2 is sharing between replicas'],
            ['Concurrency model', 'Async route, blocking work in threads via asyncio.to_thread', 'Plain def route (FastAPI threadpool); multiple workers', 'The default executor is limited; a timed-out call still occupies a thread (inferred)', 'Moves blocking I/O off the one thread that serves everyone'],
            ['Evidence strategy', 'Synthetic data and simulated LLM, reproducible with make', 'Wait for real data and a real key', 'Numbers cannot be quoted as real-world accuracy', 'Reproducible and honest about what it proves: behaviour under stated assumptions'],
          ],
        },
        {
          type: 'callout',
          tone: 'practice',
          title: 'The trade-off sentence to memorise',
          text: "The architecture trades latency and extra LLM calls for safety, then buys the latency back with threads and a cache. The loop retries and critiques (more calls, in the simulation 1.25 per request), so the serving layer is built to make those calls cheap: they run off the event loop, repeat requests are cached, and simultaneous duplicates are coalesced.",
        },
      ],
    },
    {
      id: 'failure-modes-ops',
      title: '12. Failure modes, testing and operations',
      blocks: [
        {
          type: 'table',
          caption: 'What breaks, how it is detected and what the system does',
          head: ['Failure', 'Detected by', 'System behaviour'],
          rows: [
            ['LLM times out (8 s)', 'asyncio.wait_for raises; provider_calls_total error; breaker count', 'Retry if budget remains, then regressor. The worker thread keeps running to completion because a thread cannot be cancelled (inferred from how threads work, not from the repo)'],
            ['LLM returns valid but wrong values', 'critic_issues_total by kind', 'Re-prompt with the messages; after 2 retries use the regressor'],
            ['Provider is down for a while', 'chefpulse_breaker_open gauge', 'After 5 consecutive hard failures the LLM is skipped for 30 s'],
            ['Regressor output fails the critic', 'critique step with ok false', 'Rule tier, accepted without a check, not cached'],
            ['Redis down or slow', 'cache_events_total layer l2 result error', 'Logged and skipped. The sync call blocks the loop for up to 0.25 s per lookup (socket_timeout in main.py)'],
          ],
        },
        {
          type: 'table',
          caption: 'Tests: 59 test functions in 11 files (SIM_FAULT_SCALE=0 in tests, so the simulated LLM is deterministic)',
          head: ['File', 'Tests', 'What it proves'],
          rows: [
            ['test_agent_loop.py', '10', 'Accept first try, retry with feedback, prior catches plausible nonsense, failover to ML, rule tier, open breaker skips LLM, LLM planner cannot pick illegal action, critic checks, half-open after cooldown, blend pulls toward prior'],
            ['test_agent_components.py', '11', 'Canonical units, ideal-program scaling, deterministic sessions, history selection, regressor monotonic in weight, simulated LLM faults, Claude parsing, Gemini fallback surfaced, single-flight failure sharing, Redis L2 sharing and outage (fakeredis)'],
            ['test_units.py', '12', 'Threshold boundary, Fahrenheit conversion, duration parsing, seconds not dropped'],
            ['test_concurrency.py, test_gemini_nonblocking.py', '1 and 1', 'Pool deadlock regression; Gemini calls overlap'],
          ],
        },
        {
          type: 'list',
          items: [
            'Deployment: a multi-stage Dockerfile builds the SPA (node:18-alpine) and installs Python dependencies (python:3.11-slim) into a final python:3.11-slim image where supervisor runs uvicorn on port 8000. docker-compose.yml pulls madhurcloudevops/ovenly-done-dps:latest. Confirm where this runs, if anywhere.',
            'Coverage is 72.8 percent of backend/app (1451 of 1993 lines). CI enforces 70. Branch coverage is not measured.',
            'Config is environment-driven through pydantic-settings; secrets are meant to come from the environment. The Dockerfile does COPY backend/.env into the image, so a built image contains whatever is in that file. The ledger says a Gemini key and a Neon password are still in git history until rotated.',
            'Reproduce all numbers with make eval, make loadtest, make coverage and make report (make metrics runs all four). make metrics-live needs a Gemini or Anthropic key and adds a real-model section to RESULTS.md; that section currently says pending.',
          ],
        },
        {
          type: 'callout',
          tone: 'practice',
          title: 'Debugging story to keep ready',
          text: "The best story is the pool deadlock, because it shows evidence-first debugging: the load test hung, a stack dump showed waiters blocked on pool checkout on the event loop thread, the cause was a connection held across an await, and a test with 2 connections and 12 requests reproduces it. Second: the Gemini provider was still blocking after the first fix, found while writing documentation and fixed with a test that failed first (1.0 s serial against a 0.6 s ceiling).",
        },
      ],
    },
    {
      id: 'gaps-and-limits',
      title: '13. Known gaps and honest limits',
      blocks: [
        {
          type: 'callout',
          tone: 'warning',
          title: 'The dates: what the git history shows',
          text: "origin/main is at 288af21, dated 26 Nov 2025. The local branch is 12 commits ahead, all dated 11 to 14 Dec 2026: the v2 pipeline, the agent, critic, tiers, cache, coalescing and observability, the eval harness, load test, CI and compose files, and every number in the register. The resume places the work in Sept to Nov 2025 at UnternehmerTUM. The earlier history (Oct to Nov 2025, including a teammate's commit 'added cooking setting prediction algorithm') is the v1 system. Every commit from 8d4e13e onward carries a Claude Sonnet 5.5 co-author trailer. Confirm: whether the v2 and v3 work happened during the engagement and was committed later, or came afterwards as a continuation. An interviewer reading the repo will see these dates.",
        },
        {
          type: 'table',
          caption: 'Gaps, limits and unverified items (from the ledger, todo.md, RESULTS.md and a read of the code)',
          head: ['Item', 'State', 'Evidence'],
          rows: [
            ['Real-model results', 'Not run. No Gemini or Claude accuracy numbers exist', 'RESULTS.md section 4 says pending'],
            ['Accuracy and load numbers', 'SYNTHETIC data and a SIMULATED LLM; caveats in section 10', 'RESULTS.md caveats; register A9'],
            ['Real chef or oven data', 'None; no production acceptance or rating data in the repo', 'Confirm: what the client tracked'],
            ['Redis L2', 'Tested only with fakeredis; no run against a real Redis; not in the load test', 'IMPROVEMENTS.md limits; loadtest.py runs without lifespan'],
            ['GitHub Actions CI', 'Never run on GitHub; the eval step does not assert accuracy', 'todo.md; run_eval.py has no exit condition'],
            ['Units', 'Heuristic still misreads 212 to 250 F values read from the database; explicit unit column not built', 'IMPROVEMENTS.md honest limits'],
            ['Embeddings or vector search', 'Not built. The v2 interview documents claimed embeddings, HNSW and Weaviate; the code ranks by distance only', 'Commit 74fc8ef flags it'],
            ['Secrets', 'A Gemini key and Neon password remain in git history until rotated; Dockerfile copies backend/.env', 'todo.md, Dockerfile'],
          ],
        },
        {
          type: 'p',
          text: "The resume says 'tool-using LLM agent', 'Prometheus, OpenTelemetry, and Grafana observability' and 'GitHub Actions CI'. All three exist as code, and none has been run in the environment the words imply. The accurate spoken version is 'instrumented and configured', and the honest answer to 'is it deployed' is 'the image exists; the observability stack and CI were written and not exercised in a live environment'.",
        },
      ],
    },
    {
      id: 'hard-points',
      title: '14. Hard points and how to land them',
      blocks: [
        {
          type: 'p',
          text: "These are the places where the evidence is thinnest. Each is a statement you can make, in the order an interviewer is likely to push. None needs a question mark; the point is that you raise the weakness before it is raised for you.",
        },
        {
          type: 'table',
          head: ['Hard point', 'What to say', 'Why it holds'],
          rows: [
            ['An LLM adds nothing here, since the regressor alone scores 99.1 percent', "On this synthetic data that is true, and I report it: the data follows one smooth law a regressor learns. The case for the LLM rests on what the data cannot contain: new recipes with thin history, free-text notes, messy sessions. That is a design argument, not a measured result; the real-model run tests it.", "The cold-start row (regressor 99.3 percent on an unseen recipe) uses the same synthetic law, so it does not rescue the argument. Say so first."],
            ['Why blend at 0.5', "It is a hedge. Averaging two independent estimators cuts variance without trusting either one fully. On the synthetic benchmark the blend took temperature error from 1.94 to 0.99 C. A weight fitted to this data would be near 1, because the simulated model is worse than the regressor, so 0.5 is a judgement about real data, not a tuned value.", "The register lists the 0.5 as a hedge and the inverse-variance weight as about 0.99."],
            ['The 3x fault result of 99.2 versus 60.8 percent', "A test of the failover path: with 63 percent of simulated calls faulty, the baseline falls to 60.8 percent and v3 stays near 99 because it falls through to the regressor. 998 of 1,000 answers came from the regressor, so it shows graceful degradation, not LLM quality under faults.", "Counts are in results.local.json; the sweep uses 1,000 cases per level."],
            ['What a real-model run would show', "Three outcomes are plausible: the LLM with the critic matches the regressor, beats it on thin history, or loses and the blend should lean on the prior. I do not know which. make metrics-live PROVIDER=gemini runs a bounded set of cases (CASES defaults to 40) and fills the pending section of RESULTS.md.", "The loads are still synthetic and the target is the synthetic ideal, so a live run tests the model, not the oven. Real accuracy needs chef-rated sessions."],
            ['What you would do next', "Run the live comparison, then collect real sessions and ratings and retrain the regressor on them. Add an explicit temperature unit column with a migration. Run the compose stack and the CI workflow for real. Make the CI eval step fail on regression. Share breaker state across replicas. Tune the critic thresholds against real error costs.", "Each item is a recorded gap in section 13, so the list is evidence-based rather than aspirational."],
          ],
        },
        {
          type: 'callout',
          tone: 'practice',
          title: 'The pattern for every hard point',
          text: "Concede the true part first, in one sentence, with the number. Then say what the evidence does show, then what would settle the rest and the command to run it. A concession followed by a concrete next step reads as engineering judgement; a defence of a synthetic number reads as overreach.",
        },
      ],
    },
    {
      id: 'interview-guide',
      title: '15. How to explain it in an interview',
      blocks: [
        {
          type: 'p',
          text: "Walk through in this order, about 8 minutes: the problem and why a wrong answer is costly; the v1 weakness in one sentence; the agent loop with the critic at the centre; failover and the breaker; the serving layer (off the loop, cache, coalescing); then the evidence and its limits. Draw the section 2 diagram and stay on it. Finish with the next step: a real-model run.",
        },
        {
          type: 'list',
          ordered: true,
          items: [
            'Lead with the critic against the clamp: a clamp cannot catch a valid-looking wrong answer, and the regressor prior can. It is the most defensible design idea.',
            'Lead with the bounded loop: the loop decides legal actions, so a bad model cannot skip validation, and the step budget ends in a tier that cannot fail.',
            'Lead with the deadlock story, with the root cause in one sentence and the test that failed first.',
            'Lead with the measurement discipline: a harness that regenerates every number with make, a claims register that traces each figure, and labels that travel with the numbers.',
            'Lead with the event-loop fix and its measured isolation: threads alone gave about 9x in the simulated load test, and the cache and coalescing took it to 24 to 30x.',
          ],
        },
        {
          type: 'list',
          ordered: true,
          items: [
            'Do not quote 99 percent accuracy, or 99 percent under faults, as a real-world result or as proof the LLM path works. See the caveats in section 10.',
            'Do not say Redis, Grafana, OpenTelemetry export or CI ran in production or on GitHub. Redis was tested through fakeredis; the rest was never run.',
            'Do not say the LLM chooses and calls tools, or that a real LLM was evaluated. The default policy is deterministic and the benchmark LLM is simulated.',
            'Do not claim sole authorship of the v1 system, the original prediction algorithm (a teammate committed it), or hand-written v3 code. Do not say you wrote tests first for the units and duration fixes unless you can show it.',
          ],
        },
        {
          type: 'callout',
          tone: 'example',
          title: 'If asked whether you wrote this yourself',
          text: "A truthful answer along these lines: 'The v1 system was a team project at the Digital Product School. The v3 agent, the evaluation harness and the observability were built with Claude Code as a pair: Claude Code wrote most of the code and documents, and I directed the work, reviewed it, ran the tests and reproduced the numbers. Every commit from that phase carries a co-author trailer.' That is what the git history says. Confirm which decisions and checks were yours, adjust the middle clause to match, and be ready to open any file in section 4 and explain it line by line.",
        },
        {
          type: 'callout',
          tone: 'practice',
          title: 'When the interviewer asks for the number',
          text: "Give the number with its label and why it is credible: '78.5 to 99.1 percent in tolerance, on a 2,000-case synthetic benchmark with a simulated LLM that injects a stated fault rate. It tests behaviour under assumptions, not real accuracy; the real-model run is next.' Then offer the command, make eval. Raising the caveat first removes the interviewer's best follow-up.",
        },
        {
          type: 'terms',
          items: [
            { term: 'Simulated LLM', meaning: 'A Python class that imitates a model: it scales history with a rule, adds noise and injects faults at stated rates. It is not a model.' },
            { term: 'Circuit breaker', meaning: 'A guard that stops calling a failing dependency for a cooldown period, so each request does not pay the timeout.' },
            { term: 'Zipf traffic', meaning: 'A request mix where a few items are very common and most are rare. The load test assumes it, and the cache hit rate depends on that assumption.' },
            { term: 'Little\'s law', meaning: 'In a stable system, items in flight equal throughput times time in the system. It was used here to check that p50 latency agrees with throughput.' },
          ],
        },
      ],
    },
    {
      id: 'cheat-sheet',
      title: '16. Cheat sheet',
      blocks: [
        {
          type: 'table',
          caption: 'Numbers: all accuracy and load figures are SYNTHETIC with a SIMULATED LLM unless the last column says otherwise',
          head: ['Number', 'Means', 'How computed', 'Synthetic'],
          rows: [
            ['78.5 to 99.1%', 'In-tolerance, baseline to v3', 'Share of 2,000 cases with all phases inside 10 C, 15 percent, 1 fan step', 'Yes'],
            ['5.7 to 0.0%', 'Gross-error rate', 'Share of cases with a phase over 30 C or 50 percent off', 'Yes'],
            ['3.329 to 0.992 C; 9.0 to 2.0%', 'Temperature MAE; duration MAPE', 'Mean absolute error against the noise-free ideal', 'Yes'],
            ['99.2 vs 60.8%', 'v3 vs baseline at 3x faults', '1,000 cases per fault level; 63 percent of simulated calls faulty at 3x', 'Yes (caveats in section 10)'],
            ['99.1%', 'Regressor alone', 'Same scoring, no LLM', 'Yes; circular'],
            ['23.7 to 29.6x (mean 26.1)', 'Throughput speedup', 'v3 req/s over baseline req/s, 3 runs, 400 requests, 32 concurrent', 'Yes; simulated 150 ms model, in-process'],
            ['5.9 to 8.4 s to 0.49 to 0.60 s', 'p95 latency', 'Percentile of per-request time over 400 requests', 'Yes'],
            ['72 to 77 of 400 (about 81%)', 'LLM calls saved', '1 minus calls/400; hit rate 76 to 77 percent', 'Yes; assumed Zipf traffic'],
            ['59 tests; 72.8% (1451 of 1993)', 'Test count; line coverage', 'pytest collect; coverage.json', 'No, measured on the real code'],
            ['21% / 63%', 'Fault rate per call at 1x / 3x', 'Sum of 6, 5, 3, 3 and 4 percent', 'Assumption'],
          ],
        },
        {
          type: 'table',
          caption: 'Constants and names',
          head: ['Name', 'Value', 'Where'],
          rows: [
            ['MAX_CRITIC_RETRIES, LLM_TIMEOUT_S', '2 retries (3 calls), 8.0 s', 'core/config.py'],
            ['Critic bounds', '25 C divergence; duration 0.6 to 1.6 x prior; ranges 50-250 C, 0-100 percent, fan 1-5, 1-480 min', 'agent/critic.py'],
            ['PRIOR_BLEND', '0.5', 'core/config.py'],
            ['Cache', 'TTL 600 s, 512 entries, 0.25 kg buckets, Redis socket timeout 0.25 s', 'cache_agent.py, main.py'],
          ],
        },
        {
          type: 'list',
          items: [
            'One-liner: a bounded agent loop that checks an LLM against a regressor prior, fails over through three tiers, and is served from a threaded, cached, coalesced FastAPI app.',
            'Simulated LLM and synthetic data in the same sentence as every accuracy or load number, every time.',
          ],
        },
        {
          type: 'callout',
          tone: 'note',
          title: 'Confirm: things only you know',
          text: "Confirm: (1) the chef interviews on the resume: who, how many, what changed. (2) The timeline of the v2 and v3 work against Sept to Nov 2025. (3) Your part in the v1 code against your teammate's. (4) Whether the Docker image was ever deployed, and where. (5) What the client measured as success. (6) Whether the Gemini key and Neon password were rotated. (7) Why the blend is 0.5 and the critic thresholds are what they are.",
        },
      ],
    },
  ],
  sources: [
    {
      title: 'SQLAlchemy: Connection pooling',
      url: 'https://docs.sqlalchemy.org/en/20/core/pooling.html',
      note: 'Learn how QueuePool bounds connections (defaults pool_size 5, max_overflow 10, pool_timeout 30 s) and why a checkout wait blocks the caller; pool_pre_ping tests a connection when it is checked out.',
    },
    {
      title: 'FastAPI: Concurrency and async / await',
      url: 'https://fastapi.tiangolo.com/async/',
      note: 'Learn why blocking I/O inside async def stalls the server while a plain def runs in a threadpool. This is the basis for moving the LLM and DB calls off the event loop.',
    },
    {
      title: 'Python asyncio: Coroutines and Tasks',
      url: 'https://docs.python.org/3/library/asyncio-task.html',
      note: 'Learn to_thread (blocking function in a worker thread, context propagated), wait_for (cancels on timeout) and shield (protects the shared task from a cancelled follower).',
    },
    {
      title: 'Circuit Breaker (Martin Fowler)',
      url: 'https://martinfowler.com/bliki/CircuitBreaker.html',
      note: 'Learn the closed, open and half-open states. The classic half-open allows one trial call; the repo breaker lets all calls through after the cooldown, which is worth knowing as a difference.',
    },
    {
      title: 'Prometheus: histograms and summaries',
      url: 'https://prometheus.io/docs/practices/histograms/',
      note: 'Learn how histogram_quantile interpolates inside a bucket, so p95 accuracy depends on bucket layout. Relevant to the fixed buckets in telemetry.py.',
    },
    {
      title: 'OpenTelemetry Python: instrumentation',
      url: 'https://opentelemetry.io/docs/languages/python/instrumentation/',
      note: 'Learn the API and SDK split: applications install the SDK, instrument through the API. The page does not say what spans do with no provider configured; the repo docstring says no-op, which this source does not confirm.',
    },
    {
      title: 'cachetools documentation (TTLCache)',
      url: 'https://cachetools.readthedocs.io/en/latest/',
      note: 'Learn that TTLCache has maxsize and ttl, evicts least recently used items when full, and is not thread-safe. The repo uses it only from the event-loop thread, which is why that is acceptable.',
    },
    {
      title: 'scikit-learn GradientBoostingRegressor',
      url: 'https://scikit-learn.org/stable/modules/generated/sklearn.ensemble.GradientBoostingRegressor.html',
      note: 'Learn the defaults (100 trees, depth 3, learning rate 0.1, squared error) and that the model is single-output, which is why the repo fits one model per target.',
    },
    {
      title: 'Grafana: Provision Grafana',
      url: 'https://grafana.com/docs/grafana/latest/administration/provisioning/',
      note: 'Learn file-based provisioning: datasource YAML plus a dashboard provider pointing at a folder of JSON, the pattern in observability/grafana/.',
    },
    {
      title: 'GitHub Actions: workflow syntax',
      url: 'https://docs.github.com/en/actions/writing-workflows/workflow-syntax-for-github-actions',
      note: 'Learn the triggers (pull_request, push with branches), runs-on, and job-level working-directory defaults used in ci.yml.',
    },
    {
      title: 'Redis: SETEX',
      url: 'https://redis.io/docs/latest/commands/setex/',
      note: 'Learn that SETEX stores a value with a time to live in seconds, equivalent to SET with EX; it is how L2 entries expire.',
    },
    {
      title: 'ChefPulse repo evidence (your own)',
      note: 'The canon for what the system does: backend/ code, docs/IMPROVEMENTS.md, docs/metrics/RESULTS.md and the results JSON, tasks/todo.md, git log, plus tasks/chefpulse-claims-register.md and tasks/interview-resume.md in the Engineering repo. All accuracy and load numbers are synthetic, simulated-LLM figures.',
    },
  ],
}
