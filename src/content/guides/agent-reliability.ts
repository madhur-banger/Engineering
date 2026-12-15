import type { Guide } from '../guide-schema'

export const guide: Guide = {
  "slug": "agent-reliability",
  "intro": "A demo agent works when you watch it. A product agent has to work at 3 a.m. on a Tuesday, when a provider is returning 529s, a tool is timing out, the model has decided to call the same search for the thirty-first time, and nobody is looking. This guide is about the engineering that closes that gap: what goes wrong (a failure taxonomy), the defences that sit inside the loop (validation with error feedback, bounded retries, step and cost budgets, loop detection, circuit breakers, graceful degradation, escalation), how to make side effects safe to retry, where the money and the seconds go (cost and latency levers), how to promise something to users (agent SLOs), and how to survive provider outages and model retirements. It is the topic where a backend and infrastructure background gives you the largest head start, because almost everything here is a distributed-systems idea with one new twist: the component that decides what to do next is probabilistic. Every number in the build section comes from a runnable simulation with a scripted fake model; I ran it, and I say clearly what that does and does not prove.",
  "readingMinutes": 80,
  "sections": [
    {
      "id": "why-reliability",
      "title": "Why this is the difference between a demo and a product",
      "blocks": [
        {
          "type": "p",
          "text": "In the course's \"Agent = Model + Harness\" picture, the model proposes the next step and the harness is everything else: the loop, tools, permissions, memory, limits, logging. Reliability engineering is almost entirely harness work. You cannot make the model deterministic, so you wrap it in code that bounds what a bad step can cost, notices when a run has gone wrong, and recovers or hands over. The syllabus tags this topic **High priority**, and it earns the tag: it is the part of the job where a team that treats the model like a function call falls over, and a team that treats it like an unreliable remote dependency does not."
        },
        {
          "type": "p",
          "text": "The core reason is compounding. An agent run is a chain of steps and the run succeeds only if enough of them go right. If each step independently succeeds 95% of the time, a 10-step task completes about 0.95^10 = 59.9% of the time, and a 20-step task 0.95^20 = 35.8%. Raise per-step reliability to 99% and the 10-step task reaches 90.4%. Real steps are not independent (a wrong early step poisons later ones), which is usually worse, not better. Anthropic's write-up of its multi-agent research system says it plainly: agents are stateful and errors compound, so \"minor system failures can be catastrophic for agents\" (Anthropic engineering blog, which I read). The answer is not a better prompt. It is a harness that makes each step cheaper to get right, cheaper to retry and impossible to repeat forever."
        },
        {
          "type": "p",
          "text": "There is also a cost asymmetry you do not get with ordinary services. A bug in a normal request handler costs one request. A looping agent is billed per iteration, and each iteration usually re-sends the whole conversation so far. OWASP lists this class under \"Unbounded Consumption\" (LLM10:2025), naming \"Denial of Wallet\" as running high volumes of operations to drive up cost under pay-per-use pricing, and its mitigation list includes timeouts, throttling, rate limits and quotas, graceful degradation and logging with anomaly detection (OWASP GenAI page, which I read). You do not need an attacker to get this failure. Your own agent will do it to you on a bad day."
        },
        {
          "type": "terms",
          "items": [
            {
              "term": "Failure taxonomy",
              "meaning": "A named list of the ways a system fails, each with a symptom, a detector and a defence. You build defences against categories, not against individual bugs."
            },
            {
              "term": "Step budget / cost budget",
              "meaning": "A hard cap on iterations or spend for one task, checked before every model call so the loop cannot run past it."
            },
            {
              "term": "Loop detection",
              "meaning": "Noticing that the agent keeps issuing the same (or near-same) action with no progress, and breaking the cycle."
            },
            {
              "term": "Circuit breaker",
              "meaning": "A wrapper around a dependency that stops calling it after repeated failures (open), then probes occasionally (half-open) before resuming (closed)."
            },
            {
              "term": "Graceful degradation",
              "meaning": "Returning a reduced but honest result (cached, partial, cheaper model, no optional tool) instead of failing outright."
            },
            {
              "term": "Escalation",
              "meaning": "Handing the task to a stronger model, a different path or a human when the agent is not confident or has exhausted its budget."
            },
            {
              "term": "Idempotency key",
              "meaning": "A client-chosen token sent with a side-effecting request so the server performs the effect once even if the request is retried."
            },
            {
              "term": "SLI / SLO",
              "meaning": "A service level indicator is a measured quantity (for example task success rate); an objective is the target for it (for example at least 90%)."
            },
            {
              "term": "Failover",
              "meaning": "Switching traffic from a failing provider to another one that can do the same job."
            },
            {
              "term": "Model pinning",
              "meaning": "Calling an exact, dated model version instead of a moving alias, so behaviour changes only when you decide it should."
            }
          ]
        },
        {
          "type": "p",
          "text": "What I will not do is pretend the guards are free. Every defence below trades something: a budget abandons tasks that would eventually have succeeded, a router sometimes pays for a cheap attempt and a strong one, a breaker rejects requests that might have worked. The honest way to tune them is to measure on an eval set, which is why the build section reports a before-and-after table and then shows the knob that moves the trade-off."
        }
      ]
    },
    {
      "id": "failure-taxonomy",
      "title": "A failure taxonomy you can monitor",
      "blocks": [
        {
          "type": "p",
          "text": "The syllabus lists seven failures: tool errors, malformed or truncated output, hallucinated tool names or arguments, infinite loops, goal drift, getting stuck, and partial completion. They are worth separating because each has a different detector, and you want an alert that says which one is happening, not just \"agent bad\"."
        },
        {
          "type": "table",
          "caption": "Each failure has a signature you can detect in the trace, and a defence that fits it",
          "head": [
            "Failure",
            "What you see in the trace",
            "Detector",
            "First defence"
          ],
          "rows": [
            [
              "Tool error",
              "Tool returns an exception, 4xx/5xx, or a timeout",
              "Tool result has `is_error` or non-2xx status",
              "Return a short, actionable error to the model; bounded retry for transient errors only"
            ],
            [
              "Malformed or truncated output",
              "Invalid JSON, a cut-off tool call, `stop_reason` of max tokens",
              "Parser or schema validation fails; stop reason is not a normal end",
              "Validate, feed the error back, retry at most twice; raise the output token limit if truncation recurs"
            ],
            [
              "Hallucinated tool or argument",
              "Call to a tool that does not exist, or an argument value the model invented",
              "Tool name not in registry; argument fails schema or existence check",
              "Reject with the list of valid tools or values; make arguments enumerations where you can"
            ],
            [
              "Infinite loop",
              "The same call repeated with identical arguments",
              "Same (tool, args) in the last N calls",
              "Nudge once, then stop and escalate"
            ],
            [
              "Goal drift",
              "Steps stop relating to the original request",
              "Periodic check of the plan against the goal; judge on the trace",
              "Re-state the goal in context; cap steps; escalate"
            ],
            [
              "Getting stuck",
              "Different calls, no progress (searching ten paraphrases of the same query)",
              "No new facts or state changes over K steps",
              "Progress metric plus step budget; change strategy or escalate"
            ],
            [
              "Partial completion",
              "Three of five sub-tasks done, then an error or budget hit",
              "Task has a checklist; some items unmarked at exit",
              "Checkpoint progress, resume instead of restarting, return what is done and say what is not"
            ]
          ]
        },
        {
          "type": "p",
          "text": "Notice that only two of these (tool error, malformed output) are caught by plain exception handling. The rest are about behaviour over time, so the detector has to look at the sequence of steps, not one step. That is the main conceptual shift from ordinary service reliability: you monitor trajectories as well as requests. Observability (a separate topic in this course) is what makes that possible, and you should log every step with the tool name, arguments hash, tokens, cost and elapsed time from day one, because you cannot add the detector after the incident."
        },
        {
          "type": "callout",
          "tone": "example",
          "title": "Worked example: why a stuck loop costs so much more than a good run",
          "text": "Take a conversation where step n sends about 800 + 400n input tokens (a fixed system prompt plus history that grows by roughly 400 tokens per step) and about 150 output tokens. A good 6-step run processes the sum for n = 0..5 of (800 + 400n + 150) = 5,700 + 6,000 = 11,700 tokens. A run stuck repeating the same call for 30 steps processes the sum for n = 0..29 = 30 x 950 + 400 x 435 = 28,500 + 174,000 = 202,500 tokens. That is 17.3 times the tokens of the good run, for zero value, at the same per-token price. The growth is quadratic in the number of steps because history is re-sent every step. This is why a step budget is not a courtesy limit; it is the thing that bounds your worst case. The 800, 400 and 150 are illustrative assumptions, not measurements of any model."
        },
        {
          "type": "callout",
          "tone": "practice",
          "title": "In practice: what Anthropic recommends for stopping and for compounding errors",
          "text": "Anthropic's \"Building effective agents\" says agents are commonly given stopping conditions \"such as a maximum number of iterations\" to maintain control, recommends extensive testing in sandboxed environments with guardrails because autonomy brings the risk of compounding errors, and advises you to \"poka-yoke\" your tools, meaning change the arguments so mistakes are harder to make (its example: requiring absolute file paths removed a class of errors in its SWE-bench agent). In the multi-agent research system post the team describes pairing deterministic safeguards such as retry logic and regular checkpoints with the model's adaptability, and says telling the agent a tool is failing so it can adapt works well. I read both pages; the quotes are theirs, the interpretation is mine."
        },
        {
          "type": "p",
          "text": "Two design principles fall out of the taxonomy. First, make wrong calls hard to express. A tool that takes `order_id: string` will receive invented IDs; a tool that takes `order_id` and verifies it exists and belongs to the caller returns a useful error instead. Enumerations beat free text, absolute paths beat relative paths, and a narrow tool (`refund_order`) beats a wide one (`run_sql`). Second, make errors legible to the model. An error that says `400` teaches nothing; an error that says \"field amount_cents must be int, got str '12.50'\" lets the next attempt be right. Both principles cost almost nothing and remove whole rows from the table above."
        }
      ]
    },
    {
      "id": "in-loop-defences",
      "title": "Defences inside the loop: validation, feedback and bounded retries",
      "blocks": [
        {
          "type": "p",
          "text": "The cheapest defence is also the most effective: validate every model-produced tool call against a schema before executing it, and when validation fails, send the error back to the model as the tool result. Do not execute and hope. Do not crash the task. The model then repairs its own mistake in the next step, which is the thing models are decent at. Two limits keep this honest: repairs are bounded (two is a good default), and after the bound you escalate instead of looping."
        },
        {
          "type": "code",
          "lang": "python",
          "source": "\"\"\"Validation with error feedback, bounded repairs, and an idempotent side effect, with a scripted FakeModel.\"\"\"\nimport hashlib\nimport json\n\nSCHEMAS = {\"refund\": {\"order_id\": str, \"amount_cents\": int}}\n\n\nclass FakeModel:\n    \"\"\"Replays a scripted list of tool calls; records the messages it was shown.\"\"\"\n\n    def __init__(self, script):\n        self.script, self.seen = list(script), []\n\n    def next_call(self, messages):\n        self.seen.append(messages[-1])\n        return self.script.pop(0)\n\n\ndef validate(call):\n    \"\"\"Return None if valid, else an error string the MODEL can act on (names the field and the fix).\"\"\"\n    name, args = call[\"name\"], call[\"args\"]\n    if name not in SCHEMAS:\n        return f\"unknown tool '{name}'. Available tools: {sorted(SCHEMAS)}\"\n    for field, typ in SCHEMAS[name].items():\n        if field not in args:\n            return f\"missing required field '{field}' ({typ.__name__}) for tool '{name}'\"\n        if not isinstance(args[field], typ):\n            return f\"field '{field}' must be {typ.__name__}, got {type(args[field]).__name__}: {args[field]!r}\"\n    return None\n\n\nLEDGER = {}   # stands in for the payment provider's idempotency store\n\n\ndef refund(order_id, amount_cents, idempotency_key):\n    if idempotency_key in LEDGER:\n        return {**LEDGER[idempotency_key], \"replayed\": True}\n    LEDGER[idempotency_key] = {\"refund_id\": f\"re_{len(LEDGER) + 1}\", \"amount_cents\": amount_cents}\n    return {**LEDGER[idempotency_key], \"replayed\": False}\n\n\ndef run(model, task_id, max_repairs=2):\n    messages = [{\"role\": \"user\", \"content\": \"Refund order A17 for $12.50\"}]\n    for attempt in range(max_repairs + 1):\n        call = model.next_call(messages)\n        err = validate(call)\n        if err is None:\n            key = hashlib.sha256(f\"{task_id}|{call['name']}|{json.dumps(call['args'], sort_keys=True)}\".encode()).hexdigest()[:16]\n            return refund(**call[\"args\"], idempotency_key=key), attempt\n        print(f\"  attempt {attempt}: rejected -> {err}\")\n        messages.append({\"role\": \"tool_error\", \"content\": err})\n    return {\"escalate\": \"human\", \"reason\": \"validation failed after bounded repairs\"}, max_repairs\n\n\nif __name__ == \"__main__\":\n    good = {\"name\": \"refund\", \"args\": {\"order_id\": \"A17\", \"amount_cents\": 1250}}\n    print(\"scenario 1: hallucinated tool, then string amount, then correct\")\n    m = FakeModel([{\"name\": \"issue_refund\", \"args\": {}},\n                   {\"name\": \"refund\", \"args\": {\"order_id\": \"A17\", \"amount_cents\": \"12.50\"}}, good])\n    print(\"  result:\", run(m, \"task-1\"))\n    print(\"scenario 2: the model never repairs -> escalate, do not loop\")\n    m = FakeModel([{\"name\": \"refund\", \"args\": {}}] * 3)\n    print(\"  result:\", run(m, \"task-2\"))\n    print(\"scenario 3: the whole task is retried after a crash; the side effect happens once\")\n    print(\"  first run :\", run(FakeModel([good]), \"task-3\"))\n    print(\"  retry     :\", run(FakeModel([good]), \"task-3\"))\n    print(\"  ledger size:\", len(LEDGER))",
          "caption": "tool_loop.py in full. validate() returns an error string written for the MODEL: it names the field, the expected type and what was received, and for an unknown tool it lists the valid ones. run() allows at most max_repairs repairs, then returns an escalation instead of raising. The idempotency key is derived from the task ID plus the call, so a retried task reuses the same key."
        },
        {
          "type": "code",
          "lang": "text",
          "source": "scenario 1: hallucinated tool, then string amount, then correct\n  attempt 0: rejected -> unknown tool 'issue_refund'. Available tools: ['refund']\n  attempt 1: rejected -> field 'amount_cents' must be int, got str: '12.50'\n  result: ({'refund_id': 're_1', 'amount_cents': 1250, 'replayed': False}, 2)\nscenario 2: the model never repairs -> escalate, do not loop\n  attempt 0: rejected -> missing required field 'order_id' (str) for tool 'refund'\n  attempt 1: rejected -> missing required field 'order_id' (str) for tool 'refund'\n  attempt 2: rejected -> missing required field 'order_id' (str) for tool 'refund'\n  result: ({'escalate': 'human', 'reason': 'validation failed after bounded repairs'}, 2)\nscenario 3: the whole task is retried after a crash; the side effect happens once\n  first run : ({'refund_id': 're_2', 'amount_cents': 1250, 'replayed': False}, 0)\n  retry     : ({'refund_id': 're_2', 'amount_cents': 1250, 'replayed': True}, 0)\n  ledger size: 2",
          "caption": "Real output of `python3 tool_loop.py` on this machine (Python 3.12, scripted FakeModel, no network). Scenario 1 shows two different rejections repaired in two bounded steps. Scenario 2 shows the model failing to repair and the harness escalating after 3 attempts. In scenario 3 the whole task is replayed but the refund is created once; the ledger shows 2 entries only because scenario 1 created one too."
        },
        {
          "type": "p",
          "text": "**Retries** deserve more care than \"try again\". Retry only errors that can plausibly change on a second try: timeouts, connection resets, 429 and 5xx. Do not retry a 400 or a schema failure with the same input, because it will fail the same way and you will pay for it. Use exponential backoff with jitter so a thousand agents do not retry in lockstep, cap the number of attempts, and cap the total time. The Anthropic API docs give you the pieces for their own API: the status codes include 429 `rate_limit_error`, 500 `api_error`, 504 `timeout_error` and 529 `overloaded_error`; the response may carry `retry-after` and `x-should-retry` headers; and the SDK by default follows `x-should-retry`, retries connection errors, timeouts and statuses 408, 409, 429 and 500 and above, waits as long as `retry-after` says or otherwise uses exponential backoff from 0.5 to 8 seconds. If you are not using the SDK, the docs tell you to follow those headers yourself and use backoff and a retry limit (API errors page, which I read)."
        },
        {
          "type": "callout",
          "tone": "warning",
          "title": "Not every 429 is a rate limit, and not every 400 is your bug",
          "text": "The same page says a 429 can also mean your organization reached its usage tier's monthly spend cap, and that this kind has no `retry-after` header and \"keeps failing until access resumes\", so retrying it hard just wastes time. It also says a 400 is returned when usage reaches a spend limit you set yourself. Treat the error body, not just the status code, as input to your retry policy, and alert a human on spend-cap errors instead of backing off silently. Streaming adds one more case: an error can arrive after a 200 response has started, as a mid-stream error event, which standard HTTP error handling will not see. Wrap the stream consumer, not just the request."
        },
        {
          "type": "p",
          "text": "Where do retries live when the whole agent run can crash, not just one call. For durable execution engines the default is useful to know: Temporal's docs say Activities (the units that touch the outside world) retry by default with exponential backoff, with defaults of a 1 second initial interval, a backoff coefficient of 2.0, a maximum interval of 100 times the initial interval and unlimited attempts, while Workflow executions do not retry by default (Temporal retry policies page, which I read). \"Unlimited attempts\" is a default you should consciously override for anything that costs money per attempt. The agent-orchestration topic in this course covers durable execution in depth; the point here is that retries belong at the layer that knows what is safe to repeat, which leads directly to side effects."
        }
      ]
    },
    {
      "id": "budgets-loops-breakers",
      "title": "Budgets, loop detection, circuit breakers, degradation and escalation",
      "blocks": [
        {
          "type": "p",
          "text": "These five are the structural guards. They share a design rule: **check before you spend, and fail into something useful**. A budget that is checked after the call lets one call blow through the cap. A breaker that fails by raising a stack trace trades an outage for an incident. Each guard should end in a defined next move."
        },
        {
          "type": "code",
          "lang": "python",
          "source": "\"\"\"The three guards from the guide: budget, loop detector, router. Pure functions, no I/O.\"\"\"\nfrom collections import Counter\nfrom dataclasses import dataclass, field\n\n\nclass BudgetExceeded(Exception):\n    def __init__(self, dimension: str):\n        super().__init__(dimension)\n        self.dimension = dimension\n\n\n@dataclass\nclass Budget:\n    \"\"\"Hard caps checked BEFORE each model call, so one call is the most we can overshoot by.\"\"\"\n    max_steps: int = 25\n    max_cost: float = 60_000.0\n    steps: int = 0\n    cost: float = 0.0\n\n    def check(self) -> None:\n        if self.steps >= self.max_steps:\n            raise BudgetExceeded(\"steps\")\n        if self.cost >= self.max_cost:\n            raise BudgetExceeded(\"cost\")\n\n    def charge(self, cost: float) -> None:\n        self.steps += 1\n        self.cost += cost\n\n\n@dataclass\nclass LoopDetector:\n    \"\"\"Trips when the same (tool, args) call appears `limit` times in the last `window` calls.\"\"\"\n    window: int = 6\n    limit: int = 3\n    recent: list = field(default_factory=list)\n\n    def observe(self, tool: str, args: tuple) -> bool:\n        self.recent = (self.recent + [(tool, args)])[-self.window:]\n        return Counter(self.recent).most_common(1)[0][1] >= self.limit\n\n\ndef should_escalate(confidence: float, loop_tripped: bool, budget_hit: bool, floor: float = 0.7) -> bool:\n    \"\"\"Cheap-then-strong: escalate when the cheap run is unsure, looped, or ran out of budget.\"\"\"\n    return loop_tripped or budget_hit or confidence < floor",
          "caption": "guards.py in full (stdlib only). Budget.check() runs BEFORE each model call, so the most it can overshoot is one call. LoopDetector counts identical (tool, args) pairs in a sliding window. should_escalate() is the router's whole decision rule: unsure, looped or out of budget."
        },
        {
          "type": "p",
          "text": "**Budgets.** Track at least three dimensions per task: steps, tokens or cost, and wall-clock time. Make the cap a per-task attribute decided by task type, not one global number. Enforce in the harness, not in the prompt; \"please use at most 10 steps\" is a request, `Budget.check()` is a guarantee. When the cap hits, return what you have: the partial result, the plan, and which sub-tasks remain. A budget that just throws destroys the work already paid for."
        },
        {
          "type": "p",
          "text": "**Loop detection.** The simplest detector is the one above: the same tool with the same arguments three times in the last six calls. Run it on a canonical form of the arguments (sorted keys, trimmed whitespace) or paraphrases slip through. It will not catch a model that rewords the same search ten ways; for that you need a progress signal, such as new distinct sources found or state changed, and a rule like \"no progress in 5 steps means change strategy or stop\". On the first trip, nudge: append a message saying the last three calls were identical and a different approach is needed. On the second, stop. In the simulation below the nudge frees a stuck run 60% of the time (an assumption I chose), which is why the loop detector earns its keep even before it aborts anything."
        },
        {
          "type": "p",
          "text": "**Circuit breakers.** The pattern, as Martin Fowler describes it, wraps a protected call and counts failures; when they reach a threshold the breaker trips, \"all further calls to the circuit breaker return with an error, without the protected call being made at all\", and after a reset timeout it goes half-open and lets a trial call through, closing on success or restarting the timeout on failure (Fowler's CircuitBreaker bliki entry, which I read). For agents, wrap each dependency separately: the model provider, each tool backend, the vector store. The reason is load as much as latency: a struggling dependency that keeps receiving retries from a thousand agents never recovers. The failover code later in this guide includes a breaker and the numbers show what it buys."
        },
        {
          "type": "p",
          "text": "**Graceful degradation** means deciding in advance what the reduced mode is. Options in rough order of preference: serve a cached answer with a freshness note; drop an optional tool and say so; switch to a cheaper or different model; return the partial result; queue the task and tell the user it will complete later. The wrong option is silently returning a worse answer as if nothing happened. OWASP's LLM10 mitigations list \"graceful degradation under load\" next to rate limiting for the same reason."
        },
        {
          "type": "p",
          "text": "**Escalation** is the exit that makes the other guards safe to make strict. When confidence is low, a loop trips, or a budget is hit, hand off: to a stronger model, to a different procedure, or to a person with the full trace attached. The risk is false confidence. A model's self-reported confidence is only a signal and you should measure how well it predicts failure on your own eval set before trusting it. Better triggers are verifiable ones: a schema check failed, a test failed, a citation did not resolve, a required field is missing. OWASP's Excessive Agency entry recommends human-in-the-loop approval for high-impact actions, with the approval enforced in a downstream system or the tool itself rather than left to the model's judgment (OWASP LLM06:2025, which I read)."
        },
        {
          "type": "callout",
          "tone": "example",
          "title": "Worked example: reading a circuit breaker's behaviour in numbers",
          "text": "The simulation below sends one request every 2 seconds for 300 seconds. Provider A hangs until its 30-second timeout from t = 60 s to t = 180 s. With retries only (3 tries each, jittered backoff), 120 of 150 requests succeed, but the p95 latency is 92.9 s because every request during the outage burns multiple 30 s timeouts, and provider A receives 255 calls. Add a breaker with a threshold of 3 failures and a 30 s reset and p95 latency drops to 1.2 s with 92 calls to A, but only 89 requests succeed, because with no alternative, requests are rejected while the breaker is open. The breaker traded availability for speed and load shedding. It only becomes a pure win when there is somewhere else to send the traffic, which is the next section's job."
        }
      ]
    },
    {
      "id": "side-effects",
      "title": "Side-effect safety: idempotency, dry runs, confirmation and undo",
      "blocks": [
        {
          "type": "p",
          "text": "Everything above assumes that repeating a step is safe. For read-only tools it is. For tools that send an email, move money, delete a file or open a ticket it is not, and agents repeat steps for many reasons: the model re-issues a call, your retry layer replays after a timeout, a durable engine re-runs an activity after a worker crash. The syllabus lists four tools for this, and they stack."
        },
        {
          "type": "list",
          "ordered": false,
          "items": [
            "**Idempotency.** Give every side-effecting call a key that is stable across retries and unique per intended effect, and have the server (or your tool wrapper) return the stored result when it sees the key again. Stripe's API documents the canonical form: send an `Idempotency-Key` header, Stripe saves the status code and body of the first request with that key, retries with the same key return the saved response, keys are up to 255 characters, are removed after at least 24 hours, and reusing a key with different parameters is an error (Stripe API reference, which I read). Derive the key from the task ID and the call, as `tool_loop.py` does, not from a random value generated at call time, or a replay will generate a new key and do the effect again.",
            "**Dry run.** Give write tools a `dry_run` mode that validates and returns what would happen (the rows that would be deleted, the email that would be sent) without doing it. Let the agent use it freely and let a human or policy check read it before the real call.",
            "**Confirmation steps.** Insert an approval for actions above a threshold of impact: money over an amount, deletion, anything external-facing. Enforce it in the tool or the downstream system, not in the prompt. OWASP's Excessive Agency guidance is explicit that authorization should be enforced downstream rather than trusting the model's judgment, and that high-impact actions need a human approval.",
            "**Undo.** Prefer actions you can reverse (soft delete, draft instead of send, a transaction you can void) and record enough in the trace to reverse them. Where nothing can be undone, that action is exactly where confirmation is mandatory."
          ]
        },
        {
          "type": "callout",
          "tone": "warning",
          "title": "Idempotency protects against repeats, not against wrong decisions",
          "text": "An idempotent refund tool will refund the right order once, even if called five times. It will not stop the model from refunding the wrong order, because that is a different request with a different key. Idempotency, dry runs and confirmation answer different questions: did it happen twice, what exactly will happen, and should it happen at all. You need all three for anything that touches money or customers. Also keep least privilege in mind: OWASP's list of root causes is excessive functionality, excessive permissions and excessive autonomy, and a tool the agent does not have is a tool it cannot misuse."
        },
        {
          "type": "p",
          "text": "A pattern worth stealing from workflow engines is separating **deciding** from **doing**. The model produces a plan or a proposed call (cheap, repeatable, can be validated and logged); a deterministic executor performs it with idempotency and approval. If the executor crashes, replaying it is safe. If the model changes its mind, nothing has been done yet. Many production agents are shaped this way even when they do not say so."
        }
      ]
    },
    {
      "id": "cost-levers",
      "title": "Cost levers: where the money goes and what moves it",
      "blocks": [
        {
          "type": "p",
          "text": "Start by measuring, because intuition is usually wrong. Cost per task is roughly the sum over steps of input tokens times the input price plus output tokens times the output price, and input tokens dominate in agents because history is re-sent each step. That means the levers that matter most are the ones that reduce repeated input: fewer steps, shorter context, and caching the stable prefix. I will take the syllabus levers in the order I would reach for them."
        },
        {
          "type": "list",
          "ordered": false,
          "items": [
            "**Stop waste first.** Budgets and loop detection (previous section) remove the long tail. In the simulation, the most expensive 1% of baseline tasks accounted for 19% of total spend, and the baseline's worst task cost about 28 times the guarded p95 (9,180,000 against 330,000 units).",
            "**Prompt caching.** The stable start of your prompt (tools, system prompt, early documents) is identical every step. Cache it. Anthropic's docs describe explicit `cache_control` breakpoints, up to four per request, with a default lifetime of 5 minutes refreshed on each hit and an optional 1-hour setting; they say cache reads are priced at a fraction of base input (0.1x by default, lower for some models) and writes cost more (1.25x for the 5-minute TTL, 2x for 1 hour); matching is exact, the cache is hierarchical (tools, then system, then messages) and a change at one level invalidates that level and everything after it; and prompts below a model-specific minimum length are silently not cached, so you must check the `cache_read_input_tokens` and `cache_creation_input_tokens` usage fields (prompt caching page, which I read; check the page for current multipliers and minimums for your model).",
            "**Route by difficulty.** Send easy tasks to a small model and escalate hard ones. Anthropic's \"Building effective agents\" lists this as the routing pattern: easy and common questions go to smaller, cost-efficient models, harder ones to more capable models.",
            "**Batch what is not interactive.** The Message Batches API processes requests asynchronously for a 50 percent cost reduction; most batches finish within an hour, results are available when all complete or after 24 hours, and batches expire if not done in 24 hours (batch processing page, which I read). Evals, backfills and nightly enrichment belong here. Because a batch can outlast a 5-minute cache, the page suggests the 1-hour cache duration for shared context.",
            "**Trim context.** Drop or summarise old tool outputs, truncate large results with a pointer to fetch more, and keep screenshots out of history once acted on. This also helps accuracy.",
            "**Cache tool results.** For read-only tools with stable answers, a TTL cache avoids repeating the call and the latency. Never cache writes.",
            "**Limit reasoning effort.** Where the model has a setting for how much it thinks, use less on routine steps. Check your provider's current parameter names and measure the effect on your eval set, because thinking helps some steps and wastes tokens on others."
          ]
        },
        {
          "type": "callout",
          "tone": "example",
          "title": "Worked example: what caching saves on a 20-step loop",
          "text": "Say the stable prefix (tools plus system prompt) is 10,000 tokens and the agent makes 20 model calls inside the cache lifetime. Uncached, you pay for 20 x 10,000 = 200,000 input tokens at base price. Cached with the 5-minute TTL: one write at 1.25x (12,500 token-equivalents) plus 19 reads at 0.1x (19 x 1,000 = 19,000) = 31,500 token-equivalents, which is 15.75% of the uncached figure, an 84% reduction on that prefix. The growing history after the breakpoint is billed normally, so the whole-request saving is smaller. Three ways to lose the saving: a prefix shorter than the model's minimum cacheable length, a timestamp or request ID early in the prompt (the match is exact), and gaps longer than the TTL between calls. Multipliers are as stated on Anthropic's prompt caching page when I read it; confirm current numbers for your model before budgeting."
        },
        {
          "type": "callout",
          "tone": "practice",
          "title": "In practice: what Anthropic reports about agent token usage",
          "text": "In the multi-agent research system post, Anthropic reports that agents typically use about 4 times more tokens than chat interactions and multi-agent systems about 15 times more, and that token usage by itself explained 80% of the variance in performance on the BrowseComp evaluation (Anthropic engineering blog, as reported by them, which I read). Read both halves. Spending more tokens often buys quality, so cost is a lever you tune against success, not a number to minimise. And because multiples this large are normal, an unmonitored agent has a cost distribution with a fat tail, which is the reason for the budgets and per-task cost reporting in this guide."
        },
        {
          "type": "code",
          "lang": "python",
          "source": "# Request shape from Anthropic's prompt caching page (NOT executed here: needs an API key).\n# Put the stable material first and mark the end of it with a breakpoint.\nresponse = client.messages.create(\n    model=\"<your pinned model id>\",\n    max_tokens=1024,\n    system=[\n        {\"type\": \"text\", \"text\": \"You are a support agent. Policy follows.\"},\n        {\n            \"type\": \"text\",\n            \"text\": \"<the 10,000-token policy and tool guidance, byte-identical on every call>\",\n            \"cache_control\": {\"type\": \"ephemeral\"},        # add \"ttl\": \"1h\" for the 1-hour lifetime\n        },\n    ],\n    messages=conversation,\n)\nu = response.usage\n# Total input = cache_read_input_tokens + cache_creation_input_tokens + input_tokens\nprint(u.cache_creation_input_tokens, u.cache_read_input_tokens, u.input_tokens)",
          "caption": "Schematic, adapted from the example on Anthropic's prompt caching documentation. Log the three usage fields on every call; a cache that silently never hits shows up as cache_read_input_tokens of zero."
        },
        {
          "type": "p",
          "text": "**Routing deserves a caveat.** A router that tries a cheap model first only saves money if the cheap attempt succeeds often enough, and if you can tell cheaply when it did not. The cost of a failed cheap attempt is pure overhead, and in the simulation the router's gain is modest for exactly that reason. Measure the cheap model's pass rate on each task class, and send classes it is bad at straight to the strong model."
        }
      ]
    },
    {
      "id": "latency-levers",
      "title": "Latency levers: streaming, parallelism and not waiting for the big model",
      "blocks": [
        {
          "type": "p",
          "text": "Agent latency is the sum of model calls and tool calls, so there are only three ways to cut it: do fewer sequential steps, make each step faster, and overlap work that is independent. Users also judge latency by when something first appears, so streaming matters even when total time does not change."
        },
        {
          "type": "list",
          "ordered": false,
          "items": [
            "**Stream** model output so the user sees progress, and so long requests do not time out; the Anthropic errors page recommends the streaming API for long-running requests that otherwise hit a 504 `timeout_error`.",
            "**Parallel tool calls.** When the model asks for several independent reads in one turn, run them concurrently. If your harness executes them in sequence you have turned a 300 ms wait into 900 ms for nothing.",
            "**Smaller models for intermediate steps** (classification, extraction, tool-argument formatting) and the large model only where reasoning is needed.",
            "**Shorter prompts.** Fewer input tokens means faster time to first token as well as lower cost.",
            "**Precompute and prefetch.** If you know the first three tool calls for a class of task, issue them before the model asks, then hand the model the results. Warm a cache before the user arrives."
          ]
        },
        {
          "type": "code",
          "lang": "python",
          "source": "\"\"\"Latency levers on fake tools: parallel tool calls and a result cache for read-only tools.\"\"\"\nimport asyncio\nimport time\n\nCALLS = {\"n\": 0}\n\n\nasync def slow_read(name: str) -> str:\n    CALLS[\"n\"] += 1\n    await asyncio.sleep(0.3)                    # stands in for a 300 ms API call\n    return f\"{name}:ok\"\n\n\n_cache: dict[str, tuple[float, str]] = {}\n\n\nasync def cached_read(name: str, ttl_s: float = 60.0) -> str:\n    \"\"\"Only for idempotent, read-only tools. Never cache a write.\"\"\"\n    hit = _cache.get(name)\n    if hit and time.monotonic() - hit[0] < ttl_s:\n        return hit[1]\n    value = await slow_read(name)\n    _cache[name] = (time.monotonic(), value)\n    return value\n\n\nasync def main():\n    names = [\"orders\", \"customer\", \"inventory\"]          # independent: none needs another's output\n    t = time.perf_counter()\n    for n in names:\n        await slow_read(n)\n    print(f\"sequential         {time.perf_counter() - t:.2f}s\")\n    t = time.perf_counter()\n    await asyncio.gather(*(slow_read(n) for n in names))\n    print(f\"parallel           {time.perf_counter() - t:.2f}s\")\n    CALLS[\"n\"] = 0\n    t = time.perf_counter()\n    for _ in range(2):                                    # the agent asks again on its next step\n        await asyncio.gather(*(cached_read(n) for n in names))\n    print(f\"parallel + cache   {time.perf_counter() - t:.2f}s for 2 rounds, {CALLS['n']} real calls (not 6)\")\n\n\nasyncio.run(main())",
          "caption": "latency_demo.py in full. Three independent reads at 300 ms each, run sequentially, then with asyncio.gather, then through a TTL cache for read-only tools. The real call counter proves the cache removed three of six calls."
        },
        {
          "type": "code",
          "lang": "text",
          "source": "sequential         0.90s\nparallel           0.30s\nparallel + cache   0.30s for 2 rounds, 3 real calls (not 6)",
          "caption": "Real output on this machine. Sequential 0.90 s is the sum, parallel 0.30 s is the maximum. The cache makes the second round free."
        },
        {
          "type": "p",
          "text": "Measure latency as a distribution. The Google SRE book makes the standard point that averages hide tail behaviour and percentiles show the shape of the distribution, with a high percentile such as the 99th giving \"a plausible worst-case value\". For agents, p95 task completion time is usually dominated by the runs that looped, retried or escalated, which is why the guards above improve latency as well as cost: in the simulation the guarded configurations cut p95 steps from 30 to 10."
        }
      ]
    },
    {
      "id": "slos",
      "title": "Agent SLOs: promising something measurable",
      "blocks": [
        {
          "type": "p",
          "text": "A service level objective needs an indicator (SLI), a target and a window. The syllabus names the three that fit agents: **task success rate, p95 completion time and cost per task**. Define each precisely or the numbers will argue with each other. The SRE book's guidance applies directly: start from what users care about, keep SLOs few and simple, begin with loose targets you can tighten, and use an error budget so the remaining budget informs release decisions (Google SRE book, service level objectives chapter, which I read)."
        },
        {
          "type": "table",
          "caption": "A starting SLO set for a support-style agent (targets are examples to argue with, not recommendations)",
          "head": [
            "SLI",
            "How it is measured",
            "Example objective"
          ],
          "rows": [
            [
              "Task success rate",
              "Fraction of tasks that pass an automatic grader or a sampled human review. Count escalated-to-human as its own category, not as success or failure.",
              "90% of tasks succeed, 30-day window"
            ],
            [
              "p95 completion time",
              "Wall-clock from task start to final answer, per task type, including retries and escalation",
              "p95 under 60 s for simple tasks"
            ],
            [
              "Cost per task",
              "Sum of model and tool spend divided by tasks, with p95 and max alongside the mean",
              "Mean under a stated amount; p95 under 3x the mean"
            ],
            [
              "Hard-limit hits",
              "Share of tasks ending on a budget, loop or breaker trip",
              "Under 3%, and every one has a trace"
            ]
          ]
        },
        {
          "type": "p",
          "text": "Success rate is the hard one because correctness is not a status code. You need a grader: exact checks where the output is verifiable, an LLM judge or human sample where it is not. Vertical 3 of this course (evals, graders and judges) is the toolkit for that, and your SLO is only as honest as that grader. Track it in production by sampling real traces into the same grader you use offline, so offline and online numbers can be compared."
        },
        {
          "type": "callout",
          "tone": "example",
          "title": "Worked example: an error budget for an agent",
          "text": "You serve 1,000 tasks a day and promise 90% success over 30 days. The error budget is 10% of 30,000 tasks = 3,000 allowed failures a month, about 100 a day. If a prompt change on day 10 pushes failures to 140 a day, you burn 40 extra a day over budget; at that pace the whole 3,000 is spent by day 25 rather than day 30, which is the signal to roll back or fix, not to keep shipping features. If instead you are at 60 a day, you have headroom to try the riskier model upgrade. Escalations to a human are a separate counter, so a rising escalation rate warns you before the success rate falls."
        }
      ]
    },
    {
      "id": "provider-risk-and-upgrades",
      "title": "Provider risk and safe model upgrades",
      "blocks": [
        {
          "type": "p",
          "text": "Your model provider is a dependency that rate-limits you, has outages and retires models on a published schedule. Treat all three as normal operating conditions."
        },
        {
          "type": "p",
          "text": "**Rate limits and outages.** Handle them in layers: SDK or client retries with backoff for transient errors; a circuit breaker so a failing provider is not hammered; a failover chain to a second provider or a second model; and a degraded mode if everything is down. The code below is that stack on a virtual clock. It is a simulation of the control logic, not a test against real providers."
        },
        {
          "type": "code",
          "lang": "python",
          "source": "\"\"\"Provider failover with a circuit breaker, on a virtual clock so the run takes milliseconds.\"\"\"\nimport random\nfrom dataclasses import dataclass\n\n\nclass ProviderError(Exception):\n    \"\"\"Retryable provider failure (429/5xx/timeout in real life). `wasted` = seconds burned.\"\"\"\n\n    def __init__(self, name: str, wasted: float):\n        super().__init__(name)\n        self.wasted = wasted\n\n\n@dataclass\nclass Provider:\n    name: str\n    outage: tuple = (0.0, 0.0)          # [start, end) in virtual seconds\n    outage_mode: str = \"hang\"           # \"hang\": burns the full timeout; \"fast\": 529 after 0.4s\n    timeout_s: float = 30.0\n    calls: int = 0\n\n    def call(self, now: float) -> float:\n        \"\"\"Returns latency in seconds, or raises ProviderError.\"\"\"\n        self.calls += 1\n        if self.outage[0] <= now < self.outage[1]:\n            raise ProviderError(self.name, self.timeout_s if self.outage_mode == \"hang\" else 0.4)\n        return 1.2\n\n\nclass CircuitBreaker:\n    def __init__(self, threshold=3, reset_after=30.0):\n        self.threshold, self.reset_after = threshold, reset_after\n        self.failures, self.opened_at, self.trips = 0, None, 0\n\n    def allow(self, now: float) -> bool:\n        if self.opened_at is None:\n            return True\n        return now - self.opened_at >= self.reset_after      # half-open: let a probe through\n\n    def record(self, ok: bool, now: float) -> None:\n        if ok:\n            self.failures, self.opened_at = 0, None\n            return\n        self.failures += 1\n        if self.failures >= self.threshold:\n            if self.opened_at is None:\n                self.trips += 1\n            self.opened_at = now                             # (re)open and restart the timer\n\n\ndef complete(chain, breakers, now, rng, retries=2):\n    \"\"\"Try each provider in order; per provider, bounded retries with jittered backoff.\"\"\"\n    spent = 0.0\n    for p in chain:\n        br = breakers[p.name]\n        if not br.allow(now + spent):\n            continue                                         # open: skip without touching the provider\n        for attempt in range(retries + 1):\n            try:\n                spent += p.call(now + spent)\n                br.record(True, now + spent)\n                return p.name, spent\n            except ProviderError as e:\n                spent += e.wasted\n                br.record(False, now + spent)\n                if not br.allow(now + spent):\n                    break\n                spent += min(8, 0.5 * 2 ** attempt) * (0.5 + rng.random() / 2)\n    return None, spent\n\n\ndef scenario(label, use_breaker, use_failover):\n    rng = random.Random(1)\n    a = Provider(\"A\", outage=(60, 180))\n    b = Provider(\"B\")\n    chain = [a, b] if use_failover else [a]\n    breakers = {p.name: CircuitBreaker(threshold=3 if use_breaker else 10**9) for p in chain}\n    ok, lat, served = 0, [], {\"A\": 0, \"B\": 0}\n    for i in range(150):                                    # one request every 2s for 300s\n        who, spent = complete(chain, breakers, i * 2.0, rng)\n        lat.append(spent)\n        if who:\n            ok += 1\n            served[who] += 1\n    lat.sort()\n    print(f\"{label:<30} ok={ok:>3}/150  p95={lat[int(.95*150)]:>5.1f}s  \"\n          f\"A calls={a.calls:>3}  served A/B={served['A']}/{served['B']}  trips={breakers['A'].trips}\")\n\n\nif __name__ == \"__main__\":\n    print(\"provider A hangs to its 30s timeout from t=60s to t=180s; 150 requests, one per 2s\")\n    scenario(\"retries only\", use_breaker=False, use_failover=False)\n    scenario(\"retries + breaker\", use_breaker=True, use_failover=False)\n    scenario(\"retries + failover\", use_breaker=False, use_failover=True)\n    scenario(\"retries + breaker + failover\", use_breaker=True, use_failover=True)",
          "caption": "failover.py in full. complete() tries each provider in order with bounded retries; an OPEN breaker means the provider is skipped without a call. The scenario function replays the same 300 s outage under four configurations."
        },
        {
          "type": "code",
          "lang": "text",
          "source": "provider A hangs to its 30s timeout from t=60s to t=180s; 150 requests, one per 2s\nretries only                   ok=120/150  p95= 92.9s  A calls=255  served A/B=120/0  trips=0\nretries + breaker              ok= 89/150  p95=  1.2s  A calls= 92  served A/B=89/0  trips=1\nretries + failover             ok=150/150  p95= 94.1s  A calls=255  served A/B=120/30  trips=0\nretries + breaker + failover   ok=150/150  p95=  1.2s  A calls= 92  served A/B=89/61  trips=1",
          "caption": "Real output. Retries alone: 120/150 succeed and p95 is 92.9 s. Breaker alone: fast but 89/150. Failover alone: all 150 succeed but p95 is still 94.1 s because each request first burns A's timeouts. Breaker plus failover: 150/150 succeed, p95 1.2 s, A receives 92 calls instead of 255."
        },
        {
          "type": "p",
          "text": "The result worth remembering is that **neither mechanism is enough alone**. Failover without a breaker still pays the primary's timeout on every request. A breaker without failover is fast but drops traffic. Together they give both. Two real-world caveats the simulation hides. Second providers are not drop-in: tool schemas, system-prompt sensitivities, context limits and output formats differ, so the failover path needs its own eval run and its own prompts. And quality may differ even when it works, so tag every trace with the provider and model that served it. Some provider features (certain cache behaviours, built-in tools) are not portable at all; keep a list of what you rely on."
        },
        {
          "type": "p",
          "text": "**Pin versions.** Call a specific dated model ID, not an alias that moves. Anthropic's deprecation page defines the lifecycle terms (Active, Legacy, Deprecated, Retired), says deprecated models \"are likely to be less reliable than active models\", states that requests to a retired model fail with a 404 `not_found_error`, and says that for publicly released models it gives at least 60 days' notice before retirement. It also says partner platforms such as Amazon Bedrock set their own retirement schedules, so dates differ by platform, and that a retirement can include the same model's ID without a date. The page offers a Usage export to find which API keys still call deprecated models (model deprecations page, which I read on 14 December 2026)."
        },
        {
          "type": "callout",
          "tone": "practice",
          "title": "In practice: what a retirement notice looks like on the calendar",
          "text": "The Anthropic deprecations page I read lists, among others: Claude Sonnet 4.5 (`claude-sonnet-4-5-20250929`) announced 30 September 2026 and retired on Anthropic-operated platforms on 30 November 2026, with `claude-sonnet-5-5` as the recommended replacement; and Claude Opus 4.5 (`claude-opus-4-5-20251101`) announced 23 November 2026 with retirement on 22 January 2027, replacement `claude-opus-5-5`. That is about 60 days between notice and retirement in both cases. Put differently, a team that finds out from a failing request has already lost the window in which an upgrade could have been evaluated calmly. Subscribe to the notices, run the usage export monthly, and keep an upgrade eval ready to run on any candidate. Treat the dates on that page as current only on the day you read them."
        },
        {
          "type": "p",
          "text": "**Upgrading models is a change request, not a config edit.** A new version can change tool-calling habits, verbosity, refusals, token usage and cost, and it can silently break a prompt that relied on the old behaviour. Provider docs also change parameters between versions; the same page lists sampling parameters removed in a newer API version, which now return a 400. The process I would run:"
        },
        {
          "type": "list",
          "ordered": true,
          "items": [
            "Run the full eval set on old and new, same graders, same tasks, and keep per-task results so you can pair them.",
            "Compare on the tasks where they disagree. Only discordant tasks carry information about which is better. The script below does an exact sign test on them.",
            "Look at cost per task and p95 steps, not just success. A model that is 2 points better and 40% more expensive per task may not be an upgrade for your use.",
            "Canary: send a small slice of live traffic, compare SLIs, and keep the old model one flag away.",
            "Only then switch the default, and record the model ID in every trace so a later regression can be attributed."
          ]
        },
        {
          "type": "code",
          "lang": "python",
          "source": "\"\"\"Paired comparison for a model upgrade: only tasks where old and new DISAGREE carry information.\"\"\"\nfrom math import comb\n\n\ndef sign_test_p(new_wins: int, old_wins: int) -> float:\n    \"\"\"Two-sided exact binomial test on the discordant pairs (null: each is equally likely to win).\"\"\"\n    n, k = new_wins + old_wins, max(new_wins, old_wins)\n    tail = sum(comb(n, i) for i in range(k, n + 1)) / 2**n\n    return min(1.0, 2 * tail)\n\n\ndef decide(n_tasks, new_wins, old_wins, max_regress_pts=2.0, alpha=0.05):\n    net = (new_wins - old_wins) / n_tasks * 100\n    p = sign_test_p(new_wins, old_wins)\n    if p < alpha and net < -max_regress_pts:\n        return f\"BLOCK: new model is worse by {-net:.1f} pts (p={p:.3f})\"\n    if p < alpha and net > 0:\n        return f\"SHIP: new model is better by {net:.1f} pts (p={p:.3f})\"\n    return f\"INCONCLUSIVE: net {net:+.1f} pts, p={p:.3f}; collect more tasks or canary on live traffic\"\n\n\nif __name__ == \"__main__\":\n    print(\"200 tasks, old passes 170 (85%), new passes 176 (88%); new wins 14, old wins 8\")\n    print(\" \", decide(200, 14, 8))\n    print(\"1000 tasks, same rates: new wins 70, old wins 40\")\n    print(\" \", decide(1000, 70, 40))\n    print(\"200 tasks, new model regresses: new wins 5, old wins 17\")\n    print(\" \", decide(200, 5, 17))",
          "caption": "upgrade_gate.py in full. decide() applies a sign test to the discordant pairs and blocks only on a significant regression larger than a threshold."
        },
        {
          "type": "code",
          "lang": "text",
          "source": "200 tasks, old passes 170 (85%), new passes 176 (88%); new wins 14, old wins 8\n  INCONCLUSIVE: net +3.0 pts, p=0.286; collect more tasks or canary on live traffic\n1000 tasks, same rates: new wins 70, old wins 40\n  SHIP: new model is better by 3.0 pts (p=0.005)\n200 tasks, new model regresses: new wins 5, old wins 17\n  BLOCK: new model is worse by 6.0 pts (p=0.017)",
          "caption": "Real output. The first case is the trap: 85% to 88% on 200 tasks looks like a win but has p=0.286, so it is inconclusive. The same rates on 1,000 tasks are significant. The third case shows a regression being blocked."
        },
        {
          "type": "callout",
          "tone": "example",
          "title": "Worked example: why 85% vs 88% on 200 tasks tells you very little",
          "text": "Each pass rate on 200 tasks has a 95% interval of about plus or minus 1.96 x sqrt(0.85 x 0.15 / 200) = 4.9 points, so the two intervals overlap heavily. Pairing helps: old and new disagree on only 22 tasks (new wins 14, old wins 8). If the models were equally good, each disagreement would be a coin flip, and the chance of a split at least as lopsided as 14 to 8 is 0.286 two-sided. Your evidence for \"better\" is weak. Adding tasks, not re-running the same 200, is what fixes it; at 1,000 tasks and the same proportions (70 to 40) the p-value is 0.005. Re-running a stochastic eval several times and averaging reduces noise from sampling but not the noise from having few tasks."
        }
      ]
    },
    {
      "id": "build-it",
      "title": "Build it: budget, loop detector and a cheap-then-strong router, with numbers",
      "blocks": [
        {
          "type": "p",
          "text": "This is the syllabus's practical use case: add a hard budget, a loop detector and a router that tries a cheap model first and escalates on low confidence, then measure cost per task and success rate before and after, and finally simulate a provider outage and show automatic failover. I built it as a simulation so you can run it with no API key and re-run it with different assumptions. **What it proves and what it does not:** it proves the guard logic is correct (nine unit tests pass) and shows how the guards interact, which is the part that surprises people. It does not tell you how much a real model will save you; every probability and price ratio in it is an assumption I chose, listed below. Replace the FakeModel with your real agent and your own 20 to 50 eval tasks to get numbers you can act on."
        },
        {
          "type": "list",
          "ordered": false,
          "items": [
            "Architecture: `guards.py` (Budget, LoopDetector, should_escalate), `agent_sim.py` (the loop, a seeded FakeModel, five configurations), `failover.py` (provider chain and breaker), `test_guards.py` (unit tests). Run with `python3 agent_sim.py`, `python3 failover.py` and `python3 -m unittest test_guards`.",
            "Task mix: 60% easy tasks needing 3 useful steps, 40% hard tasks needing 6.",
            "Model behaviour per step (assumed): the strong model makes progress 96% (easy) or 85% (hard) of the time and emits malformed arguments 2% or 5%; the cheap model makes progress 85% or 35% and emits malformed arguments 5% or 10%. Any other outcome puts the run into a stuck state in which it repeats the same call with 90% probability each step.",
            "Final-answer quality (assumed): the cheap model's answer is wrong on 15% of easy and 40% of hard completions, the strong model's on 3% and 10%. Confidence is higher on average for correct answers but overlaps, so the router sometimes escalates good answers and keeps bad ones.",
            "Cost (assumed): step n sends 800 + 400n input tokens plus 150 output; the strong model costs 12 times the cheap one per token. That ratio is a placeholder, not a price list; check current pricing for your models.",
            "Guards: step cap 25, cost cap 300,000 units per task, loop detector window 6 limit 3 with one nudge then abort, validation errors fed back with at most 2 repairs, router escalates below 0.7 confidence or on a loop or budget hit. The baseline has only a 60-step safety net, the kind of while-loop cap a naive harness has."
          ]
        },
        {
          "type": "code",
          "lang": "python",
          "source": "\"\"\"Simulated agent loop. A seeded FakeModel stands in for a real LLM: every number below is an\nASSUMPTION chosen to look like the failure taxonomy, not a measurement of any real model.\"\"\"\nimport random\nimport statistics as st\nfrom dataclasses import dataclass\n\nfrom guards import Budget, BudgetExceeded, LoopDetector, should_escalate\n\nPRICE = {\"cheap\": 1.0, \"strong\": 12.0}        # assumed relative price per token, not a real price list\nNEED = {\"easy\": 3, \"hard\": 6}                  # useful steps needed to finish\n# per step: P(progress), P(malformed args), remainder = stuck repeating the same call\nSTEP = {(\"cheap\", \"easy\"): (0.85, 0.05), (\"cheap\", \"hard\"): (0.35, 0.10),\n        (\"strong\", \"easy\"): (0.96, 0.02), (\"strong\", \"hard\"): (0.85, 0.05)}\nWRONG = {(\"cheap\", \"easy\"): 0.15, (\"cheap\", \"hard\"): 0.40,   # P(finishes but answer is wrong)\n         (\"strong\", \"easy\"): 0.03, (\"strong\", \"hard\"): 0.10}\nHARD_CAP = 60                                  # the \"we have a while-loop\" safety net of the baseline\n\n\n@dataclass\nclass Result:\n    ok: bool\n    cost: float\n    steps: int\n    runaway: bool = False\n    escalated: bool = False\n\n\ndef call_cost(model: str, step: int) -> float:\n    return (800 + 400 * step + 150) * PRICE[model]   # history is re-sent each step, so cost grows\n\n\ndef run_model(model, diff, rng, budget, detector, feedback):\n    \"\"\"One agent run on one model. Returns (done, correct, confidence, loop_tripped, budget_hit).\"\"\"\n    p_prog, p_bad = STEP[(model, diff)]\n    progress, stuck, nudged = 0, False, False\n    while progress < NEED[diff]:\n        try:\n            budget.check()\n        except BudgetExceeded:\n            return False, False, 0.0, False, True\n        budget.charge(call_cost(model, budget.steps))\n        if stuck and rng.random() < 0.9:            # a stuck model keeps repeating the same call\n            tool, args = \"search\", (\"same query\",)\n        else:\n            stuck = False\n            r = rng.random()\n            if r < p_prog:\n                progress += 1\n                tool, args = \"search\", (f\"q{progress}\",)\n            elif r < p_prog + p_bad:                # malformed arguments\n                tool, args = \"search\", (\"bad args\",)\n                if feedback:                        # validator returns the error; bounded repairs\n                    for _ in range(2):\n                        try:\n                            budget.check()\n                        except BudgetExceeded:\n                            return False, False, 0.0, False, True\n                        budget.charge(call_cost(model, budget.steps))\n                        if rng.random() < 0.85:\n                            progress += 1\n                            break\n                    continue\n                stuck = rng.random() < 0.5          # no feedback: the model often repeats the mistake\n            else:\n                stuck = True\n                tool, args = \"search\", (\"same query\",)\n        if detector and detector.observe(tool, args):\n            if nudged:\n                return False, False, 0.0, True, False   # second trip: stop, let the caller decide\n            nudged = True                               # first trip: tell the model it is looping\n            stuck = rng.random() < 0.4                  # a nudge frees it 60% of the time\n            detector.recent.clear()\n    correct = rng.random() >= WRONG[(model, diff)]\n    conf = rng.uniform(0.6, 1.0) if correct else rng.uniform(0.2, 0.85)\n    return True, correct, conf, False, False\n\n\ndef run_task(seed, *, router, budget_on, loops_on, feedback, cap=300_000.0):\n    rng = random.Random(seed)\n    diff = \"easy\" if rng.random() < 0.6 else \"hard\"\n    caps = dict(max_steps=25, max_cost=cap) if budget_on else dict(max_steps=HARD_CAP, max_cost=1e12)\n    budget = Budget(**caps)\n    first = \"cheap\" if router else \"strong\"\n    det = LoopDetector() if loops_on else None\n    done, correct, conf, loop, hit = run_model(first, diff, rng, budget, det, feedback)\n    escalated = False\n    if router and should_escalate(conf if done else 0.0, loop, hit):\n        escalated = True\n        carry = budget.cost                         # cheap spend is not refunded\n        budget2 = Budget(**caps)\n        det = LoopDetector() if loops_on else None\n        done, correct, conf, loop, hit = run_model(\"strong\", diff, rng, budget2, det, feedback)\n        budget.cost, budget.steps = carry + budget2.cost, budget.steps + budget2.steps\n    return Result(ok=done and correct, cost=budget.cost, steps=budget.steps,\n                  runaway=budget.steps >= HARD_CAP, escalated=escalated)\n\n\ndef pct(xs, q):\n    xs = sorted(xs)\n    return xs[min(len(xs) - 1, int(q * len(xs)))]\n\n\ndef summarise(name, rs):\n    n = len(rs)\n    ok = sum(r.ok for r in rs)\n    cost = [r.cost for r in rs]\n    ok_cost = [r.cost for r in rs if r.ok]\n    print(f\"{name:<34}{ok/n:>7.1%}{st.mean(cost):>10,.0f}{pct(cost, .95):>10,.0f}{max(cost):>11,.0f}\"\n          f\"{pct([r.steps for r in rs], .95):>7}{sum(r.runaway for r in rs):>9}{sum(ok_cost)/max(ok,1):>12,.0f}\")\n\n\nif __name__ == \"__main__\":\n    N = 5000\n    configs = [\n        (\"0 baseline (strong, no guards)\", dict(router=False, budget_on=False, loops_on=False, feedback=False)),\n        (\"1 + step/cost budget\",           dict(router=False, budget_on=True,  loops_on=False, feedback=False)),\n        (\"2 + loop detector\",              dict(router=False, budget_on=True,  loops_on=True,  feedback=False)),\n        (\"3 + validation error feedback\",  dict(router=False, budget_on=True,  loops_on=True,  feedback=True)),\n        (\"4 + cheap-then-strong router\",   dict(router=True,  budget_on=True,  loops_on=True,  feedback=True)),\n    ]\n    print(f\"{N} tasks, seeds 0..{N-1}; cost in abstract token-price units\")\n    print(f\"{'config':<34}{'success':>7}{'mean':>10}{'p95':>10}{'max':>11}{'p95 st':>7}{'runaway':>9}{'cost/ok':>12}\")\n    for name, cfg in configs:\n        summarise(name, [run_task(s, **cfg) for s in range(N)])\n\n    base = sorted((run_task(s, **configs[0][1]).cost for s in range(N)), reverse=True)\n    top = sum(base[: N // 100]) / sum(base)\n    print(f\"\\nbaseline: the most expensive 1% of tasks ({N // 100}) account for {top:.0%} of total spend\")\n    print(\"\\nbudget sweep on config 3 (max_cost per task):\")\n    for cap in (150_000, 200_000, 300_000, 450_000, 700_000):\n        rs = [run_task(s, router=False, budget_on=True, loops_on=True, feedback=True, cap=cap) for s in range(N)]\n        summarise(f\"  cap {cap:>7,}\", rs)",
          "caption": "agent_sim.py in full. run_model() is one agent run on one model: budget check before every call, loop detector fed each call, bounded validation repairs, nudge-then-abort. run_task() composes the router: cheap first, escalate to strong carrying the already-spent cost forward (cheap spend is never refunded). Seeds make every run reproducible."
        },
        {
          "type": "code",
          "lang": "text",
          "source": "5000 tasks, seeds 0..4999; cost in abstract token-price units\nconfig                            success      mean       p95        max p95 st  runaway     cost/ok\n0 baseline (strong, no guards)      93.9%   460,812 2,430,000  9,180,000     30       34     398,410\n1 + step/cost budget                76.3%   134,507   330,000    330,000     10        0      84,679\n2 + loop detector                   82.7%   120,810   330,000    330,000     10        0      97,219\n3 + validation error feedback       85.8%   115,415   330,000    330,000     10        0      98,335\n4 + cheap-then-strong router        84.3%   104,310   341,700    379,700     18        0      82,352\n\nbaseline: the most expensive 1% of tasks (50) account for 19% of total spend\n\nbudget sweep on config 3 (max_cost per task):\n  cap 150,000                       76.2%    97,653   180,600    180,600      7        0      76,290\n  cap 200,000                       78.6%   105,402   225,600    225,600      8        0      80,848\n  cap 300,000                       85.8%   115,415   330,000    330,000     10        0      98,335\n  cap 450,000                       86.6%   117,585   330,000    453,600     10        0     101,298\n  cap 700,000                       86.8%   117,768   330,000    596,400     10        0     101,915",
          "caption": "Real output of `python3 agent_sim.py`, 5,000 seeded tasks per row. Cost is in abstract token-price units. 'runaway' counts tasks that hit the 60-step safety net. cost/ok is total cost of successful tasks divided by their number."
        },
        {
          "type": "p",
          "text": "Read the table from top to bottom, because each row adds one guard:"
        },
        {
          "type": "list",
          "ordered": false,
          "items": [
            "**Baseline.** 93.9% success, but the mean cost is 460,812 and the worst task cost 9,180,000. 34 runs ran into the 60-step net. The cost per successful task is 398,410 units. Some of the best results are bought by letting runs flail until they recover, which is exactly the behaviour you cannot afford in production.",
            "**+ budget.** Mean cost falls 71% to 134,507 and the maximum to 330,000 (the cap plus one call). Success drops 17.6 points to 76.3%, because some runs that would have recovered are cut off. This is the honest cost of a hard cap, and it is why the cap value matters.",
            "**+ loop detector.** Success recovers to 82.7% and mean cost falls again. The nudge frees stuck runs early, so fewer hit the cap.",
            "**+ validation feedback.** 85.8%, the best success among the guarded rows. Cheap and nearly free to implement.",
            "**+ router.** Mean cost falls a further 9.6% to 104,310 and cost per success from 98,335 to 82,352 (16% lower), at 1.5 points less success than the previous row. The router's p95 cost and steps go up (341,700; 18 steps) because the unlucky tail pays for a cheap attempt and then a strong one."
          ]
        },
        {
          "type": "callout",
          "tone": "example",
          "title": "Worked example: reading the budget sweep",
          "text": "The sweep at the bottom of the output varies the per-task cost cap on the fully guarded strong-only configuration. At a cap of 150,000 units success is 76.2% and mean cost 97,653. At 300,000, success is 85.8% and cost 115,415. At 700,000 success is 86.8% and cost 117,768. Going from 150k to 300k buys 9.6 points of success for 17,762 extra units on average (about 18% more spend). Going from 300k to 700k buys 1.0 point for 2,353 units (about 2% more). The knee is near 300,000, about twice the cost of a normal hard task (a successful 6-step run costs 140,400 units at the strong rate). That reading is the method: set the cap from your own task-cost distribution, a little above the cost of a normal difficult success, then re-check when prompts or models change."
        },
        {
          "type": "p",
          "text": "**What to measure on your real agent.** Run your eval set (start with 20 tasks, grow to 100) under each configuration and record per task: success by your grader, total tokens and cost split by input, output and cached, step count, wall-clock time, which guard fired, which model served each step. Report mean and p95 for cost and steps, not only the mean. The comparison that decides things is cost per successful task and the success rate side by side; either alone misleads. Keep the baseline run, as the numbers are meaningless without it."
        },
        {
          "type": "p",
          "text": "**The test that proves the budget works** is the most valuable test in the file: `test_guarded_run_overshoots_cap_by_at_most_one_call` runs 500 seeded tasks and asserts that cost never exceeds the cap plus the most one call can cost. Write that test against your real harness with a model stub that always asks for another tool call, so the budget is exercised on the failure path. Likewise `test_open_breaker_skips_the_provider_entirely` asserts that an open breaker generates zero calls to the provider; a breaker that still calls is a retry loop wearing a hat."
        },
        {
          "type": "code",
          "lang": "text",
          "source": "----------------------------------------------------------------------\nRan 9 tests in 0.014s\n\nOK",
          "caption": "Real output of `python3 -m unittest test_guards` (tail). Nine tests, all passing, covering the budget, detector, router rule, breaker state machine and failover ordering."
        },
        {
          "type": "p",
          "text": "**Simulated outage and failover**, step by step: (1) give the provider interface one `call(now)` method that can raise a retryable error; (2) wrap each provider in its own breaker; (3) in `complete()`, skip a provider whose breaker is open without calling it; (4) on a retryable error, back off with jitter up to a small retry limit; (5) after the limit, move to the next provider; (6) record which provider served each task. The outage scenario above is the acceptance test: with breaker plus failover, 150 of 150 requests succeeded and p95 stayed at 1.2 s while provider A received 92 calls instead of 255."
        }
      ]
    },
    {
      "id": "debugging",
      "title": "Debugging walk-through: a cost spike on a Tuesday",
      "blocks": [
        {
          "type": "p",
          "text": "The scenario is schematic, built to resemble what a real trace store shows; it is not captured from a production system. Alert: mean cost per task is 3.1 times its 7-day average, success rate is flat. Nothing is failing, which is why nobody noticed for six hours. A flat success rate with rising cost points at waste, not breakage, so look at the cost distribution, not the mean."
        },
        {
          "type": "code",
          "lang": "text",
          "source": "task_id   type     steps  cost_units  outcome   guard_fired\nt-90211   refund      7     131,200  success   -\nt-90212   refund      6     118,900  success   -\nt-90213   lookup     48   1,204,500  success   -            <-- 48 steps, no budget hit\nt-90214   refund      8     150,300  success   -\nt-90215   lookup     52   1,388,000  success   -            <-- same\nt-90216   lookup     49   1,251,900  success   -\n\nstep trace for t-90213 (steps 9 to 15 of 48)\n 9  search_orders   {\"customer\":\"C-482\",\"status\":\"open\"}       -> 3 rows\n10  search_orders   {\"customer\":\"C-482\",\"status\":\"open\"}       -> 3 rows\n11  search_orders   {\"status\":\"open\",\"customer\":\"C-482\"}       -> 3 rows\n12  get_order       {\"id\":\"A17\"}                               -> ok\n13  search_orders   {\"customer\":\"C-482\",\"status\":\"open \"}      -> 3 rows\n14  search_orders   {\"customer\":\"C-482\",\"status\":\"open\"}       -> 3 rows\n15  get_order       {\"id\":\"A17\"}                               -> ok",
          "caption": "Schematic evidence, not real output. Costs are in the same abstract units as the simulation. The mean hides the problem; the step column shows that `lookup` tasks run 48 to 52 steps while refunds take 6 to 8, and none hit a guard."
        },
        {
          "type": "p",
          "text": "**Hypothesis 1: the budget is not firing.** Look at the guard column: empty. The configured step cap for `lookup` is 60 (copied from a long-research task type), so 48 steps is under it. That explains why nothing tripped, not why the steps happened."
        },
        {
          "type": "p",
          "text": "**Hypothesis 2: the loop detector is missing a loop.** The trace shows `search_orders` with the same meaning five times in steps 9 to 14, but three spellings: different key order at step 11, and a trailing space in `\"open \"` at step 13. The detector hashes the raw JSON string, so those do not match and the count never reaches 3. Confirm: replay steps 9 to 15 through `LoopDetector` with raw strings (never trips) and with canonical forms (sorted keys, trimmed strings) (trips at step 11)."
        },
        {
          "type": "p",
          "text": "**Root cause, then fix.** Two independent faults let a loop run: a step cap sized for a different task type, and a detector comparing unnormalised arguments. The fixes are, in order: (1) canonicalise arguments before hashing (a unit test with the exact three variants from this trace, written first and seen failing); (2) set per-task-type caps from the observed distribution, here a p99 of successful lookups of about 12 steps times a margin, so 20; (3) add a progress rule so repeated reads of the same result count as no progress even if the arguments differ; (4) add an alert on p95 steps per task type, not just on the mean cost. The remaining question is why the model repeated itself at all. The tool result for `search_orders` returned rows without the field the model needed (a shipping status), and the model kept re-asking. That is a tool-design bug worth its own fix: return the field, or say explicitly that it is not available. A guard stops the bleeding; fixing the tool removes the cause."
        }
      ]
    },
    {
      "id": "connections",
      "title": "Where this connects",
      "blocks": [
        {
          "type": "p",
          "text": "**Vertical 1 (backend, infrastructure, security).** Everything in this guide is a reliability pattern you already know with one new twist: retries, idempotency keys, circuit breakers, error budgets and failover are the same ideas. The twist is that the caller is probabilistic, so you validate its output like untrusted input and you treat loops as a first-class failure. OWASP's \"Unbounded Consumption\" and \"Excessive Agency\" entries are the security framing of the same guards."
        },
        {
          "type": "p",
          "text": "**Vertical 3 (evals, graders, judges).** Your SLO for success rate, your model-upgrade gate and your router's escalation threshold all depend on a grader you trust. The upgrade gate above is a small version of an eval harness comparison. Build the grader first; the rest of this guide quantifies against it. The sandbox guide `sandbox-infra` in Vertical 3 covers the same retry and reaper concerns at rollout scale."
        },
        {
          "type": "p",
          "text": "**Your Deep Research Agent and Verity builds.** A research agent is a long, expensive, multi-step run, which is where budgets, checkpoints and loop detection pay most. The Deep Research guide in this vertical already uses a call budget and crash-safe checkpoints; the version of the experiments here (cost per successful task, p95 steps, guard-hit rate) is what you would add to its eval report. Where an agent in Verity sends anything outward, apply the idempotency and confirmation rules in the side-effects section."
        },
        {
          "type": "p",
          "text": "**Next topics.** The sandboxing and code-execution guide (the next one) is the other half of \"contain the damage\": reliability limits what a bad step costs in money and time, sandboxing limits what it can reach. Observability and orchestration (separate topics) supply the traces and durable execution this guide assumed."
        }
      ]
    },
    {
      "id": "remember",
      "title": "If you only remember five things",
      "blocks": [
        {
          "type": "list",
          "ordered": true,
          "items": [
            "Agents fail over sequences, not single calls, so monitor trajectories: steps, repeated calls, cost per task, and which guard fired.",
            "Check budgets before the call, not after, and make the cap per task type from your own cost distribution. A hard cap trades some success for a bounded worst case, and you should measure that trade.",
            "Validate model output like untrusted input, return errors the model can act on, retry only what can change, and escalate after a bound instead of looping.",
            "Make side effects idempotent, previewable and approvable, with keys derived from the task so a replay does nothing new.",
            "Pin model versions, pair a circuit breaker with failover (neither alone is enough), and gate every model upgrade on your eval set with a paired comparison and a canary."
          ]
        },
        {
          "type": "p",
          "text": "Everything quantitative in the build section is from a simulation with assumed probabilities, run on 14 December 2026; treat it as a worked method, and rerun it with your own agent. Provider details are as stated on the cited pages on the day I read them."
        }
      ]
    }
  ],
  "sources": [
    {
      "title": "Anthropic: Building effective agents",
      "url": "https://www.anthropic.com/engineering/building-effective-agents",
      "note": "Stopping conditions, sandboxed testing and guardrails, the routing pattern for cheaper models, and poka-yoke tool design. Read in full."
    },
    {
      "title": "Anthropic: How we built our multi-agent research system",
      "url": "https://www.anthropic.com/engineering/multi-agent-research-system",
      "note": "Compounding errors, checkpoint and resume, retries paired with model adaptation, rainbow deployments and token-usage multipliers."
    },
    {
      "title": "Claude API docs: Prompt caching",
      "url": "https://platform.claude.com/docs/en/build-with-claude/prompt-caching",
      "note": "cache_control shape, TTLs, pricing multipliers, minimum lengths, invalidation hierarchy and usage fields. First 100,000 characters read."
    },
    {
      "title": "Claude API docs: Errors",
      "url": "https://platform.claude.com/docs/en/api/errors",
      "note": "HTTP status codes and types, retry and x-should-retry behaviour, spend-cap 429s and mid-stream errors."
    },
    {
      "title": "Claude API docs: Model deprecations",
      "url": "https://platform.claude.com/docs/en/about-claude/model-deprecations",
      "note": "Lifecycle terms, 60-day notice policy, retirement dates and replacements, partner-platform differences."
    },
    {
      "title": "Claude API docs: Batch processing",
      "url": "https://platform.claude.com/docs/en/build-with-claude/batch-processing",
      "note": "50 percent cost reduction, 24-hour window, limits, and the advice to use the 1-hour cache with batches."
    },
    {
      "title": "Google SRE book: Service Level Objectives",
      "url": "https://sre.google/sre-book/service-level-objectives/",
      "note": "SLIs, SLOs, percentiles over averages, error budgets and how to choose targets."
    },
    {
      "title": "OWASP GenAI: LLM10:2025 Unbounded Consumption",
      "url": "https://genai.owasp.org/llmrisk/llm102025-unbounded-consumption/",
      "note": "Denial of Wallet and the mitigation list including timeouts, quotas, graceful degradation and monitoring."
    },
    {
      "title": "OWASP GenAI: LLM06:2025 Excessive Agency",
      "url": "https://genai.owasp.org/llmrisk/llm062025-excessive-agency/",
      "note": "Root causes (functionality, permissions, autonomy) and prevention including downstream authorization and human approval."
    },
    {
      "title": "Temporal: Retry policies",
      "url": "https://docs.temporal.io/encyclopedia/retry-policies",
      "note": "Default retry behaviour of activities versus workflows and the default interval, coefficient and attempt settings."
    },
    {
      "title": "Stripe API: Idempotent requests",
      "url": "https://docs.stripe.com/api/idempotent_requests",
      "note": "The reference design for idempotency keys: saved results, key length, expiry and parameter-mismatch errors."
    },
    {
      "title": "Martin Fowler: CircuitBreaker",
      "url": "https://martinfowler.com/bliki/CircuitBreaker.html",
      "note": "Closed, open and half-open states and why a breaker protects the struggling dependency."
    }
  ]
}
