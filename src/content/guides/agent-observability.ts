import type { Block, Guide } from '../guide-schema'

const p = (text: string): Block => ({ type: 'p', text })
const code = (lang: Extract<Block, { type: 'code' }>['lang'], source: string, caption: string): Block => ({ type: 'code', lang, source, caption })
const list = (items: string[], ordered = false): Block => ({ type: 'list', ordered, items })
const table = (caption: string, head: string[], rows: string[][]): Block => ({ type: 'table', caption, head, rows })
const terms = (items: { term: string; meaning: string }[]): Block => ({ type: 'terms', items })
const h3like = (title: string, lead: string): Block => p(`**${title}.** ${lead}`)
const callout = (tone: 'example' | 'practice' | 'warning' | 'note', title: string, text: string): Block => ({ type: 'callout', tone, title, text })

export const guide: Guide = {
  slug: 'agent-observability',
  readingMinutes: 55,
  intro:
    "An agent run that goes wrong is a black box unless you recorded what happened inside it. The model decided something, a tool returned something, a retry fired, the context grew, and a few minutes and a few dollars later the user got a bad answer. Observability is the practice of recording enough about each run that you can reconstruct that story afterwards, and aggregate it into numbers you can alert on.\n\nYou already know the vocabulary from Vertical 1: traces, spans, metrics, logs, percentiles, alerts. This guide does not re-teach those. It covers what is different for agents: the unit of work is a non-deterministic loop rather than a request, the interesting payload (prompts and tool results) is sensitive and large, cost is a first-class signal next to latency, and the best use of a trace is not a dashboard but a new test case.\n\nThe guide is built around one small instrumented agent that runs without any API key. It uses the real OpenTelemetry Python SDK, a scripted fake model, and the span and metric names from the OpenTelemetry GenAI semantic conventions as they stand in December 2026. I ran every demo and pasted the real output. Where I only read a vendor's documentation (Langfuse, Phoenix, LangSmith, the OpenTelemetry Collector) the text says so. One fact worth knowing before you start: the GenAI conventions are still at Development status, so any attribute name in this guide may change. Pin your versions and re-check.",
  sections: [
    {
      id: 'why-it-matters',
      title: '1. Why agents need observability, and where it sits in the harness',
      blocks: [
        p("The roadmap's formula is Agent = Model + Harness. Observability lives in the harness, on the sensor side. Guides (prompts, instructions, constraints) steer the agent before it acts; sensors (tests, linters, validators, traces) tell you what it did afterwards. Traces are the sensor for everything the other sensors cannot see: why it took nine steps, which tool failed first, what the context looked like when the model made the wrong call."),
        p("The syllabus tags this topic High priority, not Highest, and I agree with that. You can build a working agent without it. You cannot improve one without it. Evals (topic 8) tell you that a change made things worse; traces tell you why. The roadmap also puts evals and tracing together in its top-three list for good reason: a team with traces and no evals collects stories, and a team with evals and no traces collects scores it cannot explain."),
        p("Agents differ from ordinary services in four ways that change what you record."),
        list([
          "**The unit of work is a loop, not a request.** One user task becomes several model calls and several tool calls, and the number is decided at runtime. A single HTTP span per task hides everything useful. You need a parent span for the task and child spans for each step.",
          "**The payload is the diagnosis.** In a web service, status code and latency usually tell you what went wrong. In an agent, the same 200 OK may carry a hallucinated answer. To debug it you need the prompt, the tool arguments and the tool results, and those are exactly the things that contain personal data and secrets.",
          "**Cost is a signal.** Every step spends tokens, and tokens are money. A runaway loop is a cost incident before it is an availability incident. Cost per task belongs next to p95 latency on the dashboard.",
          "**Failures are statistical.** The same input can succeed on Monday and fail on Tuesday. You need enough runs recorded to see rates, and a way to pull any single failure out and replay it as a test.",
        ]),
        terms([
          { term: 'Trace', meaning: 'The complete record of one task: a tree of spans that share one trace ID. For an agent, one trace is one run from the user request to the final answer.' },
          { term: 'Span', meaning: 'One timed operation inside a trace, with a name, start and end time, a parent, attributes, and a status. A model call, a tool call and a retrieval are each a span.' },
          { term: 'Attribute', meaning: 'A key-value pair attached to a span, such as the model name or the number of input tokens. Attributes are what you filter and aggregate on.' },
          { term: 'Metric', meaning: 'A number aggregated over many runs (a counter, or a histogram of durations). Metrics are cheap to store and fast to alert on, and they carry no per-run detail.' },
          { term: 'Semantic conventions', meaning: 'An agreed set of span names and attribute names so that any tool can recognise a model call or a tool call without custom mapping. OpenTelemetry publishes them; the GenAI set covers model calls and agents.' },
          { term: 'OTLP', meaning: 'OpenTelemetry Protocol, the wire format for sending traces, metrics and logs from your app (or a Collector) to a backend.' },
          { term: 'Collector', meaning: 'A separate process that receives telemetry, transforms it (redact, sample, batch) and forwards it to one or more backends. It is where you enforce privacy rules centrally.' },
          { term: 'Cardinality', meaning: 'The number of distinct values an attribute can take. Metric labels with unbounded values (user IDs, trace IDs, prompts) blow up storage and cost; keep them on spans, not on metrics.' },
          { term: 'Redaction', meaning: 'Removing or masking sensitive values (emails, card numbers, API keys) before telemetry is stored.' },
          { term: 'Regression case', meaning: 'A permanent eval test created from a real failure so that the same failure cannot silently return.' },
        ]),
      ],
    },
    {
      id: 'traces-as-unit',
      title: '2. Traces as the unit of debugging',
      blocks: [
        p("Start with the shape. One user task produces one trace. The root span is the whole agent invocation. Under it sit alternating children: a model call, then maybe a tool call, then another model call, until the model stops asking for tools or a limit is hit. If your agent has a retrieval step, a sub-agent or a human approval pause, each of those is a span in the same tree."),
        code('text', `trace 5557d9cc...            one user task
invoke_agent support-agent         root span, whole run          [INTERNAL]
  chat fake-model-1                model call, step 1            [CLIENT]
  execute_tool lookup_order        tool call, step 1             [INTERNAL]
  chat fake-model-1                model call, step 2 (answer)   [CLIENT]

What you can now answer without guessing:
  - how long did each step take, and which one dominated
  - how many tokens did each model call read and write
  - which tool failed, with what arguments, how many times
  - what did the run cost, and which prompt version produced it`, 'The tree to hold in your head. The names follow the OpenTelemetry GenAI conventions (section 3): invoke_agent for the run, chat for a model call, execute_tool for a tool call. Span kinds are noted at the right.'),
        p("Three habits make traces useful rather than merely present."),
        list([
          "**One trace per task, however long it takes.** If the task pauses for human approval and resumes an hour later, link the pieces (same conversation ID, or a span link) so the whole story can still be read. A trace that ends at every pause is a trace nobody opens.",
          "**Errors are recorded on the span that failed, not only at the root.** A tool that raised, a model call that hit a rate limit and was retried, a schema validation that failed: each gets an error status and an `error.type` on its own span. The root then shows the outcome of the run, the child shows the cause.",
          "**Put decisions on spans, not just calls.** If your harness truncates a tool result, drops old turns during compaction, or routes to a cheaper model, record that as an attribute or a short span. Otherwise you will see the model behaving strangely and have no way to learn that you cut half its context.",
        ]),
        callout('example', 'Reading one failing trace end to end', "The second run in the demo below asks about an order that does not exist. The trace shows four model calls and four tool calls, every tool span has status ERROR with `error.type` KeyError, the repeat counter climbs from 1 to 4, and the root ends with `step_budget_exhausted`. Without the trace you would have a user complaint that says the agent never answered. With it you can read the diagnosis in seconds: the tool returned an error the model did not know how to act on, so it retried the identical call until the step limit stopped it. The fix lives in the tool's error message and the loop's duplicate-call detector, not in the prompt. That is the value of a trace: it points at the layer to change."),
        p("A common beginner mistake is to log the final answer and the total token count and call that observability. That is a receipt, not a trace. You cannot debug from a receipt. The cost of recording every step is small next to the cost of not being able to explain a failure that a customer saw."),
      ],
    },
    {
      id: 'otel-genai',
      title: '3. OpenTelemetry for GenAI: what the standard says in December 2026',
      blocks: [
        p("OpenTelemetry (OTel) is the vendor-neutral standard for telemetry, and you probably used it in Vertical 1. For model calls it has a set of semantic conventions in a `gen_ai.*` namespace. The reason to use them is leverage: if your spans carry the standard names, Grafana Tempo, Datadog, Honeycomb, Langfuse and Phoenix can all recognise a model call without a per-vendor adapter, and you keep the telemetry pipeline you already run."),
        p("I checked the current state rather than relying on older articles, because this area moved. What I found, and where I read it:"),
        list([
          "**The conventions moved repositories.** The pages at opentelemetry.io/docs/specs/semconv/gen-ai/ now show a banner saying the GenAI conventions have moved to the OpenTelemetry GenAI semantic conventions repository (github.com/open-telemetry/semantic-conventions-genai), and the old pages are no longer maintained. A secondary source (Dash0, dated September 2026) says the move happened on 12 June 2026 in v1.42.0 so this area could iterate faster than the core stability bar allows. I verified the banner myself; the date comes from Dash0.",
          "**Everything `gen_ai.*` is Development status.** The agent spans page, the metrics page and the spans page I read each carry the status Development. Only `error.type`, `server.address` and `server.port` are stable, because they are inherited from the core conventions (Dash0's summary). Development means names and attributes can change between releases.",
          "**The new repository had no tagged release when Dash0 wrote.** It was shipping from `main` against schema `gen-ai/1.42.0`, with the schema URL still marked TODO. I did not re-verify that on the repository itself, so treat it as a reported detail.",
          "**There is a stability opt-in variable.** Dash0 mentions `OTEL_SEMCONV_STABILITY_OPT_IN` as the mechanism for opting into a newer attribute shape, and notes it is an SDK or instrumentation setting rather than a promise from the convention. I did not read its allowed values for GenAI; check your instrumentation library's docs.",
        ]),
        p("Practical consequence: use the standard names because they are where the ecosystem is heading, isolate them in one small module in your code (so a rename is a one-file change), pin your instrumentation library version, and write your dashboards against a few attributes you actually need rather than the whole namespace."),
        h3like("The span types you will use", "These are the four or five spans an agent needs, with the names and kinds the specification gives them."),
        table('Span names, kinds and key attributes as I read them in the semantic-conventions-genai repository (docs/gen-ai/*.md on main, December 2026). Status: Development.',
          ['Operation (`gen_ai.operation.name`)', 'Span name', 'Kind', 'Attributes to set first'],
          [
            ['`invoke_agent` (also `invoke_workflow` when your code, not the model, defines control flow)', '`invoke_agent {gen_ai.agent.name}`', 'INTERNAL', '`gen_ai.agent.name` (low cardinality), `gen_ai.conversation.id` if you have one, `error.type` on failure. Totals such as `gen_ai.usage.input_tokens` are Recommended for invoke_agent.'],
            ['`chat` (a model call)', '`chat {gen_ai.request.model}`', 'CLIENT', 'Required: `gen_ai.operation.name`, `gen_ai.provider.name`. Usually: `gen_ai.request.model`, `gen_ai.usage.input_tokens`, `gen_ai.usage.output_tokens`, `gen_ai.response.finish_reasons`.'],
            ['`execute_tool`', '`execute_tool {gen_ai.tool.name}`', 'INTERNAL', 'Required: `gen_ai.tool.name`. Conditionally required: `gen_ai.tool.call.id` (only if the provider supplied one). Recommended: `gen_ai.tool.type` (`function`, `extension` or `datastore`).'],
            ['`plan`', 'name format not checked', 'INTERNAL', 'Optional span for an explicit planning step; `gen_ai.agent.name` when available.'],
            ['`create_agent`', '`create_agent {gen_ai.agent.name}`', 'CLIENT', 'For remote agent services that you create through an API; most self-built agents never use it.'],
          ]),
        p("Several details in those pages are worth knowing because they stop common mistakes."),
        list([
          "**`gen_ai.agent.name` must be low cardinality.** The agents page says not to use framework defaults or type names like StateGraph, and not to invent a name when none is meaningful. It is a label for the kind of agent, not an instance ID.",
          "**`gen_ai.conversation.id` is set only if you really have one.** The page explicitly says not to fall back to a fresh UUID, the trace ID or a content hash. A fake session ID poisons the session view in every backend.",
          "**Token semantics are specific.** On inference spans, `gen_ai.usage.input_tokens` is the total input including cached tokens, and `gen_ai.usage.output_tokens` is the total output including reasoning tokens. Separate attributes carry the cache-read, cache-write and reasoning subsets (`gen_ai.usage.cache_read.input_tokens`, `gen_ai.usage.cache_write.input_tokens`, `gen_ai.usage.reasoning.output_tokens`). That matters for cost, because cached and reasoning tokens are usually priced differently from plain ones. Check your provider's current pricing rather than assuming.",
          "**The agent root span has an `invoke_workflow` variant.** The spec says `invoke_agent` is for when an LLM drives control flow through tool calls, and `invoke_workflow` for when the application defines the flow (a LangGraph StateGraph, for example). It is a value of the operation name on the same kind of span, not a separate span type. This distinction is the workflow-versus-agent split from topic 4, expressed in telemetry.",
        ]),
        h3like("Content is opt-in, by design", "The most important design choice in the conventions is what they leave out by default."),
        p("The conventions treat instructions, user messages and model outputs as sensitive and often large. The spans page I read says instrumentations should not capture them by default and should provide an option to opt in. It describes three patterns: record nothing (the default), record content on span attributes, or store content externally and put references on the spans. The variable it names for this is `OTEL_INSTRUMENTATION_GENAI_CAPTURE_CONTENT`, with values `NO_CONTENT` (default), `SPAN_ONLY`, `EVENT_ONLY` and `SPAN_AND_EVENT`, parsed case-insensitively with invalid values falling back to `NO_CONTENT`. The attributes that carry content are `gen_ai.input.messages`, `gen_ai.output.messages`, `gen_ai.system_instructions`, `gen_ai.tool.definitions`, `gen_ai.tool.call.arguments` and `gen_ai.tool.call.result`, all marked Opt-In."),
        p("This is the right default and your own instrumentation should copy it. The demo in section 4 reads the same variable name so you can see the behaviour, though a hand-written loop has to implement that switch itself; only an instrumentation library that supports the convention does it for you."),
        callout('practice', 'In practice: the standard has moved faster than the blog posts about it', "I read the OpenTelemetry documentation site, the semantic-conventions-genai repository and a Dash0 explainer in December 2026. The three agree on the facts that matter: GenAI conventions are Development status, they relocated in June 2026, and the old opentelemetry.io pages are redirect stubs. Several articles still in search results cite the v1.37 era names and structure. The safe practice is to read the span pages in the repository for the version your instrumentation library targets, and to treat any tutorial more than a few months old as a sketch rather than a reference."),
      ],
    },
    {
      id: 'instrument-the-loop',
      title: '4. Instrumenting the agent loop: a runnable example',
      blocks: [
        p("The program below is a complete instrumented agent loop with a scripted fake model, one tool, the OTel SDK, an in-memory span exporter (so the demo can print the tree), and in-memory metrics. It follows the section 3 conventions: a root `invoke_agent` span, a `chat` span per model call, an `execute_tool` span per tool call. I installed `opentelemetry-sdk` with uv (the installed version reported 1.46.1) and ran it. Prices in the file are placeholders for the arithmetic, not a real price list."),
        code('python', "import json, os, time\nfrom opentelemetry import trace, metrics\nfrom opentelemetry.sdk.trace import TracerProvider\nfrom opentelemetry.sdk.trace.export import SimpleSpanProcessor, ConsoleSpanExporter\nfrom opentelemetry.sdk.trace.export.in_memory_span_exporter import InMemorySpanExporter\nfrom opentelemetry.sdk.metrics import MeterProvider\nfrom opentelemetry.sdk.metrics.export import InMemoryMetricReader\nfrom opentelemetry.trace import SpanKind, Status, StatusCode\nfrom redact import redact\n\n# --- wiring -----------------------------------------------------------\nmemory = InMemorySpanExporter()\nprovider = TracerProvider()\nprovider.add_span_processor(SimpleSpanProcessor(memory))\nif os.environ.get(\"SHOW_CONSOLE\"):\n    provider.add_span_processor(SimpleSpanProcessor(ConsoleSpanExporter()))\ntrace.set_tracer_provider(provider)\nreader = InMemoryMetricReader()\nmetrics.set_meter_provider(MeterProvider(metric_readers=[reader]))\ntracer = trace.get_tracer(\"support-agent\", \"0.1.0\")\nmeter = metrics.get_meter(\"support-agent\")\n\nagent_duration = meter.create_histogram(\"gen_ai.invoke_agent.duration\", unit=\"s\")\nagent_tool_calls = meter.create_histogram(\"gen_ai.invoke_agent.tool_calls\", unit=\"{tool_call}\")\ntool_duration = meter.create_histogram(\"gen_ai.execute_tool.duration\", unit=\"s\")\ntask_cost = meter.create_histogram(\"app.task.cost_usd\", unit=\"USD\")  # our own name, not a semconv name\n\n# Content capture is opt-in: default records nothing, matching the spec's default.\nCAPTURE = os.environ.get(\"OTEL_INSTRUMENTATION_GENAI_CAPTURE_CONTENT\", \"NO_CONTENT\").upper()\ndef content(span, key, value):\n    if CAPTURE in (\"SPAN_ONLY\", \"SPAN_AND_EVENT\"):\n        span.set_attribute(key, redact(json.dumps(value)))\n\n# --- fake model and tools --------------------------------------------\nclass FakeModel:\n    \"\"\"Replays a script. Each turn is (tool_call | None, text, in_tokens, out_tokens).\"\"\"\n    name = \"fake-model-1\"\n    def __init__(self, script): self.script, self.i = script, 0\n    def chat(self, messages):\n        turn = self.script[min(self.i, len(self.script) - 1)]; self.i += 1\n        time.sleep(0.01)\n        return turn\n\ndef lookup_order(order_id):\n    if order_id == \"A-1001\": return {\"status\": \"shipped\", \"email\": \"dana@example.com\"}\n    raise KeyError(f\"no such order {order_id}\")\nTOOLS = {\"lookup_order\": lookup_order}\nPRICE_IN, PRICE_OUT = 1e-6, 5e-6  # placeholder rates for the demo, not a real price list\n\n# --- the instrumented loop -------------------------------------------\ndef run_agent(user_msg, model, max_steps=4, session=\"sess-42\"):\n    t0 = time.perf_counter(); tool_calls = 0; cost = 0.0; outcome = \"ok\"\n    with tracer.start_as_current_span(\"invoke_agent support-agent\", kind=SpanKind.INTERNAL) as root:\n        root.set_attribute(\"gen_ai.operation.name\", \"invoke_agent\")\n        root.set_attribute(\"gen_ai.agent.name\", \"support-agent\")\n        root.set_attribute(\"gen_ai.conversation.id\", session)\n        root.set_attribute(\"app.prompt.version\", \"support-v7\")\n        content(root, \"gen_ai.input.messages\", [{\"role\": \"user\", \"content\": user_msg}])\n        messages = [{\"role\": \"user\", \"content\": user_msg}]\n        seen = {}\n        for step in range(max_steps):\n            with tracer.start_as_current_span(f\"chat {model.name}\", kind=SpanKind.CLIENT) as llm:\n                llm.set_attribute(\"gen_ai.operation.name\", \"chat\")\n                llm.set_attribute(\"gen_ai.provider.name\", \"fake\")\n                llm.set_attribute(\"gen_ai.request.model\", model.name)\n                call, text, tin, tout = model.chat(messages)\n                llm.set_attribute(\"gen_ai.usage.input_tokens\", tin)\n                llm.set_attribute(\"gen_ai.usage.output_tokens\", tout)\n                cost += tin * PRICE_IN + tout * PRICE_OUT\n            if call is None:\n                content(root, \"gen_ai.output.messages\", [{\"role\": \"assistant\", \"content\": text}])\n                break\n            name, args = call\n            key = (name, json.dumps(args, sort_keys=True))\n            seen[key] = seen.get(key, 0) + 1\n            with tracer.start_as_current_span(f\"execute_tool {name}\", kind=SpanKind.INTERNAL) as tool:\n                tool.set_attribute(\"gen_ai.operation.name\", \"execute_tool\")\n                tool.set_attribute(\"gen_ai.tool.name\", name)\n                tool.set_attribute(\"app.tool.repeat_count\", seen[key])\n                content(tool, \"gen_ai.tool.call.arguments\", args)\n                ts = time.perf_counter(); tool_calls += 1\n                try:\n                    result = TOOLS[name](**args)\n                    content(tool, \"gen_ai.tool.call.result\", result)\n                except Exception as exc:\n                    result = {\"error\": str(exc)}\n                    tool.set_attribute(\"error.type\", type(exc).__name__)\n                    tool.set_status(Status(StatusCode.ERROR, str(exc)))\n                tool_duration.record(time.perf_counter() - ts, {\"gen_ai.tool.name\": name})\n            messages.append({\"role\": \"tool\", \"content\": result})\n        else:\n            outcome = \"step_budget_exhausted\"\n            root.set_status(Status(StatusCode.ERROR, outcome))\n            root.set_attribute(\"error.type\", outcome)\n        root.set_attribute(\"app.outcome\", outcome)\n        root.set_attribute(\"app.cost_usd\", round(cost, 6))\n        agent_duration.record(time.perf_counter() - t0, {\"gen_ai.operation.name\": \"invoke_agent\", \"gen_ai.agent.name\": \"support-agent\"})\n        agent_tool_calls.record(tool_calls, {\"gen_ai.operation.name\": \"invoke_agent\", \"gen_ai.agent.name\": \"support-agent\"})\n        task_cost.record(cost, {\"gen_ai.agent.name\": \"support-agent\"})\n        return outcome", 'agent_obs.py. Notice: (1) content capture defaults to NO_CONTENT and redacts when on; (2) the tool span records its own error status and a repeat counter, so loops are visible on the span itself; (3) the loop exits through for-else when the step budget is hit, and the root span records that as an error; (4) metrics are recorded in one place at the end of the run. The metric names for agent duration, tool calls and tool duration are the ones I read in the GenAI metrics page; `app.task.cost_usd` is our own name and is not part of the standard.'),
        p("The redaction helper is deliberately small. It is a layer, not a guarantee, and section 5 explains why."),
        code('python', "import re\n\nPATTERNS = [\n    (\"EMAIL\", re.compile(r\"[\\w.+-]+@[\\w-]+\\.[\\w.-]+\")),\n    (\"CARD\", re.compile(r\"\\b(\\d[ -]{0,1}){13,16}\\b\")),\n    (\"API_KEY\", re.compile(r\"\\b(sk|pk|key)-[A-Za-z0-9]{8,}\\b\")),\n    (\"PHONE\", re.compile(r\"\\+{0,1}\\d[\\d ()-]{8,}\\d\")),\n]\n\ndef redact(text: str) -> str:\n    for label, pattern in PATTERNS:\n        text = pattern.sub(f\"[{label}]\", text)\n    return text", 'redact.py. Pattern-based masking for obvious formats. It will not catch names, addresses or free-text secrets.'),
        p("A driver script runs one happy path and one failing path, then prints the span tree and the metric data points."),
        code('python', "import os\nfrom agent_obs import *\n\nhappy = FakeModel([((\"lookup_order\", {\"order_id\": \"A-1001\"}), \"\", 420, 30),\n                   (None, \"Order A-1001 shipped; confirmation sent to dana@example.com.\", 510, 40)])\nlooping = FakeModel([((\"lookup_order\", {\"order_id\": \"A-9999\"}), \"\", 400, 25)] * 5)\n\nprint(run_agent(\"Where is order A-1001, my email is dana@example.com\", happy))\nprint(run_agent(\"Where is order A-9999\", looping))\n\nspans = memory.get_finished_spans()\nby_trace = {}\nfor s in spans: by_trace.setdefault(s.context.trace_id, []).append(s)\nfor tid, ss in by_trace.items():\n    print(f\"\\ntrace {tid:032x}\"[:15] + \"...\")\n    ids = {s.context.span_id: s for s in ss}\n    def depth(s):\n        d = 0\n        while s.parent and s.parent.span_id in ids: s = ids[s.parent.span_id]; d += 1\n        return d\n    for s in sorted(ss, key=lambda s: s.start_time):\n        a = s.attributes\n        extra = {k: a[k] for k in (\"gen_ai.usage.input_tokens\",\"gen_ai.usage.output_tokens\",\"error.type\",\"app.outcome\",\"app.cost_usd\",\"app.tool.repeat_count\",\"gen_ai.input.messages\") if k in a}\n        print(\"  \" * depth(s) + f\"{s.name}  [{s.status.status_code.name}]  {extra}\")\n\ndata = reader.get_metrics_data()\nfor rm in data.resource_metrics:\n    for sm in rm.scope_metrics:\n        for m in sm.metrics:\n            for dp in m.data.data_points:\n                print(f\"{m.name}: count={dp.count} sum={dp.sum:.4f} attrs={dict(dp.attributes)}\")", 'demo1.py. The failing run asks about an order that does not exist; the fake model keeps calling the same tool, so the step budget stops it.'),
        code('text', "ok\nstep_budget_exhausted\n\ntrace 328cfac2...\ninvoke_agent support-agent  [UNSET]  {'app.outcome': 'ok', 'app.cost_usd': 0.00128}\n  chat fake-model-1  [UNSET]  {'gen_ai.usage.input_tokens': 420, 'gen_ai.usage.output_tokens': 30}\n  execute_tool lookup_order  [UNSET]  {'app.tool.repeat_count': 1}\n  chat fake-model-1  [UNSET]  {'gen_ai.usage.input_tokens': 510, 'gen_ai.usage.output_tokens': 40}\n\ntrace 3ab30085...\ninvoke_agent support-agent  [ERROR]  {'error.type': 'step_budget_exhausted', 'app.outcome': 'step_budget_exhausted', 'app.cost_usd': 0.0021}\n  chat fake-model-1  [UNSET]  {'gen_ai.usage.input_tokens': 400, 'gen_ai.usage.output_tokens': 25}\n  execute_tool lookup_order  [ERROR]  {'error.type': 'KeyError', 'app.tool.repeat_count': 1}\n  chat fake-model-1  [UNSET]  {'gen_ai.usage.input_tokens': 400, 'gen_ai.usage.output_tokens': 25}\n  execute_tool lookup_order  [ERROR]  {'error.type': 'KeyError', 'app.tool.repeat_count': 2}\n  chat fake-model-1  [UNSET]  {'gen_ai.usage.input_tokens': 400, 'gen_ai.usage.output_tokens': 25}\n  execute_tool lookup_order  [ERROR]  {'error.type': 'KeyError', 'app.tool.repeat_count': 3}\n  chat fake-model-1  [UNSET]  {'gen_ai.usage.input_tokens': 400, 'gen_ai.usage.output_tokens': 25}\n  execute_tool lookup_order  [ERROR]  {'error.type': 'KeyError', 'app.tool.repeat_count': 4}\ngen_ai.execute_tool.duration: count=5 sum=0.0001 attrs={'gen_ai.tool.name': 'lookup_order'}\ngen_ai.invoke_agent.duration: count=2 sum=0.1037 attrs={'gen_ai.operation.name': 'invoke_agent', 'gen_ai.agent.name': 'support-agent'}\ngen_ai.invoke_agent.tool_calls: count=2 sum=5.0000 attrs={'gen_ai.operation.name': 'invoke_agent', 'gen_ai.agent.name': 'support-agent'}\napp.task.cost_usd: count=2 sum=0.0034 attrs={'gen_ai.agent.name': 'support-agent'}", 'Real output, default settings (no content captured). The second trace shows the loop failure: four tool spans, all ERROR, the repeat counter climbing to 4, and the root marked step_budget_exhausted. The metric lines at the bottom are the histograms the agent recorded: 2 runs, 5 tool calls in total, 2 agent durations summing to about 0.078 s.'),
        callout('example', 'Checking the cost number by hand', "The happy run's root span says `app.cost_usd` 0.00128. Verify it from the spans. Step 1 read 420 tokens and wrote 30: 420 x 0.000001 + 30 x 0.000005 = 0.00042 + 0.00015 = 0.00057. Step 2 read 510 and wrote 40: 510 x 0.000001 + 40 x 0.000005 = 0.00051 + 0.0002 = 0.00071. Sum: 0.00057 + 0.00071 = 0.00128. The failing run made four model calls of 400 in and 25 out: each costs 0.0004 + 0.000125 = 0.000525, and four of them cost 0.0021, which matches the root span. Doing this reconciliation once is worth it. Most cost dashboards that look wrong are wrong because the token attributes were recorded at a different level than the one being summed (per call versus per run), and double counting is easy."),
        p("Now switch content capture on and see what the redaction does to the recorded input."),
        code('text', `$ OTEL_INSTRUMENTATION_GENAI_CAPTURE_CONTENT=SPAN_ONLY python demo1.py
invoke_agent support-agent  [UNSET]  {..., 'gen_ai.input.messages': '[{"role": "user", "content": "Where is order A-1001, my email is [EMAIL]"}]'}`, 'Real output, trimmed to the interesting attribute. The user typed an email address; the span stores the mask. The spec says content attributes should be structured values rather than JSON strings; this demo serialises to a string because the Python attribute API accepts only primitives and sequences of them. A real instrumentation library handles that for you.'),
        p("To see what a real exporter emits, here is the first span of a one-step run through the SDK's `ConsoleSpanExporter`. This is what leaves your process before any backend touches it."),
        code('text', "{\n    \"name\": \"chat fake-model-1\",\n    \"context\": {\n        \"trace_id\": \"0x49c84c9459a43cbd98e0d2608e8572b0\",\n        \"span_id\": \"0x052ceee8d59ec225\",\n        \"trace_state\": \"[]\"\n    },\n    \"kind\": \"SpanKind.CLIENT\",\n    \"parent_id\": \"0x0d74741028318ea4\",\n    \"start_time\": \"2026-12-14T16:49:44.436853Z\",\n    \"end_time\": \"2026-12-14T16:49:44.449490Z\",\n    \"status\": {\n        \"status_code\": \"UNSET\"\n    },\n    \"attributes\": {\n        \"gen_ai.operation.name\": \"chat\",\n        \"gen_ai.provider.name\": \"fake\",\n        \"gen_ai.request.model\": \"fake-model-1\",\n        \"gen_ai.usage.input_tokens\": 10,\n        \"gen_ai.usage.output_tokens\": 5\n    },\n    \"events\": [],\n    \"links\": [],", 'Real ConsoleSpanExporter output (first span only). Notice the parent_id linking to the invoke_agent root, the CLIENT kind, and the resource block, which says service.name is unknown_service:python because the demo never set one. In real code set `service.name` and `service.version` on the Resource; every backend groups by them.'),
        p("What the demo does not do, so you do not mistake it for production: it exports synchronously (the SimpleSpanProcessor; use the batch processor in production), it has no sampling, it has no context propagation across processes, and it hand-writes what a GenAI instrumentation library would generate for you. For production, prefer an instrumentation library for your provider SDK or framework and add your own spans only for the parts it cannot see (your harness decisions, your business outcomes)."),
      ],
    },
    {
      id: 'what-to-record',
      title: '5. What to record, and what to keep out',
      blocks: [
        p("The syllabus gives a long list of things worth recording. Here it is sorted by where each belongs, because the placement matters as much as the content."),
        table('Where each signal belongs',
          ['Signal', 'Put it on', 'Why'],
          [
            ['Model name, provider, token counts, finish reason, latency', 'The `chat` span', 'Standard attributes; every backend understands them.'],
            ['Prompt version, model version pin, feature flags', 'The root span (and as a resource attribute where stable)', 'When quality changes, the first question is what changed. A version on every trace answers it by filtering.'],
            ['Tool name, arguments, result, error, repeat count', 'The `execute_tool` span', 'Arguments and results are Opt-In content; names, status and duration are safe to always record.'],
            ['Retries and fallbacks', 'A span event or attribute on the failing span', 'You want to see that attempt 1 failed with a 429 and attempt 2 succeeded, not just the success.'],
            ['User and session IDs', 'Root span, as an opaque pseudonymous ID', 'Needed to find a user complaint in the data. Never an email or a name.'],
            ['Task outcome, cost, steps', 'Root span attributes, plus metrics', 'The per-run values you aggregate. The metric carries the number; the span carries the exemplar you can open.'],
            ['Full prompts and outputs', 'Content attributes only when opted in, redacted, with short retention', 'Highest debugging value and highest privacy risk. See below.'],
            ['Feedback (thumbs, edits, abandonment)', 'A feedback event or score attached to the trace ID', 'Links human judgement to the exact run. See section 8.'],
          ]),
        p("**Privacy is a design decision, not a cleanup task.** Prompts contain what users type, which includes names, medical details, account numbers and pasted documents. Tool results contain database rows. Model outputs repeat all of it. If you store that in a tracing backend with ordinary access controls and a long retention, you have built a second copy of your most sensitive data in a system whose purpose is debugging."),
        p("A defensible policy for agent telemetry has five parts, and each is cheap if you decide it before launch."),
        list([
          "**Default to no content.** Record names, durations, token counts and error types for every run. Turn content capture on for specific environments (staging, a sampled share of production, or a user who opted in to diagnostics).",
          "**Redact at two places.** In the application, before content reaches a span (the demo's `content()` function), and again in the Collector so a mistake in one service does not leak. Redaction is pattern-based and misses names and free-text secrets, so it reduces risk rather than removing it.",
          "**Allowlist over blocklist where you can.** The OpenTelemetry Collector contrib redaction processor, as its README describes, has an `allowed_keys` list that fails closed: if the list is empty, all attributes are removed. Only keys you list survive. It also has `blocked_values` regular expressions to mask matches inside allowed keys and `blocked_key_patterns` to mask values for keys like anything containing `token`. Its stability, per the README I read, was beta for traces and alpha for logs and metrics.",
          "**Set retention by sensitivity.** Metrics and span names can live for months. Content should live for days or weeks, long enough to debug and to promote failures into eval cases (section 8), after which the case, not the raw trace, is what you keep.",
          "**Control who can read traces.** Traces are a data store. Give them the same access review you would give a production database, and log who views content. Support deletion: if a user asks for their data to be erased, you need a way to find and delete their traces by the pseudonymous ID.",
        ]),
        code('yaml', `# OpenTelemetry Collector (contrib distribution). NOT executed in this guide;
# written from the redaction processor README and Langfuse OTLP docs. Verify against your versions.
receivers:
  otlp:
    protocols:
      grpc: {}
      http: {}

processors:
  redaction:
    allow_all_keys: true            # gen_ai.* keys vary by library; use allowed_keys for a stricter allowlist
    blocked_key_patterns:
      - ".*token.*"                 # masks values of keys containing "token" (auth tokens)
    blocked_values:
      - "[\\\\w.+-]+@[\\\\w-]+\\\\.[\\\\w.-]+"   # emails
      - "\\\\b(\\\\d[ -]{0,1}){13,16}\\\\b"        # card-like numbers
    summary: info                   # adds counts of what was masked as audit attributes
  batch: {}

exporters:
  otlp/tempo:
    endpoint: tempo:4317
    tls:
      insecure: true                # local demo only
  otlphttp/langfuse:
    endpoint: https://cloud.langfuse.com/api/public/otel
    headers:
      Authorization: "Bearer \${env:LANGFUSE_SECRET_KEY}"
      langfuse-project-id: "\${env:LANGFUSE_PROJECT_ID}"
      x-langfuse-ingestion-version: "4"

service:
  pipelines:
    traces:
      receivers: [otlp]
      processors: [redaction, batch]
      exporters: [otlp/tempo, otlphttp/langfuse]`, 'A Collector pipeline that redacts once, then fans out to Tempo (traces) and Langfuse (prompt-level views). Not executed. Facts I read: Tempo accepts OTLP on 4317 (gRPC) and 4318 (HTTP) by default per its configuration docs; Langfuse takes OTLP over HTTP at /api/public/otel (gRPC not supported at the time of reading) with a Bearer secret key, a project ID header, and an ingestion-version header it says makes spans appear in real time. Keys come from the environment, never from the file.'),
        callout('warning', 'Redaction by regex will miss things', "The demo masked an email and, in the second demo, a phone number. It would not mask the user's name, a street address, a diagnosis, or a password typed into a sentence. If your data includes those, use a dedicated PII detection step (a library or a service) before storage, keep content capture off by default, and treat the traces store as sensitive regardless. Never put secrets (API keys, tokens) in prompts in the first place; the security guide explains why the model should never see them."),
      ],
    },
    {
      id: 'metrics-alerts',
      title: '6. Metrics that matter, and alerts worth being woken for',
      blocks: [
        p("Traces answer why one run went wrong. Metrics answer whether runs are going wrong right now. The syllabus lists seven metrics. Each one has a reason, a source, and a trap."),
        table('Agent metrics and where they come from',
          ['Metric', 'Source', 'Trap'],
          [
            ['Task success rate', 'Outcome attribute on the root span plus feedback, or an online grader (section 8)', 'Success is the hardest to define. Without a definition, a success-rate chart is decoration. Use a cheap objective proxy (the tool call that completes the task happened, the schema validated) until you have a grader.'],
            ['Steps per task', 'Count of `chat` spans per root; the spec also defines `gen_ai.invoke_agent.inference_calls` and `gen_ai.invoke_agent.tool_calls` histograms', 'Look at the distribution, not the mean. A healthy mean can hide a tail of 40-step runs.'],
            ['Tokens and cost per task', 'Sum of usage attributes times your price table, recorded once per run', 'Cost per token is the wrong unit. Cost per task includes retries, tool calls and long contexts. Keep the price table in config, not in the telemetry.'],
            ['Tool error rate', '`execute_tool` spans with error status; spec histogram `gen_ai.execute_tool.duration` carries `error.type`', 'Break it down by tool. An overall 3 percent can be one tool at 40 percent.'],
            ['p95 time to complete', '`gen_ai.invoke_agent.duration` histogram (unit seconds, bucket boundaries in the spec)', 'p95 of a bimodal distribution (fast answers, slow tool-heavy answers) is the slow mode. Chart p50 and p95 together.'],
            ['Escalation-to-human rate', 'An outcome attribute when the agent hands off', 'A falling rate can be good (more automation) or bad (the agent stopped admitting it is stuck). Read it next to success rate.'],
            ['Cache hit rate', 'Cache-read tokens over input tokens, from the usage attributes', 'A sudden drop is almost always a prompt change that put varying text near the top. It shows up as a cost spike.'],
          ]),
        p("**Metric labels stay low-cardinality.** Agent name, model name, tool name, outcome: fine. User ID, trace ID, prompt text: never. Those go on spans, and a metric exemplar or a dashboard link takes you from a bad number to a representative trace."),
        h3like("Alerts", "Alerts are where metrics become operational, so each rule needs a reason to exist."),
        p("The syllabus names four alert conditions. They are good ones, because each corresponds to a specific way agents fail expensively."),
        list([
          "**Runaway loop.** Alert on steps per task above a hard ceiling (say, twice your budget) and on the same tool call repeated more than N times. A budget in the harness should stop the run; the alert tells you it happened often enough to matter. In the demo the `app.tool.repeat_count` attribute makes this a one-line query.",
          "**Cost spike.** Alert on median cost per task rising by a factor against a trailing baseline, and on total spend per hour against a cap. Per-task catches a prompt regression; per-hour catches a traffic or loop incident.",
          "**Rising tool error rate.** Per tool, over a window, with a minimum sample size so one failure out of two calls does not page anyone.",
          "**Success rate drop after a change.** Compare success rate segmented by prompt version and model version. This is the alert that depends on version attributes being present on the root span. Without them you can see the drop and not tell what caused it.",
        ]),
        code('python', `def alerts(window):
    out = []
    n = len(window)
    err = sum(1 for r in window if r["outcome"] != "ok") / n
    if err > 0.2: out.append(f"task_failure_rate {err:.0%} > 20%")
    if any(r["steps"] > 12 for r in window): out.append("runaway_loop: steps > 12")
    p50 = sorted(r["cost"] for r in window)[n // 2]
    if p50 > 2 * 0.0013: out.append(f"cost_p50 {p50:.4f} > 2x baseline")
    return out

win = [{"outcome": "ok", "steps": 3, "cost": 0.0013}] * 7 + \\
      [{"outcome": "step_budget_exhausted", "steps": 14, "cost": 0.0090}] * 3
print(alerts(win))`, 'Alert rules as plain code over a window of runs (part of demo2.py). In production these are queries in your metrics backend; writing them as functions first shows exactly what each rule means and makes them unit-testable. Real output: ["task_failure_rate 30% > 20%", "runaway_loop: steps > 12"]. The cost rule did not fire: 7 healthy runs at 0.0013 and 3 bad ones at 0.0090 give a median of 0.0013, so the median hides a tail that adds 0.027 to a total of 0.0361. That is why you also alert on total spend.'),
        callout('example', 'Why the median did not fire, with the arithmetic', "Ten runs: seven cost 0.0013, three cost 0.0090. Sorted, the fifth-index element (n // 2 = 5) is still a 0.0013 run, so the median equals the baseline and the rule stays silent. The three bad runs add 3 x 0.0090 = 0.0270. The seven good ones add 7 x 0.0013 = 0.0091. Total 0.0361, of which 75 percent comes from 30 percent of the runs. A median rule alone would have missed a cost incident that is three quarters of your spend. Use a percentile (p95 of cost per task), a spend-per-hour cap, and a loop alert together. This is also why the failure-rate rule fired when the cost rule did not."),
        callout('example', 'A cost spike with no code bug: prompt caching broken by a timestamp', "Assume a 6,000 token input at every step and a provider that bills cached input at 10 percent of the normal input rate (an assumption for the arithmetic only; check your provider's current pricing). With 5,500 tokens served from cache, each step costs 5,500 x 0.1 + 500 = 1,050 units of the normal input rate, against 6,000 units uncached. A change that puts the current time in the first line of the system prompt makes every request's prefix unique, the cache hit rate falls to zero, and the same traffic costs 6,000 / 1,050 = 5.7 times more on input. No error occurs, no test fails, and latency also worsens. The signal that catches it is the cache hit rate dropping from about 92 percent (5,500 of 6,000) to 0 on the first deploy that carries the new prompt version, which is visible only because the prompt version is an attribute on the trace."),
      ],
    },
    {
      id: 'backends',
      title: '7. Agent observability tools: Langfuse, Phoenix, LangSmith and the OTel stack',
      blocks: [
        p("Generic tracing backends (Tempo, Jaeger, Datadog, Honeycomb) show you a tree of spans and let you query attributes. Agent-specific platforms add things a generic backend lacks: they render a conversation, show the prompt and the completion side by side, track token cost, manage prompt versions, and, most importantly, let you attach scores to traces and build datasets from them. I read each tool's own documentation for this section; I did not run any of them, so what follows is conceptual and sourced."),
        table('Concepts in each tool, from their documentation',
          ['Tool', 'Data model', 'How you get data in', 'What it adds beyond a trace viewer'],
          [
            ['Langfuse', 'Trace, with nested observations (span, generation, event); optional session grouping multi-turn work; environment (production, staging); user and release/version attributes.', 'SDKs, or OTLP over HTTP at `/api/public/otel` (gRPC not supported when I read the page). It maps `gen_ai.*` attributes: usage, request model and parameters, `gen_ai.conversation.id` becomes the session, tool arguments and results map to input and output on tool spans.', 'Scores on traces, prompt management, datasets, evals. Self-hostable; the OTLP docs mention self-hosted v3.22.0 or later.'],
            ['Arize Phoenix', 'Traces via OpenTelemetry and OpenInference instrumentors (Python, TypeScript, Java, Go, .NET); sessions; token cost tracking.', 'OTel/OpenInference instrumentation; container-based; SQLite or PostgreSQL storage; free to self-host. Arize AX is the managed option.', 'Evaluators that score live traces, spans or sessions and save results as annotations; datasets (failing production runs can be saved as examples); experiments that run a new agent version over a dataset; prompt versioning; evals as tests in CI (pytest, Vitest, Jest).'],
            ['LangSmith', 'Runs (similar to OTel spans) grouped into traces; threads group the traces of a multi-turn conversation via a `thread_id` metadata key; projects hold traces per environment.', 'Automatic integrations or manual instrumentation (`@traceable`, a `trace` context manager, the RunTree API). A trace is capped at 25,000 runs per the concepts page.', 'Feedback scores (continuous or categorical) attached to runs; datasets built from traces that persist after the source trace expires under retention.'],
            ['OTel Collector + Tempo/Grafana', 'Spans and metrics, standard conventions', 'OTLP from your app to the Collector', 'Reuses the infrastructure you already run; no prompt-level UI, no built-in datasets. Pair it with one of the above for prompt-level views, as the syllabus suggests.'],
          ]),
        p("**How to choose, in my opinion.** If you already run Grafana, start by emitting OTel GenAI spans to Tempo, because that costs nothing new and lets you build the cost, steps and error dashboards from section 6. Add one agent platform for the prompt-level view and for datasets. Langfuse and Phoenix are open source and self-hostable, which matters when prompts contain customer data; LangSmith is the natural choice if your stack is already LangChain or LangGraph. Braintrust and the others in the syllabus's list belong in the same comparison; I did not read their docs for this guide, so I make no claims about them."),
        p("The deciding questions are boring and practical. Where does the data live, and can you meet your retention and residency rules there. Can you export it. Does it accept standard OTLP so you can switch. Can you attach a score to a trace and turn a trace into a dataset row with a click or an API call; that capability, more than the pretty UI, is what makes the loop in section 8 cheap."),
        callout('practice', 'In practice: three tools, one idea', "Langfuse's data model page, Phoenix's documentation and LangSmith's concepts page, all read in December 2026, describe the same underlying structure with different names: a tree of timed operations (observations, spans, runs), grouped into a conversation (session, thread), with scores or annotations attached, and a way to promote traces into a dataset. Phoenix says failing production runs can be saved as dataset examples and replayed as experiments against a new agent version; LangSmith says datasets built from traces persist after the source trace is deleted. Learn the concept once and the tools are interchangeable, which is the syllabus's point about starting with a plain script and understanding what the tools automate."),
      ],
    },
    {
      id: 'close-the-loop',
      title: '8. Closing the loop: from a failed trace to a regression case',
      blocks: [
        p("The syllabus calls this the single most effective improvement cycle, and I agree. The loop is: production runs generate traces, some of them fail, you read the failures, you turn each into a test case that fails today, you fix the harness until it passes, and the case stays in the suite forever. This is the ratchet principle from topic 6 with a data source."),
        code('text', `  production traffic
        |
        v
   traces + metrics  --->  alert fires / user reports / feedback = thumbs down
        |                                   |
        v                                   v
   pick a failing trace  <------------------+
        |
        v
   redact -> turn into a case:   input, tool fixtures, assertions
        |
        v
   case FAILS on current harness   (if it passes, your assertion is wrong)
        |
        v
   fix the harness (tool error message, loop guard, prompt, retrieval)
        |
        v
   case PASSES; keep it in the eval suite; run on every change`, 'The improvement loop. The step that people skip is the fourth: the new case must fail before the fix. A regression test that never failed proves nothing.'),
        p("The mechanical part is small. A failing trace already contains the input, the sequence of tool calls and their results, and the way it ended. From those you build a case with three parts: the user input (redacted), fixtures for the tool results so the replay is deterministic, and assertions that describe correct behaviour. The assertions are the real work, and they should be as objective as you can make them: the run finishes in at most three steps, no tool is called with identical arguments more than twice, the final answer mentions that the order was not found."),
        code('python', `def trace_to_case(spans):
    root = next(s for s in spans if s.parent is None)
    tools = [s for s in spans if s.attributes.get("gen_ai.operation.name") == "execute_tool"]
    return {
        "id": f"trace-{root.context.trace_id:032x}"[:18],
        "input": json.loads(root.attributes["gen_ai.input.messages"])[0]["content"],
        "tool_fixtures": [
            {"tool": t.attributes["gen_ai.tool.name"],
             "args": json.loads(t.attributes["gen_ai.tool.call.arguments"]),
             "returns": {"error": t.status.description}} for t in tools[:1]],
        "failure": root.attributes["error.type"],
        "asserts": [
            {"kind": "max_steps", "value": 3},
            {"kind": "no_repeat_tool_call", "max": 2},
            {"kind": "final_answer_mentions_not_found"},
        ],
    }`, 'trace_to_case from demo2.py. It reads only recorded span data, which is why content capture (redacted, section 5) must be on for the traces you want to convert. The assertions are written by a human; the trace supplies everything else.'),
        code('text', "{\n  \"id\": \"trace-1e31404f1d96\",\n  \"input\": \"Where is order A-9999. Contact me at [PHONE]\",\n  \"tool_fixtures\": [\n    {\n      \"tool\": \"lookup_order\",\n      \"args\": {\n        \"order_id\": \"A-9999\"\n      },\n      \"returns\": {\n        \"error\": \"'no such order A-9999'\"\n      }\n    }\n  ],\n  \"failure\": \"step_budget_exhausted\",\n  \"asserts\": [\n    {\n      \"kind\": \"max_steps\",\n      \"value\": 3\n    },\n    {\n      \"kind\": \"no_repeat_tool_call\",\n      \"max\": 2\n    },\n    {\n      \"kind\": \"final_answer_mentions_not_found\"\n    }\n  ]\n}\n['task_failure_rate 30% > 20%', 'runaway_loop: steps > 12']", 'Real output of demo2.py: the generated case (input already carries [PHONE] in place of the number the user typed), then the alert output. The case id is derived from the trace id so you can always find the source trace.'),
        p("Then run the case against the harness, before and after the fix. This is the replay."),
        code('python', "import json\nfrom agent_obs import run_agent, memory, FakeModel\n\nCASE = {\n  \"id\": \"trace-2a45ef2bb644\",\n  \"input\": \"Where is order A-9999. Contact me at [PHONE]\",\n  \"asserts\": [{\"kind\": \"max_steps\", \"value\": 3},\n              {\"kind\": \"no_repeat_tool_call\", \"max\": 2}],\n}\n\ndef check(case, model):\n    memory.clear()\n    outcome = run_agent(case[\"input\"], model)\n    spans = memory.get_finished_spans()\n    tools = [s for s in spans if s.attributes.get(\"gen_ai.operation.name\") == \"execute_tool\"]\n    steps = sum(1 for s in spans if s.attributes.get(\"gen_ai.operation.name\") == \"chat\")\n    failures = []\n    for a in case[\"asserts\"]:\n        if a[\"kind\"] == \"max_steps\" and steps > a[\"value\"]:\n            failures.append(f\"steps {steps} > {a['value']}\")\n        if a[\"kind\"] == \"no_repeat_tool_call\" and max((t.attributes[\"app.tool.repeat_count\"] for t in tools), default=0) > a[\"max\"]:\n            failures.append(\"tool call repeated more than %d times\" % a[\"max\"])\n    return failures\n\nold_behaviour = FakeModel([((\"lookup_order\", {\"order_id\": \"A-9999\"}), \"\", 400, 25)] * 5)\nfixed_behaviour = FakeModel([((\"lookup_order\", {\"order_id\": \"A-9999\"}), \"\", 400, 25),\n                             (None, \"I could not find order A-9999. Please check the number.\", 450, 30)])\nprint(\"before fix:\", check(CASE, old_behaviour))\nprint(\"after fix :\", check(CASE, fixed_behaviour))", 'replay.py. The "before" model is the looping behaviour from the failing trace; the "after" model stands for the fixed harness, which here is a scripted model that stops after one failed lookup and tells the user. In real use you replay against your actual agent with recorded tool fixtures.'),
        code('text', "before fix: ['steps 4 > 3', 'tool call repeated more than 2 times']\nafter fix : []", 'Real output. The case fails on the old behaviour (4 steps, repeated tool call) and passes on the fixed one. That red-then-green sequence is the whole point.'),
        p("Four practical rules keep this loop from rotting."),
        list([
          "**Sample for review, do not read everything.** Alerts and thumbs-down give you a queue. Add a small random sample of ordinary traces too, because the failures nobody complained about are the ones that teach you the most.",
          "**Label before you fix.** Read ten to twenty failures, write a one-line cause for each, and group them. The largest group is the first fix. This is the error-analysis habit from topic 8, and traces are its raw material.",
          "**One case per root cause, not per trace.** Ten traces that fail for the same reason are one case with variants. Keep the suite small enough to run on every change.",
          "**Online graders are optional until you trust them.** An LLM judge that scores live traces can find failures nobody reported. Phoenix and LangSmith both describe online evaluators. Calibrate the judge against human labels first (Vertical 3), or you will page yourself with false positives.",
        ]),
        callout('practice', 'In practice: Phoenix and LangSmith both build the datasets from traces', "Phoenix's documentation describes saving failing production runs as dataset examples and running experiments that compare scores across agent versions, with evals runnable as CI tests and each run recorded as an experiment. LangSmith's concepts page describes adding trace data to a dataset so it survives the retention period. Neither tool removes the human step of deciding what the correct behaviour is; they remove the plumbing around it."),
        callout('note', 'Feedback capture', "The syllabus lists thumbs up and down, user edits and abandoned sessions. Record each as an event or score keyed by the trace ID, never as a free-floating row. A user edit to an agent's draft is the best signal you will get: the edited version is a labelled correct answer for exactly the input that produced it. Abandonment is noisier, because people leave for many reasons, so use it to find candidates for review rather than as a verdict."),
      ],
    },
    {
      id: 'build-it',
      title: '9. Build it: instrument, collect, dashboard, alert, convert',
      blocks: [
        p("The syllabus's practical use case is: instrument your agent with OpenTelemetry, send traces through a Collector into Grafana Tempo and into Langfuse, build a dashboard for cost per task, steps per task and error rate, add alerts for runaway loops and cost spikes, and convert ten failed traces into regression cases. Here is how I would sequence it. I built and ran the instrumentation, redaction, alert logic and case conversion in this guide; the Collector, Tempo, Langfuse and dashboard steps are what you build next, and I have not run them."),
        list([
          "**Step 1. Instrument the loop (done in section 4).** Root span, chat spans, tool spans, usage attributes, prompt version, outcome. Test: a unit test that runs the loop with a fake model and asserts on the exported spans, exactly as the demo's in-memory exporter allows. If you cannot test your telemetry, it will rot.",
          "**Step 2. Add the metrics.** Duration and tool-call histograms per run, tool duration per call, cost per task. Test: run 20 fake tasks with known costs and assert the histogram sums.",
          "**Step 3. Stand up the pipeline.** App to Collector to Tempo and Langfuse, using the YAML in section 5 as a starting point. Set `service.name` and `service.version`. Use the batch span processor. Test: send one trace and find it in both backends; send a prompt containing an email address and confirm the stored value is masked.",
          "**Step 4. Build three dashboard panels.** Cost per task (p50 and p95, by model), steps per task (histogram), tool error rate (by tool). Add a table of the 20 most expensive runs with links to their traces.",
          "**Step 5. Add four alerts.** Runaway loop, cost spike, tool error rate, success-rate drop by version. Test each by replaying a synthetic bad run, the way the demo's failing run does, and confirming the alert fires and then clears.",
          "**Step 6. Convert ten failures.** Run your agent against realistic inputs until you have ten failed traces (or use production). For each, write the cause, then build a case, confirm it fails, fix, and confirm it passes. Keep a table: trace ID, cause, case ID, fix.",
          "**Step 7. Write the one-page summary.** Which causes were most common, what you changed, and the numbers before and after (success rate on the case set, cost per task, steps per task).",
        ], true),
        p("**What to measure to know it worked.** Mean time to explain a failure (how long from a bad answer to a stated cause; this should drop from hours to minutes). Share of failures that become cases. Case-suite pass rate over time. Cost per task before and after you fixed the biggest group. The goal is not a pretty dashboard; it is a shorter path from failure to fix."),
        callout('warning', 'The common ways this goes wrong', "Content capture enabled in production with long retention and broad access, so the tracing backend becomes a data leak. Metric labels with user IDs that multiply the cost of your metrics store. A missing prompt version, so a regression cannot be traced to a change. Alerts with no minimum sample size that page at three in the morning for one failed call. And the quiet one: instrumenting only the model calls, so a slow or failing tool is invisible and the model gets blamed."),
      ],
    },
    {
      id: 'debugging',
      title: '10. Failure modes and a debugging walk-through',
      blocks: [
        p("These are the telemetry failures I would check first, in rough order of how often they bite."),
        table('Observability failure modes',
          ['Symptom', 'Likely cause', 'Check'],
          [
            ['Traces are broken into pieces: the tool span has no parent', 'Context was lost crossing a thread, queue or async boundary', 'Does the parent span ID on the orphan match a span that exists; propagate context explicitly into workers'],
            ['Cost per task in the dashboard disagrees with the provider bill', 'Token attributes summed at two levels; cached or reasoning tokens priced as plain; price table stale', 'Reconcile one run by hand, as in section 4'],
            ['No content on traces', 'Capture defaults to off, as it should', 'Check the capture setting for that environment'],
            ['Dashboard is slow and the metrics bill grew', 'High-cardinality label (user ID, model output) on a metric', 'List label names and distinct counts'],
            ['Alert noise', 'No minimum sample size, thresholds from one good week', 'Add a floor on count; use a rolling baseline'],
            ['A failure is visible in the trace and cannot be reproduced', 'Tool results were not recorded, so the replay differs', 'Record redacted tool results, or hold fixtures for them'],
            ['Quality dropped and nobody knows when', 'No prompt or model version on traces', 'Add version attributes at the root span'],
          ]),
        h3like("Walk-through: cost per task tripled on Tuesday", "Here is the method applied to a realistic incident, using only signals the earlier sections taught you to record."),
        p("The evidence below is a plausible illustration I wrote to show the method, not data from a real system. The reasoning is real."),
        code('text', `dashboard, last 7 days (illustrative numbers)
                          Mon      Tue      Wed
cost per task p50         0.9c     2.7c     2.8c        <- 3x
steps per task p50        5        5        5           <- unchanged
tool error rate           2%       2%       2%          <- unchanged
success rate              91%      90%      91%         <- unchanged
cache hit rate            92%      3%       2%          <- the odd one
prompt version           v7       v8       v8
p95 latency               8.1s     11.4s    11.6s`, 'What the dashboard shows. Cost and latency both rose; steps, errors and success did not. That pattern rules out loops and tool failures in one glance.'),
        list([
          "**Hypothesis 1: more steps.** Rejected: steps per task is flat at 5.",
          "**Hypothesis 2: more tool errors or retries.** Rejected: error rate flat at 2 percent.",
          "**Hypothesis 3: longer contexts.** Plausible, check input tokens per step. They are flat.",
          "**Hypothesis 4: the cache stopped working.** Cache hit rate fell from 92 percent to 3 percent on Tuesday, the same day the prompt version changed from v7 to v8. Same steps, same inputs, same outputs, more cost and more latency: the signature of work being redone that used to be cached.",
          "**Evidence.** Open two traces, one per version, and compare the first 200 characters of the system prompt. In v8 the first line contains the current date and time. The provider caches a prefix, so a prefix that changes every request never matches. This is the cache-friendly layout rule from topic 5.",
          "**Fix and prevent.** Move the timestamp to the end of the prompt or into a tool result. Add a case to the eval suite that asserts the first N tokens of the rendered prompt are identical across two renders, and an alert on cache hit rate dropping more than 30 points after a deploy. The first part is a test, the second a monitor; the incident gets both.",
        ]),
        p("The pattern in that walk-through is the general one. Use the aggregate signals to rule out whole categories (loops, tools, context size), find the one metric that moved with the change, then use the trace to confirm the mechanism, then convert the finding into a test so the same class of error is caught before release next time."),
      ],
    },
    {
      id: 'connections',
      title: '11. How this connects, and what to remember',
      blocks: [
        p("**Vertical 1 (backend, infra, security).** Everything here uses skills you already have: OTel pipelines, Collectors, dashboards, SLO thinking, access control on a data store, retention and deletion. The new part is deciding what an agent's telemetry should contain and keeping the sensitive payload under control."),
        p("**Topic 8 and Vertical 3 (evals and graders).** Traces are the supply side of evals. Section 8's cases become entries in the 50-case eval set; online graders need the human-calibration work from Vertical 3. Topic 15's SLOs (task success, p95 completion, cost per task) are the metrics in section 6. Topic 20's cost dashboard reuses the cost-per-task data."),
        p("**Topic 10 (security).** Traces and audit logs are also how you detect and investigate an injection attempt after the fact: an unexpected outbound tool call, a tool argument containing text from a document. The security guide builds an audit log for the permission gate. Treat the trace store itself as sensitive for the reasons in section 5."),
        p("**Your own builds.** In the Deep Research Agent, per-node spans (planner, researcher, critic) and a call-budget attribute are the natural fit for the root-and-children shape in section 2. In Verity, per-turn spans with timing give you the latency budget breakdown that voice work needs. In both, put the prompt and model version on the root span from day one."),
        callout('example', 'If you only remember five things', "1. One trace per task, with a child span for every model call and every tool call; a log of the final answer is a receipt, not a trace. 2. Use the OpenTelemetry GenAI names (`invoke_agent`, `chat`, `execute_tool`) but remember they are Development status and moved repositories in June 2026: pin versions and isolate the names in one module. 3. Content capture is opt-in and redacted, retention is short, and the trace store is a sensitive data store. 4. Alert on loops, cost per task (not only the median), tool error rate per tool, and success rate by prompt and model version, and put those versions on every trace. 5. Every real failure becomes a regression case that fails before the fix and passes after it."),
      ],
    },
  ],
  sources: [
    { title: 'OpenTelemetry docs: GenAI semantic conventions (moved notice)', url: 'https://opentelemetry.io/docs/specs/semconv/gen-ai/', note: 'Banner stating the GenAI conventions moved to a dedicated repository; old sub-pages (agent spans, spans, metrics, events, MCP) listed as moved. Opened December 2026.' },
    { title: 'open-telemetry/semantic-conventions-genai (repository)', url: 'https://github.com/open-telemetry/semantic-conventions-genai', note: 'Where the conventions now live; docs/ holds the specification, model/ the YAML source, reference/ a Python reference implementation.' },
    { title: 'GenAI agent spans (semantic-conventions-genai, main)', url: 'https://raw.githubusercontent.com/open-telemetry/semantic-conventions-genai/main/docs/gen-ai/gen-ai-agent-spans.md', note: 'Status Development; invoke_agent, invoke_workflow, create_agent and plan spans, attributes and requirement levels, low-cardinality rule for agent name, conversation ID rule.' },
    { title: 'GenAI execute_tool span and metric (semantic-conventions-genai, main)', url: 'https://raw.githubusercontent.com/open-telemetry/semantic-conventions-genai/main/docs/gen-ai/execute-tool.md', note: 'Span name, INTERNAL kind, gen_ai.tool.name, tool call ID, opt-in arguments and result, gen_ai.execute_tool.duration histogram.' },
    { title: 'GenAI inference spans (semantic-conventions-genai, main)', url: 'https://raw.githubusercontent.com/open-telemetry/semantic-conventions-genai/main/docs/gen-ai/client-inference.md', note: 'chat span name and CLIENT kind, usage attributes including cache and reasoning token subsets, the list of well-known operation names. Only the first 100,000 characters were read.' },
    { title: 'GenAI spans: sensitive content and capture settings (semantic-conventions-genai, main)', url: 'https://raw.githubusercontent.com/open-telemetry/semantic-conventions-genai/main/docs/gen-ai/gen-ai-spans.md', note: 'Default of not capturing content, three recording patterns, OTEL_INSTRUMENTATION_GENAI_CAPTURE_CONTENT values.' },
    { title: 'GenAI metrics (semantic-conventions-genai, main)', url: 'https://raw.githubusercontent.com/open-telemetry/semantic-conventions-genai/main/docs/gen-ai/gen-ai-metrics.md', note: 'gen_ai.invoke_agent.duration, gen_ai.invoke_agent.inference_calls, gen_ai.invoke_agent.tool_calls, gen_ai.client.operation.duration and bucket boundaries; status Development.' },
    { title: 'Dash0: OpenTelemetry GenAI semantic conventions explained', url: 'https://www.dash0.com/knowledge/opentelemetry-genai-semantic-conventions-explained', note: 'Secondary source (September 2026) for the 12 June 2026 move in v1.42.0, the Development status of all gen_ai attributes, and the OTEL_SEMCONV_STABILITY_OPT_IN mention.' },
    { title: 'Langfuse: data model', url: 'https://langfuse.com/docs/observability/data-model', note: 'Trace, observations (span, generation, event), session, environment, user and release attributes.' },
    { title: 'Langfuse: OpenTelemetry integration', url: 'https://langfuse.com/integrations/native/opentelemetry', note: 'OTLP endpoint, authentication headers, HTTP-only protocol support, and the mapping of gen_ai attributes.' },
    { title: 'Arize Phoenix documentation', url: 'https://arize.com/docs/phoenix', note: 'Tracing via OpenTelemetry and OpenInference, evaluators, datasets from failing runs, experiments, CI evals, self-hosting.' },
    { title: 'LangSmith: observability concepts', url: 'https://docs.langchain.com/langsmith/observability-concepts', note: 'Runs, traces (25,000-run cap), threads, feedback, datasets from traces that outlive retention.' },
    { title: 'OpenTelemetry Collector contrib: redaction processor', url: 'https://github.com/open-telemetry/opentelemetry-collector-contrib/tree/main/processor/redactionprocessor', note: 'allowed_keys fail-closed behaviour, blocked_values, blocked_key_patterns, summary; stability levels per signal.' },
    { title: 'Grafana Tempo: configuration', url: 'https://grafana.com/docs/tempo/latest/configuration/', note: 'The distributor accepts OTLP over gRPC (4317) and HTTP (4318). Only the first 100,000 characters were read.' },
  ],
}
