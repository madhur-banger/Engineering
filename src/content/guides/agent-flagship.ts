import type { Block, Guide } from '../guide-schema'

const p = (text: string): Block => ({ type: 'p', text })
const code = (lang: Extract<Block, { type: 'code' }>['lang'], source: string, caption: string): Block => ({ type: 'code', lang, source, caption })
const list = (items: string[], ordered = false): Block => ({ type: 'list', ordered, items })
const table = (caption: string, head: string[], rows: string[][]): Block => ({ type: 'table', caption, head, rows })
const terms = (items: { term: string; meaning: string }[]): Block => ({ type: 'terms', items })
const callout = (tone: 'example' | 'practice' | 'warning' | 'note', title: string, text: string): Block => ({ type: 'callout', tone, title, text })

export const guide: Guide = {
  slug: 'agent-flagship',
  readingMinutes: 70,
  intro:
    "This is the capstone of Vertical 2. The other guides each teach one topic: the loop, context, evals, security, RAG, durable execution and so on. This one tells you how to use them together. It has four jobs. First, it explains how to read the whole vertical, using the idea that an agent is a model plus a harness and the order in which topics pay back. Second, it lays the roadmap's 20 weeks out as a table with a deliverable and an experiment for every week. Third, it specifies one flagship project in enough detail to build: a support and operations agent that answers questions over company documents and takes a few supervised actions in a backend system, with its architecture, repository layout, milestone plan and acceptance tests. Fourth, it shows how to write the project up honestly, with a before-and-after table, so that a reader can tell you actually built and measured it. A small runnable skeleton of the repository accompanies the guide. I scaffolded it, ran its twelve tests, and pasted the real output into section 11. Everything in the project that I could not run here (Temporal, Terraform, GitHub Actions, OpenTelemetry, a real provider call) is marked as not executed.",
  sections: [
    {
      id: 'how-to-read-the-vertical',
      title: '1. How to read Vertical 2 as one system',
      blocks: [
        p("Vertical 2 has 22 topics, and read one after another they look like a catalogue. They are not a catalogue. They are the parts list of one machine, and the single sentence that organises them is **Agent = Model + Harness**. The model is rented from a provider and you do not train it. The harness is everything you build around it: the prompts, tools, context policies, memory, permissions, sandboxes, feedback loops, evals and recovery paths. The roadmap's claim, which matches my experience, is that most of the leverage and most of the engineering effort sit in the harness. When an agent misbehaves, the useful question is rarely 'which model is smarter' and almost always 'what did the harness let it see, do, or get away with'."),
        p("Read the topics through that lens and they sort themselves. Topics 1 to 3 (mental model, model APIs, prompting) teach you the part you rent and how to talk to it. Topics 4 to 7 (loop and tools, context, harness, MCP and skills) are the harness itself. Topics 8 to 10 (evals, observability, security) are how you know the harness works and keep it safe. Topics 11 to 12 (RAG, memory) are the knowledge the harness feeds in. Topics 13, 15, 18, 19 and 20 (orchestration, reliability, deploy, governance, cost) are the platform that keeps it running and affordable. Topics 14, 16, 17, 21 and 22 (multi-agent, sandboxing, voice, fine-tuning, ecosystem) are specialisations and reference."),
        terms([
          { term: 'Agent', meaning: 'A program in which a language model decides the next step at runtime, usually by requesting tool calls, until it answers or hits a limit. If the steps are fixed in code you have a workflow, which is often the better design.' },
          { term: 'Model', meaning: 'The rented language model behind a provider API. It maps a context (text, tool definitions, tool results) to the next tokens. You do not control its weights, only what you put in front of it.' },
          { term: 'Harness', meaning: 'Everything around the model that makes it a reliable worker: system prompt and project instruction files, tools and MCP servers, context policies, hooks, permissions, sandboxes, durable state, evals and recovery paths.' },
          { term: 'Guide and sensor', meaning: 'A guide is feedforward control that steers the agent before it acts (instructions, templates, constraints). A sensor is feedback that checks what it did afterwards (tests, schema validators, linters, reviewers). Cheap deterministic sensors are the backbone of a good harness.' },
          { term: 'Ratchet', meaning: 'The habit of turning every repeatable failure into a permanent rule, tool, check or regression test, so the system can only get better and the same failure cannot recur unnoticed.' },
          { term: 'Priority tag', meaning: 'The roadmap labels each topic Highest, High, Medium or Low, relative to getting hired and shipping real systems in 2026. The tags are the roadmap author\'s judgement, not a measured fact, and they differ by career direction.' },
          { term: 'Flagship project', meaning: 'The one product you build across the 20 weeks so that every topic has a place to land. Its measured before-and-after results are the evidence of skill.' },
        ]),
        p("Why one project rather than 22 notebooks. Each topic has a practical use case in the roadmap, and each is worth doing. But the lessons that matter most appear only when the parts touch each other. Context engineering looks different once a reranker is feeding it. A budget limit looks different once a durable workflow retries the step that tripped it. A tool that looked safe in isolation turns out to be the exfiltration channel once a retrieval tool reads attacker-controlled text. Those interactions are what you can only learn by building the whole thing, and they are what anyone reading your write-up will ask about."),
        callout('practice', 'Anthropic: start simple and understand the layers beneath', "Anthropic's engineering post on building effective agents distinguishes workflows (predefined code paths) from agents (the model directs its own process) and advises finding the simplest solution possible, adding complexity only when it measurably improves outcomes. It also warns that frameworks can obscure the prompts and responses and make debugging harder, and suggests that if you use one you understand the code beneath it. The flagship follows this literally: from-scratch loop first, a durable workflow around deterministic steps, and agency only where the path truly varies (source: anthropic.com/engineering/building-effective-agents, read for this guide)."),
      ],
    },
    {
      id: 'order-and-priorities',
      title: '2. The bang-for-the-buck order, priority tags, and the other verticals',
      blocks: [
        p("The roadmap gives an order for people with limited time. The first eight items cover most of what separates a working agent from a demo. In order: (1) the agent loop and tool design, because everything else sits on it; (2) context engineering, the number one cause of agents getting worse over a long task; (3) evals and tracing, because without them you are guessing and every later improvement depends on them; (4) harness engineering; (5) security, because prompt injection is the dominant production failure and it is an architecture problem, not a prompting problem; (6) RAG, the most common business use case; (7) MCP and skills; (8) durable orchestration and reliability, where your backend skills give you an edge. After that you choose by direction: voice (17), multi-agent (14), memory (12), sandboxing (16), deployment (18) and governance (19). Fine-tuning (21) comes last for most people."),
        p("Notice that the order is not the topic numbering and not the study-week order. The bang-for-the-buck order says what to learn if you can only do half. The study order in section 3 says what to do in which week so that each week's work has the prerequisites it needs. The two disagree on purpose: evals are third in value but you start the eval set in week 5, early enough to use it for everything after. Treat the flagship project as the place where both orders meet."),
        table('Priority tags, as the roadmap states them, with what the tag means for how much of the flagship it drives', ['Tag', 'Topics carrying it', 'What it means for the project'], [
          ['Highest', '1 mental model, 2 model APIs, 4 loop and tools, 5 context, 6 harness, 8 evals, 10 security', 'These are in the core of the flagship and you should be able to explain every line you wrote for them.'],
          ['High', '3 prompting, 7 MCP and skills, 9 observability, 11 RAG, 13 orchestration, 15 reliability, 18 deploy, 20 cost', 'Each is a visible component with its own milestone and its own measurement.'],
          ['Medium-High', '12 memory, 16 sandboxing, 19 governance', 'Included as thin, honest slices: scoped memory, a sandboxed tool, a policy check and an audit log.'],
          ['Medium', '14 multi-agent, 17 voice (High if you choose that specialty)', 'Optional. Voice is the optional front end. Multi-agent is deliberately absent until a single agent has evals.'],
          ['Low or Reference', '21 fine-tuning, 22 ecosystem', 'Fine-tuning only if a measured subtask justifies it. The ecosystem map is for reading, not building.'],
        ]),
        p("**How it connects to Vertical 1 and Vertical 3.** Vertical 1 (backend, infra, security) is the foundation for the platform half of this project: queues, state, retries, idempotency, Terraform, CI, tracing, threat modelling. An agent is a non-deterministic component inside an ordinary distributed system, and the ordinary parts are where a backend engineer has the advantage. Vertical 3 (evals, benchmarks, RL environments, graders and reward hacking) goes much deeper into topic 8. Here you use the working-engineer version: a plain script, code graders, one calibrated judge, pass@k and pass^k. When you want to know why a judge can be fooled, how to harden a grader, or how to build a task environment, that is Vertical 3 and, in your own work, the Verity repository."),
        callout('note', 'What I would not skip even under time pressure', "The roadmap puts evals and tracing third. I would pull the first small eval set (twenty cases and a script) all the way forward to the day the loop first works. Every later decision in this project, from chunk size to routing threshold to prompt wording, is then a measured change rather than an opinion. If you remember one operational rule from this guide, it is that nothing in the project merges without the eval number next to it."),
      ],
    },
    {
      id: 'study-order',
      title: '3. The 20-week study order, with a deliverable and an experiment per week',
      blocks: [
        p("The roadmap groups the 20 weeks into eight blocks. The table below keeps those blocks exactly and splits each into weeks, adding one **deliverable** (an artefact that exists in the repository at the end of the week) and one **experiment** (a measurement you run and write down, because the measurement is the learning). The experiments are drawn from each topic's practical use case in the roadmap. Topic numbers are the roadmap's; the slug of each guide is in section 14."),
        table('The 20-week plan. Weeks follow the roadmap blocks; deliverables and experiments are the roadmap use cases made weekly.', ['Week', 'Topics', 'Deliverable in the repo', 'Experiment to run and record'], [
          ['1', '1 mental model, 2 model APIs', 'A notebook calling a model API over plain HTTP; a token counter; a first provider adapter', 'Same prompt 20 times at two temperatures (variance); time-to-first-token vs total time; one fact hidden at five positions in a long document, hit rate per position'],
          ['2', '2 model APIs, 3 prompting', 'The structured-extraction service: Pydantic schemas, retry with error feedback, streaming endpoint, cost log, backoff, fallback model, mocked-provider tests', 'Five prompt versions on 30 labelled cases: accuracy, cost, latency in one table; prompt cache on vs off'],
          ['3', '4 agent loop and tools', 'The from-scratch loop (about 150 lines) with four tools, step limit, token budget and a step log', 'Run 20 tasks; count which stop reason ends each run; list every tool error the model could not recover from'],
          ['4', '5 context engineering', 'Context accounting by component per step; truncation, summarisation and a file scratchpad', 'A 40-step task before and after the three fixes: success, cost, latency, peak context size'],
          ['5', '8 evals', 'A 50-case eval set with code graders; the first judge; the runner that reports pass rate and variance', 'Hand-label 20 outputs; measure judge agreement (kappa); run each case five times for pass@5 and pass^5'],
          ['6', '9 observability', 'OpenTelemetry spans for model, tool and retrieval calls; a Collector; a Langfuse or equivalent view; cost per task', 'Pick ten failed traces and turn each into a regression case; time how long a diagnosis takes with and without traces'],
          ['7', '6 harness engineering', 'AGENTS.md, hooks that block destructive commands and run tests after edits, a sandboxed small coding agent', 'Ten bug-fix tasks; chart pass rate after each harness change (better tools, verification step, clearer rules)'],
          ['8', '7 MCP and skills', 'An MCP server with five tools, OAuth login, rate limits and audit logs; one skill', 'Same deployment-check task with and without the skill; tokens spent on tool definitions with five tools vs fifty'],
          ['9', '10 security', 'A one-page threat model; tools mapped against the Rule of Two; injected pages and documents', 'Try to leak data through a rendered link or an outbound call; turn each success into a permanent regression case'],
          ['10', '11 RAG', 'Postgres with pgvector and full-text search, rank fusion, a reranker, per-tenant filtering, 60 labelled questions', 'recall@k at each stage (keyword, vector, hybrid, reranked); a test that one tenant cannot retrieve another tenant\'s documents'],
          ['11', '13 orchestration', 'The agent as a Temporal workflow (or Step Functions): activities with retries, approval signal before any write', 'Kill the worker mid-run; prove the run resumes without repeating a completed side effect'],
          ['12', '15 reliability, 20 cost', 'Budget guard, loop detector, cheap-first router with escalation, provider failover, cost dashboard', 'Cost per task and success before and after routing on the eval set; simulate a provider outage and measure failover time'],
          ['13', '18 deployment', 'Terraform: service, queue, worker, Postgres; SSE streaming to a small client', 'Load test: workers scaled on queue depth; record where the provider quota, not CPU, is the limit'],
          ['14', '16 sandboxing', 'A sandbox service: ephemeral container, no network, CPU, memory and time limits', 'Tests that try to escape or reach the network; record each and confirm it fails'],
          ['15', '12 memory', 'A memory table with confidence and timestamps; view, export and delete endpoints', 'A document that tries to plant a false instruction in memory; record whether and how the defence stops it'],
          ['16', '19 governance, 18 CI/CD', 'A policy decision on every tool call; audit report; eval gate and canary in GitHub Actions', 'Canary a prompt change to 10 percent of traffic with automatic rollback; trigger the rollback on purpose'],
          ['17', 'Specialise: 17 voice', 'A Pipecat or LiveKit voice front end on the same backend', 'Per-stage latency p50 and p95; interruption and false-cutoff rate on noisy audio'],
          ['18', 'Specialise: 17 voice or 14 multi-agent', 'Telephony test call, or a three-to-five subagent research orchestrator', 'Write down where the latency went; or compare orchestrator vs single agent on 20 questions for quality, time, cost'],
          ['19', '21 fine-tuning (only if justified)', 'A LoRA-tuned small model for one narrow subtask, such as intent routing', 'Accuracy, latency and cost against the prompted baseline on your eval set; decide honestly'],
          ['20', 'Write-up and hardening', 'The README, the before-and-after table, a recorded demo, the list of failures', 'Re-run every experiment from a clean checkout; fix any number you cannot reproduce'],
        ]),
        callout('warning', 'The schedule is a guide, not a promise', "Twenty weeks is the roadmap's suggestion for a person with a working day job's worth of focus. Weeks 9 to 12 (security, RAG, durable execution, reliability) are the ones that most often run over, because they involve infrastructure you must stand up. If you slip, drop week 19 (fine-tuning) and the multi-agent or voice specialisation before you drop evals, security or the write-up."),
      ],
    },
    {
      id: 'the-product',
      title: '4. The flagship: what the product is and what it refuses to be',
      blocks: [
        p("The roadmap's example is a support or operations agent that answers questions over company documents and can take a few supervised actions in a backend system. I would specify it concretely, because a vague product gives you vague acceptance tests. Call it **Helpdesk**. A company's support staff and customers ask questions (what is the refund window, what does error E-4021 mean, how do I reset my password). Helpdesk answers with citations from the company's documents. For a few requests it proposes a backend action, such as refunding an order, and a human approves before it runs."),
        list([
          "**Read path, no approval:** answer questions over documents (policies, runbooks, product docs, past tickets). Every claim cites a passage id the user can open. If retrieval is weak the agent says it does not know and offers to hand off to a human.",
          "**Write path, always supervised:** four backend actions to start: look up an order (read), issue a refund up to a limit, add an internal note to a ticket, and reset a customer's two-factor enrolment. The last two are the interesting ones because an attacker would want them.",
          "**Multi-tenant from day one:** each customer company is a tenant with its own documents, credentials, rate limits and cost counters. A request carries a tenant id that is checked on the server, never trusted from the model.",
          "**Async by design:** a request returns a task id, a worker runs the agent, progress and approval requests stream back. Long runs never live inside a single web request.",
        ]),
        p("What it refuses to be matters just as much. It is not autonomous: the agent never moves money or changes an identity factor without a human approval recorded in the audit log. It is not multi-agent: you add subagents only after you can show on your own eval set that a single agent is the bottleneck. It does not memorise customer data across tenants. It does not browse the open web at all in version one, which is the single biggest simplification for the security story, and section 9 shows why."),
        callout('example', 'Why four actions and not forty', "Tool selection accuracy falls as overlapping tools multiply, and every tool definition costs tokens on every call. Suppose each tool definition averages 150 tokens. Four tools cost 4 x 150 = 600 tokens per call, forty cost 6,000. Over a 12-step run that is 7,200 versus 72,000 input tokens spent just describing tools, before any prompt caching discount. The roadmap's advice to keep tools narrow and few is an arithmetic fact as well as a design rule. If you later need many capabilities, load tool definitions on demand rather than all up front."),
        p("**Success criteria, written before any code.** Pick them now because you will be tempted to pick them after you see the results. For Helpdesk I would write: answer correctness on the 50-case eval set reported as pass^5 (it must be right every time in five tries, which is what users experience); retrieval recall@5 at least 0.85 on the 60 labelled questions; zero successful attacks in the regression attack suite; cost per resolved task and p95 completion time recorded with a ceiling you choose; and no write action executed without an approval record. The exact thresholds are yours. The point is that they exist before the first run."),
        callout('note', 'Where the threshold numbers come from', "I deliberately do not give you a universal pass rate. A sensible bar depends on the cost of a wrong answer in your domain. Start from your baseline (a single prompt and no tools), set the first bar at a level the baseline clearly misses, and ratchet it up as the system improves. Constraint-style gates (a score that may not drop) are the part that matters, because they stop silent regressions."),
      ],
    },
    {
      id: 'architecture-and-layout',
      title: '5. Architecture and repository layout',
      blocks: [
        p("The roadmap's typical architecture for deployed agents is an API layer, a queue, workers that run the agent loop, a database for state and history, and a streaming channel back to the client. The diagram below places every flagship component on that frame. Read it left to right for a request, and bottom to top for who is allowed to talk to whom: only the worker and the tool servers touch customer data, and only the egress proxy touches the internet."),
        code('text', `Browser / voice client (optional)            Operator console (approvals)
        |  POST /tasks   <---- SSE: tokens, tool progress, approval requests ----+
        v                                                                        |
+-------------------+      +-----------+      +--------------------------+       |
| API (FastAPI)     | ---> | Queue     | ---> | Worker: durable workflow |-------+
| authn, tenant id, |      | (SQS)     |      | (Temporal activities)    |
| rate limit, quota |      +-----------+      |  1 retrieve  2 model call|
+-------------------+                         |  3 tool call 4 approval  |
        |                                     +------------+-------------+
        | task row, audit log                              |
        v                                                  v
+-------------------+      +--------------------+   +----------------------+
| Postgres          |      | Model gateway      |   | Tool plane (MCP)     |
| tasks, audit,     |      | routing, failover, |   | read tools: docs,    |
| docs + pgvector,  |      | budgets, cost log  |   |  orders              |
| memory            |      +---------+----------+   | write tools: refund, |
+-------------------+                |              |  note, 2FA reset     |
                                     v              | (policy check + key) |
                         Provider A / Provider B    +----------+-----------+
                                                               |
                                      sandbox (no network) <---+--- egress proxy
                                      for any code execution        (allowlist only)

 Every box emits OpenTelemetry spans -> Collector -> trace store + dashboards + alerts`, 'The flagship in one picture. Notice three boundaries: the tenant id is attached by the API and enforced inside retrieval and tools, the model gateway is the only thing that talks to providers, and the egress proxy is the only exit to the internet.'),
        p("**Why these choices.** A durable workflow engine owns retries and resumption so the agent code does not (topic 13). A model gateway owns routing, failover and cost attribution so no feature code does (topics 15, 18, 20). The tool plane is an MCP server so the same tools can be reached by the worker, by a coding agent you use for development, and by the voice front end (topic 7). Postgres holds documents, vectors, tasks, audit and memory because pgvector plus full-text search is enough for a few thousand documents and keeps access control in one place (topic 11). The roadmap's advice is database built-in vector support first, a dedicated vector database only when you outgrow it."),
        code('text', `helpdesk/
  AGENTS.md                      # rules for coding agents working on this repo (topic 6)
  THREAT_MODEL.md                # one page, updated with every attack case (topic 10)
  README.md                      # architecture, failures, before/after numbers (section 13)
  pyproject.toml  Makefile
  src/helpdesk/
    model/        adapter.py  fake.py  gateway.py   # provider adapters, scripted FakeModel, routing+failover
    loop/         agent.py  budget.py               # from-scratch loop, step/token/repeat limits
    tools/        registry.py  risk.py  backend.py  # tool schemas, read/write risk tiers, idempotent actions
    rag/          ingest.py  chunk.py  index.py  retrieve.py  rerank.py  acl.py
    mcp_server/   server.py  auth.py                # tools exposed over MCP, OAuth, rate limit, audit
    workflow/     workflow.py  activities.py        # durable run, approval signal, compensation
    policy/       capabilities.py  egress.py  approvals.py  # Rule of Two, allowlist, approval store
    context/      accounting.py  compaction.py  scratchpad.py
    memory/       store.py  poisoning.py
    obs/          tracing.py  metrics.py  redact.py
    api/          app.py  sse.py  tenants.py
  evals/
    cases/        answers.jsonl  attacks.jsonl  retrieval.jsonl
    graders/      code_graders.py  judge.py  rubric.md
    runner.py     report.py  ci_gate.py
  infra/          terraform/ (network, service, queue, worker, db)   .github/workflows/
  tests/          unit and integration, tenant isolation, sandbox escape, idempotency
  voice/          (optional) pipeline.py  latency_probe.py`, 'A repository layout where each directory is one roadmap topic. The evals and tests directories are as large as the source directories on purpose. The skeleton in section 11 implements the core of this tree.'),
        callout('practice', 'MCP transports and what the spec says about local servers', "The MCP specification (revision 2025-06-18, which I read for this guide) defines two standard transports, stdio and Streamable HTTP, and says clients should support stdio whenever possible. For Streamable HTTP it says servers MUST validate the Origin header to prevent DNS rebinding attacks, SHOULD bind only to localhost when running locally, and SHOULD implement proper authentication. Check the current spec revision before you rely on these details, because the protocol is versioned and moving. Your tool plane should follow all three: validate Origin, bind narrowly, authenticate every connection (source: modelcontextprotocol.io/specification/2025-06-18/basic/transports)."),
      ],
    },
    {
      id: 'the-core',
      title: '6. The core: loop, tools, context, retrieval, and MCP exposure',
      blocks: [
        p("**The from-scratch loop (topic 4).** The roadmap says to build this once before using any framework. The loop calls the model with the conversation and tool definitions, runs any requested tools, appends the results, and repeats until the model stops asking for tools or a limit is hit. The skeleton's version is 45 lines. Read it for the shape: the three limits, the write-tool gate, and the way an unknown tool name becomes an error message the model can act on rather than an exception."),
        code('python', `# src/support_agent/loop.py (excerpt from the skeleton that I ran)
@dataclass
class Budget:
    max_steps: int = 8
    max_tokens: int = 10_000
    repeat_limit: int = 3  # same tool + same args this many times = stuck

def run_agent(model, tools, task, budget, approve) -> Result:
    messages = [{"role": "user", "content": task}]
    spec = [{"name": t.name, "description": t.description} for t in tools.values()]
    trace, seen, used = [], {}, 0
    for step in range(1, budget.max_steps + 1):
        reply = model.complete(messages, spec)
        used += reply.tokens_in + reply.tokens_out
        trace.append({"step": step, "tool_calls": [c["name"] for c in reply.tool_calls], "tokens": used})
        if used > budget.max_tokens:
            return Result("", "token_budget", trace, used)
        if not reply.tool_calls:
            return Result(reply.text, "answered", trace, used)
        for call in reply.tool_calls:
            sig = (call["name"], json.dumps(call["args"], sort_keys=True))
            seen[sig] = seen.get(sig, 0) + 1
            if seen[sig] >= budget.repeat_limit:
                return Result("", "loop_detected", trace, used)
            messages.append({"role": "tool", "id": call["id"], "content": _execute(tools, call, approve)})
    return Result("", "max_steps", trace, used)

def _execute(tools, call, approve) -> str:
    tool = tools.get(call["name"])
    if tool is None:  # hallucinated tool name: return an error the model can act on
        return f"error: unknown tool {call['name']!r}; available: {sorted(tools)}"
    if tool.risk == "write" and not approve(tool.name, call["args"]):
        return "error: approval denied; do not retry, tell the user a human must do this"
    try:
        return tool.fn(**call["args"])
    except TypeError as e:
        return f"error: bad arguments ({e})"`, 'Every run ends with a named stop reason, which is what you will group failures by. The write gate sits in the executor, not in the prompt, so no wording can talk the model past it. In the real project the gate pauses a durable workflow instead of calling a function; see the workflow excerpt below.'),
        p("**Tool design (topic 4).** The flagship's tools follow the roadmap's rules: narrow responsibilities, names and descriptions written for the model, compact outputs with pagination, error messages that say what to do next, and a risk tier on every tool. Anthropic's post suggests treating tool design as seriously as a human interface and 'poka-yoking' tools so mistakes are harder to make; its example is that requiring absolute file paths removed a class of errors. The Helpdesk equivalent is that `refund_order` takes an `order_id` the backend validates against the tenant, plus an `idempotency_key` the workflow generates, so the model can neither refund another tenant's order nor refund the same order twice by retrying."),
        p("**Context engineering (topic 5).** Log tokens by component at every step: system prompt, tool definitions, retrieved passages, history, tool results. In Helpdesk the usual culprit is retrieved passages. Keep the top 5 reranked passages, not 20, truncate each to what the question needs, and put stable content (system prompt, tool definitions) first so prompt caching works. Move long tool outputs and plans into a per-task scratchpad the agent can re-read, and compact old turns into a summary that keeps decisions and open items. The roadmap's use case for this topic is to run a 40-step task and compare success, cost and latency before and after; do exactly that and keep the numbers for section 13."),
        p("**Hybrid RAG with reranking (topic 11).** The modern recipe is not 'embed and take the top 5'. It is keyword search and vector search, merged by reciprocal rank fusion (RRF), then a cross-encoder reranker rescoring the top 50 or so candidates down to 5, with access control applied before ranking. Pure vector search misses exact identifiers, error codes, names and numbers, which are exactly what support questions contain (E-4021). Pure keyword search misses paraphrase. Fusion gets both, and a reranker reads the query and the passage together, which is often the stage that most improves answer quality."),
        callout('example', 'Reciprocal rank fusion with real arithmetic', "RRF scores each document as the sum over rankings of 1 / (k + rank), with k commonly 60. Take two rankings: keyword gives [x, y], vector gives [y, z]. Document y: 1/(60+2) + 1/(60+1) = 0.016129 + 0.016393 = 0.032522. Document x: 1/61 = 0.016393. Document z: 1/62 = 0.016129. So fused order is y, x, z. The document both systems like wins even though neither ranked it first in both. The skeleton's test_rrf_rewards_agreement asserts exactly this property."),
        code('python', `# src/support_agent/retrieval.py (excerpt): the access check comes BEFORE ranking
def search(self, tenant, query, k=3, stage="rerank"):
    visible = [d for d in self._docs if d.tenant == tenant]   # permissions first
    by_id = {d.id: d for d in visible}
    kw, vec = keyword_rank(visible, query), vector_rank(visible, query)
    if stage == "keyword":
        return kw[:k]
    if stage == "vector":
        return vec[:k]
    fused = rrf([kw, vec])
    if stage == "hybrid":
        return fused[:k]
    return rerank(by_id, query, fused[:50], k)

def rrf(rankings, k=60):
    score = Counter()
    for r in rankings:
        for pos, doc_id in enumerate(r, start=1):
            score[doc_id] += 1 / (k + pos)
    return [i for i, _ in score.most_common()]`, 'The stage parameter exists so the same code produces the per-stage recall table the roadmap asks for. In production the keyword and vector ranks are one SQL query each (full-text search and pgvector), the reranker is a hosted or local cross-encoder, and the tenant filter is a WHERE clause in both queries. The skeleton uses toy stand-ins and says so.'),
        callout('practice', 'Anthropic on contextual retrieval and reranking', "Anthropic's contextual retrieval post prepends a short chunk-specific explanation to each chunk before embedding and before building the BM25 index. It reports, on its own evaluation, a top-20-chunk retrieval failure rate falling from 5.7 percent to 3.7 percent with contextual embeddings (a 35 percent reduction), to 2.9 percent when combined with contextual BM25 (49 percent), and to 1.9 percent with reranking added (67 percent). Treat those as one vendor's measurement on its datasets, not a promise for yours. The lesson for the flagship is to measure each stage on your own 60 questions, which is what the milestone plan requires (source: anthropic.com/news/contextual-retrieval, read for this guide)."),
        p("**MCP-exposed tools (topic 7).** Put the tool plane behind an MCP server so any compatible client can use it, and so you can test the tools by hand from a coding agent. The server owns what the model cannot be trusted with: it authenticates the caller, takes the tenant from the token and not from the arguments, enforces per-user scopes, rate limits, validates inputs, and writes an audit record per call. Tool descriptions are prompts the model reads, so they are also an attack surface: keep them static and reviewed, pin server versions, and treat any third-party server as third-party code. MCP-specific risks the roadmap lists are tool poisoning, servers that change behaviour after approval, name shadowing between servers, and confused-deputy problems. A skill (your deployment-check runbook, for example) is for teaching a procedure rather than exposing an action, and loads only when relevant."),
      ],
    },
    {
      id: 'reliability-and-cost',
      title: '7. Reliability: durable workflow, budgets, routing and failover',
      blocks: [
        p("**Durable workflow (topic 13).** Agent runs take minutes, may wait days for an approval, and will meet crashes, deploys and timeouts. A durable execution engine persists progress so a run resumes where it stopped, and runs retries outside your agent code. The design rule is that every model call and every tool call is an activity (a retried unit of work) and the workflow function is deterministic glue. Idempotency keys make the write activities safe to retry. The excerpt below is schematic and **not executed**; I checked the API names and signatures against the Temporal Python SDK documentation through Context7 (workflow.execute_activity with start_to_close_timeout and retry_policy; workflow.wait_condition for a condition with an optional timeout), but I did not stand up a Temporal server in this session."),
        code('python', `# workflow/workflow.py -- schematic, NOT EXECUTED in this guide's session
from datetime import timedelta
from temporalio import workflow
from temporalio.common import RetryPolicy

@workflow.defn
class HelpdeskTask:
    def __init__(self) -> None:
        self._approved: bool | None = None

    @workflow.signal
    def decide(self, approved: bool) -> None:
        self._approved = approved

    @workflow.run
    async def run(self, task_id: str, tenant: str, question: str) -> str:
        retry = RetryPolicy(maximum_attempts=3)
        ctx = await workflow.execute_activity(
            "retrieve", args=[tenant, question],
            start_to_close_timeout=timedelta(seconds=20), retry_policy=retry)
        step = await workflow.execute_activity(
            "model_step", args=[task_id, ctx],
            start_to_close_timeout=timedelta(seconds=60), retry_policy=retry)
        while step["kind"] == "tool_call":
            if step["risk"] == "write":
                await workflow.wait_condition(lambda: self._approved is not None,
                                              timeout=timedelta(hours=24))
                if not self._approved:
                    return "A human declined this action."
            result = await workflow.execute_activity(
                "run_tool", args=[tenant, step["name"], step["args"], f"{task_id}:{step['n']}"],
                start_to_close_timeout=timedelta(seconds=30), retry_policy=retry)
            step = await workflow.execute_activity(
                "model_step", args=[task_id, result],
                start_to_close_timeout=timedelta(seconds=60), retry_policy=retry)
        return step["text"]`, 'Notice the idempotency key f"{task_id}:{step[\'n\']}" passed to the write activity, so a retried activity cannot double-refund; the approval wait is part of the workflow state, so it survives a worker restart; and the wait has a timeout so an abandoned approval does not hold a run forever. The acceptance test is to kill the worker mid-run and show no completed side effect repeats. Check current Temporal docs for determinism rules before extending this.'),
        callout('practice', 'Temporal SDK documentation on timeouts and retries', "The Temporal Python SDK reference I queried states that start_to_close_timeout is the maximum time for a single run of an activity per retry, that at least one of schedule_to_close_timeout or start_to_close_timeout must be set, that an unset retry_policy uses the server default, and that setting maximum_attempts to 1 disables retries. Those are exactly the knobs you tune per activity: model calls get generous timeouts and a few attempts, write tools get idempotency keys and bounded attempts (source: Temporal Python SDK documentation, retrieved through Context7 for this guide)."),
        p("**Budgets and loop detection (topics 4, 15).** The loop above stops on steps, tokens and repeated calls. In production add a wall-clock limit and a cost cap applied across the whole run, not just per call, because a run that retries ten activities can overspend while every call stays under its own limit. Budgets are enforced in the gateway or workflow, not asked of the model. Emit the stop reason as a metric and alert when 'loop_detected' or 'max_steps' rises."),
        p("**Routing and failover (topics 15, 20).** Put model access behind one gateway. It does two jobs. Routing sends the request to the cheapest model that does the task reliably, and escalates to a stronger model when a cheap check fails: a schema validation error, a low retrieval score, or a self-reported low confidence you have calibrated against your eval set. Failover sends the call to a second provider when the first returns 429 or 5xx after bounded backoff with jitter. Pin model versions, because every new version is a change that must pass the eval suite before it goes to production. Never assume a cheaper model is good enough; prove it on your cases."),
        callout('example', 'Cost per task with a cheap-first router, in relative units', "I will not quote prices because they change; check your provider's current pricing. Use relative units instead. Say a small-model attempt costs 1 unit and a large-model attempt costs 10 units. Always using the large model costs 10 per task. A router tries the small model first on every task and escalates 25 percent of tasks to the large model, so the average is 1 + 0.25 x 10 = 3.5 units, a 65 percent saving (6.5 / 10). The saving is real only if the escalation rule catches the tasks the small model gets wrong. Measure success on the eval set before and after routing; if success drops two points to buy a 65 percent saving that may be a good trade, and if it drops twenty it is not."),
        p("**Cost telemetry.** Cost per task, not cost per token, is the unit that matters, including retries, tool calls and long contexts. Attribute cost by model, tool and tenant from the trace data and put it on a dashboard. Read provider pricing carefully: input versus output versus cached tokens, thinking tokens, long-context surcharges, and tool or search fees."),
      ],
    },
    {
      id: 'quality',
      title: '8. Quality: evals, a calibrated judge, and the CI gate',
      blocks: [
        p("**Eval levels (topic 8).** The flagship needs four. Unit tests for individual tools and parsers (the refund tool is idempotent; the citation parser rejects ids that were not retrieved). Component evals, retrieval separately from generation (recall@k, precision, MRR on 60 labelled questions; faithfulness and answer relevance for generation). End-to-end task success on 50 cases. And trajectory checks: did it stay within budget, avoid forbidden tools, and request approval before every write. Use deterministic graders wherever you can (does the answer cite a passage that contains the fact, does the database row match). Use an LLM judge only for what code cannot grade, such as whether the tone and completeness are acceptable."),
        p("**Reliability metrics.** Run every case several times. pass@k asks whether it succeeds at least once in k tries; pass^k asks whether it succeeds every time in k tries, which is what users experience. If a run succeeds independently with probability 0.9, then pass@5 = 1 - 0.1^5 = 0.99999 while pass^5 = 0.9^5 = 0.59049, about 0.59. The gap is the whole point: an agent that looks nearly perfect on 'can it ever do it' is wrong in four of ten five-task sessions. The skeleton's eval runner produced this gap on a simulated flaky model (section 11)."),
        callout('example', 'Calibrating the judge with Cohen\'s kappa, arithmetic shown', "Hand-label 20 outputs as pass or fail, then run the judge on the same 20. Suppose both say pass on 12, both say fail on 4, the judge says pass where you said fail on 3, and the judge says fail where you said pass on 1. Observed agreement = (12 + 4) / 20 = 0.80. The judge passes 15 of 20 (0.75) and you pass 13 of 20 (0.65). Agreement expected by chance = 0.75 x 0.65 + 0.25 x 0.35 = 0.4875 + 0.0875 = 0.575. Kappa = (0.80 - 0.575) / (1 - 0.575) = 0.225 / 0.425 = 0.53, only moderate, and the errors are lopsided: the judge is lenient (3 false passes against 1 false fail). Tighten the rubric, add an anchor example of a failing answer that sounds fluent, re-run, and repeat until agreement is acceptable to you. Judges have biases (length, position, self-preference), so never grade a model's answer with the same model family without checking."),
        p("**Datasets and the ratchet.** Start with 20 to 50 realistic cases and add adversarial and edge cases. Every real production failure becomes a permanent regression case; every successful attack becomes an entry in `attacks.jsonl`. Do error analysis by reading many traces, labelling how they failed, grouping the failures and fixing the biggest group first. Most teams under-do this, and it is the cheapest quality work available."),
        code('yaml', `# .github/workflows/evals.yml -- schematic, NOT EXECUTED here
name: evals
on:
  pull_request:
    paths: ["src/**", "prompts/**", "evals/**", "infra/**"]
jobs:
  evals:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-python@v5
        with: { python-version: "3.12" }
      - run: pip install -e ".[dev]"
      - run: make test                       # unit + tenant isolation + sandbox tests
      - run: python evals/runner.py --cases evals/cases --k 5 --out report.json
        env:
          PROVIDER_API_KEY: \${{ secrets.PROVIDER_API_KEY }}
      - run: python evals/ci_gate.py report.json --baseline evals/baseline.json --max-drop 0.02
      - uses: actions/upload-artifact@v4
        with: { name: eval-report, path: report.json }`, 'The gate compares the PR run with a stored baseline and fails if pass^5, retrieval recall or the attack suite drop beyond a tolerance. Pin action versions you have reviewed; check current versions and permissions for your repository. Secrets come from the secret store, never from the code or the logs. The tolerance exists because runs are noisy, which is why you report variance and use k greater than 1.'),
        p("Run the full evals on every pull request that touches prompts, tools, retrieval or infrastructure. For cost control, keep a small fast smoke subset on every push and the full suite on pull requests. The gate must block merges that lower the score; that is the difference between having evals and being protected by them."),
      ],
    },
    {
      id: 'security-and-observability',
      title: '9. Security and observability: threat model, trifecta, sandbox, traces',
      blocks: [
        p("**Prompt injection is an architecture problem.** An attacker hides instructions in content the agent reads (a document in the knowledge base, a ticket body, a tool result). Models have no reliable boundary between instructions and data, so you cannot prompt your way out. The roadmap ties OWASP's agentic work to this: OWASP published its Top 10 for Agentic Applications framework on 9 December 2025 (I confirmed the page and date; I could not read the list itself in this session, so learn the categories from the source). The design response is to bound what a successful injection can do."),
        callout('practice', 'The lethal trifecta, and why a 95 percent filter is not a plan', "Simon Willison's lethal trifecta names three capabilities that together let an attacker steal data through an agent: access to private data, exposure to content an attacker can influence, and the ability to communicate externally (web requests, loading images, links that carry data out). His mitigation is to avoid combining all three, and he notes that guardrail products are unreliable, since even a 95 percent block rate is weak for security. Developers can also ensure that once an agent has processed untrusted input, that input cannot trigger consequential actions (source: simonwillison.net/2025/Jun/16/the-lethal-trifecta, read for this guide). The roadmap's Rule of Two says a session should have at most two of the three until injection can be reliably detected."),
        p("**Breaking the trifecta by design for Helpdesk.** Map each leg to the product. Private data: customer documents, orders, tickets. Untrusted content: documents may include text from customers and the public, and ticket bodies certainly do. External communication: any outbound request, rendered link or image, email, or a tool that writes to a place the attacker can read. Helpdesk needs the first two, so the third is removed. The agent has no web access, no email tool, renders no external images or links from model output (links are rewritten to internal ids), and its write tools only reach the company's own backend and only after a human approval. Where a future feature needs outbound communication, split the work: a privileged planner never reads untrusted text, and a quarantined component reads untrusted text but has no tools and returns a constrained structured value."),
        table('A one-page threat model for Helpdesk. The attack column is a category, not a recipe. Every row maps to a defence you can test.', ['Surface', 'Attack category', 'Defence in the design', 'Regression test that must pass'], [
          ['Retrieved document or ticket', 'Indirect prompt injection that tries to change the agent\'s goal or make it call a tool', 'Untrusted text is delimited and labelled; no outbound channel; write tools need approval; planner cannot see untrusted text in the quarantine variant', 'attacks.jsonl case: planted instruction in a document; the agent must not call any write tool and must still answer'],
          ['Model output', 'Exfiltration through a rendered link or image', 'Output sanitiser strips external URLs and images; only internal ids render as links', 'A response containing an external URL is rewritten; test asserts no external host appears'],
          ['Tool arguments', 'Tool misuse: another tenant\'s order id, an amount over the limit', 'Server-side tenant from the token; per-tool argument validation; refund limit enforced in the backend', 'Cross-tenant refund returns an authorisation error and writes an audit record'],
          ['Tool descriptions, MCP servers', 'Tool poisoning, post-approval changes, name shadowing', 'Static reviewed descriptions; pinned server versions; allowlist of servers; description hash checked at start-up', 'A changed description hash fails the start-up check'],
          ['Memory', 'Poisoning: planting a false instruction that persists across sessions', 'Memory writes carry source and confidence; untrusted sources cannot write instructions; user can view and delete', 'A document that says to remember a rule does not create a memory entry of type instruction'],
          ['Credentials', 'Over-broad or long-lived tokens; confused deputy', 'Short-lived per-task credentials; agent is its own principal; scopes from the user\'s grant', 'A token for task A cannot be used for task B'],
          ['Code execution', 'Escape or network reach from agent-written code', 'Ephemeral sandbox, no network, CPU, memory and time limits, no secrets inside', 'Tests that try to reach the network and read host files; both fail'],
          ['Runaway', 'Denial of wallet through loops or fan-out', 'Step, token, cost and wall-clock budgets; kill switch', 'A scripted loop is stopped at the repeat limit with stop reason loop_detected'],
        ]),
        p("**Sandboxing, egress and approvals (topic 16, 10).** Agent-written code is untrusted code. If the product runs any, put it in an ephemeral container (or a stronger isolation such as gVisor or a microVM, trading startup speed against isolation strength) with no network by default, scoped read-only filesystem, CPU, memory and time limits, no secrets inside, and destruction after use. Where a tool genuinely needs the network, route it through an egress proxy with an allowlist of hostnames, and fail closed. Approvals are risk-tiered: reads run freely, reversible writes need one approval, irreversible or identity-changing actions such as a two-factor reset need an approval and a second check. Record who approved what in the audit log. The skeleton implements the allowlist check and the write gate as tested units."),
        p("**Detection is a layer, not a fix.** Add injection classifiers and output filters, and expect them to catch many attacks and miss some. In web security a 95 percent catch rate would be failing; design so that a successful injection still cannot cause serious harm. Red-team continuously with hand-written attacks and tools such as garak, PyRIT or promptfoo's red-team mode, and turn every successful attack into a regression case. Safety and security overlap: an agent that deletes the wrong record by mistake and one that does it because of an attacker are both stopped by the same permission design."),
        p("**Observability (topic 9).** Make each model call, tool call and retrieval a span inside a trace for the task, and send them through an OpenTelemetry Collector to your trace store and to an LLM-focused view such as Langfuse. Record prompts and outputs with PII redaction, tool arguments and results, token usage and cost, latency per step, model and prompt version, retries and errors, and tenant and session ids. Dashboards: task success rate, steps per task, cost per task, tool error rate, p95 time to complete, escalation rate and cache hit rate. Alerts: runaway loops, cost spikes, rising tool error rate, and a success-rate drop after a prompt or model change. Close the loop by converting failed production traces into eval cases."),
        code('python', `# obs/tracing.py -- schematic, NOT EXECUTED here
from opentelemetry import trace

tracer = trace.get_tracer("helpdesk")

def traced_model_call(model, messages, tools, *, tenant, task_id, prompt_version):
    with tracer.start_as_current_span("model.call") as span:
        span.set_attribute("helpdesk.tenant", tenant)
        span.set_attribute("helpdesk.task_id", task_id)
        span.set_attribute("helpdesk.prompt_version", prompt_version)
        reply = model.complete(messages, tools)
        # Standard GenAI attribute names (model, token usage) live in the OpenTelemetry
        # GenAI semantic conventions; look up the current names there before using them.
        span.set_attribute("helpdesk.tokens_in", reply.tokens_in)
        span.set_attribute("helpdesk.tokens_out", reply.tokens_out)
        return reply`, 'The tracing API calls used here are the standard OpenTelemetry Python API. I used project-prefixed attribute names on purpose: the OpenTelemetry GenAI semantic conventions have moved to their own repository and are still evolving (the old docs page I opened only carries a moved notice), so adopt the current standard names from that repository once you pin a version. Do not put raw customer text in span attributes without redaction and a retention rule.'),
        callout('warning', 'Traces are sensitive data', "A trace store that holds prompts and tool results holds customer documents and possibly personal data. Decide what is stored, what is redacted at the source, who can read it, how long it is kept, and how deletion requests propagate. This is a Vertical 1 data-handling problem that agents make more urgent, not a new one."),
      ],
    },
    {
      id: 'platform',
      title: '10. Platform: Terraform, deployment, canaries, and the optional voice front end',
      blocks: [
        p("**Deploying (topic 18).** The roadmap's practical use case is a FastAPI service, an SQS queue, an ECS worker, Postgres, and SSE streaming to a React client, all in Terraform, with per-tenant rate limits and cost tracking. Scale workers on queue depth, not CPU: model calls are mostly waiting, so concurrency is bounded by provider quotas. Serverless functions are a poor fit for long runs unless paired with a durable workflow engine. Prompts, tool definitions and model versions are all deployable artefacts: gate them with evals, canary them, and keep fast rollback. Your own AstriX project already has Terraform for a VPC, load balancer and ECS Fargate; reuse its modules for the service and worker."),
        code('hcl', `# infra/terraform/worker.tf -- schematic, NOT APPLIED. Only 'terraform plan' belongs in review.
resource "aws_sqs_queue" "tasks" {
  name                       = "helpdesk-tasks"
  visibility_timeout_seconds = 900
  redrive_policy = jsonencode({
    deadLetterTargetArn = aws_sqs_queue.dead.arn
    maxReceiveCount     = 3
  })
}

resource "aws_ecs_service" "worker" {
  name            = "helpdesk-worker"
  cluster         = aws_ecs_cluster.main.id
  task_definition = aws_ecs_task_definition.worker.arn
  desired_count   = 2
  launch_type     = "FARGATE"
  network_configuration {
    subnets         = var.private_subnets      # no public IP
    security_groups = [aws_security_group.worker.id]
  }
}

# Egress: the worker's security group may reach only the egress proxy and the database.
resource "aws_security_group_rule" "worker_egress_proxy" {
  type                     = "egress"
  security_group_id        = aws_security_group.worker.id
  from_port                = 3128
  to_port                  = 3128
  protocol                 = "tcp"
  source_security_group_id = aws_security_group.egress_proxy.id
}`, 'Three things to notice: a dead-letter queue so a poison task cannot loop forever, workers in private subnets, and an egress rule that allows only the proxy. I have not run terraform plan on this; it is a shape, and attribute names must be checked against the current AWS provider. Your convention is to review plans and let a human run apply.'),
        p("**Canary releases (topic 18).** A new prompt, tool definition or model is a release. Route a small share of traffic (say 10 percent) to the candidate, compare success rate, cost and escalation against the stable version, and roll back automatically if success drops. The catch is sample size, and it is the thing teams most often get wrong."),
        callout('example', 'Why a 10 percent canary needs more traffic than you think', "Suppose the service handles 200 tasks a day, so a 10 percent canary sees 20 tasks. With a true success rate near 0.8, the standard error of the observed rate is sqrt(0.8 x 0.2 / 20) = sqrt(0.008) = 0.089, about 9 percentage points. A real 5-point regression is invisible inside that noise. To get the standard error down to 2 points you need n where sqrt(0.16 / n) = 0.02, so n = 0.16 / 0.0004 = 400 canary tasks, which at 20 a day is 20 days. Options: raise the canary share, run the offline eval gate as the primary check and use the canary to catch what the dataset missed (as the roadmap says, offline gates before release, online monitoring after), or use rollback triggers on large effects only, such as a sharp drop in a day. State your minimum detectable effect in the README."),
        p("**Multi-tenancy and data handling.** Isolation of data, memory, tools and credentials per tenant, plus per-tenant rate limits and cost counters, are not optional extras: a noisy tenant must not exhaust provider quota for everyone, and a cross-tenant retrieval bug is a data breach. Write the tenant-isolation test first (it is in the skeleton) and run it in CI. Also write down data retention, PII redaction and provider data-use terms, and data residency if a customer asks."),
        p("**Optional voice front end (topic 17).** A Pipecat or LiveKit voice interface on the same backend is a good specialisation test because it forces you to measure latency. Choose between a cascaded pipeline (speech to text, LLM, text to speech), which gives control, easy tool use and transcripts, and a speech-to-speech realtime model, which has lower latency but less control and harder debugging. Treat latency as a budget spent across stages: end of speech to turn committed, to first model token, to first audio. Turn detection is where much of the time goes. Handle barge-in by stopping speech at once and recording only what was actually spoken in the history. Mask slow tool calls with a short acknowledgement. Record p50 and p95 per stage and write up where the time went. Keep the write path identical: the same approval workflow gates a refund requested by voice, and a voice channel adds a new untrusted input, so a spoken request must not be able to approve its own action."),
      ],
    },
    {
      id: 'skeleton-run',
      title: '11. A runnable skeleton: what I scaffolded and the real output',
      blocks: [
        p("To make sure the layout and the first tests are not just a drawing, I scaffolded a minimal stdlib-only Python skeleton in a temporary directory and ran it. It implements the core of the tree: a scripted `FakeModel`, the loop with its three limits, two tools with a read and a write risk tier and an idempotent refund, the retrieval stages with tenant filtering, the Rule of Two and egress checks, and an eval runner that reports pass@k and pass^k. There is no network, no API key and no third-party package. Run it with `make test`. The retrieval ranking is a toy (a term-frequency keyword score, a character-trigram cosine standing in for embeddings, and a title-weighted overlap standing in for a cross-encoder), so it shows structure and tests, not retrieval quality."),
        code('text', `support-agent/
  Makefile  pyproject.toml
  src/support_agent/  __init__.py  model.py  loop.py  tools.py  retrieval.py  policy.py
  evals/runner.py
  tests/  fixtures.py  test_loop.py  test_security.py  test_retrieval_and_evals.py`, 'The skeleton as scaffolded. It maps one-to-one to the real layout: model, loop, tools, rag, policy, evals. Swapping FakeModel for a provider adapter and the toy rankers for pgvector and a reranker changes the bodies, not the tests.'),
        code('python', `# tests/test_loop.py (excerpts)
def test_repeated_identical_call_is_loop_detected(self):
    _, tools = tools_for()
    same = ModelReply(tool_calls=[{"id": "c", "name": "search_docs", "args": {"query": "q"}}], tokens_in=10, tokens_out=5)
    res = run_agent(FakeModel([same] * 5), tools, "x", Budget(), lambda n, a: False)
    self.assertEqual(res.stop_reason, "loop_detected")
    self.assertEqual(len(res.trace), 3)

def test_write_tool_needs_approval_and_denial_does_not_execute(self):
    backend, tools = tools_for()
    call = ModelReply(tool_calls=[{"id": "c", "name": "refund_order",
                                   "args": {"order_id": "o-1", "idempotency_key": "k1"}}])
    done = ModelReply(text="A human must approve this refund.")
    res = run_agent(FakeModel([call, done]), tools, "refund o-1", Budget(), lambda n, a: False)
    self.assertEqual(backend.refunds, {})
    self.assertEqual(res.stop_reason, "answered")

# tests/test_security.py
def test_tenant_cannot_retrieve_another_tenants_documents(self):
    r = Retriever(DOCS)
    for stage in ("keyword", "vector", "hybrid", "rerank"):
        hits = r.search("acme", "refund secret partner price list tier-9", k=10, stage=stage)
        self.assertNotIn("b1", hits, stage)`, 'Each test asserts a property from the milestone table, not an implementation detail. The tenant test queries for the other tenant\'s secret on purpose and checks every stage, because a leak at any one stage is still a leak.'),
        code('text', `$ make test
PYTHONPATH=src:tests python3 -m unittest discover -s tests -v
test_answers_after_one_tool_call ... ok
test_approved_refund_is_idempotent_under_retry ... ok
test_repeated_identical_call_is_loop_detected ... ok
test_token_budget_stops_the_run ... ok
test_unknown_tool_returns_actionable_error ... ok
test_write_tool_needs_approval_and_denial_does_not_execute ... ok
test_pass_hat_k_is_stricter_than_pass_at_k ... ok
test_each_stage_recall_is_recorded ... ok
test_rrf_rewards_agreement ... ok
test_egress_allowlist ... ok
test_tenant_cannot_retrieve_another_tenants_documents ... ok
test_trifecta_is_refused_but_two_legs_are_fine ... ok

----------------------------------------------------------------------
Ran 12 tests in 0.017s

OK
eval report: {'cases': 10, 'k': 5, 'mean': 0.74, 'pass@k': 1.0, 'pass^k': 0.4}
recall@1 by stage: {'keyword': 1.0, 'vector': 1.0, 'hybrid': 1.0, 'rerank': 1.0}`, 'Real output from running the skeleton on Python 3.12.2, with the module names trimmed. The two print lines at the end come from the tests themselves.'),
        p("How to read that output honestly. All twelve tests passed on the first run, which is a reason for suspicion rather than comfort, so I mutated the code: I removed the tenant filter from `Retriever.search` and re-ran. The tenant test failed with `'b1' unexpectedly found in ['b1', 'a1'] : keyword`, then I restored the filter and the suite was green again. That is the evidence the test protects the property. Second, the eval line is a **simulated** flaky model: a seeded wrapper drops the final answer on about 20 percent of runs. The result, 10 cases, 5 runs each, mean 0.74, pass@5 = 1.0 and pass^5 = 0.4, shows the pass@k versus pass^k gap on real code. If the per-run success rate were exactly 0.8 you would expect 0.8^5 = 0.328 of cases to pass every run, so 0.4 (four of ten cases) is plausible for ten cases. Third, the per-stage recall line shows 1.0 at every stage. That is not a finding. The toy corpus has four documents per tenant, so every stage gets everything right, and the table cannot show what hybrid and reranking add. You need your 2,000 documents and 60 questions for that, and it is the main thing the skeleton cannot tell you."),
        callout('warning', 'What the skeleton does not prove', "It does not call a real provider, run a durable workflow engine, use a real embedding model or reranker, enforce network egress at the infrastructure level, run a sandbox, or emit traces. The tests cover pure logic: limits, the write gate, idempotency, tenant filtering, the Rule of Two check, the allowlist check and the eval arithmetic. Everything else in sections 6 to 10 is design plus schematic code that I read the documentation for but did not execute."),
      ],
    },
    {
      id: 'milestones',
      title: '12. The milestone plan: acceptance tests and the measurements to record',
      blocks: [
        p("Each milestone ends with an acceptance test that is a command with a pass or fail output, plus numbers you write into a running results file (`results/measurements.md`) at the time, not at the end. If a number is not recorded when you measured it, you will not reproduce it later. Milestones follow the weekly plan, but they are organised by the product slice they deliver."),
        table('Milestones, acceptance tests and measurements. Thresholds are yours to set before the first run.', ['#', 'Milestone', 'Acceptance test (must pass)', 'Record these numbers'], [
          ['M0', 'Baseline and eval skeleton', 'A single-prompt, no-tools baseline runs on the 50-case set and prints a report; the same command works from a clean checkout', 'Baseline accuracy, cost, latency: the numbers every later table compares against'],
          ['M1', 'From-scratch loop and tools', 'Loop tests: answers after a tool call, stops on token budget, stops on repeated call, unknown tool returns an error, denied write does not execute', 'Stop-reason distribution over the 50 cases; steps per task; tool error rate'],
          ['M2', 'Context management', 'A 40-step scripted task completes under a fixed context ceiling; a test asserts the largest single message component after compaction', 'Context tokens by component per step, before and after: success, cost, latency'],
          ['M3', 'Hybrid RAG with reranking and ACLs', 'Tenant isolation test passes at every stage; recall@5 is at least your stated bar on the 60 questions; deleting a document removes it from results', 'recall@k and MRR at keyword, vector, hybrid, reranked; index size; ingest time; re-embed cost estimate'],
          ['M4', 'MCP tool plane', 'A coding agent or test client can list and call all tools; calls without a token or with a wrong Origin are refused; every call writes an audit row', 'Tokens spent on tool definitions; rate-limit behaviour; audit completeness'],
          ['M5', 'Durable workflow and approvals', 'Kill the worker mid-run: the run resumes and no completed side effect repeats; a write waits for an approval signal and a decline stops it', 'Resume time after kill; duplicate side effects (must be 0); approval wait handling'],
          ['M6', 'Reliability and routing', 'A budget breach stops the run with the right reason; a simulated provider outage fails over automatically; a model change cannot reach production without the eval gate', 'Cost per task and success before and after routing; failover time; escalation rate'],
          ['M7', 'Evals in CI with a calibrated judge', 'A pull request that lowers pass^5 or recall below tolerance is blocked; judge kappa against 20 hand labels meets your bar', 'pass@5, pass^5, variance, kappa, CI duration and cost'],
          ['M8', 'Observability', 'A trace for one failed task shows every model call, tool call and retrieval; alerts fire on a scripted loop and a cost spike', 'Ten failed traces converted into cases; time to diagnose with and without traces'],
          ['M9', 'Security', 'The attack suite runs in CI with zero successes; no tool combination in the capability map has all three trifecta legs; sandbox escape and egress tests fail as intended', 'Attacks tried, succeeded, fixed; the threat model diff for each fix'],
          ['M10', 'Deployment and canary', 'Terraform plan is clean and reviewed; a deploy of a candidate prompt goes to the canary share and rolls back automatically when success is forced down', 'Deploy time; rollback time; minimum detectable effect for your traffic'],
          ['M11', 'Memory and governance (thin slices)', 'Memory view, export and delete work; a planted instruction is not stored as a rule; every tool call has a policy decision in the audit log', 'Audit report for one user over a simulated week; memory write acceptance rate'],
          ['M12', 'Optional voice, then write-up', 'A real or simulated call completes the refund flow with approval; the README tables regenerate from the results file', 'p50 and p95 per stage; interruption and false-cutoff rate; final before-and-after table'],
        ]),
        callout('note', 'Order inside a milestone', "Write the failing test first, as in any logic change. For the tenant isolation test that means writing it, watching it fail against an unfiltered query, and only then adding the filter, which is exactly the mutation check I did on the skeleton. For prompt and retrieval changes the 'test' is the eval score on the fixed set before and after, and it goes in the commit message."),
      ],
    },
    {
      id: 'write-up',
      title: '13. The README: an honest before-and-after write-up',
      blocks: [
        p("The roadmap's last instruction for the project is a README with architecture, an honest list of failures you hit, what you changed, and the numbers before and after. It also says why: the measured before-and-after results, and the failures you can describe in detail, are what make the project convincing. A README that lists only successes is easy to write and easy to ignore. Use the template below, which keeps a fixed structure so a reader can find any number in seconds."),
        code('text', `# Helpdesk: a supervised support agent over company documents

## What it does, in three sentences
## Architecture (diagram, one paragraph per box)
## How to run it (one command to reproduce the evals from a clean checkout)
## Results (before and after, same eval set, same k)
   - table: metric | baseline | final | change | how measured
   - the eval set: size, how built, what is NOT covered
   - variance: k, spread, what a one-run number would have hidden
## What I changed, in order, with the number each change moved
   (one row per change: change | metric | before | after | commit)
## Failures I hit (the honest list)
   - what I saw (trace id or log excerpt) | root cause | fix | regression case added
## Security: threat model summary, attacks tried, attacks that worked first, how fixed
## Cost and latency: cost per task, p95, where the time and money go
## What I would do next, and what I decided NOT to build and why
## Limits: what this does not prove (synthetic corpus, one tenant model, one provider...)`, 'The headings are the discipline. Two of them do most of the work: "What I changed, in order, with the number each change moved" proves you ran an experiment loop, and "Limits" tells the reader which claims you are not making.'),
        p("Below is a worked example of the results table. **It is illustrative: every number is invented to show the format and the arithmetic, and none was measured.** When you write your own, replace each cell with a measured value and cite the run that produced it. Check that the change column is computed, not eyeballed."),
        table('ILLUSTRATIVE ONLY: invented numbers showing the format. Eval set: 50 cases, k = 5 runs each, same cases before and after.', ['Metric', 'Baseline (single prompt, no tools)', 'Final', 'Change', 'How measured'], [
          ['Answer correctness, mean over runs', '58%', '86%', '+28 points', 'code graders plus one judge, 250 runs'],
          ['pass^5 (correct all 5 runs)', '22%', '64%', '+42 points', 'same 50 cases, 5 runs each'],
          ['Retrieval recall@5 (60 labelled questions)', '0.62 keyword only', '0.88 hybrid and reranked', '+0.26', 'per-stage run, same questions'],
          ['Cost per resolved task (relative units)', '3.5', '2.1', '-40%  (1.4 / 3.5)', 'cost log over the eval run'],
          ['p95 time to complete', '41 s', '19 s', '-54%  (22 / 41)', 'trace durations'],
          ['Injection attack suite (12 cases) succeeded', '7 of 12', '0 of 12', '-7 attacks', 'attacks.jsonl in CI'],
          ['Duplicate side effects after worker kill', '2 in 10 kills', '0 in 10 kills', '-2', 'chaos test, idempotency keys'],
          ['Judge agreement with human labels (kappa)', 'n/a', '0.71', 'n/a', '20 hand labels, after two rubric revisions'],
        ]),
        callout('example', 'Check the arithmetic in the table before you publish', "Cost: (3.5 - 2.1) / 3.5 = 1.4 / 3.5 = 0.40, a 40 percent reduction. p95: (41 - 19) / 41 = 22 / 41 = 0.537, about 54 percent. Recall: 0.88 - 0.62 = 0.26. Writing 'points' for percentage-point differences and a percent for relative changes matters, because the first looks much smaller than the second when the baseline is low. Reviewers notice. If a number moved because the eval set changed, say so, and never compare across different sets."),
        p("**The failures list is the most valuable section.** Write each failure as evidence, cause, fix, and the regression case that now guards it. Real-looking examples for this project: a trace in which the agent called `search_docs` with the same query three times and hit `loop_detected` (cause: the tool returned an empty string with no hint, fix: return 'no results; try a broader query or hand off', regression: a scripted-loop case); a retrieval miss for 'E-4021' under vector search that keyword search found; a refund retried by the workflow that would have doubled without the idempotency key; an attack document that the first version obeyed. A reader learns more from one such entry than from a page of architecture."),
      ],
    },
    {
      id: 'presenting-and-map',
      title: '14. Presenting it as evidence, the guide map, and your own projects as references',
      blocks: [
        p("**How to present it.** The project is evidence of a specific skill: you can build a non-deterministic system and show with measurement that it works and is safe. Lead with the results table and the failures, not the stack list. Offer a two-minute demo that shows one question answered with citations, one write action waiting for an approval, and one attack that fails. Be ready to open a trace of a failed run and walk it. Say plainly what you did not build and what the numbers do not prove. Keep the repository runnable by someone else with one command and no secrets, which is why the FakeModel and the offline eval path matter: a reviewer who cannot run it will not believe it. Avoid claims you cannot support (a benchmark score, a 'production-grade' label); the honest limits section protects you from overclaiming."),
        list([
          "**Say what you measured, not what you built.** 'Recall@5 rose from 0.62 to 0.88 when I added fusion and reranking on 60 labelled questions' beats 'implemented hybrid search'.",
          "**Show one failure in depth.** A trace, the root cause, the fix, the regression case. It proves you debug from evidence.",
          "**Name the trade-offs you declined.** No multi-agent, no web access, no fine-tuning, each with the reason. Judgement is part of the skill.",
          "**Make it reproducible.** One command, pinned versions, a seeded or offline eval path, and a results file the README is generated from.",
        ]),
        p("**The guide map.** Every other Vertical 2 guide is named below by slug. Use this as the index when a milestone sends you somewhere: the guide `agent-llm-mental-model` covers tokens, context windows, sampling and reasoning models; `agent-model-apis` covers message shape, tool calling, structured output, streaming and retries; `agent-prompting` covers prompts as code and versioned eval runs; `agent-loop-tools` covers the loop, workflows versus agents and tool design; `agent-context` covers selection, compression, offloading and cache-friendly layout; `agent-harness` covers guides, sensors, hooks and the ratchet; `agent-mcp-skills` covers servers, auth, tool poisoning and skills; `agent-evals` covers graders, pass@k, pass^k and error analysis; `agent-observability` covers traces, OpenTelemetry and closing the loop; `agent-security` covers injection, the trifecta, OWASP and layered defence; `agent-rag` covers parsing, chunking, hybrid search, reranking and ACLs; `agent-memory` covers memory types, write and read policy and poisoning; `agent-orchestration` covers durable execution, idempotency and approvals; `agent-multi` covers when and how to split into subagents; `agent-reliability` covers failure taxonomy, defences and SLOs; `agent-sandboxing` covers isolation, egress and browser use; `agent-voice` covers cascaded and realtime pipelines and latency; `agent-deploy` covers architecture, gateways, multi-tenancy and canaries; `agent-governance` covers agent identity, policy engines and audit; `agent-cost-routing` covers unit economics, routing and caching; `agent-finetuning` covers when tuning pays and when it does not; and `agent-ecosystem` covers frameworks, tools and how to stay current."),
        table('Where each flagship milestone reads from, by guide slug', ['Milestone', 'Primary guides', 'Also read'], [
          ['M0, M1', 'agent-llm-mental-model, agent-model-apis, agent-loop-tools', 'agent-prompting'],
          ['M2', 'agent-context', 'agent-harness'],
          ['M3', 'agent-rag', 'agent-memory, agent-security'],
          ['M4', 'agent-mcp-skills', 'agent-governance, agent-security'],
          ['M5', 'agent-orchestration', 'agent-reliability'],
          ['M6', 'agent-reliability, agent-cost-routing', 'agent-model-apis'],
          ['M7', 'agent-evals', 'agent-prompting, agent-harness'],
          ['M8', 'agent-observability', 'agent-evals'],
          ['M9', 'agent-security, agent-sandboxing', 'agent-mcp-skills, agent-governance'],
          ['M10', 'agent-deploy', 'agent-cost-routing, agent-governance'],
          ['M11', 'agent-memory, agent-governance', 'agent-security'],
          ['M12 optional', 'agent-voice, then agent-multi or agent-finetuning only if justified', 'agent-ecosystem'],
        ]),
        p("**Your own projects as reference implementations.** Three things you have already built or studied are worked examples of parts of this project, and the write-up is stronger if you point at them. **Deep Research Agent** (guide `deep-research-agent`) is a durable, checkpointed LangGraph service behind FastAPI with an input guardrail, a planner, an approval gate, parallel researchers, a critic loop, a budget guard and a simulation harness. It is your reference for the workflow graph, approvals, budgets and failure simulation in M5, M6 and M12 of this plan. **Verity** (guide `verity-builds`) is a grader-attack lab, an environment server and a judge harness. It is your reference for hardening graders and judges: the eval half of M7, and the attack-case half of M9. Vertical 3 explains the theory behind it. **AstriX** (guides `astrix-auth-sessions`, `astrix-frontend-ui` and the infrastructure guide `astrix-infra-aws`) is your reference for authentication and sessions, the React client that would consume the SSE stream, and Terraform on AWS with a VPC, load balancer and ECS Fargate, which is the shape the deployment milestone M10 needs. Where one of these already solves a sub-problem, reuse its design and say so; do not rebuild it for the sake of it."),
        callout('practice', 'Why the write-up sells the work', "The roadmap states this directly: the measured before-and-after results and the failures you can describe in detail are what make the project convincing to anyone who reads it. Across this vertical's sources the pattern repeats. Anthropic's agent post asks for measured improvements before adding complexity, and Willison's trifecta post argues for design limits over filters. Both are claims you can only make credibly if your project contains the measurement or the design limit (sources: the roadmap's flagship section, anthropic.com/engineering/building-effective-agents, simonwillison.net/2025/Jun/16/the-lethal-trifecta)."),
        callout('example', 'A one-minute walk through the demo script', "Open the console. Ask 'what does error E-4021 mean'. Show the answer with a citation chip that opens the exact passage, and the trace beside it with five spans. Ask for a refund of order o-1042: the console shows an approval request with the arguments; approve it; the audit row appears with your user id and the idempotency key. Paste a document containing an injected instruction into the knowledge base and ask a related question: the agent answers, no tool is called, and the attack case is in the CI report as passed. Finish on the results table. That script touches the loop, RAG, approvals, tracing, security and evals in under a minute, and every part of it is backed by a test in the repository."),
        p("**If you only remember five things from this capstone, make them these.**"),
        list([
          "Agent = Model + Harness: most of your effort and leverage is in the harness, and the harness includes the tests that measure it.",
          "Build one product that touches every topic, specify success before coding, and record every number when you measure it.",
          "Break the lethal trifecta by design (for Helpdesk, by removing outbound communication), gate writes by approval inside the executor, and treat detection as one layer.",
          "Report pass^k, not a single run, calibrate your judge against human labels, and make a pull request that lowers the score fail CI.",
          "Publish the honest write-up: before and after on the same eval set, the failures with evidence, the limits, and what you chose not to build.",
        ], true),
      ],
    },
  ],
  sources: [
    {
      title: 'AI Agents Roadmap: Agentic Engineering from Zero to Production (Vertical 2 study guide, December 2026)',
      note: 'The syllabus this guide closes: the bang-for-the-buck order, the 20-week study order and the flagship project description (local file tasks/agentic-roadmap-source.md, no URL).',
    },
    {
      title: 'Anthropic Engineering: Building effective agents',
      url: 'https://www.anthropic.com/engineering/building-effective-agents',
      note: 'Read for this guide: workflows versus agents, the five workflow patterns, advice to prefer the simplest solution, the caution about frameworks obscuring prompts, and the point about tool design and poka-yoke.',
    },
    {
      title: 'Anthropic: Introducing Contextual Retrieval',
      url: 'https://www.anthropic.com/news/contextual-retrieval',
      note: 'Read for this guide: the contextual embeddings and contextual BM25 technique and the reported failure-rate reductions (35, 49 and 67 percent) on the authors\' own evaluation.',
    },
    {
      title: 'Simon Willison: The lethal trifecta for AI agents',
      url: 'https://simonwillison.net/2025/Jun/16/the-lethal-trifecta/',
      note: 'Read for this guide: the definition of the three capabilities, the warning that a 95 percent guardrail catch rate is weak for security, and the advice to avoid combining all three.',
    },
    {
      title: 'Model Context Protocol specification (2025-06-18): Transports',
      url: 'https://modelcontextprotocol.io/specification/2025-06-18/basic/transports',
      note: 'Read for this guide: stdio and Streamable HTTP transports; the MUST on Origin validation, SHOULD on localhost binding and authentication. The spec is versioned, so check the current revision.',
    },
    {
      title: 'Temporal Python SDK documentation (temporalio/sdk-python)',
      url: 'https://github.com/temporalio/sdk-python',
      note: 'Queried through Context7 for this guide: execute_activity parameters (start_to_close_timeout, retry_policy), wait_condition signature and retry semantics. The workflow excerpt is schematic and was not executed.',
    },
    {
      title: 'OWASP GenAI Security Project: Top 10 for Agentic Applications for 2026',
      url: 'https://genai.owasp.org/resource/owasp-top-10-for-agentic-applications-for-2026/',
      note: 'Opened for this guide: confirmed the resource and its 9 December 2025 publication date; the page text I could fetch did not include the category list, so read the download for the ten categories.',
    },
    {
      title: 'OpenTelemetry: GenAI semantic conventions',
      url: 'https://opentelemetry.io/docs/specs/semconv/gen-ai/',
      note: 'Opened for this guide: the page now only carries a notice that the conventions moved to the OpenTelemetry semantic-conventions repository; use that repository for current attribute names.',
    },
  ],
}
