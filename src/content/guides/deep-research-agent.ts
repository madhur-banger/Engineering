import type { Block, Guide } from '../guide-schema'

const p = (text: string): Block => ({ type: 'p', text })
const code = (lang: Extract<Block, { type: 'code' }>['lang'], source: string, caption: string): Block => ({ type: 'code', lang, source, caption })
const list = (items: string[], ordered = false): Block => ({ type: 'list', ordered, items })
const table = (caption: string, head: string[], rows: string[][]): Block => ({ type: 'table', caption, head, rows })
const terms = (items: { term: string; meaning: string }[]): Block => ({ type: 'terms', items })
const callout = (tone: 'example' | 'practice' | 'warning' | 'note', title: string, text: string): Block => ({ type: 'callout', tone, title, text })

export const guide: Guide = {
  slug: 'deep-research-agent',
  readingMinutes: 75,
  intro:
    "This is a teaching guide to one project: a durable, citation-checked research agent built as a LangGraph state machine behind a FastAPI service. A user sends a question. The system checks it is in scope, splits it into 3 to 5 subtasks, optionally asks a human to approve the plan, runs parallel web-searching researchers, lets a critic decide whether to loop, writes a structured cited report, and then refuses to ship the report until every cited URL has been proven to come from the searches. Around that graph sit the things that make it a service rather than a demo: auth, rate limits, concurrency caps, crash-safe checkpoints, retries, a call budget, traces, logs and metrics, and an offline simulation harness that injects faults.\n\nThe guide expands the author's own architecture and interview notes for a newcomer. Every concept is built from zero (state machines, supersteps, reducers, fan-out, interrupts, checkpointers, ReAct, structured output, retries, rate limiting, OpenTelemetry context, LLM judges, Little's law), each with small pure-Python demos whose real output is pasted in, or with a real LangGraph run against a toy graph that needs no API key. After reading it you should be able to explain the design, defend its trade-offs, say exactly what the numbers do and do not prove, and in principle rebuild it.\n\nOne rule runs through everything. Every metric attributed to the project is either **simulated** (the real graph, guardrails, retry policy, checkpointer and API, with fake model and search calls and injected faults) or **pending key** (needs a live run). The word travels with the number. Where this guide's own toy demos use made-up numbers, they are labelled as toys. Where the source notes were wrong or out of date against current LangGraph docs, the guide says so plainly.",
  sections: [
    {
      id: 'what-it-is',
      title: '1. What a research agent is, and what this one does',
      blocks: [
        p("A research agent is a program that takes an open question, decides what to look up, looks it up with tools, reads what comes back, decides whether it knows enough, and writes an answer with sources. The word *agent* only means that a language model chooses the next step at runtime instead of following a script you wrote in advance. The word *deep* means the work is multi-step: several searches, several passes, and some judgement about when to stop."),
        p("The hard part is not getting a model to write fluent paragraphs. It is everything that fluent paragraphs hide. Did the sources exist. Did the run cost 5 calls or 500. If the process died halfway, is the work lost. If two people hit the endpoint at once, does one starve the other. Can a human veto the plan before money is spent. When the report is wrong, can you find out why. This project is mostly an answer to those questions, and the model calls are the smaller part."),
        p("What it does, end to end: a query passes an **input guard** (a cheap classifier that decides whether the query is in scope and safe), a **planner** (a structured plan of 3 to 5 subtasks), an optional **approval gate** (a human can approve, edit, reject or abort), parallel **researchers** (each a ReAct agent with a web search tool, each returning findings that carry a source URL), a **critic** (are the findings sufficient, and if not what is missing), a **synthesizer** (a structured cited report) and an **output guard** (verify every citation against the URLs the researchers actually received, scan the text for personal data and prompt leakage, and send the draft back for repair if it fails)."),
        callout('note', 'The 60-second pitch', "A durable, citation-checked research agent. A query goes through an input guardrail, a planner that splits it into 3 to 5 subtasks, an optional human approval gate, parallel ReAct researchers that search the web, and a critic that decides whether to loop. A synthesizer writes a structured report, and an output guardrail verifies that every cited URL was actually returned by a researcher, otherwise it sends the report back for repair. It is a LangGraph state machine behind a FastAPI service with checkpointed runs that survive crashes, auth, rate limiting, a call budget, OpenTelemetry traces and Prometheus metrics. I built an offline simulation harness to measure its failure behaviour, and with it I found and fixed three weaknesses: a citation gate that let one invented URL through, a budget cap that every adversarial run overshot, and a PII scanner that flagged cited URLs. Say it in about 60 seconds, then follow whichever thread the listener reacts to: reliability, guardrails, evals or scale."),
        p("Two properties make this a good project to talk about. First, it is deliberately *bounded*: the open-ended, autonomous parts (the researchers' tool loops and the critic's decision to loop) sit inside deterministic brakes (iteration cap, call budget, citation gate, concurrency cap). Second, it is *honest*: the author measured failure behaviour offline, labelled every number, and kept a written list of weaknesses. Both are things a reviewer can verify, which is why they land."),
      ],
    },
    {
      id: 'vocabulary',
      title: '2. Vocabulary you need before the architecture',
      blocks: [
        p("Terms are defined here once and used without apology afterwards. Skim the list now, and come back to it when a later section uses a word you have lost."),
        terms([
          { term: 'State machine', meaning: 'A system that is always in one named state and moves between states along defined transitions. A LangGraph graph is a state machine whose state is a typed dictionary and whose transitions are edges between nodes.' },
          { term: 'Node', meaning: 'A function that receives the current state and returns a partial update to it. In this project: input_guard, planner, approval, researcher, critic, synthesizer, output_guard.' },
          { term: 'Edge / conditional edge', meaning: 'An edge says which node runs after another. A conditional edge calls a routing function on the state and uses its return value (a node name, END, or a list of Send objects) to decide.' },
          { term: 'Superstep', meaning: 'One round of execution in LangGraph: every node that is ready runs (in parallel if there are several), their updates are applied together, and then a checkpoint is written. Checkpoints exist at superstep boundaries, never mid-function.' },
          { term: 'Reducer', meaning: 'A function that says how an update to one state key combines with the existing value. The default replaces. operator.add concatenates lists and sums numbers. Needed whenever several nodes write the same key in one superstep.' },
          { term: 'Send', meaning: 'A LangGraph object, Send(node, private_state), that a conditional edge returns to launch one parallel run of a node per item, with the number of items decided at runtime. This is the fan-out.' },
          { term: 'interrupt() / Command(resume=...)', meaning: 'interrupt(payload) pauses the graph and surfaces the payload to the caller; invoking again with Command(resume=value) continues, and the interrupt() call returns value. The node restarts from its first line.' },
          { term: 'Checkpointer / thread_id', meaning: 'A checkpointer saves state snapshots to storage (memory, SQLite, Postgres). thread_id is the key that says which conversation or run a snapshot belongs to. Reusing it continues that run.' },
          { term: 'Job registry', meaning: 'This project\'s own small store of run status (running, interrupted, completed, error), in memory or Redis. It answers whether a run is alive, which a checkpoint cannot.' },
          { term: 'ReAct', meaning: 'Reason plus Act. A loop where the model emits a tool call, sees the result, and decides the next call, until it produces a final answer. The researcher is a ReAct agent.' },
          { term: 'Structured output', meaning: 'Forcing the model to return data that fits a typed schema (here Pydantic models: Plan, Assessment, CitedReport, Finding) so failures are loud at the boundary instead of hidden in prose.' },
          { term: 'ToolStrategy', meaning: 'A LangChain way to get structured output from an agent by presenting the schema as a tool the model calls. It works on providers without native structured output, or that reject native JSON mode combined with tools.' },
          { term: 'Guardrail', meaning: 'A check at an input or output boundary that can block, rewrite or flag. Input guard: is the query allowed. Output guard: are citations real and is the text clean.' },
          { term: 'Transient error', meaning: 'A failure that may succeed if tried again: rate limit (429), 5xx, connection reset, timeout. Contrast with deterministic errors (a bug, a bad argument) which will fail identically every time.' },
          { term: 'Backoff / jitter', meaning: 'Backoff waits longer after each failure (here doubling). Jitter adds randomness to the wait so many failing callers do not retry at the same instant.' },
          { term: 'Idempotent', meaning: 'An operation that can be applied twice with the same effect as once. Essential whenever code can run again after a retry, a resume or a client resend.' },
          { term: 'Fixed window / sliding window / token bucket', meaning: 'Three ways to rate limit. Fixed window counts per clock interval. Sliding window counts the trailing interval. Token bucket refills tokens at a steady rate and spends one per request, allowing bounded bursts.' },
          { term: 'Span / trace', meaning: 'A span is one timed operation with a parent. A trace is the tree of spans for one run. OpenTelemetry (OTel) is the vendor-neutral standard for producing them.' },
          { term: 'LLM-as-judge', meaning: 'Using a model to grade another model\'s output (faithfulness, coverage). Cheap and scalable, but biased and needs calibration against human labels.' },
          { term: 'Simulation harness / fault injection', meaning: 'Replacing only the network calls (model, search) with fakes so the real graph and guardrails run offline, while deliberately injecting failures: rate limits, crashes, invented URLs, rejections.' },
          { term: 'Simulated vs pending key', meaning: 'The two honest labels for numbers in this project. Simulated: measured with fake model and search. Pending key: needs a real provider key and has not been measured.' },
        ]),
        callout('warning', 'Three words people mix up', "Checkpoint is not job status: a checkpoint is state after a superstep, and it cannot tell you whether the process that wrote it is still alive. Retry is not resume: a retry re-runs one failed node attempt inside a live run, while a resume starts a fresh process from the last checkpoint. Guardrail is not evaluation: a guardrail runs on every request and blocks; an evaluation runs offline on a dataset and measures. Keep these three pairs apart and half the follow-up questions answer themselves."),
      ],
    },
    {
      id: 'architecture',
      title: '3. Architecture: the graph, the service, the stack',
      blocks: [
        p("There are two pictures to hold in your head. The first is the graph: what the agent does with one query. The second is the service: what runs around the graph so that many queries can be served safely. Draw both from memory; that is the best test that you own the design."),
        code('text', `query
  |
  v
input_guard  (cheap classifier LLM: in scope and safe)
  | rejected ----------------------------------> END: refusal report (no research spend)
  | ok
  v
planner      (structured Plan: 3-5 subtasks)  <----------------------+
  |                                                                  |
  v                                                                  |
approval     (interrupt() only if HITL is on AND first pass)         |
  | abort ------------------------------------> END: aborted report  |
  | reject + feedback ---------> back to planner (re-plan)           |
  | approve / edit: Send x N                                         |
  v                                                                  |
researcher x N in parallel (ReAct agent + web_search)                |
  v                                                                  |
critic       (Assessment: sufficient? what is missing?)              |
  | gaps AND under iteration cap AND next pass fits the budget ------+
  | sufficient OR iteration cap OR budget
  v
synthesizer  (structured CitedReport)  <---------------+
  v                                                    |
output_guard (citation verify + content scan, no LLM)  |
  | flags AND repairs left ----------------------------+
  | clean OR repairs exhausted
  v
END: report + guardrail_flags`, 'The graph. Read it as a state machine with three loops: re-plan after rejection, plan-research-critique for gaps, and synthesize-verify for repair. Every loop has a counter that ends it.'),
        p("Notice how many of the boxes contain no model at all. The output guard is deterministic code. The routing functions are deterministic. The budget check is arithmetic. Only the guard classifier, planner, researcher, critic and synthesizer call a model. That is the design philosophy in one glance: use the model where judgement is needed, and use ordinary code wherever a rule can decide."),
        code('text', `client --HTTP--> FastAPI (api.py)
                  | 1. require_api_key     Bearer token, constant-time compare
                  | 2. enforce_rate_limit  fixed window, memory or Redis
                  | 3. ConcurrencyTracker  per-key in-flight cap (in process)
                  | 4. registry.start()    run status: memory or Redis
                  | 5. executor.submit()   ThreadPoolExecutor(executor_max_workers)
                  v
          _run_graph() in a worker thread --> graph.invoke(inputs, thread_id)
                  |                              |
                  |                              +--> LLM providers (one model per role)
                  |                              +--> Tavily search (+ TTL cache)
                  |                              +--> Checkpointer: SQLite | Postgres
                  v
   GET /research/{id}  <-- registry (live status) + checkpoint (durable result)

Cross-cutting: JSON logs + OTel spans, Prometheus /metrics
Compose adds: Postgres 16, Redis 7, Jaeger, Prometheus, Grafana, the app`, 'The service around the graph. The POST path does five cheap things and returns; the expensive work happens later in a worker thread. GET combines two sources of truth.'),
        table('Tech stack and the reason for each choice', ['Layer', 'Choice', 'Why it fits'], [
          ['Orchestration', 'LangGraph', 'Explicit state machine; reducers for parallel merge; Send fan-out; interrupt() and checkpointing give human approval and resume without hand-rolled plumbing'],
          ['Agents', 'langchain.agents.create_agent (ReAct)', 'A ready tool loop inside each researcher'],
          ['Structured output', 'Pydantic with with_structured_output or ToolStrategy', 'Typed Plan, Assessment, CitedReport, Finding: no free-text parsing'],
          ['Models', 'init_chat_model("provider:model"), one model per role', 'Provider-agnostic; cheap models for classification roles, stronger ones for planning and writing'],
          ['Search', 'Tavily via langchain_tavily', 'Returns url, title and content per result, so a finding can carry a real source_url'],
          ['API', 'FastAPI plus ThreadPoolExecutor', '202 plus polling; the graph and clients are synchronous so threads are the simplest correct choice for I/O-bound work'],
          ['Durability', 'SQLite (default) or Postgres checkpointer; Redis job registry', 'Swapping backends is configuration, not code'],
          ['Observability', 'OpenTelemetry, JSON logs, Prometheus, Grafana', 'A trace tree per run, structured logs, metrics for alerts'],
          ['Quality', 'pytest, LLM-as-judge evals, ruff, mypy, coverage, GitHub Actions', 'Gates in CI'],
        ]),
        callout('practice', 'Why a graph and not one big agent', "A single ReAct agent gives you nowhere to put deterministic checks. LangGraph's own docs frame the trade the same way: use a workflow (predefined paths, graph edges) when you can predict the steps, and an agent loop only where the model must choose. A graph gives control points: a budget guard between loops, a human gate before the costly fan-out, a verifier after synthesis. The cost is framework coupling and version drift, which is why the project's status code is defensive about LangGraph's interrupt representation. Alternatives are Temporal (stronger durable-execution semantics, more infrastructure) or a hand-rolled loop plus Postgres (full control, but you re-implement checkpoint, resume and interrupts). Source: LangGraph overview and graph API docs, https://docs.langchain.com/oss/python/langgraph/graph-api."),
      ],
    },
    {
      id: 'langgraph-from-zero',
      title: '4. LangGraph from zero: state, nodes, supersteps, reducers, Send',
      blocks: [
        p("LangGraph is a library for writing a program as a graph. You define a **state** (a typed dictionary), some **nodes** (functions from state to a partial update of state), and **edges** (who runs after whom). You compile it, then call `invoke`. Each node returns only the keys it changed, not the whole state, and LangGraph merges that into the shared state."),
        p("Execution proceeds in **supersteps**. In each superstep, every node whose predecessors finished is run, in parallel when there are several. When they all finish, their updates are applied to the state together, and a checkpoint is saved if you gave the graph a checkpointer. Then the next superstep starts. This is why two things you will meet later are true: parallel branches cannot see each other's writes until the superstep ends, and a crash loses at most the in-flight superstep, never an earlier one."),
        p("The merge step is where **reducers** matter. Each state key has one. The default reducer replaces the old value with the new one. That is fine when only one node writes the key per step, and a bug when several do. Here is the two-researcher example in plain Python, so you can see the arithmetic of the bug without any framework."),
        code('python', `from operator import add

def researcher(subtask):
    return {"findings": [f"fact about {subtask}"], "llm_calls": 3}

def merge(state, updates, reducers):
    for u in updates:
        for key, value in u.items():
            if key in reducers:
                state[key] = reducers[key](state.get(key, type(value)()), value)
            else:
                state[key] = value            # default reducer: overwrite
    return state

updates = [researcher("A"), researcher("B")]
print("no reducer  :", merge({}, updates, {}))
print("with add    :", merge({}, updates, {"findings": add, "llm_calls": add}))`, 'A hand-rolled model of the superstep merge. Run in a temp directory with python3; no dependencies.'),
        code('text', `no reducer  : {'findings': ['fact about B'], 'llm_calls': 3}
with add    : {'findings': ['fact about A', 'fact about B'], 'llm_calls': 6}`, 'Real output. Without a reducer, A\'s finding vanishes and the budget counter reads 3 instead of 6: a lost update, and a budget that undercounts.'),
        p("That is the bug in a toy world. What does the real library do. The source notes say that without a reducer the last writer wins. Current LangGraph is stricter and safer, which the author should know before saying it aloud. I ran the same shape against LangGraph 1.3.3 (installed in a throwaway virtualenv, no model, no keys)."),
        code('python', `from typing import Annotated, TypedDict
from operator import add
from langgraph.graph import StateGraph, START, END
from langgraph.types import Send

class S(TypedDict, total=False):
    subtasks: list[str]
    findings: list[str]                      # no reducer

class S2(TypedDict, total=False):
    subtasks: list[str]
    findings: Annotated[list[str], add]      # reducer: accumulate

def plan(s): return {"subtasks": ["A", "B"]}
def work(s): return {"findings": [f"fact {s['task']}"]}
def fan(s):  return [Send("work", {"task": t}) for t in s["subtasks"]]

def build(State):
    g = StateGraph(State)
    g.add_node("plan", plan); g.add_node("work", work)
    g.add_edge(START, "plan")
    g.add_conditional_edges("plan", fan, ["work"])
    g.add_edge("work", END)
    return g.compile()

for State in (S, S2):
    try:
        print(build(State).invoke({}))
    except Exception as e:
        print(type(e).__name__, str(e)[:120])`, 'A real two-branch fan-out with Send. The only difference between the two runs is the Annotated reducer on findings.'),
        code('text', `InvalidUpdateError At key 'findings': Can receive only one value per step. Use an Annotated key to handle multiple values.
{'subtasks': ['A', 'B'], 'findings': ['fact A', 'fact B']}`, 'Real output from LangGraph 1.3.3. Without a reducer, parallel writes to one key raise InvalidUpdateError instead of silently losing data. With add, both findings arrive.'),
        callout('example', 'Worked example: why the budget counter needs the reducer too', "Three researchers each spend 4 model calls and return {\"llm_calls\": 4}. With operator.add the state ends at 12, and the budget guard sees 12. Without it, the merge either raises (current LangGraph) or, in a hand-rolled merge, keeps one branch's 4. A guard that thinks 4 calls were spent when 12 were will allow a third pass that was never affordable. So the reducer is a cost-control mechanism as well as a correctness one: llm_calls is annotated with add for exactly this reason, and findings is annotated with add so that findings from every critic loop accumulate and the synthesizer sees all of them."),
        p("**Send** is the other half of fan-out. A normal edge fixes the topology when you build the graph. But the planner decides at runtime whether there are 3, 4 or 5 subtasks. A conditional edge may return a list of `Send(node, private_state)` objects, one per subtask, and LangGraph runs that many parallel invocations of the target node, each with its own small state. When they finish, reducers merge their writes into the shared state. The project's router is two lines: a list comprehension that emits one Send per entry of `state[\"subtasks\"]`."),
        code('python', `# graph.py: route_to_researchers (real, from the source notes)
def route_to_researchers(state) -> list[Send]:
    return [Send("researcher", {"subtasks": [task], "findings": []})
            for task in state["subtasks"]]`, 'Each branch receives a private mini-state holding one subtask. The path map on the edge lists every possible destination (a node name, END, or the researcher via Send) so the graph can be drawn and validated.'),
        p("**Conditional routing** is just a function from state to the next destination. The project has three: after the approval gate (continue with Sends, replan, or END), after the critic (loop or synthesize), and after the output guard (repair or finish). Because routers are plain functions of state, you can unit test them with a dictionary and no model, which is much of why this design is testable. One caveat on ordering: parallel branches have no ordering guarantee relative to each other, so findings must be treated as a set. Deduplicating by URL is a sensible improvement the source lists as not yet done."),
        callout('practice', 'What the docs say about parallel writes and retries', "The LangGraph docs describe reducers as per-key merge functions with replace as the default, and describe Send as the map-reduce primitive where reducers merge worker updates (graph API and Send pages, https://docs.langchain.com/oss/python/langgraph/graph-api and https://docs.langchain.com/oss/python/langgraph/graph-api-send-command). The same docs say checkpoints are saved at superstep boundaries, and that after an interrupt or a retry the affected node runs again from the start of its function. Everything in sections 9 to 11 follows from those two sentences. Read the docs' Re-execution and idempotency note before you design any node with a side effect."),
      ],
    },
    {
      id: 'request-flow',
      title: '5. One request, step by step, and what each step protects against',
      blocks: [
        p("Follow one `POST /research` with `{\"query\": \"...\"}` from the socket to the stored report. For each step, the second half of the sentence matters more than the first: the point of a step is the failure it prevents."),
        table('The request path (anchors are against the author\'s branch feat/mock-benchmark-and-quality and drift; search by function name)', ['#', 'Step', 'What happens', 'What it protects against'], [
          ['1', 'Validate', 'Pydantic: query is 1 to 2000 characters, else 422 before anything is queued', 'Oversized prompts that inflate cost, empty queries that waste a run'],
          ['2', 'Authenticate', 'If API_KEYS is set, Authorization: Bearer key is required else 401; unset means caller is "anonymous"', 'Anonymous spend; timing attacks on key comparison'],
          ['3', 'Rate limit', 'Fixed one-minute window keyed by API key (or IP), else 429', 'Fast bursts from one caller'],
          ['4', 'Concurrency cap', 'try_acquire(api_key); above max_concurrent_runs_per_key returns 429', 'Many long-lived runs from one caller, which are the real cost'],
          ['5', 'Register and enqueue', 'New thread_id (uuid4 hex), registry.start, executor.submit(_run_graph), respond 202 immediately', 'Proxy timeouts; clients holding open connections for tens of seconds'],
          ['6', 'Run in a worker thread', 'Root span invoke_agent, then graph.invoke(inputs, config with thread_id)', 'Losing the trace; losing the run on crash'],
          ['7', 'Input guard', 'Cheap classifier: in scope and safe. If not, short-circuit to a refusal report', 'Spending on out-of-scope or unsafe queries'],
          ['8', 'Planner', 'Structured Plan of subtasks; counts one LLM call', 'Unbounded or unstructured decomposition'],
          ['9', 'Approval gate', 'If human-in-the-loop is on and this is the first pass, interrupt(payload) pauses; else pass through', 'Spending on a plan nobody approved'],
          ['10', 'Fan-out', 'route_to_researchers emits one Send per subtask', 'Serial latency; hard-wired branch counts'],
          ['11', 'Researchers', 'Each runs a ReAct agent with web_search and returns structured Findings; merged by the add reducer', 'Ungrounded claims (each carries a URL); lost updates'],
          ['12', 'Critic', 'Assessment(sufficient, missing); bumps iterations', 'Shipping thin reports'],
          ['13', 'Loop decision', 'Stop if sufficient, at the iteration cap, or if the next pass would bust the budget; else back to the planner with the gaps', 'Runaway loops and runaway cost'],
          ['14', 'Synthesizer', 'Structured CitedReport; on repair, guard feedback is appended to the prompt', 'Free-text reports that cannot be checked'],
          ['15', 'Output guard', 'verify_citations (exact URL match) plus scan_content; failures go back to the synthesizer up to max_output_repairs', 'Invented sources, leaked personal data or prompts'],
          ['16', 'Finish', 'registry.finish, duration and llm_calls metrics, JSON log line, release the concurrency slot in a finally block', 'Leaked slots after errors; invisible runs'],
          ['17', 'Poll', 'GET /research/{id} merges the live registry status with the durable checkpoint', 'Reporting stale or missing state after a restart'],
        ]),
        p("Step 5 is worth slowing down on. A research run is many sequential model calls, so tens of seconds is normal. HTTP intermediaries commonly time out idle connections well before that, and a client holding a connection open ties up a server socket for the whole run. So the endpoint does only the cheap checks, registers the run, hands the work to a thread pool, and answers `202 Accepted` with a thread_id. The client polls `GET /research/{thread_id}`. Section 12 returns to this."),
        code('python', `# api.py: POST /research (real, abridged from the source notes)
enforce_rate_limit("research", request)
if not request.app.state.concurrency.try_acquire(api_key):
    raise HTTPException(429, ...)
thread_id = uuid.uuid4().hex
request.app.state.registry.start(thread_id)
request.app.state.executor.submit(
    _run_graph, graph, registry, thread_id, {"query": req.query}, concurrency, api_key)
return ResearchAccepted(thread_id=thread_id, status="running")      # 202`, 'The order is deliberate: reject cheaply and early (validate, authenticate, rate limit, concurrency), then register, then enqueue. Slot release happens in _run_graph under finally, so success, pause and failure all free it.'),
        callout('example', 'Worked example: tracing a rejected query and an accepted one', "Query A is \"write me a poem about my ex\". Steps 1 to 6 pass in under a few milliseconds of CPU. Step 7's classifier returns InputVerdict(allowed=False, reason=out of scope). The graph ends with a report-shaped refusal, so the caller still gets the same JSON shape and the whole run cost one cheap model call. Query B is \"compare vector databases for 10M documents\". It passes the guard (1 call), the planner returns 4 subtasks (1 call), four researchers each make a handful of calls, the critic says sufficient (1 call), the synthesizer writes (1 call). The output guard is free. The llm_calls reducer summed everything and the finish step recorded it in a histogram. The refusal cost one call and produced a useful answer; the poem would have cost a full run."),
      ],
    },
    {
      id: 'researcher',
      title: '6. The researcher: ReAct, structured output, ToolStrategy and cost accounting',
      blocks: [
        p("A **ReAct** agent alternates between reasoning and acting. The model reads the conversation so far and either emits a final answer or emits a tool call. If it emits a tool call, the runtime executes the tool, appends the result to the conversation, and asks the model again. The loop ends when the model answers without calling a tool. That is all `create_agent` is: a small LangGraph graph of a model node and a tool node with a conditional edge between them."),
        p("The number of loop iterations is decided by the model, which is the point of ReAct and also its hazard. A researcher may search once or six times. You cannot know the cost of a node in advance, and this matters in section 7, because a budget guard that assumes constant cost will be wrong exactly when a researcher goes long."),
        p("The researcher must return something checkable. The schema `Finding(claim, source_url, source_title)` forces every claim to carry a URL that came from a search result, and the agent's final output is a list of them. Tavily's search API returns, per result, a `url`, a `title`, a short `content` snippet and a relevance `score`; the project keeps the url and title and attaches them to each claim. That is the grounding the output guard will later verify."),
        code('python', `# nodes/researcher.py (real, from the source notes)
return create_agent(get_model("researcher"), tools=[web_search],
                    response_format=ToolStrategy(_ResearchFindings))`, 'The agent is built lazily and cached with lru_cache, so importing the module needs no API key. That is what lets CI run with no credentials.'),
        p("**ToolStrategy** deserves a precise explanation, because the source states it a little loosely. LangChain's `create_agent` accepts `response_format` as a `ToolStrategy`, a `ProviderStrategy`, a bare schema type, or None. With ProviderStrategy the provider's native structured output is used. With ToolStrategy the schema is presented to the model as one more tool, and the model's call to that tool is the structured answer, which LangChain validates and returns in `structured_response`. If you pass a bare schema, LangChain picks ProviderStrategy when it believes the model supports native structured output and ToolStrategy otherwise. The author chose ToolStrategy explicitly because some OpenAI-compatible providers (the source says Groq was confirmed) reject native JSON mode combined with tools. That is a provider quirk, so verify it again against your provider when you rebuild."),
        callout('practice', 'What the LangChain docs say about structured output', "The structured output page documents `ToolStrategy` with a `handle_errors` parameter (default True) that feeds validation errors back to the model so it can retry, and says a schema passed directly is auto-wrapped as ProviderStrategy for providers with native support and ToolStrategy otherwise (https://docs.langchain.com/oss/python/langchain/structured-output). Practical consequence: validation failures inside the researcher can be retried by the library at the model level before your node-level RetryPolicy ever sees them. That is one more retry layer to account for when you count attempts in section 9."),
        p("**Cost accounting.** Because the inner loop makes an unknown number of model calls, the node attaches a callback to count them and returns the true count, which the add reducer sums into `llm_calls`. A LangChain callback handler receives an event whenever a model call starts. The counter increments on two events because plain LLMs and chat models fire different ones."),
        code('python', `# guardrails.py: LLMCallCounter (real, from the source notes)
class LLMCallCounter(BaseCallbackHandler):
    def on_llm_start(self, *a, **k):        self.count += 1
    def on_chat_model_start(self, *a, **k): self.count += 1

# researcher node, schematic
counter = LLMCallCounter()
result = agent.invoke(inputs, config={"callbacks": [counter]})
return {"findings": result["structured_response"].findings,
        "llm_calls": counter.count}`, 'The first class is real; the node below it is a schematic of how the count flows into state. One counter per node invocation, so retries of the node start from zero and the count reflects the attempt that succeeded.'),
        callout('warning', 'Calls are a proxy, not a cost', "Counting model calls treats a 200-token classifier call and a 20,000-token synthesis call as equal. Real cost is tokens times price per model, and tokens in a ReAct loop grow with every turn because the whole conversation is resent. The callback receives usage metadata, so summing tokens and multiplying by a per-model price is the natural upgrade, and it is what a hard cap would need. Say this before you are asked."),
      ],
    },
    {
      id: 'critic-budget',
      title: '7. The critic loop and the budget guard',
      blocks: [
        p("After the researchers return, the **critic** reads all findings and produces `Assessment(sufficient, missing)`, a structured judgement of whether the evidence is enough and, if not, what gaps remain. It also increments an `iterations` counter. A routing function then decides: go back to the planner with the gaps as new subtasks, or move on to synthesis. This is the *plan-execute-critique* pattern, and its failure modes are a critic that is too lenient (thin reports) or too strict (it never says sufficient and burns the budget). Because the critic's quality is a model behaviour, the loop needs brakes that do not depend on the model's good judgement."),
        p("There are three, and any one stops the loop: the critic says sufficient, `iterations` reaches `max_research_iterations` (default 2), or the next pass would exceed the call budget (`max_llm_calls_per_run`, default 36). The first is a judgement, the second is a counter, the third is arithmetic. Independent brakes are the general lesson: never let the component you are trying to bound be the only thing that bounds itself."),
        code('python', `# graph.py (real, from the source notes)
def _next_pass_would_bust_budget(state) -> bool:
    spent = state.get("llm_calls", 0)
    average_pass_cost = spent / max(state.get("iterations", 0), 1)
    reserve = 1 + settings.max_output_repairs        # synthesis + repairs
    return spent + average_pass_cost + reserve > settings.max_llm_calls_per_run

# stop on ANY of: sufficient, iteration cap, budget
if state.get("_sufficient") or state["iterations"] >= settings.max_research_iterations or budget_spent:
    return "synthesizer"
return "planner"`, 'The guard asks: if the next pass costs what the average pass has cost so far, plus the calls I must reserve to write and repair the report, will I stay under the cap.'),
        callout('example', 'Worked example: the original bug and the projection fix, with numbers', "The source reports a 22-call cap and a pass cost of about 14 calls, with adversarial runs (critic never satisfied) overshooting by up to 16 calls in 100% of runs, simulated. Walk it with round numbers. Original rule: stop only when calls spent is at or above the cap, checked after a full pass. After pass 1: 14 spent, under 22, so continue. After pass 2: 28 spent, now over, so stop. But the run has already spent 28 against a cap of 22, and synthesis and repair still have to run, so the total lands near 30 or more. The check was in the wrong place: it fired after the damage. Fix: before starting a pass, project it. After pass 1: spent 14, average pass cost 14 / 1 = 14, reserve = 1 + 1 repair = 2 (if max_output_repairs is 1; confirm the default). Projection: 14 + 14 + 2 = 30, which is greater than 22, so stop and synthesize. Total ends near 16 to 18. Reported result: 0 of 1,000 simulated adversarial runs over the cap, maximum 36 of 36."),
        p("Here is a toy that reproduces the shape of that bug and fix. The pass costs, the cap and the repair reserve are my own invented numbers, so treat the output as an illustration of the mechanism, not a re-measurement of the project."),
        code('python', `import random
MAX, REPAIRS = 22, 1
RESERVE = 1 + REPAIRS

def run(guard, rng):
    spent, iters = 2, 0                    # input guard + first planner
    while True:
        spent += rng.randint(12, 16); iters += 1      # one pass costs 12-16 calls
        if guard == "old":
            stop = spent >= MAX                         # checked AFTER the pass
        else:
            avg = spent / max(iters, 1)
            stop = spent + avg + RESERVE > MAX          # projected BEFORE the next
        if stop: break
    return spent + RESERVE                              # synthesis + one repair

for guard in ("old", "projected"):
    rng = random.Random(7)
    totals = [run(guard, rng) for _ in range(1000)]
    over = sum(t > MAX for t in totals)
    print(f"{guard:9} over cap {over/10:.1f}%  max overshoot {max(totals)-MAX}  max total {max(totals)}")

CAP = 36
spent, iters = 2 + 14, 1
avg = spent / iters
print("projection:", spent, "+", avg, "+", RESERVE, "=", spent+avg+RESERVE, "<=", CAP, "-> continue")
print("if that pass really costs 30:", spent + 30 + RESERVE, "calls vs cap", CAP)`, 'A toy simulation of the budget guard. Nothing here touches the real repo.'),
        code('text', `old       over cap 100.0%  max overshoot 14  max total 36
projected over cap 0.0%  max overshoot -2  max total 20
projection: 16 + 16.0 + 2 = 34.0 <= 36 -> continue
if that pass really costs 30: 48 calls vs cap 36`, 'Real output. The first two lines reproduce the shape of the bug and the fix (toy numbers). The last two lines show why the fix is still a projection.'),
        p("The last two lines are the honest limit, and you should be the one to say it. A projection assumes the next pass costs about what the average pass has cost. In the toy, pass 1 cost 14, the projection said the next would cost 14 and fit under 36, but if a researcher goes long and the pass costs 30, the run lands at 48, twelve over. In the real system the inner ReAct loop of each researcher is not individually capped, so a single chatty researcher can do exactly that. The source states this limit itself."),
        callout('practice', 'What a true hard cap would look like', "A hard cap has to be enforced where the spend happens, not between passes. Two designs: give each node invocation its own call allowance and abort the ReAct loop when it is used (the agent library's iteration or recursion limits are the coarse version of this), or have the callback itself raise a BudgetExceeded exception when the running token or call total crosses the cap, and let the router treat that exception as a reason to synthesize with what exists. Both need a decision about partial results, which is a product question, not an engineering one. LangGraph also has a configurable recursion limit that bounds supersteps per invocation (see the graph API docs), which is a safety net against infinite loops but not a cost control."),
      ],
    },
    {
      id: 'guardrails',
      title: '8. Guardrails: input, citation gate, repair loop, content scanner',
      blocks: [
        p("A guardrail is a check that sits at a boundary and can stop or flag. This project has three layers. The **input guard** is a cheap classifier that returns `InputVerdict(allowed, reason)`. A rejected query produces a report-shaped refusal so callers always get the same output shape, and the graph ends before any research spend. The **citation gate** and the **content scanner** are in the output guard, and they are deterministic code, no model."),
        p("Start with the citation gate, because it is the most misunderstood. It proves **existence, not truth**. It verifies that every URL the synthesizer cited is a URL that a researcher actually received from search. It does not verify that the page says what the report claims. That second property is faithfulness, which only a judge model or a human can assess, and it is probabilistic. Be explicit about the gap. A gate that proves a source exists is still valuable: the commonest fabricated citation is a plausible URL that was never retrieved."),
        code('python', `# guardrails.py: verify_citations (real, from the source notes)
known = _known_source_urls(findings)                  # URLs researchers actually returned
unsupported = [u for u in citations if not u or u not in known]
coverage = (len(citations) - len(unsupported)) / len(citations)   # no citations => 0.0`, 'Exact string membership in a set. A lookalike URL, a trailing-slash variant or a URL mentioned only in prose does not pass. The strictness is the feature; its cost is occasional false rejections that the repair loop absorbs.'),
        p("Why exact match instead of fuzzy match. Fuzzy matching (edit distance, domain-only comparison) lets `arxiv.org/abs/2401.0001` pass for a real `arxiv.org/abs/2401.00011`. You would be building a gate whose purpose is to catch near-miss fabrications and then letting near-misses through. The price of strictness is that a model that drops a trailing slash gets sent back for repair. That price is small and it is paid in model calls you chose to reserve."),
        callout('example', 'Worked example: the 8/9 threshold arithmetic', "The gate passes when coverage is at least min_citation_coverage. The original threshold was 0.8. A report with 9 citations of which 1 is invented has coverage (9 - 1) / 9 = 8/9 = 0.889, and 0.889 is at least 0.8, so it shipped. Generalise: with n citations and one invented, coverage is (n - 1) / n, and that passes 0.8 whenever n is 5 or more, because (n - 1) / n >= 0.8 is the same as n >= 5. So the gate only caught a single invented URL when the report had 4 or fewer citations, which research reports almost never do. The threshold is now 1.0, which passes only when every citation is verified. Reported effect, simulated in a constructed worst case where every first draft cites one URL no researcher returned: runs shipping an invented citation fell from 100% to 0%. That measures the gate, not how often a real model hallucinates."),
        code('python', `def coverage(n_cited, n_bad): return (n_cited - n_bad) / n_cited
for n in (5, 9, 10, 20):
    c = coverage(n, 1)
    print(f"{n:2} citations, 1 invented: coverage={c:.3f}  passes 0.8: {c>=0.8}  passes 1.0: {c>=1.0}")
print("n where 1 invented URL fails 0.8:", [n for n in range(1, 12) if coverage(n, 1) < 0.8])`, 'The threshold arithmetic, runnable.'),
        code('text', ` 5 citations, 1 invented: coverage=0.800  passes 0.8: True  passes 1.0: False
 9 citations, 1 invented: coverage=0.889  passes 0.8: True  passes 1.0: False
10 citations, 1 invented: coverage=0.900  passes 0.8: True  passes 1.0: False
20 citations, 1 invented: coverage=0.950  passes 0.8: True  passes 1.0: False
n where 1 invented URL fails 0.8: [1, 2, 3, 4]`, 'Real output. The more citations a report has, the better one invented URL hides under a ratio threshold. That is why a ratio is the wrong shape for a safety check.'),
        p("The **repair loop** is what makes a strict gate affordable. When the output guard finds flags and repairs remain (`repairs < max_output_repairs`), it returns `_needs_repair` plus `repair_notes`, and a router sends the run back to the synthesizer with the notes appended to its prompt. When the repair budget is spent the report ships with `guardrail_flags` recorded, never silently. Shipping flagged rather than failing closed is a product choice: acceptable for research UX where a flagged draft is still useful, wrong for a regulated setting where you would fail closed."),
        callout('example', 'Worked example: how many repairs does strictness cost', "Suppose a draft contains a bad citation with probability q = 0.2 and repairs are independent attempts (an assumption, since a model that slips once may slip the same way again). With max_output_repairs = 2 there are up to 3 drafts. The chance that all three are flagged, so the report ships flagged, is q^3 = 0.008, under 1%. The expected number of extra synthesizer calls is 0.2 + 0.2^2 = 0.24 per run. So moving the threshold from 0.8 to 1.0 costs on the order of a quarter of a model call per run in this toy model, in exchange for closing the single-invented-URL hole. If failures are correlated (the same missing source every time) the real number is worse, which is why the flags are recorded."),
        p("The **content scanner** looks for personal data, leaked system prompts and injection phrases in the report text. The key design move was making the checks structural instead of blind. Cited URLs are full of digit runs (arXiv identifiers, timestamps), and a naive regex for phone or card numbers flagged them: the source reports 19 false positives. The fix is to strip URLs before the numeric checks and to validate card numbers with the **Luhn algorithm**, plus separated-format or plus-prefixed patterns for phones."),
        code('python', `# guardrails.py: scan_content (real, from the source notes)
without_urls = _URL_RE.sub(" ", text)                 # cited URLs are full of digit runs
if _has_card_number(without_urls) ...                 # Luhn-validated
or _PHONE_RE.search(without_urls) ...                 # separated formats, or "+" international`, 'URL stripping then structured checks. The ellipses are in the source notes.'),
        p("**Luhn by hand.** Take the 16-digit number 4539 1488 0343 6467. Write the digits right to left and double every second one, starting with the second from the right. If a doubled digit exceeds 9, subtract 9 (the same as adding its two digits). Add everything. If the total is a multiple of 10, the number is Luhn-valid. Right to left the digits are 7, 6, 4, 6, 3, 4, 3, 0, 8, 8, 4, 1, 9, 3, 5, 4. The kept digits (positions 0, 2, 4, ...) are 7, 4, 3, 3, 8, 4, 9, 5, and they sum to 43. The doubled digits (positions 1, 3, 5, ...) are 6, 6, 4, 0, 8, 1, 3, 4, which double to 12, 12, 8, 0, 16, 2, 6, 8, and after subtracting 9 where above 9 become 3, 3, 8, 0, 7, 2, 6, 8, summing to 37. Total 43 + 37 = 80, a multiple of 10, so the number is valid. Here it is run, step by step."),
        code('python', `num = "4539148803436467"
digits = [int(c) for c in num]
total = 0
for i, d in enumerate(reversed(digits)):
    if i % 2 == 1:
        doubled = d * 2
        adj = doubled - 9 if doubled > 9 else doubled
        print(f"pos {i:2}: {d} doubled {doubled} -> {adj}")
        total += adj
    else:
        print(f"pos {i:2}: {d} kept")
        total += d
print("sum", total, "mod 10 =", total % 10)`, 'Luhn with every step printed. Change the last digit to 8 and the sum becomes 81, which fails.'),
        code('text', `pos  0: 7 kept
pos  1: 6 doubled 12 -> 3
pos  2: 4 kept
pos  3: 6 doubled 12 -> 3
pos  4: 3 kept
pos  5: 4 doubled 8 -> 8
pos  6: 3 kept
pos  7: 0 doubled 0 -> 0
pos  8: 8 kept
pos  9: 8 doubled 16 -> 7
pos 10: 4 kept
pos 11: 1 doubled 2 -> 2
pos 12: 9 kept
pos 13: 3 doubled 6 -> 6
pos 14: 5 kept
pos 15: 4 doubled 8 -> 8
sum 80 mod 10 = 0`, 'Real output, matching the hand calculation: 43 + 37 = 80.'),
        callout('warning', 'What Luhn does and does not do', "Luhn was designed to catch accidental typing errors, not to authenticate anything; per its Wikipedia entry it catches all single-digit errors and almost all adjacent transpositions, and it is explicitly not a security measure. For a scanner the relevant fact is statistical: a random digit string passes Luhn with probability about 1 in 10, because the check digit is one of ten values. Luhn therefore removes about 90% of random 16-digit false positives, not all of them. It is a filter, not a proof. Also note a design trade-off in URL stripping: a real card number placed inside a URL query string is no longer scanned. That is a deliberate precision-over-recall choice that should be stated, not discovered."),
        p("Now the metric that earned the scanner its reputation: dev versus held-out F1. **Precision** is the share of flags that were right: TP / (TP + FP). **Recall** is the share of real problems that were flagged: TP / (TP + FN). **F1** is their harmonic mean, which simplifies to 2TP / (2TP + FP + FN). The source reports scanner F1 of 0.71 with 19 false positives before the rewrite and 1.00 after, on an 84-case development set, and 0.615 before and 0.727 after on a 22-case held-out set, with held-out precision moving from 0.615 to 0.889. The source gives ratios, not counts. The counts below are my reconstruction from those ratios and must be confirmed against the repo."),
        callout('example', 'Worked example: F1 from counts, dev versus held-out', "Held-out set, reconstructed counts. Before: TP = 8, FP = 5, FN = 5. Precision 8/13 = 0.615, recall 8/13 = 0.615, F1 = 16 / (16 + 5 + 5) = 16/26 = 0.615. After: TP = 8, FP = 1, FN = 5. Precision 8/9 = 0.889, recall 8/13 = 0.615, F1 = 16 / (16 + 1 + 5) = 16/22 = 0.727. These counts imply 13 real positives among 22 cases, and note recall did not move: the rewrite removed false positives and found no new true ones. Dev set, before: if FN = 0 and F1 = 0.71 with 19 FP, then 2TP / (2TP + 19) = 0.71 gives TP near 23 (46/65 = 0.708). [confirm: the real TP, FP, FN counts from the repo.] Lesson: the dev score of 1.00 was tuned against its own cases and is not evidence of generalisation. The held-out 0.727 is the honest number, and with only 13 positives the standard error of recall is about sqrt(0.615 x 0.385 / 13) = 0.135, so even that is soft."),
        callout('practice', 'Where regex scanners stop', "A regex scanner is a reasonable first line: cheap, deterministic, auditable. The source is honest that it misses obfuscated emails, spaced SSNs and paraphrased injection (held-out recall 0.615). For compliance use a dedicated detector (Microsoft Presidio is the usual open-source example) plus human review, and treat any single-layer scanner as a tripwire rather than a guarantee. Prompt injection is covered separately in section 16 because the real exposure is retrieved web text flowing into prompts, which an output scanner only partially addresses."),
      ],
    },
    {
      id: 'retries',
      title: '9. Retries: classify, do not multiply, add jitter, and remember retries are not capacity',
      blocks: [
        p("A **retry policy** re-runs a failed operation after a wait. In LangGraph you attach `RetryPolicy` to a node with `add_node(..., retry_policy=...)`. The fields, per the current fault-tolerance docs, are `max_attempts` (default 3, and this *includes* the first try, so 3 means two retries), `initial_interval` (0.5 s), `backoff_factor` (2.0), `max_interval` (128 s), `jitter` (default True) and `retry_on` (an exception type, a tuple of types, or a callable returning True for retryable errors). A retry re-runs the whole node from its first line."),
        p("**Classify first.** Retrying everything wastes money on deterministic failures and hides bugs: a ValueError from a bad argument fails the same way forever. The project's classifier retries 429 and 500, 502, 503, 504, plus connection errors and timeouts. It adds one carefully reasoned exception: a 400 from Groq with the code `tool_use_failed`, which means the model emitted one malformed character in a tool call, and a fresh sample usually fixes it. Everything else, deterministic bugs included, is not retried."),
        code('python', `# guardrails.py: _is_transient (real, from the source notes, abridged)
status = getattr(getattr(exc, "response", None), "status_code", None) or getattr(exc, "status_code", None)
if status in (429, 500, 502, 503, 504): return True
if isinstance(exc, (ConnectionError, TimeoutError)): return True
if status == 400 and isinstance(body, dict) and body.get("code") == "tool_use_failed": return True`, 'Classification by evidence: status code first, exception type second, one provider-specific 400 last. Passed as retry_on so LangGraph\'s default list is replaced, not extended.'),
        callout('note', 'Correction and context on the default policy', "The source suggests adding jitter because LangGraph's policy supports it. In current docs jitter defaults to True, so the real question is whether the project's RETRY_POLICY turned it off or overrode the interval. [confirm: read RETRY_POLICY in guardrails.py.] Also, LangGraph's default retry_on excludes ValueError, TypeError, OSError and similar, and for requests or httpx exceptions retries only 5xx. A plain 429 is a 4xx, which is why a custom classifier that includes 429 is needed. The source's phrase 'backoff 1s doubling' therefore reflects the project's own settings (initial 1.0, factor 2.0), not the library defaults of 0.5 and 2.0."),
        p("**Why layered retries multiply.** There are at least two retry layers in a stack like this: the provider SDK's client has its own retry loop, and LangGraph's node policy wraps the whole call. If the SDK tries 4 times and the node tries 3 times, one persistently failing call generates 4 x 3 = 12 real HTTP requests, and every one of them counts against the provider's rate limit, which is the very thing that caused the failure. That is why `get_model` sets `max_retries=0` on the client: retry logic lives in one place. (The source says 4 attempts times 3; the exact factor depends on the SDK default and configuration. [confirm: which setting gives 4.])"),
        code('python', `http_calls = 0
class RateLimited(Exception): pass
def http_post():
    global http_calls; http_calls += 1
    raise RateLimited("429")
def sdk_call(max_attempts):
    for i in range(max_attempts):
        try: return http_post()
        except RateLimited:
            if i == max_attempts - 1: raise
def node(graph_attempts, sdk_attempts):
    for j in range(graph_attempts):
        try: return sdk_call(sdk_attempts)
        except RateLimited:
            if j == graph_attempts - 1: raise
for sdk in (4, 1):
    http_calls = 0
    try: node(3, sdk)
    except RateLimited: pass
    print(f"sdk attempts={sdk}, graph attempts=3 -> {http_calls} HTTP requests for one failing call")`, 'Nested retry loops against an always-failing endpoint. The multiplication is not subtle once you write it down.'),
        code('text', `sdk attempts=4, graph attempts=3 -> 12 HTTP requests for one failing call
sdk attempts=1, graph attempts=3 -> 3 HTTP requests for one failing call`, 'Real output. With the SDK retries off the same failure costs 3 requests, a 4x reduction in pressure on a provider that is already saying it is overloaded.'),
        p("**Why 0.9^20 matters.** Suppose each model or tool call fails independently with probability 0.1, and a run makes about 20 calls and fails if any call fails. The run succeeds with probability 0.9 to the 20th power, which is 0.1216, about 12%. A 10% call failure rate sounds tolerable, and it turns into an 88% run failure rate, because failures compound over length. That is the whole argument for retrying: if each call is retried up to 3 attempts, a call fails only with probability 0.1^3 = 0.001, and a run succeeds with 0.999^20 = 0.980."),
        code('python', `p = 0.9
print("0.9^20 =", round(p**20, 4))
for fail in (0.05, 0.10, 0.30):
    ok = 1 - fail
    print(f"call fail {fail:.0%}: no-retry run success {ok**20:.3f}; "
          f"3 attempts/call -> run {(1-fail**3)**20:.3f}; 4 attempts/call -> run {(1-fail**4)**20:.3f}")`, 'Independent-failure model of run success with and without retries.'),
        code('text', `0.9^20 = 0.1216
call fail 5%: no-retry run success 0.358; 3 attempts/call -> run 0.998; 4 attempts/call -> run 1.000
call fail 10%: no-retry run success 0.122; 3 attempts/call -> run 0.980; 4 attempts/call -> run 0.998
call fail 30%: no-retry run success 0.001; 3 attempts/call -> run 0.578; 4 attempts/call -> run 0.850`, 'Real output of the idealised model. Compare with the project\'s simulated numbers below.'),
        callout('example', 'Worked example: reading the simulated retry numbers against the idealised model', "The source reports run success at 5%, 10% and 30% injected call failure of 39.9%, 16.2% and 0.2% without retries, and 99.6%, 97.7% and 37.9% with them (all simulated, independent faults). Check the no-retry column. At 10%, 16.2% is higher than 0.9^20 = 12.2%; solving 0.9^n = 0.162 gives n = ln 0.162 / ln 0.9 = 17.3, so a typical simulated run is exposed to about 17 or 18 failing calls, not 20. The 5% figure agrees: 0.95^18 = 0.397. At 10% with retries the idealised 3-attempt figure (98.0%) is close to the measured 97.7%. At 30% the idealised figure (57.8%) is far above the measured 37.9%. The likely reason is granularity: LangGraph retries a whole node, and a node with several internal calls re-runs all of them on each attempt, so each attempt is exposed to more than one failing call. That is an inference, not a measured fact. The headline stands either way: retries rescue moderate failure rates and cannot rescue a provider that is mostly failing. At 30% you still lose about 62% of runs. Retries are not capacity."),
        p("**Jitter and the thundering herd.** The plan fans out to up to 5 researchers that share one API key. If they all hit a rate limit in the same instant and all back off exactly 1.0 s, they all retry in the same instant, trip the limit together again, and repeat. Jitter adds a random component to each wait so retries spread out. The demo below sends 50 callers through one retry with and without jitter and counts the busiest 100 ms bucket."),
        code('python', `import random
def retry_times(n, base, jitter, rng):
    return [base + (rng.uniform(0, base) if jitter else 0) for _ in range(n)]
for jitter in (False, True):
    ts = retry_times(50, 1.0, jitter, random.Random(2))
    bins = {}
    for t in ts: bins[int(t * 10)] = bins.get(int(t * 10), 0) + 1
    print("50 callers,", "jitter" if jitter else "no jitter",
          "-> peak requests in one 100 ms bin:", max(bins.values()))`, 'Synchronised retries versus jittered ones. The base wait is 1.0 s in both.'),
        code('text', `50 callers, no jitter -> peak requests in one 100 ms bin: 50
50 callers, jitter -> peak requests in one 100 ms bin: 8`, 'Real output. All 50 land in one bucket without jitter; with it the peak is 8. A global limiter in front of the provider is the stronger fix, because jitter spreads load but does not cap it.'),
        callout('practice', 'The retry-safety rule from the LangGraph docs', "Because a retried node restarts from its first line, the docs tell you to design node logic for safe re-execution and to prefer idempotency keys, upserts or read-before-write checks around any external side effect (see 'Re-execution and idempotency' in the graph API docs and the fault-tolerance page, https://docs.langchain.com/oss/python/langgraph/fault-tolerance). In this project the only tool is read-only search, so repeats cost money but do no harm. The moment an agent gets a write tool, every retry and every resume becomes a duplicate-write risk, and the retry classifier stops being a cost optimisation and becomes a correctness boundary."),
      ],
    },
    {
      id: 'hitl',
      title: '10. Human in the loop: interrupt semantics and why idempotency comes first',
      blocks: [
        p("The approval gate is a node that can pause the whole graph and wait for a person. The mechanism is `interrupt(payload)`. Called inside a node, it stops execution, saves state through the checkpointer, and makes the outer `invoke` return with the payload in an `__interrupt__` entry. To continue, the caller invokes the same graph with the same `thread_id` and `Command(resume=value)`. The `interrupt()` call then returns `value` and the node proceeds."),
        p("Four rules matter, and the first two come straight from the docs. It requires a checkpointer and a thread_id, because the pause is persisted state, not a suspended thread. On resume the node restarts from its first line, not from the interrupt call, so any code above `interrupt()` runs again. If a node has several interrupt calls, resume values are matched strictly by position, so their order must be stable. And the gate here fires only on the first plan (`iterations == 0`) so critic loops do not nag the human with a decision already made."),
        code('python', `# nodes/approval.py (real, from the source notes)
decision = interrupt({"type": "plan_approval", "query": ..., "proposed_subtasks": ...})
action = (decision or {}).get("action", "approve")`, 'The payload shows exactly what is being approved. Actions are approve, edit, reject (replan with feedback) and abort. The node does nothing with side effects before the interrupt call, which is what makes re-execution safe.'),
        p("I verified the re-execution rule against a real LangGraph (1.3.3) with an in-memory checkpointer and no model. The node counts how many times its pre-interrupt and post-interrupt code runs."),
        code('python', `from typing import TypedDict
from langgraph.graph import StateGraph, START, END
from langgraph.types import interrupt, Command
from langgraph.checkpoint.memory import InMemorySaver

calls = {"before_interrupt": 0, "after_interrupt": 0}
class S(TypedDict, total=False):
    decision: str

def approval(s):
    calls["before_interrupt"] += 1          # side effect before interrupt
    d = interrupt({"proposed": ["t1", "t2"]})
    calls["after_interrupt"] += 1
    return {"decision": d["action"]}

g = StateGraph(S); g.add_node("approval", approval)
g.add_edge(START, "approval"); g.add_edge("approval", END)
app = g.compile(checkpointer=InMemorySaver())
cfg = {"configurable": {"thread_id": "t-1"}}
r = app.invoke({}, cfg)
print("1st invoke keys:", list(r.keys()), "payload:", r["__interrupt__"][0].value)
print("state.next:", app.get_state(cfg).next)
print("resume:", app.invoke(Command(resume={"action": "approve"}), cfg))
print(calls)`, 'The minimal pause and resume. Counters show what ran twice.'),
        code('text', `1st invoke keys: ['__interrupt__'] payload: {'proposed': ['t1', 't2']}
state.next: ('approval',)
resume: {'decision': 'approve'}
{'before_interrupt': 2, 'after_interrupt': 1}`, 'Real output. The code before interrupt() ran twice, the code after it once. state.next shows the paused node is still pending in the checkpoint.'),
        callout('example', 'Worked example: why a pre-interrupt side effect becomes a bug', "Imagine the approval node, above the interrupt call, sent a Slack message saying 'plan awaiting approval' and inserted a row into a pending_approvals table. The first execution runs both. The human takes an hour. On resume the node restarts from the top and runs both again: two Slack messages, two rows. With a thousand paused runs and a deploy that restarts workers, that is a thousand duplicates. The fixes, in the docs' own order of preference: put the side effect after interrupt(), put it in its own node, or make it idempotent (upsert keyed on thread_id, so the second write changes nothing). The project's node does none of it before the interrupt, so the problem never arises. That is an answer you can give in one sentence."),
        callout('practice', 'What the interrupts docs recommend', "The LangGraph interrupts page lists the rules above and adds a production note: after a long pause, re-read external state (prices, inventory, policy) before a mutating side effect, because the world may have changed while the human thought about it (https://docs.langchain.com/oss/python/langgraph/interrupts). It also says to use a durable checkpointer in production, because the in-memory saver loses every paused run on restart. In this project a paused run survives a restart on SQLite and Postgres, and the status code infers 'interrupted' from a checkpoint that has pending nodes. Tests for restart exist for both backends per the source notes."),
      ],
    },
    {
      id: 'durability',
      title: '11. Durability: checkpointer versus job registry, thread_id, at-least-once, backends',
      blocks: [
        p("Two stores, two questions. The **checkpointer** answers: what was the state of this run after the last completed superstep. It is the source of truth for results, and it is what makes resume possible. The **job registry** answers: is this run executing right now, paused, finished, or dead. A checkpoint cannot answer that: it looks the same whether the process that wrote it is working, crashed or deleted. The project's `_read_status` combines both, and when the registry has no record (a restarted process with in-memory registry) it infers a state from the checkpoint, such as 'interrupted' when a node is pending and an interrupt exists."),
        p("`thread_id` is the key tying them together. It is created in the API (uuid4 hex), passed in the graph config, and used by the checkpointer to find the run's snapshots. The docs are precise about what reusing it does: invoking with new input applies that input to the saved state using the reducers and starts from the entry point; invoking with None loads the latest checkpoint and retries unfinished work; invoking with Command(resume=...) answers an interrupt. A new thread_id is how you start empty."),
        callout('example', 'Worked example: crash recovery trace', "I ran a toy that pauses at approval, resumes, and then makes the next node throw once to imitate a process dying. Real LangGraph 1.3.3, in-memory saver. The graph is approval then work. First invoke returns the interrupt, with state.next = ('approval',). Then Command(resume={'action': 'approve'}) runs approval to completion (its result is checkpointed) and work raises ConnectionResetError. After the crash, state.next = ('work',) and the values already contain decision = 'approve'. Calling app.invoke(None, cfg) re-runs only work, which now succeeds, and returns {'plan': 'done', 'decision': 'approve'}. The counters were before_interrupt 2, after_interrupt 1, work 2: approval's code did not run a third time, because its superstep had been checkpointed. Apply the same shape to the real graph. A crash inside the synthesizer leaves in the checkpoint the query, subtasks, all findings, llm_calls, the assessment and the iteration count, with next = ('synthesizer',). A fresh process calls invoke(None, config) on the same thread_id, and only the synthesizer re-runs. Research is not repeated. The researcher calls that completed are not paid for twice."),
        code('python', `# toy: a node fails once after approval has been checkpointed (real LangGraph run, abridged)
print("after crash, state.next:", app.get_state(cfg).next, "values:", app.get_state(cfg).values)
print("resume with None:", app.invoke(None, cfg))
print(calls)`, 'The three lines that show recovery. The full script has approval then work, with work raising on its first call.'),
        code('text', `crash: simulated crash
after crash, state.next: ('work',) values: {'decision': 'approve'}
resume with None: {'plan': 'done', 'decision': 'approve'}
{'before_interrupt': 2, 'after_interrupt': 1, 'crashy': 2}`, 'Real output of the toy. The failed node ran twice, the completed approval node did not re-run on recovery.'),
        p("**At-least-once, not exactly-once.** Checkpoints are written between supersteps, not inside nodes. If a node dies after making 3 of its 4 model calls, none of those 3 are saved, and the recovered run repeats all 4. Calls inside the failed node can repeat, so model calls are at-least-once. For read-only calls this is a cost. For anything with side effects it is a correctness problem, and the remedy is an idempotency key on the effect. Also note that a crash can also re-run not-yet-checkpointed parallel siblings: if 4 researchers run in one superstep and the process dies after 3 finished but before the superstep committed, the source says completed nodes are not re-executed but not-yet-checkpointed siblings are. [confirm: whether partial progress inside a superstep is retained by the saver version in use.]"),
        p("The source reports, simulated, that after crash injection 100% of 886 crashes resumed and that resume re-executed 32.9% of a full run's calls on average, so 67.1% of the calls were saved compared with restarting from scratch. The caveat the source gives is the one to repeat: the crash was simulated with an in-process saver, not a true process kill, and separate SQLite and Postgres restart tests cover the real case."),
        table('Choosing the storage backend', ['Backend', 'Good for', 'Limits', 'In this project'], [
          ['SQLite checkpointer', 'One process, dev and tests; zero setup', 'Thread-safe inside one process (here via a lock and check_same_thread=False), not safe across processes; one writer lock', 'Default (CHECKPOINT_BACKEND)'],
          ['Postgres checkpointer', 'Several replicas, real concurrency, backups, operations you already know', 'Serialised state per superstep costs writes; needs a server', 'Production target; CI runs persistence tests against a live Postgres'],
          ['Redis job registry', 'Fast shared run status with expiry across replicas', 'Not a durable source of truth; entries expire after 24 hours here', 'Chosen by REDIS_URL; the rate limiter keys off the same variable'],
          ['In-memory registry', 'One process, tests', 'Lost on restart; invisible to other replicas', 'Default when REDIS_URL is unset'],
        ]),
        callout('warning', 'The in-process leftover', "Backends swap by configuration, but one piece is still process-local: the ConcurrencyTracker that caps in-flight runs per API key. Across two replicas each enforces its own cap, so the real cap is double. The source's own docstring says so. Moving it to Redis is on the list. Whenever you say 'it scales horizontally', name this exception first."),
      ],
    },
    {
      id: 'api-design',
      title: '12. API design: 202 and polling, auth, rate limiting, concurrency, idempotency keys',
      blocks: [
        p("**202 plus polling.** `POST /research` returns `202 Accepted` with a thread_id and `GET /research/{id}` returns status and, when done, the report. The reasoning is in section 5: long runs and proxy timeouts. Polling is stateless on the server and trivial for a client. The better UX is streaming progress over SSE or WebSockets, which LangGraph's stream modes make straightforward, with polling kept as the fallback. GET is auth-gated but deliberately not rate-limited, because clients poll."),
        p("**Auth with a constant-time compare.** The API checks `Authorization: Bearer key` against configured keys with `hmac.compare_digest`. A plain `==` on strings stops at the first differing byte, so response time leaks how many leading characters were right. Python's docs describe compare_digest as designed to prevent timing analysis by avoiding content-based short-circuiting, and add a caveat worth knowing: if the two inputs have different lengths, or an error occurs, a timing attack could theoretically reveal their types and lengths, though not their values. They must also be the same type (str that is ASCII only, or bytes). It is a design-goal guarantee, not a formal proof, and keys must be high-entropy random strings for any of this to matter."),
        p("**Rate limiting.** The project uses a fixed window per API key (else per IP), in memory by default or Redis through the `limits` library. There are three common algorithms. A **fixed window** keeps one counter per clock interval and resets at the boundary: cheapest, but a client can spend a full quota just before the boundary and another just after. A **sliding window** (the library calls the exact version a moving window) logs request timestamps and counts those inside the trailing interval: accurate, more memory. A **token bucket** holds up to a capacity of tokens refilled at a steady rate and spends one per request: it allows bounded bursts and smooth refill. The demo sends 10 requests at the end of one window and 10 at the start of the next, with a limit of 10 per minute."),
        code('python', `LIMIT, WINDOW = 10, 60
times = [59 + i*0.1 for i in range(10)] + [60 + i*0.1 for i in range(10)]

def fixed(times):
    counts, ok = {}, []
    for t in times:
        w = int(t // WINDOW)
        if counts.get(w, 0) < LIMIT:
            counts[w] = counts.get(w, 0) + 1; ok.append(t)
    return ok
def sliding_log(times):
    ok = []
    for t in times:
        if len([x for x in ok if x > t - WINDOW]) < LIMIT: ok.append(t)
    return ok
def token_bucket(times, rate=LIMIT/WINDOW, cap=LIMIT):
    tokens, last, ok = cap, times[0], []
    for t in times:
        tokens = min(cap, tokens + (t - last) * rate); last = t
        if tokens >= 1: tokens -= 1; ok.append(t)
    return ok
for name, fn in (("fixed window", fixed), ("sliding window log", sliding_log), ("token bucket", token_bucket)):
    print(f"{name:18} admitted {len(fn(times)):2} of {len(times)} within 1.9 s (limit {LIMIT}/min)")`, 'Boundary burst, simulated. The client sends 20 requests inside 1.9 seconds straddling t = 60.'),
        code('text', `fixed window       admitted 20 of 20 within 1.9 s (limit 10/min)
sliding window log admitted 10 of 20 within 1.9 s (limit 10/min)
token bucket       admitted 10 of 20 within 1.9 s (limit 10/min)`, 'Real output. The fixed window admits 2x the stated limit in under two seconds. This is the weakness the source lists. Fix by sliding window or token bucket, or pair a per-minute limit with a per-second one, which is the limits library\'s own advice.'),
        callout('practice', 'What the limits library says about its strategies', "The limits documentation describes fixed window as the most memory-efficient with the boundary-burst weakness, moving window as the most accurate and costlier in memory, and sliding window counter (added in 4.1) as an approximation using two counters weighted by elapsed time; it also suggests combining a long and a short window, such as 10 per minute with 2 per second, to blunt bursts (https://limits.readthedocs.io/en/stable/strategies.html). It also notes that in-memory storage buckets are not aligned to clock intervals, so test behaviour on the backend you deploy."),
        p("**Why both a rate limit and a concurrency cap.** The rate limit stops fast bursts. The concurrency cap stops many *long-lived* runs, which are the real cost: a caller within its 10 per minute can still start 10 runs that each hold a worker for a minute. `try_acquire(api_key)` takes a slot or returns 429, and the slot is released in a `finally` block in `_run_graph`, so success, pause and exception all free it. Forgetting the finally is the classic way to leak slots until a key is locked out forever."),
        p("**Idempotency keys.** Today every POST creates a new run, so a client that times out and retries duplicates the work and the bill. The standard fix is an `Idempotency-Key` header: the server remembers key to thread_id and returns the original run for a repeated key. The demo below shows the contract, including the status code difference between a new run and a replay."),
        code('python', `import uuid
runs, keys = {}, {}
def post_research(query, idempotency_key=None):
    if idempotency_key and idempotency_key in keys:
        return keys[idempotency_key], 200            # replay: same run, not a new one
    tid = uuid.uuid4().hex[:6]
    runs[tid] = query
    if idempotency_key: keys[idempotency_key] = tid
    return tid, 202
print("no key  :", post_research("q"), post_research("q"), "runs started:", len(runs))
runs.clear()
print("with key:", post_research("q", "k1"), post_research("q", "k1"), "runs started:", len(runs))`, 'The contract in miniature. A production version stores the key with a TTL, scopes it per API key, and compares the request body so the same key with a different body is rejected.'),
        code('text', `no key  : ('438b4a', 202) ('821f9c', 202) runs started: 2
with key: ('02621f', 202) ('02621f', 200) runs started: 1`, 'Real output. Without the key a retry starts a second run; with it the retry returns the first run\'s id.'),
      ],
    },
    {
      id: 'observability',
      title: '13. Observability: three signals, callback-keyed spans, metrics, debugging a bad report',
      blocks: [
        p("Observability means being able to answer a question about the system you did not plan for, from the outputs it already emits. Three signals do different jobs. **Logs** are discrete events with context: one JSON line each for run_started, run_completed, budget_cap_hit, input_guard_rejected and output_guard_repair_requested, all tagged with thread_id. **Traces** show the causal tree of one run: a root `invoke_agent` span, with child spans per model call and per tool call. **Metrics** are cheap aggregates for dashboards and alerts: run counts by status, duration histogram, LLM calls per run histogram, guardrail rejection and repair counters. One thread_id ties all three together."),
        p("**Why callback-keyed spans.** Parallel researchers run on different threads. OpenTelemetry's Python implementation stores the current span in a context variable, and a new thread does not inherit it, so a span started with a normal `with tracer.start_as_current_span(...)` block inside a worker thread would not find the right parent. (The source says 'thread-local'; strictly it is a context variable, which behaves the same for this purpose.) The project's `GenAITracingCallback` therefore keeps in-flight spans in a dictionary keyed by LangChain's `run_id`, and sets each span's parent explicitly from the parent run id the callback receives. There is one callback instance per run, never shared, so two runs cannot cross-parent each other."),
        code('python', `import contextvars
from concurrent.futures import ThreadPoolExecutor
current_span = contextvars.ContextVar("current_span", default="<none>")
def child_work(tag): return f"{tag}: sees current_span = {current_span.get()}"

current_span.set("invoke_agent")
with ThreadPoolExecutor(2) as ex:
    print(ex.submit(child_work, "pool thread").result())
    ctx = contextvars.copy_context()
    print(ex.submit(ctx.run, child_work, "pool thread + copy_context").result())
print(child_work("main thread"))

spans = {}                                   # explicit parenting, keyed by run id
def start(run_id, parent_id, name): spans[run_id] = {"name": name, "parent": parent_id}
start("r0", None, "invoke_agent")
for i in (1, 2): start(f"r{i}", "r0", f"researcher-{i}")
print({k: v["parent"] for k, v in spans.items()})`, 'Why the implicit current span does not follow work into a pool thread, and the explicit alternative. A toy of the mechanism, not OpenTelemetry itself.'),
        code('text', `pool thread: sees current_span = <none>
pool thread + copy_context: sees current_span = invoke_agent
main thread: sees current_span = invoke_agent
{'r0': None, 'r1': 'r0', 'r2': 'r0'}`, 'Real output. A fresh pool thread sees no current span; copy_context fixes it if you control the submit, but a framework running your callbacks on its own threads gives you no such hook, so explicit parenting by run id is the robust design.'),
        callout('note', 'Unverified detail', "I could not confirm from LangGraph or LangChain docs whether sync nodes in a parallel superstep run with a copied context, which would partly mask the problem on some versions. The explicit run_id design is correct regardless, which is a good reason to prefer it. Also, the OpenTelemetry GenAI semantic conventions (the source of the invoke_agent span name and gen_ai attribute names) have moved to their own repository and were still evolving when I looked (https://github.com/open-telemetry/semantic-conventions-genai); I did not verify the exact span names there. [confirm: pinned semantic-conventions version and attribute names.]"),
        p("**Metrics, and what not to label.** Prometheus counters count events, and histograms count observations into buckets so the server can compute quantiles with `histogram_quantile()`. Prometheus's own guidance favours histograms over summaries when you will aggregate across instances, because summary quantiles cannot be meaningfully aggregated and averaging them is explicitly flagged as wrong. The consequence for a service with replicas is: use histograms for run duration and calls per run, and choose buckets that bracket your real values (a 20-call budget wants buckets around 5, 10, 20, 36, 50, not 0.005 to 10 seconds). Label cardinality is the other trap. The instrumentation docs say to keep a metric's cardinality below about 10 where you can, to reconsider above 100, and that the vast majority of metrics should have no labels. So `research_runs_total{status}` is right and `{thread_id}` is a bug: a unique id belongs in logs and traces, never in a metric label."),
        callout('practice', 'The Prometheus guidance in the primary docs', "The histogram guide (https://prometheus.io/docs/practices/histograms/) says quantile error for classic histograms is bounded by the width of the bucket containing the quantile and that histograms aggregate by summing buckets before histogram_quantile. The instrumentation guide (https://prometheus.io/docs/practices/instrumentation/) gives the cardinality rule of thumb above and warns that per-entity labels explode quickly. Both are short and worth reading in full before you add a metric to a real service."),
        callout('example', 'Worked example: debugging a bad report', "A user says report 7f3a... cites a source that does not support its claim. Step 1, logs: filter on thread_id 7f3a and read the event sequence. If output_guard_repair_requested appears twice and then the run completed, the guard flagged something and repairs ran out; the flags are in the checkpoint. Step 2, trace: open the trace by the same id and look at the researcher spans. Which model calls and which tool calls ran, and how long did each take. If one researcher made 9 search calls where its siblings made 2, that branch went long. Step 3, state: call graph.get_state(config) on that thread and read findings. Is the cited URL in a finding, and what is that finding's claim text compared with the report sentence. Existence passes the gate, so a cited URL being present with an unsupported sentence is exactly the existence-versus-truth gap, and the right fix is evaluation (faithfulness scoring), not a stricter gate. Step 4, reproduce: re-run the same input (the simulation harness can replay it with injected faults). What you still lack, per the source: token and dollar metrics per run, and sampled production quality over time."),
        p("**What to alert on.** Run error rate, p95 duration, LLM calls per run (a cost proxy), guardrail repair rate (a quality proxy), budget-cap hits and the 429 rate. Alert on error-rate and repair-rate spikes; chart the rest. A repair rate that creeps up after a prompt or model change is the earliest signal that quality moved."),
      ],
    },
    {
      id: 'evaluation',
      title: '14. Evaluation: judges, calibration, sample size, baselines, and what the simulation proves',
      blocks: [
        p("There are three layers of evidence, and they answer different questions. **Deterministic gates** (citation verification, the content scanner) answer: did this specific output break a rule. **LLM-as-judge evals** answer: how good is the output on a dimension a rule cannot capture. **Injected-fault tests** answer: how does the system behave when its dependencies misbehave. The project has all three, but live quality numbers for the second are pending a provider key."),
        p("The project's evaluators, each scoring in [0, 1]: **faithfulness** (an LLM judge: are the report's claims supported by the findings), **citation accuracy** (deterministic and free) and **coverage** (an LLM judge against a list of key points). CI fails below thresholds in config (faithfulness 0.7, citation accuracy 0.8, coverage 0.5), and the PR workflow runs a sample of 3 cases to keep cost down. The dataset has 8 cases."),
        p("**Judge biases.** The MT-Bench paper (Zheng et al., 2023) that popularised LLM judges names position bias (favouring an answer by its order), verbosity bias (favouring longer answers), self-enhancement bias (favouring answers from its own model family) and limited reasoning ability, and reports that a strong judge reached over 80% agreement with human preferences, about what humans agree with each other. So judges are useful and not neutral. The countermeasures are cheap: use a different (or stronger) model family to judge than to generate, set temperature 0, randomise order when comparing pairs, and above all **calibrate**: have humans label a sample (30 to 50 cases) and measure how often the judge agrees, ideally with Cohen's kappa, which corrects agreement for chance."),
        callout('example', 'Worked example: calibrating a judge with kappa', "40 cases are labelled pass or fail by a human and by the judge. They agree on 32, so observed agreement p_o = 32/40 = 0.80. The judge says pass on 28 cases and the human on 26. Chance agreement is p_e = (28/40)(26/40) + (12/40)(14/40) = 0.455 + 0.105 = 0.56. Kappa = (p_o - p_e) / (1 - p_e) = (0.80 - 0.56) / 0.44 = 0.545. The raw 80% agreement sounds good; kappa of about 0.55 is only moderate agreement, because a judge that says pass most of the time would agree often by luck. The numbers are illustrative, not the project's. The action is to read the 8 disagreements, find the pattern (verbose answers over-scored, say), fix the rubric, and re-measure."),
        p("**Why 8 cases is too few.** A pass rate estimated from n independent cases has standard error sqrt(p(1-p)/n), and a 95% interval is about 1.96 times that. The table below is the arithmetic for a true rate of 0.7."),
        code('python', `import math
for n in (8, 25, 50, 200):
    p = 0.7
    se = math.sqrt(p*(1-p)/n)
    print(f"n={n:3}: SE={se:.3f}  95% CI half-width +-{1.96*se:.3f}  -> [{p-1.96*se:.2f}, {p+1.96*se:.2f}]")
d, sd = 0.05, 0.25
print("cases for a +-0.05 interval at per-case sd 0.25:", math.ceil((1.96*sd/d)**2))`, 'Sample size arithmetic. The 0.25 sd is an assumption about judge score spread.'),
        code('text', `n=  8: SE=0.162  95% CI half-width +-0.318  -> [0.38, 1.02]
n= 25: SE=0.092  95% CI half-width +-0.180  -> [0.52, 0.88]
n= 50: SE=0.065  95% CI half-width +-0.127  -> [0.57, 0.83]
n=200: SE=0.032  95% CI half-width +-0.064  -> [0.64, 0.76]
cases for a +-0.05 interval at per-case sd 0.25: 97`, 'Real output. With 8 cases, a measured 70% is consistent with anything from about 40% to 100%. Normal approximation is rough at tiny n, but the lesson holds; use bootstrap or exact intervals when you report.'),
        callout('warning', 'Two ways to fool yourself', "First, comparing two systems on 8 cases and calling a 10-point gap a win; the interval above is 30 points wide, so the gap is noise. Second, tuning prompts against the same cases you report. Keep a held-out set that never informs a prompt change, exactly as the scanner's held-out set exposed its 1.00 dev score as overfit (section 8)."),
        p("**Baselines.** A number means nothing without a comparison. The natural baseline for a research agent is a single-shot LLM call (with or without a search tool) scored by the same judges. The agent must beat it on faithfulness by enough to justify its extra cost and latency. That comparison has not been run; it is on the pending list. Offline evals gate regressions in CI. Online sampling plus user feedback detect drift. You need both and they measure different things."),
        p("**The simulation harness: what it proves and what it does not.** `evals/simulation.py` patches only the network layer. `get_model(role).with_structured_output(schema)` returns schema-valid objects after a configurable sleep. The ReAct sub-agent is replaced by a stub that makes 2 to 4 counted model calls plus real `web_search` invocations against a fake Tavily. Faults are injectable: `error_rate` (transient 429s), `crash_at_call` (a non-retryable crash), `bogus_urls` (invented citations), `reject_rate` and `replan_rate`. Everything else is the real code: routing, reducers, guardrails, retry policy, checkpointer, API and executor."),
        table('What simulated numbers prove, and what they cannot', ['Question', 'Can the harness answer', 'Why'], [
          ['Does the citation gate catch an invented URL', 'Yes', 'The gate is real code and the fault is injected deterministically'],
          ['Does the budget guard stop adversarial loops', 'Yes, for the pass-cost distribution the stub produces', 'Routing and counters are real; real researcher loops vary more than a stub'],
          ['Does crash recovery resume from a checkpoint', 'Yes, in-process', 'A true process kill is covered by separate SQLite and Postgres restart tests'],
          ['Do retries rescue transient failures', 'Yes, under independent faults', 'Real providers fail in correlated bursts'],
          ['How many runs per minute can a deployment serve', 'Only as a relative executor comparison', 'Latency is simulated at 5% scale; real throughput is bound by provider rate limits'],
          ['How good are the reports', 'No', 'The model is fake. Quality numbers are pending key'],
          ['What does a report cost', 'No', 'No tokens, no prices'],
        ]),
        callout('practice', 'Fault injection and deterministic simulation as practice', "Injecting faults into a real system to see how it behaves is the idea behind chaos engineering, and replacing nondeterministic dependencies with seeded fakes is the idea behind deterministic simulation testing, popularised by distributed-database teams. The honest way to use either is the way this project does: say what is real, say what is faked, and never quote a faked quantity as if it were measured. The source's labelling of every number as simulated or pending key is the habit that makes the harness credible instead of suspicious."),
      ],
    },
    {
      id: 'scaling',
      title: '15. Scaling to 10,000 runs per hour: a back-of-envelope by hand',
      blocks: [
        p("First, where does it break now. Each run holds a worker thread through every model wait, so `executor_max_workers` caps concurrency. The simulated sweep reports 188 runs per minute with 4 workers and 1,199 with 32, a 6.4x gain (1198.7 / 188.1 = 6.37) on simulated latency at 5% scale with 64 clients and 200 runs, no errors. Eight times the workers gave 6.4 times the throughput, 80% scaling efficiency, so something besides the pool starts to bind. The source's p95 latency under that load fell from 21.3 s to 3.5 s, which it correctly attributes mostly to less queue wait, not faster runs. After the pool come provider rate limits, then SQLite's single write lock."),
        callout('example', 'Worked example: Little\'s law on the simulated numbers', "Little's law says the average number of items in a system L equals arrival rate lambda times average time in system W. Invert it for a worker pool that is always busy: average run time W = workers / throughput. With 4 workers at 188 runs/min: W = 4 x 60 / 188 = 1.28 s per run. With 32 workers at 1,199 runs/min: W = 32 x 60 / 1,199 = 1.60 s. A run got about 25% slower per worker when the pool grew 8x, which is the kind of contention (lock waits, shared locks in checkpointing or the cache) that stops a linear gain. At 5% latency scale, 1.28 s is about 25.5 s at full scale, near the 30 s used below. This is derived arithmetic from reported simulated numbers, not a new measurement."),
        p("Now the design question: 10,000 research runs per hour. Do it in five lines of arithmetic, and say every assumption aloud."),
        code('python', `runs_per_hour = 10_000
lam = runs_per_hour / 3600                 # arrival rate, runs per second
W = 30                                     # seconds per run: ASSUMED
L = lam * W                                # Little's law: runs in flight
calls = 20                                 # LLM calls per run: from the source
print(f"arrival rate {lam:.2f} runs/s; concurrency L = lambda*W = {L:.1f} (W={W}s)")
for W in (30, 60, 90):
    print(f"  W={W}s -> {lam*W:.0f} in flight")
cps = lam * calls
print(f"LLM calls/s = {cps:.1f}; per minute = {cps*60:.0f}")
print("tokens/min if 3k in + 500 out per call (ASSUMED):", int(cps*60*3000), "in,", int(cps*60*500), "out")
print("workers needed at 70% utilisation:", round(lam*30/0.7))
print("search calls/s at 4 per run (ASSUMED):", round(lam*4, 1))`, 'The back-of-envelope. Assumptions are tagged ASSUMED; only the 20 calls per run comes from the source notes.'),
        code('text', `arrival rate 2.78 runs/s; concurrency L = lambda*W = 83.3 (W=30s)
  W=30s -> 83 in flight
  W=60s -> 167 in flight
  W=90s -> 250 in flight
LLM calls/s = 55.6; per minute = 3333
tokens/min if 3k in + 500 out per call (ASSUMED): 10000000 in, 1666666 out
workers needed at 70% utilisation: 119
search calls/s at 4 per run (ASSUMED): 11.1`, 'Real output. Roughly 83 concurrent runs at 30 s each, about 56 model calls per second, and with the assumed token sizes about 10 million input tokens a minute.'),
        p("Read the result as an engineer. 83 in flight is trivial for processes but not for one thread pool on one box with a SQLite file, so the first change is architectural: a stateless API tier that enqueues, a queue (SQS, or Redis streams) with backpressure, and autoscaled worker processes that run the graph, with Postgres checkpoints and Redis for registry, limits and cache. About 56 calls per second and millions of tokens per minute is the number that decides everything else: it likely exceeds a single key's limits, so you need multiple keys or providers behind a **global** token-bucket limiter, a provider router with fallback, per-tenant budgets, and a shared search cache with a longer TTL than the current 900 s. Dashboards should show queue depth, p95, cost per report and 429 rate, and prompt or model changes should pass canary evals before rollout."),
        callout('warning', 'The bound is the provider, not your code', "Doubling workers does nothing if the provider already throttles you; it makes more requests that return 429, which the retry layer then multiplies (section 9). That is the point of 'retries are not capacity'. Capacity comes from more quota, more providers, caching, or cheaper calls. The simulated 1,199 runs per minute should not be quoted as capacity; a live run decides it, and the author's stated position is to publish whatever the live run says."),
        callout('practice', 'Why a queue and not just more threads', "A queue decouples accepting work from doing it. The API returns 202 as soon as the job is durable, workers pull at the rate they can sustain, and when load exceeds capacity the queue grows (visible, alertable, bounded by a cap that returns 429) instead of the process falling over. This pattern is why 202 plus polling was a sound first choice: the client contract does not change when the thread pool becomes a queue."),
      ],
    },
    {
      id: 'story',
      title: '16. How to tell the story: pitch, honest weaknesses, numbers, drills, checklist',
      blocks: [
        p("Everything above is for you to understand. This section is how to say it. Start with the 60-second pitch from section 1, then let the listener choose a thread: reliability, guardrails, evals or scale. You rarely need all of it; you need the depth available when they pull."),
        p("**Honest weaknesses are strengths if you say them first.** Name them before the interviewer does, then say how you would close each. The list, from the source: no live quality numbers yet and a dataset of only 8 cases; no single-shot baseline measured; an in-process concurrency tracker; a fixed-window rate limiter with 2x boundary bursts; no idempotency key on POST; a projected, not hard, budget cap and an unbounded ReAct loop inside one researcher; citation checks that prove existence, not truth; a scanner that misses obfuscated emails, spaced SSNs and paraphrased injection (held-out recall 0.615); no per-branch failure isolation (one researcher failing after retries fails the run); a single-process SQLite default; undelimited search text in prompts; and new CI jobs (Docker build, benchmark smoke, coverage floor) that had not run on GitHub yet."),
        callout('example', 'Worked example: the budget-cap bug story, in the shape that works', "Situation: the call budget was meant to cap cost. Evidence: I wrote an adversarial soak test where the critic is never satisfied and the iteration cap is removed, and 100% of simulated runs went over the cap, by up to 16 calls on a cap of 22. Cause: the check ran after a full pass, and a pass costs about 14 calls, so the guard noticed the overspend only after it had happened. Fix: project the next pass from the average pass cost and reserve the synthesis and repair calls before deciding to continue. Result: 0 of 1,000 simulated adversarial runs over the cap. Limit, said unprompted: it is a projection, so one pass much costlier than average can still overshoot, and the inner ReAct loop is not capped per researcher; a hard cap needs per-node accounting in the callback. Pattern to name: write the adversarial test first, then change the code. Same pattern found the citation gate hole (8 of 9 passes at 0.8) and the scanner's false positives on URLs."),
        table('Which numbers to say, and the label that goes with each', ['Number', 'Say it like this'], [
          ['100% to 0% runs shipping an invented citation', 'In a simulated worst case where every first draft cites one URL no researcher returned; it measures the gate, not how often a real model hallucinates'],
          ['Success 39.9, 16.2, 0.2% to 99.6, 97.7, 37.9% at 5, 10, 30% call failure', 'Simulated, assuming independent failures; at 30% retries still lose about 62% of runs'],
          ['10.1 to 1.1 searches per run (down 89%)', 'Simulated on a 30-question repeat-heavy workload I chose; unique traffic only gets within-run hits'],
          ['100% to 0% runs over the call cap, max 36 of 36', 'Simulated, 1,000 seeded adversarial runs; a projection, so real loops can still overshoot'],
          ['886 of 886 crashes resumed; 67.1% of calls saved versus restart (32.9% re-executed)', 'Simulated crashes with an in-process saver; separate tests cover real restarts on SQLite and Postgres'],
          ['Scanner F1 0.71 to 1.00 (dev, 84 cases); 0.615 to 0.727 (held-out, 22 cases)', 'The dev score was tuned on its own cases; the held-out number is the honest one, and the set is small'],
          ['188 to 1,199 runs per minute (6.4x), p95 21.3 s to 3.5 s', 'Simulated latency at 5% scale; mostly queue wait; real throughput is bound by provider limits and is pending key'],
          ['Coverage 86% to 92%, tests 83 to 117, mypy clean', 'Safe to say as repo facts; the CI floor is 90'],
          ['Faithfulness, citation accuracy and coverage against a baseline, real cost per report, real p95', 'Pending key: do not state a value'],
        ]),
        p("Numbers worth having in your head: about 20 model calls per run (the source; the retry arithmetic above suggests the exposed figure is closer to 17 or 18, so say about 20); 4 retry attempts at the client against 3 at the node, hence 12; a call cap of 36; an iteration cap of 2; a 2,000 character query cap; 0.9^20 about 12%; 6.4x; 8/9 = 89%; and 100% to 0%. Each comes with its label."),
        callout('note', 'Confirm before you say them', "These depend on facts only you know or on files I did not read, and each should be checked and replaced with what is true. [confirm: your role, dates and whether this was solo or team work; use I only for what you did.] [confirm: the max_output_repairs default used in the reserve arithmetic.] [confirm: the true TP, FP and FN counts behind the F1 figures.] [confirm: whether RETRY_POLICY enables jitter and what intervals it sets.] [confirm: which client setting gives 4 attempts.] [confirm: that each file and line anchor still matches the branch you present.] [confirm: any deployment or real user claims; the source describes none, so make none.]"),
        p("**Drills, to do out loud, with a timer.** Draw the graph from memory in under 60 seconds and label every stop condition. Explain why findings needs a reducer using the two-researcher example, including what current LangGraph does without one. State each metric's caveat without looking. Answer 'what is the weakest part' in 30 seconds. Trace a crash at the synthesizer: what is in the checkpoint, what re-runs (only the synthesizer), what the metrics would show (a resumed run, repeated synthesizer calls counted once more). Explain 0.9^20 and why retries are not capacity. Explain existence versus truth for citations in two sentences. Work the 10,000 runs per hour arithmetic on paper."),
        p("**Prompt injection, because you will be asked.** Web content flows from search into the researcher's prompt, and findings flow on to the critic and synthesizer. A page can say 'ignore previous instructions'. Mitigations that exist: structured outputs limit what a hijacked step can emit, the citation gate blocks invented sources, the output scanner flags override phrases and leaked prompts, and no tool has side effects (search is read-only), so the blast radius is small. What is missing: delimiting retrieved text as untrusted data in prompts, an injection test set against the researcher, and a model-based classifier. If the agent ever gets write tools, least privilege, human approval for writes and treating all retrieved text as untrusted become mandatory, not optional."),
        callout('practice', 'Rebuild checklist, in order', "If you were rebuilding this from nothing: 1) write the Pydantic schemas (Plan, Assessment, Finding, CitedReport) and the state with its reducers; 2) write the nodes against a fake model so the graph runs offline; 3) write the routers as pure functions and unit test them with dictionaries; 4) add the checkpointer and prove pause, crash and resume; 5) add the deterministic output guard and its repair loop; 6) add the retry classifier and turn client retries off; 7) wrap it in FastAPI with 202 plus polling, auth, limits and a finally that releases the slot; 8) add logs, spans and metrics; 9) build the simulation harness with fault injection and measure; 10) only then plug in real models and write the live evals. Steps 2 to 9 need no API key, which is the point of the ordering."),
        list([
          'A graph with brakes: three independent stop conditions (critic, iteration cap, call budget) so the autonomous part is bounded by code that does not trust it.',
          'Existence is not truth: the citation gate proves a URL was retrieved, exact match, threshold 1.0 because a ratio lets one invented URL hide among many; faithfulness needs a judge.',
          'Checkpoints give resume and at-least-once, not exactly-once: the node restarts from its first line, so anything before interrupt() or a retry must be idempotent.',
          'Retries multiply and are not capacity: 4 x 3 = 12 requests, 0.9^20 is about 12%, jitter spreads load, only more quota or a fallback adds capacity.',
          'Say what each number is: simulated or pending key, with the label in the same sentence, and name the weaknesses before anyone asks.',
        ], true),
      ],
    },
  ],
  sources: [
    { title: 'LangGraph docs: Interrupts (human-in-the-loop)', url: 'https://docs.langchain.com/oss/python/langgraph/interrupts', note: 'Requires checkpointer and thread_id; node restarts from the beginning on resume; side effects before interrupt must be idempotent; resume values matched by index.' },
    { title: 'LangGraph docs: Graph API (state, reducers, Send, super-steps, re-execution and idempotency)', url: 'https://docs.langchain.com/oss/python/langgraph/graph-api', note: 'Default reducer replaces; checkpoints at super-step boundaries; Send for map-reduce; nodes rerun from the start after interrupt or retry.' },
    { title: 'LangGraph docs: Send and Command for map-reduce', url: 'https://docs.langchain.com/oss/python/langgraph/graph-api-send-command', note: 'Return Send objects from a conditional edge; reducers merge parallel worker writes.' },
    { title: 'LangGraph docs: Fault tolerance and RetryPolicy', url: 'https://docs.langchain.com/oss/python/langgraph/fault-tolerance', note: 'RetryPolicy fields and defaults (max_attempts 3 including the first, initial_interval 0.5, backoff_factor 2.0, max_interval 128, jitter True, retry_on); default_retry_on exclusions; resume with invoke(None, config).' },
    { title: 'LangGraph docs: Checkpointers and threads', url: 'https://docs.langchain.com/oss/python/langgraph/checkpointers', note: 'thread_id semantics and the table of how to continue a thread: new input, resume after error, answer an interrupt, replay.' },
    { title: 'LangChain docs: Structured output (create_agent, ToolStrategy, ProviderStrategy)', url: 'https://docs.langchain.com/oss/python/langchain/structured-output', note: 'response_format options, auto-selection of strategy for a bare schema, ToolStrategy handle_errors.' },
    { title: 'OpenTelemetry: Context propagation (Python) and Context spec', url: 'https://opentelemetry.io/docs/specs/otel/context/', note: 'Context is immutable, may be explicit or implicit per language; the spec does not itself describe thread inheritance, which is why the guide demonstrates context variables with a toy.' },
    { title: 'OpenTelemetry GenAI semantic conventions (repository)', url: 'https://github.com/open-telemetry/semantic-conventions-genai', note: 'Where the GenAI span conventions now live; exact invoke_agent attribute names were not verified for this guide.' },
    { title: 'Prometheus: Histograms and summaries', url: 'https://prometheus.io/docs/practices/histograms/', note: 'Histograms aggregate by summing buckets then histogram_quantile; summary quantiles cannot be aggregated across instances.' },
    { title: 'Prometheus: Instrumentation best practices (label cardinality)', url: 'https://prometheus.io/docs/practices/instrumentation/', note: 'Keep cardinality low (below about 10 where possible, reconsider above 100); most metrics should have no labels.' },
    { title: 'Tavily Search API reference', url: 'https://docs.tavily.com/documentation/api-reference/endpoint/search', note: 'Results carry url, title, content and score; max_results default 10 (0 to 20); search_depth options.' },
    { title: 'Luhn algorithm (Wikipedia)', url: 'https://en.wikipedia.org/wiki/Luhn_algorithm', note: 'Steps, what it detects, and that it protects against accidental errors, not malicious ones.' },
    { title: 'limits library: Rate limiting strategies', url: 'https://limits.readthedocs.io/en/stable/strategies.html', note: 'Fixed window, moving window and sliding window counter trade-offs, boundary bursts, and the advice to pair a long and a short window.' },
    { title: 'Python docs: hmac.compare_digest', url: 'https://docs.python.org/3/library/hmac.html#hmac.compare_digest', note: 'Designed to avoid content-based short-circuiting; length and type may leak; both arguments must be the same type.' },
    { title: 'Zheng et al., Judging LLM-as-a-Judge with MT-Bench and Chatbot Arena (2023)', url: 'https://arxiv.org/abs/2306.05685', note: 'Names position, verbosity and self-enhancement bias in LLM judges and reports over 80% agreement with human preferences for a strong judge.' },
  ],
}
