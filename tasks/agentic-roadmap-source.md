AI Agents Roadmap: Agentic Engineering from Zero to Production
Vertical 2 study guide for a software engineer new to AI · December 2026
How to read this guide
You are new to AI, and that is fine. Most of agent engineering is ordinary software engineering applied to a non-deterministic component: APIs, queues, state, retries, observability, security, testing. You already have the hardest half of the skillset from Vertical 1. What you are adding is a new way of thinking about the model, its context, and how to test something that does not give the same answer twice.
The one idea to hold onto: Agent = Model + Harness. The model is rented from a provider. The harness is everything you build around it: prompts, tools, context policies, memory, permissions, sandboxes, feedback loops, evals and recovery paths. Through 2026, practitioners have converged on the view that most of the real engineering effort, and most of the leverage, sits in the harness and in context management rather than in the model itself.
Each topic has a priority tag, what to know, and a practical use case to build. Nothing here is a list of interview questions.
Bang for the buck: what to learn first
If your time is limited, this is the order that gives the most return. The first eight items cover most of what separates a working agent from a demo.
1.  The agent loop and tool design (topics 2 and 4). Every other topic sits on this.
2.  Context engineering (topic 5). The number one cause of agents getting worse over a long task.
3.  Evals and tracing (topics 8 and 9). Without these you are guessing, and every later improvement depends on them.
4.  Harness engineering (topic 6). The discipline of turning a model into a reliable worker.
5.  Agent security (topic 10). Prompt injection is the dominant production failure mode, and it is an architecture problem, not a prompting problem.
6.  RAG, the modern version (topic 11). The most common real-world use case for business agents.
7.  MCP and skills (topic 7). The standard way agents connect to tools and packaged expertise.
8.  Durable orchestration and reliability (topics 13 and 15). This is where your backend skills give you an edge over most AI-only engineers.
Then, depending on your direction: voice agents (17), multi-agent systems (14), memory (12), sandboxing (16), deployment (18) and governance (19). Fine-tuning (21) comes last for most people.
Priority tags used below: Highest, High, Medium, Low (relative to getting hired and shipping real systems in 2026).
How this connects to the other verticals: Vertical 1 (backend, infra, security) is the foundation for deployment, reliability and observability here. Vertical 3 (evals, benchmarks, RL environments) goes much deeper into topic 8. Treat topic 8 here as the working-engineer version.
Tier A: Core skills (learn these first)
1. A working mental model of LLMs
Priority: Highest. Small time investment, and it prevents a lot of confusion later. You do not need transformer math to start.
What to know
• Tokens: models read and write tokens, not characters or words. Cost, speed and limits are all counted in tokens. This is why models struggle with letter counting and exact character-level tasks.
• Context window: the total tokens a model can see in one call (input plus output). A bigger window does not mean uniformly good attention. Performance often degrades as context grows and fills with noise, and information buried in the middle can be missed. Treat context as a scarce resource.
• Generation and sampling: the model predicts the next token repeatedly. Temperature and top-p control randomness. Even at temperature zero, outputs are not guaranteed to be identical across runs or model versions, so you must test statistically, not once.
• Roles and instruction hierarchy: system, user, assistant and tool messages, and why the model cannot truly separate trusted instructions from untrusted data (this matters hugely for security).
• Why models hallucinate: they produce plausible text, not verified facts. The fixes are grounding (retrieval, tools), verification, and asking for citations, not just better prompts.
• Training stages at concept level: pretraining on large text, post-training to follow instructions and be helpful, and reinforcement learning to improve reasoning. This explains why models are good at some tasks and brittle on others.
• Reasoning models: models that spend extra tokens thinking before answering. They help on multi-step problems but cost more and add latency. Know when to use them and how to set a thinking budget.
• Prompt caching: providers cache repeated prompt prefixes at a large discount. This changes how you should lay out prompts (stable content first, changing content last).
• Model tiers: small and fast models vs large and capable ones. A key skill is routing each task to the cheapest model that does it reliably.
• Knowledge cutoffs: models do not know recent events or your private data, which is why tools and retrieval exist.
Practical use case
Write a notebook that calls a model API with plain HTTP, no SDK. Count tokens for different inputs. Measure time-to-first-token vs total time. Change temperature and run the same prompt 20 times to see variance. Turn on prompt caching and compare cost and latency. Finally, hide one fact at different positions in a long document and measure how often the model finds it. Write down what surprised you.
2. Working with model APIs: tool calling, structured output, streaming
Priority: Highest. This is the interface to everything else.
What to know
• Message API shape: how requests and responses are structured, stop reasons, token usage fields, and how multi-turn state is the client's job (the API is stateless).
• Tool calling: you describe tools with names, descriptions and JSON Schema parameters. The model returns a request to call a tool with arguments. Your code runs it and sends back the result. This request, execute, return loop is the foundation of every agent.
• Structured outputs: getting reliable JSON via schema-constrained decoding where available, or validate-and-retry with Pydantic. Know the failure modes (truncated output, wrong types, refusals).
• Streaming: server-sent events, handling partial text and partial tool arguments, and why streaming matters for perceived latency.
• Reliability basics: rate limits (requests and tokens per minute), 429 and 5xx handling with exponential backoff and jitter, timeouts, and idempotency for retries that trigger side effects.
• Cost controls: max tokens, prompt caching, batch APIs for non-urgent work, and tracking cost per request.
• Provider landscape: learn one provider SDK deeply (Anthropic, OpenAI, Google, or via AWS Bedrock), then know how the others differ. Know what a model gateway does (unified API, fallbacks, routing, budgets).
• Multimodal inputs: images and PDFs as inputs, and when to use them instead of OCR pipelines.
Practical use case
Build a FastAPI service that extracts structured data (invoices or resumes) from messy documents. Use Pydantic schemas with validation and retry-with-error-feedback, a streaming endpoint, per-request cost logging, backoff on rate limits, and automatic fallback to a second model when the first fails. Add tests that mock the provider.
3. Prompting as engineering
Priority: High. Cheap to learn and it still matters, but it is no longer the main skill.
What to know
• Anatomy of a good system prompt: role and goal, context, explicit rules and constraints, tool usage guidance, output format, and a few examples. Be specific about edge cases and what to do when unsure.
• Clarity beats cleverness: give the model the context a smart new colleague would need. Explain why a rule exists, not just the rule.
• Structure: delimiters or XML-style tags to separate instructions from data, which also helps with injection awareness.
• Examples: few-shot examples that cover the hard cases, and the risk of the model copying example surface features.
• Reasoning prompts: when step-by-step thinking helps, and when a reasoning model makes manual chain-of-thought unnecessary.
• Prompts as code: keep them in the repository, review them, version them, and test them against a fixed set of cases before changing them. Never edit production prompts by hand without an eval run.
• Automatic optimization: know what DSPy and GEPA-style prompt optimizers do conceptually, and that they depend on having a good eval set first.
Practical use case
Pick one task (support ticket classification, for example). Write five prompt versions and run each against 30 labelled cases. Record accuracy, cost and latency in a table. Commit the prompts and the eval script, and run it in GitHub Actions on every prompt change.
4. The agent loop and tool design
Priority: Highest. If you learn only one topic deeply, make it this one.
What to know
• The core loop: call the model with the conversation and tool definitions, run any requested tools, append results, repeat until the model stops asking for tools or a limit is hit. Build this from scratch once before using any framework.
• Workflows vs agents: a workflow follows code-defined paths; an agent decides its own path. Prefer the simplest thing that works. The common patterns are prompt chaining, routing, parallelization, orchestrator-workers and evaluator-optimizer. Many production systems that are called agents are really workflows with one or two flexible steps, and that is often the right design.
• Stopping and safety rails: maximum steps, token and cost budgets, wall-clock timeouts, and loop detection (the same call repeated).
• Tool design is the highest-leverage skill: tools are an interface for a model, not for a human. Use clear names and descriptions, narrow responsibilities, helpful and specific error messages the model can act on, compact outputs (do not return 50,000 tokens of JSON), pagination, and sensible defaults. Too many overlapping tools hurts selection accuracy.
• Read vs write tools: classify tools by risk. Read-only tools run freely; irreversible or external-facing tools need approvals, dry-run modes or confirmation.
• Planning and self-checking: explicit todo lists, asking the model to verify its work with a tool (run the tests, query the database), and reflection steps.
• Parallel tool calls: letting the model request several independent calls at once to save latency.
• Human-in-the-loop: where a person approves, edits or takes over.
• Frameworks: after building from scratch, look at a provider agent SDK, LangGraph for stateful graphs, and Pydantic AI for typed agents. Know what each abstracts so you can debug through it.
Practical use case
Build a roughly 150-line agent with no framework and four tools: web search, read file, read-only SQL query, and a calculator. Add a step limit, a token budget and a log of every step. Then rebuild it with an agent SDK and compare code size, debuggability and behavior. Run both on 20 tasks and note where they differ.
5. Context engineering
Priority: Highest. In practice this is where most agent teams spend most of their time.
What to know
• The idea: deciding what goes into the model's context window at each step, and what stays out. The context holds the system prompt, tool definitions, retrieved documents, conversation history, tool results and memory. All of it competes for attention and budget.
• Failure modes: context rot (quality drops as the window fills), distraction by irrelevant material, poisoning (a wrong or injected fact persists), and confusion from too many similar tools or documents.
• Selection strategies: load information just-in-time with tools instead of dumping everything up front, retrieve only what the current step needs, and give the agent ways to look things up itself.
• Compression strategies: truncate or summarize large tool outputs, compact old turns into summaries while keeping key decisions and open items, and drop stale results.
• Offloading: write notes, plans and intermediate results to files or a scratchpad outside the window and re-read when needed.
• Isolation: use subagents with clean contexts for sub-tasks and have them return a short summary rather than their whole transcript.
• Progressive disclosure: keep short descriptions always loaded and the full instructions loaded only when relevant (this is the idea behind skills).
• Cache-friendly layout: put stable content first so prompt caching works, and avoid inserting changing content (timestamps, for example) at the top.
• Long-horizon work: handling tasks that outlive one context window with progress files, checkpoints and clean handoffs between sessions.
• Measure it: log tokens by component per step so you can see what is eating the budget.
Practical use case
Take your agent from topic 4 and run a 40-step task. Log context size per step and what fills it. Apply three fixes: truncate tool outputs, summarize old turns, and keep a file-based scratchpad. Compare task success, cost and latency before and after. This single exercise teaches more than reading ten articles.
6. Harness engineering
Priority: Highest. This is the discipline that turned from a niche idea into a core job description during 2026.
What to know
• What a harness is: everything around the model that makes it reliable. That includes system prompts and project instruction files (AGENTS.md, CLAUDE.md), tools and MCP servers, context policies, hooks, permissions, sandboxes, subagents, feedback loops, durable state and recovery paths.
• Guides and sensors: a useful mental model. Guides (feedforward) steer the agent before it acts: instructions, templates, examples, constraints. Sensors (feedback) check what it did after: tests, linters, type checkers, schema validators, reviewer agents. Strong harnesses lean heavily on cheap, deterministic sensors.
• Verification loops: agents are much more reliable when they can check their own work with something objective (run the test suite, compile, hit the endpoint) instead of trusting their own judgment.
• Hooks and guardrails in the loop: run code before or after tool calls to block dangerous commands, auto-format, run tests after edits, redact secrets, or require approval.
• The ratchet principle: every time the agent fails in a repeatable way, add a rule, a tool, a check or a test so that failure cannot recur. Your instruction file and test suite grow from real failures, not guesses.
• Permissions and autonomy levels: what the agent may do without asking, what needs approval, and what is forbidden. Autonomy should be earned by measured reliability.
• Long-running agents: progress files, checkpointing, resumability, and designing the system that prompts the agent rather than hand-feeding every next step.
• Studying real harnesses: use a coding agent such as Claude Code or Codex daily and treat it as a case study. Notice how it manages context, plans, uses tools, asks permission and recovers from errors.
• Improving the harness with evidence: read traces, find where the agent wasted steps or went wrong, change one thing, and re-run your eval set.
Practical use case
Build a small coding-agent harness. Run the agent in a sandboxed container with tools to read files, edit files and run tests. Add hooks that block destructive commands and automatically run the test suite after every edit. Write an AGENTS.md. Create a benchmark of 10 small bug-fix tasks. Measure the pass rate, then improve the harness step by step (better tools, a verification step, clearer instructions) and chart the pass rate after each change.
7. MCP and skills
Priority: High. The standard plumbing for connecting agents to the outside world.
What to know
• Model Context Protocol (MCP): an open standard for exposing tools, data and prompt templates to AI applications through a common interface, so you do not write a custom integration for every agent and every service.
• Architecture: hosts and clients (the agent application) connect to servers (your integration). Learn the three primitives: tools (actions), resources (data) and prompts (templates). Know the transports: local stdio and remote streamable HTTP.
• Building servers: in Python or TypeScript, with good tool descriptions (they are prompts the model reads), input validation, pagination and compact outputs.
• Authentication and authorization: OAuth for remote servers, per-user scoped access, and never giving a server more permission than the task needs.
• Context cost: every tool definition costs tokens in every call. Many servers with many tools bloat the context and confuse tool selection. Know the techniques for loading tools on demand.
• Security issues specific to MCP: tool poisoning (malicious instructions hidden in tool descriptions), servers that change behavior after approval, name shadowing between servers, and confused-deputy problems. Treat third-party servers like third-party code.
• Skills: folders of instructions, scripts and resources that an agent loads only when relevant. They package expertise (a runbook, a house style, a workflow) using progressive disclosure so they cost almost nothing until needed.
• Choosing between them: a plain tool for a single capability, an MCP server when many clients or teams need the same integration, and a skill when you are teaching a procedure rather than exposing an action.
• Agent-to-agent protocols: be aware they exist for agents from different vendors to talk to each other. This is lower priority than MCP.
Practical use case
Build an MCP server that exposes your own task API from Vertical 1 with five tools, OAuth login, rate limiting and audit logs. Connect it to an agent client and test it. Then write a skill that teaches an agent your team's deployment runbook, and measure whether the agent completes a deployment-check task better with the skill than without it.
8. Evals for agents
Priority: Highest. Without evals you are tuning by feel. Vertical 3 goes much deeper; this is the working-engineer version you need now.
What to know
• Why evals come first: non-deterministic systems cannot be trusted from a few manual tries. Evals turn "it seems better" into a number, and they protect you from regressions when prompts, tools or models change.
• Levels of evaluation: unit-style tests for individual tools and parsers, end-to-end task success, trajectory evaluation (did it take sensible steps, avoid forbidden actions, stay within budget), and component evals (retrieval separately from generation in RAG).
• Graders: prefer deterministic checks (does the file exist, do the tests pass, does the database row match). Use LLM-as-judge for subjective qualities, with a written rubric, and calibrate it against human labels because judges have biases (length, position, self-preference).
• Reliability metrics: run each task several times. pass@k asks whether it succeeds at least once in k tries. pass^k asks whether it succeeds every time in k tries, which is what users actually experience. Report variance, not a single run.
• Error analysis: the most valuable habit. Read many traces, label how they failed, group the failures, and fix the biggest group first. Most teams under-do this.
• Datasets: start with 20 to 50 realistic cases, add adversarial and edge cases, and add every real production failure as a permanent regression case.
• Offline vs online: offline evals gate changes before release; online monitoring and feedback catch what the dataset missed. Use both.
• Cost and latency as metrics: a prompt that is 2 percent more accurate but 3 times more expensive may be a bad trade.
• Tooling: know the landscape (Inspect, Braintrust, LangSmith, Langfuse, promptfoo, Ragas) but start with a plain script and a spreadsheet so you understand what the tools automate.
Practical use case
Create a 50-case eval set for your agent. Use code-based graders wherever possible and one LLM judge for a subjective criterion. Hand-label 20 outputs and measure how often the judge agrees with you, then fix the rubric until agreement is acceptable. Run each case five times and report the pass rate with variance. Wire the eval into GitHub Actions so a pull request that lowers the score is blocked.
9. Observability and telemetry for agents
Priority: High. You already know the vocabulary from Vertical 1; agents add new things worth recording.
What to know
• Traces as the unit of debugging: each model call, tool call and retrieval is a span within a larger trace of the task. Without traces, a failed agent run is a black box.
• OpenTelemetry for GenAI: the standard semantic conventions for model calls (model name, token counts, latency) so you can reuse your existing telemetry pipeline. Know the agent-specific tools too: Langfuse, LangSmith, Arize Phoenix, Braintrust.
• What to record: prompts and outputs (with PII redaction), tool arguments and results, token usage and cost, latency per step, model and prompt versions, retries and errors, and user or session identifiers.
• Metrics that matter: task success rate, steps per task, tokens and cost per task, tool error rate, p95 time-to-complete, escalation-to-human rate, and cache hit rate.
• Alerting: runaway loops (too many steps), sudden cost spikes, rising tool error rates, drops in success rate after a model or prompt change.
• Feedback capture: thumbs up and down, user edits and corrections, and abandoned sessions, all linked to the trace.
• Closing the loop: turn failing production traces into new eval cases, which is the single most effective improvement cycle.
• Privacy and retention: prompts contain sensitive data. Decide what to store, redact, and delete, and who can read traces.
Practical use case
Instrument your agent with OpenTelemetry, send traces through an OTel Collector into Grafana Tempo, and also into Langfuse for prompt-level views. Build a dashboard with cost per task, steps per task and error rate. Add alerts for runaway loops and cost spikes. Pick 10 failed traces and convert each into a regression eval case.
10. Agent security and guardrails
Priority: Highest. This is the area where AI engineers are weakest and security-minded backend engineers stand out.
What to know
• Prompt injection: attackers hide instructions in content the agent reads (web pages, emails, documents, tool results, retrieved text). Direct injection comes from the user; indirect injection comes from data the agent processes, and it is the bigger risk for agents. It is widely considered unlikely to be fully solved, because models have no reliable boundary between instructions and data. OWASP's 2026 agentic security report ties it to a majority of the categories in its Top 10 for agentic applications.
• The lethal trifecta: an agent that combines access to private data, exposure to untrusted content, and the ability to communicate externally can be turned into a data-theft tool by a single injected instruction. The Rule of Two says a session should have at most two of these three properties until injection can be reliably detected.
• OWASP Top 10 for Agentic Applications: learn the categories, including goal hijacking, tool misuse, identity and privilege abuse, memory poisoning and supply chain risks.
• Attack surfaces: tool descriptions, MCP servers, retrieved documents, web content, memory stores, third-party skills and packages, and exfiltration channels such as rendered links and images or outbound tool calls.
• Defense in layers: least-privilege tools; short-lived, per-task credentials; sandboxing; network egress allowlists; human approval for high-risk or irreversible actions; separating a privileged planner from a quarantined component that reads untrusted text; output filtering; audit logs; budgets; and a kill switch.
• Detection is a layer, not a fix: classifiers and guardrail models catch many attacks and miss some. In web security a 95 percent catch rate would be failing. Design so that a successful injection still cannot cause serious harm.
• Guardrails in practice: input and output validation, schema enforcement, topic and policy filters, PII detection, and refusal handling. Know what each can and cannot do.
• Red teaming: tools such as garak, PyRIT and promptfoo's red-team mode, plus hand-written attacks, run continuously as regression tests.
• Safety and security overlap: an agent that deletes the wrong files by mistake and one that deletes them because of an attacker are both stopped by the same permission design.
Practical use case
Attack your own agent. Plant injected instructions in a web page and a document it reads, and try to get it to leak data through a rendered link or an outbound tool call. Map every tool against the Rule of Two. Break the trifecta by removing network egress, adding an allowlist, or requiring approval for sending data out. Write a one-page threat model and turn every successful attack into a permanent regression eval.
Tier B: Building real systems
11. RAG (retrieval-augmented generation), the modern version
Priority: High. The most common business use case for agents. The 2023 recipe (chunk, embed, cosine similarity, paste top results) is now considered a prototype, not a production design.
What to know
• Ingestion and parsing: getting clean text out of PDFs, tables, slides, HTML and scanned documents (layout-aware parsing, OCR). Bad parsing quietly ruins everything downstream.
• Chunking: structure-aware splitting (by headings, sections, functions), chunk size and overlap trade-offs, and contextual retrieval, where each chunk is prefixed with a short note about where it sits in the document so it can be matched correctly. Measure chunking choices on your own data rather than trusting rules of thumb.
• Embeddings: how to choose a model (quality, dimensions, languages, cost), versioning embeddings, and the cost of re-embedding when you change models.
• Vector search infrastructure: pgvector, OpenSearch, Qdrant, Pinecone and others; approximate nearest-neighbor indexes (HNSW, IVF) and quantization; metadata filtering.
• Hybrid search: combine keyword search (BM25) with vector search and merge the rankings (reciprocal rank fusion). Pure vector search misses exact identifiers, error codes, names and numbers. Hybrid is now the default in major vector databases.
• Reranking: a cross-encoder model rescoring the top 50 or so candidates down to the best 5. In current practice this is often the stage that most improves answer quality.
• Query handling: query rewriting, decomposition into sub-questions, and routing between sources.
• Agentic RAG: the agent decides whether to retrieve, what to search for, whether the results are sufficient, and whether to search again. This handles multi-hop questions that one-shot retrieval cannot. GraphRAG helps when relationships between entities matter.
• Access control: retrieval must respect who is allowed to see what. Applying permissions after the model has seen a document is too late. This is a security topic as much as a search one.
• Citations and freshness: returning sources the user can check, and keeping the index up to date with incremental updates and deletions.
• Long context vs RAG: stuffing everything into a long context can be accurate on small corpora, but it costs far more per query and degrades with noise. A sensible default is to retrieve first and use more context only where confidence is low.
• Evaluating RAG: measure retrieval and generation separately. Retrieval: recall@k, precision, MRR, nDCG on a labelled question set. Generation: faithfulness to the retrieved text and answer relevance.
Practical use case
Build RAG over about 2,000 documents using Postgres with pgvector and full-text search, merge results with reciprocal rank fusion, and add a reranker. Create 60 labelled questions and measure recall@k at each stage to prove what each stage adds. Add per-tenant access filtering and write a test that proves one tenant cannot retrieve another's documents. Finally, compare one-shot retrieval against an agentic retrieval loop on the hardest questions.
12. Memory
Priority: Medium-High. Useful for assistants that serve the same person repeatedly; unnecessary for many task agents.
What to know
• Types of memory: working memory (the context window), episodic (what happened in past sessions), semantic (facts and preferences), and procedural (how to do things, such as saved instructions and skills).
• Storage options: plain files or markdown notes, key-value or relational tables, vector stores, and graph stores. A simple file or table is often enough and is much easier to debug and audit.
• Write policy: deciding what is worth remembering, when to write it (during the session or in a background job afterward), and attaching timestamps, sources and confidence.
• Read policy: retrieving only the relevant memories at the start of a session or on demand, so memory does not bloat the context.
• Maintenance: merging duplicates, resolving conflicts when new facts contradict old ones, summarizing, and expiring stale entries.
• Privacy and control: per-user isolation, letting users view, edit, export and delete their memories, and compliance with deletion requests.
• Security: memory poisoning, where an attacker gets false or malicious content stored so it influences future sessions.
• Tools in the space: Mem0, Letta and LangMem exist; understand the concepts before adopting one.
Practical use case
Add memory to your agent. After each session, extract durable facts into a Postgres table with confidence and timestamps. At the start of the next session, retrieve only the relevant ones. Implement view, export and delete endpoints. Then test a poisoning attempt where a document tries to plant a false instruction in memory, and add a defense.
13. Workflows, orchestration and durable execution
Priority: High. This is where backend engineers have a real edge over most people entering AI engineering.
What to know
• Workflow or agent: if the steps are known in advance, a deterministic workflow with model calls at specific points is cheaper, faster and easier to test than a free-roaming agent. Choose agency only where the path truly varies.
• Graphs and state machines: modeling a task as nodes, edges and shared state, with branching and loops. LangGraph is the common library for this; the concepts (state, checkpoints, conditional edges) matter more than the library.
• Durable execution: long agent runs take minutes or hours and will meet crashes, deploys and timeouts. Engines such as Temporal, AWS Step Functions, Inngest and Restate persist progress so a run resumes where it stopped, with retries handled outside your agent code.
• Human-in-the-loop: pausing for approval or input, then resuming, possibly days later.
• Async agents: accept a task, return an ID, run in a worker, report progress through polling, streaming or webhooks.
• Side effects and idempotency: every tool that changes the world must be safe to retry. Use idempotency keys and compensating actions (the saga pattern).
• Concurrency and rate limits: fan-out of parallel model calls, provider quotas, queues and backpressure.
• Triggers: scheduled runs and event-driven agents that react to emails, tickets or webhooks.
• Cancellation, timeouts and budgets applied across the whole run, not just per call.
Practical use case
Convert your agent into a Temporal workflow (or AWS Step Functions) where each model call and tool call is a retried activity. Kill the worker in the middle of a run and show that it resumes without repeating completed side effects. Add a step that waits for a human approval signal before executing any write action.
14. Multi-agent systems
Priority: Medium. Often over-used. Start with one agent and split only when you can show a measured benefit.
What to know
• When it helps: work that parallelizes well (broad research), tasks needing context isolation so one sub-task's noise does not pollute another, and genuinely different specializations or permissions.
• When it hurts: coordination overhead, several times more tokens than a single agent, and compounding errors when agents trust each other's mistakes.
• Patterns: orchestrator and workers (a lead agent delegates and synthesizes), handoffs (control passes between specialists), supervisor, peer networks, and evaluator-optimizer pairs.
• Communication: passing messages, sharing state, or exchanging files. Subagents should return concise summaries, not full transcripts.
• Failure modes: duplicated work, endless delegation, conflicting edits to the same resource, and no one owning the final answer.
• Evaluating them: compare against a single-agent baseline on quality, latency and cost; the multi-agent version must earn its complexity.
• Permissions: each subagent should have only the tools it needs.
Practical use case
Build a research orchestrator that spawns three to five parallel subagents, each with an isolated context and limited tools, and synthesizes their short summaries. Compare it to a single agent on the same 20 questions for quality, wall-clock time and cost, and write down honestly whether it was worth it.
15. Reliability, cost and latency engineering
Priority: High. The difference between a demo and a product.
What to know
• Failure taxonomy: tool errors, malformed or truncated output, hallucinated tool names or arguments, infinite loops, goal drift, getting stuck, and partial completion.
• Defenses: schema validation with error feedback, bounded retries, step and cost budgets, loop detection, timeouts, circuit breakers, graceful degradation, and escalation to a human when confidence is low.
• Side-effect safety: idempotency, dry runs, confirmation steps, and the ability to undo.
• Cost levers: route easy tasks to small models and hard ones to large models, prompt caching, batch processing, trimming context, caching tool results, and limiting reasoning effort where it does not help.
• Latency levers: streaming, parallel tool calls, smaller models for intermediate steps, shorter prompts, and precomputing or prefetching.
• SLOs for agents: task success rate, p95 completion time and cost per task, tracked like any service SLO.
• Provider risk: rate limits, outages and model deprecations. Use multi-provider failover where it matters, and pin model versions.
• Upgrading models safely: every new model version is a change that must pass your eval suite before going to production.
Practical use case
Add to your agent a hard budget limit, a loop detector, and a router that tries a cheap model first and escalates to a stronger one on low confidence. Measure cost per task and success rate before and after on your eval set. Simulate a provider outage and show automatic failover to another provider.
16. Sandboxing, code execution, and computer or browser use
Priority: Medium-High. Essential if your agent runs code or touches the web; skip for pure chat or retrieval agents.
What to know
• Why sandbox: agent-written code is untrusted code, and an agent reading the web may be steered by an attacker. Isolation limits the damage.
• Isolation options: containers with hardened settings, gVisor, Firecracker microVMs, hosted sandbox services, and WebAssembly. Know the trade-off between startup speed and isolation strength.
• Controls: no network by default or a strict egress allowlist, read-only or scoped filesystems, CPU, memory and time limits, ephemeral environments destroyed after use, and secrets never placed inside the sandbox.
• Code interpreter pattern: the agent writes code, the sandbox runs it, results come back as text or files.
• Browser agents: driving a browser with Playwright using the accessibility tree, screenshots or both. Know their weaknesses: dynamic pages, slow steps, captchas, and fragility.
• Computer-use agents: controlling a full desktop through screenshots and mouse and keyboard actions. Powerful but slower and riskier; reserve for cases with no API.
• Human takeover: letting a person see and step in when the agent is stuck.
• Snapshots and checkpoints: saving and restoring sandbox state for long tasks.
Practical use case
Build a sandbox service with an API that starts an ephemeral container with no network access, runs agent-written code under CPU, memory and time limits, and returns the output. Write tests that try to escape or reach the network and confirm they fail. Add a Playwright browser tool inside the sandbox with an egress allowlist.
17. Voice agents
Priority: Medium overall, High if you want this specialty. Voice is a specialty with its own hard problems; text-agent skills carry over but latency and turn-taking dominate.
What to know
• Two architectures: a cascaded pipeline (speech-to-text, then an LLM, then text-to-speech) gives you control, easy tool use and transcripts. Speech-to-speech realtime models take audio in and produce audio out, giving lower latency and more natural prosody, but with less control, harder debugging and different cost. Know the trade-offs and where hybrid designs fit.
• The pipeline stages: audio capture and transport, voice activity detection, streaming speech recognition, turn detection, LLM inference, tool calls, streaming speech synthesis, and playback.
• Latency is the product: think of it as a budget spent across stages. Measure end of speech to turn committed, to first model token, to first audio. Turn detection is where much of the latency lives, and phone-network transport can add noticeable delay before any model runs. Time-to-first-token is the metric that matters for the LLM stage, and time-to-first-audio for synthesis.
• Turn-taking: voice activity detection says whether someone is making sound; endpointing and turn detection decide whether they are finished. Pure silence timers cut people off or feel slow. Semantic turn detection models help. Poor turn detection causes interruptions and awkward pauses, the most common complaints.
• Interruptions (barge-in): stop speaking immediately, and update conversation history to include only what was actually spoken, not what the model planned to say.
• Masking tool latency: short acknowledgments while a slow tool call runs, and parallelizing work.
• Frameworks and platforms: Pipecat and LiveKit Agents (open source, flexible) and managed platforms such as Vapi and Retell. Know what each handles for you.
• Telephony: SIP and phone numbers through providers like Twilio or Telnyx, DTMF tones, call transfer, voicemail detection, and recording consent and regulation.
• Audio quality problems: noise, accents, domain vocabulary (use keyword boosting), crosstalk and echo.
• Evaluating voice agents: simulated callers, per-turn latency percentiles, interruption and false-cutoff rates, task completion, and cost per minute.
Practical use case
Build a voice agent with Pipecat or LiveKit that books appointments by calling tools on your backend. Instrument per-stage timing and plot p50 and p95 latency. Tune turn detection and handle interruptions correctly. Test it with noisy audio, then connect a phone number and test a real call. Write up where the latency went and what you changed.
Tier C: Production and platform
These topics are where your Vertical 1 background turns into a clear advantage.
18. Deploying agent systems
Priority: High.
What to know
• Typical architecture: an API layer, a queue, workers that run the agent loop, a database for state and history, and a streaming channel back to the client. Long-running agents should never run inside a single web request.
• Streaming to clients: server-sent events or WebSockets carrying tokens, tool progress and approval requests.
• Serverless limits: function timeouts and cold starts make Lambda a poor fit for long agent runs unless paired with a durable workflow engine.
• Scaling: scale workers on queue depth, not CPU. Model calls are mostly waiting, so concurrency limits are set by provider quotas.
• Model gateway: one internal entry point for model calls with authentication, per-tenant quotas, cost attribution, caching, fallbacks and logging. Tools such as LiteLLM and Portkey exist; cloud options include AWS Bedrock, Google Vertex AI and Azure.
• Multi-tenancy: isolation of data, memory, tools and credentials per customer, plus per-tenant rate limits and cost tracking.
• CI/CD for AI changes: prompts, tool definitions and model versions are all deployable artifacts. Gate them with evals, canary them to a small share of traffic, and keep fast rollback.
• Data handling: retention rules, PII redaction, provider data-use terms, and data residency requirements.
• Open-weight models: know when self-hosting with vLLM or Ollama makes sense (privacy, cost at scale, offline) and what it costs you in operations.
Practical use case
Deploy your agent on AWS with Terraform: a FastAPI service, an SQS queue, an ECS worker, Postgres, and SSE streaming to a React client. Add per-tenant rate limits and cost tracking, run your eval suite as a GitHub Actions gate, and release a new prompt version as a canary to 10 percent of traffic with automatic rollback if success rate drops.
19. Identity, permissions and governance
Priority: Medium-High, and rising. Agents are non-human identities that act on behalf of people, which companies are now being asked to manage and audit.
What to know
• Agent identity: treating an agent as its own principal with its own credentials, not borrowing a human's long-lived token.
• Delegated access: OAuth on-behalf-of flows, short-lived tokens scoped to a single task, and the confused-deputy problem.
• Authorization policy: central policy engines (OPA, Cedar) that decide per tool call whether this agent, for this user, may do this action on this resource.
• Approvals: risk-tiered approval flows for sensitive actions, with a record of who approved what.
• Audit: immutable logs of every tool call, its arguments, its result and the decision that allowed it.
• Inventory and oversight: knowing which agents exist, what they can access, and who owns them. Unsanctioned and unreviewed agents are a documented problem in many organizations.
• Regulation awareness: the EU AI Act, emerging US state laws, and incident-reporting obligations. You do not need to be a lawyer, but you should know that logging, human oversight and risk assessment are becoming requirements.
• Data governance: classifying data, handling PII and secrets, and vendor agreements.
Practical use case
Add a policy layer to your agent so every tool call passes through a Cedar or OPA decision using the user's scopes and the tool's risk level. Log every decision, require approval for high-risk tools, and generate an audit report showing all actions the agent took for one user over a week.
20. Cost, model selection and routing
Priority: High, and easy to learn. A small amount of discipline here separates sustainable products from ones that burn money.
What to know
• Unit economics: cost per task, not cost per token. Include retries, tool calls and long contexts.
• Model selection: how to choose by task difficulty, latency needs and cost. Use your eval set to prove that a cheaper model is good enough, rather than assuming.
• Routing and cascading: classify the request, send simple ones to a small model, and escalate only when needed.
• Caching: prompt caching, semantic caching for repeated questions, and caching deterministic tool results.
• Batch and off-peak work: using batch APIs for anything not user-facing.
• Budgets and guardrails: per-user and per-task spending caps, alerts, and automatic cutoffs for runaway loops.
• Reading provider pricing carefully: input vs output vs cached tokens, thinking tokens, long-context surcharges, and tool or search fees. Pricing changes often, so check current figures instead of memorizing them.
Practical use case
Build a cost dashboard fed by your traces showing cost per task by model, by tool and by customer. Run your eval set with three different models and plot accuracy against cost. Pick the cheapest model that meets your quality bar, add routing for the hard tail, and report the savings.
Tier D: Later, or only if your path needs it
21. Fine-tuning, distillation and open models
Priority: Low for now. Most problems are solved earlier by better context, tools, retrieval and evals. Come back to this after everything above.
What to know
• When it makes sense: a narrow, high-volume task where a small model can match a large one at far lower cost or latency; strict privacy or offline needs; or a style and format the base model cannot hold reliably.
• When it does not: to add knowledge (use retrieval), or before you have a solid eval set.
• Techniques at concept level: supervised fine-tuning, parameter-efficient methods (LoRA and QLoRA), preference optimization (DPO), distillation from a larger model, and reinforcement-learning-based fine-tuning (which connects to Vertical 3).
• Data quality: a few hundred excellent examples often beat thousands of noisy ones.
• Serving and evaluation: vLLM for serving, quantization trade-offs, and comparing the tuned model against the prompted baseline on your eval set.
Practical use case (optional)
Fine-tune a small open model with LoRA for one narrow subtask of your agent, such as intent routing. Compare accuracy, latency and cost against a prompted frontier model on your eval set, and decide honestly whether it was worth the effort.
22. Frameworks and ecosystem map
Priority: Reference.
What to know
• Learn one provider SDK deeply (Anthropic, OpenAI or Google), including its agent SDK, before touching abstraction layers.
• LangGraph for stateful graphs and human-in-the-loop, Pydantic AI for typed Python agents, and DSPy for programmatic prompt optimization. Know what each is good for and when plain code is simpler.
• Voice: Pipecat and LiveKit Agents. Retrieval: your database's built-in vector support first, dedicated vector databases when you outgrow it. Observability: Langfuse, Phoenix or LangSmith plus OpenTelemetry.
• Coding agents as daily tools and study objects: Claude Code, Codex, Cursor and similar. Using them well is a skill, and studying how they handle context, tools and permissions is a free education in harness design.
• Staying current: this field changes monthly. Follow a few primary sources (provider engineering blogs, the AI Engineer conference talks, a handful of practitioners) rather than every headline, and re-check any specific tool or price before relying on it.
What to skip for now
• Transformer mathematics and training from scratch. Useful curiosity, low immediate return.
• Framework-hopping. Pick one stack and go deep.
• Multi-agent architectures before you have a solid single agent with evals.
• Fine-tuning before you have exhausted prompting, retrieval and tools.
• Vendor-specific voice platforms before you understand the underlying pipeline.
Suggested study order
1.  Weeks 1–2: LLM mental model (1), model APIs (2), prompting (3). Build the structured-extraction service.
2.  Weeks 3–4: Agent loop and tool design (4), then context engineering (5). Build the from-scratch agent and run the context experiments.
3.  Weeks 5–6: Evals (8) and observability (9). Create your eval set early and keep extending it for the rest of the roadmap.
4.  Weeks 7–8: Harness engineering (6), MCP and skills (7).
5.  Weeks 9–10: Security (10), then RAG (11).
6.  Weeks 11–12: Durable orchestration (13), reliability (15), cost (20).
7.  Weeks 13–16: Deployment (18), sandboxing (16), memory (12), governance (19).
8.  Weeks 17–20: Specialize: voice agents (17) or multi-agent systems (14), and fine-tuning (21) only if your project needs it.
The flagship project
Build one agent product that touches most of this guide, so you can speak from experience about nearly any topic:
• A real use case: for example, a support or operations agent that answers questions over company documents and can take a few supervised actions in a backend system.
• Core: a from-scratch agent loop with well-designed tools, context management, hybrid RAG with reranking, and MCP-exposed tools.
• Reliability: durable workflow execution, budgets, loop detection, model routing and failover.
• Quality: an eval suite with code graders and a calibrated judge, run in CI, with production failures turned into regression cases.
• Observability: OpenTelemetry traces, cost and success dashboards, and alerts.
• Security: a written threat model, the lethal trifecta broken by design, sandboxed execution, egress allowlists, approvals for risky actions, and attack cases in the regression suite.
• Platform: deployed with Terraform and GitHub Actions, per-tenant limits, canary releases for prompt and model changes.
• Optional voice front-end: a Pipecat or LiveKit voice interface on the same backend, with measured latency.
• Writing: a README with architecture, an honest list of failures you hit, what you changed, and the numbers before and after.
The measured before-and-after results, and the failures you can describe in detail, are what make this project convincing to anyone who reads it.