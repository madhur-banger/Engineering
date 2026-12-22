import type { Guide } from '../guide-schema'

export const guide: Guide = {
  "slug": "reliability-sre",
  "intro": "This guide teaches reliability engineering as a working discipline rather than a list of definitions. You will learn how to turn user happiness into an SLI and an SLO, how an error budget and burn-rate alerts convert that into pages that mean something, how incidents are run and learned from, why latency explodes as a service approaches saturation, how autoscaling lags, how timeouts, retries, circuit breakers and load shedding keep a small fault small, how chaos experiments and game days test it all, and how backups and recovery objectives are proved rather than assumed. Each idea comes with code you run on a laptop, mostly Python simulations, k6 against a local server and shell scripts on throwaway files, and four full labs finish the chapter: error budget maths, a retry storm, a postmortem exercise with a skewed clock, and a knee test plus a chaos experiment. Kubernetes and Prometheus configuration is included for reference and is marked where it was not executed.",
  "readingMinutes": 80,
  "sections": [
    {
      "id": "mental-model",
      "title": "What reliability engineering is: a budget, a loop and a vocabulary",
      "blocks": [
        {
          "type": "p",
          "text": "Software fails. Disks fill, deploys carry bugs, a dependency has a bad afternoon, a human types the right command into the wrong terminal. Reliability engineering starts from that fact and asks a better question than how to stop failure: how much failure can users tolerate, how fast do we notice, how fast do we recover, and what do we do with the answer. Site Reliability Engineering, the discipline Google described in its SRE book, treats those as engineering problems with numbers attached rather than as a matter of heroics and good intentions."
        },
        {
          "type": "terms",
          "items": [
            {
              "term": "SLI (service level indicator)",
              "meaning": "A measurement of one aspect of service quality, usually a ratio of good events to valid events, such as requests answered successfully in under 300 ms divided by all valid requests."
            },
            {
              "term": "SLO (service level objective)",
              "meaning": "A target for an SLI over a window, for example 99.9 percent of requests good over 30 days. It is an internal engineering target, not a promise."
            },
            {
              "term": "SLA (service level agreement)",
              "meaning": "A contract with consequences, usually money, if a target is missed. It is normally looser than the SLO so the team is warned long before the contract is at risk."
            },
            {
              "term": "Error budget",
              "meaning": "One minus the SLO, applied to the window. At 99.9 percent over 30 days it is 0.1 percent of requests, or about 43 minutes of total outage."
            },
            {
              "term": "Burn rate",
              "meaning": "How fast the budget is being spent compared with an even spend. Burn rate 1 empties the budget exactly at the end of the window."
            },
            {
              "term": "MTTD / MTTM / MTTR",
              "meaning": "Mean time to detect, mitigate and recover. Detection and mitigation are usually the parts a team can shorten the most."
            },
            {
              "term": "RPO / RTO",
              "meaning": "Recovery point objective is how much data you can lose, measured in time. Recovery time objective is how long you can be down."
            },
            {
              "term": "Toil",
              "meaning": "Manual, repetitive, automatable work that grows with the size of the service and produces no lasting improvement."
            },
            {
              "term": "Blast radius",
              "meaning": "The set of users or systems affected if a change or experiment goes wrong. Keeping it small is the main safety tool."
            }
          ]
        },
        {
          "type": "p",
          "text": "It helps to put numbers on the nines early, because they build intuition for every conversation that follows. The script below converts an availability target into allowed downtime over a 30 day window and a year. It also shows the other quiet fact of reliability: dependencies multiply. If a request needs four things that each work 99.9 or 99.95 percent of the time, the best you can offer is the product of those numbers, which is lower than any single one."
        },
        {
          "type": "code",
          "lang": "python",
          "caption": "Save as nines.py. The second half multiplies availabilities of serial dependencies: the result is lower than the weakest link, which is why a 99.99 percent SLO on top of a 99.9 percent database is a promise you cannot keep.",
          "source": "MIN_PER_YEAR = 365 * 24 * 60\nMIN_PER_30D = 30 * 24 * 60\nprint(f\"{'SLO':>8} {'per 30 days':>14} {'per year':>12}\")\nfor slo in (0.99, 0.995, 0.999, 0.9995, 0.9999, 0.99999):\n    bad = 1 - slo\n    print(f\"{slo*100:>7.3f}% {bad*MIN_PER_30D:>10.1f} min {bad*MIN_PER_YEAR:>8.1f} min\")\n\n# serial dependencies multiply: a request that needs all of them\ndeps = [0.9995, 0.999, 0.9995, 0.999]\ntotal = 1.0\nfor d in deps: total *= d\nprint(f\"\\nfour serial dependencies {deps} -> {total*100:.3f}% at best\")"
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Real output. Output captured on macOS with Python 3.12.2 and k6 v1.4.2; timings are machine dependent, counts from seeded simulations are repeatable. Note that 99.9 percent allows 43.2 minutes per 30 days and 99.99 percent allows 4.3 minutes, which is less time than most humans need to open a laptop and read an alert.",
          "source": "     SLO    per 30 days     per year\n 99.000%      432.0 min   5256.0 min\n 99.500%      216.0 min   2628.0 min\n 99.900%       43.2 min    525.6 min\n 99.950%       21.6 min    262.8 min\n 99.990%        4.3 min     52.6 min\n 99.999%        0.4 min      5.3 min\n\nfour serial dependencies [0.9995, 0.999, 0.9995, 0.999] -> 99.700% at best"
        },
        {
          "type": "callout",
          "tone": "practice",
          "title": "What Google SRE says about the target",
          "text": "The Google SRE book chapter on embracing risk states that 100 percent is probably never the right reliability target, and that the aim is to be reliable enough, but no more reliable than it needs to be. It describes the error budget as a clear, objective metric that lets product and SRE agree on how much risk to accept: while budget remains releases continue, and when it runs low teams slow down and invest in reliability."
        }
      ]
    },
    {
      "id": "slis-slos",
      "title": "SLIs and SLOs: turning user happiness into a ratio",
      "blocks": [
        {
          "type": "p",
          "text": "An SLI is only useful if it tracks something a user would complain about. The pattern that works almost everywhere is the **good events over valid events** ratio. A valid event is one you agree should count: a real user request, not a health check, not a load test and not a request that was malformed by the caller. A good event is one that met your bar: it returned a non-5xx status, and it did so inside a latency threshold. Expressing every SLI as the same ratio means one set of alert rules and one dashboard shape works for every service."
        },
        {
          "type": "p",
          "text": "Where you measure matters as much as what. A load balancer sees whether the server answered, but it does not see the client that never connected, the DNS failure before the request, or the JavaScript that crashed after a 200. Server side metrics are cheap and reliable and are a fine start. Measuring closer to the user, with synthetic probes or real user monitoring, catches failures the server cannot see, at the cost of noisier data. A common compromise is a server-side SLI for alerting and a client-side signal used to check that the SLI still correlates with support tickets."
        },
        {
          "type": "table",
          "head": [
            "Service type",
            "Typical SLI (good / valid)",
            "Common trap"
          ],
          "rows": [
            [
              "HTTP API",
              "Requests with non-5xx status and under 300 ms / all non-health-check requests",
              "Counting 4xx caused by a bad deploy as the caller's fault"
            ],
            [
              "Queue worker",
              "Messages processed within 60 s of enqueue / messages enqueued",
              "Measuring the worker's CPU instead of the user's wait"
            ],
            [
              "Batch pipeline",
              "Runs where output is fresher than 1 hour / scheduled runs",
              "Counting a run as good because it exited 0 with empty output"
            ],
            [
              "Storage",
              "Objects readable after write / objects written",
              "Only measuring read availability, not whether data survived"
            ]
          ],
          "caption": "Choose the SLI from the user's complaint, then work out how to measure it."
        },
        {
          "type": "p",
          "text": "Here is the SLI as a Prometheus recording rule, and the latency version that uses histogram buckets. The bucket approach works because a histogram bucket counter is exactly a count of good events under the threshold, so the ratio needs no percentile estimation. This configuration is shown for reference and was not executed against a Prometheus server."
        },
        {
          "type": "code",
          "lang": "yaml",
          "caption": "Recording rules for an availability SLI and a latency SLI at 300 ms. The le label value must match a bucket boundary that actually exists in your histogram, so choose the bucket boundaries around your SLO threshold when you instrument.",
          "source": "groups:\n  - name: sli\n    rules:\n      - record: sli:availability:ratio_rate5m\n        expr: |\n          sum(rate(http_requests_total{job=\"api\",code!~\"5..\"}[5m]))\n          /\n          sum(rate(http_requests_total{job=\"api\"}[5m]))\n      - record: sli:latency300ms:ratio_rate5m\n        expr: |\n          sum(rate(http_request_duration_seconds_bucket{job=\"api\",le=\"0.3\"}[5m]))\n          /\n          sum(rate(http_request_duration_seconds_count{job=\"api\"}[5m]))"
        },
        {
          "type": "p",
          "text": "The next script makes the definition concrete. It builds 10,000 synthetic requests, then computes the SLI two ways: the careless way, which counts every request that was not a 5xx, and the careful way, which drops health checks and caller errors from the denominator and also counts slow responses as bad. The careful number is lower because it includes the latency failures the naive version ignores."
        },
        {
          "type": "code",
          "lang": "python",
          "caption": "Save as sli.py. Look at the valid list: the denominator is a decision. Health checks and 4xx caller mistakes are excluded; slow responses stay in and count as bad.",
          "source": "import random\nrandom.seed(5)\n# (path, status, latency_ms) for 10,000 synthetic requests\ndef request():\n    path = random.choices([\"/checkout\", \"/healthz\", \"/products\"], [30, 20, 50])[0]\n    r = random.random()\n    status = 500 if r < 0.004 else 400 if r < 0.02 else 200\n    latency = random.lognormvariate(4.2, 0.6)          # median about 67 ms, long tail\n    return path, status, latency\nreqs = [request() for _ in range(10_000)]\n\nis_caller_error = lambda r: 400 <= r[1] < 500\nvalid = [r for r in reqs if r[0] != \"/healthz\" and not is_caller_error(r)]\ngood = [r for r in valid if r[1] < 500 and r[2] < 300]\nbad_5xx = sum(1 for r in valid if r[1] >= 500)\nbad_slow = sum(1 for r in valid if r[1] < 500 and r[2] >= 300)\nprint(f\"all={len(reqs)} valid={len(valid)} good={len(good)}\")\nprint(f\"bad: {bad_5xx} errors, {bad_slow} too slow\")\nprint(f\"SLI = {len(good)/len(valid):.4%}\")\nnaive = sum(1 for r in reqs if r[1] < 500) / len(reqs)\nprint(f\"naive 'not a 5xx, everything counted' = {naive:.4%}\")"
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Real output (seeded, so repeatable). The naive figure of 99.62 percent looks healthy; the SLI that users would feel is 99.06 percent, below a 99.5 percent target. Which one you alert on decides whether you hear about slow checkouts.",
          "source": "all=10000 valid=7886 good=7812\nbad: 29 errors, 45 too slow\nSLI = 99.0616%\nnaive 'not a 5xx, everything counted' = 99.6200%"
        }
      ]
    },
    {
      "id": "error-budgets-burn",
      "title": "Error budgets, burn rates and the policy that gives them teeth",
      "blocks": [
        {
          "type": "p",
          "text": "The budget is the arithmetic: **budget = 1 - SLO**, applied to the window. For a 99.9 percent SLO over 30 days that is 0.001 of all requests, or 43,200 minutes times 0.001 which is 43.2 minutes of complete outage. A budget is useful because it can be spent. A release that causes a ten minute blip costs 23 percent of the month's allowance. A flaky dependency that fails one request in two thousand costs half of it. Everything the team does to the service is now priced in the same unit."
        },
        {
          "type": "p",
          "text": "The next idea is **burn rate**: the observed error ratio divided by the budget ratio. If the error ratio is 0.1 percent against a 0.1 percent budget, the burn rate is 1 and the budget runs out exactly at the end of the window. A steady 0.5 percent error rate is a burn rate of 5, which empties a 30 day budget in 6 days. A total outage is a burn rate of 1000 and empties it in 43 minutes. Burn rate is the number to alert on, because it connects how bad things are right now with how long you can afford to leave them."
        },
        {
          "type": "p",
          "text": "The Google SRE Workbook chapter on alerting on SLOs gives a set of parameters that most teams copy. For a 99.9 percent SLO it pairs a long window with a short window one twelfth its length, and the alert only fires when both are over the burn-rate threshold. The long window gives significance, so a blip does not page. The short window gives fast reset, so the alert clears soon after the problem is fixed instead of lingering for the rest of the long window."
        },
        {
          "type": "table",
          "head": [
            "Severity",
            "Long window",
            "Short window",
            "Burn rate",
            "Budget consumed when it fires"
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
          ],
          "caption": "Recommended alerting parameters for a 99.9 percent SLO, from the Google SRE Workbook, chapter 5. Check: 14.4 times 1 hour over 720 hours is 2 percent; 6 times 6 over 720 is 5 percent; 1 times 72 over 720 is 10 percent."
        },
        {
          "type": "code",
          "lang": "yaml",
          "caption": "Prometheus alert rules for the two paging tiers. Both windows must exceed the threshold (and), and the thresholds are burn rate times the 0.001 budget. The rule names the recording rules from the previous section style; the file was written for this guide and has not been loaded into a Prometheus server.",
          "source": "groups:\n  - name: slo-burn\n    rules:\n      - alert: ErrorBudgetFastBurn\n        expr: |\n          (1 - sli:availability:ratio_rate1h) > (14.4 * 0.001)\n          and\n          (1 - sli:availability:ratio_rate5m) > (14.4 * 0.001)\n        labels: {severity: page}\n      - alert: ErrorBudgetSlowBurn\n        expr: |\n          (1 - sli:availability:ratio_rate6h) > (6 * 0.001)\n          and\n          (1 - sli:availability:ratio_rate30m) > (6 * 0.001)\n        labels: {severity: page}\n      - alert: ErrorBudgetLeak\n        expr: |\n          (1 - sli:availability:ratio_rate3d) > (1 * 0.001)\n          and\n          (1 - sli:availability:ratio_rate6h) > (1 * 0.001)\n        labels: {severity: ticket}"
        },
        {
          "type": "code",
          "lang": "yaml",
          "caption": "A promtool unit test for the fast-burn rule: feed a series with a 3 percent error ratio and assert the alert fires, then feed a recovered 5 minute series and assert it does not. Not executed, because promtool was not installed here; run promtool test rules on it before trusting the alert.",
          "source": "rule_files: [slo-burn.yml]\nevaluation_interval: 1m\ntests:\n  - interval: 1m\n    input_series:\n      - series: 'sli:availability:ratio_rate1h'\n        values: '0.97+0x30'\n      - series: 'sli:availability:ratio_rate5m'\n        values: '0.97+0x30'\n    alert_rule_test:\n      - eval_time: 10m\n        alertname: ErrorBudgetFastBurn\n        exp_alerts:\n          - exp_labels: {severity: page}\n  - interval: 1m\n    input_series:\n      - series: 'sli:availability:ratio_rate1h'\n        values: '0.97+0x30'\n      - series: 'sli:availability:ratio_rate5m'\n        values: '0.9999+0x30'\n    alert_rule_test:\n      - eval_time: 10m\n        alertname: ErrorBudgetFastBurn\n        exp_alerts: []"
        },
        {
          "type": "p",
          "text": "A small script can tell you which state you are in. Given the day of the window and the fraction of budget used, it computes the burn rate so far, projects when the budget empties and picks the action. The first case is the one from the practice chain: 70 percent burned by day 10 is a burn rate of 2.1 and the budget is gone about 4.3 days later, around day 14."
        },
        {
          "type": "code",
          "lang": "python",
          "caption": "Save as policy.py. The three branches are the whole policy: out of budget freezes, on a trajectory to run out before the window ends is conditional, anything else ships.",
          "source": "def status(slo, window_days, day, bad_fraction_of_budget_used):\n    budget = 1 - slo\n    burn = bad_fraction_of_budget_used / (day / window_days)\n    days_to_empty = max(0.0, 1 - bad_fraction_of_budget_used) * window_days / burn if burn > 0 else float(\"inf\")\n    remaining = window_days - day\n    if bad_fraction_of_budget_used >= 1: action = \"FREEZE: reliability work only, product owner may sign an exception\"\n    elif days_to_empty < remaining: action = \"CONDITIONAL: gradual rollout, extra canary, top burn contributor first\"\n    else: action = \"GO: ship at normal speed\"\n    return burn, days_to_empty, action\n\nfor day, used in ((10, 0.70), (10, 0.15), (25, 1.02), (15, 0.40)):\n    b, d, a = status(0.999, 30, day, used)\n    print(f\"day {day:>2}, {used:>4.0%} used: burn {b:>4.1f}, empty in {d:>5.1f} more days -> {a}\")"
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Real output. Row 1 is 70 percent used on day 10: burn 2.1, empty in 4.3 more days. Row 3 is already over budget, so the answer is a freeze with a named exception route.",
          "source": "day 10,  70% used: burn  2.1, empty in   4.3 more days -> CONDITIONAL: gradual rollout, extra canary, top burn contributor first\nday 10,  15% used: burn  0.5, empty in  56.7 more days -> GO: ship at normal speed\nday 25, 102% used: burn  1.2, empty in   0.0 more days -> FREEZE: reliability work only, product owner may sign an exception\nday 15,  40% used: burn  0.8, empty in  22.5 more days -> GO: ship at normal speed"
        },
        {
          "type": "callout",
          "tone": "warning",
          "title": "Do not tighten the SLO because you are over-delivering",
          "text": "A quarter at 99.99 percent against a 99.9 percent SLO means roughly 90 percent of the budget went unspent. That is room for faster releases or chaos experiments, or a signal the SLO is looser than users expect. Raising the target immediately removes that room and commits the team to a standard nobody asked for. Review the SLI against support tickets first."
        }
      ]
    },
    {
      "id": "incident-response",
      "title": "Incident response: roles, severity and cadence",
      "blocks": [
        {
          "type": "p",
          "text": "**Severity first.** Declare early; declaring late is the expensive mistake. A severity level is a pre-agreed definition tied to impact, not to how scared you feel: SEV1 for core journeys down or data loss for many users, SEV2 for major degradation with a workaround, SEV3 for minor impact handled in working hours. Severity decides who is paged, whether a dedicated channel opens, which roles are required and how often updates go out. If the definitions are on a wiki page nobody has read, the 2am debate about whether this counts is itself an outage cost."
        },
        {
          "type": "p",
          "text": "**Separate the roles.** The incident commander (IC) coordinates and decides, and deliberately does not debug, because the moment the IC dives into a terminal nobody holds the whole picture. The operations lead is the person or people who touch systems. The communications lead writes the status page and stakeholder updates, so engineers are not interrupted for them. On a small team one person may wear all three hats for ten minutes. The rule is to say aloud which hat you are wearing, and to hand roles over explicitly in the channel (for example, I am handing IC to Dana) so there is never a moment with two commanders or none."
        },
        {
          "type": "p",
          "text": "**Mitigate first, find the cause later.** The first question is what changed recently: a deploy, a feature flag, a config push, a dependency change, a traffic shift. If the start of impact matches a change, undo it before you understand it. Rollback, flag off, drain a region, shed load, scale up. Mitigation stops the budget burn and gives you time to diagnose without pressure. The exception is a deploy with a non-backward-compatible migration, where rolling back code can make things worse, which is why deploys that touch schemas get expand-and-contract rollouts."
        },
        {
          "type": "code",
          "lang": "yaml",
          "caption": "A severity table written as configuration so tooling (a chat bot, a pager policy) and humans read the same definition. Values are illustrative; the point is that roles, pages and cadence are decided before the incident. Not executed.",
          "source": "sev1:\n  impact: \"Core user journey down, or data loss, for many users\"\n  page: [primary, secondary, engineering-manager]\n  roles_required: [incident-commander, ops-lead, comms-lead]\n  update_every_minutes: 15\n  postmortem: required\nsev2:\n  impact: \"Major degradation, a workaround exists\"\n  page: [primary]\n  roles_required: [incident-commander]\n  update_every_minutes: 30\n  postmortem: required\nsev3:\n  impact: \"Minor or partial, handled in working hours\"\n  page: []\n  roles_required: []\n  update_every_minutes: 0\n  postmortem: optional"
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "A paste-ready first message for the incident channel. Having this in your head means the first ninety seconds are spent on content, not on how to start. Placeholders are in angle brackets; replace them.",
          "source": "INCIDENT <id> - SEV<n> - <one line of customer impact>\nStarted (UTC): <time>   Detected by: <alert or person>\nIC: <name>   Ops: <name>   Comms: <name>\nCurrent state: <what is broken, who is affected>\nLast change: <deploy / flag / config and when>\nNext update at: <time>   Channel: #inc-<id>   Status page: <link>"
        },
        {
          "type": "callout",
          "tone": "practice",
          "title": "Where the roles come from",
          "text": "The Google SRE book chapter on managing incidents says its incident management system is based on the Incident Command System and describes four roles: command, operations, communication and planning. It states that the operations team should be the only group modifying the system during an incident, that it is better to declare an incident early, and that the commander role must be handed off explicitly, with the outgoing commander waiting for a firm acknowledgement. Keeping the commander out of the terminal is the common reading of the delegation rule, not a quoted prohibition."
        }
      ]
    },
    {
      "id": "postmortems",
      "title": "Blameless postmortems, root causes and timelines",
      "blocks": [
        {
          "type": "p",
          "text": "A postmortem is a written account of an incident whose job is to change the system so the same failure is less likely or less damaging. **Blameless** is not a synonym for nobody is accountable. It is an assumption: the people involved acted reasonably given what they knew and the tools in front of them, so if one engineer can delete production data with a typo, the next one can too, and the fix is in the tooling and process. The Google SRE book chapter on postmortem culture puts it as you cannot fix people but you can fix systems and processes."
        },
        {
          "type": "p",
          "text": "Write it in a standard shape. **Impact** with numbers: how many users, how long, what data, what the restore cost. A **timeline** in UTC built from machine records (deploy history, alert times, metric inflection points, logs, chat), not from memory. **Trigger** and **contributing factors**. What went well, what went badly, where we got lucky. And **action items**, each with an owner, a due date and a tracking link. The strongest action items remove the failure mode in tooling, such as making a cleanup script default to dry run and require a production confirmation. Weak ones, such as remind everyone to be careful, rely on the vigilance that already failed."
        },
        {
          "type": "p",
          "text": "On **root cause**: complex failures need several conditions to line up, so asking for the single root cause is usually asking the wrong question. Separate the **trigger**, the event that started the failure, from **contributing factors**, conditions that made it likelier or worse, such as missing validation, unbounded retries that turned a hiccup into a storm, or an alert that fired late. Rank fixes by leverage. Retry budgets protect against many future triggers while validation of one config key protects against one, even though the config push started it. A useful test is that the analysis never ends at a person. If the last why is the engineer did not read the docs, you stopped one question early."
        },
        {
          "type": "p",
          "text": "The commands below merge several log sources into one view with plain `sort`. The data is the synthetic incident created in Lab 3 (the make_logs.py script there); the worker host's clock runs 95 seconds fast, and you can see the symptom: an event on the worker claims to have happened after the API had already returned an error for the same request id."
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Output of sort -s -k1,1 *.log | head -8 on the Lab 3 data. Look at req=a3: the API logs a 500 at 14:04:00, but the worker's begin charge for the same request is stamped 14:05:31. An effect cannot precede its cause, so the worker clock is ahead.",
          "source": "2026-03-11T14:00:00Z INFO  req=a1 GET /checkout 200 41ms\n2026-03-11T14:02:00Z deploy api v412 started region=eu-1\n2026-03-11T14:03:05Z deploy api v412 finished region=eu-1\n2026-03-11T14:03:20Z INFO  req=a2 GET /checkout 200 44ms\n2026-03-11T14:04:00Z ERROR req=a3 POST /checkout 500 db pool exhausted\n2026-03-11T14:05:00Z ERROR req=a4 POST /checkout 500 db pool exhausted\n2026-03-11T14:05:31Z INFO  req=a3 begin charge\n2026-03-11T14:05:31Z ERROR req=a3 config reload failed: key retry_limit missing"
        },
        {
          "type": "callout",
          "tone": "practice",
          "title": "Where postmortem practice comes from",
          "text": "The Google SRE book chapter on postmortem culture states that criteria should be defined before an incident occurs, that any stakeholder may request a postmortem, and that an unreviewed postmortem might as well never have existed. Public postmortems from companies like GitHub, Cloudflare and AWS follow the same shape of impact, timeline, cause and follow-up work, and are worth reading as models."
        }
      ]
    },
    {
      "id": "queueing-capacity",
      "title": "Queueing and capacity: why latency explodes near saturation",
      "blocks": [
        {
          "type": "p",
          "text": "Every service is a queue with a server in front of it. Requests arrive at random times, each takes some time to serve, and when the server is busy they wait. The most useful result from queueing theory for an engineer is the simplest one. For a single server with random arrivals and random service times (the M/M/1 model), the mean time in the system is the **service time divided by one minus utilisation**: W = S / (1 - u). With a 20 ms service time that gives 40 ms at 50 percent utilisation, 100 ms at 80 percent, 200 ms at 90 percent and 400 ms at 95 percent. The curve is hyperbolic. The last ten percent of utilisation costs more latency than the first eighty."
        },
        {
          "type": "p",
          "text": "This is why a team that says the CPU is only 60 percent busy, so we can pack more in, is half right. The model also says tail latency is worse than the mean and that real traffic is burstier than random arrivals, so queues build earlier than the formula suggests. Headroom is also what absorbs failure. With four nodes at 75 percent utilisation each, losing one pushes the survivors to 75 times 4 over 3, which is exactly 100 percent. Four nodes at 75 percent is not N+1 redundant, it is a failure waiting for a node to die."
        },
        {
          "type": "p",
          "text": "**Little's law** is the companion result: the average number of requests in the system L equals the arrival rate lambda times the average time W each spends in it, L = lambda W. It holds for any stable system with no assumptions about distributions. It gives you concurrency from throughput and latency. At 400 requests per second and 0.25 seconds per request there are 100 requests in flight on average. If one pod handles 20 concurrently, 5 pods is exactly 100 percent, which is no headroom at all, and with a 55 percent concurrency target you need ceil(100 / 11) which is 10 pods, or 11 with one spare."
        },
        {
          "type": "code",
          "lang": "python",
          "caption": "Save as queue.py. Exponential service and arrival gaps give the M/M/1 model; the loop is the Lindley recursion. Change S or the utilisation list and see how the knee moves.",
          "source": "import random, statistics\nrandom.seed(1)\nS = 0.020  # mean service time, seconds\n\ndef simulate(util, n=200_000):\n    lam = util / S\n    wait, prev_svc = 0.0, 0.0\n    resp = []\n    for _ in range(n):\n        gap = random.expovariate(lam)\n        svc = random.expovariate(1 / S)\n        wait = max(0.0, wait + prev_svc - gap)   # Lindley recursion\n        resp.append(wait + svc)\n        prev_svc = svc\n    resp.sort()\n    return statistics.mean(resp), resp[int(0.99 * n)]\n\nprint(f\"{'util':>5} {'S/(1-u)':>8} {'sim mean':>9} {'sim p99':>8}   (ms)\")\nfor u in (0.5, 0.7, 0.8, 0.9, 0.95):\n    m, p99 = simulate(u)\n    print(f\"{u:>5.2f} {1000*S/(1-u):>8.0f} {1000*m:>9.0f} {1000*p99:>8.0f}\")\n\nprint(\"\\nloss of one node at constant traffic, 75% utilisation before\")\nfor n in (3, 4, 10):\n    print(f\"N={n:>2}: {0.75:.0%} -> {0.75*n/(n-1):.0%}\")"
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Real output, seeded and repeatable. Compare the S/(1-u) column with the simulated mean: they agree within a few milliseconds. Look at p99 at 90 percent utilisation: 874 ms for a service whose unloaded time is 20 ms. The last block shows what losing one node does at constant traffic.",
          "source": " util  S/(1-u)  sim mean  sim p99   (ms)\n 0.50       40        40      184\n 0.70       67        67      308\n 0.80      100       102      471\n 0.90      200       193      874\n 0.95      400       352     1932\n\nloss of one node at constant traffic, 75% utilisation before\nN= 3: 75% -> 112%\nN= 4: 75% -> 100%\nN=10: 75% -> 83%"
        },
        {
          "type": "code",
          "lang": "python",
          "caption": "Save as little.py. The same arithmetic as the pod example above, plus the floor versus ceil trap in a helper that sizes a fleet: flooring 28.57 servers gives 28 and runs above target.",
          "source": "import math\n\nrps, latency_s, per_pod = 400, 0.25, 20\nin_flight = rps * latency_s                      # Little's law: L = lambda * W\nprint(\"requests in flight:\", in_flight)\nfor target in (1.0, 0.55):\n    print(f\"pod concurrency target {target:.0%}: {math.ceil(in_flight / (per_pod * target))} pods\")\nprint(\"same, plus one spare pod for N+1:\", math.ceil(in_flight / (per_pod * 0.55)) + 1)\n\noffered = 100 * 0.2                              # busy servers needed at 100 rps, 0.2 s each\nprint(\"servers at 70% target, floor vs ceil:\", int(offered / 0.7), math.ceil(offered / 0.7))"
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Real output. 100 requests in flight; 5 pods at 100 percent of per-pod concurrency, 10 at the 55 percent target, 11 with a spare.",
          "source": "requests in flight: 100.0\npod concurrency target 100%: 5 pods\npod concurrency target 55%: 10 pods\nsame, plus one spare pod for N+1: 11\nservers at 70% target, floor vs ceil: 28 29"
        }
      ]
    },
    {
      "id": "autoscaling",
      "title": "Autoscaling: a delayed control loop, and how to buy time",
      "blocks": [
        {
          "type": "p",
          "text": "Autoscaling is a feedback controller with delay in every stage, and delay is what makes control loops oscillate or arrive late. When a traffic spike hits a service scaling on CPU, the sequence is: metrics have to be collected and aggregated; the Horizontal Pod Autoscaler (HPA) evaluates on a sync interval, which as of the Kubernetes documentation defaults to 15 seconds (the kube-controller-manager flag --horizontal-pod-autoscaler-sync-period); it computes a desired replica count; pods have to be scheduled, and if the cluster has no free node a cluster autoscaler or Karpenter provisions one, which takes minutes; then the image is pulled, the container starts and the readiness probe has to pass. CPU scaling is also reactive, since CPU rises only after the load has arrived."
        },
        {
          "type": "p",
          "text": "The HPA algorithm is proportional: desiredReplicas = ceil(currentReplicas times currentMetric over desiredMetric). Its defaults, per the Kubernetes documentation, are asymmetric on purpose. Scale-up has no stabilization window and may add up to 100 percent of current replicas or 4 pods, whichever is larger, every 15 seconds. Scale-down has a 300 second stabilization window, which means the HPA uses the highest recommendation over the last five minutes, so a brief dip does not remove pods you will need in a minute. Fast up and slow down is the right bias."
        },
        {
          "type": "p",
          "text": "There are four levers against the lag, and they stack. **Headroom**: a lower target utilisation, such as 50 to 60 percent, so a spike lands on spare capacity; Little's law says how many pods that means. **Spare node capacity**: low-priority placeholder pods hold nodes that real pods evict, taking provisioning off the critical path. **Faster startup**: smaller images, pre-pulled images, a readiness probe that passes as soon as the app can serve. **Better signals**: scale on requests per second, in-flight requests or queue depth, which lead CPU, and use scheduled scaling for predictable events like a launch. None of these removes the gap, so also protect the service during it with rate limiting, load shedding and a queue in front of slow work."
        },
        {
          "type": "code",
          "lang": "yaml",
          "caption": "HPA manifest for the arithmetic above: a 55 percent CPU target, a floor of 6 replicas that serves as standing headroom, and an explicit scale-down stabilization window of 300 seconds (the default, written out so it is visible). Validated only by eye: there was no cluster to apply it to, and kubectl dry-run needs an API server.",
          "source": "apiVersion: autoscaling/v2\nkind: HorizontalPodAutoscaler\nmetadata:\n  name: api\nspec:\n  scaleTargetRef:\n    apiVersion: apps/v1\n    kind: Deployment\n    name: api\n  minReplicas: 6\n  maxReplicas: 40\n  metrics:\n    - type: Resource\n      resource:\n        name: cpu\n        target:\n          type: Utilization\n          averageUtilization: 55\n  behavior:\n    scaleUp:\n      policies:\n        - type: Percent\n          value: 100\n          periodSeconds: 15\n    scaleDown:\n      stabilizationWindowSeconds: 300"
        },
        {
          "type": "code",
          "lang": "bash",
          "caption": "On a local kind cluster with metrics-server installed: watch the HPA and pods while a load generator runs. Not run here; you should see the TARGETS column cross 55 percent several seconds before REPLICAS changes, then new pods sit in Pending or ContainerCreating before Ready.",
          "source": "kubectl get hpa api --watch &\nkubectl get pods -l app=api --watch &\nkubectl run load --rm -it --image=busybox:1.36 --restart=Never -- \\\n  /bin/sh -c 'while true; do wget -q -O- http://api >/dev/null; done'"
        }
      ]
    },
    {
      "id": "load-testing",
      "title": "Load, stress, soak and spike tests, and finding the knee",
      "blocks": [
        {
          "type": "p",
          "text": "People say load test for four different experiments. Naming them keeps the question clear. A **load test** applies the traffic you expect (say 3 times normal for a launch) and checks that latency and error SLOs hold. A **stress test** goes beyond expected load until something breaks, to find the breaking point and how it breaks: graceful 429s and shed load, or exhausted connection pools and a database taken down with it. A **soak test** holds moderate load for hours to find leaks: memory, connections, file descriptors, disk filling with logs, certificate or token expiry. A **spike test** jumps from low to high suddenly to expose autoscaling lag and cold caches."
        },
        {
          "type": "p",
          "text": "Realism decides whether the result means anything. Model a traffic mix, not one endpoint. Use production-like data volumes, because a database with 10,000 rows hides query plans that a million rows exposes. Simulate user behaviour: log in once per user rather than once per request, or you test the auth service instead of the product. And use an **open model**, in which requests arrive at a fixed rate whether or not the server keeps up, rather than a closed model of a fixed number of users who wait for each response. A closed model slows down when the server does, which hides exactly the overload you want to see. In k6 the open model is the constant-arrival-rate executor."
        },
        {
          "type": "p",
          "text": "The experiment that gives the most insight for the least effort is a **knee test**: run several steady rates and plot latency against offered load. Below the knee latency is flat. At it, queues form and latency climbs steeply, as the queueing section predicted. The test below uses a deliberately simple Python server with four worker slots and a 20 ms service time, so its nominal capacity is 4 divided by 0.020, which is 200 requests per second. Python threads, the GIL and the HTTP stack add overhead, so the real knee arrives earlier. This is typical: measured capacity is lower than the arithmetic."
        },
        {
          "type": "code",
          "lang": "python",
          "caption": "Save as server.py. A bounded semaphore stands in for a fixed pool of workers; the BrokenPipeError catch is for clients that already timed out and left, which matters in the chaos lab.",
          "source": "import sys, threading, time\nfrom http.server import BaseHTTPRequestHandler, ThreadingHTTPServer\n\nWORKERS = threading.BoundedSemaphore(4)    # 4 concurrent units of work\nSERVICE_S = 0.020                          # 20 ms each -> capacity 4 / 0.020 = 200 rps\n\nclass Handler(BaseHTTPRequestHandler):\n    def do_GET(self):\n        with WORKERS:\n            time.sleep(SERVICE_S)\n        try:\n            self.send_response(200); self.send_header(\"Content-Length\", \"2\"); self.end_headers(); self.wfile.write(b\"ok\")\n        except BrokenPipeError:\n            pass                      # the client already timed out and left\n    def log_message(self, *a): pass\n\nThreadingHTTPServer.request_queue_size = 512\nThreadingHTTPServer((\"127.0.0.1\", int(sys.argv[1])), Handler).serve_forever()"
        },
        {
          "type": "code",
          "lang": "typescript",
          "caption": "Save as knee.js (k6 scripts are JavaScript, shown here with the typescript highlighter). One constant-arrival-rate scenario per rate, started 10 seconds apart and tagged, with a permissive threshold per tag so k6 records a sub-metric for each.",
          "source": "import http from 'k6/http'\n\nconst rates = [50, 100, 150, 180, 195, 220]\nconst scenarios = {}\nrates.forEach((rate, i) => {\n  scenarios['r' + rate] = {\n    executor: 'constant-arrival-rate', rate: rate, timeUnit: '1s', duration: '8s',\n    preAllocatedVUs: 200, maxVUs: 600, startTime: (i * 10) + 's',\n    tags: { rate: String(rate) },\n  }\n})\n// k6 only records a tagged sub-metric if a threshold names it, so declare a permissive one per rate.\nconst thresholds = {}\nrates.forEach((rate) => { thresholds['http_req_duration{rate:' + rate + '}'] = ['p(95)<60000'] })\n\nexport const options = { scenarios: scenarios, thresholds: thresholds }\nexport default function () { http.get('http://127.0.0.1:8099/') }"
        },
        {
          "type": "code",
          "lang": "bash",
          "caption": "Run server and test, then print a table from the exported summary (table.py reads out.json and prints median, p95 and max per rate).",
          "source": "python3 server.py 8099 &\nk6 run --quiet --no-usage-report --summary-export=out.json knee.js\npython3 table.py\nkill %1"
        },
        {
          "type": "code",
          "lang": "python",
          "caption": "Save as table.py.",
          "source": "import json\nm = json.load(open(\"out.json\"))[\"metrics\"]\nprint(f\"{'offered rps':>12} {'median ms':>10} {'p95 ms':>8} {'max ms':>8}\")\nfor r in (50, 100, 150, 180, 195, 220):\n    d = m[f\"http_req_duration{{rate:{r}}}\"]\n    print(f\"{r:>12} {d['med']:>10.0f} {d['p(95)']:>8.0f} {d['max']:>8.0f}\")"
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Real output from one run. Machine dependent: another run on the same laptop put the 180 rps median at 539 ms instead of 140 ms, because the system is sitting on the knee where small changes in load swing latency by a large factor. The shape is stable: flat at about 27 ms up to 150 rps, then hundreds of milliseconds at 180 and seconds at 220.",
          "source": " offered rps  median ms   p95 ms   max ms\n          50         27       31       31\n         100         28       31       53\n         150         24       26       31\n         180        140      263      738\n         195        492      941     1775\n         220        974     1589     3737"
        }
      ]
    },
    {
      "id": "resilience-patterns",
      "title": "Timeouts, retries, circuit breakers and load shedding",
      "blocks": [
        {
          "type": "p",
          "text": "**Timeouts** bound how long a caller waits. Pick them from data: the AWS Builders' Library article on timeouts, retries and backoff with jitter suggests starting from the downstream latency distribution, choosing an acceptable false-timeout rate such as 0.1 percent and using the matching percentile, here p99.9, then adjusting for network conditions. A timeout that is too low causes retry storms; one that is too high ties up resources. Better still, propagate a **deadline**: the Google SRE book chapter on cascading failures gives the example of a 30 second deadline with 7 seconds spent before an RPC, leaving 23 seconds for the call, and says servers should check the remaining time before each stage and stop work that cannot finish."
        },
        {
          "type": "p",
          "text": "**Retries** help with transient faults and wreck the system during sustained ones. The multiplication across layers is the dangerous part. The AWS article gives a five-layer stack with three retries per layer in which the database sees 243 times its normal load (3 to the power of 5), and the SRE book gives three layers with three retries each creating 64 attempts (4 cubed) from one user action. Practical rules: retry at one layer, not all; use capped exponential backoff with **jitter** so retries from many clients do not arrive in lockstep; retry only idempotent operations or use idempotency keys; never retry permanent errors; and limit the total with a **retry budget**, a token bucket where first attempts earn tokens and retries spend them. The AWS article says it prefers limiting retries locally with a token bucket, noting that circuit breakers can be hard to test and slow recovery."
        },
        {
          "type": "p",
          "text": "A **circuit breaker** stops calling a dependency that is failing, so the caller fails fast instead of waiting for timeouts and the dependency gets room to recover. It has three states: closed (normal), open (calls rejected immediately) and half-open (after a cool-down, a probe call is allowed to see if recovery has happened). Breakers pair with a fallback, such as a cached value or a degraded response, otherwise the user still sees an error, just faster."
        },
        {
          "type": "p",
          "text": "**Load shedding** is the server-side counterpart: when the server has more work than it can do, reject the excess quickly and cleanly, with a 503 or 429 and a retry-after hint, rather than accept it and let every request time out. The SRE book describes returning a 503 when more than some number of requests are in flight, using LIFO or CoDel style queue management to drop requests unlikely to be worth serving, and keeping queues short (it suggests 50 percent of the thread pool or less for steady traffic) so the server rejects early. The most important kind of shedding is quiet: **do not do work for a client that has already given up**. A request whose deadline passed is dead work."
        },
        {
          "type": "code",
          "lang": "python",
          "caption": "Save as resilience.py. RetryBudget is a token bucket: each first request adds 0.1 token and each retry costs 1, so sustained retries cannot exceed about 10 percent of requests. CircuitBreaker takes a clock function so you can test it without sleeping.",
          "source": "import random, time\n\ndef backoff_full_jitter(attempt, base=0.1, cap=5.0, rng=random):\n    \"\"\"Sleep a random time in [0, min(cap, base * 2^attempt)]: spreads retries instead of aligning them.\"\"\"\n    return rng.uniform(0, min(cap, base * 2 ** attempt))\n\nclass RetryBudget:\n    \"\"\"Token bucket: every first attempt earns 0.1 token, every retry costs 1. Caps retries near 10% of traffic.\"\"\"\n    def __init__(self, ratio=0.1, burst=10.0):\n        self.tokens, self.ratio, self.burst = burst, ratio, burst\n    def on_request(self): self.tokens = min(self.burst, self.tokens + self.ratio)\n    def try_retry(self):\n        if self.tokens >= 1: self.tokens -= 1; return True\n        return False\n\nclass CircuitBreaker:\n    \"\"\"Closed -> open after N consecutive failures; after reset_s allow one probe (half-open).\"\"\"\n    def __init__(self, threshold=5, reset_s=10.0, clock=time.monotonic):\n        self.threshold, self.reset_s, self.clock = threshold, reset_s, clock\n        self.failures, self.opened_at = 0, None\n    def allow(self):\n        if self.opened_at is None: return True\n        return self.clock() - self.opened_at >= self.reset_s      # half-open: let a probe through\n    def record(self, ok):\n        if ok: self.failures, self.opened_at = 0, None\n        else:\n            self.failures += 1\n            if self.failures >= self.threshold: self.opened_at = self.clock()\n\nif __name__ == \"__main__\":\n    rng = random.Random(1)\n    print(\"backoff ceilings (s):\", [min(5.0, 0.1 * 2 ** a) for a in range(8)])\n    print(\"one jittered schedule:\", [round(backoff_full_jitter(a, rng=rng), 2) for a in range(8)])\n\n    budget = RetryBudget()\n    allowed = 0\n    for _ in range(1000):                       # a total outage: every request fails and wants a retry\n        budget.on_request()\n        if budget.try_retry(): allowed += 1\n    print(f\"retries allowed during 1000 failing requests: {allowed} (without a budget: up to 3000 at 3 per request)\")\n\n    now = [0.0]\n    cb = CircuitBreaker(threshold=3, reset_s=10, clock=lambda: now[0])\n    calls = 0\n    for t in range(0, 40):\n        now[0] = float(t)\n        if cb.allow():\n            calls += 1\n            cb.record(ok=(t >= 25))             # dependency recovers at t=25\n    print(f\"dependency calls attempted in 40 s with a breaker: {calls} (40 without)\")"
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Real output. The jittered schedule differs per seed but always stays under the ceiling printed above it. 109 retries allowed out of a possible 3,000 during a full outage is the retry budget doing its job: ten tokens of burst plus 0.1 per request.",
          "source": "backoff ceilings (s): [0.1, 0.2, 0.4, 0.8, 1.6, 3.2, 5.0, 5.0]\none jittered schedule: [0.01, 0.17, 0.31, 0.2, 0.79, 1.44, 3.26, 3.94]\nretries allowed during 1000 failing requests: 109 (without a budget: up to 3000 at 3 per request)\ndependency calls attempted in 40 s with a breaker: 13 (40 without)"
        },
        {
          "type": "callout",
          "tone": "practice",
          "title": "What the SRE book says about retries and shedding",
          "text": "The Google SRE book chapter on addressing cascading failures recommends randomized exponential backoff, a limit on retries per request, a server-wide retry budget (its example is 60 retries per minute in a process), returning a specific overload status so clients back off, and running a few servers near overload on purpose so that graceful-degradation code paths do not silently rot. The AWS article states that retries should usually happen at a single layer of the stack."
        }
      ]
    },
    {
      "id": "chaos-engineering",
      "title": "Chaos engineering and game days: experiments, not vandalism",
      "blocks": [
        {
          "type": "p",
          "text": "Chaos engineering is the practice of running controlled experiments that inject failure to find weaknesses before they find you. The word chaos misleads: nothing about it is random. Each experiment begins with a **steady-state hypothesis**, a measurable statement such as p99 latency stays under 300 ms and the error rate under 0.5 percent when one API pod is killed. You then inject one specific failure, watch the same metrics, and either confirm the hypothesis or find a weakness. A failed hypothesis is a success for the experiment, because you found the problem on your terms."
        },
        {
          "type": "p",
          "text": "Safety comes from four things. A **small blast radius**: one pod, one replica, one percent of traffic, not a region. An **abort condition**: stop automatically if the error rate crosses a threshold. **Awareness**: announce it, have a human watching, make rollback one command. And an **order of escalation**: start in staging with the failures most likely in real life (pod or node loss, a slow or failing dependency, DNS failure, added latency), then run in production, during working hours, on a service with budget to spare. Do not kill the database primary in production at peak as your first experiment. That is a game day for later, after smaller experiments have shown failover works."
        },
        {
          "type": "p",
          "text": "On Kubernetes, tools such as Chaos Mesh and Litmus express experiments as manifests. Chaos Mesh's PodChaos supports an action such as pod-kill and a mode that selects how many matching pods are affected: one picks a single random eligible pod, all picks every eligible pod, and fixed, fixed-percent and random-max-percent select counts or percentages. For AWS-level faults such as terminating instances or disrupting networking, AWS Fault Injection Service is the managed option; this guide did not read its documentation, so follow its own docs for syntax."
        },
        {
          "type": "code",
          "lang": "yaml",
          "caption": "A Chaos Mesh PodChaos experiment with the smallest useful blast radius: one pod, in staging only. The apiVersion, action and mode values match the Chaos Mesh documentation for pod-kill; the manifest was not applied to a cluster because no Chaos Mesh install was available.",
          "source": "apiVersion: chaos-mesh.org/v1alpha1\nkind: PodChaos\nmetadata:\n  name: kill-one-api-pod\n  namespace: chaos-testing\nspec:\n  action: pod-kill\n  mode: one\n  selector:\n    namespaces:\n      - staging\n    labelSelectors:\n      app: api"
        },
        {
          "type": "p",
          "text": "A **game day** extends the idea from software to people. It rehearses a whole response, with the on-call team, the runbooks and the dashboards, against a scenario written in advance with a goal, a scope and a hard stop. A small group designs the failure and knows what will happen; the participants do not. A facilitator injects the fault and keeps time, an observer takes notes. Measure time to detect, time to mitigate and time to recover, whether the runbook was accurate and whether the dashboard showed the problem. If the alert never fires, that is the biggest finding. Finish with a blameless review in the postmortem template, and repeat the same scenario a quarter later: falling times are the evidence it worked."
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Real output of Lab 4, one run per line. FALLBACK=0 means the client talks only to the paused server: 29 percent of user requests failed, so the hypothesis is rejected. FALLBACK=1 adds a second replica and a retry against it: no user-visible failures, with p95 up from the unloaded latency because every request during the pause pays one 300 ms timeout first.",
          "source": "FALLBACK=0 failed rate: 0.2932  p95 ms: 301\nFALLBACK=1 failed rate: 0  p95 ms: 326"
        },
        {
          "type": "callout",
          "tone": "practice",
          "title": "What a hypothesis looks like in practice",
          "text": "The Chaos Mesh documentation frames experiments as declarative resources with a selector, an action and a mode so the blast radius is written down and reviewable. The practice that matters more than the tool is the same on every platform: write the steady-state metric and the abort condition before you inject anything, and record the result whether or not the hypothesis held."
        }
      ]
    },
    {
      "id": "backup-dr",
      "title": "Backups, RPO and RTO, and where multi-AZ ends and multi-region begins",
      "blocks": [
        {
          "type": "p",
          "text": "Disaster recovery starts with two numbers the business has to choose. **RPO**, the recovery point objective, is how much data you can afford to lose, measured as time: an RPO of 15 minutes means that after a failure you may lose the last 15 minutes of writes. **RTO**, the recovery time objective, is how long you can be down. A request for zero data loss and instant recovery is not a requirement, it is a wish; the engineering response is to price the points along the curve and let the business choose."
        },
        {
          "type": "p",
          "text": "The mechanisms map to the numbers. A nightly snapshot has an RPO of up to 24 hours, so a snapshot at 02:00 and a failure at 01:50 the next night loses almost a full day of writes: 23 hours 50 minutes, not the three hours it takes to restore. Point-in-time recovery, which keeps a base backup plus a continuous archive of the write-ahead log, brings RPO to minutes. Synchronous replication to a standby gets RPO close to zero at the cost of write latency, and RTO then depends on failover automation. Cost rises at each step, which is the table to put in front of product: RPO, RTO, monthly cost and what has been proved by testing."
        },
        {
          "type": "p",
          "text": "**An untested backup is a hope.** The two failures that matter are the backup that was never taken and the backup that cannot be restored. The classic way to get the first is a shell script whose failure is swallowed. In a pipeline such as pg_dump piped to gzip, bash returns the exit status of the last command, so if pg_dump fails, gzip still succeeds on empty input, the script carries on and uploads an empty archive. The cure is `set -o pipefail` (usually `set -euo pipefail`) plus a check of the artefact's size, plus a regular **restore drill**: restore into an isolated environment, run an integrity check and a known query, and record how long it took, because that measured time is your real RTO."
        },
        {
          "type": "code",
          "lang": "bash",
          "caption": "Save as backup_bad.sh, then create backup_good.sh by changing set -eu to set -euo pipefail. The false command stands in for a failing pg_dump. Run both and compare the exit codes.",
          "source": "#!/usr/bin/env bash\nset -eu\nfalse | gzip > out_bad.gz        # stands in for a pg_dump that failed\necho \"script reported success; out_bad.gz is $(stat -f%z out_bad.gz 2>/dev/null || stat -c%s out_bad.gz) bytes\""
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Real output. The first run reports success and leaves a 20 byte gzip of nothing; the second exits 1 at the failing stage. The stat call differs between macOS and Linux, which the script handles with two forms.",
          "source": "script reported success; out_bad.gz is 20 bytes\nexit=0\nexit=1"
        },
        {
          "type": "code",
          "lang": "python",
          "caption": "Save as drill.py. The snapshot uses SQLite's online backup API; the restore step is timed because that duration is the number you should quote as RTO.",
          "source": "import sqlite3, time, os, shutil\nfor f in (\"orders.db\", \"orders.restored.db\"):\n    if os.path.exists(f): os.remove(f)\ndb = sqlite3.connect(\"orders.db\")\ndb.execute(\"create table orders (id integer primary key, total integer, created real)\")\ndb.executemany(\"insert into orders(total, created) values (?, ?)\", [(i % 500, time.time()) for i in range(200_000)])\ndb.commit()\nsnap = sqlite3.connect(\"orders.snapshot.db\"); db.backup(snap); snap.close()      # the nightly snapshot\nt_snapshot = time.time()\ndb.executemany(\"insert into orders(total, created) values (?, ?)\", [(7, time.time()) for _ in range(1_500)])\ndb.commit()                                                                      # writes after the snapshot\nt_fail = time.time()\ndb.close(); os.remove(\"orders.db\")                                               # the disaster\n\nt0 = time.time(); shutil.copy(\"orders.snapshot.db\", \"orders.restored.db\")\nr = sqlite3.connect(\"orders.restored.db\")\nok = r.execute(\"pragma integrity_check\").fetchone()[0]\nrows = r.execute(\"select count(*) from orders\").fetchone()[0]\nprint(f\"integrity_check={ok} rows={rows} (expected 201500) lost={201_500 - rows}\")\nprint(f\"measured restore time: {time.time() - t0:.3f}s  <- the real RTO of this drill, machine dependent\")"
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Real output. integrity_check=ok proves the file is usable; lost=1500 is the data written after the snapshot. The restore time is machine dependent, and a toy database restores fast; a production restore with terabytes and index rebuilds is a different number, which is exactly why you measure it.",
          "source": "integrity_check=ok rows=200000 (expected 201500) lost=1500\nmeasured restore time: 0.034s  <- the real RTO of this drill, machine dependent"
        },
        {
          "type": "p",
          "text": "**Multi-AZ versus multi-region.** An availability zone is an isolated failure domain inside a region, with separate power, cooling and network. Spreading across zones protects against a data centre problem at low cost: latency between zones is small, so synchronous replication and shared load balancing are practical. A region is a much bigger blast radius, and going multi-region protects against region-wide failures and some provider-level faults, but it changes the problem. Cross-region latency makes synchronous replication expensive, so you choose between asynchronous replication (an RPO above zero) and slower writes. Data consistency, failover orchestration, DNS and traffic shifting, and cost all get harder, and a failover path that is rarely used tends to be broken the day you need it."
        },
        {
          "type": "p",
          "text": "My recommendation is to be multi-AZ by default, with enough headroom to lose one zone (three zones at 66 percent utilisation or less, since losing one pushes the other two to 100 percent), and to go multi-region only for services where the business case, in lost revenue or a contractual requirement, exceeds the cost and complexity. When you do, start with an active-passive design with a rehearsed failover and a measured RTO. Active-active multi-region is a data-model decision, not an infrastructure toggle."
        }
      ]
    },
    {
      "id": "toil-oncall",
      "title": "Toil, runbooks and on-call health",
      "blocks": [
        {
          "type": "p",
          "text": "Toil is the work that keeps a service running but makes no lasting improvement: manual, repetitive, automatable, interrupt-driven and growing in step with the service. Restarting a stuck worker by hand, rotating a credential by running the same six commands, or acknowledging the same noisy alert are toil. Some toil is unavoidable, but the Google SRE book recommends capping it, with the figure of 50 percent of an SRE's time as the upper bound, so engineering time exists to make the service better. If toil grows past that, the team is on a path to being an operations team that cannot take on new services."
        },
        {
          "type": "p",
          "text": "The practical method is to measure first. For one or two weeks, have people log each interrupt: what it was, how long it took, whether it was caused by an alert, a ticket or a person. Rank by hours per week, and automate the top item that is both frequent and mechanical. Automation might be a script, a self-healing rule (a restart on a failed health check, with a limit), or removing the cause (fixing the leak that forces the restart). Delete alerts that nobody acts on. An alert should be urgent, actionable and require human judgement; if a robot could do the action, let it."
        },
        {
          "type": "p",
          "text": "A **runbook** is the written answer to what do I do when this alert fires. A useful runbook is short and opens with the thing the on-call needs at 3am: what this alert means for users, how to confirm it, the safest first mitigation, how to roll it back, and who to escalate to. A runbook that begins with architecture history is not a runbook. Every alert should link to one. Treat runbooks as code: review them after each incident and delete steps nobody used."
        },
        {
          "type": "p",
          "text": "**On-call health** is a reliability concern in its own right, because tired people make worse incident decisions and leave. Track pages per shift, pages outside working hours and the share of pages that needed no action. The SRE book chapter on being on call states a maximum of two incidents per 12 hour on-call shift, and that no more than 25 percent of an SRE's time should be spent on call, though your own data on page counts matters more than any rule. Keep a primary and secondary rotation, hand over with notes, compensate or give time off for night pages, and review the noisiest alerts every week."
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "A runbook skeleton worth copying. The first three lines answer the 3am questions; the rest exists so a second person can take over mid-incident.",
          "source": "Alert: CheckoutErrorBudgetFastBurn\nWhat users see: checkout fails or is slow for a fraction of customers\nConfirm: dashboard <link>; error ratio above 1.44 percent for 5 minutes\nSafest first action: if a deploy shipped in the last 60 minutes, roll it back\nRollback command: <command from your deploy tool>\nIf not a deploy: check dependencies <links>, then consider shedding load\nEscalate to: <team> via <pager policy>; declare SEV2 if impact persists past 15 minutes\nAfter: add the timeline to the incident channel; file a postmortem if triggers met"
        },
        {
          "type": "code",
          "lang": "python",
          "caption": "Save as pages.py. Each tuple is (alert, hour_of_day, action_taken). Counting by alert and by no-action pages gives the deletion candidates; the last line is the share of pages outside 09:00 to 18:00.",
          "source": "from collections import Counter\n\npages = [(\"DiskUsage80\", 3, False), (\"DiskUsage80\", 4, False), (\"DiskUsage80\", 14, False),\n         (\"CheckoutFastBurn\", 2, True), (\"QueueDepthHigh\", 11, False), (\"QueueDepthHigh\", 15, False),\n         (\"QueueDepthHigh\", 23, False), (\"CheckoutFastBurn\", 10, True), (\"DiskUsage80\", 1, False)]\n\nby_alert = Counter(a for a, _, _ in pages)\nno_action = Counter(a for a, _, acted in pages if not acted)\nfor alert, n in by_alert.most_common():\n    print(f\"{alert:<18} pages={n}  no_action={no_action[alert]}\")\noff_hours = sum(1 for _, h, _ in pages if not 9 <= h < 18)\nprint(f\"off-hours share: {off_hours}/{len(pages)} = {off_hours/len(pages):.0%}\")"
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Real output. DiskUsage80 with 4 pages and 4 without action is the first thing to delete or automate; 5 of the 9 pages landed outside working hours.",
          "source": "DiskUsage80        pages=4  no_action=4\nQueueDepthHigh     pages=3  no_action=3\nCheckoutFastBurn   pages=2  no_action=0\noff-hours share: 5/9 = 56%"
        }
      ]
    },
    {
      "id": "lab-1-error-budget",
      "title": "Lab 1: Error budget maths and burn-rate alerts on a synthetic incident",
      "blocks": [
        {
          "type": "callout",
          "tone": "practice",
          "title": "Lab 1 at a glance",
          "text": "Time: 15 to 20 minutes. Prerequisites: Python 3.9 or newer, a terminal, no packages. Executed end to end for this guide on macOS with Python 3.12.2; the output below is real, and the seeded random numbers make the counts repeatable."
        },
        {
          "type": "p",
          "text": "Goal: apply the budget arithmetic to a stream of 6,000 requests per minute for 25 hours with a baseline 0.05 percent error rate, a three minute blip and a one hour real incident. You will see the budget table, the cost of the blip, and the time at which a naive alert, a single-window alert and a multi-window alert fire and clear."
        },
        {
          "type": "list",
          "items": [
            "Create a throwaway directory and change into it: mkdir lab1 and cd lab1.",
            "Save the script below as budget.py.",
            "Run python3 budget.py and compare the first table with the burn-rate figures in the error budgets section.",
            "Find the line that begins with blip. Work out by hand what percent of the 43,200 minute budget three minutes at 5 percent errors should cost, and check it against the output.",
            "Read the last three lines: which minute does each alert fire at, and how long does each take to clear after the incident ends at minute 660."
          ],
          "ordered": true
        },
        {
          "type": "code",
          "lang": "python",
          "caption": "Save as budget.py. The simulation draws 6,000 Bernoulli trials per minute, which takes a few seconds. ratio(end, width) is the error ratio over the trailing window; the alerts compare it with 14.4 times the 0.001 budget.",
          "source": "SLO = 0.999\nWINDOW_DAYS = 30\nbudget = 1 - SLO\nwindow_min = WINDOW_DAYS * 24 * 60\nprint(f\"window = {window_min} min, budget = {budget:.4f}, allowed full-outage = {window_min*budget:.1f} min\")\n\nfor err in (0.0005, 0.001, 0.005, 0.0144, 0.05, 1.0):\n    burn = err / budget\n    days_left = WINDOW_DAYS / burn\n    print(f\"error ratio {err:>7.4f}  burn rate {burn:>6.1f}  budget gone in {days_left*24:>8.1f} h ({days_left:.2f} d)\")\n\n# percent of budget consumed by a burn-rate-B alert that fires after T hours\nprint()\nfor burn, hours in ((14.4, 1), (6, 6), (1, 72)):\n    pct = 100 * burn * hours / (WINDOW_DAYS * 24)\n    print(f\"burn {burn:>4} for {hours:>2} h consumes {pct:.1f}% of the 30-day budget\")\n\n# synthetic minute-by-minute incident: 0.05% baseline errors, 14.4% errors from minute 600 to 660 (fixed at 660)\nimport random\nrandom.seed(7)\nREQ = 6000  # requests per minute\nerrs = []\nfor m in range(1500):\n    p = 0.0005\n    if 600 <= m < 660: p = 0.144   # 14.4% errors, burn rate 144\n    if 200 <= m < 203: p = 0.05    # a 3 minute blip\n    n = sum(1 for _ in range(REQ) if random.random() < p)\n    errs.append(n)\n\ndef ratio(end, width):\n    lo = max(0, end - width)\n    e = sum(errs[lo:end]); r = REQ * (end - lo)\n    return e / r\n\ndef first(pred):\n    for m in range(1, 1500):\n        if pred(m): return m\n    return None\n\nfast_or_clear = first(lambda m: m > 660 and not (ratio(m, 60) > 14.4*budget or ratio(m, 5) > 14.4*budget))\nand_clear = first(lambda m: m > 660 and not (ratio(m, 60) > 14.4*budget and ratio(m, 5) > 14.4*budget))\nblip_bad = sum(errs[200:203]); total_budget = 43200*REQ*budget\nprint()\nprint(f\"blip: {blip_bad} failed requests = {100*blip_bad/total_budget:.2f}% of the 30-day budget\")\nprint(\"naive 5m>0.1% first fires at minute\", first(lambda m: ratio(m,5)>0.001), \"(the blip)\")\nprint(\"1h AND 5m first fires at minute\", first(lambda m: ratio(m,60)>14.4*budget and ratio(m,5)>14.4*budget), \"(the real incident)\")\nprint(\"alert with AND clears at minute\", and_clear, \"; with OR would clear at minute\", fast_or_clear)"
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Real output (seeded). Expected observations: the budget row for 0.0144 shows 14.4 burn rate and 50 hours; the blip costs 0.35 percent of the month's budget but trips the naive 5 minute rule at minute 201; the multi-window rule ignores the blip and fires at minute 606, six minutes into the real incident; and the multi-window rule clears at minute 665 whereas an or-combined version would linger until 715.",
          "source": "window = 43200 min, budget = 0.0010, allowed full-outage = 43.2 min\nerror ratio  0.0005  burn rate    0.5  budget gone in   1440.0 h (60.00 d)\nerror ratio  0.0010  burn rate    1.0  budget gone in    720.0 h (30.00 d)\nerror ratio  0.0050  burn rate    5.0  budget gone in    144.0 h (6.00 d)\nerror ratio  0.0144  burn rate   14.4  budget gone in     50.0 h (2.08 d)\nerror ratio  0.0500  burn rate   50.0  budget gone in     14.4 h (0.60 d)\nerror ratio  1.0000  burn rate 1000.0  budget gone in      0.7 h (0.03 d)\n\nburn 14.4 for  1 h consumes 2.0% of the 30-day budget\nburn    6 for  6 h consumes 5.0% of the 30-day budget\nburn    1 for 72 h consumes 10.0% of the 30-day budget\n\nblip: 914 failed requests = 0.35% of the 30-day budget\nnaive 5m>0.1% first fires at minute 201 (the blip)\n1h AND 5m first fires at minute 606 (the real incident)\nalert with AND clears at minute 665 ; with OR would clear at minute 715"
        },
        {
          "type": "p",
          "text": "**Break it on purpose.** In the script, change the blip to 50 percent errors for three minutes (p = 0.5 on line for minutes 200 to 203) and rerun. You should see something like the multi-window alert now firing around minute 201 to 203, because 3 minutes at 50 percent is 1.5 minutes of full outage in a 60 minute window (1.5 minutes of full outage in 60 minutes), above the 1.44 percent threshold, and the 5 minute window is far above it too. Symptom: the alert paged on a three minute event. Cause: the event really did consume about 3.5 percent of the budget (9,000 failed requests of the 259,200 allowed), so a page is correct. Lesson: burn-rate alerts do not ignore short events, they ignore short cheap events. This variation was not run."
        },
        {
          "type": "p",
          "text": "Cleanup: leave the directory with cd .. and remove it with rm -r lab1 when you are done; nothing else was installed."
        }
      ]
    },
    {
      "id": "lab-2-retry-storm",
      "title": "Lab 2: Simulate failure, timeouts and retries until the system cannot recover",
      "blocks": [
        {
          "type": "callout",
          "tone": "practice",
          "title": "Lab 2 at a glance",
          "text": "Time: 20 to 30 minutes. Prerequisites: Python 3.9 or newer. Executed end to end for this guide; counts are seeded and repeatable. It is a simulation, not a measurement of a real server, but the mechanics (queue, timeout, wasted work, retry amplification) are the ones real systems have."
        },
        {
          "type": "p",
          "text": "Goal: model a server that normally has 25 percent spare capacity, cut its capacity by 60 percent for ten seconds, and watch what six client policies do. You will see that retrying without limits turns a ten second fault into one the system never leaves, and that the biggest lever is not clients retrying better but servers refusing to do dead work."
        },
        {
          "type": "list",
          "items": [
            "Create a directory lab2 and save the script below as retry_storm.py.",
            "Read the docstring: 100 rps capacity, 80 rps offered, a drop to 40 rps between t=10 s and t=20 s, a client timeout of 1 second, and a server that does not cancel abandoned requests.",
            "Run python3 retry_storm.py.",
            "Look at the peak rps column for the policy with three immediate retries, and compute what 80 rps times 4 attempts would be if every request timed out.",
            "Compare the rows for jitter plus budget and for budget plus a server that drops dead requests."
          ],
          "ordered": true
        },
        {
          "type": "code",
          "lang": "python",
          "caption": "Save as retry_storm.py. The queue holds requests until served. A request is live only if its client is still waiting; the server pays for dead requests unless drop_expired is set. The retry budget is a token bucket: 0.1 token per new request, one per retry.",
          "source": "\"\"\"Tick = 100 ms. Server capacity is 10 requests per tick (100 rps); clients send 8 per tick (80 rps).\nBetween t=10s and t=20s the server drops to 4 per tick (a bad deploy, a slow disk, a lost node).\nThe server does not cancel requests whose client already gave up, which is how most servers behave.\"\"\"\nimport random, sys\nfrom collections import deque\n\nTIMEOUT = 10          # ticks (1 s)\nNEW_PER_TICK = 8\nTICKS = 900\n\ndef run(policy, seed=3):\n    rng = random.Random(seed)\n    queue = deque()            # (sent_tick, request_id)\n    outstanding = {}           # request_id -> (attempt, deadline_tick)\n    pending_retry = []         # (fire_tick, request_id, attempt)\n    done_ok, gave_up, next_id = 0, 0, 0\n    tokens = 10.0\n    offered_series, queue_series = [], []\n    for t in range(TICKS):\n        cap = 4 if 100 <= t < 200 else 10\n        sent = 0\n        for _ in range(NEW_PER_TICK):\n            queue.append((t, next_id)); outstanding[next_id] = (0, t + TIMEOUT); next_id += 1; sent += 1\n            tokens = min(10.0, tokens + 0.1)\n        due = [p for p in pending_retry if p[0] <= t]\n        pending_retry = [p for p in pending_retry if p[0] > t]\n        for _, rid, attempt in due:\n            queue.append((t, rid)); outstanding[rid] = (attempt, t + TIMEOUT); sent += 1\n        served = 0\n        while served < cap and queue:\n            sent_at, rid = queue.popleft()\n            cur = outstanding.get(rid)\n            live = bool(cur) and cur[1] == sent_at + TIMEOUT and t - sent_at < TIMEOUT\n            if not live and policy.get(\"drop_expired\"):\n                continue                      # skip dead work for free\n            served += 1\n            if live:\n                done_ok += 1; del outstanding[rid]\n        for rid, (attempt, deadline) in list(outstanding.items()):\n            if deadline <= t:\n                del outstanding[rid]\n                if attempt >= policy[\"max_retries\"]:\n                    gave_up += 1; continue\n                if policy[\"budget\"]:\n                    if tokens < 1: gave_up += 1; continue\n                    tokens -= 1\n                delay = policy[\"delay\"](attempt, rng)\n                pending_retry.append((t + delay, rid, attempt + 1))\n        offered_series.append(sent); queue_series.append(len(queue))\n    recovered = next((t for t in range(200, TICKS) if queue_series[t] < 10 and offered_series[t] <= 10), None)\n    return dict(ok=done_ok, gave_up=gave_up, peak_rps=max(offered_series) * 10,\n                peak_queue=max(queue_series), recovered_s=None if recovered is None else (recovered - 200) / 10)\n\npolicies = {\n    \"no retries\": dict(max_retries=0, budget=False, delay=lambda a, r: 0),\n    \"3 immediate retries\": dict(max_retries=3, budget=False, delay=lambda a, r: 0),\n    \"backoff + full jitter\": dict(max_retries=3, budget=False, delay=lambda a, r: r.randint(0, 5 * 2 ** a)),\n    \"jitter + 10% retry budget\": dict(max_retries=3, budget=True, delay=lambda a, r: r.randint(0, 5 * 2 ** a)),\n    \"budget + server drops dead\": dict(max_retries=3, budget=True, drop_expired=True, delay=lambda a, r: r.randint(0, 5 * 2 ** a)),\n    \"no retries + server drops dead\": dict(max_retries=0, budget=False, drop_expired=True, delay=lambda a, r: 0),\n}\nprint(f\"{'policy':<32}{'ok':>6}{'gave up':>9}{'peak rps':>10}{'peak queue':>12}{'recovered after':>17}\")\nfor name, p in policies.items():\n    r = run(p)\n    rec = \"never (in 70 s)\" if r[\"recovered_s\"] is None else f\"{r['recovered_s']:.1f} s\"\n    print(f\"{name:<32}{r['ok']:>6}{r['gave_up']:>9}{r['peak_rps']:>10}{r['peak_queue']:>12}{rec:>17}\")"
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Real output (seeded). Reading it: with no retries the system recovers 19.5 s after the fault ends, having served 5,256 requests in time. With three immediate retries goodput collapses to 876 and the queue never drains within the run: the server spends all its capacity on abandoned requests. Backoff with jitter alone does not save it. A retry budget brings recovery back to 36 s. The server dropping dead requests, with or without client retries, recovers in about 3 s.",
          "source": "policy                              ok  gave up  peak rps  peak queue  recovered after\nno retries                        5256     1944        80         400           19.5 s\n3 immediate retries                876     5980       320       17444  never (in 70 s)\nbackoff + full jitter              876     5860       480       17260  never (in 70 s)\njitter + 10% retry budget         3977     3223       120         471           36.2 s\nbudget + server drops dead        6883      317       120          92            3.6 s\nno retries + server drops dead    6872      328        80          76            3.1 s"
        },
        {
          "type": "p",
          "text": "Why the result looks that way. When capacity falls below arrival rate the queue grows, wait time exceeds the one second timeout, and every queued request is now doomed, but the server still spends capacity on it. Retries then add new requests behind the doomed ones. Even after capacity is restored the server is processing a backlog of requests whose clients have left, so goodput stays near zero. This self-sustaining state, where the trigger is gone and the system stays down, is often called a metastable failure. The cure is to break the loop at the server: drop requests whose deadlines have passed before spending work on them, and bound queue length so waiting time cannot exceed the timeout."
        },
        {
          "type": "p",
          "text": "**Debug this.** Look at the row for jitter plus 10 percent budget: it recovers more slowly (36.2 s) than no retries at all (19.5 s) even though it serves more requests. Find the fault by following one request: it times out, spends a token, is retried after a random delay and, while it waits, the dead original is still in the queue consuming capacity. The symptom is slower recovery despite polite clients, the cause is dead work sitting in the queue, and the fix is the next row, a server that skips expired requests. If you set TIMEOUT to 30 ticks and rerun, you should see the queue need longer to become hopeless but the same pattern; this variation was not run."
        },
        {
          "type": "p",
          "text": "Cleanup: delete the lab2 directory. Nothing was installed and no network was touched."
        }
      ]
    },
    {
      "id": "lab-3-postmortem",
      "title": "Lab 3: A postmortem exercise: rebuild a timeline from logs with a skewed clock",
      "blocks": [
        {
          "type": "callout",
          "tone": "practice",
          "title": "Lab 3 at a glance",
          "text": "Time: 25 to 35 minutes. Prerequisites: Python 3.9 or newer and a Unix shell with sort. Executed end to end for this guide. The incident is fictional and generated by a script, so the answer key at the end is exact."
        },
        {
          "type": "p",
          "text": "Goal: reconstruct an incident from five log sources, one of which has a clock that is 95 seconds fast, compute time to detect, declare, mitigate and recover, and draft the first half of a blameless postmortem. You will observe how a skewed clock produces an impossible ordering, and how a shared request id lets you prove it."
        },
        {
          "type": "list",
          "items": [
            "Create a directory lab3 and save make_logs.py below. Run python3 make_logs.py to write deploy.log, api.log, worker.log, alerts.log and chat.log.",
            "Merge them with the plain command sort -s -k1,1 *.log and read the result top to bottom.",
            "Find req=a3. Which line says it failed, and which says it began. Is that order possible.",
            "Save timeline.py, then run python3 timeline.py 0 (no correction) and python3 timeline.py 95 (worker clock corrected by 95 seconds).",
            "Write down the four durations the script prints and the trigger, the contributing factors and one action item for each."
          ],
          "ordered": true
        },
        {
          "type": "code",
          "lang": "python",
          "caption": "Save as make_logs.py. The worker host writes timestamps 95 seconds ahead of true time; everything else is accurate. The incident: a deploy removes a config key (visible in the worker log), the database pool is exhausted, retries pile up, an alert fires 11 minutes after impact and a rollback ends it.",
          "source": "\"\"\"Writes four small log files for a fictional incident. Worker host clock runs 95 s fast.\"\"\"\nfrom datetime import datetime, timedelta, timezone\nT0 = datetime(2026, 3, 11, 14, 0, 0, tzinfo=timezone.utc)\nSKEW = timedelta(seconds=95)\ndef ts(sec, skew=False):\n    return (T0 + timedelta(seconds=sec) + (SKEW if skew else timedelta())).strftime(\"%Y-%m-%dT%H:%M:%SZ\")\n\ndeploy = [(120, \"deploy api v412 started region=eu-1\"), (185, \"deploy api v412 finished region=eu-1\"),\n          (1500, \"rollback api v412 -> v411 started\"), (1560, \"rollback api v412 -> v411 finished\")]\napi = [(0, \"INFO  req=a1 GET /checkout 200 41ms\"), (200, \"INFO  req=a2 GET /checkout 200 44ms\"),\n       (240, \"ERROR req=a3 POST /checkout 500 db pool exhausted\"), (300, \"ERROR req=a4 POST /checkout 500 db pool exhausted\"),\n       (600, \"ERROR req=a5 POST /checkout 500 timeout calling worker\"), (1100, \"ERROR req=a6 POST /checkout 500 timeout calling worker\"),\n       (1580, \"INFO  req=a7 POST /checkout 200 52ms\"), (1700, \"INFO  req=a8 POST /checkout 200 49ms\")]\nworker = [(236, \"INFO  req=a3 begin charge\"), (236, \"ERROR req=a3 config reload failed: key retry_limit missing\"),\n          (590, \"WARN  queue depth 4210\"), (1570, \"INFO  queue depth 12\")]\nalerts = [(900, \"FIRING  CheckoutErrorBudgetFastBurn\"), (1620, \"RESOLVED CheckoutErrorBudgetFastBurn\")]\nchat = [(960, \"oncall: ack page, looking\"), (1200, \"oncall: declared SEV2, IC=dana\"), (1490, \"dana: decision, roll back v412\"),\n        (1650, \"dana: error rate normal, monitoring 15 min\")]\ndef w(name, rows, skew=False):\n    with open(name, \"w\") as f:\n        for s, m in rows: f.write(f\"{ts(s, skew)} {m}\\n\")\nw(\"deploy.log\", deploy); w(\"api.log\", api); w(\"worker.log\", worker, skew=True); w(\"alerts.log\", alerts); w(\"chat.log\", chat)"
        },
        {
          "type": "code",
          "lang": "python",
          "caption": "Save as timeline.py. The optional argument is the number of seconds to subtract from the worker log's timestamps. The key point is that every number comes from an event with a source file, not from memory.",
          "source": "import sys\nfrom datetime import datetime, timedelta\n\nskew = {\"worker.log\": timedelta(seconds=int(sys.argv[1]))} if len(sys.argv) > 1 else {}\nevents = []\nfor name in (\"deploy.log\", \"api.log\", \"worker.log\", \"alerts.log\", \"chat.log\"):\n    for line in open(name):\n        stamp, msg = line.rstrip(\"\\n\").split(\" \", 1)\n        t = datetime.strptime(stamp, \"%Y-%m-%dT%H:%M:%SZ\") - skew.get(name, timedelta())\n        events.append((t, name.removesuffix(\".log\"), msg))\nevents.sort()\nfor t, src, msg in events:\n    print(f\"{t:%H:%M:%S} {src:<7} {msg}\")\n\ndef first(src, needle):\n    return next(t for t, s, m in events if s == src and needle in m)\nimpact = first(\"api\", \"ERROR\")\ndetect = first(\"alerts\", \"FIRING\")\ndeclare = first(\"chat\", \"declared\")\nmitigate = next(t for t, s, m in events if s == \"deploy\" and \"rollback\" in m and \"finished\" in m)\nrecover = first(\"alerts\", \"RESOLVED\")\nprint()\nprint(f\"time to detect    {detect - impact}\")\nprint(f\"time to declare   {declare - impact}\")\nprint(f\"time to mitigate  {mitigate - impact}\")\nprint(f\"time to recover   {recover - impact}\")"
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Real output of python3 timeline.py 0. Debug this: the worker lines for req=a3 appear at 14:05:31, after the API reported its failure at 14:04:00 and one minute after it. That is the symptom of a clock problem, not of a slow worker.",
          "source": "14:00:00 api     INFO  req=a1 GET /checkout 200 41ms\n14:02:00 deploy  deploy api v412 started region=eu-1\n14:03:05 deploy  deploy api v412 finished region=eu-1\n14:03:20 api     INFO  req=a2 GET /checkout 200 44ms\n14:04:00 api     ERROR req=a3 POST /checkout 500 db pool exhausted\n14:05:00 api     ERROR req=a4 POST /checkout 500 db pool exhausted\n14:05:31 worker  ERROR req=a3 config reload failed: key retry_limit missing\n14:05:31 worker  INFO  req=a3 begin charge\n14:10:00 api     ERROR req=a5 POST /checkout 500 timeout calling worker\n14:11:25 worker  WARN  queue depth 4210\n14:15:00 alerts  FIRING  CheckoutErrorBudgetFastBurn\n14:16:00 chat    oncall: ack page, looking\n14:18:20 api     ERROR req=a6 POST /checkout 500 timeout calling worker\n14:20:00 chat    oncall: declared SEV2, IC=dana\n14:24:50 chat    dana: decision, roll back v412\n14:25:00 deploy  rollback api v412 -> v411 started\n14:26:00 deploy  rollback api v412 -> v411 finished\n14:26:20 api     INFO  req=a7 POST /checkout 200 52ms\n14:27:00 alerts  RESOLVED CheckoutErrorBudgetFastBurn\n14:27:30 chat    dana: error rate normal, monitoring 15 min\n14:27:45 worker  INFO  queue depth 12\n14:28:20 api     INFO  req=a8 POST /checkout 200 49ms\n\ntime to detect    0:11:00\ntime to declare   0:16:00\ntime to mitigate  0:22:00\ntime to recover   0:23:00"
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Real output of python3 timeline.py 95, the full list and the durations. The worker error now lands at 14:03:56, four seconds before the API's 500, which is the order causality requires. The durations are computed from the first API error (14:04:00).",
          "source": "14:00:00 api     INFO  req=a1 GET /checkout 200 41ms\n14:02:00 deploy  deploy api v412 started region=eu-1\n14:03:05 deploy  deploy api v412 finished region=eu-1\n14:03:20 api     INFO  req=a2 GET /checkout 200 44ms\n14:03:56 worker  ERROR req=a3 config reload failed: key retry_limit missing\n14:03:56 worker  INFO  req=a3 begin charge\n14:04:00 api     ERROR req=a3 POST /checkout 500 db pool exhausted\n14:05:00 api     ERROR req=a4 POST /checkout 500 db pool exhausted\n14:09:50 worker  WARN  queue depth 4210\n14:10:00 api     ERROR req=a5 POST /checkout 500 timeout calling worker\n14:15:00 alerts  FIRING  CheckoutErrorBudgetFastBurn\n14:16:00 chat    oncall: ack page, looking\n14:18:20 api     ERROR req=a6 POST /checkout 500 timeout calling worker\n14:20:00 chat    oncall: declared SEV2, IC=dana\n14:24:50 chat    dana: decision, roll back v412\n14:25:00 deploy  rollback api v412 -> v411 started\n14:26:00 deploy  rollback api v412 -> v411 finished\n14:26:10 worker  INFO  queue depth 12\n14:26:20 api     INFO  req=a7 POST /checkout 200 52ms\n14:27:00 alerts  RESOLVED CheckoutErrorBudgetFastBurn\n14:27:30 chat    dana: error rate normal, monitoring 15 min\n14:28:20 api     INFO  req=a8 POST /checkout 200 49ms\n\ntime to detect    0:11:00\ntime to declare   0:16:00\ntime to mitigate  0:22:00\ntime to recover   0:23:00"
        },
        {
          "type": "p",
          "text": "**Answer key.** Trigger: deploy of api v412 at 14:02 to 14:03:05 changed configuration so a key retry_limit was missing (worker log). Impact began at 14:04:00. Contributing factors: no validation of the config before rollout; retries from the API to the worker with a queue depth that reached 4,210; an alert that took 11 minutes to fire; a 5 minute gap between page and a declared incident, and a further 4 minutes 50 seconds between declaration and the decision to roll back. What went well: the rollback worked and error rate recovered within about a minute. Action items to draft: a config schema check in the deploy pipeline (owner, date), a retry budget on the API-to-worker call, and a faster alert tier for checkout. Notice that none ends in an engineer."
        },
        {
          "type": "p",
          "text": "**Break it on purpose.** Edit make_logs.py and change SKEW to 5 minutes, rerun both scripts and then run timeline.py 95. You should see the worker events still land minutes after the API errors for the same request, which tells you the correction is too small. The way to estimate skew is to find an event pair with a known order, such as the request id appearing in both logs, and take the difference. Without that anchor, never trust the order of events from different hosts. This variation was not run."
        },
        {
          "type": "p",
          "text": "Cleanup: remove the lab3 directory with rm -r lab3; the scripts wrote only the five log files in it."
        }
      ]
    },
    {
      "id": "lab-4-knee-chaos",
      "title": "Lab 4: Find the knee with k6, then pause a server and test a hypothesis",
      "blocks": [
        {
          "type": "callout",
          "tone": "practice",
          "title": "Lab 4 at a glance",
          "text": "Time: 30 to 40 minutes. Prerequisites: Python 3.9 or newer, k6 (https://grafana.com/docs/k6/latest/set-up/install-k6/), a Unix shell. Executed end to end on macOS with k6 v1.4.2. Latency numbers are machine dependent; the shape is repeatable. Uses only localhost."
        },
        {
          "type": "p",
          "text": "Goal: part A measures the latency knee of a small server with a fixed pool of four workers. Part B runs a chaos experiment: pause one of two servers for six seconds under steady load and test the hypothesis that fewer than 1 percent of user requests fail, first with no fallback and then with one."
        },
        {
          "type": "list",
          "items": [
            "Create a directory lab4 and save server.py, knee.js and table.py from the load testing section.",
            "Part A: start the server in the background with python3 server.py 8099 &, run k6 run --summary-export=out.json knee.js, then python3 table.py. Stop the server with kill %1.",
            "Note the offered rate where median latency leaves the 25 to 30 ms floor and divide that rate by the nominal capacity of 200 rps.",
            "Part B: save chaos.js and chaos.sh below, make chaos.sh executable and run FALLBACK=0 ./chaos.sh then FALLBACK=1 ./chaos.sh.",
            "Compare the two result lines against the hypothesis of under 1 percent failure."
          ],
          "ordered": true
        },
        {
          "type": "code",
          "lang": "typescript",
          "caption": "Save as chaos.js. userFailed and userLatency measure what the user sees, after the optional fallback call. The first call has a 300 ms timeout. FALLBACK=1 retries once against port 8098.",
          "source": "import http from 'k6/http'\nimport { Rate, Trend } from 'k6/metrics'\n\nconst FALLBACK = __ENV.FALLBACK === '1'\nconst userFailed = new Rate('user_failed')\nconst userLatency = new Trend('user_latency', true)\n\nexport const options = {\n  scenarios: { steady: { executor: 'constant-arrival-rate', rate: 100, timeUnit: '1s', duration: '25s', preAllocatedVUs: 100, maxVUs: 400 } },\n  thresholds: { user_failed: ['rate<0.01'], user_latency: ['p(95)<500'] },\n}\n\nexport default function () {\n  const t0 = Date.now()\n  let r = http.get('http://127.0.0.1:8099/', { timeout: '300ms' })\n  if (FALLBACK && r.status !== 200) r = http.get('http://127.0.0.1:8098/', { timeout: '300ms' })\n  userFailed.add(r.status !== 200)\n  userLatency.add(Date.now() - t0)\n}"
        },
        {
          "type": "code",
          "lang": "bash",
          "caption": "Save as chaos.sh, then chmod +x chaos.sh. It starts two servers, schedules a pause of server A with kill -STOP at second 8 and resume with kill -CONT at second 14, runs k6 for 25 seconds and prints the failure rate and p95.",
          "source": "#!/usr/bin/env bash\npython3 server.py 8099 2>/dev/null & A=$!\npython3 server.py 8098 2>/dev/null & B=$!\nsleep 1\n( sleep 8; kill -STOP $A; sleep 6; kill -CONT $A ) &\nk6 run --quiet --no-usage-report --summary-export=chaos-$FALLBACK.json chaos.js >/dev/null 2>&1\npython3 - <<PY\nimport json\nm = json.load(open(\"chaos-$FALLBACK.json\"))[\"metrics\"]\nprint(\"FALLBACK=$FALLBACK failed rate:\", round(m[\"user_failed\"][\"value\"], 4), \" p95 ms:\", round(m[\"user_latency\"][\"p(95)\"]))\nPY\nkill $A $B 2>/dev/null"
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Real output of the two chaos runs. Hypothesis: under 1 percent user-visible failures. Without a fallback the system fails the hypothesis at about 29 percent: a six second pause under 100 rps is roughly 600 to 700 failed requests out of 2,500. With a second replica and a single fallback call the failure rate is 0, and p95 rises to about 330 ms because each affected request waits out the 300 ms timeout before falling back.",
          "source": "FALLBACK=0 failed rate: 0.2932  p95 ms: 301\nFALLBACK=1 failed rate: 0  p95 ms: 326"
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Real output of Part A, the same run quoted in the load testing section; your numbers will differ, especially at 180 rps. Flat near 25 to 30 ms to 150 rps, then a climb at 180 and a steep rise after.",
          "source": " offered rps  median ms   p95 ms   max ms\n          50         27       31       31\n         100         28       31       53\n         150         24       26       31\n         180        140      263      738\n         195        492      941     1775\n         220        974     1589     3737"
        },
        {
          "type": "p",
          "text": "Observations to write down. The knee sits near 90 percent of nominal capacity because per-request overhead in the Python server makes real capacity lower than 4 divided by 0.020. The pause costs more than the six seconds of its duration, since requests that arrive during it each wait the full timeout. The fallback shows why redundancy and a client that uses it are a pair: the replica alone does nothing, the client alone has nowhere to go."
        },
        {
          "type": "p",
          "text": "**Break it on purpose.** Change the fallback in chaos.js so it retries the same server on port 8099 rather than 8098 and rerun with FALLBACK=1. You should see the failure rate come back close to the no-fallback figure, because the retry goes to the paused server and also times out. Then move the pause to start at second 8 and last 1 second by editing the sleep 6 in chaos.sh: you should see a much smaller failure rate. The lesson is that blast radius includes duration, and that a retry must reach an independent failure domain to help. These variations were not run."
        },
        {
          "type": "p",
          "text": "Cleanup: run pkill -f server.py if any server is still running, and remove the lab4 directory. k6 writes only the summary JSON files you asked for."
        }
      ]
    },
    {
      "id": "field-troubleshooting",
      "title": "Field troubleshooting: four failures you will meet in production",
      "blocks": [
        {
          "type": "p",
          "text": "These scenarios are composites written from common failure patterns, not transcripts of specific incidents. Commands are the ones you would run; the outputs described are what they typically show and were not captured from a live system. Each follows the same path: symptom, first commands, what the output means, cause, fix, prevention."
        },
        {
          "type": "callout",
          "tone": "example",
          "title": "Scenario 1: the burn-rate page that will not clear",
          "text": "Symptom: ErrorBudgetFastBurn fired during a real incident, the incident was fixed at 14:20, and the page was still firing at 15:00. First commands: open the alert definition (kubectl get prometheusrule -n monitoring -o yaml or your rules file), query the 5 minute and 1 hour ratios separately in the Prometheus UI, and graph both for the last two hours. The 5 minute ratio is back to baseline while the 1 hour ratio is still above 14.4 times the budget, so the rule must be combining them with or. Root cause: or instead of and, so the long window keeps the alert alive for up to an hour after recovery. Fix: combine with and so both must exceed the threshold. Prevention: unit-test alert rules with promtool test rules and a replayed series, and use the short window at one twelfth of the long window."
        },
        {
          "type": "callout",
          "tone": "example",
          "title": "Scenario 2: errors at 20 percent CPU while the autoscaler sits idle",
          "text": "Symptom: latency climbs and requests time out during a traffic increase, yet kubectl get hpa shows CPU at 20 percent against a 55 percent target and the replica count does not move. First commands: kubectl top pods to confirm CPU, then kubectl describe hpa api to see conditions and events, then a look at the application's in-flight request or connection pool metrics. The pods are blocked on a slow database, so threads wait and CPU stays low, while the request queue grows. Root cause: scaling on a signal that does not reflect saturation for an I/O-bound service. Fix: scale on in-flight requests, request rate per pod or queue depth, and add a concurrency limit and timeouts so the service sheds instead of queueing. Prevention: a knee test that records the saturation metric at the point where latency leaves the floor."
        },
        {
          "type": "callout",
          "tone": "example",
          "title": "Scenario 3: a short dependency blip becomes a long outage",
          "text": "Symptom: a payments provider had 40 seconds of slowness, and your service stayed down for 25 minutes. First commands: check your own error and request-rate graphs for the shape (outbound requests per second should be flat, but here it is four times the inbound rate), look at queue depth and the share of work whose client has already disconnected, and read the client library's retry settings. Outbound requests running at several times inbound means retries, and a queue full of requests older than the timeout means dead work. Root cause: unbounded immediate retries at several layers plus a server that processes abandoned requests, as in Lab 2. Fix: a retry budget at one layer, jittered backoff, deadlines passed down, and early rejection of expired work. Prevention: a game day that injects latency in the provider call and checks that outbound request rate stays near inbound."
        },
        {
          "type": "callout",
          "tone": "example",
          "title": "Scenario 4: the backup exists and the restore fails",
          "text": "Symptom: after an accidental delete, the latest backup file is 20 bytes and the one before it is the same. First commands: ls -l on the backup location to compare sizes over time, gzip -t on the file to test the archive, and the job's last logs. The sizes fell to 20 bytes eleven days ago, the same day a credential rotation broke the database login, and the job log shows success because the script lacks pipefail. Root cause: a failed dump stage inside a pipeline whose last stage succeeded. Fix: use set -euo pipefail, restore from the last good backup and accept the data gap, and add an alert on backup size below a floor. Prevention: a weekly automated restore into a scratch database with integrity check and row counts, and a measured restore time recorded as the real RTO."
        }
      ]
    },
    {
      "id": "scope-next-steps",
      "title": "What this guide does not cover, and where to go next",
      "blocks": [
        {
          "type": "p",
          "text": "This guide teaches the mechanics and the arithmetic of reliability work and runs them on a laptop. It does not cover vendor-specific tooling in depth (Prometheus operations, Alertmanager routing, distributed tracing, specific incident-management products), formal reliability theory beyond the basic queueing results used here, consensus and replication protocols (see the distributed systems guide), database failover internals (see the databases guide), or organisational topics such as staffing an SRE team and negotiating SLOs across companies. The simulations are models; they show mechanisms and orders of magnitude, not the behaviour of your production system."
        },
        {
          "type": "list",
          "items": [
            "Read the Google SRE book chapters on embracing risk, managing incidents and postmortem culture, then the SRE Workbook chapters on alerting on SLOs and error budget policy.",
            "Read the AWS Builders' Library article on timeouts, retries and backoff with jitter and the SRE book chapter on cascading failures before changing any retry code.",
            "Repeat Labs 1 to 4 with your own numbers: your SLO, your capacity, your service time, a log excerpt from a real past incident.",
            "Run a game day with the on-call team using the Lab 4 hypothesis format and a staging copy of one real dependency."
          ]
        }
      ]
    }
  ],
  "sources": [
    {
      "title": "Google SRE Workbook: Alerting on SLOs",
      "url": "https://sre.google/workbook/alerting-on-slos/",
      "note": "Opened and read for this guide. Source of the burn-rate table for a 99.9 percent SLO (14.4 over 1 h / 5 m, 6 over 6 h / 30 m, 1 over 3 d / 6 h) and the short window rule of one twelfth."
    },
    {
      "title": "Google SRE Workbook: Example error budget policy",
      "url": "https://sre.google/workbook/error-budget-policy/",
      "note": "Opened and read. Freeze on exceeded four-week budget except P0 and security fixes, the 20 percent postmortem trigger, and CTO escalation."
    },
    {
      "title": "Google SRE book: Embracing Risk",
      "url": "https://sre.google/sre-book/embracing-risk/",
      "note": "Opened and read. 100 percent is the wrong target; an increment of reliability may cost 100 times more; error budgets as an objective metric."
    },
    {
      "title": "Google SRE book: Managing Incidents",
      "url": "https://sre.google/sre-book/managing-incidents/",
      "note": "Opened and read. Incident Command System roles, declaring early, explicit handoff."
    },
    {
      "title": "Google SRE book: Postmortem Culture",
      "url": "https://sre.google/sre-book/postmortem-culture/",
      "note": "Opened and read. Blameless principle, triggers defined in advance, review of postmortems."
    },
    {
      "title": "Google SRE book: Addressing Cascading Failures",
      "url": "https://sre.google/sre-book/addressing-cascading-failures/",
      "note": "Opened and read. Load shedding, retry budgets, the 64 attempts example, queue sizing and deadline propagation."
    },
    {
      "title": "Google SRE book: Eliminating Toil",
      "url": "https://sre.google/sre-book/eliminating-toil/",
      "note": "Opened and read. Definition of toil and the 50 percent cap."
    },
    {
      "title": "Google SRE book: Being On-Call",
      "url": "https://sre.google/sre-book/being-on-call/",
      "note": "Opened and read. Maximum of two incidents per 12-hour shift and the 25 percent on-call time cap."
    },
    {
      "title": "AWS Builders' Library: Timeouts, retries and backoff with jitter",
      "url": "https://aws.amazon.com/builders-library/timeouts-retries-and-backoff-with-jitter/",
      "note": "Opened and read (the page redirects to builder.aws.com). Source of the 243x amplification example, jitter, token-bucket retry limiting and percentile-based timeouts."
    },
    {
      "title": "Kubernetes: Horizontal Pod Autoscaling",
      "url": "https://kubernetes.io/docs/tasks/run-application/horizontal-pod-autoscale/",
      "note": "Opened and read: 15 second default sync period, default scale-up and scale-down behaviour. Check the page for your cluster version."
    },
    {
      "title": "Chaos Mesh: Simulate Pod Faults",
      "url": "https://chaos-mesh.org/docs/simulate-pod-chaos-on-kubernetes/",
      "note": "Opened and read. PodChaos pod-kill example and mode values (one, all, fixed, fixed-percent, random-max-percent)."
    },
    {
      "title": "Grafana k6: constant-arrival-rate executor",
      "url": "https://grafana.com/docs/k6/latest/using-k6/scenarios/executors/constant-arrival-rate/",
      "note": "Opened and read. Open-model executor whose iterations start independently of system response."
    }
  ]
}
