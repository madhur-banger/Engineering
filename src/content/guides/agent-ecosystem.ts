import type { Guide } from '../guide-schema'

export const guide: Guide = {
  "slug": "agent-ecosystem",
  "intro": "This is a map, not a tutorial, and it is a dated one. Everything below was checked in December 2026 against each project's own README, documentation or package index entry, and the field moves fast enough that parts of it will be out of date within months. So the guide spends as much effort on **how to check** as on what I found: a small script that asks the package index for a tool's current version and release date, a fixed set of questions to ask of any framework, and a habit of writing the decision down with the date.\n\nThe syllabus says the priority is \"Reference\", and gives the advice that matters most: learn one provider SDK deeply before touching abstraction layers, pick one stack and go deep, and re-check any specific tool or price before relying on it. For each tool this guide answers the same three questions: what does it abstract, when is plain code simpler, and what is its status today according to its own sources. I ran small offline demos of the three Python frameworks (LangGraph, Pydantic AI, DSPy) against fake models, plus plain-code equivalents, so you can see the size of what is being abstracted. It ends with the \"what to skip for now\" list and the reasons. There are no prices and no benchmark claims here, deliberately: both go stale fastest, and neither tells you which tool to learn.",
  "readingMinutes": 40,
  "sections": [
    {
      "id": "why-a-map",
      "title": "1. Why a map, where it sits, and how I checked",
      "blocks": [
        {
          "type": "p",
          "text": "In \"Agent = Model + Harness\", the ecosystem is the shelf of harness parts other people have built: loops, state machines, typed outputs, prompt optimisers, voice pipelines, trace viewers. The question is never \"which framework is best\". It is \"which part of my harness am I tired of maintaining, and does this tool's version of that part fit\". If you cannot answer that, you are shopping, not engineering. Anthropic's \"Building effective agents\" essay (read December 2026) says it plainly: start by using LLM APIs directly, because many patterns can be implemented in a few lines, and note that frameworks \"often create extra layers of abstraction that can obscure the underlying prompts\" and can make debugging harder. If you do use a framework, understand the code beneath it, since wrong assumptions about what is under the hood are a common source of error."
        },
        {
          "type": "p",
          "text": "The syllabus tags this topic \"Reference\", so there is no study order to follow. Treat it as a lookup you consult when a build decision comes up. The way I verified each entry: I opened its repository README or documentation page and noted what it says about itself, its licence where stated, and its release state; and I queried the Python package index (PyPI) for the latest version and upload date. Where a page redirected somewhere unexpected or did not state something, I say so rather than fill the gap."
        },
        {
          "type": "terms",
          "items": [
            {
              "term": "Provider SDK",
              "meaning": "The client library a model vendor ships to call its API (for example the `anthropic` or `openai` Python packages). It wraps HTTP, auth, streaming and types, and little else."
            },
            {
              "term": "Agent SDK / agent framework",
              "meaning": "A library that supplies the loop, tool dispatch, state and sometimes sessions, guardrails or tracing on top of a model API. It owns the control flow, so your code runs inside it."
            },
            {
              "term": "Orchestration (graph) framework",
              "meaning": "A library where you declare steps and the transitions between them as a graph and the library executes it, often with saved state so a run can pause and resume."
            },
            {
              "term": "Durable execution",
              "meaning": "Running a workflow so that a crash or restart resumes from the last completed step instead of starting over. Done by checkpointing state or by replaying a recorded history."
            },
            {
              "term": "Prompt optimiser",
              "meaning": "A program that searches for better instructions, examples or weights for an LLM program, scoring candidates with a metric you supply. DSPy is the best-known example."
            },
            {
              "term": "Vector store",
              "meaning": "A database that stores embeddings (numeric vectors of meaning) and finds the nearest ones to a query. It can be a Postgres extension or a dedicated system."
            },
            {
              "term": "Trace / span",
              "meaning": "A trace is the record of one request through your system; a span is one timed step within it (a model call, a tool call). Observability tools store and display them."
            },
            {
              "term": "OpenTelemetry (OTel)",
              "meaning": "A vendor-neutral standard and set of libraries for emitting traces, metrics and logs, so the backend can be swapped without re-instrumenting the code."
            },
            {
              "term": "Semantic versioning (semver)",
              "meaning": "A convention where versions are major.minor.patch and a major bump signals breaking changes. A package at `0.x` makes no stability promise at all."
            }
          ]
        },
        {
          "type": "callout",
          "tone": "note",
          "title": "Why this snapshot will age",
          "text": "Every version and date in this guide is a reading from one day in December 2026. The point of recording them is not that you rely on them but that you can see the pace: several of these packages shipped a release within the last week. When you read this later, run the status script in section 9 instead of trusting my table."
        }
      ]
    },
    {
      "id": "what-is-abstracted",
      "title": "2. What a framework abstracts: the plain-code baseline",
      "blocks": [
        {
          "type": "p",
          "text": "Before judging any framework, you need the baseline it competes with. A small agent needs four things: a loop that calls the model and stops on a text answer; a table mapping tool names to functions; state (the message list); and a way to survive a crash. That is about 25 lines. The program below is that baseline, with a scripted `FakeModel` so it runs with no key. It simulates a crash after the tool call and then resumes from a JSON checkpoint file."
        },
        {
          "type": "code",
          "lang": "python",
          "source": "\"\"\"The whole 'framework' for a small agent: a loop, a tool table, a state dict, a checkpoint file.\"\"\"\nimport json, os, sys\n\nclass FakeModel:\n    \"\"\"Scripted: first asks for the lookup tool, then answers using its result.\"\"\"\n    def __call__(self, messages):\n        last = messages[-1]\n        if last[\"role\"] == \"user\":\n            return {\"type\": \"tool_call\", \"name\": \"lookup_order\", \"args\": {\"order_id\": \"A-1001\"}}\n        return {\"type\": \"text\", \"text\": f\"Order A-1001 is {json.loads(last['content'])['status']}.\"}\n\nTOOLS = {\"lookup_order\": lambda order_id: {\"order_id\": order_id, \"status\": \"shipped\"}}\nCKPT = \"state.json\"\n\ndef run(user_msg, model, crash_after_tool=False, max_steps=5):\n    state = json.load(open(CKPT)) if os.path.exists(CKPT) else {\"messages\": [{\"role\": \"user\", \"content\": user_msg}], \"steps\": 0}\n    while state[\"steps\"] < max_steps:\n        out = model(state[\"messages\"])\n        if out[\"type\"] == \"text\":\n            os.remove(CKPT); return out[\"text\"]\n        result = TOOLS[out[\"name\"]](**out[\"args\"])\n        state[\"messages\"].append({\"role\": \"tool\", \"content\": json.dumps(result)})\n        state[\"steps\"] += 1\n        json.dump(state, open(CKPT, \"w\"))          # checkpoint after every side-effecting step\n        if crash_after_tool: raise SystemExit(\"simulated crash\")\n    raise RuntimeError(\"step budget exhausted\")\n\nif __name__ == \"__main__\":\n    if os.path.exists(CKPT): os.remove(CKPT)\n    try: run(\"where is my order?\", FakeModel(), crash_after_tool=True)\n    except SystemExit as e: print(\"process died:\", e, \"| checkpoint on disk:\", open(CKPT).read())\n    print(\"resumed answer:\", run(\"where is my order?\", FakeModel()))",
          "caption": "A complete agent loop, tool table and checkpoint-and-resume in plain Python against a scripted fake model. I ran it. The checkpoint is written after every side-effecting step, which is what makes resumption safe."
        },
        {
          "type": "code",
          "lang": "text",
          "source": "process died: simulated crash | checkpoint on disk: {\"messages\": [{\"role\": \"user\", \"content\": \"where is my order?\"}, {\"role\": \"tool\", \"content\": \"{\\\"order_id\\\": \\\"A-1001\\\", \\\"status\\\": \\\"shipped\\\"}\"}], \"steps\": 1}\nresumed answer: Order A-1001 is shipped.",
          "caption": "Real output. The 'process' died after the tool call; the second run read the checkpoint and finished without calling the tool again."
        },
        {
          "type": "p",
          "text": "Notice what the 25 lines do not give you. There is no concurrency story (two workers resuming the same run), no retention policy for old checkpoints, no schema versioning for the state when you change it, no timers that wake a run next week, no UI to inspect a paused run, and the checkpoint is a local file, so it dies with the machine. Each of those is something a framework or a workflow engine adds, and each is a real need as soon as the system leaves a laptop. That is the honest shape of the trade: frameworks do not do anything you could not write; they have already written, tested and (in the good cases) battle-tested the boring 80 percent."
        },
        {
          "type": "p",
          "text": "So I ask the same questions of every tool below. **What does it abstract**: which of the pieces above does it take over. **What does it cost**: dependencies, concepts to learn, a layer between you and the prompt, and a release cadence you have to follow. **When is plain code simpler**: the situation where the abstraction has not earned its keep. **What is its status**: licence, whether it is maintained, and how fast it moves."
        },
        {
          "type": "table",
          "head": [
            "Question",
            "Why it matters"
          ],
          "rows": [
            [
              "Which piece of my harness does this replace",
              "If the answer is 'none yet', do not adopt it yet."
            ],
            [
              "Can I see the exact prompt and request it sends",
              "Debugging an agent means reading the prompt; a layer that hides it taxes every bug."
            ],
            [
              "What happens to my state if the process dies",
              "Defines whether it is a demo tool or a production one."
            ],
            [
              "How do I test a run without calling a real model",
              "If there is no fake or test model, your CI will be slow and flaky."
            ],
            [
              "How many releases in the last quarter, and are they breaking",
              "High churn plus `0.x` means you will be rewriting adapters."
            ],
            [
              "What does it send out of my process by default",
              "Telemetry, update checks and hosted-service nudges are a security-review item."
            ]
          ],
          "caption": "The five-minute evaluation of any agent tool."
        },
        {
          "type": "callout",
          "tone": "practice",
          "title": "In practice: Anthropic's own advice is to start without a framework",
          "text": "In \"Building effective agents\" (anthropic.com/engineering, read December 2026), the authors recommend starting with direct API calls and increasing complexity only when it clearly improves results; they say frameworks can obscure the underlying prompts and responses and tempt you into complexity you do not need. They do not say frameworks are bad, they say to understand what is beneath them. A reasonable reading for a newcomer: write the loop yourself once (topic 4), then adopt a framework with the loop already understood, so you can tell what it is saving you."
        }
      ]
    },
    {
      "id": "provider-sdks",
      "title": "3. Provider SDKs and agent SDKs: learn one deeply",
      "blocks": [
        {
          "type": "p",
          "text": "The syllabus asks you to learn **one** provider SDK deeply, including its agent SDK, before touching abstraction layers. The reason is leverage: nearly every concept in this roadmap (messages, tool calls, structured output, streaming, caching, extended thinking, batch) is exposed in a provider's own API first, with its own vocabulary. If you know one API well you can read any other in an afternoon, but if you only know a framework's abstraction over three APIs, you do not know what any of them does."
        },
        {
          "type": "p",
          "text": "There are three distinct things people call \"the SDK\", and the Claude documentation is a clean example of the distinction. Its Agent SDK overview (code.claude.com/docs, read December 2026) compares four options by who runs the agent: the **client SDK** gives direct API access and you write the tool loop yourself (or use the beta tool runner); the **Agent SDK** is \"a library that runs the Claude Code binary\", giving you Claude Code's built-in tools, permissions, sessions and hooks inside your own Python or TypeScript process; the **CLI** is the interactive tool; and **Managed Agents** is a hosted harness where Anthropic runs the loop in a managed (or self-hosted) sandbox. So the same vendor offers a spectrum from \"you own the loop\" to \"we own the loop\", and your choice is about how much of the harness you want to own."
        },
        {
          "type": "table",
          "head": [
            "Tool",
            "What it abstracts",
            "Plain code is simpler when",
            "Status as read (Dec 2026)"
          ],
          "rows": [
            [
              "Anthropic client SDK (`anthropic`)",
              "HTTP, auth, streaming, typed responses. You still write the loop.",
              "Never; this is the thing to learn first.",
              "PyPI latest 2.20.0, uploaded 2026-12-10."
            ],
            [
              "Claude Agent SDK (`claude-agent-sdk`)",
              "The Claude Code agent loop, built-in file and shell tools, permissions, hooks, subagents, MCP, sessions.",
              "Your task is a plain tool-calling loop with your own tools and no need for file or shell access.",
              "Docs say it runs the Claude Code binary; renamed from the Claude Code SDK (a migration guide exists). PyPI 0.2.193, 2026-12-11, so pre-1.0."
            ],
            [
              "OpenAI client SDK (`openai`)",
              "Same role for OpenAI's API.",
              "Never; learn it if that is your provider.",
              "PyPI latest 3.69.0, uploaded 2026-12-14."
            ],
            [
              "OpenAI Agents SDK (`openai-agents`)",
              "Agents (instructions plus tools), handoffs, guardrails, sessions, tracing. Docs call it lightweight with few abstractions.",
              "A single agent with a couple of tools, where the loop is easier to read than the SDK's runner.",
              "Docs list non-OpenAI providers via adapters. PyPI 0.27.0, 2026-12-09, so pre-1.0."
            ],
            [
              "Google ADK (`google-adk`)",
              "Agent building, testing and deployment toolkit. Docs say SDKs exist for Python, TypeScript, Go, Java and Kotlin.",
              "You are not on Google Cloud and have no multi-language need.",
              "Docs say it works with nearly any model, with built-in Gemini access. PyPI 2.16.1, 2026-12-10."
            ],
            [
              "Microsoft Agent Framework",
              "Multi-language (Python, .NET) agents and multi-agent workflows. README links migration guides from Semantic Kernel and AutoGen.",
              "You are not a .NET or Azure shop.",
              "README says MIT licence. I did not check a package version."
            ],
            [
              "AutoGen (`autogen-agentchat`)",
              "Multi-agent conversation framework.",
              "Always, for a new project.",
              "Repo README says it is archived, in maintenance mode, and tells new users to start with Microsoft Agent Framework. PyPI latest 0.7.5, 2025-09-30."
            ]
          ],
          "caption": "Provider and agent SDKs. Statuses are what each repository README, documentation page or PyPI entry said when I read it."
        },
        {
          "type": "callout",
          "tone": "warning",
          "title": "Pre-1.0 means the API can change under you",
          "text": "Two of the three agent SDKs above (OpenAI Agents SDK at 0.27.0, Claude Agent SDK at 0.2.193) are below version 1.0 on the package index. That is not a criticism of quality, but semantic versioning gives no stability promise below 1.0, and these packages ship releases weekly. Pin exact versions in your lockfile, read the changelog before upgrading, and write a few characterisation tests so an upgrade that changes behaviour fails loudly."
        },
        {
          "type": "callout",
          "tone": "practice",
          "title": "In practice: a project's own README tells you when it is done",
          "text": "The AutoGen README (github.com/microsoft/autogen, read December 2026) states the project \"has been archived and is no longer actively maintained by Microsoft\", that Microsoft provides no bug fixes, security fixes or new features, and that new users should start with Microsoft Agent Framework. The PyPI entry agrees: the last `autogen-agentchat` upload was 2025-09-30, about 440 days before I checked. Tutorials and blog posts about AutoGen will keep ranking in search for years. Reading the README banner and the last-release date takes thirty seconds and would save you from building on it."
        },
        {
          "type": "p",
          "text": "One boundary worth noting from the Claude docs: the Agent SDK overview carries a note that, unless previously approved, Anthropic does not allow third-party developers to offer claude.ai login or rate limits for their products, including agents built on the SDK, and tells you to use API key authentication. Every vendor SDK sits inside the vendor's terms of service, so read them before you build a product on one, just as you would for any other platform dependency."
        }
      ]
    },
    {
      "id": "graphs-typed-optimise",
      "title": "4. LangGraph, Pydantic AI and DSPy: three different bets",
      "blocks": [
        {
          "type": "p",
          "text": "These three get grouped because the syllabus names them together, but they solve different problems and are rarely interchangeable. **LangGraph** is about control flow and state: a graph of steps with persisted state, so runs can pause for a human and resume. **Pydantic AI** is about types: a typed agent loop whose inputs, tools and outputs are validated Python objects. **DSPy** is about optimisation: you describe the task as a program with typed signatures and let an optimiser search for the prompts or weights."
        },
        {
          "type": "p",
          "text": "**LangGraph.** Its repository describes it as \"a low-level orchestration framework for building, managing, and deploying long-running, stateful agents\", lists durable execution (agents survive failures and pick up where they stopped), human-in-the-loop (inspect and modify state during a run) and memory, says it can be used without LangChain, and is MIT licensed. The package index shows 1.3.3 uploaded 2026-12-12 and a separate checkpoint package for Postgres and for SQLite. When I installed it in a clean environment it pulled in `langchain-core` as a dependency but not the `langchain` package itself, so 'without LangChain' is true in the sense the README means, and false if you mean 'no LangChain code on disk'. Below is the same job as the plain agent, with a human-approval gate: a two-step graph that pauses on `interrupt`, persists its state, and resumes when a decision arrives."
        },
        {
          "type": "code",
          "lang": "python",
          "source": "from typing import TypedDict\nfrom langgraph.graph import StateGraph, START, END\nfrom langgraph.checkpoint.memory import InMemorySaver\nfrom langgraph.types import interrupt, Command\n\nclass State(TypedDict):\n    order_id: str\n    status: str\n    approved: bool\n\ndef lookup(state: State) -> dict:\n    return {\"status\": \"shipped\"}\n\ndef approve_refund(state: State) -> dict:\n    decision = interrupt({\"question\": f\"Refund order {state['order_id']}?\"})  # pauses the graph, persists state\n    return {\"approved\": decision == \"yes\"}\n\ng = StateGraph(State)\ng.add_node(\"lookup\", lookup); g.add_node(\"approve\", approve_refund)\ng.add_edge(START, \"lookup\"); g.add_edge(\"lookup\", \"approve\"); g.add_edge(\"approve\", END)\napp = g.compile(checkpointer=InMemorySaver())\n\ncfg = {\"configurable\": {\"thread_id\": \"t1\"}}\nfirst = app.invoke({\"order_id\": \"A-1001\", \"status\": \"\", \"approved\": False}, cfg)\nprint(\"paused with:\", first[\"__interrupt__\"][0].value)\nprint(\"saved state:\", app.get_state(cfg).values, \"| next:\", app.get_state(cfg).next)\nfinal = app.invoke(Command(resume=\"yes\"), cfg)\nprint(\"after human says yes:\", final)",
          "caption": "A LangGraph graph with a checkpointer and a human-in-the-loop `interrupt`, run offline (no model needed for this demo). `InMemorySaver` keeps state only in this process; a real deployment would use a persistent checkpointer such as the Postgres or SQLite packages."
        },
        {
          "type": "code",
          "lang": "text",
          "source": "paused with: {'question': 'Refund order A-1001?'}\nsaved state: {'order_id': 'A-1001', 'status': 'shipped', 'approved': False} | next: ('approve',)\nafter human says yes: {'order_id': 'A-1001', 'status': 'shipped', 'approved': True}",
          "caption": "Real output. The run stops at the approval step with its state saved (`next: ('approve',)`), then continues from exactly there when resumed with `Command(resume=\"yes\")`."
        },
        {
          "type": "p",
          "text": "That pause-and-resume with a human gate is the honest case for LangGraph. In plain code you would have to build the state store, the 'where am I' marker and the resume path yourself (the checkpoint demo in section 2 is the seed of that). If your agent is a single loop that completes in seconds with no approvals, a graph adds concepts (state schema, reducers, nodes, edges, checkpoints) for no benefit, and it is the case where plain code is simpler. For long-running work where durability is the main requirement, also compare against a workflow engine (topic 13), because a graph library that persists to a database is a lighter promise than a replay-based engine."
        },
        {
          "type": "callout",
          "tone": "example",
          "title": "Worked example: the five questions applied to LangGraph",
          "text": "Take the table from section 2 and fill it from what I observed. Which piece does it replace: the pause, state-saving and resume logic (the demo needed no hand-written store). Can I see the prompt: in my demo there was no model call at all, so this is unanswered; with a real model node you write the call yourself and can log it, which is a point in its favour over frameworks that build the prompt for you. What happens to state on a crash: with `InMemorySaver` it is lost with the process, so the demo proves the control flow, not durability; the Postgres and SQLite checkpoint packages exist on the index for that. How do I test without a real model: the graph runs with plain Python nodes, as in the demo. Release pace: 294 releases in total, the latest two days old, so expect to upgrade often. Egress and telemetry: I did not check this one, so it stays open. Result: three answered, one answered partly, one open. That is a typical outcome and it tells you exactly what to test before adopting."
        },
        {
          "type": "p",
          "text": "**Pydantic AI.** The repository describes a Python AI SDK with a typed agent loop, structured outputs, typed dependency injection and tools, model switching by string with fallback to another model on provider failure, MCP support, durable execution via integrations (it names Temporal, DBOS and Prefect), and a companion evals package. It is MIT licensed, and the package index shows 2.81.0 uploaded 2026-12-11. It ships a `TestModel` that returns canned output, which is how I ran it without a key."
        },
        {
          "type": "code",
          "lang": "python",
          "source": "from pydantic import BaseModel\nfrom pydantic_ai import Agent\nfrom pydantic_ai.models.test import TestModel\n\nclass Triage(BaseModel):\n    intent: str\n    urgent: bool\n\nagent = Agent(TestModel(custom_output_args={\"intent\": \"refund\", \"urgent\": True}), output_type=Triage,\n              instructions=\"Classify the message.\")\nres = agent.run_sync(\"charge me wrongly on 5521, reverse it\")\nprint(type(res.output).__name__, res.output)\nprint(\"usage:\", res.usage)",
          "caption": "A Pydantic AI agent whose output is validated against a `Triage` model, driven by the library's `TestModel` with canned output. I ran it. A real model id would replace `TestModel(...)`."
        },
        {
          "type": "code",
          "lang": "text",
          "source": "Triage intent='refund' urgent=True\nusage: RunUsage(input_tokens=57, output_tokens=6, requests=1)",
          "caption": "Real output. The result is a typed `Triage` object, not a string to parse. (My first run printed a banner, so I set the environment variables the banner itself named to suppress it.)"
        },
        {
          "type": "callout",
          "tone": "practice",
          "title": "In practice: read what a library does when you import it",
          "text": "My first run of Pydantic AI 2.81.0 printed a banner that advertised its sibling observability product and said it \"checks for updates daily from the next run\", and named two environment variables, `PYDANTIC_AI_NO_BANNER` and `PYDANTIC_AI_NO_VERSION_CHECK`, to turn those off. It also emitted a deprecation warning because I had called `usage()` as a method when it is now a property. Neither is a defect. They are the normal texture of a fast-moving library: a hosted-service nudge, an update check you may not want in a locked-down environment, and API changes that arrive as warnings. For production, find out what each dependency does at import time and at startup, and check it against your egress rules."
        },
        {
          "type": "p",
          "text": "Plain code is simpler than Pydantic AI when you only need structured output from one call: use the provider's structured-output feature or a Pydantic model with validate-and-retry directly (topic 2). The framework earns its place when you have several tools with typed dependencies, want to swap providers behind a stable interface, or want its eval and durable-execution integrations."
        },
        {
          "type": "p",
          "text": "**DSPy.** Its repository calls it \"the framework for programming—rather than prompting—language models\", MIT licensed, with the package index showing 3.5.0 on 2026-11-10. The abstraction is the **signature**: you declare inputs and outputs (`message -> intent`) and a module, and the library builds the prompt. The reason to adopt it is the **optimiser**: per its documentation, an optimiser takes your program, a metric and a few training inputs (it says this may be as few as 5 or 10 examples), and tunes the prompts or the model weights to maximise the metric, with options including `BootstrapFewShot`, `MIPROv2`, `GEPA` and `BootstrapFinetune`."
        },
        {
          "type": "code",
          "lang": "python",
          "source": "import dspy\nfrom dspy.utils.dummies import DummyLM\n\ndspy.configure(lm=DummyLM([{\"intent\": \"refund\"}]))\nclassify = dspy.Predict(\"message -> intent\")          # a typed signature, not a prompt string\nprint(classify(message=\"reverse the charge on 5521\").intent)\nprint(\"optimisable predictors:\", [n for n, _ in classify.named_predictors()])",
          "caption": "A DSPy signature and predictor against its own `DummyLM`, run offline. This shows the abstraction (a signature, not a prompt string) but not optimisation, which needs a real model, a metric and data."
        },
        {
          "type": "code",
          "lang": "text",
          "source": "refund\noptimisable predictors: ['self']",
          "caption": "Real output. The predictor is a discoverable, optimisable unit."
        },
        {
          "type": "p",
          "text": "DSPy's value depends entirely on having a **metric and a dataset**. Without an eval set (topic 8) there is nothing to optimise against, and it becomes a verbose way to write a prompt. With one, it is a principled alternative to hand-tweaking prompts, and its fine-tuning optimiser connects to the previous topic: the same metric that tunes prompts can decide whether weights are worth tuning. Plain code is simpler for a single prompt you rarely change, and where the prompt wording itself is the product you want to read and own."
        }
      ]
    },
    {
      "id": "voice-retrieval-obs",
      "title": "5. Voice, retrieval and observability",
      "blocks": [
        {
          "type": "p",
          "text": "**Voice agents** (topic 17) have a pipeline structure that general agent frameworks do not cover: audio in, speech-to-text, the model, text-to-speech, audio out, with interruptions and turn-taking in real time. Two open-source Python frameworks are the common starting points. **Pipecat** describes itself as an open-source Python framework for real-time voice and multimodal conversational agents, with transports including Daily, LiveKit, SmallWebRTC and WebSocket, many speech-to-text, LLM, text-to-speech and speech-to-speech providers, and a BSD-2-Clause licence. **LiveKit Agents** describes realtime voice agents as \"programmable participants that run on servers\", with a pipeline of speech-to-text, LLM and text-to-speech or realtime model APIs, a transformer-based turn-detection model, telephony support and MCP tool integration; the framework is Apache-2.0 while the turn-detection models are under the separate LiveKit Model License. The package index shows `pipecat-ai` 1.18.0 (2026-12-05) and `livekit-agents` 1.9.2 (2026-12-10)."
        },
        {
          "type": "p",
          "text": "What they abstract that plain code cannot easily match: real-time audio streaming, voice-activity and turn detection, interruption handling and transport (WebRTC or telephony). Those are hard, so for voice the right default is to adopt one of the two rather than write your own. What they do not abstract: your agent logic, tool design and evals, which are the same as everywhere else. The syllabus advice to avoid vendor-specific voice platforms until you understand the underlying pipeline is sound: build one pipeline in an open framework, measure its latency per stage, and then you can judge a hosted platform on evidence."
        },
        {
          "type": "p",
          "text": "**Retrieval** (topic 11). The syllabus ordering is: your database's built-in vector support first, a dedicated vector database when you outgrow it. For Postgres that is **pgvector**, an open-source extension that stores vectors beside your other data. Its README lists `vector`, `halfvec`, `bit` and `sparsevec` types, L2, inner-product, cosine and L1 distances, exact search as the default with perfect recall, and approximate HNSW and IVFFlat indexes that trade recall for speed (HNSW with a better speed-recall trade-off but slower builds and more memory). It also warns that approximate indexes combined with filters can return fewer results than you asked for, and suggests partial indexes, partitioning or materialised CTEs. That filtering caveat is a good example of something a vendor comparison page will not tell you, and which you only find by reading the README."
        },
        {
          "type": "code",
          "lang": "sql",
          "source": "-- From the pgvector README (read December 2026). NOT EXECUTED here: needs a Postgres with the extension.\nCREATE EXTENSION vector;\nCREATE TABLE items (id bigserial PRIMARY KEY, embedding vector(3));\nINSERT INTO items (embedding) VALUES ('[1,2,3]'), ('[4,5,6]');\nSELECT * FROM items ORDER BY embedding <-> '[3,1,2]' LIMIT 5;   -- <-> is L2 distance",
          "caption": "Nearest-neighbour search in plain SQL. If your corpus is thousands to low millions of chunks and you already run Postgres, this plus a metadata filter is the baseline a dedicated vector database has to beat."
        },
        {
          "type": "p",
          "text": "I did not open the documentation of any specific dedicated vector database for this guide, so I do not recommend one. The decision rule is the useful part: stay in Postgres until you can show, on your own retrieval eval set, a specific shortfall in recall, latency at your scale, or operational features that a separate system fixes."
        },
        {
          "type": "p",
          "text": "**Observability** (topic 9). The tools to know are Langfuse, Phoenix and LangSmith, plus OpenTelemetry as the neutral layer. From their own pages: **Langfuse** is an \"open source AI engineering platform\" covering tracing, prompt management, evaluations and metrics, MIT licensed apart from its `ee` folders, built on OpenTelemetry, available as a cloud service or self-hosted via Docker Compose, Kubernetes or Terraform templates, and its README says it has been part of ClickHouse since January 2026. **Arize Phoenix** is open-source AI observability and evaluation built on OpenTelemetry and the OpenInference project, self-hostable with `pip install arize-phoenix` and `phoenix serve`, under the Elastic License 2.0 (not an OSI open-source licence, which matters if you plan to offer it as a service). **LangSmith** offers tracing, evaluation datasets, dashboards, alerts and feedback, lists integrations beyond LangChain (OpenAI, Anthropic, CrewAI, Vercel AI SDK, Pydantic AI), and offers cloud, hybrid and self-hosted options; the page I read did not mention OpenTelemetry, so check that if it matters to you."
        },
        {
          "type": "p",
          "text": "The reason to learn OpenTelemetry regardless of backend is that the spans are the portable part. OpenTelemetry's semantic conventions for generative AI define spans, metrics and events for model clients, agents and MCP; at the time of reading, the conventions page was a relocation notice pointing to a dedicated repository, and I could not confirm a stability level from what I read, so verify whether a given convention is stable or still in development before depending on attribute names. Underneath all the products, an LLM trace is simple, and you can see it in a few lines."
        },
        {
          "type": "code",
          "lang": "python",
          "source": "\"\"\"What every observability tool ingests, in 15 lines: a span per step with ids, timing and attributes.\"\"\"\nimport json, time, uuid, functools\nTRACE_ID = uuid.uuid4().hex[:8]\ndef span(name):\n    def deco(fn):\n        @functools.wraps(fn)\n        def wrapper(*a, **kw):\n            t0 = time.perf_counter(); status = \"ok\"\n            try: return fn(*a, **kw)\n            except Exception: status = \"error\"; raise\n            finally:\n                print(json.dumps({\"trace\": TRACE_ID, \"span\": name, \"ms\": round((time.perf_counter()-t0)*1000, 3), \"status\": status}))\n        return wrapper\n    return deco\n\n@span(\"tool.lookup_order\")\ndef lookup_order(order_id): return {\"status\": \"shipped\"}\n@span(\"agent.run\")\ndef run(): return lookup_order(\"A-1001\")\nrun()",
          "caption": "A span-per-step decorator in plain Python: ids, timing and status. Every tracing backend ingests a richer version of this record. I ran it."
        },
        {
          "type": "code",
          "lang": "text",
          "source": "{\"trace\": \"<id>\", \"span\": \"tool.lookup_order\", \"ms\": 0.001, \"status\": \"ok\"}\n{\"trace\": \"<id>\", \"span\": \"agent.run\", \"ms\": 0.025, \"status\": \"ok\"}",
          "caption": "Real output (trace id redacted, millisecond figures are from my machine). Inner spans finish before outer ones; a backend reconstructs the tree from parent ids you would add."
        },
        {
          "type": "callout",
          "tone": "practice",
          "title": "In practice: a tool being open source is not the same as its licence being permissive",
          "text": "The three observability tools differ in licence in a way that decides whether you can embed or resell them: Langfuse's README says MIT except for `ee` folders, Phoenix's says Elastic License 2.0 with portions of the code patent-protected, and LangSmith is a vendor product with cloud, hybrid and self-hosted options. All three can be run by you for your own application. If your agency builds a hosted product for clients that includes the tracing UI, read the licence text, not the badge. I read the README summaries; I did not read full licence texts, so that step is yours."
        }
      ]
    },
    {
      "id": "coding-agents",
      "title": "6. Coding agents as study objects",
      "blocks": [
        {
          "type": "p",
          "text": "The syllabus says to use coding agents daily and also to study them, because \"studying how they handle context, tools and permissions is a free education in harness design\". That is the best-value item in this map. These are mature harnesses, used by many people, and parts of them are documented or open source. Reading how one decides what goes into context, what a tool is allowed to do, and when it asks you first is a faster way to learn harness design than reading framework tutorials."
        },
        {
          "type": "p",
          "text": "What the sources I opened say. **Claude Code** (docs, read December 2026) describes itself as an agentic coding tool that reads your codebase, edits files, runs commands and integrates with your tools, available in terminal, IDE, desktop and browser. The docs describe a project instruction file (`CLAUDE.md`, read at the start of every session; the docs also say that if a repository already has an `AGENTS.md` for other coding agents, Claude Code can read that in place of a `CLAUDE.md`), skills for repeatable workflows, hooks (shell commands before or after actions), subagents, MCP connections, scheduled tasks, and a permissions model. Those are exactly the harness features this roadmap teaches: instructions in context, tool permissioning, lifecycle hooks, delegation and a tool protocol. **OpenAI Codex CLI** is described in its repository as a lightweight coding agent that runs in your terminal, licensed Apache-2.0, installable through a script, npm, Homebrew or release binaries; since it is open source you can read the code. **aider** describes itself as AI pair programming in your terminal, Apache-2.0, with a repository map of your codebase for large projects and automatic git commits so each AI edit is reviewable and undoable."
        },
        {
          "type": "p",
          "text": "**Cursor** is the editor-based member of this group. I could not verify anything about it from its own documentation: the docs URL I requested redirected to an unrelated host, so treat any claim about Cursor as unchecked here and read its current documentation directly."
        },
        {
          "type": "table",
          "head": [
            "Harness question",
            "Where to look",
            "What you learn"
          ],
          "rows": [
            [
              "What goes into context at the start",
              "Claude Code's instruction-file and memory docs; aider's repo map",
              "Static instructions versus a computed summary of the codebase, and what each costs in tokens."
            ],
            [
              "Which actions need approval",
              "Claude Code permissions and hooks docs; Codex CLI source",
              "A concrete, working allow/ask/deny design, and where deterministic hooks beat model judgement."
            ],
            [
              "How work is delegated",
              "Claude Code subagents docs; the Agent SDK's agent-loop page",
              "Context isolation: a subagent explores in its own window and returns a summary."
            ],
            [
              "How edits are made reviewable",
              "aider's git integration",
              "Commit-per-edit as an undo mechanism, a pattern you can copy into your own agent."
            ],
            [
              "How tools are extended",
              "MCP integration in Claude Code and the Agent SDK",
              "Tool protocol as the extension point instead of bespoke integrations."
            ]
          ],
          "caption": "A reading list that turns daily tool use into harness-design study."
        },
        {
          "type": "callout",
          "tone": "example",
          "title": "Worked example: a one-hour harness study",
          "text": "Pick one behaviour of the tool you use daily and trace it. Say: why did it ask permission before running a command. Step 1: find the permission rules in the docs and note the three outcomes (allowed automatically, needs approval, denied). Step 2: find the hook that can intercept the same action and note that it runs your code deterministically instead of relying on the model. Step 3: write down, in your own harness's terms, which of those layers you already have (probably none beyond a system-prompt rule) and which one you would add first. Step 4: implement that one in your from-scratch agent and write a test where the model tries the forbidden action. The deliverable is a four-line note and a test, and you have learned more about permission design than from an hour of framework tutorials."
        },
        {
          "type": "p",
          "text": "Using these tools well is a skill in itself, and the docs are the best material for it. The practices worth building: keep the instruction file short and specific, put verification (tests, linters) where the agent can run it, review diffs rather than trusting summaries, and treat the agent's access as a security boundary (Vertical 1 thinking: least privilege, no secrets in prompts, and approval for risky actions). If you work on client sites, remember that the instruction file and the permission settings are part of the project and belong in version control and in review."
        }
      ]
    },
    {
      "id": "decision-and-status",
      "title": "7. Choosing, and checking status instead of trusting me",
      "blocks": [
        {
          "type": "p",
          "text": "Put the pieces together as a decision procedure. Start from a symptom in your own harness, not from a tool name."
        },
        {
          "type": "table",
          "head": [
            "If your pain is...",
            "Consider",
            "Check before adopting"
          ],
          "rows": [
            [
              "Loop, tools and state are fine but runs cannot pause for a person or survive restarts",
              "LangGraph, or a workflow engine (topic 13)",
              "A persistent checkpointer for your database, and a way to test paused runs"
            ],
            [
              "Strings parsed from model output keep breaking",
              "Structured outputs from the provider, or Pydantic AI",
              "Does it expose the raw request, and does it have a test model"
            ],
            [
              "Prompt wording changes help in one case and hurt in another",
              "An eval set first; then DSPy",
              "Do you have a metric and at least dozens of examples"
            ],
            [
              "You need file edits, shell and a sandbox for an agent",
              "Claude Agent SDK or another coding-agent harness",
              "Pre-1.0 versions, vendor terms, and your sandbox plan (topic 16)"
            ],
            [
              "Voice latency and interruption handling",
              "Pipecat or LiveKit Agents",
              "Per-stage latency on your network, and the licence of the turn-detection model"
            ],
            [
              "Traces needed across a multi-step run",
              "Emit OpenTelemetry spans, pick a backend second",
              "Licence, self-host story, and whether prompts and PII leave your boundary"
            ],
            [
              "Semantic search over documents",
              "pgvector first",
              "Recall and latency on your own eval set, with your filters applied"
            ]
          ],
          "caption": "A decision aid. The right-hand column is the part people skip."
        },
        {
          "type": "p",
          "text": "The status check should be a habit, not a one-off. The script below asks the package index for the latest release of each package and flags anything not updated in 180 days. It does not tell you whether a tool is good, only whether it is alive and how fast it moves, which are the two facts a README will not give you reliably. It needs network access and reads a public JSON endpoint."
        },
        {
          "type": "code",
          "lang": "python",
          "source": "\"\"\"Re-check a tool's pulse from the package index instead of trusting a blog post.\"\"\"\nimport json, sys, urllib.request, datetime as dt\n\nPKGS = [\"langgraph\", \"pydantic-ai\", \"dspy\", \"pipecat-ai\", \"livekit-agents\", \"langfuse\",\n        \"arize-phoenix\", \"openai-agents\", \"claude-agent-sdk\", \"google-adk\", \"autogen-agentchat\"]\ntoday = dt.date(2026, 12, 14)\nfor p in PKGS:\n    d = json.load(urllib.request.urlopen(f\"https://pypi.org/pypi/{p}/json\"))\n    v = d[\"info\"][\"version\"]\n    when = dt.date.fromisoformat(d[\"releases\"][v][0][\"upload_time\"][:10])\n    flag = \"STALE?\" if (today - when).days > 180 else \"active\"\n    n = len(d[\"releases\"])\n    print(f\"{p:20s} latest={v:10s} released={when} age_days={(today-when).days:4d} total_releases={n:4d} {flag}\")",
          "caption": "A status check against the PyPI JSON API. The 180-day threshold is my arbitrary choice; tune it. I ran it on 2026-12-14."
        },
        {
          "type": "code",
          "lang": "text",
          "source": "langgraph            latest=1.3.3      released=2026-12-12 age_days=   2 total_releases= 294 active\npydantic-ai          latest=2.81.0     released=2026-12-11 age_days=   3 total_releases= 375 active\ndspy                 latest=3.5.0      released=2026-11-10 age_days=  34 total_releases= 112 active\npipecat-ai           latest=1.18.0     released=2026-12-05 age_days=   9 total_releases= 121 active\nlivekit-agents       latest=1.9.2      released=2026-12-10 age_days=   4 total_releases= 236 active\nlangfuse             latest=5.3.0      released=2026-12-02 age_days=  12 total_releases= 563 active\narize-phoenix        latest=23.0.0     released=2026-12-11 age_days=   3 total_releases= 721 active\nopenai-agents        latest=0.27.0     released=2026-12-09 age_days=   5 total_releases= 129 active\nclaude-agent-sdk     latest=0.2.193    released=2026-12-11 age_days=   3 total_releases= 165 active\ngoogle-adk           latest=2.16.1     released=2026-12-10 age_days=   4 total_releases= 104 active\nautogen-agentchat    latest=0.7.5      released=2025-09-30 age_days= 440 total_releases=  54 STALE?",
          "caption": "Real output from that run. Ten of eleven packages shipped within the last 34 days; `autogen-agentchat` last shipped 440 days ago, which matches the archive notice in its README."
        },
        {
          "type": "callout",
          "tone": "example",
          "title": "Worked example: reading that table",
          "text": "DSPy is the quietest of the active tools (34 days since a release, 112 releases in total) and Phoenix the busiest by count (721 releases). A high release count with a major version of 23 (Phoenix) or 5 (Langfuse) tells you the project makes breaking changes regularly and bumps the major version when it does, so plan on pinned versions and an upgrade routine. Pipecat at 1.18.0, LiveKit Agents at 1.9.2 and LangGraph at 1.3.3 have crossed 1.0. The OpenAI Agents SDK (0.27.0) and Claude Agent SDK (0.2.193) have not. None of this ranks quality; it tells you how much upgrade work to budget."
        },
        {
          "type": "p",
          "text": "Record the decision, because in six months you will not remember why. A short record per adopted tool is enough, and it doubles as the thing you re-check when the tool changes."
        },
        {
          "type": "code",
          "lang": "yaml",
          "source": "# decisions/orchestration.yaml  (schematic template; fill from your own evidence)\ntool: langgraph\ndecided_on: 2026-12-14\nproblem: runs must pause for human approval and resume after a restart\nalternatives_considered: [plain loop + json checkpoint, workflow engine]\nwhy_not_plain: need multi-process resume and an inspectable paused-run state\nversion_pinned: \"1.3.3\"           # from the lockfile, not from memory\nlicence: MIT                      # as stated in its README on the decision date\negress_checked: true              # telemetry and update checks reviewed\nrevisit_when:\n  - a release changes the checkpoint schema\n  - no release for 180 days\n  - we drop human approval from the product",
          "caption": "A decision record. The 'revisit_when' field is what turns a one-off choice into maintainable engineering."
        }
      ]
    },
    {
      "id": "stay-current",
      "title": "8. How to stay current without drowning",
      "blocks": [
        {
          "type": "p",
          "text": "The syllabus advice is to follow a few primary sources, not every headline, and to re-check any specific tool or price before relying on it. Here is a concrete version. **Provider engineering blogs and docs changelogs** for the one or two vendors you build on: they announce API changes, deprecations and retirement dates first, and changelogs are where breaking changes actually live. **The repositories' release notes** for the dozen packages you depend on, via GitHub release notifications or a weekly look at the status script. **The AI Engineer conference talks**: its site says talk videos are free on YouTube with transcripts, and lists upcoming flagship events (AI Engineer Europe in London, February 17 to 19, 2027, and the World's Fair in San Francisco, June 29 to July 1, 2027, as read December 2026). **A handful of practitioners** who publish what they measured. Prefer posts that include a repository or a number you can check."
        },
        {
          "type": "p",
          "text": "A useful rule: believe a claim in proportion to how cheaply you can verify it yourself. A new package's README claim is verified in ten minutes with a fake model and a test. A vendor's quality claim is verified on your own eval set. A claim about a ranking or a benchmark is rarely verifiable by you and rarely matters to your product, which is part of why this guide has none."
        },
        {
          "type": "callout",
          "tone": "practice",
          "title": "In practice: the model and API menu is part of the ecosystem, and it moves",
          "text": "Two things I read this week show the pace. OpenAI's optimisation guide said new fine-tuning jobs could be created until December 15, 2026 for eligible customers if the base model remains available, so the menu has an expiry date written into the docs. The Claude documentation redirected between hostnames several times during my research (older docs domains now forward to newer ones), which broke bookmarks and any tutorial that linked deep into old URLs. Neither is dramatic, but both are why the syllabus says to re-check before relying. Keep your own notes dated, and link to the stable documentation index rather than to a deep page."
        },
        {
          "type": "list",
          "items": [
            "**Weekly (15 minutes):** run the status script; skim release notes for anything you depend on; read one provider changelog.",
            "**Monthly (an hour):** try one new thing against a fake model and your eval set; delete anything you adopted and no longer use.",
            "**On adoption:** write the decision record, pin the version, run the five-minute evaluation from section 2.",
            "**On upgrade:** read the changelog, run your eval set and a few characterisation tests, and upgrade deliberately rather than by an automatic bump."
          ]
        }
      ]
    },
    {
      "id": "skip-list",
      "title": "9. What to skip for now, with reasons, and what to remember",
      "blocks": [
        {
          "type": "p",
          "text": "The syllabus lists five things to skip. The reasons matter more than the list, because the reason tells you when the answer changes."
        },
        {
          "type": "table",
          "head": [
            "Skip for now",
            "Reason",
            "It stops being a skip when"
          ],
          "rows": [
            [
              "Transformer mathematics and training from scratch",
              "Useful curiosity with low immediate return. Application work does not need it, and the mental model in topic 1 is enough.",
              "You move into model research, or want to read training papers without hand-waving."
            ],
            [
              "Framework-hopping",
              "Each switch costs weeks, and what transfers is the concepts (loop, state, tools, evals), which you already own. Pick one stack and go deep.",
              "A concrete requirement, such as durable pause-and-resume, is unmet by your stack and you can name it."
            ],
            [
              "Multi-agent architectures before a solid single agent with evals",
              "More agents multiply failure modes and cost; without evals you cannot tell if the second agent helped.",
              "A single agent with evals plateaus for a reason you can attribute to context size or tool overload."
            ],
            [
              "Fine-tuning before prompting, retrieval and tools are exhausted",
              "It changes behaviour, not knowledge, and you cannot judge it without an eval set. See the previous guide.",
              "A narrow, high-volume task where a measured baseline shows a small model could do it cheaper or privately."
            ],
            [
              "Vendor-specific voice platforms before the pipeline is understood",
              "You cannot judge a hosted platform's latency or turn-taking claims if you have never measured your own pipeline.",
              "You have built one pipeline in an open framework and know your per-stage latency."
            ]
          ],
          "caption": "The syllabus skip list, with reasons and exit conditions."
        },
        {
          "type": "p",
          "text": "Two additions of my own, flagged as opinion. First, I would also skip **reading framework comparison posts as a substitute for building**. Their conclusions age fastest and they rarely say what the author measured. Second, I would skip **collecting frameworks I have not read the source of**: the packages I saw on the index but did not open here (for example CrewAI and LlamaIndex, which showed recent releases) may be excellent, but I have nothing verified to say about them, and that gap is itself the advice: do not adopt what you cannot explain."
        },
        {
          "type": "p",
          "text": "**Connections.** Vertical 1 supplies the questions that make this map useful: licence and supply-chain review for every dependency, egress and telemetry review, least privilege for anything an agent can touch, and reliability patterns for the pause-and-resume and retry behaviour you would otherwise buy. Vertical 3 supplies the evals and graders that decide whether any tool, optimiser or tuned model is an improvement. For the Deep Research Agent and Verity builds, the sensible stack is one provider SDK, a plain loop you understand, a trace store, Postgres with pgvector for retrieval, and a graph or workflow library only at the point where a specific durability or approval requirement appears."
        },
        {
          "type": "callout",
          "tone": "note",
          "title": "If you only remember five things",
          "text": "1. Learn one provider SDK deeply and write the agent loop yourself once; every framework is judged against that baseline. 2. For every tool ask what it abstracts, what it costs, when plain code is simpler and what its status is, and answer the last one from the repository and package index, not from a blog post. 3. LangGraph is for pause, resume and human gates, Pydantic AI is for typed loops and outputs, DSPy is for optimising against a metric, and none of them helps without the eval set and the harness understanding behind it. 4. Treat packages below 1.0 and anything that moves weekly as a pinned, upgrade-by-decision dependency, and note what a library does at import time before it reaches production. 5. Study the coding agents you use daily as harness designs, keep dated decision records, and re-check any specific tool before relying on it."
        }
      ]
    }
  ],
  "sources": [
    {
      "title": "Anthropic: Building effective agents",
      "url": "https://www.anthropic.com/engineering/building-effective-agents",
      "note": "Read: advice to start with direct API calls and the warning that frameworks can obscure prompts and responses."
    },
    {
      "title": "Anthropic: Writing tools for agents",
      "url": "https://www.anthropic.com/engineering/writing-tools-for-agents",
      "note": "Read: prototype tools, evaluate on realistic multi-call tasks, iterate with held-out data."
    },
    {
      "title": "Claude Agent SDK overview",
      "url": "https://code.claude.com/docs/en/agent-sdk/overview",
      "note": "Read: client SDK vs Agent SDK vs CLI vs Managed Agents, capabilities, migration from the Claude Code SDK, auth note."
    },
    {
      "title": "Claude Code overview",
      "url": "https://code.claude.com/docs/en/overview",
      "note": "Read: surfaces, CLAUDE.md and AGENTS.md handling, skills, hooks, subagents, MCP, scheduled tasks."
    },
    {
      "title": "OpenAI Agents SDK documentation",
      "url": "https://openai.github.io/openai-agents-python/",
      "note": "Read: primitives (agents, handoffs, guardrails, sessions, tracing), non-OpenAI provider adapters."
    },
    {
      "title": "Google Agent Development Kit (ADK)",
      "url": "https://adk.dev/",
      "note": "Read: description, SDK languages, model support and deployment targets. Reached via redirect from google.github.io/adk-docs."
    },
    {
      "title": "Microsoft Agent Framework repository",
      "url": "https://github.com/microsoft/agent-framework",
      "note": "Read: self-description, Python and .NET, migration guides from Semantic Kernel and AutoGen, MIT licence."
    },
    {
      "title": "AutoGen repository",
      "url": "https://github.com/microsoft/autogen",
      "note": "Read: archived and maintenance-mode notice and the pointer to Microsoft Agent Framework."
    },
    {
      "title": "LangGraph repository",
      "url": "https://github.com/langchain-ai/langgraph",
      "note": "Read: low-level orchestration framework, durable execution, human-in-the-loop, memory, MIT, usable without LangChain."
    },
    {
      "title": "Pydantic AI repository",
      "url": "https://github.com/pydantic/pydantic-ai",
      "note": "Read: typed agent loop, model-agnostic, durable execution integrations, MCP, evals, MIT."
    },
    {
      "title": "DSPy repository",
      "url": "https://github.com/stanfordnlp/dspy",
      "note": "Read: self-description and MIT licence; research citations including GEPA."
    },
    {
      "title": "DSPy optimizers documentation (source markdown)",
      "url": "https://github.com/stanfordnlp/dspy/blob/main/docs/docs/learn/optimization/optimizers.md",
      "note": "Read: what an optimiser takes, the list of optimisers, which to use by data size."
    },
    {
      "title": "Pipecat repository",
      "url": "https://github.com/pipecat-ai/pipecat",
      "note": "Read: real-time voice and multimodal agents framework, transports, services, BSD-2-Clause."
    },
    {
      "title": "LiveKit Agents repository",
      "url": "https://github.com/livekit/agents",
      "note": "Read: realtime voice agents, pipeline, turn detection, telephony, MCP, Apache-2.0 with a separate model licence."
    },
    {
      "title": "pgvector repository",
      "url": "https://github.com/pgvector/pgvector",
      "note": "Read: vector types, distances, exact versus approximate search, HNSW and IVFFlat, filtering caveat, SQL example."
    },
    {
      "title": "Langfuse repository",
      "url": "https://github.com/langfuse/langfuse",
      "note": "Read: open-source LLM engineering platform, MIT except ee folders, OpenTelemetry-based, self-host options, ClickHouse note."
    },
    {
      "title": "Arize Phoenix repository",
      "url": "https://github.com/Arize-ai/phoenix",
      "note": "Read: tracing and evaluation on OpenTelemetry and OpenInference, Elastic License 2.0, self-host commands."
    },
    {
      "title": "LangSmith documentation",
      "url": "https://docs.langchain.com/langsmith/home",
      "note": "Read: observability, evaluation, integrations beyond LangChain, cloud/hybrid/self-hosted options."
    },
    {
      "title": "OpenTelemetry GenAI semantic conventions repository",
      "url": "https://github.com/open-telemetry/semantic-conventions-genai",
      "note": "Read: scope (client spans, metrics, events, MCP); stability status was not stated on the page I read."
    },
    {
      "title": "OpenAI Codex CLI repository",
      "url": "https://github.com/openai/codex",
      "note": "Read: terminal coding agent, Apache-2.0, install methods."
    },
    {
      "title": "aider repository",
      "url": "https://github.com/Aider-AI/aider",
      "note": "Read: terminal pair-programming tool, Apache-2.0, repo map and git integration."
    },
    {
      "title": "AI Engineer",
      "url": "https://www.ai.engineer/",
      "note": "Read: conference series, free talk videos with transcripts, upcoming events as of December 2026."
    },
    {
      "title": "PyPI JSON API (used by the status script)",
      "url": "https://pypi.org/pypi/langgraph/json",
      "note": "Queried for latest version and upload date of each package; replace the package name in the URL for others."
    }
  ]
}
