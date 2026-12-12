import type { Topic } from '../schema'

export const topic: Topic = {
  slug: 'observability',
  number: 10,
  title: 'Observability',
  tier: 'Tier 2 · Infrastructure & DevOps',
  emoji: '🔭',
  blurb: 'Metrics, logs, traces, OpenTelemetry, SLOs.',
  chains: [
    // ───────────────────────── A. Metric types ─────────────────────────
    {
      id: 'obs-metric-types',
      title: 'Counters, gauges, histograms and summaries',
      level: 'warmup',
      setup:
        "You're interviewing for a platform role at a payments company. The interviewer opens with the metrics you would add to a new checkout API.",
      steps: [
        {
          id: 'obs-metric-types-1',
          kind: 'open',
          interviewer:
            "You're adding Prometheus metrics to a new checkout API. I want request count, the number of requests currently in flight, and request latency. Which metric type do you use for each, and why?",
          modelAnswer:
            "Request count is a **counter**: it only goes up and resets to zero on restart. I never graph it raw, I wrap it in `rate()`, which also handles those resets. In-flight requests is a **gauge**, because it goes up and down and I care about the current value.\n\nLatency is a **histogram**. It stores cumulative counts per bucket plus a sum and a count, so I can compute percentiles at query time with `histogram_quantile`, and, crucially, I can aggregate buckets across all instances before computing the quantile. A **summary** computes quantiles inside each process, which is cheaper to query and more exact for that one instance, but you can't meaningfully average or merge p99s from ten pods. So for a fleet I default to histograms.\n\nThe catch with histograms is that bucket boundaries decide your accuracy. Percentiles are interpolated inside a bucket, so I pick boundaries around my SLO threshold, for example 100ms, 250ms and 500ms if the SLO is 300ms. I would also keep an eye on series count, since every bucket is its own series per label combination.",
          keyPoints: [
            'Counter for monotonically increasing counts, always queried with rate()',
            'Gauge for values that go up and down such as in-flight requests',
            'Histogram for latency because buckets aggregate across instances',
            'Summary quantiles cannot be aggregated across pods',
            'Bucket boundaries should surround the SLO threshold',
          ],
          code: {
            lang: 'typescript',
            caption: 'prom-client definitions for the three signals.',
            source:
              "import client from 'prom-client'\n\nexport const requests = new client.Counter({\n  name: 'checkout_requests_total',\n  help: 'Checkout requests',\n  labelNames: ['route', 'status'],\n})\n\nexport const inFlight = new client.Gauge({\n  name: 'checkout_in_flight_requests',\n  help: 'Requests currently being served',\n})\n\nexport const latency = new client.Histogram({\n  name: 'checkout_request_duration_seconds',\n  help: 'Request latency in seconds',\n  labelNames: ['route'],\n  buckets: [0.05, 0.1, 0.25, 0.5, 1, 2.5, 5],\n})",
          },
        },
        {
          id: 'obs-metric-types-2',
          kind: 'mcq',
          bridge: "That's the right split. Let me push on why you chose a histogram over a summary.",
          interviewer:
            'You run 40 replicas and want one fleet-wide p99 on a dashboard. Why is a histogram the better fit than a summary?',
          options: [
            {
              text: 'Histograms are exact, while summaries only approximate the quantile.',
              why: 'Backwards on the key point. A histogram estimates the quantile by interpolating inside a bucket, so its accuracy depends on bucket boundaries. A summary can be very accurate for one process.',
            },
            {
              text: 'Histogram bucket counters can be summed across instances before computing the quantile, while pre-computed summary quantiles cannot be merged.',
              why: 'Correct. Bucket counts are plain counters, so you can sum them across all replicas and then run histogram_quantile on the merged distribution. A p99 from each pod cannot be averaged or combined into a correct fleet p99.',
            },
            {
              text: 'Histograms store every individual observation so any percentile can be computed later.',
              why: 'A histogram stores only counts per bucket, a sum and a count. Individual observations are discarded, which is exactly why bucket choice matters.',
            },
            {
              text: 'Summaries are deprecated and no longer supported by Prometheus client libraries.',
              why: 'Summaries are still supported. They are just a poor fit when you need to aggregate across instances.',
            },
          ],
          answerIndex: 1,
        },
        {
          id: 'obs-metric-types-3',
          kind: 'oneword',
          bridge: 'Good. Now back to the counter, because people trip on it constantly.',
          interviewer:
            'A raw counter only ever climbs, so graphing it is useless. Which PromQL function turns it into a per-second rate and copes with counter resets?',
          accepted: ['rate', 'rate()'],
          explanation:
            'rate() computes the per-second average increase over a range window and detects counter resets (a drop in value) by treating them as a restart from zero. irate() uses only the last two samples, which makes it twitchy and a poor choice for alerts.',
        },
        {
          id: 'obs-metric-types-4',
          kind: 'code-bug',
          bridge: 'Last one on this. A teammate says the p99 panel is stuck at the top bucket. Have a look at their instrumentation.',
          interviewer: 'The histogram below is named in seconds and the dashboard shows every request as slower than 2.5 seconds. Click the buggy line.',
          code: {
            lang: 'typescript',
            source:
              "import client from 'prom-client'\n\nconst latency = new client.Histogram({\n  name: 'http_request_duration_seconds',\n  help: 'Request latency',\n  labelNames: ['route', 'status'],\n  buckets: [0.05, 0.1, 0.25, 0.5, 1, 2.5],\n})\n\nexport function observe(route: string, status: number, startedAt: number) {\n  latency.labels(route, String(status)).observe(Date.now() - startedAt)\n}",
          },
          bugLines: [11],
          explanation:
            'Date.now() - startedAt is in milliseconds, but the metric and its buckets are in seconds. A 120ms request is recorded as 120, which lands in the +Inf bucket, so every quantile reads as the top finite bucket. Convert to seconds, and keep base units (seconds, bytes) in metric names.',
          fixedSource:
            "import client from 'prom-client'\n\nconst latency = new client.Histogram({\n  name: 'http_request_duration_seconds',\n  help: 'Request latency',\n  labelNames: ['route', 'status'],\n  buckets: [0.05, 0.1, 0.25, 0.5, 1, 2.5],\n})\n\nexport function observe(route: string, status: number, startedAt: number) {\n  latency.labels(route, String(status)).observe((Date.now() - startedAt) / 1000)\n}",
        },
      ],
      takeaway:
        'Counters for totals (always through rate), gauges for current values, histograms for aggregatable latency with buckets chosen around the SLO, and base units everywhere.',
    },

    // ───────────────────────── B. Cardinality ─────────────────────────
    {
      id: 'obs-cardinality',
      title: 'High-cardinality labels and the Prometheus memory bill',
      level: 'core',
      setup:
        "Prometheus at your company just got OOM-killed. The interviewer says a recent deploy added a label and wants to know how you'd handle it.",
      steps: [
        {
          id: 'obs-cardinality-1',
          kind: 'open',
          interviewer:
            "Prometheus memory tripled overnight and it's now OOM-killing. Someone shipped a change to the API metrics yesterday. How do you confirm the cause, and how do you stop it from happening again?",
          modelAnswer:
            "My first suspect is cardinality. Every unique combination of label values is its own time series, and Prometheus keeps the active series in memory in the head block. If someone added `user_id` or a raw URL as a label, series count multiplies by the number of users or distinct paths, and memory grows roughly with it.\n\nTo confirm, I would check the TSDB status page, `/api/v1/status/tsdb`, which lists the top metrics and label names by series count, and graph `prometheus_tsdb_head_series` against the deploy time. A query like `topk(10, count by (__name__) ({__name__=~\".+\"}))` also works but is expensive, so I'd be careful running it during an incident.\n\nImmediate fix: roll back the change, or drop the label at ingest with `metric_relabel_configs` and `labeldrop`. The old high-cardinality series age out of the head after a couple of hours.\n\nPrevention: a review rule that labels must come from a small bounded set, `sample_limit` and `label_limit` on scrape jobs so one bad target is rejected instead of taking everything down, and an alert on head series growth. Per-user detail belongs in logs or traces, not metric labels.",
          keyPoints: [
            'Each label combination is a series held in memory in the head block',
            'Confirms with the TSDB status page or prometheus_tsdb_head_series against the deploy time',
            'Immediate fix by rollback or labeldrop in metric_relabel_configs',
            'sample_limit and label_limit as guardrails per scrape job',
            'Per-user detail belongs in logs and traces',
          ],
          code: {
            lang: 'yaml',
            caption: 'Contain the blast radius per scrape job.',
            source:
              "scrape_configs:\n  - job_name: checkout\n    sample_limit: 50000\n    label_limit: 30\n    static_configs:\n      - targets: ['checkout:9100']\n    metric_relabel_configs:\n      - action: labeldrop\n        regex: user_id",
          },
        },
        {
          id: 'obs-cardinality-2',
          kind: 'mcq',
          bridge: "Good, you've got the mechanism. Let's check you know what a safe label looks like.",
          interviewer: 'Which of these is the safest value to use as a Prometheus label on an HTTP request counter?',
          options: [
            {
              text: 'The raw request path, such as /orders/8841237',
              why: 'Every distinct order ID creates a new series. Raw paths are an unbounded set and a classic cardinality bomb.',
            },
            {
              text: 'The trace ID of the request',
              why: 'Unique per request, so every request creates a new series. Trace IDs belong in exemplars or logs, not in labels.',
            },
            {
              text: 'The route template, such as /orders/:id',
              why: 'Correct. The set of route templates is bounded by your code, so cardinality stays small and predictable.',
            },
            {
              text: 'The authenticated user ID',
              why: 'Bounded only by your user base. With a million users this multiplies every other label and exhausts memory.',
            },
          ],
          answerIndex: 2,
        },
        {
          id: 'obs-cardinality-3',
          kind: 'code-bug',
          bridge: 'Right. Here is a middleware someone wrote after reading half a tutorial.',
          interviewer: 'This metric is going to blow up Prometheus in production. Click the line responsible.',
          code: {
            lang: 'typescript',
            source:
              "import express from 'express'\nimport client from 'prom-client'\n\nconst httpRequests = new client.Counter({\n  name: 'http_requests_total',\n  help: 'Requests by route',\n  labelNames: ['method', 'route', 'status'],\n})\n\nconst app = express()\n\napp.use((req, res, next) => {\n  res.on('finish', () => {\n    httpRequests.labels(req.method, req.originalUrl, String(res.statusCode)).inc()\n  })\n  next()\n})",
          },
          bugLines: [14],
          explanation:
            'req.originalUrl includes real IDs and query strings, so every distinct URL becomes a new series under the label named route. Use the matched route pattern, and a fixed fallback such as unmatched for 404s so scanners hitting random paths cannot create series either. With mounted routers, combine req.baseUrl with the route path.',
          fixedSource:
            "import express from 'express'\nimport client from 'prom-client'\n\nconst httpRequests = new client.Counter({\n  name: 'http_requests_total',\n  help: 'Requests by route',\n  labelNames: ['method', 'route', 'status'],\n})\n\nconst app = express()\n\napp.use((req, res, next) => {\n  res.on('finish', () => {\n    httpRequests.labels(req.method, req.route?.path ?? 'unmatched', String(res.statusCode)).inc()\n  })\n  next()\n})",
        },
        {
          id: 'obs-cardinality-4',
          kind: 'open',
          bridge: "Okay. Now a product manager shows up with a real requirement.",
          interviewer:
            "Product wants latency broken down per customer for the 20 biggest enterprise accounts, because those contracts have SLAs. You have 40,000 customers in total. How do you deliver that without wrecking Prometheus?",
          modelAnswer:
            "I would not put customer ID on the general latency histogram. Forty thousand customers times routes times buckets is far too many series. Instead I have a few options with different trade-offs.\n\nFor the 20 contract customers specifically, a bounded label works: map each request to a `customer_tier` label, or to the customer name only if it's in an allowlist and `other` for everyone else. That caps the label at 21 values, and I can put it on a separate, narrower histogram with fewer buckets rather than on every metric.\n\nFor anything beyond that, per-customer questions are really debugging questions, so they belong in traces and logs. I'd attach `customer.id` as a span attribute and a structured log field, and use exemplars to jump from a slow histogram bucket to a trace. If product needs flexible slicing across all 40,000, that's a job for a backend built for high-cardinality events, not for Prometheus.\n\nI'd confirm the cost before shipping by checking series count for the new metric in a staging environment, and set `sample_limit` so a bug in the allowlist can't run away.",
          keyPoints: [
            'Refuses to label the general histogram with an unbounded customer ID',
            'Bounded allowlist plus an other bucket for the contract customers',
            'Uses a narrower dedicated metric to cap series',
            'Pushes per-customer debugging to traces, logs and exemplars',
            'Validates series count before shipping and keeps sample_limit as a guard',
          ],
        },
      ],
      takeaway:
        'A label is a bounded dimension, not a place to store identity. Use route templates and allowlisted tiers in metrics, and put unbounded identifiers in traces and logs.',
    },

    // ───────────────────────── C. PromQL ─────────────────────────
    {
      id: 'obs-promql',
      title: 'PromQL: rate, aggregation and histogram_quantile',
      level: 'core',
      setup:
        "The interviewer shares a Grafana panel with a suspicious p99 line and asks how you'd build the query properly.",
      steps: [
        {
          id: 'obs-promql-1',
          kind: 'open',
          interviewer:
            'You have a histogram called http_request_duration_seconds with labels service, instance and route. Write me the PromQL for p99 latency per service over the last 5 minutes, and explain each piece.',
          modelAnswer:
            "The query is `histogram_quantile(0.99, sum by (le, service) (rate(http_request_duration_seconds_bucket[5m])))`. I read it inside out.\n\n`http_request_duration_seconds_bucket` is the per-bucket cumulative counter. `rate(...[5m])` turns each into a per-second increase over the window, handling resets. Then `sum by (le, service)` merges all instances and routes while keeping the bucket boundary label `le`, which is the part people forget. `histogram_quantile` needs `le` to rebuild the distribution, and it linearly interpolates inside the bucket where the 99th percentile falls.\n\nTwo caveats I'd mention. First, accuracy is limited by bucket layout: if the answer falls in the 1s to 2.5s bucket, the result is an estimate somewhere in that range. Second, I aggregate buckets, never the quantiles. Averaging per-instance p99s is mathematically wrong.\n\nI'd also keep this in a recording rule so dashboards and alerts share one definition and the query isn't recomputed on every panel refresh.",
          keyPoints: [
            'rate() on the _bucket series first, then aggregate',
            'sum by (le, service) keeps the le label',
            'histogram_quantile interpolates inside a bucket, so bucket layout limits accuracy',
            'Aggregates buckets, never averages quantiles',
            'Suggests a recording rule for reuse',
          ],
          code: {
            lang: 'text',
            caption: 'p99 per service, plus a recording rule form.',
            source:
              "histogram_quantile(\n  0.99,\n  sum by (le, service) (rate(http_request_duration_seconds_bucket[5m]))\n)",
          },
        },
        {
          id: 'obs-promql-2',
          kind: 'code-bug',
          bridge: 'Exactly. Now a colleague gave me this version for the fleet-wide p99 panel, and the number looks too optimistic.',
          interviewer: 'Click the line with the statistical mistake.',
          code: {
            lang: 'text',
            source:
              "# p99 per service, fleet-wide\navg by (service) (histogram_quantile(0.99, sum by (le, instance, service) (rate(http_request_duration_seconds_bucket[5m]))))",
          },
          bugLines: [2],
          explanation:
            'It computes a p99 per instance and then averages them. An average of percentiles is not the percentile of the combined traffic, and it hides one slow instance behind several healthy ones. Sum the buckets across instances first (sum by (le, service)), then take the quantile once.',
          fixedSource:
            "# p99 per service, fleet-wide\nhistogram_quantile(0.99, sum by (le, service) (rate(http_request_duration_seconds_bucket[5m])))",
        },
        {
          id: 'obs-promql-3',
          kind: 'code-fill',
          bridge: 'Fixed. Now the other query every service needs, the error ratio.',
          interviewer: 'Complete the 5xx error ratio per service. The same counter-to-rate function goes in both blanks.',
          lang: 'text',
          template:
            'sum by (service) (___(http_requests_total{status=~"5.."}[5m]))\n/\nsum by (service) (___(http_requests_total[5m]))',
          blanks: [['rate'], ['rate']],
          explanation:
            'Both sides use rate() over the same window so the numerator and denominator are comparable per-second rates. Dividing raw counters would compare totals since process start. Matching with by (service) on both sides makes the division pair up per service.',
        },
        {
          id: 'obs-promql-4',
          kind: 'open',
          bridge: 'Nice. One more thing on rate that bites teams in practice.',
          interviewer:
            'Your 5xx alert uses rate over a 30 second window and the panel is full of gaps and spikes. How do you pick the range window, and what does rate actually do when a pod restarts?',
          modelAnswer:
            "`rate()` needs at least two samples inside the window to produce a value. With a 15 second scrape interval, a 30 second window can easily contain only one sample or none after a missed scrape, so you get gaps. A common rule of thumb is a window of at least four times the scrape interval. For alerting I usually use 5 minutes, because it smooths scrape jitter without hiding a real outage for too long.\n\nOn a restart, the counter drops back to zero. `rate()` detects a decrease and assumes a reset, so it treats the post-restart value as an increase from zero. That makes it safe for counters. It also extrapolates to the window edges, so the numbers are estimates and won't match a log count exactly.\n\nI avoid `irate()` for alerts because it only looks at the last two samples and is very spiky. It's okay for zooming into a fast-moving graph. In Grafana I'd use `$__rate_interval` so the window adapts to the scrape interval and the panel's zoom level.",
          keyPoints: [
            'rate needs at least two samples in the window',
            'Window of roughly four times the scrape interval or more',
            'Handles counter resets by assuming a restart from zero',
            'Avoids irate for alerts',
            'Uses $__rate_interval in Grafana',
          ],
        },
      ],
      takeaway:
        'Rate first, aggregate second, quantile last, and always keep le. Never average quantiles, and size the range window to the scrape interval.',
    },

    // ───────────────────────── D. Structured logging ─────────────────────────
    {
      id: 'obs-logs-structured',
      title: 'Structured logs, correlation IDs and log levels',
      level: 'warmup',
      setup:
        "You're in an interview for a backend role. The interviewer describes a team that still greps plain-text logs across twelve services.",
      steps: [
        {
          id: 'obs-logs-structured-1',
          kind: 'open',
          interviewer:
            'A support ticket says order 8841 failed at 14:02, and the request crossed four services. Everything logs free-form text today. What would you change so that you can follow that one request end to end?',
          modelAnswer:
            "I would move to structured JSON logs with a consistent set of fields: timestamp, level, service, message, and above all a **request ID** or, better, the **trace ID**. Free text means regexes and guesswork. JSON lets the log backend filter on fields, like `order_id=8841`.\n\nThe correlation part is the real fix. At the edge I accept or generate a request ID, return it in a response header so support can quote it, and propagate it on every outbound call. Inside a service I keep it in async context, in Node `AsyncLocalStorage`, so every log line picks it up automatically rather than relying on developers to pass it around. If tracing is in place I'd log the trace ID and span ID too, which gives a one-click jump from log to trace.\n\nTwo cautions. Validate any inbound request ID: length and charset, otherwise it's a log injection vector. And never log secrets or personal data. I would verify success by taking a real failed order and checking I can pull all four services' lines with a single query.",
          keyPoints: [
            'JSON with consistent field names instead of free text',
            'Request ID or trace ID generated at the edge and propagated downstream',
            'Context stored once per request so every line includes it automatically',
            'Logs the trace ID for log-to-trace jumps',
            'Validates inbound IDs and keeps secrets out of logs',
          ],
          code: {
            lang: 'typescript',
            caption: 'Attach the request ID to every log line via async context.',
            source:
              "import { AsyncLocalStorage } from 'node:async_hooks'\nimport { randomUUID } from 'node:crypto'\nimport pino from 'pino'\nimport type { NextFunction, Request, Response } from 'express'\n\nconst als = new AsyncLocalStorage<{ requestId: string }>()\nexport const logger = pino({ mixin: () => als.getStore() ?? {} })\n\nexport function requestContext(req: Request, res: Response, next: NextFunction) {\n  const inbound = req.header('x-request-id')\n  const requestId = inbound && /^[A-Za-z0-9-]{8,64}$/.test(inbound) ? inbound : randomUUID()\n  res.setHeader('x-request-id', requestId)\n  als.run({ requestId }, next)\n}",
          },
        },
        {
          id: 'obs-logs-structured-2',
          kind: 'mcq',
          bridge: 'Good. Let me check how you pick levels, since that drives both noise and cost.',
          interviewer:
            'Your payment provider returns a 503 on the first attempt, your client retries, and the second attempt succeeds. At which level should the 503 be logged?',
          options: [
            {
              text: 'ERROR, because an upstream call failed',
              why: 'The user was not affected and the system recovered. Logging recovered blips as ERROR trains people to ignore ERROR and inflates error dashboards.',
            },
            {
              text: 'WARN, because it was degraded but recovered',
              why: 'Correct. Something unexpected happened and may be worth trending, but the request succeeded. WARN fits, and a rising WARN rate is a useful early signal.',
            },
            {
              text: 'DEBUG, because the retry succeeded',
              why: 'This hides a real dependency problem. If the provider starts failing 30% of calls you want to see it in production without turning on debug logs.',
            },
            {
              text: 'FATAL, because payments are critical',
              why: 'FATAL means the process cannot continue. A recovered retry is nowhere near that.',
            },
          ],
          answerIndex: 1,
        },
        {
          id: 'obs-logs-structured-3',
          kind: 'code-bug',
          bridge: 'Agreed. Now, a security reviewer flagged this login handler in a pull request.',
          interviewer: 'Click the line that will leak data into your log pipeline.',
          code: {
            lang: 'typescript',
            source:
              "app.post('/login', async (req, res) => {\n  const user = await verify(req.body.email, req.body.password)\n  logger.info({ body: req.body, ok: Boolean(user) }, 'login attempt')\n  res.status(user ? 200 : 401).end()\n})",
          },
          bugLines: [3],
          explanation:
            'Logging req.body writes the plaintext password (and the email) into logs, which are usually retained for weeks, shipped to third parties and readable by far more people than the user database. Log only a stable non-sensitive identifier and the outcome, and add pino redact paths as a safety net for accidental leaks.',
          fixedSource:
            "app.post('/login', async (req, res) => {\n  const user = await verify(req.body.email, req.body.password)\n  logger.info({ userId: user?.id, ok: Boolean(user) }, 'login attempt')\n  res.status(user ? 200 : 401).end()\n})",
        },
        {
          id: 'obs-logs-structured-4',
          kind: 'open',
          bridge: 'Good catch. Last angle: finance is now asking about the logging bill.',
          interviewer:
            'The log platform invoice doubled in a quarter. Walk me through how you bring volume and cost down without losing the ability to debug incidents.',
          modelAnswer:
            "I'd start by measuring where the bytes come from: volume per service, per level and per message pattern. Usually a handful of noisy sources, like health checks, debug lines left on, or a retry loop, account for most of it.\n\nThen the levers, from cheapest to most invasive. Drop or sample the low-value stuff at the source or in the collector: health-check logs, successful 200 requests, and debug level in production. Keep **100% of errors and warnings**, and maybe sample successes at one in ten, while keeping the trace ID so sampled lines stay correlated. Where I only need a count, emit a metric instead of logging every event, since a counter costs almost nothing.\n\nOn the storage side, tier retention: say 7 days hot and searchable, then cheaper object storage for compliance. Conceptually this is where Loki and Elasticsearch differ. Loki indexes only a small set of labels and keeps compressed log chunks, so it's cheap to store but you must keep labels low-cardinality. ELK indexes the full text, which gives richer search at a higher cost.\n\nI'd track the cost per GB ingested and alert on sudden volume growth by service.",
          keyPoints: [
            'Measures volume by service, level and pattern first',
            'Drops or samples health checks, successes and debug logs but keeps all errors',
            'Replaces count-only logs with metrics',
            'Tiers retention between hot and cold storage',
            'Explains Loki indexes labels only versus ELK full-text indexing',
          ],
        },
      ],
      takeaway:
        'Structured fields plus a propagated correlation ID make logs queryable. Control cost by sampling the boring, keeping every error, and using metrics for counts.',
    },

    // ───────────────────────── E. Traces ─────────────────────────
    {
      id: 'obs-traces-basics',
      title: 'Traces, context propagation and sampling',
      level: 'core',
      setup:
        "The interviewer describes a checkout flow that fans out to five services and occasionally takes four seconds, and asks you how tracing helps.",
      steps: [
        {
          id: 'obs-traces-basics-1',
          kind: 'open',
          interviewer:
            "Checkout normally takes 300ms but about one request in a hundred takes four seconds, and it touches five services. Explain how a distributed trace finds the slow dependency, and how the trace stays connected across service boundaries.",
          modelAnswer:
            "A trace is the tree of work for one request. Each unit of work is a **span** with a name, start time, duration, attributes and a parent span ID. If I open the trace of a slow request, the waterfall shows which span is long and whether the time is spent in that service itself or waiting on a child. That is how I find the slow dependency: the widest span with no long children is where the time goes.\n\nThe tree only stays connected if **context is propagated**. The W3C standard is the `traceparent` header, carrying a version, the 16-byte trace ID, the caller's span ID and flags such as sampled. Each service extracts it from the incoming request, creates its spans as children, and injects an updated header into outbound calls. The SDK and auto-instrumentation do this for HTTP and gRPC clients automatically.\n\nWhere it breaks is anything async, such as queues, schedulers and custom thread pools: you have to put the context in the message headers yourself. For a one-in-a-hundred slow request I'd find examples by filtering on duration, or by following an exemplar link from the latency histogram to a trace.",
          keyPoints: [
            'Span is a timed unit of work with parent link and attributes',
            'Waterfall view shows where time is spent versus waiting on children',
            'traceparent carries trace ID, parent span ID and sampled flag',
            'Services extract on the way in and inject on the way out',
            'Async hops such as queues need manual propagation',
          ],
          code: {
            lang: 'text',
            caption: 'Format: version - trace-id - parent-span-id - flags (01 means sampled).',
            source: 'traceparent: 00-4bf92f3577b34da6a3ce929d0e0e4736-00f067aa0ba902b7-01',
          },
        },
        {
          id: 'obs-traces-basics-2',
          kind: 'oneword',
          bridge: 'Right. Let me check the vocabulary.',
          interviewer: 'What is the name of the W3C Trace Context HTTP header that carries the trace ID and parent span ID?',
          accepted: ['traceparent', 'trace parent', 'traceparent header'],
          explanation:
            'traceparent holds version, trace ID, parent span ID and trace flags. A companion header, tracestate, carries optional vendor-specific data. Baggage is a separate mechanism for propagating application key-value pairs.',
        },
        {
          id: 'obs-traces-basics-3',
          kind: 'mcq',
          bridge: 'Good. Now a debugging scenario.',
          interviewer:
            'Your order service publishes to a message queue and a worker consumes it. In your tracing UI, the API request and the worker job show up as two separate, unrelated traces. What is the most likely cause?',
          options: [
            {
              text: 'The sampling rate is too low',
              why: 'Sampling would drop whole traces, not split one into two linked-looking pieces. Both halves exist here, they just have different trace IDs.',
            },
            {
              text: 'Trace context was not injected into the message headers on publish, or not extracted by the consumer',
              why: 'Correct. HTTP clients are auto-instrumented, but queue messages need the traceparent copied into message headers and read back by the consumer, otherwise the worker starts a new root span.',
            },
            {
              text: 'The clocks on the two hosts are skewed',
              why: 'Clock skew makes spans look misordered within one trace. It does not give them different trace IDs.',
            },
            {
              text: 'The trace backend has a span limit per trace',
              why: 'A span limit truncates a trace, it does not create a second trace with a new ID.',
            },
          ],
          answerIndex: 1,
        },
        {
          id: 'obs-traces-basics-4',
          kind: 'open',
          bridge: 'Yes, that is the classic gap. Last topic: cost. You cannot keep every trace.',
          interviewer:
            'Storing every trace is too expensive. Compare head-based and tail-based sampling, and tell me which you would pick for a service where errors and slow requests are the traces you care about.',
          modelAnswer:
            "**Head sampling** decides at the start of the trace, usually a probability like 5%, and the decision is propagated in the sampled flag. It's cheap and simple, with no buffering. The drawback is that it's blind: it decides before knowing whether the request will fail or be slow, so the rare interesting traces get dropped at the same 95% rate as everything else.\n\n**Tail sampling** buffers all spans of a trace and decides after it completes, so I can keep 100% of errors, anything slower than a second, and a small random baseline of the rest. That matches what I actually want. The costs are real: memory to hold traces during a `decision_wait` window, more infrastructure, and a routing constraint, since all spans of a trace must reach the same collector. That usually means a first tier using the load-balancing exporter keyed by trace ID, feeding a tier running the tail sampling processor.\n\nFor this service I'd choose tail sampling, with head sampling as a fallback if I can't afford the buffering. I'd measure the share of errors and slow traces retained, and the collector's memory and dropped-span metrics.",
          keyPoints: [
            'Head sampling decides up front, is cheap, but blind to outcomes',
            'Tail sampling decides after the trace completes using error and latency policies',
            'Tail sampling needs buffering and trace-affinity routing to one collector',
            'Recommends tail sampling here plus a small random baseline',
            'Monitors retention of interesting traces and collector memory or drops',
          ],
          code: {
            lang: 'yaml',
            caption: 'Collector tail_sampling processor policies.',
            source:
              "processors:\n  tail_sampling:\n    decision_wait: 10s\n    policies:\n      - name: keep-errors\n        type: status_code\n        status_code: { status_codes: [ERROR] }\n      - name: keep-slow\n        type: latency\n        latency: { threshold_ms: 1000 }\n      - name: baseline\n        type: probabilistic\n        probabilistic: { sampling_percentage: 5 }",
          },
        },
      ],
      takeaway:
        'A trace finds the slow hop only if context is propagated everywhere, including async boundaries. Tail sampling keeps the traces you care about at the price of buffering and routing.',
    },

    // ───────────────────────── F. Collector ─────────────────────────
    {
      id: 'obs-collector',
      title: 'The OpenTelemetry Collector pipeline',
      level: 'core',
      setup:
        "The interviewer's team currently exports telemetry straight from each service to a vendor. They are considering a Collector.",
      steps: [
        {
          id: 'obs-collector-1',
          kind: 'open',
          interviewer:
            "Our services send traces and metrics directly to the vendor's API from inside each process. Why would you introduce an OpenTelemetry Collector, and how is it structured?",
          modelAnswer:
            "The Collector is a vendor-neutral pipeline process that sits between services and backends. The main benefit is decoupling: services only speak OTLP to a local or nearby endpoint, and I change backends, add a second destination, or alter processing in Collector config without redeploying every service. It also takes work off the application: batching, retries with a queue, and compression happen there.\n\nThe structure is **receivers** (how data gets in, like OTLP over gRPC or HTTP, or Prometheus scraping), **processors** (what happens in the middle: `memory_limiter`, `batch`, attribute edits, filtering, tail sampling) and **exporters** (where data goes: Tempo, Prometheus remote write, Loki, a vendor). Nothing runs until it's wired into a `service.pipelines` section, one pipeline per signal type.\n\nFor deployment, I'd typically run an agent per node as a DaemonSet for local collection and enrichment with Kubernetes metadata, and a gateway tier for heavy work like tail sampling and fan-out. The trade-off is another component to operate and size; it can become a bottleneck or a single point of loss, so I'd monitor its own metrics and give it a memory limit.",
          keyPoints: [
            'Decouples services from backends so switching needs only config changes',
            'Offloads batching, retry and compression from applications',
            'Receivers, processors and exporters wired in service.pipelines',
            'Agent per node plus gateway tier pattern',
            'Acknowledges it is another component to size and monitor',
          ],
          code: {
            lang: 'yaml',
            caption: 'Minimal gateway config: OTLP in, Tempo out.',
            source:
              "receivers:\n  otlp:\n    protocols:\n      grpc:\n      http:\nprocessors:\n  memory_limiter:\n    check_interval: 1s\n    limit_percentage: 80\n  batch: {}\nexporters:\n  otlp/tempo:\n    endpoint: tempo:4317\n    tls:\n      insecure: true\nservice:\n  pipelines:\n    traces:\n      receivers: [otlp]\n      processors: [memory_limiter, batch]\n      exporters: [otlp/tempo]",
          },
        },
        {
          id: 'obs-collector-2',
          kind: 'code-fill',
          bridge: 'Good. Let me see you wire a pipeline yourself.',
          interviewer: 'Fill in the three blanks so traces flow from the OTLP receiver through the standard processors to the Tempo exporter.',
          lang: 'yaml',
          template:
            'receivers:\n  otlp:\n    protocols:\n      grpc:\n      http:\nprocessors:\n  memory_limiter:\n    check_interval: 1s\n    limit_percentage: 80\n  batch: {}\nexporters:\n  otlp/tempo:\n    endpoint: tempo:4317\n    tls:\n      insecure: true\nservice:\n  pipelines:\n    traces:\n      receivers: [___]\n      processors: [memory_limiter, ___]\n      exporters: [___]',
          blanks: [['otlp'], ['batch'], ['otlp/tempo']],
          explanation:
            'Components are only active if they appear in service.pipelines, and names must match their definitions exactly, including the otlp/tempo instance suffix. Batch goes after memory_limiter so memory pressure is checked before data is queued for batching.',
        },
        {
          id: 'obs-collector-3',
          kind: 'code-bug',
          bridge: "That's right. Now a config someone is proud of, which sometimes OOMs under load.",
          interviewer: 'The Collector OOMs during traffic spikes even though memory_limiter is configured. Click the problem line.',
          code: {
            lang: 'yaml',
            source:
              "receivers:\n  otlp:\n    protocols:\n      grpc:\nprocessors:\n  memory_limiter:\n    check_interval: 1s\n    limit_mib: 400\n  batch: {}\nexporters:\n  prometheusremotewrite:\n    endpoint: http://mimir:9009/api/v1/push\nservice:\n  pipelines:\n    metrics:\n      receivers: [otlp]\n      processors: [batch, memory_limiter]\n      exporters: [prometheusremotewrite]",
          },
          bugLines: [17],
          explanation:
            'Processors run in listed order. With batch first, data piles up in the batch buffer before memory_limiter gets a chance to refuse it, so the limiter protects less than it should. The recommended order puts memory_limiter first (and batch late in the chain).',
          fixedSource:
            "receivers:\n  otlp:\n    protocols:\n      grpc:\nprocessors:\n  memory_limiter:\n    check_interval: 1s\n    limit_mib: 400\n  batch: {}\nexporters:\n  prometheusremotewrite:\n    endpoint: http://mimir:9009/api/v1/push\nservice:\n  pipelines:\n    metrics:\n      receivers: [otlp]\n      processors: [memory_limiter, batch]\n      exporters: [prometheusremotewrite]",
        },
        {
          id: 'obs-collector-4',
          kind: 'open',
          bridge: 'Good. Now think about the Collector as production infrastructure.',
          interviewer:
            'The Collector gateway is now on the critical path for all telemetry. What happens when the backend is down or slow, and how do you make the pipeline resilient without taking your applications down with it?',
          modelAnswer:
            "First principle: telemetry must never take the product down. SDKs export asynchronously with bounded queues and drop data rather than block requests, so a slow Collector costs me data, not latency.\n\nInside the Collector, exporters have a `sending_queue` and `retry_on_failure`. When the backend is down, data is queued and retried with backoff until the queue is full, and then it's dropped. The `memory_limiter` makes the Collector refuse new data under memory pressure, which pushes backpressure to the senders, who have their own retries. I'd size the queue consciously: a bigger queue rides out longer outages but costs memory. If I need to survive long outages, there's a persistent queue option backed by disk, or I'd put a message queue such as Kafka in the middle, at the cost of more infrastructure.\n\nFor availability, I'd run several gateway replicas behind a load balancer and not a single instance. The exception is tail sampling, which needs trace-ID-based routing.\n\nI'd alert on the Collector's own metrics: refused or dropped data, exporter send failures and queue size relative to capacity. An observability pipeline that fails silently is the worst outcome.",
          keyPoints: [
            'SDKs use bounded async queues and drop rather than block requests',
            'sending_queue and retry_on_failure absorb backend outages until full',
            'memory_limiter applies backpressure instead of OOMing',
            'Multiple gateway replicas, with trace-ID routing for tail sampling',
            'Monitors the Collector itself for drops and queue saturation',
          ],
        },
      ],
      takeaway:
        'The Collector decouples apps from backends. Order matters (memory_limiter first), and because it carries all your telemetry it needs queues, replicas and its own alerts.',
    },

    // ───────────────────────── G. OTel SDK ─────────────────────────
    {
      id: 'obs-otel-sdk',
      title: 'OpenTelemetry SDKs, auto-instrumentation and semantic conventions',
      level: 'core',
      setup:
        "The interviewer's company is standardizing on OpenTelemetry for its Node services and asks how you'd roll it out.",
      steps: [
        {
          id: 'obs-otel-sdk-1',
          kind: 'open',
          interviewer:
            "We want to instrument 30 Node services with OpenTelemetry. How do auto-instrumentation and manual instrumentation fit together, and what does OpenTelemetry give us over using a vendor's agent?",
          modelAnswer:
            "OpenTelemetry splits the **API**, which application and library code calls, from the **SDK**, which implements it and decides sampling, processing and export. Libraries can depend only on the light API, and the app wires the SDK once at startup.\n\nI'd start with **auto-instrumentation**: it patches common libraries such as HTTP, Express, gRPC and database clients, so I get inbound and outbound spans, context propagation and basic metrics with almost no code changes. That covers the framework layer. Then I add **manual spans** only around business operations that matter, like `charge_card`, with attributes such as order ID, and I record exceptions and set span status on failure.\n\nThe key difference from a vendor agent is **vendor neutrality**. Instrumentation, the OTLP wire format and semantic conventions are open standards, so switching from one backend to another becomes a Collector config change rather than a re-instrumentation project. The trade-off is that vendor agents sometimes have richer proprietary features out of the box, and auto-instrumentation can add some overhead, so I would load-test and tune what's enabled.\n\nPractical gotcha: the SDK must initialise before the instrumented libraries are loaded.",
          keyPoints: [
            'API versus SDK separation',
            'Auto-instrumentation covers frameworks and clients with little code',
            'Manual spans for business operations with attributes, exceptions and status',
            'Vendor neutrality via OTLP and standard conventions',
            'SDK must initialize before libraries load and overhead should be measured',
          ],
          code: {
            lang: 'typescript',
            caption: 'A manual span around a business operation.',
            source:
              "import { trace, SpanStatusCode } from '@opentelemetry/api'\n\ndeclare const gateway: { charge(orderId: string, cents: number): Promise<string> }\n\nconst tracer = trace.getTracer('checkout')\n\nexport async function chargeCard(orderId: string, amountCents: number) {\n  return tracer.startActiveSpan('charge_card', async (span) => {\n    try {\n      span.setAttribute('order.id', orderId)\n      span.setAttribute('payment.amount_cents', amountCents)\n      return await gateway.charge(orderId, amountCents)\n    } catch (err) {\n      span.recordException(err as Error)\n      span.setStatus({ code: SpanStatusCode.ERROR })\n      throw err\n    } finally {\n      span.end()\n    }\n  })\n}",
          },
        },
        {
          id: 'obs-otel-sdk-2',
          kind: 'mcq',
          bridge: 'Sensible. Now a question on a part that sounds boring but pays off.',
          interviewer:
            'Why do OpenTelemetry semantic conventions, such as http.request.method and service.name, matter when you have 30 services written by different teams?',
          options: [
            {
              text: 'They compress telemetry so the Collector uses less bandwidth.',
              why: 'Conventions are naming standards for attributes. They do not change how data is encoded or compressed.',
            },
            {
              text: 'They are required for the OTLP protocol to accept the data.',
              why: 'OTLP accepts arbitrary attribute names. Conventions are a shared agreement, not a protocol requirement.',
            },
            {
              text: 'Consistent attribute names let dashboards, alerts and queries work across all services and languages, and let backends recognize common data.',
              why: 'Correct. If one team writes http.method and another writes method, every query and dashboard needs special cases. Standard names make telemetry comparable and tooling reusable.',
            },
            {
              text: 'They automatically sample out high-cardinality attributes.',
              why: 'Semantic conventions do not drop or sample anything. They only define names and meanings.',
            },
          ],
          answerIndex: 2,
        },
        {
          id: 'obs-otel-sdk-3',
          kind: 'code-fill',
          bridge: 'Right. Show me the bootstrap file you would put in every service.',
          interviewer: 'Fill in the class that bundles the Node SDK setup, and the method that starts it. The service name comes from the OTEL_SERVICE_NAME environment variable.',
          lang: 'typescript',
          template:
            "import { ___ } from '@opentelemetry/sdk-node'\nimport { getNodeAutoInstrumentations } from '@opentelemetry/auto-instrumentations-node'\nimport { OTLPTraceExporter } from '@opentelemetry/exporter-trace-otlp-http'\n\nconst sdk = new ___({\n  traceExporter: new OTLPTraceExporter(),\n  instrumentations: [getNodeAutoInstrumentations()],\n})\n\nsdk.___()",
          blanks: [['NodeSDK'], ['NodeSDK'], ['start']],
          explanation:
            'NodeSDK wires up the tracer provider, exporter and instrumentations in one object, and start() activates it. With no arguments the OTLP exporter reads its endpoint from standard OTEL_EXPORTER_OTLP_* environment variables, which keeps config out of code.',
        },
        {
          id: 'obs-otel-sdk-4',
          kind: 'code-bug',
          bridge: 'Good. Now the gotcha I mentioned. A team did this and no Express spans show up.',
          interviewer: 'They start the SDK in the same entry file, and traces are empty for HTTP routes. Click the line that defeats auto-instrumentation.',
          code: {
            lang: 'typescript',
            source:
              "import express from 'express'\nimport { NodeSDK } from '@opentelemetry/sdk-node'\nimport { getNodeAutoInstrumentations } from '@opentelemetry/auto-instrumentations-node'\n\nconst sdk = new NodeSDK({ instrumentations: [getNodeAutoInstrumentations()] })\nsdk.start()\n\nconst app = express()",
          },
          bugLines: [1],
          explanation:
            'Auto-instrumentation works by patching modules as they are loaded. Static imports are hoisted, so express is already loaded before sdk.start() runs and its patch never applies. Put the SDK setup in its own file and load it first, for example with node --require ./instrumentation.js for CommonJS. For native ESM, patching also needs the OpenTelemetry loader hook (check the instrumentation docs for your Node and SDK versions); --import alone is not enough for ESM library patching.',
          fixedSource:
            "// instrumentation.ts, loaded first, e.g. node --require ./instrumentation.js app.js (CommonJS; ESM needs the OTel loader hook too)\nimport { NodeSDK } from '@opentelemetry/sdk-node'\nimport { getNodeAutoInstrumentations } from '@opentelemetry/auto-instrumentations-node'\n\nconst sdk = new NodeSDK({ instrumentations: [getNodeAutoInstrumentations()] })\nsdk.start()\n\n// app.ts\nimport express from 'express'\nconst app = express()",
        },
      ],
      takeaway:
        'Auto-instrument the frameworks, hand-instrument the business operations, load the SDK before everything else, and lean on semantic conventions and OTLP to stay vendor neutral.',
    },

    // ───────────────────────── H. RED / USE ─────────────────────────
    {
      id: 'obs-red-use',
      title: 'RED, USE and the four golden signals',
      level: 'warmup',
      setup:
        "The interviewer asks how you structure dashboards and alerts for a new platform team that has no standards yet.",
      steps: [
        {
          id: 'obs-red-use-1',
          kind: 'open',
          interviewer:
            'A new platform team has no dashboard standards. How would you use RED and USE, and how do they relate to the four golden signals?',
          modelAnswer:
            "I treat them as two lenses. **RED** is for request-driven services: **rate** of requests, **errors**, and **duration**. It describes what a user of that service experiences. **USE** is for resources like CPU, memory, disks, network and connection pools: **utilization** (how busy), **saturation** (queued or waiting work) and **errors**. It tells me why a resource is struggling.\n\nThe four golden signals from the Google SRE book are latency, traffic, errors and saturation. RED covers the first three, and saturation comes from USE, so a service dashboard that follows RED, plus saturation of the key resources, gives all four.\n\nIn practice, every service gets the same template: a RED row at the top, split by route or by status, and underneath a USE row for the resources it depends on, such as thread pool, DB connection pool and CPU. The template matters more than the exact method, because an on-call engineer who has never seen the service knows where to look.\n\nI'd alert mostly on RED symptoms and use the USE panels to diagnose after the page.",
          keyPoints: [
            'RED for request-driven services: rate, errors, duration',
            'USE for resources: utilization, saturation, errors',
            'Golden signals are latency, traffic, errors and saturation',
            'Standard dashboard template with RED on top and USE beneath',
            'Alert on symptoms and use USE for diagnosis',
          ],
        },
        {
          id: 'obs-red-use-2',
          kind: 'mcq',
          bridge: 'Good. Let me check you can apply USE to a concrete resource.',
          interviewer: 'For a CPU, which of these is the best measure of saturation?',
          options: [
            {
              text: 'CPU utilization percentage averaged over the last minute',
              why: 'That is utilization, how busy the CPU is. A CPU can sit at 100% and still be coping, or show moderate averages while work queues in bursts.',
            },
            {
              text: 'Number of CPU cores',
              why: 'Core count is capacity, not a measure of how much work is waiting.',
            },
            {
              text: 'Run queue length, the number of runnable tasks waiting for a CPU, relative to core count',
              why: 'Correct. Saturation is queued work the resource cannot serve yet. A run queue consistently above the number of cores means threads are waiting to run.',
            },
            {
              text: 'Temperature of the CPU',
              why: 'Thermal state can limit performance but is not the USE measure of queued work.',
            },
          ],
          answerIndex: 2,
        },
        {
          id: 'obs-red-use-3',
          kind: 'oneword',
          bridge: 'Correct. Quick vocabulary check.',
          interviewer: 'In the RED method, the D stands for what? One word.',
          accepted: ['duration', 'latency'],
          explanation:
            'RED is rate, errors, duration. Duration is how long requests take, usually shown as percentiles from a histogram. In the golden signals the same idea is called latency.',
        },
        {
          id: 'obs-red-use-4',
          kind: 'open',
          bridge: 'Good. Here is a messy real-world situation.',
          interviewer:
            "Customers complain that checkout is slow, but your dashboard's average latency is flat at 200ms and the error rate looks fine. What do you look at next and what do you change on the dashboard?",
          modelAnswer:
            "Averages hide tails. If 2% of requests take 8 seconds, the mean barely moves, but those users feel it. I'd look at p95 and p99 from the histogram, and the heatmap of the bucket distribution, which shows whether a slow second mode has appeared.\n\nNext I'd slice by dimensions that could correlate: route, region, status and dependency. A common culprit is that only one route or one tenant is slow. I'd also separate latency of successful requests from failed ones, because a fast failure at 5ms drags the average down and a timeout at 30s pulls the tail, so mixing them is misleading.\n\nThen I'd go to a trace of a slow request, via exemplars if I have them, to see which span carries the time. Also check saturation: connection pool wait, queue depth, thread pools, which are USE signals that often explain tail latency.\n\nOn the dashboard, I'd replace the average with p50, p95 and p99 on one panel, add a heatmap, and make sure latency is compared against the SLO threshold line.",
          keyPoints: [
            'Averages hide tail latency',
            'Uses percentiles and bucket heatmap',
            'Slices by route, region, dependency and separates success from failure latency',
            'Jumps to traces via exemplars to locate the slow span',
            'Checks saturation such as pool wait and queue depth',
          ],
        },
      ],
      takeaway:
        'RED for services, USE for resources, and together they cover the golden signals. Look at tails not averages, and diagnose with saturation.',
    },

    // ───────────────────────── I. SLIs and SLOs ─────────────────────────
    {
      id: 'obs-slo-budget',
      title: 'SLIs, SLOs and error budgets',
      level: 'core',
      setup:
        "The interviewer's product org wants a reliability target for the checkout API and asks you to define one.",
      steps: [
        {
          id: 'obs-slo-budget-1',
          kind: 'open',
          interviewer:
            'Leadership says checkout must be reliable. Define for me what SLIs you would pick, how you would set an SLO, and what an error budget is used for.',
          modelAnswer:
            "An **SLI** is a measurement of what users experience, expressed as a ratio of good events to valid events. For checkout I'd pick availability, the proportion of requests that don't return a 5xx, and latency, the proportion of requests faster than, say, 500ms. I measure them where users feel them: at the load balancer or edge, not inside the app, so crashed instances count.\n\nAn **SLO** is the target for that SLI over a window, for example 99.9% availability over 30 days. I'd set it from data and from user need: look at historical performance and ask product what level actually changes user behaviour. Then choose something slightly below what we achieve, because 100% is neither achievable nor affordable and every extra nine gets very expensive. I also check that it's consistent with dependencies, since a service can't be more available than the things it hard-depends on.\n\nThe **error budget** is 100% minus the SLO. At 99.9% over 30 days that's about 43 minutes of bad time. It turns reliability into a decision tool: if budget remains, ship faster and take risks; if it's burned, slow down feature releases and prioritize reliability work. I'd put that policy in writing so it isn't renegotiated during an incident.",
          keyPoints: [
            'SLI is a good-events over valid-events ratio measured from the user perspective',
            'Picks availability and latency SLIs measured at the edge',
            'SLO is a target over a window, set from data and user need, not 100%',
            'Error budget is 100% minus SLO',
            'Budget policy ties remaining budget to release velocity',
          ],
          code: {
            lang: 'text',
            caption: 'Availability SLI as a ratio of good to total over 30 days.',
            source:
              '1 - (\n  sum(increase(http_requests_total{job="checkout", status=~"5.."}[30d]))\n  /\n  sum(increase(http_requests_total{job="checkout"}[30d]))\n)',
          },
        },
        {
          id: 'obs-slo-budget-2',
          kind: 'mcq',
          bridge: 'Good. Now some arithmetic, since I want to see you can talk about budgets concretely.',
          interviewer: 'Your SLO is 99.9% availability over a rolling 30 days. Roughly how much total downtime does the error budget allow?',
          options: [
            {
              text: 'About 4.3 minutes',
              why: 'That is the budget for 99.99% over 30 days. One nine fewer gives ten times more.',
            },
            {
              text: 'About 43 minutes',
              why: 'Correct. 30 days is 43,200 minutes and 0.1% of that is 43.2 minutes.',
            },
            {
              text: 'About 7 hours',
              why: 'That is closer to a 99% SLO, which would allow 1% of 43,200 minutes, about 432 minutes.',
            },
            {
              text: 'About 8.8 hours',
              why: 'That is the yearly downtime for 99.9%, not the 30-day window. The window changes the number.',
            },
          ],
          answerIndex: 1,
        },
        {
          id: 'obs-slo-budget-3',
          kind: 'code-fill',
          bridge: 'Right. Now make the SLI cheap to query by recording it.',
          interviewer: 'Fill in the missing keyword that defines a recording rule, and the regex for 5xx status codes.',
          lang: 'yaml',
          template:
            'groups:\n  - name: checkout-sli\n    rules:\n      - ___: sli:http_requests:error_ratio_rate5m\n        expr: |\n          sum(rate(http_requests_total{job="checkout", status=~"___"}[5m]))\n          /\n          sum(rate(http_requests_total{job="checkout"}[5m]))',
          blanks: [['record'], ['5..', '5.*', '5\\d\\d', '5[0-9][0-9]']],
          explanation:
            'A rule with record: precomputes an expression and stores the result under that name, so dashboards and alerts read one cheap series instead of re-running the full query. Prometheus label regexes are fully anchored, so 5.. matches exactly three-character status codes beginning with 5.',
        },
        {
          id: 'obs-slo-budget-4',
          kind: 'open',
          bridge: 'Good. Final scenario, because this is where SLOs get used in real organizations.',
          interviewer:
            "Checkout has a 99.9% SLO but has actually delivered 99.99% for six months, and product keeps asking for faster releases. Meanwhile another team's service is at 40% budget remaining, and it keeps getting paged. What do you do?",
          modelAnswer:
            "Consistently beating the SLO by a wide margin is a signal, not a trophy. The unspent budget means we have been more cautious than users needed. I'd use that budget deliberately: allow faster rollouts, riskier migrations and more experiments, with canaries and automated rollback as safety nets. I might also consider whether the SLO is too loose, but only if users or contracts demand more, since tighter targets cost real money.\n\nFor the other team, 40% remaining can still be a problem if the pages are noisy or the burn is accelerating. I'd look at how the budget is being consumed: a few big incidents versus a steady drip. A steady drip points to a chronic issue that deserves a reliability project. If the alerting is paging on things that don't threaten the SLO, then the alerts are wrong, not the service.\n\nThe common thread is a written error budget policy that both teams agreed with product: budget left means ship, budget exhausted means freeze risky changes and fix reliability. That moves the argument from opinion to data. I'd review SLOs quarterly with product, and I'd measure change failure rate and budget burn together.",
          keyPoints: [
            'Large unspent budget means room to ship faster or take more risk',
            'Does not tighten the SLO without a user or contract reason',
            'Looks at how the budget is consumed, incidents versus steady drip',
            'Noisy pages that do not threaten the SLO mean the alerts are wrong',
            'Written error budget policy agreed with product and reviewed regularly',
          ],
        },
      ],
      takeaway:
        'SLIs measure user-visible good events, SLOs set a realistic target, and the error budget turns reliability into a shared decision about release speed.',
    },

    // ───────────────────────── J. Burn-rate alerts ─────────────────────────
    {
      id: 'obs-burn-rate',
      title: 'Multi-window, multi-burn-rate alerting',
      level: 'deep',
      setup:
        "The interviewer shows a pager history full of 5-minute error spikes that resolved on their own, and asks how to alert on SLOs properly.",
      steps: [
        {
          id: 'obs-burn-rate-1',
          kind: 'open',
          interviewer:
            "Our checkout alert is 'error rate above 1% for 5 minutes'. It pages constantly for blips, yet last month a slow 0.5% error rate ate most of our budget without a single page. How would you redesign the alerting around the SLO?",
          modelAnswer:
            "I would alert on **burn rate**: how fast we're consuming the error budget relative to a steady burn that would use it up exactly at the end of the window. Burn rate is the observed error ratio divided by the budget ratio. With a 99.9% SLO the budget ratio is 0.001, so a 0.5% error rate is a burn rate of 5.\n\nA single threshold can't be both fast and quiet, so I use several **windows**. The commonly used combination from the Google SRE workbook is: page when burn rate is above 14.4 over both 1 hour and 5 minutes, which means 2% of a 30-day budget gone in an hour; page when above 6 over 6 hours and 30 minutes, about 5% of the budget; and open a ticket when above 1 over 3 days and 6 hours. A slow 0.5% leak, burn rate 5, sits under the 6x page threshold but trips the 3-day ticket alert (above 1x), so someone hears about it days before the budget is gone.\n\nEach alert pairs a long window with a short one, and **both** must exceed the threshold. The long window shows significant budget impact; the short window makes sure the problem is still happening, so the alert clears quickly after a fix instead of paging for an hour.\n\nI'd test it by replaying historical incidents and checking time to detect and false positives.",
          keyPoints: [
            'Burn rate is error ratio divided by the budget ratio',
            'Fast burn pages, slow burn tickets, using different thresholds and windows',
            'Cites a standard pairing such as 14.4 over 1h and 5m, and 6 over 6h and 30m',
            'Requires both a long and a short window to be true',
            'Validates against historical incidents for detection time and false positives',
          ],
          code: {
            lang: 'yaml',
            caption: 'Fast-burn page for a 99.9% SLO (budget ratio 0.001).',
            source:
              "groups:\n  - name: checkout-slo-alerts\n    rules:\n      - alert: CheckoutErrorBudgetFastBurn\n        expr: |\n          sli:http_requests:error_ratio_rate1h{job=\"checkout\"} > (14.4 * 0.001)\n          and\n          sli:http_requests:error_ratio_rate5m{job=\"checkout\"} > (14.4 * 0.001)\n        labels:\n          severity: page\n        annotations:\n          summary: Checkout is burning its 30-day error budget 14.4x too fast\n          runbook_url: https://runbooks.example.com/checkout/error-budget",
          },
        },
        {
          id: 'obs-burn-rate-2',
          kind: 'mcq',
          bridge: 'That is the standard recipe. Let me probe the reasoning behind the pairing.',
          interviewer: 'Why does each burn-rate alert also require a short window, such as 5 minutes alongside the 1 hour?',
          options: [
            {
              text: 'It makes the alert fire faster than the long window alone.',
              why: 'Requiring both conditions can only delay or equal firing, never speed it up. The long window dominates detection time.',
            },
            {
              text: 'It lets the alert reset quickly once the problem is fixed, instead of staying true for most of an hour from old errors.',
              why: 'Correct. The 1h window keeps showing an elevated ratio long after recovery. The 5m window drops back quickly, so the combined alert clears and does not page for a problem that is already gone.',
            },
            {
              text: 'It reduces the number of series Prometheus must store.',
              why: 'Extra windows mean more recording rules, if anything. The reason is behavioural, not about storage.',
            },
            {
              text: 'Alertmanager refuses alert rules that use only a single window.',
              why: 'Alertmanager does not impose such a rule. This is a design choice for precision and reset time.',
            },
          ],
          answerIndex: 1,
        },
        {
          id: 'obs-burn-rate-3',
          kind: 'code-bug',
          bridge: 'Good. Here is a rule from a colleague that has never fired, even during an outage.',
          interviewer: 'The SLO is 99.9% and the rule is meant to page at a 14.4 burn rate. Click the line with the bug.',
          code: {
            lang: 'yaml',
            source:
              "- alert: CheckoutFastBurn\n  expr: |\n    job:error_ratio:rate1h{job=\"checkout\"} > (14.4 * 0.001)\n    and\n    job:error_ratio:rate5m{job=\"checkout\"} > (14.4 * 0.01)\n  labels:\n    severity: page",
          },
          bugLines: [5],
          explanation:
            'The 5m threshold uses 0.01, a 1% budget ratio, instead of the 0.001 budget ratio for a 99.9% SLO. That makes the short window require a burn rate of 144, so the combined alert effectively never fires. The same budget ratio must be used in both windows; defining it once, for example in a recording rule or template variable, prevents this copy-paste drift.',
          fixedSource:
            "- alert: CheckoutFastBurn\n  expr: |\n    job:error_ratio:rate1h{job=\"checkout\"} > (14.4 * 0.001)\n    and\n    job:error_ratio:rate5m{job=\"checkout\"} > (14.4 * 0.001)\n  labels:\n    severity: page",
        },
        {
          id: 'obs-burn-rate-4',
          kind: 'open',
          bridge: 'Yes, and that is why teams generate these rules. One more hard case.',
          interviewer:
            'You apply this to an internal admin API that gets about 20 requests an hour. One failed request in a five minute window is a 100% error ratio, so it pages at 3 a.m. What do you do?',
          modelAnswer:
            "That's the low-traffic problem: ratios are meaningless when the denominator is tiny, so a single failure looks like a catastrophe. There is no single fix, but I have a few options.\n\nFirst, ask whether this service even needs a paging SLO. A 20-requests-an-hour admin API is probably a ticket-level concern, and the right answer may be a longer-window alert that never pages.\n\nIf it does matter, I'd use only the longer windows, such as 6 hours and 3 days, where there are enough events for the ratio to mean something. I could also add a minimum-traffic guard to the expression, only evaluating the ratio when the request count over the window is above a floor. Another option is to alert on absolute failures, for example more than three failed requests in an hour.\n\nA different approach is to generate steady traffic with a **synthetic probe** against the endpoint, which both gives a healthy denominator and tests availability even when real users are absent. I'd confirm the choice by looking at how many pages the old rule would have sent over the past month.",
          keyPoints: [
            'Identifies that low traffic makes ratios unstable',
            'Questions whether this service needs a page at all',
            'Uses longer windows or a minimum traffic guard',
            'Considers absolute-count alerts',
            'Synthetic probes provide a stable denominator',
          ],
        },
      ],
      takeaway:
        'Burn rate links alerts to budget consumption. Pair long and short windows at several thresholds, get the budget ratio right, and treat low-traffic services separately.',
    },

    // ───────────────────────── K. Alerting philosophy ─────────────────────────
    {
      id: 'obs-alerting',
      title: 'Alerting philosophy and fighting alert fatigue',
      level: 'core',
      setup:
        "The interviewer's on-call rotation is burning out and she asks you to audit the alerting approach.",
      steps: [
        {
          id: 'obs-alerting-1',
          kind: 'open',
          interviewer:
            "Our on-call gets 40 pages a week. Most are 'CPU above 80%' or 'pod restarted'. People now ignore the pager. What principles do you use to fix this, and where do you start?",
          modelAnswer:
            "Alert fatigue is a design failure. The principle is to **page on symptoms users feel, not on causes**. High CPU, a restart or a full disk on one node is a cause; it's only worth waking someone if it's actually hurting users. Symptoms are things like checkout errors, latency over the SLO, or failed logins. Causes still matter, but they belong on dashboards or in lower-severity tickets for diagnosis.\n\nEvery page must be **actionable and urgent**: if the responder can't do anything about it now, or it can wait until morning, it shouldn't page. Each one links to a **runbook** with how to confirm, likely causes and mitigation, and the alert text says what is broken, not just a metric name.\n\nTo start, I'd audit the last month of pages and classify each as actionable, informational or noise. For noise, delete, downgrade to a ticket, or replace with an SLO burn-rate alert. I'd track pages per on-call shift as a team health metric, and treat a page with no action as a bug to fix in the next sprint.\n\nI'd also use Alertmanager grouping, inhibition and routing, so one outage produces one page rather than fifty.",
          keyPoints: [
            'Page on user-visible symptoms, not causes',
            'Every page is urgent and actionable',
            'Links a runbook and describes impact',
            'Audits past pages and deletes, downgrades or replaces noisy alerts',
            'Uses grouping and inhibition to avoid page storms',
          ],
        },
        {
          id: 'obs-alerting-2',
          kind: 'mcq',
          bridge: 'Good. Let me test the symptom versus cause idea with concrete candidates.',
          interviewer: 'It is 3 a.m. Which one of these should wake somebody up?',
          options: [
            {
              text: 'Disk is at 85% on a single node that is part of an auto-replaced group',
              why: 'A single node cause with automation behind it, and no user impact. This is dashboard or ticket material.',
            },
            {
              text: 'The 30-day error budget for checkout is burning at 14 times the sustainable rate',
              why: 'Correct. It is a user-facing symptom, it is urgent, and a human can act on it, which is the test for a page.',
            },
            {
              text: 'One pod restarted once and is healthy again',
              why: 'Kubernetes is doing its job. Unless restarts cause user-visible errors, which the SLO alert would catch, this should not page.',
            },
            {
              text: 'A TLS certificate expires in 25 days',
              why: 'Real but not urgent. A ticket with a deadline is the right channel, ideally backed by automated renewal.',
            },
          ],
          answerIndex: 1,
        },
        {
          id: 'obs-alerting-3',
          kind: 'code-fill',
          bridge: "Right. Now let's see you configure the routing so that one outage doesn't produce fifty pages.",
          interviewer: 'Fill in a grouping label that bundles alerts per service, and the severity value that routes to PagerDuty.',
          lang: 'yaml',
          template:
            'route:\n  receiver: team-slack\n  group_by: [alertname, ___]\n  group_wait: 30s\n  group_interval: 5m\n  repeat_interval: 4h\n  routes:\n    - matchers:\n        - severity="___"\n      receiver: pagerduty',
          blanks: [['service', 'job', 'namespace', 'app'], ['page', 'critical', 'pager']],
          explanation:
            'group_by collapses alerts that share these labels into one notification, so a failing dependency yields one grouped page per service rather than one per pod. The matcher sends only the highest severity to the pager while everything else falls through to the default Slack receiver. The exact label and value names are your own convention, as long as alert rules set them consistently.',
        },
        {
          id: 'obs-alerting-4',
          kind: 'open',
          bridge: 'Good. Finally, how do you keep it from slowly rotting again?',
          interviewer:
            'Six months from now, how do you make sure the alerting does not drift back to 40 pages a week?',
          modelAnswer:
            "Alerts rot because adding one is easy and removing one feels risky. So I'd build the cleanup into the process.\n\nFirst, ownership: every alert has an owning team and a runbook, enforced by a lint in CI on the rules repo, for example failing the build if a page-severity rule has no runbook annotation or no `for` duration. Alerts live in version control and go through review like code.\n\nSecond, measurement. I'd keep a dashboard of pages per week, per alert, with the percentage that needed action, and review it in the weekly on-call handover. Any alert that fires repeatedly with no action gets fixed or deleted, with a clear rule such as: two non-actionable pages and it's removed or downgraded.\n\nThird, post-incident feedback: every postmortem asks whether we were alerted on the symptom, how long it took, and whether any noise made it worse, and the answer produces a rule change.\n\nFinally, cap the load: a target such as no more than a couple of pages per on-call shift, and when the team exceeds it, reliability work takes priority over features until it's back. That ties the alerting back to the error budget policy.",
          keyPoints: [
            'Ownership and runbook enforced by lint in CI',
            'Alerts as code with review',
            'Tracks pages per alert and the proportion that were actionable',
            'Removes or downgrades repeatedly non-actionable alerts',
            'Feeds postmortems back and sets a page-load target',
          ],
        },
      ],
      takeaway:
        'Page only on urgent, actionable symptoms, link runbooks, group and route sensibly, and keep measuring so alerting does not rot.',
    },

    // ───────────────────────── L. Dashboards ─────────────────────────
    {
      id: 'obs-dashboards',
      title: 'Dashboards for the 3 a.m. on-call',
      level: 'warmup',
      setup:
        "The interviewer shares a Grafana board with 60 panels and asks what you would do with it.",
      steps: [
        {
          id: 'obs-dashboards-1',
          kind: 'open',
          interviewer:
            "Here's our service dashboard: 60 panels, mostly CPU and memory per pod, a JVM section, and no clear structure. Redesign it for the engineer who gets paged at 3 a.m. and has never touched this service.",
          modelAnswer:
            "I'd design it around the questions an on-call engineer asks in order: is it broken, how badly, where, and why.\n\nThe top row answers the first question with a few big panels tied to the SLO: request rate, error ratio and p99 latency, each with a threshold line, plus current error budget burn. Anyone can tell in five seconds whether users are affected.\n\nThe next section helps with where: break those same signals down by route, status, region or version, and show dependency health, such as latency and errors of calls to the database and downstream services, so I can see which dependency is the culprit.\n\nThen a section on why: saturation of key resources, such as connection pool usage, queue depth, thread pools, CPU throttling and memory, using the USE method. Also deployment annotations, so a spike lines up visibly with a rollout or flag change.\n\nI'd remove decorative or never-used panels, use consistent units and colours, add descriptions, and link out to the runbook, logs and traces filtered to the same time range. It's built from variables, and kept as code in git so every service shares the template. Success test: ask someone new to the team to diagnose a staged incident using only the board.",
          keyPoints: [
            'Top row is symptom signals tied to the SLO',
            'Drill-down by route, region, version and dependency',
            'Saturation and USE panels for diagnosis',
            'Deploy annotations and links to runbook, logs and traces',
            'Dashboards as code from a shared template, tested with a newcomer',
          ],
        },
        {
          id: 'obs-dashboards-2',
          kind: 'mcq',
          bridge: 'That is the structure I like. Let me test how you prioritize the top of the page.',
          interviewer: 'Which choice belongs at the very top of that service dashboard?',
          options: [
            {
              text: 'A grid of CPU usage for every pod',
              why: 'Useful for diagnosis but it is cause-level data. It forces the reader to infer user impact from resource graphs.',
            },
            {
              text: 'Request rate, error ratio and latency percentiles with SLO threshold lines',
              why: 'Correct. These are the symptom signals. They answer whether users are affected before anything else.',
            },
            {
              text: 'A live tail of application logs',
              why: 'Raw logs are valuable once you know where to look but overwhelming as a first view, and they do not summarize user impact.',
            },
            {
              text: 'A detailed JVM garbage collection breakdown',
              why: 'This is deep diagnostic detail for a specific cause. It belongs further down or on a dedicated drill-down board.',
            },
          ],
          answerIndex: 1,
        },
        {
          id: 'obs-dashboards-3',
          kind: 'open',
          bridge: 'Good. Last question: how do you stop the board from becoming an island?',
          interviewer:
            'Metrics tell you something is slow, but then people open three other tools. How do you connect metrics, traces and logs so the on-call can move between them quickly?',
          modelAnswer:
            "The goal is to carry context from signal to signal, so nobody retypes a service name or time range.\n\nFor metrics to traces, I use **exemplars**: the histogram records a trace ID with sample observations, and Grafana shows them as dots on the latency panel that open the trace in Tempo. For traces to logs, services log the trace ID and span ID, and Grafana's data source configuration can jump from a span to the matching Loki query. And from logs back to traces with a derived field that turns a trace ID into a link.\n\nIt only works if the telemetry shares consistent identifiers: the same `service.name` across all three signals, and the trace ID in every log line, which OTel instrumentation can do automatically. I'd also use dashboard links and variables, so clicking from the overview to a detail board keeps the service and time range.\n\nI'd verify by running a drill with a staged slowdown: from the alert, how many clicks does it take to reach the culprit span? If it's more than a few, the correlation setup needs work. The trade-off is some extra instrumentation work and storing trace IDs in logs.",
          keyPoints: [
            'Exemplars link a metric sample to a trace',
            'Trace and span IDs in logs enable log-to-trace and trace-to-log links',
            'Consistent identifiers such as service.name across signals',
            'Dashboard variables and links preserve time range and service',
            'Validates with a drill measuring clicks to reach the culprit',
          ],
        },
      ],
      takeaway:
        'A good dashboard answers is it broken, where, and why in that order, and links onward to traces and logs through exemplars and shared IDs.',
    },

    // ───────────────────────── M. End-to-end drill ─────────────────────────
    {
      id: 'obs-latency-drill',
      title: 'Latency injection drill: alert fires and the trace names the culprit',
      level: 'deep',
      setup:
        "The interviewer wants you to demonstrate that your observability stack works end to end, by breaking a dependency on purpose in a two-service app.",
      steps: [
        {
          id: 'obs-latency-drill-1',
          kind: 'open',
          interviewer:
            "You've instrumented a checkout service and an inventory service with OpenTelemetry, with a Collector feeding Prometheus, Loki, Tempo and Grafana, and you defined a latency SLO. Show me how you'd prove the stack works by injecting latency into inventory.",
          modelAnswer:
            "I'd run it as a controlled experiment with a hypothesis: if inventory gets 2 seconds slower, the checkout latency burn-rate alert fires within a few minutes, and the trace of a slow request points to inventory.\n\nFirst, establish a baseline: generate steady load and note p99, the burn rate and that no alert is firing. Then inject the fault in inventory, via an environment-driven delay in the handler or a fault-injection proxy such as Toxiproxy in front of it, so it's reversible with a single change and limited to a staging environment.\n\nI'd watch three things. One, the latency SLI degrades and the fast-burn alert fires, and I note the time from injection to the page. Two, from the alert I follow the exemplar or filter by duration to a slow trace, and the waterfall shows checkout's span waiting on a long inventory client span, with the server-side inventory span accounting for the time, so I know the delay is inside inventory and not the network. Three, the matching log lines by trace ID.\n\nThen remove the fault and confirm the alert resolves. I'd record time to detect and time to diagnose, which tells me whether the alert thresholds and correlation links are good enough.",
          keyPoints: [
            'States a hypothesis and captures a baseline under load',
            'Reversible fault injection limited to a safe environment',
            'Measures time from injection to alert',
            'Uses the trace waterfall to isolate the slow span, client versus server side',
            'Removes the fault and confirms the alert resolves',
          ],
          code: {
            lang: 'typescript',
            caption: 'Reversible latency injection in the inventory handler.',
            source:
              "const injectedMs = Number(process.env.INVENTORY_LATENCY_MS ?? 0)\n\napp.get('/stock/:sku', async (req, res) => {\n  if (injectedMs > 0) await new Promise((resolve) => setTimeout(resolve, injectedMs))\n  res.json(await getStock(req.params.sku))\n})",
          },
        },
        {
          id: 'obs-latency-drill-2',
          kind: 'mcq',
          bridge: 'Good. Now suppose the alert fires, and you open the dashboard.',
          interviewer:
            'The checkout latency alert is firing. Checkout CPU and memory look normal, and error rate is flat. What is the best next step?',
          options: [
            {
              text: 'Restart the checkout pods in case they are stuck',
              why: 'There is no evidence the checkout process itself is unhealthy. Restarting wastes time and may add disruption while hiding the signal.',
            },
            {
              text: 'Scale checkout up to double the replicas',
              why: 'Resources look healthy, so more replicas will not help if the time is spent waiting on a downstream dependency.',
            },
            {
              text: 'Open a slow trace from the latency panel and find the longest span to see where time is spent',
              why: 'Correct. Latency with healthy resources and no errors points to a slow dependency, and a trace shows exactly which hop is responsible.',
            },
            {
              text: 'Raise the alert threshold so it stops firing',
              why: 'That silences the symptom while users are still affected, which is the opposite of what the alert is for.',
            },
          ],
          answerIndex: 2,
        },
        {
          id: 'obs-latency-drill-3',
          kind: 'code-fill',
          bridge: 'Right. In Tempo you would not scroll through traces by hand.',
          interviewer: 'Complete the TraceQL query that finds inventory spans slower than one second. Fill in the scope that holds service.name, and the intrinsic for span length.',
          lang: 'text',
          template: '{ ___.service.name = "inventory" && ___ > 1s }',
          blanks: [['resource'], ['duration']],
          explanation:
            'In TraceQL, service.name is a resource attribute, so it is addressed as resource.service.name. duration is an intrinsic field of a span. Spans matching both conditions are returned, grouped by trace.',
        },
        {
          id: 'obs-latency-drill-4',
          kind: 'open',
          bridge: 'Good. Now the awkward version of the drill.',
          interviewer:
            "The alert fires, but when you search Tempo for slow traces you find almost none, and the ones you find are incomplete. What could be wrong, and how do you investigate the telemetry pipeline itself?",
          modelAnswer:
            "If the metrics say requests are slow but the traces aren't there, the problem is in how traces are selected or delivered, so I'd split it into sampling, delivery and propagation.\n\nSampling first. With head sampling at, say, 5%, the chance of catching a slow request depends on traffic volume, and during a low-volume drill I may simply have none. The longer-term answer is tail sampling that keeps slow and errored traces, or exemplars so the metric points to a retained trace.\n\nDelivery next. I'd check the Collector's own metrics for refused or dropped spans and exporter send failures, queue size against capacity, and whether memory_limiter is rejecting data under load. SDK-side, I'd check for export timeouts or dropped spans in application logs.\n\nIncomplete traces point to propagation or routing. If a hop doesn't forward the `traceparent` header, the downstream spans start a new trace. And with tail sampling across multiple Collector replicas, spans of one trace landing on different replicas leads to partial decisions, so I'd verify trace-ID-based load balancing.\n\nThe lesson I'd take is to monitor the observability pipeline with the same discipline as production, because a silent gap shows up exactly during an incident.",
          keyPoints: [
            'Separates sampling, delivery and propagation causes',
            'Considers head-sampling blind spots and recommends tail sampling or exemplars',
            'Checks Collector metrics for drops, failures and queue saturation',
            'Checks propagation breaks and trace-affinity routing for partial traces',
            'Monitors the telemetry pipeline itself',
          ],
        },
      ],
      takeaway:
        'Prove the stack with a controlled fault: alert time, trace diagnosis and clean recovery. When it falls short, debug the pipeline for sampling, delivery and propagation gaps.',
    },

    // ───────────────────────── N. Monitoring the monitor ─────────────────────────
    {
      id: 'obs-meta-monitoring',
      title: 'Alerts that cannot fire: missing series and a dead pipeline',
      level: 'core',
      setup:
        "The interviewer tells a post-incident story: checkout was down for 40 minutes and no alert fired, because the thing that should have alerted was itself gone.",
      steps: [
        {
          id: 'obs-meta-monitoring-1',
          kind: 'open',
          interviewer:
            "A deploy removed the checkout scrape target from service discovery. Nothing alerted for an hour because there was no data to compare against a threshold. How do you build alerting that still works when the data disappears, and how do you know the alerting pipeline itself is alive?",
          modelAnswer:
            "The core trap is that a threshold on a missing series returns an empty result, and an empty result never fires. `up == 0` only catches targets that exist but fail a scrape; once a target drops out of service discovery, its `up` series goes stale and vanishes too. So I need alerts on absence.\n\nFor a critical job I add `absent(up{job=\"checkout\"})`, or `absent(http_requests_total{job=\"checkout\"})` to catch the case where the target is up but the metric disappeared. For fleets I compare against what I expect, for example the count of targets versus a replica count from kube-state-metrics, because `absent` only fires when nothing at all is left.\n\nThen the pipeline. I run an always-firing **Watchdog** alert routed to an external dead man's switch such as a heartbeat service. If the heartbeat stops, Prometheus, Alertmanager or the network path to the pager is broken, and something outside my stack pages me. I also alert on Prometheus's own health: failed rule evaluations, Alertmanager notification failures, scrape targets with sample limits hit, and WAL or disk filling.\n\nThe drill I run is simple: delete a target in staging and confirm a human gets paged within the expected time.",
          keyPoints: [
            'Thresholds on missing series return empty and never fire',
            'up == 0 does not catch targets removed from service discovery',
            'absent() or expected-count comparison for critical jobs',
            'Always-firing Watchdog to an external dead-man switch',
            'Alerts on Prometheus and Alertmanager own failures, verified by a drill',
          ],
          code: {
            lang: 'yaml',
            caption: 'Absence alert plus the Watchdog heartbeat.',
            source:
              "groups:\n  - name: meta\n    rules:\n      - alert: CheckoutMetricsMissing\n        expr: absent(up{job=\"checkout\"} == 1)\n        for: 5m\n        labels:\n          severity: page\n      - alert: Watchdog\n        expr: vector(1)\n        labels:\n          severity: none",
          },
        },
        {
          id: 'obs-meta-monitoring-2',
          kind: 'code-bug',
          bridge: "Right. Here is a traffic-drop alert a teammate wrote. It stayed silent through the whole outage.",
          interviewer: 'Traffic went to exactly zero because every pod was gone, and this alert did not fire. Click the line responsible.',
          code: {
            lang: 'yaml',
            source:
              "- alert: CheckoutTrafficDropped\n  expr: sum(rate(http_requests_total{job=\"checkout\"}[5m])) < 1\n  for: 5m\n  labels:\n    severity: page",
          },
          bugLines: [2],
          explanation:
            'When no series match, sum(rate(...)) returns an empty vector rather than 0, so the comparison has nothing to evaluate and the alert never fires in the exact case it exists for. Add an absence branch with or absent(...), or use a probe or blackbox check that always produces a sample.',
          fixedSource:
            "- alert: CheckoutTrafficDropped\n  expr: sum(rate(http_requests_total{job=\"checkout\"}[5m])) < 1 or absent(http_requests_total{job=\"checkout\"})\n  for: 5m\n  labels:\n    severity: page",
        },
        {
          id: 'obs-meta-monitoring-3',
          kind: 'mcq',
          bridge: "Good. Now the pipeline question: who watches the watchman?",
          interviewer: 'Alertmanager itself crashes at 2 a.m. Which design reliably tells you?',
          options: [
            {
              text: 'An alert rule on up{job="alertmanager"} == 0 in the same Prometheus',
              why: 'That alert is routed through the Alertmanager that is down, so the notification never leaves. It is worth having for partial failures but cannot be the only safeguard.',
            },
            {
              text: 'An always-firing Watchdog alert sent to an external heartbeat service that pages when the heartbeat stops',
              why: 'Correct. The check lives outside the failing component, and silence is the signal, so it covers Alertmanager, Prometheus, and the network path.',
            },
            {
              text: 'A weekly manual test page',
              why: 'Too slow. A failure on Tuesday is found the following week, after an incident has already gone unnoticed.',
            },
            {
              text: 'Running Alertmanager with more memory',
              why: 'Capacity does not remove the need to detect failure, and the crash may not be memory related at all.',
            },
          ],
          answerIndex: 1,
        },
      ],
      takeaway:
        'An empty query result never fires. Alert on absence for critical jobs, and monitor the pipeline from outside it with a Watchdog heartbeat.',
    },

    // ───────────────────────── O. Prometheus at scale ─────────────────────────
    {
      id: 'obs-prom-scale',
      title: 'Prometheus HA, retention and long-term storage',
      level: 'deep',
      setup:
        "The interviewer's single Prometheus now holds 15 days of data for 4 million active series, and leadership wants a year of history and no single point of failure.",
      steps: [
        {
          id: 'obs-prom-scale-1',
          kind: 'open',
          interviewer:
            "Our one Prometheus is a single point of failure, local disk only, and people want a year of history for capacity planning. What are the options, what do they cost, and what would you pick?",
          modelAnswer:
            "First fact: Prometheus is a single-node TSDB, not a cluster. There's no built-in replication or long-term store. So I solve availability, retention and query scale separately.\n\nFor **availability** the standard answer is two identical replicas scraping the same targets, each evaluating the same rules and sending alerts, with Alertmanager deduplicating the pages. Dashboards can hit either one, but results differ slightly because scrape times differ, and a gap on one replica needs to be filled from the other, which is something a global query layer does for me.\n\nFor **long-term retention** I have two families. A sidecar or remote write into a system built for it, such as Thanos or Mimir, stores blocks on object storage and gives a global query view with deduplication across replicas. Or I just raise local retention, using `--storage.tsdb.retention.time` and `--storage.tsdb.retention.size`, which is simplest but ties history to one disk and one node's recovery time.\n\nMy recommendation depends on size. Under a million series I keep it simple: two replicas, local retention sized from the real bytes-per-sample, and downsampled copies only if capacity planning demands it. Past that, remote write into Mimir or Thanos, accepting the extra components, and I'd measure active series, ingestion rate, and query latency before and after.",
          keyPoints: [
            'Prometheus is single-node; no built-in HA or long-term storage',
            'Two replicas with Alertmanager dedup for availability',
            'Thanos or Mimir via sidecar or remote write for object-storage retention and global queries',
            'Local retention flags are the simple option but bound to one disk',
            'Picks by scale and measures series count, ingest rate and query latency',
          ],
          code: {
            lang: 'yaml',
            caption: 'Replica label for dedup downstream, plus remote write.',
            source:
              "global:\n  external_labels:\n    cluster: prod-eu\n    replica: prom-0\nremote_write:\n  - url: http://mimir:9009/api/v1/push\n    queue_config:\n      max_shards: 30",
          },
        },
        {
          id: 'obs-prom-scale-2',
          kind: 'code-fill',
          bridge: "Fair. Even before any of that, someone has to set the local retention. Show me.",
          interviewer: 'Fill in the Prometheus flag suffix that keeps data for 30 days. The default is 15 days.',
          lang: 'bash',
          template: 'prometheus --config.file=prometheus.yml --storage.tsdb.retention.___=30d',
          blanks: [['time']],
          explanation:
            'retention.time sets age-based retention. retention.size caps disk by bytes and drops the oldest blocks when exceeded; if both are set, whichever limit is hit first applies. Size the disk from your real ingest rate, since the Prometheus docs describe compressed samples as roughly one to two bytes each, but check your own numbers.',
        },
        {
          id: 'obs-prom-scale-3',
          kind: 'open',
          bridge: "Good. Now the part people discover too late: the thing that actually breaks first.",
          interviewer:
            "Prometheus restarts after a crash and takes 20 minutes to become ready, and the dashboards are blank meanwhile. What is happening, and what do you do about it?",
          modelAnswer:
            "On startup Prometheus replays the write-ahead log to rebuild the in-memory head block. With millions of active series, and a WAL that has grown because compaction was delayed, that replay can take many minutes, during which it isn't serving queries or scraping.\n\nFirst thing I check at 3am is whether it's progressing: the logs show WAL replay segment progress, and `prometheus_tsdb_wal_replay_*`-style metrics where available. If it's replaying, patience beats restarting, since a restart restarts the replay. I also check the disk isn't full and the pod isn't being OOM-killed mid-replay, because replay itself needs memory close to steady state, and a memory limit set too tight turns that into a crash loop.\n\nLong-term, I reduce what must be replayed: fewer active series through cardinality control, memory requests sized for peak with headroom, and fast storage. And because restarts happen anyway, the second replica is what keeps dashboards and alerting alive during the replay. I'd also make sure the readiness probe uses `/-/ready` and that rolling updates never take both replicas down together.",
          keyPoints: [
            'Startup replays the WAL to rebuild the head, slow with many series',
            'Checks replay progress before restarting, since restarts redo it',
            'Looks for OOM kills and full disks during replay',
            'Reduces series, sizes memory with headroom, uses fast disks',
            'Second replica and staggered rollouts cover the gap',
          ],
        },
      ],
      takeaway:
        'Prometheus is one node: get HA from replicas, history from remote storage or bigger local retention, and respect WAL replay time when you size and roll it.',
    },
  ],
}
