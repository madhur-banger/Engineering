import type { Guide } from '../guide-schema'

export const guide: Guide = {
  "slug": "observability",
  "intro": "This chapter teaches observability the way you meet it in production: first the three signals and how each is produced, then the maths and tooling that turn raw telemetry into decisions, then four labs that make you run it. You will instrument a Python service with Prometheus metrics, compute a latency quantile from histogram buckets by hand, write structured logs with correlation ids, propagate a W3C trace context across two services, configure an OpenTelemetry Collector, and do the arithmetic behind SLOs, error budgets and multi-window burn-rate alerts. Every concept section ends with a script and its real output. Labs 1 to 3 run with Python alone; Lab 4 uses Docker for Prometheus and the Collector.",
  "readingMinutes": 85,
  "sections": [
    {
      "id": "what-observability-is",
      "title": "What observability is and why three signals",
      "blocks": [
        {
          "type": "p",
          "text": "A system is observable when you can answer a new question about its behaviour from the data it already emits, without shipping new code to ask it. Monitoring is the older, narrower idea: you decide in advance what can go wrong, write a check for each, and page when a check trips. That works for failure modes you predicted. It does not work at 2 a.m. when checkout is slow for one customer segment and no dashboard has a panel for that segment."
        },
        {
          "type": "p",
          "text": "Production systems emit three kinds of telemetry, and each answers a different question. **Metrics** are numbers aggregated over time: cheap to store, fast to query, good for 'is something wrong and how bad'. **Logs** are discrete events with context: expensive per byte, good for 'what exactly happened on this request'. **Traces** are the path one request took across services with timing on every hop: good for 'where did the time go'. You move between them during an incident: a metric alert tells you the p99 is high, a trace shows the slow hop, a log line on that hop shows the error text."
        },
        {
          "type": "terms",
          "items": [
            {
              "term": "Metric",
              "meaning": "A named numeric time series, optionally split by labels, sampled at a fixed interval. Example: http_requests_total{route=\"/checkout\",status=\"500\"}."
            },
            {
              "term": "Log",
              "meaning": "A timestamped record of one event. Structured logs carry key-value fields instead of a free-text sentence, so they can be filtered by machine."
            },
            {
              "term": "Trace and span",
              "meaning": "A trace is the tree of work done for one request. Each node is a span: an operation with a start time, a duration, attributes and a parent."
            },
            {
              "term": "Label (dimension)",
              "meaning": "A key-value pair that splits one metric into many time series. Every distinct combination of label values is its own series with its own memory cost."
            },
            {
              "term": "SLI / SLO",
              "meaning": "A service level indicator is a measured ratio of good events to total events. A service level objective is the target for that ratio over a window, for example 99.9% over 30 days."
            },
            {
              "term": "Error budget",
              "meaning": "One minus the SLO. At 99.9% you may fail 0.1% of requests; the budget is what you spend on releases and incidents."
            },
            {
              "term": "Instrumentation",
              "meaning": "Code that emits telemetry: a counter increment, a log line, a span. Manual, library-provided or injected automatically by an agent."
            }
          ]
        },
        {
          "type": "p",
          "text": "The rest of this guide goes through the signals in the order you meet them on a real system: metrics and the Prometheus data model, PromQL, logs, traces, OpenTelemetry and its Collector, the dashboards and SLO maths built on top, alerting, and finally keeping the monitoring system itself alive. Every concept section ends with a script that runs on a laptop. Four labs follow, then field troubleshooting."
        },
        {
          "type": "p",
          "text": "Scope: this is a working chapter, not a product manual. It covers Prometheus, PromQL, OpenTelemetry (SDK and Collector) and SLO alerting in depth. It does not cover vendor backends (Datadog, Grafana Cloud, Honeycomb), profiling, RUM or log search engines beyond the principles. The sources list at the end says where to go next."
        },
        {
          "type": "code",
          "lang": "bash",
          "source": "# throwaway workspace used by every script in this guide\nmkdir -p ~/obs-guide && cd ~/obs-guide\npython3 -m venv .venv\n.venv/bin/pip install -q prometheus-client opentelemetry-sdk opentelemetry-exporter-otlp-proto-http\n.venv/bin/pip list 2>/dev/null | grep -E \"prometheus|opentelemetry-(api|sdk)\"",
          "caption": "One virtualenv serves all scripts. The versions below are what the examples were run against; newer releases should behave the same for these APIs."
        },
        {
          "type": "code",
          "lang": "text",
          "source": "opentelemetry-api                        1.46.2\nopentelemetry-sdk                        1.46.2\nprometheus_client                        0.27.0",
          "caption": "Output of the pip list line. Python 3.12.2 on macOS arm64."
        }
      ]
    },
    {
      "id": "metric-types-exposition",
      "title": "Metric types and the Prometheus exposition format",
      "blocks": [
        {
          "type": "p",
          "text": "Prometheus is a pull system. Your process serves plain text at `/metrics`; the Prometheus server scrapes it on an interval (the global default `scrape_interval` is 1 minute, most teams set 15 or 30 seconds) and appends each sample to its time-series database. The process holds the current value in memory and knows nothing about history. That is the design: instrumentation is a few atomic increments, and all the heavy lifting lives in the server."
        },
        {
          "type": "p",
          "text": "There are four core types, and choosing the right one is most of the skill."
        },
        {
          "type": "list",
          "items": [
            "**Counter**: only goes up (resets to zero on restart). Requests served, bytes sent, errors. You never graph the raw value, you graph its rate. Counters survive scrape gaps because the next sample still carries the total.",
            "**Gauge**: goes up and down. In-flight requests, queue depth, memory in use, temperature. You graph the value, or take `max_over_time` and similar. A gauge loses information between scrapes: a spike that rises and falls inside one interval is invisible.",
            "**Histogram**: counts observations into cumulative buckets (`le` means less than or equal) plus a running `_sum` and `_count`. This is what you use for latency and sizes. Buckets can be summed across instances, which is why the quantile of a fleet can be computed correctly.",
            "**Summary**: computes quantiles inside the process (for example 0.99) and exposes them as ready-made values. Cheap to query, but the quantiles and window are fixed at instrumentation time and you cannot average them across replicas. The Prometheus docs on histograms and summaries say to prefer histograms when you need aggregation, which is the rule this guide follows."
          ]
        },
        {
          "type": "p",
          "text": "Here is the smallest useful program: one counter with two labels, one gauge, one histogram with explicit buckets, fed four fake requests, then printed in the exposition format the server would scrape."
        },
        {
          "type": "code",
          "lang": "python",
          "source": "from prometheus_client import CollectorRegistry, Counter, Gauge, Histogram, generate_latest\n\nreg = CollectorRegistry()\nrequests = Counter(\"http_requests\", \"Requests handled\", [\"route\", \"status\"], registry=reg)\nin_flight = Gauge(\"http_in_flight_requests\", \"Requests being served\", registry=reg)\nlatency = Histogram(\"http_request_duration_seconds\", \"Request latency\", [\"route\"],\n                    buckets=(0.05, 0.1, 0.25, 0.5, 1.0), registry=reg)\n\nfor route, status, secs in [(\"/checkout\", \"200\", 0.04), (\"/checkout\", \"200\", 0.2),\n                            (\"/checkout\", \"500\", 0.7), (\"/health\", \"200\", 0.01)]:\n    requests.labels(route, status).inc()\n    latency.labels(route).observe(secs)\nin_flight.set(3)\nprint(generate_latest(reg).decode())",
          "caption": "Notice the buckets tuple: it is a decision made at write time that cannot be changed for old data. The route label has two values and status two, so the counter has three series, not four: a series exists only after its first increment."
        },
        {
          "type": "code",
          "lang": "text",
          "source": "# HELP http_requests_total Requests handled\n# TYPE http_requests_total counter\nhttp_requests_total{route=\"/checkout\",status=\"200\"} 2.0\nhttp_requests_total{route=\"/checkout\",status=\"500\"} 1.0\nhttp_requests_total{route=\"/health\",status=\"200\"} 1.0\n# HELP http_in_flight_requests Requests being served\n# TYPE http_in_flight_requests gauge\nhttp_in_flight_requests 3.0\n# HELP http_request_duration_seconds Request latency\n# TYPE http_request_duration_seconds histogram\nhttp_request_duration_seconds_bucket{le=\"0.05\",route=\"/checkout\"} 1.0\nhttp_request_duration_seconds_bucket{le=\"0.1\",route=\"/checkout\"} 1.0\nhttp_request_duration_seconds_bucket{le=\"0.25\",route=\"/checkout\"} 2.0\nhttp_request_duration_seconds_bucket{le=\"0.5\",route=\"/checkout\"} 2.0\nhttp_request_duration_seconds_bucket{le=\"1.0\",route=\"/checkout\"} 3.0\nhttp_request_duration_seconds_bucket{le=\"+Inf\",route=\"/checkout\"} 3.0\nhttp_request_duration_seconds_count{route=\"/checkout\"} 3.0\nhttp_request_duration_seconds_sum{route=\"/checkout\"} 0.94\nhttp_request_duration_seconds_bucket{le=\"0.05\",route=\"/health\"} 1.0\nhttp_request_duration_seconds_bucket{le=\"0.1\",route=\"/health\"} 1.0\nhttp_request_duration_seconds_bucket{le=\"0.25\",route=\"/health\"} 1.0\nhttp_request_duration_seconds_bucket{le=\"0.5\",route=\"/health\"} 1.0\nhttp_request_duration_seconds_bucket{le=\"1.0\",route=\"/health\"} 1.0\nhttp_request_duration_seconds_bucket{le=\"+Inf\",route=\"/health\"} 1.0\nhttp_request_duration_seconds_count{route=\"/health\"} 1.0\nhttp_request_duration_seconds_sum{route=\"/health\"} 0.01",
          "caption": "Real output (the _created lines that newer prometheus_client versions add are filtered out here for space). The prometheus_client library appended _total to the counter name. Histogram buckets are cumulative: the /checkout 0.25 bucket holds 2 because the 0.04s and 0.2s requests both fit under 0.25."
        },
        {
          "type": "p",
          "text": "Read the histogram lines carefully, because everything in the PromQL section depends on them. For `/checkout` three requests were observed: 0.04s, 0.2s and 0.7s. The `le=\"0.05\"` bucket counts 1. The `le=\"0.25\"` bucket counts 2 (0.04 and 0.2). The `le=\"+Inf\"` bucket always equals `_count`, here 3. `_sum` is 0.04 + 0.2 + 0.7 = 0.94. From `_sum` and `_count` alone you get the mean (0.94 / 3 = 0.313s); from the buckets you get quantile estimates. The mean hides the 0.7s outlier completely, which is why nobody alerts on average latency."
        },
        {
          "type": "p",
          "text": "**Naming conventions** matter because dashboards and recording rules depend on them. Use base units (seconds, bytes, never milliseconds), suffix counters with `_total`, put the unit in the name (`_seconds`, `_bytes`), and keep one meaning per name. A metric called `latency` that is sometimes ms and sometimes seconds will cost somebody an afternoon."
        },
        {
          "type": "callout",
          "tone": "practice",
          "title": "In practice: the /metrics endpoint is a cost and exposure surface",
          "text": "Label values can leak customer identifiers, and a large scrape can stall a small service. Serve /metrics on a separate internal port (the prometheus_client call start_http_server(8000) does exactly that) and restrict it at the network layer rather than exposing it on the public listener."
        },
        {
          "type": "code",
          "lang": "bash",
          "source": "# run the scrape target for a few seconds and look at it the way Prometheus does\n.venv/bin/python app.py &\nsleep 4\ncurl -s localhost:8000/metrics | grep -E '^http_requests_total|duration_seconds_(count|sum)'\nkill %1",
          "caption": "app.py is the load generator from Lab 1: it increments a counter and observes a histogram every 10 ms, so the numbers keep moving. The grep keeps only the series that matter here."
        },
        {
          "type": "code",
          "lang": "text",
          "source": "http_requests_total{route=\"/checkout\",status=\"200\"} 289.0\nhttp_requests_total{route=\"/checkout\",status=\"500\"} 5.0\nhttp_request_duration_seconds_count{route=\"/checkout\"} 294.0\nhttp_request_duration_seconds_sum{route=\"/checkout\"} 29.97716141936482",
          "caption": "Real output from one run of app.py as written: values grow every time you curl. Your exact numbers will differ."
        }
      ]
    },
    {
      "id": "cardinality",
      "title": "High-cardinality labels and the memory bill",
      "blocks": [
        {
          "type": "p",
          "text": "Every unique combination of label values is a separate time series, and Prometheus keeps every active series in memory in its head block. Memory scales with the number of active series, not with traffic. A counter with a `user_id` label does not cost one counter; it costs one counter per user, forever (until the series goes stale and is compacted away). This is the most common way a healthy Prometheus falls over."
        },
        {
          "type": "p",
          "text": "The multiplication is the thing to internalise. Series count is the product of the distinct values of every label, summed over metrics. A histogram multiplies again by the number of buckets plus two (`_sum` and `_count`)."
        },
        {
          "type": "code",
          "lang": "text",
          "source": "http_request_duration_seconds, labels: method x route x status, 12 buckets\n  methods  5\n  routes   40\n  statuses 8\n  per label combination: 12 buckets + _sum + _count = 14 series\n  total: 5 x 40 x 8 x 14 = 22,400 series   (one service instance)\n\nadd a user_id label with 10,000 active users:\n  22,400 x 10,000 = 224,000,000 series      (one instance, one metric)",
          "caption": "Worked arithmetic. 5 x 40 = 200; 200 x 8 = 1,600; 1,600 x 14 = 22,400. The second line shows why a single high-cardinality label is not a tuning problem, it is a design error."
        },
        {
          "type": "p",
          "text": "Run it for real and count the series the library exposes."
        },
        {
          "type": "code",
          "lang": "python",
          "source": "from prometheus_client import CollectorRegistry, Counter, generate_latest\ndef series(label_values):\n    reg = CollectorRegistry()\n    c = Counter(\"orders\", \"Orders\", [\"user_id\"], registry=reg)\n    for v in label_values:\n        c.labels(v).inc()\n    return sum(1 for l in generate_latest(reg).decode().splitlines() if l.startswith(\"orders_total{\"))\nprint(\"100 users   ->\", series(f\"u{i}\" for i in range(100)), \"series\")\nprint(\"10000 users ->\", series(f\"u{i}\" for i in range(10000)), \"series\")",
          "caption": "The only difference between the two runs is how many distinct label values are observed."
        },
        {
          "type": "code",
          "lang": "text",
          "source": "100 users   -> 100 series\n10000 users -> 10000 series",
          "caption": "Real output: series grows one-for-one with distinct label values. At 10,000 users one counter has already produced 10,000 series."
        },
        {
          "type": "p",
          "text": "The rule I use when reviewing instrumentation: a label value must come from a small, bounded set that you could list in a design doc. HTTP method, route template (`/users/{id}`, never `/users/8123`), status class, region, deployment version. Unbounded things go to logs or traces: user ids, order ids, email addresses, raw URLs, error message text, trace ids. Each of those is cheap in a log line and ruinous as a label."
        },
        {
          "type": "p",
          "text": "How you find out before the pager does: Prometheus exposes its own state. `prometheus_tsdb_head_series` is the number of active series. `topk(10, count by (__name__)({__name__=~\".+\"}))` lists the metrics with the most series (run it sparingly; it touches everything). `scrape_samples_scraped` per target shows which service suddenly exports more. Prometheus also supports `sample_limit` and `label_limit` per scrape job, which makes a scrape fail loudly instead of ingesting a cardinality explosion; I'd set a `sample_limit` on every job as a seat belt."
        },
        {
          "type": "callout",
          "tone": "example",
          "title": "Worked example: the label that doubled memory",
          "text": "A team adds `path` as a label to a request counter, using the raw URL. Product pages are `/products/<sku>` with 80,000 SKUs. Before the change the counter had 6 routes x 4 status classes = 24 series. After it, the product route alone has 80,000 x 4 = 320,000 series, plus the long tail of bots hitting random paths. Memory climbs for hours as new SKUs get traffic, Prometheus is OOM-killed, and on restart it replays its write-ahead log, which is slow, so the outage outlasts the incident. The fix is a one-line change from raw path to the route template, and `metric_relabel_configs` with `labeldrop` or `action: drop` as an emergency brake on the Prometheus side while the fix ships."
        },
        {
          "type": "code",
          "lang": "yaml",
          "source": "scrape_configs:\n  - job_name: shop-api\n    sample_limit: 5000          # scrape is rejected if a target exposes more than this\n    label_limit: 30\n    static_configs:\n      - targets: [\"host.docker.internal:8000\"]\n    metric_relabel_configs:\n      - action: labeldrop       # emergency brake: remove a runaway label before storage\n        regex: path",
          "caption": "A scrape job with a seat belt. Not run against a live server in this guide; validate it with promtool check config (Lab 4)."
        }
      ]
    },
    {
      "id": "promql",
      "title": "PromQL: rate, aggregation and histogram_quantile",
      "blocks": [
        {
          "type": "p",
          "text": "PromQL queries operate on two data shapes. An **instant vector** is one sample per series at a single moment. A **range vector** (written with square brackets, `[5m]`) is a window of samples per series. Functions like `rate()` take a range vector and return an instant vector. Every graph panel is an instant query evaluated at each step."
        },
        {
          "type": "p",
          "text": "**rate() on counters.** A raw counter is a sawtooth that resets on restart, and its absolute value means nothing. `rate(http_requests_total[5m])` returns the per-second average increase over the last five minutes and handles counter resets by treating a drop as a restart. Two practical rules: the range must contain at least two samples, so use a range of at least four scrape intervals (with a 15s scrape, `[1m]` is the floor, `[5m]` is typical); and never `rate()` a gauge."
        },
        {
          "type": "p",
          "text": "**Aggregation.** `sum by (route) (rate(http_requests_total[5m]))` collapses all instances and statuses to one line per route. Use `by` to list the labels you keep or `without` to list what you drop. Always aggregate after the rate, never before: rate of a sum would hide counter resets from individual instances."
        },
        {
          "type": "code",
          "lang": "text",
          "source": "# traffic: requests per second, per route\nsum by (route) (rate(http_requests_total[5m]))\n\n# errors: fraction of requests that fail\nsum(rate(http_requests_total{status=~\"5..\"}[5m]))\n  /\nsum(rate(http_requests_total[5m]))\n\n# latency: p95 across all instances, from histogram buckets\nhistogram_quantile(0.95,\n  sum by (le, route) (rate(http_request_duration_seconds_bucket[5m])))",
          "caption": "Three queries that cover most dashboards. In the third, le must be kept in the by() list: histogram_quantile needs the bucket boundaries. Not run against a server in this guide; the Python below reproduces the quantile maths exactly."
        },
        {
          "type": "p",
          "text": "**How histogram_quantile works.** It finds the bucket that contains the requested rank and assumes observations are spread evenly inside that bucket, then interpolates linearly. For p95 over 100 observations the rank is 95; if 90 observations are under 0.25s and 98 are under 0.5s, the 95th falls in the (0.25, 0.5] bucket, 5 of the 8 observations into it, so the estimate is 0.25 + 0.25 x 5/8 = 0.406s. It is an estimate whose error is bounded by the bucket width. The Prometheus histogram docs show a real case where the true p95 was near 320ms and the estimate was 443ms because the bucket spanned 300ms to 450ms."
        },
        {
          "type": "code",
          "lang": "python",
          "source": "import random\n\ndef histogram_quantile(q, buckets):\n    \"\"\"buckets: cumulative [(upper_bound, count)], last one is (inf, total).\"\"\"\n    rank = q * buckets[-1][1]\n    lower_le, lower_count = 0.0, 0\n    for le, count in buckets:\n        if count >= rank:\n            if le == float(\"inf\"):\n                return lower_le          # Prometheus returns the highest finite bound\n            return lower_le + (le - lower_le) * (rank - lower_count) / (count - lower_count)\n        lower_le, lower_count = le, count\n\nif __name__ == \"__main__\":\n    random.seed(7)\n    samples = [random.lognormvariate(-1.6, 0.5) for _ in range(10000)]\n    true_p95 = sorted(samples)[int(0.95 * len(samples))]\n    for name, les in [(\"coarse\", [0.1, 0.5, 1.0]), (\"fine\", [0.1, 0.15, 0.2, 0.3, 0.4, 0.5, 1.0]),\n                      (\"too-low\", [0.05, 0.1, 0.25])]:\n        cum = [(le, sum(s <= le for s in samples)) for le in les] + [(float(\"inf\"), len(samples))]\n        print(f\"{name:8s} p95 estimate={histogram_quantile(0.95, cum):.3f}s  true={true_p95:.3f}s\")",
          "caption": "The whole algorithm is the loop in histogram_quantile. If the rank falls in the +Inf bucket the function returns the highest finite bound, the same behaviour Prometheus documents. The demo draws 10,000 lognormal latencies and compares bucket layouts."
        },
        {
          "type": "code",
          "lang": "text",
          "source": "coarse   p95 estimate=0.492s  true=0.459s\nfine     p95 estimate=0.465s  true=0.459s\ntoo-low  p95 estimate=0.250s  true=0.459s",
          "caption": "Real output (seeded, so reproducible). Coarse buckets overestimate by 33 ms, fine buckets are within 6 ms, and buckets that stop at 0.25s cap the answer at 0.25s while the real p95 is 0.459s: the dashboard would show a flat line and hide the problem."
        },
        {
          "type": "p",
          "text": "Two things to take from that output. First, bucket boundaries should bracket the thresholds you care about: if your SLO says 99% under 300ms, you need a bucket edge at exactly 0.3 so the SLI is computed from counts, not interpolation. Second, if your top finite bucket is below your real tail, every quantile above it saturates and looks healthy. The Prometheus docs describe native histograms as the longer-term answer, since they choose resolution instead of boundaries; check your Prometheus version's documentation for how to enable them before depending on them."
        },
        {
          "type": "p",
          "text": "Other functions you will use weekly: `increase(x[1h])` (total increase over a window, `rate` times seconds), `irate` (instant rate from the last two samples, good for spiky zoomed-in graphs, bad for alerts), `avg_over_time`, `max_over_time` for gauges, `topk`, `absent()` for missing series, `offset 1d` to compare to yesterday, and `predict_linear(node_filesystem_avail_bytes[6h], 4*3600) < 0` for 'disk full within four hours'."
        },
        {
          "type": "callout",
          "tone": "warning",
          "title": "Averaging quantiles is wrong",
          "text": "avg(histogram_quantile(0.99, ...)) over several instances is not the p99 of the fleet. The mean of per-instance p99s can be far from the global p99 when traffic is uneven. Sum the buckets across instances first (sum by (le)), then take the quantile once, as in the third query above."
        }
      ]
    },
    {
      "id": "structured-logs",
      "title": "Structured logs, correlation IDs and log levels",
      "blocks": [
        {
          "type": "p",
          "text": "A log line written for a human ('Failed to process order 8123 for user bob: timeout') needs a regex to analyse and breaks the moment someone rewords it. A **structured log** is one JSON object per line with stable keys. A collector or search engine can then filter `level=error AND route=/checkout` without parsing English. Write logs to stdout and let the platform ship them; the twelve-factor convention is that the app does not manage log files."
        },
        {
          "type": "p",
          "text": "**Correlation IDs** are what make logs usable across a distributed system. Generate a request id at the edge (or accept one from an upstream header), bind it to the current request context, and attach it automatically to every log line. When a customer says 'my order failed at 14:03', you find one id and read the whole story, across services, in order. When tracing is deployed, the better id is the trace id itself, so a log line links to its trace."
        },
        {
          "type": "p",
          "text": "Python's `contextvars` is the right binding mechanism for async or threaded code, because each task sees its own value. A global or thread-local breaks under asyncio. In Node, `AsyncLocalStorage` plays the same role."
        },
        {
          "type": "code",
          "lang": "python",
          "source": "import contextvars, json, logging, sys, uuid\nrequest_id = contextvars.ContextVar(\"request_id\", default=None)\n\nclass JsonFormatter(logging.Formatter):\n    def format(self, record):\n        doc = {\"level\": record.levelname, \"msg\": record.getMessage(), \"logger\": record.name,\n               \"request_id\": request_id.get()}\n        doc.update(getattr(record, \"fields\", {}))\n        return json.dumps(doc, sort_keys=True)\n\nh = logging.StreamHandler(sys.stdout); h.setFormatter(JsonFormatter())\nlog = logging.getLogger(\"checkout\"); log.addHandler(h); log.setLevel(logging.INFO)\n\ndef charge(amount):\n    log.info(\"charging card\", extra={\"fields\": {\"amount_cents\": amount}})\n    raise TimeoutError(\"payment gateway timed out\")\n\ndef handle(incoming_id=None):\n    request_id.set(incoming_id or \"req-\" + uuid.uuid4().hex[:8])\n    try:\n        charge(1999)\n    except TimeoutError:\n        log.error(\"checkout failed\", extra={\"fields\": {\"error\": \"gateway_timeout\"}})\n\nhandle(\"req-demo-001\")",
          "caption": "The formatter reads the request_id context variable on every record, so code that logs never passes the id explicitly. handle() sets it once at the boundary. extra={\"fields\": ...} carries per-event data."
        },
        {
          "type": "code",
          "lang": "text",
          "source": "{\"amount_cents\": 1999, \"level\": \"INFO\", \"logger\": \"checkout\", \"msg\": \"charging card\", \"request_id\": \"req-demo-001\"}\n{\"error\": \"gateway_timeout\", \"level\": \"ERROR\", \"logger\": \"checkout\", \"msg\": \"checkout failed\", \"request_id\": \"req-demo-001\"}",
          "caption": "Real output: two lines, same request_id, machine-parsable. Keys are sorted so diffs are stable."
        },
        {
          "type": "p",
          "text": "**Log levels** are a contract with the person on call. ERROR means a request or job failed and someone may need to act; WARN means something unexpected that the system absorbed (a retry that succeeded); INFO is the business narrative at a rate you could read (one line per request is borderline, one per loop iteration is not); DEBUG is off in production by default and can be raised for one service temporarily. A frequent failure is logging expected conditions at ERROR (a 404 for a missing product, a user typing the wrong password), which trains everyone to ignore the ERROR rate and kills the alert built on it."
        },
        {
          "type": "list",
          "items": [
            "Never log secrets, tokens, full card numbers or whole request bodies. Log ids and lengths. Add a redaction filter in the logger, not in each call site.",
            "Log once at the boundary where you handle an error, not at every layer it passes through. Five stack frames each logging the same exception produce five lines and one incident.",
            "Cost: log volume is the largest line in most observability bills. Sample high-volume INFO lines, drop health checks, and keep ERROR complete.",
            "Put the error as fields (error type, a stable error code) as well as the message, so you can count by cause."
          ]
        },
        {
          "type": "callout",
          "tone": "practice",
          "title": "In practice: logs derive metrics, but not the reverse",
          "text": "Counting ERROR lines to alert is common and fragile: a log pipeline lag looks like a quiet system. Prefer a counter incremented in code next to the log statement, and use the log line for the detail you look up after the alert fires. The metric is the alarm; the log is the evidence."
        }
      ]
    },
    {
      "id": "traces",
      "title": "Traces, context propagation and sampling",
      "blocks": [
        {
          "type": "p",
          "text": "A trace answers 'where did the time go for this one request'. It is a tree of **spans**. Each span has a name, start and end time, attributes (`http.request.method`, `db.system`), a status, and a parent span id. The root span is the entry request; child spans are the calls it made. All spans in one trace share a 16-byte trace id."
        },
        {
          "type": "p",
          "text": "For the tree to cross a network boundary, the caller must pass its identity to the callee. That is **context propagation**, standardised by the W3C Trace Context specification as the `traceparent` HTTP header: four lowercase-hex fields separated by dashes, `version-trace-id-parent-id-trace-flags`, with lengths 2, 32, 16 and 2 characters, 55 characters in total for version 00. The spec's example is `00-4bf92f3577b34da6a3ce929d0e0e4736-00f067aa0ba902b7-01`. The low bit of the flags byte is the **sampled** flag. The callee extracts the header, starts its span with that trace id and the caller's span id as parent, and the backend stitches the tree together. If any service in the chain drops the header, the trace breaks into disconnected fragments: this is the number-one cause of 'my traces are short'."
        },
        {
          "type": "code",
          "lang": "text",
          "source": "client            gateway                 payments\n  | POST /checkout    |                         |\n  |----------------->  | span A (root)           |\n  |                    |  traceparent: 00-<T>-<A>-01\n  |                    |------------------------>| span B (parent = A)\n  |                    |                         |   span C (parent = B)\n  |                    |<------------------------|\n  |<-----------------  |                         |\nall three spans carry trace id T; the backend rebuilds the tree from parent ids",
          "caption": "Propagation in one picture. T is the trace id, A the id of the gateway span that made the call. The payments service learns A only from the header."
        },
        {
          "type": "p",
          "text": "The next script wires two 'services' (two tracer providers with different `service.name` resources) in one process, injects the context into a headers dict exactly as an HTTP client would, and extracts it on the other side. It then repeats with a root that does not sample, to show the decision travelling downstream."
        },
        {
          "type": "code",
          "lang": "python",
          "source": "from opentelemetry import trace, propagate\nfrom opentelemetry.sdk.trace import TracerProvider\nfrom opentelemetry.sdk.trace.export import SimpleSpanProcessor, SpanExporter, SpanExportResult\nfrom opentelemetry.sdk.trace.sampling import ParentBased, TraceIdRatioBased\nfrom opentelemetry.sdk.resources import Resource\n\nclass Printer(SpanExporter):\n    def export(self, spans):\n        for s in spans:\n            parent = format(s.parent.span_id, \"016x\") if s.parent else \"-\" * 16\n            print(f\"{s.resource.attributes['service.name']:9s} trace={format(s.context.trace_id,'032x')[:8]}.. \"\n                  f\"span={format(s.context.span_id,'016x')[:8]}.. parent={parent[:8]}.. {s.name:14s} \"\n                  f\"{(s.end_time - s.start_time)/1e6:6.1f}ms attrs={dict(s.attributes)}\")\n        return SpanExportResult.SUCCESS\n\ndef tracer_for(service, sampler):\n    p = TracerProvider(resource=Resource.create({\"service.name\": service}), sampler=sampler)\n    p.add_span_processor(SimpleSpanProcessor(Printer()))\n    return p.get_tracer(service)\n\ndef run(label, root_sampler):\n    print(f\"--- {label}\")\n    gateway = tracer_for(\"gateway\", root_sampler)\n    payments = tracer_for(\"payments\", ParentBased(TraceIdRatioBased(0.0)))\n    with gateway.start_as_current_span(\"POST /checkout\", attributes={\"http.request.method\": \"POST\"}):\n        headers = {}\n        propagate.inject(headers)\n        print(\"traceparent:\", headers[\"traceparent\"])\n        ctx = propagate.extract(headers)\n        with payments.start_as_current_span(\"charge_card\", context=ctx, kind=trace.SpanKind.SERVER):\n            pass\n\nrun(\"root samples everything\", TraceIdRatioBased(1.0))\nrun(\"root samples nothing\", TraceIdRatioBased(0.0))",
          "caption": "The payments provider uses ParentBased(TraceIdRatioBased(0.0)): it samples nothing on its own, but obeys whatever the parent decided. That is the standard head-sampling setup."
        },
        {
          "type": "code",
          "lang": "text",
          "source": "--- root samples everything\ntraceparent: 00-a065c398df20b0fac729ed688a3a2503-428af17e91110a11-03\npayments  trace=a065c398.. span=9124ee09.. parent=428af17e.. charge_card       0.0ms attrs={}\ngateway   trace=a065c398.. span=428af17e.. parent=--------.. POST /checkout    0.2ms attrs={'http.request.method': 'POST'}\n--- root samples nothing\ntraceparent: 00-6faa7546b92903410687f18c73726159-145c090d8ff010ae-02",
          "caption": "Real output from one run (trace and span ids are random; yours differ). Case one: both spans share trace 8f1ba069 and the payments span has the gateway span as parent. Case two: no spans are printed at all because nothing was sampled. Note the flags: this SDK version wrote 03 and 02 instead of the 01 and 00 in the spec example. The version-00 text defines only the sampled bit (0x01); the extra 0x02 bit is set by this SDK release and is not explained here."
        },
        {
          "type": "p",
          "text": "**Sampling** exists because tracing everything costs more than it is worth. At 2,000 requests per second with 8 spans per request you would emit 16,000 spans per second; keeping 1% gives 160 per second. There are two places to decide."
        },
        {
          "type": "table",
          "caption": "Head versus tail sampling",
          "head": [
            "Aspect",
            "Head sampling",
            "Tail sampling"
          ],
          "rows": [
            [
              "Decision made",
              "At the first span, before the request finishes",
              "After the trace is complete, in a collector"
            ],
            [
              "Inputs",
              "Trace id hash, parent flag, a ratio",
              "Whole trace: error status, total latency, attributes"
            ],
            [
              "Cost",
              "Almost free",
              "Collector must buffer every span of every trace until it can decide"
            ],
            [
              "Weakness",
              "Drops the rare slow or failing trace at the same rate as boring ones",
              "All spans of one trace must reach the same collector instance, which needs trace-id-aware load balancing"
            ],
            [
              "Typical use",
              "Default: keep 1-10%",
              "Keep 100% of errors and slow traces, 1% of the rest"
            ]
          ]
        },
        {
          "type": "p",
          "text": "My default: head-sample at a modest ratio in the SDK (ParentBased so the whole trace is consistent), and add tail sampling in a collector tier only when you have a concrete need to keep every error trace. Tail sampling is operationally heavier than it looks, because it is stateful. The OpenTelemetry Collector contrib distribution ships a `tail_sampling` processor with policies for status code, latency and attribute matches."
        },
        {
          "type": "code",
          "lang": "yaml",
          "source": "processors:\n  tail_sampling:\n    decision_wait: 10s          # buffer spans this long before deciding on a trace\n    policies:\n      - name: keep-errors\n        type: status_code\n        status_code: {status_codes: [ERROR]}\n      - name: keep-slow\n        type: latency\n        latency: {threshold_ms: 500}\n      - name: baseline\n        type: probabilistic\n        probabilistic: {sampling_percentage: 1}",
          "caption": "A tail-sampling policy for the Collector contrib distribution: a trace is kept if any policy matches, so every error and every request slower than 500 ms survives, plus a 1% baseline. Not run in this guide. For more than one Collector instance, put a load-balancing exporter in front keyed by trace id so all spans of a trace arrive at the same instance."
        },
        {
          "type": "callout",
          "tone": "example",
          "title": "Worked example: why a sampling ratio hides the bug you want",
          "text": "An endpoint fails 0.5% of the time. At 1% head sampling, you keep 1 in 100 requests, so 0.5% x 1% = 0.005% of all requests are sampled failures: one failing trace in 20,000 requests. At 200 requests per second that is one failure trace every 100 seconds, which is workable, but at 5 requests per second it is one every 4,000 seconds, over an hour. Tail sampling with a keep-all-errors policy turns that into every failure, at the price of buffering. Arithmetic: 20,000 requests / 200 per second = 100 s; 20,000 / 5 = 4,000 s."
        }
      ]
    },
    {
      "id": "otel-sdk-collector",
      "title": "OpenTelemetry: SDKs, semantic conventions and the Collector",
      "blocks": [
        {
          "type": "p",
          "text": "OpenTelemetry (OTel) is the vendor-neutral standard for emitting telemetry: an API your code calls, an SDK that implements it, a wire protocol (OTLP) and the Collector, a standalone process that receives, transforms and forwards data. The point of the split is that application code depends only on the API, so changing backend from one vendor to another is a Collector config change, not a redeploy of every service."
        },
        {
          "type": "p",
          "text": "**The SDK pipeline.** A `TracerProvider` holds a Resource (who is emitting: `service.name`, version, environment), a sampler, and one or more span processors. A `BatchSpanProcessor` buffers finished spans in memory and hands them to an exporter in batches on a timer, so the request path never waits on the network. The OTLP exporter sends them over HTTP (port 4318 by default) or gRPC (4317). `SimpleSpanProcessor`, used in the earlier demos, exports synchronously: fine for tests, wrong for production."
        },
        {
          "type": "p",
          "text": "**Auto-instrumentation** patches known libraries (HTTP servers and clients, database drivers, queues) so spans appear without code changes. In Python it is the `opentelemetry-instrument` launcher or per-library instrumentors; in Node it is a `--require` preload of the SDK. Start there: you get inbound and outbound HTTP and database spans with correct propagation in an afternoon. Then add manual spans around business operations (`charge_card`, `reserve_inventory`) where auto-instrumentation cannot know what matters."
        },
        {
          "type": "p",
          "text": "**Semantic conventions** are the agreed attribute names: `service.name`, `http.request.method`, `http.response.status_code`, `url.path`, `db.system`, `db.operation.name`. They matter because backends build service maps and latency-by-route views from these exact keys. Invent `status` instead of `http.response.status_code` and every built-in view will ignore you. Conventions have changed names across versions (the old `http.method` became `http.request.method`), so check the version you run before copying an old tutorial."
        },
        {
          "type": "code",
          "lang": "python",
          "source": "import time\nfrom opentelemetry import trace\nfrom opentelemetry.sdk.resources import Resource\nfrom opentelemetry.sdk.trace import TracerProvider\nfrom opentelemetry.sdk.trace.export import BatchSpanProcessor\nfrom opentelemetry.exporter.otlp.proto.http.trace_exporter import OTLPSpanExporter\n\nprovider = TracerProvider(resource=Resource.create({\"service.name\": \"shop-api\"}))\nprovider.add_span_processor(BatchSpanProcessor(OTLPSpanExporter(endpoint=\"http://localhost:4318/v1/traces\")))\ntrace.set_tracer_provider(provider)\ntracer = trace.get_tracer(\"shop\")\n\nwith tracer.start_as_current_span(\"GET /cart\", attributes={\"http.request.method\": \"GET\"}):\n    time.sleep(0.05)\nprovider.shutdown()",
          "caption": "The only change from the earlier demos is the exporter: spans leave through OTLP over HTTP to a Collector on localhost:4318. provider.shutdown() flushes the batch before exit; without it short scripts lose their spans."
        },
        {
          "type": "code",
          "lang": "bash",
          "source": "# zero-code instrumentation of the Lab 1 app (not run; needs network access to PyPI)\n.venv/bin/pip install opentelemetry-distro opentelemetry-exporter-otlp\n.venv/bin/opentelemetry-bootstrap -a install      # installs instrumentors for libraries found in the venv\nOTEL_SERVICE_NAME=shop-api \\\nOTEL_EXPORTER_OTLP_ENDPOINT=http://localhost:4318 \\\nOTEL_EXPORTER_OTLP_PROTOCOL=http/protobuf \\\n  .venv/bin/opentelemetry-instrument python app.py",
          "caption": "The OTEL_* environment variables are the standard SDK configuration surface, shared by every language. This is the cheapest way to get HTTP and database spans: no code change, only a launcher and three variables."
        },
        {
          "type": "p",
          "text": "Now the Collector. Its configuration has five top-level parts. **Receivers** take data in (OTLP, Prometheus scrape, filelog). **Processors** change it in flight (batch, memory_limiter, attributes, filter, tail_sampling). **Exporters** send it out (OTLP to a backend, `prometheus` to expose a scrape endpoint, `debug` to print). **Connectors** join two pipelines, acting as an exporter at the end of one and a receiver at the start of the next (span-to-metrics is the usual example). **Extensions** add sidecar features like `health_check`. Defining a component does nothing: only components named in `service.pipelines` run, and processors run in the order listed."
        },
        {
          "type": "code",
          "lang": "yaml",
          "source": "receivers:\n  otlp:\n    protocols:\n      grpc:\n        endpoint: 0.0.0.0:4317\n      http:\n        endpoint: 0.0.0.0:4318\n\nprocessors:\n  memory_limiter:\n    check_interval: 1s\n    limit_mib: 400\n    spike_limit_mib: 100\n  batch:\n\nexporters:\n  debug:\n    verbosity: detailed\n  prometheus:\n    endpoint: 0.0.0.0:8889\n\nservice:\n  pipelines:\n    traces:\n      receivers: [otlp]\n      processors: [memory_limiter, batch]\n      exporters: [debug]\n    metrics:\n      receivers: [otlp]\n      processors: [memory_limiter, batch]\n      exporters: [prometheus]",
          "caption": "Traces go to the debug exporter so you can see them in the Collector log; metrics from OTLP would be exposed on :8889 for Prometheus to scrape. memory_limiter is listed first so the Collector refuses data under pressure before doing work on it, and batch last so batches are formed from what survives."
        },
        {
          "type": "p",
          "text": "A Collector config can be wrong in ways YAML syntax does not catch, so run `otelcol validate --config=collector.yaml` (or the container equivalent) before deploying; Lab 4 does this. The `debug` exporter replaced the older `logging` exporter as of Collector v0.86.0 according to the configuration documentation, so older blog posts that use `logging` will fail on current builds."
        },
        {
          "type": "p",
          "text": "**Deployment shapes.** An *agent* Collector runs next to each workload (a sidecar or a DaemonSet) and does cheap work: batching, adding host attributes, retrying. A *gateway* Collector is a small central fleet that does the expensive work: tail sampling, routing to several backends, credential handling. Apps talk only to the nearby agent, so a backend outage never reaches your request path. For a small system, a single gateway is enough; do not build two tiers before you have the traffic that justifies them."
        },
        {
          "type": "code",
          "lang": "text",
          "source": "$ .venv/bin/python otlp_app.py       # with no Collector running\nTransient error HTTPConnectionPool(host='localhost', port=4318): Max retries exceeded with url: /v1/traces\n  (Caused by NewConnectionError(\"HTTPConnection(host='localhost', port=4318): Failed to establish a new connection:\n  [Errno 61] Connection refused\")) encountered while exporting spans batch, retrying in 1.73s.\nTransient error ... retrying in 3.43s.\nFailed to export spans batch due to timeout, max retries or shutdown.",
          "caption": "Real output, trimmed and wrapped. This is the symptom of a missing or wrong-port Collector: the application keeps working, the export logs warnings on a background thread, and the spans are dropped. Errno 61 is macOS; Linux prints Errno 111."
        },
        {
          "type": "callout",
          "tone": "practice",
          "title": "In practice: the app must not depend on the telemetry path",
          "text": "The behaviour above is deliberate in the OTel SDK design: export is asynchronous and bounded, and a failure drops data instead of blocking requests. The operational consequence is that nobody notices lost telemetry unless they watch for it. Alert on the Collector's own exporter failure metrics (Collector internal telemetry is exposed on port 8888 by default in current builds; verify in your version) and on span volume suddenly falling to zero."
        }
      ]
    },
    {
      "id": "red-use-dashboards",
      "title": "RED, USE, the four golden signals and dashboards",
      "blocks": [
        {
          "type": "p",
          "text": "Faced with hundreds of metrics, you need a short checklist of what to look at first. Three well-known ones cover almost everything."
        },
        {
          "type": "table",
          "caption": "Which signals for which thing",
          "head": [
            "Method",
            "Applies to",
            "Measures",
            "Source"
          ],
          "rows": [
            [
              "Four golden signals",
              "Any user-facing system",
              "Latency, traffic, errors, saturation",
              "Google SRE book, monitoring chapter"
            ],
            [
              "RED",
              "Request-driven services",
              "Rate, Errors, Duration",
              "Tom Wilkie"
            ],
            [
              "USE",
              "Resources (CPU, disk, NIC, pool)",
              "Utilisation, Saturation, Errors",
              "Brendan Gregg"
            ]
          ]
        },
        {
          "type": "p",
          "text": "Use **RED** for every service you own and **USE** for every resource it depends on. A slow checkout is either a RED symptom on the service (duration up, errors up) or a USE cause on a resource (a connection pool at 100% utilisation with a queue of waiters, which is saturation). The golden signals are RED plus saturation: how full the thing is, which predicts trouble before the errors start."
        },
        {
          "type": "p",
          "text": "Each RED signal is one PromQL query on the instrumentation from the earlier sections. With the Lab 1 metric names:"
        },
        {
          "type": "code",
          "lang": "text",
          "source": "# Rate\nsum by (route) (rate(http_requests_total[5m]))\n\n# Errors (ratio, not count: a count rises with traffic)\nsum by (route) (rate(http_requests_total{status=~\"5..\"}[5m]))\n  / sum by (route) (rate(http_requests_total[5m]))\n\n# Duration (p50 and p95 in one panel)\nhistogram_quantile(0.95, sum by (le, route) (rate(http_request_duration_seconds_bucket[5m])))\nhistogram_quantile(0.50, sum by (le, route) (rate(http_request_duration_seconds_bucket[5m])))\n\n# Saturation of a worker pool (a gauge you export yourself)\nmax_over_time(http_in_flight_requests[5m]) / on() worker_pool_size",
          "caption": "Five panels make a complete RED+S row. Use ratios for errors, quantiles from summed buckets for duration, and a ceiling-relative gauge for saturation. Not run against a server in this guide."
        },
        {
          "type": "p",
          "text": "**Dashboards for the 3 a.m. on-call** should be read top to bottom as a decision tree, not as a wall of charts. Row one: is the user experience degraded (SLI and burn rate, one number each, green or red). Row two: RED for the service, per route. Row three: dependencies, with RED for each downstream call and USE for each resource. Row four: deploys and config changes as annotations so you can see whether the graph bends where a release landed. If your on-call cannot tell within 30 seconds whether to look left or right, the dashboard is a museum, not a tool."
        },
        {
          "type": "list",
          "items": [
            "Put the same time range and the same y-axis units across panels, so lines can be compared by eye.",
            "Show thresholds on the chart (the SLO line, the capacity ceiling).",
            "Link each panel to the query's runbook step or to the trace search for the same route.",
            "Make dashboards in code (Grafana JSON or Terraform) so they are reviewed and versioned; a dashboard that only exists in a UI decays."
          ]
        },
        {
          "type": "callout",
          "tone": "practice",
          "title": "In practice: Google and the golden signals",
          "text": "The Google SRE book's monitoring chapter names the four golden signals and argues for alerting on symptoms users feel rather than on causes. The practical reading is that a page should say 'checkout error rate is 3%', and the cause hunt (CPU, pool, dependency) happens on the dashboard after the page, not in the alert rule."
        }
      ]
    },
    {
      "id": "slo-error-budget",
      "title": "SLIs, SLOs and error budgets",
      "blocks": [
        {
          "type": "p",
          "text": "An **SLI** is a ratio: good events divided by valid events, measured at a point close to the user. For a request-driven service, good usually means a non-5xx response served under a latency threshold. An **SLO** is the target for that ratio over a rolling window: 99.9% of requests good over 30 days. The **error budget** is the difference between perfect and the target, expressed as allowed bad events: 0.1% of requests at 99.9%."
        },
        {
          "type": "p",
          "text": "The budget turns reliability from an argument into arithmetic. At 99.9% over 30 days, if the service were hard down, you could afford 30 x 24 x 60 x 0.001 = 43.2 minutes. Spend it on risk: releases, migrations, experiments. When the budget is nearly gone, the team slows feature work and fixes reliability; when plenty is left, ship faster. The policy matters more than the number, so write it down before you need it."
        },
        {
          "type": "table",
          "caption": "What an SLO target costs per 30 days",
          "head": [
            "SLO",
            "Error budget",
            "Full-outage minutes per 30 days"
          ],
          "rows": [
            [
              "99%",
              "1%",
              "432"
            ],
            [
              "99.9%",
              "0.1%",
              "43.2"
            ],
            [
              "99.95%",
              "0.05%",
              "21.6"
            ],
            [
              "99.99%",
              "0.01%",
              "4.32"
            ]
          ]
        },
        {
          "type": "p",
          "text": "Check one row: 30 days is 43,200 minutes; 0.01% of that is 4.32. Each extra nine divides your budget by ten, and the cost to deliver it grows much faster than that, since humans can no longer respond inside the budget at four nines and everything must self-heal. Pick the SLO from user need and from what the dependencies below you can support: a service cannot be more available than its hard dependencies in series."
        },
        {
          "type": "p",
          "text": "**Choosing the SLI.** Measure at the load balancer or the edge, not inside the app (an app that crashes reports nothing). Exclude health checks and traffic you do not care about. Build a latency SLI from a histogram bucket edge, not an interpolated quantile: the ratio of requests under 300ms is `rate(bucket{le=\"0.3\"}) / rate(count)`, exact because it is two counters. Keep the SLO few: one availability SLI and one latency SLI per user-facing journey is plenty."
        },
        {
          "type": "code",
          "lang": "text",
          "source": "# availability SLI over 30 days\nsum(rate(http_requests_total{route=\"/checkout\",status!~\"5..\"}[30d]))\n  / sum(rate(http_requests_total{route=\"/checkout\"}[30d]))\n\n# latency SLI: share of requests faster than 300 ms\nsum(rate(http_request_duration_seconds_bucket{route=\"/checkout\",le=\"0.3\"}[30d]))\n  / sum(rate(http_request_duration_seconds_count{route=\"/checkout\"}[30d]))",
          "caption": "Both SLIs are ratios of counters. Bucket edge 0.3 must exist in the instrumentation. A 30-day range query is slow on raw data, which is why production systems evaluate shorter windows in recording rules and combine them. Not run against a server in this guide."
        },
        {
          "type": "callout",
          "tone": "example",
          "title": "Worked example: how much budget did the incident burn",
          "text": "SLO 99.9% over 30 days, traffic roughly constant at 100 requests per second. Total requests in the window: 100 x 86,400 x 30 = 259,200,000. Budget: 0.1% = 259,200 bad requests. An incident returns 5xx for 40% of requests for 25 minutes: 100 x 60 x 25 = 150,000 requests in the incident, 40% of them bad = 60,000. That is 60,000 / 259,200 = 23.1% of the month's budget in one incident. Equivalent view: 40% errors for 25 minutes is 10 full-outage minutes, and 10 / 43.2 = 23.1%. Both routes agree, which is how you check the arithmetic."
        }
      ]
    },
    {
      "id": "burn-rate",
      "title": "Burn rate and multi-window alerting",
      "blocks": [
        {
          "type": "p",
          "text": "A static alert like 'error ratio above 1% for 5 minutes' is both noisy and blind. It pages for a harmless blip, and it misses a slow leak at 0.5% that eats the budget in a week. **Burn rate** fixes this by measuring how fast you consume budget relative to the SLO. Burn rate 1 means you would use exactly the whole budget by the end of the window; burn rate 10 means the budget is gone in a tenth of the window."
        },
        {
          "type": "p",
          "text": "Definition: burn rate = observed error ratio / allowed error ratio (1 minus the SLO). With a 99.9% SLO the allowed ratio is 0.001, so an observed 1.44% error ratio is a burn rate of 0.0144 / 0.001 = 14.4. The fraction of budget consumed over an alert window is burn rate x window / SLO period. At burn 14.4 for one hour of a 720-hour month: 14.4 x 1 / 720 = 2%. The Google SRE Workbook chapter 'Alerting on SLOs' recommends these starting points for a 99.9% SLO."
        },
        {
          "type": "table",
          "caption": "SRE Workbook, Table 5-8 (99.9% SLO)",
          "head": [
            "Severity",
            "Long window",
            "Short window",
            "Burn rate",
            "Budget consumed"
          ],
          "rows": [
            [
              "Page",
              "1 hour",
              "5 minutes",
              "14.4",
              "2%"
            ],
            [
              "Page",
              "6 hours",
              "30 minutes",
              "6",
              "5%"
            ],
            [
              "Ticket",
              "3 days",
              "6 hours",
              "1",
              "10%"
            ]
          ]
        },
        {
          "type": "p",
          "text": "The alert requires **both** windows over the threshold. The long window gives significance: enough budget has genuinely burned to matter. The short window (one twelfth of the long one) gives fast reset: after the problem is fixed, the 1-hour average stays high for up to an hour, and without the short window the page would keep firing long after recovery. Replay it."
        },
        {
          "type": "code",
          "lang": "python",
          "source": "SLO = 0.999\nPERIOD_H = 30 * 24\nbudget = 1 - SLO\nprint(f\"error budget = {budget:.4f} of requests = {PERIOD_H*60*budget:.1f} minutes of full outage per 30 days\")\n\ndef burn_rate(error_ratio):\n    return error_ratio / budget\n\nfor name, long_h, br in [(\"page fast\", 1, 14.4), (\"page slow\", 6, 6), (\"ticket\", 72, 1)]:\n    consumed = br * long_h / PERIOD_H\n    print(f\"{name:9s} burn {br:>4} over {long_h:>2}h -> {consumed:.1%} of budget, \"\n          f\"error ratio threshold {br*budget:.4%}, budget gone in {PERIOD_H/br/24:.1f} days\")\n\n# Replay: 360 one-minute error ratios. Healthy 0.05%, then 2% errors from minute 120 to 200\nratios = [0.0005]*120 + [0.02]*80 + [0.0005]*160   # 360 one-minute samples\ndef window_avg(i, minutes):\n    w = ratios[max(0, i-minutes+1): i+1]\n    return sum(w)/len(w)\nfirst_single = first_multi = None\nfor i in range(len(ratios)):\n    long_burn, short_burn = burn_rate(window_avg(i, 60)), burn_rate(window_avg(i, 5))\n    if first_single is None and long_burn >= 14.4: first_single = i\n    if first_multi is None and long_burn >= 14.4 and short_burn >= 14.4: first_multi = i\n    if i > 200 and long_burn >= 14.4 and short_burn < 14.4 and not getattr(burn_rate, \"shown\", False):\n        burn_rate.shown = True\n        print(f\"minute {i}: 1h burn {long_burn:.1f} still >= 14.4 but 5m burn {short_burn:.1f}: multi-window alert has reset\")\nprint(f\"outage starts minute 120; multi-window fires at minute {first_multi}\")\nlast_long = max((i for i in range(len(ratios)) if burn_rate(window_avg(i,60)) >= 14.4), default=None)\nlast_multi = max((i for i in range(len(ratios)) if burn_rate(window_avg(i,60)) >= 14.4 and burn_rate(window_avg(i,5)) >= 14.4), default=None)\nprint(f\"long window alone stays firing until minute {last_long}; multi-window stops at minute {last_multi}\")",
          "caption": "The replay uses one-minute error ratios: 0.05% when healthy, 2% for 80 minutes starting at minute 120. window_avg is the mean error ratio over the last N minutes. The loop records when each alert condition first becomes true and when it stops."
        },
        {
          "type": "code",
          "lang": "text",
          "source": "error budget = 0.0010 of requests = 43.2 minutes of full outage per 30 days\npage fast burn 14.4 over  1h -> 2.0% of budget, error ratio threshold 1.4400%, budget gone in 2.1 days\npage slow burn    6 over  6h -> 5.0% of budget, error ratio threshold 0.6000%, budget gone in 5.0 days\nticket    burn    1 over 72h -> 10.0% of budget, error ratio threshold 0.1000%, budget gone in 30.0 days\nminute 201: 1h burn 19.3 still >= 14.4 but 5m burn 12.2: multi-window alert has reset\noutage starts minute 120; multi-window fires at minute 162\nlong window alone stays firing until minute 216; multi-window stops at minute 200",
          "caption": "Real output. Top block: budget and per-row thresholds (6 x 0.001 = 0.6%, 14.4 x 0.001 = 1.44%). Bottom: the multi-window alert fires at minute 162, 42 minutes after the outage began, and stops at minute 200 when the outage ends. The long window alone would keep firing until minute 216, 16 minutes after recovery."
        },
        {
          "type": "p",
          "text": "Why 42 minutes and not instantly: a 2% error ratio is burn rate 20, and the 1-hour average only reaches 14.4 once enough bad minutes have entered the window: (0.0005 x 18 + 0.02 x 43) / 60 is about 1.45%, which crosses 1.44% at around 43 minutes into the incident. That is the trade: you accept detection delay proportional to how mild the problem is, in exchange for pages that always mean real budget loss. A 100% outage (burn rate 1000) would cross the 1-hour threshold in about a minute. Faster detection for catastrophic failure comes for free from the arithmetic."
        },
        {
          "type": "code",
          "lang": "yaml",
          "source": "groups:\n  - name: slo-checkout\n    rules:\n      - record: job:http_errors:ratio_rate5m\n        expr: sum(rate(http_requests_total{status=~\"5..\"}[5m])) / sum(rate(http_requests_total[5m]))\n      - record: job:http_errors:ratio_rate1h\n        expr: sum(rate(http_requests_total{status=~\"5..\"}[1h])) / sum(rate(http_requests_total[1h]))\n      - alert: CheckoutErrorBudgetBurnFast\n        expr: job:http_errors:ratio_rate1h > (14.4 * 0.001) and job:http_errors:ratio_rate5m > (14.4 * 0.001)\n        labels: {severity: page}\n        annotations:\n          summary: \"Checkout burning error budget at more than 14.4x\"\n          runbook: \"https://runbooks.example.com/checkout-errors\"",
          "caption": "The Prometheus rule file for the fast-burn page. Recording rules precompute the two windows so the alert expression is cheap. 14.4 * 0.001 = 0.0144. Syntax is checked with promtool in Lab 2."
        },
        {
          "type": "callout",
          "tone": "warning",
          "title": "Low traffic breaks ratio alerts",
          "text": "At 1 request per minute, a single failure is a 100% error ratio and a burn rate of 1000 for that window. Low-traffic services need either a minimum-request guard in the alert (and sum(rate(...)) > some floor) or synthetic probe traffic so the ratio has a denominator. The Workbook discusses these options for low-traffic services."
        }
      ]
    },
    {
      "id": "alerting-meta",
      "title": "Alerting philosophy, fatigue, and alerts that cannot fire",
      "blocks": [
        {
          "type": "p",
          "text": "An alert is a request to interrupt a human. Treat each one as a cost. A good page is **urgent** (waiting makes it worse), **actionable** (there is something to do now), **symptom-based** (users or the budget are affected) and **has a runbook link**. Everything else is a ticket, a dashboard panel, or deleted. The usual path to alert fatigue is the opposite: an alert per metric that once misbehaved, thresholds from guesses, and nobody owning the pruning."
        },
        {
          "type": "list",
          "items": [
            "**Page on symptoms, ticket on causes.** High CPU alone is a ticket or a panel; error-budget burn is a page.",
            "**Use `for:` and windows** to absorb blips, but remember `for:` only delays; it does not make an alert smarter.",
            "**Group and route in Alertmanager.** `group_by` collapses fifty instances of one problem into one notification; `inhibit_rules` silence the downstream alerts when an upstream one fires; routes send pages and tickets to different receivers.",
            "**Review the alert log monthly.** For each page, answer: did a human need to act. Alerts with a low action rate get tuned or removed. This single habit does more than any tool."
          ]
        },
        {
          "type": "p",
          "text": "**Alerts that cannot fire** are the quiet failure. Consider `rate(errors_total[5m]) > 0.05`. If the application is down and exports nothing, the series is absent, the expression returns empty, and the alert stays green during a total outage. Three defences."
        },
        {
          "type": "list",
          "ordered": true,
          "items": [
            "Alert on `up == 0` for every scrape job: Prometheus writes `up` as 1 or 0 for each target on each scrape. If a target vanishes from service discovery, `up` for it disappears too, so also use `absent(up{job=\"shop-api\"})`.",
            "Use `absent()` or `absent_over_time()` for metrics that must always exist, and alert on ratios against traffic (an SLI built on request counts) so a silent drop in traffic is itself an alert.",
            "Add a dead man's switch: an alert that always fires (`expr: vector(1)`) and is sent to an external service that pages you if the heartbeat stops. The kube-prometheus project ships such an alert and calls it Watchdog. It proves the whole chain rule evaluation, Alertmanager, the notification path and the network is alive."
          ]
        },
        {
          "type": "code",
          "lang": "yaml",
          "source": "groups:\n  - name: meta\n    rules:\n      - alert: TargetDown\n        expr: up{job=\"shop-api\"} == 0\n        for: 2m\n        labels: {severity: page}\n      - alert: TargetMissing\n        expr: absent(up{job=\"shop-api\"})\n        for: 5m\n        labels: {severity: page}\n      - alert: Watchdog\n        expr: vector(1)\n        labels: {severity: none}\n        annotations:\n          summary: \"Always firing. If the external heartbeat stops, the alerting pipeline is broken.\"",
          "caption": "Three alerts for three failure modes: the target is reachable but unhealthy (up == 0), the target is gone from discovery entirely (absent), and the pipeline itself is dead (Watchdog sent to an external heartbeat monitor). Not run against a server in this guide."
        },
        {
          "type": "code",
          "lang": "yaml",
          "source": "route:\n  receiver: ticket-queue\n  group_by: [alertname, cluster]   # fifty pods failing the same way become one notification\n  group_wait: 30s                  # wait to collect related alerts before the first send\n  group_interval: 5m\n  repeat_interval: 4h\n  routes:\n    - matchers: [severity=\"page\"]\n      receiver: oncall-pager\n    - matchers: [alertname=\"Watchdog\"]\n      receiver: heartbeat\ninhibit_rules:\n  - source_matchers: [alertname=\"TargetDown\"]\n    target_matchers: [alertname=\"CheckoutErrorsHigh\"]   # a dead target explains the error alert\n    equal: [cluster]\nreceivers:\n  - name: oncall-pager\n    webhook_configs: [{url: \"http://pager.example.internal/hook\"}]\n  - name: ticket-queue\n    webhook_configs: [{url: \"http://tickets.example.internal/hook\"}]\n  - name: heartbeat\n    webhook_configs: [{url: \"http://heartbeat.example.internal/ping\"}]",
          "caption": "An Alertmanager configuration: grouping, severity routing, inhibition and a heartbeat route for the Watchdog. Receiver URLs are placeholders. Not run in this guide; validate with amtool check-config."
        },
        {
          "type": "callout",
          "tone": "example",
          "title": "Worked example: the alert that stayed green through an outage",
          "text": "A service's alert is `sum(rate(http_requests_total{status=~\"5..\"}[5m])) / sum(rate(http_requests_total[5m])) > 0.02`. A bad deploy crashes every pod. The pods emit no samples. Both sums are empty, division of empty by empty is empty, and nothing fires. Users see 100% failure; the dashboard shows a flat gap. Fix: add `absent(up{job=\"shop-api\"})` or `sum(up{job=\"shop-api\"}) == 0`, and alert on a traffic floor measured at the load balancer so that a request rate of zero is itself abnormal."
        },
        {
          "type": "callout",
          "tone": "practice",
          "title": "In practice: monitor the monitor from outside",
          "text": "Prometheus cannot alert that Prometheus is down. Production setups run a second system (another Prometheus, a hosted heartbeat, a cloud-provider alarm) whose only job is to notice the heartbeat from the first one stopping. The same applies to the Collector: alert on its own exported-spans and refused-spans metrics rather than assuming the pipeline delivers."
        }
      ]
    },
    {
      "id": "prometheus-scale",
      "title": "Prometheus HA, retention and long-term storage",
      "blocks": [
        {
          "type": "p",
          "text": "A single Prometheus server stores data on local disk in a time-series database. It is simple and fast, and it is deliberately not clustered. Local storage means a node loss loses the data on it, and one server has a ceiling on series count and query load. Know the three operational knobs."
        },
        {
          "type": "list",
          "items": [
            "**Retention.** `--storage.tsdb.retention.time` (default 15 days) and `--storage.tsdb.retention.size` bound the disk used. Whichever limit hits first deletes the oldest blocks. Size-based retention is disabled by default, so set it below the volume capacity so that retention, not a full disk, is what ends your data.",
            "**High availability** is, in common practice, two identical Prometheus replicas scraping the same targets with the same rules; the storage documentation says Prometheus local storage is not clustered or replicated and does not provide HA itself. Each has its own data, so graphs can differ slightly. Both send alerts to a clustered Alertmanager, which deduplicates them. Give each replica an external label (`replica: a`) so downstream systems can tell them apart.",
            "**Long-term storage and global view.** For months or years of data, or for querying across many Prometheus servers, send samples out with `remote_write` to a system built for it (Thanos, Grafana Mimir, VictoriaMetrics, Cortex, or a managed service), or put a Thanos sidecar next to each server. The local Prometheus stays the short-term, fast store."
          ]
        },
        {
          "type": "code",
          "lang": "yaml",
          "source": "global:\n  scrape_interval: 15s\n  evaluation_interval: 15s\n  external_labels:\n    cluster: dev\n    replica: a              # change to b on the second replica; dedup keys on this label\nrule_files:\n  - /etc/prometheus/rules/*.yml\nalerting:\n  alertmanagers:\n    - static_configs:\n        - targets: [\"alertmanager:9093\"]\nremote_write:\n  - url: http://mimir:9009/api/v1/push   # long-term store; local disk keeps only recent data",
          "caption": "A replica configuration. The external_labels tell the downstream store which replica a series came from. Not run in this guide; Lab 4 runs a single-node version."
        },
        {
          "type": "table",
          "caption": "Capacity thinking",
          "head": [
            "Question",
            "How to answer it"
          ],
          "rows": [
            [
              "How many series do I have",
              "prometheus_tsdb_head_series and the cardinality section"
            ],
            [
              "Is a scrape too heavy",
              "scrape_duration_seconds and scrape_samples_scraped per target"
            ],
            [
              "How much disk",
              "ingestion rate (samples per second) x bytes per sample x retention seconds; measure rate(prometheus_tsdb_head_samples_appended_total[5m]) and the actual bytes per sample from your blocks rather than trusting a rule of thumb"
            ],
            [
              "Are queries slow",
              "Precompute with recording rules; shorten ranges; reduce high-cardinality aggregations"
            ]
          ]
        },
        {
          "type": "p",
          "text": "A sensible progression: start with one Prometheus, 15 days of retention, alerting through Alertmanager. Add the second replica when an outage of monitoring itself is no longer acceptable. Add remote storage when somebody needs data older than the retention window or across clusters. Do not begin with a global architecture; migrations from a simple setup are cheap and the failure modes are easier to learn on one box."
        },
        {
          "type": "callout",
          "tone": "example",
          "title": "Worked example: disk for 15 days",
          "text": "Suppose 200,000 active series, scraped every 15 seconds. Samples per second = 200,000 / 15 = 13,333. Over 15 days (1,296,000 seconds) that is 13,333 x 1,296,000 = about 17.3 billion samples. The Prometheus storage documentation gives the formula needed_disk_space = retention_time_seconds x ingested_samples_per_second x bytes_per_sample and says samples average only 1 to 2 bytes. At the pessimistic 2 bytes that is about 35 GB (17.3 billion x 2), at 1 byte about 17 GB; measure your own bytes per sample before trusting either. Add the write-ahead log and headroom for compaction. The point is the shape: disk grows linearly with series count and retention, and inversely with scrape interval, which is why halving the scrape interval doubles the bill."
        }
      ]
    },
    {
      "id": "lab-1-instrument-and-measure",
      "title": "Lab 1: Instrument a service and compute its p95 from buckets",
      "blocks": [
        {
          "type": "callout",
          "tone": "practice",
          "title": "Lab 1: 20 minutes",
          "text": "Prerequisites: the virtualenv from section 1 (prometheus-client). No Docker needed. Status: run end to end on macOS arm64 with Python 3.12.2; sample counts and latencies vary per run."
        },
        {
          "type": "p",
          "text": "Goal: serve real metrics from a process, scrape them twice, and compute the p95 of just the last few seconds using the same interpolation Prometheus uses. Then inject latency with an environment variable and watch the quantile move. You will observe a p95 near 0.24s before the fault and about 0.55s after it."
        },
        {
          "type": "list",
          "ordered": true,
          "items": [
            "Create the files below in ~/obs-guide: app.py (the load generator and metrics endpoint), hq.py (from the PromQL section) and scrape_p95.py.",
            "Start the service in one terminal: `.venv/bin/python app.py`. It listens on port 8000 and increments a counter and a histogram every 10 ms.",
            "In a second terminal run `curl -s localhost:8000/metrics | head -40` and find the bucket lines. Run it twice a few seconds apart and confirm every counter only grows.",
            "Run `.venv/bin/python scrape_p95.py 5`. It scrapes, waits five seconds, scrapes again, subtracts the two cumulative bucket sets (this is what rate() does in effect) and computes p95 from the difference.",
            "Stop the service, restart it as `FAULT_SECONDS=0.3 .venv/bin/python app.py` (every request now takes 300 ms longer) and run the scraper again."
          ]
        },
        {
          "type": "code",
          "lang": "python",
          "source": "import os, random, time\nfrom prometheus_client import Counter, Histogram, start_http_server\n\nREQS = Counter(\"http_requests\", \"Requests\", [\"route\", \"status\"])\nLAT = Histogram(\"http_request_duration_seconds\", \"Latency\", [\"route\"],\n                buckets=(0.05, 0.1, 0.25, 0.5, 1.0))\nERROR_RATE = float(os.environ.get(\"ERROR_RATE\", \"0.02\"))\nFAULT_SECONDS = float(os.environ.get(\"FAULT_SECONDS\", \"0\"))\n\nif __name__ == \"__main__\":\n    start_http_server(8000)\n    while True:\n        secs = random.lognormvariate(-2.5, 0.6) + FAULT_SECONDS\n        status = \"500\" if random.random() < ERROR_RATE else \"200\"\n        REQS.labels(\"/checkout\", status).inc()\n        LAT.labels(\"/checkout\").observe(secs)\n        time.sleep(0.01)",
          "caption": "ERROR_RATE and FAULT_SECONDS are read from the environment so the same file serves the healthy baseline, the error-burn lab and the latency fault. Latency is lognormal around 80 ms, a realistic skewed shape."
        },
        {
          "type": "code",
          "lang": "python",
          "source": "import re, sys, time, urllib.request\nfrom hq import histogram_quantile\n\ndef buckets():\n    text = urllib.request.urlopen(\"http://localhost:8000/metrics\").read().decode()\n    out = []\n    for m in re.finditer(r'http_request_duration_seconds_bucket\\{le=\"([^\"]+)\",route=\"/checkout\"\\} (\\S+)', text):\n        out.append((float(m.group(1)), float(m.group(2))))\n    return out\n\nbefore = buckets(); time.sleep(float(sys.argv[1]) if len(sys.argv) > 1 else 5); after = buckets()\ndelta = [(le, a - b) for (le, a), (_, b) in zip(after, before)]\nprint(\"requests in window:\", int(delta[-1][1]))\nprint(\"p95 over window: %.3fs\" % histogram_quantile(0.95, delta))",
          "caption": "Subtracting two scrapes turns cumulative buckets into the distribution of the window. This is the step people forget when they try to compute a quantile from lifetime counters: the answer would be dominated by history."
        },
        {
          "type": "code",
          "lang": "text",
          "source": "$ .venv/bin/python scrape_p95.py 5\nrequests in window: 394\np95 over window: 0.244s\n$ FAULT_SECONDS=0.3 .venv/bin/python app.py &     # restarted with the fault\n$ .venv/bin/python scrape_p95.py 5\nrequests in window: 396\np95 over window: 0.550s",
          "caption": "Real output from one run. About 80 requests per second times 5 seconds is roughly 400, as expected from the 10 ms sleep plus work. The fault adds 0.3s to every request, so p95 moves from 0.244s to 0.550s. Exact values differ per run because the latencies are random."
        },
        {
          "type": "p",
          "text": "Read the fault result critically: the true p95 after the fault is about 0.3 + 0.22 = 0.52s. The estimate is 0.55s because the answer lies in the (0.5, 1.0] bucket, where interpolation assumes observations are evenly spread across a half-second-wide bucket. A wide bucket gives a coarse answer. That is the lesson behind choosing edges at your thresholds."
        },
        {
          "type": "callout",
          "tone": "note",
          "title": "Break it on purpose: a bucket layout that hides the problem",
          "text": "Edit app.py so the buckets tuple stops at 0.25: `buckets=(0.05, 0.1, 0.25)`. Restart with FAULT_SECONDS=0.3 and rerun scrape_p95.py. You should see 'p95 over window: 0.250s', which is real output from this exact change. Symptom: the p95 pins to exactly the top finite bound, and no amount of extra latency moves it. Cause: every observation above 0.25s lands in the +Inf bucket, and the quantile function can only return the highest finite bound. Fix: add buckets that extend past the worst latency you care about (here 0.5 and 1.0, then 2.5 and 5 for a timeout-bound service). Prevention: alert on the share of requests in the +Inf bucket, `1 - bucket{le=\"0.25\"}/count`, or review bucket edges against the SLO threshold at code review."
        },
        {
          "type": "p",
          "text": "Cleanup: stop the service (`kill %1` or Ctrl-C). Nothing else was created outside ~/obs-guide."
        }
      ]
    },
    {
      "id": "lab-2-burn-rate",
      "title": "Lab 2: Burn-rate arithmetic and when each alert fires",
      "blocks": [
        {
          "type": "callout",
          "tone": "practice",
          "title": "Lab 2: 25 minutes",
          "text": "Prerequisites: Python only. Status: burn.py and burn_table.py were run end to end. The Prometheus rule-file check at the end needs Docker and was not run."
        },
        {
          "type": "p",
          "text": "Goal: derive the thresholds in the SRE Workbook table yourself, replay an outage against the multi-window rule, and then tabulate how long different error ratios take to page. You will observe that mild problems take hours to alert and total outages take minutes, and that the short window stops the page soon after recovery."
        },
        {
          "type": "list",
          "ordered": true,
          "items": [
            "Save burn.py (shown in the burn-rate section) and run `.venv/bin/python burn.py`. Confirm the 43.2-minute budget and the three thresholds: 1.44%, 0.6% and 0.1%.",
            "Compute by hand the budget consumed by the slow-page row: burn 6 for 6 hours in a 720-hour month is 6 x 6 / 720 = 5%. Check it matches the script's 5.0%.",
            "Edit the `ratios` line in burn.py: change the 2% to 1% (`[0.01]*80`). Predict whether the fast page fires (1% is burn rate 10, below 14.4) and rerun to check. The line about the multi-window alert should report minute None.",
            "Save burn_table.py below and run it. It answers the question 'if the error ratio jumps to X and stays there, how long until each alert pages'.",
            "Pick one cell and verify it by hand. For 2% against the 1h row: threshold 14.4 x 0.001 = 1.44%; 1h x 1.44% / 2% = 0.72h = 43 minutes."
          ]
        },
        {
          "type": "code",
          "lang": "yaml",
          "source": "rule_files: [slo-rules.yml]\nevaluation_interval: 1m\ntests:\n  - interval: 1m\n    input_series:\n      - series: 'http_requests_total{status=\"500\"}'\n        values: '0+2x120'          # 2 failures per minute\n      - series: 'http_requests_total{status=\"200\"}'\n        values: '0+98x120'         # 98 successes per minute: a steady 2% error ratio\n    alert_rule_test:\n      - eval_time: 70m\n        alertname: CheckoutErrorBudgetBurnFast\n        exp_alerts:\n          - exp_labels: {severity: page}\n            exp_annotations:\n              summary: \"Checkout burning error budget at more than 14.4x\"\n              runbook: \"https://runbooks.example.com/checkout-errors\"",
          "caption": "slo-test.yml: a unit test for the fast-burn rule. 2 of every 100 requests fail, a 2% ratio, above 1.44%, so the alert must fire by minute 70. Run with promtool test rules slo-test.yml (Docker form below). Not run; a wrong threshold in the rule makes the test fail, which is the point."
        },
        {
          "type": "code",
          "lang": "python",
          "source": "SLO_BUDGET = 0.001\nROWS = [(\"page  1h/5m \", 1.0, 14.4), (\"page  6h/30m\", 6.0, 6.0), (\"ticket 3d/6h\", 72.0, 1.0)]\n\ndef hours_to_fire(error_ratio, window_h, burn):\n    \"\"\"Constant error ratio from a clean start: time until the long-window average reaches the threshold.\"\"\"\n    threshold = burn * SLO_BUDGET\n    if error_ratio < threshold:\n        return None\n    return threshold * window_h / error_ratio\n\nprint(f\"{'error ratio':>12} | \" + \" | \".join(f\"{name:>12}\" for name, _, _ in ROWS))\nfor ratio in (0.0005, 0.002, 0.008, 0.02, 0.10, 1.0):\n    cells = []\n    for _, window_h, burn in ROWS:\n        t = hours_to_fire(ratio, window_h, burn)\n        cells.append(\"never\" if t is None else f\"{t * 60:.0f} min\")\n    print(f\"{ratio:>12.2%} | \" + \" | \".join(f\"{c:>12}\" for c in cells))",
          "caption": "The formula in hours_to_fire: the long-window average from a clean start grows linearly as ratio x t / window, so it reaches the threshold at t = threshold x window / ratio. It ignores the short window, which only matters on the way down."
        },
        {
          "type": "code",
          "lang": "text",
          "source": " error ratio | page  1h/5m  | page  6h/30m | ticket 3d/6h\n       0.05% |        never |        never |        never\n       0.20% |        never |        never |     2160 min\n       0.80% |        never |      270 min |      540 min\n       2.00% |       43 min |      108 min |      216 min\n      10.00% |        9 min |       22 min |       43 min\n     100.00% |        1 min |        2 min |        4 min",
          "caption": "Real output. Read it as a policy. A 0.8% error ratio (burn 8) never trips the fast page but pages through the 6-hour rule after 270 minutes. A 0.2% ratio only ever produces a ticket, after 36 hours (2,160 minutes). A total outage pages in one minute."
        },
        {
          "type": "callout",
          "tone": "note",
          "title": "Find the fault: a threshold that can never fire",
          "text": "A teammate sets the fast page to `ratio_rate1h > 14.4` without multiplying by the 0.001 budget. The expression compares an error ratio (at most 1.0) with 14.4, so it can never be true. Symptom: no page during a real incident, even though the dashboard shows 5% errors. Find the fault by reading units: burn rate is a ratio of ratios, and the rule must compare the error ratio against burn x budget (14.4 x 0.001 = 0.0144), or divide the ratio by the budget first. Prevention: write a rule unit test with promtool (`promtool test rules`) that feeds a synthetic 2% error series and asserts the alert fires."
        },
        {
          "type": "code",
          "lang": "bash",
          "source": "# optional, needs Docker: save the rules block from the burn-rate section as slo-rules.yml first\ndocker run --rm -v \"$PWD/slo-rules.yml:/rules.yml:ro\" --entrypoint promtool prom/prometheus:v3.17.0 check rules /rules.yml\n\n# and run the unit test (slo-test.yml sits next to slo-rules.yml)\ndocker run --rm -v \"$PWD:/t:ro\" -w /t --entrypoint promtool prom/prometheus:v3.17.0 test rules slo-test.yml",
          "caption": "promtool ships in the Prometheus image. You should see something like: Checking /rules.yml followed by SUCCESS with the number of rules found. Not run."
        },
        {
          "type": "p",
          "text": "Cleanup: nothing to remove; the scripts only print."
        }
      ]
    },
    {
      "id": "lab-3-latency-drill",
      "title": "Lab 3: Latency injection drill with traces",
      "blocks": [
        {
          "type": "callout",
          "tone": "practice",
          "title": "Lab 3: 20 minutes",
          "text": "Prerequisites: the virtualenv with opentelemetry-sdk. No Docker. Status: drill.py and drill_broken.py were run end to end; timings are machine-dependent."
        },
        {
          "type": "p",
          "text": "Goal: reproduce the on-call story in miniature. A metric says checkout is slow; the trace says which span is slow. You will inject 400 ms into a database span, compare the span tree before and after, and then break context propagation to see what a broken trace looks like."
        },
        {
          "type": "list",
          "ordered": true,
          "items": [
            "Save drill.py below. It builds a four-level span tree for one checkout request and prints it as an indented waterfall with a bar per 10 ms.",
            "Run the healthy case: `FAULT_MS=0 .venv/bin/python drill.py`. Note the baseline durations.",
            "Run the faulted case: `FAULT_MS=400 .venv/bin/python drill.py`. The root span is slow; look down the tree for the child that accounts for the time.",
            "Subtract: the root's extra time should equal the faulty span's extra time. If it does not, the time went somewhere untraced.",
            "Save drill_broken.py and run it (Break it on purpose, below)."
          ]
        },
        {
          "type": "code",
          "lang": "python",
          "source": "import os, time\nfrom opentelemetry import trace\nfrom opentelemetry.sdk.trace import TracerProvider\nfrom opentelemetry.sdk.trace.export import SimpleSpanProcessor\nfrom opentelemetry.sdk.trace.export.in_memory_span_exporter import InMemorySpanExporter\n\nexporter = InMemorySpanExporter()\nprovider = TracerProvider()\nprovider.add_span_processor(SimpleSpanProcessor(exporter))\ntracer = provider.get_tracer(\"drill\")\nFAULT_MS = int(os.environ.get(\"FAULT_MS\", \"0\"))\n\ndef work(ms):\n    time.sleep(ms / 1000)\n\ndef checkout():\n    with tracer.start_as_current_span(\"POST /checkout\"):\n        with tracer.start_as_current_span(\"orders.validate\"):\n            work(5)\n        with tracer.start_as_current_span(\"inventory.reserve\"):\n            with tracer.start_as_current_span(\"db.query\", attributes={\"db.system\": \"postgresql\"}):\n                work(10 + FAULT_MS)\n        with tracer.start_as_current_span(\"payments.charge\"):\n            work(20)\n\ncheckout()\nspans = {s.context.span_id: s for s in exporter.get_finished_spans()}\ndef depth(s):\n    return 0 if s.parent is None else 1 + depth(spans[s.parent.span_id])\nfor s in sorted(spans.values(), key=lambda s: s.start_time):\n    ms = (s.end_time - s.start_time) / 1e6\n    print(f\"{'  ' * depth(s)}{s.name:<{22 - 2 * depth(s)}} {ms:7.1f} ms {'#' * int(ms / 10)}\")",
          "caption": "FAULT_MS is added only inside the db.query span. depth() walks parent links to indent the output. This is the same reconstruction a tracing backend does from parent_id fields."
        },
        {
          "type": "code",
          "lang": "text",
          "source": "POST /checkout            41.2 ms ####\n  orders.validate          5.8 ms \n  inventory.reserve       11.4 ms #\n    db.query              10.9 ms #\n  payments.charge         23.4 ms ##",
          "caption": "Real output, healthy. The root span (about 50 ms) is the sum of its three children plus small overhead: 7 + 15 + 27 is about 49."
        },
        {
          "type": "code",
          "lang": "text",
          "source": "POST /checkout           441.4 ms ############################################\n  orders.validate          6.3 ms \n  inventory.reserve      412.3 ms #########################################\n    db.query             412.0 ms #########################################\n  payments.charge         22.5 ms ##",
          "caption": "Real output with a 400 ms fault. db.query went from about 15 ms to 420 ms and the root from about 50 to 455. The inventory.reserve span is slow because its child is slow: the leaf span names the culprit, the parent only tells you the branch."
        },
        {
          "type": "p",
          "text": "This is the fault-isolation loop, and it generalises. The latency histogram says the route is slow. A trace of a slow request, picked from an exemplar or a trace search filtered by duration, shows where. Then logs for that span's trace id say why. In a real system the drill adds one step first: confirm the alert fired. Lab 4 gives you the alert side; this lab gives you the trace side."
        },
        {
          "type": "callout",
          "tone": "note",
          "title": "Break it on purpose: drop the context at one hop",
          "text": "drill_broken.py starts inventory.reserve with an empty context, which is what happens when a proxy, a queue consumer or a hand-written HTTP client does not forward the traceparent header."
        },
        {
          "type": "code",
          "lang": "python",
          "source": "import os, time\nfrom opentelemetry.context import Context\nfrom opentelemetry.sdk.trace import TracerProvider\nfrom opentelemetry.sdk.trace.export import SimpleSpanProcessor\nfrom opentelemetry.sdk.trace.export.in_memory_span_exporter import InMemorySpanExporter\n\nexporter = InMemorySpanExporter()\nprovider = TracerProvider()\nprovider.add_span_processor(SimpleSpanProcessor(exporter))\ntracer = provider.get_tracer(\"drill\")\n\ndef checkout():\n    with tracer.start_as_current_span(\"POST /checkout\"):\n        # simulates a hop that drops the traceparent header: the callee starts from an empty context\n        with tracer.start_as_current_span(\"inventory.reserve\", context=Context()):\n            time.sleep(0.4)\n\ncheckout()\nfor s in exporter.get_finished_spans():\n    print(f\"trace={format(s.context.trace_id, '032x')[:8]} {s.name:<18} has_parent={s.parent is not None}\")",
          "caption": "The only difference from the healthy flow is context=Context(), which tells the SDK not to use the current span as parent."
        },
        {
          "type": "code",
          "lang": "text",
          "source": "trace=c7e8f2ee inventory.reserve  has_parent=False\ntrace=e1a3dc94 POST /checkout     has_parent=False",
          "caption": "Real output (ids vary). The two spans have different trace ids and neither has a parent, so a backend shows two unrelated one-span traces. Symptom: the checkout trace looks fast, with no inventory child, while users wait 400 ms. Cause: propagation lost at that hop. Fix: use the instrumentation library for the client or consumer, or inject and extract the headers by hand (propagate.inject and propagate.extract). Prevention: an integration test that asserts every span in a request flow shares one trace id."
        },
        {
          "type": "p",
          "text": "Cleanup: nothing to remove; the scripts write no files and start no background processes."
        }
      ]
    },
    {
      "id": "lab-4-prometheus-collector-docker",
      "title": "Lab 4: Prometheus, an alert and an OTel Collector in Docker",
      "blocks": [
        {
          "type": "callout",
          "tone": "practice",
          "title": "Lab 4: 40 minutes",
          "text": "Prerequisites: Docker with Compose, the virtualenv, and ports 8000, 9090, 4317, 4318 and 8889 free. Status: not run end to end; the YAML files were checked with a YAML parser only, and the container behaviour below is what you should see something like. Pin image versions for anything beyond a laptop; the Collector contrib image below is unpinned."
        },
        {
          "type": "p",
          "text": "Goal: run the real stack. Prometheus scrapes the Lab 1 app on the host, evaluates the alert and recording rules, and a Collector receives spans from the OTLP app. You will see the target go UP, the alert go pending then firing when you raise the error rate, the Watchdog alert firing constantly, and spans printed by the Collector."
        },
        {
          "type": "list",
          "ordered": true,
          "items": [
            "In ~/obs-guide create prometheus.yml, rules.yml, collector.yaml and docker-compose.yml (below).",
            "Start the app healthy: `ERROR_RATE=0.0005 .venv/bin/python app.py &`.",
            "Validate configs before starting with the promtool command shown after the files (it mounts both files at the paths the config expects).",
            "Start the stack: `docker compose up -d`, then open http://localhost:9090/targets. Both jobs should be UP.",
            "Open http://localhost:9090/alerts. Watchdog should be firing; CheckoutErrorsHigh should be inactive. In the graph tab run `job:http_errors:ratio_rate1m`.",
            "Send a span: `.venv/bin/python otlp_app.py`, then `docker compose logs collector | tail -30`. You should see a trace with a GET /cart span in the debug output.",
            "Break it on purpose below, then clean up."
          ]
        },
        {
          "type": "code",
          "lang": "yaml",
          "source": "global:\n  scrape_interval: 5s\n  evaluation_interval: 5s\nrule_files:\n  - /etc/prometheus/rules.yml\nscrape_configs:\n  - job_name: shop-api\n    sample_limit: 5000\n    static_configs:\n      - targets: [\"host.docker.internal:8000\"]\n  - job_name: otel-collector\n    static_configs:\n      - targets: [\"collector:8889\"]",
          "caption": "host.docker.internal lets the container reach the app on the host (Docker Desktop provides it; on Linux the compose file maps it with host-gateway). The 5s interval is for the lab; a 1m rate window needs at least a few samples inside it."
        },
        {
          "type": "code",
          "lang": "yaml",
          "source": "groups:\n  - name: lab\n    rules:\n      - record: job:http_errors:ratio_rate1m\n        expr: sum(rate(http_requests_total{status=~\"5..\"}[1m])) / sum(rate(http_requests_total[1m]))\n      - alert: CheckoutErrorsHigh\n        expr: job:http_errors:ratio_rate1m > (14.4 * 0.001)\n        for: 30s\n        labels: {severity: page}\n        annotations:\n          summary: \"Error ratio above 14.4x the 99.9% budget rate\"\n      - alert: TargetDown\n        expr: up{job=\"shop-api\"} == 0\n        for: 15s\n      - alert: Watchdog\n        expr: vector(1)",
          "caption": "The alert expression uses the fast-burn threshold 14.4 x 0.001 = 0.0144 against a 1-minute window so the lab reacts in about a minute. Production uses the 1h and 5m pair from the burn-rate section."
        },
        {
          "type": "code",
          "lang": "yaml",
          "source": "receivers:\n  otlp:\n    protocols:\n      grpc:\n        endpoint: 0.0.0.0:4317\n      http:\n        endpoint: 0.0.0.0:4318\n\nprocessors:\n  memory_limiter:\n    check_interval: 1s\n    limit_mib: 400\n    spike_limit_mib: 100\n  batch:\n\nexporters:\n  debug:\n    verbosity: detailed\n  prometheus:\n    endpoint: 0.0.0.0:8889\n\nservice:\n  pipelines:\n    traces:\n      receivers: [otlp]\n      processors: [memory_limiter, batch]\n      exporters: [debug]\n    metrics:\n      receivers: [otlp]\n      processors: [memory_limiter, batch]\n      exporters: [prometheus]",
          "caption": "The same file as in the Collector section. Metrics from OTLP would be exposed on 8889, which the otel-collector scrape job reads. Validate it with docker run --rm -v \"$PWD/collector.yaml:/c.yaml:ro\" otel/opentelemetry-collector-contrib:latest validate --config=/c.yaml."
        },
        {
          "type": "code",
          "lang": "yaml",
          "source": "services:\n  prometheus:\n    image: prom/prometheus:v3.17.0\n    volumes:\n      - ./prometheus.yml:/etc/prometheus/prometheus.yml:ro\n      - ./rules.yml:/etc/prometheus/rules.yml:ro\n    ports: [\"9090:9090\"]\n    extra_hosts: [\"host.docker.internal:host-gateway\"]\n  collector:\n    image: otel/opentelemetry-collector-contrib:latest\n    command: [\"--config=/etc/otelcol/config.yaml\"]\n    volumes:\n      - ./collector.yaml:/etc/otelcol/config.yaml:ro\n    ports: [\"4317:4317\", \"4318:4318\", \"8889:8889\"]",
          "caption": "Two services, bind-mounted read-only configs. Compose will resolve the collector hostname for Prometheus on the default network."
        },
        {
          "type": "code",
          "lang": "text",
          "source": "Prometheus /targets:    shop-api  UP   (host.docker.internal:8000)\n                        otel-collector  UP   (collector:8889)\nPrometheus /alerts:     Watchdog  FIRING\n                        CheckoutErrorsHigh  inactive\ndocker compose logs collector:\n  Traces  {\"resource spans\": 1, \"spans\": 1}\n  Span #0  Name: GET /cart   Kind: Internal   Attributes: http.request.method: Str(GET)",
          "caption": "What you should see something like. This is a description, not captured output. The exact log layout depends on the Collector version."
        },
        {
          "type": "callout",
          "tone": "note",
          "title": "Break it on purpose: drive the alert, then lose the target",
          "text": "Restart the app with errors above the threshold (`ERROR_RATE=0.05 .venv/bin/python app.py`). Within about a minute `job:http_errors:ratio_rate1m` should read near 0.05 and CheckoutErrorsHigh should go Pending, then Firing after the 30s hold. Now stop the app entirely. Symptom: the error-ratio alert goes inactive (no samples, so no ratio) while TargetDown goes Pending then Firing. That contrast is the section on alerts that cannot fire: the ratio rule is silent during a full outage, and only up == 0 saves you. Cause: an absent series makes the expression empty rather than true. Fix: keep the up and absent() rules next to every ratio alert."
        },
        {
          "type": "code",
          "lang": "bash",
          "source": "# optional: check configs with promtool before starting the stack\ndocker run --rm -v \"$PWD/prometheus.yml:/etc/prometheus/prometheus.yml:ro\" -v \"$PWD/rules.yml:/etc/prometheus/rules.yml:ro\" --entrypoint promtool prom/prometheus:v3.17.0 check config /etc/prometheus/prometheus.yml\n\n# cleanup\ndocker compose down\nkill %1 2>/dev/null          # stop the app if it is still running in this shell\nrm -f ~/obs-guide/prometheus.yml ~/obs-guide/rules.yml   # optional: remove lab configs",
          "caption": "Cleanup. docker compose down stops and removes the containers and the default network; no volumes were created."
        }
      ]
    },
    {
      "id": "field-troubleshooting",
      "title": "Field troubleshooting",
      "blocks": [
        {
          "type": "p",
          "text": "Four scenarios in the shape you meet them: symptom, the first three commands, what the output says, cause, fix, prevention. The commands assume a Prometheus on localhost:9090 and Kubernetes or Docker for the app; adapt names to your setup. Outputs are described, not captured."
        },
        {
          "type": "code",
          "lang": "bash",
          "source": "# 1. Prometheus memory and cardinality\ncurl -s localhost:9090/api/v1/status/tsdb | jq '.data.seriesCountByMetricName[:5]'\ncurl -s 'localhost:9090/api/v1/query?query=prometheus_tsdb_head_series' | jq '.data.result[0].value[1]'\ncurl -s 'localhost:9090/api/v1/query?query=topk(5,scrape_samples_scraped)' | jq '.data.result[] | [.metric.job, .value[1]]'\n\n# 2. Alert silence during a suspected outage\ncurl -s localhost:9090/api/v1/targets | jq '.data.activeTargets[] | {job: .labels.job, health, lastError}'\ncurl -s 'localhost:9090/api/v1/query?query=up' | jq '.data.result[] | [.metric.job, .value[1]]'\ncurl -s localhost:9090/api/v1/rules | jq '.data.groups[].rules[] | {name, health, lastError}'\n\n# 3. Traces missing or broken\ndocker compose logs collector | grep -i -E \"refused|dropped|memory\"\ncurl -s localhost:8888/metrics | grep -E \"otelcol_(receiver_accepted|receiver_refused|exporter_send_failed)_spans\"\nenv | grep OTEL_",
          "caption": "Starting commands for the scenarios below. Port 8888 serves the Collector internal metrics in default configurations; metric names have changed between Collector versions, so grep loosely."
        },
        {
          "type": "callout",
          "tone": "example",
          "title": "Scenario 1: Prometheus restarts in a loop and queries time out",
          "text": "Symptom: the pod is OOMKilled every few minutes after a deploy. First commands: the TSDB status call shows seriesCountByMetricName led by one metric with millions of series; prometheus_tsdb_head_series has jumped from about 200,000 to several million; the topk on scrape_samples_scraped names one job. Cause: a new release added an unbounded label (a user id or raw path). Fix: roll back the release or add a metric_relabel_configs labeldrop for that label, then restart and wait for the head to compact. Prevention: sample_limit on every scrape job, a review check on new label names, and an alert on the rate of change of head series."
        },
        {
          "type": "callout",
          "tone": "example",
          "title": "Scenario 2: customers report errors, no alert fired",
          "text": "Symptom: a total outage with a green alert page. First commands: targets show the job missing or lastError set to connection refused; the up query returns nothing for the job (or 0); the rules call shows the ratio alert healthy but evaluating to an empty result. Cause: the alert was a ratio of rates, and with no samples the ratio is empty, which never fires. Fix: add up == 0 and absent(up{job=...}) alerts, plus a traffic-floor alert at the load balancer. Prevention: for every alert, ask what the expression returns when the service emits nothing, and test it with promtool test rules."
        },
        {
          "type": "callout",
          "tone": "example",
          "title": "Scenario 3: traces are one span long",
          "text": "Symptom: the backend shows a gateway span and a separate payments span with different trace ids. First commands: grep the Collector log for refused or dropped to rule out data loss; check receiver_accepted against exporter_send_failed to see whether spans arrive and leave; inspect the OTEL_ variables and the service's outbound headers for a missing traceparent. Cause: a hop that does not propagate context (a message queue consumer, a custom HTTP client, a thread pool that loses the context variable). Fix: instrument the client or consumer with the library instrumentation, or inject and extract by hand. Prevention: one integration test that asserts one trace id across a full request."
        },
        {
          "type": "callout",
          "tone": "example",
          "title": "Scenario 4: p99 looks flat while users complain about slowness",
          "text": "Symptom: the dashboard p99 is a straight line at 1 second; users see 5-second waits. First commands: query the bucket counts for le=\"1\" and le=\"+Inf\" (they differ a lot); read the instrumentation for the bucket tuple; compare with the client-side latency at the load balancer. Cause: the top finite bucket is 1 second, so slower requests are clamped, as in the Lab 1 break step. Fix: extend the buckets past the timeout and redeploy; historic data cannot be repaired. Prevention: bucket edges chosen from the SLO and the timeout, and an alert on the +Inf share."
        },
        {
          "type": "callout",
          "tone": "practice",
          "title": "In practice: postmortems repeat these shapes",
          "text": "Three failure families recur whenever monitoring is designed without a threat model: monitoring that shares fate with the system it watches, alerts that do not cover the failing path, and dashboards that need the broken system to load. Walk each of your own alerts through those three questions once a quarter; the Google SRE Workbook chapter used in this guide is a good starting point for the alerting half."
        }
      ]
    }
  ],
  "sources": [
    {
      "title": "Google SRE Workbook: Alerting on SLOs",
      "url": "https://sre.google/workbook/alerting-on-slos/",
      "note": "Opened and read for the burn-rate table (Table 5-8), the burn-rate definition and the 1/12 short-window rule."
    },
    {
      "title": "Prometheus: Histograms and summaries",
      "url": "https://prometheus.io/docs/practices/histograms/",
      "note": "Opened for how histogram_quantile interpolates, the bucket-width error bound and the guidance on summaries versus histograms."
    },
    {
      "title": "Prometheus: Storage",
      "url": "https://prometheus.io/docs/prometheus/latest/storage/",
      "note": "Opened for the 15-day default retention, size-based retention flags, the 1-2 bytes per sample figure, the disk formula and the statement that local storage is not clustered."
    },
    {
      "title": "Prometheus: Configuration",
      "url": "https://prometheus.io/docs/prometheus/latest/configuration/configuration/",
      "note": "Opened (first part) for the 1m default scrape_interval and the sample_limit and label_limit behaviour. The remote_write field details were not read."
    },
    {
      "title": "OpenTelemetry Collector: Configuration",
      "url": "https://opentelemetry.io/docs/collector/configuration/",
      "note": "Opened for the receivers, processors, exporters, connectors, extensions and service structure, the OTLP ports and the debug exporter replacing logging as of v0.86.0."
    },
    {
      "title": "W3C Trace Context",
      "url": "https://www.w3.org/TR/trace-context/",
      "note": "Opened for the traceparent field layout, lengths and example used in the traces section."
    }
  ]
}
