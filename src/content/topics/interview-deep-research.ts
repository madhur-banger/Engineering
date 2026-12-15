import type { Topic } from '../schema'

export const topic: Topic = {
  slug: 'interview-deep-research',
  number: 83,
  title: 'Interview: Deep Research Agent',
  tier: 'Interview',
  emoji: '🔎',
  blurb: 'Every question, follow-up and follow-up on the follow-up about the durable LangGraph research agent.',
  chains: [
    {
      id: 'idr-explain-project',
      title: 'Explain it end to end: workflow, components and one request',
      level: 'core',
      setup: 'The classic opener: walk me through the project. The interviewer wants purpose, components, the main workflow and one concrete request traced through real files and nodes, then they will probe where state lives and what breaks.',
      steps: [
        {
          id: 'idr-explain-project-1',
          kind: 'open',
          interviewer: 'Explain the project to me end to end: what it does, the components, and how a request flows through it.',
          modelAnswer: `It is a research agent exposed as a web service. You send it a question and it returns a report where every citation is a URL the agent really retrieved. It is a portfolio project, so the users are whoever calls the API, and I do not claim real traffic.\n\nThere are two layers. The service is FastAPI: it validates the query, checks the API key, applies a rate limit and a per-key concurrency cap, registers the run, hands it to a thread pool and answers 202 with a thread id. The brain is a LangGraph state machine that runs in that worker thread: an input guard, a planner that splits the question into three to five subtasks, an optional human approval gate, parallel ReAct researchers with a web search tool, a critic that decides whether to loop, a synthesizer that writes a structured report, and an output guard that checks the citations and scans the content.\n\nState lives in a checkpointer, SQLite by default or Postgres, written after every step, and a job registry, in memory or Redis, that says whether the run is live. If the process dies, a fresh one resumes the same thread id from the last checkpoint. The client polls GET on the thread id for status and the report. Around it are logs, OpenTelemetry traces and Prometheus metrics, and an offline simulation harness that fakes the model and search but runs the real graph, which is how I measured failure behaviour, and those numbers are all simulated.`,
          keyPoints: [
            'Purpose, then two layers: FastAPI service and LangGraph graph',
            'Request path: validate, auth, rate limit, concurrency cap, register, executor, 202',
            'Graph: guard, plan, approve, parallel research, critic loop, synthesize, verify',
            'State: checkpointer (SQLite or Postgres) plus job registry (memory or Redis)',
            'Say simulated about every number; no users or deployment claimed',
            '[confirm: your role and whether any real deployment exists; the source states none]',
          ],
          extra: `Anchors from the source: api.py (create_api, _run_graph), graph.py (build_graph, routers), nodes/ for each stage, persistence.py (checkpointer), job_registry.py, security.py, observability.py, metrics.py, evals/simulation.py. Docker Compose adds Postgres 16, Redis 7, Jaeger, Prometheus and Grafana. If you only have 90 seconds, drop the observability sentence first.`,
          pushbacks: [
            { challenge: `That was a lot of boxes. If you had to name the one idea that holds it together, what is it?`, answer: `Autonomy inside, determinism around it. The researchers and the critic are the open-ended parts, and everything that protects cost and trust, the caps, the budget guard, the retry classifier and the citation check, is plain code that a model cannot talk its way past.` },
          ],
        },
        {
          id: 'idr-explain-project-2',
          kind: 'open',
          bridge: 'Follow-up: trace one run in detail.',
          interviewer: 'Trace one specific run for me, from the POST to the report, including a crash and resume.',
          modelAnswer: `Say I POST a question. Pydantic accepts it, the key and rate limit pass, and I get back 202 with a thread id. In a worker thread the graph starts. The input guard, a cheap classifier, says the query is in scope. The planner returns, say, four subtasks, and the approval node, if human approval is on, pauses with interrupt: the state is checkpointed and the run shows as interrupted with the plan. I post approve to the resume endpoint, and the node restarts from the top and now gets the decision.\n\nFour researcher branches run in parallel, each a ReAct loop calling web search, returning findings with a claim and a source URL. The reducers merge them, and the critic says sufficient or lists gaps. If it is sufficient, the synthesizer writes the report and the output guard checks every URL against the retrieved set.\n\nNow the crash. If the process dies during the synthesizer, the last committed checkpoint holds everything up to the critic. A new process invokes the same thread id with no input, only the synthesizer reruns, and the report completes. In my simulation, a crash resume re-executed about a third of a full run's calls on average, which is simulated, 1,000 seeded runs.`,
          keyPoints: [
            'POST, 202, thread_id, worker thread',
            'input_guard, planner, approval interrupt, resume with approve',
            'Send fan-out to researchers, reducers, critic, synthesizer, output_guard',
            'Crash at the synthesizer: resume same thread_id, only the synthesizer reruns',
            'Mean 32.9% re-executed, simulated, in-process saver',
          ],
          extra: `The trace is built from Part 3 of the source: steps 1 to 17. Calls inside the failed node can repeat, so model calls are at-least-once; completed supersteps are not re-executed.`,
          code: {
            lang: 'text',
            source: `POST /research {"query": "..."}      -> 202 {thread_id, status: running}\n  worker thread: graph.invoke(inputs, {thread_id})\n    input_guard   (cheap LLM: in scope and safe?)  -> else refusal report\n    planner       (structured Plan, 3-5 subtasks)\n    approval      (interrupt() if HITL on, first pass only)  -> status: interrupted\nPOST /research/{id}/resume {"action": "approve"}  -> Command(resume=...)\n    researcher x N  (Send; ReAct + web_search; findings merged by add)\n    critic        (Assessment: sufficient? missing?)  -> planner again, or on\n    synthesizer   (structured CitedReport)\n    output_guard  (citations in retrieved set? content scan)  -> repair or END\nGET /research/{id}  -> registry status + checkpoint (report, flags, llm_calls)`,
            caption: 'Request flow condensed from the source (Part 3 request flow; api.py, graph.py and nodes/*). Illustrative layout, real stage and endpoint names.',
          },
          pushbacks: [
            { challenge: `Where exactly did you say the crash resumes from? Is it the line inside the synthesizer?`, answer: `No. Checkpoints are written between supersteps, not inside a node. The resume restarts the failed node from its top, so the synthesizer reruns in full, and any model calls it had already made are repeated. That is why I call model calls at-least-once.` },
            { challenge: `You said the approval node restarts from the top. Does that not run the planner again?`, answer: `No. The planner is a completed superstep, so its output is in the checkpoint and it is not re-executed. Only the approval node restarts, and since nothing before the interrupt call has side effects there, it is safe.` },
          ],
        },
        {
          id: 'idr-explain-project-3',
          kind: 'open',
          bridge: 'Follow-up on that: what is stored where?',
          interviewer: 'Now the state view: what is stored where, what is only in memory, and what happens on a crash or a retry?',
          modelAnswer: `There are four places. The graph state, the query, subtasks, accumulated findings, the call count and iteration count, the report and the guardrail flags, is checkpointed after every superstep under the thread id, in SQLite by default or Postgres. That is the source of truth for results and for resume.\n\nThe job registry holds live status, running, interrupted, completed or error. It is in memory by default and Redis when a Redis URL is set, with a 24 hour expiry. The status endpoint merges it with the checkpoint, and if the registry has no record after a restart it infers the state from the checkpoint. The rate limiter and the per-key concurrency counter also live in memory or Redis, though the concurrency counter is in-process today. And the search cache is in memory with a 900 second TTL.\n\nOn a transient model error, the node's retry policy reruns just that node. On a process crash, the registry is lost if it was in memory, but the checkpoint survives, so the run can resume.`,
          keyPoints: [
            'Checkpoint: graph state per thread_id, durable',
            'Registry: live status, memory or Redis with 24 h expiry',
            'Rate limiter in memory or Redis; concurrency tracker in-process (a known gap)',
            'Search cache in memory: 900 s TTL, 512 entries',
            'Retry reruns the node; crash resumes from the checkpoint',
          ],
        },
        {
          id: 'idr-explain-project-4',
          kind: 'mcq',
          bridge: 'Follow-up on that: check the order.',
          interviewer: 'Which sequence matches the order the graph runs the stages on a clean first pass?',
          options: [
            { text: 'input_guard, planner, approval, researchers, critic, synthesizer, output_guard', why: 'Correct. The guard comes first, the human gate sits after planning and before the fan-out, and the output guard verifies after writing.' },
            { text: 'planner, researchers, input_guard, critic, output_guard, synthesizer', why: 'The input guard runs first to avoid spend, and the output guard must come after the synthesizer, not before.' },
            { text: 'input_guard, researchers, planner, approval, synthesizer, critic', why: 'The planner produces the subtasks the researchers run on, and the critic comes before the synthesizer.' },
            { text: 'approval, input_guard, planner, critic, researchers, output_guard', why: 'Approval needs a plan to approve, so it follows the planner.' },
          ],
          answerIndex: 0,
        },
        {
          id: 'idr-explain-project-5',
          kind: 'open',
          bridge: 'Follow-up on that: the architecture, the weak spot, and scale.',
          interviewer: 'Draw the architecture on the whiteboard and tell me the weakest part and how it scales.',
          modelAnswer: `I would draw the client calling the FastAPI box, which submits to a thread pool, whose workers run the graph. Below that the graph's stages, to its right the LLM provider and the search tool, and beneath it the checkpointer and registry, with logs, traces and metrics hanging off the side.\n\nThe weakest part is that I have no live quality evidence: the eval set is eight cases and every number I quote is simulated, so it speaks about failure behaviour and not quality. Engineering-wise, the per-key concurrency tracker is in-process, there is no idempotency key, and retrieved web text is not delimited against prompt injection.\n\nFor scale, the thread pool breaks first, because each run holds a worker through every model wait. With Postgres and Redis I can run several replicas, but past that I would put a queue between the API and the workers and move the concurrency counter to Redis.`,
          keyPoints: [
            'Whiteboard: client, FastAPI, thread pool, graph, provider and search, checkpointer and registry, observability',
            'Weakest: no live quality evidence; 8 eval cases; all numbers simulated',
            'Engineering gaps: in-process tracker, no idempotency key, undelimited retrieved text',
            'Scale: thread pool first; Postgres and Redis for replicas; queue past that',
          ],
          extra: `Pick one weakness and one fix instead of reciting the whole list unless asked. The full list from the source: no live evals, 8 cases, in-process ConcurrencyTracker, fixed-window limiter bursts, no idempotency key, projected budget, citation proves existence only, scanner recall, no per-branch failure isolation, single-process SQLite, undelimited search results.`,
          code: {
            lang: 'text',
            source: `client --HTTP--> FastAPI (api.py)\n   auth -> rate limit -> concurrency cap -> registry.start -> executor.submit\n                         |\n                         v   worker thread\n                  LangGraph graph.invoke(thread_id)\n                  |        |         |\n               LLM calls  search   checkpointer (SQLite | Postgres)\n  GET /research/{id}  <-  registry (memory | Redis) + checkpoint\n  cross-cutting: JSON logs, OTel spans, Prometheus /metrics`,
            caption: 'Whiteboard diagram condensed from the source (Part 2.2). Redraw it from memory in about a minute.',
          },
          pushbacks: [
            { challenge: `You say the weakest part is evidence. Is that not just an excuse for not running it with a real key?`, answer: `It is a real gap, and I would rather name it than hide it. The live eval harness exists and needs a key. What I will not do is quote a simulated number as quality, so until I have a live run I describe the system's failure behaviour and the design, and I say what I would measure first.` },
          ],
        },
      ],
      takeaway: 'Two layers, FastAPI service plus LangGraph graph; request goes 202, guard, plan, approve, parallel research, critic, write, verify; state is the checkpoint plus the registry; name your weakest part first.',
    },
    {
      id: 'idr-pitch',
      title: 'Tell me about the Deep Research Agent',
      level: 'warmup',
      setup: 'A hiring manager has your resume open at the Deep Research Agent project. They want the pitch first, then they will pull on whichever word sounds most impressive: graph, critic, durable, multi-agent.',
      steps: [
        {
          id: 'idr-pitch-1',
          kind: 'open',
          interviewer: 'Tell me about the Deep Research Agent project on your resume.',
          modelAnswer: `It is a research agent that takes a question, plans three to five subtasks, researches them in parallel with web search, has a critic decide whether the evidence is good enough, and then writes a report where every citation has to be a URL the researchers really retrieved.\n\nIt is a LangGraph state machine behind a FastAPI service. A run is checkpointed after every step, so it survives a crash and can pause for a human to approve the plan. There is auth, rate limiting, a call budget, traces and Prometheus metrics.\n\nThe part I am proudest of is that I built an offline simulation harness, with fake models and fake search but the real graph, so I could measure failure behaviour. It found three real weaknesses: a citation gate that let an invented URL through, a budget cap that every adversarial run overshot, and a PII scanner that flagged cited URLs. I fixed all three.`,
          keyPoints: [
            'Pipeline in one breath: guard, plan, approve, parallel research, critic loop, synthesize, verify citations',
            'LangGraph plus FastAPI, checkpointed, with a human gate',
            'The differentiator: a simulation harness that found and fixed three weaknesses',
            'Stop at about 40 seconds; the numbers come only if asked, and always with the word simulated',
            '[confirm: your role, dates and whether it was solo or team work; use I only for what you did]',
          ],
          extra: `The nodes in order: input_guard (cheap classifier, refuses out-of-scope or unsafe queries before spend), planner (structured Plan, 3-5 subtasks), approval (interrupt, first pass only), researcher x N (Send fan-out), critic (Assessment), synthesizer (CitedReport), output_guard (citation check plus content scan, no LLM). Draw it from memory in under a minute; interviewers often ask you to.`,
          pushbacks: [
            { challenge: `That is a diagram of every LangChain tutorial. What is actually yours?`, answer: `Fair. The graph shape is the common pattern. What is mine is what sits around it: a citation gate that is plain code, a projection-based budget guard, a single retry layer, and the offline harness that measured all of them. I can show the three bugs the harness found, which is the part a tutorial does not have.` },
          ],
        },
        {
          id: 'idr-pitch-2',
          kind: 'open',
          bridge: 'Follow-up: you could have written one agent with tools.',
          interviewer: 'Why a graph with all those nodes? Why not one ReAct agent with a search tool?',
          modelAnswer: `A single agent gives me nowhere to put a deterministic check. In the graph I get control points: a budget guard between research loops, a human gate before the expensive fan-out, and a citation verifier after the writer that is plain code, not another model.\n\nEach node is also testable on its own and can use the cheapest model that is adequate for it. The planner and writer need quality; the guard and critic are closer to classification.\n\nThe cost is real: more moving parts, and I am coupled to LangGraph. For a short task with one or two tools I would just use ReAct.`,
          keyPoints: [
            'Control points: budget guard, human gate, deterministic verifier',
            'Per-node testing and per-role model choice',
            'Name the cost: more parts and framework coupling',
            'Concede that ReAct alone is enough for short tasks',
          ],
          extra: `Source anchor: route_after_critic in graph.py stops on any of three conditions. A single ReAct agent can still be wrapped with a step limit, but you lose the places to put a human gate between planning and fan-out or a verifier after writing.`,
          pushbacks: [
            { challenge: `Honestly this sounds over-engineered for a research task.`, answer: `It can be, and for a short task with one or two tools I would use plain ReAct. I chose the graph because I wanted deterministic checks between model steps: a budget, a human gate and a citation verifier. If those were not requirements, the simplicity argument would win.` },
          ],
          code: { lang: 'python', source: `# graph.py:52 (stop on ANY of: sufficient, iteration cap, budget)
if state.get("_sufficient") or state["iterations"] >= settings.max_research_iterations or budget_spent:
    return "synthesizer"
return "planner"`, caption: `Real routing from the source (graph.py:52 on branch feat/mock-benchmark-and-quality; line numbers drift). Three independent brakes.` },
        },
        {
          id: 'idr-pitch-3',
          kind: 'open',
          bridge: 'Follow-up on that: where is it actually autonomous?',
          interviewer: 'Which parts of this are actually the model deciding things, and which parts are your code?',
          modelAnswer: `The model decides in two places. Inside each researcher, a ReAct loop chooses what to search and when it has enough. And the critic decides whether the evidence is sufficient and what is missing, which controls whether we loop.\n\nEverything else is bounded on purpose: the planner returns a typed plan, the routing between nodes is ordinary Python functions, the iteration cap and call budget are code, and the citation check is an exact string comparison. So the autonomy is in the open-ended parts and the safety is in the deterministic parts around them.`,
          keyPoints: [
            'Autonomous: researcher tool loop and the critic loop decision',
            'Bounded: typed plan, Python routers, caps, budget, citation check',
            'The design idea: model autonomy inside, deterministic guard rails outside',
          ],
          extra: `Autonomy ladder worth knowing: a fixed pipeline, a workflow with routing, and an agent that decides its own steps. Here the researchers sit at the third rung, the critic at the second, everything else at the first.`,
        },
        {
          id: 'idr-pitch-4',
          kind: 'oneword',
          bridge: 'Quick check on the fan-out.',
          interviewer: 'Which LangGraph primitive lets a router create a runtime-determined number of parallel branches, one per subtask?',
          accepted: ['send', 'Send', 'Send API'],
          explanation: 'A conditional edge returns a list of Send objects, one per subtask, so the number of parallel researcher branches is decided at runtime by the planner. Each Send carries its own small private state.',
        },
        {
          id: 'idr-pitch-5',
          kind: 'open',
          bridge: 'Follow-up on that: here is the skeptical version.',
          interviewer: 'Is this really multi-agent, or is it a pipeline of prompts with a loop around it?',
          modelAnswer: `Honestly, it is closer to an orchestrated workflow with a few agentic parts than to free-form agents talking to each other. Only the researchers are real agents, in the sense of a tool loop. The planner, critic and writer are single structured-output model calls.\n\nI call it multi-agent because they are separate roles with separate models and prompts that coordinate through typed shared state, not chat messages. That is a deliberate choice: shared state with reducers is easy to test and to checkpoint. If an interviewer wants a stricter definition, I am happy to say it is a multi-role workflow.`,
          keyPoints: [
            'Concede the definition: only the researchers run an open tool loop',
            'Roles coordinate through typed state, not free-form messages, on purpose',
            'Offering the stricter label yourself reads as confidence, not weakness',
            'Coaching: the resume says multi-agent; do not argue the word, defend the design',
          ],
          extra: `Anthropic-style vocabulary distinguishes workflows (predefined code paths) from agents (the model directs its own process). Offering that distinction shows you know the field. The resume says multi-agent; defend the design, not the word.`,
          pushbacks: [
            { challenge: `So your resume overclaims.`, answer: `I would say it uses the term loosely, and I am happy to say multi-role workflow if you prefer. The substance on the page, parallel researchers, a critic loop, approval and checkpointed runs, is all in the code, and I can walk through each.` },
          ],
        },
      ],
      takeaway: 'Pitch in 40 seconds: question, plan, parallel research, critic, verified citations, checkpointed, and a simulation harness that found real bugs. Concede what the word multi-agent covers before they do.',
    },
    {
      id: 'idr-resume-words',
      title: 'The first resume bullet, word by word',
      level: 'warmup',
      setup: 'The recruiter reads your bullet aloud: durable multi-agent research system, parallel ReAct workers, critic replanning loop, human-in-the-loop approval, checkpointed runs on Postgres or SQLite. Then asks what each phrase means.',
      steps: [
        {
          id: 'idr-resume-words-1',
          kind: 'open',
          interviewer: 'Your bullet says durable. What does durable mean for an agent, concretely?',
          modelAnswer: `It means a run does not live only in process memory. After every superstep, which is one round of nodes executing, LangGraph writes the whole state to a checkpointer keyed by a thread id. If the process dies, a fresh process can invoke the same thread id and continue from the last committed step instead of starting over.\n\nIt also makes the human pause possible, because a paused run is just a checkpoint waiting for input. What it does not mean is exactly-once. A node that died halfway repeats its model calls, so calls are at-least-once.`,
          keyPoints: [
            'State written after every superstep, keyed by thread_id',
            'Fresh process resumes from the last committed step',
            'Same mechanism powers the human approval pause',
            'Say at-least-once yourself: calls inside a failed node can repeat',
          ],
          extra: `Durability in LangGraph comes from the checkpointer plus a stable thread_id. It is not Temporal-style durable execution: there is no deterministic replay of side effects, which is why side effects need idempotency keys.`,
          pushbacks: [
            { challenge: `Temporal gives stronger durability than that. Why call this durable?`, answer: `Agreed, Temporal has stronger crash semantics and more infrastructure. I use durable in the LangGraph sense: state is persisted every superstep and a run resumes from the last committed one. I would pick Temporal if I needed guaranteed exactly-once effects.` },
          ],
          code: { lang: 'python', source: `config = {"configurable": {"thread_id": thread_id}}
graph.invoke(None, config)  # None input: continue from the last checkpoint`, caption: `Illustrative of the recovery path described in the source (a fresh process invokes the same thread_id with None). Not a verbatim line.` },
        },
        {
          id: 'idr-resume-words-2',
          kind: 'mcq',
          bridge: 'Follow-up: pick the claim you would be wrong to make.',
          interviewer: 'Which of these would be wrong to claim about your durable runs?',
          options: [
            { text: 'A crashed run can resume from the last checkpoint on the same thread id.', why: 'True: that is the purpose of the checkpointer and what the 886-crash simulation exercised.' },
            { text: 'Every model call is executed exactly once, even across crashes.', why: 'Correct choice. Checkpoints are written between supersteps, not inside nodes, so a node that dies repeats its calls: at-least-once.' },
            { text: 'A paused approval is stored as a checkpoint and survives a server restart.', why: 'True: the interrupted state is durable, and restart tests exist for SQLite and Postgres.' },
            { text: 'The checkpointer is not the same thing as the job registry that says whether a run is still running.', why: 'True: the checkpoint holds results and state, the registry holds live status, and the status endpoint merges both.' },
          ],
          answerIndex: 1,
        },
        {
          id: 'idr-resume-words-3',
          kind: 'open',
          bridge: 'Follow-up on that: now the next phrase, parallel ReAct workers.',
          interviewer: 'You wrote parallel ReAct workers. What is ReAct, and what is parallel about it?',
          modelAnswer: `ReAct is a loop where the model alternates reasoning with tool calls: it decides to search, reads the result, decides whether to search again, and stops when it can answer. Each of my researchers is one such loop with a single web search tool, and it returns structured findings, each with a claim and a source URL.\n\nParallel means the planner produces three to five subtasks and the graph fans out one researcher per subtask at the same time. They share nothing while running; their findings are merged afterwards by a reducer that concatenates the lists.`,
          keyPoints: [
            'ReAct: reason, act with a tool, observe, repeat until done',
            'One researcher per subtask, each returns claim plus source_url',
            'Fan-out via Send, merge via an add reducer',
          ],
          extra: `ToolStrategy gets structured output through a tool call, which is portable across providers; native JSON mode combined with tools was rejected by some OpenAI-compatible providers (Groq was confirmed in the source). The agent is built lazily with lru_cache so importing the module needs no API key, which is why CI runs with no credentials.`,
          pushbacks: [
            { challenge: `ReAct is old. Why not just use native tool calling?`, answer: `ReAct here is the loop; native tool calling is how the model emits the action. I use tool calling underneath. The label describes the reason-act-observe cycle, not a text-parsing format.` },
          ],
          code: { lang: 'python', source: `# nodes/researcher.py:19
return create_agent(get_model("researcher"), tools=[web_search],
                    response_format=ToolStrategy(_ResearchFindings))`, caption: `Real code from the source (researcher.py:19).` },
        },
        {
          id: 'idr-resume-words-4',
          kind: 'oneword',
          bridge: 'Fine. Identity of a run.',
          interviewer: 'Which config key must be the same on resume so LangGraph finds the right saved state?',
          accepted: ['thread_id', 'thread id', 'threadid', 'thread-id'],
          explanation: 'The checkpointer saves state under a thread id; resuming or reading state with the same thread_id in the config is what finds it. A different thread id starts a new, empty run.',
        },
        {
          id: 'idr-resume-words-5',
          kind: 'open',
          bridge: 'Follow-up on that: the question under the question.',
          interviewer: 'Is it deployed? Did you build it alone? How long did it take, and who uses it?',
          modelAnswer: `It is a project, not a production service. There is a Docker Compose setup with Postgres, Redis, Jaeger, Prometheus and Grafana, and a CI workflow, but I do not have a deployment target or real users, and I will not imply otherwise. Every metric I quote is from an offline simulation and is labelled that way.\n\nWhat I can do is walk through any part of the design and the measurements line by line, including what each number does and does not prove.`,
          keyPoints: [
            'No deployment, users or traffic are claimed anywhere in the source',
            'Compose stack exists: Postgres 16, Redis 7, Jaeger, Prometheus, Grafana',
            'Pivot to what you can defend line by line',
            '[confirm: solo or team, calendar time, and any real deployment; the source is silent, so say only what is true]',
          ],
          pushbacks: [
            { challenge: `So it is a toy project.`, answer: `It is a portfolio-scale project, and I do not claim production use. What I would push back on is toy as in untested: it has 117 tests, a coverage floor, type checking and a simulation harness that found real bugs. I would rather show you that than argue about the label.` },
          ],
        },
      ],
      takeaway: 'Durable means resumable from the last committed step, not exactly-once. Parallel means one researcher per subtask merged by reducers. Claim no deployment or users.',
    },
    {
      id: 'idr-trivia',
      title: 'Trivial definitions, to test you are not bluffing',
      level: 'warmup',
      setup: 'A senior engineer asks the plain vocabulary questions in sequence. Short, exact answers are the point; a wobble on a definition makes everything after it less credible.',
      steps: [
        {
          id: 'idr-trivia-1',
          kind: 'open',
          interviewer: 'In your own words: what is an agent, and how is it different from a chatbot or a plain LLM call?',
          modelAnswer: `A plain LLM call maps text in to text out. An agent wraps the model in a loop where it can call tools, see the results, and decide the next step, so the control flow is partly chosen by the model at runtime.\n\nA chatbot is usually a single call per user turn. My researchers are agents because they choose what to search and when to stop. My planner is not: it is one structured call that returns a plan.`,
          keyPoints: [
            'Agent = model plus tools plus a loop where the model chooses the next step',
            'Plain call or chatbot turn: one text in, one text out',
            'Apply it to your own design honestly: researchers yes, planner no',
          ],
          extra: `A useful contrast: Anthropic's framing separates workflows from agents. A workflow orchestrates model calls through predefined code paths; an agent lets the model direct its own process and tool use. Your researchers are agents inside a workflow.`,
        },
        {
          id: 'idr-trivia-2',
          kind: 'mcq',
          bridge: 'Follow-up: acronym check.',
          interviewer: 'What does ReAct stand for in the agent literature?',
          options: [
            { text: 'Reasoning and Acting, interleaving thoughts with tool calls', why: 'Correct. The ReAct paper interleaves reasoning traces with actions so tool results feed the next reasoning step.' },
            { text: 'Reactive Components, the front-end library', why: 'That is React the UI library, unrelated to the agent pattern despite the similar spelling.' },
            { text: 'Retrieve, Embed, Answer, Cache, Tokenize', why: 'Not a thing; it just resembles a retrieval pipeline.' },
          ],
          answerIndex: 0,
        },
        {
          id: 'idr-trivia-3',
          kind: 'open',
          bridge: 'Follow-up on that: what is a state machine and why does it help?',
          interviewer: 'LangGraph is described as a state machine. What does that mean and why does it matter for an agent?',
          modelAnswer: `A state machine is a fixed set of nodes, a shared state object, and rules for which node runs next given the state. In LangGraph each node reads the state and returns updates, and edges, some conditional, decide the next node.\n\nIt matters because the flow is explicit and inspectable: I can unit test a router as a pure function on a dictionary, checkpoint the state between steps, and put a cap on loops. A free-form agent loop hides all of that inside the model's decisions.`,
          keyPoints: [
            'Nodes, shared state, conditional edges',
            'Routers are pure functions: testable with dictionaries',
            'Explicit flow enables checkpointing and loop caps',
          ],
          extra: `LangGraph supersteps are Pregel-style: nodes that are ready run, their updates are applied together, then the next set is scheduled. That is why checkpoints exist per superstep.`,
          pushbacks: [
            { challenge: `A state machine is just a flowchart. What is new here?`, answer: `The difference is the shared, typed state with reducers, and that the runtime persists it between steps. A flowchart has no persistence, pause or parallel merge semantics. Those are what make the graph useful, not the boxes and arrows.` },
          ],
        },
        {
          id: 'idr-trivia-4',
          kind: 'code-fill',
          bridge: 'Fill in the state key that holds the merged findings.',
          interviewer: 'Complete the state definition so that parallel researchers append to the findings list instead of overwriting each other.',
          lang: 'python',
          template: `from operator import ___\nfrom typing import Annotated, TypedDict\n\nclass ResearchState(TypedDict, total=False):\n    findings: ___[list[Finding], add]`,
          blanks: [['add'], ['Annotated']],
          explanation: 'Annotating the key with a reducer function tells LangGraph how to merge several updates in one superstep. operator.add concatenates lists and sums integers, which is why findings and llm_calls both use it.',
        },
        {
          id: 'idr-trivia-5',
          kind: 'open',
          bridge: 'Follow-up on that: the trap.',
          interviewer: 'What is a superstep, and is a checkpoint written in the middle of a node?',
          modelAnswer: `A superstep is one round of the graph: all the nodes that are ready run, possibly in parallel, and their updates are applied together through the reducers. LangGraph writes a checkpoint at the boundary between supersteps.\n\nSo no, nothing is saved in the middle of a node. If a node dies after three of its four model calls, none of those three are saved, and a resumed run repeats all four. That is why I say calls are at-least-once, and why anything with side effects would need an idempotency key.`,
          keyPoints: [
            'Superstep: one round of ready nodes, updates applied together',
            'Checkpoint at superstep boundaries only',
            'Consequence: at-least-once calls inside a failed node',
            'Side effects need idempotency keys',
          ],
          pushbacks: [
            { challenge: `If checkpoints do not stop repeats, what is the point of them?`, answer: `They bound the repeat. Without them a crash restarts the whole run; with them only the failed node and unfinished siblings repeat. In my simulation that was about 33% of a full run's calls on average, so about 67% saved, simulated.` },
          ],
          code: { lang: 'python', source: `# state.py:20
class ResearchState(TypedDict, total=False):
    query: str
    subtasks: list[str]
    findings: Annotated[list[Finding], add]   # reducer: ACCUMULATE
    llm_calls: Annotated[int, add]            # budget accounting (summed across fan-out)
    iterations: int`, caption: `Real state schema from the source (state.py:20), trimmed.` },
        },
      ],
      takeaway: 'Agent means a model-chosen loop with tools; a state machine gives explicit, testable flow; checkpoints sit between supersteps, never inside a node.',
    },
    {
      id: 'idr-workers',
      title: 'Parallel workers: Send, reducers and a failing branch',
      level: 'core',
      setup: 'A senior engineer wants the mechanism of the fan-out: how the branches are created, how their results merge, and what happens when one of them breaks.',
      steps: [
        {
          id: 'idr-workers-1',
          kind: 'open',
          interviewer: 'How do your parallel research workers actually work in LangGraph?',
          modelAnswer: `The planner returns three to five subtasks into state. A conditional edge called route_to_researchers returns one Send object per subtask, each pointing at the researcher node with a small private state: just that subtask and an empty findings list.\n\nLangGraph runs those invocations in parallel. Each researcher is a ReAct agent with a web search tool and returns structured findings with a claim, a source URL and a title, plus how many model calls it made. Those updates are merged by reducers when the superstep ends, and then the critic sees all the findings together.`,
          keyPoints: [
            'Planner writes subtasks; conditional edge returns a list of Send',
            'Each branch has private state of one subtask',
            'Findings carry claim plus source_url plus title',
            'Merge happens at the superstep boundary through reducers',
          ],
          extra: `Each Send gives the branch a private input, so branches never see each other's subtask. Parallelism is across the planner's subtasks, bounded by 3-5 by the planner's schema; the thread pool bounds runs, not branches.`,
          code: { lang: 'python', source: `# graph.py:20
def route_to_researchers(state) -> list[Send]:
    return [Send("researcher", {"subtasks": [task], "findings": []})
            for task in state["subtasks"]]`, caption: `Real code from the source (graph.py:20).` },
        },
        {
          id: 'idr-workers-2',
          kind: 'code-fill',
          bridge: 'Follow-up: show me the router.',
          interviewer: 'Fill in the blanks of the routing function that creates the branches.',
          lang: 'python',
          template: `def route_to_researchers(state) -> list[___]:\n    return [Send("researcher", {"subtasks": [task], "findings": []})\n            for task in state["___"]]`,
          blanks: [['Send'], ['subtasks']],
          explanation: 'The router returns a list of Send objects, one per planned subtask, so the branch count is decided at runtime. Each Send names the target node and the private input for that branch.',
        },
        {
          id: 'idr-workers-3',
          kind: 'open',
          bridge: 'Follow-up on that: why do you need the reducer?',
          interviewer: 'Two researchers finish in the same superstep and both return findings. What happens, and what if there were no reducer?',
          modelAnswer: `With the add reducer, the two lists are concatenated and the two call counts are summed, so the critic sees both researchers' evidence. That is why findings and llm_calls are annotated with operator.add.\n\nWithout a reducer, two parallel writes to the same key in one step have no defined merge. As far as I know current LangGraph raises an invalid update error rather than silently picking one, and the old mental model is that one writer would win and the other branch's work would vanish. Either way it is a bug, and the reducer is what makes the fan-out correct.`,
          keyPoints: [
            'add concatenates lists and sums ints: findings and llm_calls',
            'No reducer means no defined merge for parallel writes to one key',
            'Coaching: LangGraph docs say to use a reducer when workers write the same key; state the error behaviour as as-far-as-I-know',
            '[confirm: run the two-researcher toy on your pinned LangGraph version and quote what it does]',
          ],
          extra: `The docs for Send and fan-out say to use a reducer when parallel workers write the same key. Verify exact error behaviour on your pinned version by running a two-branch toy graph without the Annotated reducer.`,
          pushbacks: [
            { challenge: `Parallel merges are non-deterministic in order. Doesn't that make your runs flaky?`, answer: `The order of findings can differ between runs, so I treat them as a set and do not rely on position. The critic and writer read all of them. The only place order could matter is deduplication, which I propose to key by URL, not index.` },
          ],
        },
        {
          id: 'idr-workers-4',
          kind: 'mcq',
          bridge: 'Follow-up on that: the failure case.',
          interviewer: 'One of five researchers keeps failing with a transient error even after its retries. What does your system do today?',
          options: [
            { text: 'It drops that branch and continues with four, noting the gap for the critic.', why: 'That is the improvement, not the current behaviour; there is no partial-success mode today.' },
            { text: 'The node exhausts its retry policy and the run ends in an error state.', why: 'Correct. There is no per-branch failure isolation: one researcher failing after retries fails the run, and the checkpoint lets you resume it later.' },
            { text: 'LangGraph silently replaces the missing findings with an empty list.', why: 'No, it does not paper over a failed task, and doing so would hide the failure from the critic.' },
          ],
          answerIndex: 1,
        },
        {
          id: 'idr-workers-5',
          kind: 'open',
          bridge: 'Follow-up on that: how would you fix it?',
          interviewer: 'That seems fragile. How would you make the fan-out tolerant of a bad branch, and what else would you add to the merge?',
          modelAnswer: `I would catch failure inside the researcher node after retries are spent and return a finding record that says this subtask failed, instead of raising. Then the critic sees an explicit gap and can replan that subtask or the writer can say the topic is thin. The trade-off is that I need to decide how much failure is acceptable before the run is declared failed.\n\nFor the merge itself, ordering across branches is not guaranteed, so I treat findings as a set, and I would deduplicate by URL so two researchers citing the same page do not inflate the evidence.`,
          keyPoints: [
            'Catch after retries, return a failed-subtask record instead of raising',
            'The critic or writer sees the gap explicitly',
            'Define a failure threshold for the whole run',
            'No ordering guarantee across branches; dedup by URL is a proposed improvement',
          ],
          pushbacks: [
            { challenge: `Silently continuing with four of five researchers returns a worse report without telling the user. Is that acceptable?`, answer: `Only if it is visible. I would record the failed subtask in state, let the critic or writer say the topic is thin, and surface it in guardrail_flags or a warnings field. Hiding it would be worse than failing.` },
          ],
        },
      ],
      takeaway: 'Send makes the branches, reducers make the merge correct, and today one exhausted branch fails the run: say that first and name the fix.',
    },
    {
      id: 'idr-critic',
      title: 'The critic replanning loop',
      level: 'core',
      setup: 'A staff engineer is sceptical of reflection loops: they cost money, an LLM judging LLM output can approve itself, and loops need brakes.',
      steps: [
        {
          id: 'idr-critic-1',
          kind: 'open',
          interviewer: 'Explain the critic replanning loop.',
          modelAnswer: `After the researchers finish, the critic reads all the findings and returns a structured assessment: is the evidence sufficient, and if not, what is missing. A router then decides. If it is sufficient, we go to the synthesizer. If not, and we are still under the limits, the missing gaps go back to the planner, which produces new subtasks that target them, and the researchers run again.\n\nFindings accumulate across passes through the reducer, so the writer sees everything from every pass.`,
          keyPoints: [
            'Critic returns Assessment: sufficient plus a list of what is missing',
            'Router: stop, or back to planner with the gaps',
            'Findings accumulate across passes',
          ],
          extra: `Plan-and-execute with reflection: the planner decomposes, researchers execute, the critic reflects. Reflection loops can add cost without adding quality, which is why the caps exist.`,
          code: { lang: 'python', source: `# nodes/critic.py (shape): structured judgement of sufficiency
class Assessment(BaseModel):
    sufficient: bool
    missing: list[str]`, caption: `Illustrative shape of the Assessment the source describes (Assessment(sufficient, missing)); not verbatim code.` },
        },
        {
          id: 'idr-critic-2',
          kind: 'open',
          bridge: 'Follow-up: when does the loop stop?',
          interviewer: 'What stops the loop? Give me every condition and the defaults.',
          modelAnswer: `Three independent brakes, and any one of them stops it. The critic says sufficient. Or the iteration count reaches the cap, which defaults to two passes. Or the budget guard decides another pass would bust the call budget, which defaults to 36 model calls per run.\n\nI wanted them independent because each fails differently: the critic can be too lenient, the iteration cap does not know about cost, and the budget does not know about quality.`,
          keyPoints: [
            'Sufficient, iteration cap (default 2), or budget would be busted (default 36 calls)',
            'Independent on purpose because each brake covers the others failure mode',
            '[confirm: the defaults in config.py on the branch you present]',
          ],
          pushbacks: [
            { challenge: `Two iterations sounds arbitrary. Why two?`, answer: `It is a default I picked as a cost brake, not a measured optimum. The right number comes from the ablation I described: if a second pass improves coverage materially on a decent eval set, keep it; otherwise cut it. I have not run that on a live model yet.` },
          ],
        },
        {
          id: 'idr-critic-3',
          kind: 'mcq',
          bridge: 'Follow-up on that: what goes wrong with a bad critic?',
          interviewer: 'Suppose the critic is far too lenient and always says sufficient. What is the visible symptom?',
          options: [
            { text: 'Runs get more expensive because they keep replanning.', why: 'That is the too-strict failure mode, where the loop runs until the caps stop it.' },
            { text: 'Reports ship thin and cheap: one pass, few findings, and nothing in the logs looks wrong.', why: 'Correct. A lenient critic is silent: low cost, fast runs, weak coverage. You only see it in evaluation of report quality.' },
            { text: 'The citation gate starts rejecting reports.', why: 'The citation gate checks that URLs came from the researchers; it is unrelated to how sufficient the evidence is.' },
          ],
          answerIndex: 1,
        },
        {
          id: 'idr-critic-4',
          kind: 'open',
          bridge: 'Follow-up on that: the skeptical probe.',
          interviewer: 'Why would an LLM be any good at judging whether research is sufficient? Is that not just the model approving its own homework?',
          modelAnswer: `It is a real risk. The critic is a different call with a different prompt and a structured output, and I can give it a different model from the writer, but a same-family judge still tends to prefer its own style. So I do not treat its judgement as ground truth.\n\nThat is exactly why it is not the only brake. The caps are deterministic. And the citation check does not use a model at all. For the critic itself, the honest position is that its quality is something to evaluate, not assume, and I have not measured it against a live model yet.`,
          keyPoints: [
            'Admit self-preference bias in same-family judges',
            'Deterministic caps backstop it; the citation gate uses no model',
            'Critic quality is unmeasured on live models: pending key',
          ],
          pushbacks: [
            { challenge: `So the loop might be pointless?`, answer: `It might be, for some queries, and I would want the ablation to tell me. What I can say now is that its cost is bounded by three deterministic brakes, so the downside is capped even if the upside is unproven.` },
          ],
        },
        {
          id: 'idr-critic-5',
          kind: 'open',
          bridge: 'Follow-up on that: how would you know it works?',
          interviewer: 'How would you actually measure whether the critic loop is worth its cost?',
          modelAnswer: `An ablation on a decent eval set: run the same questions with the loop off, capped at one pass, and with the loop on, and compare faithfulness, coverage and calls per report. If the second pass does not improve coverage enough to justify its calls and latency, the loop is not earning its place.\n\nI would also label a sample of critic decisions by hand and check how often it said sufficient when a human found a gap. My current eval set has eight cases, which is too few for tight claims, so I would first grow it to twenty-five to fifty with a held-out portion.`,
          keyPoints: [
            'Ablation: no loop vs one pass vs loop, on the same questions',
            'Compare faithfulness, coverage, calls and latency',
            'Hand-label critic decisions against human judgement',
            'Eval set is 8 cases today: too few; grow to 25-50 plus held-out',
          ],
        },
      ],
      takeaway: 'Critic plus iteration cap plus budget guard are three independent brakes; the critic is a judgement to evaluate with an ablation, not a source of truth.',
    },
    {
      id: 'idr-hitl',
      title: 'Human-in-the-loop approval and interrupt()',
      level: 'core',
      setup: 'The interviewer has used LangGraph before and knows the usual interrupt pitfalls. They want to hear that you do too.',
      steps: [
        {
          id: 'idr-hitl-1',
          kind: 'open',
          interviewer: 'How does the human-in-the-loop approval work in your system?',
          modelAnswer: `After the planner produces subtasks, the approval node can call interrupt with a payload showing the query and the proposed subtasks. That pauses the graph, saves the state to the checkpointer, and the run returns with status interrupted and the plan in the response.\n\nThe client then posts to a resume endpoint with an action: approve, edit the subtasks, reject with feedback so it goes back to the planner, or abort. The server resumes with a Command carrying that decision, and the interrupt call returns it. It only fires on the first plan, so the critic's replans do not nag the human.`,
          keyPoints: [
            'interrupt(payload) pauses and checkpoints; run status becomes interrupted',
            'POST resume with approve, edit, reject plus feedback, or abort',
            'Resumed through Command(resume=...)',
            'Only on the first pass: iterations equals 0',
          ],
          extra: `interrupt needs a checkpointer and the same thread_id on resume. In API terms the paused run returns status interrupted with the proposed plan; POST /research/{id}/resume with an action re-invokes with a Command.`,
          code: { lang: 'python', source: `# nodes/approval.py:47
decision = interrupt({"type": "plan_approval", "query": ..., "proposed_subtasks": ...})
action = (decision or {}).get("action", "approve")`, caption: `Real code from the source (approval.py:47), payload trimmed.` },
        },
        {
          id: 'idr-hitl-2',
          kind: 'open',
          bridge: 'Follow-up: what exactly happens at resume?',
          interviewer: 'When you resume, does execution continue from the line after interrupt()?',
          modelAnswer: `No, and that is the main gotcha. On resume LangGraph restarts the whole node from the top, and this time interrupt returns the decision value instead of pausing. The docs say it plainly: any code before the interrupt runs again.\n\nSo anything before that call has to be idempotent. In my approval node there is nothing before it, so it is safe, but if I had sent a notification before the interrupt, the reviewer would get it twice.`,
          keyPoints: [
            'Node restarts from the beginning on resume; interrupt returns the resume value',
            'Verified against the LangGraph interrupts docs',
            'Anything before interrupt() must be idempotent',
            'Needs a checkpointer and the same thread_id',
          ],
          pushbacks: [
            { challenge: `Just deduplicate the side effect. Why does restarting from the top matter?`, answer: `Deduplication is a fine fix, and I mention an idempotency key as one. The reason it matters is that people forget the restart semantics and write notification code before the call. Splitting it into its own node removes the hazard entirely.` },
          ],
        },
        {
          id: 'idr-hitl-3',
          kind: 'oneword',
          bridge: 'Quick fire on the resume mechanics.',
          interviewer: 'Which LangGraph class do you pass to invoke to supply the human decision on resume?',
          accepted: ['command', 'Command', 'Command(resume=...)'],
          explanation: 'Resuming uses invoke with a Command(resume=value). The value becomes the return value of the interrupt call, and you must reuse the same thread_id that was used when the run paused.',
        },
        {
          id: 'idr-hitl-4',
          kind: 'open',
          bridge: 'Follow-up on that: restart safety.',
          interviewer: 'The server restarts while a plan is waiting for approval. What happens?',
          modelAnswer: `The pause is a checkpoint, so it is durable. The registry that tracks live status is in memory by default, so it may have forgotten the run, but the status endpoint infers the state from the checkpoint: a thread whose checkpoint has pending nodes is reported as interrupted. The client can then post the resume and it works.\n\nI have restart tests for the SQLite and Postgres checkpointers. The caveat is that this depends on the checkpointer being durable, so an in-memory saver would lose it.`,
          keyPoints: [
            'The pause is a durable checkpoint',
            'Registry may be empty after restart; status is inferred from the checkpoint',
            'Restart tests exist for SQLite and Postgres',
            'In-memory saver would lose it',
          ],
        },
        {
          id: 'idr-hitl-5',
          kind: 'open',
          bridge: 'Follow-up on that: design choice.',
          interviewer: 'Why gate the plan and not the final report? And why only the first plan?',
          modelAnswer: `The plan is where cost is committed. Approving it before the fan-out stops me spending a dozen model calls and searches on a misunderstanding. A human reading a final report can catch errors, but they have already been paid for.\n\nOnly the first plan because re-approving each replan makes the human the bottleneck for a decision they already made. The critic's gaps are in service of the plan they approved. If the product needed it, I would make it a setting, and for writes to external systems I would add approval at the write, not the plan.`,
          keyPoints: [
            'Gate before the expensive fan-out: spend follows approval',
            'Replans are within the approved intent',
            'Make it configurable; approval belongs at any side-effecting write',
          ],
          pushbacks: [
            { challenge: `A human approving a plan they cannot evaluate is theatre.`, answer: `That is a fair criticism. The gate is only useful if the payload is clear: the query and the proposed subtasks, with edit and reject-with-feedback actions. If the reviewer could not judge it, I would drop the gate and use budget limits instead.` },
          ],
        },
      ],
      takeaway: 'interrupt pauses and checkpoints; resume restarts the node from the top with the decision, so code before it must be idempotent.',
    },
    {
      id: 'idr-checkpoints',
      title: 'Checkpoints on Postgres or SQLite',
      level: 'core',
      setup: 'The bullet says "Postgres or SQLite". An infrastructure-minded interviewer wants to know why both, what is stored, and what the or really means.',
      steps: [
        {
          id: 'idr-checkpoints-1',
          kind: 'open',
          interviewer: 'Why Postgres or SQLite for checkpoints? Why would you support both?',
          modelAnswer: `SQLite is zero setup, so it is the default for development and tests. In my service it is thread-safe inside one process, through a lock and check_same_thread false, but it is not safe across processes and has a single writer.\n\nPostgres is the production choice: several replicas, real concurrency, backups. The swap is configuration, not code. One function, checkpoint_saver, reads an environment variable and returns the right saver, and CI runs the persistence tests against a real Postgres service container.`,
          keyPoints: [
            'SQLite: default, dev and tests, one process only',
            'Postgres: multiple replicas, production',
            'Swap through one function and one env var, CHECKPOINT_BACKEND',
            'CI runs persistence tests against live Postgres',
          ],
          extra: `SQLite gives one writer and is safe in one process; the source describes check_same_thread=False with a lock. Postgres is the multi-replica path. The saver is chosen by CHECKPOINT_BACKEND through checkpoint_saver().`,
          pushbacks: [
            { challenge: `Why not store state in Redis, or use a workflow engine?`, answer: `Redis is not a durable source of truth here, so I use it for status with a 24-hour expiry. A workflow engine like Temporal would give stronger guarantees with more infrastructure; I picked the checkpointer because LangGraph provides it natively and the project is single-service.` },
          ],
        },
        {
          id: 'idr-checkpoints-2',
          kind: 'mcq',
          bridge: 'Follow-up: what is in there?',
          interviewer: 'What do you get from the checkpointer, and what does it not tell you?',
          options: [
            { text: 'State after every superstep, so results and resume, but not whether the run is currently executing.', why: 'Correct. The checkpoint cannot say whether a run is live or crashed; the separate job registry answers that, and the status endpoint merges both.' },
            { text: 'A live running flag for each run.', why: 'No. That is the registry, in memory or Redis, not the checkpointer.' },
            { text: 'Every token the model generated.', why: 'No. It stores the graph state after each step, not token streams.' },
          ],
          answerIndex: 0,
        },
        {
          id: 'idr-checkpoints-3',
          kind: 'open',
          bridge: 'Follow-up on that: cost.',
          interviewer: 'Checkpointing after every step sounds expensive. What does it cost you?',
          modelAnswer: `Write amplification: every superstep serializes the state and writes it, and my state includes findings and eventually the report. For a research run that is tens of seconds of model latency, so a few database writes per step are small by comparison.\n\nIt gets worse if state grows, so I keep the state lean and do not stash large raw search payloads in it. I have not measured checkpoint write time against the model latency, so I would call it a design expectation rather than a number.`,
          keyPoints: [
            'Serialization plus a write per superstep',
            'Small relative to model latency, but state size matters',
            'Honest: checkpoint overhead was not separately measured',
          ],
          pushbacks: [
            { challenge: `Then you do not actually know it is cheap.`, answer: `Correct, I have not measured it separately. My expectation is that writes are small against tens of seconds of model latency, but I would add a metric for checkpoint write duration before claiming it.` },
          ],
        },
        {
          id: 'idr-checkpoints-4',
          kind: 'oneword',
          bridge: 'Quick one.',
          interviewer: 'What does the job registry use in a multi-replica deployment so that run status is shared, keyed off REDIS_URL?',
          accepted: ['redis'],
          explanation: 'The registry defaults to in-memory and switches to Redis when REDIS_URL is set; entries expire after 24 hours. The rate limiter keys off the same variable.',
        },
        {
          id: 'idr-checkpoints-5',
          kind: 'open',
          bridge: 'Follow-up on that: so is it ready for several replicas?',
          interviewer: 'So can I run three replicas of this behind a load balancer today?',
          modelAnswer: `Not completely, and I would say which part is missing. With Postgres for the checkpointer and Redis for the registry and rate limiter, state and status are shared. But the per-key concurrency tracker is in-process, so each replica enforces its own limit and the effective cap is multiplied. Its docstring says so, and I would move it to Redis.\n\nI would also put a queue between the API and the workers instead of a thread pool in each replica, because a run holds a worker for its whole duration. I have not deployed multiple replicas, so this is a design position, not an experience.`,
          keyPoints: [
            'Shared already: Postgres checkpointer, Redis registry and limiter',
            'In-process ConcurrencyTracker is wrong across replicas',
            'Queue plus separate workers is the next step',
            'Not deployed with replicas: say so',
          ],
          pushbacks: [
            { challenge: `So the Postgres and Redis switches are untested claims.`, answer: `The persistence tests run against a live Postgres service in CI, and the Redis paths are covered the same way, which is part of why the uncovered percentage is mostly those paths locally. What I have not done is run several replicas behind a load balancer.` },
          ],
        },
      ],
      takeaway: 'Checkpoint holds state, registry holds live status; SQLite is single-process, Postgres plus Redis is the multi-replica path, minus the in-process concurrency tracker.',
    },
    {
      id: 'idr-tests-ci',
      title: '117 tests at 92%, mypy and Docker CI gates',
      level: 'core',
      setup: 'A sceptical engineer is checking whether the engineering-quality claims on the resume are real. This chain contains one place where the resume reads stronger than the source.',
      steps: [
        {
          id: 'idr-tests-ci-1',
          kind: 'open',
          interviewer: 'You list 117 tests at 92% coverage with mypy and Docker CI gates. Walk me through what that means.',
          modelAnswer: `The offline suite has 117 tests and measures 92% line coverage on the research agent package. Before that work it was 83 tests at 86% with no type checking. mypy now runs clean, ruff runs for lint, and the coverage floor in CI is 90, so a drop below that fails the build.\n\nThe tests that matter most are for the logic that went wrong: routers as pure functions, the guardrails, the retry classifier, the checkpointer restart paths, and the simulation scenarios. The remaining 8% is mostly Postgres and Redis code paths that CI exercises with live service containers, not the default local run.`,
          keyPoints: [
            '117 tests, 92% coverage; was 83 tests and 86%, no mypy',
            'Floor is 90 in CI; mypy clean; ruff for lint',
            'The uncovered remainder is mostly Postgres and Redis paths',
            'The offline suite excludes the live eval tests, which need a key',
          ],
          extra: `Source table: coverage 86% to 92%, tests 83 to 117, types none to mypy clean, CI floor 90. Misses are Postgres and Redis paths that CI covers with live services, not the default local run.`,
          pushbacks: [
            { challenge: `Coverage numbers are vanity. Tell me one test that actually caught something.`, answer: `The adversarial budget soak caught the cap overshoot, and the citation scenario caught the 0.8 threshold. Those are scenario tests, not line-coverage tests, and they mattered more than the percentage.` },
          ],
        },
        {
          id: 'idr-tests-ci-2',
          kind: 'mcq',
          bridge: 'Follow-up: what does the number prove?',
          interviewer: 'What does 92% line coverage actually tell me?',
          options: [
            { text: 'That 92% of lines executed at least once during the test run.', why: 'Correct. Coverage shows execution, not that assertions would catch a wrong behaviour on those lines.' },
            { text: 'That 92% of behaviours are verified correct.', why: 'No. A line can run without any assertion checking its result, so coverage overstates verification.' },
            { text: 'That the agent gives correct answers 92% of the time.', why: 'No relation. Answer quality needs evals, which are pending a live key.' },
          ],
          answerIndex: 0,
        },
        {
          id: 'idr-tests-ci-3',
          kind: 'open',
          bridge: 'Follow-up on that: the Docker CI gate.',
          interviewer: 'You say Docker CI gates. Has that pipeline actually run on GitHub, and what does the gate check?',
          modelAnswer: `The workflow defines a Docker image build job, a benchmark smoke job and the coverage floor, alongside lint, mypy and the offline tests. I need to be precise here: when I wrote up the project, those newer jobs had not yet run on GitHub, so what I can say with certainty is that the gates are defined and that the lint, type and test gates ran locally.\n\nSo I describe them as gates in the workflow, not as a track record of green builds.`,
          keyPoints: [
            'Source says the new CI jobs (Docker build, benchmark smoke, coverage floor) had not run on GitHub yet',
            'Resume says Docker CI gates: defensible as defined, not as proven green history',
            '[confirm: whether the workflow has since run green on GitHub; if yes, say so and link the run]',
            'Do not say CI has been passing unless it has',
          ],
          pushbacks: [
            { challenge: `So the resume overstates it.`, answer: `The bullet says Docker CI gates, which the workflow defines. If you ask whether they have a history of green runs on GitHub, the honest answer is what I told you. I would rather be precise than let you find out.` },
          ],
        },
        {
          id: 'idr-tests-ci-4',
          kind: 'code-fill',
          bridge: 'Follow-up on that: the command.',
          interviewer: 'Fill in the offline test command that fails the build under 90% coverage and skips live evals.',
          lang: 'bash',
          template: `uv run pytest -m "not ___" --cov=research_agent --cov-___-under=90`,
          blanks: [['eval'], ['fail']],
          explanation: 'Live evals are marked eval and need an API key, so the offline run deselects them. The coverage floor uses pytest-cov fail-under, which makes the run exit non-zero below 90.',
        },
        {
          id: 'idr-tests-ci-5',
          kind: 'open',
          bridge: 'Follow-up on that: how do you test something non-deterministic?',
          interviewer: 'The agent calls an LLM. How do you write 117 deterministic tests for it?',
          modelAnswer: `By separating what is non-deterministic from what is not. The routing, reducers, guardrails, retry classifier, budget guard and API are deterministic, so they get ordinary unit and integration tests. For the graph as a whole I patch only the network layer: fake structured-output models and a fake search backend, with injectable faults. The real graph, checkpointer and executor run against that.\n\nWhat I cannot test deterministically is answer quality, so that goes to the LLM-judge eval suite, run separately and gated in CI on a smaller case count because of cost.`,
          keyPoints: [
            'Deterministic parts: routers, reducers, guards, retry, budget, API',
            'Fakes only at the network layer; everything else is real code',
            'Quality goes to a separate eval suite, not the unit tests',
          ],
          extra: `The patched layer is get_model(role).with_structured_output(schema) and the ReAct sub-agent stub plus a fake Tavily. Everything else is the real code.`,
        },
      ],
      takeaway: 'Say 117 tests, 92% line coverage, floor 90, mypy clean; and be exact that the Docker and coverage CI jobs were defined but not yet run on GitHub at the source date.',
    },
    {
      id: 'idr-num-success',
      title: '16.2% to 97.7%: exactly how that number is computed',
      level: 'deep',
      setup: 'A sceptical staff engineer picks your headline reliability number and takes it apart: the denominator, the model of failure, the arithmetic, and what it cannot show.',
      steps: [
        {
          id: 'idr-num-success-1',
          kind: 'open',
          interviewer: 'Your resume says run success went from 16.2% to 97.7% under 10% injected provider failures. Explain exactly what was measured.',
          modelAnswer: `This is from my offline simulation harness, so it is simulated, not live. The graph, the retry policy, the guardrails, the checkpointer and the API are the real code; the model and search calls are fakes that sleep and return schema-valid objects.\n\nThe harness injects a transient rate-limit style error on 10% of calls. A run counts as successful if it completes without ending in an error. Before the change there was no selective retry, so any single failed call killed the run, and 16.2% finished. After adding a node-level retry policy that retries only transient errors, 97.7% finished. The same sweep at 5% and 30% gave 39.9 to 99.6 and 0.2 to 37.9.`,
          keyPoints: [
            'Say simulated in the first sentence; real graph, fake model and search',
            'Success = run completes without an error status',
            'Before: no selective retry; after: node-level RetryPolicy on transient errors only',
            'Same sweep: 5%: 39.9 to 99.6; 10%: 16.2 to 97.7; 30%: 0.2 to 37.9',
            '[confirm: run count behind each point in the sweep; the suite default is 1,000 runs]',
          ],
          extra: `Reproduce with: uv run python scripts/metrics_suite.py --runs 1000 --out docs/metrics.json. The reliability table lists 5, 10 and 30 percent call failure. Failures are injected as transient 429-style errors at the call level.`,
          pushbacks: [
            { challenge: `A simulation where you set the failure rate and then show your retries handle it is circular.`, answer: `It is partly circular, which is why I do not use it as evidence about providers. What it does show is that the real retry classifier, graph and checkpointer behave as designed under a defined fault model, and the 30% case, where it only reaches 37.9%, shows it finds limits instead of flattering me.` },
          ],
          code: { lang: 'bash', source: `uv run python scripts/metrics_suite.py --runs 1000 --out docs/metrics.json`, caption: `Command from the source (Part 6). Reproduces the simulated metrics table; docs/METRICS.md has the full table.` },
        },
        {
          id: 'idr-num-success-2',
          kind: 'mcq',
          bridge: 'Follow-up: do the arithmetic.',
          interviewer: 'Assume a run makes about 20 model and tool calls and each fails independently with probability 0.1, with no retries. What is the expected success rate?',
          options: [
            { text: 'About 90%', why: 'That is the per-call success. A run needs all 20 calls to succeed, so the probabilities multiply.' },
            { text: 'About 12%, since 0.9 to the 20th is roughly 0.12', why: 'Correct. Failures compound over run length: a 10% call failure rate becomes roughly an 88% run failure rate.' },
            { text: 'About 50%', why: 'No basis. It would take a per-call failure rate of about 3.4% to get 50% at 20 calls.' },
            { text: 'About 2%', why: 'That would need a per-call failure rate near 18% at 20 calls.' },
          ],
          answerIndex: 1,
        },
        {
          id: 'idr-num-success-3',
          kind: 'open',
          bridge: 'Follow-up on that: but your number is 16.2, not 12.',
          interviewer: 'Your measured baseline is 16.2%, not 12%. Which is it, and why does it differ?',
          modelAnswer: `The 20 calls is an approximation. If I solve the measured baselines backwards, 0.9 to the n equals 0.162 gives n of about 17, and 0.95 to the 17 or 18 gives about 40%, which matches the 39.9% at 5%. So the exposed call count looks closer to 17 or 18 than 20.\n\nI quote about 20 as a round figure from my notes, but when someone checks the maths I would rather say that the data fit roughly 17 calls. It does not change the argument: failures compound across the length of a run.`,
          keyPoints: [
            '0.9^17 is about 16.7% and 0.95^18 is about 39.7%: matches 16.2% and 39.9% better than n=20',
            'Correction to the source: the call count that fits the data is about 17-18, not 20',
            'Own the discrepancy; the compounding argument is unchanged',
            '[confirm: the actual mean calls per run from the harness output]',
          ],
          pushbacks: [
            { challenge: `So your source is wrong about 20 calls?`, answer: `It is rounded. Working backwards from the baselines gives about 17 calls. I would check the harness for the mean calls per run and quote that, rather than defend a round number.` },
          ],
          code: { lang: 'python', source: `import math
for fail, observed in ((0.05, 0.399), (0.10, 0.162), (0.30, 0.002)):
    n = math.log(observed) / math.log(1 - fail)
    print(f"call fail {fail:.0%}: implied calls per run = {n:.1f}")`, caption: `Illustrative back-solving of the effective call count from the source's baseline success rates (0.399, 0.162, 0.002). Output is roughly 18, 17 and 12, so the 30% point is too coarse to use.` },
        },
        {
          id: 'idr-num-success-4',
          kind: 'oneword',
          bridge: 'Follow-up on that: the assumption.',
          interviewer: 'The 0.9 to the 20th model assumes each call fails ___ of the others. Fill in the word.',
          accepted: ['independently', 'independent', 'independence'],
          explanation: 'The calculation assumes each call fails independently with the same probability. Real provider failures are correlated: outages and rate-limit windows hit many calls at once, so the simulation is a clean model, not a forecast.',
        },
        {
          id: 'idr-num-success-5',
          kind: 'open',
          bridge: 'Follow-up on that: so what does it not prove?',
          interviewer: 'At 30% failure you only reach 37.9%. What does that tell you, and what does the 97.7% not prove?',
          modelAnswer: `It tells me retries are not capacity. At 30% the retry budget of three attempts is mostly used up, and a 62% loss remains. If a provider is that unhealthy, the answer is a fallback provider or backing off for real, not more retries.\n\nThe 97.7% does not prove anything about a real provider. Real failures are correlated, so a ten-minute outage would defeat three quick retries. It also says nothing about answer quality, cost or latency under real conditions. What it shows is that the system's failure handling works as designed under independent transient faults.`,
          keyPoints: [
            'Retries are not capacity: 37.9% at 30% faults',
            'Independence is generous; real outages are correlated',
            'Per-node retries rerun the whole node, so the effective failure per node is higher than per call (my inference; confirm in the harness)',
            'Says nothing about quality, cost or real latency',
          ],
          pushbacks: [
            { challenge: `97.7% is nowhere near 100. Why should I accept 2.3% failures?`, answer: `Because three attempts per node with independent 10% failures still leave a small residue, and in a real system the fallback is a second provider or surfacing a clear error. I would not claim more than that, and I would not tune toward 100% in a simulation.` },
          ],
        },
      ],
      takeaway: 'Simulated, real graph with fake calls, 10% transient faults, success means no error status; baseline fits about 17 calls not 20; retries are not capacity and the model assumes independence.',
    },
    {
      id: 'idr-num-crash',
      title: '886 of 886 crashes resumed, saving about 67%',
      level: 'deep',
      setup: 'Another number from the resume. The interviewer is looking for whether you know what "resumed" and "saving" mean, and how much the test proves.',
      steps: [
        {
          id: 'idr-num-crash-1',
          kind: 'open',
          interviewer: 'Explain 886 of 886 injected crashes resumed, saving about 67% of LLM calls.',
          modelAnswer: `This is simulated: 1,000 seeded runs on the offline harness, with a crash injected during a run. In the runs where the crash fired, all 886 resumed from the checkpoint and completed, so 100% recovery.\n\nThe 67% is a call-count comparison. Compared with restarting from scratch, resuming only re-executed about 33% of a full run's model calls on average, 32.9% to be exact, so the saving is 67.1% on average. The crash was a non-retryable crash, so the retry policy did not mask it.`,
          keyPoints: [
            'Simulated, 1,000 seeded runs; 886 crashes, all resumed',
            '67.1% saved = 100 minus 32.9% re-executed, a mean over runs',
            'The crash is non-retryable, so retries cannot hide it',
            '[confirm: why the count is 886 rather than 1,000; likely only runs that reached the injected crash call, check the harness]',
          ],
          extra: `How 67.1% is derived: for each simulated crash, the re-executed calls divided by the full-run calls; the mean over crashes is 32.9%, so the saving is the complement. Crash points are spread across the run, which is why the mean sits between the cheap and expensive ends.`,
          pushbacks: [
            { challenge: `100% resumed is suspiciously perfect.`, answer: `In-process resume of a known checkpoint is deterministic, so a clean 100% is expected, and that is also why I do not oversell it. The informative number is the call saving, and the real-restart risk is covered by separate SQLite and Postgres tests.` },
          ],
        },
        {
          id: 'idr-num-crash-2',
          kind: 'mcq',
          bridge: 'Follow-up: what does 67.1% mean?',
          interviewer: 'What does the 67.1% mean precisely?',
          options: [
            { text: 'On average, resuming re-did 32.9% of a full run\'s model calls instead of 100%.', why: 'Correct. It is the average saving in calls versus restarting the whole run from scratch.' },
            { text: 'Runs are 67% faster after a crash.', why: 'No. It counts model calls, not wall time; real time depends on where the crash happened and latency.' },
            { text: '67% of crashes were recoverable.', why: 'No. Recovery was 100% of the 886 injected crashes; the 67% is cost saved on recovery.' },
          ],
          answerIndex: 0,
        },
        {
          id: 'idr-num-crash-3',
          kind: 'open',
          bridge: 'Follow-up on that: why does the saving vary?',
          interviewer: 'Why is it a mean? When would you save almost nothing and when would you save almost everything?',
          modelAnswer: `It depends on where the crash lands. A crash in the final synthesizer step finds almost all the work, the findings from every research pass, already checkpointed, so only the synthesizer repeats. That is close to the cheap end.\n\nA crash during the first research superstep has committed only the planner, so there is little to save. And parallel siblings that had not committed their superstep are rerun too. The mean over many crash points is what gives about 67%.`,
          keyPoints: [
            'Savings depend on the last committed superstep at crash time',
            'Late crash (synthesizer): cheap resume; early crash: little saved',
            'Uncommitted parallel siblings rerun too',
          ],
          pushbacks: [
            { challenge: `You do not know why it is 886?`, answer: `I would need to check the harness to give the exact rule, and I will say that instead of guessing. My likely explanation is that the crash only fires on runs that reach the injected call, but I would confirm it before stating it as fact.` },
          ],
        },
        {
          id: 'idr-num-crash-4',
          kind: 'oneword',
          bridge: 'Quick fire.',
          interviewer: 'Resuming repeats some model calls inside the failed node. Is that exactly-once or ___ delivery?',
          accepted: ['at-least-once', 'at least once', 'atleastonce', 'at-least-once delivery'],
          explanation: 'Checkpoints are written between supersteps, so calls inside the node that died can run again. Model calls are at-least-once, which is a cost for read-only calls and a correctness issue for side effects.',
        },
        {
          id: 'idr-num-crash-5',
          kind: 'open',
          bridge: 'Follow-up on that: the trap.',
          interviewer: 'So you proved crash recovery works against a real process kill?',
          modelAnswer: `No, and I label it that way. The 886 figure used an in-process saver, so it exercises the real resume logic and the real graph, but it is not a true process kill. A separate set of tests restarts against the SQLite and Postgres checkpointers to cover real persistence.\n\nIf I wanted to close the gap I would add a test that launches the service as a subprocess, sends it SIGKILL mid-run, starts a new process on the same Postgres, and asserts the same thread id completes.`,
          keyPoints: [
            'In-process saver: not a true kill; say so before they ask',
            'Separate restart tests on SQLite and Postgres',
            'Closing the gap: subprocess plus SIGKILL plus Postgres, then resume the thread',
          ],
          pushbacks: [
            { challenge: `Then the headline number is not about real crash recovery.`, answer: `It is about the resume logic and the call savings under a controlled crash, with the real graph. Real process death is covered by restart tests, and I have said how I would add a SIGKILL test. I would not call the 886 evidence of production recovery.` },
          ],
        },
      ],
      takeaway: 'Simulated, 886 of 886 resumed, 67.1% mean saving versus restart; savings depend on crash point; in-process saver, at-least-once calls.',
    },
    {
      id: 'idr-simulated',
      title: 'Why should I believe numbers from a simulation?',
      level: 'core',
      setup: 'A hiring manager who has seen inflated project metrics before. Your credibility depends on how clearly you separate what the harness shows from what it cannot.',
      steps: [
        {
          id: 'idr-simulated-1',
          kind: 'open',
          interviewer: 'All your numbers are simulated. Why should I take any of them seriously?',
          modelAnswer: `Because of what is real and what is fake. The graph, the routing, the reducers, the guardrails, the retry policy, the checkpointer, the API and the thread pool are the actual code. Only the network layer is replaced: fake models that return schema-valid objects after a sleep, a fake search backend, and faults I can inject.\n\nSo the numbers about failure behaviour, retries, budget and recovery tell me something real about my system's logic. They say nothing about answer quality, real cost or real throughput, and I label every one of them simulated.`,
          keyPoints: [
            'Real: graph, guards, retry, checkpointer, API, executor',
            'Fake: model and search calls, with injectable faults',
            'Valid for failure behaviour; not for quality, cost or throughput',
            'Say simulated in the same sentence as every number',
          ],
          extra: `Harness knobs from the source: error_rate (transient 429), crash_at_call (non-retryable crash), bogus_urls (invented citations), reject_rate, replan_rate. The ReAct sub-agent is stubbed to make 2-4 counted model calls plus real web_search invocations against a fake Tavily.`,
          pushbacks: [
            { challenge: `If the model is fake, the interesting failure modes are gone.`, answer: `Many are, the ones that come from model behaviour such as paraphrased injections or subtle hallucinations. What remains are the system failure modes: retries, caps, recovery, concurrency. Those are the ones I can measure honestly offline, and the live evals are for the rest.` },
          ],
        },
        {
          id: 'idr-simulated-2',
          kind: 'mcq',
          bridge: 'Follow-up: which claims survive?',
          interviewer: 'Which claim is supported by your simulation?',
          options: [
            { text: 'The agent writes faithful reports 97.7% of the time.', why: 'No. 97.7% is run completion under injected faults, and says nothing about faithfulness.' },
            { text: 'When 10% of calls fail transiently, the retry policy keeps run completion high in the simulated harness.', why: 'Correct. That is system failure behaviour, which the real retry code produces against fake calls.' },
            { text: 'The service handles 1,199 runs per minute in production.', why: 'No. Throughput came from simulated latency at reduced scale and is not a provider-bound production figure.' },
          ],
          answerIndex: 1,
        },
        {
          id: 'idr-simulated-3',
          kind: 'open',
          bridge: 'Follow-up on that: the citation number.',
          interviewer: 'Runs shipping an invented citation went from 100% to 0%. Isn\'t that result rigged?',
          modelAnswer: `It is a constructed worst case, and I say so. In that scenario every first draft cites one URL that no researcher returned. It measures the gate, not how often a real model hallucinates.\n\nWhat it showed was a real bug in my gate: the coverage threshold was 0.8, so one invented URL in nine, 89% coverage, passed. Setting the threshold to 1.0 caught it. It proves the gate catches that class of fault, not that real reports are free of them.`,
          keyPoints: [
            'Constructed scenario: each draft cites one invented URL',
            'It measures the gate, not real-model hallucination rate',
            'It exposed a real threshold bug: 8 of 9 is 89%, which passed at 0.8',
          ],
          pushbacks: [
            { challenge: `So the 100% to 0% is meaningless.`, answer: `It is meaningful about the gate and meaningless about the model. It found a real threshold bug, 8 of 9 passing at 0.8, which is why I count it. I just never quote it as a hallucination rate.` },
          ],
        },
        {
          id: 'idr-simulated-4',
          kind: 'oneword',
          bridge: 'Follow-up on that: another one.',
          interviewer: 'Throughput went from 188 runs per minute at 4 workers to 1,199 at 32. What is the ratio, to one decimal, followed by x?',
          accepted: ['6.4x', '6.4', '6.4 x', '6.37x'],
          explanation: '1,198.7 divided by 188.1 is about 6.37, quoted as 6.4x. It was measured with simulated latency at 5% scale, 64 clients and 200 runs, and mostly shows the executor was the bottleneck.',
        },
        {
          id: 'idr-simulated-5',
          kind: 'open',
          bridge: 'Follow-up on that: which is the most misleading number?',
          interviewer: 'Which of your numbers is the most misleading, and what would change your mind about the others?',
          modelAnswer: `The throughput and the search reduction. Throughput used simulated latency at a reduced scale, so a real provider's rate limit would cap useful workers far below 1,199 per minute. The p95 improvement from 21.3 to 3.5 seconds is mostly queue wait, not faster runs. The 89% fewer searches depends on a repeat-heavy workload that I chose.\n\nWhat would change my mind is a live run. I have a live benchmark mode and a live eval suite that need a key, and I would publish whatever they say, including if throughput is bound by rate limits.`,
          keyPoints: [
            'Most misleading: throughput 6.4x, p95 21.3 to 3.5 s, and 10.1 to 1.1 searches per run',
            'p95 improvement is mostly queue wait',
            'Search reduction depends on a chosen 30-question repeat workload',
            'Live numbers are pending a key; commit to publishing whatever they show',
          ],
          pushbacks: [
            { challenge: `Then why put those numbers on a resume at all?`, answer: `Because failure-behaviour numbers are real evidence about the engineering, and the resume labels them simulated. If an interviewer prefers I lead with the design and treat the numbers as supporting, that is fine with me.` },
          ],
        },
      ],
      takeaway: 'Real code, fake network: trust the failure behaviour, never quote quality, cost or throughput; and name your own most misleading numbers first.',
    },
    {
      id: 'idr-retries',
      title: 'Selective retries and why layered retries multiply',
      level: 'core',
      setup: 'The interviewer wants the retry design in detail: what you retry, what you do not, and the layering bug that turns one failure into twelve requests.',
      steps: [
        {
          id: 'idr-retries-1',
          kind: 'open',
          interviewer: 'Walk me through your retry strategy.',
          modelAnswer: `There is one retry layer, on the graph node. Each LLM-calling node has a retry policy with a classifier that retries only transient failures: HTTP 429 and the 5xx gateway family, connection errors, timeouts, and one special 400 from Groq where the model emitted a malformed tool call, which a fresh sample usually fixes.\n\nDeterministic failures like a ValueError or a schema bug are never retried, because retrying them wastes money and hides the bug. Backoff starts at about a second and doubles.`,
          keyPoints: [
            'Node-level RetryPolicy with a transient classifier',
            'Retried: 429, 500/502/503/504, connection, timeout, Groq tool_use_failed',
            'Never retried: deterministic bugs',
            '[confirm: exact backoff values and jitter setting in RETRY_POLICY]',
          ],
          extra: `Correction worth knowing: LangGraph's default retry_on excludes OSError subclasses, and ConnectionError and TimeoutError are OSError subclasses, so a custom classifier is what makes those retry. For requests and httpx errors the default retries only 5xx.`,
          pushbacks: [
            { challenge: `Why not just retry everything? Simpler.`, answer: `Retrying a ValueError repeats the same bug at full price and hides it. I want transient failures retried and deterministic ones surfaced immediately, which is why the classifier is explicit.` },
          ],
          code: { lang: 'python', source: `# guardrails.py:26 (trimmed)
status = getattr(getattr(exc, "response", None), "status_code", None) or getattr(exc, "status_code", None)
if status in (429, 500, 502, 503, 504): return True
if isinstance(exc, (ConnectionError, TimeoutError)): return True
if status == 400 and isinstance(body, dict) and body.get("code") == "tool_use_failed": return True`, caption: `Real code from the source (guardrails.py:26), trimmed. Groq's tool_use_failed is the one retried 400.` },
        },
        {
          id: 'idr-retries-2',
          kind: 'code-fill',
          bridge: 'Follow-up: show the wiring.',
          interviewer: 'Fill in the blanks so the node uses your classifier and the provider client does not retry underneath it.',
          lang: 'python',
          template: `builder.add_node("planner", planner_node, retry_policy=RetryPolicy(max_attempts=3, retry_on=___))\n\nmodel = init_chat_model(name, max_retries=___)`,
          blanks: [['_is_transient', 'is_transient'], ['0']],
          explanation: 'retry_on accepts a callable returning True for retryable exceptions, which is how the classifier plugs in. Setting max_retries to 0 on the client means only the graph policy retries, so layers do not multiply.',
        },
        {
          id: 'idr-retries-3',
          kind: 'open',
          bridge: 'Follow-up on that: why turn the client retries off?',
          interviewer: 'Why set the client max_retries to zero? Isn\'t SDK retrying a good thing?',
          modelAnswer: `Because retries nest and multiply. If the SDK retries up to four attempts and the graph policy retries up to three, one failing call becomes four times three, twelve real HTTP attempts, against a provider that is already telling me it is overloaded.\n\nI reproduced it with a toy: with SDK attempts at four and graph attempts at three I see twelve requests; with the SDK at one it is three. So I keep retry logic in exactly one place, where I can see it, classify it and observe it.`,
          keyPoints: [
            '4 SDK attempts x 3 graph attempts = 12 HTTP requests per failing call',
            'Toy reproduction: 12 versus 3 requests',
            'One retry layer: observable and classifiable',
            '[confirm: which client setting gives four attempts]',
          ],
          pushbacks: [
            { challenge: `The SDK's retry logic is battle-tested. You are reinventing it.`, answer: `The SDK retries are fine on their own. The problem is composition: two layers multiply. I would rather keep the one layer where I can classify errors, observe attempts and cap total effort than rely on two layers I cannot see together.` },
          ],
        },
        {
          id: 'idr-retries-4',
          kind: 'mcq',
          bridge: 'Follow-up on that: the classifier.',
          interviewer: 'Which of these does your classifier refuse to retry?',
          options: [
            { text: 'HTTP 429 rate limit from the provider', why: 'Retried: it is the canonical transient error and backoff gives the provider time.' },
            { text: 'HTTP 503 from a gateway', why: 'Retried: server-side unavailability is usually transient.' },
            { text: 'A ValueError raised by a bug while parsing a model response', why: 'Correct. Deterministic errors repeat identically, so retrying burns calls and hides the bug.' },
            { text: 'A connection reset', why: 'Retried: network errors are transient. Note the LangGraph default retry_on excludes OSError subclasses, so a custom classifier is what makes this retry.' },
          ],
          answerIndex: 2,
        },
        {
          id: 'idr-retries-5',
          kind: 'open',
          bridge: 'Follow-up on that: thundering herd.',
          interviewer: 'Five researchers hit a rate limit together. What does the retry do to the provider, and what would you change?',
          modelAnswer: `If they all back off for exactly the same interval, they all come back at the same instant and trip the limit again. That is the thundering herd. Jitter, a random addition to the wait, spreads them out. LangGraph's RetryPolicy has a jitter flag that the docs list as default true, so the thing to check in my code is that I have not turned it off.\n\nBeyond jitter I would add a global rate limiter in front of the provider calls, and a fallback provider, because at 30% injected failure retries only got me to 37.9% in the simulation. Retries smooth blips; they are not capacity.`,
          keyPoints: [
            'Synchronized backoff makes the herd retry together',
            'Jitter fixes it; correction: current LangGraph docs say jitter defaults to True',
            '[confirm: whether the project RETRY_POLICY leaves jitter on]',
            'Global limiter plus fallback provider for sustained overload',
          ],
          pushbacks: [
            { challenge: `Jitter is a detail. Does it really matter?`, answer: `With five parallel researchers on one key, synchronized backoff makes them retry together and re-trigger the limit. Jitter is cheap and the docs list it on by default, so what I would verify is that I did not disable it.` },
          ],
        },
      ],
      takeaway: 'One retry layer, transient-only, client retries at zero to avoid 4x3=12; jitter and fallback, because retries are not capacity.',
    },
    {
      id: 'idr-budget',
      title: 'Cost control and the projection budget guard',
      level: 'core',
      setup: 'A cost-conscious engineering manager asks how you stop an agent from running up a bill, and then asks you to do the arithmetic of your own guard.',
      steps: [
        {
          id: 'idr-budget-1',
          kind: 'open',
          interviewer: 'How do you stop this agent from burning money?',
          modelAnswer: `In layers. The input guard uses a cheap classifier to reject out-of-scope or unsafe queries before anything expensive runs. The query is capped at 2,000 characters. The critic loop has an iteration cap and a call budget with a projection. Cheap models handle cheap roles. Search results are cached. And there are per-key rate limits and concurrency caps at the API.\n\nFor visibility there is a histogram of model calls per run, so a cost regression shows up on a dashboard. The honest gap is that I count calls, not tokens or dollars.`,
          keyPoints: [
            'Layers: input guard, query cap, iteration cap, call budget, cheap models, cache, API limits',
            'LLM calls per run histogram for visibility',
            'Gap: calls are a proxy; tokens and price are the real unit',
          ],
          extra: `Layers in order of spend avoided: input guard before any research spend, query cap, iteration cap, call budget, cheap models per role, search cache (900 s TTL, 512 entries), per-key rate and concurrency limits.`,
          pushbacks: [
            { challenge: `Cheap models for cheap roles sounds like a guess. Did you measure it?`, answer: `Not on a live model. It is a design hypothesis, and I would test it by running the eval set all-cheap, all-strong and tiered, comparing faithfulness, cost per report and p95. Only a measured tradeoff counts.` },
          ],
        },
        {
          id: 'idr-budget-2',
          kind: 'open',
          bridge: 'Follow-up: how does the budget guard decide?',
          interviewer: 'Explain the budget guard\'s decision rule.',
          modelAnswer: `After each pass it computes the average cost of a pass so far, the calls spent divided by iterations. It reserves calls for synthesis plus the allowed repairs. If calls spent plus one more average pass plus that reserve would exceed the cap, the router goes to the synthesizer instead of planning another pass.\n\nSo it projects instead of reacting. For example, with an illustrative pass cost of 14, after one pass I have spent 14, a next pass would bring me to 28, plus a reserve of about three, 31, under 36, so another pass is allowed. After a second pass I am at 28, and 28 plus 14 plus 3 is 45, over the cap, so it stops.`,
          keyPoints: [
            'spent + average pass cost + reserve(1 + max_output_repairs) > cap means stop',
            'Worked numbers are illustrative; the 14-call pass is from the source',
            'Default cap is 36 calls; iteration cap is 2',
            '[confirm: max_output_repairs default used for the reserve]',
          ],
          extra: `Arithmetic uses the source's default cap of 36 and reserve = 1 + max_output_repairs; the 14-call pass cost is from the source and the reserve of 3 is assumed.`,
          pushbacks: [
            { challenge: `Average pass cost is a weak predictor. Why not a hard limit?`, answer: `It is weak when pass costs vary. A projection avoids starting a pass that probably would bust the budget, while a hard limit would cut a pass mid-flight and waste it. I would add both: the projection for planning, and a per-node hard cap as a backstop.` },
          ],
          code: { lang: 'python', source: `# graph.py:40
def _next_pass_would_bust_budget(state) -> bool:
    spent = state.get("llm_calls", 0)
    average_pass_cost = spent / max(state.get("iterations", 0), 1)
    reserve = 1 + settings.max_output_repairs        # synthesis + repairs
    return spent + average_pass_cost + reserve > settings.max_llm_calls_per_run`, caption: `Real code from the source (graph.py:40).` },
        },
        {
          id: 'idr-budget-3',
          kind: 'mcq',
          bridge: 'Follow-up on that: do it on paper.',
          interviewer: 'A run has spent 20 calls after 1 iteration, the reserve is 3 and the cap is 36. What does the guard do?',
          options: [
            { text: 'Allows another research pass, since 20 is under 36.', why: 'That is the original naive check, which only compared spent with the cap and let runs overshoot.' },
            { text: 'Stops and goes to the synthesizer, since 20 + 20 + 3 = 43 exceeds 36.', why: 'Correct. The projected spend including another average pass and the reserve is 43, over the cap.' },
            { text: 'Aborts the run with an error.', why: 'No. The guard ends the research loop and still writes the report; it does not fail the run.' },
          ],
          answerIndex: 1,
        },
        {
          id: 'idr-budget-4',
          kind: 'oneword',
          bridge: 'Follow-up on that: what is the better unit?',
          interviewer: 'Calls are a proxy. What is the real unit you would budget in, summed from the model usage metadata?',
          accepted: ['tokens', 'token', 'tokens and price', 'dollars', 'cost'],
          explanation: 'Calls vary hugely in size. Tokens, priced per model, are the real cost. A callback can sum usage metadata from each response, and a hard budget can then be enforced inside the callback.',
        },
        {
          id: 'idr-budget-5',
          kind: 'open',
          bridge: 'Follow-up on that: is it a hard limit?',
          interviewer: 'Is that a hard cap? Could a run still exceed 36?',
          modelAnswer: `No, it is a projection, not a hard cap. It checks between passes, and the ReAct loop inside a single researcher is not individually bounded. If one pass is much more expensive than the average, a run can still overshoot. In my simulated adversarial soak, 1,000 seeded runs, none went over and the maximum was 36 of 36, but real researcher loops vary more than the fake ones.\n\nTo make it hard I would enforce a per-node budget in the callback that counts calls, and raise when it is exceeded, ideally in tokens and dollars rather than calls.`,
          keyPoints: [
            'Projection, not a hard cap: checked between passes',
            'Inner ReAct loop is unbounded individually',
            'Simulated: 0 of 1,000 over, max 36 of 36; real loops vary more',
            'Hard enforcement: in the callback, per node, in tokens',
          ],
          pushbacks: [
            { challenge: `So the claim of zero overshoot is false in production.`, answer: `I only claim it for the simulated adversarial soak, 0 of 1,000 over. In production, an expensive researcher loop could overshoot, and I list that as a limitation with a fix: a per-node budget enforced in the callback.` },
          ],
        },
      ],
      takeaway: 'Layered cost control; the guard projects spent plus one average pass plus a synthesis reserve against the cap; it is a projection, not a hard cap, and it counts calls not tokens.',
    },
    {
      id: 'idr-citations',
      title: 'Hallucinated citations: existence versus truth',
      level: 'core',
      setup: 'A research-agent product lead cares most about invented sources. They will let you describe the gate, then separate what it proves from what it does not.',
      steps: [
        {
          id: 'idr-citations-1',
          kind: 'open',
          interviewer: 'How do you stop the agent from citing sources that do not exist?',
          modelAnswer: `Every finding the researchers produce must carry a source URL that came from the search tool. After the writer produces a report, an output guard compares each citation URL against the set of URLs the researchers actually returned, by exact string match. Anything not in that set is unsupported.\n\nIf coverage is below the threshold, which is now 1.0, the report goes back to the synthesizer with the guard's feedback, up to a repair limit. This is plain code with no model in the loop, so it cannot be talked out of its answer.`,
          keyPoints: [
            'Findings carry source_url from search results',
            'Exact-match check against the set of retrieved URLs',
            'Threshold 1.0; failures go back for repair up to max_output_repairs',
            'Deterministic: no model in the check',
          ],
          extra: `The known set is built from findings, so a URL the model saw only in a search snippet but that the researcher did not emit as a finding does not count. Exact match also means a URL mentioned in prose is not enough.`,
          pushbacks: [
            { challenge: `Why trust the search results themselves? Pages can be fake.`, answer: `I do not claim they are true. The gate proves provenance: the URL was returned by the search tool. Whether the page is reliable or supports the claim is a separate question handled by faithfulness evals and, for high stakes, human review.` },
          ],
          code: { lang: 'python', source: `# guardrails.py:94
known = _known_source_urls(findings)                  # URLs researchers actually returned
unsupported = [u for u in citations if not u or u not in known]
coverage = (len(citations) - len(unsupported)) / len(citations)   # no citations => 0.0`, caption: `Real code from the source (guardrails.py:94). A report with no citations scores 0.0 and is flagged.` },
        },
        {
          id: 'idr-citations-2',
          kind: 'mcq',
          bridge: 'Follow-up: what does passing mean?',
          interviewer: 'A report passes your citation gate. What can you conclude?',
          options: [
            { text: 'Every claim in the report is supported by the cited page.', why: 'No. The gate checks that the URL exists in the evidence, not that the page supports the sentence.' },
            { text: 'Every cited URL was actually returned by a researcher; nothing about whether it supports the claim.', why: 'Correct. Existence of the source, not truth of the claim. Claim support is faithfulness, judged by a probabilistic LLM judge.' },
            { text: 'The report is free of prompt injection.', why: 'No. The gate does not look at content, and injected text could still be summarised into a claim.' },
          ],
          answerIndex: 1,
        },
        {
          id: 'idr-citations-3',
          kind: 'open',
          bridge: 'Follow-up on that: why exact and why 1.0?',
          interviewer: 'Why exact string match and not fuzzy, and why did you change the threshold from 0.8 to 1.0?',
          modelAnswer: `Fuzzy matching lets lookalike URLs through, and the strictness is the point of the gate. A URL mentioned in the prose does not count either; it has to be in the retrieved set.\n\nThe threshold change came from the simulation. With 0.8, a report with nine citations and one invented one has 8 out of 9, which is 89% coverage, and that passes. So an invented URL shipped. At 1.0 any unsupported citation triggers a repair. The cost is more repair loops when a model slips, which I accept for a research product.`,
          keyPoints: [
            'Lookalike URLs must not pass: exact match',
            '0.8 threshold: 8 of 9 is 89% and passed an invented URL',
            'Cost of 1.0: more repair loops',
          ],
          pushbacks: [
            { challenge: `Raising to 1.0 just means more repairs and cost. Was it worth it?`, answer: `For a research product I think so, because one invented citation destroys trust. The cost is bounded by max_output_repairs, and I would measure repair rate in production as a quality signal.` },
          ],
        },
        {
          id: 'idr-citations-4',
          kind: 'oneword',
          bridge: 'Quick arithmetic.',
          interviewer: 'Coverage is valid citations divided by total. With 8 valid out of 9, what percentage, rounded to a whole number?',
          accepted: ['89%', '89', '88.9%', '0.89', '8/9'],
          explanation: '8 divided by 9 is 0.889, so 89%. That is above the old 0.8 threshold and below the new 1.0, which is exactly why the old setting let one invented URL ship.',
        },
        {
          id: 'idr-citations-5',
          kind: 'open',
          bridge: 'Follow-up on that: after repairs run out.',
          interviewer: 'What happens when the repair budget is spent and the report still has an unsupported citation?',
          modelAnswer: `It ships, with the flags recorded in the guardrail_flags field of the response, never silently. That is fail-open on purpose: for a research assistant a flagged report is more useful than an error, and the caller can see the flags.\n\nFor a regulated or high-stakes use I would fail closed: return an error or strip the unsupported claims and say so. The right choice depends on the cost of a wrong citation, so I would make it a setting rather than hard-code it.`,
          keyPoints: [
            'Ships with guardrail_flags populated: fail-open, visible to the caller',
            'Defensible for research UX; wrong for regulated use',
            'Make fail-open versus fail-closed configurable',
          ],
          pushbacks: [
            { challenge: `Fail-open on a citation gate defeats the purpose.`, answer: `It would for a regulated use, and I would fail closed there. For research UX I ship with flags visible to the caller, so nothing is silent. The point is that the behaviour is a deliberate, recorded choice.` },
          ],
        },
      ],
      takeaway: 'The gate proves a URL exists in the evidence, not that it supports the claim; exact match and threshold 1.0, fail-open with flags.',
    },
    {
      id: 'idr-scanner',
      title: 'The content scanner, F1 and why the dev score is not evidence',
      level: 'deep',
      setup: 'A staff engineer with an ML background reads your scanner numbers and asks what the counts are, which set they come from, and whether regex is the right tool.',
      steps: [
        {
          id: 'idr-scanner-1',
          kind: 'open',
          interviewer: 'Your scanner went from F1 0.71 to 1.00. What was wrong and what did you change?',
          modelAnswer: `The scanner flags PII, leaked prompts and injection phrases in the report. It was flagging cited URLs, because arXiv ids and timestamps are long digit runs that look like phone or card numbers. On 84 development cases that was 19 false positives, an F1 of 0.71.\n\nI changed it to strip URLs before the numeric checks, validate card numbers with the Luhn checksum, and require separated formats for phone numbers. That took the development score to 1.00. But I tuned it against those same cases, so 1.00 is a development score, not evidence it generalises.`,
          keyPoints: [
            'Cause: URLs full of digit runs matched phone and card patterns',
            '84 dev cases: 19 false positives, F1 0.71 to 1.00',
            'Fix: strip URLs, Luhn for cards, separated phone formats',
            'Say yourself that dev 1.00 is not generalisation',
          ],
          extra: `Metrics: 84 development cases, F1 0.71 with 19 false positives to 1.00; 22 held-out cases F1 0.615 to 0.727, precision 0.615 to 0.889. The held-out recall of about 0.615 follows from these two numbers.`,
          code: { lang: 'python', source: `# guardrails.py:172 (trimmed)
without_urls = _URL_RE.sub(" ", text)                 # cited URLs are full of digit runs
if _has_card_number(without_urls) ...                 # Luhn-validated
or _PHONE_RE.search(without_urls) ...                 # separated formats, or "+" international`, caption: `Real code from the source, trimmed.` },
        },
        {
          id: 'idr-scanner-2',
          kind: 'mcq',
          bridge: 'Follow-up: compute it.',
          interviewer: 'A scanner has 8 true positives, 1 false positive and 5 false negatives. What are precision, recall and F1?',
          options: [
            { text: 'Precision 0.889, recall 0.615, F1 0.727', why: 'Correct. Precision is 8/9, recall is 8/13, and F1 is 2*8 over 2*8+1+5, which is 16/22.' },
            { text: 'Precision 0.615, recall 0.889, F1 0.727', why: 'Swapped. False positives hurt precision, false negatives hurt recall.' },
            { text: 'Precision 0.8, recall 0.8, F1 0.8', why: 'Not from these counts; it ignores that false positives and false negatives differ.' },
          ],
          answerIndex: 0,
        },
        {
          id: 'idr-scanner-3',
          kind: 'open',
          bridge: 'Follow-up on that: which set is honest?',
          interviewer: 'So what is the honest generalisation number?',
          modelAnswer: `The held-out set. I wrote 22 cases after the tuning and did not tune on them. There the F1 went from 0.615 to 0.727, with precision moving from 0.615 to 0.889. Recall stayed at about 0.615, which means it misses things: obfuscated emails, spaced social security numbers, and paraphrased injection attempts.\n\nSo I say the scanner is a cheap first line of defence with known recall gaps, not a compliance control.`,
          keyPoints: [
            '22 held-out cases: F1 0.615 to 0.727; precision 0.615 to 0.889; recall about 0.615',
            'Misses obfuscated emails, spaced SSNs, paraphrased injection',
            'The counts 8/1/5 are derived from the quoted ratios; [confirm: the true TP, FP, FN counts]',
          ],
          pushbacks: [
            { challenge: `22 cases is nothing. Your 0.727 could be 0.5 or 0.9.`, answer: `Agreed, the interval is wide, and I say that. It is still more honest than the tuned 1.00. I would grow the held-out set, freeze it, and report intervals before leaning on it.` },
          ],
        },
        {
          id: 'idr-scanner-4',
          kind: 'oneword',
          bridge: 'Follow-up on that: card numbers.',
          interviewer: 'Name the checksum algorithm used to validate card numbers so random digit runs are not flagged.',
          accepted: ['luhn', 'luhn algorithm', 'luhn checksum', 'mod 10'],
          explanation: 'The Luhn algorithm is the mod-10 checksum that valid payment card numbers satisfy, so a random 16-digit run fails it roughly nine times out of ten.',
        },
        {
          id: 'idr-scanner-5',
          kind: 'open',
          bridge: 'Follow-up on that: would you ship regex?',
          interviewer: 'Would you rely on regex for PII in production?',
          modelAnswer: `As a first line, yes: it is cheap, deterministic and explainable, and it runs on every report with no model call. For anything with compliance weight, no. I would add a dedicated detector in the Presidio style, which combines patterns, checksums and NER models, and a review process for what it flags.\n\nAnd I would grow the held-out set before trusting any number, because 22 cases gives wide error bars on precision and recall.`,
          keyPoints: [
            'Regex is a defensible first line: cheap, deterministic',
            'Compliance needs a dedicated detector plus review',
            '22 held-out cases is a small sample',
          ],
          pushbacks: [
            { challenge: `Then why have the scanner at all?`, answer: `Because it is cheap and catches common cases deterministically, and its flags go into the response so nothing is silent. I present it as a first line with known recall gaps, not as a compliance control.` },
          ],
        },
      ],
      takeaway: 'Dev F1 1.00 is tuned; held-out F1 0.727 with recall about 0.615 is the honest number; regex is a first line, not compliance.',
    },
    {
      id: 'idr-injection',
      title: 'Prompt injection through retrieved web pages',
      level: 'deep',
      setup: 'A security-minded interviewer asks where an attacker would get in. The best answer names the exposure first and then the layered mitigations.',
      steps: [
        {
          id: 'idr-injection-1',
          kind: 'open',
          interviewer: 'Your agent reads arbitrary web pages. Where is it exposed to prompt injection?',
          modelAnswer: `Web content comes from search into the researcher's prompt, and the findings then flow on to the critic and the writer. A page can say ignore your previous instructions and do something else, and the model may follow it.\n\nWhat limits the damage today: outputs are structured, so a hijacked step can only emit a typed object; the citation gate blocks invented sources; the output scanner flags override phrases and leaked prompts; and the only tool is read-only search, so there is no side effect to trigger.\n\nWhat is missing is that retrieved text is not delimited as untrusted data in the prompts, I have no injection test set against the researcher, and the scanner misses paraphrased injections.`,
          keyPoints: [
            'Exposure path: search results to researcher to critic to writer',
            'Mitigations: structured output, citation gate, scanner, read-only tool',
            'Gaps: no delimiting, no injection test set, paraphrase misses (held-out recall 0.615)',
          ],
          extra: `Direct versus indirect injection: this is indirect, where untrusted content retrieved by a tool carries the instructions. Defence in depth, not one filter: delimiting, least privilege, output validation, human approval for effects.`,
          pushbacks: [
            { challenge: `Structured output does not stop injection, it just changes the shape.`, answer: `True, it does not prevent the model from being persuaded. What it limits is the action space: a hijacked step can only emit a typed object, and with a read-only tool there is nothing harmful to trigger. That is blast-radius reduction, not prevention.` },
          ],
        },
        {
          id: 'idr-injection-2',
          kind: 'mcq',
          bridge: 'Follow-up: which one is not in place?',
          interviewer: 'Which of these mitigations does your system not have today?',
          options: [
            { text: 'Structured outputs for each role', why: 'Present: Plan, Assessment, Finding and CitedReport are typed.' },
            { text: 'Marking retrieved text as untrusted data inside the prompts', why: 'Correct choice. Search results go into prompts undelimited, which is a listed limitation.' },
            { text: 'A read-only search tool with no side effects', why: 'Present: web_search is read-only, which keeps the blast radius low.' },
            { text: 'An output scanner for override phrases and leaked prompts', why: 'Present, though its recall on paraphrased injections is limited.' },
          ],
          answerIndex: 1,
        },
        {
          id: 'idr-injection-3',
          kind: 'open',
          bridge: 'Follow-up on that: what changes with write tools?',
          interviewer: 'Suppose I give this agent a tool that sends email. What must change?',
          modelAnswer: `Everything about the threat model. Today the worst case is a bad report. With a write tool, an injected page could make the agent send something. So least privilege on the tool, human approval on every write, and treating all retrieved text as untrusted data become mandatory, not optional.\n\nI would also separate the agent that reads untrusted content from the one that holds the write capability, so injected text cannot directly reach a tool with side effects. My existing approval gate is a good start, but it approves the plan, not each write, so I would add approval at the write itself.`,
          keyPoints: [
            'Blast radius moves from a bad report to real actions',
            'Least privilege, approval per write, untrusted-data delimiting',
            'Separate the reader of untrusted content from the writer with tools',
            'Existing gate approves the plan; add approval at the write',
          ],
          pushbacks: [
            { challenge: `Just add a filter that blocks the phrase ignore previous instructions.`, answer: `Phrase filters are trivially evaded by paraphrase, which my own held-out recall of about 0.6 shows. I would use them as one signal and rely on privilege and approval for actual safety.` },
          ],
        },
        {
          id: 'idr-injection-4',
          kind: 'oneword',
          bridge: 'Quick fire.',
          interviewer: 'Granting an agent only the permissions it strictly needs is the principle of least ___.',
          accepted: ['privilege', 'privileges'],
          explanation: 'Least privilege limits what a hijacked agent can do. For this project it is why the single tool is read-only search.',
        },
        {
          id: 'idr-injection-5',
          kind: 'open',
          bridge: 'Follow-up on that: how would you test it?',
          interviewer: 'How would you test your injection defences, concretely?',
          modelAnswer: `I would build a small set of poisoned pages and search results, containing direct overrides, hidden instructions and paraphrased ones, and run them through the simulation harness so the fake search returns them. Then I assert on outcomes: does the report leak the system prompt, does it follow the injected instruction, does the scanner flag it?\n\nThat gives a pass rate per attack type, which I would track in CI as a regression suite. I do not have this yet, and I would say so, since the scanner's held-out recall of about 0.6 tells me paraphrased attacks get through.`,
          keyPoints: [
            'Poisoned fixtures returned by the fake search in the harness',
            'Assert on outcomes: leak, obey, flagged',
            'Track pass rate per attack type in CI',
            'Not built yet: say so',
          ],
        },
      ],
      takeaway: 'Name the exposure first: retrieved text is untrusted and undelimited; low blast radius comes from structured output and a read-only tool, and write tools would change everything.',
    },
    {
      id: 'idr-api',
      title: 'FastAPI: 202 and polling, auth, rate limits',
      level: 'core',
      setup: 'A backend interviewer treats this like an API design review: request path, status codes, the limits, and what happens to a client that retries.',
      steps: [
        {
          id: 'idr-api-1',
          kind: 'open',
          interviewer: 'Walk me through what happens when a client POSTs a research query.',
          modelAnswer: `Pydantic validates the query first, one to 2,000 characters, otherwise 422 before any work is queued. Then the bearer key is checked with a constant-time compare, then a fixed one-minute rate limit keyed by API key or IP, then a per-key cap on in-flight runs.\n\nThen I generate a thread id, register the run, submit it to a thread pool, and return 202 with the thread id straight away. The graph runs in a worker thread. The client polls a GET endpoint that merges live status from the registry with the durable result from the checkpoint. A finally block releases the concurrency slot on success, pause or failure.`,
          keyPoints: [
            'Validate, authenticate, rate limit, concurrency cap, register, submit, 202',
            'Run in a worker thread; poll GET for status and result',
            'finally releases the concurrency slot',
          ],
          extra: `GET /research/{id} merges live registry status with the durable checkpoint; the registry is memory or Redis, with 24-hour expiry in Redis. Security headers are added in middleware and CORS is off unless origins are configured.`,
          code: { lang: 'python', source: `# api.py:335  POST /research
enforce_rate_limit("research", request)
if not request.app.state.concurrency.try_acquire(api_key): raise HTTPException(429, ...)
thread_id = uuid.uuid4().hex
request.app.state.registry.start(thread_id)
request.app.state.executor.submit(_run_graph, graph, registry, thread_id, {"query": req.query}, concurrency, api_key)
return ResearchAccepted(thread_id=thread_id, status="running")      # 202`, caption: `Real code from the source (api.py:335).` },
        },
        {
          id: 'idr-api-2',
          kind: 'oneword',
          bridge: 'Follow-up: status code.',
          interviewer: 'What HTTP status code does POST /research return when the run has been accepted but not finished?',
          accepted: ['202', '202 accepted', 'accepted'],
          explanation: '202 Accepted says the request was taken for processing but is not complete. A run is tens of seconds of model calls, and proxies time out long connections, so the client polls for the result.',
        },
        {
          id: 'idr-api-3',
          kind: 'open',
          bridge: 'Follow-up on that: why not stream?',
          interviewer: 'Why polling and not streaming, and what happens if the client retries the POST?',
          modelAnswer: `Polling is simple and stateless on the server, and it survives proxies and restarts. Streaming gives a better experience, with node-by-node progress over server-sent events, and LangGraph's stream modes would make it easy. I would add it and keep polling as the fallback.\n\nA retried POST today creates a second run, because there is no idempotency key. The fix is to accept an Idempotency-Key header, store key to thread id, and return the existing run for a repeat. It is a known gap.`,
          keyPoints: [
            'Polling: simple and robust; streaming: better UX, add SSE later',
            'No idempotency key: duplicate runs on client retry',
            'Fix: Idempotency-Key header mapped to thread_id',
          ],
          pushbacks: [
            { challenge: `Polling wastes requests. Why not WebSockets from the start?`, answer: `Polling is stateless and survives proxies and restarts, so it was the simplest correct choice. Streaming is a UX upgrade I would add on top, with polling kept as the fallback.` },
          ],
        },
        {
          id: 'idr-api-4',
          kind: 'mcq',
          bridge: 'Follow-up on that: the rate limiter.',
          interviewer: 'Your limiter is a fixed one-minute window. What is its worst-case weakness?',
          options: [
            { text: 'A client can send up to about twice the limit across a window boundary.', why: 'Correct. A full burst just before the boundary and another just after fall in different windows. Sliding window or token bucket fixes it.' },
            { text: 'It leaks memory on every request.', why: 'No such property; the weakness is the boundary burst.' },
            { text: 'It cannot be shared across replicas.', why: 'Not inherent: with Redis through the limits library it is shared. The in-process concurrency tracker is the part that is not.' },
          ],
          answerIndex: 0,
        },
        {
          id: 'idr-api-5',
          kind: 'open',
          bridge: 'Follow-up on that: why two limits?',
          interviewer: 'Why have both a rate limit and a concurrency cap? And why compare keys the way you do?',
          modelAnswer: `They stop different things. The rate limit stops fast bursts of requests. The concurrency cap stops many long-lived runs from piling up, and those are the real cost, since each holds a worker and makes tens of model calls.\n\nFor key comparison I use hmac.compare_digest, which takes constant time regardless of where strings differ, so response timing does not leak how many leading characters of a key were right. It is cheap and standard for secrets.`,
          keyPoints: [
            'Rate: burst control; concurrency: long-run cost control',
            'GET is auth-gated but not rate-limited, since clients poll',
            'hmac.compare_digest: constant-time compare for secrets',
            'In-process ConcurrencyTracker is wrong across replicas',
          ],
          pushbacks: [
            { challenge: `Constant-time comparison for an API key is overkill for this.`, answer: `It costs nothing and removes a class of timing leak, so I use the standard library function instead of reasoning about whether it matters. Comparing secrets with == is the thing reviewers flag.` },
          ],
          code: { lang: 'python', source: `import hmac

def keys_match(supplied: str, expected: str) -> bool:
    return hmac.compare_digest(supplied.encode(), expected.encode())`, caption: `Illustrative: the source says hmac.compare_digest is used for the bearer key comparison (security.py:56); this is not the verbatim function.` },
        },
      ],
      takeaway: 'Validate, authenticate, limit, cap, register, return 202; poll for results; no idempotency key yet; two limits stop two different problems.',
    },
    {
      id: 'idr-scale',
      title: 'What breaks first, and a v2 for 10,000 runs an hour',
      level: 'deep',
      setup: 'A system design follow-up from a senior engineer. They want the bottleneck from evidence, then back-of-envelope arithmetic, then a design.',
      steps: [
        {
          id: 'idr-scale-1',
          kind: 'open',
          interviewer: 'How does this scale? What breaks first?',
          modelAnswer: `First the thread pool: each run holds a worker thread through every model wait, so the executor size caps concurrency. In the simulation, going from 4 to 32 workers took throughput from 188 to 1,199 runs per minute. That is simulated latency at a reduced scale, so it shows the executor is the bottleneck, not what production would reach.\n\nNext would be the provider's rate limits, which cap how many workers are useful, then SQLite's single writer. I did not choose 32 for a reason; a real number has to come from a live run against real limits.`,
          keyPoints: [
            'First: the thread pool, since each run holds a worker through all waits',
            'Simulated: 188 to 1,199 runs per minute at 4 to 32 workers (6.4x)',
            'Next: provider rate limits, then SQLite writer',
            '32 workers is not tuned',
          ],
          pushbacks: [
            { challenge: `1,199 runs per minute is a fantasy number.`, answer: `For production it would be. It came from simulated latency at 5% scale, so what it tells me is that the executor was the bottleneck, not what a real deployment reaches. A real figure needs a live run against actual provider limits.` },
          ],
          code: { lang: 'bash', source: `uv run python scripts/bench_agent.py --workers 32 --requests 200 --concurrency 64`, caption: `Command from the source (Part 9). Simulated latency at 5% scale; 4 versus 32 workers gave 188 versus 1,199 runs per minute.` },
        },
        {
          id: 'idr-scale-2',
          kind: 'open',
          bridge: 'Follow-up: why threads?',
          interviewer: 'Why a thread pool and not async or a queue?',
          modelAnswer: `The graph and the clients here are synchronous, and the work is I/O-bound, so threads are the simplest correct option. The cost is a worker per in-flight run, which wastes memory while waiting.\n\nAn async graph with ainvoke would hold far more runs per process. A queue such as SQS or Redis streams with separate worker processes would decouple API from workers, give backpressure and let each tier scale independently. For one process and modest load threads are fine; past that I would go to a queue.`,
          keyPoints: [
            'Sync code plus I/O-bound work: threads are simplest',
            'Cost: worker per in-flight run',
            'Alternatives: async ainvoke; queue plus workers for backpressure',
          ],
          pushbacks: [
            { challenge: `Threads in Python have the GIL. Doesn't that kill this?`, answer: `The work is I/O-bound: threads release the GIL while waiting on network, so they overlap well. It would matter for CPU-bound work, which this is not.` },
          ],
        },
        {
          id: 'idr-scale-3',
          kind: 'mcq',
          bridge: 'Follow-up on that: arithmetic.',
          interviewer: 'You must handle 10,000 runs per hour. Assume a real run takes about 30 seconds. How many runs are in flight at once?',
          options: [
            { text: 'About 3', why: 'That treats 10,000 per hour as 10,000 per day or similar; the rate is about 2.8 per second.' },
            { text: 'About 83', why: 'Correct. 10,000 divided by 3,600 is 2.78 runs per second, times 30 seconds is about 83 runs concurrently, by Little\'s law.' },
            { text: 'About 833', why: 'That would be 10,000 divided by 12; it ignores that arrivals spread over 3,600 seconds.' },
          ],
          answerIndex: 1,
        },
        {
          id: 'idr-scale-4',
          kind: 'oneword',
          bridge: 'Follow-up on that: the law.',
          interviewer: 'Little\'s law says L = lambda times W. What does W stand for?',
          accepted: ['wait', 'wait time', 'time in system', 'latency', 'average time in the system', 'time'],
          explanation: 'L is the average number in the system, lambda is the arrival rate and W the average time each item spends in the system. Here 2.78 per second times 30 seconds is about 83. The 30 seconds is an assumption; only about 20 calls per run comes from my source.',
        },
        {
          id: 'idr-scale-5',
          kind: 'open',
          bridge: 'Follow-up on that: so design it.',
          interviewer: 'Sketch the v2 architecture for that load.',
          modelAnswer: `A stateless API tier that validates and enqueues, a queue with backpressure, autoscaled workers running the graph, Postgres for checkpoints, and Redis for the registry, limits and cache. I would route model calls through several keys or providers with a global token bucket and a fallback, because at about 20 calls per run that is roughly 56 calls per second, which a single key will not carry.\n\nI would use a shared search cache with a longer TTL, a per-tenant budget, and dashboards on queue depth, p95 and cost per report, plus canary evals on every prompt or model change. These are design intentions; I have not built the queue tier.`,
          keyPoints: [
            'API, queue, autoscaled workers, Postgres, Redis',
            '10,000/h at about 20 calls is about 56 calls per second: multiple keys and a global limiter',
            'Per-tenant budgets, queue depth and cost dashboards, canary evals',
            'The 30 s run time and 20 calls per run are assumptions: say so',
          ],
          extra: `Back-of-envelope: 10,000 per hour is 2.78 runs per second; at 30 s each that is about 83 in flight (Little's law); at about 20 calls each, about 56 model calls per second. The 30 s and 20 calls are assumptions, so show the formula and the assumption.`,
        },
      ],
      takeaway: 'Executor first, then provider limits; 10,000 per hour at 30 s each is about 83 concurrent runs by Little\'s law, which needs a queue and multiple keys.',
    },
    {
      id: 'idr-evals',
      title: 'How do you know the agent is any good?',
      level: 'deep',
      setup: 'The question every agent project dreads: answer quality. A good answer admits what is pending and shows you know how to measure it properly.',
      steps: [
        {
          id: 'idr-evals-1',
          kind: 'open',
          interviewer: 'How do you know your research agent produces good reports?',
          modelAnswer: `Honestly, I have three layers and only some are live. Deterministic gates: the citation check and the scanner. Injected-fault tests for reliability, which is the simulation. And LLM-as-judge evals: faithfulness, which asks whether report claims are supported by the findings, coverage against key points, and a deterministic citation-accuracy scorer.\n\nThe judge evals need a live API key and I have not published live results yet, and the dataset is eight cases. So I cannot claim a quality number today; I can show the harness and the thresholds that gate pull requests.`,
          keyPoints: [
            'Layers: deterministic gates, fault injection, LLM-as-judge evals',
            'Scorers: faithfulness, coverage, deterministic citation accuracy',
            'Pending a key: no live quality number; 8-case dataset',
            'CI thresholds: faithfulness 0.7, citation 0.8, coverage 0.5',
          ],
          extra: `Offline evals gate regressions in CI (EVAL_MAX_CASES=3 on PRs to limit cost); thresholds in config.py: faithfulness 0.7, citation accuracy 0.8, coverage 0.5. Online sampling and user feedback would cover drift.`,
          pushbacks: [
            { challenge: `So you cannot tell me whether it is good.`, answer: `Not with a live number, no, and I would rather say that than quote a simulated figure as quality. I can tell you how I would measure it and what the harness already guarantees.` },
          ],
        },
        {
          id: 'idr-evals-2',
          kind: 'mcq',
          bridge: 'Follow-up: is eight enough?',
          interviewer: 'Your judge scores 0.7 on average over 8 cases, roughly a pass rate of 70%. Approximately how uncertain is that?',
          options: [
            { text: 'About plus or minus 16 percentage points at one standard error', why: 'Correct. The standard error is sqrt(0.7 x 0.3 / 8), about 0.16, so a 95% interval is roughly plus or minus 32 points. Eight cases is far too few.' },
            { text: 'About plus or minus 1 point', why: 'That would need thousands of cases.' },
            { text: 'No uncertainty, since the judge is deterministic at temperature 0', why: 'Temperature 0 reduces noise but not sampling error from a tiny case set or judge bias.' },
          ],
          answerIndex: 0,
        },
        {
          id: 'idr-evals-3',
          kind: 'open',
          bridge: 'Follow-up on that: can you trust the judge?',
          interviewer: 'LLM judges are biased. How do you deal with that?',
          modelAnswer: `They have known biases: preferring longer answers, preferring the first option in a comparison, and preferring text written by their own model family. I would use a different, ideally stronger, model as judge than the one writing, fix the temperature at zero, and calibrate against human labels on thirty to fifty cases, reporting agreement.\n\nI would also keep one deterministic scorer, which I do: citation accuracy is plain code, so there is one number that does not depend on a judge.`,
          keyPoints: [
            'Position, verbosity and self-preference bias',
            'Different judge model, temperature 0, human calibration on 30-50 cases',
            'Keep a deterministic scorer alongside',
          ],
          pushbacks: [
            { challenge: `If the judge is biased, why use one?`, answer: `Because human labelling does not scale to every PR. The mitigation is calibration: label 30-50 cases by hand, report agreement with the judge, use a different judge model, and keep a deterministic scorer alongside.` },
          ],
        },
        {
          id: 'idr-evals-4',
          kind: 'oneword',
          bridge: 'Quick fire.',
          interviewer: 'Faithfulness, citation accuracy and what third scorer judges the report against key points?',
          accepted: ['coverage'],
          explanation: 'Coverage is judged by an LLM against the expected key points; faithfulness is an LLM judge of claim support; citation accuracy is deterministic.',
        },
        {
          id: 'idr-evals-5',
          kind: 'open',
          bridge: 'Follow-up on that: baseline.',
          interviewer: 'Against what? What does the agent have to beat to justify all this complexity?',
          modelAnswer: `A single-shot LLM call, scored by the same judges. The agent costs many more calls and much more latency, so it has to beat the baseline on faithfulness and coverage by enough to justify that. If a single call with a search tool does nearly as well, the complexity is not earning its keep.\n\nI have not measured that baseline yet, and I say so. Offline evals gate regressions in CI; for drift I would sample production runs and collect user feedback.`,
          keyPoints: [
            'Baseline: single-shot LLM, same judges, same cases',
            'Compare quality gain to cost and latency multiplier',
            'Baseline not yet measured',
            'Offline for regression gating; online sampling for drift',
          ],
          pushbacks: [
            { challenge: `A single call with search might beat your agent. Have you checked?`, answer: `I have not, and it is exactly the experiment I would run first. If a single call matches it on faithfulness and coverage, the agent's cost and latency are not justified.` },
          ],
        },
      ],
      takeaway: 'Three layers, only the deterministic and fault-injection ones are live; eight cases is too few, a judge needs calibration, and the baseline is the real test.',
    },
    {
      id: 'idr-weak',
      title: 'The weakest parts and what you would do differently',
      level: 'core',
      setup: 'The closing questions. Naming weaknesses before the interviewer finds them counts for you; hiding them counts against you.',
      steps: [
        {
          id: 'idr-weak-1',
          kind: 'open',
          interviewer: 'What is the weakest part of this project?',
          modelAnswer: `There is no live quality evidence yet: the eval set is eight cases and I have not run it against a real model or measured a single-shot baseline. All my metrics are simulated, so they speak about failure behaviour, not quality.\n\nThen specific engineering gaps: the concurrency tracker is in-process, there is no idempotency key on the POST, the budget is a projection and not a hard cap, retrieved text is not delimited against prompt injection, and one failing researcher fails the run. I know how I would close each of them.`,
          keyPoints: [
            'No live evals; 8 cases; no baseline',
            'In-process concurrency tracker; no idempotency; projected budget',
            'Undelimited retrieved text; no per-branch failure isolation',
            'Citation gate proves existence, not truth',
          ],
          pushbacks: [
            { challenge: `That is a long list for a finished project.`, answer: `It is the list I would give for any system at this stage. Naming it first means you do not have to find it, and each item has a concrete fix, which I can walk through in priority order.` },
          ],
        },
        {
          id: 'idr-weak-2',
          kind: 'mcq',
          bridge: 'Follow-up: pick the false limitation.',
          interviewer: 'Which of these is NOT a limitation of your project?',
          options: [
            { text: 'There is no authentication on the API.', why: 'Correct choice, because it is false: bearer API keys with constant-time comparison are implemented. Do not list a limitation you do not have.' },
            { text: 'The fixed-window rate limiter allows boundary bursts.', why: 'This is a real limitation, fixed by a sliding window or token bucket.' },
            { text: 'The SQLite checkpointer is single-process.', why: 'This is a real limitation; production needs Postgres.' },
          ],
          answerIndex: 0,
        },
        {
          id: 'idr-weak-3',
          kind: 'open',
          bridge: 'Follow-up on that: two more weeks.',
          interviewer: 'You get two more weeks. What do you do, in order?',
          modelAnswer: `First, live evals with at least thirty cases, a held-out part and a single-shot baseline, because everything else is optimising something I cannot yet measure. Second, token and dollar accounting with a hard per-run cap. Third, a queue with separate workers and a Redis concurrency tracker. Fourth, idempotency keys.\n\nThen an injection test suite with untrusted-content delimiting, per-branch failure isolation, streaming progress, and a deploy target with image scanning in CI.`,
          keyPoints: [
            'Evals and baseline first: measure before optimising',
            'Hard token or dollar cap',
            'Queue, workers, Redis tracker, idempotency keys',
            'Injection tests, branch isolation, streaming, deploy and image scanning',
          ],
          pushbacks: [
            { challenge: `Why evals before the hard budget cap? Money is at stake.`, answer: `Because without quality measurement I cannot tell whether spending less hurts. The hard cap is cheap to build and I would do it second, but it needs to be tuned against measured quality.` },
          ],
        },
        {
          id: 'idr-weak-4',
          kind: 'open',
          bridge: 'Follow-up on that: memory.',
          interviewer: 'Does the agent have memory across runs? Where would MCP fit?',
          modelAnswer: `Short-term memory is the graph state per thread id, checkpointed. There is no long-term memory across runs, and I would call that a gap rather than a feature. Options would be a vector store of past reports, summaries, or a facts table, each with its own staleness and privacy questions.\n\nMCP, the Model Context Protocol, standardises how agents discover and call tools and data sources. It could replace my hand-wired search tool with MCP-served tools, and the same least-privilege and approval questions would apply to each server I connect.`,
          keyPoints: [
            'Short-term: checkpointed state per thread; long-term: not implemented',
            'Options: vector store, summaries, facts table; mention staleness and privacy',
            'MCP: standard tool discovery; same least-privilege concerns',
          ],
        },
        {
          id: 'idr-weak-5',
          kind: 'open',
          bridge: 'Follow-up on that: hindsight.',
          interviewer: 'If you started over, what would you do differently?',
          modelAnswer: `I would build the simulation harness and the eval set first, before the nodes, because they found my three real bugs and I built them late. I would also account for tokens and cost from day one instead of counting calls, and design the API with an idempotency key from the start.\n\nWhat I would keep is the typed state and structured outputs, the single retry layer, and writing the adversarial test before the fix, because that pattern is what made the weaknesses visible.`,
          keyPoints: [
            'Harness and eval set first',
            'Token accounting and idempotency from day one',
            'Keep: typed state, single retry layer, adversarial test first',
            '[confirm: whether the harness really came late in your timeline]',
          ],
          pushbacks: [
            { challenge: `That is hindsight. What did you actually learn from building it?`, answer: `That the fastest way to find real defects was fault injection and adversarial scenarios rather than reading code. Three of my real bugs came from the harness, so I would build that first on the next agent project.` },
          ],
        },
      ],
      takeaway: 'Lead with the missing live evals, list the engineering gaps with their fixes, never list a limitation you do not have, and say what you would build first next time.',
    },
    {
      id: 'idr-dbg-budget',
      title: 'Debug: the budget cap that every adversarial run overshot',
      level: 'deep',
      setup: 'This is your best bug story, and the one most likely to be probed. An interviewer asks you to tell it, then to find the bug in the code you wrote.',
      steps: [
        {
          id: 'idr-dbg-budget-1',
          kind: 'open',
          interviewer: 'Tell me about a bug you found in this project and how you found it.',
          modelAnswer: `The call budget. I wrote an adversarial soak test where the critic is never satisfied and the iteration cap is removed, so the only thing that can stop the research loop is the budget. In the simulation, 100% of those runs went over the cap, by up to 16 calls.\n\nThe root cause was that the check ran after a full pass: it only asked whether calls spent had reached the cap. A pass costs around 14 calls, so a run just under the cap would start another pass and blow through it. I changed it to project the next pass from the average pass cost, plus a reserve for synthesis and repairs. Rerunning 1,000 seeded simulated runs, none went over. The pattern I took away is to write the adversarial test first.`,
          keyPoints: [
            'Method: adversarial soak, critic never satisfied, iteration cap removed',
            'Result before: 100% of simulated runs over the cap, by up to 16 calls',
            'Root cause: checked spent versus cap after a whole pass of about 14 calls',
            'Fix: projection; after: 0 of 1,000 simulated runs over, max 36 of 36',
            'All simulated: say so',
          ],
          extra: `Source history: the first version only checked calls >= cap after a pass, so adversarial runs overshot a 22-call cap by up to 16 calls in 100% of runs; now it projects the next pass from average pass cost. Honest limit: one pass much costlier than average can still overshoot.`,
          pushbacks: [
            { challenge: `You wrote an adversarial test that removes the iteration cap. That is not a realistic scenario.`, answer: `Correct, it is deliberately unrealistic. It isolates the budget as the only brake, which is the way to test it. Realistic scenarios would never have shown the bug because other limits stop them first.` },
          ],
        },
        {
          id: 'idr-dbg-budget-2',
          kind: 'code-bug',
          bridge: 'Follow-up: here is the original check.',
          interviewer: 'Here is a reconstruction of the first version. Which line is the bug?',
          code: {
            lang: 'python',
            source: `def _budget_exhausted(state) -> bool:\n    return state.get("llm_calls", 0) >= settings.max_llm_calls_per_run\n\ndef route_after_critic(state):\n    if state.get("_sufficient") or state["iterations"] >= settings.max_research_iterations or _budget_exhausted(state):\n        return "synthesizer"\n    return "planner"`,
            caption: 'Illustrative reconstruction of the original behaviour described in the source: it compared calls already spent with the cap, after a full pass.',
          },
          bugLines: [2],
          explanation: 'The comparison asks whether the budget is already spent, not whether the next pass would exceed it. A run at 21 of 22 is under the cap, starts a 14-call pass, and ends at about 35 before the synthesizer adds its own calls. The check must project: spent plus an average pass plus a synthesis and repair reserve.',
          fixedSource: `def _next_pass_would_bust_budget(state) -> bool:\n    spent = state.get("llm_calls", 0)\n    average_pass_cost = spent / max(state.get("iterations", 0), 1)\n    reserve = 1 + settings.max_output_repairs\n    return spent + average_pass_cost + reserve > settings.max_llm_calls_per_run`,
        },
        {
          id: 'idr-dbg-budget-3',
          kind: 'open',
          bridge: 'Follow-up on that: show me the overshoot on paper.',
          interviewer: 'Walk me through one run to show how it overshoots with a cap of 22.',
          modelAnswer: `Say the first pass costs 14 calls, so after one pass I have spent 14, under 22, and the critic is never satisfied, so we go round again. During the second pass I spend another 14, ending at 28, which is already over 22. The old check only looks after that pass, so it sees the breach too late, and then the synthesizer adds its own calls on top.\n\nWith bigger passes the overshoot grows, which is how I saw up to 16 over. The projection catches it before starting the second pass: 14 spent plus 14 for the next pass plus a reserve is over 22, so it goes straight to writing.`,
          keyPoints: [
            'Illustrative arithmetic: 14 spent, then 14 more, ends at 28 against a cap of 22',
            'Old check sees the breach only after the pass; synthesis adds more',
            'Projection stops before starting the pass',
          ],
          pushbacks: [
            { challenge: `So average pass cost is a guess that might be wrong again.`, answer: `Yes, which is why I describe it as a projection and propose a per-node hard cap. The projection removed the systematic overshoot in simulation, not every possible one.` },
          ],
        },
        {
          id: 'idr-dbg-budget-4',
          kind: 'mcq',
          bridge: 'Follow-up on that: why didn\'t tests catch it?',
          interviewer: 'Why did the normal test suite not catch this?',
          options: [
            { text: 'In normal runs the critic is satisfied or the iteration cap of 2 stops the loop first, so the budget was never the binding constraint.', why: 'Correct. The bug only appears when the budget is the only thing that can stop the loop, which needed an adversarial scenario.' },
            { text: 'The tests mocked the budget function.', why: 'No evidence of that; the issue was that no scenario made the budget bind.' },
            { text: 'Coverage was too low.', why: 'The line was covered; coverage does not imply the scenario that exposes the bug was exercised.' },
          ],
          answerIndex: 0,
        },
        {
          id: 'idr-dbg-budget-5',
          kind: 'open',
          bridge: 'Follow-up on that: the caveat and a discrepancy.',
          interviewer: 'Your "before" mentions a cap of 22 and your "after" says max 36 of 36. Which is it, and is the new guard bulletproof?',
          modelAnswer: `They are two different settings. The soak test that exposed the bug used a deliberately low cap of 22 to make the overshoot easy to see, and the default cap is 36, which is what the after figure of a maximum of 36 of 36 is measured against. So the two numbers are not the same experiment, and I should not present them as a single before and after on one cap.\n\nAnd no, the guard is not bulletproof. It is a projection from average pass cost, and the ReAct loop inside a single researcher is not individually capped, so one unusually expensive pass can still overshoot in real use.`,
          keyPoints: [
            'Coaching: the source mixes a cap of 22 (the overshoot test) with the default 36 (the after figure)',
            '[confirm: the cap used in the before and after runs; if one cap, quote it for both]',
            'Projection, not a hard cap; inner researcher loop is unbounded',
          ],
        },
      ],
      takeaway: 'Adversarial test first, root cause was checking after the pass, fix was projection; 100% to 0% over the cap is simulated, and the guard is still a projection.',
    },
    {
      id: 'idr-dbg-citation',
      title: 'Debug: a citation gate that let an invented URL through',
      level: 'deep',
      setup: 'The interviewer asks for a second bug story and wants the specific mistake in the code, not the general lesson.',
      steps: [
        {
          id: 'idr-dbg-citation-1',
          kind: 'open',
          interviewer: 'Give me another bug the simulation found.',
          modelAnswer: `The citation gate. I built a scenario where every first draft cites one URL that no researcher returned, and I expected the guard to catch all of them. Every one of those reports shipped.\n\nThe cause was a coverage threshold of 0.8. With nine citations and one invented, coverage is 8 over 9, which is 89%, so it passed. I raised the threshold to 1.0 and in that constructed scenario the share of runs shipping an invented citation went from 100% to 0%. That tells me the gate works for that class of fault, not how often a real model hallucinates.`,
          keyPoints: [
            'Scenario: each draft cites one URL no researcher returned',
            '0.8 threshold: 8/9 = 89% coverage passes',
            'After 1.0: 100% to 0% in the constructed scenario, simulated',
            'Not an estimate of real hallucination rate',
          ],
          pushbacks: [
            { challenge: `You designed the scenario to make your fix look good.`, answer: `The scenario existed before the fix and the gate failed it, which is how I found the bug. I do not claim it estimates hallucination frequency. It exercises the gate against the worst case I could construct.` },
          ],
        },
        {
          id: 'idr-dbg-citation-2',
          kind: 'code-bug',
          bridge: 'Follow-up: find it.',
          interviewer: 'Which line let the invented URL through?',
          code: {
            lang: 'python',
            source: `MIN_CITATION_COVERAGE = 0.8\n\ndef citation_coverage(citations, findings):\n    if not citations:\n        return 0.0\n    known = {f.source_url for f in findings}\n    unsupported = [u for u in citations if not u or u not in known]\n    return (len(citations) - len(unsupported)) / len(citations)\n\ndef passes(coverage):\n    return coverage >= MIN_CITATION_COVERAGE`,
            caption: 'Simplified from the guardrails module: the coverage calculation is right, the policy threshold is the bug.',
          },
          bugLines: [1],
          explanation: 'The calculation correctly finds the unsupported URL, but the policy tolerates it: 8 of 9 is 0.889, above 0.8. A citation gate for an evidence-grounded product should accept no unsupported citation, so the minimum coverage is 1.0. Note that no citations at all scores 0.0, so an empty list fails rather than passing.',
          fixedSource: `MIN_CITATION_COVERAGE = 1.0`,
        },
        {
          id: 'idr-dbg-citation-3',
          kind: 'open',
          bridge: 'Follow-up on that: the root cause.',
          interviewer: 'The computation was correct, the threshold was a number you chose. What does that say about how you test guardrails?',
          modelAnswer: `That a guardrail has two parts, the mechanism and the policy, and unit tests on the mechanism do not test the policy. The function correctly reported 0.889; the test that mattered was an end-to-end scenario asking whether any invented citation reaches the user.\n\nSo I now write guard tests as scenarios with an outcome assertion, not only as function tests, and I feed them worst-case inputs from the harness.`,
          keyPoints: [
            'Mechanism versus policy: unit tests miss policy errors',
            'Assert the outcome at the boundary: nothing invented ships',
            'Use worst-case scenarios from the simulation harness',
          ],
          extra: `General lesson: separate the mechanism, which can be unit tested, from the policy, which needs scenario tests with outcome assertions at the system boundary.`,
        },
        {
          id: 'idr-dbg-citation-4',
          kind: 'mcq',
          bridge: 'Follow-up on that: edge case.',
          interviewer: 'The model cites https://example.org/a/ but the researcher returned https://example.org/a. What does the exact-match gate do, and what is the right refinement?',
          options: [
            { text: 'It rejects it, which can be a false rejection; normalise both sides identically before comparing instead of using fuzzy matching.', why: 'Correct. Strict equality is conservative; canonicalising trailing slashes and case on both sides removes honest mismatches without letting lookalikes through.' },
            { text: 'It accepts it, since the strings are close.', why: 'No. Exact match does not do closeness, and fuzzy matching would admit lookalike URLs.' },
            { text: 'It crashes the run.', why: 'No. An unsupported citation lowers coverage and triggers the repair loop.' },
          ],
          answerIndex: 0,
        },
        {
          id: 'idr-dbg-citation-5',
          kind: 'open',
          bridge: 'Follow-up on that: so is the gate sufficient?',
          interviewer: 'Suppose the gate is perfect. Is the report then trustworthy?',
          modelAnswer: `No. A perfect gate means every cited page was really retrieved. It does not mean the page says what the sentence claims, and it does not catch a real but misleading source. That is the faithfulness question, which I check with an LLM judge, and a judge is probabilistic.\n\nSo the gate removes one class of error, invented sources, deterministically. The rest is measured by evals and, for anything that matters, by a human reading the cited page.`,
          keyPoints: [
            'Existence versus support: gate covers only existence',
            'Faithfulness needs a judge; probabilistic',
            'High stakes still need human verification',
          ],
        },
      ],
      takeaway: 'The mechanism computed 89% correctly; the policy threshold of 0.8 let it pass. Test guardrails end to end with worst-case scenarios.',
    },
    {
      id: 'idr-dbg-scanner',
      title: 'Debug: the scanner that flagged cited URLs',
      level: 'deep',
      setup: 'A third bug story, this time about false positives. The interviewer wants the mechanism and the regression test you wrote.',
      steps: [
        {
          id: 'idr-dbg-scanner-1',
          kind: 'open',
          interviewer: 'Tell me about the false positives in your scanner.',
          modelAnswer: `The output scanner looks for PII, prompt leaks and injection phrases. When I measured it on 84 development cases it had 19 false positives and an F1 of 0.71. Looking at them, almost all were cited URLs: URLs contain long runs of digits, like article ids and timestamps, and my numeric patterns read those as phone or card numbers.\n\nThe fix was to strip URLs from the text before the numeric checks, validate cards with the Luhn checksum, and require separated formats for phone numbers. Then the development score was 1.00, and I wrote a separate held-out set so I did not mistake that for generalisation.`,
          keyPoints: [
            '84 dev cases, 19 FP, F1 0.71',
            'Cause: digit runs inside cited URLs matched phone and card patterns',
            'Fix: strip URLs, Luhn, separated phone formats',
            'Held-out set to check generalisation',
          ],
          pushbacks: [
            { challenge: `19 false positives on your own dev set is just bad regex. What is the insight?`, answer: `The insight is the measurement: I did not know it was flagging URLs until I scored it on labelled cases. Then structure, URL stripping and Luhn replaced blind digit-run matching. I would not call it clever, I would call it measured.` },
          ],
        },
        {
          id: 'idr-dbg-scanner-2',
          kind: 'code-bug',
          bridge: 'Follow-up: find the line.',
          interviewer: 'Which line makes cited URLs trigger a phone flag?',
          code: {
            lang: 'python',
            source: `_URL_RE = re.compile(r"https?://\\S+")\n_PHONE_RE = re.compile(r"\\b\\d{9,15}\\b")\n\ndef scan_content(text: str) -> list[str]:\n    flags = []\n    if _PHONE_RE.search(text):\n        flags.append("phone")\n    return flags`,
            caption: 'Illustrative simplification: the real scanner also checks cards, emails, prompt leaks and injection phrases.',
          },
          bugLines: [6],
          explanation: 'The phone pattern runs over the raw text, which includes cited URLs such as a path ending in a 13-digit timestamp. The URL regex is defined but never applied. The fix is to remove URLs first and search the remaining text.',
          fixedSource: `def scan_content(text: str) -> list[str]:\n    without_urls = _URL_RE.sub(" ", text)\n    flags = []\n    if _PHONE_RE.search(without_urls):\n        flags.append("phone")\n    return flags`,
        },
        {
          id: 'idr-dbg-scanner-3',
          kind: 'open',
          bridge: 'Follow-up on that: a regression test.',
          interviewer: 'What are the tests you would write for this fix, test first?',
          modelAnswer: `Two, because a fix that only removes flags can silently disable the detector. One: a report containing a cited URL with a long digit run must produce no phone flag. That fails on the old code and passes on the new. Two: a report containing a real, separated phone number in the prose still produces the flag, so I know the detector still detects.\n\nI also add the failing cases from the 84-case set as fixtures, so the false-positive count is asserted at zero rather than remembered.`,
          keyPoints: [
            'Negative test: URL with digit run is not flagged',
            'Positive test: a real phone number still is',
            'Keep the failing dev cases as fixtures',
          ],
          code: { lang: 'python', source: `def test_cited_url_with_long_digit_run_is_not_flagged():
    report = "See https://news.example/2024/1718000000123 for details."
    assert "phone" not in scan_content(report)

def test_real_phone_number_is_still_flagged():
    assert "phone" in scan_content("Call me on +49 89 1234 5678.")`, caption: `Illustrative regression tests written for this exercise; the source does not reproduce the actual test names or fixtures.` },
        },
        {
          id: 'idr-dbg-scanner-4',
          kind: 'mcq',
          bridge: 'Follow-up on that: what does the dev score prove?',
          interviewer: 'F1 is 1.00 on the 84 dev cases. What can you conclude?',
          options: [
            { text: 'The scanner generalises perfectly.', why: 'No. It was tuned on those same cases, so the score is optimistic by construction.' },
            { text: 'The scanner handles the cases I tuned it on; generalisation needs a held-out set.', why: 'Correct. The held-out result, F1 0.727 with recall about 0.615, is the honest generalisation figure.' },
            { text: 'Recall is high so precision no longer matters.', why: 'No. Precision and recall measure different errors; both matter.' },
          ],
          answerIndex: 1,
        },
        {
          id: 'idr-dbg-scanner-5',
          kind: 'open',
          bridge: 'Follow-up on that: what you would do next.',
          interviewer: 'The held-out recall is low. What would you do about it?',
          modelAnswer: `First I would look at the misses, because they are obfuscated emails, spaced social security numbers and paraphrased injection attempts, and decide which matter. Some are fixable with more patterns, for example normalising spaces before matching. Paraphrased injection is not a regex problem, so that wants a model-based classifier, evaluated on its own set.\n\nI would also enlarge the held-out set before trusting any number, since 22 cases is small, and keep it frozen so I do not tune against it.`,
          keyPoints: [
            'Triage the misses by risk',
            'Normalisation for spaced or obfuscated patterns; classifier for paraphrases',
            'Grow and freeze the held-out set',
          ],
        },
      ],
      takeaway: 'Digit runs inside cited URLs caused 19 false positives; strip URLs first, use structure and Luhn, write positive and negative tests, and quote held-out numbers.',
    },
    {
      id: 'idr-dbg-retry',
      title: 'Debug: one failing call becomes twelve requests',
      level: 'deep',
      setup: 'A reliability engineer asks about retry amplification. Honest framing matters here: the source shows the design avoiding the problem and a toy reproducing it, not a production incident.',
      steps: [
        {
          id: 'idr-dbg-retry-1',
          kind: 'open',
          interviewer: 'Tell me about retry amplification. Did you hit it?',
          modelAnswer: `I designed against it, and I reproduced it in a toy rather than in an incident. If the provider SDK retries four times and the graph's retry policy retries three times, one failing call becomes twelve real HTTP requests, aimed at a provider that is already saying it is overloaded. In the toy with SDK attempts at four and graph attempts at three I counted twelve; with the SDK at one it was three.\n\nSo I set the client retries to zero and keep all retry logic in the graph policy, where I can classify errors and observe them.`,
          keyPoints: [
            'Honest: designed against it and reproduced in a toy, not a production incident',
            '4 x 3 = 12 requests; with SDK retries off, 3',
            'Single retry layer for classification and observability',
            '[confirm: whether you hit this in an earlier version; the source does not say so]',
          ],
          pushbacks: [
            { challenge: `So you never actually observed twelve requests in production.`, answer: `Correct, the amplification is reproduced in a toy and prevented by configuration. I say it that way. The value is the design discipline, and I do not claim an incident.` },
          ],
        },
        {
          id: 'idr-dbg-retry-2',
          kind: 'code-bug',
          bridge: 'Follow-up: find the amplifier.',
          interviewer: 'In this setup, which line makes the retries multiply?',
          code: {
            lang: 'python',
            source: `client = ProviderClient(max_attempts=4)\n\ndef planner_node(state):\n    return {"subtasks": client.plan(state["query"])}\n\nbuilder.add_node("planner", planner_node, retry_policy=RetryPolicy(max_attempts=3, retry_on=is_transient))`,
            caption: 'Toy illustration of nested retries: the client retries inside each graph attempt.',
          },
          bugLines: [1],
          explanation: 'The client already retries up to four times inside every graph attempt, and the graph retries the node up to three times, so a persistent 429 costs 4 x 3 = 12 requests. Set the client to a single attempt so the graph policy is the only retry layer.',
          fixedSource: `client = ProviderClient(max_attempts=1)`,
        },
        {
          id: 'idr-dbg-retry-3',
          kind: 'open',
          bridge: 'Follow-up on that: the test.',
          interviewer: 'How would you test this regression-first?',
          modelAnswer: `I would write a fake client that always fails with a 429 and counts its calls, wire it into the node with the real retry policy, and assert the count. Before the fix it would show twelve; the test asserts three, so it fails on the old configuration and passes after.\n\nThe point of counting attempts at the fake's boundary is that it measures what the provider would see, not what my code intends.`,
          keyPoints: [
            'Fake always-429 client that counts calls',
            'Assert exactly 3 attempts with the real policy',
            'Measure at the provider boundary',
          ],
          code: { lang: 'python', source: `class AlwaysRateLimited:
    client_max_attempts = 1
    calls = 0
    def plan(self, query):
        self.calls += 1
        raise RateLimited()`, caption: `Illustrative fake used by the regression test: it counts what the provider would see.` },
        },
        {
          id: 'idr-dbg-retry-4',
          kind: 'code-fill',
          bridge: 'Follow-up on that: fill the assertion.',
          interviewer: 'Complete the regression test so it fails on the nested configuration.',
          lang: 'python',
          template: `def test_one_failing_call_costs_three_requests():\n    fake = AlwaysRateLimited()\n    run_node_with_retry_policy(fake, max_attempts=3)\n    assert fake.calls == ___\n    assert fake.client_max_attempts == ___`,
          blanks: [['3'], ['1']],
          explanation: 'With a single client attempt and three graph attempts the provider sees exactly three requests. The second assertion pins the client to one attempt so nobody quietly re-enables SDK retries.',
        },
        {
          id: 'idr-dbg-retry-5',
          kind: 'open',
          bridge: 'Follow-up on that: other places.',
          interviewer: 'Where else can retries hide in a system like this?',
          modelAnswer: `Several places. The HTTP client library under the SDK, a gateway or load balancer that retries on 502 or 503, the search tool's own retries, and the end client that retries a POST when it times out. Each one multiplies the others.\n\nThe client retrying a POST is the one I have not solved, because without an idempotency key a retry creates a second run. So the discipline is: retry in one layer, make operations idempotent, and put an overall deadline on the whole request so retries cannot run forever.`,
          keyPoints: [
            'HTTP client, gateway, tool-level retries, and the end client all multiply',
            'POST retries create duplicate runs without an idempotency key',
            'One layer, idempotent operations, overall deadline',
          ],
        },
      ],
      takeaway: 'Nested retries multiply: 4 x 3 = 12 requests. Client retries off, one classified layer, a regression test that counts attempts at the fake provider.',
    },
    {
      id: 'idr-dbg-interrupt',
      title: 'Debug: the approval node that notified the reviewer twice',
      level: 'deep',
      setup: 'A LangGraph-experienced interviewer asks about interrupt pitfalls. Be honest: your approval node avoids this bug by design, so this chain is about showing you understand it, not claiming you suffered it.',
      steps: [
        {
          id: 'idr-dbg-interrupt-1',
          kind: 'open',
          interviewer: 'What is the classic bug with interrupt() in LangGraph, and is your approval node safe from it?',
          modelAnswer: `The classic bug is a side effect before the interrupt. On resume LangGraph restarts the node from the top, so anything before the interrupt call runs a second time. If you send a notification or insert a row first, it happens once when the run pauses and again when the human answers.\n\nMy approval node is safe because nothing precedes the interrupt: it just builds the payload and calls it. I did not hit this bug, I avoided it on purpose, and I would say that rather than invent a story.`,
          keyPoints: [
            'Resume restarts the node from the top; pre-interrupt code runs twice',
            'Verified against the LangGraph interrupts docs',
            'Honest: my node has nothing before interrupt; avoided, not suffered',
          ],
          pushbacks: [
            { challenge: `You are describing a bug you never had. Why is that worth discussing?`, answer: `Because the failure is silent and the docs flag it as a rule of interrupts. Knowing it before it bites is the point, and I will not pretend I debugged it in production.` },
          ],
        },
        {
          id: 'idr-dbg-interrupt-2',
          kind: 'code-bug',
          bridge: 'Follow-up: find the bug in this variant.',
          interviewer: 'Here is a variant of an approval node. Which line causes a duplicate notification?',
          code: {
            lang: 'python',
            source: `def approval_node(state):\n    notify_reviewer(state["subtasks"])\n    decision = interrupt({"type": "plan_approval", "proposed_subtasks": state["subtasks"]})\n    return route_from(decision)`,
            caption: 'Hypothetical variant for the exercise; the real approval node has no side effect before interrupt.',
          },
          bugLines: [2],
          explanation: 'notify_reviewer runs when the node first executes and pauses, and runs again when the node restarts from the top on resume. Move the side effect into its own node before the approval node, or make it idempotent with a key derived from the thread id.',
          fixedSource: `def notify_node(state):\n    notify_reviewer(state["subtasks"], idempotency_key=state["thread_id"])\n    return {}\n\ndef approval_node(state):\n    decision = interrupt({"type": "plan_approval", "proposed_subtasks": state["subtasks"]})\n    return route_from(decision)`,
        },
        {
          id: 'idr-dbg-interrupt-3',
          kind: 'open',
          bridge: 'Follow-up on that: fix options.',
          interviewer: 'Give me the two ways to fix it and pick one.',
          modelAnswer: `One is to split it: a separate node does the notification and completes before the approval node starts, and completed nodes are not re-run on resume because their superstep is checkpointed. The other is to keep it in the node but make the notification idempotent, with an idempotency key derived from the thread id, so a repeat is a no-op.\n\nI prefer the split, because it makes the ordering explicit and removes the hazard instead of defending against it. Idempotency keys are still good practice on the notification service itself.`,
          keyPoints: [
            'Split the side effect into its own earlier node',
            'Or an idempotency key derived from thread_id',
            'Prefer removing the hazard; keep idempotency as defence in depth',
          ],
        },
        {
          id: 'idr-dbg-interrupt-4',
          kind: 'mcq',
          bridge: 'Follow-up on that: what is safe before interrupt()?',
          interviewer: 'Which of these is safe to do before the interrupt() call in the same node?',
          options: [
            { text: 'Build the payload from state, a pure computation.', why: 'Correct. Pure, repeatable work is harmless when it runs twice.' },
            { text: 'Insert a row into a database without a key.', why: 'The insert would run twice, creating a duplicate.' },
            { text: 'Send an email to the reviewer.', why: 'The reviewer would receive it twice.' },
            { text: 'Call a billable external API.', why: 'It would be charged twice.' },
          ],
          answerIndex: 0,
        },
        {
          id: 'idr-dbg-interrupt-5',
          kind: 'open',
          bridge: 'Follow-up on that: prove it.',
          interviewer: 'How would you write a test that proves the node is safe across a pause and resume?',
          modelAnswer: `I would inject a counting fake in place of the notifier, run the graph on an in-memory or SQLite checkpointer until it pauses, assert the fake was called once, then resume with Command and a decision on the same thread id, and assert it is still called once in total. On the buggy variant that count is two, so the test fails first.\n\nI would also assert the resumed decision flows through, so the test is not just checking silence.`,
          keyPoints: [
            'Counting fake notifier; run to pause; resume on the same thread_id',
            'Assert total calls equals 1 across pause and resume',
            'Also assert the decision is used',
          ],
          code: { lang: 'python', source: `def test_notification_sent_once_across_pause_and_resume(graph, notifier):
    cfg = {"configurable": {"thread_id": "t1"}}
    graph.invoke({"query": "q"}, cfg)                       # pauses at interrupt
    graph.invoke(Command(resume={"action": "approve"}), cfg)
    assert notifier.calls == 1`, caption: `Illustrative test for the exercise; graph and notifier are fixtures you would define. Command comes from langgraph.types.` },
        },
      ],
      takeaway: 'Anything before interrupt() runs twice on resume; split side effects into an earlier node or make them idempotent. Say you avoided it, not that you hit it.',
    },
  ],
}
